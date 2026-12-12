import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../index.js";
import { editorialIds, topics, validate } from "../../shared.js";
import { guides } from "../../guides.js";

const origin = "https://relay.hachile.org";
const token = "d".repeat(64);
const draft = {
  id: crypto.randomUUID(), consent: true, topic: "study", stage: "大一", title: "我的选课心得",
  parent: "timetable", body: "选课的时候，我把实验周、考试周和所有课程的时间写在了一起。这样发现了课表上不明显的冲突。",
};

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_posts.sql", import.meta.url), "utf8"));
  t.after(() => db.close());
  const env = {
    SITE_ORIGIN: origin,
    SUBMISSIONS: { limit: () => ({ success: true }) },
    DB: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        return { bind: (...args) => ({
          all: () => ({ results: stmt.all(...args) }),
          first: () => stmt.get(...args),
          run: () => ({ meta: stmt.run(...args) }),
        }) };
      },
    },
  };
  async function call(method = "GET", path = "", input, key = token, from = origin) {
    const body = input && JSON.stringify(input);
    const headers = new Headers({ "content-type": "application/json" });
    if (key) headers.set("authorization", "Bearer " + key);
    if (from) headers.set("origin", from);
    if (body) headers.set("content-length", Buffer.byteLength(body));
    const response = await worker.fetch(new Request("https://relay-api.hachile.org/api/posts" + path, {
      method, body, headers,
    }), env);
    return { status: response.status, headers: response.headers,
      ...response.status !== 204 && await response.json() };
  }
  return { db, call, env };
}

test("public guides have unique IDs, complete text, known topics and local covers", () => {
  assert.deepEqual(guides.map(g => g.id), editorialIds);
  assert.equal(new Set(editorialIds).size, editorialIds.length);
  for (const g of guides) {
    assert.ok(topics[g.topic] && g.summary && g.body.length > 2);
    const image = new URL("../../assets/" + (g.cover || g.topic) + ".webp", import.meta.url);
    assert.ok(readFileSync(image).length > 1000);
  }
});

test("normalizes text and rejects invalid fields", () => {
  const clean = validate({ ...draft, author: "  A\u0000B\nC  " }).data;
  assert.equal(clean.author, "AB C");
  for (const field of [{ title: "标题" }, { body: "短" }, { topic: "__proto__" },
    { year: "3000" }, { parent: "not-a-post" }, { stage: "0" }, { author: "A".repeat(21) }])
    assert.ok(validate({ ...draft, ...field }).error);
});

test("only explicitly approved posts are public, no credentials leave storage", async t => {
  const { db, call } = fixture(t);
  const path = "/" + draft.id;
  const res = await call("POST", "", draft);
  assert.equal(res.status, 201);
  assert.equal(res.post.status, "pending");
  assert.equal(res.post.author, "匿名同学");
  assert.equal((await call("POST", "", draft)).status, 200);
  assert.equal((await call("POST", "", { ...draft, title: "另一篇心得" })).status, 409);
  assert.equal((await call("GET", path, null, "a".repeat(64))).status, 404);
  assert.deepEqual((await call()).posts, []);
  assert.equal((await call("GET", path)).post.title, draft.title);
  db.exec("UPDATE posts SET status='declined'");
  assert.deepEqual((await call()).posts, []);
  db.exec("UPDATE posts SET status='published'");
  const publicList = await call("GET", "", null, null, null);
  assert.equal(publicList.posts.length, 1);
  assert.ok(!("token_hash" in publicList.posts[0]));
  assert.ok(!("seq" in publicList.posts[0]));
  assert.equal((await call("DELETE", path, null, "a".repeat(64))).status, 404);
  assert.equal((await call()).posts.length, 1);
  assert.equal((await call("DELETE", path)).post.status, "withdrawn");
  assert.equal(db.prepare("SELECT body FROM posts").get().body, "");
  assert.equal((await call("POST", "", draft)).status, 409);
  assert.deepEqual((await call()).posts, []);
});

test("cross-origin checks, authorization, consent, rate limit and pagination", async t => {
  const { call, env } = fixture(t);
  assert.equal((await call("OPTIONS")).headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal((await call("POST", "", draft, token, "https://other.example")).status, 403);
  assert.equal((await call("POST", "", draft, token, null)).status, 403);
  assert.equal((await call("POST", "", draft, null)).status, 401);
  assert.equal((await call("POST", "", { ...draft, consent: false })).status, 400);
  assert.equal((await call("POST", "", { ...draft, id: [draft.id] })).status, 400);
  assert.equal((await call("GET", "?after=-1")).status, 400);
  env.SUBMISSIONS.limit = () => ({ success: false });
  assert.equal((await call("POST", "", draft)).status, 429);
});

test("follow-ups require a public original and page cursors preserve order", async t => {
  const { db, call } = fixture(t);
  await call("POST", "", draft);
  const next = { ...draft, id: crypto.randomUUID(), parent: draft.id };
  assert.equal((await call("POST", "", next)).status, 400);
  db.exec("UPDATE posts SET status='published'");
  for (let i = 0; i < 50; i++)
    assert.equal((await call("POST", "", { ...next, id: crypto.randomUUID() })).status, 201);
  db.exec("UPDATE posts SET status='published'");
  const first = await call();
  assert.equal(first.posts.length, 50);
  const last = await call("GET", "?after=" + first.next);
  assert.equal(last.posts.length, 1);
  assert.equal(last.posts[0].parent, draft.id);
  assert.equal(last.next, null);
});

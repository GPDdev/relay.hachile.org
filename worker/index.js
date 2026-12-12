import { validate, editorialIds, uuidPattern } from "../shared.js";

const publicFields = "id, title, topic, stage, major, course, year, author, body, parent, created";

async function sha256(value) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function listPosts(db, url, send) {
  const after = Number(url.searchParams.get("after") || 0);
  if (!Number.isSafeInteger(after) || after < 0) return send({ error: "页码无效。" }, 400);
  const { results } = await db.prepare(
    "SELECT seq, " + publicFields + " FROM posts WHERE status = 'published' AND seq > ? ORDER BY seq LIMIT 51"
  ).bind(after).all();
  const next = results.length > 50 ? results[49].seq : null;
  return send({ posts: results.slice(0, 50).map(({ seq, ...post }) => post), next });
}

async function submit(request, env, hash, send) {
  const { success } = await env.SUBMISSIONS.limit({ key: request.headers.get("CF-Connecting-IP") || "local" });
  if (!success) return send({ error: "投稿过于频繁，请一分钟后再试。" }, 429);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return send({ error: "请以 JSON 格式提交。" }, 415);
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 32768) return send({ error: "稿件过长或为空。" }, 413);
  const input = await request.json().catch(() => null);
  if (!input || typeof input.id !== "string" || !uuidPattern.test(input.id) || input.consent !== true)
    return send({ error: "请确认已同意审核通过后公开投稿。" }, 400);
  const { data, error } = validate(input);
  if (error) return send({ error }, 400);
  const db = env.DB;
  if (data.parent && !editorialIds.includes(data.parent)) {
    const parent = await db.prepare("SELECT id FROM posts WHERE id = ? AND status = 'published'")
      .bind(data.parent).first();
    if (!parent) return send({ error: "原文已不可用，请取消关联后再投稿。" }, 400);
  }

  // A retry after an interrupted response must never duplicate or revive a post.
  const result = await db.prepare(
    "INSERT INTO posts (id, token_hash, title, topic, stage, major, course, year, author, body, parent) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING"
  ).bind(input.id, hash, data.title, data.topic, data.stage, data.major, data.course,
    data.year, data.author, data.body, data.parent).run();
  const saved = await db.prepare("SELECT status, " + publicFields + " FROM posts WHERE id = ? AND token_hash = ?")
    .bind(input.id, hash).first();
  if (!saved || Object.keys(data).some(key => saved[key] !== data[key]))
    return send({ error: "这篇稿件已提交或撤回，请在我的投稿中核对后再写一篇。" }, 409);
  return send({ post: saved }, result.meta.changes ? 201 : 200);
}

async function authorPost(db, method, id, hash, send) {
  if (method === "DELETE") {
    // Keep the random ID as a tombstone. Discard the text and identifying fields.
    await db.prepare(
      "UPDATE posts SET status = 'withdrawn', title = '', topic = '', stage = '', major = '', " +
      "course = '', year = '', author = '', body = '', parent = '' WHERE id = ? AND token_hash = ?"
    ).bind(id, hash).run();
  }
  const post = await db.prepare("SELECT status, " + publicFields + " FROM posts WHERE id = ? AND token_hash = ?")
    .bind(id, hash).first();
  if (!post) return send({ error: "稿件不存在或本机凭据无效。" }, 404);
  return send({ post });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin");
    const headers = new Headers({ "cache-control": "no-store", "vary": "Origin" });
    const send = (data, status = 200) => Response.json(data, { status, headers });
    if (origin && origin !== env.SITE_ORIGIN) return send({ error: "来源不受支持。" }, 403);
    if (origin) headers.set("access-control-allow-origin", origin);
    if (request.method === "OPTIONS") {
      headers.set("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
      headers.set("access-control-allow-headers", "Content-Type, Authorization");
      headers.set("access-control-max-age", "86400");
      return new Response(null, { status: 204, headers });
    }
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/posts" && request.method === "GET")
        return await listPosts(env.DB, url, send);
      if (!origin) return send({ error: "请从同济接力网站操作。" }, 403);
      const token = request.headers.get("authorization")?.match(/^Bearer ([0-9a-f]{64})$/);
      if (!token) return send({ error: "缺少投稿凭据。" }, 401);
      const hash = await sha256(token[1]);
      if (url.pathname === "/api/posts" && request.method === "POST")
        return await submit(request, env, hash, send);
      const id = url.pathname.match(/^\/api\/posts\/([^/]+)$/)?.[1];
      if (id && uuidPattern.test(id) && ["GET", "DELETE"].includes(request.method))
        return await authorPost(env.DB, request.method, id, hash, send);
      return send({ error: "请求地址无效。" }, 404);
    } catch {
      return send({ error: "服务暂时不可用，请稍后重试。" }, 503);
    }
  },
};

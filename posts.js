// Only the reader's browser retains the original random withdrawal keys.
const api = location.hostname === "127.0.0.1" || location.hostname === "localhost"
  ? "http://127.0.0.1:8796/api/posts" : "https://relay-api.hachile.org/api/posts";

export function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem("relay:" + key)) ?? fallback; }
  catch { return fallback; }
}

export function store(key, value) {
  try {
    if (value == null) localStorage.removeItem("relay:" + key);
    else localStorage.setItem("relay:" + key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

async function request(path, token, method = "GET", body) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (body) headers["Content-Type"] = "application/json";
  let response, result;
  try {
    response = await fetch(api + path, {
      method, headers, body, signal: AbortSignal.timeout(15000), referrerPolicy: "no-referrer",
    });
    result = await response.json();
  } catch {
    throw new Error("暂时无法连接接力站，请稍后重试。");
  }
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

export async function publicPosts() {
  const posts = [];
  let after = 0;
  do {
    const page = await request("?after=" + after);
    posts.push(...page.posts);
    after = page.next;
  } while (after);
  return posts.reverse();
}

export async function ownPosts() {
  const entries = Object.entries(read("keys", {})).reverse();
  const results = await Promise.allSettled(entries.map(([id, token]) => request("/" + id, token)));
  return {
    posts: results.filter(r => r.status === "fulfilled" && r.value.post.status !== "withdrawn")
      .map(r => r.value.post),
    failed: results.some(r => r.status === "rejected" && r.reason.status !== 404),
  };
}

export async function submit(data) {
  // Persist before sending. Reuse this ID on a retry even if the response was lost.
  const keys = read("keys", {});
  let id = read("sending", null);
  if (!id || !keys[id]) {
    id = crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    keys[id] = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    if (!store("keys", keys) || !store("sending", id))
      throw new Error("请允许本地存储以便保存撤回凭据。");
  }
  const body = JSON.stringify({ ...data, id, consent: true });
  const { post } = await request("", keys[id], "POST", body);
  store("sending", null);
  return post;
}

export async function withdraw(id) {
  const keys = read("keys", {});
  const { post } = await request("/" + id, keys[id], "DELETE");
  if (post.status === "withdrawn") {
    delete keys[id];
    store("keys", keys);
    if (read("sending", null) === id) store("sending", null);
  }
}

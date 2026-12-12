import { mountUniGun } from "./unigun.js";
import { t, guides, topics } from "./language.js";
import { stages, validate, editorialIds, uuidPattern } from "./shared.js";
import { publicPosts, ownPosts, submit, withdraw, read, store } from "./posts.js";

const $ = selector => document.querySelector(selector);
const query = $("#query"), filters = $("#filters"), reader = $("#reader");
const writing = $("#writing"), composer = $("#composer"), stories = $("#stories");
const statusLabels = { pending: t("待审核"), declined: t("未通过"), published: t("已公开") };
const htmlChars = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => htmlChars[c]);
const icon = name => `<svg aria-hidden="true"><use href="/assets/icons.svg#${name}"/></svg>`;
const fold = text => (text || "").toLowerCase().replace(/\s/g, "");
let page = "explore", topic = "", criteria = {}, posts = [], mine = [];
let saved = new Set(), synced = false;
let loading = true, mineLoading = false, offline = false, mineError = false;
let timer;
const allPosts = () => [...posts, ...guides];
const find = id => allPosts().find(p => p.id === id);
const articleId = () => location.hash.match(/^#story\/([a-z0-9-]+)$/)?.[1];
const byline = p => p.author ? [p.author === "匿名同学" ? t("匿名同学") : p.author, p.year && t("{n} 级", p.year)].filter(Boolean).join("  ")
  : (p.source ? t("原文整理") : t("站内指南"));

function notify(message) {
  const toast = $("#toast");
  const dialog = $("dialog[open]");
  (dialog || document.body).append(toast);
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => toast.hidden = true, 2700);
}

function ask(title, message) {
  const dialog = $("#confirm");
  $("#confirm-title").textContent = title;
  $("#confirm p").textContent = message;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true }));
}

function mark(id) {
  const selected = saved.has(id);
  const title = selected ? t("取消收藏") : t("收藏文章");
  return `<button class="bookmark" data-save="${id}" title="${title}" aria-label="${title}" aria-pressed="${selected}">${icon("bookmark")}</button>`;
}

async function toggleSaved(id) {
  const active = document.activeElement;
  if (!await account.toggle(id)) {
    if (!account.user) notify(t("请允许浏览器存储后再收藏。"));
    return;
  }
  if (active?.dataset.save && document.activeElement === document.body) {
    (reader.open ? reader : stories).querySelector(`[data-save="${id}"]`)?.focus({ preventScroll: true });
  }
  notify(saved.has(id) ? t("已加入我的收藏") : t("已取消收藏"));
}

function meta(post, full = false) {
  const tags = [t(post.stage), full && post.major, post.course].filter(Boolean).map(esc).join(" / ");
  return `<div class="meta"><span class="tag ${post.topic}">${topics[post.topic]}</span>${tags}</div>`;
}

function cover(post, lazy = false) {
  return `<img class="cover" src="/assets/${post.cover || post.topic}.webp" alt="" ${lazy ? 'loading="lazy"' : ""}>`;
}

function card(p, index) {
  const personal = page === "mine";
  const attrs = personal ? `href="#mine" data-owned="${p.id}"` : `href="#story/${p.id}"`;
  return `<article class="card">
    ${cover(p, index > 2)}
    <div class="card-text">
      ${meta(p)}
      <h2><a ${attrs}>${esc(p.title)}</a></h2>
      <p class="summary">${esc(p.summary || p.body.slice(0, 130))}</p>
      <div class="card-bottom">${icon(p.author ? "pen" : p.source ? "link" : "folder")}${esc(byline(p))}
        ${personal ? `<span class="status">${statusLabels[p.status]}</span>` : ""}
      </div>
    </div>
    ${personal ? "" : mark(p.id)}
  </article>`;
}

function matching(p) {
  const { stage, major, course, year } = criteria;
  if ((topic && topic !== p.topic) || (stage && stage !== p.stage) || (year && year !== p.year)
      || (major && !fold(p.major).includes(fold(major))) || (course && !fold(p.course).includes(fold(course)))) return false;
  if (!query.value.trim()) return true;
  const text = fold([p.title, p.summary, t(p.stage), p.major, p.course, topics[p.topic], byline(p),
    Array.isArray(p.body) ? p.body.flat().join(" ") : p.body].join(" "));
  return query.value.trim().split(/\s+/).every(word => text.includes(fold(word)));
}

function empty() {
  const absent = page === "saved" && !saved.size;
  if (page === "mine" && mineLoading || page !== "mine" && !absent && loading)
    return `<div class="empty">${t("正在读取经验…")}</div>`;
  if (page === "mine")
    return `<div class="empty">${icon("pen")}<h2>${mineError ? t("暂时读不到投稿") : t("还没有已提交的经验")}</h2>
      <p>${t("从一个你曾经想问的问题开始写。")}</p><button class="primary" data-write>${t("写经验")}</button></div>`;
  if (absent) return `<div class="empty">${icon("bookmark")}<h2>${t("收藏夹还是空的")}</h2>
    <p>${t("点文章右上角的书签，就能在这里找到它。")}</p><a class="text-link" href="#explore">${t("去经验广场看看")}</a></div>`;
  return `<div class="empty">${icon("search")}<h2>${t("没有找到匹配的经验")}</h2>
    <p>${t("试试其他关键词或年级，也欢迎写下你的经历。")}</p><button class="plain" data-reset>${t("清除条件")}</button></div>`;
}

function render() {
  const personal = page === "mine", explore = page === "explore";
  $("#hero").hidden = !explore;
  $(".inner-title").hidden = explore;
  $("#page-heading").textContent = personal ? t("我的投稿") : t("我的收藏");
  $("#page-note").textContent = personal ? t("在本浏览器查看稿件进度或撤回投稿。清除浏览数据会丢失撤回凭据。")
    : synced ? t("收藏已同步至 UniGun。") : t("你在这个浏览器里收藏的经验。");
  $("#tools").hidden = personal;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === "#" + page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  for (const el of $("#topics").children) el.setAttribute("aria-pressed", el.dataset.topic === topic);
  const applied = Object.entries(criteria).map(([key, val]) => key === "stage" ? t(val) : val).filter(Boolean);
  $("#applied").hidden = !applied.length;
  $("#applied span").textContent = applied.join(" / ");
  const draft = read("draft", null);
  $("#draft").hidden = !personal || !draft;
  if (draft) $("#draft").innerHTML = `<div><span>${t("本机草稿")}</span>${esc(draft.title || t("无标题"))}</div><button class="plain" data-write>${t("继续写")}</button>`;
  const list = personal ? mine : allPosts().filter(p => (explore || saved.has(p.id)) && matching(p));
  $("#results").textContent = t("共 {n} 篇经验", list.length);
  stories.innerHTML = list.length ? list.map(card).join("") : empty();
  $("#notice").hidden = !(personal ? mineError : offline);
  $("#notice").innerHTML = (personal ? t("目前有投稿无法读取。") : t("投稿服务暂时无法连接，仍可浏览站内文章。")) +
    ` <button class="plain" data-retry>${t("重新连接")}</button>`;
}

function expandFilters(open) {
  filters.hidden = !open;
  $(".filter-toggle").setAttribute("aria-expanded", open);
}

function reset() {
  query.value = "";
  topic = "";
  criteria = {};
  filters.reset();
  $("#topics").scrollLeft = 0;
  expandFilters(false);
}

function initFilters() {
  for (const [key, name] of Object.entries({ "": t("全部"), ...topics })) {
    $("#topics").insertAdjacentHTML("beforeend", `<button data-topic="${key}">${icon(key || "all")}${name}</button>`);
    if (key) writing.elements.topic.add(new Option(name, key));
  }
  for (const s of stages) {
    filters.elements.stage.add(new Option(t(s), s));
    writing.elements.stage.add(new Option(t(s), s));
  }
  $("#topics").onclick = e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    topic = btn.dataset.topic;
    btn.scrollIntoView({ inline: "nearest", block: "nearest" });
    render();
  };
  $(".filter-toggle").onclick = () => expandFilters(filters.hidden);
  filters.onsubmit = e => {
    e.preventDefault();
    criteria = Object.fromEntries(new FormData(filters));
    expandFilters(false);
    render();
  };
  filters.onreset = () => { criteria = {}; render(); };
  $("#clear").onclick = () => { reset(); render(); };
  query.oninput = render;
  $(".search").onsubmit = e => {
    e.preventDefault();
    render();
    $(".toolbar").scrollIntoView({ block: "start" });
    stories.focus({ preventScroll: true });
  };
}

function suggestions() {
  for (const name of ["major", "course"]) {
    const options = allPosts().flatMap(p => p[name]?.split(/、|, /) ?? []).filter(Boolean);
    $("#" + name + "-list").replaceChildren(...[...new Set(options)].map(item => new Option(item, item)));
  }
}

function readStory(p, personal = false) {
  const article = $("#reader article");
  if (!p) {
    article.innerHTML = `<div class="empty"><h2 id="story-title">${t("暂时找不到这篇经验")}</h2><p>${t("文章可能已撤回或尚未公开。")}</p><button data-close class="plain">${t("返回列表")}</button></div>`;
  } else {
    const original = find(p.parent);
    const replies = posts.filter(child => child.parent === p.id);
    const body = Array.isArray(p.body) ? p.body.map(section => Array.isArray(section)
      ? `<h3>${esc(section[0])}</h3><p>${esc(section[1])}</p>` : `<p>${esc(section)}</p>`).join("")
      : `<p>${esc(p.body)}</p>`;
    const links = (p.source ? `<p class="byline">${t("原文")} / ${esc(p.source)}</p>` : "") +
      (p.link ? `<a class="article-link" href="${esc(p.link[1])}" target="_blank" rel="noopener noreferrer">${icon("external")}${esc(p.link[0])}</a>` : "");
    article.innerHTML = `${cover(p)}<div class="article-body">
      ${meta(p, true)}<h2 id="story-title">${esc(p.title)}</h2>
      <p class="byline">${esc(byline(p))} ${p.created ? new Date(p.created * 1000).toLocaleDateString(document.documentElement.lang) : ""} ${personal ? statusLabels[p.status] : ""}</p>
      ${original ? `<a class="article-link" href="#story/${original.id}">${icon("return")}${t("接力自")} / ${esc(original.title)}</a>` : ""}
      ${body}${links}
      ${replies.length ? `<h3>${t("接着这篇写的经验")}</h3>` : ""}
      ${replies.map(r => `<a class="article-link" href="#story/${r.id}">${esc(r.title)}</a>`).join("")}
      <div class="actions">
        ${personal ? `<button class="plain" data-close>${t("返回投稿")}</button><button class="plain error" data-withdraw="${p.id}">${t("撤回投稿")}</button>`
          : `${mark(p.id)}<button class="plain" data-share>${icon("link")}${t("复制链接")}</button>
            <button class="primary" data-write="${p.id}">${icon("pen")}${t("接着写")}</button>`}
      </div></div>`;
  }
  if (!reader.open) reader.showModal();
  reader.scrollTop = 0;
}

function route() {
  const id = articleId();
  if (id) {
    if (find(id) || !loading) readStory(find(id));
    return;
  }
  reader.close();
  const previous = page;
  page = ["#saved", "#mine"].includes(location.hash) ? location.hash.slice(1) : "explore";
  if (page !== previous) {
    reset();
    window.scrollTo(0, 0);
  }
  if (page === "mine") refreshMine();
  else render();
}

function closeReader() {
  if (articleId()) history.replaceState(null, "", "#" + page);
  reader.close();
}

async function refreshMine() {
  mineLoading = true;
  render();
  const result = await ownPosts();
  mine = result.posts;
  mineError = result.failed;
  mineLoading = false;
  if (page === "mine") render();
}

async function refresh() {
  try {
    posts = await publicPosts();
    offline = false;
  } catch { offline = true; }
  loading = false;
  suggestions();
  render();
  // A guide can open immediately from a shared URL, before its replies arrive.
  if (articleId()) {
    const position = reader.scrollTop;
    readStory(find(articleId()));
    reader.scrollTop = position;
  }
}

function updateDraft(save = true) {
  const fields = Object.fromEntries(new FormData(writing));
  delete fields.consent;
  $("#word-count").textContent = fields.body.length + " / 5000";
  const parent = find(fields.parent);
  $(".parent-note").hidden = !fields.parent;
  $(".parent-note span").textContent = parent ? `${t("接力自")} / ${parent.title}` : t("原文暂时无法读取");
  const filled = Object.values(fields).some(Boolean);
  if (save) {
    const ok = store("draft", filled ? fields : null);
    $("#draft-status").textContent = ok ? (filled ? t("草稿已保存在本机") : "") : t("本机存储不可用");
  }
}

async function compose(parentId) {
  let draft = read("draft", {});
  if (parentId && Object.keys(draft).length && draft.parent !== parentId) {
    if (!await ask(t("替换当前草稿？"), t("已有一份其他文章的本机草稿。确认后会清空它，开始这篇接力。"))) return;
    store("sending", null);
    draft = {};
  }
  if (reader.open) closeReader();
  writing.reset();
  $("#form-error").hidden = true;
  for (const [name, value] of Object.entries(draft)) {
    if (writing.elements[name] && name !== "consent") writing.elements[name].value = value;
  }
  const parent = find(parentId);
  if (parent && !draft.parent) {
    writing.elements.parent.value = parent.id;
    writing.elements.topic.value = parent.topic;
    writing.elements.stage.value = parent.stage || "";
  }
  $("#draft-status").textContent = "";
  updateDraft();
  composer.showModal();
  composer.scrollTop = 0;
  writing.elements.title.focus({ preventScroll: true });
}

function fail(message) {
  $("#form-error").textContent = message;
  $("#form-error").hidden = false;
  $("#form-error").scrollIntoView({ block: "nearest" });
}

writing.oninput = () => { $("#form-error").hidden = true; updateDraft(); };
$(".parent-note button").onclick = () => { writing.elements.parent.value = ""; updateDraft(); };
$("#discard").onclick = async () => {
  if (!await ask(t("清空草稿？"), t("这将删除本机保存的草稿。已经提交的文章会保留。"))) return;
  writing.reset();
  writing.elements.parent.value = "";
  store("sending", null);
  $("#form-error").hidden = true;
  updateDraft();
};
writing.onsubmit = async e => {
  e.preventDefault();
  const { data, error } = validate(Object.fromEntries(new FormData(writing)));
  if (error) return fail(t(error));
  if (!writing.elements.consent.checked) return fail(t("请先确认公开授权。"));
  const send = writing.querySelector("[type=submit]");
  send.textContent = t("正在提交…");
  composer.inert = true;
  try {
    await submit(data);
    store("draft", null);
    composer.close();
    if (page === "mine") refreshMine();
    else location.hash = "mine";
    notify(t("投稿已送达，审核通过后将公开展示。"));
  } catch (err) {
    fail(t(err.message));
  } finally {
    composer.inert = false;
    send.textContent = t("提交审核");
  }
};
composer.oncancel = e => { if (composer.inert) e.preventDefault(); };
composer.onclose = () => { if (page === "mine") render(); };
reader.oncancel = e => { e.preventDefault(); closeReader(); };

async function remove(id) {
  if (!await ask(t("确认撤回投稿？"), t("撤回后将清空文章和署名，无法恢复。"))) return;
  try {
    await withdraw(id);
    posts = posts.filter(p => p.id !== id);
    await account.ready;
    if (saved.has(id)) await account.toggle(id);
    closeReader();
    refreshMine();
    notify(t("已撤回投稿。"));
  } catch (err) { notify(t(err.message)); }
}

document.addEventListener("click", async e => {
  const button = e.target.closest("button, a");
  if (!button) return;
  const data = button.dataset;
  if ("close" in data) {
    const dialog = button.closest("dialog");
    if (dialog === reader) closeReader();
    else dialog.close();
  } else if ("write" in data) compose(data.write);
  else if ("save" in data) toggleSaved(data.save);
  else if ("owned" in data) {
    e.preventDefault();
    readStory(mine.find(p => p.id === data.owned), true);
  } else if ("withdraw" in data) remove(data.withdraw);
  else if ("reset" in data) { reset(); render(); }
  else if ("retry" in data) page === "mine" ? refreshMine() : refresh();
  else if ("share" in data) {
    try { await navigator.clipboard.writeText(location.href); notify(t("文章链接已复制")); }
    catch { notify(t("请复制浏览器地址栏中的链接。")); }
  } else if (button.closest(".mast") && button.hash === "#explore") {
    reset();
    render();
    window.scrollTo(0, 0);
  }
});

$("#about").onclick = () => $("#info").showModal();
window.addEventListener("hashchange", route);
initFilters();
suggestions();
const account = mountUniGun({
  site: "relay", root: $("#unigun"), lang: document.documentElement.dataset.locale,
  valid: id => editorialIds.includes(id) || uuidPattern.test(id),
  read: () => read("saved", []),
  write: ids => store("saved", ids),
  onChange(ids, user) {
    saved = ids;
    synced = Boolean(user);
    if (page === "saved") render();
    for (const button of document.querySelectorAll("[data-save]")) {
      const selected = saved.has(button.dataset.save);
      if (button.getAttribute("aria-pressed") !== String(selected)) button.outerHTML = mark(button.dataset.save);
    }
  }
});
route();
refresh();

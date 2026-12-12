import { guides as original } from "./guides.js";
import { topics as topicNames } from "./shared.js";

const lang = document.documentElement.dataset.locale;
const { messages, articles } = lang === "zh" ? { messages: {} } : await import(`./locales/${lang}.js`);

export const t = (key, n) => {
  if (!key || lang === "zh") return n === undefined ? key : key.replace("{n}", n);
  const text = Object.hasOwn(messages, key) ? messages[key] : messages["资料投递失败，请稍后重试。"];
  return n === undefined ? text : text.replace("{n}", n);
};
export const topics = Object.fromEntries(Object.entries(topicNames).map(([key, value]) => [key, t(value)]));
export const guides = original.map(item => {
  if (!articles) return item;
  const [title, summary, intro, a, b, c, source] = articles[item.id];
  return { ...item, title, summary, body: [intro, a, b, c], source,
    major: t(item.major), course: t(item.course),
    link: item.link && [t(item.link[0]), item.link[1]] };
});

const picker = document.querySelector("#language");
picker.onchange = () => {
  location.assign(picker.value + location.search + location.hash);
};
window.addEventListener("pageshow", () => { picker.value = lang === "zh" ? "/" : "/" + lang + "/"; });

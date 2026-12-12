// Generate language-specific entry points, keeping the Chinese homepage as the template.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { guides } from "./guides.js";
import { topics, stages } from "./shared.js";
import assert from "node:assert/strict";

const html = readFileSync("index.html", "utf8");
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const langs = ["fz", "en", "ja", "ko", "de", "fr", "it"];
const localized = await Promise.all(langs.map(code => import(`./locales/${code}.js`)));
const keys = Object.keys(localized[0].messages).sort();
for (const [i, code] of langs.entries()) {
  const { messages, articles } = localized[i];
  assert.deepEqual(Object.keys(messages).sort(), keys);
  const tr = text => {
    if (text.trim() === "使用条款与隐私说明") return {"zh": "使用条款与隐私说明", "fz": "使用條款與隱私說明", "en": "Terms and privacy", "ja": "利用規約とプライバシー", "ko": "이용약관 및 개인정보 처리 안내", "de": "Nutzungsbedingungen und Datenschutz", "fr": "Conditions et confidentialité", "it": "Condizioni e privacy"}[code];
    if (!/[\u3400-\u9fff]/u.test(text)) return text;
    assert(messages[text.trim()], `${code} missing text <${text}>`);
    return text.replace(text.trim(), escape(messages[text.trim()]));
  };
  for (const name of [...Object.values(topics), ...stages]) tr(name);
  for (const guide of guides) {
    const entry = articles[guide.id];
    assert(entry?.length === (guide.source ? 7 : 6), guide.id);
    assert(entry.slice(3, 6).every(pair => pair.length === 2));
    assert(entry.flat().every(v => typeof v === "string" && v.trim()));
  }
  const banner = messages["把经验，传给"] + messages["下一届"];
  const title = messages["同济接力"] + " | " + banner;
  const summary = messages["选课、科研、竞赛和校园生活，看看同济同学怎么说。"];
  const page = html
    .replace('lang="zh-CN" data-locale="zh"', `lang="${code === "fz" ? "zh-Hant" : code}" data-locale="${code}"`)
    .replace('rel="canonical" href="https://relay.hachile.org/"', `rel="canonical" href="https://relay.hachile.org/${code}/"`)
    .replace('value="/" selected', 'value="/"')
    .replace(`value="/${code}/"`, `value="/${code}/" selected`)
    .replace(/<title>.*<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]+"/g, (_, start) => start + escape(summary) + '"')
    .replace(/(<meta property="og:title" content=")[^"]+"/, (_, start) => start + escape(title) + '"')
    .replace(/(aria-label|placeholder)="([^"]+)"/g, (_, attr, text) => `${attr}="${tr(text)}"`)
    .replace(/(<[^>]+>)([^<]+)/g, (_, tag, text) => {
      if (tag.startsWith("<title") || tag.startsWith("<option lang=")) return tag + text;
      return tag + tr(text);
    });
  assert(!/<a .*?href="https?:\/\/[^"]*hachile\.org\//.test(page));
  if (process.argv.includes("--check")) assert.equal(readFileSync(code + "/index.html", "utf8").replaceAll("\r\n", "\n"), page.replaceAll("\r\n", "\n"));
  else {
    mkdirSync(code, { recursive: true });
    writeFileSync(code + "/index.html", page);
  }
  console.log(code, guides.length, "guides");
}

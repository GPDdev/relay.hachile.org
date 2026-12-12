# 同济经验接力

<div align="center"><img alt="Tests: Node" src="https://img.shields.io/badge/tests-node%20test-blue"> <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green"> <img alt="Version: 1.26" src="https://img.shields.io/badge/version-1.26-lightgrey"> <img alt="Language: JavaScript" src="https://img.shields.io/badge/language-JavaScript-orange"></div>

`relay.hachile.org` 面向想把亲身经历留给下一届同学的同济学生。文章按主题和适合阅读的阶段整理，涵盖选课、科研入门、竞赛、转专业、交流交换、校园生活和毕业去向。

[进入同济接力](https://relay.hachile.org/) ｜ [投稿指南](#怎样写一篇经验) ｜ [本地运行](#本地运行) ｜ [稿件审核](#稿件审核) ｜ [部署](#部署) ｜ [许可](#许可)

在广场搜索关键词，或按适合年级、专业、课程和投稿人的入学年份筛选。点书签可以稍后再读。看到前一届的经历时，选「接着写」，补上今年的变化。审核通过后，原文下方会列出后续文章，后续文章也会指回原文。

![同济接力的校园插画](./assets/campus.webp)

## 语言版本

右上角的语言菜单可以切换[简体中文](https://relay.hachile.org/)、[繁體中文](https://relay.hachile.org/fz/)、[English](https://relay.hachile.org/en/)、[日本語](https://relay.hachile.org/ja/)、[한국어](https://relay.hachile.org/ko/)、[Deutsch](https://relay.hachile.org/de/)、[Français](https://relay.hachile.org/fr/) 和 [Italiano](https://relay.hachile.org/it/)。每种语言都提供独立的静态入口和九篇本地化文章。读者投稿保留原文，切换语言会保留收藏、草稿和本机撤回凭据。

访客的[我的收藏](https://relay.hachile.org/#saved)保存在当前浏览器。登录 [UniGun](https://unigun.hachile.org/) 后只同步收藏的公开文章编号。点击「导入本机收藏」可把原有收藏加入账号，退出本站后仍可查看本机收藏。草稿、投稿内容、署名和撤回凭据都不会发送给 UniGun。

根目录的 `index.html` 是简体中文入口和页面模板，`locales/` 保存其他语言的文案与文章。修改模板或译文后，在根目录运行 `node build.mjs` 生成七个入口并提交。使用 `node build.mjs --check` 验证生成结果、译文键名与文章结构。

## 怎样写一篇经验

从一个具体问题写起。比如第一次参加竞赛时，队友是怎么找到的？第一次分工出了什么问题？如果重来一次，你会提前做哪件事？

| 内容 | 建议 |
| --- | --- |
| 背景 | 写清时间、适用年级和必要的专业背景 |
| 过程 | 说明实际试过的办法、花费的时间和遇到的问题 |
| 结果 | 交代哪些办法奏效，哪些条件可能已经变化 |
| 资料 | 引用通知时附上原始链接和发布日期 |

个人经验有时效性，涉及截止日期、课程要求或申请资格时，请核对当期正式通知。分享前请去掉他人的姓名、联系方式和未公开材料。

点击「写经验」填写标题、主题和正文，确认公开授权后提交。署名、入学年份、适合年级、专业和课程可以留空。正文为 40 到 5000 个字符。浏览器自动保存一份本地草稿，投稿成功后清除草稿。

## 本地运行

前端是原生 HTML、CSS 和 JavaScript 模块，无需打包。开发时使用 Node.js 24、npm 和 Python 3。在项目根目录启动前端。

```sh
python -m http.server 8026 --bind 127.0.0.1
```

单独联调收藏时可改用 `python -m http.server 18798 --bind 127.0.0.1`，启动 [UniGun 本地服务](https://github.com/GPDdev/unigun.hachile.org) 后访问 [localhost:18798](http://localhost:18798/)。其余预览端口仅支持访客收藏。测试投稿请使用上面的 8026 端口。

另开终端，从项目根目录启动本地 Worker 和 D1。

```sh
cd worker
npm ci
npm test
npm run db:local
npm run dev
```

打开 [本地首页](http://127.0.0.1:8026/)。本地 Worker 在 `127.0.0.1:8796` 接收该来源的请求。线上 API 不可用时，读者仍然可以浏览前端自带的九篇文章。

| 文件 | 作用 |
| --- | --- |
| `index.html`、`style.css` | 桌面与移动布局、阅读和投稿对话框 |
| `app.js`、`posts.js` | 筛选、收藏、草稿、文章关联和投稿凭据 |
| `guides.js`、`shared.js` | 站内指南、原文整理、主题和前后端共用的校验规则 |
| `worker/index.js`、`worker/migrations/` | Cloudflare Worker 和 D1 表结构 |
| `worker/test/api.test.mjs` | 在 SQLite 内存库中验证审核隔离、鉴权、幂等提交、撤回及关联 |

## 稿件审核

新投稿默认进入待审队列。管理员登录 Cloudflare，进入 D1 数据库 `tongji-relay` 的 Console，先查阅待审内容。无需向站点提交或公开管理令牌。

```sql
SELECT id, title, topic, stage, major, course, year, author, body, parent,
       datetime(created, 'unixepoch', '+8 hours') AS submitted_at
FROM posts WHERE status = 'pending' ORDER BY seq;
```

核对隐私、出处和内容后，将下方的 `POST_UUID` 替换为该条记录的 id，只执行对应的一条语句。刷新广场即可看到通过的文章。

```sql
-- 通过
UPDATE posts SET status = 'published' WHERE id = 'POST_UUID' AND status = 'pending';
-- 退回
UPDATE posts SET status = 'declined' WHERE id = 'POST_UUID' AND status = 'pending';
```

读者在原浏览器打开「我的投稿」可以查状态和撤回。清除站点数据会丢失本机收藏、草稿和撤回凭据。撤回会清空文章、署名及其他填写的内容，保留随机编号、凭据摘要、时间和撤回状态，以避免重试时恢复旧稿。已提交的内容由站长审核，请勿写入隐私。

### 接口

生产端点为 `https://relay-api.hachile.org`。投稿、查询自己的稿件和撤回需要站点来源及 `Authorization: Bearer <token>`。每篇文章使用独立的 32 字节随机凭据，数据库只保存 SHA-256 摘要。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/posts?after=0` | 仅返回已公开文章，每页至多 50 篇，继续请求时带上响应中的 next |
| POST | `/api/posts` | 使用 UUID v4、授权确认和文章字段提交，网络中断后可用同一 ID 和凭据重试 |
| GET | `/api/posts/:id` | 凭本机密钥读取自己的稿件和审核状态 |
| DELETE | `/api/posts/:id` | 撤回自己的稿件 |

## 部署

GitHub Pages 从 `main` 的根目录发布。域名由 `CNAME` 指定，`.nojekyll` 保留原始静态文件。Worker 独立部署，前端提交不会自动更新后端。首次自建时先创建独立 D1 库，换掉 `worker/wrangler.jsonc` 中的数据库绑定、域名、来源和限流命名空间，并同步修改 `posts.js`、`CNAME` 与网页元数据。

```sh
cd worker
npm run db:remote
npm run deploy
```

生产写入启用了按来源校验、参数绑定和 Cloudflare 速率限制。不要提交本地数据库、环境变量文件和任何投稿凭据。

## 参与维护

欢迎提交修正和补充。添加站内指南时，同步更新 `guides.js`、`shared.js` 的文章编号和七份译文。整理已有文章时标明原文标题。提交前运行测试，并在手机和桌面检查语言切换、搜索、接力链接、投稿和撤回。

## 许可

程序代码采用 [MIT](./LICENSE)。正文、投稿及引用资料的权利归各自作者所有。标题字形来自 Noto Serif SC，遵循 [SIL Open Font License](./assets/OFL.txt)。[插画制作记录](./docs/illustrations.md) 列出了配图文件及生成提示词。

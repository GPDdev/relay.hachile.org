// The browser and the submission API use the same topics and field limits.
export const topics = {
  study: "选课学习",
  research: "科研入门",
  competition: "竞赛实践",
  major: "转专业",
  exchange: "交流交换",
  community: "校园生活",
  career: "毕业去向",
};

export const stages = ["大一", "大二", "大三", "大四及以上", "研究生", "毕业后"];
export const editorialIds = ["timetable", "first-paper", "first-contest", "oxford", "major-plan",
  "club", "interview", "factory", "term-paper"];
export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function clean(value, multiline = false) {
  if (typeof value !== "string") return "";
  const text = value.normalize("NFC").replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  return multiline ? text : text.replaceAll("\n", " ");
}

export function validate(input) {
  const data = {
    title: clean(input.title),
    topic: clean(input.topic),
    stage: clean(input.stage),
    major: clean(input.major),
    course: clean(input.course),
    year: clean(input.year),
    author: clean(input.author) || "匿名同学",
    body: clean(input.body, true),
    parent: clean(input.parent),
  };
  if (!Object.hasOwn(topics, data.topic)) return { error: "请选择一个经验主题。" };
  if (data.stage && !stages.includes(data.stage)) return { error: "请选择适合阅读的年级。" };
  if (data.year && (!/^\d{4}$/.test(data.year) || Number(data.year) < 1907 ||
      Number(data.year) > new Date().getUTCFullYear() + 1)) return { error: "请填写有效的四位入学年份。" };
  if (data.author.length > 20 || data.major.length > 32 || data.course.length > 40)
    return { error: "署名限 20 字，专业限 32 字，课程限 40 字。" };
  if (data.title.length < 4 || data.title.length > 52) return { error: "标题需要 4 到 52 个字符。" };
  if (data.body.length < 40 || data.body.length > 5000) return { error: "正文需要 40 到 5000 个字符。" };
  if (data.parent && !editorialIds.includes(data.parent) && !uuidPattern.test(data.parent))
    return { error: "接力来源无效，请重新选择。" };
  return { data };
}

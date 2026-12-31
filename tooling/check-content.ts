import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import matter from "gray-matter";
import {
  pagePath,
  parsePostPath,
  postRoute,
} from "../packages/theme/src/node/utils/page-path";

interface ContentRules {
  allowedCategories: string[];
  allowedExtensions: string[];
  namePattern: string;
  ignoredDirectories?: string[];
  ignoredFiles?: string[];
  allowedTypes: string[];
  tags: Record<string, string>;
  topics: Record<string, { title: string; tags: string[] }>;
}

interface ValidationContext {
  rules: ContentRules;
  nameRegex: RegExp;
  names: Map<string, string>;
  slugs: Map<string, string>;
  descriptions: Map<string, string>;
  series: Map<string, { part: number; file: string }[]>;
  errors: string[];
}

const contentRoot = path.resolve("packages/content");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

async function validate() {
  const rulesPath = path.join(contentRoot, "content-rules.json");
  const rules: ContentRules = JSON.parse(await readFile(rulesPath, "utf8"));
  if (!isRecord(rules.tags) || !isRecord(rules.topics)) {
    throw new Error("content-rules.json 中的 tags 和 topics 必须为对象");
  }
  const ctx: ValidationContext = {
    rules,
    nameRegex: new RegExp(rules.namePattern),
    names: new Map(),
    slugs: new Map(),
    descriptions: new Map(),
    series: new Map(),
    errors: [],
  };
  checkRules(ctx);

  const entries = await readdir(contentRoot, { withFileTypes: true });
  if (entries.some((entry) => entry.name === "posts" && entry.isDirectory())) {
    await walk(["posts"], ctx);
  } else {
    ctx.errors.push("缺少文章目录 packages/content/posts，不能使用符号链接");
  }
  if (entries.some((entry) => entry.name === "docs" && entry.isDirectory())) {
    await walk(["docs"], ctx);
  }
  await checkLegacyLinks(ctx);

  for (const [name, items] of ctx.series) {
    items.sort((a, b) => a.part - b.part);
    for (const [index, { part, file }] of items.entries()) {
      if (part !== index + 1) {
        ctx.errors.push(
          `系列文章「${name}」的序号不连续，期望 ${index + 1}，实际 ${part}：${file}`,
        );
        break;
      }
    }
  }
  report(ctx.errors);
}

async function checkLegacyLinks({ slugs, errors }: ValidationContext) {
  const legacy: Record<string, string> = JSON.parse(
    await readFile(path.join(contentRoot, "legacy-posts.json"), "utf8"),
  );
  const {
    redirects,
  }: {
    redirects: { source: string; destination: string; permanent?: boolean }[];
  } = JSON.parse(await readFile(path.resolve("vercel.json"), "utf8"));
  const routes = new Set(
    [...slugs.keys()].map((slug) => pagePath(postRoute(slug))),
  );
  const targets = new Map<string, string>();
  for (const { source, destination, permanent } of redirects) {
    if (!source.startsWith("/docs/")) continue;
    if (targets.has(source)) errors.push(`旧地址重复：${source}`);
    if (!permanent || !routes.has(destination)) {
      errors.push(`旧文章须永久跳转到现有文章：${source} → ${destination}`);
    }
    targets.set(source, destination);
  }
  // 已订阅条目的 GUID 由旧地址决定。只改文件名时必须显式保留原 slug。
  for (const [slug, previous] of Object.entries(legacy)) {
    if (!slugs.has(slug)) {
      errors.push(`找不到已发布文章 ${slug}，如已重命名，请保留 slug: ${slug}`);
    } else if (targets.get(previous) !== pagePath(postRoute(slug))) {
      errors.push(`旧地址与订阅标识不匹配：${previous} → ${slug}`);
    }
  }
}

function checkRules(ctx: ValidationContext) {
  for (const [tag, title] of Object.entries(ctx.rules.tags)) {
    if (!ctx.nameRegex.test(tag) || !hasText(title)) {
      ctx.errors.push(`标签需使用小写连字符并填写展示名：tags.${tag}`);
    }
  }
  for (const [slug, topic] of Object.entries(ctx.rules.topics)) {
    if (!ctx.nameRegex.test(slug) || !hasText(topic?.title)) {
      ctx.errors.push(`专题需使用小写连字符并填写标题：topics.${slug}`);
    }
    checkTags(topic?.tags, `topics.${slug}`, ctx);
  }
}

async function walk(parts: string[], ctx: ValidationContext) {
  const dir = parts.join("/");
  const legacy = parts[0] === "docs";
  const entries = await readdir(path.join(contentRoot, dir), {
    withFileTypes: true,
  });
  // 只有带入口的文章目录才能继续向下存放组件，不能把主题目录当作文章。
  if (
    !legacy &&
    parts.length === 3 &&
    !entries.some((entry) => entry.name === "index.md" && entry.isFile())
  ) {
    ctx.errors.push(`文章目录缺少 index.md，不允许多级主题目录：${dir}`);
    return;
  }

  const { rules, errors } = ctx;
  for (const entry of entries) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (rules.ignoredDirectories?.includes(entry.name)) continue;
      if (
        !legacy &&
        parts.length === 1 &&
        !rules.allowedCategories.includes(entry.name)
      ) {
        errors.push(`未登记的文章分类：${file}`);
      }
      await walk([...parts, entry.name], ctx);
      continue;
    }
    if (!entry.isFile()) {
      if (!legacy) errors.push(`不支持的条目类型：${file}`);
      continue;
    }
    if (rules.ignoredFiles?.includes(entry.name)) continue;
    const ext = path.extname(entry.name);
    if (legacy) {
      if (ext === ".md") {
        errors.push(`旧目录仍有文章，请迁移到 posts/：${file}`);
      }
      continue;
    }
    if (!rules.allowedExtensions.includes(ext)) {
      errors.push(`不允许的文件扩展名：${file}`);
    } else if (ext === ".vue") {
      if (parts.length < 3) errors.push(`组件必须放在文章目录内：${file}`);
    } else if (ext === ".md") {
      try {
        await checkPost(file, ctx);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(message.includes(file) ? message : `${file}：${message}`);
      }
    }
  }
}

async function checkPost(file: string, ctx: ValidationContext) {
  const { data } = matter(await readFile(path.join(contentRoot, file), "utf8"));
  const { name, slug } = parsePostPath(file, data.slug);
  const { errors, rules } = ctx;
  function record(values: Map<string, string>, value: string, label: string) {
    const previous = values.get(value);
    if (previous) errors.push(`${label}重复：${file} 和 ${previous}`);
    else values.set(value, file);
  }
  record(ctx.names, name, "文章文件基名");
  record(ctx.slugs, slug, "文章 slug");

  if (!hasText(data.title)) errors.push(`文章缺少标题 title：${file}`);
  if (
    !(data.date instanceof Date || typeof data.date === "string") ||
    !Number.isFinite(new Date(data.date).getTime())
  ) {
    errors.push(`文章缺少有效的发布日期 date：${file}`);
  }
  if (!hasText(data.description)) {
    errors.push(`请为文章填写摘要 description：${file}`);
  } else {
    record(ctx.descriptions, data.description.trim(), "文章摘要");
  }
  for (const field of ["category", "tag", "collection"]) {
    if (Object.hasOwn(data, field)) {
      errors.push(`frontmatter 不允许填写 ${field}：${file}`);
    }
  }
  if (!rules.allowedTypes.includes(data.type)) {
    errors.push(`type 必须为 ${rules.allowedTypes.join("、")} 之一：${file}`);
  }
  checkTags(data.tags, file, ctx);

  const { series } = data;
  if (series === undefined) return;
  if (
    !isRecord(series) ||
    !hasText(series.name) ||
    typeof series.part !== "number" ||
    !Number.isSafeInteger(series.part) ||
    series.part < 1
  ) {
    errors.push(`series 需包含非空名称 name 和正整数 part：${file}`);
    return;
  }
  const items = ctx.series.get(series.name) ?? [];
  items.push({ part: series.part, file });
  ctx.series.set(series.name, items);
}

function checkTags(tags: unknown, source: string, ctx: ValidationContext) {
  if (!Array.isArray(tags) || !tags.length || !tags.every(hasText)) {
    ctx.errors.push(`tags 必须为非空字符串数组：${source}`);
    return;
  }
  if (new Set(tags).size !== tags.length) {
    ctx.errors.push(`tags 中存在重复标签：${source}`);
  }
  for (const tag of tags) {
    if (!Object.hasOwn(ctx.rules.tags, tag)) {
      ctx.errors.push(`检测到未登记的标签 "${tag}"：${source}`);
    }
  }
}

function report(errors: string[]) {
  if (errors.length === 0) {
    return;
  }
  console.error("内容校验失败：");
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exitCode = 1;
}

validate().catch((error) => {
  console.error("内容校验脚本异常", error);
  process.exitCode = 1;
});

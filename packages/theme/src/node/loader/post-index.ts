import type { ContentData } from "vitepress";
import {
  pagePath,
  postIdentity,
  postMeta,
  postRoute,
  type LegacyPosts,
  type Topics,
} from "../utils/page-path";

type PostLink = { title: string; url: string; part: number };

// createContentLoader 的 url 来自磁盘路径，不经过 VitePress rewrites。
export function buildPostIndex(
  raw: ContentData[],
  legacy: LegacyPosts,
  topics: Topics,
) {
  const posts = raw
    .filter(({ frontmatter: f }) => f.title && f.date && f.publish !== false)
    .map((post): ContentData => {
      const { url, frontmatter } = post;
      const file = url
        .slice(1)
        .replace(/\/$/, "/index.md")
        .replace(/\.html$/, ".md");
      const meta = postMeta(file, frontmatter, topics);
      return {
        ...post,
        url: pagePath(postRoute(meta.slug)),
        frontmatter: { ...frontmatter, ...meta },
      };
    })
    .sort((a, b) => {
      const delta =
        +new Date(b.frontmatter.date) - +new Date(a.frontmatter.date);
      if (delta) return delta;
      // 首页同日倒序与旧版保持一致，改分类时不再跳动。
      const left = postIdentity(a.frontmatter.slug, legacy);
      const right = postIdentity(b.frontmatter.slug, legacy);
      return left === right ? 0 : left > right ? -1 : 1;
    });

  const series: Record<string, PostLink[]> = Object.create(null);
  const byTag: Record<string, string[]> = Object.create(null);
  const byTopic: Record<string, string[]> = Object.create(null);
  for (const { url, frontmatter } of posts) {
    const { title, tags, series: group } = frontmatter;
    if (group)
      (series[group.name] ??= []).push({ title, url, part: group.part });
    for (const tag of tags) (byTag[tag] ??= []).push(url);
    for (const id of frontmatter.topics) (byTopic[id] ??= []).push(url);
  }
  for (const [name, items] of Object.entries(series)) {
    items.sort((a, b) => a.part - b.part);
    items.forEach(({ part }, index) => {
      if (part !== index + 1)
        throw new Error(
          `系列文章 ${name} 的序号不连续，期望 ${index + 1}，实际 ${part}`,
        );
    });
  }
  return { posts, series, byTag, byTopic };
}

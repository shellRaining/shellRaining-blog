const segment = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type LegacyPosts = Record<string, string>;
export type Topics = Record<string, { title: string; tags: string[] }>;

export function isPost(file: string) {
  return file.startsWith("posts/");
}

// 源文件只有两种形状。带组件的文章使用目录名，不把 index 当作标识。
export function parsePostPath(file: string, override?: unknown) {
  const match = /^posts\/([^/]+)\/([^/]+?)(?:\.md|\/index\.md)$/.exec(file);
  if (
    !match ||
    !segment.test(match[1]) ||
    !segment.test(match[2]) ||
    match[2] === "index"
  ) {
    throw new Error(
      `文章路径应为 posts/<分类>/<名称>.md 或 posts/<分类>/<名称>/index.md：${file}`,
    );
  }
  const [, category, name] = match;
  const slug = override === undefined ? name : override;
  if (typeof slug !== "string" || !segment.test(slug)) {
    throw new Error(`slug 必须是小写连字符名称：${file}`);
  }
  return { category, name, slug };
}

export function postRoute(slug: string) {
  return `posts/${slug}/index.md`;
}

export function postMeta(
  file: string,
  frontmatter: Record<string, unknown>,
  topics: Topics,
) {
  const { category, slug } = parsePostPath(file, frontmatter.slug);
  const tags = new Set(Array.isArray(frontmatter.tags) ? frontmatter.tags : []);
  return {
    category,
    slug,
    topics: Object.keys(topics).filter((id) =>
      topics[id].tags.some((tag) => tags.has(tag)),
    ),
  };
}

// 老文章沿用最初发给订阅者的标识，新文章使用自己的永久地址。
export function postIdentity(slug: string, legacy: LegacyPosts) {
  return Object.hasOwn(legacy, slug) ? legacy[slug] : pagePath(postRoute(slug));
}

// 输入是 VitePress 重写后的页面路径，非文章页仍沿用站点自身的规则。
export function pagePath(relativePath: string, cleanUrls = false) {
  return (
    "/" +
    relativePath
      .replace(/(^|\/)index\.md$/, "$1")
      .replace(/\.md$/, cleanUrls ? "" : ".html")
  );
}

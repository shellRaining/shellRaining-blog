// 与 VitePress 的 sitemap 一致：目录页保留尾斜杠，普通文章沿用原有后缀。
export function pagePath(relativePath: string, cleanUrls = false) {
  return (
    "/" +
    relativePath
      .replace(/(^|\/)index\.md$/, "$1")
      .replace(/\.md$/, cleanUrls ? "" : ".html")
  );
}

import { load } from "cheerio";
import { describe, expect, it } from "vitest";
import type { PageData, SiteData } from "vitepress";
import { pageHead } from "../../src/node/conf/seo";
import { feedHtml } from "../../src/node/plugins/rss";
import { pagePath } from "../../src/node/utils/page-path";

const origin = "https://example.org";
const site = {
  title: "Blog",
  description: "首页说明",
  lang: "zh-CN",
  themeConfig: { author: { name: "作者", link: `${origin}/about/` } },
} as SiteData;

describe("页面元数据", () => {
  it.each([
    ["index.md", "index.md", "/", "WebSite"],
    ["photos/index.md", "photos/index.md", "/photos/", "CollectionPage"],
    ["sites/demo/index.md", "sites/demo/index.md", "/sites/demo/", "WebPage"],
    [
      "posts/web/my-index.md",
      "posts/my-index/index.md",
      "/posts/my-index/",
      "BlogPosting",
    ],
    [
      "posts/ai/tool/index.md",
      "posts/my-tool/index.md",
      "/posts/my-tool/",
      "BlogPosting",
    ],
  ])("%s 的规范地址与结构化数据一致", (filePath, relativePath, path, type) => {
    const page: PageData = {
      relativePath,
      filePath,
      headers: [],
      title: "标题 </script>",
      description: "文章摘要",
      frontmatter: { date: "2026-01-01" },
    };
    const head = pageHead(page, site, origin);
    const url = origin + path;
    expect(head).toContainEqual(["link", { rel: "canonical", href: url }]);
    expect(head).toContainEqual(["meta", { property: "og:url", content: url }]);
    const json = head.find(
      ([, attrs]) => attrs.type === "application/ld+json",
    )![2]!;
    expect(json).not.toContain("</script>");
    const data = JSON.parse(json);
    expect(data).toMatchObject({
      "@type": type,
      url,
      description: page.description,
    });
    if (type === "BlogPosting") {
      expect(data).toMatchObject({
        headline: page.title,
        author: { name: "作者", url: `${origin}/about/` },
        datePublished: "2026-01-01",
      });
      expect(data).not.toHaveProperty("dateModified");
    } else {
      expect(data).not.toHaveProperty("datePublished");
    }
  });

  it("开启 cleanUrls 后只移除普通文章的后缀", () => {
    expect(pagePath("docs/test.md", true)).toBe("/docs/test");
    expect(pagePath("docs/test/index.md", true)).toBe("/docs/test/");
  });
});

it("RSS 保留图片、卡片与正文，使用绝对地址且不依赖 Vue", () => {
  const link = `${origin}/docs/test.html`;
  const body = feedHtml(
    '<p><LazyImage src="./a.png" alt="示例" /></p><GridDemo /><CellZoom />' +
      '<LinkCard url="https://example.org/" title="首页"></LinkCard>' +
      '<p><a href="./next.html#test">下篇</a></p><script setup>import X</script>',
    link,
  );
  const $ = load(body);
  expect($("lazyimage, griddemo, cellzoom, linkcard, script")).toHaveLength(0);
  expect($("img").attr("src")).toBe(`${origin}/docs/a.png`);
  expect($("img").attr("alt")).toBe("示例");
  expect($(`a[href="${link}"]`)).toHaveLength(1);
  expect($(`a[href="${origin}/"]`).text()).toBe("首页");
  expect($("p a").attr("href")).toBe(`${origin}/docs/next.html#test`);
});

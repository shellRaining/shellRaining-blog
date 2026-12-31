import { describe, expect, it } from "vitest";
import type { ContentData } from "vitepress";
import { buildPostIndex } from "../../src/node/loader/post-index";
import {
  pagePath,
  parsePostPath,
  postIdentity,
  postMeta,
  postRoute,
} from "../../src/node/utils/page-path";

const legacy = { first: "/docs/z.html", second: "/docs/a/" };
const topics = {
  plugins: { title: "插件开发", tags: ["lua", "neovim"] },
  speed: { title: "性能优化", tags: ["performance"] },
};

describe("文章路由与标识", () => {
  it.each(["posts/tools/first.md", "posts/tools/first/index.md"])(
    "%s 不包含分类和扩展名",
    (file) => {
      const meta = parsePostPath(file);
      expect(meta).toEqual({ category: "tools", name: "first", slug: "first" });
      expect(pagePath(postRoute(meta.slug))).toBe("/posts/first/");
    },
  );

  it("移动分类或覆盖文件名仍能保留订阅标识", () => {
    const { slug } = parsePostPath("posts/ai/renamed.md", "first");
    expect(pagePath(postRoute(slug))).toBe("/posts/first/");
    expect(postIdentity(slug, legacy)).toBe("/docs/z.html");
    expect(postIdentity("new-post", legacy)).toBe("/posts/new-post/");
  });

  it.each([
    "posts/missing.md",
    "posts/web/index.md",
    "posts/web/vue/post.md",
    "posts/web/UPPER.md",
    "posts/web/bad_name.md",
    "sites/hello/index.md",
  ])("拒绝不符合约定的源路径 %s", (file) => {
    expect(() => parsePostPath(file)).toThrow();
  });

  it.each(["", "../escape", "two--words", "abc/def", null, 2])(
    "拒绝非法 slug %s",
    (value) => {
      expect(() => parsePostPath("posts/ai/hello.md", value)).toThrow();
    },
  );
});

describe("系列、标签和专题索引", () => {
  function post(url: string, part: number): ContentData {
    return {
      url,
      src: undefined,
      html: undefined,
      excerpt: undefined,
      frontmatter: {
        title: `Part ${part}`,
        date: "2026-01-01",
        tags: ["lua", "neovim", "performance"],
        series: { name: "专栏", part },
      },
    };
  }

  it("专题按任一标签命中并去重，不强制标签对应专题", () => {
    expect(
      postMeta(
        "posts/web/demo.md",
        { tags: ["lua", "neovim", "performance"] },
        topics,
      ).topics,
    ).toEqual(["plugins", "speed"]);
    expect(
      postMeta("posts/web/demo.md", { tags: ["css"] }, topics).topics,
    ).toEqual([]);
  });

  it("同日文章沿用原顺序，系列独立排序，索引只使用永久地址", () => {
    const a = post("/posts/tools/renamed.html", 2);
    a.frontmatter.slug = "first";
    const b = post("/posts/web/second/", 1);
    const index = buildPostIndex([b, a], legacy, topics);
    const urls = ["/posts/first/", "/posts/second/"];
    expect(index.posts.map((p) => p.url)).toEqual(urls);
    expect(index.byTag.lua).toEqual(urls);
    expect(index.byTopic.plugins).toEqual(urls);
    expect(index.series["专栏"].map((p) => p.url)).toEqual([...urls].reverse());
    expect(() => buildPostIndex([a], legacy, topics)).toThrow(/序号不连续/);
  });
});

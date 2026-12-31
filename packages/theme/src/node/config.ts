import type { DefaultTheme, UserConfig } from "vitepress";
import type { FontConfig } from "./fontmin";
import { getVersions } from "./injectVersion";
import { fontPlugin } from "./plugins/font";
import { headConf } from "./conf/head";
import { markdownConf } from "./conf/markdown";
import { RssPlugin, type RSSOptions } from "./plugins/rss";
import { linkCardPreloadPlugin } from "./plugins/link-card-preload";
import { photoThumbHashPlugin } from "./plugins/photo-thumbhash";
import { pageHead } from "./conf/seo";

type themeOpts = {
  baseUrl: string;
  rss: RSSOptions;
};
export interface ShellRainingBlogThemeConfig extends DefaultTheme.Config {
  font?: FontConfig[];
  author?: RSSOptions["author"];
}

export function createConfig({
  baseUrl,
  rss,
}: themeOpts): UserConfig<ShellRainingBlogThemeConfig> {
  return {
    appearance: false,
    vite: {
      build: {
        target: "esnext",
        rollupOptions: {
          // Exclude heavy libs from the bundle; client loads via CDN fallback
          external: ["mermaid"],
        },
      },
      optimizeDeps: { exclude: ["mermaid"] },
      plugins: [
        fontPlugin,
        RssPlugin(rss),
        linkCardPreloadPlugin({
          enabled: true,
          excludeDomains: [],
          includeDomains: [],
        }),
        photoThumbHashPlugin({
          enabled: true,
          dataFilePath: "photos/data.ts",
        }),
      ],
    },
    head: [
      ...headConf,
      [
        "link",
        {
          rel: "alternate",
          type: "application/rss+xml",
          title: rss.title,
          href: `/${rss.filename || "feed.rss"}`,
        },
      ],
    ],
    lastUpdated: true,
    ignoreDeadLinks: "localhostLinks",
    themeConfig: {
      author: rss.author,
      socialLinks: [],
      sidebar: [
        {
          text: "",
          items: [],
        },
      ],
    },
    sitemap: {
      hostname: baseUrl,
      transformItems(items) {
        // 首页和照片墙由其他文件生成，index.md 的提交时间不是页面更新时间。
        return items.map((item) =>
          item.url.startsWith("docs/") ? item : { ...item, lastmod: undefined },
        );
      },
    },
    markdown: markdownConf,
    transformHead({ page, description }) {
      // VitePress 的默认 404 没有对应的 Markdown 页面，不经过 transformPageData。
      if (page === "404.md")
        return [["meta", { name: "robots", content: "noindex" }]];
      // 让 VitePress 通过 renderAttrs 转义描述中的引号等特殊字符。
      return [["meta", { name: "description", content: description }]];
    },
    async transformPageData(pageData, ctx) {
      const versions = await getVersions(pageData, ctx);
      pageData.versions = versions;
      pageData.frontmatter.sidebar = !!pageData.frontmatter.series;
      // 放进 frontmatter，确保客户端切换文章时同步更新 head。
      pageData.frontmatter.head = [
        ...pageHead(pageData, ctx.siteConfig.site, baseUrl),
        ...(pageData.frontmatter.head ?? []),
      ];
      // Git 时间只用于 JSON-LD 和站点地图，不启用默认主题的更新时间页脚。
      delete pageData.lastUpdated;
    },
  };
}

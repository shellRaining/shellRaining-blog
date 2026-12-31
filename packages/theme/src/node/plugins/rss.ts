import fs from "node:fs";
import path from "node:path";
import type { PluginOption } from "vite";
import type { SiteConfig, MarkdownEnv } from "vitepress";
import { Feed } from "feed";
import type { FeedOptions } from "feed";
import { load } from "cheerio";
import matter from "gray-matter";
import {
  isPost,
  pagePath,
  parsePostPath,
  postIdentity,
  postRoute,
  type LegacyPosts,
} from "../utils/page-path";

// Helper functions that were in @sugarat/theme-shared

function getVitePressPages(config: SiteConfig) {
  return config.pages.filter(isPost).map((page) => ({
    filepath: path.join(config.srcDir, page),
    page,
    // These are simplified assumptions
    isDynamic: false,
    dynamicRoute: undefined,
    rewritePath: undefined,
    env: {} as MarkdownEnv,
  }));
}

async function getFileLastModifyTime(filepath: string): Promise<Date> {
  const stats = await fs.promises.stat(filepath);
  return stats.mtime;
}

function getDefaultTitle(content: string): string {
  const match = content.match(/^#\s+(.*)/m);
  return match?.[1] || "";
}

function getTextSummary(content: string, length: number): string {
  return content
    .replace(/---\r?\n[\s\S]+?---\r?\n/, "")
    .replace(/#\[.*?\]\(.*?\)|\[.*?\]\(.*?\)|<[^>]+>/g, "")
    .replace(/#|\*|_|`/g, "")
    .trim()
    .slice(0, length);
}

function formatDate(date: Date | string | number | undefined): string {
  if (!date) {
    return new Date().toISOString();
  }
  return new Date(date).toISOString();
}

// Types from type.ts
export type RSSOptions = Omit<FeedOptions, "id"> & {
  id?: string;
  baseUrl: string;
  legacyPosts?: LegacyPosts;
  filename?: string;
  transform?: (content: string) => string;
};

export interface PostInfo {
  filepath: string;
  fileContent: string;
  description: string;
  date: string;
  title: string;
  guid: string;
  url: string;
  frontmatter: {
    [key: string]: any;
  };
  env: MarkdownEnv;
}

// Logic from node.ts
const htmlCache = new Map<string, string | undefined>();

export async function getPostsData(config: SiteConfig, ops: RSSOptions) {
  const pagesData = getVitePressPages(config);

  const { createMarkdownRenderer } = await import("vitepress");

  const mdRender = await createMarkdownRenderer(
    config.srcDir,
    config.markdown,
    config.site.base,
    config.logger,
  );
  let posts: PostInfo[] = [];

  for (const page of pagesData) {
    const fileContent = await fs.promises.readFile(page.filepath, "utf-8");
    const {
      data: frontmatter,
      excerpt,
      content,
    } = matter(fileContent, {
      excerpt: true,
    });

    if (frontmatter.publish === false) {
      continue;
    }

    if (!frontmatter.title) {
      frontmatter.title = getDefaultTitle(content);
    }
    frontmatter.title = `${frontmatter.title}`;

    const date = await (frontmatter.date ||
      getFileLastModifyTime(page.filepath));
    frontmatter.date = formatDate(date);

    frontmatter.description =
      frontmatter.description || excerpt || getTextSummary(content, 100);

    const { slug } = parsePostPath(page.page, frontmatter.slug);
    const url = pagePath(postRoute(slug));

    posts.push({
      filepath: page.filepath,
      env: page.env,
      fileContent,
      description: frontmatter.description,
      date: frontmatter.date,
      title: frontmatter.title,
      guid: new URL(postIdentity(slug, ops.legacyPosts ?? {}), ops.baseUrl)
        .href,
      url,
      frontmatter,
    });
  }

  // 同一天的条目依旧按原地址升序，避免目录重排导致阅读器顺序变化。
  posts.sort(
    (a, b) =>
      Date.parse(b.date) - Date.parse(a.date) || (a.guid < b.guid ? -1 : 1),
  );

  for (const post of posts) {
    const { fileContent, filepath, env } = post;
    if (!htmlCache.has(filepath)) {
      const html = mdRender.render(fileContent, env);
      htmlCache.set(filepath, html);
    }
  }

  return posts;
}

// RSS 阅读器没有 Vue 运行时。保留图文和链接，交互组件引回原文。
export function feedHtml(html: string, url: string) {
  const $ = load(
    html,
    {
      xml: { xmlMode: false, recognizeSelfClosing: true, lowerCaseTags: false },
    },
    false,
  );
  $("script, style, .header-anchor, button.copy").remove();
  let linkedDemo = false;
  $.root()
    .find("*")
    .each((_, el) => {
      if (el.name === "LazyImage") {
        const { src, alt } = el.attribs;
        $(el).replaceWith($("<img>").attr({ src, alt: alt || "" }));
      } else if (el.name === "LinkCard") {
        const { url: href, title } = el.attribs;
        $(el).replaceWith(
          $("<a>")
            .attr("href", href)
            .text(title || href),
        );
      } else if (/^[A-Z]/.test(el.name)) {
        if (linkedDemo) $(el).remove();
        else
          $(el).replaceWith(
            $("<a>").attr("href", url).text("在原文中查看交互演示"),
          );
        linkedDemo = true;
      }
    });
  $("a[href], img[src]").each((_, el) => {
    const key = el.name === "a" ? "href" : "src";
    const value = el.attribs[key];
    if (!/^[a-z][\w+.-]*:/i.test(value)) {
      $(el).attr(key, new URL(value, url).href);
    }
  });
  return $.html().replaceAll("&ZeroWidthSpace;", "");
}

async function generateRssContent(
  config: SiteConfig,
  rssOptions: RSSOptions,
): Promise<string> {
  const { baseUrl, transform = (v: string) => v, ...restOps } = rssOptions;

  const feed = new Feed({ id: baseUrl, link: baseUrl, ...restOps });
  const posts = await getPostsData(config, rssOptions);

  for (const post of posts) {
    const { title, description, date, frontmatter, url } = post;
    const author = frontmatter.author || rssOptions.author?.name;
    const link = `${baseUrl}${url}`;
    feed.addItem({
      title,
      id: post.guid,
      link,
      description,
      content: transform(feedHtml(htmlCache.get(post.filepath) ?? "", link)),
      author: [{ name: author }],
      date: new Date(date),
    });
  }

  return feed
    .rss2()
    .replace(
      '<?xml version="1.0" encoding="utf-8"?>',
      '<?xml version="1.0" encoding="UTF-8"?>',
    );
}

export async function genFeed(config: SiteConfig, rssOptions: RSSOptions) {
  if (!rssOptions) return;

  const { filename } = rssOptions;
  const rssContent = await generateRssContent(config, rssOptions);

  const RSSFilename = filename || "feed.rss";
  const RSSFilepath = path.join(config.outDir, RSSFilename);

  // 添加UTF-8 BOM以确保浏览器正确识别编码
  const utf8BOM = "\uFEFF";
  const finalContent = utf8BOM + rssContent;

  await fs.promises.writeFile(RSSFilepath, finalContent, { encoding: "utf8" });
}

// Logic from index.ts
export function RssPlugin(rssOptions: RSSOptions): PluginOption {
  let config: any;
  return {
    name: "vitepress-plugin-rss-custom",
    enforce: "pre",
    configResolved(resolvedConfig: any) {
      config = resolvedConfig;
    },
    async buildEnd() {
      if (config?.vitepress && config.build.ssr) {
        await genFeed(config.vitepress, rssOptions);
      }
    },
    configureServer(server) {
      server.middlewares.use("/feed.rss", async (req, res, next) => {
        if (req.method !== "GET") {
          return next();
        }

        try {
          if (!config?.vitepress) {
            res.statusCode = 500;
            res.end("VitePress config not available");
            return;
          }

          const rssContent = await generateRssContent(
            config.vitepress,
            rssOptions,
          );

          res.setHeader("Content-Type", "application/rss+xml; charset=UTF-8");
          res.setHeader("Cache-Control", "no-cache");
          res.end(rssContent);
        } catch (error) {
          console.error("Error generating RSS feed:", error);
          res.statusCode = 500;
          res.end("Error generating RSS feed");
        }
      });
    },
  };
}

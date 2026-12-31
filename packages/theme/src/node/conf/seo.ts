import type { HeadConfig, PageData, SiteData } from "vitepress";
import type { ShellRainingBlogThemeConfig } from "../config";
import { isPost, pagePath } from "../utils/page-path";

export function pageHead(
  page: PageData,
  site: SiteData<ShellRainingBlogThemeConfig>,
  baseUrl: string,
): HeadConfig[] {
  const path = pagePath(page.relativePath, site.cleanUrls);
  const url = new URL(path, baseUrl).href;
  const title = page.title || site.title;
  const description = page.description || site.description;
  const article = isPost(page.filePath);
  const author = site.themeConfig.author;
  const data = {
    "@context": "https://schema.org",
    url,
    description,
    inLanguage: site.lang,
    ...(article
      ? {
          "@type": "BlogPosting",
          headline: title,
          mainEntityOfPage: url,
          datePublished: page.frontmatter.date,
          dateModified: page.lastUpdated
            ? new Date(page.lastUpdated).toISOString()
            : undefined,
          author: author && {
            "@type": "Person",
            name: author.name,
            url: author.link,
          },
          isPartOf: {
            "@type": "Blog",
            name: site.title,
            url: new URL("/", baseUrl).href,
          },
        }
      : {
          "@type":
            path === "/"
              ? "WebSite"
              : path === "/photos/"
                ? "CollectionPage"
                : "WebPage",
          name: title,
        }),
  };

  return [
    ["link", { rel: "canonical", href: url }],
    ["meta", { property: "og:type", content: article ? "article" : "website" }],
    ["meta", { property: "og:site_name", content: site.title }],
    ["meta", { property: "og:url", content: url }],
    ["meta", { property: "og:title", content: title }],
    ["meta", { property: "og:description", content: description }],
    ["meta", { name: "twitter:card", content: "summary" }],
    [
      "script",
      { type: "application/ld+json" },
      JSON.stringify(data).replace(/</g, "\\u003c"),
    ],
  ];
}

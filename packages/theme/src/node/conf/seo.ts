import type { HeadConfig, PageData, SiteData } from "vitepress";
import type { ShellRainingBlogThemeConfig } from "../config";
import { pagePath } from "../utils/page-path";

export function pageHead(
  page: PageData,
  site: SiteData<ShellRainingBlogThemeConfig>,
  baseUrl: string,
): HeadConfig[] {
  const path = pagePath(page.relativePath, site.cleanUrls);
  const url = new URL(path, baseUrl).href;
  const title = page.title || site.title;
  const description = page.description || site.description;
  const isPost = page.relativePath.startsWith("docs/");
  const author = site.themeConfig.author;
  const data = {
    "@context": "https://schema.org",
    url,
    description,
    inLanguage: site.lang,
    ...(isPost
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
      : { "@type": path === "/" ? "WebSite" : "CollectionPage", name: title }),
  };

  return [
    ["link", { rel: "canonical", href: url }],
    ["meta", { property: "og:type", content: isPost ? "article" : "website" }],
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

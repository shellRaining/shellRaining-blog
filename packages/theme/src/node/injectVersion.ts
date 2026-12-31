import { spawn } from "child_process";
import { join } from "path";
import type { PageData, TransformPageContext } from "vitepress";

function getGitPageVersions(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", [
      "log",
      "--follow",
      "--pretty=%H %ai",
      "--",
      file,
    ]);
    let output = "";
    child.stdout.on("data", (data) => {
      output += data;
    });
    child.on("close", () => {
      resolve(output);
    });
    child.on("error", reject);
  });
}

export async function getVersions(
  pageData: PageData,
  ctx: TransformPageContext,
  previousUrl?: string,
) {
  const pagePath = join(ctx.siteConfig.srcDir, pageData.filePath);
  let gitTimestamp = await getGitPageVersions(pagePath);
  if (!gitTimestamp && previousUrl) {
    const oldFile = previousUrl
      .slice(1)
      .replace(/\/$/, "/index.md")
      .replace(/\.html$/, ".md");
    gitTimestamp = await getGitPageVersions(
      join(ctx.siteConfig.srcDir, oldFile),
    );
  }
  const versions = gitTimestamp
    .trim()
    .split("\n")
    .map((line) => {
      const regex = /^(\S+)\s+(.*)$/;
      const match = line.match(regex);
      if (match) {
        const [_, hash, timestamp] = match;
        return {
          hash,
          timestamp,
        };
      }
    })
    .filter((item) => !!item);

  return versions;
}

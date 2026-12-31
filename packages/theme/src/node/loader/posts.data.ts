import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { createContentLoader, defineLoader } from "vitepress";
import { buildPostIndex } from "./post-index";

declare const data: ReturnType<typeof buildPostIndex>;
export { data };

const loader = createContentLoader([
  "posts/**/*.md",
  "!posts/private/**",
  "content-rules.json",
  "legacy-posts.json",
]);

export default defineLoader({
  watch: loader.watch,
  async load(files) {
    const config = async (name: string) => {
      const file = files.find((file) => basename(file) === name);
      if (!file) throw new Error(`找不到 ${name}`);
      return JSON.parse(await readFile(file, "utf8"));
    };
    const [posts, legacy, rules] = await Promise.all([
      loader.load(files),
      config("legacy-posts.json"),
      config("content-rules.json"),
    ]);
    return buildPostIndex(posts, legacy, rules.topics);
  },
});

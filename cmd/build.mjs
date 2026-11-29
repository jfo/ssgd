import {
  compilePosts,
  renderArchive,
  renderPosts,
  renderRss,
} from "../lib/index.mjs";

import { mkdirSync, existsSync, cpSync } from "node:fs";

export function build(options) {
  if (!existsSync(options.outputDir)) mkdirSync(options.outputDir);
  const posts = compilePosts(options);
  renderPosts(posts, options);

  const catalog = posts.filter((p) => !p.page && !p.draft);
  renderArchive(catalog, options);
  renderRss(catalog, options);
  cpSync(options.staticDir, options.outputDir, {
    force: true,
    recursive: true,
  });
}

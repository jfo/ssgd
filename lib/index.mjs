import {
  globSync,
  readFileSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname } from "node:path";
import { createHash } from "node:crypto";
import { Marked } from "marked";
import { markedHighlight } from "marked-highlight";
import { kebabCase } from "change-case";
import yamlFront from "yaml-front-matter";
import hljs from "highlight.js";
import zigHighlighting from "./zig-hl.mjs";
import Mustache from "mustache";

const currentlyUnknownLanguages = ["hex", "wat", "asm"];
hljs.registerLanguage("zig", zigHighlighting);

const marked = new Marked(
  markedHighlight({
    langPrefix: "hljs language-",
    highlight(code, language) {
      if (
        !language ||
        !hljs.getLanguage(language) ||
        currentlyUnknownLanguages.includes(language)
      ) {
        return code;
      }

      return hljs.highlight(code, { language }).value;
    },
  }),
);

// open external links in a new tab
marked.use({
  renderer: {
    link(href, title, text) {
      if (!/^https?:\/\//.test(href)) return false;
      const t = title ? ` title="${title}"` : "";
      return `<a href="${href}"${t} target="_blank" rel="noopener">${text}</a>`;
    },
  },
});

export function compilePosts(options) {
  const inputFiles = globSync(`${options.sourceDir}/**/*.md`);
  let posts = [];

  for (const file of inputFiles) {
    const input = readFileSync(file, "utf-8");

    const post = yamlFront.loadFront(input);
    post.__content = marked.parse(post.__content);

    const title = post.title || basename(file, ".md");

    const date = new Date(post.date)

    posts.push({
      title,
      timestamp: date,
      date: `${
        date.toLocaleString("en-US", {
          month: "short",
          day: "2-digit",
          timeZone: "UTC",
        })
      }, ${date.getUTCFullYear()}`,
      content: post.__content,
      description: post.description || `${post.__content.slice(0, 450)}...`,
      // already HTML-escaped: rendered with {{{ }}}
      summary: post.description
        ? post.description.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")
        : post.__content
          .replace(/\{\{#(\w+)\}\}[\s\S]*?\{\{\/\1\}\}|\{\{[^}]*\}\}|<[^>]+>/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 200),
      image: post.image,
      url: post.draft
        ? createHash("md5").update(input).digest("hex")
        : post.url || kebabCase(title),
      page: !!post.skip_catalog,
      draft: !!post.draft,
    });
  }

  for (const p of posts.filter((p) => p.draft)) {
    console.log(`draft: ${p.title} -> ${options.baseUrl}/${p.url}/`);
  }

  posts = posts.sort((a, b) => b.timestamp - a.timestamp);
  return posts;
}

const partials = (options) => (name) =>
  readFileSync(`${dirname(options.postTemplate)}/${name}.mustache`, "utf-8");

export function renderPosts(posts, options) {
  for (const { title, date, content, url, page, summary, image } of posts) {
    const path = `${options.outputDir}/${url}`;

    if (!existsSync(path)) mkdirSync(path);

    const renderedContent = Mustache.render(content, {
      img: () => (text) => `<image src="${options.assetHost || ""}/${text}" />`,
      literalMustache: () => (text) => `{{${text}}}`,
    });

    writeFileSync(
      `${options.outputDir}/${url}/index.html`,
      Mustache.render(readFileSync(options.postTemplate, "utf-8"), {
        content: renderedContent,
        title,
        date: page ? "" : date,
        url,
        summary,
        image,
        ...options,
      }, partials(options)),
    );
  }
}

export function renderArchive(posts, options) {
  writeFileSync(
    `${options.outputDir}/index.html`,
    Mustache.render(readFileSync(options.archiveTemplate, "utf-8"), {
      posts,
      ...options,
    }, partials(options)),
  );
}

export function renderRss(posts, options) {
  writeFileSync(
    `${options.outputDir}/feed.xml`,
    Mustache.render(readFileSync(options.rssTemplate, "utf-8"), {
      items: posts.slice(0, 3),
      now: new Date(),
      ...options,
    }),
  );
}

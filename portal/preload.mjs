// The built pages only name their first script; the browser would find the
// scripts that one needs step by step, one round trip after the other. This
// lists them all in the <head> (rel="modulepreload"), so they load at once.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export default function preloadScripts() {
  /** Script → the scripts it always needs (without those loaded on demand) */
  const needs = new Map();

  const rememberImports = {
    name: "remember-imports",
    generateBundle(_options, bundle) {
      if (this.environment.name !== "client") return;
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk") needs.set(file.fileName, file.imports);
      }
    },
  };

  /** Adds the script and everything it needs, also indirectly, to `found` */
  function collect(script, found) {
    if (found.has(script)) return;
    found.add(script);
    for (const needed of needs.get(script) ?? []) collect(needed, found);
  }

  function addPreloads(html) {
    const scripts = new Set();
    for (const [, first] of html.matchAll(/(?:component|renderer)-url="\/([^"]+)"/g)) collect(first, scripts);
    const links = [...scripts].map(script => `<link rel="modulepreload" href="/${script}">`);
    return html.replace("</head>", `${links.join("")}</head>`);
  }

  return {
    name: "preload-scripts",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        updateConfig({ vite: { plugins: [rememberImports] } });
      },
      "astro:build:done": async ({ dir }) => {
        const folder = fileURLToPath(dir);
        const files = await readdir(folder, { recursive: true });
        for (const file of files.filter(name => name.endsWith(".html"))) {
          const path = join(folder, file);
          await writeFile(path, addPreloads(await readFile(path, "utf8")));
        }
      },
    },
  };
}

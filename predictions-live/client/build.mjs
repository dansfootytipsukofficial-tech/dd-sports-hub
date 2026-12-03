// Client bundle for the public static build.
//
// Bundles `client/index.html` to `dist/` (repo root) with the same
// production-mode settings the SDK's buildClient used: minified, NODE_ENV
// forced to "production", entry `[name].[ext]`, assets
// `assets/[name]-[hash].[ext]`, tailwind plugin. Asset URLs are relative
// (`./assets/...`) so the site works under GitHub Pages at
// /dd-sports-hub-predictions-live/.
//
// Bun writes imported assets to `naming.asset` (`assets/<name>-<hash>.<ext>`)
// but emits the JS/CSS import URL as a bare `./<name>-<hash>.<ext>` — without
// the `assets/` directory prefix. Re-prefix only the bare imported-asset
// URLs to `./assets/...`. This is idempotent (`./assets/<f>` does not
// contain `./<f>`) and never rewrites chunk refs.

import { rm } from "node:fs/promises";
import { basename } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const ENTRY = "./client/index.html";
const OUTDIR = "./dist";

if (typeof Bun === "undefined" || typeof Bun.build !== "function") {
  throw new Error("build.mjs must run under Bun");
}

await rm(OUTDIR, { force: true, recursive: true });

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: OUTDIR,
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  throw new Error("client build failed; see logged diagnostics");
}

const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));

for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) {
    continue;
  }
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) {
    await Bun.write(output.path, text);
  }
}

console.log(`Built ${OUTDIR}/ (${result.outputs.length} outputs)`);

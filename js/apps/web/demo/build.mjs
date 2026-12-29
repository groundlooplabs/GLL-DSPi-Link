/* Writes dist-demo/index.html, the demo as a single file: node demo/build.mjs */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const at = (p) => new URL(p, import.meta.url);
const js = (await build({ entryPoints: [at("demo.js").pathname], bundle: true, write: false, format: "iife", minifyWhitespace: true, minifySyntax: true, charset: "utf8", target: "es2020" })).outputFiles[0].text;
const { fontCss } = await import(`data:text/javascript;base64,${Buffer.from((await build({ entryPoints: [at("../src/console/fonts.ts").pathname], bundle: true, write: false, format: "esm", plugins: [{ name: "inline", setup: (b) => {
  b.onResolve({ filter: /\?inline$/ }, (a) => ({ path: new URL(a.path.replace("?inline", ""), `file://${a.importer}`).pathname }));
  b.onLoad({ filter: /\.woff2$/ }, (a) => ({ contents: readFileSync(a.path), loader: "dataurl" }));
} }] })).outputFiles[0].text).toString("base64")}`);
const css = fontCss + readFileSync(at("../src/console/console.css"), "utf8");
const about = "A control panel for an eight-channel audio DSP board, running on simulated data. A filter response graph with draggable EQ bands and crossovers, channel comparison, routing, gain, delay and limiter per output, nine effects, presets, and buttons, knobs, lights and displays wired to the board. Works on phones and desktops. Also: active crossover, speaker processor, DSP mixer web UI.";
mkdirSync(at("../dist-demo/"), { recursive: true });
writeFileSync(at("../dist-demo/index.html"), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>DSP board control</title>
<meta name="claude:search" content="${about}">
<style>${css}</style></head><body><script>${js.replaceAll("</script", "<\\/script")}</script></body></html>
`);

#!/usr/bin/env node
"use strict";
/* Zero-dependency integrity checks for the single-file site.
   These catch the class of drift that the browser suite cannot: ids the JS expects but the
   markup dropped, missing assets, duplicated publications, and broken game data. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const HTML_PATH = path.join(ROOT, "index.html");
const fail = [];
const ok = [];
function check(name, cond, detail) {
  if (cond) ok.push(name);
  else fail.push(name + (detail ? ` — ${detail}` : ""));
}

const html = fs.readFileSync(HTML_PATH, "utf8");
const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
const script = (html.match(/<script>\n([\s\S]*?)<\/script>/) || [])[1] || "";

/* 1. inline JS must parse */
check("inline script parses", (() => {
  try { new vm.Script(script, { filename: "index.html#inline" }); return true; }
  catch (e) { return fail.push(`inline script parses — ${e.message}`) && false; }
})());

/* 2. CSS braces balanced */
const cssOpen = (style.match(/{/g) || []).length;
const cssClose = (style.match(/}/g) || []).length;
check("CSS braces balanced", cssOpen === cssClose, `${cssOpen} { vs ${cssClose} }`);

/* 3. unique ids */
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
check("no duplicate element ids", dup.length === 0, dup.join(", "));

/* 4. ARIA references resolve */
for (const attr of ["aria-labelledby", "aria-describedby", "aria-controls"]) {
  const refs = [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, "g"))].flatMap((m) => m[1].split(/\s+/));
  const missing = refs.filter((r) => !ids.includes(r));
  check(`${attr} targets exist`, missing.length === 0, missing.join(", "));
}
const hashTargets = [...new Set([...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]))];
check("in-page anchors resolve", hashTargets.every((t) => ids.includes(t)),
  hashTargets.filter((t) => !ids.includes(t)).join(", "));

/* 5. every id the JS looks up exists (markup or created at runtime) */
const runtimeIds = new Set([...script.matchAll(/\bid=(?:"|\\")([\w-]+)(?:"|\\")/g)].map((m) => m[1]));
const known = new Set([...ids, ...runtimeIds]);
const looked = new Set();
for (const re of [/\bE\("([\w-]+)"\)/g, /\bon\("([\w-]+)"/g, /\bgetElementById\("([\w-]+)"\)/g]) {
  for (const m of script.matchAll(re)) looked.add(m[1]);
}
const dangling = [...looked].filter((id) => !known.has(id));
check("JS element lookups resolve", dangling.length === 0, dangling.join(", "));

/* 6. local assets referenced by markup/CSS exist */
const refs = [...new Set([...html.matchAll(/assets\/[A-Za-z0-9._/-]+/g)].map((m) => m[0]))]
  .filter((r) => !r.endsWith("/"));
const missingAssets = refs.filter((r) => !fs.existsSync(path.join(ROOT, r)));
check("referenced assets exist", missingAssets.length === 0, missingAssets.join(", "));

/* 7. papers ↔ profile list consistency (two surfaces, one test) */
function literal(name) {
  const re = new RegExp(`const ${name}=(\\[[\\s\\S]*?\\n\\]);`);
  const m = script.match(re);
  if (!m) throw new Error(`cannot find ${name}`);
  return vm.runInNewContext(`(${m[1]})`);
}
let PAPERS = [];
try { PAPERS = literal("PAPERS"); } catch (e) { check("PAPERS parsing", false, e.message); }
check("PAPERS is non-empty", PAPERS.length > 0 , `${PAPERS.length}`);
const profileHtml = (html.match(/<div id="simple-site"[^>]*>([\s\S]*?)<div id="playful-site">/) || [])[1] || "";
const profileText = profileHtml
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, " ");
const missingTitles = PAPERS.filter((p) => !profileText.includes(String(p.title).replace(/\s+/g, " ")));
check("every PAPER title appears in the profile list", missingTitles.length === 0,
  missingTitles.map((p) => p.id).join(", "));
const researchHtml = profileHtml.split('id="simple-education"')[0];
const profileItems = (researchHtml.match(/class="simple-paper"/g) || []).length;
check("profile research list count matches PAPERS", profileItems === PAPERS.length, `${profileItems} vs ${PAPERS.length}`);
const badThumbs = PAPERS.filter((p) => !fs.existsSync(path.join(ROOT, `assets/thumbnails/${p.short.toLowerCase()}.webp`)));
check("every paper has a thumbnail", badThumbs.length === 0, badThumbs.map((p) => p.short).join(", "));

/* 8. game data: key tokens must be findable, in order, and cover the sentence exactly */
let sentences = [];
try { sentences = literal("GAME_SENTENCES"); } catch (e) { check("GAME_SENTENCES parsing", false, e.message); }
function tokenize(s) {
  const out = []; let i = 0;
  for (const [tok, n] of s.key) {
    const at = s.jp.indexOf(tok, i);
    if (at < 0) return null;
    if (at > i) out.push({ t: s.jp.slice(i, at), key: 0 });
    out.push({ t: tok, key: n });
    i = at + tok.length;
  }
  if (i < s.jp.length) out.push({ t: s.jp.slice(i), key: 0 });
  return out;
}
const badSentences = sentences.filter((s) => {
  const toks = tokenize(s);
  return !toks || toks.map((t) => t.t).join("") !== s.jp || toks.reduce((a, t) => a + t.key, 0) === 0;
});
check("game sentences round-trip through their keys", badSentences.length === 0, `${badSentences.length} broken`);

/* 9. no external subresources */
const htmlNoCanonical = html.replace(/<link[^>]+rel="canonical"[^>]*>/g, "");
const external = [...htmlNoCanonical.matchAll(/<(?:script|img|link|iframe)[^>]+(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]);
check("no external subresources in markup", external.length === 0, external.join(", "));

/* 10. the `font` shorthand must include a family (missing family = dropped declaration) */
const fontDecls = [...style.matchAll(/font:\s*([^;}]+)/g)].map((m) => m[1].trim());
const badFonts = fontDecls.filter((v) => !/^(inherit|initial|unset|revert|revert-layer)$/.test(v) && !/var\(--|"|'|serif|sans-serif|monospace|system-ui/.test(v));
check("font shorthand declares a family", badFonts.length === 0, badFonts.join(" | "));

/* 11. feedback layer exists */
check("toast region present", /id="toasts"/.test(html));
check("toast() is implemented", !/function toast\(\)\{\}/.test(script));

/* report */
const line = (s) => console.log(s);
line("ATLAS — static checks");
line("");
for (const name of ok) line(`  ok    ${name}`);
for (const name of fail) line(`  FAIL  ${name}`);
line("");
line(`static checks ${ok.length} / ${ok.length + fail.length}`);
process.exit(fail.length ? 1 : 0);

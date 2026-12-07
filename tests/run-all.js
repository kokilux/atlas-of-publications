#!/usr/bin/env node
"use strict";
/* ATLAS — end-to-end run (Playwright chromium).
   Covers both surfaces: the public profile (default) and the hidden ATLAS view.
   The harness starts its own static server, so `npm test` needs no second terminal. */
const fs = require("node:fs");
const path = require("node:path");
const { createStaticServer } = require("../scripts/serve");

let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("playwright is not installed. Run: npm install && npx playwright install chromium");
  process.exit(1);
}

const ROOT = path.resolve(__dirname, "..");
const SHOTS = path.join(ROOT, "shots");
const REPORT = path.join(__dirname, "last-run.txt");
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

const report = [];
const errs = [];
let pass = 0;
let fail = 0;
const check = (name, cond, extra) => {
  const ok = !!cond;
  ok ? pass++ : fail++;
  report.push((ok ? "  ok  " : "  FAIL") + "  " + name + (extra !== undefined ? "   [" + extra + "]" : ""));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const badResponses = [];

async function enter(page) {
  await page.evaluate(() => window.ATLAS.toggle());
  await page.waitForTimeout(180);
}
async function setAsof(page, idx) {
  await page.evaluate((i) => {
    const el = document.getElementById("asof");
    el.value = String(i);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, idx);
  await page.waitForTimeout(220);
}
async function fillEven(page) {
  const inputs = page.locator("#rbody .grow input");
  const n = await inputs.count();
  const base = Math.floor(100 / n);
  const first = 100 - base * (n - 1);
  for (let i = 0; i < n; i++) await inputs.nth(i).fill(String(i === 0 ? first : base));
  await page.waitForTimeout(120);
}

(async () => {
  const server = createStaticServer(ROOT);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/index.html`;

  const launchOpts = {};
  if (process.env.CHROMIUM_EXECUTABLE) launchOpts.executablePath = process.env.CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(launchOpts);

  try {
    /* ================= 1. public profile (the default surface) ================= */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2, locale: "ja-JP" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push("pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });
    page.on("response", (r) => { if (r.status() >= 400) badResponses.push(r.status() + " " + r.url()); });
    page.on("requestfailed", (r) => badResponses.push("failed " + r.url()));

    await page.goto(base, { waitUntil: "load" });
    await sleep(400);

    check("1.1 profile is the default surface", await page.locator("#simple-site").isVisible());
    check("1.2 hidden atlas is not displayed", await page.locator("#playful-site").isHidden());
    check("1.3 document title is the Japanese profile title", (await page.title()) === "太田 光紀 — 研究者プロフィール", await page.title());
    check("1.4 h1 is the researcher name", (await page.locator(".simple-hero h1").innerText()).includes("太田 光紀"));
    const h1Size = await page.locator(".simple-hero h1").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    check("1.5 hero name renders at the designed size (>=40px)", h1Size >= 40, h1Size + "px");
    check("1.6 six research entries", (await page.locator("#simple-research .simple-paper").count()) === 6, await page.locator("#simple-research .simple-paper").count());
    check("1.7 two education entries", (await page.locator("#simple-education .simple-paper").count()) === 2);
    check("1.8 nav has 3 links and all anchors resolve", await page.evaluate(() =>
      [...document.querySelectorAll(".simple-navlinks a")].length === 3 &&
      [...document.querySelectorAll('.simple-navlinks a[href^="#"]')].every((a) => document.getElementById(a.getAttribute("href").slice(1)))));
    const photo = await page.locator(".simple-profile-photo").evaluate((el) => ({ w: el.naturalWidth, src: el.currentSrc }));
    check("1.9 profile photo loads (webp)", photo.w > 0 && /profile-photo\.webp/.test(photo.src), photo.w);
    const photoHidden = await page.locator(".simple-profile-photo").isHidden();
    const heroCols = await page.locator(".simple-hero").evaluate((el) =>
      getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length);
    check("1.9b hidden photo never leaves an empty hero column",
      photoHidden ? heroCols === 1 : heroCols === 2, `hidden=${photoHidden} cols=${heroCols}`);
    check("1.10 no horizontal overflow at 1440", await page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth <= 1));
    check("1.11 unique ids", await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
      return new Set(ids).size === ids.length;
    }));
    check("1.12 no external subresources", await page.evaluate(() =>
      [...document.querySelectorAll("link:not([rel=canonical]),script,img,iframe")].map((e) => e.src || e.href || "")
        .filter((u) => u && !u.startsWith(location.origin) && !u.startsWith("data:")).length === 0));
    check("1.13 favicon is declared", await page.locator('link[rel="icon"]').count() === 1);
    await page.screenshot({ path: path.join(SHOTS, "01-profile.png"), fullPage: true });

    /* ================= 2. entering the hidden view ================= */
    await page.keyboard.type("atlas");
    await sleep(300);
    check("2.1 typing “atlas” opens the ATLAS view", await page.locator("#playful-site").isVisible());
    check("2.2 profile is hidden", await page.locator("#simple-site").isHidden());
    check("2.3 atlas booted on demand", await page.evaluate(() => window.ATLAS.state().booted));
    check("2.4 toast confirms the mode switch", (await page.locator("#toasts").innerText()).includes("hidden mode"));
    await page.screenshot({ path: path.join(SHOTS, "02-atlas.png"), fullPage: true });

    /* ================= 3. atlas structure ================= */
    check("3.1 six nodes", (await page.locator("#mapsvg .node").count()) === 6, await page.locator("#mapsvg .node").count());
    check("3.2 four lineage edges", (await page.locator("#mapsvg .edge").count()) === 4, await page.locator("#mapsvg .edge").count());
    check("3.3 no ghost nodes at the default as-of", (await page.locator("#mapsvg .ghost").count()) === 0);
    check("3.4 four theme hulls", (await page.locator("#mapsvg .hull").count()) === 4);
    check("3.5 three channel tabs", (await page.locator("#ctabs button").count()) === 3);
    check("3.6 stats line reports 6 nodes / 4 edges", /ノード 6/.test(await page.locator("#mapnote").innerText()) && /エッジ 4/.test(await page.locator("#mapnote").innerText()), await page.locator("#mapnote").innerText());
    check("3.7 render time is exposed for the metric command", (await page.locator("#renderinfo").count()) === 1);
    check("3.8 map is exposed as a group, not a single image", (await page.locator("#mapsvg").getAttribute("role")) === "group");
    await page.locator("#btnLegend").click();
    check("3.9 legend opens with 7 entries", (await page.locator("#legend span").count()) === 7, await page.locator("#legend span").count());
    await page.locator("#btnLegend").click();

    /* ================= 4. theme filter chips (regression: #chips was missing) ================= */
    check("4.1 four theme chips render", (await page.locator("#chips button").count()) === 4, await page.locator("#chips button").count());
    await page.locator("#chips button").first().click();
    await sleep(200);
    check("4.2 filtering dims other themes", (await page.locator("#mapsvg .node.dim").count()) > 0);
    check("4.3 chipboard announces the filter", (await page.locator("#chipboard").innerText()).includes("FILTER"));
    check("4.4 index is filtered too", (await page.locator("#papers .paper").count()) < 6);
    await page.locator("#chips button").first().click();
    await sleep(200);
    check("4.5 clearing the filter restores all nodes", (await page.locator("#mapsvg .node.dim").count()) === 0);

    /* ================= 5. drawer + links + copy ================= */
    await page.locator('#mapsvg .hit[data-id="p1"]').dispatchEvent("click");
    await sleep(250);
    check("5.1 node opens the drawer", (await page.locator("#drawer.on").count()) === 1);
    check("5.2 drawer title carries the venue", (await page.locator("#dtitle").innerText()).includes("JSAI"));
    check("5.3 drawer exposes a DOI link", (await page.locator(".drawer-links a").first().getAttribute("href") || "").includes("doi.org"));
    check("5.4 focus moves into the dialog", await page.evaluate(() => document.activeElement && document.activeElement.id === "dclose"));
    const beforeCopy = await page.locator("[data-copycitation]").innerText();
    await page.locator("[data-copycitation]").click();
    await sleep(250);
    check("5.5 copy reports a real result", (await page.locator("[data-copycitation]").innerText()) !== beforeCopy);
    await page.keyboard.press("Escape");
    await sleep(200);
    check("5.6 Escape closes the drawer", (await page.locator("#drawer.on").count()) === 0);
    await page.screenshot({ path: path.join(SHOTS, "03-drawer.png") });

    /* ================= 6. command palette ================= */
    await page.keyboard.press("?");
    await sleep(200);
    check("6.1 palette opens", (await page.locator("#palette.on").count()) === 1);
    check("6.2 seven commands listed", (await page.locator("#cmdlist li").count()) === 7, await page.locator("#cmdlist li").count());
    check("6.3 focus moves into the palette", await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("box")));
    await page.keyboard.type("lay");
    await page.keyboard.press("Enter");
    await sleep(300);
    check("6.4 filter+enter runs the command", (await page.locator("#palette.on").count()) === 0 && (await page.locator("#toasts").innerText()).includes("配置"));
    await page.keyboard.press("d");
    await sleep(200);
    check("6.5 d switches to the paper theme", (await page.evaluate(() => document.documentElement.dataset.theme)) === "light");
    await page.keyboard.press("d");
    await sleep(200);
    await page.keyboard.press("g");
    await sleep(200);
    check("6.6 g renders the metric line", (await page.locator("#mapnote").innerText()).includes("METRIC"));
    await page.keyboard.press("g");
    await sleep(150);
    await page.screenshot({ path: path.join(SHOTS, "04-palette.png") });

    /* ================= 7. subscribe feedback (regression: toast was a stub) ================= */
    await page.locator("#subbtn").click();
    await sleep(350);
    check("7.1 subscribe toggles", (await page.locator("#subtxt").innerText()).includes("登録済み"));
    check("7.2 the 0-bytes promise is actually shown", (await page.locator("#toasts").innerText()).includes("0 bytes"), await page.locator("#toasts").innerText());

    /* ================= 8. AS OF: ghosts, toast, persistence ================= */
    await setAsof(page, 0);
    check("8.1 label reads 2023.01", (await page.locator("#asofval").innerText()).includes("2023.01"));
    check("8.2 all six papers become ghosts", (await page.locator("#mapsvg .ghost").count()) === 6, await page.locator("#mapsvg .ghost").count());
    await page.locator("#mapsvg .ghost .hit").first().dispatchEvent("click");
    await sleep(250);
    check("8.3 ghost click explains itself", (await page.locator("#toasts").innerText()).includes("未発表"));
    await page.screenshot({ path: path.join(SHOTS, "05-ghosts.png") });

    await page.reload({ waitUntil: "load" });
    await sleep(400);
    check("8.4 saved as-of survives reload", (await page.locator("#asof").inputValue()) === "0", await page.locator("#asof").inputValue());
    check("8.5 atlas stays lazy after reload", (await page.evaluate(() => window.ATLAS.state().booted)) === false);
    await enter(page);
    check("8.6 restored view still shows ghosts", (await page.locator("#mapsvg .ghost").count()) === 6);
    await page.locator("#asofreset").click();
    await sleep(250);
    check("8.7 reset returns to 2026.12", (await page.locator("#asofval").innerText()).includes("2026.12"));

    /* ================= 9. three birds → door ================= */
    const bird = (id) => page.locator(`.secret-bird[data-bird="${id}"]`);
    check("9.1 door is absent before any bird", await page.locator("#doordock[hidden]").count() === 1);
    await bird("banner").click();
    await sleep(150);
    check("9.2 one bird collected", (await page.evaluate(() => window.ATLAS.state().birds)).length === 1);
    check("9.3 door still absent", await page.locator("#doordock[hidden]").count() === 1);
    await page.evaluate(() => { const b = document.querySelector('[data-bird="banner"]'); b.click(); b.click(); b.click(); });
    check("9.4 repeated taps do not count", (await page.evaluate(() => window.ATLAS.state().birds)).length === 1);
    await bird("map").click();
    await bird("index").click();
    await sleep(250);
    check("9.5 three birds unlock the door", await page.locator("#doordock:not([hidden])").count() === 1);
    check("9.6 key state is exposed", await page.evaluate(() => window.ATLAS.state().key));
    await page.screenshot({ path: path.join(SHOTS, "06-birds.png") });
    await page.reload({ waitUntil: "load" });
    await sleep(350);
    check("9.7 birds survive reload", await page.locator("#doordock:not([hidden])").count() === 1);

    /* ================= 10. room + attention game ================= */
    await enter(page);
    await page.locator("#doorbtn").click();
    await sleep(350);
    check("10.1 door opens the room", (await page.locator("#room.on").count()) === 1);
    check("10.2 room has only the game", (await page.locator("#rbody h3").count()) === 1 && (await page.locator("#rnav").count()) === 0);
    await fillEven(page);
    check("10.3 even split totals 100", (await page.locator("#gsum").innerText()) === "100");
    await page.locator("#gscorebtn").click();
    await sleep(300);
    const firstScore = await page.locator("#rbody .gpass").last().innerText();
    check("10.4 scoring returns a score", /\d+ \/ 100/.test(firstScore), firstScore.split("\n")[0]);
    await page.locator("#gredo").click();
    await sleep(250);
    await fillEven(page);
    await page.locator("#gscorebtn").click();
    await sleep(300);
    const afterRedo = await page.evaluate(() => window.ATLAS.game().scores.filter((v) => typeof v === "number").length);
    check("10.5 re-scoring a sentence does not double count", afterRedo === 1, afterRedo);
    for (let s = 1; s < 3; s++) {
      await page.locator("#gnext").click();
      await sleep(250);
      await fillEven(page);
      await page.locator("#gscorebtn").click();
      await sleep(300);
    }
    await page.locator("#gfinish").click();
    await sleep(300);
    const finalText = await page.locator("#rbody .gpass").last().innerText();
    check("10.6 final average uses three sentences", /平均 \d+/.test(finalText) && (finalText.match(/文目/g) || []).length === 3, finalText.replace(/\n/g, " ").slice(0, 60));
    check("10.7 finished game is exposed for tests", await page.evaluate(() => window.ATLAS.game().final));
    await page.screenshot({ path: path.join(SHOTS, "07-room.png") });
    await page.keyboard.press("Escape");
    await sleep(250);
    check("10.8 Escape closes the room", (await page.locator("#room.on").count()) === 0);

    /* ================= 11. world-map mode ================= */
    await page.locator('[data-mapmode="places"]').click();
    await sleep(300);
    check("11.1 places mode renders", (await page.locator("#mapsvg").getAttribute("data-mode")) === "places");
    check("11.2 six presentation pins", (await page.locator("#mapsvg .place-pin").count()) === 6, await page.locator("#mapsvg .place-pin").count());
    check("11.3 mapmode buttons expose aria-pressed", (await page.locator('[data-mapmode="places"]').getAttribute("aria-pressed")) === "true");
    await page.screenshot({ path: path.join(SHOTS, "08-world.png") });
    await page.locator('[data-mapmode="cluster"]').click();
    await sleep(200);

    /* ================= 12. print + reduced motion ================= */
    await page.emulateMedia({ media: "print" });
    check("12.1 print hides the birds", await page.locator(".secret-bird").first().isHidden());
    check("12.2 print hides the player", await page.locator("#player").isHidden());
    await page.screenshot({ path: path.join(SHOTS, "09-print.png"), fullPage: true });
    await page.emulateMedia({ media: "screen" });
    await ctx.close();

    const rm = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: "reduce", locale: "ja-JP" });
    const rp = await rm.newPage();
    rp.on("pageerror", (e) => errs.push("reduced-motion pageerror: " + e.message));
    await rp.goto(base, { waitUntil: "load" });
    await sleep(350);
    check("12.3 reduced-motion marks the body", await rp.evaluate(() => document.body.classList.contains("no-motion")));
    await enter(rp);
    check("12.4 reduced-motion renders a static map", (await rp.locator("#renderinfo").innerText()) === "static", await rp.locator("#renderinfo").innerText());
    check("12.5 pulse animation is disabled", (await rp.locator("#mapsvg .node.pulse .disc").first().evaluate((el) => getComputedStyle(el).animationName)) === "none");
    await rm.close();

    /* ================= 13. keyboard-only bird hunt ================= */
    const kb = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "ja-JP" });
    const kp = await kb.newPage();
    kp.on("pageerror", (e) => errs.push("keyboard pageerror: " + e.message));
    await kp.goto(base, { waitUntil: "load" });
    await sleep(300);
    await enter(kp);
    for (const id of ["banner", "map", "index"]) {
      await kp.locator(`.secret-bird[data-bird="${id}"]`).focus();
      await kp.keyboard.press("Enter");
      await sleep(120);
    }
    check("13.1 birds can be collected with Enter", await kp.evaluate(() => window.ATLAS.state().key));
    await kp.locator("#doorbtn").focus();
    await kp.keyboard.press("Enter");
    await sleep(300);
    check("13.2 door opens from the keyboard", (await kp.locator("#room.on").count()) === 1);
    await kp.keyboard.press("Escape");
    await sleep(200);
    check("13.3 Escape closes it again", (await kp.locator("#room.on").count()) === 0);
    await kb.close();

    /* ================= 14. legacy storage must not unlock anything ================= */
    const lg = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: "ja-JP" });
    const lp = await lg.newPage();
    lp.on("pageerror", (e) => errs.push("legacy pageerror: " + e.message));
    await lg.addInitScript(() => {
      try {
        localStorage.setItem("atlas-ach", JSON.stringify(["banner", "map", "index"]));
        localStorage.setItem("atlas-frag", JSON.stringify(["a", "b", "c", "d"]));
        localStorage.setItem("atlas-done", "true");
      } catch {}
    });
    await lp.goto(base, { waitUntil: "load" });
    await sleep(300);
    await enter(lp);
    check("14.1 legacy keys do not unlock the door", await lp.locator("#doordock[hidden]").count() === 1);
    check("14.2 legacy keys are wiped on load", await lp.evaluate(() => !localStorage.getItem("atlas-ach") && !localStorage.getItem("atlas-frag")));
    await lg.close();

    /* ================= 15. mobile 390 ================= */
    const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ja-JP" });
    const mp = await mob.newPage();
    mp.on("pageerror", (e) => errs.push("mobile pageerror: " + e.message));
    await mp.goto(base, { waitUntil: "load" });
    await sleep(400);
    check("15.1 no horizontal overflow on 390px", (await mp.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth)) <= 1);
    const mh1 = await mp.locator(".simple-hero h1").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    check("15.2 hero name is >=40px on mobile", mh1 >= 40, mh1 + "px");
    await mp.screenshot({ path: path.join(SHOTS, "10-mobile-profile.png"), fullPage: true });
    await enter(mp);
    const bb = await mp.locator('.secret-bird[data-bird="banner"]').boundingBox();
    check("15.3 bird hit area is at least 32px", bb && bb.width >= 32 && bb.height >= 32, bb && `${Math.round(bb.width)}x${Math.round(bb.height)}`);
    for (const id of ["banner", "map", "index"]) { await mp.locator(`.secret-bird[data-bird="${id}"]`).tap(); await sleep(120); }
    await mp.locator("#doorbtn").tap();
    await sleep(350);
    check("15.4 room is reachable on mobile", (await mp.locator("#room.on").count()) === 1);
    await mp.screenshot({ path: path.join(SHOTS, "11-mobile-room.png") });
    await mob.close();

    /* ================= 16. no runtime errors, no broken requests ================= */
    check("16.1 no console errors or page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    check("16.2 no 4xx/5xx responses", badResponses.length === 0, badResponses.slice(0, 3).join(" | "));
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
    const out = [
      "ATLAS — run-all summary",
      "",
      ...report,
      "",
      "pageerrors / console errors: " + errs.length,
      ...errs.map((e) => "   " + e),
      "bad responses: " + badResponses.length,
      ...badResponses.map((e) => "   " + e),
      "",
      `flows passed ${pass} / ${pass + fail}`,
    ].join("\n");
    fs.writeFileSync(REPORT, out);
    console.log(out);
    process.exitCode = fail || errs.length || badResponses.length ? 1 : 0;
  }
})().catch((e) => {
  const out = ["ATLAS — run-all summary (aborted)", "", ...report, "", "HARNESS ERROR: " + e.stack, "", `flows passed ${pass} / ${pass + fail}`].join("\n");
  fs.writeFileSync(REPORT, out);
  console.error(out);
  process.exit(2);
});

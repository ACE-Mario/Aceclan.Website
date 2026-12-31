// Browser test of every aceclan.lol page with no clan PC and no internet: each page is opened in headless Chromium
// from a small local server that behaves like GitHub Pages, and every request to another site is answered by a
// stand-in (see `world` below). Fails on any page error (an uncaught exception in the page's script).
//
//   node tools/test/pages.test.cjs            (needs Playwright: npm install in tools/test/, or the cloud's copy)
//   SHOTDIR=/tmp/site-shots node tools/test/pages.test.cjs      # also keep a screenshot of each page
//
// What it checks:
//   1. Every page loads at desktop and phone size while the RIOT API is OFFLINE (the PC is off): no page errors, and
//      the shared header (nav.js) is drawn. This is the state strangers see most often when the PC sleeps.
//   2. The same while the RIOT API answers EMPTY ({}/[]): a page must not crash on an answer with nothing in it.
//   3. 404.html sends hand-typed links on (/Stats -> /stats/, /player/dan -> /#player/dan, /clashofclans -> ...).
//   4. Game switches: with a game "on": false in games.json, its page shows "switched off" and the home page's
//      Games menu leaves it out.
//   5. House rules from OVERVIEW.md on the live home page: "Recruiting" + the Apply form are there, Valorant content
//      is there, and nothing links to games.aceclan.lol or hypixel.aceclan.lol.
// Nothing is ever posted: the relay (forms -> Discord) is a stand-in that only counts visits.
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const SHOTS = process.env.SHOTDIR || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// Every page of the site (OVERVIEW.md "Pages"). Redirect-only pages (downloads/, clashroyale/) are in REDIRECTS.
const PAGES = ["/", "/stats/", "/combos/", "/played-with/", "/web/", "/clash-of-clans/", "/deadlock/", "/valorant/",
  "/clash-royale/", "/chess/", "/download/", "/garfield/"];
const REDIRECTS = [["/downloads/", "/download/"], ["/clashroyale/", "/clash-royale/"]];
const NOT_FOUND = [["/Stats", "/stats/"], ["/player/dan", "/#player/dan"], ["/clashofclans", "/clash-of-clans/"],
  ["/stats/dan", "/stats/#dan"], ["/no-such-page", null]];

// ---- a tiny GitHub Pages: files, folder -> index.html, /folder -> /folder/, anything else -> 404.html ----------------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
let gamesJson = null;            // test 4 swaps games.json for a copy with a game switched off
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let f = path.join(ROOT, url);
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (url === "/games.json" && gamesJson) { res.writeHead(200, { "Content-Type": TYPES[".json"] }); return res.end(gamesJson); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!url.endsWith("/")) { res.writeHead(301, { Location: url + "/" }); return res.end(); }
    f = path.join(f, "index.html");
  }
  if (!fs.existsSync(f)) {
    res.writeHead(404, { "Content-Type": TYPES[".html"] });
    return fs.createReadStream(path.join(ROOT, "404.html")).pipe(res);
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
}).listen(0, "127.0.0.1");
const BASE = () => `http://127.0.0.1:${server.address().port}`;

// ---- the outside world ---------------------------------------------------------------------------------------------
// mode "offline": the RIOT API (riot.aceclan.lol, or localhost:5080 for pages opened locally) can't be reached.
// mode "empty":   it answers 200 with an empty object (or [] for list-looking paths).
// The relay answers visits and has no stats copy; chess.com is unreachable; fonts/images from other sites are dropped.
async function world(ctx, mode) {
  await ctx.route(/^https?:\/\/(riot\.aceclan\.lol|localhost:5080|127\.0\.0\.1:5080)\//, route => {
    if (mode === "offline") return route.abort("connectionrefused");
    const list = /\/(players|combos|live)(\?|$)|regulars/.test(route.request().url());
    return route.fulfill({ status: 200, contentType: "application/json", body: list ? "[]" : "{}" });
  });
  await ctx.route(/workers\.dev\//, route => {
    const u = route.request().url();
    if (/\/visits/.test(u)) return route.fulfill({ status: 200, contentType: "application/json", body: '{"message":"OK","count":1234}' });
    if (route.request().method() === "POST") throw new Error("a test tried to POST a form: " + u);   // never
    return route.fulfill({ status: 404, contentType: "application/json", body: '{"message":"No copy"}' });
  });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => {
    const u = route.request().url();
    if (/riot\.aceclan\.lol|workers\.dev/.test(u)) return route.fallback();
    if (/hypixel\.aceclan\.lol\/mod\/latest\.json/.test(u))
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"version":"1.0.0","file":"ace.jar","notes":"test"}' });
    return route.abort("internetdisconnected");
  });
}

let failures = 0;
const check = (ok, what) => { console.log(`${ok ? "  ok  " : "  FAIL"} ${what}`); if (!ok) failures++; };

/** Open one page; return its page errors (uncaught exceptions only: failed requests are expected offline). */
async function visit(browser, url, { mode = "offline", width = 1280, height = 800, shot = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  // Pretend the visitor was already counted today, so the home page only reads the count.
  await ctx.addInitScript(() => { try { localStorage.setItem("ace-test", "1"); } catch {} });
  await world(ctx, mode);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message.split("\n")[0]));
  await page.goto(BASE() + url, { waitUntil: "load" });
  await page.waitForTimeout(1500);                    // let first fetches fail / answer and the page redraw
  const info = await page.evaluate(() => ({
    path: location.pathname + location.hash,
    nav: !!document.querySelector("#ace-nav .an-bar"),
    hasNav: !!document.getElementById("ace-nav"),
    text: document.body.innerText,
  }));
  if (shot) await page.screenshot({ path: shot });
  await ctx.close();
  return { errors, ...info };
}

(async () => {
  const browser = await chromium.launch();
  try {
    // 1 + 2: every page, offline and empty, desktop and phone
    for (const mode of ["offline", "empty"]) {
      console.log(`Pages with the RIOT API ${mode}:`);
      for (const url of PAGES) {
        for (const [w, h] of [[1280, 800], [390, 844]]) {
          const shot = SHOTS ? path.join(SHOTS, `${mode}-${url.replace(/\W+/g, "_") || "home"}-${w}.png`) : "";
          const r = await visit(browser, url, { mode, width: w, height: h, shot });
          check(!r.errors.length, `${url} ${w}px: no page errors${r.errors.length ? ": " + [...new Set(r.errors)].join(" | ") : ""}`);
          if (r.hasNav && w === 1280) check(r.nav, `${url}: the shared header is drawn`);
        }
      }
    }

    // 3: redirects and 404.html
    console.log("Redirects:");
    for (const [from, to] of REDIRECTS) {
      const r = await visit(browser, from);
      check(r.path === to, `${from} -> ${to} (got ${r.path})`);
    }
    for (const [from, to] of NOT_FOUND) {
      const r = await visit(browser, from);
      if (to) check(r.path === to, `404.html sends ${from} -> ${to} (got ${r.path})`);
      else check(r.path === from && /nothing here|isn.t on aceclan/i.test(r.text), `${from} shows the not-found page`);
      check(!r.errors.length, `${from}: no page errors${r.errors.length ? ": " + r.errors.join(" | ") : ""}`);
    }

    // 4: game switches
    console.log("Game switches:");
    const games = JSON.parse(fs.readFileSync(path.join(ROOT, "games.json"), "utf8"));
    const val = games.games.find(g => g.id === "valorant");
    val.on = false;
    gamesJson = JSON.stringify(games);
    let r = await visit(browser, "/valorant/");
    check(/switched off/i.test(r.text), "a switched-off game's page says it's switched off");
    const ctx = await browser.newContext(); await world(ctx, "offline");
    const page = await ctx.newPage();
    await page.goto(BASE() + "/"); await page.waitForTimeout(800);
    const menu = await page.evaluate(() => { const b = document.querySelector(".an-games"); if (b) b.click(); return document.querySelector("#an-menu")?.innerText || ""; });
    check(menu && !/Valorant/.test(menu), "the Games menu leaves a switched-off game out");
    await ctx.close();
    gamesJson = null;

    // 5: house rules (OVERVIEW.md "Rules to keep"), on the page as served
    console.log("Home page rules:");
    const home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    check(/Recruiting/.test(home), 'home keeps the "Recruiting" tag');
    check(/id="contact"/.test(home) && /\/apply/.test(home), "home keeps the Apply form");
    check(/Valorant/i.test(home), "home keeps Valorant content");
    // Addresses only (a comment naming the rule is fine): https://games.aceclan.lol, //hypixel.aceclan.lol/...
    check(!/(https?:)?\/\/(games|hypixel)\.aceclan\.lol/.test(home), "home doesn't link to games.aceclan.lol or hypixel.aceclan.lol");
    const dl = fs.readFileSync(path.join(ROOT, "download/index.html"), "utf8");
    check(/<meta name="robots" content="noindex/.test(dl), "the download page stays unlisted (noindex)");
    // The comic gallery is reachable only by its link: noindex, no links out, and nothing links to it.
    const gf = fs.readFileSync(path.join(ROOT, "garfield/index.html"), "utf8");
    check(/<meta name="robots" content="noindex/.test(gf), "the comic gallery stays unlisted (noindex)");
    check(!/<a[\s>]/i.test(gf) && !/nav\.js|ace-nav/.test(gf), "the comic gallery has no links out (no <a>, no shared header)");
    const linksIn = ["index.html", "nav.js", "games.json", "404.html"].concat(PAGES.filter(p => p !== "/garfield/" && p !== "/")
      .map(p => p.slice(1) + "index.html")).filter(f => /garfield/i.test(fs.readFileSync(path.join(ROOT, f), "utf8")));
    check(!linksIn.length, "nothing on the site mentions /garfield" + (linksIn.length ? " (" + linksIn.join(", ") + ")" : ""));
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures ? `${failures} check(s) failed` : "all page checks passed");
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log("HARNESS FAIL " + (e.stack || e)); process.exit(1); });

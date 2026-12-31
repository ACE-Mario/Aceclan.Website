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
//   6. The host's admin page (/admin/): signed out it shows only the sign-in card and fetches nothing; signed in (a made-up
//      token, the games server answered by a stand-in with made-up people, rooms, programs and to-dos) every tab
//      draws, the token leaves the address bar, program buttons ask "Sure?" first, and nothing errors.
// Nothing is ever posted: the relay (forms -> Discord) is a stand-in that only counts visits.
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const SHOTS = process.env.SHOTDIR || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// Every page of the site (OVERVIEW.md "Pages"). Redirect-only pages (downloads/, clashroyale/) are in REDIRECTS.
const PAGES = ["/", "/stats/", "/combos/", "/played-with/", "/web/", "/clash-of-clans/", "/deadlock/", "/valorant/",
  "/clash-royale/", "/chess/", "/download/", "/admin/", "/garfield/"];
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


// ---- 6: the admin page's stand-in games server (play.aceclan.lol) and GitHub ------------------------------------------
function adminSuite() {
  const now = Math.floor(Date.now() / 1000);
  const row = (site, path, extra) => ({ site, path, title: "Page " + path, name: "", phone: false, away: false, ref: "",
    country: "AU", pages: 1, who: "visitor ab12", on: 300, onPage: 40, seen: 5, ...extra });
  return {
    now, control: ["riot", "jerry", "hypixel", "overlay", "deploy", "datawatch"],
    presence: { people: [row("aceclan.lol", "/stats/#mario", { phone: true }), row("hypixel", "/codex/", { away: true, ref: "google.com" }),
      row("games", "/hangout/", { name: "Mario", pages: 4 })], counts: { "aceclan.lol": 1, hypixel: 1, games: 1 }, total: 3, browsers: 2,
      today: { "aceclan.lol": 9, hypixel: 4, games: 7 }, peak: { "aceclan.lol": 3 }, date: "2026-12-31", ttl: 75,
      graph: Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 300, { "aceclan.lol": i % 4, games: (i * 7) % 5 }]) },
    games: { server: { uptime: 7200, memoryMB: 180, sockets: 4, commit: "abc1234 2026-12-31T10:00:00+10:30 Test commit" },
      totals: { rooms: 1, online: 2, playing: 1, watching: 0 }, paused: false, pending: null,
      games: [{ id: "whoami", name: "ACE Who Am I?", off: false }],
      rooms: [{ room: "ABCD", game: "whoami", title: "ACE Who Am I?", phase: "play", inGame: true, discord: false, idle: 12, online: 2,
        people: [{ name: "Mario", online: true, host: true, watching: false, bot: false, away: 0 }, { name: "Bot 1", online: true, bot: true }] }] },
    pc: { age: 4, busy: false, error: "", data: { deploy_text: "Checked 20s ago", deploy_waiting: {},
      services: [{ key: "games", name: "Games server", what: "rooms", running: true, pid: 1, keep_running: true },
        { key: "riot", name: "RIOT API", what: "stats", running: false, keep_running: true },
        { key: "jerry", name: "Jerry (Discord bot)", what: "bot", running: true, pid: 2, mem: 300, keep_running: true }],
      sites: [{ name: "Clan site", url: "https://aceclan.lol", state: "up", text: "Online (200)", ms: 80 },
        { name: "Riot stats", url: "https://riot.aceclan.lol", state: "down", text: "Offline", ms: null }] } },
    helpers: { preflight: { ok: true, at: now - 600, commit: "abc1234", games: 40, failed: [] },
      maintenance: { at: now - 3600, problems: [], disks: { "C:\\": { free: 3e10, total: 2.5e11 } }, sizes: { "Jerry recordings": 5e9 }, lastBackup: { file: "C:\\ACE backups\\x.zip" } },
      statsCopy: { last_ok: now - 7200, files: 190, bytes: 8e6, error: null, skipped: [] },
      dataWatch: { state: "idle", updated: new Date().toISOString(), result: "nothing new", problems: [], changed: [], review: 2 } },
    repos: [{ name: "aceclan.lol", branch: "main", commit: "abc1234", when: now - 60, subject: "Test", dirty: 0, remote: true, ahead: 0, behind: 0 }],
    todo: [{ text: "Test item", needs: "Nothing", who: "Claude" }],
  };
}
async function adminWorld(ctx, { signedIn = true } = {}) {
  await world(ctx, "offline");
  const calls = [];
  await ctx.route(/^https:\/\/play\.aceclan\.lol\//, route => {
    const u = route.request().url(), body = JSON.parse(route.request().postData() || "{}");
    calls.push({ u, body });
    const ok = signedIn && body.token === "test-token";
    if (!ok) return route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Sign in again.","why":"signin"}' });
    if (/\/me$/.test(u)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "1", name: "Test host" }, expires: 0 }) });
    if (/\/suite$/.test(u)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(adminSuite()) });
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await ctx.route(/^https:\/\/api\.github\.com\//, route => {
    const u = route.request().url();
    const body = /\/commits\/main/.test(u) ? { sha: "abcdef1234567", html_url: "https://github.com/x", commit: { message: "Test commit\n\nmore", committer: { date: new Date().toISOString() } } }
      : /actions\/runs/.test(u) ? { workflow_runs: [{ name: "Tests", status: "completed", conclusion: "success", html_url: "https://github.com/x", created_at: new Date().toISOString() }] }
      : [{ number: 7, title: "A test PR", draft: true, html_url: "https://github.com/x" }];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  return calls;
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

    // 6: the admin page
    console.log("Admin page:");
    for (const [w, h] of [[1280, 800], [390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const calls = await adminWorld(ctx);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message.split("\n")[0]));
      await page.goto(BASE() + "/admin/#t=test-token");
      await page.waitForTimeout(1500);
      check(await page.evaluate(() => location.hash === "" && sessionStorage.getItem("ace-site-admin") === "test-token"), `admin ${w}px: the token moves out of the address bar`);
      check(calls.some(c => /\/suite$/.test(c.u)), `admin ${w}px: asks the games server for everything`);
      const tabs = {};
      for (const t of ["overview", "people", "pc", "code", "todo", "links"]) {
        await page.click(`#tabs button[data-tab="${t}"]`);
        tabs[t] = await page.evaluate(id => document.getElementById("tab-" + id).innerText, t);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `admin-${t}-${w}.png`), fullPage: true });
      }
      check(/people on the sites now/.test(tabs.overview) && /RIOT API/.test(tabs.overview) && /Jerry/.test(tabs.overview), `admin ${w}px: overview cards`);
      check(/\/stats\/#mario/.test(tabs.people) && /Mario/.test(tabs.people) && /ABCD/.test(tabs.people), `admin ${w}px: people on now + games rooms`);
      check(/RIOT API/.test(tabs.pc) && /Preflight/.test(tabs.pc) && /aceclan\.lol/.test(tabs.pc), `admin ${w}px: PC programs, checks, repos`);
      check(/A test PR/.test(tabs.code) && /1\.0\.0/.test(tabs.code), `admin ${w}px: GitHub + releases`);
      check(/Test item/.test(tabs.todo), `admin ${w}px: to-do list`);
      check(await page.evaluate(() => /isn't running/.test(document.getElementById("alerts").innerText)), `admin ${w}px: a stopped keep-running program is an alert`);
      // Start RIOT API: first tap asks "Sure?", second sends it
      await page.click('#tabs button[data-tab="pc"]');
      const before = calls.filter(c => /\/pc$/.test(c.u)).length;
      await page.click('#progs button:text-is("Start")');
      check(calls.filter(c => /\/pc$/.test(c.u)).length === before, `admin ${w}px: one tap only arms the button`);
      await page.click('#progs button:text-is("Sure?")');
      await page.waitForTimeout(300);
      check(calls.some(c => /\/pc$/.test(c.u) && c.body.key === "riot" && c.body.verb === "start"), `admin ${w}px: the second tap starts the program`);
      check(!errors.length, `admin ${w}px: no page errors${errors.length ? ": " + [...new Set(errors)].join(" | ") : ""}`);
      await ctx.close();
    }
    {   // signed out: only the sign-in card, and nothing is fetched from anywhere else
      const ctx = await browser.newContext();
      await adminWorld(ctx, { signedIn: false });
      const outside = [];
      ctx.on("request", r => { if (!/^http:\/\/127\.0\.0\.1/.test(r.url())) outside.push(r.url()); });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message.split("\n")[0]));
      await page.goto(BASE() + "/admin/");
      await page.waitForTimeout(800);
      check(await page.evaluate(() => !document.getElementById("gate").hidden && document.getElementById("app").hidden), "admin signed out: only the sign-in card shows");
      check(!(await page.evaluate(() => document.body.textContent)).includes("A test PR") && !outside.length,
        "admin signed out: nothing else is shown or fetched" + (outside.length ? " (" + outside.join(", ") + ")" : ""));
      check(!errors.length, `admin signed out: no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
      await ctx.close();
    }
    {   // a games server still on its old code turns aceclan.lol away (403): say so, keep the sign-in for Try again
      const ctx = await browser.newContext();
      await adminWorld(ctx);
      await ctx.route(/^https:\/\/play\.aceclan\.lol\//, route => route.fulfill({ status: 403, contentType: "application/json", body: '{"error":"Not from here."}' }));
      const page = await ctx.newPage();
      await page.goto(BASE() + "/admin/#t=test-token");
      await page.waitForTimeout(800);
      const st = await page.evaluate(() => ({ text: document.getElementById("gate-text").textContent, retry: !document.getElementById("gate-retry").hidden,
        kept: sessionStorage.getItem("ace-site-admin") }));
      check(/older version/.test(st.text) && st.retry && st.kept === "test-token", "admin: an old games server says so and offers Try again");
      await ctx.close();
    }
    const adminHtml = fs.readFileSync(path.join(ROOT, "admin/index.html"), "utf8");
    check(/<meta name="robots" content="noindex/.test(adminHtml), "the admin page stays unlisted (noindex)");
    check(!/innerHTML/.test(adminHtml), "the admin page never uses innerHTML (everything from servers goes in as text)");
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures ? `${failures} check(s) failed` : "all page checks passed");
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log("HARNESS FAIL " + (e.stack || e)); process.exit(1); });

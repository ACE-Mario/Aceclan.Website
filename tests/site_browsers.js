// Browser check of every aceclan.lol page with made-up data (tests/site_mocks.js), so any change to the site can be
// checked anywhere, without the clan PC or the internet. It opens every page and the important #hash pages at desktop
// and phone size, waits for each one to put its real content on screen, and fails on:
//   - page errors (uncaught exceptions) and console errors,
//   - the page's content not appearing (a per-check list of selectors / text),
//   - tell-tale broken text on screen: "undefined", "NaN", "[object Object]", and (with the PC "on") the pages'
//     own "offline" / "Couldn't load" notes or a "Loading…" that never went away.
// Every check saves a full-page JPEG screenshot. Nothing leaves the machine: the mocks answer the RIOT API, the relay
// (forms are caught, never sent to Discord), Chess.com, valorant-api.com and hypixel.aceclan.lol, and block the rest.
//
// Run it (from the repo root):
//   python -m http.server 8791                  # in another terminal: the plain static site is all it needs
//   NODE_PATH=$(npm root -g) node tests/site_browsers.js [filter ...] [--offline] [--only-desktop|--only-phone]
//     filter   only checks whose name contains one of these words, e.g. `node tests/site_browsers.js stats valorant`
//     --offline   the clan PC is "off" (every RIOT API call answers 503): checks each page's offline note, and that
//                 /stats falls back to the relay's saved copy
//     --copy      the clan PC is off and the relay is down, but the daily copy on GitHub (stats-data branch, see
//                 shared/copy.js) is there: every page must fill in from it and show its "saved daily copy" note
// Settings by environment: BASE (default http://localhost:8791), SHOTDIR (default /tmp/ace-site), SIZES
// (default 1280x900,390x844). Exits 1 if anything failed.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const mocks = require("./site_mocks");

const BASE = process.env.BASE || "http://localhost:8791";
const OUT = process.env.SHOTDIR || "/tmp/ace-site";
const argv = process.argv.slice(2);
const COPY = argv.includes("--copy");                    // PC off, daily GitHub copy there (implies offline)
const OFFLINE = COPY || argv.includes("--offline");
let SIZES = (process.env.SIZES || "1280x900,390x844").split(",").map(s => s.split("x").map(Number));
if (argv.includes("--only-desktop")) SIZES = SIZES.filter(([w]) => w >= 600);
if (argv.includes("--only-phone")) SIZES = SIZES.filter(([w]) => w < 600);
const MODE = COPY ? "copy" : OFFLINE ? "offline" : "online";   // also the screenshot folder
const FILTERS = argv.filter(a => !a.startsWith("--"));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Ids the mocks use, so the deep links below point at things that exist.
const [M0, M1, M2] = mocks.MEMBERS;
const homeLeague = mocks.homePlayers().filter(p => p.games.includes("league"));
const ridHash = rid => encodeURIComponent(rid);

// ---- The checks -------------------------------------------------------------------------------------------------
// Each: name, url (path + ?query + #hash), wait = selectors that must appear (all of them), text = strings that must be
// on the page, act = optional extra steps (clicks...) run after the page is ready, followed by the same checks.
// Selectors use state "attached" (phones hide some columns), so they test that the content was built.
const ONLINE = [
  // Home: cards, live game, ladder, recent games, totals, a profile, a scoreboard, the Apply form (caught by the mock).
  { name: "home", url: "/", wait: ["#player-grid .player-card .lol-rank", "#live-game:not([hidden]) .lg", "#lad-lol .lad-row", "#lad-val .lad-row", "#feed .fg", "#totals:not([hidden]) .tot", "#visits:not([hidden])"] },
  { name: "home-profile", url: `/#player/${ridHash(homeLeague[0].rid)}`, wait: ["#pf:not([hidden]) .pf-head", "#pf-graph svg", "#pf-more-stats:not([hidden]) .t", ".pf-match"] },
  { name: "home-match", url: `/#match/${mocks.matchId(2)}`, wait: [".mx-team .mx-row.ace", ".mx-bans img"] },
  { name: "home-someone", url: `/#someone/${mocks.matchId(2)}/3`, wait: ["#pf:not([hidden]) .pf-head", ".pf-match"], text: ["Not in ACE"] },
  { name: "home-apply", url: "/", desktopOnly: true, wait: ["#apply-form"], act: async (p, log) => {
      await p.fill('#apply-form [name="discord"]', "mock_tester");
      await p.fill('#apply-form [name="riot"]', "Mock Tester#TEST");
      await p.check('#apply-form [name="games"][value="League"]');
      await p.click("#apply-send");
      await p.waitForFunction(() => /Application sent/.test(document.getElementById("apply-status").textContent), null, { timeout: 5000 });
      if (!log.posted.some(x => x.path === "/apply")) throw new Error("the Apply form didn't POST /apply to the (mock) relay");
    } },
  // Stats: clan page, every player tab (TABS in stats/index.html), arena, games, champion, compare, challenges, replay.
  { name: "stats-clan", url: "/stats/#clan", wait: ["#out .rec-grid .rec", "#out table.t", "#ban-table", "#who button"] },
  ...["overview", "insights", "champions", "builds", "laning", "roles", "fighting", "macro", "teamwork", "form", "progress", "highlights"].map(tab => ({
    name: `stats-${tab}`, url: `/stats/#${M0.id}/${tab}`, wait: [tab === "highlights" ? "#out .tiles .tile" : "#out h2.cat", "#tabs:not([hidden]) button.active",
      ...(tab === "overview" ? ["#live .live", "#out .graph"] : []), ...(tab === "progress" ? ["#proj .proj-chart"] : []), ...(tab === "champions" ? ["#champ-table tbody tr"] : [])] })),
  { name: "stats-games", url: `/stats/#${M1.id}/games`, wait: ["#out .gms .gm", "#gmore"], act: async p => {
      await p.click("#gmore"); await p.waitForFunction(() => document.querySelectorAll("#out .gms .gm").length > 25, null, { timeout: 5000 }); } },
  { name: "stats-yearinlol", url: `/stats/#${M0.id}/yearinlol`, wait: ["#out .yr-hero", "#out .yr-card", "#out .months i"] },
  { name: "stats-champ", url: `/stats/#${M0.id}/champ/103`, wait: ["#out .champ-hero", "#out .gms .gm"] },
  { name: "stats-arena", url: `/stats/#${M0.id}/overview`, wait: ["#out h2.cat"], act: async p => {
      await p.click('#queues [data-q="arena"]'); await p.waitForSelector("text=PLACEMENTS", { timeout: 5000 }); } },
  { name: "stats-compare", url: `/stats/#compare/${M0.id}/${M1.id}`, wait: ["#out .cmp-row", "#out .cmp-head"] },
  { name: "stats-challenges", url: "/stats/#challenges", wait: ["#out .ch-card", "#ch-race tbody tr", "#out .ch-long"] },
  { name: "stats-replay", url: `/stats/#replay/${mocks.matchId(4)}`, wait: ["#rp-map circle", "#out .rp-events .ev"], act: async p => {
      await p.fill("#rp-min", "10").catch(() => {}); await p.$eval("#rp-min", el => { el.value = 10; el.dispatchEvent(new Event("input")); }); } },
  // Duos, Played with, The web.
  { name: "combos", url: "/combos/", wait: ["#cb-grid td", "#cb-lineups .cb-line"], act: async p => { await p.click('#cb-kinds [data-kind="ranked"]'); await p.click('#cb-sort [data-sort="games"]'); } },
  { name: "played-with", url: "/played-with/", wait: ["#regs button.reg"] },
  { name: "played-with-search", url: `/played-with/?riotId=${encodeURIComponent(mocks.OUTSIDERS[0])}`, wait: ["#out .tiles", "#games .game", "#out .mrow"] },
  { name: "played-with-ace", url: `/played-with/?riotId=${encodeURIComponent(M2.riotId)}`, wait: ["#out .msg a"], text: ["is in ACE"] },
  { name: "web", url: "/web/", wait: ["canvas"], settle: 1500 },
  { name: "web-sample", url: "/web/?sample", wait: ["canvas", "#banner:not([hidden])"], settle: 1500 },
  // Deadlock.
  { name: "deadlock", url: "/deadlock/", wait: [".board .row", "table td.hero"] },
  { name: "deadlock-player", url: `/deadlock/#player/${M1.id}`, wait: ["#games .game", "#mates .mate", "#builds .brow"] },
  { name: "deadlock-match", url: `/deadlock/#match/${mocks.dlMatchId(3)}`, wait: ["table.sb tr.p", "#graph svg"], act: async p => {
      await p.click("table.sb tr.p"); await p.waitForSelector("tr.detail .tl"); await p.click('[data-g="players"]'); } },
  // Valorant.
  { name: "valorant", url: "/valorant/", wait: [".board .row", "#bestrounds .bcard", ".mates .mate"] },
  { name: "valorant-player", url: `/valorant/#player/${M0.id}`, wait: ["#rr svg", "#games .game", "#habits .tile", "#seasons table"] },
  { name: "valorant-match", url: `/valorant/#match/${mocks.valMatchId(1)}/3`, wait: ["#rstrip button", "#sb table", "#feed .fline", "#mmsvg"], act: async p => {
      await p.click("#next"); await p.click("#play"); await sleep(600); } },
  // Clash of Clans (switched off in games.json: the mock turns every game on so the page itself is tested).
  { name: "clash-of-clans", url: "/clash-of-clans/", wait: [".clan", ".board .row", "a.live"], act: async p => {
      for (const t of ["wars", "cwl", "raids", "roster"]) { await p.click(`[data-tab="${t}"]`); await p.waitForSelector("#tab table, #tab .wars"); } } },
  { name: "clash-of-clans-war", url: "/clash-of-clans/#war/war-3", wait: [".attacker", ".sides"] },
  { name: "clash-of-clans-player", url: `/clash-of-clans/#player/${M1.id}`, wait: [".acc-tabs", ".unit", ".heroes .hero"] },
  // Clash Royale (also switched off for real).
  { name: "clash-royale", url: "/clash-royale/", wait: [".board .row", ".deck .cicon"] },
  { name: "clash-royale-player", url: `/clash-royale/#player/${M0.id}`, wait: ["#games .game", "#colgrid .cicon", "#chart svg", "#decks .deckrow"] },
  { name: "clashroyale-redirect", url: "/clashroyale/", wait: [".board .row"], path: "/clash-royale/" },
  // Chess.com.
  { name: "chess", url: "/chess/", wait: [".board .row", "#clanChart svg", "#h2h table"] },
  { name: "chess-player", url: `/chess/#player/${M0.id}`, wait: ["#plChart svg", "#games .game", "#plRest table"] },
  { name: "chess-lookup", url: "/chess/#u/some_stranger", wait: ["#plChart svg", "#games .game"], text: ["not in ACE"] },
  // Downloads, the redirects and the not-found page.
  { name: "download", url: "/download/", wait: ["#mod-gets a + a"], text: ["Version 9.9.9-mock", "Version 2"] },
  { name: "downloads-redirect", url: "/downloads/", wait: ["#mod-gets"], path: "/download/" },
  { name: "404", url: "/no-such-page-here", wait: [".go a"], text: ["NOTHING HERE"] },
  { name: "404-redirect", url: "/Stats", wait: ["#who button"], path: "/stats/" },
  { name: "404-player", url: `/player/${encodeURIComponent(M1.riotId)}`, wait: ["#pf:not([hidden]) .pf-head"], path: "/" },
];
// The "switched off" note for a game that's off in the real games.json (served as it is for this one check).
ONLINE.push({ name: "switched-off", url: "/clash-of-clans/", realGames: true, wait: ["#an-off-note, .an-off-note"], text: ["switched off"], skipIf: () => {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "games.json"), "utf8")).games.find(x => x.id === "clash-of-clans");
  return g && g.on !== false;                                    // only meaningful while Clash of Clans is off
} });

// With the clan PC off: every page must say so plainly (or fall back), and nothing may crash.
const OFFLINE_CHECKS = [
  { name: "home", url: "/", wait: ["#player-grid .player-card"] },
  { name: "home-profile", url: `/#player/${ridHash(homeLeague[0].rid)}`, wait: ["#pf:not([hidden]) .pf-empty"], text: ["offline"] },
  { name: "stats-clan", url: "/stats/#clan", wait: ["#asof:not([hidden])", "#out .rec-grid .rec"], text: ["saved stats as of"] },
  { name: "stats-overview", url: `/stats/#${M0.id}/overview`, wait: ["#asof:not([hidden])", "#out h2.cat"] },
  { name: "stats-games", url: `/stats/#${M0.id}/games`, wait: ["#asof:not([hidden])", "#out .gms .gm"] },
  { name: "stats-yearinlol", url: `/stats/#${M0.id}/yearinlol`, wait: ["#out .yr-hero"] },
  { name: "stats-champ", url: `/stats/#${M0.id}/champ/103`, wait: ["#out .st-empty"], text: ["needs the clan PC"] },
  { name: "combos", url: "/combos/", wait: ["#cb-offline:not([hidden])"] },
  { name: "played-with", url: "/played-with/", wait: ["#regs .msg"], text: ["offline"] },
  { name: "web", url: "/web/", wait: ["#try-sample"], act: async p => { await p.click("#try-sample"); await p.waitForSelector("canvas"); } },
  { name: "deadlock", url: "/deadlock/", wait: ["#out .msg"], text: ["offline"] },
  { name: "valorant", url: "/valorant/", wait: ["#out .msg"], text: ["offline"] },
  { name: "clash-of-clans", url: "/clash-of-clans/", wait: ["#out .msg"], text: ["offline"] },
  { name: "clash-royale", url: "/clash-royale/", wait: ["#out .msg"], text: ["offline"] },
  { name: "chess", url: "/chess/", wait: ["#out .msg"] },
  { name: "download", url: "/download/", wait: ["#mod-gets a"] },
];

// With the clan PC off but the daily copy on GitHub there (--copy; the relay's hourly copy is "down" too, so /stats
// has to use the GitHub copy): every page must fill in from it and say how old it is.
const NOTE = "#ace-copy-note";
const COPY_CHECKS = [
  { name: "home", url: "/", wait: ["#player-grid .player-card .lol-rank", "#lad-lol .lad-row", "#totals:not([hidden]) .tot", NOTE], text: ["saved daily copy"] },
  { name: "home-profile", url: `/#player/${ridHash(homeLeague[0].rid)}`, wait: ["#pf:not([hidden]) .pf-head", ".pf-match"] },
  { name: "stats-clan", url: "/stats/#clan", wait: ["#asof:not([hidden])", "#out .rec-grid .rec"], text: ["saved stats as of"] },
  { name: "stats-overview", url: `/stats/#${M0.id}/overview`, wait: ["#asof:not([hidden])", "#out h2.cat"] },
  { name: "stats-games", url: `/stats/#${M0.id}/games`, wait: ["#out .gms .gm"] },
  { name: "stats-challenges", url: "/stats/#challenges", wait: ["#out .ch-card"] },
  { name: "stats-champ", url: `/stats/#${M0.id}/champ/103`, wait: ["#out .st-empty"], text: ["needs the clan PC"] },
  { name: "combos", url: "/combos/", wait: ["#cb-grid td", NOTE] },
  { name: "played-with", url: "/played-with/", wait: ["#regs button.reg", NOTE] },
  { name: "web", url: "/web/", wait: ["canvas", NOTE], settle: 1500 },
  { name: "deadlock", url: "/deadlock/", wait: [".board .row", NOTE] },
  { name: "deadlock-player", url: `/deadlock/#player/${M1.id}`, wait: ["#games .game", "#builds .brow"] },
  { name: "valorant", url: "/valorant/", wait: [".board .row", NOTE] },
  { name: "valorant-player", url: `/valorant/#player/${M0.id}`, wait: ["#rr svg", "#games .game", "#habits .tile"] },
  { name: "clash-of-clans", url: "/clash-of-clans/", wait: [".clan", ".board .row", NOTE] },
  { name: "clash-of-clans-player", url: `/clash-of-clans/#player/${M1.id}`, wait: [".acc-tabs"] },
  { name: "clash-royale", url: "/clash-royale/", wait: [".board .row", NOTE] },
  { name: "clash-royale-player", url: `/clash-royale/#player/${M0.id}`, wait: ["#games .game"] },
  { name: "chess", url: "/chess/", wait: [".board .row"] },
];

// Broken-looking text that should never be on screen. Online, the pages' own "can't load" notes count as broken too.
const ALWAYS_BAD = [/\bundefined\b/, /\bNaN\b/, /\[object Object\]/, /\bInfinity\b(?! Edge)/];
const ONLINE_BAD = [/offline right now/i, /Couldn't (load|find|reach)/i, /Loading…/, /Not enough games yet/];

// ---- Running one check -------------------------------------------------------------------------------------------
async function runCheck(browser, check, [w, h]) {
  const phone = w < 600, problems = [], label = `${check.name} @${w}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1,
    reducedMotion: "reduce" });          // no fade-ins: the home page's scroll-triggered .reveal sections show at once
  const log = await mocks.route(ctx, { offline: OFFLINE, copy: COPY, relay: !COPY, games: check.realGames ? "real" : "all-on", base: BASE });
  const page = await ctx.newPage();
  page.on("pageerror", e => problems.push(`page error: ${e.message.split("\n")[0]}`));
  page.on("console", m => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Failed to load resource|net::ERR_BLOCKED_BY_CLIENT/.test(t)) return;          // the mocks' own 404/503s and blocks
    if (OFFLINE && /^Error\b/.test(t)) return;                                           // pages logging the expected failure
    problems.push(`console error: ${t.slice(0, 200)}`);
  });
  try {
    await page.goto(BASE + check.url, { waitUntil: "load" });
    for (const sel of check.wait || []) {
      try { await page.waitForSelector(sel, { state: "attached", timeout: 10000 }); }
      catch { problems.push(`never appeared: ${sel}`); }
    }
    await sleep(check.settle || 500);
    if (check.act) { try { await check.act(page, log); await sleep(400); } catch (e) { problems.push(`action failed: ${e.message.split("\n")[0]}`); } }
    if (check.path && new URL(page.url()).pathname !== check.path) problems.push(`ended up on ${new URL(page.url()).pathname}, expected ${check.path}`);
    const text = await page.evaluate(() => document.body.innerText);
    for (const t of check.text || []) if (!text.toLowerCase().includes(t.toLowerCase())) problems.push(`missing text: "${t}"`);
    for (const re of [...ALWAYS_BAD, ...(OFFLINE ? [] : ONLINE_BAD)]) {
      const m = text.match(re);
      if (m) { const i = text.indexOf(m[0]); problems.push(`bad text on screen: "…${text.slice(Math.max(0, i - 50), i + 40).replace(/\s+/g, " ")}…"`); }
    }
    // Wider than the screen = sideways scrolling (or, on a phone, the whole page zoomed out to fit): a common layout
    // slip. Measured against the size asked for, since a phone browser widens innerWidth to fit wide content.
    const over = await page.evaluate(() => document.documentElement.scrollWidth) - w;
    if (over > 2) problems.push(`page is ${over}px wider than the ${w}px screen`);
    const file = path.join(OUT, MODE, `${check.name}-${w}.jpg`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, type: "jpeg", quality: 70, fullPage: true });
  } catch (e) {
    problems.push(`crashed: ${e.message.split("\n")[0]}`);
  }
  await ctx.close();
  return { label, problems, blocked: log.blocked };
}

// ---- Main ------------------------------------------------------------------------------------------------------
(async () => {
  // The static server must be up (this script serves nothing itself).
  try { const r = await fetch(BASE + "/games.json"); if (!r.ok) throw new Error(r.status); }
  catch { console.error(`Nothing at ${BASE}. Start the site first: python -m http.server ${new URL(BASE).port || 80}  (from the repo root)`); process.exit(2); }

  const list = (COPY ? COPY_CHECKS : OFFLINE ? OFFLINE_CHECKS : ONLINE).filter(c => !FILTERS.length || FILTERS.some(f => c.name.includes(f))).filter(c => !(c.skipIf && c.skipIf()));
  const browser = await chromium.launch();
  const jobs = [];
  for (const size of SIZES) for (const c of list) if (!(c.desktopOnly && size[0] < 600)) jobs.push([c, size]);
  const results = [], blocked = new Set();
  // A few pages at a time: each check gets its own browser context (fresh storage, its own mock log).
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < jobs.length) {
      const [c, size] = jobs[next++];
      const r = await runCheck(browser, c, size);
      r.blocked.forEach(b => blocked.add(b));
      results.push(r);
      console.log(`${r.problems.length ? "FAIL" : " ok "}  ${r.label}${r.problems.map(p => `\n        - ${p}`).join("")}`);
    }
  }));
  await browser.close();

  const failed = results.filter(r => r.problems.length);
  console.log(`\n${MODE[0].toUpperCase() + MODE.slice(1)} run: ${results.length - failed.length} passed, ${failed.length} failed (of ${results.length}). Screenshots in ${path.join(OUT, MODE)}`);
  if (blocked.size) console.log(`Blocked (not mocked, never sent):\n${[...blocked].map(b => "  " + b).join("\n")}`);
  process.exit(failed.length ? 1 : 0);
})();

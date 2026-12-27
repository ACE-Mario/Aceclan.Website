// AceCopy: the daily saved copy of the RIOT API, for when the clan PC is off.
//
// Every stats page reads the RIOT API on the clan PC (riot.aceclan.lol). When the PC is off, the Cloudflare tunnel
// answers with an error page (5xx, no CORS headers, so fetch() throws) and the pages used to just say "offline".
// Once a day the PC uploads what those pages ask for most to the `stats-data` branch of this repo
// (G:\AceClan\tools\stats_copy.py on the PC). This file reads that copy back:
//
//   <script src="/shared/copy.js"></script>          before the page's own script
//   const r = await AceCopy.fetch(RIOT + "/v1/valorant?mode=standard");
//
// AceCopy.fetch(url, options) is a drop-in for fetch(): it asks the PC first, and only if that fails (no answer or a
// 5xx) and the copy has that exact path does it answer from the copy, as a normal 200 Response. A 4xx from a PC that
// is on is passed straight through (that's a real answer, e.g. "no such player"). POSTs never use the copy.
// The first time a page is answered from the copy, a small note goes at the top of <main>: "The clan PC is off, so
// this is the saved copy from <when>". Pages can also listen for the "ace-copy" event (detail = {at}) on window, and
// set AceCopy.quiet = true to draw their own note instead (the stats page does, with its "as of" bar).
//
// What's in the copy (stats-data branch):
//   index.json   {"at": <unix seconds>, "paths": {"/v1/valorant?mode=standard": "d/1f2e3d4c5b6a7980.json", ...}}
//   d/<id>.json  one API answer each, exactly as the PC gave it
// Paths are matched after decoding and lower-casing, so "/player/ACE%20Mario%23OCE" and "/player/ace mario#oce" are
// the same entry (pages and the PC don't always encode Riot IDs the same way).
//
// raw.githubusercontent.com sends CORS headers and caches for about 5 minutes, which is plenty for a daily copy.
// For local testing, ?copy=<base url> on the page address reads the copy from somewhere else.
(() => {
  "use strict";
  const DEFAULT_BASE = "https://raw.githubusercontent.com/ACE-Mario/Aceclan.Website/stats-data/";
  const override = new URLSearchParams(location.search).get("copy");
  const BASE = (override || DEFAULT_BASE).replace(/\/?$/, "/");
  const RIOT_HOSTS = /^https?:\/\/(riot\.aceclan\.lol|localhost:5080|127\.0\.0\.1:5080)(\/|$)/;

  // One API path ("/v1/x?y=z") as the key both sides agree on.
  const norm = p => { let s = String(p); try { s = decodeURIComponent(s); } catch { /* keep it as it is */ } return s.toLowerCase(); };

  // The copy's index, loaded once per page visit (only when the PC first fails), as {at, files: Map(normPath -> file)}.
  let indexPromise = null;
  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch(BASE + "index.json", { cache: "no-cache" })
        .then(r => r.ok ? r.json() : null)
        .then(j => j && j.paths ? { at: j.at || 0, files: new Map(Object.entries(j.paths).map(([p, f]) => [norm(p), f])) } : null)
        .catch(() => null)
        .then(ix => { if (!ix) indexPromise = null; return ix; });   // no copy right now: try again next time
    }
    return indexPromise;
  }

  // The saved answer for one API path, or null when the copy doesn't have it. Each file is fetched once per visit.
  const answers = new Map();
  async function lookup(path) {
    const ix = await loadIndex();
    const file = ix && ix.files.get(norm(path));
    if (!file) return null;
    if (!answers.has(file)) answers.set(file, fetch(BASE + file).then(r => r.ok ? r.json() : null).catch(() => null));
    const data = await answers.get(file);
    if (data == null) { answers.delete(file); return null; }
    note(ix.at);
    return { at: ix.at, data };
  }

  // "3 hours ago (Sat 27 Dec, 2:05 pm)" for the note.
  function when(at) {
    const mins = Math.max(0, Math.round((Date.now() / 1000 - at) / 60));
    const ago = mins < 2 ? "a minute ago" : mins < 60 ? `${mins} minutes ago`
      : mins < 48 * 60 ? `${Math.round(mins / 60)} hour${Math.round(mins / 60) === 1 ? "" : "s"} ago` : `${Math.round(mins / 1440)} days ago`;
    const date = new Date(at * 1000).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    return `${ago} (${date})`;
  }

  // The note at the top of the page, added once. Styled inline with the shared tokens (shared/ace.css), so no page
  // needs extra CSS for it.
  let shown = false;
  function note(at) {
    if (shown) return;
    shown = true;
    window.dispatchEvent(new CustomEvent("ace-copy", { detail: { at } }));
    if (window.AceCopy.quiet || document.getElementById("ace-copy-note")) return;   // the page shows its own note
    const el = document.createElement("p");
    el.id = "ace-copy-note";
    el.setAttribute("role", "status");
    el.style.cssText = "margin:0 0 16px;padding:10px 14px;border-radius:10px;font-size:14px;line-height:1.4;" +
      "background:rgba(232,194,90,.12);border:1px solid rgba(232,194,90,.45);color:var(--text,#eee)";
    el.textContent = `The clan PC is off, so this is the saved daily copy from ${when(at)}. ` +
      "Everything comes back live when it's on; some details (single games, searches) need it on.";
    // Top of <main> where the page has one. Pages without one (home, combos) have a fixed header over a full-width
    // hero, so there it's a small card in the bottom corner instead, with a button to put it away.
    const place = () => {
      const main = document.querySelector("main");
      if (main) return main.prepend(el);
      el.style.cssText += ";position:fixed;left:16px;bottom:16px;z-index:50;max-width:min(460px,calc(100vw - 32px));" +
        "margin:0;padding-right:40px;background:#2a2516;box-shadow:0 8px 24px rgba(0,0,0,.45)";
      const x = document.createElement("button");
      x.type = "button";
      x.textContent = "\u00d7";
      x.setAttribute("aria-label", "Hide this note");
      x.style.cssText = "position:absolute;top:6px;right:8px;border:0;background:none;color:inherit;font-size:20px;line-height:1;cursor:pointer;opacity:.7";
      x.addEventListener("click", () => el.remove());
      el.append(x);
      document.body.append(el);
    };
    if (document.body) place(); else document.addEventListener("DOMContentLoaded", place, { once: true });
  }

  // fetch() with the copy as a fallback for GETs to the RIOT API (see the top of this file).
  async function copyFetch(url, options) {
    const u = String(url instanceof Request ? url.url : url);
    const method = String((options && options.method) || (url instanceof Request ? url.method : "GET")).toUpperCase();
    const m = u.match(RIOT_HOSTS);
    if (!m || method !== "GET") return fetch(url, options);
    let res = null, err = null;
    try { res = await fetch(url, options); } catch (e) { err = e; }
    if (res && res.status < 500) return res;                       // the PC answered (even a 404 is a real answer)
    const path = u.slice(m[0].length - (m[2] === "/" ? 1 : 0)) || "/";
    const hit = await lookup(path);
    if (hit) return new Response(JSON.stringify(hit.data), { status: 200, headers: { "content-type": "application/json", "x-ace-copy": String(hit.at) } });
    if (res) return res;
    throw err;
  }

  // When the copy was made (unix seconds), or 0 when there's no copy to read right now.
  const available = () => loadIndex().then(ix => ix ? ix.at : 0);

  window.AceCopy = { fetch: copyFetch, lookup, available, when, base: BASE, quiet: false };
})();

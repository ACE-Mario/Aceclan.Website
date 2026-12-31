// Shared header for every aceclan.lol page, plus the game switches.
//
// Use it on a page:  <header id="ace-nav" data-page="stats"></header>  ...  <script src="/nav.js" defer></script>
//   data-page = the page's folder (stats, combos, played-with, deadlock, valorant, ...), or "home".
//
// The games and their on/off switches live in /games.json (edit "on" there; no code change needed).
// The header: logo, a Games menu (every game that's on, with its pages), the current game, Players / Ladder / Apply.
// A game with more than one page ("pages" in games.json) gets a row of tabs under the header on its pages.
// A game that's switched off:
//   - disappears from the Games menu,
//   - gets the class "off-<id>" on <html>, which hides anything marked data-g="<id>" (and that game's
//     badges/rank lines on the home page player cards),
//   - its own pages show a short "switched off" note instead of their content.
// Pages can read the list with window.AceGames.ready.then(list => ...) or listen for the "ace-games" event.
(() => {
  // Used until games.json has loaded once (after that the last copy is remembered, so nothing flickers).
  const DEFAULT = [
    { id: "league", name: "League", full: "League of Legends", on: true, color: "#c89b3c", path: "stats/",
      pages: [{ name: "Stats", path: "stats/" }, { name: "Duos", path: "combos/" }, { name: "Played with", path: "played-with/" }, { name: "The web", path: "web/" }] },
    { id: "valorant", name: "Valorant", on: true, color: "#ff4655", path: "valorant/" },
    { id: "deadlock", name: "Deadlock", on: true, color: "#d4a24c", path: "deadlock/" },
  ];
  const KEY = "ace-games";
  const ID_OK = /^[a-z0-9-]+$/;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // A games.json path -> a link on this site. Outside links (http...) become "#" on purpose: games.json is edited
  // from Jerry, and the header should never send people off-site by mistake.
  const href = p => !p ? "/" : /^https?:/.test(p) ? "#" : p.startsWith("#") ? "/" + p : "/" + p.replace(/^\/+/, "");
  // "stats/#x" -> "stats": the folder a path points at, compared with data-page to find the current game.
  const folder = p => (p || "").replace(/^\/+/, "").split(/[/#?]/)[0];

  // Checks a games list (from games.json or localStorage) and fills in defaults, so a typo there can't break the
  // header: bad ids, missing names and odd colours are dropped or replaced. Returns null when nothing usable is left.
  function clean(list) {
    if (!Array.isArray(list)) return null;
    const out = list.filter(g => g && ID_OK.test(g.id || "") && g.name).map(g => ({
      id: g.id, name: String(g.name), full: g.full ? String(g.full) : "", on: g.on !== false,
      color: /^#[0-9a-f]{3,8}$/i.test(g.color || "") ? g.color : "#a78bfa",
      path: typeof g.path === "string" ? g.path : "",
      pages: Array.isArray(g.pages) ? g.pages.filter(x => x && x.name && typeof x.path === "string") : [],
    }));
    return out.length ? out : null;
  }
  // Start from the copy saved last visit (if any), so the header draws right away without waiting for games.json.
  let cached = null;
  try { cached = clean(JSON.parse(localStorage.getItem(KEY))); } catch {}
  let games = cached || clean(DEFAULT);

  const host = document.getElementById("ace-nav");
  const page = host?.dataset.page || "home";
  const isHome = page === "home";
  // The game a page belongs to: by id, by its main path, or by one of its tab pages.
  const gameOf = pg => games.find(g => g.id === pg || folder(g.path) === pg || g.pages.some(x => folder(x.path) === pg));

  // ---- styles (one copy for every page). Matches the games site bar; tokens come from shared/ace.css when a page has it. ----
  const css = document.createElement("style");
  css.id = "ace-nav-css";
  css.textContent = `
  #ace-nav { --an-text: var(--text, #eceaf3); --an-muted: var(--muted, #8f8da0); --an-line: var(--line, rgba(255, 255, 255, 0.08));
    --an-font: var(--display, 'Rajdhani', 'Segoe UI', Arial, sans-serif);
    position: sticky; top: 0; z-index: 50; background: rgba(11, 11, 16, 0.82); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--an-line); font-family: var(--an-font); line-height: 1.2; }
  #ace-nav.an-home { position: fixed; left: 0; right: 0; background: transparent; border-color: transparent; backdrop-filter: none;
    -webkit-backdrop-filter: none; transition: background 0.25s, border-color 0.25s; }
  #ace-nav.an-home.an-solid, #ace-nav.an-home.an-open { background: rgba(11, 11, 16, 0.92); border-color: var(--an-line); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
  #ace-nav a, #ace-nav button { text-decoration: none; font: inherit; }
  #ace-nav .an-bar { display: flex; align-items: center; gap: 6px; min-height: 60px; max-width: 1200px; margin: 0 auto; padding: 0 20px; position: relative; }
  #ace-nav .an-logo { font-weight: 700; font-size: 1.45rem; letter-spacing: 3px; color: var(--an-text); margin-right: 14px; }
  #ace-nav .an-logo span { color: var(--red, #ff4f5e); }
  #ace-nav .an-link { display: inline-flex; align-items: center; gap: 7px; font-weight: 700; font-size: 0.92rem; letter-spacing: 1.5px; text-transform: uppercase;
    color: var(--an-muted); padding: 9px 12px; border-radius: 8px; background: none; border: 0; cursor: pointer; white-space: nowrap; transition: color 0.15s, background 0.15s; }
  #ace-nav .an-link:hover, #ace-nav .an-link[aria-expanded="true"] { color: var(--an-text); background: rgba(255, 255, 255, 0.04); }
  #ace-nav .an-link.on { color: var(--an-text); }
  #ace-nav .an-caret { width: 8px; height: 8px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: translateY(-2px) rotate(45deg); transition: transform 0.15s; }
  #ace-nav [aria-expanded="true"] .an-caret { transform: translateY(1px) rotate(225deg); }
  #ace-nav .an-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c); flex: none; }
  #ace-nav .an-cur { color: var(--an-text); }
  #ace-nav .an-gap { flex: 1; }
  #ace-nav .an-ladder { display: none; }
  html.has-ladder #ace-nav .an-ladder { display: inline-flex; }
  #ace-nav .an-apply { color: var(--an-text); border: 1px solid var(--an-line); margin-left: 4px; }
  #ace-nav .an-menu { position: absolute; top: calc(100% + 1px); left: 20px; width: min(640px, calc(100vw - 40px)); padding: 10px;
    display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 6px; background: rgba(17, 17, 24, 0.98);
    border: 1px solid var(--an-line); border-radius: 12px; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45); }
  #ace-nav .an-menu[hidden] { display: none; }
  #ace-nav .an-tile { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 9px; border: 1px solid transparent; }
  #ace-nav .an-tile:hover, #ace-nav .an-tile.on { background: rgba(255, 255, 255, 0.04); border-color: var(--an-line); }
  #ace-nav .an-tile > a { display: flex; flex-wrap: wrap; align-items: center; column-gap: 9px; color: var(--an-text); font-weight: 700; font-size: 1.02rem; letter-spacing: 1px; text-transform: uppercase; }
  #ace-nav .an-tile > a small { font-family: var(--body, 'Segoe UI', Arial, sans-serif); font-weight: 400; font-size: 0.75rem; letter-spacing: 0; text-transform: none; color: var(--an-muted); flex-basis: 100%; padding-left: 17px; }
  #ace-nav .an-tile .an-pages { display: flex; flex-wrap: wrap; gap: 0 12px; padding-left: 17px; margin-top: 4px; }
  #ace-nav .an-tile .an-pages a { color: var(--an-muted); font-size: 0.82rem; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; }
  #ace-nav .an-tile a:hover { color: var(--an-text); }
  #ace-nav .an-sub { display: flex; justify-content: center; gap: 2px 6px; flex-wrap: wrap; padding: 0 16px 8px; }
  #ace-nav .an-sub a { color: var(--an-muted); font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; font-size: 0.8rem; padding: 4px 10px; border-radius: 8px; }
  #ace-nav .an-sub a:hover { color: var(--an-text); background: rgba(255, 255, 255, 0.04); }
  #ace-nav .an-sub a.on { color: var(--an-text); box-shadow: inset 0 -2px 0 var(--c); border-radius: 8px 8px 0 0; }
  @media (max-width: 700px) {
    #ace-nav .an-bar { padding: 0 10px; gap: 0; min-height: 54px; }
    #ace-nav .an-logo { margin-right: 6px; font-size: 1.3rem; }
    #ace-nav .an-link { padding: 8px 8px; font-size: 0.82rem; letter-spacing: 1px; }
    #ace-nav .an-players { display: none; }
    #ace-nav .an-cur { min-width: 0; }
    #ace-nav .an-cur .an-name { overflow: hidden; text-overflow: ellipsis; }
    #ace-nav .an-menu { left: 8px; width: calc(100vw - 16px); grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  }
  @media (max-width: 360px) { #ace-nav .an-ladder { display: none !important; } }
  html.off-league.off-valorant #ladder, html.off-league.off-valorant #ace-nav .an-ladder { display: none !important; }
  .an-off-note { max-width: 640px; margin: 80px auto; padding: 0 20px; text-align: center; color: var(--muted, #8f8da0); }
  .an-off-note h1 { font-family: var(--display, 'Rajdhani', 'Segoe UI', Arial, sans-serif); color: var(--text, #eceaf3); letter-spacing: 3px; margin-bottom: 10px; }
  .an-off-note a { color: var(--accent, #a78bfa); }`;
  document.head.appendChild(css);
  const hide = document.createElement("style");   // rebuilt from the switches
  hide.id = "ace-games-off";
  document.head.appendChild(hide);

  // ---- drawing ----
  // Rebuilds everything that depends on the switches: the off-<id> classes and hiding rules, game name lists,
  // the header itself, and the "switched off" note. Safe to call again whenever the list changes.
  function render() {
    const on = games.filter(g => g.on);
    const root = document.documentElement;
    // Switch classes + hiding rules for every game that's off.
    for (const c of [...root.classList]) if (c.startsWith("off-")) root.classList.remove(c);
    const off = games.filter(g => !g.on).map(g => g.id);
    off.forEach(id => root.classList.add("off-" + id));
    hide.textContent = off.map(id => `html.off-${id} [data-g~="${id}"], html.off-${id} #filters [data-game="${id}"], html.off-${id} .player-card .badge.${id}`).join(",\n")
      + (off.length ? " { display: none !important; }\n" : "")
      // Per-game bits on the home page's player cards.
      + (off.includes("league") ? "html.off-league .player-card .lol-rank, html.off-league .player-card .mastery:not(.dl-heroes) { display: none !important; }\n" : "")
      + (off.includes("valorant") ? "html.off-valorant .player-card .val-rank, html.off-valorant .player-card .rank:has(.agent), html.off-valorant .player-card .val-link { display: none !important; }\n" : "")
      + (off.includes("deadlock") ? "html.off-deadlock .player-card .dl-rank, html.off-deadlock .player-card .dl-heroes, html.off-deadlock .player-card .dl-link { display: none !important; }\n" : "");

    // Lists of game names on a page, e.g. the home hero line.
    document.querySelectorAll("[data-ace-games-list]").forEach(el => {
      el.innerHTML = on.map(g => `<span style="color:${g.color};white-space:nowrap">${esc(on.length > 3 ? g.name : g.full || g.name)}</span>`).join(" · ");   // short names once there are lots
    });

    const cur = gameOf(page);
    if (host) {
      host.classList.toggle("an-home", isHome);
      const link = (g, p) => isHome && p.startsWith("#") ? p : href(p);
      const gameHref = g => link(g, g.path || (g.pages[0] || {}).path || "");
      const tiles = on.map(g => `<div class="an-tile${cur === g ? " on" : ""}" style="--c:${g.color}">
          <a href="${esc(gameHref(g))}"><span class="an-dot"></span>${esc(g.name)}${g.full && g.full !== g.name ? ` <small>${esc(g.full)}</small>` : ""}</a>
          ${g.pages.length > 1 ? `<div class="an-pages">${g.pages.map(x => `<a href="${esc(link(g, x.path))}">${esc(x.name)}</a>`).join("")}</div>` : ""}
        </div>`).join("");
      const sub = cur && cur.on && cur.pages.length > 1
        ? `<nav class="an-sub" style="--c:${cur.color}" aria-label="${esc(cur.name)} pages">${cur.pages.map(x =>
            `<a href="${esc(href(x.path))}"${folder(x.path) === page ? ' class="on" aria-current="page"' : ""}>${esc(x.name)}</a>`).join("")}</nav>`
        : "";
      const open = host.classList.contains("an-open");
      host.innerHTML = `<div class="an-bar">
          <a class="an-logo" href="/" aria-label="ACE Clan home">ACE<span>.</span></a>
          ${on.length ? `<button type="button" class="an-link an-games" aria-expanded="${open}" aria-controls="an-menu">Games <span class="an-caret"></span></button>` : ""}
          ${cur && cur.on ? `<a class="an-link an-cur" style="--c:${cur.color}" href="${esc(gameHref(cur))}" title="${esc(cur.full || cur.name)}"><span class="an-dot"></span><span class="an-name">${esc(cur.name)}</span></a>` : ""}
          <span class="an-gap"></span>
          <a class="an-link an-players" href="${isHome ? "#players" : "/#players"}">Players</a>
          ${isHome ? `<a class="an-link an-ladder" href="#ladder">Ladder</a>` : ""}
          <a class="an-link an-apply" href="${isHome ? "#contact" : "/#contact"}">Apply</a>
          <div class="an-menu" id="an-menu" role="menu" ${open ? "" : "hidden"}>${tiles}</div>
        </div>${sub}`;
    }

    // This page belongs to a game that's switched off: say so instead of showing it.
    const note = document.getElementById("an-off-note");
    if (!isHome && cur && !cur.on) {
      document.querySelectorAll("body > main").forEach(m => { m.hidden = true; });
      if (!note) {
        const n = document.createElement("div");
        n.id = "an-off-note";
        n.className = "an-off-note";
        n.innerHTML = `<h1>${esc((cur.full || cur.name).toUpperCase())}</h1><p>This page is switched off right now.</p><p><a href="/">Back to the clan</a></p>`;
        (host || document.body.firstChild).after(n);
      }
    } else if (note) {
      note.remove();
      document.querySelectorAll("body > main").forEach(m => { m.hidden = false; });
    }

    window.dispatchEvent(new CustomEvent("ace-games", { detail: games }));
  }

  // ---- public API for pages: AceGames.list, AceGames.on("valorant"), AceGames.ready (resolves after games.json) ----
  let resolveReady;
  window.AceGames = {
    get list() { return games; },
    on: id => !!games.find(g => g.id === id && g.on),
    ready: new Promise(r => { resolveReady = r; }),
  };

  render();
  // ---- Games menu: open/close on the button, close on a link, a click outside, or Escape ----
  if (host) {
    const setOpen = v => {
      host.classList.toggle("an-open", v);
      const m = host.querySelector(".an-menu"), b = host.querySelector(".an-games");
      if (m) m.hidden = !v;
      if (b) b.setAttribute("aria-expanded", v);
    };
    host.addEventListener("click", e => {
      if (e.target.closest(".an-games")) setOpen(!host.classList.contains("an-open"));
      else if (e.target.closest(".an-menu a")) setOpen(false);
    });
    document.addEventListener("click", e => { if (!host.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && host.classList.contains("an-open")) { setOpen(false); host.querySelector(".an-games")?.focus(); } });
  }
  // On the home page the bar starts see-through over the hero and turns solid once you scroll.
  if (isHome && host) {
    const solid = () => host.classList.toggle("an-solid", scrollY > 30);
    addEventListener("scroll", solid, { passive: true });
    solid();
  }

  // ---- load the real switches; re-draw only if they differ from what's on screen, then remember them ----
  fetch("/games.json", { cache: "no-cache" })
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      const list = clean(j && j.games);
      if (!list) return;
      const changed = JSON.stringify(list) !== JSON.stringify(games);
      games = list;
      try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {}
      if (changed) render();
    })
    .catch(() => {})
    .finally(() => resolveReady(games));

  // "Who's on the site right now" for the host's admin page (aceclan.lol/admin): see shared/presence.js.
  const ping = document.createElement("script");
  ping.src = "/shared/presence.js";
  ping.defer = true;
  document.head.appendChild(ping);
})();

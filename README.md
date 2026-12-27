# Aceclan.Website

The main ACE Clan site at **aceclan.lol**. Static GitHub Pages, no build step: each page is one
self-contained `index.html` (its CSS and JS inside it).

| Folder | URL | What it is |
| --- | --- | --- |
| `index.html` | aceclan.lol | Home: player cards (the `players` list near the top of the first script), live game panel, ladder (League solo/duo + Valorant), recent clan games, clan totals and games per week, player profiles and game scoreboards (`#player/…`, `#match/…`), tier list and apply forms. Links only to its own pages, never to the games or Hypixel sites |
| `stats/` | /stats | Clan records and per-player stats, #yearinlol, game replays (`#replay/<match>`), every game with filters (`#<member>/games`), champion pages (`#<member>/champ/<champion key>`), two players side by side (`#compare/<member>/<member>`) |
| `combos/` | /combos | Duos & squads win rates |
| `played-with/` | /played-with | Anyone's games with or against ACE |
| `web/` | /web | The ACE web: 3D map of everyone ACE has played with (orbits, crews, strongest links, a Grow replay), from the RIOT API's `/v1/played-with/web`. `web/sample.json` is made-up data shown only when someone picks it while live stats are offline (or with `?sample`) |
| `deadlock/` | /deadlock | Deadlock stats (ranks, heroes, games with other ACE members, recent matches), from the RIOT API's `/v1/deadlock` (it reads deadlock-api.com). Who's on it: `data\deadlock.json` in the RIOT API on the clan PC |
| `valorant/` | /valorant | Valorant stats (rank + RR history, seasons, agents, maps, best pairs, every saved match), from the RIOT API's `/v1/valorant` (it reads the HenrikDev API in the background and saves matches in riot.db). Needs a HenrikDev key in `data\henrik_key.txt` on the clan PC; without one it shows overlay ranks only. Who's on it: everyone in the home page `players` list with "valorant" in games |
| `chess/` | /chess | Chess.com stats (ratings, rating history chart, openings, how games end, ACE head-to-head, recent games, look up any username). The browser calls Chess.com's public API directly (no key, no PC part). Who's on it: players with a `chesscom` username in Jerry's Players tab, read from the RIOT API's `/v1/players`; falls back to `chess/players.json` when the PC is off. Game months are cached in localStorage |
| `clash-of-clans/` | /clash-of-clans | Clash of Clans stats (clan card, live war, members, every war attack, Clan War League standings, raid weekends, player villages and trophy history), from the RIOT API's `/v1/coc` (coc.py reads Supercell's official API and saves wars/raids in `data\coc.db`). Who's on it: `clashofclans` tags in Jerry's Players tab; key in `data\coc_key.txt` on the clan PC |
| `clash-royale/` | /clash-royale | Clash Royale stats (trophies and trophy graph, current deck, best decks, cards, modes, clan war, 2v2s with and battles against other ACE members, collection, saved battles), from the RIOT API's `/v1/clashroyale` (it reads Supercell's official API and saves battles every 15 minutes, since Supercell only shows the last 25). `clashroyale/` redirects here |
| `download/` | /download | Unlisted downloads page (noindex): ACE Overlay exe + `overlay.json`, ACE Remote apk + `remote-app.json`, and the Hypixel mod (read from hypixel.aceclan.lol/mod/latest.json) |
| `downloads/` | /downloads | Redirect to /download (common typo) |
| `nav.js` + `games.json` | every page | The shared header (logo, Games menu, Players / Ladder / Apply) and the **game switches**. To hide or show a game, use Jerry's Site pages tab (or set its `"on"` in `games.json`): it leaves the Games menu, the home page (anything marked `data-g="<id>"`, its badges/rank lines on player cards) and its own pages say "switched off". New game page: add it to `games.json` and put `<header id="ace-nav" data-page="<folder>"></header>` + `<script src="/nav.js" defer></script>` in the page |
| `shared/ace.css`, `shared/fonts/` | not a page | Shared look, same "matte game night" tokens and fonts as games.aceclan.lol and hypixel.aceclan.lol (Manrope body, Rajdhani headings, `--bg`, `--surface-1/2/3`, `--text`, `--muted`, `--accent` ...). Every page loads it before its own `<style>`; use the tokens instead of hex colours. No gloss gradients or neon glows |
| `relay/worker.js` | not served | Cloudflare Worker (ace-relay) that forwards tier lists and applications to Discord, keeps the visit count, and keeps an hourly copy of the main stats (cron `0 * * * *`, from riot.aceclan.lol/v1/snapshot) that /stats shows when the clan PC is off. Changes here need redeploying in Cloudflare |

Live data comes from the RIOT API on the clan PC (`riot.aceclan.lol`, or `localhost:5080` when the page is
opened on localhost). When it's offline the pages read the daily copy the PC uploads to the `stats-data` branch
(`shared/copy.js`, uploaded by `G:\AceClan\tools\stats_copy.py` on the PC) and say how old it is; anything not in
the copy says it needs the PC, and the home page keeps the typed-in ranks.

New overlay version: the overlay's `publish.py` copies the exe and `overlay.json` into `download/`.

## Run locally

```bash
python -m http.server 8765
```
Then open http://127.0.0.1:8765 (that origin is allowed by the relay, so the forms work locally too).

### Browser check

`tests/site_browsers.js` opens every page (and the main `#...` routes) in Chromium at desktop and phone size, with
made-up data for the RIOT API, the relay and every other outside site (nothing real is called, forms never post to
Discord). It reports page errors, broken text (`undefined`, `NaN`...), sideways scrolling and missing content, and
saves screenshots in `/tmp/ace-site`.

```bash
python -m http.server 8791          # from the repo root, leave it running
NODE_PATH=$(npm root -g) node tests/site_browsers.js            # PC "on"
NODE_PATH=$(npm root -g) node tests/site_browsers.js --offline  # PC off (stats use the relay copy)
NODE_PATH=$(npm root -g) node tests/site_browsers.js --copy     # PC and relay off, daily GitHub copy there
NODE_PATH=$(npm root -g) node tests/site_browsers.js stats chess --only-phone   # just some pages
```

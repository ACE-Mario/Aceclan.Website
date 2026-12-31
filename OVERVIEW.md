# aceclan.lol: overview

Read this first. It says what every page and file does and where its data comes from, so you can answer "what
does X do" or find the code to change without reading every page. `README.md` has run-locally steps.

**Keep it current:** any PR that adds, moves or removes a page or file, or changes which API a page uses, updates
this file in the same PR.

## What the site is

The main ACE Clan site: League (and some Valorant) profiles and stats for the clan. Static GitHub Pages, no build
step. Each page is ONE self-contained `index.html` with its CSS and JS inside it (the home and stats pages are big:
~130-155 KB each, so search them with grep rather than reading them whole). The PC's auto deploy pulls `main`, and
GitHub Pages serves it, so merges go live by themselves.

Data comes from the **RIOT API** on the clan PC (`riot.aceclan.lol`, or `http://localhost:5080` when the page is
opened on localhost; the `RIOT` constant in each page). That program (Flask `server.py`, `clan_api` = `/v1`,
`clan_stats.py`, `stats_more.py`, `stats_games.py`) lives on the PC in `G:\AceClan\riot.aceclan.lol`, local git only,
not in this repo. When it's offline, pages read the **daily saved copy** instead (see `shared/copy.js` below) and say
how old it is; what isn't in the copy says it needs the PC (the home page keeps its typed-in ranks).

## Pages

| Path | URL | What it is | Data it reads |
| --- | --- | --- | --- |
| `index.html` | aceclan.lol | Home and public landing page: hero + live game banner, player cards (`const players = [` list, ~line 1224), Ladder (League solo/duo + Valorant), Recent games feed, By the numbers totals, player profiles (`#player/<id>`), game scoreboards (`#match/<id>`), tier list maker, Apply form, visitor counter | `/players`, `/player/<id>`, `/live`, `/v1/stats`, `/v1/deadlock`; forms + visit count via the relay |
| `stats/` | /stats | Clan stats: records, leaderboards, tabs (`TABS` ~line 286: Overview, Games, What wins games, Champions, Builds & runes, Laning & leads, Jungle & support, Fighting, Objectives & vision, Teamwork & comms, Form & habits, Ranked/challenges/mastery (opens with "Where they'll finish the season": per-queue projection card + chart, `projectionBox`), Highlights, #yearinlol), replays (`#replay/<match>`), games list (`#<member>/games`), champion pages (`#<member>/champ/<key>`), compare (`#compare/<a>/<b>`), Riot Challenges board (`#challenges`), season finish predictions, Arena view | `/v1/members`, `/v1/members/<id>/stats`, `/v1/members/<id>/projection` (PC file `season_projection.py`, season end in its `data\season.json`), `/v1/stats`, `/v1/matches/...`, `/v1/compare/...`; when the PC is off, the relay's hourly copy (`/snapshot/<group>`), then the daily GitHub copy, with an "as of" note |
| `combos/` | /combos | Duos & squads win rates | `/combos` |
| `played-with/` | /played-with | Any player's games with or against ACE | `/v1/played-with`, `/v1/played-with/regulars` |
| `web/` | /web | The ACE web: 3D canvas map of everyone ACE played with (orbits, crews, strongest links, Grow replay; the `ALTS` list draws a member's alt accounts as that member, e.g. studyladder = Dan); `web/sample.json` = made-up data, only via `?sample` or the offline button | `/v1/played-with/web` (route in played_with.py) |
| `clash-of-clans/` | /clash-of-clans | Clash of Clans clan card, live war, members board, wars (`#war/<id>`), CWL standings, raid weekends, whole clan, player villages (`#player/<id>`). Tags from the API's `data\players.json`, key in `data\coc_key.txt`; history saved in `data\coc.db` by coc.py | `/v1/coc`, `/v1/coc/<id>`, `/v1/coc/war/<id>` |
| `deadlock/` | /deadlock | Deadlock ranks, heroes, games together, recent matches, Builds you win with (per hero), match pages (`#match/<id>`: souls graph, scoreboards, item timeline, ability order). Steam ids in the API's `data\deadlock.json` | `/v1/deadlock`, `/v1/deadlock/<member>`, `/v1/deadlock/match/<id>` + `/v1/deadlock/builds/<member>` (deadlock_match.py on the PC; builds come from each member's own saved matches) |
| `valorant/` | /valorant | Valorant ranks + RR history, seasons, agents, maps, best pairs, best rounds (aces, 4ks, clutches), round habits per player (pistols, buys, attack/defence, first blood, post-plant/retakes, clutches, plant sites, weapons), every saved match; match pages (`#match/<id>/<round>`, in `valorant/match.js`, the one page script kept outside index.html: round strip, economy chart, minimap round replay from the positions Riot logs at each kill/plant/defuse, kill feed, scoreboard with KAST/FK/FD/multi-kills/clutches). HenrikDev API via the PC; needs `data\henrik_key.txt`. Falls back to `/v1/members` overlay ranks until `/v1/valorant` exists | `/v1/valorant`, `/v1/valorant/<id>`, `/v1/valorant/match/<id>`, `/v1/valorant/rounds[/<id>]` (PC file `valorant_match.py`: full matches read once, saved small in `data\valorant_matches\`, older ones read in the background), `/v1/members`; minimaps + their transforms from valorant-api.com |
| `clash-royale/` | /clash-royale | Clash Royale: squad board, modes, clan cards; player pages (`#player/<id>`: trophy graph, current/best decks, card win rates, river race, 2v2s with / battles vs ACE, collection, saved battles). `clashroyale/` redirects here. Battles saved on the PC every 15 min (Supercell only shows the last 25) | `/v1/clashroyale`, `/v1/clashroyale/<id>` (PC `clashroyale.py`, key in `data\clashroyale_key.txt`, tags from Jerry's Players tab) |
| `chess/` | /chess | Chess.com stats: squad board per time control, rating history chart (12 months / all time), ACE head-to-head, player pages (`#player/<slug>`: openings, how games end, vs ACE, recent games), look up any username (`#u/<name>`). Browser calls api.chess.com directly (no key, no PC part); game months cached in localStorage | players with `chesscom` from `/v1/players`, fallback `chess/players.json`; api.chess.com |
| `nav.js` + `games.json` | every page | Shared header: logo, Games menu (every game that's on, with its pages), current game, Players / Ladder / Apply; a game with several `pages` gets a tab row on them. `games.json` = the person's game on/off switches (`"on"`): an off game leaves the menu, `html.off-<id>` hides `[data-g~="<id>"]` + its card badges/ranks on home, and its pages show "switched off". The person flips them in Jerry's **Site pages** tab (G:\Discord\site_pages_panel.py edits games.json in G:\AceClan\aceclan.lol, commits and pushes; keep one game per line with an `"on"` key so its line edit works). New page: add it to `games.json` (or a game's `pages`), put `<header id="ace-nav" data-page="<folder>"></header>` where a nav would go and `<script src="/nav.js" defer></script>` before `</body>`; no per-page nav markup/CSS | `/games.json` (last copy kept in localStorage `ace-games`) |
| `admin/` | /admin | The ACE host's page for everything (unlisted, `noindex`, no public header): **Overview** (a card per property: the three sites, games server, RIOT/Clan API, Jerry, Hypixel tracker, Satisfactory map, Critical Mass, relay, overlay, mod, auto deploy, backups/disks, with an alert strip), **People on now** (every open tab on every site: page, name if picked on the games site, phone/computer, country, time on site/page, where from; 24 h graph per site; games rooms + "message everyone"), **PC & programs** (ACE Status programs with Start/Restart/Stop, its website checks, auto deploy, preflight, maintenance, data jobs, repo folders), **Code & releases** (GitHub commits, test runs, open PRs; mod + overlay versions; game switches), **To do** (G:\AceClan\TODO.txt), **Links**. Sign-in: games.aceclan.lol/signin/?admin=site (same Discord check + `ADMIN_DISCORD_IDS` as the games admin page), token back in the `#t=` fragment, kept in sessionStorage. Without sign-in it shows only the sign-in card and fetches nothing; a 403 from an old games server says "older version" with Try again | `play.aceclan.lol/api/admin/suite` + `/pc` + `/action` (games repo `server/suite.py`); api.github.com; hypixel `mod/latest.json`; `download/overlay.json`; `games.json`; relay `/visits`; `/v1` |
| `shared/presence.js` | every page (loaded by `nav.js`; `download/` has its own tag) | "Who's on" ping for `admin/`: every 30 s + on #route change, `sendBeacon` to `play.aceclan.lol/api/presence` (tab id, browser id, path, title, phone, away, referrer host). Same file in all three repos: change one, change all three. Skips localhost, Discord and `/admin` | |
| `download/` | /download | Unlisted downloads (keep `noindex`): ACE Overlay exe + `overlay.json`, ACE Remote apk + `remote-app.json` (deprecated app), Hypixel mod (reads hypixel.aceclan.lol/mod/latest.json) | static files |
| `downloads/` | /downloads | Redirect to /download | |
| `garfield/` | /garfield | Hidden comic gallery (keep `noindex`): ONLY reachable by its link. Nothing on the site links to it (not in nav.js, games.json, 404.html or any page) and it links nowhere (no shared header, no `<a>`, no og: tags, no shared CSS); tests check both. Shows every strip Jerry's `/garfield` command made, newest first, with a Best of tab (the ones starred on Jerry's Comics tab) and a click-to-enlarge view; refreshes every minute. Comics are saved on the PC in `G:\Discord\data\comics` (comic_maker.py), not in this repo | Jerry: `jerry.aceclan.lol/garfield/api/comics`, `/garfield/img/<id>.png` (`localhost:5000` on localhost) |
| `relay/worker.js` | not served | Cloudflare Worker "ace-relay": forwards tier lists + applications to Discord webhooks (Worker secrets), visit count + rate limits in KV `STATS`, hourly stats copy (cron `0 * * * *` reads riot `/v1/snapshot`, PC file `clan_snapshot.py`; served at `/snapshot/<group>`). Changes need pasting into Cloudflare by the person | |
| `shared/copy.js` + branch `stats-data` | every stats page | `AceCopy.fetch(url)`: drop-in fetch() for RIOT API GETs; when the PC gives no answer or a 5xx, answers from the daily copy on the `stats-data` branch (read from raw.githubusercontent.com: `index.json` = `{at, paths: {api path: "d/<hash>.json"}}`) and puts a "saved daily copy from ..." note at the top of `<main>` (bottom-corner card on home/combos). `AceCopy.lookup(path)`, `AceCopy.quiet` (stats draws its own "as of" bar: relay's hourly copy first, then this). The PC uploads it: `G:\AceClan\tools\stats_copy.py` (Task Scheduler "ACE stats copy", hourly start, uploads when the last good one is 24 h old; one force-pushed commit, so the branch never grows; secret keys dropped and PC keys searched for before pushing). Copy has: home cards + member profiles, the relay's /stats groups + /v1/challenges, combos, played-with regulars, web, Valorant/Deadlock/CoC/CR boards + player pages, chess squad. Not: single matches/wars, searches, live games | |
| `shared/ace.css`, `shared/fonts/` | every page | Shared "matte game night" tokens and fonts (same as the games and Hypixel sites); load before a page's own style | |
| `404.html` | any missing address | GitHub Pages' not-found page: sends hand-typed links on (`/Stats` -> `/stats/`, `/player/<id>` -> `/#player/<id>`, `/clashofclans` -> `/clash-of-clans/`; list in its script) and otherwise offers Home / Stats / Players | |
| `favicon.ico`, `apple-touch-icon.png`, `shared/ace-512.png` | every page | Site icon (browsers ask for `/favicon.ico` by themselves) and the link-preview picture in each page's `og:` tags (Discord embeds). New page: copy the `og:` block from a sibling | |
| `CNAME` | | GitHub Pages custom domain | |
| `tests/site_browsers.js` + `site_mocks.js` | not served | Browser check of every page and main hash route at desktop + phone size with made-up mocks for the RIOT API, relay, chess.com etc. (no real requests, forms never reach Discord); `--offline` = PC off, `--copy` = PC + relay off but the daily GitHub copy there. Run `python -m http.server 8791` from the repo root, then `NODE_PATH=$(npm root -g) node tests/site_browsers.js`; screenshots in /tmp/ace-site. Add a check there for a new page | |

## How other things land here

- **ACE Overlay** (League tray app, source on the PC in `G:\AceClan\overlay`, local git only): its `publish.py`
  copies `ACE-Overlay.exe` + `overlay.json` into `download/`; the overlay's update check reads `overlay.json`.
  Ask before pushing this repo after an overlay build.
- **Hypixel mod**: the jar lives on hypixel.aceclan.lol; this site's download page only reads its `latest.json`.
- Player list changes: edit `players` in `index.html` (the PC also has `G:\AceClan\tools\site_editor.py` for it).

## Tests (`tools/test/`)

`python tools/test/run.py` runs everything (~2 min; `quick` = no browser, `--list`). GitHub runs it on every PR and push
to main (`.github/workflows/tests.yml`, no secrets). Nothing real is ever called or posted:
- `worker.test.mjs`: `relay/worker.js` in Node with a fake KV + fetch (forms, validation, rate limits, visits, hourly copy).
- `pages.test.cjs`: every page in Chromium with the RIOT API offline and answering empty, phone + desktop, no page errors;
  redirects + `404.html`; a game switched off in `games.json`; the home page rules below. Stand-ins in its `world()`.
- `site_wiring.py`: `games.json` paths, shared header + `og:image` on each page, `404.html` PAGES, this file, and
  `download/overlay.json` size/sha256 vs the exe. `site_check.py` (same file in all three repos): local links, JSON,
  JS (+ inline `<script>`) and Python syntax. New page = it's tested automatically; add it to `PAGES` in pages.test.cjs.
- `package.json` = Playwright for CI only (the site has no packages).

## Rules to keep

- The home page is the answer when strangers ask in game "can we join aceclan": KEEP the "Recruiting" tag and
  Apply form, in a joking tone (ACE is a friends' joke clan, never a serious recruitment pitch or esports team).
- Keep Valorant content on the home page.
- The home page must NOT link to games.aceclan.lol or hypixel.aceclan.lol.
- Never send real test form submissions (they post to Discord). Test the Worker in Node with mocks, and test pages
  with Playwright `page.route` mocks for `riot.aceclan.lol` and the relay (the cloud can't reach the PC).
- Riot's `totalTimeCCDealt` is broken; CC stats use `timeCCingOthers`.

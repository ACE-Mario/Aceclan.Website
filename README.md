# Aceclan.Website

The main ACE Clan site at **aceclan.lol**. Static GitHub Pages, no build step: each page is one
self-contained `index.html` (its CSS and JS inside it).

| Folder | URL | What it is |
| --- | --- | --- |
| `index.html` | aceclan.lol | Home: player cards (the `players` list near the top of the first script), live game panel, ladder (League solo/duo + Valorant), recent clan games, clan totals and games per week, player profiles and game scoreboards (`#player/…`, `#match/…`), tier list and apply forms. Links only to its own pages, never to the games or Hypixel sites |
| `stats/` | /stats | Clan records and per-player stats, #yearinlol, game replays (`#replay/<match>`), every game with filters (`#<member>/games`), champion pages (`#<member>/champ/<champion key>`), two players side by side (`#compare/<member>/<member>`) |
| `combos/` | /combos | Duos & squads win rates |
| `played-with/` | /played-with | Anyone's games with or against ACE |
| `deadlock/` | /deadlock | Deadlock stats (ranks, heroes, games with other ACE members, recent matches), from the RIOT API's `/v1/deadlock` (it reads deadlock-api.com). Who's on it: `data\deadlock.json` in the RIOT API on the clan PC |
| `valorant/` | /valorant | Valorant stats (rank + RR history, seasons, agents, maps, best pairs, every saved match), from the RIOT API's `/v1/valorant` (it reads the HenrikDev API in the background and saves matches in riot.db). Needs a HenrikDev key in `data\henrik_key.txt` on the clan PC; without one it shows overlay ranks only. Who's on it: everyone in the home page `players` list with "valorant" in games |
| `download/` | /download | Unlisted downloads page (noindex): ACE Overlay exe + `overlay.json`, ACE Remote apk + `remote-app.json`, and the Hypixel mod (read from hypixel.aceclan.lol/mod/latest.json) |
| `downloads/` | /downloads | Redirect to /download (common typo) |
| `relay/worker.js` | not served | Cloudflare Worker (ace-relay) that forwards tier lists and applications to Discord and keeps the visit count. Changes here need redeploying in Cloudflare |

Live data comes from the RIOT API on the clan PC (`riot.aceclan.lol`, or `localhost:5080` when the page is
opened on localhost). When it's offline the pages say so and the home page keeps the typed-in ranks.

New overlay version: the overlay's `publish.py` copies the exe and `overlay.json` into `download/`.

## Run locally

```bash
python -m http.server 8765
```
Then open http://127.0.0.1:8765 (that origin is allowed by the relay, so the forms work locally too).

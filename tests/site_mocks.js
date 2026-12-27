// Stand-in data for testing aceclan.lol in a browser without the clan PC (or the internet).
//
// Every page on the site reads the RIOT API on the clan PC (riot.aceclan.lol, or http://localhost:5080 when the page
// itself is opened on localhost), and a few read other sites (the Cloudflare relay, api.chess.com, valorant-api.com,
// hypixel.aceclan.lol). This file answers ALL of those from made-up data with the same shape the pages read, so the
// pages fill in properly instead of showing their "offline" notes. Nothing leaves the machine: any request to
// another site that isn't answered here is blocked and listed (see `blocked`), and form POSTs to the relay
// (Apply, tier list) are answered here and kept in `posted`, never sent to Discord.
//
//   const mocks = require("./site_mocks");
//   const log = await mocks.route(context, { offline: false, games: "all-on" });
//   // log.blocked = requests that were stopped because nothing here answers them
//   // log.posted  = form POSTs the page tried to send to the relay
//
// Options:
//   offline: true   the clan PC is "off": every RIOT API call answers 503, like the Cloudflare tunnel does when the PC
//                   is down. The relay's hourly snapshot (/snapshot/<group>) still answers, so /stats shows its
//                   "saved stats as of ..." copy, the way it does for real.
//   copy: true      the daily saved copy on GitHub (stats-data branch, read by shared/copy.js) answers; off by default,
//                   so --offline tests the pages' plain "offline" notes. relay: false = the relay has no hourly copy.
//   games: "all-on" (default) serves games.json with every game switched on, so even switched-off games' pages are
//                   tested. "real" serves the repo's games.json as it is (to test the "switched off" note).
//
// The shapes come from reading each page's own code (what it reads off each answer), not from the PC's source,
// so if a page starts reading a new field, add it here too. Names are obviously fake ("ACE Testy McTestface"...),
// except on the home page, whose player cards are typed into index.html: /players and /player/<riotId> answer for
// whatever Riot IDs the page asks about, with made-up numbers.
//
// Used by site_browsers.js.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");

// ---- Small helpers ------------------------------------------------------------------------------------------------
// A seeded random number generator, so every run draws the same made-up numbers (screenshots stay comparable).
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// A number from a string (so the same name always gets the same numbers).
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
let R = rng(42);
const rand = (lo, hi) => lo + R() * (hi - lo);                 // float in [lo, hi)
const int = (lo, hi) => Math.floor(rand(lo, hi + 1));         // whole number in [lo, hi]
const pick = list => list[Math.floor(R() * list.length)];
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const range = n => Array.from({ length: n }, (_, i) => i);
const NOW = Math.floor(Date.now() / 1000);
const DAY = 86400;
// { games, wins, winRate } with a believable win rate; most of the pages' bar rows read exactly this.
const wr = (games, rate = rand(35, 65)) => { const wins = Math.round(games * rate / 100); return { games, wins, winRate: games ? round(100 * wins / games, 1) : null }; };
// Same, plus "adjusted" (win rate pulled towards 50% for small samples) and a label, for the stats page's wrList().
const wrl = (label, games = int(4, 40)) => { const r = wr(games); return { label, ...r, adjusted: round(50 + (r.winRate - 50) * games / (games + 10), 1) }; };

// ---- The made-up clan -----------------------------------------------------------------------------------------
// Five League members (all also on Valorant, Deadlock, Clash and Chess.com, so every page has people). id = the same
// slug the pages make from the name (home page memberId(), stats member ids, deadlock/valorant ids).
const MEMBERS = [
  ["ACE Testy McTestface", "MOCK"], ["ACE Dummy", "FAKE"], ["ACE Placeholder", "TEST"], ["ACE Sample Sam", "MOCK"], ["ACE Lorem Ipsum", "FAKE"],
].map(([name, tag], i) => ({
  i, name, tag, riotId: `${name}#${tag}`,
  id: name.replace(/^ACE\s+/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
  chesscom: ["testy_mock", "dummy_fake", "placeholder_test", "sample_sam_mock", "lorem_fake"][i],
}));
const M0 = MEMBERS[0], M1 = MEMBERS[1];
// People outside ACE who turn up in "played with" answers and scoreboards.
const OUTSIDERS = ["Random Randy#OCE1", "Not A Bot#BEEP", "Mock Opponent#VS", "Fake Feeder#0000", "Imaginary Ivy#OCE"];

// League champions: [key, Data Dragon id, name]. Real champion names (they're game data, not people).
const CHAMPS = [[266, "Aatrox", "Aatrox"], [103, "Ahri", "Ahri"], [84, "Akali", "Akali"], [12, "Alistar", "Alistar"], [22, "Ashe", "Ashe"],
  [51, "Caitlyn", "Caitlyn"], [122, "Darius", "Darius"], [81, "Ezreal", "Ezreal"], [86, "Garen", "Garen"], [104, "Graves", "Graves"],
  [39, "Irelia", "Irelia"], [59, "JarvanIV", "Jarvan IV"], [222, "Jinx", "Jinx"], [141, "Kayn", "Kayn"], [64, "LeeSin", "Lee Sin"],
  [99, "Lux", "Lux"], [21, "MissFortune", "Miss Fortune"], [25, "Morgana", "Morgana"], [111, "Nautilus", "Nautilus"], [412, "Thresh", "Thresh"],
  [157, "Yasuo", "Yasuo"], [350, "Yuumi", "Yuumi"], [238, "Zed", "Zed"]].map(([key, id, name]) => ({ key, id, name }));
const champ = i => ({ ...CHAMPS[((i % CHAMPS.length) + CHAMPS.length) % CHAMPS.length] });
const ITEMS = [[3031, "Infinity Edge"], [6672, "Kraken Slayer"], [3089, "Rabadon's Deathcap"], [3157, "Zhonya's Hourglass"], [3071, "Black Cleaver"],
  [3006, "Berserker's Greaves"], [3020, "Sorcerer's Shoes"], [3047, "Plated Steelcaps"], [3190, "Locket of the Iron Solari"], [6653, "Liandry's Torment"]]
  .map(([id, name]) => ({ id, name }));
const KEYSTONES = [["Conqueror", "perk-images/Styles/Precision/Conqueror/Conqueror.png"], ["Electrocute", "perk-images/Styles/Domination/Electrocute/Electrocute.png"],
  ["Aery", "perk-images/Styles/Sorcery/SummonAery/SummonAery.png"], ["Grasp of the Undying", "perk-images/Styles/Resolve/GraspOfTheUndying/GraspOfTheUndying.png"]]
  .map(([name, icon]) => ({ name, icon }));
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"];
const DIV = ["I", "II", "III", "IV"];
const DD = "16.24.1";                                       // Data Dragon version the API would send
const QUEUES = ["Ranked Solo", "Ranked Flex", "Normal Draft", "ARAM", "Arena"];

// A League rank: { tier, division (1-4), lp, rank text } (home page value() reads tier/division/lp).
function lolRank(seed) {
  const r = rng(hash(seed));
  const t = Math.floor(r() * TIERS.length), d = 1 + Math.floor(r() * 4), lp = Math.floor(r() * 100);
  const name = TIERS[t][0] + TIERS[t].slice(1).toLowerCase();
  return { tier: TIERS[t], division: d, lp, rank: `${name} ${d}`, wins: 20 + Math.floor(r() * 80), losses: 20 + Math.floor(r() * 80) };
}

// ---- Home page: /players, /player/<riotId>, /match/<id>, /live ... -----------------------------------------------
// The home page's typed-in player list, read from index.html so this file never hard-codes anyone's real name.
function homePlayers() {
  const src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const list = src.slice(src.indexOf("const players = ["), src.indexOf("];", src.indexOf("const players = [")));
  return [...list.matchAll(/name:\s*"([^"]+)",\s*tag:\s*"([^"]+)",\s*games:\s*\[([^\]]*)\]/g)]
    .map(([, name, tag, games]) => ({ name, tag, rid: `${name}#${tag}`, games: games.replace(/"/g, "").split(",").map(s => s.trim()) }));
}
const matchId = n => `OC1_${700000000 + n}`;

// One game in a player's Recent games (home page matchHtml + the feed and ladder).
function homeMatch(rid, n) {
  R = rng(hash(rid) + n);
  const remake = n === 7;
  return { id: matchId(n), detail: true, remake, win: R() > 0.45, champ: champ(int(0, 30)), kills: int(0, 15), deaths: int(0, 10), assists: int(0, 20),
    with: n % 3 ? [] : [M1.riotId], queue: n % 4 ? "Ranked Solo" : pick(QUEUES.slice(1, 4)), position: pick(ROLES), cs: int(20, 260),
    duration: remake ? 200 : int(1200, 2300), damage: int(5000, 42000), at: NOW - n * 5400 - int(0, 3000) };
}

// A member's profile (/player/<riotId>). outsider = someone outside ACE (#someone/...): shorter, no graph.
function homeProfile(rid, outsider = false) {
  const solo = lolRank(rid), flex = lolRank(rid + "flex");
  R = rng(hash(rid));
  const hist = range(25).map(i => {                        // LP history: a wandering line over the last 50 days
    const v = Math.max(0, TIERS.indexOf(solo.tier) * 400 + (4 - solo.division) * 100 + solo.lp + int(-160, 160) - (25 - i) * 4);
    const t = Math.min(6, Math.floor(v / 400)), d = 4 - Math.floor((v % 400) / 100);
    return { at: NOW - (25 - i) * 2 * DAY, tier: TIERS[t], division: d, lp: v % 100, rank: `${TIERS[t][0] + TIERS[t].slice(1).toLowerCase()} ${d}` };
  });
  return {
    ddragon: DD, riotId: rid, region: "oce", icon: 4000 + (hash(rid) % 900), level: int(80, 600), outsider: outsider || undefined,
    solo, flex: R() > 0.4 ? flex : null, history: { solo: hist, flex: hist.slice(0, 6) },
    champions: range(5).map(i => ({ ...champ(hash(rid) + i), games: int(4, 20), wins: int(1, 4) + 1, kills: int(20, 90), deaths: int(20, 80), assists: int(30, 120) })),
    matchCount: 20, duos: outsider ? [] : MEMBERS.slice(1, 4).map(m => ({ riotId: m.riotId, games: int(5, 40), wins: int(2, 5) })),
    roles: { TOP: int(0, 9), JUNGLE: int(0, 6), MIDDLE: int(0, 9), BOTTOM: int(0, 5), UTILITY: int(0, 7) },
    mastery: range(3).map(i => ({ ...champ(hash(rid) + i * 3), level: int(7, 40), points: int(40000, 900000) })),
    matches: range(20).map(n => homeMatch(rid, n)), checked: NOW - 300,
    live: hash(rid) % 4 === 0 ? { champ: champ(5), queue: "Ranked Solo", start: NOW - 900, with: [] } : null,
  };
}

// /players: live ranks for every League card + Valorant ranks from the overlay + the best duo.
function homePlayersAnswer() {
  const ps = homePlayers(), players = {}, valorant = {};
  for (const p of ps) {
    if (p.games.includes("league")) {
      const solo = lolRank(p.rid);
      players[p.rid] = { icon: 4000 + (hash(p.rid) % 900), solo, mastery: [0, 1, 2].map(i => ({ ...champ(hash(p.rid) + i), level: 10 + i, points: 123456 * (3 - i) })),
        live: hash(p.rid) % 5 === 0 ? { champ: champ(3), queue: "Ranked Flex", with: [] } : null };
    }
    if (p.games.includes("valorant")) valorant[p.rid] = { rank: pick(["Gold 2", "Platinum 1", "Silver 3", "Diamond 1"]), tier: int(9, 18), at: NOW - 3600 * int(1, 40), level: int(40, 300) };
  }
  const league = ps.filter(p => p.games.includes("league"));
  return { ddragon: DD, players, valorant, bestDuo: league.length > 1 ? { players: [league[0].rid, league[1].rid], wins: 31, games: 52 } : null };
}

// One saved game's scoreboard (/match/<id>): 10 players, two teams, bans and objectives.
function homeScoreboard(id) {
  R = rng(hash(id));
  const players = range(10).map(i => ({
    team: i < 5 ? 100 : 200, ace: i === 0 ? M0.riotId : i === 2 ? M1.riotId : null, name: i === 0 ? M0.name : i === 2 ? M1.name : OUTSIDERS[i % 5].split("#")[0],
    champ: champ(i * 2 + 1), level: int(12, 18), spells: [{ id: "SummonerFlash", name: "Flash" }, { id: "SummonerDot", name: "Ignite" }],
    keystone: pick(KEYSTONES), position: ROLES[i % 5], multikill: i === 0 ? "Triple" : null, kills: int(0, 14), deaths: int(0, 10), assists: int(0, 18),
    cs: int(20, 260), damage: int(4000, 40000), vision: int(5, 70), gold: int(6000, 16000), items: [3031, 6672, 0, 3006, 3071, 0, 3340],
  }));
  return { ddragon: DD, queue: "Ranked Solo", duration: 1834, at: NOW - 7200, remake: false, players,
    teams: [100, 200].map((teamId, k) => ({ teamId, win: k === 0, objectives: { tower: 7 - 4 * k, dragon: 3 - k, baron: 1 - k, horde: 3 * (1 - k) }, bans: [champ(10 + k), champ(12 + k)] })) };
}

// /live: one League game on the clan PC (full scoreboard) and one Valorant party.
function homeLive() {
  return {
    ddragon: DD,
    games: [{ id: 555000111, queue: "Ranked Flex", time: 845, start: NOW - 845,
      players: range(10).map(i => ({ clan: i === 0 ? M0.riotId : i === 1 ? M1.riotId : null, name: i === 0 ? "Testy McTestface" : i === 1 ? "Dummy" : `Stranger ${i}`,
        champ: champ(i + 4), team: i < 5 ? 1 : 2, spells: ["SummonerFlash", "SummonerTeleport"], k: i % 4, d: i % 3, a: i % 5, cs: 60 + i * 7, level: 8 + (i % 4),
        items: [3031, 0, 3006], dead: i === 7, respawn: i === 7 ? 12 : 0 })),
      objectives: { 1: { towers: 2, dragons: 1, barons: 0 }, 2: { towers: 1, dragons: 0, barons: 0 } } }],
    valorant: [{ queue: "Competitive", map: "Ascent", state: "INGAME", since: NOW - 1200, score: [7, 5],
      members: [{ name: "Placeholder", rank: "Gold 2", valName: "ACE Placeholder" }],
      board: { at: NOW - 60, rows: range(10).map(i => ({ team: i < 5 ? 1 : 2, name: i === 0 ? "ACE Placeholder" : `Agent ${i}`, k: 10 - i, d: i, a: 3 })) } }],
  };
}

// ---- Stats page: /v1/members, /v1/stats, /v1/members/<id>/... ---------------------------------------------------
const membersAnswer = () => ({ ddragon: DD, members: MEMBERS.map(m => ({ id: m.id, name: m.name, riotId: m.riotId, valorantId: m.riotId,
  games: ["league", "valorant"], valorant: { rank: "Gold 2", tier: 13, at: NOW - 7200 } })) });

// A "factor" card on the What wins games tab: a choice split into buckets, with the best and worst bucket.
const FACTORS = [["deaths10", "Deaths before 10 minutes", "early", ["0", "1", "2+"]], ["cs10", "CS vs laner at 10", "early", ["Ahead", "Even", "Behind"]],
  ["firstBlood", "First blood", "objectives", ["Got it", "Didn't"]], ["vision", "Vision score vs usual", "play", ["Higher", "Lower"]],
  ["comfort", "Games on the champion", "build", ["1-3", "4-10", "11+"]], ["stack", "Who's on the team", "team", ["Solo", "With 1 ACE", "With 2+ ACE"]],
  ["tod", "Time of day", "timing", ["Morning (6-12)", "Afternoon (12-18)", "Evening (18-24)"]], ["tilt", "The game before", "timing", ["After a win", "After a loss", "After 2+ losses"]]];
function factors() {
  return FACTORS.map(([key, label, group, labels]) => {
    const buckets = labels.map(l => ({ label: l, ...wr(int(10, 60)) })), sorted = [...buckets].sort((a, b) => b.winRate - a.winRate);
    return { key, label, group, buckets, best: sorted[0].label, worst: sorted.at(-1).label, bestRate: sorted[0].winRate, worstRate: sorted.at(-1).winRate,
      verdict: pick(["solid", "likely", "luck"]), z: round(rand(0.5, 3.5), 2) };
  });
}
const luck = () => ({ runs: { verdict: pick(["streaky", "swingy", "random"]) }, winRate: round(rand(45, 56)), games: int(150, 600), low: 46, high: 57, zVs50: round(rand(-2.5, 2.5), 2) });
const correlations = () => [["kp", "Kill participation"], ["deaths", "Deaths"], ["visionScore", "Vision score"], ["goldShare", "Gold share"]]
  .map(([key, label]) => ({ key, label, r: round(rand(-0.4, 0.4), 2), outcome: key === "goldShare", winAvg: round(rand(5, 60), 1), lossAvg: round(rand(5, 60), 1), games: 120 }));
function insightsBlock() {
  const fs = factors();
  return { luck: luck(), levers: fs.slice(0, 3), correlations: correlations(), factors: fs,
    timings: { firstItem: 860, firstItemGames: 80, lvl6: 410, lvl6Games: 90 },
    curves: { teamWins: range(25).map(m => ({ min: m, gold: m * 180 })), teamLosses: range(25).map(m => ({ min: m, gold: -m * 160 })), lane: range(15).map(m => ({ min: m, gold: m * 30 - 50 })) } };
}

// A game row for "best games" lists ({match, champ, line, win, at} + a score or z).
const gameRowData = (n, extra = {}) => ({ match: matchId(n), champ: champ(n), line: `${int(2, 14)}/${int(0, 8)}/${int(2, 20)}`, win: n % 2 === 0, at: NOW - n * DAY, ...extra });

// The clan page (#clan): records, the who's-best table, bans, insights and the clan extras.
function clanStats(queue) {
  R = rng(hash("clan" + queue));
  const cols = MEMBERS.map(m => ({ member: m.id, riotId: m.riotId }));
  return {
    ddragon: DD, queueName: queue === "aram" ? "ARAM" : "Summoner's Rift", coverage: { details: 900, wanted: 1000 },
    records: [["kills", "Most kills"], ["longest", "Longest game"], ["csPerMin", "Best CS per minute"], ["comeback", "Biggest comeback"]].map(([key, label], i) =>
      ({ key, label, value: key === "longest" ? 3120 : key === "comeback" ? 9400 : key === "csPerMin" ? 9.8 : 24, match: matchId(i), champ: champ(i * 3),
        riotId: MEMBERS[i % 5].riotId, line: "24/3/11", win: true, at: NOW - i * 9 * DAY })),
    members: cols,
    leaderboard: [["winRate", "Win rate", true], ["kda", "KDA", true], ["laneGold15", "Gold vs laner at 15", true], ["deaths", "Deaths per game", false]]
      .map(([key, label, higherIsBetter]) => ({ key, label, higherIsBetter, rows: cols.map(() => ({ value: round(rand(1, 60), 2) })) })),
    multikills: { double: 412, triple: 88, quadra: 14, penta: 3 },
    bans: range(18).map(i => ({ ...champ(i), total: 40 - i, by: Object.fromEntries(cols.map((c, j) => [c.member, (i + j) % 7])) })),
    insights: { ...insightsBlock(), members: cols.map(c => ({ ...c, levers: factors().slice(0, 1), luck: { low: 44, high: 58 } })) },
    more: {
      milestones: { games: 4821, wins: 2490, hours: 2710, kills: 38110, pentas: 7, deaths: 33021, next: { games: 5000, wins: 2500, hours: 3000, kills: 40000, pentas: 10 } },
      weekly: range(26).map(i => { const d = new Date((NOW - (25 - i) * 7 * DAY) * 1000); const jan = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        const w = Math.max(1, Math.min(52, Math.ceil(((d - jan) / 864e5 + jan.getUTCDay() + 1) / 7))); return { week: `${d.getUTCFullYear()}-W${String(w).padStart(2, "0")}`, games: int(10, 70) }; }),
      tags: cols.map(c => ({ member: c.member, tags: ["Vision fan", "Lane bully"] })),
      pingStyle: cols.map(c => ({ riotId: c.riotId, type: pick(["enemyMissing", "onMyWay", "push"]), times: round(rand(1.1, 3), 1) })),
      challengeRace: { total: Object.fromEntries(cols.map(c => [c.member, int(3000, 9000)])),
        challenges: ["Pentakills", "Wards placed", "First bloods"].map(name => ({ name, desc: `Most ${name.toLowerCase()}`, values: Object.fromEntries(cols.map(c => [c.member, int(1, 900)])) })) },
      carry: cols.map(c => ({ riotId: c.riotId, sharedGames: int(30, 300), topDamage: rand(10, 40), damageShare: rand(15, 30), killParticipation: rand(45, 70) })),
      combos: [wrl(`${M0.riotId} + ${M1.riotId} + ${MEMBERS[2].riotId}`, 12), wrl(`${M1.riotId} + ${MEMBERS[3].riotId} + ${MEMBERS[4].riotId}`, 6)],
      pairKills: [{ a: M0.riotId, b: M1.riotId, killsTogether: 6.2, games: 120 }, { a: MEMBERS[2].riotId, b: MEMBERS[3].riotId, killsTogether: 4.1, games: 40 }],
      headToHead: [{ a: M0.riotId, b: MEMBERS[4].riotId, aWins: 3, games: 5 }],
      sameChamp: [{ ...champ(2), players: { [M0.riotId]: { winRate: 55, games: 12 }, [M1.riotId]: { winRate: 48, games: 7 } } }],
      roles: cols.map(c => ({ riotId: c.riotId, roles: ROLES.map(role => ({ role, games: int(1, 60), winRate: rand(40, 60) })).sort((a, b) => b.games - a.games) })),
      averages: [{ label: "KDA", value: 3.1 }, { label: "CS per minute", value: 6.4 }, { label: "Vision per minute", value: 1.1 }],
    },
  };
}

// One player's stats (/v1/members/<id>/stats?queue=): every tab of the player page reads from this one answer.
function playerStats(id, queue) {
  const m = MEMBERS.find(x => x.id === id) || M0;
  R = rng(hash(id + queue));
  if (queue === "arena") return arenaStats(m);
  const ov = { games: 412, wins: 214, winRate: 51.9, kda: 3.12, kills: 6.1, deaths: 4.9, assists: 9.2, goldPerMin: 402, killParticipation: 54, damageShare: 23 };
  const champsList = range(18).map(i => ({ ...champ(i + m.i), ...wr(int(3, 60)), adjusted: round(rand(42, 58), 1), kda: round(rand(1.5, 5), 2), csPerMin: round(rand(4, 9), 1),
    damageShare: rand(15, 32), killParticipation: rand(40, 70), damagePerMin: int(400, 1100), goldPerMin: int(330, 470), visionPerMin: round(rand(0.4, 2.2), 2),
    firstItem: int(700, 1100), lvl6: int(330, 520), maxOrder: { order: "Q > E > W", share: 72 }, items: ITEMS.slice(0, 3) })).sort((a, b) => b.games - a.games);
  const timeLine = n => range(n).map(min => ({ min, value: round(rand(-1, 2), 2) }));
  const gr = (rows, k = int(4, 30)) => rows.map(l => wrl(l, k));
  return {
    ddragon: DD, riotId: m.riotId, queueName: { sr: "Summoner's Rift", ranked: "Ranked", normal: "Normal Draft", aram: "ARAM", all: "every mode but Arena" }[queue] || queue,
    first: NOW - 400 * DAY, overall: ov,
    form: { current: 3, last20: 55, bestWin: 9, worstLoss: 6, rolling: range(60).map(() => ({ winRate: rand(35, 65) })), last: range(10).map(i => i % 3 !== 0) },
    length: { early: wr(90), mid: wr(200), late: wr(120) }, avgLength: 29.4,
    roles: ROLES.map(role => ({ role, ...wr(int(10, 120)) })),
    seasons: [2026, 2025].map(season => ({ season, games: wr(int(100, 300)), ranked: wr(int(40, 120)), solo: { peak: { rank: "Platinum 2", lp: 61 }, final: { rank: "Gold 1", lp: 12 } }, topChamps: [champ(1), champ(2), champ(3)] })),
    queues: QUEUES.slice(0, 4).map(q => ({ queue: q, ...wr(int(10, 200)), kda: 3.1, kills: 6, deaths: 5, assists: 9, damagePerMin: 780 })),
    insights: insightsBlock(),
    pool: { champions: 41, for80: 12, topShare: 18, style: "One-trick-ish" },
    practice: { "1-3": wr(60), "4-10": wr(80), "11-30": wr(120), "31+": wr(150) },
    champions: champsList,
    matchups: range(12).map(i => ({ ...champ(i + 5), ...wr(int(3, 9)) })),
    items: ITEMS.map(it => ({ ...it, ...wr(int(5, 80)) })),
    keystones: KEYSTONES.map(k => ({ ...k, ...wr(int(5, 120)) })),
    bans: range(8).map(i => ({ ...champ(i + 9), times: 30 - i, ...wr(30 - i) })),
    bannedAgainst: range(8).map(i => ({ ...champ(i + 2), times: 22 - i })),
    lanePairs: range(5).map(i => ({ mine: champ(i), theirs: champ(i + 7), ...wr(int(2, 6)) })),
    leads: { games: 300, aheadRate: 46, throwRate: 18, comebackRate: 22, aheadAt15: { ...wr(140, 74), thrown: 36 }, evenAt15: wr(60), behindAt15: { ...wr(100, 22), comebacks: 22 },
      biggestComeback: { match: matchId(3), champ: champ(3), gold: 8700, at: NOW - 20 * DAY }, biggestThrow: { match: matchId(4), champ: champ(4), gold: 6100, at: NOW - 9 * DAY },
      lane: { goldDiff15: 210, xpDiff15: 150, cs10: 71.3, csDiff10: 3.4, aheadRate: 54, winWhenAhead: 61, winWhenBehind: 41 } },
    early: { killsBefore10: 0.8, deathsBefore10: 0.6, assistsBefore10: 0.7, diedBefore10: 41, firstBlood: 28, firstBloodKill: 12, firstTower: 33, platesPerGame: 1.4,
      deathsByPhase: { "0-10": 0.6, "10-20": 1.7, "20-30": 1.9, "30+": 1.1 } },
    coverage: { details: 380, games: 412, timelines: 350, timelineGames: 412 },
    damage: { split: { phys: 55, magic: 38, true: 7 }, toChampsPerMin: 812, toBuildingsPerMin: 160, takenPerMin: 900, mitigatedPerMin: 610, share: 24, takenShare: 21, deathShare: 19,
      per1000Gold: 1820, soloKills: 0.9, outnumberedKills: 0.2, healShieldPerGame: 2100, ccPerGame: 31, skillshotsHit: 44, skillshotsDodged: 21, closeCalls: 0.3,
      biggestSpree: 5, selfHealPerGame: 3400, castsPerGame: 210, castsPerMin: 7.1, summonerCastsPerGame: 3.1, unspentGold: 820, itemsBoughtPerGame: 14, potionsPerGame: 2.2 },
    multikills: { double: 61, triple: 12, quadra: 2, penta: 1 },
    deaths: { perGame: 4.9, timeDeadPerGame: 171, timeDeadShare: 9.5, hoursDead: 19.4, longestAlive: 540, deathless: 6 },
    abilities: { favourite: "Q", perGame: { Q: 92, W: 41, E: 55, R: 9 }, perMin: { Q: 3.1, W: 1.4, E: 1.9, R: 0.3 },
      champions: range(3).map(i => ({ ...champ(i), games: 8, Q: 90, W: 40, E: 50, R: 10 })) },
    highlights: { games: 300, totals: { saveAllyFromDeath: 41, quickSoloKills: 80, epicMonsterSteals: 3, perfectGame: 2, hadAfkTeammate: 9 }, biggestCrit: 2210 },
    objectives: { dragon: { participation: 61, teamPerGame: 2.1 }, grubs: { participation: 44, teamPerGame: 3.1 }, herald: { participation: 38, teamPerGame: 0.6 },
      baron: { participation: 52, teamPerGame: 0.5 }, atakhan: { participation: 40, teamPerGame: 0.3 } },
    vision: { perMin: 1.12, wardsPerGame: 9.4, wardsKilledPerGame: 2.1, controlWardsPerGame: 1.9, vsLaneOpponent: 0.08,
      byMonth: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map(month => ({ month, perMin: round(rand(0.8, 1.4), 2) })) },
    teamFirsts: { champion: 52, tower: 48, dragon: 50, horde: 47, riftHerald: 51, baron: 49 },
    pings: { perGame: 31, byType: ["enemyMissing", "onMyWay", "push", "danger"].map((type, i) => ({ type, perGame: 12 - i * 3 })) },
    duos: MEMBERS.filter(x => x !== m).map(x => ({ riotId: x.riotId, with: { ...wr(int(20, 120)), kda: 3.2, damageShare: 24 }, without: { ...wr(int(100, 300)), kda: 3, damageShare: 23 } })),
    solo: { ...wr(180), kda: 2.9, damageShare: 25 },
    tags: ["Vision fan", "Comeback kid"],
    vsClan: { rows: [["KDA", 3.12], ["CS per minute", 6.8], ["Vision per minute", 1.12]].map(([label, value], i) => ({ label, value, clanAvg: value * 0.95, rank: i + 1, of: 5 })),
      radar: ["Fighting", "Farming", "Vision", "Objectives", "Survival"].map(axis => ({ axis, value: int(30, 100) })) },
    extras: {
      challenges: { level: "PLATINUM", points: 6120, max: 11000, percentile: 0.12, categories: { COLLECTION: { level: "GOLD", points: 900, percentile: 0.3 }, EXPERTISE: { level: "PLATINUM", points: 1500, percentile: 0.1 } },
        rarest: [{ name: "Penta Party", desc: "Get a pentakill", level: "GOLD", percentile: 0.004 }],
        closest: [{ name: "Ward Warden", desc: "Place wards", progress: 88, value: 880, nextAt: 1000, next: "DIAMOND" }] },
      mastery: { score: 512, champions: 88, total: 3120000,
        top: range(5).map(i => ({ ...champ(i), level: 20 - i, points: 400000 - i * 50000, marks: 1, marksNeeded: 2, lastPlayed: NOW - i * DAY })),
        pointsPerGame: range(3).map(i => ({ ...champ(i), perGame: 900 - i * 100 })), forgotten: range(2).map(i => ({ ...champ(i + 10), points: 200000, lastPlayed: NOW - 300 * DAY })) },
      lp: { solo: { perWin: 22, perLoss: -19, gamesToNext: 6, samples: 30 }, flex: { perWin: 24, perLoss: -18, gamesToNext: 0, samples: 8 } },
      league: [{ queue: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", lp: 64, wins: 70, losses: 61, hotStreak: true }, { queue: "RANKED_FLEX_SR", tier: "SILVER", rank: "II", lp: 12, wins: 20, losses: 22 }],
    },
    global: { rotation: [1, 2, 3, 4, 5], status: { name: "Oceania", issues: [] } },
    more: playerMore(),
  };
}

// The "more stats" block of a player's answer (the extra sections on several tabs).
function playerMore() {
  const gr = rows => rows.map(l => wrl(l));
  const champRows = n => range(n).map(i => ({ ...champ(i + 3), ...wrl("", int(5, 20)) }));
  return {
    core: { surrender: { games: 30, wonBySurrender: 18, lostBySurrender: 12, teamEarlySurrender: 3 }, matchScore: 5.6, matchScoreWins: 6.4, matchScoreLosses: 4.7, mvpRate: 14, aceRate: 9,
      adjustedWinRate: 51, deathsPer10: 1.6, avgLevel: 15.2, xpPerMin: 520, longestAlive: 540, remakes: 4, scoreHist: [2, 8, 20, 41, 60, 52, 30, 12, 4],
      bestScored: range(3).map(i => gameRowData(i, { score: 9.1 - i })), riotScores: { games: 80, avg: range(12).map(i => i * 1.5) } },
    aram: { games: 40, snowballs: 4.2, poros: 1.1, distinct: 31, champions: champRows(4) },
    phases: { lengthByQueue: QUEUES.slice(0, 4).map(queue => ({ queue, games: int(10, 200), minutes: rand(18, 33) })), swing: { win: [600, 1400, 2100], loss: [-400, -1500, -1900] },
      turningPoints: range(3).map(i => ({ match: matchId(i), champ: champ(i), minute: 14 + i * 5, swing: 2100 - i * 300, win: i !== 1, at: NOW - i * 3 * DAY })), turningAvg: 1100 },
    account: { firstGame: NOW - 900 * DAY, games: 2411 },
    champMore: { pool: range(10).map(i => ({ ...champ(i), games: 40 - i * 3, winRate: rand(40, 62) })), damageType: { AD: 60, AP: 30, Mixed: 10 },
      comfort: { ...champ(1), adjusted: 56, games: 60 }, bestChampStreak: { length: 7, name: "Ahri" }, worstChampStreak: { length: 5, name: "Yasuo" },
      collection: { played: 88, total: 171 }, offRole: { usual: wr(300), off: wr(40) },
      learning: [1, 5, 10, 20].map(game => ({ game, ...wr(int(10, 40)), adjusted: 50, kda: 2.8 })), classes: gr(["Mage", "Fighter", "Assassin"]) },
    matchupsMore: { enemyBest: champRows(3), enemyWorst: champRows(3), allyBest: champRows(3), allyWorst: champRows(3), comps: gr(["Fighter + Mage", "Tank + Marksman"]), damageBalance: gr(["Mixed", "Mostly AD"]) },
    spread: { cs10Box: range(3).map(i => ({ ...champ(i), min: 40, q1: 60, median: 70, q3: 80, max: 98, n: 12 })), kdaHist: [5, 20, 40, 60, 50, 30, 10, 4], csMinHist: [4, 12, 30, 60, 70, 40, 12, 3],
      dpmHist: [10, 40, 80, 70, 40, 20, 5], scatter: range(40).map(() => [int(300, 480), int(400, 1200), R() > 0.5]), unusual: range(2).map(i => gameRowData(i + 5, { z: 2.4 - i })) },
    coverage: { full: 280, timeline: 350 },
    builds: { firstLegendary: ITEMS.slice(0, 3).map(item => ({ item, time: int(700, 1000), ...wr(int(10, 60)) })), legendaryCount: 2.6, secondLegendary: 1420, fastestLegendary: 590, bootsTime: 610, itemsSold: 0.4,
      powerSpike: { fast: wr(60), slow: wr(60) }, paths: gr(["Infinity Edge > Kraken Slayer > Black Cleaver"]), starts: gr(["Doran's Blade", "Doran's Ring"]), boots: gr(["Berserker's Greaves", "Plated Steelcaps"]),
      vsAp: { mr: wr(20), nomr: wr(30) }, vsAd: { armor: wr(15), noarmor: wr(25) }, goldSources: { Minions: 5200, Kills: 2100, Towers: 900, Passive: 3100 },
      statCurve: range(20).map(min => ({ min, ad: 60 + min * 8, ap: min * 3, armor: 30 + min * 3, mr: 30 + min * 2 })), spells: gr(["Flash + Ignite", "Flash + Teleport"]) },
    runes: { pages: [{ runes: KEYSTONES.slice(0, 2), shards: ["Adaptive", "Armor"], ...wr(60) }], secondary: gr(["Domination", "Resolve"]), shards: gr(["Adaptive / Adaptive / Health"]),
      keystoneNumbers: [{ ...KEYSTONES[0], games: 60, vars: [1200, 300, 40] }] },
    skills: { firstSkill: gr(["Q first", "E first"]), ultRanks: { 6: 400, 11: 1180, 16: 1900 }, transforms: [] },
    laneMore: { laneMinions10: 71, maxCsLead: 18, maxLevelLead: 1.4, earlyLaneWon: 52, laneWon: 50, soloDeaths: 0.8, gankDeaths: 0.5, gankShare: 34, ganksSeen: 1.6, gankSurvival: 58,
      firstRecall: 410, firstRecallGold: 1300, csDiffAtRecall: 4.1, roamMinutes: 1.3, skillshotsEarly: 11, outerTurretDives: 0.1, killsUnderOwnTurret: 0.3, killsNearEnemyTurret: 0.4,
      gold20: 7600, goldDiff20: 280, timing: { kills: range(15).map(() => round(rand(0, 0.2), 3)), deaths: range(15).map(() => round(rand(0, 0.2), 3)) } },
    timeline: { levelRace: range(15).map(min => ({ min, value: round(rand(-0.5, 1), 2) })), zones: { "own lane": 40, jungle: 20, river: 15, "other lanes": 15, base: 10 },
      distancePerMin: 2100, timeControlled: 14.2, health: range(20).map(min => ({ min, value: int(40, 95) })), damage: range(20).map(min => ({ min, value: min * 800 })) },
    jungle: { games: 30, jungleCs10: 52, firstClear: 205, csVsJungler10: 3, csVsJungler15: 5, enemyJungle: 4, moreEnemyJungle: 40, scuttles: 1.6, initialCrabs: 0.7, buffsStolen: 0.3,
      smiteFights: 0.8, earlyTakedowns: 1.7, firstGank: 190, heraldTurrets: 1.1, objSteals: 0.1, startSide: gr(["Blue buff", "Red buff"]) },
    maps: { path: range(12).map(y => range(12).map(x => (x + y) % 5)), kills: range(30).map(() => [int(100, 1400), int(100, 1400)]),
      deaths: range(30).map(() => [int(100, 1400), int(100, 1400)]), wards: range(40).map(() => [int(100, 1400), int(100, 1400)]) },
    support: { games: 40, effectiveHealShield: 3200, unitsHealed: 3.2, questOnTime: 80, roamMinutes: 2.1, visionPerMin: 2.3, ccPerGame: 41, duoLane: gr(["With Dummy", "With randoms"]), duoGold15: 340 },
    fights: { teamfights: 4.1, teamfightWinRate: 52, presence: 78, diedFirst: 21, acesFor: 0.6, acesAgainst: 0.5, fastestAce: 9, shutdowns: 0.4, shutdownGold: 410, shutdownsGiven: 0.3,
      bountyGold: 380, streakWhenDying: 1.2, damageTakenPerDeath: 2900, topDamageRate: 24, ccIntoKills: 2.1, pickKills: 0.9, epicHelpKills: 0.1, teleportTakedowns: 0.2,
      flashMultikills: 0.1, savedAllies: 0.3, tankedAndLived: 0.4, damageBeforeDying: 1700, goldUnspentAtDeath: 600,
      killedBy: range(5).map(i => ({ ...champ(i + 11), times: 20 - i * 2 })), killed: range(5).map(i => ({ ...champ(i + 14), times: 24 - i * 3 })),
      deathBlows: [{ source: "Zed", spell: "Death Mark", share: 31 }, { source: "Tower", spell: "", share: 9 }] },
    objMore: { dragonTypes: { Infernal: 0.6, Ocean: 0.5, Mountain: 0.4 }, firstTimes: { tower: 820, grubs: 360, dragon: 420, herald: 900, baron: 1500, atakhan: 1300 },
      firstTowerLane: { top: 30, mid: 40, bot: 30 }, earliestDragon: 300, earliestBaron: 1210, fastObjectives: 0.4, grubsPerGame: 3.1, souls: gr(["Infernal soul", "Ocean soul"]),
      elder: { took: wr(12), lost: wr(10) }, atakhan: { took: wr(30), lost: wr(25) }, sideLaneShare: 22, turretDamagePerMin: 180, lateSoloTurrets: 0.3, turretsBeforePlates: 0.1,
      lostInhib: 41, openNexus: { winRate: 12, games: 30 }, nexusKills: 41, baronPowerPlay: { towers: 1.4, killDiff: 2.1 }, feats: { FIRST_BLOOD: { won: 58, games: 80 } } },
    visionMore: { types: { YELLOW_TRINKET: 60, CONTROL_WARD: 25, SIGHT_WARD: 15 }, byFiveMinutes: [1, 2, 2, 1.5, 1.2, 1, 0.8, 0.5], controlCoverage: 0.4, wardTakedowns20: 1.2,
      stealthWards: 6.1, sweeperClears: 0.2, mostWardKills: 3.1, beforeObjectives: 0.8, deathsNoWard: 44 },
    pingsMore: { perMin: 1.05, missingVsDeaths: -0.12 },
    form: { rolling: range(80).map(() => ({ kda: rand(2, 4), csMin: rand(5, 8), visionMin: rand(0.8, 1.4), dpm: rand(600, 900) })),
      months: ["2026-09", "2026-10", "2026-11", "2026-12"].map(month => ({ month, ...wr(int(20, 60)), kda: 3.1, csMin: 6.6, visionMin: 1.1, dpm: 790, score: 5.5 })),
      calendar: Object.fromEntries(range(120).map(i => { const d = new Date((NOW - i * 3 * DAY) * 1000); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, [int(1, 6), int(0, 3)]]; })),
      hourGrid: range(7).map(() => range(24).map(h => { const g = h > 17 || h < 2 ? int(0, 9) : int(0, 2); return [g, Math.floor(g / 2)]; })),
      breaks: gr(["After 1+ day off", "After a week off"]), firstOfDay: wr(80), restOfDay: wr(300), patches: ["16.21", "16.22", "16.23", "16.24"].map(patch => ({ patch, ...wr(int(10, 60)), kda: 3 })) },
  };
}

// The Arena page (a player with queue=arena).
function arenaStats(m) {
  const row = () => ({ games: int(4, 30), winRate: rand(40, 70), avgPlace: round(rand(2.5, 5), 2), firsts: int(0, 6), kda: round(rand(2, 5), 2) });
  return { ddragon: DD, arena: true, riotId: m.riotId, queueName: "Arena", first: NOW - 200 * DAY,
    overall: { games: 88, top4: 58, kda: 3.4, kills: 7, deaths: 5, assists: 8, damagePerMin: 1300 },
    placements: { byPlace: range(8).map(i => ({ place: i + 1, games: 20 - i * 2 })), firsts: 20, firstRate: 23, average: 3.4, games: 88 },
    form: { bestWin: 6 }, multikills: { penta: 2 }, coverage: { details: 80, games: 88 },
    partners: [{ riotId: M1.riotId, ...row() }, { riotId: "Random Randy", ...row() }],
    champions: range(8).map(i => ({ ...champ(i), ...row() })),
    augments: [{ name: "Jeweled Gauntlet", icon: "ASSETS/UX/Cherry/Augments/Icons/JeweledGauntlet_large.png", games: 12, avgPlace: 3.1, firsts: 3 }] };
}

// One game card on the Games tab / champion page.
function gameCard(n, mm = M0) {
  R = rng(hash(mm.id) + n);
  const c = champ(n % 6);
  return { id: matchId(n), win: n % 3 !== 0, mode: n % 4 ? "Ranked Solo" : "Normal Draft", duration: int(1300, 2300), at: NOW - n * 7200, champ: c, role: ROLES[n % 5],
    opp: champ(n + 9), kills: int(0, 14), deaths: int(0, 9), assists: int(0, 18), kp: int(30, 80), csMin: round(rand(4, 9), 1), dmgMin: int(400, 1200),
    gold15: int(-1500, 1800), share: rand(15, 35), items: [3031, 6672, 3006],
    moments: n % 2 ? [{ label: "First blood", good: true }] : [], standout: [{ label: "CS/min", good: true, usual: 6.1, value: 8.2, fmt: "1", best: n === 1 }],
    mates: n % 3 ? [] : [M1.id] };
}
function gamesAnswer(id, q) {
  const m = MEMBERS.find(x => x.id === id) || M0, offset = +(q.get("offset") || 0), limit = +(q.get("limit") || 25), total = 60;
  return { ddragon: DD, riotId: m.riotId, queueName: "Summoner's Rift",
    filters: { champs: range(6).map(i => ({ key: champ(i).key, champ: champ(i), games: 10 - i })), roles: ROLES.map(r => ({ key: r, name: r[0] + r.slice(1).toLowerCase(), games: 12 })),
      mates: MEMBERS.filter(x => x !== m).map(x => ({ key: x.id, games: 8 })) },
    record: { ...wr(total), kda: 3.1, kills: 6, deaths: 5, assists: 9 },
    games: range(Math.max(0, Math.min(limit, total - offset))).map(i => gameCard(offset + i, m)), total };
}

// #<member>/champ/<key>: one champion for one player.
function champAnswer(id, key) {
  const m = MEMBERS.find(x => x.id === id) || M0, c = CHAMPS.find(x => x.key === +key) || CHAMPS[0];
  R = rng(hash(id) + +key);
  const s = { ...wr(42), kda: 3.4, kills: 7, deaths: 4, assists: 8, csMin: 7.1, dmgMin: 880, kp: 58, gold15: 310, cs10: 4.2, deaths10: 0.5, item1: 840, lvl6: 400,
    closing: wr(14), comebacks: wr(9) };
  return { ddragon: DD, riotId: m.riotId, queueName: "Summoner's Rift", first: NOW - 300 * DAY, last: NOW - DAY, champ: c, share: 10, summary: s,
    usual: { winRate: 50, kda: 3, csMin: 6.6, dmgMin: 800, kp: 55, gold15: 100, deaths10: 0.6 },
    rolling: range(30).map(() => ({ winRate: rand(30, 70) })),
    months: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map(k => ({ key: k, games: int(2, 14), winRate: rand(30, 70) })),
    practice: ["Games 1-3", "Games 4-10", "Games 11+"].map(label => ({ label, ...wr(int(3, 20)) })),
    roles: [{ name: "Mid", ...wr(30) }, { name: "Top", ...wr(12) }],
    matchups: range(5).map(i => ({ champ: champ(i + 4), ...wr(int(1, 6)), kda: 2.9, gold15: 120, cs10: 2.1 })),
    builds: [{ items: ITEMS.slice(0, 2), ...wr(20) }], keystones: [{ rune: KEYSTONES[1], ...wr(30) }], items: ITEMS.slice(0, 4).map(item => ({ item, ...wr(int(5, 30)) })),
    mates: [{ key: "solo", ...wr(25) }, { key: M1.id, ...wr(9) }],
    clan: MEMBERS.filter(x => x !== m).slice(0, 2).map(x => ({ member: x.id, riotId: x.riotId, ...wr(8), kda: 2.5, csMin: 6, dmgMin: 700, gold15: -50 })),
    best: [gameCard(1, m)], worst: [gameCard(3, m)], recent: [gameCard(2, m), gameCard(4, m)] };
}

// #yearinlol for one player.
function yearAnswer(id, year) {
  const m = MEMBERS.find(x => x.id === id) || M0, y = +(year || new Date().getFullYear());
  const g = (n, extra) => ({ ...gameRowData(n), minutes: 31, ...extra });
  return { ddragon: DD, riotId: m.riotId, year: y, years: [y, y - 1], games: 640, allGames: 720, wins: 331, winRate: 51.7, kda: 3.08, hours: 402, days: 16.8, hoursPlace: 2,
    arena: { games: 80, top4: 61, placedGames: 70, firsts: 14, avgPlace: 3.6, topChamp: champ(4) },
    champions: range(8).map(i => ({ ...champ(i), ...wr(60 - i * 5) })), bestChampion: { ...champ(2), ...wr(30, 63) }, championCount: 61, newChampions: 9,
    topDuo: { riotId: M1.riotId, games: 140, winRate: 54 }, bestDuo: { riotId: MEMBERS[2].riotId, games: 40, winRate: 61 }, soloGames: 210, streaks: { bestWin: 9, worstLoss: 7 },
    totals: { kills: 4100, deaths: 3300, assists: 6100, damage: 14100000, cs: 98000, gold: 7600000, penta: 1, quadra: 6, triple: 40, double: 260 },
    favouriteDay: 5, favouriteHour: 21, lateNightGames: 41, hoursDead: 31.2, detailGames: 600, topItems: ITEMS.slice(0, 3).map((it, i) => ({ ...it, games: 90 - i * 20 })),
    topKeystone: { ...KEYSTONES[0], games: 210 }, pings: 21000, rank: { peak: { rank: "Platinum 2", lp: 61 }, now: { rank: "Gold 1", lp: 12 } },
    months: range(12).map(i => ({ month: i + 1, games: int(20, 90), hours: int(10, 60), winRate: rand(40, 60) })), busiestMonth: 7, bestMonth: 3,
    bestGame: g(1), worstGame: g(2, { win: false }), longestGame: g(3, { minutes: 52 }), firstGame: g(4), lastGame: g(5),
    queues: QUEUES.map(queue => ({ queue, ...wr(int(30, 300)) })) };
}

// #replay/<match>: the minimap replay (positions per minute, kills, objectives, buildings).
function replayAnswer(id) {
  R = rng(hash(id));
  const mins = 28, players = range(10).map(i => ({ team: i < 5 ? 100 : 200, ace: i === 0 || i === 2, name: i === 0 ? M0.riotId : i === 2 ? M1.riotId : `Stranger ${i}`, champ: champ(i), line: `${i}/2/5` }));
  return { ddragon: DD, match: id, queue: "Ranked Solo", duration: mins * 60 + 12, players,
    timeline: { order: range(10), pos: range(mins + 1).map(() => range(10).map(() => [int(100, 1400), int(100, 1400)])),
      gpm: range(mins + 1).map(m => range(10).map(() => m * 400 + int(0, 300))), lvl: range(mins + 1).map(m => range(10).map(() => Math.min(18, 1 + Math.floor(m / 1.6)))),
      diff: range(mins + 1).map(m => Math.round(Math.sin(m / 4) * 2000 + m * 50)), me: { 0: range(mins + 1).map(m => [m, m * 900]), 2: range(mins + 1).map(m => [m, m * 700]) },
      kills: range(20).map(k => [60 + k * 80, (k % 10) + 1, ((k + 5) % 10) + 1]), killx: range(20).map(() => [int(200, 1300), int(200, 1300)]),
      obj: [["dragon", 420, 100], ["grubs", 380, 200], ["baron", 1500, 100]], objSub: ["INFERNAL_DRAGON", null, null],
      buildings: [[900, 200, "MID_LANE", "TOWER_BUILDING"], [1600, 200, "BOT_LANE", "INHIBITOR_BUILDING"]] } };
}

// The in-game banner on a player's page, and their season projection on the Ranked tab.
const liveAnswer = () => ({ inGame: true, length: 640, bans: [champ(1), champ(2)],
  players: range(10).map(i => ({ team: i < 5 ? 100 : 200, champ: champ(i + 3), name: i === 0 ? M0.riotId : `Stranger ${i}`, rank: "Gold II", spells: ["Flash", "Ignite"], keystone: "Conqueror",
    vs: i === 7 ? { winRate: 60, games: 5 } : null })) });
function projectionAnswer() {
  const q = (score, gpd) => ({ now: { rank: "Gold 2 40 LP", score, wins: 60, losses: 55, at: NOW }, gamesPerDay: gpd, paceDays: 14, lpPerGame: 1.8, measuredGames: 30, gamesLeft: 40,
    chanceUpTier: 0.34, chanceDownTier: 0.05, likely: { rank: "Gold 1 20 LP", score: score + 80 }, low: { rank: "Gold 3", score: score - 90 }, high: { rank: "Platinum 4", score: score + 220 },
    history: range(12).map(i => [NOW - (12 - i) * 4 * DAY, score - 120 + i * 10]), rough: false });
  return { season: { name: "2026 Split 3", end: NOW + 30 * DAY, ended: false, daysLeft: 30 }, queues: { solo: q(1340, 2.1), flex: q(900, 0) } };
}

// #compare/<a>/<b>.
function compareAnswer(a, b) {
  const side = id => { const m = MEMBERS.find(x => x.id === id) || M0; R = rng(hash(id));
    return { member: m.id, riotId: m.riotId, games: int(200, 500), winRate: rand(45, 56), kda: rand(2, 4), kills: 6, deaths: 5, assists: 9, csMin: rand(5, 8), dmgMin: int(600, 900),
      goldMin: 400, visionMin: 1.1, kp: 55, share: 23, gold15: 120, cs10: 2.1, deaths10: 0.6, soloKills: 0.8, controlWards: 1.9, deadShare: 9.1, item1: 850, lvl6: 410, length: 29.3,
      roles: [{ name: "Mid", ...wr(80) }, { name: "Top", ...wr(40) }], champs: range(3).map(i => ({ champ: champ(i + m.i), ...wr(30 - i * 5) })) }; };
  const g = n => ({ at: NOW - n * DAY, mode: "Ranked Flex", id: matchId(n), a: { champ: champ(n), kda: "5/2/9", win: n % 2 === 0 }, b: { champ: champ(n + 4), kda: "3/4/12", win: n % 2 !== 0 } });
  return { ddragon: DD, queueName: "Summoner's Rift", a: side(a), b: side(b),
    together: { ...wr(60), pairs: [{ a: "Ahri", b: "Lee Sin", ...wr(8) }], aWith: { winRate: 55, kda: 3.4, dmgMin: 820, deaths: 4.4 }, bWith: { winRate: 55, kda: 3.1, dmgMin: 700, deaths: 5 }, recent: [g(1), g(2)] },
    against: { games: 4, aWins: 3, recent: [g(5)] }, bothPlay: [{ champ: champ(1), a: wr(10), b: wr(6) }] };
}

// #challenges: the clan's Riot challenges board.
function challengesAnswer() {
  const L = ["GOLD", "PLATINUM", "DIAMOND", "SILVER", "MASTER"];
  return { ddragon: DD, titleNames: true, champList: Object.fromEntries(CHAMPS.map(c => [c.key, [c.id, c.name]])),
    members: MEMBERS.map((m, i) => ({ member: m.id, riotId: m.riotId, level: L[i], points: 9000 - i * 900, max: 12000, percentile: 0.05 * (i + 1), title: i ? null : { name: "Mock Legend" },
      titles: i ? [] : ["Mock Legend", "Test Pilot"], categories: { COLLECTION: { level: L[i], points: 1000 - i * 50 }, TEAMWORK: { level: "GOLD", points: 700 } }, checked: NOW - 3 * 3600 })),
    serverRanks: [{ level: "MASTER", position: 412, name: "Pentakill Party", desc: "Pentakills", member: M0.id, value: 9, playersInLevel: 5000 }],
    long: [{ name: "Jack of All Champs", desc: "Win with different champions", top: { at: 150, tier: "MASTER" }, titles: { MASTER: "Champ Collector" },
      people: MEMBERS.slice(0, 2).map((m, i) => ({ member: m.id, value: 90 - i * 30, level: "GOLD", next: "PLATINUM", nextAt: 100, saved: { have: 80 - i * 30, need: CHAMPS.slice(0, 8).map(c => c.key) } })),
      rule: { outcome: "win", mode: "sr", checkable: true } }],
    closest: MEMBERS.map(m => ({ member: m.id, name: "Ward Warden", desc: "Place wards", progress: 70 + m.i * 5, value: 700, nextAt: 1000, next: "DIAMOND" })),
    race: range(30).map(i => ({ name: `Mock challenge ${i + 1}`, desc: "Do the thing", category: i % 2 ? "TEAMWORK" : "EXPERTISE",
      values: Object.fromEntries(MEMBERS.map(m => [m.id, { value: (i + 3) * (m.i + 2), level: "GOLD", percentile: 0.2 }])) })) };
}

// ---- Duos, Played with, The web ---------------------------------------------------------------------------------
function combosAnswer() {
  R = rng(7);
  const kind = () => ({
    pairs: MEMBERS.flatMap((a, i) => MEMBERS.slice(i + 1).map(b => { const g = int(2, 80); return [a.riotId, b.riotId, g, int(0, g)]; })),
    lineups: [[0, 1], [0, 2], [1, 3], [0, 1, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4]].map(ix => { const g = int(3, 60); return [ix.map(i => MEMBERS[i].riotId), g, int(0, g)]; }),
  });
  return { members: MEMBERS.map(m => m.riotId), kinds: { all: kind(), ranked: kind(), normal: kind(), aram: kind() } };
}
function playedWithAnswer(rid) {
  if (/notfound/i.test(rid)) return { notFound: true };
  if (MEMBERS.some(m => m.riotId.toLowerCase() === rid.toLowerCase())) return { ace: MEMBERS.find(m => m.riotId.toLowerCase() === rid.toLowerCase()).riotId };
  const full = rid.includes("#") ? rid : `${rid}#OCE1`;
  R = rng(hash(full));
  const games = range(30).map(n => {
    const side = n % 5 === 0 ? "against" : n % 11 === 0 ? "both" : "with";
    return { id: matchId(n), index: 3, queue: pick(QUEUES.slice(0, 4)), at: NOW - n * DAY, duration: int(1200, 2200), remake: n === 13, side,
      player: { riotId: full, champ: champ(n), kills: int(0, 12), deaths: int(0, 9), assists: int(0, 15), win: R() > 0.5 },
      ace: [{ riotId: M0.riotId, sameTeam: side !== "against", champ: champ(n + 3), kills: 5, deaths: 3, assists: 7 },
        ...(side === "both" ? [{ riotId: M1.riotId, sameTeam: false, champ: champ(n + 6), kills: 2, deaths: 6, assists: 4 }] : [])] };
  });
  const rec = () => { const g = int(3, 20), w = int(0, g); return { games: g, wins: w, losses: g - w }; };
  return { ddragon: DD, player: { riotId: full, otherNames: ["Old Mock Name#OCE1"] }, total: { both: 2, with: rec(), against: rec() },
    members: MEMBERS.slice(0, 3).map(m => ({ riotId: m.riotId, with: rec(), against: m.i === 2 ? { games: 0, wins: 0, losses: 0 } : rec() })), games };
}
const regularsAnswer = () => ({ people: OUTSIDERS.map((riotId, i) => ({ riotId, games: 30 - i * 4, with: { games: 20 - i * 3, wins: 11 - i, losses: 9 - 2 * i + i }, against: { games: i, wins: 0, losses: i } })) });

// The ACE web: members + outsiders and a link per pair with the days they played together (w) or against (x).
function webAnswer() {
  R = rng(99);
  const days = 60, nodes = [];
  MEMBERS.forEach((m, i) => nodes.push({ id: i, riotId: m.riotId, ace: true, member: m.id, games: int(80, 200), first: 0, last: days - 1, bridge: null,
    with: { games: 0, wins: 0, losses: 0 }, against: { games: 0, wins: 0, losses: 0 } }));
  for (let i = 0; i < 40; i++) {
    const g = int(1, 12), w = int(0, g);
    nodes.push({ id: 5 + i, riotId: `Outsider ${i + 1}#MOCK`, ace: false, member: null, games: g, first: int(0, 40), last: int(41, days - 1), bridge: i % 9 === 0 ? i % 5 : null,
      with: { games: g, wins: w, losses: g - w }, against: { games: i % 4, wins: 0, losses: i % 4 } });
  }
  const links = [];
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) { const w = range(int(5, 30)).map(() => int(0, days - 1)).sort((x, y) => x - y); links.push({ s: a, t: b, w, x: [], wins: Math.floor(w.length / 2) }); }
  for (let i = 0; i < 40; i++) { const w = range(int(1, 6)).map(() => int(0, days - 1)).sort((x, y) => x - y); links.push({ s: i % 5, t: 5 + i, w, x: i % 4 ? [] : [int(0, days - 1)], wins: Math.floor(w.length / 2) }); }
  return { version: 1, min: 1, since: NOW - days * DAY, days, games: 640, nodes, links };
}

// ---- Deadlock -------------------------------------------------------------------------------------------------
const DL_HEROES = [1, 2, 6, 7, 13, 15, 17, 25, 31, 35];
const dlTotals = (seed, games) => { R = rng(seed); const wins = int(Math.floor(games * 0.35), Math.ceil(games * 0.65));
  return { games, wins, kills: games * int(4, 9), deaths: games * int(3, 7), assists: games * int(6, 12), seconds: games * 1900, lastPlayed: NOW - int(1, 20) * DAY,
    winRate: 100 * wins / games, kda: round(rand(1.5, 4), 2), soulsPerMin: int(900, 1600), damagePerMin: int(700, 1600), accuracy: rand(0.4, 0.6) }; };
function deadlockAnswer() {
  const members = MEMBERS.map(m => ({ id: m.id, name: m.name, riotId: m.riotId, steamId: String(76561190000000000 + m.i),
    steam: { avatar: "https://avatars.steamstatic.com/mock.jpg", name: `${m.name.replace(/^ACE /, "")} (Steam)`, profile: "https://steamcommunity.com/id/mock" },
    rank: m.i === 4 ? null : { tier: 4 + m.i, subrank: 1 + m.i, name: `Arcanist ${1 + m.i}`, image: "https://assets-bucket.deadlock-api.com/assets-api-res/images/ranks/rank4/badge_sm.webp", badge: 40 + m.i },
    totals: dlTotals(hash(m.id), 40 + m.i * 20), heroes: DL_HEROES.slice(m.i, m.i + 4).map(h => ({ hero: h, ...dlTotals(hash(m.id) + h, 10 + h % 7) })) }));
  return { heroInfo: { 1: { name: "Infernus", icon: "https://assets-bucket.deadlock-api.com/assets-api-res/images/heroes/inferno_sm.webp", color: "#ff462d" } },
    members, clan: dlTotals(1, 300), heroes: DL_HEROES.map((h, i) => ({ hero: h, ...dlTotals(h, 50 - i * 4), players: 1 + (i % 5) })) };
}
const dlMatchId = n => String(41000000 + n);
function deadlockMember(id) {
  R = rng(hash("dl" + id));
  return { member: { withAce: MEMBERS.filter(m => m.id !== id).slice(0, 3).map(m => ({ member: m.id, games: int(3, 30), wins: int(1, 3) })),
    matches: range(26).map(n => ({ matchId: dlMatchId(n), won: n % 3 !== 0, hero: DL_HEROES[n % 10], start: NOW - n * 9000, seconds: int(1500, 2600), mode: n % 6 ? "Normal" : "Street Brawl",
      leftEarly: n === 9, kills: int(0, 14), deaths: int(0, 10), assists: int(0, 20), souls: int(18000, 50000), lastHits: int(80, 300), level: int(20, 34) })) } };
}
const DL_ITEMS = Object.fromEntries([[101, "Basic Magazine", "weapon"], [102, "Extra Health", "vitality"], [103, "Mystic Burst", "spirit"], [104, "Headshot Booster", "weapon"],
  [105, "Sprint Boots", "vitality"], [106, "Extra Charge", "spirit"], [201, "Fireball", null, "signature"], [202, "Flame Dash", null, "signature"], [203, "Afterburn", null, "signature"], [204, "Concussive Combustion", null, "ultimate"]]
  .map(([id, name, slot, abilityType]) => [id, { name, cost: slot ? 800 : undefined, img: "https://assets-bucket.deadlock-api.com/assets-api-res/images/items/mock.webp", slot, abilityType }]));
const deadlockBuilds = () => ({ heroInfo: {}, itemInfo: DL_ITEMS, matches: 50, pending: 3,
  heroes: DL_HEROES.slice(0, 3).map((hero, i) => ({ hero, games: 20 - i * 4, wins: 11 - i * 2, items: [101, 102, 103, 104, 105, 106].map((id, k) => ({ id, games: 4 + ((k * 3 + i) % 12), wins: 2 + ((k + i) % 7), buyAt: 120 + k * 240 })) })) });
function deadlockMatch(id) {
  R = rng(hash(id));
  const secs = 2100, clock = range(36).map(i => i * 60), players = range(12).map(slot => {
    const team = slot < 6 ? 0 : 1, curve = clock.map(t => Math.round(t * (14 + slot % 6) + int(0, 400)));
    return { slot, team, member: slot === 0 ? M0.id : slot === 2 ? M1.id : null, name: `Hidden ${slot}`, hero: DL_HEROES[slot % 10], kills: int(0, 12), deaths: int(0, 9), assists: int(0, 15),
      souls: curve.at(-1), lastHits: int(80, 280), denies: int(5, 30), damage: int(15000, 45000), objDamage: int(2000, 12000), healing: int(500, 9000), taken: int(15000, 40000),
      accuracy: rand(0.4, 0.6), level: int(20, 32), leftAt: slot === 11 ? 1800 : null, deathTimes: range(int(1, 5)).map(() => ({ t: int(100, secs) })), soulsCurve: curve,
      items: [101, 102, 103, 104, 105, 106].map((iid, k) => ({ id: iid, t: 90 + k * 280, soldAt: k === 0 ? 1500 : null, into: k === 0 ? 104 : null })),
      abilities: range(16).map(k => ({ id: 201 + (k % 4), t: 60 + k * 100 })) };
  });
  const teamSouls = [0, 1].map(t => clock.map((_, i) => players.filter(p => p.team === t).reduce((s, p) => s + p.soulsCurve[i], 0)));
  return { heroInfo: {}, itemInfo: DL_ITEMS, players,
    match: { id, seconds: secs, clock, teamSouls, midBoss: [{ t: 1700, team: 0 }], teams: ["Amber Hand", "Sapphire Flame"], winner: 0, mode: "Normal", start: NOW - 3 * 3600 } };
}

// ---- Valorant ------------------------------------------------------------------------------------------------
const AGENTS = ["Jett", "Sage", "Omen", "Sova", "Killjoy", "Raze"], VMAPS = ["Ascent", "Bind", "Haven", "Lotus", "Split"];
const valTier = t => t === 27 ? "Radiant" : `${["Iron", "Bronze", "Silver", "Gold", "Platinum", "Diamond", "Ascendant", "Immortal"][Math.floor((t - 3) / 3)]} ${(t - 3) % 3 + 1}`;
const valStat = (key, name, seed) => { R = rng(hash(name) + seed); const games = int(3, 60), wins = int(1, games);
  return { [key]: name, games, wins, winRate: 100 * wins / games, acs: int(150, 280), kd: rand(0.8, 1.4), kills: games * 16, deaths: games * 14, assists: games * 5, adr: int(100, 170), hsPct: rand(15, 30), lastPlayed: NOW - int(1, 30) * DAY }; };
const valTotals = seed => { const t = valStat("x", "tot" + seed, 1); return { ...t, losses: t.games - t.wins, draws: 1, fbPerRound: 0.12 }; };
function valorantBoard() {
  return { uniqueGames: 310, clan: valTotals("clan"),
    members: MEMBERS.map(m => { const tier = 9 + m.i * 2;
      return { id: m.id, name: m.name, riotId: m.riotId, valorantId: m.i === 3 ? "Sam Alt#VAL" : m.riotId, overlayRank: null, error: null,
        rank: m.i === 4 ? { tier: 0, gamesNeeded: 3 } : { tier, name: valTier(tier), rr: 40 + m.i * 10, elo: (tier - 3) * 100 + 40, leaderboard: m.i === 0 ? 1234 : null,
          peak: { tier: tier + 2, name: valTier(tier + 2), season: "e9a3" }, seasons: [{ season: "e9a2", tier, name: valTier(tier), games: 40, wins: 22 }, { season: "e9a3", tier: tier + 1, name: valTier(tier + 1), games: 30, wins: 15 }] },
        totals: valTotals(m.id), agents: AGENTS.slice(m.i, m.i + 3).map(a => valStat("agent", a, m.i)), rr: range(12).map(i => ({ elo: (tier - 3) * 100 + i * 9, tier })) }; }),
    agents: AGENTS.map(a => valStat("agent", a, 0)), maps: VMAPS.map(mp => ({ ...valStat("map", mp, 0), games: 12 })),
    together: [{ a: M0.id, b: M1.id, games: 20, wins: 12, losses: 8 }, { a: MEMBERS[2].id, b: MEMBERS[3].id, games: 6, wins: 2, losses: 4 }] };
}
const valMatchId = n => `aaaaaaaa-bbbb-cccc-dddd-${String(100000000000 + n)}`;
function valorantMember(id) {
  R = rng(hash("val" + id));
  return { member: {
    rrHistory: range(25).map(i => { const tier = 12 + Math.floor(i / 10); return { elo: (tier - 3) * 100 + (i * 13) % 100, tier, name: valTier(tier), rr: (i * 13) % 100, change: i % 3 ? 18 : -15, map: pick(VMAPS), at: NOW - (25 - i) * DAY }; }),
    agents: AGENTS.map(a => valStat("agent", a, 5)), maps: VMAPS.map(mp => valStat("map", mp, 5)),
    withAce: MEMBERS.filter(m => m.id !== id).slice(0, 2).map(m => ({ member: m.id, games: 9, wins: 5, losses: 4 })),
    matches: range(25).map(n => ({ matchId: valMatchId(n), won: n === 4 ? null : n % 3 ? 1 : 0, roundsWon: 13, roundsLost: 7 + (n % 5), queue: n === 6 ? "deathmatch" : n % 4 ? "competitive" : "unrated",
      queueName: n === 6 ? "Deathmatch" : n % 4 ? "Competitive" : "Unrated", agent: AGENTS[n % 6], agentId: null, map: VMAPS[n % 5], start: NOW - n * 20000,
      kills: int(5, 28), deaths: int(5, 20), assists: int(0, 10), acs: int(120, 320), adr: int(80, 190), hsPct: int(10, 35), withAce: n % 2 ? [M1.id] : [] })) } };
}
function valorantMatch(id) {
  R = rng(hash(id));
  const players = range(10).map(i => ({ team: i < 5 ? "Blue" : "Red", member: i === 0 ? M0.id : i === 1 ? M1.id : null, name: `Player${i}`, tag: "MOCK", agent: AGENTS[i % 6], agentId: null,
    tier: 10 + i, acs: int(120, 300), kills: int(5, 25), deaths: int(5, 20), assists: int(0, 9), kast: int(55, 85), adr: int(90, 180), hsPct: int(10, 35), firstBloods: int(0, 4),
    firstDeaths: int(0, 4), multi: { 3: int(0, 2), 4: i === 0 ? 1 : 0 }, clutches: { won: i === 0 ? 1 : 0, tried: 2 }, party: i < 2 ? "p1" : null }));
  const types = ["Pistol", "Eco", "Semi-buy", "Full buy", "Full buy"];
  const rounds = range(20).map(r => {
    const kills = range(int(3, 8)).map(k => { const killer = int(0, 9), victim = (killer + 5) % 10; return { t: 8000 + k * 9000, k: killer, v: victim, at: [int(-4000, 4000), int(-4000, 4000)],
      pos: range(10).map(p => [p, int(-4000, 4000), int(-4000, 4000), rand(0, 6.2)]), w: "Vandal", wid: null }; });
    const planted = r % 2 === 0;
    return { n: r + 1, win: r % 3 ? "Blue" : "Red", end: planted ? "Detonate" : "Elimination", ceremony: r === 5 ? "Clutch" : null, atk: r < 12 ? "Red" : "Blue",
      buy: { Blue: { type: types[r % 5], value: 1000 + (r % 5) * 4000, bank: 2000 }, Red: { type: types[(r + 2) % 5], value: 800 + ((r + 2) % 5) * 4000, bank: 1500 } },
      kills, plant: planted ? { t: 40000, at: [500, 500], site: "A", by: 7, pos: range(10).map(p => [p, int(-3000, 3000), int(-3000, 3000), 0]) } : null,
      defuse: null, clutch: r === 5 ? { p: 0, vs: 2 } : null, best: r === 3 ? { p: 0, kills: 4 } : null };
  });
  return { match: { id, map: "Ascent", mapId: "7eaecc1b-4337-bbf6-6ab9-04b8f06b3319", queueName: "Competitive", start: NOW - 3 * 3600, minutes: 38, season: "e9a3", half: 12,
    players, teams: [{ team: "Blue", rounds: 13 }, { team: "Red", rounds: 7 }], rounds } };
}
const best = n => ({ kind: n % 3 ? "4k" : "Ace", match: valMatchId(n), round: 3 + n, map: VMAPS[n % 5], won: n % 2 === 0, start: NOW - n * DAY, member: MEMBERS[n % 5].id });
const valRounds = () => ({ pending: 2, highlights: range(5).map(best) });
const rate = (rounds, won) => ({ rounds, won, winRate: 100 * won / rounds });
const valRoundHabits = () => ({ pending: 1, habits: { matches: 18, all: { rounds: 380 }, kast: 71, pistol: rate(36, 19), attack: rate(190, 92), defence: rate(190, 101), firstBlood: rate(50, 38),
  firstDeath: rate(44, 12), postPlant: rate(60, 41), retake: rate(30, 9), clutchTotals: { won: 6, tried: 21 }, clutches: { "1v1": 4, "1v2": 2 }, multi: { 5: 1, 4: 3, 3: 14 }, ecoUpsets: 3,
  teamFirstBlood: rate(180, 120), buys: { Eco: { rounds: 50, winRate: 22 }, "Full buy": { rounds: 200, winRate: 55 } }, weapons: [{ weapon: "Vandal", kills: 210 }, { weapon: "Sheriff", kills: 40 }],
  sites: { Ascent: { A: rate(20, 12), B: rate(15, 7) } }, best: range(2).map(best) } });

// valorant-api.com: just enough for the pictures and the replay's map transform.
const valApi = {
  "/v1/agents": AGENTS.map((a, i) => ({ uuid: `agent-${i}`, displayName: a, displayIcon: `https://media.valorant-api.com/agents/${i}/displayicon.png` })),
  "/v1/maps": VMAPS.map((m, i) => ({ uuid: i === 0 ? "7eaecc1b-4337-bbf6-6ab9-04b8f06b3319" : `map-${i}`, displayName: m, displayIcon: `https://media.valorant-api.com/maps/${i}/displayicon.png`,
    listViewIcon: `https://media.valorant-api.com/maps/${i}/listviewicon.png`, xMultiplier: 0.00007, yMultiplier: -0.00007, xScalarToAdd: 0.5, yScalarToAdd: 0.5 })),
  "/v1/competitivetiers": [{ tiers: range(28).map(tier => ({ tier, smallIcon: `https://media.valorant-api.com/competitivetiers/x/${tier}/smallicon.png` })) }],
  "/v1/weapons": [{ uuid: "vandal", displayIcon: "https://media.valorant-api.com/weapons/vandal/displayicon.png" }],
};

// ---- Clash of Clans ------------------------------------------------------------------------------------------
const league = { name: "Legend League", icon: "https://api-assets.clashofclans.com/leagues/72/mock.png" };
const cocStats = () => ({ attacks: int(4, 40), stars: int(10, 90), avgStars: round(rand(1.6, 2.8), 2), triples: int(1, 20), tripleRate: int(10, 70), avgDestruction: rand(60, 95), hitUp: int(0, 5), hitDown: int(0, 5), missed: int(0, 2) });
const cocWar = (n, kind = "war") => ({ id: `war-${n}`, kind, state: n === 0 ? "inWar" : "warEnded", result: n === 0 ? null : n % 3 ? "win" : "loss", summaryOnly: n === 9,
  opponent: { name: `Mock Clan ${n}`, badge: "https://api-assets.clashofclans.com/badges/70/mock.png", stars: 20 + n, destruction: 70 + n }, clan: { stars: 25 + (n % 4), destruction: 80, attacks: 18 },
  teamSize: 15, attacksPerMember: kind === "cwl" ? 1 : 2, start: NOW - n * 3 * DAY - DAY, end: n === 0 ? NOW + 5 * 3600 : NOW - n * 3 * DAY });
function cocAnswer() {
  R = rng(5);
  const accounts = m => [{ tag: `#MOCK${m.i}`, name: m.name.replace(/^ACE /, ""), th: 14 + (m.i % 3), trophies: int(3000, 5200), warStars: int(300, 1500), donations: int(100, 3000), role: m.i ? "member" : "leader", league },
    ...(m.i === 1 ? [{ tag: "#MOCKALT", name: "Dummy Alt", th: 9, trophies: 1800, warStars: 50, donations: 20, role: "member", league: null }] : [])];
  return {
    clan: { name: "ACE Mock Clan", tag: "#ACEMOCK", badge: "https://api-assets.clashofclans.com/badges/200/mock.png", level: 14, members: 31, description: "A made-up clan for tests",
      warWins: 120, warLosses: 40, warTies: 3, warStreak: 4, warLeague: "Crystal League I", capitalHall: 8, capitalLeague: "Master League II", warLogPublic: true,
      roster: range(12).map(i => ({ name: i < 5 ? MEMBERS[i].name.replace(/^ACE /, "") : `Clanmate ${i}`, member: i < 5 ? MEMBERS[i].id : null, role: i ? "member" : "leader", th: 12 + (i % 4), league, trophies: 4000 - i * 100, donations: 500 - i * 20, received: 300 })) },
    members: MEMBERS.map(m => ({ id: m.id, name: m.name, accounts: accounts(m), war: cocStats(), cwl: cocStats(), raidLoot: int(5000, 30000) })),
    wars: [...range(10).map(n => cocWar(n)), cocWar(20, "cwl"), cocWar(21, "cwl")],
    cwl: [{ season: "2026-12", state: "ended", rounds: 7, wars: ["war-20", "war-21"],
      standings: range(8).map(i => ({ name: i ? `Mock Rival ${i}` : "ACE Mock Clan", ace: i === 0, badge: "https://api-assets.clashofclans.com/badges/70/mock.png", stars: 150 - i * 10, wins: 6 - (i % 6), losses: i % 6, ties: 0, destruction: 1800 - i * 50 })) }],
    raids: range(3).map(i => ({ start: NOW - (i * 7 + 3) * DAY, end: NOW - (i * 7) * DAY, state: i ? "ended" : "ongoing", loot: 40000 - i * 3000, attacks: 120, districts: 30, offensiveReward: 900, defensiveReward: 300,
      members: MEMBERS.map(m => ({ tag: `#MOCK${m.i}`, name: m.name.replace(/^ACE /, ""), member: m.id, loot: 3000 + m.i * 400, attacks: 5 + (m.i % 2), limit: 6 })) })),
  };
}
function cocWarAnswer(id) {
  const w = cocWar(+String(id).replace(/\D/g, "") || 1);
  const side = (name, ace) => ({ name, badge: w.opponent.badge, attacks: 20, destruction: 81.5, stars: 30,
    members: range(15).map(i => ({ position: i + 1, th: 15 - Math.floor(i / 4), name: ace && i < 5 ? MEMBERS[i].name.replace(/^ACE /, "") : `Warrior ${i + 1}`, member: ace && i < 5 ? MEMBERS[i].id : null,
      attacks: i === 14 ? [] : range(i % 2 ? 1 : 2).map(k => ({ stars: (i + k) % 4, destruction: 60 + i * 2, targetPosition: (i + k) % 15 + 1, targetName: `Target ${i}`, targetTh: 14 })), defenses: i % 3, bestDefense: 2 })) });
  return { war: { ...w, state: "warEnded", result: "win", clan: side("ACE Mock Clan", true), opponent: side(w.opponent.name, false) } };
}
function cocMember(id) {
  const m = MEMBERS.find(x => x.id === id) || M0;
  const units = (names, max) => names.map((name, i) => ({ name, level: Math.max(1, max - i), max }));
  const acc = (name, th) => ({ tag: `#MOCK${m.i}${th}`, name, th, exp: 220, clan: { name: "ACE Mock Clan" }, role: "member", warPreference: "in", league, trophies: 4800, bestTrophies: 5400, warStars: 1100,
    donations: 1400, received: 900, capital: 820000, war: { attacks: 30, avgStars: 2.4, tripleRate: 51, missed: 1 }, cwl: { attacks: 14, avgStars: 2.6, missed: 0 },
    warAttacks: range(8).map(i => ({ war: `war-${i + 1}`, opponent: `Mock Clan ${i + 1}`, kind: i % 4 ? "war" : "cwl", start: NOW - i * 3 * DAY, missed: i === 5, stars: i % 4, destruction: 70 + i * 3,
      targetPosition: i + 1, targetTh: th + (i % 3) - 1, th, seconds: 160 + i })),
    history: range(30).map(i => ({ day: new Date((NOW - (30 - i) * DAY) * 1000).toISOString().slice(0, 10), trophies: 4500 + i * 10 })),
    heroes: units(["Barbarian King", "Archer Queen", "Grand Warden"], 90).map(h => ({ ...h, equipment: [{ name: "Giant Gauntlet", level: 18 }] })),
    equipment: units(["Giant Gauntlet", "Rage Vial"], 27), troops: units(["Barbarian", "Archer", "Giant", "Wizard"], 11), spells: units(["Lightning", "Heal", "Rage"], 11),
    sieges: units(["Wall Wrecker"], 5), pets: units(["L.A.S.S.I"], 15), superTroops: units(["Super Barbarian"], 11),
    raids: range(2).map(i => ({ start: NOW - (i * 7 + 3) * DAY, end: NOW - i * 7 * DAY, loot: 3400, attacks: 6, limit: 6 })),
    builderHall: 10, builderTrophies: 4200, builderHeroes: units(["Battle Machine"], 35), builderTroops: units(["Raged Barbarian"], 20) });
  return { member: { accounts: m.i === 1 ? [acc("Dummy", 16), acc("Dummy Alt", 9)] : [acc(m.name.replace(/^ACE /, ""), 15)] } };
}

// ---- Clash Royale --------------------------------------------------------------------------------------------
const CR_CARDS = Object.fromEntries(["Knight", "Archers", "Fireball", "Hog Rider", "Musketeer", "Valkyrie", "The Log", "Skeletons", "P.E.K.K.A", "Mega Knight"].map((name, i) =>
  [26000000 + i, { name, icon: `https://api-assets.clashroyale.com/cards/300/mock${i}.png`, evoIcon: i < 2 ? `https://api-assets.clashroyale.com/cards/300/evo${i}.png` : null,
    rarity: ["common", "common", "rare", "rare", "rare", "epic", "legendary", "common", "epic", "legendary"][i], elixir: [3, 3, 4, 4, 4, 4, 2, 1, 7, 7][i], maxEvo: i < 2 ? 1 : 0 }]));
const crIds = Object.keys(CR_CARDS).map(Number);
const crDeck = s => range(8).map(i => ({ id: crIds[(i + s) % 10], lvl: 12 + (i % 4), evo: i === 0 }));
function crAnswer() {
  return { cards: CR_CARDS, maxLevel: 16,
    members: MEMBERS.map(m => ({ id: m.id, name: m.name, tag: `#CRMOCK${m.i}`,
      player: { name: m.name.replace(/^ACE /, ""), expLevel: 50 + m.i, arena: { name: "Legendary Arena" }, trophies: 7000 + m.i * 300, bestTrophies: 8000 + m.i * 200, cardsMaxed: 20 + m.i,
        cardsTotal: 120, currentDeck: crDeck(m.i), wins: 3000, losses: 2600, threeCrownWins: 900, pol: { league: 6, trophies: 2100 }, bestPol: { league: 7 }, clan: { name: "ACE Mock Royale" } },
      saved: { battles: 120 + m.i * 10, wins: 64 + m.i * 4, lastBattle: NOW - 3600 * (m.i + 1), firstSaved: NOW - 90 * DAY } })),
    clan: { battles: 700, wins: 360, cards: crIds.map((id, i) => ({ id, games: 200 - i * 12, wins: 100 - i * 5, players: 1 + (i % 5) })),
      types: [{ label: "Ladder", games: 400, wins: 210, threeCrowns: 80 }, { label: "2v2", games: 120, wins: 70, threeCrowns: 20 }, { label: "Challenge", games: 60, wins: 30 }] } };
}
function crMember(id) {
  return { member: {
    trophyHistory: range(40).map(i => [NOW - (40 - i) * 6 * 3600, 7000 + Math.round(Math.sin(i / 4) * 80) + i * 3]),
    types: [{ label: "Ladder", games: 80, wins: 44, threeCrowns: 12 }, { label: "2v2", games: 30, wins: 17, threeCrowns: 4 }],
    war: { fame: 2400, clan: "ACE Mock Royale", clanRank: 2, clans: 5, decksUsed: 12, decksUsedToday: 3, boatAttacks: 1, battles: { games: 12, wins: 7 } },
    decks: [{ cards: crDeck(0).map(c => c.id), wins: 9, games: 14, last: NOW - DAY }, { cards: crDeck(3).map(c => c.id), wins: 3, games: 6, last: NOW - 5 * DAY }],
    cardStats: crIds.map((cid, i) => ({ id: cid, games: 50 - i * 3, wins: 26 - i, last: NOW - i * 3600 })),
    withAce: [{ member: M1.id, games: 8, wins: 5 }], vsAce: [{ member: MEMBERS[2].id, games: 3, wins: 1 }],
    collection: crIds.map((cid, i) => ({ id: cid, lvl: 11 + (i % 6), evo: i === 0, hero: i === 9 })),
    battles: range(30).map(i => ({ draw: i === 7, won: i % 3 !== 0, trophyChange: i % 3 ? 30 : -28, label: i % 5 ? "Ladder" : "2v2", mode: "Ladder", time: NOW - i * 3600, crowns: i % 4, oppCrowns: (i + 1) % 3,
      deck: crDeck(i), mates: i % 5 ? [] : [{ member: M1.id, name: "Dummy" }], opp: [{ name: `Opponent ${i}`, member: i === 3 ? MEMBERS[2].id : null, clan: "Some Clan", cards: crDeck(i + 4) }] })),
  } };
}

// ---- Chess.com -----------------------------------------------------------------------------------------------
const chessPlayers = () => ({ players: MEMBERS.map(m => ({ name: m.name, chesscom: m.chesscom })) });
const chessUser = u => /^[a-z0-9_-]{3,25}$/.test(u) && !/^nosuch/.test(u);
const chessProfile = u => ({ username: u, avatar: "https://images.chesscomfiles.com/uploads/v1/user/mock.jpg", last_online: NOW - 3600, joined: NOW - 900 * DAY, title: u === M0.chesscom ? "CM" : undefined,
  country: "https://api.chess.com/pub/country/AU", url: `https://www.chess.com/member/${u}` });
const tcStat = (s, base) => ({ last: { rating: base + (s % 200), date: NOW - DAY }, best: { rating: base + 250 }, record: { win: 120 + s % 50, loss: 100, draw: 12 } });
const chessStats = u => { const s = hash(u); return { chess_rapid: tcStat(s, 1100), chess_blitz: tcStat(s >> 3, 900), chess_bullet: tcStat(s >> 5, 800), chess_daily: tcStat(s >> 7, 1000),
  chess960_daily: { last: { rating: 1050 } }, tactics: { highest: { rating: 1800 + s % 400 } }, puzzle_rush: { best: { score: 21 + s % 10 } }, fide: 0 }; };
// Archives: the last three months. Each month: 12 games, some against other "ACE" members so head to head fills in.
function chessMonths() { const out = []; const d = new Date(); for (let i = 2; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push(`${x.getUTCFullYear()}/${String(x.getUTCMonth() + 1).padStart(2, "0")}`); } return out; }
function chessGames(u, ym) {
  const [y, mo] = ym.split("/").map(Number), start = Date.UTC(y, mo - 1, 2) / 1000;
  R = rng(hash(u + ym));
  const others = MEMBERS.map(m => m.chesscom).filter(x => x !== u);
  const OPEN = ["Sicilian-Defense-Najdorf-Variation-6.Bg5", "Italian-Game-Two-Knights-Defense", "Queens-Gambit-Declined", "French-Defense-Advance-Variation", "Caro-Kann-Defense"];
  return { games: range(12).map(i => {
    const white = i % 2 === 0, tc = ["rapid", "blitz", "bullet", "daily"][i % 4], res = ["win", "checkmated", "resigned", "timeout", "agreed"][int(0, 4)];
    const me = { username: u, rating: 1000 + int(0, 300), result: res }, op = { username: i % 3 === 0 ? others[i % others.length] : `stranger${i}`, rating: 1000 + int(0, 300),
      result: res === "win" ? pick(["checkmated", "resigned", "timeout"]) : res === "agreed" ? "agreed" : "win" };
    return { white: white ? me : op, black: white ? op : me, end_time: Math.min(NOW - 60, start + i * 2 * DAY + int(0, 3600)), rules: "chess", time_class: tc,
      time_control: tc === "daily" ? "1/86400" : tc === "rapid" ? "600" : tc === "blitz" ? "180+2" : "60", rated: i !== 5,
      eco: `https://www.chess.com/openings/${OPEN[i % 5]}`, url: `https://www.chess.com/game/live/${hash(u + ym + i)}`, accuracies: i % 2 ? { white: 81.2, black: 77.5 } : undefined };
  }) };
}

// ---- The relay (forms, visits, hourly stats copy) -------------------------------------------------------------
// The relay's /snapshot/<group> copy of the main stats, used by /stats when the PC is off.
function snapshot(group) {
  const paths = {};
  if (group === "clan") { paths["/v1/members"] = membersAnswer(); paths["/v1/stats?queue=sr"] = clanStats("sr"); }
  else if (group.startsWith("m-")) {
    const id = group.slice(2);
    if (!MEMBERS.some(m => m.id === id)) return null;
    paths[`/v1/members/${id}/stats?queue=sr`] = playerStats(id, "sr");
    paths[`/v1/members/${id}/year`] = yearAnswer(id);
    paths[`/v1/members/${id}/games?queue=sr&offset=0&limit=25`] = gamesAnswer(id, new URLSearchParams("offset=0&limit=25"));
  } else return null;
  return { at: NOW - 40 * 60, data: { at: NOW - 40 * 60, paths } };
}

// The daily saved copy the clan PC uploads to the stats-data branch (G:\AceClan\tools\stats_copy.py), read by
// shared/copy.js from raw.githubusercontent.com when the PC is off. Same paths the PC job collects, answered from
// the mock RIOT API; files are named by their place in the list (the real job uses a hash, the pages don't care).
const COPY_HOST = "raw.githubusercontent.com", COPY_DIR = "/ACE-Mario/Aceclan.Website/stats-data/";
function copyPaths() {
  const ps = ["/players", "/v1/deadlock", "/v1/stats", "/v1/members", "/v1/challenges", "/combos", "/v1/played-with/regulars",
    "/v1/played-with/web", "/v1/players", "/v1/valorant/rounds", "/v1/coc", "/v1/clashroyale"];
  for (const h of homePlayers().filter(x => x.games.includes("league"))) ps.push("/player/" + encodeURIComponent(h.rid));
  for (const mode of ["standard", "competitive", "unrated", "swiftplay", "all"]) ps.push(`/v1/valorant?mode=${mode}`);
  for (const m of MEMBERS) {
    for (const q of ["sr", "ranked", "normal", "aram", "all", "arena"]) {
      ps.push(`/v1/members/${m.id}/stats?queue=${q}`, `/v1/members/${m.id}/games?queue=${q}&offset=0&limit=25`);
      if (m.i === 0) ps.push(`/v1/stats?queue=${q}`);
    }
    ps.push(`/v1/members/${m.id}/projection`, `/v1/members/${m.id}/year`);
    for (const mode of ["standard", "competitive", "unrated", "swiftplay", "all"]) ps.push(`/v1/valorant/${m.id}?mode=${mode}`);
    ps.push(`/v1/valorant/rounds/${m.id}`, `/v1/deadlock/${m.id}`, `/v1/deadlock/builds/${m.id}`, `/v1/coc/${m.id}`, `/v1/clashroyale/${m.id}`);
  }
  return ps;
}
function copyFile(pathname) {
  const ps = copyPaths();
  if (pathname === COPY_DIR + "index.json") return { at: NOW - 9 * 3600, paths: Object.fromEntries(ps.map((x, i) => [x, `d/${i}.json`])) };
  const m = pathname.match(/\/d\/(\d+)\.json$/);
  if (!m || !ps[+m[1]]) return undefined;
  const u = new URL("http://x" + ps[+m[1]]);
  return riot(u.pathname, u.searchParams, "GET");
}

// ---- The router ----------------------------------------------------------------------------------------------
// The RIOT API on the clan PC: path (+ query) -> answer. Returns undefined for a path the PC doesn't have (-> 404).
function riot(p, q, method) {
  let m;
  const dec = decodeURIComponent;
  if (p === "/players") return homePlayersAnswer();
  if ((m = p.match(/^\/player\/(.+)$/))) return homeProfile(dec(m[1]));
  if ((m = p.match(/^\/someone\/([^/]+)\/(\d+)$/))) return homeProfile(OUTSIDERS[+m[2] % 5], true);
  if ((m = p.match(/^\/live\/([^/]+)\/(.+)$/))) return homeProfile(`${dec(m[2])}#LIVE`, true);
  if (p === "/live") return homeLive();
  if ((m = p.match(/^\/match\/(.+)$/))) return homeScoreboard(dec(m[1]));
  if ((m = p.match(/^\/matches\/(.+)$/))) { const off = +(q.get("offset") || 0); return { matches: range(20).map(n => homeMatch(dec(m[1]), off + n)), more: off < 40, busy: false }; }
  if ((m = p.match(/^\/playtime\/(.+)$/))) { const n = +(q.get("games") || 100); return { seconds: n * 1850, games: n, counted: n, missing: 0, queued: 0, asked: q.get("games") ? n : null, since: NOW - 200 * DAY }; }
  if ((m = p.match(/^\/update\/(.+)$/)) && method === "POST") return { queued: false };
  if (p === "/combos") return combosAnswer();
  if (p === "/v1/members") return membersAnswer();
  if (p === "/v1/players") return chessPlayers();
  if (p === "/v1/stats") return clanStats(q.get("queue") || "sr");
  if (p === "/v1/challenges") return challengesAnswer();
  if ((m = p.match(/^\/v1\/members\/([^/]+)\/stats$/))) return playerStats(dec(m[1]), q.get("queue") || "sr");
  if ((m = p.match(/^\/v1\/members\/([^/]+)\/games$/))) return gamesAnswer(dec(m[1]), q);
  if ((m = p.match(/^\/v1\/members\/([^/]+)\/champions\/(\d+)$/))) return champAnswer(dec(m[1]), m[2]);
  if ((m = p.match(/^\/v1\/members\/([^/]+)\/year$/))) return yearAnswer(dec(m[1]), q.get("year"));
  if ((m = p.match(/^\/v1\/members\/([^/]+)\/live$/))) return dec(m[1]) === M0.id ? liveAnswer() : { inGame: false };
  if ((m = p.match(/^\/v1\/members\/([^/]+)\/projection$/))) return projectionAnswer();
  if ((m = p.match(/^\/v1\/matches\/([^/]+)\/replay$/))) return replayAnswer(dec(m[1]));
  if ((m = p.match(/^\/v1\/compare\/([^/]+)\/([^/]+)$/))) return compareAnswer(dec(m[1]), dec(m[2]));
  if (p === "/v1/played-with") return playedWithAnswer(q.get("riotId") || "");
  if (p === "/v1/played-with/regulars") return regularsAnswer();
  if (p === "/v1/played-with/web") return webAnswer();
  if (p === "/v1/deadlock") return deadlockAnswer();
  if ((m = p.match(/^\/v1\/deadlock\/builds\/(.+)$/))) return deadlockBuilds();
  if ((m = p.match(/^\/v1\/deadlock\/match\/(.+)$/))) return deadlockMatch(dec(m[1]));
  if ((m = p.match(/^\/v1\/deadlock\/(.+)$/))) return deadlockMember(dec(m[1]));
  if (p === "/v1/valorant") return valorantBoard();
  if (p === "/v1/valorant/rounds") return valRounds();
  if ((m = p.match(/^\/v1\/valorant\/rounds\/(.+)$/))) return valRoundHabits();
  if ((m = p.match(/^\/v1\/valorant\/match\/(.+)$/))) return valorantMatch(dec(m[1]));
  if ((m = p.match(/^\/v1\/valorant\/(.+)$/))) return valorantMember(dec(m[1]));
  if (p === "/v1/coc") return cocAnswer();
  if ((m = p.match(/^\/v1\/coc\/war\/(.+)$/))) return cocWarAnswer(dec(m[1]));
  if ((m = p.match(/^\/v1\/coc\/(.+)$/))) return cocMember(dec(m[1]));
  if (p === "/v1/clashroyale") return crAnswer();
  if ((m = p.match(/^\/v1\/clashroyale\/(.+)$/))) return crMember(dec(m[1]));
  return undefined;
}

// api.chess.com/pub/...: profile, stats, archives, a month of games.
function chess(p) {
  let m;
  if ((m = p.match(/^\/pub\/player\/([^/]+)$/))) return chessUser(m[1]) ? chessProfile(m[1]) : undefined;
  if ((m = p.match(/^\/pub\/player\/([^/]+)\/stats$/))) return chessUser(m[1]) ? chessStats(m[1]) : undefined;
  if ((m = p.match(/^\/pub\/player\/([^/]+)\/games\/archives$/))) return { archives: chessMonths().map(x => `https://api.chess.com/pub/player/${m[1]}/games/${x}`) };
  if ((m = p.match(/^\/pub\/player\/([^/]+)\/games\/(\d{4}\/\d{2})$/))) return chessGames(m[1], m[2]);
  return undefined;
}

// A small grey square for every picture (champion icons, agents, avatars...), so screenshots show where they go.
const PIC = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="8" fill="#3a3550"/><text x="32" y="38" font-size="14" text-anchor="middle" fill="#9d97b8" font-family="sans-serif">img</text></svg>`;

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
const json = (route, body, status = 200) => route.fulfill({ status, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(body) });

// Hooks every request of a Playwright browser context. base = the local static server the pages come from.
async function route(context, { offline = false, games = "all-on", base = "http://localhost:8791", copy = false, relay = true } = {}) {
  const log = { blocked: [], posted: [], riot: [] };
  const site = new URL(base).host;
  await context.route("**/*", async r => {
    const req = r.request(), url = new URL(req.url()), host = url.host, method = req.method();
    if (method === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    // The site itself: served by the local http.server, except games.json when every game should be on, and a
    // missing page, which gets 404.html like GitHub Pages does (python's http.server has its own plain 404 page).
    if (host === site) {
      if (url.pathname === "/games.json" && games === "all-on") {
        const g = JSON.parse(fs.readFileSync(path.join(ROOT, "games.json"), "utf8"));
        g.games.forEach(x => { x.on = true; });
        return json(r, g);
      }
      const file = path.join(ROOT, decodeURIComponent(url.pathname));
      const exists = file.startsWith(ROOT) && fs.existsSync(file) && (fs.statSync(file).isFile() || fs.existsSync(path.join(file, "index.html")));
      if (!exists && req.resourceType() === "document")
        return r.fulfill({ status: 404, headers: { "content-type": "text/html" }, body: fs.readFileSync(path.join(ROOT, "404.html")) });
      return r.continue();
    }
    // Pictures from anywhere: a placeholder (never fetched for real).
    if (req.resourceType() === "image") return r.fulfill({ status: 200, headers: { ...CORS, "content-type": "image/svg+xml" }, body: PIC });
    // The RIOT API on the clan PC.
    if (host === "localhost:5080" || host === "riot.aceclan.lol") {
      log.riot.push(`${method} ${url.pathname}${url.search}`);
      // Off: the Cloudflare tunnel answers with its own HTML error page, not JSON.
      if (offline) return r.fulfill({ status: 503, headers: { ...CORS, "content-type": "text/html" }, body: "<html><body><h1>503: the clan PC is off (mock)</h1></body></html>" });
      const body = riot(url.pathname, url.searchParams, method);
      return body === undefined ? json(r, { error: "Not found" }, 404) : json(r, body);
    }
    // The Cloudflare relay: forms and visits answered here (never sent on), the stats snapshot from the mock data.
    if (host === "127.0.0.1:8787" || host === "ace-relay.declangrigg7.workers.dev") {
      if (url.pathname === "/visits") return json(r, { count: 4242 });
      if (method === "POST") { log.posted.push({ path: url.pathname, body: req.postData() }); return json(r, { ok: true }); }
      const sm = relay && url.pathname.match(/^\/snapshot\/(.+)$/);
      if (sm) { const s = snapshot(decodeURIComponent(sm[1])); return s ? json(r, s) : json(r, { error: "no copy" }, 404); }
      return json(r, { error: "Not found" }, 404);
    }
    // The daily copy on GitHub: only with copy: true (otherwise it "isn't there yet", like before the first upload).
    if (host === COPY_HOST && url.pathname.startsWith(COPY_DIR)) {
      const body = copy ? copyFile(url.pathname) : undefined;
      return body === undefined ? r.fulfill({ status: 404, headers: CORS, body: "404: Not Found" }) : json(r, body);
    }
    if (host === "api.chess.com") { const body = chess(url.pathname); return body === undefined ? json(r, { message: "not found" }, 404) : json(r, body); }
    if (host === "valorant-api.com") { const d = valApi[url.pathname]; return d ? json(r, { status: 200, data: d }) : json(r, { status: 404 }, 404); }
    if (host === "hypixel.aceclan.lol" && url.pathname === "/mod/latest.json")
      return json(r, { version: "9.9.9-mock", file: "aceclan-mock.jar", builds: { "26.1": { file: "aceclan-mock-26.1.jar" }, "26.2": { file: "aceclan-mock-26.2.jar" } } });
    // Anything else would leave the machine: stop it and note it.
    log.blocked.push(`${method} ${req.url().slice(0, 140)}`);
    return r.abort("blockedbyclient");
  });
  return log;
}

module.exports = { route, copyPaths, MEMBERS, CHAMPS, OUTSIDERS, matchId, dlMatchId, valMatchId, homePlayers, riot, snapshot };

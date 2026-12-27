// ACE Clan form relay (Cloudflare Worker).
// The website posts tier lists and applications here; this forwards them to Discord.
// The webhook links live in the Worker's secrets (TIERLIST_WEBHOOK, APPLY_WEBHOOK),
// never in the public website code.
// It also keeps the site's visit count in a KV namespace bound as STATS.
//
// Stats copy for when the clan PC is off: once an hour (Cron Trigger "0 * * * *") the Worker asks the
// RIOT API for /v1/snapshot, a list of stat groups ("clan", "m-<member>") with a hash each, and copies
// the groups that changed into KV (snap:<group>). aceclan.lol/stats reads GET /snapshot/<group> when
// riot.aceclan.lol can't be reached. If the PC is off the cron just fails and the last copy stays.
//
// Routes:
//   GET  /snapshot/<group>   last hourly copy of a stats group (stats page fallback)
//   GET  /visits             read the visit count;  POST /visits  add one (site origins only)
//   POST /tierlist           tier list maker -> Discord (TIERLIST_WEBHOOK)
//   POST /apply              Apply form      -> Discord (APPLY_WEBHOOK)
//
// Map of this file: settings, CORS + JSON replies, rate limits (per instance, then shared in KV),
// input cleaning + the two Discord embeds, the hourly snapshot copy + serving it, then the request router.
// Changes here don't deploy with the site: the person pastes this file into Cloudflare.

// ---- settings ----

const ALLOWED_ORIGINS = ["https://aceclan.lol", "https://www.aceclan.lol", "http://127.0.0.1:8765"];
const TIERS = ["S", "A", "B", "C", "D"];
const GAMES = ["Valorant", "League"];
const LIMIT = 5;               // max submissions per visitor...
const WINDOW_MS = 60 * 60 * 1000; // ...per hour
const DAILY_LIMIT = 60;        // max form posts to Discord per day, from everyone together
const recent = new Map();     // ip -> times of their recent posts (this instance only)
const SNAPSHOT_SOURCE = "https://riot.aceclan.lol/v1/snapshot";
const GROUP = /^[a-z0-9-]{1,48}$/;
const MAX_GROUPS = 60;
const MAX_GROUP_BYTES = 20 * 1024 * 1024; // KV's limit is 25 MiB per value

// ---- replies ----

// CORS headers: echo the caller's origin if it's one of ours (browsers need an exact match), else the main site.
function cors(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

// A small JSON answer {message, ...extra} with CORS headers, used for every non-snapshot reply.
function reply(origin, status, message, extra = {}) {
  return new Response(JSON.stringify({ message, ...extra }), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json" },
  });
}

// ---- rate limits ----

// Quick per-instance limit: true once this visitor has posted more than LIMIT times in the last hour.
// Counts the attempt too, so hammering the button keeps you blocked.
function tooMany(ip) {
  const now = Date.now();
  if (recent.size > 5000) {                       // forget old visitors so the map can't grow forever
    for (const [k, v] of recent) if (!v.some(t => now - t < WINDOW_MS)) recent.delete(k);
  }
  const hits = (recent.get(ip) || []).filter(t => now - t < WINDOW_MS);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > LIMIT;
}

// The in-memory limit above only covers one Cloudflare instance, and Cloudflare runs many,
// so form posts are also counted in KV (STATS) per visitor per hour and for everyone per day.
// Only allowed posts write to KV, so a spammer can't use up the KV write quota.
async function tooManyShared(env, ip) {
  if (!env.STATS) return false;
  try {
    const hour = Math.floor(Date.now() / WINDOW_MS);
    const day = new Date().toISOString().slice(0, 10);
    const ipKey = `rl:${ip}:${hour}`, dayKey = `rl-day:${day}`;
    const [ipCount, dayCount] = (await Promise.all([env.STATS.get(ipKey), env.STATS.get(dayKey)]))
      .map(v => parseInt(v, 10) || 0);
    if (ipCount >= LIMIT || dayCount >= DAILY_LIMIT) return true;
    await Promise.all([
      env.STATS.put(ipKey, String(ipCount + 1), { expirationTtl: 2 * 60 * 60 }),
      env.STATS.put(dayKey, String(dayCount + 1), { expirationTtl: 2 * 24 * 60 * 60 }),
    ]);
  } catch {}                                       // KV trouble shouldn't block the forms
  return false;
}

// ---- cleaning what visitors send, and building the Discord messages ----

const webhookSet = url => typeof url === "string" && url.startsWith("https://");
// Trim, drop control characters, cap length, and never allow an empty Discord field ("-" instead).
const clean = (value, max) => {
  let s = String(value ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (s.length > max) {                           // cut to max without splitting an emoji in half
    let out = "";
    for (const ch of s) { if (out.length + ch.length > max) break; out += ch; }
    s = out;
  }
  return s || "-";
};
// Strings only (no objects that turn into "[object Object]"), each one short.
const names = list => (Array.isArray(list) ? list : [])
  .filter(n => typeof n === "string" && n.trim()).slice(0, 20).map(n => clean(n, 40));

// Tier list maker post -> one embed with a field per tier (S..D) plus "Not ranked". null if every tier is empty.
function tierListEmbed(body) {
  const tiers = body.tiers && typeof body.tiers === "object" ? body.tiers : {};
  const fields = TIERS.map(t => ({
    name: t,
    value: clean(names(tiers[t]).join(", "), 1000),
  }));
  const unranked = names(body.unranked);
  if (unranked.length) fields.push({ name: "Not ranked", value: clean(unranked.join(", "), 1000) });
  if (fields.every(f => f.value === "-")) return null;
  return {
    username: "ACE Tier Lists",
    embeds: [{ title: "Tier list from " + clean(body.from, 40), color: 0x7c3aed, fields }],
  };
}

// Apply form post -> one embed. null (= 400 "Missing details") unless it has a Discord name, a Riot ID that looks
// like Name#TAG, and at least one game we know.
function applicationEmbed(body) {
  const games = (Array.isArray(body.games) ? body.games : [body.games]).filter(g => GAMES.includes(g));
  if (typeof body.discord !== "string" || !body.discord.trim()) return null;
  if (typeof body.riot !== "string" || !/^[^#]*\S[^#]*#\s*\S+\s*$/.test(body.riot)) return null;
  if (!games.length) return null;
  const field = (name, value, max, inline = true) => ({ name, value: clean(value, max), inline });
  return {
    username: "ACE Applications",
    embeds: [{
      title: "New application: " + clean(body.discord, 40),
      color: 0x7c3aed,
      fields: [
        field("Discord", body.discord, 40),
        field("Riot ID", body.riot, 40),
        field("Games", [...new Set(games)].join(", "), 40),
        field("Rank", body.rank, 60),
        field("Mains", body.mains, 100),
        field("Why do you want to join?", body.why, 800, false),
      ],
      timestamp: new Date().toISOString(),
    }],
  };
}

// ---- stats snapshot (fallback for when the clan PC is off) ----

// Hourly: copy the stat groups that changed since last time. Only small JSON is parsed here (the index);
// the groups themselves are stored as they arrive, so this stays inside the free plan's CPU limit.
async function copySnapshot(env) {
  if (!env.STATS) return "no KV";
  const source = env.SNAPSHOT_SOURCE || SNAPSHOT_SOURCE;
  const res = await fetch(source, { headers: { "User-Agent": "ace-relay" } });
  if (!res.ok) return "source " + res.status;            // PC off: keep the old copy
  const index = await res.json();
  const at = Number(index && index.at);
  const groups = index && index.groups && typeof index.groups === "object" ? index.groups : null;
  if (!at || !groups) return "bad index";
  const old = (await env.STATS.get("snap:index", { type: "json" })) || { groups: {} };
  const names = Object.keys(groups).filter(g => GROUP.test(g)).slice(0, MAX_GROUPS);
  const kept = {};
  let copied = 0;
  for (const g of names) {
    const hash = String(groups[g]).slice(0, 80);
    if (old.groups && old.groups[g] === hash) { kept[g] = hash; continue; }
    const r = await fetch(`${source}/${g}`, { headers: { "User-Agent": "ace-relay" } });
    if (!r.ok) { if (old.groups && old.groups[g]) kept[g] = old.groups[g]; continue; }
    const body = await r.arrayBuffer();
    if (body.byteLength > MAX_GROUP_BYTES) { if (old.groups && old.groups[g]) kept[g] = old.groups[g]; continue; }
    await env.STATS.put("snap:" + g, body);
    kept[g] = hash;
    copied++;
  }
  // The index carries the time the PC built the copy, so "as of" stays honest. Written every hour
  // (one KV write) so the time moves on even when nobody played.
  await env.STATS.put("snap:index", JSON.stringify({ at, copied: Math.floor(Date.now() / 1000), groups: kept }));
  return `copied ${copied} of ${names.length}`;
}

// GET /snapshot/<group>: {"at": <unix seconds>, "data": {"at":..., "paths": {"/v1/...": answer}}}
async function serveSnapshot(env, origin, group) {
  const headers = { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "Vary": "Origin" };
  if (!env.STATS || !GROUP.test(group)) return reply(origin, 404, "No copy");
  const [index, body] = await Promise.all([env.STATS.get("snap:index", { type: "json" }), env.STATS.get("snap:" + group)]);
  if (!index || !body || !(index.groups && group in index.groups)) return reply(origin, 404, "No copy");
  return new Response(`{"at":${Number(index.at) || 0},"data":${body}}`, { headers });
}

// ---- router ----
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(copySnapshot(env).catch(() => {}));
  },

  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
    const path = new URL(request.url).pathname;

    if (path.startsWith("/snapshot/") && request.method === "GET") return serveSnapshot(env, origin, path.slice(10));

    // Visit counter: GET reads it, POST (from the site) adds one visit.
    if (path === "/visits") {
      if (!env.STATS) return reply(origin, 503, "Counter not set up");
      let count = parseInt(await env.STATS.get("visits"), 10) || 0;
      if (request.method === "POST" && ALLOWED_ORIGINS.includes(origin)
          && !tooMany("visit:" + (request.headers.get("CF-Connecting-IP") || "unknown"))) {
        count++;
        await env.STATS.put("visits", String(count));
      }
      return reply(origin, 200, "OK", { count });
    }

    if (request.method !== "POST") return reply(origin, 405, "POST only");
    if (!ALLOWED_ORIGINS.includes(origin)) return reply(origin, 403, "Not allowed");

    const route = {
      "/tierlist": [env.TIERLIST_WEBHOOK, tierListEmbed],
      "/apply": [env.APPLY_WEBHOOK, applicationEmbed],
    }[path];
    if (!route) return reply(origin, 404, "Unknown form");

    // Order matters: cheap checks first, and the shared KV limit last so only posts that would really be sent
    // use up KV writes.

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (tooMany(ip)) return reply(origin, 429, "Too many submissions, try again later");

    let body;
    try {
      body = await request.json();
    } catch {
      return reply(origin, 400, "Bad request");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply(origin, 400, "Bad request");
    if (!webhookSet(route[0])) return reply(origin, 503, "Form not set up");
    const [webhook, build] = route;
    const payload = build(body);
    if (!payload) return reply(origin, 400, "Missing details");
    if (await tooManyShared(env, ip)) return reply(origin, 429, "Too many submissions, try again later");

    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, allowed_mentions: { parse: [] } }),
    });
    return res.ok ? reply(origin, 200, "Sent") : reply(origin, 502, "Discord error");
  },
};

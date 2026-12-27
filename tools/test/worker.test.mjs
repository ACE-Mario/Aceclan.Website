// Tests for relay/worker.js (the "ace-relay" Cloudflare Worker) in plain Node, with no Cloudflare and no Discord:
// KV is a Map, and `fetch` is replaced by a fake that records what the Worker would have sent to Discord or to the
// RIOT API. Nothing leaves this machine, so no test post can ever reach the clan's Discord (OVERVIEW.md rule).
//
//   node tools/test/worker.test.mjs        (exit 1 if a check fails)
//
// Uses Node's built-in test runner (node:test), so there's nothing to install.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../relay/worker.js";

const SITE = "https://aceclan.lol";
const HOOK_TIERS = "https://discord.example/tiers", HOOK_APPLY = "https://discord.example/apply";

/** A stand-in for a Workers KV namespace: get (text or JSON), put (with options ignored). */
function kv(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    m,
    async get(k, opts) {
      if (!m.has(k)) return null;
      const v = m.get(k);
      const text = typeof v === "string" ? v : new TextDecoder().decode(v);
      return opts && opts.type === "json" ? JSON.parse(text) : text;
    },
    async put(k, v) { m.set(k, v); },
  };
}

/** Replace global fetch for one test. `answer(url, init)` returns a Response; every call is recorded. */
function fakeFetch(answer = () => new Response("ok")) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init }); return answer(String(url), init); };
  return calls;
}

// Every test uses its own visitor IP: the Worker's in-memory rate limit is shared for the whole run (as it is
// inside one Cloudflare instance), so reusing an IP would make tests depend on each other.
let ipN = 0;
const nextIp = () => `203.0.113.${++ipN}`;

function post(path, body, { origin = SITE, ip = nextIp(), raw } = {}) {
  return new Request("https://relay.example" + path, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": ip },
    body: raw ?? JSON.stringify(body),
  });
}

const env = (extra = {}) => ({ TIERLIST_WEBHOOK: HOOK_TIERS, APPLY_WEBHOOK: HOOK_APPLY, STATS: kv(), ...extra });
const goodApply = { discord: "newbie", riot: "Newbie#OCE", games: ["League"], rank: "Iron 4", mains: "Teemo", why: "for the memes" };

test("OPTIONS answers CORS for the site, and never echoes a stranger's origin", async () => {
  let r = await worker.fetch(new Request("https://relay.example/apply", { method: "OPTIONS", headers: { Origin: SITE } }), env());
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), SITE);
  r = await worker.fetch(new Request("https://relay.example/apply", { method: "OPTIONS", headers: { Origin: "https://evil.example" } }), env());
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), SITE);
});

test("forms only take POSTs from the site itself", async () => {
  fakeFetch();
  let r = await worker.fetch(new Request("https://relay.example/apply", { headers: { Origin: SITE } }), env());
  assert.equal(r.status, 405);
  r = await worker.fetch(post("/apply", goodApply, { origin: "https://evil.example" }), env());
  assert.equal(r.status, 403);
  r = await worker.fetch(post("/nope", goodApply), env());
  assert.equal(r.status, 404);
});

test("a good application is forwarded once, with mentions switched off", async () => {
  const calls = fakeFetch();
  const r = await worker.fetch(post("/apply", { ...goodApply, why: "@everyone hi" }), env());
  assert.equal(r.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, HOOK_APPLY);
  const sent = JSON.parse(calls[0].init.body);
  assert.deepEqual(sent.allowed_mentions, { parse: [] }, "Discord must never ping @everyone from a form");
  const f = Object.fromEntries(sent.embeds[0].fields.map(x => [x.name, x.value]));
  assert.equal(f["Riot ID"], "Newbie#OCE");
  assert.equal(f.Games, "League");
});

test("applications with missing or odd details are refused before Discord", async () => {
  const calls = fakeFetch();
  for (const bad of [
    { ...goodApply, discord: "  " },                // no Discord name
    { ...goodApply, riot: "NoTagHere" },            // Riot ID needs name#tag
    { ...goodApply, games: ["Fortnite"] },          // only Valorant / League
    { ...goodApply, discord: { a: 1 } },            // not a string
  ]) {
    const r = await worker.fetch(post("/apply", bad), env());
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  let r = await worker.fetch(post("/apply", null, { raw: "{not json" }), env());
  assert.equal(r.status, 400);
  r = await worker.fetch(post("/apply", null, { raw: "[1,2]" }), env());
  assert.equal(r.status, 400);
  assert.equal(calls.length, 0, "nothing reached Discord");
});

test("tier lists: tiers are cleaned, an empty list is refused", async () => {
  const calls = fakeFetch();
  let r = await worker.fetch(post("/tierlist", { from: "Ann", tiers: { S: ["Dan", { x: 1 }, " "], A: [] }, unranked: ["Bo"] }), env());
  assert.equal(r.status, 200);
  const fields = JSON.parse(calls[0].init.body).embeds[0].fields;
  assert.equal(fields.find(x => x.name === "S").value, "Dan", "objects and blanks are dropped");
  assert.equal(fields.find(x => x.name === "A").value, "-", "an empty tier shows a dash, never an empty field");
  assert.equal(fields.find(x => x.name === "Not ranked").value, "Bo");
  r = await worker.fetch(post("/tierlist", { from: "Ann", tiers: {} }), env());
  assert.equal(r.status, 400);
});

test("long text is cut without splitting an emoji, control characters are removed", async () => {
  const calls = fakeFetch();
  const why = "a\u0007b" + "😀".repeat(500);           // 2 + 1000 UTF-16 units: over the 800 limit
  await worker.fetch(post("/apply", { ...goodApply, why }), env());
  const v = JSON.parse(calls[0].init.body).embeds[0].fields.find(x => x.name.startsWith("Why")).value;
  assert.ok(v.length <= 800, "at most 800 characters");
  assert.ok(v.startsWith("ab"), "the bell character is gone");
  assert.ok(!/[\uD800-\uDBFF]$/.test(v), "no half emoji at the end");
});

test("a form that isn't set up says so (no webhook secret)", async () => {
  fakeFetch();
  const r = await worker.fetch(post("/apply", goodApply), env({ APPLY_WEBHOOK: undefined }));
  assert.equal(r.status, 503);
});

test("a Discord error is reported as 502", async () => {
  fakeFetch(() => new Response("nope", { status: 500 }));
  const r = await worker.fetch(post("/apply", goodApply), env());
  assert.equal(r.status, 502);
});

test("one visitor gets 5 posts an hour", async () => {
  fakeFetch();
  const ip = nextIp(), e = env();
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await worker.fetch(post("/apply", goodApply, { ip }), e)).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
});

test("the shared KV limit stops everyone after 60 posts a day", async () => {
  fakeFetch();
  const day = new Date().toISOString().slice(0, 10);
  const e = env({ STATS: kv({ ["rl-day:" + day]: "60" }) });
  const r = await worker.fetch(post("/apply", goodApply), e);
  assert.equal(r.status, 429);
});

test("refused posts don't use up KV writes", async () => {
  fakeFetch();
  const e = env();
  await worker.fetch(post("/apply", { ...goodApply, riot: "bad" }), e);
  assert.equal(e.STATS.m.size, 0);
});

test("visit counter: GET reads, POST from the site adds one, strangers can't add", async () => {
  const e = env({ STATS: kv({ visits: "41" }) });
  const ip = nextIp();
  const call = (method, origin) => worker.fetch(new Request("https://relay.example/visits",
    { method, headers: { Origin: origin, "CF-Connecting-IP": ip } }), e).then(r => r.json());
  assert.equal((await call("GET", SITE)).count, 41);
  assert.equal((await call("POST", SITE)).count, 42);
  assert.equal((await call("POST", "https://evil.example")).count, 42);
  const noKv = await worker.fetch(new Request("https://relay.example/visits"), { STATS: undefined });
  assert.equal(noKv.status, 503);
});

test("hourly stats copy: only changed groups are fetched, then served with the PC's time", async () => {
  const STATS = kv({ "snap:index": JSON.stringify({ at: 1, groups: { clan: "same" } }), "snap:clan": '{"old":1}' });
  const calls = fakeFetch(url => {
    if (url.endsWith("/v1/snapshot")) return Response.json({ at: 1700000000, groups: { clan: "same", "m-dan": "new", "BAD GROUP": "x" } });
    if (url.endsWith("/v1/snapshot/m-dan")) return new Response('{"paths":{"/v1/x":1}}');
    return new Response("unexpected", { status: 500 });
  });
  let waited;
  await worker.scheduled({}, { STATS }, { waitUntil: p => { waited = p; } });
  await waited;
  assert.deepEqual(calls.map(c => c.url.split("/v1/")[1]), ["snapshot", "snapshot/m-dan"], "clan unchanged, bad name skipped");
  const index = JSON.parse(STATS.m.get("snap:index"));
  assert.equal(index.at, 1700000000);
  assert.deepEqual(Object.keys(index.groups).sort(), ["clan", "m-dan"]);

  const r = await worker.fetch(new Request("https://relay.example/snapshot/m-dan", { headers: { Origin: SITE } }), { STATS });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { at: 1700000000, data: { paths: { "/v1/x": 1 } } });
  const missing = await worker.fetch(new Request("https://relay.example/snapshot/nobody"), { STATS });
  assert.equal(missing.status, 404);
  const sneaky = await worker.fetch(new Request("https://relay.example/snapshot/..%2Findex"), { STATS });
  assert.equal(sneaky.status, 404);
});

test("hourly copy keeps the old copy when the PC is off", async () => {
  const STATS = kv({ "snap:index": JSON.stringify({ at: 5, groups: { clan: "h" } }) });
  fakeFetch(() => new Response("down", { status: 530 }));
  let waited;
  await worker.scheduled({}, { STATS }, { waitUntil: p => { waited = p; } });
  await waited;
  assert.equal(JSON.parse(STATS.m.get("snap:index")).at, 5);
});

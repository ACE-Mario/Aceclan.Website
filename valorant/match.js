// Valorant match pages (#match/<id>/<round>), round habits on a player's page and the clan's best rounds.
//
// Loaded by valorant/index.html before its own script. That script calls AceValMatch(helpers) once and gets back
// { renderMatch, roundHabits, bestRounds }. Everything here reads the RIOT API on the clan PC:
//   /v1/valorant/match/<id>         one match: players, every round, every kill with where everyone stood
//   /v1/valorant/rounds             the clan's best rounds (aces, 4ks, big clutches) + a short summary per member
//   /v1/valorant/rounds/<member>    one member's round habits (pistols, buys, attack/defence, clutches...)
// (all three live in valorant_match.py on the PC).
//
// The replay: Riot only records where everyone stood at each kill, at the plant and at the defuse, so each player
// moves in a straight line between the moments they were seen. That's honest about what we know, and it's enough
// to watch a round play out: who pushed where, who died first, who was left alone at the end.
window.AceValMatch = function (h) {
  "use strict";
  // Helpers shared with the page (see the AceValMatch(...) call in index.html).
  const { esc, short, ago, tierName, tierColor, rankIcon, agentImg, get, ART, member, out } = h;

  const US = "#2ec4b6", THEM = "#ff4655";      // our team's colour and the other team's, everywhere on the page
  const BUY_SHORT = { "Pistol": "P", "Eco": "E", "Semi-eco": "SE", "Semi-buy": "SB", "Full buy": "F" };
  const SPEEDS = [1, 2, 4];

  // ---- Small formatting helpers ----
  const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const winClass = v => v == null ? "" : v >= 55 ? "good" : v <= 45 ? "bad" : "";   // green / red win rates
  const pctTxt = v => v == null ? "-" : `${Math.round(v)}%`;
  const money = v => v == null ? "-" : Number(v).toLocaleString();
  const nameOf = p => p.member ? short(member(p.member)?.name || p.name) : p.name || "?";
  const weaponHtml = (k) => {
    const icon = k.wid && ART.weapons[k.wid.toLowerCase()];
    return icon ? `<img class="wicon" src="${esc(icon)}" alt="${esc(k.w || "")}" title="${esc(k.w || "")}">` : `<span class="wname">${esc(k.w || "?")}</span>`;
  };

  // How a round ended, in our words. Matches saved early on can still carry HenrikDev's own short words.
  const END_WORDS = { "Defuse": "Spike defused", "Detonate": "Spike detonated", "Elimination": "Eliminated", "Timer": "Time ran out" };
  const endWord = e => END_WORDS[e] || e || "";

  // Little SVG pictures for how a round ended (kept as plain shapes so they work without any icon font).
  function endIcon(end) {
    const p = {
      "Eliminated": `<path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
      "Spike detonated": `<path d="M8 1 L9.8 6 L15 6.5 L11 9.8 L12.3 15 L8 12 L3.7 15 L5 9.8 L1 6.5 L6.2 6 Z" fill="currentColor"/>`,
      "Spike defused": `<path d="M8 1.5 L14 8 L8 14.5 L2 8 Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 8 L11 8" stroke="currentColor" stroke-width="2"/>`,
      "Time ran out": `<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 4.5 L8 8 L10.5 9.5" stroke="currentColor" stroke-width="2" fill="none"/>`,
    }[endWord(end)] || `<circle cx="8" cy="8" r="3" fill="currentColor"/>`;
    return `<svg class="endicon" viewBox="0 0 16 16" aria-hidden="true">${p}</svg>`;
  }

  // ---- Where things go on the minimap --------------------------------------------------------------
  // valorant-api.com gives each map a transform from game units to the minimap picture (0..1 across):
  //   picture x = game y * xMultiplier + xScalarToAdd,   picture y = game x * yMultiplier + yScalarToAdd
  // (yes, x and y swap). When valorant-api.com can't be reached we fit every position in the match into the
  // square instead, on a plain dark background, so the replay still works.
  const SIZE = 1024;      // the drawing is 1024 x 1024 units, whatever size it shows at
  function projector(match) {
    const info = ART.mapInfo[String(match.mapId || "").toLowerCase()] || ART.mapInfo[String(match.map || "").toLowerCase()];
    // Riot now and then logs a spot far outside the map (seen on Lotus, x around -50000). ok() says whether a
    // position lands on the picture; the replay ignores the ones that don't.
    const onMap = ([px, py]) => px > -0.05 * SIZE && px < 1.05 * SIZE && py > -0.05 * SIZE && py < 1.05 * SIZE;
    if (info && info.xMultiplier) {
      const to = ([x, y]) => [(y * info.xMultiplier + info.xScalarToAdd) * SIZE, (x * info.yMultiplier + info.yScalarToAdd) * SIZE];
      return { img: info.minimap, to, ok: p => onMap(to(p)) };
    }
    // No transform: a box around where most things happened (2nd to 98th percentile, so stray spots can't
    // shrink the map to a dot), with some margin.
    const xs = [], ys = [];
    const see = p => { if (p) { xs.push(p[0]); ys.push(p[1]); } };
    for (const r of match.rounds) {
      for (const k of r.kills) { see(k.at); k.pos.forEach(q => see([q[1], q[2]])); }
      if (r.plant) see(r.plant.at);
    }
    if (!xs.length) return { img: null, to: () => [SIZE / 2, SIZE / 2], ok: () => true };
    const cut = (list, f) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
    const lo = [cut(xs, 0.02), cut(ys, 0.02)], hi = [cut(xs, 0.98), cut(ys, 0.98)];
    const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], 1) * 1.15;
    const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    const to = ([x, y]) => [((y - mid[1]) / span + 0.5) * SIZE, (0.5 - (x - mid[0]) / span) * SIZE];
    return { img: null, to, ok: p => onMap(to(p)) };
  }

  // Every moment each player was seen in one round: [{t, x, y, r}] sorted by time, plus when and where they died.
  function tracksFor(round, nPlayers, ok) {
    const seen = Array.from({ length: nPlayers }, () => []);
    const died = Array(nPlayers).fill(null);           // {t, at} for players who died this round
    const note = (t, list) => (list || []).forEach(([i, x, y, r]) => seen[i] && ok([x, y]) && seen[i].push({ t, x, y, r }));
    for (const k of round.kills) {
      note(k.t, k.pos);
      if (k.v != null && k.at && ok(k.at)) { seen[k.v].push({ t: k.t, x: k.at[0], y: k.at[1], r: null }); died[k.v] = { t: k.t, at: k.at }; }
      else if (k.v != null) died[k.v] = { t: k.t, at: null };   // died somewhere off the map: just stop drawing them
    }
    if (round.plant) note(round.plant.t, round.plant.pos);
    if (round.defuse) note(round.defuse.t, round.defuse.pos);
    seen.forEach(s => s.sort((a, b) => a.t - b.t));
    return { seen, died };
  }

  // Where one player was at time t: straight line between the two sightings around t (first/last sighting outside).
  function positionAt(track, t) {
    if (!track.length) return null;
    if (t <= track[0].t) return track[0];
    const last = track[track.length - 1];
    if (t >= last.t) return last;
    let j = 1;
    while (track[j].t < t) j++;
    const a = track[j - 1], b = track[j], f = (t - a.t) / Math.max(1, b.t - a.t);
    // Facing: turn the short way round between the two sightings.
    let r = a.r ?? b.r;
    if (a.r != null && b.r != null) { let d = b.r - a.r; d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; r = a.r + d * f; }
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, r };
  }

  // ---- The match page --------------------------------------------------------------------------------
  let active = null;     // the match page that's showing (null when another view is), for the keys and the animation

  addEventListener("keydown", e => {
    if (!active || e.target.closest("input, textarea, select")) return;
    if (e.key === "ArrowRight") { active.go(active.round + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { active.go(active.round - 1); e.preventDefault(); }
    else if (e.key === " ") { active.toggle(); e.preventDefault(); }
  });
  addEventListener("hashchange", () => { if (!/^#match\//.test(location.hash) && active) { active.stop(); active = null; } });

  async function renderMatch(id, startRound) {
    if (active) { active.stop(); active = null; }
    document.title = "Valorant match · ACE";
    out.innerHTML = `<p class="msg">Loading the match… (the first visit reads it from HenrikDev, which can take a few seconds)</p>`;
    let match;
    try {
      match = (await get(`/v1/valorant/match/${encodeURIComponent(id)}`, 30 * 60e3)).match;
    } catch (e) {
      const why = String(e.message) === "404" ? "HenrikDev doesn't have this match (it may be too old)."
        : String(e.message) === "503" ? "Match details need the HenrikDev key on the clan PC." : "Couldn't load this match right now. Try again in a minute.";
      out.innerHTML = `<button class="back" onclick="history.back()">← Back</button><p class="msg">${why}</p>`;
      return;
    }
    if (!match || !match.rounds) { out.innerHTML = `<p class="msg">This match has no rounds to show.</p>`; return; }

    // "Our" team = the one with the most ACE members on it (Red if nobody, e.g. someone else's match).
    const aceOn = t => match.players.filter(p => p.team === t && p.member).length;
    const us = aceOn("Blue") > aceOn("Red") ? "Blue" : "Red", them = us === "Red" ? "Blue" : "Red";
    const colour = t => t === us ? US : THEM;
    const tUs = match.teams.find(t => t.team === us) || {}, tThem = match.teams.find(t => t.team === them) || {};
    const result = tUs.rounds > tThem.rounds ? "WIN" : tUs.rounds < tThem.rounds ? "LOSS" : "DRAW";
    const anyAce = match.players.some(p => p.member);
    const firstAce = match.players.find(p => p.member);
    const backTo = firstAce ? `#player/${esc(firstAce.member)}` : "#";
    const mapArt = ART.maps[String(match.map || "").toLowerCase()];
    document.title = `${match.map} ${tUs.rounds ?? "?"}–${tThem.rounds ?? "?"} · ACE Valorant`;

    out.innerHTML = `
      <a class="back" href="${backTo}">← ${firstAce ? esc(short(member(firstAce.member)?.name || firstAce.name)) : "Whole clan"}</a>
      <div class="mhead" style="${mapArt ? `background-image:linear-gradient(90deg, rgba(11,11,16,.94) 30%, rgba(11,11,16,.55)), url('${esc(mapArt)}')` : ""}">
        <div><div class="mres" style="color:${result === "WIN" ? US : result === "LOSS" ? THEM : "inherit"}">${result}</div>
          <div class="dim">${esc(match.queueName)} · ${esc(match.map)} · ${ago(match.start)}${match.minutes ? ` · ${Math.round(match.minutes)} min` : ""}${match.season ? ` · ${esc(match.season.toUpperCase())}` : ""}</div></div>
        <div class="mscore"><b style="color:${US}">${tUs.rounds ?? "-"}</b><span>–</span><b style="color:${THEM}">${tThem.rounds ?? "-"}</b>
          <small>${anyAce ? "ACE" : esc(us)} vs ${esc(them)}</small></div>
      </div>
      <h2>ROUNDS <small>pick one to watch it · ← → keys move between rounds · space plays</small></h2>
      <div class="card"><div class="rstrip" id="rstrip"></div><div id="econ"></div></div>
      <h2>ROUND REPLAY <small>where everyone was at each kill, the plant and the defuse; players move in straight lines between</small></h2>
      <div class="replay2">
        <div class="mmwrap">
          <div class="mm" id="mm"></div>
          <div class="mmctl">
            <button id="prev" title="Previous round (←)">‹</button>
            <button id="play" title="Play / pause (space)">▶</button>
            <button id="next" title="Next round (→)">›</button>
            <input type="range" id="scrub" min="0" max="1000" value="0" aria-label="Time in the round">
            <span id="clock" class="dim">0:00</span>
            <button id="speed" title="Playback speed">1×</button>
          </div>
        </div>
        <div class="feed card" id="feed"></div>
      </div>
      <h2>SCOREBOARD <small>KAST = rounds with a kill, assist, survival or trade · FK / FD = first kill / first death of a round</small></h2>
      <div id="sb"></div>`;

    drawStrip(match, us, colour);
    drawEcon(match, us, them);
    drawScoreboard(match, us, them, colour);

    // ---- The replay itself ----
    const proj = projector(match);
    const mm = document.getElementById("mm"), scrub = document.getElementById("scrub"), clock = document.getElementById("clock");
    const playBtn = document.getElementById("play"), speedBtn = document.getElementById("speed");
    const state = { round: 1, t: 0, end: 1, playing: false, speed: 1, tracks: null, raf: 0, last: 0 };

    // One SVG, redrawn each frame. The map picture sits underneath as an <image>.
    mm.innerHTML = `<svg viewBox="0 0 ${SIZE} ${SIZE}" id="mmsvg">
      <defs><clipPath id="headclip" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>
      ${proj.img ? `<image href="${esc(proj.img)}" x="0" y="0" width="${SIZE}" height="${SIZE}" opacity=".85"/>` : `<rect width="${SIZE}" height="${SIZE}" fill="#14141c"/>`}
      <g id="layer"></g></svg>`;
    const layer = document.getElementById("layer");

    function pickRound(n) {
      state.round = Math.max(1, Math.min(match.rounds.length, n));
      const rd = match.rounds[state.round - 1];
      state.tracks = tracksFor(rd, match.players.length, proj.ok);
      // The round "ends" a little after the last thing that happened, so the last kill can be seen.
      const lastT = Math.max(0, ...rd.kills.map(k => k.t), rd.plant ? rd.plant.t : 0, rd.defuse ? rd.defuse.t : 0);
      state.end = lastT + 2500;
      state.t = 0;
      document.querySelectorAll("#rstrip button").forEach(b => b.classList.toggle("on", +b.dataset.round === state.round));
      drawFeed(match, rd, us, colour, t => { state.t = t; pause(); frame(); });
      history.replaceState(null, "", `#match/${encodeURIComponent(match.id)}/${state.round}`);
      frame();
    }

    function frame() {
      const rd = match.rounds[state.round - 1], t = state.t, { seen, died } = state.tracks;
      scrub.value = Math.round(t / state.end * 1000);
      clock.textContent = `${mmss(t)} / ${mmss(state.end)}`;
      let svg = "";
      // Spike: planted from plant.t, a ring when it's defused.
      if (rd.plant && rd.plant.at && proj.ok(rd.plant.at) && t >= rd.plant.t) {
        const [x, y] = proj.to(rd.plant.at);
        const defused = rd.defuse && t >= rd.defuse.t;
        svg += `<g transform="translate(${x},${y})"><circle r="20" fill="${defused ? "#1f2937" : "#b91c1c"}" stroke="#fff" stroke-width="3"/>
          <text y="7" text-anchor="middle" font-size="20" font-weight="700" fill="#fff">${esc(rd.plant.site || "")}</text></g>`;
        if (defused) svg += `<circle cx="${x}" cy="${y}" r="30" fill="none" stroke="${US}" stroke-width="4" stroke-dasharray="6 5"/>`;
      }
      // Recent kills: a line from the killer to where the victim fell, fading over 1.5 seconds.
      for (const k of rd.kills) {
        const age = t - k.t;
        if (age < 0 || age > 1500 || k.k == null || !k.at || !proj.ok(k.at)) continue;
        const kp = positionAt(seen[k.k], k.t);
        if (!kp) continue;
        const [x1, y1] = proj.to([kp.x, kp.y]), [x2, y2] = proj.to(k.at);
        svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${colour(match.players[k.k].team)}" stroke-width="4" opacity="${(1 - age / 1500).toFixed(2)}" stroke-dasharray="10 6"/>`;
      }
      // Players: dead ones as an X where they fell, live ones as their agent's face with a facing tick.
      match.players.forEach((p, i) => {
        const c = colour(p.team);
        if (died[i] && t >= died[i].t) {
          if (!died[i].at) return;
          const [x, y] = proj.to(died[i].at);
          svg += `<g transform="translate(${x},${y})" opacity=".75"><path d="M-10 -10 L10 10 M10 -10 L-10 10" stroke="${c}" stroke-width="5" stroke-linecap="round"/><title>${esc(nameOf(p))} died here</title></g>`;
          return;
        }
        const at = positionAt(seen[i], t);
        if (!at) return;
        const [x, y] = proj.to([at.x, at.y]);
        let tick = "";
        if (at.r != null) {
          // Turn the facing angle into a direction on the picture by projecting a point a little way ahead.
          const [ax, ay] = proj.to([at.x + Math.cos(at.r) * 300, at.y + Math.sin(at.r) * 300]);
          const len = Math.hypot(ax - x, ay - y) || 1;
          tick = `<line x1="${x}" y1="${y}" x2="${x + (ax - x) / len * 30}" y2="${y + (ay - y) / len * 30}" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
        }
        const face = ART.agents[String(p.agentId || "").toLowerCase()] || ART.agents[String(p.agent || "").toLowerCase()];
        svg += `${tick}<g><circle cx="${x}" cy="${y}" r="17" fill="#0b0b10" stroke="${c}" stroke-width="${p.member ? 5 : 3}"/>
          ${face ? `<image href="${esc(face)}" x="${x - 14}" y="${y - 14}" width="28" height="28" clip-path="url(#headclip)"/>` : ""}
          <title>${esc(nameOf(p))} (${esc(p.agent || "")})</title></g>`;
        if (p.member) svg += `<text x="${x}" y="${y - 24}" text-anchor="middle" font-size="18" font-weight="700" fill="#fff" stroke="#0b0b10" stroke-width="4" paint-order="stroke">${esc(nameOf(p))}</text>`;
      });
      layer.innerHTML = svg;
      // Light up the kill-feed lines that have happened.
      document.querySelectorAll("#feed [data-t]").forEach(el => el.classList.toggle("past", +el.dataset.t <= t));
    }

    // Playback: move the clock on with the real time since the last frame, times the speed.
    function tick(now) {
      if (!state.playing) return;
      state.t += (now - state.last) * state.speed;
      state.last = now;
      if (state.t >= state.end) { state.t = state.end; pause(); }
      frame();
      if (state.playing) state.raf = requestAnimationFrame(tick);
    }
    function play() {
      if (state.t >= state.end) state.t = 0;
      state.playing = true; state.last = performance.now(); playBtn.textContent = "❚❚";
      state.raf = requestAnimationFrame(tick);
    }
    function pause() { state.playing = false; cancelAnimationFrame(state.raf); playBtn.textContent = "▶"; }

    playBtn.onclick = () => state.playing ? pause() : play();
    speedBtn.onclick = () => { state.speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]; speedBtn.textContent = `${state.speed}×`; };
    scrub.oninput = () => { pause(); state.t = scrub.value / 1000 * state.end; frame(); };
    document.getElementById("prev").onclick = () => { pause(); pickRound(state.round - 1); };
    document.getElementById("next").onclick = () => { pause(); pickRound(state.round + 1); };
    document.querySelectorAll("#rstrip button").forEach(b => b.onclick = () => { pause(); pickRound(+b.dataset.round); });

    active = {
      get round() { return state.round; },
      go: n => { pause(); pickRound(n); },
      toggle: () => state.playing ? pause() : play(),
      stop: pause,
    };
    pickRound(startRound || 1);
  }

  // The round strip: one square per round, coloured by who won it, with how it ended and a gap at half time.
  function drawStrip(match, us, colour) {
    const el = document.getElementById("rstrip");
    el.innerHTML = match.rounds.map(r => {
      const gap = r.n === match.half + 1 || (r.n > 2 * match.half && r.n === 2 * match.half + 1) ? `<span class="half" title="Sides swap"></span>` : "";
      const tip = `Round ${r.n}: ${r.win === us ? "won" : "lost"} · ${endWord(r.end)}${r.ceremony ? ` · ${r.ceremony}` : ""}`;
      return `${gap}<button data-round="${r.n}" title="${esc(tip)}" style="--c:${colour(r.win)}">
        <span class="rn">${r.n}</span>${endIcon(r.end)}${r.ceremony ? `<i class="cer" title="${esc(r.ceremony)}"></i>` : ""}</button>`;
    }).join("");
  }

  // The economy chart under the strip: each team's loadout value per round (ours up, theirs down), buy type on hover.
  function drawEcon(match, us, them) {
    const n = match.rounds.length, W = n * 40, H = 120, mid = H / 2;
    const top = Math.max(1, ...match.rounds.flatMap(r => [r.buy[us]?.value || 0, r.buy[them]?.value || 0]));
    const bars = match.rounds.map((r, i) => {
      const a = r.buy[us] || {}, b = r.buy[them] || {};
      const ha = (a.value || 0) / top * (mid - 14), hb = (b.value || 0) / top * (mid - 14), x = i * 40 + 8;
      return `<g><title>Round ${r.n}: us ${esc(a.type || "?")} (${money(a.value)} spent on loadouts, ${money(a.bank)} left) vs ${esc(b.type || "?")} (${money(b.value)})</title>
        <rect x="${x}" y="${mid - ha}" width="24" height="${ha}" rx="3" fill="${US}" opacity=".8"/>
        <rect x="${x}" y="${mid}" width="24" height="${hb}" rx="3" fill="${THEM}" opacity=".65"/>
        <text x="${x + 12}" y="11" text-anchor="middle" font-size="10" fill="#9ca3af">${BUY_SHORT[a.type] || ""}</text>
        <text x="${x + 12}" y="${H - 2}" text-anchor="middle" font-size="10" fill="#9ca3af">${BUY_SHORT[b.type] || ""}</text></g>`;
    }).join("");
    document.getElementById("econ").innerHTML = `<div class="scroll"><svg class="econ" viewBox="0 0 ${W} ${H}" style="min-width:${Math.min(W, 960)}px">${bars}
      <line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="#374151"/></svg></div>
      <p class="dim econkey">Loadout value each round (ours up, theirs down). P pistol · E eco · SE semi-eco · SB semi-buy · F full buy.</p>`;
  }

  // The right-hand panel: what happened in this round, in order. Clicking a line jumps the replay to it.
  function drawFeed(match, rd, us, colour, jump) {
    const P = match.players;
    const pl = i => i == null ? `<span class="dim">?</span>` : `<span class="fp" style="color:${colour(P[i].team)}">${agentImg(P[i].agent, P[i].agentId)}${P[i].member ? `<b>${esc(nameOf(P[i]))}</b>` : esc(nameOf(P[i]))}</span>`;
    const events = rd.kills.map(k => ({ t: k.t, html: `${pl(k.k)}${weaponHtml(k)}${pl(k.v)}` }));
    if (rd.plant) events.push({ t: rd.plant.t, html: `<span class="spk">Spike planted${rd.plant.site ? ` on ${esc(rd.plant.site)}` : ""}</span>${rd.plant.by != null ? pl(rd.plant.by) : ""}` });
    if (rd.defuse) events.push({ t: rd.defuse.t, html: `<span class="spk def">Defused</span>${rd.defuse.by != null ? pl(rd.defuse.by) : ""}` });
    events.sort((a, b) => a.t - b.t);
    const mine = rd.buy[us] || {}, theirs = rd.buy[us === "Red" ? "Blue" : "Red"] || {};
    const won = rd.win === us;
    document.getElementById("feed").innerHTML = `
      <div class="fhead"><b style="color:${won ? US : THEM}">Round ${rd.n} · ${won ? "won" : "lost"}</b>
        <span class="dim">${rd.atk === us ? "attacking" : "defending"} · ${esc(endWord(rd.end))}${rd.ceremony ? ` · <span class="tag">${esc(rd.ceremony)}</span>` : ""}</span>
        <span class="dim">${esc(mine.type || "?")} (${money(mine.value)}) vs ${esc(theirs.type || "?")} (${money(theirs.value)})</span>
        ${rd.clutch ? `<span>Clutch: ${pl(rd.clutch.p)} 1v${rd.clutch.vs}</span>` : ""}
        ${rd.best ? `<span>${rd.best.kills >= 5 ? "ACE" : rd.best.kills + " kills"}: ${pl(rd.best.p)}</span>` : ""}</div>
      ${events.length ? events.map(e => `<button class="fline" data-t="${e.t}"><span class="ft">${mmss(e.t)}</span>${e.html}</button>`).join("")
        : `<p class="msg">No kills this round.</p>`}`;
    document.querySelectorAll("#feed [data-t]").forEach(el => el.onclick = () => jump(+el.dataset.t));
  }

  // Both teams' scoreboards, ours first. ACE players are linked to their own page.
  function drawScoreboard(match, us, them, colour) {
    const parties = {};
    match.players.forEach(p => { if (p.party) parties[p.party] = (parties[p.party] || 0) + 1; });
    const partyDots = Object.keys(parties).filter(k => parties[k] > 1);
    const DOTS = ["#facc15", "#a78bfa", "#60a5fa", "#f472b6", "#34d399"];
    const table = team => {
      const rows = match.players.filter(p => p.team === team).sort((a, b) => (b.acs || 0) - (a.acs || 0));
      const t = match.teams.find(x => x.team === team) || {};
      return `<div class="card scroll sbt" style="border-top:3px solid ${colour(team)}"><table><thead><tr>
        <th>${team === us && rows.some(p => p.member) ? "ACE" : esc(team)} · ${t.rounds ?? "-"} rounds</th><th>Rank</th><th>ACS</th><th>K</th><th>D</th><th>A</th><th>+/-</th>
        <th>KAST</th><th>ADR</th><th>HS %</th><th>FK</th><th>FD</th><th>Multi</th><th>Clutch</th></tr></thead><tbody>
        ${rows.map(p => {
          const pd = partyDots.indexOf(p.party);
          const multi = ["5", "4", "3"].filter(k => p.multi?.[k]).map(k => `${p.multi[k]}×${k === "5" ? "ace" : k + "k"}`).join(" ") || "-";
          const nm = p.member ? `<a href="#player/${esc(p.member)}"><b>${esc(nameOf(p))}</b></a>` : `${esc(p.name || "?")}<span class="dim">#${esc(p.tag || "")}</span>`;
          return `<tr class="${p.member ? "ace" : ""}"><td class="name">${agentImg(p.agent, p.agentId)}${nm}
              ${pd >= 0 ? `<i class="party" style="background:${DOTS[pd % DOTS.length]}" title="Queued together"></i>` : ""}</td>
            <td title="${esc(tierName(p.tier))}">${p.tier >= 3 ? rankIcon(p.tier).replace("<img", '<img class="ricon"') || `<span style="color:${tierColor(p.tier)}">${esc(tierName(p.tier))}</span>` : `<span class="dim">-</span>`}</td>
            <td><b>${p.acs ?? "-"}</b></td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.assists}</td>
            <td class="${p.kills - p.deaths > 0 ? "good" : p.kills - p.deaths < 0 ? "bad" : ""}">${p.kills - p.deaths > 0 ? "+" : ""}${p.kills - p.deaths}</td>
            <td>${pctTxt(p.kast)}</td><td>${p.adr ?? "-"}</td><td>${pctTxt(p.hsPct)}</td><td>${p.firstBloods}</td><td>${p.firstDeaths}</td>
            <td>${multi}</td><td>${p.clutches?.won ? `${p.clutches.won}/${p.clutches.tried}` : `<span class="dim">0/${p.clutches?.tried || 0}</span>`}</td></tr>`;
        }).join("")}</tbody></table></div>`;
    };
    document.getElementById("sb").innerHTML = table(us) + table(them);
  }

  // ---- Round habits on a player's page -------------------------------------------------------------
  // One member's rounds from every full match read so far. el = the box to fill.
  async function roundHabits(el, memberId) {
    let d;
    try { d = await get(`/v1/valorant/rounds/${encodeURIComponent(memberId)}`, 10 * 60e3); }
    catch { el.innerHTML = `<p class="msg">Round habits aren't on the clan PC yet.</p>`; return; }
    const hb = d.habits;
    const waiting = d.pending ? ` ${d.pending} more ${d.pending === 1 ? "match is" : "matches are"} still being read, a few every couple of minutes.` : "";
    if (!hb || !hb.matches) { el.innerHTML = `<p class="msg">No full matches read yet.${waiting}</p>`; return; }
    const rate = (rec, label, sub) => `<div class="tile"><b class="${winClass(rec.winRate)}">${pctTxt(rec.winRate)}</b>
      <span>${label}${rec.rounds ? ` · ${rec.won} of ${rec.rounds}` : ""}${sub ? `<br>${sub}` : ""}</span></div>`;
    const clutchList = Object.entries(hb.clutches || {}).sort((a, b) => b[0].localeCompare(a[0])).map(([k, v]) => `${v}× ${k}`).join(", ");
    const sites = Object.entries(hb.sites || {}).map(([map, s]) => `<tr><td class="name">${esc(map)}</td>
      ${Object.entries(s).sort((a, b) => a[0].localeCompare(b[0])).map(([site, r]) => `<td>${esc(site)}: ${r.rounds} plants · <span class="${winClass(r.winRate)}">${pctTxt(r.winRate)} won</span></td>`).join("")}</tr>`).join("");
    el.innerHTML = `
      <p class="dim habnote">From ${hb.matches} full ${hb.matches === 1 ? "match" : "matches"} (${hb.all.rounds} rounds).${waiting}</p>
      <div class="tiles">
        <div class="tile"><b>${pctTxt(hb.kast)}</b><span>KAST: rounds with a kill, assist, survival or trade</span></div>
        ${rate(hb.pistol, "pistol rounds won")}
        ${rate(hb.attack, "attack rounds won")}
        ${rate(hb.defence, "defence rounds won")}
        ${rate(hb.firstBlood, "rounds won when they get first blood")}
        ${rate(hb.firstDeath, "rounds won when they die first")}
        ${rate(hb.postPlant, "post-plant rounds won", "attack rounds with the spike down")}
        ${rate(hb.retake, "retakes won", "defence rounds after they plant")}
        <div class="tile"><b>${hb.clutchTotals.won}<small class="dim"> / ${hb.clutchTotals.tried}</small></b><span>clutches won (last one alive)${clutchList ? `<br>${esc(clutchList)}` : ""}</span></div>
        <div class="tile"><b>${hb.multi["5"]} · ${hb.multi["4"]} · ${hb.multi["3"]}</b><span>aces · 4ks · 3ks</span></div>
        <div class="tile"><b>${hb.ecoUpsets}</b><span>eco rounds won against a full buy</span></div>
        ${rate(hb.teamFirstBlood, "rounds won when the team gets the first kill")}
      </div>
      <div class="habgrid">
        <div class="card scroll"><table><thead><tr><th>Team's buy</th><th>Rounds</th><th>Won</th></tr></thead><tbody>
          ${["Eco", "Semi-eco", "Semi-buy", "Full buy"].map(k => [k, hb.buys[k] || { rounds: 0, winRate: null }]).map(([k, r]) => `<tr><td>${esc(k)}</td><td>${r.rounds}</td><td class="${winClass(r.winRate)}">${pctTxt(r.winRate)}</td></tr>`).join("")}</tbody></table></div>
        <div class="card scroll"><table><thead><tr><th>Weapon</th><th>Kills</th></tr></thead><tbody>
          ${hb.weapons.map(w => `<tr><td>${esc(w.weapon)}</td><td>${w.kills}</td></tr>`).join("") || `<tr><td colspan="2" class="dim">No kills yet</td></tr>`}</tbody></table></div>
      </div>
      ${sites ? `<h3 class="h3">Where they plant <small class="dim">attack rounds with the spike down, per map</small></h3><div class="card scroll"><table><tbody>${sites}</tbody></table></div>` : ""}
      ${hb.best.length ? `<h3 class="h3">Best rounds <small class="dim">click one to watch it</small></h3><div class="best">${hb.best.map(b => bestCard(b)).join("")}</div>` : ""}`;
  }

  // One "best round" card, linking straight to that round's replay.
  function bestCard(b, who) {
    return `<a class="bcard ${b.kind === "Ace" ? "acec" : ""}" href="#match/${encodeURIComponent(b.match)}/${b.round}">
      <b>${esc(b.kind)}</b><span>${who ? `${esc(who)} · ` : ""}${esc(b.map || "")} round ${b.round}${b.won ? "" : " (lost)"}</span><small class="dim">${ago(b.start)}</small></a>`;
  }

  // ---- The clan's best rounds on the front of the page -----------------------------------------------
  async function bestRounds(el) {
    let d;
    try { d = await get(`/v1/valorant/rounds`, 10 * 60e3); } catch { el.hidden = true; return; }
    const list = d.highlights || [];
    if (!list.length) {
      el.innerHTML = `<p class="msg">No aces, 4ks or big clutches found yet${d.pending ? ` (${d.pending} matches still being read)` : ""}.</p>`;
      return;
    }
    el.innerHTML = `<div class="best">${list.map(b => bestCard(b, short(member(b.member)?.name || b.member))).join("")}</div>`;
  }

  return { renderMatch, roundHabits, bestRounds };
};

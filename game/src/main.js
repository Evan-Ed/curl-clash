// Curl Clash — a complete top-down curling duel against an AI skip.
//
// You throw red, the AI throws yellow. Four stones each, three ends, real
// curling scoring: only the team with the stone closest to the button scores,
// one point for every stone closer than the opponent's best. The team that
// loses an end takes the hammer (last stone) in the next; a blank end keeps it.
//
// Controls (keyboard and mouse, touch works too):
//   Mouse move        aim — the dotted line and ghost stone preview the shot
//   Hold mouse/Space  charge the weight, release to throw
//   A / D or arrows   set the curl (the stone bends more as it slows)
//   Hold S / Shift    sweep while your stone slides: it runs farther,
//                     straighter, and leaves a brush trail on the ice
//   R restart, M mute
//
// The AI skip reads the house like a player: it draws to the button, guards a
// shot stone, freezes onto yours, or calls a takeout when you sit shot, and
// announces its strategy in a compact status strip under the scoreboard.
// Every stone that comes to rest gets a small Shot Analysis card — shot type,
// distance to the button in centimetres, current rank and outcome — with its
// trajectory replayed as a fine line. While you aim, Shot Odds runs a Monte
// Carlo of the throw (small weight, line and curl errors through the real
// physics, collisions included) and paints the landing cloud on the ice with
// the percentage that finishes in the house and in scoring position; once a
// stone stops, measurement lines from the button mark the stones that count.
// The presentation is deliberately
// restrained: large-scale ice lighting instead of sparkle, granite stones
// with elliptical contact shadows, a broadcast scoreboard with a three-end
// scorecard, and overlays that never cover the ice or its markings.
// Everything is drawn on one canvas with WebAudio sound — no assets, no
// network, plays offline from static files.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const W = 1280;
const H = 720;
const HOUSE = { x: 1010, y: 392 };
const RINGS = [150, 102, 56, 20]; // 12ft, 8ft, 4ft, button
const STONE_R = 21;
const HACK = { x: 150, y: 392 };
const SHEET = { top: 150, bottom: 634, left: 46, right: 1234 };
const FRICTION = 58; // px/s^2 of ice deceleration
const STONES_PER_END = 4;
const ENDS = 3;
const TEAMS = {
  you: { name: 'You', color: '#e33f2e', dark: '#a8231a', light: '#ff8a76' },
  ai: { name: 'AI', color: '#f2b705', dark: '#b8860b', light: '#ffd94d' },
};
// Broadcast UI team colours, matched to the stones: coral red for you,
// gold yellow for the AI. Plain gold stays a neutral accent only.
const UI_TEAM = { you: '#FF786B', ai: '#FFD65A' };

// Seeded RNG so screenshot scenes (?shot=...&seed=n) render the same frame
// every time; normal play seeds from the clock.
const params = new URLSearchParams(location.search);
let rngState = (Number(params.get('seed')) || (Date.now() % 2147483647)) >>> 0 || 1;
function rand() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 4294967296;
}
function gauss() { return (rand() + rand() + rand() - 1.5) / 1.5; } // -1..1, centred
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

let stones = [];
let thrown = { you: 0, ai: 0 };
let score = { you: 0, ai: 0 };
let endNo = 1;
let hammer = 'you'; // who throws last this end
let turn = 'you';
let moving = null; // the stone just thrown, while anything still slides
let busy = false;
let gameOver = false;
let aim = { x: HOUSE.x, y: HOUSE.y };
let curl = 0; // -1..1, set with A/D
let charging = false;
let power = 0;
let powerDir = 1;
let sweeping = false;
let brushTrail = []; // {x, y, life} swept-ice marks
let banner = '';
let bannerUntil = 0;
let message = '';
let muted = false;
let endTimer = 0;
let endScores = []; // per-end {you, ai} for the broadcast scorecard
let particles = []; // ice spray: {x, y, vx, vy, life, size}
let shake = 0; // screen-shake magnitude, decays fast
let lastShot = null; // {team, type, stone, path:[{x,y}]} for Shot Analysis
let analysis = null; // {team, type, distCm, rank, outcome, path, until}
let aiCallout = null; // {text, until} broadcast strategy graphic
let releaseFlash = null; // {x, y, until} bright ring as a stone leaves the hack
let oddsCache = null; // {key, at, ms, points, inHouse, scoring, medianCm} Shot Odds

function say(text) {
  message = text;
  statusEl.textContent = text;
}
function showBanner(text, seconds = 2.2) {
  banner = text;
  bannerUntil = performance.now() + seconds * 1000;
}

// --- sound: tiny WebAudio blips, no audio files -----------------------------
let audio = null;
function beep(freq, dur = 0.09, gain = 0.1, type = 'sine') {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    osc.connect(g).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + dur);
  } catch { /* sound is decoration; never break the game for it */ }
}
function clack(strength) {
  beep(120 + strength * 160, 0.07, clamp(0.05 + strength * 0.16, 0, 0.22), 'triangle');
}

// === rules & match flow =======================================================
function resetMatch() {
  score = { you: 0, ai: 0 };
  endScores = [];
  endNo = 1;
  hammer = 'you';
  gameOver = false;
  analysis = null;
  aiCallout = null;
  particles = [];
  startEnd();
}
function startEnd() {
  stones = [];
  thrown = { you: 0, ai: 0 };
  moving = null;
  brushTrail = [];
  busy = false;
  analysis = null;
  // The hammer team throws last, so the other team leads off. The end and
  // hammer live in a compact pill under the title, never over the ice.
  turn = hammer === 'you' ? 'ai' : 'you';
  if (turn === 'ai') {
    say('AI leads off this end…');
    busy = true;
    setTimeout(aiThrow, 1000);
  } else {
    say('Your throw. Aim with the mouse, hold to charge, release to deliver.');
  }
}
function spray(x, y, count, power, color) {
  // Juice uses Math.random so it never spends gameplay RNG state.
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.25 + Math.random() * 0.75) * power;
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * 0.18,
      life: 1, decay: 1.6 + Math.random() * 1.6, size: 1.4 + Math.random() * 2.6,
      color: color || '255,255,255',
    });
  }
  if (particles.length > 420) particles.splice(0, particles.length - 420);
}
function throwStone(team, angle, speed, stoneCurl, type = 'Draw') {
  const stone = {
    x: HACK.x, y: HACK.y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    curl: stoneCurl, team, spin: 0, out: false, highlightUntil: 0,
  };
  stones.push(stone);
  thrown[team] += 1;
  moving = stone;
  busy = true;
  lastShot = { team, type, stone, path: [{ x: HACK.x, y: HACK.y }] };
  releaseFlash = { x: HACK.x, y: HACK.y, until: performance.now() + 320 };
  spray(HACK.x + 14, HACK.y, 16, 90);
  beep(team === 'you' ? 520 : 380, 0.1, 0.08);
  return stone;
}
// Shot Analysis: grade the stone that just stopped, broadcast-style.
function analyseShot() {
  if (!lastShot) return;
  const s = lastShot.stone;
  const d = dist(s, HOUSE);
  const live = liveStones().sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  const rank = live.indexOf(s) + 1; // 0 when the stone is out of the house
  const oppBest = Math.min(...stones
    .filter((o) => o.team !== s.team && !o.out)
    .map((o) => dist(o, HOUSE)), Infinity);
  let outcome;
  if (s.out) outcome = 'Out of play';
  else if (rank === 1) outcome = 'Shot stone — scoring';
  else if (rank > 0 && d < oppBest) outcome = 'Scoring position';
  else if (rank > 0) outcome = 'In the house';
  else if (s.x < HOUSE.x - RINGS[0] && Math.abs(s.y - HOUSE.y) < RINGS[0]) outcome = 'Guard position';
  else outcome = 'Out of the house';
  analysis = {
    team: s.team,
    type: lastShot.type,
    distCm: Math.round(d * 183 / RINGS[0]), // house radius is 6ft = 183cm
    rank,
    outcome,
    path: lastShot.path,
    shownAt: performance.now(),
    until: performance.now() + 2400,
  };
  if (rank === 1) spray(s.x, s.y - 10, 22, 70, s.team === 'you' ? '255,138,118' : '255,217,77');
}
function speedFor(distance, extra = 0) {
  return Math.sqrt(2 * FRICTION * Math.max(distance, 10)) + extra;
}
function afterThrow() {
  moving = null;
  busy = false;
  analyseShot();
  if (thrown.you >= STONES_PER_END && thrown.ai >= STONES_PER_END) return scoreEnd();
  turn = turn === 'you' ? 'ai' : 'you';
  if (turn === 'ai') {
    say('AI skip is reading the house…');
    busy = true;
    setTimeout(aiThrow, 850);
  } else {
    const left = STONES_PER_END - thrown.you;
    say(`Your throw — ${left} stone${left === 1 ? '' : 's'} left this end.`);
  }
}
function liveStones() {
  return stones.filter((s) => !s.out && dist(s, HOUSE) <= RINGS[0] + STONE_R);
}
function scoreEnd() {
  const live = liveStones();
  const lying = scoringStones();
  const winner = lying.team;
  const points = lying.stones.length;
  endScores[endNo - 1] = {
    you: winner === 'you' ? points : 0,
    ai: winner === 'ai' ? points : 0,
  };
  if (winner) {
    score[winner] += points;
    hammer = winner === 'you' ? 'ai' : 'you'; // loser of the end gets the hammer
    beep(winner === 'you' ? 880 : 220, 0.28, 0.14);
    const bestStone = live.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    if (bestStone) spray(bestStone.x, bestStone.y - 12, 30, 95, winner === 'you' ? '255,211,77' : '255,217,77');
  }
  const line = winner
    ? `End ${endNo}: ${winner === 'you' ? 'you score' : 'AI scores'} ${points}!`
    : `End ${endNo}: blank end — nobody scores, hammer stays.`;
  showBanner(line, 2.6);
  if (endNo >= ENDS) {
    gameOver = true;
    busy = true;
    const verdict = score.you > score.ai
      ? 'You win the match!'
      : score.ai > score.you ? 'AI takes the match.' : 'Dead heat — a draw!';
    say(`${line} Final score ${score.you}–${score.ai}. ${verdict} Press R to play again.`);
    return;
  }
  say(`${line} Score ${score.you}–${score.ai}. Next end coming up…`);
  endNo += 1;
  busy = true;
  endTimer = setTimeout(startEnd, 2700);
}

// === scoring ==================================================================
// Who lies, and by how many: the live stones of the closest team that beat
// the opponent's best. Shared by scoreEnd, the measurement lines and the
// Shot Odds grading so every graphic agrees with the rules.
function scoringStones() {
  const live = liveStones();
  const best = { you: Infinity, ai: Infinity };
  for (const s of live) best[s.team] = Math.min(best[s.team], dist(s, HOUSE));
  if (best.you === best.ai) return { team: null, stones: [] };
  const team = best.you < best.ai ? 'you' : 'ai';
  const oppBest = team === 'you' ? best.ai : best.you;
  return { team, stones: live.filter((s) => s.team === team && dist(s, HOUSE) < oppBest) };
}
// Broadcast measurement graphic: a line from the button to every stone that
// currently counts, a gold ring on each, and a YOU COUNT n / AI COUNTS n tag in the
// quiet band above the house. Shown once a stone stops and at the end, never
// while aiming — the ice belongs to the shot in that phase.
function drawScoringLines() {
  const { team, stones: lying } = scoringStones();
  if (!team || !lying.length) return;
  ctx.save();
  for (const s of lying) {
    ctx.beginPath();
    ctx.moveTo(HOUSE.x, HOUSE.y);
    ctx.lineTo(s.x, s.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.strokeStyle = team === 'you' ? 'rgba(227,63,46,0.9)' : 'rgba(214,158,4,0.95)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x, s.y, STONE_R + 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,211,77,0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(HOUSE.x, HOUSE.y, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd34d';
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,58,92,0.8)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const label = team === 'you' ? `YOU COUNT ${lying.length}` : `AI COUNTS ${lying.length}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 40;
  const x = HOUSE.x - w / 2;
  const y = SHEET.top + 18;
  roundRect(x, y, w, 28, 14);
  ctx.fillStyle = 'rgba(6,24,43,0.85)';
  ctx.fill();
  ctx.strokeStyle = UI_TEAM[team];
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 16, y + 14, 5, 0, Math.PI * 2);
  ctx.fillStyle = UI_TEAM[team];
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = UI_TEAM[team];
  ctx.fillText(label, x + 27, y + 19.5);
  ctx.restore();
}

// === AI skip ==================================================================
function aiThrow() {
  if (gameOver || turn !== 'ai' || thrown.ai >= STONES_PER_END) return;
  const mine = stones.filter((s) => s.team === 'ai' && !s.out);
  const theirs = stones.filter((s) => s.team === 'you' && !s.out);
  const bestMine = mine.length ? Math.min(...mine.map((s) => dist(s, HOUSE))) : Infinity;
  const bestTheirs = theirs.length ? Math.min(...theirs.map((s) => dist(s, HOUSE))) : Infinity;
  const lastStone = thrown.ai === STONES_PER_END - 1;
  let tx = HOUSE.x + gauss() * 30;
  let ty = HOUSE.y + gauss() * 30;
  let extra = gauss() * 8;
  let call = 'AI draws toward the button…';
  let type = 'Draw';
  let strategy = 'Drawing to the button';

  if (bestTheirs < bestMine && bestTheirs < RINGS[0] && rand() < 0.74) {
    // Takeout: you sit shot, so hit your best stone hard and roll.
    const target = theirs.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    tx = target.x + gauss() * 8;
    ty = target.y + gauss() * 8;
    extra = 62 + rand() * 34;
    call = 'AI skip calls the takeout!';
    type = 'Takeout';
    strategy = 'Takeout — removing your shot stone';
  } else if (bestMine < bestTheirs && bestMine < RINGS[2] && !lastStone && rand() < 0.55) {
    // Guard: protect a shot stone sitting in the four-foot.
    tx = HOUSE.x - 190 + gauss() * 22;
    ty = HOUSE.y + gauss() * 52;
    call = 'AI throws a guard in front of the house.';
    type = 'Guard';
    strategy = 'Guarding the shot stone';
  } else if (bestTheirs < RINGS[2] && rand() < 0.4) {
    // Freeze: come to rest touching your stone so it cannot be removed cleanly.
    const target = theirs.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    tx = target.x - STONE_R * 2 - 4;
    ty = target.y + gauss() * 10;
    call = 'AI freezes onto your stone.';
    type = 'Freeze';
    strategy = 'Freezing onto your stone';
  } else if (lastStone && bestMine < bestTheirs) {
    call = 'AI draws for the extra point…';
    strategy = 'Drawing for the extra point';
  } else if (bestTheirs < bestMine) {
    strategy = 'Outscoring your closest stone';
  }
  say(call);
  aiCallout = { text: strategy, until: performance.now() + 2600 };
  const angle = Math.atan2(ty - HACK.y, tx - HACK.x) + gauss() * 0.007;
  throwStone('ai', angle, speedFor(dist({ x: tx, y: ty }, HACK), extra), gauss() * 0.55, type);
}

// === physics ==================================================================
function physics(dt) {
  let anyMoving = false;
  for (const s of stones) {
    if (s.out) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= 0) continue;
    anyMoving = true;
    const swept = sweeping && s === moving && s.team === 'you';
    const friction = FRICTION * (swept ? 0.42 : 1);
    // Curl: lateral bend grows as the stone slows — real curling behaviour.
    // Sweeping straightens the line as well as stretching the run.
    const bend = s.curl * 30 * (1 - Math.min(speed / 320, 1)) * (swept ? 0.3 : 1);
    const px = -s.vy / speed;
    const py = s.vx / speed;
    s.vx += px * bend * dt;
    s.vy += py * bend * dt;
    const next = Math.max(0, speed - friction * dt);
    if (next === 0) { s.vx = 0; s.vy = 0; } else { s.vx *= next / speed; s.vy *= next / speed; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.spin += speed * dt * 0.02 * (s.curl >= 0 ? 1 : -1);
    if (swept && speed > 30) {
      brushTrail.push({ x: s.x + gauss() * 16, y: s.y + gauss() * 16, life: 1 });
      if (brushTrail.length > 260) brushTrail.shift();
      spray(s.x + 18, s.y + gauss() * 14, 2, 55);
    }
    // Record the thrown stone's line for the Shot Analysis replay.
    if (s === moving && lastShot && lastShot.stone === s) {
      const last = lastShot.path[lastShot.path.length - 1];
      if (Math.hypot(s.x - last.x, s.y - last.y) > 7) lastShot.path.push({ x: s.x, y: s.y });
    }
    // Side boards bounce softly; past the back line or behind the hack is out.
    if (s.y < SHEET.top + STONE_R) { s.y = SHEET.top + STONE_R; s.vy = Math.abs(s.vy) * 0.5; }
    if (s.y > SHEET.bottom - STONE_R) { s.y = SHEET.bottom - STONE_R; s.vy = -Math.abs(s.vy) * 0.5; }
    if (s.x > SHEET.right - 6 || s.x < SHEET.left + 6) {
      s.out = true;
      s.vx = 0; s.vy = 0;
      say('That stone slides out of play.');
    }
  }
  // Stone-on-stone: equal mass, near-elastic, with a clack scaled by impact.
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      if (a.out || b.out) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d === 0 || d >= STONE_R * 2) continue;
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (STONE_R * 2 - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const impulse = -vn * 0.92;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        if (Math.abs(vn) > 22) {
          clack(clamp(Math.abs(vn) / 260, 0, 1));
          // Contact flash, ice spray and a shake scaled to the hit.
          const strength = clamp(Math.abs(vn) / 260, 0, 1);
          spray((a.x + b.x) / 2, (a.y + b.y) / 2, 6 + Math.round(strength * 16), 60 + strength * 130);
          shake = Math.max(shake, strength * 5);
          a.highlightUntil = performance.now() + 450;
          b.highlightUntil = performance.now() + 450;
        }
      }
    }
  }
  for (const mark of brushTrail) mark.life -= dt * 0.25;
  brushTrail = brushTrail.filter((m) => m.life > 0);
  if (moving && !anyMoving) afterThrow();
}

// === rendering ================================================================
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// The sheet is pre-rendered once: layered ice shading, grain, skate marks,
// sparkle and a house with real depth — premium texture at zero frame cost.
let sheetImage = null;
function renderSheet() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rr = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  // Deterministic decoration RNG (never spends gameplay RNG state).
  let seed = 987654321;
  const deco = () => {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed / 4294967296;
  };
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b2c4e');
  bg.addColorStop(0.5, '#082038');
  bg.addColorStop(1, '#051627');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Arena glow behind the sheet.
  const glow = g.createRadialGradient(640, 392, 120, 640, 392, 760);
  glow.addColorStop(0, 'rgba(87,182,255,0.16)');
  glow.addColorStop(1, 'rgba(87,182,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // Sheet drop shadow, then the ice itself.
  rr(SHEET.left + 4, SHEET.top + 10, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 24);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fill();
  const ice = g.createLinearGradient(SHEET.left, SHEET.top, SHEET.right, SHEET.bottom);
  ice.addColorStop(0, '#f2f9ff');
  ice.addColorStop(0.45, '#dceffb');
  ice.addColorStop(0.78, '#c7e3f7');
  ice.addColorStop(1, '#b4d6f2');
  rr(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  g.fillStyle = ice;
  g.fill();
  g.save();
  rr(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  g.clip();
  // Large-scale arena lighting, not decoration: a bright centre falling off
  // toward the edges, a soft blue vignette, and one directional light raking
  // in from the upper left so the sheet reads as a lit surface.
  const centreLight = g.createRadialGradient(660, 384, 90, 660, 392, 780);
  centreLight.addColorStop(0, 'rgba(255,255,255,0.20)');
  centreLight.addColorStop(0.55, 'rgba(255,255,255,0.04)');
  centreLight.addColorStop(1, 'rgba(58,112,170,0.16)');
  g.fillStyle = centreLight;
  g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
  const rake = g.createLinearGradient(SHEET.left, SHEET.top, SHEET.right, SHEET.bottom);
  rake.addColorStop(0, 'rgba(255,255,255,0.13)');
  rake.addColorStop(0.45, 'rgba(255,255,255,0)');
  rake.addColorStop(1, 'rgba(52,104,164,0.13)');
  g.fillStyle = rake;
  g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
  // Edge vignette on all four sides, deepest along the bottom board.
  const vig = (x0, y0, x1, y1, a) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, `rgba(46,96,152,${a})`);
    grad.addColorStop(1, 'rgba(46,96,152,0)');
    g.fillStyle = grad;
    g.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
  };
  vig(0, SHEET.top, 0, SHEET.top + 110, 0.14);
  vig(0, SHEET.bottom, 0, SHEET.bottom - 130, 0.18);
  vig(SHEET.left, 0, SHEET.left + 130, 0, 0.12);
  vig(SHEET.right, 0, SHEET.right - 130, 0, 0.12);
  // A few broad, barely-there colour patches so the ice is never one flat tone.
  for (let i = 0; i < 9; i++) {
    const x = SHEET.left + deco() * (SHEET.right - SHEET.left);
    const y = SHEET.top + deco() * (SHEET.bottom - SHEET.top);
    const r = 130 + deco() * 240;
    const patch = g.createRadialGradient(x, y, 0, x, y, r);
    const tint = deco() > 0.5 ? '255,255,255' : '110,168,222';
    patch.addColorStop(0, `rgba(${tint},${0.04 + deco() * 0.04})`);
    patch.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = patch;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fine pebble grain, kept faint enough to feel rather than see.
  for (let i = 0; i < 1500; i++) {
    const x = SHEET.left + deco() * (SHEET.right - SHEET.left);
    const y = SHEET.top + deco() * (SHEET.bottom - SHEET.top);
    g.fillStyle = deco() > 0.5 ? 'rgba(255,255,255,0.20)' : 'rgba(120,170,215,0.12)';
    g.fillRect(x, y, 1.4, 1.4);
  }
  // Faint scrape and sweep marks along the playing line — worn ice, no sparkle.
  for (let i = 0; i < 70; i++) {
    const x = SHEET.left + deco() * (SHEET.right - SHEET.left);
    const y = HOUSE.y + (deco() - 0.5) * 360;
    const len = 30 + deco() * 140;
    const tilt = (deco() - 0.5) * 0.13;
    g.strokeStyle = `rgba(255,255,255,${0.04 + deco() * 0.06})`;
    g.lineWidth = 1 + deco() * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + len * tilt);
    g.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const x = 240 + deco() * 760;
    const y = HOUSE.y + (deco() - 0.5) * 240;
    g.strokeStyle = `rgba(140,185,225,${0.05 + deco() * 0.05})`;
    g.lineWidth = 5 + deco() * 7;
    g.beginPath();
    g.arc(x, y, 26 + deco() * 44, deco() * 0.8, deco() * 0.8 + 0.7);
    g.stroke();
  }
  // Centre line, hog lines, tee and back lines.
  g.strokeStyle = 'rgba(70,130,190,0.45)';
  g.lineWidth = 2;
  g.setLineDash([12, 9]);
  g.beginPath(); g.moveTo(SHEET.left, HOUSE.y); g.lineTo(SHEET.right, HOUSE.y); g.stroke();
  g.setLineDash([]);
  g.strokeStyle = 'rgba(227,63,46,0.65)';
  g.lineWidth = 5;
  for (const x of [392, HOUSE.x - RINGS[0] - 96]) {
    g.beginPath(); g.moveTo(x, SHEET.top + 14); g.lineTo(x, SHEET.bottom - 14); g.stroke();
  }
  g.strokeStyle = 'rgba(30,80,130,0.55)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(HOUSE.x, SHEET.top + 14); g.lineTo(HOUSE.x, SHEET.bottom - 14); g.stroke();
  g.beginPath(); g.moveTo(HOUSE.x + RINGS[0] + 34, SHEET.top + 14); g.lineTo(HOUSE.x + RINGS[0] + 34, SHEET.bottom - 14); g.stroke();

  // The house with depth: outer shadow, gradient rings, crisp boundaries,
  // a radial sheen and a proper button target.
  const houseShadow = g.createRadialGradient(HOUSE.x + 6, HOUSE.y + 12, RINGS[0] * 0.55, HOUSE.x + 6, HOUSE.y + 12, RINGS[0] + 26);
  houseShadow.addColorStop(0, 'rgba(30,80,130,0)');
  houseShadow.addColorStop(0.78, 'rgba(30,80,130,0.20)');
  houseShadow.addColorStop(1, 'rgba(30,80,130,0)');
  g.beginPath();
  g.ellipse(HOUSE.x + 6, HOUSE.y + 12, RINGS[0] + 26, (RINGS[0] + 26) * 0.97, 0, 0, Math.PI * 2);
  g.fillStyle = houseShadow;
  g.fill();
  const ringStops = [
    ['#4a9be0', '#2f7fd0', '#1f63ab'],
    ['#ffffff', '#f4f9fd', '#d9e7f2'],
    ['#f2604a', '#e33f2e', '#b92a1c'],
    ['#ffffff', '#f7fbfe', '#ddeaf4'],
  ];
  RINGS.forEach((r, i) => {
    const grad = g.createRadialGradient(HOUSE.x - r * 0.35, HOUSE.y - r * 0.4, r * 0.1, HOUSE.x, HOUSE.y, r);
    grad.addColorStop(0, ringStops[i][0]);
    grad.addColorStop(0.62, ringStops[i][1]);
    grad.addColorStop(1, ringStops[i][2]);
    g.beginPath();
    g.arc(HOUSE.x, HOUSE.y, r, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = 'rgba(24,62,98,0.5)';
    g.lineWidth = 1.6;
    g.stroke();
    g.beginPath();
    g.arc(HOUSE.x, HOUSE.y, r - 3.5, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 1;
    g.stroke();
  });
  const sheen = g.createRadialGradient(HOUSE.x - 62, HOUSE.y - 74, 8, HOUSE.x, HOUSE.y, RINGS[0]);
  sheen.addColorStop(0, 'rgba(255,255,255,0.34)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  g.beginPath();
  g.arc(HOUSE.x, HOUSE.y, RINGS[0], 0, Math.PI * 2);
  g.fillStyle = sheen;
  g.fill();
  g.beginPath();
  g.arc(HOUSE.x, HOUSE.y, 7, 0, Math.PI * 2);
  g.fillStyle = '#123a5c';
  g.fill();
  g.beginPath();
  g.arc(HOUSE.x - 2, HOUSE.y - 2, 2.4, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.restore();
  // Sheet edge highlight.
  rr(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  g.strokeStyle = 'rgba(160,210,250,0.55)';
  g.lineWidth = 2;
  g.stroke();

  // Hack and labels.
  g.fillStyle = '#34506b';
  rr(HACK.x - 30, HACK.y - 8, 40, 16, 6);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  rr(HACK.x - 30, HACK.y - 8, 40, 5, 3);
  g.fill();
  // One quiet label only: the house and hack read for themselves.
  g.fillStyle = 'rgba(18,58,92,0.42)';
  g.font = '700 11.5px system-ui, sans-serif';
  g.fillText('HOG LINE', 360, SHEET.top + 30);
  return c;
}
function drawSheet() {
  sheetImage = sheetImage || renderSheet();
  ctx.drawImage(sheetImage, 0, 0);
  // Brush trail: swept ice shines brighter where the broom has been.
  ctx.save();
  roundRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  ctx.clip();
  for (const mark of brushTrail) {
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, 11, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.22 * mark.life})`;
    ctx.fill();
  }
  ctx.restore();
  // Release flash as the stone leaves the hack.
  if (releaseFlash && performance.now() < releaseFlash.until) {
    const t = 1 - (releaseFlash.until - performance.now()) / 320;
    ctx.beginPath();
    ctx.arc(releaseFlash.x + 16, releaseFlash.y, STONE_R + t * 22, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - t)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}
function drawStone(s) {
  if (s.out) return;
  const team = TEAMS[s.team];
  ctx.save();
  ctx.translate(s.x, s.y);
  // Elliptical contact shadow, offset down-right with the arena light so the
  // stone sits on the ice instead of floating over it.
  const shadow = ctx.createRadialGradient(3, 9, 2, 3, 9, STONE_R + 6);
  shadow.addColorStop(0, 'rgba(16,44,72,0.46)');
  shadow.addColorStop(0.62, 'rgba(16,44,72,0.26)');
  shadow.addColorStop(1, 'rgba(16,44,72,0)');
  ctx.beginPath();
  ctx.ellipse(3, 9, STONE_R + 6, (STONE_R + 6) * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = shadow;
  ctx.fill();
  // Tight dark contact line directly under the running band.
  ctx.beginPath();
  ctx.ellipse(1.5, 6, STONE_R * 0.94, STONE_R * 0.78, 0, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = 'rgba(16,44,72,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Metallic rim: conic sweep of steel tones where the browser supports it.
  // Pale halo plus a dark outline: a red stone on the red ring (or yellow on
  // the button) must never dissolve into the paint beneath it.
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R + 1.6, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R, 0, Math.PI * 2);
  if (ctx.createConicGradient) {
    const rim = ctx.createConicGradient(-0.7, 0, 0);
    rim.addColorStop(0, '#f4f8fc');
    rim.addColorStop(0.22, '#9fb2c6');
    rim.addColorStop(0.45, '#e6eef6');
    rim.addColorStop(0.68, '#7e93a9');
    rim.addColorStop(0.86, '#cfdce9');
    rim.addColorStop(1, '#f4f8fc');
    ctx.fillStyle = rim;
  } else {
    ctx.fillStyle = '#c3d2e0';
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(22,42,64,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Dark groove separates the polished metal rim from the granite centre.
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R * 0.86, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(40,62,86,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Granite body: blue-grey stone, clearly duller than the rim, lit from the
  // upper left like everything else on the sheet.
  const body = ctx.createRadialGradient(-8, -9, 2, 0, 0, STONE_R * 0.84);
  body.addColorStop(0, '#d7dee6');
  body.addColorStop(0.5, '#a7b4c2');
  body.addColorStop(0.85, '#7d8fa1');
  body.addColorStop(1, '#5d7185');
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R * 0.84, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  // Granite speckle in the visible ring between rim and top plate. Fixed
  // offsets, turned with the stone, so the texture belongs to the stone.
  ctx.save();
  ctx.rotate(s.spin || 0);
  for (let i = 0; i < 64; i++) {
    const a = i * 2.39996; // golden-angle scatter
    const r = STONE_R * (0.60 + ((i * 37) % 10) / 10 * 0.21);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 0.8 + ((i * 13) % 3) * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = i % 3 ? 'rgba(38,52,68,0.55)' : 'rgba(240,245,250,0.6)';
    ctx.fill();
  }
  ctx.restore();
  // Coloured top plate under the handle.
  const plate = ctx.createRadialGradient(-5, -6, 2, 0, 0, STONE_R * 0.7);
  plate.addColorStop(0, team.light);
  plate.addColorStop(0.55, team.color);
  plate.addColorStop(1, team.dark);
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R * 0.7, 0, Math.PI * 2);
  ctx.fillStyle = plate;
  ctx.fill();
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Handle with real geometry: two posts rise from the plate and carry the
  // grip bar, so it reads as a handle you could pick up, not a stripe.
  ctx.save();
  ctx.rotate(s.spin || 0);
  ctx.fillStyle = 'rgba(10,30,50,0.32)';
  roundRect(-STONE_R * 0.56, 0, STONE_R * 1.12, 9, 4.5);
  ctx.fill();
  for (const px of [-STONE_R * 0.42, STONE_R * 0.42]) {
    const post = ctx.createLinearGradient(px - 4, 0, px + 4, 0);
    post.addColorStop(0, '#8fa5ba');
    post.addColorStop(0.45, '#e8eff6');
    post.addColorStop(1, '#7289a0');
    ctx.fillStyle = post;
    roundRect(px - 3.6, -3, 7.2, 9, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,95,120,0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  // Saturated team-colour grip: the handle cap is the stone's identity.
  const handle = ctx.createLinearGradient(0, -7, 0, 3);
  handle.addColorStop(0, team.light);
  handle.addColorStop(0.45, team.color);
  handle.addColorStop(1, team.dark);
  ctx.fillStyle = handle;
  roundRect(-STONE_R * 0.58, -7, STONE_R * 1.16, 9.5, 4.75);
  ctx.fill();
  ctx.strokeStyle = team.dark;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  roundRect(-STONE_R * 0.5, -6.2, STONE_R, 2.4, 1.2);
  ctx.fill();
  ctx.restore();
  // Directional highlight crescent.
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R - 2.5, Math.PI * 0.95, Math.PI * 1.55);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Impact highlight ring.
  if (s.highlightUntil && performance.now() < s.highlightUntil) {
    const t = (s.highlightUntil - performance.now()) / 450;
    ctx.beginPath();
    ctx.arc(0, 0, STONE_R + 4 + (1 - t) * 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,211,77,${0.85 * t})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}
function predictPoints(curlValue, speed) {
  const angle = Math.atan2(aim.y - HACK.y, aim.x - HACK.x);
  let x = HACK.x;
  let y = HACK.y;
  let vx = Math.cos(angle) * speed;
  let vy = Math.sin(angle) * speed;
  const dt = 0.045;
  const points = [{ x, y }];
  for (let i = 0; i < 240; i++) {
    const speedNow = Math.hypot(vx, vy);
    if (speedNow <= 0) break;
    const bend = curlValue * 30 * (1 - Math.min(speedNow / 320, 1));
    vx += (-vy / speedNow) * bend * dt;
    vy += (vx / speedNow) * bend * dt;
    const next = Math.max(0, speedNow - FRICTION * dt);
    vx *= next / speedNow;
    vy *= next / speedNow;
    x += vx * dt;
    y += vy * dt;
    points.push({ x, y });
    if (x > SHEET.right || y < SHEET.top || y > SHEET.bottom) break;
  }
  return points;
}
// === Shot Odds (Monte Carlo) ==================================================
// The signature graphic: while you aim or charge, run the throw through the
// real physics 96 times with small human errors in weight, line and curl —
// collisions with the stones already in play included — and paint where the
// stone finishes. Gold dots count, red dots are in the house, grey dots miss.
// Recomputed at most every 140 ms and only when the shot actually changed,
// so aiming stays at full frame rate.
function simulateThrow(angle, speed, curlValue) {
  const sim = stones.filter((s) => !s.out)
    .map((s) => ({ x: s.x, y: s.y, vx: 0, vy: 0, curl: s.curl || 0, team: s.team, out: false }));
  const me = {
    x: HACK.x, y: HACK.y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    curl: curlValue, team: 'you', out: false,
  };
  sim.push(me);
  const dt = 0.075;
  for (let step = 0; step < 160; step++) {
    let anyMoving = false;
    for (const s of sim) {
      if (s.out) continue;
      const v = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
      if (v < 3) { s.vx = 0; s.vy = 0; continue; }
      anyMoving = true;
      const bend = s.curl * 30 * (1 - Math.min(v / 320, 1));
      s.vx += (-s.vy / v) * bend * dt;
      s.vy += (s.vx / v) * bend * dt;
      const next = Math.max(0, v - FRICTION * dt);
      if (next === 0) { s.vx = 0; s.vy = 0; } else { s.vx *= next / v; s.vy *= next / v; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < SHEET.top + STONE_R) { s.y = SHEET.top + STONE_R; s.vy = Math.abs(s.vy) * 0.5; }
      if (s.y > SHEET.bottom - STONE_R) { s.y = SHEET.bottom - STONE_R; s.vy = -Math.abs(s.vy) * 0.5; }
      if (s.x > SHEET.right - 6 || s.x < SHEET.left + 6) { s.out = true; s.vx = 0; s.vy = 0; }
    }
    for (let i = 0; i < sim.length; i++) {
      for (let j = i + 1; j < sim.length; j++) {
        const a = sim[i];
        const b = sim[j];
        if (a.out || b.out) continue;
        if (a.vx === 0 && a.vy === 0 && b.vx === 0 && b.vy === 0) continue;
        const dx = b.x - a.x;
        if (dx > STONE_R * 2 || dx < -STONE_R * 2) continue;
        const dy = b.y - a.y;
        if (dy > STONE_R * 2 || dy < -STONE_R * 2) continue;
        const d = Math.hypot(dx, dy);
        if (d === 0 || d >= STONE_R * 2) continue;
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (STONE_R * 2 - d) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn < 0) {
          const impulse = -vn * 0.92;
          a.vx -= impulse * nx; a.vy -= impulse * ny;
          b.vx += impulse * nx; b.vy += impulse * ny;
        }
      }
    }
    if (!anyMoving) break;
  }
  const oppBest = Math.min(...sim
    .filter((s) => s.team === 'ai' && !s.out)
    .map((s) => dist(s, HOUSE)), Infinity);
  const d = dist(me, HOUSE);
  return {
    x: me.x, y: me.y, d,
    inHouse: !me.out && d <= RINGS[0] + STONE_R,
    scoring: !me.out && d <= RINGS[0] + STONE_R && d < oppBest,
  };
}
function shotOdds(speed) {
  const angle = Math.atan2(aim.y - HACK.y, aim.x - HACK.x);
  const key = [
    Math.round(aim.x / 4), Math.round(aim.y / 4),
    Math.round(curl * 50), Math.round(speed / 2),
    stones.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`).join(';'),
  ].join('|');
  const now = performance.now();
  if (oddsCache && (oddsCache.key === key || now - oddsCache.at < 140)) return oddsCache;
  const t0 = performance.now();
  const points = [];
  let inHouse = 0;
  let scoring = 0;
  const dists = [];
  for (let i = 0; i < 96; i++) {
    // Human error in weight, line and curl (gauss() is centred, sd ~1/3).
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    const r = simulateThrow(
      angle + g() * 0.022,
      speed * (1 + g() * 0.065),
      curl + g() * 0.28,
    );
    points.push(r);
    if (r.inHouse) inHouse += 1;
    if (r.scoring) scoring += 1;
    dists.push(r.d);
  }
  dists.sort((a, b) => a - b);
  oddsCache = {
    key, at: now, ms: performance.now() - t0, points,
    inHouse: Math.round(inHouse / points.length * 100),
    scoring: Math.round(scoring / points.length * 100),
    medianCm: Math.round(dists[Math.floor(dists.length / 2)] * 183 / RINGS[0]),
  };
  return oddsCache;
}
function drawShotOdds(speed) {
  const odds = shotOdds(speed);
  ctx.save();
  // Landing cloud first, under the aim line: gold counts, red is in, grey
  // misses. Kept translucent so the cloud reads as a spread, not noise.
  // Faint confidence outline from the simulated spread itself.
  if (odds.points.length > 8) {
    const cx = odds.points.reduce((a, p) => a + p.x, 0) / odds.points.length;
    const cy = odds.points.reduce((a, p) => a + p.y, 0) / odds.points.length;
    const rx = Math.sqrt(odds.points.reduce((a, p) => a + (p.x - cx) ** 2, 0) / odds.points.length) * 1.7 + 12;
    const ry = Math.sqrt(odds.points.reduce((a, p) => a + (p.y - cy) ** 2, 0) / odds.points.length) * 1.7 + 12;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(227,63,46,0.20)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const p of odds.points) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.scoring ? 3.0 : 2.5, 0, Math.PI * 2);
    ctx.fillStyle = p.scoring ? 'rgba(255,183,5,0.62)'
      : p.inHouse ? 'rgba(227,63,46,0.38)' : 'rgba(90,120,150,0.26)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(18,58,92,0.55)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  // Broadcast odds panel in the sheet's quiet upper-left, clear of the line.
  const x = 62;
  const y = 500;
  const w = 398;
  const h = 66;
  roundRect(x, y, w, h, 13);
  ctx.fillStyle = 'rgba(6,24,43,0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,211,77,0.7)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillStyle = '#ffd34d';
  ctx.fillText('SHOT ODDS · 96 SIMS', x + 16, y + 21);
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillStyle = '#eaf4ff';
  ctx.fillText(`${odds.inHouse}% IN HOUSE`, x + 16, y + 48);
  const w1 = ctx.measureText(`${odds.inHouse}% IN HOUSE`).width;
  ctx.fillStyle = 'rgba(234,244,255,0.45)';
  ctx.fillText('·', x + 24 + w1, y + 48);
  ctx.fillStyle = '#ffd34d';
  ctx.fillText(`${odds.scoring}% SCORING`, x + 42 + w1, y + 48);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,244,255,0.72)';
  const median = `median ${odds.medianCm} cm`;
  ctx.fillText(median, x + w - 16 - ctx.measureText(median).width, y + 21);
  ctx.restore();
}
function predictPath() {
  // Ghost preview: simulate the throw at the current charge (or a draw weight
  // while just aiming) with the chosen curl, collisions ignored. One fine
  // translucent line in the player's colour, fading toward the endpoint —
  // a broadcast graphic, not a debug overlay.
  const speed = 130 + (charging ? power : 52) / 100 * 330;
  drawShotOdds(speed);
  const points = predictPoints(curl, speed);
  const end = points[points.length - 1];
  ctx.save();
  // Faint straight-line reference: the gap between the two lines is the curl.
  if (Math.abs(curl) > 0.08) {
    const straight = predictPoints(0, speed);
    ctx.beginPath();
    ctx.moveTo(straight[0].x, straight[0].y);
    for (const p of straight) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = 'rgba(90,140,190,0.30)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (points.length > 1) {
    const grad = ctx.createLinearGradient(HACK.x, HACK.y, end.x, end.y);
    grad.addColorStop(0, 'rgba(227,63,46,0.92)');
    grad.addColorStop(0.7, 'rgba(227,63,46,0.62)');
    grad.addColorStop(1, 'rgba(227,63,46,0.30)');
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Sparse ticks along the line, shrinking and fading with distance.
    for (let i = 10; i < points.length - 4; i += 11) {
      const t = i / (points.length - 1);
      ctx.beginPath();
      ctx.arc(points[i].x, points[i].y, 2.1 - t * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(227,63,46,${0.5 - t * 0.32})`;
      ctx.fill();
    }
  }
  // Ghost stone: barely-there fill, fine dashed rim, small endpoint marker.
  ctx.beginPath();
  ctx.arc(end.x, end.y, STONE_R, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(227,63,46,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(227,63,46,0.72)';
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(end.x, end.y, 5.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(227,63,46,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(end.x, end.y, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(227,63,46,0.85)';
  ctx.fill();
  ctx.restore();
}
function drawParticles() {
  for (const p of particles) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life + 0.4, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${p.color},${0.85 * p.life})`;
    ctx.fill();
  }
}
function updateParticles(dt) {
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 190 * dt; // spray settles back onto the ice
    p.vx *= 1 - dt * 2.2;
    p.life -= dt * p.decay;
  }
  particles = particles.filter((p) => p.life > 0);
  shake = Math.max(0, shake - dt * 26);
}
function stonePips(x, y, team, left, active) {
  for (let i = 0; i < STONES_PER_END; i++) {
    const cx = x + i * 24;
    ctx.beginPath();
    ctx.arc(cx, y, 8.5, 0, Math.PI * 2);
    if (i < left) {
      const g = ctx.createRadialGradient(cx - 3, y - 3, 1, cx, y, 8.5);
      g.addColorStop(0, TEAMS[team].light);
      g.addColorStop(1, TEAMS[team].dark);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
    }
    ctx.fill();
    ctx.strokeStyle = active && i < left ? 'rgba(255,211,77,0.95)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = active && i < left ? 2 : 1;
    ctx.stroke();
  }
}
function keycap(x, y, label, active = false) {
  ctx.font = '700 12.5px system-ui, sans-serif';
  const w = Math.max(25, ctx.measureText(label).width + 15);
  // Keycap with a lit top face and a darker bottom edge, like a real key.
  roundRect(x, y + 2, w, 22, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fill();
  const face = ctx.createLinearGradient(0, y, 0, y + 22);
  face.addColorStop(0, active ? 'rgba(255,211,77,0.42)' : 'rgba(255,255,255,0.20)');
  face.addColorStop(1, active ? 'rgba(255,211,77,0.16)' : 'rgba(255,255,255,0.07)');
  roundRect(x, y, w, 22, 6);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(255,211,77,0.9)' : 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = active ? '#ffd34d' : '#eaf4ff';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 15.5);
  ctx.textAlign = 'left';
  return w;
}
// Small hammer glyph drawn beside the hammer team's name on the scoreboard.
function hammerIcon(x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.fillStyle = color;
  roundRect(-1.6, -2, 3.2, 13, 1.6); // handle
  ctx.fill();
  roundRect(-6.5, -8, 13, 6.5, 2); // head
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  roundRect(-6.5, -8, 13, 2, 1);
  ctx.fill();
  ctx.restore();
}
function drawHud() {
  // Title block.
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText('Curl ', 46, 58);
  ctx.fillStyle = '#ffd34d';
  ctx.fillText('Clash', 46 + ctx.measureText('Curl ').width, 58);
  // Compact end/hammer pill (never a banner over the ice).
  const pill = `END ${Math.min(endNo, ENDS)}/${ENDS}  ·  ${TEAMS[hammer].name.toUpperCase()} ${hammer === 'you' ? 'HAVE' : 'HAS'} THE HAMMER`;
  ctx.font = '700 14px system-ui, sans-serif';
  const pillW = ctx.measureText(pill).width + 44;
  roundRect(46, 100, pillW, 30, 15);
  ctx.fillStyle = 'rgba(6,24,43,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,211,77,0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 115, 5, 0, Math.PI * 2);
  ctx.fillStyle = UI_TEAM[hammer];
  ctx.fill();
  ctx.fillStyle = UI_TEAM[hammer];
  ctx.fillText(pill, 78, 120);

  // Broadcast scoreboard: score, three-end scorecard, stones left. Kept
  // compact so the AI status strip fits beneath it, clear of the ice.
  roundRect(652, 18, 582, 100, 16);
  const panel = ctx.createLinearGradient(652, 18, 652, 118);
  panel.addColorStop(0, 'rgba(13,44,76,0.92)');
  panel.addColorStop(1, 'rgba(6,24,43,0.92)');
  ctx.fillStyle = panel;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,195,245,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillStyle = UI_TEAM.you;
  ctx.fillText('YOU', 680, 42);
  if (hammer === 'you') hammerIcon(680 + ctx.measureText('YOU').width + 13, 38, UI_TEAM.you);
  ctx.fillStyle = UI_TEAM.ai;
  ctx.fillText('AI', 772, 42);
  if (hammer === 'ai') hammerIcon(772 + ctx.measureText('AI').width + 13, 38, UI_TEAM.ai);
  if (!gameOver) {
    ctx.fillStyle = UI_TEAM[turn];
    const tx = turn === 'you' ? 680 : 772;
    ctx.beginPath();
    ctx.moveTo(tx, 49); ctx.lineTo(tx + 30, 49); ctx.lineTo(tx + 15, 56);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillStyle = UI_TEAM.you;
  ctx.fillText(String(score.you), 680, 92);
  ctx.fillStyle = 'rgba(234,244,255,0.55)';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText('–', 736, 88);
  ctx.fillStyle = UI_TEAM.ai;
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(String(score.ai), 772, 92);
  // Scorecard grid with breathing room: current end column highlighted,
  // future ends shown as faint dashes, totals set apart.
  const gx = 968;
  const colW = 58;
  if (!gameOver && endNo <= ENDS) {
    roundRect(gx + (Math.min(endNo, ENDS) - 1) * colW - 7, 26, colW - 8, 84, 9);
    ctx.fillStyle = 'rgba(255,211,77,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.font = '700 12px system-ui, sans-serif';
  ['E1', 'E2', 'E3', 'TOT'].forEach((h, i) => {
    const current = !gameOver && i === Math.min(endNo, ENDS) - 1;
    ctx.fillStyle = current ? '#ffd34d' : 'rgba(234,244,255,0.65)';
    ctx.fillText(h, gx + i * colW, 42);
  });
  [['you', UI_TEAM.you, 70], ['ai', UI_TEAM.ai, 100]].forEach(([team, color, y]) => {
    ctx.font = '800 19px system-ui, sans-serif';
    for (let i = 0; i < ENDS; i++) {
      if (endScores[i]) {
        ctx.fillStyle = color;
        ctx.fillText(String(endScores[i][team]), gx + i * colW + 3, y);
      } else {
        ctx.fillStyle = 'rgba(234,244,255,0.30)';
        ctx.fillText('–', gx + i * colW + 3, y);
      }
    }
    ctx.fillStyle = color;
    ctx.fillText(String(score[team]), gx + 3 * colW + 3, y);
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(gx - 20, 30); ctx.lineTo(gx - 20, 106); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(gx + 3 * colW - 12, 30); ctx.lineTo(gx + 3 * colW - 12, 106); ctx.stroke();
  // Stones left, labelled, active player lit.
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,244,255,0.65)';
  ctx.fillText('STONES LEFT', 680, 110);
  stonePips(762, 106, 'you', STONES_PER_END - thrown.you, turn === 'you' && !gameOver);
  stonePips(866, 106, 'ai', STONES_PER_END - thrown.ai, turn === 'ai' && !gameOver);

  // AI strategy: a compact status strip under the scoreboard, aligned with
  // its right edge — never over the ice, never over the HOG LINE label.
  if (aiCallout && performance.now() < aiCallout.until
      && (turn === 'ai' || (moving && moving.team === 'ai'))) {
    ctx.font = '600 13.5px system-ui, sans-serif';
    const textW = ctx.measureText(aiCallout.text).width;
    ctx.font = '800 11px system-ui, sans-serif';
    const labelW = ctx.measureText('AI STRATEGY').width;
    const w = labelW + textW + 52;
    const x = 1234 - w;
    roundRect(x, 122, w, 24, 12);
    ctx.fillStyle = 'rgba(6,24,43,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242,183,5,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 14, 134, 4, 0, Math.PI * 2);
    ctx.fillStyle = UI_TEAM.ai;
    ctx.fill();
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillStyle = UI_TEAM.ai;
    ctx.fillText('AI STRATEGY', x + 24, 138);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(234,244,255,0.92)';
    ctx.fillText(aiCallout.text, x + 24 + labelW + 12, 138.5);
  }

  // Shot Analysis: compact translucent card in the sheet's quiet corner,
  // fading in only once the stone has stopped, with a fine replay line.
  if (analysis && performance.now() < analysis.until) {
    const fadeIn = clamp((performance.now() - (analysis.shownAt || 0)) / 350, 0, 1);
    const fadeOut = clamp((analysis.until - performance.now()) / 350, 0, 1);
    const alpha = Math.min(fadeIn, fadeOut) * (moving ? 0.78 : 1);
    if (analysis.path && analysis.path.length > 1) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(analysis.path[0].x, analysis.path[0].y);
      for (const p of analysis.path) ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = analysis.team === 'you' ? 'rgba(227,63,46,0.55)' : 'rgba(214,158,4,0.6)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
    const rankText = analysis.rank === 1 ? 'Closest stone'
      : analysis.rank === 2 ? '2nd closest'
      : analysis.rank === 3 ? '3rd closest'
      : analysis.rank > 3 ? `${analysis.rank}th closest` : 'Outside the house';
    ctx.save();
    ctx.globalAlpha = alpha;
    const cardX = 62;
    const cardY = 516;
    const cardW = 238;
    const cardH = 102;
    roundRect(cardX, cardY, cardW, cardH, 12);
    ctx.fillStyle = 'rgba(7,28,49,0.80)';
    ctx.fill();
    ctx.strokeStyle = analysis.team === 'you' ? 'rgba(255,120,107,0.55)' : 'rgba(255,214,90,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cardX + 16, cardY + 20, 4, 0, Math.PI * 2);
    ctx.fillStyle = UI_TEAM[analysis.team];
    ctx.fill();
    ctx.font = '800 10.5px system-ui, sans-serif';
    ctx.fillStyle = UI_TEAM[analysis.team];
    ctx.fillText(`LAST SHOT · ${analysis.team === 'you' ? 'YOU' : 'AI'}`, cardX + 27, cardY + 24);
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillStyle = '#eaf4ff';
    ctx.fillText(analysis.type, cardX + 16, cardY + 50);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(234,244,255,0.88)';
    ctx.fillText(`${analysis.distCm} cm from the button`, cardX + 16, cardY + 72);
    ctx.fillStyle = 'rgba(234,244,255,0.68)';
    ctx.fillText(`${rankText} · ${analysis.outcome}`, cardX + 16, cardY + 91);
    ctx.restore();
  }

  // Instruction line, deliberately quieter than the ice.
  ctx.fillStyle = 'rgba(234,244,255,0.88)';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(message, W / 2, 663);
  ctx.textAlign = 'left';
  // Bottom control strip: grouped keycaps with real breathing room between
  // groups, small faded labels, and a proper curl gauge at the right end.
  roundRect(46, 678, 1188, 36, 12);
  ctx.fillStyle = 'rgba(6,24,43,0.68)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,195,245,0.26)';
  ctx.lineWidth = 1;
  ctx.stroke();
  let kx = 64;
  const label = (text) => {
    ctx.font = '500 12.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(234,244,255,0.58)';
    ctx.fillText(text, kx, 700);
    kx += ctx.measureText(text).width;
  };
  const group = () => { kx += 34; };
  kx += keycap(kx, 685, 'Mouse') + 7; label('aim'); group();
  kx += keycap(kx, 685, 'Hold', charging) + 7; label('throw'); group();
  kx += keycap(kx, 685, 'A', curl < -0.05) + 5;
  kx += keycap(kx, 685, 'D', curl > 0.05) + 7; label('curl'); group();
  kx += keycap(kx, 685, 'S', sweeping) + 7; label('sweep'); group();
  kx += keycap(kx, 685, 'R') + 7; label('restart'); group();
  kx += keycap(kx, 685, 'M', muted) + 7; label(muted ? 'unmute' : 'mute');
  // Curl gauge: labelled ends, tick marks, centre detent, lit knob off-centre.
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = '700 11.5px system-ui, sans-serif';
  ctx.fillText('CURL', 1006, 700);
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillText('L', 1052, 700);
  ctx.fillText('R', 1196, 700);
  roundRect(1068, 691, 122, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  for (const t of [-1, -0.5, 0, 0.5, 1]) {
    const tx = 1129 + t * 56;
    ctx.beginPath();
    ctx.moveTo(tx, t === 0 ? 688 : 690);
    ctx.lineTo(tx, t === 0 ? 704 : 702);
    ctx.strokeStyle = t === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.32)';
    ctx.stroke();
  }
  const knobX = 1129 + curl * 56;
  ctx.beginPath();
  ctx.arc(knobX, 696, 8, 0, Math.PI * 2);
  ctx.fillStyle = Math.abs(curl) > 0.05 ? '#ffd34d' : '#57b6ff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(knobX - 2.5, 693.5, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
  // Power meter while charging, above the strip.
  if (charging) {
    roundRect(440, 606, 400, 16, 8);
    ctx.fillStyle = 'rgba(6,24,43,0.7)';
    ctx.fill();
    const grad = ctx.createLinearGradient(440, 0, 840, 0);
    grad.addColorStop(0, '#57d977');
    grad.addColorStop(0.6, '#ffd34d');
    grad.addColorStop(1, '#ff5a47');
    roundRect(440, 606, 400 * power / 100, 16, 8);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.font = '800 16px system-ui, sans-serif';
    const pct = `${Math.round(power)}%`;
    roundRect(848, 604, ctx.measureText(pct).width + 16, 20, 10);
    ctx.fillStyle = 'rgba(6,24,43,0.85)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(pct, 856, 619);
  }
  if (sweeping && moving && moving.team === 'you') {
    // Broom head sweeping in front of the stone.
    ctx.save();
    ctx.translate(moving.x + 25, moving.y);
    ctx.rotate(Math.sin(performance.now() / 45) * 0.5);
    ctx.fillStyle = '#c98a3d';
    roundRect(-3.5, -30, 7, 40, 3.5);
    ctx.fill();
    ctx.fillStyle = '#57b6ff';
    roundRect(-14, 7, 28, 11, 5);
    ctx.fill();
    ctx.restore();
    // Small tag tucked beside the broom, not a banner over the ice.
    ctx.font = '800 10.5px system-ui, sans-serif';
    const w = ctx.measureText('SWEEPING').width + 20;
    const tagX = clamp(moving.x + 25 - w / 2 - (moving.x > 820 ? 78 : 0), SHEET.left + 8, SHEET.right - w - 8);
    const tagY = moving.y - STONE_R - 34;
    roundRect(tagX, tagY, w, 19, 9.5);
    ctx.fillStyle = 'rgba(6,24,43,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.textAlign = 'center';
    ctx.fillText('SWEEPING', tagX + w / 2, tagY + 13.5);
    ctx.textAlign = 'left';
  }
  if (banner && performance.now() < bannerUntil) {
    // End-of-end result sits in the empty band above the sheet, off the ice.
    ctx.font = '800 21px system-ui, sans-serif';
    const w = ctx.measureText(banner).width + 44;
    roundRect((W - w) / 2, 100, w, 38, 19);
    ctx.fillStyle = 'rgba(6,24,43,0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.textAlign = 'center';
    ctx.fillText(banner, W / 2, 126);
    ctx.textAlign = 'left';
  }
  if (gameOver) {
    roundRect(196, 268, 500, 190, 22);
    ctx.fillStyle = 'rgba(6,24,43,0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText(score.you > score.ai ? 'You win!' : score.ai > score.you ? 'AI wins' : 'A draw', 446, 340);
    ctx.fillStyle = '#eaf4ff';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(`Final score  You ${score.you} – ${score.ai} AI`, 446, 390);
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText('Press R for a rematch', 446, 428);
    ctx.textAlign = 'left';
  }
}
function draw() {
  ctx.save();
  if (shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }
  drawSheet();
  if (turn === 'you' && !busy && !gameOver) predictPath();
  // Small contact shadows where stones touch, so a cluster reads front-to-back
  // instead of merging into one blob.
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i];
      const b = stones[j];
      if (a.out || b.out) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d > STONE_R * 2.7) continue;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 + 4;
      const contact = ctx.createRadialGradient(mx, my, 1, mx, my, STONE_R * 0.95);
      contact.addColorStop(0, `rgba(16,44,72,${0.34 * (1 - d / (STONE_R * 2.7))})`);
      contact.addColorStop(1, 'rgba(16,44,72,0)');
      ctx.beginPath();
      ctx.ellipse(mx, my, STONE_R * 0.95, STONE_R * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = contact;
      ctx.fill();
    }
  }
  // Painter's order: stones lower on the sheet overlap stones behind them.
  for (const s of [...stones].sort((a, b) => a.y - b.y)) drawStone(s);
  if (turn === 'you' && !busy && !gameOver) {
    drawStone({ x: HACK.x, y: HACK.y, team: 'you', spin: curl * 0.7, out: false });
  }
  drawParticles();
  // Measurement lines belong to the stopped-stone and end phases, not aiming.
  if (gameOver || (analysis && performance.now() < analysis.until)) drawScoringLines();
  ctx.restore();
  drawHud();
}

// === input ====================================================================
function pointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * W / rect.width,
    y: (event.clientY - rect.top) * H / rect.height,
  };
}
function beginCharge() {
  if (turn !== 'you' || busy || gameOver) return;
  charging = true;
  power = 0;
  powerDir = 1;
}
function releaseThrow() {
  if (!charging) return;
  charging = false;
  const angle = Math.atan2(aim.y - HACK.y, aim.x - HACK.x);
  const speed = 130 + power / 100 * 330;
  say(power > 86 ? 'Big weight — takeout pace! Hold S to sweep it straight.'
    : power < 34 ? 'Soft draw weight… sweep to stretch it.'
    : 'Good weight. Hold S to sweep it home!');
  throwStone('you', angle, speed, curl, power > 86 ? 'Takeout' : power < 34 ? 'Guard / draw' : 'Draw');
  power = 0;
}
canvas.addEventListener('pointermove', (e) => { aim = pointerPos(e); });
canvas.addEventListener('pointerdown', (e) => { aim = pointerPos(e); beginCharge(); });
window.addEventListener('pointerup', releaseThrow);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') curl = clamp(curl - 0.12, -1, 1);
  if (e.code === 'KeyD' || e.code === 'ArrowRight') curl = clamp(curl + 0.12, -1, 1);
  if (e.code === 'KeyS' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') sweeping = true;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) beginCharge(); }
  if (e.code === 'KeyR') { clearTimeout(endTimer); resetMatch(); }
  if (e.code === 'KeyM') { muted = !muted; say(muted ? 'Sound off.' : 'Sound on.'); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyS' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') sweeping = false;
  if (e.code === 'Space') releaseThrow();
});

// --- screenshot scenes ------------------------------------------------------------
// ?shot=start|play|end renders a real mid-game frame from the game's own
// state (stones placed by the same rules), so the cover shows the actual game.
function place(team, x, y, spin = 0) {
  stones.push({ x, y, vx: 0, vy: 0, curl: 0, team, spin, out: false });
  thrown[team] += 1;
}
function shotScene(name) {
  clearTimeout(endTimer);
  if (name === 'start') {
    score = { you: 2, ai: 0 };
    endScores = [{ you: 2, ai: 0 }];
    endNo = 2;
    hammer = 'ai';
    turn = 'you';
    busy = false;
    place('you', HOUSE.x + 8, HOUSE.y - 48, 0.6);
    place('ai', HOUSE.x + 38, HOUSE.y + 27, -0.4);
    place('you', HOUSE.x - 198, HOUSE.y + 66, 0.2); // guard
    place('ai', HOUSE.x - 84, HOUSE.y - 70, 0.9);
    thrown = { you: 2, ai: 2 };
    aim = { x: HOUSE.x - 6, y: HOUSE.y - 44 };
    curl = 0.35;
    // Frozen mid-charge at draw weight: power meter up, Shot Odds cloud live.
    charging = true;
    power = 57;
    say('Your throw. Aim with the mouse, hold to charge, release to deliver.');
  } else if (name === 'play') {
    score = { you: 2, ai: 2 };
    endScores = [{ you: 2, ai: 0 }, { you: 0, ai: 2 }];
    endNo = 3;
    hammer = 'you';
    turn = 'you';
    // Decisive moment, last end, 2-2: the AI counts one with two more
    // stones tight around the button, guards up, and your hammer stone
    // sliding in under the broom, ~90px from the stone it must beat.
    place('ai', HOUSE.x - 14, HOUSE.y + 10, -0.7); // AI counts this one
    place('you', HOUSE.x + 30, HOUSE.y - 24, 0.8); // your best, second
    place('ai', HOUSE.x - 46, HOUSE.y - 34, 0.3); // third, tight
    place('you', HOUSE.x - 212, HOUSE.y + 46, -0.2); // your guard
    place('ai', HOUSE.x - 176, HOUSE.y - 74, 1.1); // AI guard
    thrown = { you: 4, ai: 4 }; // hammer stone sliding, none left
    const slider = { x: HOUSE.x - 98, y: HOUSE.y + 46, vx: 120, vy: -18, curl: 0.3, team: 'you', spin: 1.2, out: false };
    stones.push(slider);
    moving = slider;
    busy = true;
    sweeping = true;
    for (let i = 0; i < 110; i++) {
      const t = i / 110;
      brushTrail.push({
        x: slider.x - i * 5.2,
        y: slider.y + Math.sin(t * 5.2) * 16 + t * 26,
        life: 1 - i / 150,
      });
    }
    // Frozen juice: sweeping spray at the broom, and the AI's last shot
    // analysis, faded while your hammer stone slides.
    spray(slider.x + 26, slider.y, 26, 80);
    spray(HOUSE.x - 14, HOUSE.y + 10, 12, 55, '255,217,77');
    const replay = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      replay.push({
        x: HACK.x + (HOUSE.x - 14 - HACK.x) * t,
        y: HACK.y + (HOUSE.y + 10 - HACK.y) * t + Math.sin(t * Math.PI) * 40,
      });
    }
    analysis = {
      team: 'ai', type: 'Draw', distCm: 21, rank: 1,
      outcome: 'In the house', path: replay,
      shownAt: performance.now() - 1000,
      until: performance.now() + 60000,
    };
    say('Sweep! Beat the yellow stone and the match is yours.');
  } else if (name === 'end') {
    score = { you: 5, ai: 3 };
    endScores = [{ you: 2, ai: 0 }, { you: 0, ai: 3 }, { you: 3, ai: 0 }];
    endNo = 3;
    hammer = 'ai';
    turn = 'ai';
    // You lie three: measurement lines run to all three red stones.
    place('you', HOUSE.x - 16, HOUSE.y - 10, 0.5);
    place('you', HOUSE.x + 52, HOUSE.y + 34, -0.6);
    place('you', HOUSE.x - 64, HOUSE.y + 60, 0.1);
    place('ai', HOUSE.x + 96, HOUSE.y - 58, 0.9);
    place('ai', HOUSE.x - 64, HOUSE.y - 96, -0.3);
    thrown = { you: 4, ai: 4 };
    gameOver = true;
    busy = true;
    say('Final score 5–3. You win the match! Press R to play again.');
  }
}

// --- main loop ---------------------------------------------------------------------
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.033);
  last = now;
  if (charging && !params.get('shot')) {
    power += powerDir * dt * 82;
    if (power >= 100) { power = 100; powerDir = -1; }
    if (power <= 0) { power = 0; powerDir = 1; }
  }
  if (!params.get('shot')) {
    physics(dt);
    updateParticles(dt);
  }
  draw();
  requestAnimationFrame(loop);
}

const shot = params.get('shot');
if (shot) shotScene(shot);
else resetMatch();
requestAnimationFrame(loop);
// Exposed for local play-testing and screenshot verification only.
window.__curlClash = {
  get stones() { return stones; },
  get score() { return score; },
  get gameOver() { return gameOver; },
  get turn() { return turn; },
  get busy() { return busy; },
  get endNo() { return endNo; },
  get hammer() { return hammer; },
  get thrown() { return thrown; },
  get analysis() { return analysis; },
  get power() { return power; },
  get charging() { return charging; },
  get endScores() { return endScores; },
  get shotOdds() { return oddsCache; },
};

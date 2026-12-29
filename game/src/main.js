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
// shot stone, freezes onto yours, or calls a takeout when you sit shot.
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

// --- match flow ---------------------------------------------------------------
function resetMatch() {
  score = { you: 0, ai: 0 };
  endNo = 1;
  hammer = 'you';
  gameOver = false;
  startEnd();
}
function startEnd() {
  stones = [];
  thrown = { you: 0, ai: 0 };
  moving = null;
  brushTrail = [];
  busy = false;
  // The hammer team throws last, so the other team leads off.
  turn = hammer === 'you' ? 'ai' : 'you';
  showBanner(`End ${endNo} of ${ENDS} — ${TEAMS[hammer].name} ${hammer === 'you' ? 'have' : 'has'} the hammer`, 1.8);
  if (turn === 'ai') {
    say('AI leads off this end…');
    busy = true;
    setTimeout(aiThrow, 1000);
  } else {
    say('Your throw. Aim with the mouse, hold to charge, release to deliver.');
  }
}
function throwStone(team, angle, speed, stoneCurl) {
  const stone = {
    x: HACK.x, y: HACK.y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    curl: stoneCurl, team, spin: 0, out: false,
  };
  stones.push(stone);
  thrown[team] += 1;
  moving = stone;
  busy = true;
  beep(team === 'you' ? 520 : 380, 0.1, 0.08);
  return stone;
}
function speedFor(distance, extra = 0) {
  return Math.sqrt(2 * FRICTION * Math.max(distance, 10)) + extra;
}
function afterThrow() {
  moving = null;
  busy = false;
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
  const best = { you: Infinity, ai: Infinity };
  for (const s of live) best[s.team] = Math.min(best[s.team], dist(s, HOUSE));
  let winner = null;
  let points = 0;
  if (best.you < best.ai) {
    winner = 'you';
    points = live.filter((s) => s.team === 'you' && dist(s, HOUSE) < best.ai).length;
  } else if (best.ai < best.you) {
    winner = 'ai';
    points = live.filter((s) => s.team === 'ai' && dist(s, HOUSE) < best.you).length;
  }
  if (winner) {
    score[winner] += points;
    hammer = winner === 'you' ? 'ai' : 'you'; // loser of the end gets the hammer
    beep(winner === 'you' ? 880 : 220, 0.28, 0.14);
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

// --- the AI skip --------------------------------------------------------------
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

  if (bestTheirs < bestMine && bestTheirs < RINGS[0] && rand() < 0.74) {
    // Takeout: you sit shot, so hit your best stone hard and roll.
    const target = theirs.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    tx = target.x + gauss() * 8;
    ty = target.y + gauss() * 8;
    extra = 62 + rand() * 34;
    call = 'AI skip calls the takeout!';
  } else if (bestMine < bestTheirs && bestMine < RINGS[2] && !lastStone && rand() < 0.55) {
    // Guard: protect a shot stone sitting in the four-foot.
    tx = HOUSE.x - 190 + gauss() * 22;
    ty = HOUSE.y + gauss() * 52;
    call = 'AI throws a guard in front of the house.';
  } else if (bestTheirs < RINGS[2] && rand() < 0.4) {
    // Freeze: come to rest touching your stone so it cannot be removed cleanly.
    const target = theirs.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    tx = target.x - STONE_R * 2 - 4;
    ty = target.y + gauss() * 10;
    call = 'AI freezes onto your stone.';
  } else if (lastStone && bestMine < bestTheirs) {
    call = 'AI draws for the extra point…';
  }
  say(call);
  const angle = Math.atan2(ty - HACK.y, tx - HACK.x) + gauss() * 0.007;
  throwStone('ai', angle, speedFor(dist({ x: tx, y: ty }, HACK), extra), gauss() * 0.55);
}

// --- physics ------------------------------------------------------------------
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
        if (Math.abs(vn) > 22) clack(clamp(Math.abs(vn) / 260, 0, 1));
      }
    }
  }
  for (const mark of brushTrail) mark.life -= dt * 0.25;
  brushTrail = brushTrail.filter((m) => m.life > 0);
  if (moving && !anyMoving) afterThrow();
}

// --- drawing ------------------------------------------------------------------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawSheet() {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a2a4a');
  bg.addColorStop(1, '#06182b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ice with a pebbled sheen.
  const ice = ctx.createLinearGradient(SHEET.left, 0, SHEET.right, 0);
  ice.addColorStop(0, '#eef7ff');
  ice.addColorStop(0.55, '#d9edfc');
  ice.addColorStop(1, '#c2e0f6');
  roundRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  ctx.fillStyle = ice;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 420; i++) {
    // Deterministic pebble pattern (no RNG state spent on decoration).
    const x = SHEET.left + ((i * 373) % (SHEET.right - SHEET.left));
    const y = SHEET.top + ((i * 197) % (SHEET.bottom - SHEET.top));
    ctx.fillRect(x, y, 2, 2);
  }
  // Brush trail: swept ice shines brighter where the broom has been.
  for (const mark of brushTrail) {
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, 13, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.34 * mark.life})`;
    ctx.fill();
  }
  // Centre line, hog lines, tee and back lines.
  ctx.strokeStyle = 'rgba(70,130,190,0.45)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 9]);
  ctx.beginPath(); ctx.moveTo(SHEET.left, HOUSE.y); ctx.lineTo(SHEET.right, HOUSE.y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(227,63,46,0.65)';
  ctx.lineWidth = 5;
  for (const x of [392, HOUSE.x - RINGS[0] - 96]) {
    ctx.beginPath(); ctx.moveTo(x, SHEET.top + 14); ctx.lineTo(x, SHEET.bottom - 14); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(30,80,130,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(HOUSE.x, SHEET.top + 14); ctx.lineTo(HOUSE.x, SHEET.bottom - 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(HOUSE.x + RINGS[0] + 34, SHEET.top + 14); ctx.lineTo(HOUSE.x + RINGS[0] + 34, SHEET.bottom - 14); ctx.stroke();

  // The house: 12ft blue, 8ft white, 4ft red, button.
  const ringColors = ['#2f7fd0', '#ffffff', '#e33f2e', '#ffffff'];
  RINGS.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, r, 0, Math.PI * 2);
    ctx.fillStyle = ringColors[i];
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,70,110,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.arc(HOUSE.x, HOUSE.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#123a5c';
  ctx.fill();
  ctx.restore();

  // Hack and labels.
  ctx.fillStyle = '#34506b';
  roundRect(HACK.x - 30, HACK.y - 8, 40, 16, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(18,58,92,0.8)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText('HACK', HACK.x - 26, HACK.y + 42);
  ctx.fillText('THE HOUSE', HOUSE.x - 46, HOUSE.y - RINGS[0] - 16);
  ctx.fillText('HOG LINE', 356, SHEET.top + 34);
}
function drawStone(s) {
  if (s.out) return;
  const team = TEAMS[s.team];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.beginPath();
  ctx.ellipse(4, 6, STONE_R, STONE_R * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,50,80,0.28)';
  ctx.fill();
  const body = ctx.createRadialGradient(-7, -8, 3, 0, 0, STONE_R);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.55, '#d3dde8');
  body.addColorStop(1, '#8fa3b8');
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,70,100,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, STONE_R * 0.64, 0, Math.PI * 2);
  ctx.fillStyle = team.color;
  ctx.fill();
  ctx.strokeStyle = team.dark;
  ctx.stroke();
  ctx.rotate(s.spin);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  roundRect(-STONE_R * 0.54, -4, STONE_R * 1.08, 8, 4);
  ctx.fill();
  ctx.restore();
}
function predictPath() {
  // Ghost preview: simulate the throw at the current charge (or a draw weight
  // while just aiming) with the chosen curl, collisions ignored.
  const angle = Math.atan2(aim.y - HACK.y, aim.x - HACK.x);
  const speed = 130 + (charging ? power : 52) / 100 * 330;
  let x = HACK.x;
  let y = HACK.y;
  let vx = Math.cos(angle) * speed;
  let vy = Math.sin(angle) * speed;
  const dt = 0.045;
  ctx.save();
  for (let i = 0; i < 240; i++) {
    const speedNow = Math.hypot(vx, vy);
    if (speedNow <= 0) break;
    const bend = curl * 30 * (1 - Math.min(speedNow / 320, 1));
    vx += (-vy / speedNow) * bend * dt;
    vy += (vx / speedNow) * bend * dt;
    const next = Math.max(0, speedNow - FRICTION * dt);
    vx *= next / speedNow;
    vy *= next / speedNow;
    x += vx * dt;
    y += vy * dt;
    if (i % 4 === 0) {
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(227,63,46,0.6)';
      ctx.fill();
    }
    if (x > SHEET.right || y < SHEET.top || y > SHEET.bottom) break;
  }
  ctx.beginPath();
  ctx.arc(x, y, STONE_R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(227,63,46,0.85)';
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}
function stonePips(x, y, team, left) {
  for (let i = 0; i < STONES_PER_END; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 26, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = i < left ? TEAMS[team].color : 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
function drawHud() {
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText('Curl ', 46, 62);
  ctx.fillStyle = '#ffd34d';
  ctx.fillText('Clash', 46 + ctx.measureText('Curl ').width, 62);
  ctx.fillStyle = 'rgba(234,244,255,0.85)';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText('You vs the AI skip — closest to the button scores.', 46, 92);

  // Scoreboard: end, hammer, score, stones left.
  roundRect(700, 26, 534, 92, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.stroke();
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText(`End ${Math.min(endNo, ENDS)} / ${ENDS}`, 724, 58);
  ctx.fillText(`Hammer: ${TEAMS[hammer].name}`, 724, 88);
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillStyle = TEAMS.you.light;
  ctx.fillText(`You ${score.you}`, 902, 66);
  ctx.fillStyle = 'rgba(234,244,255,0.7)';
  ctx.fillText('–', 1018, 66);
  ctx.fillStyle = TEAMS.ai.light;
  ctx.fillText(`${score.ai} AI`, 1046, 66);
  stonePips(906, 96, 'you', STONES_PER_END - thrown.you);
  stonePips(1086, 96, 'ai', STONES_PER_END - thrown.ai);

  // Bottom bar: message, curl meter, power meter, controls.
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(message, W / 2, 672);
  ctx.textAlign = 'left';
  ctx.font = '500 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,244,255,0.72)';
  ctx.fillText('Mouse aim · hold/release throw · A/D curl · hold S sweep · R restart · M mute', 46, 704);

  // Curl meter.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('CURL', 880, 700);
  roundRect(936, 688, 150, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.fillStyle = '#57b6ff';
  ctx.beginPath();
  ctx.arc(936 + 75 + curl * 68, 694, 9, 0, Math.PI * 2);
  ctx.fill();
  // Power meter while charging.
  if (charging) {
    roundRect(440, 688, 400, 16, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    const grad = ctx.createLinearGradient(440, 0, 840, 0);
    grad.addColorStop(0, '#57d977');
    grad.addColorStop(0.6, '#ffd34d');
    grad.addColorStop(1, '#ff5a47');
    roundRect(440, 688, 400 * power / 100, 16, 8);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.fillStyle = '#eaf4ff';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`${Math.round(power)}%`, 852, 702);
  }
  if (sweeping && moving && moving.team === 'you') {
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText('SWEEPING!', moving.x - 52, moving.y - STONE_R - 18);
    // Broom head sweeping in front of the stone.
    ctx.save();
    ctx.translate(moving.x + 26, moving.y);
    ctx.rotate(Math.sin(performance.now() / 45) * 0.5);
    ctx.fillStyle = '#c98a3d';
    roundRect(-4, -34, 8, 44, 4);
    ctx.fill();
    ctx.fillStyle = '#57b6ff';
    roundRect(-16, 8, 32, 12, 5);
    ctx.fill();
    ctx.restore();
  }
  if (banner && performance.now() < bannerUntil) {
    ctx.font = '800 34px system-ui, sans-serif';
    const w = ctx.measureText(banner).width + 56;
    roundRect((W - w) / 2, 118, w, 58, 16);
    ctx.fillStyle = 'rgba(6,24,43,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.7)';
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.textAlign = 'center';
    ctx.fillText(banner, W / 2, 157);
    ctx.textAlign = 'left';
  }
  if (gameOver) {
    roundRect(390, 268, 500, 190, 22);
    ctx.fillStyle = 'rgba(6,24,43,0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText(score.you > score.ai ? 'You win!' : score.ai > score.you ? 'AI wins' : 'A draw', W / 2, 340);
    ctx.fillStyle = '#eaf4ff';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(`Final score  You ${score.you} – ${score.ai} AI`, W / 2, 390);
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText('Press R for a rematch', W / 2, 428);
    ctx.textAlign = 'left';
  }
}
function draw() {
  drawSheet();
  if (turn === 'you' && !busy && !gameOver) predictPath();
  for (const s of stones) drawStone(s);
  if (turn === 'you' && !busy && !gameOver) {
    drawStone({ x: HACK.x, y: HACK.y, team: 'you', spin: curl * 0.7, out: false });
  }
  drawHud();
}

// --- input ----------------------------------------------------------------------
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
  throwStone('you', angle, speed, curl);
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
    score = { you: 2, ai: 1 };
    endNo = 2;
    hammer = 'ai';
    turn = 'you';
    busy = false;
    place('you', HOUSE.x - 34, HOUSE.y - 22, 0.6);
    place('ai', HOUSE.x + 58, HOUSE.y + 40, -0.4);
    place('you', HOUSE.x - 196, HOUSE.y + 6, 0.2); // guard
    place('ai', HOUSE.x - 88, HOUSE.y - 74, 0.9);
    thrown = { you: 2, ai: 2 };
    aim = { x: HOUSE.x - 10, y: HOUSE.y + 8 };
    curl = 0.35;
    say('Your throw. Aim with the mouse, hold to charge, release to deliver.');
    showBanner('End 2 of 3 — AI has the hammer', 60);
  } else if (name === 'play') {
    score = { you: 2, ai: 2 };
    endNo = 3;
    hammer = 'you';
    turn = 'you';
    place('you', HOUSE.x - 26, HOUSE.y + 18, 0.8);
    place('ai', HOUSE.x + 44, HOUSE.y - 30, -0.7);
    place('ai', HOUSE.x - 150, HOUSE.y - 58, 0.3);
    place('you', HOUSE.x - 210, HOUSE.y + 44, -0.2);
    thrown = { you: 3, ai: 2 };
    // Your last stone is sliding in, broom down, brush trail behind it.
    const slider = { x: 640, y: 404, vx: 150, vy: -4, curl: 0.3, team: 'you', spin: 1.2, out: false };
    stones.push(slider);
    moving = slider;
    busy = true;
    sweeping = true;
    for (let i = 0; i < 90; i++) {
      brushTrail.push({ x: 640 - i * 4.4, y: 404 + Math.sin(i / 6) * 13, life: 1 - i / 130 });
    }
    say('Sweep! Hold S to stretch the draw onto the button.');
  } else if (name === 'end') {
    score = { you: 5, ai: 3 };
    endNo = 3;
    hammer = 'ai';
    turn = 'ai';
    place('you', HOUSE.x - 16, HOUSE.y - 10, 0.5);
    place('you', HOUSE.x + 52, HOUSE.y + 34, -0.6);
    place('ai', HOUSE.x + 96, HOUSE.y - 58, 0.9);
    place('you', HOUSE.x - 120, HOUSE.y + 66, 0.1);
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
  if (charging) {
    power += powerDir * dt * 82;
    if (power >= 100) { power = 100; powerDir = -1; }
    if (power <= 0) { power = 0; powerDir = 1; }
  }
  if (!params.get('shot')) physics(dt);
  draw();
  requestAnimationFrame(loop);
}

const shot = params.get('shot');
if (shot) shotScene(shot);
else resetMatch();
requestAnimationFrame(loop);
// Exposed for local play-testing and screenshot verification only.
window.__curlClash = { get stones() { return stones; }, get score() { return score; }, get gameOver() { return gameOver; } };

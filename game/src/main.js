// Curl Clash — Frostline Fracture: cracking ice bends slow stones.
//
// The signature rule: a heavy takeout shatters the sheet. Impact above the
// fracture threshold leaves a glowing crack network on the ice for the rest
// of the end, and any slow stone crossing a crack is deflected sideways by
// the broken surface. Shot Odds simulates the deflection, the rival skips
// read the cracks before they throw, and the ice is re-flooded every end.
//
// Content, quantified: 12 named rival skips on a championship ladder, each
// defending a home venue on one of 12 ice conditions (friction x0.72-x1.18,
// curl x0.80-x1.55), 24 last-stone problems (one-stone endgame puzzles with
// star ratings), 20 achievements and a career stats ledger. Ladder,
// problem and achievement progress persist in localStorage, fully offline.
// Every duel is three ends, four stones each, real curling scoring: only the
// team closest to the button scores, one point per stone beating the
// opponent's best, hammer to the loser of each end, blank ends keep it.
//
// Shot Odds runs 96 Monte Carlo throws through the real physics — human
// error, collisions and fracture deflection included — painting the landing
// cloud on the ice. Counting stones wear gold outlines, measurement lines
// mark who counts, a House Cam inset magnifies the button, weight reference
// ticks (guard / draw / takeout) sit on the power meter, and every resting
// stone gets a Shot Analysis card.
//
// Physics: friction scaled by the venue's ice, curl that bends harder as the
// stone slows, sweeping that stretches and straightens the run, equal-mass
// near-elastic collisions, fracture deflection for slow stones on cracks.
// Presentation: a quiet championship arena in one ink-navy family,
// champagne gold as the single neutral accent, serif display type,
// procedurally painted rival portraits, flat-silhouette athletes, granite
// stones with polished metal rims. One canvas, WebAudio, zero assets.
//
// Controls: mouse aims, hold mouse/Space charges, A/D curl, hold S/Shift
// sweeps, R rematch, L ladder, M mute. Ladder: arrows + Enter duel,
// P opens the 24 problems, A opens achievements and career stats.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const W = 1280;
const H = 720;
const HOUSE = { x: 1010, y: 392 };
const RINGS = [150, 102, 56, 20]; // 12ft, 8ft, 4ft, button
const STONE_R = 21;
const HACK = { x: 150, y: 392 };
const SHEET = { top: 166, bottom: 618, left: 46, right: 1234 };
const FRICTION = 58; // px/s^2 of ice deceleration
const STONES_PER_END = 4;
const ENDS = 3;
const TEAMS = {
  you: { name: 'You', color: '#d84c38', dark: '#9c2f22', light: '#f08a72' },
  ai: { name: 'Pippa', color: '#e3ac2e', dark: '#a97a16', light: '#f4cf6b' },
};
// Broadcast UI team colours, matched to the stones: coral red for you,
// gold yellow for the AI. Plain gold stays a neutral accent only.
const UI_TEAM = { you: '#FF786B', ai: '#FFD65A' };
// v8 art direction: one ink-navy family, champagne gold as the only neutral
// accent, ice-blue for information. Team coral/amber stay matched between
// stones and scoreboard; everything else is desaturated toward the ink so
// the house and the stones carry the saturation, not the furniture.
const GOLD = '#d8b56a';
const PAPER = '#eef3f7';
const MUTED = 'rgba(226,235,243,0.62)';
const HAIRLINE = 'rgba(190,214,234,0.20)';
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = 'system-ui, sans-serif';
// Motion: short spring settles for panels and selection, a soft fade for
// screen changes. Nothing bounces twice; premium is restraint.
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const spring = (t) => { const u = clamp(t, 0, 1); return 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2); };
let transitionAt = -1e9; // screen-change fade start (settled by default)
let selAt = -1e9; // ladder selection spring start

// === rivals, venues and ice: 12 skips, 12 sheets ==============================
// Twelve named rival skips form the championship ladder. Each defends a home
// venue on a distinct sheet: ice friction scales the deceleration and ice
// curl scales the lateral bend, so the identical throw travels and bends
// differently in every match. A rival's error scales every AI aiming mistake
// (1.15 for the opener down to 0.48 for the champion); tactic weights set how
// eagerly that skip calls takeouts, guards and freezes. Faces are painted
// procedurally from each rival's portrait recipe — skin, hair, hat, kit.
const ICE_CONDITIONS = [
  { name: 'Club', friction: 1.00, curl: 1.00, note: 'True club ice — the honest baseline.' },
  { name: 'Grainy', friction: 1.08, curl: 1.10, note: 'Pebbled grain grabs late. Trust the bend.' },
  { name: 'Heavy', friction: 1.18, curl: 0.80, note: 'Slow and straight. Hit it harder.' },
  { name: 'Polished', friction: 0.80, curl: 1.05, note: 'Glass-smooth. Weight runs away from you.' },
  { name: 'Curly', friction: 0.94, curl: 1.45, note: 'Bends hard late. Aim wide of the house.' },
  { name: 'Deep Freeze', friction: 1.12, curl: 0.95, note: 'Bitter cold, dead straight, honest weight.' },
  { name: 'Fast', friction: 0.84, curl: 0.90, note: 'Quick sheet — takeout weight arrives early.' },
  { name: 'Velvet', friction: 0.90, curl: 1.55, note: 'Silk under the stone. It bends like a river.' },
  { name: 'Keen', friction: 0.78, curl: 1.25, note: 'Slick and lively. Feather the weight.' },
  { name: 'Black Ice', friction: 0.72, curl: 1.15, note: 'The fastest sheet on the ladder. Barely touch it.' },
  { name: 'Fractured', friction: 0.88, curl: 1.28, note: 'Old cracks under new ice. Slow stones wander.' },
  { name: 'Championship', friction: 0.86, curl: 1.35, note: 'Arena ice, prepared for the final.' },
];
const RIVALS = [
  { name: 'Pippa Lane', short: 'Pippa', surname: 'Lane', title: 'The Metronome',
    style: 'Draw specialist', rating: 62, error: 1.15, venue: 'Milltown Curling Club',
    ice: 0, tactics: { takeout: 0.45, guard: 0.35, freeze: 0.25 },
    face: { skin: '#f0c8a8', hair: '#8a5a2b', style: 'ponytail', hat: null, kit: '#a97a16' },
    bio: 'Draws to the button all day. Beat her weight, not her nerve.' },
  { name: 'Felix Marlowe', short: 'Felix', surname: 'Marlowe', title: 'The Gambler',
    style: 'Trick-shot artist', rating: 67, error: 1.06, venue: 'Marlowe Curling Parlour',
    ice: 1, tactics: { takeout: 0.70, guard: 0.30, freeze: 0.35 },
    face: { skin: '#d9a37e', hair: '#2b2118', style: 'slick', hat: '#5b3a8a', kit: '#5b3a8a' },
    bio: 'Banks stones off guards for fun. On grainy ice, his angles bite.' },
  { name: 'Bruno Kovac', short: 'Bruno', surname: 'Kovac', title: 'The Wrecker',
    style: 'Takeout artist', rating: 71, error: 0.98, venue: 'Ironworks Arena',
    ice: 2, tactics: { takeout: 0.92, guard: 0.25, freeze: 0.20 },
    face: { skin: '#e8b48c', hair: '#1c1c1c', style: 'beard', hat: null, kit: '#3d4a57' },
    bio: 'If your stone sits shot, Bruno removes it. And the guard. And the house.' },
  { name: 'Rosa Delgado', short: 'Rosa', surname: 'Delgado', title: 'The Matador',
    style: 'Counter-puncher', rating: 75, error: 0.91, venue: 'Solana Ice Pavilion',
    ice: 3, tactics: { takeout: 0.75, guard: 0.45, freeze: 0.45 },
    face: { skin: '#c98a5e', hair: '#241611', style: 'bun', hat: null, kit: '#9c2f22' },
    bio: 'Lets you build the house, then takes it apart on polished ice.' },
  { name: 'Sanna Lindqvist', short: 'Sanna', surname: 'Lindqvist', title: 'The Architect',
    style: 'Guard and freeze', rating: 78, error: 0.84, venue: 'Lakeside Arena',
    ice: 4, tactics: { takeout: 0.60, guard: 0.75, freeze: 0.65 },
    face: { skin: '#f4d4b8', hair: '#d8b56a', style: 'bob', hat: null, kit: '#2e5f7a' },
    bio: 'Builds a wall of guards on curly ice, then freezes behind it.' },
  { name: 'Henrik Voss', short: 'Henrik', surname: 'Voss', title: 'The Glacier',
    style: 'Patient blocker', rating: 81, error: 0.78, venue: 'Northgate Arena',
    ice: 5, tactics: { takeout: 0.55, guard: 0.85, freeze: 0.55 },
    face: { skin: '#eec39e', hair: '#b8bcc0', style: 'flat', hat: '#27435e', kit: '#27435e' },
    bio: 'Nothing hurries Henrik. Guards first, questions later, on dead ice.' },
  { name: 'Marcus Reid', short: 'Marcus', surname: 'Reid', title: 'The Hammer Hunter',
    style: 'Aggressive closer', rating: 84, error: 0.72, venue: 'Capital Ice Hall',
    ice: 6, tactics: { takeout: 0.85, guard: 0.45, freeze: 0.40 },
    face: { skin: '#8a5a3c', hair: '#14100c', style: 'short', hat: null, kit: '#7a4a16' },
    bio: 'Plays for the hammer and the big end. Fast ice, faster decisions.' },
  { name: 'Priya Nair', short: 'Priya', surname: 'Nair', title: 'The Cartographer',
    style: 'Angle player', rating: 87, error: 0.66, venue: 'Meridian Ice Hall',
    ice: 7, tactics: { takeout: 0.65, guard: 0.65, freeze: 0.70 },
    face: { skin: '#a86a42', hair: '#1a1210', style: 'long', hat: null, kit: '#1f6f5b' },
    bio: 'Maps velvet ice like coastline. Every bend is surveyed in advance.' },
  { name: 'Yuki Tanaka', short: 'Yuki', surname: 'Tanaka', title: 'The Surgeon',
    style: 'Precision freeze', rating: 90, error: 0.60, venue: 'Harbourfront Arena',
    ice: 8, tactics: { takeout: 0.70, guard: 0.60, freeze: 0.80 },
    face: { skin: '#f2cfae', hair: '#191919', style: 'bob', hat: '#d84c38', kit: '#8a2f3a' },
    bio: 'Feather weight on keen ice. Her freezes land within a centimetre.' },
  { name: 'Callum Fraser', short: 'Callum', surname: 'Fraser', title: 'The Highlander',
    style: 'Heavy hitter', rating: 92, error: 0.55, venue: 'Fraser Granite Arena',
    ice: 9, tactics: { takeout: 0.95, guard: 0.40, freeze: 0.35 },
    face: { skin: '#e8b48c', hair: '#a84a24', style: 'curly', hat: null, kit: '#2f5d3a' },
    bio: 'Throws granite like it owes him money. Black ice, full weight.' },
  { name: 'Vera Antonova', short: 'Vera', surname: 'Antonova', title: 'The Winter Queen',
    style: 'Ice reader', rating: 94, error: 0.51, venue: 'Antonov Palace Rink',
    ice: 10, tactics: { takeout: 0.80, guard: 0.70, freeze: 0.75 },
    face: { skin: '#f6ddc4', hair: '#e8e4da', style: 'long', hat: '#7fb0d8', kit: '#3a5a8a' },
    bio: 'Reads fractured ice like print. The cracks bend for her, not you.' },
  { name: 'Ingrid Halvorsen', short: 'Ingrid', surname: 'Halvorsen', title: 'Frostline Champion',
    style: 'Complete skip', rating: 96, error: 0.48, venue: 'Frostline Arena',
    ice: 11, tactics: { takeout: 0.88, guard: 0.70, freeze: 0.70 },
    face: { skin: '#f0c8a8', hair: '#c9a24a', style: 'ponytail', hat: '#d8b56a', kit: '#6b5320' },
    bio: 'Draws, guards, freezes, wrecks — the full book, on championship ice.' },
];
let screen = 'ladder'; // 'ladder' (rival select) or 'match'
let rivalIndex = 0;
let ladderSel = 0;
let unlockedCount = 1; // rivals 0..unlockedCount-1 are playable
let beaten = RIVALS.map(() => false);
let matchResult = null; // {headline, sub} for the end-of-match panel
const rival = () => RIVALS[rivalIndex];
const ice = () => ICE_CONDITIONS[rival().ice];
const iceFriction = () => FRICTION * ice().friction;
const iceCurl = () => ice().curl;

// === Frostline Fracture: the signature rule ===================================
// A heavy takeout shatters the sheet: impact above FRACTURE_IMPACT leaves a
// glowing crack network that stays for the rest of the end. Slow stones
// crossing a crack are deflected sideways by the broken surface — fast
// stones ride over it. The ice is re-flooded (cracks cleared) every end.
const FRACTURE_IMPACT = 145; // closing speed that cracks the ice
const FRACTURE_MAX = 14;
let fractures = []; // {points:[{x,y}], branches:[[{x,y}]], born, strength}
let fractureFlash = null; // {x, y, until} ring where the ice just broke

function spawnFracture(x, y, nx, ny, impact) {
  if (fractures.length >= FRACTURE_MAX) fractures.shift();
  const strength = clamp((impact - FRACTURE_IMPACT) / 160, 0.25, 1);
  // Main crack runs across the line of impact, jagged, with side branches.
  const baseAng = Math.atan2(ny, nx) + Math.PI / 2 + (rand() - 0.5) * 0.7;
  const len = 95 + strength * 95;
  const points = [];
  const segs = 7;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs - 0.5;
    const jitter = (rand() - 0.5) * 17;
    points.push({
      x: clamp(x + Math.cos(baseAng) * len * t - Math.sin(baseAng) * jitter, SHEET.left + 8, SHEET.right - 8),
      y: clamp(y + Math.sin(baseAng) * len * t + Math.cos(baseAng) * jitter, SHEET.top + 8, SHEET.bottom - 8),
    });
  }
  const branches = [];
  for (let b = 0; b < 3; b++) {
    const from = points[1 + Math.floor(rand() * (segs - 1))];
    const ang = baseAng + (rand() < 0.5 ? 1 : -1) * (0.7 + rand() * 0.6);
    const bl = 26 + rand() * 42 * (0.5 + strength);
    const bp = [{ x: from.x, y: from.y }];
    for (let i = 1; i <= 3; i++) {
      bp.push({
        x: clamp(from.x + Math.cos(ang) * bl * i / 3 + (rand() - 0.5) * 9, SHEET.left + 8, SHEET.right - 8),
        y: clamp(from.y + Math.sin(ang) * bl * i / 3 + (rand() - 0.5) * 9, SHEET.top + 8, SHEET.bottom - 8),
      });
    }
    branches.push(bp);
  }
  fractures.push({ points, branches, born: performance.now(), strength });
  fractureFlash = { x, y, until: performance.now() + 650 };
  oddsCache = null; // the landing cloud must re-read the broken ice
  return strength;
}
// Lateral push a crack gives a stone at (x, y) travelling at speed v.
// Only slow stones feel it: above ~140 px/s the stone rides over the break.
function fractureAccel(x, y, v) {
  if (!fractures.length || v > 140 || v < 4) return null;
  let best = null;
  for (const f of fractures) {
    for (let i = 0; i < f.points.length - 1; i++) {
      const a = f.points[i];
      const b = f.points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1);
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      const d = Math.hypot(x - cx, y - cy);
      if (d < 27 && (!best || d < best.d)) {
        // Push away from the crack line, harder the slower the stone.
        const side = Math.sign((x - cx) * -dy + (y - cy) * dx) || 1;
        const mag = 62 * (1 - d / 27) * (1 - v / 150) * (0.55 + f.strength * 0.7);
        const inv = 1 / Math.sqrt(len2);
        best = { d, ax: -dy * inv * side * mag, ay: dx * inv * side * mag };
      }
    }
  }
  return best;
}
function drawFractures() {
  if (!fractures.length && !fractureFlash) return;
  ctx.save();
  roundRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  ctx.clip();
  for (const f of fractures) {
    const age = clamp((performance.now() - f.born) / 500, 0, 1);
    const glow = 0.35 + 0.65 * age;
    const trace = (pts, w, style) => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const pt of pts) ctx.lineTo(pt.x, pt.y);
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    ctx.shadowColor = 'rgba(64,170,235,0.95)';
    ctx.shadowBlur = 12 * glow;
    trace(f.points, 5.2, `rgba(120,205,250,${0.42 * glow})`);
    trace(f.points, 2.9, `rgba(18,92,145,${0.88 * glow})`);
    trace(f.points, 1.5, `rgba(240,252,255,${0.98 * glow})`);
    ctx.shadowBlur = 7 * glow;
    for (const b of f.branches) {
      trace(b, 2.0, `rgba(18,92,145,${0.72 * glow})`);
      trace(b, 1.0, `rgba(235,250,255,${0.9 * glow})`);
    }
    ctx.shadowBlur = 0;
  }
  if (fractureFlash && performance.now() < fractureFlash.until) {
    const t = 1 - (fractureFlash.until - performance.now()) / 650;
    ctx.beginPath();
    ctx.arc(fractureFlash.x, fractureFlash.y, 14 + t * 52, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(190,235,255,${0.8 * (1 - t)})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillStyle = `rgba(190,235,255,${0.95 * (1 - t * 0.6)})`;
    ctx.textAlign = 'center';
    ctx.fillText('F R A C T U R E', fractureFlash.x, fractureFlash.y - 30 - t * 10);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

// === last-stone problems: 24 one-stone endgame puzzles ========================
// Each problem presets a house and gives you exactly one stone. Goals:
// count (you lie one), count2, remove (shot stone out of the house),
// draw4 (finish inside the four-foot), clear (no rival stone left live).
// Stars: 1 for solving, +1 for a bonus margin, +1 for a perfect finish.
const PROBLEM_DEFS = [
  ['First Blood', 'count', 0, [['ai', -54, 32]]],
  ['Beat the Freeze', 'count', 4, [['ai', -8, -6], ['ai', -52, 22]]],
  ['Open House', 'draw4', 0, [['ai', -120, -70]]],
  ['The Guarded Button', 'count', 2, [['ai', -6, 10], ['ai', -205, 6]]],
  ['Clean Removal', 'remove', 1, [['ai', -18, -12]]],
  ['Two for the Win', 'count2', 6, [['ai', 44, 40], ['you', -26, -20]]],
  ['Thread the Needle', 'draw4', 7, [['ai', -190, -52], ['ai', -190, 58], ['ai', 30, -44]]],
  ['Wrecking Ball', 'clear', 9, [['ai', -16, 8], ['ai', 30, 34]]],
  ['Frozen Solid', 'count', 8, [['ai', -4, -4], ['ai', -48, -4]]],
  ['The Long Guard', 'count', 5, [['ai', -22, 26], ['ai', -230, 10], ['you', 58, -38]]],
  ['Hammer Time', 'count2', 3, [['ai', 20, -30], ['ai', 66, 22]]],
  ['Crack the House', 'remove', 10, [['ai', -10, 14], ['ai', -58, -30], ['you', 40, 48]]],
  ['Feather Touch', 'draw4', 8, [['ai', -70, 60], ['ai', 74, -58]]],
  ['Double Trouble', 'clear', 2, [['ai', -24, -18], ['ai', 18, 26], ['ai', -96, 44]]],
  ['The Surgeon\\u2019s Table', 'count', 8, [['ai', -2, 2], ['ai', -46, 2], ['ai', 44, -40]]],
  ['Black Ice Run', 'draw4', 9, [['ai', -150, 66]]],
  ['Guard Duty', 'count', 5, [['ai', -34, -28], ['you', -18, 30], ['ai', -210, -16]]],
  ['Take Two', 'count2', 7, [['ai', 52, -12], ['you', -30, 24]]],
  ['The Winter Wall', 'count', 10, [['ai', -14, -18], ['ai', -196, -40], ['ai', -196, 44]]],
  ['Champion\\u2019s Guard', 'remove', 11, [['ai', -8, 6], ['ai', -202, 0]]],
  ['Perfect Draw', 'draw4', 11, [['ai', -88, -66], ['ai', 88, 62], ['ai', -40, 84]]],
  ['Three Deep', 'count2', 11, [['ai', 36, 18], ['ai', -58, 52], ['you', -24, -34]]],
  ['Shatterpoint', 'clear', 10, [['ai', -20, 0], ['ai', 24, -28], ['ai', 10, 44]]],
  ['The Last Stone', 'count', 11, [['ai', -6, -8], ['ai', -50, -8], ['ai', 48, 36], ['you', 70, -52]]],
];
const PROBLEMS = PROBLEM_DEFS.map(([name, goal, rivalIdx, stones], i) => ({
  name, goal, rival: rivalIdx, stones, no: i + 1,
}));
const GOAL_TEXT = {
  count: 'Finish counting one',
  count2: 'Finish counting two',
  remove: 'Remove the shot stone',
  draw4: 'Draw inside the four-foot',
  clear: 'Clear every rival stone',
};
let mode = 'duel'; // 'duel' or 'problem'
let problemIndex = 0;
let problemSel = 0;
let problemStars = PROBLEMS.map(() => 0);
let problemResult = null; // {solved, stars, headline, sub, shownAt}
let problemTarget = null; // the stone a 'remove' goal must shift

// === achievements and career: 20 honours, one ledger ==========================
const ACHIEVEMENTS = [
  ['first-win', 'First Blood', 'Beat your first rival'],
  ['ladder-half', 'Halfway Up', 'Beat 6 of 12 rivals'],
  ['champion', 'Frostline Champion', 'Beat all 12 rivals'],
  ['shutout', 'Blank Sheet', 'Win a duel without conceding'],
  ['big-end', 'Big End', 'Score 3 or more in one end'],
  ['hammer-hero', 'Hammer Hero', 'Win with the last stone of the match'],
  ['first-fracture', 'First Fracture', 'Crack the ice with a heavy takeout'],
  ['shatterer', 'Shatterer', 'Create 10 fractures in your career'],
  ['crack-reader', 'Crack Reader', 'Score after a fracture deflection'],
  ['deflected', 'Bent by the Break', 'Have 5 stones deflected by cracks'],
  ['takeout-artist', 'Takeout Artist', 'Land 15 takeouts'],
  ['surgeon', 'The Surgeon', 'Finish within 15 cm of the button'],
  ['button', 'Dead Centre', 'Finish within 5 cm of the button'],
  ['problem-1', 'Puzzle Solver', 'Solve your first last-stone problem'],
  ['problem-12', 'Half the Book', 'Solve 12 last-stone problems'],
  ['problem-24', 'The Full Book', 'Solve all 24 last-stone problems'],
  ['perfect-5', 'Perfectionist', 'Earn 3 stars on 5 problems'],
  ['ice-tour', 'Ice Tour', 'Play on 8 different ice conditions'],
  ['veteran', 'Veteran', 'Throw 100 career stones'],
  ['century', 'Century of Ends', 'Win 25 ends in your career'],
];
let unlockedAch = {}; // id -> true
let achToast = null; // {name, desc, until, shownAt}
let career = {
  matches: 0, wins: 0, endsWon: 0, stonesThrown: 0, takeouts: 0,
  fractures: 0, deflections: 0, problemsSolved: 0, icesPlayed: [],
};
function unlockAch(id) {
  if (unlockedAch[id]) return;
  unlockedAch[id] = true;
  const def = ACHIEVEMENTS.find((a) => a[0] === id);
  if (def) {
    achToast = { name: def[1], desc: def[2], shownAt: performance.now(), until: performance.now() + 3400 };
    playTone(990, 0.16, 0.1);
    setTimeout(() => playTone(1320, 0.2, 0.09), 130);
  }
  saveProgress();
}
function checkAchievements() {
  const beatenCount = beaten.filter(Boolean).length;
  if (career.wins >= 1) unlockAch('first-win');
  if (beatenCount >= 6) unlockAch('ladder-half');
  if (beatenCount >= RIVALS.length) unlockAch('champion');
  if (career.fractures >= 1) unlockAch('first-fracture');
  if (career.fractures >= 10) unlockAch('shatterer');
  if (career.deflections >= 5) unlockAch('deflected');
  if (career.takeouts >= 15) unlockAch('takeout-artist');
  const solved = problemStars.filter((s) => s > 0).length;
  if (solved >= 1) unlockAch('problem-1');
  if (solved >= 12) unlockAch('problem-12');
  if (solved >= 24) unlockAch('problem-24');
  if (problemStars.filter((s) => s >= 3).length >= 5) unlockAch('perfect-5');
  if (career.icesPlayed.length >= 8) unlockAch('ice-tour');
  if (career.stonesThrown >= 100) unlockAch('veteran');
  if (career.endsWon >= 25) unlockAch('century');
  saveProgress();
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem('curlClashFrostline') || 'null');
    if (saved && Array.isArray(saved.beaten)) {
      beaten = RIVALS.map((_, i) => !!saved.beaten[i]);
      unlockedCount = clamp(Number(saved.unlockedCount) || 1, 1, RIVALS.length);
      if (Array.isArray(saved.problemStars)) {
        problemStars = PROBLEMS.map((_, i) => clamp(Number(saved.problemStars[i]) || 0, 0, 3));
      }
      if (saved.unlockedAch) unlockedAch = saved.unlockedAch;
      if (saved.career) career = { ...career, ...saved.career };
    }
  } catch { /* private mode: the ladder simply starts fresh */ }
  const next = beaten.findIndex((b) => !b);
  ladderSel = next >= 0 ? Math.min(next, unlockedCount - 1) : RIVALS.length - 1;
}
function saveProgress() {
  try {
    localStorage.setItem('curlClashFrostline',
      JSON.stringify({ beaten, unlockedCount, problemStars, unlockedAch, career }));
  } catch { /* storage unavailable: progress lives for this session */ }
}
function applyRival(index) {
  rivalIndex = index;
  TEAMS.ai.name = RIVALS[index].short;
  sheetImage = null; // boards carry the venue and ice names
  oddsCache = null;
}
function startMatch(index) {
  transitionAt = performance.now();
  mode = 'duel';
  problemResult = null;
  applyRival(index);
  career.matches += 1;
  if (!career.icesPlayed.includes(ice().name)) career.icesPlayed.push(ice().name);
  checkAchievements();
  saveProgress();
  screen = 'match';
  matchResult = null;
  clearTimeout(endTimer);
  resetMatch();
}
function toLadder() {
  mode = 'duel';
  problemResult = null;
  transitionAt = performance.now();
  clearTimeout(endTimer);
  screen = 'ladder';
  const next = beaten.findIndex((b) => !b);
  ladderSel = next >= 0 ? Math.min(next, unlockedCount - 1) : RIVALS.length - 1;
  sheetImage = null;
  announceStatus('Frostline Fracture ladder. Choose your rival.');
}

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
let bannerAt = -1e9;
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

function announceStatus(text) {
  message = text;
  statusEl.textContent = text;
}
function showBanner(text, seconds = 2.2) {
  banner = text;
  bannerAt = performance.now();
  bannerUntil = performance.now() + seconds * 1000;
}

// --- sound: tiny WebAudio blips, no audio files -----------------------------
let audio = null;
function playTone(freq, dur = 0.09, gain = 0.1, type = 'sine') {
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
  playTone(120 + strength * 160, 0.07, clamp(0.05 + strength * 0.16, 0, 0.22), 'triangle');
}

// === rules & match flow =======================================================
function resetMatch() {
  fractures = [];
  fractureFlash = null;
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
  fractures = []; // fresh flood: the sheet is whole again
  fractureFlash = null;
  stones = [];
  thrown = { you: 0, ai: 0 };
  moving = null;
  brushTrail = [];
  busy = false;
  analysis = null;
  // The hammer team throws last, so the other team leads off.
  turn = hammer === 'you' ? 'ai' : 'you';
  if (turn === 'ai') {
    announceStatus(`${rival().short} leads off this end…`);
    busy = true;
    setTimeout(aiThrow, 1000);
  } else {
    announceStatus('Your throw. Aim with the mouse, hold to charge, release to deliver.');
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
  if (team === 'you') {
    career.stonesThrown += 1;
    if (type === 'Takeout') career.takeouts += 1;
    checkAchievements();
  }
  moving = stone;
  busy = true;
  lastShot = { team, type, stone, path: [{ x: HACK.x, y: HACK.y }] };
  releaseFlash = { x: HACK.x, y: HACK.y, until: performance.now() + 320 };
  spray(HACK.x + 14, HACK.y, 16, 90);
  playTone(team === 'you' ? 520 : 380, 0.1, 0.08);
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
  if (rank === 1) spray(s.x, s.y - 10, 22, 70, s.team === 'you' ? '255,138,118' : '216,181,106');
  if (s.team === 'you' && !s.out) {
    if (analysis.distCm <= 15) unlockAch('surgeon');
    if (analysis.distCm <= 5) unlockAch('button');
    if (s.deflected && rank === 1) unlockAch('crack-reader');
  }
}
function speedFor(distance, extra = 0) {
  return Math.sqrt(2 * iceFriction() * Math.max(distance, 10)) + extra;
}
function afterThrow() {
  moving = null;
  busy = false;
  analyseShot();
  if (mode === 'problem') return finishProblem();
  if (thrown.you >= STONES_PER_END && thrown.ai >= STONES_PER_END) return scoreEnd();
  turn = turn === 'you' ? 'ai' : 'you';
  if (turn === 'ai') {
    announceStatus(`${rival().short} is reading the house…`);
    busy = true;
    setTimeout(aiThrow, 850);
  } else {
    const left = STONES_PER_END - thrown.you;
    announceStatus(`Your throw — ${left} stone${left === 1 ? '' : 's'} left this end.`);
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
    if (winner === 'you') {
      career.endsWon += 1;
      if (points >= 3) unlockAch('big-end');
      checkAchievements();
    }
    hammer = winner === 'you' ? 'ai' : 'you'; // loser of the end gets the hammer
    playTone(winner === 'you' ? 880 : 220, 0.28, 0.14);
    const bestStone = live.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    if (bestStone) spray(bestStone.x, bestStone.y - 12, 30, 95, winner === 'you' ? '255,211,77' : '216,181,106');
  }
  const line = winner
    ? `End ${endNo}: ${winner === 'you' ? 'you score' : `${rival().short} scores`} ${points}!`
    : `End ${endNo}: blank end — nobody scores, hammer stays.`;
  showBanner(line, 2.6);
  if (endNo >= ENDS) {
    gameOver = true;
    busy = true;
    const won = score.you > score.ai;
    if (won) {
      career.wins += 1;
      if (score.ai === 0) unlockAch('shutout');
      if (hammer === 'you') unlockAch('hammer-hero');
      checkAchievements();
      saveProgress();
      beaten[rivalIndex] = true;
      unlockedCount = Math.max(unlockedCount, Math.min(RIVALS.length, rivalIndex + 2));
      saveProgress();
    }
    const champion = won && rivalIndex === RIVALS.length - 1;
    const nextRival = won && rivalIndex + 1 < RIVALS.length ? RIVALS[rivalIndex + 1] : null;
    matchResult = {
      shownAt: performance.now(),
      headline: champion ? 'FROSTLINE CHAMPION!'
        : won ? `You beat ${rival().short}!`
        : score.ai > score.you ? `${rival().short} takes it` : 'Dead heat',
      sub: champion ? `You conquered all twelve rivals. The Frostline trophy is yours.`
        : nextRival ? `Unlocked: ${nextRival.name} — ${nextRival.title}, at ${nextRival.venue}.`
        : won ? 'Ladder complete. Defend the crown any time.'
        : score.ai > score.you ? `${rival().name} keeps the ${rival().venue} sheet. Run it back.`
        : 'A draw unlocks nobody. Settle it in a rematch.',
      nextRival,
    };
    announceStatus(`${line} Final score ${score.you}–${score.ai}. ${matchResult.headline} ${matchResult.sub}`);
    return;
  }
  announceStatus(`${line} Score ${score.you}–${score.ai}. Next end coming up…`);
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
    ctx.strokeStyle = 'rgba(216,181,106,0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(HOUSE.x, HOUSE.y, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#d8b56a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,58,92,0.8)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const label = team === 'you' ? `YOU COUNT ${lying.length}` : `${rival().surname.toUpperCase()} COUNTS ${lying.length}`;
  ctx.font = '800 15px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 40;
  const x = HOUSE.x - w / 2;
  const y = SHEET.top + 34;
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
  if (screen !== 'match' || mode !== 'duel' || gameOver || turn !== 'ai' || moving || thrown.ai >= STONES_PER_END) return;
  const mine = stones.filter((s) => s.team === 'ai' && !s.out);
  const theirs = stones.filter((s) => s.team === 'you' && !s.out);
  const bestMine = mine.length ? Math.min(...mine.map((s) => dist(s, HOUSE))) : Infinity;
  const bestTheirs = theirs.length ? Math.min(...theirs.map((s) => dist(s, HOUSE))) : Infinity;
  const lastStone = thrown.ai === STONES_PER_END - 1;
  const err = rival().error; // ladder difficulty: 1.15 down to 0.48
  const tactics = rival().tactics;
  let tx = HOUSE.x + gauss() * 30 * err;
  let ty = HOUSE.y + gauss() * 30 * err;
  let extra = gauss() * 8 * err;
  let call = `${rival().short} draws toward the button…`;
  let type = 'Draw';
  let strategy = 'Drawing to the button';

  if (bestTheirs < bestMine && bestTheirs < RINGS[0] && rand() < tactics.takeout) {
    // Takeout: you sit shot, so hit your best stone hard and roll.
    const target = theirs.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    tx = target.x + gauss() * 8 * err;
    ty = target.y + gauss() * 8 * err;
    extra = 62 + rand() * 34;
    call = `${rival().short} calls the takeout!`;
    type = 'Takeout';
    strategy = 'Takeout — removing your shot stone';
  } else if (bestMine < bestTheirs && bestMine < RINGS[2] && !lastStone && rand() < tactics.guard) {
    // Guard: protect a shot stone sitting in the four-foot.
    tx = HOUSE.x - 190 + gauss() * 22 * err;
    ty = HOUSE.y + gauss() * 52 * err;
    call = `${rival().short} throws a guard in front of the house.`;
    type = 'Guard';
    strategy = 'Guarding the shot stone';
  } else if (bestTheirs < RINGS[2] && rand() < tactics.freeze) {
    // Freeze: come to rest touching your stone so it cannot be removed cleanly.
    const target = theirs.reduce((a, b) => (dist(a, HOUSE) < dist(b, HOUSE) ? a : b));
    tx = target.x - STONE_R * 2 - 4;
    ty = target.y + gauss() * 10 * err;
    call = `${rival().short} freezes onto your stone.`;
    type = 'Freeze';
    strategy = 'Freezing onto your stone';
  } else if (lastStone && bestMine < bestTheirs) {
    call = `${rival().short} draws for the extra point…`;
    strategy = 'Drawing for the extra point';
  } else if (bestTheirs < bestMine) {
    strategy = 'Outscoring your closest stone';
  }
  // The rival reads the broken ice: draws and freezes are re-aimed off the
  // crack lines, and a heavy takeout is called as a shattering shot.
  if (fractures.length && (type === 'Draw' || type === 'Freeze')) {
    const push = fractureAccel(tx, ty, 60);
    if (push) { tx -= push.ax * 0.55; ty -= push.ay * 0.55; }
    strategy += ' — reading the fracture lines';
  }
  if (type === 'Takeout' && extra > 78) strategy = 'Shattering takeout — cracking the ice';
  announceStatus(call);
  aiCallout = { text: strategy, until: performance.now() + 2600 };
  const angle = Math.atan2(ty - HACK.y, tx - HACK.x) + gauss() * 0.007 * err;
  throwStone('ai', angle, speedFor(dist({ x: tx, y: ty }, HACK), extra), gauss() * 0.55 * err, type);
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
    const friction = iceFriction() * (swept ? 0.42 : 1);
    // Curl: lateral bend grows as the stone slows — real curling behaviour.
    // Sweeping straightens the line as well as stretching the run.
    const bend = s.curl * 30 * iceCurl() * (1 - Math.min(speed / 320, 1)) * (swept ? 0.3 : 1);
    const px = -s.vy / speed;
    const py = s.vx / speed;
    s.vx += px * bend * dt;
    s.vy += py * bend * dt;
    // Frostline Fracture: slow stones crossing a crack get bent sideways.
    const crackPush = fractureAccel(s.x, s.y, speed);
    if (crackPush) {
      s.vx += crackPush.ax * dt;
      s.vy += crackPush.ay * dt;
      if (!s.deflected) {
        s.deflected = true;
        if (s.team === 'you') { career.deflections += 1; checkAchievements(); }
        spray(s.x, s.y, 8, 60, '160,220,255');
      }
    }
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
      announceStatus('That stone slides out of play.');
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
          // Heavy impact shatters the sheet for the rest of the end.
          if (Math.abs(vn) > FRACTURE_IMPACT) {
            spawnFracture((a.x + b.x) / 2, (a.y + b.y) / 2, nx, ny, Math.abs(vn));
            career.fractures += 1;
            checkAchievements();
            spray((a.x + b.x) / 2, (a.y + b.y) / 2, 26, 150, '160,220,255');
            showBanner('The ice fractures! Slow stones will bend on the cracks.', 2.0);
          }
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
  bg.addColorStop(0, '#0a1a2b');
  bg.addColorStop(0.5, '#071423');
  bg.addColorStop(1, '#040d18');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Arena glow behind the sheet.
  const glow = g.createRadialGradient(640, 392, 120, 640, 392, 760);
  glow.addColorStop(0, 'rgba(127,176,216,0.10)');
  glow.addColorStop(1, 'rgba(127,176,216,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // Packed stands wrap the sheet on four sides: stepped dark terraces with
  // rows of crowd dots in muted arena colours and a gold rail line. Drawn
  // before the ice so the sheet sits inside the bowl of the arena.
  const crowdPalette = ['#aebfd0', '#7e97ad', '#8a5a4e', '#a98d55', '#6d8cae',
    '#b59a80', '#71879c', '#c3d0dc', '#7c8fa3', '#4d6d8f', '#9db0c2', '#5c7189'];
  const crowdDot = (x, y) => {
    g.beginPath();
    g.arc(x, y, 2.2 + deco() * 0.9, 0, Math.PI * 2);
    g.fillStyle = crowdPalette[Math.floor(deco() * crowdPalette.length)];
    g.globalAlpha = 0.20 + deco() * 0.26;
    g.fill();
    g.globalAlpha = 1;
  };
  g.fillStyle = 'rgba(7,19,32,0.94)';
  g.fillRect(0, 134, W, 30); // top terrace
  g.fillRect(0, 620, W, 30); // bottom terrace
  g.fillRect(2, SHEET.top, 40, SHEET.bottom - SHEET.top); // side terraces
  g.fillRect(W - 42, SHEET.top, 40, SHEET.bottom - SHEET.top);
  for (let x = 14; x < W - 8; x += 16) {
    crowdDot(x + deco() * 4, 143 + deco() * 3);
    crowdDot(x + 6 + deco() * 4, 155 + deco() * 3);
    crowdDot(x + deco() * 4, 629 + deco() * 3);
    crowdDot(x + 6 + deco() * 4, 641 + deco() * 3);
  }
  for (let y = SHEET.top + 12; y < SHEET.bottom - 6; y += 16) {
    crowdDot(14 + deco() * 3, y + deco() * 4);
    crowdDot(28 + deco() * 3, y + 6 + deco() * 4);
    crowdDot(W - 28 + deco() * 3, y + deco() * 4);
    crowdDot(W - 14 + deco() * 3, y + 6 + deco() * 4);
  }
  g.fillStyle = 'rgba(190,214,234,0.16)';
  g.fillRect(0, 164, W, 1);
  g.fillRect(0, 619, W, 1);

  // Sheet drop shadow, then the ice itself.
  rr(SHEET.left + 4, SHEET.top + 10, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 24);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fill();
  const ice = g.createLinearGradient(SHEET.left, SHEET.top, SHEET.right, SHEET.bottom);
  ice.addColorStop(0, '#eef4f8');
  ice.addColorStop(0.45, '#dde9f1');
  ice.addColorStop(0.78, '#c9dcea');
  ice.addColorStop(1, '#b7cfe2');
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
  // Liquid sheen: three broad diagonal light bands drift across the sheet
  // like arena light on water — pure gradient, no texture asset.
  g.save();
  g.translate(640, HOUSE.y);
  g.rotate(-0.32);
  for (const [bx, bw, ba] of [[-430, 210, 0.15], [-40, 300, 0.18], [400, 180, 0.12]]) {
    const band = g.createLinearGradient(bx - bw, 0, bx + bw, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, `rgba(255,255,255,${ba})`);
    band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band;
    g.fillRect(bx - bw, -420, bw * 2, 840);
  }
  g.restore();
  // Long flow lines along the playing direction, barely-there sine curves
  // that give the surface a poured, glassy direction.
  for (let i = 0; i < 14; i++) {
    const fy = SHEET.top + 26 + i * 31 + deco() * 10;
    g.strokeStyle = `rgba(255,255,255,${0.08 + deco() * 0.06})`;
    g.lineWidth = 1.1;
    g.beginPath();
    for (let x = SHEET.left; x <= SHEET.right; x += 48) {
      const y = fy + Math.sin(x / 260 + i * 1.7) * 5;
      if (x === SHEET.left) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  // Spotlight cones rake in from the arena roof onto the mid-sheet, pooling
  // either side of centre ice. The house stays clean: no cone crosses it.
  for (const [apexX, poolX] of [[210, 430], [760, 700]]) {
    const cone = g.createLinearGradient(apexX, SHEET.top, poolX, HOUSE.y);
    cone.addColorStop(0, 'rgba(255,246,214,0.13)');
    cone.addColorStop(1, 'rgba(255,246,214,0.015)');
    g.beginPath();
    g.moveTo(apexX - 14, SHEET.top);
    g.lineTo(apexX + 14, SHEET.top);
    g.lineTo(poolX + 190, HOUSE.y + 150);
    g.lineTo(poolX - 190, HOUSE.y + 150);
    g.closePath();
    g.fillStyle = cone;
    g.fill();
    const pool = g.createRadialGradient(poolX, HOUSE.y, 10, poolX, HOUSE.y, 210);
    pool.addColorStop(0, 'rgba(255,250,224,0.10)');
    pool.addColorStop(1, 'rgba(255,250,224,0)');
    g.beginPath();
    g.ellipse(poolX, HOUSE.y, 210, 150, 0, 0, Math.PI * 2);
    g.fillStyle = pool;
    g.fill();
  }
  // Centre-ice Frostline logo under the surface, filling the mid-sheet the
  // way arena ice carries the championship mark.
  g.save();
  g.translate(585, HOUSE.y);
  g.beginPath();
  g.arc(0, 0, 96, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(44,95,138,0.22)';
  g.lineWidth = 2.5;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 82, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(201,79,66,0.16)';
  g.lineWidth = 1.5;
  g.stroke();
  g.textAlign = 'center';
  g.fillStyle = 'rgba(24,54,82,0.30)';
  g.font = `600 24px ${SERIF}`;
  g.fillText('FROSTLINE', 0, -2);
  g.font = '600 12px system-ui, sans-serif';
  g.fillStyle = 'rgba(24,54,82,0.24)';
  g.fillText('F R A C T U R E', 0, 26);
  g.restore();
  g.textAlign = 'left';
  g.save();
  g.font = `italic 600 300px ${SERIF}`;
  g.fillStyle = 'rgba(44,95,138,0.055)';
  g.textAlign = 'center';
  g.fillText('F', 238, HOUSE.y + 108);
  g.restore();
  g.textAlign = 'left';
  // Distance markers along the centre line, broadcast-sheet style.
  g.font = '700 11px system-ui, sans-serif';
  g.fillStyle = 'rgba(18,58,92,0.38)';
  for (const [mx, label] of [[452, '25 m'], [718, '15 m']]) {
    g.fillRect(mx - 1, HOUSE.y - 16, 2, 32);
    g.fillText(label, mx - 13, HOUSE.y - 24);
  }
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
  for (let i = 0; i < 900; i++) {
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
  g.strokeStyle = 'rgba(90,130,168,0.38)';
  g.lineWidth = 2;
  g.setLineDash([12, 9]);
  g.beginPath(); g.moveTo(SHEET.left, HOUSE.y); g.lineTo(SHEET.right, HOUSE.y); g.stroke();
  g.setLineDash([]);
  g.strokeStyle = 'rgba(201,79,66,0.50)';
  g.lineWidth = 3.5;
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
    ['#5b93bd', '#3e7cb1', '#2c5f8a'],
    ['#fdfefe', '#f2f6f9', '#dbe6ee'],
    ['#d96a58', '#c94f42', '#a23a30'],
    ['#fdfefe', '#f4f8fa', '#e0eaf1'],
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
  sheen.addColorStop(0, 'rgba(255,255,255,0.26)');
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
  // Sponsor boards line the sheet: the venue, the championship, the ice and
  // the duel format, alternating navy and teal panels with a gold pinstripe.
  // Stones bounce off the board face, exactly where the physics stops them.
  const boardRival = RIVALS[screen === 'ladder' ? ladderSel : rivalIndex];
  const boardIce = ICE_CONDITIONS[boardRival.ice];
  const boardTexts = [boardRival.venue.toUpperCase(), 'FROSTLINE FRACTURE',
    'CURL CLASH', `${boardIce.name.toUpperCase()} ICE`, '60-SECOND DUELS',
    boardRival.name.toUpperCase()];
  const boardStrip = (y) => {
    const segW = (SHEET.right - SHEET.left) / 6;
    g.fillStyle = '#0a1a2b';
    g.fillRect(SHEET.left, y, SHEET.right - SHEET.left, 22);
    g.fillStyle = 'rgba(216,181,106,0.55)';
    g.fillRect(SHEET.left, y + (y < HOUSE.y ? 21 : 0), SHEET.right - SHEET.left, 1);
    for (let i = 0; i < 6; i++) {
      const x = SHEET.left + i * segW;
      if (i > 0) {
        g.fillStyle = 'rgba(190,214,234,0.14)';
        g.fillRect(x, y + 4, 1, 14);
      }
      g.font = '600 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = i === 0 || i === 5 ? 'rgba(216,181,106,0.92)' : 'rgba(226,235,243,0.58)';
      g.fillText(boardTexts[i].split('').join(' '), x + segW / 2, y + 15);
    }
    g.textAlign = 'left';
  };
  boardStrip(SHEET.top);
  boardStrip(SHEET.bottom - 22);
  for (const [bx, text] of [[SHEET.left, 'FROSTLINE'], [SHEET.right - 20, 'CURL CLASH']]) {
    g.fillStyle = '#0a1a2b';
    g.fillRect(bx, SHEET.top + 22, 20, SHEET.bottom - SHEET.top - 44);
    g.save();
    g.translate(bx + 14, HOUSE.y);
    g.rotate(-Math.PI / 2);
    g.font = '600 10.5px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(216,181,106,0.62)';
    g.fillText(text.split('').join(' '), 0, 0);
    g.restore();
    g.textAlign = 'left';
  }
  // Sheet edge highlight.
  rr(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 22);
  g.strokeStyle = 'rgba(190,214,234,0.32)';
  g.lineWidth = 1.2;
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
  g.fillText('HOG LINE', 356, SHEET.top + 44);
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
    rim.addColorStop(0.68, '#677e95');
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
  body.addColorStop(0, '#c9d3dd');
  body.addColorStop(0.5, '#93a5b6');
  body.addColorStop(0.85, '#6b8095');
  body.addColorStop(1, '#4c6076');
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
    ctx.strokeStyle = `rgba(216,181,106,${0.85 * t})`;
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
    const bend = curlValue * 30 * iceCurl() * (1 - Math.min(speedNow / 320, 1));
    vx += (-vy / speedNow) * bend * dt;
    vy += (vx / speedNow) * bend * dt;
    const crackPush = fractureAccel(x, y, speedNow);
    if (crackPush) { vx += crackPush.ax * dt; vy += crackPush.ay * dt; }
    const next = Math.max(0, speedNow - iceFriction() * dt);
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
      const bend = s.curl * 30 * iceCurl() * (1 - Math.min(v / 320, 1));
      s.vx += (-s.vy / v) * bend * dt;
      s.vy += (s.vx / v) * bend * dt;
      const crackPush = fractureAccel(s.x, s.y, v);
      if (crackPush) { s.vx += crackPush.ax * dt; s.vy += crackPush.ay * dt; }
      const next = Math.max(0, v - iceFriction() * dt);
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
    stones.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`).join(';'), fractures.length,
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
    ctx.fillStyle = p.scoring ? 'rgba(216,181,106,0.66)'
      : p.inHouse ? 'rgba(216,76,56,0.40)' : 'rgba(90,120,150,0.24)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(18,58,92,0.55)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  // Odds readout tucked into the sheet's lower-left corner; the landing
  // cloud on the ice carries the strategy, the panel just totals it.
  const x = 62;
  const y = 548;
  const w = 272;
  const h = 44;
  roundRect(x, y, w, h, 10);
  ctx.fillStyle = 'rgba(7,19,32,0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,181,106,0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(216,181,106,0.9)';
  ctx.fillText('S H O T   O D D S  ·  9 6   S I M S', x + 12, y + 15);
  ctx.font = `600 16px ${SERIF}`;
  ctx.fillStyle = PAPER;
  ctx.fillText(`${odds.inHouse}% IN HOUSE`, x + 12, y + 35);
  const w1 = ctx.measureText(`${odds.inHouse}% IN HOUSE`).width;
  ctx.fillStyle = 'rgba(234,244,255,0.45)';
  ctx.fillText('·', x + 19 + w1, y + 35);
  ctx.fillStyle = '#d8b56a';
  ctx.fillText(`${odds.scoring}% SCORING`, x + 35 + w1, y + 35);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226,235,243,0.66)';
  const median = `median ${odds.medianCm} cm`;
  ctx.fillText(median, x + w - 12 - ctx.measureText(median).width, y + 15);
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
    ctx.strokeStyle = active && i < left ? 'rgba(216,181,106,0.95)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = active && i < left ? 2 : 1;
    ctx.stroke();
  }
}
function keycap(x, y, label, active = false) {
  if (active) y += 1.5; // pressed keys travel down, like real hardware
  ctx.font = '600 12px system-ui, sans-serif';
  const w = Math.max(25, ctx.measureText(label).width + 15);
  // Keycap with a lit top face and a darker bottom edge, like a real key.
  roundRect(x, y + 2, w, 22, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fill();
  const face = ctx.createLinearGradient(0, y, 0, y + 22);
  face.addColorStop(0, active ? 'rgba(216,181,106,0.30)' : 'rgba(255,255,255,0.13)');
  face.addColorStop(1, active ? 'rgba(216,181,106,0.16)' : 'rgba(255,255,255,0.07)');
  roundRect(x, y, w, 22, 6);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(216,181,106,0.85)' : 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = active ? '#d8b56a' : 'rgba(238,243,247,0.88)';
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
function drawTitleBlock() {
  // Title block.
  ctx.fillStyle = PAPER;
  ctx.font = `600 42px ${SERIF}`;
  ctx.fillText('Curl ', 46, 58);
  ctx.fillStyle = GOLD;
  ctx.font = `italic 600 42px ${SERIF}`;
  ctx.fillText('Clash', 46 + ctx.measureText('Curl ').width, 58);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(216,181,106,0.78)';
  ctx.fillText('F R O S T L I N E   F R A C T U R E', 48, 82);
  // End/hammer pill under the title, clear of the ice.
  const pill = mode === 'problem'
    ? `PROBLEM ${PROBLEMS[problemIndex].no}/24 · ${GOAL_TEXT[PROBLEMS[problemIndex].goal].toUpperCase()}`
    : `END ${Math.min(endNo, ENDS)}/${ENDS}  ·  ${TEAMS[hammer].name.toUpperCase()} ${hammer === 'you' ? 'HAVE' : 'HAS'} THE HAMMER`;
  ctx.font = '600 12.5px system-ui, sans-serif';
  const pillW = ctx.measureText(pill).width + 44;
  roundRect(46, 100, pillW, 30, 15);
  ctx.fillStyle = 'rgba(7,19,32,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,181,106,0.38)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 115, 5, 0, Math.PI * 2);
  ctx.fillStyle = UI_TEAM[hammer];
  ctx.fill();
  ctx.fillStyle = UI_TEAM[hammer];
  ctx.fillText(pill, 78, 120);

}
function drawScoreboard() {
  // Broadcast scoreboard: score, three-end scorecard, stones left. Sized
  // so the strategy strip fits beneath it, clear of the ice.
  roundRect(652, 18, 582, 100, 12);
  const panel = ctx.createLinearGradient(652, 18, 652, 118);
  panel.addColorStop(0, 'rgba(16,36,56,0.88)');
  panel.addColorStop(1, 'rgba(7,19,32,0.90)');
  ctx.fillStyle = panel;
  ctx.fill();
  ctx.strokeStyle = HAIRLINE;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '700 12.5px system-ui, sans-serif';
  ctx.fillStyle = UI_TEAM.you;
  ctx.fillText('YOU', 680, 42);
  if (hammer === 'you') hammerIcon(680 + ctx.measureText('YOU').width + 13, 38, UI_TEAM.you);
  drawAvatar(788, 37, 16, rival());
  ctx.fillStyle = UI_TEAM.ai;
  const rivalLabel = rival().surname.toUpperCase();
  ctx.fillText(rivalLabel, 812, 42);
  if (hammer === 'ai') hammerIcon(812 + ctx.measureText(rivalLabel).width + 13, 38, UI_TEAM.ai);
  if (!gameOver) {
    ctx.fillStyle = UI_TEAM[turn];
    const tx = turn === 'you' ? 680 : 812;
    ctx.beginPath();
    ctx.moveTo(tx, 49); ctx.lineTo(tx + 30, 49); ctx.lineTo(tx + 15, 56);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = `600 42px ${SERIF}`;
  ctx.fillStyle = UI_TEAM.you;
  ctx.fillText(String(score.you), 680, 92);
  ctx.fillStyle = 'rgba(226,235,243,0.40)';
  ctx.font = `400 26px ${SERIF}`;
  ctx.fillText('–', 736, 88);
  ctx.fillStyle = UI_TEAM.ai;
  ctx.font = `600 42px ${SERIF}`;
  ctx.fillText(String(score.ai), 812, 92);
  // Scorecard grid with breathing room: current end column highlighted,
  // future ends shown as faint dashes, totals set apart.
  const gx = 968;
  const colW = 58;
  if (!gameOver && endNo <= ENDS) {
    roundRect(gx + (Math.min(endNo, ENDS) - 1) * colW - 7, 26, colW - 8, 84, 9);
    ctx.fillStyle = 'rgba(216,181,106,0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,181,106,0.30)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.font = '700 12px system-ui, sans-serif';
  ['E1', 'E2', 'E3', 'TOT'].forEach((h, i) => {
    const current = !gameOver && i === Math.min(endNo, ENDS) - 1;
    ctx.fillStyle = current ? '#d8b56a' : 'rgba(226,235,243,0.52)';
    ctx.fillText(h, gx + i * colW, 42);
  });
  [['you', UI_TEAM.you, 70], ['ai', UI_TEAM.ai, 100]].forEach(([team, color, y]) => {
    ctx.font = `600 19px ${SERIF}`;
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

}
function drawAiCallout() {
  // Rival strategy: a status strip under the scoreboard, aligned with
  // its right edge — never over the ice, never over the HOG LINE label.
  if (aiCallout && performance.now() < aiCallout.until
      && (turn === 'ai' || (moving && moving.team === 'ai'))) {
    ctx.font = '600 13.5px system-ui, sans-serif';
    const textW = ctx.measureText(aiCallout.text).width;
    ctx.font = '800 11px system-ui, sans-serif';
    const labelW = ctx.measureText(`${rival().surname.toUpperCase()} CALLS`).width;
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
    ctx.fillText(`${rival().surname.toUpperCase()} CALLS`, x + 24, 138);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(234,244,255,0.92)';
    ctx.fillText(aiCallout.text, x + 24 + labelW + 12, 138.5);
  }

}
function drawAnalysisCard() {
  // Shot Analysis: translucent card in the sheet's quiet corner,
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
    const cardY = 488 + (1 - spring((performance.now() - (analysis.shownAt || 0)) / 420)) * 14;
    const cardW = 238;
    const cardH = 102;
    roundRect(cardX, cardY, cardW, cardH, 12);
    ctx.fillStyle = 'rgba(7,19,32,0.82)';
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
    ctx.fillText(`LAST SHOT · ${analysis.team === 'you' ? 'YOU' : rival().surname.toUpperCase()}`, cardX + 27, cardY + 24);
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

}
function drawControlStrip() {
  // Instruction line, deliberately quieter than the ice.
  ctx.fillStyle = 'rgba(238,243,247,0.90)';
  ctx.font = `italic 500 17px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.fillText(message, W / 2, 663);
  ctx.textAlign = 'left';
  // Bottom control strip: grouped keycaps with real breathing room between
  // groups, small faded labels, and a proper curl gauge at the right end.
  roundRect(46, 678, 1188, 36, 10);
  ctx.fillStyle = 'rgba(7,19,32,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,214,234,0.14)';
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
  ctx.fillStyle = Math.abs(curl) > 0.05 ? '#d8b56a' : '#8fb6d6';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(knobX - 2.5, 693.5, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
}
function drawPowerMeter() {
  // Weight meter on your turn, with guard / draw / takeout reference ticks
  // computed from this sheet's ice so the numbers teach the weight.
  if (turn === 'you' && !busy && !gameOver) {
    const shown = charging ? power : 52;
    roundRect(440, 556, 400, 16, 8);
    ctx.fillStyle = 'rgba(6,24,43,0.7)';
    ctx.fill();
    const grad = ctx.createLinearGradient(440, 0, 840, 0);
    grad.addColorStop(0, '#7fb069');
    grad.addColorStop(0.6, '#d8b56a');
    grad.addColorStop(1, '#d84c38');
    roundRect(440, 556, 400 * shown / 100, 16, 8);
    ctx.fillStyle = grad;
    ctx.fill();
    const tickFor = (distance, extra = 0) => clamp((speedFor(distance, extra) - 130) / 330 * 100, 2, 98);
    roundRect(520, 578, 240, 15, 7);
    ctx.fillStyle = 'rgba(6,24,43,0.55)';
    ctx.fill();
    ctx.font = '700 9.5px system-ui, sans-serif';
    for (const [label, dist, extra] of [['GUARD', 660, 0], ['DRAW', 862, 0], ['TAKEOUT', 862, 78]]) {
      const tx = 440 + 400 * tickFor(dist, extra) / 100;
      ctx.beginPath();
      ctx.moveTo(tx, 552);
      ctx.lineTo(tx, 576);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = 'rgba(238,243,247,0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(label, tx, 590);
      ctx.textAlign = 'left';
    }
    ctx.font = '800 16px system-ui, sans-serif';
    const pct = `${Math.round(shown)}%`;
    roundRect(848, 554, ctx.measureText(pct).width + 16, 20, 10);
    ctx.fillStyle = 'rgba(6,24,43,0.85)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(pct, 856, 569);
  }
}
function drawSweepTag() {
  if (sweeping && moving && moving.team === 'you') {
    // Small tag tucked beside the broom, not a banner over the ice.
    ctx.font = '800 10.5px system-ui, sans-serif';
    const w = ctx.measureText('SWEEPING').width + 20;
    const tagX = clamp(moving.x + 25 - w / 2 - (moving.x > 820 ? 78 : 0), SHEET.left + 8, SHEET.right - w - 8);
    const tagY = moving.y - STONE_R - 34;
    roundRect(tagX, tagY, w, 19, 9.5);
    ctx.fillStyle = 'rgba(6,24,43,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,181,106,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#d8b56a';
    ctx.textAlign = 'center';
    ctx.fillText('SWEEPING', tagX + w / 2, tagY + 13.5);
    ctx.textAlign = 'left';
  }
}
function drawBannerStrip() {
  if (banner && performance.now() < bannerUntil) {
    // End-of-end result sits in the empty band above the sheet, off the ice.
    ctx.font = `600 20px ${SERIF}`;
    const w = ctx.measureText(banner).width + 48;
    const drop = (1 - spring((performance.now() - bannerAt) / 380)) * -12;
    roundRect((W - w) / 2, 100 + drop, w, 38, 19);
    ctx.fillStyle = 'rgba(6,24,43,0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,181,106,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#d8b56a';
    ctx.textAlign = 'center';
    ctx.fillText(banner, W / 2, 126 + drop);
    ctx.textAlign = 'left';
  }
}
function drawMatchResult() {
  const result = matchResult || { headline: 'Match over', sub: '', nextRival: null };
  const grow = 0.94 + 0.06 * spring((performance.now() - (result.shownAt || 0)) / 520);
  ctx.save();
  ctx.translate(416, 358);
  ctx.scale(grow, grow);
  ctx.translate(-416, -358);
  ctx.globalAlpha = easeOut((performance.now() - (result.shownAt || 0)) / 300);
  roundRect(138, 246, 556, 224, 14);
  ctx.fillStyle = 'rgba(7,19,32,0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,181,106,0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  roundRect(146, 254, 540, 208, 10);
  ctx.strokeStyle = 'rgba(216,181,106,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(216,181,106,0.85)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(`${rival().venue.toUpperCase()}  ·  ${ice().name.toUpperCase()} ICE`, 416, 284);
  ctx.fillStyle = GOLD;
  ctx.font = `600 40px ${SERIF}`;
  ctx.fillText(result.headline, 416, 332);
  ctx.fillStyle = PAPER;
  ctx.font = `500 28px ${SERIF}`;
  ctx.fillText(`You ${score.you} – ${score.ai} ${rival().short}`, 416, 374);
  ctx.font = '500 16.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,244,255,0.88)';
  ctx.fillText(result.sub, 416, 406);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#d8b56a';
  ctx.fillText(result.nextRival
    ? `Enter — face ${result.nextRival.short} next   ·   R rematch   ·   L ladder`
    : 'R rematch   ·   L ladder', 416, 442);
  ctx.textAlign = 'left';
  ctx.restore();
}
function drawIceChip() {
  // The venue's ice, quantified, where a broadcast puts conditions.
  const label = `${ice().name.toUpperCase()} ICE · friction x${ice().friction.toFixed(2)} · curl x${ice().curl.toFixed(2)}`;
  ctx.font = '600 12px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 40;
  const x = 462 - w / 2;
  roundRect(x, 22, w, 28, 14);
  ctx.fillStyle = 'rgba(7,19,32,0.66)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,176,216,0.32)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 16, 36, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#7fb0d8';
  ctx.fill();
  ctx.fillStyle = 'rgba(205,226,242,0.92)';
  ctx.fillText(label, x + 28, 41);
}
// House Cam: broadcast inset magnifying the button while you aim or read
// the analysis — rings, stones, counting outlines and measurement lines.
function drawHouseCam() {
  const show = (turn === 'you' && !busy && !gameOver)
    || (analysis && performance.now() < analysis.until);
  if (!show || !stones.some((st) => !st.out)) return;
  const x = 1042;
  const y = 448;
  const w = 192;
  const h = 162;
  const scale = 0.52;
  ctx.save();
  roundRect(x, y, w, h, 10);
  ctx.fillStyle = 'rgba(7,19,32,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,181,106,0.5)';
  ctx.stroke();
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(216,181,106,0.92)';
  ctx.fillText('H O U S E   C A M', x + 12, y + 18);
  ctx.beginPath();
  roundRect(x + 4, y + 24, w - 8, h - 28, 8);
  ctx.clip();
  ctx.fillStyle = '#dcebf5';
  ctx.fillRect(x, y + 24, w, h - 24);
  const cx = x + w / 2;
  const cy = y + 24 + (h - 24) / 2;
  const ringColors = ['#7fa8c9', '#eef3f7', '#c96a5e', '#eef3f7'];
  RINGS.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.fillStyle = ringColors[i];
    ctx.fill();
  });
  const lying = scoringStones();
  for (const st of stones) {
    if (st.out) continue;
    const sx = cx + (st.x - HOUSE.x) * scale;
    const sy = cy + (st.y - HOUSE.y) * scale;
    if (sx < x - 14 || sx > x + w + 14 || sy < y + 10 || sy > y + h + 14) continue;
    if (lying.stones.includes(st)) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx, sy);
      ctx.strokeStyle = 'rgba(216,181,106,0.9)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(sx, sy, STONE_R * scale, 0, Math.PI * 2);
    ctx.fillStyle = TEAMS[st.team].color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (lying.stones.includes(st)) {
      ctx.beginPath();
      ctx.arc(sx, sy, STONE_R * scale + 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.restore();
}
function drawHud() {
  if (screen === 'ladder') { drawLadderScreen(); drawAchToast(); return; }
  if (screen === 'problems') { drawProblemsScreen(); drawAchToast(); return; }
  if (screen === 'achievements') { drawAchievementsScreen(); drawAchToast(); return; }
  drawTitleBlock();
  drawIceChip();
  drawScoreboard();
  drawAiCallout();
  drawAnalysisCard();
  drawControlStrip();
  drawPowerMeter();
  drawSweepTag();
  drawBannerStrip();
  if (gameOver && mode === 'problem') drawProblemResult();
  else if (gameOver) drawMatchResult();
  drawAchToast();
}
// === athletes =================================================================
// Flat-silhouette players in team kit: the thrower crouched at the hack, a
// sweeper skating beside the sliding stone with the broom working, and both
// skips stationed at the house. Chunky shapes, ground shadows, no stick men.
function drawAthlete(x, y, team, pose, dir = 1, t = 0) {
  const kit = TEAMS[team];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  // Ground shadow.
  ctx.beginPath();
  ctx.ellipse(2, 36, 30, 7.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16,44,72,0.24)';
  ctx.fill();
  const limb = (x1, y1, x2, y2, w, color) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  const trousers = '#16283d';
  const skin = '#d9a37e';
  let hip; let shoulder; let head;
  if (pose === 'throw') {
    hip = [-16, 0]; shoulder = [6, -14]; head = [15, -27];
    limb(...hip, 4, 18, 11, trousers); limb(4, 18, 20, 31, 10, trousers); // slide leg
    limb(...hip, -32, 14, 11, trousers); limb(-32, 14, -46, 24, 10, trousers); // trailing leg
    limb(20, 31, 29, 33, 7, '#0e1c2e'); limb(-46, 24, -54, 28, 7, '#0e1c2e'); // shoes
  } else if (pose === 'sweep') {
    const stride = Math.sin(t / 150) * 7;
    hip = [-2, 4]; shoulder = [10, -20]; head = [15, -34];
    limb(...hip, -10 - stride, 20, 11, trousers); limb(-10 - stride, 20, -14 - stride, 35, 10, trousers);
    limb(...hip, 12 + stride, 20, 11, trousers); limb(12 + stride, 20, 18 + stride, 35, 10, trousers);
    limb(-14 - stride, 35, -6 - stride, 36, 7, '#0e1c2e');
    limb(18 + stride, 35, 27 + stride, 36, 7, '#0e1c2e');
  } else { // skip, standing at the house
    hip = [0, 6]; shoulder = [2, -22]; head = [4, -37];
    limb(...hip, -7, 21, 11, trousers); limb(-7, 21, -9, 36, 10, trousers);
    limb(...hip, 9, 21, 11, trousers); limb(9, 21, 13, 36, 10, trousers);
    limb(-9, 36, -1, 37, 7, '#0e1c2e'); limb(13, 36, 21, 37, 7, '#0e1c2e');
  }
  // Torso: team jacket with a white chest stripe.
  limb(...hip, ...shoulder, 19, kit.dark);
  limb(hip[0] + 3, hip[1] - 4, shoulder[0] + 3, shoulder[1] + 3, 3.5, 'rgba(255,255,255,0.55)');
  // Head with team cap.
  ctx.beginPath();
  ctx.arc(head[0], head[1], 10.5, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(head[0], head[1] - 1.5, 10.5, Math.PI * 1.02, Math.PI * 2.02);
  ctx.fillStyle = kit.dark;
  ctx.fill();
  ctx.fillStyle = kit.dark;
  roundRect(head[0] + 4, head[1] - 5, 13, 4.5, 2.2); // cap brim
  ctx.fill();
  // Arms and broom per pose.
  if (pose === 'throw') {
    limb(...shoulder, 24, -2, 9, kit.dark); limb(24, -2, 38, 12, 8, kit.dark);
    ctx.beginPath(); ctx.arc(39, 13, 4.6, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill();
    limb(...shoulder, -12, -4, 9, kit.dark); limb(-12, -4, -24, 6, 8, kit.dark);
  } else if (pose === 'sweep') {
    const work = sweeping && moving && moving.team === team;
    const osc = Math.sin(t / (work ? 55 : 130)) * (work ? 13 : 8);
    const gripTop = [27, -8];
    const gripLow = [33, 6];
    const broomHead = [52 + osc, 31];
    limb(...shoulder, 20, -12, 9, kit.dark); limb(20, -12, ...gripTop, 8, kit.dark);
    limb(...shoulder, 22, -2, 9, kit.dark); limb(22, -2, ...gripLow, 8, kit.dark);
    limb(gripTop[0] - 6, gripTop[1] - 9, broomHead[0], broomHead[1] - 4, 4.5, '#8a5a2b');
    ctx.save();
    ctx.translate(broomHead[0], broomHead[1]);
    ctx.rotate(osc * 0.012);
    ctx.fillStyle = '#5d84a8';
    roundRect(-17, -5, 34, 11, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    roundRect(-17, 3.5, 34, 3, 1.5);
    ctx.fill();
    ctx.restore();
  } else { // skip: one arm pointing the line, broom planted in the other
    const bob = Math.sin(t / 420) * 2.5;
    limb(...shoulder, 20, -18 + bob, 9, kit.dark);
    limb(20, -18 + bob, 36, -24 + bob, 8, kit.dark);
    ctx.beginPath(); ctx.arc(37, -24 + bob, 4.6, 0, Math.PI * 2); ctx.fillStyle = skin; ctx.fill();
    limb(...shoulder, -11, -8, 9, kit.dark); limb(-11, -8, -15, 4, 8, kit.dark);
    limb(-15, -14, -15, 30, 4.5, '#8a5a2b');
    ctx.fillStyle = '#5d84a8';
    roundRect(-29, 28, 28, 10, 5);
    ctx.fill();
  }
  ctx.restore();
}
function drawAthletes() {
  const t = performance.now();
  // Both skips stationed beyond the house, pointing the line.
  drawAthlete(HOUSE.x + 168, HOUSE.y - 104, 'ai', 'skip', -1, t);
  drawAthlete(HOUSE.x + 168, HOUSE.y + 104, 'you', 'skip', -1, t + 700);
  // Thrower at the hack: crouched over the stone while aiming, standing to
  // watch once it slides.
  const throwerTeam = moving ? moving.team : turn;
  if (!gameOver) {
    drawAthlete(HACK.x - 46, HACK.y - 6, throwerTeam,
      moving || busy ? 'skip' : 'throw', 1, t);
  }
}
function drawSweeper() {
  if (!moving || moving.out) return;
  const below = moving.y < 520;
  const x = clamp(moving.x - 74, SHEET.left + 60, SHEET.right - 90);
  const y = clamp(moving.y + (below ? 30 : -66), SHEET.top + 70, SHEET.bottom - 60);
  drawAthlete(x, y, moving.team, 'sweep', 1, performance.now());
}


// === rival portraits: procedurally painted faces ==============================
// Twelve distinct skips from twelve recipes: skin, hair style and colour,
// optional hat, team kit. Painted in a clipped circle like a broadcast
// headshot — no image assets anywhere in the game.
function drawAvatar(x, y, r, rv, locked = false) {
  const f = rv.face;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  const bg = ctx.createLinearGradient(x, y - r, x, y + r);
  bg.addColorStop(0, '#27435e');
  bg.addColorStop(1, '#0d2036');
  ctx.fillStyle = bg;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  // Kit shoulders.
  ctx.beginPath();
  ctx.ellipse(x, y + r * 1.05, r * 0.92, r * 0.72, 0, 0, Math.PI * 2);
  ctx.fillStyle = f.kit;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(x - r * 0.92, y + r * 0.62, r * 1.84, r * 0.10);
  // Neck and face.
  ctx.fillStyle = f.skin;
  ctx.fillRect(x - r * 0.16, y + r * 0.28, r * 0.32, r * 0.34);
  ctx.beginPath();
  ctx.ellipse(x, y - r * 0.08, r * 0.52, r * 0.60, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hair by style.
  ctx.fillStyle = f.hair;
  const hairArc = (a0, a1, rr = 0.56) => {
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.34, r * rr, r * (rr - 0.04), 0, a0, a1);
    ctx.fill();
  };
  if (f.style === 'ponytail') {
    hairArc(Math.PI * 0.95, Math.PI * 2.05);
    ctx.beginPath(); ctx.ellipse(x + r * 0.58, y + r * 0.18, r * 0.16, r * 0.44, 0.25, 0, Math.PI * 2); ctx.fill();
  } else if (f.style === 'bun') {
    hairArc(Math.PI * 0.95, Math.PI * 2.05);
    ctx.beginPath(); ctx.arc(x, y - r * 0.72, r * 0.22, 0, Math.PI * 2); ctx.fill();
  } else if (f.style === 'long') {
    ctx.fillRect(x - r * 0.62, y - r * 0.55, r * 0.24, r * 1.15);
    ctx.fillRect(x + r * 0.38, y - r * 0.55, r * 0.24, r * 1.15);
    hairArc(Math.PI * 0.92, Math.PI * 2.08);
  } else if (f.style === 'bob') {
    ctx.fillRect(x - r * 0.60, y - r * 0.52, r * 0.22, r * 0.78);
    ctx.fillRect(x + r * 0.38, y - r * 0.52, r * 0.22, r * 0.78);
    hairArc(Math.PI * 0.92, Math.PI * 2.08);
  } else if (f.style === 'curly') {
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.02 + i * 0.12);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.50, y - r * 0.14 + Math.sin(a) * r * 0.56, r * 0.20, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (f.style === 'beard') {
    hairArc(Math.PI * 1.02, Math.PI * 1.98, 0.54);
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.30, r * 0.46, r * 0.34, 0, 0, Math.PI);
    ctx.fill();
  } else if (f.style === 'flat') {
    ctx.fillRect(x - r * 0.54, y - r * 0.72, r * 1.08, r * 0.30);
  } else { // short / slick
    hairArc(Math.PI * 1.0, Math.PI * 2.0, 0.55);
  }
  // Optional hat over the hair.
  if (f.hat) {
    ctx.fillStyle = f.hat;
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.52, r * 0.58, r * 0.34, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    roundRect(x - r * 0.66, y - r * 0.56, r * 1.32, r * 0.13, r * 0.06);
    ctx.fill();
  }
  // Eyes, brows, nose, mouth — quiet broadcast portrait, not a cartoon.
  ctx.fillStyle = 'rgba(30,24,20,0.92)';
  for (const ex of [-0.20, 0.20]) {
    ctx.beginPath();
    ctx.ellipse(x + r * ex, y - r * 0.10, r * 0.055, r * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x + r * ex - r * 0.10, y - r * 0.27, r * 0.20, r * 0.045);
  }
  ctx.strokeStyle = 'rgba(120,80,55,0.65)';
  ctx.lineWidth = Math.max(1, r * 0.035);
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.02);
  ctx.lineTo(x - r * 0.05, y + r * 0.14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140,70,60,0.9)';
  ctx.lineWidth = Math.max(1.2, r * 0.05);
  ctx.beginPath();
  ctx.arc(x, y + r * 0.20, r * 0.20, Math.PI * 0.18, Math.PI * 0.82);
  ctx.stroke();
  if (locked) {
    ctx.fillStyle = 'rgba(7,19,32,0.55)';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(216,181,106,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

// === problem mode flow ========================================================
function startProblem(index) {
  transitionAt = performance.now();
  mode = 'problem';
  problemIndex = index;
  problemResult = null;
  const prob = PROBLEMS[index];
  applyRival(prob.rival);
  if (!career.icesPlayed.includes(ice().name)) career.icesPlayed.push(ice().name);
  screen = 'match';
  clearTimeout(endTimer);
  fractures = [];
  fractureFlash = null;
  score = { you: 0, ai: 0 };
  endScores = [];
  endNo = 1;
  hammer = 'you';
  gameOver = false;
  analysis = null;
  aiCallout = null;
  particles = [];
  stones = [];
  thrown = { you: 0, ai: STONES_PER_END };
  moving = null;
  busy = false;
  turn = 'you';
  problemTarget = null;
  for (const [team, dx, dy] of prob.stones) {
    const st = { x: HOUSE.x + dx, y: HOUSE.y + dy, vx: 0, vy: 0, curl: 0, team, spin: dx * 0.01, out: false };
    stones.push(st);
    if (team === 'ai' && (!problemTarget || dist(st, HOUSE) < dist(problemTarget, HOUSE))) problemTarget = st;
  }
  announceStatus(`Problem ${prob.no}: ${prob.name}. ${GOAL_TEXT[prob.goal]} — one stone.`);
}
function finishProblem() {
  const prob = PROBLEMS[problemIndex];
  const lying = scoringStones();
  const myStone = lastShot ? lastShot.stone : null;
  const myDist = myStone && !myStone.out ? dist(myStone, HOUSE) : Infinity;
  let solved = false;
  if (prob.goal === 'count') solved = lying.team === 'you' && lying.stones.length >= 1;
  if (prob.goal === 'count2') solved = lying.team === 'you' && lying.stones.length >= 2;
  if (prob.goal === 'remove') solved = !!problemTarget && (problemTarget.out || dist(problemTarget, HOUSE) > RINGS[0] + STONE_R);
  if (prob.goal === 'draw4') solved = myDist <= RINGS[2] + STONE_R;
  if (prob.goal === 'clear') solved = !stones.some((s) => s.team === 'ai' && !s.out && dist(s, HOUSE) <= RINGS[0] + STONE_R);
  let stars = 0;
  if (solved) {
    stars = 1;
    if (myDist <= RINGS[2] || lying.stones.length >= 2) stars += 1;
    if (myDist <= 34 || lying.stones.length >= 3) stars += 1;
    stars = Math.min(3, stars);
    if (stars > problemStars[problemIndex]) problemStars[problemIndex] = stars;
    career.problemsSolved = problemStars.filter((v) => v > 0).length;
    checkAchievements();
    saveProgress();
    playTone(880, 0.24, 0.13);
  } else {
    playTone(220, 0.24, 0.11);
  }
  problemResult = {
    solved, stars, shownAt: performance.now(),
    headline: solved ? `${prob.name} — solved!` : `${prob.name} — not yet`,
    sub: solved
      ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  ${GOAL_TEXT[prob.goal]}: done.`
      : `${GOAL_TEXT[prob.goal]}. Read the ice and run it back.`,
  };
  gameOver = true;
  busy = true;
  announceStatus(`${problemResult.headline} ${problemResult.sub}`);
}
function drawProblemResult() {
  if (!problemResult) return;
  const prob = PROBLEMS[problemIndex];
  ctx.save();
  ctx.globalAlpha = easeOut((performance.now() - problemResult.shownAt) / 300);
  roundRect(138, 262, 556, 196, 14);
  ctx.fillStyle = 'rgba(7,19,32,0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,181,106,0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(216,181,106,0.85)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(`LAST-STONE PROBLEM ${prob.no} / 24  ·  ${ice().name.toUpperCase()} ICE`, 416, 296);
  ctx.fillStyle = GOLD;
  ctx.font = `600 36px ${SERIF}`;
  ctx.fillText(problemResult.headline, 416, 342);
  ctx.fillStyle = PAPER;
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText(problemResult.sub, 416, 378);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#d8b56a';
  ctx.fillText(problemIndex < PROBLEMS.length - 1
    ? 'Enter — next problem   ·   R retry   ·   P problem book   ·   L ladder'
    : 'R retry   ·   P problem book   ·   L ladder', 416, 422);
  ctx.textAlign = 'left';
  ctx.restore();
}

// === problems book and achievements screens ===================================
function problemCardRect(i) {
  return { x: 64 + (i % 6) * 196, y: 150 + Math.floor(i / 6) * 118, w: 184, h: 106 };
}
function drawProblemsScreen() {
  ctx.fillStyle = 'rgba(4,12,22,0.88)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAPER;
  ctx.font = `600 40px ${SERIF}`;
  ctx.fillText('Last-Stone ', 64, 72);
  ctx.fillStyle = GOLD;
  ctx.font = `italic 600 40px ${SERIF}`;
  ctx.fillText('Problems', 64 + ctx.measureText('Last-Stone ').width, 72);
  const solved = problemStars.filter((v) => v > 0).length;
  const stars = problemStars.reduce((a, b) => a + b, 0);
  ctx.textAlign = 'right';
  ctx.font = `600 18px ${SERIF}`;
  ctx.fillStyle = PAPER;
  ctx.fillText(`${solved} / 24 solved · ${stars} / 72 stars`, 1216, 64);
  ctx.font = '500 14.5px system-ui, sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('One stone. One house. No second chances.', 1216, 90);
  ctx.textAlign = 'left';
  PROBLEMS.forEach((prob, i) => {
    const card = problemCardRect(i);
    const selected = i === problemSel;
    roundRect(card.x, card.y, card.w, card.h, 10);
    const grad = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    grad.addColorStop(0, 'rgba(18,40,62,0.95)');
    grad.addColorStop(1, 'rgba(7,19,32,0.96)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = selected ? 'rgba(216,181,106,0.9)' : HAIRLINE;
    ctx.lineWidth = selected ? 1.6 : 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(226,235,243,0.45)';
    ctx.font = `italic 600 19px ${SERIF}`;
    ctx.fillText(String(prob.no), card.x + 14, card.y + 28);
    ctx.textAlign = 'right';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = GOLD;
    ctx.fillText('★'.repeat(problemStars[i]) + '☆'.repeat(3 - problemStars[i]), card.x + card.w - 12, card.y + 27);
    ctx.textAlign = 'left';
    ctx.fillStyle = PAPER;
    ctx.font = `600 16.5px ${SERIF}`;
    if (ctx.measureText(prob.name).width > card.w - 24) ctx.font = `600 14px ${SERIF}`;
    ctx.fillText(prob.name, card.x + 14, card.y + 54);
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(160,196,226,0.88)';
    ctx.fillText(GOAL_TEXT[prob.goal], card.x + 14, card.y + 74);
    ctx.fillStyle = 'rgba(226,235,243,0.55)';
    ctx.fillText(`${ICE_CONDITIONS[RIVALS[prob.rival].ice].name} ice · vs ${RIVALS[prob.rival].short}`, card.x + 14, card.y + 92);
  });
  ctx.textAlign = 'center';
  ctx.font = '500 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226,235,243,0.72)';
  ctx.fillText('Arrow keys select · Enter or click plays the problem · Esc / L back to the ladder', W / 2, 664);
  ctx.textAlign = 'left';
}
function drawAchievementsScreen() {
  ctx.fillStyle = 'rgba(4,12,22,0.88)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAPER;
  ctx.font = `600 40px ${SERIF}`;
  ctx.fillText('Achievements ', 64, 72);
  ctx.fillStyle = GOLD;
  ctx.font = `italic 600 40px ${SERIF}`;
  ctx.fillText('& Career', 64 + ctx.measureText('Achievements ').width, 72);
  const got = ACHIEVEMENTS.filter((a) => unlockedAch[a[0]]).length;
  ctx.textAlign = 'right';
  ctx.font = `600 18px ${SERIF}`;
  ctx.fillStyle = PAPER;
  ctx.fillText(`${got} / 20 honours`, 1216, 64);
  ctx.textAlign = 'left';
  // Career ledger strip.
  const stats = [
    ['Matches', career.matches], ['Wins', career.wins], ['Ends won', career.endsWon],
    ['Stones thrown', career.stonesThrown], ['Takeouts', career.takeouts],
    ['Fractures', career.fractures], ['Deflections', career.deflections],
    ['Problems solved', problemStars.filter((v) => v > 0).length],
  ];
  roundRect(64, 92, 1152, 58, 10);
  ctx.fillStyle = 'rgba(18,40,62,0.9)';
  ctx.fill();
  ctx.strokeStyle = HAIRLINE;
  ctx.stroke();
  stats.forEach(([label, value], i) => {
    const x = 88 + i * 144;
    ctx.font = `600 24px ${SERIF}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(String(value), x, 122);
    ctx.font = '600 10.5px system-ui, sans-serif';
    ctx.fillStyle = MUTED;
    ctx.fillText(label.toUpperCase(), x, 140);
  });
  ACHIEVEMENTS.forEach(([id, name, desc], i) => {
    const x = 64 + (i % 2) * 584;
    const y = 168 + Math.floor(i / 2) * 47;
    const has = !!unlockedAch[id];
    roundRect(x, y, 568, 40, 8);
    ctx.fillStyle = has ? 'rgba(216,181,106,0.10)' : 'rgba(18,40,62,0.55)';
    ctx.fill();
    ctx.strokeStyle = has ? 'rgba(216,181,106,0.5)' : HAIRLINE;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 24, y + 20, 11, 0, Math.PI * 2);
    ctx.fillStyle = has ? GOLD : 'rgba(226,235,243,0.16)';
    ctx.fill();
    ctx.fillStyle = has ? '#071423' : 'rgba(226,235,243,0.5)';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(has ? '★' : '?', x + 24, y + 24.5);
    ctx.textAlign = 'left';
    ctx.font = `600 16px ${SERIF}`;
    ctx.fillStyle = has ? PAPER : 'rgba(226,235,243,0.62)';
    ctx.fillText(name, x + 48, y + 25);
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillStyle = MUTED;
    const nameW = ctx.measureText(name).width;
    ctx.fillText(`— ${desc}`, x + 58 + nameW + 42, y + 25);
  });
  ctx.textAlign = 'center';
  ctx.font = '500 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226,235,243,0.72)';
  ctx.fillText('Esc / L back to the ladder', W / 2, 676);
  ctx.textAlign = 'left';
}
function drawAchToast() {
  if (!achToast || performance.now() > achToast.until) return;
  const fade = Math.min(
    clamp((performance.now() - achToast.shownAt) / 300, 0, 1),
    clamp((achToast.until - performance.now()) / 400, 0, 1));
  ctx.save();
  ctx.globalAlpha = fade;
  const w = 340;
  const x = W - w - 46;
  const y = 556;
  roundRect(x, y, w, 58, 10);
  ctx.fillStyle = 'rgba(7,19,32,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,181,106,0.8)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 30, y + 29, 15, 0, Math.PI * 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.fillStyle = '#071423';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★', x + 30, y + 34.5);
  ctx.textAlign = 'left';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(216,181,106,0.9)';
  ctx.fillText('A C H I E V E M E N T   U N L O C K E D', x + 56, y + 22);
  ctx.font = `600 18px ${SERIF}`;
  ctx.fillStyle = PAPER;
  ctx.fillText(achToast.name, x + 56, y + 45);
  ctx.restore();
}

// === Frostline ladder screen ====================================================
function ladderCardRect(i) {
  return { x: 48 + (i % 4) * 304, y: 122 + Math.floor(i / 4) * 156, w: 288, h: 144 };
}
function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}
function drawLadderScreen() {
  ctx.fillStyle = 'rgba(4,12,22,0.80)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAPER;
  ctx.font = `600 46px ${SERIF}`;
  ctx.fillText('Curl ', 64, 74);
  ctx.fillStyle = GOLD;
  ctx.font = `italic 600 46px ${SERIF}`;
  ctx.fillText('Clash', 64 + ctx.measureText('Curl ').width, 74);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(216,181,106,0.78)';
  ctx.fillText('F R O S T L I N E   F R A C T U R E', 66, 104);
  const beatenCount = beaten.filter(Boolean).length;
  ctx.textAlign = 'right';
  ctx.font = `600 17px ${SERIF}`;
  ctx.fillStyle = PAPER;
  ctx.fillText(beatenCount === RIVALS.length
    ? 'CHAMPION — all twelve rivals beaten'
    : `${beatenCount} of ${RIVALS.length} rivals beaten`, 1216, 66);
  ctx.font = '500 15px system-ui, sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('Twelve rivals · 12 ice sheets · 24 problems · 20 achievements', 1216, 92);
  ctx.textAlign = 'left';
  RIVALS.forEach((r, i) => {
    const card = ladderCardRect(i);
    const locked = i >= unlockedCount;
    const selected = i === ladderSel;
    const cardIce = ICE_CONDITIONS[r.ice];
    const lift = selected ? spring((performance.now() - selAt) / 420) : 0;
    const cy = card.y - lift * 4;
    roundRect(card.x, cy + 6, card.w, card.h, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    roundRect(card.x, cy, card.w, card.h, 12);
    const grad = ctx.createLinearGradient(card.x, cy, card.x, cy + card.h);
    grad.addColorStop(0, locked ? 'rgba(13,28,44,0.94)' : 'rgba(18,40,62,0.95)');
    grad.addColorStop(1, 'rgba(7,19,32,0.96)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = selected ? 'rgba(216,181,106,0.9)' : HAIRLINE;
    ctx.lineWidth = selected ? 1.6 : 1;
    ctx.stroke();
    if (selected) { // champagne top rule marks the chosen duel
      ctx.fillStyle = GOLD;
      ctx.fillRect(card.x + 24, cy, 44, 2);
    }
    ctx.save();
    if (locked) ctx.globalAlpha = 0.55;
    // Painted portrait, rank numeral, rating — the rival has a face now.
    drawAvatar(card.x + 40, cy + 42, 27, r, locked);
    ctx.fillStyle = beaten[i] ? GOLD : 'rgba(226,235,243,0.75)';
    ctx.font = `italic 600 17px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), card.x + 40, cy + 86);
    if (beaten[i]) {
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillStyle = '#8fbf7f';
      ctx.fillText('✓', card.x + 40, cy + 102);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = PAPER;
    ctx.font = `600 20px ${SERIF}`;
    if (ctx.measureText(r.name).width > card.w - 138) ctx.font = `600 17px ${SERIF}`;
    ctx.fillText(r.name, card.x + 78, cy + 34);
    ctx.fillStyle = 'rgba(216,181,106,0.92)';
    const titleLine = `${r.title} · ${r.style}`;
    ctx.font = `italic 500 12.5px ${SERIF}`;
    if (ctx.measureText(titleLine).width > card.w - 138) ctx.font = `italic 500 11px ${SERIF}`;
    ctx.fillText(titleLine, card.x + 78, cy + 54);
    ctx.textAlign = 'right';
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(226,235,243,0.50)';
    ctx.fillText('RATING', card.x + card.w - 14, cy + 26);
    ctx.font = `600 23px ${SERIF}`;
    ctx.fillStyle = PAPER;
    ctx.fillText(String(r.rating), card.x + card.w - 14, cy + 50);
    ctx.textAlign = 'left';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(238,243,247,0.88)';
    ctx.fillText(`${r.venue}`, card.x + 78, cy + 74);
    ctx.fillStyle = 'rgba(160,196,226,0.85)';
    ctx.fillText(`${cardIce.name} · fr x${cardIce.friction.toFixed(2)} · curl x${cardIce.curl.toFixed(2)}`,
      card.x + 78, cy + 92);
    ctx.font = '500 11.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(234,244,255,0.68)';
    const bioText = locked ? cardIce.note : r.bio;
    ctx.fillText(bioText.length > 47 ? `${bioText.slice(0, 46)}…` : bioText, card.x + 16, cy + 114);
    ctx.restore();
    // Status line.
    ctx.font = '700 11.5px system-ui, sans-serif';
    if (beaten[i]) {
      ctx.fillStyle = '#8fbf7f';
      ctx.fillText('B E A T E N  —  rematch any time', card.x + 24, cy + card.h - 8);
    } else if (!locked) {
      ctx.fillStyle = '#d8b56a';
      ctx.fillText(selected ? 'ENTER OR CLICK TO DUEL  →' : 'NEXT UP — ready when you are',
        card.x + 24, cy + card.h - 8);
    } else {
      ctx.fillStyle = 'rgba(234,244,255,0.55)';
      ctx.fillText(`LOCKED — beat ${RIVALS[i - 1].short} first`, card.x + 24, cy + card.h - 8);
      // Padlock glyph.
      const lx = card.x + card.w - 40;
      const ly = cy + card.h - 26;
      ctx.strokeStyle = 'rgba(216,181,106,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(lx + 9, ly + 2, 7, Math.PI, 0);
      ctx.stroke();
      roundRect(lx, ly + 2, 18, 15, 3);
      ctx.fillStyle = 'rgba(216,181,106,0.75)';
      ctx.fill();
    }
  });
  // Mode pills: the problem book and the honours ledger.
  const solvedCount = problemStars.filter((v) => v > 0).length;
  const achCount = ACHIEVEMENTS.filter((a) => unlockedAch[a[0]]).length;
  const pill = (x, label) => {
    ctx.font = '700 13px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 44;
    roundRect(x, 598, w, 34, 17);
    ctx.fillStyle = 'rgba(7,19,32,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,181,106,0.55)';
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.fillText(label, x + 22, 620);
    return w;
  };
  pill(330, `P — 24 LAST-STONE PROBLEMS (${solvedCount} SOLVED)`);
  pill(742, `A — 20 ACHIEVEMENTS (${achCount})`);
  ctx.textAlign = 'center';
  ctx.font = '500 13.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226,235,243,0.72)';
  ctx.fillText('Arrow keys select · Enter or click starts the duel · heavy takeouts fracture the ice · M mute', W / 2, 660);
  ctx.font = '400 12.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(226,235,243,0.45)';
  ctx.fillText('In a duel: mouse aims, hold to charge, A/D curl, hold S to sweep, R rematch, L ladder', W / 2, 684);
  ctx.textAlign = 'left';
}
function ladderClick(pos) {
  for (let i = 0; i < RIVALS.length; i++) {
    const card = ladderCardRect(i);
    if (pos.x >= card.x && pos.x <= card.x + card.w && pos.y >= card.y && pos.y <= card.y + card.h) {
      ladderSel = i;
      sheetImage = null;
      if (i < unlockedCount) startMatch(i);
      else announceStatus(`${RIVALS[i].name} is locked. Beat ${RIVALS[i - 1].short} first.`);
      return;
    }
  }
}

function draw() {
  ctx.save();
  if (shake > 0.1) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }
  drawSheet();
  if (screen !== 'match') {
    ctx.restore();
    drawHud();
    drawTransition();
    return;
  }
  drawFractures();
  if (turn === 'you' && !busy && !gameOver) predictPath();
  drawAthletes();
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
  drawSweeper();
  if (turn === 'you' && !busy && !gameOver) {
    drawStone({ x: HACK.x, y: HACK.y, team: 'you', spin: curl * 0.7, out: false });
  }
  drawParticles();
  // Counting stones always wear a thin gold outline once play settles;
  // full measurement lines belong to the stopped-stone and end phases.
  if (!moving) {
    const lying = scoringStones();
    ctx.save();
    for (const st of lying.stones) {
      ctx.beginPath();
      ctx.arc(st.x, st.y, STONE_R + 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(216,181,106,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  if (gameOver || (analysis && performance.now() < analysis.until)) drawScoringLines();
  drawHouseCam();
  ctx.restore();
  drawHud();
  drawTransition();
}
function drawTransition() {
  const t = (performance.now() - transitionAt) / 380;
  if (t >= 1) return;
  ctx.fillStyle = `rgba(4,12,22,${0.55 * (1 - easeOut(t))})`;
  ctx.fillRect(0, 0, W, H);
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
  if (screen !== 'match' || turn !== 'you' || busy || gameOver) return;
  charging = true;
  power = 0;
  powerDir = 1;
}
function releaseThrow() {
  if (!charging) return;
  charging = false;
  const angle = Math.atan2(aim.y - HACK.y, aim.x - HACK.x);
  const speed = 130 + power / 100 * 330;
  announceStatus(power > 86 ? 'Big weight — takeout pace! Hold S to sweep it straight.'
    : power < 34 ? 'Soft draw weight… sweep to stretch it.'
    : 'Good weight. Hold S to sweep it home!');
  throwStone('you', angle, speed, curl, power > 86 ? 'Takeout' : power < 34 ? 'Guard / draw' : 'Draw');
  power = 0;
}
canvas.addEventListener('pointermove', (e) => { aim = pointerPos(e); });
canvas.addEventListener('pointerdown', (e) => {
  aim = pointerPos(e);
  if (screen === 'ladder') {
    if (aim.y >= 598 && aim.y <= 632 && aim.x >= 330 && aim.x <= 720) { screen = 'problems'; transitionAt = performance.now(); return; }
    if (aim.y >= 598 && aim.y <= 632 && aim.x >= 742 && aim.x <= 1030) { screen = 'achievements'; transitionAt = performance.now(); return; }
    ladderClick(aim);
    return;
  }
  if (screen === 'problems') {
    for (let i = 0; i < PROBLEMS.length; i++) {
      const c = problemCardRect(i);
      if (aim.x >= c.x && aim.x <= c.x + c.w && aim.y >= c.y && aim.y <= c.y + c.h) {
        problemSel = i;
        startProblem(i);
        return;
      }
    }
    return;
  }
  if (screen === 'achievements') return;
  beginCharge();
});
window.addEventListener('pointerup', releaseThrow);
window.addEventListener('keydown', (e) => {
  if (screen === 'ladder') {
    const move = (d) => {
      ladderSel = clamp(ladderSel + d, 0, RIVALS.length - 1);
      selAt = performance.now();
      sheetImage = null;
    };
    if (e.code === 'ArrowLeft') move(-1);
    if (e.code === 'ArrowRight') move(1);
    if (e.code === 'ArrowUp') move(-4);
    if (e.code === 'ArrowDown') move(4);
    if (/^Digit[1-9]$/.test(e.code)) { ladderSel = clamp(Number(e.code.slice(5)) - 1, 0, RIVALS.length - 1); selAt = performance.now(); }
    if (e.code === 'KeyP') { screen = 'problems'; transitionAt = performance.now(); }
    if (e.code === 'KeyA') { screen = 'achievements'; transitionAt = performance.now(); }
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      if (ladderSel < unlockedCount) startMatch(ladderSel);
      else announceStatus(`${RIVALS[ladderSel].name} is locked. Beat ${RIVALS[ladderSel - 1].short} first.`);
    }
    if (e.code === 'KeyM') { muted = !muted; announceStatus(muted ? 'Sound off.' : 'Sound on.'); }
    return;
  }
  if (screen === 'problems') {
    const move = (d) => { problemSel = clamp(problemSel + d, 0, PROBLEMS.length - 1); };
    if (e.code === 'ArrowLeft') move(-1);
    if (e.code === 'ArrowRight') move(1);
    if (e.code === 'ArrowUp') move(-6);
    if (e.code === 'ArrowDown') move(6);
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); startProblem(problemSel); }
    if (e.code === 'Escape' || e.code === 'KeyL') toLadder();
    if (e.code === 'KeyM') { muted = !muted; announceStatus(muted ? 'Sound off.' : 'Sound on.'); }
    return;
  }
  if (screen === 'achievements') {
    if (e.code === 'Escape' || e.code === 'KeyL' || e.code === 'KeyA') toLadder();
    if (e.code === 'KeyM') { muted = !muted; announceStatus(muted ? 'Sound off.' : 'Sound on.'); }
    return;
  }
  if (e.code === 'KeyP' && mode === 'problem') { screen = 'problems'; transitionAt = performance.now(); return; }
  if (e.code === 'KeyL' || e.code === 'Escape') { toLadder(); return; }
  if (e.code === 'Enter' && gameOver && mode === 'problem') {
    if (problemIndex < PROBLEMS.length - 1) startProblem(problemIndex + 1);
    return;
  }
  if (e.code === 'Enter' && gameOver && matchResult && matchResult.nextRival) {
    startMatch(rivalIndex + 1);
    return;
  }
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') curl = clamp(curl - 0.12, -1, 1);
  if (e.code === 'KeyD' || e.code === 'ArrowRight') curl = clamp(curl + 0.12, -1, 1);
  if (e.code === 'KeyS' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') sweeping = true;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) beginCharge(); }
  if (e.code === 'KeyR') { clearTimeout(endTimer); if (mode === 'problem') startProblem(problemIndex); else resetMatch(); }
  if (e.code === 'KeyM') { muted = !muted; announceStatus(muted ? 'Sound off.' : 'Sound on.'); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyS' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') sweeping = false;
  if (e.code === 'Space') releaseThrow();
});

// --- screenshot scenes ------------------------------------------------------------
// ?shot=cover|ladder|odds|champion renders real frames from the game's own
// state — the same ladder, physics and graphics a player sees — bypassing
// nothing but the wait. The cover leads: a decisive sweeping moment in a
// packed arena, house crowded, match on the line.
function placeStone(team, x, y, spin = 0) {
  stones.push({ x, y, vx: 0, vy: 0, curl: 0, team, spin, out: false });
  thrown[team] += 1;
}
function shotScene(name) {
  clearTimeout(endTimer);
  const scene = { start: 'odds', play: 'cover', end: 'champion' }[name] || name;
  if (scene === 'ladder') {
    beaten = [true, true, true, true, true, false, false, false, false, false, false, false];
    unlockedCount = 6;
    ladderSel = 5;
    screen = 'ladder';
    sheetImage = null;
    announceStatus('Frostline Fracture ladder. Choose your rival.');
  } else if (scene === 'cover') {
    // Decisive moment vs Marcus Reid on fast ice: end 3, tied 3-3, Marcus
    // counts one with six stones crowding the house, and your hammer stone
    // sliding in under the broom, a metre from the stone it must beat.
    beaten = [true, true, true, true, true, true, false, false, false, false, false, false];
    unlockedCount = 7;
    applyRival(6);
    screen = 'match';
    score = { you: 3, ai: 3 };
    endScores = [{ you: 2, ai: 0 }, { you: 1, ai: 3 }];
    endNo = 3;
    hammer = 'you';
    turn = 'you';
    placeStone('ai', HOUSE.x - 14, HOUSE.y + 10, -0.7); // Marcus counts this one
    placeStone('you', HOUSE.x + 32, HOUSE.y - 26, 0.8); // your best, second
    placeStone('ai', HOUSE.x - 48, HOUSE.y - 36, 0.3); // third, tight
    placeStone('you', HOUSE.x + 66, HOUSE.y + 44, 1.4); // fourth, in the eight-foot
    placeStone('you', HOUSE.x - 214, HOUSE.y + 48, -0.2); // your guard
    placeStone('ai', HOUSE.x - 178, HOUSE.y - 76, 1.1); // his guard
    placeStone('ai', HOUSE.x + 104, HOUSE.y - 66, -1.2); // back of the house
    thrown = { you: 4, ai: 4 }; // hammer stone sliding, none left
    const slider = { x: HOUSE.x - 104, y: HOUSE.y + 48, vx: 120, vy: -18, curl: 0.3, team: 'you', spin: 1.2, out: false };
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
    spray(slider.x + 30, slider.y + 14, 30, 85);
    spray(HOUSE.x - 14, HOUSE.y + 10, 12, 55, '216,181,106');
    // Two fracture networks from earlier takeouts: the broken ice is the
    // signature, so the cover shows it glowing across the house.
    spawnFracture(HOUSE.x - 60, HOUSE.y - 30, 0.8, 0.6, 260);
    spawnFracture(HOUSE.x - 150, HOUSE.y + 86, 0.9, -0.4, 220);
    spawnFracture(HOUSE.x - 300, HOUSE.y - 96, 0.7, 0.7, 245);
    fractureFlash = null;
    for (const f of fractures) f.born = performance.now() - 2000;
    announceStatus('Sweep! Beat Marcus\'s stone and the match is yours.');
  } else if (scene === 'odds') {
    // Shot Odds against Yuki Tanaka on keen ice: charging a draw, the Monte
    // Carlo landing cloud pooled around the button.
    beaten = [true, true, true, true, true, true, true, true, false, false, false, false];
    unlockedCount = 9;
    applyRival(8);
    screen = 'match';
    score = { you: 2, ai: 1 };
    endScores = [{ you: 2, ai: 1 }];
    endNo = 2;
    hammer = 'ai';
    turn = 'you';
    busy = false;
    placeStone('ai', HOUSE.x + 10, HOUSE.y - 42, 0.6);
    placeStone('you', HOUSE.x + 42, HOUSE.y + 30, -0.4);
    placeStone('you', HOUSE.x - 200, HOUSE.y + 64, 0.2); // guard
    placeStone('ai', HOUSE.x - 86, HOUSE.y - 72, 0.9);
    thrown = { you: 2, ai: 2 };
    spawnFracture(HOUSE.x - 96, HOUSE.y + 20, 0.85, 0.5, 240);
    fractureFlash = null;
    for (const f of fractures) f.born = performance.now() - 2000;
    aim = { x: HOUSE.x - 26, y: HOUSE.y - 62 };
    curl = 0.35;
    charging = true;
    power = 47;
    announceStatus('Your throw. Aim with the mouse, hold to charge, release to deliver.');
  } else if (scene === 'champion') {
    // The trophy frame: Ingrid Halvorsen beaten on championship ice, you lie
    // three, measurement lines on the counting stones, ladder complete.
    beaten = RIVALS.map(() => true);
    unlockedCount = 12;
    applyRival(11);
    screen = 'match';
    score = { you: 5, ai: 3 };
    endScores = [{ you: 2, ai: 0 }, { you: 0, ai: 3 }, { you: 3, ai: 0 }];
    endNo = 3;
    hammer = 'ai';
    turn = 'ai';
    placeStone('you', HOUSE.x - 16, HOUSE.y - 10, 0.5);
    placeStone('you', HOUSE.x + 52, HOUSE.y + 34, -0.6);
    placeStone('you', HOUSE.x - 64, HOUSE.y + 60, 0.1);
    placeStone('ai', HOUSE.x + 96, HOUSE.y - 58, 0.9);
    placeStone('ai', HOUSE.x - 64, HOUSE.y - 96, -0.3);
    thrown = { you: 4, ai: 4 };
    spawnFracture(HOUSE.x - 40, HOUSE.y + 30, 0.8, 0.6, 250);
    fractureFlash = null;
    for (const f of fractures) f.born = performance.now() - 2000;
    gameOver = true;
    busy = true;
    matchResult = {
      headline: 'FROSTLINE CHAMPION!',
      sub: 'You conquered all twelve rivals. The Frostline trophy is yours.',
      nextRival: null,
    };
    announceStatus('Final score 5–3. Frostline Champion! Press R for a rematch, L for the ladder.');
  }
}

// --- main loop ---------------------------------------------------------------------
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.033);
  last = now;
  if (charging && screen === 'match' && !params.get('shot')) {
    power += powerDir * dt * 82;
    if (power >= 100) { power = 100; powerDir = -1; }
    if (power <= 0) { power = 0; powerDir = 1; }
  }
  if (!params.get('shot') && screen === 'match') {
    physics(dt);
    updateParticles(dt);
  }
  draw();
  requestAnimationFrame(loop);
}

const shot = params.get('shot');
loadProgress();
if (shot) shotScene(shot);
else announceStatus('Frostline Fracture ladder. Choose your rival.');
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
  get screen() { return screen; },
  get rivalIndex() { return rivalIndex; },
  get rivalName() { return rival().name; },
  get iceName() { return ice().name; },
  get friction() { return iceFriction(); },
  get curlFactor() { return iceCurl(); },
  get unlockedCount() { return unlockedCount; },
  get beaten() { return beaten; },
  get ladderSel() { return ladderSel; },
  get muted() { return muted; },
  get mode() { return mode; },
  get fractures() { return fractures; },
  get problemStars() { return problemStars; },
  get problemResult() { return problemResult; },
  get unlockedAch() { return unlockedAch; },
  get career() { return career; },
  get rivals() { return RIVALS; },
  get problems() { return PROBLEMS; },
  startMatch,
  startProblem,
  toLadder,
};

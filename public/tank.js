// The moving scene behind the laptop's page: water, bowls, fish, paper and the
// shark. It only draws. app.js tells it what happened in the game.
import { FISH } from './fish.js';
import { makeSea, swell } from './water.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (from, to, rate, dt) => lerp(from, to, 1 - Math.exp(-rate * dt));
const smooth = t => t * t * (3 - 2 * t);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const css = (c, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;

const TEAL = [rgb('#17808a'), rgb('#0a4a55'), rgb('#042229')];
// Each round has its own water: top, middle, deep, the colour of the light, and
// how much of a low sun there is.
const ROUND_WATER = [
  { c: [rgb('#1b9aa3'), rgb('#0b6270'), rgb('#05313c')], ray: [.80, 1, .82], sun: .35 },  // sunny reef
  { c: [rgb('#a85a44'), rgb('#4b3a5e'), rgb('#14162f')], ray: [1, .74, .46], sun: 1 },    // sunset
  { c: [rgb('#123f66'), rgb('#0a2040'), rgb('#040a1a')], ray: [.50, .72, 1], sun: 0 },    // deep night
  { c: [rgb('#6a4a9e'), rgb('#33256b'), rgb('#0e0b2a')], ray: [.92, .74, 1], sun: .6 },     // tiebreaker: violet dusk
];
const LOBBY_WATER = { c: TEAL, ray: [.62, 1, .93], sun: 0 };
const BLOOD = [rgb('#a30d18'), rgb('#5c050e'), rgb('#1a0105')]; // time running out: darker than a foul
const OCEAN = [rgb('#1f6f8e'), rgb('#0a3350'), rgb('#010a15')]; // cold open sea, for a foul
const RED_AT = 15; // seconds left when the water turns
const AIR = rgb('#02161b');

const paths = new Map();
const P = d => paths.get(d) ?? (paths.set(d, new Path2D(d)), paths.get(d));

// Bowl artwork lives in a 280 x 226 box.
const BOWL = 'M58 10C-20 52 -26 150 48 202q14 10 34 10h116q20 0 34-10C306 150 300 52 222 10';
const BOWL_IN = BOWL + 'Z';
const BOWL_W = 280, BOWL_H = 226, BOWL_SURFACE = 58, BOWL_FLOOR = 207;

// One glassy bubble: clear in the middle, bright at the rim, a glint up top.
const BUBBLE = document.createElement('canvas');
BUBBLE.width = BUBBLE.height = 64;
{
  const c = BUBBLE.getContext('2d'), g = c.createRadialGradient(32, 32, 12, 32, 32, 29);
  g.addColorStop(0, 'rgba(215,255,250,.05)'); g.addColorStop(.75, 'rgba(215,255,250,.22)'); g.addColorStop(.95, 'rgba(235,255,253,.95)'); g.addColorStop(1, 'rgba(235,255,253,0)');
  c.fillStyle = g; c.beginPath(); c.arc(32, 32, 29, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.ellipse(22, 20, 6, 3.6, -.7, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(42, 45, 7, 3, -.7, 0, TAU); c.fill();
}

// Pebbles on the bowl's floor, the same every time.
const PEBBLES = Array.from({ length: 150 }, (_, i) => {
  const a = Math.abs(Math.sin(i * 91.7) * 4375.5) % 1, b = Math.abs(Math.sin(i * 47.3) * 9187.1) % 1, c = Math.abs(Math.sin(i * 13.9) * 2713.9) % 1;
  const row = Math.floor(i / 38);
  return { x: 38 + (i % 38) * 5.5 + a * 4, y: 201 + row * 3.4 - 5 * (1 - ((i % 38) / 19 - 1) ** 2) + b * 2, r: 3 + c * 2.6, f: ['#6f8f8c', '#4f7478', '#93a79c', '#b7b39d', '#3c5f66'][Math.floor(a * 5)], t: b * 3 };
});

/* ---------- fish ---------- */
const gradients = new WeakMap();
function paint(ctx, layer, body) {
  if (!Array.isArray(layer.f)) return layer.f;
  let per = gradients.get(ctx);
  if (!per) gradients.set(ctx, per = new Map());
  if (!per.has(layer)) {
    const ys = (layer.d ?? body).match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2);
    const g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    g.addColorStop(0, layer.f[0]);
    g.addColorStop(1, layer.f[1]);
    per.set(layer, g);
  }
  return per.get(layer);
}

// Light on a fish's flank: scales, a wet highlight along the back, a dark belly.
const SCALES = new Path2D();
for (let y = -44, row = 0; y < 46; y += 4.5, row++) for (let x = -36 + (row % 2) * 3.5; x < 34; x += 7) { SCALES.moveTo(x + 3, y - 3); SCALES.quadraticCurveTo(x - 2.5, y, x + 3, y + 3); }
const shadeFills = new WeakMap();
function shade(ctx, body) {
  let g = shadeFills.get(ctx);
  if (!g) {
    const tone = ctx.createLinearGradient(0, -34, 0, 34);
    [[0, 'rgba(0,20,30,.30)'], [.2, 'rgba(255,255,255,.12)'], [.42, 'rgba(255,255,255,0)'], [.62, 'rgba(0,25,35,.10)'], [1, 'rgba(0,18,28,.55)']].forEach(c => tone.addColorStop(...c));
    const wet = ctx.createRadialGradient(14, -30, 0, 14, -30, 26);
    wet.addColorStop(0, 'rgba(255,255,255,.55)'); wet.addColorStop(1, 'rgba(255,255,255,0)');
    shadeFills.set(ctx, g = { tone, wet });
  }
  ctx.save(); ctx.clip(body);
  ctx.strokeStyle = 'rgba(0,25,35,.17)'; ctx.lineWidth = .8; ctx.stroke(SCALES);
  ctx.fillStyle = g.tone; ctx.fillRect(-80, -70, 160, 140);
  ctx.save(); ctx.scale(1, .42); ctx.fillStyle = g.wet; ctx.fillRect(-80, -160, 160, 320); ctx.restore();
  ctx.strokeStyle = 'rgba(0,20,30,.35)'; ctx.lineWidth = 2.4; ctx.stroke(body);
  ctx.restore();
}

function drawFish(ctx, key, x, y, len, facing, tilt, beat, alpha = 1) {
  const f = FISH[key] ?? FISH.goldfish, k = len / 130;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt * Math.sign(facing));
  ctx.scale(k * (Math.abs(facing) < .2 ? .2 * (Math.sign(facing) || 1) : facing), k);
  for (const l of f.layers) {
    ctx.save();
    if (l.c) ctx.clip(P(f.body));
    if (l.t) { // a tail beat seen from the side: it foreshortens
      ctx.translate(-22, 0);
      ctx.transform(.84 + .16 * Math.cos(beat), .07 * Math.sin(beat), 0, 1, 0, 0);
      ctx.translate(22, 0);
    }
    ctx.globalAlpha = alpha * (l.o ?? 1);
    const path = P(l.body ? f.body : l.d);
    if (l.f) { ctx.fillStyle = paint(ctx, l, f.body); ctx.fill(path); }
    if (l.s) { ctx.strokeStyle = l.s; ctx.lineWidth = l.w; ctx.lineCap = 'round'; ctx.stroke(path); }
    ctx.restore();
  }
  ctx.globalAlpha = alpha;
  shade(ctx, P(f.body));
  const [ex, ey, er] = f.eye;
  const dot = (cx, cy, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); };
  if (f.iris) dot(ex, ey, er + 1.6, f.iris);
  dot(ex, ey, er, '#0b1a1f');
  dot(ex + 1, ey - 1, .9, '#fff');
  ctx.restore();
}

// Every kind of fish drawn once, then bent as it swims.
const sprites = new Map(), SPRITE = 3; // pixels per unit, over a 170 x 160 box with the nose at x = 65
function sprite(key) {
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = 170 * SPRITE; c.height = 160 * SPRITE;
    drawFish(c.getContext('2d'), key, 105 * SPRITE, 80 * SPRITE, 130 * SPRITE, 1, 0, 0);
    sprites.set(key, c);
  }
  return c;
}
// Seen from the side, a swimming body bends toward and away from you. So a wave
// runs from head to tail, and each slice narrows as it turns and grows or
// shrinks a touch as it comes nearer or goes further.
function swim(ctx, img, x, y, k, facing, tilt, beat, power, alpha, box = { w: 170, h: 160, nose: 65 }) {
  const N = 26, w = box.w / N, px = img.width / N;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y); ctx.rotate(tilt * Math.sign(facing));
  ctx.scale(k * (Math.abs(facing) < .16 ? .16 * (Math.sign(facing) || 1) : facing), k);
  let at = box.nose, near = 0;
  for (let i = N - 1; i >= 0; i--) { // from the nose back
    const u = 1 - (i + .5) / N, bend = power * (.10 + 1.05 * u * u) * Math.sin(beat - u * 4.6);
    const wide = w * Math.cos(bend), tall = 1 + near * .0042;
    at -= wide; near += w * Math.sin(bend);
    ctx.drawImage(img, i * px, 0, px, img.height, at - .25, -box.h / 2 * tall, wide + .5, box.h * tall);
  }
  ctx.restore();
}

// The shark that sometimes passes far off: a soft shape, never close.
const FAR = document.createElement('canvas');
FAR.width = 760; FAR.height = 330;
const SHADOW = document.createElement('canvas');
SHADOW.width = 720; SHADOW.height = 280;
{
  const c = SHADOW.getContext('2d');
  c.scale(2, 2); c.shadowColor = '#000a10'; c.shadowBlur = 9; c.shadowOffsetX = 2000; c.translate(-1000, 0);
  c.fill(new Path2D('M340 74C322 62 288 53 250 52L226 20C218 22 208 38 204 52C160 53 112 60 74 70L30 22C32 44 38 62 46 74C40 84 34 100 32 118L76 82C112 90 146 95 176 95L160 126C178 122 200 108 210 95C262 93 316 88 340 74Z'));
}

/* ---------- the shark: rising straight up. Units: its mouth is about 116 wide ---------- */
const maw = document.createElement('canvas'), MAW = 3;
maw.width = 400 * MAW; maw.height = 500 * MAW;
const mctx = maw.getContext('2d');

// (x, y) is the middle of its mouth. gape: 0 shut .. 1 wide open. far: how much
// dark water is still between it and you.
function drawHunter(ctx, x, y, k, gape, far, alpha, lean) {
  const c = mctx, HALF = 58;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, maw.width, maw.height);
  c.setTransform(MAW, 0, 0, MAW, 200 * MAW, 120 * MAW);
  c.lineJoin = c.lineCap = 'round';
  const bow = v => Math.max(0, 1 - (v / HALF) ** 2);
  const upper = v => 8 - (17 + 21 * gape) * bow(v) ** .72, lower = v => 8 - (12 - 66 * gape) * bow(v) ** .7;
  const jaw = 34 + 50 * gape;

  // Fins first, swept back into the dark.
  c.fillStyle = '#22313a';
  c.fill(new Path2D('M78 118C126 138 168 190 192 262C160 238 118 222 84 214ZM-78 118C-126 138 -168 190 -192 262C-160 238 -118 222 -84 214Z'));
  const body = new Path2D('M0 -108C15 -106 32 -84 46 -52C62 -16 78 30 87 92C97 168 88 262 58 372L-58 372C-88 262 -97 168 -87 92C-78 30 -62 -16 -46 -52C-32 -84 -15 -106 0 -108Z');
  const hide = c.createLinearGradient(-95, 0, 95, 0);
  [[0, '#1b2830'], [.18, '#42545e'], [.36, '#7b8b92'], [.5, '#93a1a5'], [.64, '#77878e'], [.82, '#3c4e58'], [1, '#16222a']].forEach(q => hide.addColorStop(...q));
  c.fillStyle = hide; c.fill(body);
  c.save(); c.clip(body);
  // White underneath: chin, throat and belly, with a ragged edge up the sides.
  const pale = c.createLinearGradient(-74, 0, 74, 0);
  [[0, 'rgba(226,230,224,0)'], [.2, 'rgba(226,230,224,.9)'], [.5, '#f0f1ea'], [.8, 'rgba(226,230,224,.9)'], [1, 'rgba(226,230,224,0)']].forEach(q => pale.addColorStop(...q));
  c.fillStyle = pale;
  c.fill(new Path2D('M-64 12C-74 34 -68 52 -76 74C-70 96 -80 122 -72 150C-78 200 -66 280 -44 372L44 372C66 280 78 200 72 150C80 122 70 96 76 74C68 52 74 34 64 12Z'));
  const under = c.createRadialGradient(0, -20, 4, 0, -26, 52); // the underside of the snout
  under.addColorStop(0, 'rgba(236,236,228,.85)'); under.addColorStop(1, 'rgba(236,236,228,0)');
  c.fillStyle = under; c.fillRect(-60, -80, 120, 80);
  // Round it off: shadow down both flanks and under the jaw.
  const round = c.createLinearGradient(-95, 0, 95, 0);
  [[0, 'rgba(3,12,18,.85)'], [.24, 'rgba(3,12,18,.12)'], [.5, 'rgba(3,12,18,0)'], [.76, 'rgba(3,12,18,.12)'], [1, 'rgba(3,12,18,.85)']].forEach(q => round.addColorStop(...q));
  c.fillStyle = round; c.fillRect(-110, -110, 220, 490);
  c.strokeStyle = 'rgba(20,34,42,.55)'; c.lineWidth = 2.6; // gills
  for (const m of [1, -1]) for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(m * (80 - i * 2), 112 + i * 13); c.quadraticCurveTo(m * (62 - i * 2), 122 + i * 13, m * (57 - i * 2), 142 + i * 13); c.stroke(); }
  c.strokeStyle = 'rgba(230,238,238,.30)'; c.lineWidth = 1; // old scars
  c.stroke(new Path2D('M-40 -46L-29 -62M-36 -42L-27 -56M30 -76L38 -58M52 60L60 84M57 58L64 78'));
  c.fillStyle = 'rgba(18,28,34,.35)'; for (let i = 0; i < 46; i++) { const a = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1, b = Math.abs(Math.sin(i * 78.233) * 12543.1) % 1; c.beginPath(); c.arc((a - .5) * 66 * (.4 + b), -92 + b * 62, .7, 0, TAU); c.fill(); }
  c.restore();
  c.fillStyle = '#11191e'; // nostrils and eyes
  c.fill(new Path2D('M-22 -58q5 -7 11 -2q-5 1 -11 2M22 -58q-5 -7 -11 -2q5 1 11 2'));
  for (const m of [1, -1]) {
    c.fillStyle = 'rgba(8,14,18,.45)'; c.beginPath(); c.ellipse(m * 52, -27, 7.5, 9, m * -.35, 0, TAU); c.fill();
    c.fillStyle = '#020405'; c.beginPath(); c.ellipse(m * 51.500, -27, 4.6, 5.6, m * -.35, 0, TAU); c.fill();
    c.fillStyle = 'rgba(220,235,235,.8)'; c.beginPath(); c.arc(m * 50, -29.500, 1.1, 0, TAU); c.fill();
  }

  // The mouth.
  const chin = c.createRadialGradient(0, 8 + jaw * .5, jaw * .3, 0, 8 + jaw * .45, jaw * .95);
  chin.addColorStop(0, 'rgba(236,238,230,1)'); chin.addColorStop(.62, 'rgba(214,219,212,.9)'); chin.addColorStop(1, 'rgba(120,134,138,0)');
  c.save(); c.clip(body); c.globalAlpha = clamp(gape * 1.6 - .1); c.fillStyle = chin; c.fillRect(-90, 8, 180, jaw * 1.6); c.restore();
  const mouth = new Path2D(), N = 36;
  for (let i = 0; i <= N; i++) { const v = -HALF + i / N * HALF * 2; mouth.lineTo(v, upper(v)); }
  for (let i = N; i >= 0; i--) { const v = -HALF + i / N * HALF * 2; mouth.lineTo(v, lower(v)); }
  mouth.closePath();
  c.strokeStyle = 'rgba(20,28,32,.55)'; c.lineWidth = 9; c.stroke(mouth);
  c.strokeStyle = '#a04d50'; c.lineWidth = 6.5; c.stroke(mouth); // gums
  c.strokeStyle = '#c97a78'; c.lineWidth = 2; c.stroke(mouth);
  const mid = (upper(0) + lower(0)) / 2, throat = c.createRadialGradient(0, mid + 6, 3, 0, mid, 54);
  throat.addColorStop(0, '#000'); throat.addColorStop(.45, '#120405'); throat.addColorStop(1, '#6b2529');
  c.fillStyle = throat; c.fill(mouth);
  c.save(); c.clip(mouth);
  c.fillStyle = 'rgba(178,92,92,.55)'; c.beginPath(); c.ellipse(0, lower(0) + 3, 30, 13 * gape + 1, 0, Math.PI, TAU); c.fill(); // tongue
  c.restore();
  const reach = .4 + .6 * gape;
  const row = (edge, dir, count, size, light, dark) => {
    for (let i = 0; i < count; i++) {
      const v = ((i + .5) / count * 2 - 1) * (HALF - 4), b = bow(v), w = HALF * 2 / count * .54, wild = Math.sin(i * 9.7 + dir * 3);
      const len = size * (.42 + .58 * b) * (1 + wild * .13) * reach, y0 = edge(v) - dir * 2, tip = v * .93 + wild * .8;
      const g = c.createLinearGradient(0, y0, 0, y0 + dir * len);
      g.addColorStop(0, dark); g.addColorStop(.3, light); g.addColorStop(1, '#fff');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(v - w, edge(v - w) - dir * 2);
      c.quadraticCurveTo(v - w * .5, y0 + dir * len * .5, tip, y0 + dir * len);
      c.quadraticCurveTo(v + w * .5, y0 + dir * len * .5, v + w, edge(v + w) - dir * 2); c.fill();
      c.strokeStyle = 'rgba(90,70,60,.35)'; c.lineWidth = .5; c.stroke();
    }
  };
  row(upper, 1, 14, 10, '#a8a297', '#6d4444'); row(lower, -1, 13, 9, '#a8a297', '#6d4444');
  row(upper, 1, 13, 18, '#f2efe4', '#c2a39b'); row(lower, -1, 12, 15.500, '#ebe7da', '#b8978f');

  c.globalCompositeOperation = 'source-atop';
  const sky = c.createLinearGradient(0, -108, 0, 30); // daylight catches the snout
  sky.addColorStop(0, 'rgba(170,220,235,.50)'); sky.addColorStop(1, 'rgba(170,220,235,0)');
  c.fillStyle = sky; c.fillRect(-200, -120, 400, 160);
  c.fillStyle = `rgba(5,34,54,${far})`; c.fillRect(-200, -120, 400, 500);
  c.globalCompositeOperation = 'destination-in'; // its body never quite leaves the deep
  const deep = c.createLinearGradient(0, 60, 0, 350);
  deep.addColorStop(0, '#000'); deep.addColorStop(.45, 'rgba(0,0,0,.62)'); deep.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = deep; c.fillRect(-200, -120, 400, 500);
  ctx.save();
  ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(lean); ctx.scale(k / MAW, k / MAW);
  ctx.drawImage(maw, -200 * MAW, -120 * MAW);
  ctx.restore();
}

/* ---------- the scene ---------- */
export class Tank {
  // time() returns { left: 0..1 of the turn, seconds } while a turn is on.
  constructor(canvas, sea, time) {
    this.sea = makeSea(sea);
    if (this.sea) sea.hidden = false;
    Object.assign(this, {
      canvas, time, ctx: canvas.getContext('2d'), t: 0, flow: 1, still: matchMedia('(prefers-reduced-motion: reduce)').matches,
      fish: new Map(), bowls: new Map(), papers: [], flyers: [], bits: [], rings: [],
      level: 1, danger: 0, red: 0, win: 0, winTeam: 0, dim: 0, menace: 0, hunt: 0, blood: 0, dodge: 0, wet: 0, vortex: 0, drainLeft: 0, spotLeft: 0, spotA: 0, streak: 0, streakLeft: 0, swirl: 0, schools: [], black: 0, chop: 0, kick: 0, glow: 0,
      water: structuredClone(LOBBY_WATER), pile: 'main', holdPile: 0, teeth: [], jellies: [], jelly: 0, reef: 0, passer: null, nextPass: 25, bowlTint: [[255, 255, 255], [255, 255, 255]], open: null, shark: null, s: null, shake: 0,
    });
    for (let i = 0; i < 26; i++) this.bits.push(this.drifter(true));
    const loop = now => {
      const dt = clamp((now - (this.last ?? now)) / 1000, 0, .5);
      this.last = now;
      this.sea?.pace(Math.min(dt, .1));
      try { for (let left = dt; left > 0; left -= .034) this.step(Math.min(left, .034)); this.draw(); } // small steps, so a slow computer still keeps time
      catch (e) { console.error(e); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  get U() { return document.documentElement.classList.contains('tv') ? Math.min(innerWidth / 1200, innerHeight / 675) : 1; } // TV mode's size
  get W() { return innerWidth; }
  get H() { return innerHeight; }
  drifter(anywhere) { return { kind: 'drift', x: rnd(0, this.W), y: anywhere ? rnd(0, this.H) : this.H + 10, r: rnd(1, 4), v: rnd(12, 34), p: rnd(0, TAU) }; }

  /* ----- what the game tells it ----- */
  update(s) {
    const first = !this.s, playing = s.phase === 'ready' || s.phase === 'turn';
    this.s = s;
    this.bowlTint = s.teams.map(t => rgb(t.color));
    if (s.phase === 'lobby') this.teeth = [];
    const ids = new Set(s.players.map(p => p.id));
    for (const id of this.fish.keys()) if (!ids.has(id)) this.fish.delete(id);
    s.players.forEach(p => {
      const giver = p.id === s.giverId && playing;
      const home = s.phase === 'over' || giver && s.phase === 'turn' ? 'open' : s.phase === 'teams' || playing ? String(p.team) : 'main';
      let f = this.fish.get(p.id);
      const fresh = !f;
      if (fresh) this.fish.set(p.id, f = { u: rnd(-.6, .6), v: rnd(-.5, .5), du: 0, dv: 0, tu: 0, tv: 0, wait: 0, face: 1, tilt: 0, beat: rnd(0, TAU), off: rnd(0, TAU), power: .4, size: 0, home });
      Object.assign(f, { key: p.fish, name: p.name, team: p.team, on: p.on, giver, loser: s.phase === 'over' && this.winTeam !== null && p.team !== this.winTeam });
      if (f.eaten && !s.turn) { f.eaten = false; f.size = 0; this.leap(f, home, { x: rnd(.3, .7) * this.W, y: -80 }); }
      else if (fresh && !first) this.leap(f, home, { x: rnd(.4, .9) * this.W, y: -80 });
      else if (f.home !== home) this.leap(f, home, this.place(f));
    });
    const lists = { lobby: s.players.filter(p => p.ready).length, ready: s.listsLeft, turn: s.listsLeft }[s.phase] ?? 0;
    const pile = playing ? String(s.team) : 'main';
    if (first || !this.papers.length || !playing) this.pile = pile;
    while (this.papers.length > lists) this.papers.pop();
    const add = lists - this.papers.length;
    for (let i = 0; i < add; i++) this.papers.push({ slot: this.papers.length, t: first ? 9 : -.35 - i * .16 - (this.flyers.length ? .8 : 0), spin: rnd(-1, 1), lean: rnd(-.5, .5), side: rnd(-1, 1), wet: first });
  }

  // The unfinished lists wait in the bowl of whichever team is up.
  // The describer's fish swims up close, in a beam of light.
  spotlight(sec) { if (!this.still) this.spotLeft = sec; }
  // The round's water goes down a whirlpool before the next wave.
  drain(sec) { if (!this.still) this.drainLeft = sec; }
  movePile(to) {
    const from = this.bowls.get(this.pile), had = this.pile;
    this.pile = to;
    if (!from || had === 'main' || this.still) return;
    this.papers.forEach((p, i) => { if (p.t > .7) p.hop = { ...this.at(from, ...this.restAt(i)), t: -i * .07 }; });
  }
  restAt(i) { const row = Math.floor(i / 6); return [74 + (i % 6) * 26 + (row % 2 ? 12 : 0), BOWL_FLOOR - 9 - row * 11]; }

  leap(f, home, from) {
    if (this.still || !from) { f.home = home; return; }
    f.home = home;
    f.leap = { from, t: -rnd(0, .35) };
  }

  guessed(streak = 0) { // ripple and bubbles, more for each quick guess in a row
    const b = this.bowls.get(this.pile);
    if (!b) return;
    this.streak = streak + 1; this.streakLeft = 7; this.scatter(b);
    streak = Math.min(streak, 9);
    b.slosh = 1; this.kick = Math.min(1, .3 + streak * .1);
    const c = this.at(b, 140, 120), big = 1 + streak * .13;
    for (let i = 0; i < 12 + streak * 5; i++) this.bubble(c.x + rnd(-.3, .3) * b.w, c.y + rnd(-.1, .3) * b.h, rnd(50, 130) * big, big);
    for (const f of this.fish.values()) if (f.home === this.pile) { f.wait = 0; f.du += rnd(-1, 1) * big; f.dv += rnd(-.6, .6); }
  }

  // Sends one paper from the bowl to a point on the page, then calls done.
  finish(target, done) {
    const b = this.bowls.get(this.pile);
    const from = b ? this.at(b, 140, 150) : { x: this.W / 2, y: this.H * .7 };
    this.papers.pop();
    if (!this.still) this.flyers.push({ from, to: target, t: 0, spin: rnd(-1, 1) });
    setTimeout(done, this.still ? 0 : 1250);
  }

  foul() { this.shark = { mode: 'stalk', gape: .12, near: 0, t: 0, y: this.H * 1.5, size: .9, a: 0, lean: 0 }; this.dodge = 0; }
  votes(share) { if (this.shark) this.shark.near = clamp(share); }
  // The vote failed. It strikes anyway, and gets nothing but water.
  letGo() { if (this.shark?.mode === 'stalk') Object.assign(this.shark, this.still ? { mode: 'leave', t: 0 } : { mode: 'miss', t: 0, shut: false, vy: 0 }); }
  // Out of time with one word left: the list nearly makes it out of the bowl.
  closeCall() {
    if (this.still || !this.papers.length || !this.bowls.get(this.pile)) return;
    this.holdPile = 3.1;
    this.papers.at(-1).almost = 0;
  }
  // An emoji from someone's phone, floating up in a bubble from their fish.
  react(id, e) {
    const f = this.fish.get(id), H = this.H;
    if (this.bits.filter(b => b.kind === 'emoji').length > 40) return;
    this.bits.push({ kind: 'emoji', e, x: (f?.x ?? this.W / 2) + rnd(-20, 20), y: f?.y ?? H * .9, r: 27 * this.U, v: H * rnd(.15, .2), p: rnd(0, TAU), life: 4.2, age: 0 });
  }
  strike() { if (this.shark) Object.assign(this.shark, { mode: 'strike', t: 0 }); }
  winner(team) { this.winTeam = team; }

  bubble(x, y, v = rnd(50, 130), big = 1) { this.bits.push({ kind: 'bubble', x, y, r: rnd(1.5, 6.5) * big, v, p: rnd(0, TAU), life: rnd(.8, 2) }); }
  splash(x, y, n = 14) {
    for (let i = 0; i < n; i++) this.bits.push({ kind: 'drop', x, y, r: rnd(1.5, 4), vx: rnd(-110, 110), vy: rnd(-240, -80), life: .9 });
    for (let i = 0; i < n / 2; i++) this.bubble(x + rnd(-20, 20), y + rnd(8, 40), rnd(20, 70));
  }

  /* ----- geometry ----- */
  at(b, x, y) { const k = b.w / BOWL_W; return { x: b.x + x * k, y: b.y + y * k }; }
  get line() { return (1 - this.level) * (this.H + 40) - 20 - (this.level > 1 ? (this.level - 1) * 700 : 0); }
  get amp() { return 9 + this.hunt * 9 + this.chop * 24 + this.kick * 10; }
  surface(x) { return this.line - swell(x, this.t) * this.amp + this.vortex * this.H * .95 / (1 + ((x - this.W / 2) / (this.W * .045)) ** 2); } // height of the big water at x
  region(home, f) {
    if (home === 'open' && this.s?.phase === 'over') return { cx: this.W * (f?.team === 1 ? .925 : .075), cy: this.H * .52, rx: this.W * .035, ry: this.H * .4, a: 1 };
    if (home === 'open') return this.open;
    const b = this.bowls.get(home);
    if (!b) return null;
    const c = this.at(b, 140, 124), k = b.w / BOWL_W;
    return { cx: c.x, cy: c.y, rx: 98 * k, ry: 47 * k, a: b.a };
  }
  nook() { // the gap the page leaves for the clue giver's fish
    const b = document.querySelector('[data-nook]')?.getBoundingClientRect();
    return b?.height ? { cx: b.x + b.width / 2, cy: b.y + b.height * .4, rx: b.width * .3, ry: b.height * .08 } : null;
  }
  place(f) {
    const r = this.region(f.home, f);
    return r && { x: r.cx + f.u * r.rx, y: r.cy + f.v * r.ry };
  }

  /* ----- motion ----- */
  step(dt) {
    const { s, W, H } = this, turn = s?.turn, vote = !!turn?.vote || this.shark?.mode === 'strike';
    this.swirl = ease(this.swirl, this.streakLeft > 0 && this.streak > 4 ? clamp((this.streak - 2) / 6, .5, 1) : 0, 2, dt);
    this.streakLeft = turn && !turn.vote ? this.streakLeft - (turn.paused ? 0 : dt) : 0;
    this.drainLeft = Math.max(0, this.drainLeft - dt);
    if (this.spotLeft > 0 && (this.spotLeft -= dt) <= 0 && turn) this.update(s);
    this.spotA = ease(this.spotA, this.spotLeft > .12 ? 1 : 0, 6, dt);
    this.hunt = ease(this.hunt, vote ? 1 : 0, vote ? 3.2 : 2.2, dt);
    this.vortex = ease(this.vortex, this.drainLeft > 1.5 ? 1 : 0, this.drainLeft > 1.5 ? 2.2 : 5, dt);
    this.wet = ease(this.wet, turn && !vote ? 1 : 0, 1, dt);
    const k = this.shark, bleed = vote ? k?.mode === 'strike' ? (k.t > .3 ? 2.2 : 1) : .10 + (k?.near ?? 0) * .42 : 0;
    this.blood = ease(this.blood, bleed, k?.mode === 'strike' ? 3 : 1.1, dt);
    const clock = turn ? this.time() : null;
    this.flow = ease(this.flow, vote || turn?.paused ? .12 : this.still ? .3 : 1, 3, dt);
    this.t += dt * this.flow;
    const target = this.drainLeft > 0 ? (this.drainLeft > 3.6 ? 1 : -.03) : vote ? (H * .82) / (H + 40) : !turn ? 1.06 : lerp(.07, .97, clock.left);
    this.level = ease(this.level, target, this.drainLeft > 0 ? 1.7 : vote ? 2.6 : 5, dt);
    const running = turn && !vote && !turn.lead && clock.seconds < RED_AT;
    const hot = running ? .55 + .45 * (1 - clock.seconds / RED_AT) : 0; // redder and rougher to the end
    this.chop = ease(this.chop, hot && !turn.paused && !this.still ? hot : 0, 1.2, dt);
    this.win = ease(this.win, s?.phase === 'over' && this.winTeam !== null ? 1 : 0, 1.1, dt);
    this.dim = ease(this.dim, 0, 2.5, dt);
    this.red = ease(this.red, hot ? 1 : 0, vote ? 5 : 1.4, dt);
    this.menace = ease(this.menace, hot, 1.4, dt);
    this.kick = ease(this.kick, 0, 1.3, dt);
    const water = s && s.phase !== 'lobby' && s.phase !== 'teams' && s.phase !== 'over' ? ROUND_WATER[s.round] : LOBBY_WATER, now = this.water;
    now.c = now.c.map((c, i) => c.map((v, j) => ease(v, water.c[i][j], 1.2, dt)));
    now.ray = now.ray.map((v, i) => ease(v, water.ray[i], 1.2, dt)); now.sun = ease(now.sun, water.sun, 1.2, dt);
    this.reef = ease(this.reef, water === ROUND_WATER[0] ? 1 : 0, 1, dt);
    this.jelly = ease(this.jelly, water === ROUND_WATER[2] ? 1 : 0, 1, dt);
    if (this.jelly > .01 && !this.jellies.length) for (let i = 0; i < 6; i++) this.jellies.push({ x: rnd(0, W), y: rnd(H * .2, H * .9), r: rnd(.022, .05) * H, p: rnd(0, TAU), v: rnd(5, 12), h: Math.random() < .5 ? [120, 190, 255] : [225, 140, 255] });
    for (const j of this.jellies) { // each pulse pushes it up, then it sinks a little
      j.p += dt * 1.5; j.y += (-Math.max(0, Math.sin(j.p)) * 30 + 8) * dt; j.x += Math.sin(j.p * .13) * j.v * dt;
      if (j.y < -j.r * 5) { j.y = H + j.r * 2; j.x = rnd(0, W); }
    }
    if (s && !vote && !this.still) { // now and then a shark goes by, a long way off
      this.nextPass -= dt * (hot ? 4 : 1);
      if (!this.passer && this.nextPass < 0 && s.phase !== 'lobby') { const d = Math.random() < .5 ? 1 : -1; this.passer = { d, x: d > 0 ? -W * .3 : W * 1.3, y: rnd(.5, .8) * H, beat: 0, k: rnd(.8, 1.15) }; }
    }
    if (this.passer) {
      const q = this.passer; q.x += q.d * W * .055 * dt; q.beat += dt * 2.3;
      if (q.x < -W * .35 || q.x > W * 1.35) { this.passer = null; this.nextPass = rnd(35, 70); }
    }
    for (const q of this.teeth) if (q.t < 1) q.t = Math.min(1, q.t + dt / 2.8);
    this.holdPile = Math.max(0, this.holdPile - dt);
    if (s && (s.phase === 'ready' || s.phase === 'turn') && !this.holdPile && this.pile !== String(s.team)) this.movePile(String(s.team));
    this.glow = ease(this.glow, turn && !vote && s.listsLeft === 1 ? 1 : 0, 2, dt);
    this.black = Math.max(0, this.black - dt * 1.1);
    this.shake = Math.max(0, this.shake - dt * 2.5);

    // Bowls sit wherever the page left a space for them.
    const seen = new Set();
    for (const el of document.querySelectorAll('[data-bowl]')) {
      const r = el.getBoundingClientRect(), key = el.dataset.bowl;
      if (r.height < 40) continue;
      seen.add(key);
      const k = Math.min(r.width / (BOWL_W + 16), r.height / (BOWL_H + 14)), w = BOWL_W * k, h = BOWL_H * k;
      const to = { x: r.x + (r.width - w) / 2, y: r.y + (r.height - h) / 2, w, h };
      const b = this.bowls.get(key);
      if (!b || b.a < .05) this.bowls.set(key, { ...to, a: b?.a ?? 0, slosh: b?.slosh ?? 0 });
      else for (const i of ['x', 'y', 'w', 'h']) b[i] = ease(b[i], to[i], 7, dt);
    }
    for (const [key, b] of this.bowls) {
      b.a = ease(b.a, seen.has(key) ? 1 : 0, seen.has(key) ? 4 : 7, dt);
      b.slosh = Math.max(0, b.slosh - dt * .8);
      if (!seen.has(key) && b.a < .02) this.bowls.delete(key);
    }

    // Open water: where the clue giver's fish swims, always under the surface.
    const want = vote ? { cx: W * .72 + this.dodge * W * .15, cy: this.line + H * .13, rx: W * .012, ry: H * .012 }
      : this.spotLeft > 0 ? { cx: W * .5, cy: H * .32, rx: W * .012, ry: H * .01 }
      : this.nook() ?? { cx: W * .5, cy: H * .74, rx: W * .4, ry: H * .1 };
    this.open ??= { ...want, a: 1 };
    for (const i in want) this.open[i] = ease(this.open[i], want[i], this.dodge ? 11 : 3, dt);

    const crowd = {};
    for (const f of this.fish.values()) crowd[f.home] = (crowd[f.home] ?? 0) + 1;
    for (const f of this.fish.values()) {
      const r = this.region(f.home, f);
      const bowl = f.home === 'open' ? null : this.bowls.get(f.home);
      const size = bowl ? bowl.w * clamp(.46 / Math.sqrt(Math.max(3, crowd[f.home]) / 2), .12, .34) * (f.giver ? 1.15 : 1) : f.giver ? this.spotLeft > 0 ? clamp(W * .30, 240, 420 * this.U) : vote ? clamp(W * .085, 70, 120 * this.U) : clamp(W * .085, 80, 120 * this.U) : clamp(W * .075, 60, 110 * this.U);
      f.size = f.size ? ease(f.size, size, 4, dt) : size;
      const hurry = vote && f.giver ? 2.4 : 1;
      // Real fish swim in bursts: a few strong beats, then a glide.
      const push = clamp(Math.hypot(f.du, f.dv) * 1.5), burst = .5 + .5 * Math.sin(this.t * .9 + f.off);
      f.power = ease(f.power, f.leap ? 1 : hurry > 1 ? .95 : .32 + push * .5 * (.4 + burst * .8), 3, dt);
      f.beat += dt * (3 + push * 8 * (.4 + burst * .8)) * hurry * (this.still ? .4 : 1);
      if (f.leap && r) {
        const l = f.leap;
        l.t += dt / 1.05;
        if (l.t >= 1) {
          f.leap = null; f.u = 0; f.v = -.3; f.du = rnd(-.6, .6); f.dv = rnd(0, .4); f.wait = 0;
          if (bowl) { bowl.slosh = 1; const p = this.at(bowl, 140, BOWL_SURFACE); this.splash(p.x, p.y); this.heard?.(); }
        } else {
          const k = clamp(l.t), to = { x: r.cx, y: r.cy - r.ry * .3 }, arc = Math.max(90, Math.abs(to.x - l.from.x) * .35);
          f.x = lerp(l.from.x, to.x, k);
          f.y = lerp(l.from.y, to.y, k * k) - Math.sin(k * Math.PI) * arc * (l.from.y < 0 ? .2 : 1);
          const vx = to.x - l.from.x, vy = (to.y - l.from.y) * 2 * k - Math.cos(k * Math.PI) * Math.PI * arc;
          f.face = vx < 0 ? -1 : 1;
          f.tilt = clamp(Math.atan2(vy, Math.abs(vx) + 60), -1.1, 1.1);
          continue;
        }
      }
      if (!r) continue;
      f.wait -= dt;
      if (f.wait < 0) {
        const a = rnd(0, TAU), d = Math.sqrt(Math.random()) * .92;
        f.tu = Math.cos(a) * d; f.tv = Math.sin(a) * d; f.wait = rnd(2.5, 5);
      }
      const pace = (f.home === 'open' ? .8 : 1.5) * (this.still ? .3 : 1);
      for (const o of this.fish.values()) { // keep a little room between neighbours
        if (o === f || o.home !== f.home || o.leap || f.home === 'open' && s?.phase === 'over' && o.team !== f.team) continue;
        const gx = f.u - o.u, gy = (f.v - o.v) * .8, d = Math.hypot(gx, gy) + .01, near = 1 - d;
        if (near > 0) { f.du += gx / d * near * 2.2 * dt; f.dv += gy / d * near * 2.6 * dt; }
      }
      if (this.swirl > .05 && f.home === this.pile) { f.du += -f.v * 9 * this.swirl * dt; f.dv += f.u * 9 * this.swirl * dt; }
      f.du += ((f.tu - f.u) * pace - f.du * 1.6) * dt; f.dv += ((f.tv - f.v) * pace - f.dv * 1.6) * dt;
      f.u += f.du * dt * 1.6; f.v += f.dv * dt * 1.6;
      const out = Math.hypot(f.u, f.v);
      if (out > 1) { f.u /= out; f.v /= out; }
      f.x = r.cx + f.u * r.rx; f.y = r.cy + f.v * r.ry + Math.sin(this.t * 1.4 + f.beat * .05) * 2;
      const way = vote && f.giver ? 1 : Math.abs(f.du) > .03 ? Math.sign(f.du) : Math.sign(f.face) || 1;
      f.face = ease(f.face, way, 5, dt);
      f.tilt = ease(f.tilt, clamp(f.dv * r.ry / (Math.abs(f.du * r.rx) + 30), -.45, .45), 3, dt);
    }

    for (const p of this.papers) {
      const was = p.t;
      const b = this.bowls.get(this.pile);
      if (p.almost !== undefined) { p.almost += dt; if (p.almost > 3) delete p.almost; }
      if (p.hop) {
        p.hop.t += dt / .95;
        if (p.hop.t >= 1 && b) { p.hop = null; p.t = .7; p.wet = true; b.slosh = Math.max(b.slosh, .7); const c = this.at(b, 140 + p.side * 40, BOWL_SURFACE); this.splash(c.x, c.y, 7); this.heard?.(); }
        continue;
      }
      p.t += dt * (this.still ? 9 : 1);
      if (!b) { if (p.t > 0 && !p.wet) p.t = 0; } else if (was < .7 && p.t >= .7 && !p.wet) {
        p.wet = true; b.slosh = 1;
        const c = this.at(b, 140 + p.side * 40, BOWL_SURFACE); this.splash(c.x, c.y, 10); this.heard?.();
      }
    }
    for (const f of this.flyers) f.t += dt / 1.25;
    this.flyers = this.flyers.filter(f => f.t < 1);
    for (const r of this.rings) { r.r += dt * 420; r.a -= dt * .55; }
    this.rings = this.rings.filter(r => r.a > 0);

    this.bits = this.bits.flatMap(b => {
      if (b.kind === 'emoji') { b.age += dt; b.life -= dt; b.y -= b.v * dt; b.x += Math.sin(b.age * 2.4 + b.p) * 26 * dt; return b.life > 0 && b.y > -60 ? [b] : []; }
      if (b.kind === 'drop') { b.vy += 620 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; return b.life > 0 ? [b] : []; }
      b.y -= b.v * dt * (b.kind === 'drift' ? this.flow : 1); b.x += Math.sin(this.t * 2 + b.p) * 9 * dt;
      if (b.kind === 'bubble') { b.life -= dt; return b.life > 0 ? [b] : []; }
      return b.y < this.surface(b.x) ? [this.drifter()] : [b];
    });
    if (s?.phase === 'over' && this.winTeam !== null && !this.still && Math.random() < dt * 14) this.bubble(rnd(0, W), H + 10, rnd(120, 260)), this.bits.at(-1).life = 6;
    this.moveSchools(dt, vote || this.drainLeft > 1);
    this.moveShark(dt);
  }

  moveShark(dt) {
    const k = this.shark;
    if (!k) return;
    const { H } = this, prey = [...this.fish.values()].find(f => f.giver), unit = H * .0036;
    const spot = this.open, under = spot.cy + (108 * unit + H * .05); // its nose just below the fish
    k.t += dt;
    k.x = k.mode === 'stalk' || k.x === undefined ? spot.cx : k.x;
    k.lean = Math.sin(k.t * .8) * .045;
    if (k.mode === 'stalk') { // up out of the dark, a length closer with every vote
      if (k.t > 1.25) { k.a = ease(k.a, 1, 1.4, dt); k.y = ease(k.y, lerp(H * 1.10, under + H * .03, k.near ** .85) + Math.sin(k.t * 1.1) * H * .008, 1.15, dt); }
      k.size = ease(k.size, .92 + k.near * .1, 1, dt);
      k.gape = ease(k.gape, .10 + k.near * .52 + Math.sin(k.t * 1.3) * .03, 1.5, dt);
    } else if (k.mode === 'strike') {
      k.a = 1;
      if (k.t < .34) { k.y = ease(k.y, spot.cy + H * .015, 13, dt); k.gape = ease(k.gape, 1.05, 15, dt); k.size = ease(k.size, 1.35, 8, dt); }
      else {
        k.gape = Math.max(0, k.gape - dt * 13);
        k.y -= H * .5 * dt;
        if (prey && !prey.eaten && k.gape < .45) {
          prey.eaten = true; this.shake = 1; this.black = 1.35;
          for (let i = 0; i < 60; i++) this.bubble(k.x + rnd(-190, 190), k.y + rnd(-70, 60), rnd(40, 240));
          for (let i = 0; i < 4; i++) this.splash(k.x + rnd(-120, 120), this.surface(k.x), 16);
        }
      }
      if (prey?.eaten && k.gape < .1) this.shark = null;
    } else if (k.mode === 'miss') {
      if (k.t < .3) { k.a = 1; k.y = ease(k.y, spot.cy + H * .03, 13, dt); k.gape = ease(k.gape, 1.02, 14, dt); k.size = ease(k.size, 1.2, 7, dt); if (k.t > .16) this.dodge = 1; }
      else {
        k.gape = Math.max(.04, k.gape - dt * 13);
        if (!k.shut && k.gape < .35) {
          k.shut = true; this.shake = .55;
          for (let i = 0; i < 34; i++) this.bubble(k.x + rnd(-150, 150), k.y + rnd(-50, 50), rnd(40, 220));
          this.splash(k.x, this.surface(k.x), 26);
          this.teeth.push({ x: k.x + rnd(-.05, .05) * this.W, y: k.y, t: 0, lean: rnd(-1.2, 1.2), spin: rnd(4, 7), size: rnd(.9, 1.2), rest: rnd(.93, .965), drift: rnd(-60, 60) });
        }
        if (k.t > .55) { k.vy += H * 1.1 * dt; k.y += k.vy * dt; k.lean = -(k.t - .55) * .22; } // falls back into the deep
      }
      if (k.y > H * 1.75) this.shark = null;
    } else { k.a = ease(k.a, 0, 2, dt); if (k.t > 3) this.shark = null; }
  }

  /* ----- drawing ----- */
  draw() {
    const { canvas, ctx, W, H } = this;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / (W * H)));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    this.dpr = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.sea?.lost) this.sea = null;
    if (this.sea) ctx.clearRect(0, 0, W, H); else { ctx.fillStyle = css(AIR); ctx.fillRect(0, 0, W, H); }
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 50) * 7 * this.shake, Math.cos(this.shake * 43) * 5 * this.shake);
    this.drawWater();
    for (const r of this.rings) { ctx.strokeStyle = `rgba(200,250,245,${r.a * .5})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * .55, 0, 0, TAU); ctx.stroke(); }
    this.drawBits(b => b.kind === 'drift');
    this.drawBackdrop();
    const all = [...this.fish.values()].filter(f => !f.eaten && f.x !== undefined);
    const swims = f => !f.leap;
    if (this.s?.phase === 'over') for (const f of all) if (f.home === 'open') this.one(f, true);
    for (const [key, b] of this.bowls) this.drawBowl(key, b, all.filter(f => f.home === key && swims(f)));
    if (this.dim > .01) { ctx.fillStyle = `rgba(26,0,4,${this.dim})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
    const k = this.shark; // always behind the fish
    if (k?.x && k.a > .01) drawHunter(ctx, k.x, k.y, H * .0036 * k.size, clamp(k.gape, 0, 1.05), k.mode === 'stalk' ? .80 - k.near * .62 : Math.max(.05, .3 - k.t), k.a, k.lean);
    if (k?.mode === 'stalk' && k.t < 2.6) this.drawFin(k.t);
    if (this.spotA > .01) { // everything else falls away
      ctx.fillStyle = `rgba(0,9,14,${.66 * this.spotA})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const beam = ctx.createLinearGradient(0, 0, 0, H * .85); beam.addColorStop(0, css(this.water.ray.map(v => v * 255), .42 * this.spotA)); beam.addColorStop(1, css(this.water.ray.map(v => v * 255), 0));
      ctx.fillStyle = beam; ctx.globalAlpha = .13;
      for (let i = 0; i < 14; i++) { const w = .35 + i * .055; ctx.beginPath(); ctx.moveTo(W * (.5 - .05 * w), -20); ctx.lineTo(W * (.5 + .05 * w), -20); ctx.lineTo(W * (.5 + .25 * w), H * .85); ctx.lineTo(W * (.5 - .25 * w), H * .85); ctx.fill(); }
      ctx.restore();
    }
    if (this.s?.phase !== 'over') for (const f of all) if (f.home === 'open' && swims(f)) this.one(f, !!this.s.turn?.vote); // the page already says who it is
    for (const f of all) if (f.leap && f.leap.t > 0) this.one(f, false);
    if (this.black > 0) { ctx.fillStyle = `rgba(0,6,9,${clamp(this.black)})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
    this.drawBits(b => b.kind !== 'drift');
    const b = this.bowls.get(this.pile);
    if (b) this.papers.forEach((p, i) => {
      if (p.almost !== undefined) { // up past the rim, trembling there, then gone
        const t = p.almost, k = b.w / BOWL_W, floor = this.at(b, ...this.restAt(i)), high = this.at(b, 140, -26);
        const u = t < .85 ? smooth(t / .85) : t < 1.65 ? 1 : 1 - smooth(clamp((t - 1.65) / 1.35)), hang = t > .75 && t < 1.7;
        this.paper(lerp(floor.x, high.x, Math.min(1, u * 1.2)) + (hang ? Math.sin(t * 46) * 2.2 * k : Math.sin(u * 5) * 9 * k), lerp(floor.y, high.y, u) + (hang ? Math.sin(t * 9) * 3 * k : 0), (34 + u * 14) * k, Math.sin(t * 3.4) * .28, 1);
      } else if (p.hop) {
        const u = clamp(p.hop.t), to = this.at(b, 140 + p.side * 40, BOWL_SURFACE), k = b.w / BOWL_W;
        this.paper(lerp(p.hop.x, to.x, u), lerp(p.hop.y, to.y, u) - Math.sin(u * Math.PI) * H * .34, 38 * k, p.spin + u * 5 * Math.sign(to.x - p.hop.x), 1);
      }
    });
    for (const f of this.flyers) {
      const u = clamp(f.t), rise = clamp(u / .4), go = smooth(clamp((u - .3) / .7));
      const x = lerp(f.from.x, f.to.x, go), y = lerp(f.from.y - smooth(rise) * H * .16, f.to.y, go);
      this.paper(x, y, lerp(54, 26, go) * this.U, f.spin * (1 - go) + Math.sin(u * 9) * .25, 1);
    }
  }

  drawWater() {
    const { ctx, W, H } = this;
    const won = this.bowlTint[this.winTeam ?? 0];
    let c = this.water.c.map((w, i) => mix(w, mix([4, 26, 34], won, [.66, .36, .1][i]), this.win));
    c = c.map((w, i) => mix(w, BLOOD[i], this.red));
    c = c.map((w, i) => mix(w, OCEAN[i], this.hunt));
    if (this.sea) {
      this.sea.draw({ t: this.t, line: this.line, amp: this.amp, chop: this.chop, wet: this.wet, hunt: this.hunt, blood: this.blood, vortex: this.vortex, prey: [this.open?.cx ?? 0, this.open?.cy ?? 0], red: this.red, kick: this.kick, ray: this.water.ray, sun: this.water.sun, c0: c[0].map(v => v / 255), c1: c[1].map(v => v / 255), c2: c[2].map(v => v / 255) });
      return;
    }
    const top = this.surface(W / 2);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-20, H + 20);
    for (let x = -20; x <= W + 20; x += 16) ctx.lineTo(x, this.surface(x));
    ctx.lineTo(W + 20, H + 20); ctx.closePath();
    const g = ctx.createLinearGradient(0, Math.min(top, H - 60), 0, H);
    g.addColorStop(0, css(c[0])); g.addColorStop(.5, css(c[1])); g.addColorStop(1, css(c[2]));
    ctx.fillStyle = g; ctx.fill(); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { // slow shafts of light
      const x = W * (i / 5) + Math.sin(this.t * .17 + i * 2) * W * .06, w = W * (.05 + .03 * Math.sin(this.t * .23 + i));
      const l = ctx.createLinearGradient(0, top, 0, top + H * .85);
      l.addColorStop(0, css(mix([150, 240, 230], [255, 90, 80], this.red), .075 + .035 * Math.sin(this.t * .4 + i * 1.7))); l.addColorStop(1, 'rgba(150,240,230,0)');
      ctx.fillStyle = l;
      ctx.beginPath(); ctx.moveTo(x, top - 30); ctx.lineTo(x + w, top - 30); ctx.lineTo(x + w * 2.4 - W * .12, top + H); ctx.lineTo(x - w - W * .12, top + H); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = css([170, 240, 233], .55); ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = -20; x <= W + 20; x += 16) ctx.lineTo(x, this.surface(x));
    ctx.stroke();
  }

  makeSchools() {
    for (const [n, size, depth] of [[30, 13, .55], [24, 9.500, .32], [16, 17, .8]]) {
      const p = rnd(0, 99), at = { x: rnd(.2, .8) * this.W, y: depth * this.H };
      this.schools.push({ p, depth, size, x: at.x, y: at.y, fish: Array.from({ length: n }, () => {
        const a = rnd(0, TAU), d = Math.sqrt(Math.random());
        return { x: at.x + rnd(-80, 80), y: at.y + rnd(-40, 40), vx: 20, vy: 0, ox: Math.cos(a) * d * 8.5, oy: Math.sin(a) * d * 3.6, p: rnd(0, TAU), k: rnd(.8, 1.2) };
      }) });
    }
  }
  scatter(b) { // a right answer sends them darting
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    for (const s of this.schools) for (const f of s.fish) {
      const dx = f.x - cx, dy = f.y - cy, d = Math.hypot(dx, dy) + 40, hit = 5.2e4 / (d + 90);
      f.vx += dx / d * hit * rnd(.5, 1.5) + rnd(-60, 60); f.vy += dy / d * hit * rnd(.4, 1.2) + rnd(-60, 60);
    }
  }
  moveSchools(dt, gone) {
    if (!this.schools.length) this.makeSchools();
    const { W, H } = this;
    for (const s of this.schools) {
      s.p += dt * this.flow * .16;
      const top = clamp(this.line, -50, H) + 60;
      const tx = W * (.5 + .62 * Math.sin(s.p * 1.3 + s.depth * 9)), ty = gone ? H * 1.3 : lerp(top, H * .92, clamp(s.depth + .16 * Math.sin(s.p * 2.9)));
      s.x += (tx - s.x) * dt * .6; s.y += (ty - s.y) * dt * (gone ? 2 : .7);
      for (const f of s.fish) {
        const u = s.size * this.U, wx = s.x + f.ox * u + Math.sin(this.t * 1.1 + f.p) * u * .8, wy = s.y + f.oy * u + Math.cos(this.t * 1.4 + f.p * 2) * u * .6;
        f.vx += ((wx - f.x) * 2.1 - f.vx * 1.9) * dt; f.vy += ((wy - f.y) * 2.1 - f.vy * 2.1) * dt;
        f.x += f.vx * dt; f.y += f.vy * dt;
        f.p += dt * .4;
      }
    }
  }
  drawSchools() { // tiny silver fish: a flash of light as each one turns
    const { ctx } = this, ray = this.water.ray.map(v => v * 255);
    ctx.save();
    for (const s of this.schools) for (const f of s.fish) {
      const a = clamp((f.y - this.surface(f.x)) / 40) * (1 - this.hunt) * (1 - this.red * .45);
      if (a < .02) continue;
      const speed = Math.hypot(f.vx, f.vy), L = s.size * this.U * f.k, dir = Math.atan2(f.vy * .7, f.vx || 1), flick = Math.sin(this.t * (9 + speed * .05) + f.p * 7) * .32;
      const flash = .5 + .5 * Math.sin(dir * 3 + this.t * .7 + f.p);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, f.x * this.dpr, f.y * this.dpr); ctx.rotate(dir);
      ctx.globalAlpha = a * (.42 + .4 * flash);
      ctx.fillStyle = css(mix(mix([70, 130, 145], ray, .35), [240, 252, 250], flash * flash));
      ctx.beginPath(); ctx.moveTo(L * .9, 0); ctx.quadraticCurveTo(L * .2, -L * .42, -L * .62, -L * .05 + flick * L * .2);
      ctx.lineTo(-L * 1.12, -L * .34 + flick * L * .7); ctx.lineTo(-L * .96, flick * L * .6); ctx.lineTo(-L * 1.12, L * .34 + flick * L * .7); ctx.lineTo(-L * .62, L * .05 + flick * L * .2);
      ctx.quadraticCurveTo(L * .2, L * .42, L * .9, 0); ctx.fill();
      ctx.fillStyle = 'rgba(4,26,34,.75)'; ctx.beginPath(); ctx.arc(L * .56, -L * .07, Math.max(.7, L * .08), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Things a long way behind the bowls: coral, jellyfish, the passing shark.
  drawBackdrop() {
    const { ctx, W, H } = this, under = (x, y) => clamp((y - this.surface(x)) / 70);
    if (this.passer) {
      const q = this.passer, len = H * .62 * q.k;
      const c = FAR.getContext('2d'); // bent on its own canvas first, so the slices don't show
      c.clearRect(0, 0, FAR.width, FAR.height);
      swim(c, SHADOW, FAR.width / 2, FAR.height / 2, 2, q.d, 0, q.beat, .42, 1, { w: 360, h: 140, nose: 180 });
      const k = len / 720;
      ctx.globalAlpha = .34 * under(q.x, q.y - H * .1);
      ctx.drawImage(FAR, q.x - FAR.width / 2 * k, q.y + Math.sin(q.beat * .3) * 8 - FAR.height / 2 * k, FAR.width * k, FAR.height * k);
      ctx.globalAlpha = 1;
    }
    this.drawSchools();
    if (this.reef > .01) {
      ctx.save();
      for (let i = 0; i < 15; i++) { // stands at both edges, clear of the middle
        const side = i % 2, a = Math.abs(Math.sin(i * 12.9) * 43758.5) % 1, b = Math.abs(Math.sin(i * 78.2) * 9631.7) % 1;
        const x = side ? W * (1 - a * .3) : W * a * .3, y = H * (.93 + b * .07), tall = H * (.07 + b * .1);
        ctx.globalAlpha = this.reef * (1 - this.hunt) * (.35 + b * .35) * under(x, y - tall) * (1 - this.red * .5);
        if (i % 3) this.coral(x, y, tall, ['#e0705c', '#d98a4a', '#b8589a', '#e8b25a'][i % 4], i); else this.weed(x, y, tall * 1.5, i);
      }
      ctx.restore();
    }
    if (this.jelly > .01) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const j of this.jellies) this.jellyfish(j, this.jelly * under(j.x, j.y - j.r) * (1 - this.red));
      ctx.restore();
    }
    for (const q of this.teeth) this.tooth(q);
  }

  drawFin(t) { // first sign of trouble: it cuts across the surface, then goes under
    const { ctx, W, H } = this, x = lerp(W * 1.08, W * .74, smooth(clamp(t / 1.7))), sink = smooth(clamp((t - 1.5) / .9)), y = this.surface(x) + sink * H * .16, h = H * .115;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    const g = ctx.createLinearGradient(x - h, y - h, x + h * .4, y); g.addColorStop(0, '#5d7078'); g.addColorStop(1, '#17242b');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - h * .62, y + 6); ctx.bezierCurveTo(x - h * .25, y - h * .45, x + h * .1, y - h * .95, x + h * .52, y - h); ctx.bezierCurveTo(x + h * .3, y - h * .62, x + h * .32, y - h * .2, x + h * .52, y + 6); ctx.fill();
    ctx.strokeStyle = `rgba(225,242,245,${.75 * (1 - sink)})`; ctx.lineWidth = 3; ctx.lineCap = 'round'; // its wake
    ctx.beginPath(); for (let i = 0; i <= 30; i++) { const wx = x - h * .7 + i * H * .022; ctx.lineTo(wx, this.surface(wx) - 2 - Math.sin(i * .9 + t * 14) * i * .12); } ctx.stroke();
    ctx.restore();
  }

  coral(x, y, tall, color, seed) {
    const { ctx } = this;
    ctx.strokeStyle = color; ctx.lineCap = 'round';
    const branch = (x, y, a, len, n) => {
      const x2 = x + Math.sin(a) * len, y2 = y - Math.cos(a) * len;
      ctx.lineWidth = Math.max(2, len * .3);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.sin(a * .4) * len * .5, y - len * .55, x2, y2); ctx.stroke();
      if (n) for (const d of [-.55, .1, .62]) branch(x2, y2, a + d + Math.sin(seed * 7 + n * 3 + d) * .16, len * .66, n - 1);
    };
    branch(x, y, Math.sin(seed) * .15, tall * .42, 2);
  }
  weed(x, y, tall, seed) {
    const { ctx } = this;
    ctx.fillStyle = '#3f9c74';
    for (let b = 0; b < 5; b++) {
      const h = tall * (.6 + .4 * Math.sin(seed + b * 2) ** 2), bx = x + (b - 2) * tall * .07, w = tall * .032;
      const bend = f => Math.sin(this.t * .9 + seed + b * .6 - f * 1.8) * tall * .13 * f;
      ctx.beginPath(); ctx.moveTo(bx - w, y);
      ctx.bezierCurveTo(bx - w + bend(.4), y - h * .4, bx - w + bend(.75), y - h * .75, bx + bend(1), y - h);
      ctx.bezierCurveTo(bx + w + bend(.75), y - h * .75, bx + w + bend(.4), y - h * .4, bx + w, y); ctx.fill();
    }
  }
  jellyfish(j, a) {
    if (a < .01) return;
    const { ctx } = this, squeeze = Math.max(0, Math.sin(j.p)), w = j.r * (1.12 - squeeze * .26), h = j.r * (.86 + squeeze * .24), col = j.h;
    ctx.globalAlpha = a;
    const halo = ctx.createRadialGradient(j.x, j.y, 0, j.x, j.y, j.r * 3.4);
    halo.addColorStop(0, css(col, .26)); halo.addColorStop(1, css(col, 0));
    ctx.fillStyle = halo; ctx.fillRect(j.x - j.r * 3.4, j.y - j.r * 3.4, j.r * 6.8, j.r * 6.8);
    for (let i = 0; i < 9; i++) {
      const u = i / 8 * 2 - 1, len = j.r * (2.2 + Math.sin(i * 5) * .7), x0 = j.x + u * w * .82, thick = i % 3 === 1;
      ctx.strokeStyle = css(col, thick ? .34 : .22); ctx.lineWidth = j.r * (thick ? .1 : .035);
      ctx.beginPath(); ctx.moveTo(x0, j.y + h * .12);
      for (let k = 1; k <= 8; k++) ctx.lineTo(x0 + Math.sin(j.p * .8 - k * .75 + i) * j.r * .035 * k, j.y + h * .12 + len * k / 8 * (thick ? .6 : 1));
      ctx.stroke();
    }
    const bell = ctx.createRadialGradient(j.x, j.y - h * .3, j.r * .1, j.x, j.y - h * .2, j.r * 1.2);
    bell.addColorStop(0, css(col, .22)); bell.addColorStop(.7, css(col, .34)); bell.addColorStop(1, css([235, 245, 255], .6));
    ctx.fillStyle = bell; ctx.beginPath(); ctx.moveTo(j.x - w, j.y);
    ctx.bezierCurveTo(j.x - w, j.y - h * 1.35, j.x + w, j.y - h * 1.35, j.x + w, j.y);
    for (let i = 4; i > 0; i--) ctx.quadraticCurveTo(j.x + w * ((i - .5) / 2 - 1), j.y + h * .24, j.x + w * ((i - 1) / 2 - 1), j.y);
    ctx.fill();
  }
  tooth(q) { // sinks, rocking, and stays in the sand for the rest of the game
    const { ctx, H } = this, u = q.t, k = this.U * 1.15 * q.size;
    ctx.save();
    ctx.translate(q.x + q.drift * u + Math.sin(u * q.spin * 2) * 26 * (1 - u), lerp(q.y, H * q.rest, u * u * .35 + u * .65)); ctx.scale(k, k); ctx.rotate(Math.PI + q.lean + Math.sin(u * q.spin * 2.6) * .9 * (1 - u));
    const g = ctx.createLinearGradient(-9, 0, 9, 0); g.addColorStop(0, '#fffdf4'); g.addColorStop(.6, '#ded8c6'); g.addColorStop(1, '#9f9886');
    ctx.fillStyle = 'rgba(0,14,18,.35)'; ctx.beginPath(); ctx.ellipse(0, 11, 13, 4, 0, 0, TAU); if (u === 1) ctx.fill();
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-10, -9); ctx.quadraticCurveTo(-5, 3, 2, 17); ctx.quadraticCurveTo(5, 2, 10, -9); ctx.quadraticCurveTo(0, -5, -10, -9); ctx.fill();
    ctx.fillStyle = '#7d6a58'; ctx.beginPath(); ctx.moveTo(-10, -9); ctx.quadraticCurveTo(0, -5, 10, -9); ctx.quadraticCurveTo(6, -14, 1, -10.500); ctx.quadraticCurveTo(-5, -14, -10, -9); ctx.fill();
    ctx.restore();
  }

  drawBits(pick) {
    const { ctx } = this;
    for (const b of this.bits) {
      if (!pick(b)) continue;
      if (b.kind === 'emoji') {
        const pop = Math.min(1, b.age * 5), size = b.r * (pop < 1 ? .4 + .6 * pop : 1 + Math.sin(b.age * 5) * .03);
        ctx.globalAlpha = clamp(b.life * 1.6);
        ctx.fillStyle = 'rgba(4,44,54,.35)'; ctx.beginPath(); ctx.arc(b.x, b.y, size * 1.25, 0, TAU); ctx.fill();
        ctx.font = `${size * 1.35}px "Apple Color Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(b.e, b.x, b.y + size * .08); ctx.textBaseline = 'alphabetic';
        ctx.drawImage(BUBBLE, b.x - size * 1.4, b.y - size * 1.4, size * 2.8, size * 2.8);
        ctx.globalAlpha = 1; continue;
      }
      const a = b.kind === 'drift' ? .22 : clamp(b.life) * .7;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU);
      if (b.kind === 'drop') { ctx.fillStyle = `rgba(190,245,240,${a})`; ctx.fill(); continue; }
      ctx.globalAlpha = a; ctx.drawImage(BUBBLE, b.x - b.r * 1.1, b.y - b.r * 1.1, b.r * 2.2, b.r * 2.2); ctx.globalAlpha = 1;
    }
  }

  one(f, label) {
    const { ctx } = this;
    swim(ctx, sprite(f.key), f.x, f.y, f.size / 130, f.face, f.tilt, f.beat, f.power, f.on ? (f.loser ? .55 : 1) : .4);
    if (!label) return;
    const px = clamp(f.size * .17, 13, 20) * this.U;
    ctx.font = `600 ${px}px Figtree, system-ui, sans-serif`; ctx.textAlign = 'center';
    const y = f.y + f.size * .3 + px + 2;
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(2,26,31,.55)'; ctx.strokeText(f.name, f.x, y);
    ctx.fillStyle = '#fff'; ctx.fillText(f.name, f.x, y);
  }

  paper(x, y, w, tilt, alpha) { // a folded list
    const { ctx } = this, h = w * .62;
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.globalAlpha *= alpha;
    ctx.shadowColor = 'rgba(0,20,26,.45)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2; ctx.fillStyle = '#c3cfc8'; ctx.beginPath(); ctx.moveTo(-w / 2, -h * .32); ctx.lineTo(w * .46, -h * .5); ctx.lineTo(w / 2, h * .4); ctx.lineTo(-w * .46, h * .5); ctx.fill();
    ctx.shadowColor = 'transparent'; const sheen = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h * .2); sheen.addColorStop(0, '#fffef8'); sheen.addColorStop(1, '#dfe5dc');
    ctx.fillStyle = sheen; ctx.beginPath(); ctx.moveTo(-w / 2, -h * .32); ctx.lineTo(w * .46, -h * .5); ctx.lineTo(w * .48, h * .02); ctx.lineTo(-w * .48, h * .12); ctx.fill();
    ctx.strokeStyle = 'rgba(40,80,85,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-w * .34, -h * .16); ctx.lineTo(w * .2, -h * .26); ctx.moveTo(-w * .34, h * .0); ctx.lineTo(w * .32, -h * .11); ctx.stroke();
    ctx.restore();
  }

  drawBowl(key, b, fish) {
    const { ctx } = this, k = b.w / BOWL_W;
    ctx.save();
    ctx.globalAlpha = b.a;
    ctx.translate(b.x, b.y); ctx.scale(k, k);
    const under = ctx.createRadialGradient(0, 0, 10, 0, 0, 130); // soft shadow, with light thrown through the glass
    under.addColorStop(0, 'rgba(0,14,18,.75)'); under.addColorStop(.6, 'rgba(0,14,18,.45)'); under.addColorStop(1, 'rgba(0,14,18,0)');
    ctx.save(); ctx.translate(140, 215); ctx.scale(1, .11); ctx.fillStyle = under; ctx.beginPath(); ctx.arc(0, 0, 130, 0, TAU); ctx.fill(); ctx.restore();
    const team = key === 'main' ? null : this.bowlTint[key], up = team && this.s.phase !== 'teams' && this.s.team === +key;
    if (team) { // the team's colour, stronger while they're up
      const h = ctx.createRadialGradient(140, 130, 80, 140, 130, 190);
      const hot = key === this.pile ? this.swirl * (.75 + .25 * Math.sin(performance.now() / 110)) : 0;
      h.addColorStop(0, css(mix(team, [255, 236, 190], hot * .5), (up ? .42 : .10) + hot * .5)); h.addColorStop(1, css(team, 0));
      ctx.fillStyle = h; ctx.fillRect(-60, -60, 400, 390);
    }
    if (key === this.pile && this.glow > .01) { // the last list is in here
      const p = this.glow * (.75 + .25 * Math.sin(performance.now() / 165)), h = ctx.createRadialGradient(140, 130, 60, 140, 130, 210);
      h.addColorStop(0, `rgba(255,214,130,${.5 * p})`); h.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = h; ctx.fillRect(-80, -90, 440, 440);
    }
    ctx.save();
    ctx.clip(P(BOWL_IN));
    ctx.fillStyle = 'rgba(10,52,60,.42)'; ctx.fillRect(-30, 0, 340, 230);
    const wave = x => BOWL_SURFACE - swell(x * 3.4, this.t * 1.4) * (1.6 + b.slosh * 6) + Math.sin((x - 140) * .021) * Math.sin(this.t * 6) * b.slosh * 7;
    // The water's top, seen a little from above, then its front.
    ctx.fillStyle = '#3aa3a4'; ctx.beginPath(); ctx.moveTo(-30, 74);
    for (let x = -30; x <= 310; x += 8) ctx.lineTo(x, wave(x + 90) - 8 * Math.sqrt(Math.max(0, 1 - ((x - 140) / 158) ** 2)));
    ctx.lineTo(310, 74); ctx.fill();
    ctx.strokeStyle = 'rgba(215,255,250,.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-30, 230);
    for (let x = -30; x <= 310; x += 8) ctx.lineTo(x, wave(x));
    ctx.lineTo(310, 230); ctx.closePath();
    const g = ctx.createLinearGradient(0, BOWL_SURFACE, 0, 212);
    const w = this.water.c; // takes on some of the round's colour
    [[0, '#5fcac4', 0], [.12, '#38a9aa', 0], [.6, '#1a7f89', 1], [1, '#0a4c57', 2]].forEach(([at, c, i]) => g.addColorStop(at, css(mix(rgb(c), w[i], .3))));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(225,255,251,.8)'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; // shafts of light, swaying
    for (let i = 0; i < 5; i++) {
      const x = 58 + i * 36 + Math.sin(this.t * .5 + i * 2.1) * 9, w = 9 + 6 * Math.sin(this.t * .7 + i);
      const l = ctx.createLinearGradient(0, BOWL_SURFACE, 0, 200);
      l.addColorStop(0, `rgba(170,255,240,${.15 + .06 * Math.sin(this.t * 1.1 + i * 1.7)})`); l.addColorStop(1, 'rgba(170,255,240,0)');
      ctx.fillStyle = l; ctx.beginPath(); ctx.moveTo(x, 60); ctx.lineTo(x + w, 60); ctx.lineTo(x + w * 2.4 - 26, 205); ctx.lineTo(x - w - 26, 205); ctx.fill();
    }
    ctx.restore();
    for (const p of PEBBLES) {
      ctx.fillStyle = 'rgba(2,30,38,.5)'; ctx.beginPath(); ctx.ellipse(p.x + .5, p.y + 1.1, p.r, p.r * .7, p.t, 0, TAU); ctx.fill();
      ctx.fillStyle = p.f; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * .68, p.t, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(235,255,250,.22)'; ctx.beginPath(); ctx.ellipse(p.x - .6, p.y - p.r * .25, p.r * .5, p.r * .25, 0, 0, TAU); ctx.fill();
    }
    if (key === this.pile && this.swirl > .01) { // hot streak: the water starts to turn
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      const col = mix(team ?? [150, 255, 240], [255, 255, 255], .35), spin = performance.now() / 1000 * (2.4 + this.swirl * 3.4);
      for (let i = 0; i < 13; i++) {
        const u = i / 12, a = spin + i * 2.4, wide = 34 + 76 * Math.sin((.18 + u * .72) * Math.PI), y = 72 + u * 120;
        ctx.strokeStyle = css(col, (.16 + .12 * Math.sin(i * 1.9)) * this.swirl); ctx.lineWidth = 2 + (i % 3) * 1.8;
        ctx.beginPath(); ctx.ellipse(140, y, wide, wide * .17, 0, a, a + 2.1); ctx.stroke();
        const bx = 140 + Math.cos(a + 2.1) * wide, by = y + Math.sin(a + 2.1) * wide * .17;
        ctx.globalAlpha = .8 * this.swirl; ctx.drawImage(BUBBLE, bx - 5, by - 5, 10, 10); ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    if (key === this.pile) this.papers.forEach((p, i) => { if (p.t > .7 && !p.hop && p.almost === undefined) this.drawListInBowl(p, i); });
    ctx.restore();
    ctx.restore();

    ctx.save(); ctx.globalAlpha = b.a; // fish and falling paper use page coordinates
    if (b.a > .3) for (const f of fish) this.one(f, !team || f.giver || this.s.phase === 'teams' || fish.length < 9);
    if (key === this.pile) for (const p of this.papers) if (!p.hop && p.t > 0 && p.t <= .7) {
      const e = this.at(b, 140 + p.side * 40, BOWL_SURFACE), u = p.t / .7;
      this.paper(e.x + Math.sin(u * 7 + p.spin) * 26 * (1 - u), lerp(-60, e.y, u * u * .6 + u * .4), 38 * k, Math.sin(u * 7 + p.spin) * .5, 1);
    }
    ctx.translate(b.x, b.y); ctx.scale(k, k); // glass in front
    ctx.lineCap = 'round';
    ctx.save(); ctx.clip(P(BOWL_IN)); // thick at the edges, so it darkens and catches light there
    const rimmed = ctx.createRadialGradient(140, 122, 92, 140, 118, 158);
    rimmed.addColorStop(0, 'rgba(0,30,38,0)'); rimmed.addColorStop(.72, 'rgba(0,30,38,.28)'); rimmed.addColorStop(.9, 'rgba(0,26,34,.5)'); rimmed.addColorStop(1, 'rgba(160,240,235,.35)');
    ctx.fillStyle = rimmed; ctx.fillRect(-30, 0, 340, 230);
    const room = ctx.createLinearGradient(20, 40, 100, 150); // a window reflected in the curve
    room.addColorStop(0, 'rgba(255,255,255,.50)'); room.addColorStop(1, 'rgba(255,255,255,.03)');
    ctx.fillStyle = room; ctx.fill(P('M30 66C40 50 52 40 68 33L82 60C68 66 58 75 50 87ZM24 77L45 97C38 113 35 128 35 146L12 143C11 118 15 96 24 77Z'));
    ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fill(P('M262 92C273 122 270 154 254 178C262 150 264 122 256 96Z'));
    ctx.restore();
    ctx.strokeStyle = 'rgba(200,246,241,.62)'; ctx.lineWidth = 1.7; ctx.stroke(P(BOWL));
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.stroke(P('M84 206q8 3 20 3h70'));
    ctx.beginPath(); ctx.ellipse(140, 9, 83, 8, 0, 0, TAU); ctx.fillStyle = 'rgba(4,36,44,.38)'; ctx.fill();
    const lip = ctx.createLinearGradient(57, 0, 223, 0); // the rolled rim
    if (team) [[0, css(mix(team, [255, 255, 255], .5))], [.2, css(team)], [.42, css(mix(team, [255, 255, 255], .65))], [.62, css(team)], [.84, css(mix(team, [255, 255, 255], .5))], [1, css(team)]].forEach(c => lip.addColorStop(...c));
    else [[0, '#eafffc'], [.18, '#7fb9b8'], [.38, '#f4fffe'], [.6, '#79b1b1'], [.82, '#d9f8f5'], [1, '#8cc6c4']].forEach(c => lip.addColorStop(...c));
    ctx.strokeStyle = 'rgba(2,34,42,.6)'; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = lip; ctx.lineWidth = team ? 4.4 : 3.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = .9; ctx.beginPath(); ctx.ellipse(140, 8, 82, 7.4, 0, Math.PI * .1, Math.PI * .45); ctx.stroke();
    ctx.restore();
    if (key === this.pile && this.swirl > .2 && this.streakLeft > 0 && this.streak > 4) {
      const size = 21 * this.U * (1 + .05 * Math.sin(performance.now() / 110)), y = b.y - 14 * this.U;
      ctx.font = `700 ${size}px Figtree, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.globalAlpha = clamp(this.swirl * 2);
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(2,26,31,.6)'; ctx.strokeText(`${this.streak} in a row`, b.x + b.w / 2, y);
      ctx.fillStyle = '#fff'; ctx.fillText(`${this.streak} in a row`, b.x + b.w / 2, y); ctx.globalAlpha = 1;
    }
  }

  drawListInBowl(p, i) { // sinking, then resting in a loose pile
    const per = 6, row = Math.floor(i / per), u = clamp((p.t - .7) / 1.7);
    const restX = 74 + (i % per) * 26 + (row % 2 ? 12 : 0), restY = BOWL_FLOOR - 9 - row * 11;
    const x = lerp(140 + p.side * 40, restX, smooth(u)) + Math.sin(u * 8 + p.spin * 3) * 12 * (1 - u);
    this.paper(x, lerp(BOWL_SURFACE, restY, u), 34, lerp(p.spin, p.lean * .5, u) + Math.sin(u * 8) * .3 * (1 - u), 1);
  }
}

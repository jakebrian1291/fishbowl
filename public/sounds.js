// The laptop's sounds, made on the spot with Web Audio. No audio files.
let ac, out, hush, drone;
export let muted = false;
const live = () => ac?.state === 'running' && !muted;

// Browsers only allow sound after a click or key press on the page.
export async function unlock() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    // Quieter overall, with a limiter so sounds that overlap don't crackle.
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = .003; limit.release.value = .15;
    out = ac.createGain();
    out.gain.value = 1.1;
    out.connect(limit).connect(ac.destination);
    hush = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = hush.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  await ac.resume();
}
// Browsers stop the sound when the laptop sleeps or another app takes over.
export function wake() { if (ac && ac.state !== 'running') ac.resume().catch(() => {}); }
export const ready = () => ac?.state === 'running';
export function setMuted(m) { muted = m; if (m) dread(false); }

function envelope(t, peak, attack, length, to = out) {
  const g = ac.createGain();
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(.0001, t + length);
  g.gain.linearRampToValueAtTime(0, t + length + .02);
  g.connect(to);
  return g;
}
function tone(from, to, length, { type = 'sine', peak = .25, at = 0, attack = .008, to: into } = {}) {
  const t = ac.currentTime + .02 + at, o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  o.connect(envelope(t, peak, attack, length, into));
  o.start(t); o.stop(t + length + .03);
}
function noise(from, to, length, { peak = .3, at = 0, attack = .01, type = 'bandpass', q = .8, to: into } = {}) {
  const t = ac.currentTime + .02 + at, n = ac.createBufferSource(), f = ac.createBiquadFilter();
  n.buffer = hush; n.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + length);
  n.connect(f).connect(envelope(t, peak, attack, length, into));
  n.start(t, Math.random()); n.stop(t + length + .03);
}

const kit = {
  splash() { noise(1800, 350, .45, { peak: .22 }); tone(300, 700, .09, { peak: .1, at: .08 }); tone(420, 950, .08, { peak: .08, at: .17 }); },
  guessed(streak = 0) { // up a scale with each quick guess in a row
    const up = 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][streak] / 12);
    tone(420 * up, 980 * up, .1, { peak: .28 }); tone(640 * up, 1500 * up, .1, { peak: .2, at: .07 });
    if (streak > 3) tone(1175 * up, 1175 * up, .35, { peak: .06, at: .1, type: 'triangle' });
  },
  // Each kind of fish has its own few notes.
  fish(key) {
    const [kind, shade = 0] = key.split('-'), up = 2 ** ([0, 2, 5, 7][shade] / 12);
    const [notes, type, gap] = {
      goldfish: [[523, 659, 784], 'triangle', .09], betta: [[392, 587, 740, 880], 'triangle', .07], angelfish: [[784, 988, 1175], 'sine', .14],
      clownfish: [[440, 554, 440, 659], 'square', .08], tang: [[659, 880, 659, 988], 'triangle', .06], koi: [[294, 440, 587], 'sine', .17],
      discus: [[349, 440, 523, 698], 'sine', .1], piranha: [[165, 156, 233], 'sawtooth', .08],
    }[kind] ?? [[523, 659], 'triangle', .1];
    const peak = { square: .07, sawtooth: .1 }[type] ?? .26;
    notes.forEach((f, i) => tone(f * up, f * up, i === notes.length - 1 ? .5 : .2, { peak, at: i * gap, type }));
  },
  react() { tone(700 + Math.random() * 400, 1500, .07, { peak: .09 }); },
  doom() { // the last 15 seconds
    tone(196, 98, 1.6, { peak: .26, attack: .02, type: 'triangle' });
    [147, 155.600, 220].forEach((f, i) => tone(f, f * .97, 2.6, { peak: .1 - i * .023, at: .05, attack: .7, type: 'triangle' }));
    noise(600, 130, 1.2, { peak: .17, type: 'lowpass' });
  },
  almost() { // up, up, hanging... and down
    tone(330, 660, .85, { peak: .2, attack: .2, type: 'triangle' });
    for (let i = 0; i < 6; i++) tone(660, 670, .13, { peak: .13, at: .85 + i * .13, type: 'triangle' });
    tone(640, 150, 1.3, { peak: .24, at: 1.65, attack: .03, type: 'triangle' });
    noise(900, 200, .8, { peak: .12, at: 2.5 });
  },
  miss() { // jaws close on nothing, a tooth drops, breath out
    noise(200, 900, .26, { peak: .4, attack: .22, type: 'lowpass' });
    tone(260, 90, .3, { peak: .5, at: .27, attack: .004, type: 'triangle' });
    noise(3200, 900, .07, { peak: .5, at: .27, attack: .002, q: .5 });
    [2350, 1760, 2090].forEach((f, i) => tone(f, f, .22, { peak: .07, at: 1.2 + i * .16 }));
    tone(262, 392, .7, { peak: .15, at: .6, attack: .1, type: 'triangle' });
  },
  count() { tone(392, 392, .22, { peak: .32, type: 'triangle' }); tone(784, 784, .12, { peak: .08 }); },
  go() { tone(784, 784, .5, { peak: .34, type: 'triangle' }); tone(1175, 1175, .45, { peak: .12, type: 'triangle' }); },
  tense() { tone(147, 145, .28, { peak: .26, type: 'triangle' }); tone(294, 290, .12, { peak: .06, type: 'triangle' }); },
  list() { [523, 659, 784, 1047].forEach((f, i) => { tone(f, f, .5, { peak: .2, at: i * .09, type: 'triangle' }); }); },
  score() { tone(1319, 1319, .7, { peak: .16, type: 'triangle' }); tone(1976, 1976, .6, { peak: .07 }); },
  wave() { // the breaker: a rising roar, the crash, then a long drain
    noise(160, 900, 1.25, { peak: .5, attack: 1.05, type: 'lowpass' });
    noise(500, 2600, 1.1, { peak: .16, attack: .95, q: .5 });
    noise(2400, 300, 1.7, { peak: .5, at: .95, attack: .05, type: 'lowpass' });
    noise(5200, 1500, 1.3, { peak: .10, at: 1, attack: .04, q: .4 });
    noise(1500, 220, 1.7, { peak: .26, at: 2.4, attack: .6, q: .6 });
  },
  tick() { tone(880, 700, .06, { peak: .16, type: 'triangle' }); },
  timeUp() { tone(294, 277, .5, { peak: .3, type: 'triangle' }); tone(196, 185, 1.1, { peak: .35, at: .28, type: 'triangle' }); },
  foul() { // a heavy hit, then a sour low chord that swells and sinks
    tone(165, 62, 1.1, { peak: .4, attack: .01, type: 'triangle' });
    noise(500, 120, .7, { peak: .3, type: 'lowpass' });
    [110, 116.500, 164.800, 233.100].forEach((f, i) => tone(f, f * .94, 3.4, { peak: [.2, .17, .12, .07][i], at: .15, attack: 1.3, type: 'triangle' }));
    noise(250, 900, 2.6, { peak: .07, at: .3, attack: 1.8, q: 3 });
  },
  stalk() { // low strings, bowed short, under the shark
    for (const [f, p] of [[73.400, .3], [146.800, .2], [220, .07]]) { tone(f, f * .99, .3, { peak: p, attack: .02, type: 'triangle' }); tone(f * 1.006, f, .24, { peak: p * .22, attack: .02, type: 'sawtooth' }); }
    if (stalked++ % 4 === 3) tone(207.700, 206, .34, { peak: .16, at: .04, attack: .03, type: 'triangle' });
  },
  spot() { // the describer's entrance
    [294, 440, 587, 740].forEach((f, i) => tone(f, f, 1.7, { peak: .11, at: i * .07, attack: .35, type: 'triangle' }));
    noise(600, 3200, 1.1, { peak: .07, attack: .8 });
  },
  streak() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, f * 1.01, .28, { peak: .14, at: i * .045, type: 'triangle' })); noise(900, 4200, .5, { peak: .1, attack: .3 }); },
  drain() { // a long swallow, then the last of it
    noise(900, 140, 2.7, { peak: .34, attack: .7, type: 'lowpass' });
    noise(420, 1500, 2.4, { peak: .13, attack: 1.6, q: 3 });
    for (let i = 0; i < 17; i++) { const at = .5 + i * .125 + Math.random() * .04, f = 170 + (i % 4) * 45 + i * 9; tone(f, f * 1.9, .1, { peak: .09 + i * .008, at }); }
    for (let i = 0; i < 3; i++) tone(120, 330, .16, { peak: .26, at: 2.55 + i * .15, type: 'triangle' });
  },
  heart() { // two soft thuds
    tone(125, 70, .2, { peak: .3, type: 'triangle' });
    tone(108, 62, .24, { peak: .21, at: .2, type: 'triangle' });
  },
  vote() { tone(150, 95, .4, { peak: .5, type: 'triangle' }); },
  chomp() {
    noise(200, 900, .32, { peak: .5, attack: .28, type: 'lowpass' });
    tone(210, 60, .5, { peak: .7, at: .32, attack: .004, type: 'triangle' });
    noise(2600, 500, .09, { peak: .5, at: .32, attack: .003, q: .5 });
    noise(700, 200, .9, { peak: .25, at: .42 });
  },
  relief() { tone(220, 330, .5, { peak: .15, type: 'triangle' }); noise(500, 200, 1.2, { peak: .15, attack: .3 }); },
  win() {
    [392, 523, 659, 784].forEach((f, i) => tone(f, f, .35, { peak: .2, at: i * .14, type: 'triangle' }));
    [523, 659, 784, 1047].forEach(f => tone(f, f, 1.8, { peak: .13, at: .6, type: 'triangle', attack: .03 }));
    noise(400, 1600, 1.6, { peak: .12, attack: .8 });
  },
};
const last = {};
export function play(name, how) {
  if (!live()) return wake();
  if (document.hidden) return;
  const now = ac.currentTime; // the same sound never piles up on itself
  if (now - (last[name] ?? -1) < ({ splash: .25, react: .15 }[name] ?? .08)) return;
  last[name] = now;
  kit[name](how);
}

// A heartbeat under the vote: quicker the closer the foul is to passing.
let pulse = null, closeness = 0, under = 'heart', stalked = 0;
function beat() {
  play(under);
  const c = Math.min(1, closeness);
  pulse = setTimeout(beat, under === 'heart' ? 1250 - 600 * c : 950 - 700 * c);
}

// A low hum under a foul vote, rising as the shark gets closer (0 to 1).
export function dread(near, hunting = false) {
  under = hunting ? 'stalk' : 'heart';
  if (near === false || !live()) {
    clearTimeout(pulse); pulse = null;
    if (drone) { const d = drone; drone = null; d.g.gain.setTargetAtTime(0, ac.currentTime, .15); setTimeout(() => d.os.forEach(o => o.stop()), 900); }
    return;
  }
  closeness = near;
  if (!pulse) pulse = setTimeout(beat, hunting ? 1100 : 1600);
  if (!drone) {
    const g = ac.createGain(); g.gain.value = 0; g.connect(out);
    const os = [98, 101, 196].map((f, i) => {
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = i === 2 ? 'triangle' : 'sine'; o.frequency.value = f; v.gain.value = i === 2 ? .35 : 1;
      o.connect(v).connect(g); o.start();
      return o;
    });
    drone = { g, os };
  }
  drone.g.gain.setTargetAtTime(.07 + near * .1, ac.currentTime, .5);
  drone.os.forEach((o, i) => o.detune.setTargetAtTime(near * 500, ac.currentTime, .8));
}

// A low pulse while the last list is out. It stops with the clock.
let pulseTimer = null;
export function tense(on) {
  if (!on) { clearInterval(pulseTimer); pulseTimer = null; }
  else pulseTimer ??= setInterval(() => play('tense'), 520);
}

// The Fishbowl theme, played live from the notes below. Marimba hook over a
// bouncing bass for energy; bubbles and echoes for the bowl; and a middle part
// that drops the drums and lets the tune think for a while before it builds back.
const STEP = 60 / 114 / 4; // a sixteenth note
const hz = n => 440 * 2 ** ((n - 69) / 12);
const PARTS = {
  hook: { // chord, bass note, then [step, note] pairs
    chords: [[62, 66, 69, 74], [61, 64, 69, 73], [59, 62, 66, 69], [59, 62, 67, 71], [62, 66, 69, 74], [61, 66, 69, 73], [59, 62, 67, 71], [61, 64, 69, 76]],
    bass: [38, 37, 35, 43, 38, 42, 43, 45],
    tune: [
      [[0, 81], [3, 78], [6, 74], [8, 76], [10, 78], [12, 81]], [[0, 83], [3, 81], [6, 76], [10, 76], [12, 78], [14, 76]],
      [[0, 86], [3, 83], [6, 78], [8, 81], [10, 83], [12, 86]], [[0, 83], [4, 81], [6, 79], [8, 81]],
      [[0, 81], [3, 78], [6, 74], [8, 76], [10, 78], [12, 81]], [[0, 85], [3, 81], [6, 78], [10, 81], [12, 85], [14, 83]],
      [[0, 83], [3, 86], [6, 83], [8, 81], [10, 79], [12, 81], [14, 83]], [[0, 81], [4, 76], [6, 81], [8, 85], [12, 88]],
    ],
  },
  think: {
    chords: [[59, 64, 67, 74], [59, 62, 66, 67], [59, 62, 66, 73], [57, 61, 64, 71], [59, 64, 67, 74], [59, 62, 66, 67], [57, 62, 66, 73], [57, 62, 64, 73]],
    bass: [40, 43, 35, 45, 40, 43, 47, 45],
    tune: [[[0, 83], [8, 79]], [[0, 81], [12, 78]], [[0, 78], [6, 81], [8, 83]], [[0, 85]], [[0, 79], [8, 83]], [[0, 86], [12, 83]], [[0, 81], [8, 78]], [[0, 76], [4, 78], [8, 81], [12, 85]]],
  },
};
const ORDER = ['intro', 'hook', 'full', 'think', 'full']; // eight bars each
let wanted = false, bed = null, barNo = 0, nextBar = 0;

export function themeBar(n, at, to) {
  const section = n < 40 ? ORDER[Math.floor(n / 8)] : ORDER[1 + Math.floor(n / 8 - 1) % 4], i = n % 8;
  const calm = section === 'think', part = calm ? PARTS.think : PARTS.hook, chord = part.chords[i], root = part.bass[i];
  const drums = section === 'hook' || section === 'full' || section === 'intro' && i > 3, full = section === 'full';
  const S = k => at + k * STEP;
  const mallet = (k, note, p) => { // wooden, with a bright knock on the front
    const f = hz(note);
    tone(f, f, .42, { peak: p, at: S(k), attack: .003, to }); tone(f * 3.98, f * 3.95, .07, { peak: p * .4, at: S(k), attack: .002, to }); tone(f * 2, f * 2, .18, { peak: p * .18, at: S(k), attack: .003, type: 'triangle', to });
  };
  const bell = (k, note, len, p) => { const f = hz(note); tone(f, f, len, { peak: p, at: S(k), attack: .02, type: 'triangle', to }); tone(f * 2.01, f * 2, len * .6, { peak: p * .3, at: S(k), attack: .01, to }); };
  for (const [k, note] of part.tune[i]) {
    if (calm) bell(k, note, 2, .13); else mallet(k, note, .2);
    if (full) mallet(k, chord.reduce((a, c) => { const x = c + 12; return x < note - 2 && x > a ? x : a; }, 0) || note - 12, .075); // a harmony under it
  }
  // Pad: held in the quiet part, breathing on the off-beats elsewhere.
  if (calm || section === 'intro') chord.forEach(c => { for (const d of [.997, 1.003]) tone(hz(c) * d, hz(c) * d, STEP * 19, { peak: .036, at, attack: .5, type: 'triangle', to }); });
  else for (const k of [2, 6, 10, 14]) chord.forEach(c => tone(hz(c), hz(c), .17, { peak: .045, at: S(k), attack: .012, type: 'triangle', to }));
  // Bass, an octave up as well so small speakers carry it.
  const line = calm ? [[0, 0, 12]] : section === 'intro' && i < 4 ? [] : [[0, 0, 2.5], [3, 0, 1.5], [6, 12, 1.5], [8, 0, 2], [11, 7, 1.5], [14, 12, 1.5]];
  for (const [k, up, len] of line) { const f = hz(root + up); tone(f, f, len * STEP + .08, { peak: .2, at: S(k), attack: .008, type: 'triangle', to }); tone(f * 2, f * 2, len * STEP + .04, { peak: .085, at: S(k), attack: .008, type: 'triangle', to }); }
  if (drums) for (let k = 0; k < 16; k += 2) {
    if (k % 4 === 0 || full && k === 14 && i % 2) tone(165, 52, .19, { peak: .34, at: S(k), attack: .003, to });
    if (k % 8 === 4) { noise(1900, 1300, .13, { peak: .2, at: S(k), attack: .002, to }); noise(1700, 1500, .05, { peak: .12, at: S(k) + .014, attack: .002, to }); }
    noise(7000, 7600, k % 4 ? .07 : .035, { peak: k % 4 ? .065 : .035, at: S(k), attack: .002, type: 'highpass', to });
    if (full) noise(8000, 8000, .025, { peak: .03, at: S(k + 1), attack: .002, type: 'highpass', to });
  }
  // Bubbles: quick upward blips on notes of the chord, never quite the same.
  for (let k = 0; k < 16; k++) if (Math.random() < (calm ? .16 : .24)) { const f = hz(chord[Math.floor(Math.random() * 4)] + 24); tone(f * .72, f, .07, { peak: calm ? .035 : .045, at: S(k), attack: .004, to }); }
  if (calm && i > 5) { // build back up
    noise(300, i === 6 ? 1800 : 6000, STEP * 16, { peak: i === 6 ? .05 : .13, at, attack: STEP * 14, q: .5, to });
    for (let k = i === 6 ? 8 : 0; k < 16; k += i === 6 || k < 8 ? 2 : 1) noise(1600 + k * 70, 1300, .07, { peak: .04 + k * .006 + (i - 6) * .03, at: S(k), attack: .002, to });
  }
  if (i === 7 && !calm) for (const [j, k] of [[0, 12], [1, 13], [2, 14], [3, 15]]) tone(300 + j * 130, 560 + j * 220, .09, { peak: .13, at: S(k), attack: .004, to }); // glug-glug-glug
  return STEP * 16;
}
export function music(on) { wanted = on; if (!on) fadeMusic(); }
function fadeMusic() {
  if (!bed) return;
  const old = bed; bed = null;
  old.gain.setTargetAtTime(0, ac.currentTime, .5);
  setTimeout(() => old.disconnect(), 5000);
}
setInterval(() => {
  if (!wanted || !live()) return fadeMusic();
  if (!bed) {
    bed = ac.createGain(); bed.gain.value = .62;
    bed.connect(out);
    const echo = ac.createDelay(1), back = ac.createGain(), soft = ac.createBiquadFilter(), wet = ac.createGain();
    echo.delayTime.value = STEP * 3; back.gain.value = .34; wet.gain.value = .3; soft.type = 'lowpass'; soft.frequency.value = 2400;
    bed.connect(soft).connect(echo); echo.connect(back).connect(echo); echo.connect(wet).connect(out);
    barNo = 0; nextBar = ac.currentTime + .15;
  }
  while (nextBar < ac.currentTime + 1.4) nextBar += themeBar(barNo++, Math.max(0, nextBar - ac.currentTime - .02), bed);
}, 200);


// The fish players choose from. Drawn once here, used as SVG on phones and on
// canvas on the laptop. Every fish faces right, nose near x=50, in a box from
// -100,-76 to 60,76. Layers go back to front:
//   d: path   f: fill, or [top, bottom] gradient   s: stroke   w: stroke width
//   o: opacity   t: part of the tail   c: clipped to the body
const tailFork = 'M-22 0C-36 -20 -52 -30 -72 -29C-62 -16 -57 -6 -58 2C-60 14 -68 24 -75 33C-54 32 -36 20 -22 4Z';
const gill = 'M27 -10Q20 1 26 12';

export const FISH = {
  goldfish: {
    name: 'Goldfish', body: 'M50 2C34 -20 -6 -23 -26 -3L-26 5C-6 22 34 19 50 2Z', eye: [37, -3, 2.8],
    layers: [
      { d: tailFork, f: ['#f0683a', '#ffb58c'], o: .85, t: 1 },
      { d: 'M-30 -4Q-48 -18 -64 -24M-30 2H-54M-30 6Q-48 18 -66 27', s: '#b83c1b', w: 1, o: .5, t: 1 },
      { d: 'M18 -15C10 -34 -10 -38 -26 -34C-19 -25 -16 -16 -18 -8Z', f: ['#f0683a', '#ff9a6a'], o: .9 },
      { d: 'M6 14C2 28 -10 35 -24 35C-16 26 -14 18 -16 9Z', f: ['#ff9a6a', '#ffc3a0'], o: .85 },
      { body: 1, f: ['#e2572f', '#ffcf9f'] },
      { d: gill, s: '#a83616', w: 1.4, o: .6 },
      { d: 'M18 5C8 7 0 15 0 23C12 23 19 15 18 5Z', f: '#ffd3b0', o: .85 },
    ],
  },
  betta: {
    name: 'Betta', body: 'M48 1C34 -13 4 -15 -24 -3L-24 5C4 15 34 13 48 1Z', eye: [37, -2, 2.5],
    layers: [
      { d: 'M-16 -2C-34 -40 -66 -52 -94 -38C-86 -22 -90 -8 -98 4C-90 16 -90 30 -86 46C-58 50 -32 32 -16 4Z', f: ['#5b2ea6', '#d13d78'], o: .88, t: 1 },
      { d: 'M-24 -6Q-52 -32 -84 -36M-24 -1Q-56 -12 -90 -10M-24 3Q-56 14 -90 18M-24 6Q-52 32 -80 42', s: '#f3a6d0', w: 1, o: .4, t: 1 },
      { d: 'M8 -11C2 -36 -22 -52 -48 -48C-38 -34 -28 -18 -20 -6Z', f: ['#d13d78', '#6b35b5'], o: .9 },
      { d: 'M16 10C10 36 -14 54 -48 54C-38 38 -28 20 -20 6Z', f: ['#6b35b5', '#d13d78'], o: .9 },
      { d: 'M26 9C27 26 20 40 10 47C15 33 15 20 17 10Z', f: '#d13d78', o: .9 },
      { body: 1, f: ['#2f2168', '#8a4cc4'] },
      { d: 'M27 -8Q21 1 26 9', s: '#1c1244', w: 1.4, o: .7 },
      { d: 'M18 1C10 0 2 5 0 11C10 13 17 9 18 1Z', f: '#c79bef', o: .7 },
    ],
  },
  angelfish: {
    name: 'Angelfish', body: 'M48 2C34 -20 10 -30 -8 -22C-20 -16 -26 -8 -28 -2L-28 4C-24 14 -14 26 -2 28C14 28 36 18 48 2Z', eye: [35, -3, 3],
    layers: [
      { d: 'M-24 -4C-36 -14 -48 -19 -62 -20C-54 -8 -54 8 -62 22C-48 19 -34 12 -24 5Z', f: ['#e9e6d6', '#aebbb8'], o: .85, t: 1 },
      { d: 'M16 -24C4 -46 -16 -66 -42 -74C-30 -54 -26 -34 -20 -12Z', f: ['#c9cfc6', '#f0ecdc'], o: .92 },
      { d: 'M14 25C4 46 -14 66 -40 74C-30 54 -26 34 -20 13Z', f: ['#f0ecdc', '#b4bfbb'], o: .92 },
      { body: 1, f: ['#fbf7e9', '#bccac6'] },
      { d: 'M31 -30H37L33 30H27ZM5 -40H15L13 40H3ZM-20 -30H-14L-15 30H-22Z', f: '#1f2a2e', c: 1 },
      { d: 'M22 12C20 34 10 52 -2 62C6 44 10 28 13 14Z', f: '#dfe0d2', o: .85 },
    ],
  },
  clownfish: {
    name: 'Clownfish', body: 'M48 2C38 -20 0 -23 -26 -5L-26 7C0 22 38 21 48 2Z', eye: [36, -3, 2.8],
    layers: [
      { d: 'M-22 -4C-32 -18 -48 -20 -57 -13C-62 -4 -62 7 -57 16C-48 21 -32 16 -22 6Z', f: ['#f26a1b', '#ff9a3d'], s: '#20262a', w: 2, t: 1 },
      { d: 'M24 -15C14 -29 -2 -28 -7 -22C-15 -29 -25 -21 -25 -8Z', f: ['#e85f12', '#f98330'], s: '#20262a', w: 1.6 },
      { d: 'M0 16C-4 27 -14 31 -23 29C-20 22 -19 15 -20 9Z', f: '#f98330', s: '#20262a', w: 1.6 },
      { body: 1, f: ['#e85a10', '#ffa044'] },
      { d: 'M27 -30C21 -10 21 10 27 30H15C8 10 8 -10 14 -30ZM0 -30C3 -10 3 10 -2 30H-14C-10 10 -10 -10 -11 -30Z', f: '#fdfaf2', s: '#20262a', w: 2, c: 1 },
      { d: 'M8 4C-1 3 -8 9 -9 17C2 19 9 13 8 4Z', f: '#ffb35e', s: '#20262a', w: 1.4 },
    ],
  },
  tang: {
    name: 'Blue tang', body: 'M48 1C38 -20 14 -28 -6 -21C-18 -16 -26 -6 -28 -2L-28 4C-24 10 -16 19 -4 23C16 28 38 20 48 1Z', eye: [37, -4, 2.7],
    layers: [
      { d: 'M-24 -3C-36 -17 -48 -22 -61 -22C-54 -8 -54 10 -61 24C-48 22 -34 14 -24 5Z', f: ['#ffc21f', '#ffe06b'], t: 1 },
      { d: 'M30 -18C14 -36 -14 -33 -27 -9L-12 -16Z', f: '#1747b8' },
      { d: 'M22 20C8 34 -14 32 -27 9L-12 18Z', f: '#1747b8' },
      { body: 1, f: ['#1f58dc', '#4aa0ff'] },
      { d: 'M36 -13C20 -24 -6 -22 -30 -7V5C-15 3 -9 -2 0 2C8 9 20 9 23 1C14 2 9 -4 15 -8C22 -12 29 -10 36 -13Z', f: '#101a3a', c: 1 },
      { d: 'M24 5C15 5 9 11 9 18C18 19 25 13 24 5Z', f: '#ffd54a' },
    ],
  },
  koi: {
    name: 'Koi', body: 'M52 2C38 -15 -2 -17 -34 -3L-34 5C-2 17 38 16 52 2Z', eye: [41, -2, 2.4],
    layers: [
      { d: 'M-30 0C-42 -14 -58 -23 -78 -22C-68 -12 -65 -4 -66 2C-68 11 -74 19 -80 27C-60 25 -42 15 -30 4Z', f: ['#fdf6ea', '#e9cdbd'], o: .9, t: 1 },
      { d: 'M14 -13C4 -25 -14 -26 -26 -21C-19 -16 -17 -11 -17 -8Z', f: '#f6e6da', o: .95 },
      { d: 'M-4 13C-10 22 -20 25 -28 23C-24 18 -22 13 -22 9Z', f: '#f6e6da', o: .9 },
      { body: 1, f: ['#fffaf0', '#e3d3c0'] },
      { d: 'M44 -14C30 -16 22 -10 24 -3C28 3 38 1 44 -4ZM12 -20C-4 -20 -12 -10 -6 -2C2 5 14 0 14 -8ZM-20 -14C-32 -10 -32 2 -26 6C-18 6 -14 -4 -20 -14Z', f: '#dc3f22', c: 1 },
      { d: 'M31 -8Q26 1 30 9', s: '#a8917c', w: 1.2, o: .7 },
      { d: 'M24 7C14 11 9 20 11 27C21 25 27 17 24 7Z', f: '#fff4e6', o: .9 },
      { d: 'M49 5Q51 10 48 13', s: '#d9b9a0', w: 1.2 },
    ],
  },
  discus: {
    name: 'Discus', body: 'M46 2C40 -27 14 -38 -8 -30C-22 -22 -28 -9 -30 -2V5C-26 14 -20 26 -6 32C14 38 40 28 46 2Z', eye: [33, -4, 3],
    layers: [
      { d: 'M-26 -4C-36 -13 -46 -17 -57 -17C-52 -7 -52 9 -57 20C-46 18 -36 13 -26 6Z', f: ['#e5673a', '#f4b45a'], o: .9, t: 1 },
      { d: 'M24 -30C4 -48 -22 -42 -32 -14L-10 -28Z', f: '#c23c2a' },
      { d: 'M22 31C4 48 -22 43 -32 16L-10 29Z', f: '#c23c2a' },
      { body: 1, f: ['#d1432c', '#f6b04c'] },
      { d: 'M34 -24Q8 -30 -28 -12M40 -14Q10 -20 -30 -4M26 -2Q0 -8 -30 3M40 10Q10 4 -28 11M34 20Q8 16 -22 20M22 29Q4 26 -14 28', s: '#8fe9e0', w: 2, o: .85, c: 1 },
      { d: 'M36 -26Q28 0 36 26', s: '#7d1f17', w: 4, o: .45, c: 1 },
      { d: 'M20 5C10 5 3 12 3 20C14 21 21 14 20 5Z', f: '#ffd08a', o: .8 },
    ],
  },
  piranha: {
    name: 'Piranha', body: 'M47 5C46 -13 22 -27 0 -23C-16 -19 -26 -8 -28 -3V4C-24 12 -14 21 2 24C24 27 45 22 47 5Z', eye: [33, -5, 3.4], iris: '#ffb020',
    layers: [
      { d: 'M-24 -3C-36 -16 -48 -22 -60 -23C-53 -9 -53 10 -60 24C-47 22 -35 14 -24 5Z', f: ['#2f3c43', '#56676e'], t: 1 },
      { d: 'M14 -23C6 -37 -12 -39 -22 -33C-17 -27 -14 -21 -14 -16Z', f: '#2f3c43' },
      { d: 'M4 23C-6 34 -20 32 -27 22L-22 11Z', f: '#b32c22' },
      { body: 1, f: ['#44565e', '#dd3a2c'] },
      { d: 'M-16 -12h1M-6 -14h1M4 -15h1M14 -14h1M-12 -5h1M-2 -7h1M8 -7h1M-18 0h1M-7 1h1M4 0h1', s: '#b7c8cc', w: 2.4, o: .6, c: 1 },
      { d: 'M46 9Q38 10 32 15', s: '#1b2428', w: 1.8 },
      { d: 'M21 -12Q14 3 21 17', s: '#26343a', w: 1.4, o: .7 },
      { d: 'M14 7C6 7 0 13 0 20C9 21 15 15 14 7Z', f: '#e8604f' },
    ],
  },
};

// Nobody can pick a fish that's taken, so each kind also comes in three more
// colours: enough for a full game. hue recolours it; wash also tints its pale
// parts; dark turns it near black.
const COLOURS = {
  goldfish: [['Yellow goldfish', { hue: 48 }], ['Pink goldfish', { hue: 338 }], ['Black goldfish', { dark: 1 }]],
  betta: [['Red betta', { hue: 356 }], ['Blue betta', { hue: 218 }], ['Green betta', { hue: 135 }]],
  angelfish: [['Gold angelfish', { hue: 42, wash: 1 }], ['Blue angelfish', { hue: 220, wash: 1 }], ['Pink angelfish', { hue: 330, wash: 1 }]],
  clownfish: [['Black clownfish', { dark: 1 }], ['Yellow clownfish', { hue: 48 }], ['Purple clownfish', { hue: 280 }]],
  tang: [['Yellow tang', { hue: 47 }], ['Purple tang', { hue: 280 }], ['Red tang', { hue: 4 }]],
  koi: [['Gold koi', { hue: 40 }], ['Blue koi', { hue: 222 }], ['Black koi', { dark: 1 }]],
  discus: [['Blue discus', { hue: 222 }], ['Green discus', { hue: 120 }], ['Purple discus', { hue: 285 }]],
  piranha: [['Gold piranha', { hue: 42 }], ['Blue piranha', { hue: 220 }], ['Purple piranha', { hue: 290 }]],
};
function recolour(hex, { hue, wash, dark }) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), chroma = hi - lo, l = (hi + lo) / 2;
  const plain = chroma < .2;
  if (plain && !(wash && l > .5)) return hex;
  let s = plain ? .6 : chroma / (1 - Math.abs(2 * l - 1)), light = plain ? l * .82 : l;
  if (dark) { s = .12; light = l * .42; hue = 210; }
  const a = s * Math.min(light, 1 - light);
  const part = n => { const k = (n + hue / 30) % 12; return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + part(0) + part(8) + part(4);
}
for (let i = 0; i < 3; i++) for (const [kind, list] of Object.entries(COLOURS)) {
  const [name, how] = list[i], turn = c => (Array.isArray(c) ? c.map(turn) : c && recolour(c, how));
  FISH[`${kind}-${i + 1}`] = { ...FISH[kind], name, layers: FISH[kind].layers.map(l => ({ ...l, f: turn(l.f), s: turn(l.s) })) };
}

export const FISH_KEYS = Object.keys(FISH);

let uid = 0;
const svgs = new Map();
// Inner SVG for one fish, for use inside any <svg>.
export function fishParts(key) {
  const f = FISH[key] ?? FISH.goldfish, id = `fish${uid++}`;
  let defs = `<clipPath id="${id}"><path d="${f.body}"/></clipPath>`;
  const shapes = f.layers.map((l, i) => {
    let fill = l.f ?? 'none';
    if (Array.isArray(fill)) {
      defs += `<linearGradient id="${id}g${i}" x2="0" y2="1"><stop stop-color="${fill[0]}"/><stop offset="1" stop-color="${fill[1]}"/></linearGradient>`;
      fill = `url(#${id}g${i})`;
    }
    return `<path d="${l.body ? f.body : l.d}" fill="${fill}"${l.s ? ` stroke="${l.s}" stroke-width="${l.w}" stroke-linecap="round"` : ''} opacity="${l.o ?? 1}"${l.c ? ` clip-path="url(#${id})"` : ''}/>`;
  }).join('');
  const [x, y, r] = f.eye;
  return `<defs>${defs}</defs>${shapes}${f.iris ? `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="${f.iris}"/>` : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="#0b1a1f"/><circle cx="${x + 1}" cy="${y - 1}" r=".9" fill="#fff"/>`;
}
export const fishSvg = key => svgs.get(key) ?? (svgs.set(key, `<svg viewBox="-100 -76 160 152" aria-hidden="true">${fishParts(key)}</svg>`), svgs.get(key));

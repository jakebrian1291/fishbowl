import * as sfx from './sounds.js';
import { playSurge, SURGE_MS } from './water.js';
import { COLORS, EMOJI } from './teams.js';
import { FISH, FISH_KEYS, fishSvg, fishParts } from './fish.js';

const $ = s => document.querySelector(s);
const app = $('#app');
const HOST = location.pathname === '/host'; // the laptop's page; phones use /
document.body.classList.toggle('host', HOST);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('fishbowl.' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('fishbowl.' + k) : localStorage.setItem('fishbowl.' + k, JSON.stringify(v)); } catch {} },
};

const TEAMS = ['', '']; // safe to put in html; filled in from each update
const LOW = 15; // seconds left when it turns red
const ROUNDS = [
  ['Taboo', "Describe it with as many words as you like. Don't say the word, or any part of it."],
  ['Charades', 'Act it out. No talking, no sounds.'],
  ['Password', 'Say one word, and only one. Your team takes it from there.'],
];
ROUNDS.push(['Tiebreaker', "Taboo rules, one list each. The faster team wins."]); // only if the scores end level
const HINTS = ['no saying the word', 'no talking or sounds', 'one word only', 'Taboo rules, fastest wins'];
const roundName = () => S.tie ? S.tie.n > 1 ? `Tiebreaker ${S.tie.n}` : 'The scores are level' : `Round ${S.round + 1} of 3`;
const secs = ms => `${(Math.ceil(ms / 100) / 10).toFixed(1)} seconds`;
const result = x => x.ms !== null ? secs(x.ms) : `${x.got} of 10`;

let myFish = store.get('fish') ?? FISH_KEYS[Math.floor(Math.random() * FISH_KEYS.length)];

let taken = [], picked = false; // fish others have; whether I chose mine

let S = null;            // latest state from the server
let ws, seat = store.get('seat'), stop = false, tries = 0, pongTimer;
let startAt = 0, streak = 0, lastGuess = 0; // the countdown, and quick guesses in a row
let deadline = 0, lastTick = null;
let pick = 0;            // which of the laptop's addresses the QR code uses

/* ---------- connection ---------- */
function connect() {
  clearTimeout(connect.t);
  const sock = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  sock.onopen = () => {
    tries = 0;
    $('#offline').hidden = true;
    if (HOST) send({ t: 'screen' });
    else if (seat) send({ t: 'resume', token: seat.token });
  };
  sock.onmessage = e => {
    if (sock !== ws) return;
    const m = JSON.parse(e.data);
    clearTimeout(pongTimer);
    if (m.t === 'joined') {
      seat = { token: m.token };
      store.set('seat', seat);
    } else if (m.t === 'state') {
      if (tank && performance.now() < holdUntil) { waiting = [m.s, performance.now()]; return; }
      receive(m.s, performance.now());
    } else if (m.t === 'react') { if (tank && S?.turn?.vote == null) { tank.react(m.id, m.e); sfx.play('react'); }
    } else if (m.t === 'taken') {
      taken = m.fish;
      if (!S && !seat && !HOST) { swapFish(); render(); }
    } else if (m.t === 'gone') { forget(); if (m.msg) toast(m.msg); }
    else if (m.t === 'err') toast(m.msg);
  };
  sock.onclose = e => {
    if (sock !== ws) return;
    clearTimeout(pongTimer);
    if (e.code === 4000) { stop = true; $('#offline').textContent = 'This game is open in another tab. Reload to play here.'; }
    $('#offline').hidden = false;
    if (!stop) connect.t = setTimeout(connect, Math.min(5000, 400 * 2 ** tries++));
  };
}
function swapFish() { // the fish I had my eye on is gone: move to a free one
  if (!taken.includes(myFish)) return;
  const was = FISH[myFish]?.name, free = FISH_KEYS.filter(k => !taken.includes(k));
  myFish = free[Math.floor(Math.random() * Math.min(8, free.length))] ?? myFish;
  if (picked) toast(`Someone took the ${was}. You're now the ${FISH[myFish].name}.`);
  picked = false;
}
function receive(s, at) {
  const was = S;
  document.documentElement.classList.toggle('foul', !!s.turn?.vote);
  if (tank && was?.turn?.vote && !was.turn.vote.settled) {
    if (s.last?.how === 'foul' && s.phase !== 'turn') return verdict(was, s, at, s.last.vote);
    if (s.turn?.note && !s.turn.vote) return verdict(was, s, at, s.turn.note, false);
  }
  S = s;
  if (!HOST) {
    myFish = by(S.me).fish;
    taken = S.players.filter(p => p.id !== S.me).map(p => p.fish);
  }
  S.teams.forEach((t, i) => { TEAMS[i] = esc(t.name); document.documentElement.style.setProperty('--t' + i, t.color); });
  if (S.turn) { startAt = at + S.turn.lead; deadline = startAt + S.turn.ms; }
  if (tank) stage(was);
  if (was && S.fix && S.fix.n > (was.fix?.n ?? 0) && desk.hidden) toast(S.fix.text);
  render();
}
function send(m) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
  else toast('Still connecting. Try again in a second.');
}
// A phone that was locked can hold a dead socket that still looks open.
function check() {
  if (stop) return;
  if (ws.readyState > 1) return connect();
  if (ws.readyState !== 1) return;
  send({ t: 'ping' });
  clearTimeout(pongTimer);
  pongTimer = setTimeout(() => { const old = ws; connect(); old.close(); }, 4000);
}
setInterval(() => { if (!document.hidden) check(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); wake(); } });

function forget() {
  seat = S = null;
  document.documentElement.classList.remove('foul');
  store.set('seat', null);
  store.set('draft', null);
  render();
}

/* ---------- phone niceties ---------- */
let lock;
async function wake() {
  try { if (S && (!lock || lock.released)) lock = await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('pointerdown', () => {
  wake();
});
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3800);
}

/* ---------- the laptop's animations ---------- */
let tank = null, holdUntil = 0, waiting = null;
const inFlight = [0, 0]; // points whose paper is still on its way to the score
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// How close the end of the turn is, 0 to 1, once it's in the red.
function doom() {
  if (!S?.turn || S.turn.paused || S.turn.lead || S.turn.vote) return false;
  const ms = deadline - performance.now();
  return ms < LOW * 1000 && ms > 0 && 1 - ms / LOW / 1000;
}

// A guessed word flashes up under the text, then drops off the bottom of the
// screen, speeding up as it falls. A quick next guess drops the one before it.
const HOLD = 260, FALL = 520;
let flashed = null;
function flash(word) {
  if (!word) return;
  if (flashed && flashed.currentTime < HOLD) flashed.currentTime = HOLD;
  const el = document.createElement('b');
  el.textContent = word;
  el.style.fontSize = `min(${Math.min(11, 110 / word.length).toFixed(2)}vw, 16vh)`;
  $('#said').append(el);
  const side = Math.random() < .5 ? -1 : 1, drift = side * (1 + Math.random() * 3), turn = side * (4 + Math.random() * 7);
  const at = (x, y, deg, size) => `translate(-50%,-50%) translate(${x}vw,${y}vh) rotate(${deg}deg) scale(${size})`;
  const total = HOLD + FALL, still = at(0, 0, 0, 1);
  const move = flashed = el.animate(calm ? [{ opacity: 1, transform: still }, { opacity: 0, transform: still }] : [
    { offset: 0, opacity: 0, transform: at(0, 0, 0, .7), easing: 'cubic-bezier(.2,1.5,.4,1)' },
    { offset: 100 / total, opacity: 1, transform: still },
    { offset: HOLD / total, opacity: 1, transform: still, easing: 'cubic-bezier(.33,0,.67,.33)' }, // exactly t squared: gravity
    { offset: 1, opacity: 1, transform: at(drift, 50, turn, 1) },
  ], { duration: total, fill: 'forwards' });
  move.onfinish = () => el.remove();
}

function stage(was) {
  sfx.music(S.phase === 'lobby' || S.phase === 'teams');
  if (was) {
    const seen = new Set(was.players.map(p => p.id));
    S.players.filter(p => !seen.has(p.id)).forEach((p, i) => setTimeout(() => sfx.play('fish', p.fish), 350 + i * 300));
    if (S.phase === 'ready' && was.giverId !== S.giverId) setTimeout(() => { if (S.phase === 'ready' && $('#wave').hidden) sfx.play('fish', by(S.giverId).fish); }, 1500);
  }
  const T = S.turn, W = was?.turn;
  if (S.phase !== 'ready') { $('#wave').hidden = true; clearTimeout(roundTimer); root.classList.remove('draining'); tank.drain(0); } // never cover a live turn
  if (T?.lead > 3300 && !W && !calm) { tank.spotlight((T.lead - 3000) / 1000); sfx.play('spot'); setTimeout(() => sfx.play('fish', by(S?.giverId)?.fish ?? 'koi'), 500); }
  if (was && S.phase !== 'lobby' && S.phase !== 'teams') {
    let listDone = false;
    // Each new point is a finished list: fly it from the bowl to the score.
    for (const t of [0, 1]) {
      const gained = S.scores[t].reduce((a, b) => a + b, 0) - was.scores[t].reduce((a, b) => a + b, 0);
      if (gained < 0) inFlight[t] = 0;
      if (gained <= 0 || S.phase === 'over' || S.fix?.n !== was.fix?.n) continue;
      const box = document.querySelector(`.score [data-team="${t}"] b`)?.getBoundingClientRect();
      if (!box) continue;
      inFlight[t] += gained;
      sfx.play('list');
      listDone = true;
      tank.finish({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, () => {
        inFlight[t] = Math.max(0, inFlight[t] - gained);
        render();
        document.querySelector(`.score [data-team="${t}"]`)?.classList.add('scored');
        sfx.play('score');
      });
    }
    if (W && !W.vote && (T ? T.seq > W.seq && (T.got > W.got) : S.last?.how === 'cleared')) {
      const now = performance.now(); // guesses close together climb in pitch
      streak = now - lastGuess < 7000 ? streak + 1 : 0;
      lastGuess = now;
      tank.guessed(streak);
      flash(S.said);
      if (!listDone) sfx.play('guessed', Math.min(streak, 9));
      if (streak === 4 || streak > 4 && streak % 5 === 4) sfx.play('streak');
    }
    if (W?.lead > 0 && T && !T.lead) { streak = 0; lastGuess = 0; sfx.play('go'); }
    if (W && !T && S.last?.how === 'time' && W.size - W.done === 1) { tank.closeCall(); sfx.play('almost'); }
    else if (W && !T && (S.last?.how === 'time' || S.last?.how === 'stopped')) sfx.play('timeUp');
  } else inFlight.fill(0);

  if (W && T && T.got < W.got) $('#said').replaceChildren(); // undone
  if (T?.vote) {
    const near = T.vote.yes / Math.max(1, Math.ceil(T.vote.total / 2));
    if (!W?.vote) { tank.foul(); sfx.play('foul'); }
    else if (T.vote.yes > W.vote.yes) sfx.play('vote');
    tank.votes(near);
    sfx.dread(near, true);
  } else {
    sfx.dread(doom());
  }

  sfx.tense(!!T && !T.lead && !T.paused && !T.vote && S.listsLeft === 1 && doom() === false);
  if (S.phase === 'over') {
    tank.winner(S.winner);
    if (was && was.phase !== 'over') { countUp = performance.now(); sfx.play('win'); }
  }
  if (was && S.phase === 'ready' && (was.phase === 'teams' || S.round !== was.round || S.tie?.n !== was.tie?.n)) {
    clearTimeout(roundTimer);
    if (was.phase === 'teams' || calm) wave();
    else roundTimer = setTimeout(() => { // let the last point land, drain the old water, then the wave
      if (S?.phase !== 'ready') return;
      root.classList.add('draining');
      tank.drain(4.3);
      sfx.play('drain');
      roundTimer = setTimeout(() => { root.classList.remove('draining'); wave(); }, 2900);
    }, inFlight[0] + inFlight[1] ? 1700 : 300);
  }
  tank.update(S);
}

// The votes are in: hold the page while the shark takes its shot.
function verdict(was, s, at, tally, passed = true) {
  const v = was.turn.vote, hold = calm ? 1200 : passed ? 2500 : 2300;
  document.documentElement.classList.add('foul');
  S = { ...was, turn: { ...was.turn, vote: { ...v, yes: tally.yes, no: tally.no, total: tally.yes + tally.no, settled: true, passed } } };
  holdUntil = at + hold;
  waiting = [s, at];
  if (passed) tank.votes(1);
  tank.update(S);
  if (!calm) setTimeout(() => { if (passed) tank.strike(); else tank.letGo(); sfx.dread(false); sfx.play(passed ? 'chomp' : 'miss'); }, passed ? 450 : 250);
  render();
  setTimeout(() => { holdUntil = 0; const w = waiting; waiting = null; if (w) receive(...w); }, hold);
}

let waveEnd, roundTimer;
const root = document.documentElement;
function wave() {
  if (S?.phase !== 'ready' || calm) return;
  const w = $('#wave');
  w.querySelector('p').textContent = roundName();
  w.querySelector('h1').textContent = ROUNDS[S.round][0];
  w.querySelector('h2').textContent = ROUNDS[S.round][1];
  w.hidden = true; void w.offsetWidth; w.hidden = false;
  w.classList.toggle('plain', !playSurge(w.querySelector('canvas'), () => w.hidden));
  clearTimeout(waveEnd);
  waveEnd = setTimeout(() => { w.hidden = true; }, SURGE_MS);
  sfx.play('wave');
}

let countUp = 0;
function counting() { // final scores tick up from zero
  const k = calm || !countUp ? 1 : Math.min(1, (performance.now() - countUp - 700) / 1500);
  for (const el of document.querySelectorAll('[data-count]')) el.textContent = Math.round(el.dataset.count * Math.max(0, 1 - (1 - k) ** 3));
}
if (HOST) import('./tank.js').then(({ Tank }) => {
  $('#tank').hidden = false;
  tank = new Tank($('#tank'), $('#sea'), () => {
    const ms = S?.turn ? (S.turn.paused ? S.turn.ms : Math.min(S.turn.full, Math.max(0, deadline - performance.now()))) : 0;
    return { left: Math.min(1, ms / (S?.turn?.full ?? 1)), seconds: ms / 1000 };
  });
  tank.heard = () => sfx.play('splash');
  if (S) stage(null);
});

/* ---------- drawing ---------- */
function bowl(n) {
  const slips = Array.from({ length: Math.min(Math.ceil(n * .7), 42) }, (_, i) => {
    const row = Math.floor(i / 9), x = 96 + (i % 9) * 23 - (row % 2) * 10, y = 231 - row * 9;
    return `<rect x="${x}" y="${y}" width="27" height="9" rx="1" fill="${['#f3f6f1', '#cfe3dd', '#e6dcc4'][(i * 5) % 3]}" transform="rotate(${(i * 53) % 44 - 22} ${x + 13} ${y + 4})"/>`;
  }).join('');
  return `<svg class="bowl" viewBox="0 0 400 280" aria-hidden="true"><defs>
<clipPath id="in"><path d="M118 46C40 88 34 186 108 238q14 10 34 10h116q20 0 34-10C366 186 360 88 282 46Z"/></clipPath>
<linearGradient id="wt" x2="0" y2="1"><stop stop-color="#4fc3bf"/><stop offset=".55" stop-color="#1b8790"/><stop offset="1" stop-color="#0a4f5a"/></linearGradient></defs>
<ellipse cx="200" cy="256" rx="120" ry="9" fill="#021a1f" opacity=".5"/>
<g clip-path="url(#in)"><rect width="400" height="280" fill="#0d5c66" opacity=".55"/><rect y="96" width="400" height="184" fill="url(#wt)"/>
<path d="M120 96h36l-50 160H46ZM196 96h22l-8 160h-52Z" fill="#d6fffa" opacity=".09"/>${slips}
<g class="fish"><g transform="translate(205 150) scale(1.05)">${fishParts(myFish)}</g></g></g>
<ellipse clip-path="url(#in)" cx="200" cy="96" rx="139" ry="9" fill="#8fe6df" opacity=".45"/>
<path d="M118 46C40 88 34 186 108 238q14 10 34 10h116q20 0 34-10C366 186 360 88 282 46" fill="#fff" fill-opacity=".04" stroke="#c9f3ee" stroke-width="2.500"/>
<path d="M86 96q-26 44-6 92" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/><path d="M318 116q14 32 2 66" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".25"/>
<ellipse cx="200" cy="45" rx="84" ry="9" fill="#06333b" fill-opacity=".5" stroke="#c9f3ee" stroke-width="3"/></svg>`;
}

/* ---------- screens: lists of [section id, html] ---------- */
const by = id => S.players.find(p => p.id === id);
const total = t => S.scores[t].reduce((a, b) => a + b, 0) - (HOST ? inFlight[t] : 0);
const btn = (act, label, cls = '', arg = '') => `<button type="button" class="${cls}" data-act="${act}" data-arg="${esc(arg)}">${label}</button>`;
const scoreBar = () => `<div class="score">${[0, 1].map(t => `<div class="${S.team === t ? 'up' : ''}" data-team="${t}"><span>${TEAMS[t]}</span><b>${total(t)}</b></div>`).join('')}</div>`;
const reactions = () => HOST ? '' : `<div class="reacts" role="group" aria-label="Send a reaction to the big screen">${EMOJI.map((e, i) => `<button type="button" data-act="react" data-arg="${i}">${e}</button>`).join('')}</div>`;
const spot = key => `<div class="spot" data-bowl="${key}"></div>`;
const picker = () => `<div class="stack"><h2 id="pick">Pick your fish</h2><div class="picker" role="radiogroup" aria-labelledby="pick">${FISH_KEYS.map(k => {
  const gone = taken.includes(k);
  return `<button type="button" role="radio" aria-checked="${k === myFish}" data-act="fish" data-arg="${k}"${gone ? ' disabled' : ''}>${fishSvg(k)}<span>${gone ? 'Taken' : FISH[k].name}</span></button>`;
}).join('')}</div></div>`;
const badge = t => `<span class="badge t${t}">${TEAMS[t]}</span>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function home() {
  return [
    ['top', `<div class="mid">${bowl(27)}<h1>Fishbowl</h1></div>`],
    ['form', `<form id="join"><label for="name">Your name<input id="name" maxlength="16" autocomplete="given-name" enterkeyhint="go" value="${esc(store.get('name') ?? '')}"></label></form>`],
    ['fish', picker()],
    ['act', '<button class="main" form="join">Join the game</button>'],
  ];
}

function lobby() {
  const host = isHost(), waiting = S.players.filter(p => !p.ready), few = 4 - S.players.length;
  const mine = S.myWords;
  return [
    HOST ? ['qr', qr()] : ['form', mine
      ? `<div class="stack"><div class="row"><h2>Your words are in the bowl</h2>${btn('edit', 'Edit', 'quiet')}</div><ul class="chips">${mine.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>`
      : `<form id="words" class="stack"><h2>Write 10 nouns</h2><small>People, places or things everyone here would know.</small>
<ol class="words">${Array.from({ length: 10 }, (_, i) => `<li><span>${i + 1}</span><input id="w${i}" maxlength="40" aria-label="Word ${i + 1}" autocomplete="off" enterkeyhint="${i < 9 ? 'next' : 'done'}"></li>`).join('')}</ol>
<button class="main">Drop them in the bowl</button></form>`],
    HOST ? ['people', `${spot('main')}<h2 class="mid">${S.players.length ? `${plural(S.players.length, 'player')} in, ${S.players.length - waiting.length} ready` : 'Waiting for players'}</h2><ul class="crew">${S.players.map(p => `<li class="${p.on ? '' : 'off'}"><span>${esc(p.name)}</span><small>${!p.on ? 'Offline' : p.ready ? 'Ready' : 'Writing'}</small>${btn('kick', 'Remove', 'quiet', p.id)}</li>`).join('')}</ul>`]
      : ['people', `<div class="stack"><h2>${S.players.length ? plural(S.players.length, 'player') : 'Waiting for players'}</h2><ul class="people">${S.players.map(p => `<li class="${p.on ? '' : 'off'}"><span>${esc(p.name)}${p.id === S.me ? ' (you)' : ''}</span><small>${!p.on ? 'Offline' : p.ready ? 'Ready' : 'Writing'}</small>${host && p.id !== S.me ? btn('kick', 'Remove', 'quiet', p.id) : ''}</li>`).join('')}</ul></div>`],
    ['fish', HOST ? '' : picker()],
    ['mode', mode()],
    ['act', host
      ? `<div class="stack">${btn('split', 'Split into teams', waiting.length || few > 0 ? '' : 'main')}<small class="mid">${few > 0 ? S.players.length ? `You need ${few} more to play.` : 'You need at least 4 to play.' : waiting.length ? `Waiting for ${plural(waiting.length, 'player')} to finish writing.` : 'Everyone is ready.'}</small></div>`
      : `<p class="mid">${esc(by(S.hostId)?.name ?? 'The host')} will split the teams once everyone is ready.</p>`],
    ['foot', leave()],
  ];
}

// A team's name, or the box and colours to change it.
function teamHead(t, mine) {
  if (!mine) return `<h2>${TEAMS[t]}</h2>`;
  return `<div class="look"><input id="tn${t}" data-team="${t}" maxlength="16" value="${TEAMS[t]}" aria-label="Team name" autocomplete="off" enterkeyhint="done"><div class="sws">${Object.entries(COLORS).map(([k, hex]) => `<button type="button" class="sw" style="background:${hex}" data-act="color" data-arg="${t}${k}" aria-label="${k}" aria-pressed="${S.teams[t].key === k}"${S.teams[1 - t].key === k ? ' disabled' : ''}></button>`).join('')}</div></div>`;
}

function teams() {
  const host = isHost();
  return [
    ['top', `<h1>Teams</h1>${host ? '<p>Tap a player to switch their team. Tap a team name to change it.</p>' : `<p>You're on ${TEAMS[by(S.me).team]}. Give it a name and a color.</p>`}`],
    ['people', `<div class="teams">${[0, 1].map(t => `${HOST ? '<div>' + spot(t) : ''}<div class="team t${t}">${teamHead(t, host || by(S.me)?.team === t)}<ul>${S.players.filter(p => p.team === t).map(p => `<li>${host ? btn('move', esc(p.name), '', p.id) : esc(p.name)}</li>`).join('')}</ul></div>${HOST ? '</div>' : ''}`).join('')}</div>`],
    ['mode', mode()],
    ['act', host ? `<div class="stack">${btn('start', 'Start the game', 'main')}${btn('split', 'Shuffle again')}</div>` : '<p class="mid">Waiting for the host to start.</p>'],
    ['foot', leave()],
  ];
}

// What the team that's up has to do in a tiebreaker.
function target() {
  const r = S.tie.results[1 - S.team];
  if (!r) return S.turn ? "Set the time to beat." : `${TEAMS[S.team]} goes first. The clock counts up.`;
  return r.ms !== null ? `Beat ${secs(r.ms)} to win.` : `${TEAMS[1 - S.team]} got ${r.got} of 10. Beat that to win.`;
}

function recap(L) {
  if (L.tie) {
    const again = !S.tie.results[0] && !S.tie.results[1] ? ' Still level, so here are two new lists.' : '';
    return `<div><p>${L.how === 'foul' ? `The foul passed, ${L.vote?.yes} to ${L.vote?.no}, so the turn ended. ` : ''}<b>${esc(L.name)}</b> ${L.tie.ms !== null ? `finished ${TEAMS[L.team]}'s list in ${secs(L.tie.ms)}` : `got ${L.tie.got} of 10 for ${TEAMS[L.team]}`}.${again}</p></div>`;
  }
  const why = {
    foul: `The foul passed, ${L.vote?.yes} to ${L.vote?.no}, so the turn ended. `,
    cleared: `That's every list. ${ROUNDS[L.round][0]} is done. `,
  }[L.how] ?? '';
  const partial = L.how === 'time' && L.partial === 9 ? ' <b>One word short!</b> That list goes back in.' : L.partial ? ` They got ${L.partial} of 10 on ${L.lists ? 'the next one' : 'theirs'}, so that list goes back in.` : '';
  return `<div><p>${why}<b>${esc(L.name)}</b> finished ${plural(L.lists, 'list')} for ${TEAMS[L.team]}.${partial}</p></div>`;
}

// During play the laptop shows a bowl for each team, either side of the page.
// While they're up, the clue giver's fish leaves its bowl for this gap.
const nook = () => HOST ? '<div data-nook></div>' : '';
const bowls = () => HOST ? [['b0', spot(0)], ['b1', spot(1)]] : [];

function ready() {
  const g = by(S.giverId), mine = g.id === S.me, host = isHost(), L = S.last;
  const fresh = S.listsLeft === S.listsAll, off = S.players.filter(p => !p.on);
  return [
    ['top', scoreBar()],
    ['last', L ? recap(L) : ''],
    ...bowls(),
    ['rule', `<div class="slip"><small>${roundName()}${S.hardcore && !S.tie ? ', hardcore' : ''}</small><h1>${ROUNDS[S.round][0]}</h1><p>${ROUNDS[S.round][1]}</p>${HOST || S.tie ? '' : '<small>Finish a whole list for 1 point.</small>'}</div>`],
    ['who', `<div class="stack mid"><h2>${mine ? "You're giving the clues" : `${esc(g.name)} is up`}</h2><p>${badge(S.team)} ${mine ? 'Face your team and hide your screen.' : !g.on ? `Waiting for ${esc(g.name)} to open their phone.` : HOST ? `Grab your phone, ${esc(g.name)}.` : by(S.me).team === S.team ? 'Get ready to guess.' : 'Listen for broken rules.'}</p><small>${S.tie ? target() : fresh ? `All ${plural(S.listsLeft, 'list')} are in the bowl.` : `${plural(S.listsLeft, 'list')} left in the bowl.`}</small></div>`],
    ['react', mine ? '' : reactions()],
    ['act', mine ? btn('go', S.tie ? 'Start my list' : `Start my ${S.turnMs / 1000} seconds`, 'main got') : ''],
    ['host', host ? `<div class="stack">${mine ? '' : btn('skip', `${esc(g.name)} can't play? Pick someone else`, 'quiet')}${off.length ? `<ul class="people">${off.map(p => `<li class="off"><span>${esc(p.name)}</span><small>Offline</small>${btn('kick', 'Remove', 'quiet', p.id)}</li>`).join('')}</ul>` : ''}${HOST ? '' : `<div class="ctl">${override()}</div>`}</div>` : ''],
    ['foot', leave()],
  ];
}

const override = () => !HOST && isHost() ? btn('desk', 'Override', 'quiet') : '';
const controls = () => {
  const mine = S.giverId === S.me;
  const guessing = !mine && by(S.me)?.team === S.team;
  return `<div class="ctl">${mine && S.turn.canAsk ? btn('ask', 'What is this?', 'quiet') : ''}${isHost() || mine || guessing ? btn('pause', 'Pause', 'quiet') : ''}${override()}${mine ? btn('endturn', 'End my turn', 'quiet') : ''}</div>`;
};

function voting(clock) {
  const v = S.turn.vote, g = by(S.giverId), mine = g.id === S.me;
  const missing = v.settled ? '' : `Waiting for ${esc(v.waiting.join(', '))}.`;
  return [
    clock,
    ['who', `<div class="stack mid"><h1>${!v.settled ? 'Foul called' : v.passed ? 'Foul!' : 'No foul'}</h1><p>${v.settled ? v.passed ? `${esc(g.name)}'s turn is over.` : `${esc(g.name)} got away with it.` : `${v.by === S.me ? 'You think' : `${esc(by(v.by)?.name ?? 'Someone')} thinks`} ${mine ? 'you' : esc(g.name)} broke a rule. The clock is stopped.`}</p></div>`],
    HOST ? ['tally', `<div class="mid"><div class="pips votes">${Array.from({ length: v.total }, (_, i) => `<i class="${i < v.yes ? 'yes' : i < v.yes + v.no ? 'no' : ''}"></i>`).join('')}</div><p>${v.yes} foul, ${v.no} no foul. ${missing}</p><p><small>${v.settled ? v.passed ? 'The vote passed.' : "The vote didn't pass." : `Passes with half the votes or more, if one is from ${TEAMS[S.team]}.`}</small></p></div>`]
      : ['tally', `<div class="slip mid"><h2>${v.yes} foul, ${v.no} no foul</h2><p>${missing}</p><small>Passes with half the votes or more, if one is from ${TEAMS[S.team]}.</small></div>`],
    ['act', v.can ? `<div class="stack">${btn('vote', 'Foul. End the turn', 'main', 'yes')}${btn('vote', 'No foul. Keep going', '', 'no')}</div>`
      : HOST ? (v.settled ? '' : '<p class="mid">Vote on your phones.</p>')
      : mine ? "<p class=\"mid\">You can't vote on your own foul.</p>"
      : v.mine === null ? '<p class="mid">Waiting for the vote.</p>' : `<p class="mid">You voted ${v.mine ? 'foul' : 'no foul'}.</p>`],
    ['ctl', v.settled ? '' : `<div class="ctl">${isHost() && v.yes + v.no > 1 ? btn('closevote', 'Someone missing? Count the votes now', 'quiet') : ''}${override()}</div>`],
  ];
}

// "What is this?": the clue giver asked whoever wrote the word.
function asking(clock) {
  const h = S.turn.help, g = esc(by(S.giverId).name);
  if (h.role === 'giver') return [
    clock,
    ['who', `<div class="slip mid"><h2>${esc(h.word)}</h2>${h.text ? `<p class="meaning">${esc(h.text)}</p><small>From ${esc(h.name)}. Only you can see this.</small>` : `<p>Asked ${esc(h.name)} what this means. The clock is stopped.</p>`}</div>`],
    ['act', h.text ? btn('resume_turn', 'Resume', 'main got') : `<div class="mid">${btn('resume_turn', 'Resume without an answer', 'quiet')}</div>`],
  ];
  if (h.role === 'author') return [
    clock,
    ['who', `<div class="stack mid"><h2>${h.sent ? `Sent to ${g}` : `${g} doesn't know what this is`}</h2><p>${h.sent ? 'The clock starts again when they tap Resume.' : `You wrote it, so explain it here. It goes only to ${g}'s phone. Don't say it out loud.`}</p></div>`],
    ['explain', h.sent ? '' : `<form id="explain" class="slip stack" autocomplete="off"><label for="meaning"><b class="asked">${esc(h.word)}</b></label><input id="meaning" maxlength="140" enterkeyhint="send" placeholder="It's a kind of…">${`<button class="main">Send to ${g}</button>`}</form>`],
    ['act', isHost() ? `<div class="mid">${btn('resume_turn', 'Resume without an answer', 'quiet')}</div>` : ''],
  ];
  return [
    HOST ? ['top', scoreBar()] : ['top', ''], ...bowls(), clock,
    ['who', `<div class="stack mid">${nook()}<h1>Paused</h1><p>${h.sent ? `${g} has the answer and can resume.` : `${g} is asking what a word means.${HOST ? ' Check your phones: you may have written it.' : ''}`}</p></div>`],
    ['act', isHost() ? `<div class="mid">${btn('resume_turn', 'Resume', 'quiet')}</div>` : ''],
  ];
}

function paused(clock) {
  if (S.turn.help) return asking(clock);
  const g = by(S.giverId), mine = g.id === S.me, guessing = !mine && by(S.me)?.team === S.team, can = mine || isHost() || guessing && !S.turn.note;
  const added = S.turn.added > 0 ? `${S.turn.added} seconds added this turn. ` : '';
  return [
    HOST ? ['top', scoreBar()] : ['top', ''], ...bowls(), clock,
    ['who', `<div class="stack mid">${nook()}<h1>Paused</h1><p>${S.turn.note?.dropped ? 'The host threw out the foul. ' : S.turn.note ? `The foul didn't pass: ${S.turn.note.yes} foul, ${S.turn.note.no} no foul${S.turn.note.yes >= S.turn.note.no ? `, but none from ${TEAMS[S.team]}` : ''}. ` : ''}${added}${mine ? 'Your time starts again when you tap Resume.' : HOST ? `Resume here, or on ${esc(g.name)}'s phone.` : can ? `You or ${esc(g.name)} can resume.` : `Waiting for ${esc(g.name)} to resume.`}</p></div>`],
    ['act', can ? btn('resume_turn', 'Resume', 'main got') : ''],
    ['ctl', `<div class="ctl">${override()}${mine ? btn('endturn', 'End my turn', 'quiet') : ''}</div>`],
  ];
}

function turn() {
  const g = by(S.giverId), mine = g.id === S.me, ours = by(S.me)?.team === S.team;
  const clock = ['clock', '<div class="stack"><div class="clock" role="timer"></div><div class="bar"><i></i></div></div>'];
  if (S.turn.lead > 0) return [
    ...(HOST ? [['top', scoreBar()]] : []), ...bowls(),
    ['count', '<div class="count" role="timer"></div>'],
    ['who', `<div class="stack mid">${nook()}<h2>${mine ? 'Get ready' : `${esc(g.name)} is giving clues to ${TEAMS[S.team]}`}</h2><p>${ROUNDS[S.round][0]}: ${HINTS[S.round]}${mine ? '. Hide your screen.' : '.'}</p></div>`],
  ];
  if (S.turn.vote) return voting(clock);
  if (S.turn.paused) return paused(clock);
  if (HOST) return [
    ['top', scoreBar()], ...bowls(), clock,
    ['who', `<div class="mid">${nook()}<h2>${esc(g.name)} is giving clues to ${TEAMS[S.team]}</h2><p>${ROUNDS[S.round][0]}: ${HINTS[S.round]}</p></div>`],
    ['list', `<div class="mid"><div class="pips">${Array.from({ length: S.turn.size }, (_, i) => `<i class="${i < S.turn.done ? 'on' : ''}"></i>`).join('')}</div><p>${S.turn.done} of ${S.turn.size} on this list. ${S.tie ? target() : S.listsLeft === 1 ? '<span class="lastlist">This is the last list.</span>' : `${plural(S.listsLeft, 'list')} left in the bowl.`}</p></div>`],
    ['ctl', controls()],
  ];
  if (mine) return [
    clock,
    ['list', `<p class="row"><b>${S.tie ? target() : `List ${S.turn.lists + 1}`}</b><span>${S.turn.done} of ${S.turn.size} guessed</span></p>`],
    ['done', S.turn.lists && !S.turn.done ? `<div class="listdone" role="status"><b>List ${S.turn.lists} finished!</b><span>+1 point. Next list:</span></div>` : ''],
    ['word', `<div class="slip word">${esc(S.turn.word)}</div>`],
    ['act', btn('got', 'Got it', 'main got')],
    ['foot', `<div class="row"><small>${ROUNDS[S.round][0]}. ${S.tie ? 'Fastest list wins.' : `${plural(S.turn.lists, 'list')} finished, ${S.listsLeft} left.`}</small>${S.turn.got ? btn('undo', 'Undo last', 'quiet') : ''}</div>`],
    ['ctl', controls()],
  ];
  return [
    ['top', scoreBar()], clock,
    ['who', `<div class="stack mid"><h2>${ours ? 'Guess out loud!' : HOST ? `${TEAMS[S.team]} is guessing` : `Listen in. ${TEAMS[S.team]} is guessing.`}</h2><p>${esc(g.name)} is giving clues. ${ROUNDS[S.round][0]}: ${HINTS[S.round]}.</p></div>`],
    ['word', `<div class="mid">${bowl(S.left)}<h2>${S.turn.done} of ${S.turn.size} on this list</h2><p>${S.tie ? target() : `${plural(S.turn.lists, 'list')} finished this turn, ${S.listsLeft} left in the bowl`}</p></div>`],
    ['act', HOST ? '' : S.turn.called ? '<p class="mid">You already called a foul this turn.</p>' : btn('foul', 'Call a foul')],
    ['react', reactions()],
    ['ctl', controls()],
  ];
}

function over() {
  const [a, b] = [total(0), total(1)], win = S.winner;
  const best = Math.max(...S.players.map(p => p.points)), stars = S.players.filter(p => p.points === best).map(p => esc(p.name));
  return [
    ['top', `<div class="mid">${HOST ? '' : bowl(0)}<h1>${win === null ? "It's a tie" : `${TEAMS[win]} wins!`}</h1></div>`],
    ['final', HOST ? `<div class="final">${[a, b].map((n, t) => `<div><b data-count="${n}">0</b><span>${TEAMS[t]}</span></div>`).join('')}</div>` : ''],
    ['table', `<div class="slip"><table><tr><th scope="col">Round</th>${TEAMS.map(t => `<th scope="col">${t}</th>`).join('')}</tr>${ROUNDS.slice(0, 3).map((r, i) => `<tr><th scope="row">${r[0]}</th><td>${S.scores[0][i]}</td><td>${S.scores[1][i]}</td></tr>`).join('')}${S.scores[0][3] || S.scores[1][3] ? `<tr><th scope="row">Host changes</th>${[0, 1].map(t => `<td>${S.scores[t][3] > 0 ? '+' : ''}${S.scores[t][3]}</td>`).join('')}</tr>` : ''}<tr><th scope="row">Total</th><th>${a}</th><th>${b}</th></tr>${S.tie ? `<tr><th scope="row">Tiebreaker</th>${S.tie.results.map((x, t) => t === win ? `<th>${result(x)}</th>` : `<td>${result(x)}</td>`).join('')}</tr>` : ''}</table></div>`],
    ['who', best ? `<p class="mid">Best clue giver: <b>${stars.join(' and ')}</b>, with ${plural(best, 'list')}.</p>` : ''],
    ['react', reactions()],
    ['ctl', override() ? `<div class="ctl">${override()}</div>` : ''],
    ['act', isHost() ? `<div class="stack">${win === null ? btn('tiebreak', 'Play a tiebreaker', 'main') : ''}${btn('again', 'Play again with new words', win === null ? '' : 'main')}</div>` : '<p class="mid">The host can start another game.</p>'],
    ['foot', leave()],
  ];
}
const MIX = "Everyone's words are mixed into new random lists every round.";
const mode = () => isHost()
  ? `<button type="button" class="mode" role="switch" aria-checked="${S.hardcore}" data-act="hardcore"><span><b>Hardcore mode</b><small>${MIX}</small></span><i></i></button>`
  : S.hardcore ? `<p class="mid"><b>Hardcore mode is on.</b> ${MIX}</p>` : '';
const isHost = () => HOST || S.me === S.hostId;
const leave = () => `<div class="mid">${!HOST ? btn('leave', 'Leave game', 'quiet')
  : S.phase === 'lobby' ? '' : `${S.phase === 'over' ? '' : btn('restart', 'Restart from the lobby', 'quiet')}${S.join[pick] ? `<p><small>Joining late or got disconnected? Go to ${esc(S.join[pick])}</small></p>` : ''}`}</div>`;

function qr() {
  if (!S.join.length) return `<div class="slip"><h2>No Wi-Fi found</h2><p>Connect this laptop to Wi-Fi, then reload this page.</p></div>`;
  pick %= S.join.length;
  const at = esc(S.join[pick]);
  return `<div class="slip qr mid"><h1>Scan to join</h1><img src="/qr.svg?a=${encodeURIComponent(S.join[pick])}" alt="QR code for ${at}"><p>Same Wi&#8209;Fi as this laptop.<br>Or type <b>${at}</b></p>${S.join.length > 1 ? btn('address', "Phones can't connect? Try another address", 'quiet') : ''}</div>`;
}

// Only sections whose html changed are replaced, so typing is never interrupted.
let screen = '';
function render() {
  const name = S ? S.phase : 'home';
  if (HOST && !S) { app.innerHTML = '<p class="mid">Starting…</p>'; return; }
  const parts = S ? { lobby, teams, ready, turn, over }[S.phase]() : home();
  if (name !== screen) { app.replaceChildren(); app.className = 'at-' + name + (name === 'turn' ? ' playing' : ''); screen = name; scrollTo(0, 0); lastTick = null; }
  const ids = parts.map(p => 's-' + p[0]);
  for (const el of [...app.children]) if (!ids.includes(el.id)) el.remove();
  parts.forEach(([id, html], i) => {
    let el = document.getElementById('s-' + id);
    if (!el) { el = document.createElement('section'); el.id = 's-' + id; }
    if (app.children[i] !== el) app.insertBefore(el, app.children[i] ?? null);
    if (el.src === html) return;
    const at = el.querySelector('.picker')?.scrollTop;
    const was = document.activeElement, typing = was?.matches('input') && el.contains(was) && { id: was.id, value: was.value, at: was.selectionStart };
    el.src = html; el.innerHTML = html;
    const box = typing && document.getElementById(typing.id);
    if (box) { box.value = typing.value; box.focus(); box.setSelectionRange(typing.at, typing.at); }
    if (id === 'act') { const kind = el.querySelector('[data-act]')?.dataset.act; if (kind !== el.kind) { el.kind = kind; el.since = performance.now(); } }
    if (at) el.querySelector('.picker').scrollTop = at;
    if (id === 'form' && $('#words')) (store.get('draft') ?? []).forEach((w, j) => { if ($('#w' + j)) $('#w' + j).value = w; });
  });
  drawDesk();
  tick();
}

function tick() {
  if (HOST && S?.phase === 'over') counting();
  const n = $('.count');
  if (n && S?.turn) {
    const left = Math.max(1, Math.ceil((startAt - performance.now()) / 1000)), name = left > 3;
    const text = name ? by(S.giverId).name : String(left);
    n.classList.toggle('name', name);
    if (n.textContent !== text) {
      n.textContent = text;
      n.classList.remove('beat'); void n.offsetWidth; n.classList.add('beat');
      if (!name) sfx.play('count');
    }
  }
  const c = $('.clock');
  if (!c || !S?.turn) return;
  const ms = S.turn.paused ? S.turn.ms : Math.max(0, deadline - performance.now()), s = Math.ceil(ms / 1000);
  $('.bar i').style.transform = `scaleX(${ms / S.turn.full})`;
  if (s === lastTick) return;
  if (HOST && lastTick !== null && s < lastTick && !S.turn.paused && s <= 5 && s > 0) sfx.play('tick');
  if (HOST && !S.turn.paused) {
    if (lastTick !== null && lastTick > LOW && s <= LOW) sfx.play('doom');
    if (doom() !== false) sfx.dread(doom());
  }
  lastTick = s;
  c.textContent = S.turn.up === null ? s : Math.max(0, Math.round(S.turn.up / 1000) - s); // a tiebreaker's first list counts up
  app.classList.toggle('low', s <= LOW);
}
setInterval(tick, 100);

/* ---------- TV mode: full screen, everything sized to the TV ---------- */
// The page is laid out as if the screen were 1200 x 675 and scaled up to fit,
// so it reads the same from the couch on any TV.
async function tvMode() {
  const b = $('#tv'), root = document.documentElement;
  const css = (await (await fetch('/style.css')).text()).replace(/@media\([^)]*\)|(-?[\d.]+)px/g, (all, n) => n === undefined ? all : `calc(var(--u)*${n})`);
  const sheet = document.createElement('style');
  sheet.textContent = `:root{--u:min(100vw/1200,100vh/675)}\n${css}`;
  const set = on => {
    if (on) document.head.append(sheet); else sheet.remove();
    root.classList.toggle('tv', on);
    b.textContent = on ? 'Exit TV mode' : 'TV mode';
  };
  const full = () => document.fullscreenElement ?? document.webkitFullscreenElement;
  b.addEventListener('click', async () => {
    const on = !root.classList.contains('tv');
    set(on);
    try {
      if (on) await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.());
      else if (full()) await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen());
    } catch {} // still sized for the TV, just not full screen
  });
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { if (!full()) set(false); });
  let idle; // the pointer and buttons get out of the way
  const stir = () => { root.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => root.classList.add('idle'), 3500); };
  document.addEventListener('pointermove', stir);
  document.addEventListener('pointerdown', stir);
  stir();
}

/* ---------- the laptop's sound button ---------- */
if (HOST) {
  const b = $('#sound');
  const label = () => { b.textContent = sfx.ready() && !sfx.muted ? 'Sound on' : 'Turn on sound'; };
  $('#tools').hidden = false;
  tvMode();
  // With this page open in two tabs, only the one you last turned on plays.
  const tabs = window.BroadcastChannel && new BroadcastChannel('fishbowl-sound');
  const claim = () => tabs?.postMessage('mine');
  if (tabs) tabs.onmessage = () => { sfx.setMuted(true); label(); };
  sfx.setMuted(store.get('muted') === true);
  label();
  b.addEventListener('click', async e => {
    e.stopPropagation();
    const turnOn = !sfx.ready() || sfx.muted;
    sfx.setMuted(!turnOn);
    store.set('muted', !turnOn);
    if (turnOn) { await sfx.unlock(); claim(); sfx.play('splash'); }
    label();
  });
  document.addEventListener('click', async () => { if (!sfx.muted && !sfx.ready()) { await sfx.unlock(); claim(); label(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sfx.wake(); });
  setInterval(label, 1000);
}

/* ---------- the host's override menu ---------- */
const desk = $('#desk');
let deskRound = 0, deskSeen = 0; // the tab on show, and the round it was opened in
const inPlay = () => S && isHost() && !!S.desk;
function openDesk() {
  if (!inPlay()) return;
  if (S.phase === 'turn' && !S.turn.paused && !S.turn.lead) send({ t: 'pause' });
  deskRound = Math.min(S.round, 2); deskSeen = S.round;
  desk.hidden = false; desk.src = ''; desk.scrollTop = 0;
  drawDesk();
}
function closeDesk() { desk.hidden = true; }

function drawDesk() {
  if (HOST) $('#fix').hidden = !inPlay();
  if (desk.hidden) return;
  if (!inPlay()) return closeDesk();
  if (deskSeen !== S.round) { deskSeen = S.round; deskRound = Math.min(S.round, 2); }
  const T = S.turn, sum = t => S.scores[t].reduce((a, b) => a + b, 0), live = deskRound === S.round && S.phase !== 'over';
  const pick = (act, arg, label, on, cls = '') => `<button type="button" data-act="${act}" data-arg="${arg}" class="${cls}" aria-pressed="${on}">${label}</button>`;
  const about = l => l.team !== null ? `Finished${l.by ? ` by ${esc(l.by)}` : ''}` : l.now ? `Being guessed now, ${T.done} of ${T.size}` : l.tried ? `Last tried by ${esc(l.tried.name)}, ${l.tried.got} of 10` : l.n ? 'Not finished' : 'Not drawn yet';
  const html = `<div class="deskin">
<header class="row"><h2>Override</h2>${btn('close', 'Done', 'quiet')}</header>
${T ? `<section><h3>This turn</h3>${T.paused ? '<p>The clock is stopped. Tap Done, then Resume.</p>' : ''}<div class="add">${[-10, 10, 30, 60].map(n => btn('fix_time', `${n > 0 ? '+' : '−'}${Math.abs(n)}s`, '', n)).join('')}</div>${T.vote ? btn('fix_foul', 'Throw out this foul', '') : ''}${btn('fix_end', `End ${esc(by(S.giverId).name)}'s turn`, '')}</section>` : ''}
<section><h3>Score</h3>${[0, 1].map(t => `<div class="step t${t}"><b>${TEAMS[t]}</b>${btn('fix_score', '−', '', `${t}-1`)}<output>${sum(t)}</output>${btn('fix_score', '+', '', `${t}1`)}</div>`).join('')}</section>
<section><h3>Lists</h3>${S.round ? `<div class="seg">${S.desk.map((_, r) => pick('tab', r, ROUNDS[r][0], r === deskRound)).join('')}</div>` : `<p>${ROUNDS[0][0]}</p>`}
<ul>${S.desk[deskRound].map(l => `<li><p><b>${l.n ? `List ${l.n}` : 'New list'}</b><small>${about(l)}</small></p><div class="seg">${[0, 1].map(t => pick('fix_list', `${l.i}:${t}`, TEAMS[t], l.team === t, 't' + t)).join('')}${live ? pick('fix_list', `${l.i}:x`, 'In the bowl', l.team === null) : ''}</div></li>`).join('')}</ul></section>
${S.phase === 'ready' ? `<section><h3>Players</h3><ul>${S.players.map(p => `<li class="who"><p><b>${esc(p.name)}</b><small>${TEAMS[p.team]}</small></p>${p.id === S.giverId ? '<span>Up next</span>' : btn('fix_next', 'Goes next', 'quiet', p.id)}${btn('fix_switch', 'Switch team', 'quiet', p.id)}</li>`).join('')}</ul></section>` : T ? '<section><h3>Players</h3><p>Between turns you can pick who goes next and switch teams.</p></section>' : ''}
${S.phase === 'over' || S.tie ? '' : `<section><h3>Turn length</h3><p>${T ? 'Starts with the next turn.' : 'Starts now.'}</p><div class="seg">${[30, 45, 60, 90, 120].map(n => pick('fix_length', n, `${n}s`, S.turnMs === n * 1000)).join('')}</div></section>`}
</div>`;
  if (html === desk.src) return;
  const top = desk.scrollTop;
  desk.src = desk.innerHTML = html;
  desk.scrollTop = top;
}
desk.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return e.target === desk && closeDesk();
  const { act, arg } = b.dataset;
  if (act === 'close') return closeDesk();
  if (act === 'tab') { deskRound = +arg; return drawDesk(); }
  if (act === 'fix_list') {
    const [i, t] = arg.split(':'), team = t === 'x' ? null : +t, l = S.desk[deskRound].find(x => x.i === +i);
    if (l.team === team) return;
    if (l.team === null && !S.tie && S.listsLeft === 1 && !sure(b, 'Ends the round. Sure?')) return;
    return send({ t: act, round: deskRound, i: +i, team });
  }
  if (act === 'fix_end' && !sure(b, 'Tap again to end it')) return;
  if (act === 'fix_score') return send({ t: act, team: +arg[0], by: +arg.slice(1) });
  if (act === 'fix_time' || act === 'fix_length') return send({ t: act, s: +arg });
  send({ t: act, id: arg });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDesk(); });
if (HOST) $('#fix').addEventListener('click', openDesk);

/* ---------- input ---------- */
const readWords = () => Array.from({ length: 10 }, (_, i) => $('#w' + i).value);
let armed, lastGot = 0;
// First tap asks, second tap does it.
function sure(b, text) {
  if (armed === b) { clearTimeout(b.t); b.textContent = b.dataset.label; armed = null; return true; }
  armed = b;
  const old = b.dataset.label = b.textContent;
  b.textContent = text;
  b.t = setTimeout(() => { if (armed === b) armed = null; b.textContent = old; }, 2500);
  return false;
}
app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, arg } = b.dataset;
  // Buttons swap places when a vote or pause starts, so ignore a stray second
  // tap, and count a double tap on Got it once.
  const now = performance.now();
  if (['vote', 'foul', 'got', 'go', 'resume_turn'].includes(act) && now - (b.closest('section').since ?? 0) < 700) return;
  if (act === 'got') { if (now - lastGot < 250) return; lastGot = now; }
  const ask = { leave: 'Tap again to leave', kick: 'Sure?', restart: 'Click again to end this game', endturn: 'Tap again to end your turn', closevote: 'Tap again to count now' }[act];
  if (ask && !sure(b, ask)) return;
  if (act === 'desk') return openDesk();
  if (act === 'fish') {
    store.set('fish', arg);
    if (S) return send({ t: act, fish: arg });
    myFish = arg;
    picked = true;
    return render();
  }
  if (act === 'color') return send({ t: 'team', team: +arg[0], color: arg.slice(1) });
  if (act === 'react') {
    if (now - (b.at ?? -999) < 350) return;
    b.at = now;
    b.classList.remove('sent'); void b.offsetWidth; b.classList.add('sent');
    return send({ t: act, e: +arg });
  }
  if (act === 'vote') return send({ t: act, yes: arg === 'yes' });
  if (act === 'address') { pick++; return render(); }
  if (act === 'hardcore') return send({ t: act, on: !S.hardcore });
  if (act === 'edit') store.set('draft', S.myWords);
  if (act === 'got' || act === 'undo') return send({ t: act, seq: S.turn.seq });
  send({ t: act, id: arg });
  if (act === 'leave') forget();
});
app.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'words') return send({ t: 'words', words: readWords() });
  if (e.target.id === 'explain') return send({ t: 'explain', text: $('#meaning').value });
  const name = $('#name').value.trim();
  if (!name) { $('#name').focus(); return toast('Type your name first.'); }
  store.set('name', name);
  store.set('draft', null);
  send({ t: 'join', name, fish: myFish });
});
app.addEventListener('input', e => { if (e.target.closest('#words')) store.set('draft', readWords()); });
app.addEventListener('change', e => { if (e.target.dataset.team) send({ t: 'team', team: +e.target.dataset.team, name: e.target.value }); });
app.addEventListener('focusin', e => { if (e.target.dataset.team) e.target.select(); });
app.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.dataset.team) return e.target.blur();
  const i = e.target.id.match(/^w(\d)$/)?.[1];
  if (i && i < 9) { e.preventDefault(); $('#w' + (+i + 1)).focus(); }
});

if (HOST || !seat) render();
else app.innerHTML = '<p class="mid">Getting back to your game…</p>';
connect();

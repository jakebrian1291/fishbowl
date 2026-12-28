import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { EMOJI } from './public/teams.js';
import { Room, GameError, SCREEN } from './game.js';

const PORT = Number(process.env.PORT) || 3000;
const LEAD_MS = Number(process.env.LEAD_MS ?? 4900);
const TURN_MS = (Number(process.env.TURN_SECONDS) || 60) * 1000;
const HOST_GRACE_MS = 30_000;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],      // phones
  '/host': ['index.html', 'text/html; charset=utf-8'],  // the laptop
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/fish.js': ['fish.js', 'text/javascript; charset=utf-8'],
  '/sounds.js': ['sounds.js', 'text/javascript; charset=utf-8'],
  '/teams.js': ['teams.js', 'text/javascript; charset=utf-8'],
  '/water.js': ['water.js', 'text/javascript; charset=utf-8'],
  '/tank.js': ['tank.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.png': ['icon.png', 'image/png'],
};

const server = http.createServer(async (req, res) => {
  const send = (status, type, body) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(body);
  };
  try {
    const [path, query] = req.url.split('?');
    if (path === '/qr.svg') {
      const address = new URLSearchParams(query).get('a') ?? '';
      if (!/^[\w.-]{1,80}(:\d{1,5})?$/.test(address)) return send(400, 'text/plain', 'Bad address');
      // Online, the public address is served over HTTPS; on home Wi-Fi it stays HTTP.
      const scheme = address === publicHost() ? 'https' : 'http';
      return send(200, 'image/svg+xml', await QRCode.toString(`${scheme}://${address}/`, { type: 'svg', margin: 1 }));
    }
    const file = FILES[path];
    if (!file) return send(404, 'text/plain', 'Not found');
    send(200, file[1], await readFile(new URL(`./public/${file[0]}`, import.meta.url)));
  } catch (e) {
    console.error(e);
    send(500, 'text/plain', 'Something went wrong');
  }
});

// Addresses phones can use, likeliest first: ordinary home Wi-Fi ranges on
// the Mac's built-in network ports, then anything else (VPNs, virtual machines).
// Hosted online (Render sets RENDER_EXTERNAL_URL), phones join through the public
// address instead of this machine's own network addresses.
function publicHost() {
  try { return new URL(process.env.RENDER_EXTERNAL_URL).host || null; } catch { return null; }
}

function addresses() {
  const online = publicHost();
  if (online) return [online];
  const found = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const home = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      found.push({ at: `${a.address}:${PORT}`, rank: (home ? 0 : 2) + (/^(en|eth|wl)/.test(name) ? 0 : 1) });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map(f => f.at);
}

/* ---------- one game, any number of phones and laptop screens ---------- */
const g = new Room(TURN_MS, LEAD_MS);
const phones = new Map(); // player id -> socket
const screens = new Set();
let turnTimer, hostTimer;

const tell = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

// People still on the join screen need to know which fish are gone.
const waitingRoom = () => ({ t: 'taken', fish: g.taken() });

function broadcast() {
  for (const [id, ws] of phones) {
    if (g.player(id)) tell(ws, { t: 'state', s: g.view(id) });
    else { phones.delete(id); ws.id = null; tell(ws, { t: 'gone', msg: 'You were removed from the game.' }); }
  }
  for (const ws of wss.clients) if (!ws.id && !screens.has(ws)) tell(ws, waitingRoom());
  if (!screens.size) return;
  const s = { ...g.view(SCREEN), join: addresses() };
  for (const ws of screens) tell(ws, { t: 'state', s });
}

let leadTimer;
function syncTimer() {
  clearTimeout(turnTimer);
  clearTimeout(leadTimer);
  if (g.phase !== 'turn') return;
  const { paused, startsAt, endsAt } = g.turn; // a foul vote pauses it too, with no time limit
  const lead = startsAt - Date.now(); // the first word goes out when the countdown ends
  if (lead > 0) leadTimer = setTimeout(broadcast, lead + 3);
  if (!paused) turnTimer = setTimeout(() => { g.endTurn(); broadcast(); }, Math.max(0, endsAt - Date.now()));
}

// If the lead player's phone stays gone, someone else gets the controls.
function watchHost() {
  clearTimeout(hostTimer);
  if (!g.hostId || g.player(g.hostId)?.on) return;
  hostTimer = setTimeout(() => { g.passHost(); broadcast(); }, HOST_GRACE_MS);
}

function sit(ws, p) {
  const old = phones.get(p.id);
  if (old && old !== ws) { old.id = null; old.close(4000, 'opened elsewhere'); }
  phones.set(p.id, ws);
  ws.id = p.id;
  p.on = true;
  watchHost();
  tell(ws, { t: 'joined', token: p.token });
}

function unseat(ws) {
  screens.delete(ws);
  if (!ws.id) return;
  const p = g.player(ws.id);
  phones.delete(ws.id);
  ws.id = null;
  if (p) p.on = false;
  watchHost();
  broadcast();
}

function handle(ws, m) {
  if (m.t === 'ping') return tell(ws, { t: 'pong' });
  if (m.t === 'screen') { screens.add(ws); return broadcast(); }
  const id = screens.has(ws) ? SCREEN : ws.id;
  if (!id) {
    if (m.t === 'join') sit(ws, g.join(m.name, m.fish));
    else if (m.t === 'resume') {
      const p = g.players.find(x => x.token === m.token);
      if (!p) return tell(ws, { t: 'gone' });
      sit(ws, p);
    } else return;
    return broadcast();
  }

  switch (m.t) {
    case 'words': g.setWords(id, m.words); break;
    case 'fish': g.setFish(id, m.fish); break;
    case 'edit': g.editWords(id); break;
    case 'hardcore': g.setHardcore(id, m.on); break;
    case 'split': g.split(id); break;
    case 'move': g.move(id, m.id); break;
    case 'start': g.start(id); break;
    case 'team': g.setTeam(id, m.team, m); break;
    case 'react': { // straight to the laptop; nothing in the game changes
      const now = Date.now(), giving = g.phase === 'turn' && (g.turn.vote || id === g.giverId);
      if (id === SCREEN || giving || !(m.e in EMOJI) || now - (ws.reacted ?? 0) < 350) return;
      ws.reacted = now;
      for (const s of screens) tell(s, { t: 'react', id, e: EMOJI[m.e] });
      return;
    }
    case 'skip': g.skipGiver(id); break;
    case 'go': g.go(id); break;
    case 'got': g.got(id, m.seq); break;
    case 'pause': g.pause(id); break;
    case 'fix_score': g.adjust(id, m.team, m.by); break;
    case 'fix_list': g.setList(id, m.round, m.i, m.team); break;
    case 'fix_time': g.changeTime(id, m.s); break;
    case 'fix_length': g.setTurnLength(id, m.s); break;
    case 'fix_end': g.forceEnd(id); break;
    case 'fix_foul': g.dropFoul(id); break;
    case 'fix_next': g.setNext(id, m.id); break;
    case 'fix_switch': g.switchTeam(id, m.id); break;
    case 'ask': g.ask(id); break;
    case 'explain': g.explain(id, m.text); break;
    case 'resume_turn': g.resume(id); break;
    case 'foul': g.foul(id); break;
    case 'vote': g.vote(id, m.yes === true); break;
    case 'closevote': g.closeVote(id); break;
    case 'endturn': g.stop(id); break;
    case 'undo': g.undo(id, m.seq); break;
    case 'kick': g.kick(id, m.id); break;
    case 'again': g.again(id); break;
    case 'tiebreak': g.tiebreak(id); break;
    case 'restart': g.restart(id); break;
    case 'leave':
      if (id === SCREEN) return;
      if (g.phase === 'lobby' || g.phase === 'teams') {
        ws.id = null;
        phones.delete(id);
        g.remove(id);
      } else {
        unseat(ws); // keep the seat mid-game; the laptop can remove it
        if (g.hostId === id) g.passHost();
      }
      break;
    default: return;
  }
  syncTimer();
  broadcast();
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
wss.on('error', () => {}); // reported by the server's own handler below
wss.on('connection', ws => {
  ws.alive = true;
  tell(ws, waitingRoom());
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => unseat(ws));
  ws.on('message', data => {
    ws.alive = true;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    try { handle(ws, m); } catch (e) {
      if (!(e instanceof GameError)) console.error(e);
      tell(ws, { t: 'err', msg: e instanceof GameError ? e.message : 'Something went wrong.' });
    }
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15_000).unref();

server.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Fishbowl is already running on port ${PORT}. Press Control+C in its Terminal window first.`);
  process.exit(1);
});

server.listen(PORT, () => {
  const url = `http://localhost:${PORT}/host`;
  console.log(`\nFishbowl is running.\n\n  This laptop:  ${url}\n  Phones:       scan the QR code on that page\n\nPress Control+C to stop.\n`);
  if (process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [url], { stdio: 'ignore' }).on('error', () => {});
});

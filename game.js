// All game rules live here. No networking, so it can be tested on its own.
import { randomInt, randomUUID } from 'node:crypto';
import { COLORS } from './public/teams.js';
import { FISH_KEYS } from './public/fish.js';

export const WORDS_EACH = 10;
export const MIN_PER_TEAM = 2;
export const MAX_PLAYERS = 30;
export const ROUNDS = 3;
export const TIME_STEPS = [-10, 10, 30, 60], TURN_LENGTHS = [30, 45, 60, 90, 120];
const ROUND_NAMES = ['Taboo', 'Charades', 'Password'];
const MAX_CLOCK_MS = 5 * 60_000, TIE_LIMIT_MS = 3 * 60_000;
export const SCREEN = 'screen'; // the laptop: runs the game, isn't a player

export class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const clean = (s, max) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max);
const same = s => s.toLocaleLowerCase();

export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Room {
  // leadMs: the 3, 2, 1 before each turn's clock starts.
  constructor(turnMs = 60_000, leadMs = 0) {
    this.leadMs = leadMs;
    this.turnMs = turnMs;
    this.players = [];
    this.hostId = null;
    this.teams = [{ name: null, color: 'coral' }, { name: null, color: 'pearl' }]; // also kept
    this.hardcore = false; // kept from one game to the next
    this.reset();
  }

  reset() {
    this.phase = 'lobby'; // lobby > teams > ready <> turn > over
    this.round = 0;
    this.scores = [[0, 0, 0, 0], [0, 0, 0, 0]]; // one per round, then the host's own adjustment
    this.lists = [[], [], []]; // every list of every round and who finished it, for the host's override menu
    this.tie = null; // the tiebreaker, if the scores end level
    this.fix = null; // the last thing the host overrode
    this.queue = [[], []];
    this.team = 0;
    this.giverId = null;
    // Lists nobody has finished yet this round, always with all their words.
    this.bowl = [];
    this.turn = null;
    this.last = null;
    this.orphans = []; // lists written by players who were removed mid-game
    for (const p of this.players) Object.assign(p, { team: null, words: null, points: 0 });
  }

  player(id) { return this.players.find(p => p.id === id); }
  asHost(id) { need(id === this.hostId || id === SCREEN, 'Only the host can do that.'); }
  inPhase(...ps) { need(ps.includes(this.phase), 'The game has already moved on.'); }

  taken() { return this.players.map(p => p.fish); }

  join(rawName, fish) {
    const name = clean(rawName, 16);
    need(name, 'Type your name first.');
    need(this.players.length < MAX_PLAYERS, 'This game is full.');
    need(!this.players.some(p => same(p.name) === same(name)), 'Someone here already has that name. Try another.');
    const free = FISH_KEYS.filter(k => !this.taken().includes(k));
    if (!FISH_KEYS.includes(fish)) fish = free[randomInt(free.length)];
    need(free.includes(fish), 'Someone just took that fish. Pick another.');
    const p = { id: randomUUID().slice(0, 8), token: randomUUID(), name, fish, on: true, team: null, words: null, points: 0 };
    this.players.push(p);
    this.hostId ??= p.id;
    if (this.phase !== 'lobby') { // latecomers join the smaller team
      const size = t => this.players.filter(x => x.team === t).length;
      p.team = size(0) <= size(1) ? 0 : 1;
      this.queue[p.team].push(p.id);
    }
    return p;
  }

  setWords(id, list) {
    this.inPhase('lobby');
    need(this.player(id), 'Join from a phone to add words.');
    need(Array.isArray(list) && list.length === WORDS_EACH, `Write ${WORDS_EACH} words.`);
    const words = list.map(w => clean(w, 40));
    need(words.every(Boolean), `Fill in all ${WORDS_EACH} words.`);
    const mine = new Set();
    for (const w of words) {
      need(!mine.has(same(w)), `You wrote "${w}" twice.`);
      mine.add(same(w));
    }
    this.player(id).words = words;
  }

  setFish(id, fish) {
    this.inPhase('lobby', 'teams');
    const p = this.player(id);
    if (!p || !FISH_KEYS.includes(fish) || p.fish === fish) return;
    need(!this.taken().includes(fish), 'Someone already has that fish.');
    p.fish = fish;
  }

  editWords(id) { this.inPhase('lobby'); if (this.player(id)) this.player(id).words = null; }

  split(id) {
    this.asHost(id);
    this.inPhase('lobby', 'teams');
    need(this.players.length >= MIN_PER_TEAM * 2, `You need at least ${MIN_PER_TEAM * 2} players.`);
    const waiting = this.players.filter(p => !p.words && this.phase === 'lobby');
    need(!waiting.length, `Still waiting for words from ${waiting.map(p => p.name).join(', ')}.`);
    shuffle([...this.players]).forEach((p, i) => { p.team = i % 2; });
    this.phase = 'teams';
  }

  // A team is named and coloured by its own players, or by the host.
  teamName(t) { const { name, color } = this.teams[t]; return name ?? 'Team ' + color[0].toUpperCase() + color.slice(1); }

  setTeam(id, t, { name, color }) {
    this.inPhase('teams');
    need(t === 0 || t === 1, 'Pick a team.');
    need(id === SCREEN || id === this.hostId || this.player(id)?.team === t, "That's the other team's to change.");
    const mine = this.teams[t], old = { ...mine };
    if (color !== undefined) {
      need(Object.hasOwn(COLORS, color), 'Pick one of the colors.');
      need(this.teams[1 - t].color !== color, 'The other team has that color.');
      mine.color = color;
    }
    if (name !== undefined) mine.name = clean(name, 16) || null;
    if (same(this.teamName(0)) === same(this.teamName(1))) { this.teams[t] = old; need(false, 'The other team has that name.'); }
  }

  move(id, target) {
    this.asHost(id);
    this.inPhase('teams');
    const p = this.player(target);
    if (p) p.team = 1 - p.team;
  }

  start(id) {
    this.asHost(id);
    this.inPhase('teams');
    for (const t of [0, 1]) {
      this.queue[t] = shuffle(this.players.filter(p => p.team === t).map(p => p.id));
      need(this.queue[t].length >= MIN_PER_TEAM, `Each team needs at least ${MIN_PER_TEAM} players.`);
    }
    this.team = randomInt(2);
    this.round = 0;
    this.fill();
    this.phase = 'ready';
    this.pick();
  }

  setHardcore(id, on) {
    this.asHost(id);
    this.inPhase('lobby', 'teams');
    this.hardcore = !!on;
  }

  // Normally each person's words stay together as one list. In hardcore mode
  // everyone's words are mixed and dealt into new lists, afresh every round.
  fill() {
    this.deal();
    this.lists[this.round] = shuffle(this.bowl.map(words => ({ words, n: null, team: null, by: null, tried: null, turn: null })));
  }
  record(words) { return this.lists[this.round].find(l => l.words === words); }
  number(list, round = this.round) { list.n ??= 1 + this.lists[round].filter(l => l.n).length; }

  deal() {
    this.bowl = [...this.players.map(p => p.words), ...this.orphans].filter(Boolean);
    if (!this.hardcore) return;
    const written = this.bowl;
    for (let i = 0; i < 25; i++) {
      const all = shuffle(written.flat());
      this.bowl = written.map(list => all.splice(0, list.length));
      if (this.spreadRepeats()) return;
    }
    this.dealApart(written);
  }

  // Two people may have written the same word. Swap repeats into random other
  // lists. Returns whether every list ended up without a word twice.
  spreadRepeats() {
    const has = (list, w) => list.some(x => same(x) === same(w));
    for (const list of this.bowl) {
      for (let i = 0; i < list.length; i++) {
        const w = list[i];
        if (!has(list.slice(0, i), w)) continue;
        const swaps = this.bowl.filter(other => other !== list && !has(other, w))
          .flatMap(other => other.map((x, k) => ({ other, k, x })))
          .filter(o => !has(list, o.x));
        if (!swaps.length) continue;
        const { other, k, x } = swaps[randomInt(swaps.length)];
        other[k] = w;
        list[i] = x;
      }
    }
    return this.bowl.every(list => new Set(list.map(same)).size === list.length);
  }

  // For lists that overlap so much that swapping gets stuck: deal the most
  // repeated words first, each copy to a different list with the most room.
  // Nobody repeats a word in their own list, so this always works out.
  dealApart(written) {
    const copies = new Map();
    for (const w of shuffle(written.flat())) copies.set(same(w), [...(copies.get(same(w)) ?? []), w]);
    const lists = written.map(list => ({ size: list.length, words: [] }));
    for (const group of [...copies.values()].sort((a, b) => b.length - a.length)) {
      const roomy = shuffle([...lists]).sort((a, b) => (b.size - b.words.length) - (a.size - a.words.length));
      group.forEach((w, i) => roomy[i].words.push(w));
    }
    this.bowl = lists.map(l => l.words);
  }

  wordsLeft() { return this.bowl.reduce((n, list) => n + list.length, 0); }

  // Strictly the next in line on the team that's up, even if their phone is
  // asleep or offline. Only the host can pass someone over.
  pick() {
    this.giverId = this.queue[this.team][0];
  }

  rotate() {
    const q = this.queue[this.team];
    const i = q.indexOf(this.giverId);
    if (i >= 0) q.push(q.splice(i, 1)[0]);
  }

  skipGiver(id) {
    this.asHost(id);
    this.inPhase('ready');
    this.rotate();
    this.pick();
  }

  go(id, now = Date.now()) {
    this.inPhase('ready');
    need(id === this.giverId, "It's not your turn.");
    this.phase = 'turn';
    this.last = null;
    // In a tiebreaker the second team only has as long as the first team took.
    const base = this.tie ? this.tie.results[1 - this.team]?.ms ?? TIE_LIMIT_MS : this.turnMs;
    const startsAt = now + this.leadMs;
    this.turn = { startsAt, endsAt: startsAt + base, base, got: [], lists: 0, seq: 0, cur: null, paused: false, leftMs: 0, vote: null, called: [], note: null, help: null, added: 0 };
    this.draw();
  }

  // seq makes a double tap, or a tap resent after a reconnect, count once.
  giverAct(id, seq, now) {
    if (this.phase !== 'turn' || id !== this.giverId || this.turn.paused || seq !== this.turn.seq || now < this.turn.startsAt || now >= this.turn.endsAt) return false;
    this.turn.seq++;
    return true;
  }

  // Any unfinished list can come up, including one that was just put back.
  draw() {
    const words = this.tie ? this.tie.words[this.team] : this.bowl[randomInt(this.bowl.length)];
    this.turn.cur = { words, todo: shuffle([...words]) };
    this.number(this.record(words));
  }

  score(n) {
    this.scores[this.team][this.round] += n;
    this.player(this.giverId).points += n;
    this.turn.lists += n;
  }

  got(id, seq, now = Date.now()) {
    if (!this.giverAct(id, seq, now)) return;
    const { cur } = this.turn;
    this.turn.got.push({ word: cur.todo.pop(), cur });
    if (cur.todo.length) return;
    this.bowl = this.bowl.filter(list => list !== cur.words); // finished: worth a point
    Object.assign(this.record(cur.words), { team: this.team, by: this.giverId, turn: this.turn });
    if (this.tie) return this.endTurn('cleared', null, now);
    this.score(1);
    if (this.bowl.length) this.draw(); else this.endTurn('cleared');
  }

  undo(id, seq, now = Date.now()) {
    if (!this.turn?.got.length || !this.giverAct(id, seq, now)) return;
    const { word, cur } = this.turn.got.pop();
    if (!cur.todo.length) { this.bowl.push(cur.words); this.score(-1); Object.assign(this.record(cur.words), { team: null, by: null, turn: null }); }
    cur.todo.push(word);
    this.turn.cur = cur;
  }

  /* ---------- pausing and fouls ---------- */
  freeze(now) { this.turn.leftMs = Math.max(0, this.turn.endsAt - now); this.turn.paused = true; }

  // The host, the clue giver and the people guessing can all pause.
  mayPause(id) { return id === SCREEN || id === this.hostId || this.player(id)?.team === this.team; }

  pause(id, now = Date.now()) {
    this.inPhase('turn');
    const t = this.turn;
    need(this.mayPause(id), "Only the host or the team that's up can pause.");
    if (now < t.startsAt || t.vote || t.help) return;
    if (!t.paused) { if (now >= t.endsAt) return; this.freeze(now); }
  }

  // Who wrote the word that's up. In hardcore mode the list is a mix, so it goes
  // by the word itself.
  author() {
    const { cur } = this.turn, word = cur.todo.at(-1);
    return this.players.find(p => p.words === cur.words) ?? this.players.find(p => p.words?.some(w => same(w) === same(word)));
  }

  // "What is this?" stops the clock and asks whoever wrote the word, on either
  // team. Their answer goes to the clue giver's phone and nowhere else.
  ask(id, now = Date.now()) {
    this.inPhase('turn');
    const t = this.turn;
    need(id === this.giverId, 'Only the clue giver can ask.');
    if (t.paused || now < t.startsAt || now >= t.endsAt) return;
    const author = this.author();
    need(author, 'Whoever wrote that has left the game.');
    need(author.id !== id, 'You wrote that one.');
    this.freeze(now);
    t.help = { by: author.id, word: t.cur.todo.at(-1), text: null };
  }

  explain(id, text) {
    const help = this.turn?.help;
    if (!help || help.by !== id || help.text) return;
    text = clean(text, 140);
    need(text, 'Type what it means first.');
    help.text = text;
  }

  helpView(id) {
    const { help } = this.turn;
    if (!help) return null;
    if (id === this.giverId) return { role: 'giver', word: help.word, name: this.player(help.by)?.name ?? null, text: help.text };
    if (id === help.by) return { role: 'author', word: help.word, sent: !!help.text };
    return { role: 'other', sent: !!help.text };
  }

  resume(id, now = Date.now()) {
    this.inPhase('turn');
    const { help, note } = this.turn, host = id === this.giverId || id === this.hostId || id === SCREEN;
    need(host || !help && !note && this.mayPause(id), 'Only the host or the clue giver can resume.');
    if (!this.turn.paused || this.turn.vote) return;
    this.turn.help = null;
    this.turn.paused = false;
    this.turn.note = null;
    this.turn.endsAt = now + this.turn.leftMs;
  }

  // Anyone but the clue giver can call a foul, once per turn. It stops the
  // clock until everyone else has voted. Calling it counts as a foul vote.
  foul(id, now = Date.now()) {
    this.inPhase('turn');
    const t = this.turn;
    need(this.player(id) && id !== this.giverId, "The clue giver can't call a foul.");
    if (t.vote || now < t.startsAt || now >= t.endsAt && !t.paused) return;
    need(!t.paused, 'The game is paused.');
    need(!t.called.includes(id), 'You already called a foul this turn.');
    t.called.push(id);
    this.freeze(now);
    // Everyone, even if their phone is locked: it asks them when it wakes up.
    t.vote = { by: id, voters: this.players.filter(p => p.id !== this.giverId).map(p => p.id), votes: new Map([[id, true]]) };
  }

  vote(id, yes) {
    const v = this.turn?.vote;
    if (!v || !v.voters.includes(id) || v.votes.has(id)) return;
    v.votes.set(id, !!yes);
    if (v.votes.size === v.voters.length) this.settle();
  }

  // For when someone has wandered off: decide on the votes that are in.
  closeVote(id) {
    this.asHost(id);
    if (!this.turn?.vote) return;
    need(this.turn.vote.votes.size > 1, 'At least one more person has to vote.');
    this.settle();
  }

  // Passes when at least half the votes say foul and one of those is from the
  // clue giver's own team. Nothing else ever decides a vote.
  settle() {
    const { votes } = this.turn.vote;
    const yes = [...votes].filter(([, v]) => v).map(([x]) => x), no = votes.size - yes.length;
    const teammate = yes.some(x => this.player(x)?.team === this.team);
    const tally = { yes: yes.length, no, teammate };
    if (yes.length >= no && teammate) return this.endTurn('foul', tally);
    this.turn.vote = null; // still paused, so nobody is caught off guard
    this.turn.note = tally;
  }

  // The clue giver can stop early. Their unfinished list goes back in the bowl.
  stop(id) {
    this.inPhase('turn');
    need(id === this.giverId, 'Only the clue giver can end their turn.');
    need(!this.turn.vote, 'Wait for the vote to finish.');
    this.endTurn('stopped');
  }

  // how: 'time' ran out, bowl 'cleared', 'foul' voted, or 'stopped' by the clue
  // giver. Leftover time is not carried over. An unfinished list resets: it
  // never left the bowl, so it still has every word. The next round starts only
  // when the bowl is empty, meaning every list was finished for a point.
  endTurn(how = 'time', vote = null, now = Date.now()) {
    if (this.phase !== 'turn') return;
    const { lists, cur } = this.turn;
    this.said = how === 'cleared' ? this.turn.got.at(-1)?.word ?? null : null;
    if (how !== 'cleared') this.record(cur.words).tried = { id: this.giverId, name: this.player(this.giverId).name, got: cur.words.length - cur.todo.length };
    this.last = {
      how, vote, round: this.round, name: this.player(this.giverId).name, team: this.team, lists,
      partial: how === 'cleared' ? 0 : cur.words.length - cur.todo.length,
    };
    if (this.tie) {
      // Time added in the override menu is a credit, so it comes off their time.
      const ms = how === 'cleared' ? Math.max(1, this.turn.base - (this.turn.endsAt - now)) : null;
      this.last.tie = this.tie.results[this.team] = { ms, got: cur.words.length - cur.todo.length };
    }
    this.turn = null;
    this.phase = 'ready';
    this.rotate();
    this.team = 1 - this.team;
    if (this.tie) { if (this.settleTie()) this.pick(); return; }
    if (this.bowl.length || this.nextRound()) this.pick();
  }

  // Every list is finished. Returns whether there's another round to play.
  nextRound() {
    if (this.round === ROUNDS - 1) {
      if (this.level()) { this.startTie(); return true; }
      this.finishGame();
      return false;
    }
    this.round++;
    this.fill();
    return true;
  }

  finishGame() { this.phase = 'over'; this.giverId = null; }

  /* ---------- the tiebreaker ---------- */
  total(t) { return this.scores[t].reduce((a, b) => a + b, 0); }
  level() { return this.total(0) === this.total(1); }

  // Ten words for each team, picked at random from everyone's lists. No word is
  // in both, unless people wrote so many of the same words that there aren't 20.
  startTie() {
    const seen = new Set(), all = [...this.players.map(p => p.words), ...this.orphans].filter(Boolean).flat();
    const pool = shuffle(all).filter(w => !seen.has(same(w)) && seen.add(same(w)));
    const a = pool.slice(0, WORDS_EACH), b = pool.slice(WORDS_EACH, WORDS_EACH * 2);
    b.push(...shuffle([...a]).slice(0, WORDS_EACH - b.length));
    this.round = ROUNDS;
    this.tie = { n: (this.tie?.n ?? 0) + 1, words: [a, b], results: [null, null], winner: null };
    this.bowl = [a, b];
    this.lists[ROUNDS] = this.bowl.map(words => ({ words, n: null, team: null, by: null, tried: null, turn: null }));
  }

  // The faster team wins. A finished list beats an unfinished one, then more
  // words wins. Still level: two new lists. Returns whether anyone is up next.
  settleTie() {
    const { results: [a, b], words } = this.tie;
    if (!a || !b) { this.bowl = [words[this.team]]; return true; }
    const worth = x => x.ms !== null ? 1e9 - x.ms : x.got;
    if (worth(a) === worth(b)) { this.startTie(); return true; }
    this.tie.winner = worth(a) > worth(b) ? 0 : 1;
    this.finishGame();
    return false;
  }

  // If the host's changes leave the final score level, they can still play it off.
  tiebreak(id) {
    this.asHost(id);
    this.inPhase('over');
    need(this.level() && !this.tie, 'The game already has a winner.');
    this.last = null;
    this.phase = 'ready';
    this.startTie();
    this.pick();
  }

  winner() {
    const [a, b] = [this.total(0), this.total(1)];
    return a !== b ? (a > b ? 0 : 1) : this.tie?.winner ?? null;
  }

  /* ---------- the host's override menu ---------- */
  fixing(id, ...phases) {
    this.asHost(id);
    this.inPhase(...phases);
  }
  fixed(text) { this.fix = { n: (this.fix?.n ?? 0) + 1, text: 'Host override: ' + text }; }

  // Points on top of the ones from lists. A team can't go below zero.
  adjust(id, t, by) {
    this.fixing(id, 'ready', 'turn', 'over');
    need((t === 0 || t === 1) && (by === 1 || by === -1), 'Pick a team.');
    if (this.total(t) + by < 0) return;
    this.scores[t][ROUNDS] += by;
    this.fixed(`${this.teamName(t)} ${by > 0 ? '+1' : '-1'}`);
  }

  // Give a list to a team, or put it back in the bowl (team null).
  setList(id, round, i, team, now = Date.now()) {
    this.fixing(id, 'ready', 'turn', 'over');
    const list = round < ROUNDS && this.lists[round]?.[i], live = round === this.round && this.phase !== 'over', t = this.turn;
    need(list && [0, 1, null].includes(team), 'Pick a list and a team.');
    need(!t || now >= t.startsAt, 'Wait for the countdown to finish.');
    need(team !== null || live, 'That round is over, so its lists stay finished.');
    if (list.team === team) return;
    this.number(list, round);
    if (list.team !== null) {
      this.scores[list.team][round]--;
      const was = this.player(list.by);
      if (was) was.points--;
      if (t && list.turn === t) t.lists--;
    }
    const current = !!t && live && t.cur.words === list.words;
    const who = this.player(current ? this.giverId : list.by ?? list.tried?.id);
    list.team = team;
    list.by = team !== null && who?.team === team ? who.id : null;
    list.turn = list.by && current ? t : null;
    if (team !== null) {
      this.scores[team][round]++;
      if (list.by) who.points++;
      if (list.turn) t.lists++;
    }
    this.fixed(team === null ? `${ROUND_NAMES[round]} list ${list.n} is back in the bowl` : `${ROUND_NAMES[round]} list ${list.n} goes to ${this.teamName(team)}`);
    if (!live) return;
    this.bowl = team === null ? [...this.bowl, list.words] : this.bowl.filter(l => l !== list.words);
    if (t) {
      t.got = []; // Undo can't reach back past an override
      t.seq++;
      if (!current) return;
      t.help = null;
      if (this.bowl.length) this.draw(); else this.endTurn('cleared');
    } else {
      this.last = null;
      if (!this.bowl.length) this.nextRound();
    }
  }

  changeTime(id, seconds, now = Date.now()) {
    this.fixing(id, 'turn');
    const t = this.turn;
    need(TIME_STEPS.includes(seconds), 'Pick one of the times.');
    need(now >= t.startsAt, 'Wait for the countdown to finish.');
    const left = (t.paused ? t.leftMs : t.endsAt - now) + seconds * 1000;
    if (!t.paused && now >= t.endsAt) return;
    need(left >= 1000, "There isn't that much time left.");
    need(left <= MAX_CLOCK_MS, "That's as much time as one turn can have.");
    if (t.paused) t.leftMs = left; else t.endsAt += seconds * 1000;
    t.added += seconds;
    this.fixed(`${seconds > 0 ? '+' : ''}${seconds} seconds`);
  }

  setTurnLength(id, seconds) { // from the next turn on
    this.fixing(id, 'ready', 'turn', 'over');
    need(TURN_LENGTHS.includes(seconds), 'Pick one of the times.');
    if (this.turnMs === seconds * 1000) return;
    this.turnMs = seconds * 1000;
    this.fixed(`turns are now ${seconds} seconds`);
  }

  forceEnd(id) {
    this.fixing(id, 'turn');
    this.fixed(`${this.player(this.giverId).name}'s turn is over`);
    this.endTurn('stopped');
  }

  dropFoul(id) {
    this.fixing(id, 'turn');
    const v = this.turn.vote;
    if (!v) return;
    const yes = [...v.votes.values()].filter(Boolean).length;
    this.turn.vote = null; // still paused
    this.turn.note = { yes, no: v.votes.size - yes, dropped: true };
    this.fixed('the foul was thrown out');
  }

  setNext(id, target) {
    this.fixing(id, 'ready');
    const p = this.player(target);
    if (!p || target === this.giverId) return;
    need(!this.tie || p.team === this.team, "It's the other team's turn in the tiebreaker.");
    this.team = p.team;
    this.queue[p.team] = [target, ...this.queue[p.team].filter(x => x !== target)];
    this.pick();
    this.fixed(`${p.name} is up next`);
  }

  switchTeam(id, target) {
    this.fixing(id, 'ready');
    const p = this.player(target);
    if (!p) return;
    need(this.queue[p.team].length > 1, "That's the last player on the team.");
    this.queue[p.team] = this.queue[p.team].filter(x => x !== target);
    p.team = 1 - p.team;
    this.queue[p.team].push(target);
    this.pick();
    this.fixed(`${p.name} is now on ${this.teamName(p.team)}`);
  }

  // Lists by round and number. Never the words, and never who wrote them.
  deskView(id) {
    if (id !== this.hostId && id !== SCREEN || !['ready', 'turn', 'over'].includes(this.phase)) return null;
    return this.lists.slice(0, Math.min(this.round + 1, ROUNDS)).map(lists => lists.map((l, i) => ({
      i, n: l.n, team: l.team, by: this.player(l.by)?.name ?? null, tried: l.tried && { name: l.tried.name, got: l.tried.got },
      now: this.turn?.cur.words === l.words && l.team === null && this.lists[this.round] === lists,
    })).sort((a, b) => (a.n ?? 1e3) - (b.n ?? 1e3)));
  }

  remove(target) {
    const p = this.player(target);
    if (!p) return;
    need(this.phase !== 'turn', 'Wait until this turn ends.');
    if (this.phase === 'ready') {
      need(this.queue[p.team].length > 1, "That's the last player on the team.");
      this.queue[p.team] = this.queue[p.team].filter(x => x !== target);
      // Their words stay in play so every round uses the same bowl.
      if (p.words) this.orphans.push(p.words);
    }
    this.players = this.players.filter(x => x !== p);
    if (this.giverId === target) this.pick();
    if (this.hostId === target) this.passHost();
  }

  kick(id, target) { this.asHost(id); need(id !== target, "You can't remove yourself."); this.remove(target); }

  passHost() {
    const next = this.players.find(p => p.on && p.id !== this.hostId);
    if (next) this.hostId = next.id;
    else if (!this.player(this.hostId)) this.hostId = this.players[0]?.id ?? null;
  }

  again(id) { this.asHost(id); this.inPhase('over'); this.reset(); }

  restart(id) { this.asHost(id); this.reset(); }

  voteView(id) {
    const v = this.turn.vote;
    if (!v) return null;
    const yes = [...v.votes.values()].filter(Boolean).length;
    return {
      by: v.by, total: v.voters.length, yes, no: v.votes.size - yes,
      waiting: v.voters.filter(x => !v.votes.has(x)).map(x => this.player(x)?.name),
      can: v.voters.includes(id) && !v.votes.has(id), mine: v.votes.get(id) ?? null,
    };
  }

  // What one player may see. The current word goes only to the clue giver.
  view(id, now = Date.now()) {
    const me = this.player(id);
    return {
      phase: this.phase, hardcore: this.hardcore, me: id, hostId: this.hostId, round: this.round,
      scores: this.scores, team: this.team, giverId: this.giverId, left: this.wordsLeft(), listsLeft: this.bowl.length, listsAll: this.lists[this.round].length, desk: this.deskView(id),
      winner: this.phase === 'over' ? this.winner() : null, tie: this.tie && { n: this.tie.n, results: this.tie.results }, fix: this.fix,
      teams: [0, 1].map(t => ({ name: this.teamName(t), key: this.teams[t].color, color: COLORS[this.teams[t].color] })),
      turnMs: this.turnMs, last: this.last,
      said: id !== SCREEN ? null : this.turn ? this.turn.got.at(-1)?.word ?? null : this.said ?? null, // the word just guessed, for the big screen only
      myWords: this.phase === 'lobby' ? me?.words : null,
      players: this.players.map(p => ({ id: p.id, name: p.name, fish: p.fish, team: p.team, on: p.on, ready: !!p.words, points: p.points })),
      turn: this.turn && {
        ms: this.turn.paused ? this.turn.leftMs : Math.min(this.turn.base + this.turn.added * 1000, Math.max(0, this.turn.endsAt - now)),
        lead: Math.max(0, this.turn.startsAt - now),
        up: this.tie && !this.tie.results[1 - this.team]?.ms ? this.turn.base : null, // counting up, not down
        full: this.turn.base + this.turn.added * 1000, added: this.turn.added, help: this.helpView(id),
        canAsk: id === this.giverId && !!this.turn.cur.todo.length && ![undefined, id].includes(this.author()?.id),
        paused: this.turn.paused, note: this.turn.note, called: this.turn.called.includes(id), vote: this.voteView(id), seq: this.turn.seq, got: this.turn.got.length,
        lists: this.turn.lists,
        done: this.turn.cur.words.length - this.turn.cur.todo.length, size: this.turn.cur.words.length,
        word: id === this.giverId && !this.turn.paused && now >= this.turn.startsAt ? this.turn.cur.todo.at(-1) : null,
      },
    };
  }
}

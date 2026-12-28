import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, WORDS_EACH, SCREEN } from '../game.js';
import { FISH_KEYS } from '../public/fish.js';

const list = n => Array.from({ length: WORDS_EACH }, (_, i) => `word ${n}-${i}`);
function setup(n = 5) {
  const r = new Room();
  const ps = Array.from({ length: n }, (_, i) => r.join('P' + i));
  ps.forEach((p, i) => r.setWords(p.id, list(i)));
  r.split(ps[0].id);
  r.start(ps[0].id);
  return { r, ps };
}

const finish = (r, now = 0) => { for (let i = 0; i < WORDS_EACH; i++) r.got(r.giverId, r.turn.seq, now); };
const points = r => r.scores.flat().reduce((a, b) => a + b);

test('a full game scores one point per list in each of three rounds', () => {
  const { r } = setup();
  const teams = [], done = [[], [], []];
  while (r.phase !== 'over') {
    teams.push(r.team);
    const round = r.round;
    r.go(r.giverId, 0);
    done[round].push([...r.turn.cur.words].sort().join());
    finish(r);
    r.endTurn();
    assert.ok(teams.length < 100);
  }
  for (const d of done) assert.equal(new Set(d).size, 5);
  assert.equal(teams.length, 15);
  assert.ok(teams.every((t, i) => !i || t !== teams[i - 1]), 'teams alternate');
  assert.equal(points(r), 15);
});

test('clue givers rotate through the whole team', () => {
  const { r } = setup(6);
  const givers = [];
  for (let i = 0; i < 6; i++) { givers.push(r.giverId); r.go(r.giverId, 0); r.endTurn(); }
  assert.equal(new Set(givers).size, 6);
});

test('only the giver sees the word, and only the giver can score', () => {
  const { r, ps } = setup();
  const g = r.giverId;
  r.go(g, 0);
  for (const p of ps) assert.equal(!!r.view(p.id, 0).turn.word, p.id === g);
  const other = ps.find(p => p.id !== g).id;
  r.got(other, 0, 0);
  assert.equal(r.turn.got.length, 0);
});

test('double taps count once, late taps not at all, undo restores the word', () => {
  const { r } = setup();
  const g = r.giverId;
  r.go(g, 0);
  const w = r.view(g, 0).turn.word;
  r.got(g, 0, 0); r.got(g, 0, 0);
  assert.equal(r.turn.got.length, 1);
  r.undo(g, 1, 0);
  assert.equal(r.view(g, 0).turn.word, w);
  assert.equal(r.scores.flat().reduce((a, b) => a + b), 0);
  r.got(g, 2, 60_000);
  assert.equal(r.turn.got.length, 0);
});

test('a list is checked, but may silently share words with other lists', () => {
  const r = new Room();
  const a = r.join('Ann'), b = r.join('Bo');
  assert.throws(() => r.join('ann'), /already has that name/);
  assert.throws(() => r.setWords(a.id, list(0).slice(1)), /Write 10/);
  assert.throws(() => r.setWords(a.id, Array(10).fill('cat')), /twice/);
  r.setWords(a.id, list(0));
  r.setWords(b.id, ['WORD 0-3', ...list(1).slice(1)]);
  assert.equal(b.words[0], 'WORD 0-3');
  assert.throws(() => r.split(a.id), /at least 4/);
});

test('removing a player mid-game keeps their words and the turn order', () => {
  const { r, ps } = setup(6);
  const host = ps[0].id, victim = r.giverId === host ? ps[1].id : r.giverId;
  r.kick(host, victim);
  assert.ok(r.player(r.giverId));
  r.fill();
  assert.equal(r.wordsLeft(), 60);
});

test('an unfinished list scores nothing and goes back whole', () => {
  const { r } = setup();
  const g = r.giverId;
  r.go(g, 0);
  finish(r);
  assert.equal(points(r), 1);
  for (let i = 0; i < 9; i++) r.got(g, r.turn.seq, 0);
  r.endTurn();
  assert.equal(points(r), 1);
  assert.deepEqual([r.last.lists, r.last.partial, 'words' in r.last], [1, 9, false]);
  assert.deepEqual(r.bowl.map(l => l.length), [10, 10, 10, 10]);
});

test('lists are drawn evenly at random, and one just put back can repeat', () => {
  const { r } = setup();
  const n = 5000, count = new Map();
  let repeats = 0, prev;
  for (let i = 0; i < n; i++) {
    r.go(r.giverId, 0);
    const l = r.turn.cur.words;
    count.set(l, (count.get(l) ?? 0) + 1);
    if (l === prev) repeats++;
    prev = l;
    r.endTurn();
  }
  assert.equal(count.size, 5);
  for (const c of [...count.values(), repeats]) assert.ok(Math.abs(c - n / 5) < 200, `${c} is far from ${n / 5}`);
});

test('undo works across the end of a list and takes the point back', () => {
  const { r } = setup();
  const g = r.giverId;
  r.go(g, 0);
  for (let i = 0; i < 9; i++) r.got(g, i, 0);
  const tenth = r.view(g, 0).turn.word;
  r.got(g, 9, 0);
  assert.equal(points(r), 1);
  r.undo(g, 10, 0);
  assert.equal(r.view(g, 0).turn.word, tenth);
  assert.deepEqual([points(r), r.turn.lists, r.turn.got.length, r.bowl.length], [0, 0, 9, 5]);
  r.got(g, 11, 0);
  assert.deepEqual([points(r), r.bowl.length], [1, 4]);
});

test('emptying the bowl ends the round with no time carried over', () => {
  const { r } = setup();
  const g = r.giverId, team = r.team;
  r.go(g, 0);
  for (let i = 0; i < 50; i++) r.got(g, i, 20_000);
  assert.deepEqual([r.phase, r.round, r.team, r.wordsLeft()], ['ready', 1, 1 - team, 50]);
  r.go(r.giverId, 100_000);
  assert.equal(r.turn.endsAt, 160_000);
});

test('the laptop can run the game but never sees a word or counts as a player', () => {
  const r = new Room();
  const ps = [0, 1, 2, 3].map(i => r.join('P' + i));
  assert.throws(() => r.setWords(SCREEN, list(9)), /from a phone/);
  ps.forEach((p, i) => r.setWords(p.id, list(i)));
  r.split(SCREEN);
  r.start(SCREEN);
  assert.throws(() => r.go(SCREEN), /not your turn/);
  r.go(r.giverId, 0);
  const v = r.view(SCREEN, 0);
  assert.equal(v.turn.word, null);
  assert.equal(v.players.length, 4);
  r.got(SCREEN, 0, 0);
  assert.equal(r.turn.got.length, 0);
  r.restart(SCREEN);
  assert.deepEqual([r.phase, r.players.length, r.players[0].words], ['lobby', 4, null]);
});

test('hardcore mode mixes every word into new lists, differently each round', () => {
  const r = new Room();
  const ps = [0, 1, 2, 3, 4].map(i => r.join('P' + i));
  ps.forEach((p, i) => r.setWords(p.id, list(i)));
  assert.throws(() => r.setHardcore(ps[1].id, true), /Only the host/);
  r.setHardcore(ps[0].id, true);
  r.split(ps[0].id);
  r.start(ps[0].id);
  assert.throws(() => r.setHardcore(ps[0].id, false), /moved on/);
  const everything = ps.flatMap(p => p.words).sort();
  const writers = l => new Set(l.map(w => w.split('-')[0])).size;
  const deals = [];
  for (let round = 0; round < 3; round++) {
    assert.deepEqual(r.bowl.map(l => l.length), [10, 10, 10, 10, 10]);
    assert.deepEqual(r.bowl.flat().sort(), everything);
    assert.ok(r.bowl.every(l => writers(l) > 1));
    deals.push(JSON.stringify(r.bowl));
    const before = JSON.stringify(r.bowl); // an unfinished list keeps its mix
    r.go(r.giverId, 0); r.got(r.giverId, 0, 0); r.endTurn();
    assert.equal(JSON.stringify(r.bowl), before);
    r.go(r.giverId, 0);
    while (r.phase === 'turn') finish(r);
  }
  assert.equal(r.phase, 'over');
  assert.equal(new Set(deals).size, 3);
  assert.deepEqual(ps[0].words, list(0)); // what people wrote is untouched
});

// giver, two teammates, three opponents
function sides() {
  const { r, ps } = setup(6);
  r.go(r.giverId, 0);
  const of = t => ps.filter(p => p.team === t && p.id !== r.giverId).map(p => p.id);
  return { r, ps, g: r.giverId, mates: of(r.team), foes: of(1 - r.team), team: r.team };
}

test('pausing keeps the time left and blocks scoring', () => {
  const { r, g, foes } = sides();
  assert.throws(() => r.pause(foes.find(x => x !== r.hostId), 5_000), /Only the host/);
  r.pause(SCREEN, 20_000);
  assert.equal(r.view(g, 50_000).turn.ms, 40_000);
  assert.equal(r.view(g, 50_000).turn.word, null);
  r.got(g, 0, 21_000);
  assert.equal(r.turn.got.length, 0);
  r.resume(g, 100_000);
  assert.equal(r.turn.endsAt, 140_000);
});

test('a foul waits for every vote, then passes at half with a teammate', () => {
  const { r, ps, g, mates, foes, team } = sides(); // 5 voters
  assert.throws(() => r.foul(g, 0), /can't call/);
  r.player(mates[1]).on = false; // a locked phone still gets its say
  r.foul(foes[0], 10_000);
  r.vote(g, true); // the clue giver has no vote
  r.vote(foes[0], false); // nobody votes twice
  assert.deepEqual([...r.turn.vote.votes], [[foes[0], true]]);
  r.vote(foes[1], true); r.vote(mates[0], true); r.vote(foes[2], false);
  assert.equal(r.phase, 'turn', 'one vote is still missing');
  assert.deepEqual(r.view(ps[0].id).turn.vote.waiting, [r.player(mates[1]).name]);
  r.vote(mates[1], false);
  assert.deepEqual([r.phase, r.last.how, r.last.vote.yes, r.last.vote.no, r.team, r.round, r.bowl.length], ['ready', 'foul', 3, 2, 1 - team, 0, 6]);
});

test('a foul is never decided by calling it, even with every other phone locked', () => {
  for (const side of ['mates', 'foes']) {
    const t = sides(), { r, ps } = t;
    for (const p of ps) p.on = false;
    r.foul(t[side][0], 0);
    assert.ok(r.turn.vote);
    assert.throws(() => r.closeVote(SCREEN), /one more person/);
    assert.equal(r.phase, 'turn');
  }
});

test('votes from only the other team never pass a foul', () => {
  const { r, mates, foes } = sides();
  r.foul(foes[0], 10_000);
  r.vote(foes[1], true); r.vote(foes[2], true);
  r.vote(mates[0], false); r.vote(mates[1], false); // 3 to 2, but no teammate
  assert.deepEqual([r.phase, r.turn.vote, r.turn.paused, r.turn.leftMs], ['turn', null, true, 50_000]);
  assert.deepEqual(r.turn.note, { yes: 3, no: 2, teammate: false });
  r.resume(SCREEN, 20_000);
  assert.throws(() => r.foul(foes[0], 21_000), /already called/);
});

test('exactly half passes, less than half fails, and the host can count early', () => {
  const half = setup(5), a = half.r; // 4 voters
  a.go(a.giverId, 0);
  const mate = half.ps.find(p => p.team === a.team && p.id !== a.giverId).id;
  const rest = half.ps.map(p => p.id).filter(x => x !== mate && x !== a.giverId);
  a.foul(mate, 0);
  a.vote(rest[0], true); a.vote(rest[1], false); a.vote(rest[2], false);
  assert.equal(a.last?.how, 'foul');

  const { r, ps, mates, foes } = sides();
  r.foul(mates[0], 0);
  r.vote(foes[0], false); r.vote(foes[1], false);
  assert.throws(() => r.closeVote(ps[1].id), /Only the host/);
  r.closeVote(SCREEN); // 1 to 2
  assert.deepEqual([r.phase, r.turn.note.yes, r.turn.note.no], ['turn', 1, 2]);
});

test('only the clue giver can end a turn early, and it never ends the round', () => {
  const { r, ps, g, foes, team } = sides();
  finish(r);
  r.got(g, r.turn.seq, 0);
  assert.throws(() => r.stop(foes[0]), /Only the clue giver/);
  assert.throws(() => r.stop(SCREEN), /Only the clue giver/);
  r.stop(g);
  assert.deepEqual([r.phase, r.round, r.team, r.bowl.length, points(r)], ['ready', 0, 1 - team, 5, 1]);
  assert.ok(r.bowl.every(l => l.length === 10));
  for (let i = 0; i < 40; i++) { r.go(r.giverId, 0); r.got(r.giverId, 0, 0); i % 2 ? r.stop(r.giverId) : r.endTurn(); }
  assert.deepEqual([r.round, r.bowl.length, points(r)], [0, 5, 1], 'failed turns never move the round on');
});

test('hardcore lists never repeat a word, even with heavy overlap', () => {
  for (let n = 0; n < 400; n++) {
    const r = new Room();
    const ps = [0, 1, 2, 3].map(i => r.join('P' + i));
    // identical lists on even runs, half shared on odd ones
    ps.forEach((p, i) => r.setWords(p.id, list(0).map((w, k) => (n % 2 && k > 4 ? `own ${i}-${k}` : i % 2 ? w.toUpperCase() : w))));
    r.setHardcore(SCREEN, true);
    r.fill();
    for (const l of r.bowl) assert.equal(new Set(l.map(w => w.toLowerCase())).size, 10);
    assert.deepEqual(r.bowl.flat().sort(), ps.flatMap(p => p.words).sort());
  }
});

test('players get the fish they pick, or a real one if the choice is bad', () => {
  const r = new Room();
  const a = r.join('Ann', 'betta'), b = r.join('Bo', '<svg>');
  assert.equal(a.fish, 'betta');
  assert.ok(FISH_KEYS.includes(b.fish));
  if (b.fish === 'koi') r.setFish(b.id, 'discus');
  r.setFish(a.id, 'koi');
  r.setFish(a.id, 'nope');
  assert.equal(r.view(b.id).players[0].fish, 'koi');
});

test('a round only ends once every list is done, each exactly once', () => {
  const chance = p => Math.random() < p;
  for (let game = 0; game < 150; game++) {
    const r = new Room();
    const n = 4 + game % 5;
    const ps = Array.from({ length: n }, (_, i) => r.join('P' + i));
    ps.forEach((p, i) => r.setWords(p.id, list(game % 3 ? i : 0))); // sometimes identical lists
    r.setHardcore(SCREEN, game % 2 === 1);
    r.split(SCREEN);
    r.start(SCREEN);
    while (r.phase !== 'over') {
      if (r.tie) { assert.equal(r.total(0), r.total(1)); break; }
      const round = r.round, all = [...r.bowl], done = new Set();
      assert.equal(all.length, n);
      while (r.phase !== 'over' && r.round === round) {
        r.go(r.giverId, 0);
        while (r.phase === 'turn') {
          const g = r.giverId, { words } = r.turn.cur;
          assert.ok(!done.has(words), 'a finished list came back');
          if (chance(.03)) { chance(.5) ? r.endTurn() : r.stop(g); break; }
          if (chance(.02) && !r.turn.called.length) { const vs = ps.filter(p => p.id !== g); r.foul(vs[0].id, 0); vs.slice(1).forEach(p => r.vote(p.id, chance(.5))); if (r.phase === 'turn') r.resume(g, 0); continue; }
          if (chance(.05) && r.turn.got.length) {
            r.undo(g, r.turn.seq, 0);
            done.delete(r.turn.cur.words);
            continue;
          }
          const last = r.turn.cur.todo.length === 1;
          if (last) done.add(words);
          r.got(g, r.turn.seq, 0);
        }
        if (r.phase !== 'over' && r.round === round) assert.equal(r.bowl.length, n - done.size);
      }
      assert.equal(done.size, n);
      assert.ok(all.every(l => done.has(l)));
      assert.equal(r.scores[0][round] + r.scores[1][round], n);
    }
  }
});

test('no two players share a fish or a name, even in a full game', () => {
  const r = new Room();
  const a = r.join('Ann', 'betta');
  assert.throws(() => r.join('Bo', 'betta'), /took that fish/);
  assert.throws(() => r.join(' ANN ', 'koi'), /already has that name/);
  const b = r.join('Bo', 'koi');
  assert.throws(() => r.setFish(b.id, 'betta'), /already has that fish/);
  r.setFish(a.id, 'tang');
  r.setFish(b.id, 'betta'); // free again once Ann switched
  for (let i = r.players.length; i < 30; i++) r.join('P' + i);
  assert.equal(new Set(r.taken()).size, 30);
  assert.throws(() => r.join('One more'), /full/);
});

test('turns go strictly in order, whoever is offline', () => {
  const r = new Room(), ps = Array.from({ length: 7 }, (_, i) => r.join('P' + i));
  ps.forEach((p, i) => r.setWords(p.id, list(i)));
  r.split(SCREEN);
  r.start(SCREEN);
  const order = [[...r.queue[0]], [...r.queue[1]]], turns = [0, 0];
  for (let i = 0; i < 30; i++) {
    ps.forEach(p => { p.on = Math.random() < .4; });
    const t = r.team;
    assert.equal(r.giverId, order[t][turns[t]++ % order[t].length]);
    r.go(r.giverId, 0);
    r.endTurn();
    assert.equal(r.team, 1 - t);
  }
});

test('nothing counts until the 3, 2, 1 is over, and the turn still gets its full time', () => {
  const r = new Room(60_000, 3000), ps = Array.from({ length: 4 }, (_, i) => r.join('P' + i));
  ps.forEach((p, i) => r.setWords(p.id, list(i)));
  r.split(SCREEN); r.start(SCREEN);
  const g = r.giverId, other = ps.find(p => p.id !== g).id;
  r.go(g, 0);
  assert.deepEqual([r.view(g, 1000).turn.word, r.view(g, 1000).turn.lead, r.view(g, 1000).turn.ms], [null, 2000, 60_000]);
  r.got(g, 0, 2999); r.foul(other, 2999); r.pause(SCREEN, 2999);
  assert.deepEqual([r.turn.got.length, r.turn.vote, r.turn.paused, r.turn.called.length], [0, null, false, 0]);
  assert.ok(r.view(g, 3000).turn.word);
  assert.equal(r.view(g, 3000).turn.ms, 60_000);
  r.got(g, 0, 3000);
  assert.equal(r.turn.got.length, 1);
});

test('a team is named and coloured by its own players or the host, never like the other one', () => {
  const r = new Room(), ps = Array.from({ length: 4 }, (_, i) => r.join('P' + i));
  ps.forEach((p, i) => r.setWords(p.id, list(i)));
  r.split(SCREEN);
  const mine = ps.find(p => p.id !== r.hostId), t = mine.team;
  r.setTeam(mine.id, t, { name: ' The  Sharks ' });
  r.setTeam(mine.id, t, { color: 'gold' });
  assert.deepEqual([r.view(null).teams[t].name, r.view(null).teams[t].key], ['The Sharks', 'gold']);
  assert.throws(() => r.setTeam(mine.id, 1 - t, { name: 'x' }), /other team/);
  assert.throws(() => r.setTeam(SCREEN, 1 - t, { color: 'gold' }), /has that color/);
  assert.throws(() => r.setTeam(SCREEN, 1 - t, { name: 'the sharks' }), /has that name/);
  assert.throws(() => r.setTeam(SCREEN, t, { color: 'constructor' }), /one of the colors/);
  r.setTeam(SCREEN, t, { name: '' });
  assert.equal(r.teamName(t), 'Team Gold');
  r.start(SCREEN);
  assert.throws(() => r.setTeam(SCREEN, t, { name: 'late' }), /moved on/);
});

test('a list comes up shuffled, with every word once', () => {
  const { r } = setup();
  const g = r.giverId;
  r.go(g, 0);
  let same = 0;
  for (let n = 0; n < 4; n++) {
    const { words } = r.turn.cur, seen = [];
    for (let i = 0; i < WORDS_EACH; i++) { seen.push(r.view(g, 1e4).turn.word); r.got(g, r.turn.seq, 1e4); }
    assert.deepEqual([...seen].sort(), [...words].sort());
    same += seen.join() === words.join();
  }
  assert.ok(same < 4);
});

test('a guessed word goes to the big screen, and never before it is guessed', () => {
  const { r } = setup();
  const g = r.giverId, other = r.players.find(p => p.id !== g).id;
  r.go(g, 0);
  const word = r.view(g, 1e4).turn.word;
  assert.equal(JSON.stringify(r.view('screen', 1e4)).includes(word), false);
  r.got(g, r.turn.seq, 1e4);
  assert.equal(r.view('screen', 1e4).said, word);
  assert.equal(JSON.stringify(r.view(other, 1e4)).includes(word), false);
  r.undo(g, r.turn.seq, 1e4);
  assert.equal(r.view('screen', 1e4).said, null);
});

test('the clue giver and guessers can pause and resume', () => {
  const { r, g, mates } = sides();
  r.pause(g, 10_000);
  assert.equal(r.view(g, 10_000).turn.ms, 50_000);
  r.resume(mates[0], 10_000);
  r.pause(mates[0], 20_000);
  assert.equal(r.turn.paused, true);
});

test('override: time, turn length, score', () => {
  const { r, g, ps } = sides();
  const not = ps.find(p => p.id !== r.hostId).id;
  for (const f of [() => r.changeTime(not, 30, 1), () => r.adjust(not, 0, 1), () => r.setList(not, 0, 0, 1, 1), () => r.forceEnd(not), () => r.setTurnLength(not, 30)]) assert.throws(f, /Only the host/);
  assert.equal(r.view(not).desk, null);
  r.changeTime(SCREEN, 30, 10_000); // running
  assert.deepEqual([r.turn.endsAt, r.view(g, 10_000).turn.ms], [90_000, 80_000]);
  r.pause(SCREEN, 10_000);
  r.changeTime(SCREEN, -10);
  r.resume(g, 50_000);
  assert.equal(r.turn.endsAt, 120_000);
  r.setTurnLength(SCREEN, 90);
  assert.equal(r.view(g, 50_000).turn.full, 80_000); // this turn is unchanged
  r.adjust(SCREEN, 1, 1); r.adjust(SCREEN, 0, -1);
  assert.deepEqual(r.scores.map(x => x[3]), [0, 1]);
  r.forceEnd(SCREEN);
  r.go(r.giverId, 0);
  assert.equal(r.turn.endsAt, 90_000);
});

test('override: lists move between teams and the bowl, and never show words', () => {
  const { r } = setup(5);
  const g = r.giverId, team = r.team;
  r.go(g, 0);
  finish(r);
  for (let i = 0; i < 9; i++) r.got(g, r.turn.seq, 0);
  r.endTurn();
  const desk = () => r.view(SCREEN).desk[0], all = JSON.stringify(r.view(SCREEN).desk);
  for (const w of r.players.flatMap(p => p.words)) assert.equal(all.includes(w), false);
  const [a, b] = desk();
  assert.deepEqual([a.n, a.team, b.n, b.team, b.tried.got], [1, team, 2, null, 9]);
  r.setList(SCREEN, 0, b.i, team); // they did get that tenth word
  assert.deepEqual([r.scores[team][0], r.player(g).points, r.bowl.length], [2, 2, 3]);
  r.setList(SCREEN, 0, a.i, 1 - team);
  assert.deepEqual([r.scores[team][0], r.scores[1 - team][0], r.player(g).points, r.bowl.length], [1, 1, 1, 3]);
  r.setList(SCREEN, 0, a.i, null);
  assert.deepEqual([r.scores[1 - team][0], r.bowl.length, new Set(r.bowl).size], [0, 4, 4]);
});

test('override: the list being guessed, up to the end of the round and the game', () => {
  const { r } = setup(4);
  for (let round = 0; round < 3; round++) {
    r.go(r.giverId, 0);
    r.got(r.giverId, r.turn.seq, 0);
    for (let k = 4; k > 0; k--) {
      assert.deepEqual([r.phase, r.round, r.bowl.length], ['turn', round, k]);
      assert.ok(r.bowl.includes(r.turn.cur.words));
      const g = r.giverId, seq = r.turn.seq;
      r.setList(SCREEN, round, r.view(SCREEN).desk[round].find(l => l.now).i, 0, 0);
      if (r.turn) r.undo(g, r.turn.seq, 0); // nothing left to undo
      assert.ok(!r.turn || r.turn.seq > seq);
    }
    assert.equal(r.scores[0][round], 4);
  }
  assert.equal(r.phase, 'over');
  assert.throws(() => r.setList(SCREEN, 2, 0, null), /over/);
  r.setList(SCREEN, 0, 0, 1);
  assert.deepEqual([r.scores[0][0], r.scores[1][0]], [3, 1]);
});

test('override: finishing the round between turns, picking who is next, switching teams', () => {
  const { r } = setup(6);
  const next = r.queue[1 - r.team][2];
  r.setNext(SCREEN, next);
  assert.deepEqual([r.giverId, r.team], [next, r.player(next).team]);
  r.switchTeam(SCREEN, next);
  assert.notEqual(r.giverId, next);
  assert.deepEqual([r.queue[0].length, r.queue[1].length].sort(), [2, 4]);
  assert.ok(r.queue[r.player(next).team].includes(next));
  const g = r.giverId;
  for (let i = 0; i < 6; i++) r.setList(SCREEN, 0, i, 0);
  assert.deepEqual([r.phase, r.round, r.bowl.length, r.giverId], ['ready', 1, 6, g]);
});

test('override: a foul can be thrown out', () => {
  const { r, foes } = sides();
  r.foul(foes[0], 10_000);
  r.dropFoul(SCREEN);
  assert.deepEqual([r.phase, r.turn.vote, r.turn.paused, r.turn.leftMs], ['turn', null, true, 50_000]);
});

for (const hardcore of [false, true]) test(`"What is this?" asks the writer and answers only the clue giver${hardcore ? ' (hardcore)' : ''}`, () => {
  const { r, ps } = setup(6);
  if (hardcore) { r.hardcore = true; r.fill(); }
  const g = r.giverId;
  r.go(g, 0);
  for (let i = 0; i < 80 && !r.view(g, 1).turn.canAsk; i++) r.got(g, r.turn.seq, 1);
  const word = r.view(g, 1).turn.word, writer = ps.find(p => p.words.includes(word));
  assert.notEqual(writer.id, g);
  assert.throws(() => r.ask(writer.id, 10_000), /Only the clue giver/);
  r.ask(g, 10_000);
  assert.deepEqual(r.view(writer.id).turn.help, { role: 'author', word, sent: false });
  r.explain(ps.find(p => p !== writer).id, 'nope');
  assert.equal(r.turn.help.text, null);
  assert.throws(() => r.explain(writer.id, '  '), /Type/);
  r.explain(writer.id, 'a tall lamp for ships');
  assert.equal(r.view(g).turn.help.text, 'a tall lamp for ships');
  for (const id of [SCREEN, ...ps.map(p => p.id).filter(x => x !== g && x !== writer.id)]) assert.deepEqual(r.view(id).turn.help, { role: 'other', sent: true });
  r.resume(g, 500_000);
  assert.deepEqual([r.turn.endsAt, r.turn.help, r.view(g, 500_000).turn.word], [550_000, null, word]);
});

// Plays to the end of round three with the scores level.
function tied(n = 4) {
  const { r, ps } = setup(n);
  while (r.round < 2) for (const l of r.view(SCREEN).desk[r.round]) { const round = r.round; r.setList(SCREEN, round, l.i, l.i % 2); if (r.round !== round) break; }
  const last = r.view(SCREEN).desk[2];
  for (const l of last) r.setList(SCREEN, 2, l.i, l.i % 2);
  return { r, ps };
}
const race = (r, k, ms) => { r.go(r.giverId, 0); for (let i = 0; i < k; i++) r.got(r.giverId, r.turn.seq, ms); if (r.turn) r.endTurn('time', null, ms); };

test('a tie goes to a tiebreaker: ten new words each, faster team wins', () => {
  for (const faster of [true, false]) {
    const { r, ps } = tied();
    assert.deepEqual([r.phase, r.round, r.scores.map(x => x.reduce((a, b) => a + b))], ['ready', 3, [6, 6]]);
    const [a, b] = r.tie.words, all = ps.flatMap(p => p.words);
    assert.deepEqual([a.length, b.length, new Set([...a, ...b]).size], [10, 10, 20]);
    assert.ok([...a, ...b].every(w => all.includes(w)));
    const first = r.team;
    r.go(r.giverId, 0);
    assert.equal(r.turn.cur.words, r.tie.words[first]);
    assert.equal(r.view(SCREEN, 0).turn.up, 180_000);
    r.endTurn = r.endTurn.bind(r);
    for (let i = 0; i < 10; i++) r.got(r.giverId, r.turn.seq, 41_300);
    assert.deepEqual([r.phase, r.team, r.tie.results[first]], ['ready', 1 - first, { ms: 41_300, got: 10 }]);
    r.go(r.giverId, 0);
    assert.deepEqual([r.turn.endsAt, r.view(SCREEN, 0).turn.up], [41_300, null]); // has to beat it
    if (faster) for (let i = 0; i < 10; i++) r.got(r.giverId, r.turn.seq, 41_299);
    else { for (let i = 0; i < 9; i++) r.got(r.giverId, r.turn.seq, 10); r.endTurn(); }
    assert.deepEqual([r.phase, r.view(SCREEN).winner], ['over', faster ? 1 - first : first]);
    assert.deepEqual(r.scores.map(x => x.reduce((a, b) => a + b)), [6, 6]); // no extra points
  }
});

test('tiebreaker: finishing beats not finishing, then more words, then two new lists', () => {
  let { r } = tied(), first = r.team;
  race(r, 7, 1000); race(r, 10, 170_000);
  assert.equal(r.view(SCREEN).winner, 1 - first);
  ({ r } = tied()); first = r.team;
  race(r, 7, 1000); race(r, 6, 1000);
  assert.equal(r.view(SCREEN).winner, first);
  ({ r } = tied()); first = r.team;
  const was = r.tie.words;
  race(r, 7, 1000); race(r, 7, 1000);
  assert.deepEqual([r.phase, r.tie.n, r.tie.results, r.bowl.length, r.team], ['ready', 2, [null, null], 2, first]);
  assert.notDeepEqual(r.tie.words, was);
  race(r, 10, 1000); race(r, 10, 900);
  assert.equal(r.view(SCREEN).winner, 1 - first);
});

test('tiebreaker: pausing does not cost time, undo and overrides behave', () => {
  const { r } = tied(), first = r.team, g = r.giverId;
  assert.throws(() => r.setNext(SCREEN, r.queue[1 - first][0]), /other team/);
  r.go(g, 0);
  r.pause(g, 5_000); r.resume(g, 90_000);
  for (let i = 0; i < 9; i++) r.got(g, r.turn.seq, 95_000);
  r.undo(g, r.turn.seq, 95_000);
  assert.equal(r.turn.got.length, 8);
  assert.equal(r.view(SCREEN).desk.length, 3);
  assert.throws(() => r.setList(SCREEN, 3, 0, 1, 95_000));
  for (let i = 0; i < 2; i++) r.got(g, r.turn.seq, 95_000);
  assert.equal(r.tie.results[first].ms, 10_000);
  r.adjust(SCREEN, first, 1); // the host settles it on points instead
  race(r, 10, 1);
  assert.equal(r.view(SCREEN).winner, first);
});

test('the host can call a tiebreaker if changes leave the final score level', () => {
  const { r } = setup(4);
  while (r.phase !== 'over') { if (r.phase === 'ready') r.go(r.giverId, 0); finish(r); }
  const [a, b] = [r.total(0), r.total(1)];
  assert.throws(() => r.tiebreak(SCREEN), /winner/);
  for (let i = 0; i < Math.abs(a - b); i++) r.adjust(SCREEN, a < b ? 0 : 1, 1);
  assert.equal(r.view(SCREEN).winner, null);
  r.tiebreak(SCREEN);
  assert.deepEqual([r.phase, r.round, !!r.giverId], ['ready', 3, true]);
});

test('a tiebreaker still works when everyone wrote the same words', () => {
  const r = new Room();
  const ps = Array.from({ length: 4 }, (_, i) => r.join('Q' + i, FISH_KEYS[i]));
  for (const p of ps) r.setWords(p.id, list(1));
  r.split(r.hostId); r.start(r.hostId);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) r.setList(SCREEN, k, i, i % 2);
  assert.deepEqual(r.tie.words.map(l => new Set(l).size), [10, 10]);
});

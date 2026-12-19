// ===================================================================
// check-hearts.mjs — hearts 98's rules, bots and wire, under node
//
//   the deck      52 cards, thirteen each, the same seed the same deal
//   passing       left, right, across, hold; three cards, from your own hand,
//                 once; the cards land where they should and stay hidden
//   first trick   the two of clubs leads; no hearts and no queen of spades,
//                 unless points are all a hand has
//   hearts        not led until broken (the queen does not break them), unless
//                 hearts are all that is left
//   scoring       hearts 1, the queen 13, 26 a hand; the moon: 0 and 26 each
//                 (78); the game ends at the target and the lowest score wins
//   the bots      thousands of seeded games at every level: every move legal
//                 by an independent referee, every hand 26 or 78, moons shot;
//                 normal beats easy, hard beats normal, hard sees a moon coming
//   the wire      a seat's view hides every other hand and every other pass;
//                 a guest's action is read and checked, never believed; a seat
//                 left becomes a bot and comes back
//   the page      both scripts load, the game registers with the lobby
//
//   node .github/scripts/check-hearts.mjs
// ===================================================================
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const S = require(path.join(ROOT, 'games/hearts/hearts-sim.js'));

let failures = 0, checks = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail !== undefined ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');
const C = (s, r) => S.card(s, r);
const [CL, DI, HE, SP] = [0, 1, 2, 3];
const Q = S.QUEEN, TWO = S.TWO_CLUBS;
const clone = o => JSON.parse(JSON.stringify(o));
const sorted = a => a.slice().sort((x, y) => x - y).join();
// a hand in play with the cards we want where we want them
function playState(o) {
    const st = S.newMatch({ seed: 1, seats: [] });
    Object.assign(st, { phase: 'play', trick: [], trickNo: 3, broken: false, turn: 0, leader: 0 }, o);
    return st;
}
function passAll(st, pick) {
    for (let s = 0; s < 4; s++) if (!st.passes[s]) S.act(st, s, pick ? pick(st, s) : S.bot(st, s));
}

// an independent referee: what the rules allow, written out again
function referee(st, seat, c) {
    const h = st.hands[seat];
    if (seat !== st.turn || !h.includes(c)) return 'not your card or not your turn';
    const suit = x => Math.floor(x / 13);
    if (!st.trick.length) {
        if (st.trickNo === 0) return c === TWO ? '' : 'the first lead must be the two of clubs';
        if (suit(c) === HE && !st.broken && h.some(x => suit(x) !== HE)) return 'led a heart before hearts were broken';
        return '';
    }
    const led = suit(st.trick[0].c);
    if (suit(c) !== led && h.some(x => suit(x) === led)) return 'did not follow suit';
    if (st.trickNo === 0 && suit(c) !== led) {
        const pts = x => x === Q || suit(x) === HE;
        if (pts(c) && h.some(x => !pts(x))) return 'points on the first trick with a clean card in hand';
        if (c === Q && h.some(x => suit(x) === HE)) return 'the queen on the first trick with a heart to throw instead';
    }
    return '';
}
// one whole game; every move goes past the referee and every hand is added up
function playGame(seed, levels, o) {
    const st = S.newMatch({ seed, seats: [], to: (o && o.to) || 100 });
    const out = { st, err: '', hands: 0, moons: 0, moonBy: [0, 0, 0, 0], passesOk: true, sums: true };
    let guard = 0;
    while (!st.over && guard++ < 100000) {
        if (st.phase === 'pass') {
            const before = st.hands.map(h => h.slice());
            const dir = S.PASS[st.pass].by;
            const sent = [];
            for (let s = 0; s < 4; s++) {
                st.level = levels[s];
                const a = S.bot(st, s);
                sent[s] = a.cards;
                if (!S.act(st, s, a)) { out.err = 'pass refused'; return out; }
            }
            for (let s = 0; s < 4; s++) {
                const to = (s + dir) % 4;
                const expected = before[to].filter(c => !sent[to].includes(c)).concat(sent[s]);
                if (sorted(expected) !== sorted(st.hands[to]) || sorted(st.got[to]) !== sorted(sent[s])) out.passesOk = false;
            }
        } else if (st.turn >= 0) {
            st.level = levels[st.turn];
            const a = S.bot(st, st.turn);
            const why = a && a.t === 'play' ? referee(st, st.turn, a.c) : 'no move';
            if (why) { out.err = 'seed ' + seed + ' hand ' + (st.handNo + 1) + ' trick ' + (st.trickNo + 1) + ': ' + why + ' (' + JSON.stringify(a) + ')'; return out; }
            if (!S.act(st, st.turn, a)) { out.err = 'seed ' + seed + ': the sim refused a move the referee allowed'; return out; }
        } else {
            if (st.phase === 'handEnd') {
                const r = st.summary;
                out.hands++;
                const sum = r.pts.reduce((a, b) => a + b, 0), raw = r.raw.reduce((a, b) => a + b, 0);
                if (raw !== 26 || (r.moon >= 0 ? sum !== 78 : sum !== 26)) out.sums = false;
                if (r.moon >= 0) { out.moons++; out.moonBy[r.moon]++; }
            }
            if (!S.advance(st)) { out.err = 'stuck in ' + st.phase; return out; }
        }
    }
    // the last hand is scored inside the move that ended the game
    if (st.over) {
        const r = st.summary;
        out.hands++;
        const sum = r.pts.reduce((a, b) => a + b, 0);
        if (r.raw.reduce((a, b) => a + b, 0) !== 26 || (r.moon >= 0 ? sum !== 78 : sum !== 26)) out.sums = false;
        if (r.moon >= 0) { out.moons++; out.moonBy[r.moon]++; }
    } else out.err = out.err || 'never ended';
    return out;
}

// ===================================================================
section('the deck');
// ===================================================================
{
    const a = S.newMatch({ seed: 42, seats: [{ id: 'a', name: 'ana' }] });
    const all = a.hands.flat();
    expect(all.length === 52 && new Set(all).size === 52 && all.every(c => c >= 0 && c < 52) && a.hands.every(h => h.length === 13), 'all 52 cards dealt, thirteen each, no card twice');
    const b = S.newMatch({ seed: 42, seats: [{ id: 'a', name: 'ana' }] });
    expect(JSON.stringify(a.hands) === JSON.stringify(b.hands), 'the same seed deals the same hands');
    expect(JSON.stringify(a.hands) !== JSON.stringify(S.newMatch({ seed: 43, seats: [] }).hands), 'another seed deals other hands');
    expect(a.n === 4 && a.seats[0].name === 'ana' && !a.seats[0].bot && a.seats.slice(1).every(p => p.bot), 'one person and three bots');
    expect(a.to === 100 && a.level === 'normal' && S.newMatch({ seed: 1, to: 50, level: 'hard' }).to === 50 && S.newMatch({ seed: 1, to: 77, level: 'silly' }).to === 100, 'play to 100 or 50, normal bots unless told; nonsense falls back');
    expect(S.label(C(HE, 14)) === 'A\u2665' && S.label(Q) === 'Q\u2660' && S.points(Q) === 13 && S.points(C(HE, 2)) === 1 && S.points(C(SP, 14)) === 0, 'card names and points');
}

// ===================================================================
section('passing');
// ===================================================================
{
    const st = S.newMatch({ seed: 5, seats: [] });
    expect(st.phase === 'pass' && st.pass === 0 && st.turn === -1, 'hand one starts with a pass to the left, nobody to play yet');
    const h0 = st.hands[0];
    expect(!S.act(st, 0, { t: 'pass', cards: h0.slice(0, 2) }), 'two cards are refused');
    expect(!S.act(st, 0, { t: 'pass', cards: [h0[0], h0[0], h0[1]] }), 'the same card twice is refused');
    expect(!S.act(st, 0, { t: 'pass', cards: [h0[0], h0[1], st.hands[1][0]] }), 'somebody else\'s card is refused');
    expect(!S.act(st, 0, { t: 'play', c: h0[0] }), 'and so is playing before the pass');
    const mine = h0.slice(0, 3);
    expect(S.act(st, 0, { t: 'pass', cards: mine }) && !S.act(st, 0, { t: 'pass', cards: h0.slice(3, 6) }), 'three of your own pass, once');
    expect(st.hands[0].length === 13 && st.phase === 'pass', 'nothing moves until everybody has passed');
    const before = st.hands.map(h => h.slice());
    const sent = [mine];
    for (let s = 1; s < 4; s++) { sent[s] = st.hands[s].slice(-3); S.act(st, s, { t: 'pass', cards: sent[s] }); }
    expect(st.phase === 'play' && st.hands.every(h => h.length === 13), 'then the cards change hands at once and play starts');
    expect(sorted(st.hands[1]) === sorted(before[1].filter(c => !sent[1].includes(c)).concat(mine)) && sorted(st.got[1]) === sorted(mine), 'left means the next seat: seat 1 has what seat 0 passed');
    // the four directions, round and round
    const dirs = [];
    const g = S.newMatch({ seed: 9, seats: [] });
    for (let h = 0; h < 5; h++) {
        dirs.push(S.PASS[g.pass].id + (g.phase === 'pass' ? '' : '*'));
        if (g.phase === 'pass') passAll(g);
        while (g.phase !== 'handEnd' && !g.over) { if (g.turn >= 0) S.act(g, g.turn, S.bot(g, g.turn)); else S.advance(g); }
        if (g.over) break;
        S.advance(g);
    }
    expect(dirs.join() === 'left,right,across,hold*,left', 'left, right, across, then a hand with no passing (* straight to play), and round again', dirs.join());
    expect(S.passTarget({ pass: 1 }, 0) === 3 && S.passTarget({ pass: 2 }, 1) === 3 && S.passTarget({ pass: 0 }, 3) === 0, 'right is the seat before, across the one opposite');
}

// ===================================================================
section('the first trick');
// ===================================================================
{
    const st = S.newMatch({ seed: 11, seats: [] });
    passAll(st);
    const lead = st.hands.findIndex(h => h.includes(TWO));
    expect(st.turn === lead && S.legal(st, lead).map(o => o.c).join() === String(TWO), 'whoever holds the two of clubs leads, and it has to be the two');
    let t = playState({ trickNo: 0, trick: [{ s: 3, c: TWO }] });
    t.hands[0] = [C(HE, 5), Q, C(DI, 9), C(SP, 4)];
    expect(sorted(S.legal(t, 0).map(o => o.c)) === sorted([C(DI, 9), C(SP, 4)]), 'void in clubs: no heart and no queen on the first trick');
    t.hands[0] = [C(HE, 5), Q, C(HE, 9)];
    expect(sorted(S.legal(t, 0).map(o => o.c)) === sorted([C(HE, 5), C(HE, 9)]), 'nothing but points: a heart may go, still not the queen');
    t.hands[0] = [Q];
    expect(S.legal(t, 0).map(o => o.c).join() === String(Q), 'and the queen only when she is all there is');
    t.hands[0] = [C(CL, 9), C(HE, 9)];
    expect(S.legal(t, 0).map(o => o.c).join() === String(C(CL, 9)), 'holding a club: follow suit');
    t = playState({ trickNo: 1, trick: [{ s: 3, c: C(CL, 4) }] });
    t.hands[0] = [C(HE, 5), Q, C(DI, 9)];
    expect(S.legal(t, 0).length === 3, 'from the second trick on, points can be thrown');
}

// ===================================================================
section('hearts');
// ===================================================================
{
    const t = playState({});
    t.hands[0] = [C(HE, 2), C(CL, 5), C(SP, 9)];
    expect(sorted(S.legal(t, 0).map(o => o.c)) === sorted([C(CL, 5), C(SP, 9)]), 'hearts can not be led before they are broken');
    t.hands[0] = [C(HE, 2), C(HE, 9)];
    expect(S.legal(t, 0).length === 2, 'unless hearts are all you have');
    t.broken = true; t.hands[0] = [C(HE, 2), C(CL, 5)];
    expect(S.legal(t, 0).length === 2, 'once broken they can be led');
    // the queen does not break hearts; a heart thrown does
    const b = playState({ trick: [{ s: 3, c: C(DI, 4) }] });
    b.hands[0] = [Q, C(CL, 2)];
    S.act(b, 0, { t: 'play', c: Q });
    expect(!b.broken, 'the queen of spades does not break hearts');
    const b2 = playState({ trick: [{ s: 3, c: C(DI, 4) }] });
    b2.hands[0] = [C(HE, 3), C(CL, 2)];
    S.act(b2, 0, { t: 'play', c: C(HE, 3) });
    expect(b2.broken && b2.log[b2.log.length - 1].broke === true, 'a heart thrown on a diamond breaks them, and says so');
    // following, and who takes it
    const f = playState({ trick: [{ s: 3, c: C(SP, 10) }] });
    f.hands[0] = [C(SP, 3), C(SP, 14), C(HE, 9)];
    expect(sorted(S.legal(f, 0).map(o => o.c)) === sorted([C(SP, 3), C(SP, 14)]), 'follow suit when you can');
    expect(S.trickWinner([{ s: 0, c: C(DI, 10) }, { s: 1, c: C(HE, 14) }, { s: 2, c: C(DI, 12) }, { s: 3, c: C(SP, 14) }]) === 2, 'the highest card of the suit led takes it; aces of other suits count for nothing');
    expect(!S.act(f, 1, { t: 'play', c: f.hands[1][0] }), 'out of turn: refused');
}

// ===================================================================
section('scoring');
// ===================================================================
{
    // the last trick of a hand where seat 2 took everything but one heart
    const mk = (pts, taken) => {
        const st = playState({ trickNo: 12, pts, cardsTaken: taken });
        st.hands = [[C(CL, 3)], [C(CL, 4)], [C(CL, 5)], [C(CL, 6)]];
        st.turn = 0;
        for (let s = 0; s < 4; s++) S.act(st, st.turn, { t: 'play', c: st.hands[st.turn][0] });
        S.advance(st);
        return st;
    };
    const plain = mk([0, 1, 25, 0], [[], [C(HE, 2)], [Q], []]);
    expect(plain.phase === 'handEnd' && plain.summary.pts.join() === '0,1,25,0' && plain.scores.join() === '0,1,25,0', 'a hand: what each took, 26 in all', plain.summary.pts.join());
    expect(plain.summary.queen === 2, 'and who got the queen');
    const moon = mk([0, 0, 26, 0], [[], [], [Q], []]);
    expect(moon.summary.moon === 2 && moon.summary.pts.join() === '26,26,0,26' && moon.scores.reduce((a, b) => a + b, 0) === 78, 'all 26 to one seat: the moon. 0 for them, 26 for everybody else', moon.summary.pts.join());
    expect(moon.log.some(e => e.e === 'moon' && e.s === 2), 'and the table hears about it');
    // the end of a game: the lowest score wins, ties share it
    const end = playState({ trickNo: 12, pts: [0, 10, 3, 13], scores: [80, 60, 60, 90] });
    end.hands = [[C(CL, 3)], [C(CL, 4)], [C(CL, 5)], [C(CL, 6)]];
    for (let s = 0; s < 4; s++) S.act(end, end.turn, { t: 'play', c: end.hands[end.turn][0] });
    S.advance(end);
    expect(end.over && end.phase === 'over' && end.scores.join() === '80,70,63,103' && end.winners.join() === '2', 'somebody past 100? the game is over and the lowest score wins', end.scores.join());
    const tie = playState({ trickNo: 12, pts: [0, 0, 26 - 13, 13], scores: [40, 40, 45, 60] });
    tie.to = 50;
    tie.hands = [[C(CL, 3)], [C(CL, 4)], [C(CL, 5)], [C(CL, 6)]];
    for (let s = 0; s < 4; s++) S.act(tie, tie.turn, { t: 'play', c: tie.hands[tie.turn][0] });
    S.advance(tie);
    expect(tie.over && tie.winners.join() === '0,1', 'playing to 50, two at the bottom share the win');
    expect(!S.advance(tie) && !S.act(tie, 0, { t: 'play', c: C(CL, 3) }), 'a finished game takes no more moves');
}

// ===================================================================
section('the bots: thousands of seeded games');
// ===================================================================
{
    let games = 0, hands = 0, moons = 0, err = '', passesOk = true, sums = true, noEnd = 0;
    const mixes = [['easy', 'easy', 'easy', 'easy'], ['normal', 'normal', 'normal', 'normal'], ['hard', 'hard', 'hard', 'hard'], ['easy', 'normal', 'hard', 'normal'], ['hard', 'easy', 'easy', 'hard']];
    const t0 = Date.now();
    for (let seed = 1; seed <= 2000 && !err; seed++) {
        const mix = mixes[seed % mixes.length];
        const r = playGame(seed * 2654435761 >>> 0, mix, { to: seed % 4 ? 100 : 50 });
        if (r.err) { err = r.err; break; }
        games++; hands += r.hands; moons += r.moons;
        if (!r.passesOk) passesOk = false;
        if (!r.sums) sums = false;
        if (!r.st.winners.length || r.st.winners.some(w => r.st.scores[w] !== Math.min(...r.st.scores)) || Math.max(...r.st.scores) < r.st.to) noEnd++;
    }
    expect(!err && games === 2000, '2000 games at every level and mix of levels, every move passed by the referee', err || hands + ' hands in ' + (Date.now() - t0) + ' ms');
    expect(passesOk, 'every pass landed in the right hand, three cards each way');
    expect(sums, 'every hand scored 26 points, or 78 on a moon');
    expect(!noEnd, 'every game ended at its target with the lowest score winning', noEnd + ' wrong');
    expect(moons > 0, 'and somebody shot the moon now and then', moons + ' moons in ' + hands + ' hands');
    // the levels against each other: points per hand for seat 0 against three of another level
    const per = (me, them, n) => {
        let mine = 0, theirs = 0, h = 0, wins = 0;
        for (let seed = 1; seed <= n; seed++) {
            const r = playGame(seed * 7919, [me, them, them, them]);
            for (const row of r.st.history) { mine += row.pts[0]; theirs += (row.pts[1] + row.pts[2] + row.pts[3]) / 3; }
            h += r.st.history.length;
            if (r.st.winners.includes(0)) wins++;
        }
        return { mine: mine / h, theirs: theirs / h, wins: wins / n };
    };
    const ne = per('normal', 'easy', 300);
    expect(ne.mine < ne.theirs * 0.5, 'normal takes far fewer points than easy bots', ne.mine.toFixed(2) + ' a hand against ' + ne.theirs.toFixed(2) + ', wins ' + (100 * ne.wins).toFixed(0) + '%');
    const hn = per('hard', 'normal', 400);
    expect(hn.mine < hn.theirs && hn.wins > 0.28, 'hard beats normal', hn.mine.toFixed(2) + ' a hand against ' + hn.theirs.toFixed(2) + ', wins ' + (100 * hn.wins).toFixed(0) + '% (a fair share is 25%)');
    const nh = per('normal', 'hard', 400);
    expect(nh.mine > nh.theirs, 'and normal loses to hard', nh.mine.toFixed(2) + ' against ' + nh.theirs.toFixed(2));
}

// ===================================================================
section('the bots: the queen, the moon');
// ===================================================================
{
    // void in the suit led with the queen in hand: she goes
    for (const level of ['normal', 'hard']) {
        const st = playState({ level, trick: [{ s: 3, c: C(DI, 9) }] });
        st.hands[0] = [Q, C(CL, 3), C(HE, 12), C(SP, 4)];
        expect(S.bot(st, 0).c === Q, level + ': void, the queen goes first');
    }
    // under a higher spade: the queen ducks out
    const u = playState({ trick: [{ s: 3, c: C(SP, 14) }] });
    u.hands[0] = [Q, C(SP, 3)];
    expect(S.bot(u, 0).c === Q, 'an ace of spades on the table: the queen is thrown under it');
    // never lead the ace of spades into a queen still out
    const l = playState({ broken: true });
    l.hands[0] = [C(SP, 14), C(DI, 4), C(CL, 9)];
    expect(S.bot(l, 0).c !== C(SP, 14), 'normal does not lead the ace of spades while the queen is out');
    // passing: the queen and the high spades go
    const p = S.newMatch({ seed: 3, seats: [], level: 'normal' });
    p.hands[0] = [Q, C(SP, 14), C(SP, 13), C(CL, 2), C(CL, 3), C(CL, 4), C(DI, 2), C(DI, 3), C(DI, 4), C(HE, 2), C(HE, 3), C(HE, 4), C(HE, 5)];
    expect(sorted(S.bot(p, 0).cards) === sorted([Q, C(SP, 14), C(SP, 13)]), 'normal passes the queen and the high spades it can not protect');
    // seeing a moon coming: seat 1 has every point so far, plenty of them
    const m = playState({ level: 'hard', trickNo: 8, pts: [0, 19, 0, 0], cardsTaken: [[], [Q, C(HE, 2), C(HE, 3), C(HE, 4), C(HE, 5), C(HE, 6), C(HE, 7)], [], []] });
    expect(S.moonThreat(m, 0) === 1 && S.moonThreat(m, 1) === -1, 'hard sees a moon coming from somebody else');
    m.trick = [{ s: 1, c: C(DI, 9) }, { s: 2, c: C(HE, 9) }];
    m.turn = 3;
    m.hands[3] = [C(DI, 4), C(DI, 13)];
    expect(S.bot(m, 3).c === C(DI, 13), 'and takes a trick with a heart in it off the shooter, to stop it');
    m.trick = [{ s: 1, c: C(DI, 9) }];
    m.turn = 2;
    m.hands[2] = [C(HE, 10), C(CL, 4)];
    expect(S.bot(m, 2).c === C(CL, 4), 'void, it throws the shooter nothing that counts');
    const nrm = clone(m); nrm.level = 'normal';
    expect(S.bot(nrm, 2).c === C(HE, 10), 'where normal would have thrown the heart');
}

// ===================================================================
section('the wire');
// ===================================================================
{
    const st = S.newMatch({ seed: 21, seats: [{ id: 'h', name: 'host' }, { id: 'g', name: 'guest' }] });
    S.act(st, 0, { t: 'pass', cards: st.hands[0].slice(0, 3) });
    const v = S.view(st, 1);
    expect(v.hands[1].join() === st.hands[1].join() && [0, 2, 3].every(i => v.hands[i].length === 13 && v.hands[i].every(c => c === -1)), 'a seat sees its own thirteen and only the backs of the others');
    expect(v.passes[0].every(c => c === -1) && v.passes[1] === null && v.rng === undefined && v.me === 1, 'it knows the host has passed, not what; and not the rng');
    expect(S.legal(v, 0).length === 0 && S.legal(v, 1).length === 1, 'a hidden hand has no moves in a view; mine has its pass');
    passAll(st);
    const v2 = S.view(st, 1);
    expect(v2.got[1].length === 3 && [0, 2, 3].every(i => !v2.got[i].length) && JSON.stringify(v2).length < 4000, 'after the swap a seat sees what it was passed, nobody else\'s, and the view is small', JSON.stringify(v2).length + ' bytes');
    expect(S.readAction({ t: 'play', c: 12 }).c === 12 && S.readAction({ t: 'pass', cards: [1, 2, 3] }).cards.join() === '1,2,3', 'a well formed action reads');
    const junk = [null, 'x', { t: 'cheat' }, { t: 'play', c: 99 }, { t: 'play', c: 1.5 }, { t: 'play', c: '3' }, { t: 'pass', cards: [1, 2] }, { t: 'pass', cards: [1, 2, 60] }, { t: 'pass', cards: 'abc' }, { t: '__proto__' }];
    expect(junk.every(d => S.readAction(d) === null), 'junk, out of range cards and short passes do not', junk.length + ' tried');
    const other = st.hands[(st.turn + 1) % 4][0];
    expect(!S.act(st, st.turn, { t: 'play', c: other }), 'a card from somebody else\'s hand is refused');
    const before = JSON.stringify(st);
    expect(!S.act(st, (st.turn + 1) % 4, { t: 'play', c: other }) && JSON.stringify(st) === before, 'out of turn: refused, and nothing changed');
    expect(S.seatBot(st, 1) && st.seats[1].bot && st.seats[1].left && !S.seatBot(st, 1), 'a seat whose player left becomes a bot, once');
    expect(S.seatBack(st, 1) && !st.seats[1].bot && !st.seats[1].left && !S.seatBack(st, 1) && !S.seatBack(st, 2), 'and is theirs again when they come back; a bot that never was a person stays a bot');
    const a = playGame(99, ['hard', 'normal', 'easy', 'hard']), b = playGame(99, ['hard', 'normal', 'easy', 'hard']);
    expect(JSON.stringify(a.st.scores) === JSON.stringify(b.st.scores) && a.st.evN === b.st.evN, 'the same seed plays the same game twice', a.st.scores.join());
    // a bot in a view (a guest on autopilot) picks what the host's bot would
    const h = S.newMatch({ seed: 31, seats: [], level: 'hard' });
    passAll(h);
    let same = true;
    for (let k = 0; k < 40 && !h.over; k++) {
        if (h.turn < 0) { S.advance(h); continue; }
        const x = S.bot(h, h.turn), y = S.bot(S.view(h, h.turn), h.turn);
        if (JSON.stringify(x) !== JSON.stringify(y)) same = false;
        S.act(h, h.turn, x);
    }
    expect(same, 'a bot sees nothing more than its own view: the same move from either');
}

// ===================================================================
section('the page');
// ===================================================================
{
    const read = f => { const p = path.join(ROOT, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
    const sim = read('games/hearts/hearts-sim.js'), game = read('games/hearts/hearts.js');
    const registered = [];
    const scope = createTestScope({ window: {} });
    scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
    let loaded = true;
    try {
        loadGameScript(sim || '', scope, 'hearts-sim.js');
        loadGameScript(game || '', scope, 'hearts.js');
    } catch (e) { loaded = false; console.log('        ' + e.message); }
    expect(loaded && typeof scope.window.startHearts === 'function' && scope.window.HEARTS_ENGINE, 'both scripts load without a page, and window.startHearts exists');
    const g = registered.find(r => r.id === 'hearts');
    expect(g && g.name === 'hearts 98' && typeof g.start === 'function' && typeof g.startSolo === 'function' && typeof g.paintAvatar === 'function', 'the game registers with the lobby as hearts 98');
    const netplay = read('games/netplay.js');
    expect(netplay.includes("id: 'hearts'") && netplay.includes("'games/hearts/hearts-sim.js', 'games/hearts/hearts.js'"), 'the lobby lists it with its scripts');
    expect(!/Math\.random/.test(sim), 'the rules never roll Math.random');
    expect(['hearts_win', 'hearts_moon', 'hearts_online'].every(id => game.includes("'" + id + "'")), 'it unlocks its three achievements');
    expect(['mrhakan98-hearts-prefs', 'mrhakan98-hearts-stats', 'mrhakan98-hearts-save'].every(k => game.includes(k)) && (game.match(/localStorage\./g) || []).length === (game.match(/try \{[^}]*localStorage\./g) || []).length, 'its storage keys are the ones the backups know, every touch in a try');
    const join = read('join/hearts/index.html');
    const jpg = fs.readFileSync(path.join(ROOT, 'join/hearts/preview.jpg'));
    expect(/og:image" content="https:\/\/mrhakan\.github\.io\/join\/hearts\/preview\.jpg"/.test(join) && jpg[0] === 0xff && jpg[1] === 0xd8, 'join/hearts/ has a page and a jpeg preview');
    expect(!fs.readFileSync(path.join(ROOT, 'join/kartz/preview.jpg')).equals(jpg), 'and the preview is its own, not a copy of another game\'s');
}

console.log('\n' + (failures ? failures + ' of ' + checks + ' hearts checks FAILED' : checks + ' hearts checks passed'));
process.exit(failures ? 1 : 0);

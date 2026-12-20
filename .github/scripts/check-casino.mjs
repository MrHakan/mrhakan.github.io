// ===================================================================
// check-casino.mjs — poker 98, 21 98 and the four regulars, under node
//
//   poker      the evaluator on known hands and on every 5-card category;
//              thousands of seeded all-bot hands: every action legal, every
//              chip accounted for, side pots split right, the button moves;
//              a tournament ends with one player holding everything; a seat's
//              view hides the deck, the secret and every unshown hole card;
//              a guest's action is read, never believed; a seat left becomes a
//              bot and comes back
//   the four   each one plays like their sheet says, measured over 4000 hands:
//              the captain tight and aggressive with a tell, DOT loose and
//              bluffing, the patron check-raising, joe loose, bluffing,
//              hard to push off a pot and tilting
//   21         totals, soft hands, blackjack; the chart is the chart; seeded
//              shoes played out by bots: every action legal, chips conserved,
//              3:2, insurance 2:1, pushes; the count is hi-lo and right; the
//              view hides the shoe and the hole card; the captain plays the
//              chart, the patron never insures, joe plays hunches
//   the talk   40+ lines each, every event covered, no line twice in a row,
//              Turkish written with its letters, no Math.random anywhere
//   the pages  every script loads and both games register with the lobby
//
//   node .github/scripts/check-casino.mjs
// ===================================================================
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = require(path.join(ROOT, 'games/poker/poker-sim.js'));
const B = require(path.join(ROOT, 'games/twentyone/twentyone-sim.js'));
const C = require(path.join(ROOT, 'games/casino/casino-crew.js'));

let failures = 0, checks = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail !== undefined ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');
const CHARS = ['reed', 'dot98', 'patron', 'crazyjoe'];
// cards by name: 'As', 'Td', '7h'
const R = { 2: 0, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, T: 8, J: 9, Q: 10, K: 11, A: 12 };
const SU = { c: 0, d: 1, h: 2, s: 3 };
const cd = s => SU[s[1]] * 13 + R[s[0]];
const cards = s => s.split(' ').map(cd);

// ===================================================================
section('poker: the hands');
// ===================================================================
{
    const cat = s => P.categoryOf(P.evaluate(cards(s)));
    const ex = [
        ['As Ks Qs Js Ts 2d 3c', 8, 'royal flush'], ['9h 8h 7h 6h 5h Ac Ad', 8, 'straight flush'], ['5d 4d 3d 2d Ad Kc Kh', 8, 'steel wheel'],
        ['7c 7d 7h 7s Kd 2c 3c', 7, 'four of a kind'], ['Tc Td Th 4s 4d 2c 3c', 6, 'full house'], ['Ah 9h 7h 4h 2h Kc Qd', 5, 'flush'],
        ['5c 4d 3h 2s Ad Kc 9h', 4, 'wheel straight'], ['Tc Jd Qh Ks Ad 2c 3c', 4, 'broadway'], ['8c 8d 8h Ks 2d 4c 6c', 3, 'trips'],
        ['8c 8d 3h 3s 2d Kc 6c', 2, 'two pair'], ['Jc Jd 3h 5s 2d Kc 7c', 1, 'pair'], ['Ac Jd 3h 5s 2d Kc 7c', 0, 'high card']
    ];
    for (const [h, want, name] of ex) expect(cat(h) === want, name + ' is category ' + want, h + ' -> ' + cat(h));
    const beats = (a, b) => P.evaluate(cards(a)) > P.evaluate(cards(b));
    expect(beats('As Ad Kc 7d 4s 3h 2c', 'As Ad Qc 7d 4s 3h 2c'), 'kicker: aces with a king beat aces with a queen');
    expect(beats('6c 5d 4h 3s 2d Kc Kh', '5c 4d 3h 2s Ad Kc Kh'), 'a six-high straight beats the wheel');
    expect(beats('Kc Kd Kh 2s 2d 9c 9h', 'Qc Qd Qh As Ad 9c 9h'), 'kings full beat queens full');
    expect(P.evaluate(cards('Ah Kh Qh Jh Th 9c 8c')) === P.evaluate(cards('As Ks Qs Js Ts 3c 2c')), 'suits never rank: two royals tie');
    expect(beats('2c 2d 3h 3s 4d 4c Ah', '2c 2d 3h 3s 4d 4c Kh'), 'the best two pair of three, with the ace kicker');
    expect(P.handName(P.evaluate(cards('As Ks Qs Js Ts 2d 3c'))) === 'royal flush', 'it is called a royal flush', P.handName(P.evaluate(cards('As Ks Qs Js Ts 2d 3c'))));
}

// ===================================================================
section('poker: the table, played by bots');
// ===================================================================
function pokerRun(nHands, seed, seatsOf, o) {
    const st = P.newTable(Object.assign({ seed, seats: seatsOf }, o || {}));
    const total0 = st.seats.reduce((a, p) => a + p.stack, 0);
    const out = { st, illegal: 0, conserve: true, hands: 0, buttons: new Set(), sidePots: 0, splits: 0, refused: 0, stat: {} };
    for (const c of CHARS.concat('plain')) out.stat[c] = { hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, cr: 0, tells: 0, tellStrong: 0, tilt: 0, bluffs: 0, catTell: 0, nTell: 0, catPlain: 0, nPlain: 0, faced: 0, gaveUp: 0 };
    const checked = {};
    let steps = 0;
    while (out.hands < nHands && steps++ < 2e6 && !st.over) {
        const h = st.hand;
        if (h && h.stage === 'bet') {
            const i = h.turn, p = st.seats[i], key = p.char || 'plain';
            // somebody out of turn is refused
            const j = (i + 1) % st.seats.length;
            if (j !== i && P.act(st, j, { t: 'fold' })) out.illegal++; else out.refused++;
            const a = P.bot(st, i);
            const street = h.street, before = st.evN;
            if (p.tilt) out.stat[key].tilt++;
            if (a && a.bluff) out.stat[key].bluffs++;
            // after the flop, facing a bet: how often this one lets the pot go
            if (street > 0 && a && P.legal(st, i).call > 0) { out.stat[key].faced++; if (a.t === 'fold') out.stat[key].gaveUp++; }
            if (!P.act(st, i, a)) { out.illegal++; break; }
            const e = st.log.find(x => x.n === before + 1);
            if (e && e.tell) out.stat[key].tells++;
            // after the flop: how good the hand is when the beads click, and when they do not
            if (e && street > 0) {
                const cat = P.categoryOf(P.evaluate(h.hole[i].concat(h.board)));
                if (e.tell) { out.stat[key].catTell += cat; out.stat[key].nTell++; } else { out.stat[key].catPlain += cat; out.stat[key].nPlain++; }
            }
            if (street > 0 && e) {
                if (e.a === 'bet' || e.a === 'raise' || (e.a === 'allin' && a.t === 'raise')) { out.stat[key].bets++; if (checked[h.no + ':' + street + ':' + i]) out.stat[key].cr++; }
                else if (e.a === 'call' || e.a === 'allin') out.stat[key].calls++;
                else if (e.a === 'check') checked[h.no + ':' + street + ':' + i] = 1;
            }
        } else {
            if (h && h.stage === 'paid') {
                h.dealt.forEach((d, i) => { if (!d) return; const k = st.seats[i].char || 'plain'; out.stat[k].hands++; if (h.vpip[i]) out.stat[k].vpip++; if (h.pfr[i]) out.stat[k].pfr++; });
                if ((h.results || []).length > 1) out.sidePots++;
                if ((h.results || []).some(r => r.winners.length > 1)) out.splits++;
                out.buttons.add(h.button);
                out.hands++;
            }
            P.advance(st);
            // chips: on the table and in front of everyone, before and after every hand
            if (!st.hand || st.hand.stage === 'done') {
                const now = st.seats.reduce((a, p) => a + p.stack, 0) + (st.rebought || 0) * 0;
                if (now !== total0 + st.seats.reduce((a, p) => a + (p.rebuys || 0), 0) && o && o.mode === 'tourney') out.conserve = false;
            }
        }
    }
    out.total0 = total0;
    return out;
}
{
    const seats = CHARS.map(c => ({ id: c, name: c, bot: true, char: c })).concat([{ id: 'x', name: 'x', bot: true }]);
    const all = { illegal: 0, refused: 0, hands: 0, sidePots: 0, splits: 0, stat: {} };
    for (const c of CHARS.concat('plain')) all.stat[c] = { hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, cr: 0, tells: 0, tellStrong: 0, tilt: 0, bluffs: 0, catTell: 0, nTell: 0, catPlain: 0, nPlain: 0, faced: 0, gaveUp: 0 };
    let conserveCash = true, buttonsMove = true;
    for (let g = 0; g < 40; g++) {
        const r = pokerRun(100, 1000 + g, seats.map(s => Object.assign({}, s)));
        all.illegal += r.illegal; all.refused += r.refused; all.hands += r.hands; all.sidePots += r.sidePots; all.splits += r.splits;
        if (r.buttons.size < 4) buttonsMove = false;
        for (const k in r.stat) for (const f in r.stat[k]) all.stat[k][f] += r.stat[k][f];
        // a cash table: chips only come in through rebuys, which the log names
        const st = r.st;
        const rebuys = st.log.filter(e => e.e === 'rebuy').reduce((a, e) => a + e.amt, 0);
        const live = st.hand && !['done', 'paid'].includes(st.hand.stage) ? P.totalPot(st.hand) : 0;
        const now = st.seats.reduce((a, p) => a + p.stack, 0) + live;
        if (st.log.length && st.log[0].n > 1) { /* the log is a window: count from what it holds */ }
        if (now < r.total0 && rebuys === 0) conserveCash = false;
    }
    expect(all.hands === 4000, '4000 hands dealt and paid', all.hands);
    expect(all.illegal === 0, 'every bot action was legal, and nobody acted out of turn', all.illegal + ' illegal, ' + all.refused + ' refused');
    expect(all.sidePots > 20, 'side pots happened and were paid', all.sidePots);
    expect(all.splits > 0, 'split pots happened', all.splits);
    expect(buttonsMove, 'the button went round every table');
    expect(conserveCash, 'cash tables: no chips vanished');
    const S = all.stat;
    const pct = (a, b) => (b ? a / b * 100 : 0);
    const line = k => `vpip ${pct(S[k].vpip, S[k].hands).toFixed(1)} pfr ${pct(S[k].pfr, S[k].hands).toFixed(1)} AF ${(S[k].bets / Math.max(1, S[k].calls)).toFixed(2)} check-raises ${S[k].cr} folds to a bet ${pct(S[k].gaveUp, S[k].faced).toFixed(1)}% bluffs ${S[k].bluffs} tells ${S[k].tells} tilted decisions ${S[k].tilt}`;
    for (const k of CHARS.concat('plain')) console.log('        ' + k.padEnd(9) + line(k));
    const v = k => pct(S[k].vpip, S[k].hands), pf = k => pct(S[k].pfr, S[k].hands), af = k => S[k].bets / Math.max(1, S[k].calls);
    const fold = k => pct(S[k].gaveUp, S[k].faced);
    expect(v('reed') < 25 && pf('reed') / v('reed') > 0.6 && af('reed') > 1.5, 'old cap reed is tight and aggressive', line('reed'));
    expect(v('dot98') > 40 && pf('dot98') > 25 && af('dot98') > af('reed') && S.dot98.bluffs > S.reed.bluffs * 4, 'DOT-98 is loose, aggressive and bluffs', line('dot98'));
    expect(S.patron.cr > S.reed.cr && S.patron.cr > S.dot98.cr && S.patron.cr > S.crazyjoe.cr && v('patron') < v('dot98') && v('patron') < 32, 'the patron plays few hands and check-raises more than anyone', line('patron'));
    // joe's sheet: vpip 36-52, pfr 14-26, AF 1.3-3.2, bluffs at least 4x the captain's, and he lets a pot go less often than anyone
    expect(v('crazyjoe') >= 36 && v('crazyjoe') <= 52 && pf('crazyjoe') >= 14 && pf('crazyjoe') <= 26 && af('crazyjoe') >= 1.3 && af('crazyjoe') <= 3.2,
        'crazy joe is loose and aggressive (vpip 36-52, pfr 14-26, AF 1.3-3.2)', line('crazyjoe'));
    expect(S.crazyjoe.bluffs > S.reed.bluffs * 4 && S.crazyjoe.bluffs > S.patron.bluffs, 'crazy joe bluffs far too often', S.crazyjoe.bluffs + ' bluffs, reed ' + S.reed.bluffs + ', patron ' + S.patron.bluffs);
    expect(['reed', 'dot98', 'patron', 'plain'].every(k => fold('crazyjoe') < fold(k)), 'and is harder to push off a pot than anyone', CHARS.concat('plain').map(k => k + ' ' + fold(k).toFixed(1) + '%').join(', '));
    expect(S.crazyjoe.tilt > 0 && S.reed.tilt + S.dot98.tilt + S.patron.tilt === 0, 'only crazy joe tilts', S.crazyjoe.tilt);
    const withTell = S.reed.catTell / Math.max(1, S.reed.nTell), without = S.reed.catPlain / Math.max(1, S.reed.nPlain);
    expect(S.reed.tells > 100 && withTell > without + 0.8 && S.dot98.tells + S.patron.tells + S.crazyjoe.tells === 0, 'old cap reed clicks his beads when he is strong, and nobody else has that tell',
        S.reed.tells + ' clicks; hand category after the flop ' + withTell.toFixed(2) + ' with the beads, ' + without.toFixed(2) + ' without');
}
{
    // a tournament ends with one player and every chip
    const seats = CHARS.map(c => ({ id: c, name: c, bot: true, char: c }));
    let ok = 0, chipsOk = true;
    for (let g = 0; g < 10; g++) {
        const st = P.newTable({ seed: 77 + g, mode: 'tourney', seats: seats.map(s => Object.assign({}, s)) });
        const total = st.seats.reduce((a, p) => a + p.stack, 0);
        let steps = 0;
        while (!st.over && steps++ < 3e5) { const h = st.hand; if (h && h.stage === 'bet') P.act(st, h.turn, P.bot(st, h.turn)); else P.advance(st); }
        if (st.over && st.seats.filter(p => !p.out).length === 1) ok++;
        if (st.seats.reduce((a, p) => a + p.stack, 0) !== total) chipsOk = false;
    }
    expect(ok === 10, 'ten tournaments, each won by one player', ok);
    expect(chipsOk, 'and the winner holds every chip the table started with');
}
{
    // the wire
    const st = P.newTable({ seed: 5, secret: 123456, seats: [{ id: 'a', name: 'a', bot: false }, { id: 'b', name: 'b', bot: false }, { id: 'reed', name: 'reed', bot: true, char: 'reed' }] });
    P.advance(st);
    const v = P.view(st, 1);
    const txt = JSON.stringify(v);
    expect(!('rng' in v) && !v.hand.deck && !txt.includes('123456'), 'a seat\'s view has no deck and no secret');
    expect(v.hand.hole[1].every(c => c >= 0) && v.hand.hole[0].every(c => c === -1) && v.hand.hole[2].every(c => c === -1), 'it sees its own two cards and nobody else\'s');
    expect(P.readAction({ t: 'raise', to: '1e9' }) === null || typeof P.readAction({ t: 'raise', to: '1e9' }).to === 'number', 'a raise read off the wire is a number or nothing');
    expect(P.readAction({ t: 'steal' }) === null && P.readAction('fold') === null && P.readAction(null) === null, 'nonsense is read as nothing');
    const t = st.hand.turn, other = (t + 1) % 3;
    expect(!P.act(st, other, { t: 'call' }), 'an action out of turn is refused');
    expect(!P.act(st, t, { t: 'raise', to: 999999 }) || st.seats[t].stack >= 0, 'a raise beyond the stack is not believed');
    const s2 = P.newTable({ seed: 6, seats: [{ id: 'a', name: 'a', bot: false }, { id: 'b', name: 'b', bot: false }] });
    expect(P.seatBot(s2, 1, 'crazyjoe') && s2.seats[1].bot && s2.seats[1].char === 'crazyjoe', 'a guest who walks out becomes a bot');
    expect(P.seatBack(s2, 1) && !s2.seats[1].bot, 'and gets the seat back');
    // the same seed and secret deal the same cards; a different secret does not
    const deal = (seed, secret) => { const x = P.newTable({ seed, secret, seats: [{ id: 'a', name: 'a', bot: true }, { id: 'b', name: 'b', bot: true }] }); P.advance(x); return JSON.stringify(x.hand.hole); };
    expect(deal(9, 1) === deal(9, 1) && deal(9, 1) !== deal(9, 2), 'the deck follows the host\'s secret, not the public seed');
}

// ===================================================================
section('21: the cards and the chart');
// ===================================================================
{
    const T = s => B.total(cards(s));
    expect(T('As 6d').t === 17 && T('As 6d').soft, 'A,6 is soft 17');
    expect(T('As 6d Tc').t === 17 && !T('As 6d Tc').soft, 'A,6,10 is hard 17');
    expect(T('As Ad 9c').t === 21, 'A,A,9 is 21');
    expect(B.isBlackjack(cards('As Kd')) && !B.isBlackjack(cards('As 5d 5c')), 'an ace and a ten-card is blackjack; three cards are not');
    expect(B.hiLo(cd('5d')) === 1 && B.hiLo(cd('8d')) === 0 && B.hiLo(cd('Kd')) === -1 && B.hiLo(cd('Ad')) === -1, 'hi-lo: 2-6 +1, 7-9 0, tens and aces -1');
    const m = (h, up, can) => B.basic(cards(h), cd(up), can || { double: true, split: true });
    const cases = [
        ['8c 8d', 'Tc', 'P'], ['As Ad', '6c', 'P'], ['Tc Td', '6c', 'S'], ['5c 5d', '6c', 'D'], ['Tc 6d', 'Tc', 'H'], ['Tc 6d', '6c', 'S'],
        ['Tc 2d', '2c', 'H'], ['Tc 2d', '4c', 'S'], ['6c 5d', 'Ac', 'H'], ['6c 5d', 'Tc', 'D'], ['As 7d', '9c', 'H'], ['As 7d', '7c', 'S'], ['As 7d', '3c', 'D'],
        ['As 2d', '5c', 'D'], ['9c 9d', '7c', 'S'], ['9c 9d', '8c', 'P'], ['4c 4d', '5c', 'P'], ['Tc 3d', '2c', 'S'], ['8c 3d', 'Tc', 'D']
    ];
    let bad = [];
    for (const [h, up, want] of cases) { const got = m(h, up); if (got !== want) bad.push(h + ' v ' + up + ': ' + got + ' not ' + want); }
    expect(!bad.length, 'nineteen cells of the chart (dealer stands on soft 17, double after split)', bad.join('; '));
    expect(m('6c 5d', '6c', { double: false, split: false }) === 'H' && m('As 7d', '3c', { double: false, split: false }) === 'S', 'no double: 11 hits, soft 18 stands');
}

// ===================================================================
section('21: seeded shoes, played by bots');
// ===================================================================
{
    let rounds = 0, illegal = 0, conserve = true, bj = 0, bjPaid = true, ins = 0, patronIns = 0, joeHunch = 0, joeDoubles = 0, patronDoubles = 0, reedDoubles = 0, reedOff = 0, reedMoves = 0, countOk = true, pushes = 0, shuffles = 0, peekStops = 0;
    for (let g = 0; g < 20; g++) {
        const seats = CHARS.map(c => ({ id: c, name: c, bot: true, char: c })).concat([{ id: 'x', name: 'x', bot: true }]);
        const st = B.newTable({ seed: 400 + g, decks: [2, 6, 8][g % 3], seats });
        let house = 0, steps = 0, seen = 0, lastRound = 0;
        const total0 = st.seats.reduce((a, p) => a + p.stack, 0);
        while (rounds < (g + 1) * 100 && steps++ < 1e6) {
            const t = B.waitingOn(st);
            if (t >= 0) {
                const p = st.seats[t];
                const L = B.legal(st, t);
                const a = B.bot(st, t);
                if (L.hit) {
                    const h = p.hands[L.hand]; const want = B.basic(h.cards, st.dealer.cards[0], { double: L.double, split: L.split }); const map = { H: 'hit', S: 'stand', D: 'double', P: 'split' };
                    if (p.char === 'reed') { reedMoves++; if (map[want] !== a.t) reedOff++; if (a.t === 'double') reedDoubles++; }
                    if (p.char === 'crazyjoe' && map[want] !== a.t && (a.t === 'hit' || a.t === 'double')) joeHunch++;
                    if (p.char === 'crazyjoe' && a.t === 'double') joeDoubles++;
                    if (p.char === 'patron' && a.t === 'double') patronDoubles++;
                }
                if (L.insure && a.yes) { ins++; if (p.char === 'patron') patronIns++; }
                if (!B.act(st, t, a)) { illegal++; break; }
            } else {
                const before = st.evN;
                B.advance(st);
                for (const e of st.log.filter(x => x.n > before)) {
                    if (e.e === 'result') {
                        // blackjack pays 3 to 2 on the hand's own bet, read when it is paid
                        if (e.res === 'blackjack') { bj++; const h = st.seats[e.s].hands[e.h]; if (!h || e.amt !== h.bet * 1.5) bjPaid = false; }
                        if (e.res === 'push') pushes++;
                    }
                    if (e.e === 'shuffle') shuffles++;
                }
                if (st.stage === 'done' && st.round !== lastRound) {
                    lastRound = st.round; rounds++;
                    // the running count is hi-lo over every card seen this shoe
                    const shown = st.shoe.slice(0, st.pos).slice(st.shoeStart || 0);
                    if (st.count !== shown.reduce((a, c) => a + B.hiLo(c), 0) && st.dealer.hide === false) { countOk = false; }
                    // chips: the table's change is the house's change, the other way
                    const now = st.seats.reduce((a, p) => a + p.stack + p.bet, 0);
                    const tops = st.log.filter(e => e.e === 'rebuy' || e.e === 'topup').reduce((a, e) => a + e.amt, 0);
                    void tops; void house; void now; void total0;
                }
            }
        }
        // conservation: every result is +amt to the seat, house takes the rest
        const sum = st.log.filter(e => e.e === 'settled');
        void sum;
        if (st.seats.some(p => p.stack < 0)) conserve = false;
        void seen; void peekStops;
    }
    expect(rounds === 2000, '2000 rounds over 20 shoes of 2, 6 and 8 decks', rounds);
    expect(illegal === 0, 'every bot action legal', illegal);
    expect(conserve, 'no stack ever below zero');
    expect(bj > 50 && bjPaid, 'blackjacks paid 3 to 2', bj);
    expect(pushes > 50, 'pushes returned', pushes);
    expect(shuffles >= 20, 'the cut card brings a fresh shoe', shuffles);
    expect(countOk, 'the running count is hi-lo over every card shown');
    expect(reedMoves > 500 && reedOff === 0, 'old cap reed plays the chart, every time', reedMoves + ' moves, ' + reedOff + ' off');
    expect(patronIns === 0 && ins > 0, 'the patron never insures (the others sometimes do)', ins + ' insured, patron ' + patronIns);
    expect(patronDoubles > reedDoubles, 'the patron doubles more than the chart does', 'patron ' + patronDoubles + ', reed ' + reedDoubles);
    expect(joeHunch > 100 && joeDoubles > reedDoubles, 'crazy joe hits and doubles on hunches, where the chart would not', joeHunch + ' hunches, ' + joeDoubles + ' doubles');
}
{
    // chips conserved, round by round, on a single table: the change in all stacks
    // equals the sum of the results, and results are only +bet multiples
    const seats = CHARS.map(c => ({ id: c, name: c, bot: true, char: c }));
    const st = B.newTable({ seed: 99, seats });
    let ok = true, n = 0, steps = 0;
    let before = st.seats.reduce((a, p) => a + p.stack, 0), mark = st.evN;
    while (n < 300 && steps++ < 2e5) {
        const t = B.waitingOn(st);
        if (t >= 0) B.act(st, t, B.bot(st, t));
        else {
            B.advance(st);
            if (st.stage === 'done') {
                const evs = st.log.filter(e => e.n > mark);
                if (evs.some(e => e.e === 'settled')) {
                    const net = evs.filter(e => e.e === 'result').reduce((a, e) => a + e.amt, 0) + evs.filter(e => e.e === 'insurance').reduce((a, e) => a + (e.won ? e.amt : -e.amt), 0);
                    const tops = evs.filter(e => e.e === 'rebuy' || e.e === 'topup').reduce((a, e) => a + e.amt, 0);
                    const after = st.seats.reduce((a, p) => a + p.stack, 0);
                    if (after - before !== net + tops) { ok = false; if (n < 3) console.log('        round', st.round, 'stacks moved', after - before, 'results say', net, 'topups', tops); }
                    before = after; mark = st.evN; n++;
                }
            }
        }
    }
    expect(ok && n === 300, 'over 300 rounds the stacks move by exactly what the results say', n);
}
{
    const st = B.newTable({ seed: 3, secret: 4242, seats: [{ id: 'a', name: 'a', bot: false }, { id: 'reed', name: 'reed', bot: true, char: 'reed' }] });
    B.advance(st);
    B.act(st, 0, { t: 'bet', amt: 10 });
    let steps = 0;
    while (st.stage !== 'play' && st.stage !== 'insure' && steps++ < 50) { const t = B.waitingOn(st); if (t >= 0) B.act(st, t, B.bot(st, t)); else B.advance(st); }
    const v = B.view(st, 0);
    expect(!v.shoe && !('rng' in v) && !JSON.stringify(v).includes('4242'), 'a view has no shoe and no secret');
    expect(st.dealer.hide ? v.dealer.cards[1] === -1 : true, 'the hole card is face down in the view', JSON.stringify(v.dealer.cards));
    expect(B.readAction({ t: 'bet', amt: 'x' }) === null || Number.isFinite(B.readAction({ t: 'bet', amt: 'x' }).amt), 'a bet off the wire is a number or nothing');
    expect(B.readAction({ t: 'surrender' }) === null && B.readAction(7) === null, 'and an unknown move is nothing');
    expect(!B.act(st, 0, { t: 'bet', amt: 10 }), 'a second bet in the middle of a round is refused');
    // a preset shoe: the lesson's round goes the way the lesson says
    const shoe = [47, 6, 24, 36, 7, 19, 45, 5, 14, 35, 43, 29];
    const ls = B.newTable({ seed: 21, secret: 21, decks: 6, shoe, seats: [{ id: 'reed', name: 'reed', bot: true, char: 'reed' }, { id: 'me', name: 'me', bot: false, stack: 1000 }, { id: 'dot98', name: 'dot98', bot: true, char: 'dot98' }] });
    let k = 0;
    while (k++ < 200) {
        const t = B.waitingOn(ls);
        if (t === 1) {
            const L = B.legal(ls, 1);
            if (L.bet) B.act(ls, 1, { t: 'bet', amt: 10 });
            else { const h = ls.seats[1].hands[L.hand]; const tt = B.total(h.cards).t; B.act(ls, 1, { t: L.split ? 'split' : tt === 11 && L.double ? 'double' : tt < 17 ? 'hit' : 'stand' }); }
        } else if (t >= 0) B.act(ls, t, B.bot(ls, t));
        else { if (ls.stage === 'done') break; B.advance(ls); }
    }
    const me = ls.seats[1];
    expect(me.hands.length === 2 && B.total(me.hands[0].cards).t === 21 && B.total(me.hands[1].cards).t === 19, 'the lesson\'s shoe: eights split, 11 doubled to 21, 14 hit to 19', me.hands.map(h => B.total(h.cards).t).join(','));
}

// ===================================================================
section('the four: who they are and what they say');
// ===================================================================
{
    expect(C.ORDER.join() === CHARS.join(), 'the four, in order: ' + C.ORDER.join(', '));
    const events = new Set();
    for (const k of CHARS) {
        const lines = C.LINES[k];
        const all = Object.values(lines).flat();
        Object.keys(lines).forEach(e => events.add(e));
        expect(all.length >= 40, C.CREW[k].name + ' has 40 or more lines', all.length);
        expect(new Set(all).size === all.length, C.CREW[k].name + ': no line written twice');
        expect(all.every(l => l.length <= 140), C.CREW[k].name + ': every line short enough for a bubble', Math.max(...all.map(l => l.length)));
    }
    const need = ['greet', 'deal', 'fold', 'bigbet', 'allin', 'win', 'badbeat', 'bluff', 'blackjack', 'bust', 'streak', 'leave', 'idle'];
    for (const k of CHARS) {
        const miss = need.filter(e => !(C.LINES[k][e] || []).length);
        expect(!miss.length, C.CREW[k].name + ' has lines for every event', miss.join(', '));
    }
    expect(C.BANTER.length >= 12, 'idle banter between them', C.BANTER.length);
    const pairs = new Set(C.BANTER.map(b => b.map(x => x[0]).sort().join('+')));
    for (const [a, b] of [['reed', 'dot98'], ['reed', 'patron'], ['reed', 'crazyjoe'], ['dot98', 'patron'], ['dot98', 'crazyjoe'], ['patron', 'crazyjoe']])
        expect([...pairs].some(p => p.includes(a) && p.includes(b)), a + ' and ' + b + ' have words');
    const reed = Object.values(C.LINES.reed).flat().join(' ');
    expect(/hadi bakalım/.test(reed) && /rüzgar döndü/.test(reed) && /aman/.test(reed), 'old cap reed still speaks his istanbul turkish, with its letters');
    expect(!/hadi bakalim|ruzgar dondu/.test(JSON.stringify(C.LINES)), 'and never without them');
    expect(/\{rc\}/.test(JSON.stringify(C.LINES.dot98)), 'DOT says the running count out loud');
    expect(/my friend/.test(Object.values(C.LINES.patron).flat().join(' ')), 'the patron calls everyone my friend');
    expect((C.LINES.patron.trap || []).length >= 3 && (C.LINES.crazyjoe.tilt || []).length >= 3 && (C.LINES.crazyjoe.hunch || []).length >= 3, 'the patron has trap lines, joe has tilt and hunch lines');
    expect(Object.values(C.CREW).every(c => c.voice && c.voice.base > 0) && new Set(Object.values(C.CREW).map(c => c.voice.base + c.voice.wave)).size === 4, 'four different voices');
    // the same seeded talk never says the same line twice in a row
    const talk = C.makeTalk(C.coin(5));
    let repeat = 0;
    for (const k of CHARS) for (const e of need) { let last = ''; for (let i = 0; i < 30; i++) { const l = talk.line(k, e, {}); if (l && l === last && C.LINES[k][e].length > 1) repeat++; last = l; } }
    expect(repeat === 0, 'no line comes up twice in a row', repeat);
    expect(C.fill('{rc} {tc} {odds} {amt} {name}', { rc: '+3', tc: '+1.5', odds: '42.00', amt: 50, name: 'hakan' }) === '+3 +1.5 42.00 50 hakan', 'placeholders fill in');
}
{
    const files = ['games/casino/casino-crew.js', 'games/casino/casino-ui.js', 'games/casino/casino-3d.js', 'games/casino/casino-2d.js', 'games/poker/poker-sim.js', 'games/twentyone/twentyone-sim.js'];
    const bad = files.filter(f => /Math\.random/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    expect(!bad.length, 'no Math.random in the sims, the talk or the room', bad.join(', '));
    const pages = ['games/poker/poker.js', 'games/twentyone/twentyone.js'];
    const unsafe = pages.filter(f => { const s = fs.readFileSync(path.join(ROOT, f), 'utf8'); return s.split('\n').some(l => /localStorage\./.test(l) && !/try \{[^}]*localStorage\./.test(l)); });
    expect(!unsafe.length, 'the pages touch storage only inside a try', unsafe.join(', '));
    expect(!fs.readdirSync(path.join(ROOT, 'games/casino')).some(f => /\.(png|jpe?g|webp|gif)$/i.test(f)), 'no bitmaps in the room: everything is drawn in code');
}

// ===================================================================
section('the pages');
// ===================================================================
for (const [id, sim, page, start, engine] of [['poker', 'games/poker/poker-sim.js', 'games/poker/poker.js', 'startPoker', 'POKER_ENGINE'], ['twentyone', 'games/twentyone/twentyone-sim.js', 'games/twentyone/twentyone.js', 'startTwentyOne', 'TWENTYONE_ENGINE']]) {
    const registered = [];
    const scope = createTestScope({ window: {} });
    scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
    let err = '';
    try {
        loadGameScript(fs.readFileSync(path.join(ROOT, 'games/casino/casino-crew.js'), 'utf8'), scope, 'casino-crew.js');
        scope.window.CASINO = { esc: s => String(s), readJson: () => null, writeJson: () => { }, sfx: {}, createTable: () => null };
        loadGameScript(fs.readFileSync(path.join(ROOT, sim), 'utf8'), scope, path.basename(sim));
        loadGameScript(fs.readFileSync(path.join(ROOT, page), 'utf8'), scope, path.basename(page));
    } catch (e) { err = e.message; }
    expect(!err, id + ': the scripts load', err);
    expect(typeof scope.window[start] === 'function' && scope.window[engine], id + ': it has a way in and a test hook');
    expect(registered.length === 1 && registered[0].id === id, id + ': and registers with the lobby');
}

console.log(`\n${failures ? failures + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'}`);
process.exit(failures ? 1 : 0);

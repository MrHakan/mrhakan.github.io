// check-spider.mjs - spider solitaire 98 rules without a browser: seeded deals
// in 1, 2 and 4 suits, move legality, dealing (never onto an empty column),
// run completion, the score (500, -1 a move, +100 a run, undo costs too),
// hints that are always legal, saves, and thousands of seeded random moves
// that must never lose a card. The rules live inline in games/spider/index.html.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}
const section = n => console.log('== ' + n);

// ------------------------------------------------------------------ the page
section('the page');
const page = path.join(ROOT, 'games/spider/index.html');
ok(fs.existsSync(page), 'games/spider/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'spider solitaire 98', 'titled spider solitaire 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(/html\[data-embedded\] \.titlebar\{display:none\}/.test(html), 'and hides its own title bar when embedded');
ok(/type !== 'game-pause'/.test(html), 'it listens for game-pause');
for (const id of ['spider_win', 'spider_four']) ok(html.includes("try { if (window.parent !== window && window.parent.unlockAchievement) window.parent.unlockAchievement('" + id + "'); } catch (e) {"), 'it unlocks ' + id + ' the safe way');
for (const k of ['save', 'stats', 'prefs']) ok(html.includes("'mrhakan98-spider-'") && html.includes("'" + k + "'"), 'it stores mrhakan98-spider-' + k);
ok(!/\p{Extended_Pictographic}/u.test(html.replace(/[\u2660-\u2667]/g, '')), 'no emoji on the page');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("spider: { key: 'spider', title: 'spider solitaire 98'") && classics.includes("src: 'games/spider/'"), 'games/classics.js frames it');
for (const s of html.matchAll(/<script( id="[^"]+")?>([\s\S]*?)<\/script>/g)) {
    try { new vm.Script(s[2]); ok(true, 'script parses'); } catch (e) { ok(false, 'script' + (s[1] || '') + ' parses', e.message); }
}
const rulesSrc = (html.match(/<script id="spider-rules">([\s\S]*?)<\/script>/) || [])[1];
ok(!!rulesSrc, 'the rules sit in their own script block');
ok(rulesSrc && !/document\.|Math\.random/.test(rulesSrc), 'and touch neither the DOM nor Math.random');
const box = {};
vm.runInNewContext(rulesSrc || '', { window: box });
const R = box.SPIDER;
if (!R) { console.log('the rules did not load'); process.exit(1); }

// ------------------------------------------------------------------ deals
section('deals');
for (const suits of [1, 2, 4]) {
    const s = R.deal(42, suits);
    ok(R.valid(s), suits + ' suits: a fresh deal is a valid board');
    ok(s.cols.map(c => c.length).join(',') === '6,6,6,6,5,5,5,5,5,5', suits + ' suits: six cards in the first four columns, five in the rest');
    ok(s.down.join(',') === '5,5,5,5,4,4,4,4,4,4', suits + ' suits: only the top card of each column is face up');
    ok(s.stock.length === 50 && s.done.length === 0 && s.moves === 0 && R.score(s) === 500, suits + ' suits: 50 in the stock and a score of 500');
    const count = {};
    for (let id = 0; id < 104; id++) { const k = R.name(id, suits); count[k] = (count[k] || 0) + 1; }
    const keys = Object.keys(count);
    ok(keys.length === 13 * suits && keys.every(k => count[k] === 8 / suits), suits + ' suits: ' + (8 / suits) + ' of every card, ' + 13 * suits + ' different cards');
    const suitSet = new Set(); for (let id = 0; id < 104; id++) suitSet.add(R.suit(id, suits));
    ok(suitSet.has(3) && suitSet.size === suits, suits + ' suits: spades are always in, and the right number of suits', [...suitSet]);
}
ok(R.suit(13, 2) === 2 && R.suit(0, 2) === 3, 'two suits are spades and hearts');
ok(JSON.stringify(R.deal(99, 4)) === JSON.stringify(R.deal(99, 4)), 'a seed always deals the same game');
ok(JSON.stringify(R.deal(99, 4).cols) !== JSON.stringify(R.deal(100, 4).cols), 'and another seed another game');
{
    const firsts = new Set();
    for (let seed = 1; seed <= 3000; seed++) { const s = R.deal(seed, 1); if (!R.valid(s)) { ok(false, 'deal ' + seed + ' is valid'); break; } firsts.add(s.cols.map(c => c[c.length - 1]).join(',')); }
    ok(firsts.size > 2990, '3000 seeds give 3000 different tables', firsts.size);
}

// ------------------------------------------------------------------ helpers to build boards
// cards by name in a given suit count: pick unused ids so boards stay real
function builder(suits) {
    const used = new Set();
    const card = nm => {
        const r = R.RANKS.indexOf(nm[0]), su = R.SUITS.indexOf(nm[1]);
        for (let id = 0; id < 104; id++) if (!used.has(id) && R.rank(id) === r && R.suit(id, suits) === su) { used.add(id); return id; }
        throw new Error('no ' + nm + ' left');
    };
    const king = () => { for (let id = 0; id < 104; id++) if (!used.has(id) && R.rank(id) === 12) { used.add(id); return id; } throw new Error('no king left'); };
    const finish = (cols, down, stockN) => {
        const rest = []; for (let id = 0; id < 104; id++) if (!used.has(id)) rest.push(id);
        const stock = rest.splice(0, stockN || 0);
        // anything left over sits face down at the top of column 9
        const c9 = rest.concat(cols[9] || []);
        const all = cols.slice(0, 9).concat([c9]);
        const d = down.slice(); d[9] = Math.max(0, Math.min((d[9] || 0) + rest.length, c9.length - 1));
        return { suits, seed: 1, cols: all, down: d, stock, done: [], moves: 0 };
    };
    return { card, king, finish };
}

section('moves');
{
    const b = builder(2);
    const cols = [[b.card('9S'), b.card('8S'), b.card('7H')], [b.card('8H')], [b.card('9H'), b.card('8H'), b.card('7H'), b.card('6H')], [b.card('KS')], [], [], [], [], [], []];
    for (let i = 4; i < 9; i++) cols[i] = [b.king()];
    const s = b.finish(cols, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 10);
    ok(R.valid(s), 'a hand built board is valid');
    ok(R.movable(s, 0, 2) && !R.movable(s, 0, 1) && !R.movable(s, 0, 0), 'a mixed-suit run only lifts from the last suit change');
    ok(R.movable(s, 2, 0) && R.runStart(s, 2) === 0 && R.runStart(s, 0) === 2, 'a same-suit run lifts as a whole');
    ok(R.canMove(s, 0, 2, 1), 'a seven of hearts goes on an eight of hearts');
    ok(!R.canMove(s, 1, 0, 0), 'an eight does not go on a seven');
    ok(R.canMove(s, 2, 1, 0) === false, 'nor an eight on a seven, the other way round');
    ok(R.canMove(s, 2, 2, 1), 'a seven of hearts and its six go on any eight');
    ok(!R.canMove(s, 2, 0, 3), 'a nine does not go on a king');
    ok(!R.canMove(s, 2, 1, 2), 'nothing moves onto its own column');
    const m = R.move(s, 2, 2, 1);
    ok(m && m.state.cols[1].length === 3 && m.state.cols[2].length === 2 && m.state.moves === 1, 'moving takes the run across and counts one move');
    ok(R.score(m.state) === 499, 'and costs a point');
    ok(s.cols[2].length === 4, 'the old board is left alone, so undo can keep it');
    ok(R.fitIndex(s, 2, 1) === 2 && R.fitIndex(s, 2, 0) === 3 && R.fitIndex(s, 2, 3) === -1, 'fitIndex finds the card a click on a column means');
}
{
    // turning over and the face-down rule
    const b = builder(1);
    const cols = [[b.card('5S'), b.card('9S'), b.card('4S')], [b.card('5S')], [], [], [], [], [], [], [], []];
    for (let i = 2; i < 9; i++) cols[i] = [b.king()];
    const s = b.finish(cols, [2, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0);
    ok(!R.movable(s, 0, 1) && !R.movable(s, 0, 0), 'face-down cards never move');
    const m = R.move(s, 0, 2, 1).state;
    ok(m.down[0] === 1 && m.cols[0].length === 2, 'the card underneath turns over by itself');
    ok(R.move(m, 0, 1, 1) === null, 'and a nine does not go on a four');
}

section('runs and the score');
{
    const b = builder(4);
    const run = ['KH', 'QH', 'JH', 'TH', '9H', '8H', '7H', '6H', '5H', '4H', '3H', '2H'].map(b.card);
    const ace = b.card('AH');
    const cols = [[b.card('5C'), ...run], [ace], [b.card('AH')], [], [], [], [], [], [], []];
    for (let i = 3; i < 9; i++) cols[i] = [b.king()];
    const s = b.finish(cols, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0);
    const m = R.move(s, 1, 0, 0);
    ok(m && m.runs === 1, 'the ace completes king to ace');
    ok(m.state.done.length === 1 && m.state.cols[0].length === 1 && m.state.down[0] === 0, 'the run leaves the table and the card beneath turns up');
    ok(R.score(m.state) === 500 - 1 + 100, 'score: 500 - 1 move + 100 for the run', R.score(m.state));
    const u = R.undo(m.state, s);
    ok(u.done.length === 0 && u.cols[0].length === 13 && u.moves === 2 && R.score(u) === 498, 'undo brings the run back and still costs a point', R.score(u));
    // a mixed suit king to ace stays on the table
    const b2 = builder(2);
    const mixed = ['KH', 'QS', 'JH', 'TH', '9H', '8H', '7H', '6H', '5H', '4H', '3H', '2H'].map(b2.card);
    const cols2 = [mixed, [b2.card('AH')], [], [], [], [], [], [], [], []];
    for (let i = 2; i < 9; i++) cols2[i] = [b2.king()];
    const s2 = b2.finish(cols2, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0);
    ok(R.move(s2, 1, 0, 0).runs === 0, 'a king to ace with a spade in it does not go home');
}

section('dealing');
{
    const s = R.deal(5, 2);
    const d = R.dealRow(s);
    ok(d.ok && d.state.stock.length === 40 && d.state.cols.every((c, i) => c.length === s.cols[i].length + 1), 'a deal puts one card on every column');
    ok(d.state.cols.every((c, i) => d.state.down[i] === s.down[i]), 'face up');
    ok(d.state.moves === 1 && R.score(d.state) === 499, 'and counts as a move');
    // empty a column and try again
    const e = R.clone(s); e.cols[3] = []; e.down[3] = 0;
    const r = R.dealRow(e);
    ok(!r.ok && r.why === 'empty', 'no deal while a column is empty');
    let t = s; for (let i = 0; i < 5; i++) t = R.dealRow(t).state;
    ok(t.stock.length === 0 && !R.dealRow(t).ok && R.dealRow(t).why === 'stock', 'five deals and the stock is gone');
    ok(R.valid(t), 'and every card is still there');
}

section('hints');
{
    let seed = 777, bad = null, offered = 0, sameSuitFirst = 0, sameSuitAny = 0;
    for (let g = 1; g <= 300 && !bad; g++) {
        let s = R.deal(g, [1, 2, 4][g % 3]);
        for (let step = 0; step < 40; step++) {
            const hs = R.hints(s);
            for (const h of hs) if (!R.canMove(s, h.from, h.idx, h.to)) bad = 'hint is not a legal move';
            const ss = hs.filter(h => { const d = s.cols[h.to]; return d.length && R.suit(d[d.length - 1], s.suits) === R.suit(s.cols[h.from][h.idx], s.suits); });
            if (ss.length) { sameSuitAny++; const top = hs[0], d = s.cols[top.to]; if (d.length && R.suit(d[d.length - 1], s.suits) === R.suit(s.cols[top.from][top.idx], s.suits)) sameSuitFirst++; }
            if (!hs.length) { const d = R.dealRow(s); if (!d.ok) break; s = d.state; continue; }
            offered += hs.length;
            seed = (seed * 1103515245 + 12345) % 2147483648;
            const h = hs[Math.floor(seed / 65536) % hs.length];
            s = R.move(s, h.from, h.idx, h.to).state;
        }
    }
    ok(!bad, 'every hint across 300 games is a legal move', bad);
    ok(offered > 1000, 'and there were plenty of them', offered);
    ok(sameSuitAny > 0 && sameSuitFirst === sameSuitAny, 'a same-suit move is always offered first when there is one', [sameSuitFirst, sameSuitAny]);
}

section('saves');
{
    ok(!R.valid(null) && !R.valid({}), 'empty saves are rejected');
    const s = R.deal(3, 4);
    const dup = R.clone(s); dup.cols[0][0] = dup.cols[1][0];
    ok(!R.valid(dup), 'a duplicated card is rejected');
    const badDown = R.clone(s); badDown.down[0] = 9;
    ok(!R.valid(badDown), 'face-down counts past the column are rejected');
    const badSuits = R.clone(s); badSuits.suits = 3;
    ok(!R.valid(badSuits), 'three suits is not a game');
    ok(R.valid(JSON.parse(JSON.stringify(s))), 'a board survives JSON');
}

section('seeded random play');
{
    let seed = 4242, moves = 0, runs = 0, deals = 0, undos = 0, wins = 0, bad = null;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    for (let g = 1; g <= 200 && !bad; g++) {
        const suits = [1, 2, 4][g % 3];
        let s = R.deal(g * 31, suits);
        const history = [];
        for (let step = 0; step < 300 && !bad; step++) {
            const legal = [];
            for (let from = 0; from < 10; from++) for (let idx = s.down[from]; idx < s.cols[from].length; idx++) for (let to = 0; to < 10; to++) if (R.canMove(s, from, idx, to)) legal.push([from, idx, to]);
            const roll = rnd(20);
            let next;
            if (roll === 0 && history.length) { next = R.undo(s, history.pop()); undos++; if (next.moves !== s.moves + 1) bad = 'undo did not cost a move'; s = next; continue; }
            if (!legal.length || roll === 1) {
                const d = R.dealRow(s);
                if (!d.ok) { if (!legal.length) break; continue; }
                if (s.cols.some(c => !c.length)) bad = 'dealt over an empty column';
                next = d.state; runs += d.runs; deals++;
            } else {
                // lean towards moves that build: same suit first
                const pick = legal[rnd(legal.length)];
                const m = R.move(s, pick[0], pick[1], pick[2]);
                if (!m) { bad = 'canMove said yes, move said no'; break; }
                next = m.state; runs += m.runs;
            }
            history.push(s);
            if (next.moves !== s.moves + 1) bad = 'a move did not count';
            if (R.score(next) !== 500 - next.moves + 100 * next.done.length) bad = 'the score drifted';
            if (!R.valid(next)) bad = 'the board broke';
            for (const run of next.done) for (let k = 0; k < 13; k++) if (R.rank(run[k]) !== 12 - k || R.suit(run[k], suits) !== R.suit(run[0], suits)) bad = 'a run went home that was not king to ace in one suit';
            for (let i = 0; i < 10; i++) if (next.cols[i].length && next.down[i] >= next.cols[i].length) bad = 'a column was left with its top card face down';
            s = next; moves++;
            if (R.won(s)) { wins++; break; }
        }
    }
    ok(!bad, 'random play over 200 games keeps all 104 cards, the score and the face-down rule', bad);
    ok(moves > 25000 && deals > 500 && undos > 500, 'and that was a real amount of play', { moves, deals, undos });
    ok(runs > 0, 'with runs going home along the way', runs);
}

console.log(failures ? failures + ' of ' + checks + ' spider checks FAILED' : checks + ' spider checks passed');
process.exit(failures ? 1 : 0);

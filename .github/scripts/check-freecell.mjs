// check-freecell.mjs - freecell 98 rules without a browser: the Microsoft deal
// numbers (#1, #617 and the unwinnable #11982 against the published layouts),
// every deal from 1 to 32000, move legality, the supermove limit, safe
// auto-moves, saves, and a few thousand seeded random moves that must never
// break the deck. The rules live inline in games/freecell/index.html.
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
const page = path.join(ROOT, 'games/freecell/index.html');
ok(fs.existsSync(page), 'games/freecell/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'freecell 98', 'titled freecell 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(/html\[data-embedded\] \.titlebar\{display:none\}/.test(html), 'and hides its own title bar when embedded');
ok(/type !== 'game-pause'/.test(html), 'it listens for game-pause');
ok(html.includes("try { if (window.parent !== window && window.parent.unlockAchievement) window.parent.unlockAchievement('freecell_win'); } catch (e) {"), 'it unlocks freecell_win the safe way');
for (const k of ['save', 'stats', 'prefs']) ok(html.includes("'mrhakan98-freecell-'") && html.includes("'" + k + "'"), 'it stores mrhakan98-freecell-' + k);
ok(!/localStorage\.(get|set)Item/.test(html.replace(/try \{[^\n]*localStorage\.(get|set)Item[^\n]*\} catch/g, '')), 'every localStorage call sits in a try');
ok(!/\p{Extended_Pictographic}/u.test(html.replace(/[\u2660-\u2667\u25b8\u25c2]/g, '')), 'no emoji on the page');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("freecell: { key: 'freecell', title: 'freecell 98'") && classics.includes("src: 'games/freecell/'"), 'games/classics.js frames it');
const scripts = [...html.matchAll(/<script( id="[^"]+")?>([\s\S]*?)<\/script>/g)];
for (const s of scripts) {
    try { new vm.Script(s[2]); ok(true, 'script parses'); } catch (e) { ok(false, 'script' + (s[1] || '') + ' parses', e.message); }
}
const rulesSrc = (html.match(/<script id="freecell-rules">([\s\S]*?)<\/script>/) || [])[1];
ok(!!rulesSrc, 'the rules sit in their own script block');
ok(rulesSrc && !/document\.|Math\.random/.test(rulesSrc), 'and touch neither the DOM nor Math.random');
const box = {};
vm.runInNewContext(rulesSrc || '', { window: box });
const R = box.FREECELL;
if (!R) { console.log('the rules did not load'); process.exit(1); }
const plain = v => JSON.parse(JSON.stringify(v));
const P = R.parse;

// ------------------------------------------------------------------ deals
section('microsoft deals');
const rows = s => { const st = R.msDeal(s), out = []; for (let i = 0; i < 52; i++) out.push(R.name(st.cols[i % 8][Math.floor(i / 8)])); return out.join(' '); };
ok(rows(1) === 'JD 2D 9H JC 5D 7H 7C 5H KD KC 9S 5S AD QC KH 3H 2S KS 9D QD JS AS AH 3C 4C 5C TS QH 4H AC 4D 7S 3S TD 4S TH 8H 2C JH 7D 6D 8S 8D QS 6C 3D 8C TC 6S 9C 2H 6H', 'game #1 matches the published layout', rows(1));
ok(rows(617) === '7D AD 5C 3S 5S 8C 2D AH TD 7S QD AC 6D 8H AS KH TH QC 3H 9D 6S 8D 3D TC KD 5H 9S 3C 8S 7H 4D JS 4C QS 9C 9H 7C 6H 2C 2S 4S TS 2H 5D JC 6C JH QH JD KS KC 4H', 'game #617 matches', rows(617));
ok(rows(11982) === 'AH AS 4H AC 2D 6S TS JS 3D 3H QS QC 8S 7H AD KS KD 6H 5S 4D 9H JH 9S 3C JC 5D 5C 8C 9D TD KH 7C 6C 2C TH QH 6D TC 4S 7S JD 7D 8H 9C 2H QD 4C 5H KC 8D 2S 3S', 'game #11982, the unwinnable one, matches', rows(11982));
let allValid = true, lens = true, distinct = new Set();
for (let n = 1; n <= 32000; n++) {
    const s = R.msDeal(n);
    if (!R.valid(s)) { allValid = false; break; }
    if (s.cols.map(c => c.length).join('') !== '77776666') lens = false;
    if (n <= 2000) distinct.add(s.cols[0].join(','));
}
ok(allValid, 'all 32000 deals hold each card exactly once');
ok(lens, 'and are dealt 7,7,7,7,6,6,6,6');
ok(distinct.size > 1990, 'and differ from each other', distinct.size);
ok(JSON.stringify(R.msDeal(5)) === JSON.stringify(R.msDeal(5)), 'the same number gives the same deal');

// ------------------------------------------------------------------ basics
section('card rules');
ok(R.fits(P('9H'), P('TS')) && R.fits(P('9C'), P('TD')), 'red on black and black on red, one lower');
ok(!R.fits(P('9H'), P('TD')) && !R.fits(P('8H'), P('TS')) && !R.fits(P('JH'), P('TS')), 'not same colour, not two lower, not higher');
ok(R.runLen([P('KS'), P('QH'), P('JC'), P('TD')]) === 4, 'a run counts every alternating card');
ok(R.runLen([P('KS'), P('QS'), P('JH')]) === 2 && R.runLen([]) === 0, 'and stops at the first break');
const blank = () => ({ cols: [[], [], [], [], [], [], [], []], cells: [-1, -1, -1, -1], found: [[], [], [], []] });

section('supermoves');
// (free cells + 1) * 2^(empty columns), one fewer column when moving into one
const withHoles = (cells, empty) => {
    const s = blank();
    for (let i = 0; i < 8 - empty; i++) s.cols[i] = [P('KC')];
    for (let i = 0; i < 4 - cells; i++) s.cells[i] = P('2C');
    return s;
};
let table = true;
for (let cells = 0; cells <= 4; cells++) for (let empty = 0; empty <= 3; empty++) {
    const s = withHoles(cells, empty);
    if (R.maxMove(s, false) !== (cells + 1) * 2 ** empty) table = false;
    if (R.maxMove(s, true) !== (cells + 1) * 2 ** Math.max(0, empty - 1)) table = false;
}
ok(table, 'maxMove follows (free cells + 1) x 2^(empty columns) for every combination');
{
    // a five card run, a black six to land on, and varying room
    const run = ['5D', '4C', '3H', '2S', 'AD'].map(P);
    const mk = (cells, empty) => {
        const s = blank();
        s.cols[0] = [P('6S')]; s.cols[1] = [P('KH'), ...run];
        for (let i = 2; i < 8 - empty; i++) s.cols[i] = [P('KC')];
        for (let i = 0; i < 4 - cells; i++) s.cells[i] = [P('QC'), P('QS'), P('QD'), P('QH')][i];
        return s;
    };
    const from = { t: 'col', i: 1 }, to = { t: 'col', i: 0 };
    ok(!R.check(mk(0, 0), from, to).ok, 'five cards with no room do not move');
    ok(R.check(mk(0, 0), from, to).max === 1, 'and the message says one fits', R.check(mk(0, 0), from, to));
    ok(!R.check(mk(3, 0), from, to).ok && R.check(mk(4, 0), from, to).ok, 'four free cells move five, three do not');
    ok(!R.check(mk(1, 1), from, to).ok && R.check(mk(2, 1), from, to).ok, 'one empty column doubles: two cells move six, one cell moves four');
    ok(R.check(mk(0, 3), from, to).ok, 'three empty columns and no cells move eight');
    const r = R.tryMove(mk(4, 0), from, to);
    ok(r.ok && r.count === 5 && r.state.cols[0].length === 6 && r.state.cols[1].length === 1, 'the move takes the whole run across');
    // into an empty column: the column itself does not count
    const s2 = mk(1, 1);
    ok(R.check(s2, from, { t: 'col', i: 7 }, 2).ok && !R.check(s2, from, { t: 'col', i: 7 }, 3).ok, 'into the only empty column with one cell: two cards, not three');
    ok(R.check(s2, from, { t: 'col', i: 7 }).count === 2, 'a click into an empty column moves as many as fit');
}
{
    // the clarifying case: a red four takes a black three
    const s = blank();
    s.cols[0] = [P('4D')]; s.cols[1] = [P('KH'), P('5D'), P('4C'), P('3H'), P('2S')];
    ok(!R.check(s, { t: 'col', i: 1 }, { t: 'col', i: 0 }).ok, 'a red four does not take a red three run');
    s.cols[0] = [P('4S')];
    const c = R.check(s, { t: 'col', i: 1 }, { t: 'col', i: 0 });
    ok(c.ok && c.count === 2, 'a black four takes the 3H 2S tail', c);
    ok(!R.check(s, { t: 'col', i: 1 }, { t: 'col', i: 0 }, 3).ok, 'but a drag of three cards that do not fit is refused');
    ok(!R.check(s, { t: 'col', i: 1 }, { t: 'col', i: 0 }, 5).ok, 'and a drag past the run is refused');
}

section('cells and foundations');
{
    const s = blank();
    s.cols[0] = [P('KS'), P('AH')]; s.cols[1] = [P('2H')]; s.cols[2] = [P('2S')];
    ok(R.check(s, { t: 'col', i: 0 }, { t: 'found', i: 2 }).ok, 'an ace goes to any empty foundation');
    const a = R.tryMove(s, { t: 'col', i: 0 }, { t: 'found', i: 2 }).state;
    ok(plain(s.cols[0]).length === 2, 'moves never change the board they started from');
    ok(R.check(a, { t: 'col', i: 1 }, { t: 'found', i: 2 }).ok, 'the two of hearts follows its ace');
    ok(!R.check(a, { t: 'col', i: 2 }, { t: 'found', i: 2 }).ok, 'the two of spades does not');
    ok(!R.check(a, { t: 'col', i: 1 }, { t: 'found', i: 0 }).ok, 'nor does a two on an empty foundation');
    ok(R.foundSlot(a, P('2H')) === 2 && R.foundSlot(a, P('2S')) === -1, 'foundSlot finds the right pile');
    ok(!R.check(a, { t: 'found', i: 2 }, { t: 'col', i: 1 }).ok, 'cards never come back down from home');
    const b = R.tryMove(a, { t: 'col', i: 0 }, { t: 'cell', i: 1 }).state;
    ok(b.cells[1] === P('KS') && !b.cols[0].length, 'any card fits in an empty free cell');
    ok(!R.check(b, { t: 'col', i: 2 }, { t: 'cell', i: 1 }).ok, 'but not in a taken one');
    ok(!R.check(b, { t: 'col', i: 2 }, { t: 'cell', i: 0 }, 2).ok, 'and only one at a time');
    ok(R.check(b, { t: 'cell', i: 1 }, { t: 'col', i: 0 }).ok, 'a king leaves a cell for an empty column');
    ok(!R.check(b, { t: 'cell', i: 0 }, { t: 'col', i: 0 }).ok, 'an empty cell has nothing to move');
}

section('safe auto-moves');
{
    const s = blank();
    const home = (suitIdx, n) => { const f = s.found.find(x => !x.length); for (let r = 0; r < n; r++) f.push(r * 4 + suitIdx); };
    ok(R.safe(s, P('AH')) && R.safe(s, P('2S')), 'aces and twos are always safe');
    home(0, 2); // clubs to the two
    ok(!R.safe(s, P('3H')), 'a red three waits while a black two is still out');
    home(3, 2); // spades to the two
    ok(R.safe(s, P('3H')) && R.safe(s, P('3D')), 'and goes once both black twos are home');
    ok(!R.safe(s, P('3C')), 'a black three waits for the red twos');
    home(2, 3); // hearts to the three
    ok(!R.safe(s, P('4C')), 'one red three home is not enough for a black four');
    // autoplay plays everything safe, in a chain, and nothing more
    const t = blank();
    t.cols[0] = [P('3C'), P('2H')]; t.cols[1] = [P('AH')]; t.cols[2] = [P('2C'), P('AC')];
    t.cells[0] = P('AD'); t.cols[3] = [P('5S'), P('3H')];
    const r = R.autoPlay(t);
    const got = r.moves.map(m => R.name(m.card)).sort().join(' ');
    ok(got === '2C 2H AC AD AH', 'autoplay takes the aces and twos it can reach, in a chain', got);
    ok(r.state.cols[0].length === 1, 'but not the black three behind them while a red two is out');
    ok(r.state.cols[3].length === 2, 'and leaves the three of hearts, a black two is still out', plain(r.state.cols[3]).map(R.name));
}

section('dead ends and wins');
{
    const s = blank();
    s.cells = [P('KC'), P('KD'), P('KH'), P('KS')];
    for (let i = 0; i < 8; i++) s.cols[i] = [P(['9C', '9S', '7C', '7S', '5C', '5S', '3C', '3S'][i])];
    ok(!R.hasMoves(s), 'full cells and nothing fitting is a dead end');
    s.cols[7] = [P('TD')];
    ok(R.hasMoves(s), 'one red ten under a black nine is not');
    const w = blank();
    for (let su = 0; su < 4; su++) for (let r = 0; r < 13; r++) w.found[su].push(r * 4 + su);
    ok(R.won(w) && R.valid(w) && !R.won(R.msDeal(1)), 'all 52 home is a win');
    ok(!R.valid(null) && !R.valid({ cols: [], cells: [], found: [] }), 'broken saves are rejected');
    const dup = R.msDeal(1); dup.cols[0][0] = dup.cols[1][0];
    ok(!R.valid(dup), 'a save with a duplicated card is rejected');
    const badHome = blank(); for (let su = 0; su < 4; su++) for (let r = 0; r < 13; r++) badHome.found[su].push(r * 4 + su);
    badHome.found[0].reverse();
    ok(!R.valid(badHome), 'and so is a foundation out of order');
}

section('seeded random play');
{
    // a small LCG so this run is the same every time
    let seed = 12345;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    const LOCS = [0, 1, 2, 3].map(i => ({ t: 'cell', i })).concat([0, 1, 2, 3].map(i => ({ t: 'found', i })), [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ t: 'col', i })));
    let moves = 0, broke = null, over = 0, wins = 0, autos = 0;
    for (let game = 1; game <= 200 && !broke; game++) {
        let s = R.msDeal(game * 157);
        for (let step = 0; step < 150 && !broke; step++) {
            const legal = [];
            for (const from of LOCS) for (const to of LOCS) {
                const c = R.check(s, from, to);
                if (c.ok) legal.push({ from, to, count: c.count });
            }
            if (!legal.length) { if (R.hasMoves(s)) broke = 'hasMoves says yes with no legal move'; break; }
            const m = legal[rnd(legal.length)];
            if (m.count > R.maxMove(s, m.to.t === 'col' && !s.cols[m.to.i].length)) { broke = 'a move beat the supermove limit'; over++; }
            const before = R.home(s);
            s = R.apply(s, m.from, m.to, m.count);
            const a = R.autoPlay(s);
            // replay the auto-moves: each card was safe at the moment it went up
            let replay = s;
            for (const am of a.moves) {
                if (!R.safe(replay, am.card) || R.foundSlot(replay, am.card) !== am.to.i) broke = 'autoplay moved an unsafe ' + R.name(am.card);
                replay = R.apply(replay, am.from, am.to, 1);
            }
            autos += a.moves.length;
            s = a.state;
            moves++;
            if (!R.valid(s)) broke = 'the deck broke after a ' + m.count + ' card move';
            if (R.home(s) < before) broke = 'a card left home';
            for (const col of s.cols) for (let k = col.length - R.runLen(col) + 1; k < col.length; k++) if (!R.fits(col[k], col[k - 1])) broke = 'runLen counted a break';
            if (R.won(s)) { wins++; break; }
        }
    }
    ok(!broke, 'random legal moves over 200 deals keep every card exactly once', broke);
    ok(moves > 5000, 'and that was a real amount of play', moves);
    ok(autos > 0, 'with autoplay taking cards home along the way', autos);
    ok(!over, 'and no move ever beat the supermove limit');
}

console.log(failures ? failures + ' of ' + checks + ' freecell checks FAILED' : checks + ' freecell checks passed');
process.exit(failures ? 1 : 0);

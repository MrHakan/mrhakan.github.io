// check-jezzball.mjs - jezzball 98's rules without a browser: the page the
// desktop frames, seeded rooms that replay exactly, atoms that reflect off
// walls, corners and each other without ever tunnelling, walls that grow in
// two halves and break separately, the flood fill that takes empty rooms, the
// lives, the clock, the score and bonuses after the original, and a few
// hundred seeded bot games that always end in a valid state.
import fs from 'node:fs';
import path from 'node:path';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}
function section(name) { console.log('== ' + name); }

section('the page');
const page = path.join(ROOT, 'games/jezzball/index.html');
ok(fs.existsSync(page), 'games/jezzball/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'jezzball 98', 'titled jezzball 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(html.includes('html[data-embedded] .titlebar,html[data-embedded] .menubar{display:none}'), 'and hides its own title and back link when embedded');
ok(/type === 'game-pause'/.test(html), 'it pauses on the desktop\'s game-pause message');
ok(html.includes('if (window.parent !== window && window.parent.unlockAchievement) window.parent.unlockAchievement(id);') && html.includes("achieve('jezzball_level5')"), 'it unlocks jezzball_level5 through the guarded parent call');
ok(!/<script src=|<link rel="stylesheet"/.test(html), 'everything is inline, so the one precached page is the whole game');
const src = (html.match(/<script id="jezzball-sim">([\s\S]*?)<\/script>/) || [])[1] || '';
ok(src.length > 2000 && !/Math\.random|Date\.now|document\.|performance\./.test(src), 'the rules script has no Math.random, clock or DOM');
ok((html.match(/'mrhakan98-jezzball-'/g) || []).length === 1 && ['stats', 'save', 'prefs'].every(k => html.includes("saveJson('" + k + "'")), 'saves live under mrhakan98-jezzball-stats/save/prefs');
const docs = fs.readFileSync(path.join(ROOT, 'js/documents.js'), 'utf8');
ok(['stats', 'save', 'prefs'].every(k => docs.includes("'mrhakan98-jezzball-" + k + "'")), 'and the documents backup lists all three');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("jezzball: { key: 'jezzball', title: 'jezzball 98'") && classics.includes("src: 'games/jezzball/'"), 'games/classics.js frames it');
ok(!/\p{Extended_Pictographic}|\uFE0F/u.test(html), 'no emoji in the page');

const scope = createTestScope();
loadGameScript(src, scope, 'jezzball-sim');
const S = scope.JezzballSim;
ok(!!S, 'the inline rules load in node');
if (!S) { console.log(failures + ' of ' + checks + ' jezzball checks FAILED'); process.exit(1); }
const { COLS, ROWS, TOTAL, U, BALL, W, H, SPEED } = S;
const idx = (c, r) => r * COLS + c;
const snap = s => JSON.stringify({ atoms: s.atoms, grid: Array.from(s.grid), halves: s.halves, lives: s.lives, score: s.score, time: s.time, phase: s.phase });
// an empty level-1 room holding exactly these atoms
function room(atoms, level = 1) {
    const s = S.create(1, level);
    s.atoms = atoms.map(a => ({ vx: 1, vy: 1, ...a }));
    return s;
}
const run = (s, n) => { for (let i = 0; i < n && s.phase === 'play'; i++) S.tick(s); };
const runUntil = (s, f, max = 5000) => { let n = 0; while (!f(s) && s.phase === 'play' && n++ < max) S.tick(s); return n; };
function invariant(s) {
    for (const a of s.atoms) {
        if (a.x < 0 || a.y < 0 || a.x + BALL > W || a.y + BALL > H) return 'atom outside the room ' + JSON.stringify(a);
        if (S.boxSolid(s, a.x, a.y)) return 'atom inside a wall ' + JSON.stringify(a);
        if (Math.abs(a.vx) !== 1 || Math.abs(a.vy) !== 1) return 'atom off the diagonal ' + JSON.stringify(a);
    }
    let n = 0;
    for (let i = 0; i < TOTAL; i++) if (s.grid[i]) n++;
    if (n !== s.captured) return 'captured ' + s.captured + ' but ' + n + ' squares are taken';
    return '';
}

section('levels, lives and the clock');
{
    ok([1, 2, 3, 4, 5].map(S.atomsFor).join() === '2,3,4,5,6', 'level n has n+1 atoms');
    ok(S.atomsFor(48) === 49 && S.atomsFor(49) === 50 && S.atomsFor(80) === 50, 'and from level 49 on, 50');
    ok([1, 2, 3, 4, 5].map(S.livesFor).join() === '2,3,4,5,6', 'lives = level + 1');
    ok([1, 2, 3, 4, 5].map(S.timeFor).join() === '150,180,200,230,250', 'time 150, 180, 200, 230, 250 s like the original');
    const s = S.create(7, 3);
    ok(s.atoms.length === 4 && s.lives === 4 && s.time === 200 * 60 && s.phase === 'play', 'create(seed, 3) sets up level 3', { atoms: s.atoms.length, lives: s.lives, time: s.time });
    ok(s.atoms.every((a, i) => s.atoms.every((b, j) => i === j || !S.boxes(a.x, a.y, b.x, b.y))), 'no two atoms start on top of each other');
    ok(S.create(9, 49).atoms.length === 50, 'level 49 fits 50 atoms into the room');
    ok(TOTAL === 560 && COLS === 28 && ROWS === 20, 'the room is the original 28 x 20 = 560 squares');
}

section('determinism');
{
    const play = seed => {
        const s = S.create(seed, 2);
        for (let t = 0; t < 4000 && s.phase === 'play'; t++) {
            if (t % 97 === 0) S.build(s, (t * 7) % COLS, (t * 3) % ROWS, t % 2 ? 'v' : 'h');
            S.tick(s);
        }
        return snap(s);
    };
    ok(play(1234) === play(1234), 'the same seed and the same clicks replay exactly');
    ok(play(1234) !== play(1235), 'another seed is another game');
    ok(snap(S.create(55, 1)) === snap(S.create(55, 1)), 'a fresh room from a seed is the same room');
    const a = S.create(3, 1), b = S.create(3, 1);
    run(a, 600); run(b, 300); run(b, 300);
    ok(snap(a) === snap(b), 'ticks are ticks: 600 at once equals 300 + 300');
}

section('ball physics');
{
    // flat wall: a unit-step mirror, not a sticky bounce
    let s = room([{ x: W - BALL - 2, y: 640, vx: 1, vy: 1 }]);
    S.tick(s);
    ok(s.atoms[0].x === W - BALL - 3 && s.atoms[0].vx === -1, 'off the right edge: x mirrors exactly (2 in, 3 back)', s.atoms[0]);
    ok(s.atoms[0].y === 640 + SPEED && s.atoms[0].vy === 1, 'and the other axis carries on untouched', s.atoms[0]);
    s = room([{ x: 1, y: 1, vx: -1, vy: -1 }]);
    S.tick(s);
    ok(s.atoms[0].x === SPEED - 1 && s.atoms[0].y === SPEED - 1 && s.atoms[0].vx === 1 && s.atoms[0].vy === 1, 'into a corner: both axes reflect exactly', s.atoms[0]);
    // an inside corner made of walls
    s = room([{ x: 10 * U - 2, y: 10 * U - 1, vx: 1, vy: 1 }]);
    s.grid[idx(11, 10)] = S.WALL; s.grid[idx(11, 11)] = S.WALL; s.grid[idx(10, 11)] = S.WALL; s.captured = 3;
    S.tick(s);
    ok(s.atoms[0].x === 10 * U - 3 && s.atoms[0].y === 10 * U - 4 && s.atoms[0].vx === -1 && s.atoms[0].vy === -1, 'into an inside corner of walls: back the way it came', s.atoms[0]);
    // speed never changes, from any start, over a long run
    s = S.create(77, 6);
    let steady = true, maxMove = 0;
    for (let t = 0; t < 3000; t++) {
        const before = s.atoms.map(a => [a.x, a.y]);
        S.tick(s);
        s.atoms.forEach((a, i) => { maxMove = Math.max(maxMove, Math.abs(a.x - before[i][0]), Math.abs(a.y - before[i][1])); });
        if (invariant(s)) { steady = false; break; }
    }
    ok(steady && maxMove <= SPEED, 'seven atoms for 3000 ticks: always inside, always diagonal, never more than ' + SPEED + ' units a tick', { maxMove, err: invariant(s) });
    // a one square wall: no tunnelling through thin walls at any phase
    let tunnels = 0, starts = 0;
    for (let off = 0; off < U; off += 3) {
        s = room([{ x: 5 * U + off, y: 2 * U, vx: 1, vy: 1 }]);
        for (let r = 0; r < ROWS; r++) s.grid[idx(12, r)] = S.WALL;
        s.captured = ROWS;
        starts++;
        for (let t = 0; t < 900; t++) { S.tick(s); if (s.atoms[0].x + BALL > 12 * U) tunnels++; }
    }
    ok(tunnels === 0, 'a one square thick wall is never crossed, from ' + starts + ' different starts');
    // two atoms head on along x both turn round and never overlap
    s = room([{ x: 3 * U, y: 5 * U, vx: 1, vy: 1 }, { x: 3 * U + BALL + 7, y: 5 * U, vx: -1, vy: 1 }]);
    S.tick(s);
    ok(s.atoms[0].vx === -1 && s.atoms[1].vx === 1 && !S.boxes(s.atoms[0].x, s.atoms[0].y, s.atoms[1].x, s.atoms[1].y), 'two atoms meeting head on bounce apart', s.atoms);
    let overlaps = 0;
    s = S.create(4242, 20);
    const start = new Set();
    s.atoms.forEach((a, i) => s.atoms.forEach((b, j) => { if (i < j && S.boxes(a.x, a.y, b.x, b.y)) start.add(i + ',' + j); }));
    for (let t = 0; t < 2000; t++) {
        S.tick(s);
        for (let i = 0; i < s.atoms.length; i++) for (let j = i + 1; j < s.atoms.length; j++) {
            if (S.boxes(s.atoms[i].x, s.atoms[i].y, s.atoms[j].x, s.atoms[j].y) && !start.has(i + ',' + j)) overlaps++;
        }
    }
    ok(overlaps === 0, '21 atoms for 2000 ticks never pass through each other', overlaps);
    // an atom in a one square slot just stays there
    s = room([{ x: 0, y: 0, vx: 1, vy: 1 }]);
    s.grid[idx(1, 0)] = S.WALL; s.grid[idx(0, 1)] = S.WALL; s.grid[idx(1, 1)] = S.WALL; s.captured = 3;
    run(s, 100);
    ok(s.atoms[0].x === 0 && s.atoms[0].y === 0 && !invariant(s), 'an atom boxed into one square stays put without escaping', s.atoms[0]);
}

section('flood fill');
{
    let s = room([{ x: 2 * U, y: 2 * U }]);
    for (let r = 0; r < ROWS; r++) s.grid[idx(10, r)] = S.WALL;
    let n = S.fill(s);
    ok(n === 17 * ROWS, 'a full height wall at column 10: the 17 x 20 side with no atom is taken', n);
    ok(s.grid[idx(27, 19)] === S.FILLED && s.grid[idx(0, 0)] === S.EMPTY && s.grid[idx(10, 5)] === S.WALL, 'filled squares are marked FILLED, the atom side stays empty');
    s = room([{ x: 2 * U, y: 2 * U }, { x: 20 * U, y: 2 * U }]);
    for (let r = 0; r < ROWS; r++) s.grid[idx(10, r)] = S.WALL;
    ok(S.fill(s) === 0, 'an atom on each side: nothing is taken');
    // only edge neighbours connect: a diagonal gap closes a room
    s = room([{ x: 0, y: 0 }]);
    for (let c = 0; c < 4; c++) s.grid[idx(c, 3)] = S.WALL;
    for (let r = 0; r < 3; r++) s.grid[idx(4, r)] = S.WALL;
    n = S.fill(s);
    ok(n === TOTAL - 12 - 7, 'a diagonal corner gap does not leak: everything outside the 4 x 3 pocket is taken', n);
    // an atom straddling two squares seeds both of them
    s = room([{ x: 5 * U, y: 5 * U + 32 }]);
    for (let r = 0; r < ROWS; r++) { s.grid[idx(4, r)] = S.WALL; s.grid[idx(6, r)] = S.WALL; if (r !== 5 && r !== 6) s.grid[idx(5, r)] = S.WALL; }
    n = S.fill(s);
    ok(n === 500 && s.grid[idx(5, 5)] === S.EMPTY && s.grid[idx(5, 6)] === S.EMPTY, 'both squares under a straddling atom stay empty, the 500 others are taken', n);
    // a growing wall is not a wall: the fill flows through it
    s = room([{ x: 2 * U, y: 2 * U }]);
    for (let r = 0; r < ROWS; r++) if (r !== 8) s.grid[idx(10, r)] = S.WALL;
    s.captured = ROWS - 1;
    S.build(s, 10, 8, 'h');
    ok(S.fill(s) === 0, 'a gap held only by a growing wall keeps the far side open');
}

section('walls');
{
    let s = room([{ x: 0, y: 0, vx: 1, vy: 1 }]);
    s.frozen = true;
    ok(!S.build(s, -1, 3, 'h') && !S.build(s, COLS, 3, 'h'), 'no wall outside the room');
    ok(S.build(s, 14, 10, 'h'), 'a wall can start on an empty square');
    ok(s.halves[0].active && s.halves[1].active && s.halves[0].from === 14 * U && s.halves[1].to === 16 * U, 'red takes the square, blue the next one', s.halves);
    ok(!S.build(s, 3, 3, 'v'), 'one wall at a time');
    run(s, 1);
    ok(s.halves[0].from === 14 * U - S.WALL_SPEED && s.halves[1].to === 16 * U + S.WALL_SPEED, 'both halves grow ' + S.WALL_SPEED + ' units a tick', s.halves);
    runUntil(s, x => !S.busy(x));
    ok(!S.busy(s) && s.counts.anchors === 2 && s.lives === 2, 'both halves anchor at the walls');
    let wall = true;
    for (let c = 0; c < COLS; c++) wall = wall && s.grid[idx(c, 10)] === S.WALL;
    ok(wall, 'the whole row is now wall');
    ok(s.captured === COLS + 9 * COLS && s.grid[idx(5, 15)] === S.FILLED, 'and the half of the room with no atom was taken', s.captured);
    ok(s.score === s.captured * S.cellPoints(1), 'every square taken scores ' + S.cellPoints(1) + ' at level 1', s.score);
    ok(!S.build(s, 5, 10, 'v') && !S.build(s, 5, 15, 'v'), 'no wall on a taken square');

    // an atom falling through the blue half's path: blue breaks, red still anchors
    s = room([{ x: 13 * U, y: 6 * U, vx: 1, vy: 1 }]);
    S.build(s, 10, 9, 'h');
    runUntil(s, x => !S.busy(x));
    ok(s.lives === 1 && s.counts.hits === 1, 'an atom hitting the growing blue half costs one life', { lives: s.lives, hits: s.counts.hits });
    ok(s.grid[idx(0, 9)] === S.WALL && s.grid[idx(10, 9)] === S.WALL && s.grid[idx(11, 9)] === S.EMPTY, 'the red half still solidifies on its own, the blue one is gone');
    ok(s.atoms[0].vy === -1 && !invariant(s), 'and the atom bounced off it instead of sinking in', s.atoms[0]);

    // a wall tip growing into a resting atom breaks too
    s = room([{ x: 20 * U, y: 5 * U, vx: 1, vy: 1 }]);
    s.frozen = true;
    S.build(s, 10, 5, 'h');
    runUntil(s, x => !S.busy(x));
    ok(s.counts.hits === 1 && s.grid[idx(19, 5)] === S.EMPTY && s.grid[idx(0, 5)] === S.WALL, 'blue growing into a still atom breaks; red anchors at the edge');
    // touching is not hitting: a wall passing right beside an atom is safe
    s = room([{ x: 5 * U, y: 5 * U, vx: 1, vy: 1 }]);
    s.frozen = true;
    S.build(s, 18, 4, 'h');
    runUntil(s, x => !S.busy(x));
    ok(s.counts.hits === 0 && s.lives === 2 && s.captured === 5 * COLS, 'a wall that brushes an atom\'s edge is safe and takes the four rows above', s.captured);
    // a vertical wall: red grows up, blue grows down
    s = room([{ x: 0, y: 0 }]);
    s.frozen = true;
    S.build(s, 7, 10, 'v');
    run(s, 1);
    ok(!s.halves[0].horiz && s.halves[0].from < 10 * U && s.halves[1].to > 12 * U, 'a vertical wall grows up and down', s.halves);
    // a wall clicked on an atom is struck at once
    s = room([{ x: 7 * U, y: 7 * U }]);
    s.frozen = true;
    S.build(s, 7, 7, 'h');
    S.tick(s);
    ok(s.counts.hits === 1 && s.lives === 1 && !s.halves[0].active && s.halves[1].active, 'a wall started on an atom\'s square loses red at once; blue, only touching it, carries on');
    s = room([{ x: 7 * U + 32, y: 7 * U }]);
    s.frozen = true;
    S.build(s, 7, 6, 'v');
    S.tick(s);
    ok(s.counts.hits === 1 && s.lives === 1 && s.halves[0].active && !s.halves[1].active, 'a vertical wall whose blue half starts on an atom loses blue only');
    // last life
    s = room([{ x: 7 * U, y: 7 * U }]);
    s.frozen = true; s.lives = 1;
    S.build(s, 7, 7, 'v');
    S.tick(s);
    ok(s.phase === 'over' && s.reason === 'lives' && s.lives === 0, 'losing the last life ends the game');
    ok(!S.build(s, 3, 3, 'h'), 'and no more walls after that');
    // the clock
    s = room([{ x: 0, y: 0 }]);
    s.time = 3;
    run(s, 5);
    ok(s.phase === 'over' && s.reason === 'time' && s.time === 0, 'the clock running out ends the game');
}

section('score and clearing');
{
    ok(S.cellPoints(1) === 7 && S.cellPoints(2) === 8, '7 points a square with two atoms, 8 with three');
    ok(!S.cleared(420) && S.cleared(421), 'exactly 75% is not enough, 421 squares is');
    // one wall that takes more than 75%: the level ends at once with the bonus
    let s = room([{ x: 0, y: 0 }, { x: 2 * U, y: 3 * U }]);
    s.frozen = true;
    S.build(s, 6, 10, 'v');
    runUntil(s, x => x.phase !== 'play');
    ok(s.phase === 'cleared' && s.captured === 440, 'a wall at column 6 with the atoms left of it takes 440 squares and clears level 1', { phase: s.phase, captured: s.captured });
    const b = s.bonus;
    ok(b.lives === 2 * 1750, 'two lives left: 2 x 1750', b);
    ok(b.area80 === 0 && b.area90 === 0, 'no area bonus below 80%', b);
    ok(b.time === Math.floor(s.time / 6) && b.time > 1450, 'the time bonus is the time left in tenths of a second', b);
    ok(s.score === 440 * 7 + b.total, 'score = squares x 7 + the bonus', s.score);
    ok(!S.busy(s) && !S.build(s, 1, 1, 'h'), 'nothing builds in a cleared room');
    const before = s.score;
    ok(S.nextLevel(s) && s.level === 2 && s.atoms.length === 3 && s.lives === 3 && s.captured === 0 && s.score === before, 'next level: 3 atoms, 3 lives, an empty room, the score kept');
    ok(!S.nextLevel(s), 'and no skipping a level in play');
    // the area bonuses, after the original's numbers
    s = room([{ x: 0, y: 0 }]);
    s.captured = 504;
    ok(S.bonusFor(s).area80 === 3500 && S.bonusFor(s).area90 === 0, 'level 1 at 90%: the whole 3500 of the 80% band');
    s.captured = 558;
    ok(S.bonusFor(s).area90 === 10125, 'level 1 at 558 squares: 54 x 187.5 = 10125 for the 90% band', S.bonusFor(s));
    s.captured = 476;
    ok(S.bonusFor(s).area80 === 1750, 'halfway through the 80% band: half of it');
    s.level = 2; s.captured = 504;
    ok(S.bonusFor(s).area80 === 4000 && S.bonusFor(s).lives === s.lives * 2000, 'level 2: 4000 for the band, 2000 a life');
}

section('seeded bot games');
{
    let bad = '', games = 0, clearedN = 0, overN = 0, maxScore = 0, maxLevel = 0;
    for (let seed = 1; seed <= 200; seed++) {
        const s = S.create(seed * 7919, 1 + (seed % 3));
        let r = seed * 31;
        const next = () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) >>> 8;
        for (let t = 0; t < 40000 && s.phase === 'play'; t++) {
            if (!S.busy(s) && t % 15 === 0) {
                // aim at a square well away from every atom, like a careful player
                const c = next() % COLS, rr = next() % ROWS;
                const near = s.atoms.some(a => Math.abs(a.x - c * U) < 3 * U && Math.abs(a.y - rr * U) < 3 * U);
                if (!near) S.build(s, c, rr, next() % 2 ? 'h' : 'v');
            }
            S.tick(s);
            if (t % 25 === 0) { const e = invariant(s); if (e) { bad = 'seed ' + seed + ' tick ' + t + ': ' + e; break; } }
            if (s.phase === 'cleared') {
                const e = invariant(s);
                if (e || !s.bonus || s.captured <= 420) { bad = 'seed ' + seed + ' cleared badly: ' + e; break; }
                clearedN++;
                S.nextLevel(s);
            }
        }
        if (bad) break;
        const e = invariant(s);
        if (e) { bad = 'seed ' + seed + ' end: ' + e; break; }
        if (s.phase === 'over') overN++;
        if (!Number.isSafeInteger(s.score) || s.score < 0) { bad = 'seed ' + seed + ' score ' + s.score; break; }
        maxScore = Math.max(maxScore, s.score);
        maxLevel = Math.max(maxLevel, s.level);
        games++;
    }
    ok(!bad, '200 seeded bot games keep every atom out of every wall and the count of taken squares exact', bad);
    ok(clearedN > 20 && overN > 20, 'the bot both clears levels and loses games (' + clearedN + ' levels cleared, ' + overN + ' games lost, best level ' + maxLevel + ')', { clearedN, overN });
    ok(maxScore > 10000, 'scores reach five figures (' + maxScore + ')', maxScore);
    console.log('   ' + games + ' games, ' + clearedN + ' levels cleared, ' + overN + ' lost, best level ' + maxLevel + ', best score ' + maxScore);
}

console.log(failures ? failures + ' of ' + checks + ' jezzball checks FAILED' : checks + ' jezzball checks passed');
process.exit(failures ? 1 : 0);

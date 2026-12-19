// check-splitz.mjs - splitz 98's rules without a browser: the page the
// desktop frames, seeded boards that replay exactly, sparks that reflect off
// walls, corners and each other without ever tunnelling, beams that grow in
// two halves and burn out separately, the flood fill that lights empty
// pieces, shields, the clock, the stage targets, the squared claim score and
// stage bonus, sparks splitting from stage 3, and a couple of hundred seeded
// bot games that always end in a valid state.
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
const page = path.join(ROOT, 'games/splitz/index.html');
ok(fs.existsSync(page), 'games/splitz/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'splitz 98', 'titled splitz 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(html.includes('html[data-embedded] .titlebar,html[data-embedded] .menubar{display:none}'), 'and hides its own title and back link when embedded');
ok(/type === 'game-pause'/.test(html), 'it pauses on the desktop\'s game-pause message');
ok(html.includes('if (window.parent !== window && window.parent.unlockAchievement) window.parent.unlockAchievement(id);') && html.includes("achieve('splitz_stage5')"), 'it unlocks splitz_stage5 through the guarded parent call');
ok(!/<script src=|<link rel="stylesheet"/.test(html), 'everything is inline, so the one precached page is the whole game');
const src = (html.match(/<script id="splitz-sim">([\s\S]*?)<\/script>/) || [])[1] || '';
ok(src.length > 2000 && !/Math\.random|Date\.now|document\.|performance\./.test(src), 'the rules script has no Math.random, clock or DOM');
ok((html.match(/'mrhakan98-splitz-'/g) || []).length === 1 && ['stats', 'save', 'prefs'].every(k => html.includes("saveJson('" + k + "'")), 'saves live under mrhakan98-splitz-stats/save/prefs');
const docs = fs.readFileSync(path.join(ROOT, 'js/documents.js'), 'utf8');
ok(['stats', 'save', 'prefs'].every(k => docs.includes("'mrhakan98-splitz-" + k + "'")), 'and the documents backup lists all three');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("splitz: { key: 'splitz', title: 'splitz 98'") && classics.includes("src: 'games/splitz/'"), 'games/classics.js frames it');
ok(!/\p{Extended_Pictographic}|\uFE0F/u.test(html), 'no emoji in the page');

const scope = createTestScope();
loadGameScript(src, scope, 'splitz-sim');
const S = scope.SplitzSim;
ok(!!S, 'the inline rules load in node');
if (!S) { console.log(failures + ' of ' + checks + ' splitz checks FAILED'); process.exit(1); }
const { COLS, ROWS, TOTAL, U, BALL, W, H, SPEED } = S;
const idx = (c, r) => r * COLS + c;
const snap = s => JSON.stringify({ sparks: s.sparks, grid: Array.from(s.grid), halves: s.halves, shields: s.shields, score: s.score, time: s.time, phase: s.phase });
// an empty stage board holding exactly these sparks
function room(sparks, stage = 1) {
    const s = S.create(1, stage);
    s.sparks = sparks.map(a => ({ vx: 1, vy: 1, b: 0, ax: 0, gen: 0, born: -1, ...a }));
    return s;
}
const run = (s, n) => { for (let i = 0; i < n && s.phase === 'play'; i++) S.tick(s); };
const runUntil = (s, f, max = 5000) => { let n = 0; while (!f(s) && s.phase === 'play' && n++ < max) S.tick(s); return n; };
function invariant(s) {
    for (const a of s.sparks) {
        if (a.x < 0 || a.y < 0 || a.x + BALL > W || a.y + BALL > H) return 'spark off the board ' + JSON.stringify(a);
        if (S.boxSolid(s, a.x, a.y)) return 'spark inside a wall ' + JSON.stringify(a);
        if (Math.abs(a.vx) !== 1 || Math.abs(a.vy) !== 1) return 'spark off the diagonal ' + JSON.stringify(a);
    }
    if (s.sparks.length > S.MAX_SPARKS) return 'too many sparks: ' + s.sparks.length;
    let n = 0;
    for (let i = 0; i < TOTAL; i++) if (s.grid[i]) n++;
    if (n !== s.captured) return 'captured ' + s.captured + ' but ' + n + ' squares are lit';
    return '';
}

section('stages, shields and the clock');
{
    ok(TOTAL === 600 && COLS === 30 && ROWS === 20, 'the board is 30 x 20 = 600 squares');
    ok([1, 2, 3, 4, 5, 6].map(S.sparksFor).join() === '2,3,3,4,4,5', 'two sparks on stage 1, one more every second stage');
    ok(S.sparksFor(46) === 24 && S.sparksFor(90) === 24, 'and never more than 24 to start with');
    ok([1, 2, 3, 4, 8, 20].map(S.targetFor).join() === '70,72,74,76,84,84', 'the target: 70% on stage 1, two points more a stage, up to 84%');
    ok(S.needFor(1) === 420 && S.needFor(8) === 504, 'which is 420 squares on stage 1');
    ok([1, 2, 3, 7, 20].map(S.timeFor).join() === '120,140,160,240,240', 'clock: 120 s, 20 s more a stage, up to 240');
    ok(S.splitAt(1) === 0 && S.splitAt(2) === 0 && S.splitAt(3) === 14 && S.splitAt(4) === 10 && S.splitAt(5) === 8 && S.splitAt(30) === 8, 'sparks split from stage 3: after 14 bounces, 10 on stage 4, then 8');
    const s = S.create(7, 3);
    ok(s.sparks.length === 3 && s.shields === 3 && s.time === 160 * 60 && s.phase === 'play', 'create(seed, 3) sets up stage 3 with 3 shields', { sparks: s.sparks.length, shields: s.shields, time: s.time });
    ok(s.sparks.every((a, i) => s.sparks.every((b, j) => i === j || !S.boxes(a.x, a.y, b.x, b.y))), 'no two sparks start on top of each other');
    ok(S.create(9, 46).sparks.length === 24, 'stage 46 fits 24 sparks onto the board');
}

section('determinism');
{
    const play = seed => {
        const s = S.create(seed, 4);
        for (let t = 0; t < 4000 && s.phase === 'play'; t++) {
            if (t % 97 === 0) S.build(s, (t * 7) % COLS, (t * 3) % ROWS, t % 2 ? 'v' : 'h');
            S.tick(s);
        }
        return snap(s);
    };
    ok(play(1234) === play(1234), 'the same seed and the same taps replay exactly, splits included');
    ok(play(1234) !== play(1235), 'another seed is another game');
    ok(snap(S.create(55, 1)) === snap(S.create(55, 1)), 'a fresh board from a seed is the same board');
    const a = S.create(3, 1), b = S.create(3, 1);
    run(a, 600); run(b, 300); run(b, 300);
    ok(snap(a) === snap(b), 'ticks are ticks: 600 at once equals 300 + 300');
}

section('spark physics');
{
    let s = room([{ x: W - BALL - 2, y: 640, vx: 1, vy: 1 }]);
    S.tick(s);
    ok(s.sparks[0].x === W - BALL - 3 && s.sparks[0].vx === -1, 'off the right edge: x mirrors exactly (2 in, 3 back)', s.sparks[0]);
    ok(s.sparks[0].y === 640 + SPEED && s.sparks[0].vy === 1, 'and the other axis carries on untouched', s.sparks[0]);
    ok(s.sparks[0].b === 1, 'and that counts as one bounce', s.sparks[0].b);
    s = room([{ x: 1, y: 1, vx: -1, vy: -1 }]);
    S.tick(s);
    ok(s.sparks[0].x === SPEED - 1 && s.sparks[0].y === SPEED - 1 && s.sparks[0].vx === 1 && s.sparks[0].vy === 1, 'into a corner: both axes reflect exactly', s.sparks[0]);
    s = room([{ x: 10 * U - 2, y: 10 * U - 1, vx: 1, vy: 1 }]);
    s.grid[idx(11, 10)] = S.WALL; s.grid[idx(11, 11)] = S.WALL; s.grid[idx(10, 11)] = S.WALL; s.captured = 3;
    S.tick(s);
    ok(s.sparks[0].x === 10 * U - 3 && s.sparks[0].y === 10 * U - 4 && s.sparks[0].vx === -1 && s.sparks[0].vy === -1, 'into an inside corner of walls: back the way it came', s.sparks[0]);
    s = S.create(77, 2);
    let steady = true, maxMove = 0;
    for (let t = 0; t < 3000; t++) {
        const before = s.sparks.map(a => [a.x, a.y]);
        S.tick(s);
        s.sparks.forEach((a, i) => { maxMove = Math.max(maxMove, Math.abs(a.x - before[i][0]), Math.abs(a.y - before[i][1])); });
        if (invariant(s)) { steady = false; break; }
    }
    ok(steady && maxMove <= SPEED, 'sparks for 3000 ticks: always on the board, always diagonal, never more than ' + SPEED + ' units a tick', { maxMove, err: invariant(s) });
    let tunnels = 0, starts = 0;
    for (let off = 0; off < U; off += 3) {
        s = room([{ x: 5 * U + off, y: 2 * U, vx: 1, vy: 1 }]);
        for (let r = 0; r < ROWS; r++) s.grid[idx(12, r)] = S.WALL;
        s.captured = ROWS;
        starts++;
        for (let t = 0; t < 900; t++) { S.tick(s); if (s.sparks[0].x + BALL > 12 * U) tunnels++; }
    }
    ok(tunnels === 0, 'a one square thick wall is never crossed, from ' + starts + ' different starts');
    s = room([{ x: 3 * U, y: 5 * U, vx: 1, vy: 1 }, { x: 3 * U + BALL + 7, y: 5 * U, vx: -1, vy: 1 }]);
    S.tick(s);
    ok(s.sparks[0].vx === -1 && s.sparks[1].vx === 1 && !S.boxes(s.sparks[0].x, s.sparks[0].y, s.sparks[1].x, s.sparks[1].y), 'two sparks meeting head on bounce apart', s.sparks);
    ok(s.sparks[0].b === 0 && s.sparks[1].b === 0, 'and spark on spark is not a bounce that counts toward a split');
    let overlaps = 0;
    s = S.create(4242, 2);
    s.sparks = S.create(4242, 40).sparks;
    const start = new Set();
    s.sparks.forEach((a, i) => s.sparks.forEach((b, j) => { if (i < j && S.boxes(a.x, a.y, b.x, b.y)) start.add(i + ',' + j); }));
    for (let t = 0; t < 2000; t++) {
        S.tick(s);
        for (let i = 0; i < s.sparks.length; i++) for (let j = i + 1; j < s.sparks.length; j++) {
            if (S.boxes(s.sparks[i].x, s.sparks[i].y, s.sparks[j].x, s.sparks[j].y) && !start.has(i + ',' + j)) overlaps++;
        }
    }
    ok(overlaps === 0, s.sparks.length + ' sparks for 2000 ticks never pass through each other', overlaps);
    s = room([{ x: 0, y: 0, vx: 1, vy: 1 }]);
    s.grid[idx(1, 0)] = S.WALL; s.grid[idx(0, 1)] = S.WALL; s.grid[idx(1, 1)] = S.WALL; s.captured = 3;
    run(s, 100);
    ok(s.sparks[0].x === 0 && s.sparks[0].y === 0 && !invariant(s), 'a spark boxed into one square stays put without escaping', s.sparks[0]);
}

section('splitting sparks');
{
    let s = room([{ x: 5 * U, y: 5 * U, b: 13 }], 2);
    run(s, 200);
    ok(s.sparks.length === 1, 'no splits before stage 3');
    s = room([{ x: W - BALL - 2, y: 5 * U, vx: 1, vy: 1, b: 13 }], 3);
    S.tick(s);
    ok(s.sparks.length === 2 && s.counts.splits === 1, 'on stage 3 the 14th bounce splits a spark in two', s.sparks.length);
    const [p, c] = s.sparks;
    ok(c.x === p.x && c.y === p.y && c.vx === p.vx && p.vx === -1 && c.vy === -p.vy, 'the new one starts on top of it, away from the wall like its parent but the other way along it', s.sparks);
    const fl = room([{ x: 5 * U, y: 1, vx: 1, vy: -1, b: 13 }], 3);
    S.tick(fl);
    ok(fl.sparks.length === 2 && fl.sparks[1].vy === 1 && fl.sparks[0].vy === 1 && fl.sparks[1].vx === -fl.sparks[0].vx, 'off the ceiling: both head down, one each way', fl.sparks);
    ok(p.gen === 1 && c.gen === 1 && p.b === 0 && c.born === s.ticks && p.born === s.ticks, 'both are marked as split and the bounce count restarts');
    run(s, 40);
    ok(!S.boxes(s.sparks[0].x, s.sparks[0].y, s.sparks[1].x, s.sparks[1].y) && !invariant(s), 'and they drift apart without getting stuck', s.sparks);
    s.sparks[0].b = 500; s.sparks[1].b = 500;
    run(s, 10);
    ok(s.sparks.length === 2, 'a spark that has split once never splits again');
    // the cap
    s = room([], 6);
    for (let i = 0; i < S.MAX_SPARKS; i++) s.sparks.push({ x: (i % 10) * 3 * U, y: Math.floor(i / 10) * 6 * U, vx: 1, vy: 1, b: 100, ax: 1, gen: 0, born: -1 });
    S.tick(s);
    ok(s.sparks.length === S.MAX_SPARKS, 'no splits past ' + S.MAX_SPARKS + ' sparks', s.sparks.length);
    // a long stage 3 game splits on its own
    s = S.create(31, 3);
    run(s, 60 * 60);
    ok(s.counts.splits >= 1 && s.sparks.length > 3 && !invariant(s), 'a minute of stage 3 left alone splits sparks', { splits: s.counts.splits, sparks: s.sparks.length });
    // splitting inside a fenced off pocket stays in the pocket
    s = room([{ x: 0, y: 0, b: 13 }], 3);
    for (let r = 0; r < 4; r++) s.grid[idx(4, r)] = S.WALL;
    for (let c = 0; c < 4; c++) s.grid[idx(c, 4)] = S.WALL;
    s.grid[idx(4, 4)] = S.WALL; s.captured = 9;
    run(s, 400);
    ok(s.sparks.length === 2 && s.sparks.every(a => a.x + BALL <= 4 * U && a.y + BALL <= 4 * U) && !invariant(s), 'a spark fenced into a pocket splits inside the pocket', s.sparks);
}

section('flood fill');
{
    let s = room([{ x: 2 * U, y: 2 * U }]);
    for (let r = 0; r < ROWS; r++) s.grid[idx(10, r)] = S.WALL;
    let n = S.fill(s);
    ok(n === 19 * ROWS, 'a full height wall at column 10: the 19 x 20 side with no spark is lit', n);
    ok(s.grid[idx(29, 19)] === S.FILLED && s.grid[idx(0, 0)] === S.EMPTY && s.grid[idx(10, 5)] === S.WALL, 'lit squares are marked FILLED, the spark side stays empty');
    s = room([{ x: 2 * U, y: 2 * U }, { x: 20 * U, y: 2 * U }]);
    for (let r = 0; r < ROWS; r++) s.grid[idx(10, r)] = S.WALL;
    ok(S.fill(s) === 0, 'a spark on each side: nothing is lit');
    s = room([{ x: 0, y: 0 }]);
    for (let c = 0; c < 4; c++) s.grid[idx(c, 3)] = S.WALL;
    for (let r = 0; r < 3; r++) s.grid[idx(4, r)] = S.WALL;
    n = S.fill(s);
    ok(n === TOTAL - 12 - 7, 'a diagonal corner gap does not leak: everything outside the 4 x 3 pocket is lit', n);
    s = room([{ x: 5 * U, y: 5 * U + 32 }]);
    for (let r = 0; r < ROWS; r++) { s.grid[idx(4, r)] = S.WALL; s.grid[idx(6, r)] = S.WALL; if (r !== 5 && r !== 6) s.grid[idx(5, r)] = S.WALL; }
    n = S.fill(s);
    ok(n === TOTAL - 60 && s.grid[idx(5, 5)] === S.EMPTY && s.grid[idx(5, 6)] === S.EMPTY, 'both squares under a straddling spark stay empty, the ' + (TOTAL - 60) + ' others are lit', n);
    s = room([{ x: 2 * U, y: 2 * U }]);
    for (let r = 0; r < ROWS; r++) if (r !== 8) s.grid[idx(10, r)] = S.WALL;
    s.captured = ROWS - 1;
    S.build(s, 10, 8, 'h');
    ok(S.fill(s) === 0, 'a gap held only by a growing beam keeps the far side open');
}

section('beams');
{
    let s = room([{ x: 0, y: 0, vx: 1, vy: 1 }]);
    s.frozen = true;
    ok(!S.build(s, -1, 3, 'h') && !S.build(s, COLS, 3, 'h'), 'no beam off the board');
    ok(S.build(s, 15, 10, 'h'), 'a beam can start on an empty square');
    ok(s.halves[0].active && s.halves[1].active && s.halves[0].from === 15 * U && s.halves[1].to === 17 * U, 'gold takes the square, cyan the next one', s.halves);
    ok(!S.build(s, 3, 3, 'v'), 'one beam at a time');
    run(s, 1);
    ok(s.halves[0].from === 15 * U - S.WALL_SPEED && s.halves[1].to === 17 * U + S.WALL_SPEED, 'both halves grow ' + S.WALL_SPEED + ' units a tick', s.halves);
    runUntil(s, x => !S.busy(x));
    ok(!S.busy(s) && s.counts.anchors === 2 && s.shields === 3, 'both halves anchor at the edges');
    let wall = true;
    for (let c = 0; c < COLS; c++) wall = wall && s.grid[idx(c, 10)] === S.WALL;
    ok(wall, 'the whole row is now wall');
    ok(s.captured === COLS + 9 * COLS && s.grid[idx(5, 15)] === S.FILLED, 'and the half of the board with no spark was lit', s.captured);
    ok(!S.build(s, 5, 10, 'v') && !S.build(s, 5, 15, 'v'), 'no beam on a lit square');

    s = room([{ x: 13 * U, y: 6 * U, vx: 1, vy: 1 }]);
    S.build(s, 10, 9, 'h');
    runUntil(s, x => !S.busy(x));
    ok(s.shields === 2 && s.counts.hits === 1 && s.stageHits === 1, 'a spark burning through the growing cyan half costs one shield', { shields: s.shields, hits: s.counts.hits });
    ok(s.grid[idx(0, 9)] === S.WALL && s.grid[idx(10, 9)] === S.WALL && s.grid[idx(11, 9)] === S.EMPTY, 'the gold half still sets on its own, the cyan one is gone');
    ok(s.sparks[0].vy === -1 && !invariant(s), 'and the spark bounced off it instead of sinking in', s.sparks[0]);

    s = room([{ x: 20 * U, y: 5 * U, vx: 1, vy: 1 }]);
    s.frozen = true;
    S.build(s, 10, 5, 'h');
    runUntil(s, x => !S.busy(x));
    ok(s.counts.hits === 1 && s.grid[idx(19, 5)] === S.EMPTY && s.grid[idx(0, 5)] === S.WALL, 'cyan growing into a still spark burns out; gold anchors at the edge');
    s = room([{ x: 5 * U, y: 5 * U, vx: 1, vy: 1 }]);
    s.frozen = true;
    S.build(s, 18, 4, 'h');
    runUntil(s, x => !S.busy(x));
    ok(s.counts.hits === 0 && s.shields === 3 && s.captured === 5 * COLS, 'a beam that brushes a spark\'s edge is safe and lights the four rows above', s.captured);
    s = room([{ x: 0, y: 0 }]);
    s.frozen = true;
    S.build(s, 7, 10, 'v');
    run(s, 1);
    ok(!s.halves[0].horiz && s.halves[0].from < 10 * U && s.halves[1].to > 12 * U, 'a vertical beam grows up and down', s.halves);
    s = room([{ x: 7 * U, y: 7 * U }]);
    s.frozen = true;
    S.build(s, 7, 7, 'h');
    S.tick(s);
    ok(s.counts.hits === 1 && s.shields === 2 && !s.halves[0].active && s.halves[1].active, 'a beam fired on a spark\'s square loses gold at once; cyan, only touching it, carries on');
    s = room([{ x: 7 * U + 32, y: 7 * U }]);
    s.frozen = true;
    S.build(s, 7, 6, 'v');
    S.tick(s);
    ok(s.counts.hits === 1 && s.shields === 2 && s.halves[0].active && !s.halves[1].active, 'a vertical beam whose cyan half starts on a spark loses cyan only');
    s = room([{ x: 7 * U, y: 7 * U }]);
    s.frozen = true; s.shields = 1;
    S.build(s, 7, 7, 'v');
    S.tick(s);
    ok(s.phase === 'over' && s.reason === 'shields' && s.shields === 0, 'losing the last shield ends the game');
    ok(!S.build(s, 3, 3, 'h'), 'and no more beams after that');
    s = room([{ x: 0, y: 0 }]);
    s.time = 3;
    run(s, 5);
    ok(s.phase === 'over' && s.reason === 'time' && s.time === 0, 'the clock running dry ends the game');
}

section('score and clearing');
{
    ok(S.claimPoints(10, 2) === 52 && S.claimPoints(200, 2) === 2000 && S.claimPoints(200, 5) === 2600, 'a claim: (3 + sparks) a square plus squares squared / 40');
    ok(S.claimPoints(200, 2) > 4 * S.claimPoints(50, 2), 'so one cut of 200 beats four of 50');
    ok(!S.cleared(419, 1) && S.cleared(420, 1) && !S.cleared(431, 2) && S.cleared(432, 2), '420 squares (70%) clears stage 1, 432 (72%) stage 2');
    let s = room([{ x: 0, y: 0 }, { x: 2 * U, y: 3 * U }]);
    s.frozen = true;
    S.build(s, 6, 10, 'v');
    runUntil(s, x => x.phase !== 'play');
    ok(s.phase === 'cleared' && s.captured === 480, 'a beam at column 6 with the sparks left of it lights 480 squares and clears stage 1', { phase: s.phase, captured: s.captured });
    const b = s.bonus;
    ok(b.over === 60 * 10 && b.clean === 500, '60 squares past the target at 10 a square, and the clean stage bonus', b);
    ok(b.time === Math.ceil(s.time / 60) * 5 && b.time > 590, 'the clock bonus is 5 a second left', b);
    ok(s.score === s.stageScore + b.total && s.stageScore > 480 * 5, 'score = the claims + the bonus', s.score);
    ok(!S.busy(s) && !S.build(s, 1, 1, 'h'), 'nothing fires on a claimed board');
    const before = s.score;
    s.shields = 2;
    ok(S.nextStage(s) && s.stage === 2 && s.sparks.length === 3 && s.shields === 3 && s.captured === 0 && s.score === before, 'next stage: 3 sparks, a shield back, an empty board, the score kept');
    ok(!S.nextStage(s), 'and no skipping a stage in play');
    s.phase = 'cleared'; s.shields = S.MAX_SHIELDS;
    S.nextStage(s);
    ok(s.shields === S.MAX_SHIELDS, 'shields top out at ' + S.MAX_SHIELDS);
    s = room([{ x: 0, y: 0 }], 3);
    s.captured = 500; s.stageHits = 1; s.time = 61 * 60 - 30;
    const b3 = S.bonusFor(s);
    ok(b3.over === (500 - 444) * 30 && b3.clean === 0 && b3.time === 305, 'stage 3: 30 a square past 444, no clean bonus after a hit, 61 s left is 305', b3);
}

section('seeded bot games');
{
    let bad = '', games = 0, clearedN = 0, overN = 0, maxScore = 0, maxStage = 0, splitsN = 0;
    for (let seed = 1; seed <= 200; seed++) {
        const s = S.create(seed * 7919, 1 + (seed % 4));
        let r = seed * 31;
        const next = () => (r = (Math.imul(r, 1103515245) + 12345) >>> 0) >>> 8;
        for (let t = 0; t < 40000 && s.phase === 'play'; t++) {
            if (!S.busy(s) && t % 15 === 0) {
                const c = next() % COLS, rr = next() % ROWS;
                const near = s.sparks.some(a => Math.abs(a.x - c * U) < 3 * U && Math.abs(a.y - rr * U) < 3 * U);
                if (!near) S.build(s, c, rr, next() % 2 ? 'h' : 'v');
            }
            S.tick(s);
            if (t % 25 === 0) { const e = invariant(s); if (e) { bad = 'seed ' + seed + ' tick ' + t + ': ' + e; break; } }
            if (s.phase === 'cleared') {
                const e = invariant(s);
                if (e || !s.bonus || !S.cleared(s.captured, s.stage)) { bad = 'seed ' + seed + ' cleared badly: ' + e; break; }
                clearedN++;
                S.nextStage(s);
            }
        }
        if (bad) break;
        const e = invariant(s);
        if (e) { bad = 'seed ' + seed + ' end: ' + e; break; }
        if (s.phase === 'over') overN++;
        if (!Number.isSafeInteger(s.score) || s.score < 0) { bad = 'seed ' + seed + ' score ' + s.score; break; }
        maxScore = Math.max(maxScore, s.score);
        maxStage = Math.max(maxStage, s.stage);
        splitsN += s.counts.splits;
        games++;
    }
    ok(!bad, '200 seeded bot games keep every spark out of every wall and the count of lit squares exact', bad);
    ok(clearedN > 20 && overN > 20, 'the bot both clears stages and loses games (' + clearedN + ' stages cleared, ' + overN + ' games lost, best stage ' + maxStage + ')', { clearedN, overN });
    ok(splitsN > 20, 'and sparks split along the way (' + splitsN + ')', splitsN);
    ok(maxScore > 10000, 'scores reach five figures (' + maxScore + ')', maxScore);
    console.log('   ' + games + ' games, ' + clearedN + ' stages cleared, ' + overN + ' lost, best stage ' + maxStage + ', best score ' + maxScore + ', ' + splitsN + ' splits');
}

console.log(failures ? failures + ' of ' + checks + ' splitz checks FAILED' : checks + ' splitz checks passed');
process.exit(failures ? 1 : 0);

// check-chainz.mjs - chainz 98's rules without a browser: tracks measured by
// arc length, chain spacing, insertion, matches, pull-backs and combo counts,
// power marbles, the hopper quota, clearing and losing a level, determinism,
// and seeded bot runs over every level. The rules are inline in the page
// (one precached file), so this pulls the chainz-sim script out of it.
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
const pagePath = path.join(ROOT, 'games/chainz/index.html');
ok(fs.existsSync(pagePath), 'games/chainz/index.html exists');
const html = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'chainz 98', 'titled chainz 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(/html\[data-embedded\] \.titlebar/.test(html), 'embedded, it hides its own title bar');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("chainz: { key: 'chainz', title: 'chainz 98'") && classics.includes("src: 'games/chainz/'"), 'games/classics.js frames it');
ok(html.includes("try { if (window.parent !== window && window.parent.unlockAchievement) window.parent.unlockAchievement(id); } catch (e) {"), 'achievements go through the guarded parent call');
ok(html.includes("achieve('chainz_level5')"), 'and level 5 asks for chainz_level5');
const fun = fs.readFileSync(path.join(ROOT, 'js/fun.js'), 'utf8');
ok(/chainz_level5:/.test(fun), 'which the desktop knows about');
const docs = fs.readFileSync(path.join(ROOT, 'js/documents.js'), 'utf8');
for (const k of ['save', 'stats', 'prefs']) ok(docs.includes("'mrhakan98-chainz-" + k + "'") && html.includes("loadJSON('" + k + "'"), 'the page keeps mrhakan98-chainz-' + k + ', which the backup knows');
ok(/const KEY = 'mrhakan98-chainz-';/.test(html), 'under the mrhakan98-chainz- prefix');
ok(html.split('\n').filter(l => /localStorage\./.test(l)).every(l => /try \{/.test(l)), 'every storage call sits in a try');
ok(/get\('test'\) === '1'/.test(html) && /if \(TEST\) \{\s*window\.CHAINZ_TEST/.test(html), 'the test hook only exists under ?test=1');
ok(/game-pause/.test(html) && /visibilitychange/.test(html), 'it pauses on game-pause and a hidden tab');
ok(!/\p{Extended_Pictographic}/u.test(html.replace(/[\u25B6\u25C0\u2190-\u2195]/g, '')), 'no emoji');
const simSrc = (html.match(/<script id="chainz-sim">([\s\S]*?)<\/script>/) || [])[1] || '';
ok(simSrc.length > 1000, 'the rules are an inline script of their own');
ok(!/document|Math\.random|Date\.now|performance/.test(simSrc), 'and touch no DOM, clock or Math.random');

const scope = createTestScope();
loadGameScript(simSrc, scope, 'chainz-sim');
const S = scope.ChainzSim;
const { D, R } = S;
const P = { x: 0, y: 0 }, Q = { x: 0, y: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const run = (s, n) => { for (let i = 0; i < n && s.phase === 'play'; i++) S.tick(s); };
// a hand-made chain on track 0: colours from the tail to the head, touching, tail at `at`
function lay(s, colors, at, ti = 0) {
    const tr = s.tracks[ti];
    tr.balls = colors.map((c, i) => S.newBall(s, c, at + i * D));
    tr.rush = false;
    return tr;
}
function quiet(s) { s.hopper = false; for (const tr of s.tracks) { tr.balls = []; tr.rush = false; } s.events.length = 0; }
// a hit point just ahead of (+1) or behind (-1) ball j, along the track
function hitNear(tr, j, side) {
    const b = tr.balls[j];
    S.posAt(tr.path, b.s, P); S.tangentAt(tr.path, b.s, Q);
    return { x: P.x + Q.x * side * 8, y: P.y + Q.y * side * 8 };
}
const colorsOf = tr => tr.balls.map(b => b.c);
const pops = s => s.events.filter(e => e.k === 'pop');

section('levels and tracks');
{
    ok(S.LEVELS.length >= 8, 'at least eight levels', S.LEVELS.length);
    const twin = S.LEVELS.filter(L => L.tracks.length === 2).length;
    ok(twin >= 2 && S.LEVELS.slice(0, 6).every(L => L.tracks.length === 1), 'one track first, two tracks later (' + twin + ' levels)');
    ok(new Set(S.PATHS.map(p => p[0].len)).size === S.LEVELS.length, 'every level has its own curve');
    const kinds = S.LEVELS.map(L => L.tracks[0].map(p => (p.spiral ? 'spiral' : 'poly')).join('+'));
    ok(kinds.some(k => k.includes('spiral')) && kinds.some(k => k === 'poly'), 'spirals and rounded runs both appear', kinds);
    let colorsUp = true, speedUp = true;
    for (let i = 1; i < S.LEVELS.length; i++) {
        if (S.LEVELS[i].colors < S.LEVELS[i - 1].colors) colorsUp = false;
        if (S.LEVELS[i].tracks.length === S.LEVELS[i - 1].tracks.length && S.LEVELS[i].speed <= S.LEVELS[i - 1].speed) speedUp = false;
        if (S.LEVELS[i].quota <= S.LEVELS[i - 1].quota) speedUp = false;
    }
    ok(colorsUp && S.LEVELS[0].colors === 4 && S.LEVELS[S.LEVELS.length - 1].colors === 6, 'colours go from four to six');
    ok(speedUp, 'speed rises within each track count, and every level asks for more marbles');
    const bad = [];
    S.LEVELS.forEach((L, li) => {
        const paths = S.PATHS[li];
        paths.forEach((p, ti) => {
            for (let s = 0; s <= p.len; s += 3) {
                S.posAt(p, s, P);
                if (Math.hypot(P.x - L.cannon[0], P.y - L.cannon[1]) < 60) { bad.push(L.name + ': track by the cannon'); break; }
                if (s > 2 * D && (P.x < R || P.x > S.W - R || P.y < R || P.y > S.H - R)) { bad.push(L.name + ': off the table at ' + s); break; }
                for (let s2 = s + 3 * D; s2 <= p.len; s2 += 6) { S.posAt(p, s2, Q); if (dist(P, Q) < 2 * R + 6) { bad.push(L.name + ': track crowds itself'); s2 = p.len + 1; s = p.len + 1; } }
                for (let t2 = ti + 1; t2 < paths.length; t2++) for (let s2 = 0; s2 <= paths[t2].len; s2 += 6) { S.posAt(paths[t2], s2, Q); if (dist(P, Q) < 2 * R + 6) { bad.push(L.name + ': tracks touch'); s2 = 1e9; s = p.len + 1; } }
            }
        });
    });
    ok(!bad.length, 'every track stays on the table, clear of the cannon, itself and its twin', bad.slice(0, 6));
}

section('arc-length parametrisation');
{
    let worstStep = 0, worstChord = 1, worstOver = 0;
    for (const paths of S.PATHS) for (const p of paths) {
        for (let s = 0; s < p.len; s++) { S.posAt(p, s, P); S.posAt(p, s + 1, Q); worstStep = Math.max(worstStep, Math.abs(dist(P, Q) - 1)); }
        for (let s = 0; s + D <= p.len; s += 1.7) {
            S.posAt(p, s, P); S.posAt(p, s + D, Q);
            const c = dist(P, Q) / D;
            worstChord = Math.min(worstChord, c); worstOver = Math.max(worstOver, c);
        }
    }
    ok(worstStep < 0.02, 'every resampled step is one pixel of track', worstStep);
    ok(worstChord > 0.95 && worstOver < 1.0005, 'marbles a diameter apart in arc are a diameter apart on the table, even in the bends', [worstChord, worstOver]);
    // a path made of a straight and a tight arc is measured right
    const p = S.buildPath([{ poly: [[0, 0], [100, 0], [100, 100]], r: 20 }]);
    const expect = 80 + 80 + Math.PI * 20 / 2;
    ok(Math.abs(p.len - Math.floor(expect)) <= 1, 'a straight-corner-straight is as long as it should be', [p.len, expect]);
    S.posAt(p, 50, P); ok(Math.abs(P.x - 50) < 0.01 && Math.abs(P.y) < 0.01, 'and halfway down the first straight is at x=50');
    S.posAt(p, -10, P); ok(Math.abs(P.x + 10) < 0.01, 'before the start it carries on straight back');
}

section('spawning and spacing');
{
    const s = S.create(11, 1);
    run(s, 900);
    const b = s.tracks[0].balls;
    ok(b.length > 25, 'the hopper feeds a chain in', b.length);
    let even = true;
    for (let i = 1; i < b.length; i++) if (Math.abs(b[i].s - b[i - 1].s - D) > 1e-6) even = false;
    ok(even, 'an untouched chain is exactly one diameter per marble');
    let onTable = 0, spaced = true;
    for (let i = 1; i < b.length; i++) {
        if (b[i - 1].s < 0) continue;
        onTable++;
        S.posAt(s.tracks[0].path, b[i - 1].s, P); S.posAt(s.tracks[0].path, b[i].s, Q);
        if (dist(P, Q) < D * 0.95) spaced = false;
    }
    ok(spaced && onTable > 20, 'and on the table no two marbles overlap', onTable);
    ok(!s.tracks[0].rush && b[b.length - 1].s > s.tracks[0].path.len * S.LEVELS[0].rush - 1, 'the chain rushes in, then slows to its level speed');
    const head = b[b.length - 1].s;
    run(s, 60);
    ok(Math.abs(b[b.length - 1].s - head - 60 * S.LEVELS[0].speed) < 1e-6, 'a level 1 chain rolls ' + (60 * S.LEVELS[0].speed).toFixed(1) + ' px a second', b[b.length - 1].s - head);
    let maxRun = 0, cur = 0, last = -1;
    const seen = new Set();
    for (const ball of b) { cur = ball.c === last ? cur + 1 : 1; last = ball.c; maxRun = Math.max(maxRun, cur); seen.add(ball.c); }
    ok(maxRun <= 2, 'the hopper never lays three of a colour in a row', maxRun);
    ok(seen.size === 4 && [...seen].every(c => c >= 0 && c < 4), 'level 1 uses exactly its four colours', [...seen]);
}

section('shooting, swapping, insertion');
{
    const s = S.create(5, 1);
    quiet(s);
    const tr = lay(s, [0, 1, 2, 3, 0, 1], 300);
    s.speed = 0;
    const before = tr.balls.map(b => b.s);
    const h = hitNear(tr, 2, 1);
    S.insert(s, tr, 2, h.x, h.y, 1);
    ok(tr.balls.length === 7 && tr.balls[3].c === 1 && Math.abs(tr.balls[3].s - (before[2] + D)) < 1e-9, 'a marble hitting the front half of a marble goes in ahead of it', colorsOf(tr));
    ok(tr.balls.slice(4).every((b, i) => Math.abs(b.s - (before[3 + i] + D)) < 1e-9), 'and everything ahead moves up one diameter');
    ok(tr.balls.slice(0, 3).every((b, i) => b.s === before[i]), 'while everything behind stays put');
    const h2 = hitNear(tr, 1, -1);
    S.insert(s, tr, 1, h2.x, h2.y, 3);
    ok(colorsOf(tr).join('') === '03121301', 'a marble hitting the back half goes in behind it', colorsOf(tr));
    let even = true;
    for (let i = 1; i < tr.balls.length; i++) if (Math.abs(tr.balls[i].s - tr.balls[i - 1].s - D) > 1e-9) even = false;
    ok(even, 'and the chain is evenly spaced again');
    // the tail: a marble behind the last one becomes the new tail
    const h3 = hitNear(tr, 0, -1), tail = tr.balls[0].s;
    S.insert(s, tr, 0, h3.x, h3.y, 2);
    ok(tr.balls[0].c === 2 && Math.abs(tr.balls[0].s - (tail - D)) < 1e-9 && tr.balls[1].s === tail, 'behind the tail it simply becomes the tail');

    // fire, cooldown, max shots, swap
    const f = S.create(6, 1);
    const c0 = f.cur, n0 = f.next;
    ok(S.swap(f) === (c0 !== n0) && (c0 === n0 || (f.cur === n0 && f.next === c0)), 'swap trades the loaded and the next marble');
    const loaded = f.cur, next = f.next;
    ok(S.fire(f) && f.shots.length === 1 && f.shots[0].c === loaded && f.cur === next, 'fire sends the loaded marble and loads the next');
    ok(!S.fire(f), 'the spring needs a moment between shots');
    run(f, S.COOLDOWN); S.fire(f); run(f, S.COOLDOWN); S.fire(f); run(f, S.COOLDOWN);
    ok(f.shots.length <= S.MAX_SHOTS && !(f.shots.length === S.MAX_SHOTS && S.fire(f)), 'no more than ' + S.MAX_SHOTS + ' marbles in the air');
    // a shot into nothing leaves the table and breaks the streak
    const m = S.create(7, 1);
    quiet(m);
    lay(m, [0, 0], 1500);
    m.speed = 0; m.streak = 4;
    S.setAim(m, Math.atan2(480 - m.cy, 300 - m.cx));
    S.fire(m);
    run(m, 80);
    ok(!m.shots.length && m.events.some(e => e.k === 'miss') && m.streak === 0, 'a miss flies off the table and resets the streak');
    // trace() says where a real shot lands
    const t = S.create(8, 2);
    run(t, 400);
    t.speed = 0; for (const tr2 of t.tracks) tr2.rush = false;
    let agreed = 0, tried = 0;
    for (let a = -Math.PI; a < Math.PI && tried < 30; a += 0.11) {
        const h4 = S.trace(t, a);
        if (!h4) continue;
        tried++;
        const target = t.tracks[h4.ti].balls[h4.j].id;
        const copy = structuredClone({ ...t, tracks: t.tracks.map(x => ({ ...x, path: null })) });
        copy.tracks.forEach((x, i) => { x.path = t.tracks[i].path; });
        copy.events = [];
        S.setAim(copy, a); copy.cool = 0; copy.shots = [];
        S.fire(copy);
        for (let i = 0; i < 200 && copy.shots.length; i++) S.tick(copy);
        const hit = copy.events.find(e => e.k === 'hit');
        const ball = t.tracks[h4.ti].balls[h4.j];
        S.posAt(t.tracks[h4.ti].path, ball.s, P);
        if (hit && Math.hypot(hit.x - h4.x, hit.y - h4.y) < 2 && target === ball.id) agreed++;
    }
    ok(tried >= 10 && agreed === tried, 'the aim trace lands exactly where the real shot does (' + agreed + '/' + tried + ')');
}

section('matches');
{
    const s = S.create(9, 1);
    quiet(s); s.speed = 0;
    const tr = lay(s, [1, 0, 0, 2, 3], 200);
    const h = hitNear(tr, 2, 1);
    const score = s.score;
    const n = S.insert(s, tr, 2, h.x, h.y, 0);
    ok(n === 3 && colorsOf(tr).join('') === '123', 'a third marble of a colour pops all three', colorsOf(tr));
    ok(s.score - score === 30 && pops(s)[0].combo === 1 && pops(s)[0].n === 3, 'for 10 a marble, combo 1');
    ok(tr.balls[1].s - tr.balls[0].s > 3 * D - 1e-9, 'leaving a gap where they were');
    s.events.length = 0;
    const tr2 = lay(s, [1, 0, 2, 3], 200);
    const h2 = hitNear(tr2, 1, 1);
    ok(S.insert(s, tr2, 1, h2.x, h2.y, 0) === 0 && tr2.balls.length === 5 && !pops(s).length, 'two of a colour stay');
    const tr3 = lay(s, [2, 0, 0, 0, 0, 1], 200);
    const h3 = hitNear(tr3, 3, -1);
    ok(S.insert(s, tr3, 3, h3.x, h3.y, 0) === 5 && colorsOf(tr3).join('') === '21', 'a run of five pops in one go');
    // a run only counts while it touches
    const tr4 = lay(s, [0, 0, 1, 2], 200);
    tr4.balls[0].s -= 30;
    ok(S.runAround(tr4.balls, 1).join() === '1,1', 'marbles across a gap are not part of the same run');
}

section('pull-backs and combos');
{
    const s = S.create(10, 8);
    quiet(s); s.speed = 0;
    // the 0s pop; 1 1 | 1 pull together (combo 2); 2 | 2 2 pull together (combo 3); 3 | 4 stays apart
    const tr = lay(s, [3, 2, 1, 1, 0, 0, 1, 2, 2, 4], 200);
    const ids = tr.balls.map(b => b.id);
    const h = hitNear(tr, 5, 1);
    S.insert(s, tr, 5, h.x, h.y, 0);
    ok(pops(s).length === 1 && colorsOf(tr).join('') === '32111224', 'the first pop leaves matching colours either side of the gap', colorsOf(tr));
    const front = tr.balls[4].s;
    S.tick(s);
    ok(tr.balls[4].s < front, 'so the front segment rolls back towards them');
    run(s, 120);
    const p = pops(s);
    ok(p.length === 3 && p[1].combo === 2 && p[2].combo === 3, 'and the chain reaction counts combo 2, then combo 3', p.map(e => [e.n, e.combo]));
    ok(colorsOf(tr).join('') === '34' && tr.balls[0].id === ids[0] && tr.balls[1].id === ids[9], 'leaving the two ends', colorsOf(tr));
    ok(s.stats.bestCombo === 3 && s.lvl.bestCombo === 3, 'the best combo is kept');
    ok(s.score === 30 + (30 * 2 + 50) + (30 * 3 + 100), 'combos multiply: 30, 110, then 190', s.score);
    const gap = tr.balls[1].s - tr.balls[0].s;
    run(s, 60);
    ok(Math.abs(tr.balls[1].s - tr.balls[0].s - gap) < 1e-9 && gap > D, 'a gap with different colours either side stays open');
    // the rear catching up does not pop on its own and ends the combo
    const t = S.create(10, 8);
    quiet(t); t.speed = 2;
    const tr2 = lay(t, [1, 1, 2], 100);
    tr2.balls[2].s += 40; tr2.balls[2].combo = 2;
    run(t, 40);
    ok(tr2.balls[2].s - tr2.balls[1].s <= D + 0.02 && !pops(t).length && tr2.balls[2].combo === 0, 'the rear pushes into a different colour: the segments join quietly');
    // the streak: shots that pop in a row
    const k = S.create(12, 1);
    quiet(k); k.speed = 0;
    for (let i = 0; i < 4; i++) {
        const trk = lay(k, [1, 0, 0, 2], 300);
        const hh = hitNear(trk, 2, 1);
        S.insert(k, trk, 2, hh.x, hh.y, 0);
    }
    ok(k.streak === 4 && k.stats.bestStreak === 4 && k.events.some(e => e.k === 'streak' && e.n === 3), 'pops on consecutive shots build a streak');
}

section('power marbles');
{
    const s = S.create(13, 1);
    quiet(s); s.speed = 0;
    const tr = lay(s, [1, 2, 3, 0, 0, 3, 2, 1, 2, 3], 300);
    tr.balls[4].pw = 'spark';
    const h = hitNear(tr, 4, 1);
    S.insert(s, tr, 4, h.x, h.y, 0);
    const sparkPops = pops(s).filter(e => e.spark).length;
    ok(sparkPops >= 4 && s.events.some(e => e.k === 'power' && e.pw === 'spark'), 'a spark marble pops its neighbours as well (' + sparkPops + ')');
    let within = true;
    for (const ball of tr.balls) { S.posAt(tr.path, ball.s, P); const e = s.events.find(x => x.k === 'power'); if (Math.hypot(P.x - e.x, P.y - e.y) < S.SPARK_RADIUS - 1) within = false; }
    ok(within, 'and nothing inside its radius survives');
    for (const pw of ['rewind', 'brake', 'sight']) {
        const t = S.create(14, 1);
        quiet(t);
        const trp = lay(t, [1, 0, 0, 2, 3], 600);
        trp.balls[1].pw = pw;
        const hp = hitNear(trp, 2, 1);
        S.insert(t, trp, 2, hp.x, hp.y, 0);
        ok(t.fx[pw] === S.FX_TICKS[pw], pw + ' starts when its marble pops');
        const tail = trp.balls[0].s;
        S.tick(t);
        if (pw === 'rewind') ok(trp.balls[0].s < tail, 'rewind rolls the chain backwards');
        if (pw === 'brake') ok(Math.abs(trp.balls[0].s - tail - t.speed * 0.35) < 1e-9, 'brake slows it to a crawl');
        if (pw === 'sight') { S.setAim(t, 0); t.cool = 0; S.fire(t); const x0 = t.shots[0].x; S.tick(t); ok(t.shots[0].x - x0 > S.SHOT_SPEED + 3, 'sharp sight fires faster'); }
        run(t, S.FX_TICKS[pw] + 2);
        ok(t.fx[pw] === 0, pw + ' wears off');
    }
    let powered = 0, total = 0;
    for (let seed = 1; seed <= 20; seed++) {
        const t = S.create(seed, 3);
        run(t, 3000);
        for (const ball of t.tracks[0].balls) { total++; if (ball.pw) powered++; }
    }
    ok(powered > 0 && powered / total < 0.1, 'power marbles turn up now and then (' + powered + ' of ' + total + ')');
}

section('the hopper, clearing and losing');
{
    const s = S.create(15, 1);
    run(s, 300);
    s.popped = s.quota - 1;
    const tr = s.tracks[0];
    tr.balls = []; s.speed = 0;
    lay(s, [2, 0, 0, 1], 200);
    const spawned = tr.spawned;
    const h = hitNear(tr, 2, 1);
    S.insert(s, tr, 2, h.x, h.y, 0);
    ok(!s.hopper && s.events.some(e => e.k === 'hopper'), 'filling the meter shuts the hopper');
    run(s, 200);
    ok(tr.spawned === spawned, 'and no more marbles come out');
    ok(s.phase === 'play', 'but the level is not over while marbles are on the table');
    tr.balls = []; lay(s, [1, 1], 200);
    const hh = hitNear(tr, 1, 1), score = s.score;
    S.insert(s, tr, 1, hh.x, hh.y, 1);
    S.tick(s);
    ok(s.phase === 'clear' && s.events.some(e => e.k === 'clear'), 'clearing the table after the hopper shuts wins the level');
    ok(s.score - score === 30 + 500 + 100 * s.level, 'with a clearing bonus', s.score - score);
    ok(S.nextLevel(s) && s.level === 2 && s.phase === 'play' && s.hopper && s.popped === 0 && s.lives === 3, 'next level: level 2, hopper open, lives kept');
    // a marble reaching the drain
    const l = S.create(16, 1);
    run(l, 200);
    const trl = l.tracks[0];
    // shut the hopper so the shifted chain is still the one being pushed
    l.hopper = false;
    for (const b of trl.balls) b.s += trl.path.len - trl.balls[trl.balls.length - 1].s - 0.1;
    S.tick(l);
    ok(l.sinking && l.events.some(e => e.k === 'sink'), 'a marble at the end of the track sends the chain down the drain');
    ok(!S.fire(l), 'no shooting while it drains');
    run(l, 2000);
    ok(l.phase === 'lost' && l.lives === 2 && l.tracks[0].balls.length === 0, 'once it has drained, a life is gone', [l.phase, l.lives]);
    const scoreAt = l.startScore;
    l.score += 999;
    S.restartLevel(l);
    ok(l.phase === 'play' && l.level === 1 && l.score === scoreAt && l.lives === 2, 'try again restarts the level with the score it started with');
    l.lives = 1;
    run(l, 200);
    l.hopper = false;
    for (const b of l.tracks[0].balls) b.s += l.tracks[0].path.len;
    run(l, 2000);
    ok(l.phase === 'over' && l.lives === 0, 'the last life gone is game over');
    const w = S.create(17, S.LEVELS.length);
    w.phase = 'clear';
    ok(!S.nextLevel(w) && w.phase === 'won', 'clearing the last level wins the game');
    // two tracks: a drain on either one counts
    const two = S.create(18, 7);
    run(two, 100);
    const t2 = two.tracks[1];
    two.hopper = false;
    for (const b of t2.balls) b.s += t2.path.len;
    S.tick(two);
    ok(two.sinking, 'on a two-track level the second track can drain you too');
}

section('determinism');
{
    const play = (seed, level, ticks) => {
        const s = S.create(seed, level), log = [];
        for (let i = 0; i < ticks && s.phase === 'play'; i++) {
            if (i % 23 === 0) { S.setAim(s, (i * 0.37) % 6.28); if (S.fire(s)) log.push(i); }
            if (i % 97 === 0) S.swap(s);
            S.tick(s); s.events.length = 0;
        }
        return { d: S.digest(s), score: s.score, log: log.length, s };
    };
    const a = play(4242, 3, 3000), b = play(4242, 3, 3000), c = play(4243, 3, 3000);
    ok(a.d === b.d && a.score === b.score, 'same seed and same inputs: the same table, tick for tick', [a.d, b.d]);
    ok(a.d !== c.d, 'another seed: another table');
    const seq = (seed, shoot) => {
        const s = S.create(seed, 2);
        for (let i = 0; i < 1500; i++) { if (shoot && i % 30 === 0) { S.setAim(s, i); S.fire(s); } S.tick(s); }
        return s.tracks[0].spawned;
    };
    const colours = (seed) => { const s = S.create(seed, 2), tr = s.tracks[0], out = []; s.speed = 0; for (let i = 0; i < 60; i++) { tr.balls.length = 0; S.moveTrack(s, tr); out.push(tr.balls[0].c); } return out.join(''); };
    ok(colours(77) === colours(77) && colours(77) !== colours(78), 'the hopper colour sequence is fixed by the seed');
    ok(seq(77, false) > 0 && seq(77, true) > 0, 'and is laid whatever the player shoots');
    const x = S.create(31, 9), y = S.create(31, 9);
    S.botLevel(x, 60 * 60); S.botLevel(y, 60 * 60);
    ok(S.digest(x) === S.digest(y) && x.phase === y.phase && x.score === y.score, 'two bot runs from one seed end identically');
}

section('seeded bot runs');
{
    let level1 = 0;
    for (let seed = 1; seed <= 20; seed++) { const s = S.create(seed * 101, 1); if (S.botLevel(s) === 'clear') level1++; }
    ok(level1 === 20, 'the bot clears level 1 on all 20 seeds', level1);
    const ends = {}, bad = [];
    let clears = 0, combos = 0;
    for (let lv = 1; lv <= S.LEVELS.length; lv++) {
        for (let seed = 1; seed <= 4; seed++) {
            const s = S.create(seed * 7 + lv, lv);
            const phase = S.botLevel(s, 60 * 60 * 12);
            ends[phase] = (ends[phase] || 0) + 1;
            if (phase === 'clear') clears++;
            combos = Math.max(combos, s.stats.bestCombo);
            if (!['clear', 'lost'].includes(phase)) bad.push([lv, seed, phase]);
            const left = s.tracks.reduce((n, t) => n + t.balls.length, 0);
            if (phase === 'clear' && (left || s.hopper || s.popped < s.quota)) bad.push([lv, seed, 'clear with marbles left']);
            if (s.score < 0 || !Number.isSafeInteger(s.score)) bad.push([lv, seed, 'score', s.score]);
        }
    }
    ok(!bad.length, 'every level ends in a clear or a lost life within twelve minutes', bad);
    ok(clears >= S.LEVELS.length * 3, 'and a good player clears most of them (' + clears + ' of ' + S.LEVELS.length * 4 + ')', ends);
    ok(combos >= 2, 'with combos along the way', combos);
}

console.log(failures ? failures + ' of ' + checks + ' chainz checks FAILED' : checks + ' chainz checks passed');
process.exit(failures ? 1 : 0);

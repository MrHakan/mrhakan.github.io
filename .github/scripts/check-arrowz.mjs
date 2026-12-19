// check-arrowz.mjs - arrowz 98 without a browser: the flight is deterministic
// (the same numbers twice, across a JSON round trip, and pinned to a golden
// hash so host and guest on different engines agree), the hit zones are where
// the archer is drawn, the wind pushes the way it says, the bots hit about as
// often as their level promises, the match refuses what it should, and
// thousands of seeded bot matches all end.
import fs from 'node:fs';
import path from 'node:path';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}

const read = f => { const p = path.join(ROOT, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const sim = read('games/arrowz/arrowz-sim.js'), game = read('games/arrowz/arrowz.js');
ok(sim !== null, 'games/arrowz/arrowz-sim.js exists');
ok(game !== null, 'games/arrowz/arrowz.js exists');

const registered = [];
const scope = createTestScope({ window: {} });
scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
let loaded = true;
try {
    loadGameScript(sim || '', scope, 'arrowz-sim.js');
    loadGameScript(game || '', scope, 'arrowz.js');
} catch (e) { loaded = false; console.log('        ' + e.message); }
ok(loaded, 'both scripts parse and run');
ok(typeof scope.window.startArrowz === 'function', 'window.startArrowz exists');
const g = registered.find(r => r.id === 'arrowz');
ok(g && g.name === 'arrowz 98' && typeof g.start === 'function' && typeof g.startSolo === 'function', 'and the game registers with the lobby as arrowz 98');

const netplay = read('games/netplay.js');
ok(netplay.includes("id: 'arrowz'") && netplay.includes("'games/arrowz/arrowz-sim.js', 'games/arrowz/arrowz.js'"), 'NP.CATALOG lists it with its scripts');
ok(fs.existsSync(path.join(ROOT, 'join/arrowz/index.html')) && fs.existsSync(path.join(ROOT, 'join/arrowz/preview.jpg')), 'join/arrowz/ has a page and a preview');
const jp = read('join/arrowz/preview.jpg' ) !== null ? fs.readFileSync(path.join(ROOT, 'join/arrowz/preview.jpg')) : Buffer.alloc(0);
ok(jp[0] === 0xFF && jp[1] === 0xD8 && jp.length > 20000, 'the preview is a real jpeg');

const S = scope.window.ARROWZ_SIM;
if (!S) { console.log('no ARROWZ_SIM; stopping'); process.exit(1); }
const { FX } = S;

// ---------------------------------------------------------------
// the rules never touch Math.random or the page
// ---------------------------------------------------------------
ok(!/Math\.random|document\.|localStorage|performance\.now|Date\.now/.test(sim), 'the sim has no Math.random, clock or page in it');

// ---------------------------------------------------------------
// the trig is ours and close to the real thing
// ---------------------------------------------------------------
let worst = 0;
for (let a = -300; a <= 900; a++) worst = Math.max(worst, Math.abs(S.sinDeg(a) - Math.sin(a / 10 * Math.PI / 180)), Math.abs(S.cosDeg(a) - Math.cos(a / 10 * Math.PI / 180)));
ok(worst < 1e-9, 'sinDeg/cosDeg agree with Math.sin/cos to 1e-9 over the whole angle range (' + worst.toExponential(1) + ')');
ok(S.sinDeg(0) === 0 && S.cosDeg(0) === 1 && Math.abs(S.sinDeg(900) - 1) < 1e-10, 'sin 0 is 0, cos 0 is 1, sin 90 is 1');

// ---------------------------------------------------------------
// ballistic determinism
// ---------------------------------------------------------------
function fnv(h, n) { h ^= n & 0xffff; h = Math.imul(h, 16777619) >>> 0; h ^= (n >>> 16) & 0xffff; return Math.imul(h, 16777619) >>> 0; }
function flightHash(seeds) {
    let h = 2166136261;
    for (const seed of seeds) {
        const M = S.newMatch({ seed });
        for (let k = 0; k < 6; k++) {
            const a = -200 + ((seed * 7 + k * 211) % 1100), p = 100 + ((seed * 13 + k * 97) % 900), w = (seed + k) % 17 - 8;
            const fl = S.flight(M, k & 1, a, p, w), r = fl.run();
            for (const n of [r.x, r.y, r.vx, r.vy, r.steps, ['head', 'body', 'legs', 'ground', 'off'].indexOf(r.kind)]) h = fnv(h, n | 0);
        }
        const t = S.terrainOf(M.ts);
        for (let i = 0; i < S.NCOL; i += 17) h = fnv(h, t.h[i]);
        h = fnv(h, t.feet[0][0]); h = fnv(h, t.feet[1][0]);
    }
    return h >>> 0;
}
const seeds = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const h1 = flightHash(seeds), h2 = flightHash(seeds);
ok(h1 === h2, 'the same flights twice give the same numbers');
// Pinned: if this changes, a host and a guest on an older copy would disagree.
// Change it only together with a version bump of the rules.
const GOLDEN = 2239673567;
if (process.env.ARROWZ_PRINT_HASH) console.log('flight hash', h1);
ok(h1 === GOLDEN, 'the flights match the pinned golden hash (' + h1 + ')');
ok(S.launch(0, 450, 1000).vx === -S.launch(1, 450, 1000).vx && S.launch(0, 450, 1000).vy === S.launch(1, 450, 1000).vy, 'the two sides launch mirror images');

// all integers, everywhere
{
    const M = S.newMatch({ seed: 99 });
    const fl = S.flight(M, 0, 400, 700, 5);
    let allInt = true;
    while (!fl.kind) { fl.step(); if (![fl.x, fl.y, fl.vx, fl.vy].every(Number.isInteger)) allInt = false; }
    ok(allInt, 'positions and velocities stay whole numbers every step');
    const st = S.terrainOf(M.ts);
    ok(Array.from(st.h).every(Number.isInteger) && st.feet.flat().every(Number.isInteger), 'and so do the hills and the feet');
}

// step-by-step (the picture) and run() (the rules) agree
{
    let same = true;
    for (let i = 0; i < 200; i++) {
        const M = S.newMatch({ seed: 500 + i });
        const a = (i * 37) % 900, p = 200 + (i * 53) % 800, w = i % 17 - 8;
        const r = S.flight(M, i & 1, a, p, w).run();
        const fl = S.flight(M, i & 1, a, p, w);
        let guard = 0;
        while (!fl.kind && guard++ < 5000) fl.step();
        const q = fl.result();
        if (JSON.stringify(q) !== JSON.stringify(r)) { same = false; break; }
    }
    ok(same, 'a flight stepped frame by frame ends exactly where run() does');
}

// a match through JSON (the wire, the save) carries on identically
{
    const play = (M, n, jsonEvery) => {
        const o = { r: 77 }, rand = () => S.nextRand(o, 'r');
        for (let i = 0; i < n && M.phase !== 'over'; i++) {
            if (jsonEvery && i % jsonEvery === 0) M = JSON.parse(JSON.stringify(M));
            if (M.phase === 'round') { S.advance(M); continue; }
            const b = S.botAim(M, M.turn, 'normal', rand);
            S.shoot(M, M.turn, b.a, b.p);
        }
        return M;
    };
    const a = play(S.newMatch({ seed: 4242, best: 5 }), 400, 0), b = play(S.newMatch({ seed: 4242, best: 5 }), 400, 3);
    ok(JSON.stringify(a) === JSON.stringify(b), 'a match sent through JSON every few shots plays out exactly the same');
    ok(S.validSnapshot(a) && S.validSnapshot(JSON.parse(JSON.stringify(b))), 'and every finished match is a valid snapshot');
}

// ---------------------------------------------------------------
// hit-zone geometry
// ---------------------------------------------------------------
{
    const B = S.BODY, f = [1000 * FX, 300 * FX], at = (dx, dy) => S.zoneAt(f, f[0] + Math.round(dx * FX), f[1] + Math.round(dy * FX));
    ok(at(0, B.headY) === 'head' && at(B.headR - 0.5, B.headY) === 'head' && at(0, B.headY + B.headR - 0.5) === 'head', 'the head is a circle round the drawn head');
    ok(at(B.headR + 0.5, B.headY) === null && at(0, B.headY + B.headR + 0.5) === null, 'and just past its edge is air');
    ok(at(0, 35) === 'body' && at(B.bodyW, B.bodyLo) === 'body' && at(-B.bodyW, B.bodyHi) === 'body', 'the body is the torso box');
    ok(at(B.bodyW + 1, 35) === null, 'beside the torso is air');
    ok(at(0, 1) === 'legs' && at(B.legW - 0.5, 10) === 'legs' && at(-B.legW + 0.5, 20) === 'legs', 'the legs are the box under the hips');
    ok(at(0, -1) === null && at(25, 30) === null, 'under the feet and far to the side is nothing');
    // a flat shot at each zone, from the other hill with no wind, hits that zone
    const M = S.newMatch({ seed: 7 });
    const t = S.terrainOf(M.ts);
    const zoneHits = {};
    for (const [zone, ty] of [['head', B.headY], ['body', 36], ['legs', 12]]) {
        const fake = { ts: M.ts, wind: 0 };
        // aim with the solver on a target height: find a power that passes there
        let found = null;
        for (let a = 200; a <= 800 && !found; a += 20) {
            let lo = S.POWER_MIN, hi = S.POWER_MAX;
            const tx = t.feet[1][0], y = t.feet[1][1] + ty * FX;
            if (S.heightAt(t, 0, a, hi, 0, tx) < y) continue;
            while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S.heightAt(t, 0, a, mid, 0, tx) < y) lo = mid; else hi = mid; }
            for (const p of [hi, lo]) { const r = S.flight(fake, 0, a, p, 0).run(); if (r.kind === zone) { found = { a, p }; break; } }
        }
        zoneHits[zone] = !!found;
    }
    ok(zoneHits.head && zoneHits.body && zoneHits.legs, 'an arrow aimed at each height from the other hill lands in that zone', zoneHits);
    // the shooter never hits themself
    let self = 0;
    for (let a = -300; a <= 900; a += 15) {
        const r = S.flight(M, 0, a, 300, 0).run();
        const f0 = t.feet[0];
        if (r.kind !== 'ground' && r.kind !== 'off' && Math.abs(r.x - f0[0]) < 30 * FX) self++;
    }
    ok(self === 0, 'no arrow, at any angle, counts as hitting its own archer');
}

// ---------------------------------------------------------------
// wind
// ---------------------------------------------------------------
{
    const M = S.newMatch({ seed: 31 });
    const fake = { ts: M.ts, wind: 0 };
    const land = w => { const fl = S.flight(fake, 0, 600, 500, w); fl.run(); return fl; };
    const still = land(0), tail = land(6), head = land(-6);
    ok(still.kind && tail.x > still.x && head.x < still.x, 'a tail wind carries the arrow further, a head wind shorter (' + [head.x, still.x, tail.x].map(v => Math.round(v / FX)).join(' < ') + ')');
    const left = (() => { const fl = S.flight(fake, 1, 600, 500, 6); fl.run(); return fl; })(), leftStill = (() => { const fl = S.flight(fake, 1, 600, 500, 0); fl.run(); return fl; })();
    ok(left.x > leftStill.x, 'the same wind blows the right archer\'s arrow the same way (shorter for them)');
    // the wind in a match: stays in range, drifts at most 2 a shot, seeded
    let inRange = true, smallSteps = true;
    for (let s = 1; s <= 200; s++) {
        const m = S.newMatch({ seed: s }), o = { r: s }, rand = () => S.nextRand(o, 'r');
        let w = m.wind, round = m.round;
        if (Math.abs(m.wind) > 6) inRange = false;
        for (let i = 0; i < 40 && m.phase !== 'over'; i++) {
            if (m.phase === 'round') { S.advance(m); w = m.wind; round = m.round; continue; }
            const b = S.botAim(m, m.turn, 'easy', rand);
            S.shoot(m, m.turn, b.a, b.p);
            if (Math.abs(m.wind) > S.WIND_MAX) inRange = false;
            if (m.round === round && m.phase === 'aim' && Math.abs(m.wind - w) > 2) smallSteps = false;
            w = m.wind;
        }
    }
    ok(inRange, 'the wind stays within -8..8 (and opens a round within -6..6)');
    ok(smallSteps, 'and moves at most 2 between shots');
    ok(JSON.stringify(S.newMatch({ seed: 123 })) === JSON.stringify(S.newMatch({ seed: 123 })) && S.newMatch({ seed: 123 }).ts !== S.newMatch({ seed: 124 }).ts, 'the same seed gives the same hills and wind, another seed other hills');
}

// ---------------------------------------------------------------
// the match refuses what it should
// ---------------------------------------------------------------
{
    const M = S.newMatch({ seed: 5 });
    const other = 1 - M.turn, v0 = M.v;
    ok(S.shoot(M, other, 450, 500).error === 'not your turn', 'a shot out of turn is refused');
    ok(S.shoot(M, M.turn, 901, 500).error === 'bad shot' && S.shoot(M, M.turn, 450, 1001).error === 'bad shot' && S.shoot(M, M.turn, 450.5, 500).error === 'bad shot' && S.shoot(M, M.turn, -301, 500).error === 'bad shot' && S.shoot(M, M.turn, 450, 59).error === 'bad shot', 'an angle or power out of range, or not whole, is refused');
    ok(M.v === v0 && M.shots === 0, 'and refused shots change nothing');
    const turn = M.turn;
    const r = S.shoot(M, turn, 900, 60);
    ok(!r.error && M.turn === 1 - turn && M.shots === 1, 'a legal shot passes the turn');
    ok(!S.advance(M), 'advance does nothing mid-round');
    // a round that never ends on hp ends after ROUND_SHOTS
    const N = S.newMatch({ seed: 6, best: 1 });
    let n = 0;
    while (N.phase === 'aim' && n++ < 500) S.shoot(N, N.turn, 900, 60);
    ok(N.phase === 'over' && n === S.ROUND_SHOTS && N.winner === 1 - N.first, 'nobody hitting anything: the round goes on hp after ' + S.ROUND_SHOTS + ' arrows, to the one who shot second');
    ok(S.validSnapshot(N) && !S.validSnapshot(Object.assign({}, N, { hp: [101, 0] })) && !S.validSnapshot(Object.assign({}, N, { wind: 9 })) && !S.validSnapshot(Object.assign({}, N, { best: 4 })) && !S.validSnapshot(null), 'validSnapshot takes a real match and refuses broken ones');
    ok(S.shoot(N, N.turn, 450, 500).error === 'not aiming', 'no shots after the match');
}

// ---------------------------------------------------------------
// bot accuracy bands per level
// ---------------------------------------------------------------
{
    const BANDS = { easy: [0.10, 0.35], normal: [0.30, 0.60], hard: [0.60, 0.92] };
    const res = {};
    for (const lv of S.LEVELS) {
        let shots = 0, hits = 0, heads = 0;
        const o = { r: 2024 }, rand = () => S.nextRand(o, 'r');
        for (let i = 0; i < 600; i++) {
            const M = S.newMatch({ seed: 9000 + i });
            M.wind = Math.floor(rand() * 17) - 8;
            M.turn = i & 1;
            const b = S.botAim(M, M.turn, lv, rand);
            const r = S.shoot(M, M.turn, b.a, b.p);
            shots++; if (r.result.dmg) hits++; if (r.result.kind === 'head') heads++;
        }
        res[lv] = { hit: hits / shots, head: heads / shots };
        ok(res[lv].hit >= BANDS[lv][0] && res[lv].hit <= BANDS[lv][1], `the ${lv} bot hits ${(100 * res[lv].hit).toFixed(1)}% of first shots, inside ${BANDS[lv].map(x => x * 100).join('-')}%`);
    }
    ok(res.easy.hit < res.normal.hit && res.normal.hit < res.hard.hit, 'and each level hits more than the one below');
    ok(res.hard.head > res.easy.head, 'the hard bot goes for the head more');
    let unsolved = 0;
    for (let i = 0; i < 400; i++) { const M = S.newMatch({ seed: 30000 + i }); M.wind = (i % 17) - 8; if (!S.solve(M, i & 1, false)) unsolved++; }
    ok(unsolved <= 4, 'the solver finds a hitting shot on almost every field, in any wind (' + unsolved + ' of 400 without)');
}

// ---------------------------------------------------------------
// thousands of bot matches end
// ---------------------------------------------------------------
{
    const L = S.LEVELS;
    let ended = 0, total = 0, maxShots = 0, winsBy = { easy: 0, normal: 0, hard: 0 }, games = { easy: 0, normal: 0, hard: 0 };
    let consistent = true;
    const t0 = Date.now();
    for (let i = 0; i < 2400; i++) {
        const lv = [L[i % 3], L[Math.floor(i / 3) % 3]], best = S.BESTS[i % 3];
        const M = S.playBots(i + 1, lv, best);
        total++;
        if (M.phase === 'over' && M.winner >= 0 && M.wins[M.winner] === M.need && M.wins[1 - M.winner] < M.need) ended++;
        maxShots = Math.max(maxShots, M.shots);
        if (M.hp.some(h => h < 0) || M.tally[0].shots + M.tally[1].shots !== M.shots) consistent = false;
        if (lv[0] !== lv[1]) { games[lv[0]]++; games[lv[1]]++; winsBy[lv[M.winner]]++; }
    }
    const ms = Date.now() - t0;
    ok(ended === total, `all ${total} bot matches end with one winner (${ended})`);
    ok(maxShots < S.ROUND_SHOTS * 5, 'the longest took ' + maxShots + ' arrows');
    ok(consistent, 'hp never goes below zero and the tallies add up');
    const rate = k => winsBy[k] / games[k];
    ok(rate('hard') > rate('normal') && rate('normal') > rate('easy'), 'in mixed matches hard beats normal beats easy (' + ['easy', 'normal', 'hard'].map(k => k + ' ' + (100 * rate(k)).toFixed(0) + '%').join(', ') + ')');
    ok(ms < 30000, '2400 matches in ' + ms + ' ms');
    ok(JSON.stringify(S.playBots(77, ['hard', 'easy'], 5)) === JSON.stringify(S.playBots(77, ['hard', 'easy'], 5)), 'and a bot match from a seed is the same every time');
}

console.log(failures ? failures + ' of ' + checks + ' arrowz checks FAILED' : checks + ' arrowz checks passed');
process.exit(failures ? 1 : 0);

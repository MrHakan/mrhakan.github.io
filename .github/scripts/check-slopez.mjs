// check-slopez.mjs - slopez 98 without a browser: the page the desktop
// frames, and the rules pulled out of it (the <script id="slopez-sim"> block,
// which touches no DOM) and run in Node. The slope is a pure function of the
// seed, collisions do what the sprites suggest, the avalanche lets go at
// 1500 m, keeps pace with the skier and can only be outrun for a while on a
// boosted clean line, and the style points add up. Then a hundred seeded runs
// by a little bot.
import fs from 'node:fs';
import path from 'node:path';
import { createTestScope, loadGameScript } from './game-test-context.mjs';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}

// ---------- the page ----------
const page = path.join(ROOT, 'games/slopez/index.html');
ok(fs.existsSync(page), 'games/slopez/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'slopez 98', 'titled slopez 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(/html\{overflow-x:clip\}/.test(html), 'nothing sticks out sideways on a phone');
ok(/touch-action:none/.test(html) && /pointerdown/.test(html) && !/touchstart|mousedown/.test(html), 'the slope takes pointer events and no touch/mouse ones');
ok(/addEventListener\('message'/.test(html) && /e\.origin === location\.origin/.test(html) && /game-pause/.test(html), 'it pauses on the desktop\'s game-pause message, same origin only');
ok(/visibilitychange/.test(html) && /addEventListener\('blur'/.test(html), 'and when the tab hides or loses focus');
ok(/unlockAchievement\(id\)/.test(html) && /achieve\('slopez_buried'\)/.test(html), 'a burial reports slopez_buried to the desktop');
ok(/'sound-enabled'\) !== 'false'/.test(html), 'and it listens to the desktop sound switch');
ok(/'mrhakan98-slopez-'/.test(html) && /loadJson\('stats'/.test(html) && /loadJson\('prefs'/.test(html), 'records live under the mrhakan98-slopez-* keys the backup knows');
ok(/if \(TEST\) Object\.assign\(hook/.test(html), 'the cheats in the test hook only exist under ?test=1');
ok(!/<script[^>]+src=/.test(html) && !/<link[^>]+stylesheet/.test(html), 'one file: no extra scripts or stylesheets to precache');
ok(!/\bhttps?:\/\/(?!www\.w3\.org|mrhakan\.github\.io)/.test(html), 'and nothing from anywhere else');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("slopez: { key: 'slopez', title: 'slopez 98'") && classics.includes("src: 'games/slopez/'"), 'games/classics.js frames it');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
ok(sw.includes("'/games/slopez/'") && sw.includes("'/games/slopez/?embed=1'"), 'sw.js precaches the page both ways');

// ---------- the rules ----------
const simSrc = (html.match(/<script id="slopez-sim">([\s\S]*?)<\/script>/) || [])[1] || '';
ok(simSrc.length > 1000, 'the page carries its rules in <script id="slopez-sim">');
ok(!/Math\.random|Date\.now|performance\.now|document\.|window\./.test(simSrc.replace(/\/\/.*$/gm, '')), 'the rules use no Math.random, clock or DOM');
const scope = createTestScope();
loadGameScript(simSrc, scope, 'slopez-sim');
const S = scope.SlopezSim;
ok(S && typeof S.create === 'function' && typeof S.tick === 'function', 'and they load in Node as SlopezSim');
if (!S) { console.log(checks + ' checks, ' + (failures + 1) + ' FAILED'); process.exit(1); }

const run = (s, n, each) => { for (let i = 0; i < n && s.phase === 'play'; i++) { if (each) each(s, i); S.tick(s); } return s; };
const sig = objs => objs.map(o => o.type + '@' + o.x + ',' + o.y).join(' ');
// put an object into the chunk it belongs to, so it stays when the skier moves on
let placed = 0;
const place = (s, o) => { const k = Math.floor(o.x / S.CHUNK) + ',' + Math.floor(o.y / S.CHUNK); (s.chunks.get(k) || s.loaded[0]).push(o); return o; };
const collected = s => { const ev = []; return () => { for (const e of s.events) ev.push(e); return ev; }; };

// world generation
{
    let same = true, differs = 0, objs = 0;
    for (let cy = -1; cy < 40; cy++) for (let cx = -6; cx <= 6; cx++) {
        const a = S.chunk(1234, cx, cy), b = S.chunk(1234, cx, cy), c = S.chunk(4321, cx, cy);
        if (sig(a) !== sig(b)) same = false;
        if (sig(a) !== sig(c)) differs++;
        objs += a.length;
    }
    ok(same, 'a chunk is the same every time for the same seed');
    ok(differs > 300, 'and a different seed is a different mountain', differs);
    ok(objs > 2500, 'there is plenty on the slope', objs);

    // order does not matter: down the middle or sweeping across, same chunks
    const a = S.create(77), b = S.create(77);
    run(a, 600, s => S.aim(s, 0));
    run(b, 600, (s, i) => S.aim(s, i % 200 < 100 ? -2 : 2));
    let match = 0, compared = 0;
    for (const [k, c] of a.chunks) if (b.chunks.has(k)) {
        compared++;
        const fresh = (src, key) => { const [cx, cy] = key.split(',').map(Number); return sig(S.chunk(77, cx, cy).filter(o => o.type !== 'sled' && o.type !== 'skier')); };
        if (sig(c.filter(o => o.type !== 'sled' && o.type !== 'skier')) === fresh(null, k) && sig(b.chunks.get(k).filter(o => o.type !== 'sled' && o.type !== 'skier')) === fresh(null, k)) match++;
    }
    ok(compared > 5 && match === compared, 'whichever way you ski, the still things stand where the seed put them', { compared, match });

    const types = new Set();
    for (let cy = -1; cy < 60; cy++) for (let cx = -5; cx <= 5; cx++) for (const o of S.chunk(9, cx, cy)) types.add(o.type);
    for (const t of ['tree', 'bigtree', 'deadtree', 'stump', 'rock', 'snowman', 'mogul', 'ramp', 'sled', 'skier', 'flag', 'banner', 'sign']) ok(types.has(t), 'the mountain has ' + t + 's');

    // the start is clear, the slalom lane only has gates, the freestyle area is ramps and moguls
    let startClear = true, laneClear = true, freeOk = 0, freeAll = 0, gates = 0;
    for (let cy = -2; cy < 30; cy++) for (let cx = -6; cx <= 6; cx++) for (const o of S.chunk(31, cx, cy)) {
        const z = S.zoneAt(o.x, o.y);
        if (z === 'start' && o.type !== 'sign') startClear = false;
        if (z === 'slalom' && o.type !== 'flag' && o.type !== 'banner') laneClear = false;
        if (z === 'free' && o.type !== 'flag' && o.type !== 'banner') { freeAll++; if (o.type === 'ramp' || o.type === 'mogul') freeOk++; }
        if (o.type === 'flag' && o.gate !== undefined) gates++;
    }
    ok(startClear, 'nothing to hit at the top');
    ok(laneClear, 'the slalom lane has nothing in it but the course');
    ok(gates === S.SLALOM.gates * 2, 'the slalom has ' + S.SLALOM.gates + ' gates of two flags', gates);
    ok(freeAll > 40 && freeOk / freeAll > 0.85, 'the freestyle area is mostly ramps and moguls', { freeOk, freeAll });

    // deeper is busier
    let shallow = 0, deep = 0;
    for (let cx = -20; cx <= 20; cx++) { for (let cy = 20; cy < 30; cy++) shallow += S.chunk(5, cx, cy).length; for (let cy = 400; cy < 410; cy++) deep += S.chunk(5, cx, cy).length; }
    ok(deep > shallow * 1.2, 'the slope gets busier further down', { shallow, deep });

    // two full runs from the same seed with the same inputs are identical
    const inputs = (s, i) => { if (i % 97 === 0) S.turn(s, (i / 97) % 3 === 0 ? -1 : 1); if (i % 151 === 0) S.straight(s); if (i === 300) S.setFast(s, true); if (i % 40 === 5) S.trick(s, 1 + (i % 4)); };
    const r1 = run(S.create(2024), 4000, inputs), r2 = run(S.create(2024), 4000, inputs);
    const pick = s => [s.x, s.y, s.v, s.d, s.mode, s.style, s.crashes, s.jumps, s.tricks, s.tick, s.av && [s.av.y, s.av.v]];
    ok(JSON.stringify(pick(r1)) === JSON.stringify(pick(r2)), 'the same seed and inputs make the same run', [pick(r1), pick(r2)]);
}

// steering
{
    const s = S.create(1, { empty: true });
    ok(s.d === 0 && s.v === 0, 'a run starts pointing straight down, standing');
    S.turn(s, 1); S.turn(s, 1); S.turn(s, 1); S.turn(s, 1); S.turn(s, 1);
    ok(s.d === 4, 'right turns one notch at a time and stops at sideways', s.d);
    S.straight(s);
    ok(s.d === 0, 'down is straight downhill');
    const headings = new Set();
    for (let i = 0; i < 4; i++) { S.turn(s, -1); headings.add(s.d); }
    S.straight(s); for (let i = 0; i < 4; i++) { S.turn(s, 1); headings.add(s.d); }
    headings.add(0);
    ok(headings.size === 9, 'nine headings: four a side and straight down', [...headings]);
    S.straight(s);
    const line = s.x;
    run(s, 300);
    ok(Math.abs(s.v - S.VMAX) < 1e-9 && s.x === line, 'straight down reaches top speed and stays on its line', s.v);
    S.setFast(s, true); run(s, 300);
    ok(Math.abs(s.v - S.VFAST) < 1e-9, 'fast mode has a higher top speed', s.v);
    S.setFast(s, false); run(s, 300);
    ok(Math.abs(s.v - S.VMAX) < 1e-9, 'and dropping it slows back down');
    S.aim(s, 2); run(s, 300);
    ok(Math.abs(s.v - S.topSpeed(2, false)) < 1e-9 && S.topSpeed(2, false) < S.VMAX, 'across the slope is slower', s.v);
    const x0 = s.x; run(s, 60);
    ok(s.x > x0 + 50, 'and heads right');
    S.brake(s); run(s, 120);
    ok(s.v === 0 && s.d === 4, 'up turns sideways and stops on the uphill side', { v: s.v, d: s.d });
    const sx = s.x; S.turn(s, 1);
    ok(s.x === sx + 4, 'right again while stopped sideways steps across');
    ok(S.headingFrom(0, 10) === 0 && S.headingFrom(10, 0) === 4 && S.headingFrom(-10, 0) === -4 && S.headingFrom(10, 10) === 2 && S.headingFrom(-10, 10) === -2, 'a pointer below, beside and diagonal maps to straight, sideways and halfway');
    ok(S.headingFrom(10, -10) === 4 && S.headingFrom(-3, -10) === -4, 'pointing uphill is as far as the skis turn');
}

// collision
{
    const put = (s, o) => place(s, Object.assign({ id: 'x' + (++placed), hx: o.x, hy: o.y }, o));
    const at = (type, y, extra) => { const s = S.create(1, { empty: true }); S.aim(s, 0); const o = put(s, Object.assign({ type, x: 0, y }, extra)); return { s, o }; };

    for (const t of ['tree', 'bigtree', 'deadtree', 'stump', 'rock', 'snowman']) {
        const { s } = at(t, 80);
        const ev = collected(s); run(s, 200, () => ev());
        ok(s.crashes === 1 && ev().some(e => e.k === 'crash' && e.what === t), 'skiing into a ' + t + ' is a crash', s.crashes);
    }
    {
        const { s } = at('tree', 80);
        run(s, 70);
        ok(s.mode === 'crash' && s.v === 0, 'a crash stops the skier');
        run(s, S.TYPES.tree.crash);
        ok(s.mode === 'ski', 'who gets up again after a moment');
        const y = s.y; S.aim(s, 0); run(s, 60);
        ok(s.crashes === 1 && s.y > y, 'and can ski on past the same tree without hitting it twice', { crashes: s.crashes });
    }
    {
        const { s } = at('tree', 80, { x: 14 });
        run(s, 200);
        ok(s.crashes === 0, 'a tree 14 units to the side is a near miss');
    }
    {
        const { s, o } = at('sled', 120, { vx: 0, spin: 0 });
        let spun = 0;
        run(s, 200, () => { spun = Math.max(spun, o.spin); });
        ok(s.crashes === 1 && spun > 0, 'a sledder trips you up and spins out');
        const t = at('sled', 120, { vx: 0.7, spin: 0 }), xs = [];
        t.s.y = -400; t.s.prevY = -400; t.s.mode = 'crash'; t.s.timer = 1e9;
        run(t.s, 400, () => xs.push(t.o.x));
        ok(Math.max(...xs) - Math.min(...xs) > 100 && Math.max(...xs) - Math.min(...xs) <= 122, 'and slides back and forth across the hill', [Math.min(...xs), Math.max(...xs)]);
    }
    {
        const { s, o } = at('skier', 120, { vy: 0, phase: 0, down: 0, d: 0, look: 1 });
        let knocked = false;
        run(s, 200, () => { if (!o.down) { o.x = 0; o.y = 120; o.phase = -(s.tick + 1); } else knocked = true; });
        ok(s.crashes === 1 && knocked, 'running into another skier knocks you both down');
    }
    {
        const { s } = at('mogul', 80);
        let slowed = false, prev = 0;
        run(s, 200, s2 => { if (s2.v < prev - 0.1) slowed = true; prev = s2.v; });
        ok(s.crashes === 0 && s.jumps === 0 && slowed, 'a mogul at low speed just slows you down');
        const t = at('mogul', 500); S.setFast(t.s, true); run(t.s, 300);
        ok(t.s.jumps === 1 && t.s.crashes === 0, 'at speed it bumps you into the air');
    }
    {
        const { s } = at('ramp', 200);
        let peak = 0;
        const ev = collected(s);
        run(s, 300, s2 => { peak = Math.max(peak, s2.z); ev(); });
        ok(s.jumps === 1 && peak > 15 && s.mode === 'ski', 'a ramp throws you well up and you land on your skis', peak);
        ok(ev().some(e => e.k === 'land' && e.pts >= 5), 'and a plain landing is worth a little style');
    }
    {
        // a jump clears a stump, not a tree
        const air = (type) => { const { s } = at('ramp', 120); put(s, { type, x: 0, y: 200 }); run(s, 400); return s; };
        ok(air('stump').crashes === 0, 'off a ramp you sail over a stump');
        ok(air('bigtree').crashes === 1, 'but not over a big tree');
    }
}

// tricks and scoring
{
    ok(S.scoreJump(30, [], false, false) === 8, 'a plain jump: 5 plus a point per 10 ticks in the air', S.scoreJump(30, [], false, false));
    ok(S.scoreJump(30, [1], false, false) === 28, 'plus the trick (spread eagle 20)');
    ok(S.scoreJump(30, [1, 1], false, false) === 38, 'a repeat is worth half');
    ok(S.scoreJump(30, [1, 4], false, false) === 8 + 20 + 25 + 15, 'two different tricks add a combo bonus');
    ok(S.scoreJump(30, [2, 3, 4], false, false) === 8 + 60 + 40 + 25 + 30, 'three different, a bigger one');
    ok(S.scoreJump(30, [1], true, false) === 56, 'the freestyle area doubles it');
    ok(S.scoreJump(30, [], false, true) === 2, 'a mogul hop is worth two');
    const jump = (trickAt, key, x) => {
        const s = S.create(3, { empty: true });
        s.x = x || 0;
        place(s, { id: 'r', type: 'ramp', x: s.x, y: 200, hx: s.x, hy: 200 });
        S.aim(s, 0);
        run(s, 600, (s2) => { if (s2.mode === 'air' && s2.air.t === trickAt) S.trick(s2, key); });
        return s;
    };
    const plain = jump(-1, 0), spread = jump(2, 1), flip = jump(30, 2);
    ok(spread.tricks === 1 && spread.style === plain.style + 20 && spread.crashes === 0, 'a spread eagle in the air lands for 20 more', { plain: plain.style, spread: spread.style });
    ok(flip.crashes === 1 && flip.style === 0, 'a backflip started too late lands on your head for nothing', { style: flip.style, crashes: flip.crashes });
    const late = jump(45, 4);
    const fits = jump(2, 2);
    ok(fits.crashes === 0 && fits.style === plain.style + 60, 'a backflip started early on a big ramp fits', fits.style);
    ok(late.crashes === 1, 'any trick still going at touchdown is a crash');
    const s = S.create(1, { empty: true });
    ok(!S.trick(s, 1), 'no tricks on the ground');
    const free = S.create(3, { empty: true });
    free.x = 500; free.y = S.FREE.y0 + 100; free.prevY = free.y;
    place(free, { id: 'r', type: 'ramp', x: 500, y: free.y + 150, hx: 500, hy: 0 });
    free.v = S.VMAX;
    run(free, 600, s2 => { S.aim(s2, 0); if (s2.mode === 'air' && s2.air.t === 2) S.trick(s2, 1); });
    ok(free.style >= 2 * spread.style - 2 && free.crashes === 0, 'the same jump in the freestyle area scores double', { free: free.style, open: spread.style });
}

// the slalom
{
    const course = (miss) => {
        const s = S.create(4, { empty: true });
        s.x = S.SLALOM.x; s.y = s.prevY = S.SLALOM.y0 - 120; s.v = 2;
        const ev = collected(s);
        run(s, 6000, s2 => {
            ev();
            if (s2.slalom.state === 'done' || s2.slalom.state === 'dnf') return;
            const i = s2.slalom.next;
            if (i >= S.SLALOM.gates) S.aim(s2, S.headingFrom(S.SLALOM.x - s2.x, S.SLALOM.y1 + 100 - s2.y));
            else S.aim(s2, S.headingFrom((miss && i === 3 ? S.gateX(i) + 60 : S.gateX(i)) - s2.x, S.gateY(i) - s2.y + 10));
            if (s2.y > S.SLALOM.y1 + 50) s2.phase = 'stop';
        });
        return { s, ev: ev() };
    };
    const clean = course(false);
    ok(clean.s.slalom.state === 'done' && clean.s.slalom.missed === 0, 'a clean slalom run finishes with no gates missed', clean.s.slalom);
    ok(clean.ev.filter(e => e.k === 'gate' && e.ok).length === S.SLALOM.gates, 'every gate is counted', clean.ev.filter(e => e.k === 'gate').length);
    ok(clean.s.slalom.time > 10 && clean.s.slalom.time < 60, 'and it is timed', clean.s.slalom.time);
    const sloppy = course(true);
    ok(sloppy.s.slalom.state === 'done' && sloppy.s.slalom.missed >= 1, 'missing a gate still finishes', sloppy.s.slalom);
    ok(sloppy.s.slalom.time >= clean.s.slalom.time + S.MISS_PENALTY - 1, 'with a ' + S.MISS_PENALTY + ' s penalty a gate', [clean.s.slalom.time, sloppy.s.slalom.time]);
    const off = S.create(4, { empty: true });
    off.x = S.SLALOM.x; off.y = off.prevY = S.SLALOM.y0 - 60;
    run(off, 800, s2 => S.aim(s2, s2.y > S.SLALOM.y0 + 200 ? 3 : 0));
    ok(off.slalom.state === 'dnf', 'skiing out of the lane ends the slalom', off.slalom.state);
}

// the avalanche
{
    ok(S.AV_AT === 1500 * S.M, 'the avalanche line is 1500 m');
    const s = S.create(8, { empty: true });
    s.y = s.prevY = S.AV_AT - 100; s.v = S.VFAST;
    S.aim(s, 0); S.setFast(s, true);
    const ev = collected(s);
    run(s, 10, () => ev());
    ok(!s.av, 'no snow above 1500 m');
    let first = 0;
    run(s, 40, () => { ev(); if (s.av && !first) first = s.y - s.av.y; });
    ok(s.av && ev().filter(e => e.k === 'avalanche').length === 1, 'past it, the slope lets go once');
    ok(first > 150 && first < 260, 'from up the hill, off the top of the screen', first);

    // its speed follows the skier's
    const av = (t) => ({ y: 0, v: 0, t: t || 0, mode: 'roll' });
    ok(S.avWant(av(), 0, 100) === S.AV_MIN, 'a stopped skier gets the slowest wall', S.avWant(av(), 0, 100));
    ok(S.avWant(av(), S.VMAX, 100) > S.VMAX, 'it is faster than a skier cruising straight down', S.avWant(av(), S.VMAX, 100));
    ok(S.avWant(av(), S.VFAST, 100) < S.VFAST, 'and slower than a boosted one, at first', S.avWant(av(), S.VFAST, 100));
    ok(S.avWant(av(S.AV_RAMP), S.VFAST, 100) > S.VFAST, 'but the surge builds until even a boost is not enough', S.avWant(av(S.AV_RAMP), S.VFAST, 100));
    ok(S.avWant(av(S.AV_RAMP * 5), S.VFAST, 100) === S.avWant(av(S.AV_RAMP), S.VFAST, 100), 'and stops building after that');
    ok(S.avWant(av(), 0, S.AV_FAR + 1) > S.VFAST, 'out of sight it closes in faster than anyone skis');
    const one = av(); one.v = 3;
    const gap = S.avStep(one, S.VMAX, 100);
    ok(one.v > 3 && one.v <= 3 + 0.06 + 1e-9 && Math.abs(gap - (100 - one.v)) < 1e-9, 'one step: it speeds up gently and moves its speed downhill', { v: one.v, gap });
    const slow = av(); slow.v = 5;
    S.avStep(slow, 0, 100);
    ok(slow.v < 5 && slow.v >= 5 - 0.06 - 1e-9, 'and slows gently when the skier does', slow.v);

    const chase = (fast, d, ticks) => {
        const c = S.create(8, { empty: true });
        c.y = c.prevY = S.AV_AT + 10; c.v = fast ? S.VFAST : S.VMAX; S.setFast(c, fast); S.aim(c, d);
        S.spawnAvalanche(c, 220);
        c.av.v = S.avWant(c.av, c.v * Math.cos(d * S.HEAD), 220);
        let most = 0;
        run(c, ticks, s2 => { S.aim(s2, d); if (s2.av) most = Math.max(most, s2.y - s2.av.y); });
        c.most = most;
        return c;
    };
    const cruise = chase(false, 0, 3000);
    ok(cruise.mode === 'buried' || cruise.phase === 'over', 'cruising straight down, the snow buries you', { mode: cruise.mode, y: cruise.y });
    const early = chase(false, 0, 300);
    ok(early.mode === 'ski', 'but not in the first five seconds from 22 m');
    const boost = chase(true, 0, 900);
    ok(boost.mode === 'ski' && boost.y - boost.av.y > 300, 'boosted on a clean line you pull away for a while', boost.y - boost.av.y);
    const long = chase(true, 0, 60 * 60);
    ok(long.mode === 'buried' || long.phase === 'over', 'but within a minute it gets you anyway', { mode: long.mode, most: long.most });
    ok(long.most < S.AV_FAR, 'and it never falls out of sight doing so', long.most);
    const across = chase(true, 2, 900);
    ok(across.mode === 'buried' || across.phase === 'over', 'boosted but zig-zagging across, it gets you much sooner');

    // a crash in front of it costs a lot of ground
    const c = S.create(8, { empty: true });
    c.y = c.prevY = S.AV_AT + 10; c.v = S.VFAST; S.setFast(c, true);
    S.spawnAvalanche(c, 220);
    run(c, 120, s2 => S.aim(s2, 0));
    const before = c.y - c.av.y;
    c.mode = 'crash'; c.timer = 50;
    run(c, 50);
    ok(c.y - c.av.y < before - 80, 'a crash lets it close a long way', [before, c.y - c.av.y]);

    // caught: buried, the wall rolls on, then the run is over
    const e = S.create(8, { empty: true });
    e.y = e.prevY = S.AV_AT + 50; S.brake(e); e.d = 4;
    S.spawnAvalanche(e, 30);
    const evs = collected(e);
    run(e, 120, () => evs());
    ok(e.mode === 'buried' && evs().filter(x => x.k === 'caught').length === 1, 'snow 30 behind a standing skier buries him, once');
    ok(e.phase === 'play' && e.av.mode === 'over', 'and the burial is shown before anything else');
    const y0 = e.y, ay = e.av.y; S.turn(e, -1); S.straight(e);
    ok(e.y === y0 && e.d === 4, 'a buried skier does not steer');
    run(e, 10);
    ok(e.av.y > ay + 10, 'the wall rolls on down the hill past the mound');
    run(e, S.BURY_TICKS, () => evs());
    ok(e.phase === 'over' && evs().some(x => x.k === 'over'), 'then the run is over', e.phase);
    const air = S.create(8, { empty: true });
    air.y = air.prevY = S.AV_AT + 50; air.mode = 'air'; air.z = 30; air.vz = 0; air.v = 0;
    S.spawnAvalanche(air, 1);
    S.tick(air);
    ok(air.mode === 'air', 'high in the air the snow passes underneath');
}

// metres and hud maths
ok(S.metres(20000) === 2000 && S.metres(-5) === 0, 'ten units a metre');
ok(S.kmh(S.VMAX) > 60 && S.kmh(S.VMAX) < 90 && S.kmh(S.VFAST) > S.kmh(S.VMAX), 'top speeds read as believable km/h', [S.kmh(S.VMAX), S.kmh(S.VFAST)]);

// a bot down many seeded mountains: steer round what is ahead, jump what it can
{
    const bot = (s) => {
        if (s.mode !== 'ski') { if (s.mode === 'air' && !s.air.cur && s.vz > 0.5 && s.air.t === 1) S.trick(s, 1); return; }
        let threat = null;
        for (const objs of s.loaded) for (const o of objs) {
            const t = S.TYPES[o.type];
            if (!t || o.type === 'mogul' || o.type === 'ramp' || o.gone) continue;
            const dy = o.y - s.y;
            if (dy < -2 || dy > 70 || Math.abs(o.x - s.x) > 22) continue;
            if (!threat || dy < threat.y - s.y) threat = o;
        }
        if (threat) S.aim(s, threat.x > s.x ? -2 : 2);
        else S.aim(s, Math.max(-1, Math.min(1, Math.round(-s.x / 400))));
    };
    let total = 0, buried = 0, crashes = 0, jumps = 0, style = 0, slow = 0, bad = 0;
    const t0 = Date.now();
    const SEEDS = 100;
    for (let seed = 1; seed <= SEEDS; seed++) {
        const s = S.create(seed * 2654435761);
        S.setFast(s, seed % 2 === 0);
        run(s, 60 * 150, bot);
        if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || s.y < 0 || s.style < 0) bad++;
        total += S.metres(s.maxY); crashes += s.crashes; jumps += s.jumps; style += s.style;
        if (s.mode === 'buried' || s.phase === 'over') buried++;
        if (S.metres(s.maxY) < 600) slow++;
    }
    const ms = Date.now() - t0;
    ok(bad === 0, 'no run ever goes NaN or uphill', bad);
    ok(total / SEEDS > 1500, 'the bot averages a long way in two and a half minutes', Math.round(total / SEEDS));
    ok(slow === 0, 'no mountain is a wall', slow);
    ok(crashes > 0 && crashes / SEEDS < 25, 'it hits something now and then, not constantly', crashes / SEEDS);
    ok(jumps > SEEDS, 'and finds ramps and moguls', jumps);
    ok(style > 0, 'which earn style', style);
    ok(buried > SEEDS / 2, 'most runs end under the avalanche', buried);
    ok(ms < 20000, 'and ' + SEEDS + ' runs take under 20 s (' + ms + ' ms)');
}

console.log(failures ? failures + ' of ' + checks + ' slopez checks FAILED' : checks + ' slopez checks passed');
process.exit(failures ? 1 : 0);

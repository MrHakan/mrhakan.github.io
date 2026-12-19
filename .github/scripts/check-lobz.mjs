// ===================================================================
// check-lobz.mjs: lobz 98's rules, physics and bots, under node
//
//   tables     the sine table is a sine table, angles mirror
//   craters    every radius carves exactly the pixels with dx*dx+dy*dy <= r*r,
//              symmetric, clipped at the edges, a second carve takes nothing
//   terrain    hills / islands / canyon: the same seed the same map, units
//              spawn standing on dry land and apart, the islands have sea
//              between them, the canyon a gorge
//   shots      the same match and input give the same recording, the same
//              match and the same dirt; the craters list rebuilds the dirt
//              exactly (what a guest does); a JSON round trip changes nothing;
//              a golden fingerprint pins the integer maths
//   damage     blast falloff by the formula, a hard bot's aimed shell hurts,
//              far away is safe, falls hurt by height, water and the map's
//              edge are out
//   weapons    cluster = 1 + 5 bangs, bouncer bounces then bangs, digger
//              tunnels, teleport moves you once, ammo runs out to shell
//   turns      seat order from the opener, the dead skipped, two units a seat
//              take turns, skip, rounds, rising water, last seat wins, draws
//   bots       thousands of seeded bot matches on every map and size finish;
//              hard hits more than normal, normal more than easy
//   wire       a host and a guest replaying the same inputs stay identical
//
//   node .github/scripts/check-lobz.mjs
// ===================================================================
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const S = require(path.join(ROOT, 'games/lobz/lobz-sim.js'));
const { W, H } = S;
const GOLDEN = 'd51754a9/5e7ee0ce';

let checks = 0, failures = 0;
const ok = (cond, what, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + what + (detail !== undefined ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');
const clone = o => JSON.parse(JSON.stringify(o));
const seats = (n, o) => Array.from({ length: n }, (_, i) => Object.assign({ name: 'p' + i, bot: true, level: 'normal' }, o || {}));

// ---------------------------------------------------------------
section('loading');
// ---------------------------------------------------------------
{
    const read = f => { const p = path.join(ROOT, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
    const sim = read('games/lobz/lobz-sim.js'), game = read('games/lobz/lobz.js');
    const registered = [];
    const scope = createTestScope({ window: {} });
    scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
    let loaded = true;
    try { loadGameScript(sim, scope, 'lobz-sim.js'); loadGameScript(game, scope, 'lobz.js'); } catch (e) { loaded = false; console.log('        ' + e.message); }
    ok(loaded, 'both scripts run without a page');
    ok(typeof scope.window.startLobz === 'function' && scope.window.LOBZ_SIM && scope.window.LOBZ_ENGINE, 'window.startLobz, LOBZ_SIM and LOBZ_ENGINE exist');
    const g = registered.find(r => r.id === 'lobz');
    ok(g && g.name === 'lobz 98' && typeof g.start === 'function' && typeof g.startSolo === 'function' && typeof g.paintAvatar === 'function', 'it registers with the lobby as lobz 98, with a solo door and an avatar');
    // the lobby loads the scripts a second time: still one engine, registered again
    try { loadGameScript(game, scope, 'lobz.js'); } catch (e) { loaded = false; }
    ok(loaded && registered.filter(r => r.id === 'lobz').length === 2, 'loading it twice re-registers instead of starting over');
    const netplay = read('games/netplay.js');
    ok(netplay.includes("id: 'lobz'") && netplay.includes("'games/lobz/lobz-sim.js', 'games/lobz/lobz.js'"), 'NP.CATALOG lists it with its scripts');
    ok(fs.existsSync(path.join(ROOT, 'join/lobz/index.html')) && fs.existsSync(path.join(ROOT, 'join/lobz/preview.jpg')), 'join/lobz/ has a page and a preview');
    ok(!/Math\.random|Math\.(sin|cos|tan|atan)/.test(sim.replace(/\/\/.*$/gm, '')), 'the rules never roll Math.random or ask an engine for a sine');
}

// ---------------------------------------------------------------
section('tables');
// ---------------------------------------------------------------
{
    let worst = 0;
    for (let a = 0; a <= 180; a++) {
        worst = Math.max(worst, Math.abs(S.sinD(a) - Math.sin(a * Math.PI / 180) * 4096), Math.abs(S.cosD(a) - Math.cos(a * Math.PI / 180) * 4096));
    }
    ok(worst <= 0.5 + 1e-9, 'sinD/cosD match the real thing to half a unit over 0..180', 'worst ' + worst.toFixed(3));
    ok(S.sinD(30) === 2048 && S.cosD(90) === 0 && S.cosD(0) === 4096 && S.cosD(180) === -4096, 'and the exact points are exact');
    let mirror = true;
    for (let a = 0; a <= 180; a++) if (S.sinD(a) !== S.sinD(180 - a) || S.cosD(a) !== -S.cosD(180 - a)) mirror = false;
    ok(mirror, 'a shot to the left is the mirror of one to the right');
}

// ---------------------------------------------------------------
section('craters');
// ---------------------------------------------------------------
{
    let exact = true, sym = true, again = true;
    for (let r = 1; r <= 40; r++) {
        const m = new Uint8Array(W * H).fill(1);
        const cx = 400, cy = 200;
        const n = S.carve(m, cx, cy, r);
        let want = 0;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            const inside = dx * dx + dy * dy <= r * r;
            if (inside) want++;
            if ((m[(cy + dy) * W + cx + dx] === 0) !== inside) exact = false;
            if (m[(cy + dy) * W + cx + dx] !== m[(cy - dy) * W + cx - dx] || m[(cy + dy) * W + cx + dx] !== m[(cy + dx) * W + cx + dy]) sym = false;
        }
        if (n !== want) exact = false;
        if (S.carve(m, cx, cy, r) !== 0) again = false;
    }
    ok(exact, 'radius 1..40: exactly the pixels with dx*dx + dy*dy <= r*r go, and the count says so');
    ok(sym, 'every crater is symmetric both ways and across the diagonal');
    ok(again, 'carving the same crater twice takes nothing the second time');
    const m = new Uint8Array(W * H).fill(1);
    let threw = false, n = 0;
    try { n = S.carve(m, 0, 0, 20) + S.carve(m, W - 1, H - 1, 20) + S.carve(m, -100, -100, 10); } catch (e) { threw = true; }
    ok(!threw && n > 0 && n < 2 * 1257, 'craters at the corners clip, off the map they take nothing', n);
    const shell = new Uint8Array(W * H).fill(1);
    ok(S.carve(shell, 300, 300, S.WEAPONS.shell.r) === 2121, 'a shell crater is 2121 pixels');
}

// ---------------------------------------------------------------
section('terrain');
// ---------------------------------------------------------------
{
    let same = true, standing = true, apart = true, dry = true, gaps = true, gorge = true;
    for (const map of S.MAPS) for (let seed = 1; seed <= 40; seed++) {
        const n = 2 + (seed % 3);
        const st = S.newMatch({ map, seed: seed * 7919, per: seed % 4 === 0 ? 2 : 1, seats: seats(n) });
        const a = S.buildMask(st), b = S.buildMask(clone(st));
        if (S.maskHash(a) !== S.maskHash(b)) same = false;
        for (const u of st.units) {
            if (!S.solidAt(a, u.x, u.y + 1) || S.solidAt(a, u.x, u.y)) standing = false;
            if (u.y >= st.water - 8) dry = false;
        }
        for (let i = 0; i < st.units.length; i++) for (let j = i + 1; j < st.units.length; j++) if (Math.abs(st.units[i].x - st.units[j].x) < 24) apart = false;
        let wet = 0;
        for (let x = 0; x < W; x++) if (S.surface(a, x) >= st.water) wet++;
        if (map === 'islands' && wet < 80) gaps = false;
        if (map === 'canyon' && (S.surface(a, 330) < st.water && S.surface(a, 470) < st.water)) gorge = false;
    }
    ok(same, 'the same seed builds the same map, 120 maps');
    ok(standing && dry, 'every unit spawns standing on dirt, above the water');
    ok(apart, 'and at least 24 px from every other unit');
    ok(gaps, 'islands have open sea between them');
    ok(gorge, 'the canyon has a gorge down to the water');
    const h1 = S.maskHash(S.buildMask(S.newMatch({ map: 'hills', seed: 5, seats: seats(2) })));
    const h2 = S.maskHash(S.buildMask(S.newMatch({ map: 'hills', seed: 6, seats: seats(2) })));
    ok(h1 !== h2, 'another seed, another map');
}

// ---------------------------------------------------------------
section('shots');
// ---------------------------------------------------------------
{
    // the same match, the same input: the same everything
    let same = true, rebuilt = true, json = true;
    for (let seed = 1; seed <= 60; seed++) {
        const st = S.newMatch({ map: S.MAPS[seed % 3], seed: seed * 104729, seats: seats(2 + seed % 3) });
        const a = clone(st), b = clone(st);
        const ma = S.buildMask(a), mb = S.buildMask(b);
        for (let shot = 0; shot < 6 && !a.over; shot++) {
            const inp = { angle: 20 + (seed * 37 + shot * 53) % 140, power: 30 + (seed * 11 + shot * 29) % 70, weapon: S.WEAPON_IDS[(seed + shot) % 4], walk: ((seed + shot) % 5 - 2) * 10 };
            const ra = S.fire(a, ma, inp), rb = S.fire(b, mb, inp);
            if (JSON.stringify(ra) !== JSON.stringify(rb) || S.stateHash(a) !== S.stateHash(b) || S.maskHash(ma) !== S.maskHash(mb)) same = false;
            if (S.maskHash(S.buildMask(a)) !== S.maskHash(ma)) rebuilt = false;
            // through JSON, as a save or the wire carries it
            const c = clone(a);
            if (!S.valid(c) || S.stateHash(c) !== S.stateHash(a)) json = false;
        }
    }
    ok(same, '60 matches x 6 shots: identical recordings, matches and dirt from the same input');
    ok(rebuilt, 'the map plus st.craters rebuilds the dirt exactly, after every shot');
    ok(json, 'a match survives JSON and still checks out');

    // a golden fingerprint: this changes only if the maths does
    const st = S.newMatch({ map: 'hills', seed: 424242, seats: seats(3) });
    const m = S.buildMask(st);
    for (let i = 0; i < 12 && !st.over; i++) S.fire(st, m, { angle: 30 + i * 11, power: 40 + i * 4, weapon: S.WEAPON_IDS[i % 4], walk: (i % 3 - 1) * 15 });
    const golden = S.stateHash(st).toString(16) + '/' + S.maskHash(m).toString(16);
    ok(golden === GOLDEN, 'the golden match comes out the same', golden);

    // the bots' ghost shell lands where the real one explodes
    let agree = 0, tried = 0;
    for (let seed = 1; seed <= 80; seed++) {
        const s2 = S.newMatch({ map: S.MAPS[seed % 3], seed: seed * 31337, seats: seats(2) });
        const m2 = S.buildMask(s2), u = s2.units[s2.turnUnit];
        const ang = 25 + seed % 130, pow = 35 + seed % 60;
        const tr = S.trace(s2, m2, u.x, u.y, ang, pow, s2.wind, s2.turnUnit);
        const r = S.fire(s2, m2, { angle: ang, power: pow, weapon: 'shell' });
        const boom = r.ev.find(e => e.k === 'x');
        tried++;
        if (tr.out ? !boom : boom && boom.x === tr.x && boom.y === tr.y) agree++;
    }
    ok(agree === tried, 'trace() lands exactly where fire() explodes', agree + ' of ' + tried);

    const s3 = S.newMatch({ map: 'hills', seed: 9, seats: seats(2) });
    const bad = S.cleanInput(s3.units[0], { angle: 'x', power: 1e9, weapon: 'nuke', walk: -999 });
    ok(bad.angle === 0 && bad.power === 100 && bad.weapon === 'shell' && bad.walk === -S.WALK_MAX, 'garbage input is clamped to something legal', JSON.stringify(bad));
    ok(!S.valid(null) && !S.valid({}) && !S.valid(Object.assign(clone(s3), { craters: [[1, 2, 999]] })) && !S.valid(Object.assign(clone(s3), { units: [{ x: 'a' }] })), 'valid() turns away junk matches');
}

// ---------------------------------------------------------------
// a flat test range: dirt from y = 300 down, units placed by hand
// ---------------------------------------------------------------
function range(units, o) {
    o = o || {};
    const st = S.newMatch({ map: 'hills', seed: 1, seats: seats(o.seats || 2) });
    const m = new Uint8Array(W * H);
    const ground = o.ground || 300;
    for (let x = 0; x < W; x++) {
        if (o.sea && x >= o.sea[0] && x < o.sea[1]) continue;
        for (let y = ground; y < H; y++) m[y * W + x] = 1;
    }
    if (o.pillar) for (let x = o.pillar[0]; x < o.pillar[1]; x++) for (let y = o.pillar[2]; y < ground; y++) m[y * W + x] = 1;
    st.units = units.map((u, i) => ({ seat: u.seat !== undefined ? u.seat : i, x: u.x, y: u.y !== undefined ? u.y : ground - 1, hp: 100, alive: true, tele: 1, ammo: { cluster: 2, bouncer: 2, digger: 2 } }));
    st.wind = o.wind || 0;
    st.turnSeat = st.startSeat = 0; st.turnUnit = 0; st.round = 1; st.water = S.WATER;
    st.seats.forEach(s => { s.next = 0; });
    return { st, m };
}
const dmgOf = (r, i, why) => r.ev.filter(e => e.k === 'd' && e.i === i && (!why || e.why === why)).reduce((a, e) => a + e.v, 0);

// ---------------------------------------------------------------
section('damage');
// ---------------------------------------------------------------
{
    // the blast formula against every unit, from the recording
    let formula = true, n = 0;
    for (let x = 160; x <= 260; x += 4) {
        const { st, m } = range([{ x: 100 }, { x }]);
        st.units[0].ammo.cluster = 0;
        const pre = clone(st.units);
        const r = S.fire(st, m, { angle: 0, power: 0, weapon: 'shell' });     // dropped at its own feet: hits itself
        const boom = r.ev.find(e => e.k === 'x');
        const R = S.WEAPONS.shell.r + 12;
        pre.forEach((u, i) => {
            const dx = u.x - boom.x, dy = (u.y - 6) - boom.y, d = Math.floor(Math.sqrt(dx * dx + dy * dy));
            const want = d < R ? Math.max(1, Math.trunc(S.WEAPONS.shell.dmg * (R - d) / R)) : 0;
            if (dmgOf(r, i, 'blast') !== want) formula = false;
            n++;
        });
    }
    ok(formula, 'blast damage is dmg * (R - d) / R inside R = r + 12, nothing outside', n + ' units');

    // an aimed shell from the hard bot on flat ground, no wind
    let hurt = 0, tries = 0;
    for (let dx = 120; dx <= 600; dx += 40) {
        const { st, m } = range([{ x: 100 }, { x: 100 + dx }]);
        const inp = S.botInput(st, m, 'hard');
        const r = S.fire(st, m, Object.assign(inp, { weapon: 'shell' }));
        tries++;
        if (dmgOf(r, 1, 'blast') >= 30 && dmgOf(r, 0) === 0) hurt++;
    }
    ok(hurt === tries, 'the hard bot\'s shell lands on target at 120-600 px and spares itself', hurt + ' of ' + tries);

    // falls
    {
        const { st, m } = range([{ x: 100 }, { x: 500, y: 100 }]);
        const r = S.fire(st, m, { angle: 180, power: 10, weapon: 'shell' });
        void r;
        const fall = (299 - 100) - 36 >> 1;
        ok(st.units[1].y === 299 && st.units[1].hp === 100 - fall && dmgOf(r, 1, 'fall') === fall, 'a unit on thin air drops 199 px and loses (199 - 36) / 2 = ' + fall, st.units[1].hp);
        const { st: s2, m: m2 } = range([{ x: 100 }, { x: 500, y: 270 }]);
        const r2 = S.fire(s2, m2, { angle: 180, power: 10, weapon: 'shell' });
        ok(s2.units[1].y === 299 && dmgOf(r2, 1) === 0, 'a 29 px drop costs nothing');
    }
    // water and the edge
    {
        const { st, m } = range([{ x: 100 }, { x: 500, y: 200 }, { x: 700 }], { sea: [450, 560], seats: 3 });
        const r = S.fire(st, m, { angle: 180, power: 10, weapon: 'shell' });
        ok(!st.units[1].alive && st.units[1].hp === 0 && r.ev.some(e => e.k === 'splash' && e.i === 1) && r.dead.includes(1), 'falling into the water is out, whatever the health');
        ok(st.units[2].alive && !st.over, 'and the others play on');
    }
    {
        // a shell under a unit at the very edge throws it off the map
        // a shell dropped just right of a unit at the edge throws it out left
        let off = false;
        for (let x = 4; x <= 12 && !off; x++) {
            const { st, m } = range([{ x: x + 28 }, { x }]);
            const r = S.fire(st, m, { angle: 180, power: 0, weapon: 'shell' });
            if (!st.units[1].alive && r.ev.some(e => e.k === 'off' && e.i === 1) && r.dead.includes(1)) off = true;
        }
        ok(off, 'a unit blown off the edge of the map is out');
    }
    {
        const { st, m } = range([{ x: 100 }, { x: 400 }]);
        const before = st.units[1].x;
        const inp = S.botInput(st, m, 'hard');
        S.fire(st, m, Object.assign(inp, { weapon: 'shell' }));
        ok(st.units[1].x !== before || st.units[1].y !== 299, 'a blast throws its target about', before + ' -> ' + st.units[1].x);
    }
}

// ---------------------------------------------------------------
section('weapons');
// ---------------------------------------------------------------
{
    {
        const { st, m } = range([{ x: 100 }, { x: 700 }]);
        const r = S.fire(st, m, { angle: 60, power: 55, weapon: 'cluster' });
        const booms = r.ev.filter(e => e.k === 'x');
        ok(booms.length === 6 && booms[0].r === S.WEAPONS.cluster.r, 'a cluster bangs once, then five little bangs', booms.length);
        ok(st.units[0].ammo.cluster === 1, 'and uses one of two');
    }
    {
        const { st, m } = range([{ x: 100 }, { x: 760 }]);
        const r = S.fire(st, m, { angle: 45, power: 50, weapon: 'bouncer' });
        const b = r.ev.filter(e => e.k === 'bounce').length, x = r.ev.filter(e => e.k === 'x').length;
        ok(b >= 1 && b <= S.WEAPONS.bouncer.bounces && x === 1, 'a bouncer bounces (' + b + ') then bangs once');
        const first = r.ev.find(e => e.k === 'bounce'), boom = r.ev.find(e => e.k === 'x');
        ok(boom.x > first.x, 'further on than where it first came down');
    }
    {
        const { st, m } = range([{ x: 100 }, { x: 700 }]);
        const r = S.fire(st, m, { angle: 70, power: 50, weapon: 'digger' });
        const dig = r.ev.filter(e => e.k === 'x' && e.dig), last = r.ev.filter(e => e.k === 'x' && !e.dig);
        const top = r.ev.find(e => e.k === 'x' && e.dig);
        ok(dig.length === 12 && last.length === 1, 'a digger cuts 12 tunnel bites and bangs once at the end', dig.length);
        ok(last[0].y > top.y + 30, 'the bang is deep under where it went in', top.y + ' -> ' + last[0].y);
    }
    {
        const { st, m } = range([{ x: 100 }, { x: 700 }]);
        const r = S.fire(st, m, { angle: 60, power: 50, weapon: 'teleport' });
        const tp = r.ev.find(e => e.k === 'tp');
        ok(tp && st.units[0].x === tp.x && st.units[0].x > 200 && st.units[0].y === 299 && st.units[0].tele === 0, 'teleport puts you where it lands, on your feet', st.units[0].x + ',' + st.units[0].y);
        ok(!r.ev.some(e => e.k === 'x') && st.craters.length === 0, 'and makes no hole');
        // its turn again: the teleport is gone, so it fires a shell
        st.turnSeat = 0; st.turnUnit = 0; st.over = false;
        const r2 = S.fire(st, m, { angle: 60, power: 50, weapon: 'teleport' });
        ok(r2.input.weapon === 'shell' && r2.ev.some(e => e.k === 'x'), 'a second teleport is a shell');
    }
    {
        const { st, m } = range([{ x: 100 }, { x: 700 }], { sea: [190, 290] });
        S.fire(st, m, { angle: 60, power: 40, weapon: 'teleport' });
        ok(!st.units[0].alive && st.over && st.winner === 1, 'teleporting into the sea is out (and that ends a duel)');
    }
    {
        const { st, m } = range([{ x: 100 }, { x: 700 }]);
        st.units[0].ammo.digger = 0;
        const r = S.fire(st, m, { angle: 60, power: 50, weapon: 'digger' });
        ok(r.input.weapon === 'shell', 'no digger left: a shell goes instead');
    }
    {
        // aimed straight into a wall: the shell goes off at the barrel
        const { st, m } = range([{ x: 100 }, { x: 700 }], { pillar: [104, 140, 200] });
        const r = S.fire(st, m, { angle: 0, power: 80, weapon: 'shell' });
        ok(r.ev.filter(e => e.k === 'x').length === 1 && dmgOf(r, 0) > 0, 'a barrel in the dirt bangs on the spot');
    }
}

// ---------------------------------------------------------------
section('walking');
// ---------------------------------------------------------------
{
    const { st, m } = range([{ x: 100 }, { x: 700 }], { pillar: [150, 152, 280] });
    const w = S.walkPath(m, 100, 299, 60);
    ok(w.x === 149 && w.y === 299, 'a wall stops the walk', w.x);
    const w2 = S.walkPath(m, 100, 299, -S.WALK_MAX);
    ok(w2.x === 40 && w2.pts.length === 120, 'walking left goes the whole way on the flat');
    // a 3 px step up is climbed, 6 px is not
    const step = (hgt) => { const { m: mm } = range([{ x: 100 }, { x: 700 }], { pillar: [120, 400, 300 - hgt] }); return S.walkPath(mm, 100, 299, 40); };
    ok(step(3).x === 140 && step(3).y === 296, 'climbs a 3 px step');
    ok(step(6).x === 119, 'stops at a 6 px one');
    const { m: m3 } = range([{ x: 100 }, { x: 700 }], { sea: [130, 200] });
    ok(S.walkPath(m3, 100, 299, 60).x === 129, 'and never walks off a ledge into the sea');
    const r = S.fire(st, m, { angle: 90, power: 0, weapon: 'teleport', walk: -20 });
    ok(r.ev[0].k === 'u' && r.ev[0].walk && r.ev[0].pts[0] === 99, 'a walk is part of the shot and played back first');
}

// ---------------------------------------------------------------
section('turns');
// ---------------------------------------------------------------
{
    const st = S.newMatch({ map: 'hills', seed: 77, seats: seats(3) });
    const order = [st.turnSeat];
    for (let i = 0; i < 5; i++) { S.skip(st); order.push(st.turnSeat); }
    const o0 = order[0];
    ok(order.join() === [0, 1, 2, 0, 1, 2].map(k => (o0 + k) % 3).join(), 'seats take turns in order from the opener', order.join());
    ok(st.round === 2 + 0 && st.shotNo === 5, 'two rounds in, five turns played (round ' + st.round + ')');
    const dead = (o0 + 1) % 3;
    st.units.forEach(u => { if (u.seat === dead) { u.alive = false; u.hp = 0; } });
    const seen = [];
    for (let i = 0; i < 4; i++) { S.skip(st); seen.push(st.turnSeat); }
    ok(!seen.includes(dead), 'a seat with nobody standing is skipped', seen.join());

    const two = S.newMatch({ map: 'islands', seed: 5, per: 2, seats: seats(2) });
    const units = [];
    for (let i = 0; i < 8; i++) { units.push(two.turnUnit); S.skip(two); }
    const bySeat = s => units.filter(u => two.units[u].seat === s);
    ok(two.units.length === 4 && bySeat(0).length === 4 && new Set(bySeat(0)).size === 2 && bySeat(0)[0] !== bySeat(0)[1], 'two units a seat: they take the seat\'s turns in turn', units.join());

    const sd = S.newMatch({ map: 'hills', seed: 3, seats: seats(2) });
    const water0 = sd.water;
    let rose = -1;
    for (let i = 0; i < 200 && !sd.over; i++) { S.skip(sd); if (rose < 0 && sd.water < water0) rose = sd.round; }
    ok(rose === S.SUDDEN, 'the water starts to rise in round ' + S.SUDDEN, rose);
    ok(sd.over, 'and nobody can wait it out');

    const { st: d1, m: m1 } = range([{ x: 100 }, { x: 115 }]);
    d1.units[0].hp = 1; d1.units[1].hp = 1;
    S.fire(d1, m1, { angle: 0, power: 0, weapon: 'shell' });
    ok(d1.over && d1.winner === -1, 'both out at once is a draw');
    const { st: w1, m: wm } = range([{ x: 100 }, { x: 400 }, { x: 700 }], { seats: 3 });
    w1.units[2].alive = false; w1.units[2].hp = 0;
    w1.units[1].hp = 5;
    const inp = S.botInput(w1, wm, 'hard');
    S.fire(w1, wm, inp);
    ok(w1.over && w1.winner === 0, 'the last seat standing wins');
    ok(S.fire(w1, wm, inp).ok === false && S.skip(w1) === false, 'and nothing moves after the end');
}

// ---------------------------------------------------------------
section('bots');
// ---------------------------------------------------------------
{
    const t0 = Date.now();
    const N = 2000;
    let finished = 0, sane = true, shots = 0, longest = 0, draws = 0;
    const hit = { easy: [0, 0], normal: [0, 0], hard: [0, 0] };
    for (let g = 0; g < N; g++) {
        const n = 2 + (g % 3), lv = S.LEVELS[Math.floor(g / 3) % 3];
        const st = S.newMatch({ map: S.MAPS[Math.floor(g / 9) % 3], seed: 1 + g * 2654435761 >>> 0, per: g % 7 === 0 ? 2 : 1, seats: seats(n, { level: lv }) });
        const m = S.buildMask(st);
        let k = 0;
        while (!st.over && k < 400) {
            const inp = S.botInput(st, m, st.seats[st.turnSeat].level);
            const r = S.fire(st, m, inp);
            if (!r.ok) { sane = false; break; }
            hit[lv][1]++; if (r.hits.length) hit[lv][0]++;
            k++;
        }
        shots += k; longest = Math.max(longest, k);
        if (st.over) finished++;
        if (st.winner < 0) draws++;
        if (!S.valid(st) || st.units.some(u => !Number.isFinite(u.x) || !Number.isFinite(u.y) || u.hp < 0 || u.hp > 100)) sane = false;
    }
    ok(finished === N, N + ' seeded bot matches (2-4 seats, 1-2 units, every map and level) all finish', 'longest ' + longest + ' shots, ' + (shots / N).toFixed(1) + ' on average, ' + draws + ' draws, ' + (Date.now() - t0) + ' ms');
    ok(sane, 'every shot was legal and every match stayed sane');
    const rate = l => hit[l][0] / hit[l][1];
    ok(rate('hard') > rate('normal') && rate('normal') > rate('easy'), 'hard hits more than normal, normal more than easy', S.LEVELS.map(l => l + ' ' + Math.round(100 * rate(l)) + '%').join(', '));
    ok(rate('hard') > 0.8, 'hard is near perfect, wind and all');
    // easy aims as if it were calm: with a gale it misses more than in a calm
    let calm = 0, gale = 0;
    for (let g = 0; g < 200; g++) {
        for (const wind of [0, 8]) {
            const { st, m } = range([{ x: 100 }, { x: 300 + (g * 13) % 400 }], { wind });
            st.brs = g + 1;
            const r = S.fire(st, m, S.botInput(st, m, 'easy'));
            if (r.hits.length) { if (wind) gale++; else calm++; }
        }
    }
    ok(calm > gale, 'easy ignores the wind: ' + calm + ' hits in a calm, ' + gale + ' in a gale');
}

// ---------------------------------------------------------------
section('wire');
// ---------------------------------------------------------------
{
    // the host plays, a guest replays each input on its own copy from JSON
    let agree = true, n = 0;
    for (let g = 0; g < 40; g++) {
        const host = S.newMatch({ map: S.MAPS[g % 3], seed: 900 + g, seats: seats(2 + g % 3) });
        const hm = S.buildMask(host);
        let guest = clone(host), gm = S.buildMask(guest);
        while (!host.over) {
            const preHash = S.stateHash(host);
            const inp = S.botInput(host, hm, 'normal');
            const r = S.fire(host, hm, inp);
            const wire = JSON.parse(JSON.stringify({ input: r.input, st: host, preHash, hash: S.stateHash(host) }));
            if (S.stateHash(guest) !== wire.preHash) { agree = false; break; }
            S.fire(guest, gm, wire.input);
            if (S.stateHash(guest) !== wire.hash || S.maskHash(gm) !== S.maskHash(hm)) { agree = false; break; }
            guest = wire.st;
            n++;
        }
    }
    ok(agree, 'a guest replaying ' + n + ' host shots from the wire stays identical, dirt and all');
}

console.log('\n' + (failures ? failures + ' of ' + checks + ' lobz checks FAILED' : checks + ' lobz checks passed'));
process.exit(failures ? 1 : 0);

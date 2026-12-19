// ===================================================================
// lobz 98: the rules, the physics and the bots
//
// No page in here, so node runs it (.github/scripts/check-lobz.mjs). The
// window, the picture and the wire belong to lobz.js.
//
// A W x H bitmap of dirt (1 = solid) over water. One or two units a seat,
// turns go seat by seat, each turn one shot: walk a little, pick a weapon,
// an angle (0 = right, 90 = straight up, 180 = left) and a power (0-100).
// Anything that reaches the water, or leaves the map sideways, is out.
//
// Everything that decides anything is integer maths: positions and speeds
// are 1/256 px, steps are fixed (60 a second), the sines are a table and
// the rng is mulberry32 with its state on the match. So the same match and
// the same input give the same shot on the host, on every guest and in
// node. The terrain is never sent: it is the map (from its seed) minus
// every crater in st.craters, carved in order, so a guest that lost track
// rebuilds it from the match object alone.
//
// fire() runs a whole shot at once and hands back a recording (paths per
// step, explosions, damage, at which step each happened) that lobz.js plays
// back. The match is one plain object, so it saves and travels as JSON.
// ===================================================================
(function (root) {
    'use strict';

    const W = 800, H = 420, WATER = 396;
    const FP = 256;                 // fixed point: 1/256 px
    const G = 23;                   // gravity, 1/256 px per step per step
    const VMAX = 23;                // launch speed per power point: power 100 is 9 px a step
    const MAX_WIND = 8;             // wind -8..8, 1/256 px per step per step each
    const UNIT_R = 7;               // a unit's hit circle round (x, y - 6)
    const WALK_MAX = 60;            // px a turn
    const SUDDEN = 12;              // from this round the water rises
    const RISE = 8;
    const MAX_ROUNDS = 40;
    const MAX_STEPS = 3000;
    const MAPS = ['hills', 'islands', 'canyon'];
    const LEVELS = ['easy', 'normal', 'hard'];
    const WEAPONS = {
        shell: { name: 'shell', ammo: -1, r: 26, dmg: 45 },
        cluster: { name: 'cluster', ammo: 2, r: 14, dmg: 15, bomb: { r: 14, dmg: 18 } },
        bouncer: { name: 'bouncer', ammo: 2, r: 24, dmg: 40, bounces: 3, fuse: 300 },
        digger: { name: 'digger', ammo: 2, r: 20, dmg: 30, dig: 36, digR: 9 },
        teleport: { name: 'teleport', ammo: 1, r: 0, dmg: 0 }
    };
    const WEAPON_IDS = Object.keys(WEAPONS);
    // sin(0..90 degrees) * 4096, written out so no engine's Math.sin gets a say
    const SIN = [0, 71, 143, 214, 286, 357, 428, 499, 570, 641, 711, 782, 852, 921, 991, 1060, 1129, 1198, 1266, 1334, 1401, 1468, 1534, 1600,
        1666, 1731, 1796, 1860, 1923, 1986, 2048, 2110, 2171, 2231, 2290, 2349, 2408, 2465, 2522, 2578, 2633, 2687, 2741, 2793, 2845, 2896,
        2946, 2996, 3044, 3091, 3138, 3183, 3228, 3271, 3314, 3355, 3396, 3435, 3474, 3511, 3547, 3582, 3617, 3650, 3681, 3712, 3742, 3770,
        3798, 3824, 3849, 3873, 3896, 3917, 3937, 3956, 3974, 3991, 4006, 4021, 4034, 4046, 4056, 4065, 4074, 4080, 4086, 4090, 4094, 4095, 4096];
    const sinD = a => (a <= 90 ? SIN[a] : SIN[180 - a]);
    const cosD = a => (a <= 90 ? SIN[90 - a] : -SIN[a - 90]);
    const trunc = Math.trunc, abs = Math.abs;
    const isqrt = n => Math.floor(Math.sqrt(n));     // sqrt is exactly rounded everywhere

    // mulberry32 on o[k], so the match carries its own dice
    function rnd(o, k) {
        o[k] = (o[k] + 0x6D2B79F5) >>> 0;
        let t = o[k];
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
    }
    const rint = (o, k, n) => rnd(o, k) % n;
    function hash(s, x) {
        let h = (s ^ Math.imul(x | 0, 0x9E3779B1)) >>> 0;
        h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35) >>> 0;
        return (h ^ (h >>> 16)) >>> 0;
    }

    // ---------------------------------------------------------------
    // the terrain
    // ---------------------------------------------------------------
    // smooth integer noise: random heights every `step` px, smoothstep between
    function noise(o, step, amp) {
        const n = Math.ceil(W / step) + 2, pts = [];
        for (let i = 0; i < n; i++) pts.push(rint(o, 'g', 2 * amp + 1) - amp);
        const out = new Int32Array(W), s3 = step * step * step;
        for (let x = 0; x < W; x++) {
            const i = Math.floor(x / step), t = x - i * step;
            out[x] = pts[i] + trunc((pts[i + 1] - pts[i]) * t * t * (3 * step - 2 * t) / s3);
        }
        return out;
    }
    // the top of the ground per column (H = no ground), and caves to carve
    function heights(map, seed, nSeats) {
        const o = { g: ((seed ^ 0x5bd1e995) >>> 0) || 1 };
        const h = new Int32Array(W), caves = [];
        const big = noise(o, 160, 80), small = noise(o, 40, 14);
        if (map === 'islands') {
            const K = Math.max(3, nSeats + 1);
            const isl = [];
            for (let k = 0; k < K; k++) isl.push({ cx: trunc((2 * k + 1) * W / (2 * K)) + rint(o, 'g', 31) - 15, hw: 52 + rint(o, 'g', 22), top: 230 + rint(o, 'g', 70) });
            for (let x = 0; x < W; x++) {
                let best = H;
                for (const I of isl) {
                    const dx = x - I.cx;
                    if (abs(dx) > I.hw) continue;
                    const y = I.top + trunc((WATER + 24 - I.top) * dx * dx / (I.hw * I.hw)) + (small[x] >> 1);
                    if (y < best) best = y;
                }
                h[x] = Math.max(60, Math.min(H, best));
            }
        } else if (map === 'canyon') {
            const rimL = 250 + rint(o, 'g', 40), rimR = W - 250 - rint(o, 'g', 40), mid = W >> 1;
            for (let x = 0; x < W; x++) {
                let y;
                if (x < rimL) y = 150 + (big[x] >> 2) + small[x] + trunc((x * 60) / rimL);
                else if (x > rimR) y = 150 + (big[x] >> 2) + small[x] + trunc(((W - x) * 60) / (W - rimR));
                else if (abs(x - mid) < 34) y = 300 + (small[x] >> 1);       // a pillar in the middle of the gorge
                else y = H;
                h[x] = Math.max(60, Math.min(H, y));
            }
            caves.push([trunc(rimL * 0.55), 262 + rint(o, 'g', 30), 30], [rimR + trunc((W - rimR) * 0.45), 262 + rint(o, 'g', 30), 30]);
            caves.push([rimL - 8, 330, 24], [rimR + 8, 330, 24]);
        } else {
            for (let x = 0; x < W; x++) h[x] = Math.max(70, Math.min(WATER - 22, 250 + big[x] + small[x]));
            // now and then a valley dips into the sea
            const v = 200 + rint(o, 'g', W - 400);
            if (rint(o, 'g', 2)) for (let x = v - 70; x < v + 70; x++) h[x] = Math.max(h[x], WATER + 6 - trunc((x - v) * (x - v) / 18));
        }
        return { h, caves };
    }

    // the exact circle: for each dy, how far the row reaches
    const SPANS = new Map();
    function spans(r) {
        let s = SPANS.get(r);
        if (!s) { s = new Int32Array(2 * r + 1); for (let dy = -r; dy <= r; dy++) s[dy + r] = isqrt(r * r - dy * dy); SPANS.set(r, s); }
        return s;
    }
    // carve a crater: every pixel with dx*dx + dy*dy <= r*r goes. returns how many were solid
    function carve(mask, cx, cy, r) {
        if (r <= 0) return 0;
        const s = spans(r);
        let n = 0;
        for (let dy = -r; dy <= r; dy++) {
            const y = cy + dy;
            if (y < 0 || y >= H) continue;
            const reach = s[dy + r], x0 = Math.max(0, cx - reach), x1 = Math.min(W - 1, cx + reach), row = y * W;
            for (let x = x0; x <= x1; x++) if (mask[row + x]) { mask[row + x] = 0; n++; }
        }
        return n;
    }
    function buildMask(st) {
        const mask = new Uint8Array(W * H);
        const { h, caves } = heights(st.map, st.seed, st.seats.length);
        for (let x = 0; x < W; x++) for (let y = h[x]; y < H; y++) mask[y * W + x] = 1;
        for (const c of caves) carve(mask, c[0], c[1], c[2]);
        for (const c of st.craters) carve(mask, c[0], c[1], c[2]);
        return mask;
    }
    const solidAt = (mask, x, y) => x >= 0 && x < W && y >= 0 && y < H && mask[y * W + x] === 1;
    function surface(mask, x) { for (let y = 0; y < H; y++) if (mask[y * W + x]) return y; return H; }
    function maskHash(mask) { let h = 2166136261 >>> 0; for (let i = 0; i < mask.length; i++) if (mask[i]) h = Math.imul(h ^ i, 16777619) >>> 0; return h; }

    // ---------------------------------------------------------------
    // a match
    // ---------------------------------------------------------------
    // o: { map, seed, per (units a seat), seats: [{ name, bot, level }] }
    function newMatch(o) {
        const seats = (o.seats || []).slice(0, 4).map((s, i) => ({ name: String(s.name || 'player ' + (i + 1)).slice(0, 22), bot: !!s.bot, level: LEVELS.includes(s.level) ? s.level : 'normal', next: 0 }));
        if (seats.length < 2) throw new Error('lobz needs two seats or more');
        const st = {
            v: 1, map: MAPS.includes(o.map) ? o.map : 'hills', seed: (o.seed >>> 0) || 1, per: o.per === 2 ? 2 : 1,
            rs: ((o.seed >>> 0) ^ 0x9e3779b9) >>> 0 || 7, brs: ((o.seed >>> 0) ^ 0x7f4a7c15) >>> 0 || 9,
            seats, units: [], craters: [], water: WATER, wind: 0, round: 1, turnSeat: 0, turnUnit: 0, shotNo: 0,
            over: false, winner: -1, drowned: []
        };
        const mask = buildMask(st);
        const n = seats.length * st.per;
        // slots across the map, dealt out of order so seat 0 is not always on the left
        const order = [];
        for (let k = 0; k < n; k++) order.push(k);
        for (let k = n - 1; k > 0; k--) { const j = rint(st, 'rs', k + 1); const t = order[k]; order[k] = order[j]; order[j] = t; }
        for (let i = 0; i < n; i++) {
            const seat = i % seats.length;
            const x0 = trunc((2 * order[i] + 1) * W / (2 * n)) + rint(st, 'rs', 41) - 20;
            let x = -1;
            for (let d = 0; d < W && x < 0; d++) for (const c of [x0 + d, x0 - d]) {
                if (c < 12 || c >= W - 12 || x >= 0) continue;
                const y = surface(mask, c);
                if (y < st.water - 8 && y > 20 && !st.units.some(u => abs(u.x - c) < 24)) x = c;
            }
            if (x < 0) x = Math.max(12, Math.min(W - 12, x0));
            st.units.push({ seat, x, y: surface(mask, x) - 1, hp: 100, alive: true, tele: 1, ammo: { cluster: 2, bouncer: 2, digger: 2 } });
        }
        st.turnSeat = st.startSeat = rint(st, 'rs', seats.length);
        st.turnUnit = unitsOf(st, st.turnSeat)[0];
        seats[st.turnSeat].next = 1 % st.per;
        st.wind = rint(st, 'rs', 2 * MAX_WIND + 1) - MAX_WIND;
        return st;
    }
    const unitsOf = (st, seat) => st.units.map((u, i) => (u.seat === seat ? i : -1)).filter(i => i >= 0);
    const seatAlive = (st, seat) => st.units.some(u => u.seat === seat && u.alive);
    const aliveSeats = st => st.seats.map((s, i) => i).filter(i => seatAlive(st, i));
    const active = st => (st.over ? null : st.units[st.turnUnit]);
    const ammoOf = (u, w) => (w === 'shell' ? -1 : w === 'teleport' ? u.tele : u.ammo[w] || 0);

    // the next seat with somebody standing, and that seat's next standing unit
    function nextTurn(st) {
        st.drowned = [];
        const n = st.seats.length;
        let s = -1;
        for (let k = 1; k <= n; k++) {
            const c = (st.turnSeat + k) % n;
            if (c === st.startSeat) {           // back round to whoever opened: a new round
                st.round++;
                if (st.round >= SUDDEN) {
                    st.water = Math.max(40, st.water - RISE);
                    st.units.forEach((u, i) => { if (u.alive && u.y >= st.water) { u.alive = false; u.hp = 0; st.drowned.push(i); } });
                }
            }
            if (seatAlive(st, c)) { s = c; break; }
        }
        settle(st);
        if (st.over || s < 0) { st.over = true; return; }
        st.turnSeat = s;
        const mine = unitsOf(st, s).filter(i => st.units[i].alive);
        const seat = st.seats[s];
        st.turnUnit = mine[seat.next % mine.length];
        seat.next = (seat.next + 1) % Math.max(1, mine.length);
        st.wind = rint(st, 'rs', 2 * MAX_WIND + 1) - MAX_WIND;
    }
    function settle(st) {
        const alive = aliveSeats(st);
        if (alive.length <= 1) { st.over = true; st.winner = alive.length ? alive[0] : -1; }
        else if (st.round > MAX_ROUNDS) { st.over = true; st.winner = -1; }
    }
    // the clock ran out: nothing fired, the turn moves on
    function skip(st) {
        if (st.over) return false;
        st.shotNo++;
        nextTurn(st);
        return true;
    }

    // ---------------------------------------------------------------
    // walking: a pixel at a time, up a step of 4 at most, never off a ledge
    // ---------------------------------------------------------------
    function walkPath(mask, x, y, walk) {
        const dir = walk < 0 ? -1 : 1, pts = [];
        for (let k = 0; k < abs(walk); k++) {
            const nx = x + dir;
            if (nx < 4 || nx >= W - 4) break;
            let ny = -1;
            for (let up = 0; up <= 4; up++) if (!solidAt(mask, nx, y - up) && !solidAt(mask, nx, y - up - 8)) { ny = y - up; break; }
            if (ny < 0) break;
            let drop = 0;
            while (drop <= 6 && !solidAt(mask, nx, ny + 1)) { ny++; drop++; }
            if (drop > 6) break;
            x = nx; y = ny;
            pts.push(x, y);
        }
        return { x, y, pts };
    }

    // ---------------------------------------------------------------
    // the shot
    // ---------------------------------------------------------------
    function cleanInput(u, inp) {
        inp = inp && typeof inp === 'object' ? inp : {};
        const angle = Math.max(0, Math.min(180, Math.round(+inp.angle) || 0));
        const power = Math.max(0, Math.min(100, Math.round(+inp.power) || 0));
        const walk = Math.max(-WALK_MAX, Math.min(WALK_MAX, Math.round(+inp.walk) || 0));
        let weapon = WEAPON_IDS.includes(inp.weapon) ? inp.weapon : 'shell';
        if (ammoOf(u, weapon) === 0) weapon = 'shell';
        return { angle, power, weapon, walk };
    }
    // where a shot leaves the barrel (10 px out from the unit's middle), in 1/256 px, and how fast
    function launch(x, y, angle, power) {
        const c = cosD(angle), s = sinD(angle), sp = power * VMAX * FP / 256;
        return {
            x: x * FP + 128 + trunc(c * 10 * FP / 4096), y: (y - 6) * FP + 128 - trunc(s * 10 * FP / 4096),
            vx: trunc(sp * c / 4096), vy: -trunc(sp * s / 4096)
        };
    }

    // fire(st, mask, input) plays the active unit's turn and returns the
    // recording; st and mask come out as they are after it
    function fire(st, mask, input) {
        if (st.over) return { ok: false, err: 'the match is over' };
        const me = st.turnUnit, u = st.units[me];
        if (!u || !u.alive) return { ok: false, err: 'nobody to fire' };
        const inp = cleanInput(u, input);
        const ev = [];
        let t = 0;
        if (inp.walk) {
            const w = walkPath(mask, u.x, u.y, inp.walk);
            if (w.pts.length) { ev.push({ t: 0, k: 'u', i: me, pts: w.pts, walk: true }); t = w.pts.length / 2; }
            u.x = w.x; u.y = w.y;
        }
        t += 8;
        const W0 = WEAPONS[inp.weapon];
        if (inp.weapon === 'teleport') u.tele = 0;
        else if (W0.ammo > 0) u.ammo[inp.weapon]--;
        const L = launch(u.x, u.y, inp.angle, inp.power);
        ev.push({ t, k: 'fire', i: me, a: inp.angle, p: inp.power, w: inp.weapon });
        const shots = [{ kind: inp.weapon, x: L.x, y: L.y, vx: L.vx, vy: L.vy, t0: t + 1, age: 0, pts: [], bounces: 0, dig: -1 }];
        const movers = new Map();       // unit index -> its body while it flies or falls
        const hits = new Set();
        const tStart = t;
        const wind = st.wind;

        function startMover(i, vx, vy) {
            const v = st.units[i];
            let m = movers.get(i);
            if (!m) { m = { x: v.x * FP + 128, y: v.y * FP + 128, vx: 0, vy: 0, peak: v.y, t0: t + 1, pts: [] }; movers.set(i, m); }
            m.vx += vx; m.vy += vy;
        }
        function damage(i, d, why) {
            const v = st.units[i];
            if (d <= 0 || !v.alive) return;
            v.hp = Math.max(0, v.hp - d);
            ev.push({ t, k: 'd', i, v: d, why });
            if (why !== 'fall' && v.seat !== u.seat) hits.add(i);
        }
        function explode(x, y, r, dmg) {
            const carved = carve(mask, x, y, r);
            st.craters.push([x, y, r]);
            ev.push({ t, k: 'x', x, y, r, n: carved });
            const R = r + 12;
            st.units.forEach((v, i) => {
                if (!v.alive) return;
                const dx = v.x - x, dy = (v.y - 6) - y, d = isqrt(dx * dx + dy * dy);
                if (d >= R) return;
                const hurt = Math.max(1, trunc(dmg * (R - d) / R));
                damage(i, hurt, 'blast');
                const mag = hurt * 14;
                startMover(i, d ? trunc(mag * dx / d) : 0, (d ? trunc(mag * dy / d) : 0) - (mag >> 1));
            });
        }
        function unitAt(px, py, skipMe) {
            for (let i = 0; i < st.units.length; i++) {
                const v = st.units[i];
                if (!v.alive || (skipMe && i === me)) continue;
                const dx = px - v.x, dy = py - (v.y - 6);
                if (dx * dx + dy * dy <= UNIT_R * UNIT_R) return i;
            }
            return -1;
        }
        function place(i, x, y) {
            const v = st.units[i];
            let yy = Math.min(y, H - 1);
            while (yy > -40 && (solidAt(mask, x, yy) || solidAt(mask, x, yy - 8))) yy--;
            v.x = x; v.y = yy;
            ev.push({ t, k: 'tp', i, x, y: yy });
        }

        // one step of a shell, bomblet, bouncer, digger or teleport
        function stepShot(p) {
            p.age++;
            const digging = p.dig >= 0;
            if (!digging) { p.vy += G; p.vx += wind; }
            const n = 1 + (Math.max(abs(p.vx), abs(p.vy)) >> 9);
            let x = p.x, y = p.y;
            for (let k = 0; k < n; k++) {
                const nx = p.x + trunc(p.vx * (k + 1) / n), ny = p.y + trunc(p.vy * (k + 1) / n);
                const px = nx >> 8, py = ny >> 8;
                if (px < 0 || px >= W) { p.x = nx; p.y = ny; ev.push({ t, k: 'off', x: Math.max(0, Math.min(W - 1, px)), y: py }); return 'gone'; }
                if (py >= st.water) {
                    p.x = nx; p.y = ny;
                    ev.push({ t, k: 'splash', x: px, y: st.water });
                    if (p.kind === 'teleport') {
                        const v = st.units[me];
                        v.x = px; v.y = st.water + 2; v.alive = false; v.hp = 0;
                        ev.push({ t, k: 'tp', i: me, x: px, y: st.water + 2 }, { t, k: 'splash', i: me, x: px, y: st.water });
                    }
                    return 'gone';
                }
                const ui = unitAt(px, py, p.age < 10 && p.kind !== 'bomb');
                const solid = solidAt(mask, px, py);
                if (digging) {
                    if (ui >= 0) { p.x = nx; p.y = ny; explode(px, py, WEAPONS.digger.r, WEAPONS.digger.dmg); return 'gone'; }
                    x = nx; y = ny;
                    continue;
                }
                if (ui >= 0 || solid) {
                    const hx = x >> 8, hy = y >> 8;     // the last free point before the hit
                    p.x = solid ? x : nx; p.y = solid ? y : ny;
                    if (p.kind === 'shell') { explode(px, py, WEAPONS.shell.r, WEAPONS.shell.dmg); return 'gone'; }
                    if (p.kind === 'bomb') { explode(px, py, WEAPONS.cluster.bomb.r, WEAPONS.cluster.bomb.dmg); return 'gone'; }
                    if (p.kind === 'cluster') {
                        explode(px, py, WEAPONS.cluster.r, WEAPONS.cluster.dmg);
                        const VX = [-320, -160, 0, 160, 320], VY = [-700, -820, -900, -820, -700];
                        for (let b = 0; b < 5; b++) shots.push({ kind: 'bomb', x: hx * FP + 128, y: (hy - 6) * FP, vx: VX[b], vy: VY[b], t0: t + 1, age: 0, pts: [], bounces: 0, dig: -1 });
                        return 'gone';
                    }
                    if (p.kind === 'teleport') {
                        if (ui >= 0) place(me, st.units[ui].x, st.units[ui].y - 16);
                        else place(me, hx, hy);
                        return 'gone';
                    }
                    if (p.kind === 'digger') {
                        if (ui >= 0) { explode(px, py, WEAPONS.digger.r, WEAPONS.digger.dmg); return 'gone'; }
                        const m = isqrt(p.vx * p.vx + p.vy * p.vy) || 1;
                        p.vx = trunc(p.vx * 512 / m); p.vy = trunc(p.vy * 512 / m);
                        p.dig = 0;
                        return 'on';
                    }
                    // the bouncer: turn round whichever way the dirt is
                    if (ui >= 0) { explode(px, py, WEAPONS.bouncer.r, WEAPONS.bouncer.dmg); return 'gone'; }
                    const bx = solidAt(mask, px, hy), by = solidAt(mask, hx, py);
                    if (bx || !by) p.vx = -trunc(p.vx * 5 / 8);
                    if (by || !bx) p.vy = -trunc(p.vy * 5 / 8);
                    p.bounces++;
                    if (p.bounces > WEAPONS.bouncer.bounces || abs(p.vx) + abs(p.vy) < 120) { explode(hx, hy, WEAPONS.bouncer.r, WEAPONS.bouncer.dmg); return 'gone'; }
                    ev.push({ t, k: 'bounce', x: hx, y: hy });
                    return 'on';
                }
                x = nx; y = ny;
            }
            p.x = x; p.y = y;
            if (digging) {
                p.dig++;
                if (p.dig % 3 === 0) {
                    const c = carve(mask, x >> 8, y >> 8, WEAPONS.digger.digR);
                    st.craters.push([x >> 8, y >> 8, WEAPONS.digger.digR]);
                    ev.push({ t, k: 'x', x: x >> 8, y: y >> 8, r: WEAPONS.digger.digR, n: c, dig: true });
                }
                if (p.dig >= WEAPONS.digger.dig) { explode(x >> 8, y >> 8, WEAPONS.digger.r, WEAPONS.digger.dmg); return 'gone'; }
            }
            if (p.kind === 'bouncer' && p.age >= WEAPONS.bouncer.fuse) { explode(x >> 8, y >> 8, WEAPONS.bouncer.r, WEAPONS.bouncer.dmg); return 'gone'; }
            if (p.age > 1500) return 'gone';
            return 'on';
        }

        // one step of a unit in the air: x then y, up small steps, land on dirt
        function stepMover(i, m) {
            const v = st.units[i];
            m.vy = Math.min(m.vy + G, 10 * FP);
            const n = 1 + (Math.max(abs(m.vx), abs(m.vy)) >> 9);
            const dx = m.vx, dy = m.vy;
            for (let k = 0; k < n; k++) {
                const px = m.x >> 8, py = m.y >> 8;
                const nx = m.x + trunc(dx * (k + 1) / n) - trunc(dx * k / n), npx = nx >> 8;
                if (npx < 0 || npx >= W) { v.x = Math.max(0, Math.min(W - 1, npx)); v.y = py; v.alive = false; v.hp = 0; ev.push({ t, k: 'off', i, x: v.x, y: py }); return 'gone'; }
                if (npx !== px && solidAt(mask, npx, py)) {
                    let up = 1;
                    while (up <= 3 && solidAt(mask, npx, py - up)) up++;
                    if (up <= 3 && m.vy >= 0) { m.x = nx; m.y -= up * FP; } else m.vx = 0;
                } else m.x = nx;
                const ny = m.y + trunc(dy * (k + 1) / n) - trunc(dy * k / n), npy = ny >> 8, qx = m.x >> 8;
                if (npy >= st.water) { v.x = qx; v.y = st.water + 2; v.alive = false; v.hp = 0; ev.push({ t, k: 'splash', i, x: qx, y: st.water }); return 'gone'; }
                if (npy !== (m.y >> 8) && solidAt(mask, qx, npy)) {
                    if (m.vy > 0) {
                        v.x = qx; v.y = m.y >> 8;
                        const fall = v.y - m.peak;
                        if (fall > 36) damage(i, (fall - 36) >> 1, 'fall');
                        return 'gone';
                    }
                    m.vy = 0;
                } else m.y = ny;
                if ((m.y >> 8) < m.peak) m.peak = m.y >> 8;
            }
            v.x = m.x >> 8; v.y = m.y >> 8;
            return 'on';
        }

        // the barrel may already be in the dirt (aimed into a wall)
        {
            const p = shots[0], px = p.x >> 8, py = p.y >> 8;
            if (solidAt(mask, px, py) && inp.weapon !== 'teleport') {
                if (inp.weapon === 'digger') { p.dig = 0; const m = isqrt(p.vx * p.vx + p.vy * p.vy) || 1; p.vx = trunc(p.vx * 512 / m); p.vy = trunc(p.vy * 512 / m); }
                else { t++; explode(px, py, W0.r, W0.dmg); shots.length = 0; }
            }
        }
        while ((shots.length || movers.size) && t < tStart + MAX_STEPS) {
            t++;
            for (let k = 0; k < shots.length; k++) {
                const p = shots[k];
                if (p.t0 > t) continue;
                const r = stepShot(p);
                p.pts.push(p.x >> 8, p.y >> 8);
                if (r === 'gone') { ev.push({ t: p.t0, k: 'p', w: p.kind, pts: p.pts }); shots.splice(k, 1); k--; }
            }
            // anybody standing on air starts to fall
            for (let i = 0; i < st.units.length; i++) { const v = st.units[i]; if (v.alive && !movers.has(i) && !solidAt(mask, v.x, v.y + 1)) startMover(i, 0, 0); }
            for (const [i, m] of movers) {
                if (m.t0 > t) continue;
                const r = stepMover(i, m);
                m.pts.push(st.units[i].x, st.units[i].y);
                if (r === 'gone') { ev.push({ t: m.t0, k: 'u', i, pts: m.pts }); movers.delete(i); }
            }
        }
        // anything still going at the cap stops where it is
        for (const p of shots) ev.push({ t: p.t0, k: 'p', w: p.kind, pts: p.pts });
        for (const [i, m] of movers) ev.push({ t: m.t0, k: 'u', i, pts: m.pts });
        const dead = [];
        st.units.forEach((v, i) => {
            const was = v.alive || ev.some(e => (e.k === 'splash' || e.k === 'off') && e.i === i);
            if (v.alive && (v.hp <= 0 || v.y >= st.water)) { v.alive = false; v.hp = 0; }
            if (was && !v.alive) dead.push(i);
        });
        ev.sort((a, b) => a.t - b.t);
        const seat = u.seat;
        st.shotNo++;
        nextTurn(st);
        return { ok: true, input: inp, ev, steps: t + 24, hits: [...hits], dead, seat, unit: me };
    }

    // ---------------------------------------------------------------
    // a ghost shell for the bots: where it would land, nothing changes
    // ---------------------------------------------------------------
    function trace(st, mask, x, y, angle, power, wind, me) {
        const L = launch(x, y, angle, power);
        let px0 = L.x, py0 = L.y, vx = L.vx, vy = L.vy;
        const units = st.units, R2 = UNIT_R * UNIT_R, water = st.water;
        if (solidAt(mask, px0 >> 8, py0 >> 8)) return { x: px0 >> 8, y: py0 >> 8, out: false };
        for (let age = 1; age < 900; age++) {
            vy += G; vx += wind;
            const n = 1 + (Math.max(abs(vx), abs(vy)) >> 9);
            for (let k = 0; k < n; k++) {
                const nx = px0 + trunc(vx * (k + 1) / n), ny = py0 + trunc(vy * (k + 1) / n);
                const px = nx >> 8, py = ny >> 8;
                if (px < 0 || px >= W || py >= water) return { x: px, y: py, out: true };
                if (py >= 0 && mask[py * W + px]) return { x: px, y: py, out: false };
                for (let i = 0; i < units.length; i++) {
                    const v = units[i];
                    if (!v.alive || (i === me && age < 10)) continue;
                    const dx = px - v.x, dy = py - (v.y - 6);
                    if (dx * dx + dy * dy <= R2) return { x: px, y: py, out: false, unit: i };
                }
            }
            px0 += vx; py0 += vy;
        }
        return { x: px0 >> 8, y: py0 >> 8, out: true };
    }
    // the bot's turn: a grid of angles and powers at the nearest two enemies,
    // the closest landing kept, a finer look round it, then shaken by level.
    // easy aims as if there were no wind.
    function botInput(st, mask, level) {
        const me = st.turnUnit, u = st.units[me];
        if (!u || !u.alive) return { angle: 60, power: 60, weapon: 'shell', walk: 0 };
        level = LEVELS.includes(level) ? level : 'normal';
        const wind = level === 'easy' ? 0 : st.wind;
        const targets = st.units.map((v, i) => i).filter(i => st.units[i].alive && st.units[i].seat !== u.seat)
            .sort((a, b) => abs(st.units[a].x - u.x) - abs(st.units[b].x - u.x)).slice(0, 2);
        let best = null;
        const score = (a, p, ti) => {
            const r = trace(st, mask, u.x, u.y, a, p, wind, me);
            const tv = st.units[ti];
            if (r.out) return 1e6 + abs(r.x - tv.x);
            if (r.unit !== undefined) return st.units[r.unit].seat === u.seat ? 1e5 : 0;
            const sx = r.x - u.x, sy = r.y - (u.y - 6);
            if (sx * sx + sy * sy < 40 * 40) return 5e5;
            const dx = r.x - tv.x, dy = r.y - (tv.y - 6);
            return dx * dx + dy * dy;
        };
        for (const ti of targets) {
            const right = st.units[ti].x >= u.x;
            for (let a = 14; a <= 86; a += 8) for (let p = 30; p <= 100; p += 7) {
                const ang = right ? a : 180 - a;
                const s = score(ang, p, ti);
                if (!best || s < best.s) best = { s, a: ang, p, ti };
            }
        }
        if (!best) return { angle: 60, power: 50, weapon: 'shell', walk: 0 };
        if (level !== 'easy' && best.s > 0) {
            const reach = level === 'hard' ? 4 : 2, stp = level === 'hard' ? 1 : 2;
            const c = { a: best.a, p: best.p };
            for (let da = -reach; da <= reach; da++) for (let dp = -reach; dp <= reach; dp++) {
                const a = Math.max(0, Math.min(180, c.a + da * stp)), p = Math.max(5, Math.min(100, c.p + dp * stp));
                const s = score(a, p, best.ti);
                if (s < best.s) best = { s, a, p, ti: best.ti };
            }
        }
        const shake = level === 'easy' ? [6, 8] : level === 'normal' ? [2, 3] : [0, 0];
        const ja = shake[0] ? rint(st, 'brs', 2 * shake[0] + 1) - shake[0] : 0;
        const jp = shake[1] ? rint(st, 'brs', 2 * shake[1] + 1) - shake[1] : 0;
        // a healthy target gets the cluster now and then, a dug-in one the digger
        let weapon = 'shell';
        const roll = rint(st, 'brs', 10);
        const tv = st.units[best.ti];
        if (u.ammo.cluster > 0 && tv.hp > 40 && roll < 2) weapon = 'cluster';
        else if (u.ammo.digger > 0 && solidAt(mask, tv.x, tv.y - 20) && roll < 6) weapon = 'digger';
        return { angle: Math.max(0, Math.min(180, best.a + ja)), power: Math.max(5, Math.min(100, best.p + jp)), weapon, walk: 0 };
    }

    // a fingerprint of everything the rules care about
    function stateHash(st) {
        let h = hash(st.seed, st.shotNo);
        h = hash(h, st.rs); h = hash(h, st.wind + 99); h = hash(h, st.water); h = hash(h, st.turnUnit); h = hash(h, st.round);
        for (const u of st.units) { h = hash(h, u.x); h = hash(h, u.y + 999); h = hash(h, u.hp); h = hash(h, u.alive ? 1 : 0); }
        for (const c of st.craters) { h = hash(h, c[0]); h = hash(h, c[1]); h = hash(h, c[2]); }
        return h >>> 0;
    }
    // a match from JSON (a save, the wire) the rules can work with
    function valid(st) {
        try {
            if (!st || typeof st !== 'object' || !MAPS.includes(st.map) || !Array.isArray(st.seats) || st.seats.length < 2 || st.seats.length > 4) return false;
            if (!Array.isArray(st.units) || !st.units.length || st.units.length > 8 || !Array.isArray(st.craters) || st.craters.length > 4000) return false;
            if (!st.units.every(u => u && Number.isInteger(u.x) && Number.isInteger(u.y) && Number.isInteger(u.hp) && u.ammo && Number.isInteger(u.seat) && u.seat >= 0 && u.seat < st.seats.length)) return false;
            if (!st.craters.every(c => Array.isArray(c) && c.length === 3 && c.every(Number.isInteger) && c[2] > 0 && c[2] <= 40)) return false;
            if (!Number.isInteger(st.turnUnit) || !st.units[st.turnUnit] || !Number.isInteger(st.shotNo) || !Number.isInteger(st.water)) return false;
            if (!Number.isInteger(st.rs) || !Number.isInteger(st.brs) || !Number.isInteger(st.wind) || !Number.isInteger(st.startSeat)) return false;
            return true;
        } catch (e) { return false; }
    }

    const LOBZ_SIM = {
        W, H, WATER, FP, G, VMAX, MAX_WIND, UNIT_R, WALK_MAX, SUDDEN, MAX_ROUNDS, MAPS, LEVELS, WEAPONS, WEAPON_IDS, SIN,
        sinD, cosD, rnd, hash, heights, spans, carve, buildMask, solidAt, surface, maskHash,
        newMatch, unitsOf, seatAlive, aliveSeats, active, ammoOf, nextTurn, skip, walkPath, cleanInput, launch,
        fire, trace, botInput, stateHash, valid
    };
    root.LOBZ_SIM = LOBZ_SIM;
    if (typeof module === 'object' && module.exports) module.exports = LOBZ_SIM;
})(typeof window !== 'undefined' ? window : globalThis);

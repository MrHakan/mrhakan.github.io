// ===================================================================
// bowman 98: the rules, the flight of an arrow and the bot
//
// No page in here, so node runs it (.github/scripts/check-bowman.mjs).
// The window, the camera and the picture belong to bowman.js.
//
// Two archers stand on two hills of a 2400 px wide world, seat 0 on the
// left facing right, seat 1 on the right facing left. A turn is one arrow:
// an angle (tenths of a degree above the horizon, in the direction the
// archer faces, -30 to 90 degrees) and a power (per mille, 60 to 1000).
//
// Everything that decides anything is integer and fixed-step, so the host,
// the guest and node agree to the unit:
//   - positions are 1/256 px (FX), velocities are FX per step, a step is
//     1/60 s; gravity and the wind are whole FX per step per step
//   - the launch uses sinDeg/cosDeg below, a plain polynomial (only + * /,
//     which IEEE rounds the same everywhere), rounded to whole units
//   - the hills are smooth bumps rounded to whole px, made from a seed
// An arrow is tested every 2 px of its flight against the other archer's
// head (a circle), body and legs (boxes), then the ground. The shooter's
// own body never stops their arrow.
//
// The match is one plain object (rng state included), so it saves and goes
// over the wire as JSON: newMatch, shoot, advance. The bot solves the
// flight for a power at a few angles, then shakes its hand by its level.
// ===================================================================
(function (root) {
    'use strict';

    const FX = 256;                 // fixed point: 1 px = 256 units
    const WORLD = 2400;             // px
    const COL = 8;                  // px between terrain samples
    const NCOL = WORLD / COL + 1;
    const GRAV = 36;                // FX / step^2 (about 540 px/s^2)
    const VMAX = 5120;              // FX / step at full power (1200 px/s)
    const WIND_MAX = 8;             // wind is a whole number -8..8, FX / step^2
    const HP = 100;
    const DMG = { head: 60, body: 34, legs: 20 };
    const ANGLE_MIN = -300, ANGLE_MAX = 900;    // tenths of a degree
    const POWER_MIN = 60, POWER_MAX = 1000;     // per mille
    const MAX_STEPS = 1500;
    const ROUND_SHOTS = 60;         // a round with no kill after this many arrows goes on hp
    const LEVELS = ['easy', 'normal', 'hard'];
    const BESTS = [1, 3, 5];
    // the archer, in px above and beside the feet
    const BODY = {
        headY: 54, headR: 8,
        bodyW: 6, bodyLo: 24, bodyHi: 46,
        legW: 9, legHi: 24,
        handX: 10, handY: 42
    };

    // mulberry32. `o[k]` carries the state so a saved match carries it too.
    function nextRand(o, k) {
        o[k] = (o[k] + 0x6D2B79F5) >>> 0;
        let t = o[k];
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function makeRng(seed) {
        if (typeof seed === 'function') return seed;
        const o = { s: (seed >>> 0) || 1 };
        return () => nextRand(o, 's');
    }
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

    // sine and cosine of tenths of a degree, by Taylor series on |x| <= pi/2.
    // Math.sin may differ in the last bit between engines; this cannot.
    const PI = 3.141592653589793;
    function sinRad(x) {
        const x2 = x * x;
        let term = x, sum = x;
        for (let n = 1; n <= 7; n++) { term *= -x2 / ((2 * n) * (2 * n + 1)); sum += term; }
        return sum;
    }
    function cosRad(x) {
        const x2 = x * x;
        let term = 1, sum = 1;
        for (let n = 1; n <= 8; n++) { term *= -x2 / ((2 * n - 1) * (2 * n)); sum += term; }
        return sum;
    }
    const sinDeg = a => sinRad(a / 10 * PI / 180);
    const cosDeg = a => cosRad(a / 10 * PI / 180);

    // ---------------------------------------------------------------
    // the hills: a few smooth bumps from a seed, rounded to whole px
    // ---------------------------------------------------------------
    const bump = (x, c, w, h) => { const t = (x - c) / w; return t > -1 && t < 1 ? h * (1 - t * t) * (1 - t * t) : 0; };
    const cache = new Map();
    function terrainOf(ts) {
        const hit = cache.get(ts);
        if (hit) return hit;
        const r = makeRng(ts);
        const base = 70 + r() * 60;
        const snap = x => COL * Math.round(x / COL);
        const xa = snap(200 + r() * 160), xb = snap(WORLD - 200 - r() * 160);
        const ha = 110 + r() * 200, hb = 110 + r() * 200;
        const wa = 240 + r() * 160, wb = 240 + r() * 160;
        const xm = (xa + xb) / 2 + (r() - 0.5) * 360, hm = r() * 250 - 40, wm = 180 + r() * 260;
        const bumps = [[xa, wa, ha], [xb, wb, hb], [xm, wm, hm]];
        for (let i = 0; i < 3; i++) bumps.push([xa + wa * 0.7 + r() * (xb - xa - wa * 0.7 - wb * 0.7), 60 + r() * 90, (r() - 0.4) * 70]);
        const h = new Int32Array(NCOL);
        for (let i = 0; i < NCOL; i++) {
            const x = i * COL;
            let y = base;
            for (let k = 0; k < bumps.length; k++) y += bump(x, bumps[k][0], bumps[k][1], bumps[k][2]);
            h[i] = Math.round(Math.max(20, y)) * FX;
        }
        const t = { ts, h, feet: [[xa * FX, h[xa / COL]], [xb * FX, h[xb / COL]]] };
        if (cache.size > 24) cache.clear();
        cache.set(ts, t);
        return t;
    }
    // ground height (FX) under x (FX): straight lines between the samples
    function groundAt(t, x) {
        const span = COL * FX;
        const i = Math.floor(x / span);
        if (i < 0) return t.h[0];
        if (i >= NCOL - 1) return t.h[NCOL - 1];
        const r = x - i * span;
        return t.h[i] + Math.trunc((t.h[i + 1] - t.h[i]) * r / span);
    }

    // ---------------------------------------------------------------
    // where an arrow goes
    // ---------------------------------------------------------------
    const dirOf = seat => (seat === 0 ? 1 : -1);
    function launch(seat, angle, power) {
        const v = Math.round(power * VMAX / 1000);
        return { vx: dirOf(seat) * Math.round(v * cosDeg(angle)), vy: Math.round(v * sinDeg(angle)) };
    }
    function handOf(t, seat) {
        const f = t.feet[seat];
        return [f[0] + dirOf(seat) * BODY.handX * FX, f[1] + BODY.handY * FX];
    }
    // which part of the archer standing at feet f a point is in, or null
    function zoneAt(f, qx, qy) {
        const dx = qx - f[0], dy = qy - f[1];
        if (dx > 20 * FX || dx < -20 * FX || dy < 0 || dy > 64 * FX) return null;
        const hy = dy - BODY.headY * FX, hr = BODY.headR * FX;
        if (dx * dx + hy * hy <= hr * hr) return 'head';
        const adx = dx < 0 ? -dx : dx;
        if (adx <= BODY.bodyW * FX && dy >= BODY.bodyLo * FX && dy <= BODY.bodyHi * FX) return 'body';
        if (adx <= BODY.legW * FX && dy < BODY.legHi * FX) return 'legs';
        return null;
    }
    // A flight, a step at a time: the window draws it frame by frame and
    // shoot() runs it to the end, through the very same code.
    function Flight(t, seat, angle, power, wind) {
        const h = handOf(t, seat), v = launch(seat, angle, power);
        this.t = t; this.seat = seat; this.foe = t.feet[1 - seat];
        this.x = h[0]; this.y = h[1]; this.vx = v.vx; this.vy = v.vy; this.ax = wind | 0;
        this.steps = 0; this.kind = null;
    }
    Flight.prototype.step = function () {
        if (this.kind) return this.kind;
        const px = this.x, py = this.y;
        this.vx += this.ax; this.vy -= GRAV;
        const nx = px + this.vx, ny = py + this.vy;
        this.steps++;
        const dx = nx - px, dy = ny - py;
        const n = Math.max(1, Math.ceil(Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy) / (2 * FX)));
        const t = this.t, f = this.foe;
        const near = Math.min(px, nx) < f[0] + 24 * FX && Math.max(px, nx) > f[0] - 24 * FX;
        for (let i = 1; i <= n; i++) {
            const qx = px + Math.trunc(dx * i / n), qy = py + Math.trunc(dy * i / n);
            const z = near ? zoneAt(f, qx, qy) : null;
            if (z) { this.x = qx; this.y = qy; this.kind = z; return z; }
            if (qy <= groundAt(t, qx)) { this.x = qx; this.y = qy; this.kind = 'ground'; return 'ground'; }
        }
        this.x = nx; this.y = ny;
        if (nx < -400 * FX || nx > (WORLD + 400) * FX || ny < -400 * FX || this.steps >= MAX_STEPS) this.kind = 'off';
        return this.kind;
    };
    Flight.prototype.run = function () { while (!this.kind) this.step(); return this.result(); };
    Flight.prototype.result = function () {
        return { kind: this.kind, x: this.x, y: this.y, vx: this.vx, vy: this.vy, steps: this.steps };
    };
    function flight(M, seat, angle, power, wind) {
        return new Flight(terrainOf(M.ts), seat, angle, power, wind === undefined ? M.wind : wind);
    }
    const legalShot = (a, p) => Number.isInteger(a) && Number.isInteger(p) && a >= ANGLE_MIN && a <= ANGLE_MAX && p >= POWER_MIN && p <= POWER_MAX;

    // ---------------------------------------------------------------
    // the match
    // ---------------------------------------------------------------
    function newMatch(o) {
        o = o || {};
        const best = BESTS.includes(+o.best) ? +o.best : 3;
        const M = {
            v: 0, seed: (o.seed >>> 0) || 1, rs: (o.seed >>> 0) || 1, best, need: (best + 1) / 2,
            round: 0, wins: [0, 0], hp: [HP, HP], first: 0, turn: 0, phase: 'aim', wind: 0, ts: 1,
            arrows: [], last: null, shots: 0, rshots: 0, roundWinner: -1, winner: -1,
            tally: [{ shots: 0, head: 0, body: 0, legs: 0 }, { shots: 0, head: 0, body: 0, legs: 0 }]
        };
        M.first = nextRand(M, 'rs') < 0.5 ? 1 : 0;     // flipped back by the first startRound
        startRound(M);
        return M;
    }
    function startRound(M) {
        M.round++;
        M.ts = (Math.floor(nextRand(M, 'rs') * 4294967295) >>> 0) || 7;
        M.hp = [HP, HP];
        M.arrows = [];
        M.first = 1 - M.first;
        M.turn = M.first;
        M.wind = Math.floor(nextRand(M, 'rs') * 13) - 6;
        M.rshots = 0;
        M.roundWinner = -1;
        M.phase = 'aim';
    }
    // one arrow: refuses out of turn and out of range, else returns what it hit
    function shoot(M, seat, angle, power) {
        if (!M || M.phase !== 'aim') return { error: 'not aiming' };
        if (seat !== M.turn) return { error: 'not your turn' };
        if (!legalShot(angle, power)) return { error: 'bad shot' };
        const wind = M.wind;
        const r = flight(M, seat, angle, power, wind).run();
        const foe = 1 - seat;
        const dmg = DMG[r.kind] || 0;
        M.tally[seat].shots++;
        if (dmg) { M.hp[foe] = Math.max(0, M.hp[foe] - dmg); M.tally[seat][r.kind]++; }
        if (r.kind !== 'off') {
            const f = terrainOf(M.ts).feet[foe];
            M.arrows.push(dmg ? { on: foe, x: r.x - f[0], y: r.y - f[1], vx: r.vx, vy: r.vy } : { on: -1, x: r.x, y: r.y, vx: r.vx, vy: r.vy });
            if (M.arrows.length > 48) M.arrows.shift();
        }
        M.last = { n: M.shots, seat, a: angle, p: power, wind, kind: r.kind, x: r.x, y: r.y, dmg, steps: r.steps };
        M.shots++;
        M.rshots++;
        M.v++;
        let won = -1;
        if (M.hp[foe] <= 0) won = seat;
        else if (M.rshots >= ROUND_SHOTS) won = M.hp[0] > M.hp[1] ? 0 : M.hp[1] > M.hp[0] ? 1 : 1 - M.first;
        if (won >= 0) {
            M.roundWinner = won;
            M.wins[won]++;
            if (M.wins[won] >= M.need) { M.winner = won; M.phase = 'over'; }
            else M.phase = 'round';
        } else {
            M.turn = foe;
            M.wind = clamp(M.wind + Math.floor(nextRand(M, 'rs') * 5) - 2, -WIND_MAX, WIND_MAX);
        }
        return { result: M.last, roundOver: won >= 0, matchOver: M.phase === 'over' };
    }
    // after a round's last arrow: the next round, on new hills
    function advance(M) {
        if (!M || M.phase !== 'round') return false;
        startRound(M);
        M.v++;
        return true;
    }

    // a snapshot from the wire is the right shape before anything reads it
    function validSnapshot(s) {
        const int = v => Number.isInteger(v);
        const pair = (a, f) => Array.isArray(a) && a.length === 2 && a.every(f);
        if (!s || typeof s !== 'object') return false;
        if (!int(s.v) || !int(s.ts) || !int(s.round) || !int(s.shots) || !int(s.rshots) || !int(s.wind)) return false;
        if (!BESTS.includes(s.best) || s.need !== (s.best + 1) / 2) return false;
        if (!['aim', 'round', 'over'].includes(s.phase) || (s.turn !== 0 && s.turn !== 1) || (s.first !== 0 && s.first !== 1)) return false;
        if (!pair(s.hp, v => int(v) && v >= 0 && v <= HP) || !pair(s.wins, v => int(v) && v >= 0 && v <= s.need)) return false;
        if (Math.abs(s.wind) > WIND_MAX || !Array.isArray(s.arrows) || s.arrows.length > 48) return false;
        if (!s.arrows.every(a => a && (a.on === -1 || a.on === 0 || a.on === 1) && [a.x, a.y, a.vx, a.vy].every(int))) return false;
        if (s.last !== null && !(s.last && int(s.last.n) && (s.last.seat === 0 || s.last.seat === 1) && legalShot(s.last.a, s.last.p) && int(s.last.wind) && typeof s.last.kind === 'string')) return false;
        if (!pair(s.tally, t => t && int(t.shots) && int(t.head) && int(t.body) && int(t.legs))) return false;
        return true;
    }

    // ---------------------------------------------------------------
    // the bot: find the power that puts the arrow on the target at a few
    // angles, keep the first the hills do not block, then miss a bit
    // ---------------------------------------------------------------
    // the arrow's height (FX) as it passes x = tx, or -Infinity when it
    // never gets there (the ground, or out of puff)
    function heightAt(t, seat, angle, power, wind, tx) {
        const h = handOf(t, seat), v = launch(seat, angle, power), d = dirOf(seat);
        let x = h[0], y = h[1], vx = v.vx, vy = v.vy;
        for (let s = 0; s < MAX_STEPS; s++) {
            const px = x, py = y;
            vx += wind; vy -= GRAV; x += vx; y += vy;
            if ((x - tx) * d >= 0) return py + (y - py) * (tx - px) / (x - px || 1);
            if (y <= groundAt(t, x)) return -Infinity;
            if (vx * d <= 0 && s > 2) return -Infinity;
        }
        return -Infinity;
    }
    const ANGLES = [450, 380, 520, 320, 580, 260, 640, 700, 200, 760, 820];
    // the shot that hits dead on: { a, p }, or null if nothing reaches
    function solve(M, seat, head) {
        const t = terrainOf(M.ts), f = t.feet[1 - seat];
        const ty = f[1] + (head ? BODY.headY : 36) * FX, tx = f[0];
        for (let k = 0; k < ANGLES.length; k++) {
            const a = ANGLES[k];
            if (heightAt(t, seat, a, POWER_MAX, M.wind, tx) < ty) continue;
            let lo = POWER_MIN, hi = POWER_MAX;
            while (hi - lo > 1) {
                const mid = (lo + hi) >> 1;
                if (heightAt(t, seat, a, mid, M.wind, tx) < ty) lo = mid; else hi = mid;
            }
            for (const p of [hi, lo]) {
                const r = new Flight(t, seat, a, p, M.wind).run();
                if (DMG[r.kind]) return { a, p };
            }
        }
        return null;
    }
    // how shaky each bot's hand is: angle in tenths of a degree, power per mille
    const SHAKE = { easy: { a: 28, p: 34, head: 0 }, normal: { a: 13, p: 15, head: 0.1 }, hard: { a: 5, p: 6, head: 0.3 } };
    function botAim(M, seat, level, rand) {
        const sh = SHAKE[level] || SHAKE.normal;
        const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.7320508;
        const head = rand() < sh.head;
        const s = solve(M, seat, head) || solve(M, seat, false) || { a: 450, p: 1000 };
        return {
            a: clamp(Math.round(s.a + gauss() * sh.a), ANGLE_MIN, ANGLE_MAX),
            p: clamp(Math.round(s.p + gauss() * sh.p), POWER_MIN, POWER_MAX)
        };
    }
    // a whole bot-against-bot match, for the tests and the preview
    function playBots(seed, levels, best) {
        const M = newMatch({ seed, best });
        const o = { bs: (seed ^ 0x9E3779B9) >>> 0 || 3 };
        const rand = () => nextRand(o, 'bs');
        let guard = 0;
        while (M.phase !== 'over' && guard++ < 2000) {
            if (M.phase === 'round') { advance(M); continue; }
            const b = botAim(M, M.turn, levels[M.turn], rand);
            shoot(M, M.turn, b.a, b.p);
        }
        return M;
    }

    const api = {
        FX, WORLD, COL, NCOL, GRAV, VMAX, WIND_MAX, HP, DMG, BODY, LEVELS, BESTS, SHAKE,
        ANGLE_MIN, ANGLE_MAX, POWER_MIN, POWER_MAX, MAX_STEPS, ROUND_SHOTS,
        makeRng, nextRand, sinDeg, cosDeg, terrainOf, groundAt, launch, handOf, zoneAt, dirOf,
        Flight, flight, legalShot, newMatch, shoot, advance, validSnapshot,
        heightAt, solve, botAim, playBots
    };
    root.BOWMAN_SIM = api;
})(typeof window !== 'undefined' ? window : globalThis);

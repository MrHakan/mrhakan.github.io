// ===================================================================
// bombz 98 - the rules, the bots and the wire. No page in here, so node
// runs it (.github/scripts/check-bombz.mjs) exactly as a browser does.
//
// The arena is 15 by 13 cells: a border, a pillar on every other cell, soft
// crates on most of the rest and a clear corner for each of four players.
// Everything is integers. A cell is U = 120 units across, a player stands
// at a point and is in the cell that point is in, and the rules step 30
// times a second whatever the screen does, so the host, a guest and the
// check all agree to the unit.
//
// A bomb sits on its cell for FUSE steps and then throws flame out in a
// cross, as far as its owner's fire, stopped by pillars, crates (which it
// breaks) and items (which it burns). Flame that reaches another bomb sets
// it off in the same step: that is a chain. A broken crate may leave a
// power-up behind it: one more bomb, more fire, more speed, the kick and the
// remote. After two minutes the walls close in (sudden death), and the last
// one standing takes the round. First to 3 (or 5) round wins takes the match.
// ===================================================================
(function (root) {
    'use strict';

    const { min, max, abs, ceil } = Math;
    const W = 15, H = 13, N = W * H, U = 120, HALF = U / 2;
    // the rules' revision: a host and a guest on different ones turn each other down
    const REV = 1;
    const TICK = 30;
    const FUSE = 75, FLAME = 15, REMOTE_FUSE = 300, SLIDE_T = 3;
    const COUNT = 90, SETTLE = 30, END = 90;
    const SD_AT = 120 * TICK, SD_EVERY = 6;
    const SPEED = [12, 15, 18, 21, 24];
    const MAX_BOMBS = 8, MAX_FIRE = 8, MAX_SPEED = SPEED.length - 1;
    const CORNER = 30;
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
    const PHASES = ['count', 'play', 'end', 'over'];
    // cells: 0 floor, 1 pillar, 2 crate, 3 a crate on fire, 4 a sudden death block
    const FLOOR = 0, PILLAR = 1, CRATE = 2, BURNING = 3, BLOCK = 4;
    // items: 1 bomb, 2 fire, 3 speed, 4 kick, 5 remote
    const ITEMS = [null, 'bomb', 'fire', 'speed', 'kick', 'remote'];
    const ITEM_ODDS = [0, 30, 30, 18, 11, 11];
    const CRATE_DENSITY = 0.72, ITEM_CHANCE = 0.36;
    const SAFE = 9999, WALL_GAP = 150;
    const SPAWNS = [[1, 1], [W - 2, H - 2], [W - 2, 1], [1, H - 2]];
    const LEVELS = ['easy', 'normal', 'hard'];
    const BOT_NAMES = ['tick', 'tock', 'cog', 'sprocket', 'pinion', 'ratchet', 'bezel', 'mainspring', 'click', 'jewel'];

    // a small seeded generator, so the same seed is the same arena and the same bot
    function rng(seed) {
        let a = (seed >>> 0) || 1;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const idx = (x, y) => y * W + x;
    const cellX = c => c % W, cellY = c => (c / W) | 0;
    const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const mid = v => (((v / U) | 0) * U) + HALF;
    const cellOf = p => idx((p.x / U) | 0, (p.y / U) | 0);

    // ---------------------------------------------------------------
    // a match and its rounds
    // ---------------------------------------------------------------
    function newMatch(o) {
        const seats = (o.seats || []).slice(0, 4).map(p => ({ id: String(p.id), name: String(p.name || 'player').slice(0, 16), bot: p.bot || null, on: true, human: !p.bot }));
        const s = {
            seed: o.seed >>> 0, n: seats.length, seats,
            target: +o.rounds === 5 ? 5 : 3,
            sdAt: Number.isFinite(o.sdAt) ? o.sdAt : SD_AT,
            puppet: !!o.puppet, quiet: !!o.quiet,
            round: 0, wins: seats.map(() => 0), lastWinner: -1,
            phase: 'count', phaseT: 0, tick: 0, roundT: 0, settle: -1,
            grid: new Uint8Array(N), items: new Uint8Array(N), hidden: new Uint8Array(N),
            flames: new Uint8Array(N), fshape: new Uint8Array(N), fown: new Int8Array(N),
            bombs: [], nextBomb: 1, players: [], events: [], gridV: 0, gridAt: 0, bombV: 0,
            sd: 0, sdOrder: [], sdRank: new Int16Array(N),
            stats: { rounds: 0, bombs: 0, self: 0, kills: 0, chains: 0, items: 0, kicks: 0, drops: 0, crushed: 0, crates: 0, draws: 0, detonated: 0 }
        };
        newRound(s);
        return s;
    }
    function emit(s, ev) { if (!s.quiet) { s.events.push(ev); if (s.events.length > 200) s.events.splice(0, s.events.length - 200); } }
    function newRound(s) {
        s.round++;
        s.phase = 'count'; s.phaseT = 0; s.roundT = 0; s.settle = -1; s.sd = 0;
        s.bombs = []; s.bombV++;
        s.flames.fill(0); s.fshape.fill(0); s.fown.fill(-1); s.items.fill(0); s.hidden.fill(0);
        const r = rng((s.seed ^ Math.imul(s.round, 0x9E3779B1)) >>> 0);
        const g = s.grid;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
            g[idx(x, y)] = edge || (x % 2 === 0 && y % 2 === 0) ? PILLAR : FLOOR;
        }
        // each corner and the two cells beside it stay clear
        const clear = new Set();
        for (const [x, y] of SPAWNS) {
            clear.add(idx(x, y));
            clear.add(idx(x + (x === 1 ? 1 : -1), y)); clear.add(idx(x, y + (y === 1 ? 1 : -1)));
        }
        for (let c = 0; c < N; c++) {
            if (g[c] !== FLOOR || clear.has(c)) continue;
            if (r() < CRATE_DENSITY) {
                g[c] = CRATE;
                if (r() < ITEM_CHANCE) {
                    let k = r() * 100, it = 1;
                    while (it < 5 && k >= ITEM_ODDS[it]) { k -= ITEM_ODDS[it]; it++; }
                    s.hidden[c] = it;
                }
            }
        }
        s.players = s.seats.map((p, i) => {
            const [x, y] = SPAWNS[i];
            return {
                i, x: x * U + HALF, y: y * U + HALF, dir: 1, moving: false, alive: true,
                bombs: 1, fire: 2, speed: 0, kick: false, remote: false, placed: 0,
                held: -1, want: 0, det: 0, deadT: 0, by: -1, poseT: 0, rj: 0, walk: 0, remoteSeat: false
            };
        });
        // the walls close in from the outside, round and round
        const order = [];
        let x0 = 1, y0 = 1, x1 = W - 2, y1 = H - 2;
        while (x0 <= x1 && y0 <= y1) {
            for (let x = x0; x <= x1; x++) order.push(idx(x, y0));
            for (let y = y0 + 1; y <= y1; y++) order.push(idx(x1, y));
            if (y1 > y0) for (let x = x1 - 1; x >= x0; x--) order.push(idx(x, y1));
            if (x1 > x0) for (let y = y1 - 1; y > y0; y--) order.push(idx(x0, y));
            x0++; y0++; x1--; y1--;
        }
        s.sdOrder = order.filter(c => g[c] !== PILLAR);
        s.sdRank.fill(-1);
        s.sdOrder.forEach((c, k) => { s.sdRank[c] = k; });
        s.gridV++; s.gridAt = s.tick;
        emit(s, { e: 'round', r: s.round });
    }

    // ---------------------------------------------------------------
    // walking
    // ---------------------------------------------------------------
    function bombAt(s, c) {
        for (let k = 0; k < s.bombs.length; k++) if (s.bombs[k].c === c) return s.bombs[k];
        return null;
    }
    function passable(s, c) { return s.grid[c] === FLOOR && !bombAt(s, c); }
    // One step of walking one way. A player keeps to the middle of a lane: going
    // along a row, it is pulled to the row's middle first, and a player a bit past
    // a corner is slid round it, which is what makes the corners easy to take.
    // The bomb you are standing on never stops you: only the cell ahead counts.
    function movePlayer(s, i, d) {
        const p = s.players[i];
        if (!p || !p.alive) return;
        if (!(d >= 0 && d <= 3)) { p.moving = false; return; }
        p.dir = d; p.moving = true;
        let left = SPEED[p.speed];
        const cx = (p.x / U) | 0, cy = (p.y / U) | 0;
        const horiz = DX[d] !== 0, sgn = horiz ? DX[d] : DY[d];
        let along = horiz ? p.x : p.y, perp = horiz ? p.y : p.x;
        const ca = (horiz ? cx : cy) * U + HALF, cp = (horiz ? cy : cx) * U + HALF;
        const ahead = idx(cx + DX[d], cy + DY[d]);
        const off = cp - perp;
        if (passable(s, ahead)) {
            if (off !== 0) { const m = min(left, abs(off)); perp += off > 0 ? m : -m; left -= m; }
            along += sgn * left;
        } else {
            const toMid = (ca - along) * sgn;
            if (toMid > 0) { const m = min(left, toMid); along += sgn * m; left -= m; }
            if (left > 0 && abs(off) >= CORNER) {
                // round the corner, if the next lane over is open that way
                const side = off < 0 ? 1 : -1;
                const sx = horiz ? cx : cx + side, sy = horiz ? cy + side : cy;
                const lane = (horiz ? sy : sx) * U + HALF;
                if (inside(sx, sy) && passable(s, idx(sx, sy)) && passable(s, idx(sx + DX[d], sy + DY[d]))) perp += side * min(left, abs(lane - perp));
            } else if (p.kick && toMid <= 0 && abs(off) <= 8) tryKick(s, i, d);
        }
        if (horiz) { p.x = along; p.y = perp; } else { p.y = along; p.x = perp; }
        p.walk++;
    }
    function playerIn(s, c) {
        for (const p of s.players) if (p.alive && cellOf(p) === c) return p;
        return null;
    }
    // a player with the kick walking into a bomb sends it sliding
    function tryKick(s, i, d) {
        const p = s.players[i];
        if (!p || !p.alive || !p.kick || !(d >= 0 && d <= 3)) return false;
        const ahead = cellOf(p) + DX[d] + DY[d] * W;
        const b = bombAt(s, ahead);
        if (!b || b.slide >= 0) return false;
        const next = ahead + DX[d] + DY[d] * W;
        if (s.grid[next] !== FLOOR || bombAt(s, next) || playerIn(s, next)) return false;
        b.slide = d; b.st = 0; b.pc = b.c; s.bombV++;
        s.stats.kicks++;
        emit(s, { e: 'kick', i, c: b.c });
        return true;
    }
    // A guest walks on its own screen and says where it got to. The host takes
    // it if a player could have walked there since the last one: through open
    // floor, no faster than the fastest boots, and not into a bomb.
    function pose(s, i, x, y) {
        const p = s.players[i];
        if (!p || !p.alive || s.phase !== 'play') return false;
        x = Math.round(+x); y = Math.round(+y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < U || y < U || x >= (W - 1) * U || y >= (H - 1) * U) { p.rj++; return false; }
        const dt = min(45, max(1, s.tick - p.poseT));
        const far = abs(x - p.x) + abs(y - p.y);
        const from = cellOf(p), to = idx((x / U) | 0, (y / U) | 0);
        const ok = far <= SPEED[MAX_SPEED] * dt + HALF && (to === from || lane(s, from, to));
        if (!ok) { p.rj++; return false; }
        p.moving = far > 0;
        if (far > 0) { p.walk++; if (abs(x - p.x) > abs(y - p.y)) p.dir = x > p.x ? 0 : 2; else p.dir = y > p.y ? 1 : 3; }
        p.x = x; p.y = y; p.poseT = s.tick;
        return true;
    }
    // open floor from one cell to another, along x then y or y then x
    function lane(s, a, b) {
        const ax = cellX(a), ay = cellY(a), bx = cellX(b), by = cellY(b);
        const walk = xFirst => {
            let x = ax, y = ay;
            while (x !== bx || y !== by) {
                if (xFirst ? x !== bx : y === by) x += bx > x ? 1 : -1; else y += by > y ? 1 : -1;
                const c = idx(x, y);
                if (s.grid[c] !== FLOOR || bombAt(s, c)) return false;
            }
            return true;
        };
        return walk(true) || walk(false);
    }

    // ---------------------------------------------------------------
    // bombs and flame
    // ---------------------------------------------------------------
    function placeBomb(s, i) {
        const p = s.players[i];
        if (!p || !p.alive || p.placed >= p.bombs) return null;
        const c = cellOf(p);
        if (s.grid[c] !== FLOOR || bombAt(s, c)) return null;
        const b = { id: s.nextBomb++, o: i, c, pc: c, fuse: p.remote ? REMOTE_FUSE : FUSE, range: p.fire, remote: p.remote, slide: -1, st: 0, by: -1 };
        s.bombs.push(b);
        p.placed++; s.bombV++;
        s.stats.bombs++;
        emit(s, { e: 'place', i, c });
        return b;
    }
    // the remote sets off your oldest remote bomb
    function detonate(s, i) {
        let first = null;
        for (const b of s.bombs) if (b.o === i && b.remote && b.fuse > 1 && (!first || b.id < first.id)) first = b;
        if (!first) return false;
        first.fuse = 1;
        s.stats.detonated++;
        return true;
    }
    // Where a bomb's flame goes: pairs of [cell, shape]. Shape bits 1 2 4 8 are
    // the flame going on east, south, west, north of the cell, 16 the middle and
    // 32 a crate catching.
    function blastCells(s, c, range, out) {
        out.length = 0;
        out.push(c, 16);
        for (let d = 0; d < 4; d++) {
            let x = cellX(c), y = cellY(c);
            for (let k = 1; k <= range; k++) {
                x += DX[d]; y += DY[d];
                const n = idx(x, y), g = s.grid[n];
                if (g === PILLAR || g === BLOCK) break;
                const stop = g === CRATE || g === BURNING || s.items[n] > 0;
                out.push(n, (1 << ((d + 2) & 3)) | (k < range && !stop ? 1 << d : 0) | (g === CRATE || g === BURNING ? 32 : 0));
                if (stop) break;
            }
        }
        return out;
    }
    const scratch = [];
    function explodeQueue(s, first) {
        const q = first.slice().sort((a, b) => a.id - b.id);
        while (q.length) {
            const b = q.shift();
            const k = s.bombs.indexOf(b);
            if (k < 0) continue;
            s.bombs.splice(k, 1);
            s.bombV++;
            const p = s.players[b.o];
            if (p) p.placed = max(0, p.placed - 1);
            if (b.by >= 0) s.stats.chains++;
            emit(s, { e: 'boom', c: b.c, o: b.o, chain: b.by >= 0 });
            const cells = blastCells(s, b.c, b.range, scratch);
            for (let j = 0; j < cells.length; j += 2) {
                const n = cells[j], sh = cells[j + 1];
                if (!s.flames[n]) s.fshape[n] = 0;
                s.flames[n] = FLAME;
                s.fshape[n] |= sh;
                // a bomb somebody else set off is theirs
                s.fown[n] = b.by >= 0 ? b.by : b.o;
                const g = s.grid[n];
                if (g === CRATE) {
                    s.grid[n] = BURNING; s.gridV++; s.gridAt = s.tick;
                    s.stats.crates++;
                    emit(s, { e: 'crate', c: n });
                } else if (g === FLOOR && s.items[n]) {
                    s.items[n] = 0; s.gridV++; s.gridAt = s.tick;
                    emit(s, { e: 'burn', c: n });
                }
                const hit = j ? bombAt(s, n) : null;
                if (hit && q.indexOf(hit) < 0) { hit.by = b.by >= 0 ? b.by : b.o; q.push(hit); q.sort((a, z) => a.id - z.id); }
            }
        }
    }
    function burnOut(s) {
        for (let c = 0; c < N; c++) {
            if (!s.flames[c]) continue;
            if (--s.flames[c] === 0) {
                s.fshape[c] = 0;
                if (s.grid[c] === BURNING) {
                    s.grid[c] = FLOOR; s.items[c] = s.hidden[c]; s.hidden[c] = 0;
                    s.gridV++; s.gridAt = s.tick;
                }
            }
        }
    }
    function slideBombs(s) {
        for (const b of s.bombs) {
            if (b.slide < 0) continue;
            if (++b.st < SLIDE_T) continue;
            b.st = 0;
            const next = b.c + DX[b.slide] + DY[b.slide] * W;
            if (s.grid[next] === FLOOR && !bombAt(s, next) && !playerIn(s, next)) { b.pc = b.c; b.c = next; }
            else { b.slide = -1; b.pc = b.c; }
            s.bombV++;
        }
    }

    // ---------------------------------------------------------------
    // a step: a thirtieth of a second
    // ---------------------------------------------------------------
    function step(s) {
        s.tick++;
        if (s.phase === 'over') return;
        if (s.phase === 'count') {
            if (++s.phaseT >= COUNT) { s.phase = 'play'; s.phaseT = 0; emit(s, { e: 'go' }); }
            return;
        }
        if (s.phase === 'end') {
            if (++s.phaseT >= END) {
                if (s.lastWinner >= 0 && s.wins[s.lastWinner] >= s.target) { s.phase = 'over'; s.phaseT = 0; emit(s, { e: 'over', w: s.lastWinner }); }
                else newRound(s);
            }
            return;
        }
        s.roundT++;
        // what everybody does, in seat order
        for (const p of s.players) {
            if (!p.alive) { p.want = 0; p.det = 0; continue; }
            if (p.held >= 0) movePlayer(s, p.i, p.held);
            else if (!p.remoteSeat) p.moving = false;
            if (p.want > 0) placeBomb(s, p.i);
            p.want = 0;
            if (p.det > 0) detonate(s, p.i);
            p.det = 0;
        }
        slideBombs(s);
        // old flame dies down first, then fuses run out and new flame goes up
        burnOut(s);
        const due = [];
        for (const b of s.bombs) {
            b.fuse--;
            if (b.fuse <= 0 || s.flames[b.c]) due.push(b);
        }
        if (due.length) explodeQueue(s, due);
        // flame takes whoever is in it
        for (const p of s.players) {
            if (!p.alive) continue;
            const c = cellOf(p);
            if (s.flames[c] && s.grid[c] !== BURNING) kill(s, p, s.fown[c]);
        }
        // power-ups
        for (const p of s.players) {
            if (!p.alive) continue;
            const c = cellOf(p), it = s.items[c];
            if (!it || s.flames[c]) continue;
            s.items[c] = 0; s.gridV++; s.gridAt = s.tick;
            if (it === 1) p.bombs = min(MAX_BOMBS, p.bombs + 1);
            else if (it === 2) p.fire = min(MAX_FIRE, p.fire + 1);
            else if (it === 3) p.speed = min(MAX_SPEED, p.speed + 1);
            else if (it === 4) p.kick = true;
            else if (it === 5) p.remote = true;
            s.stats.items++;
            emit(s, { e: 'item', i: p.i, k: it, c });
        }
        // sudden death: a block a fifth of a second, from the outside in, for as
        // long as there are two to choose between
        let standing = 0;
        for (const p of s.players) if (p.alive) standing++;
        if (standing > 1 && s.roundT >= s.sdAt && s.sd < s.sdOrder.length && (s.roundT - s.sdAt) % SD_EVERY === 0) {
            if (s.roundT === s.sdAt) emit(s, { e: 'sudden' });
            const c = s.sdOrder[s.sd++];
            s.grid[c] = BLOCK; s.items[c] = 0; s.hidden[c] = 0; s.flames[c] = 0; s.fshape[c] = 0;
            const b = bombAt(s, c);
            if (b) { s.bombs.splice(s.bombs.indexOf(b), 1); s.bombV++; if (s.players[b.o]) s.players[b.o].placed = max(0, s.players[b.o].placed - 1); }
            s.gridV++; s.gridAt = s.tick;
            s.stats.drops++;
            emit(s, { e: 'drop', c });
            for (const p of s.players) if (p.alive && cellOf(p) === c) { s.stats.crushed++; kill(s, p, -2); }
        }
        // the end of the round: one left (or none), and a moment to be sure
        let alive = 0, last = -1;
        for (const p of s.players) if (p.alive) { alive++; last = p.i; }
        if (alive <= 1 && s.settle < 0) s.settle = SETTLE;
        if (s.settle >= 0 && --s.settle <= 0) {
            const w = alive === 1 ? last : -1;
            s.lastWinner = w;
            if (w >= 0) s.wins[w]++; else s.stats.draws++;
            s.stats.rounds++;
            s.phase = 'end'; s.phaseT = 0; s.settle = -1;
            emit(s, { e: 'end', w });
        }
    }
    function kill(s, p, by) {
        p.alive = false; p.moving = false; p.deadT = s.tick; p.by = by;
        if (by === p.i) s.stats.self++; else if (by >= 0) s.stats.kills++;
        emit(s, { e: 'die', i: p.i, by });
    }

    // ---------------------------------------------------------------
    // seats
    // ---------------------------------------------------------------
    function seatOn(s, i, on, id, name) {
        const p = s.seats[i];
        if (!p) return;
        if (on) { p.on = true; p.human = true; p.bot = null; if (id) p.id = String(id); if (name) p.name = String(name).slice(0, 16); }
        else { p.on = false; if (p.human) p.bot = p.bot || 'normal'; }
    }
    function humansLeft(s) { return s.players.some(p => p.alive && s.seats[p.i].on && !s.seats[p.i].bot); }

    // ---------------------------------------------------------------
    // the bots
    //
    // Everything a bot does starts from the danger map: for every cell, how
    // many steps until flame gets there, with every fuse, every chain and the
    // flame already burning in it. A bot in danger goes to the nearest cell
    // that is safe, along cells the flame reaches only after it has gone by.
    // A bot out of danger drops a bomb only where it can still get out of the
    // way of it (the same map, with that bomb in it), and otherwise walks to
    // whatever is worth most: a power-up, a spot next to crates, a player.
    // A hard bot also bombs a player when that bomb leaves them nowhere to go.
    // ---------------------------------------------------------------
    const LV = {
        easy: { every: 4, aggro: 0.35, hunt: 0.1, trap: false, margin: 8, noise: 14, remote: false, cool: 40 },
        normal: { every: 2, aggro: 0.75, hunt: 0.55, trap: false, margin: 5, noise: 6, remote: true, cool: 14 },
        hard: { every: 1, aggro: 0.75, hunt: 0.8, trap: true, margin: 5, noise: 2, remote: true, cool: 14, wary: true }
    };
    function newBot(level, seed) {
        const lv = LV[level] ? level : 'normal';
        return { level: lv, cfg: LV[lv], r: rng(seed), goal: -1, goalAt: -99, lastPlace: -99 };
    }
    // the danger map: steps until flame, SAFE if never. Cached per step and change.
    const bombsCopy = [], blastTmp = [];
    // `extra` is a bomb that is not there yet, `hot` one that goes off now.
    function danger(s, extra, forI, hot, extra2) {
        const cache = !extra && !hot && !extra2;
        if (cache && s._dT === s.tick && s._dV === s.bombV && s._dG === s.gridV && s._dI === forI) return s._D;
        const D = cache ? (s._D || (s._D = new Int16Array(N))) : new Int16Array(N);
        D.fill(SAFE);
        for (let c = 0; c < N; c++) if (s.flames[c] && s.grid[c] !== BURNING) D[c] = 0;
        bombsCopy.length = 0;
        for (const b of s.bombs) bombsCopy.push(b);
        if (extra) bombsCopy.push(extra);
        if (extra2) bombsCopy.push(extra2);
        const n = bombsCopy.length;
        if (n) {
            const et = new Int16Array(n);
            for (let k = 0; k < n; k++) {
                const b = bombsCopy[k];
                // somebody else's remote can go off early
                et[k] = b.remote && b.o !== forI ? min(b.fuse, 30) : b.fuse;
                if (D[b.c] === 0 || b === hot) et[k] = 0;
            }
            let changed = true, guard = n + 1;
            while (changed && guard--) {
                changed = false;
                for (let k = 0; k < n; k++) {
                    blastCells(s, bombsCopy[k].c, bombsCopy[k].range, blastTmp);
                    for (let j = 2; j < blastTmp.length; j += 2) {
                        for (let m = 0; m < n; m++) if (m !== k && bombsCopy[m].c === blastTmp[j] && et[m] > et[k]) { et[m] = et[k]; changed = true; }
                    }
                }
            }
            for (let k = 0; k < n; k++) {
                blastCells(s, bombsCopy[k].c, bombsCopy[k].range, blastTmp);
                for (let j = 0; j < blastTmp.length; j += 2) if (D[blastTmp[j]] > et[k]) D[blastTmp[j]] = et[k];
            }
        }
        if (cache) { s._dT = s.tick; s._dV = s.bombV; s._dG = s.gridV; s._dI = forI; }
        return D;
    }
    // steps until the walls of sudden death reach each cell (SAFE when far off)
    function wallTime(s) {
        if (s._wT === s.tick && s._wS === s.sd) return s._W;
        const T = s._W || (s._W = new Int16Array(N));
        T.fill(SAFE);
        const toSd = s.sdAt - s.roundT;
        if (toSd < 300) {
            for (let k = s.sd; k < s.sdOrder.length; k++) T[s.sdOrder[k]] = max(0, toSd) + (k - s.sd) * SD_EVERY;
        }
        s._wT = s.tick; s._wS = s.sd;
        return T;
    }
    // breadth first from a cell: steps to each cell, and where it came from
    const Q = new Int16Array(N);
    function search(s, start, stepT, ok, dist, from) {
        dist.fill(-1);
        let h = 0, t = 0;
        Q[t++] = start; dist[start] = 0; from[start] = -1;
        while (h < t) {
            const c = Q[h++];
            for (let d = 0; d < 4; d++) {
                const n = c + DX[d] + DY[d] * W;
                if (dist[n] >= 0 || s.grid[n] !== FLOOR || bombAt(s, n)) continue;
                if (!ok(n, (dist[c] + 1) * stepT)) continue;
                dist[n] = dist[c] + 1; from[n] = c;
                Q[t++] = n;
            }
        }
        return t;
    }
    const DIST = new Int16Array(N), FROM = new Int16Array(N), DIST2 = new Int16Array(N), FROM2 = new Int16Array(N);
    // The nearest safe cell, by a road the flame does not cut first. Safe is out
    // of every blast and a while yet from the walls; when the walls leave no such
    // cell, the one they reach last.
    function escape(s, p, D, margin, dist, from) {
        const start = cellOf(p);
        const stepT = ceil(U / SPEED[p.speed]);
        const half = ceil(stepT / 2);
        const ds = dist || DIST;
        const T = wallTime(s);
        search(s, start, stepT, (n, at) => D[n] > at + half + margin && T[n] > at + half, ds, from || FROM);
        let best = -1, bd = 1e9, late = -1, lt = -1e9;
        for (let c = 0; c < N; c++) {
            if (ds[c] < 0 || D[c] < SAFE) continue;
            if (T[c] > ds[c] * stepT + WALL_GAP) { if (ds[c] < bd) { bd = ds[c]; best = c; } }
            else {
                // the walls reach everywhere soon: the last cell they reach, but not
                // one somebody else is already in, or one block gets you both
                let v = T[c];
                for (const q of s.players) if (q !== p && q.alive && cellOf(q) === c) v -= 3 * SD_EVERY;
                if (v > lt) { lt = v; late = c; }
            }
        }
        return best >= 0 ? best : late;
    }
    function firstStep(from, start, goal) {
        let c = goal;
        while (from[c] !== start && from[c] >= 0) c = from[c];
        return c;
    }
    function dirTo(a, b) {
        const d = b - a;
        return d === 1 ? 0 : d === W ? 1 : d === -1 ? 2 : d === -W ? 3 : -1;
    }
    function others(s, i) { return s.players.filter(q => q.alive && q.i !== i); }
    // what a bomb on this cell would be worth: crates broken, players caught
    function bombWorth(s, p, c) {
        const cells = blastCells(s, c, p.fire, []);
        let crates = 0, items = 0, foes = 0;
        for (let j = 2; j < cells.length; j += 2) {
            if (s.grid[cells[j]] === CRATE) crates++;
            else if (s.items[cells[j]]) items++;
        }
        for (const q of others(s, p.i)) {
            const qc = cellOf(q);
            for (let j = 0; j < cells.length; j += 2) if (cells[j] === qc) { foes++; break; }
        }
        return { crates, items, foes };
    }
    function think(s, i, bot) {
        const p = s.players[i];
        if (!p) return;
        p.held = -1;
        if (s.phase !== 'play' || !p.alive) return;
        // late in a round every bot goes looking for a fight, or nobody ever wins
        const late = s.roundT >= s.sdAt - 900;
        const cfg = late ? Object.assign({}, bot.cfg, { hunt: max(bot.cfg.hunt, 0.6), aggro: max(bot.cfg.aggro, 0.6), cool: min(bot.cfg.cool, 20), noise: min(bot.cfg.noise, 6) }) : bot.cfg;
        const c = cellOf(p);
        const D = danger(s, null, i), T = wallTime(s);
        const stepT = ceil(U / SPEED[p.speed]);
        const near = abs(p.x - mid(p.x)) + abs(p.y - mid(p.y)) <= SPEED[p.speed];
        // 1. get out of the way, of flame and of the walls
        if (D[c] < SAFE || T[c] < WALL_GAP) {
            const to = escape(s, p, D, 1);
            if (to >= 0 && to !== c) { p.held = dirTo(c, firstStep(FROM, c, to)); bot.goal = -1; return; }
            // nowhere safe: the cell that burns last, one step away
            let best = c, bt = D[c];
            for (let d = 0; d < 4; d++) { const n = c + DX[d] + DY[d] * W; if (passable(s, n) && D[n] > bt) { bt = D[n]; best = n; } }
            if (best !== c) p.held = dirTo(c, best);
            else steerMid(p);
            if (D[c] < SAFE) return;
        }
        // 2. the remote sets off the oldest one: only once that, and whatever it
        // chains, leaves us out of it, and it does something
        if (p.remote && cfg.remote && p.placed) {
            let b = null;
            for (const x of s.bombs) if (x.o === i && x.remote && x.fuse > 1 && (!b || x.id < b.id)) b = x;
            if (b && b.slide < 0) {
                const Dh = danger(s, null, i, b);
                let worth = 0;
                blastCells(s, b.c, b.range, blastTmp);
                for (let j = 0; j < blastTmp.length; j += 2) {
                    if (s.grid[blastTmp[j]] === CRATE) worth++;
                    for (const q of others(s, i)) if (cellOf(q) === blastTmp[j]) worth += 3;
                }
                if (Dh[c] >= SAFE && (worth > 0 || REMOTE_FUSE - b.fuse > 60)) { p.det++; steerMid(p); if (p.held >= 0 && Dh[c + DX[p.held] + DY[p.held] * W] < SAFE) p.held = -1; return; }
            }
        }
        // the rest is decided in the middle of a cell, and not every step
        const decide = near && (s.tick + i) % cfg.every === 0;
        // 3. a bomb, here and now
        if (decide && p.placed < p.bombs && s.tick - bot.lastPlace >= cfg.cool && !bombAt(s, c)) {
            const w = bombWorth(s, p, c);
            let want = 0;
            if (w.crates) want = w.crates * cfg.aggro;
            if (w.foes) want += cfg.hunt * 2 * w.foes;
            if (w.items) want -= w.items;
            if (cfg.trap && !w.foes) {
                // a player close by still gets a bomb if it boxes them in
                for (const q of others(s, i)) {
                    const qc = cellOf(q);
                    if (abs(cellX(qc) - cellX(c)) + abs(cellY(qc) - cellY(c)) <= 2) want += 0.6;
                }
            }
            if (want > 0 && bot.r() < min(1, want)) {
                const ghost = { id: 1e9, o: i, c, fuse: FUSE, range: p.fire, remote: false, slide: -1 };
                const D2 = danger(s, ghost, i);
                // with the bomb down, there has to be a way out in time
                const out = escape(s, p, D2, cfg.margin, DIST2, FROM2);
                let fast = out >= 0 && DIST2[out] * stepT + cfg.margin < FUSE - 6;
                // and for a hard bot, not a way out somebody else can shut with one bomb of their own
                if (fast && cfg.wary) {
                    for (const q of others(s, i)) {
                        const qc = cellOf(q);
                        if (q.placed >= q.bombs || abs(cellX(qc) - cellX(c)) + abs(cellY(qc) - cellY(c)) > 3) continue;
                        const D3 = danger(s, { id: 1e9 + 1, o: q.i, c: qc, fuse: FUSE, range: q.fire, remote: false, slide: -1 }, i, null, ghost);
                        if (escape(s, p, D3, cfg.margin, DIST, FROM) < 0) { fast = false; break; }
                    }
                }
                let trap = false;
                if (fast && cfg.trap) {
                    for (const q of others(s, i)) {
                        if (D2[cellOf(q)] >= SAFE) continue;
                        if (escape(s, q, D2, 0, DIST, FROM) < 0) trap = true;
                    }
                }
                if (fast && (want >= 0.5 || trap || w.crates)) {
                    p.want++;
                    bot.lastPlace = s.tick; bot.goal = -1;
                    return;
                }
            }
        }
        // 4. somewhere better, by cells it can walk without walking into flame
        if (!decide && bot.goal >= 0 && bot.goal !== c && s.tick - bot.goalAt < 90) { walkTo(s, p, bot, D); return; }
        if (!decide) { if (bot.goal >= 0 && bot.goal !== c) walkTo(s, p, bot, D); else steerMid(p); return; }
        search(s, c, stepT, (n, at) => D[n] >= SAFE && T[n] > at + stepT, DIST, FROM);
        const foes = others(s, i);
        const canBomb = p.placed < p.bombs;
        let best = -1, bs = -1e9;
        for (let n = 0; n < N; n++) {
            const dn = DIST[n];
            if (dn < 0 || D[n] < SAFE || T[n] <= dn * stepT + WALL_GAP + 30) continue;
            let v = -dn * 1.5;
            const it = s.items[n];
            if (it === 1 || it === 2) v += 40;
            else if (it === 3) v += p.speed < MAX_SPEED ? 32 : 4;
            else if (it === 4) v += p.kick ? 2 : 18;
            else if (it === 5) v += p.remote ? 2 : (cfg.remote ? 22 : 4);
            if (canBomb) {
                // crates in reach of a bomb dropped there
                let crates = 0;
                const nx = cellX(n), ny = cellY(n);
                for (let d = 0; d < 4; d++) {
                    let x = nx, y = ny;
                    for (let k = 1; k <= p.fire; k++) {
                        x += DX[d]; y += DY[d];
                        const q = idx(x, y), g = s.grid[q];
                        if (g === PILLAR || g === BLOCK || g === BURNING) break;
                        if (g === CRATE) { crates++; break; }
                        if (s.items[q]) break;
                    }
                }
                v += crates * 9 * cfg.aggro;
            }
            if (cfg.hunt > 0 && foes.length) {
                let fd = 1e9;
                for (const q of foes) { const qc = cellOf(q); fd = min(fd, abs(cellX(qc) - cellX(n)) + abs(cellY(qc) - cellY(n))); }
                v += cfg.hunt * (fd <= 1 ? 26 : max(0, 18 - fd * 2.2));
            }
            v += bot.r() * cfg.noise;
            // the walls are closing in: anywhere they are not about to reach will do
            if (T[n] < SAFE) v -= max(0, 360 - T[n]) / 8;
            // and not on top of somebody else, where one bomb or one block gets both
            for (const q of foes) if (cellOf(q) === n) v -= 30;
            // a hard bot keeps out of dead ends with somebody about: one bomb at the mouth is the end of you
            if (cfg.wary && foes.length) {
                let exits = 0;
                for (let d = 0; d < 4; d++) if (passable(s, n + DX[d] + DY[d] * W)) exits++;
                if (exits <= 1) {
                    for (const q of foes) { const qc = cellOf(q); if (abs(cellX(qc) - cellX(n)) + abs(cellY(qc) - cellY(n)) <= 4) { v -= 14; break; } }
                }
            }
            if (v > bs) { bs = v; best = n; }
        }
        bot.goal = best; bot.goalAt = s.tick;
        if (best < 0 || best === c) { steerMid(p); return; }
        walkTo(s, p, bot, D);
    }
    function walkTo(s, p, bot, D) {
        const c = cellOf(p);
        const stepT = ceil(U / SPEED[p.speed]);
        const T = wallTime(s);
        search(s, c, stepT, (n, at) => D[n] >= SAFE && T[n] > at + stepT, DIST, FROM);
        if (bot.goal < 0 || DIST[bot.goal] < 0) { bot.goal = -1; steerMid(p); return; }
        p.held = dirTo(c, firstStep(FROM, c, bot.goal));
    }
    // stand in the middle of the cell, not on its edge
    function steerMid(p) {
        const dx = mid(p.x) - p.x, dy = mid(p.y) - p.y, v = SPEED[p.speed];
        if (abs(dx) >= abs(dy) && abs(dx) >= v) p.held = dx > 0 ? 0 : 2;
        else if (abs(dy) >= v) p.held = dy > 0 ? 1 : 3;
        else p.held = -1;
    }

    // ---------------------------------------------------------------
    // the wire
    //
    // A snapshot is the state as short arrays of integers. The arena (crates,
    // items, the blocks of sudden death) goes as one 195 character string,
    // only in the snapshots just after it changed, and in full ones. What is
    // inside a crate never goes at all.
    // ---------------------------------------------------------------
    const GCH = '.#x*@';
    const ICH = ' bfskr';
    function gridString(s) {
        let out = '';
        for (let c = 0; c < N; c++) out += s.items[c] && s.grid[c] === FLOOR ? ICH[s.items[c]] : GCH[s.grid[c]];
        return out;
    }
    function applyGrid(s, str) {
        if (typeof str !== 'string' || str.length !== N) return false;
        for (let c = 0; c < N; c++) {
            const ch = str[c];
            const g = GCH.indexOf(ch), it = ICH.indexOf(ch);
            if (g >= 0) { s.grid[c] = g; s.items[c] = 0; } else if (it > 0) { s.grid[c] = FLOOR; s.items[c] = it; }
        }
        return true;
    }
    function snapshot(s, o) {
        o = o || {};
        const p = [];
        for (const q of s.players) {
            p.push(q.x, q.y, q.dir | (q.moving ? 4 : 0) | (q.alive ? 8 : 0) | (q.kick ? 16 : 0) | (q.remote ? 32 : 0),
                q.bombs, q.fire, q.speed, q.placed, q.by, q.rj);
        }
        const b = [];
        for (const x of s.bombs) b.push(x.id, x.o, x.c, x.fuse, x.range | (x.remote ? 16 : 0), x.slide + 1, x.pc);
        const f = [];
        for (let c = 0; c < N; c++) if (s.flames[c]) f.push(c, s.flames[c], s.fshape[c]);
        const d = { k: s.tick, r: s.round, ph: PHASES.indexOf(s.phase), pt: s.phaseT, rt: s.roundT, sd: s.sd, st: s.settle, wn: s.wins.slice(), lw: s.lastWinner, p, b, f, gv: s.gridV };
        if (o.full || s.tick - s.gridAt <= (o.keep || 20)) d.g = gridString(s);
        return d;
    }
    function seatList(s) { return s.seats.map(p => [p.id, p.name, p.bot || 0, p.on ? 1 : 0]); }
    function applySeats(s, list) {
        if (!Array.isArray(list)) return;
        list.slice(0, s.seats.length).forEach((p, i) => {
            if (!Array.isArray(p) || !s.seats[i]) return;
            const q = s.seats[i];
            q.id = String(p[0]); q.name = String(p[1]).slice(0, 16); q.bot = LEVELS.includes(p[2]) ? p[2] : null; q.on = !!p[3]; q.human = !q.bot;
        });
    }
    // A guest's copy, brought up to the host's. Returns true when the arena is
    // out of date and wants a full snapshot.
    function applySnapshot(s, d) {
        if (!d || !Array.isArray(d.p)) return false;
        if (typeof d.r === 'number' && d.r !== s.round) { s.round = d.r - 1; newRound(s); }
        s.tick = d.k | 0; s.phase = PHASES[d.ph] || 'play'; s.phaseT = d.pt | 0; s.roundT = d.rt | 0; s.sd = d.sd | 0; s.settle = d.st | 0;
        if (Array.isArray(d.wn)) s.wins = s.wins.map((v, i) => +d.wn[i] || 0);
        s.lastWinner = typeof d.lw === 'number' ? d.lw : -1;
        for (let i = 0; i < s.players.length; i++) {
            const q = s.players[i], k = i * 9;
            if (k + 8 >= d.p.length) break;
            const was = q.alive;
            q.x = d.p[k] | 0; q.y = d.p[k + 1] | 0;
            const fl = d.p[k + 2] | 0;
            q.dir = fl & 3; q.moving = !!(fl & 4); q.alive = !!(fl & 8); q.kick = !!(fl & 16); q.remote = !!(fl & 32);
            q.bombs = d.p[k + 3] | 0; q.fire = d.p[k + 4] | 0; q.speed = max(0, min(MAX_SPEED, d.p[k + 5] | 0)); q.placed = d.p[k + 6] | 0; q.by = d.p[k + 7] | 0; q.rj = d.p[k + 8] | 0;
            if (was && !q.alive) { q.deadT = s.tick; emit(s, { e: 'die', i, by: q.by }); }
        }
        const old = new Map(s.bombs.map(b => [b.id, b]));
        const bombs = [];
        if (Array.isArray(d.b)) for (let k = 0; k + 6 < d.b.length; k += 7) {
            const id = d.b[k];
            const b = old.get(id) || { id, st: 0 };
            const c = d.b[k + 2] | 0;
            if (b.c !== undefined && b.c !== c) b.movedAt = Date.now();
            b.o = d.b[k + 1] | 0; b.c = c; b.fuse = d.b[k + 3] | 0; b.range = d.b[k + 4] & 15; b.remote = !!(d.b[k + 4] & 16);
            b.slide = (d.b[k + 5] | 0) - 1; b.pc = d.b[k + 6] | 0;
            if (!old.has(id)) emit(s, { e: 'place', i: b.o, c: b.c });
            old.delete(id);
            bombs.push(b);
        }
        for (const b of old.values()) emit(s, { e: 'boom', c: b.c, o: b.o });
        s.bombs = bombs; s.bombV++;
        s.flames.fill(0); s.fshape.fill(0);
        if (Array.isArray(d.f)) for (let k = 0; k + 2 < d.f.length; k += 3) {
            const c = d.f[k] | 0;
            if (c < 0 || c >= N) continue;
            s.flames[c] = d.f[k + 1] | 0; s.fshape[c] = d.f[k + 2] | 0;
        }
        if (typeof d.g === 'string') { if (applyGrid(s, d.g)) s.gridV = d.gv | 0; return false; }
        return (d.gv | 0) !== s.gridV;
    }

    // everything that matters, as one string, for the determinism check
    function hash(s) {
        let h = s.round + ':' + s.phase + ':' + s.tick + ':' + s.wins.join(',') + '|' + gridString(s) + '|';
        for (const p of s.players) h += p.x + ',' + p.y + ',' + p.alive + ',' + p.bombs + p.fire + p.speed + ';';
        for (const b of s.bombs) h += b.id + '@' + b.c + '/' + b.fuse + ';';
        let x = 2166136261;
        for (let k = 0; k < h.length; k++) { x ^= h.charCodeAt(k); x = Math.imul(x, 16777619); }
        return (x >>> 0).toString(16);
    }

    root.BZ_SIM = {
        REV, W, H, N, U, HALF, TICK, FUSE, FLAME, REMOTE_FUSE, SLIDE_T, COUNT, SETTLE, END, SD_AT, SD_EVERY, SPEED,
        MAX_BOMBS, MAX_FIRE, MAX_SPEED, DX, DY, PHASES, ITEMS, LEVELS, BOT_NAMES, SPAWNS, SAFE,
        FLOOR, PILLAR, CRATE, BURNING, BLOCK,
        rng, idx, cellX, cellY, cellOf, mid, newMatch, newRound, step, movePlayer, tryKick, pose, lane, bombAt, passable,
        placeBomb, detonate, blastCells, danger, escape, seatOn, humansLeft, newBot, think, LV,
        snapshot, applySnapshot, seatList, applySeats, gridString, applyGrid, hash
    };
})(typeof window !== 'undefined' ? window : globalThis);

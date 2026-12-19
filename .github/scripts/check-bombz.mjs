// ===================================================================
// check-bombz.mjs - bombz 98's rules and bots, with no browser
//
//   the wiring   both scripts parse, run and register with the lobby
//   the arena    border, pillars, crates, a clear corner each, the same for a seed
//   walking      lanes, corners taken for you, no walking through things,
//                off your own bomb but never back onto one
//   bombs        the fuse, the cross, crates and items stopping it, chains
//                going off in the same step, who gets the blame
//   power-ups    each one, and their caps
//   the kick     and the remote
//   sudden death the walls closing in from the outside, and what they crush
//   rounds       first to 3 or 5, draws, the match ending
//   the wire     a guest's pose taken or turned down, a snapshot bringing a
//                guest's copy up to the host's, presses counted
//   determinism  the same seed is the same match, step for step
//   the bots     thousands of seeded rounds at every level: no crashes, no
//                round that never ends, few enough bots blowing themselves up,
//                chains, power-ups, kicks, remotes and sudden death all seen,
//                and the hard bots beating the easy ones
//
//   node .github/scripts/check-bombz.mjs
//   BZ_ROUNDS=6000 node .github/scripts/check-bombz.mjs     more bot rounds
// ===================================================================
import fs from 'node:fs';
import path from 'node:path';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
    else if (process.env.BZ_VERBOSE) console.log('  ok    ' + what + (detail !== undefined ? '  ' + JSON.stringify(detail) : ''));
}
const section = n => { if (process.env.BZ_VERBOSE) console.log('\n== ' + n + ' =='); };
const t0 = Date.now();

// -------------------------------------------------------------------
section('the wiring');
// -------------------------------------------------------------------
const read = f => { const p = path.join(ROOT, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const simSrc = read('games/bombz/bombz-sim.js'), gameSrc = read('games/bombz/bombz.js');
ok(simSrc !== null, 'games/bombz/bombz-sim.js exists');
ok(gameSrc !== null, 'games/bombz/bombz.js exists');
const registered = [];
const scope = createTestScope({ window: {} });
scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
let loaded = true;
try {
    loadGameScript(simSrc || '', scope, 'bombz-sim.js');
    loadGameScript(gameSrc || '', scope, 'bombz.js');
} catch (e) { loaded = false; console.log('        ' + e.message); }
ok(loaded, 'both scripts parse and run');
ok(typeof scope.window.startBombz === 'function', 'window.startBombz exists');
const reg = registered.find(r => r.id === 'bombz');
ok(reg && reg.name === 'bombz 98' && typeof reg.start === 'function' && typeof reg.startSolo === 'function' && typeof reg.paintAvatar === 'function', 'and the game registers with the lobby as bombz 98, with a picture for the lobby');
const netplay = read('games/netplay.js');
ok(netplay.includes("id: 'bombz'") && netplay.includes("'games/bombz/bombz-sim.js', 'games/bombz/bombz.js'"), 'NP.CATALOG lists it with its scripts');
const join = read('join/bombz/index.html') || '';
ok(/og:image" content="https:\/\/mrhakan\.github\.io\/join\/bombz\/preview\.jpg"/.test(join) && /\?app=bombz/.test(join), 'join/bombz/ previews as bombz and goes on to it');
const jpg = fs.existsSync(path.join(ROOT, 'join/bombz/preview.jpg')) ? fs.readFileSync(path.join(ROOT, 'join/bombz/preview.jpg')) : Buffer.alloc(0);
ok(jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.length > 30000, 'and its preview is a real jpeg', jpg.length);
ok(!/\.css['"]/.test(gameSrc || '') && /bz-css/.test(gameSrc || ''), 'the styles come inside the script, not as a file of their own');
for (const id of ['bombz_win', 'bombz_online']) ok((gameSrc || '').includes("unlockAchievement('" + id + "')"), 'it unlocks ' + id);
ok(/mrhakan98-bombz-stats/.test(gameSrc) && /mrhakan98-bombz-prefs/.test(gameSrc), 'it keeps what documents.js backs up under the same keys');

const S = scope.window.BZ_SIM;
if (!S) { console.log('  FAIL  BZ_SIM is missing; nothing more to check'); process.exit(1); }
const { W, H, U, idx, cellOf } = S;
const seats = (n, bot) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p' + i, bot: Array.isArray(bot) ? bot[i] : bot || null }));
// a match already playing, arena cleared to plain floor unless asked otherwise
function playing(o) {
    o = o || {};
    const s = S.newMatch({ seed: o.seed || 1, seats: seats(o.n || 2, o.bot), rounds: o.rounds || 3, quiet: !!o.quiet });
    while (s.phase !== 'play') S.step(s);
    s.events.length = 0;
    if (o.clear !== false) for (let c = 0; c < S.N; c++) if (s.grid[c] === S.CRATE) { s.grid[c] = S.FLOOR; s.hidden[c] = 0; }
    return s;
}
const put = (p, x, y) => { p.x = x * U + S.HALF; p.y = y * U + S.HALF; };
const steps = (s, n) => { for (let k = 0; k < n; k++) S.step(s); };
const evs = (s, e) => s.events.filter(x => x.e === e);

// -------------------------------------------------------------------
section('the arena');
// -------------------------------------------------------------------
{
    const s = S.newMatch({ seed: 4242, seats: seats(4) });
    let border = true, pillars = true, crates = 0, hiddenOk = true;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = idx(x, y), g = s.grid[c];
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = border && g === S.PILLAR;
        else if (x % 2 === 0 && y % 2 === 0) pillars = pillars && g === S.PILLAR;
        else if (g === S.CRATE) crates++;
        if (s.hidden[c] && g !== S.CRATE) hiddenOk = false;
    }
    ok(border && pillars, 'a border all round and a pillar on every other cell');
    ok(crates > 60 && crates < 110, 'most of the rest is crates', crates);
    ok(hiddenOk && s.items.every(v => v === 0), 'power-ups only hide under crates, and none lie about at the start');
    const cornersClear = S.SPAWNS.every(([x, y]) => [[0, 0], [x === 1 ? 1 : -1, 0], [0, y === 1 ? 1 : -1]].every(([dx, dy]) => s.grid[idx(x + dx, y + dy)] === S.FLOOR));
    ok(cornersClear, 'every corner is clear, with room to step aside from the first bomb');
    ok(s.players.every((p, i) => cellOf(p) === idx(...S.SPAWNS[i])), 'each player starts in a corner of their own');
    const again = S.newMatch({ seed: 4242, seats: seats(4) }), other = S.newMatch({ seed: 4243, seats: seats(4) });
    ok(S.gridString(again) === S.gridString(s) && again.hidden.join() === s.hidden.join(), 'the same seed is the same arena, power-ups and all');
    ok(S.gridString(other) !== S.gridString(s), 'and another seed is another one');
    s.round = 1; S.newRound(s);
    ok(S.gridString(s) !== S.gridString(again), 'every round has an arena of its own');
}

// -------------------------------------------------------------------
section('walking');
// -------------------------------------------------------------------
{
    const s = playing();
    const p = s.players[0];
    put(p, 1, 1);
    p.held = 0; steps(s, 10);
    ok(p.x === 1 * U + 60 + 10 * S.SPEED[0] && p.y === U + 60, 'right walks right, at the speed of the boots', [p.x, p.y]);
    put(p, 4, 1); p.held = 1; steps(s, 5);
    ok(p.y === U + 60 && p.x === 4 * U + 60, 'a pillar below stops you');
    put(p, 1, 1); p.x += 20; p.held = 1; steps(s, 4);
    ok(p.x === U + 60 && p.y > U + 60, 'a bit off the middle of a lane, you are lined up with it as you turn into it', [p.x, p.y]);
    put(p, 2, 1); p.x += 35; p.held = 1; steps(s, 6);
    ok(p.x > 2 * U + 60 && p.y === U + 60, 'past the corner of a pillar, you are slid round it', [p.x, p.y]);
    put(p, 1, 1); p.held = 2; steps(s, 10);
    ok(p.x === U + 60, 'the border stops you, in the middle of your cell');
    // a bomb is solid, except the one you are standing on
    put(p, 1, 1); p.held = -1;
    S.placeBomb(s, 0);
    p.held = 0; steps(s, 10);
    ok(cellOf(p) === idx(2, 1), 'you walk off your own bomb');
    p.held = 2; steps(s, 10);
    ok(cellOf(p) === idx(2, 1) && p.x === 2 * U + 60, 'but never back onto it');
    s.bombs.length = 0; p.placed = 0;
    // crates are solid too
    s.grid[idx(3, 1)] = S.CRATE;
    put(p, 2, 1); p.held = 0; steps(s, 10);
    ok(cellOf(p) === idx(2, 1), 'and so is a crate');
}

// -------------------------------------------------------------------
section('bombs and flame');
// -------------------------------------------------------------------
{
    const s = playing({ quiet: false });
    const [a, b] = s.players;
    put(a, 5, 5); put(b, 11, 11);
    a.fire = 3;
    const bm = S.placeBomb(s, 0);
    ok(bm && bm.c === idx(5, 5) && a.placed === 1 && !S.placeBomb(s, 0), 'one bomb at a time to start with, where you stand');
    put(a, 1, 1);
    steps(s, S.FUSE - 1);
    ok(s.bombs.length === 1, 'it waits out its fuse');
    S.step(s);
    ok(s.bombs.length === 0 && a.placed === 0, 'then goes off, and you have it back');
    const lit = [];
    for (let c = 0; c < S.N; c++) if (s.flames[c]) lit.push(c);
    const want = [idx(5, 5), idx(6, 5), idx(7, 5), idx(8, 5), idx(4, 5), idx(3, 5), idx(2, 5), idx(5, 6), idx(5, 7), idx(5, 8), idx(5, 4), idx(5, 3), idx(5, 2)].sort((x, y) => x - y);
    // row 5 and column 5 are lanes (odd), so the cross runs its full three each way
    ok(lit.join() === want.join(), 'the flame is a cross, as far as the fire', lit.length);
    steps(s, S.FLAME);
    ok(s.flames.every(v => !v), 'and burns out');
    // a pillar stops it, a crate stops it and burns, the crate's power-up comes out
    put(a, 3, 3); a.fire = 5;
    s.grid[idx(5, 3)] = S.CRATE; s.hidden[idx(5, 3)] = 2;
    s.grid[idx(6, 3)] = S.CRATE;
    S.placeBomb(s, 0); put(a, 1, 1);
    steps(s, S.FUSE);
    ok(s.grid[idx(5, 3)] === S.BURNING && s.grid[idx(6, 3)] === S.CRATE, 'a crate stops the flame, and burns; the one behind it does not');
    ok(!s.flames[idx(4, 2)] && !s.flames[idx(4, 4)], 'flame never goes diagonally');
    ok(!s.flames[idx(3, 0)] && s.flames[idx(3, 1)], 'the border stops it');
    steps(s, S.FLAME);
    ok(s.grid[idx(5, 3)] === S.FLOOR && s.items[idx(5, 3)] === 2, 'the burnt crate leaves what was in it');
    // flame burns a power-up lying about, and stops there
    s.items[idx(7, 3)] = 1; s.grid[idx(6, 3)] = S.FLOOR;
    put(a, 5, 3); s.items[idx(5, 3)] = 0;
    S.placeBomb(s, 0); put(a, 1, 1);
    steps(s, S.FUSE);
    ok(s.items[idx(7, 3)] === 0 && !s.flames[idx(8, 3)], 'flame burns a power-up lying in its way, and goes no further');
    steps(s, S.FLAME);
    // chains: a bomb in another's flame goes off in the same step
    s.events.length = 0;
    put(a, 3, 5); a.bombs = 3; a.fire = 2;
    S.placeBomb(s, 0);
    put(a, 1, 1);
    steps(s, 20);
    put(b, 5, 5); b.fire = 2; b.bombs = 3;
    S.placeBomb(s, 1);
    steps(s, 20);
    put(b, 7, 5);
    S.placeBomb(s, 1);
    put(b, 11, 11);
    steps(s, S.FUSE - 40);
    const booms = evs(s, 'boom');
    ok(booms.length === 3 && s.bombs.length === 0 && booms.filter(x => x.chain).length === 2, 'a bomb in the flame of another goes off with it, down the line, in the same step', booms.length);
    ok(s.stats.chains >= 2, 'and the rules count the chains');
    steps(s, S.FLAME);
    // who gets the blame
    s.events.length = 0;
    put(a, 5, 5); S.placeBomb(s, 0);
    put(b, 6, 5);
    steps(s, S.FUSE);
    ok(!a.alive && !b.alive, 'whoever is in the flame is out, the bomb\'s owner too');
    const dies = evs(s, 'die');
    ok(dies.find(d => d.i === 0).by === 0 && dies.find(d => d.i === 1).by === 0, 'and the owner gets the blame for both', dies);
}

// -------------------------------------------------------------------
section('power-ups');
// -------------------------------------------------------------------
{
    const s = playing();
    const p = s.players[0];
    put(s.players[1], 11, 11);
    const pick = (k, n) => { for (let j = 0; j < n; j++) { put(p, 3, 1); s.items[idx(4, 1)] = k; p.held = 0; steps(s, 10); p.held = -1; } };
    pick(1, 10); ok(p.bombs === S.MAX_BOMBS, 'bomb power-ups add bombs, up to ' + S.MAX_BOMBS, p.bombs);
    pick(2, 10); ok(p.fire === S.MAX_FIRE, 'fire adds reach, up to ' + S.MAX_FIRE, p.fire);
    pick(3, 10); ok(p.speed === S.MAX_SPEED, 'boots add speed, up to the fastest', p.speed);
    pick(4, 1); ok(p.kick, 'the kick');
    pick(5, 1); ok(p.remote, 'and the remote');
    ok(s.stats.items === 32, 'every one counted', s.stats.items);
    put(p, 3, 1); p.held = -1;
    const many = [];
    for (let k = 0; k < 10; k++) { const b = S.placeBomb(s, 0); if (b) many.push(b); put(p, 3 + ((k + 1) % 2) * 2, 1 + ((k + 1) >> 1)); }
    ok(many.length <= S.MAX_BOMBS && p.placed === many.length, 'no more bombs down at once than you carry');
}

// -------------------------------------------------------------------
section('the kick and the remote');
// -------------------------------------------------------------------
{
    const s = playing({ quiet: false });
    const [a, b] = s.players;
    put(b, 11, 11);
    put(a, 3, 1); S.placeBomb(s, 0);
    put(a, 1, 1); a.kick = true;
    a.held = 0;
    for (let k = 0; k < 20 && s.bombs[0].slide < 0; k++) S.step(s);
    a.held = -1;
    ok(s.bombs[0].slide === 0, 'walking into a bomb with the kick sends it sliding');
    steps(s, 40);
    ok(s.bombs[0].c === idx(W - 2, 1) && s.bombs[0].slide === -1, 'it slides until something stops it', S.cellX(s.bombs[0].c));
    steps(s, S.FUSE);
    // a slide stops in front of a player
    put(a, 3, 3); a.kick = true; S.placeBomb(s, 0); put(a, 3, 1);
    put(b, 3, 7);
    a.held = 1;
    for (let k = 0; k < 20 && s.bombs[0].slide < 0; k++) S.step(s);
    a.held = -1;
    steps(s, 30);
    ok(s.bombs[0].c === idx(3, 6), 'and stops in front of a player', [S.cellX(s.bombs[0].c), S.cellY(s.bombs[0].c)]);
    s.bombs.length = 0; a.placed = 0;
    // the remote
    put(b, 11, 11);
    a.remote = true; a.bombs = 2;
    put(a, 5, 5); const r1 = S.placeBomb(s, 0);
    put(a, 9, 5); const r2 = S.placeBomb(s, 0);
    put(a, 1, 11);
    steps(s, S.FUSE * 2);
    ok(s.bombs.length === 2 && r1.remote, 'remote bombs wait for you');
    a.det = 1; S.step(s); S.step(s);
    ok(s.bombs.length === 1 && s.bombs[0] === r2, 'one press sets off the oldest one');
    a.det = 1; S.step(s); S.step(s);
    ok(s.bombs.length === 0, 'and the next press the next');
    put(a, 5, 5); S.placeBomb(s, 0); put(a, 1, 11);
    steps(s, S.REMOTE_FUSE + 2);
    ok(s.bombs.length === 0, 'and left alone long enough, one goes off by itself');
}

// -------------------------------------------------------------------
section('sudden death');
// -------------------------------------------------------------------
{
    const s = S.newMatch({ seed: 7, seats: seats(2), sdAt: 300 });
    while (s.phase !== 'play') S.step(s);
    s.events.length = 0;
    const [a, b] = s.players;
    steps(s, 299);
    ok(s.sd === 0 && evs(s, 'sudden').length === 0, 'nothing closes in before the timer');
    S.step(s);
    ok(s.sd === 1 && s.grid[idx(1, 1)] === S.BLOCK && evs(s, 'sudden').length === 1, 'then the walls start closing in, from a corner', S.gridString(s).slice(0, 30));
    ok(!a.alive, 'and the first block down crushes whoever stands under it');
    const order = s.sdOrder;
    const ring = c => Math.min(S.cellX(c) - 1, S.cellY(c) - 1, W - 2 - S.cellX(c), H - 2 - S.cellY(c));
    let inward = true;
    for (let k = 1; k < order.length; k++) if (ring(order[k]) < ring(order[k - 1])) inward = false;
    ok(inward && order.length === s.sdOrder.length && new Set(order).size === order.length, 'round and round, from the outside in, each cell once');
    ok(order.every(c => s.grid[c] !== S.PILLAR), 'past the pillars, which are there already');
    steps(s, 200);
    ok(s.phase === 'end' || s.phase === 'count', 'one left standing ends the round');
    ok(s.wins[1] === 1 && s.wins[0] === 0, 'and they take it');
    ok(s.stats.drops < s.sdOrder.length, 'and the walls stop once there is only one left to choose', s.stats.drops);
    // two in the middle, hiding: the walls get one first and the other wins
    const t = S.newMatch({ seed: 9, seats: seats(2), sdAt: 30 });
    while (t.phase !== 'play') S.step(t);
    put(t.players[0], 7, 5); put(t.players[1], 7, 7);
    let n = 0;
    while (t.phase === 'play' && n++ < 5000) S.step(t);
    ok(t.phase === 'end' && t.lastWinner >= 0 && t.stats.crushed === 1, 'the walls always pick somebody: the round ends with a winner', [t.phase, n, t.lastWinner]);
    // two in one cell, under one block: a draw, and the next round
    const u = S.newMatch({ seed: 9, seats: seats(2), sdAt: 30 });
    while (u.phase !== 'play') S.step(u);
    put(u.players[0], 7, 6); put(u.players[1], 7, 6);
    n = 0;
    while (u.phase === 'play' && n++ < 5000) S.step(u);
    ok(u.phase === 'end' && u.lastWinner === -1 && u.stats.draws === 1, 'nobody left is a draw', [u.phase, u.lastWinner]);
    while (u.phase === 'end') S.step(u);
    ok(u.round === 2 && u.wins.join() === '0,0', 'and a draw counts for nobody');
}

// -------------------------------------------------------------------
section('rounds and the match');
// -------------------------------------------------------------------
{
    for (const target of [3, 5]) {
        const s = S.newMatch({ seed: 3, seats: seats(2), rounds: target });
        let rounds = 0, guard = 0;
        while (s.phase !== 'over' && guard++ < 50) {
            while (s.phase !== 'play') S.step(s);
            s.players[1].alive = false;
            const r = s.round;
            while (s.round === r && s.phase !== 'over') S.step(s);
            rounds++;
        }
        ok(s.phase === 'over' && s.wins[0] === target && rounds === target && s.lastWinner === 0, 'first to ' + target + ' wins the match', [s.wins, rounds]);
    }
    const bad = S.newMatch({ seed: 3, seats: seats(2), rounds: 7 });
    ok(bad.target === 3, 'a match is first to 3 or 5, nothing else');
}

// -------------------------------------------------------------------
section('the wire');
// -------------------------------------------------------------------
{
    const s = playing({ seed: 11 });
    const p = s.players[1];
    put(p, 11, 11);
    s.tick += 5;
    ok(S.pose(s, 1, p.x - 60, p.y), 'a guest\'s step that could have been walked is taken');
    s.tick += 1;
    ok(!S.pose(s, 1, U * 3 + 60, U * 3 + 60) && p.rj === 1, 'a jump across the arena is not');
    s.tick += 30;
    put(p, 11, 11);
    ok(!S.pose(s, 1, 12 * U + 60, 12 * U + 60), 'nor a step into the border');
    ok(!S.pose(s, 1, 10 * U + 60, 10 * U + 60) && cellOf(p) === idx(11, 11), 'nor one through a pillar');
    put(p, 11, 9); s.tick += 30;
    S.placeBomb(s, 0);
    s.bombs[0].c = idx(11, 10);
    ok(!S.pose(s, 1, 11 * U + 60, 11 * U + 60), 'nor one through a bomb');
    s.bombs.length = 0; s.players[0].placed = 0;
    ok(!S.pose(s, 1, NaN, 5) && !S.pose(s, 1, 'x', 'y'), 'and nonsense is turned down');

    // a guest's copy, from snapshots alone
    const host = S.newMatch({ seed: 99, seats: seats(4, [null, null, 'hard', 'hard']) });
    const guest = S.newMatch({ seed: 99, seats: seats(4, [null, null, 'hard', 'hard']), puppet: true });
    const bots = [S.newBot('hard', 1), S.newBot('normal', 2), S.newBot('hard', 3), S.newBot('hard', 4)];
    let same = true, holes = 0, sizes = 0, n = 0, bombsSeen = 0, flamesSeen = 0;
    for (let k = 0; k < 6000 && host.phase !== 'over'; k++) {
        for (let i = 0; i < 4; i++) S.think(host, i, bots[i]);
        S.step(host);
        if (k % 3 === 0) {
            const d = JSON.parse(JSON.stringify(S.snapshot(host, { keep: 20 })));
            sizes += JSON.stringify(d).length; n++;
            if (S.applySnapshot(guest, d)) { holes++; S.applySnapshot(guest, JSON.parse(JSON.stringify(S.snapshot(host, { full: true })))); }
            bombsSeen += guest.bombs.length; flamesSeen += guest.flames.some(Boolean) ? 1 : 0;
            if (S.gridString(guest) !== S.gridString(host) || guest.players.some((q, i) => q.x !== host.players[i].x || q.y !== host.players[i].y || q.alive !== host.players[i].alive)
                || guest.bombs.map(b => b.id + ':' + b.c).join() !== host.bombs.map(b => b.id + ':' + b.c).join() || guest.flames.join() !== host.flames.join() || guest.wins.join() !== host.wins.join() || guest.phase !== host.phase) { same = false; break; }
        }
    }
    ok(same && bombsSeen > 0 && flamesSeen > 0, 'a guest\'s copy, from snapshots alone, is the host\'s: arena, players, bombs, flames and wins', { k: n, bombsSeen, flamesSeen });
    ok(holes === 0, 'snapshots every 3 steps never leave a hole in the arena', holes);
    ok(sizes / n < 1200, 'a snapshot is small', Math.round(sizes / n) + ' bytes on average');
    // the hidden power-ups never go down the wire
    const d = S.snapshot(host, { full: true });
    ok(!JSON.stringify(d).includes('hidden') && typeof d.g === 'string' && !/[bfskr]/.test(S.gridString(S.newMatch({ seed: 99, seats: seats(2) }))), 'what is inside a crate never goes down the wire');
    // seats
    const list = S.seatList(host);
    const g2 = S.newMatch({ seed: 99, seats: seats(4) });
    S.applySeats(g2, list);
    ok(g2.seats.map(x => x.bot || 'p').join() === 'p,p,hard,hard', 'seats go across: who is a bot and how good');
    S.seatOn(host, 1, false);
    ok(host.seats[1].bot === 'normal' && !host.seats[1].on, 'a person leaving gets a bot in their seat');
    S.seatOn(host, 1, true, 'z', 'zed');
    ok(!host.seats[1].bot && host.seats[1].name === 'zed', 'and somebody joining takes it back');
}

// -------------------------------------------------------------------
section('determinism');
// -------------------------------------------------------------------
function botMatch(seed, levels, o) {
    o = o || {};
    const s = S.newMatch({ seed, seats: seats(levels.length, levels), rounds: o.rounds || 3, quiet: !o.trace, sdAt: o.sdAt });
    const bots = levels.map((l, i) => S.newBot(l, (seed * 31 + i * 7) >>> 0));
    const trace = [];
    let guard = 0, longest = 0;
    while (s.phase !== 'over' && guard++ < (o.cap || 200000)) {
        for (let i = 0; i < s.n; i++) S.think(s, i, bots[i]);
        S.step(s);
        if (s.roundT > longest) longest = s.roundT;
        if (o.trace && s.tick % 30 === 0) trace.push(S.hash(s));
    }
    return { s, trace, guard, longest };
}
{
    const a = botMatch(31337, ['hard', 'normal', 'easy', 'hard'], { trace: true });
    const b = botMatch(31337, ['hard', 'normal', 'easy', 'hard'], { trace: true });
    ok(a.trace.length > 50 && a.trace.join() === b.trace.join(), 'the same seed is the same match, second by second, bots and all', a.trace.length + ' seconds');
    const c = botMatch(31338, ['hard', 'normal', 'easy', 'hard'], { trace: true });
    ok(c.trace.join() !== a.trace.join(), 'and another seed is another match');
    // the rules use no floating point a browser could round differently
    const body = simSrc.slice(simSrc.indexOf('function movePlayer'), simSrc.indexOf('// the bots'));
    ok(!/Math\.(sin|cos|sqrt|atan|hypot|pow)/.test(body) && !/Math\.random/.test(simSrc), 'the rules are integers, with no Math.random anywhere');
}

// -------------------------------------------------------------------
section('the bots, thousands of rounds');
// -------------------------------------------------------------------
{
    const want = +(process.env.BZ_ROUNDS || 2000);
    const tally = {};
    const all = { rounds: 0, self: 0, kills: 0, chains: 0, items: 0, kicks: 0, drops: 0, crushed: 0, crates: 0, draws: 0, detonated: 0, bombs: 0 };
    let stuck = 0, tooLong = 0, crashed = 0, matches = 0, sdRounds = 0, botRounds = 0, longRounds = 0, longCrushed = 0;
    const lineup = [
        ['easy', 'easy', 'easy', 'easy'], ['normal', 'normal', 'normal', 'normal'], ['hard', 'hard', 'hard', 'hard'],
        ['hard', 'easy', 'hard', 'easy'], ['easy', 'hard', 'easy', 'hard'], ['normal', 'hard'], ['easy', 'normal', 'hard']
    ];
    const winsBy = { easy: 0, normal: 0, hard: 0 }, seatsBy = { easy: 0, normal: 0, hard: 0 };
    let seed = 1;
    while (all.rounds < want) {
        const levels = lineup[seed % lineup.length];
        // a third of the matches with a short timer, so sudden death is in plenty of them
        const sdAt = seed % 3 === 0 ? 50 * S.TICK : undefined;
        let r;
        try { r = botMatch(seed * 7919, levels, { sdAt, cap: 400000 }); } catch (e) { crashed++; console.log('        seed ' + seed + ': ' + e.stack); seed++; continue; }
        if (r.s.phase !== 'over') stuck++;
        // the walls fill every cell in the end, so no round outlasts them
        if (r.longest > (sdAt || S.SD_AT) + r.s.sdOrder.length * S.SD_EVERY + S.SETTLE + 2) tooLong++;
        for (const k in all) all[k] += r.s.stats[k];
        botRounds += r.s.stats.rounds * levels.length;
        if (sdAt) sdRounds += r.s.stats.rounds;
        else { longRounds += r.s.stats.rounds; longCrushed += r.s.stats.crushed; }
        if (!sdAt && levels.length === 4 && new Set(levels).size === 2) {
            levels.forEach((l, i) => { winsBy[l] += r.s.wins[i]; seatsBy[l] += r.s.stats.rounds; });
        }
        matches++; seed++;
    }
    const selfRate = all.self / botRounds;
    console.log(`        ${matches} matches, ${all.rounds} rounds: ${all.bombs} bombs, ${all.kills} kills, ${all.self} self, ${all.chains} chains, ${all.items} power-ups, ${all.kicks} kicks, ${all.detonated} remotes, ${all.crushed} crushed, ${all.draws} draws`);
    ok(crashed === 0, 'no crash in any of them', crashed);
    ok(tooLong === 0, 'every round ends, by the time the walls have filled the arena at the latest', tooLong);
    ok(stuck === 0, 'and every match', stuck);
    ok(all.rounds >= want, 'at least ' + want + ' rounds', all.rounds);
    ok(selfRate < 0.15, 'a bot blows itself up in fewer than 15 rounds in 100', (selfRate * 100).toFixed(1) + ' in 100');
    ok(all.kills > all.self, 'bots get each other more often than themselves', [all.kills, all.self]);
    ok(all.draws / all.rounds < 0.3, 'most rounds have a winner', (all.draws / all.rounds * 100).toFixed(0) + '% draws');
    ok(all.chains > all.rounds / 10, 'chains happen', all.chains);
    ok(all.items > all.rounds * 3, 'power-ups get picked up', all.items);
    ok(all.kicks > 0 && all.detonated > 0, 'bots kick and use the remote', [all.kicks, all.detonated]);
    ok(all.drops > 0 && sdRounds > 0, 'sudden death happens', all.drops);
    ok(longCrushed / longRounds < 1, 'and with the usual two minutes, bots mostly keep out from under the walls', (longCrushed / longRounds).toFixed(2) + ' a round, of four');
    const share = l => winsBy[l] / Math.max(1, seatsBy[l]);
    ok(share('hard') > share('easy') * 1.4, 'hard bots win more than easy ones', { hard: share('hard').toFixed(2), easy: share('easy').toFixed(2) });
}

console.log((failures ? failures + ' of ' + checks + ' bombz checks FAILED' : checks + ' bombz checks passed') + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
process.exit(failures ? 1 : 0);

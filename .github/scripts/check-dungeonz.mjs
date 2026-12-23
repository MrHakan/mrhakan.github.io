// ===================================================================
// check-dungeonz.mjs — the rules, the dungeons, the wire, and a few hundred runs
//
// A co-op raid cannot be balanced by looking at it either. So the targets are
// written down here and parties of four bots play every dungeon many times over,
// with seeds fixed, so a number only moves when the rules or the data do:
//
//   - the three dungeons get harder in order, and none is a wall or a walk
//   - a run, a boss fight and the level you reach the boss at are in range
//   - the boss is a fight on normal and hard: a party that reaches it does not
//     always beat it at the first go, and some of them go down doing it
//   - every skill and every passive gets picked, and none of them is worth far
//     more or far less than the rest, measured two ways: what it does per second
//     you own it (damage, and health it saved), and how often a party carrying it
//     clears the dungeon against a party that is not
//
// The bots pick their cards at random here, so each card is measured, rather
// than the bots' taste. They are still the instrument: a skill they use badly
// reads as weak, which is the limit of this, and nothing here has been played
// by a crowd of people.
//
//   node .github/scripts/check-dungeonz.mjs
//   DZ_RUNS=120 DZ_TABLE=1 node ...     more runs, and the whole table
//   DZ_SEED=3000 node ...               another set of seeds
// ===================================================================
import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
function load() {
    const window = {};
    const ctx = vm.createContext({ window, console });
    for (const f of ['games/ps1/ps1-world.js', 'games/dungeonz/dungeonz-data.js', 'games/dungeonz/dungeonz-sim.js']) vm.runInContext(read(f), ctx);
    return window;
}
const SEATS = [0, 1, 2, 3].map(i => ({ id: 'b' + i, name: 'bot ' + i, bot: true }));
function playRun(W, dungeon, seed) {
    const S = W.DZ_SIM;
    const s = S.newRun({ seed, dungeon, stats: true, players: SEATS });
    const brains = s.heroes.map((h, i) => S.newBrain((seed * 31 + i * 7) >>> 0, { pick: 'random' }));
    const cap = S.HZ * 60 * 30;
    for (let t = 0; t < cap && !s.over; t++) {
        for (let i = 0; i < 4; i++) S.think(s, i, brains[i]);
        S.step(s);
        s.ev.length = 0;
    }
    const party = new Set(), pas = new Set();
    s.heroes.forEach(h => { h.skills.forEach(k => party.add(k.id)); Object.keys(h.pas).forEach(p => pas.add(p)); });
    return {
        dungeon, seed, win: s.over === 'win', timeout: !s.over, t: s.t, frontier: s.frontier, rooms: s.dun.rooms.length,
        bossT: s.stats.bossT, bossAt: s.stats.bossAt, bossTries: s.stats.bossTries, bossDowns: s.stats.bossDowns, lv: s.stats.levelAtBoss, endLv: s.heroes.reduce((a, h) => a + h.level, 0) / 4,
        downs: s.stats.downs, wipes: s.stats.wipes, kills: s.stats.kills, revives: s.stats.revives,
        dmg: s.stats.dmg, saved: s.stats.saved, own: s.stats.own, picks: s.stats.picks,
        party: [...party], pas: [...pas], mid: s.stats.mid || null
    };
}

// ===================================================================
// a worker plays the runs it is handed
// ===================================================================
if (!isMainThread) {
    const W = load();
    const out = workerData.jobs.map(j => playRun(W, j.dungeon, j.seed));
    parentPort.postMessage(out);
    process.exit(0);
}

let checks = 0, failures = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');
const pct = n => (n * 100).toFixed(0) + '%';
const STARTED = Date.now();

const window = load();
const D = window.DZ, S = window.DZ_SIM;
const WZ = (() => { const w = {}; vm.runInContext(read('games/wizardz/wizardz-data.js'), vm.createContext({ window: w, console })); return w.WZ; })();

// ===================================================================
section('the data');
// ===================================================================
{
    expect(D.SKILLS.length === 12, 'twelve skills', D.SKILLS.map(s => s.id).join(', '));
    const notSigils = D.SKILLS.filter(s => !WZ.byId(s.id));
    expect(!notSigils.length, 'and every one is a wizardz sigil, so it can be drawn', notSigils.map(s => s.id).join(', '));
    expect(D.SKILLS.every(s => s.r.length === 3 && s.cd > 0), 'each has three ranks and a cooldown');
    const kinds = new Set(['shot', 'chain', 'strike', 'zone', 'wall', 'decoy', 'nova', 'ward', 'heal', 'blink', 'missiles']);
    expect(D.SKILLS.every(s => kinds.has(s.kind)), 'and a kind the sim knows how to cast');
    expect(D.PASSIVES.length >= 5 && D.PASSIVES.every(p => p.max >= 1), 'passives, with a limit each');
    expect(Object.keys(D.MINIONS).length >= 6, 'six or more kinds of minion', Object.keys(D.MINIONS).join(', '));
    for (const d of D.DUNGEONS) {
        const B = D.BOSSES[d.boss];
        expect(!!B && B.phases.length === 3, d.name + ' has a boss with three phases', B && B.name);
        const known = B ? B.phases.every(p => p.attacks.every(a => a === 'summon' ? !!p.summon : !!D.ATTACKS[a])) : false;
        expect(known, 'and every attack it has is a real one');
        expect(Object.keys(d.kinds).every(k => D.MINIONS[k]), 'and its minions are real ones');
    }
    // readable: anything that hurts from the floor says so for long enough to move
    const telegraphed = Object.entries(D.ATTACKS).filter(([, a]) => ['slam', 'rain', 'lane'].includes(a.kind));
    const quick = telegraphed.filter(([, a]) => a.windup < 0.9);
    expect(!quick.length, 'every attack on the floor shows its red for 0.9s or more first', quick.map(q => q[0]).join(', '));
    const slow = Object.entries(D.MINIONS).filter(([, m]) => (m.slam && m.slam.windup < 0.8) || (m.fuse && m.fuse.windup < 0.8));
    expect(!slow.length, 'and so does every minion that hits an area');
    expect(D.tier === undefined && D.DUNGEONS.map(d => d.tier).join() === 'easy,normal,hard', 'one dungeon per difficulty, in order');
}

// ===================================================================
section('the dungeons, built from a seed');
// ===================================================================
{
    let unreachable = [], spawnsOut = [], sizes = [];
    for (const d of D.DUNGEONS) {
        for (let k = 0; k < 25; k++) {
            const seed = 77 + k * 1013;
            const s = S.newRun({ seed, dungeon: d.id, players: SEATS });
            const dun = s.dun, W = dun.world;
            const start = dun.rooms[0];
            for (const rm of dun.rooms) {
                if (!W.canWalkBetween(start.cx, start.cz, rm.cx, rm.cz)) unreachable.push(d.id + '#' + seed + ' room ' + rm.i);
                if (rm.exit && !W.canWalkBetween(rm.cx, rm.cz, rm.exit.x, rm.exit.z - 1)) unreachable.push(d.id + '#' + seed + ' exit of ' + rm.i);
            }
            for (const c of dun.chests) if (!W.canWalkBetween(start.cx, start.cz, c.x, c.z)) unreachable.push(d.id + '#' + seed + ' chest ' + c.i);
            for (const m of s.minions) {
                const rm = dun.rooms[m.room];
                if (!(m.x > rm.x0 && m.x < rm.x1 && m.z > rm.z0 && m.z < rm.z1) || !W.passable[W.navCell(m.x, m.z)]) spawnsOut.push(d.id + '#' + seed + ' ' + m.kind + ' ' + m.id);
            }
            sizes.push(s.minions.filter(m => m.room === 1).length);
            const fights = dun.rooms.filter(r => r.kind === 'fight').length;
            if (k === 0) {
                expect(fights === d.rooms.reduce((a, b) => a + b, 0) && dun.rooms.filter(r => r.kind === 'shrine').length === 4 && dun.rooms[dun.rooms.length - 1].kind === 'boss',
                    d.name + ': ' + fights + ' fight rooms in three sections, four shrines, the boss at the end');
                expect(dun.gates.length === dun.rooms.length, 'a gate out of every room, and a door behind you into the boss');
                expect(dun.chests.length === d.rooms.length, 'and a chest in each section');
            }
        }
    }
    expect(!unreachable.length, 'every room, exit and chest of 75 dungeons can be walked to from the start', unreachable.slice(0, 6).join('; '));
    expect(!spawnsOut.length, 'and every minion starts on floor inside its own room', spawnsOut.slice(0, 6).join('; '));
    expect(Math.max(...sizes) <= 10, 'the first room never has more than ten in it, for a level one party', 'up to ' + Math.max(...sizes));
    const a = S.newRun({ seed: 4242, dungeon: 'registry', players: SEATS }), b = S.newRun({ seed: 4242, dungeon: 'registry', players: SEATS }), c = S.newRun({ seed: 4243, dungeon: 'registry', players: SEATS });
    const sig = s => JSON.stringify(s.dun.rooms.map(r => [r.x0, r.z0, r.x1, r.z1])) + s.minions.map(m => m.id + m.kind + m.x.toFixed(2) + m.z.toFixed(2)).join();
    expect(sig(a) === sig(b), 'the same seed is the same dungeon and the same minions on every screen');
    expect(sig(a) !== sig(c), 'and another seed is another one');
}

// ===================================================================
section('the rules');
// ===================================================================
const fresh = (dungeon = 'bin', seed = 9) => {
    const s = S.newRun({ seed, dungeon, stats: true, players: SEATS });
    s.phase = 'live';
    return s;
};
const ticks = (s, sec, brains) => { for (let i = 0; i < sec * S.HZ && !s.over; i++) { if (brains) brains.forEach((b, k) => S.think(s, k, b)); S.step(s); } };
{
    const s = fresh();
    expect(s.heroes.length === 4 && s.heroes.every(h => h.level === 1 && h.picks === 1 && h.skills.length === 0), 'four heroes at level one, each with a card to spend');
    expect(s.heroes.every(h => h.offer && h.offer.some(c => c.t === 'new') && h.offer.every(c => c.t !== 'pas')), 'and the first card is always a skill');
    expect(S.command(s, 0, { c: 'cast', k: 0 }) === 'empty', 'casting with nothing in the slot is refused');
    expect(S.command(s, 0, { c: 'pick', n: 0 }) === null && s.heroes[0].skills.length === 1, 'a pick at the entrance shrine gives a skill');
    expect(S.command(s, 0, { c: 'pick', n: 0 }) === 'nothing', 'and there is nothing more to pick');
    ['x', null, 7, { c: 'cast', k: 99 }, { c: 'pick', n: 'hello' }, { c: 'hack' }].forEach(c => S.command(s, 1, c));
    expect(true, 'nonsense from a stranger is refused without throwing');
    // the gate only opens once everybody has picked
    expect(!s.gateOpen[s.dun.rooms[0].gate], 'the way on stays shut while somebody is still choosing');
    for (let i = 1; i < 4; i++) S.command(s, i, { c: 'pick', n: 0 });
    ticks(s, 0.2);
    expect(!!s.gateOpen[s.dun.rooms[0].gate] && s.frontier === 1, 'and opens once they all have');
    // a cast: cooldown, power from a clean drawing
    const h = s.heroes[0];
    const id = h.skills[0].id;
    expect(S.command(s, 0, { c: 'cast', k: 0, q: 0 }) === null && h.skills[0].cd > 0, 'a cast puts ' + id + ' on cooldown');
    expect(S.command(s, 0, { c: 'cast', k: 0 }) === 'cooling', 'and it cannot go again until it comes back');
    expect(S.drawPower(0) === 1 && S.drawPower(0.85) >= 1.49 && S.drawPower(0.6) > 1 && S.drawPower(0.6) < 1.5, 'a key casts at 100%, and a drawing at up to 150% by how clean it is', [0, 0.6, 0.85].map(q => S.drawPower(q).toFixed(2)).join(' '));
    expect(S.command(s, 0, { c: 'pick', n: 0 }) !== null, 'cards cannot be spent away from a shrine');
}
{
    // a staff bolt, a firewall's front, a healer that cannot mend a healer
    const s = fresh('registry', 12);
    const h = s.heroes[0];
    const room = s.dun.rooms[1];
    const mk = (kind, x, z) => { const m = s.minions.find(q => q.kind === kind) || s.minions[0]; return Object.assign(m, { kind, x, z, state: 1, hp: D.MINIONS[kind].hp, maxHp: D.MINIONS[kind].hp, r: D.MINIONS[kind].r, act: 0, cd: 5, stunT: 9 }); };
    s.minions.forEach(m => { m.state = 2; });
    h.x = room.cx; h.z = room.z0 + 3; h.yaw = Math.PI;
    s.entered.fill(1);
    const g = mk('gremlin', room.cx, room.z0 + 9);
    const hp0 = g.hp;
    s.input[0] = Object.assign(S.blankInput(), { yaw: Math.PI, fire: true });
    ticks(s, 1);
    expect(g.hp < hp0, 'the staff hits what it is pointed at', Math.round(hp0 - g.hp) + ' damage in a second');
    // the firewall
    const f = Object.assign({}, g, { id: 999999, kind: 'shield', hp: 200, maxHp: 200, yaw: 0, stunT: 0, r: 0.6 });
    const front = S.damageEnemy(s, f, 50, { o: 0, src: 'bolt', fx: 0, fz: 30 });
    f.yaw = Math.PI;
    const back = S.damageEnemy(s, f, 50, { o: 0, src: 'bolt', fx: 0, fz: 30 });
    expect(front < back * 0.5, 'a firewall takes most of a shot from the front off, and none from behind', front + ' against ' + back);
}
{
    // down, revived, out, and a wipe
    const s = fresh('bin', 21);
    for (let i = 0; i < 4; i++) S.command(s, i, { c: 'pick', n: 0 });
    ticks(s, 0.2);
    const [a, b] = s.heroes;
    S.hurtHero(s, a, 1e6, 0);
    expect(a.down && !a.out && a.bleed > 20, 'at no health a hero is down, not dead');
    b.x = a.x + 1; b.z = a.z;
    ticks(s, RUN().down.revive + 0.3);
    expect(!a.down && a.hp > 0, 'a friend standing next to them brings them back', Math.round(a.hp) + ' health');
    s.heroes.forEach((o, k) => { if (k) { o.x = a.x + 6 + k * 3; } });
    a.safe = 0;
    S.hurtHero(s, a, 1e6, 0);
    ticks(s, RUN().down.bleed + 0.5);
    expect(a.out, 'nobody comes for 25 seconds and they are out');
    const cont = s.continues;
    s.heroes.forEach(h => S.hurtHero(s, h, 1e6, 0));
    ticks(s, RUN().wipeDelay + 0.3);
    expect(s.continues === cont - 1 && s.heroes.every(h => !h.down && !h.out && h.hp === h.maxHp), 'everybody down is a wipe: back up at the shrine, one continue fewer');
    for (let k = 0; k < 2; k++) { s.heroes.forEach(h => { h.safe = 0; S.hurtHero(s, h, 1e6, 0); }); ticks(s, RUN().wipeDelay + 0.3); }
    expect(s.over === 'lose', 'and out of continues, the run is over', s.over + ', ' + s.continues);
}
function RUN() { return D.RUN; }
{
    // levels and cards
    const s = fresh('bin', 5);
    const h = s.heroes[2];
    const lv = h.level;
    S.damageEnemy(s, Object.assign(s.minions[0], { state: 1, hp: 1 }), 10, { o: 0, src: 'bolt' });
    expect(h.xp > 0, 'a kill by somebody else gives this hero the xp too', h.xp.toFixed(1) + ' xp');
    for (let k = 0; k < 40; k++) S.damageEnemy(s, Object.assign(s.minions[k + 1], { state: 1, hp: 1 }), 10, { o: 1, src: 'bolt' });
    expect(h.level > lv && h.picks > 1, 'and levels give cards', 'level ' + h.level + ', ' + h.picks + ' cards');
    // fill a hero up and see that nothing goes over the top
    const t = s.heroes[3];
    t.picks = 60; S.rollOffer(s, t);
    for (let k = 0; k < 60 && t.offer; k++) S.command(s, 3, { c: 'pick', n: k % 3 });
    expect(t.skills.length <= D.MAX_SKILLS && t.skills.every(q => q.rank <= 3) && D.PASSIVES.every(p => (t.pas[p.id] || 0) <= p.max), 'never more than four skills, rank three, or a passive past its limit', t.skills.map(q => q.id + q.rank).join(' '));
}

{
    // what the sections are made of: a captain at the end of each, and an ambush now and then
    let ambush = 0, bad = [];
    for (const d of D.DUNGEONS) for (let seed = 1; seed <= 25; seed++) {
        const s = fresh(d.id, seed), last = s.dun.rooms.filter(r => r.kind === 'fight' && r.last);
        for (const r of last) { const c = s.minions.filter(m => m.room === r.i && m.captain); if (c.length !== 1 || c[0].captain !== d.captains[r.section].name) bad.push(d.id + '#' + seed + ' room ' + r.i); }
        if (s.minions.some(m => m.captain && !s.dun.rooms[m.room].last)) bad.push(d.id + '#' + seed + ' has one somewhere else');
        ambush += s.dun.rooms.filter(r => s.minions.some(m => m.room === r.i && m.wave)).length;
        if (new Set(s.minions.map(m => m.id)).size !== s.minions.length) bad.push(d.id + '#' + seed + ' reuses an id');
    }
    expect(!bad.length, 'every section ends with its own captain, and only there', bad.slice(0, 4).join('; '));
    expect(ambush > 10, 'and some rooms keep half of them back', ambush + ' ambushes in 75 dungeons');
}
{
    // an ambush does not open the gate early, and the rest do come
    let s = null, room = -1;
    for (let seed = 1; seed < 60 && room < 0; seed++) { s = fresh('bsod', seed); const w = s.minions.find(m => m.wave); if (w) room = w.room; }
    const all = s.minions.filter(m => m.room === room), first = all.filter(m => !m.wave), late = all.filter(m => m.wave);
    first.forEach(m => { m.state = 1; m.kind = 'gremlin'; m.stunT = 99; });
    first.forEach((m, i) => { if (i < first.length - 3) S.damageEnemy(s, m, 1e6, { o: 0, src: 'bolt' }); });
    expect(late.every(m => m.state === 0), 'the second half of an ambush waits');
    first.slice(-3).forEach(m => S.damageEnemy(s, m, 1e6, { o: 0, src: 'bolt' }));
    expect(late.every(m => m.state === 1) && !s.cleared[room], 'and comes when the first is nearly gone, with the gate still shut', late.length + ' of them');
    late.forEach(m => { m.kind = 'gremlin'; S.damageEnemy(s, m, 1e6, { o: 0, src: 'bolt' }); });
    expect(!!s.cleared[room], 'and the room is clear once they are dead too');
}
{
    // two people's skills meeting, and the cards that came with them
    const s = fresh('registry', 12), h = s.heroes[0], hit = (m, src, o = 0) => S.damageEnemy(s, m, 20, { o, src, fx: 0, fz: 0 });
    const mk = i => Object.assign(s.minions[i], { kind: 'gremlin', state: 1, hp: 1e5, maxHp: 1e5, slowT: 0, stunT: 0 });
    const plain = hit(mk(0), 'fireball'), cold = mk(1);
    Object.assign(cold, { slowT: 2, slow: 0.4 });
    const shock = hit(cold, 'fireball', 1), again = hit(cold, 'fireball', 1);
    expect(shock > plain * 1.4 && again < shock, 'fire on something frozen hits harder, once per freeze', plain + ', ' + shock + ', then ' + again);
    const wet = Object.assign(mk(2), { slowT: 2, slow: 0.4 });
    hit(wet, 'chainlightning');
    expect(wet.stunT > 0 && wet.slowT === 0, 'and storm on it stops it where it stands');
    const bolt = Object.assign(mk(3), { slowT: 2, slow: 0.4 });
    hit(bolt, 'bolt');
    expect(bolt.slowT > 0, 'a staff bolt does not use the ice up');
    h.pas.crit = 3;
    const sum = []; for (let i = 0; i < 400; i++) { const m = mk(4); const b = m.hp; hit(m, 'magicmissile'); sum.push(b - m.hp); }
    const twice = sum.filter(v => v > 30).length / 400;
    expect(twice > 0.2 && twice < 0.4, 'buffer overflow at three doubles about three hits in ten', pct(twice));
    h.pas = { cache: 2 }; h.skills = [{ id: 'fireball', rank: 1, cd: 5 }];
    S.damageEnemy(s, Object.assign(mk(5), { hp: 1 }), 10, { o: 0, src: 'bolt' });
    expect(Math.abs(h.skills[0].cd - 4.2) < 0.01, 'cache hit takes time off for a kill', h.skills[0].cd.toFixed(1) + 's left of 5');
    h.pas = { restore: 1 }; h.safe = 0;
    S.hurtHero(s, h, 1e6, 0);
    const saved = !h.down && h.hp > 0;
    h.safe = 0;
    S.hurtHero(s, h, 1e6, 0);
    expect(saved && h.down, 'and a restore point saves you once, not twice');
    // what is in the horse
    const n0 = s.minions.length, horse = Object.assign(s.minions[6], { kind: 'trojan', state: 1, hp: 1 });
    S.damageEnemy(s, horse, 10, { o: 0, src: 'bolt' });
    expect(s.minions.length === n0 + D.MINIONS.trojan.spill.n && !s.cleared[horse.room], 'a trojan has something in it, and the room is not clear until that is dead', (s.minions.length - n0) + ' came out');
}

{
    // a bot gets away from anywhere a hero can stand. The route goes from cell to cell, and up
    // against a pillar the next one can be on its far side: one leaned on it for half an hour
    // while the other three were dead, and nobody could finish the run
    let tried = 0, hidden = 0; const left = [], leaning = [];
    for (const d of D.DUNGEONS) for (const seed of [3, 1016, 111866]) {
        const s = fresh(d.id, seed), W = s.dun.world, h = s.heroes[0], to = 6;
        s.minions.forEach(m => { m.state = 2; m.hp = 0; });
        if (s.shrine) s.shrine.done = true;
        s.phase = 'live'; s.frontier = to;
        for (let i = 0; i < to; i++) { s.cleared[i] = s.entered[i] = 1; if (s.dun.rooms[i].gate >= 0) s.gateOpen[s.dun.rooms[i].gate] = 1; }
        s.heroes.forEach((o, i) => { if (i) { o.out = true; o.hp = 0; } });
        const spots = [];
        for (const rm of s.dun.rooms.slice(1, 4)) for (let x = rm.x0 + 1; x < rm.x1 - 1; x += 0.25) for (let z = rm.z0 + 1; z < rm.z1 - 1; z += 0.5) {
            // the ground is flat under all of a hero, as the sim asks it, and the map calls it blocked
            const r = D.RUN.hero.radius * 0.7, clear = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => W.at(x + a, z + b) < 0.2);
            if (clear && !W.passable[W.navCell(x, z)]) spots.push([x, z]);
        }
        for (let n = 0; n < spots.length; n += 3) {
            const [x, z] = spots[n], brain = S.newBrain(seed + n, { pick: 'random' });
            Object.assign(h, { x, z, y: 0, vx: 0, vz: 0, vy: 0, hp: h.maxHp, down: false, out: false });
            let far = 0;
            for (let t = 0; t < S.HZ * 6 && far < 4; t++) { S.think(s, 0, brain); S.step(s); s.ev.length = 0; far = Math.max(far, Math.hypot(h.x - x, h.z - z)); }
            // and so does a minion: a spooler that never came round its pillar kept the door shut
            const m = Object.assign(s.minions[0], { kind: 'spooler', state: 1, hp: 1e6, maxHp: 1e6, r: 0.62, x, z, kx: 0, kz: 0, cd: 0, act: 0, stunT: 0, slowT: 0, slow: 0, tgt: null, think: 0, routeT: 0, jam: 0, free: 0, field: null });
            // with somebody to go to straight through whatever it is leaning on
            const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => W.at(x + a * 0.9, z + b * 0.9) > 1.3);
            const far2 = side && [7, 6, 5, 4].find(q => W.passable[W.navCell(x + side[0] * q, z + side[1] * q)] && !W.clearLine(x, 1.2, z, x + side[0] * q, 1.2, z + side[1] * q));
            const hx = far2 ? x + side[0] * far2 : 0, hz = far2 ? z + side[1] * far2 : 0;
            let went = far2 ? 0 : 9, saw = false;
            if (far2) hidden++;
            for (let t = 0; t < S.HZ * 8 && !saw && went < 1.5; t++) {
                Object.assign(h, { x: hx, z: hz, y: 0, vx: 0, vz: 0, hp: h.maxHp, down: false, out: false });
                S.step(s); s.ev.length = 0; saw = m.act > 0; went = Math.max(went, Math.hypot(m.x - x, m.z - z));
            }
            if (!saw && went < 1.5) leaning.push(d.id + '#' + seed + ' ' + x + ',' + z + ' got ' + went.toFixed(1) + 'm');
            Object.assign(m, { state: 2, hp: 0 }); s.proj.length = 0;
            tried++;
            if (far < 4) left.push(d.id + '#' + seed + ' ' + x + ',' + z + ' got ' + far.toFixed(1) + 'm');
        }
    }
    expect(tried > 60 && !left.length, 'a bot walks away from every pillar it can lean on', tried + ' spots' + (left.length ? ', stuck at ' + left.length + ': ' + left.slice(0, 5).join('; ') : ''));
    // the one that did it: its route went on through the pillar, dead ahead, so it never slid off
    {
        const s = fresh('bsod', 1000), m = s.minions.find(q => q.id === 128);
        s.minions.forEach(q => { if (q !== m) { q.state = 2; q.hp = 0; } });
        s.shrine.done = true; s.phase = 'live'; s.frontier = 2;
        for (const i of [0, 1]) { s.cleared[i] = s.entered[i] = 1; if (s.dun.rooms[i].gate >= 0) s.gateOpen[s.dun.rooms[i].gate] = 1; }
        s.entered[2] = 1;
        Object.assign(m, { kind: 'spooler', state: 1, hp: 1e6, maxHp: 1e6, x: 2.5, z: 61.75 });
        let went = 0, shot = false;
        for (let t = 0; t < S.HZ * 8 && !shot; t++) {
            s.heroes.forEach((h, i) => Object.assign(h, { x: -1.4 - i * 1.9, z: 61.62, y: 0, vx: 0, vz: 0, hp: h.maxHp, down: false, out: false }));
            S.step(s); s.ev.length = 0; went = Math.max(went, Math.hypot(m.x - 2.5, m.z - 61.75)); shot = m.act > 0;
        }
        hidden++;
        if (!shot) leaning.push('bsod#1000 2.5,61.75 got ' + went.toFixed(1) + 'm');
    }
    expect(hidden > 40 && !leaning.length, 'and a minion comes round one to get at somebody', hidden + ' spots' + (leaning.length ? ', stuck at ' + leaning.length + ': ' + leaning.slice(0, 5).join('; ') : ''));
}

// ===================================================================
section('the wire');
// ===================================================================
{
    const W = load(), S2 = W.DZ_SIM;
    const host = S.newRun({ seed: 31337, dungeon: 'bsod', stats: true, players: SEATS });
    const brains = host.heroes.map((h, i) => S.newBrain(i + 1, { pick: 'random' }));
    // play until a crowd is awake, then measure what one snapshot costs
    let biggest = 0, crowd = 0, sizes = [];
    for (let t = 0; t < S.HZ * 240 && !host.over; t++) {
        brains.forEach((b, i) => S.think(host, i, b));
        S.step(host);
        host.ev.length = 0;
        if (t % 4 === 0) {
            const json = JSON.stringify(S.snapshot(host, null, [1, 2, 3]));
            sizes.push(json.length);
            const awake = host.minions.filter(m => m.state === 1).length;
            if (json.length > biggest) { biggest = json.length; crowd = awake; }
        }
    }
    const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    // over the relays: 5 a second, through four relays, about 1.4 times the bytes once it is encrypted and signed
    const mbMin = avg * 1.4 * 5 * 60 * 4 / 1048576;
    expect(biggest < 6000, 'the biggest snapshot of a hard run stays small', biggest + ' bytes, with ' + crowd + ' awake');
    expect(mbMin < 3, 'and on average it fits the relays\' budget of 3MB a minute for the host', mbMin.toFixed(2) + 'MB a minute over four, ' + Math.round(avg) + ' bytes a snapshot');
    // a guest builds the same dungeon from the seed and draws the rest from the snapshot
    const guest = S2.newRun({ seed: 31337, dungeon: 'bsod', players: SEATS });
    guest.guessing = true;
    S2.applySnapshot(guest, JSON.parse(JSON.stringify(S.snapshot(host, null, [1, 2, 3], true))));
    const hAgree = host.heroes.every((h, i) => Math.hypot(h.x - guest.heroes[i].x, h.z - guest.heroes[i].z) < 0.3 && Math.abs(h.hp - guest.heroes[i].hp) <= 1 && h.level === guest.heroes[i].level && h.skills.length === guest.heroes[i].skills.length);
    expect(hAgree, 'a guest agrees where the heroes are, their health, levels and skills');
    const awakeH = host.minions.filter(m => m.state === 1).map(m => m.id).sort().join();
    const awakeG = guest.minions.filter(m => m.state === 1).map(m => m.id).sort().join();
    expect(awakeH === awakeG, 'and which minions are awake, without being sent the sleeping ones', host.minions.filter(m => m.state === 1).length + ' awake');
    expect(host.frontier === guest.frontier && Array.from(host.gateOpen).join() === Array.from(guest.gateOpen).join(), 'and which gates are open');
    // a wipe on the host rebuilds the rooms on the guest from the seed too
    // (nobody with a restore point left, or it is not a wipe)
    host.heroes.forEach(h => { h.pas.restore = 0; h.safe = 0; S.hurtHero(host, h, 1e6, 0); });
    for (let t = 0; t < S.HZ * 4; t++) S.step(host);
    S2.applySnapshot(guest, JSON.parse(JSON.stringify(S.snapshot(host, null, [], true))));
    const sameAfter = host.minions.filter(m => m.state === 0).length > 0 && host.minions.filter(m => m.state === 0).map(m => m.id + m.kind + m.x.toFixed(1)).join() === guest.minions.filter(m => m.state === 0).map(m => m.id + m.kind + m.x.toFixed(1)).join();
    expect(host.attempt === guest.attempt && sameAfter, 'and after a wipe a guest rebuilds the same fresh minions as the host', 'attempt ' + guest.attempt);
}

// ===================================================================
section('balance: parties of bots, many runs of every dungeon');
// ===================================================================
// The runs are seeded, but which of them a party wins is not the same on every machine:
// a different V8 or another CPU rounds a few sums differently, and a bot run is chaotic
// enough to go another way from there (the blue screen measured 33% on CI's x64, 31% on
// an arm64 Mac with the same Node 20, 25% on Node 26). So the rates below are judged as
// what they are, a sample: a check fails when the whole of its 95% interval is outside the
// target, which is drift, and not when one machine's seeds land a point under the line.
// DZ_SEED moves the seeds, to see that for yourself.
const RUNS = +(process.env.DZ_RUNS || 72);
const SEED0 = +(process.env.DZ_SEED || 1000);
const jobs = [];
for (const d of D.DUNGEONS) for (let k = 0; k < RUNS; k++) jobs.push({ dungeon: d.id, seed: SEED0 + k * 7919 });
// half the cores: the runs make garbage, and the collector's threads are shared
const nWorkers = Math.max(1, Math.min(+process.env.DZ_THREADS || Math.floor(os.cpus().length / 2), 6, jobs.length));
const results = (await Promise.all(Array.from({ length: nWorkers }, (_, w) => new Promise((res, rej) => {
    const mine = jobs.filter((_, k) => k % nWorkers === w);
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: mine } });
    wk.on('message', res);
    wk.on('error', rej);
})))).flat();
console.log('        ' + results.length + ' runs on ' + nWorkers + ' threads in ' + Math.round((Date.now() - STARTED) / 1000) + 's');
const by = {};
for (const r of results) (by[r.dungeon] = by[r.dungeon] || []).push(r);
const mean = (a, f) => a.length ? a.reduce((s, r) => s + f(r), 0) / a.length : NaN;
// Wilson's 95% interval for k out of n, and whether any of it is inside [lo, hi]
function wilson(k, n) {
    if (!n) return [0, 1];
    const z = 1.96, p = k / n, d = 1 + z * z / n;
    const mid = (p + z * z / (2 * n)) / d, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return [Math.max(0, mid - half), Math.min(1, mid + half)];
}
const near = (k, n, [lo, hi]) => { const [a, b] = wilson(k, n); return b >= lo && a <= hi; };
const rate = (k, n) => pct(k / Math.max(1, n)) + ' of ' + n + ', 95% ' + wilson(k, n).map(pct).join(' to ');
const TARGET = {
    // first: how often a party that reaches the boss kills it at the first go.
    // downs: how many times somebody goes down while it is up, over every go at it
    bin: { clear: [0.85, 1], time: [2.5, 8], lv: [4, 9], first: [0.85, 1], downs: [0, 3] },
    registry: { clear: [0.55, 0.97], time: [3.5, 11], lv: [5.5, 11], first: [0.5, 0.92], downs: [3, 14] },
    bsod: { clear: [0.3, 0.85], time: [4.5, 14], lv: [6.5, 13], first: [0.3, 0.85], downs: [6, 22] }
};
const clear = {}, firstGo = {}, bossDowns = {};
for (const d of D.DUNGEONS) {
    const rs = by[d.id], wins = rs.filter(r => r.win), T = TARGET[d.id];
    const c = wins.length / rs.length;
    clear[d.id] = c;
    expect(rs.every(r => !r.timeout), d.name + ': no run gets stuck', rs.filter(r => r.timeout).map(r => r.seed + ' at room ' + r.frontier).join(', '));
    expect(near(wins.length, rs.length, T.clear), d.name + ' (' + d.tier + ') is cleared ' + pct(T.clear[0]) + ' to ' + pct(T.clear[1]) + ' of the time', rate(wins.length, rs.length));
    const mins = mean(wins, r => r.t) / 60;
    expect(mins >= T.time[0] && mins <= T.time[1], 'a clear takes ' + T.time[0] + ' to ' + T.time[1] + ' minutes of bot time', mins.toFixed(1) + ' minutes on average');
    const boss = mean(wins, r => r.bossT);
    expect(boss >= 40 && boss <= 240, 'the boss takes 40s to 4 minutes', Math.round(boss) + 's on average');
    const lv = mean(rs.filter(r => r.bossAt >= 0), r => r.lv);
    expect(lv >= T.lv[0] && lv <= T.lv[1], 'the party reaches the boss at level ' + T.lv[0] + ' to ' + T.lv[1], lv.toFixed(1));
    const met = rs.filter(r => r.bossTries > 0);
    const firstK = met.filter(r => r.win && r.bossTries === 1).length, first = firstK / Math.max(1, met.length);
    firstGo[d.id] = first;
    expect(near(firstK, met.length, T.first), 'a party that reaches ' + D.BOSSES[d.boss].name + ' kills it at the first go ' + pct(T.first[0]) + ' to ' + pct(T.first[1]) + ' of the time', rate(firstK, met.length));
    const bd = mean(met, r => r.bossDowns);
    bossDowns[d.id] = bd;
    expect(bd >= T.downs[0] && bd <= T.downs[1], 'and somebody goes down ' + T.downs[0] + ' to ' + T.downs[1] + ' times while it is up', bd.toFixed(1) + ' on average');
    const fails = rs.filter(r => !r.win);
    const early = fails.filter(r => r.frontier <= 2).length;
    expect(early <= Math.max(1, rs.length * 0.06), 'and when it fails it is rarely in the first two rooms', early + ' of ' + fails.length + ' failures');
    if (process.env.DZ_TABLE) console.log('        ' + d.id + ': downs ' + mean(rs, r => r.downs).toFixed(1) + ', wipes ' + mean(rs, r => r.wipes).toFixed(2) + ', revives ' + mean(rs, r => r.revives).toFixed(1) + ', kills ' + mean(rs, r => r.kills).toFixed(0) + ', fails at ' + fails.map(r => r.frontier + '/' + r.rooms).join(' '));
}
expect(clear.bin > clear.registry && clear.registry > clear.bsod, 'easy is easier than normal, and normal than hard', pct(clear.bin) + ' > ' + pct(clear.registry) + ' > ' + pct(clear.bsod));
// and so are the bosses. Few parties reach the blue screen, so how often they beat it at the first
// go moves a lot between machines; how often somebody goes down while it is up does not
expect(firstGo.bin > firstGo.registry && bossDowns.bin < bossDowns.registry && bossDowns.registry < bossDowns.bsod, 'and so are the bosses: beaten less often at the first go, and more people go down',
    pct(firstGo.bin) + ' > ' + pct(firstGo.registry) + ' at the first go, ' + bossDowns.bin.toFixed(1) + ' < ' + bossDowns.registry.toFixed(1) + ' < ' + bossDowns.bsod.toFixed(1) + ' downs');
{
    // what a card is worth: damage done and health saved, per second somebody owned it
    const value = {}, own = {}, pickN = {};
    for (const r of results) {
        for (const k in r.own) own[k] = (own[k] || 0) + r.own[k];
        for (const k in r.dmg) value[k] = (value[k] || 0) + r.dmg[k];
        for (const k in r.saved) value[k] = (value[k] || 0) + r.saved[k];
        for (const k in r.picks) pickN[k] = (pickN[k] || 0) + r.picks[k];
    }
    const per = D.SKILLS.map(sk => ({ id: sk.id, v: (value[sk.id] || 0) / Math.max(1, own[sk.id] || 0), own: own[sk.id] || 0, picks: pickN[sk.id] || 0 }));
    const sorted = per.map(p => p.v).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const strong = per.filter(p => p.v > median * 3), weak = per.filter(p => p.v < median * 0.33);
    if (process.env.DZ_TABLE) per.slice().sort((a, b) => b.v - a.v).forEach(p => console.log('        ' + p.id.padEnd(15) + (p.v / median).toFixed(2) + 'x the median, ' + p.picks + ' picks'));
    expect(per.every(p => p.picks >= results.length * 0.15), 'every skill gets picked', per.map(p => p.id + ' ' + p.picks).join(', '));
    expect(!strong.length, 'no skill does more than three times the median per second owned', strong.map(p => p.id + ' ' + (p.v / median).toFixed(1) + 'x').join(', '));
    expect(!weak.length, 'and none does less than a third of it', weak.map(p => p.id + ' ' + (p.v / median).toFixed(2) + 'x').join(', '));
    // and what a party carrying it does, on the dungeons that can be lost. Measured from the
    // second shrine, with what the party held there: counted at the end, every card would look
    // good, because a party that got further had picked more of them
    const hard = results.filter(r => r.dungeon !== 'bin' && r.mid);
    const base = hard.filter(r => r.win).length / hard.length;
    const swing = [];
    for (const sk of D.SKILLS) {
        const w = hard.filter(r => r.mid.skills.includes(sk.id)), wo = hard.filter(r => !r.mid.skills.includes(sk.id));
        if (w.length < 8 || wo.length < 8) continue;
        const pw = w.filter(r => r.win).length / w.length, po = wo.filter(r => r.win).length / wo.length;
        // the gap between two samples, less 1.96 standard errors of it
        const se = Math.sqrt(pw * (1 - pw) / w.length + po * (1 - po) / wo.length);
        swing.push({ id: sk.id, d: pw - po, n: w.length, sure: Math.max(0, Math.abs(pw - po) - 1.96 * se) });
    }
    if (process.env.DZ_TABLE) swing.forEach(q => console.log('        ' + q.id.padEnd(15) + 'with it ' + (q.d >= 0 ? '+' : '') + pct(q.d) + ' (' + q.n + ' runs)'));
    const outliers = swing.filter(q => q.sure > 0.3);
    expect(!outliers.length, 'no skill held at the second shrine moves a party\'s clear rate by more than 30 points either way', outliers.map(q => q.id + ' ' + pct(q.d)).join(', ') || hard.length + ' runs got there, ' + pct(base) + ' of them cleared');
    const pasSwing = [];
    for (const p of D.PASSIVES) {
        const w = hard.filter(r => r.mid.pas.includes(p.id)), wo = hard.filter(r => !r.mid.pas.includes(p.id));
        if (w.length < 8 || wo.length < 8) continue;
        const pw = w.filter(r => r.win).length / w.length, po = wo.filter(r => r.win).length / wo.length;
        const se = Math.sqrt(pw * (1 - pw) / w.length + po * (1 - po) / wo.length);
        pasSwing.push({ id: p.id, d: pw - po, sure: Math.max(0, Math.abs(pw - po) - 1.96 * se) });
    }
    const pasOut = pasSwing.filter(q => q.sure > 0.3);
    expect(D.PASSIVES.every(p => (pickN['pas:' + p.id] || 0) >= results.length * 0.1), 'every passive gets picked', D.PASSIVES.map(p => p.id + ' ' + (pickN['pas:' + p.id] || 0)).join(', '));
    expect(!pasOut.length, 'and none of them moves the clear rate by more than 30 points', pasOut.map(q => q.id + ' ' + pct(q.d)).join(', '));
}

// ===================================================================
section('wired into the site');
// ===================================================================
{
    const index = read('index.html');
    const sw = read('sw.js');
    const later = (sw.match(/PRECACHE_LATER = \[([\s\S]*?)\]/) || [])[1] || '';
    const np = read('games/netplay.js');
    const files = ['games/dungeonz/dungeonz-data.js', 'games/dungeonz/dungeonz-sim.js', 'games/dungeonz/dungeonz-gl.js', 'games/dungeonz/dungeonz-audio.js', 'games/dungeonz/dungeonz.js', 'games/ps1/ps1-world.js', 'games/ps1/ps1-gl.js', 'games/ps1/ps1-audio.js'];
    for (const f of files) {
        expect(fs.existsSync(path.join(ROOT, f)) && !index.includes(f), f + ' exists, and is not in the first load');
        expect(later.includes("'/" + f + "'"), 'and the service worker keeps it for later');
        expect(np.includes("'" + f + "'"), 'and the lobby knows it');
    }
    expect(later.includes("'/games/dungeonz/dungeonz.css'") && !read('css/style.css').includes('.dz-'), 'its stylesheet comes with it, not with the desktop');
    const ui = read('games/dungeonz/dungeonz.js');
    expect(/transport\.kind === 'bus'/.test(ui) && /const onRelays = g =>/.test(ui), 'it eases off over the relays, and asks each time');
    expect(/net:down/.test(ui) && /net:up/.test(ui) && /player-leave/.test(ui), 'it hears the line going quiet, coming back, and people leaving');
    const css = read('games/dungeonz/dungeonz.css') + read('css/style.css');
    const used = [...new Set([...ui.matchAll(/class="([^"$]*)"/g)].flatMap(m => m[1].split(/\s+/)))].filter(c => /^(dz|wz)-/.test(c));
    const unstyled = used.filter(c => !new RegExp('\\.' + c + '[\\s,:{.\\[>]').test(css));
    expect(!unstyled.length, 'every class it uses has a style', unstyled.join(', '));
    expect(index.includes("startMenuAction('dungeonz')"), 'it is in the start menu');
    expect(/openDungeonz: 'dungeonz'/.test(read('js/web.js')) && read('404.html').includes("'dungeonz'"), 'and has an address, /dungeonz');
}

console.log('\n' + (failures ? failures + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed') + ' in ' + Math.round((Date.now() - STARTED) / 1000) + 's');
process.exit(failures ? 1 : 0);

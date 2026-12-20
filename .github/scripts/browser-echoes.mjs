import { mockGiscus } from './mock-giscus.mjs';
// ===================================================================
// browser-echoes.mjs — play "echoes of the tide" in a real browser
//
// check-echoes.mjs proves the rules are sound with no DOM in the room.
// This one proves the game is playable: boot the desktop, open the RPG,
// roll a character, sail, fight whatever is in the corridor, put a line
// in the water, and take something off the anvil — clicking real
// buttons the whole way, and failing on the first JavaScript error.
//
// Needs a static server on :8099 and playwright's chromium.
// ===================================================================
import { chromium } from 'playwright';
import fs from 'fs';

const BASE = process.env.SITE_URL || 'http://localhost:8099/index.html';
const SHOTS = '.ci-shots';
fs.mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const ok = m => console.log('  ok    ' + m);
const bad = (m, d) => { failures++; console.log('  FAIL  ' + m + (d ? '\n        ' + d : '')); };
const expect = (c, m, d) => c ? ok(m) : bad(m, d);
const section = n => console.log('\n== ' + n + ' ==');

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-audio-output'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 } });
await mockGiscus(ctx);
// the welcome popup evicts whatever dialog is on screen 1.4s after boot
await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); } catch (e) { } });
const errors = [];

const page = await ctx.newPage();
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => {
    const t = m.text();
    // github's api says no to a rate limited runner without a cors header, and the
    // browser logs that as an error. The boards cope, and a release should not wait on it.
    if (m.type() === 'error' && !/ERR_|404|504|Failed to load resource|api\.github\.com.*CORS policy/.test(t)) errors.push('console: ' + t);
});

// click a button in the game window by its visible text
async function click(text, opts) {
    const o = opts || {};
    const btn = page.locator('.et-body button', { hasText: text }).first();
    await btn.waitFor({ timeout: o.timeout || 8000 });
    await btn.click();
    await page.waitForTimeout(o.wait || 260);
}
const has = async text => (await page.locator('.et-body', { hasText: text }).count()) > 0;
const state = () => page.evaluate(() => {
    const raw = localStorage.getItem('ECHOES_OF_THE_TIDE_SAVE');
    return raw ? JSON.parse(raw) : null;
});

// ---------- driving the overworld ----------
// The diver is moved by held keys, one tile per eight frames, so the test
// holds a key and waits for the tile to actually change rather than
// guessing at frame timings.
const KEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const where = () => page.evaluate(() => window.ET_ENGINE.where());

// exactly one tile: hold the key only until the step has started, so the
// held-key loop cannot slip a second step in behind it
async function stepOnce(dir) {
    const from = await where();
    if (!from) return null;
    await page.keyboard.down(KEY[dir]);
    let started = false;
    for (let i = 0; i < 30 && !started; i++) {
        await page.waitForTimeout(20);
        const now = await where();
        if (!now) break;
        if (now.walking || now.x !== from.x || now.y !== from.y || now.map !== from.map) started = true;
        if (now.saying || now.screen !== 'world') break;
    }
    await page.keyboard.up(KEY[dir]);
    for (let i = 0; i < 30; i++) {                 // let the step land
        const now = await where();
        if (!now || !now.walking) break;
        await page.waitForTimeout(25);
    }
    await page.waitForTimeout(60);
    return await where();
}

// a story beat can open on any step; play it out and carry on
async function clearDialogue() {
    for (let i = 0; i < 12; i++) {
        const opts = page.locator('.et-body button[data-a="say"]:not([disabled])');
        if (!await opts.count()) return;
        await opts.first().click();
        await page.waitForTimeout(400);
    }
}

// shortest walk to a tile, over the map the diver is standing on
async function pathTo(tx, ty) {
    const here = await where();
    if (!here) return null;
    return page.evaluate(([mapId, sx, sy, gx, gy]) => {
        const W = window.ECHOES_WORLD;
        // a dungeon floor is generated, so take the live one rather than a lookup
        const map = window.ET_ENGINE.map() || W.mapById(mapId);
        const seen = { [sx + ',' + sy]: null };
        const queue = [[sx, sy]];
        while (queue.length) {
            const [x, y] = queue.shift();
            if (x === gx && y === gy) {
                const out = [];
                let k = x + ',' + y;
                while (seen[k]) { out.unshift(seen[k].dir); k = seen[k].from; }
                return out;
            }
            for (const dir of ['up', 'down', 'left', 'right']) {
                const d = W.DIRS[dir], nx = x + d[0], ny = y + d[1], key = nx + ',' + ny;
                if (key in seen || !W.walkable(map, nx, ny)) continue;
                seen[key] = { dir: dir, from: x + ',' + y };
                queue.push([nx, ny]);
            }
        }
        return null;
    }, [here.map, here.x, here.y, tx, ty]);
}

// walk to a tile and stop; returns false if the walk was interrupted
async function walkTo(tx, ty, depth) {
    await closeBand();
    await clearDialogue();
    const route = await pathTo(tx, ty);
    if (!route) return false;
    for (const dir of route) {
        const now = await stepOnce(dir);
        if (!now) return false;
        if (now.x === tx && now.y === ty && now.map === (await where()).map) return true;
        if (now.saying) { await closeBand(); continue; }
        if (now.screen === 'dialogue') { await clearDialogue(); continue; }
        // an ambush out of the kelp: fight it out, then pick the walk back up
        if (now.screen === 'combat') {
            await fightToTheEnd();
            return (depth || 0) < 2 ? walkTo(tx, ty, (depth || 0) + 1) : false;
        }
    }
    const end = await where();
    return !!end && end.x === tx && end.y === ty;
}

// swing until the fight has an outcome, then take the outcome
async function fightToTheEnd() {
    for (let i = 0; i < 60; i++) {
        const strike = page.locator('.et-body button[data-a="act:strike"]').first();
        if (!await strike.count() || await strike.isDisabled()) break;
        await strike.click();
        await page.waitForTimeout(140);
    }
    const done = page.locator('.et-body button[data-a="fight-done"]').first();
    if (await done.count()) { await done.click(); await page.waitForTimeout(450); }
    await clearDialogue();
}

// press on through a speech band until it closes
async function closeBand() {
    for (let i = 0; i < 12; i++) {
        const now = await where();
        if (!now || !now.saying) return true;
        await page.keyboard.press('Space');
        await page.waitForTimeout(220);
    }
    return false;
}

// turn to face a neighbouring tile without stepping onto it, then act
async function faceAndAct(tx, ty) {
    const here = await where();
    const dir = tx > here.x ? 'right' : tx < here.x ? 'left' : ty > here.y ? 'down' : 'up';
    await page.keyboard.down(KEY[dir]);
    await page.waitForTimeout(200);
    await page.keyboard.up(KEY[dir]);
    await page.waitForTimeout(150);
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
}

try {
    section('the game opens');
    await page.goto(BASE, { waitUntil: 'load' });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    await page.evaluate(() => { window.soundEnabled = false; localStorage.removeItem('ECHOES_OF_THE_TIDE_SAVE'); localStorage.removeItem('ECHOES_OF_THE_TIDE_SAVE_BACKUP'); });
    await page.evaluate(() => window.openEchoes());
    await page.waitForSelector('.et-body', { timeout: 15000 });
    ok('the window opens and the game files load');
    expect(await has('echoes of the tide'), 'the character sheet is on screen');
    expect(await page.locator('#et-seed').count() === 1, 'it asks for a seed');
    await page.screenshot({ path: SHOTS + '/echoes-1-create.png' });

    section('rolling a character');
    await page.fill('#et-name', 'ci dredger');
    await page.fill('#et-seed', '20260823');
    // spend the three free points on Might
    for (let i = 0; i < 3; i++) {
        await page.locator('.et-stats button[data-a="cre+"][data-x="might"]').first().click();
        await page.waitForTimeout(90);
    }
    const spent = await page.locator('.et-main', { hasText: '2 of 5 free points left' }).count();
    expect(spent > 0, 'the free attribute points are spendable');
    // spending a point re-renders the sheet; the typed name must survive it
    expect(await page.inputValue('#et-name') === 'ci dredger' && await page.inputValue('#et-seed') === '20260823',
        'and spending them does not wipe the name and seed you typed');
    await click('take the boat out', { wait: 900 });
    expect(await has('The Rust Shallows'), 'the run starts in the Rust Shallows');
    expect(await has('Act 1'), 'act one is on the board');
    expect(await page.locator('#et-world').count() === 1, 'and it drops you on the overworld, not a menu');
    const s0 = await state();
    expect(s0 && s0.save_version && s0.checksum, 'it saved immediately, with a version and a checksum');
    expect(s0 && s0.nemesis_roster && s0.nemesis_roster.length === 17, 'the admiralty of 17 was born', s0 && s0.nemesis_roster ? String(s0.nemesis_roster.length) : 'no roster');
    await page.screenshot({ path: SHOTS + '/echoes-2-harbour.png' });

    section('walking the landing');
    {
        const start = await where();
        expect(start && start.map === 'rust_harbour', 'the diver is standing on Vell\'s Landing', JSON.stringify(start));
        await page.screenshot({ path: SHOTS + '/echoes-2b-world.png' });
        const moved = await stepOnce('up');
        expect(moved && moved.y === start.y - 1, 'holding a key walks one tile', JSON.stringify(moved));
        // the Ash Acolyte stands at 12,14 and has something to say
        expect(await walkTo(11, 14), 'and the diver can be walked to a named tile', JSON.stringify(await where()));
        await faceAndAct(12, 14);
        const band = await where();
        expect(band && band.say && band.say.name === 'An Ash Acolyte',
            'facing an npc and pressing space opens a speech band', JSON.stringify(band && band.say));
        expect(band && band.say && band.say.line.length > 10, 'and the band has a line in it');
        await page.screenshot({ path: SHOTS + '/echoes-2c-npc.png' });
        expect(await closeBand(), 'and pressing on closes it again');
    }

    section('the drowned lords are on the wall');
    await click('admiralty');
    expect(await has('Deck Captain'), 'the roster screen renders');
    const lordRows = await page.locator('.et-nem-full').count();
    expect(lordRows === 17, 'seventeen lords listed', String(lordRows));
    expect(await has('"'), 'each one has a war-cry');
    await page.screenshot({ path: SHOTS + '/echoes-3-lords.png' });
    await click('back');

    section('a voyage, walked');
    // the boat is moored at 10,16; you take it by standing beside it and looking at it
    expect(await walkTo(11, 16), 'the diver can walk down to the mooring');
    await faceAndAct(10, 16);
    {
        const down = await where();
        expect(down && down.map === '@dungeon' && down.dungeon && down.dungeon.floor === 1,
            'looking at the boat puts you on the first floor of a voyage', JSON.stringify(down));
        const floor = await page.evaluate(() => window.ET_ENGINE.map());
        expect(floor && floor.rows.length > 8, 'the floor is a map, not a menu');
        expect(!await page.locator('.et-body button[data-a="node"]').count(),
            'and there is no node list left to click');
        const lift = floor.rows.some(r => r.indexOf('<') >= 0);
        expect(lift, 'the dive lift back to the surface is on it');
        await page.screenshot({ path: SHOTS + '/echoes-3b-voyage.png' });
    }
    // walk into the room, look at what is in it, and fight whatever that is
    let fought = false, turns = 0;
    while (turns++ < 12 && !fought) {
        const st = await where();
        if (!st || st.map !== '@dungeon') break;
        if (st.screen === 'event') { await page.locator('.et-body button[data-a="event"]').first().click(); await page.waitForTimeout(450); continue; }
        if (st.screen !== 'world') break;
        const live = await page.evaluate(() => window.ET_ENGINE.map());
        const node = Object.keys(live.markers || {}).find(k => live.markers[k].kind === 'node');
        if (node) {
            const [mx, my] = node.split(',').map(Number);
            if (await walkTo(mx, my + 1) !== true) break;
            await faceAndAct(mx, my);
            const now = await where();
            if (now && now.screen === 'combat') { fought = true; break; }
            continue;
        }
        // the room is cleared: the stairs down are where the creature was
        let stairs = null;
        for (let y = 0; y < live.rows.length && !stairs; y++) {
            const x = live.rows[y].indexOf('>');
            if (x >= 0) stairs = [x, y];
        }
        if (!stairs) break;
        if (await walkTo(stairs[0], stairs[1] + 1) !== true) break;
        await faceAndAct(stairs[0], stairs[1]);
    }
    expect(fought, 'walking into a room starts the fight that is in it');
    if (fought) {
        expect(await page.locator('#et-battle').count() === 1, 'the fight is drawn on a battle canvas');
        const painted = await page.evaluate(() => {
            const cv = document.querySelector('#et-battle');
            if (!cv) return 0;
            const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
            const seen = new Set();
            for (let i = 0; i < d.length; i += 4) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
            return seen.size;
        });
        expect(painted > 8, 'and the canvas has actually been painted', painted + ' distinct colours');
        await page.screenshot({ path: SHOTS + '/echoes-4-fight.png' });
        const foe = await page.locator('.et-foe-name').first().textContent();
        let rounds = 0;
        while (rounds++ < 40) {
            const strike = page.locator('.et-body button', { hasText: 'strike' }).first();
            if (!await strike.count() || await strike.isDisabled()) break;
            await strike.click();
            await page.waitForTimeout(150);
        }
        const over = await page.locator('.et-body button[data-a="fight-done"]').count();
        expect(over > 0, 'the fight resolves one way or the other', 'foe was ' + foe);
        expect(rounds < 40, 'and it resolves in under forty rounds', String(rounds));
        const done = page.locator('.et-body button[data-a="fight-done"]').first();
        console.log('        outcome: ' + (await done.textContent().catch(() => '?')));
        await done.click();
        await page.waitForTimeout(450);
    }
    // out of the voyage whichever way it ended — the lift, or waking up
    {
        for (let i = 0; i < 8; i++) {
            const st = await where();
            if (!st || st.map !== '@dungeon') break;
            if (st.screen === 'event') { await page.locator('.et-body button[data-a="event"]').first().click(); await page.waitForTimeout(450); continue; }
            if (st.screen !== 'world') break;
            const live = await page.evaluate(() => window.ET_ENGINE.map());
            let lift = null;
            for (let y = 0; y < live.rows.length && !lift; y++) { const x = live.rows[y].indexOf('<'); if (x >= 0) lift = [x, y]; }
            if (!lift) break;
            if (await walkTo(lift[0], lift[1] - 1) !== true) break;
            await faceAndAct(lift[0], lift[1]);
        }
        const out = await where();
        expect(out && out.map !== '@dungeon' && !out.dungeon, 'the dive lift puts you back on the surface', JSON.stringify(out));
    }
    expect(await page.locator('#et-world').count() === 1, 'and you come back up onto the overworld');

    section('through the door into the Grand Anvil');
    // the anvil hall is behind the door at 21,6
    expect(await walkTo(20, 6), 'the diver can walk to the door');
    await faceAndAct(21, 6);
    {
        const inside = await where();
        expect(inside && inside.map === 'grand_anvil', 'and the door warps you inside', JSON.stringify(inside));
        await page.screenshot({ path: SHOTS + '/echoes-4b-anvil.png' });
        expect(await walkTo(3, 5), 'you can reach the anvil');
        await faceAndAct(3, 4);
    }
    expect(await has('Rig Hook'), 'the pattern list shows what you can afford');
    await page.locator('.et-pattern[data-a="forge"]').first().click();
    await page.waitForTimeout(400);
    expect(await page.locator('#et-canvas').count() === 1, 'the heat & quench minigame is on a canvas');
    await page.screenshot({ path: SHOTS + '/echoes-5-forge.png' });
    // heat, then three strikes
    for (let i = 0; i < 5; i++) {
        const hit = page.locator('.et-body button[data-a="forge-hit"]').first();
        if (!await hit.count()) break;
        await page.waitForTimeout(500);
        await hit.click();
        await page.waitForTimeout(220);
    }
    expect(await has('put it on') || await has('forge again'), 'something comes off the anvil');
    const forged = await page.locator('.et-item b').first().textContent();
    console.log('        forged: ' + forged);
    await click('put it on', { wait: 300 });
    expect(await page.locator('#et-world').count() === 1, 'and putting it on returns you to the overworld');

    section('a line in the water');
    {
        // back out of the anvil hall and down to the mooring, where the
        // water is the only thing you can be facing
        expect(await walkTo(8, 11), 'the diver can walk back to the anvil hall door');
        await faceAndAct(8, 12);
        const out = await where();
        expect(out && out.map === 'rust_harbour', 'and the door puts you back on the landing', JSON.stringify(out));
        expect(await walkTo(11, 16), 'and down to the mooring');
        await faceAndAct(11, 17);
        expect(await has('put a line in') || await page.locator('.et-pattern[data-a="cast"]').count() > 0,
            'facing open water opens the fishing spots');
        // pick the first castable spot for the current tide
        const spot = page.locator('.et-pattern[data-a="cast"]').first();
        if (await spot.count()) { await spot.click(); await page.waitForTimeout(600); }
        if (await page.locator('.et-body button[data-a="reel"]').count()) {
            expect(true, 'the dredging minigame opens');
            await page.screenshot({ path: SHOTS + '/echoes-6-dredge.png' });
            // hold the line until something happens
            const reel = page.locator('.et-body button[data-a="reel"]').first();
            const box = await reel.boundingBox();
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            for (let i = 0; i < 200 && await page.locator('.et-body button[data-a="reel"]').count(); i++) {
                await page.waitForTimeout(250);
            }
            await page.mouse.up();
            await page.waitForTimeout(500);
            // landed, snapped, escaped, or it was fishing back and is now a fight
            const resolved = await page.locator('#et-world').count() > 0 || await page.locator('.et-body button[data-a="act:strike"]').count() > 0;
            expect(resolved, 'and the line resolves — landed, snapped, or it turned into a fight');
        } else {
            expect(await has('nothing is biting'), 'nothing was biting, which is a legal outcome');
        }
    }

    section('it survives a reload');
    const before = await state();
    await page.reload({ waitUntil: 'load' });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    await page.evaluate(() => window.openEchoes());
    await page.waitForSelector('.et-body', { timeout: 15000 });
    expect(await page.locator('#et-world').count() === 1, 'it comes back on the overworld after a reload');
    expect(await has('The Rust Shallows'), 'in the realm they were left in');
    await click('character');
    expect(await has('ci dredger'), 'and the same character is on the sheet');
    await click('back');
    const after = await state();
    expect(before && after && before.player.seed === after.player.seed, 'and on the same seed');
    await page.screenshot({ path: SHOTS + '/echoes-7-reloaded.png' });

    section('the hauler and the chart');
    {
        // the hauler is moored at 12,16, one berth along from your own boat
        expect(await walkTo(11, 16), 'the diver can walk to the berth');
        await faceAndAct(12, 16);
        const at = await where();
        expect(at && at.screen === 'berth', 'looking at the hauler opens the berth', JSON.stringify(at));
        expect(await has('the deep-water hauler'), 'and it names itself');
        expect(await page.locator('.et-realm').count() === 4, 'all four realms are on the manifest');
        // she offers exactly the realms you have been given, minus the one
        // you are standing in — never more, whatever the story has unlocked
        const save = await state();
        const unlocked = (save && save.player.realms_unlocked) || [];
        const wantSailable = unlocked.filter(r => r !== save.player.realm).length;
        const sailable = await page.locator('.et-realm[data-a="travel"]').count();
        expect(sailable === wantSailable, 'she offers the realms you have been given and no others',
            sailable + ' offered, ' + wantSailable + ' earned (' + unlocked.join(', ') + ')');
        const hereCard = await page.locator('.et-realm.here[data-a="travel"]').count();
        expect(hereCard === 0, 'and does not offer to take you where you already are');
        await page.screenshot({ path: SHOTS + '/echoes-7b-berth.png' });
        await click('stay ashore', { wait: 300 });
        expect(await page.locator('#et-world').count() === 1, 'staying ashore puts you back on the deck');

        await click('chart');
        expect(await has('go and stand at the hauler'), 'the chart says where crossings are made');
        expect(await page.locator('.et-realm[data-a="travel"]').count() === 0,
            'and does not make them itself');
        await click('back');
    }

    section('sending a drowned lord after somebody');
    {
        // a lord only becomes sendable once it has your blood on it, so give
        // one a grudge the way the game would and come back to the wall
        await page.evaluate(() => {
            const se = new window.SaveEngine('ECHOES_OF_THE_TIDE_SAVE');
            const doc = se.loadGame();
            doc.nemesis_roster[0].grudge = 3;
            doc.nemesis_roster[0].memories.push({
                event_type: 'killed_player', timestamp_game_day: 2,
                location: doc.player.realm, detail: 'killed you by physical'
            });
            se.saveGame({ player: doc.player, world_state: doc.world_state, nemesis_roster: doc.nemesis_roster, engine: doc.engine });
        });
        await page.reload({ waitUntil: 'load' });
        await page.keyboard.press('Enter');
        await page.waitForTimeout(900);
        await page.evaluate(() => window.openEchoes());
        await page.waitForSelector('.et-body', { timeout: 15000 });
        await click('admiralty');

        expect(await has('the courier'), 'the wall explains the courier');
        const sendables = await page.locator('.et-body button[data-a="lord-send"]').count();
        expect(sendables === 1, 'and only the lord that has actually killed you can be sent',
            sendables + ' sendable');

        await page.locator('.et-body button[data-a="lord-send"]').first().click();
        await page.waitForTimeout(400);
        const code = (await page.locator('.retro-dialog-pre').first().textContent()).trim();
        expect(code.length > 100, 'sending one produces a code', code.length + ' chars');
        await page.locator('.retro-dialog-overlay button').last().click();
        await page.waitForTimeout(200);

        // a second player, with their own storage and their own seed
        const other = await ctx.browser().newContext({ viewport: { width: 1180, height: 900 } });
        await other.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); } catch (e) { } });
        const p2 = await other.newPage();
        const errs2 = [];
        p2.on('pageerror', e => errs2.push(e.message));
        await p2.goto(BASE, { waitUntil: 'load' });
        await p2.keyboard.press('Enter');
        await p2.waitForTimeout(900);
        await p2.evaluate(() => { window.soundEnabled = false; localStorage.removeItem('ECHOES_OF_THE_TIDE_SAVE'); });
        await p2.evaluate(() => window.openEchoes());
        await p2.waitForSelector('.et-body', { timeout: 15000 });
        await p2.fill('#et-name', 'the other one');
        await p2.fill('#et-seed', '80808');
        await p2.locator('.et-body button', { hasText: 'take the boat out' }).first().click();
        await p2.waitForTimeout(900);
        await p2.locator('.et-body button', { hasText: 'admiralty' }).first().click();
        await p2.waitForTimeout(300);

        const before = await p2.locator('.et-nem-full').count();
        p2.once('dialog', d => d.accept(code));
        await p2.locator('.et-body button[data-a="lord-recv"]').first().click();
        await p2.waitForTimeout(700);
        const arrived = await p2.evaluate(() => {
            const doc = new window.SaveEngine('ECHOES_OF_THE_TIDE_SAVE').loadGame();
            const n = (doc.nemesis_roster || []).find(x => x.sent_by);
            return n ? { name: n.name, sent_by: n.sent_by, status: n.status, level: n.level, hp: n.combat_profile.max_hp } : null;
        });
        expect(!!arrived, 'and pasting it puts the lord on the other player\'s wall', JSON.stringify(arrived));
        expect(arrived && arrived.sent_by === 'ci dredger', 'carrying the name of whoever sent it',
            arrived && arrived.sent_by);
        expect(arrived && arrived.status === 'hunting', 'and it arrives hunting them');
        expect(arrived && arrived.hp > 0, 'with a combat profile computed on their side', arrived && String(arrived.hp));
        const after = await p2.locator('.et-nem-full').count();
        expect(after === before + 1, 'the wall is one longer', before + ' -> ' + after);

        // the arrival dialog is on top of the window now, which is the point —
        // close it before reaching for anything behind it
        const closeDialog = async () => {
            const btn = p2.locator('.retro-dialog-overlay button').last();
            if (await btn.count()) { await btn.click(); await p2.waitForTimeout(250); }
        };
        expect(await p2.locator('.retro-dialog-overlay').count() === 1,
            'the arrival is announced in a dialog, in front of the window it came from');
        await closeDialog();

        // the same lord cannot arrive twice
        p2.once('dialog', d => d.accept(code));
        await p2.locator('.et-body button[data-a="lord-recv"]').first().click();
        await p2.waitForTimeout(600);
        await closeDialog();
        const twice = await p2.locator('.et-nem-full').count();
        expect(twice === after, 'and it cannot arrive a second time', after + ' -> ' + twice);

        // and a paste of something else is refused rather than swallowed
        p2.once('dialog', d => d.accept('this is not a lord'));
        await p2.locator('.et-body button[data-a="lord-recv"]').first().click();
        await p2.waitForTimeout(600);
        await closeDialog();
        expect(await p2.locator('.et-nem-full').count() === twice, 'a paste of something else changes nothing');

        expect(errs2.length === 0, 'and none of it threw', errs2.slice(0, 3).join('; '));
        await p2.screenshot({ path: SHOTS + '/echoes-8-courier.png' });
        await other.close();
        // and put the first player back where the rest of the run expects them
        await click('back');
    }

    section('the codex and the skill trees render');
    await click('skills');
    expect(await has('Marrow-Smith') && await has('Tide-Weaver') && await has('Harpooner'),
        'all three trees are on the page');
    await click('back');
    await click('codex');
    expect(await has('The Great Submersion'), 'the codex has its first entry');
    await click('back');
    await click('chart');
    expect(await has('The Whispering Reefs'), 'the chart shows the realms you cannot reach yet');
    await click('back');

    section('the outer realms have somewhere to go');
    {
        // nothing here needs a save: walk the maps the module publishes
        const trouble = await page.evaluate(() => {
            const W = window.ECHOES_WORLD, out = [];
            const want = {
                whispering_reefs: 'echo_vault', leviathan_trench: 'heart_room', drowned_spire: 'ash_chapel'
            };
            for (const realm of Object.keys(want)) {
                const hub = W.MAPS[W.REALM_MAP[realm]];
                const inside = W.MAPS[want[realm]];
                if (!inside) { out.push(realm + ' has no interior'); continue; }
                const doors = Object.keys(hub.warps || {}).filter(k => hub.warps[k].map === want[realm]);
                if (!doors.length) out.push(realm + ': no door from ' + hub.id + ' to ' + want[realm]);
                if (!(inside.npcs || []).length) out.push(want[realm] + ' is empty');
                const back = Object.keys(inside.warps || {}).some(k => inside.warps[k].map === hub.id);
                if (!back) out.push(want[realm] + ' has no way back to ' + hub.id);
            }
            return out;
        });
        expect(trouble.length === 0, 'each outer realm has an interior with people in it and a door both ways',
            trouble.join('; '));
    }

    // ---------------------------------------------------------------
    // the first five minutes, as a new visitor gets them: opened from the
    // start menu on a desktop and on a phone, with nothing saved yet
    // ---------------------------------------------------------------
    for (const size of [{ width: 1280, height: 800, tag: 'desk' }, { width: 390, height: 844, tag: 'phone' }]) {
        const phone = size.width < 600;
        section('a first visit (' + size.tag + ' ' + size.width + 'x' + size.height + ')');
        const vctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: phone, isMobile: phone });
        await mockGiscus(vctx);
        await vctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (e) { } });
        const vp = await vctx.newPage();
        const verr = [];
        vp.on('pageerror', e => verr.push('pageerror: ' + e.message));
        // wait for a condition, and say what was there instead when it never comes
        const until = async (fn, arg, what, ms) => {
            try { await vp.waitForFunction(fn, arg, { timeout: ms || 10000 }); return true; } catch (e) {
                const ui = await vp.evaluate(() => window.ET_ENGINE && window.ET_ENGINE.ui()).catch(() => null);
                bad('waited for ' + what, 'saw ' + JSON.stringify(ui));
                return false;
            }
        };
        const ui = () => vp.evaluate(() => window.ET_ENGINE.ui());
        // re-measure right before every tap: the panel re-renders under us
        const press = async sel => {
            const el = vp.locator(sel).first();
            await el.waitFor({ state: 'visible', timeout: 8000 });
            await el.scrollIntoViewIfNeeded();
            if (phone) await el.tap(); else await el.click();
        };
        try {
            await vp.goto(BASE, { waitUntil: 'load' });
            await vp.waitForFunction(() => typeof startMenuAction === 'function');
            await vp.evaluate(() => document.getElementById('boot-screen')?.remove());
            await vp.evaluate(() => startMenuAction('echoes'));
            await until(() => document.querySelectorAll('.et-body .et-build').length === 4, null, 'the create screen');
            const look = await vp.evaluate(() => {
                const b = document.querySelector('.et-body');
                const cs = getComputedStyle(b);
                const lore = document.querySelector('.et-lorefold');
                return {
                    size: parseFloat(cs.fontSize), colour: cs.color, hidden: getComputedStyle(b.closest('.window-body') || b).visibility,
                    loreOpen: lore ? lore.open : null, seed: !!document.querySelector('#et-seed'),
                    wide: document.documentElement.scrollWidth - innerWidth
                };
            });
            expect(look.size >= 14, 'the game stylesheet is in: body text is at least 14px', JSON.stringify(look));
            expect(look.loreOpen === false, 'the long lore is folded away, not in the way', JSON.stringify(look));
            expect(look.seed, 'and the seed is still there for those who want it');
            expect(look.wide <= 1, 'nothing runs off the side of the screen', look.wide + 'px over');
            const art = await vp.evaluate(() => {
                const cv = document.querySelector('canvas[data-art="title"]');
                if (!cv) return 0;
                const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, seen = new Set();
                for (let i = 0; i < d.length; i += 16) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
                return seen.size;
            });
            expect(art > 20, 'the title is a drawn scene, not just words', art + ' colours');
            await vp.screenshot({ path: SHOTS + '/echoes-' + size.tag + '-1-create.png' });

            // a quick start: one tap spends the five points
            await press('.et-build[data-x="knife"]');
            await until(() => { const u = window.ET_ENGINE.ui(); return u && u.attributes && u.attributes.finesse > u.attributes.might; }, null, 'the knife build to spend the points');
            expect(await vp.locator('.et-main', { hasText: '0 of 5 free points left' }).count() === 1, 'a build spends all five free points');
            expect(await vp.locator('.et-build.on[data-x="knife"]').count() === 1, 'and shows which build is picked');
            await vp.fill('#et-name', 'first visit');
            await vp.fill('#et-seed', '20261220');
            if (phone) await press('.et-body [data-a="create"]');
            else { await vp.focus('#et-name'); await vp.keyboard.press('Enter'); }
            await until(() => { const w = window.ET_ENGINE.where(); return w && w.screen === 'world'; }, null, 'the overworld after ' + (phone ? 'a tap' : 'enter in the name field'));
            const bar = await vp.evaluate(() => {
                const t = document.querySelector('.et-tools'), r = t && t.getBoundingClientRect();
                return r ? { left: r.left, right: r.right, top: r.top, text: t.textContent } : null;
            });
            expect(bar && /save/.test(bar.text) && /sound/.test(bar.text) && /menu/.test(bar.text), 'the save, sound and menu are on the top bar', JSON.stringify(bar));
            expect(bar && bar.right <= size.width + 1 && bar.top >= 0 && bar.top < size.height, 'and the bar is on screen', JSON.stringify(bar));
            await vp.screenshot({ path: SHOTS + '/echoes-' + size.tag + '-2-world.png' });

            // the save you can find
            await press('.et-tools [data-a="save-now"]');
            await until(() => !!window.ET_ENGINE.ui().savedAt, null, 'a save time');
            expect(/^saved/.test(await vp.locator('.et-saved').textContent()), 'save now says it saved', await vp.locator('.et-saved').textContent());
            const stored = await vp.evaluate(() => { try { return JSON.parse(localStorage.getItem('ECHOES_OF_THE_TIDE_SAVE')).player.name; } catch (e) { return null; } });
            expect(stored === 'first visit', 'under the same storage key as ever', String(stored));

            // the sound toggle, kept apart from the run
            await press('.et-tools [data-a="sound"]');
            await until(() => window.ET_ENGINE.ui().muted === true, null, 'the game to be muted');
            expect(/sound off/.test(await vp.locator('.et-tools [data-a="sound"]').textContent()), 'the sound button says it is off');
            await press('.et-tools [data-a="sound"]');
            await until(() => window.ET_ENGINE.ui().muted === false, null, 'the sound back on');

            if (!phone) {
                section('the keyboard (' + size.tag + ')');
                await vp.evaluate(() => document.activeElement && document.activeElement.blur());
                await vp.keyboard.press('Escape');
                await until(() => window.ET_ENGINE.ui().screen === 'menu', null, 'esc to open the menu');
                expect(await vp.locator('.et-keys kbd').count() >= 6, 'the menu lists the keys');
                await vp.screenshot({ path: SHOTS + '/echoes-desk-3-menu.png' });
                await vp.keyboard.press('Escape');
                await until(() => window.ET_ENGINE.ui().screen === 'world', null, 'esc to close it again');
                await vp.keyboard.press('c');
                await until(() => window.ET_ENGINE.ui().screen === 'sheet', null, 'c for the character sheet');
                await vp.keyboard.press('Escape');
                await until(() => window.ET_ENGINE.ui().screen === 'world', null, 'esc back out of the sheet');
            }

            section('a fight that reads (' + size.tag + ')');
            expect(await vp.evaluate(() => window.ET_ENGINE.spar()), 'a seeded spar starts through the engine');
            await until(() => { const u = window.ET_ENGINE.ui(); return u.screen === 'combat' && document.querySelector('#et-battle'); }, null, 'the battle screen');
            const firstMove = await vp.evaluate(() => { const b = document.querySelector('.et-abils [data-key="1"]'); return b ? b.getAttribute('data-a') : null; });
            expect(firstMove === 'strike', 'strike is the first numbered move', String(firstMove));
            let blows = 0;
            while (blows++ < 40) {
                const u = await ui();
                if (!u.fight || u.fight.over) break;
                const before = u.fight.round;
                if (phone) await press('.et-abils [data-a="strike"]');
                else { await vp.evaluate(() => document.activeElement && document.activeElement.blur()); await vp.keyboard.press('1'); }
                if (!await until(r => { const f = window.ET_ENGINE.ui().fight; return !f || f.over || f.round !== r; }, before, 'the round to move on after a strike')) break;
            }
            const end = await ui();
            expect(end.fight && end.fight.over, 'the spar ends', JSON.stringify(end.fight));
            expect(end.fight && end.fight.pops > 0, 'and hits were shown on the picture as numbers', JSON.stringify(end.fight));
            const place = await vp.evaluate(() => {
                const o = document.querySelector('.et-outcome'), l = document.querySelector('.et-fightlog'), c = document.querySelector('#et-battle');
                if (!o) return null;
                const ro = o.getBoundingClientRect();
                return { below: ro.top >= c.getBoundingClientRect().bottom - 1, aboveLog: !l || ro.bottom <= l.getBoundingClientRect().top + 1, text: o.textContent };
            });
            expect(place && place.below && place.aboveLog, 'the outcome sits under the picture, above the log', JSON.stringify(place));
            await vp.screenshot({ path: SHOTS + '/echoes-' + size.tag + '-4-fight-end.png' });
            if (phone) await press('.et-outcome [data-a="fight-done"]');
            else { await vp.evaluate(() => document.activeElement && document.activeElement.blur()); await vp.keyboard.press('Enter'); }
            await until(() => window.ET_ENGINE.ui().screen === 'world', null, 'the way on from the outcome');

            section('continue (' + size.tag + ')');
            await vp.reload({ waitUntil: 'load' });
            await vp.waitForFunction(() => typeof startMenuAction === 'function');
            await vp.evaluate(() => document.getElementById('boot-screen')?.remove());
            await vp.evaluate(() => startMenuAction('echoes'));
            await until(() => { const w = window.ET_ENGINE && window.ET_ENGINE.where(); return w && w.screen === 'world'; }, null, 'the saved run to open straight onto the water');
            const again = await vp.locator('.et-saved').textContent().catch(() => '');
            expect(/^saved/.test(again), 'and it says when it was last saved', again);
        } catch (e) {
            bad('the first visit fell over (' + size.tag + ')', e.stack || e.message);
            await vp.screenshot({ path: SHOTS + '/echoes-' + size.tag + '-crash.png' }).catch(() => { });
        }
        expect(!verr.length, 'no javascript errors on the first visit (' + size.tag + ')', verr.slice(0, 6).join('\n        '));
        await vctx.close();
    }
} catch (e) {
    bad('the run fell over', e.stack || e.message);
    await page.screenshot({ path: SHOTS + '/echoes-crash.png' }).catch(() => { });
}

section('page errors');
expect(!errors.length, 'no javascript errors while playing', errors.slice(0, 8).join('\n        '));

await browser.close();
console.log('\n' + '='.repeat(58));
console.log(failures ? failures + ' browser checks failed' : 'all echoes browser checks passed');
process.exit(failures ? 1 : 0);

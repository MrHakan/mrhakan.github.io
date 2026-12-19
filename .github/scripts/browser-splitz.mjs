// browser-splitz.mjs - splitz 98 played in a real browser: opened from the
// start menu into a desktop popup, walls built with real clicks, right
// clicks, keys and the toggle button until a stage is claimed, a stage of real
// unfrozen play, a spark splitting on screen, pausing from the desktop, the
// stage 5 achievement, a game over, the saves, the standalone page, and a
// phone with real taps and a two finger tap. Own server, no outside traffic.
// The ?test=1 hook only freezes and places sparks (so the clicks are
// deterministic) and winds the clock.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const SHOTS = path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });

async function context(opts) {
    const ctx = await browser.newContext(opts);
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked storage */ }
    });
    return ctx;
}
function watch(page) {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    return errors;
}
async function openGame(page) {
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
    await page.evaluate(() => startMenuAction('splitz'));
    const win = page.locator('.app-window.framed-splitz-window');
    await win.waitFor({ state: 'visible', timeout: 15000 });
    const handle = await win.locator('iframe.framed-game').elementHandle({ timeout: 15000 });
    const frame = await handle.contentFrame();
    await frame.waitForFunction(() => window.SPLITZ && document.querySelector('#overlay .primary'));
    return { win, frame };
}
// the same framed page, reloaded with the test hook and a fixed seed
async function withHook(frame, seed) {
    await frame.goto(BASE + '/games/splitz/?embed=1&test=1&seed=' + seed);
    await frame.waitForFunction(() => window.SPLITZ && SPLITZ.freeze && document.querySelector('#overlay .primary'));
}
const E = (frame, fn, arg) => frame.evaluate(fn, arg);
const st = frame => E(frame, () => {
    const s = SPLITZ.state;
    return { phase: s.phase, stage: s.stage, shields: s.shields, time: s.time, score: s.score, captured: s.captured, sparks: s.sparks.length, busy: SPLITZ.sim.busy(s), counts: { ...s.counts }, ui: SPLITZ.ui() };
});
const settle = frame => frame.waitForFunction(() => !SPLITZ.sim.busy(SPLITZ.state) || SPLITZ.state.phase !== 'play', null, { timeout: 10000 });
const pos = (frame, c, r) => E(frame, ([c, r]) => SPLITZ.cellPos(c, r), [c, r]);
async function clickCell(frame, c, r, button = 'left') {
    await frame.locator('#field').click({ position: await pos(frame, c, r), button });
}
const U = 64;

try {
    // ---------------- desktop: a stage claimed by real input ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        const { win, frame } = await openGame(page);
        ok(await win.evaluate(w => w.classList.contains('app-window')), 'startMenuAction opens splitz 98 in a desktop popup window');
        ok(/games\/splitz\/\?embed=1/.test(await win.locator('iframe.framed-game').getAttribute('src')), 'framing games/splitz/?embed=1');
        ok(await E(frame, () => document.documentElement.dataset.embedded === 'true' && getComputedStyle(document.querySelector('.titlebar')).display === 'none' && getComputedStyle(document.querySelector('.menubar')).display === 'none'), 'the framed page hides its own title bar and back link');
        ok(/fence in the sparks/.test(await frame.locator('#overlay').textContent()), 'a how-to-play screen comes first');
        await frame.getByRole('button', { name: 'start', exact: true }).click();
        let s = await st(frame);
        ok(s.ui.mode === 'play' && s.stage === 1 && s.sparks === 2 && s.shields === 3 && s.time > 119 * 60, 'start: stage 1, two sparks, three shields, 120 seconds', s);
        await page.waitForTimeout(400);
        ok((await st(frame)).time < s.time, 'the clock runs');
        const layout = await E(frame, () => { const c = document.getElementById('field').getBoundingClientRect(); return { w: c.width, h: c.height, vw: innerWidth, vh: innerHeight, right: c.right, bottom: c.bottom, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }; });
        ok(layout.w === 30 * (await st(frame)).ui.cell && layout.h === 20 * (await st(frame)).ui.cell && layout.right <= layout.vw && layout.sw <= layout.vw && layout.sh <= layout.vh, 'the 30 x 20 board fits the frame in whole pixels per square', layout);

        await withHook(frame, 4242);
        await frame.getByRole('button', { name: 'start', exact: true }).click();
        await E(frame, u => { SPLITZ.freeze(true); SPLITZ.place([{ x: 0, y: 0 }, { x: 2 * u, y: 3 * u }]); }, U);
        s = await st(frame);
        ok(s.ui.mode === 'play' && !s.ui.transposed && s.ui.dir === 'h', 'the hooked game starts across, the board the right way up', s.ui);
        await clickCell(frame, 10, 10, 'right');
        ok((await st(frame)).ui.dir === 'v' && /down/.test(await frame.locator('#btn-dir').textContent()), 'a right click turns the beam to vertical');
        ok(await frame.locator('#field.dir-v').count() === 1, 'and the cursor turns with it');
        await clickCell(frame, 20, 10);
        s = await st(frame);
        ok(s.counts.builds === 1 && s.busy, 'a real click at column 20 fires a beam', s);
        ok(await E(frame, () => SPLITZ.state.halves.every(h => h.active && !h.horiz && h.line === 20)), 'two halves, gold and cyan, grow up and down column 20');
        await settle(frame);
        s = await st(frame);
        ok(s.captured === 200 && s.counts.anchors === 2 && s.score > 200 * 5, 'both halves anchor and the empty right side lights up: 200 squares', s);
        await page.waitForTimeout(100);
        ok((await frame.locator('#claimed').textContent()) === '33/70%' && (await frame.locator('#score').textContent()) === String(s.score), 'the hud shows 33 of 70% lit and the score', [await frame.locator('#claimed').textContent(), await frame.locator('#score').textContent()]);

        await page.keyboard.press('Space');
        ok((await st(frame)).ui.dir === 'h', 'space turns the beam back across');
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowRight');
        s = await st(frame);
        ok(s.ui.cursor.on && s.ui.cursor.c === 15 && s.ui.cursor.r === 10, 'the arrows bring up a keyboard cursor and move it', s.ui.cursor);
        await page.keyboard.press('Enter');
        ok((await st(frame)).counts.builds === 2, 'enter fires at the cursor');
        await settle(frame);
        s = await st(frame);
        ok(s.captured === 400 && s.phase === 'play', 'the row-10 beam lights the empty bottom left: 400 squares, 66%, short of 70', s);
        await page.waitForTimeout(80);
        await page.screenshot({ path: path.join(SHOTS, 'splitz-desktop.png') });

        await frame.locator('#btn-dir').click();
        ok((await st(frame)).ui.dir === 'v', 'the toggle button turns the beam too');
        await clickCell(frame, 6, 5);
        await frame.getByRole('button', { name: 'next stage' }).waitFor({ timeout: 10000 });
        s = await st(frame);
        ok(s.phase === 'cleared' && s.captured === 540 && s.ui.mode === 'cleared', 'a third beam lights 540 squares and claims stage 1', s);
        const text = await frame.locator('#overlay').textContent();
        ok(/stage 1 claimed/.test(text) && /90% of the board is lit/.test(text) && /past the target/.test(text) && /clean stage/.test(text), 'the stage screen shows the share and the bonuses');
        ok(s.score > 120 * 10 + 500, 'the score has the claims plus the target, clock and clean bonuses', s.score);
        const saved = await E(frame, () => ({ stats: JSON.parse(localStorage.getItem('mrhakan98-splitz-stats')), save: JSON.parse(localStorage.getItem('mrhakan98-splitz-save')) }));
        ok(saved.stats.best === s.score && saved.save.stage === 2 && saved.save.score === s.score && saved.save.shields === 4, 'the best score and a stage 2 save with a shield back are stored', saved);
        await page.keyboard.press('Enter');
        s = await st(frame);
        ok(s.ui.mode === 'play' && s.stage === 2 && s.sparks === 3 && s.shields === 4 && s.captured === 0, 'enter starts stage 2: three sparks, a fourth shield, an empty board', s);

        // real play with moving sparks: a beam either anchors or burns out, nothing in between
        await E(frame, () => SPLITZ.freeze(false));
        const far = await E(frame, u => {
            const s = SPLITZ.state;
            for (let r = 2; r < 18; r++) for (let c = 2; c < 26; c++) if (s.sparks.every(a => Math.abs(a.x - c * u) > 4 * u || Math.abs(a.y - r * u) > 4 * u)) return { c, r };
            return { c: 14, r: 10 };
        }, U);
        const before = await st(frame);
        await clickCell(frame, far.c, far.r);
        await settle(frame);
        s = await st(frame);
        ok(s.counts.builds === before.counts.builds + 1 && s.counts.anchors + s.counts.hits >= before.counts.anchors + before.counts.hits + 1, 'with the sparks moving, a real beam resolves into anchors or a lost shield', { before: before.counts, after: s.counts });
        ok(await E(frame, () => SPLITZ.state.sparks.every(a => !SPLITZ.sim.boxSolid(SPLITZ.state, a.x, a.y))), 'and no spark is ever inside a wall');

        // the desktop pauses it
        await win.locator('button[title="minimize"]').click();
        await frame.waitForFunction(() => SPLITZ.ui().mode === 'paused', null, { timeout: 5000 }).catch(() => {});
        ok((await st(frame)).ui.mode === 'paused', 'minimising the window pauses the game');
        const held = (await st(frame)).time;
        await page.waitForTimeout(300);
        ok((await st(frame)).time === held, 'and the clock holds');
        await page.locator('#' + await win.getAttribute('id') + '-tb').click();
        await page.waitForFunction(() => !document.querySelector('.framed-splitz-window').getAnimations().some(a => a.playState === 'running'));
        await frame.locator('#overlay').getByRole('button', { name: 'resume' }).click();
        await page.waitForTimeout(200);
        ok((await st(frame)).ui.mode === 'play' && (await st(frame)).time < held, 'resume picks the clock back up');
        await page.keyboard.press('p');
        ok((await st(frame)).ui.mode === 'paused', 'p pauses');
        await page.keyboard.press('p');
        ok((await st(frame)).ui.mode === 'play', 'p resumes');

        // a spark splitting on screen, on stage 3
        await E(frame, u => { SPLITZ.newGame(12, 3); SPLITZ.place([{ x: 30 * u - 66, y: 9 * u, vx: 1, vy: 1, b: 13 }, { x: 2 * u, y: 2 * u }, { x: 2 * u, y: 16 * u }]); }, U);
        await frame.waitForFunction(() => SPLITZ.state.counts.splits === 1, null, { timeout: 5000 }).catch(() => {});
        s = await st(frame);
        ok(s.stage === 3 && s.sparks === 4 && /split in two/.test(await frame.locator('#status').textContent()), 'on stage 3 a spark that has bounced enough splits on screen and the status says so', s);
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(SHOTS, 'splitz-split.png') });
        ok((await frame.locator('#sparks').textContent()) === '4', 'and the hud counts four sparks');

        // stage 4 claimed in one click: stage 5 unlocks the achievement on the desktop
        ok(!(await page.evaluate(() => JSON.parse(localStorage.getItem('achievements') || '{}').splitz_stage5)), 'no stage 5 achievement yet');
        await E(frame, u => { SPLITZ.newGame(99, 4); SPLITZ.freeze(true); SPLITZ.place([{ x: 0, y: 0 }, { x: u, y: 5 * u }, { x: 3 * u, y: 9 * u }, { x: 0, y: 15 * u }, { x: 4 * u, y: 18 * u }]); }, U);
        if ((await st(frame)).ui.dir !== 'v') await frame.locator('#btn-dir').click();
        await clickCell(frame, 6, 10);
        await frame.getByRole('button', { name: 'next stage' }).waitFor({ timeout: 10000 });
        ok((await st(frame)).stage === 4 && (await st(frame)).captured === 480, 'one beam at column 6 claims stage 4 (80% of a 76% target)');
        await frame.getByRole('button', { name: 'next stage' }).click();
        s = await st(frame);
        // the stage clock starts as soon as the stage does, so a slow runner may read it a few frames in
        ok(s.stage === 5 && s.sparks === 4 && s.shields === 4 && s.time <= 200 * 60 && s.time > 198 * 60, 'stage 5: four sparks, a shield back, 200 seconds', s);
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('achievements') || '{}').splitz_stage5, null, { timeout: 3000 }).catch(() => {});
        ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('achievements') || '{}').splitz_stage5), 'reaching stage 5 unlocks splitz_stage5 on the desktop');

        // out of time
        await E(frame, () => SPLITZ.setTime(20));
        await frame.getByRole('button', { name: 'play again' }).waitFor({ timeout: 5000 });
        s = await st(frame);
        ok(s.phase === 'over' && s.ui.mode === 'over' && /clock ran dry/.test(await frame.locator('#overlay').textContent()), 'the clock running dry is game over');
        ok(await E(frame, () => localStorage.getItem('mrhakan98-splitz-save')) === null, 'and drops the stage save');
        await frame.getByRole('button', { name: 'play again' }).click();
        s = await st(frame);
        ok(s.ui.mode === 'play' && s.stage === 1 && s.score === 0 && s.shields === 3, 'play again starts over at stage 1 with three shields');
        await page.keyboard.press('F2');
        ok((await st(frame)).ui.mode === 'play' && (await st(frame)).stage === 1, 'F2 is a new game');
        ok(!errors.length, 'no page or console errors on the desktop', errors);
        await ctx.close();
    }

    // ---------------- the standalone page ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        await page.goto(BASE + '/games/splitz/?test=1&seed=5', { waitUntil: 'load' });
        await page.waitForFunction(() => window.SPLITZ && document.querySelector('#overlay .primary'));
        ok(await page.evaluate(() => getComputedStyle(document.querySelector('.titlebar')).display !== 'none' && !!document.querySelector('.menubar a[href="../../"]')), 'standalone, the page has its own title bar and a way back to the desktop');
        await page.keyboard.press('Enter');
        ok(await page.evaluate(() => SPLITZ.ui().mode === 'play'), 'enter on the intro starts a game');
        await page.evaluate(u => { SPLITZ.newGame(3, 4); SPLITZ.freeze(true); SPLITZ.place([{ x: 0, y: 0 }]); }, U);
        await page.locator('#btn-dir').click();
        await page.locator('#field').click({ position: await page.evaluate(() => SPLITZ.cellPos(6, 10)) });
        await page.getByRole('button', { name: 'next stage' }).waitFor({ timeout: 10000 });
        await page.getByRole('button', { name: 'next stage' }).click();
        ok(await page.evaluate(() => SPLITZ.state.stage === 5), 'standalone, stage 5 is reached without a desktop to unlock anything');
        await page.waitForTimeout(200);
        ok(!errors.length, 'and the guarded achievement call neither throws nor logs', errors);
        await ctx.close();
    }

    // ---------------- a phone, with real taps ----------------
    {
        const ctx = await context({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
        const page = await ctx.newPage(), errors = watch(page);
        const { frame } = await openGame(page);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        ok(wide <= 390, 'the desktop does not scroll sideways with the game open', wide);
        await withHook(frame, 777);
        await frame.getByRole('button', { name: 'start', exact: true }).tap();
        await E(frame, () => { SPLITZ.freeze(true); SPLITZ.place([{ x: 0, y: 0 }]); });
        let s = await st(frame);
        ok(s.ui.mode === 'play' && s.ui.transposed && s.ui.cell >= 14, 'on a portrait phone the board stands on its side with big squares (' + s.ui.cell + ' px)', s.ui);
        const fit = await E(frame, () => { const c = document.getElementById('field').getBoundingClientRect(); return { left: c.left, right: c.right, bottom: c.bottom, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }; });
        ok(fit.left >= 0 && fit.right <= fit.vw && fit.bottom <= fit.vh && fit.sw <= fit.vw && fit.sh <= fit.vh, 'the board, the status bar and the buttons fit the frame without overflow', fit);
        ok(await E(frame, () => [...document.querySelectorAll('.controls button')].every(b => b.getBoundingClientRect().height >= 40)), 'the buttons are thumb sized');
        // screen across on a turned board is a vertical beam in the grid
        const box = await frame.locator('#field').boundingBox();
        let p = await pos(frame, 14, 10);
        await page.touchscreen.tap(box.x + p.x, box.y + p.y);
        s = await st(frame);
        ok(s.counts.builds === 1 && s.ui.dir === 'h' && s.ui.simDir === 'v', 'a tap fires a beam that runs across the screen', s);
        await settle(frame);
        s = await st(frame);
        ok(s.captured === 20 + 15 * 20, 'and lighting the empty side grows the share', s.captured);
        await frame.locator('#btn-dir').tap();
        ok((await st(frame)).ui.dir === 'v', 'the toggle button turns the beam');
        const cdp = await ctx.newCDPSession(page);
        const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 30, y: cy, id: 1 }, { x: cx + 30, y: cy, id: 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(100);
        s = await st(frame);
        ok(s.ui.dir === 'h' && s.counts.builds === 1, 'a two finger tap turns the beam back and fires nothing', s);
        p = await pos(frame, 10, 10);
        await page.touchscreen.tap(box.x + p.x, box.y + p.y);
        await settle(frame);
        s = await st(frame);
        ok(s.counts.builds === 2 && s.captured === 400 && s.phase === 'play', 'a second tap takes it to 400 squares, short of the 70% target', s);
        await page.waitForTimeout(80);
        await page.screenshot({ path: path.join(SHOTS, 'splitz-phone.png') });
        ok(!errors.length, 'no page or console errors on the phone', errors);
        await ctx.close();
    }
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' splitz browser checks FAILED' : checks + ' splitz browser checks passed');
process.exit(fail ? 1 : 0);

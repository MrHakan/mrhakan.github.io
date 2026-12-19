// browser-jezzball.mjs - jezzball 98 played in a real browser: opened from the
// start menu into a desktop popup, walls built with real clicks, right
// clicks, keys and the toggle button until a level is cleared, a level of real
// unfrozen play, pausing from the desktop, the level 5 achievement, a game
// over, the saves, the standalone page, and a phone with real taps and a two
// finger tap. Own server, no outside traffic. The ?test=1 hook only freezes
// and places atoms (so the clicks are deterministic) and winds the clock.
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
    await page.evaluate(() => startMenuAction('jezzball'));
    const win = page.locator('.app-window.framed-jezzball-window');
    await win.waitFor({ state: 'visible', timeout: 15000 });
    const handle = await win.locator('iframe.framed-game').elementHandle({ timeout: 15000 });
    const frame = await handle.contentFrame();
    await frame.waitForFunction(() => window.JEZZBALL && document.querySelector('#overlay .primary'));
    return { win, frame };
}
// the same framed page, reloaded with the test hook and a fixed seed
async function withHook(frame, seed) {
    await frame.goto(BASE + '/games/jezzball/?embed=1&test=1&seed=' + seed);
    await frame.waitForFunction(() => window.JEZZBALL && JEZZBALL.freeze && document.querySelector('#overlay .primary'));
}
const E = (frame, fn, arg) => frame.evaluate(fn, arg);
const st = frame => E(frame, () => {
    const s = JEZZBALL.state;
    return { phase: s.phase, level: s.level, lives: s.lives, time: s.time, score: s.score, captured: s.captured, atoms: s.atoms.length, busy: JEZZBALL.sim.busy(s), counts: { ...s.counts }, ui: JEZZBALL.ui() };
});
const settle = frame => frame.waitForFunction(() => !JEZZBALL.sim.busy(JEZZBALL.state) || JEZZBALL.state.phase !== 'play', null, { timeout: 10000 });
const pos = (frame, c, r) => E(frame, ([c, r]) => JEZZBALL.cellPos(c, r), [c, r]);
async function clickCell(frame, c, r, button = 'left') {
    await frame.locator('#field').click({ position: await pos(frame, c, r), button });
}
const U = 64;

try {
    // ---------------- desktop: a level cleared by real input ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        const { win, frame } = await openGame(page);
        ok(await win.evaluate(w => w.classList.contains('app-window')), 'startMenuAction opens jezzball 98 in a desktop popup window');
        ok(/games\/jezzball\/\?embed=1/.test(await win.locator('iframe.framed-game').getAttribute('src')), 'framing games/jezzball/?embed=1');
        ok(await E(frame, () => document.documentElement.dataset.embedded === 'true' && getComputedStyle(document.querySelector('.titlebar')).display === 'none' && getComputedStyle(document.querySelector('.menubar')).display === 'none'), 'the framed page hides its own title bar and back link');
        ok(/split the room/.test(await frame.locator('#overlay').textContent()), 'a how-to-play screen comes first');
        await frame.getByRole('button', { name: 'start', exact: true }).click();
        let s = await st(frame);
        ok(s.ui.mode === 'play' && s.level === 1 && s.atoms === 2 && s.lives === 2 && s.time > 149 * 60, 'start: level 1, two atoms, two lives, 150 seconds', s);
        await page.waitForTimeout(400);
        ok((await st(frame)).time < s.time, 'the clock runs');
        const layout = await E(frame, () => { const c = document.getElementById('field').getBoundingClientRect(); return { w: c.width, h: c.height, vw: innerWidth, vh: innerHeight, right: c.right, bottom: c.bottom, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }; });
        ok(layout.w === 28 * (await st(frame)).ui.cell && layout.h === 20 * (await st(frame)).ui.cell && layout.right <= layout.vw && layout.sw <= layout.vw && layout.sh <= layout.vh, 'the 28 x 20 room fits the frame in whole pixels per square', layout);

        await withHook(frame, 4242);
        await frame.getByRole('button', { name: 'start', exact: true }).click();
        await E(frame, u => { JEZZBALL.freeze(true); JEZZBALL.place([{ x: 0, y: 0 }, { x: 2 * u, y: 3 * u }]); }, U);
        s = await st(frame);
        ok(s.ui.mode === 'play' && !s.ui.transposed && s.ui.dir === 'h', 'the hooked game starts across, the room the right way up', s.ui);
        await clickCell(frame, 10, 10, 'right');
        ok((await st(frame)).ui.dir === 'v' && /down/.test(await frame.locator('#btn-dir').textContent()), 'a right click turns the wall to vertical');
        ok(await frame.locator('#field.dir-v').count() === 1, 'and the cursor turns with it');
        await clickCell(frame, 20, 10);
        s = await st(frame);
        ok(s.counts.builds === 1 && s.busy, 'a real click at column 20 starts a wall', s);
        ok(await E(frame, () => JEZZBALL.state.halves.every(h => h.active && !h.horiz && h.line === 20)), 'two halves, red and blue, grow up and down column 20');
        await settle(frame);
        s = await st(frame);
        ok(s.captured === 160 && s.counts.anchors === 2, 'both halves anchor and the empty right side is taken: 160 squares', s);
        await page.waitForTimeout(100);
        ok((await frame.locator('#area').textContent()) === '28%' && (await frame.locator('#score').textContent()) === String(160 * 7), 'the status bar shows area 28% and 1120 points');

        await page.keyboard.press('Space');
        ok((await st(frame)).ui.dir === 'h', 'space turns the wall back across');
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowRight');
        s = await st(frame);
        ok(s.ui.cursor.on && s.ui.cursor.c === 14 && s.ui.cursor.r === 10, 'the arrows bring up a keyboard cursor and move it', s.ui.cursor);
        await page.keyboard.press('Enter');
        ok((await st(frame)).counts.builds === 2, 'enter builds at the cursor');
        await settle(frame);
        s = await st(frame);
        ok(s.captured === 360 && s.phase === 'play', 'the row-10 wall takes the empty bottom left: 360 squares, 64%', s);
        await page.waitForTimeout(80);
        await page.screenshot({ path: path.join(SHOTS, 'jezzball-desktop.png') });

        await frame.locator('#btn-dir').click();
        ok((await st(frame)).ui.dir === 'v', 'the toggle button turns the wall too');
        await clickCell(frame, 6, 5);
        await frame.getByRole('button', { name: 'next level' }).waitFor({ timeout: 10000 });
        s = await st(frame);
        ok(s.phase === 'cleared' && s.captured === 500 && s.ui.mode === 'cleared', 'a third wall takes 500 squares and clears level 1', s);
        const text = await frame.locator('#overlay').textContent();
        ok(/level 1 cleared/.test(text) && /89% of the room is yours/.test(text) && /area past 80%/.test(text), 'the level screen shows the area and the bonuses');
        ok(s.score > 500 * 7 + 3500, 'the score has the squares plus the lives, area and time bonuses', s.score);
        const saved = await E(frame, () => ({ stats: JSON.parse(localStorage.getItem('mrhakan98-jezzball-stats')), save: JSON.parse(localStorage.getItem('mrhakan98-jezzball-save')) }));
        ok(saved.stats.best === s.score && saved.save.level === 2 && saved.save.score === s.score, 'the best score and a level 2 save are stored', saved);
        await page.keyboard.press('Enter');
        s = await st(frame);
        ok(s.ui.mode === 'play' && s.level === 2 && s.atoms === 3 && s.lives === 3 && s.captured === 0, 'enter starts level 2: three atoms, three lives, an empty room', s);

        // real play with moving atoms: a wall either anchors or breaks, nothing in between
        await E(frame, () => JEZZBALL.freeze(false));
        const far = await E(frame, u => {
            const s = JEZZBALL.state;
            for (let r = 2; r < 18; r++) for (let c = 2; c < 26; c++) if (s.atoms.every(a => Math.abs(a.x - c * u) > 4 * u || Math.abs(a.y - r * u) > 4 * u)) return { c, r };
            return { c: 14, r: 10 };
        }, U);
        const before = await st(frame);
        await clickCell(frame, far.c, far.r);
        await settle(frame);
        s = await st(frame);
        ok(s.counts.builds === before.counts.builds + 1 && s.counts.anchors + s.counts.hits >= before.counts.anchors + before.counts.hits + 1, 'with the atoms moving, a real wall resolves into anchors or a lost life', { before: before.counts, after: s.counts });
        ok(await E(frame, () => JEZZBALL.state.atoms.every(a => !JEZZBALL.sim.boxSolid(JEZZBALL.state, a.x, a.y))), 'and no atom is ever inside a wall');

        // the desktop pauses it
        await win.locator('button[title="minimize"]').click();
        await frame.waitForFunction(() => JEZZBALL.ui().mode === 'paused', null, { timeout: 5000 }).catch(() => {});
        ok((await st(frame)).ui.mode === 'paused', 'minimising the window pauses the game');
        const held = (await st(frame)).time;
        await page.waitForTimeout(300);
        ok((await st(frame)).time === held, 'and the clock holds');
        await page.locator('#' + await win.getAttribute('id') + '-tb').click();
        await page.waitForFunction(() => !document.querySelector('.framed-jezzball-window').getAnimations().some(a => a.playState === 'running'));
        await frame.locator('#overlay').getByRole('button', { name: 'resume' }).click();
        await page.waitForTimeout(200);
        ok((await st(frame)).ui.mode === 'play' && (await st(frame)).time < held, 'resume picks the clock back up');
        await page.keyboard.press('p');
        ok((await st(frame)).ui.mode === 'paused', 'p pauses');
        await page.keyboard.press('p');
        ok((await st(frame)).ui.mode === 'play', 'p resumes');

        // level 4 cleared in one click: level 5 unlocks the achievement on the desktop
        ok(!(await page.evaluate(() => JSON.parse(localStorage.getItem('achievements') || '{}').jezzball_level5)), 'no level 5 achievement yet');
        await E(frame, u => { JEZZBALL.newGame(99, 4); JEZZBALL.freeze(true); JEZZBALL.place([{ x: 0, y: 0 }, { x: u, y: 5 * u }, { x: 3 * u, y: 9 * u }, { x: 0, y: 15 * u }, { x: 4 * u, y: 18 * u }]); }, U);
        if ((await st(frame)).ui.dir !== 'v') await frame.locator('#btn-dir').click();
        await clickCell(frame, 6, 10);
        await frame.getByRole('button', { name: 'next level' }).waitFor({ timeout: 10000 });
        ok((await st(frame)).level === 4 && (await st(frame)).captured === 440, 'one wall at column 6 clears level 4');
        await frame.getByRole('button', { name: 'next level' }).click();
        s = await st(frame);
        ok(s.level === 5 && s.atoms === 6 && s.lives === 6 && s.time === 250 * 60, 'level 5: six atoms, six lives, 250 seconds', s);
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('achievements') || '{}').jezzball_level5, null, { timeout: 3000 }).catch(() => {});
        ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('achievements') || '{}').jezzball_level5), 'reaching level 5 unlocks jezzball_level5 on the desktop');

        // out of time
        await E(frame, () => JEZZBALL.setTime(20));
        await frame.getByRole('button', { name: 'play again' }).waitFor({ timeout: 5000 });
        s = await st(frame);
        ok(s.phase === 'over' && s.ui.mode === 'over' && /out of time/.test(await frame.locator('#overlay').textContent()), 'the clock running out is game over');
        ok(await E(frame, () => localStorage.getItem('mrhakan98-jezzball-save')) === null, 'and drops the level save');
        await frame.getByRole('button', { name: 'play again' }).click();
        s = await st(frame);
        ok(s.ui.mode === 'play' && s.level === 1 && s.score === 0, 'play again starts over at level 1');
        await page.keyboard.press('F2');
        ok((await st(frame)).ui.mode === 'play' && (await st(frame)).level === 1, 'F2 is a new game');
        ok(!errors.length, 'no page or console errors on the desktop', errors);
        await ctx.close();
    }

    // ---------------- the standalone page ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        await page.goto(BASE + '/games/jezzball/?test=1&seed=5', { waitUntil: 'load' });
        await page.waitForFunction(() => window.JEZZBALL && document.querySelector('#overlay .primary'));
        ok(await page.evaluate(() => getComputedStyle(document.querySelector('.titlebar')).display !== 'none' && !!document.querySelector('.menubar a[href="../../"]')), 'standalone, the page has its own title bar and a way back to the desktop');
        await page.keyboard.press('Enter');
        ok(await page.evaluate(() => JEZZBALL.ui().mode === 'play'), 'enter on the intro starts a game');
        await page.evaluate(u => { JEZZBALL.newGame(3, 4); JEZZBALL.freeze(true); JEZZBALL.place([{ x: 0, y: 0 }]); }, U);
        await page.locator('#btn-dir').click();
        await page.locator('#field').click({ position: await page.evaluate(() => JEZZBALL.cellPos(6, 10)) });
        await page.getByRole('button', { name: 'next level' }).waitFor({ timeout: 10000 });
        await page.getByRole('button', { name: 'next level' }).click();
        ok(await page.evaluate(() => JEZZBALL.state.level === 5), 'standalone, level 5 is reached without a desktop to unlock anything');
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
        await E(frame, () => { JEZZBALL.freeze(true); JEZZBALL.place([{ x: 0, y: 0 }]); });
        let s = await st(frame);
        ok(s.ui.mode === 'play' && s.ui.transposed && s.ui.cell >= 14, 'on a portrait phone the room stands on its side with big squares (' + s.ui.cell + ' px)', s.ui);
        const fit = await E(frame, () => { const c = document.getElementById('field').getBoundingClientRect(); return { left: c.left, right: c.right, bottom: c.bottom, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }; });
        ok(fit.left >= 0 && fit.right <= fit.vw && fit.bottom <= fit.vh && fit.sw <= fit.vw && fit.sh <= fit.vh, 'the room, the status bar and the buttons fit the frame without overflow', fit);
        ok(await E(frame, () => [...document.querySelectorAll('.controls button')].every(b => b.getBoundingClientRect().height >= 40)), 'the buttons are thumb sized');
        // screen across on a turned room is a vertical wall in the grid
        const box = await frame.locator('#field').boundingBox();
        let p = await pos(frame, 14, 10);
        await page.touchscreen.tap(box.x + p.x, box.y + p.y);
        s = await st(frame);
        ok(s.counts.builds === 1 && s.ui.dir === 'h' && s.ui.simDir === 'v', 'a tap builds a wall that runs across the screen', s);
        await settle(frame);
        s = await st(frame);
        ok(s.captured === 20 + 13 * 20, 'and taking the empty side grows the area', s.captured);
        await frame.locator('#btn-dir').tap();
        ok((await st(frame)).ui.dir === 'v', 'the toggle button turns the wall');
        const cdp = await ctx.newCDPSession(page);
        const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 30, y: cy, id: 1 }, { x: cx + 30, y: cy, id: 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(100);
        s = await st(frame);
        ok(s.ui.dir === 'h' && s.counts.builds === 1, 'a two finger tap turns the wall back and builds nothing', s);
        p = await pos(frame, 7, 10);
        await page.touchscreen.tap(box.x + p.x, box.y + p.y);
        await settle(frame);
        s = await st(frame);
        ok(s.counts.builds === 2 && s.captured === 420 && s.phase === 'play', 'a second tap takes it to exactly 75%, which is not yet enough', s);
        await page.waitForTimeout(80);
        await page.screenshot({ path: path.join(SHOTS, 'jezzball-phone.png') });
        ok(!errors.length, 'no page or console errors on the phone', errors);
        await ctx.close();
    }
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' jezzball browser checks FAILED' : checks + ' jezzball browser checks passed');
process.exit(fail ? 1 : 0);

// browser-chainz.mjs - chainz 98 played in a real browser: opened from the start
// menu into a desktop popup, aimed and fired with the real mouse until marbles
// pop, swapped by right click and keyboard, paused by minimising the window,
// level 1 beaten through the ?test=1 hook, level 5's achievement, a drained
// life, the save surviving a reload, the standalone page, and a phone with
// real taps and drags. Own server, no outside traffic.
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
        window.__czErrors = [];
        addEventListener('error', e => window.__czErrors.push(String(e.message || e)));
        addEventListener('unhandledrejection', e => window.__czErrors.push('rejection: ' + String(e.reason)));
    });
    return ctx;
}
function watch(page) {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    return errors;
}
async function desktop(page) {
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
}
async function gameFrame(page, ready) {
    const win = page.locator('.app-window.framed-chainz-window');
    await win.waitFor({ state: 'visible', timeout: 15000 });
    const handle = await win.locator('iframe.framed-game').elementHandle({ timeout: 15000 });
    const frame = await handle.contentFrame();
    await frame.waitForFunction(ready || (() => document.querySelector('#overlay .primary')), null, { timeout: 15000 });
    return { win, frame, handle };
}
// re-point the open window at ?test=1 (the desktop keeps the window, swaps the src)
async function testFrame(page) {
    await page.evaluate(() => openClassicNow('chainz', { query: 'test=1' }));
    const win = page.locator('.app-window.framed-chainz-window');
    await page.waitForFunction(() => /test=1/.test(document.querySelector('.framed-chainz-window iframe.framed-game')?.getAttribute('src') || ''));
    const handle = await win.locator('iframe.framed-game').elementHandle();
    const frame = await handle.contentFrame();
    await frame.waitForFunction(() => window.CHAINZ_TEST && document.querySelector('#overlay .primary'), null, { timeout: 15000 });
    return { win, frame, handle };
}
const E = (frame, fn, arg) => frame.evaluate(fn, arg);
const st = frame => E(frame, () => {
    const s = CHAINZ_TEST.state;
    return s && { phase: s.phase, level: s.level, score: s.score, lives: s.lives, aim: s.aim, cur: s.cur, next: s.next, shots: s.stats.shots, pops: s.stats.pops, popped: s.popped, hopper: s.hopper, flying: s.shots.length, ui: CHAINZ_TEST.ui() };
});
// a logical table point to page coordinates, through the iframe
async function onPage(handle, frame, x, y) {
    const box = await handle.boundingBox();
    const c = await E(frame, ([x, y]) => CHAINZ_TEST.toClient(x, y), [x, y]);
    return { x: box.x + c.x, y: box.y + c.y };
}
// freeze the table, find a shot that pops, swap with a real right click if the
// other marble is the one, and fire with a real left click on the target
async function popByMouse(page, frame, handle) {
    await E(frame, () => CHAINZ_TEST.setTimeScale(0));
    const plan = await E(frame, () => {
        const S = CHAINZ_TEST.sim, s = CHAINZ_TEST.state, m = S.botChoose(s);
        if (!m || m.v < 1000) return null;
        const c = m.swap ? s.next : s.cur;
        S.setAim(s, m.angle);
        const h = S.trace(s, m.angle);
        return { swap: m.swap, color: c, x: h.x, y: h.y, cx: s.cx, cy: s.cy };
    });
    if (!plan) { await E(frame, () => CHAINZ_TEST.setTimeScale(1)); return null; }
    if (plan.swap) {
        const p = await onPage(handle, frame, plan.cx + 80, plan.cy + 80);
        await page.mouse.click(p.x, p.y, { button: 'right' });
    }
    const p = await onPage(handle, frame, plan.x, plan.y);
    await page.mouse.move(p.x, p.y);
    const before = await st(frame);
    await page.mouse.click(p.x, p.y);
    const after = await st(frame);
    await E(frame, () => CHAINZ_TEST.setTimeScale(1));
    return { plan, before, after };
}

try {
    // ---------------- desktop: start menu, real play ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        await desktop(page);
        await page.evaluate(() => {
            window.__unlocked = [];
            const real = window.unlockAchievement;
            window.unlockAchievement = id => { window.__unlocked.push(id); return real(id); };
        });
        await page.evaluate(() => startMenuAction('chainz'));
        let { win, frame } = await gameFrame(page);
        ok(await win.evaluate(w => w.classList.contains('app-window') && (w.querySelector('.app-window-title')?.textContent || '').includes('chainz 98')), 'the start menu opens a chainz 98 window');
        const src = await win.locator('iframe.framed-game').getAttribute('src');
        ok(/games\/chainz\/\?embed=1$/.test(src || ''), 'framing games/chainz/ with ?embed=1', src);
        ok(await E(frame, () => document.documentElement.dataset.embedded === 'true' && getComputedStyle(document.querySelector('.titlebar')).display === 'none'), 'the framed page is embedded and hides its own title bar');
        ok(await E(frame, () => !('CHAINZ_TEST' in window)), 'without ?test=1 there is no test hook');
        ok(/how to play/.test(await frame.locator('#overlay').textContent()), 'a how-to-play screen with the level list comes first');
        ok(await frame.locator('.levels button:not([disabled])').count() === 1, 'and only level 1 is open on a fresh save');
        await frame.getByRole('button', { name: /start at level 1/ }).click();
        ok(/first wind-up/.test(await frame.locator('#overlay').textContent()), 'start shows the level 1 intro');
        await frame.getByRole('button', { name: 'wind it up' }).click();
        ok(await frame.locator('#overlay').isHidden(), 'and wind it up starts it');
        await page.waitForTimeout(500);
        // the window minimised: the game holds still
        await win.locator('button[title="minimize"]').click();
        await frame.waitForFunction(() => document.querySelector('#overlay .bar')?.textContent === 'paused', null, { timeout: 5000 }).catch(() => {});
        ok(await frame.locator('#overlay .bar').textContent().catch(() => '') === 'paused', 'minimising the window pauses the game');
        await page.locator('#' + await win.getAttribute('id') + '-tb').click();
        await page.waitForFunction(() => !document.querySelector('.framed-chainz-window').getAnimations().some(a => a.playState === 'running'));
        await frame.locator('#overlay').getByRole('button', { name: 'resume' }).click();
        ok(await frame.locator('#overlay').isHidden(), 'and resume picks it back up');

        // the same window with the test hook: a seeded game, real mouse
        let handle;
        ({ win, frame, handle } = await testFrame(page));
        await E(frame, () => { CHAINZ_TEST.newGame(2024, 1); CHAINZ_TEST.go(); });
        await page.waitForTimeout(1500);
        let s = await st(frame);
        ok(s.ui.mode === 'play' && s.level === 1 && s.phase === 'play', 'a seeded level 1 runs under ?test=1', s);
        // aim by real mouse movement
        const cannon = await E(frame, () => ({ x: CHAINZ_TEST.state.cx, y: CHAINZ_TEST.state.cy }));
        let p = await onPage(handle, frame, cannon.x + 150, cannon.y);
        await page.mouse.move(p.x, p.y, { steps: 4 });
        s = await st(frame);
        ok(Math.abs(s.aim) < 0.03, 'moving the mouse right of the cannon aims right', s.aim);
        p = await onPage(handle, frame, cannon.x, cannon.y - 150);
        await page.mouse.move(p.x, p.y, { steps: 4 });
        s = await st(frame);
        ok(Math.abs(s.aim + Math.PI / 2) < 0.03, 'and above it aims up', s.aim);
        // right click swaps
        const sw = await st(frame);
        await page.mouse.click(p.x, p.y, { button: 'right' });
        s = await st(frame);
        ok(sw.cur === sw.next || (s.cur === sw.next && s.next === sw.cur), 'a right click swaps the loaded and next marble', [sw.cur, sw.next, s.cur, s.next]);
        // keyboard: tab swaps, the arrows turn the cannon
        const k0 = await st(frame);
        await page.keyboard.press('Tab');
        s = await st(frame);
        ok(k0.cur === k0.next || (s.cur === k0.next && s.next === k0.cur), 'tab swaps too');
        await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.up('ArrowRight');
        s = await st(frame);
        ok(s.aim > k0.aim + 0.2, 'holding the right arrow turns the cannon clockwise', [k0.aim, s.aim]);
        // real clicks until marbles pop
        let popped = false, fired = 0;
        for (let tries = 0; tries < 8 && !popped; tries++) {
            const r = await popByMouse(page, frame, handle);
            if (!r) { await page.waitForTimeout(400); continue; }
            fired++;
            ok(r.after.shots === r.before.shots + 1 && r.after.flying >= 1, 'a left click fires the loaded marble', [r.before.shots, r.after.shots]);
            const pops0 = r.before.pops;
            popped = await frame.waitForFunction(n => CHAINZ_TEST.state.stats.pops >= n + 3, pops0, { timeout: 4000 }).then(() => true, () => false);
        }
        s = await st(frame);
        ok(popped && s.pops >= 3 && s.score >= 30, 'aimed with the mouse, a shot pops three or more marbles (' + fired + ' aimed shots)', s);
        ok(/^\d/.test(await frame.locator('#score').textContent()) && (await frame.locator('#score').textContent()) !== '0', 'the score counter shows it');
        await page.keyboard.press('Space');
        ok((await st(frame)).shots > s.shots, 'space fires');
        const pixels = await E(frame, () => {
            const c = document.getElementById('field'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let wood = 0, brass = 0, glass = 0;
            for (let i = 0; i < d.length; i += 4 * 11) {
                const r = d[i], g = d[i + 1], b = d[i + 2];
                if (r > 120 && r < 190 && g > 80 && g < 130 && b < 90) wood++;
                if (r > 190 && g > 150 && b < 120 && r - b > 90) brass++;
                if ((b > 150 && r < 90) || (g > 140 && r < 90 && b < 120) || (r > 190 && g < 70 && b < 80)) glass++;
            }
            return { wood, brass, glass };
        });
        ok(pixels.wood > 2000 && pixels.brass > 100 && pixels.glass > 50, 'the canvas draws a wooden table, brass and glass', pixels);
        await page.screenshot({ path: path.join(SHOTS, 'chainz-desktop.png') });

        // beat level 1 through the hook: the bot on the trigger, the clock turned up
        await E(frame, () => { CHAINZ_TEST.autoplay(true); CHAINZ_TEST.setTimeScale(10); });
        const cleared = await frame.waitForFunction(() => CHAINZ_TEST.ui().mode === 'clear', null, { timeout: 60000 }).then(() => true, () => false);
        s = await st(frame);
        ok(cleared && s.phase === 'clear' && !s.hopper && s.popped >= 45, 'level 1 is beaten: hopper shut and the table cleared', s);
        ok(/level 1 cleared/.test(await frame.locator('#overlay').textContent()), 'with a level cleared screen');
        await E(frame, () => { CHAINZ_TEST.autoplay(false); CHAINZ_TEST.setTimeScale(1); });
        const saved = await E(frame, () => ({ save: JSON.parse(localStorage.getItem('mrhakan98-chainz-save')), stats: JSON.parse(localStorage.getItem('mrhakan98-chainz-stats')) }));
        ok(saved.save.reached === 2 && saved.save.levels['1'] > 0, 'level 2 is now reached, and the level score saved', saved.save);
        ok(saved.stats.cleared >= 1 && saved.stats.pops >= 45 && saved.stats.shots > 0, 'the stats are saved', saved.stats);
        await frame.getByRole('button', { name: 'next level' }).click();
        ok(/the coil/.test(await frame.locator('#overlay').textContent()) && (await st(frame)).level === 2, 'next level goes to level 2');

        // level 5 unlocks the achievement on the desktop
        await E(frame, () => CHAINZ_TEST.newGame(5, 5));
        await page.waitForFunction(() => window.__unlocked.includes('chainz_level5'), null, { timeout: 3000 }).catch(() => {});
        ok(await page.evaluate(() => window.__unlocked.includes('chainz_level5') && JSON.parse(localStorage.getItem('achievements') || '{}').chainz_level5 > 0), 'reaching level 5 unlocks chainz_level5');

        // a marble in the drain costs a life
        await E(frame, () => { CHAINZ_TEST.newGame(6, 1); CHAINZ_TEST.go(); });
        await page.waitForTimeout(300);
        await E(frame, () => { const s = CHAINZ_TEST.state, tr = s.tracks[0]; s.hopper = false; const d = tr.path.len - tr.balls[tr.balls.length - 1].s - 1; for (const b of tr.balls) b.s += d; });
        await frame.getByRole('button', { name: 'try the level again' }).waitFor({ timeout: 10000 });
        s = await st(frame);
        ok(s.phase === 'lost' && s.lives === 2 && /drain/.test(await frame.locator('#overlay').textContent()), 'a marble reaching the drain costs a life', s);
        await frame.getByRole('button', { name: 'try the level again' }).click();
        ok(/first wind-up/.test(await frame.locator('#overlay').textContent()) && (await st(frame)).lives === 2, 'and try again restarts the level with one life fewer');
        await page.keyboard.press('Enter');
        ok((await st(frame)).ui.mode === 'play', 'enter starts it from the intro');
        await page.keyboard.press('p');
        ok((await st(frame)).ui.paused, 'p pauses');
        await page.keyboard.press('p');
        ok(!(await st(frame)).ui.paused, 'p resumes');

        // a reload keeps the reached levels
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => typeof startMenuAction === 'function');
        await page.evaluate(() => document.getElementById('boot-screen')?.remove());
        await page.evaluate(() => startMenuAction('chainz'));
        const again = await gameFrame(page);
        ok(await again.frame.locator('.levels button:not([disabled])').count() === 5 && /level 1/.test(await again.frame.locator('#overlay .primary').textContent()), 'after a reload the level list remembers levels 1-5 and offers the last one played');
        await again.frame.locator('.levels button[data-level="2"]').click();
        ok(/the coil/.test(await again.frame.locator('#overlay').textContent()), 'the level list starts a reached level');
        const frameErrors = [...await E(frame, () => window.__czErrors).catch(() => []), ...await E(again.frame, () => window.__czErrors)];
        ok(!errors.length && !frameErrors.length, 'no page or console errors on the desktop', [...errors, ...frameErrors]);
        await ctx.close();
    }

    // ---------------- the standalone page ----------------
    {
        const ctx = await context({ viewport: { width: 1000, height: 900 } });
        const page = await ctx.newPage(), errors = watch(page);
        await page.goto(BASE + '/games/chainz/');
        await page.waitForSelector('#overlay .primary');
        ok(await page.locator('.titlebar').isVisible() && await page.locator('.menubar a').isVisible(), 'the page also works on its own, with its title bar and a way back');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
        ok(await page.locator('#overlay').isHidden(), 'enter, enter: from the how-to straight into level 1');
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
        ok(await page.locator('#overlay .bar').textContent() === 'paused', 'a hidden tab pauses');
        ok(!errors.length, 'no page errors standalone', errors);
        await ctx.close();
    }

    // ---------------- a phone ----------------
    {
        const ctx = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
        const page = await ctx.newPage(), errors = watch(page);
        await desktop(page);
        await page.evaluate(() => startMenuAction('chainz'));
        await gameFrame(page);
        const { frame, handle } = await testFrame(page);
        const tapOn = async loc => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
        // let the window finish opening before tapping into it
        await page.waitForFunction(() => !document.querySelector('.framed-chainz-window').getAnimations({ subtree: true }).some(a => a.playState === 'running'));
        await page.waitForTimeout(300);
        await tapOn(frame.getByRole('button', { name: /start at level/ }));
        await tapOn(frame.getByRole('button', { name: 'wind it up' }));
        ok((await st(frame)).ui.mode === 'play', 'taps start a game on a phone');
        const box = await frame.locator('#field').boundingBox();
        ok(box && box.width >= 330 && box.height >= 260, 'the table is a usable size on a phone', box);
        await page.waitForTimeout(400);
        // a tap on the table aims there and fires on release
        const s0 = await st(frame);
        const cannon = await E(frame, () => ({ x: CHAINZ_TEST.state.cx, y: CHAINZ_TEST.state.cy }));
        const t = await onPage(handle, frame, cannon.x - 120, cannon.y - 60);
        await page.touchscreen.tap(t.x, t.y);
        let s = await st(frame);
        ok(s.shots === s0.shots + 1 && Math.abs(s.aim - Math.atan2(-60, -120)) < 0.05, 'a tap on the table aims at it and fires', [s.aim, s.shots]);
        // a finger drag: aim follows, the shot goes on release
        const a = await onPage(handle, frame, cannon.x + 100, cannon.y - 100), b = await onPage(handle, frame, cannon.x + 120, cannon.y + 40);
        const cdp = await ctx.newCDPSession(page);
        await page.waitForTimeout(250);
        const shotsBefore = (await st(frame)).shots;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
        for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }] });
        await page.waitForTimeout(150);
        s = await st(frame);
        ok(s.shots === shotsBefore && Math.abs(s.aim - Math.atan2(40, 120)) < 0.06, 'dragging a finger turns the cannon without firing', [s.aim, s.shots - shotsBefore]);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        s = await st(frame);
        ok(s.shots === shotsBefore + 1, 'and letting go fires');
        // a tap on the cannon swaps
        const sw = await st(frame);
        const c = await onPage(handle, frame, cannon.x, cannon.y);
        await page.touchscreen.tap(c.x, c.y);
        s = await st(frame);
        ok(sw.cur === sw.next || (s.cur === sw.next && s.next === sw.cur && s.shots === sw.shots), 'tapping the cannon swaps instead of firing');
        await tapOn(frame.getByRole('button', { name: 'pause' }));
        ok((await st(frame)).ui.paused, 'the pause button works by touch');
        await tapOn(frame.locator('#overlay').getByRole('button', { name: 'resume' }));
        await tapOn(frame.getByRole('button', { name: 'fire' }));
        await page.waitForTimeout(250);
        await tapOn(frame.getByRole('button', { name: 'swap' }));
        ok((await st(frame)).shots > s.shots, 'the fire button works by touch');
        const widths = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
        const inner = await E(frame, () => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight }));
        ok(widths.s <= widths.c + 1, 'the desktop does not overflow sideways at 390px', widths);
        ok(inner.s <= inner.c + 1 && inner.sh <= inner.ch + 1, 'nor does the game inside its window', inner);
        const controls = await E(frame, () => [...document.querySelectorAll('.controls button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= document.documentElement.clientWidth + 1 && r.height >= 36; }));
        ok(controls, 'the control buttons fit and are big enough to tap');
        await page.screenshot({ path: path.join(SHOTS, 'chainz-phone.png') });
        // the level list fits a phone too
        await E(frame, () => { CHAINZ_TEST.newGame(1, 1); });
        await tapOn(frame.getByRole('button', { name: 'levels' }));
        await frame.locator('#overlay .primary').scrollIntoViewIfNeeded();
        ok(await frame.locator('#overlay .primary').isVisible(), 'the how-to screen scrolls to its start button on a phone');
        const frameErrors = await E(frame, () => window.__czErrors);
        ok(!errors.length && !frameErrors.length, 'no page errors on the phone', [...errors, ...frameErrors]);
        await ctx.close();
    }
} catch (e) {
    fail++;
    console.log('  FAIL  ' + (e && e.stack || e));
} finally {
    await browser.close();
    server.close();
}
console.log(fail ? fail + ' of ' + checks + ' chainz browser checks FAILED' : checks + ' chainz browser checks passed');
process.exit(fail ? 1 : 0);

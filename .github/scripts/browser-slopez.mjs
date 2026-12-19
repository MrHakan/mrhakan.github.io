// browser-slopez.mjs - slopez 98 played in a real browser: opened from the
// start menu into a desktop window, steered with real key presses, the mouse
// and a finger, a ramp jump with a trick on a real key, pausing from the
// desktop, and an avalanche burial forced through the ?test=1 hook that has
// to reach the desktop's unlockAchievement. Also the standalone page and a phone.
// Own server, no outside traffic.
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
        window.__skErrors = [];
        addEventListener('error', e => window.__skErrors.push(String(e.message || e)));
        addEventListener('unhandledrejection', e => window.__skErrors.push('rejection: ' + String(e.reason)));
    });
    return ctx;
}
function watch(page) {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    return errors;
}
async function gameFrame(page) {
    const handle = await page.locator('.framed-slopez-window iframe.framed-game').elementHandle({ timeout: 15000 });
    const frame = await handle.contentFrame();
    await frame.waitForFunction(() => window.SLOPEZ_ENGINE && document.querySelector('#overlay .primary'));
    return frame;
}
async function openGame(page) {
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
    await page.evaluate(() => startMenuAction('slopez'));
    const win = page.locator('.app-window.framed-slopez-window');
    await win.waitFor({ state: 'visible', timeout: 15000 });
    return { win, frame: await gameFrame(page) };
}
const E = (frame, fn, arg) => frame.evaluate(fn, arg);
const st = frame => E(frame, () => {
    const s = SLOPEZ_ENGINE.state, ui = SLOPEZ_ENGINE.ui();
    return s ? { ui, y: s.y, x: s.x, d: s.d, v: s.v, fast: s.fast, mode: s.mode, phase: s.phase, style: s.style, jumps: s.jumps, tricks: s.tricks, av: !!s.av, crashes: s.crashes } : { ui };
});
const noOverflow = page => page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));

try {
    // ---------------- desktop: a real run ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        const { win, frame } = await openGame(page);
        ok(await win.evaluate(w => w.classList.contains('app-window') && (w.querySelector('.app-window-title')?.textContent || '').includes('slopez 98')), 'the start menu opens a slopez 98 window');
        const src = await win.locator('iframe.framed-game').getAttribute('src');
        ok(/games\/slopez\/.*embed=1/.test(src || ''), 'it frames games/slopez/ with ?embed=1', src);
        ok(await E(frame, () => document.documentElement.dataset.embedded === 'true' && getComputedStyle(document.querySelector('.titlebar')).display === 'none'), 'the framed page is embedded and hides its own title bar');
        ok(/1500 m/.test(await frame.locator('#overlay').textContent()), 'a how-to screen comes first and mentions the avalanche line');
        ok(await E(frame, () => !SLOPEZ_ENGINE.newGame && !SLOPEZ_ENGINE.forceAvalanche), 'without ?test=1 the hook has no cheats');

        await frame.getByRole('button', { name: 'start skiing' }).click();
        let s = await st(frame);
        ok(s.ui.mode === 'play' && !s.ui.overlay && s.y < 20, 'start skiing starts a run at the top', s);

        // a few seconds of real steering
        const y0 = (await st(frame)).y;
        await page.keyboard.press('ArrowRight');
        ok((await st(frame)).d === 1, 'right turns one notch right');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        ok((await st(frame)).d === -1, 'left, left turns two notches back');
        await page.keyboard.press('ArrowDown');
        ok((await st(frame)).d === 0, 'down points straight downhill');
        const dists = [];
        for (let i = 0; i < 6; i++) {
            await page.waitForTimeout(450);
            await page.keyboard.press(i % 3 === 1 ? 'ArrowRight' : i % 3 === 2 ? 'ArrowLeft' : 'ArrowDown');
            dists.push(await frame.locator('#dist').textContent());
        }
        s = await st(frame);
        ok(s.y > y0 + 100, 'three seconds of keys later the skier is well down the hill: ' + Math.round(s.y / 10) + 'm', { y0, y: s.y, crashes: s.crashes });
        ok(parseInt(dists[dists.length - 1], 10) > parseInt(dists[0], 10), 'and the distance counter grows', dists);
        ok(/^\d+:\d\d\.\d$/.test(await frame.locator('#time').textContent()), 'the clock is running', await frame.locator('#time').textContent());
        await page.keyboard.press('f');
        s = await st(frame);
        ok(s.fast && await frame.locator('#btn-fast').getAttribute('aria-pressed') === 'true', 'f turns on fast mode');
        // the brake only works with skis on the snow: in the air or in a crash the key is ignored.
        // in fast mode the skier can be mid-jump when the key lands, or hit a tree or a ramp while
        // stopping, so wait for the snow first and try again if a jump or a crash got in the way.
        // stopping is not instant: from boost speed (5.4) the drag (0.09 a tick) needs 55 ticks,
        // more than 0.9 s, so wait for the stop itself rather than a fixed time
        for (let tries = 0; tries < 3; tries++) {
            await frame.waitForFunction(() => SLOPEZ_ENGINE.state.mode === 'ski', null, { timeout: 5000 }).catch(() => { });
            const s0 = await st(frame);
            await page.keyboard.press('ArrowUp');
            await frame.waitForFunction(([c, j]) => {
                const q = SLOPEZ_ENGINE.state;
                return q.crashes !== c || q.jumps !== j || q.mode !== 'ski' || (Math.abs(q.d) === 4 && q.v < 0.5);
            }, [s0.crashes, s0.jumps], { timeout: 5000 }).catch(() => { });
            s = await st(frame);
            if (s.crashes === s0.crashes && s.jumps === s0.jumps && s.mode === 'ski') break;
        }
        ok(Math.abs(s.d) === 4 && s.v < 0.5, 'up turns sideways and stops', s);
        await page.keyboard.press('f');

        // the mouse: point down and left of the skier and it turns that way
        const box = await frame.locator('#slope').boundingBox();
        const ui = (await st(frame)).ui;
        const skierAt = { x: box.x + Math.round(ui.vw / 2) * ui.scale, y: box.y + Math.round(ui.vh * 0.34) * ui.scale };
        await page.mouse.move(skierAt.x, skierAt.y + 100);
        await page.mouse.move(skierAt.x - 90, skierAt.y + 90, { steps: 4 });
        await page.waitForTimeout(100);
        s = await st(frame);
        ok(s.d === -2 || s.mode !== 'ski', 'the mouse down and to the left steers down and to the left', s);
        await page.mouse.move(skierAt.x + 4, skierAt.y + 120, { steps: 4 });
        await page.waitForTimeout(100);
        s = await st(frame);
        ok(s.d === 0 || s.mode !== 'ski', 'straight below it is straight down', s);
        await page.keyboard.press('ArrowDown');
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOTS, 'slopez-desktop.png') });

        // the desktop minimises the window: it pauses
        await win.locator('button[title="minimize"]').click();
        await frame.waitForFunction(() => SLOPEZ_ENGINE.ui().paused, null, { timeout: 5000 }).catch(() => {});
        ok((await st(frame)).ui.paused, 'minimising the window pauses the run');
        const held = (await st(frame)).y;
        await page.waitForTimeout(300);
        ok((await st(frame)).y === held, 'and the skier holds still');
        await page.locator('#' + await win.getAttribute('id') + '-tb').click();
        await page.waitForFunction(() => !document.querySelector('.framed-slopez-window').getAnimations().some(a => a.playState === 'running'));
        await frame.locator('#overlay').getByRole('button', { name: 'resume' }).click();
        ok(!(await st(frame)).ui.paused, 'resume picks the run back up');
        await page.keyboard.press('p');
        ok((await st(frame)).ui.paused, 'p pauses');
        await page.keyboard.press('p');
        ok(!(await st(frame)).ui.paused, 'p resumes');

        // the same window again, with the test hook switched on
        await page.evaluate(() => {
            window.__achievements = [];
            const real = window.unlockAchievement;
            window.unlockAchievement = function (id) { window.__achievements.push(id); return real.apply(this, arguments); };
            openClassicNow('slopez', { query: 'test=1' });
        });
        const tf = await gameFrame(page);
        ok(await E(tf, () => typeof SLOPEZ_ENGINE.forceAvalanche === 'function'), 'with ?test=1 the frame has its test hook');

        // a ramp right ahead, a real jump and a real trick key in the air
        await E(tf, () => {
            SLOPEZ_ENGINE.newGame(98, { empty: true });
            SLOPEZ_ENGINE.state.loaded[0].push({ id: 'test-ramp', type: 'ramp', x: 0, y: 120, hx: 0, hy: 120 });
        });
        await tf.locator('#slope').focus();
        await tf.waitForFunction(() => SLOPEZ_ENGINE.state.mode === 'air', null, { timeout: 8000 }).catch(() => {});
        await page.keyboard.press('1');
        await tf.waitForFunction(() => SLOPEZ_ENGINE.state.mode !== 'air', null, { timeout: 8000 }).catch(() => {});
        s = await st(tf);
        ok(s.jumps === 1 && s.tricks === 1 && s.style >= 20 && s.mode === 'ski', 'off the ramp, 1 in the air is a spread eagle that lands for style: ' + s.style, s);
        await page.waitForTimeout(100);
        ok((await tf.locator('#style').textContent()) === String(s.style), 'the style counter shows it');

        // the avalanche: first seen rolling in, then forced onto a standing skier
        await E(tf, () => { SLOPEZ_ENGINE.newGame(5, { empty: true }); const s = SLOPEZ_ENGINE.state; s.y = s.prevY = s.maxY = SLOPEZ_ENGINE.sim.AV_AT + 10; s.v = 3; });
        await tf.waitForFunction(() => SLOPEZ_ENGINE.state.av && SLOPEZ_ENGINE.state.y - SLOPEZ_ENGINE.state.av.y < 90, null, { timeout: 15000 }).catch(() => {});
        ok(await tf.locator('#speed-field.warn').count() === 1, 'once the snow lets go the speed field turns red');
        await page.screenshot({ path: path.join(SHOTS, 'slopez-avalanche.png') });
        await E(tf, () => SLOPEZ_ENGINE.forceAvalanche(40));
        await tf.waitForFunction(() => SLOPEZ_ENGINE.state.mode === 'buried', null, { timeout: 8000 }).catch(() => {});
        s = await st(tf);
        ok(s.mode === 'buried' && s.av, 'snow 40 units behind a standing skier buries him', s);
        ok((await page.evaluate(() => window.__achievements)).includes('slopez_buried'), 'and the burial calls the desktop\'s unlockAchievement(\'slopez_buried\')', await page.evaluate(() => window.__achievements));
        await page.waitForTimeout(2200);
        await page.screenshot({ path: path.join(SHOTS, 'slopez-buried.png') });
        await tf.getByRole('button', { name: 'ski again' }).waitFor({ timeout: 8000 });
        ok(/snowed under/.test(await tf.locator('#overlay').textContent()) && (await st(tf)).phase === 'over', 'after the burial the run is over');
        const saved = await E(tf, () => JSON.parse(localStorage.getItem('mrhakan98-slopez-stats')));
        ok(saved && saved.bestDist >= 1500 && saved.buried === 1 && saved.runs === 1, 'the stats keep the best distance and count the burial', saved);
        ok(/best: 1[5-9]\d\dm/.test(await tf.locator('#best').textContent()), 'the status bar shows the best distance', await tf.locator('#best').textContent());
        await tf.getByRole('button', { name: 'ski again' }).click();
        s = await st(tf);
        ok(s.ui.mode === 'play' && s.y < 20 && !s.av, 'ski again starts at the top with no avalanche', s);

        // the canvas really has a mountain on it
        await E(tf, () => SLOPEZ_ENGINE.newGame(7));
        await page.waitForTimeout(1500);
        const pixels = await E(tf, () => {
            const c = document.getElementById('slope'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let snow = 0, pine = 0, jacket = 0, helmet = 0;
            for (let i = 0; i < d.length; i += 4) {
                const r = d[i], g = d[i + 1], b = d[i + 2];
                if (r > 235 && g > 240 && b > 245) snow++;
                else if (r < 40 && g > 110 && g < 150 && b > 100 && b < 135) pine++;
                else if (r > 240 && g > 90 && g < 120 && b < 50) jacket++;
                else if (r > 95 && r < 125 && g < 70 && b > 180) helmet++;
            }
            return { snow, pine, jacket, helmet };
        });
        ok(pixels.snow > 10000 && pixels.pine > 20 && pixels.jacket > 3 && pixels.helmet > 3, 'the canvas draws snow, teal pines, an orange jacket and a purple helmet', pixels);
        const frameErrors = [...await E(frame, () => window.__skErrors).catch(() => []), ...await E(tf, () => window.__skErrors)];
        ok(!errors.length && !frameErrors.length, 'no page or console errors on the desktop', [...errors, ...frameErrors]);
        await ctx.close();
    }

    // ---------------- standalone page ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        await page.goto(BASE + '/games/slopez/');
        await page.waitForFunction(() => window.SLOPEZ_ENGINE);
        ok(await page.locator('.titlebar').isVisible(), 'the page also works on its own, with its title bar');
        await page.keyboard.press('Enter');
        ok((await st(page)).ui.mode === 'play', 'enter starts a run');
        const fits = await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1);
        ok(fits, 'and the whole window fits 1280x800 without scrolling');
        await page.waitForTimeout(1200);
        await page.screenshot({ path: path.join(SHOTS, 'slopez-standalone.png') });
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
        ok((await st(page)).ui.paused, 'a hidden tab pauses');
        await page.keyboard.press('Escape');
        ok(!(await st(page)).ui.paused, 'escape resumes');
        await page.evaluate(() => dispatchEvent(new Event('blur')));
        ok((await st(page)).ui.paused, 'losing focus pauses too');
        ok(!errors.length, 'no page errors standalone', errors);
        await ctx.close();
    }

    // ---------------- a phone ----------------
    {
        const ctx = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
        const page = await ctx.newPage(), errors = watch(page);
        const { frame } = await openGame(page);
        const tapOn = async loc => { const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
        await tapOn(frame.getByRole('button', { name: 'start skiing' }));
        ok((await st(frame)).ui.mode === 'play', 'a tap starts a run on a phone');
        const box = await frame.locator('#slope').boundingBox();
        ok(box && box.width >= 280 && box.height >= 300 && box.height > box.width * 0.9, 'the slope is portrait and a usable size', box);
        // a real finger: press below the skier and drag down and to the right
        const ui = (await st(frame)).ui;
        const sx = box.x + Math.round(ui.vw / 2) * ui.scale, sy = box.y + Math.round(ui.vh * 0.34) * ui.scale;
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy + 30 }] });
        for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx + i * 16, y: sy + 30 + i * 12 }] });
        await page.waitForTimeout(150);
        let s = await st(frame);
        ok(s.d === 2 || s.mode !== 'ski', 'dragging down-right from the skier steers down-right', s);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx - 6, y: sy + 140 }] });
        await page.waitForTimeout(100);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        s = await st(frame);
        ok(s.d === 0 || s.mode !== 'ski', 'and straight below it is straight down', s);
        const y1 = s.y;
        await page.waitForTimeout(800);
        ok((await st(frame)).y > y1 + 20 || (await st(frame)).crashes > 0, 'the run keeps going after the finger lifts');
        await tapOn(frame.locator('#btn-fast'));
        ok((await st(frame)).fast, 'the fast button works by touch');
        await page.waitForTimeout(600);
        await page.screenshot({ path: path.join(SHOTS, 'slopez-phone.png') });
        await tapOn(frame.locator('#btn-pause'));
        ok((await st(frame)).ui.paused, 'the pause button works by touch');
        await tapOn(frame.locator('#overlay').getByRole('button', { name: 'resume' }));
        ok(!(await st(frame)).ui.paused, 'and resume');
        const outer = await noOverflow(page), inner = await noOverflow(frame);
        ok(outer.s <= outer.c + 1, 'the desktop does not overflow sideways at 390px', outer);
        ok(inner.s <= inner.c + 1, 'nor does the game inside its window', inner);
        const controls = await E(frame, () => [...document.querySelectorAll('.controls button')].every(b => { const r = b.getBoundingClientRect(); return r.right <= document.documentElement.clientWidth + 1 && r.height >= 30; }));
        ok(controls, 'the six control buttons fit and are tappable');
        const frameErrors = await E(frame, () => window.__skErrors);
        ok(!errors.length && !frameErrors.length, 'no page errors on the phone', [...errors, ...frameErrors]);
        await ctx.close();
    }
    // the standalone page on a phone fits portrait
    {
        const ctx = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
        const page = await ctx.newPage(), errors = watch(page);
        await page.goto(BASE + '/games/slopez/');
        await page.waitForFunction(() => window.SLOPEZ_ENGINE);
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }));
        ok(m.sw <= m.cw + 1 && m.sh <= m.ih + 1, 'standalone at 390x844 fits without scrolling either way', m);
        await page.screenshot({ path: path.join(SHOTS, 'slopez-phone-standalone.png') });
        ok(!errors.length, 'no page errors standalone on a phone', errors);
        await ctx.close();
    }
} catch (e) {
    fail++;
    console.log('  FAIL  ' + (e && e.stack || e));
} finally {
    await browser.close();
    server.close();
}
console.log(fail ? fail + ' of ' + checks + ' slopez browser checks FAILED' : checks + ' slopez browser checks passed');
process.exit(fail ? 1 : 0);

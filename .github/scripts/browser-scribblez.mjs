// browser-scribblez.mjs - scribblez 98 from the start menu: the how-to, a track
// drawn with real mouse drags (pencil, straight line, eraser, undo), a ride on
// it on the notebook page, game-pause from the desktop, the demo ride that earns
// scribblez_ride with the fox's happy pose, a crash that flips the tray, save
// slots and export/import through the dialog, the track kept across a reload,
// the same ride hash as node, and a phone with a real finger. Own static
// server, nothing from outside.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SHOTS = process.env.TMPDIR || '/tmp';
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
// the node rules check keeps the stored ride hashes; the browser has to agree with them
const HASH_FIRST = (fs.readFileSync(path.join(ROOT, '.github/scripts/check-scribblez.mjs'), 'utf8').match(/'first run': '([^']+)'/) || [])[1];

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
let checks = 0;
const ok = msg => { checks++; console.log('  ok  ' + msg); };
const E = (frame, fn, arg) => frame.evaluate(fn, arg);

async function desktop(options) {
    const ctx = await browser.newContext(options);
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked */ } });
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
    await page.evaluate(() => startMenuAction('scribblez'));
    const win = page.locator('.app-window').filter({ has: page.locator('iframe.framed-game[src*="scribblez"]') });
    await win.waitFor({ timeout: 15000 });
    const iframe = win.locator('iframe.framed-game');
    const frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.LS_ENGINE && document.readyState === 'complete');
    return { win, frame, iframe };
}
// world units to page pixels, through the camera and wherever the canvas sits
async function toPage(frame, x, y) {
    const box = await frame.locator('#view').boundingBox();
    const s = await E(frame, ([a, b]) => LS_ENGINE.toScreen(a, b), [x, y]);
    return { x: box.x + s.x, y: box.y + s.y };
}
async function drag(page, frame, pts, opts = {}) {
    let p = await toPage(frame, pts[0][0], pts[0][1]);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down(opts);
    for (const [x, y] of pts.slice(1)) { p = await toPage(frame, x, y); await page.mouse.move(p.x, p.y, { steps: 8 }); }
    await page.mouse.up(opts);
}
const lines = frame => E(frame, () => LS_ENGINE.editor.lines.length);

try {
    // ------------------------------------------------------------ desktop
    const ctx = await desktop({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage(), errors = watch(page);
    const { frame, iframe } = await openGame(page);
    assert.match(await iframe.getAttribute('src'), /games\/scribblez\/.*embed=1/);
    assert.equal(await E(frame, () => document.documentElement.dataset.embedded), 'true');
    assert.equal(await frame.locator('.titlebar').isVisible(), false, 'embedded: the desktop owns the titlebar');
    ok('the start menu frames games/scribblez/?embed=1 in a desktop window');

    await frame.getByRole('dialog', { name: 'how to play' }).waitFor();
    assert.equal(await lines(frame) > 50, true, 'a first visit starts on a demo');
    await frame.getByRole('button', { name: 'got it' }).click();
    assert.equal(await frame.getByRole('dialog', { name: 'how to play' }).isVisible(), false);
    ok('first visit: the how-to over a demo track, and got it closes it');

    // a blank page, then a hill drawn with a real mouse
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.getByRole('button', { name: 'new track' }).click();
    assert.equal(await lines(frame), 0);
    await frame.getByRole('button', { name: 'pencil' }).click();
    await frame.locator('#view').focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('-');
    assert.ok(Math.abs(await E(frame, () => LS_ENGINE.cam.z) - 1.024) < 1e-9, '- zooms out');
    await drag(page, frame, [[-40, 22], [20, 34], [80, 56], [140, 80], [200, 96], [260, 104], [300, 106]]);
    const drawn = await lines(frame);
    assert.ok(drawn >= 6, 'a pencil drag leaves a chain of lines: ' + drawn);
    assert.equal(await frame.getByRole('button', { name: 'undo' }).isEnabled(), true);
    ok('pencil: one real drag draws ' + drawn + ' lines under the fox');

    await page.keyboard.press('w');
    assert.equal(await E(frame, () => LS_ENGINE.tool()), 'line');
    await page.keyboard.press('2');
    await drag(page, frame, [[300, 106], [440, 110]]);
    assert.equal(await lines(frame), drawn + 1);
    assert.equal(await E(frame, () => { const l = LS_ENGINE.editor.lines[LS_ENGINE.editor.lines.length - 1]; return [l.t, l.x1, l.y1]; }).then(v => v.join()), '1,300,106', 'the straight line snapped onto the pencil line end and is orange marker');
    await page.keyboard.press('1');
    ok('w and 2: a straight orange marker line, snapped to the end of the hill');

    await page.keyboard.press('e');
    await drag(page, frame, [[380, 80], [380, 130]]);
    assert.equal(await lines(frame), drawn, 'the eraser took the marker line');
    await page.keyboard.press('Control+z');
    assert.equal(await lines(frame), drawn + 1, 'ctrl+z put it back');
    await page.keyboard.press('Control+Shift+z');
    await page.keyboard.press('Control+z');
    assert.equal(await lines(frame), drawn + 1);
    ok('e erases with a drag, ctrl+z and ctrl+shift+z undo and redo it');

    // ride it
    await page.keyboard.press('q');
    const cam0 = await E(frame, () => [LS_ENGINE.cam.x, LS_ENGINE.cam.y]);
    await page.keyboard.press('Space');
    await frame.waitForFunction(() => LS_ENGINE.mode() === 'play' && LS_ENGINE.ride().steps > 60, null, { timeout: 10000 });
    const ride = await E(frame, () => { const r = LS_ENGINE.ride(); return { x: r.px[4], y: r.py[4], contact: r.contactSteps, crashed: r.crashed, cam: LS_ENGINE.cam.x }; });
    assert.ok(ride.x > 60 && ride.y > 20, 'the rider went downhill: ' + JSON.stringify(ride));
    assert.ok(ride.contact > 20 && !ride.crashed, 'on the drawn line, still on the tray: ' + JSON.stringify(ride));
    await frame.waitForFunction(() => LS_ENGINE.ride().steps > 240, null, { timeout: 15000 });
    const view = await E(frame, () => { const r = LS_ENGINE.ride(), s = LS_ENGINE.toScreen(r.px[4], r.py[4]), c = document.getElementById('view'); return { s, w: c.clientWidth, h: c.clientHeight, cam: [LS_ENGINE.cam.x, LS_ENGINE.cam.y] }; });
    assert.ok(view.cam[0] !== cam0[0] || view.cam[1] !== cam0[1], 'the camera moved with him');
    assert.ok(view.s.x > 0 && view.s.x < view.w && view.s.y > 0 && view.s.y < view.h, 'and kept him on screen: ' + JSON.stringify(view));
    assert.equal(await frame.getByRole('button', { name: 'pause' }).isVisible(), true);
    assert.equal(await E(frame, () => LS_ENGINE.pose()), 'ride');
    // the page is cream notebook paper, not a white canvas
    const paper = await E(frame, () => { const c = document.getElementById('view'), d = c.getContext('2d').getImageData(Math.round(c.width * 0.6), 8, 40, 40).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k] / (d.length / 4); return m.map(Math.round); });
    assert.ok(paper[0] > 200 && paper[2] < paper[0] - 12 && !(paper[0] === 255 && paper[1] === 255 && paper[2] === 255), 'cream paper under the grid (average colour of a patch): ' + paper);
    await page.screenshot({ path: path.join(SHOTS, 'scribblez-ride.png') });
    ok('space plays: the fox rides his tray down the drawn hill on cream paper and the camera follows');

    await page.evaluate(() => document.querySelector('iframe.framed-game[src*="scribblez"]').contentWindow.postMessage({ type: 'game-pause' }, location.origin));
    await frame.waitForFunction(() => LS_ENGINE.mode() === 'pause');
    const held = await E(frame, () => LS_ENGINE.ride().steps);
    await page.waitForTimeout(300);
    assert.equal(await E(frame, () => LS_ENGINE.ride().steps), held, 'paused means paused');
    ok('game-pause from the desktop pauses the ride');

    await page.keyboard.press('i');
    assert.equal(await E(frame, () => LS_ENGINE.flag()), held, 'i plants the flag where he is');
    await page.keyboard.press('u');
    assert.equal(await E(frame, () => LS_ENGINE.mode() + ':' + LS_ENGINE.ride().steps), 'edit:0', 'u rewinds to the start');
    await page.keyboard.press('Space');
    await frame.waitForFunction(() => LS_ENGINE.mode() === 'play');
    assert.ok(await E(frame, () => LS_ENGINE.ride().steps) >= held, 'play starts again from the flag');
    await page.keyboard.press('u');
    await page.keyboard.press('i');
    assert.equal(await E(frame, () => LS_ENGINE.flag()), -1, 'i when stopped pulls the flag out');
    ok('flag, stop and rewind, play from the flag');

    // the same ride as node, in this browser's engine
    const browserHash = await E(frame, () => ScribblezSim.createRide(ScribblezSim.demos()[0]).run(400).hash());
    assert.equal(browserHash, HASH_FIRST, 'the browser rides first run exactly like node');
    ok('determinism: first run hashes to ' + HASH_FIRST + ' in the browser too');

    // save, wipe, load, export, import through the dialog
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.getByLabel('track name').fill('my hill');
    await frame.getByRole('button', { name: 'save', exact: true }).click();
    const stored = await E(frame, () => JSON.parse(localStorage.getItem('mrhakan98-scribblez-tracks')));
    assert.equal(stored.length, 1); assert.equal(stored[0].name, 'my hill'); assert.equal(stored[0].n, drawn + 1);
    await frame.getByRole('button', { name: 'export' }).click();
    const exported = await frame.locator('#io').inputValue();
    assert.ok(exported.startsWith('{"v":1,"name":"my hill"'), exported.slice(0, 40));
    await frame.getByRole('button', { name: 'new track' }).click();
    assert.equal(await lines(frame), 0);
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.getByRole('button', { name: 'load my hill' }).click();
    assert.equal(await lines(frame), drawn + 1, 'the slot loads back');
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.getByRole('button', { name: 'new track' }).click();
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.locator('#io').fill('this is not a track');
    await frame.getByRole('button', { name: 'import' }).click();
    assert.equal(await lines(frame), 0, 'junk does not import');
    await frame.locator('#io').fill(exported);
    await frame.getByRole('button', { name: 'import' }).click();
    assert.equal(await lines(frame), drawn + 1, 'the export imports');
    assert.equal(await frame.getByRole('dialog', { name: 'tracks' }).isVisible(), false);
    ok('tracks dialog: save to a named slot, load it back, export and import the text');

    // the demo that earns the trophy, sped up
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.getByRole('button', { name: 'first run' }).click();
    await E(frame, () => LS_ENGINE.setSpeed(12));
    await frame.getByRole('button', { name: 'play' }).click();
    await frame.waitForFunction(() => LS_ENGINE.awarded() && LS_ENGINE.pose() === 'happy', null, { timeout: 20000, polling: 'raf' });
    assert.equal(await E(frame, () => LS_ENGINE.ride().crashed), false);
    await page.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem('achievements') || '{}').scribblez_ride; } catch (_) { return false; } }, null, { timeout: 5000 });
    await E(frame, () => { LS_ENGINE.setSpeed(1); LS_ENGINE.pause(); });
    await page.screenshot({ path: path.join(SHOTS, 'scribblez-demo.png') });
    ok('first run: 15 seconds on the tray, a happy fox, and scribblez_ride unlocks on the desktop');

    // bad idea ends upside down: the tray flips, the fox tumbles
    await frame.getByRole('button', { name: 'tracks' }).click();
    await frame.getByRole('button', { name: 'bad idea' }).click();
    await E(frame, () => LS_ENGINE.setSpeed(6));
    await frame.getByRole('button', { name: 'play' }).click();
    await frame.waitForFunction(() => LS_ENGINE.ride().crashed && LS_ENGINE.ride().steps > LS_ENGINE.ride().crashStep + 40, null, { timeout: 20000 });
    const said = await E(frame, () => { const m = document.getElementById('st-msg').textContent; LS_ENGINE.setSpeed(1); LS_ENGINE.pause(); return m; });
    assert.equal(await E(frame, () => LS_ENGINE.pose()), 'crash');
    assert.match(said, /tray/);
    await page.screenshot({ path: path.join(SHOTS, 'scribblez-crash.png') });
    ok('bad idea: the crash pose, and the status line blames the tray');

    // the track survives a reload of the window
    await E(frame, () => LS_ENGINE.save());
    const keep = await lines(frame);
    await frame.goto(BASE + '/games/scribblez/?embed=1');
    await frame.waitForFunction(() => window.LS_ENGINE);
    assert.equal(await lines(frame), keep);
    assert.equal(await frame.getByRole('dialog', { name: 'how to play' }).isVisible(), false, 'no how-to the second time');
    ok('reload: the track is where it was left, and the how-to stays away');
    assert.deepEqual(errors, []);
    ok('no page or console errors on the desktop');
    await ctx.close();

    // ------------------------------------------------------------ blocked storage
    {
        const c = await browser.newContext({ viewport: { width: 1000, height: 700 } });
        await c.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
        const p = await c.newPage(), errs = watch(p);
        await p.goto(BASE + '/games/scribblez/');
        await p.waitForFunction(() => window.LS_ENGINE);
        assert.equal(await p.locator('.titlebar').isVisible(), true, 'standalone: its own titlebar');
        await p.getByRole('button', { name: 'got it' }).click();
        await p.keyboard.press('Space');
        await p.waitForFunction(() => LS_ENGINE.ride().steps > 30);
        await p.getByRole('button', { name: 'tracks' }).click();
        await p.getByRole('button', { name: 'save', exact: true }).click();
        await p.waitForFunction(() => /would not let me save/.test(document.getElementById('st-msg').textContent), null, { timeout: 3000 });
        assert.deepEqual(errs, []);
        ok('blocked storage: it still rides, and saving says no instead of throwing');
        await c.close();
    }

    // ------------------------------------------------------------ phone
    {
        const c = await desktop({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
        await c.addInitScript(() => { try { localStorage.setItem('mrhakan98-scribblez-prefs', JSON.stringify({ help: true })); localStorage.setItem('mrhakan98-scribblez-save', JSON.stringify({ t: '{"v":1,"name":"blank","l":[]}', f: -1 })); } catch (_) { /* blocked */ } });
        const p = await c.newPage(), errs = watch(p);
        const { frame: f, iframe } = await openGame(p);
        assert.equal(await lines(f), 0);
        // a real finger drags a hill
        const cdp = await c.newCDPSession(p);
        const pts = [];
        for (const [x, y] of [[-8, 22], [17, 30], [42, 42], [67, 55], [92, 64], [117, 70]]) pts.push(await toPage(f, x, y));
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0].x, y: pts[0].y }] });
        for (const q of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: q.x, y: q.y }] }); await p.waitForTimeout(16); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await f.waitForFunction(() => LS_ENGINE.editor.lines.length > 0, null, { timeout: 3000 }).catch(() => {});
        assert.ok(await lines(f) >= 4, 'a finger drag draws: ' + await lines(f) + ' ' + JSON.stringify(pts));
        const play = f.getByRole('button', { name: 'play' });
        const b = await play.boundingBox();
        await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        await f.waitForFunction(() => LS_ENGINE.mode() === 'play' && LS_ENGINE.ride().steps > 120, null, { timeout: 10000 });
        assert.ok(await E(f, () => LS_ENGINE.ride().px[4]) > 60, 'and a tap on play sends him down it');
        const outer = await p.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
        const inner = await E(f, () => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
        assert.ok(outer.s <= outer.c + 1, 'desktop page does not widen: ' + JSON.stringify(outer));
        assert.ok(inner.s <= inner.c + 1, 'game page does not widen: ' + JSON.stringify(inner));
        assert.ok((await iframe.boundingBox()).width <= 390, 'the game window fits the phone');
        const offside = await E(f, () => [...document.querySelectorAll('.toolbar button')].filter(x => { const r = x.getBoundingClientRect(); return r.right > innerWidth + 1 || r.width < 24 || r.height < 28; }).map(x => x.textContent));
        assert.deepEqual(offside, [], 'every toolbar button is on screen and big enough to hit');
        assert.ok((await f.locator('#view').boundingBox()).height > 200, 'and there is room left to draw');
        await p.screenshot({ path: path.join(SHOTS, 'scribblez-phone.png') });
        assert.deepEqual(errs, []);
        ok('390x844 phone: a finger draws, a tap plays, nothing overflows sideways');
        await c.close();
    }
} finally {
    await browser.close();
    server.close();
}
console.log(checks + ' scribblez browser checks passed');

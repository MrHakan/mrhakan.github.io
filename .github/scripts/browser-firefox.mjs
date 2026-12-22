// ===================================================================
// browser-firefox.mjs — the site in the one engine nothing else here opens
//
// Every other suite runs in chromium, and the phone one again in webkit. This
// is the short pass in firefox: the desktop comes up, the start menu and a
// window work with a real mouse, a shared link opens its game once, and each
// game on the desktop opens, shows something and closes without an error.
// It does not play them; the suites that do are chromium's.
//
// BROWSER=chromium runs the same thing where firefox will not start.
// ===================================================================
import playwright from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { mockGiscus } from './mock-giscus.mjs';

const ROOT = process.cwd();
const ENGINE = process.env.BROWSER || 'firefox';
const SHOTS = '.ci-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

let failures = 0;
const expect = (c, m, d) => { if (!c) failures++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (d ? '  (' + d + ')' : '')); };
const browser = await playwright[ENGINE].launch(ENGINE === 'chromium' && process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
console.log(ENGINE + ' ' + browser.version());

try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
    await ctx.route('**/*', r => /^(data|blob):/.test(r.request().url()) || r.request().url().startsWith(BASE) ? r.continue() : r.abort());
    await mockGiscus(ctx);
    await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); localStorage.setItem('screensaver', 'none'); } catch (e) { } });
    let errors = [];
    const visit = async at => {
        const p = await ctx.newPage();
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(BASE + at, { waitUntil: 'load' });
        await p.waitForFunction(() => window.WEB && typeof startMenuAction === 'function');
        return p;
    };
    const windows = p => p.evaluate(() => [...document.querySelectorAll('.app-window[id]')].filter(w => w.id && !w.querySelector('.bj-loading')).map(w => w.id));
    const opened = (p, had) => p.waitForFunction(had => [...document.querySelectorAll('.app-window[id]')].find(w => w.id && !had.includes(w.id) && !w.querySelector('.bj-loading'))?.id, had, { timeout: 20000, polling: 100 }).then(h => h.jsonValue(), () => null);

    console.log('\n== the desktop ==');
    const p = await visit('/');
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page does not scroll sideways');
    await p.click('#start-button');
    expect(await p.locator('#start-menu').isVisible(), 'the start button opens the start menu');
    await p.keyboard.press('Escape');
    let had = await windows(p);
    await p.evaluate(() => startMenuAction('calc'));
    const calc = await opened(p, had);
    expect(!!calc, 'a window opens');
    // a window grows into place as it opens: measured halfway, the drag looks short by what was left of that
    await p.evaluate(id => Promise.all(document.getElementById(id).getAnimations().map(a => a.finished.catch(() => { }))), calc);
    const bar = p.locator('#' + calc + ' .app-window-title'), from = await bar.boundingBox();
    await p.mouse.move(from.x + 10, from.y + 6);
    await p.mouse.down();
    await p.mouse.move(from.x + 90, from.y + 66, { steps: 6 });
    await p.mouse.up();
    const to = await bar.boundingBox();
    expect(Math.abs(to.x - from.x - 80) < 2 && Math.abs(to.y - from.y - 60) < 2, 'and moves with the mouse', (to.x - from.x).toFixed(1) + ', ' + (to.y - from.y).toFixed(1) + ' for 80, 60');
    await p.click('#' + calc + ' [aria-label="close"]');
    expect(await p.waitForFunction(id => !document.getElementById(id), calc, { timeout: 5000 }).then(() => true, () => false), 'and closes with its button');
    await p.screenshot({ path: SHOTS + '/firefox-desktop.png' });
    expect(!errors.length, 'no page errors', errors.join(' | '));

    console.log('\n== a shared link ==');
    errors = [];
    const s = await visit('/?app=snake');
    expect(!!await opened(s, []), '?app=snake opens the game');
    await s.waitForTimeout(500);
    expect((await windows(s)).length === 1, 'once', (await windows(s)).join(', '));
    expect(!errors.length, 'no page errors', errors.join(' | '));
    await s.close();

    console.log('\n== every game on the desktop ==');
    const games = JSON.parse(fs.readFileSync('data/desktop-games.json', 'utf8')).map(g => g.app);
    for (const app of games) {
        errors = [];
        had = await windows(p);
        const t = Date.now();
        await p.evaluate(a => startMenuAction(a), app);
        const id = await opened(p, had);
        // a picture, a frame with a page in it, or enough words and buttons to be a menu
        const shows = id && await p.waitForFunction(id => {
            const w = document.getElementById(id), big = e => { const r = e.getBoundingClientRect(); return r.width > 100 && r.height > 100; };
            const full = d => [...d.querySelectorAll('canvas, svg, img')].some(big) || (d.querySelectorAll('button').length > 3 && d.textContent.trim().length > 60);
            return !!w && (full(w) || [...w.querySelectorAll('iframe')].some(f => big(f) && f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.body && full(f.contentDocument.body)));
        }, id, { timeout: 20000, polling: 100 }).then(() => true, () => false);
        await p.waitForTimeout(250);
        if (!shows || errors.length) await p.screenshot({ path: SHOTS + '/firefox-' + app + '.png' }).catch(() => { });
        await p.evaluate(had => [...document.querySelectorAll('.app-window[id]')].filter(w => w.id && !had.includes(w.id)).forEach(w => closeAppWindow(w.id)), had);
        const gone = await p.waitForFunction(id => !document.getElementById(id), id, { timeout: 10000, polling: 100 }).then(() => true, () => false);
        expect(shows && gone && !errors.length, app + ' opens, shows something and closes', [(Date.now() - t) + ' ms', !id && 'no window', id && !shows && 'nothing in it', !gone && 'stays open', ...errors].filter(Boolean).join(' | '));
    }
    expect(games.length > 30, games.length + ' games opened');
} finally { await browser.close(); server.close(); }
console.log(failures ? `\n${failures} checks FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);

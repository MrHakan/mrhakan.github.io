// browser-linesled.mjs - line sled 98 placeholder in a real browser: the start menu
// entry opens a desktop window and nothing throws. Own server, no outside
// traffic. The game's own worker replaces this with real play.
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

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked storage */ }
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
    await page.evaluate(() => startMenuAction('linesled'));
    const opened = await page.waitForFunction(t => [...document.querySelectorAll('.app-window')]
        .some(w => w.id && !w.querySelector('.bj-loading') && (w.querySelector('.app-window-title')?.textContent || '').includes(t)), 'line sled 98', { timeout: 15000 })
        .then(() => true, () => false);
    ok(opened, 'the start menu opens a line sled 98 window');
    const src = await page.locator('.app-window iframe.framed-game').last().getAttribute('src').catch(() => '');
    ok(/games\/line-sled\/.*embed=1/.test(src || ''), 'and it frames games/line-sled/ with ?embed=1', src);
    const frame = await (await page.locator('.app-window iframe.framed-game').last().elementHandle()).contentFrame();
    await frame.waitForLoadState('load');
    ok(await frame.evaluate(() => document.documentElement.dataset.embedded === 'true'), 'and the page knows it is embedded');
    await page.waitForTimeout(300);
    ok(!errors.length, 'no page or console errors', errors);
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' linesled browser checks FAILED' : checks + ' linesled browser checks passed');
process.exit(fail ? 1 : 0);

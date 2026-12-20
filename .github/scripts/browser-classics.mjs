// browser-classics.mjs — the games flyout spills into columns, and every new entry opens a desktop popup.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = process.cwd();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({
    args: ['--mute-audio', '--disable-audio-output'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
});
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL  ') + m); if (!c) fail++; };
try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.route('**/*', r => r.request().url().startsWith(BASE) || r.request().url().startsWith('data:') ? r.continue() : r.abort());
    await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) {} });
    const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(BASE + '/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof startMenuAction === 'function');
    await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    await p.click('#start-button').catch(() => p.evaluate(() => document.querySelector('[onclick*="toggleStartMenu"], #start-btn')?.click()));
    const games = p.locator('.start-sub', { has: p.locator('.has-sub', { hasText: 'games' }) }).first();
    await games.locator('.has-sub').hover();
    await p.waitForTimeout(300);
    const box = await games.locator('.start-flyout').evaluate(f => { const r = f.getBoundingClientRect(); const cols = new Set([...f.querySelectorAll(':scope > .start-item')].map(b => Math.round(b.getBoundingClientRect().left))); const bar = document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight; return { display: getComputedStyle(f).display, cols: cols.size, bottom: r.bottom, bar, right: r.right, width: innerWidth }; });
    console.log(JSON.stringify(box));
    ok(box.display === 'grid' && box.cols >= 2, 'the games flyout spills into ' + box.cols + ' columns to the right');
    ok(box.bottom <= box.bar + 1, 'and stays above the taskbar');
    ok(box.right <= box.width, 'and inside the screen');
    await p.screenshot({ path: process.env.SHOT || path.join(process.env.TMPDIR || '/tmp', 'classics-flyout.png') });
    // Each game is opened once, on its first use in this page: that is the only
    // time its loading window exists (a second open finds start* defined and
    // skips it), so it is the only time the handoff can leave one behind.
    // A closing window keeps an empty id="" (so :not([id]) never sees it) for its
    // ~110 ms fade, hence !w.id and a wait, not a count. The fade ends on a frame,
    // and with software GL (CI) the 3d lounges hold frames back for seconds while
    // their shaders compile, so a closed placeholder can linger well past 2 s:
    // no open window may still be loading (the leak, checked tight), and the
    // closed ones get time to finish leaving.
    for (const key of ['okey', 'kartz', 'tavla', 'lavatide', 'popz', 'goldclaw', 'pizzashift', 'learntoglide', 'blockroll', 'deepdrill', 'battleship',
        'freecell', 'spider', 'hearts', 'poker', 'twentyone', 'slopez', 'splitz', 'bombz', 'lobz', 'arrowz', 'scribblez', 'chainz']) {
        const live = () => [...document.querySelectorAll('.app-window')].filter(w => w.id && !w.querySelector('.bj-loading')).length;
        const before = await p.evaluate(live);
        const had = await p.evaluate(() => [...document.querySelectorAll('.app-window[id]')].map(w => w.id));
        // Record the loading window from inside the page: classics.js may still be
        // loading (first game) or already here (the rest), and a fast local load can
        // add and remove the placeholder between two polls from out here.
        // the framed games share one loader (games/frame-window.js): only the first
        // of them waits for it, the rest open straight away with no loading window
        const START = { okey: 'startOkey', kartz: 'startKartz', tavla: 'startTavla', lavatide: 'startLavaTide', popz: 'startPopz', battleship: 'startBattleship',
            hearts: 'startHearts', poker: 'startPoker', twentyone: 'startTwentyOne', bombz: 'startBombz', lobz: 'startLobz', arrowz: 'startArrowz' };
        const loaded = await p.evaluate(fn => typeof window[fn] === 'function', START[key] || 'startFramedGame');
        await p.evaluate(k => {
            window.__sawLoading = false;
            const has = n => n.nodeType === 1 && (n.matches('.bj-loading') || n.querySelector('.bj-loading'));
            const mo = new MutationObserver(rs => { if (rs.some(r => [...r.addedNodes].some(has))) { window.__sawLoading = true; mo.disconnect(); } });
            mo.observe(document.body, { childList: true, subtree: true });
            startMenuAction(k);
        }, key);
        const opened = await p.waitForFunction(n => [...document.querySelectorAll('.app-window')].filter(w => w.id && !w.querySelector('.bj-loading')).length > n, before, { timeout: 15000 }).then(() => true, () => false);
        const title = await p.locator('.app-window[id^="app-win"]').last().locator('.app-window-title').first().textContent().catch(() => '');
        ok(opened, key + ' opens a desktop popup: ' + title.trim().slice(0, 40));
        const sawLoading = await p.evaluate(() => window.__sawLoading);
        if (!loaded) ok(sawLoading, key + ' showed its loading window first (so the handoff was exercised)');
        else ok(!sawLoading, key + ' opened straight away, its loader already here');
        // polled on a timer, not on frames: these are about the windows, and with the
        // lounges and the 3d games open on software gl a frame can take seconds to come
        // (chainz, with no loading window at all, once failed the 2 s here unpolled)
        const handed = await p.waitForFunction(() => ![...document.querySelectorAll('.app-window')].some(w => w.id && w.querySelector('.bj-loading')), null, { timeout: 2000, polling: 50 }).then(() => true, () => false);
        const cleared = handed && await p.waitForFunction(() => !document.querySelector('.bj-loading') && ![...document.querySelectorAll('.app-window')].some(w => !w.id), null, { timeout: 12000, polling: 100 }).then(() => true, () => false);
        const left = await p.evaluate(() => [...document.querySelectorAll('.app-window')].map(w => (w.id || '(no id)') + ':' + (w.querySelector('.bj-loading')?.textContent || '')).join(', '));
        ok(cleared, key + ' leaves no loading window behind  [' + left + ']');
        // then close it: two dozen games left open (the lounges and the 3d ones drawing on
        // software gl) made every later open take seconds, which is not what this checks
        await p.evaluate(had => [...document.querySelectorAll('.app-window[id]')].filter(w => !had.includes(w.id)).forEach(w => closeAppWindow(w.id)), had);
        await p.waitForFunction(() => ![...document.querySelectorAll('.app-window')].some(w => !w.id), null, { timeout: 15000, polling: 100 }).catch(() => { });
    }
    ok(!errors.length, 'no page errors ' + errors.join(' | '));
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);

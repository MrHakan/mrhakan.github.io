// ===================================================================
// browser-icons.mjs — the pixel icons, drawn by a real browser
//
//   node .github/scripts/browser-icons.mjs
//   ICON_SHOTS=/some/dir node .github/scripts/browser-icons.mjs
//
// check-icons.mjs reads the sprite and the source. This opens the desktop
// and every place that used to show an emoji (the news, the playground,
// the trophy room, an achievement toast, documents, the toys), and asks the
// browser whether each <use> found its symbol and painted something: an
// icon that points at a missing symbol is an empty box with no error at all.
// Then the taskbar without the tray status, a phone, and the cable out.
// It brings its own server on localhost and nothing leaves the machine.
// ===================================================================
import * as playwright from 'playwright';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.ICON_SHOTS || path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });

let checks = 0, failures = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail !== undefined && detail !== '' ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');

// ---------- a server that answers the way github pages does ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'text/xml',
    '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.txt': 'text/plain' };
let spriteHits = 0;
const server = http.createServer((req, res) => {
    const clean = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (clean === '/src/icons/icons.svg') spriteHits++;
    let file = path.join(ROOT, clean);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end(fs.readFileSync(path.join(ROOT, '404.html'))); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, 'localhost', r));
const BASE = 'http://localhost:' + server.address().port;

const browser = await playwright.chromium.launch();
const errors = [];

async function context(options = {}, { sw = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: sw ? 'allow' : 'block', ...options });
    await ctx.route('**/*', route => {
        const u = route.request().url();
        return u.startsWith(BASE) && !/komarev\.com|waust\.at/.test(u) ? route.continue() : route.abort();
    });
    await ctx.addInitScript(() => {
        try {
            sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1');
            localStorage.setItem('sound-enabled', 'false');
        } catch (e) { }
    });
    return ctx;
}
const ready = p => p.waitForFunction(() => typeof startMenuAction === 'function', null, { timeout: 20000 })
    .then(() => p.evaluate(() => { const b = document.getElementById('boot-screen'); if (b) b.remove(); window.soundEnabled = false; }));
async function open(ctx, url = '/') {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(url + ': ' + e.message));
    p.on('dialog', d => d.dismiss());
    await p.goto(BASE + url, { waitUntil: 'load' });
    await ready(p);
    return p;
}

// Every px-icon inside `scope`: does its <use> point at a symbol that the
// sprite really has, and did that symbol paint pixels? The sprite is fetched
// by the browser for <use>; here it is read once more to know its symbols,
// and a probe icon is painted onto a canvas to see that it is not empty.
const iconsIn = (p, scope) => p.evaluate(async scope => {
    const root = scope ? document.querySelector(scope) : document;
    if (!root) return { found: false, n: 0 };
    const all = [...root.querySelectorAll('svg.px-icon')];
    const ids = all.map(s => (s.querySelector('use') || { getAttribute: () => '' }).getAttribute('href') || '');
    window.__spriteIds = window.__spriteIds || await fetch('/src/icons/icons.svg').then(r => r.text())
        .then(t => [...t.matchAll(/<symbol id="([\w-]+)"/g)].map(m => m[1]));
    const missing = ids.filter(h => !/^#i-/.test(h) || !window.__spriteIds.includes(h.split('#')[1]));
    const shown = all.filter(s => { const r = s.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const sizes = [...new Set(shown.map(s => Math.round(s.getBoundingClientRect().width / (window.devicePixelRatio || 1) * (window.devicePixelRatio || 1))))];
    // the <use> resolved: its shadow tree has the symbol's paths, with a size
    const resolved = shown.filter(s => { const u = s.querySelector('use'); try { const b = u.getBBox(); return b.width > 0 && b.height > 0; } catch (e) { return false; } });
    const names = [...new Set(ids.map(h => h.split('#i-')[1]))];
    return { found: true, n: all.length, shown: shown.length, resolved: resolved.length, missing: missing.slice(0, 5), sizes, names: names.slice(0, 12),
        unknown: ids.filter(h => /#i-unknown$/.test(h)).length };
}, scope);

// one icon taken off the screen: many distinct colours means a picture,
// a blank square is one colour
const paints = (p, sel) => p.evaluate(async sel => {
    const svg = document.querySelector(sel);
    if (!svg) return 0;
    const r = svg.getBoundingClientRect();
    const id = svg.querySelector('use').getAttribute('href').split('#')[1];
    const text = await fetch('/src/icons/icons.svg').then(r => r.text());
    const sym = new DOMParser().parseFromString(text, 'image/svg+xml').getElementById(id);
    if (!sym) return 0;
    const one = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges">' + sym.innerHTML + '</svg>';
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(one);
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, 16, 16).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
    return r.width > 0 ? seen.size : 0;
}, sel);

const EMOJI = /\p{Extended_Pictographic}/u;
const ALLOW = new Set([...'←→↑↓↗↔↕✕✓★☆▸▾◀▶•○●♠♣♥♦♂♀☺☻‼©®™♪♫']);
const emojiIn = (p, scope) => p.evaluate(scope => (document.querySelector(scope) || document.body).innerText, scope)
    .then(t => [...t].filter(c => EMOJI.test(c) && !ALLOW.has(c)));
const noOverflow = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name) });

// ===================================================================
section('the desktop and its news');
// ===================================================================
let desk;
{
    const ctx = await context();
    spriteHits = 0;
    const p = desk = await open(ctx);
    await p.waitForFunction(() => document.querySelectorAll('#news-list .news-item').length > 0, null, { timeout: 15000 });
    await p.waitForFunction(() => { const u = document.querySelector('#news-list .news-icon use'); try { return u && u.getBBox().width > 0; } catch (e) { return false; } }, null, { timeout: 15000 });
    // every icon on the page so far came from this many fetches of the sprite
    const spriteRequests = spriteHits;
    const news = await iconsIn(p, '#news-list');
    expect(news.n > 0 && news.n === await p.locator('#news-list .news-item').count(), 'every news item has a pixel icon', news.n + ' icons');
    expect(news.resolved === news.shown && news.shown > 0, 'and every one of them resolves to a painted symbol', news.resolved + '/' + news.shown);
    expect(!news.missing.length, 'none points at a symbol the sprite does not have', news.missing.join(' '));
    expect(news.sizes.every(s => s === 32), 'news icons are 32px, a whole 2x', news.sizes.join(','));
    expect(await paints(p, '#news-list .news-icon svg') > 2, 'and the first one is a picture, not a blank square');
    expect(!(await emojiIn(p, '#news-panel')).length, 'the news has no emoji left', (await emojiIn(p, '#news-panel')).join(''));
    expect(!(await emojiIn(p, 'body')).length, 'nor has the desktop', (await emojiIn(p, 'body')).join(''));

    // the tray: just the clock and its friends, no status line beside it
    const tray = await p.evaluate(() => ({
        status: document.querySelectorAll('.tray-status, #tray-status').length,
        overlap: (() => {
            const kids = [...document.querySelectorAll('#taskbar > *')].map(e => e.getBoundingClientRect()).filter(r => r.width);
            for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
                const a = kids[i], b = kids[j];
                if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return true;
            }
            return false;
        })(),
        bar: document.querySelector('#taskbar') && document.querySelector('#taskbar').getBoundingClientRect().height
    }));
    expect(tray.status === 0, 'the tray status is gone');
    expect(!tray.overlap && tray.bar > 0 && tray.bar < 60, 'and the taskbar still lays out in one row', 'height ' + tray.bar);
    await shot(p, 'desktop-1280-home-news.png');

    // the start menu: opened with a click
    await p.click('#start-button');
    await p.waitForFunction(() => { const m = document.getElementById('start-menu'); return m && getComputedStyle(m).display !== 'none' && m.getBoundingClientRect().height > 0; }, null, { timeout: 5000 });
    expect(!(await emojiIn(p, '#start-menu')).length, 'the start menu has no emoji');
    await shot(p, 'desktop-1280-start-menu.png');
    await p.click('#start-button');
    await p.waitForFunction(() => { const m = document.getElementById('start-menu'); return !m || getComputedStyle(m).display === 'none' || m.classList.contains('hidden'); }, null, { timeout: 5000 });

    expect(spriteRequests === 1, 'the sprite is one request, not one per icon', spriteRequests + ' request(s) for the page');
    const wiring = await p.evaluate(() => ({
        boxes: document.querySelectorAll('#px-sprite').length,
        symbols: document.querySelectorAll('#px-sprite symbol').length,
        external: [...document.querySelectorAll('use')].map(u => u.getAttribute('href') || '').filter(h => !h.startsWith('#')).slice(0, 3),
    }));
    expect(wiring.boxes === 1 && wiring.symbols > 100, 'the sprite is inlined into the page exactly once', JSON.stringify(wiring));
    expect(!wiring.external.length, 'and no <use> points at an external file, which would hold up the load event', wiring.external.join(' '));
}

// ===================================================================
section('the playground');
// ===================================================================
{
    const p = desk;
    await p.evaluate(() => showSection('playground'));
    await p.waitForFunction(() => document.querySelectorAll('#playground-grid .pg-icon svg').length > 20, null, { timeout: 15000 });
    await p.waitForFunction(() => { const u = document.querySelector('#playground-grid .pg-icon use'); try { return u.getBBox().width > 0; } catch (e) { return false; } }, null, { timeout: 15000 });
    // every card, not only the first 24
    await p.evaluate(() => { const more = document.getElementById('playground-more'); while (!more.hidden) more.click(); });
    const pg = await iconsIn(p, '#playground-grid');
    expect(pg.n > 100, 'every playground card has a pixel icon', pg.n + ' cards');
    expect(!pg.missing.length && pg.unknown === 0, 'each one named in the data and found in the sprite', pg.missing.join(' ') + ' unknown ' + pg.unknown);
    expect(pg.resolved === pg.shown, 'and the ones on screen resolve', pg.resolved + '/' + pg.shown);
    expect(new Set(pg.names).size > 8, 'with many different pictures', pg.names.join(' '));
    expect(!(await emojiIn(p, '#playground-grid')).length, 'the playground has no emoji left');
    await shot(p, 'desktop-1280-playground.png');
    await p.evaluate(() => showSection('home'));
}

// ===================================================================
section('the trophy room and a toast');
// ===================================================================
{
    const p = desk;
    await p.click('#desk-sidebar nav button:has-text("trophy room")');
    await p.waitForFunction(() => document.querySelectorAll('.tr-room .tr-plaque svg.px-icon').length > 20, null, { timeout: 15000 });
    // the first visit hands out "curator", and its toast shows a pixel trophy
    await p.waitForFunction(() => document.querySelector('.achv-toast .achv-icon svg.px-icon'), null, { timeout: 10000 });
    const toast = await iconsIn(p, '.achv-toast');
    expect(toast.n === 1 && toast.resolved === 1 && !toast.missing.length, 'the achievement toast shows a pixel icon', toast.names.join(''));
    expect(toast.sizes[0] === 32, 'at 32px', toast.sizes.join(','));
    await shot(p, 'desktop-1280-achievement-toast.png');
    const room = await iconsIn(p, '.tr-room');
    expect(room.n > 50 && !room.missing.length, 'the trophy room shows its plaques and shelves as icons', room.n + ' icons');
    expect(room.resolved === room.shown, 'and every visible one resolves', room.resolved + '/' + room.shown);
    expect(!(await emojiIn(p, '.tr-room')).length, 'the trophy room has no emoji left', (await emojiIn(p, '.tr-room')).join(''));
    // a locked plaque: its hint comes behind a lock
    await p.click('.tr-room .tr-plaque:not(.got)');
    await p.waitForFunction(() => /hint:/.test((document.querySelector('.tr-status') || {}).textContent || ''), null, { timeout: 5000 });
    const lock = await p.evaluate(() => { const u = document.querySelector('.tr-status svg use'); return u && u.getAttribute('href').split('#i-')[1]; });
    expect(lock === 'lock', 'a locked plaque says so with a lock icon', lock);
    await shot(p, 'desktop-1280-trophy-room.png');

    // the share card is drawn on a canvas with the same pixels
    const card = await p.evaluate(async () => {
        await loadIconPaths();
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const x = c.getContext('2d');
        const ok = drawIcon(x, 'trophy', 0, 0, 4);
        const d = x.getImageData(0, 0, 64, 64).data;
        // whole-scale pixels: every 4x4 block is one colour
        let blocky = true;
        for (let y = 0; y < 64 && blocky; y += 4) for (let xx = 0; xx < 64 && blocky; xx += 4) {
            const i = (y * 64 + xx) * 4, j = ((y + 3) * 64 + xx + 3) * 4;
            if (d[i] !== d[j] || d[i + 3] !== d[j + 3]) blocky = false;
        }
        let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) lit++;
        return { ok, blocky, lit };
    });
    expect(card.ok && card.lit > 400 && card.blocky, 'drawIcon() paints an icon onto a canvas, 4x and still square pixels', JSON.stringify(card));
}

// ===================================================================
section('documents and the toys');
// ===================================================================
{
    const ctx = await context();
    const p = await open(ctx, '/?app=documents');
    await p.waitForFunction(() => document.querySelectorAll('.docs-icon svg.px-icon').length > 3, null, { timeout: 15000 });
    const docs = await iconsIn(p, '.app-window:has(.docs-icon)');
    expect(docs.n > 3 && !docs.missing.length && docs.resolved === docs.shown, 'documents lists every save with an icon', docs.n + ' icons');
    expect(!(await emojiIn(p, '.app-window:has(.docs-icon)')).length, 'documents has no emoji left');
    await ctx.close();

    const c2 = await context();
    const m = await open(c2, '/?app=moon');
    await m.waitForFunction(() => document.querySelector('.moon-face svg.px-icon'), null, { timeout: 15000 });
    // the window zooms open; measure it once it has stopped
    await m.waitForFunction(() => getComputedStyle(document.querySelector('.moon-face').closest('.app-window')).transform === 'none', null, { timeout: 5000 }).catch(() => { });
    const moon = await iconsIn(m, '.moon-face');
    expect(moon.n === 1 && moon.resolved === 1 && /^moon-\d$/.test(moon.names[0]) && moon.sizes[0] === 48, 'the moon shows its phase as a 48px icon', JSON.stringify(moon));
    expect(await m.evaluate(() => !!document.querySelector('.moon-face svg[role="img"][aria-label]')), 'and the phase picture has a name for screen readers');
    await m.evaluate(() => startMenuAction('worldclock'));
    await m.waitForFunction(() => document.querySelectorAll('.app-window svg.px-icon use[href$="#i-sun"], .app-window svg.px-icon use[href$="#i-moon"]').length > 2, null, { timeout: 15000 });
    expect(true, 'the world clock marks day and night with icons');
    await m.evaluate(() => startMenuAction('minesweeper'));
    await m.waitForFunction(() => document.querySelector('#ms-face svg.px-icon use[href$="#i-smiley"]'), null, { timeout: 15000 });
    await m.click('#ms-face');
    expect(await m.evaluate(() => !!document.querySelector('#ms-face svg.px-icon use[href$="#i-smiley"]')), 'minesweeper\'s face is a pixel smiley, after a click too');
    expect(!(await emojiIn(m, 'body')).length, 'and no emoji anywhere on the toys', (await emojiIn(m, 'body')).join(''));
    await c2.close();
}

// ===================================================================
section('a missing name is the generic icon, never an empty box');
// ===================================================================
{
    const r = await desk.evaluate(() => ({
        nope: icon('no-such-icon'),
        fallback: icon('no-such-icon', { fallback: 'gamepad' }),
        empty: icon(''),
        label: icon('lock', { label: 'a "locked" <door>' }),
        big: icon('ship', { size: 48 })
    }));
    expect(/#i-unknown"/.test(r.nope) && /#i-unknown"/.test(r.empty), 'icon() of an unknown name points at i-unknown');
    expect(/#i-gamepad"/.test(r.fallback), 'or at the fallback asked for');
    expect(/role="img" aria-label="a &quot;locked&quot; &lt;door>"/.test(r.label) && !/aria-hidden/.test(r.label), 'a label makes it an image with an escaped name', r.label);
    expect(/class="px-icon px-48" width="48" height="48"/.test(r.big), 'and size 48 is the px-48 class with matching attributes');
}

// ===================================================================
section('a phone, 390x844');
// ===================================================================
{
    const ctx = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await open(ctx);
    await p.waitForFunction(() => document.querySelectorAll('#news-list .news-item').length > 0, null, { timeout: 15000 });
    const news = await iconsIn(p, '#news-list');
    expect(news.n > 0 && news.resolved === news.shown, 'the news icons resolve on a phone', news.resolved + '/' + news.shown);
    expect(await noOverflow(p) <= 0, 'and nothing runs off the side', await noOverflow(p) + 'px');
    const tray = await p.evaluate(() => {
        const t = document.querySelector('#taskbar'); const r = t && t.getBoundingClientRect();
        return { status: document.querySelectorAll('.tray-status').length, right: r && r.right, w: innerWidth, h: r && r.height };
    });
    expect(tray.status === 0 && tray.right <= tray.w && tray.h < 60, 'the taskbar fits the phone without the status', JSON.stringify(tray));
    await shot(p, 'phone-390-home-news.png');
    await p.evaluate(() => toggleStartMenu(new MouseEvent('click')));
    await p.waitForFunction(() => { const m = document.getElementById('start-menu'); return m && m.getBoundingClientRect().height > 0; }, null, { timeout: 5000 });
    await shot(p, 'phone-390-start-menu.png');
    await p.evaluate(() => toggleStartMenu(new MouseEvent('click')));
    await p.evaluate(() => showSection('playground'));
    await p.waitForFunction(() => { const u = document.querySelector('#playground-grid .pg-icon use'); try { return u.getBBox().width > 0; } catch (e) { return false; } }, null, { timeout: 15000 });
    expect(await noOverflow(p) <= 0, 'the playground fits too', await noOverflow(p) + 'px');
    await shot(p, 'phone-390-playground.png');
    await p.evaluate(() => startMenuAction('trophies'));
    await p.waitForFunction(() => document.querySelectorAll('.tr-room .tr-plaque svg.px-icon').length > 20, null, { timeout: 15000 });
    await p.waitForFunction(() => document.querySelector('.achv-toast .achv-icon svg'), null, { timeout: 10000 }).catch(() => { });
    expect(await noOverflow(p) <= 0, 'and the trophy room', await noOverflow(p) + 'px');
    await shot(p, 'phone-390-trophy-room.png');
    await ctx.close();
}

// ===================================================================
section('the cable out');
// ===================================================================
{
    const ctx = await context({}, { sw: true });
    const p = await open(ctx);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload({ waitUntil: 'load' });
    await ready(p);
    await p.waitForFunction(() => { const u = document.querySelector('#news-list .news-icon use'); try { return u && u.getBBox().width > 0; } catch (e) { return false; } }, null, { timeout: 15000 });
    // the cache write runs beside the response, so wait for it
    const kept = await p.waitForFunction(async () => !!(await caches.match('/src/icons/icons.svg')), null, { timeout: 15000, polling: 250 }).then(() => true, () => false);
    expect(kept, 'the service worker keeps the sprite');
    await ctx.setOffline(true);
    await p.reload({ waitUntil: 'load' }).catch(() => { });
    await ready(p);
    await p.waitForFunction(() => document.querySelectorAll('#news-list .news-item').length > 0, null, { timeout: 15000 });
    await p.waitForFunction(() => { const u = document.querySelector('#news-list .news-icon use'); try { return u && u.getBBox().width > 0; } catch (e) { return false; } }, null, { timeout: 15000 }).catch(() => { });
    const off = await iconsIn(p, '#news-list');
    expect(!(await p.evaluate(() => navigator.onLine)) && off.shown > 0 && off.resolved === off.shown, 'with no network the icons still draw', off.resolved + '/' + off.shown);
    await ctx.close();
}

await desk.context().close();
section('page errors');
expect(errors.length === 0, 'no page errors', errors.slice(0, 5).join('\n        '));

await browser.close();
server.close();
console.log('\n' + (failures ? failures + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(failures ? 1 : 0);

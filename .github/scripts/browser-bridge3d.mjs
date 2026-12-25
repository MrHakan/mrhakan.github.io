// browser-bridge3d.mjs — bridge3d opens from the Games section as a framed
// popup, honors ?app=bridge3d&room=CODE, and join/bridge3d/?lobby= redirects
// there instead of the desktop lobby. f-mega, the other game with a repo of its
// own, opens from the menu, its card and its address, and pauses when minimised.
// Stubs /bridge3d/ and /f-mega/ since site CI has neither.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TYPES = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png',
    '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml'
};
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

const STUB = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>stub</title></head>
<body>
<div id="stub-query"></div>
<script>
document.getElementById('stub-query').textContent = location.search;
window.addEventListener('message', e => { if (e.data && e.data.type === 'game-pause') document.body.dataset.paused = '1'; });
</script>
</body>
</html>`;

const browser = await chromium.launch({
    args: ['--mute-audio', '--disable-audio-output'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
});
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL  ') + m); if (!c) fail++; };

async function newSiteContext(opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...opts });
    await ctx.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(BASE + '/bridge3d/') || u.startsWith(BASE + '/f-mega/')) {
            return route.fulfill({ status: 200, contentType: 'text/html', body: STUB });
        }
        if (u.startsWith(BASE) || u.startsWith('data:')) return route.continue();
        return route.abort();
    });
    await ctx.addInitScript(() => {
        try {
            sessionStorage.setItem('welcomed', '1');
            sessionStorage.setItem('booted', '1');
            localStorage.setItem('sound-enabled', 'false');
        } catch (_) { }
    });
    return ctx;
}

try {
    // 1. Open bridge3d from the Games section in the Start menu
    {
        const ctx = await newSiteContext();
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(BASE + '/', { waitUntil: 'load' });
        await p.waitForFunction(() => typeof startMenuAction === 'function');
        await p.evaluate(() => document.getElementById('boot-screen')?.remove());

        await p.click('#start-button').catch(() => p.evaluate(() => document.querySelector('[onclick*="toggleStartMenu"], #start-btn')?.click()));
        const games = p.locator('.start-sub', { has: p.locator('.has-sub', { hasText: 'games' }) }).first();
        await games.locator('.has-sub').hover();
        await p.waitForTimeout(250);
        const btn = games.locator('.start-flyout .start-item', { hasText: 'bridge3d' }).first();
        ok(await btn.isVisible(), 'bridge3d appears in the Games section');
        await btn.click();

        await p.waitForSelector('.framed-bridge3d-window iframe.framed-game', { timeout: 15000 });
        const attrSrc = await p.getAttribute('.framed-bridge3d-window iframe.framed-game', 'src');
        ok(attrSrc === 'bridge3d/?embed=1', 'Games menu opens a popup with iframe src bridge3d/?embed=1 (got: ' + attrSrc + ')');

        const stubQuery = await p.frameLocator('.framed-bridge3d-window iframe.framed-game').locator('#stub-query').textContent();
        ok(stubQuery === '?embed=1', 'stubbed /bridge3d/ frame received ?embed=1');

        // Also check that bridge3d is skipped in the desktop lobby game picker
        await p.evaluate(() => openNetplay());
        await p.waitForSelector('#np-game', { timeout: 15000 });
        const lobbyOptions = await p.$$eval('#np-game option', els => els.map(o => o.value));
        ok(!lobbyOptions.includes('bridge3d'), 'desktop lobby game picker skips bridge3d (own lobby page)');

        ok(!errors.length, 'no page errors on Games menu flow' + (errors.length ? ': ' + errors.join(' | ') : ''));
        await ctx.close();
    }

    // 2. ?app=bridge3d&room=ABCD opens the popup with room=ABCD&play=join in the iframe src
    {
        const ctx = await newSiteContext();
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(BASE + '/?app=bridge3d&room=ABCD', { waitUntil: 'load' });
        await p.waitForSelector('.framed-bridge3d-window iframe.framed-game', { timeout: 15000 });
        const attrSrc = await p.getAttribute('.framed-bridge3d-window iframe.framed-game', 'src');
        ok(attrSrc === 'bridge3d/?embed=1&room=ABCD&play=join', '?app=bridge3d&room=ABCD opens iframe with room=ABCD&play=join (got: ' + attrSrc + ')');

        const stubQuery = await p.frameLocator('.framed-bridge3d-window iframe.framed-game').locator('#stub-query').textContent();
        ok(stubQuery === '?embed=1&room=ABCD&play=join', 'stubbed /bridge3d/ frame received ?embed=1&room=ABCD&play=join');
        ok(!errors.length, 'no page errors on ?app=bridge3d&room=ABCD' + (errors.length ? ': ' + errors.join(' | ') : ''));
        await ctx.close();
    }

    // 3. join/bridge3d/?lobby=abcd redirects to /?app=bridge3d&room=ABCD
    {
        const ctx = await newSiteContext();
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(BASE + '/join/bridge3d/?lobby=abcd', { waitUntil: 'load' });
        await p.waitForSelector('.framed-bridge3d-window iframe.framed-game', { timeout: 15000 });
        const landed = new URL(p.url());
        ok(landed.pathname === '/' && landed.search === '?app=bridge3d&room=ABCD',
            'join/bridge3d/?lobby=abcd redirects to /?app=bridge3d&room=ABCD (got: ' + landed.pathname + landed.search + ')');
        const attrSrc = await p.getAttribute('.framed-bridge3d-window iframe.framed-game', 'src');
        ok(attrSrc === 'bridge3d/?embed=1&room=ABCD&play=join', 'redirected join page opens iframe with room=ABCD&play=join (got: ' + attrSrc + ')');
        const lobbyOpen = await p.$('#np-game');
        ok(!lobbyOpen, 'join/bridge3d/ does not open the desktop multiplayer lobby');
        ok(!errors.length, 'no page errors on join/bridge3d/?lobby=abcd' + (errors.length ? ': ' + errors.join(' | ') : ''));
        await ctx.close();
    }

    // 4. f-mega: Games menu, playground card and ?app=f-mega open one popup; minimising it pauses the game
    {
        const ctx = await newSiteContext();
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        const frame = '.framed-fmega-window iframe.framed-game';
        await p.goto(BASE + '/', { waitUntil: 'load' });
        await p.waitForFunction(() => typeof startMenuAction === 'function');
        await p.evaluate(() => document.getElementById('boot-screen')?.remove());
        await p.click('#start-button').catch(() => p.evaluate(() => document.querySelector('[onclick*="toggleStartMenu"], #start-btn')?.click()));
        const games = p.locator('.start-sub', { has: p.locator('.has-sub', { hasText: 'games' }) }).first();
        await games.locator('.has-sub').hover();
        await p.waitForTimeout(250);
        await games.locator('.start-flyout .start-item', { hasText: 'f-mega' }).first().click();
        await p.waitForSelector(frame, { timeout: 15000 });
        const src = await p.getAttribute(frame, 'src');
        ok(src === 'f-mega/?embed=1', 'the Games menu opens f-mega in a popup (got: ' + src + ')');
        await p.frameLocator(frame).locator('#stub-query', { hasText: '?embed=1' }).waitFor({ timeout: 15000 });
        await p.evaluate(() => { document.querySelector('.framed-fmega-window').style.display = 'none'; });
        const paused = await p.waitForFunction(s => document.querySelector(s).contentDocument.body.dataset.paused === '1', frame, { timeout: 5000 }).then(() => true, () => false);
        ok(paused, 'minimising the window tells the game to pause');

        await p.evaluate(() => showSection('playground'));
        const card = p.locator('#playground-grid article', { hasText: 'f-mega' }).first();
        await card.scrollIntoViewIfNeeded({ timeout: 15000 });
        const pic = await card.locator('img.pg-pic').evaluate(i => i.decode().then(() => i.naturalWidth, () => 0));
        ok(pic === 400, 'its card is in the playground with a picture (' + pic + 'px)');
        await card.locator('[data-playground-app]').click();
        ok(await p.locator(frame).count() === 1 && await p.locator(frame).isVisible(), 'the card brings the same window back');

        await p.goto(BASE + '/?app=f-mega', { waitUntil: 'load' });
        await p.waitForSelector(frame, { timeout: 15000 });
        ok(true, '?app=f-mega opens it');
        ok(!errors.length, 'no page errors on f-mega' + (errors.length ? ': ' + errors.join(' | ') : ''));
        await ctx.close();
    }

    // 5. f-mega on a phone held sideways: it takes the whole screen by itself, once. No fullscreen api, as on an iphone
    {
        const ctx = await newSiteContext({ viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        await ctx.addInitScript(() => { delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen; });
        const p = await ctx.newPage();
        const win = '.framed-fmega-window';
        await p.goto(BASE + '/?app=f-mega', { waitUntil: 'load' });
        await p.waitForSelector(win + '.fs-active iframe', { timeout: 15000 });
        await p.waitForTimeout(500);
        const box = await p.locator(win + ' iframe').boundingBox();
        ok(box.x === 0 && box.width === 844 && box.y <= 34 && Math.abs(box.y + box.height - 390) < 1, 'on a phone f-mega fills the screen under a slim title bar (' + JSON.stringify(box) + ')');
        await p.locator(win + ' .fs-btn').tap();
        await p.setViewportSize({ width: 800, height: 390 });
        await p.waitForTimeout(400);
        ok(await p.locator(win + '.fs-active').count() === 0 && await p.locator(win).count() === 1, 'leaving fullscreen there sticks, and the game stays open');
        await ctx.close();
    }
} finally {
    await browser.close();
    server.close();
}
process.exit(fail ? 1 : 0);

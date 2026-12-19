// ===================================================================
// lobz-preview.mjs: join/lobz/preview.jpg, out of the game itself
//
// What a chat app shows when somebody pastes a lobz invite: a four-way
// match on the hills a few shots in, the dirt already bitten, a shell going
// off, drawn by the game's own renderer at 1200 x 630, with the name on a
// grey dialog in the corner. Not part of the site (nothing loads it).
//
//   node games/lobz/lobz-preview.mjs    writes join/lobz/preview.jpg
// ===================================================================
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const SEED = +(process.env.SEED || 98);
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
try {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1 });
    await ctx.route('**/*', r => r.request().url().startsWith(BASE) || r.request().url().startsWith('data:') ? r.continue() : r.abort());
    await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); localStorage.removeItem('mrhakan98-lobz-save'); } catch (e) { } });
    const p = await ctx.newPage();
    await p.goto(BASE + '/?app=lobz', { waitUntil: 'load' });
    await p.waitForFunction(() => window.LOBZ_ENGINE && document.querySelector('.lobz-window .lz-title'), null, { timeout: 20000 });
    await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    // a fixed seed so the picture is the same every time it is made
    await p.evaluate(seed => { LOBZ_ENGINE.startLocal({ map: 'hills', bots: 3, level: 'normal', per: 1, seed }); LOBZ_ENGINE.speed(8); }, SEED);
    const W = '.lobz-window[id^="app-win"]';
    // play a few rounds: our shots aimed like the hard bot, by a drag
    let mine = 0;
    while (mine < 2) {
        await p.waitForFunction(() => { const s = LOBZ_ENGINE.state(); return s.st.over || s.myTurn; }, null, { timeout: 30000 });
        if ((await p.evaluate(() => LOBZ_ENGINE.state().st.over))) break;
        const t = await p.evaluate(() => {
            const plan = LOBZ_ENGINE.plan('hard'), s = LOBZ_ENGINE.state(), u = LOBZ_ENGINE.unit(s.st.turnUnit);
            const a = plan.angle * Math.PI / 180, d = 14 + plan.power * 1.2;
            return { from: LOBZ_ENGINE.toPage(u.x, u.y), to: LOBZ_ENGINE.toPage(u.x + Math.cos(a) * d, u.y - 6 - Math.sin(a) * d) };
        });
        await p.mouse.move(t.from.x, t.from.y); await p.mouse.down(); await p.mouse.move(t.to.x, t.to.y, { steps: 4 }); await p.mouse.up();
        mine++;
        if (mine < 2) { await p.click(W + ' [data-act=fire]'); continue; }
        // the last one slowly, to catch the bang
        await p.evaluate(() => LOBZ_ENGINE.speed(0.5));
        await p.click(W + ' [data-act=fire]');
        await p.waitForFunction(() => { const s = LOBZ_ENGINE.state(); return s.boomAt >= 0 && s.step >= s.boomAt + 2; }, null, { timeout: 30000 });
    }
    console.log(JSON.stringify(await p.evaluate(() => { const s = LOBZ_ENGINE.state(); return { over: s.st.over, alive: s.st.units.map(u => u.alive), anim: s.anim, step: s.step, boomAt: s.boomAt }; })));
    const png = await p.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 1200; c.height = 630;
        LOBZ_ENGINE.renderTo(c);
        return c.toDataURL('image/png');
    });
    const cardCtx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await cardCtx.route('**/*', r => r.request().url().startsWith('data:') ? r.continue() : r.abort());
    const card = await cardCtx.newPage();
    await card.setContent(`<!doctype html><html><body style="margin:0;width:1200px;height:630px;position:relative;overflow:hidden;background:#5d9ee8">
        <img src="${png}" style="position:absolute;left:0;top:0;width:1200px;height:630px;image-rendering:pixelated">
        <div style="position:absolute;left:34px;top:30px;width:420px;background:#c0c0c0;border:3px solid;border-color:#fff #000 #000 #fff;box-shadow:6px 6px 0 rgba(0,0,0,.35);box-sizing:border-box;padding-bottom:18px">
            <div style="margin:3px;height:34px;background:linear-gradient(90deg,#000080,#1084d0);color:#fff;font:bold 20px Tahoma,sans-serif;line-height:34px;padding-left:10px">lobz 98</div>
            <div style="margin:10px 0 0 22px;font:italic 900 62px 'Arial Black',Tahoma,sans-serif;color:#000080;text-shadow:2px 2px 0 #fff,4px 4px 0 #808080">lobz <span style="color:#d82020;font:bold 30px Tahoma,sans-serif;vertical-align:super">98</span></div>
            <div style="margin:8px 0 0 24px;font:21px Tahoma,sans-serif;line-height:31px;color:#000">angle, power, wind. the hill<br>does not stay a hill. up to four.</div>
        </div></body></html>`);
    await card.waitForLoadState('load');
    const jpg = await card.screenshot({ type: 'jpeg', quality: 86, clip: { x: 0, y: 0, width: 1200, height: 630 } });
    const out = path.join(ROOT, 'join/lobz/preview.jpg');
    fs.writeFileSync(out, jpg);
    console.log('wrote ' + path.relative(ROOT, out) + ', ' + Math.round(fs.statSync(out).size / 1024) + 'kb');
} finally {
    await browser.close();
    server.close();
}

// ===================================================================
// browser-bombz.mjs - bombz 98 played, not just opened
//
//   solo   the desktop loads none of it until asked; the start menu and the
//          address bar open it; a match against a bot from the menu's own
//          buttons, real keys walking the beetle, a real bomb dropped and run
//          from, and the clock turned up to the end of the match
//   phone  390 by 844 with real touches: the d-pad walks, the red button
//          drops a bomb, and nothing sticks out sideways
//   duo    two tabs straight across: one match on both screens, a guest
//          walking at once on its own screen and the host following, a
//          guest's bomb landing where the guest stands, and the guest
//          walking out (a bot plays on)
//
// It runs on no outside server: its own static server, a peerjs stand-in
// (the same one browser-trailz.mjs uses) and server/nostr-test-relay.mjs.
//
//   node .github/scripts/browser-bombz.mjs
//   BZ_ONLY=solo,phone node .github/scripts/browser-bombz.mjs     one part at a time
// ===================================================================
import { chromium, devices } from 'playwright';
import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.BZ_SHOTS || path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const RELAY_PORT = 8700 + Math.floor(Math.random() * 90);
const RELAY = 'ws://127.0.0.1:' + RELAY_PORT;

let failures = 0, checks = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail !== undefined ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');

// ---------- a server that answers the way github pages does ----------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg',
    '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'text/xml', '.webmanifest': 'application/json', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
    const clean = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(ROOT, clean);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not here'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const relay = spawn(process.execPath, [path.join(ROOT, 'server/nostr-test-relay.mjs')], { env: { ...process.env, PORT: String(RELAY_PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));

// peerjs between tabs of one browser
const FAKE_PEERJS = String.raw`
(function () {
    const wire = new BroadcastChannel('fake-peerjs');
    const emitter = o => {
        const on = {};
        o.on = (k, f) => { (on[k] = on[k] || []).push(f); return o; };
        o.emit = (k, v) => (on[k] || []).slice().forEach(f => f(v));
        return o;
    };
    function Peer(id) {
        const self = emitter(this), conns = new Map();
        self.id = id || 'guest-' + Math.random().toString(36).slice(2, 8);
        function conn(other) {
            const c = emitter({ peer: other });
            c.send = d => wire.postMessage({ k: 'data', from: self.id, to: other, d });
            c.close = () => {
                if (c.closed) return;
                c.closed = true;
                wire.postMessage({ k: 'close', from: self.id, to: other });
                c.emit('close');
            };
            conns.set(other, c);
            return c;
        }
        wire.addEventListener('message', ev => {
            const m = ev.data;
            if (m.to !== self.id) return;
            if (m.k === 'offer') {
                wire.postMessage({ k: 'here', from: self.id, to: m.from });
                const c = conn(m.from);
                self.emit('connection', c);
                setTimeout(() => { wire.postMessage({ k: 'answer', from: self.id, to: m.from }); c.emit('open'); }, 5);
            } else if (m.k === 'here') {
                const c = conns.get(m.from);
                if (c) c.found = true;
            } else if (m.k === 'answer') {
                const c = conns.get(m.from);
                if (c) c.emit('open');
            } else if (m.k === 'data') {
                const c = conns.get(m.from);
                if (c) c.emit('data', m.d);
            } else if (m.k === 'close') {
                const c = conns.get(m.from);
                if (c && !c.closed) { c.closed = true; c.emit('close'); }
            }
        });
        self.connect = target => {
            const c = conn(target);
            wire.postMessage({ k: 'offer', from: self.id, to: target });
            setTimeout(() => { if (!c.found) self.emit('error', { type: 'peer-unavailable' }); }, 250);
            return c;
        };
        self.reconnect = () => { };
        self.destroy = () => { conns.forEach(c => c.close()); };
        setTimeout(() => self.emit('open', self.id), 5);
    }
    window.Peer = Peer;
})();`;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
async function context(opts) {
    const ctx = await browser.newContext(opts);
    await ctx.route('**/*', route => {
        const u = route.request().url();
        if (/peerjs/.test(u)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_PEERJS });
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
        return route.abort();
    });
    await ctx.addInitScript(relays => {
        try {
            sessionStorage.setItem('welcomed', '1');
            sessionStorage.setItem('booted', '1');
            localStorage.setItem('mrhakan98-netplay-relays', relays);
            localStorage.setItem('sound-enabled', 'false');
            // a page left watching the bots play for a minute and a half gets the desktop's
            // screensaver, which then takes the next click; this test is not about that
            localStorage.setItem('screensaver', 'none');
        } catch (e) { }
    }, RELAY);
    return ctx;
}
async function open(ctx, url, label) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push((label || 'page') + ': ' + e.message));
    await p.goto(url || BASE + '/index.html', { waitUntil: 'load' });
    return p;
}
const state = (p, fn, arg) => p.evaluate(`(${fn})(BZ_ENGINE.state(), ${JSON.stringify(arg === undefined ? null : arg)})`);
const playing = p => p.waitForFunction(() => BZ_ENGINE.state() && BZ_ENGINE.state().s.phase === 'play', null, { timeout: 15000 });
// hold a key until the rules say so (or a few seconds go by)
async function walk(p, key, until, arg) {
    await p.keyboard.down(key);
    const ok = await p.waitForFunction(until, arg === undefined ? null : arg, { timeout: 4000, polling: 16 }).then(() => true, () => false);
    await p.keyboard.up(key);
    return ok;
}

const ONLY = process.env.BZ_ONLY || '';
const part = n => !ONLY || ONLY.split(',').includes(n);
try {
    // ===================================================================
    if (part('solo')) {
        section('the desktop, the start menu and the address bar');
        // ===================================================================
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const p = await open(ctx, null, 'desktop');
        expect(await p.evaluate(() => !window.BZ_SIM && !window.startBombz || typeof window.startBombz === 'function' && !window.BZ_SIM), 'none of the rules are in the first load');
        expect(await p.locator('.start-item', { hasText: 'bombz 98' }).count() === 1, 'it has a place in the start menu');
        await p.evaluate(() => startMenuAction('bombz'));
        await p.waitForSelector('.bz-dlg [data-act="solo"]', { timeout: 20000 });
        expect(await p.evaluate(() => !!document.getElementById('bz-css') && !!window.BZ_SIM), 'and opens from it, bringing its own styles');
        await p.waitForTimeout(1200);
        await p.screenshot({ path: SHOTS + '/bz-menu-1280.png' });
        const viaUrl = await open(ctx, BASE + '/?app=bombz', 'address bar');
        expect(await viaUrl.waitForSelector('.bz-dlg [data-act="solo"]', { timeout: 20000 }).then(() => true, () => false), 'it opens from the address bar, ?app=bombz');
        await viaUrl.close();

        // ===================================================================
        section('a match against a bot, with the keys');
        // ===================================================================
        await p.selectOption('.bz-dlg [data-k="bots"]', '1');
        await p.selectOption('.bz-dlg [data-k="level"]', 'easy');
        await p.selectOption('.bz-dlg [data-k="rounds"]', '3');
        await p.click('.bz-dlg [data-act="solo"]');
        await p.waitForFunction(() => BZ_ENGINE.screen() === 'play' && BZ_ENGINE.state());
        const setup = await state(p, g => [g.s.n, g.s.target, g.s.seats[1].bot, g.s.phase].join());
        expect(setup === '2,3,easy,count', 'the menu\'s choices are the match: one easy bot, first to three, a countdown first', setup);
        expect(await p.waitForFunction(() => /^[123]$/.test(document.querySelector('#bz-big').textContent.trim()), null, { timeout: 3000 }).then(() => true, () => false), 'the countdown is on the screen');
        await playing(p);
        // keep the bot out of it, so the test is about the keys
        await p.evaluate(() => { const s = BZ_ENGINE.state().s; s.seats[1].bot = null; s.seats[1].on = true; });
        const c21 = await p.evaluate(() => BZ_SIM.idx(2, 1));
        const x0 = await state(p, g => g.s.players[0].x);
        const right = await walk(p, 'ArrowRight', c => BZ_SIM.cellOf(BZ_ENGINE.state().s.players[0]) === c, c21);
        expect(right, 'the right arrow walks the beetle right, into the next cell', x0 + ' -> ' + await state(p, g => g.s.players[0].x));
        await p.keyboard.press('Space');
        await p.waitForFunction(() => BZ_ENGINE.state().s.bombs.length === 1, null, { timeout: 2000 }).catch(() => { });
        const b = await state(p, g => g.s.bombs.map(b => [b.o, b.c].join()).join(';'));
        expect(b === '0,' + c21, 'space drops a bomb where the beetle stands', b);
        // round the corner out of its reach: left, then down
        const c11 = await p.evaluate(() => BZ_SIM.idx(1, 1)), c12 = await p.evaluate(() => BZ_SIM.idx(1, 2));
        await walk(p, 'ArrowLeft', c => BZ_SIM.cellOf(BZ_ENGINE.state().s.players[0]) === c && BZ_ENGINE.state().s.players[0].x <= 180, c11);
        const down = await walk(p, 'KeyS', c => { const p = BZ_ENGINE.state().s.players[0]; return BZ_SIM.cellOf(p) === c && p.y >= 2 * 120 + 60; }, c12);
        expect(down, 'and s walks down, round the corner away from it');
        await p.waitForFunction(() => BZ_ENGINE.state().s.bombs.length === 0, null, { timeout: 5000 });
        await p.waitForTimeout(150);
        const after = await state(p, g => ({ alive: g.s.players[0].alive, flames: Array.from(g.s.flames).filter(Boolean).length, crate: g.s.grid[BZ_SIM.idx(3, 1)] }));
        expect(after.alive && after.flames > 0, 'the bomb goes off, and the one who ran is still standing', JSON.stringify(after));
        await p.screenshot({ path: SHOTS + '/bz-solo-1280.png' });
        // the rest of the match: a bot at the keys, and the clock turned up
        await p.evaluate(() => { const s = BZ_ENGINE.state().s; s.seats[1].bot = 'easy'; BZ_ENGINE.drive(0, 'hard'); BZ_ENGINE.clock(12); });
        const over = await p.waitForSelector('.bz-dlg [data-act="again"]', { timeout: 90000 }).then(() => true, () => false);
        const end = await state(p, g => ({ over: g.over, wins: g.s.wins, w: g.s.lastWinner }));
        expect(over && end.over && Math.max(...end.wins) === 3, 'the match runs to three round wins and says who won', JSON.stringify(end));
        const st = await p.evaluate(() => BZ_ENGINE.stats());
        expect(st.matches === 1 && st.rounds >= 3 && st.bombs >= 1, 'and the stats count it', JSON.stringify(st));
        const ach = await p.evaluate(() => JSON.parse(localStorage.getItem('achievements') || '{}'));
        expect(end.w === 0 ? !!ach.bombz_win && !ach.bombz_online : !ach.bombz_win, 'short fuse only for a win, and never the online one against bots', Object.keys(ach).filter(k => /bombz/.test(k)).join(',') || 'none');
        await p.screenshot({ path: SHOTS + '/bz-over-1280.png' });
        await p.evaluate(() => BZ_ENGINE.clock(1));
        await p.click('.bz-dlg [data-act="again"]');
        expect(await p.waitForFunction(() => BZ_ENGINE.state() && !BZ_ENGINE.state().over && BZ_ENGINE.state().s.round === 1, null, { timeout: 5000 }).then(() => true, () => false), 'again starts a new match');
        await ctx.close();
    }

    // ===================================================================
    if (part('phone')) {
        section('a phone, with thumbs');
        // ===================================================================
        const ctx = await context({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
        const p = await open(ctx, BASE + '/?app=bombz', 'phone');
        await p.waitForSelector('.bz-dlg [data-act="solo"]', { timeout: 20000 });
        await p.waitForTimeout(800);
        await p.screenshot({ path: SHOTS + '/bz-menu-390.png' });
        await p.tap('.bz-dlg [data-act="solo"]');
        await playing(p);
        await p.evaluate(() => { const s = BZ_ENGINE.state().s; s.seats.forEach((q, i) => { if (i) { q.bot = null; q.on = true; } }); });
        expect(await p.isVisible('#bz-dpad') && await p.isVisible('#bz-fire'), 'the d-pad and the bomb button are on the screen');
        const wide = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        expect(wide[0] <= wide[1], 'nothing sticks out sideways', wide.join(' <= '));
        const fits = await p.evaluate(() => { const r = document.querySelector('#bz-canvas').getBoundingClientRect(), q = document.querySelector('#bz-fire').getBoundingClientRect(); return r.right <= innerWidth + 1 && q.bottom <= innerHeight + 1; });
        expect(fits, 'the arena and the buttons fit on the screen');
        // a thumb held on the right of the d-pad
        const box = await p.locator('#bz-dpad').boundingBox();
        const x0 = await state(p, g => g.s.players[0].x);
        const pad = p.locator('#bz-dpad');
        const at = { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: box.x + box.width - 10, clientY: box.y + box.height / 2, bubbles: true };
        await pad.dispatchEvent('pointerdown', at);
        await p.waitForTimeout(350);
        await pad.dispatchEvent('pointerup', at);
        const x1 = await state(p, g => g.s.players[0].x);
        expect(x1 > x0, 'a thumb on the right of the d-pad walks right', x0 + ' -> ' + x1);
        await p.tap('#bz-fire');
        expect(await p.waitForFunction(() => BZ_ENGINE.state().s.bombs.length === 1, null, { timeout: 2000 }).then(() => true, () => false), 'a tap on the red button drops a bomb');
        await p.waitForTimeout(300);
        await p.screenshot({ path: SHOTS + '/bz-play-390.png' });
        await ctx.close();
    }

    // ===================================================================
    if (part('duo')) {
        section('two tabs, straight across');
        // ===================================================================
        async function hostLobby(p, set) {
            await p.evaluate(() => openNetplay({ gameId: 'bombz' }));
            await p.waitForSelector('#np-host', { timeout: 15000 });
            await p.click('#np-host');
            await p.waitForSelector('.np-code', { timeout: 20000 });
            await p.waitForTimeout(600);
            for (const [k, v] of Object.entries(set || {})) {
                await p.waitForSelector('[data-opt="' + k + '"]', { timeout: 8000 });
                await p.selectOption('[data-opt="' + k + '"]', v);
            }
            return (await p.textContent('.np-code')).trim();
        }
        async function joinLobby(p, code) {
            await p.evaluate(() => openNetplay({ gameId: 'bombz' }));
            await p.waitForSelector('#np-code', { timeout: 15000 });
            await p.fill('#np-code', code);
            await p.click('#np-join');
            await p.waitForSelector('.np-code', { timeout: 40000 });
        }
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const host = await open(ctx, null, 'host');
        const code = await hostLobby(host, { rounds: '3' });
        const guest = await open(ctx, null, 'guest');
        await joinLobby(guest, code);
        await host.waitForFunction(() => document.querySelectorAll('.np-player:not(.np-empty)').length === 2, null, { timeout: 40000 });
        await guest.click('#np-ready');
        await host.waitForTimeout(300);
        await host.click('#np-ready');
        await host.waitForTimeout(400);
        await host.click('#np-start');
        await Promise.all([host, guest].map(p => p.waitForFunction(() => window.BZ_ENGINE && BZ_ENGINE.state() && BZ_ENGINE.state().me >= 0 && BZ_ENGINE.screen() === 'play', null, { timeout: 40000 })));
        expect(await host.evaluate(() => BZ_ENGINE.state().session.transport.kind) === 'peer', 'it went direct');
        const seats = p => state(p, g => g.s.seats.map(x => (x.bot ? 'bot:' : '') + x.name).join(',') + ' me=' + g.me);
        const [hs, gs] = [await seats(host), await seats(guest)];
        expect(hs.split(' me=')[0] === gs.split(' me=')[0] && / me=0$/.test(hs) && / me=1$/.test(gs) && (hs.match(/bot:/g) || []).length === 2,
            'one match on both screens: two people and two bots, a seat each', hs + ' | ' + gs);
        const grid = p => p.evaluate(() => BZ_SIM.gridString(BZ_ENGINE.state().s));
        expect(await grid(host) === await grid(guest), 'the same arena on both');
        await playing(host); await playing(guest);
        await guest.waitForTimeout(500);
        const where = (p, i) => state(p, (g, i) => { const v = g.isHost ? g.s.players[i] : g.view[i]; return [v.x, v.y]; }, i);
        const [hb, gb] = [await where(host, 2), await where(guest, 2)];
        const apart = Math.abs(hb[0] - gb[0]) + Math.abs(hb[1] - gb[1]);
        expect(apart < 120, 'a bot is in about the same place on both screens', apart.toFixed(0) + ' units apart, a cell is 120');
        // the guest walks: at once on its own screen, and the host follows
        const g0 = await state(guest, g => [g.pred.x, g.pred.y]);
        const cell = await guest.evaluate(() => { const g = BZ_ENGINE.state(), p = g.s.players[1]; return BZ_SIM.cellOf(p); });
        // seat 1 starts bottom right: up or left is open
        const goUp = await guest.evaluate(c => BZ_SIM.passable(BZ_ENGINE.state().s, c - BZ_SIM.W), cell);
        await guest.keyboard.down(goUp ? 'ArrowUp' : 'ArrowLeft');
        await guest.waitForTimeout(120);
        const g1 = await state(guest, g => [g.pred.x, g.pred.y]);
        await guest.waitForTimeout(250);
        await guest.keyboard.up(goUp ? 'ArrowUp' : 'ArrowLeft');
        expect(Math.abs(g1[0] - g0[0]) + Math.abs(g1[1] - g0[1]) > 0, 'a guest walks on its own screen the moment the key goes down', g0 + ' -> ' + g1);
        const mine = await state(guest, g => [g.pred.x, g.pred.y]);
        const followed = await host.waitForFunction(m => { const p = BZ_ENGINE.state().s.players[1]; return Math.abs(p.x - m[0]) + Math.abs(p.y - m[1]) < 2; }, mine, { timeout: 3000 }).then(() => true, () => false);
        expect(followed, 'and the host puts it exactly where the guest stopped', JSON.stringify(mine) + ' vs ' + JSON.stringify(await state(host, g => [g.s.players[1].x, g.s.players[1].y])));
        // a guest's bomb, where the guest stands, on both screens
        const gc = await guest.evaluate(() => BZ_SIM.cellOf(BZ_ENGINE.state().pred));
        await guest.keyboard.press('Space');
        const hostBomb = await host.waitForFunction(c => BZ_ENGINE.state().s.bombs.some(b => b.o === 1 && b.c === c), gc, { timeout: 3000 }).then(() => true, () => false);
        expect(hostBomb, 'a guest\'s bomb lands on the host, in the guest\'s cell');
        const guestBomb = await guest.waitForFunction(c => BZ_ENGINE.state().s.bombs.some(b => b.o === 1 && b.c === c), gc, { timeout: 3000 }).then(() => true, () => false);
        expect(guestBomb, 'and comes back to the guest in the next snapshot');
        // keep both alive for the pictures: bots at both keyboards
        await host.evaluate(() => { BZ_ENGINE.drive(0, 'hard'); });
        await host.waitForTimeout(1500);
        await host.screenshot({ path: SHOTS + '/bz-duo-host.png' });
        await guest.screenshot({ path: SHOTS + '/bz-duo-guest.png' });
        // the host wins the match against a person: both achievements
        await host.evaluate(() => { const s = BZ_ENGINE.state().s; s.wins[0] = s.target - 1; s.players[0].alive = true; for (let i = 1; i < s.n; i++) s.players[i].alive = false; });
        const won = await host.waitForFunction(() => BZ_ENGINE.state().over, null, { timeout: 15000 }).then(() => true, () => false);
        const hostAch = await host.evaluate(() => JSON.parse(localStorage.getItem('achievements') || '{}'));
        expect(won && !!hostAch.bombz_win && !!hostAch.bombz_online, 'winning a match with another person in it is both short fuse and there goes the lobby', Object.keys(hostAch).filter(k => /bombz/.test(k)).join(',') || 'none');
        const guestSaw = await guest.waitForFunction(() => BZ_ENGINE.state().over && /wins the match/.test(document.querySelector('.bz-over').textContent), null, { timeout: 8000 }).then(() => true, () => false);
        expect(guestSaw, 'and the guest sees who won');
        await guest.screenshot({ path: SHOTS + '/bz-duo-over.png' });
        // the guest walks out: a bot plays the seat
        await guest.close();
        const botted = await host.waitForFunction(() => { const s = BZ_ENGINE.state().s.seats[1]; return !!s.bot && !s.on; }, null, { timeout: 20000 }).then(() => true, () => false);
        expect(botted, 'the guest walks out, and a bot plays their seat');
        await ctx.close();
    }

    // ===================================================================
    // not part of a normal run: BZ_ONLY=preview writes join/bombz/preview.jpg,
    // the picture a chat app shows for an invite link, from the game itself
    if (ONLY.split(',').includes('preview')) {
        section('the invite preview');
        // ===================================================================
        const ctx = await context({ viewport: { width: 1280, height: 900 } });
        const p = await open(ctx, BASE + '/?app=bombz', 'preview');
        await p.waitForSelector('.bz-dlg [data-act="solo"]', { timeout: 20000 });
        await p.evaluate(() => { BZ_ENGINE.startSolo({ bots: 3, level: 'hard', seed: 98 }); BZ_ENGINE.drive(0, 'hard'); BZ_ENGINE.clock(6); });
        // a moment with a lot going on: bombs down, flame up and everybody still in it
        await p.waitForFunction(() => {
            const s = BZ_ENGINE.state().s;
            return s.phase === 'play' && s.roundT > 500 && s.players.every(q => q.alive) && s.bombs.length >= 2 && Array.from(s.flames).filter(Boolean).length >= 5;
        }, null, { timeout: 60000, polling: 'raf' });
        const art = await p.evaluate(() => document.querySelector('#bz-canvas').toDataURL('image/png'));
        const card = await ctx.newPage();
        await card.setViewportSize({ width: 1200, height: 630 });
        await card.setContent(`<!doctype html><html><body style="margin:0;width:1200px;height:630px;overflow:hidden;background:#24482e;font-family:Tahoma,'MS Sans Serif',sans-serif;position:relative">
            <img src="${art}" style="position:absolute;left:468px;top:3px;width:720px;height:624px;image-rendering:pixelated;box-shadow:6px 6px 0 rgba(0,0,0,.35)">
            <div style="position:absolute;left:40px;top:150px;width:420px;background:#c0c0c0;border:3px solid;border-color:#fff #000 #000 #fff;box-shadow:8px 8px 0 rgba(0,0,0,.4)">
                <div style="margin:3px;padding:6px 10px;color:#fff;font-weight:bold;font-size:20px;background:linear-gradient(90deg,#000080,#1084d0)">bombz 98</div>
                <div style="padding:16px 26px 24px">
                    <div style="font:bold 84px 'Courier New',monospace;color:#c8962e;text-shadow:5px 5px 0 #000;letter-spacing:4px">BOMBZ<span style="font-size:34px;color:#000080;text-shadow:none;vertical-align:top">98</span></div>
                    <div style="font-size:22px;line-height:1.45;color:#000;margin-top:10px">four wind-up beetles, brass bombs.<br>last one on its feet. join my room</div>
                </div>
            </div></body></html>`);
        await card.waitForTimeout(300);
        await card.screenshot({ path: path.join(ROOT, 'join/bombz/preview.jpg'), type: 'jpeg', quality: 86 });
        expect(true, 'join/bombz/preview.jpg written');
        await ctx.close();
    }
} catch (e) {
    failures++;
    console.log('  FAIL  ' + (e && e.stack || e));
}
for (const e of errors) { failures++; console.log('  FAIL  page error: ' + e); }
await browser.close();
relay.kill();
server.close();
console.log(`\n${checks - (failures - errors.length)} of ${checks} bombz browser checks passed` + (errors.length ? `, ${errors.length} page errors` : ''));
process.exit(failures ? 1 : 0);

// browser-arrowz.mjs - arrowz 98 in a real browser: open it from the start menu,
// aim with the keys and shoot with space, then shoot the bot by dragging the
// mouse back and letting go until the match ends (victory or defeat dialog,
// stats, achievements), close mid-match and continue, and play on a phone by
// dragging a finger. Online, two tabs in 'local' mode through the lobby: a whole
// best of three by drags on both pages, the host resolving every arrow and
// both pages agreeing on every shot, the winner getting arrowz_online, then a
// rematch the guest walks out of and a bot finishing it. The flight numbers
// in chrome are checked against node's pinned hash. Own server, no outside
// traffic, zero page or console errors.
//
//   ARROWZ_PREVIEW=1 node .github/scripts/browser-arrowz.mjs   also writes join/arrowz/preview.jpg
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
const SHOTS = process.env.SHOT_DIR || path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const GOLDEN = 2239673567;      // check-arrowz.mjs pins the same flights in node

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };
const W = '.arrowz-window[id^="app-win"]';

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });

async function context(viewport) {
    const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.route('**/vendor/peerjs.min.js', r => r.abort());   // no public broker in a test
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked storage */ }
    });
    return ctx;
}
async function desktopIn(ctx) {
    const p = await ctx.newPage();
    p.errors = [];
    p.on('pageerror', e => p.errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) p.errors.push(m.text()); });
    await p.goto(BASE + '/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof startMenuAction === 'function');
    await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    await p.evaluate(() => {
        window.__ach = [];
        const real = window.unlockAchievement;
        window.unlockAchievement = id => { window.__ach.push(id); if (typeof real === 'function') real(id); };
    });
    return p;
}
const menuShown = p => p.waitForFunction(() => window.ARROWZ_ENGINE && ARROWZ_ENGINE.over() === 'menu', null, { timeout: 15000 }).then(() => true, () => false);
const E = (p, f, a) => p.evaluate(f, a);
const shotsOf = p => E(p, () => ARROWZ_ENGINE.state().shots);
async function closeWin(p) {
    await p.evaluate(sel => closeAppWindow(document.querySelector(sel).id), W);
    await p.waitForFunction(() => !document.querySelector('.arrowz-window[id^="app-win"]'), null, { timeout: 3000 }).catch(() => { });
}

// a real drag with the mouse: press, pull back in a few moves, let go
async function mouseDrag(p, d) {
    await p.mouse.move(d.x0, d.y0);
    await p.mouse.down();
    for (let k = 1; k <= 6; k++) await p.mouse.move(d.x0 + (d.x1 - d.x0) * k / 6, d.y0 + (d.y1 - d.y0) * k / 6);
    await p.mouse.up();
}
// the same with a finger, through the devtools protocol
async function touchDrag(p, cdp, d) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: d.x0, y: d.y0, id: 1 }] });
    for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: d.x0 + (d.x1 - d.x0) * k / 6, y: d.y0 + (d.y1 - d.y0) * k / 6, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
// the shot the solver would take from this page (the head when asked, and it can)
const plan = (p, head) => E(p, h => ARROWZ_ENGINE.solve(h) || ARROWZ_ENGINE.solve(false) || { a: 450, p: 800 }, !!head);
// wait for my turn (or the end), then drag the planned shot; true if a shot went
async function myShot(p, head, drag) {
    await p.waitForFunction(() => ARROWZ_ENGINE.canAim() || ARROWZ_ENGINE.vis().phase === 'over', null, { timeout: 30000 });
    if (await E(p, () => ARROWZ_ENGINE.vis().phase === 'over')) return null;
    const s = await plan(p, head);
    const d = await E(p, s => ARROWZ_ENGINE.dragFor(s.a, s.p), s);
    const before = await shotsOf(p);
    await (drag || mouseDrag)(p, d);
    await p.waitForFunction(n => ARROWZ_ENGINE.state().shots > n, before, { timeout: 8000 });
    const last = await E(p, () => ARROWZ_ENGINE.state().last);
    return { planned: s, last };
}

try {
    // ---------------- desktop, solo ----------------
    {
        const ctx = await context({ width: 1280, height: 800 });
        const p = await desktopIn(ctx);
        await p.evaluate(() => ['stats', 'save', 'prefs'].forEach(k => localStorage.removeItem('mrhakan98-arrowz-' + k)));
        await p.evaluate(() => startMenuAction('arrowz'));
        ok(await menuShown(p), 'the start menu opens arrowz 98 on its menu');
        ok(/drop the other one first/.test(await p.textContent(W + ' .bw-over')), 'the menu says the goal in one line');
        // flights in chrome match node's pinned numbers
        const hash = await p.evaluate(() => {
            const S = ARROWZ_SIM;
            const fnv = (h, n) => { h ^= n & 0xffff; h = Math.imul(h, 16777619) >>> 0; h ^= (n >>> 16) & 0xffff; return Math.imul(h, 16777619) >>> 0; };
            let h = 2166136261;
            for (let i = 0; i < 60; i++) {
                const seed = i * 7919 + 1, M = S.newMatch({ seed });
                for (let k = 0; k < 6; k++) {
                    const a = -200 + ((seed * 7 + k * 211) % 1100), pw = 100 + ((seed * 13 + k * 97) % 900), w = (seed + k) % 17 - 8;
                    const r = S.flight(M, k & 1, a, pw, w).run();
                    for (const n of [r.x, r.y, r.vx, r.vy, r.steps, ['head', 'body', 'legs', 'ground', 'off'].indexOf(r.kind)]) h = fnv(h, n | 0);
                }
                const t = S.terrainOf(M.ts);
                for (let j = 0; j < S.NCOL; j += 17) h = fnv(h, t.h[j]);
                h = fnv(h, t.feet[0][0]); h = fnv(h, t.feet[1][0]);
            }
            return h >>> 0;
        });
        ok(hash === GOLDEN, 'chrome flies the arrows to exactly the numbers node pinned (' + hash + ')');
        await p.click(W + ' [data-act=level][data-v=easy]');
        await p.click(W + ' [data-act=best][data-v="1"]');
        await p.click(W + ' [data-act=new]');
        ok(await p.evaluate(() => ARROWZ_ENGINE.state() && ARROWZ_ENGINE.state().best === 1 && ARROWZ_ENGINE.bots()[1] === 'easy'), 'a one-round match against the easy bot starts');
        await p.evaluate(() => ARROWZ_ENGINE.fast(6));

        // the keys: angle and power, then space
        await p.waitForFunction(() => ARROWZ_ENGINE.canAim(), null, { timeout: 30000 });
        const a0 = await E(p, () => ARROWZ_ENGINE.aim());
        await p.focus(W + ' .bw-app');
        for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowUp');
        await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
        const a1 = await E(p, () => ARROWZ_ENGINE.aim());
        ok(a1.a === a0.a + 30 && a1.p === a0.p + 20, 'up raises the angle 1 degree a press, right the power 1% (' + JSON.stringify([a0, a1]) + ')');
        const n0 = await shotsOf(p);
        await p.keyboard.press('Space');
        await p.waitForFunction(n => ARROWZ_ENGINE.state().shots > n, n0, { timeout: 5000 }).catch(() => { });
        const k = await E(p, () => ARROWZ_ENGINE.state().last);
        ok(k && k.seat === 0 && k.a === a1.a && k.p === a1.p, 'space shoots exactly that arrow (' + (k && k.kind) + ')');
        ok(await p.waitForFunction(() => ARROWZ_ENGINE.busy(), null, { timeout: 2000 }).then(() => true, () => false) || await p.evaluate(() => ARROWZ_ENGINE.vis().shots > 0), 'and the arrow flies on screen before it lands');

        // drag shots until the match is over. The bot may shoot first, and with two of its arrows
        // in the head (60 each) it wins a one-round match before my first drag (about 1 match in
        // 900, measured on the sim). That match has no drag to check, so a fresh one is started
        // from clean stats, and the checks below are about the match the drags were made in
        let mine = 0, close = true, heads = 0;
        const lost = [];
        for (let m = 0; m < 3 && !mine; m++) {
            if (m) {
                lost.push(await p.evaluate(() => ({ wins: ARROWZ_ENGINE.vis().wins, tally: ARROWZ_ENGINE.vis().tally })));
                await p.waitForFunction(() => ARROWZ_ENGINE.over() === 'result', null, { timeout: 20000 });
                await p.evaluate(() => { localStorage.removeItem('mrhakan98-arrowz-stats'); window.__ach = []; });
                await p.click(W + ' .bw-panel [data-act=again]');
                await p.evaluate(() => ARROWZ_ENGINE.fast(6));
            }
            for (let i = 0; i < 40; i++) {
                const r = await myShot(p, i % 2 === 1);
                if (!r) break;
                mine++;
                if (r.last.seat !== 0 || Math.abs(r.last.a - r.planned.a) > 6 || Math.abs(r.last.p - r.planned.p) > 12) close = false;
                if (r.last.kind === 'head') heads++;
                if (i === 0) {
                    await p.waitForTimeout(150);
                    await p.screenshot({ path: path.join(SHOTS, 'arrowz-flight.png') });
                }
            }
        }
        ok(mine >= 1, 'dragging back and letting go shoots (' + mine + ' drag shots' + (lost.length ? ', after ' + lost.length + ' match(es) the bot won first: ' + JSON.stringify(lost) : '') + ')');
        ok(close, 'every drag shot left at the angle and power it was drawn to (within 0.6 degrees and 1.2%)');
        await p.waitForFunction(() => ARROWZ_ENGINE.over() === 'result', null, { timeout: 20000 }).catch(() => { });
        const end = await p.evaluate(sel => ({ v: ARROWZ_ENGINE.vis(), bar: document.querySelector(sel + ' .bw-panel-bar')?.textContent, ach: window.__ach, st: JSON.parse(localStorage.getItem('mrhakan98-arrowz-stats') || 'null'), save: localStorage.getItem('mrhakan98-arrowz-save') }), W);
        const won = end.v.winner === 0;
        ok(end.v.phase === 'over' && end.bar === (won ? 'victory' : 'defeat'), 'the match ends on the ' + end.bar + ' dialog (' + end.v.wins.join('-') + ')');
        ok(end.st && end.st.matches === 1 && end.st.wins === (won ? 1 : 0) && end.st.shots === end.v.tally[0].shots, 'the stats count the match and every arrow');
        ok(end.save === null, 'and the finished match is not saved');
        ok(end.ach.includes('arrowz_win') === won && !end.ach.includes('arrowz_online'), 'arrowz_win only for a win, and no online achievement solo (' + end.ach.join() + ')');
        ok(end.ach.includes('arrowz_headshot') === (end.v.tally[0].head > 0), 'arrowz_headshot exactly when one of my arrows found a head (' + end.v.tally[0].head + ')');
        await p.screenshot({ path: path.join(SHOTS, 'arrowz-end-1280.png') });

        // close with my arrow still in the air, open again, continue. The match is
        // read in the same breath as the close and the continue: the bot shoots on
        // a timer, and an arrow in between is not a match that came back wrong.
        await p.click(W + ' .bw-panel [data-act=again]');
        await p.evaluate(() => ARROWZ_ENGINE.fast(6));
        await myShot(p, false);
        const mid = await p.evaluate(sel => { const s = JSON.stringify(ARROWZ_ENGINE.state()); closeAppWindow(document.querySelector(sel).id); return s; }, W);
        await p.waitForFunction(() => !document.querySelector('.arrowz-window[id^="app-win"]'), null, { timeout: 3000 });
        await p.evaluate(() => startMenuAction('arrowz'));
        ok(await menuShown(p), 'closing mid-match and opening again shows the menu');
        ok(await p.locator(W + ' [data-act=continue]').count() === 1, 'which offers to continue');
        const back = await p.locator(W + ' [data-act=continue]').evaluate(b => { b.click(); return JSON.stringify(ARROWZ_ENGINE.state()); });
        ok(back === mid, 'continue brings back the same match, hills and arrows', back === mid ? '' : { before: mid.slice(0, 300), after: back.slice(0, 300) });
        await p.screenshot({ path: path.join(SHOTS, 'arrowz-1280.png') });
        const fits = await p.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { r: r.right, b: r.bottom, sw: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight }; }, W);
        ok(fits.r <= fits.iw && fits.b <= fits.ih && fits.sw <= fits.iw, 'the window fits a 1280x800 screen', fits);
        ok(!p.errors.length, 'no page or console errors on the desktop', p.errors);
        await ctx.close();
    }

    // ---------------- phone, a finger ----------------
    {
        const ctx = await context({ width: 390, height: 844 });
        const p = await desktopIn(ctx);
        await p.evaluate(() => { localStorage.removeItem('mrhakan98-arrowz-save'); startMenuAction('arrowz'); });
        ok(await menuShown(p), 'a phone opens it too');
        const menuFit = await p.evaluate(sel => { const r = document.querySelector(sel + ' .bw-panel').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }, W);
        ok(menuFit, 'with the menu inside the screen');
        await p.screenshot({ path: path.join(SHOTS, 'arrowz-menu-390.png') });
        await p.tap(W + ' [data-act=new]');
        await p.evaluate(() => ARROWZ_ENGINE.fast(6));
        const cdp = await ctx.newCDPSession(p);
        const r = await myShot(p, false, (pg, d) => touchDrag(pg, cdp, d));
        ok(r && r.last.seat === 0 && Math.abs(r.last.a - r.planned.a) <= 6, 'dragging a finger back and letting go shoots (' + (r && r.last.kind) + ')');
        await p.waitForFunction(() => ARROWZ_ENGINE.canAim(), null, { timeout: 30000 }).catch(() => { });
        await p.screenshot({ path: path.join(SHOTS, 'arrowz-390.png') });
        const lay = await p.evaluate(sel => {
            const win = document.querySelector(sel).getBoundingClientRect(), cv = document.querySelector(sel + ' canvas').getBoundingClientRect();
            const bar = document.querySelector(sel + ' .bw-bar').getBoundingClientRect();
            const tb = document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight;
            return { winR: win.right, cvW: cv.width, cvH: cv.height, barB: bar.bottom, tb, sw: document.documentElement.scrollWidth, iw: innerWidth };
        }, W);
        ok(lay.winR <= lay.iw && lay.sw <= lay.iw, 'nothing sticks out sideways at 390 px', lay);
        ok(lay.cvH >= 300 && lay.cvH > lay.cvW, 'the field stands tall on a portrait phone (' + Math.round(lay.cvW) + 'x' + Math.round(lay.cvH) + ')');
        ok(lay.barB <= lay.tb + 1, 'and the buttons stay above the taskbar', lay);
        ok(!p.errors.length, 'no page or console errors on the phone', p.errors);
        await ctx.close();
    }

    // ---------------- online, two tabs ----------------
    {
        const ctx = await context({ width: 1280, height: 800 });
        const host = await desktopIn(ctx), guest = await desktopIn(ctx);
        await host.evaluate(() => startMenuAction('arrowz'));
        ok(await menuShown(host), 'online: the host opens arrowz');
        await host.click(W + ' [data-act=online]');
        await host.waitForSelector('#np-host', { timeout: 15000 });
        ok(await host.evaluate(() => Netplay.CATALOG.some(g => g.id === 'arrowz' && g.max === 2) && !!Netplay.games.arrowz), 'play online opens the lobby, with arrowz in the catalogue and registered');
        await host.selectOption('#np-mode', 'local');
        await host.click('#np-host');
        await host.waitForSelector('.np-code', { timeout: 20000 });
        const code = (await host.textContent('.np-code')).trim();
        await guest.evaluate(() => openNetplay({ gameId: 'arrowz' }));
        await guest.waitForSelector('#np-code', { timeout: 15000 });
        await guest.selectOption('#np-mode', 'local');
        await guest.fill('#np-code', code);
        await guest.click('#np-join');
        await guest.waitForSelector('.np-code', { timeout: 30000 });
        await host.waitForFunction(() => document.querySelectorAll('.np-player:not(.np-empty)').length === 2, null, { timeout: 20000 });
        await guest.click('#np-ready');
        await host.click('#np-ready');
        await host.waitForFunction(() => !document.querySelector('#np-start')?.disabled, null, { timeout: 5000 }).catch(() => { });
        await host.click('#np-start');
        await Promise.all([host, guest].map(x => x.waitForFunction(() => window.ARROWZ_ENGINE && ARROWZ_ENGINE.online() && ARROWZ_ENGINE.state(), null, { timeout: 30000 })));
        const [oh, og] = [await E(host, () => ARROWZ_ENGINE.online()), await E(guest, () => ARROWZ_ENGINE.online())];
        ok(oh.host && !og.host && oh.me !== og.me && oh.humanFoe && og.humanFoe && !oh.bots[0] && !oh.bots[1], 'the lobby seats a host and a guest on opposite hills, no bots');
        await Promise.all([host, guest].map(x => x.evaluate(() => ARROWZ_ENGINE.fast(5))));
        await guest.waitForFunction(() => ARROWZ_ENGINE.state().v >= 0 && ARROWZ_ENGINE.vis(), null, { timeout: 5000 });
        ok(await host.evaluate(() => JSON.stringify(ARROWZ_ENGINE.state())) === await guest.evaluate(() => JSON.stringify(ARROWZ_ENGINE.state())), 'both pages start from the same seeded hills and wind');

        // a click out of turn shoots nothing
        const waiter = (await E(host, () => ARROWZ_ENGINE.state().turn)) === oh.me ? guest : host;
        const d0 = await E(waiter, () => ARROWZ_ENGINE.dragFor(450, 700));
        await mouseDrag(waiter, d0);
        await waiter.waitForTimeout(300);
        ok(await shotsOf(host) === 0 && await shotsOf(guest) === 0, 'dragging on the other side\'s turn shoots nothing');

        // play the match out: whoever can aim drags the solved shot
        let guestShots = 0, agree = true;
        for (let i = 0; i < 60; i++) {
            const turn = await Promise.race([
                host.waitForFunction(() => ARROWZ_ENGINE.canAim() || ARROWZ_ENGINE.vis().phase === 'over', null, { timeout: 30000 }).then(() => host),
                guest.waitForFunction(() => ARROWZ_ENGINE.canAim() || ARROWZ_ENGINE.vis().phase === 'over', null, { timeout: 30000 }).then(() => guest)
            ]);
            if (await E(turn, () => ARROWZ_ENGINE.vis().phase === 'over')) break;
            const r = await myShot(turn, i % 3 !== 2);
            if (!r) break;
            if (turn === guest) {
                guestShots++;
                // the guest's arrow comes back from the host, resolved there
                await host.waitForFunction(n => ARROWZ_ENGINE.state().shots >= n, await shotsOf(guest), { timeout: 5000 });
                const hl = await E(host, () => ARROWZ_ENGINE.state().last);
                if (JSON.stringify(hl) !== JSON.stringify(r.last) && hl.n === r.last.n) agree = false;
            }
        }
        await Promise.all([host, guest].map(x => x.waitForFunction(() => ARROWZ_ENGINE.over() === 'result', null, { timeout: 30000 }).catch(() => { })));
        const [sh, sg] = [await E(host, () => ARROWZ_ENGINE.state()), await E(guest, () => ARROWZ_ENGINE.state())];
        ok(sh.phase === 'over' && sg.phase === 'over' && sh.winner >= 0, 'a best of three is played to the end by drags on both pages (' + sh.wins.join('-') + ', ' + sh.shots + ' arrows)');
        ok(guestShots > 0 && agree, 'the guest\'s arrows are resolved by the host and come back identical (' + guestShots + ' guest arrows)');
        ok(JSON.stringify(sh) === JSON.stringify(sg), 'both pages end on exactly the same match');
        const winner = sh.winner === oh.me ? host : guest, loser = winner === host ? guest : host;
        const [aw, al] = [await E(winner, () => window.__ach), await E(loser, () => window.__ach)];
        ok(aw.includes('arrowz_online') && aw.includes('arrowz_win') && !al.includes('arrowz_online') && !al.includes('arrowz_win'), 'the winner gets arrowz_win and arrowz_online, the loser neither');
        ok(/victory/.test(await winner.textContent(W + ' .bw-panel-bar')) && /defeat/.test(await loser.textContent(W + ' .bw-panel-bar')), 'victory on one page, defeat on the other');
        await host.screenshot({ path: path.join(SHOTS, 'arrowz-online.png') });

        // a rematch, then the guest walks out: a bot takes the bow
        ok(await host.locator(W + ' .bw-panel [data-act=rematch]').count() === 1 && await guest.locator(W + ' .bw-panel [data-act=rematch]').count() === 0, 'only the host is offered the rematch');
        await host.click(W + ' .bw-panel [data-act=rematch]');
        await guest.waitForFunction(() => ARROWZ_ENGINE.online().mid === 1 && ARROWZ_ENGINE.over() === '', null, { timeout: 8000 });
        ok(true, 'the rematch reaches the guest');
        await Promise.all([host, guest].map(x => x.evaluate(() => ARROWZ_ENGINE.fast(5))));
        const errs = guest.errors.slice();
        await guest.close();
        await host.waitForFunction(() => ARROWZ_ENGINE.online().bots.some(Boolean), null, { timeout: 25000 }).catch(() => { });
        const after = await E(host, () => ARROWZ_ENGINE.online());
        ok(after.bots[1 - after.me] === 'normal' && /\(bot\)/.test(after.names[1 - after.me]) && !after.humanFoe, 'when the guest leaves, a bot takes their bow', after);
        // the bot shoots on its turn: play my shots until it has
        const botSeat = 1 - after.me;
        let botShot = false;
        for (let i = 0; i < 6 && !botShot; i++) {
            const s = await E(host, () => ARROWZ_ENGINE.state());
            if (s.phase === 'over') break;
            if (s.turn === botSeat) { botShot = await host.waitForFunction(n => ARROWZ_ENGINE.state().shots > n, s.shots, { timeout: 10000 }).then(() => true, () => false); break; }
            await myShot(host, false);
        }
        ok(botShot || (await E(host, () => ARROWZ_ENGINE.state().phase)) === 'over', 'and shoots on its turn');
        ok(!host.errors.length && !errs.length, 'no page or console errors online', host.errors.concat(errs));
        await ctx.close();
    }

    // ---------------- the invite picture ----------------
    if (process.env.ARROWZ_PREVIEW) {
        const ctx = await browser.newContext({ viewport: { width: 1300, height: 860 }, deviceScaleFactor: 1 });
        await ctx.route('**/*', r => r.request().url().startsWith(BASE) || r.request().url().startsWith('data:') ? r.continue() : r.abort());
        await ctx.route('**/vendor/peerjs.min.js', r => r.abort());   // no public broker in a test
        await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); localStorage.removeItem('mrhakan98-arrowz-save'); localStorage.setItem('mrhakan98-arrowz-prefs', '{"level":"hard","best":3}'); } catch (e) { } });
        const p = await ctx.newPage();
        await p.goto(BASE + '/', { waitUntil: 'load' });
        await p.waitForFunction(() => typeof startMenuAction === 'function');
        await p.evaluate(() => { document.getElementById('boot-screen')?.remove(); startMenuAction('arrowz'); });
        await menuShown(p);
        await p.click(W + ' [data-act=new]');
        await p.evaluate(() => ARROWZ_ENGINE.fast(8));
        // a couple of arrows each, then catch my next one in the air
        for (let i = 0; i < 2; i++) await myShot(p, false);
        await p.waitForFunction(() => ARROWZ_ENGINE.canAim(), null, { timeout: 30000 });
        await p.evaluate(() => ARROWZ_ENGINE.fast(1));
        // the moment my arrow lands in the other archer, the camera on them
        let landedOn = null;
        for (let i = 0; i < 8 && !landedOn; i++) {
            await p.waitForFunction(() => ARROWZ_ENGINE.canAim() || ARROWZ_ENGINE.vis().phase !== 'aim', null, { timeout: 30000 });
            if (await E(p, () => ARROWZ_ENGINE.vis().phase !== 'aim')) break;
            const s = await plan(p, i % 2 === 0);
            const d = await E(p, s => ARROWZ_ENGINE.dragFor(s.a, s.p), s);
            await mouseDrag(p, d);
            await p.mouse.move(0, 0);
            await p.waitForFunction(() => { const f = ARROWZ_ENGINE.flying(); return f && f.kind; }, null, { timeout: 15000 });
            const f = await E(p, () => ARROWZ_ENGINE.flying());
            if (f && ['head', 'body', 'legs'].includes(f.kind)) landedOn = f.kind;
            else await p.evaluate(() => ARROWZ_ENGINE.fast(8));
            if (landedOn) await p.waitForTimeout(420);
            else { await p.waitForFunction(() => !ARROWZ_ENGINE.busy(), null, { timeout: 15000 }); await p.evaluate(() => ARROWZ_ENGINE.fast(1)); }
        }
        const box = await p.locator(W).boundingBox();
        const clip = { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, 1300 - Math.max(0, box.x)), height: Math.min(box.height, 860 - Math.max(0, box.y)) };
        await p.evaluate(() => document.querySelectorAll('.achievement-toast, [class*=toast]').forEach(e => e.remove()));
        const shot = await p.screenshot({ type: 'png', clip });
        if (process.env.ARROWZ_PREVIEW_RAW) fs.writeFileSync(path.join(SHOTS, 'arrowz-preview-raw.png'), shot);
        const card = await ctx.newPage();
        await card.setViewportSize({ width: 1200, height: 630 });
        const h = 560, w = Math.round(h * clip.width / clip.height);
        await card.setContent(`<!doctype html><html><body style="margin:0;width:1200px;height:630px;background:#22506a;position:relative;overflow:hidden;font-family:Tahoma,sans-serif">
            <img src="data:image/png;base64,${shot.toString('base64')}" style="position:absolute;right:30px;top:35px;height:${h}px;width:${w}px;box-shadow:6px 6px 0 rgba(0,0,0,.35)">
            <div style="position:absolute;left:34px;top:160px;width:${Math.min(380, 1200 - w - 90)}px;height:290px;background:#c0c0c0;border:3px solid;border-color:#fff #000 #000 #fff;box-shadow:6px 6px 0 rgba(0,0,0,.35);box-sizing:border-box">
                <div style="margin:3px;height:34px;background:linear-gradient(90deg,#000080,#1084d0);color:#fff;font:bold 20px Tahoma,sans-serif;line-height:34px;padding-left:10px">arrowz 98</div>
                <div style="margin:18px 0 0 20px;font:italic 900 50px 'Arial Black',Tahoma,sans-serif;color:#000080;text-shadow:2px 2px 0 #fff,4px 4px 0 #808080">arrowz <span style="color:#d82020;font:bold 26px Tahoma,sans-serif;vertical-align:super">98</span></div>
                <div style="margin:20px 0 0 22px;font:20px Tahoma,sans-serif;line-height:30px;color:#000">two islands, one arrow a turn.<br>pull back, watch the leaves,<br>aim for the hood.</div>
            </div></body></html>`);
        await card.waitForLoadState('load');
        // the first paint after a big data: image can show it half composited: decode, then two frames
        await card.evaluate(() => Promise.all([...document.images].map(i => i.decode())).then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250))))));
        const jpg = await card.screenshot({ type: 'jpeg', quality: 86 });
        fs.writeFileSync(path.join(ROOT, 'join/arrowz/preview.jpg'), jpg);
        console.log('  wrote join/arrowz/preview.jpg, ' + Math.round(jpg.length / 1024) + 'kb');
        await ctx.close();
    }
} catch (e) {
    ok(false, 'the run threw: ' + (e && e.stack || e));
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' arrowz browser checks FAILED' : checks + ' arrowz browser checks passed');
process.exit(fail ? 1 : 0);

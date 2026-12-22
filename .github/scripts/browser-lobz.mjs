// browser-lobz.mjs: lobz 98 in a real browser. Own server, no outside traffic.
//
//   desktop  the start menu opens it on its menu; a canyon match against an
//            easy bot, aimed every turn by a real mouse drag from the unit and
//            trimmed with the arrow keys to what the hard bot would fire, a
//            weapon picked by a click, a walk with d, fired with space or the
//            fire button; the dirt really changes; closing mid-match and
//            continuing brings the same match back; played to the end with
//            the stats, the save and lobz_win checked
//   phone    390 x 844: the window fits, nothing sticks out sideways, the
//            buttons are big enough and above the taskbar, aim by a finger
//            drag (real touch events) and fire by a tap
//   online   two tabs in 'local' mode through the lobby: both humans aim and
//            fire by drags and clicks, every shot leaves both pages with the
//            same match and the same dirt, the winner gets lobz_online; a
//            rematch, then the guest walks out and a bot takes its seat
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

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };
const W = '.lobz-window[id^="app-win"]';
const SAVE = 'mrhakan98-lobz-save', STATS = 'mrhakan98-lobz-stats', PREFS = 'mrhakan98-lobz-prefs';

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
    // spy on achievements and on what this tab writes to its stats
    await p.evaluate(() => {
        window.__ach = [];
        const real = window.unlockAchievement;
        window.unlockAchievement = id => { window.__ach.push(id); if (typeof real === 'function') real(id); };
        window.__stats = [];
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (k === 'mrhakan98-lobz-stats') window.__stats.push(JSON.parse(v)); return set.call(this, k, v); };
    });
    return p;
}
const menuShown = p => p.waitForSelector(W + ' .lz-over:not([hidden]) .lz-title', { timeout: 15000 }).then(() => true, () => false);
const S = p => p.evaluate(() => LOBZ_ENGINE.state());
const acts = p => p.$$eval(W + ' .lz-actions button', bs => bs.map(b => b.dataset.act));
async function closeWin(p) {
    await p.evaluate(sel => closeAppWindow(document.querySelector(sel).id), W);
    await p.waitForFunction(() => !document.querySelector('.lobz-window'), null, { timeout: 3000 }).catch(() => { });
}
// wait until it is this page's turn (true) or the match is over (false)
async function myTurnOrOver(p, ms) {
    await p.waitForFunction(() => { const s = LOBZ_ENGINE.state(); return s && s.st && (s.st.over || s.myTurn); }, null, { timeout: ms || 30000 });
    return !(await S(p)).st.over;
}
// the hard bot's answer for our unit, the page point to drag to for it
async function target(p) {
    return p.evaluate(() => {
        const plan = LOBZ_ENGINE.plan('hard'), s = LOBZ_ENGINE.state(), u = LOBZ_ENGINE.unit(s.st.turnUnit);
        const a = plan.angle * Math.PI / 180, d = 14 + plan.power * 1.2;
        return { plan, from: LOBZ_ENGINE.toPage(u.x, u.y - 6), to: LOBZ_ENGINE.toPage(u.x + Math.cos(a) * d, u.y - 6 - Math.sin(a) * d) };
    });
}
// trim the aim to exactly the plan with the arrow keys
async function trim(p, plan) {
    await p.focus(W + ' .lz-app');
    for (let i = 0; i < 40; i++) {
        const a = (await S(p)).aim;
        if (a.angle === plan.angle && a.power === plan.power) return true;
        if (a.angle < plan.angle) await p.keyboard.press('ArrowLeft');
        else if (a.angle > plan.angle) await p.keyboard.press('ArrowRight');
        else if (a.power < plan.power) await p.keyboard.press('ArrowUp');
        else await p.keyboard.press('ArrowDown');
    }
    return false;
}
async function mouseAim(p) {
    const t = await target(p);
    await p.mouse.move(t.from.x + 30, t.from.y - 30);
    await p.mouse.down();
    await p.mouse.move((t.from.x + t.to.x) / 2, (t.from.y + t.to.y) / 2, { steps: 3 });
    await p.mouse.move(t.to.x, t.to.y, { steps: 3 });
    await p.mouse.up();
    const a = (await S(p)).aim;
    const close = Math.abs(a.angle - t.plan.angle) <= 3 && Math.abs(a.power - t.plan.power) <= 3;
    return { close, trimmed: await trim(p, t.plan), plan: t.plan, dragged: a };
}
// one finger, real touch events through the devtools protocol
async function touchAim(p) {
    const t = await target(p);
    const cdp = await p.context().newCDPSession(p);
    const pt = q => [{ x: q.x, y: q.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt({ x: t.from.x + 20, y: t.from.y - 20 }) });
    for (let k = 1; k <= 4; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: t.from.x + (t.to.x - t.from.x) * k / 4, y: t.from.y + (t.to.y - t.from.y) * k / 4 }) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    const a = (await S(p)).aim;
    return { close: Math.abs(a.angle - t.plan.angle) <= 4 && Math.abs(a.power - t.plan.power) <= 4, plan: t.plan, dragged: a };
}
const shotNo = p => p.evaluate(() => LOBZ_ENGINE.state().st.shotNo);

try {
    // ---------------- desktop ----------------
    {
        const ctx = await context({ width: 1280, height: 800 });
        const p = await desktopIn(ctx);
        await p.evaluate(k => { [k.SAVE, k.STATS, k.PREFS].forEach(x => localStorage.removeItem(x)); }, { SAVE, STATS, PREFS });
        await p.evaluate(() => startMenuAction('lobz'));
        ok(await menuShown(p), 'start > lobz 98 opens a desktop window on its menu');
        ok(/last one standing/.test(await p.textContent(W + ' .lz-over')), 'the menu says the goal in one line');
        await p.screenshot({ path: path.join(SHOTS, 'lobz-menu.png') });
        await p.click(W + ' [data-act=map][data-v=canyon]');
        await p.click(W + ' [data-act=level][data-v=easy]');
        await p.click(W + ' [data-act=start]');
        let st = await S(p);
        ok(st && st.st && st.st.map === 'canyon' && st.st.seats.length === 2 && st.st.seats[1].bot && st.st.seats[1].level === 'easy', 'start: a canyon match against one easy bot');
        await p.evaluate(() => LOBZ_ENGINE.speed(6));

        ok(await myTurnOrOver(p), 'our turn comes round');
        const hash0 = await p.evaluate(() => LOBZ_ENGINE.maskHash());
        const n0 = await shotNo(p);
        // a weapon by a click, then back to the shell by its number key
        await p.click(W + ' .lz-weapons [data-w=cluster]');
        ok((await S(p)).aim.weapon === 'cluster' && await p.getAttribute(W + ' .lz-weapons [data-w=cluster]', 'aria-pressed') === 'true', 'clicking cluster picks it');
        await p.focus(W + ' .lz-app');
        await p.keyboard.press('1');
        ok((await S(p)).aim.weapon === 'shell', 'and 1 goes back to the shell');
        // the walk goes only as far as the feet get. When the bot shoots first, its crater can leave
        // a wall right of my unit (about 1 match in 50): then the same check runs mirrored, to the left
        const room = await p.evaluate(() => {
            const st = LOBZ_ENGINE.state().st, m = LOBZ_SIM.buildMask(st), u = st.units[st.turnUnit];
            return LOBZ_SIM.walkPath(m, u.x, u.y, 4).pts.length / 2;
        });
        const [fwd, back] = room === 4 ? ['d', 'a'] : ['a', 'd'];
        await p.keyboard.press(fwd); await p.keyboard.press(fwd); await p.keyboard.press(back);
        const walked = (await S(p)).aim.walk;
        await p.keyboard.press(back);
        ok(walked === (fwd === 'd' ? 2 : -2) && (await S(p)).aim.walk === 0, fwd + ', ' + fwd + ', ' + back + ' walks two steps ' + (fwd === 'd' ? 'right' : 'left, as the right is walled in,') + ' and one back (' + walked + ' px), ' + back + ' again stays put');
        const aim = await mouseAim(p);
        ok(aim.close, 'a mouse drag from the unit sets the angle and power (' + JSON.stringify(aim.dragged) + ' for ' + aim.plan.angle + '/' + aim.plan.power + ')');
        ok(aim.trimmed, 'and the arrow keys trim it to the exact shot');
        await p.screenshot({ path: path.join(SHOTS, 'lobz-aim.png') });
        await p.keyboard.press('Space');
        await p.waitForFunction(n => LOBZ_ENGINE.state().st.shotNo > n, n0, { timeout: 5000 });
        ok((await S(p)).anim, 'space fires: the shot is played back');
        await p.waitForFunction(() => !LOBZ_ENGINE.state().anim, null, { timeout: 15000 });
        const hash1 = await p.evaluate(() => LOBZ_ENGINE.maskHash());
        st = await S(p);
        ok(hash1 !== hash0 && st.st.craters.length > 0, 'the dirt has a hole in it now (' + st.st.craters.length + ' craters)');
        ok(st.st.units[1].hp < 100 || !st.st.units[1].alive, 'and the hard aim hurt the bot (' + st.st.units[1].hp + ' hp left)');
        await p.screenshot({ path: path.join(SHOTS, 'lobz-hit.png') });

        // close mid-match and continue
        if (!(await S(p)).st.over) {
            await myTurnOrOver(p);
            const mid = JSON.stringify((await S(p)).st);
            await closeWin(p);
            await p.evaluate(() => startMenuAction('lobz'));
            ok(await menuShown(p) && (await acts(p)).includes('continue'), 'closing mid-match and opening again offers to continue');
            await p.click(W + ' [data-act=continue]');
            ok(JSON.stringify((await S(p)).st) === mid, 'continue brings back exactly the same match');
            await p.evaluate(() => LOBZ_ENGINE.speed(6));
        }
        // play it out: drag, trim, fire by the button
        let turns = 0;
        while (turns < 40 && await myTurnOrOver(p)) {
            const n = await shotNo(p);
            await mouseAim(p);
            await p.click(W + ' .lz-tools [data-act=fire]');
            await p.waitForFunction(k => LOBZ_ENGINE.state().st.shotNo > k, n, { timeout: 5000 });
            turns++;
        }
        await p.waitForSelector(W + ' .lz-end', { timeout: 20000 });
        st = await S(p);
        const won = st.st.winner === 0;
        ok(st.st.over && /victory|defeat|draw/.test(st.dialog), 'the match ends on the ' + st.dialog + ' screen after ' + (turns + 1) + ' of our shots');
        ok(await p.evaluate(k => localStorage.getItem(k) === null, SAVE), 'and the save is gone');
        const stats = await p.evaluate(k => JSON.parse(localStorage.getItem(k)), STATS);
        ok(stats && stats.games === 1 && stats.wins === (won ? 1 : 0) && stats.shots >= turns + 1, 'the stats count the match and the shots ' + JSON.stringify(stats));
        const ach = await p.evaluate(() => window.__ach);
        ok(won ? ach.includes('lobz_win') && !ach.includes('lobz_online') : !ach.length, 'lobz_win for a win, never lobz_online against bots (' + ach.join() + ')');
        await p.screenshot({ path: path.join(SHOTS, 'lobz-end.png') });
        await p.click(W + ' .lz-dlg [data-act=look]');
        ok(await p.evaluate(sel => document.querySelector(sel + ' .lz-over').hidden, W), 'look at the mess closes the dialog');
        await p.screenshot({ path: path.join(SHOTS, 'lobz-1280.png') });
        // a broken save is ignored
        await p.evaluate(k => localStorage.setItem(k, JSON.stringify({ st: { map: 'hills', seats: [1] } })), SAVE);
        await closeWin(p);
        await p.evaluate(() => startMenuAction('lobz'));
        ok(await menuShown(p) && !(await acts(p)).includes('continue'), 'a broken save offers no continue');
        ok(!p.errors.length, 'no page errors on the desktop', p.errors);
        await ctx.close();
    }

    // ---------------- phone ----------------
    {
        const ctx = await context({ width: 390, height: 844 });
        const q = await desktopIn(ctx);
        await q.evaluate(() => startMenuAction('lobz'));
        ok(await menuShown(q), 'a phone opens it too');
        const fits = await q.evaluate(sel => { const d = document.querySelector(sel + ' .lz-dlg'), go = d.querySelector('[data-act=start]').getBoundingClientRect(), bar = document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight; return d.scrollHeight <= d.clientHeight + 1 && go.bottom <= bar; }, W);
        ok(fits, 'the whole menu fits without scrolling, start above the taskbar');
        await q.screenshot({ path: path.join(SHOTS, 'lobz-phone-menu.png') });
        await q.tap(W + ' [data-act=start]');
        await q.evaluate(() => LOBZ_ENGINE.speed(6));
        let mine = await myTurnOrOver(q);
        const started = await q.evaluate(() => !!(LOBZ_ENGINE.state() && LOBZ_ENGINE.state().st));
        // the tap's match has a random seed, and when the bot shoots first it can end a one-unit
        // match before my turn (seed 1089 does, about 1 in 120): the tap still started it, so the
        // rest of the phone checks go on in a seeded match that reaches my turn
        if (started && !mine) {
            await q.evaluate(() => { LOBZ_ENGINE.startLocal({ seed: 1000 }); LOBZ_ENGINE.speed(6); });
            mine = await myTurnOrOver(q);
        }
        ok(started && mine, 'and starts a match by a tap');
        const lay = await q.evaluate(sel => {
            const win = document.querySelector(sel).getBoundingClientRect();
            const bar = document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight;
            const btns = [...document.querySelectorAll(sel + ' .lz-hud button')].map(b => b.getBoundingClientRect());
            const stage = document.querySelector(sel + ' .lz-stage').getBoundingClientRect();
            return { right: win.right, sw: document.documentElement.scrollWidth, iw: innerWidth, bar, low: Math.max(...btns.map(r => r.bottom)), small: btns.filter(r => r.height < 24 || r.width < 24).length, stage: stage.width };
        }, W);
        ok(lay.sw <= lay.iw && lay.right <= lay.iw, 'nothing sticks out sideways at 390 px (' + lay.sw + ' / ' + lay.iw + ')');
        ok(lay.small === 0, 'every button is at least 24 px to tap');
        ok(lay.low <= lay.bar + 1, 'the buttons sit above the taskbar (' + Math.round(lay.low) + ' <= ' + Math.round(lay.bar) + ')');
        ok(lay.stage >= 340, 'the map uses the width (' + Math.round(lay.stage) + ' px)');
        const t = await touchAim(q);
        ok(t.close, 'a finger drag aims (' + JSON.stringify(t.dragged) + ' for ' + t.plan.angle + '/' + t.plan.power + ')');
        const n = await shotNo(q);
        await q.tap(W + ' .lz-tools [data-act=fire]');
        ok(await q.waitForFunction(k => LOBZ_ENGINE.state().st.shotNo > k, n, { timeout: 5000 }).then(() => true, () => false), 'a tap on fire fires');
        await q.waitForTimeout(400);
        await q.screenshot({ path: path.join(SHOTS, 'lobz-390.png') });
        ok(!q.errors.length, 'no page errors on the phone', q.errors);
        await ctx.close();
    }

    // ---------------- online, two tabs ----------------
    try {
        const ctx = await context({ width: 1280, height: 800 });
        const host = await desktopIn(ctx), guest = await desktopIn(ctx);
        await host.evaluate(() => startMenuAction('lobz'));
        ok(await menuShown(host), 'online: the host opens lobz');
        await host.click(W + ' [data-act=online]');
        await host.waitForSelector('#np-host', { timeout: 15000 });
        ok(await host.evaluate(() => Netplay.CATALOG.some(g => g.id === 'lobz' && g.max === 4) && !!Netplay.games.lobz), 'play online opens the lobby with lobz in it, registered');
        await host.selectOption('#np-mode', 'local');
        await host.click('#np-host');
        await host.waitForSelector('.np-code', { timeout: 20000 });
        const code = (await host.textContent('.np-code')).trim();
        await guest.evaluate(() => openNetplay({ gameId: 'lobz' }));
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
        await Promise.all([host, guest].map(x => x.waitForFunction(() => { const s = window.LOBZ_ENGINE && LOBZ_ENGINE.state(); return s && s.online && s.st; }, null, { timeout: 30000 })));
        const [h0, g0] = [await S(host), await S(guest)];
        ok(h0.isHost && h0.me === 0 && !g0.isHost && g0.me === 1, 'the lobby seats the host and the guest');
        ok(h0.st.seats.length === 2 && !h0.st.seats[1].bot && JSON.stringify(h0.st) === JSON.stringify(g0.st), 'two humans, and both pages hold the same match');
        await Promise.all([host, guest].map(x => x.evaluate(() => LOBZ_ENGINE.speed(6))));

        const same = async () => {
            const [a, b] = await Promise.all([host, guest].map(x => x.evaluate(() => ({ st: JSON.stringify(LOBZ_ENGINE.state().st), m: LOBZ_ENGINE.maskHash() }))));
            return a.st === b.st && a.m === b.m;
        };
        let shots = 0, agree = true, waiterFired = false;
        while (shots < 40) {
            await Promise.all([host, guest].map(x => x.waitForFunction(() => { const s = LOBZ_ENGINE.state(); return s.st.over || (!s.anim && (s.myTurn || s.st.turnSeat !== s.me)); }, null, { timeout: 20000 })));
            await host.waitForFunction(() => { const s = LOBZ_ENGINE.state(); return s.st.over || !s.anim; }, null, { timeout: 20000 });
            const hs = await S(host);
            if (hs.st.over) break;
            const shooter = hs.st.turnSeat === 0 ? host : guest, waiter = shooter === host ? guest : host;
            if (!(await myTurnOrOver(shooter))) break;
            if (!shots) {
                // the other page can't fire: its button is off and space does nothing
                ok(await waiter.isDisabled(W + ' .lz-tools [data-act=fire]'), 'the page whose turn it is not has fire switched off');
                await waiter.focus(W + ' .lz-app'); await waiter.keyboard.press('Space');
                await waiter.waitForTimeout(300);
                waiterFired = (await S(host)).st.shotNo !== hs.st.shotNo;
            }
            const n = hs.st.shotNo;
            await mouseAim(shooter);
            if (!shots) {
                // the other page sees the barrel move
                const want = (await S(shooter)).aim;
                const seen = await waiter.waitForFunction(w => { const r = LOBZ_ENGINE.state().remote; return r && r.a === w.angle && r.p === w.power; }, want, { timeout: 3000 }).then(() => true, () => false);
                ok(seen, 'the waiting page sees the shooter\'s barrel where it was dragged (' + want.angle + '/' + want.power + ')');
            }
            await shooter.click(W + ' .lz-tools [data-act=fire]');
            await Promise.all([host, guest].map(x => x.waitForFunction(k => LOBZ_ENGINE.state().st.shotNo > k && !LOBZ_ENGINE.state().anim, n, { timeout: 20000 })));
            shots++;
            if (!(await same())) agree = false;
        }
        ok(!waiterFired, 'space on the other side\'s turn fires nothing');
        ok(agree && shots > 0, 'after each of ' + shots + ' shots both pages hold the same match and the same dirt');
        await Promise.all([host, guest].map(x => x.waitForSelector(W + ' .lz-end', { timeout: 20000 })));
        const [a, b] = [await S(host), await S(guest)];
        ok(a.st.over && b.st.over && a.st.winner === b.st.winner, 'the match ends with the same winner on both pages (seat ' + a.st.winner + ')');
        await host.screenshot({ path: path.join(SHOTS, 'lobz-online.png') });
        if (a.st.winner >= 0) {
            const winner = a.st.winner === 0 ? host : guest, loser = winner === host ? guest : host;
            ok(/victory/.test((await S(winner)).dialog) && /defeat/.test((await S(loser)).dialog), 'victory on one page, defeat on the other');
            const [wa, la] = [await winner.evaluate(() => window.__ach), await loser.evaluate(() => window.__ach)];
            ok(wa.includes('lobz_online') && wa.includes('lobz_win') && !la.length, 'the winner gets lobz_online and lobz_win, the loser nothing (' + wa.join() + ' / ' + la.join() + ')');
            const wrote = await winner.evaluate(() => window.__stats.slice(-1)[0]);
            ok(wrote && wrote.onlineGames >= 1 && wrote.onlineWins >= 1, 'and its stats count an online win');
        } else ok(true, 'a draw: nobody earns lobz_online');
        ok(await host.evaluate(k => localStorage.getItem(k) === null, SAVE), 'an online match writes no single player save');

        // a rematch, then the guest walks out
        await host.click(W + ' .lz-dlg [data-act=rematch]');
        await guest.waitForFunction(seed => { const s = LOBZ_ENGINE.state(); return s.st && !s.st.over && s.st.seed !== seed; }, a.st.seed, { timeout: 10000 });
        ok(await guest.evaluate(sel => document.querySelector(sel + ' .lz-over').hidden, W), 'rematch: a new match on both pages, the result dialog gone');
        const errs = guest.errors.slice();
        await guest.close();
        await host.waitForFunction(() => LOBZ_ENGINE.state().st.seats[1].bot, null, { timeout: 25000 });
        ok(/\(bot\)/.test((await S(host)).st.seats[1].name), 'when the guest leaves, a bot takes its seat');
        // and the match carries on to the end with the host's drags
        let more = 0;
        while (more < 40 && await myTurnOrOver(host, 40000)) {
            const n = await shotNo(host);
            await mouseAim(host);
            await host.click(W + ' .lz-tools [data-act=fire]');
            await host.waitForFunction(k => LOBZ_ENGINE.state().st.shotNo > k, n, { timeout: 5000 });
            more++;
        }
        ok((await S(host)).st.over, 'and the match plays on to the end against it');
        ok(!host.errors.length && !errs.length, 'no page errors online', host.errors.concat(errs));
        await ctx.close();
    } catch (e) { ok(false, 'online: ' + (e && e.stack || e)); }
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' lobz browser checks FAILED' : checks + ' lobz browser checks passed');
process.exit(fail ? 1 : 0);

// ===================================================================
// browser-hearts.mjs — hearts 98 played, not just opened
//
//   solo     none of it in the first load; the start menu opens it in a
//            desktop window; three cards picked and passed with real clicks,
//            the two of clubs led, cards played with clicks and keys, a card
//            the rules refuse does nothing, the score sheet, a reload in the
//            middle and the hand resumed, a moon shot (and its achievement),
//            the bots to the end of the game
//   phone    390x844: the table fits with no sideways scroll, taps pass and play
//   online   two tabs in 'local' mode through the lobby: real passes and plays
//            on both sides, each sees only its own hand, a forged move changes
//            nothing, the same table to the end on both, dealt again, a guest
//            who walks out becomes a bot, and gets the seat back on coming back
//
//   node .github/scripts/browser-hearts.mjs
//   HZ_ONLY=solo,online node .github/scripts/browser-hearts.mjs
// ===================================================================
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.HZ_SHOTS || path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const ONLY = (process.env.HZ_ONLY || '').split(',').filter(Boolean);
const part = n => !ONLY.length || ONLY.includes(n);

let failures = 0, checks = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail !== undefined ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'text/xml', '.webmanifest': 'application/json', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not here'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(+process.env.HZ_PORT || 0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

const browser = await chromium.launch({ args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
const errors = [];
// page errors and console errors; a blocked outside request is not ours
function watch(p, label) {
    p.on('pageerror', e => errors.push(label + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(label + ' console: ' + m.text()); });
}
async function context(opts, name) {
    const ctx = await browser.newContext(opts);
    await ctx.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
        return route.abort();
    });
    await ctx.route('**/vendor/peerjs.min.js', r => r.abort());   // no public broker in a test
    await ctx.addInitScript(who => {
        try {
            sessionStorage.setItem('welcomed', '1');
            sessionStorage.setItem('booted', '1');
            localStorage.setItem('sound-enabled', 'false');
            // a page left watching the bots play for a minute and a half gets the desktop's
            // screensaver, which then takes the next click; this test is not about that
            localStorage.setItem('screensaver', 'none');
            if (who && !localStorage.getItem('mrhakan98-netplay-profile')) localStorage.setItem('mrhakan98-netplay-profile', JSON.stringify({ id: who + Math.random().toString(36).slice(2, 8), name: who, avatar: null }));
        } catch (e) { }
    }, name || null);
    return ctx;
}
async function open(ctx, label) {
    const p = await ctx.newPage();
    watch(p, label || 'page');
    await p.goto(BASE + '/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof startMenuAction === 'function');
    await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    // every achievement unlocked on this page, in order
    await p.evaluate(() => {
        window.__ach = [];
        const orig = window.unlockAchievement;
        window.unlockAchievement = id => { window.__ach.push(id); if (orig) orig(id); };
    });
    return p;
}
const W = '.hz-window';
const st = (p, f) => p.evaluate(`(() => { const g = HEARTS_ENGINE.game(); const st = g && g.st; return (${f})(st, g); })()`);
const evN = p => st(p, s => (s ? s.evN : -1));
const waitEv = (p, n, ms) => p.waitForFunction(x => HEARTS_ENGINE.state() && HEARTS_ENGINE.state().evN > x, n, { timeout: ms || 10000 }).then(() => true, () => false);
// a pass to make on this page, or a card to play: whichever the table wants of me
const wants = p => st(p, (s, g) => {
    if (!s || s.over || g.pending || g.paused) return '';
    if (s.phase === 'pass' && !s.passes[g.me]) return 'pass';
    if (s.phase === 'play' && s.turn === g.me) return 'play';
    return '';
});
async function waitWant(p, ms) {
    return p.waitForFunction(() => {
        const g = HEARTS_ENGINE.game(), s = g && g.st;
        return s && !g.pending && (s.over || s.phase === 'handEnd' || (s.phase === 'pass' && !s.passes[g.me]) || (s.phase === 'play' && s.turn === g.me));
    }, null, { timeout: ms || 30000, polling: 50 }).then(() => true, () => false);
}
const EDGE = { x: 8, y: 30 };
// pass three cards with the mouse (or taps): pick, then the pass button
async function passByClicks(p, tap) {
    const cards = p.locator(W + ' .hz-hcard.hz-pickable');
    for (const i of [0, 4, 8]) {
        const c = cards.nth(i);
        // cards overlap: touch the corner that shows, as a person would
        if (tap) await c.tap({ position: EDGE }); else await c.click({ position: EDGE });
    }
    const btn = p.locator(W + ' [data-act="pass"]');
    if (tap) await btn.tap(); else await btn.click();
}
// play the first card the table raises, with a click or with the keys
async function playOne(p, how) {
    if (how === 'keys') {
        await p.keyboard.press('ArrowRight');
        const cur = await p.evaluate(() => { const e = document.querySelector('.hz-cur'); return e ? e.dataset.act : ''; });
        if (cur === 'play') { await p.keyboard.press('Enter'); return 'keys'; }
    }
    const c = p.locator(W + ' .hz-hcard.hz-ok').first();
    if (how === 'tap') await c.tap({ position: EDGE }); else await c.click({ position: EDGE });
    return 'click';
}

try {
    if (part('solo')) {
        section('solo, by hand');
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const p = await open(ctx, 'solo');
        expect(await p.evaluate(() => typeof window.startHearts !== 'function' && !window.HZ_SIM), 'nothing of hearts in the first load');
        await p.evaluate(() => { localStorage.removeItem('mrhakan98-hearts-stats'); localStorage.removeItem('mrhakan98-hearts-save'); startMenuAction('hearts'); });
        await p.waitForSelector(W + ' .hz-menu', { timeout: 15000 });
        const title = await p.locator(W + ' .app-window-title').first().textContent();
        expect(/hearts 98/.test(title) && await p.evaluate(() => typeof window.startHearts === 'function'), 'the start menu opens hearts 98 in a desktop window', title.trim());
        await p.screenshot({ path: SHOTS + '/hz-menu.png' });
        await p.click(W + ' .hz-radio:has(input[value="normal"])');
        await p.selectOption(W + ' [data-k="to"]', '100');
        await p.click(W + ' [data-act="deal"]');
        await p.waitForFunction(() => HEARTS_ENGINE.state() && HEARTS_ENGINE.state().phase === 'pass', null, { timeout: 5000 });
        const s0 = await st(p, s => ({ hand: s.hands[0].slice(), pass: s.pass, level: s.level, bots: s.seats.filter(x => x.bot).length }));
        expect(s0.hand.length === 13 && s0.pass === 0 && s0.level === 'normal' && s0.bots === 3, 'deal: thirteen cards, three bots, pass left first', JSON.stringify(s0).slice(0, 80));
        expect(await p.isDisabled(W + ' [data-act="pass"]'), 'the pass button waits for three cards');
        // pick three, change one's mind, pick again
        const cards = p.locator(W + ' .hz-hcard.hz-pickable');
        await cards.nth(0).click({ position: EDGE }); await cards.nth(1).click({ position: EDGE }); await cards.nth(1).click({ position: EDGE });
        expect((await p.evaluate(() => HEARTS_ENGINE.selected())).length === 1, 'a second click puts a card back');
        await cards.nth(5).click({ position: EDGE }); await cards.nth(9).click({ position: EDGE });
        const picked = await p.evaluate(() => HEARTS_ENGINE.selected());
        expect(picked.length === 3 && await p.locator(W + ' .hz-hcard.hz-sel').count() === 3, 'three picked cards stand up', picked.join());
        await p.screenshot({ path: SHOTS + '/hz-pass.png' });
        await p.click(W + ' [data-act="pass"]');
        await p.waitForFunction(() => HEARTS_ENGINE.state().phase === 'play', null, { timeout: 10000 });
        const s1 = await st(p, s => ({ hand: s.hands[0], got: s.got[0], left: s.got[1] }));
        expect(picked.every(c => !s1.hand.includes(c)) && s1.got.length === 3 && s1.got.every(c => s1.hand.includes(c)) && s1.hand.length === 13, 'the three went left, three came from the right', s1.got.join());
        expect(await p.locator(W + ' .hz-hcard.hz-got').count() === 3, 'the cards passed to me are marked');
        // the two of clubs leads
        await waitWant(p);
        const lead = await st(p, (s, g) => s.trickNo === 0 && !s.trick.length && s.turn === g.me);
        if (lead) {
            const ok = await p.$$eval(W + ' .hz-hcard.hz-ok', b => b.map(x => +x.dataset.c));
            expect(ok.length === 1 && ok[0] === 0, 'holding the two of clubs: it is the only card raised');
        } else expect(await st(p, s => s.played[0] === 0), 'a bot holding the two of clubs led it');
        // a refused card does nothing
        await waitWant(p);
        const no = p.locator(W + ' .hz-hcard.hz-no').first();
        if (await no.count()) {
            const b = await evN(p);
            await no.click({ force: true });
            await p.waitForTimeout(200);
            expect(await evN(p) === b, 'clicking a card the rules refuse plays nothing');
        }
        // a few cards by clicks and keys
        const did = { click: 0, keys: 0 };
        for (let k = 0; k < 6; k++) {
            if (!(await waitWant(p))) break;
            if ((await wants(p)) !== 'play') break;
            const b = await evN(p);
            const how = await playOne(p, k % 2 ? 'keys' : 'click');
            if (await waitEv(p, b)) did[how]++;
        }
        expect(did.click >= 2 && did.keys >= 1, 'cards played with the mouse and with the arrow keys and enter', JSON.stringify(did));
        expect(await st(p, s => s.trickNo >= 1 && s.played.length >= 4), 'tricks are swept and played on');
        await p.screenshot({ path: SHOTS + '/hz-table.png' });
        // the score sheet, on a key
        await p.keyboard.press('s');
        expect(await p.isVisible(W + ' .hz-sheet'), 's opens the score sheet');
        await p.keyboard.press('Escape');
        expect(!(await p.isVisible(W + ' .hz-sheet')), 'and esc closes it');
        // a reload in the middle of the hand, and back where we were
        const before = await st(p, s => JSON.stringify([s.handNo, s.trickNo, s.hands[0], s.scores]));
        await p.reload({ waitUntil: 'load' });
        await p.waitForFunction(() => typeof startMenuAction === 'function');
        await p.evaluate(() => { document.getElementById('boot-screen')?.remove(); window.__ach = []; const o = window.unlockAchievement; window.unlockAchievement = id => { window.__ach.push(id); if (o) o(id); }; startMenuAction('hearts'); });
        await p.waitForSelector(W + ' [data-act="resume"]', { timeout: 15000 });
        await p.click(W + ' [data-act="resume"]');
        await p.waitForFunction(() => HEARTS_ENGINE.state(), null, { timeout: 5000 });
        const after = await st(p, s => JSON.stringify([s.handNo, s.trickNo, s.hands[0], s.scores]));
        expect(after === before, 'a reload in the middle of a hand: resume picks up the same hand', after.slice(0, 60));
        // shooting the moon: set up the last trick with every point already mine
        await p.evaluate(() => {
            const s = HEARTS_ENGINE.state(), S = HEARTS_ENGINE.sim;
            Object.assign(s, { phase: 'play', trickNo: 12, trick: [], broken: true, turn: 0, leader: 0, pts: [25, 0, 0, 0] });
            s.cardsTaken = [[S.QUEEN].concat([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(r => S.card(2, r))), [], [], []];
            s.hands = [[S.card(2, 14)], [S.card(0, 3)], [S.card(0, 4)], [S.card(1, 5)]];
        });
        await p.evaluate(() => { HEARTS_ENGINE.ff(3); HEARTS_ENGINE.redraw(); });
        await p.locator(W + ' .hz-hcard.hz-ok').first().click();
        await p.waitForFunction(() => HEARTS_ENGINE.state().phase === 'handEnd', null, { timeout: 10000 });
        const moonTitle = await p.textContent(W + ' .hz-over .hz-ptitle');
        expect(/you shot the moon/.test(moonTitle) && (await st(p, s => s.summary.pts.join())) === '0,26,26,26', 'taking all 26 shoots the moon: 0 for me, 26 each for the bots', moonTitle);
        expect((await p.evaluate(() => window.__ach)).includes('hearts_moon'), 'and unlocks hearts_moon');
        await p.screenshot({ path: SHOTS + '/hz-moon.png' });
        await p.click(W + ' [data-act="next"]');
        expect(await st(p, s => s.phase === 'pass' || s.phase === 'play'), 'next hand deals again');
        // the bots to the end
        await p.evaluate(() => { HEARTS_ENGINE.auto(true); HEARTS_ENGINE.ff(400); });
        await p.waitForSelector(W + ' .hz-panel[aria-label="the game is over"]', { timeout: 120000 });
        const fin = await st(p, s => ({ scores: s.scores, winners: s.winners, to: s.to, hands: s.history.length, moons: s.history.filter(r => r.moon === 0).length }));
        expect(Math.max(...fin.scores) >= fin.to && fin.winners.every(w => fin.scores[w] === Math.min(...fin.scores)), 'the game ends at 100 and the lowest score wins', JSON.stringify(fin));
        const stats = await p.evaluate(() => HEARTS_ENGINE.stats());
        // my seat plays on auto after the set-up moon, so it can shoot another one on its own
        expect(stats.played === 1 && fin.moons >= 1 && stats.moons === fin.moons && stats.hands === fin.hands && stats.won === (fin.winners.includes(0) ? 1 : 0), 'stats: one game, its hands, and every moon i shot', JSON.stringify(stats));
        const ach = await p.evaluate(() => window.__ach);
        expect(fin.winners.includes(0) ? ach.includes('hearts_win') : !ach.includes('hearts_win'), 'hearts_win only for a win', ach.join());
        expect(!ach.includes('hearts_online'), 'and never hearts_online alone with the bots');
        expect(await p.evaluate(() => localStorage.getItem('mrhakan98-hearts-save') === null), 'a finished game leaves no save behind');
        await p.screenshot({ path: SHOTS + '/hz-over.png' });
        await p.keyboard.press('s');
        await p.screenshot({ path: SHOTS + '/hz-sheet.png' });
        await p.keyboard.press('s');
        await p.click(W + ' [data-act="again"]');
        expect(await st(p, s => !!s && !s.over && s.handNo === 0), 'deal again starts a new game');
        await ctx.close();
    }

    if (part('phone')) {
        section('phone, 390x844');
        const ctx = await context({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        const p = await open(ctx, 'phone');
        await p.evaluate(() => startMenuAction('hearts'));
        await p.waitForSelector(W + ' .hz-menu', { timeout: 15000 });
        await p.tap(W + ' [data-act="deal"]');
        await p.waitForFunction(() => HEARTS_ENGINE.state() && HEARTS_ENGINE.state().phase === 'pass', null, { timeout: 5000 });
        const fit = await p.evaluate(() => {
            const r = document.querySelector('.hz-stage').getBoundingClientRect();
            const cards = [...document.querySelectorAll('.hz-hcard')].map(c => c.getBoundingClientRect());
            const seats = [...document.querySelectorAll('.hz-seat')].map(c => c.getBoundingClientRect());
            const bar = document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight;
            return { sw: document.documentElement.scrollWidth, w: innerWidth, h: innerHeight, bar, left: r.left, right: r.right, bottom: r.bottom, narrow: document.querySelector('.hz-stage').classList.contains('hz-narrow'), cards: cards.every(c => c.left >= -1 && c.right <= innerWidth + 1 && c.bottom <= bar), seats: seats.every(c => c.left >= -1 && c.right <= innerWidth + 1) };
        });
        expect(fit.sw <= fit.w && fit.left >= -1 && fit.right <= fit.w + 1 && fit.bottom <= fit.bar + 1 && fit.narrow, 'the table fits the phone with no sideways scroll, above the taskbar', JSON.stringify(fit));
        expect(fit.cards && fit.seats, 'all thirteen cards and four seats are on the screen');
        await p.screenshot({ path: SHOTS + '/hz-phone-pass.png' });
        await passByClicks(p, true);
        await p.waitForFunction(() => HEARTS_ENGINE.state().phase === 'play', null, { timeout: 10000 });
        expect(true, 'taps pick three and pass');
        let played = 0;
        for (let k = 0; k < 3; k++) {
            if (!(await waitWant(p)) || (await wants(p)) !== 'play') break;
            const b = await evN(p);
            await playOne(p, 'tap');
            if (await waitEv(p, b)) played++;
        }
        expect(played >= 2, 'taps play', played + ' cards');
        await p.waitForTimeout(300);
        await p.screenshot({ path: SHOTS + '/hz-phone.png' });
        await ctx.close();
    }

    if (part('online')) {
        section('two tabs at one table');
        const ctx = await context({ viewport: { width: 1100, height: 820 } }, 'ana');
        const host = await open(ctx, 'host');
        // a second profile for the guest: the tabs share localStorage
        const guest = await ctx.newPage();
        watch(guest, 'guest');
        await guest.addInitScript(() => { const k = 'mrhakan98-netplay-profile'; const mine = sessionStorage.getItem('__hz_prof'); const v = mine || JSON.stringify({ id: 'bob' + Math.random().toString(36).slice(2, 8), name: 'bob', avatar: null }); sessionStorage.setItem('__hz_prof', v); const g = Storage.prototype.getItem; Storage.prototype.getItem = function (key) { return this === localStorage && key === k ? sessionStorage.getItem('__hz_prof') : g.call(this, key); }; const s = Storage.prototype.setItem; Storage.prototype.setItem = function (key, val) { if (this === localStorage && key === k) return sessionStorage.setItem('__hz_prof', val); return s.call(this, key, val); }; });
        await guest.goto(BASE + '/', { waitUntil: 'load' });
        await guest.waitForFunction(() => typeof startMenuAction === 'function');
        await guest.evaluate(() => { document.getElementById('boot-screen')?.remove(); window.__ach = []; const o = window.unlockAchievement; window.unlockAchievement = id => { window.__ach.push(id); if (o) o(id); }; });
        await host.evaluate(() => startMenuAction('hearts'));
        await host.waitForSelector(W + ' .hz-menu', { timeout: 15000 });
        await host.click(W + ' [data-act="online"]');
        await host.waitForSelector('#np-host', { timeout: 15000 });
        expect(await host.evaluate(() => Netplay.CATALOG.some(g => g.id === 'hearts' && g.max === 4) && !!Netplay.games.hearts), 'online opens the lobby, hearts in the catalogue and registered');
        await host.selectOption('#np-mode', 'local');
        await host.click('#np-host');
        await host.waitForSelector('.np-code', { timeout: 15000 });
        const code = (await host.textContent('.np-code')).trim();
        await guest.evaluate(() => openNetplay({ gameId: 'hearts' }));
        await guest.waitForSelector('#np-code', { timeout: 15000 });
        await guest.selectOption('#np-mode', 'local');
        await guest.fill('#np-code', code);
        await guest.click('#np-join');
        await guest.waitForSelector('.np-code', { timeout: 15000 });
        await host.waitForFunction(() => document.querySelectorAll('.np-player:not(.np-empty)').length === 2, null, { timeout: 15000 });
        await guest.click('#np-ready');
        await host.waitForTimeout(300);
        await host.click('#np-start');
        await Promise.all([host, guest].map(p => p.waitForFunction(() => window.HEARTS_ENGINE && HEARTS_ENGINE.state(), null, { timeout: 20000 })));
        expect(await host.locator(W + ' .hz-stage').count() === 1 && await guest.locator(W + ' .hz-stage').count() === 1, 'start brings both to the table, each in a desktop window');
        const seats = p => st(p, (s, g) => s.seats.map(x => (x.bot ? 'bot:' : '') + x.name).join(',') + ' me=' + g.me + ' host=' + g.host);
        const [hs, gs] = [await seats(host), await seats(guest)];
        expect(hs.split(' me=')[0] === gs.split(' me=')[0] && /^ana,bob,bot:/.test(hs) && /me=0 host=true/.test(hs) && /me=1 host=false/.test(gs), 'one table on both: two people, two bots', hs + ' | ' + gs);
        expect(await guest.evaluate(() => HEARTS_ENGINE.state().hands.every((h, i) => (i === 1 ? h.length === 13 && h.every(c => c >= 0) : h.every(c => c === -1)))), 'the guest is sent its own hand and only the backs of the others');
        // both pass with clicks
        await Promise.all([host, guest].map(p => p.evaluate(() => HEARTS_ENGINE.ff(4))));
        const guestHand = await st(guest, s => s.hands[1].slice());
        await passByClicks(host);
        await passByClicks(guest);
        await Promise.all([host, guest].map(p => p.waitForFunction(() => HEARTS_ENGINE.state().phase === 'play', null, { timeout: 15000 })));
        const gotG = await st(guest, s => s.got[1]);
        const nowG = await st(guest, s => s.hands[1]);
        const sentH = await st(host, s => s.passes[0]);
        expect(gotG.length === 3 && gotG.join() === sentH.join() && gotG.every(c => nowG.includes(c) && !guestHand.includes(c)) && nowG.length === 13, 'the host passed left to the guest: three new cards in its hand', gotG.join());
        expect(await guest.evaluate(() => { const s = HEARTS_ENGINE.state(); return s.passes[0].every(c => c === -1) && !s.got[0].length; }), 'the guest never sees what the host kept or passed elsewhere');
        // real moves on both
        const did = { host: 0, guest: 0 };
        for (let k = 0; k < 300 && (did.host < 3 || did.guest < 3); k++) {
            const [h, g] = await Promise.all([wants(host), wants(guest)]);
            const p = h === 'play' ? host : g === 'play' ? guest : null;
            if (!p) { await host.waitForTimeout(60); if (await st(host, s => s.phase === 'handEnd')) break; continue; }
            const b = await evN(host);
            await playOne(p, (did.host + did.guest) % 2 ? 'keys' : 'click');
            did[p === host ? 'host' : 'guest']++;
            await waitEv(host, b, 8000);
        }
        expect(did.host >= 3 && did.guest >= 3, 'host and guest each play cards with real input', JSON.stringify(did));
        await guest.waitForFunction(() => !HEARTS_ENGINE.game().pending, null, { timeout: 5000 });
        await host.waitForTimeout(400);
        const look = p => st(p, s => JSON.stringify([s.evN, s.scores, s.trick, s.trickNo, s.pts, s.phase, s.turn, s.hands[1]]));
        const [a, b] = [await look(host), await look(guest)];
        expect(a === b, 'both screens show the same table: the trick, the points, the turn, the guest\'s hand', a.slice(0, 90) + ' | ' + b.slice(0, 90));
        await guest.screenshot({ path: SHOTS + '/hz-guest.png' });
        // forged moves: a card it does not hold, junk, out of turn
        const handB = await st(host, s => s.hands[1].join());
        await guest.evaluate(() => {
            const g = HEARTS_ENGINE.game(), s = g.st;
            g.session.sendToHost('hearts:act', { m: g.mid, a: { t: 'play', c: 999 } });
            g.session.sendToHost('hearts:act', { m: g.mid, a: { t: 'play', c: s.played[0] } });
            g.session.sendToHost('hearts:act', { m: g.mid, a: { t: 'pass', cards: [0, 1, 2] } });
            g.session.sendToHost('hearts:act', { m: 'nope', a: { t: 'play', c: s.hands[1][0] } });
        });
        await host.waitForTimeout(500);
        expect(await st(host, s => s.hands[1].join()) === handB, 'forged moves from the guest change nothing: its hand on the host is the same');
        // to the end
        await Promise.all([host, guest].map(p => p.evaluate(() => { HEARTS_ENGINE.auto(true); HEARTS_ENGINE.ff(400); })));
        await Promise.all([host, guest].map(p => p.waitForSelector(W + ' .hz-panel[aria-label="the game is over"]', { timeout: 180000 })));
        await host.waitForTimeout(300);
        const fin = await Promise.all([host, guest].map(p => st(p, s => JSON.stringify([s.scores, s.winners, s.history.length]))));
        expect(fin[0] === fin[1], 'the game ends on both with the same scores and winners', fin[0]);
        const [win] = JSON.parse(fin[0]).slice(1);
        const [ha, ga] = await Promise.all([host.evaluate(() => window.__ach), guest.evaluate(() => window.__ach)]);
        expect(win.includes(0) === ha.includes('hearts_online') && win.includes(1) === ga.includes('hearts_online'), 'hearts_online goes to whichever person won, with another at the table', 'winners ' + win.join() + ' host ' + ha.join() + ' guest ' + ga.join());
        expect(await guest.isVisible(W + ' .hz-panel [data-act="leave"]') && await host.isVisible(W + ' .hz-panel [data-act="rematch"]'), 'the host can deal again, the guest can leave');
        await host.screenshot({ path: SHOTS + '/hz-online-over.png' });
        await Promise.all([host, guest].map(p => p.evaluate(() => { HEARTS_ENGINE.auto(false); HEARTS_ENGINE.ff(1); })));
        const oldMid = await guest.evaluate(() => HEARTS_ENGINE.game().mid);
        await host.click(W + ' .hz-panel [data-act="rematch"]');
        expect(await guest.waitForFunction(m => HEARTS_ENGINE.game().mid !== m && !HEARTS_ENGINE.state().over && HEARTS_ENGINE.state().handNo === 0, oldMid, { timeout: 10000 }).then(() => true, () => false), 'deal again reaches the guest');
        // the guest walks out: a bot takes the seat
        const hand1 = await st(host, s => s.hands[1].slice());
        await guest.evaluate(() => HEARTS_ENGINE.game().session.leave());
        expect(await host.waitForFunction(() => HEARTS_ENGINE.state().seats[1].bot && HEARTS_ENGINE.state().seats[1].left, null, { timeout: 15000 }).then(() => true, () => false), 'a guest who walks out becomes a bot');
        expect(await host.waitForFunction(() => HEARTS_ENGINE.state().passes[1], null, { timeout: 8000 }).then(() => true, () => false), 'and the bot passes for them');
        // and comes back: through the lobby with the same code, straight to the seat
        await guest.waitForSelector(W + ' .hz-menu', { timeout: 8000 }).catch(() => { });
        await guest.evaluate(() => openNetplay({ gameId: 'hearts' }));
        await guest.waitForSelector('#np-code', { timeout: 15000 });
        await guest.selectOption('#np-mode', 'local');
        await guest.fill('#np-code', code);
        await guest.click('#np-join');
        const back = await host.waitForFunction(() => !HEARTS_ENGINE.state().seats[1].bot, null, { timeout: 15000 }).then(() => true, () => false);
        expect(back, 'a guest who comes back gets the seat back');
        const reseated = await guest.waitForFunction(() => window.HEARTS_ENGINE && HEARTS_ENGINE.game() && HEARTS_ENGINE.state() && HEARTS_ENGINE.game().me === 1, null, { timeout: 15000 }).then(() => true, () => false);
        const [hh, gh] = [await st(host, s => s.hands[1].join()), reseated ? await st(guest, s => s.hands[1].join()) : ''];
        expect(reseated && hh === gh && hand1.length === 13, 'and is dealt back into the same table: the same seat, the same cards', gh);
        // and plays on from its own page: a pass or a card from the guest reaches the host
        await Promise.all([host, guest].map(p => p.evaluate(() => { HEARTS_ENGINE.auto(true); HEARTS_ENGINE.ff(400); })));
        const played1 = await host.waitForFunction(() => HEARTS_ENGINE.state().log.some(e => (e.e === 'play' || e.e === 'passed') && e.s === 1 && !HEARTS_ENGINE.state().seats[1].bot) && HEARTS_ENGINE.state().trickNo >= 2, null, { timeout: 60000 }).then(() => true, () => false);
        expect(played1, 'and the table plays on with the guest moving from its own page');
        await ctx.close();
    }

    section('page errors');
    expect(errors.length === 0, 'no page or console errors anywhere', errors.slice(0, 6).join(' | '));
} catch (e) {
    failures++;
    console.log('  FAIL  the test itself fell over: ' + (e && e.stack || e));
    // what every open page looked like when it fell over, for the CI artifact
    let n = 0;
    for (const c of browser.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: SHOTS + '/hz-fell-over-' + (n++) + '.png' }).catch(() => { });
}
await browser.close();
server.close();
console.log('\n' + (failures ? failures + ' of ' + checks + ' hearts browser checks FAILED' : 'all ' + checks + ' hearts browser checks passed'));
process.exit(failures ? 1 : 0);

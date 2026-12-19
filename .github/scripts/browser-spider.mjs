// browser-spider.mjs - spider solitaire 98 played for real: the start menu
// opens it in a desktop window, then a seeded one-suit deal is played by mouse
// drag, click-to-move, the stock, hint, undo (and its point) and the keyboard;
// the suits dialog, a reload keeping the game, a rigged four-suit game won by
// a real drag (both achievements, stats per suit count), and on a phone the
// ten columns fit and taps and touch drags move cards. Zero errors.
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
const SHOTS = process.env.TMPDIR || '/tmp';

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
async function context(opts) {
    const ctx = await browser.newContext(opts);
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked storage */ }
    });
    return ctx;
}
function watch(page, errors, tag) {
    page.on('pageerror', e => errors.push(tag + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(tag + ': ' + m.text()); });
}
const idSel = id => '.card[data-id="' + id + '"]';
const top = async (frame, id) => { const b = await frame.locator(idSel(id)).boundingBox(); return { x: b.x + b.width / 2, y: b.y + 6 }; };
async function drag(page, a, b) {
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
    await page.mouse.up();
}
const G = frame => frame.evaluate(() => __spider.game());
// a legal move by the game's own rules, from the page, preferring a single card
const findMove = frame => frame.evaluate(() => {
    const g = __spider.game(), s = g.state, R = window.SPIDER;
    for (let from = 0; from < 10; from++) {
        const idx = s.cols[from].length - 1;
        if (idx < 0) continue;
        for (let to = 0; to < 10; to++) if (s.cols[to].length && R.canMove(s, from, idx, to)) return { from, idx, to, id: s.cols[from][idx], onto: s.cols[to][s.cols[to].length - 1] };
    }
    return null;
});

try {
    // ------------------------------------------------------------ desktop window
    const ctx = await context({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    watch(page, errors, 'desk');
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
    await page.evaluate(() => startMenuAction('spider'));
    const opened = await page.waitForFunction(t => [...document.querySelectorAll('.app-window')]
        .some(w => w.id && !w.querySelector('.bj-loading') && (w.querySelector('.app-window-title')?.textContent || '').includes(t)), 'spider solitaire 98', { timeout: 15000 })
        .then(() => true, () => false);
    ok(opened, 'the start menu opens a spider solitaire 98 window');
    const iframe = page.locator('.app-window iframe.framed-game').last();
    const src = await iframe.getAttribute('src');
    ok(/games\/spider\/.*embed=1/.test(src || ''), 'and it frames games/spider/ with ?embed=1', src);
    let frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.SPIDER && document.querySelectorAll('.card').length === 104);
    ok(await frame.evaluate(() => document.documentElement.dataset.embedded === 'true'), 'the page knows it is embedded');
    ok(!(await frame.locator('.titlebar').isVisible()), 'and hides its own title bar');
    ok(await frame.evaluate(() => typeof window.__spider === 'undefined'), 'no test hook without ?test=1');
    await iframe.evaluate(f => { f.src = f.getAttribute('src') + '&test=1'; });
    await page.waitForTimeout(100);
    frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.__spider && document.querySelectorAll('.card').length === 104);
    await frame.evaluate(() => __spider.deal(1, 2024));
    let g = await G(frame);
    ok(g.state.suits === 1 && g.score === 500 && g.state.stock.length === 50, 'a one-suit deal starts at 500 with 50 in the stock');
    const backs = await frame.locator('.card.back:visible').count();
    ok(backs === 44 + 5, '44 face-down cards and five stock backs', backs);

    // 1. a mouse drag of a legal move
    let m = await findMove(frame);
    ok(!!m, 'the deal has a legal move');
    await drag(page, await top(frame, m.id), await top(frame, m.onto));
    g = await G(frame);
    ok(g.state.cols[m.to].at(-1) === m.id && g.score === 499, 'a mouse drag makes it and costs a point', { score: g.score });
    ok(g.state.cols[m.from].length === 0 || g.state.down[m.from] < g.state.cols[m.from].length, 'the card beneath turns face up');
    // 2. an illegal drag snaps back
    const s0 = g.state;
    const bad = await frame.evaluate(() => { const s = __spider.game().state, R = window.SPIDER; for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) { const ia = s.cols[a].length - 1; if (a !== b && ia >= 0 && s.cols[b].length && !R.canMove(s, a, ia, b)) return { id: s.cols[a][ia], onto: s.cols[b].at(-1) }; } return null; });
    await drag(page, await top(frame, bad.id), await top(frame, bad.onto));
    g = await G(frame);
    ok(g.state.moves === s0.moves, 'an illegal drag changes nothing');
    // 3. the stock: click it, ten cards come down
    const stockBack = await frame.evaluate(() => { const s = __spider.game().state; return s.stock[s.stock.length - 10]; });
    await frame.locator(idSel(stockBack)).click({ position: { x: 10, y: 10 } });
    g = await G(frame);
    ok(g.state.stock.length === 40 && g.score === 498, 'clicking the stock deals a row for a point');
    // 4. undo costs a point too
    await frame.locator('#b-undo').click();
    g = await G(frame);
    ok(g.state.stock.length === 50 && g.score === 497 && g.state.moves === 3, 'undo takes the row back and still costs a point', { score: g.score });
    // 5. hint shows a legal move and highlights it
    await frame.locator('#b-hint').click();
    ok(/hint 1 of \d+/.test(await frame.locator('#s-msg').textContent()), 'hint names a move', await frame.locator('#s-msg').textContent());
    ok(await frame.locator('.card.hint').count() >= 2, 'and lights up the cards');
    // 6. click to move
    m = await findMove(frame);
    await frame.locator(idSel(m.id)).click({ position: { x: 10, y: 6 } });
    ok((await G(frame)).sel?.i === m.from, 'a click picks the run up');
    await frame.locator(idSel(m.onto)).click({ position: { x: 10, y: 6 } });
    g = await G(frame);
    ok(g.state.cols[m.to].at(-1) === m.id && g.score === 496, 'and a click on another column drops it there');
    // 7. keyboard: walk to a column with a move, pick up, walk over, drop
    m = await findMove(frame);
    await frame.locator('#table').focus();
    await page.keyboard.press('Tab');
    ok((await G(frame)).cursor.t === 'stock', 'tab goes to the stock');
    await page.keyboard.press('Shift+Tab');
    ok((await G(frame)).cursor.t === 'col' && (await G(frame)).cursor.i === 0, 'shift+tab comes back to the first column');
    for (let i = 0; i < m.from; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    g = await G(frame);
    ok(g.sel?.i === m.from, 'enter picks up the column under the cursor', g.sel);
    const steps = (m.to - m.from + 10) % 10;
    for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    g = await G(frame);
    ok(g.state.cols[m.to].at(-1) === m.id && g.score === 495, 'arrows and space drop it on the right column');
    await page.keyboard.press('d');
    g = await G(frame);
    ok(g.state.stock.length === 40, 'D deals a row');
    await page.keyboard.press('Control+z');
    ok((await G(frame)).state.stock.length === 50, 'ctrl+z undoes it');
    const movesBefore = (await G(frame)).state.moves;
    // 8. a reload keeps the game
    await page.evaluate(() => [...document.querySelectorAll('.app-window iframe.framed-game')].pop().contentWindow.postMessage({ type: 'game-pause' }, location.origin));
    await frame.evaluate(() => location.reload());
    await page.waitForTimeout(200);
    frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.__spider);
    g = await G(frame);
    ok(g.state.seed === 2024 && g.state.moves === movesBefore && g.undo > 0, 'a reload brings back the same game, score and undo', { moves: g.state.moves });
    // 9. the suits dialog deals two suits after asking to give up
    await frame.locator('#table').focus();
    await page.keyboard.press('F3');
    await frame.locator('#dlg input[value="2"]').check();
    await frame.locator('#dlg [data-v="ok"]').click();
    ok(/deal a new game/.test(await frame.locator('#dlg-b').textContent()), 'changing suits asks before giving up the game');
    await frame.locator('#dlg [data-v="yes"]').click();
    g = await G(frame);
    ok(g.state.suits === 2 && g.state.moves === 0, 'and deals two suits');
    ok(await frame.locator('.card.red').count() > 0, 'with hearts on the table this time');
    ok((await frame.evaluate(() => __spider.stats()))[1].played === 1, 'the abandoned one-suit game counts as played');
    ok(await frame.evaluate(() => { try { return JSON.parse(localStorage.getItem('mrhakan98-spider-prefs')).suits === 2; } catch (_) { return false; } }), 'the suit count is remembered');
    // 10. win a rigged four-suit game: drag the ace onto the two
    await frame.evaluate(() => __spider.rig(4));
    g = await G(frame);
    await drag(page, await top(frame, g.state.cols[1][0]), await top(frame, g.state.cols[0].at(-1)));
    await frame.waitForFunction(() => __spider.game().over);
    g = await G(frame);
    ok(g.state.done.length === 8 && g.score === 500 - 101 + 800, 'the last run goes home and the score is 1199', g.score);
    ok(await frame.locator('#dlg').isVisible() && /four suits/.test(await frame.locator('#dlg-b').textContent()), 'the win dialog says four suits');
    const st = await frame.evaluate(() => __spider.stats());
    ok(st[4].won === 1 && st[4].best === 1199 && st[1].won === 0, 'the win is filed under four suits', st[4]);
    const ach = await page.evaluate(() => JSON.parse(localStorage.getItem('achievements') || '{}'));
    ok(!!ach.spider_win && !!ach.spider_four, 'spider_win and spider_four are unlocked on the desktop', Object.keys(ach));
    await frame.locator('#dlg [data-v="no"]').click();
    await frame.locator('#b-stats').click();
    ok(/4 suits/.test(await frame.locator('#dlg-b').textContent()), 'the stats dialog shows each suit count');
    await page.keyboard.press('Escape');
    await frame.evaluate(() => __spider.deal(2, 7));
    await page.screenshot({ path: path.join(SHOTS, 'spider-1280.png') });
    ok(!errors.length, 'no page or console errors on the desktop', errors);
    await ctx.close();

    // ------------------------------------------------------------ dealing rule
    const rc = await context({ viewport: { width: 1024, height: 700 } });
    const rp = await rc.newPage();
    const rerr = [];
    watch(rp, rerr, 'rule');
    await rp.goto(BASE + '/games/spider/?test=1', { waitUntil: 'load' });
    await rp.waitForFunction(() => window.__spider);
    await rp.evaluate(() => __spider.rig(1));
    // the rigged board has no stock left: the deal button is off and D does nothing
    ok(await rp.locator('#b-deal').isDisabled(), 'the deal button is off with an empty stock');
    await rp.locator('#table').focus();
    await rp.keyboard.press('d');
    ok((await G(rp)).state.moves === 100 && /stock is empty/.test(await rp.locator('#s-msg').textContent()), 'and D says the stock is empty');
    // a fresh deal with one column cleared by a real move refuses to deal
    await rp.evaluate(() => __spider.deal(1, 31337));
    const cleared = await rp.evaluate(() => { const s = __spider.game().state, R = window.SPIDER; for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) if (R.canMove(s, a, s.cols[a].length - 1, b) && s.cols[b].length) return true; return false; });
    ok(cleared, 'the second deal has a move to make');
    await rp.evaluate(() => {
        // play greedily until a column empties (at most 200 moves), all through the real rules
        const R = window.SPIDER;
        for (let n = 0; n < 200; n++) {
            const s = __spider.game().state;
            if (s.cols.some(c => !c.length)) return;
            const h = R.hints(s)[0];
            if (!h) return;
            __spider.move(h.from, h.idx, h.to);
        }
    });
    const empt = (await G(rp)).state.cols.some(c => !c.length);
    if (empt) {
        await rp.keyboard.press('d');
        ok(/not allowed to deal/.test(await rp.locator('#s-msg').textContent()) && (await G(rp)).state.stock.length === 50, 'with an empty column the stock refuses to deal');
    } else ok(true, 'no column emptied in 200 hinted moves; the empty-column rule is covered in check-spider');
    ok(!rerr.length, 'no errors', rerr);
    await rc.close();

    // ------------------------------------------------------------ phone
    const phone = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const pp = await phone.newPage();
    const perr = [];
    watch(pp, perr, 'phone');
    await pp.goto(BASE + '/games/spider/?test=1', { waitUntil: 'load' });
    await pp.waitForFunction(() => window.__spider);
    await pp.evaluate(() => __spider.deal(1, 2024));
    // deal everything out so the columns run long
    for (let i = 0; i < 5; i++) await pp.evaluate(() => document.getElementById('b-deal').click());
    const lay = await pp.evaluate(() => {
        const t = document.getElementById('table').getBoundingClientRect();
        const cards = [...document.querySelectorAll('.card')].filter(c => c.style.display !== 'none').map(c => c.getBoundingClientRect());
        return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, inside: cards.every(r => r.left >= t.left - 1 && r.right <= t.right + 1 && r.bottom <= t.bottom + 1 && r.top >= t.top - 1), cw: cards[0].width };
    });
    ok(lay.sw <= 390 && lay.sh <= 844, 'the phone page does not scroll', lay);
    ok(lay.inside, 'all ten columns fit on a 390px phone with every card dealt', lay);
    ok(lay.cw >= 32, 'with cards still big enough to tap', lay.cw);
    await pp.evaluate(() => __spider.deal(1, 2024));
    const tapAt = async id => { const b = await pp.locator(idSel(id)).boundingBox(); await pp.touchscreen.tap(b.x + b.width / 2, b.y + 5); };
    m = await findMove(pp);
    await tapAt(m.id);
    await pp.waitForTimeout(450);
    await tapAt(m.onto);
    g = await G(pp);
    ok(g.state.cols[m.to].at(-1) === m.id, 'a tap and a tap move a card');
    const cdp = await phone.newCDPSession(pp);
    m = await findMove(pp);
    const a = await top(pp, m.id), b = await top(pp, m.onto);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    g = await G(pp);
    ok(g.state.cols[m.to].at(-1) === m.id, 'a touch drag moves a card');
    await pp.screenshot({ path: path.join(SHOTS, 'spider-390.png') });
    ok(!perr.length, 'no page or console errors on the phone', perr);
    await phone.close();

    // ------------------------------------------------------------ blocked storage
    const locked = await context({ viewport: { width: 800, height: 600 } });
    await locked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
    const lp = await locked.newPage();
    const lerr = [];
    watch(lp, lerr, 'locked');
    await lp.goto(BASE + '/games/spider/?test=1', { waitUntil: 'load' });
    await lp.waitForFunction(() => window.__spider);
    await lp.locator('#b-deal').click();
    ok((await G(lp)).state.stock.length === 40, 'with storage blocked the game still plays');
    ok(!lerr.length, 'and throws nothing', lerr);
    await locked.close();
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' spider browser checks FAILED' : checks + ' spider browser checks passed');
process.exit(fail ? 1 : 0);

// browser-freecell.mjs - freecell 98 played for real: the start menu opens it
// in a desktop window, then deal #1 is played by mouse drag, click-to-move,
// double click, buttons and the keyboard; undo, a reload keeps the game, a
// rigged deal is won by a real drag (achievement and stats), and on a phone
// the table fits, taps and touch drags move cards. Zero page or console errors.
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
const centre = async (frame, sel) => { const b = await frame.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 12) }; };
async function drag(page, a, b) {
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
    await page.mouse.up();
}
const card = n => '[data-card="' + n + '"]';
const G = frame => frame.evaluate(() => __freecell.game());
const NAMES = 'A23456789TJQK', SU = 'CDHS';
const nm = c => (c < 0 ? '--' : NAMES[c >> 2] + SU[c & 3]);
const colNames = (g, i) => g.state.cols[i].map(nm);

try {
    // ------------------------------------------------------------ desktop window
    const ctx = await context({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    watch(page, errors, 'desk');
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
    await page.evaluate(() => startMenuAction('freecell'));
    const opened = await page.waitForFunction(t => [...document.querySelectorAll('.app-window')]
        .some(w => w.id && !w.querySelector('.bj-loading') && (w.querySelector('.app-window-title')?.textContent || '').includes(t)), 'freecell 98', { timeout: 15000 })
        .then(() => true, () => false);
    ok(opened, 'the start menu opens a freecell 98 window');
    const iframe = page.locator('.app-window iframe.framed-game').last();
    const src = await iframe.getAttribute('src');
    ok(/games\/freecell\/.*embed=1/.test(src || ''), 'and it frames games/freecell/ with ?embed=1', src);
    let frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.FREECELL && document.querySelectorAll('.card').length === 52);
    ok(await frame.evaluate(() => document.documentElement.dataset.embedded === 'true'), 'the page knows it is embedded');
    ok(!(await frame.locator('.titlebar').isVisible()), 'and hides its own title bar');
    // the test hook only exists under ?test=1
    ok(await frame.evaluate(() => typeof window.__freecell === 'undefined'), 'no test hook without ?test=1');
    await iframe.evaluate(f => { f.src = f.getAttribute('src') + '&test=1'; });
    await page.waitForTimeout(100);
    frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.__freecell && document.querySelectorAll('.card').length === 52);
    await frame.evaluate(() => __freecell.deal(1));
    let g = await G(frame);
    ok(g.deal === 1 && colNames(g, 0).join(' ') === 'JD KD 2S 4C 3S 6D 6S', 'game #1 is dealt in the Microsoft order', colNames(g, 0));
    ok((await frame.locator('#s-game').textContent()) === 'game #1', 'and the status bar says so');
    // every card sits inside the table
    const fits = await frame.evaluate(() => { const t = document.getElementById('table').getBoundingClientRect(); return [...document.querySelectorAll('.card')].filter(c => c.style.display !== 'none').every(c => { const r = c.getBoundingClientRect(); return r.left >= t.left - 1 && r.right <= t.right + 1 && r.top >= t.top - 1 && r.bottom <= t.bottom + 1; }); });
    ok(fits, 'every card is inside the table');

    // 1. mouse drag: two of hearts into the first free cell
    await drag(page, await centre(frame, card('2H')), await centre(frame, '[data-slot="cell0"]'));
    g = await G(frame);
    ok(nm(g.state.cells[0]) === '2H' && g.moves === 1, 'a mouse drag puts 2H in a free cell', g.state.cells.map(nm));
    // 2. click to move: the eight of diamonds onto the nine of clubs
    await frame.locator(card('8D')).click({ position: { x: 10, y: 6 } });
    ok((await G(frame)).sel?.t === 'col', 'a click selects the column');
    ok(await frame.locator(card('8D') + '.sel').count() === 1, 'and the card shows inverted like the original');
    await frame.locator(card('9C')).click({ position: { x: 10, y: 6 } });
    g = await G(frame);
    ok(colNames(g, 1).slice(-2).join(' ') === '9C 8D' && g.moves === 2, 'a second click moves 8D onto 9C', colNames(g, 1));
    // 3. an illegal click move is refused and explained
    await frame.locator(card('8D')).click({ position: { x: 10, y: 6 } });
    await frame.locator(card('6S')).click({ position: { x: 10, y: 6 } });
    g = await G(frame);
    ok(g.moves === 2 && /not allowed/.test(await frame.locator('#s-msg').textContent()), 'an illegal move is refused with a message');
    // 4. double click sends a card to a free cell
    await frame.locator(card('TC')).dblclick({ position: { x: 10, y: 6 } });
    g = await G(frame);
    ok(g.state.cells.map(nm).includes('TC') && g.moves === 3, 'a double click sends TC to a free cell', g.state.cells.map(nm));
    // 5. undo button
    await frame.locator('#b-undo').click();
    g = await G(frame);
    ok(!g.state.cells.map(nm).includes('TC') && colNames(g, 7).at(-1) === 'TC', 'undo puts TC back');
    // 6. keyboard: from column 6, pick up 3D (column 5), walk up to a free cell and drop it
    await frame.locator('#table').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    ok((await G(frame)).cursor.t === 'cell', 'shift+tab walks back to the free cells');
    await page.keyboard.press('ArrowDown');
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(k);
    g = await G(frame);
    ok(g.cursor.t === 'col' && g.cursor.i === 5, 'arrow keys walk the cursor along the columns', g.cursor);
    ok(await frame.locator('#kcur').isVisible(), 'and the keyboard cursor is drawn');
    await page.keyboard.press('Enter');
    ok((await G(frame)).sel?.i === 5, 'enter picks the column up');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    g = await G(frame);
    ok(g.cursor.t === 'cell' && g.cursor.i === 3, 'up and left reach the last free cell', g.cursor);
    await page.keyboard.press('Space');
    g = await G(frame);
    ok(nm(g.state.cells[3]) === '3D', 'space drops 3D into it', g.state.cells.map(nm));
    await page.keyboard.press('Tab');
    ok((await G(frame)).cursor.t === 'found', 'tab jumps to the foundations');
    await page.keyboard.press('Tab');
    ok((await G(frame)).cursor.t === 'col', 'and on to the columns');
    await page.keyboard.press('Control+z');
    g = await G(frame);
    ok(g.state.cells[3] === -1 && colNames(g, 5).at(-1) === '3D', 'ctrl+z undoes it');
    const movesBefore = g.moves;
    // 7. pause from the desktop and a reload keep the game
    await page.evaluate(() => [...document.querySelectorAll('.app-window iframe.framed-game')].pop().contentWindow.postMessage({ type: 'game-pause' }, location.origin));
    await page.waitForTimeout(100);
    await frame.evaluate(() => location.reload());
    await page.waitForTimeout(200);
    frame = await (await iframe.elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.__freecell);
    g = await G(frame);
    ok(g.deal === 1 && g.moves === movesBefore && nm(g.state.cells[0]) === '2H' && g.undo > 0, 'a reload brings back the same game, moves and undo history', { deal: g.deal, moves: g.moves });
    ok(/right where you left it/.test(await frame.locator('#s-msg').textContent()), 'and says so');
    // 8. F3 selects a game by number; resigning counts as a loss
    await frame.locator('#table').focus();
    await page.keyboard.press('F3');
    await frame.locator('#dlg-n').fill('617');
    await page.keyboard.press('Enter');
    ok(/resign/.test(await frame.locator('#dlg-b').textContent()), 'picking a new number asks to resign the touched game');
    await frame.locator('#dlg [data-v="yes"]').click();
    g = await G(frame);
    ok(g.deal === 617 && colNames(g, 0)[0] === '7D', 'and deals game #617', colNames(g, 0));
    ok((await frame.evaluate(() => __freecell.stats())).lost === 1, 'and the resigned game counts as lost');
    // 9. win a rigged deal with a real drag: QS home, the kings follow by themselves
    await frame.evaluate(() => __freecell.rig());
    await drag(page, await centre(frame, card('QS')), await centre(frame, '[data-slot="found3"]'));
    await frame.waitForFunction(() => __freecell.game().over);
    g = await G(frame);
    ok(g.state.found.every(f => f.length === 13), 'dragging the queen home lets autoplay finish the game');
    ok(await frame.locator('#dlg').isVisible() && /you win/.test(await frame.locator('#dlg-b').textContent()), 'the win dialog asks for another game');
    const st = await frame.evaluate(() => __freecell.stats());
    ok(st.won === 1 && st.streak === 1, 'the win is in the stats', st);
    const ach = await page.evaluate(() => JSON.parse(localStorage.getItem('achievements') || '{}'));
    ok(!!ach.freecell_win, 'and freecell_win is unlocked on the desktop');
    await frame.locator('#dlg [data-v="no"]').click();
    await frame.locator('#b-stats').click();
    ok(/won/.test(await frame.locator('#dlg-b').textContent()), 'the stats dialog opens');
    await page.keyboard.press('Escape');
    ok(!(await frame.locator('#dlg').isVisible()), 'and escape closes it');
    ok(await frame.evaluate(() => { try { return !!localStorage.getItem('mrhakan98-freecell-save') && !!localStorage.getItem('mrhakan98-freecell-stats'); } catch (_) { return false; } }), 'save and stats are in localStorage');
    await frame.evaluate(() => __freecell.deal(1));
    await page.screenshot({ path: path.join(SHOTS, 'freecell-1280.png') });
    ok(!errors.length, 'no page or console errors on the desktop', errors);
    await ctx.close();

    // ------------------------------------------------------------ phone
    const phone = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const pp = await phone.newPage();
    const perr = [];
    watch(pp, perr, 'phone');
    await pp.goto(BASE + '/games/freecell/?test=1', { waitUntil: 'load' });
    await pp.waitForFunction(() => window.__freecell);
    await pp.evaluate(() => __freecell.deal(1));
    const lay = await pp.evaluate(() => {
        const t = document.getElementById('table').getBoundingClientRect();
        const cards = [...document.querySelectorAll('.card')].filter(c => c.style.display !== 'none').map(c => c.getBoundingClientRect());
        return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, t: { l: t.left, r: t.right, b: t.bottom }, inside: cards.every(r => r.left >= t.left - 1 && r.right <= t.right + 1 && r.bottom <= t.bottom + 1), cw: cards[0].width };
    });
    ok(lay.sw <= 390 && lay.sh <= 844, 'the phone page does not scroll', lay);
    ok(lay.inside && lay.t.r <= 390, 'all eight columns fit on a 390px phone', lay);
    ok(lay.cw >= 36, 'with cards still big enough to tap', lay.cw);
    // tap tap: 2H into a free cell
    const tapAt = async sel => { const b = await pp.locator(sel).boundingBox(); await pp.touchscreen.tap(b.x + b.width / 2, b.y + Math.min(b.height / 2, 8)); };
    await tapAt(card('2H'));
    await pp.waitForTimeout(450); // not a double tap
    await tapAt('[data-slot="cell2"]');
    g = await G(pp);
    ok(nm(g.state.cells[2]) === '2H', 'a tap and a tap move 2H into a free cell', g.state.cells.map(nm));
    // a real touch drag through the touch protocol
    const cdp = await phone.newCDPSession(pp);
    const touchDrag = async (a, b) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
        for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await touchDrag(await centre(pp, card('8D')), await centre(pp, card('9C')));
    g = await G(pp);
    ok(colNames(g, 1).at(-1) === '8D', 'a touch drag moves 8D onto 9C', colNames(g, 1));
    await pp.screenshot({ path: path.join(SHOTS, 'freecell-390.png') });
    ok(!perr.length, 'no page or console errors on the phone', perr);
    await phone.close();

    // ------------------------------------------------------------ blocked storage
    const locked = await context({ viewport: { width: 800, height: 600 } });
    await locked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
    const lp = await locked.newPage();
    const lerr = [];
    watch(lp, lerr, 'locked');
    await lp.goto(BASE + '/games/freecell/?test=1', { waitUntil: 'load' });
    await lp.waitForFunction(() => window.__freecell);
    await drag(lp, await centre(lp, card((await G(lp)).state.cols[0].map(nm).at(-1))), await centre(lp, '[data-slot="cell0"]'));
    ok((await G(lp)).moves === 1, 'with storage blocked the game still plays');
    ok(!lerr.length, 'and throws nothing', lerr);
    await locked.close();
} finally { await browser.close(); server.close(); }
console.log(fail ? fail + ' of ' + checks + ' freecell browser checks FAILED' : checks + ' freecell browser checks passed');
process.exit(fail ? 1 : 0);

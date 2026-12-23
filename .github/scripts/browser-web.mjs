import { mockGiscus } from './mock-giscus.mjs';
import { mockBoard, BOARD_API, OLD_COUNTER } from './mock-board.mjs';
// ===================================================================
// browser-web.mjs — the reading layer, in a real browser
//
// check-web.mjs proves the routing functions are correct in isolation.
// This one proves the site behaves: type a name in the address bar and
// the page opens, press back and it closes, star it and it is still
// starred after a reload, select a sentence and get the sentence plus
// the address of the section it came from.
//
// It brings its own server for the 404 half, because github pages
// answers an unknown path with 404.html and python's http.server does
// not — and the 404 page is where /now and /uses are routed, so testing
// it against the wrong server would prove nothing.
//
// Needs playwright's chromium and a static server on :8099.
//   node .github/scripts/browser-web.mjs
// ===================================================================
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const BASE = process.env.SITE_URL || 'http://localhost:8099';
const PAGES_PORT = Number(process.env.PAGES_PORT || 8101);

let failures = 0, checks = 0;
const ok = m => { checks++; console.log('  ok    ' + m); };
const bad = (m, d) => { checks++; failures++; console.log('  FAIL  ' + m + (d ? '\n        ' + d : '')); };
const expect = (c, m, d) => c ? ok(m) : bad(m, d);
const section = n => console.log('\n== ' + n + ' ==');

// ---------- a stand-in for github pages ----------
// the one behaviour that matters here: an unknown path gets 404.html
const MIME = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain',
    '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg',
    '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2'
};
const pages = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(process.cwd(), p);
    if (file.startsWith(process.cwd()) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
    } else {
        res.writeHead(404, { 'content-type': 'text/html' });
        res.end(fs.readFileSync('404.html'));
    }
});
await new Promise(r => pages.listen(PAGES_PORT, r));
const PAGES = 'http://localhost:' + PAGES_PORT;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const ctx = await browser.newContext({ viewport: { width: 1180, height: 880 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
// the welcome popup evicts whatever dialog is on screen 1.4s after boot
await ctx.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); } catch (e) { } });

// This run opens about twenty pages, and every one of them would otherwise
// wait on the visitor counter, the github api and google fonts — so everything
// off this server is refused. The stylesheets are this server's own.
await ctx.route('**/*', route => {
    const u = route.request().url();
    if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u) || u.startsWith('data:') || u.startsWith('blob:')) {
        return route.continue();
    }
    return route.abort();
});
await mockGiscus(ctx);

const errors = [];

async function open(url) {
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(url + ': ' + e.message));
    await p.goto(url, { waitUntil: 'domcontentloaded' });
    // the boot screen wants a keypress, and a deep link waits for it
    await p.keyboard.press('Enter');
    await p.evaluate(() => {
        const b = document.getElementById('boot-screen');
        if (b) { b.classList.add('booted'); b.remove(); }
        try { sessionStorage.setItem('booted', '1'); } catch (e) { }
        window.soundEnabled = false;
    }).catch(() => { });
    await p.waitForTimeout(700);
    return p;
}
const clearDialogs = p => p.evaluate(() =>
    document.querySelectorAll('.retro-dialog-overlay').forEach(d => d.remove()));
const clip = p => p.evaluate(() => navigator.clipboard.readText());
// The toolbar is part of the page and app windows float above it, so with a
// document open a click at the back button's coordinates can land on the
// window instead — force does not help, because a forced click is still a
// click at a point, and the point is under the window. That is the desktop
// working as designed: you move the window, or use the taskbar. It is not
// what these checks are about, so they send the event to the button itself
// and let the ordinary check below say whether it is reachable.
const press = (p, sel) => p.locator(sel).dispatchEvent('click');

// when something does go wrong, leave a picture behind — the workflow
// already uploads this directory, and "it passes here" is not a debugging
// technique
fs.mkdirSync('.ci-shots', { recursive: true });
let shots = 0;
async function shot(p, why) {
    try { await p.screenshot({ path: '.ci-shots/web-' + (++shots) + '-' + why + '.png' }); }
    catch (e) { }
}
const titles = p => p.$$eval('.app-window-title', els => els.map(e => e.textContent.trim()));

// ===================================================================
section('a url opens a document');
// ===================================================================
{
    const p = await open(BASE + '/?app=colophon');
    await p.waitForSelector('.doc-tools', { timeout: 15000 }).catch(() => { });
    expect((await titles(p)).some(t => /colophon/.test(t)),
        '?app=colophon opens the colophon', (await titles(p)).join(', '));
    expect(await p.locator('.doc-tools').count() > 0, 'with the reading toolbar on it');
    expect(/words/.test(await p.locator('.doc-count').first().textContent().catch(() => '')),
        'and its length');
    await p.close();
}
{
    // usespage is the action's key; /uses is what the url says
    const p = await open(BASE + '/?app=uses');
    await p.waitForSelector('.doc-tools', { timeout: 15000 }).catch(() => { });
    expect((await titles(p)).some(t => /uses/.test(t)),
        'the public name resolves to the action behind it', (await titles(p)).join(', '));
    await p.close();
}
{
    const p = await open(BASE + '/?app=zzz-not-a-page');
    expect(await p.locator('.app-window').count() === 0,
        'a url naming nothing opens nothing');
    expect(!errors.some(e => /zzz-not-a-page/.test(e)), 'and does not throw on the way');
    await p.close();
}

// ===================================================================
section('somebody sent to a game');
// ===================================================================
{
    // a first visit: nothing in session storage says they have been here
    const fresh = await browser.newContext({ viewport: { width: 1180, height: 880 } });
    await fresh.route('**/*', route => /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(route.request().url()) ? route.continue() : route.abort());
    const p = await fresh.newPage();
    p.on('pageerror', e => errors.push('game link: ' + e.message));
    await p.goto(PAGES + '/games/jokerz/', { waitUntil: 'load' });
    expect(await p.locator('h1').textContent() === 'jokerz 98', 'the game has a page of its own');
    expect(await p.evaluate(() => document.querySelector('img').naturalWidth) === 1200, 'with its picture');
    await p.click('.play');
    expect(await p.waitForSelector('.app-window .jk-btn', { timeout: 20000 }).then(() => true, () => false), 'play opens it with nothing to press first');
    await p.waitForTimeout(2000);
    expect(await p.locator('#boot-screen, .retro-dialog-overlay').count() === 0, 'and neither the boot screen nor the welcome box gets in front');
    await p.goto(PAGES + '/', { waitUntil: 'load' });
    expect(await p.locator('#boot-screen').count() === 1, 'the front door still boots');
    await fresh.close();
}

// ===================================================================
section('somebody who leaves the boot screen up for a while');
// ===================================================================
{
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push('boot wait: ' + e.message));
    // The link used to be dropped after 30 seconds. Waits that long are over in
    // a twentieth of the time here; playwright's own clock loses timers when it
    // jumps ahead.
    await p.addInitScript(() => {
        const wait = window.setTimeout;
        window.setTimeout = (fn, ms, ...rest) => wait(fn, ms >= 20000 && ms <= 60000 ? ms / 20 : ms, ...rest);
    });
    await p.goto(BASE + '/?app=colophon', { waitUntil: 'load' });
    await p.waitForSelector('#boot-prompt.visible', { timeout: 15000 });
    await p.waitForTimeout(3000);
    expect(await p.locator('.app-window').count() === 0, 'nothing opens behind the boot screen');
    await p.click('#boot-screen');
    await p.waitForSelector('.doc-tools', { timeout: 15000 }).catch(() => { });
    expect((await titles(p)).some(t => /colophon/.test(t)), 'a minute later the link still opens its page', (await titles(p)).join(', '));
    await p.waitForFunction(() => tracks.length > 0 && document.querySelector('#effects-container canvas'), null, { timeout: 15000 }).catch(() => { });
    expect(await p.title() === "mrhakan's shithole", 'and the tab still has the site\'s name on it, not a song\'s', await p.title());
    await p.close();
}

// ===================================================================
section('a window that loads when it is opened');
// ===================================================================
{
    const p = await open(BASE + '/');
    expect(await p.evaluate(() => typeof window.openTetris === 'function' && !document.querySelector('script[src="js/arcade.js"]')),
        'the arcade is not downloaded until somebody asks for it');
    await p.evaluate(() => startMenuAction('tetris'));
    await p.waitForSelector('.app-window', { timeout: 15000 }).catch(() => { });
    expect((await titles(p)).some(t => /tetris/i.test(t)), 'the start menu opens it anyway', (await titles(p)).join(', '));
    expect(/[?&]app=tetris/.test(p.url()), 'the address bar says so', p.url());
    expect(await p.locator('.app-window .app-window-link, .app-window [title*="link" i]').count() > 0,
        'and it has the permalink button, so the route survived the download');
    await p.evaluate(() => closeAppWindow(document.querySelector('.app-window').id));
    await p.waitForTimeout(250);
    expect(!/[?&]app=/.test(p.url()), 'closing it gives the url back', p.url());
    // a stand-in would still be fetching at this point, so no window yet
    expect(await p.evaluate(() => { openHangman(); return document.querySelectorAll('.app-window').length > 0; }),
        'and the rest of the file has replaced its stand-ins');
    await p.close();
}
{
    const p = await open(BASE + '/?app=tetris');
    await p.waitForSelector('.app-window', { timeout: 15000 }).catch(() => { });
    expect((await titles(p)).some(t => /tetris/i.test(t)), 'a deep link to one works too', (await titles(p)).join(', '));
    await p.close();
}
{
    const p = await open(BASE + '/');
    const before = await p.locator('#github-repos article, #github-repos > div.bg-white').count();
    expect(before === 0, 'the repo grid is not built until its section opens', before + ' cards');
    await p.evaluate(() => showSection('github'));
    await p.waitForSelector('#github-repos > div.bg-white', { timeout: 15000 }).catch(() => { });
    expect(await p.locator('#github-repos > div.bg-white').count() > 0, 'and is there as soon as it does');
    await p.evaluate(() => showSection('playground'));
    await p.waitForSelector('#playground-grid article', { timeout: 15000 }).catch(() => { });
    const cards = p.locator('#playground-grid article');
    expect(await cards.count() === 24, 'the playground opens with 24 cards', await cards.count() + ' cards');
    expect(await cards.first().locator('[data-playground-app="poker"]').count() === 1, 'the big games are the first of them');
    expect(await p.evaluate(() => { const acts = appActions(); return playgroundCatalog.filter(i => i.app && !acts[i.app]).map(i => i.app).join(' '); }) === '', 'every desktop game listed there opens something');
    await p.click('#playground-more');
    expect(await cards.count() === 48, 'show more adds 24 under them', await cards.count() + ' cards');
    expect(await p.evaluate(() => [...document.querySelectorAll('#playground-grid article')].indexOf(document.activeElement.closest('article'))) === 24, 'and the keyboard carries on from the first new one');
    await p.locator('[data-playground-tag="cards"]').first().click();
    expect(await p.inputValue('#playground-search') === 'cards' && await cards.count() > 3 && await cards.count() < 25, 'a tag shows what else has it', await cards.count() + ' cards');
    await p.evaluate(() => showSection('home'));
    await p.click('.big-grid a[data-app="poker"]');
    expect(await p.waitForSelector('.app-window', { timeout: 20000 }).then(() => true, () => false) && new URL(p.url()).pathname === '/', 'a picture on the home page opens the game right there');
    await p.close();
}

{
    // the form paints before the scripts that wire it have run, and a native
    // submit in that gap reloads the page and loses what was typed. Signing
    // posts to the board Worker, which mock-board.mjs answers for this page.
    const p = await ctx.newPage();
    const board = await mockBoard(p);
    await p.route('**/js/index.js', async r => { await new Promise(x => setTimeout(x, 800)); r.continue(); });
    await p.goto(BASE + '/guestbook.html', { waitUntil: 'commit' });
    await p.locator('#gb-name').fill('test visitor');
    await p.locator('#gb-message').fill('typed before the scripts arrived');
    await p.locator('#guestbook-form button[type="submit"]').click({ noWaitAfter: true });
    const status = p.locator('#guestbook-form [role="status"]');
    await status.filter({ hasText: /signed|slow down|robot check|did not|could not|down/ }).waitFor({ timeout: 15000 }).catch(() => { });
    const said = await status.textContent().catch(() => '');
    const sent = board.posts.filter(r => r.path === '/guestbook');
    expect(/^signed/.test(said) && sent.length === 1 && sent[0].body.name === 'test visitor' && sent[0].body.message === 'typed before the scripts arrived',
        'a guestbook signed before its scripts arrive still gets signed, once, with what was typed', JSON.stringify({ said, sent: sent.map(r => r.body) }));
    await p.locator('#guestbook-entries').filter({ hasText: 'typed before the scripts arrived' }).waitFor({ timeout: 10000 }).catch(() => { });
    expect((await p.locator('#guestbook-entries').textContent()).includes('typed before the scripts arrived'), 'and it is on the wall right after');
    expect(/\/guestbook\.html$/.test(p.url()), 'and the page did not reload underneath it', p.url());
    await p.close();
}

// ===================================================================
section('a url can point inside a document');
// ===================================================================
{
    const p = await open(BASE + '/?app=now');
    await p.waitForSelector('.doc-h2', { timeout: 15000 }).catch(() => { });
    const id = await p.locator('.doc-h2').first().getAttribute('id');
    expect(!!id, 'every section heading has an id', String(id));
    await p.close();

    const deep = await open(BASE + '/?app=now#' + id);
    await deep.waitForTimeout(900);
    const flashed = await deep.evaluate((i) => {
        const el = document.getElementById(i);
        return !!el && (el.classList.contains('anchor-hit') || el.getBoundingClientRect().top < 400);
    }, id);
    expect(flashed, 'and a url ending in one lands on it', '#' + id);
    await deep.close();
}
{
    // the devlog carries a second parameter, for the post
    const p = await open(BASE + '/?app=devlog');
    await p.waitForSelector('.post', { timeout: 15000 });
    const ids = await p.$$eval('.post', els => els.map(e => e.dataset.post));
    await p.close();
    const target = ids[Math.min(2, ids.length - 1)];
    const one = await open(BASE + '/?app=devlog&post=' + target);
    await one.waitForSelector('.post.open', { timeout: 15000 });
    expect(await one.locator('.post.open').getAttribute('data-post') === target,
        'a devlog url opens straight onto its post', target);
    await one.close();
}

// ===================================================================
section('the address bar');
// ===================================================================
{
    const p = await open(BASE + '/');
    const addr = p.locator('#ie-address');
    expect(await addr.count() === 1, 'the window has one');
    // with nothing open, the toolbar takes a real click at real coordinates.
    // This is the check that would catch the address bar being buried.
    let reachable = true, why = '';
    try { await p.locator('#ie-home').click({ timeout: 4000 }); }
    catch (e) { reachable = false; why = String(e.message).split('\n')[0]; }
    if (!reachable) await shot(p, 'toolbar-unreachable');
    expect(reachable, 'and with nothing open it takes an ordinary click', why);
    expect(!/app=/.test(await addr.inputValue()), 'the bare desktop has a clean address',
        await addr.inputValue());

    // typing a bare name
    await clearDialogs(p);
    await addr.fill('now', { force: true });
    await addr.press('Enter');
    await p.waitForTimeout(900);
    expect((await titles(p)).some(t => /now/.test(t)), 'typing a name opens that page',
        (await titles(p)).join(', '));
    expect(/app=now/.test(p.url()), 'and the url follows', p.url());
    expect(/app=now/.test(await addr.inputValue()), 'and so does the address bar',
        await addr.inputValue());

    // typing it the other ways people write it
    for (const [typed, want] of [['/uses', 'app=uses'], ['?app=changelog', 'app=changelog'],
    [BASE + '/?app=shrine', 'app=shrine']]) {
        await clearDialogs(p);
        await addr.fill(typed, { force: true });
        await addr.press('Enter');
        await p.waitForTimeout(800);
        expect(p.url().includes(want), '"' + typed + '" goes to ' + want, p.url());
    }

    // and something that is not a page at all
    await clearDialogs(p);
    await addr.fill('defragmenter', { force: true });
    await addr.press('Enter');
    await p.waitForTimeout(900);
    expect((await titles(p)).some(t => /find/.test(t)),
        'a word that is not a page opens find: instead of failing',
        (await titles(p)).join(', '));
    await p.close();
}

// ===================================================================
section('back, forward and home');
// ===================================================================
{
    const p = await open(BASE + '/');
    await clearDialogs(p);
    await p.evaluate(() => WEB.open('colophon'));
    await p.waitForTimeout(700);
    expect(/app=colophon/.test(p.url()), 'opening writes the url', p.url());

    await press(p, '#ie-back');
    await p.waitForTimeout(800);
    if (/app=/.test(p.url())) await shot(p, 'back-did-nothing');
    expect(!/app=/.test(p.url()), 'the toolbar back button walks out of it', p.url());
    expect(await p.locator('.app-window').count() === 0, 'and closes the window it opened');

    await press(p, '#ie-fwd');
    await p.waitForTimeout(900);
    expect(/app=colophon/.test(p.url()), 'forward walks back into it', p.url());
    expect(await p.locator('.app-window').count() > 0, 'and reopens the window');

    await press(p, '#ie-home');
    await p.waitForTimeout(700);
    expect(!/app=/.test(p.url()), 'home goes back to a clean address', p.url());
    await p.close();
}

// ===================================================================
section('copying the link');
// ===================================================================
{
    const p = await open(BASE + '/?app=colophon');
    await p.waitForSelector('.doc-tools', { timeout: 15000 });
    await clearDialogs(p);
    await p.locator('.doc-tool[data-t="link"]').first().click({ force: true });
    await p.waitForTimeout(400);
    expect(/\?app=colophon$/.test(await clip(p)), 'the toolbar link button copies the page url',
        await clip(p));

    // the title bar has one too, for windows with no toolbar
    expect(await p.locator('.app-window .ie-titlebar-btn use[href$="#i-link"]').count() > 0,
        'and so does the title bar');

    const p2 = await open(BASE + '/?app=now');
    // the anchor is deliberately hover-only on a mouse, so it is attached
    // rather than visible until you are on the heading
    await p2.waitForSelector('.h-anchor', { state: 'attached', timeout: 15000 });
    await clearDialogs(p2);
    await p2.locator('.h-anchor').first().click({ force: true });
    await p2.waitForTimeout(400);
    const anchorUrl = await clip(p2);
    expect(/\?app=now#.+/.test(anchorUrl), 'a heading anchor copies a url into the document', anchorUrl);
    await p.close();
    await p2.close();
}

// ===================================================================
section('quoting');
// ===================================================================
{
    const p = await open(BASE + '/?app=colophon');
    await p.waitForSelector('.doc-body p', { timeout: 15000 });
    await clearDialogs(p);
    await p.evaluate(() => {
        const para = document.querySelector('.doc-body .doc-intro, .doc-body p');
        const r = document.createRange();
        r.selectNodeContents(para);
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
        document.dispatchEvent(new Event('selectionchange'));
    });
    await p.waitForTimeout(500);
    expect(await p.locator('.quote-bubble').count() > 0,
        'selecting a sentence offers to quote it');
    await p.locator('.quote-bubble').first().click({ force: true });
    await p.waitForTimeout(400);
    const q = await clip(p);
    expect(q.startsWith('"') && /\?app=colophon/.test(q),
        'and the quote carries the address it came from', JSON.stringify(q.slice(0, 90)));
    await p.close();
}

// ===================================================================
section('favorites, which used to be a joke');
// ===================================================================
{
    const p = await open(BASE + '/?app=shrine');
    await p.waitForSelector('.doc-tools', { timeout: 15000 });
    await clearDialogs(p);
    await press(p, '#ie-fav');
    await p.waitForTimeout(400);
    if (!await p.evaluate(() => WEB.isFavourite('shrine'))) await shot(p, 'star-did-nothing');
    expect(await p.evaluate(() => WEB.isFavourite('shrine')), 'the star bookmarks the open page');
    await p.close();

    // the point of a bookmark is that it is there tomorrow
    const p2 = await open(BASE + '/');
    expect(await p2.evaluate(() => WEB.favourites().length) > 0,
        'and it survives a reload');
    await clearDialogs(p2);
    await p2.evaluate(() => WEB.toggleFavouritesMenu());
    await p2.waitForTimeout(300);
    await p2.waitForSelector('.ie-fav-go', { state: 'attached', timeout: 6000 }).catch(() => { });
    if (!await p2.locator('.ie-fav-go').count()) await shot(p2, 'no-favourites-listed');
    expect(await p2.locator('.ie-fav-go').count() > 0, 'the favorites menu lists it');
    await p2.locator('.ie-fav-go').first().dispatchEvent('click');
    await p2.waitForTimeout(800);
    expect(/app=shrine/.test(p2.url()), 'and clicking it goes there', p2.url());

    await clearDialogs(p2);
    await p2.evaluate(() => WEB.toggleFavouritesMenu());
    await p2.waitForTimeout(300);
    await p2.locator('.ie-fav-del').first().dispatchEvent('click');
    await p2.waitForTimeout(300);
    expect(await p2.evaluate(() => WEB.favourites().length) === 0, 'and it can be taken off again');
    await p2.close();
}

// ===================================================================
section('text size');
// ===================================================================
{
    const p = await open(BASE + '/?app=uses');
    await p.waitForSelector('.doc-tools', { timeout: 15000 });
    await clearDialogs(p);
    const before = await p.evaluate(() =>
        getComputedStyle(document.querySelector('.doc-body')).fontSize);
    await p.locator('.doc-tool[data-t="bigger"]').first().click({ force: true });
    await p.waitForTimeout(300);
    const after = await p.evaluate(() =>
        getComputedStyle(document.querySelector('.doc-body')).fontSize);
    expect(parseFloat(after) > parseFloat(before), 'A+ makes the document bigger',
        before + ' -> ' + after);
    await p.close();

    const p2 = await open(BASE + '/?app=uses');
    await p2.waitForSelector('.doc-body', { timeout: 15000 });
    const kept = await p2.evaluate(() =>
        getComputedStyle(document.querySelector('.doc-body')).fontSize);
    expect(kept === after, 'and it is still that size next time', kept);
    await p2.close();
}

// ===================================================================
section('the address bar suggests');
// ===================================================================
{
    const p = await open(BASE + '/');
    const addr = p.locator('#ie-address');
    await addr.fill('col', { force: true });
    await p.waitForTimeout(350);
    const names = await p.$$eval('.ie-sug-name', e => e.map(x => x.textContent));
    expect(names.some(n => n.includes('colophon')), 'typing two letters offers the page',
        names.join(', '));
    await addr.press('ArrowDown');
    await addr.press('Enter');
    await p.waitForTimeout(900);
    expect(/app=colophon/.test(p.url()), 'and arrow-down then enter opens it', p.url());
    await p.close();
}

// ===================================================================
section('history');
// ===================================================================
{
    const p = await open(BASE + '/');
    await p.evaluate(() => WEB.open('now'));
    await p.waitForTimeout(800);
    await p.evaluate(() => WEB.open('uses'));
    await p.waitForTimeout(1100);
    const hist = await p.evaluate(() => WEB.history().map(h => h.slug));
    expect(hist.length >= 2, 'it records what you opened', hist.join(', '));
    expect(hist[0] === 'usespage', 'newest first', hist.join(', '));
    await p.evaluate(() => WEB.togglePanel('history'));
    await p.waitForTimeout(300);
    expect(await p.locator('.ie-hist-go').count() > 0, 'the panel lists it');
    expect(await p.locator('.ie-hist-when').count() > 0, 'with how long ago');
    await p.evaluate(() => WEB.clearHistory());
    expect(await p.evaluate(() => WEB.history().length) === 0, 'and it can be cleared');
    await p.close();
}

// ===================================================================
section('the status bar');
// ===================================================================
{
    const p = await open(BASE + '/?app=colophon');
    await p.waitForSelector('.doc-tools', { timeout: 15000 });
    expect(await p.locator('#ie-status').isVisible(), 'the window has one');
    expect(/internet/.test(await p.locator('#ie-zone').textContent()), 'and it names the zone');
    expect(await p.locator('#ie-zone use[href$="#i-globe"]').count() === 1, 'next to a globe');
    const link = p.locator('.doc-body a[href^="http"]').first();
    await link.scrollIntoViewIfNeeded();
    await link.hover();
    await p.waitForTimeout(300);
    const said = await p.locator('#ie-status-text').textContent();
    expect(/^https?:\/\//.test(said), 'and hovering a link says where it goes', said);
    await p.close();
}

// ===================================================================
section('finding your way around one document');
// ===================================================================
{
    const p = await open(BASE + '/?app=devlog');
    await p.waitForSelector('.post', { timeout: 15000 });
    const folded = await p.locator('.post:not(.open)').count();
    expect(folded > 0, 'the devlog folds most of its posts shut', folded + ' folded');

    await p.keyboard.press('/');
    await p.waitForTimeout(400);
    expect(await p.locator('.find-bar').count() > 0, 'and "/" opens a find bar in it');

    await p.locator('.find-in').fill('the');
    await p.waitForTimeout(500);
    const hits = await p.locator('mark.find-hit').count();
    expect(hits > 0, 'which highlights what it found (' + hits + ')');
    expect(await p.locator('mark.find-hit.on').count() === 1, 'and marks the one you are on');
    expect(await p.locator('.post:not(.open)').count() === 0,
        'the folded posts are opened, so the search can actually see them');

    const first = await p.locator('.find-n').textContent();
    await p.locator('[data-f="next"]').dispatchEvent('click');
    await p.waitForTimeout(200);
    expect(await p.locator('.find-n').textContent() !== first, 'next moves to the next one',
        first + ' -> ' + await p.locator('.find-n').textContent());

    await p.locator('[data-f="close"]').dispatchEvent('click');
    await p.waitForTimeout(300);
    expect(await p.locator('mark.find-hit').count() === 0, 'closing takes the highlights back out');
    expect(await p.locator('.post:not(.open)').count() === folded,
        'and folds the posts it opened back up', 'was ' + folded);
    await p.close();
}

// ===================================================================
section('the two keys it takes');
// ===================================================================
{
    const p = await open(BASE + '/?app=colophon');
    await p.waitForSelector('.doc-tools', { timeout: 15000 });
    // from inside a find bar, which stops propagation on purpose
    await p.evaluate(() => WEB.openFindBar(WEB.topDoc()));
    await p.waitForTimeout(300);
    await p.locator('.find-in').focus();
    await p.keyboard.press('F6');
    await p.waitForTimeout(250);
    expect(await p.evaluate(() => document.activeElement && document.activeElement.id) === 'ie-address',
        'F6 reaches the address bar even from inside the find bar');
    // and the browser keeps its own
    const back = await p.evaluate(() => {
        let taken = false;
        const h = (e) => { if (e.altKey && e.key === 'ArrowLeft' && e.defaultPrevented) taken = true; };
        document.addEventListener('keydown', h);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
        document.removeEventListener('keydown', h);
        return taken;
    });
    expect(!back, 'and alt+left is left to the browser, which already does the right thing');
    await p.close();
}

// ===================================================================
section('the slash pages github pages cannot route');
// ===================================================================
{
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push('404: ' + e.message));
    for (const [from, want] of [['/now', 'app=now'], ['/uses/', 'app=uses'],
    ['/blog', 'app=devlog'], ['/projects', 'app=github'], ['/colophon.html', 'app=colophon']]) {
        await p.goto(PAGES + from);
        await p.waitForTimeout(500);
        expect(p.url().includes(want), from + ' lands on ' + want, p.url());
    }
    for (const [from, want] of [['/colophn', 'colophon'], ['/guestbok', 'guestbook']]) {
        await p.goto(PAGES + from);
        await p.waitForTimeout(400);
        const txt = await p.locator('#guess-list').textContent().catch(() => '');
        expect(txt.includes(want), from + ' suggests ' + want, 'got: ' + txt);
    }
    await p.goto(PAGES + '/qzxwvpluglrhznt');
    await p.waitForTimeout(400);
    expect(await p.locator('#guess').isVisible() === false,
        'and nonsense gets no false confidence');
    await p.close();
}

// ===================================================================
section('on a phone');
// ===================================================================
// Measured rather than assumed: a 412x915 context with a coarse pointer,
// which is what the media queries are actually asking about.
{
    const phone = await browser.newContext({
        viewport: { width: 412, height: 915 }, deviceScaleFactor: 2,
        isMobile: true, hasTouch: true,
        userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36'
    });
    await phone.route('**/*', route => {
        const u = route.request().url();
        if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u)) return route.continue();
        return route.abort();
    });
    await mockGiscus(phone);
    await phone.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); } catch (e) { } });
    const p = await phone.newPage();
    p.on('pageerror', e => errors.push('phone: ' + e.message));
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await p.keyboard.press('Enter');
    await p.evaluate(() => {
        const b = document.getElementById('boot-screen');
        if (b) b.remove();
        window.soundEnabled = false;
    });
    await p.waitForTimeout(1000);

    expect(await p.evaluate(() => matchMedia('(pointer: coarse)').matches),
        'the media queries agree this is a fingertip');

    // ---- what you see first ----
    // three columns stack on a phone, and the content was the middle one:
    // 957px of avatar, nav, hit counter, winamp and a badge wall above it
    const tops = await p.evaluate(() => {
        const t = id => Math.round(document.getElementById(id).getBoundingClientRect().top);
        return { main: t('main-window'), sidebar: t('desk-sidebar'), extras: t('desk-extras') };
    });
    expect(tops.main < tops.sidebar && tops.sidebar < tops.extras,
        'the content comes first, then the nav, then the furniture', JSON.stringify(tops));
    expect(tops.main < 200, 'and it is on the first screen', 'main at ' + tops.main + 'px');

    // ---- what a fingertip can hit ----
    const small = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll('.ie-nav, .doc-tool, .start-item, #main-window .draggable-header button, #sound-toggle')
            .forEach(el => {
                const r = el.getBoundingClientRect();
                if (!r.width || !r.height) return;
                if (r.width < 34 || r.height < 34) out.push((el.id || el.className).slice(0, 30) +
                    ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
            });
        return out;
    });
    expect(small.length === 0, 'the chrome is big enough to hit', small.join(', '));

    // ---- typing does not zoom the page in ----
    const tiny = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll('input[type="text"], input:not([type]), textarea').forEach(el => {
            const r = el.getBoundingClientRect();
            if (!r.width) return;
            if (parseFloat(getComputedStyle(el).fontSize) < 16) out.push(el.id || el.className.slice(0, 24));
        });
        return out;
    });
    expect(tiny.length === 0,
        'and every text box is 16px, so safari does not zoom in when you tap one',
        tiny.join(', '));

    // ---- the toast is not sitting on the close button ----
    await p.evaluate(() => openNowPage());
    await p.waitForTimeout(1200);
    const clash = await p.evaluate(() => {
        const t = document.querySelector('.achv-toast');
        const h = document.querySelector('.app-window .app-window-header');
        if (!t || !h) return null;
        const a = t.getBoundingClientRect(), b = h.getBoundingClientRect();
        return !(a.bottom < b.top || a.top > b.bottom);
    });
    expect(clash !== true, 'an achievement toast does not land across the window title bar',
        clash === null ? '(no toast to check)' : 'it overlapped');

    // ---- echoes: the label that came out one word per line ----
    await p.evaluate(() => openEchoes());
    await p.waitForSelector('.et-field', { timeout: 20000 });
    await p.waitForTimeout(600);
    const seedLabel = await p.evaluate(() => {
        const l = [...document.querySelectorAll('.et-field label')].find(e => /seed/.test(e.textContent));
        if (!l) return null;
        const r = l.getBoundingClientRect();
        return { w: Math.round(r.width), lines: Math.round(r.height / 16) };
    });
    expect(seedLabel && seedLabel.lines <= 2,
        'the echoes seed label fits on a line instead of stacking one word per row',
        JSON.stringify(seedLabel));

    await p.close();
    await phone.close();
}

// ===================================================================
section('fullscreen, including where the api will not do it');
// ===================================================================
{
    const p = await open(BASE + '/');
    await clearDialogs(p);
    await p.evaluate(() => openSolitaire());
    await p.waitForTimeout(900);

    // Safari on iphone has never implemented requestFullscreen on an
    // element, so the button used to do nothing but apologise on the most
    // common device for playing a browser game. Take the api away and the
    // window should still go fullscreen.
    await p.evaluate(() => {
        const w = document.querySelector('.app-window');
        w.requestFullscreen = null;
        w.webkitRequestFullscreen = null;
        w.msRequestFullscreen = null;
        toggleWindowFullscreen(w);
    });
    await p.waitForTimeout(500);
    const fs = await p.evaluate(() => {
        const w = document.querySelector('.app-window');
        const r = w.getBoundingClientRect();
        return {
            active: w.classList.contains('fs-active'), faux: w.classList.contains('fs-faux'),
            locked: document.documentElement.classList.contains('fs-locked'),
            fillsW: Math.abs(r.width - innerWidth) < 2, fillsH: Math.abs(r.height - innerHeight) < 2,
            z: +getComputedStyle(w).zIndex
        };
    });
    expect(fs.active && fs.faux, 'with no api at all, the window still goes fullscreen');
    expect(fs.fillsW && fs.fillsH, 'and it fills the viewport', JSON.stringify(fs));
    expect(fs.locked, 'and nothing behind it scrolls');
    expect(fs.z > 9600, 'and nothing is drawn over it, not even the toasts', 'z ' + fs.z);
    // the way out was the icon font's fullscreen_exit, which is not in the site's subset
    // of that font: it drew the way in, then a stray "_exit". It is drawn, not spelled
    const wayOut = await p.evaluate(() => {
        const b = document.querySelector('.app-window .fs-btn');
        return { svg: !!b.querySelector('svg'), font: !!b.querySelector('.material-symbols-outlined'), text: b.textContent.trim(), title: b.title };
    });
    expect(wayOut.svg && !wayOut.font && /leave/.test(wayOut.title), 'the way out is drawn as a way out, not left to a font that does not have it', JSON.stringify(wayOut));

    // there is no escape key on a phone, but there is one here
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    const after = await p.evaluate(() => {
        const w = document.querySelector('.app-window');
        return {
            gone: !w || !w.classList.contains('fs-active'),
            unlocked: !document.documentElement.classList.contains('fs-locked'),
            stillOpen: !!w
        };
    });
    expect(after.gone && after.unlocked, 'escape leaves it', JSON.stringify(after));
    expect(after.stillOpen, 'and leaves the window it was showing open, rather than closing it');
    await p.close();
}
{
    // on a phone there is no escape key: the button is the only way out, so it has to
    // be the obvious thing in the title bar, and one tap has to work
    const phone = await browser.newContext({
        viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    });
    await phone.route('**/*', route => /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(route.request().url()) ? route.continue() : route.abort());
    await mockGiscus(phone);
    await phone.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); } catch (e) { }
        // safari on an iphone: no element fullscreen, so it is the css one
        Element.prototype.requestFullscreen = undefined;
        Element.prototype.webkitRequestFullscreen = undefined;
    });
    const p = await phone.newPage();
    p.on('pageerror', e => errors.push('phone fullscreen: ' + e.message));
    await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => { document.getElementById('boot-screen')?.remove(); window.soundEnabled = false; });
    await p.waitForTimeout(500);
    await p.evaluate(() => openSolitaire());
    await p.waitForTimeout(900);
    await p.tap('.app-window .fs-btn');
    await p.waitForTimeout(600);
    const out = await p.evaluate(() => {
        const b = document.querySelector('.app-window .fs-btn'), r = b.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const label = b.querySelector('.fs-label');
        return {
            fs: document.querySelector('.app-window').classList.contains('fs-active'),
            says: label && getComputedStyle(label).display !== 'none' ? label.textContent : '',
            onScreen: r.left >= 0 && r.right <= innerWidth && r.top >= 0, reachable: !!hit && b.contains(hit),
            w: Math.round(r.width), h: Math.round(r.height), bg: getComputedStyle(b).backgroundColor
        };
    });
    expect(out.fs && out.says === 'exit', 'on a phone in fullscreen the way out says exit', JSON.stringify(out));
    expect(out.onScreen && out.reachable && out.w >= 44 && out.h >= 36, 'and it is on the screen, uncovered, and a thumb can hit it', JSON.stringify(out));
    expect(out.bg !== 'rgb(192, 192, 192)', 'and it does not look like the buttons beside it', out.bg);
    // a narrow screen caps every window at the screen less the taskbar, and that cap
    // stayed on in fullscreen: the bottom 96px of a phone was the desktop
    const fill = await p.evaluate(() => {
        const w = document.querySelector('.app-window'), wr = w.getBoundingClientRect(), br = w.querySelector('.app-window-body').getBoundingClientRect();
        return { winShort: Math.round(innerHeight - wr.bottom), bodyShort: Math.round(wr.bottom - br.bottom), top: Math.round(wr.top) };
    });
    expect(fill.top === 0 && fill.winShort <= 1, 'and the window it belongs to fills the whole phone, to the bottom', JSON.stringify(fill));
    expect(fill.bodyShort <= 8, 'and what is in the window fills the window', JSON.stringify(fill));
    await p.tap('.app-window .fs-btn');
    await p.waitForTimeout(600);
    const back = await p.evaluate(() => ({
        fs: document.querySelector('.app-window').classList.contains('fs-active'),
        locked: document.documentElement.classList.contains('fs-locked')
    }));
    expect(!back.fs && !back.locked, 'one tap on it and you are out', JSON.stringify(back));
    await phone.close();
}

// ===================================================================
section('who is online');
// ===================================================================
// The count is our own now: embed/online.html, in a same-origin frame, pings
// the board Worker's /presence with a random id, shared by the browser's tabs
// and kept across a reload, while the tab is visible (mock-board.mjs answers for the Worker; it refuses `Origin: null`
// like the real one, which is why the frame is not sandboxed any more). The
// site stays away from it when a test drives the browser; here the test says
// it is a person.
{
    const counterLook = p => p.evaluate(() => {
        const panel = document.getElementById('counter-panel').getBoundingClientRect();
        const cols = [...document.querySelectorAll('#counter-panel .counter-col')].filter(c => !c.hidden)
            .map(c => c.getBoundingClientRect());
        const left = Math.min(...cols.map(r => r.left)), right = Math.max(...cols.map(r => r.right));
        const top = Math.min(...cols.map(r => r.top));
        const f = document.querySelector('#online-box iframe');
        return {
            shown: !document.getElementById('online-col').hidden, cols: cols.length,
            offCentre: Math.round(((left - panel.left) - (panel.right - right)) * 10) / 10,
            sameRow: cols.every(r => Math.abs(r.top - top) < 2),
            fits: !f || (f.getBoundingClientRect().right <= panel.right && f.getBoundingClientRect().width > 0),
            frame: f ? { sandbox: f.getAttribute('sandbox'), src: f.getAttribute('src') } : null
        };
    });
    const desk = async (opts) => {
        const c = await browser.newContext({ viewport: { width: 1366, height: 900 } });
        await c.addInitScript(() => { try { sessionStorage.setItem('booted', '1'); sessionStorage.setItem('welcomed', '1'); } catch (e) { } });
        if (opts.person) await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
        // playwright cannot hide one tab, so a document can pretend: window.__hide
        await c.addInitScript(() => {
            const real = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
            Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__hide === true || real.get.call(this); } });
        });
        const seen = [];
        c.on('request', r => {
            let frame = null;
            try { frame = r.frame(); } catch (e) { }
            seen.push({ url: r.url(), method: r.method(), type: r.resourceType(), frame });
        });
        await c.route('**/*', route => {
            const u = route.request().url();
            if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u)) return route.continue();
            return route.abort();
        });
        const board = await mockBoard(c, { mode: opts.mode, online: 6 });
        const p = await c.newPage();
        p.on('pageerror', e => errors.push(e.message));
        if (opts.clock) await p.clock.install();
        await p.goto(BASE + '/', { waitUntil: 'load' });
        return { c, p, board, seen };
    };
    const pings = board => board.presence.length;
    const settle = (p, ms = 400) => p.waitForTimeout(ms);
    const unhide = (frame, hide) => frame.evaluate(h => { window.__hide = h; document.dispatchEvent(new Event('visibilitychange')); }, hide);

    {
        const { c, p, board, seen } = await desk({});
        await p.waitForTimeout(2500);
        const look = await counterLook(p);
        expect(!look.frame && !look.shown && board.requests.every(r => r.path !== '/presence'),
            'a browser a test drives gets no counter frame and pings nothing', JSON.stringify(look));
        expect(look.cols === 1 && Math.abs(look.offCentre) <= 1, 'and the visitor counter sits in the middle on its own', JSON.stringify(look));
        expect(!seen.some(r => OLD_COUNTER.test(r.url)), 'nor does it ask whos.amung.us or its trackers');
        await c.close();
    }
    {
        const { c, p, board, seen } = await desk({ person: true, clock: true });
        await p.waitForFunction(() => !document.getElementById('online-col').hidden, null, { timeout: 15000 }).catch(() => { });
        const inside = p.frames().find(f => /embed\/online\.html/.test(f.url()));
        const look = await counterLook(p);
        const number = inside ? await inside.locator('output').textContent() : null;
        // six other tabs, and this one
        expect(look.shown && number === '7', 'for a person it loads after the page, and shows the number from /presence', JSON.stringify({ look, number }));
        expect(look.cols === 2 && look.sameRow && Math.abs(look.offCentre) <= 1 && look.fits, 'visitors and online side by side, centred in the panel', JSON.stringify(look));

        const own = inside ? await inside.evaluate(() => ({
            origin: location.origin, parent: (() => { try { return window.parent.location.origin; } catch (e) { return null; } })(),
            scripts: [...document.scripts].map(s => s.src)
        })) : {};
        const origin = new URL(BASE).origin;
        expect(look.frame && look.frame.src === 'embed/online.html' && own.origin === origin && own.parent === origin,
            'the frame is this site\'s own page, on its own origin', JSON.stringify({ frame: look.frame, own }));
        const fromFrame = seen.filter(r => inside && r.frame === inside);
        const strangers = fromFrame.filter(r => !(r.url === inside.url() && r.type === 'document') && !(r.url === BOARD_API + '/presence' && ['POST', 'OPTIONS'].includes(r.method)));
        expect(own.scripts && own.scripts.every(s => s === '') && !fromFrame.some(r => r.type === 'script'),
            'it runs only its own inline script, nothing from anywhere else', JSON.stringify(own.scripts));
        expect(fromFrame.some(r => r.type === 'document') && fromFrame.some(r => r.method === 'POST') && !strangers.length,
            'and talks to nobody but the board Worker\'s /presence', JSON.stringify(fromFrame.map(r => r.method + ' ' + r.url).slice(0, 6)));
        const sids = new Set(board.presence.map(r => r.body && r.body.sid));
        expect(board.presence.length > 0 && board.presence.every(r => r.origin === origin) && sids.size === 1
            && /^[0-9a-f-]{36}$/.test([...sids][0] || ''),
            'every ping carries this site\'s origin and one random id, nothing else', JSON.stringify(board.presence.map(r => ({ origin: r.origin, body: r.body }))));
        expect(!seen.some(r => OLD_COUNTER.test(r.url)), 'nothing asks whos.amung.us, waust.at or dtscout', JSON.stringify(seen.filter(r => OLD_COUNTER.test(r.url)).map(r => r.url)));
        expect((await c.cookies()).length === 0, 'and no cookie is set by anybody', JSON.stringify(await c.cookies()));

        // the heartbeat: every 45 s while visible, nothing while hidden
        if (inside) {
            const before = pings(board);
            await p.clock.fastForward(46000);
            await settle(p);
            const visible = pings(board) - before;
            await unhide(inside, true);
            const hiddenFrom = pings(board);
            await p.clock.fastForward(140000);
            await settle(p);
            const whileHidden = pings(board) - hiddenFrom;
            await unhide(inside, false);
            await settle(p);
            const back = pings(board) - hiddenFrom;
            expect(visible === 1, 'it pings again 45 s later while the tab is visible', String(visible));
            expect(whileHidden === 0, 'and not once in over two minutes while it is hidden', String(whileHidden));
            expect(back === 1, 'and once straight away when the tab comes back', String(back));

            // the Worker stops answering: the column goes rather than show a stale count
            board.mode = 'down';
            await p.clock.fastForward(46000);
            await p.waitForFunction(() => document.getElementById('online-col').hidden, null, { timeout: 5000 }).catch(() => { });
            const gone = await counterLook(p);
            expect(!gone.shown && gone.cols === 1 && Math.abs(gone.offCentre) <= 1,
                'when the Worker stops answering the column goes again and visitors re-centres', JSON.stringify(gone));
            board.mode = 'up';

            // why it is not sandboxed: an opaque origin says Origin: null, which the Worker refuses
            await p.evaluate(() => {
                const f = document.createElement('iframe');
                f.setAttribute('sandbox', 'allow-scripts');
                f.id = 'sandboxed-online';
                f.src = 'embed/online.html';
                document.body.appendChild(f);
            });
            await p.waitForFunction(() => document.getElementById('sandboxed-online'), null, { timeout: 5000 });
            await settle(p, 1200);
            const sandboxed = p.frames().find(f => f !== inside && /embed\/online\.html/.test(f.url()));
            const shown = sandboxed ? await sandboxed.locator('output').textContent() : null;
            expect(board.requests.some(r => r.path === '/presence' && r.origin === 'null') && shown === '',
                'a sandboxed copy would send Origin: null and get no number, so the real one is not sandboxed', JSON.stringify({ shown, origins: board.requests.map(r => r.origin) }));
        }
        await c.close();
    }
    {
        // a refresh used to make a new id while the old one still counted for
        // 90 s, so every refresh added one; a reload and a second tab now reuse it
        const { c, p, board } = await desk({ person: true });
        const shown = async page => {
            await page.waitForFunction(() => !document.getElementById('online-col').hidden, null, { timeout: 15000 }).catch(() => { });
            const f = page.frames().find(x => /embed\/online\.html/.test(x.url()));
            if (f) await f.waitForFunction(() => document.querySelector('output').textContent !== '', null, { timeout: 10000 }).catch(() => { });
            return f ? await f.locator('output').textContent() : null;
        };
        const counts = [await shown(p)];
        for (let i = 0; i < 2; i++) {
            await p.reload({ waitUntil: 'load' });
            counts.push(await shown(p));
        }
        const tab = await c.newPage();
        await tab.goto(BASE + '/', { waitUntil: 'load' });
        counts.push(await shown(tab));
        const sids = new Set(board.presence.map(r => r.body && r.body.sid));
        expect(counts.join() === '7,7,7,7' && sids.size === 1,
            'two refreshes and a second tab still count one visitor (six others and this one)', JSON.stringify({ counts, sids: sids.size }));
        await c.close();
    }
    {
        const { c, p, board } = await desk({ person: true, mode: 'down' });
        await p.waitForTimeout(2500);
        const look = await counterLook(p);
        expect(board.requests.some(r => r.path === '/presence') && !look.shown && look.cols === 1 && Math.abs(look.offCentre) <= 1,
            'with the Worker down the column stays away and visitors stays centred', JSON.stringify(look));
        await c.close();
    }
}

// ===================================================================
section('page errors');
// ===================================================================
// everything off this server is refused on purpose, so its failures are
// this suite's own doing and not the site's
const real = errors.filter(e => !/ERR_|Failed to load resource|net::/.test(e));
expect(!real.length, 'no javascript errors anywhere in the run',
    real.slice(0, 6).join('\n        '));

// ===================================================================
section('the play counter');
// ===================================================================
// It only counts on the real address, so this serves these files as that
// address, and says it is not a script. Nothing here reaches the real board.
{
    const SITE = 'https://mrhakan.github.io';
    const visit = async (init, at = '/') => {
        const c = await browser.newContext({ viewport: { width: 1180, height: 880 }, serviceWorkers: 'block' });
        await c.addInitScript(() => { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); });
        await c.addInitScript(init);
        await c.route('**/*', route => {
            const u = new URL(route.request().url());
            if (u.origin === BASE) return route.continue();
            if (u.origin !== SITE) return route.abort();
            const file = path.join(process.cwd(), decodeURIComponent(u.pathname), u.pathname.endsWith('/') ? 'index.html' : '');
            return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' });
        });
        const board = await mockBoard(c);
        const p = await c.newPage();
        await p.goto((init === LOCAL_COPY ? BASE : SITE) + at, { waitUntil: 'load' });
        await p.waitForFunction(() => window.WEB && typeof countPlay === 'function');
        return { c, p, board, sent: async n => { for (let i = 0; i < 40 && board.plays.length < n; i++) await p.waitForTimeout(50); return board.plays.join(', '); } };
    };
    const PERSON = () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); };
    const LOCAL_COPY = () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); };
    const open = p => p.evaluate(() => startMenuAction('snake'));

    const v = await visit(PERSON);
    await open(v.p);
    expect(await v.sent(1) === 'snake open', 'opening a game counts once', v.board.plays.join(', '));
    await v.p.evaluate(() => startMenuAction('colophon'));
    const later = ms => v.p.evaluate(ms => { const now = Date.now; Date.now = () => now() + ms; bankPlaytime(); }, ms);
    await later(100000);
    expect(await v.sent(2) === 'snake open', 'a page is not a game, and 100 seconds are not two minutes', v.board.plays.join(', '));
    await later(30000);
    await later(600000);
    expect(await v.sent(3) === 'snake open, snake long', 'two minutes count once, however long it goes on', v.board.plays.join(', '));

    await v.p.evaluate(() => showSection('playground'));
    const drop = v.p.locator('#playground-grid a[target]').first();
    await drop.waitFor();
    const slug = (await drop.getAttribute('href')).split('/').at(-2);
    const [tab] = await Promise.all([v.c.waitForEvent('page'), drop.click()]);
    await tab.close();
    expect((await v.sent(3)).endsWith(', ' + slug + ' open') && v.board.plays.length === 3, 'a playground drop counts when it is launched', v.board.plays.join(', '));

    // how a join went, off a transport that goes the way it is told
    v.board.plays.length = 0;
    const joins = await v.p.evaluate(async () => {
        await LAZY.load('games/netplay.js');
        const real = Netplay.TRANSPORTS.auto.make, out = [];
        const go = async (kind, err, opts) => {
            Netplay.TRANSPORTS.auto.make = () => ({ kind, id: 'me', h: {}, open: () => err ? Promise.reject(err) : Promise.resolve(), send() { }, close() { } });
            await Netplay.join('auto', 'ABCDE', undefined, opts).then(s => { out.push('in'); s.leave(); }, e => out.push(e.message));
        };
        await go('peer');
        await go('bus');
        await go('auto', new Error('no way through'));
        await go('auto', Object.assign(new Error('nobody'), { nobody: true }));
        await go('auto', new Error(Netplay.OFFLINE));
        await go('peer', null, { background: true });
        Netplay.TRANSPORTS.auto.make = real;
        return out;
    }).catch(e => [e.message]);
    expect(await v.sent(4) === 'netplay direct, netplay relay, netplay failed, netplay nobody' && joins.length === 6,
        'a join counts as direct, relay, failed or nobody; offline and background ones do not', JSON.stringify([v.board.plays, joins]));
    const bodies = v.board.requests.filter(r => r.path === '/plays' && r.body).map(r => Object.keys(r.body).join());
    expect(bodies.length === 7 && bodies.every(k => k === 'game,what'), 'and all that is ever sent is the game and what happened', bodies.join(' | '));
    await v.c.close();

    // a click that gets in before the page has looked at its own address
    const quick = await visit(() => {
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
        document.addEventListener('DOMContentLoaded', () => setTimeout(() => startMenuAction('snake')));
    });
    await quick.p.waitForTimeout(600);
    expect(quick.board.plays.join(', ') === 'snake open', 'a game opened the moment the page is up opens once', quick.board.plays.join(', '));
    await quick.c.close();

    for (const [who, init] of [
        ['a script', () => { }],
        ['do not track', () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' }); }],
        ['global privacy control', () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }); }],
        ['a local copy', LOCAL_COPY]
    ]) {
        const q = await visit(init);
        await open(q.p);
        await q.p.waitForTimeout(400);
        expect(!q.board.requests.some(r => r.path === '/plays'), who + ' is not counted', q.board.plays.join(', '));
        await q.c.close();
    }
}

// ===================================================================
section('the visitor counter never holds the page up');
// ===================================================================
for (const [who, size] of [['a desktop', { width: 1280, height: 800 }], ['a phone', { width: 390, height: 844 }]]) {
    // komarev takes the request and never answers it
    const c = await browser.newContext({ viewport: size, serviceWorkers: 'block' });
    await c.addInitScript(() => { try { sessionStorage.setItem('welcomed', '1'); } catch (e) { } });
    let asked = 0;
    await c.route('**/*', route => {
        const u = route.request().url();
        if (/^https:\/\/komarev\.com\//.test(u)) { asked++; return; }
        return /^https?:\/\/localhost[:/]|^(data|blob):/.test(u) ? route.continue() : route.abort();
    });
    const p = await c.newPage();
    const loaded = await p.goto(BASE + '/index.html', { waitUntil: 'load', timeout: 15000 }).then(() => true, () => false);
    expect(loaded, who + ' finishes loading while the counter hangs');
    for (let i = 0; i < 50 && !asked; i++) await p.waitForTimeout(100);
    expect(asked === 1, 'and the visit is still counted, once', String(asked));
    await c.close();
}

await browser.close();
// close() on its own waits for keep-alive sockets that nothing is going to
// close, so the run sat there for ten minutes after passing everything —
// which in CI is a green suite that reads as a hung job. Drop them and go.
if (pages.closeAllConnections) pages.closeAllConnections();
pages.close();

console.log('\n' + '='.repeat(58));
if (failures) {
    console.log(`${failures} of ${checks} browser checks FAILED`);
    process.exit(1);
}
console.log(`all ${checks} browser checks passed`);
process.exit(0);

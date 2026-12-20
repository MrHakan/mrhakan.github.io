// ===================================================================
// browser-a11y.mjs — the desktop with a keyboard and a screen reader
//
//   node .github/scripts/browser-a11y.mjs
//
// An audit (axe-core and Lighthouse) found the desktop's controls read out
// as icon ligatures ("folder_open my work"), a player whose buttons had no
// names, a start menu that claimed to be a menu with no menu items in it,
// dialogs that let Tab wander into the page behind them, a focus ring that
// was bright green on Win98 grey (1.2:1), text outside any landmark, and a
// few shades of grey too light to read. None of it shows in a screenshot.
// This asks the browser what a screen reader gets (Playwright's aria
// snapshot, which computes accessible names the way the spec says), drives
// the keyboard, and measures the colours that ended up on screen.
// It brings its own server and nothing leaves the machine.
// ===================================================================
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mockBoard, SAMPLE_ENTRIES } from './mock-board.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    args: ['--disable-audio-output', '--autoplay-policy=no-user-gesture-required']
});

let checks = 0, fail = 0;
const ok = (c, m, detail) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (!c && detail !== undefined ? '\n        ' + detail : '')); if (!c) fail++; };
const section = n => console.log('\n== ' + n + ' ==');
const SHOTS = process.env.A11Y_SHOTS || '';

async function open({ viewport = { width: 1280, height: 800 }, mobile = false, url = '/' } = {}) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await mockBoard(ctx, { entries: SAMPLE_ENTRIES });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); } catch (_) { }
        try { localStorage.setItem('sound-enabled', 'false'); } catch (_) { }
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.dismiss());
    await p.goto(BASE + url, { waitUntil: 'load' });
    if (url === '/') {
        await p.waitForFunction(() => typeof startMenuAction === 'function' && typeof showRetroDialog === 'function');
        await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    }
    return { ctx, p, errors };
}

// In the page: WCAG contrast, and the colour actually behind an element
// (the first ancestor that paints one; a gradient gives every stop).
const PAGE_HELPERS = () => {
    const parse = s => (s.match(/rgba?\([^)]*\)/g) || []).map(c => c.match(/[\d.]+/g).map(Number));
    const lum = ([r, g, b]) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    window.__contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    window.__behind = el => {
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
            const s = getComputedStyle(n);
            const img = parse(s.backgroundImage);
            if (img.length) return img;
            const bg = parse(s.backgroundColor)[0];
            if (bg && (bg[3] === undefined || bg[3] > 0.5)) return [bg];
        }
        return [[255, 255, 255]];
    };
    window.__fg = el => parse(getComputedStyle(el).color)[0];
    // the worst contrast of el's text against whatever is behind it
    window.__textContrast = el => Math.min(...window.__behind(el).map(b => window.__contrast(window.__fg(el), b)));
};

// Every piece of visible text on the desktop sits in a landmark, so a screen
// reader's landmark list reaches all of it. Text outside them is what axe's
// "region" rule reports.
const LANDMARK = 'main,[role=main],aside,[role=complementary],nav,[role=navigation],header,[role=banner],footer,[role=contentinfo],' +
    '[role=region][aria-label],[role=region][aria-labelledby],[role=dialog],[role=alertdialog],[role=status],[role=alert],[role=log],[role=marquee],[role=timer],.skip-link';
const strays = p => p.evaluate(sel => {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        const el = t.parentElement;
        if (!t.textContent.trim() || !el || el.closest('[aria-hidden="true"],script,style,template,noscript,svg')) continue;
        if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (!el.closest(sel)) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + [...el.classList].slice(0, 2).join('.')) + ' "' + t.textContent.trim().slice(0, 30) + '"');
    }
    return [...new Set(out)];
}, LANDMARK);

// The icon font draws words ("folder_open", "volume_off") as pictures. A
// screen reader reads the word, so each one is hidden from it or sits on a
// control whose aria-label says what the picture means.
const loudIcons = (p, scope) => p.evaluate(sel => [...document.querySelectorAll(sel + ' .material-symbols-outlined, ' + sel + '.material-symbols-outlined')]
    .filter(el => el.getClientRects().length && el.textContent.trim())
    .filter(el => !el.closest('[aria-hidden="true"]') && !el.closest('button[aria-label],a[aria-label],[role=button][aria-label]'))
    .map(el => (el.closest('button,a') || el).textContent.trim().replace(/\s+/g, ' ').slice(0, 30)), scope);
// and no name a screen reader gets carries one of those words
const iconWords = p => p.evaluate(() => [...new Set([...document.querySelectorAll('.material-symbols-outlined')].map(e => e.textContent.trim()).filter(w => /_/.test(w)))]);
const namesWith = (snap, words) => [...snap.matchAll(/^\s*- [\w]+ "([^"]*)"/gm)].map(m => m[1]).filter(n => words.some(w => n.includes(w)));

const focused = p => p.evaluate(() => {
    const a = document.activeElement;
    return a ? (a.id ? '#' + a.id : a.tagName.toLowerCase() + '.' + [...a.classList].slice(0, 2).join('.')) + ' "' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24) + '"' : 'none';
});

try {
    // ---------------------------------------------------------------
    section('the desktop, 1280x800: landmarks and names');
    // ---------------------------------------------------------------
    {
        const { ctx, p, errors } = await open();
        await p.evaluate(PAGE_HELPERS);
        await p.waitForSelector('#winamp-playlist > *');
        await p.waitForSelector('#pl-search');
        const lost = await strays(p);
        ok(!lost.length, 'every piece of text on the desktop is inside a landmark', lost.slice(0, 8).join(' | '));
        ok(await p.locator('[role=main], main').count() === 1, 'one main landmark');

        const words = await iconWords(p);
        ok(words.length > 5, 'the icon font is on the page to be checked against', words.length);
        for (const sel of ['#desk-sidebar', '#main-window', '#taskbar', '#winamp-window', '#start-menu']) {
            const loud = await loudIcons(p, sel);
            ok(!loud.length, sel + ': no icon is read out as its font word', loud.slice(0, 6).join(' | '));
        }
        for (const sel of ['#desk-sidebar', '#main-window', '#taskbar', '#winamp-window']) {
            const hit = namesWith(await p.locator(sel).ariaSnapshot(), words);
            ok(!hit.length, sel + ': no name has an icon word in it', hit.slice(0, 6).join(' | '));
        }

        const amp = await p.locator('#winamp-window').ariaSnapshot();
        for (const name of ['previous track', 'play', 'pause', 'stop', 'next track', 'shuffle', 'repeat one']) {
            ok(new RegExp('- button "' + name + '"').test(amp), 'the player\'s ' + name + ' button says what it is', amp.split('\n').filter(l => /button/.test(l)).slice(0, 8).join(' | '));
        }
        ok(/- textbox "search tracks"/.test(amp), 'the track search box has a name');
        const rows = await p.evaluate(() => [...document.querySelectorAll('#winamp-playlist > *')].map(e => e.tagName));
        ok(rows.length > 5 && rows.every(t => t === 'BUTTON'), 'every song in the playlist is a button', rows.slice(0, 3).join());

        // the start menu: a group of buttons, not a menu with no menu items
        await p.click('#start-button');
        await p.waitForFunction(() => !document.getElementById('start-menu').classList.contains('hidden'));
        const role = await p.getAttribute('#start-menu', 'role');
        const items = await p.locator('#start-menu [role=menuitem]').count();
        ok(role !== 'menu' || items > 0, 'the start menu does not call itself a menu without menu items in it', role + ', ' + items + ' menuitems');
        const start = await p.locator('#start-menu').ariaSnapshot();
        ok(/- button "my work"/.test(start) && /- button "guestbook"/.test(start), 'start menu items are named by their words', start.split('\n').slice(0, 6).join(' | '));
        ok(!namesWith(start, words).length, 'and not by their icons', namesWith(start, words).join(', '));
        await p.keyboard.press('Escape');

        // the buttons on every window's title bar
        await p.evaluate(() => startMenuAction('calc'));
        const win = p.locator('.app-window').last();
        await win.waitFor();
        const bar = await win.locator('.app-window-header').ariaSnapshot();
        for (const name of ['minimize', 'maximize', 'full screen', 'close']) ok(new RegExp('- button "' + name + '"').test(bar), 'a window\'s ' + name + ' button is called that', bar.replace(/\n/g, ' | '));
        const loudWin = [...await loudIcons(p, '.app-window'), ...await loudIcons(p, '#taskbar')];
        ok(!loudWin.length, 'nor is its title bar icon, or its button on the taskbar', loudWin.join(' | '));
        const ie = await p.locator('#draggable-header').ariaSnapshot();
        ok(/- button "close"/.test(ie) && /- button "maximize"/.test(ie), 'and so are the internet explorer window\'s', ie.replace(/\n/g, ' | '));

        // the achievement toast: announced, and its heading readable on grey
        await p.evaluate(() => unlockAchievement('firstboot'));
        const toast = await p.waitForSelector('.achv-toast .achv-head');
        const t = await toast.evaluate(el => ({ c: window.__textContrast(el), role: el.closest('.achv-toast').getAttribute('role') }));
        ok(t.c >= 4.5, 'the toast\'s "achievement unlocked!" clears 4.5:1 on its grey', t.c.toFixed(2));
        ok(t.role === 'status', 'and a screen reader hears it arrive', t.role);
        ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '));
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('the start menu by keyboard');
    // ---------------------------------------------------------------
    {
        const { ctx, p } = await open();
        await p.evaluate(() => startMenuAction('calc'));
        await p.locator('.app-window').last().waitFor();
        const wins = () => p.locator('.app-window').count();
        const before = await wins();
        await p.focus('#start-button');
        ok(await p.getAttribute('#start-button', 'aria-expanded') === 'false', 'the start button says the menu is shut');
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => !document.getElementById('start-menu').classList.contains('hidden'));
        ok(await p.getAttribute('#start-button', 'aria-expanded') === 'true', 'enter opens it and the button says so');
        const first = await p.evaluate(() => document.activeElement === document.querySelector('#start-menu .start-item'));
        ok(first, 'and the keyboard is on its first item', await focused(p));
        await p.keyboard.press('Tab');
        const inside = await p.evaluate(() => !!document.activeElement.closest('#start-menu'));
        ok(inside, 'tab walks the menu', await focused(p));
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => document.getElementById('start-menu').classList.contains('hidden'), null, { timeout: 5000 });
        ok(await p.evaluate(() => document.activeElement.id === 'start-button'), 'escape shuts it and hands the keyboard back to start', await focused(p));
        ok(await p.getAttribute('#start-button', 'aria-expanded') === 'false', 'which says shut again');
        ok(await wins() === before, 'and the window behind the menu is still open', before + ' -> ' + await wins());

        // a flyout says whether it is open
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => !document.getElementById('start-menu').classList.contains('hidden'));
        const sub = p.locator('#start-menu .has-sub').first();
        ok(await sub.getAttribute('aria-expanded') === 'false', 'a submenu button starts shut');
        await sub.focus();
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => document.querySelector('#start-menu .start-sub.open'));
        ok(await sub.getAttribute('aria-expanded') === 'true', 'and says when it is open');
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => document.getElementById('start-menu').classList.contains('hidden'));
        ok(await sub.getAttribute('aria-expanded') === 'false', 'and shut once the menu is');
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('a dialog holds the keyboard until it is answered');
    // ---------------------------------------------------------------
    {
        const { ctx, p } = await open();
        await p.evaluate(PAGE_HELPERS);
        await p.evaluate(() => startMenuAction('calc'));
        await p.locator('.app-window').last().waitFor();
        const wins = await p.locator('.app-window').count();
        await p.focus('#start-button');
        await p.evaluate(() => showRetroDialog({ title: 'test dialog', lines: ['a line'], okLabel: 'fine', cancelLabel: 'nope' }));
        const d = await p.waitForSelector('.retro-dialog');
        const a = await d.evaluate(el => ({
            role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'),
            label: (document.getElementById(el.getAttribute('aria-labelledby') || '') || {}).textContent
        }));
        ok(a.role === 'dialog' && a.modal === 'true', 'it is a modal dialog to a screen reader', JSON.stringify(a));
        ok(a.label === 'test dialog', 'named by its title', JSON.stringify(a));
        ok(/- button "close"/.test(await p.locator('.retro-dialog').ariaSnapshot()), 'its x is called close');
        ok(await p.evaluate(() => document.activeElement.textContent.trim() === 'fine'), 'the keyboard starts on its answer', await focused(p));
        const n = await p.evaluate(() => document.querySelectorAll('.retro-dialog button').length);
        let out = [];
        for (let i = 0; i < n * 2 + 1; i++) {
            await p.keyboard.press('Tab');
            if (!await p.evaluate(() => !!document.activeElement.closest('.retro-dialog'))) out.push(await focused(p));
        }
        for (let i = 0; i < n * 2 + 1; i++) {
            await p.keyboard.press('Shift+Tab');
            if (!await p.evaluate(() => !!document.activeElement.closest('.retro-dialog'))) out.push(await focused(p));
        }
        ok(!out.length, 'tab and shift+tab go round its ' + n + ' buttons and never into the page behind', out.slice(0, 4).join(' | '));

        // the focus ring on the blue title bar
        await p.focus('.retro-dialog-close');
        await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
        const ring = await p.evaluate(() => {
            const el = document.activeElement, s = getComputedStyle(el);
            const bar = el.closest('.retro-dialog-title');
            const col = (s.outlineColor.match(/[\d.]+/g) || []).map(Number);
            return { on: !!bar, style: s.outlineStyle, w: parseFloat(s.outlineWidth), c: bar ? Math.min(...window.__behind(bar).map(b => window.__contrast(col, b))) : 0 };
        });
        ok(ring.on && ring.style !== 'none' && ring.w >= 1 && ring.c >= 3, 'its focus ring shows on the blue title bar (3:1 against every shade of it)', JSON.stringify(ring));

        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !document.querySelector('.retro-dialog-overlay'), null, { timeout: 5000 });
        ok(await p.evaluate(() => document.activeElement.id === 'start-button'), 'escape answers it and the keyboard goes back where it was', await focused(p));
        ok(await p.locator('.app-window').count() === wins, 'and only the dialog went, not the window behind it');

        // run... is a dialog too
        await p.evaluate(() => showRunDialog());
        await p.waitForSelector('#run-input');
        const run = await p.locator('.retro-dialog').ariaSnapshot();
        ok(/- dialog "run"/.test(run) && /- textbox "open"/.test(run), 'run is a dialog called run with a named box', run.split('\n').slice(0, 3).join(' | '));
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !document.querySelector('.retro-dialog-overlay'), null, { timeout: 5000 });
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('the focus ring on win98 grey');
    // ---------------------------------------------------------------
    {
        const { ctx, p } = await open();
        await p.evaluate(PAGE_HELPERS);
        await p.focus('#start-button');
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => document.activeElement && document.activeElement.closest('#start-menu'));
        await p.keyboard.press('Tab');
        const ring = await p.evaluate(() => {
            const el = document.activeElement, s = getComputedStyle(el);
            const col = (s.outlineColor.match(/[\d.]+/g) || []).map(Number);
            return { el: el.textContent.trim().slice(0, 20), style: s.outlineStyle, w: parseFloat(s.outlineWidth), c: Math.min(...window.__behind(el.parentElement).map(b => window.__contrast(col, b))) };
        });
        ok(ring.style !== 'none' && ring.w >= 2 && ring.c >= 3, 'a start menu item a keyboard is on has a ring that clears 3:1 on the grey', JSON.stringify(ring));
        if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'a11y-start-focus.png') });
        await p.keyboard.press('Escape');

        // the player: shuffle says whether it is on, and the playing song is marked
        const shuffle = () => p.getAttribute('#winamp-shuffle', 'aria-pressed');
        const was = await shuffle();
        await p.click('#winamp-shuffle');
        await p.waitForFunction(w => document.getElementById('winamp-shuffle').getAttribute('aria-pressed') !== w, was, { timeout: 5000 });
        ok(was === 'false' && await shuffle() === 'true', 'shuffle says it is pressed once it is on', was + ' -> ' + await shuffle());
        await p.click('#winamp-shuffle');
        await p.waitForFunction(() => document.getElementById('winamp-shuffle').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 });
        ok(true, 'and not once it is off again');
        await p.focus('#winamp-playlist > button:nth-child(3)');
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => document.querySelector('#winamp-playlist > button:nth-child(3)').getAttribute('aria-current') === 'true', null, { timeout: 5000 });
        const cur = await p.evaluate(() => [...document.querySelectorAll('#winamp-playlist > [aria-current]')].map(b => [...b.parentElement.children].indexOf(b)));
        ok(cur.length === 1 && cur[0] === 2, 'enter on a song plays it, and only that song is marked as the current one', JSON.stringify(cur));
        const look = await p.evaluate(() => { const b = document.querySelector('#winamp-playlist > button'), l = b.parentElement, pad = parseFloat(getComputedStyle(l).paddingLeft) + parseFloat(getComputedStyle(l).paddingRight); return { align: getComputedStyle(b).textAlign, w: b.offsetWidth, room: l.clientWidth - pad }; });
        ok(look.align === 'left' && look.w >= look.room - 1, 'the songs still read as a list: left aligned, the full width', JSON.stringify(look));
        await p.evaluate(() => { try { document.querySelectorAll('audio').forEach(a => a.pause()); } catch (_) { } });
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('the guestbook, as the desktop frames it');
    // ---------------------------------------------------------------
    {
        const { ctx, p } = await open({ url: '/guestbook.html?embedded=1' });
        await p.evaluate(PAGE_HELPERS);
        const date = await p.waitForSelector('#guestbook-entries .bg-\\[\\#f0f0f0\\] span.text-\\[10px\\]', { timeout: 15000 });
        const c = await date.evaluate(el => window.__textContrast(el));
        ok(c >= 4.5, 'an entry\'s date clears 4.5:1 on the entry\'s grey', c.toFixed(2));
        ok(await p.locator('[role=main], main').count() === 1, 'the page has a main landmark');
        const snap = await p.locator('body').ariaSnapshot();
        ok(/- heading "[^"]+" \[level=1\]/.test(snap), 'and a heading a screen reader can find, though the window\'s title bar shows it', snap.split('\n').slice(0, 3).join(' | '));
        const lost = await strays(p);
        ok(!lost.length, 'every piece of its text is inside a landmark', lost.slice(0, 6).join(' | '));
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('a phone, 390x844');
    // ---------------------------------------------------------------
    {
        const { ctx, p } = await open({ viewport: { width: 390, height: 844 }, mobile: true });
        await p.waitForSelector('#winamp-playlist > *');
        const lost = await strays(p);
        ok(!lost.length, 'every piece of text is inside a landmark on a phone too', lost.slice(0, 8).join(' | '));
        const loud = await loudIcons(p, '#taskbar');
        ok(!loud.length, 'the taskbar\'s buttons are named by their words, not their icons', loud.join(' | '));
        // the run starts with sound off (see open()): muted, the tray is still a
        // picture. The font has no muted speaker; it used to print "volume_off"
        // in letters across the clock.
        const tray = () => p.evaluate(() => {
            const b = document.getElementById('tray-sound');
            return { name: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), on: String(!!soundEnabled), w: Math.round(b.getBoundingClientRect().width), slash: getComputedStyle(b, '::after').content };
        });
        await p.evaluate(() => document.fonts.ready);
        const muted = await tray();
        ok(muted.name === 'sound' && muted.on === 'false' && muted.pressed === 'false', 'the sound button in the tray says sound is off', JSON.stringify(muted));
        ok(muted.w <= 30 && muted.slash !== 'none', 'and shows the speaker struck through, not the word', JSON.stringify(muted));
        await p.click('#tray-sound');
        await p.waitForFunction(() => document.getElementById('tray-sound').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
        const on = await tray();
        ok(on.on === 'true' && on.w <= 30 && on.slash === 'none', 'tapped, it says on and the speaker is whole', JSON.stringify(on));
        await ctx.close();
    }
} catch (e) {
    ok(false, 'the run finished', e.stack);
}

await browser.close();
server.closeAllConnections?.();
server.close();
console.log('\n' + '='.repeat(58));
if (fail) { console.log(`${fail} of ${checks} checks FAILED`); process.exit(1); }
console.log(`all ${checks} checks passed`);
process.exit(0);

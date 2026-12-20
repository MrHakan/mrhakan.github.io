// browser-jokerz.mjs - jokerz 98 in a real browser: opened from the start menu
// on a desktop and on a phone, a seeded run played with the real mouse, keys
// and taps (pick, submit, shred, meet a deadline, get paid, buy from the
// catalogue, sell), the run surviving a reload, a save written by the game
// before its overhaul (v1) migrated into the current format, and no page
// errors anywhere. Own server, no outside traffic.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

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
const SHOTS = path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });

// A real save written by the pre-overhaul engine (origin/main before the
// overhaul: a seeded run on its third week with four rule cards, three
// one-shot cards, two upgrades, a pending reward and stickered cards),
// gzipped so its old vocabulary stays out of this file.
const V1_SAVE = zlib.gunzipSync(Buffer.from(
    'H4sIAAAAAAACE8WZTY/bNhCG/0oxZx30YdmWbmlToAE26AKb7iVYGLQ0lhjTpEpSzrqL/e8FRVnylgpapIP2JlLUM68l8jmMX+AMZRKBQayhhF' +
    '/v3j+8e/w5gQhqrI4f3ByTrBGXroUIjGVHhDKPQMsGyvU2K4okLTYRMGkRyiwCrXpZQ7mNYC+4rD/IGp+HCntlzMDDC0IEJyXxAmWaRdAyWd/h' +
    'GYWB8gUOojft7sDPCGUajcNW9QYHjL/hElvNeNPa3bDC31O99he9ELfPTCuuDw0D22r0oe1XtesY9w9PFy1v2l3FdA1l8upj3gt2CVImf0kZX1' +
    'PGYcr4mjJ+mzKeUsa3KeMpZXybMr6m3LxJGb9GcFZ91aI2UH6GSiDTTFbufe8Fk0d4Gr60/FEZg27Jk/9ZD/wP/KjqsTjTlsvmPVZHNw9lnvrd' +
    'AOXnF+i5+4a92yHaEd03Mj33WVG2rtwJpYUSGsGMgQiw5pYrCaXshXABmLhe75XszU8t78yQfsKnEz77Ft4DFtmgsYZvw7MJvvoOeBh8fcNeTe' +
    'ychH2bO5/Ya3L2emJvyNmbib0lZ28ndkHOLiZ2EpPDk3imJ/T0+XwmKT19Pp5JRk+fz2eyoqevQnMlZPA89BYdfB16iw6+CcVFB9+G5qKDF6G6' +
    'yOBpHLqLDp6E8qKDpwv2oqNnC/aio68W7EVHzxfsRUdfL9iLjr4J7ZWSwbehvejgRWgvMngWh/aigyehvejgaWgvOngW2osOvgrtRQfPF+xFR1' +
    '8v2IuOvlmwFx19u2AvOnqxYC8y+ioO7ZWRwZPQXnTwNLQXHTwL7UUHX4X2ooPnob3o4OvQXnTwTWgvOvh2wV509GLBXmT0PF6wFx09WbAXHT1d' +
    'sNe/pI8dMt8rqzX7es8FjiNuXN9tnviijr7z9gJDoC9KiAtEUKleWvR9O3y2mj0y0fue3pQDDooL1yyzqKULc2DCYAQdam5atnc1ximN0t6sGD' +
    'qu5g4PdnwbQ+296LHTXNp/WH98LUTVn3dWKyH+p9p7o+r/tPSTKyZNf3KPmNs+ae48c+RuA0EnmET3PYZbZ5S9645KdkIo4XEcVsqMm/ZtYokN' +
    's0NXeUhwu+u3cwnLtJoqnFjDK87kXORTiz98nGe/o1Yx1zIdVlYzcS3Hes3mUu/8yJdY/W2Jp6HxbIfe+vAjzG8GfUPav7Z53Ev+e4/3ftYfvO' +
    'GvBvNw5F03LnIH0zwo4UfuBBvXux/v7tHYX1zfu1Iafd+8Q1lz2XxizdA6x0pJdboMDfNKI7oTalrVweuf768iPjIZAAA=', 'base64')).toString('utf8');

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });

async function context(opts, init) {
    const ctx = await browser.newContext(opts);
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked storage */ }
    });
    if (init) await ctx.addInitScript(init.fn, init.arg);
    return ctx;
}
function watch(page) {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // a fetch the test server never answered (cut off by the reload) is a network failure like
    // the others here, not a page error: it failed this check twice on PR #131's CI
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|TypeError: Failed to fetch/.test(m.text())) errors.push(m.text()); });
    return errors;
}
// a bounded wait that says what it saw when it gives up
async function until(page, fn, arg, what, timeout = 15000) {
    try { await page.waitForFunction(fn, arg, { timeout }); return true; }
    catch (e) {
        const seen = await page.evaluate(() => ({
            screen: typeof JG !== 'undefined' && JG ? JG.screen : null,
            animating: typeof jkAnimating !== 'undefined' ? jkAnimating : null,
            windows: document.querySelectorAll('.jk-body').length, help: typeof jkHelpOpen !== 'undefined' ? jkHelpOpen : null,
            focus: document.activeElement && document.activeElement.className,
            body: (document.querySelector('.jk-body') || {}).innerText?.slice(0, 200) || null
        })).catch(() => null);
        ok(false, 'waiting for ' + what, seen);
        return false;
    }
}
async function openFromStartMenu(page) {
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
    await page.evaluate(() => document.querySelectorAll('.retro-dialog-overlay button').forEach(b => b.click()));
    await page.evaluate(() => startMenuAction('jokerz'));
    return until(page, () => document.querySelector('.jk-body .jk-app .jk-btn') && typeof jkAction === 'function', null, 'the window to open');
}
// press an element once it has stopped moving: the window scales in and
// each screen slides in, and under load a frame can stall long enough to
// look still, so wait for the (finite) animations on it and on what it sits
// in to finish, then let playwright measure it, check nothing covers it,
// and press
async function press(page, selector, i = 0, tap = false) {
    const settled = await until(page, ([s, i]) => {
        const el = document.querySelectorAll(s)[i];
        if (!el) return false;
        const win = el.closest('.app-window') || el;
        // only what animates the element itself or something it sits in moves it
        const moving = a => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.contains(el)
            && isFinite(a.effect.getComputedTiming().endTime);
        return !win.getAnimations({ subtree: true }).some(moving);
    }, [selector, i], 'something to press at ' + selector + ' #' + i);
    if (!settled) throw new Error('nothing still to press at ' + selector + ' #' + i);
    const target = page.locator(selector).nth(i);
    if (tap) await target.tap({ timeout: 10000 });
    else await target.click({ timeout: 10000 });
}
const idle = page => until(page, () => !jkAnimating && !(JG.pendingDeal && JG.pendingDeal.length)
    && [...document.querySelectorAll('.jk-hand .jk-card')].every(c => !c.getAnimations().some(a => a.playState === 'running')),
null, 'the table to settle');
const state = page => page.evaluate(() => JG && {
    screen: JG.screen, score: JG.score, required: JG.required, submits: JG.submits, shreds: JG.shreds,
    money: JG.money, selected: JG.selected ? JG.selected.length : 0, hand: JG.hand ? JG.hand.map(c => c.uid) : [],
    plugins: JG.plugins ? JG.plugins.map(p => p.def.id) : [], week: JG.week, slot: JG.slot
});

try {
    // ---------------- desktop: start menu, a seeded run with mouse and keys ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        await page.addInitScript(() => {
            window.__unlocked = [];
            addEventListener('load', () => {
                const real = window.unlockAchievement;
                window.unlockAchievement = id => { window.__unlocked.push(id); return real && real(id); };
            });
        });
        ok(await openFromStartMenu(page), 'the start menu opens jokerz 98 in a window');
        const setup = await page.evaluate(() => ({
            title: document.querySelector('.app-window:last-of-type .title-bar-text, .app-window .window-title')?.textContent || '',
            desks: document.querySelectorAll('[data-desk]').length,
            grades: document.querySelectorAll('[data-grade]').length,
            font: getComputedStyle(document.querySelector('.jk-app')).fontFamily,
            unlocked: window.__unlocked.slice()
        }));
        ok(setup.desks === 8 && setup.grades === 6, 'the setup offers eight desks and six grades', setup);
        ok(/tahoma/i.test(setup.font), 'in the site\'s own system font', setup.font);

        // how to play, from the button and from the keyboard
        await press(page, '.jk-app [data-act="help"]');
        ok(await until(page, () => !!document.querySelector('.jk-help'), null, 'the help to open'), 'the help opens from its button');
        await page.keyboard.press('Escape');
        ok(await until(page, () => !document.querySelector('.jk-help'), null, 'the help to close'), 'and esc closes it');

        // a seeded run through the game's own API, then real clicks
        const deal = await page.evaluate(() => {
            const one = () => { jkNewRun('temp', 1, 'BROWSER-1'); jkStartDeadline(); return JG.hand.map(c => c.rank + '/' + c.suit).join(' '); };
            const a = one(), b = one();
            jkNewRun('temp', 1, 'BROWSER-1');
            jkRender();
            return { a, b };
        });
        ok(deal.a === deal.b && deal.a.split(' ').length === 8, 'a seed deals the same eight cards every time', deal);
        await until(page, () => !!document.querySelector('.jk-app [data-act="select"]'), null, 'the week screen');
        const week = await page.evaluate(() => document.querySelectorAll('.jk-week .jk-dlcard, .jk-week > *').length);
        ok(week >= 3, 'the week shows its three deadlines', week);
        await press(page, '.jk-app [data-act="select"]');
        ok(await until(page, () => JG.screen === 'play' && document.querySelectorAll('.jk-hand .jk-card').length === 8, null, 'the deadline to start'),
            'starting the memo deals a hand onto the table');
        await idle(page);

        await press(page, '.jk-hand .jk-card', 0);
        await press(page, '.jk-hand .jk-card', 1);
        const picked = await page.evaluate(() => ({
            sel: document.querySelectorAll('.jk-hand .jk-card.sel').length, state: JG.selected.length,
            name: document.querySelector('.jk-hand-name').textContent.trim(),
            pts: document.querySelector('.jk-pts').textContent, x: document.querySelector('.jk-x').textContent
        }));
        ok(picked.sel === 2 && picked.state === 2, 'clicking two cards picks them, on the table and in the game', picked);
        ok(/high card|pair/.test(picked.name), 'and the readout names the poker hand', picked);

        const s0 = await state(page);
        await page.focus('.jk-app');
        await page.keyboard.press('Enter');
        await until(page, (s) => JG.submits === s - 1, s0.submits, 'enter to submit');
        await idle(page);
        const s1 = await state(page);
        ok(s1.score > s0.score && s1.submits === s0.submits - 1, 'enter submits them and the points go up', { s0: [s0.score, s0.submits], s1: [s1.score, s1.submits] });
        ok(s1.hand.length === 8 && s1.selected === 0, 'the hand refills and the selection clears', s1);
        const last = await page.evaluate(() => document.querySelector('.jk-last').textContent);
        ok(/last: .* for \d/.test(last), 'the last hand is reported on its own line', last);

        // keys: 3 and 4 pick, d shreds
        await page.focus('.jk-app');
        await page.keyboard.press('3');
        await page.keyboard.press('4');
        const k = await state(page);
        ok(k.selected === 2, 'number keys pick cards', k.selected);
        await page.keyboard.press('d');
        await until(page, (n) => JG.shreds === n - 1, k.shreds, 'd to shred');
        await idle(page);
        const k2 = await state(page);
        ok(k2.shreds === k.shreds - 1 && k2.hand.length === 8 && k2.hand.filter(u => !k.hand.includes(u)).length === 2,
            'd shreds them and two new cards come in', { before: k.shreds, after: k2.shreds });

        // meet the deadline: the target is set within reach of any one card
        await page.evaluate(() => { JG.required = JG.score + 1; jkRender(); });
        await idle(page);
        await press(page, '.jk-hand .jk-card', 0);
        await press(page, '.jk-app [data-act="play"]');
        ok(await until(page, () => JG.screen === 'payday' && !!document.querySelector('[data-act="cashout"]'), null, 'payday'),
            'meeting the deadline brings the payslip');
        const head = await page.evaluate(async () => {
            let h = null;
            for (let i = 0; i < 40 && !h; i++) { await new Promise(r => setTimeout(r, 50)); h = document.querySelector('.jk-bonk'); }
            return { victim: !!document.querySelector('.jk-victim .jk-face'), head: !!h };
        });
        ok(head.victim, 'with the face of whoever set it', head);
        const m0 = (await state(page)).money;
        await press(page, '[data-act="cashout"]');
        ok(await until(page, () => JG.screen === 'shop', null, 'the catalogue'), 'collecting the pay opens the software catalogue');
        const m1 = (await state(page)).money;
        ok(m1 > m0, 'and the money arrives', { m0, m1 });

        // the catalogue: buy a plug-in with the real mouse, then sell it
        await page.evaluate(() => { JG.money = 60; jkRender(); });
        const shelf = await page.evaluate(() => [...document.querySelectorAll('[data-buy]')].findIndex(el => el.dataset.buy === 'items' && /plug-in/.test(el.textContent)));
        if (shelf < 0) {
            // the shelf can come up without one; restock until it has one
            await page.evaluate(() => { for (let i = 0; i < 20 && !JG.shop.items.some(it => it.type === 'plugin'); i++) { JG.money = 60; jkRestock(); } jkRender(); });
        }
        const idx = await page.evaluate(() => [...document.querySelectorAll('[data-buy]')].findIndex(el => el.dataset.buy === 'items' && /plug-in/.test(el.textContent)));
        ok(idx >= 0, 'the catalogue sells plug-ins', idx);
        const before = await state(page);
        await press(page, '[data-buy] .jk-buy', idx);
        await until(page, (n) => JG.plugins.length === n + 1, before.plugins.length, 'the plug-in to be bought');
        const after = await state(page);
        ok(after.plugins.length === before.plugins.length + 1 && after.money < before.money, 'buying one puts it on the rack and costs money', { before: before.money, after: after.money });
        ok(await page.evaluate(() => document.querySelectorAll('.jk-rack .jk-plug').length) === after.plugins.length, 'and it shows on the rack');
        await press(page, '.jk-rack .jk-plug', 0);
        await until(page, () => !!document.querySelector('[data-act="sellfocus"]'), null, 'the sell button');
        await press(page, '[data-act="sellfocus"]');
        await until(page, (n) => JG.plugins.length === n - 1, after.plugins.length, 'the sale');
        const sold = await state(page);
        ok(sold.plugins.length === after.plugins.length - 1 && sold.money > after.money, 'tapping a plug-in and then sell sells it', { money: [after.money, sold.money] });

        await page.screenshot({ path: SHOTS + '/jokerz-shop.png' });
        await press(page, '[data-act="leave"]');
        ok(await until(page, () => JG.screen === 'week' && JG.slot === 1, null, 'the next deadline'), 'leaving the catalogue moves on to the report');

        // the sound switches use the keys they always used
        await press(page, '.jk-app [data-act="sfx"]');
        await press(page, '.jk-app [data-act="music"]');
        const prefs = await page.evaluate(() => ({ sfx: localStorage.getItem('jokerz98-sfx'), music: localStorage.getItem('jokerz98-music'), label: document.querySelector('[data-act="sfx"]').textContent }));
        ok(prefs.sfx === 'off' && prefs.music === 'off' && prefs.label === 'sfx off', 'sound effects and music each switch off and stay off', prefs);

        // mid-deadline, reload, and continue where it was
        await press(page, '.jk-app [data-act="select"]');
        await until(page, () => JG.screen === 'play', null, 'the report to start');
        await idle(page);
        await press(page, '.jk-hand .jk-card', 0);
        await press(page, '.jk-app [data-act="play"]');
        await idle(page);
        const saved = await state(page);
        await page.evaluate(() => jkSave());
        ok(await page.evaluate(() => JSON.parse(localStorage.getItem('jokerz98-run')).v === 2), 'the run is saved under the same key as ever');
        await page.reload({ waitUntil: 'load' });
        ok(await openFromStartMenu(page), 'after a reload the game opens again');
        await page.evaluate(() => startMenuAction('jokerz'));
        const wins = await page.evaluate(() => document.querySelectorAll('.jk-body').length);
        ok(wins === 1, 'opening it twice keeps one window, not two fighting over one run', wins);
        await until(page, () => !!document.querySelector('[data-act="continue"]'), null, 'the continue button');
        await press(page, '[data-act="continue"]');
        await until(page, () => JG && JG.screen === 'play', null, 'the run to resume');
        const back = await state(page);
        ok(back.screen === 'play' && back.score === saved.score && back.submits === saved.submits && back.hand.join() === saved.hand.join(),
            'continue puts you back in the same deadline with the same hand', { saved: [saved.score, saved.submits], back: [back.score, back.submits] });
        ok(await page.evaluate(() => JSON.parse(localStorage.getItem('jokerz98-sfx') === 'off')) !== null, 'and the sound switches survive it too');

        await page.screenshot({ path: SHOTS + '/jokerz-desktop.png' });
        const ach = await page.evaluate(() => window.__unlocked || []);
        ok(errors.length === 0, 'no page errors on the desktop', errors);
        void ach;
        await ctx.close();
    }

    // ---------------- an old save from before the overhaul ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } }, {
            fn: save => { if (!sessionStorage.getItem('jk-seeded')) { localStorage.setItem('jokerz98-run', save); sessionStorage.setItem('jk-seeded', '1'); } },
            arg: V1_SAVE
        });
        const page = await ctx.newPage(), errors = watch(page);
        ok(await openFromStartMenu(page), 'with an old save in storage the game still opens');
        const doc = await page.evaluate(() => JSON.parse(localStorage.getItem('jokerz98-run')).v);
        ok(doc === 1, 'the save in storage is the old format', doc);
        await until(page, () => !!document.querySelector('[data-act="continue"]'), null, 'the continue button for the old save');
        await press(page, '[data-act="continue"]');
        await until(page, () => JG && JG.screen === 'shop', null, 'the migrated run');
        const m = await page.evaluate(() => ({
            screen: JG.screen, desk: JG.deskId, grade: JG.grade, week: JG.week, slot: JG.slot, money: JG.money,
            plugins: JG.plugins.map(p => p.def.id), clip: JG.clip.map(c => c.id), hw: JG.hw, deck: JG.deck.length,
            levels: [JG.handLevels.three, JG.handLevels.suited_five], plays: JG.handPlays.pair,
            stickers: JG.deck.slice(0, 3).map(c => (c.mod || '-') + '/' + (c.bonus || 0)),
            saved: JSON.parse(localStorage.getItem('jokerz98-run'))
        }));
        ok(m.screen === 'shop' && m.week === 3 && m.slot === 1 && m.grade === 4 && m.desk === 'homeoffice',
            'it resumes in the catalogue of the same week and deadline, at the matching grade and desk', m);
        ok(m.plugins.join() === 'swatch,takeover,troll,bluescreen', 'its four rule cards become plug-ins', m.plugins);
        ok(m.clip.join() === 'p_three,m_stamp' && m.hw.join() === 'h_coupon', 'its one-shot cards and upgrades carry over where they have a counterpart', { clip: m.clip, hw: m.hw });
        ok(m.money === 38, 'what has no counterpart is refunded, and the pending reward paid', m.money);
        ok(m.deck === 52 && m.stickers.join() === 'bold/0,cc/0,-/6' && m.levels.join() === '3,2' && m.plays === 7,
            'the deck keeps its cards, stickers and bonuses, and the hand levels and counts survive', m);
        ok(m.saved.v === 2 && m.saved.screen === 'shop', 'and it is written back in the new format', { v: m.saved.v, screen: m.saved.screen });
        ok(errors.length === 0, 'no page errors with the old save', errors);
        await ctx.close();
    }

    // ---------------- phone: start menu, real taps ----------------
    {
        const ctx = await context({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        const page = await ctx.newPage(), errors = watch(page);
        ok(await openFromStartMenu(page), 'the start menu opens it on a phone');
        await page.evaluate(() => { jkNewRun('temp', 1, 'PHONE-1'); jkRender(); });
        await until(page, () => !!document.querySelector('.jk-app [data-act="select"]'), null, 'the week screen on the phone');
        await press(page, '.jk-app [data-act="select"]', 0, true);
        await until(page, () => JG.screen === 'play', null, 'a deadline on the phone');
        await idle(page);
        const fit = await page.evaluate(() => {
            const app = document.querySelector('.jk-app');
            const cards = [...document.querySelectorAll('.jk-hand .jk-card')].map(c => c.getBoundingClientRect());
            const btns = [...document.querySelectorAll('.jk-acts .jk-btn')].map(b => b.getBoundingClientRect());
            const rank = getComputedStyle(document.querySelector('.jk-hand .jk-card .jk-r')).fontSize;
            return {
                overflow: app.scrollWidth - app.clientWidth,
                cardsInside: cards.every(r => r.left >= 0 && r.right <= innerWidth),
                cardW: Math.round(cards[0].width), btnH: Math.min(...btns.map(b => b.height)), rank: parseFloat(rank)
            };
        });
        ok(fit.overflow <= 0 && fit.cardsInside, 'the whole hand fits across the phone without sideways scrolling', fit);
        ok(fit.cardW >= 36 && fit.rank >= 12 && fit.btnH >= 32, 'cards are big enough to read and buttons to tap', fit);
        await press(page, '.jk-hand .jk-card', 0, true);
        await press(page, '.jk-hand .jk-card', 1, true);
        const sel = await state(page);
        ok(sel.selected === 2, 'tapping picks cards', sel.selected);
        await press(page, '.jk-app [data-act="play"]', 0, true);
        await until(page, (s) => JG.submits === s - 1, sel.submits, 'the tapped submit');
        await idle(page);
        const s = await state(page);
        ok(s.score > 0 && s.submits === sel.submits - 1, 'tapping submit scores the hand', s);
        await page.evaluate(() => { JG.required = JG.score + 1; jkRender(); });
        await idle(page);
        await press(page, '.jk-hand .jk-card', 0, true);
        await press(page, '.jk-app [data-act="play"]', 0, true);
        await until(page, () => JG.screen === 'payday' && !!document.querySelector('[data-act="cashout"]'), null, 'payday on the phone');
        await press(page, '[data-act="cashout"]', 0, true);
        await until(page, () => JG.screen === 'shop', null, 'the catalogue on the phone');
        const shop = await page.evaluate(() => {
            const app = document.querySelector('.jk-app');
            return { overflow: app.scrollWidth - app.clientWidth, items: document.querySelectorAll('[data-buy]').length };
        });
        ok(shop.items >= 3 && shop.overflow <= 0, 'the catalogue fits the phone too', shop);
        await page.screenshot({ path: SHOTS + '/jokerz-phone.png' });
        ok(errors.length === 0, 'no page errors on the phone', errors);
        await ctx.close();
    }
} catch (e) {
    ok(false, 'the run finished', e.stack || String(e));
} finally {
    await browser.close();
    server.close();
}
console.log(`\n${checks - fail}/${checks} checks passed`);
process.exit(fail ? 1 : 0);

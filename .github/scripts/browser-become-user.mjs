// browser-become-user.mjs - become user played in a real browser: opened from
// the start menu, chapter 1 read and decided with the keyboard, the timer
// that waits for its question, stops for a pause and runs out into the
// timeout branch, timing switched off and remembered, an inspect scene
// clicked with the mouse, a key sequence with a slip, a chapter card, the save
// continuing after a reload, a save from before the overhaul carrying on,
// chapter select, an ending, and a phone played with real taps.
// Takes SITE_URL, or serves the checkout itself. Nothing leaves the machine.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
let server = null, BASE = process.env.SITE_URL ? process.env.SITE_URL.replace(/\/(index\.html)?$/, '') : '';
if (!BASE) {
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
    server = http.createServer((req, res) => {
        let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
        if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
        if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
        fs.createReadStream(f).pipe(res);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    BASE = 'http://127.0.0.1:' + server.address().port;
}
const SHOTS = path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });

let checks = 0, fail = 0;
const ok = (c, m, d) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (c || d === undefined ? '' : '\n        ' + JSON.stringify(d))); if (!c) fail++; };
const T0 = Date.now();

const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-audio-output'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });

async function context(opts) {
    const ctx = await browser.newContext(opts);
    const host = new URL(BASE).host;
    await ctx.route('**/*', r => {
        const u = r.request().url();
        return new URL(u).host === host || u.startsWith('data:') || u.startsWith('blob:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (_) { /* blocked storage */ }
    });
    return ctx;
}
function watch(page) {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text()); });
    return errors;
}
async function desktop(page) {
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof startMenuAction === 'function');
    await page.evaluate(() => document.getElementById('boot-screen')?.remove());
}
const st = page => page.evaluate(() => window.BU_ENGINE ? BU_ENGINE.state() : null);
// a bounded wait on the game's own state that says what it saw when it gives up
async function until(page, fn, arg, what, ms = 8000) {
    try {
        await page.waitForFunction(([src, a]) => { const s = window.BU_ENGINE && BU_ENGINE.state(); return !!s && new Function('s', 'a', 'return (' + src + ')(s, a)')(s, a); }, [fn.toString(), arg], { timeout: ms });
        return true;
    } catch (e) {
        const s = await st(page).catch(() => null);
        ok(false, 'waited for ' + what, s && { screen: s.screen, phase: s.phase, node: s.node, typed: s.typed, timer: s.timer, paused: s.paused, note: s.note });
        return false;
    }
}
// a few real frames go by (the game's clock moves in animation frames)
const frames = (page, n = 12) => page.evaluate(n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
async function openGame(page) {
    await page.evaluate(() => startMenuAction('becomeuser'));
    await page.waitForSelector('.bu-body .bu-menu .bu-primary', { timeout: 15000 });
    // the stylesheet arrives with the game: the window shows once it has
    await page.waitForFunction(() => { const w = document.querySelector('.bu-window'); return w && w.style.visibility !== 'hidden' && getComputedStyle(document.querySelector('.bu-body')).backgroundColor === 'rgb(192, 192, 192)'; }, null, { timeout: 10000 });
}
// the trophies the game hands out, as it hands them out
const spyTrophies = page => page.evaluate(() => {
    window.__unlocked = [];
    const real = window.unlockAchievement;
    window.unlockAchievement = id => { window.__unlocked.push(id); return real ? real(id) : undefined; };
});
async function typedOut(page, what) { return until(page, s => s.typed && (!s.timer || s.timer.off || s.timer.running), null, what + ' typed out'); }

try {
    // ---------------- desktop ----------------
    {
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage(), errors = watch(page);
        await desktop(page);
        await spyTrophies(page);
        await openGame(page);

        // the menu: one clear start, readable type, nothing under the taskbar
        const menu = await page.evaluate(() => {
            const win = document.querySelector('.bu-window').getBoundingClientRect();
            const bar = document.getElementById('taskbar').getBoundingClientRect();
            const p = document.querySelector('.bu-pitch');
            const prim = [...document.querySelectorAll('.bu-menu .bu-primary')];
            return {
                bottom: win.bottom, barTop: bar.top, primaries: prim.length, label: prim[0] && prim[0].textContent.trim(),
                pitchPx: parseFloat(getComputedStyle(p).fontSize), blurbPx: parseFloat(getComputedStyle(document.querySelector('.bu-cast-blurb')).fontSize),
                cards: document.querySelectorAll('.bu-cast-card canvas.bu-portrait').length, cont: !!document.querySelector('[data-act="continue"]')
            };
        });
        ok(menu.primaries === 1 && /^start the story/.test(menu.label), 'the menu has one primary button, start the story', menu);
        ok(!menu.cont, 'no continue on a first visit', menu);
        ok(menu.pitchPx >= 15 && menu.blurbPx >= 13, 'the pitch and the cast read at a real size', menu);
        ok(menu.cards === 3, 'three cast cards with portraits drawn in code', menu);
        ok(menu.bottom <= menu.barTop + 1, 'the window ends above the taskbar', menu);
        await page.screenshot({ path: path.join(SHOTS, 'become-user-menu.png') });

        // enter starts the story; space moves it on
        await page.keyboard.press('Enter');
        await until(page, s => s.screen === 'play' && s.node === 'c1.open', null, 'chapter 1 to open');
        ok(await page.locator('.bu-card').isVisible(), 'the chapter title card is up');
        for (let i = 0; i < 8; i++) {
            const s = await st(page);
            if (s.phase === 'choice') break;
            await typedOut(page, s.node);
            await page.keyboard.press('Space');
            await until(page, (s, a) => s.node !== a, s.node, 'space to leave ' + s.node);
        }
        let s = await st(page);
        ok(s.node === 'c1.first' && s.choices.length === 3, 'three lines with the space bar, then the first choice', s.node);

        // the clock waits until the question has been written out
        await page.evaluate(() => BU_ENGINE.goto('c1.first'));
        s = await st(page);
        ok(!s.typed && s.timer && !s.timer.running && s.timer.left === s.timer.duration, 'the timer holds while the question types', s.timer);
        ok(/waits/.test(await page.locator('.bu-timer-s').textContent()), 'and the dialog says so');
        await typedOut(page, 'the question');
        await frames(page, 6);
        const shown = await page.evaluate(() => ({ txt: document.querySelector('.bu-timer-s').textContent, w: parseFloat(document.querySelector('.bu-timer-bar i').style.width) }));
        ok(/^\d+ s$/.test(shown.txt) && shown.w > 50 && shown.w <= 100, 'the timer shows seconds and a bar inside the choice', shown);
        const choiceBox = await page.evaluate(() => { const r = document.querySelector('.bu-choice').getBoundingClientRect(); return { h: r.height, fs: parseFloat(getComputedStyle(document.querySelector('.bu-choice')).fontSize) }; });
        ok(choiceBox.h >= 40 && choiceBox.fs >= 14, 'choices are big buttons with readable text', choiceBox);

        // a pause stops it dead
        await page.keyboard.press('Escape');
        await until(page, s => s.paused === 'pause', null, 'escape to pause');
        ok(await page.locator('.bu-over .bu-dlg').isVisible() && await page.locator('.bu-window').isVisible(), 'escape pauses inside the game and leaves the window open');
        const held = (await st(page)).timer.left;
        await frames(page, 20);
        ok((await st(page)).timer.left === held, 'the timer does not move while paused', { held, now: (await st(page)).timer.left });
        await page.keyboard.press('Escape');
        await until(page, s => !s.paused, null, 'escape to resume');
        await until(page, (s, a) => s.timer.left < a, held, 'the timer to run again after resume');

        // arrows and enter pick an option
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.i === '1'), 'arrow keys walk the choices');
        await page.keyboard.press('Enter');
        await until(page, s => s.node === 'c1.watched', null, 'enter to pick "say nothing"');
        s = await st(page);
        ok(s.flags.watched === true && s.stats.awake === 1, 'the pick set its flag and stat', { flags: s.flags, stats: s.stats });
        ok(JSON.parse(await page.evaluate(() => localStorage.getItem('becomeuser-run-v1'))).node === 'c1.watched', 'the run saved itself under its old key');

        // nobody answers: the timeout branch, and the game says what happened
        await page.evaluate(() => { BU_ENGINE.speed(25); BU_ENGINE.goto('c1.first'); });
        await until(page, s => s.node === 'c1.watched', null, 'the timer to run out into the timeout branch');
        s = await st(page);
        ok(/no answer/.test(s.note) && /no answer/.test(await page.locator('.bu-note').textContent()), 'a timeout is announced', s.note);
        await page.evaluate(() => BU_ENGINE.speed(1));

        // timing off from the pause dialog: no clock at all, and it is remembered
        await page.evaluate(() => BU_ENGINE.goto('c1.first'));
        await page.keyboard.press('p');
        await until(page, s => s.paused === 'pause', null, 'p to pause');
        await page.locator('.bu-over [data-act="timer"][data-v="off"]').click();
        await until(page, s => s.prefs.timer === 'off', null, 'the timer setting to switch off');
        ok(await page.evaluate(() => JSON.parse(localStorage.getItem('becomeuser-prefs-v1')).timer) === 'off', 'timing off is stored');
        await page.locator('.bu-over .bu-primary').click();
        s = await st(page);
        ok(s.timer.off && await page.locator('.bu-timer-off').isVisible(), 'the question in front of you loses its clock', s.timer);
        await page.evaluate(() => BU_ENGINE.speed(25));
        await frames(page, 30);
        ok((await st(page)).node === 'c1.first', 'and never runs out');
        await page.evaluate(() => BU_ENGINE.speed(1));

        // an inspect scene with the real mouse; move on waits for enough finds
        await page.evaluate(() => BU_ENGINE.goto('c1.look', { flags: { readLetter: true } }));
        await typedOut(page, 'the inspect prompt');
        s = await st(page);
        ok(s.phase === 'inspect' && await page.locator('[data-act="done"]').isDisabled(), 'move on is disabled before anything is found', s.inspect);
        const spot = s.inspect.spots[0];
        const at = await page.evaluate(([x, y]) => { const r = document.querySelector('.bu-canvas').getBoundingClientRect(); return { x: r.left + x * r.width / 640, y: r.top + y * r.height / 360 }; }, [spot.x, spot.y]);
        await page.mouse.click(at.x, at.y);
        await until(page, s => s.inspect.found.length === 1, null, 'a click on the first ring to find it');
        ok(/no target/.test(await page.locator('.bu-found').textContent()), 'the find is read out under the scene');
        await page.keyboard.press('2');
        await until(page, s => s.inspect.found.length === 2, null, 'key 2 to find the second');
        ok(!(await page.locator('[data-act="done"]').isDisabled()), 'move on opens once enough is found');
        await page.screenshot({ path: path.join(SHOTS, 'become-user-inspect.png') });
        await page.keyboard.press('Enter');
        await until(page, s => s.node === 'c1.close', null, 'enter to move on');

        // the key sequence: a slip costs time, the right keys get through
        await page.evaluate(() => { localStorage.setItem('becomeuser-prefs-v1', JSON.stringify({ timer: 'normal', sound: false, text: 'typed' })); });
        await page.keyboard.press('Escape');
        await page.locator('.bu-over [data-act="timer"][data-v="normal"]').click();
        await page.keyboard.press('Escape');
        await page.evaluate(() => BU_ENGINE.goto('c2.qte'));
        await typedOut(page, 'the key sequence');
        const before = (await st(page)).timer.left;
        await page.keyboard.press('ArrowRight');
        s = await st(page);
        ok(s.qte.wrong === 1 && s.qte.at === 0 && s.timer.left <= before - 600, 'a wrong key costs time and nothing else', { before, s: s.timer, q: s.qte });
        for (const k of s.qte.keys) await page.keyboard.press(k);
        await until(page, s => s.node === 'c2.recovered', null, 'the right keys to recover the sector');

        // the end of chapter 1: card, flowchart, the trophy, the save moved to chapter 2
        await page.evaluate(() => BU_ENGINE.goto('c1.first'));
        await typedOut(page, 'the first choice');
        await page.keyboard.press('1');
        await until(page, s => s.node === 'c1.helped', null, 'key 1 to help');
        await page.evaluate(() => { const s = BU_ENGINE.state(); BU_ENGINE.goto('c1.end', { flags: s.flags, stats: s.stats, path: s.path, picks: s.picks }); });
        await until(page, s => s.screen === 'chapterEnd', null, 'the chapter card');
        const card = await page.evaluate(() => ({
            took: [...document.querySelectorAll('.bu-flowopt.took')].map(e => e.textContent),
            next: document.querySelector('.bu-primary').textContent, save: JSON.parse(localStorage.getItem('becomeuser-run-v1')),
            meta: JSON.parse(localStorage.getItem('becomeuser-meta-v1')), unlocked: window.__unlocked
        }));
        ok(card.took.some(t => /writing a letter/.test(t)), 'the flowchart marks the choice that was taken', card.took);
        ok(/chapter 2/.test(card.next), 'the card offers chapter 2', card.next);
        ok(card.save.node === 'c2.open' && card.save.chapter === 'c2' && card.meta.reached.c2 && card.meta.chapters.c1, 'the save and the chapter list move on to chapter 2', { save: card.save.node, meta: card.meta.reached });
        ok(card.unlocked.includes('become_user'), 'finishing chapter 1 unlocks still running', card.unlocked);
        await page.screenshot({ path: path.join(SHOTS, 'become-user-chapter.png') });

        // a reload: continue says where you are and takes you there
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => typeof startMenuAction === 'function');
        await page.evaluate(() => document.getElementById('boot-screen')?.remove());
        await spyTrophies(page);
        await openGame(page);
        const cont = await page.locator('.bu-menu .bu-primary').textContent();
        ok(/continue/.test(cont) && /chapter 2/.test(cont), 'after a reload the menu leads with continue, chapter 2', cont);
        ok(await page.evaluate(() => BU_ENGINE.prefs().timer) === 'normal', 'the timer setting came back from storage');
        await page.locator('.bu-menu .bu-primary').click();
        await until(page, s => s.node === 'c2.open' && s.chapter === 'c2', null, 'continue to open chapter 2');
        s = await st(page);
        ok(s.flags.helped === undefined && s.stats.trust === 6, 'the run carried its stats into chapter 2', s.stats);

        // a save from before the overhaul (no picks, no reached list) carries on.
        // the window saves the run as it closes, so the old one goes in after
        await page.locator('.bu-window button[title="close"]').first().click();
        await page.waitForFunction(() => !document.querySelector('.bu-window'), null, { timeout: 5000 });
        await page.evaluate(() => {
            localStorage.setItem('becomeuser-run-v1', JSON.stringify({ node: 'c3.idea', flags: { readLetter: true, sawBuddy: true }, stats: { awake: 4, trust: 7, suspicion: 2 }, chapter: 'c3', path: ['c1.open', 'c1.first', 'c2.open', 'c3.open'] }));
            localStorage.setItem('becomeuser-meta-v1', JSON.stringify({ endings: [], chapters: { c1: true, c2: true }, choices: { 'c1.first': true }, runs: 0 }));
        });
        await openGame(page);
        await page.locator('.bu-menu .bu-primary').click();
        await until(page, s => s.node === 'c3.idea', null, 'an old save to continue at its scene');
        s = await st(page);
        ok(s.stats.awake === 4 && s.stats.trust === 7 && s.flags.sawBuddy && s.chapter === 'c3', 'an old save keeps its flags and stats', { stats: s.stats, flags: s.flags });

        // chapter select: what you reached is open, what you did not is not
        await page.keyboard.press('Escape');
        await page.locator('.bu-over [data-act="quit"]').click();
        await page.locator('[data-act="chapters"]').click();
        const chs = await page.evaluate(() => [...document.querySelectorAll('.bu-chcard')].map(b => b.disabled ? 0 : 1).join(''));
        ok(chs === '111000000', 'chapters 1-3 open from an old save, 4-9 locked', chs);
        await page.locator('.bu-chcard[data-ch="c2"]').click();
        // a run is in progress, so the desktop asks first
        await page.locator('button', { hasText: 'play it' }).click({ timeout: 5000 });
        await until(page, s => s.node === 'c2.open', null, 'chapter 2 from the list');

        // an ending: the trophy, the endings list
        await page.evaluate(() => BU_ENGINE.goto('c9.ending', { flags: { betrayed: false, saveScrn: true } }));
        await until(page, s => s.screen === 'ending', null, 'an ending');
        s = await st(page);
        const end = await page.evaluate(() => ({ t: document.querySelector('.bu-endtitle').textContent, meta: JSON.parse(localStorage.getItem('becomeuser-meta-v1')), save: localStorage.getItem('becomeuser-run-v1'), unlocked: window.__unlocked }));
        ok(end.t.length > 2 && end.meta.endings.includes(s.ending) && end.meta.runs === 1 && end.save === null, 'the ending is recorded and the run cleared', end);
        ok(end.unlocked.includes('become_user_end'), 'an ending unlocks y2k compliant', end.unlocked);
        await page.screenshot({ path: path.join(SHOTS, 'become-user-ending.png') });

        ok(errors.length === 0, 'desktop: no page errors', errors);
        await ctx.close();
    }

    // ---------------- phone ----------------
    {
        const ctx = await context({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        const page = await ctx.newPage(), errors = watch(page);
        await desktop(page);
        await openGame(page);
        const fit = await page.evaluate(() => {
            const b = document.querySelector('.bu-body'), w = document.querySelector('.bu-window').getBoundingClientRect();
            const bar = document.getElementById('taskbar').getBoundingClientRect();
            return { sw: b.scrollWidth, cw: b.clientWidth, left: w.left, right: w.right, bottom: w.bottom, barTop: bar.top };
        });
        ok(fit.sw <= fit.cw + 1 && fit.left >= 0 && fit.right <= 391, 'the menu fits the phone width', fit);
        ok(fit.bottom <= fit.barTop + 1, 'and stops at the taskbar', fit);
        await page.screenshot({ path: path.join(SHOTS, 'become-user-phone-menu.png') });
        const start = page.locator('.bu-menu .bu-primary');
        await start.scrollIntoViewIfNeeded();
        await start.tap();
        await until(page, s => s.node === 'c1.open', null, 'a tap to start');
        await typedOut(page, 'the first line');
        await page.locator('[data-act="next"]').tap();
        await until(page, s => s.node === 'c1.count', null, 'a tap on next');

        await page.evaluate(() => BU_ENGINE.goto('c1.first'));
        await typedOut(page, 'the question');
        const lay = await page.evaluate(() => {
            const bar = document.getElementById('taskbar').getBoundingClientRect();
            const sc = document.querySelector('.bu-scene').getBoundingClientRect();
            return {
                barTop: bar.top, scene: sc.width,
                choices: [...document.querySelectorAll('.bu-choice')].map(b => { const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; }),
                timer: document.querySelector('.bu-timer').getBoundingClientRect().bottom
            };
        });
        ok(lay.scene >= 340, 'the scene runs the width of the phone', lay.scene);
        ok(lay.choices.every(c => c.h >= 44 && c.bottom <= lay.barTop) && lay.timer <= lay.barTop, 'the timer and every choice sit on screen, finger sized', lay);
        await page.screenshot({ path: path.join(SHOTS, 'become-user-phone-choice.png') });
        const third = page.locator('.bu-choice[data-i="2"]');
        await third.tap();
        await until(page, s => s.node === 'c1.read', null, 'a tap on a choice');

        // a finger on an inspect ring: re-measured right before the tap
        await page.evaluate(() => BU_ENGINE.goto('c1.look'));
        await typedOut(page, 'the inspect prompt');
        const sp = (await st(page)).inspect.spots[1];
        const pt = await page.evaluate(([x, y]) => { const r = document.querySelector('.bu-canvas').getBoundingClientRect(); return { x: r.left + x * r.width / 640, y: r.top + y * r.height / 360 }; }, [sp.x, sp.y]);
        await page.touchscreen.tap(pt.x + 6, pt.y + 6);
        await until(page, s => s.inspect.found.includes(1), null, 'a tap near the second ring to find it');

        // the key sequence by touch
        await page.evaluate(() => BU_ENGINE.goto('c2.qte'));
        await typedOut(page, 'the key sequence');
        const keys = (await st(page)).qte.keys;
        for (const k of keys) await page.locator(`.bu-qbtn[data-k="${k}"]`).tap();
        await until(page, s => s.node === 'c2.recovered', null, 'the on-screen keys to get through');

        // the pause button on the hud
        await page.evaluate(() => BU_ENGINE.goto('c1.first'));
        await page.locator('.bu-hud [data-act="pause"]').tap();
        await until(page, s => s.paused === 'pause', null, 'the pause button');
        const pop = await page.evaluate(() => { const r = document.querySelector('.bu-over .bu-dlg').getBoundingClientRect(); return { l: r.left, r: r.right }; });
        ok(pop.l >= 0 && pop.r <= 390, 'the pause dialog fits the phone', pop);
        await page.screenshot({ path: path.join(SHOTS, 'become-user-phone-pause.png') });

        ok(errors.length === 0, 'phone: no page errors', errors);
        await ctx.close();
    }
} catch (e) {
    ok(false, 'the run threw', String(e && e.stack || e));
} finally {
    await browser.close();
    if (server) server.close();
}

console.log(`\n${checks - fail}/${checks} become user checks passed in ${((Date.now() - T0) / 1000).toFixed(1)} s`);
process.exit(fail ? 1 : 0);

// ===================================================================
// browser-casino.mjs — poker 98 and 21 98 played in a real browser
//
//   poker     none of it in the first load; the start menu opens it in a
//             desktop window over the lounge (3d, or the flat picture when
//             the browser has no webgl); the lesson clicked through to the
//             end; a seeded cash table played with clicks and keys, a reload
//             and the hand picked up again; the bots to the end of a
//             tournament; the four seated, talking, the captain's beads
//   21        the lesson clicked through; chips and a bet, hit / stand /
//             double by hand; the count DOT says is the shoe's count; the
//             bankroll survives a reload
//   phone     390x844 for both: the table and the panel fit, taps play
//   online    two tabs in 'local' mode through the lobby, for each game: one
//             table on both, the guest sees only its own cards, real moves on
//             both, a forged move changes nothing, a guest who walks out
//             becomes a bot and gets the seat back
//
//   node .github/scripts/browser-casino.mjs
//   CZ_ONLY=poker,21,phone,online node .github/scripts/browser-casino.mjs
// ===================================================================
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.CZ_SHOTS || path.join(ROOT, '.ci-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const ONLY = (process.env.CZ_ONLY || '').split(',').filter(Boolean);
const part = n => !ONLY.length || ONLY.includes(n);

let failures = 0, checks = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg + (detail !== undefined ? '  (' + detail + ')' : ''));
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'text/xml', '.webmanifest': 'application/json', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not here'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(+process.env.CZ_PORT || 0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

// a gpu when there is one (a mac), swiftshader or the flat picture when not (ci)
const GPU = process.platform === 'darwin' && process.env.CZ_GPU !== '0' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];
const browser = await chromium.launch({ args: ['--mute-audio', ...GPU], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
const errors = [];
function watch(p, label) {
    p.on('pageerror', e => errors.push(label + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(label + ' console: ' + m.text()); });
    p.on('frameattached', () => { });
}
async function context(opts, name) {
    // software gl pays for every pixel: half the resolution took a third off the 21 section on slow cores.
    // the scene, the models and the page's layout are the same, and the phones below keep their own scale
    const ctx = await browser.newContext({ deviceScaleFactor: GPU.length ? 1 : 0.5, ...opts });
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
            localStorage.setItem('screensaver', 'none');
            if (who && !localStorage.getItem('mrhakan98-netplay-profile')) localStorage.setItem('mrhakan98-netplay-profile', JSON.stringify({ id: who + Math.random().toString(36).slice(2, 8), name: who, avatar: null }));
        } catch (e) { }
    }, name || null);
    return ctx;
}
const ACH = () => { window.__ach = []; const o = window.unlockAchievement; window.unlockAchievement = (id, opts) => { window.__ach.push(id); return o ? o(id, opts) : null; }; };
async function open(ctx, label, query) {
    const p = await ctx.newPage();
    watch(p, label || 'page');
    await p.goto(BASE + '/' + (query || ''), { waitUntil: 'load' });
    await p.waitForFunction(() => typeof startMenuAction === 'function');
    await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    await p.evaluate(ACH);
    return p;
}
const GAMES = {
    poker: { E: 'POKER_ENGINE', W: '.pk-window', start: 'startPoker', title: /poker 98/ },
    twentyone: { E: 'TWENTYONE_ENGINE', W: '.tw-window', start: 'startTwentyOne', title: /21 98/ }
};
// how long a wait that includes loading a lounge (three.js, the room, the rigged regulars) may take.
// These waits ask whether it happens at all, not how fast: on most CI runners a lounge is up in a few
// seconds, but some runners run this whole script at half speed, where two lounges loading at once
// (the online sections) took 30-50 s and a 20-30 s bound failed. They return as soon as it is there.
const LOAD_MS = 90000;
// the picture is up: 3d or flat, with its first frames drawn
const pictureUp = (p, E) => p.waitForFunction(e => { const v = window[e] && window[e].stage(); return v && v.stats().frames > 3; }, E, { timeout: LOAD_MS }).then(() => true, () => false);
const evN = (p, E) => p.evaluate(e => (window[e].state() ? window[e].state().evN : -1), E);
const waitEv = (p, E, n, ms) => p.waitForFunction(([e, x]) => window[e].state() && window[e].state().evN > x, [E, n], { timeout: ms || 10000 }).then(() => true, () => false);
// press a button in the window: wait for it, measure it again, then press
async function press(p, sel, tap) {
    const b = p.locator(sel).first();
    await b.waitFor({ state: 'visible', timeout: 10000 });
    await b.scrollIntoViewIfNeeded().catch(() => { });
    if (tap) await b.tap(); else await b.click();
}
// the lesson to its end: next when it talks, the lit button when it asks
async function lessonThrough(p, G, tap) {
    const { E, W } = G;
    let clicks = 0, moves = 0;
    for (let k = 0; k < 160; k++) {
        const step = await p.evaluate(e => window[e].lessonStep(), E);
        if (step < 0) break;
        const what = await p.evaluate(w => {
            const n = document.querySelector(w + ' .cz-lesson [data-a="lnext"]');
            if (n && n.offsetParent) return 'next';
            const h = document.querySelector(w + ' .cz-panel .cz-hint:not([disabled])');
            if (h) return 'hint';
            return '';
        }, W);
        if (what === 'next') { await press(p, W + ' .cz-lesson [data-a="lnext"]', tap); clicks++; }
        else if (what === 'hint') { await press(p, W + ' .cz-panel .cz-hint:not([disabled])', tap); moves++; }
        else await p.waitForTimeout(120);
    }
    return { clicks, moves, step: await p.evaluate(e => window[e].lessonStep(), E) };
}
async function frameTimes(p, E) {
    return p.evaluate(e => window[e].stage().stats(), E);
}
const timings = {};

try {
    // ===================================================================
    if (part('poker')) {
        section('poker 98, solo');
        const G = GAMES.poker, { E, W } = G;
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const p = await open(ctx, 'poker');
        expect(await p.evaluate(() => typeof window.startPoker !== 'function' && !window.PK_SIM && !window.CASINO), 'nothing of the casino in the first load');
        await p.evaluate(() => { localStorage.removeItem('mrhakan98-poker-stats'); localStorage.removeItem('mrhakan98-poker-save'); startMenuAction('poker'); });
        await p.waitForSelector(W + ' .cz-dlg [data-a="cash"]', { timeout: 20000 });
        const title = await p.locator(W + ' .app-window-title').first().textContent();
        expect(G.title.test(title), 'the start menu opens poker 98 in a desktop window', title.trim());
        expect(await pictureUp(p, E), 'the lounge is drawn', JSON.stringify(await frameTimes(p, E)).slice(0, 120));
        const mode = await p.evaluate(e => window[e].table().mode, E);
        const crew = await p.evaluate(() => [...document.querySelectorAll('.pk-window .cz-crew b')].map(b => b.textContent));
        expect(crew.length === 4 && /old cap reed/i.test(crew[0]) && /dot-98/i.test(crew[1]) && /^patron$/i.test(crew[2]) && /crazy joe/i.test(crew[3]), 'the menu introduces the four', crew.join(', '));
        await p.screenshot({ path: SHOTS + '/cz-poker-menu.png' });

        // the lesson, by hand
        await press(p, W + ' .cz-dlg [data-a="lesson"]');
        await p.waitForSelector(W + ' .cz-lesson', { timeout: 15000 });
        await p.evaluate(e => window[e].ff(10), E);
        await p.screenshot({ path: SHOTS + '/cz-poker-lesson.png' });
        const les = await lessonThrough(p, G);
        expect(les.step === -1 && les.clicks >= 6 && les.moves >= 3, 'the lesson clicked through to the end: words and real moves', JSON.stringify(les));
        expect((await p.evaluate(() => window.__ach)).includes('poker_lesson'), 'and unlocks poker_lesson');
        await p.waitForSelector(W + ' .cz-dlg [data-a="cash"]', { timeout: 10000 });

        // a seeded cash table: buttons and keys
        await p.evaluate(e => { window[e].startSolo({ mode: 'cash', opps: 4, seed: 4242 }); window[e].ff(10); }, E);
        const seated = await p.evaluate(e => window[e].state().seats.map(s => s.char || s.id).join(), E);
        expect(seated === 'me,reed,dot98,patron,crazyjoe', 'you and the four regulars sit down', seated);
        // every regular listed in games/casino/models/manifest.json wears that rigged model and answers to its
        // eight clips; the rest sit as the stand-ins drawn in code (the flat picture, with no WebGL, has no models)
        if (await p.evaluate(e => window[e].stage().stats().mode, E) === '3d') {
            const listed = Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'games/casino/models/manifest.json'), 'utf8')));
            const cast = ['reed', 'dot98', 'patron', 'crazyjoe'], drawn = cast.filter(k => !listed.includes(k));
            const wore = await p.waitForFunction(ks => { const c = window[ks.e].stage().clips(); return ks.listed.every(k => c[k] && c[k].model); }, { e: E, listed }, { timeout: LOAD_MS }).then(() => true, () => false);
            const worn = await p.evaluate(e => ({ c: window[e].stage().clips(), s: window[e].stage().stats() }), E);
            expect(wore && listed.every(k => worn.c[k].anims === 8) && !worn.s.modelErrors.length && drawn.every(k => worn.c[k] && !worn.c[k].model),
                'the ones in the manifest wear their rigged models, eight clips each; the rest are drawn',
                JSON.stringify({ listed, drawn, c: worn.c, errors: worn.s.modelErrors }).slice(0, 260));
        }
        // every move called out over the mover's plate, and the next turn held back while it is up
        await p.evaluate(w => {
            const P = window.__pace = { calls: [], lit: [], plates: [] };
            const hud = document.querySelector(w + ' .cz-hud');
            new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('cz-call')) P.calls.push({ t: performance.now(), text: n.textContent, lit: !!hud.querySelector('.cz-plate.cz-turn') }); }).observe(hud, { childList: true });
            let was = null;
            // whose plate is lit, and how big it is at that moment
            const size = el => { const r = el.getBoundingClientRect(), s = document.querySelector(w + ' .cz-stage').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), sw: Math.round(s.width), text: el.textContent.trim().slice(0, 30) }; };
            const look = () => { const on = hud.querySelector('.cz-plate.cz-turn'); if (on && !was) P.lit.push(performance.now()); if (on && on !== was) P.plates.push(size(on)); was = on; if (hud.isConnected) requestAnimationFrame(look); };
            look();
        }, W);
        const did = { fold: 0, check: 0, call: 0, raise: 0, keys: 0 };
        for (let k = 0; k < 120 && (did.check + did.call < 3 || did.raise < 1 || did.keys < 1); k++) {
            // (a software-gl runner can take 30 s between my turns, the rest of a hand i folded played out)
            const mine = await p.waitForFunction(e => { const g = window[e].game(); return g && !g.pending && window[e].legal(); }, E, { timeout: 60000 }).then(() => true, () => false);
            if (!mine) break;
            const L = await p.evaluate(e => window[e].legal(), E);
            const b = await evN(p, E);
            if (did.keys < 1 && (L.check || L.call)) {
                await p.locator(W + ' .cz-stage').click({ position: { x: 20, y: 60 } });
                await p.keyboard.press('c');
                if (await waitEv(p, E, b, 3000)) { did.keys++; continue; }
            }
            if (did.raise < 1 && L.raise) { await press(p, W + ' [data-a="r-pot"]'); await press(p, W + ' [data-a="raise"]'); if (await waitEv(p, E, b)) did.raise++; continue; }
            const t = L.check ? 'check' : L.call <= 40 ? 'call' : 'fold';
            await press(p, W + ` [data-a="${t}"]`);
            if (await waitEv(p, E, b)) did[t]++;
        }
        expect(did.check + did.call >= 3 && did.raise >= 1 && did.keys >= 1, 'moves made with the buttons and with the keys', JSON.stringify(did));
        {
            // a bot's move is held 1500 ms (at ff 10: 150) before anyone's turn lights up
            const P = await p.evaluate(() => window.__pace);
            const bots = P.calls.filter(c => !/^you/.test(c.text));
            const gaps = bots.map(c => { const n = P.lit.find(t => t > c.t); return n ? Math.round(n - c.t) : null; }).filter(g => g !== null);
            expect(bots.length >= 3 && P.calls.some(c => /^you/.test(c.text)) && P.calls.every(c => !c.lit) && gaps.length >= 2 && gaps.every(g => g >= 140),
                'each move is called out over the mover, and the next turn waits until it has been seen',
                JSON.stringify({ calls: P.calls.length, bots: bots.slice(0, 3).map(c => c.text), litDuring: P.calls.filter(c => c.lit).length, gaps: gaps.slice(0, 8) }));
        }
        // every bubble said since the table opened, not just the ones still up
        const talk = await p.evaluate(e => window[e].table().said || 0, E);
        expect(talk > 0, 'the table talks back', talk);
        // whose turn it is lights their name plate: still a plate, not a sheet over the table
        // (a second .cz-turn rule once stretched it across the whole picture)
        // measured as they lit up in the hands above. Waiting for one more here was a race: on a
        // software-gl runner the next can be half a minute away
        const plates = await p.evaluate(() => window.__pace.plates), odd = plates.filter(q => !(q.w > 20 && q.w < q.sw * .3 && q.h > 10 && q.h < 60));
        expect(plates.length >= 2 && !odd.length, 'the one to act has a lit name plate, plate sized', plates.length + ' lit, ' + (odd.length ? odd.length + ' wrong: ' + JSON.stringify(odd.slice(0, 3)) : JSON.stringify(plates[0])));
        // the rules: the example hands are five small cards side by side, not a squashed strip
        await press(p, W + ' [data-a="rules"]');
        const ex = await p.waitForSelector(W + ' .cz-over .cz-tbl .cz-card', { timeout: 10000 }).then(() => p.evaluate(w => [...document.querySelectorAll(w + ' .cz-over .cz-tbl tr')].filter(tr => tr.querySelector('.cz-card')).map(tr => { const r = [...tr.querySelectorAll('.cz-card')].map(c => c.getBoundingClientRect()); return { n: r.length, w: Math.min(...r.map(x => x.width)), h: Math.min(...r.map(x => x.height)), apart: r.slice(1).every((x, i) => x.left >= r[i].right - 0.5) }; }), W), () => []);
        expect(ex.length === 10 && ex.every(r => r.n === 5 && r.w >= 20 && r.h >= 28 && r.apart), 'the rules show ten example hands, five cards apart each', JSON.stringify(ex[0] || ex));
        await p.screenshot({ path: SHOTS + '/cz-poker-rules.png' });
        await press(p, W + ' .cz-over [data-a="dlgclose"]');
        // the coach button brings clip to the corner: his tip in a balloon on my move, then he goes
        await press(p, W + ' [data-a="coach"]');
        const tipped = await p.waitForFunction(([e, w]) => window[e].legal() && document.querySelector(w + ' .cz-bubble.cz-tip em'), [E, W], { timeout: 60000 }).then(() => true, () => false);
        const clip = await p.evaluate(([e, w]) => { const v = window[e].stage(); return { mode: v.mode, helper: v.stats().helper, img: !!document.querySelector(w + ' .cz-clip[style*="block"]'), tip: (document.querySelector(w + ' .cz-bubble.cz-tip') || {}).textContent }; }, [E, W]);
        expect(tipped && (clip.mode === '3d' ? clip.helper && clip.helper.on && !clip.helper.failed : clip.img), 'coach on: clip stands in the corner with a tip for my move', JSON.stringify(clip).slice(0, 200));
        await p.screenshot({ path: SHOTS + '/cz-poker-clip.png' });
        await press(p, W + ' [data-a="coach"]');
        await p.waitForFunction(w => !document.querySelector(w + ' .cz-bubble.cz-tip.cz-show'), W, { timeout: 5000 }).catch(() => { });
        // a reload, and the same table
        await p.waitForFunction(e => { const s = window[e].state(); return s && s.hand && s.hand.stage === 'bet'; }, E, { timeout: 60000 });
        const before = await p.evaluate(e => { const s = window[e].state(); return JSON.stringify([s.handNo, s.seats.map(x => x.stack)]); }, E);
        await p.evaluate(e => window[e].ff(1), E);
        await p.waitForTimeout(300);
        const saved = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('mrhakan98-poker-save')); return s && JSON.stringify([s.st.handNo, s.st.seats.map(x => x.stack)]); });
        await p.reload({ waitUntil: 'load' });
        await p.waitForFunction(() => typeof startMenuAction === 'function');
        await p.evaluate(ACH);
        await p.evaluate(() => { document.getElementById('boot-screen')?.remove(); startMenuAction('poker'); });
        // read the table the moment it comes back: the resumed game keeps playing, so a read
        // a moment later (a slow runner) can already see the next hand dealt
        await p.locator(W + ' .cz-dlg [data-a="resume"]').first().waitFor({ state: 'visible', timeout: 10000 });
        const after = await p.evaluate(([e, sel]) => { document.querySelector(sel).click(); const s = window[e].state(); return s && JSON.stringify([s.handNo, s.seats.map(x => x.stack)]); }, [E, W + ' .cz-dlg [data-a="resume"]']);
        expect(after === saved && saved, 'a reload: pick up where i left off gives back the same table', after + ' (before ' + before + ')');
        // the four as the sheet says, live: reed's beads and DOT's face.
        // six hands from wherever the reload left it, not hand 12: from hand 2 that was
        // ten hands, 84 s of the 90 on a software-gl runner (and over it once)
        const from = await p.evaluate(e => { window[e].auto(true); window[e].ff(60); return window[e].state().handNo; }, E);
        // the bound is how long a slow runner may take, not a speed check: six hands took
        // ~60 s on most CI runs and over 90 s on one that ran the whole script at half speed
        const live = await p.waitForFunction(([e, n]) => {
            const s = window[e].state(); if (!s) return false;
            return s.handNo >= n + 6;
        }, [E, from], { timeout: 180000, polling: 250 }).then(() => true, () => false);
        const seen = await p.evaluate(e => ({ hand: window[e].state() && window[e].state().handNo, clips: window[e].stage().clips ? window[e].stage().clips() : {} }), E);
        const clips = seen.clips;
        expect(live && Object.keys(clips).length >= 4, 'six hands on auto, the four animated at their seats', 'hands ' + from + '->' + seen.hand + ' ' + Object.entries(clips).map(([k, v]) => k + ':' + v.clip).join(' '));
        // the tournament to its end
        // two of the three short already, so the end comes in a few hands
        await p.evaluate(e => {
            const E = window[e];
            E.startSolo({ mode: 'tourney', opps: 2, seed: 777, quiet: true });
            const s = E.state(), all = s.seats.reduce((a, x) => a + x.stack, 0);
            s.seats.forEach((x, i) => { x.stack = i === 0 ? all - 120 : 60; });
            E.auto(true); E.ff(400);
        }, E);
        const done = await p.waitForFunction(e => { const s = window[e].state(); return s && s.over; }, E, { timeout: 240000, polling: 500 }).then(() => true, () => false);
        const fin = await p.evaluate(e => { const s = window[e].state(); return { left: s.seats.filter(x => !x.out).length, chips: s.seats.reduce((a, x) => a + x.stack, 0), want: s.seats.length * window[e].sim.TOURNEY_STACK, hands: s.handNo }; }, E);
        expect(done && fin.left === 1 && fin.chips === fin.want, 'a tournament on auto ends with one player holding every chip', JSON.stringify(fin));
        await p.waitForSelector(W + ' .cz-dlg', { timeout: 10000 });
        await p.screenshot({ path: SHOTS + '/cz-poker-over.png' });
        await p.evaluate(e => { window[e].ff(1); window[e].auto(false); }, E);
        // the board the slow way, as on Poker Night: the camera goes round whoever is still in
        // (they sweat), then the flop comes down a card at a time, and nobody's turn shows
        // until the last one has landed. the stage's shot and nerves calls are recorded as
        // they are made (no sampling of short states); the preflop runs at x4, the flop at x2
        const in3d = await p.evaluate(e => window[e].stage().stats().mode, E) === '3d';
        const rv = await p.evaluate(([e, w]) => new Promise(res => {
            const E = window[e], v = E.stage(), t0 = performance.now();
            const boardOn = () => v.cardsOnTable().filter(c => /^board/.test(c.id));
            const seen = { shots: [], nerves: [], expect: null, early: '', title: '', boardAtShots: [], lands: [], flopAt: 0 };
            const shot0 = v.shot, nerves0 = v.nerves;
            let lands0 = 0, streetN = 0, slowed = false;
            // the flop's calls, from the first one on (nerves come straight with the street event)
            const onFlop = () => {
                const g = E.game(), st = g && g.st, h = st && st.hand;
                if (seen.done || !h || h.street !== 1) return false;
                if (!seen.expect) {
                    // who should sweat: everyone dealt in, not folded, not me, from my left
                    seen.expect = [];
                    for (let k = 1; k <= st.seats.length; k++) { const j = (g.me + k) % st.seats.length; if (j !== g.me && h.dealt[j] && !h.folded[j] && !h.mucked[j]) seen.expect.push(j); }
                    // (the stage keeps only its last 12 landings: count from the last one seen, not by index)
                    lands0 = v.landings ? (v.landings().slice(-1)[0] ?? -1) : -1;
                    streetN = st.log.filter(x => x.e === 'street').pop().n;
                    seen.flopAt = performance.now();
                }
                return true;
            };
            v.shot = function (o) {
                if (onFlop()) {
                    seen.shots.push(o ? (o.board ? 'board' : 'seat' + o.seat) : '-');
                    if (o && !o.board) seen.boardAtShots.push(boardOn().length);
                    // at release, not a later frame: the turn would count as a flop card too
                    if (!o) {
                        seen.done = true;
                        seen.ms = Math.round(performance.now() - seen.flopAt);
                        seen.lands = v.landings ? v.landings().filter(x => x > lands0) : [];
                        const b = boardOn();
                        seen.board = b.length; seen.flying = b.filter(c => c.moving).length;
                    }
                }
                return shot0.apply(this, arguments);
            };
            v.nerves = function (s) { if (onFlop()) seen.nerves.push(s); return nerves0.apply(this, arguments); };
            // the title, caught as it is put up (a short state a busy runner's frames can miss)
            const hud = document.querySelector(w + ' .cz-hud');
            const titles = new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('cz-title') && seen.expect && !seen.done) seen.title = n.textContent; });
            titles.observe(hud, { childList: true });
            const undo = () => { v.shot = shot0; v.nerves = nerves0; titles.disconnect(); };
            E.startSolo({ mode: 'cash', opps: 4, seed: 4, quiet: true }); E.auto(true); E.ff(4);
            const look = () => {
                const g = E.game(), st = g && g.st, h = st && st.hand;
                if (performance.now() - t0 > 90000) { seen.timeout = true; undo(); return res(seen); }
                if (!h) return requestAnimationFrame(look);
                if (!slowed && h.stage === 'deal' && h.street === 0) { slowed = true; E.ff(2); }
                if (seen.expect && !seen.done) {
                    if (E.legal()) seen.early = 'my buttons';
                    const lit = document.querySelector(w + ' .cz-plate.cz-turn');
                    if (lit) seen.early = 'turn: ' + lit.textContent;
                    if (st.log.some(x => x.n > streetN && x.e === 'act')) seen.early = 'someone acted';
                }
                // after it: the betting goes on (someone acts on the flop, or the hand is over)
                if (seen.done && (st.log.some(x => x.n > streetN && (x.e === 'act' || x.e === 'win')) || h.street > 1)) { seen.after = true; undo(); return res(seen); }
                requestAnimationFrame(look);
            };
            look();
        }), [E, W]);
        const seatShots = rv.shots.filter(s => /^seat/.test(s)).map(s => +s.slice(4));
        const sameSeats = JSON.stringify(seatShots) === JSON.stringify(rv.expect || null) && JSON.stringify(rv.nerves.slice().sort()) === JSON.stringify((rv.expect || []).slice().sort());
        expect(!rv.timeout && rv.after && rv.expect && rv.expect.length >= 2 && !rv.early && /flop/i.test(rv.title) && rv.board === 3 && rv.flying === 0,
            'the flop held back under a title, no turn or move until all three are down, then the betting goes on', JSON.stringify(rv).slice(0, 300));
        expect(sameSeats && rv.shots[rv.shots.length - 1] === '-' && rv.shots[rv.shots.length - 2] === 'board' && rv.boardAtShots.every(n => n === 0),
            'the camera on each one still in, in turn from my left, each sweating, with the flop not yet out; then the felt', JSON.stringify(rv.shots) + ' expect ' + JSON.stringify(rv.expect) + ' nerves ' + JSON.stringify(rv.nerves));
        if (in3d) {
            // on the stage's own clock (a software-gl runner draws slower than the wall clock runs)
            const lands = rv.lands;
            const apart = lands.length === 3 && lands.every((x, i) => i === 0 || x - lands[i - 1] > 0.08);
            expect(apart, 'three cards land one by one (stage clock)', JSON.stringify(lands));
        }
        // the showdown, the slow way: every hand still in is turned over, one seat at a
        // time with the camera on it, and the pot goes to the winner only after the last
        // one; the table talks one at a time all along. hands go by at x8 until one
        // reaches the river with two or more in, then x2
        const sd = await p.evaluate(([e, w]) => new Promise(res => {
            const E = window[e], v = E.stage(), t0 = performance.now();
            const seen = { shots: [], downAtShot: [], steps: null, stackAtShots: [], bubbles: 0, after: false };
            const shot0 = v.shot;
            // the winner's chips as last drawn on the table
            let drawn = null;
            const sync0 = v.sync;
            v.sync = function (m) { drawn = m && m.chips; return sync0.apply(this, arguments); };
            v.shot = function (o) {
                const g = E.game();
                // (and the camera called back as the showdown ends)
                if (seen.steps && !seen.after && !(g && g.show)) seen.shots.push('end' + (o ? o.seat : '-'));
                if (g && g.show && g.show.started) {
                    seen.shots.push(o ? (o.cards ? 'cards' : 'face') + o.seat : '-');
                    if (o && o.cards) {
                        // that hand is still face down on the felt when the camera gets there
                        const holes = v.cardsOnTable().filter(c => c.id.startsWith('seat' + o.seat + '.hole'));
                        seen.downAtShot.push(holes.length === 2 && holes.every(c => c.code < 0));
                    }
                    // and the winner's chips are not counted until the winner is named
                    const win = g.show.h.results[0].winners[0];
                    if (!g.show.paid) seen.stackAtShots.push(!!drawn && drawn['seat' + win + '.stack'] === g.st.seats[win].stack - g.show.h.results.reduce((a, r) => a + r.winners.reduce((b, x, k) => b + (x === win ? r.shares[k] : 0), 0), 0) && g.show.pot > 0 && drawn.pot === g.show.pot);
                }
                return shot0.apply(this, arguments);
            };
            const undo = () => { v.shot = shot0; v.sync = sync0; };
            E.startSolo({ mode: 'cash', opps: 4, seed: 31, quiet: true }); E.auto(true); E.ff(8);
            let slowed = false, startedAt = 0;
            const look = () => {
                const g = E.game(), h = g && g.st && g.st.hand;
                if (performance.now() - t0 > 120000) { seen.timeout = true; undo(); return res(seen); }
                if (h && !slowed && h.street === 3 && h.stage === 'bet' && !g.reveal && h.dealt.filter((d, j) => d && !h.folded[j]).length >= 2) { slowed = true; E.ff(2); }
                if (slowed) seen.bubbles = Math.max(seen.bubbles, document.querySelectorAll(w + ' .cz-bubble.cz-show:not(.cz-tip)').length);
                if (g && g.show && g.show.started && !seen.steps) { seen.steps = g.show.steps.map(s => s.kind + s.s); seen.live = h.dealt.map((d, j) => d && !h.folded[j] ? j : -1).filter(j => j >= 0); seen.win = g.show.h.results[0].winners[0]; startedAt = performance.now(); }
                if (seen.steps && !g.show && !seen.after) {
                    // over: the camera back on the table, the winner's chips all counted
                    seen.after = true; seen.ms = Math.round(performance.now() - startedAt);
                    seen.finalShot = v.shotNow ? v.shotNow() : '';
                    seen.paidAfter = !!drawn && drawn['seat' + seen.win + '.stack'] === g.st.seats[seen.win].stack;
                }
                if (seen.after && h && h.stage === 'bet') { undo(); return res(seen); }
                requestAnimationFrame(look);
            };
            look();
        }), [E, W]);
        const shows = (sd.steps || []).filter(s => /^show/.test(s)).map(s => +s.slice(4));
        const others = shows.filter(s => s !== 0);
        expect(!sd.timeout && sd.after && shows.length >= 2 && JSON.stringify(shows.slice().sort()) === JSON.stringify((sd.live || []).slice().sort()) && /^win/.test(sd.steps[sd.steps.length - 1]),
            'at the showdown every hand still in is shown, one at a time, then the winner', JSON.stringify(sd).slice(0, 300));
        expect(sd.shots.filter(s => /^cards/.test(s)).length === others.length && sd.downAtShot.length === others.length && sd.downAtShot.every(Boolean) && sd.stackAtShots.length && sd.stackAtShots.every(Boolean)
            && sd.shots[sd.shots.length - 1] === 'end-' && !sd.finalShot && sd.paidAfter,
            'the camera on each one as their cards turn over, and the pot paid only after', JSON.stringify(sd.shots) + ' down ' + JSON.stringify(sd.downAtShot) + ' stacks ' + JSON.stringify(sd.stackAtShots) + ' after ' + JSON.stringify([sd.finalShot, sd.paidAfter]));
        // three of them all want to say something at once: one bubble at a time, in order
        const queued = await p.evaluate(([e, w]) => new Promise(res => {
            const E = window[e], T = E.table(), st = E.game().st, t0 = performance.now();
            const lines = ['first of three.', 'second of three.', 'third of three.'];
            const who = [1, 2, 3].filter(j => st.seats[j]);
            T.clearTalk();
            const seen = { most: 0, order: [], at: [] };
            // when each bubble is put up (not when a frame happens to see it)
            const mo = new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(el => {
                const k = el.classList && el.classList.contains('cz-bubble') ? lines.findIndex(l => el.textContent.includes(l)) : -1;
                if (k >= 0 && !seen.order.includes(k)) { seen.order.push(k); seen.at.push(Math.round(performance.now() - t0)); }
            })));
            mo.observe(T.hud, { childList: true });
            who.forEach((j, k) => T.say(j, st.seats[j].char || 'reed', lines[k], { force: true, dur: 900 }));
            const look = () => {
                seen.most = Math.max(seen.most, document.querySelectorAll(w + ' .cz-bubble.cz-show:not(.cz-tip)').length);
                if ((seen.order.length === who.length && performance.now() - t0 > seen.at[seen.at.length - 1] + 1200) || performance.now() - t0 > 15000) { mo.disconnect(); return res(seen); }
                requestAnimationFrame(look);
            };
            look();
        }), [E, W]);
        const talkGaps = queued.at.slice(1).map((t, k) => t - queued.at[k]);
        expect(sd.bubbles <= 1 && queued.most === 1 && queued.order.join() === '0,1,2' && talkGaps.every(g => g >= 900),
            'the table talks one at a time, each line after the last one is down', JSON.stringify({ showdown: sd.bubbles, queued, talkGaps }));
        await p.evaluate(e => { window[e].ff(1); window[e].auto(false); }, E);
        // frame times, on a fresh hand
        await p.evaluate(e => { window[e].startSolo({ mode: 'cash', opps: 4, seed: 9, quiet: true }); }, E);
        // thirty frames, not a fixed 4 s: after a reload the models load and compile first
        await p.waitForFunction(e => window[e].stage().stats().frames > 30, E, { timeout: 20000 }).catch(() => { });
        timings.poker = await frameTimes(p, E);
        expect(timings.poker.frames > 30, 'frame times: ' + mode + ', ' + (timings.poker.fps || '-') + ' fps, ' + timings.poker.ms + ' ms a frame', JSON.stringify(timings.poker).slice(0, 160));
        await ctx.close();
    }

    // ===================================================================
    if (part('21')) {
        section('21 98, solo');
        const G = GAMES.twentyone, { E, W } = G;
        const ctx = await context({ viewport: { width: 1280, height: 800 } });
        const p = await open(ctx, '21');
        await p.evaluate(() => { localStorage.removeItem('mrhakan98-twentyone-stats'); startMenuAction('twentyone'); });
        await p.waitForSelector(W + ' .cz-dlg [data-a="play"]', { timeout: 20000 });
        expect(G.title.test(await p.locator(W + ' .app-window-title').first().textContent()), 'the start menu opens 21 98 in a desktop window');
        expect(await pictureUp(p, E), 'the lounge is drawn, half-moon table and all');
        await p.screenshot({ path: SHOTS + '/cz-21-menu.png' });
        await press(p, W + ' .cz-dlg [data-a="lesson"]');
        await p.waitForSelector(W + ' .cz-lesson', { timeout: 15000 });
        await p.evaluate(e => window[e].ff(4), E);
        const les = await lessonThrough(p, G);
        expect(les.step === -1 && les.moves >= 3, 'the lesson clicked through: a bet, a split, a double and the rest', JSON.stringify(les));
        expect((await p.evaluate(() => window.__ach)).includes('twentyone_lesson'), 'and unlocks twentyone_lesson');
        await p.waitForSelector(W + ' .cz-dlg [data-a="play"]', { timeout: 10000 });
        await press(p, W + ' .cz-dlg [data-a="play"]');
        await p.waitForFunction(e => window[e].state(), E, { timeout: 10000 });
        await p.evaluate(e => window[e].ff(6), E);
        const bank0 = await p.evaluate(() => JSON.parse(localStorage.getItem('mrhakan98-twentyone-stats') || '{}').bankroll);
        const did = { bet: 0, hit: 0, stand: 0, double: 0, rounds: 0 };
        let countOk = true, countSeen = 0;
        for (let k = 0; k < 200 && (did.bet < 4 || did.hit < 1 || did.stand < 1); k++) {
            const mine = await p.waitForFunction(e => { const g = window[e].game(); return g && !g.pending && window[e].legal(); }, E, { timeout: 30000 }).then(() => true, () => false);
            if (!mine) break;
            const L = await p.evaluate(e => window[e].legal(), E);
            const b = await evN(p, E);
            if (L.bet) {
                await press(p, W + ' [data-a="chipclear"]');
                await press(p, W + ' [data-a="chip"][data-v="10"]');
                await press(p, W + ' [data-a="bet"]');
                if (await waitEv(p, E, b)) did.bet++;
                continue;
            }
            if (L.insure) { await press(p, W + ' [data-a="ins-no"]'); await waitEv(p, E, b); continue; }
            const t = await p.evaluate(e => { const s = window[e].state(), g = window[e].game(); const L = window[e].legal(); const h = s.seats[g.me].hands[L.hand]; const t = window[e].sim.total(h.cards).t; return t <= 11 && L.double ? 'double' : t < 17 ? 'hit' : 'stand'; }, E);
            if (t === 'stand' || did[t] < 3) { await press(p, W + ` [data-a="${t}"]`); if (await waitEv(p, E, b)) did[t]++; }
            else {
                // the keys go to the window that has the focus: the table first, then the key; the button if the key went nowhere
                await p.locator(W + ' .cz-stage').click({ position: { x: 20, y: 60 } });
                await p.keyboard.press(t === 'hit' ? 'h' : 'd');
                if (await waitEv(p, E, b, 3000)) did[t]++;
                else if (await p.evaluate(e => { const g = window[e].game(); return g && !g.pending && !!window[e].legal(); }, E)) { await press(p, W + ` [data-a="${t}"]`); if (await waitEv(p, E, b)) did[t]++; }
            }
            // DOT's running count is the count of the cards that are face up
            const c = await p.evaluate(e => { const s = window[e].state(); const C = window[e].counts && window[e].counts(); return C && { rc: C.rc, real: s.count }; }, E);
            if (c) { countSeen++; if (+c.rc !== c.real) countOk = false; }
        }
        expect(did.bet >= 4 && did.hit + did.double >= 1 && did.stand >= 1, 'chips, bets, hits and stands by hand', JSON.stringify(did));
        expect(countOk && countSeen > 0, 'the running count DOT-98 calls is the shoe\'s hi-lo count', countSeen + ' looks');
        await p.screenshot({ path: SHOTS + '/cz-21-table.png' });
        await p.evaluate(e => { window[e].auto(true); window[e].ff(30); }, E);
        await p.waitForFunction(e => window[e].state().round >= 12, E, { timeout: 90000, polling: 250 }).catch(() => { });
        await p.evaluate(e => { window[e].auto(false); window[e].ff(1); }, E);
        // the menu holds the table still; what is in front of me plus what is on the felt is the bankroll
        await press(p, W + ' .cz-bar [data-a="menu"]');
        await p.waitForSelector(W + ' .cz-dlg [data-a="play"]', { timeout: 10000 });
        const bank1 = await p.evaluate(e => {
            const s = window[e].state(), me = s.seats[window[e].game().me];
            const felt = s.stage === 'done' ? 0 : s.stage === 'bet' ? me.bet : me.hands.reduce((a, h) => a + h.bet, 0) + me.ins + (me.hands.length ? 0 : me.bet);
            return me.stack + felt;
        }, E);
        await p.reload({ waitUntil: 'load' });
        await p.waitForFunction(() => typeof startMenuAction === 'function');
        const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('mrhakan98-twentyone-stats') || '{}'));
        // rounds the bots played for me are not mine; the ones by hand are
        expect(kept.bankroll === bank1 && kept.rounds >= 3, 'the bankroll survives a reload, and the rounds i played by hand are counted', bank0 + ' -> ' + kept.bankroll + ' (table ' + bank1 + ', ' + kept.rounds + ' rounds)');
        await p.evaluate(() => { document.getElementById('boot-screen')?.remove(); startMenuAction('twentyone'); });
        await p.waitForSelector(W + ' .cz-dlg [data-a="play"]', { timeout: 20000 });
        await pictureUp(p, E);
        await press(p, W + ' .cz-dlg [data-a="play"]');
        // thirty frames, not a fixed 4 s: after a reload the models load and compile first
        await p.waitForFunction(e => window[e].stage().stats().frames > 30, E, { timeout: 20000 }).catch(() => { });
        timings.twentyone = await frameTimes(p, E);
        expect(timings.twentyone.frames > 30, 'frame times: ' + timings.twentyone.mode + ', ' + (timings.twentyone.fps || '-') + ' fps, ' + timings.twentyone.ms + ' ms a frame', JSON.stringify(timings.twentyone).slice(0, 160));
        await ctx.close();
    }

    // ===================================================================
    if (part('phone')) {
        section('phone: sideways 844x390, upright asks to turn');
        for (const id of ['poker', 'twentyone']) {
            const G = GAMES[id], { E, W } = G;
            // held upright, the table asks to be turned and stops drawing
            {
                const ctx = await context({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
                const p = await open(ctx, id + '-upright');
                await p.evaluate(g => startMenuAction(g), id);
                await p.waitForSelector(W + ' .cz-dlg', { timeout: 20000 });
                const up = await p.evaluate(w => { const t = document.querySelector(w + ' .cz-rotate'); return { shown: !!(t && !t.hidden && t.offsetParent), text: t && t.textContent.trim().slice(0, 40) }; }, W);
                expect(up.shown && /sideways/.test(up.text), id + ': upright, the phone is asked to turn sideways', JSON.stringify(up));
                await p.screenshot({ path: SHOTS + `/cz-${id}-upright.png` });
                await ctx.close();
            }
            const ctx = await context({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
            const p = await open(ctx, id + '-phone');
            await p.evaluate(g => startMenuAction(g), id);
            await p.waitForSelector(W + ' .cz-dlg', { timeout: 20000 });
            await pictureUp(p, E);
            await p.evaluate(e => { window[e].startSolo({ seed: 31, opps: 4 }); window[e].ff(e === 'POKER_ENGINE' ? 10 : 6); }, E);
            const mine = await p.waitForFunction(e => { const g = window[e].game(); return g && !g.pending && window[e].legal(); }, E, { timeout: 30000 }).then(() => true, () => false);
            const fit = await p.evaluate(w => {
                const win = document.querySelector(w).getBoundingClientRect();
                const panel = document.querySelector(w + ' .cz-panel').getBoundingClientRect();
                const btns = [...document.querySelectorAll(w + ' .cz-panel button')].map(b => b.getBoundingClientRect()).filter(r => r.width);
                // sideways, the window takes the screen: there is no taskbar to stay above
                const full = document.querySelector(w).classList.contains('fs-active');
                const bar = full ? innerHeight : document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight;
                return { sw: document.documentElement.scrollWidth, w: innerWidth, h: innerHeight, win: [win.left, win.right, win.bottom], bar, panel: [panel.left, panel.right, panel.bottom], btnsIn: btns.every(r => r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= bar + 1), small: btns.filter(r => r.height < 30).length, full, short: !!document.querySelector(w + ' .cz-short'), turn: !document.querySelector(w + ' .cz-rotate').hidden };
            }, W);
            expect(mine && fit.sw <= fit.w && fit.full && fit.short && !fit.turn && fit.win[0] >= -1 && fit.win[1] <= fit.w + 1 && fit.win[2] <= fit.h + 1 && fit.panel[2] <= fit.bar + 1 && fit.btnsIn, id + ': sideways, the window takes the screen and the table and every button fit', JSON.stringify(fit));
            let taps = 0;
            for (let k = 0; k < 30 && taps < 3; k++) {
                const ok = await p.waitForFunction(e => { const g = window[e].game(); return g && !g.pending && window[e].legal(); }, E, { timeout: 30000 }).then(() => true, () => false);
                if (!ok) break;
                const L = await p.evaluate(e => window[e].legal(), E);
                const b = await evN(p, E);
                const sel = id === 'poker' ? (L.check ? '[data-a="check"]' : '[data-a="call"]') : L.bet ? '[data-a="bet"]' : L.insure ? '[data-a="ins-no"]' : '[data-a="stand"]';
                await press(p, W + ' ' + sel, true);
                if (await waitEv(p, E, b)) taps++;
            }
            expect(taps >= 3, id + ': taps play', taps);
            await p.waitForTimeout(1500);
            await p.screenshot({ path: SHOTS + `/cz-${id}-phone.png` });
            timings[id + '-phone'] = await frameTimes(p, E);
            await ctx.close();
        }
    }

    // ===================================================================
    if (part('online')) {
        for (const id of ['poker', 'twentyone']) {
            section(id + ': two tabs at one table');
            const G = GAMES[id], { E, W } = G;
            const ctx = await context({ viewport: { width: 1100, height: 820 } }, 'ana');
            // two lounges in software gl at once were most of this section's time. the host plays on
            // the flat picture, the guest in 3d, from a seat the solo tables never look from
            const host = await open(ctx, id + '-host', '?gl=0');
            const guest = await ctx.newPage();
            watch(guest, id + '-guest');
            await guest.addInitScript(() => { const k = 'mrhakan98-netplay-profile'; const mine = sessionStorage.getItem('__cz_prof'); const v = mine || JSON.stringify({ id: 'bob' + Math.random().toString(36).slice(2, 8), name: 'bob', avatar: null }); sessionStorage.setItem('__cz_prof', v); const g = Storage.prototype.getItem; Storage.prototype.getItem = function (key) { return this === localStorage && key === k ? sessionStorage.getItem('__cz_prof') : g.call(this, key); }; const s = Storage.prototype.setItem; Storage.prototype.setItem = function (key, val) { if (this === localStorage && key === k) return sessionStorage.setItem('__cz_prof', val); return s.call(this, key, val); }; });
            await guest.goto(BASE + '/', { waitUntil: 'load' });
            await guest.waitForFunction(() => typeof startMenuAction === 'function');
            await guest.evaluate(() => document.getElementById('boot-screen')?.remove());
            await guest.evaluate(ACH);
            await host.evaluate(g => startMenuAction(g), id);
            await host.waitForSelector(W + ' .cz-dlg [data-a="online"]', { timeout: 20000 });
            await press(host, W + ' .cz-dlg [data-a="online"]');
            await host.waitForSelector('#np-host', { timeout: 15000 });
            expect(await host.evaluate(i => Netplay.CATALOG.some(g => g.id === i) && !!Netplay.games[i], id), 'online opens the lobby, the game in the catalogue and registered');
            await host.selectOption('#np-mode', 'local');
            await host.click('#np-host');
            await host.waitForSelector('.np-code', { timeout: 15000 });
            const code = (await host.textContent('.np-code')).trim();
            await guest.evaluate(i => openNetplay({ gameId: i }), id);
            await guest.waitForSelector('#np-code', { timeout: 15000 });
            await guest.selectOption('#np-mode', 'local');
            await guest.fill('#np-code', code);
            await guest.click('#np-join');
            await guest.waitForSelector('.np-code', { timeout: 15000 });
            await host.waitForFunction(() => document.querySelectorAll('.np-player:not(.np-empty)').length === 2, null, { timeout: 15000 });
            await guest.click('#np-ready');
            await host.waitForTimeout(300);
            await host.click('#np-start');
            await Promise.all([host, guest].map(p => p.waitForFunction(e => window[e] && window[e].state(), E, { timeout: LOAD_MS })));
            const seats = p => p.evaluate(e => { const s = window[e].state(), g = window[e].game(); return s.seats.map(x => (x.bot ? 'bot:' : '') + x.name).join(',') + ' me=' + g.me + ' host=' + !!g.host; }, E);
            const [hs, gs] = [await seats(host), await seats(guest)];
            const drawn = p => p.evaluate(e => { const v = window[e].stage(); return v ? v.stats().mode : ''; }, E);
            await Promise.all([host, guest].map(p => pictureUp(p, E)));
            expect(await drawn(host) === '2d', '?gl=0 gives the host the flat picture', await drawn(host) + ', the guest ' + await drawn(guest));
            expect(hs.split(' me=')[0] === gs.split(' me=')[0] && /ana/.test(hs) && /bob/.test(hs) && /bot:/.test(hs) && /host=true/.test(hs) && /host=false/.test(gs), 'one table on both: two people and the regulars', hs + ' | ' + gs);
            await Promise.all([host, guest].map(p => p.evaluate(e => window[e].ff(e === 'POKER_ENGINE' ? 8 : 4), E)));
            // real moves on both
            const did = { host: 0, guest: 0 };
            for (let k = 0; k < 400 && (did.host < 2 || did.guest < 2); k++) {
                const who = await Promise.all([host, guest].map(p => p.evaluate(e => { const g = window[e].game(); return !!(g && !g.pending && window[e].legal()); }, E)));
                const p = who[0] ? host : who[1] ? guest : null;
                if (!p) { await host.waitForTimeout(80); continue; }
                const L = await p.evaluate(e => window[e].legal(), E);
                const sel = id === 'poker' ? (L.check ? '[data-a="check"]' : '[data-a="call"]') : L.bet ? '[data-a="bet"]' : L.insure ? '[data-a="ins-no"]' : '[data-a="stand"]';
                const b = await evN(host, E);
                await press(p, W + ' ' + sel);
                did[p === host ? 'host' : 'guest']++;
                await waitEv(host, E, b, 8000);
            }
            expect(did.host >= 2 && did.guest >= 2, 'host and guest each move with real clicks', JSON.stringify(did));
            // the guest sees its own cards only
            const hidden = await guest.evaluate(e => {
                const s = window[e].state(), me = window[e].game().me;
                const why = s.hand && s.hand.hole ? { hole: s.hand.hole, shown: s.hand.shown, deck: !!s.hand.deck, rng: 'rng' in s, me } : { shoe: !!s.shoe, rng: 'rng' in s, hide: s.dealer.hide, dealer: s.dealer.cards, stage: s.stage };
                const ok = s.hand && s.hand.hole
                    ? s.hand.hole.every((h, i) => !h || !h.length || i === me || s.hand.shown && s.hand.shown[i] || h.every(c => c === -1)) && !s.hand.deck && !('rng' in s)
                    : !s.shoe && !('rng' in s) && (!s.dealer.hide || s.dealer.cards.length < 2 || s.dealer.cards[1] === -1);
                return { ok, why: JSON.stringify(why) };
            }, E);
            expect(hidden.ok, 'the guest is sent no deck and none of the cards it may not see', hidden.why);
            // a forged move: out of turn, junk, an absurd raise
            const mark = await host.evaluate(e => JSON.stringify(window[e].state().seats.map(x => x.stack)), E);
            const n0 = await evN(host, E);
            await guest.evaluate(([e, i]) => {
                const g = window[e].game();
                g.session.sendToHost(i + ':act', { m: g.mid, a: { t: 'raise', to: 1e9 } });
                g.session.sendToHost(i + ':act', { m: g.mid, a: { t: 'bet', amt: -500 } });
                g.session.sendToHost(i + ':act', { m: 'nope', a: { t: 'fold' } });
                g.session.sendToHost(i + ':act', { m: g.mid, a: 'stand' });
            }, [E, id]);
            await host.waitForTimeout(500);
            // a raise past the stack may stand as all in; a negative bet, a raise to a billion or a stranger's match may not
            const forgedChanged = await host.evaluate(([e, me, n0]) => {
                const s = window[e].state(), p = s.seats[me];
                return s.log.some(x => x.n > n0 && x.s === me && ((x.e === 'bet' && !(x.amt > 0)) || (x.e === 'act' && x.to >= 1e9))) || p.stack < 0 || !Number.isFinite(p.stack);
            }, [E, await guest.evaluate(e => window[e].game().me, E), n0]);
            expect(!forgedChanged, 'forged moves from the guest change nothing', mark + ' ev ' + n0);
            await guest.screenshot({ path: SHOTS + `/cz-${id}-guest.png` });
            // the guest walks out: a regular takes the seat; and comes back
            const gseat = await guest.evaluate(e => window[e].game().me, E);
            await guest.evaluate(e => window[e].game().session.leave(), E);
            expect(await host.waitForFunction(([e, i]) => window[e].state().seats[i].bot, [E, gseat], { timeout: 15000 }).then(() => true, () => false), 'a guest who walks out becomes a bot');
            await guest.evaluate(i => openNetplay({ gameId: i }), id);
            await guest.waitForSelector('#np-code', { timeout: 15000 });
            await guest.selectOption('#np-mode', 'local');
            await guest.fill('#np-code', code);
            await guest.click('#np-join');
            // coming back loads the lounge on the guest again
            const back = await host.waitForFunction(([e, i]) => !window[e].state().seats[i].bot, [E, gseat], { timeout: LOAD_MS }).then(() => true, () => false);
            const reseated = await guest.waitForFunction(([e, i]) => window[e] && window[e].game() && window[e].state() && window[e].game().me === i, [E, gseat], { timeout: LOAD_MS }).then(() => true, () => false);
            expect(back && reseated, 'and gets the same seat back on coming back', 'host sees the seat back: ' + back + ', guest reseated: ' + reseated);
            if (!(back && reseated)) { await ctx.close(); continue; }
            // the regulars go on betting, and the guest hears of it a moment later: one look at
            // each can fall between the two. They have to agree within a few seconds, not at once
            let same = [];
            for (let k = 0; k < 40; k++) {
                await host.waitForTimeout(k ? 250 : 600);
                same = await Promise.all([host, guest].map(p => p.evaluate(e => { const s = window[e].state(); return JSON.stringify([s.seats.map(x => x.stack), s.handNo || s.round]); }, E)));
                if (same[0] === same[1]) break;
            }
            expect(same[0] === same[1], 'both screens show the same stacks', same.join(' | '));
            await ctx.close();
        }
    }

    section('page errors');
    expect(errors.length === 0, 'no page or console errors anywhere', errors.slice(0, 6).join(' | '));
    console.log('\nframe times: ' + JSON.stringify(Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, { mode: v.mode, quality: v.quality, fps: v.fps, ms: v.ms, avgMs: v.avgMs, calls: v.calls, tris: v.tris }]))));
} catch (e) {
    failures++;
    console.log('  FAIL  the test itself fell over: ' + (e && e.stack || e));
    let n = 0;
    for (const c of browser.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: SHOTS + '/cz-fell-over-' + (n++) + '.png' }).catch(() => { });
}
await browser.close();
server.close();
console.log(`\n${failures ? failures + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'}`);
process.exit(failures ? 1 : 0);

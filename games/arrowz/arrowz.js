// ===================================================================
// arrowz 98: the window, the islands on a canvas, the camera, the bow and
// the wire
//
// arrowz-sim.js is the rules, the flight and the bot; this is everything
// between them and a person. Solo is you against a bot (straw, yeoman or
// tell: easy, normal, hard) over one round or best of three or five.
// Online is one on one through the desktop lobby, host authoritative: the
// host owns the match, a guest sends the shot it wants (arrowz:shoot, with
// a running number), the host resolves it with the sim and sends the whole
// match back (arrowz:state). Both sides then fly the same arrow from the
// same numbers, so the picture agrees too. While somebody pulls the bow the
// other side sees it (arrowz:aim). A guest who leaves gets a bot; a host who
// leaves hands the guest a bot to finish against.
//
// Controls: drag back anywhere on the field (mouse or finger) and let go,
// like a slingshot: the direction sets the angle, the length the power.
// Or the keys: up/down angle, left/right power, space or enter shoots.
// ===================================================================
(function () {
    'use strict';
    // loaded twice (the desktop's loader, then the lobby's): keep the first, just register it
    if (window.ARROWZ_ENGINE) { if (ARROWZ_ENGINE.register) ARROWZ_ENGINE.register(); return; }
    const S = window.ARROWZ_SIM;
    if (!S) { console.warn('[arrowz] the rules did not load'); return; }
    const { min, max, round, floor, abs, sqrt, atan2, cos, sin, exp, random, PI } = Math;
    const FX = S.FX;
    const PREFS_KEY = 'mrhakan98-arrowz-prefs', STATS_KEY = 'mrhakan98-arrowz-stats', SAVE_KEY = 'mrhakan98-arrowz-save';
    const BOT_NAMES = { easy: 'straw bot', normal: 'yeoman bot', hard: 'tell bot' };
    const SEAT_COL = ['#2f62d8', '#e0662a'];      // the capes
    const SEAT_DARK = ['#1c3a8a', '#8a3a14'];
    const SEAT_FLETCH = ['#8ab8ff', '#ffc070'];   // the feathers on their arrows
    const STEPS_PER_S = 75;         // the flight plays a little faster than its 60 steps a second

    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const drop = k => { try { localStorage.removeItem(k); } catch (e) { } };
    const clone = o => JSON.parse(JSON.stringify(o));
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    function prefs() {
        const p = readJson(PREFS_KEY) || {};
        return { level: S.LEVELS.includes(p.level) ? p.level : 'normal', best: S.BESTS.includes(p.best) ? p.best : 3 };
    }
    const savePrefs = o => writeJson(PREFS_KEY, Object.assign(prefs(), o));
    function stats() {
        const o = readJson(STATS_KEY) || {};
        const n = v => (Number.isFinite(+v) && +v >= 0 ? +v : 0);
        return { matches: n(o.matches), wins: n(o.wins), shots: n(o.shots), hits: n(o.hits), heads: n(o.heads), online: n(o.online), onlineWins: n(o.onlineWins) };
    }
    function record(f) { const m = stats(); f(m); writeJson(STATS_KEY, m); }
    const unlock = id => { if (typeof unlockAchievement === 'function') { try { unlockAchievement(id); } catch (e) { } } };

    // ---------------------------------------------------------------
    // styles: they come with the game, not with the desktop
    // ---------------------------------------------------------------
    const CSS = `
.bw-body { background: #c0c0c0; padding: 4px !important; overflow: hidden; }
.bw-app { position: relative; font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; user-select: none; -webkit-user-select: none; outline: none; }
.bw-top { display: flex; gap: 4px; align-items: stretch; margin-bottom: 4px; }
.bw-chip { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 5px; padding: 2px 6px; height: 24px; border: 2px solid; border-color: #fff #404040 #404040 #fff; white-space: nowrap; }
.bw-chip.on { background: #000080; color: #fff; }
.bw-chip i { flex: 0 0 auto; width: 10px; height: 10px; border: 1px solid #000; }
.bw-nm { overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }
.bw-hp { flex: 1 1 40px; min-width: 30px; height: 10px; background: #fff; border: 1px solid; border-color: #808080 #fff #fff #808080; position: relative; }
.bw-hp u { position: absolute; left: 0; top: 0; bottom: 0; background: #20a020; }
.bw-hp u.lo { background: #d0a000; } .bw-hp u.cr { background: #c01818; }
.bw-w { min-width: 18px; text-align: center; padding: 0 3px; background: #fff; color: #000; border: 1px solid; border-color: #808080 #fff #fff #808080; }
.bw-mid { flex: 0 0 auto; display: flex; align-items: center; padding: 0 6px; border: 1px solid; border-color: #808080 #fff #fff #808080; font-size: 11px; white-space: nowrap; }
.bw-wrap { position: relative; border: 2px solid; border-color: #808080 #fff #fff #808080; background: #26346e; line-height: 0; }
.bw-canvas { display: block; width: 100%; touch-action: none; cursor: crosshair; }
.bw-bar { display: flex; gap: 4px; align-items: center; margin-top: 4px; }
.bw-btn { min-width: 64px; min-height: 26px; padding: 2px 10px; font: 12px Tahoma, sans-serif; color: #000; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: inset -1px -1px 0 #808080; cursor: pointer; }
.bw-btn:active:not(:disabled) { border-color: #404040 #fff #fff #404040; box-shadow: inset 1px 1px 0 #808080; }
.bw-btn:disabled { color: #808080; text-shadow: 1px 1px 0 #fff; cursor: default; }
.bw-btn.go { font-weight: bold; }
.bw-btn[aria-pressed="true"] { border-color: #404040 #fff #fff #404040; box-shadow: inset 1px 1px 0 #808080; background: #d8d8d8; font-weight: bold; }
.bw-btn:focus-visible { outline: 1px dotted #000; outline-offset: -5px; }
.bw-status { flex: 1 1 160px; min-width: 0; padding: 3px 6px; border: 1px solid; border-color: #808080 #fff #fff #808080; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bw-over { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 8px; background: rgba(0, 0, 0, .3); z-index: 5; line-height: normal; }
.bw-over.on { display: flex; }
.bw-panel { width: min(440px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box; background: #c0c0c0; border: 2px solid; border-color: #dfdfdf #000 #000 #dfdfdf; box-shadow: inset 1px 1px 0 #fff, inset -1px -1px 0 #808080, 3px 3px 0 rgba(0, 0, 0, .35); }
.bw-panel-bar { background: linear-gradient(90deg, #000080, #1084d0); color: #fff; font-weight: bold; padding: 3px 6px; margin: 2px; }
.bw-panel-in { padding: 8px 12px 10px; }
.bw-logo { font: italic 900 38px "Arial Black", Tahoma, sans-serif; color: #000080; text-align: center; text-shadow: 2px 2px 0 #fff, 4px 4px 0 #808080; line-height: 1.1; }
.bw-logo span { font-size: 17px; vertical-align: top; margin-left: 4px; color: #d82020; text-shadow: 1px 1px 0 #fff; }
.bw-sub { margin: 6px 0 8px; line-height: 1.45; text-align: center; }
.bw-row { display: flex; align-items: center; gap: 6px; margin: 5px 0; flex-wrap: wrap; justify-content: center; }
.bw-row > span:first-child { width: 48px; text-align: right; }
.bw-seg { display: inline-flex; gap: 2px; flex-wrap: wrap; }
.bw-seg .bw-btn { min-width: 0; padding: 2px 8px; }
.bw-btns { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; margin: 10px 0 4px; }
.bw-note { margin-top: 6px; text-align: center; color: #404040; font-size: 11px; line-height: 1.4; }
.bw-help ul { margin: 4px 0; padding-left: 18px; line-height: 1.5; }
.bw-big { font: bold 20px Tahoma, sans-serif; text-align: center; margin: 2px 0 6px; }
@media (max-width: 640px) {
    .bw-mid { display: none; }
    .bw-chip { padding: 2px 4px; gap: 3px; }
    .bw-btn { min-width: 0; flex: 0 1 auto; padding: 2px 8px; }
    .bw-bar { flex-wrap: wrap; }
    .bw-status { flex-basis: 100%; order: -1; }
    .bw-logo { font-size: 30px; }
}`;
    function ensureCss() {
        if (document.getElementById('arrowz-css')) return;
        const st = document.createElement('style');
        st.id = 'arrowz-css';
        st.textContent = CSS;
        document.head.appendChild(st);
    }

    // ---------------------------------------------------------------
    // sound: a few beeps, quiet when the desktop is
    // ---------------------------------------------------------------
    let actx = null;
    function soundOn() {
        try { if (localStorage.getItem('sound-enabled') === 'false') return false; } catch (e) { }
        return typeof soundEnabled === 'undefined' ? true : soundEnabled !== false;
    }
    function tone(freq, dur, o) {
        if (!soundOn()) return;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
            if (!actx) actx = new AC();
            if (actx.state === 'suspended') actx.resume().catch(() => { });
            o = o || {};
            const t0 = actx.currentTime + (o.delay || 0);
            const osc = actx.createOscillator(), g = actx.createGain();
            osc.type = o.type || 'square';
            osc.frequency.setValueAtTime(freq, t0);
            if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(o.gain || 0.03, t0 + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g); g.connect(actx.destination);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    const sfx = {
        twang: () => tone(196, 0.18, { type: 'triangle', to: 120, gain: 0.04 }),
        thud: () => tone(110, 0.09, { type: 'triangle', gain: 0.03 }),
        hit: () => tone(260, 0.14, { type: 'sawtooth', to: 120 }),
        head: () => { tone(880, 0.06); tone(1320, 0.12, { delay: 0.06 }); },
        win: () => { tone(523, 0.1); tone(659, 0.1, { delay: 0.1 }); tone(784, 0.1, { delay: 0.2 }); tone(1046, 0.25, { delay: 0.3 }); },
        lose: () => tone(300, 0.4, { to: 90, type: 'sawtooth' })
    };

    // ---------------------------------------------------------------
    // state
    // ---------------------------------------------------------------
    let winRef = null, root = null, cv = null, ctx = null, wrap = null, over = null, topEl = null, statusEl = null, barEl = null;
    let G = null, raf = 0, last = 0, dpr = 1, cssW = 0, cssH = 0, fitAt = 0, overKind = '', topKey = '', skyGrad = null, skyH = 0, mistGrad = null, mistAt = 0;
    let anim = null;                 // { fl, to, seat, acc, hold, trail, tn }
    let drag = null;                 // { id, sx, sy }
    const cam = { x: 400, y: 300, sc: 1 };
    const pops = [];                 // floating words: { text, x, y, t0, col }
    const clouds = [];
    for (let i = 0; i < 6; i++) clouds.push({ u: i * 420 + 80, y: 0.08 + (i * 37 % 23) / 100, s: 0.7 + (i * 13 % 7) / 10 });
    const trailX = new Float32Array(48), trailY = new Float32Array(48);

    function onTop() {
        if (!winRef || !winRef.win || winRef.win.style.display === 'none') return false;
        const z = +winRef.win.style.zIndex || 0;
        return ![...document.querySelectorAll('.app-window, .ie-window')].some(w => w !== winRef.win && w.style.display !== 'none' && (+w.style.zIndex || 0) > z);
    }
    function ensureWindow() {
        ensureCss();
        if (winRef && winRef.win && document.getElementById(winRef.win.id)) {
            if (winRef.win.style.display === 'none') winRef.win.style.display = '';
            if (typeof ieHighestZ === 'number') { ieHighestZ++; winRef.win.style.zIndex = ieHighestZ; }
            return winRef;
        }
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : (window.innerWidth || 1000);
        winRef = createAppWindow('arrowz 98', { icon: 'emoji_events', width: min(940, vw - 20) });
        winRef.body.classList.add('bw-body');
        winRef.win.classList.add('arrowz-window');
        const vh0 = document.documentElement.clientHeight || 800;
        if (vw >= 768) winRef.win.style.top = (vh0 < 900 ? 8 : 30) + 'px';
        const prev = winRef.win._cleanup;
        winRef.win._cleanup = () => {
            // settle() saves once an arrow has landed; one still in the air counts
            // too, except the last of a match, which has not been scored yet
            if (G && G.mode === 'solo' && G.s.phase !== 'over') saveSolo();
            leaveOnline();
            stopTimers();
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('resize', onResize);
            G = null; anim = null; drag = null; root = null; winRef = null; cv = null; ctx = null; skyGrad = null; overKind = ''; topKey = '';
            if (prev) prev();
        };
        root = winRef.body;
        root.innerHTML = `
            <div class="bw-app" tabindex="0">
                <div class="bw-top"></div>
                <div class="bw-wrap">
                    <canvas class="bw-canvas" aria-label="the field: drag back to draw the bow, let go to shoot"></canvas>
                    <div class="bw-over"></div>
                </div>
                <div class="bw-bar">
                    <div class="bw-status" aria-live="polite"></div>
                    <button class="bw-btn go" data-act="shoot">shoot</button>
                    <button class="bw-btn" data-act="help">help</button>
                    <button class="bw-btn" data-act="menu">menu</button>
                </div>
            </div>`;
        cv = root.querySelector('.bw-canvas');
        ctx = cv.getContext('2d');
        wrap = root.querySelector('.bw-wrap');
        over = root.querySelector('.bw-over');
        topEl = root.querySelector('.bw-top');
        statusEl = root.querySelector('.bw-status');
        barEl = root.querySelector('.bw-bar');
        barEl.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) command(b.dataset.act, b); });
        over.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) command(b.dataset.act, b); });
        cv.addEventListener('pointerdown', onDown);
        cv.addEventListener('pointermove', onMove);
        cv.addEventListener('pointerup', onUp);
        cv.addEventListener('pointercancel', () => { drag = null; });
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('resize', onResize);
        last = performance.now();
        const tick = now => { raf = requestAnimationFrame(tick); frame(now); };
        raf = requestAnimationFrame(tick);
        return winRef;
    }
    function onResize() { fitAt = 0; }

    // the field fills the window's width; never taller than the screen has room for
    function fit(now) {
        if (fitAt && now - fitAt < 300) return;
        fitAt = now;
        const ww = wrap.clientWidth;
        if (!ww) return;
        const vh = document.documentElement.clientHeight || 700;
        const top = wrap.getBoundingClientRect().top;
        const tb = document.getElementById('taskbar');
        const floor0 = tb && tb.getBoundingClientRect().top > vh / 2 ? tb.getBoundingClientRect().top : vh;
        const below = (barEl ? barEl.offsetHeight : 30) + 16;
        const room = max(200, floor0 - max(0, top) - below);
        const portrait = ww < 560;
        const h = round(clamp(room, 200, ww * (portrait ? 1.45 : 0.6)));
        const k = min(2, window.devicePixelRatio || 1);
        if (cv.style.height !== h + 'px') cv.style.height = h + 'px';
        const bw = round(ww * k), bh = round(h * k);
        if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; skyGrad = null; }
        dpr = bw / ww;
        cssW = ww; cssH = h;
        // a phone sees a little more of the world than its few pixels would
        cam.sc = max(cssH / (portrait ? 700 : 560), cssW / 1500);
    }

    // ---------------------------------------------------------------
    // the match
    // ---------------------------------------------------------------
    function makeGame(o) {
        return {
            s: o.s, vis: clone(o.s), mode: o.mode || 'solo', me: o.me || 0, isHost: o.mode !== 'online' || !!o.isHost,
            bots: o.bots, names: o.names, level: o.level || 'normal', session: o.session || null, seatIds: o.seatIds || [],
            unsubs: [], mid: 0, seq: 0, ack: 0, pend: null, sentAt: 0, recorded: false, settled: '', ff: 1,
            humanFoe: !!o.humanFoe, brs: (floor(random() * 4294967295) >>> 0) || 5,
            aim: [{ a: 450, p: 600 }, { a: 450, p: 600 }],     // what each side's bow shows
            lastAim: [null, null], aimAt: [0, 0], botTimer: 0, advTimer: 0, botPull: null, fade: 0
        };
    }
    function startSolo(o) {
        stopTimers();
        anim = null;
        const p = prefs();
        const level = (o && o.level) || p.level, best = (o && o.best) || p.best;
        const s = (o && o.s) || S.newMatch({ seed: (floor(random() * 4294967295) >>> 0) || 1, best });
        G = makeGame({ s, mode: 'solo', me: 0, bots: [null, level], names: ['you', BOT_NAMES[level]], level });
        if (o && o.aim) G.aim[0] = o.aim;
        closeOver();
        snapCamera();
        settle();
    }
    const myTurn = () => !!(G && G.vis.phase === 'aim' && G.vis.turn === G.me && G.s.phase === 'aim' && G.s.turn === G.me && !G.bots[G.me]);
    const canAim = () => !!(myTurn() && !anim && !G.pend && !overKind);

    // a shot, by whoever owns the match (the host, or solo)
    function doShot(seat, a, p) {
        const g = G;
        if (!g || !g.isHost) return false;
        const r = S.shoot(g.s, seat, a, p);
        if (r.error) return false;
        g.lastAim[seat] = { a, p };
        broadcast();
        sync();
        return true;
    }
    // my own shot from the bow on screen
    function fire() {
        if (!canAim()) return;
        const a = clamp(round(G.aim[G.me].a), S.ANGLE_MIN, S.ANGLE_MAX), p = clamp(round(G.aim[G.me].p), S.POWER_MIN, S.POWER_MAX);
        G.aim[G.me] = { a, p };
        if (G.isHost) { doShot(G.me, a, p); return; }
        G.seq++;
        G.pend = { a, p, n: G.seq, at: performance.now() };
        G.lastAim[G.me] = { a, p };
        sendIntent();
        say('shooting...');
    }
    function sendIntent() {
        const g = G;
        if (!g || !g.pend || !g.session || !g.session.alive) return;
        g.pend.at = performance.now();
        g.session.sendToHost('arrowz:shoot', { a: g.pend.a, p: g.pend.p, n: g.pend.n, mid: g.mid });
    }

    // bring the picture up to the match: fly the one new arrow, or just jump
    function sync() {
        const g = G;
        if (!g || anim) return;
        const s = g.s, v = g.vis;
        if (s.v === v.v && s.round === v.round && s.shots === v.shots) { settle(); return; }
        if (s.last && s.ts === v.ts && s.round === v.round && s.shots === v.shots + 1 && s.last.n === v.shots) {
            const L = s.last;
            anim = { fl: S.flight(v, L.seat, L.a, L.p, L.wind), to: clone(s), seat: L.seat, acc: 0, hold: 0, tn: 0 };
            g.aim[L.seat] = { a: L.a, p: L.p };
            g.botPull = null;
            sfx.twang();
            say(nameOf(L.seat) + (L.seat === g.me ? ' let fly...' : ' lets fly...'));
            return;
        }
        if (s.round !== v.round) g.fade = 1;
        g.vis = clone(s);
        snapCamera();
        settle();
    }
    // the arrow is down: show what it did
    function landed() {
        const g = G, a = anim, L = a.to.last;
        g.vis = a.to;
        const t = S.terrainOf(g.vis.ts), now = performance.now();
        const words = { head: 'headshot!', body: 'hit', legs: 'in the leg', ground: '', off: 'gone...' };
        if (L.dmg) {
            const f = t.feet[1 - L.seat];
            pops.push({ text: words[L.kind] + ' -' + L.dmg, x: f[0] / FX, y: f[1] / FX + 80, t0: now, col: L.kind === 'head' ? '#ffe040' : '#ffffff' });
            (L.kind === 'head' ? sfx.head : sfx.hit)();
            g.hitAt = Object.assign(g.hitAt || {}, { [1 - L.seat]: now });
            if (g.vis.hp[1 - L.seat] <= 0) g.deathAt = Object.assign(g.deathAt || {}, { [1 - L.seat]: now });
        } else {
            if (L.kind === 'off') pops.push({ text: 'gone...', x: a.fl.x / FX, y: a.fl.y / FX, t0: now, col: '#ffffff' });
            else sfx.thud();
        }
        if (L.kind === 'head' && L.seat === g.me && !g.bots[g.me]) unlock('arrowz_headshot');
        if (g.pend && L.seat === g.me) g.pend = null;
        a.hold = now + 900 / g.ff;
    }
    // once per state the picture has caught up with: whose turn, the bot, the round, the end
    function settle() {
        const g = G;
        if (!g || anim) return;
        const v = g.vis;
        if (v.v !== g.s.v) return;
        const key = g.mid + ':' + v.round + ':' + v.v + ':' + g.bots.join();
        if (g.settled === key) return;
        g.settled = key;
        clearTimeout(g.botTimer); g.botTimer = 0;
        if (g.mode === 'solo') saveSolo();
        if (v.phase === 'over') { showResult(); return; }
        if (v.phase === 'round') {
            const w = v.roundWinner;
            say(w === g.me && !g.bots[g.me] ? 'you take round ' + v.round + '. new islands...' : nameOf(w) + ' takes round ' + v.round + '. new islands...');
            if (g.isHost) { clearTimeout(g.advTimer); g.advTimer = setTimeout(() => { if (G === g && S.advance(g.s)) { broadcast(); sync(); } }, 1900 / g.ff); }
            return;
        }
        const t = v.turn;
        if (t === g.me && !g.bots[g.me]) say((v.rshots === 0 ? 'round ' + v.round + '. ' : '') + 'your shot: drag back and let go, or arrows and space.');
        else say((v.rshots === 0 ? 'round ' + v.round + '. ' : '') + nameOf(t) + (g.bots[t] ? ' is aiming...' : ' is drawing the bow...'));
        if (g.isHost && g.bots[t]) scheduleBot(g, t);
    }
    function scheduleBot(g, seat) {
        g.botTimer = setTimeout(() => {
            if (G !== g || anim || g.s.phase !== 'aim' || g.s.turn !== seat || !g.bots[seat]) return;
            const o = { r: g.brs };
            const b = S.botAim(g.s, seat, g.bots[seat], () => S.nextRand(o, 'r'));
            g.brs = o.r;
            const from = g.aim[seat];
            g.botPull = { seat, from: { a: from.a, p: 0 }, to: b, t0: performance.now(), dur: 650 / g.ff };
            g.botTimer = setTimeout(() => {
                if (G !== g || g.s.phase !== 'aim' || g.s.turn !== seat || !g.bots[seat]) return;
                g.botPull = null;
                doShot(seat, b.a, b.p);
            }, 700 / g.ff);
        }, 550 / g.ff);
    }
    function stopTimers() {
        if (!G) return;
        clearTimeout(G.botTimer); clearTimeout(G.advTimer);
        G.botTimer = G.advTimer = 0;
    }
    function saveSolo() {
        const g = G;
        if (!g || g.mode !== 'solo') return;
        if (g.s.phase === 'over') drop(SAVE_KEY);
        else writeJson(SAVE_KEY, { s: g.s, level: g.level, aim: g.aim[0] });
    }
    function loadSave() {
        const sv = readJson(SAVE_KEY);
        return sv && S.validSnapshot(sv.s) && sv.s.phase !== 'over' && S.LEVELS.includes(sv.level) ? sv : null;
    }
    const nameOf = seat => (G ? G.names[seat] : '');

    function showResult() {
        const g = G, v = g.vis;
        const won = v.winner === g.me && !g.bots[g.me];
        const foe = 1 - g.me;
        if (!g.recorded) {
            g.recorded = true;
            const t = v.tally[g.me];
            record(m => {
                m.matches++; if (won) m.wins++;
                m.shots += t.shots; m.hits += t.head + t.body + t.legs; m.heads += t.head;
                if (g.mode === 'online') { m.online++; if (won) m.onlineWins++; }
            });
            if (won) {
                unlock('arrowz_win');
                if (g.mode === 'online' && g.humanFoe && !g.bots[foe]) unlock('arrowz_online');
                sfx.win();
            } else sfx.lose();
            if (g.mode === 'solo') drop(SAVE_KEY);
        }
        const t = v.tally[g.me], hits = t.head + t.body + t.legs;
        const score = v.wins[g.me] + ' - ' + v.wins[foe];
        say(won ? 'you win ' + score + '.' : nameOf(foe) + ' wins ' + score + '.');
        const online = g.mode === 'online';
        const again = online
            ? (g.isHost && g.session ? '<button class="bw-btn go" data-act="rematch">rematch</button>' : g.session ? '' : '<button class="bw-btn go" data-act="again">play the bot</button>')
            : '<button class="bw-btn go" data-act="again">again</button>';
        openOver('result', panel(won ? 'victory' : 'defeat', `
            <div class="bw-big" data-won="${won ? 1 : 0}">${won ? 'you win' : esc(nameOf(foe)) + ' wins'} ${score}</div>
            <p class="bw-sub">${won ? 'the last one standing is you.' : 'you are lying in the grass with an arrow in you.'}<br>
            your arrows ${t.shots}, hits ${hits}${t.head ? ' (' + t.head + ' in the head)' : ''}.</p>
            ${online && !g.isHost && g.session ? '<p class="bw-note">the host can start a rematch.</p>' : ''}
            <div class="bw-btns"><button class="bw-btn" data-act="look">look at the field</button><button class="bw-btn" data-act="menu">${online ? 'leave' : 'menu'}</button>${again}</div>`));
    }

    // ---------------------------------------------------------------
    // dialogs
    // ---------------------------------------------------------------
    const panel = (title, inner) => `<div class="bw-panel" role="dialog" aria-label="${esc(title)}"><div class="bw-panel-bar">${esc(title)}</div><div class="bw-panel-in">${inner}</div></div>`;
    function openOver(kind, html) {
        overKind = kind;
        over.innerHTML = html;
        over.classList.add('on');
        drag = null;
        const go = over.querySelector('.bw-btn.go') || over.querySelector('button');
        if (go) go.focus({ preventScroll: true });
    }
    function closeOver() {
        overKind = '';
        if (!over) return;
        over.classList.remove('on');
        over.innerHTML = '';
        const app = root && root.querySelector('.bw-app');
        if (app) app.focus({ preventScroll: true });
    }
    function menu() {
        if (G && G.mode === 'online') { leaveOnline(); G = null; }
        stopTimers();
        anim = null;
        if (G && G.mode === 'solo') saveSolo();
        const p = prefs(), st = stats(), sv = loadSave();
        const seg = (act, list, cur) => list.map(([v, l]) => `<button class="bw-btn" data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('');
        say('arrowz 98');
        openOver('menu', panel('arrowz 98', `
            <div class="bw-logo">arrowz<span>98</span></div>
            <p class="bw-sub">goal: two hooded rangers, two floating islands, one arrow a turn. drop the other one first.</p>
            <div class="bw-row"><span>bot</span><span class="bw-seg">${seg('level', [['easy', 'straw'], ['normal', 'yeoman'], ['hard', 'tell']], p.level)}</span></div>
            <div class="bw-row"><span>match</span><span class="bw-seg">${seg('best', [[1, 'one round'], [3, 'best of 3'], [5, 'best of 5']], p.best)}</span></div>
            <div class="bw-btns">
                <button class="bw-btn" data-act="help">how to play</button>
                <button class="bw-btn" data-act="online">play online</button>
                ${sv ? '<button class="bw-btn" data-act="new">new match</button><button class="bw-btn go" data-act="continue">continue</button>' : '<button class="bw-btn go" data-act="new">shoot the bot</button>'}
            </div>
            <p class="bw-note">${st.matches ? `matches ${st.matches}, won ${st.wins} · arrows ${st.shots}, hits ${st.hits}, heads ${st.heads}` : 'no matches yet. the bot has been practising on apples.'}${st.online ? `<br>online ${st.online}, won ${st.onlineWins}` : ''}</p>`));
    }
    let helpBack = '';
    function help() {
        helpBack = overKind === 'menu' ? 'menu' : '';
        openOver('help', panel('how to play arrowz', `
            <div class="bw-help"><ul>
                <li><b>drag back</b> anywhere on the field and let go, like a slingshot: the direction is the angle, the length is the power. the dotted line shows your last shot.</li>
                <li>keys: <b>up/down</b> angle, <b>left/right</b> power (shift for big steps), <b>space</b> or <b>enter</b> shoots.</li>
                <li>the other ranger is far off: the camera follows your arrow, and the strip at the top shows where everybody is.</li>
                <li><b>wind</b> pushes the arrow sideways all the way; it shifts a little every shot. watch the leaves, the banners and the sock in the corner. gravity does the rest.</li>
                <li>a <b>head</b> takes 60, the <b>body</b> 34, the <b>legs</b> 20, out of 100. drop the other ranger to take the round; new islands every round.</li>
                <li>online the host resolves every arrow and both screens fly the same one.</li>
            </ul></div>
            <div class="bw-btns"><button class="bw-btn go" data-act="closehelp">got it</button></div>`));
    }

    function command(act, el) {
        switch (act) {
            case 'level': savePrefs({ level: el.dataset.v }); over.querySelectorAll('[data-act=level]').forEach(b => b.setAttribute('aria-pressed', String(b === el))); break;
            case 'best': savePrefs({ best: +el.dataset.v }); over.querySelectorAll('[data-act=best]').forEach(b => b.setAttribute('aria-pressed', String(b === el))); break;
            case 'new': drop(SAVE_KEY); startSolo(); break;
            case 'continue': { const sv = loadSave(); if (sv) startSolo({ s: sv.s, level: sv.level, aim: sv.aim && S.legalShot(sv.aim.a, sv.aim.p) ? sv.aim : null }); else startSolo(); break; }
            case 'again': startSolo(); break;
            case 'help': help(); break;
            case 'closehelp': if (helpBack === 'menu') menu(); else closeOver(); break;
            case 'menu': menu(); break;
            case 'look': closeOver(); break;
            case 'shoot': fire(); break;
            case 'rematch': if (G && G.isHost && G.mode === 'online') rematch(); break;
            case 'online': if (typeof openNetplay === 'function') openNetplay({ gameId: 'arrowz' }); else if (window.Netplay && Netplay.openLobby) Netplay.openLobby({ gameId: 'arrowz' }); break;
        }
    }
    function say(t) { if (statusEl) statusEl.textContent = t; }

    // ---------------------------------------------------------------
    // input: drag back to draw, let go to shoot
    // ---------------------------------------------------------------
    const dragFull = () => clamp(min(cssW, cssH) * 0.42, 110, 240);
    function aimFromDrag(sx, sy, x, y) {
        const dx = sx - x, dy = sy - y, len = sqrt(dx * dx + dy * dy);
        const d = S.dirOf(G.me);
        let deg = atan2(-dy, dx * d) * 180 / PI;
        if (deg > 90) deg = deg > 135 ? -30 : 90;
        if (deg < -30) deg = deg < -135 ? 90 : -30;
        return { a: clamp(round(deg * 10), S.ANGLE_MIN, S.ANGLE_MAX), p: clamp(round(len / dragFull() * 1000), S.POWER_MIN, S.POWER_MAX), len };
    }
    function onDown(e) {
        if (!canAim()) {
            if (G && !overKind && !anim && !myTurn()) say(G.vis.phase === 'aim' ? 'not your turn: ' + nameOf(G.vis.turn) + ' is shooting.' : statusEl.textContent);
            return;
        }
        e.preventDefault();
        try { cv.setPointerCapture(e.pointerId); } catch (err) { }
        drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, len: 0, from: Object.assign({}, G.aim[G.me]) };
    }
    function onMove(e) {
        if (!drag || e.pointerId !== drag.id) return;
        e.preventDefault();
        const r = aimFromDrag(drag.sx, drag.sy, e.clientX, e.clientY);
        drag.len = r.len;
        if (r.len >= 6) { G.aim[G.me] = { a: r.a, p: r.p }; sendAim(); }
    }
    function onUp(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const r = aimFromDrag(drag.sx, drag.sy, e.clientX, e.clientY);
        const d = drag;
        drag = null;
        if (r.len >= 12 && canAim()) { G.aim[G.me] = { a: r.a, p: r.p }; fire(); }
        else if (G) { G.aim[G.me] = d.from; say('drag further back to shoot: the longer the pull, the harder the shot.'); }
    }
    function onKey(e) {
        if (!winRef || !onTop()) return;
        const tag = (e.target && e.target.tagName) || '';
        if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
        if (overKind) {
            if (e.key === 'Escape' && overKind !== 'menu' && G) { e.preventDefault(); if (overKind === 'help' && helpBack === 'menu') menu(); else closeOver(); }
            return;
        }
        if (!G) return;
        const k = e.key, big = e.shiftKey;
        const aim = G.aim[G.me];
        if (k === 'ArrowUp' || k === 'ArrowDown') {
            e.preventDefault();
            if (!canAim()) return;
            aim.a = clamp(aim.a + (k === 'ArrowUp' ? 1 : -1) * (big ? 50 : 10), S.ANGLE_MIN, S.ANGLE_MAX);
            sendAim();
        } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
            e.preventDefault();
            if (!canAim()) return;
            aim.p = clamp(aim.p + (k === 'ArrowRight' ? 1 : -1) * (big ? 50 : 10), S.POWER_MIN, S.POWER_MAX);
            sendAim();
        } else if (k === ' ' || k === 'Enter') {
            if (e.target && e.target.closest && e.target.closest('button')) return;
            e.preventDefault();
            fire();
        } else if (k === 'h' || k === 'H') help();
        else if (k === 'Escape') { e.preventDefault(); menu(); }
    }

    // ---------------------------------------------------------------
    // the camera and the picture
    // ---------------------------------------------------------------
    function camTarget() {
        const g = G, t = S.terrainOf(g.vis.ts);
        const vw = cssW / cam.sc, vh = cssH / cam.sc;
        if (anim) {
            const fl = anim.fl;
            const ax = fl.x / FX, ay = fl.y / FX;
            if (anim.hold) return [ax, ay + vh * 0.12];
            return [ax + fl.vx / FX * 6, ay + fl.vy / FX * 4];
        }
        const seat = g.vis.phase === 'aim' ? g.vis.turn : g.vis.phase === 'round' || g.vis.phase === 'over' ? 1 - (g.vis.roundWinner < 0 ? g.vis.turn : g.vis.roundWinner) : g.me;
        const f = t.feet[seat];
        return [f[0] / FX + S.dirOf(seat) * vw * 0.22, f[1] / FX + vh * 0.12];
    }
    function clampCam() {
        const vw = cssW / cam.sc, vh = cssH / cam.sc;
        cam.x = clamp(cam.x, vw / 2 - 160, S.WORLD + 160 - vw / 2);
        cam.y = max(cam.y, vh / 2 - 40);
    }
    let needSnap = false;
    function snapCamera() {
        needSnap = !cssW;
        if (!G || !cssW) return;
        const [x, y] = camTarget();
        cam.x = x; cam.y = y;
        clampCam();
    }
    const W2S = (wx, wy) => [(wx - cam.x) * cam.sc + cssW / 2, cssH / 2 - (wy - cam.y) * cam.sc];

    function frame(now) {
        if (!cv || !wrap) return;
        const dt = min(0.05, (now - last) / 1000);
        last = now;
        fit(now);
        if (!cssW) return;
        if (needSnap) snapCamera();
        const g = G;
        if (g) {
            // the arrow in flight
            if (anim) {
                if (!anim.hold) {
                    anim.acc += dt * STEPS_PER_S * g.ff;
                    while (anim.acc >= 1 && !anim.fl.kind) {
                        anim.acc -= 1;
                        anim.fl.step();
                        if ((anim.fl.steps & 1) === 0) { const i = anim.tn % 48; trailX[i] = anim.fl.x / FX; trailY[i] = anim.fl.y / FX; anim.tn++; }
                    }
                    if (anim.fl.kind) landed();
                } else if (now >= anim.hold) { anim = null; sync(); }
            }
            // the bot draws its bow
            const bp = g.botPull;
            if (bp) {
                const k = clamp((now - bp.t0) / bp.dur, 0, 1);
                g.aim[bp.seat] = { a: bp.from.a + (bp.to.a - bp.from.a) * k, p: bp.to.p * k };
            }
            // the online chores: resend what has not been answered
            if (g.mode === 'online' && g.session) {
                if (g.isHost && now - g.sentAt > 4000) broadcast();
                if (!g.isHost && g.pend && now - g.pend.at > 3000) sendIntent();
            }
            const [tx, ty] = camTarget();
            const k = 1 - exp(-dt * (anim && !anim.hold ? 9 : 4));
            cam.x += (tx - cam.x) * k;
            cam.y += (ty - cam.y) * k;
            clampCam();
            if (g.fade > 0) g.fade = max(0, g.fade - dt * 2.2);
        }
        for (let i = 0; i < clouds.length; i++) clouds[i].u += ((g ? g.vis.wind : 1) * 9 + 4) * dt;
        leafDrift(dt, now);
        draw(now);
        refreshTop();
    }

    function draw(now) {
        const c = ctx, g = G;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (!skyGrad || skyH !== cssH) {
            skyH = cssH;
            skyGrad = c.createLinearGradient(0, 0, 0, cssH);
            skyGrad.addColorStop(0, '#22506a');
            skyGrad.addColorStop(0.5, '#7fb8b2');
            skyGrad.addColorStop(1, '#eef0d8');
            mistGrad = null;
        }
        c.fillStyle = skyGrad;
        c.fillRect(0, 0, cssW, cssH);
        // a pale morning sun, then far islands drifting in the haze
        const sc = cam.sc;
        const sx = cssW * 0.72 - cam.x * sc * 0.03, sy = cssH * 0.26 + cam.y * sc * 0.05;
        c.fillStyle = 'rgba(255,250,220,.22)';
        c.beginPath(); c.arc(sx, sy, 44 * sc + 16, 0, PI * 2); c.fill();
        c.fillStyle = '#fffbe4';
        c.beginPath(); c.arc(sx, sy, 24 * sc + 7, 0, PI * 2); c.fill();
        const hz = cssH / 2 + (cam.y - 220) * sc * 0.5;
        farIslands(c, hz - 70 * sc, 0.12, 0.7, '#a6cbc2', 0);
        farIslands(c, hz - 10 * sc, 0.3, 1, '#86b2aa', 3);
        for (let i = 0; i < clouds.length; i++) {
            const cl = clouds[i], span = cssW + 400;
            const x = ((cl.u - cam.x * sc * 0.5) % span + span) % span - 200, y = cl.y * cssH + cam.y * sc * 0.1;
            c.fillStyle = 'rgba(250,252,244,.5)';
            c.beginPath();
            c.ellipse(x, y, 62 * cl.s, 7 * cl.s, 0, 0, PI * 2);
            c.ellipse(x + 34 * cl.s, y - 4 * cl.s, 34 * cl.s, 6 * cl.s, 0, 0, PI * 2);
            c.fill();
        }
        // the valley far below, lost in the mist
        if (!mistGrad || mistAt !== round(hz)) {
            mistAt = round(hz);
            mistGrad = c.createLinearGradient(0, hz, 0, cssH);
            mistGrad.addColorStop(0, 'rgba(238,242,228,0)');
            mistGrad.addColorStop(1, 'rgba(238,242,228,.85)');
        }
        c.fillStyle = mistGrad;
        c.fillRect(0, hz, cssW, cssH - hz);
        if (!g) { attract(c, now); leafFall(c); return; }
        const v = g.vis, t = S.terrainOf(v.ts), under = crustOf(t);
        // the world, y up, in px
        c.setTransform(dpr * sc, 0, 0, -dpr * sc, dpr * (cssW / 2 - cam.x * sc), dpr * (cssH / 2 + cam.y * sc));
        const vw = cssW / sc;
        const i0 = max(0, floor((cam.x - vw / 2) / S.COL) - 1), i1 = min(S.NCOL - 1, Math.ceil((cam.x + vw / 2) / S.COL) + 1);
        const H = i => t.h[i] / FX;
        // the islands: a run of floating rocks along the line of the ground,
        // grass and soil on top, each hanging to its own point in the mist
        const lo = under.lo;
        for (let n = 0; n < under.rocks.length; n++) {
            const r = under.rocks[n];
            if (r.b < i0 || r.a > i1) continue;
            const xa = r.a * S.COL, xb = r.b * S.COL, w = xb - xa;
            c.beginPath();
            if (r.a === 0) { c.moveTo(-60, H(0) - 10); c.lineTo(-30, H(0)); } else c.moveTo(xa, H(r.a));
            for (let i = r.a + 1; i <= r.b; i++) c.lineTo(i * S.COL, H(i));
            if (r.b === S.NCOL - 1) { c.lineTo(S.WORLD + 30, H(r.b)); c.lineTo(S.WORLD + 60, H(r.b) - 10); }
            c.lineTo(xb - w * 0.18, r.low - r.d * 0.4);
            c.lineTo(xb - w * 0.4, r.low - r.d * 0.75);
            c.lineTo(r.tx, r.low - r.d);
            c.lineTo(xa + w * 0.3, r.low - r.d * 0.6);
            c.lineTo(xa + w * 0.12, r.low - r.d * 0.3);
            c.closePath();
            c.fillStyle = '#7d7468'; c.fill();
            c.fillStyle = 'rgba(40,30,20,.22)';
            c.beginPath();
            c.moveTo(r.tx, r.low - r.d); c.lineTo(xb - w * 0.4, r.low - r.d * 0.75); c.lineTo(xb - w * 0.18, r.low - r.d * 0.4); c.lineTo(xb, H(r.b) - 14);
            c.closePath(); c.fill();
            // a hanging root or two
            c.strokeStyle = '#4e5a32'; c.lineWidth = 1.3;
            c.beginPath(); c.moveTo(r.tx, r.low - r.d); c.lineTo(r.tx + 2, r.low - r.d - 10 - r.k % 12);
            c.moveTo(xa + w * 0.3, r.low - r.d * 0.6); c.lineTo(xa + w * 0.3 - 1, r.low - r.d * 0.6 - 6 - r.k % 7); c.stroke();
        }
        c.lineJoin = 'round';
        c.strokeStyle = '#7a5634'; c.lineWidth = 14;
        c.beginPath();
        for (let i = i0; i <= i1; i++) (i === i0 ? c.moveTo : c.lineTo).call(c, i * S.COL, H(i) - 8);
        c.stroke();
        c.strokeStyle = '#4c9a3a'; c.lineWidth = 7;
        c.beginPath();
        for (let i = i0; i <= i1; i++) (i === i0 ? c.moveTo : c.lineTo).call(c, i * S.COL, H(i) - 2.5);
        c.stroke();
        c.strokeStyle = '#8ed25a'; c.lineWidth = 2.2;
        c.beginPath();
        for (let i = i0; i <= i1; i++) (i === i0 ? c.moveTo : c.lineTo).call(c, i * S.COL, H(i));
        c.stroke();
        // tufts
        c.strokeStyle = '#5eae44'; c.lineWidth = 1.4;
        c.beginPath();
        for (let i = i0; i <= i1; i++) {
            const k = hh(i * 31 + 1);
            if (k % 3) continue;
            const x = i * S.COL + (k >> 3) % 6, y = H(i) - 1;
            c.moveTo(x - 2, y); c.lineTo(x - 3, y + 5); c.moveTo(x, y); c.lineTo(x + 1, y + 7); c.moveTo(x + 2, y); c.lineTo(x + 4, y + 4);
        }
        c.stroke();
        // the lower rock fades into the valley mist
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const fogTop = cssH / 2 - (lo - 40 - cam.y) * sc;
        if (fogTop < cssH) {
            const fog = c.createLinearGradient(0, fogTop, 0, fogTop + 220 * sc + 40);
            fog.addColorStop(0, 'rgba(232,240,226,0)');
            fog.addColorStop(1, 'rgba(232,240,226,.92)');
            c.fillStyle = fog;
            c.fillRect(0, max(0, fogTop), cssW, cssH - max(0, fogTop));
        }
        c.setTransform(dpr * sc, 0, 0, -dpr * sc, dpr * (cssW / 2 - cam.x * sc), dpr * (cssH / 2 + cam.y * sc));
        // the watchtowers, then arrows in the ground
        for (let seat = 0; seat < 2; seat++) tower(c, seat, t.feet[seat], v.wind, now);
        for (let i = 0; i < v.arrows.length; i++) {
            const a = v.arrows[i];
            if (a.on === -1) arrowShape(c, a.x / FX, a.y / FX, a.vx, a.vy, 5, false, a.vx >= 0 ? 0 : 1);
        }
        // the rangers, with whatever is stuck in them
        for (let seat = 0; seat < 2; seat++) archer(c, seat, t.feet[seat], now);
        // the aim guides
        if (canAim()) {
            const h = S.handOf(t, g.me), d = S.dirOf(g.me);
            const la = g.lastAim[g.me];
            if (la) guide(c, h, d, la.a, la.p, 'rgba(255,255,255,.35)');
            guide(c, h, d, g.aim[g.me].a, g.aim[g.me].p, 'rgba(255,255,255,.9)');
        }
        // the arrow in flight and its trail
        if (anim) {
            const n = min(anim.tn, 48);
            c.fillStyle = 'rgba(255,255,240,.6)';
            for (let j = 0; j < n; j++) { const i = (anim.tn - 1 - j) % 48; c.fillRect(trailX[i] - 1.2, trailY[i] - 1.2, 2.4, 2.4); }
            // once down, the arrow lives in vis.arrows (landed() swapped the state in)
            if (!anim.fl.kind) arrowShape(c, anim.fl.x / FX, anim.fl.y / FX, anim.fl.vx, anim.fl.vy, 0, true, anim.seat);
        }
        // the words, the bars, the strip at the top: in screen pixels
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        leafFall(c);
        for (let seat = 0; seat < 2; seat++) label(c, seat, t.feet[seat]);
        for (let i = pops.length - 1; i >= 0; i--) {
            const p = pops[i], k = (now - p.t0) / 1300;
            if (k >= 1) { pops.splice(i, 1); continue; }
            const [x, y] = W2S(p.x, p.y);
            c.globalAlpha = 1 - k * k;
            c.font = 'bold 15px Tahoma, sans-serif';
            c.textAlign = 'center';
            c.fillStyle = '#000';
            c.fillText(p.text, x + 1, y - k * 34 + 1);
            c.fillStyle = p.col;
            c.fillText(p.text, x, y - k * 34);
            c.globalAlpha = 1;
        }
        offscreen(c, t);
        hud(c, t, v);
        if (canAim()) readout(c, t);
        if (g.fade > 0) { c.fillStyle = 'rgba(0,0,0,' + g.fade.toFixed(3) + ')'; c.fillRect(0, 0, cssW, cssH); }
    }
    // a small fixed hash, for the look only
    function hh(a) {
        a = (a ^ 61) ^ (a >>> 16); a = (a + (a << 3)) | 0; a ^= a >>> 4;
        a = Math.imul(a, 0x27d4eb2d); a ^= a >>> 15;
        return a >>> 0;
    }
    // the rocks the ground is made of, worked out once a terrain
    const crusts = new Map();
    function crustOf(t) {
        let u = crusts.get(t.ts);
        if (u) return u;
        let lo = Infinity;
        for (let i = 0; i < S.NCOL; i++) lo = min(lo, t.h[i] / FX);
        // cut the ground into rocks 6 to 16 columns wide, never under a tower
        const towers = t.feet.map(f => f[0] / FX / S.COL), rocks = [];
        let a = 0, n = 0;
        while (a < S.NCOL - 1) {
            const k = hh((t.ts | 0) * 31 + n * 7919);
            let b = min(S.NCOL - 1, a + 6 + k % 11);
            for (const tc of towers) if (abs(b - tc) < 6) b = min(S.NCOL - 1, round(tc) + 6);
            if (S.NCOL - 1 - b < 5) b = S.NCOL - 1;
            let low = Infinity;
            for (let i = a; i <= b; i++) low = min(low, t.h[i] / FX);
            const w = (b - a) * S.COL;
            rocks.push({ a, b, low: low - 12, d: 26 + w * 0.42 + (k >> 8) % 24, tx: (a + b) / 2 * S.COL + ((k >> 4) % 17 - 8), k });
            a = b; n++;
        }
        u = { lo, rocks };
        if (crusts.size > 8) crusts.clear();
        crusts.set(t.ts, u);
        return u;
    }
    // islands far off, a pointed rock under each, in the haze
    function farIslands(c, base, par, k, col, ph) {
        const sc = cam.sc, span = cssW + 420;
        c.fillStyle = col;
        for (let n = 0; n < 4; n++) {
            const w = (60 + (n * 37 + ph * 11) % 50) * k * (0.6 + sc * 0.5), hgt = w * 0.9;
            const x = ((n * 310 + ph * 97 - cam.x * sc * par) % span + span) % span - 200;
            const y = base + ((n * 53 + ph * 29) % 60) * k;
            c.beginPath();
            c.moveTo(x - w, y);
            c.quadraticCurveTo(x, y - w * 0.22, x + w, y);
            c.lineTo(x + w * 0.45, y + hgt * 0.45);
            c.lineTo(x + w * 0.08, y + hgt);
            c.lineTo(x - w * 0.35, y + hgt * 0.4);
            c.closePath();
            c.fill();
        }
    }
    // leaves on the wind, so you can feel it as well as read it
    const leaves = [];
    for (let i = 0; i < 16; i++) leaves.push({ x: (i * 137 % 97) / 97, y: (i * 61 % 89) / 89, r: i * 0.7, s: 0.6 + (i * 29 % 10) / 20, c: ['#e2a23a', '#c8582a', '#8ab842', '#d8c040'][i % 4] });
    function leafDrift(dt, now) {
        const w = G ? G.vis.wind : 1;
        for (let i = 0; i < leaves.length; i++) {
            const l = leaves[i];
            l.x += (w * 0.04 + 0.006 * sin(now / 900 + i)) * l.s * dt;
            l.y += (0.035 + 0.025 * sin(now / 650 + i * 2)) * l.s * dt;
            l.r += dt * (1.2 + abs(w) * 0.35) * l.s;
            if (l.x > 1.05) l.x -= 1.1; else if (l.x < -0.05) l.x += 1.1;
            if (l.y > 1.05) l.y -= 1.1;
        }
    }
    function leafFall(c) {
        for (let i = 0; i < leaves.length; i++) {
            const l = leaves[i], cr = cos(l.r), sr = sin(l.r);
            c.setTransform(dpr * cr, dpr * sr, -dpr * sr * 0.6, dpr * cr * 0.6, dpr * l.x * cssW, dpr * l.y * cssH);
            c.fillStyle = l.c;
            c.beginPath(); c.ellipse(0, 0, 5 * l.s + 1.5, 2.6 * l.s + 0.8, 0, 0, PI * 2); c.fill();
            c.fillStyle = 'rgba(60,40,10,.45)';
            c.fillRect(-4 * l.s - 1, -0.4, 8 * l.s + 2, 0.8);
        }
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // a little stone watchtower, set into the top of the island, with a banner
    function tower(c, seat, f, wind, now) {
        const x = f[0] / FX, y = f[1] / FX, d = S.dirOf(seat);
        c.fillStyle = '#8c877c'; c.fillRect(x - 14, y - 46, 28, 44);
        c.fillStyle = '#a49e92';
        for (let r = 0; r < 5; r++) {
            const off = r & 1 ? 5 : 0;
            for (let k = -1; k < 3; k++) {
                const bx = max(x - 13, x - 14 + off + k * 10), ex = min(x + 13, x - 14 + off + k * 10 + 8.6);
                if (ex > bx) c.fillRect(bx, y - 12 - r * 8 + 0.8, ex - bx, 6.4);
            }
        }
        c.fillStyle = '#26303a'; c.fillRect(x - 1.5, y - 30, 3, 9);
        c.fillStyle = '#6a665e'; c.fillRect(x - 16, y - 7, 32, 3);
        c.fillStyle = '#c4beb2'; c.fillRect(x - 18, y - 4, 36, 4);
        c.fillStyle = '#b2aca0'; c.fillRect(x - d * 18 - (d > 0 ? 0 : 7), y, 7, 7);
        // the banner, out with the wind
        const px = x - d * 15, top = y + 44;
        c.strokeStyle = '#4a3218'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(px, y); c.lineTo(px, top); c.stroke();
        const s = wind >= 0 ? 1 : -1, k = abs(wind) / S.WIND_MAX, wave = sin(now / (180 - k * 80) + seat) * (1 + k * 1.5);
        const fl = 6 + k * 12, droop = (1 - k) * 9;
        c.fillStyle = SEAT_COL[seat];
        c.beginPath();
        c.moveTo(px, top);
        c.lineTo(px + s * fl, top - 2 - droop + wave);
        c.lineTo(px + s * fl * 0.7, top - 5 - droop * 0.8 + wave * 0.6);
        c.lineTo(px + s * fl, top - 8 - droop + wave);
        c.lineTo(px, top - 9);
        c.closePath(); c.fill();
    }
    function arrowShape(c, x, y, vx, vy, buried, head, seat) {
        const l = sqrt(vx * vx + vy * vy) || 1, ux = vx / l, uy = vy / l;
        const tx = x - ux * buried, ty = y - uy * buried, bx = x - ux * 26, by = y - uy * 26;
        c.lineWidth = 1.8;
        c.strokeStyle = '#5a3a1a';
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(bx, by); c.stroke();
        // the fletching, in the colours of whoever shot it
        c.fillStyle = SEAT_FLETCH[seat === 1 ? 1 : 0];
        c.beginPath();
        c.moveTo(bx + ux * 8, by + uy * 8); c.lineTo(bx - uy * 3.6 + ux * 1, by + ux * 3.6 + uy * 1); c.lineTo(bx, by);
        c.lineTo(bx + uy * 3.6 + ux * 1, by - ux * 3.6 + uy * 1); c.closePath(); c.fill();
        c.strokeStyle = SEAT_COL[seat === 1 ? 1 : 0]; c.lineWidth = 0.8;
        c.beginPath(); c.moveTo(bx + ux * 8, by + uy * 8); c.lineTo(bx, by); c.stroke();
        if (head) {
            c.fillStyle = '#b4bcc4';
            c.beginPath(); c.moveTo(x + ux * 3, y + uy * 3); c.lineTo(x - ux * 4 - uy * 3, y - uy * 4 + ux * 3); c.lineTo(x - ux * 4 + uy * 3, y - uy * 4 - ux * 3); c.closePath(); c.fill();
        }
    }
    function guide(c, h, d, a, p, col) {
        const r = a / 10 * PI / 180, len = 30 + p / 1000 * 150;
        const x0 = h[0] / FX, y0 = h[1] / FX;
        c.strokeStyle = col;
        c.lineWidth = 2;
        c.setLineDash([5, 6]);
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + d * cos(r) * len, y0 + sin(r) * len); c.stroke();
        c.setLineDash([]);
    }
    function archer(c, seat, f, now) {
        const g = G, v = g.vis, d = S.dirOf(seat);
        const fx = f[0] / FX, fy = f[1] / FX;
        const dead = v.hp[seat] <= 0;
        let fall = 0;
        if (dead) { const at = g.deathAt && g.deathAt[seat]; fall = at ? clamp((now - at) / 600, 0, 1) : 1; }
        const hitAt = g.hitAt && g.hitAt[seat];
        const flinch = hitAt ? clamp(1 - (now - hitAt) / 420, 0, 1) : 0;
        c.save();
        c.translate(fx, fy);
        if (!fall) { c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 0.5, 12, 2.5, 0, 0, PI * 2); c.fill(); }
        // the fall: a wobble, then over backwards with a little bounce
        if (fall) { const e = fall < 0.7 ? (fall / 0.7) ** 2 : 1 + sin((fall - 0.7) / 0.3 * PI) * 0.06; c.rotate(d * e * 1.45); }
        else if (flinch) { c.rotate(d * sin(flinch * PI) * 0.2); c.translate(-d * flinch * 3, 0); }
        // the bow arm follows the aim while it is this ranger's turn
        const turn = !dead && v.phase === 'aim' && v.turn === seat && !(anim && anim.seat !== seat);
        const shooting = anim && anim.seat === seat;
        const aim = g.aim[seat];
        const ang = (turn || shooting ? aim.a : 150) / 10 * PI / 180;
        const pull = turn && !shooting ? clamp(aim.p / 1000, 0, 1) : 0;
        c.save();
        c.scale(d, 1);
        ranger(c, seat, ang, pull, turn, dead ? 2 : flinch > 0 ? 1 : 0, now);
        c.restore();
        // whatever hit this ranger stays in them
        for (let i = 0; i < v.arrows.length; i++) {
            const a = v.arrows[i];
            if (a.on === seat) arrowShape(c, a.x / FX, a.y / FX, a.vx, a.vy, 6, false, 1 - seat);
        }
        c.restore();
    }
    // a ranger, facing +x, feet at 0, y up: hooded cape in the seat's colour,
    // a quiver, a bow. mood 0 fine, 1 just hit, 2 down
    function ranger(c, seat, ang, pull, nocked, mood, now) {
        const B = S.BODY, col = SEAT_COL[seat], dark = SEAT_DARK[seat], skin = '#f2cda0';
        const ux = cos(ang), uy = sin(ang), nx = -uy, ny = ux;
        const sx = 0, sy = B.handY;
        const hx = sx + ux * 15, hy = sy + uy * 15;
        const kx = hx - ux * (3 + pull * 13), ky = hy - uy * (3 + pull * 13);
        const e1x = hx + nx * 13 - ux * 5, e1y = hy + ny * 13 - uy * 5, e2x = hx - nx * 13 - ux * 5, e2y = hy - ny * 13 - uy * 5;
        const sway = sin(now / 420 + seat * 2) * 1.5;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        // the cape, behind everything
        c.fillStyle = dark;
        c.beginPath(); c.moveTo(-2, 47); c.quadraticCurveTo(-12, 34, -15 - sway, 10); c.lineTo(-6, 13); c.lineTo(3, 40); c.closePath(); c.fill();
        // the quiver on the back, arrows showing
        c.save();
        c.translate(-7, 33); c.rotate(-0.35);
        c.strokeStyle = '#5a3a1a'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(-1.5, 10); c.lineTo(-1.5, 16); c.moveTo(1.5, 10); c.lineTo(1.5, 17); c.stroke();
        c.fillStyle = SEAT_FLETCH[seat];
        c.fillRect(-2.8, 14, 2.6, 3.4); c.fillRect(0.3, 15, 2.6, 3.4);
        c.fillStyle = '#7a4a24'; c.fillRect(-3.6, -11, 7.2, 22);
        c.fillStyle = '#4a2a12'; c.fillRect(-3.6, 6, 7.2, 2); c.fillRect(-3.6, -6, 7.2, 1.6);
        c.restore();
        // boots and legs, short and sturdy
        c.fillStyle = '#5a4c3a'; c.fillRect(-6, 5, 5, 12); c.fillRect(0.5, 5, 5, 12);
        c.fillStyle = '#3a2616'; c.fillRect(-6.5, 0, 6, 6.5); c.fillRect(0, 0, 7.5, 6.5);
        // the jerkin and belt
        c.fillStyle = '#7c6646';
        c.beginPath(); c.moveTo(-8.5, 15); c.lineTo(8.5, 15); c.lineTo(7, 44); c.lineTo(-7, 44); c.closePath(); c.fill();
        c.fillStyle = '#3a2614'; c.fillRect(-8.3, 21, 16.6, 3.6);
        c.fillStyle = '#e8c860'; c.fillRect(1.5, 21.5, 3, 2.6);
        // the drawing arm, behind the bow arm
        c.strokeStyle = dark; c.lineWidth = 4.6;
        c.beginPath(); c.moveTo(-1, 42); c.lineTo(kx, ky); c.stroke();
        c.fillStyle = skin; c.beginPath(); c.arc(kx, ky, 2.3, 0, PI * 2); c.fill();
        // the mantle over the shoulders
        c.fillStyle = col;
        c.beginPath(); c.moveTo(-9.5, 37); c.lineTo(9.5, 37); c.lineTo(7.5, 47); c.lineTo(-7.5, 47); c.closePath(); c.fill();
        c.fillStyle = '#e8c860'; c.beginPath(); c.arc(3.5, 43.5, 1.4, 0, PI * 2); c.fill();
        // the hood, its point and the face in it
        c.fillStyle = col;
        c.beginPath(); c.moveTo(-5, 61); c.lineTo(-15, 55 - sway * 0.6); c.lineTo(-7, 48); c.closePath(); c.fill();
        c.beginPath(); c.arc(0, B.headY, 10, 0, PI * 2); c.fill();
        c.fillStyle = skin;
        c.beginPath(); c.arc(2.4, B.headY - 1, 6.6, 0, PI * 2); c.fill();
        c.strokeStyle = dark; c.lineWidth = 1.2;
        c.beginPath(); c.arc(2.4, B.headY - 1, 6.8, 0, PI * 2); c.stroke();
        const ey = B.headY + 0.6;
        c.fillStyle = 'rgba(230,110,110,.5)';
        c.beginPath(); c.arc(0.4, B.headY - 3, 1.2, 0, PI * 2); c.arc(7, B.headY - 3, 1, 0, PI * 2); c.fill();
        c.strokeStyle = '#1a1a2a'; c.lineWidth = 1.1;
        if (mood === 2) {
            // down: crossed-out eyes
            c.beginPath();
            for (const ex of [1.6, 5.6]) { c.moveTo(ex - 1.2, ey - 1.2); c.lineTo(ex + 1.2, ey + 1.2); c.moveTo(ex - 1.2, ey + 1.2); c.lineTo(ex + 1.2, ey - 1.2); }
            c.stroke();
        } else if (mood === 1) {
            // ouch: eyes squeezed shut, mouth open
            c.beginPath();
            c.moveTo(0.4, ey + 1.2); c.lineTo(2.2, ey); c.lineTo(0.4, ey - 1.2);
            c.moveTo(6.8, ey + 1.2); c.lineTo(5, ey); c.lineTo(6.8, ey - 1.2);
            c.stroke();
            c.fillStyle = '#5a1a1a'; c.beginPath(); c.arc(4, B.headY - 4.2, 1.2, 0, PI * 2); c.fill();
        } else if ((now / 1000 + seat * 1.7) % 4 < 0.12) {
            c.beginPath(); c.moveTo(0.4, ey); c.lineTo(2.8, ey); c.moveTo(4.4, ey); c.lineTo(6.8, ey); c.stroke();
        } else {
            c.fillStyle = '#ffffff';
            c.beginPath(); c.ellipse(1.6, ey, 1.5, 2, 0, 0, PI * 2); c.ellipse(5.6, ey, 1.5, 2, 0, 0, PI * 2); c.fill();
            c.fillStyle = '#1a1a2a';
            const lx = ux * 0.5, ly = uy * 0.6;
            c.beginPath(); c.arc(2.1 + lx, ey - 0.2 + ly, 0.95, 0, PI * 2); c.arc(6.1 + lx, ey - 0.2 + ly, 0.95, 0, PI * 2); c.fill();
            c.beginPath(); c.moveTo(3.2, B.headY - 4.6); c.lineTo(5.2, B.headY - 4.2); c.stroke();
        }
        // the bow arm, the bow and the string
        c.strokeStyle = col; c.lineWidth = 4.6;
        c.beginPath(); c.moveTo(1, 42); c.lineTo(hx, hy); c.stroke();
        c.strokeStyle = '#f0ead8'; c.lineWidth = 0.9;
        c.beginPath(); c.moveTo(e1x, e1y); c.lineTo(kx, ky); c.lineTo(e2x, e2y); c.stroke();
        c.strokeStyle = '#8a5626'; c.lineWidth = 2.8;
        c.beginPath(); c.moveTo(e1x, e1y); c.quadraticCurveTo(hx + ux * 9, hy + uy * 9, e2x, e2y); c.stroke();
        c.strokeStyle = '#c08a4a'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(e1x + ux, e1y + uy); c.quadraticCurveTo(hx + ux * 9.5, hy + uy * 9.5, e2x + ux, e2y + uy); c.stroke();
        c.strokeStyle = '#8a5626'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(e1x, e1y); c.lineTo(e1x + ux * 2.5 + nx * 1.5, e1y + uy * 2.5 + ny * 1.5); c.moveTo(e2x, e2y); c.lineTo(e2x + ux * 2.5 - nx * 1.5, e2y + uy * 2.5 - ny * 1.5); c.stroke();
        c.fillStyle = skin; c.beginPath(); c.arc(hx, hy, 2.3, 0, PI * 2); c.fill();
        if (nocked) {
            c.strokeStyle = '#5a3a1a'; c.lineWidth = 1.6;
            c.beginPath(); c.moveTo(kx, ky); c.lineTo(kx + ux * 26, ky + uy * 26); c.stroke();
            c.fillStyle = SEAT_FLETCH[seat];
            c.beginPath(); c.moveTo(kx + ux * 7, ky + uy * 7); c.lineTo(kx + nx * 3, ky + ny * 3); c.lineTo(kx - nx * 3, ky - ny * 3); c.closePath(); c.fill();
            c.fillStyle = '#b4bcc4';
            const ax = kx + ux * 26, ay = ky + uy * 26;
            c.beginPath(); c.moveTo(ax + ux * 3, ay + uy * 3); c.lineTo(ax - ux * 3 + nx * 2.4, ay - uy * 3 + ny * 2.4); c.lineTo(ax - ux * 3 - nx * 2.4, ay - uy * 3 - ny * 2.4); c.closePath(); c.fill();
        }
    }
    function label(c, seat, f) {
        const g = G, v = g.vis;
        const [x, y] = W2S(f[0] / FX, f[1] / FX + (v.hp[seat] <= 0 ? 30 : 74));
        if (x < -60 || x > cssW + 60) return;
        const hp = v.hp[seat] / S.HP;
        c.fillStyle = 'rgba(0,0,0,.55)';
        c.fillRect(x - 22, y - 2, 44, 7);
        c.fillStyle = hp > 0.5 ? '#3ec23e' : hp > 0.25 ? '#e0b000' : '#e02a2a';
        c.fillRect(x - 21, y - 1, 42 * hp, 5);
        c.font = '11px Tahoma, sans-serif';
        c.textAlign = 'center';
        c.fillStyle = '#000';
        c.fillText(g.names[seat], x + 1, y - 5);
        c.fillStyle = seat === g.me ? '#fff6b0' : '#fff';
        c.fillText(g.names[seat], x, y - 6);
    }
    // the other archer, when the camera has left them behind
    function offscreen(c, t) {
        const g = G;
        for (let seat = 0; seat < 2; seat++) {
            const f = t.feet[seat];
            const [x, y] = W2S(f[0] / FX, f[1] / FX + 30);
            if (x >= 0 && x <= cssW) continue;
            const right = x > cssW, ex = right ? cssW - 6 : 6, ey = clamp(y, 60, cssH - 20);
            c.fillStyle = SEAT_COL[seat];
            c.strokeStyle = '#fff';
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(ex, ey); c.lineTo(ex + (right ? -12 : 12), ey - 8); c.lineTo(ex + (right ? -12 : 12), ey + 8); c.closePath();
            c.fill(); c.stroke();
            const dist = round(abs(f[0] / FX - cam.x) / 10);
            c.font = '11px Tahoma, sans-serif';
            c.textAlign = right ? 'right' : 'left';
            c.fillStyle = '#fff';
            c.fillText(g.names[seat] + ' ' + dist + ' m', ex + (right ? -16 : 16), ey + 4);
        }
    }
    function hud(c, t, v) {
        // the strip: the whole field, small, on a scrap of map
        const mw = min(240, cssW * 0.46), mh = 30, mx = 8, my = 8;
        c.fillStyle = 'rgba(243,232,200,.88)';
        c.fillRect(mx, my, mw, mh);
        c.strokeStyle = '#6a4a24';
        c.lineWidth = 1;
        c.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);
        const k = mw / S.WORLD, ky = (mh - 4) / 520;
        c.fillStyle = '#6aa84e';
        c.beginPath();
        c.moveTo(mx, my + mh);
        for (let i = 0; i < S.NCOL; i += 6) c.lineTo(mx + i * S.COL * k, my + mh - min(mh - 2, t.h[i] / FX * ky));
        c.lineTo(mx + mw, my + mh);
        c.closePath();
        c.fill();
        for (let seat = 0; seat < 2; seat++) {
            const f = t.feet[seat];
            c.fillStyle = SEAT_COL[seat];
            c.fillRect(mx + f[0] / FX * k - 2, my + mh - min(mh - 2, f[1] / FX * ky) - 6, 4, 6);
        }
        if (anim && !anim.fl.kind) {
            c.fillStyle = '#3a2410';
            c.fillRect(mx + clamp(anim.fl.x / FX * k, 0, mw) - 1.5, my + clamp(mh - anim.fl.y / FX * ky, 1, mh - 2) - 1.5, 3, 3);
        }
        const vw = cssW / cam.sc;
        c.strokeStyle = 'rgba(140,60,20,.9)';
        c.strokeRect(mx + clamp((cam.x - vw / 2) * k, 0, mw) + 0.5, my + 0.5, clamp(vw * k, 4, mw), mh - 1);
        // the wind: a striped sock on a pole, out as far as the wind is strong
        const ww = 104, wx = cssW - 8 - ww;
        c.fillStyle = 'rgba(243,232,200,.88)';
        c.fillRect(wx, my, ww, mh);
        c.strokeStyle = '#6a4a24';
        c.strokeRect(wx + 0.5, my + 0.5, ww - 1, mh - 1);
        c.font = '11px Tahoma, sans-serif';
        c.textAlign = 'left';
        c.fillStyle = '#4a3218';
        c.fillText('wind', wx + 5, my + 19);
        const w = v.wind, kw = abs(w) / S.WIND_MAX, pole = wx + 62;
        c.strokeStyle = '#4a3218'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(pole, my + 5); c.lineTo(pole, my + mh - 3); c.stroke();
        c.save();
        c.translate(pole, my + 8);
        c.scale(w < 0 ? -1 : 1, 1);
        c.rotate(w ? (1 - kw) * 0.9 : PI / 2 - 0.08);
        const L = 9 + kw * 21;
        for (let n = 0; n < 3; n++) {
            const x0 = L * n / 3, x1 = L * (n + 1) / 3, h0 = 4 - 1.6 * n / 3, h1 = 4 - 1.6 * (n + 1) / 3;
            c.fillStyle = n & 1 ? '#fff6e0' : '#e0662a';
            c.beginPath(); c.moveTo(x0, -h0); c.lineTo(x1, -h1); c.lineTo(x1, h1); c.lineTo(x0, h0); c.closePath(); c.fill();
        }
        c.restore();
        c.textAlign = 'right';
        c.fillStyle = '#4a3218';
        c.fillText(String(abs(w)), wx + ww - 5, my + 19);
    }
    function readout(c, t) {
        const g = G, a = g.aim[g.me];
        const [x, y] = W2S(t.feet[g.me][0] / FX, t.feet[g.me][1] / FX);
        const text = 'angle ' + (a.a / 10).toFixed(1) + '°  power ' + round(a.p / 10) + '%';
        c.font = 'bold 12px Tahoma, sans-serif';
        c.textAlign = 'center';
        const tx = clamp(x, 80, cssW - 80), ty = clamp(y + 22, 60, cssH - 8);
        c.fillStyle = 'rgba(0,0,0,.55)';
        c.fillRect(tx - 78, ty - 13, 156, 18);
        c.fillStyle = '#fff';
        c.fillText(text, tx, ty);
    }
    function attract(c, now) {
        // the menu's backdrop: one island with its tower, a ranger keeping watch
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const y = cssH * 0.9, cx = cssW * 0.5, w = min(cssW * 0.42, 260);
        c.fillStyle = '#7d7468';
        c.beginPath(); c.moveTo(cx - w, y + 4); c.quadraticCurveTo(cx, y - 26, cx + w, y + 4);
        c.lineTo(cx + w * 0.5, y + w * 0.35); c.lineTo(cx + w * 0.1, y + w * 0.62); c.lineTo(cx - w * 0.4, y + w * 0.3); c.closePath(); c.fill();
        c.strokeStyle = '#7a5634'; c.lineWidth = 10;
        c.beginPath(); c.moveTo(cx - w + 6, y + 8); c.quadraticCurveTo(cx, y - 18, cx + w - 6, y + 8); c.stroke();
        c.strokeStyle = '#4c9a3a'; c.lineWidth = 6;
        c.beginPath(); c.moveTo(cx - w, y + 3); c.quadraticCurveTo(cx, y - 27, cx + w, y + 3); c.stroke();
        const top = y - 11, u = min(1.6, cssH / 300);
        c.save();
        c.translate(cx, top);
        c.scale(u, -u);
        c.fillStyle = '#8c877c'; c.fillRect(-14, -30, 28, 30);
        c.fillStyle = '#c4beb2'; c.fillRect(-18, -4, 36, 4);
        ranger(c, 0, 0.5, 0, false, 0, now);
        c.restore();
    }

    // the chips above the field, touched only when something changed
    function refreshTop() {
        const g = G;
        const key = g ? [g.names.join('|'), g.vis.hp.join(), g.vis.wins.join(), g.vis.turn, g.vis.phase, g.vis.round, g.vis.best, g.mode, canAim()].join(';') : '-';
        if (key === topKey || !topEl) return;
        topKey = key;
        const shootBtn = barEl.querySelector('[data-act=shoot]');
        if (!g) { topEl.innerHTML = ''; if (shootBtn) shootBtn.disabled = true; return; }
        const v = g.vis;
        const chip = seat => {
            const hp = v.hp[seat], cls = hp > 50 ? '' : hp > 25 ? 'lo' : 'cr';
            return `<div class="bw-chip${v.phase === 'aim' && v.turn === seat ? ' on' : ''}" data-seat="${seat}"><i style="background:${SEAT_COL[seat]}"></i><span class="bw-nm">${esc(g.names[seat])}</span><span class="bw-hp" title="${hp} hp"><u class="${cls}" style="width:${hp}%"></u></span><b class="bw-w">${v.wins[seat]}</b></div>`;
        };
        topEl.innerHTML = chip(0) + `<div class="bw-mid">round ${v.round} · ${v.best === 1 ? 'one round' : 'best of ' + v.best}</div>` + chip(1);
        if (shootBtn) shootBtn.disabled = !canAim();
        const menuBtn = barEl.querySelector('[data-act=menu]');
        if (menuBtn) menuBtn.textContent = g.mode === 'online' ? 'leave' : 'menu';
    }

    // ---------------------------------------------------------------
    // online: host authoritative
    // ---------------------------------------------------------------
    function startOnline(session, d) {
        ensureWindow();
        leaveOnline(session);
        stopTimers();
        anim = null;
        const slots = (d && Array.isArray(d.slots) ? d.slots : [session.id]).slice(0, 2);
        const me = slots.indexOf(session.id);
        if (me < 0) { try { session.leave(); } catch (e) { } menu(); say('that lobby had no seat for you.'); return; }
        const name = id => { const p = session.player(id); return p ? String(p.name).slice(0, 16) : 'someone'; };
        const best = S.BESTS.includes(+(d.options && d.options.best)) ? +d.options.best : 3;
        const s = S.newMatch({ seed: (d.seed >>> 0) || 1, best });
        const bots = [slots[0] ? null : 'normal', slots[1] ? null : 'normal'];
        const names = [0, 1].map(i => (slots[i] ? name(slots[i]) : BOT_NAMES.normal));
        G = makeGame({ s, mode: 'online', me, bots, names, session, isHost: !!session.isHost, seatIds: slots, humanFoe: !!slots[1 - me] });
        const g = G;
        const on = (t, f) => g.unsubs.push(session.on(t, f));
        on('arrowz:aim', (m, from) => {
            if (G !== g || !m || !from) return;
            const seat = g.seatIds.indexOf(from.id);
            if (seat < 0 || seat === g.me || g.bots[seat] || !Number.isFinite(+m.a) || !Number.isFinite(+m.p)) return;
            if (g.vis.turn === seat && !anim) g.aim[seat] = { a: clamp(m.a | 0, S.ANGLE_MIN, S.ANGLE_MAX), p: clamp(m.p | 0, 0, S.POWER_MAX) };
        });
        if (g.isHost) {
            on('arrowz:shoot', (m, from) => hostShot(g, m, from));
            on('arrowz:hi', (m, from) => { if (G === g) broadcast(from && from.id); });
            on('player-leave', p => {
                if (G !== g || !p) return;
                const seat = g.seatIds.indexOf(p.id);
                if (seat < 0 || seat === g.me || g.bots[seat]) return;
                g.bots[seat] = 'normal';
                g.names[seat] = String(g.names[seat]).slice(0, 16) + ' (bot)';
                g.humanFoe = false;
                topKey = '';
                say(p.name + ' left. a bot took the bow.');
                broadcast();
                settle();
            });
            broadcast();
        } else {
            on('arrowz:state', m => guestState(g, m));
            on('player-leave', p => { if (p && p.host) hostGone(g); });
            on('closed', () => hostGone(g));
            on('net:down', () => say('the host went quiet...'));
            const hi = () => { if (G === g && !g.heard && g.session && g.session.alive) { session.sendToHost('arrowz:hi', {}); setTimeout(hi, 1500); } };
            hi();
        }
        closeOver();
        snapCamera();
        say(g.isHost ? 'you host, ' + (me === 0 ? 'on the left tower.' : 'on the right tower.') : 'connected. you are on the ' + (me === 0 ? 'left' : 'right') + ' tower.');
        settle();
    }
    function broadcast(to) {
        const g = G;
        if (!g || g.mode !== 'online' || !g.isHost || !g.session || !g.session.alive) return;
        g.sentAt = performance.now();
        g.session.send('arrowz:state', { s: g.s, ack: g.ack, names: g.names, bots: g.bots.map(b => (b ? 1 : 0)), mid: g.mid }, to);
    }
    let aimSentAt = 0;
    function sendAim() {
        const g = G;
        if (!g || g.mode !== 'online' || !g.session || !g.session.alive) return;
        const now = performance.now();
        if (now - aimSentAt < 120) return;
        aimSentAt = now;
        const a = { a: round(g.aim[g.me].a), p: round(g.aim[g.me].p) };
        if (g.isHost) g.session.send('arrowz:aim', a); else g.session.sendToHost('arrowz:aim', a);
    }
    function hostShot(g, m, from) {
        if (G !== g || !m || !from) return;
        const seat = g.seatIds.indexOf(from.id);
        if (seat < 0 || seat === g.me || g.bots[seat]) return;
        const n = +m.n;
        if (!Number.isInteger(n) || n <= g.ack || m.mid !== g.mid) { broadcast(from.id); return; }
        g.ack = n;
        const a = +m.a, p = +m.p;
        // the guest hears back either way: a refused shot just gives it the turn back
        if (!(Number.isInteger(a) && Number.isInteger(p) && doShot(seat, a, p))) broadcast();
    }
    function guestState(g, m) {
        if (G !== g || !m || !S.validSnapshot(m.s)) return;
        g.heard = true;
        if (Array.isArray(m.names)) g.names = m.names.slice(0, 2).map(x => String(x).slice(0, 24));
        if (Array.isArray(m.bots)) { g.bots = [m.bots[0] ? 'normal' : null, m.bots[1] ? 'normal' : null]; g.bots[g.me] = null; if (g.bots[1 - g.me]) g.humanFoe = false; }
        const ack = +m.ack || 0;
        if (m.mid !== g.mid) {
            // a rematch: a new match from the top
            g.mid = m.mid; g.s = m.s; g.vis = clone(m.s); g.recorded = false; g.pend = null; g.settled = ''; g.lastAim = [null, null];
            anim = null;
            closeOver(); snapCamera(); topKey = ''; settle();
            return;
        }
        if (g.pend && ack >= g.pend.n) g.pend = null;
        if (m.s.v < g.s.v) return;
        if (m.s.v === g.s.v) { topKey = ''; if (!anim) settle(); return; }
        g.s = m.s;
        sync();
    }
    function hostGone(g) {
        if (G !== g || g.isHost) return;
        const host = 1 - g.me;
        g.unsubs.forEach(f => { try { f(); } catch (e) { } });
        g.unsubs = [];
        try { if (g.session && g.session.alive) g.session.leave(); } catch (e) { }
        g.session = null;
        g.isHost = true; g.pend = null; g.humanFoe = false;
        g.bots[host] = 'normal'; g.bots[g.me] = null;
        g.names[host] = String(g.names[host]).slice(0, 16) + ' (bot)';
        topKey = '';
        say('the host left. a bot took their bow; finish the match.');
        if (overKind === 'result') showResult();
        g.settled = '';
        sync();
    }
    function rematch() {
        const g = G;
        stopTimers();
        anim = null;
        g.s = S.newMatch({ seed: (floor(random() * 4294967295) >>> 0) || 1, best: g.s.best });
        g.vis = clone(g.s);
        g.mid++; g.recorded = false; g.settled = ''; g.lastAim = [null, null];
        closeOver();
        snapCamera();
        topKey = '';
        broadcast();
        settle();
    }
    function leaveOnline(keep) {
        if (!G || !G.session) return;
        G.unsubs.forEach(f => { try { f(); } catch (e) { } });
        G.unsubs = [];
        if (G.session !== keep) { try { if (G.session.alive) G.session.leave(); } catch (e) { } }
        G.session = null;
    }

    // ---------------------------------------------------------------
    // the front doors
    // ---------------------------------------------------------------
    window.startArrowz = function () {
        ensureWindow();
        if (!G && overKind !== 'menu') menu();
        return winRef.win;
    };
    function paintAvatar(canvas) {
        const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
        const ses = window.Netplay && Netplay.current;
        const seat = ses ? max(0, ses.players.findIndex(p => p.id === canvas.dataset.pid)) % 2 : 0;
        const sky = c.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#22506a'); sky.addColorStop(1, '#eef0d8');
        c.fillStyle = sky; c.fillRect(0, 0, w, h);
        c.fillStyle = '#6e6a62';
        c.beginPath(); c.moveTo(0, h * 0.8); c.lineTo(w, h * 0.78); c.lineTo(w * 0.6, h); c.lineTo(w * 0.3, h); c.closePath(); c.fill();
        c.fillStyle = '#4c9a3a'; c.fillRect(0, h * 0.77, w, h * 0.05);
        const u = h / 78;
        c.save();
        c.translate(w * 0.42, h * 0.8);
        c.scale(u, -u);
        ranger(c, seat, 0.35, 0.4, false, 0, 0);
        c.restore();
    }
    function register() {
        if (!window.Netplay || !Netplay.registerGame) return;
        Netplay.registerGame({
            id: 'arrowz', name: 'arrowz 98',
            start: (session, d) => startOnline(session, d || {}),
            startSolo: () => { ensureWindow(); menu(); },
            soloLabel: 'shoot the bot',
            paintAvatar
        });
    }
    register();

    // for the tests: read the match, speed it up, find the drag for a shot
    window.ARROWZ_ENGINE = {
        sim: S,
        register,
        state: () => (G ? G.s : null),
        vis: () => (G ? G.vis : null),
        over: () => overKind,
        busy: () => !!(anim || (G && G.pend)),
        flying: () => (anim ? { kind: anim.fl.kind, seat: anim.seat } : null),
        canAim: () => canAim(),
        me: () => (G ? G.me : -1),
        mode: () => (G ? G.mode : ''),
        aim: () => (G ? Object.assign({}, G.aim[G.me]) : null),
        bots: () => (G ? G.bots.slice() : null),
        online: () => (G && G.mode === 'online' ? { me: G.me, host: G.isHost, mid: G.mid, names: G.names.slice(), bots: G.bots.slice(), humanFoe: G.humanFoe, connected: !!G.session } : null),
        fast: k => { if (G) G.ff = max(0.25, +k || 1); },
        camera: () => ({ x: cam.x, y: cam.y, sc: cam.sc, w: cssW, h: cssH }),
        // the shot that would hit, from this side
        solve: head => (G ? S.solve(G.s, G.me, !!head) : null),
        // where to press and let go on the page for an angle and power
        dragFor: (a, p) => {
            if (!cv) return null;
            const r = cv.getBoundingClientRect(), d = S.dirOf(G ? G.me : 0), rad = a / 10 * PI / 180, len = p / 1000 * dragFull();
            const x0 = r.left + r.width * (d > 0 ? 0.62 : 0.38), y0 = r.top + r.height * 0.42;
            return { x0, y0, x1: x0 - d * cos(rad) * len, y1: y0 + sin(rad) * len };
        }
    };
})();

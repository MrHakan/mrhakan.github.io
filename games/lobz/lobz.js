// ===================================================================
// lobz 98: the window, the picture, the controls and the wire
//
// lobz-sim.js is the rules. This file draws the island on a canvas, plays
// back each shot's recording, and takes the aim: drag on the map (mouse or
// finger) from your unit towards where it should go, further for more
// power; or the arrows (left/right angle, up/down power, shift for big
// steps), a/d to walk, 1-5 or the buttons for the weapon, space or the
// fire button to fire.
//
// Online is host authoritative. Everybody comes through the desktop lobby
// with the same seed and seat order; the host runs the match, the bots and
// the turn clock. A guest sends what it wants to fire (`lobz:fire`) and its
// aim while it aims (`lobz:aim`, so everybody sees the barrel move); the
// host checks it against the rules and sends the input with the whole match
// after it (`lobz:st`). Guests replay the input on their own copy (the sim
// is integer maths, so it comes out the same) to animate it, then take the
// host's match as the truth. A guest that leaves becomes a bot.
// ===================================================================
(function () {
    'use strict';
    // loaded twice (the desktop's loader, then the lobby's): keep the first, just register it
    if (window.LOBZ_ENGINE) { if (window.LOBZ_ENGINE.register) window.LOBZ_ENGINE.register(); return; }
    const S = window.LOBZ_SIM;
    if (!S) { if (typeof console !== 'undefined') console.warn('[lobz] lobz-sim.js is missing'); return; }
    const { W, H } = S;
    const { min, max, floor, round, abs } = Math;

    const PREFS_KEY = 'mrhakan98-lobz-prefs', STATS_KEY = 'mrhakan98-lobz-stats', SAVE_KEY = 'mrhakan98-lobz-save';
    const TURN_MS = 30000;
    const STEP_MS = 1000 / 60;
    const INK = ['#d82020', '#2058e0', '#18a040', '#d8a000'];
    const BOT_NAMES = ['nasiya', 'oleyy', 'heh', 'toplum', 'pffft', 'dusung', 'zirlak', 'ingaaa'];
    const WNAMES = { shell: 'shell', cluster: 'cluster', bouncer: 'bouncer', digger: 'digger', teleport: 'teleport' };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const removeKey = k => { try { localStorage.removeItem(k); } catch (e) { } };
    const unlock = id => { try { if (typeof unlockAchievement === 'function') unlockAchievement(id); } catch (e) { } };
    const clone = o => JSON.parse(JSON.stringify(o));
    function prefs() {
        const p = readJson(PREFS_KEY) || {};
        return {
            map: S.MAPS.includes(p.map) ? p.map : 'hills',
            bots: [1, 2, 3].includes(p.bots) ? p.bots : 1,
            level: S.LEVELS.includes(p.level) ? p.level : 'normal',
            per: p.per === 2 ? 2 : 1
        };
    }
    function stats() {
        const o = readJson(STATS_KEY) || {};
        const n = v => (Number.isFinite(+v) && +v >= 0 ? floor(+v) : 0);
        return { games: n(o.games), wins: n(o.wins), shots: n(o.shots), hits: n(o.hits), onlineGames: n(o.onlineGames), onlineWins: n(o.onlineWins) };
    }
    function record(f) { const s = stats(); f(s); writeJson(STATS_KEY, s); }

    // ---------------------------------------------------------------
    // sound: square-wave thumps, silent when the site is
    // ---------------------------------------------------------------
    let actx = null;
    const soundOn = () => { try { if (localStorage.getItem('sound-enabled') === 'false') return false; } catch (e) { } return typeof soundEnabled === 'undefined' ? true : soundEnabled !== false; };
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
            g.gain.exponentialRampToValueAtTime(o.gain || 0.03, t0 + 0.008);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g); g.connect(actx.destination);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    const sfx = {
        fire: () => tone(180, 0.12, { to: 90, type: 'triangle', gain: 0.06 }),
        boom: big => tone(big ? 90 : 140, big ? 0.35 : 0.2, { to: 40, type: 'sawtooth', gain: 0.05 }),
        bounce: () => tone(520, 0.05, { type: 'triangle' }),
        splash: () => tone(300, 0.25, { to: 120, type: 'sine', gain: 0.05 }),
        turn: () => { tone(660, 0.07); tone(880, 0.09, { delay: 0.07 }); },
        bad: () => tone(160, 0.15, { type: 'sawtooth', gain: 0.025 }),
        win: () => { tone(523, 0.1); tone(659, 0.1, { delay: 0.1 }); tone(784, 0.1, { delay: 0.2 }); tone(1046, 0.3, { delay: 0.3 }); },
        lose: () => { tone(330, 0.15); tone(247, 0.3, { delay: 0.15, type: 'sawtooth', gain: 0.02 }); }
    };

    // ---------------------------------------------------------------
    // the styles, inline: they come with the game, not with the desktop
    // ---------------------------------------------------------------
    const CSS = `
.lz-body { padding: 0 !important; overflow: hidden; background: #c0c0c0; }
.lz-app { position: relative; display: flex; flex-direction: column; font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; background: #c0c0c0; outline: none; user-select: none; -webkit-user-select: none; }
.lz-status { display: flex; align-items: center; gap: 6px; min-height: 22px; padding: 2px 4px; margin: 2px 3px; border: 1px solid; border-color: #808080 #fff #fff #808080; overflow: hidden; }
.lz-msg { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lz-msg.lz-mine { font-weight: bold; color: #000080; }
.lz-info { flex: 0 0 auto; color: #404040; white-space: nowrap; font-variant-numeric: tabular-nums; }
.lz-clock { flex: 0 0 auto; min-width: 34px; text-align: right; font-weight: bold; font-variant-numeric: tabular-nums; }
.lz-clock.lz-late { color: #c00000; }
.lz-stage { position: relative; margin: 0 3px; border: 2px solid; border-color: #808080 #fff #fff #808080; background: #6fa8dc; aspect-ratio: 800 / 420; touch-action: none; overflow: hidden; }
.lz-canvas { display: block; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
.lz-hud { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 4px 3px; }
.lz-weapons, .lz-tools { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
.lz-tools { margin-left: auto; }
.lz-btn { font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; background: #c0c0c0; min-height: 24px; padding: 2px 7px; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: inset -1px -1px #808080; cursor: pointer; white-space: nowrap; touch-action: manipulation; }
.lz-btn:active:not(:disabled), .lz-btn[aria-pressed="true"] { border-color: #404040 #fff #fff #404040; box-shadow: inset 1px 1px #808080; background: #d8d8d8; }
.lz-btn[aria-pressed="true"] { font-weight: bold; }
.lz-btn:disabled { color: #808080; text-shadow: 1px 1px #fff; cursor: default; }
.lz-btn:focus-visible { outline: 1px dotted #000; outline-offset: -4px; }
.lz-btn.lz-go { font-weight: bold; }
.lz-btn small { color: #404040; }
.lz-gauges { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
.lz-g { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.lz-bar { position: relative; width: 84px; height: 12px; background: #fff; border: 1px solid; border-color: #808080 #fff #fff #808080; box-shadow: inset 1px 1px #404040; }
.lz-bar i { position: absolute; top: 1px; bottom: 1px; left: 1px; background: #000080; }
.lz-wind i { background: #008080; }
.lz-wind::after { content: ""; position: absolute; left: 50%; top: -1px; bottom: -1px; width: 1px; background: #404040; }
.lz-over { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 8px; background: rgba(0, 24, 48, .5); z-index: 5; }
.lz-over[hidden] { display: none; }
.lz-dlg { width: min(420px, 100%); max-height: 100%; overflow: auto; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: 2px 2px 0 rgba(0, 0, 0, .4); }
.lz-dlg-bar { padding: 3px 6px; color: #fff; font-weight: bold; background: linear-gradient(90deg, #000080, #1084d0); }
.lz-dlg-in { padding: 10px; display: grid; gap: 8px; }
.lz-dlg-in p { margin: 0; line-height: 1.35; }
.lz-title { font: italic 900 30px "Arial Black", Tahoma, sans-serif; color: #000080; text-shadow: 2px 2px 0 #fff, 3px 3px 0 #808080; }
.lz-title b { color: #d01818; font-size: 18px; vertical-align: super; }
.lz-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.lz-label { min-width: 72px; }
.lz-seg { display: inline-flex; flex-wrap: wrap; gap: 2px; }
.lz-actions { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
.lz-note { color: #404040; font-size: 11px; }
.lz-help { margin: 0; padding-left: 16px; line-height: 1.4; }
.lz-help li { margin: 2px 0; }
.lz-table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid; border-color: #808080 #fff #fff #808080; }
.lz-table td { padding: 2px 5px; border-bottom: 1px solid #e0e0e0; }
.lz-table td.lz-num { text-align: right; font-variant-numeric: tabular-nums; }
.lz-table tr.lz-win td { font-weight: bold; background: #ffffe1; }
.lz-dot { display: inline-block; width: 9px; height: 9px; margin-right: 4px; border: 1px solid #000; vertical-align: -1px; }
@media (max-width: 600px) {
    .lz-hud { gap: 3px 6px; }
    .lz-btn { padding: 2px 5px; }
    .lz-bar { width: 60px; }
    .lz-title { font-size: 24px; }
}
@media (pointer: coarse) { .lz-btn { min-height: 32px; } }
`;
    function ensureCss() {
        if (document.getElementById('lobz-css')) return;
        const s = document.createElement('style');
        s.id = 'lobz-css';
        s.textContent = CSS;
        document.head.appendChild(s);
    }

    // ---------------------------------------------------------------
    // the window
    // ---------------------------------------------------------------
    let winRef = null, root = null, cv = null, ctx = null, stage = null, overEl = null, msgEl = null, infoEl = null, clockEl = null;
    let weaponsEl = null, toolsEl = null, angleEl = null, powerEl = null, windEl = null, windTxt = null;
    let G = null, raf = 0, ro = null, mo = null, dpr = 1, k = 1, speed = 1;
    let terrain = null, tctx = null, sky = null;

    function mount() {
        ensureCss();
        if (winRef && winRef.win.isConnected) {
            winRef.win.style.display = 'flex';
            if (typeof ieHighestZ === 'number') winRef.win.style.zIndex = ++ieHighestZ;
            return false;
        }
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : innerWidth;
        winRef = createAppWindow('lobz 98', { icon: 'public', width: min(820, vw - 20) });
        winRef.body.classList.add('lz-body');
        winRef.win.classList.add('lobz-window');
        winRef.body.innerHTML = `
            <div class="lz-app" tabindex="0">
                <div class="lz-status"><span class="lz-msg">lobz 98</span><span class="lz-info"></span><span class="lz-clock"></span></div>
                <div class="lz-stage"><canvas class="lz-canvas" aria-label="the map: drag from your unit to aim"></canvas></div>
                <div class="lz-hud">
                    <div class="lz-weapons" role="group" aria-label="weapons"></div>
                    <div class="lz-gauges">
                        <span class="lz-g">angle <b class="lz-angle">45</b></span>
                        <span class="lz-g">power <span class="lz-bar lz-power" title="power"><i></i></span></span>
                        <span class="lz-g"><span class="lz-wtxt">wind</span> <span class="lz-bar lz-wind" title="wind"><i></i></span></span>
                    </div>
                    <div class="lz-tools"></div>
                </div>
                <div class="lz-over" hidden></div>
            </div>`;
        root = winRef.body.querySelector('.lz-app');
        cv = root.querySelector('.lz-canvas');
        ctx = cv.getContext('2d');
        stage = root.querySelector('.lz-stage');
        overEl = root.querySelector('.lz-over');
        msgEl = root.querySelector('.lz-msg');
        infoEl = root.querySelector('.lz-info');
        clockEl = root.querySelector('.lz-clock');
        weaponsEl = root.querySelector('.lz-weapons');
        toolsEl = root.querySelector('.lz-tools');
        angleEl = root.querySelector('.lz-angle');
        powerEl = root.querySelector('.lz-power i');
        windEl = root.querySelector('.lz-wind i');
        windTxt = root.querySelector('.lz-wtxt');
        terrain = document.createElement('canvas');
        terrain.width = W; terrain.height = H;
        tctx = terrain.getContext('2d');
        bindInput();
        ro = new ResizeObserver(() => resize());
        ro.observe(stage);
        mo = new MutationObserver(() => { if (winRef && winRef.win.style.display === 'none') autoPause(); });
        mo.observe(winRef.win, { attributes: true, attributeFilter: ['style'] });
        document.addEventListener('visibilitychange', onVisibility);
        const cleanup = winRef.win._cleanup;
        winRef.win._cleanup = () => {
            stopGame();
            cancelAnimationFrame(raf); raf = 0;
            clearInterval(hiddenTimer); hiddenTimer = 0;
            if (ro) ro.disconnect();
            if (mo) mo.disconnect();
            document.removeEventListener('visibilitychange', onVisibility);
            winRef = null; root = null; G = null; cv = null; ctx = null;
            if (cleanup) cleanup();
        };
        resize();
        raf = requestAnimationFrame(loop);
        setTimeout(() => root && root.focus({ preventScroll: true }), 30);
        return true;
    }
    function resize() {
        if (!stage || !cv) return;
        dpr = min(2, window.devicePixelRatio || 1);
        const w = max(1, stage.clientWidth), h = max(1, stage.clientHeight);
        cv.width = round(w * dpr); cv.height = round(h * dpr);
        k = cv.width / W;
        sky = null;
    }
    function onVisibility() {
        if (document.hidden) autoPause();
        clearInterval(hiddenTimer); hiddenTimer = 0;
        if (document.hidden && G && G.online) hiddenTimer = setInterval(() => { if (!document.hidden && hiddenTimer) { clearInterval(hiddenTimer); hiddenTimer = 0; } else if (ctx) tick(performance.now()); }, 250);
    }
    function autoPause() { if (G && !G.online && !G.paused && G.st && !G.st.over) setPaused(true); }

    // ---------------------------------------------------------------
    // a game on this screen
    // ---------------------------------------------------------------
    function newG(o) {
        return {
            online: !!o.session, session: o.session || null, isHost: !o.session || !!o.isHost, me: o.me, seatIds: o.seatIds || [],
            st: o.st || null, mask: o.st ? S.buildMask(o.st) : null, humans: o.humans || 1,
            aim: { angle: 45, power: 60, weapon: 'shell', walk: 0 }, walkView: null, remote: null,
            anim: null, queue: [], paused: false, pauseLeft: 0, deadline: 0, botAt: 0, botPlan: null, sent: -1,
            n: 0, lastN: -1, unsubs: [], hiAt: 0, lost: false, recorded: false, aimSentAt: 0, aimKey: '', drag: null, lastTurnKey: ''
        };
    }
    function stopGame() {
        if (!G) return;
        G.unsubs.forEach(u => { try { u(); } catch (e) { } });
        G.unsubs = [];
        if (G.session && G.session.alive) { try { G.session.leave(); } catch (e) { } }
        G = null;
    }
    function myName() {
        try { if (window.Netplay && Netplay.profile) return String(Netplay.profile().name || 'you').slice(0, 16); } catch (e) { }
        return 'you';
    }
    function shuffled(a, seed) {
        const b = a.slice(), o = { s: (seed >>> 0) || 1 };
        for (let i = b.length - 1; i > 0; i--) { const j = S.rnd(o, 's') % (i + 1); const t = b[i]; b[i] = b[j]; b[j] = t; }
        return b;
    }
    function startLocal(o) {
        mount();
        stopGame();
        const p = Object.assign(prefs(), o || {});
        writeJson(PREFS_KEY, { map: p.map, bots: p.bots, level: p.level, per: p.per });
        const seed = p.seed !== undefined ? p.seed >>> 0 : (Math.random() * 4294967296) >>> 0;
        const names = shuffled(BOT_NAMES, seed);
        const seats = [{ name: myName(), bot: false }];
        for (let i = 0; i < p.bots; i++) seats.push({ name: names[i], bot: true, level: p.level });
        const st = S.newMatch({ map: p.map, seed, per: p.per, seats });
        G = newG({ st, me: 0 });
        record(s => { s.games++; });
        hideOver();
        enterTurn();
        save();
    }
    function resumeLocal() {
        const sv = readJson(SAVE_KEY);
        if (!sv || !S.valid(sv.st) || sv.st.over) { removeKey(SAVE_KEY); return false; }
        mount();
        stopGame();
        G = newG({ st: sv.st, me: 0 });
        hideOver();
        enterTurn();
        return true;
    }
    function save() {
        if (!G || G.online || !G.st) return;
        if (G.st.over) removeKey(SAVE_KEY);
        else writeJson(SAVE_KEY, { st: G.st });
    }
    const savedMatch = () => { const sv = readJson(SAVE_KEY); return sv && S.valid(sv.st) && !sv.st.over ? sv : null; };

    const seatName = s => (G && G.st && G.st.seats[s] ? G.st.seats[s].name : '?');
    const myTurn = () => !!(G && G.st && !G.st.over && !G.anim && !G.paused && G.me >= 0 && G.st.turnSeat === G.me && !G.st.seats[G.me].bot && G.sent !== G.st.shotNo);
    const activeUnit = () => (G && G.st && !G.st.over ? G.st.units[G.st.turnUnit] : null);

    // the start of a turn on this screen: the aim, the clock, the words
    function enterTurn() {
        if (!G || !G.st) return;
        const st = G.st;
        paintTerrain();
        G.walkView = null; G.remote = null; G.botPlan = null; G.botAt = 0;
        if (st.over) { refresh(); showEnd(); return; }
        const u = activeUnit();
        if (G.isHost) G.deadline = performance.now() + TURN_MS;
        if (st.turnSeat === G.me) {
            G.aim.walk = 0;
            if (S.ammoOf(u, G.aim.weapon) === 0) G.aim.weapon = 'shell';
            // face whoever is nearest
            const foe = st.units.filter(v => v.alive && v.seat !== u.seat).sort((a, b) => abs(a.x - u.x) - abs(b.x - u.x))[0];
            if (foe && (foe.x < u.x) !== (G.aim.angle > 90)) G.aim.angle = 180 - G.aim.angle;
            if (!G.st.seats[G.me].bot) sfx.turn();
        }
        const key = st.shotNo + ':' + st.turnUnit;
        if (key !== G.lastTurnKey) G.lastTurnKey = key;
        refresh();
    }

    // ---------------------------------------------------------------
    // firing: the host runs it, a guest asks
    // ---------------------------------------------------------------
    function fireNow() {
        if (!myTurn()) return;
        const inp = { angle: G.aim.angle, power: G.aim.power, weapon: G.aim.weapon, walk: G.aim.walk };
        if (G.isHost) hostFire(G.me, inp);
        else {
            if (!G.session || !G.session.alive) return;
            G.session.sendToHost('lobz:fire', { sn: G.st.shotNo, input: inp });
            G.sent = G.st.shotNo;
            say('fired. waiting for the host...');
            refresh();
        }
    }
    function hostFire(seat, input) {
        if (G.anim) { G.queue.push({ seat, input, sn: G.st.shotNo }); return true; }
        const st = G.st;
        if (st.over || st.turnSeat !== seat) return false;
        const pre = snapshot(st);
        const preHash = S.stateHash(st);
        const rec = S.fire(st, G.mask, input);
        if (!rec.ok) return false;
        if (seat === G.me) record(s => { s.shots++; if (rec.hits.length) s.hits++; });
        G.deadline = performance.now() + rec.steps * STEP_MS / speed + TURN_MS;
        broadcast('shot', { input: rec.input, preHash, steps: rec.steps });
        playShot(rec, pre);
        save();
        return true;
    }
    function hostSkip() {
        const st = G.st;
        const seat = st.turnSeat;
        S.skip(st);
        note(seat === G.me ? 'you ran out of time.' : seatName(seat) + ' ran out of time.');
        enterTurn();
        broadcast('skip', {});
        save();
    }
    function snapshot(st) { return st.units.map(u => ({ x: u.x, y: u.y, hp: u.hp, alive: u.alive })); }
    function broadcast(kind, extra, only) {
        if (!G.online || !G.isHost || !G.session) return;
        G.n++;
        const left = max(0, round(G.deadline - performance.now()));
        G.session.send('lobz:st', Object.assign({ n: G.n, kind, st: G.st, hash: S.stateHash(G.st), left, seats: G.seatIds }, extra || {}), only);
    }

    // ---------------------------------------------------------------
    // playback: a recording at 60 steps a second
    // ---------------------------------------------------------------
    function playShot(rec, pre) {
        const tracks = [], units = new Map(), booms = [], dmg = [], marks = [];
        for (const e of rec.ev) {
            if (e.k === 'p') tracks.push(e);
            else if (e.k === 'u') { if (!units.has(e.i)) units.set(e.i, []); units.get(e.i).push(e); }
            else if (e.k === 'x') booms.push(e);
            else if (e.k === 'd') dmg.push(e);
            else marks.push(e);
        }
        for (const list of units.values()) list.sort((a, b) => a.t - b.t);
        G.anim = { rec, pre, tracks, units, booms, dmg, marks, start: performance.now(), step: 0, carved: 0, heard: 0, done: false };
        G.remote = null; G.walkView = null; G.drag = null;
        const shooter = G.st.seats[rec.seat];
        say((rec.seat === G.me ? 'you' : shooter ? shooter.name : '?') + ' fired a ' + WNAMES[rec.input.weapon] + '...', rec.seat === G.me);
        refresh();
    }
    function animTick(now) {
        const A = G.anim;
        const s = floor((now - A.start) * speed / STEP_MS);
        A.step = s;
        // carve as the explosions happen
        while (A.carved < A.booms.length && A.booms[A.carved].t <= s) {
            const b = A.booms[A.carved++];
            tctx.save();
            tctx.globalCompositeOperation = 'destination-out';
            tctx.beginPath(); tctx.arc(b.x + 0.5, b.y + 0.5, b.r + 0.5, 0, Math.PI * 2); tctx.fill();
            tctx.restore();
            if (!b.dig) sfx.boom(b.r > 20);
        }
        while (A.heard < A.marks.length && A.marks[A.heard].t <= s) {
            const m = A.marks[A.heard++];
            if (m.k === 'fire') sfx.fire();
            else if (m.k === 'bounce') sfx.bounce();
            else if (m.k === 'splash') sfx.splash();
        }
        if (s >= A.rec.steps) finishAnim();
    }
    function finishAnim() {
        const rec = G.anim.rec;
        G.anim = null;
        paintTerrain();
        const names = rec.dead.map(i => (G.st.units[i].seat === G.me ? 'you' : seatName(G.st.units[i].seat)));
        const hurt = rec.ev.filter(e => e.k === 'd').reduce((a, e) => a + e.v, 0);
        let line = rec.input.weapon === 'teleport' ? 'whoosh.' : hurt ? hurt + ' damage.' : 'a miss.';
        if (names.length) line += ' ' + names.join(' and ') + (names.length > 1 ? ' are' : names[0] === 'you' ? ' are' : ' is') + ' out.';
        if (G.st.drowned && G.st.drowned.length) line += ' the water rises.';
        note(line);
        enterTurn();
        if (G.isHost && G.queue.length) {
            const q = G.queue.shift();
            if (q.sn === G.st.shotNo) hostFire(q.seat, q.input);
        }
    }
    // where a unit is at this step of the playback
    function unitView(i) {
        const u = G.st.units[i];
        const A = G.anim;
        if (!A) {
            if (G.walkView && G.walkView.i === i) return { x: G.walkView.x, y: G.walkView.y, hp: u.hp, alive: u.alive, wet: false };
            return { x: u.x, y: u.y, hp: u.hp, alive: u.alive, wet: u.y >= G.st.water };
        }
        const p = A.pre[i] || u;
        let x = p.x, y = p.y, alive = p.alive, hp = p.hp;
        const list = A.units.get(i);
        if (list) for (const e of list) {
            if (e.t > A.step) break;
            const n = e.pts.length / 2, j = min(n - 1, A.step - e.t);
            if (j >= 0) { x = e.pts[2 * j]; y = e.pts[2 * j + 1]; }
        }
        for (const e of A.marks) {
            if (e.t > A.step) break;
            if (e.k === 'tp' && e.i === i) { x = e.x; y = e.y; }
            if ((e.k === 'splash' || e.k === 'off') && e.i === i) alive = false;
        }
        for (const e of A.dmg) { if (e.t > A.step) break; if (e.i === i) hp = max(0, hp - e.v); }
        return { x, y, hp, alive, wet: !alive && y >= G.st.water };
    }

    // ---------------------------------------------------------------
    // the frame: bots, the clock, then the picture
    // ---------------------------------------------------------------
    function loop() {
        raf = requestAnimationFrame(loop);
        if (!ctx) return;
        const now = performance.now();
        tick(now);
        draw(now);
    }
    // the rules' side of a frame; a hidden tab gets no frames, so an
    // interval keeps the host's bots and clock going while it is hidden
    function tick(now) {
        if (G && G.st) {
            if (G.anim) animTick(now);
            if (!G.anim && G.isHost && !G.paused && !G.st.over) hostTick(now);
            if (!G.isHost && G.online && !G.st && now > G.hiAt) hello(now);
            clockTick(now);
            if (G.online && !G.anim && myTurn()) sendAim(now);
        } else if (G && G.online && !G.isHost && now > G.hiAt) hello(now);
    }
    let hiddenTimer = 0;
    function hello(now) {
        G.hiAt = now + 1500;
        if (G.session && G.session.alive) G.session.sendToHost('lobz:hi', {});
    }
    function hostTick(now) {
        const st = G.st, seat = st.seats[st.turnSeat];
        if (seat.bot) {
            if (!G.botAt) { G.botAt = now + 650 / speed; return; }
            if (!G.botPlan && now >= G.botAt) {
                G.botPlan = S.botInput(st, G.mask, seat.level);
                G.botAt = now + 550 / speed;
                if (G.online) G.session.send('lobz:aim', { sn: st.shotNo, s: st.turnSeat, a: G.botPlan.angle, p: G.botPlan.power, w: G.botPlan.weapon, k: 0 });
                refresh();
                return;
            }
            if (G.botPlan && now >= G.botAt) { const plan = G.botPlan; G.botPlan = null; G.botAt = 0; hostFire(st.turnSeat, plan); }
            return;
        }
        if (now > G.deadline) hostSkip();
    }
    let clockShown = -1;
    function clockTick(now) {
        if (!clockEl) return;
        let left = -1;
        if (G.st && !G.st.over && !G.anim && !G.st.seats[G.st.turnSeat].bot) left = G.paused ? G.pauseLeft : max(0, G.deadline - now);
        const sec = left < 0 ? -1 : Math.ceil(left / 1000);
        if (sec === clockShown) return;
        clockShown = sec;
        clockEl.textContent = sec < 0 ? '' : '0:' + String(sec).padStart(2, '0');
        clockEl.classList.toggle('lz-late', sec >= 0 && sec <= 5);
    }
    function sendAim(now) {
        if (now - G.aimSentAt < 110) return;
        const key = G.aim.angle + ',' + G.aim.power + ',' + G.aim.weapon + ',' + G.aim.walk;
        if (key === G.aimKey) return;
        G.aimKey = key; G.aimSentAt = now;
        const m = { sn: G.st.shotNo, s: G.me, a: G.aim.angle, p: G.aim.power, w: G.aim.weapon, k: G.aim.walk };
        if (G.isHost) G.session.send('lobz:aim', m);
        else G.session.sendToHost('lobz:aim', m);
    }

    // ---------------------------------------------------------------
    // the picture
    // ---------------------------------------------------------------
    const PALETTE = {
        hills: { top: [70, 170, 60], top2: [40, 120, 40], dirt: [150, 100, 55], dirt2: [120, 78, 40], sky: ['#5d9ee8', '#cfe6ff'] },
        islands: { top: [230, 210, 120], top2: [200, 175, 90], dirt: [160, 120, 70], dirt2: [130, 95, 55], sky: ['#3f8fe0', '#e0f2ff'] },
        canyon: { top: [210, 120, 60], top2: [170, 90, 45], dirt: [180, 95, 55], dirt2: [140, 70, 40], sky: ['#e8a060', '#fde8c8'] }
    };
    function paintTerrain() {
        if (!tctx || !G || !G.mask) return;
        const pal = PALETTE[G.st.map] || PALETTE.hills;
        const img = tctx.createImageData(W, H), px = new Uint32Array(img.data.buffer);
        const m = G.mask;
        const pack = (c, a) => ((a << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
        const top = pack(pal.top, 255), top2 = pack(pal.top2, 255), dirt = pack(pal.dirt, 255), dirt2 = pack(pal.dirt2, 255);
        const edge = pack([60, 40, 25], 255);
        for (let x = 0; x < W; x++) {
            let d = 99;
            for (let y = 0; y < H; y++) {
                const i = y * W + x;
                if (!m[i]) { d = -1; continue; }
                d = d < 0 ? 0 : d + 1;
                let c;
                if (d < 3) c = top; else if (d < 6) c = top2;
                else c = (S.hash(x >> 1, y >> 1) & 7) === 0 || ((y + (x >> 3)) % 23 === 0) ? dirt2 : dirt;
                // a dark rim where dirt meets a cave from the side or below
                if (d >= 3 && ((x > 0 && !m[i - 1]) || (x < W - 1 && !m[i + 1]) || (y < H - 1 && !m[i + W]))) c = edge;
                px[i] = c;
            }
        }
        tctx.putImageData(img, 0, 0);
    }
    function draw(now) {
        const c = ctx, cw = cv.width, ch = cv.height;
        if (!G || !G.st) {
            c.fillStyle = '#5d9ee8'; c.fillRect(0, 0, cw, ch);
            return;
        }
        const st = G.st, pal = PALETTE[st.map] || PALETTE.hills;
        if (!sky || sky.map !== st.map) {
            const g = c.createLinearGradient(0, 0, 0, ch);
            g.addColorStop(0, pal.sky[0]); g.addColorStop(1, pal.sky[1]);
            sky = { map: st.map, g };
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = sky.g; c.fillRect(0, 0, cw, ch);
        c.setTransform(k, 0, 0, k, 0, 0);
        drawClouds(c, now);
        c.imageSmoothingEnabled = false;
        c.drawImage(terrain, 0, 0);
        const A = G.anim;
        // units
        for (let i = 0; i < st.units.length; i++) drawUnit(c, i, now);
        // the aim of whoever's turn it is
        if (!A && !st.over) drawAim(c, now);
        if (A) drawPlayback(c, A);
        // water on top of everything that sank
        const wy = st.water;
        c.fillStyle = 'rgba(24, 70, 190, 0.82)';
        c.fillRect(0, wy, W, H - wy);
        c.fillStyle = 'rgba(200, 230, 255, 0.55)';
        const ph = (now / 400) % 24;
        for (let x = -24 + ph; x < W; x += 24) c.fillRect(x, wy, 12, 2);
        if (G.paused) {
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 0, W, H);
            c.fillStyle = '#fff'; c.font = 'bold 28px Tahoma, sans-serif'; c.textAlign = 'center';
            c.fillText('paused', W / 2, H / 2);
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
    }
    function drawClouds(c, now) {
        const wind = G.st.wind;
        c.fillStyle = 'rgba(255,255,255,0.75)';
        for (let i = 0; i < 5; i++) {
            const h = S.hash(G.st.seed, i);
            const base = (h % W) + (now / 1000) * wind * 3;
            const x = ((base % (W + 120)) + W + 120) % (W + 120) - 60, y = 30 + (h >>> 8) % 90;
            c.beginPath();
            c.ellipse(x, y, 34, 10, 0, 0, Math.PI * 2);
            c.ellipse(x + 18, y - 6, 20, 9, 0, 0, Math.PI * 2);
            c.fill();
        }
    }
    function drawUnit(c, i, now) {
        const st = G.st, u = st.units[i], v = unitView(i);
        if (v.wet || (!v.alive && (v.x <= 0 || v.x >= W - 1))) return;
        const col = INK[u.seat % 4];
        if (!v.alive || v.hp <= 0) {
            // a little grave where it fell
            if (G.anim && v.alive) { /* still dropping: drawn as alive below */ } else {
                c.fillStyle = '#909090'; c.fillRect(v.x - 1, v.y - 11, 3, 11); c.fillRect(v.x - 4, v.y - 8, 9, 3);
                c.fillStyle = '#505050'; c.fillRect(v.x - 1, v.y - 11, 1, 11);
                return;
            }
        }
        const isTurn = !G.anim && !st.over && i === st.turnUnit;
        const bob = isTurn ? floor(now / 300) % 2 : 0;
        const x = v.x, y = v.y - bob;
        c.fillStyle = '#000';
        c.beginPath(); c.ellipse(x, y - 5.5, 6.5, 6.5, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = col;
        c.beginPath(); c.ellipse(x, y - 5.5, 5.5, 5.5, 0, 0, Math.PI * 2); c.fill();
        // eyes look where the barrel points
        const aim = aimFor(i);
        const dir = aim ? (aim.angle > 90 ? -1 : 1) : (x > W / 2 ? -1 : 1);
        c.fillStyle = '#fff'; c.fillRect(x + dir * 1, y - 9, 3, 3);
        c.fillStyle = '#000'; c.fillRect(x + dir * 2, y - 8, 1, 2);
        // name and health
        c.font = '9px Tahoma, sans-serif'; c.textAlign = 'center';
        const name = st.seats[u.seat].name + (st.per > 1 ? ' ' + (S.unitsOf(st, u.seat).indexOf(i) + 1) : '');
        c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillText(name, x + 1, y - 22);
        c.fillStyle = isTurn ? '#ffff80' : '#fff'; c.fillText(name, x, y - 23);
        c.fillStyle = '#000'; c.fillRect(x - 11, y - 19, 22, 5);
        c.fillStyle = v.hp > 50 ? '#20c040' : v.hp > 25 ? '#e0c000' : '#e02020';
        c.fillRect(x - 10, y - 18, round(20 * v.hp / 100), 3);
        if (isTurn) {
            c.strokeStyle = '#ffff80'; c.lineWidth = 1;
            c.beginPath(); c.moveTo(x - 3, y - 33); c.lineTo(x + 3, y - 33); c.lineTo(x, y - 29); c.closePath(); c.stroke();
        }
    }
    // the angle and power being shown for unit i: mine while I aim, a guest's as it
    // aims (sent along), a bot's plan just before it fires
    function aimFor(i) {
        const st = G.st;
        if (G.anim || st.over || i !== st.turnUnit) return null;
        if (st.turnSeat === G.me && !st.seats[G.me].bot) return G.aim;
        if (G.botPlan) return G.botPlan;
        if (G.remote && G.remote.sn === st.shotNo) return { angle: G.remote.a, power: G.remote.p, weapon: G.remote.w, walk: G.remote.k };
        return null;
    }
    function drawAim(c, now) {
        const st = G.st, i = st.turnUnit, aim = aimFor(i);
        if (!aim) return;
        const v = unitView(i);
        const cx = v.x, cy = v.y - 6;
        const ca = S.cosD(aim.angle) / 4096, sa = S.sinD(aim.angle) / 4096;
        // the barrel
        c.strokeStyle = '#202020'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + ca * 11, cy - sa * 11); c.stroke();
        // power as an arrow, dotted out to the crosshair
        const len = 16 + aim.power * 0.9;
        c.fillStyle = 'rgba(255,255,255,0.85)';
        for (let d = 16; d < len; d += 6) c.fillRect(cx + ca * d - 1, cy - sa * d - 1, 2, 2);
        const tx = cx + ca * len, ty = cy - sa * len;
        c.strokeStyle = (now / 250) % 2 < 1 ? '#ff2020' : '#ffffff'; c.lineWidth = 1.5;
        c.beginPath(); c.arc(tx, ty, 5, 0, Math.PI * 2);
        c.moveTo(tx - 8, ty); c.lineTo(tx + 8, ty); c.moveTo(tx, ty - 8); c.lineTo(tx, ty + 8); c.stroke();
    }
    function drawPlayback(c, A) {
        const s = A.step;
        // shots
        for (const p of A.tracks) {
            const j = s - p.t;
            const n = p.pts.length / 2;
            if (j < 0 || j >= n) continue;
            // a short tail
            c.fillStyle = 'rgba(255,255,255,0.6)';
            for (let b = max(0, j - 8); b < j; b += 2) c.fillRect(p.pts[2 * b] - 1, p.pts[2 * b + 1] - 1, 2, 2);
            const x = p.pts[2 * j], y = p.pts[2 * j + 1];
            c.fillStyle = '#000';
            c.beginPath(); c.arc(x, y, p.w === 'bomb' ? 2 : 3.2, 0, Math.PI * 2); c.fill();
            c.fillStyle = p.w === 'cluster' || p.w === 'bomb' ? '#ff8000' : p.w === 'bouncer' ? '#20d040' : p.w === 'digger' ? '#c0c0c0' : p.w === 'teleport' ? '#c040ff' : '#606060';
            c.beginPath(); c.arc(x, y, p.w === 'bomb' ? 1.2 : 2, 0, Math.PI * 2); c.fill();
        }
        // explosions: a flash that grows and fades
        for (const b of A.booms) {
            const a = s - b.t;
            if (a < 0 || a > 22) continue;
            const f = a / 22, r = b.r * (0.8 + 0.5 * f);
            c.fillStyle = 'rgba(230,' + round(120 - 90 * f) + ',20,' + (1 - f).toFixed(3) + ')';
            c.beginPath(); c.arc(b.x, b.y, r, 0, Math.PI * 2); c.fill();
            c.fillStyle = 'rgba(255,' + round(220 - 120 * f) + ',60,' + (1 - f).toFixed(3) + ')';
            c.beginPath(); c.arc(b.x, b.y, r * 0.7, 0, Math.PI * 2); c.fill();
            if (a < 6) {
                c.fillStyle = 'rgba(255,255,220,' + (1 - a / 6).toFixed(3) + ')';
                c.beginPath(); c.arc(b.x, b.y, r * 0.35, 0, Math.PI * 2); c.fill();
            }
        }
        // splashes
        for (const m of A.marks) {
            const a = s - m.t;
            if (m.k !== 'splash' || a < 0 || a > 30) continue;
            c.fillStyle = 'rgba(220,240,255,' + (1 - a / 30).toFixed(3) + ')';
            for (let q = -2; q <= 2; q++) c.fillRect(m.x + q * 4 - 1, m.y - 10 * Math.sin(Math.PI * a / 30) * (3 - abs(q)) / 3, 2, 4);
        }
        // damage numbers float up
        c.font = 'bold 12px Tahoma, sans-serif'; c.textAlign = 'center';
        for (const d of A.dmg) {
            const a = s - d.t;
            if (a < 0 || a > 70) continue;
            const v = unitView(d.i);
            c.fillStyle = '#000'; c.fillText('-' + d.v, v.x + 1, v.y - 30 - a * 0.35 + 1);
            c.fillStyle = d.why === 'fall' ? '#ffe060' : '#ff4040'; c.fillText('-' + d.v, v.x, v.y - 30 - a * 0.35);
        }
    }

    // ---------------------------------------------------------------
    // the words and buttons round the map
    // ---------------------------------------------------------------
    // a line about what just happened, shown in front of whose turn it is for a few seconds
    function note(text) { if (G) { G.note = text; G.noteAt = performance.now(); } say(text); }
    function say(text, mine) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.classList.toggle('lz-mine', !!mine);
    }
    // only touch the buttons when they change: a drag refreshes sixty times a second
    function setHtml(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }
    function refresh() {
        if (!root || !G) return;
        const st = G.st;
        const mine = myTurn();
        const u = st && !st.over ? activeUnit() : null;
        const aim = u ? aimFor(st.turnUnit) || G.aim : G.aim;
        // weapons: mine to pick on my turn, the shooter's otherwise
        const owner = u && st.turnSeat === G.me ? u : null;
        setHtml(weaponsEl, S.WEAPON_IDS.map((w, n) => {
            const left = owner ? S.ammoOf(owner, w) : -1;
            const label = WNAMES[w] + (left >= 0 ? ' <small>x' + left + '</small>' : '');
            return `<button class="lz-btn" data-w="${w}" title="${WNAMES[w]} (${n + 1})" aria-pressed="${aim.weapon === w}"${mine && left !== 0 ? '' : ' disabled'}>${label}</button>`;
        }).join(''));
        angleEl.textContent = (aim.angle > 90 ? 180 - aim.angle : aim.angle) + (aim.angle > 90 ? ' left' : aim.angle < 90 ? ' right' : ' up');
        powerEl.style.width = 'calc(' + aim.power + '% - 2px)';
        const wind = st ? st.wind : 0;
        const wpct = abs(wind) / S.MAX_WIND * 50;
        windEl.style.left = wind < 0 ? 'calc(' + (50 - wpct) + '%)' : '50%';
        windEl.style.width = 'calc(' + wpct + '% - 1px)';
        windTxt.textContent = 'wind ' + (wind < 0 ? '<' + abs(wind) : wind > 0 ? abs(wind) + '>' : '0');
        let tools = '';
        if (G.online) tools = '<button class="lz-btn" data-act="help">help</button><button class="lz-btn" data-act="leave">leave</button>';
        else tools = `<button class="lz-btn" data-act="pause"${!st || st.over ? ' disabled' : ''}>${G.paused ? 'resume' : 'pause'}</button><button class="lz-btn" data-act="menu">menu</button>`;
        tools += `<button class="lz-btn" data-act="walkl" title="walk left (a)"${mine ? '' : ' disabled'}>&lt; walk</button><button class="lz-btn" data-act="walkr" title="walk right (d)"${mine ? '' : ' disabled'}>walk &gt;</button>`;
        tools += `<button class="lz-btn lz-go" data-act="fire" title="fire (space)"${mine ? '' : ' disabled'}>fire</button>`;
        setHtml(toolsEl, tools);
        if (st) {
            const alive = st.units.filter(v => v.alive).length;
            infoEl.textContent = 'round ' + st.round + ' · ' + alive + ' standing' + (st.round >= S.SUDDEN ? ' · rising water' : '');
        } else infoEl.textContent = '';
        if (!G.anim && st && !st.over && !G.paused) {
            const pre = G.note && performance.now() - G.noteAt < 5000 ? G.note + ' ' : '';
            if (mine) say(pre + 'your turn: drag on the map to aim, then fire.' + (G.aim.walk ? ' walking ' + abs(G.aim.walk) + ' px.' : ''), true);
            else if (st.turnSeat === G.me && G.sent === st.shotNo) say('fired. waiting for the host...');
            else say(pre + seatName(st.turnSeat) + (st.seats[st.turnSeat].bot ? ' is aiming...' : "'s turn..."));
        }
        root.dataset.turn = mine ? 'me' : '';
    }

    // ---------------------------------------------------------------
    // dialogs
    // ---------------------------------------------------------------
    function dialog(title, inner) {
        overEl.innerHTML = `<div class="lz-dlg" role="dialog" aria-label="${esc(title)}"><div class="lz-dlg-bar">${esc(title)}</div><div class="lz-dlg-in">${inner}</div></div>`;
        overEl.hidden = false;
        // on a short window (a phone) the app grows until the whole dialog fits
        root.style.minHeight = '';
        const need = overEl.firstElementChild.scrollHeight + 26;
        if (need > root.clientHeight) root.style.minHeight = need + 'px';
        const go = overEl.querySelector('.lz-go') || overEl.querySelector('button');
        if (go) go.focus({ preventScroll: true });
    }
    function hideOver() { if (!overEl) return; overEl.hidden = true; overEl.innerHTML = ''; if (root) { root.style.minHeight = ''; root.focus({ preventScroll: true }); } }
    function seg(act, list, cur) {
        return '<span class="lz-seg">' + list.map(([v, l]) => `<button class="lz-btn" data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('') + '</span>';
    }
    function showMenu() {
        stopGame();
        G = null;
        if (!root) return;
        say('lobz 98');
        clockShown = -2;
        refreshBare();
        const p = prefs(), s = stats();
        dialog('lobz 98', `
            <div class="lz-title">lobz <b>98</b></div>
            <p>goal: be the last one standing. lob things at the others, mind the wind, stay out of the water.</p>
            <div class="lz-row"><span class="lz-label">terrain</span>${seg('map', [['hills', 'hills'], ['islands', 'islands'], ['canyon', 'canyon']], p.map)}</div>
            <div class="lz-row"><span class="lz-label">bots</span>${seg('bots', [[1, 'one'], [2, 'two'], [3, 'three']], p.bots)}</div>
            <div class="lz-row"><span class="lz-label">bot aim</span>${seg('level', [['easy', 'easy'], ['normal', 'normal'], ['hard', 'hard']], p.level)}</div>
            <div class="lz-row"><span class="lz-label">units each</span>${seg('per', [[1, 'one'], [2, 'two']], p.per)}</div>
            <div class="lz-actions">
                <button class="lz-btn" data-act="help">how to play</button>
                <button class="lz-btn" data-act="online">play online</button>
                ${savedMatch() ? '<button class="lz-btn" data-act="continue">continue</button>' : ''}
                <button class="lz-btn lz-go" data-act="start">start</button>
            </div>
            <p class="lz-note">${s.games ? `matches ${s.games}, won ${s.wins}${s.shots ? ' · shots that hurt somebody ' + round(100 * s.hits / s.shots) + '%' : ''}` : 'no matches yet. the hills are untouched, for now'}${s.onlineGames ? `<br>online ${s.onlineGames}, won ${s.onlineWins}` : ''}</p>`);
    }
    // the bar under an empty map, before a match
    function refreshBare() {
        setHtml(weaponsEl, S.WEAPON_IDS.map(w => `<button class="lz-btn" disabled>${WNAMES[w]}</button>`).join(''));
        setHtml(toolsEl, '<button class="lz-btn" data-act="menu">menu</button>');
        infoEl.textContent = ''; clockEl.textContent = '';
    }
    let helpBack = false;
    function showHelp() {
        helpBack = !G;
        dialog('how to play lobz', `
            <ul class="lz-help">
                <li>everybody takes turns. on yours, aim, pick a weapon and fire once. you have <b>30 seconds</b>.</li>
                <li><b>drag</b> on the map from your unit towards where the shot should go: the further you drag, the harder it flies. or <b>arrows</b>: left/right for the angle, up/down for the power, shift for big steps.</li>
                <li><b>space</b> or <b>fire</b> fires. <b>a</b>/<b>d</b> or the walk buttons walk up to ${S.WALK_MAX} px first. <b>1-5</b> pick a weapon.</li>
                <li>the wind gauge pushes every shot sideways. gravity does the rest.</li>
                <li><b>shell</b>: a plain bang. <b>cluster</b>: bangs, then five little ones. <b>bouncer</b>: bounces three times, then bangs. <b>digger</b>: tunnels through dirt and bangs at the end. <b>teleport</b>: you go where it lands, once.</li>
                <li>every bang takes the dirt with it. falling far hurts. the water, or off the edge of the map, is out. from round ${S.SUDDEN} the water rises.</li>
            </ul>
            <div class="lz-actions"><button class="lz-btn lz-go" data-act="closehelp">got it</button></div>`);
    }
    function showEnd() {
        const st = G.st, me = G.me;
        const won = st.winner >= 0 && st.winner === me;
        if (!G.recorded) {
            G.recorded = true;
            record(s => {
                if (won) s.wins++;
                if (G.online) { s.onlineGames++; if (won) s.onlineWins++; }
            });
            if (won) {
                unlock('lobz_win');
                if (G.online && G.humans >= 2) unlock('lobz_online');
            }
            (won ? sfx.win : sfx.lose)();
            if (!G.online) removeKey(SAVE_KEY);
        }
        const rows = st.seats.map((s, i) => {
            const units = st.units.filter(u => u.seat === i);
            const hp = units.reduce((a, u) => a + (u.alive ? u.hp : 0), 0);
            return `<tr class="${i === st.winner ? 'lz-win' : ''}"><td><span class="lz-dot" style="background:${INK[i % 4]}"></span>${esc(s.name)}${i === me ? ' (you)' : ''}</td><td class="lz-num">${hp ? hp + ' hp' : 'out'}</td></tr>`;
        }).join('');
        const head = st.winner < 0 ? 'nobody is left standing. a draw, of sorts.' : won ? 'you are the last one standing.' : esc(seatName(st.winner)) + ' is the last one standing.';
        let foot;
        if (G.online) foot = G.isHost ? '<button class="lz-btn" data-act="leave">leave</button><button class="lz-btn lz-go" data-act="rematch">rematch</button>' : '<span class="lz-note">the host can start a rematch.</span><button class="lz-btn" data-act="leave">leave</button>';
        else foot = '<button class="lz-btn" data-act="look">look at the mess</button><button class="lz-btn" data-act="menu">menu</button><button class="lz-btn lz-go" data-act="again">again</button>';
        say(won ? 'you win!' : st.winner < 0 ? 'a draw.' : seatName(st.winner) + ' wins.', won);
        dialog(won ? 'victory' : st.winner < 0 ? 'draw' : 'defeat', `
            <div class="lz-end" data-winner="${st.winner}" data-won="${won ? 1 : 0}">
            <p><b>${head}</b> ${st.round} round${st.round === 1 ? '' : 's'}, ${st.craters.length} holes in the ground.</p>
            <table class="lz-table">${rows}</table></div>
            <div class="lz-actions">${foot}</div>`);
    }
    function showLost(why) {
        if (!G) return;
        G.lost = true;
        dialog('connection', `<p>${esc(why)}</p><div class="lz-actions"><button class="lz-btn" data-act="menu">menu</button><button class="lz-btn lz-go" data-act="start">play the bots instead</button></div>`);
    }
    function setPaused(on) {
        if (!G || G.online || !G.st) return;
        if (on && !G.paused) { G.paused = true; G.pauseLeft = max(0, G.deadline - performance.now()); G.botAt = 0; G.botPlan = null; say('paused. p or resume carries on.'); }
        else if (!on && G.paused) { G.paused = false; G.deadline = performance.now() + G.pauseLeft; }
        refresh();
    }

    // ---------------------------------------------------------------
    // input
    // ---------------------------------------------------------------
    function setAim(a, p) {
        if (!myTurn()) return;
        G.aim.angle = max(0, min(180, round(a)));
        G.aim.power = max(0, min(100, round(p)));
        refresh();
    }
    function walk(d) {
        if (!myTurn()) return;
        const u = activeUnit();
        const want = max(-S.WALK_MAX, min(S.WALK_MAX, G.aim.walk + d));
        const path = S.walkPath(G.mask, u.x, u.y, want);
        // only as far as the feet actually get
        G.aim.walk = want < 0 ? -(path.pts.length / 2) : path.pts.length / 2;
        G.walkView = { i: G.st.turnUnit, x: path.x, y: path.y };
        if (want !== G.aim.walk) sfx.bad();
        refresh();
    }
    function pickWeapon(w) {
        if (!myTurn() || !S.WEAPON_IDS.includes(w)) return;
        if (S.ammoOf(activeUnit(), w) === 0) { say('no ' + WNAMES[w] + ' left.'); sfx.bad(); return; }
        G.aim.weapon = w;
        refresh();
    }
    function toWorld(e) {
        const r = cv.getBoundingClientRect();
        return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
    }
    function dragAim(e) {
        const p = toWorld(e), i = G.st.turnUnit, v = unitView(i);
        const dx = p.x - v.x, dy = (v.y - 6) - p.y;
        let a = Math.atan2(dy, dx) * 180 / Math.PI;
        if (a < 0) a = dx >= 0 ? 0 : 180;
        const d = Math.sqrt(dx * dx + dy * dy);
        setAim(a, min(100, max(0, (d - 14) / 1.2)));
    }
    function act(a, el) {
        switch (a) {
            case 'map': case 'level': {
                const p = prefs(); p[a] = el.dataset.v; writeJson(PREFS_KEY, p);
                overEl.querySelectorAll('[data-act=' + a + ']').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
                break;
            }
            case 'bots': case 'per': {
                const p = prefs(); p[a] = +el.dataset.v; writeJson(PREFS_KEY, p);
                overEl.querySelectorAll('[data-act=' + a + ']').forEach(b => b.setAttribute('aria-pressed', String(b === el)));
                break;
            }
            case 'start': case 'again': removeKey(SAVE_KEY); startLocal(); break;
            case 'continue': if (!resumeLocal()) showMenu(); break;
            case 'help': showHelp(); break;
            case 'closehelp': if (helpBack) showMenu(); else if (G && G.st && G.st.over) showEnd(); else hideOver(); break;
            case 'menu': showMenu(); break;
            case 'look': hideOver(); break;
            case 'pause': setPaused(!(G && G.paused)); break;
            case 'online': if (typeof openNetplay === 'function') openNetplay({ gameId: 'lobz' }); else if (window.Netplay) Netplay.openLobby({ gameId: 'lobz' }); break;
            case 'leave': showMenu(); break;
            case 'rematch': rematch(); break;
            case 'fire': fireNow(); break;
            case 'walkl': walk(-6); break;
            case 'walkr': walk(6); break;
        }
    }
    function bindInput() {
        root.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.dataset.w) { pickWeapon(b.dataset.w); return; }
            if (b.dataset.act) act(b.dataset.act, b);
        });
        cv.addEventListener('pointerdown', e => {
            if (!G || !myTurn()) return;
            e.preventDefault();
            try { cv.setPointerCapture(e.pointerId); } catch (_) { }
            G.drag = { id: e.pointerId };
            dragAim(e);
            root.focus({ preventScroll: true });
        });
        cv.addEventListener('pointermove', e => { if (G && G.drag && G.drag.id === e.pointerId && myTurn()) dragAim(e); });
        const end = e => { if (G && G.drag && G.drag.id === e.pointerId) G.drag = null; };
        cv.addEventListener('pointerup', end);
        cv.addEventListener('pointercancel', end);
        root.addEventListener('keydown', e => {
            if (!overEl.hidden) { if (e.key === 'Escape' && G && G.st && !G.st.over) { e.preventDefault(); hideOver(); } return; }
            if (e.target.closest && e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return;
            const key = e.key.toLowerCase(), big = e.shiftKey ? 5 : 1;
            if (key === 'p' && G && !G.online) { setPaused(!G.paused); return; }
            if (key === 'h') { showHelp(); return; }
            if (!G || !myTurn()) return;
            // left/right swing the crosshair that way round the unit
            if (key === 'arrowleft') { e.preventDefault(); setAim(G.aim.angle + big, G.aim.power); }
            else if (key === 'arrowright') { e.preventDefault(); setAim(G.aim.angle - big, G.aim.power); }
            else if (key === 'arrowup') { e.preventDefault(); setAim(G.aim.angle, G.aim.power + big); }
            else if (key === 'arrowdown') { e.preventDefault(); setAim(G.aim.angle, G.aim.power - big); }
            else if (key === ' ' || key === 'enter') { e.preventDefault(); fireNow(); }
            else if (key === 'a') walk(-2);
            else if (key === 'd') walk(2);
            else if (key >= '1' && key <= '5') pickWeapon(S.WEAPON_IDS[+key - 1]);
            else if (key === 'tab') {
                e.preventDefault();
                const u = activeUnit();
                let n = S.WEAPON_IDS.indexOf(G.aim.weapon);
                for (let t = 0; t < 5; t++) { n = (n + 1) % 5; if (S.ammoOf(u, S.WEAPON_IDS[n]) !== 0) break; }
                pickWeapon(S.WEAPON_IDS[n]);
            }
        });
    }

    // ---------------------------------------------------------------
    // online
    // ---------------------------------------------------------------
    function startOnline(session, opts) {
        mount();
        stopGame();
        hideOver();
        const slots = (Array.isArray(opts.slots) ? opts.slots : session.players.map(p => p.id)).slice(0, 4);
        const me = slots.indexOf(session.id);
        const isHost = !!session.isHost;
        const seed = (opts.seed >>> 0) || 1;
        const map = opts.options && S.MAPS.includes(opts.options.map) ? opts.options.map : 'hills';
        const per = opts.options && +opts.options.per === 2 ? 2 : 1;
        const names = shuffled(BOT_NAMES, seed);
        const seatIds = slots.slice();
        while (seatIds.length < 2) seatIds.push(null);       // a lonely host gets a bot
        const humans = slots.length;
        G = newG({ session, isHost, me, seatIds, humans });
        const s = session;
        if (isHost) {
            G.st = S.newMatch({
                map, seed, per,
                seats: seatIds.map((id, i) => id ? { name: String((s.player(id) || {}).name || 'player ' + (i + 1)).slice(0, 16), bot: false } : { name: names[i] + ' (bot)', bot: true, level: 'normal' })
            });
            G.mask = S.buildMask(G.st);
            G.unsubs.push(
                s.on('lobz:fire', (d, from) => {
                    if (!G || !from || !d || typeof d !== 'object') return;
                    const seat = G.seatIds.indexOf(from.id);
                    if (seat < 0 || G.st.seats[seat].bot || d.sn !== G.st.shotNo || G.st.turnSeat !== seat) { s.send('lobz:no', { err: 'not your turn' }, from.id); return; }
                    if (!hostFire(seat, d.input)) s.send('lobz:no', { err: 'that shot did not go' }, from.id);
                }),
                s.on('lobz:aim', (d, from) => {
                    if (!G || !from || !d || typeof d !== 'object') return;
                    const seat = G.seatIds.indexOf(from.id);
                    if (seat < 0 || seat !== G.st.turnSeat || d.sn !== G.st.shotNo || G.anim) return;
                    setRemote(d);
                    s.send('lobz:aim', Object.assign({}, G.remote, { s: seat }));
                }),
                s.on('lobz:hi', (d, from) => { if (G && from && G.seatIds.includes(from.id)) broadcast('sync', {}, from.id); }),
                s.on('player-leave', p => {
                    if (!G || !p) return;
                    const seat = G.seatIds.indexOf(p.id);
                    if (seat < 0) return;
                    G.seatIds[seat] = null;
                    const st = G.st.seats[seat];
                    st.bot = true; st.level = 'normal';
                    st.name = (st.name + ' (bot)').slice(0, 22);
                    say(p.name + ' left: a bot takes over.');
                    broadcast('sync', {});
                    refresh();
                })
            );
            enterTurn();
            broadcast('sync', {});
        } else {
            G.unsubs.push(
                s.on('lobz:st', (d, from) => {
                    if (!G || !d || typeof d !== 'object' || typeof d.n !== 'number' || !S.valid(d.st)) return;
                    const host = s.players.find(p => p.host);
                    if (!from || !host || from.id !== host.id) return;
                    if (d.n <= G.lastN) return;
                    G.lastN = d.n;
                    gotState(d);
                }),
                s.on('lobz:aim', (d, from) => {
                    if (!G || !G.st || !d || typeof d !== 'object' || d.s === G.me) return;
                    const host = s.players.find(p => p.host);
                    if (!from || !host || from.id !== host.id || d.sn !== G.st.shotNo || G.anim) return;
                    setRemote(d);
                }),
                s.on('lobz:no', d => { if (G && d && d.err) { G.sent = -1; say(String(d.err).slice(0, 80)); sfx.bad(); refresh(); } }),
                s.on('player-leave', p => { if (p && p.host) showLost('the host left the match.'); }),
                s.on('net:down', () => { if (G && !G.lost) showLost('the host stopped answering.'); })
            );
            G.hiAt = performance.now() + 600;
            say('joining the match...');
        }
        refresh();
    }
    // somebody else's aim, to draw their barrel and where their walk took them
    function setRemote(d) {
        const clamp = (v, a, b) => max(a, min(b, round(+v) || 0));
        G.remote = { sn: d.sn, a: clamp(d.a, 0, 180), p: clamp(d.p, 0, 100), w: S.WEAPON_IDS.includes(d.w) ? d.w : 'shell', k: clamp(d.k, -S.WALK_MAX, S.WALK_MAX) };
        const u = activeUnit();
        if (u) { const w = S.walkPath(G.mask, u.x, u.y, G.remote.k); G.walkView = G.remote.k ? { i: G.st.turnUnit, x: w.x, y: w.y } : null; }
        refresh();
    }
    function gotState(d) {
        const fresh = !G.st || d.kind === 'sync' && d.st.seed !== G.st.seed;
        if (Array.isArray(d.seats)) G.seatIds = d.seats.slice(0, 4);
        const deadline = performance.now() + (+d.left || 0);
        if (d.kind === 'shot' && G.st && G.st.shotNo === d.st.shotNo - 1 && S.stateHash(G.st) === d.preHash && !G.anim) {
            // replay the shot here to animate it; the host's match wins after
            const pre = snapshot(G.st);
            const rec = S.fire(G.st, G.mask, d.input);
            const same = rec.ok && S.stateHash(G.st) === d.hash;
            G.st = d.st;
            if (!same) G.mask = S.buildMask(G.st);
            G.sent = -1;
            G.deadline = deadline;
            if (rec.ok) { playShot(rec, pre); return; }
        }
        if (G.anim) {
            // a state while a shot is still flying here: finish it at once
            G.anim = null;
        }
        if (d.kind === 'skip' && G.st) note(G.st.turnSeat === G.me ? 'you ran out of time.' : seatName(G.st.turnSeat) + ' ran out of time.');
        const newMatch = fresh || !G.st || d.st.seed !== G.st.seed;
        G.st = d.st;
        G.mask = S.buildMask(G.st);
        G.sent = -1;
        G.deadline = deadline;
        if (newMatch) { G.recorded = false; hideOver(); }
        enterTurn();
    }
    function rematch() {
        if (!G || !G.online || !G.isHost || !G.session || !G.session.alive) return;
        const old = G.st;
        const seed = (S.hash(old.seed, old.shotNo + 1) || 1) >>> 0;
        G.st = S.newMatch({ map: old.map, seed, per: old.per, seats: old.seats.map(s => ({ name: s.name, bot: s.bot, level: s.level })) });
        G.mask = S.buildMask(G.st);
        G.recorded = false; G.queue = []; G.anim = null;
        hideOver();
        enterTurn();
        broadcast('sync', {});
    }

    // ---------------------------------------------------------------
    // the front door
    // ---------------------------------------------------------------
    window.startLobz = function () {
        const fresh = mount();
        if (fresh || !G) showMenu();
        return winRef && winRef.win;
    };
    function paintAvatar(canvas) {
        const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#5d9ee8'); g.addColorStop(1, '#cfe6ff');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.fillStyle = '#46aa3c';
        c.beginPath(); c.moveTo(0, h); c.quadraticCurveTo(w * 0.5, h * 0.25, w, h); c.fill();
        c.fillStyle = '#000'; c.beginPath(); c.arc(w * 0.5, h * 0.5, w * 0.16, 0, Math.PI * 2); c.fill();
        c.fillStyle = INK[0]; c.beginPath(); c.arc(w * 0.5, h * 0.5, w * 0.13, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#202020'; c.lineWidth = max(2, w / 14);
        c.beginPath(); c.moveTo(w * 0.5, h * 0.5); c.lineTo(w * 0.78, h * 0.26); c.stroke();
    }
    function register() {
        if (!window.Netplay || !Netplay.registerGame) return;
        Netplay.registerGame({
            id: 'lobz', name: 'lobz 98',
            start: (session, opts) => startOnline(session, opts || {}),
            startSolo: () => { mount(); showMenu(); },
            soloLabel: 'play with bots',
            paintAvatar
        });
    }
    register();

    // the test hook: what is going on, where things are, and a faster clock
    window.LOBZ_ENGINE = {
        register,
        state: () => (G ? {
            online: G.online, isHost: G.isHost, me: G.me, st: G.st, aim: Object.assign({}, G.aim), anim: !!G.anim, paused: G.paused,
            myTurn: myTurn(), sent: G.sent, remote: G.remote ? Object.assign({}, G.remote) : null,
            step: G.anim ? G.anim.step : -1, boomAt: G.anim && G.anim.booms.length ? G.anim.booms[0].t : -1, dialog: overEl && !overEl.hidden ? (overEl.querySelector('.lz-dlg-bar') || {}).textContent || '' : ''
        } : null),
        maskHash: () => (G && G.mask ? S.maskHash(G.mask) : 0),
        speed: x => { speed = max(0.25, +x || 1); },
        startLocal: o => startLocal(o),
        // page coordinates of a world point, for real clicks and drags
        toPage: (x, y) => { const r = cv.getBoundingClientRect(); return { x: r.left + x / W * r.width, y: r.top + y / H * r.height }; },
        unit: i => (G && G.st ? Object.assign({ i }, unitView(i)) : null),
        // the bot's answer for the unit whose turn it is (tests aim with it)
        plan: level => (G && G.st && !G.st.over ? S.botInput(JSON.parse(JSON.stringify(G.st)), G.mask, level || 'hard') : null),
        // draw the current match into any canvas (the join page preview)
        renderTo: (canvas) => {
            const keep = [cv, ctx, k, sky];
            cv = canvas; ctx = canvas.getContext('2d'); k = canvas.width / W; sky = null;
            try { draw(performance.now()); } finally { [cv, ctx, k, sky] = keep; }
        }
    };
})();

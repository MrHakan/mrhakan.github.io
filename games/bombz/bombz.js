// ===================================================================
// bombz 98 - the window, the keys and thumbs, the picture and the wire
//
// bombz-sim.js is the rules and the bots; this is what sits between them
// and a person. The rules step 30 times a second whatever the screen does,
// and the picture is drawn as often as the screen wants, every player
// carried on from its last step to now.
//
// Online is host authoritative, through games/netplay.js:
//
//   the host runs the rules, the bots and its own player, and sends
//   snapshots: 20 a second straight across, 6 over the relays
//   a guest runs no rules. Its own player walks on its own screen the
//   moment a key goes down (the same walking code as the host's) and says
//   where it got to; the host takes that if it could have walked there
//   (BZ_SIM.pose) and decides every blast. A bomb is sent as a count of
//   presses, so a lost message loses no bomb
//
// Empty seats get bots; a guest who leaves is replaced by one at once, and
// somebody joining with the code takes a bot's seat, the one they left if
// it was theirs. The host leaving ends the match: there is no host migration.
// ===================================================================
(function () {
    'use strict';

    const S = window.BZ_SIM;
    if (!S) { console.warn('[bombz] bombz-sim.js is missing'); return; }
    const { min, max, floor, round, abs, sin, PI } = Math;
    const DT = 1 / S.TICK, TS = 16, AW = S.W * TS, AH = S.H * TS, K = TS / S.U;
    const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s)) : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
    const STATS_KEY = 'mrhakan98-bombz-stats', PREFS_KEY = 'mrhakan98-bombz-prefs';
    const LEVELS = S.LEVELS;
    const COLORS = [
        { name: 'white', css: '#f4f4f4', dark: '#a8a8b8', light: '#ffffff' },
        { name: 'red', css: '#e02828', dark: '#8a1010', light: '#ff7a6a' },
        { name: 'blue', css: '#2c5ce8', dark: '#142c88', light: '#7aa4ff' },
        { name: 'green', css: '#28a838', dark: '#106018', light: '#7ae07a' }
    ];
    const ITEM_NAMES = { 1: 'one more bomb', 2: 'more fire', 3: 'faster boots', 4: 'the kick', 5: 'the remote' };

    const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    function prefs() {
        const p = readJson(PREFS_KEY) || {};
        return {
            bots: Number.isInteger(p.bots) && p.bots >= 1 && p.bots <= 3 ? p.bots : 3,
            level: LEVELS.concat('mixed').includes(p.level) ? p.level : 'normal',
            rounds: p.rounds === 5 ? 5 : 3
        };
    }
    function savePrefs(o) { writeJson(PREFS_KEY, Object.assign(prefs(), o)); }
    function loadStats() {
        const m = readJson(STATS_KEY);
        const o = m && typeof m === 'object' ? m : {};
        const n = v => (Number.isFinite(+v) && +v >= 0 ? +v : 0);
        return { matches: n(o.matches), wins: n(o.wins), rounds: n(o.rounds), roundWins: n(o.roundWins), online: n(o.online), onlineWins: n(o.onlineWins), bombs: n(o.bombs), kills: n(o.kills) };
    }
    function bumpStats(f) { const m = loadStats(); f(m); writeJson(STATS_KEY, m); }

    // ===============================================================
    // styles: they come with the game, not with the desktop
    // ===============================================================
    const CSS = `
.bz-body { padding: 0 !important; overflow: hidden; background: #c0c0c0; }
.bz-app { display: flex; flex-direction: column; font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; background: #c0c0c0; user-select: none; -webkit-user-select: none; outline: none; }
.bz-bar { display: flex; flex-wrap: wrap; gap: 3px; padding: 3px; }
.bz-chip { flex: 1 1 120px; min-width: 0; display: flex; align-items: center; gap: 4px; padding: 1px 4px; border: 1px solid; border-color: #808080 #fff #fff #808080; background: #c0c0c0; white-space: nowrap; overflow: hidden; }
.bz-chip.bz-out { color: #808080; }
.bz-chip.bz-me { background: #ffffe1; }
.bz-sw { width: 10px; height: 10px; flex: 0 0 auto; border: 1px solid #000; }
.bz-nm { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bz-nm em { font-style: normal; color: #606060; font-size: 10px; }
.bz-wins { flex: 0 0 auto; color: #000080; letter-spacing: -1px; }
.bz-pw { flex: 0 0 auto; color: #404040; font-size: 10px; }
.bz-field { position: relative; display: flex; justify-content: center; align-items: center; margin: 0 3px; padding: 2px; background: #000; border: 2px solid; border-color: #808080 #fff #fff #808080; overflow: hidden; touch-action: none; }
.bz-canvas { display: block; image-rendering: pixelated; image-rendering: crisp-edges; }
.bz-big { position: absolute; left: 0; right: 0; top: 38%; text-align: center; pointer-events: none; font: bold 34px "Courier New", monospace; color: #ffff60; text-shadow: 2px 2px 0 #000, -1px -1px 0 #000, 0 0 10px #ff6000; }
.bz-big small { display: block; font: bold 14px Tahoma, sans-serif; color: #fff; text-shadow: 1px 1px 0 #000; margin-top: 2px; }
.bz-big.bz-count { font-size: 64px; }
.bz-feed { position: absolute; left: 6px; bottom: 4px; pointer-events: none; display: flex; flex-direction: column-reverse; gap: 1px; color: #fff; font-size: 11px; text-shadow: 1px 1px 0 #000, -1px 0 0 #000; }
.bz-net { position: absolute; left: 50%; top: 12%; transform: translateX(-50%); padding: 6px 10px; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; }
.bz-status { display: flex; gap: 3px; padding: 3px; }
.bz-status > div { border: 1px solid; border-color: #808080 #fff #fff #808080; padding: 1px 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bz-msg { flex: 1 1 auto; min-width: 0; }
.bz-clock { flex: 0 0 auto; }
.bz-clock.bz-sd { color: #c00000; font-weight: bold; }
.bz-pad { display: none; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 10px 8px; touch-action: none; }
.bz-pad.on { display: flex; }
.bz-dpad { position: relative; width: 132px; height: 132px; flex: 0 0 auto; touch-action: none; }
.bz-dpad b { position: absolute; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; font-size: 18px; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; }
.bz-dpad b.on { border-color: #404040 #fff #fff #404040; background: #a8a8a8; }
.bz-dpad b[data-d="3"] { left: 44px; top: 0; } .bz-dpad b[data-d="1"] { left: 44px; top: 88px; }
.bz-dpad b[data-d="2"] { left: 0; top: 44px; } .bz-dpad b[data-d="0"] { left: 88px; top: 44px; }
.bz-dpad i { position: absolute; left: 44px; top: 44px; width: 44px; height: 44px; background: #b0b0b0; }
.bz-acts { display: flex; gap: 10px; align-items: center; }
.bz-fire { width: 84px; height: 84px; border-radius: 50%; font: bold 14px Tahoma, sans-serif; color: #fff; background: #c01818; border: 3px solid; border-color: #ff8080 #600000 #600000 #ff8080; touch-action: none; }
.bz-fire.on { border-color: #600000 #ff8080 #ff8080 #600000; background: #901010; }
.bz-det { width: 56px; height: 56px; border-radius: 50%; font: bold 11px Tahoma, sans-serif; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; touch-action: none; }
.bz-det[hidden] { display: none; }
.bz-over { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 8px; background: rgba(0, 0, 0, .25); }
.bz-over.on { display: flex; }
.bz-dlg { width: min(360px, 100%); max-height: 100%; overflow-y: auto; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: 1px 1px 0 #000; }
.bz-cap { padding: 2px 4px; color: #fff; font-weight: bold; background: linear-gradient(90deg, #000080, #1084d0); }
.bz-in { padding: 8px 10px; }
.bz-logo { font: bold 30px "Courier New", monospace; text-align: center; color: #e02828; text-shadow: 2px 2px 0 #000; letter-spacing: 2px; }
.bz-logo span { font-size: 15px; color: #000080; text-shadow: none; vertical-align: top; }
.bz-sub { margin: 4px 0 8px; line-height: 1.4; text-align: center; }
.bz-grp { margin: 0 0 8px; padding: 6px 8px; border: 1px solid; border-color: #808080 #fff #fff #808080; display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; }
.bz-grp label { display: flex; flex-direction: column; gap: 2px; }
.bz-grp select { min-height: 26px; font: 12px Tahoma, sans-serif; }
.bz-btns { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; margin: 6px 0; }
.bz-btn { min-height: 30px; min-width: 96px; padding: 3px 12px; font: 12px Tahoma, sans-serif; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; cursor: pointer; }
.bz-btn:active { border-color: #404040 #fff #fff #404040; }
.bz-btn:focus-visible { outline: 1px dotted #000; outline-offset: -5px; }
.bz-go { font-weight: bold; box-shadow: 0 0 0 1px #000; }
.bz-keys { color: #404040; line-height: 1.5; text-align: center; font-size: 11px; }
.bz-rec { margin-top: 6px; color: #000080; text-align: center; font-size: 11px; }
.bz-final { list-style: none; margin: 4px 0 8px; padding: 4px; background: #fff; border: 2px solid; border-color: #808080 #fff #fff #808080; }
.bz-final li { display: flex; gap: 6px; align-items: center; line-height: 20px; }
.bz-final li.me { font-weight: bold; }
.bz-final .n { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
    function ensureCss() {
        if (document.getElementById('bz-css')) return;
        const st = document.createElement('style');
        st.id = 'bz-css'; st.textContent = CSS;
        document.head.appendChild(st);
    }

    // ===============================================================
    // sound: synthesized, and quiet when the site is
    // ===============================================================
    let actx = null;
    const soundOn = () => (typeof soundEnabled === 'undefined' ? true : soundEnabled);
    function audio() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!actx) { try { actx = new AC(); } catch (e) { return null; } }
        if (actx.state === 'suspended') actx.resume().catch(() => { });
        return actx;
    }
    function tone(freq, dur, o) {
        if (!soundOn()) return;
        const ctx = audio();
        if (!ctx) return;
        o = o || {};
        try {
            const t0 = ctx.currentTime + (o.delay || 0);
            const osc = ctx.createOscillator(), g = ctx.createGain();
            osc.type = o.type || 'square';
            osc.frequency.setValueAtTime(max(1, freq), t0);
            if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(max(1, o.slideTo), t0 + dur);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(o.gain || 0.035, t0 + min(0.01, dur / 3));
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g); g.connect(ctx.destination);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    let boomAt = 0;
    function boomSound(loud) {
        if (!soundOn()) return;
        const now = performance.now();
        if (now - boomAt < 40) return;
        boomAt = now;
        const ctx = audio();
        if (!ctx) return;
        try {
            const t0 = ctx.currentTime, dur = 0.45;
            const n = floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
            for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) * (1 - i / n);
            const src = ctx.createBufferSource(); src.buffer = b;
            const f = ctx.createBiquadFilter(); f.type = 'lowpass';
            f.frequency.setValueAtTime(1800, t0); f.frequency.exponentialRampToValueAtTime(80, t0 + dur);
            const g = ctx.createGain(); g.gain.setValueAtTime(loud ? 0.16 : 0.07, t0);
            src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(t0);
        } catch (e) { }
    }
    const sfx = {
        place: () => tone(180, 0.06, { type: 'triangle', gain: 0.05 }),
        item: () => { tone(880, 0.07); tone(1320, 0.1, { delay: 0.07 }); },
        kick: () => tone(240, 0.05, { type: 'square', gain: 0.03, slideTo: 120 }),
        count: () => tone(440, 0.12),
        go: () => tone(660, 0.25, { slideTo: 990 }),
        drop: () => tone(90, 0.08, { type: 'sawtooth', gain: 0.02 }),
        hurry: () => { tone(988, 0.12); tone(988, 0.12, { delay: 0.18 }); tone(988, 0.2, { delay: 0.36 }); },
        win: () => { tone(660, 0.12); tone(880, 0.12, { delay: 0.12 }); tone(1320, 0.3, { delay: 0.24 }); },
        lose: () => tone(300, 0.45, { slideTo: 80, type: 'sawtooth', gain: 0.03 })
    };

    // ===============================================================
    // pixel art: every sprite drawn once, by hand, into a little canvas
    // ===============================================================
    const ART = {};
    function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    function tile(f) { const c = canvas(TS, TS), x = c.getContext('2d'); f(x); return c; }
    const px = (x, c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w || 1, h || 1); };
    function buildArt() {
        if (ART.floor) return;
        // the floor: the desktop's own teal, in tiles
        ART.floor = tile(x => {
            px(x, '#0f8a80', 0, 0, 16, 16);
            px(x, '#0c7a71', 0, 15, 16, 1); px(x, '#0c7a71', 15, 0, 1, 16);
            px(x, '#16968c', 0, 0, 15, 1); px(x, '#16968c', 0, 0, 1, 15);
            px(x, '#0c7a71', 4, 5, 1, 1); px(x, '#0c7a71', 11, 9, 1, 1); px(x, '#16968c', 8, 12, 1, 1);
        });
        // the shade a pillar or a crate throws on the floor below it
        ART.shade = tile(x => { x.fillStyle = 'rgba(0,40,40,.35)'; x.fillRect(0, 0, 16, 4); });
        // a pillar: a raised grey button, the oldest thing on the desktop
        ART.pillar = tile(x => {
            px(x, '#c0c0c0', 0, 0, 16, 16);
            px(x, '#ffffff', 0, 0, 15, 1); px(x, '#ffffff', 0, 0, 1, 15);
            px(x, '#dfdfdf', 1, 1, 13, 1); px(x, '#dfdfdf', 1, 1, 1, 13);
            px(x, '#808080', 1, 14, 14, 1); px(x, '#808080', 14, 1, 1, 14);
            px(x, '#000000', 0, 15, 16, 1); px(x, '#000000', 15, 0, 1, 16);
            px(x, '#a0a0a0', 5, 5, 6, 6); px(x, '#808080', 6, 10, 5, 1); px(x, '#808080', 10, 6, 1, 5); px(x, '#e8e8e8', 5, 5, 5, 1); px(x, '#e8e8e8', 5, 5, 1, 5);
        });
        // the border: the same, darker
        ART.wall = tile(x => {
            px(x, '#7c7c7c', 0, 0, 16, 16);
            px(x, '#a8a8a8', 0, 0, 15, 1); px(x, '#a8a8a8', 0, 0, 1, 15);
            px(x, '#404040', 0, 15, 16, 1); px(x, '#404040', 15, 0, 1, 16);
            px(x, '#6a6a6a', 3, 3, 1, 1); px(x, '#6a6a6a', 11, 4, 1, 1); px(x, '#6a6a6a', 6, 11, 1, 1);
        });
        // a crate: planks and a cross brace
        const crate = burn => tile(x => {
            const wood = burn ? '#d06018' : '#b87830', hi = burn ? '#ffb040' : '#e0a858', lo = burn ? '#702008' : '#6a3c10', mid = burn ? '#a04010' : '#9a6020';
            px(x, wood, 1, 1, 14, 14);
            px(x, hi, 1, 1, 14, 1); px(x, hi, 1, 1, 1, 14);
            px(x, lo, 1, 14, 14, 1); px(x, lo, 14, 1, 1, 14);
            px(x, mid, 2, 5, 12, 1); px(x, mid, 2, 10, 12, 1);
            for (let k = 0; k < 10; k++) { px(x, lo, 3 + k, 3 + k, 2, 1); }
            px(x, '#3a2008', 0, 0, 16, 1); px(x, '#3a2008', 0, 15, 16, 1); px(x, '#3a2008', 0, 0, 1, 16); px(x, '#3a2008', 15, 0, 1, 16);
            px(x, hi, 3, 3, 1, 1); px(x, hi, 12, 3, 1, 1); px(x, hi, 3, 12, 1, 1); px(x, hi, 12, 12, 1, 1);
        });
        ART.crate = crate(false); ART.burn = crate(true);
        // a block of sudden death: a dark bevelled slab with rivets
        ART.block = tile(x => {
            px(x, '#303848', 0, 0, 16, 16);
            px(x, '#5a6478', 0, 0, 15, 1); px(x, '#5a6478', 0, 0, 1, 15);
            px(x, '#101418', 0, 15, 16, 1); px(x, '#101418', 15, 0, 1, 16);
            [[3, 3], [12, 3], [3, 12], [12, 12]].forEach(([a, b]) => { px(x, '#8890a0', a, b, 1, 1); px(x, '#101418', a + 1, b + 1, 1, 1); });
            px(x, '#c0a000', 2, 7, 12, 2); px(x, '#303848', 4, 7, 2, 2); px(x, '#303848', 8, 7, 2, 2); px(x, '#303848', 12, 7, 1, 2);
        });
        // the power-ups: a little raised button each, with a picture on it
        const item = (bg, f) => tile(x => {
            px(x, bg, 2, 2, 12, 12);
            px(x, '#ffffff', 1, 1, 13, 1); px(x, '#ffffff', 1, 1, 1, 13);
            px(x, '#000000', 1, 14, 14, 1); px(x, '#000000', 14, 1, 1, 14);
            px(x, '#808080', 2, 13, 12, 1); px(x, '#808080', 13, 2, 1, 12);
            f(x);
        });
        ART.items = [null,
            item('#ffff80', x => { // a bomb
                px(x, '#000', 5, 6, 6, 6); px(x, '#000', 4, 7, 8, 4); px(x, '#000', 6, 5, 4, 8);
                px(x, '#808080', 6, 7, 2, 1); px(x, '#806030', 9, 4, 1, 2); px(x, '#ff4000', 10, 3, 1, 1);
            }),
            item('#ffff80', x => { // fire
                px(x, '#e02000', 6, 4, 4, 9); px(x, '#e02000', 5, 7, 6, 6); px(x, '#e02000', 8, 3, 1, 1);
                px(x, '#ffa000', 6, 8, 4, 5); px(x, '#ffff60', 7, 10, 2, 3);
            }),
            item('#ffff80', x => { // boots
                px(x, '#2050c0', 5, 4, 4, 6); px(x, '#2050c0', 5, 9, 7, 3); px(x, '#ffffff', 5, 12, 7, 1); px(x, '#80a0ff', 6, 5, 2, 1);
                px(x, '#808080', 2, 6, 2, 1); px(x, '#808080', 1, 9, 3, 1);
            }),
            item('#80ff80', x => { // the kick: a boot and a bomb
                px(x, '#804000', 3, 5, 3, 5); px(x, '#804000', 3, 9, 6, 3); px(x, '#000', 9, 6, 4, 4); px(x, '#000', 10, 5, 2, 6); px(x, '#000', 8, 7, 6, 2);
            }),
            item('#80ffff', x => { // the remote: a box with an aerial
                px(x, '#404040', 4, 7, 8, 6); px(x, '#c00000', 6, 9, 2, 2); px(x, '#00a000', 9, 9, 2, 2);
                px(x, '#000', 10, 3, 1, 4); px(x, '#ff0000', 10, 2, 1, 1);
            })
        ];
    }
    // a player: a helmet in their colour with the site's power button on it
    const SPR = {};
    function bomberSprite(ci, dir, step, dead) {
        const key = ci + ':' + dir + ':' + step + ':' + (dead ? 1 : 0);
        if (SPR[key]) return SPR[key];
        const col = COLORS[ci % 4];
        const c = canvas(16, 20), x = c.getContext('2d');
        const skin = '#ffd0a0', dark = '#000000';
        const body = col.css, sh = col.dark, hi = col.light;
        // feet
        const lf = step === 1 ? -1 : 0, rf = step === 2 ? -1 : 0;
        px(x, '#402010', 4, 17 + lf, 3, 2); px(x, '#402010', 9, 17 + rf, 3, 2);
        px(x, dark, 4, 19, 3, 1); px(x, dark, 9, 19, 3, 1);
        // body
        px(x, dark, 4, 11, 8, 7);
        px(x, body, 5, 11, 6, 6); px(x, sh, 5, 16, 6, 1); px(x, hi, 5, 11, 1, 4);
        px(x, '#202020', 5, 14, 6, 1);
        // hands
        const ha = step === 1 ? 1 : step === 2 ? -1 : 0;
        px(x, skin, 2, 12 + ha, 2, 2); px(x, skin, 12, 12 - ha, 2, 2);
        // head: the helmet
        px(x, dark, 2, 1, 12, 11); px(x, dark, 3, 0, 10, 1);
        px(x, body, 3, 1, 10, 10); px(x, hi, 4, 1, 6, 1); px(x, hi, 3, 2, 1, 5); px(x, sh, 3, 10, 10, 1); px(x, sh, 12, 3, 1, 7);
        if (dir === 3) {
            // from behind: the power button on the back of the helmet
            px(x, '#ffd000', 7, 3, 2, 1); px(x, '#ffd000', 6, 4, 1, 3); px(x, '#ffd000', 9, 4, 1, 3); px(x, '#ffd000', 7, 7, 2, 1); px(x, sh, 7, 4, 2, 1); px(x, '#ffd000', 7, 2, 2, 3);
        } else {
            // the visor
            const fx = dir === 0 ? 6 : dir === 2 ? 3 : 4;
            px(x, skin, fx, 4, 7, 5);
            px(x, '#000', fx, 4, 7, 1);
            if (dead) { px(x, '#000', fx + 1, 6, 1, 1); px(x, '#000', fx + 2, 5, 1, 1); px(x, '#000', fx + 2, 7, 1, 1); px(x, '#000', fx + 4, 5, 1, 1); px(x, '#000', fx + 4, 7, 1, 1); px(x, '#000', fx + 5, 6, 1, 1); }
            else if (dir === 1) { px(x, '#000', fx + 1, 5, 1, 2); px(x, '#000', fx + 5, 5, 1, 2); px(x, '#e08070', fx + 2, 8, 3, 1); }
            else if (dir === 0) { px(x, '#000', fx + 4, 5, 1, 2); px(x, '#000', fx + 6, 5, 1, 2); }
            else { px(x, '#000', fx, 5, 1, 2); px(x, '#000', fx + 2, 5, 1, 2); }
            // the knob on top
            px(x, '#ffd000', 7, 0, 2, 1);
        }
        SPR[key] = c;
        return c;
    }

    // ===============================================================
    // the window
    // ===============================================================
    let winRef = null, root = null, G = null, screen = 'menu', raf = 0, testClock = 1;
    let cv = null, cx = null, field = null, hudBig = null, hudFeed = null, overEl = null, barEl = null, msgEl = null, clockEl = null, netEl = null, padEl = null;
    const IS_TOUCH = () => { try { return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } };
    function ensureWindow() {
        ensureCss();
        buildArt();
        if (winRef && winRef.win && document.getElementById(winRef.win.id)) return winRef;
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : 1000;
        winRef = createAppWindow('bombz 98', { icon: 'power_settings_new', width: min(720, vw - 20) });
        winRef.body.classList.add('bz-body');
        if (document.documentElement.clientHeight < 700) winRef.win.style.top = '0px';
        else if (document.documentElement.clientHeight < 900) winRef.win.style.top = '20px';
        winRef.win._cleanup = () => {
            tearDown();
            stopLoop();
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('keyup', onKeyUp, true);
            window.removeEventListener('blur', releaseAll);
            window.removeEventListener('resize', onResize);
            cv = cx = field = hudBig = hudFeed = overEl = barEl = msgEl = clockEl = netEl = padEl = null;
            root = null; winRef = null;
        };
        root = winRef.body;
        root.innerHTML = `
            <div class="bz-app" id="bz-app">
                <div class="bz-bar" id="bz-bar"></div>
                <div class="bz-field" id="bz-field">
                    <canvas class="bz-canvas" id="bz-canvas" width="${AW}" height="${AH}" aria-label="the arena"></canvas>
                    <div class="bz-big" id="bz-big" aria-live="polite"></div>
                    <div class="bz-feed" id="bz-feed"></div>
                    <div class="bz-net" id="bz-net" hidden>lost the host bradar... waiting for them</div>
                    <div class="bz-over" id="bz-over"></div>
                </div>
                <div class="bz-status"><div class="bz-msg" id="bz-msg"></div><div class="bz-clock" id="bz-clock"></div></div>
                <div class="bz-pad" id="bz-pad">
                    <div class="bz-dpad" id="bz-dpad" aria-label="walk"><i></i><b data-d="3">&#9650;</b><b data-d="2">&#9664;</b><b data-d="0">&#9654;</b><b data-d="1">&#9660;</b></div>
                    <div class="bz-acts"><button class="bz-det" id="bz-det" hidden aria-label="set off">boom</button><button class="bz-fire" id="bz-fire" aria-label="drop a bomb">bomb</button></div>
                </div>
            </div>`;
        cv = root.querySelector('#bz-canvas');
        cx = cv.getContext('2d');
        field = root.querySelector('#bz-field');
        hudBig = root.querySelector('#bz-big');
        hudFeed = root.querySelector('#bz-feed');
        overEl = root.querySelector('#bz-over');
        barEl = root.querySelector('#bz-bar');
        msgEl = root.querySelector('#bz-msg');
        clockEl = root.querySelector('#bz-clock');
        netEl = root.querySelector('#bz-net');
        padEl = root.querySelector('#bz-pad');
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('keyup', onKeyUp, true);
        window.addEventListener('blur', releaseAll);
        window.addEventListener('resize', onResize);
        bindPad();
        startLoop();
        return winRef;
    }
    function onResize() { fitAt = 0; }
    function tearDown() {
        const g = G;
        if (g) {
            if (g.offs) g.offs.forEach(off => { try { off(); } catch (e) { } });
            if (g.session && !g.solo && g.session.alive) g.session.leave();
        }
        G = null;
    }
    function onTop() {
        if (!winRef || !winRef.win || winRef.win.style.display === 'none') return false;
        const z = +winRef.win.style.zIndex || 0;
        return ![...document.querySelectorAll('.app-window, .ie-window')].some(w => w !== winRef.win && w.style.display !== 'none' && (+w.style.zIndex || 0) > z);
    }

    // the arena as big as fits, in whole pixels when it can be
    let fitAt = 0;
    function fit(force) {
        if (!field || !root) return;
        const now = performance.now();
        if (!force && fitAt && now - fitAt < 250) return;
        fitAt = now;
        const vh = document.documentElement.clientHeight || window.innerHeight || 700;
        const fs = winRef && winRef.win.classList.contains('fs-active');
        const w = max(120, root.clientWidth - 14);
        const top = field.getBoundingClientRect().top;
        const below = (root.querySelector('.bz-status').offsetHeight || 22) + (padEl.classList.contains('on') ? padEl.offsetHeight || 150 : 0) + 16;
        const h = max(110, (fs ? root.getBoundingClientRect().bottom : vh) - max(0, top) - below);
        let k = min(w / AW, h / AH);
        if (k >= 2) k = floor(k * 2) / 2;
        k = max(0.5, k);
        const cw = round(AW * k) + 'px', ch = round(AH * k) + 'px';
        if (cv.style.width !== cw || cv.style.height !== ch) { cv.style.width = cw; cv.style.height = ch; }
    }

    // ===============================================================
    // a game: the rules, and what the screen keeps about them
    // ===============================================================
    function seatsFor(o) {
        // people first, then bots, up to four
        const out = (o.people || []).slice(0, 4).map(p => ({ id: p.id, name: p.name }));
        const total = max(out.length, min(4, o.total || out.length));
        const used = new Set(out.map(p => p.name));
        let b = 0;
        while (out.length < total) {
            const lv = o.level === 'mixed' ? LEVELS[(out.length + 1) % 3] : (LEVELS.includes(o.level) ? o.level : 'normal');
            let name = S.BOT_NAMES[(o.seed + b++) % S.BOT_NAMES.length];
            if (used.has(name)) name += b;
            used.add(name);
            out.push({ id: 'bot' + out.length, name, bot: lv });
        }
        return out;
    }
    function makeGame(o) {
        const s = S.newMatch({ seed: o.seed, seats: o.seats, rounds: o.rounds, puppet: !o.isHost && !!o.session });
        const g = {
            s, solo: !o.session, session: o.session || null, isHost: !o.session || !!o.isHost,
            me: o.me === undefined ? 0 : o.me, bots: [], acc: 0, last: performance.now(), t: 0,
            prev: s.players.map(p => ({ x: p.x, y: p.y })), view: s.players.map(p => ({ x: p.x, y: p.y })),
            feed: [], banner: null, over: false, recorded: false, shake: 0, fx: [],
            // input
            held: [], bombQ: 0, detQ: 0,
            // the wire
            sentAt: 0, seatsAt: 0, seatsDirty: true, lastSnap: 0, netDown: false, seen: [], queue: [], dq: [],
            pred: null, predPrev: null, bombN: 0, detN: 0, inputAt: 0, lastRj: -1,
            hudAt: 0, lastCount: -1, lastPhase: s.phase
        };
        if (g.isHost) s.seats.forEach((p, i) => { if (p.bot) g.bots[i] = S.newBot(p.bot, (o.seed * 13 + i * 7) >>> 0); });
        return g;
    }
    function botFor(g, i) {
        const p = g.s.seats[i];
        if (!p || !p.bot) { g.bots[i] = null; return null; }
        if (!g.bots[i] || g.bots[i].level !== p.bot) g.bots[i] = S.newBot(p.bot, (g.s.seed * 13 + i * 7) >>> 0);
        return g.bots[i];
    }

    // ---------------------------------------------------------------
    // the loop
    // ---------------------------------------------------------------
    function startLoop() { if (!raf) { const tick = () => { raf = requestAnimationFrame(tick); frame(); }; raf = requestAnimationFrame(tick); } }
    function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
    function frame() {
        if (!root || !document.getElementById('bz-app')) { stopLoop(); return; }
        fit();
        const now = performance.now();
        const g = G;
        if (!g) { if (attract) attractFrame(now); return; }
        const dt = min(0.1, (now - g.last) / 1000);
        g.last = now;
        g.t += dt;
        if (g.isHost) hostSteps(g, dt);
        else guestSteps(g, dt);
        readEvents(g);
        draw(g, dt);
        hudPaint(g, now);
        if (!g.solo) net(g, now);
    }
    function hostSteps(g, dt) {
        const s = g.s;
        if (s.phase === 'over') return;
        // with nobody but bots left standing, the round is run out at three times the speed
        g.ff = s.phase === 'play' && !S.humansLeft(s) ? 3 : 1;
        g.acc += dt * g.ff * testClock;
        let n = 0;
        const cap = 12 * testClock * g.ff;
        while (g.acc >= DT && n++ < cap) {
            g.acc -= DT;
            for (let i = 0; i < s.n; i++) { g.prev[i].x = s.players[i].x; g.prev[i].y = s.players[i].y; }
            applyLocal(g);
            for (let i = 0; i < s.n; i++) {
                const b = botFor(g, i) || (g.autopilot && g.autopilot[i]);
                if (b) S.think(s, i, b);
                else if (i !== g.me) {
                    // a guest's bombs, one a step, in the order they were pressed
                    const p = s.players[i];
                    if (g.queue[i] > 0) { p.want = 1; g.queue[i]--; }
                    if (g.dq[i] > 0) { p.det = 1; g.dq[i]--; }
                }
            }
            S.step(s);
            readEvents(g);
            if (s.phase === 'over') { g.acc = 0; break; }
        }
        if (g.acc > DT * 4) g.acc = DT * 4;
    }
    // whoever sits at this screen, on the host: straight into the rules
    function applyLocal(g) {
        const p = g.s.players[g.me];
        if (!p || (g.autopilot && g.autopilot[g.me])) return;
        p.held = heldDir(g);
        if (g.bombQ > 0) { p.want = 1; g.bombQ--; }
        if (g.detQ > 0) { p.det = 1; g.detQ--; }
    }
    const heldDir = g => (g.held.length ? g.held[g.held.length - 1] : -1);

    // ===============================================================
    // input
    // ===============================================================
    function hold(d, on) {
        const g = G;
        if (!g) return;
        const k = g.held.indexOf(d);
        if (k >= 0) g.held.splice(k, 1);
        if (on) g.held.push(d);
        if (!g.isHost) g.inputDirty = true;
    }
    function bomb() {
        const g = G;
        if (!g || screen !== 'play' || g.over) return;
        const p = g.s.players[g.me];
        if (!p || !p.alive || g.s.phase !== 'play') return;
        if (g.isHost) { g.bombQ = min(3, g.bombQ + 1); return; }
        g.bombN++;
        sendInput(g);
    }
    function detonate() {
        const g = G;
        if (!g || screen !== 'play' || g.over) return;
        const p = g.s.players[g.me];
        if (!p || !p.alive || !p.remote) return;
        if (g.isHost) { g.detQ = min(3, g.detQ + 1); return; }
        g.detN++;
        sendInput(g);
    }
    function releaseAll() { if (G) { G.held.length = 0; G.inputDirty = true; } }
    const KEYDIR = { ArrowRight: 0, d: 0, D: 0, ArrowDown: 1, s: 1, S: 1, ArrowLeft: 2, a: 2, A: 2, ArrowUp: 3, w: 3, W: 3 };
    function onKey(ev) {
        const tag = (ev.target && ev.target.tagName) || '';
        if (screen !== 'play' || !G || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' && ev.key === 'Enter' || !onTop()) return;
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = ev.key;
        const mine = () => { ev.preventDefault(); ev.stopPropagation(); };
        if (k in KEYDIR) { mine(); if (!ev.repeat) hold(KEYDIR[k], true); }
        else if (k === ' ' || k === 'Enter') { mine(); if (!ev.repeat) bomb(); }
        else if (k === 'x' || k === 'X' || k === 'Shift' || k === 'e' || k === 'E') { mine(); if (!ev.repeat) detonate(); }
    }
    function onKeyUp(ev) {
        if (!G) return;
        if (ev.key in KEYDIR) { hold(KEYDIR[ev.key], false); if (screen === 'play') ev.preventDefault(); }
    }
    // the thumbs: a d-pad you can slide a thumb round, a bomb button, and the remote's
    function bindPad() {
        const dp = root.querySelector('#bz-dpad');
        let pid = null, cur = -1;
        const set = d => {
            if (d === cur) return;
            if (cur >= 0) hold(cur, false);
            cur = d;
            if (d >= 0) hold(d, true);
            dp.querySelectorAll('b').forEach(b => b.classList.toggle('on', +b.dataset.d === d));
        };
        const at = ev => {
            const r = dp.getBoundingClientRect();
            const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
            if (abs(dx) < 8 && abs(dy) < 8) return cur;
            return abs(dx) > abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
        };
        dp.addEventListener('pointerdown', ev => { ev.preventDefault(); pid = ev.pointerId; try { dp.setPointerCapture(pid); } catch (e) { } set(at(ev)); }, { passive: false });
        dp.addEventListener('pointermove', ev => { if (ev.pointerId === pid) set(at(ev)); });
        const up = ev => { if (ev.pointerId === pid) { pid = null; set(-1); } };
        dp.addEventListener('pointerup', up); dp.addEventListener('pointercancel', up);
        const btn = (id, f) => {
            const b = root.querySelector(id);
            b.addEventListener('pointerdown', ev => { ev.preventDefault(); b.classList.add('on'); f(); }, { passive: false });
            const off = () => b.classList.remove('on');
            b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
        };
        btn('#bz-fire', bomb);
        btn('#bz-det', detonate);
        field.addEventListener('contextmenu', ev => { if (screen === 'play') ev.preventDefault(); });
    }
    function showPad(on) {
        if (!padEl) return;
        if (padEl.classList.contains('on') !== !!on) { padEl.classList.toggle('on', !!on); fitAt = 0; }
    }

    // ===============================================================
    // the guest's own player
    //
    // pred is where this screen has its own player: walked here, with the same
    // code the host walks with, through the arena the last snapshot gave. The
    // host's word wins when it disagrees by a lot, or turned a pose down.
    // ===============================================================
    function guestSteps(g, dt) {
        const s = g.s;
        if (g.netDown) return;
        const p = s.players[g.me];
        if (!p) return;
        if (!g.pred) g.pred = { x: p.x, y: p.y };
        g.acc += dt * testClock;
        let n = 0;
        while (g.acc >= DT && n++ < 8) {
            g.acc -= DT;
            g.predPrev = { x: g.pred.x, y: g.pred.y };
            if (!p.alive || s.phase !== 'play') continue;
            const hx = p.x, hy = p.y, hd = p.dir, hm = p.moving;
            p.x = g.pred.x; p.y = g.pred.y;
            const d = heldDir(g);
            if (d >= 0) S.movePlayer(s, g.me, d);
            g.pred.x = p.x; g.pred.y = p.y; g.pred.dir = d >= 0 ? d : (g.pred.dir === undefined ? hd : g.pred.dir); g.pred.moving = d >= 0;
            p.x = hx; p.y = hy; p.dir = hd; p.moving = hm;
            if (d >= 0) g.inputDirty = true;
        }
        if (g.acc > DT * 4) g.acc = DT * 4;
        // everybody else glides to where the last snapshot put them
        const k = min(1, dt * 16);
        for (const q of s.players) {
            if (q.i === g.me) continue;
            const v = g.view[q.i];
            if (abs(v.x - q.x) + abs(v.y - q.y) > S.U * 1.5) { v.x = q.x; v.y = q.y; }
            else { v.x += (q.x - v.x) * k; v.y += (q.y - v.y) * k; }
        }
    }
    function reconcile(g) {
        const s = g.s, p = s.players[g.me];
        if (!p) return;
        if (!g.pred || !p.alive || s.phase !== 'play') { g.pred = { x: p.x, y: p.y, dir: p.dir }; g.predPrev = null; g.lastRj = p.rj; return; }
        const turnedDown = g.lastRj >= 0 && p.rj !== g.lastRj;
        g.lastRj = p.rj;
        const far = abs(g.pred.x - p.x) + abs(g.pred.y - p.y);
        // the host is a trip behind: that much apart is fine, a cell and a half is not
        if (turnedDown || far > S.U * 1.5 + S.SPEED[p.speed] * S.TICK * latency(g)) { g.pred.x = p.x; g.pred.y = p.y; g.predPrev = null; }
    }
    function sendInput(g) {
        g.inputAt = performance.now();
        g.inputDirty = false;
        const p = g.pred || {};
        send(g, 'bz:i', { x: round(p.x || 0), y: round(p.y || 0), b: g.bombN, d: g.detN }, true);
    }
    function latency(g) {
        const s = g.session;
        if (!s) return 0;
        if (g.rtt) return min(0.45, g.rtt / 2000);
        const me = s.players && s.players.find(x => x.me);
        const host = s.players && s.players.find(x => x.host);
        const ping = (me && me.ping) || (host && host.ping) || (s.transport && s.transport.kind === 'bus' ? 300 : 60);
        return min(0.4, ping / 2000);
    }

    // ===============================================================
    // what happened: the rules' events, for the screen
    // ===============================================================
    function nameOf(g, i) { const p = g.s.seats[i]; return i === g.me ? 'you' : (p ? p.name : 'somebody'); }
    function say(g, text, t) { g.feed.unshift({ text, t: t || 4 }); g.feed.length = min(g.feed.length, 4); g.hudAt = 0; }
    function banner(g, text, sub, t) { g.banner = { text, sub: sub || '', t: t || 2.4 }; g.hudAt = 0; }
    function readEvents(g) {
        const s = g.s;
        if (!s.events.length) return;
        const evs = s.events.splice(0, s.events.length);
        for (const e of evs) {
            if (e.e === 'boom') {
                const near = g.s.players[g.me] && abs(S.cellX(e.c) - S.cellX(S.cellOf(g.s.players[g.me]))) + abs(S.cellY(e.c) - S.cellY(S.cellOf(g.s.players[g.me]))) < 5;
                boomSound(near);
                g.shake = max(g.shake, e.chain ? 0.25 : 0.15);
            } else if (e.e === 'place') {
                if (e.i === g.me) { sfx.place(); bumpStats(m => { m.bombs++; }); }
            } else if (e.e === 'kick') sfx.kick();
            else if (e.e === 'item') {
                if (e.i === g.me) { sfx.item(); say(g, ITEM_NAMES[e.k] || 'a power-up', 2.5); }
                g.fx.push({ c: e.c, t: 0, k: e.k });
            } else if (e.e === 'die') {
                const who = nameOf(g, e.i), by = e.by;
                let text;
                if (by === -2) text = who === 'you' ? 'the walls got you bradar' : who + ' got walled in';
                else if (by === e.i) text = who === 'you' ? 'you blew yourself up bradar' : who + ' blew themselves up';
                else if (by >= 0) text = (by === g.me ? 'you got ' : nameOf(g, by) + ' got ') + (who === 'you' ? 'you' : who);
                else text = who === 'you' ? 'you are out' : who + ' is out';
                say(g, text);
                if (by === g.me && e.i !== g.me) bumpStats(m => { m.kills++; });
                if (e.i === g.me) {
                    sfx.lose();
                    const left = s.players.filter(x => x.alive).length;
                    banner(g, 'out', left > 1 ? left + ' still standing' : '', 2);
                }
            } else if (e.e === 'sudden') { sfx.hurry(); banner(g, 'hurry up', 'the walls are closing in', 2.4); }
            else if (e.e === 'drop') { if (s.sd % 3 === 0) sfx.drop(); }
            else if (e.e === 'end') roundOver(g, e.w);
            else if (e.e === 'round') { g.feed.length = 0; g.fx.length = 0; g.held.length = 0; g.bombQ = 0; g.detQ = 0; g.pred = null; resetView(g); }
            else if (e.e === 'go') { sfx.go(); banner(g, 'go', '', 0.8); }
            else if (e.e === 'over') matchOver(g);
        }
    }
    function resetView(g) {
        g.s.players.forEach((p, i) => { g.prev[i] = { x: p.x, y: p.y }; g.view[i] = { x: p.x, y: p.y }; });
    }
    function roundOver(g, w) {
        const s = g.s;
        if (g.roundSaid === s.round) return;
        g.roundSaid = s.round;
        if (w === g.me) { sfx.win(); banner(g, 'you take round ' + s.round, 'bradar', 2.6); }
        else if (w >= 0) banner(g, nameOf(g, w) + ' takes round ' + s.round, '', 2.6);
        else banner(g, 'nobody takes round ' + s.round, 'that was a draw', 2.6);
        if (g.me >= 0) bumpStats(m => { m.rounds++; if (w === g.me) m.roundWins++; });
    }
    // a guest learns about rounds and the end from the snapshot, not from events
    function phaseChange(g, was) {
        const s = g.s;
        if (was === 'count' && s.phase === 'play') { sfx.go(); banner(g, 'go', '', 0.8); }
        if (was === 'play' && s.phase === 'end') roundOver(g, s.lastWinner);
        if (s.phase === 'play' && s.roundT >= s.sdAt && !g.sdSaid) { g.sdSaid = s.round; }
        if (s.phase === 'over' && was !== 'over') matchOver(g);
    }
    function standings(g) {
        const s = g.s;
        return s.seats.map((p, i) => ({ i, name: i === g.me ? (p.name || 'you') + ' (you)' : p.name, bot: p.bot, wins: s.wins[i] || 0, on: p.on }))
            .sort((a, b) => b.wins - a.wins || a.i - b.i);
    }
    function matchOver(g) {
        if (g.over) return;
        g.over = true;
        const s = g.s;
        const won = s.lastWinner === g.me && s.wins[g.me] >= s.target;
        // another human in the match: somebody on a seat that is not a bot and is not
        // me, now or when it started (a loser walking out does not take the win away)
        const company = g.company || s.seats.some((p, i) => i !== g.me && !p.bot);
        if (!g.recorded && g.me >= 0) {
            g.recorded = true;
            bumpStats(m => { m.matches++; if (won) m.wins++; if (!g.solo) { m.online++; if (won) m.onlineWins++; } });
        }
        if (won) sfx.win();
        if (won && typeof unlockAchievement === 'function') {
            try { unlockAchievement('bombz_win'); } catch (e) { }
            if (!g.solo && company) { try { unlockAchievement('bombz_online'); } catch (e) { } }
        }
        paintOver(g);
    }

    // ===============================================================
    // the picture
    // ===============================================================
    function draw(g, dt) {
        const s = g.s;
        // where each player is drawn: between its last two steps (host), or as predicted and glided (guest)
        const a = g.isHost ? min(1, g.acc / DT) : 1;
        const pos = s.players.map((p, i) => {
            if (g.isHost) return { x: g.prev[i].x + (p.x - g.prev[i].x) * a, y: g.prev[i].y + (p.y - g.prev[i].y) * a };
            if (i === g.me && g.pred) {
                const pa = min(1, g.acc / DT), pp = g.predPrev || g.pred;
                return { x: pp.x + (g.pred.x - pp.x) * pa, y: pp.y + (g.pred.y - pp.y) * pa };
            }
            return g.view[i];
        });
        paint(cx, s, pos, g, dt);
    }
    function paint(x, s, pos, g, dt) {
        x.imageSmoothingEnabled = false;
        x.save();
        if (g && g.shake > 0) {
            g.shake = max(0, g.shake - dt);
            const m = round(g.shake * 8);
            x.translate(round((Math.random() - 0.5) * m), round((Math.random() - 0.5) * m));
        }
        const t = (g ? g.t : 0) || performance.now() / 1000;
        // the arena
        for (let y = 0; y < S.H; y++) for (let c0 = 0; c0 < S.W; c0++) {
            const c = S.idx(c0, y), v = s.grid[c], X = c0 * TS, Y = y * TS;
            const edge = c0 === 0 || y === 0 || c0 === S.W - 1 || y === S.H - 1;
            if (v === S.PILLAR) x.drawImage(edge ? ART.wall : ART.pillar, X, Y);
            else if (v === S.BLOCK) x.drawImage(ART.block, X, Y);
            else {
                x.drawImage(ART.floor, X, Y);
                const up = s.grid[c - S.W];
                if (up === S.PILLAR || up === S.CRATE || up === S.BLOCK) x.drawImage(ART.shade, X, Y);
                if (v === S.CRATE) x.drawImage(ART.crate, X, Y);
                else if (v === S.BURNING) { x.drawImage(ART.burn, X, Y); x.globalAlpha = min(1, s.flames[c] / S.FLAME); x.fillStyle = (floor(t * 20) & 1) ? '#ffe060' : '#ff8000'; x.fillRect(X + 3, Y + 3, 10, 10); x.globalAlpha = 1; }
                else if (s.items[c]) {
                    const bob = (floor(t * 4) & 1) ? 0 : -1;
                    x.drawImage(ART.items[s.items[c]], X, Y + bob);
                }
            }
        }
        // the bombs: a black ball that swells as the fuse burns down
        for (const b of s.bombs) {
            let bx = S.cellX(b.c) * TS + 8, by = S.cellY(b.c) * TS + 8;
            if (b.slide >= 0 && b.pc !== b.c && g && g.isHost) { const f = 1 - min(1, (b.st + (g.acc / DT)) / S.SLIDE_T); bx -= S.DX[b.slide] * TS * f; by -= S.DY[b.slide] * TS * f; }
            const fast = b.fuse < 25 ? 18 : 8;
            const r = 5.5 + (sin(t * fast) > 0 ? 1 : 0);
            x.fillStyle = '#000';
            x.beginPath(); x.arc(round(bx), round(by + 1), r, 0, PI * 2); x.fill();
            x.fillStyle = b.remote ? '#c01818' : '#303040';
            x.beginPath(); x.arc(round(bx), round(by + 1), r - 1.5, 0, PI * 2); x.fill();
            x.fillStyle = '#fff'; x.fillRect(round(bx) - 3, round(by) - 2, 2, 2);
            x.fillStyle = '#a07030'; x.fillRect(round(bx) + 2, round(by) - r - 1, 1, 3);
            if (b.remote) { x.fillStyle = '#000'; x.fillRect(round(bx) - 1, round(by) - r - 3, 1, 4); x.fillStyle = (floor(t * 6) & 1) ? '#ff0000' : '#ffff00'; x.fillRect(round(bx) - 1, round(by) - r - 4, 1, 1); }
            else { x.fillStyle = (floor(t * 16) & 1) ? '#ffff60' : '#ff4000'; x.fillRect(round(bx) + 2, round(by) - r - 2, 2, 2); }
        }
        // the flames: a cross of fire, joined up cell to cell
        for (let c = 0; c < S.N; c++) {
            const left = s.flames[c];
            if (!left) continue;
            const sh = s.fshape[c], X = S.cellX(c) * TS, Y = S.cellY(c) * TS;
            const k = left / S.FLAME, w = k > 0.6 ? 6 : k > 0.3 ? 5 : 3;
            const sides = [];
            for (let d = 0; d < 4; d++) {
                const n = c + S.DX[d] + S.DY[d] * S.W;
                if ((sh & (1 << d)) || ((sh & 16) && s.flames[n] && (s.fshape[n] & (1 << ((d + 2) & 3))))) sides.push(d);
            }
            const band = (wd, col) => {
                x.fillStyle = col;
                const h = wd;
                x.fillRect(X + 8 - h, Y + 8 - h, h * 2, h * 2);
                for (const d of sides) {
                    if (d === 0) x.fillRect(X + 8, Y + 8 - h, 8, h * 2);
                    if (d === 2) x.fillRect(X, Y + 8 - h, 8, h * 2);
                    if (d === 1) x.fillRect(X + 8 - h, Y + 8, h * 2, 8);
                    if (d === 3) x.fillRect(X + 8 - h, Y, h * 2, 8);
                }
            };
            band(w + 1, '#e02000');
            band(w, '#ff9000');
            band(max(1, w - 2), (floor(t * 20 + c) & 1) ? '#ffff80' : '#ffffff');
        }
        // the players, top to bottom so the nearer one stands in front
        const order = s.players.map((p, i) => i).sort((a2, b2) => pos[a2].y - pos[b2].y);
        for (const i of order) {
            const p = s.players[i], v = pos[i];
            let alive = p.alive;
            if (g && !g.isHost && i === g.me && g.pred && p.alive) alive = true;
            const gone = !alive ? (s.tick - p.deadT) / S.TICK : 0;
            if (!alive && gone > 1.2) continue;
            const dir = g && !g.isHost && i === g.me && g.pred && g.pred.dir !== undefined ? g.pred.dir : p.dir;
            const moving = g && !g.isHost && i === g.me && g.pred ? g.pred.moving : p.moving;
            const step = moving && alive ? [0, 1, 0, 2][floor(t * 8) & 3] : 0;
            const spr = bomberSprite(i, dir, step, !alive);
            const X = round(v.x * K) - 8, Y = round(v.y * K) - 15;
            if (!alive) {
                x.globalAlpha = max(0, 1 - gone / 1.2);
                x.drawImage(spr, X, Y - round(gone * 8));
                x.globalAlpha = 1;
            } else {
                x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(X + 3, Y + 18, 10, 2);
                x.drawImage(spr, X, Y);
                if (g && i === g.me && (s.phase === 'count' || (s.phase === 'play' && s.roundT < 45))) {
                    // which one is me, for the first moment of a round
                    x.fillStyle = '#ffff00'; x.fillRect(X + 6, Y - 5, 4, 2); x.fillRect(X + 7, Y - 3, 2, 2);
                }
            }
        }
        // a power-up being picked up: a little sparkle
        if (g && g.fx.length) {
            g.fx = g.fx.filter(f => (f.t += dt) < 0.4);
            for (const f of g.fx) {
                const X = S.cellX(f.c) * TS + 8, Y = S.cellY(f.c) * TS + 8, r = round(f.t * 30);
                x.fillStyle = '#ffffff';
                x.fillRect(X - r, Y, 2, 1); x.fillRect(X + r, Y, 2, 1); x.fillRect(X, Y - r, 1, 2); x.fillRect(X, Y + r, 1, 2);
            }
        }
        x.restore();
    }

    // ===============================================================
    // the hud: the players across the top, a status line below
    // ===============================================================
    function hudPaint(g, now) {
        const s = g.s;
        const dt = g.hudLast ? (now - g.hudLast) / 1000 : 0;
        g.hudLast = now;
        g.feed.forEach(f => { f.t -= dt; });
        g.feed = g.feed.filter(f => f.t > 0);
        if (g.banner) { g.banner.t -= dt; if (g.banner.t <= 0) { g.banner = null; g.hudAt = 0; } }
        let count = -1;
        if (s.phase === 'count') count = 3 - floor(s.phaseT / S.TICK);
        if (count !== g.lastCount) { g.lastCount = count; if (count > 0) sfx.count(); g.hudAt = 0; }
        if (g.hudAt && now - g.hudAt < 150) return;
        g.hudAt = now;
        const big = g.over ? '' : count > 0 ? `<span class="bz-count-n">${count}</span>`
            : g.banner ? `${esc(g.banner.text)}${g.banner.sub ? `<small>${esc(g.banner.sub)}</small>` : ''}` : '';
        hudBig.className = 'bz-big' + (count > 0 && !g.over ? ' bz-count' : '');
        if (hudBig.innerHTML !== big) hudBig.innerHTML = big;
        hudFeed.innerHTML = g.feed.map(f => `<div style="opacity:${min(1, f.t).toFixed(2)}">${esc(f.text)}</div>`).join('');
        barEl.innerHTML = s.seats.map((p, i) => {
            const q = s.players[i];
            const stars = '&#9679;'.repeat(s.wins[i] || 0) + '&#9675;'.repeat(max(0, s.target - (s.wins[i] || 0)));
            const tag = p.bot ? (g.solo ? p.bot : 'bot') : '';
            const pw = q ? `b${q.bombs} f${q.fire} s${q.speed + 1}${q.kick ? ' k' : ''}${q.remote ? ' r' : ''}` : '';
            return `<div class="bz-chip${q && q.alive ? '' : ' bz-out'}${i === g.me ? ' bz-me' : ''}" title="${esc(p.name)}"><i class="bz-sw" style="background:${COLORS[i].css}"></i><span class="bz-nm">${esc(i === g.me ? p.name + ' (you)' : p.name)}${tag ? ` <em>${esc(tag)}</em>` : ''}</span><span class="bz-wins">${stars}</span><span class="bz-pw">${pw}</span></div>`;
        }).join('');
        const left = (s.sdAt - s.roundT) / S.TICK;
        const sd = s.phase === 'play' && left <= 0;
        clockEl.className = 'bz-clock' + (sd ? ' bz-sd' : '');
        clockEl.textContent = sd ? 'sudden death' : (floor(max(0, left) / 60) + ':' + String(floor(max(0, left) % 60)).padStart(2, '0'));
        const me = s.players[g.me];
        const tips = IS_TOUCH() ? 'd-pad to walk · bomb to drop one' : 'arrows or wasd walk · space or enter drops a bomb' + (me && me.remote ? ' · x sets off the remote' : '');
        msgEl.textContent = `round ${s.round} · first to ${s.target}${g.ff > 1 ? ' · fast forward' : ''}${g.solo ? '' : ' · ' + (onRelays(g) ? 'relays' : 'direct')} · ${tips}`;
        const det = root.querySelector('#bz-det');
        if (det) det.hidden = !(me && me.remote && me.alive);
        netEl.hidden = !g.netDown;
        if (g.verMismatch) { netEl.hidden = false; netEl.textContent = 'the host has another version of bombz: reload the page'; }
    }
    function paintOver(g) {
        if (!overEl) return;
        if (!g || !g.over) { overEl.innerHTML = ''; overEl.classList.remove('on'); return; }
        const st = standings(g);
        const w = g.s.lastWinner;
        overEl.classList.add('on');
        overEl.innerHTML = `<div class="bz-dlg" role="dialog" aria-label="match over"><div class="bz-cap">bombz 98</div><div class="bz-in">
            <div class="bz-sub"><b>${w === g.me ? 'you win the match bradar' : w >= 0 ? esc(g.s.seats[w].name) + ' wins the match' : 'the match is over'}</b></div>
            <ol class="bz-final">${st.map((p, k) => `<li class="${p.i === g.me ? 'me' : ''}"><span>${k + 1}.</span><i class="bz-sw" style="background:${COLORS[p.i].css}"></i><span class="n">${esc(p.name)}</span><b>${p.wins} won</b></li>`).join('')}</ol>
            <div class="bz-btns">
                ${g.solo || g.isHost ? '<button class="bz-btn bz-go" data-act="again">again</button>' : `<button class="bz-btn bz-go" data-act="again">${g.askedAgain ? 'asked the host' : 'ask for another'}</button>`}
                <button class="bz-btn" data-act="menu">menu</button>
            </div></div></div>`;
        overEl.querySelectorAll('[data-act]').forEach(b => { b.onclick = () => act(b.dataset.act); });
    }

    // ===============================================================
    // the wire
    // ===============================================================
    const onRelays = g => !!(g.session && g.session.transport && g.session.transport.kind === 'bus');
    function send(g, type, data, toHost, to) {
        if (!g.session || !g.session.alive) return;
        if (toHost) g.session.sendToHost(type, data); else g.session.send(type, data, to);
    }
    function net(g, now) {
        if (g.isHost) {
            const hz = onRelays(g) ? 6 : 20;
            if (now - g.sentAt >= 1000 / hz - 4) { g.sentAt = now; sendSnapshot(g); }
        } else {
            // where I am, as often as the host sends, and at once for a bomb
            const every = onRelays(g) ? 160 : 50;
            if ((g.inputDirty && now - g.inputAt >= every) || now - g.inputAt > 1000) sendInput(g);
            if (now - (g.pingAt || 0) > 2000) { g.pingAt = now; send(g, 'bz:p', { t: round(now) }, true); }
        }
    }
    function sendSnapshot(g, o) {
        const s = g.s;
        o = o || {};
        const d = S.snapshot(s, { full: !!o.full, keep: onRelays(g) ? 40 : 20 });
        d.v = S.REV;
        if (g.ff > 1) d.ff = g.ff;
        if (g.seatsDirty || performance.now() - g.seatsAt > 3000 || o.full) { d.P = S.seatList(s); g.seatsAt = performance.now(); g.seatsDirty = false; }
        send(g, 'bz:s', d, false, o.to);
    }
    function onSnapshot(g, d) {
        if (!d || typeof d !== 'object' || !Array.isArray(d.p) || typeof d.k !== 'number') return;
        if (d.v !== S.REV) { g.verMismatch = true; g.hudAt = 0; return; }
        if (g.tick0 !== undefined && d.k < g.tick0 && d.r === g.s.round) return;
        g.tick0 = d.k;
        g.lastSnap = performance.now();
        if (g.netDown) comeBack(g);
        const s = g.s;
        const was = s.phase;
        if (Array.isArray(d.P)) {
            S.applySeats(s, d.P);
            const mine = s.seats.findIndex(p => p.id === g.session.id);
            if (mine >= 0 && mine !== g.me) { g.me = mine; g.pred = null; }
        }
        const round0 = s.round;
        const hole = S.applySnapshot(s, d);
        if (s.round !== round0) { g.pred = null; resetView(g); }
        g.ff = d.ff || 1;
        if (hole && performance.now() - (g.fullAt || 0) > 800) { g.fullAt = performance.now(); send(g, 'bz:full', {}, true); }
        reconcile(g);
        phaseChange(g, was);
        readEvents(g);
    }
    function hostInput(g, d, from) {
        if (!d || !from) return;
        const s = g.s;
        const seat = s.seats.findIndex(p => p.id === from.id);
        if (seat < 0 || s.seats[seat].bot || seat === g.me) return;
        const p = s.players[seat];
        if (!p) return;
        p.remoteSeat = true;
        if (Number.isFinite(+d.x) && Number.isFinite(+d.y)) S.pose(s, seat, +d.x, +d.y);
        const seen = g.seen[seat] || (g.seen[seat] = { b: -1, d: -1 });
        // presses are counted, so a lost message loses nothing; the first message only sets the count
        if (Number.isInteger(d.b)) { if (seen.b >= 0 && d.b > seen.b) g.queue[seat] = min(3, (g.queue[seat] || 0) + d.b - seen.b); seen.b = d.b; }
        if (Number.isInteger(d.d)) { if (seen.d >= 0 && d.d > seen.d) g.dq[seat] = min(3, (g.dq[seat] || 0) + d.d - seen.d); seen.d = d.d; }
    }
    // somebody joining a match already going: a bot's seat, theirs if they had one
    function seatJoin(g, p) {
        const s = g.s;
        let i = s.seats.findIndex(x => x.id === p.id);
        if (i < 0) i = s.seats.findIndex(x => x.human && !x.on);
        if (i < 0) i = s.seats.findIndex(x => x.bot);
        if (i < 0) { say(g, (p.name || 'somebody') + ' is watching: every seat is taken'); return; }
        S.seatOn(s, i, true, p.id, p.name);
        g.bots[i] = null; g.seen[i] = null; g.queue[i] = 0; g.dq[i] = 0;
        g.seatsDirty = true;
        say(g, p.name + ' took seat ' + (i + 1));
        const d = Object.assign({}, g.start, { late: 1 });
        g.hi = g.hi || {};
        const hand = n => { if (G !== g || g.hi[p.id] || !g.session.player(p.id)) return; send(g, 'np:start', d, false, p.id); if (n) setTimeout(() => hand(n - 1), 2500); };
        setTimeout(() => hand(3), 60);
    }
    function seatLeft(g, p) {
        const s = g.s;
        const i = s.seats.findIndex(x => x.id === p.id);
        if (i < 0 || i === g.me) return;
        S.seatOn(s, i, false);
        if (s.players[i]) s.players[i].remoteSeat = false;
        g.seatsDirty = true;
        say(g, (p.name || 'somebody') + ' left. a bot plays for them, and the code gets the seat back', 4);
    }
    function goneQuiet(g) {
        if (g.over || g.isHost) return;
        g.netDown = true; g.hudAt = 0;
    }
    function comeBack(g) {
        if (!g.netDown) return;
        g.netDown = false; g.hudAt = 0;
        g.last = performance.now();
    }
    function bindNet(g) {
        const s = g.session, offs = [];
        if (g.isHost) {
            offs.push(s.on('bz:i', (d, from) => hostInput(g, d, from)));
            offs.push(s.on('bz:p', (d, from) => { if (from && d) send(g, 'bz:q', { t: d.t }, false, from.id); }));
            offs.push(s.on('bz:full', (d, from) => { if (from) sendSnapshot(g, { full: true, to: from.id }); }));
            offs.push(s.on('player-join', p => seatJoin(g, p)));
            offs.push(s.on('player-leave', p => seatLeft(g, p)));
            offs.push(s.on('bz:again', () => { if (g.over) say(g, 'somebody wants another go: press again'); }));
            offs.push(s.on('bz:hi', (d, from) => { if (from) { (g.hi = g.hi || {})[from.id] = true; g.seatsDirty = true; sendSnapshot(g, { full: true, to: from.id }); } }));
        } else {
            offs.push(s.on('bz:s', d => onSnapshot(g, d)));
            offs.push(s.on('bz:q', d => {
                const v = d && performance.now() - d.t;
                if (v > 0 && v < 5000) g.rtt = g.rtt ? g.rtt * 0.6 + v * 0.4 : v;
            }));
            offs.push(s.on('bz:new', d => { if (d && d.seed) startOnline(g.session, Object.assign({}, g.start, { seed: d.seed, slots: d.slots || g.start.slots })); }));
            offs.push(s.on('player-leave', p => { if (p.host) goneQuiet(g); }));
            offs.push(s.on('closed', () => goneQuiet(g)));
        }
        offs.push(s.on('net:down', () => goneQuiet(g)));
        offs.push(s.on('net:up', () => { comeBack(g); if (!g.isHost && s.alive) s.announceProfile(); }));
        g.offs = offs;
    }

    // ===============================================================
    // starting things
    // ===============================================================
    function startSolo(o) {
        ensureWindow();
        stopAttract();
        tearDown();
        const p = Object.assign(prefs(), o || {});
        savePrefs({ bots: p.bots, level: p.level, rounds: p.rounds });
        const seed = (o && o.seed) || ((Math.random() * 1e9) >>> 0);
        const name = (window.Netplay && Netplay.profile && Netplay.profile().name) || 'you';
        const seats = seatsFor({ people: [{ id: 'me', name }], total: 1 + p.bots, level: p.level, seed });
        G = makeGame({ seed, seats, rounds: p.rounds, me: 0 });
        if (Number.isFinite(o && o.sdAt)) G.s.sdAt = o.sdAt;
        screen = 'play';
        render();
    }
    function startOnline(session, opts) {
        if (G && G.session === session && G.start && G.start.seed === opts.seed && screen === 'play') return;
        ensureWindow();
        stopAttract();
        const old = G;
        if (old) {
            if (old.offs) old.offs.forEach(off => off());
            if (old.session && old.session !== session && !old.solo && old.session.alive) old.session.leave();
        }
        G = null;
        const o = opts.options || {};
        const rounds = +o.rounds === 5 ? 5 : 3;
        const level = LEVELS.includes(o.bots) ? o.bots : 'normal';
        const slots = (Array.isArray(opts.slots) ? opts.slots : [session.id]).slice(0, 4);
        const people = slots.map(id => { const p = session.player(id); return { id, name: p ? p.name : 'player' }; });
        // empty seats get bots, unless the lobby asked for none
        const total = o.bots === 'none' ? max(1, people.length) : 4;
        const seats = seatsFor({ people, total, level, seed: opts.seed });
        const isHost = !!session.isHost;
        const me = slots.indexOf(session.id);
        const g = makeGame({ seed: opts.seed, seats, rounds, session, isHost, me: me >= 0 ? me : 0 });
        g.start = { gameId: 'bombz', seed: opts.seed, slots, options: Object.assign({}, o, { rounds: String(rounds) }), at: opts.at };
        g.company = slots.length > 1;
        G = g;
        if (isHost) {
            // whoever was in the lobby and did not make it here has left: a bot plays for them
            g.s.seats.forEach((p, i) => { if (!p.bot && !session.player(p.id)) S.seatOn(g.s, i, false); else if (!p.bot && i !== g.me) g.s.players[i].remoteSeat = true; });
        } else {
            g.lastSnap = performance.now();
            if (me < 0) g.me = -1;
        }
        bindNet(g);
        screen = 'play';
        render();
        if (isHost) sendSnapshot(g, { full: true });
        else session.sendToHost('bz:hi', {});
    }
    function again(g) {
        if (g.solo) { startSolo({ bots: g.s.n - 1 }); return; }
        if (g.isHost) {
            const seed = (Math.random() * 1e9) >>> 0;
            const slots = g.s.seats.filter(p => p.on && !p.bot).map(p => p.id);
            send(g, 'bz:new', { seed, slots });
            startOnline(g.session, Object.assign({}, g.start, { seed, slots }));
        } else { g.askedAgain = true; send(g, 'bz:again', {}, true); paintOver(g); }
    }

    // ===============================================================
    // screens
    // ===============================================================
    function render() {
        if (!root) return;
        if (screen === 'menu') {
            showPad(false);
            overEl.classList.add('on');
            overEl.innerHTML = menuHtml();
            bindMenu(overEl);
            barEl.innerHTML = '';
            hudBig.innerHTML = ''; hudFeed.innerHTML = '';
            msgEl.textContent = 'bombz 98 · last one standing';
            clockEl.textContent = '';
            netEl.hidden = true;
            startAttract();
        } else {
            overEl.innerHTML = ''; overEl.classList.remove('on');
            showPad(IS_TOUCH() || (G && G.touch));
            if (G && G.over) paintOver(G);
        }
        fit(true);
    }
    function menuHtml() {
        const p = prefs(), m = loadStats();
        const sel = (k, vals, cur) => `<select data-k="${k}">${vals.map(v => `<option value="${esc(v[0])}" ${String(v[0]) === String(cur) ? 'selected' : ''}>${esc(v[1])}</option>`).join('')}</select>`;
        return `<div class="bz-dlg" role="dialog" aria-label="bombz 98"><div class="bz-cap">bombz 98</div><div class="bz-in">
            <div class="bz-logo">BOMBZ<span>98</span></div>
            <div class="bz-sub">a maze of crates and up to four people with bombs. blow the crates up for fire, bombs, boots, the kick and the remote, and blow everybody else up. the last one standing takes the round.</div>
            <div class="bz-grp">
                <label>bots ${sel('bots', [[1, '1 bot'], [2, '2 bots'], [3, '3 bots']], p.bots)}</label>
                <label>how good ${sel('level', [['easy', 'easy'], ['normal', 'normal'], ['hard', 'hard'], ['mixed', 'a mix']], p.level)}</label>
                <label>first to ${sel('rounds', [[3, '3 wins'], [5, '5 wins']], p.rounds)}</label>
            </div>
            <div class="bz-btns">
                <button class="bz-btn bz-go" data-act="solo">play with bots</button>
                <button class="bz-btn" data-act="online">online, 1 to 4</button>
            </div>
            <div class="bz-keys">${IS_TOUCH() ? 'the d-pad walks, the red button drops a bomb, boom sets off the remote.' : '<b>arrows</b> or <b>wasd</b> walk · <b>space</b> or <b>enter</b> drops a bomb · <b>x</b> sets off the remote'}</div>
            <div class="bz-rec">${m.matches ? `matches ${m.matches} · won ${m.wins} · rounds won ${m.roundWins} of ${m.rounds}` : 'no matches yet bradar'}</div>
        </div></div>`;
    }
    function bindMenu(o) {
        o.querySelectorAll('select[data-k]').forEach(sel => {
            sel.onchange = () => {
                const k = sel.dataset.k, v = sel.value;
                savePrefs({ [k]: k === 'bots' || k === 'rounds' ? +v : v });
            };
        });
        o.querySelectorAll('[data-act]').forEach(b => { b.onclick = () => act(b.dataset.act); });
    }
    function act(a) {
        const g = G;
        switch (a) {
            case 'solo': startSolo(); break;
            case 'online':
                if (typeof openNetplay === 'function') openNetplay({ gameId: 'bombz' });
                else if (window.Netplay) Netplay.openLobby({ gameId: 'bombz' });
                break;
            case 'again': if (g) again(g); break;
            case 'menu': tearDown(); screen = 'menu'; render(); break;
        }
    }

    // ---------------------------------------------------------------
    // behind the menu: four bots at it
    // ---------------------------------------------------------------
    let attract = null;
    function startAttract() {
        if (attract) return;
        const seed = (Math.random() * 1e9) >>> 0;
        const seats = seatsFor({ people: [], total: 4, level: 'hard', seed });
        attract = makeGame({ seed, seats, rounds: 9 });
        attract.s.quiet = true;
        attract.s.sdAt = 60 * S.TICK;
    }
    function stopAttract() { attract = null; }
    function attractFrame(now) {
        const g = attract;
        const dt = min(0.1, (now - g.last) / 1000);
        g.last = now; g.t += dt;
        g.acc += dt;
        while (g.acc >= DT) {
            g.acc -= DT;
            for (let i = 0; i < g.s.n; i++) { g.prev[i].x = g.s.players[i].x; g.prev[i].y = g.s.players[i].y; }
            for (let i = 0; i < g.s.n; i++) { const b = botFor(g, i); if (b) S.think(g.s, i, b); }
            S.step(g.s);
            if (g.s.phase === 'over') { attract = null; startAttract(); return; }
            if (g.s.phase === 'count' && g.s.phaseT === 1) resetView(g);
        }
        g.me = -1;
        const a = min(1, g.acc / DT);
        const pos = g.s.players.map((p, i) => ({ x: g.prev[i].x + (p.x - g.prev[i].x) * a, y: g.prev[i].y + (p.y - g.prev[i].y) * a }));
        paint(cx, g.s, pos, g, dt);
        cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(0, 0, AW, AH);
    }

    // ===============================================================
    // the way in
    // ===============================================================
    function openMenu() {
        ensureWindow();
        if (G && screen === 'play') return;
        tearDown();
        screen = 'menu';
        render();
    }
    window.startBombz = openMenu;
    // the lobby's picture of a player: their bomber, in their seat's colour
    function paintAvatar(cnv) {
        buildArt();
        const c = cnv.getContext('2d'), w = cnv.width, h = cnv.height;
        const s = window.Netplay && Netplay.current;
        const i = s ? max(0, s.players.findIndex(p => p.id === cnv.dataset.pid)) : 0;
        c.imageSmoothingEnabled = false;
        for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) c.drawImage(ART.floor, x, y);
        const k = max(1, floor(min(w / 16, h / 20) * 0.8));
        c.drawImage(bomberSprite(i % 4, 1, 0, false), floor((w - 16 * k) / 2), floor((h - 20 * k) / 2), 16 * k, 20 * k);
    }
    if (window.Netplay) {
        Netplay.registerGame({
            id: 'bombz',
            name: 'bombz 98',
            start: (session, opts) => {
                if (opts && opts.solo) { openMenu(); return; }
                startOnline(session, opts || {});
            },
            startSolo: () => startSolo(),
            soloLabel: 'play with bots',
            paintAvatar
        });
    }
    // for the browser test: the state, a clock it can turn up, and the keys
    window.BZ_ENGINE = {
        state: () => G, screen: () => screen, startSolo, act, bomb, detonate, hold,
        clock: n => { testClock = max(1, +n || 1); }, stats: () => loadStats(),
        // a bot playing a person's seat, on the host, so a test can leave a match running
        drive: (i, level) => { if (G && G.isHost) { G.autopilot = G.autopilot || []; G.autopilot[i] = level ? S.newBot(level, 77 + i) : null; } },
        fit: () => fit(true)
    };
})();

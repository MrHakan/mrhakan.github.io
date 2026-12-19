// ===================================================================
// hearts 98 — the table: the window, the cards, the clicks and keys, the
// bots' pace, the pass, and the wire
//
// hearts-sim.js is the rules; this is what sits between them and a person.
// The table is plain DOM (a card is a button), redrawn when the match
// changes and not on a clock, so it costs nothing while somebody thinks.
// Its styles live in this file and go into the page the first time it opens.
//
// Alone, the bots take the other three seats and this page runs the match.
// Online the host runs it: guests send what they want to do (`hearts:act`),
// the host checks it against the rules, and everybody gets back what their
// own seat may see (`hearts:state`). A guest who walks out becomes a bot, and
// gets the seat back if they come back.
// ===================================================================
(function () {
    'use strict';

    const S = window.HZ_SIM;
    if (!S) { console.warn('[hearts] the rules did not load'); return; }
    const { min, max, floor } = Math;
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const PREFS_KEY = 'mrhakan98-hearts-prefs', STATS_KEY = 'mrhakan98-hearts-stats', SAVE_KEY = 'mrhakan98-hearts-save';
    const BOT_FACES = ['src/emoj/heh.png', 'src/emoj/xdtroll.png', 'src/emoj/oleyy.png', 'src/emoj/pffft.png', 'src/emoj/thehehe.png', 'src/emoj/toplum.png'];
    const PACE = { bot: 650, trick: 1300, hand: 9000, lead: 400, pass: 500 };
    const LEVEL_BLURB = {
        easy: 'plays anything the rules allow. a warm-up.',
        normal: 'dumps its high cards, empties short suits and stays away from the queen.',
        hard: 'counts every card, sees a moon coming and stops it. sometimes shoots one itself.'
    };
    const RULES = [
        'four players, thirteen cards each. you want as few points as possible: every heart you take is 1, the queen of spades is 13.',
        'before each hand pass three cards: left, then right, then across, then a hand with no passing, and round again.',
        'whoever holds the two of clubs leads it. follow suit if you can; the highest card of the suit led takes the trick and leads the next.',
        'no hearts and no queen of spades on the first trick. hearts can not be led until somebody has thrown one, unless hearts are all you have.',
        'take all 26 points in one hand and you shoot the moon: you get 0 and everybody else gets 26.',
        'once somebody reaches the target (100, or 50) the game ends and the lowest score wins.'
    ];

    const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const dropKey = k => { try { localStorage.removeItem(k); } catch (e) { } };
    function prefs() {
        const p = readJson(PREFS_KEY) || {};
        return { level: S.LEVELS.includes(p.level) ? p.level : 'normal', to: p.to === 50 ? 50 : 100 };
    }
    const savePrefs = o => writeJson(PREFS_KEY, Object.assign(prefs(), o));
    function stats() {
        const o = readJson(STATS_KEY) || {};
        const n = v => (Number.isFinite(+v) && +v >= 0 ? floor(+v) : 0);
        return { played: n(o.played), won: n(o.won), hands: n(o.hands), moons: n(o.moons), online: n(o.online) };
    }
    function record(f) { const s = stats(); f(s); writeJson(STATS_KEY, s); }
    function loadSave() {
        const o = readJson(SAVE_KEY);
        const st = o && o.st;
        if (!st || st.v !== 1 || st.game !== 'hearts' || st.over || !Array.isArray(st.hands) || !Array.isArray(st.seats) || st.seats.length !== 4) return null;
        return o;
    }
    function unlock(id) { try { if (typeof unlockAchievement === 'function') unlockAchievement(id); } catch (e) { } }

    // ===============================================================
    // sound: little beeps, and none when the site is muted
    // ===============================================================
    let actx = null;
    function soundOn() {
        try { if (localStorage.getItem('sound-enabled') === 'false') return false; } catch (e) { }
        return typeof soundEnabled === 'undefined' ? true : !!soundEnabled;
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
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(o.gain || 0.03, t0 + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g); g.connect(actx.destination);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    const sfx = {
        card: () => tone(1800, 0.03, { type: 'triangle', gain: 0.02 }),
        trick: () => tone(520, 0.08, { type: 'triangle' }),
        turn: () => { tone(880, 0.07, { type: 'triangle' }); tone(1175, 0.09, { type: 'triangle', delay: 0.07 }); },
        queen: () => { tone(330, 0.12, { type: 'sawtooth', gain: 0.025 }); tone(247, 0.25, { type: 'sawtooth', gain: 0.025, delay: 0.12 }); },
        moon: () => { tone(523, 0.1); tone(659, 0.1, { delay: 0.1 }); tone(784, 0.1, { delay: 0.2 }); tone(1047, 0.3, { delay: 0.3 }); },
        win: () => { tone(660, 0.12); tone(880, 0.12, { delay: 0.12 }); tone(1320, 0.3, { delay: 0.24 }); },
        lose: () => tone(300, 0.4, { type: 'sawtooth', gain: 0.025 })
    };

    // ===============================================================
    // the styles: the felt, the cards (the white, red and black of the
    // solitaire deck, with its blue lattice back), the grey dialogs
    // ===============================================================
    const CSS = `
.hz-body { padding: 0 !important; overflow: hidden; background: #c0c0c0; }
.hz-stage { --cw: 66px; --ch: 92px; position: relative; overflow: hidden; height: 520px; font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; user-select: none; -webkit-user-select: none; touch-action: manipulation; }
.hz-stage.hz-narrow { --cw: 48px; --ch: 68px; }
.hz-bar { position: absolute; left: 0; right: 0; top: 0; height: 26px; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 4px; background: #c0c0c0; border-bottom: 1px solid #808080; white-space: nowrap; overflow: hidden; }
.hz-bar-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.hz-bar-btns { display: flex; gap: 2px; flex: 0 0 auto; }
.hz-tool { height: 20px; padding: 0 6px; font: 11px Tahoma, sans-serif; color: #000; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; cursor: pointer; }
.hz-tool:active { border-color: #404040 #fff #fff #404040; }
.hz-narrow .hz-tool { padding: 0 4px; }
.hz-table { position: absolute; left: 0; right: 0; top: 27px; bottom: 0; overflow: hidden; background: #008000 radial-gradient(ellipse at 50% 42%, #10a040 0%, #008000 60%, #006000 100%); box-shadow: inset 0 0 0 3px #004000; }
.hz-wait { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); padding: 8px 14px; background: #ffffe1; border: 1px solid #000; }
.hz-card { position: absolute; box-sizing: border-box; width: var(--cw); height: var(--ch); padding: 0; margin: 0; background: #fff; border: 1px solid #000; border-radius: 4px; box-shadow: 1px 1px 0 rgba(0, 0, 0, .4); font: bold calc(var(--cw) * .24) Tahoma, Arial, sans-serif; line-height: 1; color: #000; overflow: hidden; text-align: left; -webkit-tap-highlight-color: transparent; }
.hz-red { color: #d40000; }
.hz-ix { position: absolute; left: 3px; top: 3px; display: flex; flex-direction: column; align-items: center; letter-spacing: -1px; }
.hz-ix i { font-style: normal; font-size: calc(var(--cw) * .22); }
.hz-ix2 { left: auto; top: auto; right: 3px; bottom: 3px; transform: rotate(180deg); }
.hz-pip { position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%); font-size: calc(var(--cw) * .6); }
.hz-court { position: absolute; left: 22%; right: 22%; top: 20%; bottom: 20%; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1px solid currentColor; background: repeating-linear-gradient(45deg, #fff 0 3px, #fff4c8 3px 6px); font-size: calc(var(--cw) * .36); }
.hz-court i { font-style: normal; font-size: calc(var(--cw) * .28); }
.hz-queen .hz-court { background: repeating-linear-gradient(45deg, #fff 0 3px, #ffd8d8 3px 6px); }
.hz-back { background: #1b3a92 repeating-linear-gradient(45deg, #2a4fb8 0 5px, #1b3a92 5px 10px); border-color: #fff; box-shadow: inset 0 0 0 2px #fff, 1px 1px 0 rgba(0, 0, 0, .4); }
.hz-hand { position: absolute; left: 0; right: 0; bottom: 6px; height: calc(var(--ch) + 22px); }
.hz-hcard { bottom: 0; cursor: default; transition: transform .12s; }
.hz-hcard.hz-ok { cursor: pointer; transform: translateY(-10px); box-shadow: 0 0 0 2px #ffff60, 1px 1px 0 rgba(0, 0, 0, .35); }
.hz-hcard.hz-pickable { cursor: pointer; }
.hz-hcard.hz-ok:hover, .hz-hcard.hz-pickable:hover { transform: translateY(-16px); }
.hz-hcard.hz-sel, .hz-hcard.hz-sel:hover { transform: translateY(-22px); box-shadow: 0 0 0 3px #000080, 1px 1px 0 rgba(0, 0, 0, .35); }
.hz-hcard.hz-got::after { content: ''; position: absolute; right: 3px; top: 3px; width: 7px; height: 7px; background: #000080; border: 1px solid #fff; }
.hz-hcard.hz-no { filter: brightness(.72); }
.hz-hcard:focus-visible { outline: 2px dotted #000; outline-offset: -4px; }
.hz-cur { outline: 2px dotted #000 !important; outline-offset: -4px; }
.hz-hcard.hz-cur { transform: translateY(-16px); box-shadow: 0 0 0 3px #00ffff, 1px 1px 0 rgba(0, 0, 0, .35); }
.hz-hcard.hz-sel.hz-cur { transform: translateY(-22px); }
.hz-seat { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 2px; max-width: 46%; z-index: 2; }
.hz-p-top { left: 50%; top: 6px; transform: translateX(-50%); }
.hz-p-left { left: 6px; top: 30%; align-items: flex-start; }
.hz-p-right { right: 6px; top: 30%; align-items: flex-end; }
.hz-p-bottom { left: 6px; bottom: calc(var(--ch) + 66px); align-items: flex-start; }
.hz-plate { display: flex; align-items: center; gap: 4px; height: 22px; padding: 0 4px 0 2px; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; white-space: nowrap; max-width: 100%; }
.hz-face { width: 18px; height: 18px; object-fit: contain; flex: 0 0 auto; }
.hz-initial { display: inline-flex; align-items: center; justify-content: center; background: #000080; color: #fff; font-weight: bold; }
.hz-name { overflow: hidden; text-overflow: ellipsis; max-width: 120px; }
.hz-name em { color: #606060; font-style: normal; font-size: 10px; }
.hz-score { min-width: 18px; padding: 0 3px; text-align: center; background: #fff; border: 1px solid; border-color: #808080 #fff #fff #808080; }
.hz-turn .hz-plate { background: linear-gradient(90deg, #000080, #1084d0); color: #fff; border-color: #fff #000 #000 #fff; }
.hz-turn .hz-name em { color: #c0d8ff; }
.hz-turn .hz-score { color: #000; }
.hz-line { padding: 0 4px; color: #eaffea; font-size: 11px; text-shadow: 1px 1px 0 #030; white-space: nowrap; }
.hz-line b { color: #ffb0b0; }
.hz-backs { position: relative; display: flex; height: 26px; padding-right: 34px; }
.hz-backs i { display: block; width: 18px; height: 26px; margin-right: -12px; background: #1b3a92 repeating-linear-gradient(45deg, #2a4fb8 0 3px, #1b3a92 3px 6px); border: 1px solid #000; border-radius: 2px; box-shadow: inset 0 0 0 2px #fff; }
.hz-backs u { position: absolute; right: 0; top: 5px; text-decoration: none; color: #fff; font-weight: bold; text-shadow: 1px 1px 0 #000; }
.hz-narrow .hz-backs i { width: 12px; height: 18px; margin-right: -9px; }
.hz-narrow .hz-backs { height: 18px; padding-right: 30px; }
.hz-narrow .hz-p-left, .hz-narrow .hz-p-right { top: 64px; }
.hz-narrow .hz-p-top { top: 4px; }
.hz-narrow .hz-name { max-width: 64px; }
.hz-narrow .hz-p-bottom { bottom: calc(var(--ch) + 104px); }
.hz-narrow .hz-plate { height: 20px; }
.hz-center { position: absolute; left: 50%; top: 44%; width: calc(var(--cw) * 3.4); height: calc(var(--ch) * 2.3); transform: translate(-50%, -50%); }
.hz-narrow .hz-center { top: 46%; }
.hz-tc { transform: translate(-50%, -50%); }
.hz-t-bottom { left: 50%; top: 72%; }
.hz-t-top { left: 50%; top: 28%; }
.hz-t-left { left: 22%; top: 50%; }
.hz-t-right { left: 78%; top: 50%; }
.hz-best { box-shadow: 0 0 0 3px #ffff60, 1px 1px 0 rgba(0, 0, 0, .35); }
.hz-lastnote { position: absolute; left: -40px; right: -40px; top: 50%; transform: translateY(-50%); text-align: center; color: #c8f0c8; font-size: 11px; }
.hz-passnote { position: absolute; left: -60px; right: -60px; top: 50%; transform: translateY(-50%); text-align: center; color: #fff; font: bold 16px Tahoma, sans-serif; text-shadow: 1px 1px 0 #000; }
.hz-passnote small { display: block; font: 11px Tahoma, sans-serif; color: #c8f0c8; margin-top: 4px; }
@keyframes hz-from-bottom { from { transform: translate(-50%, 140%); opacity: .3; } }
@keyframes hz-from-top { from { transform: translate(-50%, -240%); opacity: .3; } }
@keyframes hz-from-left { from { transform: translate(-240%, -50%); opacity: .3; } }
@keyframes hz-from-right { from { transform: translate(140%, -50%); opacity: .3; } }
.hz-from-bottom { animation: hz-from-bottom .22s ease-out; }
.hz-from-top { animation: hz-from-top .22s ease-out; }
.hz-from-left { animation: hz-from-left .22s ease-out; }
.hz-from-right { animation: hz-from-right .22s ease-out; }
@keyframes hz-to-bottom { to { left: 50%; top: 160%; opacity: 0; } }
@keyframes hz-to-top { to { left: 50%; top: -80%; opacity: 0; } }
@keyframes hz-to-left { to { left: -60%; top: 50%; opacity: 0; } }
@keyframes hz-to-right { to { left: 160%; top: 50%; opacity: 0; } }
.hz-sweep { animation-fill-mode: forwards; animation-timing-function: ease-in; }
.hz-sweep.hz-to-bottom { animation-name: hz-to-bottom; }
.hz-sweep.hz-to-top { animation-name: hz-to-top; }
.hz-sweep.hz-to-left { animation-name: hz-to-left; }
.hz-sweep.hz-to-right { animation-name: hz-to-right; }
.hz-prompt { position: absolute; left: 50%; bottom: calc(var(--ch) + 32px); transform: translateX(-50%); width: max-content; max-width: 96%; display: flex; flex-direction: column; align-items: center; gap: 4px; z-index: 3; }
.hz-msg { padding: 2px 8px; background: rgba(0, 0, 0, .45); color: #fff; border-radius: 2px; text-align: center; }
.hz-msg small { opacity: .85; }
.hz-msg.hz-go { background: #000080; }
.hz-choices { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px; }
.hz-btn { min-height: 30px; min-width: 34px; padding: 2px 10px; cursor: pointer; font: 12px Tahoma, sans-serif; color: #000; background: #c0c0c0; border: 2px solid; border-color: #fff #000 #000 #fff; box-shadow: inset -1px -1px 0 #808080; }
.hz-btn:active { border-color: #000 #fff #fff #000; box-shadow: inset 1px 1px 0 #808080; }
.hz-btn[disabled] { color: #808080; text-shadow: 1px 1px 0 #fff; cursor: default; }
.hz-btn small { display: block; font-size: 10px; color: #404040; }
.hz-go { font-weight: bold; }
.hz-narrow .hz-btn { padding: 2px 6px; }
.hz-feed { position: absolute; right: 6px; top: 32px; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; pointer-events: none; z-index: 4; max-width: 60%; }
.hz-feed div { padding: 1px 6px; background: #ffffe1; border: 1px solid #000; font-size: 11px; }
.hz-narrow .hz-feed { top: auto; bottom: calc(var(--ch) + 96px); }
.hz-net, .hz-lost { position: absolute; left: 50%; top: 20%; transform: translateX(-50%); padding: 6px 10px; background: #ffffe1; border: 1px solid #000; z-index: 6; }
.hz-over { position: absolute; left: 0; right: 0; top: 27px; bottom: 0; display: none; align-items: center; justify-content: center; padding: 8px; background: rgba(0, 40, 0, .35); z-index: 5; }
.hz-over.on { display: flex; }
.hz-over.hz-soft { background: transparent; pointer-events: none; }
.hz-over.hz-soft .hz-panel { pointer-events: auto; }
.hz-panel { width: min(520px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box; background: #c0c0c0; border: 2px solid; border-color: #dfdfdf #000 #000 #dfdfdf; box-shadow: inset 1px 1px 0 #fff, inset -1px -1px 0 #808080, 3px 3px 0 rgba(0, 0, 0, .35); }
.hz-small-panel { width: min(400px, 100%); }
.hz-ptitle { padding: 3px 6px; color: #fff; font-weight: bold; background: linear-gradient(90deg, #000080, #1084d0); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hz-pbody { padding: 8px 10px; }
.hz-pbody p { margin: 4px 0; line-height: 1.4; }
.hz-small { font-size: 11px; color: #303030; }
.hz-big { font: bold 18px Tahoma, sans-serif; color: #000080; text-align: center; margin: 2px 0 6px; }
.hz-btns { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center; margin-top: 8px; }
.hz-btns .hz-btn { min-width: 96px; }
.hz-logo { font: italic 900 40px "Arial Black", Tahoma, sans-serif; color: #000080; text-align: center; text-shadow: 2px 2px 0 #fff, 4px 4px 0 #808080; }
.hz-logo span { font-size: 16px; color: #d40000; vertical-align: top; margin-left: 4px; text-shadow: 1px 1px 0 #fff; }
.hz-levels { display: grid; gap: 4px; margin: 6px 0; }
.hz-radio { display: grid; grid-template-columns: auto auto 1fr; align-items: center; gap: 6px; padding: 4px 6px; background: #fff; border: 2px solid; border-color: #808080 #fff #fff #808080; cursor: pointer; }
.hz-radio.on { background: #000080; color: #fff; }
.hz-radio.on small { color: #d8e4ff; }
.hz-radio small { font-size: 11px; color: #404040; }
.hz-opts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; }
.hz-opts label { display: flex; align-items: center; gap: 4px; }
.hz-select { min-height: 26px; font: 12px Tahoma, sans-serif; background: #fff; border: 2px solid; border-color: #808080 #fff #fff #808080; }
.hz-rec { margin-top: 6px; text-align: center; font-size: 11px; color: #000080; }
.hz-how ol { margin: 0; padding-left: 18px; }
.hz-how li { margin-bottom: 5px; line-height: 1.4; }
.hz-table-s { width: 100%; border-collapse: collapse; background: #fff; border: 2px solid; border-color: #808080 #fff #fff #808080; font-size: 12px; }
.hz-table-s th { background: #c0c0c0; font-weight: normal; text-align: left; padding: 2px 4px; border: 1px solid; border-color: #fff #808080 #808080 #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 70px; }
.hz-table-s td { padding: 2px 4px; border-bottom: 1px solid #e0e0e0; }
.hz-table-s em { color: #606060; font-style: normal; font-size: 10px; }
.hz-table-s tfoot td { border-top: 2px solid #808080; }
.hz-sheet-wrap { max-height: 46vh; overflow: auto; }
.hz-mine td { font-weight: bold; }
.hz-won td:first-child::before { content: '\\2605 '; color: #c08000; }
.hz-moonrow td { color: #000080; }
.hz-attract { position: absolute; left: 50%; bottom: 18px; width: 0; height: var(--ch); }
.hz-fan { left: calc(var(--i) * 26px - var(--cw) / 2); transform: rotate(calc(var(--i) * 9deg)); transform-origin: 50% 140%; }
@media (pointer: coarse) {
    .hz-btn { min-height: 38px; }
    .hz-tool { height: 24px; }
}
@media (prefers-reduced-motion: reduce) {
    .hz-stage * { animation: none !important; transition: none !important; }
}`;
    function ensureCss() {
        if (document.getElementById('hz-css')) return;
        const el = document.createElement('style');
        el.id = 'hz-css';
        el.textContent = CSS;
        document.head.appendChild(el);
    }

    // ===============================================================
    // the window
    // ===============================================================
    let winRef = null, root = null, stage = null, table = null, over = null, bar = null, feedEl = null;
    let screen = 'menu', G = null, ticker = 0, ff = 1, cursor = -1, sheetOn = false, howOn = false, sel = [], selFor = '';
    function ensureWindow() {
        ensureCss();
        if (winRef && winRef.win && document.getElementById(winRef.win.id)) return winRef;
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : 1000;
        winRef = createAppWindow('hearts 98', { icon: 'favorite', width: min(860, vw - 20) });
        winRef.win.classList.add('hz-window');
        winRef.body.classList.add('hz-body');
        if (document.documentElement.clientHeight < 760) winRef.win.style.top = '4px';
        root = winRef.body;
        root.innerHTML = `<div class="hz-stage" id="hz-stage">
            <div class="hz-bar" id="hz-bar"></div>
            <div class="hz-table" id="hz-table" aria-live="polite"></div>
            <div class="hz-feed" id="hz-feed" role="status"></div>
            <div class="hz-over" id="hz-over"></div>
        </div>`;
        stage = root.querySelector('#hz-stage');
        table = root.querySelector('#hz-table');
        over = root.querySelector('#hz-over');
        bar = root.querySelector('#hz-bar');
        feedEl = root.querySelector('#hz-feed');
        stage.addEventListener('click', onClick);
        stage.addEventListener('change', onChange);
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('resize', onResize);
        window.addEventListener('message', onMessage);
        document.addEventListener('visibilitychange', onVisibility);
        winRef.win._cleanup = () => {
            leave();
            clearInterval(ticker); ticker = 0;
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('message', onMessage);
            document.removeEventListener('visibilitychange', onVisibility);
            winRef = null; root = null; stage = null; table = null; over = null; bar = null; feedEl = null;
            screen = 'menu';
        };
        ticker = setInterval(tick, 50);
        return winRef;
    }
    function onTop() {
        if (!winRef || !winRef.win || winRef.win.style.display === 'none') return false;
        const z = +winRef.win.style.zIndex || 0;
        return ![...document.querySelectorAll('.app-window, .ie-window')].some(w => w !== winRef.win && w.style.display !== 'none' && (+w.style.zIndex || 0) > z);
    }
    let fitW = 0;
    function fit() {
        if (!stage || !root) return;
        const w = root.clientWidth || 360;
        const vh = document.documentElement.clientHeight || window.innerHeight || 700;
        // stop above the taskbar, not under it
        const tb = document.getElementById('taskbar');
        const floorY = tb && tb.getBoundingClientRect().top > vh / 2 ? tb.getBoundingClientRect().top : vh;
        const fs = winRef && winRef.win.classList.contains('fs-active');
        const top = max(0, root.getBoundingClientRect().top);
        const narrow = w < 560;
        let h = fs ? root.clientHeight : floorY - top - 8;
        h = max(narrow ? 470 : 440, min(h, narrow ? 720 : 620));
        stage.style.height = floor(h) + 'px';
        stage.classList.toggle('hz-narrow', narrow);
        fitW = w;
    }
    function onResize() { fit(); if (screen === 'play') render(); }

    // ===============================================================
    // a match on this screen
    // ===============================================================
    // host: the whole match. guest: what the host says this seat may see
    function makeG(o) {
        return {
            st: o.st || null, host: !!o.host, online: !!o.session, session: o.session || null, me: o.me || 0, mid: o.mid || '',
            waitUntil: 0, paused: false, lastEv: o.st ? o.st.evN : 0, drawnEv: o.st ? o.st.evN : 0, pending: false, pendingAt: 0,
            feed: [], offs: [], recorded: false, auto: false, hiAt: 0, netDown: false, prevTurn: -2, calling: {}
        };
    }
    function startSolo(o) {
        ensureWindow();
        leave();
        const p = Object.assign(prefs(), o || {});
        savePrefs({ level: p.level, to: p.to });
        const seed = (o && Number.isInteger(o.seed)) ? o.seed >>> 0 : (Math.random() * 4294967296) >>> 0;
        const name = (window.Netplay && Netplay.profile && Netplay.profile().name) || 'you';
        const st = S.newMatch({ seed, to: p.to, level: p.level, seats: [{ id: 'me', name }] });
        G = makeG({ st, host: true, me: 0 });
        screen = 'play';
        changed(true);
    }
    function resumeSolo() {
        const sv = loadSave();
        if (!sv) return;
        ensureWindow();
        leave();
        G = makeG({ st: sv.st, host: true, me: 0 });
        screen = 'play';
        say('picked up where you left off');
        changed(true);
    }
    const isBotSeat = (st, i) => !!(st.seats[i] && st.seats[i].bot) || (G && G.auto && i === G.me);
    // the host's clock: bots pass and play, tricks are swept, hands dealt
    function tick() {
        if (!root || !document.getElementById('hz-stage')) return;
        const g = G;
        if (!g || screen !== 'play' || !g.st) return;
        if (winRef && winRef.win.style.display === 'none' && !g.online && !g.paused) pause(true);
        if (feedEl && g.feed.length && performance.now() > g.feed[0].until) paintFeed();
        if (!g.host) { guestTick(g); return; }
        if (g.online) callBack(g);
        if (g.paused || g.st.over) return;
        const st = g.st;
        let n = 0, moved = false;
        const cap = ff > 1 ? 60 : 1;
        while (n++ < cap && !st.over && performance.now() >= g.waitUntil) {
            if (st.phase === 'trickEnd' || st.phase === 'handEnd') { S.advance(st); moved = true; }
            else if (st.phase === 'pass') {
                const s = [0, 1, 2, 3].find(i => !st.passes[i] && isBotSeat(st, i));
                if (s === undefined) break;
                if (!S.act(st, s, S.bot(st, s))) break;
                moved = true;
            } else if (st.turn >= 0 && isBotSeat(st, st.turn)) { if (!S.act(st, st.turn, S.bot(st, st.turn))) break; moved = true; }
            else break;
            setWait(g);
        }
        if (moved) changed();
    }
    function setWait(g) {
        const st = g.st, now = performance.now();
        let w = 0;
        if (st.phase === 'trickEnd') w = PACE.trick;
        else if (st.phase === 'handEnd') w = PACE.hand;
        else if (st.phase === 'pass') w = PACE.pass;
        else if (st.turn >= 0 && isBotSeat(st, st.turn)) {
            const last = st.log[st.log.length - 1];
            w = last && (last.e === 'trick' || last.e === 'swap' || last.e === 'deal') ? PACE.bot + PACE.lead : PACE.bot;
        }
        g.waitUntil = now + w / ff;
    }
    // somebody back in the lobby is dealt in again, every second and a half
    // until they answer from the table (a dozen tries, then they can rejoin)
    function callBack(g) {
        const now = performance.now();
        for (const id of Object.keys(g.calling)) {
            const c = g.calling[id];
            if (now - c.at < 1500) continue;
            if (c.n++ > 12 || !g.session.player(id)) { delete g.calling[id]; continue; }
            c.at = now;
            g.session.send('np:start', g.startD, id);
        }
    }
    function guestTick(g) {
        const now = performance.now();
        // no word from the host yet, or an action of ours with no answer: ask again
        if ((!g.st && now - g.hiAt > 1500) || (g.pending && now - g.pendingAt > 2500)) {
            g.hiAt = now; g.pendingAt = now;
            send(g, 'hearts:hi', { m: g.mid });
        }
        if (g.auto && g.st && !g.pending && !g.st.over && now >= g.waitUntil && S.legal(g.st, g.me).length) {
            const a = S.bot(g.st, g.me);
            if (a) doAct(a);
        }
    }
    // the match changed: draw it, tell the others, keep it
    function changed(fresh) {
        const g = G;
        if (!g) return;
        if (fresh) { setWait(g); cursor = -1; }
        readEvents(g);
        render();
        if (g.online && g.host) broadcast(g);
        if (!g.online && g.host && g.st) {
            if (g.st.over) dropKey(SAVE_KEY);
            else writeJson(SAVE_KEY, { st: g.st, at: Date.now() });
        }
    }
    // a person (this one) does something
    function doAct(a) {
        const g = G;
        if (!g || !g.st || g.paused || g.pending) return false;
        if (!S.isLegal(g.st, g.me, a)) return false;
        sel = [];
        if (g.host) {
            if (!S.act(g.st, g.me, a)) return false;
            setWait(g);
            cursor = -1;
            changed();
            return true;
        }
        g.pending = true; g.pendingAt = performance.now();
        send(g, 'hearts:act', { m: g.mid, a });
        cursor = -1;
        render();
        return true;
    }
    function next() {
        const g = G;
        if (!g || !g.host || !g.st || g.st.phase !== 'handEnd') return;
        S.advance(g.st);
        setWait(g);
        changed();
    }
    function pause(on) {
        const g = G;
        if (!g || g.online || !g.st || g.st.over) return;
        const v = on === undefined ? !g.paused : !!on;
        if (v === g.paused) return;
        g.paused = v;
        if (!v) g.waitUntil = max(g.waitUntil, performance.now() + 300);
        render();
    }
    function onVisibility() { if (document.hidden && G && !G.online) pause(true); }
    function onMessage(ev) {
        if (ev.origin !== location.origin) return;
        if (ev.data && ev.data.type === 'game-pause' && G && !G.online) pause(true);
    }

    // ===============================================================
    // what happened: sounds and the line of news on the felt
    // ===============================================================
    const nameOf = (st, i) => (G && i === G.me ? 'you' : (st.seats[i] ? st.seats[i].name : 'somebody'));
    const vb = (st, i, you, they) => nameOf(st, i) + ' ' + (G && i === G.me ? you : they);
    function say(text, t) {
        if (!G) return;
        G.feed.push({ text, until: performance.now() + (t || 3200) });
        if (G.feed.length > 3) G.feed.shift();
        paintFeed();
    }
    function paintFeed() {
        if (!feedEl || !G) return;
        const now = performance.now();
        G.feed = G.feed.filter(f => f.until > now);
        const html = G.feed.map(f => `<div>${esc(f.text)}</div>`).join('');
        if (feedEl._html !== html) { feedEl.innerHTML = html; feedEl._html = html; }
    }
    function readEvents(g) {
        const st = g.st;
        if (!st) return;
        const fresh = st.log.filter(e => e.n > g.lastEv);
        g.lastEv = st.evN;
        const quiet = fresh.length > 30;
        for (const e of quiet ? fresh.slice(-6) : fresh) {
            if (e.e === 'play') { sfx.card(); if (e.broke) say('hearts are broken', 2200); }
            else if (e.e === 'deal') { sel = []; if (!S.PASS[e.pass].by) say('no passing this hand', 2400); }
            else if (e.e === 'swap') {
                const got = st.got[g.me] || [];
                if (got.length) say('you got ' + got.map(S.label).join(' '), 4000);
            } else if (e.e === 'trick') {
                sfx.trick();
                if (e.q) { sfx.queen(); say(vb(st, e.w, 'take', 'takes') + ' the queen of spades', 3000); }
                else if (e.w === g.me && e.p) say('you take ' + e.p + (e.p === 1 ? ' point' : ' points'), 1800);
            } else if (e.e === 'moon') {
                sfx.moon();
                say(vb(st, e.s, 'shot', 'shot') + ' the moon! everybody else takes 26', 5000);
                if (e.s === g.me) { unlock('hearts_moon'); if (!g.recorded) record(s => { s.moons++; }); }
            } else if (e.e === 'left') say(st.seats[e.s].name + ' left. a bot plays on for them', 4000);
            else if (e.e === 'back') say(st.seats[e.s].name + ' is back in their seat', 3000);
            else if (e.e === 'hand') { if (!g.recorded) record(s => { s.hands++; }); }
            else if (e.e === 'over') matchOver(g);
        }
        if (st.over && !g.recorded) matchOver(g);
        const mine = S.legal(st, g.me).length > 0;
        if (mine && st.turn === g.me && g.prevTurn !== g.me) sfx.turn();
        g.prevTurn = st.turn;
    }
    // people at the table, counting anybody who walked out
    const humans = st => st.seats.filter(p => !p.bot || p.left).length;
    function matchOver(g) {
        if (g.recorded) return;
        g.recorded = true;
        const st = g.st, won = st.winners.includes(g.me);
        const together = g.online && humans(st) >= 2;
        record(s => { s.played++; if (won) s.won++; if (won && together) s.online++; });
        if (won) unlock('hearts_win');
        if (won && together) unlock('hearts_online');
        (won ? sfx.win : sfx.lose)();
        if (!g.online) dropKey(SAVE_KEY);
    }

    // ===============================================================
    // the picture
    // ===============================================================
    const RED = c => S.suitOf(c) === 1 || S.suitOf(c) === 2;
    const LONG = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king', 'ace'];
    const cardName = c => LONG[S.rankOf(c)] + ' of ' + S.SUIT_NAME[S.suitOf(c)];
    function face(c) {
        const r = S.rankOf(c), g = S.SUIT_GLYPH[S.suitOf(c)], l = S.RANK_LABEL(r);
        const mid = r >= 11 && r <= 13 ? `<span class="hz-court">${l}<i>${g}</i></span>` : `<span class="hz-pip">${g}</span>`;
        return `<b class="hz-ix">${l}<i>${g}</i></b>${mid}<b class="hz-ix hz-ix2">${l}<i>${g}</i></b>`;
    }
    const cardHtml = (c, cls, extra) => (c < 0
        ? `<div class="hz-card hz-back ${cls || ''}" ${extra || ''}></div>`
        : `<div class="hz-card ${RED(c) ? 'hz-red' : 'hz-black'}${c === S.QUEEN ? ' hz-queen' : ''} ${cls || ''}" data-c="${c}" title="${cardName(c)}" ${extra || ''}>${face(c)}</div>`);
    // where each seat sits on this screen: me at the bottom, play goes left
    function posOf(i) { return ['bottom', 'left', 'top', 'right'][(i - G.me + 4) % 4]; }
    function seatLine(st, i) {
        if (st.phase === 'pass') return st.passes[i] ? 'passed' : 'choosing...';
        const p = st.pts[i] || 0;
        return p ? `<b>${p} this hand</b>` : '';
    }
    function avatar(st, i) {
        const p = st.seats[i];
        if (p.bot && !p.left) return `<img class="hz-face" src="${BOT_FACES[i % BOT_FACES.length]}" alt="" onerror="this.remove()">`;
        return `<span class="hz-face hz-initial">${esc((p.name || '?').slice(0, 1).toUpperCase())}</span>`;
    }
    function plate(st, i) {
        const pos = posOf(i), p = st.seats[i];
        const cnt = st.hands[i] ? st.hands[i].length : 0;
        const backs = pos === 'bottom' || !cnt ? '' : `<div class="hz-backs" aria-label="${cnt} cards">${Array.from({ length: min(cnt, 13) }, () => '<i></i>').join('')}<u>${cnt}</u></div>`;
        const turn = st.turn === i && !st.over;
        return `<div class="hz-seat hz-p-${pos}${turn ? ' hz-turn' : ''}${i === G.me ? ' hz-me' : ''}" data-seat="${i}">
            <div class="hz-plate">${avatar(st, i)}<span class="hz-name">${esc(i === G.me ? (G.online ? p.name + ' (you)' : 'you') : p.name)}${p.bot ? ' <em>bot</em>' : ''}</span><b class="hz-score" title="total">${st.scores[i]}</b></div>
            <div class="hz-line">${seatLine(st, i)}</div>${backs}
        </div>`;
    }
    function centerHtml(st) {
        const fresh = freshEvent(st);
        const sweeping = st.phase === 'trickEnd';
        const winPos = sweeping ? posOf(st.trickWinner) : '';
        const cards = st.trick.map(t => {
            const pos = posOf(t.s);
            let cls = 'hz-tc hz-t-' + pos, extra = '';
            if (sweeping) { cls += ' hz-sweep hz-to-' + winPos + (t.s === st.trickWinner ? ' hz-best' : ''); extra = `style="animation-delay:${floor(PACE.trick * 0.6 / ff)}ms;animation-duration:${floor(PACE.trick * 0.35 / ff)}ms"`; }
            else if (fresh && fresh.s === t.s && fresh.c === t.c) cls += ' hz-from-' + pos;
            return cardHtml(t.c, cls, extra);
        }).join('');
        let note = '';
        if (st.phase === 'pass') {
            const d = S.PASS[st.pass];
            note = `<div class="hz-passnote">${esc(d.name)}<small>to ${esc(nameOf(st, S.passTarget(st, G.me)))}</small></div>`;
        } else if (!st.trick.length && st.lastTrick && st.phase === 'play') note = `<div class="hz-lastnote">last trick: ${esc(nameOf(st, st.lastTrick.w))}${st.lastTrick.p ? ', ' + st.lastTrick.p + (st.lastTrick.p === 1 ? ' point' : ' points') : ''}</div>`;
        return `<div class="hz-center">${cards}${note}</div>`;
    }
    // the newest card played, if it has not been drawn yet
    function freshEvent(st) {
        const e = st.log[st.log.length - 1];
        return e && e.n > G.drawnEv && e.e === 'play' ? e : null;
    }
    function barText(st) {
        const parts = ['hand ' + (st.handNo + 1), esc(S.PASS[st.pass].name), 'to ' + st.to];
        if (st.broken) parts.push('hearts broken');
        if (G.online) parts.push(G.host ? 'hosting' : 'online');
        else parts.push(st.level + ' bots');
        return parts.join(' · ');
    }
    function passing(st) { return st.phase === 'pass' && !st.passes[G.me] && !G.pending; }
    function promptHtml(st) {
        const g = G;
        if (st.over) return '';
        if (st.phase === 'trickEnd') return `<div class="hz-msg">${esc(vb(st, st.trickWinner, 'take', 'takes'))} the trick</div>`;
        if (st.phase === 'handEnd') return '';
        if (g.pending) return '<div class="hz-msg">sending...</div>';
        if (st.phase === 'pass') {
            if (!passing(st)) return `<div class="hz-msg">${g.paused ? 'paused' : 'waiting for the others to pass...'}</div>`;
            const d = S.PASS[st.pass];
            return `<div class="hz-msg hz-go">pick three cards to ${esc(d.name)} <small>(${sel.length} of 3)</small></div>
                <div class="hz-choices"><button class="hz-btn hz-go hz-choice" data-act="pass" ${sel.length === 3 ? '' : 'disabled'}>${esc(d.name)}</button></div>`;
        }
        if (st.turn !== g.me) return `<div class="hz-msg">${g.paused ? 'paused' : 'waiting for ' + esc(nameOf(st, st.turn)) + '...'}</div>`;
        const opts = S.legal(st, g.me);
        const all = st.hands[g.me].length;
        let why = 'play a card';
        if (st.trickNo === 0 && !st.trick.length) why = 'lead the two of clubs';
        else if (opts.length < all) why = 'the raised cards are the ones you may play';
        return `<div class="hz-msg hz-go">your turn: ${why}</div>`;
    }
    function handHtml(st) {
        const g = G;
        let hand = st.hands[g.me] || [];
        const mine = st.passes[g.me];
        if (st.phase === 'pass' && mine) hand = hand.filter(c => !mine.includes(c));
        const w = fitW || 600;
        const cw = stage.classList.contains('hz-narrow') ? 48 : 66;
        const room = w - 16;
        const k = hand.length;
        const step = k > 1 ? min(cw * 0.8, (room - cw) / (k - 1)) : 0;
        const x0 = (w - (cw + step * (k - 1))) / 2;
        const picking = passing(st) && !g.paused;
        const playing = st.turn === g.me && st.phase === 'play' && !g.pending && !g.paused;
        const ok = new Set(playing ? S.legal(st, g.me).map(o => o.c) : []);
        const got = st.trickNo === 0 && st.phase === 'play' ? new Set(st.got[g.me] || []) : new Set();
        return hand.map((c, i) => {
            const can = ok.has(c);
            let cls = '', act = '';
            if (picking) { cls = ' hz-pickable hz-choice' + (sel.includes(c) ? ' hz-sel' : ''); act = 'pick'; }
            else if (playing) { cls = can ? ' hz-ok hz-choice' : ' hz-no'; act = can ? 'play' : ''; }
            if (got.has(c)) cls += ' hz-got';
            const label = cardName(c) + (picking && sel.includes(c) ? ', picked to pass' : '') + (playing && !can ? ', not playable' : '') + (got.has(c) ? ', passed to you' : '');
            return `<button class="hz-card hz-hcard ${RED(c) ? 'hz-red' : 'hz-black'}${c === S.QUEEN ? ' hz-queen' : ''}${cls}" data-act="${act}" data-c="${c}" style="left:${floor(x0 + i * step)}px;z-index:${i + 1}" aria-label="${label}" ${playing && !can ? 'aria-disabled="true"' : ''}>${face(c)}</button>`;
        }).join('');
    }
    function render() {
        if (!root || !stage) return;
        fit();
        const g = G;
        if (screen === 'menu' || !g) { renderMenu(); return; }
        const st = g.st;
        if (!st) {
            bar.innerHTML = '<span>hearts 98 · online</span>';
            table.innerHTML = `<div class="hz-wait">${g.netDown ? 'lost the host... waiting for them' : 'waiting for the host to deal...'}</div>`;
            paintOverlay();
            return;
        }
        // a new deal forgets the cards picked for the last one
        const key = g.mid + ':' + st.handNo;
        if (selFor !== key) { sel = []; selFor = key; }
        sel = sel.filter(c => (st.hands[g.me] || []).includes(c));
        bar.innerHTML = `<span class="hz-bar-text">${barText(st)}</span>
            <span class="hz-bar-btns">
                <button class="hz-tool" data-act="sheet" title="score sheet (s)">score</button>
                <button class="hz-tool" data-act="how" title="how to play (h)">?</button>
                ${g.online ? '' : `<button class="hz-tool" data-act="pause" title="pause (p)">${g.paused ? 'go on' : 'pause'}</button>`}
                <button class="hz-tool" data-act="${g.online ? 'leave' : 'menu'}">${g.online ? 'leave' : 'menu'}</button>
            </span>`;
        let seats = '';
        for (let i = 0; i < 4; i++) seats += plate(st, i);
        table.innerHTML = `${seats}${centerHtml(st)}
            <div class="hz-prompt">${promptHtml(st)}</div>
            <div class="hz-hand${st.turn === g.me && st.phase === 'play' ? ' hz-myturn' : ''}" aria-label="your hand">${handHtml(st)}</div>
            ${g.netDown ? '<div class="hz-net">lost the host... waiting for them</div>' : ''}`;
        G.drawnEv = st.evN;
        paintOverlay();
        paintCursor();
    }
    function paintOverlay() {
        const g = G, st = g && g.st;
        let html = '';
        if (howOn) html = howHtml();
        else if (g && g.paused) html = `<div class="hz-panel hz-small-panel" role="dialog" aria-label="paused"><div class="hz-ptitle">paused</div><div class="hz-pbody"><p>the bots are waiting. p or esc to go on.</p><div class="hz-btns"><button class="hz-btn hz-go hz-choice" data-act="pause">go on</button></div></div></div>`;
        else if (sheetOn && st) html = sheetHtml(st);
        else if (st && st.over) html = overHtml(st);
        else if (st && st.phase === 'handEnd') html = handEndHtml(st);
        over.innerHTML = html;
        over.classList.toggle('on', !!html);
        over.classList.toggle('hz-soft', !!html && !!st && st.phase === 'handEnd' && !st.over && !howOn && !sheetOn && !g.paused);
    }
    function scoreRows(st, pts) {
        return st.seats.map((p, i) => `<tr class="${i === G.me ? 'hz-mine' : ''}${st.over && st.winners.includes(i) ? ' hz-won' : ''}"><td>${esc(i === G.me ? p.name + ' (you)' : p.name)}${p.bot ? ' <em>bot</em>' : ''}</td>${pts ? `<td>${pts[i] ? '+' + pts[i] : '0'}</td>` : ''}<td><b>${st.scores[i]}</b></td></tr>`).join('');
    }
    function handText(st, s) {
        if (s.moon >= 0) return vb(st, s.moon, 'shot', 'shot') + ' the moon';
        if (s.queen >= 0) return vb(st, s.queen, 'got', 'got') + ' the queen';
        return 'hand ' + s.h;
    }
    function handEndHtml(st) {
        const s = st.summary || st.history[st.history.length - 1];
        if (!s) return '';
        const detail = s.moon >= 0
            ? `<p class="hz-small">${esc(nameOf(st, s.moon))} took all 26 points, so everybody else gets them.</p>`
            : `<p class="hz-small">points taken: ${s.raw.map((v, i) => esc(nameOf(st, i)) + ' ' + v).join(', ')}</p>`;
        return `<div class="hz-panel hz-small-panel" role="dialog" aria-label="hand ${s.h} is over">
            <div class="hz-ptitle">hand ${s.h} · ${esc(handText(st, s))}</div>
            <div class="hz-pbody">${detail}
                <table class="hz-table-s"><thead><tr><th></th><th>this hand</th><th>total</th></tr></thead><tbody>${scoreRows(st, s.pts)}</tbody></table>
                <div class="hz-btns">${G.host ? '<button class="hz-btn hz-go hz-choice" data-act="next">next hand</button>' : '<span class="hz-small">the host deals the next hand in a moment</span>'}<button class="hz-btn hz-choice" data-act="sheet">score sheet</button></div>
            </div></div>`;
    }
    function overHtml(st) {
        const won = st.winners.includes(G.me);
        const names = st.winners.map(i => nameOf(st, i));
        const title = won ? (st.winners.length > 1 ? 'you share the win. fewest points' : 'you win with the fewest points') : (names.join(' & ') + ' ' + (names.length > 1 ? 'win' : 'wins') + '. fewest points');
        const btns = !G.online ? '<button class="hz-btn hz-go hz-choice" data-act="again">deal again</button><button class="hz-btn hz-choice" data-act="menu">menu</button>'
            : G.host ? '<button class="hz-btn hz-go hz-choice" data-act="rematch">deal again</button><button class="hz-btn hz-choice" data-act="leave">leave</button>'
                : '<button class="hz-btn hz-choice" data-act="leave">leave</button><span class="hz-small">the host can deal again</span>';
        return `<div class="hz-panel" role="dialog" aria-label="the game is over">
            <div class="hz-ptitle">game over</div>
            <div class="hz-pbody">
                <div class="hz-big">${esc(title)}</div>
                <p class="hz-small">${st.history.length} hands played, to ${st.to}. lowest score wins.</p>
                <table class="hz-table-s"><thead><tr><th></th><th>points</th></tr></thead><tbody>${scoreRows(st)}</tbody></table>
                <div class="hz-btns">${btns}<button class="hz-btn hz-choice" data-act="sheet">score sheet</button></div>
            </div></div>`;
    }
    function sheetHtml(st) {
        const head = st.seats.map((p, i) => `<th title="${esc(p.name)}">${esc(i === G.me ? 'you' : p.name)}</th>`).join('');
        const rows = st.history.map(r => `<tr class="${r.moon >= 0 ? 'hz-moonrow' : ''}"><td>${r.h}</td><td>${esc(S.PASS[r.pass].id)}${r.moon >= 0 ? ' · moon' : ''}</td>${r.pts.map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
        return `<div class="hz-panel" role="dialog" aria-label="score sheet">
            <div class="hz-ptitle">score sheet · to ${st.to}</div>
            <div class="hz-pbody"><div class="hz-sheet-wrap"><table class="hz-table-s hz-sheet"><thead><tr><th>#</th><th>pass</th>${head}</tr></thead>
                <tbody>${rows || '<tr><td colspan="6">no hands finished yet</td></tr>'}</tbody>
                <tfoot><tr><td></td><td>total</td>${st.scores.map(v => `<td><b>${v}</b></td>`).join('')}</tr></tfoot></table></div>
                <div class="hz-btns"><button class="hz-btn hz-go hz-choice" data-act="sheet">close</button></div>
            </div></div>`;
    }
    function howHtml() {
        const touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
        return `<div class="hz-panel" role="dialog" aria-label="how to play hearts">
            <div class="hz-ptitle">how to play hearts</div>
            <div class="hz-pbody hz-how">
                <ol>${RULES.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
                <p class="hz-small">${touch ? 'tap three cards and the pass button to pass, tap a raised card to play it.' : 'click cards to pick and play them, or use <b>left</b>/<b>right</b> and <b>enter</b>. <b>s</b> score sheet, <b>p</b> pause, <b>h</b> this page, <b>n</b> next hand.'}</p>
                <div class="hz-btns"><button class="hz-btn hz-go hz-choice" data-act="howclose">got it</button></div>
            </div></div>`;
    }
    function renderMenu() {
        const p = prefs(), r = stats(), sv = loadSave();
        bar.innerHTML = '<span class="hz-bar-text">hearts 98 · the card table</span>';
        table.innerHTML = `<div class="hz-attract" aria-hidden="true">${[S.card(2, 14), S.card(2, 13), S.QUEEN, S.card(2, 12), S.TWO_CLUBS].map((c, i) => cardHtml(c, 'hz-fan', `style="--i:${i - 2}"`)).join('')}</div>`;
        const levels = S.LEVELS.map(l => `<label class="hz-radio${p.level === l ? ' on' : ''}"><input type="radio" name="hz-level" value="${l}" ${p.level === l ? 'checked' : ''}><b>${l}</b><small>${esc(LEVEL_BLURB[l])}</small></label>`).join('');
        // the menu floats over the felt and its fanned cards, no shade
        over.classList.add('on', 'hz-soft');
        over.innerHTML = howOn ? howHtml() : `<div class="hz-panel hz-menu" role="dialog" aria-label="hearts 98">
            <div class="hz-ptitle">hearts 98</div>
            <div class="hz-pbody">
                <div class="hz-logo">hearts<span>98</span></div>
                <div class="hz-levels" role="radiogroup" aria-label="bots">${levels}</div>
                <div class="hz-opts">
                    <label>play to <select class="hz-select" data-k="to"><option value="100" ${p.to === 100 ? 'selected' : ''}>100 points</option><option value="50" ${p.to === 50 ? 'selected' : ''}>50 points</option></select></label>
                </div>
                <div class="hz-btns">
                    <button class="hz-btn hz-go" data-act="deal">deal</button>
                    ${sv ? `<button class="hz-btn" data-act="resume">resume, hand ${sv.st.handNo + 1}</button>` : ''}
                    <button class="hz-btn" data-act="online">online, 2 to 4</button>
                    <button class="hz-btn" data-act="how">how to play</button>
                </div>
                <div class="hz-rec">${r.played ? 'won ' + r.won + ' of ' + r.played + (r.moons ? ' · moons shot ' + r.moons : '') : 'no games played yet. the queen is waiting'}</div>
            </div></div>`;
    }

    // ===============================================================
    // the keyboard: left and right go through what can be chosen, enter
    // picks it (or, passing, picks a card and then the pass button)
    // ===============================================================
    function choices() {
        if (!stage) return [];
        const modal = over.classList.contains('on') && !over.classList.contains('hz-soft');
        return [...stage.querySelectorAll(modal ? '.hz-over .hz-choice:not([disabled])' : '.hz-choice:not([disabled])')];
    }
    function paintCursor() {
        if (!stage) return;
        stage.querySelectorAll('.hz-cur').forEach(e => e.classList.remove('hz-cur'));
        if (cursor < 0) return;
        const list = choices();
        if (!list.length) return;
        cursor = min(cursor, list.length - 1);
        list[cursor].classList.add('hz-cur');
    }
    function onKey(ev) {
        if (!root || !onTop()) return;
        const tag = (ev.target && ev.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = ev.key;
        if (screen !== 'play') return;
        let used = true;
        if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'a' || k === 'd') {
            const list = choices();
            if (list.length) {
                const dir = k === 'ArrowLeft' || k === 'a' ? -1 : 1;
                cursor = cursor < 0 ? (dir > 0 ? 0 : list.length - 1) : (cursor + dir + list.length) % list.length;
                paintCursor();
            }
        } else if (k === 'Enter' || k === ' ') {
            const el = stage.querySelector('.hz-cur');
            if (el) el.click();
            else used = false;
        } else if (k === 'Escape' || k === 'p' || k === 'P') {
            if (howOn) { howOn = false; render(); } else if (sheetOn) { sheetOn = false; render(); } else if (G && !G.online) pause();
            else used = false;
        } else if (k === 's' || k === 'S') { sheetOn = !sheetOn; cursor = -1; render(); }
        else if (k === 'h' || k === 'H' || k === '?') { howOn = !howOn; cursor = -1; render(); }
        else if ((k === 'n' || k === 'N') && G && G.host && G.st && G.st.phase === 'handEnd') next();
        else used = false;
        if (used) { ev.preventDefault(); ev.stopPropagation(); }
    }

    // ===============================================================
    // clicks and taps
    // ===============================================================
    function onChange(ev) {
        const el = ev.target;
        if (el.name === 'hz-level') { savePrefs({ level: el.value }); render(); }
        else if (el.dataset.k === 'to') savePrefs({ to: +el.value === 50 ? 50 : 100 });
    }
    function pick(c) {
        const g = G;
        if (!g || !g.st || !passing(g.st)) return;
        const at = sel.indexOf(c);
        if (at >= 0) sel.splice(at, 1);
        else if (sel.length < 3) sel.push(c);
        else { sel.shift(); sel.push(c); }
        render();
    }
    function onClick(ev) {
        const b = ev.target.closest('[data-act]');
        if (!b || !b.dataset.act || b.disabled) return;
        const a = b.dataset.act;
        const list = choices();
        const at = list.indexOf(b);
        if (at >= 0) cursor = at;
        switch (a) {
            case 'play': doAct({ t: 'play', c: +b.dataset.c }); break;
            case 'pick': pick(+b.dataset.c); break;
            case 'pass': if (sel.length === 3) doAct({ t: 'pass', cards: sel.slice() }); break;
            case 'next': next(); break;
            case 'deal': startSolo(); break;
            case 'resume': resumeSolo(); break;
            case 'again': startSolo(); break;
            case 'rematch': rematch(); break;
            case 'menu': openMenu(true); break;
            case 'leave': leave(); openMenu(true); break;
            case 'pause': pause(); break;
            case 'sheet': sheetOn = !sheetOn; cursor = -1; render(); break;
            case 'how': howOn = true; cursor = -1; render(); break;
            case 'howclose': howOn = false; cursor = -1; render(); break;
            case 'online':
                if (typeof openNetplay === 'function') openNetplay({ gameId: 'hearts' });
                else if (window.Netplay) Netplay.openLobby({ gameId: 'hearts' });
                break;
        }
    }

    // ===============================================================
    // online: the host runs the table, guests ask
    // ===============================================================
    const hostIdOf = s => s.hostId || ((s.players.find(p => p.host) || {}).id) || '';
    function send(g, type, data, to) {
        const s = g.session;
        if (!s || !s.alive) return;
        if (g.host) s.send(type, data, to);
        else s.sendToHost(type, data);
    }
    function broadcast(g) {
        const st = g.st;
        st.seats.forEach((p, i) => {
            if (p.bot || p.id === g.session.id) return;
            send(g, 'hearts:state', { m: g.mid, st: S.view(st, i) }, p.id);
        });
    }
    function startOnline(session, opts) {
        ensureWindow();
        // the host deals us in again (we came back) while our table is still up: just ask for it
        if (G && G.online && !G.host && G.session === session) { G.hiAt = performance.now(); send(G, 'hearts:hi', { m: G.mid }); return; }
        leave(true);
        const o = opts || {};
        const want = +((o.options && o.options.to) || (session.gameOptions && session.gameOptions.to) || 100);
        const ids = Array.isArray(o.slots) && o.slots.length ? o.slots : session.players.map(p => p.id);
        const people = ids.slice(0, 4).map(id => { const p = session.player(id); return { id, name: p ? p.name : 'player' }; });
        const seed = Number.isFinite(+o.seed) ? (+o.seed >>> 0) : (Math.random() * 4294967296) >>> 0;
        const g = makeG({ session, host: !!session.isHost, mid: 'm' + seed });
        g.startD = o;
        G = g;
        screen = 'play';
        sheetOn = false; howOn = false;
        if (g.host) {
            g.st = S.newMatch({ seed, seats: people, to: want === 50 ? 50 : 100, level: prefs().level });
            g.me = max(0, g.st.seats.findIndex(p => p.id === session.id));
            g.lastEv = g.drawnEv = g.st.evN;
        }
        bindNet(g);
        if (g.host) changed(true);
        else { g.hiAt = performance.now(); send(g, 'hearts:hi', { m: g.mid }); render(); }
    }
    // somebody who walked out is talking again: their seat is theirs
    function welcomeBack(g, id) {
        const i = g.st.seats.findIndex(p => p.id === id && p.left);
        if (i >= 0 && S.seatBack(g.st, i)) { setWait(g); changed(); return true; }
        return false;
    }
    function bindNet(g) {
        const s = g.session;
        if (g.host) {
            g.offs.push(
                s.on('hearts:act', (d, from) => {
                    if (G !== g || !from || !d || typeof d !== 'object' || d.m !== g.mid) return;
                    delete g.calling[from.id];
                    welcomeBack(g, from.id);
                    const i = g.st.seats.findIndex(p => p.id === from.id && !p.bot);
                    const a = S.readAction(d.a);
                    if (i >= 0 && a && S.act(g.st, i, a)) { setWait(g); changed(); return; }
                    // refused: put them straight again
                    if (i >= 0) send(g, 'hearts:state', { m: g.mid, st: S.view(g.st, i) }, from.id);
                }),
                s.on('hearts:hi', (d, from) => {
                    if (G !== g || !from) return;
                    delete g.calling[from.id];
                    if (welcomeBack(g, from.id)) return;
                    const i = g.st.seats.findIndex(p => p.id === from.id);
                    send(g, 'hearts:state', { m: g.mid, st: S.view(g.st, i) }, from.id);
                }),
                // back in the lobby after a reload or a dropped line: deal them in
                // to this table again, and their seat is theirs as soon as they ask.
                // A new connection has a new id, so a seat left empty is matched
                // by the id it had, or else by the name on it
                s.on('player-join', p => {
                    if (G !== g || !p) return;
                    const seats = g.st.seats;
                    let i = seats.findIndex(x => x.left && x.id === p.id);
                    if (i < 0) i = seats.findIndex(x => x.left && x.name === p.name);
                    if (i < 0) return;
                    seats[i].id = p.id;
                    // the roster that tells them who the host is goes out right
                    // after this, and a start before it is not believed: so the
                    // start goes on the clock, until they say hello from the table
                    if (g.startD) g.calling[p.id] = { at: 0, n: 0 };
                    welcomeBack(g, p.id);
                }),
                s.on('player-leave', p => {
                    if (G !== g || !p) return;
                    const i = g.st.seats.findIndex(x => x.id === p.id);
                    if (i >= 0 && S.seatBot(g.st, i)) { setWait(g); changed(); }
                })
            );
        } else {
            g.offs.push(
                s.on('hearts:state', (d, from) => {
                    if (G !== g || !from || from.id !== hostIdOf(s) || !d || typeof d !== 'object') return;
                    const st = d.st;
                    if (!st || st.v !== 1 || st.game !== 'hearts' || !Array.isArray(st.seats) || !Array.isArray(st.hands) || !Array.isArray(st.log)) return;
                    if (d.m !== g.mid) { g.mid = String(d.m); g.recorded = false; g.lastEv = 0; g.drawnEv = 0; cursor = -1; }
                    else if (g.st && st.evN < g.st.evN) return;
                    g.st = st; g.me = st.me; g.pending = false; g.netDown = false;
                    g.waitUntil = performance.now() + 250;
                    readEvents(g);
                    render();
                }),
                s.on('player-leave', p => { if (G === g && p && p.host) lost('the host left the table.'); }),
                s.on('net:down', () => { if (G === g) { g.netDown = true; render(); } }),
                s.on('net:up', () => { if (G === g && g.netDown) { g.netDown = false; send(g, 'hearts:hi', { m: g.mid }); render(); } }),
                s.on('closed', () => { if (G === g) lost('the table closed.'); })
            );
        }
    }
    function rematch() {
        const g = G;
        if (!g || !g.host || !g.online || !g.st || !g.st.over) return;
        const seed = (Math.random() * 4294967296) >>> 0;
        const seats = g.st.seats.map(p => ({ id: p.id, name: p.name, bot: p.bot }));
        g.st = S.newMatch({ seed, seats, to: g.st.to, level: g.st.level });
        g.mid = 'm' + seed; g.recorded = false; g.lastEv = g.drawnEv = g.st.evN;
        sheetOn = false;
        changed(true);
    }
    function lost(why) {
        const s = G && G.session;
        leave();
        openMenu(true);
        if (over) over.insertAdjacentHTML('afterbegin', `<div class="hz-lost">${esc(why)} back to the menu.</div>`);
        if (s && s.alive) s.leave();
    }
    function leave(keepSession) {
        const g = G;
        if (!g) return;
        g.offs.forEach(off => { try { off(); } catch (e) { } });
        g.offs = [];
        if (!keepSession && g.session && g.session.alive) g.session.leave();
        G = null;
        howOn = false; sheetOn = false; sel = [];
    }

    // ===============================================================
    // the way in
    // ===============================================================
    function openMenu(force) {
        ensureWindow();
        if (!force && G && screen === 'play') { render(); return; }
        if (G && !G.online) G = null;
        screen = 'menu';
        howOn = false; sheetOn = false;
        render();
    }
    window.startHearts = function () { openMenu(false); return winRef && winRef.win; };
    // the lobby's picture of a player: a heart and the queen on the felt
    function paintAvatar(canvas) {
        const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
        const s = window.Netplay && Netplay.current;
        const i = s ? max(0, s.players.findIndex(p => p.id === canvas.dataset.pid)) : 0;
        c.fillStyle = '#008000'; c.fillRect(0, 0, w, h);
        const faces = [['\u2665', '#d40000', 'A'], ['\u2660', '#000', 'Q'], ['\u2665', '#d40000', 'K'], ['\u2663', '#000', '2']];
        for (let k = 0; k < 2; k++) {
            c.save();
            c.translate(w / 2, h * 0.62); c.rotate(k ? 0.22 : -0.22);
            const cw = w * 0.42, ch = h * 0.6;
            c.fillStyle = '#000'; c.fillRect(-cw / 2 - 1, -ch - 1, cw + 2, ch + 2);
            c.fillStyle = '#fff'; c.fillRect(-cw / 2, -ch, cw, ch);
            const [g, col, r] = faces[(i + k) % 4];
            c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.font = 'bold ' + floor(ch * 0.45) + 'px Tahoma, sans-serif';
            c.fillText(g, 0, -ch / 2 + ch * 0.08);
            c.font = 'bold ' + floor(ch * 0.22) + 'px Tahoma, sans-serif';
            c.fillText(r, -cw / 2 + cw * 0.2, -ch + ch * 0.14);
            c.restore();
        }
    }
    if (window.Netplay) {
        Netplay.registerGame({
            id: 'hearts',
            name: 'hearts 98',
            start: (s, opts) => { if (opts && opts.solo) { openMenu(true); return; } startOnline(s, opts); },
            startSolo: () => openMenu(true),
            soloLabel: 'play with bots',
            paintAvatar
        });
    }
    // for the tests: the match, the clock turned up, a bot at this seat
    window.HEARTS_ENGINE = {
        sim: S,
        state: () => (G ? G.st : null),
        game: () => G,
        screen: () => screen,
        startSolo,
        act: a => doAct(a),
        next,
        selected: () => sel.slice(),
        ff: n => { ff = max(1, +n || 1); if (G) G.waitUntil = min(G.waitUntil, performance.now()); },
        auto: on => { if (G) { G.auto = !!on; G.waitUntil = performance.now(); } },
        stats,
        redraw: () => render()
    };
})();

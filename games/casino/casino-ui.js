// ===================================================================
// the night owl lounge: what poker 98 and 21 98 share on the desktop
//
// The window, the picture of the table in it (games/casino/lounge.html in
// an iframe, so three.js only loads when a card game opens), the speech
// bubbles over the regulars' heads, their voices, the sounds of cards and
// chips, the lesson box, the rules sheet and the panel at the bottom where
// the player's own cards and buttons live. Each game (poker.js, twentyone.js)
// brings its rules and its clock; this is the room.
//
// Voices are made here, not played from files: a short babble of tones per
// line, pitched and coloured per character, and silent when the site's
// sound is off.
// ===================================================================
(function () {
    'use strict';
    const C = window.CASINO_CREW;
    const { min, max, floor, round, sin, abs, PI } = Math;
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const SUITS = ['\u2663', '\u2666', '\u2665', '\u2660'];
    const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

    // ===============================================================
    // sound
    // ===============================================================
    let actx = null, master = null;
    function soundOn() {
        try { if (localStorage.getItem('sound-enabled') === 'false') return false; } catch (e) { }
        return typeof soundEnabled === 'undefined' ? true : !!soundEnabled;
    }
    function ac() {
        if (!soundOn()) return null;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
            if (!actx) { actx = new AC(); master = actx.createGain(); master.gain.value = 0.6; master.connect(actx.destination); }
            if (actx.state === 'suspended') actx.resume().catch(() => { });
            return actx;
        } catch (e) { return null; }
    }
    function tone(freq, dur, o) {
        const a = ac();
        if (!a) return;
        o = o || {};
        try {
            const t0 = a.currentTime + (o.delay || 0);
            const osc = a.createOscillator(), g = a.createGain();
            osc.type = o.type || 'triangle';
            osc.frequency.setValueAtTime(freq, t0);
            if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(o.gain || 0.04, t0 + 0.008);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g); g.connect(master);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    let noiseBuf = null;
    function noise(dur, o) {
        const a = ac();
        if (!a) return;
        o = o || {};
        try {
            if (!noiseBuf) {
                noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
                const d = noiseBuf.getChannelData(0);
                let s = 7;
                for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
            }
            const t0 = a.currentTime + (o.delay || 0);
            const src = a.createBufferSource(); src.buffer = noiseBuf;
            const f = a.createBiquadFilter(); f.type = o.filter || 'bandpass'; f.frequency.value = o.freq || 2000; f.Q.value = o.q || 1;
            const g = a.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(o.gain || 0.05, t0 + 0.005);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            src.connect(f); f.connect(g); g.connect(master);
            src.start(t0, (o.offset || 0) % 0.9); src.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    const sfx = {
        deal: () => noise(0.05, { freq: 3200, q: 0.8, gain: 0.05 }),
        flip: () => { noise(0.04, { freq: 2400, gain: 0.04 }); noise(0.03, { freq: 4200, gain: 0.03, delay: 0.04 }); },
        // a card slapped down on the felt
        thud: () => { noise(0.08, { freq: 170, q: 0.7, gain: 0.14 }); noise(0.03, { freq: 2200, gain: 0.03 }); },
        chips: () => { for (let k = 0; k < 4; k++) tone(2600 + k * 340, 0.035, { type: 'sine', gain: 0.025, delay: k * 0.045 }); },
        shuffle: () => { for (let k = 0; k < 14; k++) noise(0.03, { freq: 2600 + (k % 3) * 600, gain: 0.03, delay: k * 0.035 }); },
        turn: () => { tone(784, 0.07); tone(1047, 0.1, { delay: 0.07 }); },
        win: () => { tone(523, 0.1); tone(659, 0.1, { delay: 0.1 }); tone(784, 0.18, { delay: 0.2 }); },
        lose: () => tone(300, 0.35, { type: 'sawtooth', gain: 0.02, to: 200 }),
        // the captain's worry beads: amber clicking on amber
        beads: () => { for (let k = 0; k < 7; k++) { tone(3400 + (k % 2) * 500, 0.025, { type: 'sine', gain: 0.03, delay: k * 0.11 }); noise(0.02, { freq: 5200, gain: 0.025, delay: k * 0.11 }); } },
        // DOT's dial-up: a handshake squeal and a hiss
        dialup: () => {
            tone(1200, 0.16, { type: 'sine', gain: 0.03 }); tone(2100, 0.18, { type: 'sine', gain: 0.03, delay: 0.16 });
            tone(980, 0.12, { type: 'square', gain: 0.015, delay: 0.36, to: 2400 }); noise(0.5, { freq: 1800, q: 0.4, gain: 0.025, delay: 0.5 });
        },
        // the floppy drive thinking
        floppy: () => { for (let k = 0; k < 6; k++) { tone(90 + (k % 2) * 30, 0.05, { type: 'square', gain: 0.018, delay: k * 0.07 }); noise(0.03, { freq: 900, gain: 0.02, delay: k * 0.07 }); } },
        // the patron's pocket watch: the lid snaps open, it ticks, it snaps shut
        watch: () => { noise(0.02, { freq: 3800, q: 2, gain: 0.04 }); for (let k = 1; k <= 4; k++) tone(5200, 0.012, { type: 'sine', gain: 0.018, delay: 0.12 + k * 0.25 }); noise(0.02, { freq: 3400, q: 2, gain: 0.04, delay: 1.4 }); },
        // joe riffles a card through his fingers
        flick: () => { for (let k = 0; k < 9; k++) noise(0.012, { freq: 3000 + k * 180, q: 1.5, gain: 0.03, delay: k * 0.022 }); noise(0.03, { freq: 1600, gain: 0.04, delay: 0.24 }); },
        // DOT's blue screen
        crash: () => { tone(160, 0.5, { type: 'square', gain: 0.03 }); tone(120, 0.6, { type: 'square', gain: 0.02, delay: 0.1 }); },
        // clip clears his throat: a small wire boing
        tip: () => { tone(520, 0.09, { type: 'sine', gain: 0.02, to: 880 }); tone(880, 0.07, { type: 'sine', gain: 0.012, delay: 0.09, to: 700 }); }
    };
    // crazy joe's win: a slide-whistle up, a wobble, and a honk
    function croon() {
        tone(420, 0.32, { type: 'sine', gain: 0.03, to: 1260 });
        [880, 990, 880, 1175].forEach((f, k) => tone(f, 0.09, { type: 'square', gain: 0.012, delay: 0.36 + k * 0.1 }));
        tone(196, 0.22, { type: 'sawtooth', gain: 0.022, delay: 0.8, to: 147 });
    }
    // a voice: a babble of syllables, as many as the line is long
    function speak(key, text) {
        const a = ac();
        if (!a || !C || !C.CREW[key]) return;
        const v = C.CREW[key].voice;
        const sy = min(16, max(2, round(String(text).replace(/[^a-z0-9]/gi, '').length / 3.2)));
        let seed = 0;
        for (const ch of String(text)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
        const r = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
        const step = 1 / v.rate;
        try {
            const t0 = a.currentTime + 0.02;
            const bus = a.createBiquadFilter();
            bus.type = 'lowpass'; bus.frequency.value = v.cutoff; bus.Q.value = 2;
            const g = a.createGain(); g.gain.value = 0.9;
            bus.connect(g); g.connect(master);
            for (let k = 0; k < sy; k++) {
                const t = t0 + k * step;
                const osc = a.createOscillator(), e = a.createGain();
                osc.type = v.wave;
                let f = v.base * (0.85 + r() * 0.35);
                if (k === sy - 1) f *= /\?$/.test(text) ? 1.25 : 0.85;          // a question goes up, a statement down
                if (v.steps) f = v.base * Math.pow(2, floor(r() * v.steps) / 12 * 2);
                osc.frequency.setValueAtTime(f, t);
                if (v.vib) {
                    const lfo = a.createOscillator(), lg = a.createGain();
                    lfo.frequency.value = v.vib; lg.gain.value = v.vibDepth;
                    lfo.connect(lg); lg.connect(osc.frequency);
                    lfo.start(t); lfo.stop(t + step);
                }
                const len = step * (0.65 + r() * 0.25);
                e.gain.setValueAtTime(0.0001, t);
                e.gain.exponentialRampToValueAtTime(0.05, t + 0.012);
                e.gain.exponentialRampToValueAtTime(0.0001, t + len);
                osc.connect(e); e.connect(bus);
                osc.start(t); osc.stop(t + len + 0.02);
                if (v.grit && r() < 0.5) noise(len * 0.6, { freq: v.cutoff * 0.8, q: 2, gain: v.grit * 0.08, delay: k * step + 0.02 });
            }
        } catch (e) { }
    }

    // ===============================================================
    // the styles: the window, the bubbles, the panel
    // ===============================================================
    const CSS = `
.cz-body { padding: 0 !important; overflow: hidden; background: #c0c0c0; }
.cz-stage { position: relative; overflow: hidden; height: 560px; font: 13px Tahoma, "MS Sans Serif", sans-serif; color: #000; user-select: none; -webkit-user-select: none; background: #120a06; }
.cz-bar { position: absolute; left: 0; right: 0; top: 0; height: 26px; display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 4px; background: #c0c0c0; border-bottom: 1px solid #808080; white-space: nowrap; overflow: hidden; z-index: 5; }
.cz-bar-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.cz-bar-btns { display: flex; gap: 2px; flex: 0 0 auto; }
.cz-tool, .cz-btn { height: 22px; padding: 0 7px; font: 12px Tahoma, sans-serif; color: #000; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; cursor: pointer; }
.cz-tool:active, .cz-btn:active, .cz-tool.cz-on { border-color: #404040 #fff #fff #404040; }
.cz-tool.cz-on { background: #d8d8d8; }
.cz-btn { height: 32px; min-width: 66px; padding: 0 11px; font: bold 13px Tahoma, sans-serif; }
.cz-btn[disabled] { color: #808080; text-shadow: 1px 1px 0 #fff; cursor: default; }
.cz-btn.cz-hint { box-shadow: 0 0 0 2px #ffe94a; }
.cz-view { position: absolute; left: 0; right: 0; top: 27px; bottom: 0; }
.cz-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; background: #120a06; }
.cz-hud { position: absolute; left: 0; right: 0; top: 0; bottom: 0; pointer-events: none; overflow: hidden; }
.cz-load { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); padding: 8px 14px; font-size: 14px; background: #ffffe1; border: 1px solid #000; }
.cz-plate { position: absolute; transform: translate(-50%, -50%); padding: 2px 6px; background: rgba(255, 255, 225, .95); border: 1px solid #000; font: 13px Tahoma, sans-serif; white-space: nowrap; text-align: center; line-height: 1.25; box-shadow: 1px 1px 0 rgba(0,0,0,.4); }
.cz-plate b { font-weight: bold; }
.cz-plate.cz-turn { background: #ffff80; box-shadow: 0 0 0 2px #000080; }
.cz-plate.cz-dim { opacity: .72; }
.cz-plate .cz-tag { display: block; color: #000080; font-weight: bold; }
.cz-bubble { position: absolute; width: max-content; max-width: 250px; padding: 6px 9px 7px; background: #ffffe1; border: 1px solid #000; border-radius: 7px; font: 14px Tahoma, sans-serif; line-height: 1.3; box-shadow: 2px 2px 0 rgba(0,0,0,.35); transform: translate(-50%, -100%); opacity: 0; transition: opacity .15s; }
.cz-bubble.cz-show { opacity: 1; }
.cz-bubble b { display: block; font-size: 12px; color: #000080; margin-bottom: 1px; }
.cz-bubble:after { content: ''; position: absolute; left: calc(50% - 7px + var(--tail, 0px)); bottom: -9px; border: 8px solid transparent; border-top-color: #000; border-bottom: 0; }
.cz-bubble:before { content: ''; position: absolute; left: calc(50% - 6px + var(--tail, 0px)); bottom: -7px; border: 7px solid transparent; border-top-color: #ffffe1; border-bottom: 0; z-index: 1; }
.cz-bubble.cz-dot { font-family: "Courier New", monospace; font-weight: bold; }
.cz-bubble.cz-sing { font-style: italic; }
.cz-bubble em { font-style: normal; font-weight: bold; color: #006000; }
.cz-bubble.cz-tip { z-index: 2; }
.cz-call { position: absolute; z-index: 3; transform: translate(-50%, -50%) scale(1.6); opacity: 0; padding: 2px 12px 4px; color: #fff; background: #000080; border: 2px solid; border-color: #fff #202020 #202020 #fff; box-shadow: 3px 3px 0 rgba(0,0,0,.45); font: bold 22px Tahoma, sans-serif; line-height: 1.1; text-align: center; text-transform: uppercase; white-space: nowrap; pointer-events: none; transition: transform .22s cubic-bezier(.2, 1.4, .5, 1), opacity .16s; }
.cz-call small { display: block; font-size: 11px; font-weight: bold; text-transform: none; opacity: .85; }
.cz-call.cz-show { transform: translate(-50%, -50%) scale(1); opacity: 1; }
.cz-call.cz-gone { transform: translate(-50%, -50%) scale(.85); opacity: 0; transition-duration: .25s; }
.cz-call.cz-k-fold { background: #5a5a5a; color: #e8e8e8; }
.cz-call.cz-k-call { background: #006000; }
.cz-call.cz-k-bet, .cz-call.cz-k-raise { background: #a04800; }
.cz-call.cz-k-allin { background: #b00000; animation: cz-allin .5s steps(2) 3; }
.cz-call.cz-k-show { background: #000080; }
.cz-call.cz-k-win { background: #806000; color: #fff6c8; }
@keyframes cz-allin { 50% { background: #ff2020; } }
.cz-clip { position: absolute; display: none; transform-origin: 50% 100%; animation: cz-clip 2.6s ease-in-out infinite; filter: drop-shadow(2px 3px 0 rgba(0,0,0,.35)); }
.cz-clip.cz-hop { animation: cz-clip-hop .7s ease-out; }
@keyframes cz-clip { 0%, 100% { transform: rotate(-2deg); } 50% { transform: rotate(2deg) translateY(-2px); } }
@keyframes cz-clip-hop { 0% { transform: none; } 30% { transform: translateY(-14%) scaleY(1.08); } 60% { transform: scaleY(.92); } 100% { transform: none; } }
.cz-feed { position: absolute; left: 50%; top: 8px; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 3px; pointer-events: none; z-index: 3; }
.cz-feed div { padding: 3px 9px; background: rgba(0, 0, 0, .72); color: #fff; border: 1px solid rgba(255,255,255,.35); font: 14px Tahoma, sans-serif; white-space: nowrap; }
.cz-panel { position: absolute; left: 0; right: 0; bottom: 0; z-index: 4; display: flex; align-items: flex-end; gap: 8px; padding: 6px; background: linear-gradient(rgba(192,192,192,0), rgba(192,192,192,.0) 2px); pointer-events: none; }
.cz-panel > * { pointer-events: auto; }
.cz-box { background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; padding: 5px 6px; }
.cz-mine { display: flex; gap: 6px; align-items: flex-end; }
.cz-card { position: relative; width: 52px; height: 74px; box-sizing: border-box; background: #fff; border: 1px solid #000; border-radius: 4px; box-shadow: 2px 2px 0 rgba(0,0,0,.4); font: bold 20px Tahoma, Arial, sans-serif; line-height: 1; color: #141414; flex: 0 0 auto; display: inline-block; vertical-align: middle; }
.cz-card.cz-red { color: #c8141e; }
.cz-card i { position: absolute; left: 4px; top: 4px; font-style: normal; display: flex; flex-direction: column; align-items: center; }
.cz-card i small { font-size: 15px; }
.cz-card u { position: absolute; right: 5px; bottom: 4px; text-decoration: none; font-size: 26px; }
.cz-card.cz-back { background: #7d1420 repeating-linear-gradient(45deg, #9a2a30 0 4px, #7d1420 4px 8px); border-color: #fff; box-shadow: inset 0 0 0 2px #e6b45a, 2px 2px 0 rgba(0,0,0,.4); }
.cz-card.cz-sm { width: 36px; height: 50px; font-size: 14px; }
.cz-card.cz-sm u { font-size: 17px; }
.cz-card.cz-sm i small { font-size: 11px; }
.cz-card.cz-lit { box-shadow: 0 0 0 3px #ffe94a, 2px 2px 0 rgba(0,0,0,.4); }
.cz-ctl { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.cz-status { font: 14px Tahoma, sans-serif; min-height: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cz-status b { color: #000080; }
.cz-btns { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.cz-raise { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.cz-raise input[type=range] { width: 130px; }
.cz-raise .cz-amt { min-width: 52px; font-weight: bold; text-align: right; }
.cz-over { position: absolute; left: 0; right: 0; top: 27px; bottom: 0; z-index: 8; display: none; align-items: center; justify-content: center; background: rgba(0, 0, 0, .35); }
.cz-over.cz-open { display: flex; }
.cz-dlg { width: min(520px, calc(100% - 20px)); max-height: calc(100% - 20px); display: flex; flex-direction: column; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: 1px 1px 0 #000; }
.cz-dlg-t { display: flex; align-items: center; justify-content: space-between; padding: 2px 3px 2px 6px; background: linear-gradient(90deg, #000080, #1084d0); color: #fff; font: bold 13px Tahoma, sans-serif; }
.cz-dlg-t button { width: 18px; height: 16px; padding: 0; font: bold 11px Tahoma, sans-serif; line-height: 10px; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; cursor: pointer; }
.cz-dlg-b { padding: 10px 12px; overflow: auto; font: 13px Tahoma, sans-serif; line-height: 1.45; }
.cz-dlg-b h3 { margin: 12px 0 4px; font: bold 14px Tahoma, sans-serif; }
.cz-dlg-b h3:first-child { margin-top: 0; }
.cz-dlg-b p { margin: 0 0 6px; }
.cz-dlg-b ul { margin: 0 0 6px; padding-left: 18px; }
.cz-dlg-f { display: flex; gap: 6px; justify-content: flex-end; flex-wrap: wrap; padding: 0 10px 10px; }
.cz-menu { display: grid; gap: 6px; }
.cz-menu .cz-btn { width: 100%; text-align: left; height: auto; min-height: 30px; padding: 4px 10px; }
.cz-menu .cz-btn small { display: block; font-weight: normal; font-size: 12px; color: #222; }
.cz-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 4px 0; }
.cz-row label { display: inline-flex; gap: 4px; align-items: center; }
.cz-crew { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 6px; }
.cz-crew div { background: #fff; border: 1px solid #808080; padding: 4px 6px; font-size: 12px; line-height: 1.3; }
.cz-crew b { display: block; color: #000080; }
.cz-tbl { border-collapse: collapse; font: 12px Tahoma, sans-serif; margin: 4px 0 8px; }
.cz-tbl td, .cz-tbl th { border: 1px solid #808080; padding: 2px 5px; text-align: center; background: #fff; }
.cz-tbl th { background: #d8d8d8; }
.cz-tbl .H { background: #fff; } .cz-tbl .S { background: #ffe0a0; } .cz-tbl .D { background: #a8e0a8; } .cz-tbl .P { background: #a8c8ff; } .cz-tbl .X { background: #c8f0c8; }
.cz-tbl .cz-card.cz-sm { width: 26px; height: 34px; margin: 1px; font-size: 12px; box-shadow: 1px 1px 0 rgba(0,0,0,.3); }
.cz-tbl .cz-card.cz-sm i { left: 3px; top: 2px; }
.cz-tbl .cz-card.cz-sm i small { font-size: 10px; }
.cz-tbl .cz-card.cz-sm u { display: none; }
.cz-tbl .cz-here { outline: 3px solid #c00000; outline-offset: -2px; }
.cz-lesson { position: absolute; left: 50%; top: 34px; transform: translateX(-50%); z-index: 6; width: min(430px, calc(100% - 16px)); background: #ffffe1; border: 1px solid #000; box-shadow: 2px 2px 0 rgba(0,0,0,.4); padding: 7px 9px; font: 13px Tahoma, sans-serif; line-height: 1.4; pointer-events: auto; }
.cz-lesson b.cz-who { color: #000080; }
.cz-lesson .cz-lfoot { display: flex; justify-content: space-between; align-items: center; margin-top: 5px; gap: 6px; }
.cz-lesson .cz-lstep { color: #444; font-size: 12px; }
.cz-chat { display: flex; gap: 3px; }
.cz-chat input { width: 150px; font: 12px Tahoma, sans-serif; border: 2px solid; border-color: #404040 #fff #fff #404040; padding: 1px 3px; }
.cz-lost { margin-bottom: 8px; padding: 4px 6px; background: #ffffe1; border: 1px solid #000; }
/* poker 98 after dark (Hakan: more like Poker Night at the Inventory): smoked glass and brass over the felt.
   Colours, faces and borders only: the sizes stay the base and phone rules' (the readability floor). */
.pk-window .cz-stage { --pn-gold: #e7c26b; --pn-brass: #a7823f; --pn-ink: #f4ead2; --pn-glass: rgba(12, 8, 5, .86); --pn-cap: "Franklin Gothic Medium", "Arial Narrow", "Helvetica Neue", Arial, sans-serif; }
.pk-window .cz-bar { color: var(--pn-ink); background: linear-gradient(#2b1d12, #140d08); border-bottom: 1px solid var(--pn-brass); font-family: var(--pn-cap); letter-spacing: .03em; }
.pk-window .cz-tool { color: var(--pn-ink); background: linear-gradient(#4a3220, #2a1b10); border: 1px solid var(--pn-brass); border-radius: 3px; font-family: var(--pn-cap); letter-spacing: .04em; }
.pk-window .cz-tool:active, .pk-window .cz-tool.cz-on { color: #fff3cf; background: linear-gradient(#6b4a22, #3d2810); border-color: var(--pn-gold); }
.pk-window .cz-tool[disabled] { opacity: .45; cursor: default; }
.pk-window .cz-plate { color: var(--pn-ink); background: var(--pn-glass); border: 1px solid var(--pn-brass); border-radius: 5px; box-shadow: 0 2px 8px rgba(0,0,0,.55); font-family: var(--pn-cap); }
.pk-window .cz-plate b { color: var(--pn-gold); text-transform: uppercase; letter-spacing: .06em; }
.pk-window .cz-plate .cz-tag { color: #f7f0dc; font-weight: normal; font-style: italic; }
.pk-window .cz-plate.cz-turn { background: linear-gradient(rgba(84,56,16,.95), rgba(36,22,6,.95)); box-shadow: 0 0 0 2px var(--pn-gold), 0 0 16px rgba(231,194,107,.55); }
.pk-window .cz-plate.cz-dim { opacity: .55; }
.pk-window .cz-box { color: var(--pn-ink); background: linear-gradient(rgba(44,29,17,.94), rgba(14,9,5,.94)); border: 1px solid var(--pn-brass); border-radius: 7px; box-shadow: inset 0 1px 0 rgba(255,228,160,.16), 0 4px 14px rgba(0,0,0,.6); }
.pk-window .cz-status { font-family: var(--pn-cap); letter-spacing: .02em; }
.pk-window .cz-status b { color: var(--pn-gold); }
.pk-window .cz-btn { color: #fbf1d8; background: linear-gradient(#5b4026, #2d1d0f); border: 1px solid #c9a24a; border-radius: 5px; box-shadow: inset 0 1px 0 rgba(255,235,180,.28), 0 2px 0 #090503; font-family: var(--pn-cap); text-transform: uppercase; letter-spacing: .04em; text-shadow: 0 1px 0 #000; }
.pk-window .cz-btn:hover:not([disabled]) { filter: brightness(1.18); }
.pk-window .cz-btn:active:not([disabled]) { border-color: var(--pn-gold); transform: translateY(1px); box-shadow: inset 0 1px 3px rgba(0,0,0,.6); }
.pk-window .cz-btn[disabled] { color: rgba(251,241,216,.4); text-shadow: none; filter: saturate(.3); }
.pk-window .cz-menu .cz-btn small { color: #e9dcbc; text-transform: none; letter-spacing: 0; }
.pk-window .cz-btn[data-a="fold"] { background: linear-gradient(#7c2b21, #3c120b); }
.pk-window .cz-btn[data-a="check"], .pk-window .cz-btn[data-a="call"] { background: linear-gradient(#2f5f2b, #13300f); }
.pk-window .cz-btn[data-a="raise"] { background: linear-gradient(#94691f, #4a3006); }
.pk-window .cz-btn.cz-hint { box-shadow: 0 0 0 2px #ffe94a, 0 0 14px rgba(255,233,74,.7); }
.pk-window .cz-raise input[type=range] { accent-color: var(--pn-gold); }
.pk-window .cz-raise .cz-amt { color: #fff3cf; }
.pk-window .cz-mine .cz-card:first-child { transform: rotate(-4deg); }
.pk-window .cz-mine .cz-card:nth-child(2) { transform: rotate(4deg) translateY(2px); }
.pk-window .cz-mine .cz-status { color: rgba(244,234,210,.6); }
.pk-window .cz-call { color: #fff6dc; background: rgba(12,8,5,.9); border: 1px solid var(--pn-gold); border-radius: 6px; box-shadow: 0 4px 16px rgba(0,0,0,.6); font-family: var(--pn-cap); letter-spacing: .06em; text-shadow: 0 2px 0 #000; }
.pk-window .cz-call small { color: var(--pn-gold); letter-spacing: .1em; text-transform: uppercase; }
.pk-window .cz-call.cz-k-fold { color: #cfc8bb; background: rgba(40,36,32,.9); border-color: #7a7266; }
.pk-window .cz-call.cz-k-call { background: rgba(14,48,16,.92); border-color: #7fbf6a; }
.pk-window .cz-call.cz-k-bet, .pk-window .cz-call.cz-k-raise { background: rgba(84,52,8,.94); }
.pk-window .cz-call.cz-k-allin { background: rgba(120,10,10,.95); border-color: #ff8a6a; animation: pk-allin .5s steps(2) 3; }
.pk-window .cz-call.cz-k-show { background: rgba(16,26,58,.94); border-color: #9fb4ff; }
.pk-window .cz-call.cz-k-win { color: #2a1c00; background: linear-gradient(#ffe9a0, #d9a830); border-color: #fff2c0; box-shadow: 0 0 14px rgba(255,210,90,.55); text-shadow: none; }
.pk-window .cz-call.cz-k-win small { color: #6a4400; }
@keyframes pk-allin { 50% { background: rgba(200,24,24,.95); } }
.pk-window .cz-feed div { color: var(--pn-ink); background: var(--pn-glass); border: 1px solid var(--pn-brass); border-radius: 4px; font-family: var(--pn-cap); letter-spacing: .03em; }
.pk-window .cz-bubble { border-color: #2a1a0e; border-radius: 10px; box-shadow: 0 3px 10px rgba(0,0,0,.45); }
.pk-window .cz-bubble b { color: #7a3f0c; text-transform: uppercase; letter-spacing: .06em; font-family: var(--pn-cap); }
.cz-pot { position: absolute; transform: translate(-50%, -50%); padding: 2px 11px 3px; color: var(--pn-gold, #e7c26b); background: rgba(12, 8, 5, .8); border: 1px solid var(--pn-brass, #a7823f); border-radius: 12px; font: bold 13px var(--pn-cap, Arial, sans-serif); letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; pointer-events: none; box-shadow: 0 2px 8px rgba(0,0,0,.5); }
.cz-title { position: absolute; left: 50%; top: 64%; z-index: 3; transform: translate(-50%, -50%) scale(1.15); opacity: 0; padding: 4px 34px 6px; color: var(--pn-gold, #e7c26b); background: linear-gradient(90deg, rgba(12,8,5,0), rgba(12,8,5,.85) 22%, rgba(12,8,5,.85) 78%, rgba(12,8,5,0)); font: bold 30px var(--pn-cap, Arial, sans-serif); letter-spacing: .34em; text-transform: uppercase; text-shadow: 0 2px 0 #000, 0 0 18px rgba(231,194,107,.45); white-space: nowrap; pointer-events: none; transition: opacity .35s, transform .9s cubic-bezier(.2, .8, .3, 1); }
.cz-title.cz-show { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.cz-narrow .cz-title, .cz-short .cz-title { font-size: 20px; letter-spacing: .24em; }
.cz-short .cz-pot { font-size: 11px; padding: 1px 8px 2px; }
.cz-narrow .cz-btn { height: 40px; min-width: 70px; font-size: 13px; }
.cz-narrow .cz-card { width: 58px; height: 82px; font-size: 22px; }
.cz-narrow .cz-card u { font-size: 30px; }
.cz-narrow .cz-panel { flex-direction: column; align-items: stretch; }
.cz-house:not([hidden]) { position: absolute; top: 34px; right: 5px; display: flex; align-items: center; gap: 3px; background: #c0c0c0; padding: 3px; border: 2px outset #fff; color: #111; font: 12px Tahoma, Arial, sans-serif; }
.cz-house .cz-card.cz-sm { width: 29px; height: 40px; font-size: 14px; }
.cz-house .cz-card.cz-sm u { font-size: 14px; }
.cz-narrow .cz-mine { justify-content: center; }
.cz-narrow .cz-raise input[type=range] { flex: 1 1 auto; width: auto; }
.cz-narrow .cz-bubble { max-width: 160px; font-size: 12px; padding: 4px 7px 5px; }
.cz-narrow .cz-plate { font-size: 11px; padding: 1px 4px; }
.cz-narrow .cz-call { font-size: 16px; padding: 1px 8px 3px; }
.cz-narrow .cz-crew { grid-template-columns: 1fr; }
.cz-narrow .cz-chat input { width: 100px; }
.cz-short .cz-panel { padding: 4px; gap: 6px; }
.cz-short .cz-box { padding: 3px 5px; }
.cz-short .cz-card { width: 40px; height: 57px; font-size: 16px; }
.cz-short .cz-card i { left: 3px; top: 3px; }
.cz-short .cz-card i small { font-size: 12px; }
.cz-short .cz-card u { right: 4px; bottom: 3px; font-size: 20px; }
.cz-short .cz-card.cz-sm { width: 30px; height: 42px; font-size: 12px; }
.cz-short .cz-card.cz-sm u { font-size: 14px; }
.cz-short .cz-btn { height: 34px; min-width: 60px; }
.cz-short .cz-panel .cz-tool { height: 30px; min-width: 42px; }
.cz-short .cz-ctl { gap: 3px; }
.cz-short .cz-bubble { max-width: 190px; font-size: 12px; padding: 3px 6px 4px; }
.cz-short .cz-plate { font-size: 11px; padding: 0 4px; }
.cz-short .cz-call { font-size: 15px; padding: 0 8px 2px; }
.cz-short .cz-call small { font-size: 10px; }
.cz-short .cz-status { font-size: 13px; }
.cz-short .cz-btn { font-size: 12px; }
.cz-short .cz-dlg { width: min(640px, calc(100% - 16px)); max-height: calc(100% - 10px); }
.cz-short .cz-dlg-b { padding: 6px 8px; }
.cz-short .cz-menu { grid-template-columns: 1fr 1fr; }
.cz-short .cz-crew { grid-template-columns: repeat(4, 1fr); }
.cz-short .cz-lesson { top: 30px; padding: 4px 8px; font-size: 11px; }
.cz-short .cz-feed { top: 4px; }
.cz-rotate { position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; padding: 12px; background: rgba(8, 4, 2, .9); }
.cz-rotate[hidden] { display: none; }
.cz-rotate .cz-dlg { width: min(300px, 100%); }
.cz-rotate .cz-dlg-b { text-align: center; }
.cz-rotate i { display: block; width: 34px; height: 56px; margin: 6px auto 12px; border: 3px solid #000; border-radius: 6px; background: #ffffe1; box-shadow: inset 0 -6px 0 #c0c0c0; animation: cz-rotate 2.4s ease-in-out infinite; }
@keyframes cz-rotate { 0%, 25% { transform: rotate(0); } 55%, 100% { transform: rotate(-90deg); } }
`;
    function ensureCss() {
        if (document.getElementById('cz-css')) return;
        const el = document.createElement('style');
        el.id = 'cz-css';
        el.textContent = CSS;
        document.head.appendChild(el);
    }
    // a card in the page, for the player's own hand and the sheets
    function cardHtml(c, o) {
        o = o || {};
        const cls = 'cz-card' + (o.sm ? ' cz-sm' : '') + (o.lit ? ' cz-lit' : '');
        if (c === undefined || c === null || c < 0) return `<span class="${cls} cz-back" aria-label="a card face down"></span>`;
        const s = (c / 13) | 0, r = RANKS[c % 13];
        return `<span class="${cls}${s === 1 || s === 2 ? ' cz-red' : ''}" aria-label="${r}${SUITS[s]}"><i>${r}<small>${SUITS[s]}</small></i><u>${SUITS[s]}</u></span>`;
    }

    // ===============================================================
    // the table: one window, one picture, one panel
    // ===============================================================
    function createTable(o) {
        ensureCss();
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : 1000;
        const app = createAppWindow(o.title, { icon: o.icon, width: min(o.width || 980, vw - 20) });
        app.win.classList.add('cz-window', o.cls);
        app.body.classList.add('cz-body');
        if (document.documentElement.clientHeight < 760) app.win.style.top = '4px';
        const root = app.body;
        root.innerHTML = `<div class="cz-stage">
            <div class="cz-bar"><span class="cz-bar-text"></span><span class="cz-bar-btns"></span></div>
            <div class="cz-view">
                <iframe class="cz-frame" title="${esc(o.title)} table" tabindex="-1"></iframe>
                <div class="cz-hud"><div class="cz-load">${esc(o.loading || 'pulling up a chair...')}</div></div>
                <div class="cz-feed" role="status"></div>
                <div class="cz-panel"></div>
            </div>
            <div class="cz-over" role="dialog"></div>
            <div class="cz-rotate" hidden><div class="cz-dlg"><div class="cz-dlg-t"><span>${esc(o.title)}</span></div><div class="cz-dlg-b"><i aria-hidden="true"></i><p><b>turn your phone sideways.</b></p><p>the table needs the whole width of the screen.</p><p class="cz-rotate-go" hidden><button class="cz-btn" data-a="turn-go">turn it for me</button></p></div></div></div>
        </div>`;
        const stage = root.querySelector('.cz-stage');
        const T = {
            app, win: app.win, root, stage,
            bar: stage.querySelector('.cz-bar-text'), tools: stage.querySelector('.cz-bar-btns'),
            frame: stage.querySelector('.cz-frame'), hud: stage.querySelector('.cz-hud'), feed: stage.querySelector('.cz-feed'),
            panel: stage.querySelector('.cz-panel'), over: stage.querySelector('.cz-over'),
            view: null, mode: '', seats: [], me: 0, narrow: false, hidden: false, alive: true,
            bubbles: {}, plates: {}, lastSay: 0, queue: [], quietSince: performance.now(), talker: null, thuds: []
        };
        // ---- the picture
        const q = new URLSearchParams({ game: o.game });
        // ?gl=0 asks for the flat picture. opening a game rewrites the address, so read the one the page came with
        try { if (new URL(performance.getEntriesByType('navigation')[0].name).searchParams.get('gl') === '0') q.set('gl', '0'); } catch (e) { }
        if (o.flat) q.set('gl', '0');
        T.frame.src = 'games/casino/lounge.html?' + q.toString();
        const pending = [];
        let lastSync = null;
        T.v = function (name, ...args) {
            if (name === 'sync') lastSync = args[0];
            if (T.view) { try { return T.view[name](...args); } catch (e) { console.warn('[casino]', name, e); } return undefined; }
            if (name !== 'sync') pending.push([name, args]);
            return undefined;
        };
        T.ready = new Promise(res => {
            const go = () => {
                const w = T.frame.contentWindow;
                if (!w || !w.LOUNGE) { setTimeout(go, 60); return; }
                // a press in the picture still brings the window to the front
                try {
                    w.addEventListener('pointerdown', () => { if (typeof ieHighestZ === 'number') { app.win.style.zIndex = ++ieHighestZ; } }, true);
                    w.addEventListener('keydown', e => { if (T.onKey) T.onKey(e); }, true);
                } catch (e) { }
                w.LOUNGE.start({ game: o.game, quality: o.quality || 'auto', rules: o.rules, readable: !!window.CASINO_READABLE }).then(view => {
                    if (!T.alive) return;
                    T.view = view;
                    T.mode = view.mode;
                    const load = T.hud.querySelector('.cz-load');
                    if (load) load.remove();
                    view.onSound(k => { if (k === 'deal') sfx.deal(); else if (k === 'flip') sfx.flip(); else if (k === 'chips') sfx.chips(); else if (k === 'thud') { sfx.thud(); T.thuds.push(performance.now()); if (T.thuds.length > 12) T.thuds.shift(); } });
                    if (lastSync) view.sync(lastSync);
                    pending.splice(0).forEach(([n, a]) => { try { view[n](...a); } catch (e) { } });
                    if (T.hidden || T.upright) view.pause(true);
                    res(view);
                });
            };
            T.frame.addEventListener('load', go);
        });
        // ---- size: above the taskbar, and a phone layout when narrow
        // a phone plays the tables sideways. held upright it is asked to turn; held
        // sideways the window takes the whole screen (once: leaving it is allowed)
        const turn = stage.querySelector('.cz-rotate');
        const isPhone = () => { try { return matchMedia('(pointer: coarse)').matches && min(screen.width || 1e4, screen.height || 1e4) < 600; } catch (e) { return false; } };
        const canTurn = () => !!(screen.orientation && typeof screen.orientation.lock === 'function' && app.win.requestFullscreen);
        const lockSideways = () => { try { if (canTurn() && document.fullscreenElement) screen.orientation.lock('landscape').catch(() => { }); } catch (e) { } };
        T.upright = false;
        turn.addEventListener('click', e => {
            if (!e.target.closest('[data-a="turn-go"]')) return;
            Promise.resolve(document.fullscreenElement || app.win.requestFullscreen()).then(() => screen.orientation.lock('landscape')).catch(() => {
                turn.querySelector('.cz-rotate-go').textContent = 'this browser cannot turn it for you. turn the phone by hand.';
            });
        });
        function sideways(vw, vh) {
            const up = isPhone() && vh > vw;
            if (up !== T.upright) {
                T.upright = up;
                turn.hidden = !up;
                turn.querySelector('.cz-rotate-go').hidden = !canTurn();
                T.v('pause', up || T.hidden || document.hidden);
            }
            if (up || !isPhone() || T.wentFull || app.win.classList.contains('fs-active') || typeof toggleWindowFullscreen !== 'function') return;
            T.wentFull = true;
            toggleWindowFullscreen(app.win);
            setTimeout(() => { lockSideways(); T.fit(); }, 150);
        }
        T.fit = function () {
            const w = root.clientWidth || 360;
            const vh = document.documentElement.clientHeight || window.innerHeight || 700;
            sideways(document.documentElement.clientWidth || window.innerWidth || 1000, vh);
            const tb = document.getElementById('taskbar');
            const floorY = tb && tb.getBoundingClientRect().top > vh / 2 ? tb.getBoundingClientRect().top : vh;
            const fs = app.win.classList.contains('fs-active');
            const top = max(0, root.getBoundingClientRect().top);
            T.narrow = w < 600;
            // a phone on its side, or any window that low: everything smaller, nothing below the fold
            T.short = !T.narrow && vh < 520;
            let h = fs ? root.clientHeight : floorY - top - 8;
            h = max(T.short ? 200 : T.narrow ? 560 : 460, min(h, T.narrow ? 900 : 720));
            stage.style.height = floor(h) + 'px';
            stage.classList.toggle('cz-narrow', T.narrow);
            stage.classList.toggle('cz-short', T.short);
            if (T.view) T.view.resize();
        };
        // on a phone the arc is narrower than four name plates. put them
        // in seat order below the rail, with a readable copy of the house
        // cards. use only what the picture was dealt, never the shoe
        const house = document.createElement('div');
        if (o.game === 'twentyone') {
            house.className = 'cz-house'; house.hidden = true; T.hud.appendChild(house);
        }
        function phoneHouse(show) {
            const cards = show && lastSync && lastSync.cards && lastSync.cards.dealer;
            house.hidden = !cards || !cards.length;
            if (house.hidden || house.dataset.cards === cards.join()) return;
            house.dataset.cards = cards.join();
            house.innerHTML = '<b>dealer</b>' + cards.map(c => cardHtml(c, { sm: true })).join('');
        }
        // ---- the hud follows the camera: plates and bubbles every frame
        let raf = 0, hudAt = 0, backAt = -1e9;
        T.back = false;
        // a quarter or more of the table under another window: it draws once a
        // second (with software gl one frame of the lounge is a big part of a second)
        function behind(now) {
            if (now - backAt < 400) return T.back;
            backAt = now;
            const z = +app.win.style.zIndex || 0, r = app.win.getBoundingClientRect();
            let under = 0;
            for (const w of document.querySelectorAll('.app-window[id]')) {
                if (w === app.win || w.style.display === 'none' || (+w.style.zIndex || 0) <= z) continue;
                const q = w.getBoundingClientRect();
                under += max(0, min(r.right, q.right) - max(r.left, q.left)) * max(0, min(r.bottom, q.bottom) - max(r.top, q.top));
            }
            const back = under > 0.25 * r.width * r.height;
            if (back !== T.back) { T.back = back; T.v('slow', back); }
            return back;
        }
        const loop = now => {
            raf = requestAnimationFrame(loop);
            if (!T.view || T.hidden) return;
            if (behind(now) && now - hudAt < 1000) return;
            hudAt = now;
            T.drainTalk(now);
            placeAll();
        };
        raf = requestAnimationFrame(loop);
        let hudWH = '';     // the hud's size this frame, for sizeOf
        function placeAll() {
            const W = T.hud.clientWidth, H = T.hud.clientHeight;
            hudWH = W + 'x' + H;
            // the stage frames its close-ups above the panel, which covers the picture's bottom
            if (T.view && T.view.reserve && H) {
                const pt = T.panel.offsetHeight ? T.panel.getBoundingClientRect().top - T.hud.getBoundingClientRect().top : H;
                const f = max(0, min(0.6, 1 - pt / H));
                if (abs(f - (T.reserved || 0)) > 0.01) { T.reserved = f; T.view.reserve(f); }
            }
            const row = T.narrow && o.game === 'twentyone' && T.mode === '3d';
            const slots = row ? Object.keys(T.plates).length : 0;
            let slot = 0;
            if (o.game === 'twentyone') phoneHouse(row);
            placeClip(W, H);
            for (const k in T.plates) {
                const el = T.plates[k];
                if (row) {
                    el.style.display = '';
                    el.style.left = (slot++ + 0.5) * W / slots + 'px';
                    el.style.top = (H * 0.56) + 'px';
                    continue;
                }
                const p = T.view.where('seat' + k + '.plate');
                if (!p) { el.style.display = 'none'; continue; }
                el.style.display = '';
                el.style.left = clampN(p.x, 40, W - 40) + 'px';
                el.style.top = clampN(p.y, 30, H - 20) + 'px';
            }
            placeCalls(W, H);
            placePot(W, H);
            // two neighbours can talk at once. give each a half of the
            // window on a phone, above the faces and below the house cards
            const now = performance.now();
            const replies = row && Object.values(T.bubbles).filter(b => b.until >= now && b.seat !== 'clip').length > 1;
            const bottoms = replies ? [H * 0.31, H * 0.31] : null;
            let reply = 0;
            for (const k in T.bubbles) {
                const b = T.bubbles[k];
                if (now > b.until) { b.el.classList.remove('cz-show'); if (now > b.until + 300) { b.el.remove(); delete T.bubbles[k]; } continue; }
                if (b.seat === 'clip') {
                    // over clip's head, wherever he stands
                    const p = clipHead || { x: W - 60, y: H * 0.6 };
                    const bw = b.el.offsetWidth, bh = b.el.offsetHeight;
                    const x = clampN(p.x - bw * 0.3, bw / 2 + 4, W - bw / 2 - 4);
                    b.el.style.left = x + 'px';
                    b.el.style.top = clampN(p.y - 2, bh + 30, H - 10) + 'px';
                    b.el.style.setProperty('--tail', clampN(p.x - x, -bw / 2 + 14, bw / 2 - 14) + 'px');
                    continue;
                }
                let p = b.seat >= 0 && b.seat !== T.me ? T.view.where('seat' + b.seat + '.head') : null;
                if (!p) p = { x: W / 2, y: H * (T.narrow ? 0.5 : 0.62) };
                const width = replies ? W / 2 : W;
                const column = replies ? reply++ % 2 : 0;
                const left = column * width;
                b.el.style.maxWidth = replies ? min(150, width - 8) + 'px' : '';
                const bw = b.el.offsetWidth, bh = b.el.offsetHeight;
                const x = clampN(p.x, left + bw / 2 + 4, left + width - bw / 2 - 4);
                const bottom = replies ? bottoms[column] : row ? H * 0.31 : H - 10;
                const y = clampN(p.y, bh + 30, bottom);
                if (replies) bottoms[column] = y - bh - 12;
                b.el.style.left = x + 'px';
                b.el.style.top = y + 'px';
                b.el.style.setProperty('--tail', clampN(p.x - x, -bw / 2 + 14, bw / 2 - 14) + 'px');
            }
            if (!replies) unstack(W, now);
        }
        // a move called out: stamped over the mover's plate (the player's own: low in
        // the middle, over the panel's edge), then it goes and the plate keeps the tag
        function placeCalls(W, H) {
            const now = performance.now();
            for (const k in T.calls) {
                const c = T.calls[k];
                if (now > c.until) {
                    if (!c.gone) { c.gone = true; c.el.classList.add('cz-gone'); }
                    if (now > c.until + 300) { c.el.remove(); delete T.calls[k]; }
                    continue;
                }
                const plate = T.plates[k];
                let x = W / 2, y = H * 0.7;
                if (+k === T.me) {
                    // just over the panel, which sits on the picture's bottom edge
                    const hr = T.hud.getBoundingClientRect(), pr = T.panel.getBoundingClientRect();
                    if (pr.height) y = min(H, pr.top - hr.top) - c.el.offsetHeight / 2 - 12;
                } else {
                    if (plate && plate.style.display !== 'none' && plate.style.left) { x = parseFloat(plate.style.left); y = parseFloat(plate.style.top); }
                    else { const p = T.view.where('seat' + k + '.head'); if (p) { x = p.x; y = p.y; } }
                }
                const w = c.el.offsetWidth, h = c.el.offsetHeight;
                c.el.style.left = clampN(x, w / 2 + 4, W - w / 2 - 4) + 'px';
                c.el.style.top = clampN(y, h / 2 + 4, H - h / 2 - 4) + 'px';
            }
        }
        // balloons that land on one another, or on a name plate, make room: clip's
        // first, then the lowest ones; each slides sideways a little if that clears
        // it, else goes up over what it hit. boxes from the positions just set
        function unstack(W, now) {
            const live = [];
            for (const k in T.bubbles) {
                const b = T.bubbles[k];
                if (now > b.until) continue;
                const w = b.el.offsetWidth, h = b.el.offsetHeight, x = parseFloat(b.el.style.left), y = parseFloat(b.el.style.top);
                live.push({ b, k, w, h, x, y, l: x - w / 2, r: x + w / 2, t: y - h, bt: y, tail: parseFloat(b.el.style.getPropertyValue('--tail')) || 0 });
            }
            const pot = potEl && potEl.style.display !== 'none' ? potEl : null;
            // one balloon alone needs no room made, unless the pot badge is out on the felt
            if (!live.length || (live.length < 2 && live[0].k !== 'clip' && !pot)) return;
            const placed = [];
            for (const k in T.plates) {
                const el = T.plates[k];
                if (el.style.display === 'none') continue;
                const [w, h] = sizeOf(el), x = parseFloat(el.style.left), y = parseFloat(el.style.top);
                placed.push({ l: x - w / 2, r: x + w / 2, t: y - h / 2, bt: y + h / 2 });
            }
            // the pot badge is one more thing on the felt to keep clear of
            if (pot) {
                const [w, h] = sizeOf(pot), x = parseFloat(pot.style.left), y = parseFloat(pot.style.top);
                placed.push({ l: x - w / 2, r: x + w / 2, t: y - h / 2, bt: y + h / 2 });
            }
            live.sort((p, q) => (p.k === 'clip' ? -1 : q.k === 'clip' ? 1 : q.bt - p.bt));
            const hits = (o, l, r, t, bt) => o.find(q => l < q.r + 4 && r > q.l - 4 && t < q.bt + 4 && bt > q.t - 4);
            for (const o of live) {
                for (let n = 0; n < 6; n++) {
                    const q = hits(placed, o.l, o.r, o.t, o.bt);
                    if (!q) break;
                    // sideways first, by up to a third of the balloon, if that is in the window and clear
                    const dx = o.x >= (q.l + q.r) / 2 ? q.r + 6 - o.l : q.l - 6 - o.r;
                    if (abs(dx) <= o.w / 3 && o.l + dx >= 4 && o.r + dx <= W - 4 && !hits(placed, o.l + dx, o.r + dx, o.t, o.bt)) {
                        o.x += dx; o.l += dx; o.r += dx; o.tail -= dx;
                        break;
                    }
                    const dy = o.bt - (q.t - 6);
                    if (o.t - dy < 28) break;
                    o.y -= dy; o.t -= dy; o.bt -= dy;
                }
                placed.push(o);
                o.b.el.style.left = o.x + 'px';
                o.b.el.style.top = o.y + 'px';
                o.b.el.style.setProperty('--tail', clampN(o.tail, -o.w / 2 + 14, o.w / 2 - 14) + 'px');
            }
        }
        const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);
        // a plate's or the badge's size, measured again only when its text, its class or
        // the window changes: no layout read every frame
        function sizeOf(el) {
            const key = el.textContent + '|' + el.className + '|' + hudWH;
            if (el._sizeKey !== key || !el._size[0]) { el._sizeKey = key; el._size = [el.offsetWidth, el.offsetHeight]; }
            return el._size;
        }
        // ---- the pot, written over its chips on the felt (poker): T.setPot('pot 340') or ''
        let potEl = null;
        T.setPot = function (text) {
            if (!text) { if (potEl) { potEl.remove(); potEl = null; } return; }
            if (!potEl) { potEl = document.createElement('div'); potEl.className = 'cz-pot'; T.hud.appendChild(potEl); }
            if (potEl._text !== text) { potEl.textContent = text; potEl._text = text; }
        };
        // over its chips, else under them, else a little to the side: never on a name plate
        // or on the board's cards (the five spots, whether dealt yet or not, so it does
        // not jump as they come). nowhere clear: no badge (the status line has the pot)
        const potRects = [];
        function placePot(W, H) {
            if (!potEl) return;
            const p = T.view.where('pot');
            if (!p || !p.on) { potEl.style.display = 'none'; return; }
            potEl.style.display = '';
            const [w, h] = sizeOf(potEl);
            potRects.length = 0;
            for (const k in T.plates) {
                const el = T.plates[k];
                if (el.style.display === 'none') continue;
                const [pw, ph] = sizeOf(el), px = parseFloat(el.style.left), py = parseFloat(el.style.top);
                potRects.push({ l: px - pw / 2, r: px + pw / 2, t: py - ph / 2, b: py + ph / 2 });
            }
            const b0 = T.view.where('board0'), b4 = T.view.where('board4');
            if (b0 && b4) {
                // a card is about a fifth of the row wide, and lies flat: a little less tall
                const cw = Math.hypot(b4.x - b0.x, b4.y - b0.y) / 4 * 0.6;
                const ch = Math.max(cw * 0.9, 18);
                potRects.push({ l: Math.min(b0.x, b4.x) - cw, r: Math.max(b0.x, b4.x) + cw, t: Math.min(b0.y, b4.y) - ch, b: Math.max(b0.y, b4.y) + ch });
            }
            const hit = (x, y) => potRects.some(q => x - w / 2 < q.r + 3 && x + w / 2 > q.l - 3 && y - h / 2 < q.b + 3 && y + h / 2 > q.t - 3);
            const gap = h / 2 + 8;
            const spots = [[p.x, p.y - gap], [p.x, p.y + gap], [p.x - w * 0.8, p.y + gap], [p.x + w * 0.8, p.y + gap], [p.x, p.y + gap * 2], [p.x - w * 0.9, p.y], [p.x + w * 0.9, p.y]];
            let at = null;
            for (const s of spots) {
                const x = clampN(s[0], w / 2 + 4, W - w / 2 - 4), y = clampN(s[1], 30 + h / 2, H - h / 2 - 4);
                if (!hit(x, y)) { at = [x, y]; break; }
            }
            if (!at) { potEl.style.display = 'none'; return; }
            potEl.style.left = at[0] + 'px';
            potEl.style.top = at[1] + 'px';
        }
        // ---- a title over the picture, for a moment: T.title('the flop', ms)
        let titleEl = null, titleTimer = 0;
        T.title = function (text, ms) {
            if (titleEl) titleEl.remove();
            clearTimeout(titleTimer);
            titleEl = document.createElement('div');
            titleEl.className = 'cz-title';
            titleEl.textContent = text;
            T.hud.appendChild(titleEl);
            requestAnimationFrame(() => titleEl && titleEl.classList.add('cz-show'));
            const el = titleEl;
            titleTimer = setTimeout(() => { el.classList.remove('cz-show'); setTimeout(() => { el.remove(); if (titleEl === el) titleEl = null; }, 500); }, ms || 1800);
        };
        // ---- clip, the coach: standing on the panel's top edge at the right.
        // the 3d picture draws him; the flat one (or a failed model) gets his picture
        let clipImg = null, clipHead = null;
        T.clipOn = false; T.tipHtml = '';
        let clipWas = false;
        function placeClip(W, H) {
            clipHead = null;
            const on = T.clipOn;
            // off and already taken down: no layout read on every frame
            if (!on && !clipWas) return;
            clipWas = on;
            const top = T.panel.offsetTop || H;
            const tall = clampN(H * (T.narrow ? 0.2 : 0.26), 70, 170);
            const x = W - tall * 0.32 - 8, y = top - 2;
            if (T.mode === '3d' && T.view.helper && T.view.helper({ on, x: x / W, y: y / H, h: tall / H })) {
                if (clipImg) clipImg.style.display = 'none';
                if (on) clipHead = T.view.where('clip.head') || { x, y: y - tall };
                return;
            }
            if (!on) { if (clipImg) clipImg.style.display = 'none'; return; }
            if (!clipImg) {
                clipImg = document.createElement('img');
                clipImg.className = 'cz-clip'; clipImg.alt = 'clip';
                clipImg.src = 'games/casino/models/clip.webp';
                T.hud.appendChild(clipImg);
            }
            clipImg.style.display = 'block';
            clipImg.style.height = tall + 'px';
            clipImg.style.left = (x - tall * 0.3) + 'px';
            clipImg.style.top = (y - tall) + 'px';
            clipHead = { x, y: y - tall };
        }
        T.helper = function (on) {
            on = !!on;
            if (on === T.clipOn) return;
            T.clipOn = on;
            if (on) T.say('clip', 'clip', 'clip here. on your move i point at the button i would press, and tell you why.', { force: true, aside: true, name: 'clip', dur: 4500 });
            else T.tip('');
        };
        // a tip in clip's balloon until the move is made; '' takes it down
        T.tip = function (html) {
            if (!html || !T.clipOn) {
                const b = T.bubbles.clip;
                if (b && T.tipHtml) b.until = min(b.until, performance.now());
                T.tipHtml = '';
                return;
            }
            if (html === T.tipHtml && T.bubbles.clip) return;
            T.tipHtml = html;
            T.say('clip', 'clip', html, { force: true, aside: true, html: true, name: 'clip', dur: 864e5 });
            T.v('helper', { hop: true });
            if (clipImg) { clipImg.classList.remove('cz-hop'); void clipImg.offsetWidth; clipImg.classList.add('cz-hop'); }
            sfx.tip();
        };
        // ---- plates: who sits where, their chips, what they just did
        T.setPlates = function (list) {
            // list: [{seat, html, turn, dim}]
            const keep = new Set();
            for (const p of list) {
                if (p.seat === T.me && !p.show) continue;
                keep.add(String(p.seat));
                let el = T.plates[p.seat];
                if (!el) { el = document.createElement('div'); el.className = 'cz-plate'; T.hud.appendChild(el); T.plates[p.seat] = el; el.dataset.seat = p.seat; }
                if (el._html !== p.html) { el.innerHTML = p.html; el._html = p.html; }
                el.classList.toggle('cz-turn', !!p.turn);
                el.classList.toggle('cz-dim', !!p.dim);
            }
            for (const k of Object.keys(T.plates)) if (!keep.has(k)) { T.plates[k].remove(); delete T.plates[k]; }
        };
        // ---- a move, called out over the plate: callout(seat, name, 'raise to 80', 'raise', ms)
        T.calls = {};
        T.callout = function (seat, name, text, kind, ms) {
            const id = String(seat);
            if (T.calls[id]) T.calls[id].el.remove();
            const el = document.createElement('div');
            el.className = 'cz-call cz-k-' + (kind || 'move');
            el.innerHTML = `<small>${esc(name)}</small>${esc(text)}`;
            T.hud.appendChild(el);
            T.calls[id] = { el, seat, until: performance.now() + (ms || 1500) };
            // where the plate is now; the next frame's placeAll settles it (no layout read here)
            const plate = T.plates[id];
            if (plate && plate.style.left) { el.style.left = plate.style.left; el.style.top = plate.style.top; }
            requestAnimationFrame(() => el.classList.add('cz-show'));
        };
        // ---- talk
        // the table talks one at a time: while a bubble is up, a line that has to be said
        // (force) waits its turn in a short queue, a little after the last one is gone, and
        // the rest are let go. a player's own typed chat and clip's asides don't wait
        const TALK_GAP = 450, TALK_STALE = 9000;
        T.talkQ = [];
        T.banterT = [];                       // banter still to come, called off with the talk
        T.talkFree = 0;                       // when the last bubble is down (and the gap gone)
        const talking = now => now < T.talkFree;
        T.drainTalk = function (now) {
            while (T.talkQ.length && !talking(now)) {
                const q = T.talkQ.shift();
                if (now - q.at > TALK_STALE) continue;
                T.say(q.seat, q.key, q.text, Object.assign({}, q.o2, { queued: true }));
            }
        };
        // say(seat, key, text): a bubble over the seat's head and a voice
        T.say = function (seat, key, text, o2) {
            o2 = o2 || {};
            if (!text) return false;
            const now = performance.now();
            const id = String(seat);
            const own = o2.aside || !key;
            if (!own && (talking(now) || (T.talkQ.length && !o2.queued))) {
                if (!o2.force) return false;
                if (T.talkQ.length >= 3) return false;
                T.talkQ.push({ seat, key, text, o2, at: now });
                return true;
            }
            const old = T.bubbles[id];
            if (old && now < old.until - 400 && !o2.force && !o2.queued) return false;
            if (old) old.el.remove();
            const el = document.createElement('div');
            const crew = C && C.CREW[key];
            el.className = 'cz-bubble' + (key === 'dot98' ? ' cz-dot' : '') + (key === 'clip' ? ' cz-tip' : '') + (/\u266a/.test(text) ? ' cz-sing' : '');
            el.innerHTML = `<b>${esc(o2.name || (crew ? crew.name : 'you'))}</b>${o2.html ? text : esc(text)}`;
            T.hud.appendChild(el);
            const dur = o2.dur || min(6500, 1700 + text.length * 55);
            T.bubbles[id] = { el, seat, until: now + dur };
            requestAnimationFrame(() => el.classList.add('cz-show'));
            if (T.view) placeAll();
            // clip's asides don't count as the table's talk
            if (o2.aside) return true;
            T.talkFree = max(T.talkFree, now + dur + TALK_GAP);
            T.lastSay = now;
            T.quietSince = now + dur;
            T.said = (T.said || 0) + 1;
            if (crew && !o2.silent) {
                if (/\u266a/.test(text)) croon(); else speak(key, text);
                T.v('play', seat, 'talk', min(3.2, dur / 1000));
            }
            return true;
        };
        // line(seat, key, event): a line from the book, not too often, not twice
        T.line = function (seat, key, event, vars, o2) {
            if (!T.talker || !key || !C.LINES[key]) return false;
            o2 = o2 || {};
            const now = performance.now();
            if (!o2.force && now - T.lastSay < (o2.gap || 1100)) return false;
            if (o2.chance !== undefined && T.rnd() > o2.chance) return false;
            const text = T.talker.line(key, event, Object.assign({ odds: C.fakeOdds(T.rnd) }, vars || {}));
            if (!text) return false;
            return T.say(seat, key, text, o2);
        };
        // banter: two or three of them, one after another
        T.banter = function (seatOf) {
            const seated = Object.keys(seatOf).filter(k => seatOf[k] >= 0);
            const ex = T.talker && T.talker.banter(seated);
            if (!ex) return false;
            let at = 0;
            ex.forEach((b, k) => {
                const d = min(5200, 1700 + b.text.length * 55);
                T.banterT.push(setTimeout(() => { if (T.alive) T.say(seatOf[b.key], b.key, b.text, { force: true, dur: d }); }, at));
                at += d + TALK_GAP;
            });
            T.quietSince = performance.now() + at + 2000;
            return true;
        };
        // the table's own small coin for who says what (never the game's rng)
        let rs = (Date.now() ^ 0x5bd1e995) >>> 0;
        T.rnd = () => { rs = (rs + 0x6D2B79F5) >>> 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        T.talker = C ? C.makeTalk(T.rnd) : null;
        T.clearTalk = function () { for (const k in T.bubbles) T.bubbles[k].el.remove(); T.bubbles = {}; for (const k in T.calls) T.calls[k].el.remove(); T.calls = {}; T.talkQ.length = 0; T.talkFree = 0; T.banterT.forEach(clearTimeout); T.banterT.length = 0; };
        // ---- the news line
        const feed = [];
        T.news = function (text, ms) {
            feed.push({ text, until: performance.now() + (ms || 2600) });
            if (feed.length > 3) feed.shift();
            paintFeed();
        };
        function paintFeed() {
            const now = performance.now();
            for (let i = feed.length - 1; i >= 0; i--) if (feed[i].until < now) feed.splice(i, 1);
            const html = feed.map(f => `<div>${esc(f.text)}</div>`).join('');
            if (T.feed._html !== html) { T.feed.innerHTML = html; T.feed._html = html; }
        }
        const feedTick = setInterval(paintFeed, 400);
        // ---- dialogs
        T.dialog = function (title, body, foot, o3) {
            T.over.innerHTML = `<div class="cz-dlg"${o3 && o3.wide ? ' style="width:min(680px,calc(100% - 20px))"' : ''}><div class="cz-dlg-t"><span>${esc(title)}</span>${o3 && o3.noClose ? '' : '<button data-a="dlgclose" aria-label="close">x</button>'}</div><div class="cz-dlg-b">${body}</div>${foot ? `<div class="cz-dlg-f">${foot}</div>` : ''}</div>`;
            T.over.classList.add('cz-open');
            T.dlgOpen = title;
        };
        T.closeDialog = function () { T.over.classList.remove('cz-open'); T.over.innerHTML = ''; T.dlgOpen = ''; };
        // ---- the lesson box
        T.lessonBox = null;
        T.lesson = function (step, n, total) {
            if (!step) { if (T.lessonBox) { T.lessonBox.remove(); T.lessonBox = null; } T.v('highlight', []); return; }
            if (!T.lessonBox) { T.lessonBox = document.createElement('div'); T.lessonBox.className = 'cz-lesson'; T.stage.querySelector('.cz-view').appendChild(T.lessonBox); }
            const crew = C.CREW[step.who];
            T.lessonBox.innerHTML = `<b class="cz-who">${esc(crew ? crew.name : 'the table')}:</b> ${step.html || esc(step.text)}
                <div class="cz-lfoot"><span class="cz-lstep">lesson ${n} of ${total}${step.wait ? ' \u00b7 ' + esc(step.waitText || 'your move') : ''}</span>
                <span>${step.wait ? '' : '<button class="cz-btn" data-a="lnext">' + (n === total ? 'done' : 'next') + '</button> '}<button class="cz-tool" data-a="lquit">stop the lesson</button></span></div>`;
            T.v('highlight', step.hl || []);
            if (crew && step.speak !== false) { speak(step.who, step.text || ''); T.v('play', step.seat === undefined ? -1 : step.seat, 'talk', 2.5); }
        };
        // ---- hidden or shown: the picture stops drawing while nobody looks
        const vis = new MutationObserver(() => {
            const hid = app.win.style.display === 'none';
            if (hid === T.hidden) return;
            T.hidden = hid;
            T.v('pause', hid || T.upright);
            if (T.onHidden) T.onHidden(hid);
        });
        vis.observe(app.win, { attributes: true, attributeFilter: ['style'] });
        const onVis = () => { T.v('pause', document.hidden || T.hidden || T.upright); if (T.onHidden) T.onHidden(document.hidden || T.hidden); };
        document.addEventListener('visibilitychange', onVis);
        const onResize = () => T.fit();
        window.addEventListener('resize', onResize);
        const cleanup = app.win._cleanup;
        app.win._cleanup = () => {
            T.alive = false;
            cancelAnimationFrame(raf);
            clearInterval(feedTick);
            vis.disconnect();
            document.removeEventListener('visibilitychange', onVis);
            window.removeEventListener('resize', onResize);
            if (T.onClose) T.onClose();
            T.frame.remove();
            if (cleanup) cleanup();
        };
        requestAnimationFrame(() => T.fit());
        T.fit();
        return T;
    }

    window.CASINO = { createTable, cardHtml, sfx, speak, croon, soundOn, esc, readJson, writeJson, SUITS, RANKS };
})();

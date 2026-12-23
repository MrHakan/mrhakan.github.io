// ===================================================================
// DUNGEONZ 98 — the noise
//
// All of it is made here, out of oscillators and one second of static: there is no
// file to download. Two halves.
//
//   the effects   a hit is a thud and a click, not one beep. Each has a shortest gap
//                 between two of itself, because forty bitrot dying together was a wall
//                 of square waves
//   the music     a sixteen step loop to a dungeon. It has four layers, and what is
//                 going on decides how many of them you hear: walking about, a fight,
//                 the boss, the boss when it is losing
//
// The music keeps quiet while the site's own player is playing something.
// ===================================================================
(function () {
    'use strict';

    const { min, max, random, pow } = Math;
    let ac = null, out = null, fxBus = null, musicBus = null, staticBuf = null;
    const soundOn = () => typeof soundEnabled === 'undefined' ? true : !!soundEnabled;

    function wake() {
        if (!soundOn()) return null;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
            if (!ac) {
                ac = new AC();
                out = ac.createDynamicsCompressor();
                out.threshold.value = -16; out.ratio.value = 6; out.attack.value = 0.003; out.release.value = 0.18;
                out.connect(ac.destination);
                fxBus = ac.createGain(); fxBus.gain.value = 0.9; fxBus.connect(out);
                musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(out);
                staticBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
                const d = staticBuf.getChannelData(0);
                for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
            }
            if (ac.state === 'suspended') ac.resume().catch(() => { });
            return ac;
        } catch (e) { return null; }
    }
    function shape(gain, t0, dur, peak, attack) {
        gain.setValueAtTime(0.0001, t0);
        gain.exponentialRampToValueAtTime(max(0.0002, peak), t0 + min(attack || 0.006, dur / 3));
        gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }
    // o: type, to (slides there), gain, at (seconds from now), attack, bus, cut (a low pass)
    function tone(freq, dur, o) {
        if (!wake()) return;
        o = o || {};
        try {
            const t0 = o.when || ac.currentTime + (o.at || 0);
            const osc = ac.createOscillator(), g = ac.createGain();
            osc.type = o.type || 'square';
            osc.frequency.setValueAtTime(max(1, freq), t0);
            if (o.to) osc.frequency.exponentialRampToValueAtTime(max(1, o.to), t0 + dur);
            shape(g.gain, t0, dur, o.gain || 0.04, o.attack);
            let last = osc;
            if (o.cut) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; osc.connect(f); last = f; }
            last.connect(g); g.connect(o.bus || fxBus);
            osc.start(t0); osc.stop(t0 + dur + 0.03);
        } catch (e) { }
    }
    // static through a filter: thuds, whooshes, hats. o: type, from, to, q, gain, at, bus
    function hiss(dur, o) {
        if (!wake()) return;
        o = o || {};
        try {
            const t0 = o.when || ac.currentTime + (o.at || 0);
            const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
            src.buffer = staticBuf; src.loop = true;
            f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.8;
            f.frequency.setValueAtTime(o.from || 900, t0);
            if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
            shape(g.gain, t0, dur, o.gain || 0.05, o.attack);
            src.connect(f); f.connect(g); g.connect(o.bus || fxBus);
            src.start(t0, random() * 0.8); src.stop(t0 + dur + 0.03);
        } catch (e) { }
    }
    // the shortest gap between two of the same noise, in milliseconds
    const lastAt = {};
    const every = (name, ms, fn) => (...a) => { const t = performance.now(); if (t - (lastAt[name] || -1e9) < ms) return; lastAt[name] = t; fn(...a); };
    const run = (notes, gap, dur, o) => notes.forEach((f, i) => tone(f, dur, Object.assign({}, o, { at: i * gap })));

    const CAST = {
        fire: () => { hiss(0.34, { from: 500, to: 2600, gain: 0.09 }); tone(160, 0.28, { type: 'sawtooth', to: 70, gain: 0.05, cut: 900 }); },
        ice: () => { run([1568, 2093, 2637], 0.035, 0.16, { type: 'triangle', gain: 0.035 }); hiss(0.2, { type: 'highpass', from: 5000, gain: 0.03 }); },
        storm: () => { hiss(0.16, { type: 'bandpass', from: 3800, to: 700, q: 2, gain: 0.12 }); tone(1900, 0.13, { type: 'sawtooth', to: 120, gain: 0.04 }); },
        arcane: () => { tone(420, 0.24, { type: 'triangle', to: 1260, gain: 0.05 }); tone(630, 0.24, { type: 'sine', to: 1890, gain: 0.03, at: 0.03 }); },
        nature: () => run([392, 494, 587, 784], 0.05, 0.22, { type: 'sine', gain: 0.045 }),
        shadow: () => { tone(220, 0.42, { type: 'sawtooth', to: 55, gain: 0.05, cut: 700 }); hiss(0.4, { from: 300, to: 1200, gain: 0.05 }); }
    };
    const SFX = {
        bolt: every('bolt', 60, () => { tone(1100 + random() * 200, 0.06, { to: 480, gain: 0.014 }); hiss(0.03, { type: 'highpass', from: 4000, gain: 0.012 }); }),
        cast: el => (CAST[el] || CAST.arcane)(),
        hit: every('hit', 45, big => { hiss(0.05, { type: 'bandpass', from: big ? 900 : 1700, q: 1.2, gain: big ? 0.09 : 0.045 }); tone(big ? 130 : 210, 0.07, { to: 70, gain: big ? 0.06 : 0.025 }); }),
        crit: every('crit', 80, () => { tone(1480, 0.09, { type: 'triangle', to: 2200, gain: 0.05 }); hiss(0.08, { type: 'bandpass', from: 2400, q: 1.5, gain: 0.09 }); }),
        guard: every('guard', 90, () => { tone(2300, 0.12, { type: 'triangle', to: 1900, gain: 0.03 }); tone(3100, 0.08, { type: 'triangle', gain: 0.02 }); }),
        hurt: every('hurt', 120, () => { tone(150, 0.2, { type: 'sawtooth', to: 55, gain: 0.07, cut: 900 }); hiss(0.12, { from: 700, to: 200, gain: 0.1 }); }),
        die: every('die', 55, big => { hiss(big ? 0.4 : 0.16, { from: big ? 900 : 1500, to: 180, gain: big ? 0.14 : 0.07 }); tone(big ? 190 : 360 + random() * 120, big ? 0.35 : 0.14, { to: big ? 40 : 80, gain: 0.03 }); }),
        boom: every('boom', 90, () => { hiss(0.5, { from: 700, to: 70, gain: 0.2 }); tone(95, 0.4, { type: 'sine', to: 32, gain: 0.16 }); }),
        dash: every('dash', 150, () => hiss(0.18, { type: 'bandpass', from: 500, to: 2400, q: 1, gain: 0.06 })),
        ready: every('ready', 120, () => tone(1320, 0.07, { type: 'triangle', to: 1760, gain: 0.022 })),
        wake: () => { tone(196, 0.3, { type: 'sawtooth', to: 233, gain: 0.05, cut: 1200 }); tone(277, 0.4, { type: 'sawtooth', gain: 0.045, at: 0.14, cut: 1400 }); },
        warn: every('warn', 220, () => tone(740, 0.12, { type: 'square', to: 620, gain: 0.018 })),
        level: () => run([523, 659, 784, 1046], 0.07, 0.16, { gain: 0.04 }),
        pick: () => { run([784, 1175], 0.06, 0.14, { type: 'triangle', gain: 0.05 }); },
        down: () => { tone(300, 0.7, { type: 'sawtooth', to: 48, gain: 0.07, cut: 1000 }); hiss(0.5, { from: 500, to: 90, gain: 0.1 }); },
        up: () => run([330, 440, 554, 659], 0.06, 0.18, { type: 'triangle', gain: 0.05 }),
        gate: () => { hiss(0.7, { type: 'bandpass', from: 260, to: 120, q: 3, gain: 0.22 }); run([220, 330, 440], 0.09, 0.26, { type: 'triangle', gain: 0.05 }); },
        chest: () => { hiss(0.12, { from: 900, to: 300, gain: 0.08 }); run([523, 659, 784, 988, 1318], 0.06, 0.2, { type: 'triangle', gain: 0.045 }); },
        shrine: () => [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.7, { type: 'sine', at: i * 0.09, gain: 0.045, attack: 0.05 })),
        boss: () => { tone(55, 1.6, { type: 'sawtooth', gain: 0.14, cut: 420, attack: 0.1 }); tone(58, 1.6, { type: 'sawtooth', gain: 0.12, cut: 420, attack: 0.1 }); hiss(1.2, { from: 120, to: 900, gain: 0.12, attack: 0.3 }); },
        phase: () => { tone(110, 0.8, { type: 'sawtooth', to: 220, gain: 0.09, cut: 1100 }); hiss(0.6, { from: 300, to: 3000, gain: 0.12 }); },
        fizzle: () => { tone(220, 0.16, { type: 'sawtooth', to: 90, gain: 0.035 }); hiss(0.14, { from: 1200, to: 300, gain: 0.03 }); },
        win: () => { run([523, 659, 784, 1046, 1318], 0.11, 0.3, { gain: 0.05 }); run([262, 330, 392, 523, 659], 0.11, 0.34, { type: 'triangle', gain: 0.05 }); },
        lose: () => run([392, 330, 262, 196], 0.2, 0.4, { type: 'sawtooth', gain: 0.05, cut: 900 }),
        tick: () => tone(880, 0.06, { gain: 0.03 })
    };

    // ---------------------------------------------------------------
    // the music. Notes are semitones from the root; null is a rest
    // ---------------------------------------------------------------
    const _ = null;
    const SONGS = {
        // the bin: a slouch in a minor key
        bin: {
            bpm: 104, root: 45, chords: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-2, 2, 5]],
            bass: [0, _, _, 0, _, _, 0, _, 0, _, _, 3, _, _, 5, _],
            arp: [0, 1, 2, 1, 0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1],
            lead: [12, _, _, 15, _, 14, _, 12, _, _, 10, _, 7, _, _, _], lead2: [12, _, _, 15, _, 17, _, 19, _, _, 15, _, 14, _, 12, _]
        },
        // the registry: a procession, with a harpsichord nobody asked for
        registry: {
            bpm: 116, root: 43, chords: [[0, 3, 7], [-4, 0, 3], [-5, -2, 2], [-1, 2, 7]],
            bass: [0, _, 0, _, 7, _, 0, _, 0, _, 0, _, 7, _, 5, _],
            arp: [0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2],
            lead: [19, _, 17, 15, _, _, 14, _, 15, _, 12, _, _, _, 14, _], lead2: [24, _, 22, 20, _, _, 19, _, 20, _, 17, _, 15, _, 14, _]
        },
        // the blue screen: something is wrong and it is getting faster
        bsod: {
            bpm: 132, root: 40, chords: [[0, 3, 6], [0, 3, 6], [1, 4, 8], [-1, 3, 6]],
            bass: [0, 0, _, 0, _, 0, 1, _, 0, 0, _, 0, _, 6, 5, 1],
            arp: [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 2, 1, 0, 1],
            lead: [12, _, 13, _, 12, _, _, 18, _, 17, _, 13, _, 12, _, _], lead2: [24, _, 23, _, 24, _, 18, _, 19, _, 18, _, 13, _, 12, 13]
        }
    };
    const hz = n => 440 * pow(2, (n - 69) / 12);
    const M = { song: null, timer: null, next: 0, step: 0, level: 0, want: 0, on: true };
    function playStep(song, n, t) {
        const i = n % 16, bar = (n >> 4) % 4, chord = song.chords[bar], lv = M.level, s = 60 / song.bpm / 4, B = musicBus;
        // the pad, all the time
        if (i === 0) chord.forEach(c => tone(hz(song.root + 12 + c), s * 16, { type: 'sawtooth', gain: lv ? 0.014 : 0.02, attack: 0.4, cut: lv > 1 ? 900 : 520, bus: B, when: t }));
        // the bass: every bar once it is a fight, a bar in two while you walk
        const b = song.bass[i];
        if (b !== null && (lv > 0 || (bar % 2 === 0 && i % 4 === 0))) tone(hz(song.root - 12 + chord[0] + (b % 12)), s * 1.7, { type: 'square', gain: 0.055, cut: lv > 1 ? 700 : 420, bus: B, when: t });
        if (lv > 0 || i % 4 === 0) tone(hz(song.root + 24 + chord[song.arp[i]]), s * 1.4, { type: 'triangle', gain: lv ? 0.026 : 0.018, bus: B, when: t });
        // drums from a fight up
        if (lv > 0) {
            const kick = lv > 1 ? i % 4 === 0 || i === 14 : i === 0 || i === 8 || i === 10;
            if (kick) tone(130, 0.16, { type: 'sine', to: 38, gain: 0.15, bus: B, when: t });
            if (i === 4 || i === 12) hiss(0.13, { type: 'bandpass', from: 1800, q: 0.7, gain: 0.09, bus: B, when: t });
            if (i % 2 === 0 || lv > 2) hiss(0.035, { type: 'highpass', from: 7000, gain: i % 4 === 2 ? 0.035 : 0.02, bus: B, when: t });
        }
        // a tune for the boss, and the other tune when it is losing
        if (lv > 1) { const l = (lv > 2 || bar > 1 ? song.lead2 : song.lead)[i]; if (l !== null) tone(hz(song.root + 12 + l), s * 2.2, { type: 'square', gain: 0.026, cut: 2600, bus: B, when: t }); }
    }
    const sitePlaying = () => { const a = document.getElementById('audio-player'); return !!(a && !a.paused && !a.ended); };
    function pump() {
        if (!M.song) return;
        const quiet = !M.on || !soundOn() || sitePlaying() || document.hidden;
        if (!ac && quiet) return;
        if (!wake()) { if (musicBus) musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.1); return; }
        musicBus.gain.setTargetAtTime(quiet ? 0 : 0.62, ac.currentTime, 0.25);
        if (quiet) { M.next = 0; return; }
        const now = ac.currentTime;
        if (M.next < now) { M.next = now + 0.06; }
        while (M.next < now + 0.3) {
            // the layers only change at the start of a bar, so a fight comes in on the beat
            if (M.step % 16 === 0) M.level = M.want;
            playStep(M.song, M.step, M.next);
            M.step++;
            M.next += 60 / (M.song.bpm * (M.level > 2 ? 1.08 : 1)) / 4;
        }
    }
    const MUSIC = {
        start(id, on) { MUSIC.stop(); M.song = SONGS[id] || SONGS.bin; M.step = 0; M.next = 0; M.level = M.want = 0; M.on = on !== false; M.timer = setInterval(pump, 90); },
        stop() { clearInterval(M.timer); M.timer = null; M.song = null; if (ac && musicBus) musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.08); },
        // 0 walking about, 1 a fight, 2 the boss, 3 the boss when it is losing
        level(n) { M.want = n; },
        enable(on) { M.on = on; },
        state: () => ({ song: M.song ? Object.keys(SONGS).find(k => SONGS[k] === M.song) : null, level: M.want, on: M.on, step: M.step })
    };

    window.DZ_AUDIO = { SFX, MUSIC, SONGS };
})();

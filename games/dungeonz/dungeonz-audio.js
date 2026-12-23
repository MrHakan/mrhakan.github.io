// ===================================================================
// DUNGEONZ 98 — the noise
//
// Two halves, both made out of games/ps1/ps1-audio.js, with no file to download:
//
//   the effects   a hit is a thud and a click, not one beep. Each has a shortest gap
//                 between two of itself, because forty bitrot dying together was a wall
//                 of square waves
//   the music     a loop to a dungeon. Walking about, a fight, the boss, and the boss
//                 when it is losing are its four layers
// ===================================================================
(function () {
    'use strict';

    const A = window.PS1_AUDIO;
    if (!A) return;
    const { random } = Math;
    const { tone, hiss, every, run, CAST } = A;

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
    // the songs. Notes are semitones from the root; null is a rest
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

    window.DZ_AUDIO = { SFX, MUSIC: A.music(SONGS), SONGS };
})();

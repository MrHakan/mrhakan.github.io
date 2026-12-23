// ===================================================================
// WIZARDZ 98 — the noise
//
// Two halves, both made out of games/ps1/ps1-audio.js, with no file to download:
//
//   the effects   a spell sounds like its element leaving the staff, and again, lower,
//                 when it arrives. What is far away is quieter
//   the music     a loop to a map. Its four layers are: nobody has seen anybody, a fight,
//                 the round that decides it or the fog closing, and somebody nearly down
// ===================================================================
(function () {
    'use strict';

    const A = window.PS1_AUDIO;
    if (!A) return;
    const { random, max, min } = Math;
    const { tone, hiss, every, run, CAST } = A;

    // k is how near it was, 0..1. Quieter than a tenth is not worth an oscillator
    const near = fn => (k, ...a) => { const v = k === undefined ? 1 : min(1, max(0, k)); if (v > 0.1) fn(v, ...a); };
    const LAND = {
        fire: v => { hiss(0.45, { from: 900, to: 90, gain: 0.17 * v }); tone(110, 0.32, { type: 'sine', to: 36, gain: 0.14 * v }); },
        ice: v => { hiss(0.22, { type: 'highpass', from: 3200, gain: 0.07 * v }); run([2093, 1568, 1175], 0.03, 0.12, { type: 'triangle', gain: 0.035 * v }); },
        storm: v => { hiss(0.3, { type: 'bandpass', from: 2600, to: 300, q: 1.2, gain: 0.17 * v }); tone(90, 0.3, { type: 'sawtooth', to: 40, gain: 0.07 * v, cut: 600 }); },
        arcane: v => { tone(880, 0.3, { type: 'triangle', to: 110, gain: 0.07 * v }); hiss(0.2, { from: 1400, to: 200, gain: 0.08 * v }); },
        nature: v => { hiss(0.28, { type: 'bandpass', from: 700, to: 240, q: 1.4, gain: 0.13 * v }); tone(196, 0.22, { type: 'triangle', to: 98, gain: 0.06 * v }); },
        shadow: v => { tone(130, 0.5, { type: 'sawtooth', to: 38, gain: 0.09 * v, cut: 500 }); hiss(0.4, { from: 240, to: 900, gain: 0.07 * v }); }
    };

    const SFX = {
        cast: el => (CAST[el] || CAST.arcane)(),
        theirs: every('theirs', 90, near(v => tone(420, 0.12, { type: 'triangle', to: 560, gain: 0.022 * v }))),
        zap: every('zap', 60, () => { tone(1100 + random() * 200, 0.06, { to: 480, gain: 0.014 }); hiss(0.03, { type: 'highpass', from: 4000, gain: 0.012 }); }),
        fire: every('fire', 50, near((v, el) => {
            hiss(0.12, { type: 'bandpass', from: 2400, to: 700, q: 1, gain: 0.08 * v });
            tone(el === 'ice' ? 980 : el === 'shadow' ? 240 : 620, 0.13, { type: el === 'nature' || el === 'arcane' ? 'triangle' : 'sawtooth', to: 150, gain: 0.04 * v, cut: 2400 });
        })),
        land: every('land', 70, near((v, el) => (LAND[el] || LAND.arcane)(v))),
        beam: every('beam', 90, near(v => { hiss(0.2, { type: 'bandpass', from: 3600, to: 900, q: 2, gain: 0.12 * v }); tone(1500, 0.18, { type: 'sawtooth', to: 200, gain: 0.04 * v }); })),
        warn: every('warn', 200, near(v => tone(740, 0.14, { to: 620, gain: 0.022 * v }))),
        hit: every('hit', 45, big => { hiss(0.05, { type: 'bandpass', from: big ? 1000 : 1800, q: 1.2, gain: big ? 0.1 : 0.05 }); tone(big ? 150 : 230, 0.08, { to: 70, gain: big ? 0.06 : 0.028 }); }),
        hurt: every('hurt', 120, () => { tone(150, 0.2, { type: 'sawtooth', to: 55, gain: 0.07, cut: 900 }); hiss(0.12, { from: 700, to: 200, gain: 0.1 }); }),
        ward: every('ward', 90, () => { tone(700, 0.24, { type: 'sine', to: 980, gain: 0.045 }); tone(1050, 0.24, { type: 'sine', to: 1470, gain: 0.025, at: 0.04 }); }),
        guard: every('guard', 90, () => { tone(2300, 0.12, { type: 'triangle', to: 1900, gain: 0.03 }); tone(3100, 0.08, { type: 'triangle', gain: 0.02 }); }),
        mirror: () => { tone(2600, 0.2, { type: 'triangle', to: 1300, gain: 0.04 }); tone(1300, 0.22, { type: 'triangle', to: 2600, gain: 0.03, at: 0.05 }); },
        blink: every('blink', 90, near(v => { tone(300, 0.14, { type: 'sine', to: 1700, gain: 0.05 * v }); hiss(0.16, { type: 'highpass', from: 2600, gain: 0.03 * v }); })),
        dash: every('dash', 150, near(v => hiss(0.18, { type: 'bandpass', from: 500, to: 2400, q: 1, gain: 0.06 * v }))),
        step: every('step', 140, () => hiss(0.04, { type: 'bandpass', from: 320 + random() * 160, q: 1.5, gain: 0.022 })),
        jump: every('jump', 120, () => hiss(0.1, { type: 'bandpass', from: 380, to: 900, q: 1, gain: 0.03 })),
        ready: every('ready', 120, () => tone(1320, 0.07, { type: 'triangle', to: 1760, gain: 0.022 })),
        pick: () => run([784, 1175], 0.06, 0.14, { type: 'triangle', gain: 0.05 }),
        fizzle: () => { tone(220, 0.16, { type: 'sawtooth', to: 90, gain: 0.035 }); hiss(0.14, { from: 1200, to: 300, gain: 0.03 }); },
        kill: () => { hiss(0.3, { from: 1100, to: 160, gain: 0.12 }); run([659, 988, 1319], 0.06, 0.18, { type: 'triangle', gain: 0.05 }); },
        ko: near(v => { tone(300, 0.6, { type: 'sawtooth', to: 48, gain: 0.07 * v, cut: 1000 }); hiss(0.45, { from: 500, to: 90, gain: 0.1 * v }); }),
        back: () => run([330, 440, 554, 659], 0.05, 0.16, { type: 'triangle', gain: 0.04 }),
        heart: every('heart', 500, () => { tone(62, 0.14, { type: 'sine', to: 40, gain: 0.16 }); tone(58, 0.16, { type: 'sine', to: 36, gain: 0.12, at: 0.18 }); }),
        fog: () => { tone(98, 1.4, { type: 'sawtooth', to: 73, gain: 0.08, cut: 420, attack: 0.2 }); hiss(1.3, { from: 200, to: 800, gain: 0.08, attack: 0.4 }); },
        go: () => { tone(523, 0.4, { gain: 0.045, cut: 3000 }); tone(784, 0.4, { gain: 0.04, cut: 3000 }); hiss(0.25, { from: 600, to: 2600, gain: 0.08 }); },
        win: () => { run([523, 659, 784, 1046, 1318], 0.11, 0.3, { gain: 0.05 }); run([262, 330, 392, 523, 659], 0.11, 0.34, { type: 'triangle', gain: 0.05 }); },
        lose: () => run([392, 330, 262, 196], 0.2, 0.4, { type: 'sawtooth', gain: 0.05, cut: 900 }),
        react: every('react', 120, () => { hiss(0.25, { type: 'highpass', from: 1800, gain: 0.08 }); run([988, 1480], 0.05, 0.16, { gain: 0.035, cut: 4000 }); }),
        tick: () => tone(880, 0.06, { gain: 0.03 })
    };

    // ---------------------------------------------------------------
    // the songs. Notes are semitones from the root; null is a rest
    // ---------------------------------------------------------------
    const _ = null;
    const SONGS = {
        // the temple: a hymn, to whatever is on the altar
        temple: {
            bpm: 112, root: 45, chords: [[0, 3, 7], [-2, 2, 5], [-4, 0, 3], [-5, -1, 2]],
            bass: [0, _, _, 0, _, _, 7, _, 0, _, _, 0, _, 7, 5, _],
            arp: [0, 1, 2, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1],
            lead: [12, _, _, 14, 15, _, _, 14, 12, _, 7, _, 10, _, _, _], lead2: [19, _, 17, 15, _, _, 14, 15, 17, _, 15, 14, 12, _, 11, _]
        },
        // the bin: it swaggers, for a hole in the ground
        bin: {
            bpm: 100, root: 43, chords: [[0, 3, 7], [0, 3, 7], [5, 8, 12], [-2, 2, 5]],
            bass: [0, _, _, 3, _, _, 5, _, 0, _, 0, _, 6, 5, 3, _],
            arp: [0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1],
            lead: [12, _, 15, _, _, 17, _, 18, 17, _, 15, _, 12, _, _, _], lead2: [24, _, _, 22, _, 19, _, 18, 17, _, 15, _, 17, _, 12, _]
        },
        // defrag: a sequencer somebody left running over the weekend
        defrag: {
            bpm: 128, root: 41, chords: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]],
            bass: [0, _, 0, 0, _, 0, _, 0, 0, _, 0, 0, _, 0, 7, _],
            arp: [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 1],
            lead: [19, _, _, 19, _, _, 17, _, 15, _, _, 15, _, _, 14, _], lead2: [24, _, 22, _, 19, _, 22, _, 24, _, 26, _, 27, _, 26, 22]
        },
        // the long wire: a western, by people who had only seen the poster
        wire: {
            bpm: 120, root: 40, chords: [[0, 3, 7], [-2, 2, 5], [0, 3, 7], [-5, -1, 2]],
            bass: [0, _, _, _, 7, _, _, _, 0, _, _, _, 7, _, 5, _],
            arp: [2, _, 1, 2, 2, _, 1, 2, 2, _, 1, 2, 2, _, 1, 2].map(v => v === _ ? 0 : v),
            lead: [12, _, 17, 12, 17, _, _, _, _, _, 15, _, 12, _, _, _], lead2: [19, _, 24, 19, 24, _, _, _, 22, _, 19, _, 17, _, 15, _]
        },
        // minesweeper: cheerful, in the way of somebody about to click on the wrong one
        mines: {
            bpm: 116, root: 48, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [-5, -1, 2]],
            bass: [0, _, _, 0, _, 0, _, _, 0, _, 7, _, _, 5, 4, _],
            arp: [0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2],
            lead: [12, _, _, 16, _, 19, _, _, 17, _, 16, _, 14, _, _, _], lead2: [24, _, 23, 21, _, 19, _, 16, 17, _, 19, _, 14, _, 11, _]
        }
    };

    window.WZ_AUDIO = { SFX, MUSIC: A.music(SONGS), SONGS };
})();

// Runs the sets of js/music-scenes.js from the song itself: the measured beat,
// a camera that takes a new shot for every part, and the change between parts.
//
// All of it is worked out from the song position, never counted up frame by frame,
// so a seek, a pause or a hidden tab lands on the right moment.
(function () {
    'use strict';
    const clamp = (v, lo = 0, hi = 1) => v < lo ? lo : v > hi ? hi : v;
    const mix = (a, b, f) => a + (b - a) * f;
    const smooth = f => { f = clamp(f); return f * f * (3 - 2 * f); };
    const frac = v => v - Math.floor(v);
    const rgba = (hex, alpha) => {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${alpha})`;
    };

    // Where the camera goes: the centrepiece first, then what else is worth a
    // closer look, as [x, y, zoom] on the 1440 x 900 artboard. Zooming about a
    // point on the artboard can never show its edge.
    const shots = {
        space: [[975, 380, 1.1], [900, 760, 1.12], [1080, 220, 1.12]],
        rain: [[1004, 520, 1.12], [1004, 230, 1.14], [1120, 700, 1.12]],
        candy: [[1010, 430, 1.05], [1010, 170, 1.08], [1010, 620, 1.08]],
        matrix: [[960, 640, 1.06], [1240, 540, 1.08], [760, 260, 1.05]],
        disco: [[1000, 560, 1.1], [1000, 240, 1.14], [800, 720, 1.12]],
        circuit: [[1010, 420, 1.1], [980, 210, 1.12], [1000, 700, 1.12]],
        comic: [[950, 400, 1.02], [930, 280, 1.05], [1200, 300, 1.04]],
        smiley: [[985, 500, 1.1], [1200, 380, 1.12], [900, 680, 1.12]],
        evolution: [[1010, 640, 1.03], [1010, 420, 1.04], [1120, 700, 1.04]],
        line: [[960, 440, 1.1], [960, 210, 1.12], [900, 660, 1.12]],
        dust: [[985, 380, 1.12], [985, 220, 1.14], [800, 640, 1.1]],
        memory: [[1000, 480, 1.1], [936, 180, 1.14], [1080, 560, 1.16]],
        metal: [[986, 420, 1.1], [986, 230, 1.12], [986, 720, 1.12]],
        flare: [[930, 520, 1.1], [1060, 370, 1.14], [900, 640, 1.12]],
        hypercam: [[800, 430, 1.05], [900, 380, 1.1], [760, 620, 1.08]],
        phantom: [[1040, 430, 1.03], [1040, 300, 1.06], [1080, 640, 1.05]],
        portal: [[964, 620, 1.1], [760, 560, 1.12], [1180, 560, 1.12]],
        winter: [[930, 520, 1.1], [1060, 260, 1.12], [860, 640, 1.14]],
        sun: [[979, 380, 1.1], [979, 620, 1.12], [979, 260, 1.14]],
        eastern: [[930, 520, 1.02], [900, 620, 1.04], [760, 420, 1.03]],
        retro: [[1010, 640, 1.04], [1010, 700, 1.07], [1010, 600, 1.05]],
        karaoke: [[1080, 420, 1.08], [1150, 330, 1.14], [820, 380, 1.12]],
        ultrachurch: [[1020, 420, 1.1], [1020, 200, 1.14], [1020, 640, 1.12]],
        lanewar: [[1010, 60, 1.01], [1180, 60, 1.03], [800, 60, 1.03]],
        villain: [[960, 430, 1.07], [960, 300, 1.12], [900, 620, 1.1]],
        incursion: [[985, 415, 1.05], [985, 415, 1.1], [940, 340, 1.08]]
    };
    const wide = [900, 450, 1];
    // sets that already shake and flash at their own moment in the song, and those
    // with lettering at the edge of the picture
    const calm = { incursion: 0.35, hypercam: 0.6, comic: 0.4, evolution: 0.4, eastern: 0.4, retro: 0.5, lanewar: 0.3, phantom: 0.5 };
    // a better still than a little way into the loudest part
    const still = { incursion: 96 };

    // cue.b holds the time of every sixteenth beat plus the last one, cue.n the
    // number of beats, cue.o the first beat of a bar, cue.s the parts as
    // [start, energy, bass]
    function beatAt(cue, at) {
        if (!cue) return { beat: at * 2, period: 0.5 };
        const b = cue.b, last = b.length - 1;
        let lo = 0, hi = last;
        while (hi - lo > 1) { const mid = lo + hi >> 1; if (b[mid] <= at) lo = mid; else hi = mid; }
        const from = lo * 16, to = lo + 1 === last ? cue.n - 1 : from + 16;
        const period = (b[lo + 1] - b[lo]) / (to - from);
        return { beat: from + (at - b[lo]) / period, period };
    }
    function songAt(id, at) {
        const cue = window.MusicCues && window.MusicCues[id];
        const { beat, period } = beatAt(cue, at), parts = cue ? cue.s : [[0, 0.6, 0.6]];
        let part = parts.length - 1;
        while (part > 0 && parts[part][0] > at) part--;
        const here = parts[part], before = parts[part - 1] || here, after = parts[part + 1];
        const into = at - here[0], left = after ? after[0] - at : Infinity;
        const rise = here[1] - before[1], coming = after ? after[1] - here[1] : 0;
        return {
            // counted from the first beat of a bar, and never below zero
            beat: beat - (cue ? cue.o : 0) + 32, period, part, into, left,
            hit: Math.exp(-frac(beat) * period * 8),
            level: mix(before[1], here[1], smooth(into / 1.2)),
            low: mix(before[2], here[2], smooth(into / 0.6)),
            // one on the moment the song opens up, gone about three seconds later
            drop: rise >= 0.1 ? Math.exp(-into * 1.1) * clamp(0.5 + rise * 1.5) : 0,
            // climbs over the last eight seconds before that moment
            build: coming >= 0.1 ? smooth(1 - left / 8) : 0,
            hush: rise <= -0.15 ? Math.exp(-into * 0.8) * smooth(into / 0.4) : 0
        };
    }
    // the still for a song that is not playing
    function poster(id, mode) {
        const cue = window.MusicCues && window.MusicCues[id];
        if (still[mode]) return still[mode];
        if (!cue) return 8;
        const n = cue.s.reduce((best, part, i) => part[1] > cue.s[best][1] ? i : best, 0), from = cue.s[n][0];
        return from + Math.min(9.3, ((cue.s[n + 1] || [cue.b[cue.b.length - 1]])[0] - from) * 0.6);
    }

    // the shot of one part: quiet ones stand back, loud ones go in
    function shot(mode, part, level) {
        const list = shots[mode] || [wide], to = part % 4 === 0 ? wide : list[(part - 1) % 4 % list.length];
        const near = 0.45 + 0.55 * clamp(level);
        return [to[0], to[1], 1 + (to[2] - 1) * near];
    }
    function camera(mode, song, at) {
        const from = shot(mode, Math.max(0, song.part - 1), song.level), to = shot(mode, song.part, song.level);
        // two beats to get there, and then it keeps creeping in
        const f = song.part ? smooth(song.into / (song.period * 2)) : 1, force = calm[mode] || 1;
        const creep = 0.035 * force * (1 - Math.exp(-song.into / 14));
        const zoom = mix(from[2], to[2], f) + creep * f +
            force * (0.05 * song.build + 0.07 * song.drop + 0.012 * song.hit * song.level);
        const shake = force * 9 * song.drop * song.drop;
        return {
            x: mix(from[0], to[0], f) + 26 * Math.sin(at * 0.11), y: mix(from[1], to[1], f) + 14 * Math.sin(at * 0.083 + 1),
            // a shake needs that much picture to spare outside the frame
            zoom: Math.max(zoom, 1 + shake / 200), dx: shake * Math.sin(at * 53), dy: shake * Math.sin(at * 67) * 0.7
        };
    }

    function render(g, state) {
        if (!window.MusicScenes) return;
        const at = state.at || 0, song = songAt(state.id, at), force = calm[state.mode] || 1, [a, , c] = state.colors;
        // The cues know when a beat lands, the speakers how hard it is. Without
        // live samples the measured loudness of the part stands in for them.
        const kick = song.hit * song.level;
        const low = state.live ? clamp(state.low * (0.72 + 0.5 * song.hit)) : song.low * (0.45 + 0.5 * song.hit);
        const high = state.live ? state.high : 0.35 * song.level;
        // the set's own clock leans into every beat instead of running flat
        const lean = Math.sin(frac(song.beat) * Math.PI * 2) * 0.1 * song.period * song.level;
        const cam = state.still ? null : camera(state.mode, song, at);
        g.save();
        if (cam) {
            g.translate(cam.x + cam.dx, cam.y + cam.dy); g.scale(cam.zoom, cam.zoom); g.translate(-cam.x, -cam.y);
        }
        window.MusicScenes.render(g, {
            mode: state.mode, time: Math.max(0, at + lean) * state.speed, at, duration: state.duration, low, high,
            colors: state.colors, beat: song.beat, period: song.period
        });
        g.restore();
        if (!cam) return;
        // before it opens up the edges close in; when it does, light runs across
        const dark = 0.34 * song.build + 0.4 * song.hush;
        if (dark > 0.01) {
            const edge = g.createRadialGradient(cam.x, cam.y, 260, cam.x, cam.y, 900);
            edge.addColorStop(0, `rgba(3,4,10,${dark * 0.25 * song.hush})`); edge.addColorStop(1, `rgba(3,4,10,${dark})`);
            g.fillStyle = edge; g.fillRect(0, 0, 1440, 900);
        }
        g.save(); g.globalCompositeOperation = 'lighter';
        if (song.drop > 0.02) { g.fillStyle = rgba(c, 0.2 * force * song.drop * song.drop); g.fillRect(0, 0, 1440, 900); }
        const sweep = song.part ? song.into / (song.period * 3) : 1;
        if (sweep < 1) {
            const x = mix(-500, 1700, smooth(sweep)), bar = g.createLinearGradient(x, 0, x + 420, 160);
            bar.addColorStop(0, rgba(a, 0)); bar.addColorStop(0.5, rgba(c, 0.22 * Math.sin(sweep * Math.PI))); bar.addColorStop(1, rgba(a, 0));
            g.fillStyle = bar; g.fillRect(0, 0, 1440, 900);
        }
        if (kick > 0.05) {
            const floor = g.createLinearGradient(0, 640, 0, 900);
            floor.addColorStop(0, rgba(a, 0)); floor.addColorStop(1, rgba(a, 0.1 * kick * force));
            g.fillStyle = floor; g.fillRect(0, 640, 1440, 260);
        }
        g.restore();
    }
    window.MusicLive = { render, songAt, camera, poster, focus: mode => (shots[mode] || [wide])[0][0] };
})();

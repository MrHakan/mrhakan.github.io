// ===================================================================
// the lounge, flat: the same table drawn in 2d for a browser without webgl
//
// It answers to everything casino-3d.js does (sync, play, mood, where...),
// so a game never knows which one it got. The view is from above and a
// little behind the player's chair; the four regulars are portraits drawn
// in code at their seats: the cap and the moustache, the crt and its face,
// the bun and the glasses, the pompadour and the gold jacket.
// ===================================================================
(function (root) {
    'use strict';
    const { PI, sin, cos, min, max, abs, floor } = Math;
    const TAU = PI * 2;
    const SUITS = ['\u2663', '\u2666', '\u2665', '\u2660'];
    const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
    const CHIP_COL = [[1000, '#e8c23a'], [500, '#7b3fb0'], [100, '#1d1d1d'], [25, '#1f8a3b'], [5, '#c2272d'], [1, '#f2f0ea']];

    function createStage(cv, opts) {
        opts = opts || {};
        const game = opts.game === 'twentyone' ? 'twentyone' : 'poker';
        const g = cv.getContext('2d');
        let W = 1, H = 1, dpr = 1, seatsN = game === 'poker' ? 6 : 5, me = 0;
        let model = { cards: {}, chips: {}, seats: [] };
        const people = {};          // seat -> {key, clip, since, until, mood, moodUntil}
        const cards = new Map();    // id -> {code, x, y, tx, ty, t0, from}
        let highlights = [], clock = 0, last = performance.now(), paused = false, focus = null, raf = 0, frames = 0;
        const perf = { acc: 0, n: 0, ms: 0, fps: 0 };
        let onSound = null;

        function resize() {
            const r = cv.parentElement ? cv.parentElement.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
            dpr = min(2, devicePixelRatio || 1);
            W = max(1, floor(r.width)); H = max(1, floor(r.height));
            cv.width = W * dpr; cv.height = H * dpr;
        }
        resize();
        // the table's ellipse, in screen space
        const T = () => {
            const portrait = W / H < 0.8;
            return { cx: W / 2, cy: game === 'poker' ? H * (portrait ? 0.45 : 0.47) : H * 0.3, rx: W * (portrait ? 0.44 : 0.36), ry: H * (portrait ? 0.27 : 0.3) };
        };
        function seatXY(i) {
            const t = T();
            if (game === 'poker') {
                const k = (i - me + seatsN) % seatsN, a = PI / 2 + k / seatsN * TAU;
                return { x: t.cx + cos(a) * t.rx * 1.12, y: t.cy + sin(a) * t.ry * 1.18, a };
            }
            const a = PI * (0.82 - i * 0.16);
            return { x: t.cx + cos(a) * t.rx * 1.15, y: t.cy + sin(a) * t.ry * 2.0, a };
        }
        function anchor(name) {
            const t = T();
            const m = /^seat(\d+)\.(\w+?)(\d*)$/.exec(name);
            if (m) {
                const i = +m[1], what = m[2], k = m[3] ? +m[3] : 0, s = seatXY(i);
                const toC = { x: t.cx - s.x, y: t.cy - s.y };
                const at = f => ({ x: s.x + toC.x * f, y: s.y + toC.y * f });
                if (what === 'head') return { x: s.x, y: s.y - 30 };
                if (what === 'hole') return at(0.3);
                if (what === 'hand') { const p = at(0.35); return { x: p.x + k * 46 * scale() - ((model.handsOf && model.handsOf[i] || 1) - 1) * 23 * scale(), y: p.y }; }
                if (what === 'bet') { const p = at(game === 'poker' ? 0.5 : 0.18); return { x: p.x + k * 30, y: p.y }; }
                if (what === 'stack') return at(0.08);
                if (what === 'button') return at(0.42);
                if (what === 'plate') return { x: s.x, y: s.y + 38 };
            }
            if (name === 'board') return { x: t.cx, y: t.cy };
            if (name === 'pot') return { x: t.cx, y: t.cy - t.ry * 0.45 };
            if (name === 'deck' || name === 'shoe') return { x: t.cx + t.rx * 0.55, y: t.cy - t.ry * 0.5 };
            if (name === 'dealer') return { x: t.cx, y: t.cy - t.ry * 0.35 };
            if (name === 'house' || name === 'tray') return { x: t.cx, y: t.cy - t.ry * 0.75 };
            if (name === 'discard') return { x: t.cx - t.rx * 0.55, y: t.cy - t.ry * 0.5 };
            return null;
        }
        const scale = () => clamp(min(W, H) / 520, 0.7, 1.5);
        function cardXY(anchorName, k, n) {
            const a = anchor(anchorName);
            if (!a) return null;
            const cw = 38 * scale();
            if (anchorName === 'board' || anchorName === 'dealer') return { x: a.x + (k - (n - 1) / 2) * (cw + 5), y: a.y };
            if (/\.hand/.test(anchorName)) return { x: a.x + k * cw * 0.32, y: a.y - k * cw * 0.3 };
            return { x: a.x + (k - (n - 1) / 2) * cw * 0.7, y: a.y };
        }

        function sync(m) {
            m = m || {};
            if (Array.isArray(m.seats)) {
                if (m.seats.length !== seatsN || (m.me !== undefined && m.me !== me)) { seatsN = m.seats.length; me = m.me || 0; }
                m.seats.forEach((key, i) => {
                    if (!key || i === me) { delete people[i]; return; }
                    if (!people[i] || people[i].key !== key) people[i] = { key, clip: 'idle', since: clock, until: 0, mood: 'idle', moodUntil: 0 };
                });
            }
            const want = new Map();
            for (const a in m.cards || {}) (m.cards[a] || []).forEach((code, k) => want.set(a + ':' + k, { a, k, n: m.cards[a].length, code }));
            for (const id of [...cards.keys()]) if (!want.has(id)) cards.delete(id);
            let delay = 0;
            for (const [id, w] of want) {
                let c = cards.get(id);
                const to = cardXY(w.a, w.k, w.n);
                if (!to) continue;
                if (!c) {
                    const d = anchor(game === 'poker' ? 'deck' : 'shoe');
                    c = { code: w.code, x: d.x, y: d.y, from: { x: d.x, y: d.y }, t0: clock + delay, w };
                    // the board, when the game asks for it: one card at a time, slowly
                    delay += m.reveal && w.a === 'board' ? m.reveal.gap : 0.09;
                    cards.set(id, c);
                    if (onSound) onSound('deal');
                } else if (c.code !== w.code && onSound) onSound('flip');
                // a card that stays where it is, as it is, does not start over
                // (it would read as moving after every sync)
                if (!c.to || c.to.x !== to.x || c.to.y !== to.y || c.code !== w.code) {
                    c.from = { x: c.x, y: c.y };
                    c.to = to;
                    if (!c.t0 || c.t0 < clock) c.t0 = clock;
                }
                c.code = w.code; c.w = w;
            }
            if (m.focus !== undefined) focus = m.focus;
            model = Object.assign({}, m, { cards: m.cards || {}, chips: m.chips || {} });
        }
        function drawCard(x, y, code, s) {
            const w = 38 * s, h = 53 * s;
            g.save(); g.translate(x, y);
            g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-w / 2 + 2, -h / 2 + 2, w, h);
            if (code < 0) {
                g.fillStyle = '#fbfaf4'; g.fillRect(-w / 2, -h / 2, w, h);
                g.fillStyle = '#7d1420'; g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
                g.strokeStyle = 'rgba(230,180,90,.6)'; g.lineWidth = 1;
                for (let d = -h; d < w + h; d += 7) { g.beginPath(); g.moveTo(-w / 2 + d, -h / 2); g.lineTo(-w / 2 + d - h, h / 2); g.stroke(); }
                g.strokeStyle = '#e6b45a'; g.strokeRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
            } else {
                const red = (code / 13 | 0) === 1 || (code / 13 | 0) === 2;
                g.fillStyle = '#fbfaf4'; g.fillRect(-w / 2, -h / 2, w, h);
                g.strokeStyle = '#777'; g.lineWidth = 1; g.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
                g.fillStyle = red ? '#c8141e' : '#141414';
                g.font = `bold ${floor(16 * s)}px Tahoma, Arial, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top';
                g.fillText(RANKS[code % 13], -w / 2 + 3, -h / 2 + 3);
                g.font = `bold ${floor(20 * s)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillText(SUITS[code / 13 | 0], 3 * s, 7 * s);
            }
            g.restore();
        }
        function drawChips(x, y, amount, s) {
            let a = amount, col = 0;
            for (const [v, c] of CHIP_COL) {
                const n = min(8, floor(a / v));
                if (!n) continue;
                a -= floor(a / v) * v;
                for (let k = 0; k < n; k++) {
                    g.fillStyle = c; g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1;
                    g.beginPath(); g.ellipse(x + col * 15 * s - 15 * s, y - k * 3 * s, 7 * s, 4 * s, 0, 0, TAU); g.fill(); g.stroke();
                }
                col++;
            }
            g.fillStyle = '#ffffe1'; g.font = `bold ${floor(11 * s)}px Tahoma, sans-serif`; g.textAlign = 'center';
            g.fillText(String(amount), x, y + 14 * s);
        }
        // a portrait of each regular, from what they wear
        function drawPerson(i, p) {
            const s = seatXY(i), sc = scale();
            let bob = 0, tilt = 0, armsUp = false;
            const t = clock - p.since;
            if (p.until && clock > p.until) { p.clip = 'idle'; p.until = 0; }
            if (p.clip === 'talk') bob = abs(sin(t * 10)) * 2;
            if (p.clip === 'cheer' || p.clip === 'clap') { bob = abs(sin(t * 7)) * 6; armsUp = true; }
            if (p.clip === 'lose') tilt = 0.25;
            if (p.clip === 'no') tilt = sin(t * 12) * 0.2;
            if (p.clip === 'think') tilt = -0.12;
            g.save(); g.translate(s.x, s.y - bob); g.scale(sc, sc); g.rotate(tilt);
            const body = { reed: '#1f2a4a', dot98: '#e0d8bf', patron: '#17171c', crazyjoe: '#b8892a' }[p.key] || '#5a6f88';
            // the patron is broad, joe is a beanpole
            const bw = p.key === 'patron' ? 30 : p.key === 'crazyjoe' ? 18 : 26;
            g.fillStyle = body; g.beginPath(); g.ellipse(0, 22, bw, 18, 0, PI, 0); g.fill();
            if (p.key === 'crazyjoe') {
                // the checks on the blazer, the cream shirt, the red bow tie and braces
                g.save(); g.beginPath(); g.ellipse(0, 22, bw, 18, 0, PI, 0); g.clip();
                g.fillStyle = '#6b4a1e';
                for (let y = 4; y < 22; y += 5) for (let x = -18; x < 18; x += 5) if (((x + 18) / 5 + (y - 4) / 5) % 2 < 1) g.fillRect(x, y, 5, 5);
                g.restore();
                g.fillStyle = '#f1e8d2'; g.fillRect(-5, 4, 10, 18);
                g.fillStyle = '#c0182a'; g.fillRect(-4, 6, 2, 16); g.fillRect(2, 6, 2, 16);
                g.beginPath(); g.moveTo(0, 6); g.lineTo(-6, 3); g.lineTo(-6, 9); g.closePath(); g.moveTo(0, 6); g.lineTo(6, 3); g.lineTo(6, 9); g.closePath(); g.fill();
                g.fillStyle = '#fff'; g.fillRect(9, 8, 4, 5); g.fillStyle = '#c0182a'; g.fillRect(10, 9, 2, 2);
            } else if (p.key === 'patron') {
                // pinstripes, the white shirt and black tie, gold buttons and the pocket square
                g.save(); g.beginPath(); g.ellipse(0, 22, bw, 18, 0, PI, 0); g.clip();
                g.fillStyle = 'rgba(200,200,210,.35)'; for (let x = -28; x < 30; x += 4) g.fillRect(x, 4, 0.8, 18);
                g.restore();
                g.fillStyle = '#f4f2ea'; g.beginPath(); g.moveTo(-6, 4); g.lineTo(6, 4); g.lineTo(0, 16); g.closePath(); g.fill();
                g.fillStyle = '#0a0a0a'; g.fillRect(-1.5, 5, 3, 10);
                g.fillStyle = '#d4af37'; g.fillRect(-3, 9, 6, 1.4);
                for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * 6, 13 + k * 3.4, 1.3, 0, TAU); g.fill(); }
                g.beginPath(); g.moveTo(-20, 9); g.lineTo(-14, 9); g.lineTo(-17, 5); g.closePath(); g.fill();
            }
            if (armsUp) { g.strokeStyle = body; g.lineWidth = 7; g.beginPath(); g.moveTo(-20, 12); g.lineTo(-30, -14); g.moveTo(20, 12); g.lineTo(30, -14); g.stroke(); }
            if (p.key === 'dot98') {
                g.fillStyle = '#e0d8bf'; g.fillRect(-20, -26, 40, 32);
                const mood = clock < p.moodUntil ? p.mood : p.clip === 'think' ? 'think' : p.clip === 'lose' ? 'sad' : p.clip === 'cheer' ? 'grin' : 'idle';
                g.fillStyle = mood === 'bsod' ? '#0000aa' : '#06140a'; g.fillRect(-16, -22, 32, 24);
                g.fillStyle = mood === 'bsod' ? '#fff' : '#39ff5a';
                if (mood === 'think') { const a = clock * 6; g.fillRect(cos(a) * 6 - 2, -10 + sin(a) * 6 - 2, 4, 4); }
                else if (mood !== 'bsod') {
                    g.fillRect(-9, -17, 4, 4); g.fillRect(5, -17, 4, 4);
                    if (mood === 'grin' || mood === 'smug') { g.fillRect(-9, -8, 18, 3); g.fillRect(-11, -11, 3, 3); g.fillRect(8, -11, 3, 3); }
                    else if (mood === 'sad') { g.fillRect(-7, -6, 14, 3); g.fillRect(-9, -3, 3, 3); g.fillRect(6, -3, 3, 3); }
                    else g.fillRect(-7, -7, 14, 3);
                } else { g.fillRect(-12, -18, 18, 2); g.fillRect(-12, -14, 22, 2); g.fillRect(-12, -10, 14, 2); }
            } else if (p.key === 'patron') {
                // the egg: white, smooth, taller than wide, under a black fedora
                const talk = p.clip === 'talk' && floor(clock * 9) % 2;
                g.fillStyle = '#f7f5ef'; g.beginPath(); g.ellipse(0, -14, 15, 19, 0, 0, TAU); g.fill();
                g.fillStyle = 'rgba(0,0,0,.08)'; g.beginPath(); g.ellipse(4, -10, 10, 15, 0, 0, TAU); g.fill();
                g.fillStyle = '#1a1a1a';
                g.beginPath(); g.ellipse(-5.5, -15, 1.8, 2.6, 0, 0, TAU); g.ellipse(5.5, -16.5, 1.8, 2.6, 0, 0, TAU); g.fill();
                // the monocle on his right eye (our left), on a gold chain
                g.strokeStyle = '#d4af37'; g.lineWidth = 1.6; g.beginPath(); g.arc(5.5, -16.5, 4.6, 0, TAU); g.stroke();
                g.lineWidth = 0.8; g.beginPath(); g.moveTo(9.6, -14.5); g.quadraticCurveTo(14, -2, 9, 4); g.stroke();
                // the waxed moustache, tips up, and the small closed smile
                g.strokeStyle = '#2a1a10'; g.lineWidth = 2.2; g.lineCap = 'round';
                g.beginPath(); g.moveTo(0, -7); g.quadraticCurveTo(-5, -4.5, -8.5, -8.5); g.moveTo(0, -7); g.quadraticCurveTo(5, -4.5, 8.5, -8.5); g.stroke();
                g.lineWidth = 1; g.strokeStyle = '#5a3a2a';
                g.beginPath(); if (talk) g.ellipse(0, -3, 2.2, 1.6, 0, 0, TAU); else { g.moveTo(-2.5, -3.5); g.quadraticCurveTo(0.5, -1.8, 3, -3.8); } g.stroke();
                g.lineCap = 'butt';
                g.fillStyle = '#111'; g.beginPath(); g.ellipse(0, -30, 22, 4.5, 0, 0, TAU); g.fill();
                g.fillRect(-12, -44, 24, 14); g.beginPath(); g.ellipse(0, -44, 12, 3, 0, 0, TAU); g.fill();
                g.fillStyle = '#d4af37'; g.fillRect(-12, -35, 24, 3);
            } else if (p.key === 'crazyjoe') {
                // a yellow ball on a stick of a neck, a green see-through visor, eyes rolled off somewhere
                g.fillStyle = '#e8b400'; g.fillRect(-2, 0, 4, 6);
                g.fillStyle = '#ffcc1a'; g.beginPath(); g.arc(0, -14, 17, 0, TAU); g.fill();
                g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(-7, -22, 5, 3, -0.6, 0, TAU); g.fill();
                const roll = sin(clock * 0.9) * 1.5;
                for (const sx of [-1, 1]) {
                    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(sx * 6, -16, 5, 5.5, 0, 0, TAU); g.fill();
                    g.fillStyle = '#111'; g.beginPath(); g.arc(sx * 6 + 2 + roll, -18.5, 2, 0, TAU); g.fill();
                    g.fillStyle = '#e0a000'; g.beginPath(); g.ellipse(sx * 6, -19.5, 5.6, 3, 0, PI, 0); g.fill();
                }
                g.strokeStyle = '#7a2a10'; g.lineWidth = 1.8; g.lineCap = 'round';
                g.beginPath(); g.moveTo(-9, -6); g.quadraticCurveTo(0, p.clip === 'talk' && floor(clock * 9) % 2 ? 0 : -3, 10, -9); g.stroke(); g.lineCap = 'butt';
                g.fillStyle = '#e0405a'; g.beginPath(); g.ellipse(7, -5, 3, 2.2, 0.5, 0, TAU); g.fill();
                g.fillStyle = 'rgba(30,170,70,.62)'; g.beginPath(); g.ellipse(2, -27, 20, 5, -0.08, PI, TAU * 0.98); g.fill();
                g.fillRect(-17, -30, 34, 3.5);
            } else {
                const skin = '#c98d68';
                g.fillStyle = skin; g.beginPath(); g.arc(0, -10, 15, 0, TAU); g.fill();
                g.fillStyle = '#161616'; g.fillRect(-6, -13, 3, 3); g.fillRect(3, -13, 3, 3);
                if (p.key === 'reed') {
                    g.fillStyle = '#f4f2ec'; g.beginPath(); g.ellipse(0, -3, 10, 4, 0, 0, TAU); g.fill();
                    g.fillStyle = '#f6f4ee'; g.fillRect(-15, -30, 30, 9); g.fillStyle = '#111'; g.fillRect(-15, -22, 30, 4);
                    g.fillStyle = '#d8a23a'; g.beginPath(); g.arc(0, -26, 2.5, 0, TAU); g.fill();
                } else { g.fillStyle = '#3a2a1c'; g.beginPath(); g.arc(0, -16, 14, PI, 0); g.fill(); }
                if (p.clip === 'talk' && floor(clock * 9) % 2) { g.fillStyle = '#5a1a14'; g.fillRect(-3, 0, 6, 3); }
            }
            if (p.beadsUntil && clock < p.beadsUntil) {
                g.fillStyle = '#d8862a';
                for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(22 + cos(k + clock * 9) * 6, 16 + k * 2.5, 2.2, 0, TAU); g.fill(); }
            }
            g.restore();
        }
        function frame(now) {
            raf = requestAnimationFrame(frame);
            const dt = min(0.05, (now - last) / 1000); last = now;
            if (paused) return;
            clock += dt; frames++;
            const t0 = performance.now();
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            // the lounge: wood, portholes, the lamp's pool of light
            g.fillStyle = '#3b1f10'; g.fillRect(0, 0, W, H);
            for (let x = 0; x < W; x += 34) { g.fillStyle = x / 34 % 2 ? '#432414' : '#3a1e0f'; g.fillRect(x, 0, 33, H * 0.22); }
            g.fillStyle = '#c89a3a'; g.fillRect(0, H * 0.22, W, 3);
            for (let k = 0; k < 3; k++) {
                const px = W * (0.2 + k * 0.3), py = H * 0.1, r = min(W, H) * 0.05;
                g.fillStyle = '#0b1230'; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
                g.fillStyle = '#f2c661';
                for (let l = 0; l < 6; l++) { const lx = px - r + ((l * 37 + clock * 8) % (2 * r)); g.fillRect(lx, py + r * 0.2, 2, 2); }
                g.strokeStyle = '#c89a3a'; g.lineWidth = 4; g.stroke();
            }
            const t = T();
            const pool = g.createRadialGradient(t.cx, t.cy, 10, t.cx, t.cy, max(W, H) * 0.7);
            pool.addColorStop(0, 'rgba(255,210,140,.22)'); pool.addColorStop(1, 'rgba(0,0,0,.4)');
            g.fillStyle = pool; g.fillRect(0, H * 0.22 + 3, W, H);
            // the table
            g.fillStyle = '#3a1c10';
            if (game === 'poker') {
                g.beginPath(); g.ellipse(t.cx, t.cy, t.rx + 14, t.ry + 14, 0, 0, TAU); g.fill();
                g.fillStyle = '#1f6b3c'; g.beginPath(); g.ellipse(t.cx, t.cy, t.rx, t.ry, 0, 0, TAU); g.fill();
            } else {
                g.beginPath(); g.ellipse(t.cx, t.cy - t.ry * 0.9, t.rx + 14, t.ry * 2 + 14, 0, 0, PI); g.fill();
                g.fillStyle = '#1b5e78'; g.beginPath(); g.ellipse(t.cx, t.cy - t.ry * 0.9, t.rx, t.ry * 2, 0, 0, PI); g.fill();
                g.fillStyle = 'rgba(240,220,160,.9)'; g.textAlign = 'center'; g.font = `bold ${floor(13 * scale())}px Georgia, serif`;
                (opts.rules || []).forEach((line, k) => g.fillText(line, t.cx, t.cy + t.ry * (0.55 + k * 0.17)));
                // the automaton's place and its shoe
                g.fillStyle = '#c89a3a'; g.beginPath(); g.arc(t.cx, t.cy - t.ry * 1.05, 14 * scale(), 0, TAU); g.fill();
                g.fillStyle = '#80e0ff'; g.fillRect(t.cx - 6 * scale(), t.cy - t.ry * 1.07, 3, 3); g.fillRect(t.cx + 4 * scale(), t.cy - t.ry * 1.07, 3, 3);
                const sh = anchor('shoe'); g.fillStyle = '#5a1a1a'; g.fillRect(sh.x - 14, sh.y - 10, 28, 20);
            }
            // highlights
            for (const h of highlights) {
                const a = anchor(h);
                if (!a) continue;
                g.strokeStyle = `rgba(255,233,74,${0.6 + sin(clock * 6) * 0.3})`; g.lineWidth = 3;
                g.beginPath(); g.ellipse(a.x, a.y, h === 'board' ? 110 * scale() : 40 * scale(), 30 * scale(), 0, 0, TAU); g.stroke();
            }
            // the people and the turn
            for (const i in people) drawPerson(+i, people[i]);
            if (model.turn !== undefined && model.turn >= 0) {
                const a = anchor(game === 'poker' ? 'seat' + model.turn + '.hole' : 'seat' + model.turn + '.hand' + (model.turnHand || 0));
                if (a) { g.strokeStyle = `rgba(255,242,122,${0.5 + sin(clock * 5) * 0.3})`; g.lineWidth = 3; g.beginPath(); g.ellipse(a.x, a.y, 44 * scale(), 34 * scale(), 0, 0, TAU); g.stroke(); }
            }
            if (model.button !== undefined && model.button >= 0 && game === 'poker') {
                const b = anchor('seat' + model.button + '.button');
                if (b) { g.fillStyle = '#f8f6ee'; g.beginPath(); g.arc(b.x, b.y, 9, 0, TAU); g.fill(); g.fillStyle = '#111'; g.font = 'bold 11px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('D', b.x, b.y + 1); }
            }
            for (const name in model.chips || {}) { const a = anchor(name), v = model.chips[name]; if (a && v > 0) drawChips(a.x, a.y, v, scale()); }
            for (const c of cards.values()) {
                const k = clamp((clock - c.t0) / 0.3, 0, 1);
                c.x = lerp(c.from.x, c.to.x, k); c.y = lerp(c.from.y, c.to.y, k);
                const big = c.w && c.w.a === 'seat' + me + '.hole' ? 1.5 : 1;
                drawCard(c.x, c.y, clock < c.t0 ? -1 : c.code, scale() * big);
            }
            perf.acc += performance.now() - t0; perf.n++;
            if (perf.n >= 30) { perf.ms = perf.acc / perf.n; perf.fps = 0; perf.acc = 0; perf.n = 0; }
        }
        raf = requestAnimationFrame(frame);
        const find = who => (typeof who === 'number' ? people[who] : Object.values(people).find(p => p.key === who));
        return {
            mode: '2d', game, sync,
            play(who, clip, dur) {
                const p = find(who);
                if (!p) return;
                if (clip === 'beads') { p.beadsUntil = clock + (dur || 1.6); return; }
                p.clip = clip; p.since = clock;
                p.until = clip === 'idle' ? 0 : clock + (dur || 2);
            },
            mood(who, m, dur) { const p = find(who); if (p) { p.mood = m; p.moodUntil = clock + (dur || 2.5); } },
            tell(who) { this.play(who, 'beads', 1.6); },
            look() { }, focus(s) { focus = s; }, dealerBusy() { }, nudge() { }, shot() { }, nerves() { },
            highlight(names) { highlights = (names || []).slice(); },
            rules(lines) { if (Array.isArray(lines)) opts.rules = lines.slice(); },
            where(name) {
                // board0..board4: the board's card spots
                const b = /^board(\d)$/.exec(name);
                if (b) { const c = cardXY('board', +b[1], 5); return c ? { x: c.x, y: c.y, on: true } : null; }
                const a = anchor(name);
                return a ? { x: a.x, y: name.endsWith('.head') ? a.y - 34 * scale() : a.y, on: true } : null;
            },
            resize, pause(on) { paused = !!on; }, slow() { },
            quality() { return { setting: 'flat', mode: '2d' }; },
            onSound(fn) { onSound = fn; },
            stats() { return { mode: '2d', ms: Math.round(perf.ms * 10) / 10, frames, quality: '2d' }; },
            clips() { const o = {}; for (const i in people) o[people[i].key] = { seat: +i, clip: people[i].clip, model: false }; return o; },
            cardsOnTable() { return [...cards.entries()].map(([id, c]) => ({ id, code: c.code, up: c.code >= 0, moving: clock - c.t0 < 0.3 })); },
            models() { return Promise.resolve(null); }
        };
    }
    root.CASINO_2D = { createStage };
})(window);

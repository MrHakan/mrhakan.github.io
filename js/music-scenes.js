// Original, code-drawn concert sets. Coordinates are a 1440 × 900 artboard;
// the stage engine frames the artwork around the title on desktop and phones.
(function () {
    'use strict';
    const TAU = Math.PI * 2;
    // t is the set's own clock (it rests while paused or hidden); at and dur are
    // the song's position and length in seconds, for sets choreographed to the track.
    let g, t, at, dur, bass, air, a, b, c;
    // Per-scene memo for artwork that is expensive to build and never changes:
    // key it by scene name, e.g. cache.incursion.
    const cache = {};
    const rgba = (hex, alpha) => {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${alpha})`;
    };
    const noise = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    function rect(x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h); }
    function path(points, color, stroke, thickness = 2, close = true) {
        g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
        if (close) g.closePath();
        if (color) { g.fillStyle = color; g.fill(); }
        if (stroke) { g.strokeStyle = stroke; g.lineWidth = thickness; g.stroke(); }
    }
    function line(points, color, thickness = 2) { path(points, null, color, thickness, false); }
    function ellipse(x, y, rx, ry, color, stroke, thickness = 2) {
        g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU);
        if (color) { g.fillStyle = color; g.fill(); }
        if (stroke) { g.strokeStyle = stroke; g.lineWidth = thickness; g.stroke(); }
    }
    function text(value, x, y, size, color, font = 'monospace', align = 'left') {
        g.font = `700 ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(value, x, y);
    }
    function gradient(x, y, w, h, from, to, horizontal = false) {
        const fill = g.createLinearGradient(x, y, horizontal ? x + w : x, horizontal ? y : y + h);
        fill.addColorStop(0, from); fill.addColorStop(1, to); rect(x, y, w, h, fill);
    }
    function glow(x, y, radius, color, opacity) {
        const fill = g.createRadialGradient(x, y, 0, x, y, radius);
        fill.addColorStop(0, rgba(color, opacity)); fill.addColorStop(1, rgba(color, 0));
        rect(x - radius, y - radius, radius * 2, radius * 2, fill);
    }
    function star(x, y, r, color, rotation = 0, points = 5) {
        path(Array.from({ length: points * 2 }, (_, i) => {
            const angle = rotation + i * Math.PI / points - Math.PI / 2, size = i % 2 ? r * 0.4 : r;
            return [x + Math.cos(angle) * size, y + Math.sin(angle) * size];
        }), color);
    }
    function transformed(x, y, rotation, scale, render) {
        g.save(); g.translate(x, y); g.rotate(rotation); g.scale(scale, scale); render(); g.restore();
    }
    function beams(color, count = 4, strength = 1) {
        for (let i = 0; i < count; i++) {
            const x = 620 + i * 205, aim = x + Math.sin(t * 0.3 + i * 2) * 230;
            const fill = g.createLinearGradient(x, 20, aim, 850);
            fill.addColorStop(0, rgba(color, (0.16 + bass * 0.12) * strength)); fill.addColorStop(1, rgba(color, 0));
            path([[x - 3, 20], [x + 3, 20], [aim + 115, 850], [aim - 115, 850]], fill);
        }
    }
    function perspective(color, horizon = 610, tiles = false) {
        for (let row = 0; row < 8; row++) {
            const y0 = horizon + Math.pow(row / 8, 2) * (900 - horizon);
            const y1 = horizon + Math.pow((row + 1) / 8, 2) * (900 - horizon);
            if (tiles) {
                for (let col = -5; col < 11; col++) {
                    const x = 990 + (col - 3) * 230 * (y0 - horizon + 30) / 290;
                    path([[x, y0], [x + 230 * (y0 - horizon + 30) / 290, y0],
                        [990 + (col - 2) * 230 * (y1 - horizon + 30) / 290, y1],
                        [990 + (col - 3) * 230 * (y1 - horizon + 30) / 290, y1]],
                    rgba((row + col) % 2 ? color : c, 0.08 + bass * 0.04));
                }
            } else line([[0, y0], [1440, y0]], rgba(color, 0.16));
        }
        if (!tiles) for (let i = -5; i < 11; i++) line([[990, horizon], [i * 220, 900]], rgba(color, 0.14));
    }
    function mountain(y, color, roughness, seed, drift = 0) {
        const points = [[-200, 1100]];
        for (let i = 0; i < 20; i++) points.push([i * 100 - 200 + drift, y - noise(i + seed) * roughness]);
        points.push([1800, 1100]); path(points, color);
    }
    function hills(y, color, amplitude, seed, drift = 0) {
        g.beginPath(); g.moveTo(-300, 1100); g.lineTo(-300, y);
        for (let i = 0; i < 8; i++) {
            const x = i * 270 - 300 + drift, crest = y - noise(i + seed) * amplitude;
            g.bezierCurveTo(x + 90, crest - 40, x + 180, crest - 40, x + 270, y - noise(i + seed + 1) * amplitude);
        }
        g.lineTo(1900, 1100); g.closePath(); g.fillStyle = color; g.fill();
    }
    function windowFrame(x, y, w, h, caption, accent = a) {
        rect(x + 12, y + 12, w, h, '#0008'); rect(x, y, w, h, '#101d32');
        gradient(x, y, w, 35, accent, '#142d67', true); text(caption, x + 12, y + 24, 13, '#fff');
        ['_', '□', '×'].forEach((v, i) => { rect(x + w - 77 + i * 23, y + 7, 20, 21, '#d4dbec'); text(v, x + w - 74 + i * 23, y + 22, 16, '#183465'); });
        g.strokeStyle = '#b7c7e1'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    }
    function dancer(x, y, scale, color, pose, bunny = false) {
        transformed(x, y, 0, scale, () => {
            const bounce = Math.abs(Math.sin(pose)) * 15;
            ellipse(0, -90 - bounce, 20, 23, color);
            if (bunny) {
                ellipse(-12, -126 - bounce, 7, 25, color); ellipse(12, -126 - bounce, 7, 25, color);
                ellipse(-12, -126 - bounce, 3, 17, a); ellipse(12, -126 - bounce, 3, 17, a);
            }
            path([[-18, -65 - bounce], [18, -65 - bounce], [29, -12], [-29, -12]], color);
            const sway = Math.sin(pose) * 22;
            line([[-12, -56 - bounce], [-36 - sway, -90], [-28 - sway, -120]], color, 11);
            line([[12, -56 - bounce], [36 - sway, -90], [28 - sway, -120]], color, 11);
            line([[-12, -14], [-22 + sway, 20], [-35 + sway, 35]], color, 13);
            line([[12, -14], [22 + sway, 20], [35 + sway, 35]], color, 13);
        });
    }
    // Paints static artwork once into an offscreen canvas and returns it for
    // drawImage. Returns null where there is no canvas (callers draw in place).
    function layer(key, w, h, paint) {
        if (cache['layer:' + key]) return cache['layer:' + key];
        let canvas = null, context = null;
        try { canvas = document.createElement('canvas'); context = canvas.getContext('2d'); } catch (e) { context = null; }
        if (!context) return null;
        canvas.width = w; canvas.height = h;
        const saved = g; g = context;
        try { paint(); } finally { g = saved; }
        return (cache['layer:' + key] = canvas);
    }
    const scenes = {
        space() {
            gradient(0, 0, 1440, 900, '#102d75', '#0b172e');
            for (let i = 0; i < 7; i++) {
                const x = 500 + ((i * 173 + t * (8 + i)) % 1050);
                glow(x, 130 + i % 3 * 100, 110, '#dcecff', 0.08);
            }
            hills(660, '#1c5e59', 100, 12, Math.sin(t * 0.1) * 8);
            hills(770, '#113839', 80, 8);
            transformed(965, 330 + Math.sin(t * 0.5) * 9, -0.06, 1, () => {
                windowFrame(-225, -170, 450, 325, 'Untitled - Notepad');
                rect(-221, -132, 442, 281, '#f4f8ff');
                text('File  Edit  Format  View  Help', -207, -113, 13, '#324666');
                const content = ['how to fly in 2009:', '', '> turn the volume up', '> believe the upload', '> with a spirit...'];
                content.forEach((v, i) => text(v.slice(0, Math.max(0, Math.floor(t * 11) % 140 - i * 18)), -199, -70 + i * 35, 17, '#2252a4'));
                rect(-199 + Math.min(23, Math.floor(t * 11) % 25) * 10, 73, 8, 19, rgba(a, 0.4 + bass * 0.4));
            });
            path([[1235, 570], [1235, 614], [1246, 602], [1258, 626], [1266, 622], [1254, 598], [1272, 599]], '#fff', '#0a1530', 3);
            text('CONNECTED • 56 Kbps', 780, 730, 15, rgba(c, 0.5));
        },
        rain() {
            gradient(0, 0, 1440, 900, '#101023', '#060c1b');
            for (let i = 0; i < 5; i++) {
                const x = 560 + i * 175;
                rect(x - 28, 180, 25, 525, '#15172b');
                g.beginPath(); g.moveTo(x, 690); g.lineTo(x, 280); g.bezierCurveTo(x, 100, x + 130, 100, x + 130, 280); g.lineTo(x + 130, 690); g.closePath();
                const glass = g.createLinearGradient(x, 160, x, 690); glass.addColorStop(0, rgba(b, 0.23 + bass * 0.08)); glass.addColorStop(1, '#171b37'); g.fillStyle = glass; g.fill();
                line([[x + 65, 190], [x + 65, 690]], '#292c47', 6);
                for (let j = 0; j < 5; j++) line([[x + 8, 305 + j * 72], [x + 120, 305 + j * 72]], '#292c47', 4);
            }
            glow(1000, 240, 320, b, 0.1); beams(b, 3, 0.4);
            gradient(0, 685, 1440, 215, '#111629', '#060b13');
            for (let i = 0; i < 28; i++) {
                const x = 580 + noise(i) * 880, y = 710 + noise(i + 60) * 160;
                line([[x, y], [x + 22 + Math.sin(t + i) * 8, y]], rgba(b, 0.12 + bass * 0.05));
            }
            for (let i = 0; i < 65; i++) {
                const x = 540 + noise(i) * 930, y = (noise(i + 1) * 900 + t * (110 + noise(i) * 90)) % 900;
                line([[x, y], [x - 7, y + 38]], rgba(c, 0.13 + noise(i) * 0.14));
            }
        },
        candy() {
            gradient(0, 0, 1440, 900, '#2b1740', '#10172b');
            for (let i = 0; i < 14; i++) {
                const x = 600 + noise(i) * 850, y = 100 + noise(i + 40) * 450 + Math.sin(t + i) * 15;
                star(x, y, 9 + noise(i + 20) * 21, rgba(i % 2 ? b : a, 0.28), 0, 4);
            }
            path([[620, 140], [1360, 140], [1300, 570], [680, 570]], '#ed52b414', rgba(a, 0.5), 4);
            text('DANCE DANCE DANCE', 992, 190, 25, c, 'Arial', 'center');
            perspective(a, 570, true);
            [800, 1000, 1200].forEach((x, i) => {
                glow(x, 585, 90, i % 2 ? b : a, 0.23 + bass * 0.14);
                dancer(x, 505, 1.4 + bass * 0.04, i % 2 ? b : c, t * 4.8 + i * 0.4, true);
            });
            for (let i = 0; i < 16; i++) {
                const x = 630 + noise(i + 9) * 740, y = (noise(i + 3) * 500 + t * 30) % 550;
                transformed(x, y, t * 0.7 + i, 1, () => rect(-3, -7, 6, 14, i % 2 ? a : b));
            }
        },
        matrix() {
            gradient(0, 0, 1440, 900, '#03170f', '#020907');
            for (let col = 0; col < 38; col++) {
                const x = 470 + col * 27, head = (t * (36 + noise(col) * 75) + noise(col) * 1200) % 1200;
                for (let row = 0; row < 14; row++) {
                    const y = head - row * 25;
                    text('01カミハネツ'[Math.floor(noise(col * 17 + row) * 7)], x, y, 17, rgba(row ? a : c, (1 - row / 14) * 0.48));
                }
            }
            for (let i = 0; i < 13; i++) {
                const x = 520 + i * 73, top = 480 - noise(i + 6) * 280;
                path([[x, 640], [x, top], [x + 28, top - 18], [x + 64, top], [x + 64, 640]], '#041d13', rgba(a, 0.28));
                line([[x + 28, top - 18], [x + 28, 640]], rgba(a, 0.2));
                for (let j = 0; j < 5; j++) rect(x + 8, top + 25 + j * 36, 9, 14, rgba(b, 0.12 + bass * 0.2));
            }
            perspective(a, 640);
            rect(790, 290, 350, 112, '#02110bd9'); line([[790, 290], [1140, 290]], b);
            text('> THE CONSTRUCT_', 810, 330, 23, b); text('SYSTEM: AWAKE', 810, 374, 16, a);
        },
        disco() {
            gradient(0, 0, 1440, 900, '#0b2633', '#160b24');
            beams(b, 5); perspective(a, 605, true);
            line([[1040, 0], [1040, 210]], '#aec3ce', 2);
            transformed(1040, 322, 0, 1 + bass * 0.04, () => {
                ellipse(0, 0, 115, 115, '#375e70');
                g.save(); g.beginPath(); g.arc(0, 0, 113, 0, TAU); g.clip();
                for (let row = -5; row < 6; row++) for (let col = -6; col < 7; col++) {
                    const intensity = 0.18 + Math.max(0, Math.sin(col * 0.6 + t * 0.5)) * 0.65;
                    rect(col * 24 + Math.sin(t * 0.45) * 13, row * 22, 20, 18, rgba((row + col) % 3 ? c : b, intensity));
                }
                g.restore();
            });
            for (let i = 0; i < 15; i++) {
                const x = 700 + noise(i) * 690, y = 130 + noise(i + 1) * 590;
                star(x + Math.sin(t * 0.4 + i) * 45, y, 3 + Math.max(0, Math.sin(t + i)) * 7, rgba(c, 0.3), 0, 4);
            }
            transformed(900, 652, -0.22, 1, () => {
                rect(-190, -92, 380, 184, '#193445');
                transformed(-42, 0, t * 0.45, 1, () => {
                    ellipse(0, 0, 83, 83, '#040b12');
                    for (let i = 0; i < 8; i++) ellipse(0, 0, 25 + i * 7, 25 + i * 7, null, '#284047', 1);
                    ellipse(0, 0, 23, 23, a); text('DP', 0, 5, 13, '#042331', 'Arial', 'center');
                });
                line([[122, -60], [116, 8], [29, 32]], c, 6); rect(24, 22, 25, 17, b);
                rect(137, 43, 28, 28, '#ff579d');
            });
        },
        circuit() {
            gradient(0, 0, 1440, 900, '#102536', '#080e17');
            for (let i = 0; i < 6; i++) {
                const x = 700 + i * 110;
                line([[x, 0], [x, 160 + i % 2 * 100], [x - 60, 220 + i % 2 * 100]], rgba(b, 0.17), 2);
                rect(x - 66, 214 + i % 2 * 100, 12, 12, rgba(b, 0.45));
            }
            const words = ['HARDER', 'BETTER', 'FASTER', 'STRONGER'];
            words.forEach((v, i) => {
                const active = Math.floor(t * 1.5) % 4 === i;
                transformed(1020 + Math.sin(t * 0.6 + i) * 5, 190 + i * 95, -0.025, active ? 1 + bass * 0.025 : 1, () => {
                    rect(-215, -43, 430, 73, active ? rgba(a, 0.8) : '#152838');
                    text(v, 0, 13, 51, active ? '#06131e' : rgba(b, 0.42), 'Impact', 'center');
                    rect(196, -30, 5, 49, c);
                });
            });
            rect(640, 640, 750, 76, '#243b47');
            for (let i = 0; i < 15; i++) ellipse(660 + i * 50, 686, 18, 18, '#0a161f', rgba(b, 0.3));
            for (let i = 0; i < 5; i++) {
                const x = 660 + ((i * 170 + t * 46) % 690);
                rect(x, 587, 60, 51, '#243f51'); rect(x + 6, 596, 48, 4, a);
            }
            const arm = Math.sin(t * 1.5) * 36 + bass * 12;
            line([[1315, 575], [1245, 540 - arm], [1265, 480 - arm]], '#58757e', 18);
            line([[1248, 460 - arm], [1265, 480 - arm], [1282, 460 - arm]], c, 6);
        },
        comic() {
            gradient(0, 0, 1440, 900, '#290e22', '#170e17');
            for (let i = 0; i < 24; i++) {
                const angle = i / 24 * TAU;
                path([[1030, 370], [1030 + Math.cos(angle) * 850, 370 + Math.sin(angle) * 850],
                    [1030 + Math.cos(angle + 0.055) * 850, 370 + Math.sin(angle + 0.055) * 850]], rgba(a, 0.10));
            }
            transformed(1030, 352, -0.09 + Math.sin(t * 0.6) * 0.015, 1 + bass * 0.025, () => {
                path([[-270, -190], [270, -170], [230, 190], [-250, 220]], '#bd2445', '#fce3c5', 8);
                for (let row = -7; row < 8; row++) for (let col = -10; col < 10; col++) ellipse(col * 24, row * 23, 3, 3, '#61102e');
                path([[-170, -45], [-88, -105], [-63, -41], [55, -123], [80, -35], [180, -51], [119, 24], [174, 103], [64, 95], [17, 163], [-49, 85], [-150, 113], [-130, 34], [-208, 8]], b, '#110b14', 7);
                text('POW!', 0, 47, 85, '#2c1022', 'Impact', 'center');
                rect(-225, -166, 200, 33, '#fff0d3'); text('ISSUE #004', -213, -143, 18, '#251023');
            });
            transformed(1270, 580 + Math.sin(t * 1.2) * 5, 0.1, 1, () => {
                ellipse(0, 0, 77, 77, a, '#160d19', 7);
                path([[-51, -42], [-4, -17], [-12, 52], [-54, 29]], '#231320'); path([[51, -42], [4, -17], [12, 52], [54, 29]], '#231320');
                line([[-46, -12], [-17, -2]], c, 9); line([[46, -12], [17, -2]], c, 9);
            });
        },
        smiley() {
            gradient(0, 0, 1440, 900, '#231c39', '#101123'); beams(b, 3, 0.7);
            for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
                const x = 690 + col * 145, bounce = Math.abs(Math.sin(t * 2.8 + col * 0.45 + row * 0.7));
                const y = 240 + row * 165 - bounce * (25 + bass * 30), radius = 45 + (row === 1 ? 8 : 0);
                transformed(x, y, Math.sin(t * 1.4 + col) * 0.12, 1, () => {
                    ellipse(0, 0, radius, radius * (0.95 + bounce * 0.06), a, '#463321', 3);
                    ellipse(-16, -10, 5, 9, '#322738'); ellipse(16, -10, 5, 9, '#322738');
                    g.beginPath(); g.arc(0, 0, 25, 0.15, Math.PI - 0.15); g.strokeStyle = '#322738'; g.lineWidth = 5; g.stroke();
                });
            }
            perspective(b, 690, true); text('JUMP / REPEAT', 1030, 750, 33, rgba(c, 0.7), 'Impact', 'center');
        },
        evolution() {
            gradient(0, 0, 1440, 900, '#123c33', '#071920');
            for (let i = 0; i < 22; i++) {
                const x = 680 + i * 31, y = 320 + Math.sin(i * 0.3 - t * 0.55) * (75 + bass * 24);
                const mirror = 640 - y;
                line([[x, y], [x, mirror]], rgba(b, 0.17), 2);
                rect(x - 5, y - 5, 10, 10, b); rect(x - 5, mirror - 5, 10, 10, a);
            }
            line([[590, 615], [1390, 615]], rgba(c, 0.45), 3);
            for (let i = 0; i < 5; i++) {
                const x = 650 + i * 170, scale = 0.8 + i * 0.15;
                const stride = Math.sin(t * 2.8 + i * 0.5) * 19, lean = (4 - i) * 9;
                transformed(x, 605, 0, scale, () => {
                    ellipse(lean, -115, 16, 18, i === 4 ? c : a);
                    line([[lean, -98], [0, -58], [-14, -26]], i === 4 ? c : a, 16);
                    line([[0, -62], [38 + lean, -55 + stride], [50 + lean, -26 + stride]], b, 11);
                    line([[-12, -27], [-31 - stride, 0]], b, 13); line([[-12, -27], [23 + stride, 0]], b, 13);
                });
                text(['01', '02', '03', '04', 'NOW'][i], x, 675, 17, rgba(c, 0.6), 'monospace', 'center');
            }
            text('RIGHT HERE.', 1000, 180, 65, rgba(c, 0.22), 'Impact', 'center');
            text('RIGHT NOW.', 1000, 765, 65, rgba(c, 0.22), 'Impact', 'center');
        },
        line() {
            gradient(0, 0, 1440, 900, '#143584', '#111d45');
            g.beginPath(); g.moveTo(450, 540); g.bezierCurveTo(700, 540, 700, 650, 870, 650); g.bezierCurveTo(1120, 650, 1190, 510, 1500, 510);
            g.strokeStyle = b; g.lineWidth = 4; g.stroke();
            transformed(1010, 605 + Math.sin(t * 1.6) * 5, 0, 1.5, () => {
                const step = Math.sin(t * 4) * (24 + bass * 12);
                g.beginPath(); g.moveTo(-70, 0); g.lineTo(-step, 0); g.lineTo(-7, -38); g.lineTo(-4, -66);
                g.bezierCurveTo(-28, -78, -22, -104, -5, -102); g.bezierCurveTo(16, -105, 10, -84, 30, -81);
                g.lineTo(14, -77); g.lineTo(10, -65); g.lineTo(6, -38); g.lineTo(27, -54); g.lineTo(45, -45);
                g.moveTo(6, -38); g.lineTo(step, 0); g.lineTo(70, 0); g.strokeStyle = b; g.lineWidth = 3; g.stroke();
            });
            for (let i = 0; i < 3; i++) {
                transformed(810 + i * 190, 250 + i % 2 * 60 + Math.sin(t + i) * 7, -0.06, 1, () => {
                    g.strokeStyle = rgba(b, 0.42); g.lineWidth = 2; g.strokeRect(-65, -38, 130, 70);
                    line([[10, 32], [21, 47], [35, 32]], rgba(b, 0.42)); text('BLA', 0, 13, 30, b, 'Arial', 'center');
                });
            }
            text('a little line. a lot of attitude.', 1040, 738, 15, rgba(c, 0.65), 'monospace', 'center');
        },
        dust() {
            gradient(0, 0, 1440, 900, '#34414a', '#101e2b');
            glow(1120, 230, 260, c, 0.19 + bass * 0.06); mountain(590, '#384344', 210, 24); mountain(700, '#252d31', 95, 67);
            for (let i = 0; i < 3; i++) {
                const x = 810 + i * 180, h = 160 + i % 2 * 155;
                path([[x - 28, 655], [x - 18, 655 - h], [x + 28, 634 - h], [x + 49, 655]], '#15232c', '#57605b', 2);
                line([[x - 17, 657 - h], [x + 24, 639 - h], [x + 29, 648]], '#697067', 3);
            }
            transformed(1000, 330 + Math.sin(t * 0.3) * 4, 0, 1, () => {
                const lift = Math.sin(t * 0.6) * 12 + bass * 9;
                path([[0, 55], [-30, 12], [-64, -14], [-186, -78 - lift], [-145, -8], [-91, 2], [-114, 42], [-46, 25], [-19, 58]], '#11212d');
                path([[0, 55], [30, 12], [64, -14], [186, -78 - lift], [145, -8], [91, 2], [114, 42], [46, 25], [19, 58]], '#11212d');
                ellipse(0, 8, 13, 16, '#11212d'); path([[-16, 31], [16, 31], [25, 92], [-24, 92]], '#11212d');
            });
            for (let i = 0; i < 40; i++) {
                const x = (noise(i) * 1500 + t * (18 + noise(i) * 18)) % 1500, y = 180 + noise(i + 5) * 600;
                line([[x, y], [x + 9, y - 1]], rgba(b, 0.12 + air * 0.12));
            }
        },
        memory() {
            gradient(0, 0, 1440, 900, '#362e27', '#14191c');
            for (let i = 0; i < 5; i++) {
                const x = 610 + i * 173;
                rect(x, 120, 105, 375, '#23262a'); g.strokeStyle = '#8b7150'; g.lineWidth = 7; g.strokeRect(x, 120, 105, 375);
                rect(x + 14, 135, 77, 344, '#475044'); line([[x, 290], [x + 105, 290]], '#8b7150', 5);
            }
            perspective(a, 585, true);
            line([[1020, 0], [1020, 140]], '#8d7755', 3);
            transformed(1020, 150, Math.sin(t * 0.18) * 0.025, 1, () => {
                line([[-100, 66], [0, 17], [100, 66]], '#b2945e', 5); line([[0, 0], [0, 102]], '#b2945e', 5);
                [-100, -50, 0, 50, 100].forEach((x, i) => { line([[x, 58 + i % 2 * 22], [x, 96 + i % 2 * 22]], '#b2945e', 3); glow(x, 90 + i % 2 * 22, 38, c, 0.22 + bass * 0.05); });
            });
            transformed(1100, 560, -0.025, 1, () => {
                rect(-120, -55, 240, 86, '#151918'); path([[-120, -55], [91, -138], [120, -55]], '#1d2220');
                rect(-114, 5, 228, 14, '#b2ac99'); for (let i = 0; i < 24; i++) rect(-110 + i * 9, 5, 4, 8, '#29302b');
                line([[-104, 26], [-105, 90]], '#151918', 12); line([[99, 26], [101, 90]], '#151918', 12);
            });
            gradient(550, 460, 850, 320, '#d4c39500', '#d4c39516');
            for (let i = 0; i < 30; i++) rect(560 + noise(i) * 880, (noise(i + 4) * 900 + t * 4) % 900, 2, 2, '#d8c49b30');
            text('a room that almost remembers you', 1000, 730, 18, rgba(c, 0.34), 'Georgia', 'center');
        },
        metal() {
            gradient(0, 0, 1440, 900, '#271116', '#090d13');
            for (let i = 0; i < 9; i++) {
                const x = 590 + i * 105;
                line([[x, 0], [x + 75, 790]], '#461c24', 13); line([[x + 28, 0], [x + 103, 790]], '#201e22', 2);
            }
            [730, 1250].forEach(x => {
                rect(x - 86, 175, 172, 450, '#14191e'); g.strokeStyle = '#515158'; g.lineWidth = 3; g.strokeRect(x - 86, 175, 172, 450);
                [270, 465].forEach(y => { ellipse(x, y, 64, 64, '#070c11', '#343b40', 4); ellipse(x, y, 38 + bass * 6, 38 + bass * 6, '#252c30', rgba(a, 0.55), 2); ellipse(x, y, 13, 13, '#070c11'); });
            });
            text('LET THE', 1000, 275, 48, '#baaaa2', 'Impact', 'center'); text('BODIES', 1000, 365, 79, a, 'Impact', 'center'); text('HIT THE FLOOR', 1000, 421, 35, '#baaaa2', 'Impact', 'center');
            for (let i = 0; i < 60; i++) {
                const x = 680 + i * 11, amp = (0.12 + bass * 0.55) * 75;
                line([[x, 538 - Math.sin(i * 0.8 + t * 3) * amp], [x, 538 + Math.sin(i * 0.8 + t * 3) * amp]], i % 3 ? a : b, 4);
            }
            path([[580, 670], [1380, 670], [1380, 725], [580, 725]], '#c98f30');
            for (let i = 0; i < 14; i++) path([[590 + i * 60, 670], [613 + i * 60, 670], [573 + i * 60, 725], [550 + i * 60, 725]], '#18191c');
        },
        flare() {
            gradient(0, 0, 1440, 900, '#6a3848', '#121d33');
            ellipse(1040, 352, 92, 92, '#ffc480'); glow(1040, 352, 270, a, 0.2);
            mountain(516, '#243240', 180, 1); mountain(615, '#182735', 130, 19);
            path([[920, 510], [1150, 510], [1560, 980], [500, 980]], '#11191f');
            line([[920, 510], [500, 980]], '#947a63', 3); line([[1150, 510], [1560, 980]], '#947a63', 3);
            for (let i = 0; i < 9; i++) {
                const p = (i / 9 + t * 0.11) % 1, y = 520 + p * p * 430, w = 4 + p * 14;
                rect(1035 - w / 2, y, w, 5 + p * 36, '#dfcc99');
            }
            for (let i = 0; i < 9; i++) {
                const p = (i / 9 + t * 0.13) % 1, y = 525 + p * p * 370;
                line([[1135 + p * 250, y], [1135 + p * 250, y - 18 - p * 42]], '#1d2731', 4);
                line([[1135 + p * 250, y - 18 - p * 42], [1100 + p * 250, y - 18 - p * 42]], '#344451', 3);
                glow(1100 + p * 250, y - 18 - p * 42, 12 + p * 10, b, 0.22);
            }
            line([[760, 382], [1320, 382]], rgba(c, 0.25 + bass * 0.18), 2);
            path([[1280, 590], [1290, 578], [1328, 578], [1340, 590], [1344, 614], [1278, 614]], '#0c171e');
            rect(1287, 602, 15, 4, '#ff695e'); rect(1320, 602, 15, 4, '#ff695e');
        },
        hypercam() {
            gradient(0, 0, 1440, 900, '#1e2254', '#111325');
            for (let i = 0; i < 4; i++) transformed(1080 + i * 22, 390 + i * 18, 0.05, 1, () => {
                windowFrame(-260, -180, 520, 365, 'dreamscape_final_FINAL.avi', '#595af0');
            });
            transformed(1010, 350, -0.06, 1, () => {
                windowFrame(-280, -190, 560, 370, 'Windows Movie Maker — untitled');
                rect(-274, -149, 548, 291, '#080d25');
                for (let i = 0; i < 14; i++) {
                    const y = -120 + i * 19;
                    line([[-260, y], [260, y]], rgba(i % 2 ? a : b, 0.16));
                    rect(-250 + ((i * 53 + t * 28) % 465), y - 5, 35 + bass * 22, 8, rgba(c, 0.3 + air * 0.18));
                }
                text('UNREGISTERED HYPERCAM 2', -258, -121, 16, '#fff');
                text('DREAMSCAPE', 0, 35, 59, b, 'Impact', 'center');
                rect(-248, 100, 495, 12, '#1e2242'); rect(-248, 100, (t * 30) % 495, 12, b);
                text('Rendering nostalgia... 99%', -256, 166, 14, '#bdc2df');
            });
            text('★ ★ ★ ★ ★', 920, 665, 31, b); text('Broadcast Yourself™', 880, 725, 18, rgba(c, 0.6));
        },
        phantom() {
            rect(0, 0, 1440, 900, '#130c19');
            path([[650, 0], [1440, 0], [1440, 650], [440, 900]], '#d01d3a');
            for (let i = 0; i < 13; i++) path([[760 + i * 63, 0], [782 + i * 63, 0], [1250 + i * 63, 900], [1228 + i * 63, 900]], '#130c192b');
            transformed(1070 + Math.sin(t * 0.7) * 8, 330, -0.16, 1 + bass * 0.035, () => {
                star(0, 0, 225, '#100b15', 0.25); star(0, 0, 205, b, 0.25); star(0, 0, 145, '#100b15', 0.25);
                path([[-147, -33], [-62, -72], [-6, -13], [20, -18], [76, -80], [147, -51], [103, 45], [29, 48], [0, 25], [-30, 53], [-116, 58]], '#fff', '#130b15', 5);
                path([[-120, -13], [-55, -23], [-16, 4], [-59, 25], [-105, 27]], '#171021'); path([[34, 3], [87, -28], [123, -23], [100, 17], [59, 24]], '#171021');
            });
            transformed(1030, 610, -0.12, 1, () => {
                rect(-237, -57, 474, 101, '#fff'); rect(-250, -70, 470, 98, '#130b15');
                text('TAKE YOUR TIME', -227, -1, 47, '#fff', 'Impact');
            });
            [0, 1, 2].forEach(i => star(760 + i * 250, 140 + i * 60 + Math.sin(t + i) * 8, 19 + i * 8, i % 2 ? '#111' : b, 0.2));
        },
        portal() {
            gradient(0, 0, 1440, 900, '#243c49', '#0a1823');
            for (let row = 0; row < 6; row++) for (let col = 0; col < 8; col++) {
                const x = 570 + col * 119, y = 75 + row * 109;
                rect(x, y, 112, 102, (row + col) % 3 ? '#324853' : '#29414e');
                rect(x + 7, y + 7, 98, 2, '#ffffff10');
            }
            text('00', 1230, 220, 111, '#c6dfe326', 'Arial');
            perspective(c, 685);
            [a, b].forEach((color, i) => {
                const x = i ? 1240 : 780, y = i ? 376 : 330;
                glow(x, y, 150, color, 0.32 + bass * 0.08);
                ellipse(x, y, 69, 144, '#061727', color, 7);
                g.save(); g.beginPath(); g.ellipse(x, y, 65, 140, 0, 0, TAU); g.clip();
                gradient(x - 70, y - 142, 140, 284, '#2a4356', '#071322');
                for (let j = 0; j < 8; j++) line([[x - 70, y - 110 + j * 35 + Math.sin(t) * 3], [x + 70, y - 110 + j * 35 + Math.sin(t) * 3]], rgba(i ? a : b, 0.35));
                path([[x - 70, y + 80], [x + 70, y + 10], [x + 70, y + 140], [x - 70, y + 140]], '#030c16'); g.restore();
                for (let j = 0; j < 14; j++) {
                    const angle = j / 14 * TAU, pulse = 1 + Math.sin(t * 2 + j) * 0.03;
                    line([[x + Math.cos(angle) * 73 * pulse, y + Math.sin(angle) * 148 * pulse], [x + Math.cos(angle + 0.055) * 77, y + Math.sin(angle + 0.055) * 151]], color, 2);
                }
            });
            transformed(1000, 568 + Math.sin(t * 0.8) * 5, -0.05, 1, () => {
                path([[-66, -30], [0, -70], [66, -30], [0, 11]], '#b5c6c9', '#6b8895', 3);
                path([[-66, -30], [0, 11], [0, 83], [-66, 41]], '#738e9e', '#c4d9df', 3);
                path([[0, 11], [66, -30], [66, 41], [0, 83]], '#5e7f91', '#c4d9df', 3);
                ellipse(-32, 25, 15, 21, '#cc7899'); ellipse(32, 25, 15, 21, '#cc7899');
                text('♥', -33, 32, 20, '#ecd2df', 'Arial', 'center'); text('♥', 32, 32, 20, '#ecd2df', 'Arial', 'center');
            });
            text('APERTURE / RADIO ACTIVE', 997, 763, 16, rgba(c, 0.55), 'monospace', 'center');
        },
        winter() {
            gradient(0, 0, 1440, 900, '#1f4053', '#0b1d2a');
            glow(1080, 230, 200, c, 0.1); ellipse(1080, 230, 65, 65, '#c7dbca70');
            mountain(620, '#345260', 110, 6); mountain(750, '#1b3545', 50, 31);
            for (let i = 0; i < 10; i++) {
                const x = 530 + i * 100, h = 130 + noise(i) * 135;
                for (let j = 0; j < 4; j++) path([[x, 700 - h + j * 38], [x - 27 - j * 12, 740 - h + j * 38], [x + 27 + j * 12, 740 - h + j * 38]], j % 2 ? '#193744' : '#9bbabc65');
            }
            line([[1240, 720], [1240, 270], [1200, 250], [1160, 270]], '#0a1b26', 11);
            path([[1128, 270], [1190, 270], [1175, 323], [1143, 323]], '#f4c66b'); glow(1158, 300, 170, c, 0.2 + bass * 0.03);
            transformed(880, 423, -0.055, 1, () => {
                rect(-110, -72, 220, 115, '#b6bda8'); rect(-102, -64, 204, 99, '#31535a');
                text('WELCOME TO', 0, -32, 16, '#cfddd0', 'Arial', 'center'); text('PARADISE', 0, 3, 35, '#f1d693', 'Impact', 'center');
                text('POPULATION:  ?_', 0, 24, 12, '#cfddd0', 'monospace', 'center');
                line([[-80, 43], [-80, 275]], '#243e46', 9); line([[80, 43], [80, 275]], '#243e46', 9);
            });
            line([[600, 180], [790, 216], [1050, 190], [1370, 240]], '#122c36', 3);
            for (let i = 0; i < 17; i++) ellipse(625 + i * 43, 196 + Math.sin(i * 0.55) * 22, 4, 7, i % 3 ? b : c);
            for (let i = 0; i < 70; i++) {
                const x = 400 + (noise(i) * 1150 + Math.sin(t * 0.2 + i) * 23), y = (noise(i + 13) * 930 + t * (13 + noise(i) * 18)) % 930;
                ellipse(x, y, 1 + noise(i) * 2.3, 1 + noise(i) * 2.3, '#e9f3ea70');
            }
        },
        sun() {
            rect(0, 0, 1440, 900, '#4c1820');
            const x = 1050, y = 335, rise = Math.sin(t * 0.15) * 8;
            for (let i = 0; i < 22; i++) {
                const angle = i / 22 * TAU;
                path([[x, y], [x + Math.cos(angle) * 1150, y + Math.sin(angle) * 1150], [x + Math.cos(angle + 0.085) * 1150, y + Math.sin(angle + 0.085) * 1150]], i % 2 ? '#b53031' : '#f4b34b33');
            }
            ellipse(x, y + rise, 121 + bass * 4, 121 + bass * 4, '#ffcf76');
            ellipse(x, y + rise, 102, 102, '#f4774b');
            mountain(650, '#75252a', 110, 16); mountain(760, '#391922', 80, 23);
            transformed(1050, 635, -0.04, 1, () => {
                path([[-280, -52], [280, -52], [245, 52], [-260, 52]], '#f7c879');
                text('RED SUN', 0, 16, 67, '#74262b', 'Impact', 'center');
            });
            for (let i = 0; i < 5; i++) {
                const x0 = 630 + i * 164; line([[x0, 750], [x0, 485]], '#461d24', 4);
                path([[x0, 488], [x0 + 84, 500 + Math.sin(t * 0.8 + i) * 8], [x0 + 79, 555], [x0, 545]], '#ce3b36');
            }
        },
        eastern() {
            gradient(0, 0, 1440, 900, '#24434c', '#0c252e');
            ellipse(1170, 205, 73, 73, '#e5d6ae65'); glow(1170, 205, 200, c, 0.06);
            mountain(590, '#47646a', 265, 3, Math.sin(t * 0.12) * 12); mountain(740, '#284950', 220, 40); mountain(910, '#17343c', 200, 7);
            for (let i = 0; i < 4; i++) {
                const y = 400 + i * 90, x = 900 + Math.sin(t * 0.18 + i) * 65;
                glow(x, y, 260, '#c7dad4', 0.045);
            }
            transformed(990, 575, 0, 1, () => {
                rect(-70, -210, 140, 212, '#132e36');
                for (let i = 0; i < 3; i++) {
                    const y = -225 + i * 83, w = 86 + i * 24;
                    path([[-w - 30, y + 18], [-w + 8, y + 2], [0, y - 25], [w - 8, y + 2], [w + 30, y + 18], [w, y + 34], [-w, y + 34]], '#10262f', '#698d88', 2);
                    rect(-w + 20, y + 34, (w - 20) * 2, 41, '#1d4147');
                    for (let j = -1; j <= 1; j++) {
                        rect(j * 35 - 6, y + 42, 12, 20, rgba(c, 0.33 + bass * 0.2));
                        glow(j * 35, y + 52, 20, c, 0.09 + bass * 0.07);
                    }
                }
                line([[0, -272], [0, -250]], '#c1b88b', 3);
            });
            line([[1280, 170], [1260, 400], [1220, 520], [1180, 575]], '#142c32', 8);
            line([[1267, 305], [1160, 270], [1100, 225]], '#142c32', 4);
            for (let i = 0; i < 25; i++) {
                const x = 1120 + noise(i) * 195, y = 180 + noise(i + 6) * 290;
                ellipse(x, y, 5 + noise(i) * 6, 4, rgba(b, 0.45));
            }
            for (let i = 0; i < 18; i++) transformed(600 + (noise(i) * 880 - t * 11 + 1500) % 880, (noise(i + 4) * 880 + t * 10) % 880, t * 0.3 + i, 1, () => ellipse(0, 0, 5, 2, rgba(b, 0.5)));
            line([[770, 602], [1310, 602]], '#adcabf24', 2);
        },
        retro() {
            gradient(0, 0, 1440, 900, '#402d28', '#171a22');
            transformed(1010, 395, -0.025, 1, () => {
                rect(-340, -263, 680, 493, '#6c4d33'); g.strokeStyle = '#c8ab6b'; g.lineWidth = 3; g.strokeRect(-327, -250, 654, 467);
                rect(-302, -226, 500, 411, '#211b29');
                for (let i = 0; i < 20; i++) gradient(-299 + i * 25, -222, 25, 398, i % 2 ? '#67372e' : '#3f2730', '#271d29');
                for (let i = 0; i < 3; i++) {
                    const x = -230 + i * 160;
                    path([[x, -213], [x + 4, -213], [-40 + i * 50, 115], [-150 + i * 50, 115]], rgba(c, 0.09 + bass * 0.02));
                }
                ellipse(-52, 111, 196, 32, '#9e855b66');
                dancer(-52, 105, 1.3, '#d6d0bb', t * 0.75, false);
                line([[-30, 91], [-30, -45]], '#171a20', 4); ellipse(-30, -47, 7, 13, '#1d2429');
                text('LIVE • 1976', -273, -185, 16, c);
                for (let i = 0; i < 2; i++) { ellipse(267, -116 + i * 98, 30, 30, '#332d26', '#beaa79', 3); line([[267, -136 + i * 98], [279, -116 + i * 98]], '#c6b88e', 4); }
                for (let i = 0; i < 12; i++) line([[235, 82 + i * 6], [301, 82 + i * 6]], '#3e3429', 2);
                for (let i = 0; i < 80; i++) line([[-298, -221 + i * 5], [196, -221 + i * 5]], '#0c12231f');
                rect(-270, 235, 50, 24, '#292627'); rect(212, 235, 50, 24, '#292627');
                text('COLOR BROADCAST', -52, 168, 13, b, 'Arial', 'center');
            });
            text('ЭДУАРД ХИЛЬ', 1000, 742, 24, rgba(c, 0.6), 'Georgia', 'center');
        },
        karaoke() {
            gradient(0, 0, 1440, 900, '#25101e', '#0b1420');
            // A rain-soaked neon window, reflected in the polished bar.
            rect(720, 120, 620, 410, '#071725');
            for (let i = 0; i < 11; i++) {
                const x = 732 + i * 55, top = 235 + noise(i) * 165;
                rect(x, top, 45, 530 - top, i % 2 ? '#122336' : '#182134');
                for (let j = 0; j < 5; j++) rect(x + 10, top + 16 + j * 35, 5, 12, rgba(i % 2 ? c : a, 0.22 + air * 0.15));
            }
            glow(1160, 290, 180 + bass * 40, a, 0.18 + bass * 0.18);
            line([[1150, 180], [1270, 180], [1270, 308], [1150, 308], [1150, 180]], rgba(a, 0.85), 4);
            text('BAR', 1210, 236, 28, b, 'Georgia', 'center');
            text('24:00', 1210, 278, 18, a, 'monospace', 'center');
            for (let i = 0; i < 48; i++) {
                const x = 735 + noise(i + 30) * 590, y = 125 + (noise(i) * 400 + t * (35 + noise(i + 6) * 35)) % 390;
                line([[x, y], [x - 3, y + 22 + air * 9]], rgba(c, 0.14), 1);
            }
            for (let i = 0; i < 4; i++) rect(716 + i * 207, 114, 8, 424, '#493135');
            rect(716, 114, 628, 9, '#694846'); rect(716, 530, 628, 9, '#694846');
            // Burgundy curtains frame the tiny stage without covering its singer.
            for (let i = 0; i < 6; i++) {
                gradient(620 + i * 18, 80, 18, 550, i % 2 ? '#64243c' : '#411b31', '#221525');
                gradient(1340 + i * 18, 80, 18, 550, i % 2 ? '#64243c' : '#411b31', '#221525');
            }
            path([[635, 90], [1425, 90], [1380, 158], [1060, 130], [680, 158]], '#4b2035');
            path([[995, 128], [1030, 128], [1210, 635], [810, 635]], rgba(b, 0.055 + bass * 0.055));
            rect(675, 630, 750, 155, '#231821'); ellipse(1050, 639, 220, 35, '#5a323e');
            for (let i = 0; i < 8; i++) line([[675, 657 + i * 16], [1425, 657 + i * 16]], '#70493a33');
            // An original silhouette: pale suit, open burgundy collar, hand on the mic.
            const sway = Math.sin(t * 0.8) * 3;
            transformed(1030 + sway, 635, 0, 1, () => {
                ellipse(0, -270, 28, 34, '#d5a58d');
                path([[-29, -274], [-25, -307], [-5, -315], [22, -306], [29, -275], [12, -291], [-14, -292]], '#161521');
                path([[-24, -235], [24, -235], [52, -115], [-48, -115]], '#bdc0bc', '#777c85', 2);
                path([[-18, -235], [0, -195], [19, -235], [15, -149], [-12, -149]], '#64253d');
                line([[-20, -233], [-5, -200], [-22, -190], [-10, -149]], '#e8ddd0', 3);
                line([[21, -233], [8, -200], [27, -190], [15, -149]], '#e8ddd0', 3);
                line([[-31, -216], [-53, -170], [-37, -133]], '#bdc0bc', 20);
                line([[32, -216], [60, -190], [42, -247]], '#bdc0bc', 19);
                ellipse(40, -247, 9, 12, '#d5a58d');
                line([[-23, -119], [-27, -8]], '#9a9fa6', 23); line([[22, -119], [29, -8]], '#b5b9ba', 24);
                ellipse(-28, -3, 24, 7, '#10131b'); ellipse(30, -3, 25, 7, '#10131b');
                line([[45, -249], [65, -262]], '#d8d2c5', 6); ellipse(66, -263, 8, 10, '#777f87');
                line([[51, -247], [67, -225], [68, 0]], '#464551', 3);
            });
            // The last customer's table: a framed photo and a glass with amber light.
            ellipse(789, 706, 116, 20, '#724739'); rect(781, 715, 15, 100, '#33272d');
            transformed(782, 670, -0.13, 1, () => {
                rect(-34, -58, 68, 69, '#b79b7a'); rect(-28, -52, 56, 55, '#34404a');
                ellipse(0, -33, 9, 11, '#ba9584'); path([[-17, -4], [-12, -20], [12, -20], [17, -4]], '#8b9caa');
            });
            rect(837, 667, 26, 32, '#d5c8a324'); rect(840, 681, 20, 16, rgba(b, 0.65));
            line([[837, 667], [839, 700], [862, 700], [864, 667]], '#d8c7ae', 2);
            glow(851, 688, 35, b, 0.1 + bass * 0.12);
            text('LAST CALL', 1204, 595, 16, rgba(b, 0.5 + bass * 0.15), 'Georgia', 'center');
            text('TONIGHT / ONE MORE SONG', 1030, 782, 18, rgba(b, 0.55), 'Georgia', 'center');
        },
        ultrachurch() {
            gradient(0, 0, 1440, 900, '#24202b', '#0d111b');
            // A pipe-organ cathedral built into a floating industrial arena.
            glow(1050, 330, 360 + bass * 45, a, .16 + bass * .13);
            for (let i = 0; i < 5; i++) {
                const x = 570 + i * 205;
                path([[x - 65, 690], [x - 65, 155], [x, 60], [x + 65, 155], [x + 65, 690]], '#2d2b35', '#54515c', 3);
                path([[x - 42, 630], [x - 42, 174], [x, 108], [x + 42, 174], [x + 42, 630]], '#101522');
                line([[x - 92, 692], [x - 92, 274], [x - 65, 190]], '#3d3945', 9);
            }
            // The rose window turns slowly; the light, not the whole scene, swells.
            transformed(1040, 280, t * .035, 1, () => {
                for (let i = 0; i < 12; i++) {
                    const angle = i * TAU / 12, next = angle + TAU / 12;
                    path([[0, 0], [Math.cos(angle) * 146, Math.sin(angle) * 146],
                        [Math.cos(next) * 146, Math.sin(next) * 146]], rgba(i % 3 ? a : c, .18 + bass * .16), '#84705c', 3);
                }
                ellipse(0, 0, 150, 150, null, b, 7); ellipse(0, 0, 115, 115, null, '#61534e', 3);
                ellipse(0, 0, 36, 36, '#171923', b, 4);
                star(0, 0, 24 + bass * 4, c, -t * .035, 4);
            });
            // Rank upon rank of organ pipes: alternating mouths open with treble.
            for (let side = 0; side < 2; side++) for (let i = 0; i < 9; i++) {
                const x = (side ? 1200 : 620) + i * 19, y = 210 + Math.abs(i - 4) * 32;
                gradient(x, y, 14, 610 - y, '#68626c', '#343442', true);
                rect(x + 3, y + 8, 8, 610 - y - 16, '#9a8d813b');
                rect(x + 2, y + 39, 10, 5 + air * 8, rgba(b, .3 + air * .4));
                ellipse(x + 7, y, 7, 3, '#181b25', '#80756d');
            }
            path([[845, 435], [1040, 388], [1240, 435], [1170, 662], [905, 662]], '#1d202b', '#746253', 3);
            for (let i = 0; i < 3; i++) {
                const y = 493 + i * 31;
                path([[928, y], [1149, y], [1160, y + 23], [917, y + 23]], '#b8b5ae');
                for (let key = 0; key < 18; key++) {
                    const x = 928 + key * 12;
                    line([[x, y], [x - 9, y + 21]], '#34333b', 1);
                    if (![2, 6].includes(key % 7)) rect(x + 4, y, 6, 13, '#171a24');
                }
            }
            for (let i = 0; i < 6; i++) {
                const x = 874 + i * 63, lit = .18 + bass * (.15 + noise(i) * .4);
                rect(x, 447, 14, 8, rgba(a, lit));
            }
            // Three suspended slabs and their reflections on the wire floor.
            perspective('#9fbad0', 680);
            for (let i = 0; i < 3; i++) {
                const x = 740 + i * 260, y = 714 + (i % 2) * 45;
                path([[x - 90, y], [x + 70, y - 23], [x + 120, y + 13], [x - 40, y + 40]], '#3b3844', '#7a6e69', 2);
                path([[x - 40, y + 40], [x + 120, y + 13], [x + 120, y + 32], [x - 40, y + 59]], '#181c29');
                line([[x - 85, y + 4], [x + 68, y - 18]], rgba(a, .4 + bass * .4), 4);
            }
            for (let i = 0; i < 24; i++) {
                const x = 610 + noise(i + 10) * 800, y = 780 - (noise(i) * 720 + t * (14 + air * 13)) % 720;
                rect(x, y, 2, 5 + air * 6, rgba(i % 3 ? b : a, .28 + air * .2));
            }
            text('ULTRACHURCH', 1040, 865, 21, rgba(b, .5), 'Georgia', 'center');
        },
        lanewar() {
            gradient(0, 0, 1440, 660, '#25150f', '#8a4a1f');
            glow(1000, 470, 300 + bass * 90, a, 0.5 + bass * 0.25);
            ellipse(1000, 480, 92 + bass * 10, 92 + bass * 10, rgba(c, 0.85));
            path([[560, 660], [700, 520], [820, 590], [960, 490], [1110, 590], [1240, 510], [1440, 640], [1440, 660]], '#3a2114');
            rect(0, 640, 1440, 260, '#20140c');
            rect(0, 640, 1440, 6, rgba(b, 0.55));
            for (let i = 0; i < 14; i++) rect(600 + i * 62 - (t * 18 % 62), 690 + (i % 2) * 42, 30, 5, '#3a2616');
            // the dial-up desk, and its modem, which is the whole army's morale
            rect(628, 586, 150, 10, '#6c4d33'); rect(638, 596, 10, 44, '#4a3423'); rect(758, 596, 10, 44, '#4a3423');
            rect(654, 526, 88, 60, '#c0c0c0'); rect(662, 533, 72, 44, '#0a1f12');
            text('56K', 698, 561, 18, rgba(b, 0.5 + air * 0.5), 'monospace', 'center');
            for (let i = 0; i < 3; i++) ellipse(760, 516, 8 + i * 12 + bass * 8, 8 + i * 12 + bass * 8, null, rgba(b, 0.4 - i * 0.1), 2);
            // the server tower across the lane, blinking at nobody
            rect(1296, 438, 78, 202, '#b8b8b8'); rect(1304, 448, 62, 30, '#70767d');
            for (let i = 0; i < 5; i++) {
                rect(1306, 490 + i * 26, 58, 16, '#8b9199');
                rect(1352, 494 + i * 26, 8, 8, noise(i + Math.floor(t * 3)) > 0.5 - air * 0.4 ? '#ff5a3c' : '#4a1712');
            }
            // two lines of trolls who have never once discussed this
            const clash = 1000 + Math.sin(t * 0.25) * 34;
            for (let i = 0; i < 6; i++) {
                const hop = Math.abs(Math.sin(t * 5 + i)) * (5 + bass * 16);
                const ours = 790 + (t * 26 + i * 40) % Math.max(40, clash - 810);
                ellipse(ours, 620 - hop, 17, 17, '#f4c430', '#5b3b0c', 3);
                rect(ours - 7, 613 - hop, 5, 5, '#2a1b08'); rect(ours + 3, 613 - hop, 5, 5, '#2a1b08');
                line([[ours - 8, 627 - hop], [ours, 631 - hop], [ours + 9, 625 - hop]], '#2a1b08', 2);
                const theirs = 1280 - (t * 23 + i * 42) % Math.max(40, 1270 - clash);
                ellipse(theirs, 620 - hop, 17, 17, '#d9533f', '#4e120a', 3);
                rect(theirs - 8, 613 - hop, 5, 5, '#2a0b07'); rect(theirs + 2, 613 - hop, 5, 5, '#2a0b07');
                line([[theirs - 8, 630 - hop], [theirs + 8, 630 - hop]], '#2a0b07', 2);
            }
            // where they meet
            glow(clash, 610, 70 + bass * 90, c, 0.3 + bass * 0.5);
            for (let i = 0; i < 5; i++) {
                const spin = t * 2.4 + i * 1.3, reach = 18 + (noise(i) * 34) * (0.5 + bass);
                star(clash + Math.cos(spin) * reach, 604 + Math.sin(spin) * reach, 7 + air * 15, c, spin);
            }
            // the arrows that have never hit anything
            for (let i = 0; i < 6; i++) {
                const go = (t * 0.4 + noise(i + 9)) % 1, x = 790 + go * (clash - 790);
                const y = 600 - Math.sin(go * Math.PI) * (130 + air * 90);
                line([[x - 12, y + 2], [x + 12, y - 2]], rgba(c, 0.75), 2);
            }
            text('DIAL-UP VS THE INTERNET', 900, 742, 24, rgba(c, 0.6), 'Georgia', 'center');
        },
        villain() {
            gradient(0, 0, 1440, 900, '#3a2b55', '#141019');
            glow(1020, 380, 260 + bass * 80, c, 0.35 + bass * 0.2);
            ellipse(1020, 400, 120, 150, a);
            text('ALL CAPS', 1020, 720, 80, b, 'Impact', 'center');
        },
        incursion() {
            const unit = x => Math.min(1, Math.max(0, x));
            const smooth = x => x * x * (3 - 2 * x);
            const cue = (start, end) => smooth(unit((at - start) / (end - start)));
            const pull = cue(63, 94), build = cue(90, 105), heat = cue(78, 104);
            const hit = at - 105, echo = at - 149.8, fade = cue(158, 170.7);
            const hush = cue(142, 143.4) - cue(149.8, 150.15);
            const flash = cue(105, 105.15) * (1 - unit((hit - .15) / 1.5)) ** 4;
            const pulse = cue(149.8, 150) * (1 - unit((echo - .2) / 6)) ** 4;
            const fire = (1 - .8 * hush) * (1 - .96 * fade);

            // A tile of value noise shared by the sky, weather and fractured crust.
            const field = cache.incursion || (cache.incursion = Float32Array.from({ length: 65536 }, (_, i) => noise(i)));
            function grain(x, y) {
                const ix = Math.floor(x), iy = Math.floor(y), u = smooth(x - ix), v = smooth(y - iy);
                const i = (ix + iy * 256) & 65535;
                return (field[i] * (1 - u) + field[(i + 1) & 65535] * u) * (1 - v) +
                    (field[(i + 256) & 65535] * (1 - u) + field[(i + 257) & 65535] * u) * v;
            }
            function clouds(x, y, octaves = 6) {
                let sum = 0, weight = .52;
                for (let i = 0; i < octaves; i++) {
                    sum += (grain(x, y) - .5) * weight;
                    const next = x * 1.72 + y * 1.15;
                    y = y * 1.72 - x * 1.15; x = next; weight *= .55;
                }
                return sum;
            }
            function sprite(name, w, h, paint, x, y, width, height) {
                const image = layer('incursion-' + name, w, h, paint);
                if (image) g.drawImage(image, x, y, width, height);
                else {
                    g.save(); g.translate(x, y); g.scale(width / w, height / h); paint(); g.restore();
                }
            }
            function sky() {
                const image = g.createImageData(720, 450);
                if (!image) return;
                const data = image.data;
                for (let i = 0; i < data.length; i += 4) {
                    const x = i / 4 % 720, y = Math.floor(i / 2880);
                    const dust = clouds(x / 90, y / 84), lane = y + x * .52 - 468 + dust * 130;
                    const veil = Math.exp(-lane * lane / 24000);
                    const mist = veil * (.45 + .8 * dust + clouds(x / 39 + 43, lane / 38));
                    const blue = unit((x - 365) / 260 + dust), d = field[(i / 4) & 65535] * 3;
                    data[i] = 3 + d + mist * (64 - blue * 37);
                    data[i + 1] = 6 + d + mist * (36 + blue * 46);
                    data[i + 2] = 15 + d + mist * (79 + blue * 60);
                    data[i + 3] = 255;
                }
                g.putImageData(image, 0, 0);
            }
            function heavens() {
                sprite('sky', 720, 450, sky, 0, 0, 1440, 900);
                for (let i = 0; i < 4600; i++) {
                    const x = noise(i) * 1440, y = noise(i + 5100) * 900, r = .45 + noise(i + 9200) ** 5 * 1.65;
                    if (r > 2) glow(x, y, r * 4, i % 3 ? '#78baff' : '#ffcd9a', .3);
                    rect(x, y, r, r, i % 5 ? '#c6e3ff99' : '#ffe5caab');
                }
            }
            // Project onto a hemisphere once. z compresses the coastlines and cloud
            // bands near the limb; light and the water's half-vector share a sun.
            function world(side) {
                const image = g.createImageData(448, 448);
                if (!image) { ellipse(224, 224, 200, 200, '#17467a'); return; }
                const data = image.data, lx = side < 0 ? .8 : -.91, ly = side < 0 ? -.6 : -.415;
                for (let i = 0; i < data.length; i += 4) {
                    const x = (i / 4 % 448 - 223.5) / 200, y = (Math.floor(i / 1792) - 223.5) / 200;
                    const r = Math.sqrt(x * x + y * y), facing = x * lx + y * ly;
                    const rim = Math.exp(-Math.abs(1 - r) * 76) * (.04 + unit(.15 + facing));
                    if (r > 1) {
                        data[i] = 75; data[i + 1] = 159; data[i + 2] = 255; data[i + 3] = rim * 255;
                        continue;
                    }
                    const z = Math.sqrt(1 - r * r), light = facing - .22 * z;
                    const day = Math.sqrt(unit(light * 1.12 + .13)) * smooth(unit(3.7 * light + .52));
                    const night = unit(-light * 4), dusk = Math.exp(-Math.abs(light) * 10);
                    const u = x * 4.8 / (1 + z) + side * 61, v = y * 4.8 / (1 + z);
                    const relief = clouds(u, v, 7), land = unit((relief - .035) * 80);
                    const sand = unit(.4 + clouds(u * 3, v * 3) * 2.4 - y * .45);
                    const shelf = Math.exp(-Math.abs(relief - .035) * 52);
                    const swirl = clouds(u * .85, v * .85 + 58, 4);
                    const vapor = clouds(u * 2.1 + swirl * 2, v * 4.5 + swirl * 5);
                    const cloud = unit((vapor + Math.abs(y) ** 5 * .38 - .03) * 4.3);
                    const spec = Math.pow(unit(.78 * facing + .626 * z), 44) * (1 - land) * (1 - cloud);
                    const city = land * night * unit((grain(u * 6 + swirl, v * 6) - .49) * 4) *
                        (field[(i / 4) & 65535] ** 11 + .06) * (1 - cloud * .7);
                    const haze = (1 - z) ** 3 * (.09 + day) + rim;
                    const sun = day * (1 - cloud), white = day * cloud * 244 + spec * 245;
                    data[i] = 3 + sun * (8 + land * (36 + sand * 144)) + white + haze * 108 + city * 355 + dusk * 9;
                    data[i + 1] = 7 + sun * (59 + shelf * 74 + land * (30 + sand * 65)) + white + haze * 178 + city * 217 + dusk * 15;
                    data[i + 2] = 17 + sun * (126 + shelf * 52 - land * (82 - sand * 60)) + white + haze * 240 + city * 77 + dusk * 27;
                    data[i + 3] = 255;
                }
                g.putImageData(image, 0, 0);
            }
            // Distance to the boundary between two tectonic plates, warped by turbulence.
            function fault(x, y) {
                let first = 9, second = 9;
                for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                    const u = Math.floor(x) + i, v = Math.floor(y) + j, k = (u + v * 256) & 65535;
                    const d = (x - u - field[k]) ** 2 + (y - v - field[k ^ 853]) ** 2;
                    if (d < first) { second = first; first = d; }
                    else if (d < second) second = d;
                }
                return Math.sqrt(second) - Math.sqrt(first);
            }
            function crust(side = 0) {
                const image = g.createImageData(480, 480);
                if (!image) return;
                const data = image.data;
                for (let i = 0; i < data.length; i += 4) {
                    const x = (i / 4 % 480 - 239.5) / 202, y = (Math.floor(i / 1920) - 239.5) / 202;
                    const distance = Math.sqrt(x * x + y * y);
                    if (distance > (side ? 1 : 1.14) || side * x > .64) continue;
                    const grit = clouds(x * 9 + side * 41, y * 9), r = distance + grit * .25;
                    const u = x * 3.5 + grit * .85, v = y * 3.5 + clouds(x * 6, y * 6 + 19) * .9;
                    const seam = fault(u + side * 8, v), edge = unit((r - .83) * 6);
                    if (side) {
                        const crack = Math.exp(-seam * 24) * (1.15 + grit * 2) + .46 * Math.exp(-seam * 6);
                        data[i] = 370 * crack; data[i + 1] = 121 * crack ** 2; data[i + 2] = 33 * crack ** 3;
                        data[i + 3] = 255 * unit(.85 - x * side * 1.5 - y * y * .55 + grit * .6);
                        continue;
                    }
                    if (r > 1.04) continue;
                    const split = Math.abs(v + u * .53 + .6 * Math.sin(u * 2) + grit * 2);
                    const pool = Math.exp(-split * 2) * (1.1 - .6 * r);
                    const lava = (Math.exp(-seam * 23) + .33 * Math.exp(-seam * 5)) * (.8 + grit * 2 + pool) +
                        pool * 1.5 + edge * (.58 + grit * 2) + .06 + grit * .34;
                    data[i] = 300 * lava; data[i + 1] = 112 * lava ** 2; data[i + 2] = 8 + 30 * lava ** 3;
                    data[i + 3] = 255 * unit((1.04 - r) * 22);
                }
                g.putImageData(image, 0, 0);
            }
            function flare(x, y, w, h, color, power) {
                g.save(); g.translate(x, y); g.scale(1, h / w); glow(0, 0, w, color, power); g.restore();
            }
            // Wind shears this second, translucent cloud deck into tidal tails.
            function cirrus() {
                const image = g.createImageData(240, 240);
                if (!image) return;
                const data = image.data;
                for (let i = 0; i < data.length; i += 4) {
                    const x = (i / 4 % 240 - 120) / 120, y = (Math.floor(i / 960) - 120) / 120;
                    const edge = unit((1 - x * x - y * y) * 3);
                    const wisp = clouds(x * 2, y * 15 + clouds(x * 2, y * 4, 4) * 3, 5);
                    data[i] = 186; data[i + 1] = 220; data[i + 2] = 255;
                    data[i + 3] = 255 * edge * unit((wisp - .05) * 4);
                }
                g.putImageData(image, 0, 0);
            }
            function cracks(side) {
                // Diffuse front advancing from the near limb. Clear and repaint the
                // same small mask for each hemisphere, even when seeking backwards.
                const plate = layer('incursion-fault' + side, 480, 480, () => crust(side));
                const mask = layer('incursion-mask', 480, 480, () => {});
                const reach = 411 * Math.sqrt(build);
                if (!plate || !mask) {
                    glow(-side * 200, 0, reach, '#ff3503', build * .6);
                    return;
                }
                const ctx = mask.getContext('2d'), origin = 240 - side * 202;
                const front = ctx.createRadialGradient(origin, 240, reach * .45, origin, 240, reach);
                front.addColorStop(0, '#fff'); front.addColorStop(1, '#fff0');
                ctx.save(); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(plate, 0, 0);
                ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = front; ctx.fillRect(0, 0, 480, 480); ctx.restore();
                g.save(); g.globalCompositeOperation = 'source-over';
                g.globalAlpha = (.67 + build * .28) * cue(90, 94);
                g.drawImage(mask, -238, -238, 476, 476);
                g.globalCompositeOperation = 'lighter'; g.globalAlpha = (.27 + bass * .63) * cue(90, 94);
                g.drawImage(mask, -238, -238, 476, 476); g.restore();
            }
            function approach() {
                const drift = unit(at / 105) ** 1.8, gap = (1 - drift) * (145 - 23 * pull);
                g.rotate(-.63 + .25 * drift);
                for (const side of [-1, 1]) {
                    const radius = (side < 0 ? 161 : 130) + 54 * drift;
                    transformed(side * (radius + gap), 0, 0, radius / 200, () => {
                        g.globalCompositeOperation = 'source-over';
                        transformed(0, 0, side * (.14 - .003 * at), 1, () => {
                            sprite('earth' + side, 448, 448, () => world(side), -224, -224, 448, 448);
                        });
                        g.globalCompositeOperation = 'lighter';
                        glow(-side * 167, -96, 138, '#459dff', (.15 + bass * .28) * (1 - heat));
                        transformed(-side * (95 + 21 * pull), -18, .12 * Math.sin(at * .09), 1, () => {
                            g.globalAlpha = (.18 + .47 * pull) * (1 - heat * .83);
                            const reach = 91 + 52 * pull;
                            sprite('cirrus', 240, 240, cirrus, -reach, -123, reach * 2, 246);
                        });
                        if (build) cracks(side);
                        if (pull) {
                            glow(-side * 198, 0, 103, '#65b9ff', pull * (.26 + bass * .25) * (1 - heat));
                            glow(-side * 160, 0, 237, '#ff3603', heat * (.37 + bass * .23));
                            flare(-side * 200, 0, 21, 99, b, pull * (.38 + bass * .42));
                        }
                    });
                }
                if (pull < 1) {
                    const orbit = -74 + 64 * Math.sin(at * .043), altitude = 203 + 36 * Math.cos(at * .043);
                    transformed(orbit * (1 - pull), altitude * (1 - pull), -.28, 1 - pull * .96, () => {
                        g.globalCompositeOperation = 'source-over';
                        const moon = g.createRadialGradient(-3, 8, 13, -3, 8, 26);
                        moon.addColorStop(0, '#060913'); moon.addColorStop(.56, '#253041'); moon.addColorStop(1, '#fff1cf');
                        ellipse(0, 0, 18, 18, moon);
                        glow(7, -16, 32, '#9ac6ff', .18 + bass * .12);
                    });
                }
                if (!pull) return;
                for (let i = 0; i < 82; i++) {
                    const side = i % 2 ? 1 : -1, p = (noise(i) + at * .075) % 1;
                    const x = side * ((1 - p) * (gap + 31) + Math.sin(p * Math.PI) * 21);
                    const y = (noise(i + 80) - .5) * (1 - p) * 570 + 14 * Math.cos(i + at);
                    const size = .5 + noise(i + 190) ** 5 * 4;
                    g.globalAlpha = pull * Math.sin(p * Math.PI);
                    line([[x, y], [x * 1.07, y * 1.1]], '#ffba8355', size * .65);
                    ellipse(x, y, size, size * .68, i % 4 ? '#ffc584' : c);
                }
                g.globalAlpha = pull;
                for (let i = 0; i < 22; i++) {
                    const y = (noise(i + 15) - .5) * 207, bend = Math.sin(at * 1.8 + i) * 33;
                    const x = gap + 6 + y * y / 342;
                    g.beginPath(); g.moveTo(-x, y);
                    g.bezierCurveTo(-gap * .5, bend, gap * .5, -bend, x, -y * .88);
                    g.lineWidth = .65 + noise(i + 40) * 2;
                    g.strokeStyle = rgba(i % 3 ? b : c, (.1 + heat * .26) * (.5 + bass)); g.stroke();
                }
                glow(0, 0, 96 + 48 * build, '#ff5017', heat * (.35 + bass * .25));
                flare(0, 0, 45 + gap, 12 + build * 12, '#ffb553', heat * (.46 + bass * .53));
                flare(0, 0, 12 + bass * 12, 189, '#fff1c7', build * .87);
            }
            // The left edge of each basalt shard faces the molten core.
            function basalt(seed) {
                const image = g.createImageData(48, 48);
                if (!image) return;
                const data = image.data;
                for (let i = 0; i < data.length; i += 4) {
                    const x = (i / 4 % 48 - 23.5) / 24, y = (Math.floor(i / 192) - 23.5) / 24;
                    const rough = clouds(x * 3 + seed * 7, y * 3, 5);
                    const edge = x * x + (1 + seed * .21) * y * y + rough * .7;
                    if (edge > .68) continue;
                    const lit = unit((.21 - x) * edge * 2.25 + rough * .64 + .05);
                    data[i] = 12 + 251 * lit; data[i + 1] = 10 + 147 * lit ** 2;
                    data[i + 2] = 17 + 60 * lit ** 3; data[i + 3] = 255;
                }
                g.putImageData(image, 0, 0);
            }
            function fragment(x, y, size, angle, seed) {
                transformed(x, y, angle, size, () => {
                    g.globalCompositeOperation = 'source-over';
                    sprite('chip' + seed % 9, 48, 48, () => basalt(seed % 9), -1, -1, 2, 2);
                });
            }
            // Far and near halves of the same belt pass behind and over the globe.
            function belt() {
                g.translate(550, 215); g.globalCompositeOperation = 'lighter';
                for (let i = 0; i < 138; i++) {
                    const r = 270 + noise(i + 71) ** 2 * 235;
                    const start = noise(i) * TAU;
                    g.beginPath(); g.ellipse(0, 0, r, r * .37, 0, start, start + noise(i + 381) * 3);
                    g.lineWidth = i % 5 ? .8 + noise(i + 84) * 2 : 16;
                    g.strokeStyle = i % 5 ? '#ff711c36' : '#ff350509'; g.stroke();
                }
                for (let i = 0; i < 5400; i++) {
                    const theta = noise(i + 800) * TAU, r = 267 + noise(i) ** 2 * 220 + noise(i + 5) * 24;
                    const x = r * Math.cos(theta), y = r * .37 * Math.sin(theta) + (noise(i + 223) - .5) * 24;
                    const size = .5 + noise(i + 54) ** 6 * 2.6;
                    rect(x, y, size * 1.6, size, i % 5 ? '#ff681394' : '#ffdf98bf');
                }
            }
            function spray() {
                g.translate(440, 440); g.globalCompositeOperation = 'lighter';
                for (let i = 0; i < 2300; i++) {
                    const angle = noise(i + 301) * TAU, x = Math.cos(angle), y = Math.sin(angle);
                    const r = 121 + noise(i + 98) * 86 + noise(i) ** 1.4 * (105 + 97 * y * y);
                    const size = noise(i + 238) ** 4;
                    const end = r + 2 + 26 * size;
                    line([[r * x, r * y], [end * x, end * y]], i % 3 ? '#ff4f094a' : '#ffcb7859', .5 + size);
                    if (i % 7 === 0) glow(r * x, r * y, 6 + 16 * size, '#ff520c', .26);
                    else rect(r * x, r * y, 1 + 3 * size, 1 + 2 * size, '#ffb663bd');
                }
            }
            function aftermath() {
                // Integrate the slowdown analytically so backward seeks retrace the ejecta.
                const age = hit - .93 * Math.min(7.8, Math.max(0, hit - 37));
                const spread = 1 - Math.exp(-age * .15), spin = age * .017;
                const power = fire * (.68 + bass * .32);
                const scale = .55 + spread * .45 + .002 * age + cue(149.8, 152) * .066;
                const radius = 229 - spread * 34 - age * .75;
                const ring = layer('incursion-belt', 1100, 430, belt);
                g.rotate(-.39 + .14 * Math.sin(spin * 2));
                glow(0, 0, 497, '#ff3c05', power * .54);
                const blast = 1 - cue(106, 113);
                if (blast) {
                    const reach = 360 + 410 * (1 - Math.exp(-age * .58));
                    g.globalAlpha = blast;
                    sprite('spray', 880, 880, spray, -reach, -reach, reach * 2, reach * 2);
                }
                for (const near of [false, true]) {
                    g.globalAlpha = .24 + power * .76;
                    if (ring) g.drawImage(ring, 0, near ? 215 : 0, 1100, 215,
                        -550 * scale, near ? 0 : -215 * scale, 1100 * scale, 215 * scale);
                    for (let i = 0; i < 94; i++) {
                        const orbit = noise(i) * TAU + spin * (1.3 + noise(i + 86) * 2);
                        const depth = Math.sin(orbit);
                        if ((depth > 0) !== near) continue;
                        const r = scale * (265 + noise(i + 29) * 224);
                        const x = Math.cos(orbit) * r, y = depth * r * .37 + (noise(i + 719) - .5) * 84;
                        const size = 2 + (14 + depth * 6) * noise(i + 39) ** 4;
                        fragment(x, y, size, Math.atan2(y, x) + .64 * Math.sin(i + spin * 5), i);
                    }
                    if (near) break;
                    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
                    const shadow = g.createRadialGradient(0, 0, radius * .85, 0, 0, radius * 1.03);
                    shadow.addColorStop(0, '#040711'); shadow.addColorStop(1, '#04071100');
                    ellipse(0, 0, radius * 1.03, radius * 1.03, shadow);
                    g.globalCompositeOperation = 'lighter';
                    transformed(0, 0, spin, radius / 202, () => {
                        g.globalAlpha = .04 + power * .96;
                        sprite('crust', 480, 480, crust, -240, -240, 480, 480);
                        g.globalAlpha = 1;
                        flare(0, 0, 217, 88, '#ff4a02', power * .63);
                        glow(0, 0, 134, '#ff8b16', power * (.5 + pulse * .45));
                        g.globalAlpha = .21 + power * .79;
                        for (let i = 0; i < 42; i++) {
                            const angle = i * 2.4 + spin * noise(i) * .25, r = 190 + noise(i + 320) * 47;
                            fragment(r * Math.cos(angle), r * Math.sin(angle), 3 + noise(i + 111) ** 2 * 17, angle + i, i);
                        }
                    });
                }
                g.globalAlpha = 1;
                for (let i = 0; i < 170; i++) {
                    const theta = noise(i + 31) * TAU + spin * noise(i + 800), speed = noise(i) * 420;
                    const r = 44 + (1 - Math.exp(-age * .68)) * (90 + speed) + age * (noise(i + 919) * 5 - 1.6);
                    const x = Math.cos(theta), y = Math.sin(theta), tail = 2 + speed * .18 * Math.exp(-age * .46);
                    g.globalAlpha = (.14 + power * .86) * (.65 + .34 * Math.sin(2 * age + i));
                    line([[r * x, r * y], [(r - tail) * x, (r - tail) * y]], i % 3 ? '#ff7324' : '#ffe0a3', 1 + noise(i + 81) * 2);
                    if (!(i % 6)) glow(r * x, r * y, 11, '#ff4a10', .6);
                }
                g.globalAlpha = 1;
            }
            function wave(age, strength) {
                if (age <= 0 || age >= 9) return;
                const r = 36 + 334 * Math.sqrt(age), power = (1 - age / 9) ** 2 * strength;
                if (age < 4) {
                    g.save(); g.scale(1, .77);
                    const shock = g.createRadialGradient(0, 0, r * .7, 0, 0, r * 1.06);
                    shock.addColorStop(0, '#ff2f0000'); shock.addColorStop(.73, '#ff430040');
                    shock.addColorStop(.83, '#ffb05fb0'); shock.addColorStop(1, '#ff621500');
                    g.globalAlpha = power * (1 - age / 4);
                    ellipse(0, 0, r, r, null, shock, r * .6); g.restore();
                }
                ellipse(0, 0, r, r * .77, null, rgba('#fff1b8', power), 3);
                ellipse(0, 0, r * .92, r * .71, null, rgba(b, power * .45), 1.5);
            }

            // Stagger the one-off texture work during playback, never on the downbeat.
            // Each draw site can still build its own layer on a direct seek.
            if (at >= 54 && at < 56) layer('incursion-fault-1', 480, 480, () => crust(-1));
            if (at >= 57 && at < 59) layer('incursion-fault1', 480, 480, () => crust(1));
            if (at >= 60 && at < 62) layer('incursion-crust', 480, 480, crust);
            if (at >= 67 && at < 69) layer('incursion-belt', 1100, 430, belt);
            if (at >= 71 && at < 73) layer('incursion-spray', 880, 880, spray);

            const pan = cue(0, 105) * 35;
            g.save(); g.translate(-pan, -.4 * pan); g.scale(1 + pan / 1200, 1 + pan / 1200);
            sprite('heavens', 1440, 900, heavens, 0, 0, 1440, 900);
            g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 22; i++) {
                const x = noise(i + 871) * 1440, y = noise(i + 294) * 900;
                const power = .34 + air * .22 + Math.sin(t * 1.4 + i) * .18;
                glow(x, y, 10 + 9 * air, '#86bcff', power * .52);
                flare(x, y, 2, 6, c, power); flare(x, y, 8, 1, c, power);
            }
            g.restore();
            if (hush || fade) rect(0, 0, 1440, 900, rgba('#020510', .52 * hush + .28 * fade));
            g.save(); g.globalCompositeOperation = 'lighter';
            const sun = 1 - .91 * heat + fade * .39;
            glow(938, 263, 236, '#ff994b', .29 * sun);
            glow(938, 263, 76, '#ffae5c', .63 * sun);
            glow(938, 263, 30, '#fff7d9', sun);
            flare(938, 263, 291, 3, '#ffb981', sun * .56);
            flare(938, 263, 2, 81, c, sun * .58);
            ellipse(938, 263, 9, 9, rgba('#fffbe9', sun));
            const shake = (1 + 2 * bass) * build * Math.exp(-Math.max(0, hit)) + 7 * flash;
            g.translate(985 + shake * Math.sin(at * 47), 415 + shake * Math.sin(at * 61));
            g.save();
            if (hit < .15) approach(); else aftermath();
            g.restore();
            wave(hit, 1); wave(echo, .65);
            if (flash || pulse) {
                glow(0, 0, 560, '#ffaf54', flash + .53 * pulse);
                flare(0, 0, 800, 54, '#fff2c7', flash + .7 * pulse);
                rect(-1010, -450, 1480, 960, rgba('#fff9ea', flash));
            }
            g.restore();
        }
    };
    window.MusicScenes = {
        modes: Object.freeze(Object.keys(scenes)),
        render(context, state) {
            g = context; t = state.time; bass = state.low; air = state.high; [a, b, c] = state.colors;
            at = Number(state.at) || 0; dur = Number(state.duration) || 0;
            g.save(); (scenes[state.mode] || scenes.space)(); g.restore();
        }
    };
})();

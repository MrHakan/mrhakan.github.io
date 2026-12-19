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
            const ink = '#0d0a17', green = '#29966e', pine = '#114c47', mint = '#7be5aa';
            const steel = '#a6b4bd', shade = '#505768', light = '#ebf4eb', gold = '#ffca36';
            const dusk = Math.min(1, Math.max(0, (at - 111) / 4));
            const live = 1 - dusk, kick = bass * live, fizz = air * live;
            // The plates are registered to the artboard, even when cropped to a small cel.
            function cel(key, x, y, w, h, paint) {
                const image = layer('villain:' + key, w, h, () => {
                    g.translate(-x, -y); g.lineJoin = 'round'; g.lineCap = 'round'; paint();
                });
                if (image) g.drawImage(image, x, y, w, h);
                else paint();
            }
            // Lines, quadratic folds and cubic sweeps in a single ink contour.
            function shape(fill, weight, start, ...segments) {
                g.beginPath(); g.moveTo(...start);
                for (const s of segments) {
                    if (s.length === 2) g.lineTo(...s);
                    else if (s.length === 4) g.quadraticCurveTo(...s);
                    else g.bezierCurveTo(...s);
                }
                if (fill) { g.closePath(); g.fillStyle = fill; g.fill(); }
                if (weight) { g.strokeStyle = ink; g.lineWidth = weight; g.stroke(); }
            }
            function rivet(x, y, r = 8) {
                ellipse(x - 2, y + 2, r + 2, r + 1, ink);
                ellipse(x, y, r, r, shade, ink, 2);
                ellipse(x + 1, y - r * .25, r * .72, r * .62, steel);
                ellipse(x + r * .25, y - r * .43, r * .33, r * .27, light);
            }
            g.lineJoin = 'round'; g.lineCap = 'round';
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            rect(0, 0, 1440, 900, '#7964ad');
            // Tapered action lines end well short of the eyes.
            for (let i = 0; i < 64; i++) {
                const angle = i * TAU / 64 + noise(i) * .06;
                const end = 425 + noise(i + 72) * 400 - kick * 118;
                transformed(1030, 340, angle, 1, () => {
                    path([[end, 0], [1210, -4], [1210, 9 + 22 * noise(i + 21)]],
                        rgba(i % 3 ? '#392456' : '#ffe7bb', .22 + .34 * kick));
                });
            }
            function smoke() {
                // A rolling bank of red smoke with pockets of loose printer's ink.
                const banks = [[-50,310,158],[90,355,97],[170,413,74],[261,443,60],[338,440,42],
                    [398,403,60],[448,382,34],[509,335,63],[587,317,46],[635,285,34],[700,252,60],
                    [777,302,74],[832,334,60],[1200,451,130],[1320,383,85],[1388,321,63],[1485,233,112]];
                for (const [x, y, r] of banks) {
                    for (let j = 0; j < 9; j++) {
                        const angle = noise(x + j) * 3.8 - 3.4, d = r + 10 + noise(y - j) * 72;
                        const size = 2 + 21 * noise(x - j - 9) ** 3;
                        ellipse(x + Math.cos(angle) * d, y + Math.sin(angle) * d, size, size, ink);
                    }
                }
                for (const [color, extra, dy] of [[ink,7,40], [ink,6,0], ['#b63250',0,40], ['#ff6254',0,0]]) {
                    for (const [x, y, r] of banks) {
                        ellipse(x, y + dy, r + extra, r + extra, color);
                        ellipse(x - 16, y + r + dy, r * 1.32 + extra, r + extra, color);
                    }
                }
                for (const [x, y, r] of banks) transformed(x, y, -.32, r / 100, () => {
                    shape('#ff9c72', 0, [-78,-45], [-58,-96,6,-90], [-39,-81,-78,-45]);
                    shape(ink, 0, [49,-89], [88,-74,102,-26], [83,-64,49,-89]);
                    shape('#b63250', 0, [-43,135], [-17,158,39,146,52,113], [50,146,10,174,-43,135]);
                });
                // Flecks on the underside break up the long scalloped shadow.
                for (let i = 0; i < 37; i++) {
                    const x = 181 + noise(i) * 444, y = 730 - x * .45 + noise(i - 9) * 66;
                    const size = 2 + 14 * noise(i + 56) ** 3;
                    ellipse(x, y, size * 1.1, size, ink);
                }
            }
            const breath = live * Math.sin(t * .77);
            g.save(); g.translate(8 * live * Math.sin(t * .32), 54 * dusk - 37 * kick + breath * 9);
            g.scale(1, 1 + .063 * kick);
            cel('smoke', -16, 0, 1472, 730, smoke); g.restore();
            // Smaller lobes billow independently of the main plume.
            for (const [x,y,r] of [[435,347,24],[540,273,34],[601,213,12],[1383,270,31],[1425,220,19]]) {
                const puff = r * (1 + .19 * kick + .07 * breath);
                transformed(x, y + 54 * dusk - 22 * kick + live * Math.sin(t + x) * 8, 0, puff / 32, () => {
                    ellipse(0,0,32,34,'#ff6254',ink,5);
                    if (r > 15) ellipse(1,33,30,24,'#ff6254');
                    shape('#ffb57b', 0, [-24,-8], [-15,-34,12,-24], [0,-23,-24,-8]);
                    ellipse(-26,-55,5,6,ink);
                });
            }

            // Dry brush cuts in the deep folds and along the bevels of the steel.
            function hatch(x, y, angle, length, count, color = ink) {
                transformed(x, y, angle, 1, () => {
                    for (let i = 0; i < count; i++) {
                        const h = i * 5, w = length * (.6 + noise(i) * .4) * (1 - .6 * i / count);
                        path([[0,h],[w,h-7],[0,h+2.6]],color);
                    }
                });
            }
            function mask() {
                // The left temple turns away into the hood. The face seam sits off-centre.
                shape(shade, 10, [-161,-48], [-125,-128], [-54,-217,93,-203,144,-113],
                    [169,-45], [151,56], [124,126], [57,185], [-5,192], [-127,132], [-166,48]);
                shape(steel, 5, [-121,-106], [-83,-195,83,-215,142,-113], [101,-63], [9,-49]);
                shape(shade, 0, [-118,-105], [-64,-205,65,-172], [-19,-159,-31,-78]);
                shape(light, 0, [17,-131], [38,-173,97,-154,110,-124], [77,-143,43,-110]);
                path([[-163,-34],[-118,1],[-100,55],[-98,145],[-128,126],[-159,47]], ink);
                path([[-160,-23],[-129,8],[-114,52],[-117,118],[-144,66]], '#29283a');
                shape(steel, 6, [-122,-13], [140,-17], [141,43], [116,72], [110,130], [54,175],
                    [9,181], [-108,128], [-104,55], [-126,23]);
                path([[-118,2],[26,16],[23,169],[-90,119],[-93,46]], shade);
                path([[-90,24],[4,38],[-22,46],[-54,63],[-66,124],[-88,115]], steel);
                path([[60,36],[136,3],[129,38],[104,67],[98,115],[87,128],[91,59]], light);
                shape(ink, 0, [-96,53], [-72,43,-35,45], [-72,48,-96,53]);
                path([[104,59],[122,42],[102,86]], ink);
                // Short, inset vertical flutes, bevelled at the lips.
                path([[-54,124],[-47,78],[-19,60],[61,60],[84,80],[85,123],[56,142],[-24,136]], ink, ink, 4);
                path([[-43,80],[-17,66],[58,66],[77,81],[53,74],[-16,74]], light);
                for (let i = 0; i < 8; i++) {
                    const x = -37 + i * 15, base = 123 + Math.min(i, 7 - i) * 2;
                    path([[x,81],[x+6,79],[x+6,base],[x-2,base-3]], i < 4 ? shade : steel);
                    line([[x+5,81],[x+4,base-10]], i < 4 ? steel : light, 2);
                }
                path([[-36,142],[17,151],[62,147],[42,170],[10,175]], shade);
                path([[21,150],[59,146],[34,156],[19,174]], light);
                // Brow plates, square sockets and a sidelong stare.
                shape(steel, 6, [-154,-49], [-124,-127], [-56,-103,21,-87], [28,-8], [-8,28], [-127,10]);
                shape(steel, 6, [21,-87], [91,-99,141,-129], [163,-53], [145,13], [49,28], [26,-4]);
                shape(shade, 0, [-146,-54], [-123,-119], [-87,-100,-34,-90], [-98,-91], [-113,5]);
                shape(light, 0, [31,-82], [91,-90,139,-121], [128,-99], [47,-76]);
                path([[-120,-80],[-3,-55],[1,13],[-129,-4]], shade, ink, 4);
                path([[49,-55],[140,-79],[145,0],[48,14]], shade, ink, 4);
                path([[-111,-68],[-10,-45],[-9,3],[-119,-10]], ink);
                path([[56,-45],[135,-67],[137,-9],[56,4]], ink);
                shape('#fffde7', 0, [-104,-49], [-14,-30], [-14,-6], [-110,-17]);
                shape('#fffde7', 0, [60,-29], [130,-50], [131,-15], [60,-5]);
                ellipse(-75,-30,18,17,ink); ellipse(83,-24,16,17,ink);
                ellipse(-70,-34,4,4,light); ellipse(87,-28,4,4,light);
                path([[-122,-86],[-30,-69],[2,-54],[-92,-78]], light);
                path([[54,-54],[66,-64],[135,-85]], light);
                path([[-124,1],[-28,14],[-4,23],[-107,8]], light);
                path([[60,17],[138,5],[73,22]], light);
                path([[13,-48],[37,-48],[44,5],[70,44],[-20,42],[9,5]], steel, ink, 5);
                path([[13,-41],[26,-42],[29,8],[-13,37],[13,3]], shade);
                path([[28,-42],[34,-41],[41,9],[59,35],[30,9]], light);
                path([[-15,41],[30,11],[66,43],[22,53]], shade, ink, 4);
                path([[30,16],[58,40],[30,35]], steel);
                // Nicks across the grain and a thin reflected edge on the shadow side.
                path([[-135,16],[-113,49],[-114,110],[-119,58]], shade);
                path([[-109,126],[-79,134],[-52,150]], light);
                path([[150,-73],[159,-50],[147,-7]], light);
                path([[82,-102],[103,-137],[95,-114],[112,-126]], shade);
                path([[-67,74],[-44,44],[-56,66]], light);
                hatch(-101,85,.16,20,6); hatch(-67,-91,-.4,22,3,shade);
                hatch(56,141,2.47,24,3); hatch(6,-70,.57,12,3,shade);
                for (const [x,y] of [[-96,-99],[-26,-79],[65,-78],[119,-99],[-80,77],[-81,116],[101,100],[-38,150],[71,148]]) rivet(x,y,7);
            }
            // Hand-cut bubble caps. Print the drop, keyline and face in separate passes.
            function masthead() {
                const letters = {
                    A: [[1,78],[9,40,22,10],[26,-2,53,-2,57,9],[76,79],[77,92,47,89],[43,74],[29,75],[25,89],[-2,96,1,78]],
                    L: [[4,5],[14,-3,35,2],[32,57],[59,54],[67,61,60,86],[23,95,3,87],[-2,69,4,5]],
                    C: [[70,19],[72,32,47,35],[43,15,29,34,32,56],[34,69,47,64,50,49],[73,48,72,60],
                        [70,98,-1,114,1,52],[-1,-6,60,-14,70,19]],
                    P: [[4,7],[21,-1,52,-6,67,13],[87,39,62,66,35,65],[33,87],[16,95,3,89],[-1,56,4,7]],
                    S: [[66,12],[72,19,54,33],[39,15,20,28,47,35],[90,47,72,96,28,92],
                        [9,91,-4,83,0,74],[12,58],[31,75,54,62,27,56],[-35,36,27,-26,66,12]]
                };
                const layout = [['A',39,2,-.08],['L',115,0,.035],['L',182,-7,.09],
                    ['C',0,88,-.11],['A',72,80,.03],['P',145,76,.07],['S',211,85,-.06]];
                g.transform(1,0,-.17,1,0,0);
                for (const drop of [15, 9, 0]) for (const [letter,x,y,angle] of layout) {
                    transformed(x - drop * .35, y + drop, angle, 1, () => {
                        if (drop) {
                            shape(drop === 9 ? '#ec4132' : ink, drop === 9 ? 4 : 14, ...letters[letter]);
                            return;
                        }
                        const fill = g.createLinearGradient(0,0,8,91);
                        fill.addColorStop(0,'#fff683'); fill.addColorStop(.55,'#ffd527');
                        fill.addColorStop(.56,'#ffad20'); fill.addColorStop(1,'#ff7221');
                        shape(fill, 6, ...letters[letter]);
                        if (letter === 'A') path([[31,54],[39,26],[43,54]],ink,ink,3);
                        if (letter === 'P') shape(ink,2,[34,21],[54,20,48,44,33,43]);
                        if (letter === 'L') shape('#fffdda',0,[10,10],[28,7],[14,16],[9,50]);
                        else shape('#fffdda',0,[21,21],[31,4,48,9],[32,12,21,21]);
                    });
                }
                path([[47,198],[263,190],[255,224],[49,228]],ink,ink,5);
                text('MADVILLAIN',152,219,25,'#fff3c5','Arial Black, Arial','center');
                path([[14,77],[-27,53],[3,54],[-17,25],[29,68],[4,62]],gold,ink,4);
                path([[254,63],[290,21],[276,51],[313,48],[268,74],[280,60]],gold,ink,4);
            }
            function cloak() {
                shape(green, 11, [377,932], [423,726,553,588,692,562], [635,472,669,360,731,268],
                    [694,243,730,182,797,145], [862,92,937,85], [998,42,1111,56,1180,93],
                    [1234,115,1245,179,1242,209], [1267,283,1351,480,1292,548], [1356,530,1403,550,1471,577], [1471,932]);
                shape(pine, 0, [391,928], [463,684,591,606,715,565], [610,432,722,310,777,239],
                    [704,395,773,537,867,565], [926,606,1015,566], [1241,387], [1407,767], [1430,926]);
                shape(ink, 0, [738,269], [689,239,759,155,890,109], [790,174,797,219], [844,162],
                    [720,301,665,413,728,547], [640,460,688,356,738,269]);
                shape(mint, 0, [742,218], [796,120,943,92], [1029,38,1188,107], [1087,74,1007,98],
                    [1078,93], [888,125,833,165], [853,141], [792,171,742,218]);
                shape(pine, 0, [772,457], [725,313,875,164,1007,136], [861,215,798,357,813,439],
                    [822,515,887,558], [761,516,763,381]);
                shape(ink, 0, [757,419], [736,310,834,220,895,189], [825,240,747,317,757,419]);
                shape(ink, 0, [803,267], [844,194,950,150], [898,179,803,267]);
                shape(ink, 6, [833,427], [805,312,942,120,1071,122], [1190,117,1224,238,1226,327],
                    [1252,466,1185,534,1041,579], [952,558,871,517,833,427]);
                shape(pine, 0, [1224,248], [1308,394,1308,517,1217,540], [1274,481,1260,409], [1221,488]);
                shape(mint, 0, [1170,105], [1246,117,1232,216], [1290,345,1294,410], [1258,309,1218,265], [1221,157,1170,105]);
                transformed(1025, 316, .177, 1, mask);
                // Rolled lip of the hood, then the cape crossing in front of the neck.
                shape(green, 0, [800,343], [844,158,974,107,1108,108], [1160,130,1193,185],
                    [1154,137,1069,137], [965,136,853,281,840,400]);
                shape(ink, 0, [839,420], [814,278,1024,18,1194,187], [1075,94,948,187,875,319], [863,337,839,420]);
                shape(ink, 0, [1092,118], [1182,125,1218,218], [1153,133,1092,118]);
                shape(ink, 0, [797,446], [760,268,986,111,1023,133], [939,149,785,278,797,446]);
                shape(ink, 0, [708,393], [709,494,791,546], [721,524,708,393]);
                shape(green, 0, [811,425], [841,504,932,542], [858,527,811,425]);
                shape(pine, 0, [1218,323], [1240,351,1273,429], [1214,491]);
                shape(ink, 0, [1237,314], [1281,392,1252,461], [1264,400,1237,314]);
                shape(mint, 0, [778,319], [818,204,933,153], [831,217,778,319]);
                hatch(733,276,-.67,42,7); hatch(847,292,-.94,52,5,pine);
                hatch(694,449,-.2,36,8); hatch(820,470,.74,49,7);
                hatch(1198,159,.72,32,6,pine); hatch(1036,71,.3,39,3,green);
                shape(green, 7, [538,645], [658,540,769,516,857,540], [911,548,989,588], [1051,566,1110,533],
                    [1209,504,1253,541], [1104,594,1066,646], [987,704,907,665], [744,572,538,645]);
                shape(mint, 0, [575,622], [673,552,765,545], [699,560,662,589], [725,578], [619,599,575,622]);
                shape(ink, 0, [627,614], [819,558,936,655], [793,592,627,614]);
                shape(pine, 0, [826,563], [891,550,992,598], [1088,551], [1003,617,982,658], [955,587,826,563]);
                shape(green, 0, [436,916], [475,769,546,699,669,670], [789,626,960,705], [907,671,882,640],
                    [991,720,1107,625], [998,749,949,874], [930,750,807,720], [889,810,893,916]);
                shape(ink, 0, [477,790], [527,683,696,665], [544,707,477,790]);
                shape(ink, 0, [703,708], [880,719,916,829], [837,740,703,708]);
                shape(ink, 0, [996,663], [1045,585,1166,559], [1099,580,996,663]);
                shape(pine, 0, [466,918], [530,785,627,768], [559,814,542,855], [597,824], [552,867,531,918]);
                shape(ink, 0, [413,901], [514,702,635,712], [492,741,413,901]);
                shape(mint, 0, [455,750], [513,657,617,628], [551,664,455,750]);
                shape(green, 0, [1263,565], [1369,518,1460,593], [1460,678], [1315,640]);
                shape(mint, 0, [1324,556], [1399,539,1458,585], [1396,559,1324,556]);
                hatch(583,661,-.55,60,6); hatch(541,839,-.42,50,6,pine);
                hatch(899,555,.66,50,5); hatch(965,645,.45,46,5,green);
                transformed(645, 638, -.138, .85, masthead);
                // Keep the braid continuous through the bends; each gold twist
                // comes over its neighbour and catches light only on the crown.
                for (const side of [-1, 1]) {
                    const x = side < 0 ? 914 : 1098;
                    shape('#0b272c', 0, [x-13,581], [x-33,592,x-28,630], [x+14*side-28,751,x-48*side-28,916],
                        [x-48*side,916], [x+14*side,741,x,581]);
                    ellipse(x,566,31,35,ink); ellipse(x,566,23,27,steel); ellipse(x,568,18,22,ink);
                    for (let i = 0; i < 26; i++) {
                        const u = i / 25, px = x + side * (28 * u - 76 * u * u), py = 566 + i * 14;
                        transformed(px, py, side * (.4 * u - .09), 1, () => {
                            shape('#b95915', 4, [-13,-11], [-8,-18,17,-2,16,9], [13,24,-22,8,-13,-11]);
                            shape(gold, 0, [-10,-10], [3,-8,12,0,14,10], [4,6,0,1,-12,0]);
                            shape(ink, 0, [-13,-4], [-7,-6,5,3,7,8], [-1,4,-9,-3,-13,0]);
                            path([[-7,-9],[1,-6],[6,2],[-5,-5]],'#fffbd1');
                            ellipse(10,5,2,2,light);
                        });
                    }
                }
            }
            cel('cover', 360, 0, 1080, 900, cloak);

            function grip() {
                // The microphone is pitched back towards the mouth, not straight up.
                transformed(1161, 479, -.19, 1, () => {
                    path([[-38,40],[38,40],[27,401],[-26,401]], shade, ink, 9);
                    path([[-6,61],[32,53],[23,394],[2,395]], steel);
                    line([[21,70],[17,185]],light,7);
                    rect(-37,73,74,24,ink); rect(-36,77,72,12,gold); rect(-29,77,23,12,'#b75c22');
                    ellipse(0,0,76,76,ink,ink,9);
                    g.save(); g.clip();
                    ellipse(20,-21,62,72,shade); ellipse(36,-41,46,45,steel);
                    for (let i = -15; i <= 15; i++) {
                        for (const side of [-1,1]) {
                            shape(null, 3, [-86,i*10+side*86], [10,i*10-26,86,i*10-side*86]);
                            g.strokeStyle = i < 1 ? light : steel; g.lineWidth = 2; g.stroke();
                        }
                    }
                    // The mesh falls away to black on the underside of the ball.
                    shape('#08071299',0,[-77,-61],[-63,40,0,67,78,15],[80,80],[-80,80]);
                    shape('#fffcd6a6',0,[3,-43],[20,-75,58,-49,49,-25],[32,-45,3,-43]);
                    shape(steel,5,[-80,-9],[-5,13,81,-10],[79,5],[-2,32,-80,9]);
                    shape(light,0,[-68,-3],[-12,11,73,-5],[38,9,-24,8]);
                    g.restore(); ellipse(0,0,74,74,null,ink,5);
                });
                g.save(); g.translate(0, 28);
                // The thumb wraps behind the fingers. Leave a strip of chrome above the fist.
                shape('#0b2328', 0, [1001,635], [977,743], [1098,871], [1303,949], [1310,860], [1100,585]);
                shape(shade, 9, [1176,605], [1109,568,1065,601], [1012,643], [1000,728], [1091,825], [1305,898], [1431,830], [1374,659], [1305,584]);
                path([[1014,651],[1068,600],[1126,588],[1104,646],[1068,681],[1008,711]],steel,ink,5);
                path([[1016,660],[1067,610],[1105,598],[1069,622],[1030,672]],light);
                path([[1008,714],[1066,673],[1088,738],[1120,772],[1143,835],[1068,793]],steel,ink,5);
                path([[1009,717],[1053,692],[1033,727],[1067,784]],shade);
                rivet(1050,722,11);
                shape(steel, 9, [1211,610], [1275,542,1340,592], [1386,631], [1490,680], [1500,965], [1285,958], [1179,832]);
                shape(shade, 0, [1324,605], [1432,706,1363,872], [1475,950], [1472,677]);
                shape(ink, 0, [1324,605], [1416,667,1373,835], [1383,663,1324,605]);
                shape(light, 0, [1258,586], [1320,551,1358,662], [1320,612,1284,627]);
                path([[1277,628],[1317,623],[1337,644],[1316,637]],light);
                shape(shade, 0, [1257,631], [1332,692,1311,821], [1350,771,1332,872], [1314,921], [1157,807]);
                shape(ink, 0, [1085,606], [1168,722], [1238,815], [1302,836], [1190,855], [1084,756], [1057,682]);
                hatch(1283,829,-.29,62,7); hatch(1061,778,.4,25,5,shade);
                for (let i = 3; i >= 0; i--) {
                    transformed(1223 + i * 12, 596 + i * 66, -.22 + i * .035, 1 - i * .038, () => {
                        shape(steel, 8, [-148,-20], [-102,-35], [-3,-39], [26,-36,33,-16], [37,10],
                            [35,33,5,38], [-121,33], [-151,16]);
                        path([[-144,-16],[-104,-29],[-36,-32],[-46,-12],[-42,18],[-27,32],[-117,28],[-145,13]],shade);
                        path([[-139,-11],[-103,-27],[-42,-30],[-67,-21],[-105,-17],[-134,6]],light);
                        path([[-118,23],[-55,17],[-33,30],[-107,29]],ink);
                        shape(null, 4, [-96,-33], [-118,-11,-104,28]);
                        shape(ink, 0, [-10,-37], [-51,-21,-22,34], [-44,-1,-10,-37]);
                        path([[-24,-16],[-8,-32],[15,-29],[23,-17],[8,-23]],light);
                        rivet(1,1,13);
                    });
                }
                for (let i = 0; i < 3; i++) rivet(1370 + 8 * i, 668 + 62 * i, 8);
                g.restore();
            }
            function glint(x, y, size, angle) {
                transformed(x, y, angle, size, () => {
                    path([[-1,0],[-.15,-.12],[0,-1.2],[.15,-.12],[1,0],[.15,.12],[0,1.2],[-.15,.12]], '#fffed8');
                });
            }
            function sparkle(x, y) {
                const pulse = Math.max(0, Math.sin(t * 3.2 + x)) ** 6;
                glint(x, y, 3 + 5 * fizz + (8 * live + fizz * 23) * pulse, .22);
            }
            const bob = 2 * live * Math.sin(t * 1.9) - 11 * kick;
            g.save(); g.translate(-4 * kick, bob);
            cel('mic', 960, 390, 500, 550, grip);
            sparkle(1177,427); sparkle(1220,616); sparkle(1052,746);
            g.restore();
            for (const [x,y] of [[962,270],[1116,304]]) glint(x,y,3 + kick * 18, .18);
            sparkle(914,577); sparkle(921,749); sparkle(1121,195);
            path([[1083,199],[1113,173],[1148,188],[1115,186]], rgba('#ffffeb', .65 * kick));
            // Song cues are seekable: no accumulated state or timers between frames.
            if (at > 74.5 && at < 78.5) {
                const enter = Math.min(1, (at - 74.5) / .31), exit = Math.min(1, (78.5 - at) / .22);
                const pop = (1 + (enter - 1) ** 2 * (2.6 * enter - 1)) * exit * exit;
                transformed(762, 193, -.083, pop, () => {
                    shape('#ff5235', 7, [-129,-33], [123,-61], [142,62], [108,69], [126,108],
                        [53,75], [-118,83]);
                    shape('#fff7d7', 7, [-139,-69], [128,-78], [132,50], [93,54],
                        [105,136,157,192], [75,145,54,56], [-134,64]);
                    g.transform(1,0,-.09,1,0,0);
                    g.textAlign = 'center'; g.font = '700 30px Impact, Arial'; g.fillStyle = ink;
                    g.fillText('JUST REMEMBER:', -6, -30, 225);
                    g.font = '700 63px Impact, Arial'; g.fillText('ALL CAPS', -2, 37, 222);
                    g.fillStyle = '#ed432b'; g.fillText('ALL CAPS', -5, 33, 222);
                    path([[-139,-10],[-192,-46],[-165,-46],[-202,-83],[-150,-53],[-174,-50]], gold, ink, 4);
                });
            }
            // Orthographic dice. Project the three local axes; each visible face
            // supplies its own basis for the pips, even as it rolls edge-on.
            function die(turn, tilt, red) {
                const cos = Math.cos(turn), sin = Math.sin(turn), up = Math.sin(tilt), down = Math.cos(tilt);
                const axes = [[cos,sin*up,-sin*down], [0,down,up], [sin,-cos*up,cos*down]];
                const colors = red ? ['#b82142','#ff9880','#ff473a'] : ['#e4b478','#fffde7','#ffe59f'];
                for (let i = 0; i < 3; i++) {
                    const n = axes[i], u = axes[(i + 1) % 3], v = axes[(i + 2) % 3];
                    if (Math.abs(n[2]) < .001) continue;
                    const side = Math.sign(n[2]), face = side > 0 ? i + 1 : 6 - i;
                    const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) =>
                        [0,1].map(j => 38 * (n[j] * side + x * u[j] + y * v[j])));
                    path(corners, colors[i], ink, 5);
                    g.save(); g.transform(u[0], u[1], v[0], v[1], side * n[0] * 38, side * n[1] * 38);
                    const pip = (x,y) => ellipse(x, y, face === 1 ? 11 : 6.8, face === 1 ? 11 : 6.8, red ? '#fff7d7' : ink);
                    if (face % 2) pip(0,0);
                    for (const s of [-19,19]) {
                        if (face > 1) pip(s,s);
                        if (face > 3) pip(s,-s);
                        if (face === 6) pip(s,0);
                    }
                    g.restore();
                }
            }
            if (at > 92.5 && at < 96) for (const red of [0, 1]) {
                const u = (at - 92.5 - red * .14) / (3.5 - red * .14);
                if (u <= 0) continue;
                const arc = 4 * u * (1 - u), spread = Math.sin(Math.PI * u) ** .62;
                const x = 1040 - (343 - red * 122) * spread;
                const y = 651 - (430 + red * 66) * arc;
                const spin = u * TAU * (red ? -1 : 1);
                const size = Math.min(1, arc * 1.7);
                transformed(x, y, u < .5 ? -.53 : Math.PI - .53, size * Math.abs(1 - 2 * u), () => {
                    path([[-35,57],[-22,92],[-25,208]], '#ffedac');
                    path([[6,60],[18,99],[10,242]], ink);
                    path([[34,64],[48,73],[47,161]], '#ffedac');
                });
                transformed(x, y, spin, size, () => {
                    die(spin * 1.4 + (red ? -.19 : .4), .6 + .3 * Math.sin(spin * 2), red);
                });
            }
            // A small, fixed screen keeps the paper grain still as the cels move.
            const paper = layer('villain:paper', 240, 240, () => {
                for (let row = 0; row < 60; row++) for (let col = 0; col < 30; col++) {
                    ellipse(2 + col * 8 + row % 2 * 4, row * 4 + 2, 1.3, 1.3, '#220d34');
                }
                for (let i = 0; i < 4500; i++) rect(noise(i) * 240, noise(i + 17) * 240, 1.5, 1, i % 2 ? ink : '#fff4d3');
            });
            if (paper) {
                g.save(); g.globalAlpha = .14 + kick * .12;
                g.fillStyle = g.createPattern(paper, 'repeat'); g.fillRect(0, 0, 1440, 900); g.restore();
            }
            if (dusk) rect(0,0,1440,900,rgba('#190e32', dusk * .26));
        },
        incursion() {
            gradient(0, 0, 1440, 900, '#05070f', '#0b1230');
            const gap = dur ? Math.max(0, 1 - at / 105) : 1;
            ellipse(1020 - 160 - gap * 160, 400, 130, 130, a);
            ellipse(1020 + 160 + gap * 160, 400, 130, 130, b);
            glow(1020, 400, 120 + bass * 120, c, 0.3 + bass * 0.3);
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

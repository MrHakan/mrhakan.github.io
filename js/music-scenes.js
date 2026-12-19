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
            // The warehouse wraps around a turntable stage. Three receding tiers of glow sticks.
            const arena = () => {
                gradient(0, 0, 1440, 900, '#100a2d', '#472777');
                glow(985, 364, 503, b, 0.75);
                for (let tier = 0; tier < 3; tier++) {
                    const y = 237 + tier * 101;
                    g.beginPath(); g.ellipse(985, y - 175, 919, 175, 0, 0, Math.PI);
                    g.strokeStyle = '#20133f'; g.lineWidth = 30; g.stroke();
                    g.strokeStyle = tier === 1 ? '#ff86bc' : b; g.lineWidth = 4; g.stroke();
                    for (let i = 0; i < 530; i++) {
                        const k = tier * 530 + i, x = 202 + 1240 * noise(k), dy = Math.sqrt(1 - ((x - 985) / 919) ** 2);
                        const top = y - 157 + 175 * dy + noise(k + 326) * 70, tilt = noise(k + 9) * 6 - 3;
                        line([[x, top], [x + tilt, top + 2 + noise(k + 83) * 7]], rgba([c, b, '#fb60c1', '#b0eaff'][i % 4], noise(k + 12) * 0.8), 2);
                    }
                }
                for (let i = 0; i < 3; i++) ellipse(985, -97, 760, 159 + i * 14, null, i === 1 ? b : '#34285b', 6);
                gradient(0, 530, 1440, 370, '#4d3aba', '#0d0924');
                for (let y = 670; y >= 575; y -= 19) {
                    ellipse(985, y, 563, 121, '#191333', y === 670 ? '#fc74cb' : '#5542ac', 5);
                }
                ellipse(985, 575, 558, 116, '#312469', '#fedfff', 4);
                for (let i = 0; i < 48; i++) {
                    const p = i * TAU / 48;
                    path([[985, 575], [985 + 546 * Math.cos(p), 575 + 110 * Math.sin(p)],
                        [985 + 546 * Math.cos(p + 0.12), 575 + 110 * Math.sin(p + 0.12)]], i % 2 ? '#453592' : '#3a2e7a');
                }
                for (let r = 1; r <= 3; r++) ellipse(985, 575, 137 * r, 28 * r, null, b, 2);
                for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
                    const x = 985 + side * (200 + i * 31), y = 746 - i * 4;
                    line([[x + side * 17, y - 17], [x, y], [x + side * 17, y + 11]], i % 2 ? b : '#ff86c3', 8);
                }
                text('JUMP / REPEAT', 985, 762, 54, c, 'Impact', 'center');
            };
            const house = layer('smiley', 1440, 900, arena);
            if (house) g.drawImage(house, 0, 0); else arena();
            const beat = (at + 0.12) * 176.5 / 60;
            for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
                const x = 985 + side * (114 + i * 135), y = 75 - i * 10;
                const aim = x + side * (Math.sin(t * 1.6 + i) * 145 + 271 - 342 * i), color = i === 1 ? '#ff8bd4' : '#b9cbff';
                const light = g.createLinearGradient(x, y, x, 585);
                light.addColorStop(0, rgba(color, 0.48 + bass * 0.4)); light.addColorStop(1, rgba(color, 0.06));
                path([[x - 10, y], [x + 10, y], [aim + 116, 580], [aim - 116, 580]], light);
                ellipse(aim, 580, 120, 24, rgba(color, 0.12 + bass * 0.21));
                glow(x, y, 64 + air * 42, color, 0.72); ellipse(x, y, 15, 8, '#fff');
                star(x, y, 16 + air * 18, '#fff', 0, 4);
            }
            // Vinyl inflatables: half-time for the DJ, double-time for the cheap seats.
            const jump = (x, floor, r, height, phase, style) => {
                const flight = Math.max(0, 1 - ((phase % 1 - 0.5) / 0.425) ** 2);
                const stretch = 1 + 0.15 * Math.sin(flight * Math.PI) - 0.2 * Math.max(0, Math.cos(phase * TAU)) ** 12;
                const y = floor - r * stretch - flight * height * (0.75 + bass * 0.38);
                const ink = '#291332', dj = style === 0;
                ellipse(x, floor, r * (1.08 - flight * 0.35), r * 0.19, rgba('#170d34', 0.81 - 0.42 * flight));
                ellipse(x, floor, r * (1.05 + flight * 0.4), r * 0.24, null, rgba(c, 0.83 - flight * 0.75), dj ? 5 : 2);
                transformed(x, y, Math.sin(phase * Math.PI) * (x < 985 ? 0.23 : -0.23), r / 100, () => {
                    g.scale(1 / Math.sqrt(stretch), stretch);
                    if (dj) {
                        g.beginPath(); g.ellipse(0, 0, 110, 116, 0, Math.PI, TAU);
                        g.strokeStyle = ink; g.lineWidth = 17; g.stroke();
                        g.strokeStyle = b; g.lineWidth = 5; g.stroke();
                    }
                    const skin = g.createRadialGradient(-31, -47, 6, -11, -17, 123);
                    skin.addColorStop(0, '#fff9ab'); skin.addColorStop(0.35, '#ffe644'); skin.addColorStop(0.7, a);
                    skin.addColorStop(0.91, '#eb6021'); skin.addColorStop(1, '#ffaccf');
                    ellipse(0, 0, 100, 100, skin, '#ffdb74', 2);
                    g.lineCap = 'round';
                    g.beginPath(); g.arc(0, 0, 89, 3.77, 4.33); g.lineWidth = 7; g.strokeStyle = '#fffcd9'; g.stroke();
                    for (const side of [-1, 1]) {
                        if (style === 2 || (style === 3 && side === 1)) line([[side * 43, -34], [side * 19, -21], [side * 43, -12]], ink, 10);
                        else ellipse(side * 31, -23, 10, 24, ink);
                        if (dj) transformed(side * 104, -3, side * 0.1, 1, () => {
                            ellipse(0, 0, 18, 42, '#473082', ink, 6);
                            ellipse(side * 8, 0, 10, 32, b); ellipse(side * 10, -4, 4, 19, '#f6c5ff');
                        });
                    }
                    g.beginPath(); g.moveTo(-61, 14); g.bezierCurveTo(-43, 88, 43, 88, 61, 14);
                    if (dj || style === 2) {
                        g.bezierCurveTo(36, 32, -36, 32, -61, 14); g.fillStyle = ink; g.fill();
                        ellipse(0, 54, 22, 8, '#ff637b');
                    } else {
                        g.strokeStyle = ink; g.lineWidth = 9; g.stroke();
                    }
                    for (const side of [-1, 1]) line([[side * 54, 10], [side * 66, 17]], ink, 8);
                });
            };
            for (const side of [-1, 1]) {
                for (let i = 0; i < 3; i++) jump(985 + side * (227 + i * 94), 415, 37, 162, beat + 1 + i * 0.15 + side * 0.15, i + 1);
                jump(985 + side * 431, 576, 56, 73, beat * 0.5 + 0.25, 1);
                jump(985 + side * 292, 622, 88, 112, beat * 0.5 + 0.43 + side * 0.08, side === 1 ? 2 : 3);
            }
            jump(985, 626, 147, 198, beat * 0.5, 0);
            for (let i = 0; i < 86; i++) {
                const x = 455 + noise(i) * 1010 + Math.sin(t * 3 + i) * 37, y = (noise(i + 6) * 740 + t * (87 + noise(i) * 96)) % 740;
                const size = i < 34 ? 0.75 : Math.max(0, bass - 0.42) * 2.4;
                if (!size || (Math.abs(x - 985) < 172 && y > 120 && y < 594)) continue;
                transformed(x, y, i + t * 4, size, () => {
                    rect(-4, -9, 8, 18 * Math.sin(i + t * 6), [c, '#ff7cca', '#87fff7'][i % 3]);
                });
            }
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            for (let i = 0; i < 26; i++) {
                const x = 383 + i * 44, y = 855 - noise(i) * 32 - Math.sin(beat * Math.PI + i) * (8 + bass * 14);
                const dark = i % 2 ? '#100c27' : '#211344';
                if (i % 3 && Math.abs(x - 985) > 261) transformed(x, y, Math.sin(t * 4 + i) * 0.55, 1, () => {
                    line([[0, 48], [0, -63]], dark, 17); line([[0, -63], [0, -131]], i % 2 ? '#fc80d2' : b, 9);
                    ellipse(0, -59, 12, 15, dark);
                });
                ellipse(x, y, 30, 33, dark); ellipse(x, y + 64, 62, 49, dark);
                rect(x - 25, y + 63, 51, 92, dark);
            }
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
            // Cross-light from a break in the storm. The ridges lose contrast into the sand.
            const wasteland = () => {
                gradient(0, 0, 1440, 520, '#193046', '#acc1be');
                gradient(0, 392, 1440, 508, '#dfb47a00', '#b78653');
                glow(943, 219, 422, '#fffad6', 0.95);
                for (let row = 0; row < 4; row++) {
                    const edge = [];
                    for (let i = 0; i <= 180; i++) {
                        const x = i * 8, y = 457 + row * 69 + 41 * Math.sin(x * 0.012 + row * 2) + 24 * Math.sin(x * 0.036) - 19 * noise(i + row);
                        edge.push([x, y]);
                    }
                    path([...edge, [1440, 900], [0, 900]], ['#829697', '#647780', '#3a5463', '#273d48'][row]);
                    for (let i = 1; i < edge.length; i++) {
                        const [x, y] = edge[i];
                        path([edge[i - 1], [x, y], [x - 21 - noise(i) * 41, y + 65]], rgba(b, noise(i) * 0.13));
                    }
                    gradient(0, 421 + row * 67, 1440, 181, '#ffdea400', rgba('#ffdda0', 0.81 - row * 0.09));
                }
                for (let i = 0; i < 17; i++) {
                    const x = 375 + noise(i) * 1080, y = 529 + noise(i + 9) * 80, w = 8 + noise(i + 2) * 13;
                    path([[x - w, y + 202], [x, y], [x + w, y - 13], [x + w + 7, y + 192]], '#4f585a66');
                }
                gradient(0, 548, 1440, 352, '#ffd39500', '#c1915c');
            };
            const sky = layer('dust', 1440, 900, wasteland);
            if (sky) g.drawImage(sky, 0, 0); else wasteland();
            const clouds = () => {
                for (let j = 0; j < 4; j++) for (let i = 0; i < 110; i++) {
                    const k = j * 110 + i, x = noise(k) * 1780;
                    const y = 107 + Math.min(196, Math.abs(x - 1100) * 0.54) - j * 67 + noise(k + 29) * 76;
                    transformed(x, y, -0.08, 1, () => {
                        g.scale(1, 0.23 + noise(k + 92) * 0.32);
                        const r = 41 + noise(k + 11) * 174;
                        glow(0, 0, r, j ? '#0c1b29' : '#465761', 0.86);
                        glow(0, 26, r * 0.62, j ? '#4e6977' : '#9aafab', 0.47);
                        glow(0, -17, r * 0.57, '#0c1b29', 0.56);
                    });
                }
            };
            const bank = layer('dust-storm', 1780, 464, clouds);
            const wind = Math.sin(t * 0.087), sun = 935 + wind * 54;
            if (bank) g.drawImage(bank, -164 + wind * 86, 0); else transformed(-164 + wind * 86, 0, 0, 1, clouds);
            glow(sun, 215, 307 + bass * 131, c, 0.24 + bass * 0.59);
            glow(sun, 215, 160 + bass * 98, '#fff5cb', 0.94);
            for (let i = 0; i < 14; i++) {
                const x = sun - 93 + noise(i) * 187, reach = x + (x - sun) * 5 - 238, w = noise(i + 7) * 14 + 2;
                const shaft = g.createLinearGradient(0, 136, 0, 723);
                shaft.addColorStop(0, '#ffffec00'); shaft.addColorStop(0.19, rgba('#fffadc', 0.11 + bass * 0.12)); shaft.addColorStop(1, '#ffedc400');
                path([[x, 136], [x + w, 136], [reach + w * 6, 723], [reach, 723]], shaft);
            }
            const monument = () => {
                // Wind-eroded pillars and the split basalt outcrop.
                for (const [x, y, width, lean] of [[524, 355, 73, 67], [710, 484, 48, -16], [1305, 446, 87, 27], [1400, 402, 40, 15]]) {
                    path([[x - lean, 850], [x, y], [x + width * 0.7, y + 18], [x + width, y + 11], [x + width - lean, 850]], '#2c3d45');
                    path([[x, y], [x + 13, y + 4], [x - lean + 8, 777], [x - lean, 850]], '#a69d81');
                    line([[x + 7, y + 2], [x + 33, y + 57], [x + 19, y + 87]], '#182931', 3);
                }
                gradient(0, 532, 1440, 368, '#d2a57300', '#d2a573c6');
                const ridge = [[0, 692], [414, 677], [610, 803], [817, 850], [869, 782], [845, 743], [852, 704], [813, 669], [879, 635], [981, 617], [1145, 648], [1156, 684], [1256, 729], [1328, 693], [1440, 674]];
                path([...ridge, [1440, 900], [0, 900]], '#101d28');
                for (let i = 1; i < ridge.length; i++) {
                    const [x, y] = ridge[i];
                    path([ridge[i - 1], [x, y], [x + 63, y + noise(i) * 242]], i % 2 ? '#30404a' : '#1f2e38');
                    line([ridge[i - 1], [x, y]], rgba(a, 0.7), 3);
                }
                for (let i = 0; i < 68; i++) {
                    const x = 858 + 300 * noise(i), y = 634 + Math.abs(x - 998) * 0.27 + noise(i + 41) * 21, r = noise(i + 53) * 21;
                    path([[x - r, y], [x, y - r], [x + r, y - 7], [x + 4, y + r]], '#1c2a33', '#465155', 1);
                }
                gradient(0, 702, 1440, 198, '#0d182000', '#08121e');
                transformed(1000, 356, 0, 1, () => {
                    for (const side of [-1, 1]) {
                        g.save(); g.scale(side, 1);
                        // Three overlapping ranks of carved and occasionally broken pinions.
                        for (let row = 0; row < 3; row++) for (let i = 12; i >= 1; i--) {
                            const f = i / 12, length = 1 - row * 0.24, chip = (i === 4 && side === 1) || (i === 8 && side === -1) ? 25 : 0;
                            const x = (346 - 258 * f ** 1.46 - chip) * length, y = (-244 + 540 * f - 174 * f * f + chip) * length + row * 6;
                            const root = 15 + 64 * (1 - f), h = -77 + 102 * f;
                            const stone = g.createLinearGradient(root, h, x, y);
                            stone.addColorStop(0, '#142430'); stone.addColorStop(0.68, row === 1 ? '#354651' : '#24343e'); stone.addColorStop(1, '#687573');
                            g.beginPath(); g.moveTo(12, 32); g.quadraticCurveTo(root + 43, h - 24 * length, x, y);
                            g.quadraticCurveTo(x * 0.86, y + 69 * length, 12, 52); g.fillStyle = stone; g.fill();
                            g.strokeStyle = '#162530'; g.lineWidth = 3; g.stroke();
                            g.beginPath(); g.moveTo(root, h + 22); g.quadraticCurveTo(x * 0.72, y + 61 * length, x, y);
                            g.strokeStyle = rgba(b, 0.26); g.lineWidth = 1.7; g.stroke();
                        }
                        const crest = [[29, 14], [106, -99], [145, -115], [189, -126], [276, -181], [346, -244]];
                        path([...crest, [315, -181], [172, -75], [109, -44], [45, 37]], '#263744');
                        line(crest, '#f9dba0', 4);
                        line([[40, 13], [112, -89], [156, -107], [218, -139]], '#77827f', 6);
                        g.restore();
                    }
                    // Bowed stone guardian, hands at the pommel of a grounded sword.
                    const edge = '#f6da9f', rock = '#192732';
                    path([[-41, -5], [-22, -25], [25, -28], [53, 5], [36, 83], [58, 162], [102, 239], [20, 252], [-61, 241], [-37, 138], [-26, 81]], rock);
                    path([[-32, 12], [0, 88], [-40, 223], [-51, 235], [-24, 88]], '#78817a');
                    path([[37, 45], [21, 123], [74, 232], [34, 211], [0, 110]], '#3b4d55');
                    path([[-25, 237], [5, 116], [18, 236], [1, 211]], '#49606a');
                    line([[-54, 230], [-27, 96], [-36, 20]], edge, 3);
                    path([[-46, -42], [-39, -68], [-19, -80], [3, -73], [17, -52], [22, -26], [36, -6], [7, -13], [-15, -2], [-27, -23], [-39, -20], [-43, -31], [-49, -34]], '#1b2831');
                    path([[-45, -45], [-39, -68], [-19, -80], [1, -73], [-22, -64]], '#737d76');
                    line([[-40, -23], [-49, -34], [-46, -45], [-39, -68], [-19, -80], [3, -73]], edge, 3);
                    path([[-22, -44], [-3, -61], [-5, -26], [7, -16], [-20, -26]], '#3d4e54');
                    path([[-79, 91], [-62, 91], [-65, 221], [-72, 245], [-79, 222]], '#64737b', rock, 3);
                    line([[-75, 96], [-72, 236]], edge, 3); line([[-71, 37], [-71, 101]], rock, 10);
                    line([[-106, 101], [-98, 91], [-43, 91], [-35, 101]], '#111d26', 10);
                    line([[-103, 95], [-98, 89], [-43, 89]], a, 3);
                    path([[-24, -20], [-42, -3], [-56, 39], [-84, 48], [-81, 69], [-39, 63], [-14, 20]], rock);
                    line([[-28, -19], [-42, -3], [-56, 39], [-84, 48], [-81, 66]], edge, 4);
                    path([[24, -17], [48, 0], [38, 61], [18, 80], [-76, 62], [-82, 45], [-56, 36], [6, 41]], '#364952', rock, 3);
                    path([[31, 4], [15, 58], [-53, 48], [-65, 59], [16, 77], [34, 54]], rock);
                    line([[26, 0], [6, 41], [-56, 36], [-82, 45]], '#9c9d87', 4);
                    for (let i = 0; i < 3; i++) {
                        const y = 238 + i * 18, w = 105 + i * 13;
                        rect(-w, y, w * 2, 18, rock); rect(-w, y, w * 2, 4, i ? '#666962' : a);
                    }
                });
            };
            const stone = layer('dust-angel', 1440, 900, monument);
            if (stone) g.drawImage(stone, 0, 0); else monument();
            glow(sun, 233, 121 + 41 * bass, '#fff8de', 0.21 + bass * 0.26);
            for (let i = 0; i < 7; i++) {
                const x = (noise(i) * 2100 + t * (25 + i * 6)) % 2100 - 340;
                transformed(x, 587 + noise(i + 6) * 255, -0.09, 1, () => {
                    g.scale(1, 0.18); glow(0, 0, 365, a, 0.13 + air * 0.14);
                });
            }
            for (let i = 0; i < 113; i++) {
                const d = noise(i + 32), x = (noise(i) * 1510 + t * (48 + d * 127)) % 1510 - 45;
                const y = 166 + noise(i + 7) * 705 + 42 * Math.sin(t * 1.2 + i) - x * 0.06;
                line([[x, y], [x + d * d * 16 + 2, y - 3 * d]], rgba(i % 3 ? b : a, 0.28 + d * air * 0.66), d * 3 + 0.5);
                const sand = 676 + Math.sin(x * 0.013 - t + i * 0.03) * 28 + 44 * Math.cos(i) - x * 0.064;
                line([[x, sand], [x + d * 17, sand - 3]], rgba(a, 0.28 + d * air * 0.53), 1 + d * 2);
            }
        },
        memory() {
            const ballroom = () => {
                const gold = '#c69e63', wood = '#38261f', black = '#161619';
                gradient(0, 0, 1440, 900, '#372723', '#8c6b4d');
                // Fanlights and fluted piers, repeated in the waxed parquet.
                const gallery = () => {
                    for (let i = 0; i < 7; i++) {
                        const x = 118 + i * 211;
                        g.beginPath(); g.arc(x, 245, 78, Math.PI, TAU); g.lineTo(x + 78, 501); g.lineTo(x - 78, 501); g.closePath();
                        const glass = g.createLinearGradient(0, 170, 0, 500);
                        glass.addColorStop(0, '#473327'); glass.addColorStop(0.62, '#a07447'); glass.addColorStop(1, '#ffdfa7');
                        g.fillStyle = glass; g.fill(); g.lineWidth = 18; g.strokeStyle = wood; g.stroke();
                        g.strokeStyle = a; g.lineWidth = 3; g.stroke();
                        for (let j = -3; j <= 3; j++) {
                            const p = j * Math.PI / 8;
                            line([[x, 245], [x + Math.sin(p) * 77, 245 - Math.cos(p) * 77]], wood, 3);
                        }
                        g.beginPath(); g.arc(x, 245, 35, Math.PI, TAU); g.strokeStyle = wood; g.lineWidth = 4; g.stroke();
                        for (let j = -2; j <= 2; j++) rect(x + j * 26 - 2, 245, 4, 254, wood);
                        for (const y of [244, 318, 403, 471]) rect(x - 78, y, 156, 5, wood);
                        for (const side of [-1, 1]) {
                            for (let j = 3; j >= 0; j--) {
                                const u = x + side * (77 - j * 12);
                                g.beginPath(); g.moveTo(u, 180 + j * 7); g.quadraticCurveTo(u + side * 5, 295, x + side * 76, 373);
                                g.lineTo(x + side * 78, 502); g.lineTo(x + side * 90, 498); g.lineTo(x + side * 87, 161);
                                g.fillStyle = j % 2 ? '#693a2a' : '#47251f'; g.fill();
                            }
                        }
                        gradient(x + 87, 144, 37, 367, '#9a754d', '#30221f', true);
                        for (let j = 0; j < 4; j++) rect(x + 92 + j * 7, 166, 3, 318, '#341f1880');
                        for (const y of [143, 151, 483, 498]) rect(x + 81, y, 49, 6, gold);
                        path([[x + 95, 288], [x + 117, 288], [x + 106, 333]], wood);
                        ellipse(x + 106, 281, 8, 18, '#ffedb2'); glow(x + 106, 281, 58, '#ffcc79', 0.72);
                    }
                    for (const y of [92, 101, 129, 138, 507, 518]) rect(0, y, 1440, 7, gold);
                    for (let i = 0; i < 64; i++) path([[i * 23, 118], [i * 23 + 10, 108], [i * 23 + 20, 118], [i * 23 + 10, 128]], a);
                };
                gallery();
                for (let i = 0; i < 12; i++) {
                    const x = i * 160;
                    line([[x, 91], [x + (x - 960) * 0.34, 0]], '#9a754d', 5);
                }
                gradient(0, 0, 1440, 271, '#0d0c10ed', '#100b0d00');
                glow(785, 453, 232, '#190f1b', 0.67);
                gradient(0, 527, 1440, 373, '#9e7451', '#211c1d');
                g.save(); g.translate(0, 527); g.scale(1, -0.74); g.translate(0, -527); g.globalAlpha = 0.26; gallery(); g.restore();
                for (let i = 0; i < 9; i++) {
                    const y = 527 + 8 * i + 4 * i * i, next = y + 12 + 8 * i;
                    for (let j = -15; j < 9; j++) {
                        const x = 944 + j * (y - 418) * 0.62, u = 944 + j * (next - 418) * 0.62;
                        path([[x, y], [x + (y - 418) * 0.62, y], [u + (next - 418) * 0.62, next], [u, next]],
                            (i + j) % 2 ? '#43261c88' : '#241b1930', '#f8dc9c33', 1);
                    }
                }
                for (let i = 0; i < 6; i++) {
                    const x = 118 + i * 211;
                    path([[x - 37, 247], [x + 42, 247], [x + 311, 657], [x + 114, 657]], '#ffe5aa10');
                    glow(x, 472, 186, '#fbd593', 0.36);
                }
                // An open grand and an unfinished score.
                const piano = () => {
                    for (const [x, y] of [[967, 658], [1158, 665], [1261, 616]]) {
                        path([[x - 15, 513], [x + 15, 513], [x + 6, y - 7], [x - 5, y - 7]], black);
                        line([[x - 11, 553], [x - 5, y - 9]], '#875939', 2);
                        rect(x - 7, y - 12, 14, 7, gold); ellipse(x, y - 3, 6, 5, wood);
                    }
                    path([[1043, 548], [1084, 548], [1075, 617], [1053, 617]], black);
                    for (let i = 0; i < 3; i++) ellipse(1048 + 11 * i, 617, 5, 2, gold);
                    path([[948, 463], [1172, 469], [1307, 434], [1307, 513], [1173, 564], [947, 555]], black);
                    path([[1172, 469], [1307, 434], [1307, 513], [1173, 564]], '#30201b');
                    path([[948, 463], [1083, 419], [1307, 434], [1172, 469]], '#73472b', gold, 3);
                    line([[1196, 450], [1188, 326]], black, 6);
                    g.beginPath(); g.moveTo(944, 464); g.lineTo(1163, 311); g.bezierCurveTo(1217, 303, 1311, 353, 1321, 392);
                    g.lineTo(1111, 429); g.closePath(); g.fillStyle = black; g.fill(); g.lineWidth = 4; g.strokeStyle = wood; g.stroke();
                    line([[944, 464], [1163, 311], [1202, 314]], '#f1c073', 4);
                    line([[951, 471], [1172, 478], [1304, 442]], a, 2);
                    path([[1001, 479], [1011, 429], [1106, 430], [1119, 483]], black);
                    for (let i = 0; i < 2; i++) {
                        const x = 1016 + i * 42;
                        path([[x, 437], [x + 40, 434], [x + 43, 471], [x - 4, 470]], b);
                        for (let j = 0; j < 5; j++) rect(x + 4, 442 + j * 5, 30, 1.5, '#765f4e');
                    }
                    transformed(945, 515, 0.034, 1, () => {
                        rect(-6, -4, 236, 28, '#0c1113'); rect(0, 0, 224, 16, b);
                        for (let i = 0; i < 35; i++) {
                            const x = i * 6.4; rect(x, 0, 1, 16, wood);
                            if (i % 7 !== 3 && i % 7 !== 0) rect(x - 2, 0, 4, 10, black);
                        }
                        rect(-3, 24, 230, 2, gold);
                    });
                    for (const x of [887, 973]) rect(x, 607, 9, 66, black);
                    rect(875, 596, 118, 18, black); rect(878, 596, 110, 3, a);
                };
                ellipse(1103, 649, 261, 34, '#29191788');
                g.save(); g.translate(0, 663); g.scale(1, -0.65); g.translate(0, -663); g.globalAlpha = 0.23; piano(); g.restore();
                piano();
                // Velvet curtains close in around the frame.
                for (const side of [-1, 1]) for (let i = 5; i >= 0; i--) {
                    const x = side === 1 ? 1472 - i * 25 : 390 + i * 29;
                    g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 67 * side, 302, x + 132 * side, 459);
                    g.lineTo(x + 61 * side, 893); g.lineTo(x + 228 * side, 898); g.lineTo(x + 228 * side, 0);
                    g.fillStyle = i % 2 ? '#351f1c' : '#23191a'; g.fill(); g.strokeStyle = '#71452e'; g.lineWidth = 2; g.stroke();
                }
                gradient(0, 660, 1440, 240, '#100c1300', '#100c13e6');
                // Brass scrolls, crystal drops and bead swags.
                transformed(936, 0, 0, 1, () => {
                    glow(0, 162, 280, '#ffcf76', 0.29); line([[0, 0], [0, 249]], wood, 10); line([[-3, 0], [-3, 246]], gold, 3);
                    for (const y of [62, 78, 99, 191, 208, 217, 236]) ellipse(0, y, y === 208 ? 37 : 17, 6, gold, wood, 2);
                    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
                        const x = side * (55 + 44 * i), y = 181 - 22 * i;
                        g.beginPath(); g.moveTo(0, 204); g.bezierCurveTo(x * 0.6, 152, x, 267 - i * 18, x, y);
                        g.strokeStyle = wood; g.lineWidth = 9; g.stroke(); g.strokeStyle = gold; g.lineWidth = 4; g.stroke();
                        ellipse(x, y, 17, 5, gold, wood); rect(x - 4, y - 22, 8, 20, b);
                        for (let j = 0; j <= 22; j++) {
                            const p = j / 22;
                            ellipse(x * p, 70 + (y - 70) * p + 31 * Math.sin(p * Math.PI), 2.4, 3.1, b);
                            ellipse(x * p, 202 + (y - 15 - 202) * p + 56 * Math.sin(p * Math.PI), 2.5, 3, '#f3cb89');
                        }
                        for (let j = 0; j < 3; j++) {
                            const u = x * (0.93 - j * 0.13), v = 203 - 16 * i + j * 9;
                            line([[u, v - 16], [u, v + 11]], a, 2);
                            path([[u, v], [u + 5, v + 13], [u, v + 23], [u - 5, v + 13]], b);
                        }
                        glow(x, y - 28, 62, '#ffbd53', 0.86); ellipse(x, y - 28, 6, 12, '#fffee5');
                    }
                    path([[0, 239], [11, 259], [0, 279], [-11, 259]], b, gold, 3);
                });
                const shade = g.createRadialGradient(931, 416, 180, 931, 416, 621);
                shade.addColorStop(0, '#26160500'); shade.addColorStop(0.65, '#1a101335'); shade.addColorStop(1, '#100d12ec');
                rect(0, 0, 1440, 900, shade);
                for (let i = 0; i < 4500; i++) rect(noise(i) * 1440, noise(i + 1) * 900, 2, 2, i % 2 ? '#fff2c321' : '#1f111422');
            };
            const room = layer('memory', 1440, 900, ballroom);
            if (room) g.drawImage(room, 0, 0); else ballroom();
            // The partners waltz into the photograph, then disappear independently of the light.
            const couple = () => {
                const tone = g.createLinearGradient(0, -201, 0, 1);
                tone.addColorStop(0, '#fff6d3'); tone.addColorStop(0.67, b); tone.addColorStop(1, '#fff3c700');
                const suit = g.createLinearGradient(0, -162, 0, 1);
                suit.addColorStop(0, '#21161a'); suit.addColorStop(0.62, '#2e2024'); suit.addColorStop(1, '#2e202400');
                ellipse(-19, -178, 13, 17, suit); ellipse(15, -166, 12, 15, tone); ellipse(27, -171, 8, 8, tone);
                path([[-21, -168], [-9, -165], [-8, -157], [4, -143], [-3, -93], [-11, -4], [-24, -4], [-22, -82], [-44, -4], [-57, -4], [-39, -87], [-49, -65], [-37, -154], [-23, -156]], suit);
                path([[-21, -158], [-10, -155], [-10, -133]], tone);
                g.beginPath(); g.moveTo(12, -158); g.lineTo(30, -145); g.lineTo(24, -111);
                g.bezierCurveTo(37, -88, 38, -43, 93, -24); g.quadraticCurveTo(41, 5, -21, -13); g.lineTo(7, -105); g.lineTo(-1, -139);
                g.closePath(); g.fillStyle = tone; g.fill();
                line([[-31, -144], [-53, -125], [-71, -166]], suit, 11); line([[19, -139], [-31, -144], [-69, -166]], tone, 7);
                line([[-4, -141], [41, -132], [27, -110]], tone, 8);
            };
            const ghosts = layer('memory-waltz', 172, 200, () => transformed(78, 200, 0, 1, couple));
            for (const [x, y, s, phase] of [[554, 553, 0.77, 3], [1341, 597, 0.87, 5], [796, 653, 1.45, 0]]) {
                const turn = t * 1.4 + phase, fade = Math.max(0, Math.cos(t * 0.51 + phase - 0.8));
                transformed(x + 42 * Math.sin(turn), y + 13 * Math.cos(turn), 0.082 * Math.sin(turn * 2), s, () => {
                    g.globalAlpha = fade * (0.66 + air * 0.28);
                    g.scale(0.92 + 0.12 * Math.cos(turn), 1);
                    if (ghosts) g.drawImage(ghosts, -78, -200); else couple();
                });
            }
            const flicker = 0.1 + bass * 0.21 + noise(Math.floor(t * 15)) * 0.048;
            glow(936, 158, 204 + bass * 58, '#ffdf96', flicker);
            for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
                const x = 936 + side * (55 + 44 * i), y = 153 - 22 * i;
                glow(x, y, 34 + bass * 35, '#ffd372', 0.5 + 0.3 * Math.sin(t * 7 + x));
                star(x, y, 11 + (1 + Math.sin(t * 4 + x)) * 13 * air, '#fffae5', 0.07, 4);
            }
            transformed(908, 696, 0, 1, () => { g.scale(1, 0.18); glow(0, 0, 359, b, flicker * 0.53); });
            for (let i = 0; i < 63; i++) {
                const x = 343 + noise(i) * 1117 + 26 * Math.sin(t + i), y = (noise(i + 73) * 900 + t * (6 + noise(i) * 22)) % 900;
                ellipse(x, y, 1 + noise(i), 1 + noise(i) * 2, rgba(b, 0.22 + air * 0.47));
            }
            const frame = Math.floor(t * 24);
            if (noise(frame) > 0.76) rect(550 + noise(frame + 6) * 900, 0, 1.4, 900, '#ffe8b52f');
            for (let i = 0; i < 24; i++) rect(noise(frame + 31 * i) * 1440, noise(frame + 17 * i) * 900, 3, 2, '#fff9dd5e');
            text('a room that almost remembers you', 972, 791, 25, rgba(c, 0.82), 'Georgia', 'center');
        },
        metal() {
            const pit = '#090910', beat = (at - 0.23) * 98.1 / 60;
            const hit = Math.max(0, Math.cos(beat * TAU)) ** 5, blast = Math.max(0, (bass - 0.55) / 0.45);
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            const rig = () => {
                gradient(0, 0, 1440, 900, '#0e0b11', '#701011');
                for (let i = 0; i < 30; i++) {
                    const x = i * 52;
                    gradient(x, 0, 51, 654, '#0e0d15', '#2a1218', true);
                    line([[x, 80], [x, 547]], '#461c24', 3);
                }
                for (const y of [25, 62, 353, 390]) {
                    rect(0, y, 1440, 10, '#080910'); rect(0, y, 1440, 2, '#7e423b');
                    for (let x = 4; x < 1440; x += 76) line([[x, y], [x + 38, y + 37], [x + 76, y]], '#493137', 4);
                }
                for (const x of [517, 712, 1216, 1411]) {
                    for (let j = 0; j < 8; j++) {
                        const y = 70 + j * 72;
                        line([[x, y], [x + 36, y + 36], [x, y + 72]], '#804140', 5);
                    }
                    for (const u of [x, x + 36]) rect(u, 0, 9, 655, '#17151c');
                }
                glow(982, 520, 409, '#ed2414', 0.78);
                for (let i = 0; i < 115; i++) {
                    const x = 370 + noise(i) * 1180, y = 441 + noise(i + 8) * 225;
                    glow(x, y, 32 + noise(i + 19) * 118, i % 4 ? '#ff6026' : '#34111a', 0.21);
                }
                // Flight cases, corner protectors and ribbed speaker surrounds.
                for (const x of [628, 1344]) for (let i = 0; i < 3; i++) {
                    const y = 241 + i * 156;
                    gradient(x - 75, y - 76, 150, 152, '#47434a', '#130e13', true);
                    rect(x - 70, y - 71, 140, 142, '#19161e');
                    for (let j = -1; j <= 1; j += 2) for (let k = -1; k <= 1; k += 2) {
                        rect(x + j * 71 - 6, y + k * 69 - 7, 12, 14, '#985043'); ellipse(x + j * 71, y + k * 69, 3, 3, pit);
                    }
                    for (let r = 68; r >= 49; r -= 4) ellipse(x, y, r, r, r % 8 ? '#080910' : '#38252a');
                    line([[x - 70, y - 77], [x + 70, y - 77]], '#fe6843', 2);
                }
            };
            const hall = layer('metal', 1440, 900, rig);
            if (hall) g.drawImage(hall, 0, 0); else rig();
            for (const side of [-1, 1]) {
                for (let i = 0; i < 3; i++) {
                    const x = 986 + side * 358, y = 241 + i * 156, r = 39 + bass * 12;
                    ellipse(x, y, r, r, '#33242a', rgba(a, 0.38 + bass * 0.62), 4);
                    ellipse(x, y, r - 7, r - 7, '#211921'); ellipse(x, y, r * 0.51, r * 0.51, pit, '#814235', 2);
                    glow(x, y + 35, 72, a, bass * 0.27);
                }
                for (let i = 0; i < 4; i++) {
                    const x = 986 + side * (149 + 85 * i), aim = x - side * (405 - i * 252 + Math.sin(t * 1.3 + i) * 129);
                    const color = i % 2 ? a : '#ffede1', power = 0.26 + bass * 0.46 + hit * air * 0.28;
                    const beam = g.createLinearGradient(0, 84, 0, 640);
                    beam.addColorStop(0, rgba(color, power)); beam.addColorStop(1, rgba(color, 0.02));
                    path([[x - 7, 84], [x + 7, 84], [aim + 87, 640], [aim - 87, 640]], beam);
                    rect(x - 18, 62, 36, 21, pit); ellipse(x, 84, 15, 7, '#fff4de'); glow(x, 85, 88, color, power);
                }
            }
            // Scuffed tour banner. Keep the grit locked to the lettering as the kick hits.
            const print = () => {
                path([[8, 73], [67, 66], [57, 15], [423, 20], [411, 64], [478, 57], [461, 198], [430, 196], [445, 254], [33, 248], [46, 197], [6, 206]], '#100c11');
                g.textAlign = 'center'; g.font = '700 48px Impact, Arial'; g.fillStyle = '#f6ddbf';
                g.fillText('LET THE', 240, 63, 230); g.fillText('HIT THE FLOOR', 240, 235, 362);
                g.font = '700 134px Impact, Arial'; g.fillStyle = a; g.fillText('BODIES', 240, 182, 440);
                for (const side of [-1, 1]) for (let j = 0; j < 3; j++) rect(240 + side * 113, 32 + j * 11, side * (51 - j * 8), 4, a);
                for (let i = 0; i < 860; i++) {
                    const x = 28 + noise(i) * 421, y = 74 + noise(i + 32) * 112;
                    rect(x, y, noise(i + 3) ** 5 * 17 + 1, noise(i + 6) * 3, '#0d0b11a8');
                }
            };
            const banner = layer('metal-type', 480, 260, print);
            transformed(986, 223, -0.055, 0.93 + bass * 0.064 + hit * 0.026, () => {
                if (banner) g.drawImage(banner, -240, -130); else transformed(-240, -130, 0, 1, print);
            });
            const nod = Math.sin(beat * TAU) * (6 + bass * 9);
            glow(986, 513, 206, c, 0.3 + hit * 0.44);
            for (const side of [-1, 1]) {
                const x = 986 + side * 137;
                for (let j = 0; j < 3; j++) {
                    const y = 406 + 59 * j;
                    rect(x - 21, y - 23, 42, 46, pit); ellipse(x, y, 16, 16, b);
                    glow(x, y, 87, a, 0.84); ellipse(x, y, 12, 12, '#fff4db');
                    glow(x, y, 117, '#fff6dd', (j === 1 ? hit : 1 - hit) * bass * 0.69);
                }
            }
            // A double kick kit in silhouette, chrome rims picked out by the blinders.
            transformed(986, 598, 0, 1, () => {
                path([[-38, 0], [-51, -120], [-13, -139], [12, -139], [51, -120], [38, 0]], pit);
                transformed(nod * 0.4, -153 + nod, nod * 0.021, 1, () => {
                    ellipse(0, 0, 20, 26, pit);
                    path([[-19, -7], [-32, 28], [-15, 20], [-8, 35], [9, 13], [27, 35], [19, -8]], pit);
                });
                for (const side of [-1, 1]) {
                    const strike = Math.sin(beat * TAU + side * 1.57), hand = -115 + strike * 30;
                    line([[side * 31, -117], [side * 56, -86], [side * 66, hand]], pit, 13);
                    line([[side * 64, hand], [side * 89, hand - 28 + strike * 23]], pit, 5);
                    line([[side * 104, -129], [side * 104, -13], [side * 83, 0]], pit, 5);
                    line([[side * 104, -13], [side * 124, 0]], pit, 4);
                    transformed(side * 104, -119, -side * 0.17 + air * 0.19 * Math.sin(t * 26), 1, () => {
                        ellipse(0, 0, 41, 5, pit, '#fcb459', 2); ellipse(0, -5, 9, 4, pit);
                    });
                    transformed(side * 32, -88, side * 0.14, 1, () => {
                        gradient(-28, -18, 56, 36, '#271723', '#8b3126', true);
                        for (const y of [-17, 13]) rect(-28, y, 56, 4, '#deb28f');
                        for (let i = 0; i < 4; i++) rect(i * 14 - 23, -13, 3, 27, '#0b0a11');
                    });
                    ellipse(side * 40, -39, 40, 40, pit, '#e9905c', 3);
                    ellipse(side * 40, -39, 34 + 2 * bass, 34 + 2 * bass, '#1a1217', '#9b4b39', 2);
                    ellipse(side * 52, -24, 7, 7, pit, '#7f4738');
                }
            });
            rect(0, 598, 1440, 101, pit); rect(0, 599, 1440, 5, a);
            for (let i = 0; i < 57; i++) {
                const h = 3 + (0.5 + 0.5 * Math.cos(i * 0.73 + t * 6)) * (5 + bass * 24);
                rect(788 + i * 7, 638 - h, 4, h, i % 3 ? a : b);
            }
            rect(443, 645, 997, 24, '#cb8533');
            for (let x = 443; x < 1470; x += 43) path([[x, 645], [x + 19, 645], [x + 2, 669], [x - 17, 669]], pit);
            for (const side of [-1, 1]) {
                const x = 986 + side * 235;
                glow(x, 589, 157 + blast * 73, a, 0.4 + bass * 0.53);
                if (blast > 0) transformed(x, 592, -side * 0.084, 1, () => {
                    const h = blast * (171 + hit * 112 + air * 66);
                    glow(0, -h * 0.49, h * 0.81, b, 0.83);
                    for (let i = 0; i < 16; i++) {
                        const p = (t * 3 + noise(i)) % 1, u = Math.sin(i * 23 + t * 12) * (6 + p * 32) * blast;
                        path([[-14, 0], [u - 22 * blast, -h * p * 0.65], [u, -h * p], [u + 21 * blast, -h * p * 0.56], [14, 0]], i % 2 ? '#ff9f1f91' : '#ffda6f99');
                        ellipse(u * 1.84, -h * p * 1.28, 2, 6, c);
                    }
                    path([[-11, 0], [-20, -h * 0.37], [-3, -h * 0.59], [20, -h * 0.34], [12, 0]], '#fffde2');
                });
                rect(x - 24, 587, 48, 20, pit);
            }
            // Raised horns against the footlights. Near heads swing through a much wider arc.
            for (let row = 0; row < 2; row++) {
                const dark = row ? '#080811' : '#33101a', spacing = row ? 74 : 39;
                for (let i = 0; i < 1160 / spacing; i++) {
                    const x = 349 + spacing * i, phase = beat * TAU + 2 * noise(i + row), sway = Math.sin(phase) * (0.08 + bass * 0.29);
                    const y = 719 + row * 105 - noise(i + 73) * 38 + Math.cos(phase) * (8 + 17 * bass);
                    transformed(x, y, 0, row ? 1.37 : 0.8, () => {
                        if (i % 3 !== 1 && Math.abs(x - 986) > 124) transformed(0, 13, (i % 2 ? 0.43 : -0.4) + sway, 1, () => {
                            path([[-14, 51], [-12, -52], [-9, -113], [-15, -131], [-16, -157], [-10, -158], [-6, -137], [5, -137], [12, -164], [17, -163], [14, -123], [9, -112], [14, -56], [21, 52]], dark);
                            rect(-10, -106, 22, 7, row ? '#992c23' : '#702527');
                        });
                        path([[-58, 132], [-48, 31], [-14, 14], [14, 14], [48, 32], [57, 132]], dark);
                        transformed(0, 24, sway, 1, () => {
                            ellipse(0, -35, 21, 26, dark);
                            if (i % 2) path([[-20, -42], [-27, 2], [-10, -13], [10, 4], [34, 12], [20, -44]], dark);
                        });
                    });
                }
            }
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

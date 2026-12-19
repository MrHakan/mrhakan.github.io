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
            // Night shift on the default desktop. Backlit folds of polar light.
            const sky = () => {
                gradient(0, 0, 1440, 430, '#060d31', '#264ba6');
                gradient(0, 430, 1440, 235, '#264ba6', '#95ffec');
                glow(1210, 285, 450, '#8f5bff', .46);
                glow(865, 595, 300, c, .67);
                for (let i = 0; i < 2; i++) for (let x = 0; x < 1440; x += 3) {
                    const y = 394 - x * .16 + 98 * Math.sin(x * .005 + i) + 24 * Math.cos(.014 * x) + 100 * i;
                    const height = 168 + noise(x) * 90 + Math.sin(x * .09) * 20;
                    const light = g.createLinearGradient(x, y, x + 40, y - height);
                    light.addColorStop(0, rgba(b, 0)); light.addColorStop(.09, rgba(i ? a : '#58ffda', .38));
                    light.addColorStop(.44, rgba(i ? '#af79ff' : b, .18)); light.addColorStop(1, rgba(a, 0));
                    path([[x, y], [x + 5, y], [x + 5 + height / 5, y - height], [x + height / 5, y - height]], light);
                }
                for (let i = 0; i < 1450; i++) {
                    const x = noise(i) * 1440, y = noise(i + 81) * 525, r = 1 + noise(i + 49) ** 5 * 2;
                    rect(x, y, r, r, rgba(c, .18 + noise(i + 42) * .72));
                    if (r > 2.7) glow(x, y, 12, b, .45);
                }
                for (let i = 0; i < 8; i++) {
                    const x = 380 + noise(i) * 1100, y = 403 + noise(i + 7) * 116;
                    for (let j = 0; j < 22; j++) {
                        const dx = noise(i * 27 + j) * 220 - 110;
                        ellipse(x + dx, y - noise(j) * (110 - Math.abs(dx)) * .24, 28 + noise(j + 1) * 72, 7 + noise(j) * 8, '#cefaff0e');
                    }
                }
                transformed(690, 126, 0, 1, () => {
                    glow(0, 0, 138, b, .55);
                    g.beginPath(); g.arc(0, 0, 49, 0, TAU); g.clip();
                    g.beginPath(); g.rect(-50, -50, 100, 100); g.arc(21, -16, 49, 0, TAU);
                    g.fillStyle = '#f2ffff'; g.fill('evenodd');
                });
            };
            const stars = layer('space-sky', 1440, 665, sky);
            if (stars) g.drawImage(stars, 0, 0);
            else { g.save(); sky(); g.restore(); }
            for (let i = 0; i < 30; i++) {
                const pulse = Math.max(0, Math.sin(t * 2 + i));
                star(405 + noise(i) * 1040, noise(i + 34) * 510, 2 + pulse * (6 + air * 10), c, 0, 4);
            }
            for (let i = 0; i < 4; i++) {
                const p = (t * .33 + i * .25) % 1;
                const x = 1590 - p * 1300, y = p * 575 - 125 + 67 * i;
                const tail = g.createLinearGradient(x, y, x + 207, y - 92);
                tail.addColorStop(0, c); tail.addColorStop(1, rgba(b, 0));
                path([[x, y - 2], [x + 207, y - 92], [x, y + 2]], tail);
                glow(x, y, 13 + air * 14, b, .65); star(x, y, 6, '#fff', 0, 4);
            }
            // Three seamless, independently travelling ridgelines. Lights in the valley.
            for (let i = 0; i < 3; i++) {
                const top = 491 + i * 100, period = 1440;
                const paint = () => {
                    const ridge = x => 72 + Math.sin(x * TAU / period * 2 + i * 3) * 45 + Math.sin(x * TAU / period * 3 + i) * 18;
                    const edge = Array.from({ length: 241 }, (_, j) => [j * 6, ridge(j * 6)]);
                    path([...edge, [period, 410], [0, 410]], '#102451'); g.clip();
                    gradient(0, 0, period, 252, ['#589bc8', '#4ac998', '#167780'][i], ['#1b518b', '#123763', '#081731'][i]);
                    line(edge, rgba('#91fff1', .5), 5);
                    for (let j = 0; j < 550; j++) {
                        const x = noise(j) * period, y = ridge(x) + noise(j + 18) ** 2 * 66;
                        if (i === 1 && noise(j + 74) > .65) {
                            rect(x, y, 4, 2, '#ffe6af'); glow(x, y, 9, '#ffbb85', .5);
                        } else rect(x, y, 2 + noise(j + 70) * 36, 2, '#dcffff20');
                    }
                };
                const strip = layer('space-hill' + i, period, 410 - i * 100, paint);
                const shift = t * [15, 47, 116][i] % period;
                for (const x of [-shift, period - shift]) {
                    if (strip) g.drawImage(strip, x, top);
                    else transformed(x, top, 0, 1, paint);
                }
            }
            // The modem's upload stream flies out of the valley, one pixel at a time.
            const flight = (s, lane) => [965 + (212 * Math.sin(7 * s) + lane * 10) * s, 460 + s * 445];
            for (let lane = -3; lane <= 3; lane++) {
                const arc = Array.from({ length: 51 }, (_, j) => flight(j / 50, lane));
                line(arc, rgba(b, .09 + bass * .12), 10);
                line(arc, rgba(c, .25 + bass * .2), 1.5);
                for (let i = 0; i < 7; i++) {
                    const s = 1 - (noise(i + lane * 7) + t * .36) % 1, [x, y] = flight(s, lane);
                    rect(x, y, 3 + s * 9, 3 + s * 9, i % 2 ? b : c);
                }
            }
            const lift = Math.sin(t * .94) * 21 - bass * 17;
            glow(975, 396 + lift, 330 + 57 * bass, b, .43 + bass * .3);
            transformed(976 + Math.sin(t * .73) * 21, 355 + lift, -.079 + Math.sin(t * .65) * .046, 1, () => {
                rect(-218, -137, 464, 332, '#07174062'); rect(-232, -164, 464, 332, '#11359d');
                gradient(-231, -163, 462, 326, a, '#154bdd');
                gradient(-228, -161, 456, 37, '#609dff', '#0749c8');
                rect(-217, -154, 17, 22, c); rect(-217, -154, 17, 5, b);
                for (let i = 0; i < 3; i++) {
                    rect(-214, -146 + i * 4, 11, 1, a);
                    const x = 135 + 31 * i;
                    rect(x, -157, 28, 27, '#fff'); gradient(x + 2, -155, 24, 23, i === 2 ? '#ff996b' : '#7fabff', i === 2 ? '#da3317' : '#225ac8');
                    text(['_', '□', '×'][i], x + 14, -137, 21, '#fff', 'Arial', 'center');
                }
                text('Untitled - Notepad', -190, -136, 19, '#fff', 'Arial');
                rect(-226, -124, 452, 283, '#eeede3'); text('File  Edit  Format  View  Help', -215, -103, 16, '#132044', 'Arial');
                gradient(-223, -95, 446, 222, '#ffffff', '#e3f2ff'); rect(-223, -96, 446, 2, '#858ba2');
                const content = ['how to fly in 2009:', '> turn the volume up', '> believe the upload', '> with a spirit...'];
                let typed = Math.floor(at % 18 * 13), caret = false;
                content.forEach((v, i) => {
                    const y = i ? -37 + i * 44 : -52;
                    const run = i ? v.slice(0, Math.max(0, typed)) : v;
                    text(run, -201, y, 25, i ? '#1546ad' : '#071c4c', 'Courier New');
                    if (i && !caret && (typed <= v.length || i === 3)) {
                        rect(-199 + run.length * 15, y - 22, 3, 26, rgba(a, .55 + Math.cos(t * 7) * .44)); caret = true;
                    }
                    if (i) typed -= v.length + 3;
                });
                for (let i = 0; i < 2; i++) {
                    rect(-210 + i * 10, 132 + i * 7, 16, 12, '#153970');
                    rect(-208 + i * 10, 134 + i * 7, 12, 8, i ? b : a);
                }
                text('CONNECTED • 56 Kbps', -174, 150, 16, '#183972');
                for (let i = 0; i < 12; i++) rect(70 + i * 12, 134, 9, 17, i < 2 + bass * 10 ? a : '#c0cbe0');
            });
            for (let i = 4; i >= 0; i--) {
                const u = t - i * .09;
                transformed(1182 + 44 * Math.cos(u * 1.4), 467 + Math.sin(u * 1.8) * 57, -.08, 1.3, () => {
                    g.globalAlpha = i ? .38 / i : 1;
                    path([[0, 0], [0, 44], [11, 32], [23, 56], [31, 52], [19, 28], [37, 29]], '#fff', '#0a1530', 3);
                });
            }
        },
        rain() {
            const nave = () => {
                gradient(0, 0, 1440, 620, '#070818', '#222044');
                const lead = '#151633';
                const arch = (x, y, r, bottom, color, width) => {
                    g.beginPath(); g.moveTo(x - r, bottom); g.lineTo(x - r, y + r * 1.7);
                    g.bezierCurveTo(x - r, y + r * .86, x - r * .39, y + r * .35, x, y);
                    g.bezierCurveTo(x + r * .39, y + r * .35, x + r, y + r * .86, x + r, y + r * 1.7);
                    g.lineTo(x + r, bottom); g.strokeStyle = color; g.lineWidth = width; g.stroke();
                };
                // Paired lancets and a wheel of leaded glass under each pointed vault.
                for (const x of [399, 702, 1306, 1004]) {
                    const main = x === 1004, r = main ? 155 : 79, y = main ? 55 : 131;
                    const cy = y + r * .97;
                    arch(x, y - 94, r + 66, 601, '#323152', 6);
                    arch(x, y - 72, r + 47, 601, '#0b0d24', 32);
                    arch(x, y - 34, r + 24, 554, '#444569', 5);
                    arch(x, y - 19, r + 13, 553, '#07091a', 21);
                    arch(x, y, r, 551, b, 4);
                    g.save(); g.clip();
                    gradient(x - r, y, r * 2, 555 - y, main ? '#4056bb' : '#25337b', '#8875d3');
                    glow(x, cy, r * 1.45, b, .93); glow(x, cy, r * .7, '#ffffff', .95);
                    glow(x, 452, r * 1.45, c, main ? 1 : .37);
                    for (let j = -9; j <= 9; j++) for (let k = 0; k < 16; k++) {
                        const u = x + j * 18, v = y + k * 44 + (j % 2) * 22;
                        path([[u, v - 22], [u + 18, v], [u, v + 22], [u - 18, v]],
                            rgba(noise(j + k * 9) > .55 ? c : a, noise(k + j * 23) * .41), '#25256166', 1);
                    }
                    for (const side of [-1, 1]) {
                        const col = x + side * r * .485;
                        arch(col, cy + r * .34, r * .476, 552, lead, 8);
                        for (const sign of [-1, 1]) arch(col + sign * r * .23, cy + r * .82, r * .23, 551, lead, 4);
                        ellipse(col, cy + r * .71, r * .154, r * .154, rgba(a, .5), lead, 4);
                        for (let v = cy + r * 1.35; v < 550; v += 54) rect(col - r * .5, v, r, 4, '#22234a');
                    }
                    transformed(x, cy, 0, r / 155, () => {
                        ellipse(0, 0, 91, 91, null, lead, 9);
                        ellipse(0, 0, 80, 80, null, '#3c3a82', 4);
                        for (let j = 0; j < 12; j++) transformed(0, 0, TAU * j / 12, 1, () => {
                            ellipse(0, -52, 14, 29, rgba(j % 2 ? a : c, .6), lead, 4);
                            ellipse(0, -65, 5, 8, c);
                            path([[0, -22], [8, -50], [0, -43], [-8, -50]], lead);
                        });
                        ellipse(0, 0, 24, 24, c, lead, 6); star(0, 0, 18, a, 0, 8);
                    });
                    if (!main) rect(x - r, y, r * 2, 555 - y, '#0a104a66');
                    g.restore();
                    for (let j = 0; j < 3; j++) {
                        const w = r + 17 + 5 * j;
                        gradient(x - w, 551 + j * 9, w * 2, 9, '#626092', lead);
                    }
                }
                // Clustered stone piers, with their lit faces turned towards the choir.
                for (const x of [558, 808, 1200, 1450]) {
                    const side = x < 1004 ? 1 : -1;
                    for (let j = -1; j <= 1; j++) {
                        gradient(x + j * 17 - 9, 0, 18, 600, side > 0 ? '#0a0a1a' : '#393858', side > 0 ? '#393858' : '#0a0a1a', true);
                    }
                    rect(x + side * 26, 0, 2, 590, '#878ed1');
                    for (const y of [104, 574]) for (let j = 0; j < 4; j++) {
                        const w = 30 + 9 * Math.abs(j - 1);
                        gradient(x - w, y + j * 8, w * 2, 8, '#48496c', '#0e0f20');
                    }
                }
                for (let i = 0; i < 4; i++) {
                    const w = 195 + i * 55;
                    gradient(1004 - w, 578 + i * 11, w * 2, 11, '#5a5b93', '#0e0c28');
                }
                glow(1004, 480, 293, b, .5);
                for (let i = 0; i < 15; i++) {
                    const x = 900 + noise(i + 12) * 241, y = 180 + noise(i) * 232;
                    const light = g.createLinearGradient(x, y, x - 235, 625);
                    light.addColorStop(0, rgba(c, .15)); light.addColorStop(1, rgba(b, 0));
                    path([[x, y], [x + noise(i + 6) * 36, y], [x - 150, 625], [x - 286, 625]], light);
                }
            };
            const glass = layer('rain-nave', 1440, 622, nave);
            if (glass) g.drawImage(glass, 0, 0); else nave();
            const flood = () => {
                gradient(0, 0, 1440, 278, '#282855', '#040920');
                if (glass) {
                    g.save(); g.scale(1, -1);
                    for (let y = 0; y < 278; y += 2) {
                        g.globalAlpha = .22 + noise(y) * .43;
                        const dx = (noise(y + 9) - .5) * (12 + y * .17);
                        g.drawImage(glass, 0, 618 - y * 2, 1440, 4, dx, -y - 2, 1440, 2);
                    }
                    g.restore();
                }
                for (let j = -8; j <= 8; j++) line([[1004 + j * 64, 0], [1004 + j * 272, 278]], '#04051d7a', 3);
                for (let j = 0; j < 8; j++) rect(0, j * j * 5, 1440, 2, '#08082283');
                for (let j = 0; j < 670; j++) rect(420 + noise(j) * 1020, noise(j + 15) * 278, 3 + noise(j + 28) * 64, 2, j % 2 ? '#0202204d' : '#a3b5ff2a');
                gradient(0, 0, 1440, 278, '#07092311', '#04081cbb');
            };
            const floor = layer('rain-water', 1440, 278, flood);
            if (floor) g.drawImage(floor, 0, 622); else transformed(0, 622, 0, 1, flood);
            // Let the strike bloom in the glass, not across the entire screen.
            const flash = Math.max(0, (bass - .62) / .38) ** 2;
            if (flash > 0) {
                const side = Math.floor(at / 4) % 2 ? 1 : -1;
                transformed(1004 + 302 * side, 137, 0, 1, () => {
                    glow(0, 170, 252, c, flash * .8);
                    const bolt = [[-8, 6], [-36, 68], [-22, 58], [-27, 83], [8, 113], [-1, 132], [11, 127],
                        [27, 164], [24, 181], [40, 213], [14, 198], [6, 237], [-9, 253], [6, 272], [0, 279], [18, 321]];
                    line(bolt, rgba(b, flash * .47), 11); line(bolt, rgba('#ffffff', flash), 3);
                    line([bolt[4], [-21, 129], [-35, 185], [-56, 193], [-62, 225]], rgba(c, flash), 2);
                    line([bolt[7], [50, 184], [57, 181], [74, 240]], rgba(c, flash * .8), 1.5);
                });
            }
            glow(1004, 413, 222 + 120 * bass, c, .24 + .39 * bass);
            glow(1004, 659, 149, b, .16 + .19 * bass);
            // A single wind-blown silhouette, leaning back into the downpour.
            const figure = () => {
                const ink = '#08091d', gust = Math.sin(2.3 * t) * 9 - air * 20;
                for (let j = 0; j < 10; j++) {
                    const y = -204 + j * 3, end = -110 - 35 * Math.sin(j) + gust;
                    const wind = gust + Math.sin(t * 3 + j * .8) * 10;
                    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(-60, y - 25, -52, y + 55, end, y + 20 + wind + j * 3);
                    g.bezierCurveTo(-70, y + 61 + wind, -49, y - 4, -6, y + 12);
                    g.fillStyle = ink; g.fill();
                }
                path([[-21, -176], [-24, -195], [-18, -207], [-6, -213], [8, -210], [15, -204], [22, -204], [20, -200], [24, -191], [10, -182], [12, -169],
                    [29, -157], [21, -134], [16, -123], [25, -99], [32, -55], [63, -1], [-101 + gust, 0], [-51, -27], [-34, -78], [-18, -122], [-26, -158]], ink);
                path([[-21, -165], [-53, -135], [-95, -115 + gust], [-103, -105 + gust], [-88, -108 + gust], [-48, -120], [-16, -145]], ink);
                const hand = -140 - bass * 37;
                path([[19, -166], [56, -139], [88, hand], [104, hand - 7], [95, hand + 8], [53, -126], [16, -145]], ink);
                line([[13, -169], [56, -139], [88, hand]], c, 2);
                path([[16, -116], [30, -54], [60, -3], [29, -29]], '#454780');
                path([[-16, -117], [-25, -40], [-64, -5], [-32, -57]], '#292952');
            };
            transformed(1004, 674, 0, 1, () => {
                g.scale(1, -.87); g.globalAlpha = .61; figure();
                for (let i = 0; i < 95; i++) {
                    const x = noise(i) * 232 - 143 + Math.sin(t * 3 + i) * 8;
                    rect(x, -noise(i + 24) * 218, 8 + noise(i + 68) * 63, 2, '#9bb1ff38');
                }
            });
            ellipse(987, 674, 119, 8, '#08081dd9');
            transformed(1004, 674, 0, 1, figure);
            // Perspective rows of votives cast broken amber trails on the water.
            for (const side of [-1, 1]) for (let j = 0; j < 6; j++) {
                const scale = .44 + j * j * .059, x = 1004 + side * (97 + 142 * scale), y = 574 + 118 * scale;
                transformed(x, y, 0, scale, () => {
                    for (let k = 0; k < 3; k++) {
                        const u = (k - 1) * 19, v = -21 - 30 * noise(j + k * 71);
                        const flicker = Math.sin(t * 8 + j * 2 + k * 5);
                        gradient(u - 6, v, 12, -v, '#ffd199', '#692f36');
                        glow(u, v, 41, '#ff733c', .39 + air * .22);
                        ellipse(u + flicker, v - 6, 3, 7 + flicker * 2, '#fff2b7');
                        for (let m = 1; m < 10; m++) rect(u - 7 + 5 * Math.sin(m + t), m * 5, 14, 3, rgba('#ff994f', .55 - m * .05));
                    }
                });
            }
            for (let i = 0; i < 123; i++) {
                const speed = noise(i + 5), bottom = 645 + speed * 236;
                const p = (noise(i) + t * (.66 + speed * .79)) % 1, y = p * (bottom + 156) - 32;
                const x = 473 + noise(i + 20) * 1120 - .19 * y;
                if (y < bottom) {
                    const len = 19 + speed * 42 + air * 25;
                    line([[x, y], [x + .19 * len, y - len]], rgba(c, .21 + speed * .33), 1.3 + speed);
                } else {
                    const spread = (y - bottom) / 124, u = x + .19 * (y - bottom);
                    ellipse(u, bottom, 33 * spread, 6 * spread, null, rgba(c, .55 * (1 - spread)), 1.5);
                    if (spread < .5) line([[u - 7, bottom - 7], [u, bottom], [u + 5, bottom - 9]], rgba(c, .47), 2);
                }
            }
        },
        candy() {
            const ink = '#391343', milk = '#fff9ed', cx = 964;
            const beat = (at + .008) * 164.75 / 60, step = Math.PI * beat;
            const sway = Math.sin(step + .6), hop = (1 - Math.cos(step * 2)) * 9 + bass * 12;
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            g.lineJoin = g.lineCap = 'round';
            function icing(fill, weight, start, ...curves) {
                g.beginPath(); g.moveTo(...start);
                for (const p of curves) {
                    if (p.length === 2) g.lineTo(...p); else g.quadraticCurveTo(...p);
                }
                if (fill) { g.closePath(); g.fillStyle = fill; g.fill(); }
                if (weight) { g.lineWidth = weight; g.strokeStyle = ink; g.stroke(); }
            }
            function gloss(x, y, r, top, base) {
                const light = g.createRadialGradient(x - r * .32, y - r * .48, r * .07, x, y, r);
                light.addColorStop(0, top); light.addColorStop(.86, base); light.addColorStop(1, '#ffbcd9');
                return light;
            }
            function twinkle(x, y, r, color) {
                transformed(x, y, 0, r / 100, () => {
                    icing(color, 0, [0,-124], [9,-12,96,0], [9,10,0,124], [-9,10,-96,0], [-9,-12,0,-124]);
                });
            }
            function stage() {
                gradient(0, 0, 1440, 900, '#271047', '#a92080');
                glow(cx, 436, 656, a, .88);
                // A fluted arch of bulbs around the sugar crystal sunburst.
                for (let i = 0; i < 36; i++) transformed(cx, 463, i * TAU / 36, 1, () => {
                    path([[0,0],[-24,-501],[29,-501]], i % 2 ? '#ff99ea40' : '#97109336');
                });
                for (let i = 0; i < 620; i++) {
                    const x = 280 + noise(i) * 1170, y = noise(i + 67) * 565, r = 1 + noise(i + 5) ** 5 * 16;
                    ellipse(x, y, r, r, '#ffd9ed30', '#fff5dd3a', 1);
                }
                for (const [r, color, w] of [[491,ink,72],[512,b,7],[486,'#be338d',33],[459,a,13],[459,milk,4]]) {
                    ellipse(cx, 486, r, r * .93, null, color, w);
                }
                for (let i = 0; i <= 44; i++) {
                    const x = cx + 486 * Math.cos(i * Math.PI / 44), y = 486 - 452 * Math.sin(i * Math.PI / 44);
                    glow(x, y, 24, c, .75); ellipse(x, y, 8, 8, milk);
                }
                for (const [x,y,r] of [[cx,389,156],[701,290,106],[1227,290,106],[562,226,53],[1366,226,53]]) {
                    glow(x, y, r * 1.6, c, .59);
                    twinkle(x, y, r, milk); twinkle(x, y, r * .87, '#ffaf49'); twinkle(x, y, r * .73, c);
                }
                for (const s of [-1,1]) {
                    // Twisted striped candy sticks and ranks of gumdrops in the wings.
                    transformed(cx + s * 424, 338, s * .13, 1, () => {
                        gradient(-28, -303, 56, 590, '#cf9ade', milk, true);
                        for (let i = 0; i < 12; i++) {
                            const y = i * 52 - 284;
                            path([[-28,y],[28,y-28],[28,y],[ -28,y+28]], '#fb3289');
                        }
                        rect(8,-314,9,591,'#ffffff85'); rect(-28,-316,8,584,'#65104677');
                    });
                    for (let i = 0; i < 11; i++) {
                        const x = cx + s * (145 + 37 * i), y = 555 + 20 * Math.cos(i), r = 40 + 49 * noise(i);
                        ellipse(x, y, r, r, gloss(x, y, r, milk, i % 2 ? '#bc42e8' : '#ff448f'), ink, 3);
                        ellipse(x - r * .34, y - r * .65, r * .24, r * .10, '#fffa');
                    }
                }
                gradient(0, 565, 1440, 335, '#8d367e', '#230f42');
                for (const y of [713,681,649]) ellipse(cx, y, 539, 130, '#56134f', y === 681 ? b : a, 7);
                ellipse(cx, 625, 531, 127, '#ff6cb8', milk, 8);
                g.save(); g.clip();
                for (let j = 0; j < 8; j++) {
                    const y = 499 + 11 * j + 4 * j * j, v = y + 15 + j * 8;
                    for (let k = -14; k < 14; k++) {
                        const w = (y - 410) * .47, d = (v - 410) * .47;
                        path([[cx+k*w,y],[cx+(k+1)*w,y],[cx+(k+1)*d,v],[cx+k*d,v]],
                            (j + k) % 2 ? '#ffe0d4aa' : '#ac117c44', '#fff1fd86', 2);
                    }
                }
                gradient(423, 494, 1082, 248, '#fff4d7ad', '#fc4eba00');
                ellipse(cx,625,508,115,null,milk,4); g.restore();
                for (let i = -19; i <= 19; i++) {
                    const p = i * .077, x = cx + Math.sin(p) * 533, y = 675 + Math.cos(p) * 127;
                    glow(x,y,24,a,.83); ellipse(x,y,10,9,i % 2 ? c : milk);
                }
            }
            const house = layer('candy-house', 1440, 900, stage);
            if (house) g.drawImage(house, 0, 0); else stage();
            g.save(); g.globalCompositeOperation = 'lighter';
            for (const s of [-1,1]) for (let i = 0; i < 2; i++) {
                const x = cx + s * (287 + 136 * i), y = 109 - 87 * i;
                const end = cx + s * (365 - 467 * i + 119 * Math.sin(t * 1.8)), color = i ? b : c;
                const light = g.createLinearGradient(0,y,0,644);
                light.addColorStop(0,rgba(color,.43 + bass * .37)); light.addColorStop(1,rgba(color,.03));
                path([[x-12,y],[x+12,y],[end+132,644],[end-132,644]],light);
                glow(x,y,78,b,.68); twinkle(x,y,33 + 32 * air,milk);
                ellipse(end,644,132,24,rgba(color,.13 + .22 * bass));
            }
            for (let i = 0; i < 27; i++) {
                const pulse = Math.max(0,Math.sin(i + t * 4));
                twinkle(420 + noise(i) * 1020, 65 + noise(i + 21) * 506, 7 + pulse * (21 + 27 * air), i % 2 ? c : b);
            }
            g.restore();
            for (let i = -1; i <= 1; i++) {
                const hot = Math.floor(beat) % 3 === i + 1;
                transformed(cx + i * 181, 132 + Math.abs(i) * 27 - (hot ? bass * 12 : 0), i * .16, hot ? 1.06 : 1, () => {
                    for (const [y,w,color] of [[7,79,ink],[0,74,milk],[0,64,hot ? '#ff3286' : '#8e2186']]) line([[-52,y],[52,y]],color,w);
                    text('DANCE',0,19,47,ink,'Impact, Arial','center'); text('DANCE',0,15,47,hot ? milk : c,'Impact, Arial','center');
                });
            }
            // Three vinyl performers: peppermint bob, berry buns and orange sherbet curls.
            const troupe = [
                ['#ffdaab','#51ffe4','#146398','#ffe248','#f47c26'],
                ['#c46a4a','#ff5985','#871959',b,'#1881c6'],
                ['#ffa679','#ffbc44','#c44136','#d8a3ff','#8536ad']
            ];
            function portrait(i) {
                const [skin, hair, dark, trim] = troupe[i];
                g.lineCap = g.lineJoin = 'round';
                if (!i) icing(dark,6,[-82,0],[-97,65,-105,71],[-72,93,0,84],[82,89,102,68],[86,56,82,0]);
                if (i === 1) for (const s of [-1,1]) {
                    ellipse(68*s,-46,37,39,gloss(68*s,-46,40,hair,dark),ink,6);
                    ellipse(68*s-6,-65,14,6,'#ffbfc8');
                }
                ellipse(0,-10,86,83,gloss(0,-10,88,hair,dark),ink,6);
                for (const s of [-1,1]) {
                    ellipse(73*s,19,15,20,skin,ink,5);
                    ellipse(79*s,37,7,10,null,c,5);
                }
                icing(skin,5,[-72,-10],[-65,-62,0,-61],[65,-61,72,-10],[83,69,0,73],[-83,69,-72,-10]);
                icing('#a628591f',0,[-71,-6],[-60,51,8,59],[50,61,71,26],[55,76,-9,70],[-81,66,-71,-6]);
                for (const s of [-1,1]) {
                    ellipse(s*51,30,14,8,'#ff497296'); ellipse(s*54,28,4,2,'#fff9');
                    icing(null,5,[s*19,-12],[s*31,-20,s*45,-12]);
                }
                icing(ink,3,[-19,33],[0,39,19,32],[14,55,0,55],[-13,55,-19,33]);
                ellipse(1,48,10,5,'#ff718b');
                if (i === 2) {
                    for (let j = 0; j < 5; j++) {
                        const x = -60 + 30 * j, y = -48 - Math.sin(j * .85) * 17;
                        ellipse(x,y,29,31,gloss(x,y,32,c,hair),ink,4);
                    }
                } else {
                    icing(hair,5,[-78,24],[-105,-77,-17,-89],[70,-105,84,-23],[84,12,72,23],[63,-22,33,-45],
                        i ? [8,-4,-45,-16] : [8,-16,-9,-20],[-36,-7,-53,-17],[-60,-3,-78,24]);
                    icing(dark,0,[-69,-16],[-42,-19,-16,-49],[-30,-25,-44,-21],[-27,-16,-5,-27],[-55,-1,-54,-19]);
                    icing('#ffffff9c',0,[-66,-47],[-34,-88,14,-78],[-7,-76,-32,-54],[-34,-64]);
                }
                icing(null,12,[-68,-54],[-5,-117,66,-57]); g.lineWidth = 7; g.strokeStyle = milk; g.stroke();
                star(62,-46,20,ink,.25); star(62,-46,15,trim,.25);
            }
            function performer(i) {
                const [, , , trim, shade] = troupe[i], hip = sway * (33 + bass * 12), h = -128 - hop;
                const head = -sway * 13, y = h - 167;
                ellipse(0,1,111-hop,18,'#51144766');
                for (const s of [-1,1]) {
                    const foot = s * 59, rise = Math.max(0, -s * sway) ** 3 * (28 + 20 * bass);
                    const leg = [[hip+s*24,h],[s*41+hip*.75,-82-hop*.6],[foot,-31-rise]];
                    line(leg,ink,48); line(leg,shade,38); line(leg,trim,25);
                    transformed(foot,-21-rise,s * rise * .006,1,() => {
                        g.scale(s,1);
                        icing(milk,6,[-25,14],[-26,-29],[19,-31],[22,-17],[53,-14,47,14],[33,23,-25,18]);
                        line([[-21,8],[42,8]],shade,8); line([[-15,-19],[15,-19]],trim,10);
                        line([[14,-10],[23,-14]],ink,4);
                    });
                    const wrist = head + s * (104 + Math.cos(step * 2) * 7), lift = i === 1 ? 51 : -7;
                    const arm = [[head+s*34,y+88],[head+s*107,y+58-lift*.67],[wrist,y-17-lift]];
                    line(arm,ink,43); line(arm,shade,33); line(arm,trim,23);
                    transformed(wrist,y-24-lift,s * (.24 + Math.sin(step * 2) * (.5 + air * .23)),1,() => {
                        g.scale(s,1);
                        // Finger fan opens and closes at double the hip frequency.
                        for (const [w,color] of [[16,ink],[8,milk]]) {
                            for (let j = -1; j <= 1; j++) line([[j*10,-2],[j*(14+4*Math.cos(2*step)),-33+Math.abs(j)*9]],color,w);
                            line([[-7,3],[-24,-8]],color,w);
                        }
                        ellipse(0,1,20,19,milk,ink,4); ellipse(0,-5,17,16,milk);
                        ellipse(0,3,9,7,'#ff89ac'); line([[-16,22],[17,22]],ink,17); line([[-16,22],[17,22]],c,9);
                    });
                }
                const hem = h + 16;
                icing(shade,6,[head-39,y+69],[head+39,y+69],[hip+44,h-31],[hip+64,hem],[hip,hem+19,hip-64,hem],[hip-43,h-32]);
                icing(trim,0,[head-34,y+76],[head+32,y+76],[hip+31,h-31],[hip+40,hem-8],[hip-14,hem+1,hip-53,hem-7],[hip-37,h-34]);
                line([[hip-39,h-21],[hip+40,h-21]],ink,9);
                star(hip,h-20,17,c); line([[head-36,y+68],[head,y+102],[head+36,y+68]],milk,10);
                transformed(head,y,-.115*sway,1,() => {
                    for (const s of [-1,1]) transformed(s*34,-75,s*.28 - .24*Math.sin(step-.45),1,() => {
                        ellipse(0,-31,17,44,milk,ink,6); ellipse(0,-31,8,32,'#ff86b3');
                    });
                    const face = layer('candy-face'+i,224,200,() => transformed(112,104,0,1,() => portrait(i)));
                    if (face) g.drawImage(face,-112,-104); else portrait(i);
                    for (const s of [-1,1]) {
                        const x = s*32;
                        if (i === 2) { ellipse(x,9,24,22,'#ffffff38',ink,5); line([[-8,7],[8,7]],ink,5); }
                        if (Math.cos(beat * Math.PI / 4 + i*2) > .992 || (s > 0 && !i)) icing(null,7,[x-12,12],[x,0,x+12,12]);
                        else {
                            ellipse(x+sway*3,8,10,15,ink); ellipse(x+sway*3-3,3,4,5,milk);
                        }
                    }
                });
            }
            for (const i of [0,2,1]) transformed(cx+(i-1)*234,i === 1 ? 699 : 642,0,i === 1 ? 1.05 : .85,() => performer(i));
            for (const s of [-1,1]) transformed(cx+s*459,734-s*34, -.39*s+.07*sway,1,() => {
                line([[0,0],[0,256]],ink,31); line([[0,0],[0,256]],milk,18);
                ellipse(0,0,93,93,gloss(0,0,96,milk,s > 0 ? b : c),ink,8);
                const coil = Array.from({length: 100}, (_, j) => {
                    const phi = j*.162 + s*t;
                    return [.81*j*Math.cos(phi),.81*j*Math.sin(phi)];
                });
                line(coil,'#c32179',19); line(coil,a,13);
                icing('#fffb',0,[-74,-24],[-58,-78,5,-77],[-31,-69,-74,-24]);
                twinkle(-51,-54,24+air*18,milk);
            });
            // Foil twists catch the footlights. Keep the faces and lettering clear.
            for (let i = 0; i < 72; i++) {
                const x = 344 + noise(i) * 1150 + 42*Math.sin(t*2+i), y = (noise(i+37)*975+t*(99+97*noise(i+14)))%975-40;
                if (y > 68 && y < 483 && Math.abs(x-cx) < 332) continue;
                transformed(x,y,t*2.7+i,.56+noise(i+6)*.86,() => {
                    const color = [b,c,a,milk][i%4];
                    if (i%5) rect(-4,-9,8,17*Math.sin(t*6+i),color);
                    else {
                        for (const s of [-1,1]) path([[s*7,0],[s*21,-10],[s*18,1],[s*22,11]],color,ink,2);
                        ellipse(0,0,11,10,gloss(0,0,11,milk,color),ink,2);
                    }
                });
            }
        },
        matrix() {
            // A black-glass roof above a canyon of server towers.
            const city = () => {
                gradient(0, 0, 1440, 625, '#010c0b', '#09543c');
                glow(1040, 535, 470, a, .8); glow(1040, 474, 307, b, .85);
                for (let depth = 0; depth < 3; depth++) {
                    const w = [31, 57, 102][depth], color = ['#176453', '#073a30', '#021414'][depth];
                    for (let i = 0; i * w < 1500; i++) {
                        const seed = i + depth * 55, x = i * w - 16;
                        const rim = Math.min(1, Math.abs(x - 1010) / 295);
                        const y = 506 + depth * 37 - (82 + 248 * rim) * noise(seed + 15);
                        const h = 625 - y, lit = x < 1000 ? x + w - 3 : x;
                        rect(x, y, w - 2, h, color);
                        rect(x + 6, y - 12, w * .52, 12, color);
                        rect(x + w * .4, y - 45, 2, 45, color);
                        rect(x + w * .4, y - 45, 3, 3, c);
                        rect(lit, y, 2, h, rgba(a, .65));
                        rect(x, y, w, 2, rgba(b, .36));
                        rect(x + w * .29, y, w * .7, h, '#000d133d');
                        for (let k = 5; k < w - 7; k += 7 + depth * 3) {
                            for (let j = 8; j < h; j += 8 + depth * 2) {
                                const power = noise(seed * 127 + j * 7 + k);
                                if (power > .38) rect(x + k, y + j, 3 + depth * 2, 4, rgba(power > .91 ? b : c, power * .55));
                            }
                        }
                        if (depth === 2) {
                            rect(x + w - 14, y, 11, h, '#021414');
                            gradient(x + w - 11, y + 10, 3, h * .7, c, '#02392b');
                        }
                    }
                    glow(1040, 520 + depth * 34, 394 - 37 * depth, a, .48);
                }
                gradient(0, 568, 1440, 56, '#00cd7200', '#011914');
                gradient(0, 624, 1440, 276, '#074535', '#01080c');
                rect(0, 622, 1440, 4, c);
                for (let i = -47; i <= 20; i++) {
                    line([[1010 + i * 24, 625], [1010 + i * 149, 900]], rgba(a, .56), 1.5);
                }
                for (let j = 0; j < 12; j++) {
                    const y = 625 + j * j * 2.5, step = 24 + (y - 625) * 125 / 275;
                    rect(0, y, 1440, 1.5, rgba(c, .42));
                    for (let i = -21; i <= 16; i++) rect(1008 + step * i, y - 1, 4, 4, rgba(b, .59));
                }
                for (let i = 0; i < 340; i++) {
                    rect(290 + noise(i) * 1160, 626 + noise(i + 3) ** 3 * 274, 2, noise(i + 84) * 53, '#76ffb415');
                }
            };
            const roof = layer('matrix-city', 1440, 900, city);
            if (roof) g.drawImage(roof, 0, 0); else city();
            // Stamp whole trails, then mutate just the bright leading characters.
            const symbols = '01カミハネツ47キユナ96';
            const glyph = i => symbols[Math.floor(noise(i) * symbols.length)];
            const column = col => {
                for (let row = 0; row < 18; row++) {
                    text(glyph(col * 45 + row), 12, 18 + 23 * row, 19, rgba(a, ((row + 1) / 18) ** 1.5), 'monospace', 'center');
                }
            };
            const code = layer('matrix-code', 384, 414, () => {
                for (let col = 0; col < 16; col++) transformed(col * 24, 0, 0, 1, () => column(col));
            });
            for (let col = 0; col < 68; col++) {
                const x = 264 + col * 17.5, scale = .53 + noise(col + 7) * .68;
                const limit = 422 + Math.min(214, Math.abs(x - 1030) * .71);
                const y = (noise(col) * limit + t * (105 + 92 * scale)) % limit;
                const alpha = Math.min(1, (limit - y) / 135);
                transformed(x, y, 0, scale, () => {
                    g.globalAlpha = alpha * (.3 + scale * .42 + air * .18);
                    if (code) g.drawImage(code, col % 16 * 24, 0, 24, 414, -12, -429, 24, 414);
                    else transformed(-12, -429, 0, 1, () => column(col % 16));
                    glow(0, 0, 17 + air * 10, a, .69);
                    text(glyph(col + Math.floor(t * 9)), 0, 5, 21, '#dbffef', 'monospace', 'center');
                });
            }
            for (let j = 0; j < 3; j++) {
                const p = (j / 3 + t * .28) % 1;
                rect(0, 625 + 275 * p * p, 1440, 1 + 4 * p, rgba(c, (.2 + .65 * bass) * (1 - p)));
            }
            glow(1051, 451, 227 + bass * 92, b, .49 + bass * .31);
            // Keystrokes leave the roof as light: each one picks a street of the
            // glass grid and runs it to the skyline, where a tower answers.
            const lane = (k, s) => [1010 + k * (149 + (24 - 149) * s), 900 - 275 * s];
            g.save(); g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 10; i++) {
                const period = 1.3 + noise(i + 40) * 1.4, clock = t + noise(i + 90) * period;
                const p = clock / period % 1, n = Math.floor(clock / period);
                const k = Math.round(noise(i * 13 + n * 7) * 14) - 7 || 2;
                const s = .1 + .9 * (1 - (1 - p) ** 2.2), tail = Math.max(.06, s - .3 - bass * .15);
                const [x0, y0] = lane(k, tail), [x1, y1] = lane(k, s);
                const power = (.45 + .55 * bass) * Math.min(1, p * 8);
                const trail = g.createLinearGradient(x0, y0, x1, y1);
                trail.addColorStop(0, rgba(a, 0)); trail.addColorStop(1, rgba(b, power));
                line([[x0, y0], [x1, y1]], trail, 2 + 6 * (1 - s));
                line([[(x0 + x1 * 3) / 4, (y0 + y1 * 3) / 4], [x1, y1]], rgba('#efffe9', power * .8), 1 + 2 * (1 - s));
                glow(x1, y1, 8 + 30 * (1 - s) * (.6 + bass), b, power * .8);
                if (p > .86) {
                    // The packet lands: a column of windows lights up and fades.
                    const f = (p - .86) / .14, x = 1010 + k * 24, h = 90 + noise(k + 30) * 170;
                    const rise = g.createLinearGradient(0, 625, 0, 625 - h);
                    rise.addColorStop(0, rgba(b, (1 - f) * (.5 + bass * .4))); rise.addColorStop(1, rgba(a, 0));
                    rect(x - 3, 625 - h * Math.min(1, f * 3), 6, h * Math.min(1, f * 3), rise);
                    glow(x, 624, 40 + 40 * bass, c, (1 - f) * .6);
                }
            }
            g.restore();
            // The night shift: someone in a hoodie, back to us, laptop on a crate.
            transformed(1092, 812, 0, 1.12, () => {
                const ink = '#010806', nod = Math.sin(t * 2.3) * 2 + bass * 4, lit = .5 + bass * .5;
                // Reflection and contact shadow on the black glass.
                const mirror = g.createLinearGradient(0, 0, 0, 80);
                mirror.addColorStop(0, '#00140fc8'); mirror.addColorStop(1, '#00140f00');
                path([[-136, 0], [136, 0], [120, 70], [-120, 70]], mirror);
                ellipse(-8, 2, 178, 16, '#000604d0');
                // Screen spill on the roof in front of the coder, and its halo.
                g.save(); g.globalCompositeOperation = 'lighter';
                transformed(-96, -40, 0, 1, () => {
                    g.scale(1, .22); glow(0, 0, 260, c, .32 + .3 * bass);
                });
                glow(-112, -96, 120 + 50 * bass, b, .26 + .26 * bass);
                g.restore();
                // The crate and the laptop, half hidden by a shoulder.
                path([[-214, -18], [-118, -18], [-112, -66], [-208, -66]], '#03150f', '#0b4a37', 2);
                line([[-206, -42], [-114, -42]], '#0b4a37', 2);
                path([[-206, -66], [-116, -66], [-102, -76], [-196, -78]], '#062a20');
                path([[-198, -78], [-108, -76], [-98, -150], [-184, -160]], '#bfffe0');
                path([[-192, -84], [-112, -82], [-104, -144], [-180, -152]], '#03241b');
                for (let j = 0; j < 7; j++) {
                    const w = 18 + noise(j + Math.floor(t * 6) * 3) * 52;
                    rect(-178 + j * 1.3, -144 + j * 8.4, w, 3, j === 6 ? '#efffe9' : rgba(b, .85));
                }
                // A cable runs off the crate towards the roof edge.
                line([[-150, -20], [-176, 10], [-260, 24], [-420, 20], [-560, 34]], '#062019', 4);
                for (let j = 0; j < 3; j++) {
                    const u = (t * .5 + j / 3) % 1, x = -170 - 390 * u;
                    glow(x, 14 + 20 * u * u, 10 + 12 * bass, b, .5 + .5 * bass);
                }
                // Hips and crossed legs.
                path([[-128, 0], [-122, -24], [-92, -40], [94, -40], [124, -22], [130, 0]], ink);
                // The hoodie: hunched shoulders, a heavy hood and a slight lean to the screen.
                transformed(0, -40, -.04 - nod * .004, 1, () => {
                    g.beginPath(); g.moveTo(-82, 4);
                    g.quadraticCurveTo(-100, -70, -90, -118);
                    g.quadraticCurveTo(-84, -150, -50, -162);
                    g.bezierCurveTo(-66, -204, -44, -244, -4, -256);
                    g.lineTo(18, -268);
                    g.quadraticCurveTo(22, -256, 30, -248);
                    g.bezierCurveTo(56, -232, 64, -192, 52, -162);
                    g.quadraticCurveTo(90, -150, 94, -112);
                    g.quadraticCurveTo(102, -60, 86, 4);
                    g.closePath(); g.fillStyle = ink; g.fill();
                    // Rim light from the city glow behind, brighter on each kick.
                    g.lineCap = 'round';
                    line([[-92, -112], [-84, -150], [-50, -162]], rgba(c, .45 + .5 * lit), 2.5);
                    line([[-52, -170], [-56, -206], [-36, -238], [-4, -256], [18, -268], [30, -248], [50, -228]], rgba(b, .55 + .45 * lit), 2.5);
                    line([[54, -162], [86, -148], [94, -112]], rgba(a, .5 + .4 * lit), 2);
                    // The hood's opening shows as a sliver of screen light by the cheek.
                    path([[-56, -196], [-50, -222], [-42, -184], [-48, -166]], rgba(b, .25 + .35 * lit));
                    line([[-90, -110], [-98, -64], [-84, -6]], rgba(b, .25 + .55 * lit), 3);
                    // Seams and folds pick up a little of the screen light.
                    line([[-4, -150], [0, -90], [4, -10]], '#0a3a2c', 2);
                    path([[-44, -160], [-10, -146], [50, -160], [8, -138]], '#03140f');
                    line([[-40, -160], [-6, -140], [48, -158]], '#0e4a38', 2);
                    line([[-70, -96], [-46, -66], [-56, -30]], '#062a20', 2);
                    line([[70, -100], [52, -70], [62, -28]], '#062a20', 2);
                    // Drawstring tips swing out past the hood as the head nods.
                    line([[-38, -150], [-58, -122 + nod]], '#0e4a38', 2);
                    rect(-61, -124 + nod, 5, 9, rgba(b, .7));
                });
                // Glyphs drift up off the screen and join the rain.
                g.font = '700 21px monospace'; g.textAlign = 'center';
                for (let j = 0; j < 14; j++) {
                    const p = (t * .28 + noise(j + 3)) % 1, x = -150 + noise(j + 11) * 90 + Math.sin(t + j) * 18 * p;
                    g.globalAlpha = (1 - p) * Math.min(1, p * 6) * (.35 + .65 * air);
                    g.fillStyle = j % 3 ? b : '#efffe9';
                    g.fillText(glyph(j + Math.floor(t * 2 + noise(j) * 9)), x, -160 - p * 340);
                }
                g.globalAlpha = 1;
            });
            // A terminal hangs over the skyline, typing out the title on loop.
            const title = 'CLUBBED TO DEATH', typed = Math.min(title.length, Math.floor(((at % 14) + 6) * 3.5));
            rect(684, 167, 336, 118, '#000907a6'); rect(674, 157, 336, 118, '#02110bf2');
            rect(674, 157, 336, 4, b); rect(674, 161, 4, 114, a);
            for (let i = 0; i < 27; i++) rect(678, 164 + i * 4, 332, 1, '#2bff9322');
            rect(678, 164 + t * 43 % 109, 332, 3, rgba(c, .21));
            text('> ' + title.slice(0, typed) + (Math.floor(t * 2.5) % 2 ? '_' : ''), 694, 212, 26, b);
            text('NIGHT BUILD: KEYS LOUD', 697, 250, 17, a);
            for (let i = 0; i < 6; i++) rect(938 + 9 * i, 236, 5, 15, i < 1 + bass * 5 ? c : '#104532');
        },
        disco() {
            const club = () => {
                gradient(0, 0, 1440, 585, '#090924', '#450f45');
                glow(683, 466, 409, a, .58); glow(1290, 438, 372, b, .57);
                gradient(0, 578, 1440, 322, '#162148', '#060417');
                for (let i = 0; i < 23; i++) {
                    const x = i * 68;
                    line([[x, 8], [x + 34, 50], [x + 68, 8]], '#223451', 5);
                    rect(x, 44, 68, 7, '#122136');
                    rect(x, 540, 55, 7, i % 3 ? a : b);
                }
            };
            const room = layer('disco-room', 1440, 900, club);
            if (room) g.drawImage(room, 0, 0); else club();
            for (let i = 0; i < 6; i++) {
                const x = 425 + 195 * i, color = i % 2 ? b : a, aim = 953 + Math.sin(t * .86 + i * 2) * 488;
                const cone = g.createLinearGradient(x, 66, aim, 685);
                cone.addColorStop(0, rgba(color, .51 + bass * .35)); cone.addColorStop(1, rgba(color, 0));
                path([[x - 10, 70], [x + 10, 70], [aim + 115, 681], [aim - 115, 681]], cone);
                path([[x, 68], [aim + 39, 681], [aim - 11, 681]], cone);
                rect(x - 22, 44, 44, 26, '#02051c'); ellipse(x, 70, 16, 6, c); glow(x, 71, 47 + bass * 19, color, .83);
            }
            // Pools of mirror light wheel over the walls and a crowd in silhouette.
            for (let i = 0; i < 75; i++) {
                const angle = t * .43 + i, orbit = 239 + noise(i) * 450;
                const x = 934 + Math.cos(angle) * orbit, y = 269 + Math.sin(angle) * orbit * .63;
                ellipse(x, y, 6 + noise(i + 4) * 13, 3 + air * 6, rgba(i % 4 ? c : b, .14 + noise(i + 6) * .46));
            }
            for (let i = 0; i < 45; i++) {
                const x = 295 + i * 26, y = 500 + noise(i + 3) * 41 + Math.sin(t * 5 + i) * 8 - bass * 18;
                const ink = i % 2 ? '#110b29' : '#080c20', wave = Math.sin(t * 3 + i) * 18;
                ellipse(x, y, 15, 18, ink);
                path([[x - 27, 580], [x - 21, y + 25], [x, y + 9], [x + 22, y + 25], [x + 29, 580]], ink);
                if (i % 3) {
                    const hand = x + 21 + wave, high = y - 30 - noise(i) * 51;
                    line([[x + 3, y + 34], [x + 30, y - 1], [hand, high]], ink, 11);
                    ellipse(hand, high, 8, 10, ink);
                    if (i % 2) line([[hand, high], [hand + wave * .23, high - 19]], ink, 5);
                }
            }
            // Concentric ripples chase the kick from the back of the LED floor.
            for (let row = 0; row < 7; row++) {
                const y = 580 + row * row * 6.6, bottom = 580 + (row + 1) ** 2 * 6.6;
                const w = 54 + (y - 580) * .53, next = 54 + (bottom - 580) * .53;
                for (let k = -Math.ceil(965 / w); k < 475 / w; k++) {
                    const pulse = .5 + .5 * Math.cos(Math.hypot(row, k) * 1.8 - t * 4.8);
                    const color = (k + row) % 2 ? a : b;
                    path([[965 + k * w, y], [965 + (k + 1) * w, y], [965 + (k + 1) * next, bottom], [965 + k * next, bottom]],
                        rgba(color, .13 + pulse * (.24 + bass * .48)), '#100c21', 4);
                }
            }
            for (let i = 0; i < 21; i++) {
                const theta = t * .43 + i, d = 267 + noise(i) * 382;
                const x = 983 + Math.cos(theta) * d, y = 738 + Math.sin(theta) * d * .24;
                transformed(x, y, 0, 1, () => {
                    g.scale(1, .28); glow(0, 0, 67, i % 2 ? b : a, .24 + bass * .31);
                    ellipse(0, 0, 22, 22, rgba(c, .12 + air * .35));
                });
            }
            ellipse(996, 784, 327, 57, '#080a2485');
            // A tilted text belt, drawn behind and in front of the rotating sphere.
            transformed(936, 245, -.18, 1, () => {
                const belt = front => {
                    const phrase = 'AROUND THE WORLD • ';
                    const arc = Array.from({ length: 81 }, (_, j) => {
                        const theta = j * Math.PI / 80;
                        return [310 * Math.cos(theta), (front ? 111 : -111) * Math.sin(theta)];
                    });
                    line(arc, front ? b : a, 43); line(arc, '#100c2e', 38);
                    for (let j = 0; j < phrase.length * 5; j++) {
                        const theta = TAU * (j / (phrase.length * 5) - at / 20);
                        const u = Math.sin(theta), v = Math.cos(theta);
                        if ((u > 0) !== front) continue;
                        transformed(-310 * v, 111 * u, Math.atan2(111 * v, 310 * u), 1, () => {
                            g.scale(.38 + .62 * Math.abs(u), 1);
                            text(phrase[j % phrase.length], 0, 9, 25, front ? c : a, 'Arial', 'center');
                        });
                    }
                };
                belt(false);
                transformed(0, 0, .18, 1, () => {
                    rect(-3, -255, 6, 108, '#78b5d1'); rect(-12, -166, 24, 16, c);
                });
                glow(0, 0, 255 + bass * 35, b, .56);
                ellipse(0, 0, 154, 154, '#07132b', c, 3);
                // Project latitude/longitude tiles; two banks of lights reflected in the facets.
                const step = TAU / 36;
                const point = (lon, lat) => [152 * Math.sin(lon) * Math.cos(lat), 152 * Math.sin(lat)];
                for (let row = -9; row < 9; row++) for (let col = -10; col < 10; col++) {
                    const lat = row * step, lon = col * step + t * .46 % step;
                    if (Math.abs(lon + step / 2) > Math.PI / 2) continue;
                    const shine = Math.cos(lon * 5 + lat * 1.5) * Math.sin(4 * lat + .9);
                    const fleck = noise(row * 53 + col - Math.floor(t * .46 / step));
                    const ice = lon + .4 * lat < .15;
                    const color = shine + fleck > 1.08 ? c : ice ? a : b;
                    path([point(lon, lat), point(lon + step, lat), point(lon + step, lat + step), point(lon, lat + step)],
                        rgba(color, .13 + fleck * .46 + Math.abs(shine) * .41), '#0a122d', 1.5);
                }
                glow(-80, -68, 108, c, .81); glow(93, 0, 100, b, .75);
                belt(true);
                for (let i = 0; i < 6; i++) {
                    const x = [-84, 105, 45, -147, -24, 162][i], y = [-79, -15, -124, 44, 60, -41][i];
                    const size = 8 + Math.max(0, Math.sin(t * 3 + i * 2.6)) * (19 + 22 * air);
                    glow(x, y, size * 2, c, .65);
                    path([[x, y - size], [x + 4, y - 4], [x + size, y], [x + 4, y + 4], [x, y + size], [x - 4, y + 4], [x - size, y], [x - 4, y - 4]], '#fff');
                }
            });
            // The resident DJ: split chrome shell, dark glass and a live spectrum in the visor.
            transformed(1126, 460, 0, 1, () => {
                path([[-53, 41], [-129, 89], [-163, 204], [143, 226], [126, 97], [57, 41]], '#07091b', '#36204e', 5);
                line([[-160, 188], [-125, 91], [-49, 49]], a, 8);
                line([[144, 196], [122, 96], [62, 49]], b, 9);
                path([[-56, 50], [-19, 144], [-92, 85]], '#203a55'); path([[48, 52], [89, 89], [10, 151]], '#592958');
                transformed(-3, -8 + 12 * bass, -.14 + .07 * Math.sin(t * 3.7) + bass * .13, 1, () => {
                    const chrome = g.createLinearGradient(-87, -60, 86, 12);
                    [a, c, '#31547f', '#0b1833', '#acdef3', b, '#551744'].forEach((color, i) => chrome.addColorStop(i / 6, color));
                    ellipse(0, 0, 92, 92, chrome, '#060c21', 6);
                    path([[-87, 9], [-71, 62], [-38, 89], [24, 85], [75, 38], [80, 0]], chrome, '#0a1530', 5);
                    path([[-89, -27], [-41, -44], [61, -33], [65, 12], [7, 43], [-76, 33], [-95, 12]], '#06061d', a, 4);
                    path([[-87, -23], [-41, -38], [54, -29], [-45, -17], [-84, 1]], '#205077');
                    line([[-73, 26], [2, 35], [52, 12]], b, 3);
                    for (let j = 0; j < 15; j++) {
                        const h = 4 + (10 + bass * 20) * (.5 + .5 * Math.sin(1.4 * j + t * 6));
                        rect(-72 + j * 7, 7 - h / 2, 4, h, j > 9 ? b : c);
                    }
                    ellipse(73, 1, 29, 46, chrome, '#03081c', 5); ellipse(75, 2, 19, 32, '#0d0d27', b, 3);
                    ellipse(75, 2, 9, 17, b); glow(75, 2, 38, b, .39 + bass * .49);
                    for (let i = 0; i < 5; i++) rect(-45 + i * 8, 54, 5, 14, '#081226');
                });
            });
            // Brushed metal console; the highlights stay put while the record turns.
            transformed(965, 691, -.095, 1, () => {
                rect(-251, -106, 502, 242, '#050c1a'); rect(-249, 114, 498, 5, a);
                gradient(-251, -119, 502, 228, '#447797', '#11233d');
                rect(-251, -119, 502, 4, c); rect(247, -119, 4, 228, b);
                transformed(-87, -2, 0, 1, () => {
                    g.scale(1, .74);
                    ellipse(0, 0, 144, 144, '#081122', a, 5);
                    for (let j = 0; j < 16; j++) ellipse(0, 0, 43 + j * 6, 43 + j * 6, null, '#2a344f', 2);
                    path([[-38, -16], [-136, -24], [-107, -83]], '#a3f3ff46');
                    path([[38, 16], [136, 24], [107, 83]], '#ff75bf55');
                    transformed(0, 0, t * 2.1, 1, () => {
                        ellipse(0, 0, 39, 39, a); text('DP', 0, 22, 23, '#051934', 'Arial', 'center');
                        ellipse(0, 0, 5, 5, c); rect(-12, -28, 24, 4, '#14234a');
                        for (let j = 0; j < 36; j++) ellipse(137 * Math.cos(j * TAU / 36), 137 * Math.sin(j * TAU / 36), 3, 3, c);
                    });
                });
                ellipse(98, -76, 23, 23, '#11233b', c, 4);
                const arm = [[98, -79], [87, 5], [7, 32]];
                line(arm, '#070920', 15); line(arm, c, 8); rect(-6, 23, 32, 20, b);
                rect(141, -98, 89, 121, '#061325');
                for (let j = 0; j < 6; j++) {
                    const h = (34 + 65 * bass) * (.69 + .31 * Math.cos(j * 1.5 + t * 5));
                    rect(151 + 13 * j, 12 - h, 7, h, j < 4 ? a : b);
                }
                for (let j = 0; j < 4; j++) ellipse(86 + j * 42, 74, 13, 13, '#080c22', c, 3);
                rect(-238, 66, 34, 33, '#ff579d'); glow(-220, 82, 45, b, .4 + bass * .4);
            });
            // Articulated gloves ride the vinyl and the gain knob.
            const scratch = 14 * Math.sin(t * 4.2) * (.32 + bass);
            path([[1006, 546], [939, 545], [871 + scratch, 608], [916 + scratch, 635], [972, 599], [1012, 596]], '#101128', '#020518', 5);
            line([[1006, 546], [939, 545], [872 + scratch, 608]], a, 5);
            path([[1230, 559], [1278, 568], [1335, 666], [1319, 701], [1220, 740], [1194, 691], [1258, 650]], '#101128', '#020518', 5);
            line([[1247, 555], [1278, 568], [1335, 666], [1319, 701], [1220, 740]], b, 6);
            line([[1300, 669], [1229, 701]], '#542148', 13);
            const glove = color => {
                rect(-24, -18, 48, 40, '#131b35'); rect(-23, -19, 46, 7, color);
                gradient(-23, -7, 46, 17, '#b0dafa', '#344567');
                for (let i = 0; i < 4; i++) {
                    const x = -19 + i * 12, end = 36 + 9 * Math.sin(i);
                    line([[x, 13], [x, 24], [x - 3, end]], '#07091b', 11);
                    line([[x, 14], [x, 23], [x - 3, end - 5]], color, 5);
                }
            };
            transformed(888 + scratch, 619, .56, 1, () => glove(a));
            transformed(1208, 713, 1.07 + bass * .22, 1, () => glove(b));
        },
        circuit() {
            const black = '#060e1b', steel = '#476880', white = '#e4fbff', rust = '#872d21';
            const beat = (at + .041) * 123.4 / 60, cycle = beat * Math.PI / 4;
            const clamp = Math.min(1, Math.max(0, .56 - .84 * Math.cos(cycle)));
            g.beginPath(); g.rect(0,0,1440,900); g.clip(); g.lineJoin = 'round';
            function alloy(x, y, w, h, colors) {
                const fill = g.createLinearGradient(x, y, x + w, y + h);
                colors.forEach((color,i) => fill.addColorStop(i / (colors.length - 1), color));
                return fill;
            }
            function cable(x, y, u, v, slack, color, w) {
                g.beginPath(); g.moveTo(x,y); g.bezierCurveTo(x,y+slack,u,v+slack,u,v);
                g.strokeStyle = color; g.lineWidth = w; g.stroke();
            }
            // The loading bay recedes to the left. The roof and both rails share a vanishing point.
            function hall() {
                gradient(0,0,1440,900,'#051326','#357a95');
                glow(693,442,451,b,.48);
                for (let j = 0; j < 13; j++) {
                    const z = 1.32 ** j, x = 131 + z * 52, y = 451 - z * 24;
                    gradient(x,y,14*z,27*z,'#26517b','#78d5e1');
                    for (let k = 0; k < 6; k++) {
                        rect(x+k*2.7*z,y,.3*z,27*z,'#162e46'); rect(x,y+k*4*z,14*z,.31*z,'#162e46');
                    }
                    rect(x,y,2*z,39*z,'#0b1b30'); rect(x+2*z,y,.25*z,39*z,b);
                    line([[x,y+9*z],[x+9*z,y-3*z]],'#0e2135',1.4*z);
                    for (let k = 0; k < 3; k++) {
                        const u = x+z*(3+3*k);
                        rect(u,y+19*z,1.9*z,21*z,'#10253a'); rect(u,y+19*z,.21*z,21*z,steel);
                    }
                }
                for (const y of [-326,-125,54,263,381,529,651]) {
                    line([[131,451],[1440,y]],'#071323',18); line([[131,454],[1440,y+8]],steel,3);
                }
                for (let i = 0; i < 11; i++) {
                    const x = 179 + i*127;
                    line([[x,0],[x+67,104],[x+130,0]],black,13); rect(x,100,132,18,black);
                    cable(x,0,x+247,0,115+noise(i)*123,black,5);
                }
                for (const x of [496,863,1327]) {
                    for (let i = 0; i < 9; i++) line([[x,i*84],[x+51,i*84+42],[x,(i+1)*84]],'#10233a',9);
                    for (const u of [x,x+50]) { rect(u,0,17,716,black); rect(u+15,0,2,726,'#427189'); }
                    rect(x-8,121,90,29,black); rect(x,144,73,6,white);
                    const beam = alloy(0,149,0,518,['#a8f4ff7d','#3da5d600']);
                    path([[x,150],[x+73,150],[x+27,670],[x-284,670]],beam);
                    glow(x+33,150,144,b,.48);
                }
                for (const y of [312,560]) {
                    rect(0,y,1440,13,black); rect(0,y-41,1440,4,black); rect(0,y-20,1440,2,black);
                    for (let i = 0; i < 35; i++) {
                        rect(i*43,y-43,4,43,black); rect(i*43,y,15,3,i%4 ? steel : a);
                    }
                }
                glow(718,521,407,'#3887a4',.75); glow(1173,448,386,b,.35);
                for (let i = 0; i < 97; i++) {
                    const x = noise(i)*1440, y = 494 + noise(i+15)*170;
                    glow(x,y,26+noise(i+32)*110,i%6 ? '#99d8dc' : '#ff8953',.16);
                }
                for (let j=0; j<5; j++) cable(1107+j*41,-35,1460,134,134+noise(j)*155,black,6+j);
                gradient(0,566,1440,334,'#10304a',black);
                glow(788,764,206,'#f94919',.44);
                for (let k=0; k<18; k++) {
                    const x = k*90;
                    path([[x,564],[x+34,564],[x+160,900],[x+94,900]],'#020918');
                    rect(x,566,5,334,steel);
                    for (let j=0; j<32; j++) rect(x+6,571+j*10,73,4,'#050917af');
                }
                for (let j=0; j<6; j++) {
                    cable(374+j*37,537,1020+j*61,750,168+noise(j)*230,black,17);
                    cable(374+j*37,533,1020+j*61,746,168+noise(j)*230,j%3 ? '#173047' : rust,3);
                }
                gradient(0,634,1440,266,'#030e1800','#020411c7');
            }
            const bay = layer('circuit-hall',1440,900,hall);
            if (bay) g.drawImage(bay,0,0); else hall();
            // A physical five-by-seven lamp matrix, including the unpowered diodes.
            const letters = {
                H:[17,17,17,31,17,17,17], A:[14,17,17,31,17,17,17], R:[30,17,17,30,20,18,17],
                D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], B:[30,17,17,30,17,17,30],
                T:[31,4,4,4,4,4,4], F:[31,16,16,30,16,16,16], S:[15,16,16,14,1,1,30],
                O:[14,17,17,17,17,17,14], N:[17,25,25,21,19,19,17], G:[14,17,16,23,17,17,14]
            };
            for (const x of [742,1179]) {
                rect(x,0,26,101,black); rect(x+5,0,4,101,steel);
                for (let i=0; i<5; i++) rect(x-3,i*21,32,7,'#152d44');
            }
            transformed(972,171,-.035,1,() => {
                rect(-300,-86,600,186,black); gradient(-300,-86,600,170,steel,'#122030');
                rect(-298,-86,596,4,'#97c4d3'); rect(-292,-76,584,152,black);
                for (const s of [-1,1]) for (const y of [-68,66]) ellipse(s*291,y,4,4,white,black,2);
                ['HARDER','BETTER','FASTER','STRONGER'].forEach((word,i) => {
                    const on = Math.floor(beat) % 4 === i, x = -282 + i%2*286, y = i<2 ? -67 : 4;
                    const panel = () => {
                        rect(0,0,278,63,on ? '#621e18' : '#091d2e');
                        const margin = 24 - word.length*3;
                        for (let row=0; row<7; row++) for (let col=0; col<47; col++) {
                            const u = col-margin, glyph = word[Math.floor(u/6)];
                            const lit = glyph && (letters[glyph][row] & (16 >> (u%6)));
                            rect(9+col*5.54,6+row*7.4,4.55,6,lit ? (on ? '#fff3aa' : '#4397b2') : '#31526948');
                        }
                    };
                    const leds = layer('circuit-'+word+on,278,63,panel);
                    if (leds) g.drawImage(leds,x,y); else transformed(x,y,0,1,panel);
                    if (on) {
                        g.save(); g.globalCompositeOperation='lighter'; rect(x,y,278,63,rgba(a,.24+bass*.58));
                        transformed(x+139,y+32,0,1,() => { g.scale(1,.48); glow(0,0,205,a,.21+.38*bass); }); g.restore();
                        rect(x,y+61,278,3,c);
                    }
                });
            });
            // Hydraulic ram, return hose and a bearing at each joint. Local +x follows the piston.
            function ram(x, y, u, v, r) {
                const len = Math.hypot(u-x,v-y);
                transformed(x,y,Math.atan2(v-y,u-x),1,() => {
                    cable(0,0,len,0,-2.3*r,black,r*.42); cable(0,0,len,0,-2.3*r,steel,r*.12);
                    rect(0,-r*.72,len,r*1.43,black);
                    rect(0,-r*.58,len,r*1.07,alloy(0,-r*.58,0,r,[steel,white,'#223552',black,steel]));
                    path([[0,-r],[.6*len,-r],[.7*len,-r*.5],[.7*len,r*.64],[.54*len,r],[0,r]],
                        alloy(0,-r,0,r*2,['#ffb466',a,'#c13829',rust,'#411722']),black,4);
                    line([[0,-r],[len*.59,-r],[len*.67,-r*.6]],c,2.5);
                    for (let i=0; i<4; i++) rect(.23*len+i*r*.42,-r*.36,r*.21,r*.72,black);
                    rect(len*.71,-r*.76,r*.32,r*1.52,black);
                });
            }
            function pivot(x,y,r) {
                ellipse(x,y,r,r,alloy(x-r,y-r,r*2,r*2,[white,steel,black,b]),black,5);
                ellipse(x,y,r*.74,r*.74,black,a,3); ellipse(x,y,r*.43,r*.43,steel);
                ellipse(x,y,r*.23,r*.23,black,b,2);
                for (let i=0; i<6; i++) ellipse(x+.58*r*Math.cos(i*TAU/6),y+.58*r*Math.sin(i*TAU/6),2,2,white);
            }
            for (let i=0; i<4; i++) transformed(245+i*i*38,527+i*i*7,0,.23+i*.092,() => {
                g.globalAlpha=.48+i*.1;
                const x = 15 + 81*Math.sin(t*1.63+i), y = -126+43*Math.cos(t*2.2+i);
                ram(0,0,-89,-251,36); ram(-89,-251,x,y,27); pivot(-89,-251,41); pivot(x,y,29);
                line([[x,y],[x+32,y+72]],black,18); glow(x+32,y+72,56,c,.45+.5*air);
            });
            // A slatted feeder belt. Equal distances along the line grow towards camera.
            const rail = x => 451+(x-131)*.273;
            const travel = beat*.26*.31;
            path([[131,451],[1440,706],[1440,888]],black);
            line([[131,451],[1440,706]],b,4);
            for (let i=0; i<34; i++) {
                const z = Math.exp(i*.109 + travel%.109)*.032, x = 131+z*1050;
                line([[x+94*z,rail(x)-z*64],[x,rail(x)]],steel,z*38);
                line([[x+94*z,rail(x)-z*64],[x,rail(x)]],'#112437',z*30);
            }
            path([[0,rail(0)],[1440,rail(1440)],[1440,959],[0,398]],'#172e42',black,6);
            line([[0,rail(0)],[1440,rail(1440)]],b,4);
            for (let i=0; i<39; i++) {
                const z = Math.exp(i*.09)*.042, x = 131+z*1050, y = rail(x)+53*z;
                ellipse(x,y,39*z,41*z,black,steel,3*z); ellipse(x,y,27*z,28*z,steel,black,6*z);
                transformed(x,y,beat*1.2,z,() => { rect(-23,-6,46,12,black); ellipse(0,0,9,9,a); });
                path([[x-24*z,y+47*z],[x+22*z,y+62*z],[x+4*z,y+77*z],[x-42*z,y+62*z]],i%2 ? '#ba7834' : black);
            }
            for (let i=0; i<12; i++) {
                const z = Math.exp(i*.31 + travel%.31)*.04, x = 131+1050*z;
                if (x>1660) continue;
                transformed(x,rail(x)-z*22,.21,z,() => {
                    ellipse(0,0,113,20,black);
                    for (let j=0; j<3; j++) {
                        const y = -22-j*27, r = 98-j*17;
                        rect(-r,y,r*2,22,alloy(-r,0,2*r,0,[black,steel,'#c4dbdd',steel,black]));
                        ellipse(0,y,r,13,'#30475e',black,3); rect(-r,y+11,r*2,4,j===1 ? a : black);
                    }
                    ellipse(0,-78,43,8,black,b,3);
                });
            }
            // Stationary jig over the feeder. A telescoping press seats the top casting.
            const cx = 1006, cy = 490, lift = (1-clamp)*45;
            ellipse(cx,cy+184,160,28,'#000610cc');
            transformed(cx,cy,0,1,() => {
                const chrome = alloy(-124,-80,232,183,[white,'#8dbbca','#436077','#192f45','#97d9e9']);
                const enamel = alloy(-18,-123,42,229,['#ecfeff','#a8cbd5','#587c95','#213653']);
                for (let i=0; i<6; i++) {
                    const r = i<4 ? 73 : 139, y = 89+18*i;
                    rect(-r,y,r*2,23,chrome); rect(-r,y+14,r*2,6,black); rect(-r+17,y+14,48,4,i%2 ? a : b);
                }
                for (let i=-2; i<=2; i++) {
                    rect(i*37-12,-153,24,68,chrome); rect(i*37-9,-152,18,49,black); rect(i*37-5,-146,9,40,a);
                }
                path([[-153,-87],[-93,-125],[99,-121],[162,-65],[155,46],[88,113],[-95,104],[-149,52]],chrome,black,8);
                path([[92,-106],[162,-66],[155,46],[88,113],[64,87]],'#172b43',black,5);
                for (let i=0; i<5; i++) line([[100,49+i*9],[133,26+i*9]],steel,4);
                path([[-153,-85],[85,-84],[101,-34],[84,82],[51,114],[-108,102],[-154,52]],enamel,black,6);
                path([[-139,-60],[58,-57],[80,-34],[66,42],[42,65],[-110,57],[-143,25]],black,b,4);
                path([[-134,-54],[53,-51],[-11,-17],[-134,0]],'#274c68');
                for (let j=0; j<7; j++) rect(-92+j*16,75,9,17,black);
                for (const s of [-1,1]) {
                    ellipse(s*147,-9,32,60,chrome,black,6); ellipse(s*150,-9,23,46,black,a,5);
                    ellipse(s*153,-9,12,31,steel); rect(s*153-3,-22,6,26,c);
                }
                // Offset survey lens and the rangefinder in a shared slab of blue glass.
                for (const [x,r] of [[-55,52],[29,21]]) {
                    ellipse(x,1,r,r,chrome,black,4); ellipse(x,1,r*.8,r*.8,black,b,3);
                    const u = x + r*.17*Math.sin(cycle*2), v = r*.16*Math.cos(cycle*2);
                    ellipse(u,v,r*.57,r*.57,alloy(u,v-r*.5,0,r,[b,'#125b92',black,b]),b,2);
                    ellipse(u,v,r*(.24+bass*.14),r*(.24+bass*.14),black);
                    ellipse(u-r*.2,v-r*.25,r*.13,r*.1,white); glow(u,v,r*1.71,b,.27+bass*.38);
                }
                g.save(); g.globalCompositeOperation = 'lighter';
                transformed(-55, -9, -.06, 1, () => { g.scale(1,.043); glow(0,0,145,b,.35+bass*.59); });
                for (let i=0; i<18; i++) transformed(-55,1,cycle+i*TAU/18,1,() => rect(35,-1,4,2,b));
                g.restore();
                line([[-129,25],[-110,54],[40,61]],'#b3ffff',2);
                for (const x of [-121,53]) ellipse(x,75,6,6,black,white,1);
                rect(-45,-238,90,112,alloy(-45,0,90,0,[black,white,steel,black,steel]));
                transformed(0,-lift,0,1,() => {
                    rect(-63,-177,126,39,black); rect(-59,-168,118,10,a);
                    path([[-158,-90],[-94,-141],[93,-141],[160,-79],[83,-67],[-132,-69]],enamel,black,6);
                    path([[-158,-90],[86,-90],[160,-79],[83,-67],[-132,-69]],steel,black,3);
                    line([[-149,-93],[84,-93],[153,-81]],white,4);
                    for (let i=0; i<6; i++) rect(-89+i*20,-126,11,20,black);
                    rect(45,-122,39,9,a); glow(62,-118,40,a,.7);
                });
            });
            for (const s of [-1,1]) {
                const angle = cycle*2+s, x = cx+s*(170+48*(1-clamp)), y = cy-18+Math.sin(angle)*44;
                const elbow = cx+s*(367+27*Math.cos(angle)), high = 325+39*Math.sin(cycle+s);
                const base = cx+s*421, floor = rail(base)-49;
                ram(base,floor,elbow,high,43); ram(elbow,high,x+s*56,y-62,30);
                pivot(base,floor,61); pivot(elbow,high,49);
                line([[x+s*56,y-62],[x+s*24,y-21]],black,28);
                line([[x+s*56,y-62],[x+s*24,y-21]],steel,15);
                line([[x+s*28,y-25],[x,y]],c,7); pivot(x+s*56,y-62,28);
                const power = (.18+.82*clamp)*(.56+bass*.44);
                g.save(); g.globalCompositeOperation='lighter';
                glow(x,y,133,a,power*.84); glow(x,y,44,b,power); star(x,y,10+26*power,white,angle,4);
                glow(x,rail(x),133,a,power*.42);
                for (let j=0; j<56; j++) {
                    const p = (noise(j)+t*(1.7+noise(j+4)*2))%1, d = (83+noise(j+15)*198)*power;
                    const vx = s*d*(.38+Math.sin(j*8.7)), vy = d*Math.cos(j*8.7)-50;
                    const u = x+vx*p, v = y+vy*p+p*p*216;
                    const spark = [[u,v],[u+vx*.116,v+(vy+432*p)*.116]];
                    line(spark,rgba(a,(1-p)*power*.87),5);
                    line(spark,rgba(j%4 ? c : a,(1-p*p)*(.62+air*.38)),1+noise(j)*2.8);
                }
                g.restore();
            }
        },
        comic() {
            const ink = '#191026', violet = '#493474', teal = '#078e91', mint = '#79f6d5', gold = '#f29224';
            const beat = (at - .06) * 167.95 / 60, run = Math.sin(beat*Math.PI), pop = Math.max(0,Math.cos(beat*TAU))**4;
            const punch = .65*bass + .35*pop;
            g.beginPath(); g.rect(0,0,1440,900); g.clip(); g.lineJoin = g.lineCap = 'round';
            function brush(color, width, start, ...strokes) {
                g.beginPath(); g.moveTo(...start);
                for (const p of strokes) {
                    if (p.length === 2) g.lineTo(...p);
                    else if (p.length === 4) g.quadraticCurveTo(...p);
                    else g.bezierCurveTo(...p);
                }
                if (color) { g.closePath(); g.fillStyle=color; g.fill(); }
                if (width) { g.lineWidth=width; g.strokeStyle=ink; g.stroke(); }
            }
            function hatch(x,y,angle,n,len) {
                transformed(x,y,angle,1,() => {
                    for (let i=0; i<n; i++) path([[i*6,0],[i*6+14,-len*(.44+.56*noise(i))],[i*6+3,0]],ink);
                });
            }
            function gutter(points) {
                path(points,null,ink,36); path(points,null,c,19);
            }
            // A second ink plate for the buildings nearest the reader. Water towers and fire escapes.
            function skyline(top, scale, color, seed) {
                for (let i=0; i<23/scale; i++) {
                    const x=i*74*scale, y=top-noise(i+seed)*193*scale;
                    transformed(x,y,0,scale,() => {
                        rect(0,0,76,334,color); rect(4,-11,55,11,color);
                        rect(12,-33,3,34,color); rect(54,0,3,307,ink);
                        if (i%3 === 1) {
                            line([[19,0],[25,-38],[45,-38],[51,0]],color,5);
                            path([[15,-25],[15,-61],[33,-71],[54,-61],[54,-25]],color);
                            rect(19,-55,4,24,'#ffa1546b'); rect(13,-34,44,3,ink);
                        }
                        for (let j=0; j<14; j++) {
                            for (let k=0; k<4; k++) if (noise(seed+13*i+j*7+k)>.47) rect(7+12*k,j*21+9,5,10,rgba(b,.73));
                            rect(56,j*21+9,24,3,ink); line([[58,j*21+10],[78,j*21+31]],ink,2);
                        }
                    });
                }
            }
            function page() {
                g.lineJoin='round';
                gradient(0,0,1440,900,'#a81651',a);
                glow(1010,505,627,b,.98);
                for (let i=0; i<56; i++) transformed(994,454,TAU*i/56,1,() => {
                    path([[87,0],[1120,-9],[1120,23+noise(i)*62]],i%4 ? '#83134348' : '#ffce5179');
                });
                for (let row=0; row<94; row++) for (let col=0; col<110; col++) {
                    const x=col*14+7*(row%2), y=row*8;
                    const r=Math.min(4.9,Math.hypot(x-1000,y-441)*.009);
                    ellipse(x,y,r,r,'#4c104459');
                }
                skyline(704,1.08,'#b12c49',14); skyline(861,1.59,'#502044',52);
                for (const s of [-1,1]) transformed(s<0 ? 587 : 1238,s<0 ? 732 : 772,s*.09,1,() => {
                    g.scale(s,1);
                    path([[0,0],[35,-38],[600,-38],[600,279],[0,279]],ink);
                    path([[0,0],[35,-38],[600,-38],[600,0]],'#95284e',ink,6);
                    rect(0,0,620,9,b); rect(0,19,620,5,'#9b3151');
                    for (let j=0; j<6; j++) { rect(j*92+17,53,71,122,violet); rect(j*92+47,46,11,135,ink); }
                });
                // Establishing panel: a different scale, palette and camera angle.
                const strip = [[-32,-34],[1471,-34],[1471,142],[-32,288]];
                g.save(); path(strip,'#522866'); g.clip();
                gradient(0,0,1440,254,'#251334','#dd4553');
                ellipse(1037,88,115,115,b,ink,5);
                for (let i=0; i<17; i++) rect(0,97+i*7,1440,1+i*.18,'#68194275');
                skyline(219,.52,'#5f1d49',63);
                path([[0,158],[938,142],[938,339],[0,334]],ink); path([[1154,129],[1440,89],[1440,281],[1154,343]],ink);
                line([[33,154],[937,140]],c,3); line([[1154,127],[1440,86]],b,3);
                g.restore(); gutter(strip);
                const panel = [[-24,305],[552,249],[411,955],[-24,955]];
                g.save(); path(panel,'#522467'); g.clip();
                for (let j=0; j<44; j++) path([[540,290+j*12],[0,544+j*21],[0,558+j*21]],'#281231');
                ellipse(244,518,193,169,ink,b,15); ellipse(289,505,116,129,a,ink,19);
                ellipse(320,493,69,95,ink); ellipse(347,445,27,23,c);
                for (let i=0; i<7; i++) path([[198+i*18,718],[264+i*18,699],[215+i*18,867]],ink);
                g.restore(); gutter(panel);
                transformed(608,116,-.08,1,() => {
                    rect(-87,-25,180,55,ink); rect(-90,-30,170,48,b);
                    text('ISSUE #004',-5,4,24,ink,'monospace','center');
                });
            }
            const plate = layer('comic-city',1440,900,page);
            if (plate) g.drawImage(plate,0,0); else page();
            function drone(x,y,k) {
                transformed(x,y,.11*run,k,() => {
                    for (let j=0; j<5; j++) path([[-39,-19+j*11],[-195-j*16,-4+j*13],[-31,-13+j*11]],j%2 ? ink : c);
                    for (const s of [-1,1]) {
                        line([[0,0],[s*56,-39]],ink,10);
                        ellipse(s*56,-43,14+Math.abs(Math.sin(t*27))*47,7,c,ink,5);
                    }
                    path([[-55,-7],[-30,-31],[31,-30],[57,-5],[26,32],[-34,24]],b,ink,8);
                    path([[-45,3],[51,-7],[24,28],[-29,22]],gold);
                    ellipse(16,0,27,25,ink); ellipse(20,-2,16,16,a); ellipse(26,-8,6,6,c);
                    hatch(-32,16,-.14,4,20);
                });
            }
            drone(469+run*34,179+Math.cos(t*4)*17,.64);
            drone(565+Math.sin(t*2)*38,497+Math.sin(t*3)*26,1.04);
            transformed(1035+34*Math.sin(t*1.9),91-16*pop,.12,.82,() => {
                ellipse(28,-36,15,17,ink);
                path([[-29,12],[-3,-36],[27,-29],[22,-5],[-11,21]],ink);
                line([[-14,12],[18,19+10*run],[3,61]],ink,16); line([[-15,10],[-52,36],[-103,28+22*run]],ink,14);
                line([[16,-19],[43,5],[76,-13]],ink,12); line([[65,2],[130,-84]],ink,6);
                brush(ink,0,[15,-25],[-41,-65,-66,-8,-144,-36],[-67,4,-20,-48,15,-13]);
            });
            // Slugs of ink travel past the runner; the printed city stays registered.
            for (let i=0; i<19; i++) {
                const x = 458+(noise(i)*1100+1100-t*(284+11*i)%1100)%1100;
                const y = 354+noise(i+43)*349-(x-735)*.15;
                const len = 37+noise(i+5)*124+punch*47;
                path([[x,y],[x-len,y+len*.15],[x-9,y+3+air*3]],i%3 ? '#201024ad' : c);
            }
            // The runner jumps out through the gutter. Independently hinged boots and blade.
            function boot() {
                brush(violet,9,[-33,-16],[33,-16],[29,56],[59,82],[73,94,64,102],[-35,102],[-40,86],[-27,41]);
                path([[-32,-5],[-6,36],[-14,72],[20,68],[64,94],[-33,97]],ink);
                line([[-34,101],[65,101]],b,8); line([[20,4],[15,54],[51,81]],mint,5);
                for (let i=0; i<3; i++) line([[-11,10+i*12],[17,4+i*12]],c,4);
            }
            function costume() {
                // Back arm, elbow guard and foreshortened fist.
                brush(teal,9,[-55,-80],[-132,-101,-190,-61],[-228,31],[-177,56],[-134,-12],[-61,-19]);
                brush(ink,0,[-161,-47],[-139,-15],[-65,-15],[-53,-67],[-113,-36]);
                line([[-199,-38],[-170,-62],[-95,-79]],mint,7);
                path([[-213,-19],[-153,10],[-185,72],[-236,41]],violet,ink,8);
                path([[-232,30],[-186,52],[-196,84],[-237,86],[-254,64]],ink);
                for (let j=0; j<3; j++) line([[-243+j*12,54+j*4],[-248+j*12,68+j*4]],violet,6);
                line([[-228,15],[-172,41]],b,8);
                // Pleated racing coat, dark underarm and a band of reflected sky on the shoulder.
                brush(teal,10,[-124,84],[-103,31,-122,-49],[-99,-109,-29,-96],[54,-94],[130,-38,16,62],[-29,125]);
                brush(ink,0,[-120,84],[-100,6,-115,-40],[-82,15,-64,-36],[-70,5,-90,13],[-35,-4],[-90,48],[-56,94]);
                brush('#105168',0,[-33,91],[54,-4],[75,-46],[83,1,18,56],[0,90]);
                brush(mint,0,[-114,-45],[-107,-98,-45,-88],[-85,-72],[-59,-71],[-90,-28],[-85,-60]);
                path([[-21,-67],[19,-54],[3,-4],[-48,42],[-17,-16]],ink);
                path([[-16,-55],[5,-49],[-5,-13],[-37,19],[-14,-24]],b);
                line([[-87,50],[-43,32],[-15,11]],ink,6); hatch(-74,59,.36,7,36);
                brush(gold,8,[-121,49],[-83,69,-29,70],[-10,100],[-54,118,-132,89]);
                line([[-122,65],[-67,85],[-19,84]],b,9);
                path([[-75,62],[-39,71],[-47,105],[-87,92]],ink); line([[-64,75],[-69,91]],mint,7);
                // Wind-swept tuft, scalloped brass gorget, slotted porcelain face.
                brush(ink,7,[16,-75],[-51,-119,-16,-159,-99,-185],[-55,-192,-31,-181],[-61,-211],
                    [8,-211,30,-178],[-1,-216],[57,-207,73,-170],[38,-119]);
                brush(violet,0,[-60,-182],[-16,-184,9,-139],[-5,-184,-29,-193],[6,-187,31,-142],[13,-132]);
                brush(b,9,[-46,-93],[13,-105,59,-86],[61,-55],[10,-37],[-30,-54]);
                path([[-32,-81],[12,-62],[58,-73],[9,-47]],gold);
                brush(c,10,[0,-134],[12,-188,73,-188],[118,-178,122,-128],[114,-85],[83,-48],[39,-61],[2,-96]);
                path([[10,-145],[66,-176],[48,-141],[52,-96],[86,-55],[43,-67],[7,-103]],'#9893ba');
                path([[2,-141],[16,-166],[56,-187],[96,-178],[63,-152],[40,-93],[19,-100]],ink);
                path([[65,-151],[96,-177],[113,-156],[96,-164],[71,-129]],b);
                ellipse(21,-120,24,26,gold,ink,6); ellipse(21,-120,13,15,ink); ellipse(21,-120,6,8,mint);
                for (let j=0; j<4; j++) {
                    const x=54+j*16, y=-132-j*4;
                    path([[x,y],[x+12,y-4],[x+7,y+36+j*4],[x-1,y+28]],ink);
                    line([[x+5,y+4],[x+4,y+18]],mint,3);
                }
                path([[73,-83],[100,-94],[87,-66]],ink); hatch(45,-77,.52,4,19);
                line([[18,-167],[48,-184],[76,-184]],c,4);
            }
            function sword() {
                // A flared sabre with a split beak and a stone set into the swept guard.
                brush(c,8,[-13,0],[-24,-188,5,-285,48,-375],[50,-307],[70,-337],[29,-213,17,-15]);
                brush('#8fc7d4',0,[-7,-17],[-21,-213,38,-336],[4,-198,2,-16]);
                brush(ink,0,[-2,-17],[4,-174,40,-267],[14,-172,8,-13]);
                line([[1,-2],[1,117]],ink,25); line([[1,-2],[1,117]],gold,12);
                path([[-65,-25],[-13,-9],[66,-31],[35,3],[-3,16],[-44,7]],b,ink,8);
                ellipse(0,-6,14,14,teal,ink,5);
                star(30,-272,15+air*29,c,.18,4);
            }
            transformed(961+run*17,482+18*run-punch*30,-.035*run,1,() => {
                const wind = Math.sin(t*4)*35-32*air;
                brush(gold,7,[22,-74],[-146,-201,-222,-26,-425,-88+wind],[-331,-15+wind,-215,-44],[-283,6+wind],[-126,-26,-80,-119,22,-53]);
                brush(b,0,[12,-77],[-165,-177,-225,-24,-395,-77+wind],[-213,-3,-161,-144,12,-77]);
                brush(violet,10,[-90,75],[-156,60,-226,95],[-333,86+run*26],[-341,157+run*26],[-211,181],[-64,153]);
                path([[-85,93],[-170,132],[-239,120],[-204,145],[-314,130+run*26],[-325,157+run*26],[-209,177],[-53,149]],ink);
                line([[-313,90+run*26],[-233,101],[-157,78]],'#dd99db',6);
                hatch(-267,131,-.12,7,23); line([[-288,160+run*26],[-212,177],[-132,164]],gold,4);
                transformed(-317,125+run*26,1.49+.42*run,.89,boot);
                brush(violet,10,[-113,124],[-72,76,113,40],[170,40,169,103],[104,215],[32,180],[67,126],[-35,177],[-99,172]);
                path([[-111,127],[-45,124],[45,85],[12,117],[101,93],[73,181],[36,177],[65,130],[-35,180],[-94,166]],ink);
                line([[-13,82],[89,51],[111,51]],'#ad86d9',7); hatch(6,125,-.44,7,30);
                transformed(78,184,.4-.32*run,1.05,boot);
                path([[114,53],[149,45],[172,70],[153,117],[112,126],[97,89]],teal,ink,8);
                path([[124,61],[151,58],[121,73],[109,97]],mint);
                const cel = layer('comic-coat',410,370,() => {
                    g.lineJoin=g.lineCap='round'; transformed(265,232,0,1,costume);
                });
                if (cel) g.drawImage(cel,-265,-232); else costume();
                transformed(186,-3,.25+.17*run+.16*punch,1,() => {
                    g.translate(0,-52);
                    brush('#fff2dc91',0,[39,-298],[-64,-269,-150,-216],[-56,-254,45,-265]);
                    sword();
                    g.globalCompositeOperation='lighter';
                    glow(30,-272,69,c,.12+.55*air);
                });
                brush(teal,9,[41,-23],[105,24,155,-19],[201,-25],[213,31],[124,96,43,58],[10,37]);
                brush(mint,0,[40,-18],[99,15,152,-12],[110,15,65,11],[76,22]);
                brush(ink,0,[29,7],[70,68,148,11],[170,49],[86,104,25,41]);
                path([[103,0],[146,-17],[175,44],[130,70]],violet,ink,7);
                line([[123,-2],[145,50]],b,10);
                transformed(186,-3,.28,1,() => {
                    path([[-41,-21],[-12,-34],[36,-20],[39,23],[20,37],[-28,30]],ink,ink,6);
                    for (let j=0; j<4; j++) {
                        const x = -27+j*17;
                        path([[x,-19],[x+11,-23],[x+14,10],[x+4,16],[x,11]],violet,ink,2);
                        rect(x+2,-16,8,5,mint);
                    }
                    path([[-39,-20],[-16,-34],[9,-23],[2,-9],[-31,-1]],teal,ink,5);
                });
            });
            // Hand-inked effects breach the keyline. The speech balloons argue across panels.
            function burst(x,y,angle,word,hit) {
                transformed(x,y,angle,.81+.17*hit+.14*bass,() => {
                    const rays = Array.from({length:26},(_,j) => {
                        const p = j*TAU/26, r = j%2 ? .69 : .94+noise(j)*.35;
                        return [r*165*Math.cos(p),r*114*Math.sin(p)];
                    });
                    transformed(5,13,0,1,()=>path(rays,a,ink,10)); path(rays,b,ink,7);
                    g.transform(1,0,-.16,1,0,0); g.textAlign='center'; g.font='700 88px Impact, Arial';
                    g.fillStyle=ink; g.fillText(word,4,43,226); g.lineWidth=10; g.strokeStyle=ink;
                    g.strokeText(word,0,33,226); g.fillStyle=c; g.fillText(word,0,33,226);
                });
            }
            burst(722,311,-.21,'POW!',pop);
            transformed(1170,742,0,1,() => { g.scale(.79,1); burst(0,0,.12,'BLAM!',1-pop); });
            const jokes = [['PLAN B?','STILL LOADING.'],['SHORTCUT?','THIRD ROOF TODAY.'],['WHO DREW THIS?','NOT MY PANEL.']];
            const joke = jokes[Math.floor(at/5)%jokes.length];
            for (const j of [0,1]) transformed(j?777:815,j?770:103,-.075,1+.04*punch,() => {
                const w=j?159:117;
                const balloon = () => {
                    brush(c,7,[-w,0],[-w,-67,w*.32,-70,w-39,-44],
                        [w-8,-38,w+51,j?-105:-24],[w+17,-6,w-2,6],[w-15,77,-w,78,-w,0]);
                };
                transformed(4,7,0,1,balloon); balloon();
                g.transform(1,0,-.12,1,0,0); g.font='700 34px Impact, Arial'; g.textAlign='center'; g.fillStyle=ink;
                g.fillText(joke[j],-5,13,2*w-37);
            });
            const paper = layer('comic-print',180,180,() => {
                for (let i=0; i<2900; i++) rect(noise(i)*180,noise(i+6)*180,1+noise(i+8)*2,1,i%2 ? ink : c);
                for (let j=0; j<36; j++) for (let i=0; i<18; i++) ellipse(i*10+2+j%2*5,j*5+2,1.6,1.6,ink);
            });
            if (paper) { g.globalAlpha=.19; rect(0,0,1440,900,g.createPattern(paper,'repeat')); }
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
            const ink = '#051316', shore = 745, walk = 664;
            // One long dusk across four eras: open water, jungle, savanna, city.
            function land() {
                const sky = g.createLinearGradient(0, 0, 0, 640);
                sky.addColorStop(0, '#03111a'); sky.addColorStop(.45, '#0c3439');
                sky.addColorStop(.8, '#6f7d52'); sky.addColorStop(1, '#ffc576');
                rect(0, 0, 1440, 640, sky);
                const era = g.createLinearGradient(560, 0, 1440, 0);
                era.addColorStop(0, '#0a5e7d66'); era.addColorStop(.3, '#1c6b3c55');
                era.addColorStop(.62, '#c8873033'); era.addColorStop(1, '#3a2457aa');
                rect(0, 0, 1440, 640, era);
                for (let i = 0; i < 170; i++) {
                    const y = noise(i + 4) ** 1.6 * 420;
                    rect(noise(i) * 1440, y, 2, 2, rgba('#e9fff4', .7 * (1 - y / 420) * noise(i + 9)));
                }
                glow(1010, 590, 520, c, .5); glow(1010, 590, 190, '#fff0c4', .85);
                ellipse(1010, 590, 62, 62, '#fff3cf');
                for (let i = 0; i < 14; i++) {
                    const u = -1.15 + i * .17, w = .028;
                    const ray = g.createRadialGradient(1010, 590, 60, 1010, 590, 640);
                    ray.addColorStop(0, rgba(c, .2)); ray.addColorStop(1, rgba(c, 0));
                    path([[1010, 590], [1010 + Math.sin(u - w) * 700, 590 - Math.cos(u - w) * 700], [1010 + Math.sin(u + w) * 700, 590 - Math.cos(u + w) * 700]], ray);
                }
                // Far ranges fade into the light; each era stands on its own horizon.
                const ridge = (base, amp, seed, color) => {
                    const pts = [[-20, 660]];
                    for (let x = -20; x <= 1460; x += 24) pts.push([x, base - amp * (.35 * noise(x * .3 + seed) + .65 * Math.abs(Math.sin(x * .0052 + seed)))]);
                    pts.push([1460, 660]); path(pts, color);
                };
                ridge(608, 150, 3, '#7f9a7a70'); ridge(612, 90, 11, '#466f6290');
                // Water era: a smoking cone island on an open sea.
                const sea = g.createLinearGradient(0, 600, 0, 900);
                sea.addColorStop(0, '#5e9a95'); sea.addColorStop(.3, '#174a5a'); sea.addColorStop(1, '#041722');
                path([[0, 604], [shore + 60, 604], [shore + 10, 900], [0, 900]], sea);
                path([[548, 606], [604, 534], [626, 528], [690, 606]], '#1c3a3e');
                path([[604, 534], [626, 528], [640, 560], [612, 552]], '#ff8a3a');
                glow(616, 530, 60, '#ff6a2a', .6);
                for (let i = 0; i < 130; i++) {
                    const y = 606 + noise(i) ** 2 * 290;
                    rect(noise(i + 3) * (shore - (y - 606) * .15), y, 6 + noise(i + 5) * 40, 1.5, rgba(i % 3 ? '#bfeee0' : c, .1 + .3 * noise(i + 8)));
                }
                // Jungle era: canopy domes and leaning palms.
                for (let i = 0; i < 60; i++) {
                    const x = 740 + noise(i + 20) * 190, r = 14 + noise(i + 21) * 30;
                    ellipse(x, 606 - noise(i + 22) * 34, r, r * .8, i % 4 ? '#163f33' : '#235344');
                }
                for (let i = 0; i < 4; i++) {
                    const x = 760 + i * 46, h = 120 + noise(i + 40) * 70, lean = 18 + noise(i) * 20;
                    g.beginPath(); g.moveTo(x, 610); g.quadraticCurveTo(x + lean * .2, 610 - h * .6, x + lean, 610 - h);
                    g.strokeStyle = '#0d2a26'; g.lineWidth = 6; g.stroke();
                    for (let j = 0; j < 7; j++) {
                        const ang = -2.6 + j * .62, len = 42 + noise(i * 7 + j) * 20;
                        const tx = x + lean + Math.cos(ang) * len, ty = 610 - h + Math.sin(ang) * len * .55 + 16;
                        path([[x + lean, 610 - h], [(x + lean + tx) / 2, (610 - h + ty) / 2 - 12], [tx, ty], [(x + lean + tx) / 2, (610 - h + ty) / 2 - 2]], '#0f3029');
                    }
                }
                // Savanna era: a mesa and flat-topped thorn trees.
                path([[880, 606], [905, 560], [990, 552], [1012, 606]], '#5c6a4a88');
                for (const [x, s] of [[900, 1], [1010, .7], [1062, .5]]) transformed(x, 608, 0, s, () => {
                    line([[0, 0], [-4, -40], [-18, -62]], '#1d2a22', 5); line([[-4, -40], [14, -66]], '#1d2a22', 4);
                    ellipse(-2, -68, 52, 10, '#1d2a22'); ellipse(-14, -75, 30, 7, '#1d2a22'); ellipse(10, -73, 28, 6, '#2b3a2c');
                });
                // City era: towers, a crane and a radio mast, lit from inside.
                for (let i = 0; i < 18; i++) {
                    const x = 1095 + i * 20 + noise(i) * 8, w = 18 + noise(i + 1) * 22, h = 70 + noise(i + 2) * 230 * Math.min(1, (x - 1085) / 130);
                    rect(x, 608 - h, w, h, i % 2 ? '#17132b' : '#1f1a36');
                    rect(x, 608 - h, 2, h, rgba(c, .35));
                    for (let v = 608 - h + 8; v < 600; v += 11) for (let u = x + 4; u < x + w - 4; u += 7) {
                        const s = noise(u * 3 + v);
                        if (s < .35) rect(u, v, 3, 5, rgba(s < .1 ? a : c, .35 + s));
                    }
                }
                line([[1300, 608], [1300, 330]], '#17132b', 4); line([[1270, 338], [1390, 338]], '#17132b', 4);
                line([[1300, 338], [1380, 400]], '#17132b', 1.5); line([[1258, 338], [1258, 380]], '#17132b', 1.5);
                rect(1405, 260, 4, 350, '#17132b');
                // Ground band: wet sand, moss, dry grass, asphalt, then the walkway.
                const soil = g.createLinearGradient(shore, 0, 1440, 0);
                soil.addColorStop(0, '#c7b07a'); soil.addColorStop(.12, '#2b5d3e'); soil.addColorStop(.35, '#3f6a3c');
                soil.addColorStop(.5, '#b5913f'); soil.addColorStop(.66, '#9a7c3e'); soil.addColorStop(.76, '#4a4660'); soil.addColorStop(1, '#2d2a42');
                path([[shore + 60, 604], [1440, 604], [1440, walk], [shore - 8, walk + 6]], soil);
                gradient(shore, 604, 700, 60, '#00000000', '#0000004d');
                const front = g.createLinearGradient(0, walk, 0, 900);
                front.addColorStop(0, '#16302c'); front.addColorStop(.25, '#0b1c1d'); front.addColorStop(1, ink);
                const beach = (dx, k) => { g.moveTo(shore - 8 + dx * .1, walk + 6); g.quadraticCurveTo(shore - 150 + dx * .6, 705, shore - 280 + dx, 900); };
                g.beginPath(); beach(-30); g.lineTo(shore - 280 + 70, 900); g.quadraticCurveTo(shore - 150 + 40, 705, shore - 8, walk + 6);
                const sand = g.createLinearGradient(0, walk, 0, 900); sand.addColorStop(0, '#d2b77c'); sand.addColorStop(1, '#4a4a3a');
                g.fillStyle = sand; g.fill();
                g.beginPath(); beach(70); g.lineTo(1440, 900); g.lineTo(1440, walk); g.closePath(); g.fillStyle = front; g.fill();
                for (const [dx, w, col] of [[-30, 3, '#e8fff4aa'], [-48, 2, '#d7f2e455'], [62, 3, rgba(c, .55)]]) {
                    g.beginPath(); beach(dx); g.strokeStyle = col; g.lineWidth = w; g.stroke();
                }
                for (let i = 0; i < 16; i++) {
                    const u = noise(i + 60), x = shore + 20 + u * 650, y = walk + 30 + noise(i + 61) * 150;
                    ellipse(x, y, 4 + noise(i + 62) * 9, 2 + noise(i + 63) * 3, '#071513');
                    ellipse(x + 1, y - 2, 2 + noise(i + 62) * 5, 1, rgba(c, .3));
                }
                line([[shore - 8, walk + 6], [1440, walk]], rgba(c, .7), 2.5);
                line([[640, 700], [1420, 700]], rgba(b, .25), 1);
            }
            const plate = layer('evolution', 1440, 900, land);
            if (plate) g.drawImage(plate, 0, 0); else land();
            const beat = at * 2.2;
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(1010, 590, 260 + bass * 120, c, .12 + bass * .3);
            // Smoke from the island, and city windows that answer the kick.
            for (let i = 0; i < 6; i++) {
                const p = (t * .08 + i / 6) % 1;
                glow(616 + p * 60 + Math.sin(p * 5 + i) * 10, 520 - p * 180, 22 + p * 50, '#9ab3ad', .18 * (1 - p));
            }
            for (let i = 0; i < 18; i++) {
                const x = 1110 + noise(i + 70) * 320, y = 330 + noise(i + 71) * 260;
                if (noise(i + Math.floor(beat)) < .4 + bass * .5) rect(x, y, 3, 5, rgba(i % 3 ? c : a, .5 + bass * .5));
            }
            // The helix spans the whole walk; a bright packet runs along it with the song.
            const run = 600 + (at * .11 % 1) * 840, A = 44 + bass * 14;
            for (const sgn of [1, -1]) {
                const pts = [];
                for (let x = 590; x <= 1430; x += 10) pts.push([x, 240 + sgn * Math.sin((x - 600) / 19 * .42 + t * 1.1) * A]);
                line(pts, rgba(sgn > 0 ? b : c, .35 + bass * .2), 2);
            }
            for (let i = 0; i < 44; i++) {
                const x = 600 + i * 19, th = i * .42 + t * 1.1, s = Math.sin(th), z = Math.cos(th);
                const hot = Math.exp(-(((x - run) / 70) ** 2)), y1 = 240 + s * A, y2 = 240 - s * A;
                line([[x, y1], [x, y2]], rgba(i % 2 ? a : c, .14 + .2 * hot + .2 * bass), 2.5);
                ellipse(x, y1, 3.5 + 1.8 * z + hot * 3, 3.5 + 1.8 * z + hot * 3, rgba(b, .45 + .3 * z + hot * .3));
                ellipse(x, y2, 3.5 - 1.8 * z + hot * 3, 3.5 - 1.8 * z + hot * 3, rgba(c, .45 - .3 * z + hot * .3));
                if (hot > .2) glow(x, 240, 50, i % 2 ? a : c, hot * (.25 + bass * .35));
                if (noise(i + Math.floor(t * 3)) < air * .25) glow(x, y1, 16, b, .7);
            }
            g.restore();
            const here = Math.floor(at / 2.6) % 2 === 0;
            for (const [word, y, size, lit] of [['RIGHT HERE', 140, 92, here], ['RIGHT NOW', 852, 76, !here]]) {
                text(word, 1010, y, size, rgba(lit ? c : b, lit ? .38 + bass * .5 : .16), 'Impact', 'center');
                g.strokeStyle = rgba(b, lit ? .5 : .18); g.lineWidth = 1.5; g.strokeText(word, 1010, y);
            }
            // Scrolling ground: tufts, pebbles and footprints slide back under the walkers.
            for (let i = 0; i < 46; i++) {
                const x = shore - 20 + ((noise(i) * 720 - t * 52) % 720 + 720) % 720, y = walk + 4 + noise(i + 5) * 26;
                const h = 6 + noise(i + 2) * 16 * (1 + (y - walk) / 20);
                path([[x - 4, y], [x - 1, y - h], [x + 2, y - h * .4], [x + 5, y - h * .9], [x + 7, y]], i % 3 ? '#0f2422' : '#1e3a30');
            }
            const fig = (x, s, phase, draw) => {
                g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
                transformed(x, walk, 0, s, () => {
                    ellipse(4, 2, 46, 6, '#00000066');
                    g.save(); g.translate(2.4, -2.2); draw(rgba(c, .95), phase); g.restore();
                    draw(ink, phase);
                });
                g.restore();
                const hit = Math.abs(Math.cos(phase));
                if (hit > .9) glow(x - 10, walk + 2, 18 + bass * 26, c, (hit - .9) * 4 * (.2 + bass * .6));
            };
            const limb = (x, y, ang, l1, bend, l2, w, col) => {
                const kx = x + Math.sin(ang) * l1, ky = y + Math.cos(ang) * l1;
                line([[x, y], [kx, ky], [kx + Math.sin(ang - bend) * l2, ky + Math.cos(ang - bend) * l2]], col, w);
            };
            const step = t * 4.2;
            // 01: a lobe-finned fish leaps out of the shallows and back in.
            const jump = (t * .45) % 1;
            if (jump < .62) {
                const q = jump / .62, x = 655 + q * 70, y = walk + 22 - Math.sin(q * Math.PI) * 120;
                const ang = Math.atan2(-Math.cos(q * Math.PI) * 120 * Math.PI, 90);
                g.save(); g.lineJoin = 'round';
                transformed(x, y, ang, 1, () => {
                    for (const [col, dx, dy] of [[rgba(c, .9), 2, -2], [ink, 0, 0]]) {
                        g.save(); g.translate(dx, dy);
                        path([[34, 0], [22, -10], [2, -13], [-18, -9], [-30, -2], [-46, -14], [-41, 0], [-46, 14], [-30, 2], [-18, 9], [2, 13], [22, 10]], col);
                        for (const sd of [-1, 1]) path([[8, sd * 10], [0, sd * 24 + Math.sin(t * 9) * 4], [-6, sd * 10]], col);
                        g.restore();
                    }
                    ellipse(24, -3, 2.5, 2.5, b);
                });
                g.restore();
            }
            for (const [x0, p0] of [[655, 0], [725, .62]]) {
                const age = ((jump - p0) % 1 + 1) % 1;
                if (age < .35) for (let r = 0; r < 2; r++) ellipse(x0, walk + 24, 10 + age * 140 + r * 14, 3 + age * 20, null, rgba(b, (1 - age / .35) * (.5 + air * .5)), 2);
            }
            // 02: a small furry early mammal on four quick legs.
            fig(795, .95, step * 1.6, (col, p) => {
                const bob = -Math.abs(Math.sin(p)) * 3;
                for (const [hx, ph] of [[-20, p + Math.PI], [24, p]]) limb(hx, -28 + bob, .5 * Math.sin(ph), 14, .5 * Math.max(0, Math.sin(ph + 1.3)), 14, 6, col);
                g.beginPath(); g.moveTo(-32, -34 + bob); g.bezierCurveTo(-60, -40, -72, -60 + 6 * Math.sin(p), -88, -52 + 6 * Math.sin(p));
                g.strokeStyle = col; g.lineWidth = 4; g.stroke();
                ellipse(0, -34 + bob, 36, 15, col);
                ellipse(40, -42 + bob, 15, 12, col);
                path([[48, -48 + bob], [70, -38 + bob], [50, -34 + bob]], col);
                path([[33, -50 + bob], [36, -64 + bob], [44, -52 + bob]], col);
                if (col === ink) ellipse(48, -45 + bob, 2, 2, c);
            });
            // 03: a heavy, hunched ape on its knuckles.
            fig(910, 1, step, (col, p) => {
                const bob = -Math.abs(Math.sin(p)) * 4;
                limb(-14, -66 + bob, .4 * Math.sin(p + Math.PI), 30, .6 * Math.max(0, Math.sin(p + 4.4)), 34, 13, col);
                limb(24, -108 + bob, .25 + .35 * Math.sin(p), 52, -.25, 52, 12, col);
                path([[-30, -70 + bob], [-24, -100 + bob], [4, -126 + bob], [40, -122 + bob], [48, -100 + bob], [20, -70 + bob], [-6, -56 + bob]], col);
                ellipse(48, -122 + bob, 17, 15, col);
                path([[38, -134 + bob], [66, -128 + bob], [64, -118 + bob]], col);
                path([[52, -118 + bob], [68, -112 + bob], [58, -104 + bob]], col);
                limb(-14, -66 + bob, .4 * Math.sin(p), 30, .6 * Math.max(0, Math.sin(p + 1.3)), 34, 13, col);
                limb(20, -110 + bob, .25 + .35 * Math.sin(p + Math.PI), 52, -.25, 52, 12, col);
                if (col === ink) ellipse(56, -124 + bob, 2, 2, c);
            });
            // 04: upright, carrying fire.
            fig(1025, 1, step, (col, p) => {
                const bob = -Math.abs(Math.cos(p)) * 4;
                limb(0, -92 + bob, .42 * Math.sin(p + Math.PI), 46, .8 * Math.max(0, Math.sin(p + 4.4)), 46, 12, col);
                limb(4, -150 + bob, .35 * Math.sin(p), 30, -.5, 30, 9, col);
                path([[-10, -94 + bob], [-8, -152 + bob], [18, -154 + bob], [14, -94 + bob]], col);
                ellipse(10, -170 + bob, 13, 15, col);
                path([[-2, -180 + bob], [20, -186 + bob], [16, -168 + bob], [-4, -168 + bob]], col);
                limb(0, -92 + bob, .42 * Math.sin(p), 46, .8 * Math.max(0, Math.sin(p + 1.3)), 46, 12, col);
                limb(6, -150 + bob, .45, 28, -1.5, 26, 9, col);
                line([[30, -138 + bob], [40, -190 + bob]], col, 5);
            });
            const flick = .8 + .2 * Math.sin(t * 19) + bass * .5;
            g.save(); g.globalCompositeOperation = 'lighter';
            const tx = 1025 + 40, ty = walk - 194 - Math.abs(Math.cos(step)) * 4;
            glow(tx, ty, 90 * flick, '#ff9a3c', .45);
            path([[tx - 7, ty + 6], [tx - 4, ty - 14 * flick], [tx, ty - 26 * flick + Math.sin(t * 13) * 4], [tx + 5, ty - 12 * flick], [tx + 8, ty + 6]], '#ffcf6a');
            ellipse(tx, ty + 1, 4, 6, '#fff4cf');
            g.restore();
            // 05: online. Hunched again, lit by a laptop he will not put down.
            fig(1140, 1, step * .8, (col, p) => {
                const bob = -Math.abs(Math.cos(p)) * 3;
                limb(0, -92 + bob, .32 * Math.sin(p + Math.PI), 46, .6 * Math.max(0, Math.sin(p + 4.4)), 46, 13, col);
                path([[-14, -96 + bob], [-6, -140 + bob], [22, -156 + bob], [36, -140 + bob], [16, -96 + bob]], col);
                ellipse(36, -158 + bob, 14, 15, col);
                path([[22, -170 + bob], [44, -174 + bob], [50, -150 + bob], [26, -146 + bob]], col);
                limb(0, -92 + bob, .32 * Math.sin(p), 46, .6 * Math.max(0, Math.sin(p + 1.3)), 46, 13, col);
                limb(24, -144 + bob, .9, 26, -1.3, 24, 9, col);
                path([[44, -121 + bob], [86, -121 + bob], [84, -115 + bob], [46, -115 + bob]], col);
                path([[46, -121 + bob], [72, -156 + bob], [77, -154 + bob], [52, -119 + bob]], col);
            });
            const sx = 1140 + 59, sy = walk - 135 - Math.abs(Math.cos(step * .8)) * 3;
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(sx - 18, sy - 22, 34 + bass * 22, a, .28 + bass * .3);
            path([[1140 + 47, sy + 12], [1140 + 51, sy + 12], [1140 + 73, sy - 19], [1140 + 70, sy - 20]], rgba(b, .95));
            glow(sx + 2, sy - 2, 22, b, .5);
            g.restore();
            const names = ['WET', 'FURRY', 'HAIRY', 'UPRIGHT', 'ONLINE'];
            [680, 795, 910, 1025, 1140].forEach((x, i) => {
                rect(x - 1, 694, 2, 12, rgba(b, .45));
                text(`0${i + 1} ${names[i]}`, x, 724, 14, rgba(i === 4 ? c : b, .62), 'monospace', 'center');
            });
        },
        line() {
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            const beat = (at + .32) * 132.91 / 60, step = Math.floor(beat), u = beat - step;
            const swing = Math.cos(beat * Math.PI), lift = Math.sin(u * Math.PI);
            const blue = '#45f2ff', pink = '#ff46bd';
            const night = () => {
                gradient(0, 0, 1440, 900, '#19077a', '#056bff');
                glow(935, 486, 640, '#009fff', .92); glow(1326, 556, 455, '#b325ff', .89);
                for (let i = 0; i < 900; i++) {
                    const r = noise(i + 1) ** 4 * 3 + .6;
                    ellipse(noise(i) * 1440, noise(i + 14) * 620, r, r, rgba(a, .23 + noise(i + 76) * .5));
                }
                for (let i = 0; i < 64; i++) {
                    const angle = TAU * i / 64;
                    transformed(964, 439, angle, 1, () => path([[218 + noise(i) * 211, 0], [1200, -38], [1200, 23]], '#badaff0d'));
                }
            };
            const sky = layer('line-sky', 1440, 900, night);
            if (sky) g.drawImage(sky, 0, 0); else night();
            const color = Math.sin(beat * Math.PI / 4) * .5 + .5;
            rect(0, 0, 1440, 900, rgba('#b200bd', color * (.36 + bass * .38)));
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(954, 438, 416 + 138 * bass, color < .5 ? blue : pink, .13 + bass * .21);
            for (let i = 0; i < 4; i++) {
                const p = (t * .25 + i / 4) % 1, r = 148 + p * 465;
                ellipse(954, 438, r, r, null, rgba(a, .32 * (1 - p)), 2 + 6 * bass);
            }
            for (let i = 0; i < 31; i++) {
                const x = 1490 - (noise(i) * 1330 + t * 41) % 1330, y = noise(i + 71) * 500 + 65;
                if (Math.abs(x - 977) < 225 && y > 98) continue;
                const r = 4 + Math.max(0, Math.sin(t * 3 + i)) ** 3 * (13 + 12 * air);
                star(x, y, r, i % 2 ? c : a, .2 * Math.sin(t + i), 4);
                glow(x, y, r * 2, i % 2 ? pink : a, .46);
            }
            g.restore();
            // Echoes of the line recede into mist at different speeds.
            for (let j = 0; j < 3; j++) {
                const ridge = Array.from({ length: 81 }, (_, i) => {
                    const x = i * 18, phase = x * .009 + t * (.25 + j * .32) + 5 * j;
                    return [x, 452 + j * 54 + 53 * Math.sin(phase) + 25 * Math.cos(phase * 1.83)];
                });
                path([...ridge, [1440, 900], [0, 900]], ['#5935c945', '#1124bf65', '#13107984'][j]);
                line(ridge, rgba(a, .51 - j * .1), 3);
            }
            // One tread per kick. Only the planted shoe joins the ground; the
            // free foot loops out and back, so the pen never has to lift.
            const center = 943, width = 92, shift = (.5 - u) * width;
            const point = i => {
                const k = (step + i + 12) % 12;
                return [center + shift + width * i, k < 5 ? 685 - k * 22 : 641 - 44 * Math.cos((k - 4) * Math.PI * 3 / 8)];
            };
            const [foot, floor] = point(0), [last, low] = point(-1), [next, high] = point(1);
            const free = last + (next - last) * u, toe = low + (high - low) * u - lift * (59 + 12 * bass);
            const body = (floor + toe) / 2 - 202 + 9 * bass;
            const terrain = (start, end) => {
                for (let i = start; i < end; i++) {
                    const [x, y] = point(i), [nx, ny] = point(i + 1);
                    if ((step + i + 12) % 12 < 4) { g.lineTo(x + 50, y); g.lineTo(x + 50, ny); g.lineTo(nx, ny); }
                    else g.bezierCurveTo(x + 52, y, nx - 45, ny, nx, ny);
                }
            };
            g.beginPath(); g.moveTo(...point(-12)); terrain(-12, 7);
            g.lineTo(1630, 900); g.lineTo(-300, 900); g.closePath();
            const ink = g.createLinearGradient(0, 570, 0, 900);
            ink.addColorStop(0, '#272aad'); ink.addColorStop(.52, '#150965'); ink.addColorStop(1, '#080d32');
            g.fillStyle = ink; g.fill();
            for (let i = 1; i < 8; i++) {
                g.save(); g.translate(-i * 12, i * 16 + i * i * 2);
                g.beginPath(); g.moveTo(...point(-12)); terrain(-12, 7);
                g.strokeStyle = rgba(i % 2 ? blue : pink, (.43 + bass * .38) * (1 - i / 8)); g.lineWidth = 3; g.stroke(); g.restore();
            }
            const tube = (size, core) => {
                for (const [width, paint] of [[size * 4, '#54cbff29'], [size * 2, '#91edff66'], [size, core]]) {
                    g.lineWidth = width; g.strokeStyle = paint; g.stroke();
                }
            };
            g.lineCap = 'round'; g.lineJoin = 'round';
            glow(foot, floor, 116, blue, .65 - .4 * u);
            for (let i = 0; i < 6; i++) {
                const side = i % 2 ? 1 : -1, reach = side * (35 + u * (42 + 21 * i));
                line([[foot + reach, floor - 11 - u * 52], [foot + reach * 1.26, floor - 26 - u * 64]], rgba(c, 1 - u), 5);
            }
            const shoe = (x, y) => {
                g.lineTo(x - 13, y); g.lineTo(x + 29, y);
                g.bezierCurveTo(x + 42, y - 14, x + 15, y - 27, x, y - 17);
                g.quadraticCurveTo(x - 16, y - 24, x - 13, y);
            };
            glow(center, body, 102, '#281395', .96);
            g.beginPath(); g.moveTo(...point(-12)); terrain(-12, 0); shoe(foot, floor);
            const hip = step % 2 ? 21 : -21, knee = (foot + center + hip) / 2;
            g.quadraticCurveTo(knee, floor - 56, center + hip, body + 72);
            g.lineTo(center - 21, body + 72);
            // A little walking receiver. His aerial is also the speech balloon.
            g.save(); g.translate(center, body);
            g.quadraticCurveTo(-77, 75, -81, 26);
            const back = -136 - swing * 26, front = 137 - swing * 25;
            g.quadraticCurveTo(-110, 8, back, 51 + swing * 21);
            g.bezierCurveTo(back - 32, 89 + swing * 21, back - 44, 34 + swing * 21, back, 51 + swing * 21);
            g.quadraticCurveTo(-110, 8, -81, 26);
            g.bezierCurveTo(-93, -59, -88, -69, -19, -75);
            g.quadraticCurveTo(-69, -141, -91, -106);
            g.bezierCurveTo(-110, -75, -45, -97, -61, -133);
            const talk = 1 + .07 * bass + .03 * lift;
            g.save(); g.translate(46, -222 + swing * 7); g.rotate(-.08 + .045 * swing); g.scale(talk, talk);
            g.lineTo(-65, 58);
            g.bezierCurveTo(-235, 59, -235, -81, -49, -84);
            g.bezierCurveTo(77, -98, 193, -73, 187, 3);
            g.bezierCurveTo(181, 67, 75, 79, -21, 62); g.lineTo(-86, 98); g.lineTo(-65, 58);
            g.restore();
            g.lineTo(-61, -133); g.bezierCurveTo(-45, -97, -110, -75, -91, -106);
            g.quadraticCurveTo(-69, -141, -19, -75);
            g.bezierCurveTo(62, -84, 88, -76, 85, 8);
            const wave = -15 + 42 * swing - bass * 32;
            g.quadraticCurveTo(126, 55, front, wave);
            g.bezierCurveTo(front - 13, wave - 42, front + 43, wave - 24, front, wave);
            g.quadraticCurveTo(126, 55, 85, 8);
            g.quadraticCurveTo(87, 66, 21, 72); g.restore();
            const bend = (center + free - hip) / 2 + 49 * lift;
            g.lineTo(center - hip, body + 72);
            g.quadraticCurveTo(bend, toe - 56, free - 13, toe); shoe(free, toe);
            g.quadraticCurveTo(bend, toe - 56, center - hip, body + 72);
            g.lineTo(center + hip, body + 72); g.quadraticCurveTo(knee, floor - 56, foot - 13, floor);
            g.lineTo(foot, floor); terrain(0, 7); tube(7.5, b);
            transformed(center + 18, body - 7, -.065, 1, () => {
                for (const x of [-23, 32]) ellipse(x, -13, 7, 16 - 14 * Math.max(0, Math.cos(t * 2.2 + 1)) ** 90, b);
                g.beginPath(); g.moveTo(-15, 15); g.quadraticCurveTo(6, 40 + bass * 20, 25, 13); tube(7, b);
            });
            transformed(center + 46, body - 222 + swing * 7, -.08 + .045 * swing, talk, () => {
                for (const side of [-1, 1]) transformed(78 * side, -6 - swing * side * 6, side * .051, 1 + side * swing * .06, () => {
                    g.beginPath(); g.moveTo(-58, 25); g.lineTo(-54, -27);
                    g.bezierCurveTo(-14, -36, -10, -3, -51, -3); g.bezierCurveTo(-7, -8, -13, 29, -58, 25);
                    g.moveTo(-6, -26); g.lineTo(-10, 25); g.lineTo(14, 23);
                    g.moveTo(25, 24); g.lineTo(46, -26); g.lineTo(61, 25); g.moveTo(34, 6); g.lineTo(53, 6);
                    tube(10, side * swing > .3 ? c : b);
                });
            });
            text('A LITTLE LINE. A LOT OF ATTITUDE.', 971, 793, 19, c, 'monospace', 'center');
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
                // Torn cloth with gaffer-taped corners; the title alone, as loud as it gets.
                path([[10, 52], [44, 47], [40, 18], [440, 24], [436, 50], [472, 54], [462, 214], [438, 212], [442, 246], [38, 240], [42, 210], [8, 214]], '#100c11');
                path([[22, 60], [458, 64], [450, 204], [28, 200]], null, rgba(a, 0.5), 3);
                for (const [x, y, r] of [[24, 34, -0.5], [456, 38, 0.5], [26, 226, 0.5], [454, 230, -0.5]]) {
                    transformed(x, y, r, 1, () => rect(-26, -9, 52, 18, '#5b5256'));
                }
                g.textAlign = 'center'; g.font = '700 178px Impact, Arial';
                g.fillStyle = '#2a0a0c'; g.fillText('BODIES', 246, 205, 420);
                g.fillStyle = a; g.fillText('BODIES', 240, 198, 420);
                const shine = g.createLinearGradient(0, 70, 0, 200);
                shine.addColorStop(0, '#ffe0a5'); shine.addColorStop(0.45, rgba(a, 0)); g.fillStyle = shine;
                g.fillText('BODIES', 240, 198, 420);
                for (const side of [-1, 1]) for (let j = 0; j < 3; j++) rect(240 + side * (60 + j * 52), 228, side * 40, 4, j % 2 ? b : '#f6ddbf');
                for (let i = 0; i < 900; i++) {
                    const x = 28 + noise(i) * 421, y = 58 + noise(i + 32) * 146;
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
            const van = 879, horizon = 479, sun = 961, dark = '#100f1a';
            const wash = (x, y, w, h, color, opacity) => transformed(x, y, 0, 1, () => {
                g.scale(1, h / w); glow(0, 0, w, color, opacity);
            });
            // Turbulence is stretched along the wind, with a hot underside on
            // each bank where the low sun catches the edge of the cloud.
            const cirrus = () => {
                const image = g.createImageData(720, 240);
                if (!image) return;
                const field = Float32Array.from({ length: 16384 }, (_, i) => noise(i));
                const value = (x, y) => {
                    const i = Math.floor(x), j = Math.floor(y), k = i + 128 * j;
                    const dx = x - i, dy = y - j, u = dx * dx * (3 - 2 * dx), v = dy * dy * (3 - 2 * dy);
                    return ((1 - u) * field[k & 16383] + u * field[(k + 1) & 16383]) * (1 - v) +
                        ((1 - u) * field[(k + 128) & 16383] + u * field[(k + 129) & 16383]) * v;
                };
                for (let y = 0; y < 240; y++) for (let x = 0; x < 720; x++) {
                    let u = x / 86, v = (y - .16 * x + 20 * Math.sin(.009 * x)) / 24, n = 0, amp = .5;
                    for (let j = 0; j < 6; j++) {
                        n += (value(u, v) - .5) * amp;
                        const next = u * 1.74 + v; v = v * 1.74 - u; u = next; amp *= .57;
                    }
                    const i = 4 * (x + y * 720), heat = Math.min(1, Math.max(0, .82 - 3.9 * n + y / 410));
                    image.data[i] = 38 + 227 * heat; image.data[i + 1] = 26 + 113 * heat;
                    image.data[i + 2] = 56 + 44 * heat;
                    image.data[i + 3] = Math.max(0, Math.min(1, n * 7 + .25)) * (216 - y * .9);
                }
                g.putImageData(image, 0, 0);
            };
            const panorama = () => {
                const sky = g.createLinearGradient(0, 0, 0, horizon);
                ['#182641', '#744464', '#ea5942', '#ff9c43', '#fff2b5'].forEach((v, i) => sky.addColorStop(i / 4, v));
                rect(0, 0, 1440, horizon, sky);
                const clouds = layer('flare-clouds', 720, 240, cirrus);
                if (clouds) g.drawImage(clouds, 0, 0, 1440, 480);
                glow(sun, 372, 433, '#ff8e25', .81); glow(sun, 351, 239, '#fff588', .88);
                ellipse(sun, 349, 102, 102, '#fffbd3');
                for (let i = 0; i < 106; i++) {
                    const x = noise(i) * 1440, y = 263 + noise(i + 85) * 175;
                    const w = 23 + noise(i + 56) * 196;
                    path([[x - w, y + 3], [x, y - 2], [x + w, y - 5], [x, y + 2]], i % 2 ? '#ed5d2733' : '#fff6ae46');
                }
                // Eroded terraces: the flanks facing the pass are backlit.
                for (let j = 0; j < 3; j++) {
                    const ridge = [];
                    for (let i = 0; i <= 240; i++) {
                        const x = i * 6, d = Math.min(1, Math.abs(x - van) / 396);
                        const h = d * (69 + 43 * Math.sin(x / 69 + j) + 21 * Math.cos(x / 23 - j));
                        ridge.push([x, 420 + 26 * j - h * (1 - j * .23) - noise(i + j * 82) * 12]);
                    }
                    path([...ridge, [1440, 489], [0, 489]], ['#d66c51', '#913e42', '#402538'][j]);
                    for (let i = 1; i < ridge.length; i++) {
                        const [x, y] = ridge[i];
                        path([ridge[i - 1], [x, y], [x + Math.sign(x - van) * noise(i) * 58, y + 52]], '#4a244729');
                    }
                    wash(903, 466, 581, 131, '#ffc36a', .79);
                }
                for (const [x, y, s] of [[1159, 328, .72], [633, 304, .81], [1364, 224, 1.35], [350, 185, 1.52]]) {
                    transformed(x, y, 0, s, () => {
                        g.scale(Math.sign(x - van), 1);
                        const crown = x < van ? [[-61, 29], [-53, 31], [-38, 12], [-17, 11], [-14, -27], [22, -27], [23, 14], [38, 14]] :
                            [[-49, 29], [-41, 31], [-38, 12], [-17, 11], [-14, 0], [22, 4], [23, 14], [38, 14]];
                        const rock = [[-219, 192], [-139, 157], [-93, 129], [-78, 125], [-66, 91], [-57, 90], ...crown,
                            [46, 81], [68, 111], [75, 56], [94, 52], [112, 124], [181, 177], [289, 250], [-312, 250]];
                        path(rock, s < 1 ? '#813643' : '#331e30'); g.clip();
                        for (let i = -19; i < 25; i++) {
                            const u = i * 8, v = 79 + noise(i) * 73;
                            path([[u, 0], [u + 8, 0], [u - 3, v], [u - 91, v + 76], [u - 14, v]], rgba('#1a142a', noise(i + 21) * .47));
                            rect(-165, v, 311, 3, '#ff7d401a');
                        }
                        line(rock.slice(0, 12), '#f98545', 7);
                        gradient(-317, 89, 621, 154, '#3f1f3700', '#2b1b32');
                    });
                }
                gradient(0, 406, 1440, 87, '#ff701e00', '#c56a42');
                gradient(0, horizon, 1440, 421, '#914334', '#180e1a');
                for (let i = 0; i < 2100; i++) {
                    const x = noise(i) * 1440, dy = noise(i + 82) ** 3 * 348;
                    rect(x, horizon + dy, 3 + noise(i + 57) * (24 + dy * .46), 1 + dy * .02, i % 3 ? '#160f2091' : '#ff914c68');
                }
                const asphalt = g.createLinearGradient(0, horizon, 0, 900);
                asphalt.addColorStop(0, '#ed9a62'); asphalt.addColorStop(.26, '#754758'); asphalt.addColorStop(1, '#0c1221');
                g.save(); path([[van, horizon], [1835, 901], [-310, 901]], asphalt); g.clip();
                wash(923, 484, 237, 341, '#ffbf65', .74);
                for (let i = 0; i < 3200; i++) {
                    const x = noise(i) * 1440, y = horizon + noise(i + 72) * 423;
                    rect(x, y, 2 + noise(i + 15) * 18, 1.6, i % 3 ? '#180e264a' : '#ffdb9b38');
                }
                for (const k of [-2.64, 2.09, -.52, .13, 1.42]) {
                    const w = k === -.52 ? 16 : 47;
                    path([[van, horizon], [van + k * 421 - w, 900], [van + k * 421 + w, 900]], '#170f2240');
                }
                for (const k of [-2.64, 2.09]) path([[van, horizon], [van + k * 421 - 13, 900], [van + k * 421 + 13, 900]], '#ffdda4');
                g.restore();
                wash(881, 476, 550, 118, '#ff8c27', .76); wash(906, 477, 302, 62, '#fff9a4', .94);
            };
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            const world = layer('flare-valley', 1440, 900, panorama);
            if (world) {
                g.drawImage(world, 0, 0);
                for (let i = 0; i < 27; i++) {
                    const y = 419 + i * 3, drift = Math.sin(i * .62 + t * 6) * (2 + air * 5);
                    g.drawImage(world, 480 + drift, y + Math.sin(i + t * 5) * 1.4, 893, 3, 480, y, 893, 3);
                }
            } else panorama();
            // Project equal distances down the lane, including the sag of the three wires.
            const travel = t * 1.48, pole = '#1a1420';
            let previous;
            for (let i = 16; i >= -1; i--) {
                const s = 1 / Math.max(.24, i + 1.24 - travel % 1), x = van - 576 * s, y = horizon + 163 * s;
                if (previous) {
                    const [px, py, ps] = previous;
                    for (const k of [-81, 0, 81]) {
                        g.beginPath(); g.moveTo(px + k * ps, py - 693 * ps);
                        g.quadraticCurveTo((px + x + k * (ps + s)) / 2, (py + y) / 2 - 292 * (ps + s), x + k * s, y - 693 * s);
                        g.lineWidth = .8 + 2.6 * ps; g.strokeStyle = pole; g.stroke();
                    }
                }
                previous = [x, y, s];
                if (x < -220) break;
                transformed(x, y, 0, s, () => {
                    g.globalAlpha = Math.min(1, s * 6);
                    path([[-14, 0], [-8, -716], [9, -716], [12, 0]], pole);
                    rect(-96, -674, 192, 14, pole); rect(-56, -618, 112, 9, pole);
                    line([[-72, -664], [0, -596], [72, -664]], pole, 6);
                    for (const k of [-81, 0, 81]) { rect(k - 5, -692, 10, 22, pole); rect(k - 8, -697, 16, 11, pole); }
                    line([[11, -651], [13, -5]], a, 3);
                    rect(14, -587, 27, 58, pole); rect(38, -580, 4, 47, '#c77652');
                });
            }
            for (let i = 1; i < 24; i++) {
                const z = i + .81 - t * 4.44 % 1, d = 388 / z, end = 388 / (z - .43);
                const marker = v => [[van - .56 * v, horizon + v], [van - .48 * v, horizon + v]];
                path([...marker(d), ...marker(end).reverse()], '#ffc35d');
                const x = van + 2.59 * d, y = horizon + d;
                rect(x, y - .58 * d, .06 * d, .58 * d, pole); rect(x, y - .55 * d, .06 * d, .1 * d, c);
                glow(x, y - d * .5, d * .22, a, .55);
            }
            for (let i = 0; i < 96; i++) {
                const p = (noise(i) + t * .67) % 1, y = p ** 4 * 446, slope = noise(i + 63) * 6.3 - 3.5;
                const end = y * (1.04 + noise(i + 2) * .21);
                line([[van + y * slope, horizon + y], [van + end * slope, horizon + end]], i % 3 ? '#140e1e57' : '#ffe1ad38', 1 + y * .006);
            }
            const brush = () => {
                for (let i = 0; i < 44; i++) {
                    const x = noise(i) * 139 - 70, y = noise(i + 34) * Math.abs(x) * .5;
                    const tip = y + noise(i + 7) * 42;
                    path([[73 + x * .38, 84], [76 + x, tip], [80 + x * .34, 86]], '#251727');
                    line([[76 + x, tip], [76 + x * .72, tip + 22]], '#b3613d', 1.6);
                }
                ellipse(74, 85, 71, 7, '#130f1fc9');
            };
            const scrub = layer('flare-brush', 150, 94, brush);
            for (let i = 0; i < 46; i++) {
                const side = i % 2 ? 1 : -1, d = 351 / (8.4 - (noise(i) * 8 + t * 3.9) % 8);
                const x = van + side * d * (3.31 + noise(i + 5) * 4.6);
                if (x < -120 || x > 1560) continue;
                const s = d * (.0014 + .0024 * noise(i + 79));
                transformed(x, horizon + d, 0, s, () => {
                    g.globalAlpha = Math.min(1, d / 91);
                    if (scrub) g.drawImage(scrub, -75, -85); else transformed(-75, -85, 0, 1, brush);
                });
            }
            wash(van, horizon, 273, 94, a, .43);
            // Catch up to the car at the first downbeat; let it go on the piano outro.
            const arrival = Math.min(1, at / 23.76), gone = Math.max(0, Math.min(1, (at - 193.7) / 8));
            const size = (1 - .29 * (1 - arrival) ** 2 + .047 * Math.sin(t * 1.6)) / (1 + 8 * gone * gone);
            const carX = van + (166 + 16 * Math.sin(t * .8)) * size, carY = horizon + 211 * size;
            transformed(carX, carY, 0, size, () => {
                const shadow = g.createLinearGradient(0, -18, 0, 291);
                shadow.addColorStop(0, '#0b0b18e6'); shadow.addColorStop(1, '#0b0b1800');
                path([[-139, -18], [128, -18], [314, 291], [-200, 291]], shadow);
                ellipse(0, -1, 179, 16, '#080912b8');
                const coupe = () => {
                    const steel = g.createLinearGradient(0, -171, 0, -18);
                    ['#e69161', '#3b2232', '#181527', '#5b2831', '#130f19', '#080b15'].forEach((v, i) => steel.addColorStop(i / 5, v));
                    path([[-154, -79], [-139, -106], [-112, -110], [-82, -159], [-63, -167], [61, -167], [81, -160], [120, -111], [145, -106], [155, -82], [149, -28], [132, -19], [-132, -19], [-149, -30]], steel, dark, 5);
                    const glass = g.createLinearGradient(0, -160, 0, -107);
                    glass.addColorStop(0, '#ffcb88'); glass.addColorStop(.29, '#d76b49'); glass.addColorStop(1, '#462337');
                    path([[-100, -110], [-73, -156], [-58, -160], [66, -158], [105, -110]], glass, dark, 5);
                    path([[-96, -112], [-61, -126], [-15, -121], [11, -130], [97, -112]], '#30182c');
                    for (let j = 0; j < 6; j++) rect(-73 - j * 4, -149 + j * 6, 148 + j * 8, 1, '#36193983');
                    path([[-145, -101], [-105, -109], [115, -108], [145, -101], [112, -93], [-134, -93]], '#914331');
                    path([[-152, -95], [151, -96], [142, -49], [-143, -49]], '#0a0b14');
                    line([[-150, -91], [-108, -95], [109, -95], [152, -90]], '#ef9359', 3);
                    for (const side of [-1, 1]) {
                        g.save(); g.scale(side, 1);
                        path([[96, -24], [141, -38], [140, -4], [135, 0], [100, 0]], '#070810');
                        path([[109, -113], [133, -129], [155, -127], [148, -116], [117, -108]], dark);
                        line([[133, -129], [155, -127]], c, 2);
                        line([[75, -159], [115, -110], [145, -105], [154, -86]], a, 3);
                        rect(61, -84, 79, 25, '#672231');
                        for (let j = 0; j < 3; j++) gradient(66 + j * 25, -81, 20, 18, '#ffdad1', '#ff1509');
                        ellipse(108, -23, 15, 8, dark, '#8d6e67', 3);
                        rect(85, -41, 42, 3, '#ad4e48'); g.restore();
                    }
                    rect(-39, -69, 78, 38, '#090911'); rect(-31, -64, 62, 25, '#d89c74');
                    rect(-28, -60, 56, 16, '#644140'); rect(-9, -83, 18, 4, c);
                    line([[-148, -49], [-43, -44]], '#a85b54', 3); line([[42, -44], [147, -49]], '#75454b', 3);
                    line([[-108, -115], [-81, -160], [-63, -168], [60, -168], [78, -161]], '#ffdfa6', 5);
                };
                const body = layer('flare-coupe', 332, 182, () => transformed(166, 178, 0, 1, coupe));
                g.translate(0, -2 + Math.sin(t * 26) * 1.4 - bass * 3);
                if (body) g.drawImage(body, -166, -178); else coupe();
                g.globalCompositeOperation = 'lighter';
                wash(-44, -166, 175, 14, a, .72); glow(-79, -158, 38 + air * 31, '#ff9e46', .9);
                for (const side of [-1, 1]) {
                    const x = 102 * side;
                    glow(x, -72, 62 + bass * 34, '#ff0d06', .58 + bass * .31);
                    wash(x, -72, 130, 7, '#ff3410', .76); wash(x, 26, 57, 142, '#ff2012', .13 + bass * .16);
                    for (let j = 0; j < 7; j++) {
                        const p = (noise(j + side * 11) + t * .6) % 1;
                        wash(x + side * p * 201, -9 + p * (70 - 118 * noise(j)), 54 + 126 * p, 19 + p * 45, a, (.12 + air * .11) * (1 - p));
                    }
                }
            });
            g.save(); g.globalCompositeOperation = 'lighter';
            const light = .54 + bass * .43, axis = .55 + Math.sin(t * .6) * .1;
            glow(sun, 364, 233 + bass * 102, '#ff8038', light * .59);
            const rays = g.createLinearGradient(0, 389, 0, 605);
            rays.addColorStop(0, rgba(c, .13 * light)); rays.addColorStop(1, rgba(a, 0));
            for (let i = 0; i < 13; i++) {
                const dx = (noise(i) - .5) * 164 + 6 * Math.sin(i + t * .67);
                path([[sun + dx, 389], [sun + 7 * dx, 605], [sun + 7 * dx + noise(i + 34) * 114, 605]], rays);
            }
            wash(sun, 371, 657, 16, a, light * .6); wash(sun, 371, 570, 3, c, light);
            for (const [distance, r, hue] of [[-405, 89, a], [-291, 44, c], [-248, 18, a], [186, 13, b], [254, 33, b], [380, 73, '#ff5021']]) {
                const x = sun + distance + 38 * Math.sin(t * .71), y = 364 + distance * axis;
                const lens = g.createRadialGradient(x, y, 0, x, y, r);
                lens.addColorStop(0, rgba(hue, .035)); lens.addColorStop(.86, rgba(hue, .13 * light));
                lens.addColorStop(.96, rgba(hue, .28 * light)); lens.addColorStop(1, rgba(hue, 0));
                rect(x - r, y - r, r * 2, r * 2, lens);
            }
            for (let i = 0; i < 83; i++) {
                const d = noise(i + 31), x = (noise(i) * 1560 + t * (49 + d * 118)) % 1560;
                const y = 466 + 247 * noise(i + 109) + Math.sin(t * 1.85 + i) * 19;
                line([[x, y], [x + 2 + d * 15, y - d * 3]], rgba(a, .21 + d * air * .61), .7 + d * 1.6);
            }
            g.restore();
        },
        hypercam() {
            const beat = (at + .27) * 123 / 60, loop = (beat + 24) % 32;
            const navy = '#0a2058', white = '#ffffff';
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            const desktop = () => {
                gradient(0, 0, 1440, 598, '#0950db', '#84ebff');
                glow(591, 346, 424, '#edffff', .62); glow(1326, 97, 352, a, .66);
                for (let j = 0; j < 9; j++) {
                    const x = noise(j) * 1520, y = 143 + 238 * noise(j + 5);
                    for (let i = 0; i < 61; i++) {
                        const seed = j * 61 + i, dx = (noise(seed) - .5) * 319, r = 21 + noise(seed + 52) * 45;
                        const h = (1 - Math.abs(dx) / 176) * noise(seed + 83) * 93;
                        ellipse(x + dx, y - h, r * 1.5, r * .58, '#e4faff21');
                    }
                }
                // Sun on the long grass, hedgerows in the valleys.
                for (let j = 0; j < 3; j++) {
                    const ridge = x => 484 + j * 122 + 77 * Math.sin(x * .0053 + j * 2.4) + 24 * Math.cos(x * .009);
                    const edge = Array.from({ length: 181 }, (_, i) => [i * 8, ridge(i * 8)]);
                    g.save(); path([...edge, [1440, 900], [0, 900]], '#619719'); g.clip();
                    const turf = g.createLinearGradient(0, 372 + j * 122, 0, 676 + j * 122);
                    turf.addColorStop(0, ['#dcff66', '#adf334', '#76c52c'][j]);
                    turf.addColorStop(1, ['#227c52', '#0e6439', '#074863'][j]);
                    rect(0, 370, 1440, 530, turf);
                    line(edge, b, 6);
                    for (let i = 0; i < 2430; i++) {
                        const x = 1440 * noise(i), y = ridge(x) + noise(i + 11) * 212;
                        const r = 2 + j * noise(i + 37) * 4;
                        line([[x, y], [x + r * .48, y - r]], i % 3 ? '#edff7538' : '#11382d47', 2);
                        if (i % 33 === 0) ellipse(x, y - r, r * .55, r * .4, i % 2 ? white : '#ffec52');
                    }
                    g.restore();
                }
                gradient(0, 822, 1440, 78, '#6dc4ff', '#0539af');
                gradient(0, 830, 1440, 63, '#206ff3', '#0a39a7');
                for (let j = 0; j < 3; j++) {
                    const x = 345 + 210 * j;
                    gradient(x, 837, 200, 47, j === 1 ? '#0b3794' : '#719cff', '#1151c6');
                    rect(x + 11, 849, 23, 21, '#bcf5ff'); rect(x + 14, 852, 17, 14, navy);
                    text(['CLIPS', 'UNTITLED', 'UPLOAD'][j], x + 43, 867, 19, white, 'Arial');
                }
                gradient(1035, 828, 405, 72, '#53dcff', '#0068c3'); rect(1034, 832, 3, 64, navy);
                for (let j = 0; j < 2; j++) {
                    rect(1053 + j * 12, 848 + j * 9, 27, 20, navy); rect(1056 + j * 12, 851 + j * 9, 21, 14, c);
                }
                path([[1107, 855], [1115, 855], [1127, 846], [1127, 874], [1115, 866], [1107, 866]], '#ffec68', navy, 2);
                for (let i = 0; i < 2; i++) {
                    g.beginPath(); g.arc(1126, 860, 11 + i * 6, -.93, .93); g.lineWidth = 2; g.strokeStyle = white; g.stroke();
                }
            };
            const wallpaper = layer('hypercam-hills', 1440, 900, desktop);
            if (wallpaper) g.drawImage(wallpaper, 0, 0); else desktop();
            text('3:0' + Math.floor(at / 60) + ' AM', 1152, 869, 24, white, 'Arial');
            for (let i = 0; i < 43; i++) {
                const x = 1460 - (noise(i) * 1440 + t * 43) % 1460, y = 76 + noise(i + 61) * 684 + 21 * Math.sin(t + i);
                const r = 5 + Math.max(0, Math.sin(t * 1.7 + i)) ** 3 * (8 + air * 22);
                glow(x, y, r * 2.5, c, .57); star(x, y, r, white, 0, 4);
            }
            // Escaped screensaver bubbles, drifting behind the windows.
            for (let i = 0; i < 18; i++) {
                const p = (t * .069 + noise(i)) % 1, x = 157 + 1273 * noise(i + 60) + 57 * Math.sin(t + i);
                const y = 843 - p * 930, r = (16 + 70 * noise(i + 73) ** 2) * (1 + bass * .12);
                g.save(); g.globalAlpha = Math.min(1, p * 13, (1 - p) * 12);
                const shell = g.createRadialGradient(x, y, r * .45, x, y, r);
                shell.addColorStop(0, '#043ac50b'); shell.addColorStop(.62, '#3efcff26');
                shell.addColorStop(.91, '#f9a2ed59'); shell.addColorStop(1, '#d9ffffa8');
                ellipse(x, y, r, r, shell);
                ellipse(x - r * .36, y - r * .71, r * .21, r * .082, '#ffffffbc');
                star(x + r * .71, y + r * .56, 5 + air * 17, white, .24, 4); g.restore();
            }
            const frame = (w, h, label) => {
                rect(12, 17, w + 3, h + 4, '#03113f57'); rect(5, 7, w, h, '#08123c59');
                rect(0, 0, w, h, '#122499'); gradient(3, 3, w - 6, h - 6, '#3c81ff', '#0e41d6');
                gradient(5, 4, w - 10, 37, '#88c9ff', '#0639c5'); rect(7, 42, w - 14, h - 49, '#eaeadd');
                rect(13, 10, 23, 24, navy); rect(16, 13, 17, 18, c); path([[21, 15], [31, 22], [21, 29]], navy);
                text(label, 45, 30, 19, white, 'Arial');
                for (let i = 0; i < 3; i++) {
                    const x = w - 102 + i * 31;
                    rect(x, 8, 28, 27, white); gradient(x + 2, 10, 24, 23, i === 2 ? '#ff9163' : '#76aeff', i === 2 ? '#de240a' : '#1534cb');
                    text(['_', '□', '×'][i], x + 14, 28, 22, white, 'Arial', 'center');
                }
            };
            const editor = () => {
                windowFrame(0, 0, 794, 452, 'CUT ROOM / UNTITLED', '#1038a1');
                rect(4, 35, 786, 412, '#d8dcde'); rect(10, 69, 774, 213, '#101e4d');
                text('FILE   EDIT   VIEW   CLIPS   TOOLS', 13, 57, 16, navy, 'Arial');
                for (let i = 0; i < 3; i++) {
                    const y = 82 + i * 67;
                    gradient(21, y, 96, 56, [a, '#ff7393', '#41b7ff'][i], i === 2 ? '#a5dd2d' : '#2c1d7b');
                    ellipse(76, y + 25, 15, 15, '#fff08f'); mountainThumb(y);
                    for (let j = 0; j < 2; j++) for (let k = 0; k < 7; k++) rect(22 + j * 88, y + 1 + k * 8, 6, 5, navy);
                }
                function mountainThumb(y) {
                    path([[29, y + 42], [49, y + 14], [74, y + 43], [94, y + 26], [110, y + 44], [110, y + 56], [29, y + 56]], navy);
                }
                rect(10, 292, 774, 144, '#586483'); rect(12, 294, 770, 25, '#eef5ff');
                for (let i = 0; i < 82; i++) rect(121 + i * 8, 309, 1.5, i % 5 ? 6 : 11, navy);
                for (let i = 0; i < 8; i++) text('0:' + String(i * 5).padStart(2, '0'), 121 + i * 80, 307, 13, navy);
                for (let j = 0; j < 3; j++) {
                    const y = 321 + j * 38;
                    gradient(13, y, 101, 35, white, '#bcc8dd'); text(['VIDEO', 'TITLES', 'AUDIO'][j], 27, y + 23, 16, navy, 'Arial');
                    for (let k = 0; k < 5; k++) {
                        const x = 118 + k * 133;
                        gradient(x, y, 130, 35, [c, '#f4caff', '#4b8bd9'][j], ['#3b8ef4', '#ad72f4', '#13285c'][j]);
                        if (!j) for (let i = 0; i < 3; i++) {
                            const u = x + i * 42;
                            rect(u + 5, y + 5, 38, 25, navy); ellipse(u + 25, y + 16, 9, 9, k % 2 ? b : '#ff938b');
                            path([[u + 5, y + 29], [u + 16, y + 12], [u + 43, y + 29]], a);
                        }
                        if (j === 1) text(k % 2 ? 'FLY IN' : 'DREAMSCAPE', x + 9, y + 23, 15, navy);
                    }
                }
                for (let i = 0; i < 215; i++) {
                    const h = 3 + noise(i) * (8 + 22 * Math.abs(Math.sin(i * .24)));
                    rect(119 + i * 3, 414 - h / 2, 2, h, c);
                }
            };
            const tracks = layer('hypercam-editor', 810, 470, editor);
            transformed(537, 171, .049, 1, () => {
                if (tracks) g.drawImage(tracks, 0, 0); else editor();
                const cursor = 118 + 662 * loop / 32;
                rect(cursor, 307, 3, 130, '#e42738'); path([[cursor - 9, 295], [cursor + 11, 295], [cursor, 312]], '#df1f32');
                for (let i = 0; i < 2; i++) for (let j = 0; j < 18; j++) {
                    const on = j < 4 + 14 * (i ? air : bass);
                    rect(738 + 21 * i, 263 - j * 10, 15, 7, on ? j > 14 ? '#ff7942' : b : '#30477a');
                }
            });
            // A tiny sunset built at the resolution of the imported footage.
            const preview = () => {
                frame(588, 370, 'DREAMSCAPE_FINAL_FINAL.AVI');
                gradient(10, 45, 568, 209, '#0b0542', '#7342e6'); glow(304, 210, 147, '#ff60cc', .91);
                for (let i = 0; i < 366; i++) rect(12 + Math.floor(noise(i) * 140) * 4, 48 + Math.floor(noise(i + 92) * 49) * 4, 3, 3, i % 4 ? '#98deff8f' : '#fff');
                for (let i = -24; i <= 24; i++) {
                    const dx = 4 * Math.round(Math.sqrt(24 * 24 - i * i));
                    if (i < 4 || i % 4) rect(294 - dx, 212 + i * 4, dx * 2, 4, i < -13 ? '#fff9be' : i < -3 ? '#ffa65f' : '#ff6693');
                }
                g.save(); g.beginPath(); g.rect(10, 251, 568, 66); g.clip();
                gradient(10, 251, 568, 66, '#7028bb', '#170854');
                for (let i = -12; i <= 12; i++) line([[294 + i * 24, 251], [294 + i * 82, 317]], '#a08aff', 1.5);
                g.restore();
                for (let i = 0; i < 7; i++) rect(10, 251 + i * i * 1.7, 568, 2, '#c995ff');
                for (let i = 0; i < 142; i++) {
                    const h = Math.floor(Math.abs(i - 71) * (.1 + .11 * Math.sin(i * .16) ** 2) + noise(i) * 3) * 4;
                    rect(10 + i * 4, 253 - h, 4, h, '#110b48'); rect(10 + i * 4, 251 - h, 4, 4, '#50ddff');
                }
                for (let i = 0; i < 69; i++) rect(10, 45 + 4 * i, 568, 1, '#08073f42');
                rect(17, 52, 321, 30, '#02042ade'); text('SCREEN RECORDER / TRIAL', 49, 74, 20, white);
                path([[25, 329], [25, 352], [45, 340]], navy); rect(55, 330, 6, 21, navy); rect(65, 330, 6, 21, navy);
                rect(86, 336, 327, 9, '#64718a'); rect(87, 338, 325, 6, '#a9b8d5');
                for (let i = 0; i < 5; i++) star(443 + i * 27, 340, 12, '#ff9723');
            };
            const film = layer('hypercam-preview', 608, 392, preview);
            // Seven rows of five bits per letter. Cache the extrusion, bevel and face together.
            const word = 'DREAMSCAPE', glyphs = {
                D: [30, 27, 27, 27, 27, 27, 30], R: [30, 27, 27, 30, 28, 30, 27], E: [31, 24, 24, 30, 24, 24, 31],
                A: [14, 27, 27, 31, 27, 27, 27], M: [17, 27, 31, 31, 27, 27, 27], S: [15, 24, 24, 14, 3, 3, 30],
                C: [15, 24, 24, 24, 24, 24, 15], P: [30, 27, 27, 30, 24, 24, 24]
            };
            const letter = i => {
                const rows = glyphs[word[i]];
                for (const [top, pad, height] of [[0, 3, 24], [9, 0, 10], [4, 0, 10]]) {
                    for (let j = 0; j < 7; j++) for (let k = 0; k < 5; k++) {
                        if (!(rows[j] & (16 >> k))) continue;
                        const face = j < 2 ? '#ffffd8' : j < 4 ? b : '#b0ff3b';
                        const x = 3 + k * 8 + Math.floor((6 - j) / 2) * 2;
                        rect(x - pad, top + j * 10, 8 + pad * 2, height, pad ? '#0d023d' : top === 9 ? '#4c7725' : face);
                    }
                }
            };
            const type = layer('hypercam-type', 520, 84, () => {
                for (let i = 0; i < 10; i++) transformed(i * 52, 0, 0, 1, () => letter(i));
            });
            transformed(647 + 8 * Math.sin(t), 124 + 9 * Math.cos(t * .84) - 9 * bass, -.061 + Math.sin(t * .57) * .019, 1, () => {
                if (film) g.drawImage(film, 0, 0); else preview();
                ellipse(33, 67, 9, 9, Math.sin(t * 4) > 0 ? '#ff352f' : '#9a3846');
                const pos = 327 * loop / 32;
                rect(86, 336, pos, 9, a); rect(80 + pos, 329, 13, 23, navy); rect(82 + pos, 330, 9, 19, white);
                g.beginPath(); g.rect(10, 83, 568, 233); g.clip();
                g.save(); g.globalCompositeOperation = 'lighter';
                for (let j = 0; j < 36; j++) {
                    const p = (noise(j) + t * .37) % 1, angle = j * 2.4, x = Math.cos(angle) * 385, y = Math.sin(angle) * 178;
                    line([[294 + x * p, 187 + y * p], [294 + x * (p + .022 + air * .13), 187 + y * (p + .022 + air * .13)]], rgba(c, p), 3);
                }
                g.restore();
                for (let i = 0; i < 10; i++) {
                    const p = Math.min(1, Math.max(0, (loop - i * .17) / 1.42)), fly = (1 - p) ** 3;
                    const x = 61 + i * 52, y = 184 - Math.sin(t * 3 + i * .61) * (4 + bass * 7);
                    if (!p) continue;
                    transformed(x + 636 * fly, y - fly * 128, .68 * fly, 1 + 1.3 * fly + .07 * bass, () => {
                        glow(0, 0, 67 + bass * 28, b, .19 + bass * .16);
                        if (type) g.drawImage(type, i * 52, 0, 52, 84, -26, -42, 52, 84);
                        else transformed(-26, -42, 0, 1, () => letter(i));
                    });
                    if (p === 1) star(x, y - 36, 4 + Math.max(0, Math.cos(t * 3 - i)) ** 9 * (11 + air * 11), white, 0, 4);
                }
            });
            // The last percent takes longer than the entire edit.
            transformed(754, 643 + Math.sin(t * 1.1) * 5, -.034, 1, () => {
                frame(457, 144, 'UPLOAD / 2008');
                const percent = Math.min(99, Math.floor(100 * (1 - (1 - loop / 32) ** 4)));
                text('RENDERING NOSTALGIA...', 22, 77, 21, navy); text(percent + '%', 424, 77, 22, navy, 'monospace', 'right');
                rect(21, 90, 413, 34, '#66728e'); rect(24, 93, 409, 30, white);
                for (let i = 0; i < 29; i++) {
                    const x = 28 + i * 14;
                    if (i * 100 / 29 >= percent) break;
                    gradient(x, 97, 12, 22, '#a3f95a', '#109128'); rect(x, 101, 12, 4, '#d5ff95');
                    rect(x, 97, 12, 22, rgba(white, Math.max(0, Math.cos(i * .33 - t * 4)) ** 9 * .72));
                }
            });
            for (let i = 4; i >= 0; i--) {
                const phase = t - i * .065;
                transformed(1144 + 86 * Math.cos(phase * 1.35), 698 + 64 * Math.sin(phase * 1.9), 0, 1.17, () => {
                    g.globalAlpha = i ? .47 / i : 1;
                    path([[0, 0], [0, 44], [10, 34], [20, 55], [28, 51], [18, 30], [33, 30]], white, '#090c19', 3);
                    transformed(39, 12, Math.floor(phase * 1.5) * Math.PI, 1, () => {
                        path([[-10, -14], [10, -14], [9, -8], [2, 0], [9, 8], [10, 14], [-10, 14], [-9, 8], [-2, 0], [-9, -8]], white, navy, 3);
                        path([[-6, -9], [6, -9], [0, 0]], '#de8916'); rect(-7, 8, 14, 4, '#de8916');
                    });
                });
            }
        },
        phantom() {
            const ink = '#0b070d', red = a, paperWhite = '#f6f1e7';
            const beatLen = 60 / 126, beats = at / beatLen;
            // Cut-paper piece: a drop shadow, a white trimmed edge and the fill on top.
            const paper = (pts, fill, edge = paperWhite, w = 9) => {
                path(pts.map(([x, y]) => [x + 9, y + 11]), '#00000088');
                path(pts, fill, edge, w); path(pts, fill);
            };
            const torn = (x, y, r, seed, n = 120) => Array.from({ length: n }, (_, i) => {
                const ang = i / n * TAU, rr = r + (noise(i + seed) - .5) * r * .014;
                return [x + Math.cos(ang) * rr, y + Math.sin(ang) * rr];
            });
            function night() {
                gradient(0, 0, 1440, 900, '#140a14', '#06040a');
                const shard = [[540, 0], [1440, 0], [1440, 560], [700, 900], [610, 900]];
                const fill = g.createLinearGradient(1440, 0, 600, 900);
                fill.addColorStop(0, '#ff2d4f'); fill.addColorStop(.6, red); fill.addColorStop(1, '#7c0f24');
                path(shard, fill);
                g.save(); path(shard, null); g.clip();
                for (let y = 0; y < 900; y += 13) for (let x = 520 + (y / 13 % 2) * 6.5; x < 1440; x += 13) {
                    const r = Math.max(0, 1.2 + 4.4 * ((900 - y) / 900 * .3 + (1 - (x - 520) / 920) * .8) - 2.4);
                    if (r > .3) ellipse(x, y, r, r, '#2a050d88');
                }
                for (let i = 0; i < 6; i++) {
                    const x = 760 + i * 120;
                    path([[x, 0], [x + 26, 0], [x - 390, 900], [x - 416, 900]], '#0b070d30');
                }
                g.restore();
                line([[540, 0], [610, 900]], paperWhite, 6);
                // A torn moon with a halftone shade.
                path(torn(1068, 300, 206, 7).map(([x, y]) => [x + 12, y + 14]), '#00000099');
                path(torn(1068, 300, 206, 7), paperWhite);
                g.save(); path(torn(1068, 300, 206, 7), null); g.clip();
                for (let y = 90; y < 520; y += 11) for (let x = 860; x < 1280; x += 11) {
                    const d = Math.hypot(x - 1150, y - 220) / 260, r = Math.max(0, (d - .55) * 5);
                    if (r > .3) ellipse(x + (y / 11 % 2) * 5.5, y, r, r, '#d9cfc2');
                }
                g.restore();
            }
            function city() {
                // Skyline: black card stock, white trim, a few windows still awake.
                for (let i = 0; i < 26; i++) {
                    const x = 470 + i * 38 + noise(i) * 10, w = 34 + noise(i + 1) * 44;
                    const h = 150 + noise(i + 2) * 230 - (Math.abs(x - 1060) < 190 ? 80 : 0);
                    const top = 900 - h;
                    paper([[x, top + 8 * noise(i + 3)], [x + w, top], [x + w, 900], [x, 900]], i % 3 ? ink : '#1a0f19', '#f6f1e7', 4);
                    for (let v = top + 16; v < 880; v += 20) for (let u = x + 7; u < x + w - 9; u += 12) {
                        const s = noise(u * 7 + v);
                        if (s < .22) rect(u, v, 6, 10, s < .07 ? red : '#f6f1e7cc');
                    }
                    if (i % 7 === 3) { line([[x + w / 2, top], [x + w / 2, top - 60]], ink, 3); rect(x + w / 2 - 2, top - 64, 4, 4, red); }
                }
                // The thief's own roof: a big trimmed block in the middle distance.
                paper([[880, 642], [1250, 636], [1262, 900], [868, 900]], ink, paperWhite, 6);
                for (let i = 0; i < 6; i++) rect(900 + i * 58, 676, 34, 3, '#ffffff22');
                paper([[1180, 600], [1222, 600], [1222, 640], [1180, 640]], '#20131c', paperWhite, 4);
            }
            const plate = layer('phantom', 1440, 900, night);
            if (plate) g.drawImage(plate, 0, 0); else night();
            const roofs = layer('phantom-city', 1440, 900, city);
            // Two searchlights rake the sky; the beat throws them wider.
            g.save(); g.globalCompositeOperation = 'lighter';
            for (const [x0, ph] of [[760, 0], [1380, 2.2]]) {
                const ang = -1.57 + .5 * Math.sin(t * .35 + ph), w = .05 + bass * .04;
                const beam = g.createLinearGradient(x0, 900, x0 + Math.cos(ang) * 900, 900 + Math.sin(ang) * 900);
                beam.addColorStop(0, rgba(paperWhite, .22 + bass * .2)); beam.addColorStop(1, rgba(paperWhite, 0));
                path([[x0, 900], [x0 + Math.cos(ang - w) * 1100, 900 + Math.sin(ang - w) * 1100], [x0 + Math.cos(ang + w) * 1100, 900 + Math.sin(ang + w) * 1100]], beam);
            }
            g.restore();
            if (roofs) g.drawImage(roofs, 0, 0); else city();
            // Spinning cut-out stars kick on every beat.
            const kick = Math.max(0, 1 - (beats % 1) * 3);
            for (let i = 0; i < 8; i++) {
                const x = 660 + noise(i + 30) * 740, y = 70 + noise(i + 31) * 420, r = 16 + noise(i + 32) * 34;
                const s = 1 + (i % 2 ? kick : 0) * (.12 + bass * .3);
                transformed(x, y + Math.sin(t * 1.3 + i) * 6, t * (i % 2 ? .4 : -.3) + i, s, () => {
                    star(7, 9, r, '#00000080'); star(0, 0, r + 5, i % 3 === 1 ? ink : paperWhite);
                    star(0, 0, r, [red, ink, c][i % 3]);
                });
            }
            // The thief: own design. Hood with a back peak, angular red eye-band, long coat.
            const wind = Math.sin(t * 2.4), sway = bass * 10;
            transformed(1066, 640, 0, 1, () => {
                const w1 = 26 * wind + 30 * air, w2 = 14 * Math.sin(t * 3.1 + 1);
                g.lineJoin = 'round';
                g.beginPath(); g.moveTo(6, -262);
                g.bezierCurveTo(90, -300 + w2, 150, -230 + w1, 250 + w1, -300 + w2 * 2);
                g.bezierCurveTo(170, -210 + w1, 90, -270, 14, -238);
                g.fillStyle = paperWhite; g.fill(); g.strokeStyle = paperWhite; g.lineWidth = 8; g.stroke();
                g.fillStyle = red; g.fill();
                const tail = [[-46, -276], [46, -276], [72, -190], [152 + w1, -40 + w2], [98 + w1 * .7, -20], [42, -96], [-32, -96], [-98 - w1 * .2, -24], [-122 - w1 * .3, -48], [-72, -190]];
                paper(tail, ink);
                path([[72, -190], [152 + w1, -40 + w2], [98 + w1 * .7, -20], [48, -104]], red);
                paper([[-86, 0], [-40, 0], [-42, -14], [-76, -18]], ink, paperWhite, 6);
                paper([[46, 0], [96, 0], [88, -16], [52, -18]], ink, paperWhite, 6);
                paper([[-76, -16], [-44, -14], [-8, -150], [-40, -158]], ink, paperWhite, 6);
                paper([[52, -16], [86, -16], [34, -152], [2, -152]], ink, paperWhite, 6);
                paper([[-48, -276], [48, -276], [38, -204], [28, -150], [-30, -150], [-40, -204]], ink, paperWhite, 6);
                line([[-34, -270], [-22, -152]], red, 4); line([[34, -270], [24, -152]], '#3a2230', 3);
                rect(-31, -164, 62, 11, red); rect(-6, -166, 12, 15, paperWhite);
                // The far arm rests on the hip; the near one holds the take up to the moon.
                line([[-42, -262], [-80, -204], [-48, -162]], paperWhite, 30); line([[-42, -262], [-80, -204], [-48, -162]], ink, 21);
                const lift = -sway - 6 * kick;
                line([[40, -264], [96, -322 + lift], [112, -398 + lift]], paperWhite, 30);
                line([[40, -264], [96, -322 + lift], [112, -398 + lift]], ink, 21);
                for (const sd of [-1, 1]) path([[sd * 44, -270], [sd * 36, -306], [sd * 12, -282]], ink, paperWhite, 4);
                paper([[-36, -290], [-32, -332], [-4, -354], [30, -342], [42, -304], [30, -276], [-30, -276]], ink, paperWhite, 7);
                path([[-32, -332], [-54, -298], [-48, -268], [-30, -282]], ink, paperWhite, 4);
                path([[-34, -316], [46, -324], [40, -300], [-30, -298]], red);
                path([[-14, -314], [6, -316], [2, -308], [-12, -306]], paperWhite);
                path([[18, -317], [36, -319], [32, -310], [17, -309]], paperWhite);
                transformed(112, -426 + lift, .3 * Math.sin(t * 1.7), 1 + air * .15, () => {
                    paper([[0, -34], [26, -10], [0, 36], [-26, -10]], paperWhite, ink, 5);
                    path([[0, -34], [26, -10], [0, -6]], c); path([[-26, -10], [0, -6], [0, 36]], red);
                });
            });
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(1178, -426 + 640 - sway - 6 * kick, 90 + bass * 90, c, .3 + bass * .4);
            g.restore();
            // Beat slashes: every two beats a blade of white and red cuts across the frame.
            const cut = Math.floor(beats / 2), age = (beats / 2 - cut) * 2 * beatLen;
            const fade = Math.max(0, 1 - age / .42) * (.45 + .55 * bass);
            if (fade > 0) {
                const y0 = 80 + noise(cut) * 520, slope = .32 + noise(cut + 1) * .2, reach = Math.min(1, age / .12);
                const x0 = 500, x1 = 500 + 960 * reach, th = 24 + bass * 36;
                path([[x0, y0 + 40], [x1, y0 + 40 - (x1 - x0) * slope], [x1, y0 + 40 - (x1 - x0) * slope + th * .5], [x0, y0 + 40 + th * .5]], rgba(ink, fade));
                path([[x0, y0], [x1, y0 - (x1 - x0) * slope], [x1, y0 - (x1 - x0) * slope + th], [x0, y0 + th]], rgba(paperWhite, fade));
                path([[x0, y0 + th], [x1, y0 - (x1 - x0) * slope + th], [x1, y0 - (x1 - x0) * slope + th + 6], [x0, y0 + th + 6]], rgba(red, fade));
            }
            // Ransom-note lettering in my own words: every letter cut from a different page.
            const fonts = ['Impact', 'Georgia', 'Times New Roman', 'Arial Black', 'Courier New', 'Arial'];
            [['WE TOOK', 942, 760, 58], ['THE EVENING', 942, 846, 50]].forEach(([word, cx, cy, size], row) => {
                const step = size * .98, x0 = cx - (word.length - 1.5) * step / 2;
                [...word].forEach((ch, i) => {
                    if (ch === ' ') return;
                    const gap = i > word.indexOf(' ') && word.includes(' ') ? -step * .5 : 0;
                    const k = row * 20 + i, hop = (Math.floor(beats) % word.length === i ? kick : 0) * (6 + 14 * bass);
                    const bg = [paperWhite, red, '#f2e2b8', c][Math.floor(noise(k) * 4)];
                    const fg = bg === red ? paperWhite : ink;
                    transformed(x0 + i * step + gap, cy - hop, (noise(k + 5) - .5) * .32, 1, () => {
                        const w = size * (.78 + noise(k + 2) * .22), h = size * (1.02 + noise(k + 3) * .2);
                        rect(-w / 2 + 5, -h / 2 + 6, w, h, '#00000099'); rect(-w / 2, -h / 2, w, h, bg);
                        g.textBaseline = 'middle';
                        text(ch, 0, 2, size * (.74 + noise(k + 4) * .18), fg, fonts[Math.floor(noise(k + 6) * fonts.length)], 'center');
                        g.textBaseline = 'alphabetic';
                    });
                });
            });
        },
        portal() {
            const ink = '#122333', doors = [[735, '#15fbc2'], [1155, '#ff389b']];
            const pool = (x, y, w, h, color, power) => transformed(x, y, 0, 1, () => {
                g.scale(1, h / w); glow(0, 0, w, color, power);
            });
            // One vanishing point for the service galleries, ceiling rails and polished floor.
            function lab() {
                const project = (x, y, z) => [945 + (x - 945) * z, 350 + (y - 350) * z];
                gradient(0, 0, 1440, 592, '#405565', '#e1f3ff');
                gradient(0, 592, 1440, 308, '#c7dce4', '#405266');
                for (const side of [-1, 1]) {
                    const edge = 945 + side * 420;
                    path([[edge, 110], project(edge, 110, 3), project(edge, 592, 3), [edge, 592]], '#8b9daa');
                    for (let y = 110; y <= 590; y += 120) line([[edge, y], project(edge, y, 3)], '#425569', 3);
                    for (const z of [1.03, 1.24, 1.56, 2.09]) {
                        line([project(edge, 110, z), project(edge, 592, z)], '#485767', 4);
                        line([project(edge, 126, z), project(edge, 576, z)], c, 2);
                    }
                    for (const d of [98, 322]) {
                        const x = 945 + side * d;
                        for (const y of [110, 592]) {
                            const strip = [project(x - 31, y, 1), project(x + 31, y, 1), project(x + 31, y, 2.4), project(x - 31, y, 2.4)];
                            path(strip, y === 110 ? ink : '#ffffff24');
                            if (y === 110) {
                                path([project(x - 21, y, 1.03), project(x + 21, y, 1.03), project(x + 21, y, 2), project(x - 21, y, 2)], '#fff');
                                glow(x, 67, 129, c, .62);
                            }
                        }
                    }
                }
                for (let i = -8; i <= 8; i++) line([project(945 + i * 140, 592, 1), project(945 + i * 140, 592, 2.4)], '#1b364e88', 2);
                for (const z of [1, 1.15, 1.36, 1.67, 2.16]) {
                    const y = project(0, 592, z)[1];
                    rect(0, y, 1440, 2, '#2f4058aa'); rect(0, y + 2, 1440, 1, '#ffffff77');
                }
                rect(520, 96, 850, 496, ink);
                for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
                    const x = 525 + i * 140, y = 110 + 118 * j;
                    gradient(x, y, 138, 116, '#ffffff', '#c0d0da');
                    rect(x, y, 138, 2, c);
                    for (const u of [7, 131]) for (const v of [7, 109]) ellipse(x + u, y + v, 1.6, 1.6, '#697d8b');
                }
                gradient(525, 110, 840, 470, '#30445400', '#23374865');
                for (const x of [535, 1345]) {
                    rect(x, 124, 10, 439, ink); rect(x + 2, 136, 6, 413, '#fff');
                    pool(x, 315, 84, 331, c, .7);
                }
                // One-way glass, empty consoles and a backlit enamel bay marker.
                rect(808, 118, 274, 105, '#6c8493'); rect(815, 123, 260, 93, ink);
                gradient(822, 131, 246, 76, '#0a1827', '#3e708a');
                for (let i = 0; i < 3; i++) {
                    const x = 827 + i * 83;
                    rect(x, 135, 67, 4, c); rect(x + 19, 181, 39, 28, ink);
                    rect(x + 23, 185, 30, 3, a); rect(x + 68, 130, 6, 79, ink);
                    path([[x, 131], [x + 41, 131], [x + 68, 207], [x + 37, 207]], '#e1faff17');
                }
                rect(884, 253, 124, 148, '#4b6171'); rect(884, 248, 122, 145, ink);
                rect(893, 257, 104, 25, a); text('BAY', 945, 276, 18, ink, 'monospace', 'center');
                text('00', 945, 358, 84, '#f8ffff', 'Arial', 'center');
                for (let i = 0; i < 16; i++) rect(894 + 6 * i, 372, 3, 9, i < 3 ? b : '#718596');
                for (let i = 0; i < 4; i++) rect(894, 515 + 10 * i, 102, 5, '#374c56');
                for (const [x, color] of doors) {
                    pool(x, 385, 228, 335, color, .69);
                    pool(x, 606, 228, 114, color, .66);
                    pool(x, 578, 178, 14, '#efffff', .94);
                }
            }
            const gate = [[-98,-129],[-52,-179],[52,-179],[98,-129],[98,134],[58,178],[-58,178],[-98,134]];
            function view(i, depth) {
                const color = doors[i][1], other = doors[1 - i][1];
                path(gate, ink, ink, 27); path(gate, null, color, 18); path(gate, null, '#ffffff', 6);
                if (!depth) return;
                g.save(); g.clip();
                // Through each opening the opposite jamb repeats, successively further away.
                gradient(-100, -180, 200, 360, '#041425', '#68818d');
                for (const s of [-1, 1]) {
                    for (let y = -3; y <= 3; y++) line([[0,-40],[s * 145, -40 + y * 74]], '#142338', 3);
                    for (const w of [55, 77, 114]) {
                        line([[s*w,-145],[s*w,120]], '#102635', 4);
                        line([[s*w,-125],[s*w,89]], rgba(other, .55), 2);
                    }
                    line([[s*28,-100],[s*68,-186]], c, 6);
                    line([[s*28,57],[s*82,180]], other, 4);
                }
                for (const y of [69, 89, 120, 165]) rect(-101, y, 202, 3, '#152337');
                pool(0, 76, 111, 126, other, .75);
                transformed(0, -19, 0, .49, () => view(1 - i, depth - 1));
                path(gate, null, rgba(color, .35), 19); g.restore();
            }
            function room() {
                lab();
                for (const [i, [x]] of doors.entries()) {
                    transformed(x, 802, 0, 1, () => {
                        g.scale(1, -1); g.globalAlpha = .21; view(i, 1);
                    });
                    transformed(x, 382, 0, 1, () => view(i, 3));
                }
                for (let i = 0; i < 650; i++) rect(noise(i) * 1440, 600 + noise(i + 31) * 300, 3 + noise(i + 10) * 52, 1, '#d9fbff30');
                gradient(0, 683, 1440, 217, '#15243900', '#101e32bc');
                gradient(0, 0, 712, 900, '#071425e0', '#0c263600', true);
                // An unmarked ribbed transport trunk, two latches and stamped handles.
                pool(664, 709, 228, 55, ink, .93);
                path([[519,586],[596,554],[803,554],[767,586]], '#b6ccd5', ink, 4);
                path([[767,586],[803,554],[803,657],[767,713]], '#334458', ink, 4);
                gradient(519, 586, 248, 127, '#718291', '#263347');
                for (const y of [587, 613, 701]) {
                    rect(519, y, 248, 9, ink); rect(519, y, 248, 3, '#bad7e1');
                    line([[767,y],[803,554 + (y - 587) * .84]], '#68d6bc', 4);
                }
                for (let i = 0; i < 7; i++) {
                    const x = 541 + 32 * i;
                    rect(x, 634, 11, 56, '#1a2a3b'); rect(x, 634, 3, 56, '#8ca2ae');
                    line([[x,578],[x + 55 - i * 5, 561]], '#67798b', 5);
                }
                for (const x of [558, 704]) {
                    rect(x, 601, 24, 41, ink); gradient(x + 3, 604, 18, 28, c, '#526375'); rect(x + 6, 627, 12, 3, ink);
                }
                path([[772,621],[797,597],[797,619],[772,648]], ink);
                line([[522,585],[767,585],[803,554]], doors[0][1], 3);
                pool(1009, 764, 209, 47, '#071423', .98);
                g.beginPath(); g.moveTo(1085,742); g.bezierCurveTo(1261,708,1350,747,1227,782);
                g.bezierCurveTo(1091,823,1262,859,1490,791); g.lineWidth = 6; g.strokeStyle = ink; g.stroke();
            }
            const plate = layer('portal', 1440, 900, room);
            if (plate) g.drawImage(plate, 0, 0); else room();
            g.save(); g.globalCompositeOperation = 'lighter';
            for (const [i, [x, color]] of doors.entries()) {
                pool(x, 608, 159 + bass * 60, 54 + bass * 61, color, .21 + bass * .49);
                transformed(x, 382, 0, 1, () => {
                    for (const side of [-1, 1]) pool(side * 94, 0, 51 + bass * 36, 255, color, .33 + .59 * bass);
                    for (let j = 0; j < 4; j++) {
                        const phase = (j + t) % 4 / 4, u = i ? 1 - phase : phase;
                        transformed(0, -19 * u, 0, 1.16 - u * .66, () => path(gate, null, rgba(color, Math.sin(u * Math.PI) * (.4 + bass * .6)), 3));
                    }
                    for (let j = 0; j < 39; j++) {
                        const p = (noise(j) + t * .54) % 1, u = (j % 2 ? 1 : -1) * (99 + p * noise(j + 17) * 67);
                        const v = noise(j + 3) * 257 - 116 - p * 68;
                        rect(u, v, 3, 2 + 12 * air, rgba(color, 1 - p));
                    }
                });
            }
            // The same transmission comes back out of the far end, tail and all.
            for (let j = 21; j >= 0; j--) {
                const p = (at * .38 + 1.27 - j * .009) % 1, arc = Math.sin(p * Math.PI);
                const x = 1155 - 420 * p, y = 350 + 130 * arc, r = arc * (13 + bass * 10) * (1 - j / 22);
                const color = doors[p < .5 ? 1 : 0][1];
                if (j === 0) {
                    glow(x, y, 23 + r * 3, color, arc);
                    pool(x, 694, 110, 23, color, arc * .43);
                }
                ellipse(x, y, r, r, rgba(j < 3 ? '#ffffff' : color, .9 - j * .04));
            }
            g.restore();
            // A tall teal pocket transistor: chrome whip, perforated speaker, slide-rule tuner.
            transformed(1000, 761, .013 * Math.sin(t * 6) * bass, 1, () => {
                const body = (x, y, w, h, r, color) => {
                    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = color; g.fill();
                };
                ellipse(10, 2, 92, 13, '#07142399');
                // Telescoping chrome antenna, three sections, ball tip.
                for (const [x0, y0, x1, y1, w] of [[-34, -214, -72, -262, 7], [-72, -262, -110, -300, 5], [-110, -300, -150, -336, 3]]) {
                    line([[x0, y0], [x1, y1]], ink, w + 3); line([[x0, y0], [x1, y1]], '#dfeef4', w);
                    line([[x0 + 1, y0], [x1 + 1, y1]], '#7f97a6', 1);
                }
                ellipse(-150, -338, 6, 6, '#eef8fb', ink, 2);
                for (let i = 0; i < 3; i++) {
                    const p = (i + t * 2) % 3 / 3;
                    ellipse(-150, -338, 9 + p * 68, 9 + p * 68, null, rgba('#ffffff', (1 - p) * (.58 + air * .42)), 3 + bass * 3);
                }
                // Side face for depth, then the front shell.
                path([[56, -206], [72, -216], [72, -12], [56, 0]], '#08514f');
                path([[-56, -206], [-40, -216], [72, -216], [56, -206]], '#3fd9c6');
                body(-58, -208, 116, 210, 16, ink);
                const shell = g.createLinearGradient(-56, 0, 56, 0);
                shell.addColorStop(0, '#0d7c76'); shell.addColorStop(.3, '#2cc7b5'); shell.addColorStop(.75, '#16a198'); shell.addColorStop(1, '#0a5f5c');
                body(-55, -205, 110, 204, 14, shell);
                rect(-55, -132, 110, 5, '#cfe3ea'); rect(-55, -132, 110, 1.5, '#ffffff');
                // Slide-rule tuner window and a needle that drifts with the clock.
                body(-44, -192, 88, 48, 6, '#0b1d2a');
                for (let i = 0; i < 17; i++) rect(-38 + i * 4.6, -180, 1.2, i % 4 ? 6 : 11, '#9fe8de');
                text('FM', -38, -152, 10, '#9fe8de', 'monospace');
                const needle = -30 + 60 * (.5 + .5 * Math.sin(t * .23));
                rect(needle, -188, 2.5, 40, b);
                // Live level meter under the tuner.
                for (let j = 0; j < 10; j++) rect(-40 + 8 * j, -122, 5, 7, j < 2 + (bass * 8 + 1) * (.5 + .5 * Math.sin(t * 8 + j)) ? (j < 7 ? b : c) : '#0a4b48');
                // Perforated speaker grid.
                body(-44, -106, 88, 92, 10, '#0a5c58');
                for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
                    const px = -36 + x * 9 + (y % 2) * 4.5, py = -98 + y * 9.4;
                    if (px < 38) ellipse(px, py, 2.4, 2.4, '#032b2a');
                }
                ellipse(0, -60, 44, 44, null, rgba('#d8fff8', .12 + bass * .35), 2);
                // Knurled volume wheel on the side and a wrist strap.
                for (let i = 0; i < 7; i++) rect(70, -170 + i * 6, 6, 3, i % 2 ? '#d4e4ea' : '#6d8590');
                g.beginPath(); g.moveTo(52, -10); g.bezierCurveTo(98, 6, 132, -6, 118, 14);
                g.strokeStyle = ink; g.lineWidth = 4; g.stroke();
                glow(0, -60, 70, b, .12 + .5 * bass);
            });
            text('RADIO ACTIVE', 1000, 818, 19, c, 'monospace', 'center');
        },
        winter() {
            const night = '#091927', ice = '#a4cdd7', fire = '#ff6d31';
            const haze = (x, y, w, h, color, power) => transformed(x, y, 0, 1, () => {
                g.scale(1, h / w); glow(0, 0, w, color, power);
            });
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            function pine(x, foot, height) {
                transformed(x, foot - height, 0, height / 330, () => {
                    path([[0,0],[8,330],[-8,330]], night);
                    for (let i = 0; i < 23; i++) for (const s of [-1,1]) {
                        const seed = x + i * s, y = 7 + 11 * i + noise(seed) * 9;
                        const w = s * (8 + y * .33) * (.49 + noise(seed + 18) * .59), h = 20 + noise(seed + 7) * 33;
                        const edge = [[0,y],[w*.38,y+h*.48],[w*.31,y+h*.32],[w*.72,y+h*.82],[w*.67,y+h*.6],[w,y+h]];
                        path([...edge,[w*.69,y+h-3],[w*.79,y+h+9],[w*.43,y+h],[w*.49,y+h+12],[0,y+h-3]], night);
                        for (let k = 1; k <= 14; k++) {
                            const p = k / 14, u = p * w, v = y + h * p, len = 6 + noise(seed * 17 + k) * 17;
                            path([[u,v-3],[u+s*len*.38,v+len],[u-s*6,v+3]], night);
                            if (i % 3) line([[u,v],[u+s*6,v+len*.48]], '#77a9bf', 2.5);
                        }
                        if (i % 3 !== 2) {
                            path([...edge,[w*.66,y+h],[w*.39,y+h*.72],[w*.21,y+h*.87],[0,y+14]], s === 1 ? '#548096' : '#31576d');
                            line(edge, rgba(ice, .64), 2.7);
                        }
                    }
                });
            }
            function tower() {
                const iron = '#162735';
                for (let j = 0; j < 3; j++) {
                    const w = 49 + j * 9, y = 282 + j * 74;
                    for (const s of [-1,1]) {
                        line([[s*w,y],[-s*(w+9),y+74]], iron, 3);
                        line([[s*w,y],[s*(w+9),y+74]], iron, 8);
                    }
                    rect(-w, y, w*2, 5, iron);
                }
                rect(-6, 293, 12, 213, iron);
                path([[-78,201],[78,201],[75,274],[31,310],[-32,310],[-75,274]], iron);
                gradient(-74, 198, 149, 71, '#314359', '#10202e', true);
                for (let j = -3; j < 4; j++) rect(j * 21, 206, 2, 60, '#65829944');
                path([[-89,204],[0,157],[89,204]], iron); line([[-85,200],[0,157],[83,199]], ice, 5);
                rect(-3, 130, 6, 34, iron); rect(-91, 269, 182, 7, iron);
                rect(-91, 265, 182, 4, ice); rect(-90, 247, 180, 3, iron);
                for (let j = -6; j <= 6; j++) rect(j * 15, 247, 2, 21, iron);
                for (const x of [83,94]) rect(x, 271, 3, 212, iron);
                for (let j = 0; j < 19; j++) rect(83, 277 + 11*j, 12, 2, iron);
                line([[73,278],[33,311],[9,311]], '#fb9a62', 2);
            }
            function trailer() {
                for (const x of [65,108]) ellipse(x, -13, 19, 19, night, '#536878', 5);
                rect(0, -122, 254, 98, '#304451');
                gradient(3, -135, 248, 105, '#70909e', '#203042');
                for (let j = 0; j < 15; j++) rect(3, -130 + j * 7, 248, 2, '#12233266');
                rect(0, -73, 254, 9, '#813f3d'); rect(0, -64, 254, 2, b);
                rect(178,-125,47,100,night); rect(182,-122,39,94,'#446071');
                rect(215,-69,5,5,ice); rect(168,-26,65,9,ice); rect(164,-17,75,9,night);
                for (const x of [19,99,188]) {
                    const w = x === 188 ? 27 : 61;
                    rect(x-4,-115,w+8,44,night); gradient(x,-111,w,36,'#e0804b', x === 99 ? '#ffdc8b' : '#64545a');
                    rect(x+w*.5,-111,4,36,night); rect(x,-98,w,3,night);
                    glow(x+w*.5,-92,66,c,x === 99 ? .39 : .11);
                }
                rect(54,-158,31,23,night); rect(62,-179,6,27,night); rect(39,-176,52,3,night);
                ellipse(180,-137,33,16,'#233246');
                rect(-5,-142,264,10,night); rect(-6,-150,266,13,ice);
                for (let i = 0; i < 13; i++) ellipse(5 + 20*i,-148,18,4 + noise(i) * 9,ice);
                for (let i = 0; i < 28; i++) {
                    const x = noise(i+4)*250;
                    path([[x,-141],[x+5,-141],[x+1,-132+noise(i)*19]], '#9ebccc');
                }
            }
            function town() {
                gradient(0,0,1440,410,'#081425','#528797');
                gradient(0,330,1440,216,'#aabfb400','#ed7950');
                glow(928,437,383,fire,.9); haze(897,422,481,117,'#ffcf7d',.86);
                for (let j = 0; j < 300; j++) {
                    const x = noise(j) * 1490, y = 22 + noise(j+33) * 269 + 44 * Math.cos(x*.012);
                    const r = 50 + 155 * noise(j+12);
                    haze(x,y+25,r,r*.45,y > 253 ? '#fa8c65' : a,.21);
                    haze(x,y,r,r*.49,'#10233a',.74);
                }
                for (let j = 0; j < 3; j++) {
                    const edge = [];
                    for (let i = 0; i <= 180; i++) {
                        const x = i*8, rim = Math.min(1, Math.abs(x-887)/514);
                        edge.push([x,425 + j*37 - rim*(115 + 49*Math.sin(x*.021+j)) - noise(i+j)*23]);
                    }
                    path([...edge,[1440,600],[0,600]], ['#40556a','#264357','#192f43'][j]);
                    haze(867,450+j*32,484,114,'#ff975a',.62-j*.13);
                }
                transformed(787,0,0,1,tower);
                for (let i = 0; i < 146; i++) {
                    const x = i*10, h = 24 + noise(i)*83 + Math.min(121,Math.abs(x-883)*.24);
                    path([[x-16,521],[x,521-h],[x+17,521]], '#172b3e');
                }
                gradient(0,391,1440,153,'#60bfdf00','#6a93a4');
                // Receding tyre ruts in blue slush. The plough never came back.
                gradient(0,520,1440,380,'#abc3c9','#17344e');
                const road = (u, side) => [868 - 344*u*u + side*(24*u+342*u*u), 520 + u*382];
                for (const d of [1,.84,.46,.37,.28]) {
                    const edge = Array.from({length:61}, (_,j) => road(j/60, d));
                    const back = Array.from({length:61}, (_,j) => road(1-j/60,-d));
                    path([...edge,...back], d === .84 || d === .37 ? '#a9d9dd42' : '#12314a66');
                }
                for (let i = 0; i < 1400; i++) {
                    const u = noise(i), [x,y] = road(u, (noise(i+9)-.5)*2.3);
                    rect(x,y,4+noise(i+21)*58*u,1+u*2,i%3 ? '#b9e4ee35' : '#14263959');
                }
                for (const [x,h] of [[567,313],[690,205],[994,172],[1176,211],[1318,295]]) pine(x,552,h);
                for (const [x,y,s] of [[732,546,.4],[914,558,.47],[619,580,.65],[1090,586,.91],[386,654,1.17]]) {
                    haze(x + 109*s, y, 194*s, 32*s, night, .84);
                    transformed(x,y,0,s,trailer);
                }
                haze(858,532,359,76,b,.3);
                for (let i = 0; i < 3; i++) {
                    g.beginPath(); g.moveTo(90, -61 + i*26); g.quadraticCurveTo(690,490+i*14,1244,197 + i*27);
                    g.lineWidth = i ? 2 : 4; g.strokeStyle = '#0d1d2b'; g.stroke();
                }
                for (let i = 0; i < 25; i++) {
                    const u = (i+7)/32, x = 90 + 1200*u - 46*u*u, y = -9 + 1054*u - 794*u*u;
                    rect(x,y,3,10,night); ellipse(x+1,y+11,3.5,6,i%4 ? c : a); glow(x,y+12,19, i%4 ? fire : a,.56);
                }
                pine(365,749,723); pine(1400,676,619);
                for (let j = 0; j < 3; j++) {
                    const x = 1246 + 5*j;
                    rect(x,145,6,594,j ? night : '#a18c68');
                }
                line([[1256,240],[1201,158],[1109,136],[1062,164],[1062,197]], night, 14);
                line([[1256,205],[1203,157],[1113,134]], '#89adc0', 4);
                path([[1011,209],[1027,183],[1079,181],[1113,209]], night);
                ellipse(1062,212,49,11,night); ellipse(1062,215,33,7,b);
                path([[1014,198],[1029,177],[1051,173],[1079,176],[1098,189],[1037,187]], ice);
                for (let j = 0; j < 3; j++) {
                    const edge = [];
                    for (let i = 0; i <= 80; i++) {
                        const x = i*18, dx = Math.abs(x - 667);
                        edge.push([x,817 + j*85 - Math.min(222,dx*.51) + 22*Math.sin(x*.014+j*2) - noise(i+j)*6]);
                    }
                    const snow = g.createLinearGradient(0,570+j*82,0,851+j*52);
                    snow.addColorStop(0,['#8cbaca','#4c778f','#30536b'][j]); snow.addColorStop(1,'#0f243b');
                    path([...edge,[1440,990],[0,990]],snow); line(edge,'#b3ddea88',4);
                }
                // The optimistic end of the road. Most of the posts are under the drift.
                transformed(1076,613,-.092,1,() => {
                    for (const x of [-126,117]) { rect(x,57,19,127,night); rect(x,58,5,123,'#466076'); }
                    rect(-183,-100,366,197,night); rect(-179,-101,358,185,b);
                    gradient(-171,-93,342,169,'#20525b','#092631');
                    text('WELCOME TO',0,-52,23,b,'Arial','center');
                    g.font = '900 65px Impact, Arial'; g.fillStyle = '#ffe09a'; g.fillText('THAWLESS',0,15,311);
                    text('POPULATION:  ?_',0,55,20,b,'monospace','center');
                    for (let j = 0; j < 380; j++) rect(noise(j)*355-178,noise(j+21)*182-99,1+noise(j+8)*7,2,'#152b36a1');
                    for (let i = 0; i < 25; i++) {
                        const x = i*15-180;
                        ellipse(x,-104,17,9+noise(i)*11,'#bbcfd1');
                        if (Math.abs(x)>128) path([[x-8,-101],[x+4,-101],[x,-78+noise(i)*35]],ice);
                    }
                });
                for (let j = 0; j < 33; j++) {
                    const x = 1267 + noise(j+65)*167, h = 42 + noise(j)*105, lean = 95*noise(j+3)-50;
                    line([[x,756],[x+lean*.2,706],[x+lean,752-h]], night, 3);
                    line([[x+lean*.2,706],[x+lean*.7+23,684]], '#324357', 2);
                }
                const bank = Array.from({length:91}, (_,j) => [j*16,806-138*Math.cos((j*16-1240)*.006) - noise(j)*4]);
                const snow = g.createLinearGradient(0,710,0,900); snow.addColorStop(0,'#789db1'); snow.addColorStop(1,night);
                path([...bank,[1440,960],[0,960]], snow); line(bank,ice,4);
                gradient(0,774,1440,126,'#05112300','#06131fbb');
                for (let j = 0; j < 3800; j++) rect(noise(j)*1440,noise(j+20)*900,1.7,1.5,j%2 ? '#ecfafa25' : '#07142540');
            }
            const street = layer('winter', 1440, 900, town);
            if (street) g.drawImage(street,0,0); else town();
            const flicker = noise(Math.floor(t*24)), fault = Math.sin(t*1.9) > .9 && flicker < .57;
            const light = fault ? .09 : .57 + bass*.34 + flicker*.09;
            g.save(); g.globalCompositeOperation = 'lighter';
            haze(893,407,329,97,fire,.08 + bass*.29);
            const beacon = Math.max(0, Math.cos(t*3)) ** 8;
            ellipse(787,130,5,5,fire); glow(787,130,11+beacon*48,'#ff2e18',beacon);
            const beam = g.createLinearGradient(0,215,0,737);
            beam.addColorStop(0,rgba(c,light*.6)); beam.addColorStop(1,rgba(c,0));
            path([[1027,215],[1095,215],[1344,737],[781,737]],beam);
            glow(1062,215,169+85*bass,'#ff923b',light*.75); glow(1062,215,63,c,light);
            haze(1062,218,122,8,b,light); haze(1058,700,283,127,c,light*.23);
            for (let i = 0; i < 6; i++) {
                const x = (t*(71+11*i)+noise(i)*2200)%2200-380;
                haze(x,523+noise(i+25)*101,363,34,a,.08+.1*air);
            }
            g.restore();
            const flurry = layer('winter-ash', 480, 450, () => {
                for (let i = 0; i < 135; i++) {
                    const r = 1 + noise(i) * 1.5;
                    ellipse(480*noise(i+9),450*noise(i+81),r,r,'#dffeff8a');
                }
            });
            if (flurry) {
                const dx = (t*23 + 20*Math.sin(t))%480, dy = t*52%450;
                for (let x = dx-480; x < 1440; x += 480) for (let y = dy-450; y < 900; y += 450) g.drawImage(flurry,x,y);
            }
            for (let i = 0; i < 214; i++) {
                const z = noise(i+31), y = (noise(i+6)*965+t*(41+z*157))%965-38;
                const x = (noise(i)*1590+t*(31+z*63))%1590-72 + 24*Math.sin(i+t*1.7);
                const r = .8 + z**4*4.1, lit = y > 210 && Math.abs(x-1062) < 31+(y-210)*.47;
                ellipse(x,y,r,r*(1+air),rgba(lit ? '#ffe4a1' : i%7 ? '#deffff' : night,.26 + z*.4 + air*.26));
                if (lit && z>.72) glow(x,y,r*5,c,light*.48);
            }
        },
        sun() {
            const ink = '#421525', wine = '#88152a', red = '#db211d', paper = '#fff0be';
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            // The first ten seconds pull the disc into register with the print.
            const dawn = 1 - Math.min(1, at / 10), y = 279 + 137 * dawn ** 2 + 11 * Math.cos(.52 * t);
            const chorus = Math.max(0, Math.min(1, (at - 116) / 2, (148 - at) / 3));
            gradient(0, 0, 1440, 580, '#ef8636', b);
            transformed(979, y, t * .046, 1, () => {
                for (let j = 0; j < 27; j++) transformed(0, 0, j * TAU / 27, 1, () => {
                    path([[0,0],[1160,-39],[1160,87 + bass * 42]], c);
                    path([[0,0],[1160,-64],[1160,-43]], b);
                    path([[164,0],[1160,13],[1160,36]], '#fffbd2');
                });
            });
            glow(979, y, 413 + bass * 140, paper, .42 + bass * .44);
            function disc() {
                ellipse(226,226,216,216,paper,red,4);
                ellipse(226,226,206,206,red); g.clip();
                gradient(20,20,412,412,'#bd0f26',a);
                for (let j = 0; j < 38; j++) {
                    const v = 194 + j * 6.5;
                    rect(0,v,451,1 + 4 * (j/38)**3,'#ff962963');
                }
                for (let i = 0; i < 950; i++) rect(noise(i)*452,noise(i+11)*452,noise(i+9)**4*32+1,2,'#ffce632c');
            }
            const solar = layer('sun-disc', 452, 452, disc);
            transformed(979,y,0,1 + .055*bass + .05*chorus, () => {
                if (solar) g.drawImage(solar,-226,-226); else transformed(-226,-226,0,1,disc);
            });
            // Flat layers of cloud with long, offset printing-plate tails.
            for (const [x,v,s] of [[568,151,.84],[1136,307,.66],[613,365,.54],[1352,132,.38]]) {
                transformed(x + 48 * Math.sin(t*.27 + v),v,0,s,() => {
                    for (const d of [5,0]) {
                        const color = d ? '#d66a31' : paper;
                        path([[-245,d],[137,d-12],[236,d],[-25,d+8]],color);
                        for (const [u,r] of [[-74,15],[-22,39],[25,22],[77,17]]) ellipse(u,d-6,r*1.56,r,color);
                        rect(-110,d+16,248,4,color);
                    }
                });
            }
            function land() {
                for (let row = 0; row < 4; row++) {
                    const crest = x => 458 + row*54 + Math.cos(x*.008+row*2.8)*39 + Math.sin(x*.019+row)*13 - Math.abs(x-980)*.12;
                    const edge = Array.from({length:145}, (_,j) => [j*10,crest(j*10)]);
                    path([...edge,[1440,900],[0,900]],['#f09037','#d35728','#99272a',ink][row]);
                    line(edge, row ? b : paper, 5);
                    for (let j = 0; j < 146; j++) {
                        const x = j*10, v = crest(x), d = (x-945)*.22 + (row%2 ? 21 : -21);
                        path([[x,v+4],[x+6,v+4],[x+d,v+91]],rgba(c,.53-row*.08));
                    }
                    for (let j = 0; j < 4; j++) line(edge.map(([x,v]) => [x,v+17+j*13]),'#74142966',2);
                }
                for (let i = 0; i < 510; i++) {
                    const x = noise(i) * 1440, v = 630 + 160*noise(i+23) + 38*Math.sin(x*.008);
                    ellipse(x,v,6,6,b); ellipse(x,v,3,3,ink);
                }
            }
            const field = layer('sun-fields',1440,620,() => { g.translate(0,-280); land(); });
            if (field) g.drawImage(field,0,280); else land();
            // The crease and the free edge travel at different speeds. A second colour
            // plate follows the cloth to make the shadow turn with each fold.
            function flag(x, foot, scale, angle) {
                transformed(x,foot,angle,scale,() => {
                    rect(-6,-361,12,403,ink); rect(-5,-360,4,389,b);
                    ellipse(0,-369,10,13,b,ink,4);
                    const wave = t*3.8 + x;
                    const edge = Array.from({length:33}, (_,j) => {
                        const p = j/32, phase = p*7-wave;
                        return [p*208 + 9*Math.sin(phase)*p,-349 + p*(Math.sin(phase)*(23 + air*16)-18)];
                    });
                    const hem = edge.map(([u,v],j) => [u-18*j/32,v+122-18*Math.sin(j/6)*j/32]);
                    const cloth = g.createLinearGradient(0, 0, 212, 0);
                    for (let j = 0; j <= 12; j++) {
                        const shade = Math.cos(j * 7 / 12 - wave);
                        cloth.addColorStop(j / 12, rgba(shade < 0 ? ink : a, Math.abs(shade) * .72));
                    }
                    path([...edge,...hem.slice().reverse()],red,wine,4);
                    g.fillStyle = cloth; g.fill();
                    line(edge,c,4); line(hem.map(([u,v]) => [u,v-8]),'#ff8841',3);
                    path([[3,-341],[67,-322+12*Math.sin(wave)],[3,-332]],'#ffac5b');
                });
            }
            for (const params of [[401,633,.81,-.14],[807,605,.44,-.08],[1074,584,.42,.05],[1192,599,.64,.06],[696,629,.7,-.13],[537,665,1.19,-.13],[1265,631,1.08,.05]]) flag(...params);
            // Each seed head is engraved just once, including both rings of petals.
            function flower() {
                for (let row = 0; row < 2; row++) for (let i = 0; i < 19; i++) {
                    transformed(110,110,(i+row*.5)*TAU/19,1,() => {
                        const len = 85+noise(i+row*20)*20-row*12;
                        g.beginPath(); g.moveTo(0,-32); g.quadraticCurveTo(-27,-68,3,-len);
                        g.quadraticCurveTo(25,-64,0,-32); g.fillStyle = row ? b : '#ee7c1b'; g.fill();
                        g.lineWidth = 2; g.strokeStyle = ink; g.stroke();
                        path([[0,-44],[2,-len+6],[7,-65]],row ? paper : b);
                        path([[-5,-45],[-9,-70],[1,-49]],'#d6511a');
                    });
                }
                ellipse(110,110,48,48,ink,'#ea711c',6);
                for (let i = 1; i < 243; i++) {
                    const r = Math.sqrt(i)*2.9, theta = i*2.4;
                    ellipse(110+Math.cos(theta)*r,110+Math.sin(theta)*r,1.9,2.4,i%3 ? '#ab4821' : b);
                }
            }
            const head = layer('sun-flower',220,220,flower);
            function bloom(x, v, s, live = true) {
                const breeze = .16*Math.sin((live ? t*1.8 : 0)+x*.013) + (live ? air*.17 : 0);
                transformed(x,v+196*s,breeze,s,() => {
                    rect(-7,-201,14,264,ink); rect(-4,-201,3,252,'#b4431f');
                    for (const dir of [-1,1]) {
                        const h = dir === 1 ? -68 : -26;
                        path([[0,h],[dir*31,h-47],[dir*95,h-64],[dir*121,h-56],[dir*74,h-7],[dir*22,h+12]],ink,wine,3);
                        path([[0,h],[dir*46,h-28],[dir*108,h-55],[dir*67,h-27]],'#c94b22');
                    }
                    transformed(0,-196,live ? .25*Math.sin(t+x)+bass*.12 : 0,live ? 1+bass*.06 : 1,() => {
                        g.scale(.83+.15*Math.sin(x),1);
                        if (head) g.drawImage(head,-110,-110); else transformed(-110,-110,0,1,flower);
                    });
                });
            }
            function rowOfFlowers(row) {
                const step = [52,86,142][row];
                for (let i = 0; i < 1500/step; i++) {
                    const x = i*step+24*noise(i+7);
                    bloom(x,634 + row*87 + 68*Math.sin(x*.005+row) + 53*noise(i+5),.31+row*.22+noise(i)*.13,row === 2);
                }
            }
            const beds = layer('sun-beds',1500,390,() => {
                g.translate(30,-510); rowOfFlowers(0); rowOfFlowers(1);
            });
            if (beds) g.drawImage(beds, -30 + 14*Math.sin(t*1.8) + 12*air, 510);
            else { rowOfFlowers(0); rowOfFlowers(1); }
            rowOfFlowers(2);
            // A folded ribbon and hand-set block caps with a three-colour offset.
            transformed(973,596,-.069,1 + bass*.034,() => {
                for (const s of [-1,1]) {
                    const lift = Math.sin(t*3+s)*21;
                    path([[s*192,-46],[s*379,-71+lift],[s*335,6+lift],[s*393,76+lift],[s*173,103]],red,ink,8);
                    path([[s*173,103],[s*263,70],[s*176,39]],ink);
                    line([[s*277,72],[s*372,66+lift]],b,5);
                }
                const lettering = layer('sun-type',560,160,() => transformed(280,80,0,1,print));
                if (lettering) g.drawImage(lettering,-280,-80); else print();
            });
            function print() {
                path([[-269,-76],[270,-76],[263,70],[-263,70]],wine,ink,9);
                rect(-260,-70,520,6,b); rect(-257,56,514,5,b);
                const glyphs = {
                    R: [[0,100],[0,0],[53,0],[66,13],[66,50],[55,59],[70,100],[43,100],[31,65],[24,65],[24,100]],
                    E: [[0,0],[61,0],[61,21],[24,21],[24,39],[54,39],[54,59],[24,59],[24,79],[63,79],[63,100],[0,100]],
                    D: [[0,0],[48,0],[66,15],[66,85],[48,100],[0,100]],
                    S: [[0,13],[13,0],[64,0],[64,21],[24,21],[24,37],[54,40],[66,52],[66,87],[54,100],[0,100],[0,79],[42,79],[42,62],[12,59],[0,47]],
                    U: [[0,0],[24,0],[24,78],[42,78],[42,0],[66,0],[66,87],[53,100],[13,100],[0,87]],
                    N: [[0,100],[0,0],[25,0],[45,51],[43,0],[66,0],[66,100],[43,100],[21,47],[23,100]]
                };
                for (const d of [8,4,0]) for (const [i,ch] of [...'RED SUN'].entries()) {
                    if (ch === ' ') continue;
                    const x = -231 + 75*i - (i>3 ? 55 : 0);
                    transformed(x+d,-56+d,0,1,() => {
                        path(glyphs[ch],d === 8 ? ink : d ? '#e97129' : paper);
                        if (ch === 'R' || ch === 'D') rect(24,21,18,ch === 'R' ? 22 : 58,wine);
                    });
                }
            }
            bloom(569,747,1.35); bloom(1361,759,1.32); bloom(815,855,1.06); bloom(1125,862,1.14);
            for (let i = 0; i < 36; i++) {
                const x = (noise(i)*1570+t*(74+105*noise(i+1)))%1570-65;
                const v = 752 - x*.39 + noise(i+4)*322 + 37*Math.sin(i+t*1.7);
                if (v > 487 && v < 706 && Math.abs(x-973)<262) continue;
                transformed(x,v,t*3+i,.5+air+chorus,() => path([[-16,0],[0,-5],[15,0],[-3,4]],i%2 ? b : paper));
            }
            const screen = layer('sun-print',240,240,() => {
                for (let j = 0; j < 60; j++) for (let k = 0; k < 30; k++) ellipse(2+k*8+j%2*4,2+j*4,1.35,1.35,ink);
                for (let j = 0; j < 3800; j++) rect(noise(j)*240,noise(j+72)*240,1+noise(j+9)**6*7,1.8,j%2 ? ink : paper);
            });
            if (screen) {
                g.save(); g.globalAlpha = .19;
                for (let u = 0; u < 1440; u += 240) for (let v = 0; v < 900; v += 240) g.drawImage(screen,u,v);
                g.restore();
            }
            gradient(0,0,674,900,'#390f24d9','#46182200',true);
        },
        eastern() {
            const ink = '#081922', slate = '#183741', gold = '#ffb664', jade = '#81ffe3';
            const age = at - (at >= 158 ? 158 : 53);
            const wave = age < 0 ? 0 : Math.exp(-age * .72), awake = at >= 53 && (at < 151 || at >= 158);
            const light = .38 + .4 * bass + (awake ? .22 : 0);
            const mist = (x, y, w, h, color, power) => transformed(x, y, 0, 1, () => {
                g.scale(1, h / w); glow(0, 0, w, color, power);
            });
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            // Pale wet washes first. Break up the darker faces with dry, tapering strokes.
            function peaks(row, color, top) {
                const edge = [];
                for (let i = 0; i <= 360; i++) {
                    const x = i * 4, seed = i + row * 463;
                    const d = Math.abs(x - 946), rim = Math.min(1, d / 470);
                    const w = x * .0081 + row * 9 + Math.sin(x * .032) * .22;
                    const y = top + 124 - 132*rim - (68 + 129*rim)*Math.abs(Math.sin(w))**5
                        - 38*Math.sin(x*.036+row) - 15*Math.sin(x*.091) - noise(seed)*17;
                    edge.push([x,y]);
                }
                path([...edge,[1440,582],[0,582]],color);
                for (let i = 1; i < edge.length; i++) {
                    const [x,y] = edge[i], len = 46 + noise(i+52)*200, dx = x < 946 ? -1 : 1;
                    path([[x,y],edge[i-1],[x+dx*len*.36,y+len]],rgba(ink,noise(i)*.25));
                    path([[x,y],[x+3,y+7],[x+dx*len*.2,y+len*.72]],rgba(c,.22));
                    if (row && i % 3) {
                        const h = 5 + noise(x)*24;
                        path([[x-5,y+3],[x,y-h],[x+6,y+9]],color);
                    }
                }
                gradient(0,top-80,1440,221,'#c2e7d600','#b4d6c9d6');
            }
            function lantern(x, y, s) {
                transformed(x, y, 0, s, () => {
                    glow(0,0,56,'#ff6529',.64);
                    line([[0,15],[0,39]],gold,3);
                    ellipse(0,0,14,20,'#dc4731',ink,2); ellipse(0,0,10,18,gold);
                    ellipse(0,1,6,16,'#fff6b6');
                    for (let j = -2; j <= 2; j++) rect(-12,j*6,24,1,'#922e26aa');
                    for (const v of [-21,17]) rect(-9,v,18,5,ink);
                });
            }
            // Roof corners curl back up past their ridges. The last lit rooms face the river.
            function pagoda(x, y, scale, floors) {
                transformed(x,y,0,scale,() => {
                    const peak = -floors * 63;
                    rect(-2,peak-69,4,61,ink);
                    for (let i = 0; i < 5; i++) ellipse(0,peak-57+i*8,2+i*1.5,3,ink);
                    for (let j = 0; j < floors; j++) {
                        const w = 118 - 10*j, v = -63*(j+1);
                        rect(-w*.56,v,w*1.12,67,slate);
                        for (let k = -3; k <= 3; k++) {
                            const u = k*w*.14;
                            rect(u-5,v+23,10,25,k%2 ? gold : c); rect(u-1,v+23,2,25,ink);
                            rect(u-7,v+34,14,3,ink); rect(u+6,v+12,4,47,ink);
                            glow(u,v+34,19,gold,.34);
                        }
                        for (const s of [-1,1]) {
                            line([[s*w*.46,v+38],[s*w*.72,v+14]],ink,6);
                            line([[s*w*.57,v+53],[s*w*.57,v+20]],ink,6);
                            lantern(s*w*.76,v+28,.37);
                        }
                        rect(-w*.68,v+49,w*1.36,8,ink); rect(-w*.65,v+44,w*1.3,2,gold);
                        g.beginPath(); g.moveTo(-w,v-6); g.quadraticCurveTo(-w*.76,v+15,0,v-33);
                        g.quadraticCurveTo(w*.75,v+15,w,v-6); g.lineTo(w*.82,v+14);
                        g.quadraticCurveTo(0,v+27,-w*.82,v+14); g.closePath(); g.fillStyle = ink; g.fill();
                        g.lineWidth = 2; g.strokeStyle = '#577d7a'; g.stroke();
                        for (let k = -9; k <= 9; k++) {
                            const u = k/10;
                            line([[u*w*.87,v-25+31*Math.abs(u)],[u*w,v+16-5*u*u]],'#2c4c53',2);
                        }
                        line([[-w,v-10],[-w*.84,v],[0,v-29],[w*.84,v],[w,v-10]],'#86a499',2.5);
                    }
                });
            }
            function valley() {
                gradient(0,0,1440,563,'#133f50','#bbdbbf');
                glow(904,163,408,c,.78); glow(904,163,174,'#fffabe',.8);
                ellipse(904,163,89,89,'#fff6c2');
                for (let j = 0; j < 92; j++) {
                    const y = noise(j)*325;
                    mist(noise(j+7)*1440,y,99+noise(j+14)*229,8+noise(j+4)*19,c,.17);
                }
                peaks(0,'#739fa0',246); peaks(1,'#49797f',322); peaks(2,'#245563',413);
                for (let j = 0; j < 14; j++) {
                    const x = 826 + noise(j)*157, width = 6 + noise(j+35)*18;
                    const shaft = g.createLinearGradient(0,103,0,546);
                    shaft.addColorStop(0,'#ffffe400'); shaft.addColorStop(.34,'#ffefbb2b'); shaft.addColorStop(1,'#ffffe400');
                    path([[x,103],[x+width,103],[x-190+width*4,548],[x-190,548]],shaft);
                }
                for (const [x,y,s,n] of [[458,520,.69,4],[574,533,.55,3],[865,537,.48,3],[1324,523,.73,4],[957,543,.34,2]]) pagoda(x,y,s,n);
                mist(906,504,615,97,'#d9ebc5',.52);
                pagoda(716,534,.92,4);
                for (const x of [457,546,631,797,1275,1365]) pagoda(x,553,.61,1);
                for (let i = 0; i < 240; i++) {
                    const x = i * 6, h = 11 + noise(i)*25 + Math.max(0, Math.abs(933-x)-194)*.21;
                    path([[x-16,570],[x,574-h],[x+17,570]],slate);
                }
                // A moon bridge with a clear central arch and paired lantern posts.
                const deck = (u,h) => [886 + u*208, 476 + u*u*h];
                const arch = (offset,h) => Array.from({length:61}, (_,j) => {
                    const [x,y] = deck(j/30-1,h); return [x,y+offset];
                });
                path([...arch(0,76),...arch(23,132).reverse()],ink);
                line(arch(1,76),c,3); line(arch(21,132),'#436561',4);
                for (let j = -9; j <= 9; j++) {
                    const [x,y] = deck(j/9,76);
                    rect(x-2,y-21,4,23,ink);
                    if (j % 4 === 0) { rect(x-3,y-49,6,48,ink); lantern(x,y-44,.48); }
                }
                line(arch(-18,76),ink,4); line(arch(-9,76),ink,2);
                mist(911,562,565,57,'#c4f5db',.59);
            }
            const hills = layer('eastern-valley',1440,564,valley);
            if (hills) g.drawImage(hills,0,0); else valley();
            function river() {
                gradient(0,0,1440,336,'#679b9b','#072334');
                if (hills) {
                    g.save(); g.scale(1,-1);
                    for (let y = 0; y < 336; y += 2) {
                        const shift = (noise(y)-.5)*(9+y*.22);
                        g.globalAlpha = .22 + noise(y+1)*.39;
                        g.drawImage(hills,0,560-y*1.5,1440,3,shift,-y-2,1440,2);
                    }
                    g.restore();
                }
                for (let j = 0; j < 1300; j++) {
                    const x = noise(j)*1440, y = noise(j+16)**2*336;
                    rect(x,y,2+noise(j+32)*51,1.6,j%4 ? '#0c455252' : '#ebffd751');
                }
            }
            const water = layer('eastern-water',1440,336,river);
            if (water) g.drawImage(water,0,564); else transformed(0,564,0,1,river);
            for (let i = 0; i < 6; i++) {
                const x = (noise(i)*2210+t*(39+i*11))%2210-378;
                mist(x,361+noise(i+12)*239,369,59,'#d9f7dc',.24+air*.14);
            }
            for (let i = 0; i < 85; i++) {
                const y = noise(i)*288, x = (i%3 ? 1138 : 886) + (noise(i+13)-.5)*(88+y*.43) + 19*Math.sin(i+t*2);
                rect(x,568+y,5+noise(i+24)*46,2+noise(i+8)*3,rgba(i%3 ? jade : c,(.35+.26*Math.sin(i+t*3))*light));
            }
            // A cleft standing stone. The central channel and side incisions share one light source.
            function stone() {
                path([[-113,213],[-88,120],[-78,-133],[-50,-179],[-36,-149],[5,-214],[59,-153],[66,-75],[88,47],[85,143],[119,221]],ink);
                path([[-76,-130],[-50,-179],[-35,-135],[5,-214],[37,-148],[47,135],[81,206],[-74,203]],slate);
                path([[5,-214],[59,-153],[85,67],[58,-9],[72,129],[47,97],[34,-144]],'#34545b');
                path([[-85,151],[-76,-129],[-61,-99],[-64,23],[-35,154],[-55,113]],'#466467');
                path([[-34,-144],[-12,-38],[-18,-128],[4,-191]],ink);
                line([[-81,36],[-77,-130],[-50,-179]],c,3); line([[-36,-149],[5,-214],[31,-184]],jade,3);
                for (let j = 0; j < 164; j++) {
                    const x = noise(j)*121-65, y = noise(j+8)*295-114;
                    path([[x,y],[x+noise(j+37)*8,y-9],[x+6,y+noise(j+18)*42]],j%3 ? '#051a2680' : '#acd7aa38');
                }
                for (const s of [-1,1]) {
                    line([[s*53,-68],[s*53,84],[s*37,102],[s*37,143]],ink,6);
                    for (let i = 0; i < 11; i++) rect(s*49-3,-62+13*i,6,5,'#8bb89b');
                }
                for (let i = 0; i < 49; i++) {
                    const x = noise(i)*308-151, y = 195 + noise(i+9)*32, r = 9+noise(i+85)*48;
                    path([[x-r,y+6],[x-r*.5,y-r*.6],[x+7,y-r],[x+r,y+8]],ink);
                    path([[x-r,y+6],[x-r*.5,y-r*.6],[x+7,y-r],[x-r*.39,y-r*.3]],'#4a756d');
                }
            }
            const rock = layer('eastern-stone',420,480,() => transformed(210,229,0,1,stone));
            transformed(1143,376,0,1,() => {
                glow(0,-39,242,a,.56*light);
                if (rock) g.drawImage(rock,-210,-229); else stone();
                const rune = [[0,-108],[-31,-62],[0,-26],[29,-59],[0,-108]];
                g.save(); g.globalCompositeOperation = 'lighter';
                for (const channel of [rune, [[0,-83],[0,20],[-31,-7],[-31,32],[0,68],[30,36],[30,4],[12,20]],
                    [[0,67],[0,147]], [[-21,77],[0,103],[22,76]], [[-9,128],[0,151],[9,128]]]) {
                    line(channel,rgba(a,light*.35),17); line(channel,rgba(jade,light),6); line(channel,'#dcffdc',2);
                }
                glow(0,0,91+61*bass,a,light*.43);
                for (let j = 0; j < 22; j++) {
                    const p = (noise(j)+t*.32)%1, x = Math.cos(j+t*.9)*99;
                    ellipse(x,159-p*391,2,2+air*5,rgba(jade,Math.sin(Math.PI*p)));
                }
                if (age >= 0 && age < 6) {
                    mist(0,-128,10+wave*76,472,jade,wave);
                    glow(0,-23,311,jade,.8*wave);
                    for (let j = 0; j < 3; j++) {
                        const radius = 39 + 173*Math.sqrt(age) + j*21;
                        ellipse(0,222,radius,radius*.19,null,rgba(jade,wave),4);
                    }
                }
                g.restore();
                for (let i = 0; i < 8; i++) {
                    const x = (i%2 ? 1 : -1)*(94 + noise(i+2)*54 + 29*wave);
                    transformed(x,130-noise(i)*286+Math.cos(t*2+i)*13-wave*94,.29*Math.sin(i+t),.4+noise(i+13),() => {
                        path([[-9,9],[-7,-9],[5,-17],[12,3],[3,14]],ink); line([[-9,9],[-7,-9],[5,-17]],a,2);
                    });
                }
            });
            // Near bank and the overhanging blossom bough are on the camera side of the mist.
            function frame() {
                const crag = [[0,608],[361,650],[567,773],[692,782],[769,758],[864,753],[936,778],[901,812],[1012,856],[1027,900],[0,900]];
                path(crag,ink); line(crag,'#507369',4);
                for (let i = 2; i < 9; i++) {
                    const [x,y] = crag[i];
                    path([crag[i-1],[x,y],[x+18,916]],i%2 ? '#23474c' : '#132a37');
                }
                for (let i = 0; i < 148; i++) {
                    const x = noise(i)*730, y = 667+x*.2, h = 21+noise(i+44)*126;
                    path([[x,y+40],[x+noise(i+9)*62-26,y-h],[x+9,y+40]],ink);
                }
                gradient(0,786,1440,114,'#06182000','#061522e6');
                for (const side of [-1,1]) transformed(side === 1 ? 1443 : 351,0,0,1,() => {
                    g.scale(side,1);
                    path([[20,384],[-28,273],[-44,180],[-129,99],[-217,86],[-338,11],[-207,64],[-105,68],[-38,119],[-13,-6],[19,-8]],ink);
                    // Moonlit bark: a rim on the inner edge and a few knotted grooves.
                    line([[20,384],[-28,273],[-44,180],[-129,99],[-217,86],[-338,11]],rgba(c,.55),3);
                    line([[-24,262],[-38,182],[-118,103]],rgba(a,.35),2);
                    for (let j = 0; j < 9; j++) {
                        const y = 20 + j * 40, x = -12 - j * 3;
                        line([[x,y],[x-5-noise(j)*8,y+18+noise(j+3)*14]],'#2a4a50',2);
                    }
                    ellipse(-21,214,7,11,'#20383f');
                    for (let j = 0; j < 17; j++) {
                        const x = -j*18, y = j < 7 ? 169-j*14 : 89-(j-6)*6, end = y+noise(j)*158-105;
                        const u = x-42-noise(j+13)*82;
                        line([[x,y],[x-38,y+7],[u,end]], ink,3+noise(j)*5);
                        for (let i = 0; i < 70; i++) {
                            const seed = i+j*71, v = noise(seed+8)*2-1;
                            const px = u+(noise(seed)-.5)*105, py = end+v*(44-Math.abs(px-u)*.55);
                            ellipse(px,py,3+noise(seed+11)*9,3+noise(seed+12)*6,['#6e3d55','#c57285',b,'#f7cec2'][i%4]);
                        }
                    }
                });
            }
            const near = layer('eastern-frame',1440,900,frame);
            if (near) g.drawImage(near,0,0); else frame();
            transformed(1327,91,.12*Math.sin(t*1.8)+air*.14,1,() => {
                line([[0,0],[0,136]],ink,4); lantern(0,175,2.1);
            });
            // A solitary traveller, blade drawn, scarf streaming back towards the village.
            transformed(832,761,0,1,() => {
                const wind = 20*Math.sin(t*3)-36*air-31*wave;
                for (const j of [0,1]) {
                    g.beginPath(); g.moveTo(-6,-164);
                    g.bezierCurveTo(-69,-201,-108,-116+wind,-189+j*42,-159+wind+j*27);
                    g.bezierCurveTo(-107,-94+wind,-71,-174,0,-149); g.fillStyle = j ? '#8f2c42' : '#d15353'; g.fill();
                }
                path([[-27,-95],[19,-90],[49,-19],[65,-9],[65,1],[23,0],[3,-64],[-26,-11],[-29,0],[-71,0],[-67,-9],[-52,-17]],ink);
                path([[-12,-179],[18,-176],[38,-143],[22,-99],[55,-53],[19,-58],[-6,-78],[-51,-31],[-117,-44],[-64,-72],[-34,-117],[-41,-144]],ink);
                line([[19,-172],[38,-144],[24,-101],[53,-54]],jade,2.7);
                path([[-34,-112],[-8,-102],[-47,-54],[-92,-47],[-51,-71]],'#1c3840');
                path([[-18,-121],[19,-127],[22,-111],[-25,-105]],'#b54a44');
                ellipse(1,-188,20,26,ink);
                path([[-64,-181],[-11,-226],[1,-230],[62,-198],[13,-188]],ink);
                line([[-64,-181],[-11,-226],[1,-230],[62,-198]],c,2.6);
                path([[-48,-189],[-9,-221],[5,-213]],'#375557');
                line([[-31,-151],[-58,-117],[-71,-85]],ink,17);
                line([[23,-151],[46,-111],[72,-123]],ink,19);
                line([[21,-152],[48,-121],[69,-131]],a,2);
                transformed(74,-123,-.48-.08*bass-.36*wave,1,() => {
                    line([[-34,0],[23,0]],ink,9); rect(14,-14,5,28,gold);
                    path([[19,-4],[139,-9],[175,-21],[145,-3],[19,5]],ink);
                    line([[20,-4],[139,-9],[175,-21]],'#fcffe1',3);
                });
            });
            for (let i = 0; i < 69; i++) {
                const z = noise(i+9), v = (noise(i)*993+t*(31+z*94))%993-42;
                const x = 1550-(noise(i+24)*1770+t*(76+z*122))%1770+47*Math.sin(t*1.9+i);
                transformed(x,v,t*2.1+i,.34+z*.86+air*.36,() => {
                    g.scale(1,.22+.78*Math.abs(Math.sin(i+3*t)));
                    path([[-10,0],[-3,-6],[8,-5],[5,-2],[11,0],[3,5],[-4,4]],i%3 ? b : '#fff2db');
                });
            }
        },
        retro() {
            // Leningrad television, 1976. A golden studio, wrought-iron gates, and
            // Eduard Khil in the brown double-breasted suit, all grin and eyebrows.
            const beat = 60 / 98, ink = '#2a1608', suit = '#6e4426', suitDark = '#43260f', suitLight = '#a06a3c';
            const mustard = '#d9a21e', cream = '#f3e6c4', skin = '#f2b88e', skinShade = '#c47e5e', hairC = '#5b381e';
            function box(x, y, w, h, r, fill, stroke, weight = 2) {
                g.beginPath(); g.roundRect(x, y, w, h, r);
                if (fill) { g.fillStyle = fill; g.fill(); }
                if (stroke) { g.lineWidth = weight; g.strokeStyle = stroke; g.stroke(); }
            }
            function curve(fill, start, ...segments) {
                g.beginPath(); g.moveTo(...start);
                for (const v of segments) {
                    if (v.length === 2) g.lineTo(...v);
                    else if (v.length === 4) g.quadraticCurveTo(...v);
                    else g.bezierCurveTo(...v);
                }
                g.closePath(); g.fillStyle = fill; g.fill();
            }
            function scroll(x, y, r, dir, color, width) {
                g.beginPath();
                for (let i = 0; i <= 28; i++) {
                    const p = i / 28 * TAU * 1.25, rr = r * (1 - i / 34);
                    const px = x + dir * Math.cos(p) * rr, py = y + Math.sin(p) * rr;
                    i ? g.lineTo(px, py) : g.moveTo(px, py);
                }
                g.strokeStyle = color; g.lineWidth = width; g.stroke();
            }
            // A wrought-iron gate panel: bars, a curled crest and spear finials.
            function gate(x, w, top, color, light) {
                rect(x, top, w, 8, color); rect(x, 640, w, 8, color); rect(x, top + 120, w, 6, color);
                for (let i = 0; i <= w / 26; i++) {
                    const bx = x + i * 26;
                    rect(bx - 3, top - 20, 6, 668 - top, color); rect(bx - 1, top - 20, 1.5, 668 - top, light);
                    path([[bx - 7, top - 18], [bx, top - 38], [bx + 7, top - 18]], color);
                }
                for (let i = 0; i < w / 52; i++) {
                    const cx = x + 26 + i * 52;
                    scroll(cx - 12, top + 40, 14, 1, color, 5); scroll(cx + 12, top + 40, 14, -1, color, 5);
                    scroll(cx - 12, top + 86, 12, -1, color, 4); scroll(cx + 12, top + 86, 12, 1, color, 4);
                }
            }
            function studio() {
                const bg = g.createRadialGradient(1010, 330, 40, 1010, 330, 900);
                bg.addColorStop(0, '#ffe07a'); bg.addColorStop(.35, '#f0b437'); bg.addColorStop(.75, '#a8641a'); bg.addColorStop(1, '#4a2508');
                rect(0, 0, 1440, 900, bg);
                // The rainbow kaleidoscope the broadcast opens on, faded into the gold.
                const hues = ['#ff4a3a', '#ff9a2a', '#ffe14a', '#5fd36a', '#3aa8ff', '#9a6aff'];
                for (let i = 0; i < 48; i++) {
                    const p0 = i / 48 * TAU, p1 = (i + .5) / 48 * TAU;
                    const fill = g.createRadialGradient(1010, 330, 60, 1010, 330, 760);
                    fill.addColorStop(0, rgba(hues[i % 6], .0)); fill.addColorStop(.3, rgba(hues[i % 6], .22)); fill.addColorStop(1, rgba(hues[i % 6], 0));
                    path([[1010, 330], [1010 + Math.cos(p0) * 900, 330 + Math.sin(p0) * 900], [1010 + Math.cos(p1) * 900, 330 + Math.sin(p1) * 900]], fill);
                }
                for (let r = 120; r < 760; r += 70) ellipse(1010, 330, r, r, null, '#fff2c022', 3);
                glow(1010, 300, 360, '#fff6c8', .6);
                // Gates either side of the singer, darker towards the title.
                gate(470, 312, 150, '#2d1a0c', '#7a5226');
                gate(1230, 260, 150, '#3a220e', '#a6773a');
                gate(806, 104, 230, '#4a2d12cc', '#c8914a88'); gate(1112, 104, 230, '#4a2d12cc', '#c8914a88');
                // Stage riser, waxed and shining.
                gradient(0, 648, 1440, 30, '#c07a2c', '#6a3a12');
                rect(0, 648, 1440, 3, '#ffe2a0');
                gradient(0, 678, 1440, 222, '#7a4416', '#1d0d04');
                for (let i = -12; i <= 12; i++) line([[1010 + i * 40, 678], [1010 + i * 160, 900]], '#ffd28a14', 2);
                ellipse(1010, 720, 360, 40, '#ffe3a033');
                // Lamps on a truss along the top.
                rect(380, 28, 1060, 12, '#1d1209');
                for (let i = 0; i < 8; i++) {
                    const x = 470 + i * 130;
                    rect(x - 3, 38, 6, 16, '#1d1209'); box(x - 22, 50, 44, 42, 8, '#24170c', '#6a4a26', 2);
                    ellipse(x, 90, 18, 7, '#fff3c4');
                }
                gradient(0, 0, 640, 900, '#1a0c04ee', '#1a0c0400', true);
                gradient(0, 0, 1440, 120, '#1a0c04aa', '#1a0c0400');
            }
            // Scanlines and the curved glass of a 1976 picture tube.
            function tube() {
                for (let y = 0; y < 900; y += 4) rect(0, y, 1440, 1.6, '#0e070318');
                const v = g.createRadialGradient(1010, 430, 380, 960, 450, 980);
                v.addColorStop(0, '#00000000'); v.addColorStop(.75, '#1a0c0433'); v.addColorStop(1, '#0a0502d0');
                rect(0, 0, 1440, 900, v);
            }
            const set = layer('retro-studio', 1440, 900, studio);
            if (set) g.drawImage(set, 0, 0); else studio();
            // Stage lamps flare on the bass and throw soft cones down onto him.
            g.save(); g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 8; i++) {
                const x = 470 + i * 130, aim = 1010 + Math.sin(t * .6 + i * 1.7) * 220;
                const p = .5 + .5 * Math.sin(at / beat * Math.PI + i);
                const cone = g.createLinearGradient(x, 90, aim, 700);
                cone.addColorStop(0, rgba('#fff0b0', .07 + .12 * bass * p)); cone.addColorStop(1, rgba('#fff0b0', 0));
                path([[x - 10, 92], [x + 10, 92], [aim + 120, 700], [aim - 120, 700]], cone);
                glow(x, 90, 40 + 40 * bass * p, '#fff2c0', .35 + .45 * bass * p);
            }
            glow(1010, 330, 300, '#ffe9a0', .1 + .18 * bass);
            g.restore();
            // Three poses per arm, blended over the beat: open arms, a wave, a hand on the heart.
            const smooth = u => u * u * (3 - 2 * u);
            function pose(sets, offset) {
                const k = at / (beat * 4) + offset, i = Math.floor(k), f = smooth(Math.min(1, (k - i) / .35));
                const p = sets[(i % 3 + 3) % 3], from = sets[((i - 1) % 3 + 3) % 3];
                // The new pose arrives early in each bar, then holds.
                return p.map((v, j) => [from[j][0] + (v[0] - from[j][0]) * f, from[j][1] + (v[1] - from[j][1]) * f]);
            }
            const leftArm = pose([[[-196, 150], [-282, 80]], [[-188, 70], [-214, -96]], [[-150, 196], [-120, 300]]], 0);
            const rightArm = pose([[[196, 150], [282, 80]], [[176, 196], [40, 150]], [[208, 104], [262, -48]]], 1);
            const sway = Math.sin(at / beat * Math.PI / 2), bob = Math.abs(Math.sin(at / beat * Math.PI));
            const tilt = .1 * Math.sin(at / beat * Math.PI / 2 + .6) + .04 * Math.sin(t * 1.3);
            function sleeve(points) {
                g.lineCap = 'round'; g.lineJoin = 'round';
                line(points, ink, 58); line(points, suit, 50);
                line(points.map(([x, y]) => [x - 6, y - 8]), suitLight + '88', 10);
            }
            function hand([ex, ey], [hx, hy], wave) {
                const ang = Math.atan2(hy - ey, hx - ex);
                transformed(hx, hy, ang - Math.PI / 2 + wave, 1, () => {
                    rect(-18, -16, 36, 14, cream); line([[-18, -10], [18, -10]], '#cdbb92', 2);
                    ellipse(0, 18, 22, 25, skin, ink, 3.5);
                    for (let j = 0; j < 4; j++) {
                        const fx = -13 + j * 8.6, len = 26 - Math.abs(j - 1.5) * 4;
                        line([[fx, 30], [fx * 1.25, 30 + len]], ink, 10); line([[fx, 30], [fx * 1.25, 30 + len]], skin, 6.5);
                    }
                    line([[18, 14], [32, 30]], ink, 11); line([[18, 14], [32, 30]], skin, 7);
                });
            }
            transformed(1010 + 16 * sway, 432 + 6 * bob - 6 * bass, .045 * sway, 1, () => {
                // Back of the arms first, so the sleeves tuck behind the lapels.
                sleeve([[-118, 44], ...leftArm]); hand(leftArm[0], leftArm[1], .3 * Math.sin(t * 6) * (leftArm[1][1] < 0));
                sleeve([[118, 44], ...rightArm]); hand(rightArm[0], rightArm[1], 0);
                // Double-breasted brown jacket with wide 1970s lapels.
                const cloth = g.createLinearGradient(-150, 0, 150, 0);
                cloth.addColorStop(0, suitDark); cloth.addColorStop(.35, suitLight); cloth.addColorStop(.65, suit); cloth.addColorStop(1, suitDark);
                curve(cloth, [-40, -14], [-120, 14], [-150, 40, -152, 120], [-140, 480], [140, 480], [152, 120, 150, 40, 120, 14], [40, -14]);
                // Shirt and the big mustard tie.
                path([[-40, -12], [40, -12], [0, 200]], cream);
                const tie = g.createLinearGradient(-30, 0, 30, 0);
                tie.addColorStop(0, '#a87410'); tie.addColorStop(.5, '#f2c23a'); tie.addColorStop(1, '#b07a12');
                path([[-16, 10], [16, 10], [12, 34], [-12, 34]], tie, ink, 2);
                path([[-12, 32], [12, 32], [30, 180], [0, 214], [-30, 180]], tie, ink, 2);
                line([[-4, 40], [-10, 180]], '#ffe58a88', 3);
                for (const s of [-1, 1]) {
                    // Long collar points out over the lapels.
                    path([[s * 18, -20], [s * 46, -10], [s * 70, 54], [s * 16, 16]], cream, '#bda97c', 2);
                    // Peaked lapels down to the double row of buttons.
                    path([[s * 44, -12], [s * 112, 18], [s * 128, 70], [s * 96, 84], [s * 112, 112], [s * 8, 236], [s * 30, 150]], s < 0 ? '#8a5a32' : '#5a3418', ink, 3);
                    line([[s * 100, 82], [s * 128, 70]], ink, 2);
                }
                path([[-8, 236], [-60, 226], [-70, 480], [70, 480], [60, 226], [8, 236]], suit);
                for (const y of [250, 320]) for (const s of [-1, 1]) {
                    ellipse(s * 42, y, 8, 8, '#2c1a0c', '#c79a62', 2);
                }
                line([[0, 236], [-8, 480]], '#2c1a0c', 3);
                rect(-138, 300, 46, 6, suitDark); rect(92, 300, 46, 6, suitDark);
                line([[150, 40], [150, 470]], '#ffe7a066', 4); line([[-150, 40], [-150, 470]], '#ffe7a044', 3);
                // Head: tilts and nods on its own pivot.
                transformed(0, -18, tilt, 1, () => {
                    g.scale(1.08, .96);
                    // Hair down the back of the neck, over the collar.
                    curve('#3e2410', [-66, -96], [-74, -50, -66, -8, -42, 4], [42, 4], [66, -8, 74, -50, 66, -96]);
                    curve(skin, [-30, -40], [30, -40], [34, 8], [-34, 8]);
                    curve(skinShade, [-30, -40], [30, -40], [26, -14], [-26, -14]);
                    for (const s of [-1, 1]) ellipse(s * 68, -100, 14, 24, s < 0 ? skinShade : skin, ink, 3);
                    // Long face, broad grin, round lifted cheeks.
                    curve(skin, [-66, -150], [-70, -70, -60, -34, -30, -10], [-14, 2, 14, 2, 30, -10], [60, -34, 70, -70, 66, -150], [0, -200]);
                    curve('#ffd9b244', [-60, -140], [-62, -70, -46, -40, -24, -22], [-40, -80]);
                    for (const s of [-1, 1]) ellipse(s * 38, -76, 16, 10, '#ff8f7a55');
                    const sing = .5 + .5 * Math.sin(at / beat * Math.PI * 2), open = 8 + 10 * sing * (.4 + .6 * air) + 6 * bass;
                    // Grin: a wide crescent of teeth that opens into a round "lo".
                    curve(ink, [-38, -62], [-20, -64 + open * .2, 20, -64 + open * .2, 38, -62], [28, -58 + open * 1.6, -28, -58 + open * 1.6, -38, -62]);
                    curve('#fffaf0', [-32, -61], [-16, -62, 16, -62, 32, -61], [20, -54, -20, -54, -32, -61]);
                    curve('#e0606a', [-16, -50 + open * .9], [-8, -58 + open * 1.3, 8, -58 + open * 1.3, 16, -50 + open * .9], [0, -48 + open]);
                    for (const s of [-1, 1]) {
                        g.beginPath(); g.moveTo(s * 34, -98); g.quadraticCurveTo(s * 50, -76, s * 42, -56);
                        g.strokeStyle = skinShade; g.lineWidth = 3; g.stroke();
                    }
                    // Nose.
                    curve(skinShade, [-4, -132], [-14, -94], [-10, -86, 0, -84], [10, -86, 14, -94], [4, -132]);
                    ellipse(-4, -96, 4, 6, '#ffd6b0');
                    // Smiling eyes and those famously busy eyebrows.
                    const lift = 6 * air + 4 * Math.max(0, Math.sin(at / beat * Math.PI + 1.2));
                    for (const s of [-1, 1]) {
                        g.beginPath(); g.arc(s * 28, -122, 13, 1.15 * Math.PI, 1.85 * Math.PI);
                        g.strokeStyle = ink; g.lineWidth = 4; g.stroke();
                        ellipse(s * 28, -124, 4.5, 3.4, '#3a2412');
                        line([[s * 18, -116], [s * 40, -114]], skinShade, 2);
                        g.beginPath(); g.moveTo(s * 10, -140 - lift * .6); g.quadraticCurveTo(s * 28, -156 - lift, s * 48, -142 - lift * .4);
                        g.strokeStyle = hairC; g.lineWidth = 8; g.lineCap = 'round'; g.stroke();
                    }
                    // Pomaded helmet with a side part, swept across and full at the sides.
                    curve(hairC, [-74, -110], [-86, -190, -30, -232, 20, -226], [76, -220, 92, -170, 74, -110], [66, -146], [40, -176, -10, -184, -34, -178], [-56, -168], [-64, -140]);
                    curve('#8a5c34', [-34, -178], [-10, -214, 40, -218, 66, -188], [30, -204, -6, -200, -34, -178]);
                    line([[-38, -180], [-26, -222]], '#3a2210', 3);
                    for (let i = 0; i < 5; i++) {
                        g.beginPath(); g.moveTo(-20 + i * 16, -214 + i * 2); g.quadraticCurveTo(30 + i * 10, -206 + i * 6, 64 + i * 3, -150 + i * 6);
                        g.strokeStyle = '#a5754488'; g.lineWidth = 2; g.stroke();
                    }
                    curve('#ffe7b055', [-60, -170], [-50, -204, -10, -222, 10, -222], [-30, -206, -50, -186]);
                });
            });
            // "Tro-lo-lo" floating up from the stage on the high end.
            const syll = ['ТРО', 'ЛО', 'ЛО', 'ЛО', 'ЛА', 'ЛА'];
            for (let i = 0; i < 9; i++) {
                const p = (noise(i) + t * .16) % 1, x = 1150 + noise(i + 3) * 230 + 30 * Math.sin(t * 1.4 + i), y = 420 - p * 360;
                const alpha = Math.sin(p * Math.PI) * (.45 + .55 * air);
                transformed(x, y, .25 * Math.sin(t + i), .8 + .5 * air, () => {
                    const word = i % 3 ? syll[i % 6] : '♪', size = i % 3 ? 30 : 38;
                    g.font = `700 ${size}px Georgia`; g.textAlign = 'center'; g.lineJoin = 'round';
                    g.lineWidth = 6; g.strokeStyle = rgba('#3a1c06', alpha * .7); g.strokeText(word, 0, 0);
                    text(word, 0, 0, size, rgba('#fff4cf', alpha), 'Georgia', 'center');
                });
            }
            // Picture tube: scanlines, a rolling bright band, and a slight flicker.
            const crt = layer('retro-tube', 1440, 900, tube);
            if (crt) g.drawImage(crt, 0, 0); else tube();
            const roll = (t * 140) % 1100 - 100;
            gradient(0, roll, 1440, 80, '#fff3d000', '#fff3d014');
            rect(0, 0, 1440, 900, rgba('#000000', .05 * noise(Math.floor(t * 12))));
            // The caption and channel bug, as the broadcast had them.
            box(1104, 776, 300, 76, 6, '#2a1608cc', '#e8b54a', 2);
            text('ЭДУАРД ХИЛЬ', 1254, 810, 30, '#fff0c8', 'Georgia', 'center');
            text('ВОКАЛИЗ · 1976', 1254, 838, 17, '#f2c23a', 'Georgia', 'center');
            text('ЛТ', 1380, 74, 26, rgba('#fff4d0', .55), 'Georgia', 'center');
            ellipse(1380, 66, 30, 22, null, rgba('#fff4d0', .45), 2);
        },
        karaoke() {
            // Karaoke Kan in Kamurocho, a little after midnight: Kiryu, the ballad and
            // everything he has left.
            const ink = '#0d0912', neon = '#ff2440', cyan = '#58dcff', beat = 0.8;
            function curve(fill, start, ...segments) {
                g.beginPath(); g.moveTo(...start);
                for (const v of segments) {
                    if (v.length === 2) g.lineTo(...v);
                    else if (v.length === 4) g.quadraticCurveTo(...v);
                    else g.bezierCurveTo(...v);
                }
                g.closePath(); g.fillStyle = fill; g.fill();
            }
            function box(x, y, w, h, r, fill, stroke, weight = 2) {
                g.beginPath(); g.roundRect(x, y, w, h, r);
                if (fill) { g.fillStyle = fill; g.fill(); }
                if (stroke) { g.lineWidth = weight; g.strokeStyle = stroke; g.stroke(); }
            }
            function flare(x, y, width, height, color, power) {
                transformed(x, y, 0, 1, () => { g.scale(1, height / width); glow(0, 0, width, color, power); });
            }
            function limb(points, outer, inner, width) {
                g.lineCap = 'round'; g.lineJoin = 'round';
                line(points, outer, width + 7); line(points, inner, width);
            }
            const W = [1046, 62, 382, 500];
            // The street below the window: wet asphalt, stacked signs, and the red gate.
            function street() {
                const [x0, y0, w, h] = W, vx = x0 + w * .66, vy = y0 + 180;
                gradient(x0, y0, w, h, '#0b0716', '#3b0b24');
                glow(vx, vy - 30, 260, '#ff2f5a', .42); glow(vx + 40, vy + 20, 160, '#ffb04a', .3);
                for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
                    const near = 1 - k * .22, bx = vx + side * (70 + 120 * near), top = y0 + 40 + k * 46 - 30 * near;
                    const face = side < 0 ? [bx - 150 * near, bx] : [bx, bx + 150 * near];
                    rect(face[0], top, face[1] - face[0], vy + 90 * near - top + 140, ['#160c1e', '#1d1028', '#24122e', '#2c1534'][k]);
                    for (let j = 0; j < 14; j++) {
                        const wx = face[0] + 8 + noise(j + k * 17 + side * 5) * (face[1] - face[0] - 20), wy = top + 10 + noise(j + k * 3) * 160;
                        rect(wx, wy, 7 * near + 3, 5 * near + 3, rgba(noise(j + k) > .5 ? '#ffd38a' : '#ff7aa8', .35 + .5 * noise(j * 3 + k)));
                    }
                    // Vertical signboards stacked down the facades.
                    const kanji = [['カ', 'ラ', 'オ', 'ケ'], ['居', '酒', '屋'], ['ラ', 'ー', 'メ', 'ン'], ['焼', '肉'], ['麻', '雀'], ['B', 'A', 'R']][(k * 2 + (side > 0)) % 6];
                    const sx = side < 0 ? face[1] - 30 * near - 6 : face[0] + 6, sw = 26 * near + 6, sh = kanji.length * (22 * near + 5) + 10;
                    const tone = ['#ff2f6d', '#ffd23f', '#43e0ff', '#ff8a2a', '#b66bff', '#62ff9a'][(k * 3 + (side > 0) * 2) % 6];
                    box(sx, top + 22, sw, sh, 3, '#12080f', tone, 2);
                    glow(sx + sw / 2, top + 22 + sh / 2, sh * .7, tone, .28);
                    kanji.forEach((ch, i) => text(ch, sx + sw / 2, top + 50 + i * (22 * near + 5), 18 * near + 4, tone, 'Arial', 'center'));
                }
                // Wet street and the crowd under umbrellas.
                path([[x0, y0 + h], [vx - 26, vy], [vx + 26, vy], [x0 + w, y0 + h]], '#1a0c1b');
                for (let i = 0; i < 9; i++) {
                    const u = noise(i + 40), y = vy + 18 + i * 20, x = vx + (u - .5) * (60 + i * 34);
                    rect(x - 2, y, 3 + i * .6, 30 + i * 6, rgba(i % 3 ? '#ff3b5c' : '#ffc46a', .18));
                }
                for (let i = 0; i < 16; i++) {
                    const d = .35 + noise(i + 3) * .65, x = vx + (noise(i + 9) - .5) * 300 * d, y = vy + 30 + d * 150;
                    ellipse(x, y - 30 * d, 22 * d, 8 * d, ['#1a1324', '#311a33', '#4a1f2d', '#20263a'][i % 4]);
                    rect(x - 1, y - 30 * d, 2, 26 * d, '#0a0710'); rect(x - 7 * d, y - 26 * d, 14 * d, 28 * d, '#0a0710');
                }
                // The Kamurocho gate: a red arch of light bulbs over Tenkaichi Street.
                const gx = vx, gy = vy - 62;
                transformed(gx, gy, 0, .8, () => {
                for (const s of [-1, 1]) {
                    rect(s * 128 - 5, -6, 10, 190, '#2a0c14'); rect(s * 128 - 2, -6, 2, 190, '#ff6a7a');
                }
                g.beginPath(); g.moveTo(-150, 30); g.quadraticCurveTo(0, -54, 150, 30);
                g.lineTo(150, -6); g.quadraticCurveTo(0, -92, -150, -6); g.closePath();
                g.fillStyle = '#5a0a18'; g.fill(); g.strokeStyle = '#ff5a6a'; g.lineWidth = 3; g.stroke();
                for (let i = 0; i <= 26; i++) {
                    const u = i / 26, x = -150 + 300 * u, y = -6 - 86 * u * (1 - u) * 2 + 14;
                    ellipse(x, y - 9, 2.4, 2.4, '#ffe0c0'); ellipse(x, y + 30, 2.4, 2.4, '#ffe0c0');
                }
                const name = '神室町天下一通り';
                for (let i = 0; i < name.length; i++) {
                    const u = (i + .5) / name.length, x = -120 + 240 * u, y = 16 - 70 * u * (1 - u) * 2 + 12;
                    transformed(x, y, (u - .5) * .5, 1, () => text(name[i], 0, 9, 25, '#fff1e4', 'Arial', 'center'));
                }
                });
                glow(gx, gy, 200, '#ff1e3c', .5);
            }
            function room() {
                gradient(0, 0, 1440, 900, '#120a1c', '#2a1026');
                // Padded wall panels, studded like every karaoke box in the district.
                for (let j = 0; j < 7; j++) for (let i = 0; i < 18; i++) {
                    const x = i * 84 - (j % 2) * 42, y = 10 + j * 82;
                    path([[x, y + 41], [x + 42, y], [x + 84, y + 41], [x + 42, y + 82]], j % 2 ? '#2b1430' : '#26112b', '#3d1d3d', 2);
                    ellipse(x + 42, y, 3, 3, '#7d4c63');
                }
                gradient(0, 0, 1440, 240, '#07050cdd', '#07050c00');
                // Window onto the street, then its frame.
                g.save(); g.beginPath(); g.rect(...W); g.clip(); street(); g.restore();
                const [x0, y0, w, h] = W;
                box(x0 - 14, y0 - 14, w + 28, h + 28, 4, null, '#1b1220', 20);
                box(x0 - 4, y0 - 4, w + 8, h + 8, 2, null, '#6a4860', 3);
                rect(x0 + w / 2 - 5, y0, 10, h, '#1b1220'); rect(x0 + w / 2 - 4, y0, 2, h, '#ff6d8a88');
                rect(x0 - 20, y0 + h + 10, w + 40, 16, '#2a1a28'); rect(x0 - 20, y0 + h + 10, w + 40, 3, '#ff7a8f');
                // The big screen on its wall arm.
                rect(806, 0, 14, 104, '#0b0810'); rect(774, 92, 80, 22, '#0b0810');
                box(588, 104, 456, 274, 10, '#07060b', '#3a3346', 3);
                box(596, 112, 440, 258, 4, '#020205');
                // Speakers, the remote charger and a call phone for the front desk.
                for (const x of [520, 1066]) {
                    box(x - 30, 140, 60, 96, 6, '#141018', '#2e2735', 2);
                    ellipse(x, 172, 18, 18, '#06050a', '#3c3446', 2); ellipse(x, 214, 10, 10, '#06050a', '#3c3446', 2);
                }
                box(410, 300, 54, 88, 6, '#d8d2c4', '#5b5560', 2); rect(418, 312, 38, 22, '#2a3c52');
                text('FRONT', 437, 356, 11, '#3a3440', 'Arial', 'center'); text('TEL', 437, 376, 12, '#3a3440', 'Arial', 'center');
                // A red vinyl sofa wraps the room under the window.
                gradient(300, 520, 1140, 250, '#62101f', '#2a0711');
                for (let i = 0; i < 9; i++) {
                    const x = 330 + i * 124;
                    box(x, 530, 118, 150, 18, '#7a1426', '#2a0711', 3);
                    gradient(x + 6, 534, 106, 50, '#ff5a6a55', '#ff5a6a00');
                    for (const [u, v] of [[30, 60], [88, 60], [59, 110]]) ellipse(x + u, 530 + v, 4, 3, '#3a0a16');
                }
                gradient(300, 670, 1140, 110, '#8a1a2d', '#21050d');
                rect(300, 670, 1140, 4, '#ff7c8a88');
                // The house sign: Karaoke Kan.
                box(600, 34, 168, 54, 6, '#b3122a', '#ffd9a0', 3);
                text('カラオケ館', 684, 70, 26, '#fff4e0', 'Arial', 'center');
                // Mirror ball on its drop rod.
                rect(908, 0, 4, 52, '#2a2330');
                ellipse(910, 82, 30, 30, '#6d6a80');
                for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j < 12) {
                    rect(906 + i * 8, 78 + j * 8, 7, 7, ['#d8e6ff', '#8b8aa8', '#ffb6c8', '#5e5c76'][(i + j * 3 + 12) % 4]);
                }
                const shade = g.createRadialGradient(1000, 420, 260, 900, 420, 880);
                shade.addColorStop(0, '#0a061000'); shade.addColorStop(1, '#0a0610e6'); rect(0, 0, 1440, 900, shade);
                gradient(0, 0, 560, 900, '#06040acc', '#06040a00', true);
            }
            // Generic karaoke backing video: a harbour at dusk.
            function video() {
                gradient(0, 0, 440, 160, '#2b1a58', '#ff8a5a');
                glow(300, 150, 120, '#ffd27a', .9); ellipse(300, 152, 30, 30, '#fff0c0');
                gradient(0, 158, 440, 100, '#3d2a6a', '#120c28');
                for (let i = 0; i < 26; i++) rect(240 + noise(i) * 120 - i * 2, 162 + i * 3.6, 30 + noise(i + 4) * 60, 2, '#ffcf8a88');
                for (let i = 0; i < 9; i++) {
                    const x = i * 50 - 10, hgt = 20 + noise(i + 30) * 50;
                    rect(x, 158 - hgt, 40, hgt, '#22163e'); for (let j = 0; j < 6; j++) rect(x + 6 + (j % 3) * 10, 162 - hgt + 6 + Math.floor(j / 3) * 12, 5, 5, '#ffd99a77');
                }
                for (let i = 0; i < 4; i++) line([[i * 120, 0], [i * 120 + 80, 160]], '#ffffff0c', 30);
            }
            const art = layer('karaoke-box', 1440, 900, room);
            if (art) g.drawImage(art, 0, 0); else room();
            // Rain on the glass and a neon gate that hums on the treble.
            g.save(); g.beginPath(); g.rect(...W); g.clip();
            for (let j = 0; j < 90; j++) {
                const x = W[0] + noise(j) * (W[2] + 60), y = W[1] + (noise(j + 12) * W[3] + t * (380 + noise(j + 39) * 220)) % W[3];
                const len = 14 + 26 * noise(j + 17);
                line([[x - .18 * len, y], [x, y - len]], rgba('#ffc2d0', .22 + .25 * air), 1.4);
            }
            g.globalCompositeOperation = 'lighter';
            const hum = .55 + .45 * Math.sin(t * 31) * Math.sin(t * 7.3) * air + .25 * bass;
            glow(W[0] + W[2] * .66, W[1] + 120, 170, neon, .12 + .3 * hum);
            for (let i = 0; i < 6; i++) {
                const blink = noise(Math.floor(t * 3) + i * 7) > .3 - air * .3;
                if (blink) glow(W[0] + 30 + noise(i + 50) * (W[2] - 60), W[1] + 80 + noise(i + 60) * 200, 40, ['#ff2f6d', '#ffd23f', '#43e0ff'][i % 3], .25);
            }
            g.restore();
            g.save(); g.globalCompositeOperation = 'lighter';
            // Mirror ball spots crawling over the padded walls.
            for (let i = 0; i < 26; i++) {
                const p = noise(i) * TAU + t * .22, r = 220 + noise(i + 5) * 520;
                const x = 910 + Math.cos(p) * r * 1.2, y = 300 + Math.sin(p) * r * .45;
                ellipse(x, y, 5 + noise(i + 9) * 4, 3 + noise(i + 2) * 3, rgba(i % 3 ? '#ffd6e6' : cyan, .12 + .3 * air));
            }
            glow(910, 82, 60 + 30 * bass, '#ffffff', .2 + .3 * air);
            glow(1240, 330, 520, neon, .08 + .2 * bass);
            g.restore();
            // The screen: backing video, song title, beat prompts and a colour-fill bar.
            transformed(816, 241, 0, 1, () => {
                const back = layer('karaoke-video', 440, 258, video);
                if (back) g.drawImage(back, -220, -129); else transformed(-220, -129, 0, 1, video);
                rect(-220, -129, 440, 258, '#0a061866');
                const song = Math.floor(at / (beat * 8)), fill = at / (beat * 8) % 1;
                box(-206, -118, 74, 22, 4, '#ffffffd9'); text('曲 4416', -169, -102, 13, '#2a1840', 'Arial', 'center');
                g.lineJoin = 'round'; g.font = '700 46px Arial'; g.textAlign = 'left';
                g.lineWidth = 8; g.strokeStyle = '#1a0a2e'; g.strokeText('ばかみたい', -196, -50);
                text('ばかみたい', -196, -50, 46, '#ffffff', 'Arial');
                text('BAKA MITAI', -194, -28, 13, '#ffd27a', 'Arial');
                text('SCORE', 160, -104, 11, '#ffd27a', 'Arial', 'center');
                text((88 + 11 * Math.min(1, at / Math.max(1, dur || 291))).toFixed(1), 160, -84, 19, '#ffffff', 'Arial', 'center');
                // Beat prompts glide to the ring and pop on the beat.
                const lane = 10;
                rect(-206, lane - 16, 412, 32, '#00000066');
                ellipse(-176, lane, 14, 14, null, '#ffffff', 3);
                for (let i = 0; i < 8; i++) {
                    const k = Math.floor(at / beat) + i, x = -176 + (k * beat - at) / beat * 52;
                    if (x > 200) continue;
                    const tone = k % 4 === 0 ? '#ff3b6b' : k % 2 ? '#45d3ff' : '#ffd23f';
                    ellipse(x, lane, 11, 11, tone, '#ffffff', 2.5);
                    text(k % 4 === 0 ? '●' : '♪', x, lane + 5, 12, '#ffffff', 'Arial', 'center');
                }
                const hit = 1 - at % beat / beat;
                ellipse(-176, lane, 14 + 10 * hit * hit, 14 + 10 * hit * hit, null, rgba('#ffffff', hit * .8), 2);
                // Two lyric lines without the words: each block wipes from white to pink.
                for (let row = 0; row < 2; row++) {
                    const y = 52 + row * 34, active = (song + row) % 2 === 0;
                    let x = -196 + row * 26;
                    for (let i = 0; i < 6; i++) {
                        const w = 30 + noise(i + (song + row) * 13) * 34;
                        if (x + w > 190) break;
                        box(x, y - 11, w, 22, 6, '#1a0a2e');
                        box(x + 2, y - 9, w - 4, 18, 5, '#ffffff');
                        if (active) {
                            const edge = -196 + row * 26 + fill * 390;
                            if (edge > x) {
                                g.save(); g.beginPath(); g.rect(x, y - 12, Math.min(w, edge - x), 24); g.clip();
                                box(x + 2, y - 9, w - 4, 18, 5, row ? '#45d3ff' : '#ff3b6b'); g.restore();
                            }
                        }
                        x += w + 8;
                    }
                }
                rect(-220, -129, 440, 258, rgba('#ffffff', .03 + .06 * bass));
                path([[-220, -129], [-60, -129], [-220, 40]], '#ffffff0d');
            });
            g.save(); g.globalCompositeOperation = 'lighter';
            flare(816, 400, 300, 80, cyan, .12 + .15 * bass);
            g.restore();
            // Kiryu. Grey suit, open red shirt, slicked-back hair, eyes shut, one fist up for the chorus.
            const sway = Math.sin(t * TAU / (beat * 4)), push = Math.max(0, Math.sin(at * Math.PI / beat)) * bass;
            transformed(1150 + 10 * sway, 352 - 8 * bass, .035 * sway, 1, () => {
                const skin = '#d99a74', shade = '#8f5440', hair = '#21150f', hairLit = '#6a4630';
                const suit = '#9a9ca3', suitDark = '#5d5f68', red = '#8e1426', redDark = '#4e0a15';
                const jacket = g.createLinearGradient(-130, 0, 130, 0);
                jacket.addColorStop(0, '#c9d6e4'); jacket.addColorStop(.3, '#a3a5ad'); jacket.addColorStop(.75, '#6e6f78'); jacket.addColorStop(1, '#c98a92');
                const sleeve = (pts, w) => { limb(pts, ink, suit, w); line(pts, '#ffffff22', w * .3); };
                // Fist arm (behind the torso at the shoulder).
                const fy = -20 - 40 * push - 14 * bass, fx = 196 + 6 * sway;
                sleeve([[100, 46], [176, 150]], 56);
                limb([[166, 140], [fx, fy + 30]], ink, suit, 44);
                limb([[fx - 8, fy + 52], [fx - 2, fy + 36]], ink, red, 40);
                transformed(fx, fy, .2, 1, () => {
                    ellipse(0, 0, 32, 36, skin, ink, 4);
                    for (let j = 0; j < 4; j++) line([[-26, -18 + j * 11], [-6, -20 + j * 11]], shade, 3);
                    ellipse(18, -2, 10, 16, '#ecb08b'); line([[22, -20], [26, 18]], '#ff8a90', 3);
                });
                // Torso: the grey suit jacket, worn open over the red shirt.
                curve(jacket, [-34, -10], [-112, 14], [-140, 40, -142, 96], [-136, 300], [-126, 540], [132, 540], [140, 300], [144, 96, 116, 14], [34, -10]);
                curve(red, [-38, -12], [38, -12], [14, 262], [0, 272], [-14, 262]);
                const fold = g.createLinearGradient(-30, 0, 30, 0);
                fold.addColorStop(0, '#b3203a'); fold.addColorStop(1, redDark);
                curve(fold, [-26, 40], [26, 40], [8, 250], [-8, 250]);
                // The open collar: no tie, top buttons undone, chest showing.
                curve(skin, [-24, -14], [24, -14], [4, 52], [-4, 52]);
                curve(shade, [-12, 8], [12, 8], [2, 44], [-2, 44]);
                curve(red, [-36, -14], [-6, 40], [-44, 64], [-70, 8]);
                curve(red, [36, -14], [6, 40], [44, 64], [70, 8]);
                line([[-36, -14], [-6, 40]], redDark, 3); line([[36, -14], [6, 40]], redDark, 3);
                for (const y of [96, 164, 230]) ellipse(0, y, 3.5, 3.5, '#2a0810');
                // Wide notched lapels, then the jacket's front edges and its one button.
                for (const s of [-1, 1]) {
                    path([[s * 38, -12], [s * 74, 12], [s * 92, 44], [s * 62, 52], [s * 78, 70], [s * 14, 270], [s * 8, 262], [s * 40, 120]], s < 0 ? '#b8bac2' : '#83858e', ink, 3);
                    line([[s * 62, 52], [s * 40, 120]], suitDark, 2);
                    line([[s * 14, 270], [s * 26, 540]], suitDark, 4);
                }
                ellipse(-8, 300, 7, 7, '#3d3e45', ink, 2);
                line([[-86, 330], [-40, 326]], suitDark, 3); line([[56, 330], [104, 326]], suitDark, 3);
                for (const [x, y, x2, y2] of [[-90, 140, -76, 280], [80, 170, 96, 320], [-60, 380, -50, 500]]) line([[x, y], [x2, y2]], '#4d4f58aa', 3);
                line([[132, 60], [140, 300], [132, 540]], '#ff6a7a', 4);
                // Thick neck.
                curve(skin, [-30, -56], [30, -56], [34, -4], [0, 14], [-34, -4]);
                curve(shade, [-30, -56], [30, -56], [28, -28], [0, -20], [-28, -28]);
                // Head on a slower pivot than the body: tilted back into the high note.
                transformed(-2, -104, -.1 - .05 * bass + .03 * Math.sin(t * 1.3), 1, () => {
                    for (const s of [-1, 1]) ellipse(s * 58, 6, 11, 19, s < 0 ? '#c0846a' : skin, ink, 3);
                    // A square, heavy jaw.
                    curve(skin, [-56, -44], [-60, 30], [-58, 66, -36, 90, 0, 92], [36, 90, 58, 66, 60, 30], [56, -44], [0, -76]);
                    curve('#8fd6ff2a', [-56, -30], [-58, 34], [-50, 70, -24, 88, -26, 84], [-46, 42], [-42, -20]);
                    curve('#ff6a7a55', [46, -20], [58, 30], [52, 70, 26, 88, 30, 82], [50, 40]);
                    line([[-52, 50], [-34, 80]], '#00000022', 4); line([[52, 50], [34, 80]], '#00000022', 4);
                    // Heavy brows knotted in the middle, eyes squeezed shut.
                    for (const s of [-1, 1]) {
                        curve(hair, [s * 48, -16], [s * 28, -28, s * 10, -34], [s * 6, -28], [s * 26, -20, s * 46, -10]);
                        g.beginPath(); g.arc(s * 25, -2, 12, .15 * Math.PI, .85 * Math.PI); g.strokeStyle = ink; g.lineWidth = 4; g.stroke();
                        line([[s * 38, -4], [s * 44, -8]], shade, 2); line([[s * 38, 4], [s * 44, 5]], shade, 2);
                        line([[s * 16, 10], [s * 34, 12]], '#7a443255', 2);
                    }
                    line([[-4, -30], [-2, -18]], shade, 2.5); line([[4, -30], [2, -18]], shade, 2.5);
                    // A strong nose and the cheekbone shadows.
                    curve(shade, [-4, -6], [-14, 32], [0, 38], [12, 32], [4, -6]);
                    line([[-40, 26], [-30, 40]], '#7a443266', 3); line([[40, 26], [30, 40]], '#7a443266', 3);
                    // Mouth open on the note; wider with the low end.
                    const open = 12 + 7 * bass + 5 * air + 3 * Math.sin(t * 6);
                    ellipse(0, 60, 20, open, '#3a0d16', ink, 3);
                    rect(-14, 60 - open + 3, 28, 5, '#fff7ee');
                    ellipse(0, 60 + open * .55, 11, open * .35, '#d55a6a');
                    line([[-22, 54], [-28, 50]], shade, 2); line([[22, 54], [28, 50]], shade, 2);
                    // Slicked-back hair: combed straight back, short at the sides, two loose strands.
                    curve(hair, [-60, -6], [-64, -66, -32, -108, 6, -108], [46, -108, 68, -70, 60, -6], [54, -34], [40, -50, 10, -56, -12, -54], [-40, -50, -54, -34]);
                    for (let i = 0; i < 9; i++) {
                        const x = -44 + i * 11;
                        g.beginPath(); g.moveTo(x * .9, -50 - Math.abs(x) * .1);
                        g.quadraticCurveTo(x * 1.02, -88, x * 1.12, -104 + Math.abs(x) * .3);
                        g.strokeStyle = i % 2 ? hairLit : '#3e281b'; g.lineWidth = 2.5; g.stroke();
                    }
                    line([[-58, -6], [-56, -40]], '#3e281b', 4); line([[58, -6], [56, -40]], '#3e281b', 4);
                    const lock = 5 * Math.sin(t * 2.3) + 7 * air;
                    for (const [x0, dx] of [[8, 0], [16, 6]]) {
                        g.beginPath(); g.moveTo(x0, -54); g.bezierCurveTo(x0 + 6, -44, x0 + dx + lock, -34, x0 + dx + 2 + lock, -22);
                        g.strokeStyle = hair; g.lineWidth = 3.5; g.stroke();
                    }
                    line([[0, -104], [40, -86], [58, -50]], '#ff6a7a88', 3);
                    // Sweat, catching the screen light.
                    transformed(50, -36 + (t * 9 % 24), 0, 1, () => {
                        path([[0, -8], [5, 2], [0, 7], [-5, 2]], '#bfefff', '#ffffff', 1.5);
                    });
                });
                // Mic arm crosses in front: elbow low, grip under the chin.
                const hand = [-66 + 4 * sway, 6 - 6 * bass];
                sleeve([[-104, 46], [-156, 168]], 58);
                limb([[-150, 158], [hand[0] - 6, hand[1] + 24]], ink, suit, 44);
                limb([[hand[0] - 30, hand[1] + 62], [hand[0] - 16, hand[1] + 44]], ink, red, 40);
                transformed(hand[0], hand[1], -.62, 1, () => {
                    g.beginPath(); g.moveTo(0, 40); g.bezierCurveTo(10, 150, -60, 200, -40, 320);
                    g.strokeStyle = '#08060c'; g.lineWidth = 5; g.stroke();
                    box(-9, -30, 18, 86, 6, '#1a1820', '#4b4658', 2);
                    rect(-5, -24, 3, 70, '#8a86a0');
                    rect(-11, -38, 22, 10, '#a49ab8');
                    ellipse(0, -60, 22, 26, '#2c2a36', '#b9b4cc', 3);
                    g.save(); g.beginPath(); g.ellipse(0, -60, 22, 26, 0, 0, TAU); g.clip();
                    for (let i = -6; i <= 6; i++) for (const s of [-1, 1]) line([[-24, -60 + i * 6 - 16 * s], [24, -60 + i * 6 + 16 * s]], '#c6c2da66', 1.2);
                    glow(-8, -70, 22, cyan, .7); g.restore();
                    ellipse(0, 10, 28, 32, skin, ink, 4);
                    for (let j = 0; j < 4; j++) line([[-24, -6 + j * 10], [6, -8 + j * 10]], shade, 3);
                    ellipse(14, -10, 9, 13, '#ecb08b');
                });
            });
            // Foreground table: beer, a tambourine and the song catalogue.
            function table() {
                gradient(0, 0, 1440, 210, '#2a1424', '#08060c');
                rect(0, 0, 1440, 5, '#ff7c8a');
                for (let i = 0; i < 60; i++) rect(noise(i) * 1440, 8 + noise(i + 4) * 190, 40 + noise(i + 9) * 160, 2, '#ffffff0a');
                // Song catalogue, open.
                transformed(560, 70, -.08, 1, () => {
                    path([[-110, -20], [0, -32], [0, 60], [-110, 72]], '#efe8d8', '#5a4e5e', 2);
                    path([[0, -32], [110, -20], [110, 72], [0, 60]], '#f7f1e2', '#5a4e5e', 2);
                    text('SONG LIST', -55, -2, 13, '#b0203a', 'Arial', 'center');
                    for (let j = 0; j < 6; j++) {
                        rect(-96, 10 + j * 9, 70, 3, '#8a8090'); rect(14, -8 + j * 10, 82, 3, '#8a8090');
                    }
                });
                // Song remote with its touch screen.
                transformed(760, 60, .1, 1, () => {
                    box(-70, -40, 140, 92, 10, '#1b1922', '#3c3846', 3);
                    box(-60, -30, 120, 72, 4, '#1d4c7a'); text('予約', 0, -6, 18, '#ffffff', 'Arial', 'center');
                    for (let j = 0; j < 3; j++) rect(-48, 6 + j * 10, 96, 6, j ? '#5fa0d0' : '#ff3b6b');
                });
                // Two draught beers.
                for (const [x, y] of [[1012, 44], [1338, 60]]) transformed(x, y, 0, 1, () => {
                    ellipse(4, 70, 52, 12, '#05030866');
                    path([[-34, -60], [34, -60], [30, 66], [-30, 66]], '#f0a22a', '#ffe1a0', 3);
                    gradient(-32, -24, 64, 90, '#ffcc4d', '#b9640f');
                    for (let i = 0; i < 12; i++) ellipse(-20 + noise(i + x) * 40, 50 - noise(i + 3) * 70, 1.6, 1.6, '#fff2b0');
                    ellipse(0, -60, 34, 9, '#fff8ea'); curve('#fff8ea', [-36, -62], [-30, -80, 0, -84], [30, -82, 38, -62]);
                    g.beginPath(); g.ellipse(46, 0, 18, 30, 0, -1.4, 1.4); g.strokeStyle = '#ffe1a0'; g.lineWidth = 7; g.stroke();
                    line([[-24, -40], [-22, 56]], '#ffffff66', 5);
                });
                // Edamame and the ashtray nobody uses any more.
                ellipse(1180, 120, 70, 22, '#e8e4dc', '#8a8494', 2);
                for (let i = 0; i < 9; i++) transformed(1150 + noise(i) * 60, 112 + noise(i + 3) * 14, noise(i + 5) * 3, 1, () => ellipse(0, 0, 14, 5, '#7cbf4a', '#3e6a22', 1.5));
                gradient(0, 120, 1440, 90, '#08060c00', '#08060c');
            }
            const counter = layer('karaoke-table', 1440, 210, table);
            if (counter) g.drawImage(counter, 0, 690); else transformed(0, 690, 0, 1, table);
            // The tambourine rattles on the bass.
            transformed(880, 770, -.25 + .08 * Math.sin(t * 20) * bass, 1, () => {
                ellipse(0, 6, 66, 22, '#05030888');
                ellipse(0, 0, 62, 20, '#f4e9d4', '#c4283c', 8);
                for (let i = 0; i < 6; i++) {
                    const p = i / 6 * TAU, jx = Math.cos(p) * 62, jy = Math.sin(p) * 20 - 3 * bass * Math.sin(t * 40 + i);
                    ellipse(jx, jy, 9, 4, '#d9d6e6', '#6a667a', 1.5);
                }
                glow(-20, -6, 30, '#ffffff', .2 + .4 * bass);
            });
            g.save(); g.globalCompositeOperation = 'lighter';
            flare(1150, 330, 240, 300, '#ffd6c0', .04 + .14 * bass);
            g.restore();
        },
        ultrachurch() {
            const V = [1020, 360], steel = '#5d6170', ink = '#0a080d';
            const nave = s => ({ l: V[0] - 470 * s, r: V[0] + 470 * s, floor: V[1] + 560 * s, spring: V[1] - 60 * s, apex: V[1] - 600 * s });
            const arch = (n, inset = 0) => {
                g.moveTo(n.l + inset, n.floor); g.lineTo(n.l + inset, n.spring);
                g.quadraticCurveTo(n.l + inset, n.apex + inset, (n.l + n.r) / 2, n.apex + inset);
                g.quadraticCurveTo(n.r - inset, n.apex + inset, n.r - inset, n.spring); g.lineTo(n.r - inset, n.floor);
            };
            const depths = [1.25, .95, .74, .58, .46, .36];
            const pipes = [];
            for (let i = -15; i <= 15; i++) {
                const bell = k => Math.exp(-(((i - k) / 3.4) ** 2));
                pipes.push([V[0] + i * 21, 150 + 160 * Math.max(bell(0) * 1.15, bell(-10), bell(10)) + 26 * (i % 2 ? 0 : 1)]);
            }
            // Steel nave, lancet windows and the far rose, painted once.
            function nave0() {
                gradient(0, 0, 1440, 900, '#0e0a12', '#1c0c11');
                for (let k = depths.length - 1; k >= 0; k--) {
                    const n = nave(depths[k]);
                    if (k < depths.length - 1) {
                        const f = nave(depths[k + 1]);
                        // Lancets between ribs on both walls.
                        for (const side of [0, 1]) {
                            const x0 = side ? n.r : n.l, x1 = side ? f.r : f.l, y0 = n.spring + 40 * depths[k], y1 = f.spring + 40 * depths[k + 1];
                            const bot0 = n.floor - 260 * depths[k], bot1 = f.floor - 260 * depths[k + 1];
                            const mx = x0 + (x1 - x0) * .18, nx = x0 + (x1 - x0) * .82;
                            const at0 = u => y0 + (y1 - y0) * u, ab0 = u => bot0 + (bot1 - bot0) * u;
                            path([[mx, ab0(.18)], [mx, at0(.18)], [(mx + nx) / 2, at0(.5) - 70 * depths[k]], [nx, at0(.82)], [nx, ab0(.82)]], '#160c14');
                            for (let j = 0; j < 18; j++) {
                                const u = .2 + (j % 3) * .2 + .02, v = Math.floor(j / 3) / 6;
                                const xa = x0 + (x1 - x0) * u, xb = x0 + (x1 - x0) * (u + .18);
                                const ta = at0(u) + (ab0(u) - at0(u)) * v, tb = at0(u + .18) + (ab0(u + .18) - at0(u + .18)) * v;
                                const h0 = (ab0(u) - at0(u)) / 6, h1 = (ab0(u + .18) - at0(u + .18)) / 6;
                                path([[xa, ta + 2], [xb, tb + 2], [xb, tb + h1 - 2], [xa, ta + h0 - 2]], rgba([a, b, c, '#7b2140'][Math.floor(noise(j + k * 18 + side * 99) * 4)], .5 + noise(j + k) * .3));
                            }
                            glow((mx + nx) / 2, (at0(.5) + ab0(.5)) / 2, 120 * depths[k], a, .2);
                        }
                    }
                }
                // Far wall: the apse, its rose window and the floor.
                const back = nave(.36);
                g.beginPath(); arch(back); g.closePath(); g.fillStyle = '#120a10'; g.fill();
                glow(1020, 200, 320, a, .45);
                transformed(1020, 196, 0, 1, () => {
                    ellipse(0, 0, 128, 128, '#2a0d14');
                    for (let ring = 0; ring < 3; ring++) {
                        const r0 = [30, 62, 98][ring], r1 = [58, 94, 122][ring], n = [8, 16, 24][ring];
                        for (let i = 0; i < n; i++) {
                            const u0 = i / n * TAU + .04, u1 = (i + 1) / n * TAU - .04;
                            path([[Math.cos(u0) * r0, Math.sin(u0) * r0], [Math.cos(u0) * r1, Math.sin(u0) * r1], [Math.cos(u1) * r1, Math.sin(u1) * r1], [Math.cos(u1) * r0, Math.sin(u1) * r0]],
                                [a, b, c, '#ff6a4a', '#7b2140'][(i + ring * 2) % 5]);
                        }
                        ellipse(0, 0, r1 + 3, r1 + 3, null, steel, 4);
                    }
                    ellipse(0, 0, 26, 26, '#fff0d0'); star(0, 0, 22, a, 0, 8);
                });
                const floor = g.createLinearGradient(0, 610, 0, 900);
                floor.addColorStop(0, '#2b0f16'); floor.addColorStop(1, '#07060a');
                rect(0, 612, 1440, 288, floor);
                for (let i = -14; i <= 14; i++) line([[V[0] + i * 26, 612], [V[0] + i * 150, 900]], '#9fbad018', 1.5);
                for (let j = 0; j < 9; j++) { const y = 612 + 288 * (j / 9) ** 1.8; line([[0, y], [1440, y]], '#9fbad014', 1.5); }
                glow(1020, 660, 380, a, .28);
                for (const [x] of pipes) rect(x - 5, 640, 10, 150, rgba(a, .07));
            }
            function ribs0() {
                // The near ribs frame the organ, in front of everything but the columns.
                for (let k = 2; k >= 0; k--) {
                    const n = nave(depths[k]);
                    g.beginPath(); arch(n); g.strokeStyle = '#08070b'; g.lineWidth = 34 * depths[k]; g.stroke();
                    g.beginPath(); arch(n); g.strokeStyle = k % 2 ? '#3d3f4c' : steel; g.lineWidth = 18 * depths[k]; g.stroke();
                    g.beginPath(); arch(n, 6 * depths[k]); g.strokeStyle = rgba(a, .45); g.lineWidth = 2; g.stroke();
                    for (const x of [n.l, n.r]) for (let y = n.spring; y < n.floor; y += 26 * depths[k]) ellipse(x, y, 2.4 * depths[k], 2.4 * depths[k], '#8e93a2');
                }
            }
            function organ() {
                // Case, pipes with mouths, and a three-manual console.
                path([[680, 560], [1360, 560], [1380, 652], [660, 652]], '#1a1014', '#6e5a4a', 3);
                for (let i = 0; i < 12; i++) {
                    const x = 690 + i * 56;
                    path([[x, 572], [x + 40, 572], [x + 40, 640], [x, 640]], '#24151a', '#4a3a36', 2);
                    path([[x + 6, 600], [x + 20, 578], [x + 34, 600], [x + 34, 634], [x + 6, 634]], rgba(a, .2));
                }
                for (const [x, h] of pipes) {
                    const top = 560 - h;
                    const metal = g.createLinearGradient(x - 8, 0, x + 8, 0);
                    metal.addColorStop(0, '#2b2c36'); metal.addColorStop(.35, '#b9bdc9'); metal.addColorStop(.55, '#6b6f7e'); metal.addColorStop(1, '#1d1d26');
                    rect(x - 8, top, 16, h, metal);
                    ellipse(x, top, 8, 3, '#0d0c12', '#9ea3b0', 1.5);
                    path([[x - 6, 520], [x + 6, 520], [x + 4, 532], [x - 4, 532]], '#120a0f');
                    rect(x - 8, top + 30, 16, 2, '#d7b57855');
                }
                path([[900, 600], [1140, 600], [1160, 660], [880, 660]], '#120b10', b, 2);
                for (let r = 0; r < 3; r++) {
                    const y = 608 + r * 15;
                    rect(910 + r * 4, y, 220 - r * 8, 9, '#e9e3d4');
                    for (let k = 0; k < 30; k++) if (![2, 6].includes(k % 7)) rect(914 + r * 4 + k * 7.2, y, 3.6, 5.5, '#0c0a10');
                }
            }
            const back = layer('ultrachurch', 1440, 900, nave0);
            if (back) g.drawImage(back, 0, 0); else nave0();
            // Gears behind the organ turn faster when the low end comes in.
            const spin = t * (.12 + bass * .25);
            for (const [x, y, r, dir] of [[760, 360, 120, 1], [1280, 360, 120, -1], [1020, 420, 80, -1]]) {
                const teeth = 18, pts = [];
                for (let i = 0; i < teeth * 4; i++) {
                    const u = i / (teeth * 4) * TAU + spin * dir, rr = i % 4 < 2 ? r : r * .86;
                    pts.push([x + Math.cos(u) * rr, y + Math.sin(u) * rr]);
                }
                path(pts, '#24222c', '#4d4b58', 3);
                ellipse(x, y, r * .62, r * .62, '#160f15', '#4d4b58', 3);
                for (let i = 0; i < 6; i++) {
                    const u = i / 6 * TAU + spin * dir;
                    line([[x, y], [x + Math.cos(u) * r * .6, y + Math.sin(u) * r * .6]], '#3c3a46', 9);
                }
                ellipse(x, y, r * .16, r * .16, '#3c3a46', rgba(a, .6), 3);
            }
            const front = layer('ultrachurch-organ', 1440, 900, organ);
            if (front) g.drawImage(front, 0, 0); else organ();
            g.save(); g.globalCompositeOperation = 'lighter';
            // God rays fall from the rose; each chord swells them.
            const chord = Math.floor(at / 1.9), hit = Math.exp(-(at % 1.9) * 2.2);
            glow(1020, 196, 200 + bass * 80, a, .35 + bass * .35);
            glow(1020, 430, 460, a, .12 + bass * .16);
            for (let i = 0; i < 7; i++) {
                const spread = (i - 3) * .17 + Math.sin(t * .2 + i) * .02, len = 820;
                const ray = g.createLinearGradient(1020, 196, 1020 + Math.sin(spread) * len, 196 + Math.cos(spread) * len);
                const pow = (.12 + .2 * bass + .25 * hit * (noise(chord + i) > .4 ? 1 : .3)) * (1 - Math.abs(i - 3) * .12);
                ray.addColorStop(0, rgba(i % 2 ? b : a, pow)); ray.addColorStop(1, rgba(a, 0));
                const w = .05 + noise(i + 5) * .04;
                path([[1020, 196], [1020 + Math.sin(spread - w) * len, 196 + Math.cos(spread - w) * len], [1020 + Math.sin(spread + w) * len, 196 + Math.cos(spread + w) * len]], ray);
            }
            // Pipe mouths: the chord's ranks blaze, the rest breathe with the treble.
            pipes.forEach(([x, h], i) => {
                const lit = noise(chord * 31 + Math.floor(i / 3)) > .5 ? hit * (.4 + bass * .8) : 0;
                const pow = .12 + air * .25 + lit;
                rect(x - 5, 521, 10, 10, rgba('#ff5a3c', Math.min(1, pow)));
                glow(x, 526, 18 + 30 * lit, a, Math.min(.9, pow * .6));
                if (lit > .3) rect(x - 2, 560 - h + 6, 4, h - 46, rgba(a, lit * .25));
            });
            // Red fog rolls across the arena floor.
            for (let i = 0; i < 8; i++) {
                const x = ((noise(i) * 1900 + t * (18 + i * 5)) % 1900) - 230, y = 650 + noise(i + 3) * 160;
                transformed(x, y, 0, 1, () => { g.scale(1, .22); glow(0, 0, 260 + noise(i + 7) * 160, a, .16 + bass * .14); });
            }
            for (let i = 0; i < 34; i++) {
                const p = (noise(i) + t * (.05 + noise(i + 1) * .08)) % 1;
                const x = 660 + noise(i + 2) * 760 + Math.sin(t + i) * 12, y = 860 - p * 760;
                rect(x, y, 2, 2 + air * 5, rgba(i % 3 ? a : b, .6 * Math.sin(p * Math.PI)));
            }
            g.restore();
            const arches = layer('ultrachurch-ribs', 1440, 900, ribs0);
            if (arches) g.drawImage(arches, 0, 0); else ribs0();
            // Two hoop chandeliers on long chains, candles flickering.
            for (const [cx, len, ph] of [[790, 150, 0], [1250, 150, 1.7]]) {
                const sway = .03 * Math.sin(t * .7 + ph);
                transformed(cx, 0, sway, 1, () => {
                    line([[0, 0], [0, len]], '#2a2a33', 3);
                    for (const sd of [-1, 1]) line([[0, len], [sd * 70, len + 40]], '#2a2a33', 2);
                    ellipse(0, len + 40, 74, 13, null, '#0a090d', 7); ellipse(0, len + 40, 74, 13, null, '#8a7a5c', 2);
                    for (let i = 0; i < 9; i++) {
                        const u = i / 9 * TAU, x = Math.cos(u) * 70, y = len + 40 + Math.sin(u) * 12;
                        rect(x - 2, y - 14, 4, 14, '#e8dcc4');
                        const f = .7 + .3 * Math.sin(t * 11 + i * 2.3) + bass * .4;
                        ellipse(x, y - 18, 2.5, 5 * f, '#ffcf7a');
                    }
                });
                g.save(); g.globalCompositeOperation = 'lighter';
                glow(cx + Math.sin(sway) * -(len + 40), len + 26, 110 + bass * 50, b, .16 + bass * .12);
                g.restore();
            }
            // A riveted plate on chains, lettered with an LED grid of my own.
            const font = {
                U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
                L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
                T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
                R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
                A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
                C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
                H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001']
            };
            const word = 'ULTRACHURCH', cell = 6.4, sw = word.length * 6 * cell + 30, sx = 1020 - sw / 2, sy = 448;
            for (const x of [sx + 30, sx + sw - 30]) line([[x, 330], [x, sy]], '#2c2b34', 3);
            rect(sx + 6, sy + 8, sw, 7 * cell + 28, '#00000088');
            rect(sx, sy, sw, 7 * cell + 28, '#120d12'); g.strokeStyle = '#6a6470'; g.lineWidth = 3; g.strokeRect(sx, sy, sw, 7 * cell + 28);
            for (const [x, y] of [[sx + 8, sy + 8], [sx + sw - 8, sy + 8], [sx + 8, sy + 7 * cell + 20], [sx + sw - 8, sy + 7 * cell + 20]]) ellipse(x, y, 3, 3, '#8e93a2');
            const scan = (at * 3) % (word.length + 4);
            [...word].forEach((ch, k) => {
                const near = Math.max(0, 1 - Math.abs(scan - k) / 2);
                font[ch].forEach((row, y) => [...row].forEach((on, x) => {
                    const px = sx + 15 + k * 6 * cell + x * cell, py = sy + 14 + y * cell;
                    rect(px, py, cell - 1.4, cell - 1.4, on === '1' ? rgba(near > .1 ? '#ffb08a' : '#ff5a44', .78 + .22 * near + bass * .2) : '#2a1418');
                }));
            });
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(1020, sy + 36, 240, a, .1 + bass * .25);
            g.restore();
            // Foreground steel columns frame the arena.
            for (const x of [628, 1408]) {
                gradient(x - 34, 0, 68, 900, '#121117', '#4a4c58', true);
                rect(x - 34, 0, 6, 900, '#070609');
                for (let y = 20; y < 900; y += 60) { rect(x - 38, y, 76, 8, '#26252e'); ellipse(x - 20, y + 4, 2.5, 2.5, '#9aa0ae'); ellipse(x + 20, y + 4, 2.5, 2.5, '#9aa0ae'); }
                rect(x + 26, 0, 3, 900, rgba(a, .4 + bass * .3));
            }
        },
        lanewar() {
            const ink = '#211729', red = '#fb5141', stone = '#a18272';
            // The site's taskbar lane and keycap battlements, weathered by a few millennia.
            function block(x, y, w, h, face) {
                rect(x, y, w, h, ink); rect(x + 2, y + 2, w - 5, h - 5, face);
                line([[x + 2, y + h - 4], [x + 2, y + 2], [x + w - 4, y + 2]], '#fff3bbd1', 3);
                line([[x + 5, y + h - 5], [x + w - 5, y + h - 5], [x + w - 5, y + 4]], '#351f32a8', 5);
            }
            function valley() {
                gradient(0, 0, 1440, 225, '#102839', '#955364');
                gradient(0, 225, 1440, 276, '#955364', '#ff8a3e');
                gradient(0, 501, 1440, 399, '#ff8a3e', '#371e3e');
                glow(959, 398, 514, '#ff772d', .86); glow(959, 398, 318, '#ffca4a', .91);
                // Scalloped thunderheads, picked out in copper along the bottoms.
                for (let i = 0; i < 29; i++) {
                    const x = noise(i + 1) * 1550, y = 49 + noise(i) * 244 - 117 * Math.max(0, 1 - Math.abs(x - 960) / 346);
                    for (let j = 0; j < 32; j++) {
                        const dx = noise(41 * i + j) * 280 - 140, h = (160 - Math.abs(dx)) * noise(j + 43) * .44;
                        const top = y - h + 16 * Math.sin(j);
                        ellipse(x + dx, top + 4, 31 + h, h + 4, '#ffa34465');
                        ellipse(x + dx, top, 34 + h, h + 4, y < 130 ? '#262338fa' : '#673449ec');
                    }
                }
                gradient(0, 40, 1440, 317, '#ff724000', '#ff88499c');
                ellipse(960, 366, 144, 144, '#fff7be'); glow(960, 371, 221, '#fff991', .51);
                for (let i = 0; i < 120; i++) {
                    const x = noise(i + 187) * 1430, y = 224 + noise(i) * 232;
                    rect(x, y, 15 + noise(i + 32) * 207, 1 + noise(i + 56) ** 4 * 9, i % 2 ? '#ffd37277' : '#fff8b16b');
                }
                for (let k = 0; k < 4; k++) {
                    const ridge = [], color = ['#da6941', '#a1473c', '#693042', '#371f35'][k];
                    for (let i = 0; i <= 144; i++) {
                        const x = i * 10, y = 423 + 53 * k + Math.sin(x * .019 + k) * 38 + 13 * Math.cos(x * .057) - 15 * noise(i + k);
                        ridge.push([x, y]);
                        if (k === 2) for (let j = 0; j < 3; j++) {
                            const h = noise(i * 3 + j) * 42;
                            path([[x - 10, y + 9], [x + 3 * j, y - h], [x + 15, y + 9]], color);
                        }
                    }
                    path([...ridge, [1440, 690], [0, 690]], color);
                    for (let i = 1; i < ridge.length; i++) {
                        const [x, y] = ridge[i];
                        path([ridge[i - 1], [x, y], [x - 43, y + 66]], '#ffc16a26');
                    }
                    const y = 415 + k * 53;
                    gradient(0, y, 1440, 104, '#ffbc5b00', '#ffad58be');
                }
                glow(962, 428, 244, '#ffdf71', .56);
                for (let i = 0; i < 77; i++) {
                    const x = 469 + i * 13, h = 521 + noise(i) * 79;
                    line([[x, 645], [x + 23, h]], '#56213499', 3);
                    if (!(i % 7)) path([[x + 23, h], [x - 40, h + 15], [x - 4, h + 20], [x + 18, h + 30]], '#602637ab');
                }
                for (let y = 0; y < 620; y += 6) for (let x = y % 12; x < 1440; x += 12) rect(x, y, 2, 2, '#21152d21');
                gradient(0, 630, 1440, 270, '#6e3837', '#120f22');
                for (let x = 0; x < 1440; x += 152) {
                    rect(x, 676, 43, 230, ink); rect(x + 8, 676, 9, 201, '#593039');
                    line([[x + 16, 787], [x + 91, 675], [x + 166, 787]], ink, 29);
                    block(x, 630, 152, 52, '#765259');
                    for (let j = 0; j < 7; j++) rect(x + 15 + 18 * j, 644, 11, 20, '#382533');
                }
                rect(0, 625, 1440, 7, a); rect(0, 625, 1440, 3, c);
                // The 56K cave has a glowing CRT for a gate and two fossil tusks.
                const crag = [[91, 631], [289, 516], [368, 380], [447, 356], [481, 302], [563, 317], [601, 383], [652, 399], [704, 485], [699, 552], [741, 629]];
                path(crag, '#4b3038', ink, 6);
                for (let j = 1; j < crag.length; j++) {
                    const [x, y] = crag[j];
                    path([crag[j - 1], [x, y], [x - 73, y + 68]], ['#6d4141', '#995139', '#432639'][j % 3]);
                    line([crag[j - 1], [x, y]], a, 4);
                }
                path([[456, 628], [484, 502], [552, 456], [648, 471], [694, 525], [708, 628]], '#120f22', '#ab603e', 8);
                glow(596, 577, 114, b, .72);
                block(528, 512, 115, 85, '#ceb592'); rect(540, 524, 90, 55, '#102820');
                text('56K', 585, 562, 33, b, 'monospace', 'center');
                rect(501, 597, 181, 12, '#af6140'); rect(520, 609, 15, 17, ink); rect(658, 609, 15, 17, ink);
                for (const x of [488, 690]) {
                    const side = x === 488 ? 1 : -1;
                    path([[x - 14, 625], [x - 12, 567], [x + 48 * side, 467], [x + 12, 572], [x + 14, 625]], '#eac58e', ink, 4);
                }
                // Server keep: a stack of drive bays and two red-tiled spires.
                for (const [x, y, w] of [[1360, 285, 82], [1276, 237, 95], [1204, 446, 83]]) {
                    for (let j = y; j < 627; j += 25) {
                        block(x, j, w, Math.min(26, 634 - j), stone);
                        rect(x + w * (j % 2 ? .69 : .37), j, 3, 24, '#372133a8');
                    }
                    block(x - 9, y - 10, w + 18, 46, '#d2ac7e');
                    for (let j = 0; j < 4; j++) block(x - 9 + j * (w - 4) / 3, y - 29, 22, 24, '#e3c799');
                    if (x > 1250) {
                        for (let j = 0; j < 9; j++) {
                            const half = w * .54 - j * 5, u = x + w / 2;
                            rect(u - half, y - 38 - j * 11, half * 2, 12, ink);
                            rect(u - half + 3, y - 38 - j * 11, half * 1.52, 8, j % 2 ? '#c12432' : '#fa5536');
                            rect(u - half + 3, y - 38 - j * 11, 5, 9, a);
                        }
                    }
                    if (x === 1276) for (let i = 0; i < 5; i++) {
                        const v = 287 + i * 35;
                        block(x + 11, v, 74, 33, '#65505a'); rect(x + 18, v + 8, 42, 7, ink);
                    } else for (let i = 0; i < 2; i++) {
                        rect(x + 19 + 32 * i, y + 56, 15, 42, ink); rect(x + 22 + 32 * i, y + 59, 8, 23, a);
                    }
                }
                g.beginPath(); g.arc(1319, 558, 47, Math.PI, TAU); g.lineTo(1366, 627); g.lineTo(1272, 627);
                g.fillStyle = ink; g.fill(); g.strokeStyle = '#f1ba7c'; g.lineWidth = 6; g.stroke();
                for (let i = 0; i < 7; i++) rect(1279 + 12 * i, 542, 6, 82, '#592939');
                glow(1316, 590, 93, red, .64);
                for (const x of [466, 697, 1261, 1371]) {
                    rect(x - 4, 504, 8, 35, ink); block(x - 14, 497, 28, 14, stone);
                }
                for (const x of [580, 1324]) rect(x, x === 580 ? 194 : 46, 6, 154, ink);
                // Broken spears in the foreground frame a plate bolted to the bridge.
                for (let i = 0; i < 178; i++) {
                    const x = noise(i) * 1500, y = 890 - Math.abs(x - 963) * .33 - noise(i + 72) * 68;
                    if (y < 653) continue;
                    path([[x - 72, 906], [x - 32, y + 25], [x, y], [x + 51, y + 7], [x + 128, 911]], '#161122');
                    line([[x - 32, y + 25], [x, y], [x + 33, y + 4]], '#73363b', 3);
                }
                for (const [x, tilt] of [[567, -.5], [662, .39], [1290, -.33], [1352, .56]]) transformed(x, 847, tilt, 1, () => {
                    rect(-6, -187, 12, 320, '#100e1c'); path([[-15, -174], [0, -224], [15, -174], [0, -158]], '#100e1c');
                    rect(-12, -159, 24, 7, '#713236');
                });
                block(735, 699, 446, 58, '#73545a'); rect(746, 709, 423, 36, ink);
                text('DIAL-UP VS THE INTERNET', 958, 736, 25, c, 'monospace', 'center');
                for (const x of [756, 1157]) ellipse(x, 727, 5, 5, stone);
                g.save(); g.globalCompositeOperation = 'lighter';
                for (let j = 0; j < 18; j++) transformed(960, 375, j * .087 + .69, 1, () => {
                    const light = g.createLinearGradient(59, 0, 361, 0);
                    light.addColorStop(0, '#ffcb6877'); light.addColorStop(1, '#ff934000');
                    path([[58, 0], [362, -27 * noise(j)], [362, 21 * noise(j)]], light);
                });
                glow(972, 362, 255, '#ff982f', .36);
                glow(685, 445, 157, '#ff7136', .34); glow(1257, 308, 182, '#ff7837', .38);
                g.restore();
            }
            const field = layer('lanewar-valley', 1440, 900, valley);
            if (field) g.drawImage(field, 0, 0); else valley();
            for (const [x, y, color] of [[581, 199, b], [1325, 49, red]]) {
                const flap = 13 * Math.sin(t * 4) + 9 * air;
                path([[x, y], [x - 48, y + 5], [x - 116, y + flap], [x - 89, y + 23 + flap], [x - 107, y + 45 + flap], [x - 41, y + 53], [x, y + 44]], color, ink, 4);
                path([[x - 15, y + 11], [x - 48, y + 25], [x - 15, y + 34]], ink);
            }
            for (let j = 0; j < 5; j++) rect(1342, 298 + j * 35, 9, 9, noise(j + Math.floor(t * 5)) < .47 + air * .42 ? red : ink);
            for (let j = 0; j < 11; j++) {
                const x = 1570 - (t * 48 + j * 39) % 1800, y = 177 + 32 * Math.sin(j) + 23 * Math.sin(t + j);
                const wing = 9 * Math.sin(t * 6 + j);
                if (x < 1210) line([[x - 13, y + wing], [x, y + 4], [x + 12, y + wing]], ink, 3);
            }
            g.save(); g.globalCompositeOperation = 'lighter';
            for (const x of [466, 697, 1261, 1371]) {
                const flicker = Math.sin(t * 13 + x), y = x < 800 ? 505 : 509;
                const tip = y - 32 - flicker * 7 - air * 9;
                glow(x, y, 77 + 23 * air, '#ff5e17', .81 + flicker * .13);
                path([[x, y], [x - 11, y - 14], [x + flicker * 8, tip], [x + 8, y - 13]], a);
                ellipse(x, y - 9, 6, 10, c);
            }
            glow(585, 555, 89, b, .24 + air * .31); g.restore();
            const clash = 961 + Math.sin(t * .73) * 24, shot = t * .58 % 1;
            glow(clash, 498, 198 + bass * 67, c, .23 + bass * .48);
            // Mounted ballista and spring-loaded mortar. Projectiles follow their own tangents.
            for (const s of [1, -1]) {
                const left = s === 1, x = left ? 621 : 1240, y = left ? 359 : 398;
                transformed(x, y, -.56 * s, 1, () => {
                    g.scale(s, 1);
                    if (left) {
                        line([[24, -41], [-36, 0], [24, 41]], c, 3);
                        line([[24, -41], [45, 0], [24, 41]], ink, 9); rect(-42, -6, 114, 13, ink);
                    } else {
                        g.translate(-19 * Math.max(0, 1 - shot * 7), 0);
                        block(-12, -16, 84, 32, '#4c3947'); block(55, -20, 23, 40, '#665564');
                        glow(74, 1, 101, '#ff8c2d', Math.max(0, 1 - shot * 6));
                    }
                    ellipse(0, 0, 28, 28, '#6a3c3c', ink, 7); ellipse(0, 0, 12, 12, a, ink, 4);
                });
                for (let j = 0; j < (left ? 4 : 1); j++) {
                    const p = (shot + j * .25) % 1, h = left ? 650 + 156 * noise(j) : 1020;
                    const u = x + s * 59, v = y - 38;
                    const dx = clash + s * (left ? 68 : 0) - u, dy = 578 - v;
                    transformed(u + p * dx, v + p * (dy - h * (1 - p)), Math.atan2(dy + h * (2 * p - 1), dx), 1, () => {
                        g.scale(Math.min(1, .22 + p * 11), 1);
                        if (left) {
                            line([[-19, 0], [19, 0]], ink, 4); path([[25, 0], [10, -7], [10, 7]], ink);
                            path([[-21, 0], [-31, -8], [-18, -8], [-10, 0], [-18, 8], [-31, 8]], '#327147');
                        } else {
                            path([[-102, 18], [-11, -10], [2, 11]], '#ff5424'); path([[-64, 10], [0, -6], [0, 7]], c);
                            glow(-16, 0, 53, a, .87); ellipse(0, 0, 13, 13, ink, '#fff2ac', 3);
                        }
                    });
                }
            }
            // Three generations of tiny tusked foot soldiers. March in from the gates,
            // swing once at the front and fly backwards out of the dust.
            g.lineJoin = 'round';
            for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
                const phase = (t * .72 + i + (s < 0 ? .43 : 0)) % 4, out = Math.max(0, phase - 3.45) / .55;
                const stride = Math.sin(t * 11 + i * 2), size = Math.min(1, .56 + phase, 1.38 - out * 1.38);
                const x = clash - s * (49 + Math.max(0, 3.16 - phase) * 88 + out * 119);
                const y = 624 - out * (269 - out * 108) - Math.abs(stride) * (4 + bass * 6);
                const age = i % 3, team = s > 0 ? b : red;
                ellipse(x, 627, 38 * size, 6, '#221023aa');
                transformed(x, y, s * (.05 * stride - out * 4), size, () => {
                    g.scale(s, 1);
                    for (const leg of [-1, 1]) {
                        const foot = leg * (11 + stride * 13);
                        line([[leg * 10, -38], [foot, -7], [foot + 11, -7]], ink, 15);
                    }
                    path([[-26, -60], [18, -62], [26, -22], [-31, -22]], age ? '#534254' : '#a95933', ink, 5);
                    rect(-24, -36, 45, 8, team);
                    path([[-25, -79], [-43, -90], [-35, -64], [-21, -53], [-9, -42], [23, -42], [33, -63], [26, -84], [4, -95]], team, ink, 5);
                    path([[-16, -54], [27, -62], [20, -49], [2, -45]], ink);
                    path([[11, -49], [19, -67], [22, -50]], c);
                    ellipse(15, -72, 7, 6, c); rect(16, -75, 5, 7, ink);
                    line([[1, -83], [21, -76]], ink, 5);
                    if (age === 0) path([[-28, -80], [-34, -99], [-19, -94], [-22, -111], [8, -101], [3, -112], [25, -90]], '#63313a', ink, 4);
                    if (age === 1) {
                        path([[-32, -75], [-28, -95], [-6, -106], [22, -98], [33, -83]], stone, ink, 5);
                        path([[-24, -87], [-41, -96], [-44, -118], [-33, -104], [-16, -99]], c, ink, 4);
                    }
                    if (age === 2) {
                        block(-32, -104, 64, 26, stone); rect(-19, -82, 53, 19, ink); rect(2, -78, 29, 6, c);
                        rect(-21, -127, 4, 26, ink); ellipse(-19, -127, 6, 6, team);
                    }
                    const swing = Math.sin(Math.min(1, Math.max(0, phase - 2.66) * 1.45) * Math.PI);
                    transformed(24, -37, .29 + .17 * stride + swing * (1.1 + bass * .3), 1, () => {
                        rect(-4, -57, 9, 78, ink);
                        if (!age) path([[-5, -29], [-16, -77], [2, -85], [16, -79], [7, -29]], '#884a34', ink, 5);
                        if (age === 1) {
                            path([[-8, -19], [-8, -81], [0, -99], [9, -81], [9, -19]], c, ink, 4); rect(-18, -24, 36, 8, a);
                        }
                        if (age === 2) { block(-14, -75, 31, 61, '#58485c'); rect(-9, -70, 20, 7, team); }
                        ellipse(0, 0, 12, 11, team, ink, 4);
                    });
                });
            }
            const power = Math.max(bass, Math.max(0, 1 - shot * 5)), blast = .21 + power * .92;
            transformed(clash, 585, 0, blast, () => {
                g.globalCompositeOperation = 'lighter'; glow(0, 0, 143, '#ff5219', .96);
                for (let i = 0; i < 27; i++) {
                    const p = (noise(i) + t * 1.64) % 1, x = (noise(i + 81) - .5) * 312, y = -76 - noise(i + 3) * 209;
                    line([[x * p, y * p + 106 * p * p], [x * (p + .07), y * (p + .07) + 106 * p * p]], rgba(c, 1 - p), 3 + air * 4);
                }
                star(0, -12, 68, '#ff622d', t * 2, 9); star(0, -12, 47, c, -t, 7);
            });
            for (let i = 0; i < 69; i++) {
                const p = (t * .21 + noise(i)) % 1, x = 392 + 1105 * noise(i + 12) + p * 81;
                rect(x, 905 - p * 357, 3, 5 + air * 6, rgba(a, 1 - p));
            }
        },
        villain() {
            // An original rogue for the comic page: a lacquered porcelain mask with a
            // gold-mended crack, a coat collar turned up like a pair of wings and a
            // leather-gloved hand on the mic, printed against a halftone moon.
            const ink = '#0d0a17', plum = '#2c1842', aubergine = '#43235e', lining = '#b3243b';
            const steel = '#a6b4bd', shade = '#505768', light = '#ebf4eb', gold = '#ffca36';
            const leather = '#2a1d3c', hide = '#3f2d5c', sheen = '#8f7cc8';
            const porcelain = '#fbf6ec', cool = '#b7aad6', deep = '#8a79b8';
            const dusk = Math.min(1, Math.max(0, (at - 111) / 4));
            const live = 1 - dusk, kick = bass * live, fizz = air * live;
            const head = [1040, 318, .09];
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
            g.lineJoin = 'round'; g.lineCap = 'round';
            g.beginPath(); g.rect(0, 0, 1440, 900); g.clip();
            // Night sky and a halftone moon, printed once and registered to the board.
            cel('sky', 0, 0, 1440, 900, () => {
                gradient(0, 0, 1440, 900, '#2e2361', '#7a63a8');
                for (let i = 0; i < 90; i++) {
                    const x = noise(i + 4) * 1440, y = noise(i + 9) * 520, r = 1 + 2.5 * noise(i + 2) ** 3;
                    star(x, y, r * 2, i % 5 ? '#d9cff5' : '#ffe7bb', .3);
                }
                glow(1060, 298, 420, '#ffca36', .26);
                ellipse(1068, 304, 270, 270, '#ef4b3c');
                ellipse(1060, 298, 266, 266, ink);
                const moon = g.createRadialGradient(990, 220, 20, 1060, 298, 258);
                moon.addColorStop(0, '#fff6c4'); moon.addColorStop(.55, '#ffd75a'); moon.addColorStop(1, '#f29b38');
                ellipse(1060, 298, 258, 258, moon);
                g.save(); g.beginPath(); g.ellipse(1060, 298, 258, 258, 0, 0, TAU); g.clip();
                for (let row = 0; row < 40; row++) for (let col = 0; col < 40; col++) {
                    const x = 800 + col * 13 + row % 2 * 6.5, y = 40 + row * 13;
                    const d = ((x - 990) * .62 + (y - 210) * .78) / 260;
                    const r = Math.min(6.4, (d - .35) * 6);
                    if (r > .5) ellipse(x, y, r, r, '#d9722c');
                }
                for (const [x, y, r] of [[876, 210, 30], [1236, 178, 24], [1262, 404, 38], [892, 418, 22], [1170, 118, 16]]) {
                    ellipse(x, y, r, r * .86, '#f6b84c', ink, 3);
                    ellipse(x + r * .22, y + r * .18, r * .66, r * .52, '#e38a35');
                }
                g.restore();
                ellipse(1060, 298, 260, 260, null, ink, 7);
                // Speed lines burst from the moon and stop short of the rim.
                for (let i = 0; i < 64; i++) {
                    const angle = i * TAU / 64 + noise(i) * .06, end = 300 + noise(i + 72) * 380;
                    transformed(1060, 298, angle, 1, () => {
                        path([[end, 0], [1210, -4], [1210, 9 + 22 * noise(i + 21)]], rgba(i % 3 ? '#261845' : '#ffe7bb', .2));
                    });
                }
            });
            // On the kick, every third line flashes and reaches in towards the moon.
            if (kick > .04) for (let i = 0; i < 64; i += 3) {
                const angle = i * TAU / 64 + noise(i) * .06, end = 290 + noise(i + 72) * 300 - kick * 40;
                transformed(1060, 298, angle, 1, () => {
                    path([[end, 0], [980, -3], [980, 7 + 18 * noise(i + 21)]], rgba('#ffe7bb', .45 * kick));
                });
            }
            // The moon's rim rings out on the kick.
            ellipse(1060, 298, 268 + kick * 26, 268 + kick * 26, null, rgba('#ffe7bb', .12 + .5 * kick), 3 + 5 * kick);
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
                // Porcelain, sharp at the chin. The left half falls into cool shadow.
                const outline = () => {
                    g.beginPath(); g.moveTo(0, -196);
                    g.bezierCurveTo(-82, -196, -130, -142, -126, -70);
                    g.bezierCurveTo(-122, 0, -112, 60, -72, 122);
                    g.quadraticCurveTo(-34, 176, 0, 210);
                    g.quadraticCurveTo(34, 176, 72, 122);
                    g.bezierCurveTo(112, 60, 122, 0, 126, -70);
                    g.bezierCurveTo(130, -142, 82, -196, 0, -196);
                    g.closePath();
                };
                outline(); g.fillStyle = ink; g.save(); g.translate(-9, 9); g.fill(); g.restore();
                outline(); const glaze = g.createLinearGradient(-90, -180, 90, 180);
                glaze.addColorStop(0, '#fffdf6'); glaze.addColorStop(.6, porcelain); glaze.addColorStop(1, '#e4d9ea');
                g.fillStyle = glaze; g.fill();
                g.save(); outline(); g.clip();
                ellipse(-168, 10, 96, 270, cool);
                ellipse(-150, 40, 52, 210, deep);
                ellipse(10, 262, 150, 88, cool);
                for (let row = 0; row < 32; row++) for (let col = 0; col < 12; col++) {
                    const x = -126 + col * 9 + row % 2 * 4.5, y = -150 + row * 11;
                    const r = Math.min(3.2, (-50 - x) / 18);
                    if (r > .4) ellipse(x, y, r, r, deep);
                }
                // Sculpted brows: two sharp planes meeting over the bridge.
                shape(cool, 0, [-118, -84], [-66, -86, -14, -50], [-6, -34], [-58, -60, -118, -66]);
                shape('#e9e0f0', 0, [118, -84], [66, -86, 14, -50], [6, -34], [58, -60, 118, -66]);
                shape(cool, 0, [-4, -40], [-14, 30, -26, 52], [0, 64], [10, 48], [2, 0]);
                line([[6, -36], [16, 40], [6, 58]], '#ffffff', 3);
                // A red lacquer keel down the forehead.
                path([[0, -194], [14, -128], [0, -78], [-14, -128]], '#c42a3c', ink, 3);
                path([[2, -180], [9, -130], [2, -102]], '#ff8a7a');
                // Mended with gold: the crack runs brow to cheek across the left eye.
                const crack = [[-34, -196], [-46, -156], [-30, -128], [-58, -92], [-50, -62], [-74, -8], [-60, 34], [-88, 92], [-80, 138]];
                line(crack, ink, 8); line(crack, '#d69a1e', 4.5); line(crack.slice(0, 5), '#fff1a0', 1.5);
                line([[-58, -92], [-92, -112]], ink, 6); line([[-58, -92], [-92, -112]], '#d69a1e', 3);
                line([[-60, 34], [-30, 58]], ink, 6); line([[-60, 34], [-30, 58]], '#d69a1e', 3);
                // A short, flat mouth line: no smile, no comment.
                line([[-20, 150], [4, 146], [24, 140]], ink, 4);
                g.restore();
                // Upturned crescent eye slits, glowing from inside.
                for (const side of [-1, 1]) {
                    transformed(0, 0, 0, 1, () => {
                        g.scale(side, 1);
                        shape(ink, 4, [-110, -60], [-70, -10, -20, -18], [-62, -38, -110, -60]);
                        shape('#5a0a18', 0, [-96, -48], [-64, -20, -30, -20], [-64, -32, -96, -48]);
                    });
                }
                // Glaze highlights and an ink keyline.
                shape('#ffffff', 0, [40, -176], [96, -160, 112, -110], [86, -146, 40, -176]);
                path([[92, -10], [104, 30], [86, 74], [96, 30]], '#ffffff');
                outline(); g.strokeStyle = ink; g.lineWidth = 8; g.stroke();
                hatch(-112, 20, .2, 26, 5, deep); hatch(-70, 120, .9, 22, 4, deep);
            }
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
            function coat() {
                // Swept-back hair, ink spikes cut out against the moon.
                const [hx, hy, tilt] = head;
                ellipse(hx - 4, hy + 6, 136, 186, ink);
                for (const [layerIndex, color, count] of [[0, ink, 9], [1, '#1d1430', 7]]) for (let i = 0; i < count; i++) {
                    const angle = -3.0 + i * (2.9 / (count - 1)) + layerIndex * .1;
                    const reach = (110 + 90 * Math.sin(Math.PI * i / (count - 1)) + 30 * noise(i + 5)) * (1 - layerIndex * .38);
                    const R = (u, r) => [hx + Math.cos(u) * r * .86, hy - 10 + Math.sin(u) * r * 1.18];
                    const [x0, y0] = R(angle - .3, 120), [x1, y1] = R(angle + .3, 120);
                    const [tx, ty] = R(angle + .5, 128 + reach);
                    const [cx, cy] = R(angle + .1, 128 + reach * .55);
                    shape(color, layerIndex ? 0 : 5, [x0, y0], [cx - 24, cy - 10, tx, ty], [cx + 18, cy + 14, x1, y1]);
                    if (!layerIndex) line([[(x0 * 2 + tx) / 3, (y0 * 2 + ty) / 3], [(x0 + cx + tx) / 3 + 4, (y0 + cy + ty) / 3], [tx - 8, ty + 6]], '#7d6bb8', 4);
                    else line([[(x1 * 2 + tx) / 3, (y1 * 2 + ty) / 3], [tx - 4, ty + 6]], '#4a3a78', 3);
                }
                // The coat: broad, plum, double-breasted.
                shape(plum, 8, [500, 930], [540, 760, 640, 680, 780, 650], [940, 612], [1150, 612],
                    [1320, 640, 1420, 690, 1470, 760], [1470, 930]);
                shape(aubergine, 0, [560, 920], [600, 780, 690, 712, 800, 690], [720, 760, 680, 860], [660, 930]);
                path([[968, 600], [1112, 600], [1080, 720], [1040, 790], [1000, 720]], '#140c1f', ink, 5);
                for (const side of [-1, 1]) {
                    const m = x => 1040 + side * (x - 1040);
                    path([[m(960), 612], [m(1000), 720], [m(1040), 800], [m(1010), 930], [m(880), 930], [m(860), 760], [m(900), 640]], aubergine, ink, 6);
                    line([[m(968), 640], [m(1006), 740], [m(1030), 800]], sheen, 2);
                }
                for (const [x, y] of [[930, 830], [972, 890], [1110, 830]]) {
                    ellipse(x, y, 13, 13, gold, ink, 4); ellipse(x - 3, y - 3, 5, 5, '#fff6c4');
                }
                hatch(620, 760, -.5, 60, 6); hatch(780, 860, -.3, 50, 5, aubergine);
                // The collar is turned all the way up and flares past the ears.
                for (const side of [-1, 1]) {
                    const m = (...seg) => seg.map((v, i) => i % 2 ? v : 1040 + side * (v - 1040));
                    shape(plum, 8, m(690, 704), m(626, 520, 664, 340, 736, 214), m(800, 220, 846, 250),
                        m(884, 380, 934, 520, 968, 640), m(850, 690, 690, 704));
                    shape(lining, 0, m(752, 236), m(800, 238, 840, 256), m(880, 384, 928, 514, 960, 624),
                        m(900, 580, 836, 450, 804, 330), m(790, 290, 772, 262, 752, 236));
                    shape('#7c1428', 0, m(804, 330), m(836, 450, 900, 580, 960, 624), m(930, 600), m(860, 480, 818, 380));
                    line([m(736, 214), m(790, 220), m(846, 250)], ink, 9);
                    line([m(736, 214), m(790, 220), m(846, 250)], gold, 4);
                    line([m(704, 640), m(660, 480), m(694, 330), m(734, 222)], sheen, 3);
                    hatch(...m(700, 560), side < 0 ? -1.2 : 1.2 + Math.PI, 40, 6);
                }
                // A high dark neck, and a pin shaped like a die face showing five.
                path([[944, 470], [1136, 470], [1118, 640], [962, 640]], '#140c1f');
                shape(ink, 0, [962, 560], [1040, 600, 1118, 560], [1118, 640], [962, 640]);
                transformed(1040, 626, Math.PI / 4, 1, () => {
                    rect(-22, -22, 44, 44, ink); rect(-17, -17, 34, 34, gold); rect(-13, -13, 26, 26, '#fff7d7');
                    for (const [x, y] of [[-7, -7], [7, -7], [0, 0], [-7, 7], [7, 7]]) ellipse(x, y, 2.8, 2.8, ink);
                });
                transformed(hx, hy, tilt, 1, mask);
                transformed(645, 638, -.138, .85, masthead);
            }
            cel('cover', 360, 0, 1080, 900, coat);
            // Embers behind the slits flare on the kick; the lining throws red up the chin.
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(1040, 590, 170, '#ef4b3c', .06 + .3 * kick);
            transformed(head[0], head[1], head[2], 1, () => {
                for (const side of [-1, 1]) {
                    glow(side * 62, -34, 46 + 44 * kick, '#ef4b3c', .5 + .5 * kick);
                    glow(side * 62, -32, 16 + 12 * kick, '#ffca36', .55 + .45 * kick);
                }
            });
            g.restore();
            transformed(head[0], head[1], head[2], 1, () => {
                for (const side of [-1, 1]) transformed(0, 0, 0, 1, () => {
                    g.scale(side, 1);
                    shape(rgba('#ffd27a', .45 + .55 * kick), 0, [-90, -44], [-62, -24, -34, -22], [-62, -30, -90, -44]);
                });
            });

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
                // A gloved hand: four rolled fingers, the thumb over the top, a cuff below.
                const finger = (x, y, w, h, rot) => transformed(x, y, rot, 1, () => {
                    shape(leather, 7, [-w / 2, -h / 2], [w / 2 - h / 2, -h / 2], [w / 2 + h * .2, -h / 2, w / 2 + h * .2, h / 2, w / 2 - h / 2, h / 2],
                        [-w / 2, h / 2]);
                    shape(hide, 0, [-w / 2 + 6, -h / 2 + 6], [w / 2 - h / 2, -h / 2 + 6], [w / 2 + h * .05, -h / 2 + 8, w / 2 + h * .1, 0, w / 2 - 4, 2], [-w / 2 + 6, 0]);
                    line([[-w / 2 + 30, -h / 2 + 11], [w / 2 - h / 2 + 4, -h / 2 + 10]], sheen, 4);
                    for (let s = -w / 2 + 34; s < w / 2 - 30; s += 13) rect(s, h / 2 - 9, 6, 2, '#7a6aa8');
                });
                shape(plum, 8, [1250, 780], [1340, 700], [1470, 740], [1470, 930], [1300, 930]);
                path([[1258, 772], [1336, 704], [1356, 730], [1282, 806]], gold, ink, 5);
                shape(leather, 8, [1140, 600], [1250, 560, 1330, 640], [1350, 740, 1300, 800], [1210, 820], [1150, 780]);
                shape(hide, 0, [1230, 590], [1300, 610, 1320, 690], [1290, 650, 1250, 640]);
                for (let i = 0; i < 4; i++) finger(1196 + i * 8, 636 + i * 50, 168 - i * 10, 54, -.16 + i * .03);
                shape(leather, 7, [1300, 610], [1240, 586, 1170, 596, 1138, 614], [1122, 634, 1150, 646, 1180, 638],
                    [1230, 628, 1286, 650], [1330, 660]);
                line([[1150, 616], [1200, 604], [1260, 608]], sheen, 4);
                hatch(1290, 760, -.3, 40, 6);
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
            sparkle(1177, 427); sparkle(1206, 600);
            g.restore();
            for (const [x, y] of [[742, 216], [1338, 216]]) glint(x, y, 3 + kick * 16, .18);
            sparkle(1104, 164); sparkle(990, 252); sparkle(930, 826); sparkle(1172, 120);
            // Song cues are seekable: no accumulated state or timers between frames.
            if (at > 74.5 && at < 78.5) {
                const enter = Math.min(1, (at - 74.5) / .31), exit = Math.min(1, (78.5 - at) / .22);
                const pop = (1 + (enter - 1) ** 2 * (2.6 * enter - 1)) * exit * exit;
                transformed(768, 190, -.083, pop, () => {
                    // A sound-effect burst, the kind a page prints when a lock clicks.
                    const burst = r => Array.from({ length: 28 }, (_, i) => {
                        const u = i * TAU / 28, k = i % 2 ? .66 : 1 + .14 * noise(i + 3);
                        return [Math.cos(u) * r * 1.5 * k, Math.sin(u) * r * .82 * k];
                    });
                    g.save(); g.translate(10, 12); path(burst(126), ink); g.restore();
                    path(burst(126), '#ef4b3c', ink, 7);
                    path(burst(98), gold);
                    g.transform(1, 0, -.12, 1, 0, 0);
                    g.textAlign = 'center'; g.font = '700 70px Impact, Arial';
                    g.fillStyle = ink; g.fillText('ALL CAPS', 4, 30, 250);
                    g.fillStyle = '#ffffff'; g.fillText('ALL CAPS', 0, 24, 250);
                    g.font = '700 20px Arial Black, Arial'; g.fillStyle = ink; g.fillText('CAPS LOCK: ON', 0, 58, 200);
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

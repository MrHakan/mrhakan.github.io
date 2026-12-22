// Original, code-drawn concert sets. Coordinates are a 1440 × 900 artboard;
// the stage engine frames the artwork around the title on desktop and phones.
(function () {
    'use strict';
    const TAU = Math.PI * 2;
    // t is the set's own clock (it rests while paused or hidden); at and dur are
    // the song's position and length in seconds, for sets choreographed to the track.
    // beats counts the song's own beats, period is the length of one in seconds.
    let g, t, at, dur, bass, air, a, b, c, beats, period;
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
    // Air and light shared by the sets: a bank of haze, light lying flat on a floor.
    function mist(x, y, w, h, color, opacity, seed = 0) {
        for (let i = 0; i < 14; i++) {
            const px = x + noise(seed + i + 40) * w, py = y + (noise(seed + i + 80) - 0.5) * h * 0.5;
            shine(px, py, h * (1.3 + noise(seed + i) * 2), h * (0.4 + noise(seed + i + 9) * 0.5), color, opacity * (0.4 + noise(seed + i + 120) * 0.6));
        }
    }
    // Modelling for the figures: paint inside the shape that was just filled, and
    // a crease that is thick in the middle and runs out at both ends.
    function inside(paint) { g.save(); g.clip(); paint(); g.restore(); }
    function crease(x0, y0, cx, cy, x1, y1, w, color) {
        const d = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (y0 - y1) / d * w, ny = (x1 - x0) / d * w;
        g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx + nx, cy + ny, x1, y1); g.quadraticCurveTo(cx - nx, cy - ny, x0, y0);
        g.fillStyle = color; g.fill();
    }
    function shine(x, y, rx, ry, color, opacity) {
        g.save(); g.translate(x, y); g.scale(1, ry / rx); glow(0, 0, rx, color, opacity); g.restore();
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
                    if (i) for (let j = 0; j < 130; j++) {
                        const x = 14 + noise(j + 540) * (period - 28), y = ridge(x) + 6 + noise(j + 541) * (i === 2 ? 70 : 24), h = (10 + noise(j + 542) * 16) * i;
                        for (let k = 0; k < 3; k++) path([[x - h * (.16 + k * .08), y - h * (.62 - k * .27)], [x, y - h * (1 - k * .24)], [x + h * (.16 + k * .08), y - h * (.62 - k * .27)]], i === 2 ? '#0a2038' : '#1b5a63');
                    }
                };
                const strip = layer('space-hill' + i, period, 410 - i * 100, paint);
                const shift = t * [15, 47, 116][i] % period;
                if (i) shine(720 + Math.sin(t * .05 + i) * 160, top + 74, 900, 46, '#9fefff', .2 + bass * .08);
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
                for (const x of [96, 399, 702, 1306, 1004]) {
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
            const beat = beats, step = Math.PI * beat;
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
                // The hall round the arch: velvet in the wing, lollipop trees on sugar hills.
                for (let i = 0; i < 11; i++) {
                    const x = i * 42 - 6;
                    gradient(x, 0, 42, 600, i % 2 ? '#2c0f4a' : '#35115a', i % 2 ? '#6f2080' : '#842889', true);
                    rect(x + 31, 0, 3, 600, '#ff9ad81c');
                }
                for (let i = 0; i < 6; i++) {
                    ellipse(i * 84 + 14, 30, 60, 76, i % 2 ? '#701c78' : '#852587', '#ffb3e03a', 3);
                    ellipse(i * 84 + 14, 110, 8, 12, '#ffd36a99');
                }
                mist(-60, 440, 540, 200, '#ff7cc8', .15, 3);
                for (const [x, r, fill] of [[40, 140, '#4d195f'], [330, 150, '#561b69'], [186, 128, '#692079']]) ellipse(x, 610, r, r * .72, fill, '#ff9ad83a', 3);
                for (let i = 0; i < 6; i++) {
                    const x = 30 + i * 74, y = 418 + noise(i + 60) * 78, r = 19 + noise(i + 70) * 13;
                    line([[x, y], [x, 560]], '#f3c9ea66', 5); ellipse(x, y, r, r, i % 2 ? '#a5308a' : '#6f3ab4', '#ffd7ee70', 3);
                    for (let k = 1; k < 4; k++) { g.beginPath(); g.arc(x, y, r * k / 4, k * 2, k * 2 + 3.6); g.strokeStyle = '#ffd7ee66'; g.lineWidth = 3; g.stroke(); }
                }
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
                for (let j = 0; j < 7; j++) {
                    const y = 565 + j * j * 6.9, v = 565 + (j + 1) ** 2 * 6.9, w = 40 + (y - 565) * .5, d = 40 + (v - 565) * .5;
                    for (let k = -24; k < 0; k++) if ((j + k) % 2) path([[cx + k * w, y], [cx + (k + 1) * w, y], [cx + (k + 1) * d, v], [cx + k * d, v]], '#ff9ad81a');
                }
                mist(-80, 566, 640, 80, '#ff8fd0', .24, 9); shine(330, 770, 330, 60, '#ffb0de', .2);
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
                inside(() => { shine(-6,-34,70,20,dark,.42); shine(-30,6,30,24,'#ffffff',.34); shine(0,72,58,15,dark,.4); shine(66,24,20,46,dark,.34); });
                ellipse(0,21,6,4,'#ffffff66'); crease(-6,25,0,29,6,25,1.6,dark+'99');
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
                    for (let j = 0; j < 6; j++) crease(52 - j*9,-30 - j*3,44 - j*12,-62 - j*3,10 - j*10,-84 + j,1.8,j%2 ? '#ffffff55' : dark+'77');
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
                    line(leg,ink,48); line(leg,shade,38); line(leg,trim,25); line(leg.map(([x,q]) => [x-7,q-3]),'#ffffff6e',5);
                    transformed(foot,-21-rise,s * rise * .006,1,() => {
                        g.scale(s,1);
                        icing(milk,6,[-25,14],[-26,-29],[19,-31],[22,-17],[53,-14,47,14],[33,23,-25,18]);
                        inside(() => { shine(2,14,46,9,shade,.4); shine(24,-8,14,6,'#ffffff',.9); });
                        line([[-21,8],[42,8]],shade,8); line([[-15,-19],[15,-19]],trim,10);
                        line([[14,-10],[23,-14]],ink,4);
                    });
                    const wrist = head + s * (104 + Math.cos(step * 2) * 7), lift = i === 1 ? 51 : -7;
                    const arm = [[head+s*34,y+88],[head+s*107,y+58-lift*.67],[wrist,y-17-lift]];
                    line(arm,ink,43); line(arm,shade,33); line(arm,trim,23); line(arm.map(([x,q]) => [x-5,q-5]),'#ffffff6e',4.5);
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
                inside(() => { shine(head-16,y+98,17,30,'#ffffff',.6); shine(hip+30,h-48,20,56,shade,.6); for (let j = -2; j < 3; j++) crease(hip+j*13,h-10,hip+j*16,h+2,hip+j*20,hem+4,2.4,shade+'aa'); });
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
            // The Matrix (1999): the rooftop dodge in bullet time. Neo bends back under his coat
            // while Agent Smith fires; the green code rains behind the city and through the shot.
            const st = cache.matrix || (cache.matrix = { clock: t, last: t });
            const ramp = (x, x0, x1) => Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
            // The two breakdowns of the track: the code nearly stops, the bullets hang.
            const lull = Math.max(ramp(at, 174, 180) * (1 - ramp(at, 234, 239)), ramp(at, 378, 384) * (1 - ramp(at, 410, 414)));
            st.clock += Math.min(.1, Math.max(0, t - st.last)) * (1 + 1.8 * bass) * (1 - .7 * lull);
            st.last = t;
            const hit = Math.max(0, (bass - .7) / .3), clock = st.clock;
            const GREEN = '#43ff33', LEAD = '#e0fcd9', RIM = '#9fe6a8';
            g.lineCap = 'round'; g.lineJoin = 'round';
            // Mirrored half-width katakana, the one kanji, the odd digits and marks of the film.
            const KATA = 'ﾊﾋｼﾂｳｰﾅﾐﾓﾆｻﾜｵﾘﾎﾏｴｷﾑﾃｹﾒｶﾕﾗｾﾈｽﾀﾇ', SET = KATA + KATA + '日012345789Z:."=*+<>¦｜_';
            const CW = 20, CH = 26, S = 12, R = 68;
            const pick = n => Math.floor(noise(n) * SET.length);
            function glyph(i, x, y, color) {
                const ch = SET[i], flip = i < KATA.length * 2 || '259'.includes(ch);
                g.save(); g.translate(x, y); g.scale(flip ? -1 : 1, ch === '3' ? -1 : 1);
                g.font = '700 21px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillStyle = color; g.fillText(ch, 0, 1); g.restore();
            }
            const atlas = layer('matrix:glyphs', SET.length * CW, CH * 2, () => {
                for (let i = 0; i < SET.length; i++) {
                    glyph(i, i * CW + CW / 2, CH / 2, GREEN); glyph(i, i * CW + CW / 2, CH * 1.5, LEAD);
                }
            });
            // Strings never fall: every glyph keeps its cell and the leader writes the next one down.
            const strips = layer('matrix:strips', S * CW, R * CH, () => {
                for (let s = 0; s < S; s++) for (let r = 0; r < R; r++) {
                    if (noise(s * 131 + r * 7.7) < .9) glyph(pick(s * 57 + r * 3.1), s * CW + CW / 2, r * CH + CH / 2, GREEN);
                }
            });
            const leaders = [];
            function rain(seed, x0, step, count, scale, base, keep, top = 0, skip = []) {
                if (!atlas || !strips) return;
                const cw = CW * scale, ch = CH * scale, rows = Math.min(R, Math.ceil((900 - top) / ch));
                for (let i = 0; i < count; i++) {
                    const x = x0 + i * step;
                    if (noise(i * 1.37 + seed) > keep || skip.some(([l, r]) => x > l && x < r)) continue;
                    const speed = 5 + noise(i + seed + .5) * 9;
                    const L = 8 + Math.floor(noise(i + seed + .25) * 22), total = rows + L + Math.floor(noise(i + seed + .75) * 34);
                    const pos = clock * speed + noise(i + seed + .1) * total * 3, cycle = Math.floor(pos / total);
                    const head = Math.floor(pos - cycle * total), strip = Math.floor(noise(i * 7.3 + cycle * 1.71 + seed) * S);
                    for (let k = 0; k < 4; k++) {
                        const r0 = Math.max(0, head - L + Math.floor(k * L / 4)), r1 = Math.min(rows, head - L + Math.floor((k + 1) * L / 4));
                        if (r1 <= r0) continue;
                        g.globalAlpha = Math.min(1, base * (.12 + .88 * ((k + 1) / 4) ** 1.7) * (1 + .5 * bass));
                        g.drawImage(strips, strip * CW, r0 * CH, CW, (r1 - r0) * CH, x, top + r0 * ch, cw, (r1 - r0) * ch);
                    }
                    if (head < rows) {
                        const lead = noise(i * 3.7 + cycle + seed) < .45, gi = pick(i * 11 + head * .37 + seed);
                        g.globalAlpha = Math.min(1, base * 1.5 + .15);
                        g.drawImage(atlas, gi * CW, lead ? CH : 0, CW, CH, x, top + head * ch, cw, ch);
                        if (lead) leaders.push([x + cw / 2, top + head * ch + ch / 2, cw, base]);
                    }
                }
                g.globalAlpha = 1;
            }
            function flare() {
                // White-hot leaders bloom, harder on the kick.
                g.save(); g.globalCompositeOperation = 'lighter';
                for (const [x, y, w, base] of leaders) glow(x, y, w * (.9 + 1.3 * bass), GREEN, Math.min(.8, base * (.45 + .8 * bass)));
                g.restore(); leaders.length = 0;
            }
            // A green-cast night over the city: low cloud lit from below.
            const sky = () => {
                gradient(0, 0, 1440, 700, '#010302', '#173523');
                glow(1010, 600, 680, '#4b8a5c', .5); glow(1060, 640, 330, '#b9e4b4', .22);
                for (let i = 0; i < 70; i++) {
                    const x = noise(i + 3) * 1600 - 80, y = 60 + noise(i + 9) ** .7 * 470;
                    ellipse(x, y, 90 + noise(i + 5) * 260, 5 + noise(i + 7) * 16, rgba('#7fae86', .025 + noise(i + 1) * .05 * (y / 500)));
                }
                const shade = g.createLinearGradient(0, 0, 760, 0);
                shade.addColorStop(0, 'rgba(0,0,0,.8)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
                rect(0, 0, 760, 700, shade);
            };
            const heaven = layer('matrix:sky', 1440, 700, sky);
            if (heaven) g.drawImage(heaven, 0, 0); else sky();
            rain(11, -4, 12.5, 116, .55, .55, .62);
            flare();
            // Towers in three hazy depths, the government roof and its parapet.
            const city = () => {
                for (let depth = 0; depth < 3; depth++) {
                    const tone = ['#2a4a35', '#16291d', '#0a140e'][depth], w0 = [46, 70, 110][depth];
                    let x = -30 + depth * 23;
                    for (let i = 0; x < 1470; i++) {
                        const seed = i * 3.1 + depth * 41, w = w0 * (.7 + noise(seed) * .8);
                        const tall = Math.max(0, 1 - Math.abs(x - 1080) / 620);
                        const y = 560 - depth * 10 - (60 + 300 * tall * noise(seed + 2) + 70 * noise(seed + 4)) * (1 - depth * .12);
                        rect(x, y, w - 3, 700 - y, tone);
                        if (noise(seed + 6) > .6) {
                            rect(x + w * .3, y - 16, w * .4, 16, tone); rect(x + w * .48, y - 48, 2, 34, tone);
                            glow(x + w * .49, y - 48, 7, '#ff6a4a', .55); rect(x + w * .48 - 1, y - 49, 4, 3, '#ffb0a0');
                        }
                        rect(x + w - 6, y, 3, 700 - y, rgba(RIM, .12 - depth * .03));
                        rect(x, y, w - 3, 2, rgba(RIM, .3 - depth * .08));
                        for (let wy = y + 9; wy < 690; wy += 9 + depth * 3) for (let wx = x + 5; wx < x + w - 9; wx += 7 + depth * 3) {
                            const on = noise(wx * 1.3 + wy * .71 + depth);
                            if (on > .74) rect(wx, wy, 3 + depth, 3 + depth, rgba(on > .97 ? '#f1ffe6' : '#a8d8a0', (on - .7) * (1.2 - depth * .3)));
                        }
                        x += w;
                    }
                    gradient(0, 420, 1440, 280, 'rgba(60,110,75,0)', rgba('#3c6e4b', .22 - depth * .06));
                }
                // The parapet and the roof itself, wet concrete under a green sky.
                gradient(0, 640, 1440, 52, '#1f3326', '#0c1610');
                rect(0, 638, 1440, 4, '#4d7a5a'); rect(0, 642, 1440, 3, '#050a07');
                for (let x = 20; x < 1440; x += 92) rect(x, 645, 2, 46, '#0a130d');
                gradient(0, 692, 1440, 208, '#152519', '#030604');
                for (let i = -14; i <= 14; i++) line([[1000 + i * 70, 692], [1000 + i * 260, 900]], 'rgba(120,170,130,.07)', 1.5);
                for (let j = 0; j < 7; j++) rect(0, 692 + j * j * 4.6, 1440, 1.5, 'rgba(120,170,130,.06)');
                // Sky light pooled on the wet roof behind the two of them.
                transformed(1030, 760, 0, 1, () => { g.scale(1, .16); glow(0, 0, 560, '#8fcf98', .22); });
                for (let i = 0; i < 160; i++) {
                    const x = 300 + noise(i + 70) * 1140, y = 700 + noise(i + 71) ** 1.6 * 200;
                    rect(x, y, 6 + noise(i + 72) * 60, 1.5, rgba('#b9e4b4', .04 + noise(i + 73) * .07));
                }
                // A stair house and an air handler on the dark side of the roof.
                path([[90, 700], [90, 470], [340, 470], [340, 700]], '#07100a'); rect(90, 466, 252, 6, '#203a29');
                rect(196, 560, 74, 140, '#030705'); rect(196, 560, 74, 3, '#183021');
                path([[430, 712], [430, 598], [600, 598], [600, 712]], '#0a150e'); rect(430, 596, 170, 4, '#2c4c36');
                ellipse(515, 650, 40, 40, '#040806', '#1b3324', 3);
                for (let k = 0; k < 6; k++) line([[515, 650], [515 + 36 * Math.cos(k * 1.05), 650 + 36 * Math.sin(k * 1.05)]], '#1b3324', 3);
                // The lamp over the stair door, pipes along the wall, and what the rain left behind.
                for (let j = 0; j < 9; j++) rect(92, 486 + j * 24, 246, 1.5, '#12241a');
                line([[340, 520], [372, 520], [372, 706]], '#1b3324', 9); line([[338, 518], [370, 518], [370, 706]], '#3c6e4b', 2);
                line([[104, 466], [104, 372], [176, 372]], '#14281c', 5); for (let j = 0; j < 5; j++) line([[96, 384 + j * 18], [112, 384 + j * 18]], '#2c4c36', 2);
                path([[214, 700], [252, 700], [380, 760], [150, 760]], rgba('#b9e4b4', .1));
                glow(233, 550, 120, '#c9f0b8', .42); rect(218, 542, 30, 7, '#eaffdc'); rect(260, 632, 5, 12, '#7fae86');
                for (let i = 0; i < 9; i++) {
                    const x = 40 + noise(i + 140) * 760, y = 730 + noise(i + 141) * 140, w = 50 + noise(i + 142) * 90;
                    shine(x, y, w * 1.2, w * .13, '#4d7a5a', .4); shine(x + w * .2, y, w * .6, w * .06, '#b9e4b4', .3);
                }
                mist(430, 545, 150, 100, '#8fcf98', .045, 88); mist(-40, 690, 760, 60, '#6fae7c', .12, 95);
                // Spent brass from the pistols he has just emptied.
                for (let i = 0; i < 26; i++) {
                    const x = 820 + noise(i + 90) * 420, y = 792 + noise(i + 91) * 70;
                    transformed(x, y, noise(i + 92) * 3, 1, () => { rect(-6, -2, 12, 4, '#7d6a2e'); rect(-6, -2, 12, 1.5, '#e6cf7a'); });
                }
                const shade = g.createLinearGradient(0, 0, 700, 0);
                shade.addColorStop(0, 'rgba(0,0,0,.72)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
                rect(0, 300, 700, 600, shade);
            };
            const roof = layer('matrix:city', 1440, 900, city);
            if (roof) g.drawImage(roof, 0, 0); else city();
            rain(53, 3, 24, 60, .85, .26, .4);
            flare();
            // Neo, hip at the origin, facing the Agent: knees forward, back arched, head thrown back.
            const COAT = '#060a07', CLOTH = '#1d2e23', SKIN = '#aac3a6', SHADE = '#4a614e', HAIR = '#020302';
            const rimLine = (pts, alpha = .6, w = 2.5) => line(pts, rgba(RIM, alpha), w);
            function curve(fill, start, ...segments) {
                g.beginPath(); g.moveTo(...start);
                for (const v of segments) v.length === 2 ? g.lineTo(...v) : v.length === 4 ? g.quadraticCurveTo(...v) : g.bezierCurveTo(...v);
                g.closePath(); g.fillStyle = fill; g.fill();
            }
            // A limb lit from behind: a pale stroke, then the dark one nudged off it leaves the rim.
            function limb(points, color, width, rim = .6) {
                line(points, rgba(RIM, rim), width);
                line(points.map(([x, y]) => [x - 2.6, y + 2.6]), color, width - 1);
            }
            function boot(x, y) {
                // Knee-high buckled boots with a heavy toe.
                curve(rgba(RIM, .45), [x - 15, y - 46], [x + 15, y - 46], [x + 18, y - 12], [x + 46, y - 10, x + 48, y + 4], [x + 48, y + 8], [x - 17, y + 8]);
                curve('#030504', [x - 17, y - 44], [x + 12, y - 44], [x + 15, y - 9], [x + 42, y - 7, x + 45, y + 5], [x + 45, y + 8], [x - 17, y + 8]);
                for (let k = 0; k < 4; k++) line([[x - 14, y - 38 + k * 9], [x + 12, y - 40 + k * 9]], '#3d5c47', 2);
            }
            const neoBack = () => {
                // Far arm thrown down and back, mostly behind the coat.
                limb([[-118, 0], [-160, 46], [-192, 92]], '#030504', 21, .25);
                ellipse(-196, 102, 9, 13, SHADE);
            };
            const neoFront = () => {
                // Both legs: black combat trousers, knees driven forward, boots planted.
                limb([[-6, 2], [58, 90], [24, 150]], '#121d16', 32, .45);
                boot(26, 172);
                limb([[6, 4], [96, 66], [62, 148]], CLOTH, 36, .8);
                line([[30, 20], [92, 70], [70, 132]], 'rgba(0,0,0,.35)', 3);
                for (let k = 0; k < 4; k++) { crease(74 + k * 5, 38 + k * 14, 88 + k * 2, 50 + k * 13, 104 - k * 5, 50 + k * 16, 2.4, 'rgba(0,0,0,.55)'); crease(72 + k * 5, 35 + k * 14, 86 + k * 2, 46 + k * 13, 102 - k * 5, 46 + k * 16, 1.2, rgba(RIM, .3)); }
                for (let k = 0; k < 3; k++) crease(28 + k * 14, 4 + k * 10, 32 + k * 13, 22 + k * 9, 22 + k * 14, 34 + k * 9, 1.6, rgba(RIM, .22));
                boot(64, 172);
                // Torso inside the coat, chest up to the sky, shoulders dropped back.
                curve(rgba(RIM, .9), [30, 16], [-10, 26], [-60, 24, -104, 16, -132, 10], [-146, 2, -148, -16, -138, -22],
                    [-112, -46, -80, -56, -52, -52], [-18, -44, 14, -24, 32, -4]);
                curve(COAT, [28, 18], [-10, 28], [-60, 26, -104, 18, -132, 12], [-148, 4, -150, -14, -140, -19],
                    [-112, -42, -80, -52, -52, -48], [-20, -40, 11, -22, 28, -2]);
                inside(() => { shine(-70, -48, 84, 15, RIM, .4); for (let k = 0; k < 7; k++) crease(-124 + k * 20, -18 + k % 2 * 5, -112 + k * 20, 2, -118 + k * 20, 24, 2.2, k % 2 ? rgba(RIM, .24) : 'rgba(0,0,0,.6)'); });
                // The black top under the open coat and the holster harness across it.
                curve('#121c15', [14, -20], [-16, -38, -52, -48, -82, -46], [-100, -32], [-60, -28, -26, -22, 4, -6]);
                line([[-40, -42], [-90, -36]], '#2b3f31', 3); line([[-66, -48], [-72, -28]], '#2b3f31', 3);
                line([[-104, -32], [-78, -20], [-30, -12], [16, 0]], '#1e3125', 3);
                // Neck and head, thrown back: chin to the sky, crown towards the roof.
                line([[-132, -10], [-152, -4]], SHADE, 20);
                rimLine([[-134, -22], [-154, -16]], .6, 2);
                transformed(-178, 6, 0, 1.08, () => {
                    ellipse(0, 0, 25, 23, SKIN);
                    curve(SKIN, [-20, -12], [-12, -22], [-6, -24], [0, -34], [6, -32], [12, -24], [20, -22], [28, -18], [26, -6], [2, -4]);
                    shine(2, -25, 20, 5, '#f0ffe8', .6); shine(14, -3, 13, 7, '#22362a', .6); crease(13, -23, 15, -18, 13, -13, 1.4, '#22362acc'); crease(4, -22, 8, -14, 6, -6, 1.2, '#22362a99');
                    curve(SHADE, [20, -8], [28, -16], [30, -4], [18, 6]);
                    // Short dark hair over the crown and the back of the head.
                    curve(HAIR, [-16, -18], [-30, -10, -30, 14, -16, 22], [0, 28, 18, 22, 24, 10], [12, 8], [-2, 2, -12, -6, -16, -18]);
                    g.beginPath(); g.moveTo(-16, -18); g.bezierCurveTo(-30, -10, -30, 14, -16, 22);
                    g.strokeStyle = rgba(RIM, .45); g.lineWidth = 2; g.stroke();
                    for (let k = 0; k < 5; k++) line([[-20 + k * 2, -8 + k * 5], [-6 + k * 5, 8 + k * 3]], 'rgba(120,170,130,.18)', 1.5);
                    ellipse(6, 4, 5, 7, SHADE);
                    // Small, slim oval lenses on a thin frame.
                    line([[-8, -24], [6, 2]], '#010201', 2);
                    ellipse(-9, -26, 8, 4.2, '#000', '#24302a', 1.5);
                    rect(-13, -28, 4, 1.5, rgba(LEAD, .95));
                    rimLine([[-20, -13], [-12, -23], [-6, -25], [0, -35], [6, -33], [12, -25], [20, -23], [28, -19]], .9, 2);
                });
                // Near arm flung up and back, fingers spread.
                limb([[-104, -28], [-146, -86], [-196, -112]], COAT, 24, .7);
                ellipse(-206, -116, 12, 9, SKIN);
                for (let k = 0; k < 4; k++) line([[-210, -118], [-230 + k * 2, -134 + k * 7]], SKIN, 4);
                line([[-200, -110], [-214, -100]], SKIN, 4);
            };
            const NX = 1040, NY = 580, K = 1.3;
            const neoB = layer('matrix:neo-b', 480, 450, () => transformed(320, 200, 0, K, neoBack));
            const neoF = layer('matrix:neo-f', 480, 450, () => transformed(320, 200, 0, K, neoFront));
            glow(NX - 230, NY - 10, 190, '#9fe6a8', .16);
            ellipse(NX - 90, NY + 230, 300, 20, 'rgba(0,4,2,.75)');
            ellipse(1325, 782, 84, 11, 'rgba(0,4,2,.75)');
            if (neoB) g.drawImage(neoB, NX - 320, NY - 200); else transformed(NX, NY, 0, K, neoBack);
            // The floor-length coat hangs off his back in two tails; the air lifts and ripples them.
            transformed(NX, NY, 0, K, () => {
                const hem = [];
                for (let j = 0; j <= 16; j++) {
                    const u = j / 16, x = -290 + u * 290, lift = (1 - u) ** 2 * (30 + 70 * air);
                    const notch = 40 * Math.exp(-(((x + 120) / 30) ** 2));
                    hem.push([x + Math.sin(t * 1.3 + j) * 5 * (.4 + air), 168 - lift - notch + Math.sin(t * 2.1 + j * 1.4) * (4 + 9 * air)]);
                }
                const fold = g.createLinearGradient(0, -20, 0, 175);
                fold.addColorStop(0, '#132317'); fold.addColorStop(.45, '#08110b'); fold.addColorStop(1, '#030604');
                const top = () => { g.moveTo(-132, 14); g.bezierCurveTo(-180, 20 - 10 * air, -250, 50 - 30 * air, hem[0][0], hem[0][1]); };
                g.beginPath(); g.moveTo(10, 30); g.lineTo(-60, 30); g.lineTo(-132, 14);
                g.bezierCurveTo(-180, 20 - 10 * air, -250, 50 - 30 * air, hem[0][0], hem[0][1]);
                hem.forEach(([x, y]) => g.lineTo(x, y));
                g.lineTo(2, 140); g.closePath(); g.fillStyle = fold; g.fill();
                for (let k = 0; k < 8; k++) {
                    const [hx, hy] = hem[1 + k * 2], ax = -130 + k * 18;
                    g.beginPath(); g.moveTo(ax, 18 + k * 2); g.quadraticCurveTo(ax - 30 + Math.sin(t + k) * 12 * (.3 + air), 80, hx, hy - 3);
                    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 7; g.stroke();
                    g.strokeStyle = rgba(RIM, .12 + .1 * air); g.lineWidth = 1.5; g.stroke();
                }
                line(hem, rgba(RIM, .45), 2);
                g.beginPath(); top(); g.strokeStyle = rgba(RIM, .6); g.lineWidth = 2.5; g.stroke();
            });
            if (neoF) g.drawImage(neoF, NX - 320, NY - 200); else transformed(NX, NY, 0, K, neoFront);
            // Agent Smith at the edge of the roof: suit, tie, earpiece, the pistol held out.
            const agent = () => {
                const SUIT = '#0c1510';
                line([[1338, 600], [1352, 700], [1354, 778]], '#08100b', 30);
                line([[1322, 600], [1312, 700], [1302, 778]], SUIT, 32);
                for (const x of [1300, 1352]) path([[x - 38, 792], [x - 30, 778], [x + 14, 776], [x + 16, 798], [x - 40, 800]], '#020403');
                path([[1288, 448], [1360, 450], [1372, 612], [1356, 646], [1296, 646], [1286, 604]], SUIT);
                inside(() => { shine(1364, 520, 16, 110, RIM, .3); shine(1322, 560, 20, 60, '#000000', .5); for (const [y, k] of [[540, -14], [552, 2], [566, 16]]) { crease(1322, 548, 1342, y + k * .4, 1366, y + k, 2.4, 'rgba(0,0,0,.6)'); crease(1324, 545, 1344, y - 4 + k * .4, 1366, y - 5 + k, 1.1, rgba(RIM, .3)); } });
                rimLine([[1360, 452], [1372, 612]], .5, 3);
                path([[1290, 452], [1308, 452], [1302, 540]], '#cfdccb'); line([[1298, 456], [1300, 532]], '#030504', 6);
                line([[1300, 452], [1322, 520], [1318, 600]], '#16241a', 2);
                line([[1342, 462], [1352, 540], [1348, 606]], '#08100b', 22); ellipse(1347, 614, 7, 10, '#2c3d31');
                rect(1308, 422, 22, 30, SHADE);
                ellipse(1318, 398, 26, 32, SKIN); inside(() => { shine(1338, 408, 13, 30, '#22362a', .7); shine(1303, 380, 13, 8, '#eaffe4', .5); });
                path([[1294, 390], [1284, 412], [1294, 414], [1296, 430], [1312, 432], [1302, 402]], SKIN); line([[1294, 418], [1304, 419]], '#22362a', 1.8); crease(1306, 408, 1311, 416, 1308, 424, 1.4, '#22362a99'); shine(1306, 430, 12, 4, '#22362a', .6);
                path([[1294, 380], [1302, 368], [1322, 366], [1340, 376], [1344, 398], [1336, 392], [1312, 378]], '#030504');
                rimLine([[1322, 367], [1340, 375], [1344, 400], [1342, 424]], .6, 2.5);
                rect(1288, 389, 24, 9, '#000'); line([[1310, 392], [1330, 398]], '#000', 2.5);
                rect(1292, 390, 8, 2, rgba(LEAD, .8));
                ellipse(1331, 403, 5, 8, SHADE); ellipse(1330, 403, 3, 3, '#050806');
                const coil = Array.from({ length: 22 }, (_, k) => [1333 + 3 * Math.sin(k * 1.9), 406 + k * 2.1]);
                line(coil, 'rgba(225,240,225,.8)', 1.2);
                line([[1300, 462], [1250, 488], [1206, 498]], SUIT, 22); rimLine([[1302, 452], [1250, 478], [1210, 488]], .4, 2);
                rect(1206, 491, 7, 16, '#cfdccb'); ellipse(1200, 500, 11, 10, SKIN);
                path([[1124, 484], [1196, 484], [1198, 498], [1124, 498]], '#1c241f'); rect(1124, 484, 72, 2, '#7d9585');
                path([[1186, 496], [1200, 496], [1204, 526], [1190, 528]], '#101612');
            };
            const smith = layer('matrix:agent', 320, 480, () => transformed(-1130, -340, 0, 1, agent));
            // He stands a few steps further back, so a touch smaller.
            transformed(1325, 780, 0, .92, () => {
                if (smith) g.drawImage(smith, 1130 - 1325, 340 - 800); else transformed(-1325, -800, 0, 1, agent);
            });
            // Bullet time: slugs crawl past his chest, each dragging rings of bent air.
            const MX = 1140, MY = 496;
            g.save(); g.globalCompositeOperation = 'lighter';
            if (bass > .5) {
                const f = (bass - .5) / .5;
                glow(MX, MY, 40 + 70 * f, '#ffd27a', .7 * f); star(MX - 8, MY, 16 + 30 * f, rgba('#fff4c8', .9 * f), t * 3, 6);
            }
            for (let i = 0; i < 5; i++) {
                const p = (clock * .055 + i * .21 + noise(i + 30) * .1) % 1, lane = [-70, -40, -15, 10, -100][i];
                const x = MX - 20 - p * 760, y = MY + lane * p, back = Math.min(260, p * 760);
                const trail = g.createLinearGradient(x + back, y - lane * back / 760, x, y);
                trail.addColorStop(0, rgba(LEAD, 0)); trail.addColorStop(1, rgba(LEAD, .35 + .25 * bass));
                line([[x + back, y - lane * back / 760], [x, y]], trail, 2);
                for (let k = 1; k < 8; k++) {
                    const d = k * 19;
                    if (d > back) break;
                    const ry = (5 + k * 3.6) * (1 + .9 * bass + .2 * Math.sin(t * 4 - k)), cx = x + d;
                    ellipse(cx, y - lane * d / 760, 2.5 + k * .9, ry, null, rgba(RIM, (.5 - k * .055) * (.6 + .6 * bass)), 1.5);
                }
                glow(x, y, 16 + 14 * bass, '#ffe7a8', .5);
                g.globalCompositeOperation = 'source-over';
                ellipse(x, y, 9, 3.6, '#9a7a35'); ellipse(x - 3, y - 1, 5, 1.4, '#fff0c0');
                g.globalCompositeOperation = 'lighter';
            }
            g.restore();
            // Shell casings tumbling in slow motion.
            for (let i = 0; i < 7; i++) {
                const p = (clock * .03 + noise(i + 50)) % 1;
                const x = 1100 + noise(i + 51) * 120 - p * 140, y = 470 - Math.sin(p * Math.PI) * 120 + p * 260 + noise(i + 52) * 40;
                transformed(x, y, clock * (1 + noise(i)) * 2, 1, () => { rect(-6, -2, 12, 4, '#8a7432'); rect(-6, -2, 12, 1.5, '#f1dc8c'); });
            }
            // Deja vu on the big hits: a black cat crosses the parapet, then crosses it again.
            if (hit > 0) {
                const cat = (x, alpha) => transformed(x, 638, 0, 1, () => {
                    g.globalAlpha = alpha; const step = Math.sin(at * 9) * 5;
                    ellipse(0, -18, 24, 11, '#000'); ellipse(25, -30, 10, 9, '#000');
                    path([[20, -37], [22, -48], [27, -38]], '#000'); path([[28, -37], [32, -48], [34, -36]], '#000');
                    for (const [lx, s] of [[-16, 1], [-8, -1], [12, 1], [18, -1]]) line([[lx, -12], [lx + s * step, 0]], '#000', 4);
                    g.beginPath(); g.moveTo(-22, -20); g.quadraticCurveTo(-44, -26, -40, -52); g.strokeStyle = '#000'; g.lineWidth = 4; g.stroke();
                    rimLine([[-20, -29], [10, -29], [22, -39]], .6, 1.5); g.globalAlpha = 1;
                });
                const cx = 570 + (at * 40) % 170;
                cat(cx, Math.min(1, hit * 2)); cat(cx - 70, hit * .45);
                // The code tears: slices of the world slip sideways for a frame.
                if (roof) for (let j = 0; j < 4; j++) {
                    const y = 120 + noise(Math.floor(at * 8) + j * 13) * 640, h = 6 + noise(j + Math.floor(at * 8)) * 26;
                    g.globalAlpha = .55 * hit;
                    g.drawImage(roof, 0, y, 1440, h, (noise(j * 5 + Math.floor(at * 8)) - .5) * 60 * hit, y, 1440, h);
                    rect(0, y, 1440, 2, rgba(GREEN, .5 * hit));
                }
                g.globalAlpha = 1;
            }
            // The near plane of code falls through the shot itself.
            rain(97, 560, 46, 20, 1.2, .42, .55, 0, [[740, 1090], [1270, 1360]]);
            flare();
        },
        disco() {
            const club = () => {
                gradient(0, 0, 1440, 585, '#090924', '#450f45');
                for (let i = 0; i < 16; i++) {
                    gradient(i * 92, 50, 90, 492, '#0c0b30', '#3f1347'); rect(i * 92 + 89, 50, 2, 492, '#060515');
                    const y = 120 + noise(i + 5) * 90; glow(i * 92 + 45, y + 130, 120, i % 2 ? a : b, .16); rect(i * 92 + 43, y, 4, 260, rgba(i % 2 ? a : b, .34));
                }
                for (const x of [60, 214]) for (let j = 0; j < 3; j++) {
                    const y = 176 + j * 122;
                    gradient(x - 56, y, 112, 118, '#1b1a38', '#0a0920', true); g.strokeStyle = '#4a4a7c'; g.lineWidth = 2; g.strokeRect(x - 56, y, 112, 118);
                    for (const [r, fill] of [[46, '#0b0a1f'], [38, '#1d1c3d'], [16, '#090818']]) ellipse(x, y + 59, r, r, fill, '#5b5a92', 2);
                }
                glow(683, 466, 409, a, .58); glow(1290, 438, 372, b, .57); mist(-60, 510, 1560, 120, a, .16, 14);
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
            for (let i = -12; i < 45; i++) {
                const x = 295 + i * 26, y = 500 + noise(i + 3) * 41 + Math.sin(t * 5 + i) * 8 - bass * 18;
                const ink = i % 2 ? '#110b29' : '#080c20', wave = Math.sin(t * 3 + i) * 18;
                ellipse(x, y, 15, 18, ink);
                path([[x - 27, 580], [x - 21, y + 25], [x, y + 9], [x + 22, y + 25], [x + 29, 580]], ink);
                g.beginPath(); g.arc(x, y, 16, -2.5, -.4); g.strokeStyle = rgba(i % 3 ? b : a, .55); g.lineWidth = 2; g.stroke();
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
                    const pulse = .5 + .5 * Math.cos(Math.hypot(row, k) * 1.8 - beats * Math.PI);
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
                            // drawn once at twice the size: ninety turned letters a frame are slow as type
                            const ch = phrase[j % phrase.length], ink = front ? c : a;
                            if (ch === ' ') return;
                            const type = layer('disco-type' + ch + front, 72, 72, () => { g.scale(2, 2); text(ch, 18, 27, 25, ink, 'Arial', 'center'); });
                            if (type) g.drawImage(type, -18, -18, 36, 36); else text(ch, 0, 9, 25, ink, 'Arial', 'center');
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
            const beat = beats, cycle = beat * Math.PI / 4;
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
                mist(60,640,520,200,'#8fd4e6',.13,61); shine(250,770,300,44,'#ff7a3a',.32); shine(560,700,190,24,'#ffb27a',.24);
                gradient(0,634,1440,266,'#030e1800','#020411c7');
                for (const [y,h] of [[792,34],[838,46]]) {
                    const run = alloy(0,y,0,y+h,['#16324a','#3f7f9b','#0a1a2c','#04101d']);
                    rect(-10,y,560,h,run); rect(-10,y+h*.24,560,2,'#a8f4ff55');
                    for (const x of [70,268,470]) { rect(x,y-7,26,h+14,'#0a1a2c'); rect(x,y-7,4,h+14,'#5b9ab3'); for (const v of [y-1,y+h-3]) ellipse(x+15,v,3,3,'#8fc4d6'); }
                }
                for (const [x,p] of [[170,-.7],[376,.5]]) {
                    rect(x-5,760,10,36,'#0a1a2c'); ellipse(x,740,27,27,'#0a1a2c','#5b9ab3',4); ellipse(x,740,20,20,'#d7eef2');
                    for (let k = -3; k <= 3; k++) line([[x+15*Math.sin(k*.6),740-15*Math.cos(k*.6)],[x+19*Math.sin(k*.6),740-19*Math.cos(k*.6)]],'#0a1a2c',2);
                    line([[x,740],[x+15*Math.sin(p),740-15*Math.cos(p)]],'#d8402a',3);
                }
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
            // Deadpool, the 2013 High Moon game: the merc leans out of his own comic panel,
            // grabs the border and talks to the player. Cel shading, halftone, heavy ink.
            const ink = '#130a0c', red = '#cf1b2b', dark = '#86101d', lite = '#ff6a62', black = '#1d1719';
            const cream = '#fbf1d9', yellow = '#ffd73b', steelC = '#cfd6dc';
            const panel = [[648,118],[1402,92],[1414,836],[664,852]];
            function shape(fill, weight, start, ...segments) {
                g.beginPath(); g.moveTo(...start);
                for (const s of segments) {
                    if (s.length === 2) g.lineTo(...s);
                    else if (s.length === 4) g.quadraticCurveTo(...s);
                    else g.bezierCurveTo(...s);
                }
                g.closePath();
                if (fill) { g.fillStyle = fill; g.fill(); }
                if (weight) { g.strokeStyle = ink; g.lineWidth = weight; g.stroke(); }
            }
            const dots = (x0, y0, w, h, step, size, color) => {
                for (let y = y0, row = 0; y < y0 + h; y += step * .87, row++) for (let x = x0 + (row % 2) * step / 2; x < x0 + w; x += step) {
                    const r = size(x, y); if (r > .3) ellipse(x, y, r, r, color);
                }
            };
            g.lineJoin = 'round'; g.lineCap = 'round';
            function page() {
                g.lineJoin = 'round'; g.lineCap = 'round';
                gradient(0, 0, 1440, 900, '#1a080b', '#0c0506');
                // Two dim panels under the title: the logo and a city at night.
                for (const [x, y, w, h] of [[40, 40, 560, 380], [40, 446, 580, 416]]) {
                    rect(x, y, w, h, '#2a0b11'); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
                    if (y < 400) for (let i = 0; i < 28; i += 2) path([[300, 228], [300 + Math.cos(i * TAU / 28) * 420, 228 + Math.sin(i * TAU / 28) * 420], [300 + Math.cos((i + 1) * TAU / 28) * 420, 228 + Math.sin((i + 1) * TAU / 28) * 420]], '#42101a');
                    else { gradient(x, y, w, h, '#1c0a16', '#6b1a1e'); glow(470, 560, 170, '#e0b98a', .3); ellipse(470, 560, 52, 52, '#d9b98c'); ellipse(456, 548, 9, 9, '#c09c70'); ellipse(486, 574, 13, 12, '#c09c70'); }
                    dots(x, y, w, h, 14, (u, v) => 1 + 3.5 * ((u - x) / w), y < 400 ? '#3d0f17' : '#3a0f1a');
                    g.restore(); g.strokeStyle = '#6b5a48'; g.lineWidth = 6; g.strokeRect(x, y, w, h);
                }
                transformed(300, 228, -.08, 1, () => {
                    ellipse(0, 0, 150, 150, '#5c0f19', '#0a0405', 12);
                    for (const s of [-1, 1]) shape('#0d0607', 0, [s * 18, -132], [s * 120, -96, s * 132, 70, s * 18, 132], [s * 18, -132]);
                    for (const s of [-1, 1]) shape('#d9cdb8', 0, [s * 34, -12], [s * 74, -34, s * 98, -8], [s * 70, 12, s * 34, -12]);
                });
                for (let i = 0; i < 15; i++) { const h = 150 + noise(i + 90) * 130; rect(44 + i * 38, 859 - h, 35, h, '#3b0f18'); if (i % 4 === 1) rect(60 + i * 38, 829 - h, 3, 30, '#3b0f18'); }
                for (let i = 0; i < 12; i++) {
                    const x = 50 + i * 48, h = 60 + noise(i + 3) * 170;
                    rect(x, 862 - h, 40, h, '#170609');
                    for (let j = 0; j < h / 22 - 1; j++) if (noise(i * 7 + j) > .55) rect(x + 8 + (j % 2) * 14, 870 - h + j * 22, 8, 10, noise(i * 3 + j) > .6 ? '#d08a3c' : '#7a2a22');
                    rect(x, 862 - h, 40, 2, '#a8454044');
                }
                // Rain across the panel, and tape on the corners of the page.
                for (let i = 0; i < 70; i++) { const x = 60 + noise(i + 95) * 550, y = 452 + noise(i + 96) * 360; line([[x, y], [x - 8, y + 32]], '#ffd9c01f', 2); }
                g.strokeStyle = '#6b5a48'; g.lineWidth = 6; g.strokeRect(40, 446, 580, 416);
                for (const [x, y, r] of [[44, 44, -.7], [596, 416, -.7], [44, 858, .7]]) transformed(x, y, r, 1, () => { rect(-44, -14, 88, 28, '#d9c49a30'); rect(-44, -14, 88, 2, '#fff2cf30'); });
                // The hero panel: a hot burst, speed rays, halftone and a skyline.
                g.save(); path(panel, '#d8262c'); g.clip();
                const burst = g.createRadialGradient(950, 320, 20, 950, 360, 720);
                burst.addColorStop(0, '#fff3a6'); burst.addColorStop(.22, yellow); burst.addColorStop(.55, '#ff8a1e'); burst.addColorStop(1, '#c81c2a');
                rect(600, 60, 860, 820, burst);
                for (let i = 0; i < 44; i++) transformed(950, 330, i * TAU / 44, 1, () => {
                    if (i % 2) path([[60, 0], [900, -26], [900, 26 + noise(i) * 30]], 'rgba(255,255,220,.22)');
                    else path([[160, 0], [900, -14], [900, 18]], 'rgba(160,20,30,.18)');
                });
                dots(600, 60, 860, 820, 15, (x, y) => Math.min(5.5, Math.hypot(x - 950, y - 340) / 90), 'rgba(150,14,30,.45)');
                for (let i = 0; i < 16; i++) {
                    const x = 640 + i * 52, h = 70 + noise(i + 41) * 160;
                    rect(x, 852 - h, 46, h, '#7a0f1d'); rect(x + 40, 852 - h, 6, h, ink);
                    for (let j = 0; j < h / 24 - 1; j++) if (noise(i * 5 + j + 9) > .5) rect(x + 9 + (j % 2) * 16, 862 - h + j * 24, 9, 11, '#ffb347');
                }
                g.restore();
                path(panel, null, ink, 16); path(panel, null, cream, 7);
            }
            function hilt(x0, y0, x1, y1) {
                // A katana grip: black wrap with pale diamonds, a round guard and a pommel cap.
                const a = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
                transformed(x0, y0, a, 1, () => {
                    shape(black, 5, [0, -13], [len, -11], [len, 11], [0, 13]);
                    for (let s = 12; s < len - 10; s += 22) path([[s, 0], [s + 11, -8], [s + 22, 0], [s + 11, 8]], '#e9dcc0', ink, 2);
                    rect(len - 6, -13, 14, 26, '#8d8f96'); g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(len - 6, -13, 14, 26);
                    ellipse(-4, 0, 9, 30, '#3a3436', ink, 4);
                });
            }
            function figure() {
                g.lineJoin = 'round'; g.lineCap = 'round';
                // The sheathed katana over his left shoulder, the empty scabbard's mouth on the right.
                transformed(812, 452, -2.1, 1, () => shape('#2b2326', 5, [0, -16], [90, -16], [90, 16], [0, 16]));
                hilt(790, 420, 712, 262);
                ellipse(1100, 430, 20, 12, '#2b2326', ink, 5); ellipse(1100, 430, 10, 5, ink);
                // Torso, black side panels, cel shadow and halftone in the shade.
                shape(red, 7, [760,470], [820,440,880,420,905,392], [985,390], [1010,420,1080,438,1135,470], [1150,500], [1120,640], [1072,770], [840,778], [800,640], [745,520]);
                shape(dark, 0, [1080,438], [1135,470], [1150,500], [1120,640], [1072,770], [1010,772], [1060,640], [1080,520]);
                g.save(); shape(null, 0, [1095,442], [1150,500], [1120,640], [1072,770], [1010,772], [1060,640], [1080,520]); g.clip();
                dots(1000, 430, 160, 360, 9, () => 2.4, 'rgba(60,4,12,.5)'); g.restore();
                shape(black, 5, [745,520], [812,516], [842,650], [872,776], [840,778], [800,640]);
                shape(black, 5, [1150,500], [1086,516], [1062,650], [1040,772], [1072,770], [1120,640]);
                line([[860,520], [905,545], [948,548]], dark, 5); line([[948,548], [995,540], [1040,512]], dark, 5);
                for (const y of [610, 660, 712]) { line([[905, y], [940, y + 6]], dark, 4); line([[958, y + 6], [992, y]], dark, 4); }
                shape(lite, 0, [800,460], [860,446,900,450], [840,470,808,500]);
                // Muscle under the suit: cut shadows, a second light and brushed ink hatching.
                shape(dark, 0, [862,524], [900,560,946,556], [944,570,896,576,862,524]); shape(dark, 0, [1038,516], [1000,552,954,556], [956,570,1006,566,1038,516]);
                for (const [y, w] of [[584, 40], [632, 36], [682, 32], [732, 28]]) for (const s of [-1, 1]) { crease(950 + s * 8, y + 22, 950 + s * w * .7, y + 30, 950 + s * w * 1.2, y + 10, 3.4, dark); crease(950 + s * 12, y - 2, 950 + s * w * .6, y - 8, 950 + s * w, y + 2, 2.4, lite); }
                for (let i = 0; i < 9; i++) { crease(846 + i * 1.6, 560 + i * 20, 862, 566 + i * 20, 884 - i * .8, 562 + i * 20, 1.8, ink); crease(1010 - i * 1.4, 572 + i * 20, 1030, 578 + i * 20, 1050 - i * 1.6, 566 + i * 20, 1.8, ink); }
                crease(912, 452, 930, 470, 948, 474, 2.4, ink); crease(990, 450, 972, 468, 954, 474, 2.4, ink);
                // The X harness across the chest, with a ring where the straps cross.
                for (const [a0, a1] of [[[818,452],[1046,768]], [[1078,446],[862,770]]]) {
                    line([a0, a1], ink, 30); line([a0, a1], '#3b3034', 20); line([[a0[0] + 4, a0[1] - 4], [a1[0] + 4, a1[1] - 4]], '#6e6064', 3);
                }
                ellipse(950, 604, 22, 22, '#9aa0a6', ink, 6); ellipse(950, 604, 10, 10, '#3b3034');
                // The belt: pouches, a holstered pistol and the round logo buckle.
                shape('#3a3034', 6, [826,760], [1082,754], [1086,800], [830,806]);
                for (const x of [852, 1008, 1040]) { shape('#55484c', 5, [x,766], [x + 30,765], [x + 31,812], [x + 1,814]); line([[x + 2, 778], [x + 29, 777]], ink, 3); }
                shape(red, 7, [830,806], [1086,800], [1100,900], [820,900]);
                shape(black, 5, [830,806], [868,806], [872,900], [820,900]); shape(black, 5, [1086,800], [1052,802], [1060,900], [1100,900]);
                shape('#2d2427', 6, [1086,792], [1124,796], [1132,878], [1094,882]);
                shape('#4c4f56', 5, [1092,760], [1118,756], [1124,800], [1098,804]);
                for (let i = 0; i < 4; i++) line([[1097, 768 + i * 8], [1119, 765 + i * 8]], ink, 2);
                ellipse(952, 782, 40, 40, '#a8aeb4', ink, 7); ellipse(952, 782, 31, 31, red, ink, 4);
                for (const s of [-1, 1]) shape(ink, 0, [952 + s * 5, 754], [952 + s * 30, 760, 952 + s * 34, 804, 952 + s * 5, 810]);
                for (const s of [-1, 1]) shape(cream, 0, [952 + s * 9, 778], [952 + s * 20, 768, 952 + s * 28, 778], [952 + s * 20, 786, 952 + s * 9, 778]);
                // Left arm reaches out and grabs the panel border.
                shape(red, 7, [790,470], [740,470,700,520,672,598], [700,640,742,610,786,560]);
                shape(black, 0, [760,476], [720,500,690,548,676,594], [690,604], [712,556,744,512,780,488]);
                for (let i = 0; i < 6; i++) crease(716 + i * 11, 588 - i * 15, 726 + i * 11, 572 - i * 15, 728 + i * 10, 552 - i * 13, 2, ink);
                shape(red, 7, [672,598], [654,560,650,520,660,470], [706,470], [708,520,714,560,712,612]);
                shape(dark, 0, [690,600], [700,560,700,520,706,478], [710,520,714,560,712,612]);
                shape(red, 7, [662,440], [700,436,716,470,712,500], [700,520,668,520,656,500]);
                for (let i = 0; i < 4; i++) {
                    const y = 440 + i * 21;
                    shape(red, 5, [672, y - 9], [636, y - 10], [622, y - 9, 620, y + 9, 634, y + 10], [672, y + 10]);
                    line([[640, y - 4], [628, y + 2]], dark, 3);
                }
                shape(red, 5, [700,436], [690,416,676,420], [668,432], [678,446]);
                // Neck and head, tilted like he is about to say something.
                shape(red, 6, [908,360], [982,356], [992,430], [904,432]);
                shape(dark, 0, [952,360], [982,356], [992,430], [946,432]);
                line([[912, 420], [950, 440], [988, 418]], dark, 5);
                transformed(942, 268, -.12, 1.28, () => {
                    const head = [[0,-114],[60,-114,96,-64,94,-6],[92,50,60,96,18,110],[0,114,-18,110],[-60,96,-92,50,-94,-6],[-96,-64,-60,-114,0,-114]];
                    shape(red, 8, ...head);
                    g.save(); shape(null, 0, ...head); g.clip();
                    shape(dark, 0, [40,-110], [110,-60,110,60,20,118], [80,130], [130,-110]);
                    dots(20, -110, 110, 240, 9, (x, y) => (x - 20) / 30, 'rgba(70,4,12,.55)');
                    shape(lite, 0, [-70,-70], [-50,-104,-8,-110], [-40,-96,-62,-70]);
                    shape('#ff8a78', 0, [-62,-78], [-48,-98,-26,-104], [-44,-92,-56,-76]); shape(lite, 0, [-84,30], [-70,66,-40,92], [-62,62,-76,28]);
                    // The mask pulls tight across the nose and bunches at the jaw.
                    crease(0, -112, 3, -70, 1, -34, 1.8, ink); crease(1, 14, 4, 60, 2, 108, 1.8, ink);
                    for (const s of [-1, 1]) { crease(s * 6, 22, s * 20, 40, s * 44, 44, 2.6, dark); crease(s * 10, 52, s * 26, 62, s * 48, 58, 2.4, dark); crease(s * 18, 84, s * 32, 82, s * 46, 72, 2, ink); crease(s * 12, -44, s * 22, -66, s * 46, -76, 2.4, dark); }
                    for (let i = 0; i < 7; i++) crease(70 + i * 2, 44 - i * 14, 80, 36 - i * 14, 96, 38 - i * 14, 1.8, ink);
                    g.restore();
                    // Black eye patches around the lenses.
                    shape(ink, 0, [-8,-28], [-30,-62,-76,-52], [-90,-24,-92,12,-58,28], [-30,36,-6,10,-8,-28]);
                    shape(ink, 0, [10,-30], [34,-66,82,-56], [96,-26,96,12,62,28], [32,36,8,10,10,-30]);
                });
                // Right arm raises the drawn katana.
                shape(red, 7, [1100,446], [1196,462,1240,540,1240,612], [1196,650,1150,610,1104,548]);
                shape(black, 0, [1140,462], [1190,488,1216,540,1222,596], [1208,600], [1196,548,1170,500,1130,476]);
                for (let i = 0; i < 6; i++) crease(1126 + i * 12, 556 + i * 10, 1136 + i * 11, 540 + i * 10, 1132 + i * 12, 522 + i * 11, 2, ink);
                shape(red, 7, [1228,606], [1252,570,1262,540,1258,500], [1214,492], [1210,540,1196,580,1186,616]);
                shape(dark, 0, [1228,606], [1252,570,1262,540,1258,500], [1240,498], [1238,540,1226,580,1210,612]);
                hilt(1206, 584, 1252, 470);
                shape(red, 6, [1214,486], [1262,478], [1272,530], [1222,540]);
                for (let i = 0; i < 3; i++) line([[1220, 500 + i * 13], [1268, 492 + i * 13]], dark, 3);
                transformed(1256, 462, -1.2, 1, () => {
                    shape(steelC, 6, [0,-9], [380,-7], [418,0], [380,9], [0,10]);
                    shape('#ffffff', 0, [6,-6], [380,-5], [404,-1], [6,-1]);
                    line([[10, 4], [376, 4]], '#8b949c', 2);
                    // A chimichanga, skewered.
                    transformed(330, 0, 1.3, 1, () => {
                        shape('#d8902e', 6, [-58,-24], [40,-30,64,-4,58,16], [30,30,-40,32,-62,18], [-74,-4,-58,-24]);
                        shape('#f4bf5a', 0, [-50,-18], [0,-24,40,-20,50,-8], [0,-10,-40,-6]);
                        for (let i = 0; i < 9; i++) ellipse(-44 + i * 11, 6 + noise(i) * 10, 3, 2, '#a5611d');
                    });
                });
            }
            const sheet = layer('comic:page', 1440, 900, page);
            const cast = layer('comic:figure', 1440, 900, figure);
            const frame = Math.floor(t * 15);
            const shake = bass * bass;
            const dx = (noise(frame) - .5) * 16 * shake, dy = (noise(frame + 4) - .5) * 12 * shake;
            rect(0, 0, 1440, 900, '#0c0506');
            g.save(); g.translate(dx, dy);
            if (sheet) g.drawImage(sheet, 0, 0); else page();
            // The halftone in the panel swells with the bass.
            const pulse = layer('comic:pulse', 860, 800, () => dots(0, 0, 860, 800, 15, (x, y) => Math.min(7, 2 + Math.hypot(x - 350, y - 270) / 110), '#ffe9a0'));
            g.save(); path(panel, null); g.clip(); g.globalAlpha = .12 + .4 * bass;
            if (pulse) g.drawImage(pulse, 600, 60); g.restore();
            g.restore();
            // A flying taco, because of course.
            transformed(1296 + Math.sin(t * 1.3) * 10, 690 + Math.cos(t * 1.7) * 8, -.25 + .1 * Math.sin(t * 2), 1, () => {
                for (let i = 0; i < 3; i++) line([[-70 - i * 6, -14 + i * 14], [-110 - i * 14, -18 + i * 16]], ink, 4);
                shape('#f2c04a', 6, [-56,20], [-52,-46,52,-46,56,20]);
                for (let i = 0; i < 6; i++) ellipse(-40 + i * 16, -24 + Math.abs(i - 2.5) * 5, 9, 6, i % 2 ? '#3fae49' : '#e2342d', ink, 2);
                shape('#e6a93a', 0, [-44,14], [-40,-30,40,-30,44,14]);
            });
            // The merc himself, swaying a little on his perch, with expressive lenses.
            const sway = Math.sin(t * 1.6) * .012 - .01 * shake;
            g.save(); g.translate(950 + dx * 1.4, 900 + dy * 1.4); g.rotate(sway); g.translate(-950, -900);
            if (cast) g.drawImage(cast, 0, 0); else figure();
            const beat = 8, slot = Math.floor(at / beat), phase = at - slot * beat;
            const open = Math.max(0, 1 - phase / .7), blink = (at % 4.7) < .12 ? 1 : 0;
            const squint = Math.min(1, Math.max(0, (bass - .45) / .4)) * (1 - open);
            transformed(942, 268, -.12, 1.28, () => {
                for (const s of [-1, 1]) {
                    const ex = s < 0 ? -46 : 50, ey = -10, rx = 25 + 5 * open, ry = (20 + 9 * open) * (1 - blink * .9);
                    const top = ey - ry * (1 - .72 * squint), droop = s * 9 * squint;
                    shape(cream, 5, [ex - rx, ey + droop * .2], [ex - rx * .6, top - droop * .6 - 6, ex + rx * .6, top + droop * .6 - 6, ex + rx, ey - droop * .2],
                        [ex + rx * .7, ey + ry * .9, ex - rx * .7, ey + ry * .9, ex - rx, ey + droop * .2]);
                }
            });
            // A glint runs up the blade on the high end.
            const run = (t * .6) % 1, bx = 1256 + Math.cos(-1.2) * (60 + run * 300), by = 462 + Math.sin(-1.2) * (60 + run * 300);
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(bx, by, 26 + 40 * air, '#ffffff', .25 + .55 * air);
            g.restore();
            star(bx, by, 8 + 26 * air, '#ffffff', .3, 4);
            g.restore();
            // Sound effects burst on the bass.
            function sfx(x, y, angle, word, size, fill) {
                transformed(x, y, angle, size, () => {
                    const rays = Array.from({ length: 22 }, (_, j) => {
                        const p = j * TAU / 22, r = j % 2 ? .62 : 1 + noise(j + word.length) * .3;
                        return [r * 130 * Math.cos(p), r * 84 * Math.sin(p)];
                    });
                    transformed(7, 9, 0, 1, () => path(rays, ink)); path(rays, fill, ink, 7);
                    g.transform(1, 0, -.18, 1, 0, 0); g.textAlign = 'center'; g.font = '700 66px Impact, Arial Black, Arial';
                    g.lineWidth = 9; g.strokeStyle = ink; g.strokeText(word, 0, 23, 190); g.fillStyle = '#ffffff'; g.fillText(word, 0, 23, 190);
                });
            }
            const odd = Math.floor(beats / 4) % 2;
            sfx(1160, 300, .14, odd ? 'BANG!' : 'BLAM!', .52 + .55 * bass, odd ? yellow : '#ffffff');
            sfx(1252, 790, -.1, odd ? 'BLAM!' : 'BANG!', .3 + .5 * bass * bass, odd ? '#ffffff' : yellow);
            // Speech bubble and the yellow narration box, a new joke every eight seconds.
            const jokes = [
                ['THIS IS MY THEME SONG.', 'HE PAID THE BAND IN CHIMICHANGAS.'],
                ['HEY, YOU. YES, THE PLAYER.', 'HE KNOWS WE CAN SEE HIM.'],
                ['CHIMICHANGA BREAK!', 'THE SWORD IS NOT A FORK.'],
                ["DON'T SKIP. I'LL KNOW.", 'HE WILL KNOW.'],
                ['ROLL THE CREDITS!', 'THIS IS THE CREDITS.'],
                ['NICE PLAYLIST, BTW.', 'HE IS READING YOUR PLAYLIST.']
            ];
            const [say, think] = jokes[slot % jokes.length];
            const ease = u => { u = Math.min(1, Math.max(0, u)); return 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2; };
            const pop = ease(phase / .35), late = ease((phase - .7) / .35);
            // Two short lines, kept left of the mask so the bubble never covers an eye.
            const words = say.split(' '), cut = words.reduce((best, _, i) => { const long = k => Math.max(words.slice(0, k).join(' ').length, words.slice(k).join(' ').length); return i && long(i) < long(best) ? i : best; }, 1);
            const said = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
            if (pop > .01) transformed(690, 176, -.05, pop * (1 + .03 * bass), () => {
                g.font = '700 22px Arial Black, Arial'; const w = Math.min(128, Math.max(...said.map(l => g.measureText(l).width)) / 2 + 26);
                const bubble = (fill, weight) => shape(fill, weight, [-w, 0], [-w, -62, w, -62, w, 0], [w, 30, w * .9, 44, w * .72, 50],
                    [w + 34, 92], [w * .4, 60], [-w, 70, -w, 34, -w, 0]);
                transformed(6, 7, 0, 1, () => bubble(ink, 0)); bubble('#ffffff', 6);
                g.fillStyle = ink; g.textAlign = 'center'; said.forEach((l, i) => g.fillText(l, 0, -5 + i * 27, 2 * w - 26));
            });
            // The narration sits in the panel's bottom corner, clear of the concert buttons.
            if (late > .01) transformed(806, 818, -.02, late, () => {
                g.font = '700 19px Arial Black, Arial'; const w = Math.min(300, g.measureText(think).width + 36);
                rect(-w / 2 + 6, -26 + 6, w, 52, ink); rect(-w / 2, -26, w, 52, yellow);
                g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(-w / 2, -26, w, 52);
                g.fillStyle = ink; g.textAlign = 'center'; g.fillText(think, 0, 7, w - 24);
            });
            // Print grain over the whole page.
            const paper = layer('comic:print', 180, 180, () => {
                for (let i = 0; i < 2400; i++) rect(noise(i) * 180, noise(i + 6) * 180, 1 + noise(i + 8) * 2, 1, i % 2 ? ink : cream);
            });
            if (paper) { g.save(); g.globalAlpha = .12; rect(0, 0, 1440, 900, g.createPattern(paper, 'repeat')); g.restore(); }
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
                mist(-80, 524, 1560, 130, b, .24, 21);
                // The floor is packed all the way back: rims lit by the stage, a phone here and there.
                for (let row = 0; row < 7; row++) {
                    const size = 7 + row * row * 1.15, y = 552 + row * row * 7.6, ink = ['#42349a', '#392d8a', '#302678', '#271f66', '#1f1853', '#171241', '#100c30'][row];
                    for (let i = 0; i * size * 2.5 < 760; i++) {
                        const k = row * 120 + i, x = i * size * 2.5 + noise(k) * size * 1.6 - 20, top = y + noise(k + 7) * size;
                        ellipse(x, top + size * 3, size * 1.8, size * 2.1, ink); ellipse(x, top, size, size * 1.15, ink);
                        g.beginPath(); g.arc(x, top, size, -1.5, .5); g.strokeStyle = rgba('#ff9ad0', .16 + row * .05); g.lineWidth = 1 + row * .3; g.stroke();
                        if (row < 5 && noise(k + 31) > .84) {
                            const px = x + size * 1.3, py = top - size * 1.5;
                            line([[x + size, top + size * 2], [px, py]], ink, size * .5);
                            glow(px, py, size * 2.4, '#bfe4ff', .5); rect(px - size * .3, py - size * .5, size * .6, size, '#eaf6ff');
                        }
                    }
                }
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
            const beat = beats;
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
                for (let i = 0; i < 26; i++) {
                    const x = noise(i + 400) * 1500 - 60, y = 250 + noise(i + 401) ** .7 * 270, w = 70 + noise(i + 402) * 210, near = Math.max(0, 1 - Math.abs(x - 1010) / 900);
                    ellipse(x, y, w, 4 + noise(i + 403) * 9, rgba('#0a2a30', .3)); ellipse(x, y + 4, w * .9, 2.5, rgba('#ffd9a0', .1 + .3 * near));
                }
                for (let i = 0; i < 9; i++) { const x = 250 + i * 34 + noise(i + 410) * 20, y = 330 + Math.abs(i - 4) * 12; line([[x - 9, y - 5], [x, y], [x + 9, y - 5]], '#0a2a30aa', 2); }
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
                // The low sun lies on the water; swell rolls in larger towards the beach.
                shine(shore - 60, 612, 420, 16, '#ffe2a8', .7);
                for (let i = 0; i < 90; i++) { const y = 610 + noise(i + 420) ** 1.5 * 230, w = 14 + noise(i + 421) * 70; rect(shore - 90 - (y - 606) * .8 + (noise(i + 422) - .5) * (120 + (y - 606)), y, w, 2 + (y - 606) * .008, rgba('#ffdf9e', .42 * (1 - (y - 606) / 300))); }
                for (let i = 0; i < 9; i++) {
                    const y = 636 + i * i * 3.5, sx = noise(i + 430) * 90;
                    g.beginPath(); for (let x = -20; x < shore - (y - 606) * .5; x += 16) { const v = y + Math.sin(x * .02 + sx) * (2 + i * .9); x < 0 ? g.moveTo(x, v) : g.lineTo(x, v); }
                    g.strokeStyle = rgba('#bfeee0', .1 + i * .018); g.lineWidth = 1.5 + i * .35; g.stroke();
                }
                for (let i = 0; i < 60; i++) {
                    const x = noise(i + 440) * 330 - 20, h = 60 + noise(i + 441) * 110, lean = 10 + noise(i + 442) * 34;
                    g.beginPath(); g.moveTo(x, 905); g.quadraticCurveTo(x, 900 - h * .6, x + lean, 900 - h); g.strokeStyle = i % 3 ? '#03141a' : '#0c2c30'; g.lineWidth = 3.5; g.stroke();
                    if (i % 5 === 0) ellipse(x + lean, 900 - h, 4, 13, '#1c2f28');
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
            const beat = beats;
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
            const here = Math.floor(beats / 4) % 2 === 0;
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
            const step = beats * Math.PI / 2;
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
            const beat = beats, step = Math.floor(beat), u = beat - step;
            const swing = Math.cos(beat * Math.PI), lift = Math.sin(u * Math.PI);
            const blue = '#45f2ff', pink = '#ff46bd';
            const night = () => {
                gradient(0, 0, 1440, 900, '#19077a', '#056bff');
                glow(935, 486, 640, '#009fff', .92); glow(1326, 556, 455, '#b325ff', .89);
                for (let i = 0; i < 900; i++) {
                    const r = noise(i + 1) ** 4 * 3 + .6;
                    ellipse(noise(i) * 1440, noise(i + 14) * 620, r, r, rgba(a, .23 + noise(i + 76) * .5));
                }
                for (let i = 0; i < 700; i++) {
                    const x = noise(i + 600) * 1440, y = 330 - x * .16 + (noise(i + 601) + noise(i + 602) - 1) * 190, r = .4 + noise(i + 903) ** 5 * 1.3;
                    ellipse(x, y, r, r, i % 4 ? '#d7ecff77' : '#ffc6f477');
                }
                mist(-80, 210, 1600, 190, '#7f6bff', .11, 101); shine(935, 800, 760, 90, '#5fc4ff', .3);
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
                for (let i = 0; i < 7; i++) {
                    const u = -1.15 + i * .34, w = .03 + noise(i + 520) * .05, shaft = g.createRadialGradient(943, 219, 60, 943, 219, 760);
                    shaft.addColorStop(0, '#fff1c855'); shaft.addColorStop(1, '#fff1c800');
                    path([[943, 219], [943 + Math.sin(u - w) * 780, 219 + Math.cos(u - w) * 780], [943 + Math.sin(u + w) * 780, 219 + Math.cos(u + w) * 780]], shaft);
                }
                for (let i = 0; i < 11; i++) { const x = 330 + noise(i + 530) * 330, y = 330 + noise(i + 531) * 110, k = 5 + noise(i + 532) * 8; g.beginPath(); g.moveTo(x - k, y - k * .5); g.quadraticCurveTo(x - k * .3, y - k * .6, x, y); g.quadraticCurveTo(x + k * .3, y - k * .6, x + k, y - k * .5); g.strokeStyle = '#1b2f3d'; g.lineWidth = 2; g.stroke(); }
                mist(-60, 690, 1560, 150, '#ffe0a8', .2, 91);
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
                g.save(); g.beginPath(); g.moveTo(-10, 0); g.lineTo(392, 0); g.quadraticCurveTo(323, 302, 256, 459); g.lineTo(330, 900); g.lineTo(-10, 900); g.closePath(); g.clip();
                for (let i = 0; i < 12; i++) {
                    const top = i * 35 - 10, waist = 20 + i * 21, foot = i * 30 - 10;
                    const fold = g.createLinearGradient(top, 0, top + 36, 0); fold.addColorStop(0, '#2b1213'); fold.addColorStop(.62, '#8a3a2b'); fold.addColorStop(1, '#4a1d1a');
                    g.beginPath(); g.moveTo(top, 0); g.quadraticCurveTo(top - 4, 300, waist, 459); g.quadraticCurveTo(foot, 560, foot, 900); g.lineTo(foot + 31, 900); g.quadraticCurveTo(foot + 31, 560, waist + 22, 459); g.quadraticCurveTo(top + 32, 300, top + 36, 0); g.closePath();
                    g.fillStyle = fold; g.fill();
                }
                glow(330, 300, 330, '#ffb866', .22); g.restore();
                line([[-10, 440], [120, 474], [262, 452]], gold, 11); line([[-10, 437], [120, 471], [262, 449]], '#f7d79a', 3);
                ellipse(250, 466, 13, 13, gold, wood); path([[238, 478], [262, 478], [270, 556], [230, 556]], gold, wood); for (let i = 0; i < 6; i++) line([[241 + i * 4, 482], [235 + i * 6, 554]], wood, 1.5);
                for (let i = 0; i < 4; i++) shine(520 + i * 190, 596 + i % 2 * 40, 150, 22, '#ffce86', .3);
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
                shade.addColorStop(0, '#26160500'); shade.addColorStop(0.65, '#1a101335'); shade.addColorStop(1, '#100d12bd');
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
            const pit = '#090910', beat = beats;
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
                // Backdrop lamps through the smoke, then the pit: dark floor, barrier, haze.
                for (let i = 0; i < 5; i++) { glow(60 + i * 96, 130, 90, '#ff5a30', .12); shine(60 + i * 96, 470, 150, 60, '#ff4a26', .08); }
                gradient(0, 600, 1440, 300, '#2a0b0f', '#07060b');
                mist(-80, 604, 1600, 150, '#ff4322', .3, 31); mist(-60, 380, 620, 260, '#c22a1a', .07, 52);
                rect(0, 662, 470, 7, '#8f4a3c'); rect(0, 690, 470, 4, '#4b2a28');
                for (let i = 0; i < 18; i++) rect(i * 27, 664, 4, 74, '#3c2226');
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
                for (const m of [-1, 1]) { line([[m * 14, -138], [m * 50, -119], [m * 46, -84]], '#ff9a62aa', 2.5); crease(m * 44, -108, m * 28, -84, m * 34, -50, 2.4, '#ff8a5455'); }
                transformed(nod * 0.4, -153 + nod, nod * 0.021, 1, () => {
                    ellipse(0, 0, 20, 26, pit);
                    path([[-19, -7], [-32, 28], [-15, 20], [-8, 35], [9, 13], [27, 35], [19, -8]], pit);
                    for (let i = 0; i < 9; i++) crease(-12 + i * 3, -24, -22 + i * 5.5, -4, -26 + i * 6.4, 24 - i % 2 * 8, 1.1, i % 2 ? '#ff9a6288' : '#7a3a3088');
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
                    inside(() => { shine(side * 40 - 12, -56, 22, 14, '#ff9a6a', .4); shine(side * 40, -10, 30, 12, a, .35); });
                    for (let i = 0; i < 8; i++) { const q = i * TAU / 8 + .39; ellipse(side * 40 + Math.cos(q) * 38, -39 + Math.sin(q) * 38, 2.2, 2.2, '#ffd2a8'); }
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
                for (let i = -Math.ceil(400 / spacing); i < 1160 / spacing; i++) {
                    const x = 349 + spacing * i, phase = beat * TAU + 2 * noise(i + row), sway = Math.sin(phase) * (0.08 + bass * 0.29);
                    const y = 719 + row * 105 - noise(i + 73) * 38 + Math.cos(phase) * (8 + 17 * bass);
                    transformed(x, y, 0, row ? 1.37 : 0.8, () => {
                        if (i % 3 !== 1 && Math.abs(x - 986) > 124) transformed(0, 13, (i % 2 ? 0.43 : -0.4) + sway, 1, () => {
                            path([[-14, 51], [-12, -52], [-9, -113], [-15, -131], [-16, -157], [-10, -158], [-6, -137], [5, -137], [12, -164], [17, -163], [14, -123], [9, -112], [14, -56], [21, 52]], dark);
                                line([[17, -161], [13, -123], [9, -112], [13, -56]], row ? '#ff8a5088' : '#ff8a5055', 2); line([[-14, -156], [-12, -132], [-8, -112]], row ? '#ff8a5066' : '#ff8a5044', 1.6);
                            rect(-10, -106, 22, 7, row ? '#992c23' : '#702527');
                        });
                        path([[-58, 132], [-48, 31], [-14, 14], [14, 14], [48, 32], [57, 132]], dark);
                        transformed(0, 24, sway, 1, () => {
                            ellipse(0, -35, 21, 26, dark); g.beginPath(); g.ellipse(0, -35, 20, 25, 0, Math.PI * 1.15, Math.PI * 1.85); g.strokeStyle = row ? '#ff8a5077' : '#ff8a504d'; g.lineWidth = 2; g.stroke();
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
                // Roadside scrub and stones, larger towards the camera, each with a sunlit edge.
                for (let i = 0; i < 150; i++) {
                    const d = noise(i + 620) ** 1.7, y = horizon + 10 + d * 400, k = .25 + d * 2.1, half = 60 + (y - horizon) * 2.55, room = van - half;
                    const x = i % 3 ? van - half - noise(i + 621) * Math.max(80, room) : van + half + noise(i + 621) * 500;
                    if (x < -40 || x > 1480) continue;
                    shine(x - 10 * k, y + 2, 26 * k, 5 * k, '#0c0712', .6);
                    if (i % 4 === 0) { path([[x - 11 * k, y], [x - 7 * k, y - 9 * k], [x + 3 * k, y - 12 * k], [x + 11 * k, y - 4 * k], [x + 12 * k, y]], '#3a1f2c'); line([[x + 3 * k, y - 12 * k], [x + 11 * k, y - 4 * k]], '#ff9a55', 1.5 * k); continue; }
                    for (let j = 0; j < 9; j++) {
                        const u = -1.2 + j * .3, len = (9 + noise(i * 9 + j) * 9) * k, w = 2.4 * k;
                        path([[x + u * 5 * k - w, y], [x + Math.sin(u) * len, y - Math.cos(u) * len], [x + u * 5 * k + w, y]], j > 6 ? '#b85a38' : j % 2 ? '#33192a' : '#24121f');
                    }
                }
                mist(-60, horizon + 14, 1560, 60, '#ffb066', .3, 111);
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
            const beat = beats, loop = (beat + 24) % 32;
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
                for (let j = 0; j < 9; j++) {
                    const x = 40 + j * 58 + noise(j + 550) * 30, y = 484 + 77 * Math.sin(x * .0053) + 24 * Math.cos(x * .009) + 10, r = 13 + noise(j + 551) * 13;
                    rect(x - 2, y - r, 4, r + 6, '#2c5a26'); for (const [u, v, k, fill] of [[0, 0, 1, '#1d6b3a'], [-r * .5, r * .3, .7, '#1d6b3a'], [r * .4, -r * .2, .7, '#63b03a'], [r * .2, -r * .5, .45, '#a8df55']]) ellipse(x + u, y - r * 1.5 + v, r * k, r * k, fill);
                }
                for (let i = 0; i < 130; i++) {
                    const x = noise(i + 560) ** 1.3 * 620 - 10, h = 28 + noise(i + 561) * 92 * (1 - x / 900), lean = (noise(i + 562) - .4) * 46;
                    g.beginPath(); g.moveTo(x - 4, 826); g.quadraticCurveTo(x, 826 - h * .6, x + lean, 826 - h); g.quadraticCurveTo(x + 5, 826 - h * .5, x + 5, 826); g.fillStyle = ['#0c5a3a', '#2f8f2c', '#8fd63a'][i % 3]; g.fill();
                    if (i % 11 === 0) { for (let k = 0; k < 6; k++) ellipse(x + lean + Math.cos(k * TAU / 6) * 6, 822 - h + Math.sin(k * TAU / 6) * 6, 4, 4, white); ellipse(x + lean, 822 - h, 4, 4, '#ffd23a'); }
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
            // Persona 5, a normal battle on the Shibuya crossing: Joker tears at his mask,
            // Arsène looms behind him in chains and the command menu waits for an order.
            const RED = '#e60012', INK = '#0a0709', WHITE = '#f7f4f0', RIM = '#ff2a3c';
            const beatLen = period, beat = Math.floor(beats), phase = beats - beat;
            const kick = Math.max(0, 1 - phase * 3);
            const clamp = v => Math.min(1, Math.max(0, v));
            const ease = v => 1 - Math.pow(1 - clamp(v), 3);
            const mirror = pts => pts.map(([x, y]) => [-x, y]);
            // Static art is painted once around a local origin, then stamped (or drawn in place).
            function stamp(key, w, h, ox, oy, paint, x, y, rot = 0, sx = 1, sy = sx) {
                const img = layer(key, w, h, () => { g.translate(ox, oy); paint(); });
                g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.scale(sx, sy);
                if (img) g.drawImage(img, -ox, -oy); else paint();
                g.restore();
            }
            const fonts = ['Impact', 'Georgia', 'Times New Roman', 'Arial Black', 'Courier New', 'Arial'];
            // Ransom-note letters: every one cut from a different page.
            function ransom(word, cx, cy, size, seed, hop = -1, lift = 0) {
                const step = size * .9, x0 = cx - (word.length - 1) * step / 2;
                [...word].forEach((ch, i) => {
                    const k = seed + i, bg = [WHITE, RED, INK, WHITE, '#f1e6cf'][Math.floor(noise(k) * 5)];
                    const fg = bg === INK || bg === RED ? WHITE : INK;
                    transformed(x0 + i * step, cy - (i === hop ? lift : 0), (noise(k + 5) - .5) * .38, 1, () => {
                        const w = size * (.8 + noise(k + 2) * .2), h = size * (1.04 + noise(k + 3) * .2);
                        rect(-w / 2 + 3, -h / 2 + 4, w, h, '#000000aa'); rect(-w / 2, -h / 2, w, h, bg);
                        g.textBaseline = 'middle';
                        text(ch, 0, 2, size * (.72 + noise(k + 4) * .2), fg, fonts[Math.floor(noise(k + 6) * fonts.length)], 'center');
                        g.textBaseline = 'alphabetic';
                    });
                });
            }

            function backdrop() {
                gradient(0, 0, 1440, 900, '#14050a', '#040304');
                // The night over the crossing: red smog in halftone, searchlights, a thin moon.
                glow(300, 800, 640, '#b3001c', .62); glow(120, 760, 320, '#ff2234', .2);
                for (let y = 330; y < 800; y += 13) for (let x = (y % 2) * 6; x < 760; x += 13) {
                    const r = clamp((y - 330) / 470) * 4.6 * (.55 + .45 * Math.sin(x * .006 + 1));
                    if (r > .5) ellipse(x, y, r, r, 'rgba(255,34,52,.17)');
                }
                for (const [x, lean, w] of [[90, 150, 46], [250, -110, 38], [470, 90, 52]]) {
                    const beam = g.createLinearGradient(x, 760, x + lean, 80); beam.addColorStop(0, 'rgba(255,90,100,.3)'); beam.addColorStop(1, 'rgba(255,90,100,0)');
                    path([[x - 6, 760], [x + 6, 760], [x + lean + w, 60], [x + lean - w, 60]], beam);
                }
                // The big tilted red panel behind the summoning, jagged on its left edge.
                const panel = [[610, 0], [1440, 0], [1440, 900], [800, 900], [690, 660], [744, 628], [632, 352], [700, 318]];
                const fill = g.createLinearGradient(1440, 0, 640, 760);
                fill.addColorStop(0, '#ff2234'); fill.addColorStop(.5, RED); fill.addColorStop(1, '#4e0008');
                path(panel.map(([x, y]) => [x - 16, y + 10]), WHITE);
                path(panel, fill);
                g.save(); path(panel, null); g.clip();
                // Speed lines burst out of Arsène's face.
                for (let i = 0; i < 72; i++) {
                    const ang = i / 72 * TAU + noise(i) * .04, w = .012 + noise(i + 7) * .028, r = 1600;
                    path([[1000, 240], [1000 + Math.cos(ang - w) * r, 240 + Math.sin(ang - w) * r],
                        [1000 + Math.cos(ang + w) * r, 240 + Math.sin(ang + w) * r]], i % 2 ? 'rgba(10,0,3,.26)' : 'rgba(255,120,128,.16)');
                }
                // Halftone dots thicken towards the panel's edges.
                for (let y = 0; y < 900; y += 12) for (let x = 600 + (y / 12 % 2) * 6; x < 1440; x += 12) {
                    const d = Math.hypot(x - 1000, (y - 300) * 1.2) / 640, r = clamp((d - .42) * 1.6) * 5.4;
                    if (r > .4) ellipse(x, y, r, r, 'rgba(24,0,5,.6)');
                }
                g.restore();
                // A black shard with white dots crosses the panel's top corner.
                const shard = [[1180, 0], [1440, 0], [1440, 210], [1330, 160]];
                path(shard, INK);
                g.save(); path(shard, null); g.clip();
                for (let y = 4; y < 220; y += 10) for (let x = 1180 + (y / 10 % 2) * 5; x < 1440; x += 10) ellipse(x, y, 1.8, 1.8, 'rgba(255,255,255,.35)');
                g.restore();
                line([[1180, 0], [1330, 160], [1440, 210]], WHITE, 4);
                // Shibuya at night: towers, the 109 cylinder and the big screens over the crossing.
                const sky = [];
                for (let i = 0; i < 34; i++) {
                    const x = i * 44 - 10 + noise(i + 40) * 12, w = 40 + noise(i + 41) * 46, h = 120 + noise(i + 42) * 220;
                    sky.push([x, w, h]);
                }
                for (const [x, w, h] of sky) {
                    const top = 800 - h;
                    rect(x, top, w, h + 20, x < 600 ? '#0d0609' : '#0a0406');
                    for (let v = top + 12; v < 790; v += 16) for (let u = x + 6; u < x + w - 8; u += 11) {
                        const s = noise(u * 3.1 + v * 7.7);
                        if (s < .2) rect(u, v, 5, 8, s < .05 ? RED : x < 600 ? 'rgba(255,214,214,.34)' : 'rgba(255,235,235,.45)');
                    }
                    if (noise(x) < .3) { line([[x + w / 2, top], [x + w / 2, top - 40]], INK, 3); rect(x + w / 2 - 2, top - 44, 4, 4, RED); }
                }
                for (const [x, y, w, h] of [[38, 612, 26, 108], [172, 574, 22, 136], [318, 640, 30, 92], [402, 590, 20, 120]]) {
                    glow(x + w / 2, y + h / 2, h, '#ff2234', .3); rect(x - 3, y - 3, w + 6, h + 6, INK); rect(x, y, w, h, RED);
                    for (let j = 0; j < 4; j++) rect(x + 5, y + 8 + j * h / 4, w - 10, h / 4 - 12, j % 2 ? WHITE : INK);
                }
                // SHIBUYA 109: the silver cylinder and its tall sign fin.
                g.save(); g.translate(-124, 0);
                const cyl = g.createLinearGradient(600, 0, 700, 0);
                cyl.addColorStop(0, '#1a1416'); cyl.addColorStop(.35, '#5a5054'); cyl.addColorStop(.6, '#2a2225'); cyl.addColorStop(1, '#0e0a0b');
                rect(600, 430, 100, 380, cyl);
                ellipse(650, 430, 50, 10, '#3a3236');
                for (let v = 450; v < 800; v += 22) line([[600, v], [700, v]], 'rgba(0,0,0,.45)', 3);
                rect(672, 330, 34, 130, '#e9e4df'); rect(675, 333, 28, 124, '#111');
                g.save(); g.translate(689, 395); g.textBaseline = 'middle';
                ['1', '0', '9'].forEach((ch, i) => text(ch, 0, -38 + i * 38, 34, i === 1 ? RED : WHITE, 'Arial Black', 'center'));
                g.textBaseline = 'alphabetic'; g.restore();
                text('SHIBUYA', 650, 476, 15, '#d9d2cc', 'Arial Black', 'center');
                g.restore();
                // QFRONT-style screen wall on the right.
                rect(1196, 548, 210, 250, '#0b0507');
                rect(1206, 560, 190, 120, '#2a0207');
                const scr = g.createLinearGradient(1206, 560, 1396, 680);
                scr.addColorStop(0, '#ff3346'); scr.addColorStop(1, '#5a0010');
                rect(1212, 566, 178, 108, scr);
                for (let v = 566; v < 674; v += 3) rect(1212, v, 178, 1, 'rgba(0,0,0,.25)');
                star(1300, 620, 40, INK, .2); star(1300, 620, 26, WHITE, .2);
                // The scramble crossing, zebra stripes running into the dark.
                const road = g.createLinearGradient(0, 790, 0, 900);
                road.addColorStop(0, '#120709'); road.addColorStop(1, '#050304');
                rect(0, 790, 1440, 110, road);
                for (let i = -16; i <= 16; i++) {
                    const xt = 1000 + i * 42, xb = 1000 + i * 120;
                    path([[xt, 808], [xt + 22, 808], [xb + 64, 900], [xb, 900]], `rgba(240,232,232,${xt < 600 ? .07 : .22})`);
                }
                for (let k = 0; k < 4; k++) {
                    const y = 794 + k * 4;
                    line([[0, y], [1440, y]], 'rgba(255,255,255,.05)', 1);
                }
                // A red wash of light pools around the crossing where Joker stands.
                const pool = g.createRadialGradient(1030, 880, 10, 1030, 880, 420);
                pool.addColorStop(0, 'rgba(230,0,18,.45)'); pool.addColorStop(1, 'rgba(230,0,18,0)');
                rect(600, 680, 840, 220, pool);
                // A dark halo so Arsène's red reads against the red panel.
                const halo = g.createRadialGradient(1000, 324, 40, 1000, 324, 330);
                halo.addColorStop(0, 'rgba(8,0,2,.75)'); halo.addColorStop(1, 'rgba(8,0,2,0)');
                rect(660, -16, 680, 680, halo);
                // Keep the title's side dark.
                const shade = g.createLinearGradient(0, 0, 640, 0);
                shade.addColorStop(0, 'rgba(4,2,3,.7)'); shade.addColorStop(1, 'rgba(4,2,3,0)');
                rect(0, 0, 640, 900, shade);
            }

            function dots() {
                // The red rim light and a ring of halftone that breathe with the bass.
                glow(500, 380, 380, RED, .9);
                for (let y = 0; y < 760; y += 14) for (let x = 0; x < 1000; x += 14) {
                    const u = x + (y / 14 % 2) * 7, d = Math.hypot(u - 500, y - 380) / 380;
                    const r = d > 1 ? 0 : Math.sin(d * Math.PI) * 4.2;
                    if (r > .5) ellipse(u, y, r, r, '#ff8890');
                }
            }

            function wing() {
                // One feathered wing around its root; the other side is the mirror.
                g.lineJoin = 'miter';
                const flame = [[0, 0]];
                for (let i = 0; i <= 22; i++) {
                    const f = i / 22, ang = -1.78 + f * 2.05, r = (i % 2 ? 300 : 440) * (1 - .3 * Math.abs(f - .32)) + 30;
                    flame.push([Math.cos(ang) * r, Math.sin(ang) * r]);
                }
                const glowFill = g.createRadialGradient(0, 0, 40, 0, 0, 470);
                glowFill.addColorStop(0, '#ff3a4a'); glowFill.addColorStop(.6, RED); glowFill.addColorStop(1, '#8a0010');
                path(flame, glowFill);
                const feather = (ang, r0, len, wid, fill, edge) => {
                    const pt = (f, side) => {
                        const a1 = ang + f * .16, d = r0 + f * len, w = side * wid * Math.sin(Math.min(1, f * 1.3) * Math.PI * .9 + .25) * (1 - f * .55);
                        return [Math.cos(a1) * d - Math.sin(a1) * w, Math.sin(a1) * d + Math.cos(a1) * w];
                    };
                    const pts = [pt(0, -1), pt(.3, -1), pt(.65, -1), pt(.9, -.5), pt(1, 0), pt(.9, .5), pt(.65, 1), pt(.3, 1), pt(0, 1)];
                    path(pts, fill, edge, 2);
                    line([pt(.05, 0), pt(.85, 0)], 'rgba(255,60,70,.35)', 1.2);
                };
                for (let i = 0; i < 15; i++) {
                    const f = i / 14, ang = -1.72 + f * 1.95;
                    feather(ang, 70, 360 - Math.abs(f - .3) * 150 + noise(i) * 40, 26, '#0f0507', RIM);
                }
                for (let i = 0; i < 13; i++) {
                    const f = i / 12, ang = -1.62 + f * 1.8;
                    feather(ang, 50, 230 - Math.abs(f - .35) * 90 + noise(i + 20) * 30, 24, '#1c070b', '#b0101e');
                }
                for (let i = 0; i < 10; i++) {
                    const f = i / 9, ang = -1.5 + f * 1.6;
                    feather(ang, 20, 130 + noise(i + 40) * 30, 22, '#2a0a10', '#ff4050');
                }
                // The bony arm of the wing, catching the rim light.
                g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(110, -160, 150, -330);
                g.strokeStyle = '#000'; g.lineWidth = 14; g.stroke();
                g.strokeStyle = RIM; g.lineWidth = 3; g.stroke();
            }

            function arsene() {
                g.lineJoin = 'round'; g.lineCap = 'round';
                const redCloth = (x0, x1) => {
                    const f = g.createLinearGradient(x0, 0, x1, 0);
                    f.addColorStop(0, '#ff2a3c'); f.addColorStop(.12, '#8a0012'); f.addColorStop(.35, '#3a0007'); f.addColorStop(.5, '#170003');
                    f.addColorStop(.65, '#3a0007'); f.addColorStop(.88, '#8a0012'); f.addColorStop(1, '#ff2a3c');
                    return f;
                };
                // Legs in red, blade heels lost in the dark below.
                for (const s of [-1, 1]) {
                    const leg = g.createLinearGradient(0, 180, 0, 440);
                    leg.addColorStop(0, '#8a0012'); leg.addColorStop(1, 'rgba(40,0,6,0)');
                    path([[s * 20, 190], [s * 70, 190], [s * 150, 440], [s * 96, 440]], leg);
                    line([[s * 70, 192], [s * 150, 440]], 'rgba(255,50,64,.5)', 3);
                }
                // The black tailed corset.
                const corset = [[-38, -40], [38, -40], [50, 60], [32, 200], [74, 400], [22, 300], [0, 340], [-22, 300], [-74, 400], [-32, 200], [-50, 60]];
                path(corset, '#0d0507', RIM, 2);
                for (let y = -20; y < 190; y += 18) line([[-12, y], [12, y + 9], [-12, y + 18]], 'rgba(255,40,56,.55)', 1.5);
                // Arms: one claw raised high, the other reaching out over the crossing.
                const arm = pts => { line(pts, RIM, 50); line(pts, '#4a0009', 42); line(pts.map(([x, y]) => [x + 6, y + 5]), '#24000466', 18); };
                arm([[-130, -24], [-238, -48], [-286, -150]]);
                arm([[130, -24], [236, 40], [312, -2]]);
                const claws = (x, y, base, spread) => {
                    ellipse(x, y, 26, 24, '#b0001a', RIM, 2);
                    for (let k = 0; k < 5; k++) {
                        const ang = base + (k - 2) * spread, l = k === 0 ? 50 : 82;
                        const tip = [x + Math.cos(ang) * l, y + Math.sin(ang) * l], mid = [x + Math.cos(ang - .12) * l * .55, y + Math.sin(ang - .12) * l * .55];
                        line([[x, y], mid, tip], '#050203', 9);
                        line([mid, tip], 'rgba(255,60,70,.7)', 2);
                    }
                    for (let k = 0; k < 3; k++) rect(x - 30 + k * 4, y + 18 + k * 5, 36, 3, WHITE);
                };
                claws(-292, -168, -1.75, .32);
                claws(326, -8, -.2, .3);
                // The cropped red jacket, open over the corset, collar popped.
                for (const s of [-1, 1]) {
                    const jacket = [[s * 30, -48], [s * 136, -42], [s * 164, -14], [s * 150, 70], [s * 136, 132], [s * 112, 96], [s * 92, 150], [s * 70, 92], [s * 46, 40], [s * 40, -10]];
                    path(jacket, redCloth(-170, 170), INK, 5);
                    line([[s * 136, -40], [s * 164, -14], [s * 150, 70], [s * 136, 130]], RIM, 3);
                    // A sharp lapel folded back over the corset.
                    path([[s * 32, -44], [s * 74, -30], [s * 58, 40], [s * 44, 30]], '#14000399', RIM, 1.5);
                    // A stitched heart on each shoulder.
                    const hx = s * 118, hy = -8;
                    g.beginPath(); g.moveTo(hx, hy + 14);
                    g.bezierCurveTo(hx - 22, hy - 2, hx - 12, hy - 20, hx, hy - 8);
                    g.bezierCurveTo(hx + 12, hy - 20, hx + 22, hy - 2, hx, hy + 14);
                    g.fillStyle = '#2a0006'; g.fill();
                    g.setLineDash([3, 3]); g.strokeStyle = WHITE; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]);
                    // The popped collar, standing up past the mask.
                    path([[s * 36, -46], [s * 60, -196], [s * 96, -128], [s * 112, -40]], '#7a000f', INK, 4);
                    line([[s * 60, -196], [s * 96, -128], [s * 112, -40]], RIM, 3);
                    path([[s * 44, -50], [s * 62, -168], [s * 84, -126], [s * 96, -52]], '#220005');
                }
                // White ruffle cravat.
                const ruff = [[0, -52]];
                for (let i = 0; i <= 8; i++) ruff.push([(i % 2 ? 30 : 16) - i, -46 + i * 12]);
                ruff.push([0, 66]);
                for (let i = 8; i >= 0; i--) ruff.push([-(i % 2 ? 30 : 16) + i, -46 + i * 12]);
                path(ruff, WHITE, '#bdb3ad', 2);
                for (let i = 1; i < 8; i++) line([[-14, -46 + i * 12], [0, -40 + i * 12], [14, -46 + i * 12]], 'rgba(120,100,100,.5)', 1.5);
                // Horns sweeping out of the mask.
                for (const s of [-1, 1]) {
                    g.beginPath(); g.moveTo(s * 34, -156);
                    g.bezierCurveTo(s * 100, -176, s * 160, -230, s * 196, -340);
                    g.bezierCurveTo(s * 140, -252, s * 92, -196, s * 46, -128); g.closePath();
                    g.fillStyle = '#120508'; g.fill(); g.strokeStyle = RIM; g.lineWidth = 2.5; g.stroke();
                }
                // The faceless mask: flame eyes and a red grin.
                const face = [[-50, -166], [50, -166], [47, -104], [24, -60], [0, -48], [-24, -60], [-47, -104]];
                const ff = g.createRadialGradient(0, -110, 6, 0, -110, 80);
                ff.addColorStop(0, '#26080c'); ff.addColorStop(1, '#060203');
                path(face, ff, RIM, 2.5);
                for (const s of [-1, 1]) path([[s * 10, -122], [s * 26, -134], [s * 42, -144], [s * 38, -128], [s * 46, -112], [s * 30, -116], [s * 18, -112]], '#ff2a3a');
                path([[-38, -98], [-18, -90], [0, -88], [18, -90], [38, -98], [28, -76], [0, -68], [-28, -76]], RED);
                line([[-32, -92], [-26, -80], [-18, -90], [-10, -76], [0, -88], [10, -76], [18, -90], [26, -80], [32, -92]], WHITE, 2);
                // The chimney of a top hat.
                g.save(); g.rotate(.05);
                const hat = g.createLinearGradient(-64, 0, 70, 0);
                hat.addColorStop(0, '#2a080c'); hat.addColorStop(.2, '#0c0506'); hat.addColorStop(.75, '#070304'); hat.addColorStop(1, '#3a0a10');
                path([[-56, -178], [56, -178], [68, -392], [-62, -398]], hat, RIM, 2.5);
                ellipse(3, -395, 65, 12, '#1c0709', RIM, 2.5);
                path([[-57, -196], [57, -196], [58, -232], [-58, -232]], RED);
                line([[-58, -232], [58, -232]], 'rgba(255,255,255,.5)', 1.5);
                ellipse(0, -176, 104, 18, '#0d0508', RIM, 3);
                g.restore();
            }

            function jokerBody() {
                g.lineJoin = 'round'; g.lineCap = 'round';
                // Grey striped trousers and brown-black winklepickers.
                const legs = [
                    [[-40, -262], [-4, -262], [-30, -140], [-62, -22], [-92, -22], [-76, -140]],
                    [[4, -262], [40, -262], [74, -140], [104, -22], [74, -22], [36, -140]]
                ];
                legs.forEach((leg, n) => {
                    const fill = g.createLinearGradient(n ? 0 : -80, 0, n ? 90 : 0, 0);
                    fill.addColorStop(0, n ? '#2c2b32' : '#5a2a30'); fill.addColorStop(.5, '#24232a'); fill.addColorStop(1, n ? '#7a2a32' : '#2c2b32');
                    path(leg, fill, '#09080b', 2);
                    inside(() => { const m = n ? 1 : -1; for (let k = 0; k < 4; k++) { crease(m * 36, -166 + k * 13, m * 54, -156 + k * 13, m * 72, -166 + k * 11, 2.4, '#08070bbb'); crease(m * 36, -170 + k * 13, m * 54, -161 + k * 13, m * 72, -171 + k * 11, 1.1, n ? '#ff6a7455' : '#c8c4dc44'); } for (let k = 0; k < 3; k++) crease(m * 72, -54 + k * 10, m * 84, -46 + k * 10, m * 98, -54 + k * 9, 2, '#08070baa'); });
                    for (let k = 1; k < 5; k++) {
                        const f = k / 5, top = [leg[0][0] + (leg[1][0] - leg[0][0]) * f, -258];
                        const knee = [leg[5][0] + (leg[2][0] - leg[5][0]) * f, -140], foot = [leg[4][0] + (leg[3][0] - leg[4][0]) * f, -26];
                        line([top, knee, foot], 'rgba(150,148,160,.2)', 1.2);
                    }
                });
                path([[-94, -26], [-60, -26], [-56, -4], [-64, 2], [-136, 4], [-148, -2], [-114, -14]], '#2a1812', '#060405', 2);
                path([[72, -26], [108, -26], [122, -14], [162, -2], [152, 4], [78, 2], [70, -4]], '#2a1812', '#060405', 2);
                line([[-130, -2], [-78, -18]], 'rgba(255,200,170,.25)', 2); line([[88, -18], [148, -4]], 'rgba(255,90,90,.35)', 2);
                rect(-66, -8, 8, 10, '#120a08'); rect(72, -8, 8, 10, '#120a08');
                // The coat's front: black, cut away at the waist, over a high-necked grey waistcoat.
                const coat = g.createLinearGradient(-80, 0, 80, 0);
                coat.addColorStop(0, '#3a1a20'); coat.addColorStop(.2, '#16131a'); coat.addColorStop(.75, '#121016'); coat.addColorStop(1, '#6a1a24');
                const front = [[-66, -414], [66, -414], [76, -370], [62, -300], [48, -266], [62, -204], [84, -146], [50, -168], [24, -248], [0, -244],
                    [-24, -248], [-50, -168], [-84, -146], [-62, -204], [-48, -266], [-62, -300], [-76, -370]];
                path(front, coat, '#050406', 2);
                inside(() => { shine(66, -366, 18, 70, '#ff3446', .5); shine(-62, -372, 16, 60, '#8a90b4', .35); for (const m of [-1, 1]) for (let k = 0; k < 4; k++) { crease(m * 34, -286 + k * 4, m * 52, -300 - k * 12, m * 70, -322 - k * 16, 2.2, '#000000aa'); crease(m * 34, -290 + k * 4, m * 52, -305 - k * 12, m * 70, -328 - k * 16, 1, m > 0 ? '#ff5a6866' : '#a8aed044'); } });
                line([[66, -412], [76, -370], [62, -300], [48, -266], [62, -204], [84, -146]], 'rgba(255,50,66,.75)', 2.5);
                line([[-64, -404], [-74, -370], [-60, -300]], 'rgba(255,255,255,.18)', 2);
                for (const sd of [-1, 1]) {
                    line([[sd * 44, -380], [sd * 40, -300], [sd * 34, -270]], 'rgba(90,86,100,.35)', 2);
                    line([[sd * 46, -236], [sd * 60, -180]], 'rgba(90,86,100,.35)', 2);
                }
                path([[-24, -424], [24, -424], [22, -330], [32, -262], [0, -246], [-32, -262], [-22, -330]], '#3b3942', '#121116', 2);
                line([[-24, -420], [-22, -330], [-32, -262]], 'rgba(255,255,255,.18)', 1.5);
                for (let k = 0; k < 5; k++) { ellipse(-8, -398 + k * 28, 3.4, 3.4, '#d6a843'); ellipse(8, -398 + k * 28, 3.4, 3.4, '#d6a843'); }
                rect(-30, -276, 60, 9, '#1a181e'); rect(-6, -278, 12, 13, '#c9a040');
                // Lapels rolling back from the waistcoat.
                for (const s of [-1, 1]) path([[s * 24, -414], [s * 52, -410], [s * 44, -330], [s * 30, -286], [s * 22, -330]], '#1c1a22', '#050406', 1.5);
                // The far arm hangs with the dagger.
                const sleeve = pts => { line(pts, '#8a1a24', 34); line(pts, '#141218', 28); };
                sleeve([[60, -402], [94, -330], [116, -266]]);
                path([[108, -282], [128, -286], [134, -262], [112, -256]], '#1e1c22');
                ellipse(124, -248, 16, 18, RED, '#5a0008', 2);
                line([[112, -252], [136, -244]], '#7a000c', 2);
                // The dagger, held point down and out.
                path([[118, -246], [134, -238], [176, -146], [168, -142], [116, -234]], '#c9ced6', '#3a3e46', 1.5);
                line([[128, -238], [172, -146]], '#ffffff', 1.5);
                line([[110, -244], [142, -232]], '#1a1a1e', 6);
                line([[120, -262], [126, -248]], '#2a1a14', 7);
                // The high stand-up collar framing the face.
                for (const s of [-1, 1]) {
                    path([[s * 20, -416], [s * 50, -412], [s * 64, -480], [s * 34, -452]], '#121016', '#050406', 2);
                    path([[s * 26, -420], [s * 46, -418], [s * 54, -466], [s * 34, -448]], '#34313b');
                }
                rect(-12, -444, 24, 26, '#c79c8a');
                // Face, mask and hair.
                const skin = g.createLinearGradient(-30, -500, 30, -440);
                skin.addColorStop(0, '#f4dfd0'); skin.addColorStop(1, '#c89a88');
                path([[-30, -500], [30, -500], [32, -472], [22, -446], [0, -434], [-20, -444], [-30, -470]], skin, '#5a3a34', 1.5);
                inside(() => { shine(0, -496, 34, 12, '#5a2c30', .5); shine(24, -454, 13, 18, '#a03a40', .5); shine(-10, -455, 11, 8, '#fff4ea', .6); shine(0, -436, 18, 5, '#7a4440', .5); });
                ellipse(-32, -470, 5, 9, '#d8b0a0'); ellipse(32, -470, 5, 9, '#c99a88');
                line([[-6, -450], [4, -449], [13, -454]], '#6a3530', 2.2);
                line([[1, -466], [4, -460], [0, -458]], 'rgba(120,70,60,.6)', 1.5);
                const mask = [[-52, -500], [-30, -496], [-8, -490], [0, -484], [8, -490], [30, -497], [54, -502], [46, -474], [24, -462], [6, -468],
                    [0, -474], [-6, -468], [-24, -462], [-44, -472]];
                path(mask.map(([x, y]) => [x + 2, y + 3]), 'rgba(0,0,0,.35)');
                path(mask, WHITE, INK, 2);
                path([[0, -484], [8, -490], [30, -497], [54, -502], [46, -474], [24, -462], [6, -468], [0, -474]], 'rgba(160,150,170,.28)');
                for (const s of [-1, 1]) {
                    path([[s * 8, -480], [s * 20, -488], [s * 34, -485], [s * 42, -478], [s * 28, -471], [s * 13, -473]], INK);
                    ellipse(s * 23, -479, 4.2, 4.2, '#8e98a6'); ellipse(s * 22, -480, 1.4, 1.4, WHITE);
                    line([[s * 40, -480], [s * 56, -494]], INK, 3);
                    line([[s * 30, -486], [s * 38, -496]], INK, 2);
                    line([[s * 14, -486], [s * 16, -494]], INK, 1.5);
                }
                // Messy black hair with bangs falling over the mask.
                path([[-50, -468], [-60, -498], [-54, -528], [-66, -540], [-42, -552], [-36, -572], [-12, -562], [2, -580], [16, -562],
                    [40, -572], [44, -550], [68, -544], [56, -520], [64, -494], [52, -466], [46, -494], [-44, -500]], '#0e0c12', '#020203', 2);
                inside(() => { for (let k = 0; k < 20; k++) crease(-2 + (k - 10) * 1.4, -558, (k - 10) * 4.6, -546, (k - 10) * 5.8, -500, 1.2, k % 3 ? '#343a5488' : '#7a86b066'); shine(50, -528, 14, 30, '#ff3446', .5); });
                for (const [x0, y0, x1, y1] of [[-40, -504, -34, -474], [-22, -510, -14, -480], [-2, -508, 6, -482], [18, -510, 28, -478], [38, -504, 48, -472], [-52, -498, -54, -452], [56, -496, 54, -456]])
                    path([[x0 - 11, y0], [x0 + 11, y0 - 2], [x1, y1]], '#0e0c12');
                for (const [x, y, r] of [[-24, -548, .6], [10, -556, .2], [34, -540, -.4], [-44, -528, .9]]) {
                    g.beginPath(); g.ellipse(x, y, 16, 5, r, Math.PI * 1.1, Math.PI * 1.9); g.strokeStyle = 'rgba(120,130,170,.4)'; g.lineWidth = 2; g.stroke();
                }
                line([[48, -548], [62, -520], [56, -494]], 'rgba(255,60,70,.6)', 2);
                // The near arm comes up and the red glove grips the edge of the mask.
                sleeve([[-60, -402], [-110, -440], [-74, -478]]);
                path([[-84, -468], [-64, -486], [-58, -476], [-76, -462]], '#1e1c22');
                g.save(); g.translate(-56, -486); g.rotate(-.5);
                ellipse(0, 0, 15, 17, RED, '#5a0008', 2);
                for (let k = 0; k < 3; k++) line([[4, -10 + k * 8], [16, -14 + k * 8], [20, -6 + k * 8]], RED, 6);
                line([[-6, 10], [6, 14]], '#ff5a66', 2);
                g.restore();
            }

            function card() {
                // The calling card: red stock, a black border and the top-hat logo.
                g.lineJoin = 'miter';
                rect(-92, -132, 192, 272, 'rgba(0,0,0,.55)');
                rect(-100, -140, 192, 272, WHITE);
                rect(-94, -134, 180, 260, RED);
                g.save(); g.beginPath(); g.rect(-94, -134, 180, 260); g.clip();
                for (let y = -134; y < 130; y += 8) for (let x = -94 + (y / 8 % 2) * 4; x < 90; x += 8) {
                    const r = clamp(Math.abs(y + 4) / 130 - .2) * 2.6;
                    if (r > .3) ellipse(x, y, r, r, 'rgba(10,0,3,.5)');
                }
                path([[-94, 60], [86, 20], [86, 126], [-94, 126]], 'rgba(10,0,3,.55)');
                g.restore();
                // Logo: a top hat over a grinning, winking mask.
                g.save(); g.translate(-4, -70);
                ellipse(0, 22, 40, 34, WHITE, INK, 3);
                path([[-24, 12], [-8, 8], [-8, 18], [-24, 20]], INK);
                line([[8, 14], [22, 12]], INK, 4);
                g.beginPath(); g.moveTo(-24, 32); g.quadraticCurveTo(0, 56, 26, 30); g.closePath(); g.fillStyle = INK; g.fill();
                line([[-16, 36], [-10, 44], [-2, 38], [6, 46], [14, 38]], WHITE, 2);
                g.rotate(-.12);
                path([[-28, -6], [28, -6], [24, -50], [-24, -50]], INK);
                rect(-28, -16, 56, 8, RED);
                ellipse(0, -4, 52, 8, INK);
                g.restore();
                ransom('TAKE', -6, 4, 30, 11);
                ransom('YOUR', -6, 44, 30, 31);
                ransom('HEART', -4, 88, 32, 51);
            }

            function hud() {
                // Party plates in the corner: Joker and Morgana, HP green and SP pink.
                [['JOKER', 0, 286, 104], ['MONA', 1, 211, 77]].forEach(([name, i, hp, sp]) => {
                    const x = 30 + i * 18, y = 18 + i * 64;
                    path([[x, y], [x + 168, y - 8], [x + 176, y + 50], [x + 6, y + 58]], INK, WHITE, 3);
                    path([[x + 4, y + 4], [x + 52, y + 2], [x + 56, y + 54], [x + 8, y + 56]], RED);
                    if (i === 0) {
                        ellipse(x + 30, y + 28, 15, 17, '#f0d8c8');
                        path([[x + 12, y + 26], [x + 30, y + 20], [x + 48, y + 26], [x + 44, y + 32], [x + 30, y + 28], [x + 16, y + 32]], WHITE, INK, 1.5);
                        path([[x + 12, y + 22], [x + 14, y + 8], [x + 30, y + 2], [x + 46, y + 8], [x + 50, y + 24], [x + 40, y + 16], [x + 22, y + 16]], '#0e0c12');
                    } else {
                        path([[x + 12, y + 18], [x + 16, y + 2], [x + 24, y + 14]], INK);
                        path([[x + 50, y + 18], [x + 46, y + 2], [x + 38, y + 14]], INK);
                        ellipse(x + 31, y + 26, 20, 17, INK);
                        ellipse(x + 31, y + 34, 12, 8, WHITE);
                        ellipse(x + 23, y + 24, 6, 7, '#3fb4ff'); ellipse(x + 39, y + 24, 6, 7, '#3fb4ff');
                        ellipse(x + 23, y + 25, 2, 4, INK); ellipse(x + 39, y + 25, 2, 4, INK);
                        rect(x + 18, y + 42, 26, 6, '#f2c418');
                    }
                    text(name, x + 64, y + 16, 15, WHITE, 'Arial Black');
                    text('HP', x + 64, y + 30, 10, '#8ce05a', 'Arial Black'); text(String(hp), x + 160, y + 30, 13, WHITE, 'Arial Black', 'right');
                    rect(x + 64, y + 33, 96, 4, '#1f3a18'); rect(x + 64, y + 33, 96 * hp / 300, 4, '#7ad64a');
                    text('SP', x + 64, y + 48, 10, '#ff7ac8', 'Arial Black'); text(String(sp), x + 160, y + 48, 13, WHITE, 'Arial Black', 'right');
                    rect(x + 64, y + 51, 96, 3, '#3a1830'); rect(x + 64, y + 51, 96 * sp / 120, 3, '#ff5ab8');
                });
            }

            // 1. The set: red panel, speed lines, Shibuya and the crossing.
            stamp('phantom:set', 1440, 900, 0, 0, backdrop, 0, 0);
            // Panels slash in from the right on the beat.
            const hit = clamp(bass * 1.6);
            if (hit > 0) {
                for (let k = 0; k < 2; k++) {
                    const n = beat * 2 + k, y = 110 + noise(n) * 560, hgt = 50 + noise(n + 1) * 80, tilt = -.18 + noise(n + 2) * .12;
                    // Whip in from the right, hold, then cut away before the next hit.
                    const reach = ease(phase / .18), fade = hit * clamp((.62 - phase) / .14);
                    if (fade <= 0) continue;
                    const x0 = 1460 - reach * (480 + noise(n + 3) * 300);
                    g.save(); g.translate(x0, y); g.rotate(tilt); g.globalAlpha = fade;
                    path([[-10, -6], [900, -6], [900, hgt + 6], [22, hgt + 6], [-38, hgt * .55], [4, hgt * .4]], WHITE);
                    path([[0, 0], [900, 0], [900, hgt], [30, hgt], [-26, hgt * .55], [14, hgt * .4]], k ? INK : RED);
                    path([[40, hgt - 14], [900, hgt - 14], [900, hgt - 6], [36, hgt - 6]], k ? RED : INK);
                    g.restore();
                }
            }
            // Halftone pulse and the red rim light behind Arsène.
            g.save(); g.globalCompositeOperation = 'lighter';
            g.globalAlpha = .32 + bass * .45 + kick * bass * .15;
            const sc = 1 + bass * .2 + kick * bass * .05;
            stamp('phantom:dots', 1000, 760, 500, 380, dots, 1000, 300, 0, sc);
            g.restore();
            // Red stars spin behind the summoning.
            for (let i = 0; i < 6; i++) {
                const x = 640 + noise(i + 60) * 780, y = 60 + noise(i + 61) * 520, r = 14 + noise(i + 62) * 26;
                const s = 1 + (i % 2 ? kick * bass * .5 : 0);
                transformed(x, y + Math.sin(t * 1.2 + i) * 6, t * (i % 2 ? .7 : -.5) + i, s, () => {
                    star(4, 5, r + 6, '#00000099'); star(0, 0, r + 5, i % 3 ? INK : WHITE); star(0, 0, r, i % 3 ? RED : INK);
                });
            }
            // 2. Arsène: wings sway on the high end, the body breathes, chains drift.
            const AX = 1000, AY = 384 + Math.sin(t * .9) * 6 - bass * 6, AS = .95;
            const flap = Math.sin(t * 1.1) * .04 + air * .09 + kick * bass * .04;
            g.save(); g.translate(AX, AY); g.scale(AS, AS);
            stamp('phantom:wing', 520, 640, 40, 460, wing, 62, 10, .12 - flap);
            stamp('phantom:wing', 520, 640, 40, 460, wing, -62, 10, -.12 + flap, -1, 1);
            stamp('phantom:arsene', 820, 920, 410, 470, arsene, 0, 0);
            // Chains loop round him; the treble sets them swinging.
            const chain = (pts, seed) => {
                for (let i = 0; i < pts.length - 1; i++) {
                    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], ang = Math.atan2(y1 - y0, x1 - x0);
                    g.beginPath(); g.ellipse(x0, y0, 11, i % 2 ? 2.5 : 6.5, ang, 0, TAU);
                    g.strokeStyle = i % 2 ? '#5a5258' : '#9a9096'; g.lineWidth = 3.4; g.stroke();
                    if (i % 2 === 0 && noise(i + seed) < .3) { g.strokeStyle = 'rgba(255,80,90,.8)'; g.lineWidth = 1.2; g.stroke(); }
                }
            };
            const sw = Math.sin(t * 1.4) * 14 + air * 26;
            for (const [cx, cy, rx, ry, tilt, from, to, seed] of [[0, 120, 270, 70, -.12, .1, Math.PI - .1, 3], [0, -6, 230, 48, .16, .15, Math.PI - .2, 9]]) {
                const pts = [];
                for (let k = 0; k <= 34; k++) {
                    const u = from + (to - from) * k / 34, wob = Math.sin(u * 3 + t * 1.6) * sw * .25;
                    const ex = Math.cos(u) * rx, ey = Math.sin(u) * ry + wob;
                    pts.push([cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt)]);
                }
                chain(pts, seed);
            }
            const hang = [];
            for (let k = 0; k <= 20; k++) {
                const f = k / 20;
                hang.push([-286 + f * 90 + Math.sin(f * 3 + t * 1.3) * sw * f * .6, -150 + f * 170 + Math.sin(f * Math.PI) * 30]);
            }
            chain(hang, 21);
            // The flame eyes glow, harder on the kick.
            g.globalCompositeOperation = 'lighter';
            for (const s of [-1, 1]) glow(s * 28, -128, 40 + bass * 40, '#ff3040', .35 + bass * .4 + kick * bass * .2);
            g.restore();
            // 3. Joker: coat tails flare behind him, an idle bob, then the body and mask.
            const JX = 1036, JY = 884 - Math.abs(Math.sin(t * 2.2)) * 4 - kick * bass * 6, JS = .94;
            g.save(); g.translate(JX, JY); g.scale(JS, JS);
            const w1 = 26 * Math.sin(t * 2.3) + 40 * air + 18 * bass, w2 = 10 * Math.sin(t * 3.1 + 1);
            for (const s of [-1, 1]) {
                const fl = s < 0 ? w1 * .6 : w1;
                g.beginPath(); g.moveTo(s * 54, -300);
                g.bezierCurveTo(s * 96, -210, s * (150 + fl), -120, s * (210 + fl), -30 + w2);
                g.lineTo(s * (176 + fl * .7), -46 + w2); g.lineTo(s * (150 + fl * .6), -20 + w2 * .5);
                g.bezierCurveTo(s * 100, -110, s * 60, -190, s * 20, -258); g.closePath();
                g.fillStyle = '#100e13'; g.fill(); g.strokeStyle = '#050406'; g.lineWidth = 2; g.stroke();
                g.beginPath(); g.moveTo(s * 60, -270);
                g.bezierCurveTo(s * 100, -190, s * (136 + fl * .8), -120, s * (176 + fl * .7), -46 + w2);
                g.lineTo(s * (150 + fl * .6), -20 + w2 * .5);
                g.bezierCurveTo(s * 100, -110, s * 64, -190, s * 34, -250); g.closePath();
                g.fillStyle = s > 0 ? '#b8001a' : '#6a000e'; g.fill();
                line([[s * 54, -300], [s * 96, -210], [s * (210 + fl), -30 + w2]], 'rgba(255,60,72,.5)', 2);
            }
            stamp('phantom:joker', 420, 640, 210, 600, jokerBody, 0, 0);
            // The dagger catches the light on the beat.
            g.globalCompositeOperation = 'lighter';
            star(170, -150, 6 + 22 * (kick * bass + air * .4), rgba(WHITE, .5 + .5 * air), .3, 4);
            glow(-56, -486, 30 + bass * 30, RED, .2 + bass * .3);
            g.restore();
            // 4. The calling card floats in front of the skyline.
            const flip = Math.cos(t * .7) * .25 + .75;
            stamp('phantom:card', 230, 310, 110, 150, card, 718, 588 + Math.sin(t * 1.1) * 10, -.16 + Math.sin(t * .6) * .05, flip, 1);
            // 5. Command menu in the game's jagged style; the cursor moves every two bars.
            const items = [['PERSONA', 'tri'], ['GUN', 'sq'], ['MELEE', 'x'], ['GUARD', 'o'], ['ITEM', 'tri'], ['TACTICS', 'sq']];
            const pick = Math.floor(beats / 8) % items.length;
            const command = (label, glyph, i, on) => {
                const x = 1242 + i * 12 + (on ? -16 - kick * bass * 10 : 0), y = 392 + i * 42;
                g.save(); g.translate(x, y); g.rotate(-.06 + (i % 2 ? .03 : -.02));
                const w = on ? 196 : 168;
                if (on) path([[-10, -26], [w + 14, -34], [w + 4, 22], [-16, 18]], WHITE);
                path([[0, -20], [w, -26], [w - 6, 14], [-6, 12]], on ? RED : INK, on ? null : 'rgba(255,255,255,.7)', 2);
                ellipse(16, -4, 13, 13, on ? WHITE : '#1d1a1e', on ? INK : WHITE, 2);
                const ink = on ? INK : WHITE;
                if (glyph === 'tri') path([[16, -11], [23, 1], [9, 1]], null, ink, 2);
                else if (glyph === 'sq') path([[10, -10], [22, -10], [22, 2], [10, 2]], null, ink, 2);
                else if (glyph === 'x') { line([[10, -10], [22, 2]], ink, 2); line([[22, -10], [10, 2]], ink, 2); }
                else ellipse(16, -4, 6, 6, null, ink, 2);
                text(label, 36, 4, on ? 24 : 20, on ? WHITE : '#e8e2e2', 'Impact');
                if (on) star(w + 6, -26, 13 + kick * 5, INK, t * 2);
                g.restore();
            };
            stamp('phantom:menu', 240, 300, -1200, -350, () => items.forEach(([label, glyph], i) => command(label, glyph, i, false)), 0, 0);
            command(items[pick][0], items[pick][1], pick, true);
            // 6. ALL-OUT ATTACK: on a strong bass every eight bars, the eyes cut in.
            const cycle = beats % 32, strength = clamp((bass - .36) / .14);
            if (cycle >= 30 && strength > 0) {
                const age = (cycle - 30) * beatLen, inn = ease(age / .16), out = clamp(1 - (cycle - 31.4) / .6);
                const alpha = strength * out;
                g.save(); g.globalAlpha = alpha; g.translate(600 + (1 - inn) * 900, 560); g.rotate(-.07);
                path([[-30, -96], [900, -112], [900, 96], [0, 104]], WHITE);
                path([[-10, -84], [900, -98], [900, 84], [14, 92]], INK);
                path([[60, 40], [900, 10], [900, 84], [40, 90]], RED);
                for (let x = 20; x < 900; x += 14) for (let y = -80; y < 30; y += 14) {
                    const r = clamp((x - 200) / 700) * 3;
                    if (r > .4) ellipse(x + (y / 14 % 2) * 7, y, r, r, 'rgba(230,0,18,.6)');
                }
                // Joker's eyes, close up through the white mask.
                const m = [[-150, -10], [-90, -40], [-20, -26], [0, -8], [20, -26], [90, -40], [160, -48], [130, 30], [60, 48], [12, 26], [0, 12], [-12, 26], [-60, 48], [-120, 30]];
                g.save(); g.translate(640, -10); g.scale(.8, .8);
                path(m, WHITE, INK, 4);
                for (const s of [-1, 1]) {
                    path([[s * 22, 2], [s * 60, -18], [s * 100, -10], [s * 118, 6], [s * 78, 26], [s * 36, 22]], INK);
                    ellipse(s * 66, 4, 13, 13, '#8e98a6'); ellipse(s * 62, 0, 4, 4, WHITE);
                    line([[s * 114, 2], [s * 160, -30]], INK, 7);
                }
                g.restore();
                g.textBaseline = 'middle';
                const word = 'ALL-OUT ATTACK';
                [...word].forEach((ch, i) => {
                    const x = 70 + i * 29, y = -2 + (i % 2 ? -6 : 6);
                    text(ch, x + 4, y + 5, 64, RED, 'Impact', 'center');
                    text(ch, x, y, 64, WHITE, 'Impact', 'center');
                });
                g.textBaseline = 'alphabetic';
                g.restore();
            }
            // 7. Party plates, top right.
            stamp('phantom:hud', 230, 150, 0, 0, hud, 1208, 30);
        },
        portal() {
            // Aperture Science test chamber 00: white panels, two portals, the cube and the radio.
            const blue = '#3baeff', orange = '#ff9b3b', ink = '#0b1117', pink = '#f27fb0';
            const VX = 990, VY = 352, P = (x, y, z) => [VX + (x - VX) * z, VY + (y - VY) * z];
            const gates = [[772, 392, blue, orange], [1244, 392, orange, blue]], RX = 64, RY = 124;
            const oval = (x, y, rx, ry, color, power) => transformed(x, y, 0, 1, () => {
                g.scale(rx / ry, 1); glow(0, 0, ry, color, power);
            });
            const heart = (x, y, r, color) => {
                g.beginPath(); g.moveTo(x, y + r * .9);
                g.bezierCurveTo(x - r * 1.3, y + r * .05, x - r * .7, y - r * .95, x, y - r * .32);
                g.bezierCurveTo(x + r * .7, y - r * .95, x + r * 1.3, y + r * .05, x, y + r * .9);
                g.fillStyle = color; g.fill();
            };
            // One face of the Weighted Companion Cube, centred on 0,0.
            function face(s, shade) {
                const h = s / 2;
                g.beginPath(); g.roundRect(-h, -h, s, s, s * .08); g.fillStyle = shade; g.fill();
                g.strokeStyle = ink; g.lineWidth = s * .025; g.stroke();
                for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                    g.beginPath(); g.roundRect(u < 0 ? -h + 2 : h * .42 - 2, v < 0 ? -h + 2 : h * .42 - 2, h * .58, h * .58, s * .07);
                    g.fillStyle = '#d5d9dc'; g.fill(); g.strokeStyle = '#4d555c'; g.lineWidth = s * .015; g.stroke();
                    rect(u * h * .7 - s * .03, v * h * .7 - s * .03, s * .06, s * .06, '#7c858c');
                }
                for (const r of [0, 1]) transformed(0, 0, r * Math.PI / 2, 1, () => {
                    rect(-s * .09, -h + 3, s * .18, s * .1, '#5b636a'); rect(-s * .09, h - 3 - s * .1, s * .18, s * .1, '#5b636a');
                    rect(-s * .05, -h + 5, s * .1, s * .03, pink); rect(-s * .05, h - 5 - s * .03, s * .1, s * .03, pink);
                });
                ellipse(0, 0, s * .23, s * .23, '#e3e6e8', '#5b636a', s * .03);
                ellipse(0, 0, s * .18, s * .18, null, pink, s * .02);
                heart(0, s * .01, s * .11, pink);
            }
            function cube(s) {
                const h = s / 2, d = s * .34;
                // Seen from above and right of the vanishing point: the top and the left side show.
                const ox = d * .55, oy = d * .5;
                path([[-h, -h], [h, -h], [h - ox, -h - oy], [-h - ox, -h - oy]], '#c3c9cd', ink, s * .02);
                path([[-h, -h], [-h - ox, -h - oy], [-h - ox, h - oy], [-h, h]], '#646d74', ink, s * .02);
                transformed(-ox * .5, -h - oy * .5, 0, 1, () => { g.scale(1, .32); ellipse(0, 0, s * .2, s * .2, '#e3e6e8'); heart(0, 0, s * .11, '#d8789f'); });
                transformed(-h - ox * .5, -oy * .5, 0, 1, () => { g.transform(.42, -.45, 0, 1, 0, 0); ellipse(0, 0, s * .2, s * .2, '#a9b0b5'); heart(0, 0, s * .11, '#c56b90'); });
                face(s, '#9aa2a8');
            }
            function chamber() {
                // Ceiling, then left (black, non-portal) and right walls, floor and back wall.
                gradient(0, 0, 1440, 360, '#05080c', '#1d262e');
                path([P(590, 100, 1), P(1390, 100, 1), P(1390, 100, 3.5), P(590, 100, 3.5)], '#11181f');
                for (const z of [1, 1.18, 1.42, 1.75, 2.3]) {
                    const [x0, y] = P(590, 100, z), [x1] = P(1390, 100, z);
                    line([[x0, y], [x1, y]], '#26313b', 3);
                }
                for (const x of [790, 990, 1190]) {
                    const strip = [P(x - 26, 100, 1.04), P(x + 26, 100, 1.04), P(x + 26, 100, 1.9), P(x - 26, 100, 1.9)];
                    path(strip, '#eef6ff'); glow(...P(x, 100, 1.4), 120, '#cfe6ff', .25);
                }
                path([[590, 100], [590, 600], P(590, 600, 4), P(590, 100, 4)], '#151b21');
                for (const z of [1, 1.22, 1.52, 1.95, 2.6, 3.6]) line([P(590, 100, z), P(590, 600, z)], '#05080b', 5);
                for (let y = 100; y <= 600; y += 125) line([[590, y], P(590, y, 4)], '#05080b', 4);
                for (const z of [1.08, 1.36, 1.74, 2.27]) for (let y = 112; y < 600; y += 125) {
                    const q = [P(590, y, z), P(590, y + 100, z), P(590, y + 100, z + .14 * z), P(590, y, z + .14 * z)];
                    path(q, '#1f272f'); line([q[0], q[3]], '#38434e', 2);
                }
                // One panel stands proud of the wall with light behind it, over a long smoked window.
                const wall = (y0, y1, z0, z1) => [P(590, y0, z0), P(590, y0, z1), P(590, y1, z1), P(590, y1, z0)];
                path(wall(124, 216, 1.3, 2.4), '#0b1319', '#46525d', 4);
                const office = g.createLinearGradient(...P(590, 170, 2.4), ...P(590, 170, 1.3)); office.addColorStop(0, '#12303f'); office.addColorStop(1, '#2f6f8c');
                path(wall(132, 208, 1.33, 2.35), office);
                for (const z of [1.5, 1.72, 2]) line([P(590, 132, z), P(590, 208, z)], '#0b1319', 6);
                for (const z of [1.4, 1.62, 1.86, 2.16]) path(wall(180, 208, z, z * 1.06), '#0a1820');
                glow(...P(590, 170, 1.8), 210, '#5fc4f0', .16);
                glow(...P(590, 420, 1.44), 170, '#ffb760', .34);
                path(wall(355, 470, 1.34, 1.54), '#ffcf8a'); path(wall(350, 462, 1.37, 1.56), '#2a333c', '#59656f', 2);
                for (const [z, color] of [[1.06, '#3aa8ff'], [1.2, '#3aa8ff']]) shine(...P(640, 600, z), 150, 30, color, .2);
                path([[1390, 100], [1390, 600], P(1390, 600, 1.5), P(1390, 100, 1.5)], '#cfd6dc');
                for (const z of [1.06, 1.13]) line([P(1390, 100, z), P(1390, 600, z)], '#59636c', 2);
                // Polished dark floor tiles.
                path([[590, 600], [1390, 600], P(1390, 600, 2.4), P(590, 600, 2.4)], '#2a3138');
                gradient(0, 600, 1440, 300, '#3a434b', '#11161b');
                for (let i = -8; i <= 8; i++) line([P(990 + i * 133, 600, 1), P(990 + i * 133, 600, 2.4)], '#0d1216', 3);
                for (const z of [1, 1.17, 1.38, 1.65, 2, 2.45]) { const y = P(0, 600, z)[1]; rect(0, y, 1440, 3, '#0d1216'); rect(0, y + 3, 1440, 1, '#5c6873'); }
                // Back wall: white portable panels with dark seams; the bottom row is bare metal.
                rect(590, 100, 800, 500, '#1a2027');
                for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
                    const x = 590 + i * 133.3, y = 100 + j * 125, metal = j === 3 && (i < 2 || i > 3);
                    gradient(x + 3, y + 3, 127, 119, metal ? '#3a434c' : '#f4f6f7', metal ? '#20262d' : '#c9d0d5');
                    rect(x + 3, y + 3, 127, 2, metal ? '#58636d' : '#ffffff');
                    rect(x + 3, y + 119, 127, 3, metal ? '#12171c' : '#9aa5ad');
                }
                // Observation window, lit office behind smoked glass.
                rect(1108, 110, 270, 92, '#2a323a'); rect(1114, 116, 258, 80, '#0a1218');
                gradient(1118, 120, 250, 72, '#1d3a4e', '#081117');
                for (let i = 0; i < 4; i++) {
                    rect(1132 + i * 60, 160, 36, 22, '#0f1d27'); rect(1138 + i * 60, 164, 24, 3, i % 2 ? '#7fd0ff' : '#ffc78a');
                    path([[1118 + i * 66, 120], [1150 + i * 66, 120], [1180 + i * 66, 192], [1148 + i * 66, 192]], '#ffffff10');
                }
                rect(1108, 200, 270, 6, '#59646e');
                // The chamber sign: number, progress, hazard pictograms, logo.
                rect(928, 128, 124, 372, '#8f9aa2'); gradient(932, 132, 116, 364, '#fbfbf6', '#dfe3e0');
                glow(990, 290, 190, '#ffffff', .25);
                text('00', 941, 214, 76, '#1a1a1a', 'Arial', 'left');
                rect(941, 226, 98, 3, '#1a1a1a');
                text('00/19', 1039, 248, 13, '#1a1a1a', 'Arial', 'right');
                for (let i = 0; i < 19; i++) rect(941 + i * 5.2, 256, 3.6, 8, i < 1 ? '#1a1a1a' : '#c4c8c6');
                const icon = (x, y, on, draw) => {
                    rect(x, y, 40, 40, on ? '#1a1a1a' : '#d4d7d5');
                    g.save(); g.translate(x + 20, y + 20); draw(on ? '#fbfbf6' : '#b2b6b4'); g.restore();
                };
                const pics = [
                    col => { rect(-9, -9, 18, 18, col); rect(-4, -14, 8, 4, col); },
                    col => { rect(-9, -2, 18, 14, col); path([[-4, -16], [4, -16], [0, -6]], col); },
                    col => { ellipse(0, 0, 8, 8, col); line([[-14, 0], [-8, 0]], col, 3); line([[8, 0], [14, 0]], col, 3); },
                    col => { path([[-12, 8], [-6, 2], [0, 8], [6, 2], [12, 8]], null, col, 3, false); ellipse(0, -8, 4, 4, col); },
                    col => { ellipse(-3, -9, 4, 4, col); line([[-3, -5], [0, 5], [-6, 13]], col, 3); line([[0, 5], [6, 13]], col, 3); line([[-10, -2], [8, -4]], col, 3); },
                    col => { path([[-10, 12], [-10, -2], [10, -2], [10, 12]], col); rect(-2, -10, 4, 8, col); ellipse(0, -12, 2, 3, '#ff7a1a'); },
                    col => { ellipse(0, 0, 11, 11, null, col, 3); line([[-8, 8], [8, -8]], col, 3); },
                    col => { path([[0, -12], [12, 10], [-12, 10]], null, col, 3); rect(-1.5, -4, 3, 8, col); }
                ];
                pics.forEach((draw, i) => icon(944 + (i % 2) * 52, 274 + Math.floor(i / 2) * 45, i < 3 || i === 5, draw));
                // Bottom-row service hatch and the cube dropper pipe overhead.
                rect(846, 100, 56, 44, '#262e35'); ellipse(874, 144, 30, 9, '#0d1216', '#c9d0d5', 3);
                glow(874, 146, 40, '#ffe7c2', .25);
                // Floor shadows, gloss and the portals' cast light.
                for (const [x, , color] of gates) {
                    oval(x, 610, 120, 26, color, .45);
                }
                for (let i = 0; i < 500; i++) rect(noise(i) * 1440, 610 + noise(i + 31) * 290, 2 + noise(i + 10) * 40, 1, '#ffffff12');
            }
            function logo(x, y, r, color, hole) {
                transformed(x, y, 0, 1, () => {
                    for (let i = 0; i < 8; i++) transformed(0, 0, i * TAU / 8, 1, () => {
                        path([[r * .44, -r * .2], [r * .98, -r * .2], [r * .88, r * .42], [r * .3, r * .2]], color);
                    });
                    ellipse(0, 0, r * .36, r * .36, hole);
                });
            }
            // Through each portal: the room seen from the other portal, tinted by its rim.
            function view(color, other, flip) {
                // A smaller chamber beyond: back wall, side walls, floor, and the far portal.
                const bx = flip * 10, bw = 40, top = -62, bot = 30;
                rect(-RX * 2, -RY * 2, RX * 4, RY * 4, '#1a2026');
                path([[-RX * 2, -RY * 2], [RX * 2, -RY * 2], [bx + bw, top], [bx - bw, top]], '#0e1318');
                path([[-RX * 2, RY * 2], [RX * 2, RY * 2], [bx + bw, bot], [bx - bw, bot]], '#2c343b');
                path([[-RX * 2, -RY * 2], [bx - bw, top], [bx - bw, bot], [-RX * 2, RY * 2]], flip > 0 ? '#2a3239' : '#b9c2c8');
                path([[RX * 2, -RY * 2], [bx + bw, top], [bx + bw, bot], [RX * 2, RY * 2]], flip > 0 ? '#b9c2c8' : '#2a3239');
                for (const k of [.45, .7]) {
                    const sx = flip > 0 ? RX * 2 + (bx + bw - RX * 2) * k : -RX * 2 + (bx - bw + RX * 2) * k;
                    line([[sx, -RY * 2 + (top + RY * 2) * k], [sx, RY * 2 + (bot - RY * 2) * k]], '#6d7881', 2);
                }
                for (let i = -2; i <= 2; i++) line([[bx + i * bw * .5, bot], [i * RX * .9, RY * 2]], '#14191e', 2);
                gradient(bx - bw, top, bw * 2, bot - top, '#f2f4f5', '#aab3ba');
                for (const u of [-1, 0, 1]) line([[bx + u * bw * .5, top], [bx + u * bw * .5, bot]], '#7d878f', 1.5);
                line([[bx - bw, top + 31], [bx + bw, top + 31]], '#7d878f', 1.5);
                ellipse(bx - flip * 18, -16, 11, 22, rgba(other, .35), other, 3);
                transformed(bx + flip * 16, bot - 2, 0, .26, () => cube(90));
                glow(bx, top + 10, 70, '#ffffff', .25);
                gradient(-RX, -RY, RX * 2, RY * 2, rgba(color, .22), rgba(color, .04));
            }
            function scene() {
                chamber();
                logo(965, 476, 13, '#1a1a1a', '#e6e9e7');
                text('APERTURE', 982, 474, 9, '#1a1a1a', 'Arial', 'left');
                text('LABORATORIES', 982, 485, 6, '#1a1a1a', 'Arial', 'left');
                for (const [x, y, color, other] of gates) {
                    transformed(x, y, 0, 1, () => {
                        g.beginPath(); g.ellipse(0, 0, RX, RY, 0, 0, TAU); g.save(); g.clip();
                        view(color, other, x < VX ? 1 : -1); g.restore();
                    });
                }
                // Turret on the left, half in shadow.
                transformed(676, 598, 0, 1, () => {
                    for (const [x0, x1] of [[-6, -30], [6, 28], [0, 4]]) line([[x0, -30], [x1, 14]], '#2b3036', 4);
                    g.beginPath(); g.ellipse(0, -66, 20, 44, 0, 0, TAU);
                    const shell = g.createLinearGradient(-20, 0, 20, 0);
                    shell.addColorStop(0, '#f4f6f7'); shell.addColorStop(1, '#8f989f'); g.fillStyle = shell; g.fill();
                    g.strokeStyle = ink; g.lineWidth = 2; g.stroke();
                    rect(-1, -108, 2, 84, '#2b3036');
                    for (const s of [-1, 1]) path([[s * 20, -84], [s * 30, -80], [s * 30, -52], [s * 20, -48]], '#cfd5d9', ink, 1.5);
                    ellipse(0, -70, 6, 6, '#300', '#000', 2); ellipse(0, -70, 3, 3, '#ff2a1a');
                });
                gradient(0, 0, 700, 900, '#04070bdd', '#04070b00', true);
                gradient(0, 700, 1440, 200, '#0a0e1200', '#05080bcc');
                // The cube, resting on the floor right of centre.
                ellipse(1150, 676, 92, 14, '#05080b99');
                transformed(1140, 612, 0, 1, () => cube(118));
                // Radio's shadow on the floor.
                ellipse(964, 836, 160, 22, '#020406cc');
            }
            const plate = layer('portal-ap', 1440, 900, scene);
            const cubeArt = layer('portal-cube', 160, 160, () => transformed(84, 90, 0, 1, () => cube(100)));
            // A slow camera drift: the whole chamber is drawn a few percent oversized.
            const dx = Math.sin(t * .11) * 14, dy = Math.sin(t * .07 + 1) * 6;
            g.save(); g.translate(720 + dx, 450 + dy); g.scale(1.03, 1.03); g.translate(-720, -450);
            if (plate) g.drawImage(plate, 0, 0); else scene();
            // Turret laser sweeping across the floor.
            const aim = 1150 + Math.sin(t * .4) * 220;
            g.save(); g.globalCompositeOperation = 'lighter';
            line([[676, 528], [aim, 720]], rgba('#ff2a1a', .55), 2); line([[676, 528], [aim, 720]], rgba('#ff2a1a', .12), 7);
            glow(aim, 720, 16, '#ff2a1a', .7); glow(676, 528, 14, '#ff2a1a', .8);
            // Portal rims shimmer on air; the floor spill swells on bass.
            for (const [x, y, color] of gates) {
                transformed(x, y, 0, 1, () => {
                    g.scale(RX / RY, 1);
                    const ring = g.createRadialGradient(0, 0, RY * .82, 0, 0, RY * (1.32 + bass * .2));
                    ring.addColorStop(0, rgba(color, 0)); ring.addColorStop(.25, rgba(color, .55 + bass * .35)); ring.addColorStop(1, rgba(color, 0));
                    rect(-RY * 1.6, -RY * 1.6, RY * 3.2, RY * 3.2, ring);
                });
                oval(x, 612, 140, 26 + bass * 16, color, .25 + bass * .4);
                for (let k = 0; k < 2; k++) {
                    g.beginPath();
                    for (let i = 0; i <= 48; i++) {
                        const th = i / 48 * TAU, wob = 1 + (Math.sin(th * 7 + t * (3 + k) + k * 2) * .02 + Math.sin(th * 13 - t * 5) * .012) * (1 + air * 3) + k * .05;
                        const px = x + Math.cos(th) * RX * wob, py = y + Math.sin(th) * RY * wob;
                        i ? g.lineTo(px, py) : g.moveTo(px, py);
                    }
                    g.strokeStyle = k ? rgba(color, .5 + air * .4) : color; g.lineWidth = k ? 9 + air * 6 : 6; g.stroke();
                }
                g.beginPath(); g.ellipse(x, y, RX - 2, RY - 2, 0, 0, TAU); g.strokeStyle = rgba('#ffffff', .85); g.lineWidth = 2.5; g.stroke();
                for (let j = 0; j < 22; j++) {
                    const th = noise(j + x) * TAU + t * (j % 2 ? .6 : -.5), p = (noise(j * 3 + x) + t * .7) % 1;
                    const r = 1 + p * .25;
                    rect(x + Math.cos(th) * RX * r, y + Math.sin(th) * RY * r, 3, 3, rgba(color, (1 - p) * (.4 + air * .6)));
                }
            }
            g.restore();
            // Every so often a storage cube drops out of orange and falls back into blue.
            const loop = (t * .085) % 1;
            if (loop < .42 && cubeArt) {
                const p = loop / .42, [x0, y0] = gates[1], [x1, y1] = gates[0];
                const x = x0 + (x1 - x0) * p, y = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * 190;
                const fade = Math.min(1, p * 8, (1 - p) * 8);
                g.save();
                g.beginPath(); g.rect(0, 0, 1440, 900);
                if (p < .14) g.ellipse(x0, y0, RX, RY, 0, 0, TAU);
                g.clip('evenodd');
                transformed(x, y, -p * 5.2, .78 + .1 * Math.sin(p * Math.PI), () => {
                    g.globalAlpha = .6 + fade * .4; g.drawImage(cubeArt, -84, -90);
                });
                g.restore();
            }
            g.restore();
            // The radio: white dome, two grilles, 85.2 FM, an arc light and a black antenna.
            transformed(964, 828, Math.sin(t * 5) * .006 * bass, 1, () => {
                const w = 122, h = 168;
                line([[66, -120], [128, -292]], '#05070a', 7); line([[66, -120], [128, -292]], '#6b757d', 2.5);
                ellipse(128, -294, 5, 5, '#2b3036', '#05070a', 2);
                const dome = () => {
                    g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w, -h * .3);
                    g.bezierCurveTo(-w, -h * 1.2, w, -h * 1.2, w, -h * .3); g.lineTo(w, 0); g.closePath();
                };
                dome();
                const shell = g.createLinearGradient(-w, -h, w * .6, 0);
                shell.addColorStop(0, '#ffffff'); shell.addColorStop(.55, '#e1e5e8'); shell.addColorStop(1, '#9ea7ae');
                g.fillStyle = shell; g.fill(); g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
                // Front face: two black grilles either side of the tuner, clipped to the dome.
                g.save(); dome(); g.clip();
                for (const s of [-1, 1]) {
                    g.beginPath(); g.roundRect(s < 0 ? -w + 12 : 40, -128, w - 52, 116, 12); g.fillStyle = '#16191c'; g.fill();
                    for (let i = 0; i < 11; i++) rect(s < 0 ? -w + 18 : 46, -120 + i * 9.6, w - 64, 3.5, '#3d454c');
                }
                g.restore();
                rect(-w - 4, -6, w * 2 + 8, 6, '#59636c'); gradient(-w - 8, 0, w * 2 + 16, 16, '#6e777e', '#2c3238');
                g.beginPath(); g.roundRect(-34, -126, 68, 116, 8); g.fillStyle = '#c8ced3'; g.fill(); g.strokeStyle = '#59636c'; g.lineWidth = 2; g.stroke();
                rect(-28, -118, 56, 28, '#0c1a22'); text('85.2', -2, -97, 17, '#7fe4ff', 'Arial', 'center');
                text('FM', 17, -97, 7, '#7fe4ff', 'Arial', 'left');
                ellipse(0, -60, 16, 16, '#3c444b', ink, 2); line([[0, -60], [11 * Math.cos(t * .4), -60 + 11 * Math.sin(t * .4)]], '#e8ecef', 3);
                logo(0, -26, 9, '#59636c', '#c8ced3');
                // The arc light over the face.
                g.beginPath(); g.arc(0, -64, 98, Math.PI * 1.2, Math.PI * 1.8); g.strokeStyle = '#1b2026'; g.lineWidth = 9; g.stroke();
                g.beginPath(); g.arc(0, -64, 98, Math.PI * 1.2, Math.PI * 1.8); g.strokeStyle = rgba(blue, .55 + bass * .45); g.lineWidth = 4; g.stroke();
                ellipse(-46, -146, 4, 4, rgba('#ff3a2a', .7 + .3 * Math.sin(t * 2)));
                g.save(); g.globalCompositeOperation = 'lighter';
                glow(0, -80, 160 + bass * 70, blue, .1 + bass * .4);
                glow(-46, -146, 12, '#ff3a2a', .7);
                g.restore();
            });
            // Notes float up out of the speaker on the beat.
            g.save(); g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 7; i++) {
                const p = (t * .22 + i / 7) % 1, x = 964 + (noise(i) - .5) * 240 + Math.sin(p * 6 + i) * 24, y = 660 - p * 290;
                const al = Math.sin(p * Math.PI) * (.25 + bass * .65), col = i % 2 ? blue : orange;
                ellipse(x, y, 7, 5, rgba(col, al)); line([[x + 6, y], [x + 6, y - 26]], rgba(col, al), 2.5);
                if (i % 3 === 0) { ellipse(x + 18, y - 4, 7, 5, rgba(col, al)); line([[x + 24, y - 4], [x + 24, y - 30], [x + 6, y - 26]], rgba(col, al), 2.5); }
            }
            g.restore();
        },
        winter() {
            // POSTAL 2: Paradise Lost. Eleven years after the bomb, Paradise is a nuclear winter.
            const night = '#091927', ice = '#a4cdd7', fire = '#ff6d31', rad = '#8cff4a';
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
            // Paradise's water tower, still standing after the blast, with a bite out of the tank.
            function tower() {
                const iron = '#162735';
                for (let j = 0; j < 3; j++) {
                    const w = 49 + j * 9, y = 282 + j * 74;
                    for (const s of [-1,1]) {
                        line([[s*w,y],[-s*(w+9),y+74]], iron, 3);
                        line([[s*w,y],[s*(w+9),y+74 + (s > 0 && j === 1 ? 14 : 0)]], iron, 8);
                    }
                    rect(-w, y, w*2, 5, iron);
                }
                rect(-6, 293, 12, 213, iron);
                path([[-78,201],[78,201],[75,274],[31,310],[-32,310],[-75,274]], iron);
                gradient(-74, 198, 149, 71, '#3a4c5c', '#10202e', true);
                for (let j = -3; j < 4; j++) rect(j * 21, 206, 2, 60, '#65829944');
                g.font = '900 21px Impact, Arial'; g.fillStyle = '#c9d6d8'; g.textAlign = 'center'; g.fillText('PARADISE', -8, 246, 120);
                // Blast hole: torn steel petals around a black wound.
                path([[22,204],[44,214],[40,228],[66,236],[52,252],[70,266],[34,262],[20,248],[8,232],[18,222]], '#04090f');
                for (const [x0, y0, x1, y1] of [[44,214,58,200],[66,236,86,230],[70,266,88,276],[20,248,4,262]]) line([[x0,y0],[x1,y1]], '#7d8d96', 3);
                path([[-89,204],[0,157],[60,186],[48,196],[89,204]], iron); line([[-85,200],[0,157],[52,184]], ice, 5);
                rect(-3, 130, 6, 34, iron); rect(-91, 269, 182, 7, iron);
                rect(-91, 265, 120, 4, ice); rect(-90, 247, 180, 3, iron);
                for (let j = -6; j <= 6; j++) rect(j * 15, 247, 2, 21, iron);
                for (const x of [83,94]) rect(x, 271, 3, 212, iron);
                for (let j = 0; j < 19; j++) rect(83, 277 + 11*j, 12, 2, iron);
            }
            function trailer(lit) {
                for (const x of [65,108]) ellipse(x, -13, 19, 19, night, '#536878', 5);
                rect(0, -122, 254, 98, '#304451');
                gradient(3, -135, 248, 105, '#8a9aa0', '#26333d');
                for (let j = 0; j < 15; j++) rect(3, -130 + j * 7, 248, 2, '#12233266');
                rect(0, -73, 254, 9, '#7a3a34'); rect(0, -64, 254, 2, '#c9b78a');
                rect(178,-125,47,100,night); rect(182,-122,39,94,'#4a5a62');
                rect(215,-69,5,5,ice); rect(168,-26,65,9,ice); rect(164,-17,75,9,night);
                for (const x of [19,99,188]) {
                    const w = x === 188 ? 27 : 61;
                    rect(x-4,-115,w+8,44,night); gradient(x,-111,w,36,'#e0804b', lit && x === 99 ? '#ffdc8b' : '#64545a');
                    rect(x+w*.5,-111,4,36,night); rect(x,-98,w,3,night);
                    if (lit) glow(x+w*.5,-92,66,'#ffc27a',x === 99 ? .45 : .12);
                }
                rect(54,-158,31,23,night); rect(62,-179,6,27,night); rect(39,-176,52,3,night);
                rect(-5,-142,264,10,night); rect(-6,-150,266,13,ice);
                for (let i = 0; i < 13; i++) ellipse(5 + 20*i,-148,18,4 + noise(i) * 9,ice);
                for (let i = 0; i < 28; i++) {
                    const x = noise(i+4)*250;
                    path([[x,-141],[x+5,-141],[x+1,-132+noise(i)*19]], '#9ebccc');
                }
            }
            // The Postal Dude: short ginger hair, black shades, red beard, long brown leather trench coat.
            function dude() {
                const coat = '#5b3a20', lit = '#a26a3a', dark = '#2b1a0e', skin = '#d8a684';
                ellipse(10, 4, 92, 12, '#06101c99');
                // Boots and jeans under the hem.
                for (const s of [-1, 1]) {
                    rect(s * 18 - 14, -84, 28, 74, '#262b33'); rect(s * 18 - 14 + (s > 0 ? 20 : 0), -84, 6, 70, '#3a414b');
                    path([[s * 18 - 17, -16], [s * 18 + 17 + s * 10, -16], [s * 18 + 19 + s * 12, 2], [s * 18 - 19, 2]], '#111317');
                }
                // The coat: flared tails, open front, black tee showing.
                path([[-58, -296], [58, -296], [66, -200], [82, -74], [34, -64], [0, -120], [-34, -64], [-82, -74], [-66, -200]], coat, dark, 3);
                // Old leather: a sheen down the lamp side, long folds falling from the belt.
                inside(() => {
                    shine(48, -240, 16, 60, '#d79a5e', .5); shine(60, -120, 12, 56, '#d79a5e', .45); shine(-52, -170, 24, 130, '#160b04', .5); shine(0, -186, 80, 12, '#160b04', .6);
                    for (const [x0, x1, w] of [[-50, -70, 3], [-42, -54, 2.4], [-34, -42, 2], [34, 42, 2], [42, 55, 2.4], [51, 70, 3]]) { crease(x0, -186, (x0 + x1) / 2 - 3, -130, x1, -68, w, '#1d0f06bb'); crease(x0 + 4, -184, (x0 + x1) / 2 + 2, -130, x1 + 4, -70, w * .5, '#c98a5177'); }
                    for (const s of [-1, 1]) { crease(s * 30, -204, s * 46, -216, s * 60, -236, 2.6, '#1d0f0699'); crease(s * 30, -210, s * 44, -224, s * 56, -246, 1.6, '#c98a5166'); }
                    for (let i = 0; i < 130; i++) { const x = (noise(i + 720) - .5) * 160, y = -290 + noise(i + 721) * 220; line([[x, y], [x + 3, y + 2]], i % 2 ? '#1d0f0644' : '#d79a5e33', 1); }
                });
                path([[-20, -296], [20, -296], [16, -140], [-16, -140]], '#17181b');
                path([[-22, -298], [-8, -298], [-4, -200], [-26, -130], [-40, -70], [-32, -64], [-12, -130]], dark);
                path([[22, -298], [8, -298], [4, -200], [26, -130], [40, -70], [32, -64], [12, -130]], '#4a2e18');
                line([[66, -200], [82, -74]], lit, 4); line([[-66, -200], [-82, -74]], '#7a4c2a', 2);
                rect(-60, -196, 120, 9, dark); rect(-7, -198, 14, 13, '#8d7a55');
                // Collar turned up against the cold, wide lapels.
                path([[-56, -298], [-26, -318], [-10, -280], [-30, -236]], '#6b4527', dark, 2);
                path([[56, -298], [26, -318], [10, -280], [30, -236]], '#7d522d', dark, 2);
                // Arms: left hangs, right holds the red gas can.
                path([[-58, -294], [-80, -278], [-88, -150], [-64, -146], [-58, -250]], '#4d311b', dark, 2);
                inside(() => { shine(-62, -210, 10, 70, '#160b04', .5); for (let j = 0; j < 4; j++) crease(-86, -232 + j * 9, -74, -222 + j * 9, -60, -232 + j * 8, 1.8, '#1d0f06aa'); crease(-84, -172, -76, -166, -66, -170, 1.8, '#1d0f06aa'); });
                line([[-80, -278], [-88, -150]], '#6b4527', 2);
                rect(-90, -158, 28, 9, dark); ellipse(-76, -138, 11, 13, '#b98a6c');
                path([[58, -294], [80, -278], [90, -160], [66, -156], [58, -250]], '#6a4426', dark, 2);
                inside(() => { shine(82, -220, 8, 60, '#e0a468', .55); for (let j = 0; j < 4; j++) crease(60, -234 + j * 9, 74, -224 + j * 9, 86, -236 + j * 9, 1.8, '#1d0f06aa'); crease(66, -180, 77, -174, 88, -180, 1.8, '#1d0f06aa'); });
                line([[80, -278], [90, -160]], lit, 4);
                rect(64, -166, 28, 9, dark); ellipse(78, -148, 11, 12, skin);
                transformed(84, -108, .04, 1, () => {
                    path([[-24, -30], [26, -30], [28, 50], [-26, 50]], '#c0281c', '#3b0906', 3);
                    inside(() => { shine(-14, 6, 9, 50, '#ff9a78', .5); shine(24, 14, 12, 50, '#4a0a06', .6); shine(2, 50, 34, 12, '#4a0a06', .6); for (let i = 0; i < 16; i++) rect(-24 + noise(i + 730) * 50, 28 + noise(i + 731) * 22, 3, 1.5, '#5a1a0e99'); });
                    path([[-24, -30], [-8, -46], [14, -46], [26, -30]], '#a51f16', '#3b0906', 2);
                    rect(-10, -52, 12, 8, '#d9b54a'); rect(-14, -42, 22, 6, '#222');
                    for (const y of [-6, 22]) line([[-22, y], [24, y]], '#8a1a12', 3);
                    line([[-22, -26], [-22, 44]], '#ff7a5c', 2);
                    text('GAS', 2, 15, 13, '#ffe7c2', 'Arial', 'center');
                });
                // Neck, ears, head with short ginger hair, black shades and a red beard.
                const ginger = '#b2441b', gingerDark = '#7c2a10', gingerLit = '#e0773a';
                rect(-11, -318, 22, 22, '#c48f6d');
                ellipse(-29, -338, 6, 10, '#c48f6d'); ellipse(29, -338, 6, 10, '#c48f6d');
                ellipse(0, -342, 28, 35, skin);
                inside(() => { shine(24, -334, 10, 24, '#ffe0c4', .6); shine(-22, -336, 12, 28, '#7a4630', .55); shine(0, -334, 26, 6, '#7a4630', .5); for (const s of [-1, 1]) shine(s * 14, -327, 7, 4, '#e88a6a', .5); });
                ellipse(-14, -330, 10, 16, '#c08b6c55');
                g.save(); g.beginPath(); g.ellipse(0, -342, 29, 36, 0, 0, Math.PI * 2); g.clip();
                path([[-30, -380], [30, -380], [30, -334], [26, -334], [25, -350], [14, -360], [0, -362], [-14, -360], [-25, -350], [-26, -334], [-30, -334]], ginger);
                rect(-30, -380, 60, 6, gingerDark);
                for (let i = 0; i < 9; i++) line([[-22 + i * 5.5, -374], [-21 + i * 5.5, -363 + Math.abs(i - 4) * .8]], i % 2 ? gingerLit : gingerDark, 1.6);
                ellipse(8, -370, 10, 4, '#f2a06a88');
                g.restore();
                g.beginPath(); g.ellipse(0, -342, 28, 35, 0, -Math.PI * .9, -Math.PI * .1); g.strokeStyle = gingerDark; g.lineWidth = 3; g.stroke();
                path([[-28, -350], [28, -350], [26, -336], [5, -334], [0, -341], [-5, -334], [-26, -336]], '#07080a');
                line([[-22, -346], [-8, -346]], '#5c6a78', 2); line([[8, -346], [20, -346]], '#5c6a78', 2);
                line([[-26, -350], [-30, -344]], '#07080a', 3); line([[26, -350], [30, -344]], '#07080a', 3);
                path([[-5, -332], [5, -332], [2, -322], [-2, -322]], '#c08b6c');
                path([[-27, -334], [-21, -333], [-15, -322], [-6, -321], [0, -320], [6, -321], [15, -322], [21, -333], [27, -334], [26, -318], [16, -302], [0, -293], [-16, -302], [-26, -318]], ginger, gingerDark, 1.5);
                inside(() => { shine(0, -296, 24, 9, '#5a1c0a', .6); shine(18, -316, 9, 13, '#f7a066', .5); for (let i = 0; i < 30; i++) { const x = -24 + i * 1.66, y = -327 + noise(i + 740) * 14; crease(x, y, x * .96 + 1, y + 7, x * .84, y + 14, .8, i % 3 ? '#6a220cbb' : '#f09a5caa'); } });
                for (const [x, y] of [[-20, -318], [-12, -306], [0, -300], [12, -306], [20, -318], [-6, -312], [6, -312]]) line([[x, y], [x * 1.05, y + 6]], gingerLit, 1.5);
                path([[-13, -323], [13, -323], [10, -316], [0, -318], [-10, -316]], gingerDark);
                line([[-6, -312], [6, -312]], '#4a1a10', 2.5);
                // Snow on the shoulders and head.
                for (const s of [-1, 1]) ellipse(s * 44, -297, 18, 4, '#e2f4f7');
                ellipse(-4, -376, 12, 3, '#e2f4f7');
            }
            // Champ: brown mutt, darker saddle, red collar, nose to the snow, tail up.
            function champ() {
                const fur = '#9b6a3b', saddle = '#4a2e18';
                ellipse(0, 4, 64, 9, '#06101c99');
                for (const [x, d] of [[-34, 0], [-22, 4], [26, 2], [38, -2]]) {
                    path([[x - 6, -42], [x + 6, -42], [x + 5 + d, -2], [x - 5 + d, -2]], x < 0 ? fur : '#7c522c');
                    ellipse(x + d, -2, 7, 4, '#2a1a0e');
                }
                path([[46, -58], [58, -84], [66, -96], [62, -76], [52, -50]], fur, saddle, 2);
                ellipse(4, -52, 48, 19, fur);
                path([[-30, -66], [34, -70], [44, -56], [-24, -58]], saddle);
                ellipse(-6, -42, 26, 9, '#c59a68');
                path([[-38, -60], [-52, -82], [-74, -82], [-86, -70], [-82, -60], [-60, -58], [-44, -44]], fur, saddle, 2);
                path([[-56, -82], [-50, -102], [-42, -80]], saddle);
                ellipse(-86, -66, 4, 3.5, '#111');
                ellipse(-64, -74, 2.6, 2.6, '#111');
                line([[-48, -76], [-38, -54]], '#c8261c', 5); ellipse(-40, -54, 3, 3, '#e4c24a');
            }
            // Close to the camera: a drift with frozen weeds, and frost that catches the light.
            function drifts() {
                mist(-60, 560, 640, 90, '#bfe3dc', .14, 81);
                for (let i = 0; i < 260; i++) {
                    const x = noise(i + 500) * 1440, y = 610 + noise(i + 501) * 280, r = 1 + noise(i + 502) * 1.6;
                    if (x > 850 && x < 1130) continue;
                    rect(x, y, r, r, i % 3 ? '#e8fbffaa' : '#ffe3a899'); if (i % 13 === 0) star(x, y, 6, '#ffffffcc', 0, 4);
                }
                g.beginPath(); g.moveTo(-10, 806); g.bezierCurveTo(140, 760, 300, 820, 640, 905); g.lineTo(-10, 905); g.closePath();
                const near = g.createLinearGradient(0, 770, 0, 905); near.addColorStop(0, '#7fa9bd'); near.addColorStop(1, '#16293c'); g.fillStyle = near; g.fill();
                g.strokeStyle = '#d9f2f6aa'; g.lineWidth = 3; g.beginPath(); g.moveTo(-10, 806); g.bezierCurveTo(140, 760, 300, 820, 640, 905); g.stroke();
                for (let i = 0; i < 16; i++) {
                    const x = 20 + noise(i + 510) * 400, y = 812 + noise(i + 511) * 40, h = 40 + noise(i + 512) * 70, lean = noise(i + 513) * 30 - 8;
                    line([[x, y], [x + lean * .4, y - h * .6], [x + lean, y - h]], '#1b2b38', 3); line([[x + lean * .4, y - h * .6], [x + lean * .4 + 14, y - h * .8]], '#1b2b38', 2);
                    ellipse(x + lean, y - h, 5, 4, '#e2f5f8');
                }
            }
            function town() {
                gradient(0,0,1440,410,'#081425','#4d7f86');
                gradient(0,330,1440,216,'#aabfb400','#9fbf7a');
                // Sickly green over the blast zone, amber from the lights still burning in town.
                glow(860,440,420,'#7cff5a',.42); haze(897,430,481,117,'#d8ff9a',.5);
                glow(1180,470,260,fire,.35);
                for (let j = 0; j < 300; j++) {
                    const x = noise(j) * 1490, y = 22 + noise(j+33) * 269 + 44 * Math.cos(x*.012);
                    const r = 50 + 155 * noise(j+12);
                    haze(x,y+25,r,r*.45,y > 253 ? '#9ad37a' : a,.18);
                    haze(x,y,r,r*.49,'#10233a',.74);
                }
                for (let j = 0; j < 3; j++) {
                    const edge = [];
                    for (let i = 0; i <= 180; i++) {
                        const x = i*8, rim = Math.min(1, Math.abs(x-887)/514);
                        edge.push([x,425 + j*37 - rim*(115 + 49*Math.sin(x*.021+j)) - noise(i+j)*23]);
                    }
                    path([...edge,[1440,600],[0,600]], ['#40556a','#264357','#192f43'][j]);
                    haze(867,450+j*32,484,114,'#a8ff7a',.38-j*.1);
                }
                transformed(787,0,0,1,tower);
                // The ruined skyline: gutted blocks with a few rooms still lit, and pines.
                for (let i = 0; i < 14; i++) {
                    const x = 560 + i * 64 + noise(i) * 20, w = 40 + noise(i + 5) * 40, h = 40 + noise(i + 9) * 90;
                    if (Math.abs(x - 790) < 60) continue;
                    const top = [[x, 521 - h], [x + w * .3, 521 - h + noise(i + 2) * 30], [x + w * .55, 521 - h - 8], [x + w * .8, 521 - h + 24 * noise(i + 3)], [x + w, 521 - h + 30]];
                    path([[x, 521], ...top, [x + w, 521]], '#142538');
                    for (let k = 0; k < 6; k++) if (noise(i * 7 + k) > .55) rect(x + 6 + (k % 3) * (w / 3.4), 521 - h + 22 + Math.floor(k / 3) * 22, 6, 8, k % 2 ? '#ffcf7d' : '#b7ff8a');
                }
                for (let i = 0; i < 146; i++) {
                    const x = i*10, h = 18 + noise(i)*60 + Math.min(121,Math.abs(x-883)*.24) * (x > 560 ? .4 : 1);
                    path([[x-16,521],[x,521-h],[x+17,521]], '#172b3e');
                }
                gradient(0,391,1440,153,'#60bfdf00','#6a93a4');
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
                // The trailer park, and the Dude's own trailer in front with lights on the roof.
                for (const [x,y,s] of [[732,546,.4],[914,558,.47],[1090,586,.6]]) {
                    haze(x + 109*s, y, 194*s, 32*s, night, .84);
                    transformed(x,y,0,s,() => trailer(false));
                }
                haze(560, 668, 240, 40, night, .9);
                transformed(420,668,0,1.05,() => trailer(true));
                haze(858,532,359,76,b,.3);
                for (let i = 0; i < 3; i++) {
                    g.beginPath(); g.moveTo(90, -61 + i*26); g.quadraticCurveTo(690,490+i*14,1244,197 + i*27);
                    g.lineWidth = i ? 2 : 4; g.strokeStyle = '#0d1d2b'; g.stroke();
                }
                pine(365,749,723);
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
                // The town sign, half buried. Somebody kept the paint fresh.
                transformed(1238,580,-.06,.8,() => {
                    for (const x of [-126,117]) { rect(x,57,19,147,night); rect(x,58,5,143,'#466076'); }
                    rect(-183,-100,366,197,night); rect(-179,-101,358,185,'#e9e1c4');
                    gradient(-171,-93,342,169,'#2f6b3f','#173b24');
                    text('WELCOME TO',0,-52,25,'#f3ecd2','Georgia','center');
                    g.font = '900 70px Georgia, Times New Roman'; g.fillStyle = '#f3ecd2'; g.textAlign = 'center'; g.fillText('PARADISE',0,18,320);
                    text('NUCLEAR WINTER ZONE',0,56,16,'#ffd36a','Arial','center');
                    for (let j = 0; j < 380; j++) rect(noise(j)*355-178,noise(j+21)*182-99,1+noise(j+8)*7,2,'#0d1f1499');
                    for (let i = 0; i < 25; i++) {
                        const x = i*15-180;
                        ellipse(x,-104,17,9+noise(i)*11,'#d3e2e2');
                        if (Math.abs(x)>128) path([[x-8,-101],[x+4,-101],[x,-78+noise(i)*35]],ice);
                    }
                });
                const bank = Array.from({length:91}, (_,j) => [j*16,806-138*Math.cos((j*16-1240)*.006) - noise(j)*4]);
                const snow = g.createLinearGradient(0,710,0,900); snow.addColorStop(0,'#789db1'); snow.addColorStop(1,night);
                path([...bank,[1440,960],[0,960]], snow); line(bank,ice,4);
                gradient(0,820,1440,80,'#05112300','#06131fbb');
                for (let j = 0; j < 3800; j++) rect(noise(j)*1440,noise(j+20)*900,1.7,1.5,j%2 ? '#ecfafa25' : '#07142540');
            }
            const street = layer('winter-paradise', 1440, 900, () => { town(); drifts(); });
            if (street) g.drawImage(street,0,0); else { town(); drifts(); }
            // The Dude and Champ sit above the lamp's additive light so they keep their colours.
            const figures = () => {
                transformed(800 - 700, 792 - 340, 0, 1, () => { g.scale(-1.1, 1.1); champ(); });
                transformed(985 - 700, 800 - 340, 0, 1.06, dude);
            };
            const cast = layer('winter-dude', 420, 520, figures);
            const flicker = noise(Math.floor(t*24)), fault = Math.sin(t*1.9) > .9 && flicker < .57;
            const light = fault ? .09 : .57 + bass*.34 + flicker*.09;
            g.save(); g.globalCompositeOperation = 'lighter';
            // Radiation glow from the blast zone pulses with the bass.
            haze(860,450,420,120,rad,.1 + bass*.32);
            glow(830,240,120 + bass*60,rad,.06 + bass*.2);
            const beacon = Math.max(0, Math.cos(t*3)) ** 8;
            ellipse(787,130,5,5,fire); glow(787,130,11+beacon*48,'#ff2e18',beacon);
            const beam = g.createLinearGradient(0,215,0,800);
            beam.addColorStop(0,rgba(c,light*.6)); beam.addColorStop(1,rgba(c,0));
            path([[1027,215],[1095,215],[1300,800],[780,800]],beam);
            glow(1062,215,169+85*bass,'#ff923b',light*.75); glow(1062,215,63,c,light);
            haze(1062,218,122,8,b,light); haze(1010,780,240,60,c,light*.25);
            // Christmas lights on the wire and along the trailer roof, each one flickering on air.
            for (let i = 0; i < 25; i++) {
                const u = (i+7)/32, x = 90 + 1200*u - 46*u*u, y = -9 + 1054*u - 794*u*u + 12;
                const on = noise(i * 3 + Math.floor(t * (3 + air * 9))) > .25 - air * .2;
                const col = ['#ff3b3b','#ffd04a','#4aff7a','#4ab8ff'][i % 4];
                ellipse(x+1,y,3.5,5.5,on ? col : '#2a2f36');
                if (on) glow(x+1,y,16 + air*14,col,.55);
            }
            for (let i = 0; i < 12; i++) {
                const x = 420 + 12 + i * 23, y = 668 - 158 * 1.05;
                const on = noise(i * 5 + 40 + Math.floor(t * (2 + air * 8))) > .3 - air * .2;
                const col = ['#ff3b3b','#4aff7a','#ffd04a','#4ab8ff'][i % 4];
                ellipse(x,y + (i % 2) * 4,3,4.5,on ? col : '#2a2f36');
                if (on) glow(x,y + (i % 2) * 4,13 + air*10,col,.5);
            }
            for (let i = 0; i < 6; i++) {
                const x = (t*(71+11*i)+noise(i)*2200)%2200-380;
                haze(x,523+noise(i+25)*101,363,34,a,.06+.1*air);
            }
            g.restore();
            if (cast) g.drawImage(cast, 700, 340);
            else transformed(700, 340, 0, 1, figures);
            g.save(); g.globalCompositeOperation = 'lighter';
            glow(1000, 420, 130, c, light * .16); glow(840, 720, 80, c, light * .08);
            g.restore();
            // Breath steam from the Dude and from Champ.
            for (const [x0, y0, dir, k] of [[985 + 10, 800 - 1.06 * 312, 1, 0], [800 + 88 * 1.1, 792 - 66 * 1.1, 1, 7]]) {
                for (let i = 0; i < 4; i++) {
                    const p = (t * .45 + i / 4 + k * .13) % 1;
                    const x = x0 + dir * (8 + p * 46), y = y0 - p * 26 + Math.sin(p * 5 + i) * 4;
                    ellipse(x, y, 6 + p * 18, 4 + p * 10, rgba('#e8f6ff', (1 - p) * .45));
                }
            }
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
                    if (row === 1) {
                        const y = crest(250);
                        path([[232,y+20],[240,y-74],[262,y-74],[270,y+20]],ink); path([[236,y-72],[251,y-94],[266,y-72]],'#99272a',ink,3); path([[262,y-74],[270,y+20],[260,y+20],[256,y-74]],'#99272a');
                        for (let k = 0; k < 4; k++) transformed(251,y-74,.4 + k*Math.PI/2,1,() => { line([[0,0],[0,-66]],ink,4); rect(2,-64,13,46,paper); for (let j = 0; j < 5; j++) rect(2,-62+j*10,13,2,ink); });
                        ellipse(251,y-74,5,5,b,ink,2);
                        path([[128,crest(140)+14],[128,crest(140)-24],[150,crest(140)-44],[172,crest(140)-24],[172,crest(140)+14]],ink); path([[122,crest(140)-22],[150,crest(140)-50],[178,crest(140)-22]],'#99272a',ink,3); rect(142,crest(140)-16,8,10,b);
                        for (let j = 0; j < 7; j++) { const u = 330+j*30, v = 350+Math.abs(j-3)*13; line([[u-9,v-6],[u,v],[u+9,v-6]],ink,3); }
                    }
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
            // The first village of an eastern MMO, late afternoon. A rune stone fell
            // into the field by the gate and a swordsman is working through its HP bar.
            const ink = '#17131a', wood = '#3f2819', steel = '#56606b', skin = '#e2b48c', hair = '#141012';
            const SX = 1110, SY = 642, total = dur || 205.6;
            const age = at - (at >= 158 ? 158 : 53);
            const wave = age < 0 || age > 7 ? 0 : Math.exp(-age * .8);
            const awake = at >= 53 && (at < 151 || at >= 158);
            const hit = Math.min(1, Math.max(0, bass - .28) / .6);
            const flick = i => .72 + .28 * noise(Math.floor(t * 9) + i * 13);
            // A hip-and-gable tile roof: sagging eave, upturned corners, pale ridge.
            function roof(x, y, w, h, lift = 14) {
                const r = w * .6, eave = u => y + 4 - (lift + 4) * Math.abs(u) ** 2.6;
                line(Array.from({ length: 21 }, (_, i) => [x + (i / 10 - 1) * w * .94, eave(i / 10 - 1) + 6]), '#24150e', 7);
                g.beginPath(); g.moveTo(x - w, y - lift);
                g.quadraticCurveTo(x - w * .55, y + 4, x, y + 4); g.quadraticCurveTo(x + w * .55, y + 4, x + w, y - lift);
                g.quadraticCurveTo(x + w * .8, y - h * .4, x + r, y - h); g.lineTo(x - r, y - h);
                g.quadraticCurveTo(x - w * .8, y - h * .4, x - w, y - lift); g.closePath();
                const f = g.createLinearGradient(0, y - h, 0, y + 4);
                f.addColorStop(0, '#68707a'); f.addColorStop(.5, '#454c55'); f.addColorStop(1, '#2a2f36');
                g.fillStyle = f; g.fill();
                for (let i = -12; i <= 12; i++) {
                    const u = i / 12;
                    line([[x + u * r, y - h + 3], [x + u * w * .97, eave(u) - 1]], 'rgba(18,20,26,.55)', 1.5);
                    line([[x + u * r + 1.5, y - h + 3], [x + u * w * .97 + 1.5, eave(u) - 2]], 'rgba(170,180,190,.18)', 1);
                }
                for (let i = -16; i <= 16; i++) ellipse(x + i / 16 * w * .97, eave(i / 16) + 1, 2.6, 2.2, '#1d2127');
                for (const s of [-1, 1]) {
                    line([[x + s * r, y - h], [x + s * w * .99, y - lift - 1]], '#23272d', 4);
                    line([[x + s * r, y - h + 2], [x + s * w * .97, y - lift + 1]], 'rgba(230,225,210,.5)', 1);
                    line([[x + s * r, y - h], [x + s * (r + 9), y - h - 9]], '#23272d', 6);
                }
                line([[x - r, y - h], [x + r, y - h]], '#23272d', 8);
                line([[x - r, y - h + 3], [x + r, y - h + 3]], '#ddd8cb', 2);
                line([[x - r, y - h - 2], [x + r, y - h - 2]], '#8c939b', 1);
            }
            function house(x, base, w, wh, rw, rh) {
                rect(x - w / 2 - 6, base - 10, w + 12, 11, '#857e72');
                for (let i = 0; i < w / 13; i++) rect(x - w / 2 - 4 + i * 13, base - 9, 11, 8, noise(i + x) > .5 ? '#9c958a' : '#766f64');
                const top = base - 10 - wh;
                rect(x - w / 2, top, w, wh, '#e0d2b2');
                const bays = Math.max(2, Math.round(w / 44));
                for (let i = 0; i < bays; i++) {
                    const bx = x - w / 2 + (i + .5) * w / bays, bw = w / bays * .64, lit = noise(i + x * .1) > .45;
                    const wy = top + wh * .2, wv = wh * .62;
                    if (lit) glow(bx, wy + wv / 2, bw * 1.1, '#ffb45a', .35);
                    rect(bx - bw / 2, wy, bw, wv, lit ? '#ffe0a0' : '#eee1c2');
                    for (let k = 1; k < 4; k++) rect(bx - bw / 2 + k * bw / 4, wy, 1.2, wv, '#6b4a32');
                    for (let k = 1; k < 4; k++) rect(bx - bw / 2, wy + k * wv / 4, bw, 1.2, '#6b4a32');
                    g.strokeStyle = wood; g.lineWidth = 2; g.strokeRect(bx - bw / 2, wy, bw, wv);
                }
                for (let i = 0; i <= bays; i++) rect(x - w / 2 + i * w / bays - 3, top, 6, wh, wood);
                gradient(x - w / 2, top, w, wh * .5, 'rgba(30,18,10,.6)', 'rgba(30,18,10,0)');
                rect(x - w / 2 - 4, top - 5, w + 8, 7, wood);
                roof(x, top - 4, rw, rh);
            }
            function stoneWall(x0, x1, y, h) {
                rect(x0, y - h, x1 - x0, h, '#4a443d');
                for (let r = 0; r < 3; r++) for (let k = 0; k < (x1 - x0) / 15; k++) {
                    const n = noise(k * 3 + r * 101 + x0);
                    ellipse(x0 + 7 + k * 15 + (r % 2) * 7, y - h + 6 + r * (h - 8) / 2, 7 + n * 2, 5, ['#8a8377', '#a39c8e', '#726b60'][Math.floor(n * 3)]);
                }
                path([[x0 - 5, y - h + 1], [x1 + 5, y - h + 1], [x1, y - h - 9], [x0, y - h - 9]], '#3b4048');
                line([[x0, y - h - 9], [x1, y - h - 9]], '#cfcabd', 1.5);
                for (let k = x0; k < x1; k += 7) ellipse(k, y - h + 1, 2, 1.8, '#1d2127');
            }
            function pine(x, y, s) {
                transformed(x, y, 0, s, () => {
                    g.beginPath(); g.moveTo(-9, 0); g.bezierCurveTo(-14, -60, 16, -90, -4, -150);
                    g.bezierCurveTo(4, -186, 22, -200, 18, -224); g.lineTo(24, -222);
                    g.bezierCurveTo(30, -196, 12, -176, 6, -150); g.bezierCurveTo(26, -96, -2, -56, 9, 0);
                    g.closePath(); g.fillStyle = '#7a4630'; g.fill();
                    line([[2, -10], [-2, -70], [6, -140]], '#a8664a', 2);
                    for (const [bx, by, w, br] of [[-40, -150, 52, 1], [44, -176, 46, 1], [-24, -206, 40, 1], [36, -226, 34, 1], [6, -246, 30, 0]]) {
                        if (br) line([[0, by + 10], [bx * .7, by + 4]], '#6a3c28', 4);
                        for (let k = 0; k < 7; k++) {
                            const px = bx + (noise(k + bx) - .5) * w * 1.1, py = by + (noise(k + by) - .5) * 14;
                            ellipse(px, py + 3, w * .42, 10, '#20331f');
                            ellipse(px, py - 1, w * .36, 7, k % 2 ? '#3b5a32' : '#466a3a');
                        }
                    }
                });
            }
            function cherry(x, y, s) {
                transformed(x, y, 0, s, () => {
                    path([[-10, 0], [-6, -70], [-30, -120], [-24, -124], [0, -86], [10, -130], [18, -128], [8, -70], [12, 0]], '#3a2621');
                    for (const [x1, y1] of [[-90, -150], [-50, -190], [10, -200], [70, -170], [100, -130]]) line([[0, -90], [x1 * .6, y1 * .75], [x1, y1]], '#3a2621', 4);
                    for (let i = 0; i < 260; i++) {
                        const p = noise(i) * TAU, r = noise(i + 9) ** .6;
                        const px = Math.cos(p) * r * 120, py = -150 + Math.sin(p) * r * 62 - Math.cos(p * 2) * 10;
                        ellipse(px, py, 4 + noise(i + 4) * 8, 3 + noise(i + 5) * 6,
                            ['#b65a78', '#e38aa4', '#f4b6c6', '#ffd9e3', '#f4b6c6'][Math.floor(noise(i + 7) * 5)]);
                    }
                });
            }
            function ridge(base, amp, seed, color, trees) {
                const pts = [];
                for (let x = 0; x <= 1440; x += 8) pts.push([x, base - amp * (.55 + .45 * Math.sin(x * .0042 + seed) * .7
                    + .3 * Math.sin(x * .011 + seed * 2) + .15 * Math.sin(x * .029 + seed * 3))]);
                path([...pts, [1440, 900], [0, 900]], color);
                if (trees) for (let i = 0; i < pts.length; i += 1) {
                    if (noise(i + seed * 50) < .45) continue;
                    const [x, y] = pts[i], h = 7 + noise(i + seed) * trees;
                    path([[x - h * .45, y + 4], [x, y - h], [x + h * .45, y + 4]], color);
                }
                gradient(0, base - amp, 1440, amp * 2 + 40, 'rgba(246,216,170,0)', 'rgba(246,216,170,.38)');
            }
            function wolf() {
                // Facing left, head low, hackles up.
                g.beginPath(); g.moveTo(120, -40); g.quadraticCurveTo(150, -52, 160, -30); g.quadraticCurveTo(140, -40, 122, -30); g.fillStyle = '#4c4a48'; g.fill();
                for (const [x, k] of [[96, 1], [34, 0], [108, 0], [44, 1]]) {
                    line([[x, -34], [x + (k ? 6 : -4), -14], [x + (k ? -2 : 2), 0]], k ? '#3b3a39' : '#5e5c59', 9);
                }
                path([[20, -44], [44, -62], [86, -64], [124, -54], [128, -30], [110, -20], [60, -20], [26, -26]], '#6d6a66');
                path([[30, -50], [50, -64], [90, -66], [120, -56], [96, -52], [56, -52]], '#46433f');
                path([[40, -24], [70, -22], [104, -22], [96, -30], [56, -30]], '#a39e95');
                path([[30, -50], [10, -54], [-14, -44], [-30, -36], [-30, -30], [-12, -28], [0, -22], [26, -26]], '#76726c');
                path([[-30, -36], [-34, -31], [-30, -28]], '#1a1716');
                path([[4, -54], [8, -70], [16, -54]], '#4a4744'); path([[16, -54], [24, -68], [28, -50]], '#4a4744');
                line([[-28, -29], [-12, -27], [0, -23]], '#f2eee6', 1.5);
                g.globalAlpha = .5; line([[46, -62], [88, -64], [122, -54]], '#e9c79a', 2); g.globalAlpha = 1;
            }
            // Obsidian, faceted, split. Lit warm on the sun side, rim of cold on the other.
            function rock() {
                gradient(-260, -40, 520, 90, 'rgba(40,30,20,0)', 'rgba(40,30,20,0)');
                ellipse(0, 6, 224, 52, '#4c3b28');
                ellipse(0, 8, 200, 44, '#2c2118');
                ellipse(0, 12, 150, 30, '#17110d');
                g.beginPath(); g.ellipse(0, 6, 224, 52, 0, Math.PI * 1.05, Math.PI * 1.95); g.strokeStyle = '#9a7a52'; g.lineWidth = 3; g.stroke();
                for (let i = 0; i < 60; i++) {
                    const p = noise(i) * TAU, r = 1.05 + noise(i + 3) * .5;
                    line([[Math.cos(p) * 210 * r, 6 + Math.sin(p) * 48 * r], [Math.cos(p) * 250 * r, 6 + Math.sin(p) * 60 * r]], 'rgba(30,20,12,.55)', 2 + noise(i + 2) * 3);
                }
                path([[-70, 6], [-134, -4], [-158, -84], [-118, -146], [-84, -62]], '#211c25');
                path([[-118, -146], [-84, -62], [-70, 6], [-96, 2]], '#2f2833');
                line([[-158, -84], [-118, -146]], '#8d6a5a', 2);
                path([[58, 6], [104, -58], [138, -12], [124, 10]], '#231e27');
                line([[104, -58], [138, -12]], '#e0a070', 2);
                const body = [[-80, 8], [-96, -70], [-76, -190], [-52, -300], [-14, -356], [28, -336], [62, -256], [86, -126], [96, -34], [72, 10]];
                path(body, '#1c1820');
                path([[-14, -356], [28, -336], [62, -256], [86, -126], [96, -34], [72, 10], [10, 10], [2, -130], [-6, -260]], '#2e2833');
                path([[-14, -356], [-6, -260], [-52, -300]], '#38313f');
                path([[2, -130], [10, 10], [-80, 8], [-96, -70], [-40, -110]], '#17141b');
                line([[-14, -356], [28, -336], [62, -256], [86, -126], [96, -34], [72, 10]], '#f0b27a', 3);
                line([[-14, -356], [-52, -300], [-76, -190], [-96, -70]], '#7f8fb0', 2);
                line([[-6, -260], [2, -130], [10, 10]], 'rgba(0,0,0,.5)', 2);
                g.save(); path(body, null); g.clip();
                for (let i = 0; i < 150; i++) {
                    const x = noise(i) * 160 - 82, y = -noise(i + 8) * 330;
                    rect(x, y, 2 + noise(i + 2) * 5, 1.5, i % 3 ? 'rgba(0,0,0,.35)' : 'rgba(255,220,200,.1)');
                }
                g.restore();
                for (let i = 0; i < 46; i++) {
                    const side = noise(i) > .5 ? 1 : -1, x = side * (90 + noise(i + 1) * 150), y = 2 + (noise(i + 2) - .3) * 60, r = 5 + noise(i + 3) * 16;
                    path([[x - r, y + 4], [x - r * .4, y - r * .7], [x + r * .6, y - r * .5], [x + r, y + 4]], '#231d22');
                    line([[x - r * .4, y - r * .7], [x + r * .6, y - r * .5]], '#c08a62', 1.5);
                }
            }
            function scenery() {
                gradient(0, 0, 1440, 600, '#5f84aa', '#f4d3a2');
                glow(1150, 380, 560, '#ffd39a', .5); glow(1150, 400, 190, '#fff2d2', .55);
                for (let i = 0; i < 30; i++) {
                    const x = noise(i) * 1560 - 60, y = 50 + noise(i + 3) * 250;
                    ellipse(x, y, 70 + noise(i + 6) * 170, 6 + noise(i + 9) * 12, 'rgba(255,238,220,.2)');
                }
                ridge(340, 80, 1, '#a6b5bb', 0); ridge(410, 62, 4, '#86a097', 8); ridge(476, 52, 7, '#62805f', 12); ridge(540, 32, 9, '#4d6b40', 16);
                mist(-80, 548, 1600, 80, '#ffe6c2', .42, 41);
                // Field and the dirt road out of the gate.
                path([[0, 574], [400, 566], [900, 574], [1440, 568], [1440, 900], [0, 900]], '#7b8c40');
                gradient(0, 566, 1440, 334, 'rgba(150,160,70,.6)', 'rgba(40,52,22,.9)');
                for (let i = 0; i < 1400; i++) {
                    const y = 574 + noise(i + 2) ** 1.4 * 326, x = noise(i) * 1440, h = 3 + (y - 560) * .045;
                    line([[x, y], [x + (noise(i + 4) - .5) * 4, y - h]], ['#4b5e26', '#9aa957', '#62762e', '#c8b56a'][i % 4], 1 + (y - 560) * .006);
                }
                for (const [x, y, w] of [[170, 660, 300], [470, 770, 340], [1240, 700, 260]]) shine(x, y, w, w * .16, '#1c2a10', .42);
                for (const [x, y, w] of [[390, 640, 260], [120, 800, 300], [1080, 640, 220], [620, 820, 200]]) shine(x, y, w, w * .13, '#ffe08a', .3);
                for (let i = 0; i < 190; i++) {
                    const y = 600 + noise(i + 300) ** .8 * 280, x = noise(i + 301) * 660, r = 1 + (y - 580) * .009;
                    ellipse(x, y, r, r, ['#fff0c4', '#f0a0b4', '#f6d25a'][i % 3]);
                }
                for (let i = 0; i < 90; i++) {
                    const x = noise(i + 310) * 560 - 20, y = 902, h = 46 + noise(i + 311) * 74, lean = (noise(i + 312) - .35) * 40;
                    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * .6, x + lean, y - h); g.strokeStyle = i % 3 ? '#2c3a17' : '#46572a'; g.lineWidth = 3; g.stroke();
                    if (i % 4 === 0) ellipse(x + lean, y - h, 3, 9, '#c8a860');
                }
                const road = [[684, 606], [722, 606], [790, 690], [880, 780], [990, 900], [740, 900], [716, 780], [698, 690]];
                path(road, '#a8865a');
                gradient(684, 606, 300, 294, 'rgba(255,220,160,.15)', 'rgba(60,40,20,.25)');
                line([[706, 610], [736, 700], [790, 790], [860, 900]], 'rgba(80,58,34,.5)', 4);
                line([[712, 610], [756, 700], [830, 790], [920, 900]], 'rgba(80,58,34,.5)', 4);
                for (let i = 0; i < 70; i++) {
                    const v = noise(i), y = 610 + v * v * 290, l = 690 + (y - 606) * .1, r = 722 + (y - 606) * .9;
                    ellipse(l + noise(i + 5) * (r - l), y, 2 + v * 4, 1 + v * 2, i % 2 ? '#7a5d3c' : '#cdb08a');
                }
                // The village behind its wall.
                pine(286, 594, 1.05); cherry(612, 566, .62);
                house(340, 556, 120, 38, 84, 32); house(476, 552, 150, 44, 104, 38); house(800, 556, 120, 40, 86, 34);
                house(406, 596, 176, 54, 122, 46); house(584, 600, 150, 50, 106, 42); house(812, 600, 124, 46, 88, 36);
                stoneWall(236, 672, 612, 30); stoneWall(734, 884, 612, 30);
                // The gate: red posts, dancheong beam, tiled roof, dark plaque.
                for (const x of [668, 738]) { rect(x - 7, 506, 14, 106, '#8f2a1e'); rect(x - 7, 506, 4, 106, '#c4503a'); rect(x - 10, 604, 20, 10, '#857e72'); }
                rect(656, 520, 94, 12, '#2f6e5f');
                for (let k = 0; k < 8; k++) rect(658 + k * 11.5, 521, 5, 10, k % 2 ? '#c6463a' : '#e8c86a');
                rect(660, 540, 86, 8, '#8f2a1e');
                rect(684, 530, 38, 20, '#20160f'); g.strokeStyle = '#d9b35a'; g.lineWidth = 1.5; g.strokeRect(685, 531, 36, 18);
                line([[692, 535], [692, 546]], '#e7c466', 2); line([[699, 536], [714, 536]], '#e7c466', 2); line([[706, 536], [704, 546]], '#e7c466', 2); line([[700, 542], [714, 545]], '#e7c466', 2);
                roof(703, 508, 64, 26, 10);
                for (const x of [652, 754]) { rect(x - 2, 430, 4, 182, '#3a2516'); ellipse(x, 428, 4, 4, '#e0b850'); }
                for (const [x, y] of [[668, 552], [738, 552], [356, 516], [556, 560], [884, 568]]) {
                    line([[x, y - 12], [x, y - 4]], '#20160f', 1.5);
                    ellipse(x, y + 6, 6, 9, '#c23a28'); ellipse(x, y + 6, 3, 7, '#ffd27a'); rect(x - 4, y - 4, 8, 2, ink); rect(x - 4, y + 15, 8, 2, ink);
                }
                // A robed caster and a hooded archer on the road, small with distance.
                transformed(770, 668, 0, .9, () => {
                    ellipse(0, 2, 18, 4, 'rgba(0,0,0,.3)');
                    path([[-12, 0], [-8, -40], [-4, -58], [6, -58], [10, -40], [14, 0]], '#e8e2d2');
                    path([[-9, -40], [10, -40], [12, -30], [-11, -30]], '#2d4f7a');
                    ellipse(1, -64, 6, 7, skin); path([[-6, -66], [1, -76], [8, -66]], hair);
                    line([[6, -52], [18, -60]], '#e8e2d2', 4); path([[18, -60], [26, -72], [30, -62]], '#3b6fb0');
                });
                transformed(632, 654, 0, .8, () => {
                    ellipse(0, 2, 16, 4, 'rgba(0,0,0,.3)');
                    line([[-4, -30], [-7, 0]], '#2a2620', 6); line([[4, -30], [7, 0]], '#2a2620', 6);
                    path([[-10, -30], [-8, -58], [8, -58], [10, -30]], '#34402e');
                    path([[-9, -58], [0, -78], [9, -58]], '#262d22');
                    g.beginPath(); g.arc(14, -46, 20, -1.3, 1.3); g.strokeStyle = '#5a3a22'; g.lineWidth = 2.5; g.stroke();
                });
                cherry(1396, 600, .92);
                transformed(SX, SY, 0, 1, rock);
                gradient(0, 820, 1440, 80, 'rgba(20,16,12,0)', 'rgba(20,16,12,.55)');
            }
            const bg = layer('eastern-field', 1440, 900, scenery);
            if (bg) g.drawImage(bg, 0, 0); else { g.save(); scenery(); g.restore(); }

            // Banners on the gate poles: red, gold rim, a plain ring emblem.
            for (const [x, side] of [[652, -1], [754, 1]]) {
                const sway = Math.sin(t * 2.2 + x) * 5 + air * 8;
                const edge = Array.from({ length: 9 }, (_, i) => [x + side * (26 + Math.sin(t * 3 + i * .7 + x) * (2 + i * .5)) + sway * i / 8, 436 + i * 11]);
                path([[x, 436], ...edge, [x, 524]], '#b8291f');
                path([[x, 436], ...edge.slice(0, 2), [x, 450]], '#e0b850');
                g.beginPath(); g.arc(x + side * 13 + sway * .4, 476, 7, 0, TAU); g.strokeStyle = '#f0cf70'; g.lineWidth = 2; g.stroke();
            }
            // Lantern light flickers; windows breathe a little with the music.
            g.save(); g.globalCompositeOperation = 'lighter';
            [[668, 558], [738, 558], [356, 522], [556, 566], [884, 574]].forEach(([x, y], i) => glow(x, y, 26 + bass * 10, '#ff8a3a', .45 * flick(i)));
            g.restore();

            // The stone: aura, pulsing cracks and carved runes.
            const pulse = (awake ? .55 : .35) + .2 * Math.sin(t * 2.3) + .5 * bass + wave;
            transformed(SX, SY, 0, 1, () => {
                g.save(); g.globalCompositeOperation = 'lighter';
                glow(0, -170, 280 + 60 * bass, '#c4281c', .1 + .13 * pulse);
                glow(0, -20, 210, '#ff7a2a', .06 + .1 * pulse);
                const cracks = [
                    [[-14, -350], [-6, -300], [-20, -262], [-4, -226]],
                    [[44, -300], [34, -250], [52, -200], [40, -150], [58, -96], [48, -40]],
                    [[-50, -150], [-30, -108], [-46, -60], [-26, -14], [-36, 6]],
                    [[-120, -120], [-104, -84], [-112, -40]],
                    [[96, -40], [114, -20], [104, 0]]
                ];
                const runes = [
                    [[0, -212], [0, -136]], [[-18, -196], [18, -196]], [[-14, -164], [0, -150], [14, -164]],
                    [[-30, -90], [-20, -76], [-30, -62]], [[24, -112], [40, -112], [32, -96], [24, -112]]
                ];
                for (const k of cracks) { line(k, rgba('#ff3a1a', .25 * pulse), 12); line(k, rgba('#ff8a3a', .7 * pulse), 4); line(k, rgba('#fff0c0', Math.min(1, pulse)), 1.5); }
                g.beginPath(); g.arc(0, -174, 32, 0, TAU);
                g.strokeStyle = rgba('#ff5a24', .3 * pulse); g.lineWidth = 12; g.stroke();
                g.strokeStyle = rgba('#ffd27a', .9 * Math.min(1, pulse)); g.lineWidth = 3; g.stroke();
                for (const k of runes) { line(k, rgba('#ff5a24', .35 * pulse), 9); line(k, rgba('#ffe4a8', Math.min(1, pulse)), 2.5); }
                for (let j = 0; j < 18; j++) {
                    const p = (noise(j) + t * .22) % 1, x = (noise(j + 4) - .5) * 260 + Math.sin(t + j) * 12;
                    glow(x, -p * 300, 6 + air * 6, '#ff9a4a', .7 * Math.sin(Math.PI * p));
                }
                if (wave) for (let j = 0; j < 3; j++) {
                    const radius = 40 + 190 * Math.sqrt(age) + j * 24;
                    ellipse(0, 6, radius, radius * .22, null, rgba('#ffb060', wave), 4);
                }
                g.restore();
            });

            // Field dogs, crouched at the stone's flank.
            const pack = layer('eastern-wolf', 200, 90, () => transformed(40, 80, 0, 1, wolf));
            [[1214, 648, .92, 0], [1318, 604, .7, 2]].forEach(([x, y, s, k]) => {
                const breathe = Math.sin(t * 3 + k) * .015 + bass * .03;
                transformed(x, y, 0, s, () => {
                    ellipse(60, 0, 80, 8, 'rgba(0,0,0,.3)');
                    g.save(); g.scale(1, 1 + breathe); g.translate(0, -breathe * 40);
                    if (pack) g.drawImage(pack, -40, -80); else wolf();
                    g.restore();
                    glow(-22, -33, 8 + bass * 6, '#ff3020', .8);
                });
            });

            // The swordsman. Legs planted; the upper body breathes; the blade swings on bass.
            const swing = hit * hit * (3 - 2 * hit), bob = Math.sin(t * 2.4) * 2.5 + swing * 6;
            const wind = Math.sin(t * 1.7) * 10 + air * 18 + swing * 14;
            transformed(902, 786, 0, .98, () => {
                ellipse(0, 4, 82, 13, 'rgba(10,8,6,.45)');
                line([[-10, -128], [-34, -64], [-56, -12]], '#262a3a', 28);
                line([[14, -128], [40, -70], [50, -14]], '#2e3346', 28);
                for (const [x, y] of [[-50, -38], [-46, -26], [46, -44], [48, -30]]) line([[x - 12, y], [x + 12, y + 2]], '#d8d0bc', 3);
                path([[-74, 2], [-72, -22], [-44, -26], [-38, 2]], '#2a1b12'); path([[32, 2], [36, -26], [62, -22], [76, 2]], '#2a1b12');
                g.save(); g.translate(0, bob);
                // Cape, behind the body.
                g.beginPath(); g.moveTo(-26, -232); g.bezierCurveTo(-70, -210, -90 - wind, -150, -112 - wind * 1.4, -96);
                g.bezierCurveTo(-80, -110, -56, -130, -30, -150); g.closePath(); g.fillStyle = '#7d1a14'; g.fill();
                inside(() => { for (let j = 0; j < 5; j++) { crease(-28, -222 + j * 15, -62 - wind * .5, -186 + j * 12, -112 - wind * 1.4, -112 + j * 6, 4, j % 2 ? '#d8503a88' : '#3a0806aa'); } });
                line([[-26, -232], [-70, -206], [-110 - wind * 1.4, -98]], rgba(c, .5), 1.5);
                path([[-20, -86], [22, -86], [30, -56], [-26, -56]], '#8f1f16');
                const skirt = [[-36, -154], [34, -154], [64, -80], [34, -70], [4, -86], [-28, -70], [-66, -80]];
                path(skirt, steel); inside(() => { shine(46, -112, 20, 46, '#ffc890', .5); shine(-46, -104, 22, 50, '#0e1218', .6); });
                for (let r = 0; r < 5; r++) {
                    const y = -146 + r * 15, f = r * 6;
                    line([[-38 - f, y], [36 + f, y]], '#2b3239', 2);
                    for (let x = -34 - f; x < 34 + f; x += 9) rect(x, y + 3, 2, 9, 'rgba(20,24,30,.5)');
                }
                line([[-66, -80], [-28, -70], [4, -86], [34, -70], [64, -80]], a, 4);
                path([[-36, -154], [32, -154], [40, -198], [24, -232], [-26, -234], [-44, -200]], '#4a535d');
                path([[8, -154], [32, -154], [40, -198], [24, -232], [8, -232]], '#6b7682'); inside(() => shine(32, -200, 14, 40, '#ffd2a0', .6));
                for (let r = 0; r < 5; r++) line([[-38, -168 - r * 13], [36, -168 - r * 13]], '#2b3239', 1.5);
                for (let r = 0; r < 5; r++) for (let x = -30; x < 32; x += 12) rect(x, -172 - r * 13, 3, 4, '#a3261c');
                line([[40, -198], [24, -232]], '#f0c08a', 2);
                rect(-38, -164, 76, 12, a); rect(-38, -164, 76, 3, '#e86a50');
                line([[-30, -156], [-48, -128], [-44, -104]], a, 5);
                path([[-46, -232], [-8, -238], [-4, -202], [-30, -178], [-58, -188]], '#3d454e'); inside(() => { shine(-20, -228, 24, 9, '#c4d2de', .5); shine(-48, -188, 20, 16, '#0e1218', .5); });
                for (let r = 0; r < 3; r++) line([[-50 + r * 2, -222 + r * 13], [-8, -228 + r * 12]], '#232a31', 2);
                line([[-58, -188], [-30, -178], [-4, -202]], c, 2);
                rect(-7, -248, 15, 16, skin);
                ellipse(-2, -260, 20, 21, hair); for (let j = 0; j < 5; j++) crease(-18 + j * 3, -254 + j * 3, -14 + j * 4, -272, 4 + j * 2, -280 + j * 2, .9, '#8a96a866');
                path([[4, -276], [18, -268], [24, -256], [20, -250], [22, -244], [14, -238], [2, -238]], skin); inside(() => { shine(20, -252, 6, 16, '#ffe6c4', .7); shine(4, -242, 9, 8, '#7a4028', .55); shine(8, -268, 12, 5, '#7a4028', .5); }); line([[16, -244], [21, -245]], '#7a3426', 1.4);
                line([[10, -262], [19, -263]], hair, 2); rect(14, -258, 3, 3, '#1a1010');
                line([[-21, -264], [20, -270]], a, 4);
                g.beginPath(); g.moveTo(-20, -264); g.bezierCurveTo(-40, -262, -54 - wind, -246 + wind * .2, -70 - wind * 1.2, -236);
                g.strokeStyle = a; g.lineWidth = 3; g.stroke();
                ellipse(-3, -286, 9, 9, hair); ellipse(-3, -279, 9, 3, c); line([[-15, -288], [9, -284]], c, 2);
                // Arms and the two-handed sword pivot at the shoulder.
                transformed(16, -212, -1.12 + 1.28 * swing, 1, () => {
                    if (swing > .05) {
                        // A thin crescent trail that thickens towards the blade.
                        g.save(); g.globalCompositeOperation = 'lighter';
                        const from = -1.28 * swing;
                        g.beginPath(); g.arc(0, 0, 318, from, 0); g.lineTo(272, 0);
                        g.arc(0, 0, 290, -.02, from + .02, true); g.closePath();
                        g.fillStyle = rgba('#ffe2a0', .3 * swing); g.fill();
                        g.beginPath(); g.arc(0, 0, 312, from * .6, 0); g.strokeStyle = rgba('#ffffff', .8 * swing); g.lineWidth = 2; g.stroke();
                        g.restore();
                    }
                    line([[-6, 6], [24, 18], [44, 6]], steel, 17); line([[-2, -6], [26, -6], [58, 2]], '#4a535d', 15);
                    rect(22, 10, 10, 10, a);
                    rect(26, -4, 46, 9, '#3a2418');
                    for (let x = 30; x < 70; x += 7) line([[x, -4], [x + 3, 5]], '#7a5a3a', 1.5);
                    ellipse(44, 1, 8, 7, skin); ellipse(60, 1, 8, 7, skin);
                    ellipse(24, 0, 6, 6, c);
                    rect(72, -15, 8, 31, c); rect(72, -15, 8, 3, '#fff0b0');
                    path([[80, -8], [288, -6], [312, 0], [288, 6], [80, 8]], '#c9d2d8');
                    path([[80, 0], [312, 0], [288, 6], [80, 8]], '#8f9aa3');
                    line([[86, -2], [270, -1]], '#6f7a84', 2);
                    line([[80, -8], [288, -6], [312, 0]], rgba('#ffffff', .7 + .3 * swing), 1.5);
                });
                g.restore();
            });
            // A spark where the blade meets the stone.
            if (swing > .3) {
                g.save(); g.globalCompositeOperation = 'lighter';
                glow(SX - 82, SY - 170, 70 * swing, '#ffd080', .8 * swing);
                for (let j = 0; j < 8; j++) {
                    const p = j / 8 * TAU + t, r = 24 + 40 * swing;
                    line([[SX - 82, SY - 170], [SX - 82 + Math.cos(p) * r, SY - 170 + Math.sin(p) * r]], rgba('#fff2c0', swing), 2);
                }
                g.restore();
            }

            // Name plate, HP bar and floating damage.
            const hp = Math.max(.04, 1 - Math.floor(at * 1.6) / 1.6 / total * .96), ghost = Math.min(hp, .015 + hit * .05);
            transformed(SX, 226 + Math.sin(t * 1.3) * 3, 0, 1, () => {
                g.beginPath(); g.roundRect(-128, -24, 256, 46, 5); g.fillStyle = 'rgba(14,10,12,.72)'; g.fill();
                g.strokeStyle = 'rgba(226,190,120,.7)'; g.lineWidth = 1.5; g.stroke();
                text('LV 5', -116, -5, 11, '#ffd27a', 'Arial', 'left');
                text('METIN OF SORROW', 14, -5, 13, '#ffe9e0', 'Georgia', 'center');
                rect(-106, 5, 212, 9, '#3a0c0c');
                rect(-105, 6, 210 * (hp - ghost), 7, '#d8281c');
                rect(-105 + 210 * (hp - ghost), 6, 210 * ghost, 7, rgba('#ffe0c0', .6 + .4 * hit));
                rect(-105, 6, 210 * (hp - ghost), 2, '#ff7a5a');
                path([[-6, 22], [6, 22], [0, 30]], 'rgba(226,190,120,.7)');
            });
            g.lineJoin = 'round';
            for (let k = 0; k < 4; k++) {
                const run = t * .8 + k / 4, p = run % 1, seed = Math.floor(run) * 4 + k;
                const crit = noise(seed + 11) > .8, x = SX - 70 + noise(seed) * 140, y = 372 - p * 96;
                const size = (crit ? 30 : 22) + hit * 8, value = String(120 + Math.floor(noise(seed + 3) * (crit ? 1400 : 480)));
                g.globalAlpha = Math.min(1, (1 - p) * 2) * Math.min(1, p * 8);
                g.font = `700 ${size}px Impact`; g.textAlign = 'center';
                g.strokeStyle = '#2a0c06'; g.lineWidth = 4; g.strokeText(value, x, y);
                g.fillStyle = crit ? '#ff5a3a' : '#ffe08a'; g.fillText(value, x, y);
            }
            g.globalAlpha = 1;

            // Petals and a few leaves on the air.
            for (let i = 0; i < 46; i++) {
                const z = noise(i + 9), x = 1520 - (noise(i) * 1700 + t * (40 + z * 70)) % 1700 + 30 * Math.sin(t * 1.3 + i);
                const y = (noise(i + 5) * 960 + t * (24 + z * 34)) % 960 - 40;
                transformed(x, y, t * 1.8 + i, .5 + z * .9 + air * .3, () => {
                    g.scale(1, .25 + .75 * Math.abs(Math.sin(i + 2.4 * t)));
                    path([[-7, 0], [-2, -5], [6, -4], [8, 0], [2, 4], [-3, 4]], i % 7 ? (i % 3 ? b : '#ffe6ec') : '#c9a24a');
                });
            }
            gradient(0, 0, 640, 900, 'rgba(14,10,16,.62)', 'rgba(14,10,16,0)', true);

            // HUD: minimap, chat, gauges and skill slots.
            function minimap() {
                g.save(); g.beginPath(); g.arc(70, 70, 58, 0, TAU); g.clip();
                rect(0, 0, 140, 140, '#6f8a48');
                for (let i = 0; i < 40; i++) ellipse(noise(i) * 140, noise(i + 4) * 140, 4, 4, '#4d6a34');
                path([[0, 100], [40, 90], [60, 110], [140, 120], [140, 140], [0, 140]], '#5a86a8');
                line([[30, 0], [44, 50], [70, 70], [120, 96], [140, 100]], '#cdb07a', 5);
                line([[44, 50], [10, 76]], '#cdb07a', 4);
                for (const [x, y, w, h] of [[20, 20, 16, 10], [40, 30, 12, 9], [16, 40, 14, 10], [52, 18, 12, 10]]) rect(x, y, w, h, '#8b8478');
                g.restore();
                g.beginPath(); g.arc(70, 70, 59, 0, TAU); g.strokeStyle = '#1e1814'; g.lineWidth = 8; g.stroke();
                g.beginPath(); g.arc(70, 70, 63, 0, TAU); g.strokeStyle = '#b8914e'; g.lineWidth = 2; g.stroke();
                g.beginPath(); g.arc(70, 70, 55, 0, TAU); g.strokeStyle = '#6a5230'; g.lineWidth = 1.5; g.stroke();
                path([[64, 4], [76, 4], [70, -6]], '#e8c060'); text('N', 70, 16, 9, '#1e1814', 'Arial', 'center');
                g.beginPath(); g.roundRect(14, 136, 112, 20, 4); g.fillStyle = 'rgba(18,14,12,.85)'; g.fill();
                g.strokeStyle = '#b8914e'; g.lineWidth = 1; g.stroke();
                text('YONGAN', 70, 150, 11, '#f0d48a', 'Arial', 'center');
            }
            const map = layer('eastern-map', 140, 160, () => transformed(0, 8, 0, 1, minimap));
            transformed(1282, 30, 0, 1, () => {
                if (map) g.drawImage(map, 0, -8); else minimap();
                for (const [x, y, k] of [[96, 80, 0], [104, 86, 1], [92, 90, 2]]) ellipse(x, y, 2.5 + (k ? 0 : 1.5 + bass * 2), 2.5 + (k ? 0 : 1.5 + bass * 2), k ? '#ff4a3a' : '#ffb040');
                ellipse(30, 40, 2.5, 2.5, '#ffe060');
                transformed(78, 74, .5, 1, () => path([[9, 0], [-6, -6], [-3, 0], [-6, 6]], '#ffffff', '#1a1010', 1));
            });
            g.textAlign = 'left';
            for (const [i, tag, msg, col] of [[0, '[SHOUT]', 'LF PARTY FOR METIN, HAVE POTS', '#ffcf5a'], [1, '[PARTY]', 'WHO PULLED THE DOGS', '#7fe3ff']]) {
                const y = 812 + i * 16;
                rect(598, y - 12, 330, 15, 'rgba(10,8,10,.45)');
                text(tag, 602, y, 11, col, 'monospace'); text(msg, 660, y, 11, '#f2ece0', 'monospace');
            }
            rect(598, 842, 540, 52, 'rgba(16,12,16,.82)');
            g.strokeStyle = '#8a6c3c'; g.lineWidth = 1.5; g.strokeRect(598, 842, 540, 52);
            rect(602, 846, 532, 3, '#2e2616'); rect(602, 846, 532 * Math.min(1, at / total), 3, '#e8c060');
            const php = .78 + .08 * Math.sin(t * .7) - hit * .06, psp = .45 + .2 * Math.sin(t * .4 + 1) + air * .25;
            for (const [y, v, from, to, label] of [[854, php, '#ff5a46', '#a01810', 'HP'], [872, psp, '#6aa6ff', '#1c3fa0', 'SP']]) {
                text(label, 606, y + 10, 10, '#e8dcc0', 'Arial');
                rect(626, y, 140, 12, '#1a0c0c');
                gradient(627, y + 1, 138 * v, 10, from, to);
                rect(627, y + 1, 138 * v, 2, 'rgba(255,255,255,.35)');
            }
            for (let i = 0; i < 8; i++) {
                const x = 780 + i * 44, y = 850;
                rect(x, y, 38, 38, '#241c18'); g.strokeStyle = '#8a6c3c'; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, 37, 37);
                const cx = x + 19, cy = y + 19;
                if (i === 0) { line([[cx - 11, cy + 11], [cx + 11, cy - 11]], '#dfe6ea', 3); rect(cx - 9, cy + 4, 8, 3, c); }
                if (i === 1) { g.beginPath(); g.arc(cx, cy, 11, .3, 5.4); g.strokeStyle = '#ff9a4a'; g.lineWidth = 3; g.stroke(); }
                if (i === 2) path([[cx - 10, cy - 11], [cx + 10, cy - 11], [cx + 9, cy + 2], [cx, cy + 12], [cx - 9, cy + 2]], '#6b7682', c, 1.5);
                if (i === 3) star(cx, cy, 12, '#ffd27a', t * .5, 6);
                if (i === 4 || i === 5) {
                    ellipse(cx, cy + 4, 9, 9, i === 4 ? '#d8281c' : '#2f6fe0'); rect(cx - 3, cy - 12, 6, 8, '#c9b48a');
                    ellipse(cx - 3, cy + 1, 2.5, 3, 'rgba(255,255,255,.5)');
                }
                if (i < 6) text(String(i + 1), x + 3, y + 11, 9, '#f2ece0', 'Arial');
                if (i === 0) {
                    const cd = 1 - (t * .9) % 1;
                    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 18, -Math.PI / 2, -Math.PI / 2 + cd * TAU); g.closePath();
                    g.fillStyle = 'rgba(0,0,0,.5)'; g.fill();
                }
            }
            for (const [x, y] of [[1252, 576], [1352, 544]]) {
                text('WILD DOG', x, y, 10, '#ffffff', 'Arial', 'center');
                rect(x - 22, y + 4, 44, 4, '#3a0c0c'); rect(x - 22, y + 4, 44 * (.6 + .4 * noise(x)), 4, '#d8281c');
            }
            g.textAlign = 'left'; g.lineJoin = 'miter';
        },
        retro() {
            // Leningrad television, 1976. A golden studio, wrought-iron gates, and
            // Eduard Khil in the brown double-breasted suit, all grin and eyebrows.
            const ink = '#2a1608', suit = '#6e4426', suitDark = '#43260f', suitLight = '#a06a3c';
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
                // House curtain in the wing.
                for (let i = 0; i < 12; i++) { gradient(i * 39, 0, 39, 648, '#3d1408', '#a4431b', true); rect(i * 39 + 28, 0, 3, 648, '#ffb26a26'); }
                for (let i = 0; i < 8; i++) { ellipse(i * 62 + 8, 16, 46, 62, i % 2 ? '#7c2a10' : '#923616', '#f0b43777', 3); ellipse(i * 62 + 8, 82, 6, 10, '#f0b437aa'); }
                rect(0, 634, 470, 10, '#d9a21e99');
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
                for (let i = 0; i < 8; i++) { shine(470 + i * 130, 706, 74, 12, '#fff0b8', .5); shine(470 + i * 130, 790, 40, 90, '#ffdf94', .12); }
                shine(1010, 742, 430, 74, '#ffdf94', .42);
                gradient(0, 0, 640, 900, '#1a0c04b8', '#1a0c0400', true);
                gradient(0, 0, 1440, 120, '#1a0c04aa', '#1a0c0400');
                // The studio camera that is filming all this, tally lamp on.
                for (const x of [196, 264, 338]) line([[264, 752], [x, 900]], '#0d0603', 10);
                path([[186, 640], [332, 628], [338, 744], [192, 754]], '#150a05', '#c98b3f66', 2);
                path([[214, 638], [226, 600], [292, 594], [302, 630]], '#0f0704', '#c98b3f55', 2);
                rect(334, 660, 52, 50, '#0d0603'); ellipse(388, 685, 9, 28, '#2b170a', '#ffd58a99', 2);
                line([[192, 744], [120, 800], [90, 900]], '#0d0603', 7);
                glow(204, 654, 34, '#ff4a3a', .7); ellipse(204, 654, 5, 5, '#ff8a72');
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
                const p = .5 + .5 * Math.sin(beats * Math.PI + i);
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
                const k = beats / 4 + offset, i = Math.floor(k), f = smooth(Math.min(1, (k - i) / .35));
                const p = sets[(i % 3 + 3) % 3], from = sets[((i - 1) % 3 + 3) % 3];
                // The new pose arrives early in each bar, then holds.
                return p.map((v, j) => [from[j][0] + (v[0] - from[j][0]) * f, from[j][1] + (v[1] - from[j][1]) * f]);
            }
            const leftArm = pose([[[-196, 150], [-282, 80]], [[-188, 70], [-214, -96]], [[-150, 196], [-120, 300]]], 0);
            const rightArm = pose([[[196, 150], [282, 80]], [[176, 196], [40, 150]], [[208, 104], [262, -48]]], 1);
            const sway = Math.sin(beats * Math.PI / 2), bob = Math.abs(Math.sin(beats * Math.PI));
            const tilt = .1 * Math.sin(beats * Math.PI / 2 + .6) + .04 * Math.sin(t * 1.3);
            function sleeve(points) {
                g.lineCap = 'round'; g.lineJoin = 'round';
                line(points, ink, 58); line(points, suit, 50);
                line(points.map(([x, y]) => [x - 6, y - 8]), suitLight + '88', 10);
                // Folds bunch up on the inside of the elbow.
                const [[sx, sy], [ex, ey], [wx, wy]] = points, m = Math.hypot(wx - ex, wy - ey) || 1, n = Math.hypot(ex - sx, ey - sy) || 1;
                for (let j = 0; j < 4; j++) {
                    const out = j < 2, u = out ? (wx - ex) / m : (sx - ex) / n, v = out ? (wy - ey) / m : (sy - ey) / n, k = 8 + j % 2 * 17, x = ex + u * k, y = ey + v * k;
                    crease(x - v * 22, y + u * 22, x + u * 9, y + v * 9, x + v * 20, y - u * 20, 3, '#200f0599');
                }
            }
            function hand([ex, ey], [hx, hy], wave) {
                const ang = Math.atan2(hy - ey, hx - ex);
                transformed(hx, hy, ang - Math.PI / 2 + wave, 1, () => {
                    rect(-18, -16, 36, 14, cream); line([[-18, -10], [18, -10]], '#cdbb92', 2);
                    ellipse(0, 18, 22, 25, skin, ink, 3.5); glow(-6, 12, 17, '#ffe6c8', .6); shine(4, 34, 15, 7, '#a0603c', .45); crease(-12, 26, 0, 32, 13, 25, 1.6, '#a0603caa');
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
                // Tweed under studio lamps, with folds running to the buttons.
                const tweed = layer('retro-tweed', 320, 520, () => { for (let i = 0; i < 5200; i++) { const x = noise(i + 710) * 320, y = noise(i + 711) * 520; line([[x, y], [x + (i % 2 ? 3 : -3), y + 4]], i % 3 ? '#2414083d' : '#f0c48a38', 1.2); } });
                const weave = () => { if (tweed) g.drawImage(tweed, -160, -20); };
                inside(() => {
                    weave(); shine(-98, 40, 60, 40, '#ffe2a4', .45); shine(100, 34, 50, 30, '#ffe2a4', .35); shine(-132, 330, 34, 240, '#1c0d04', .5); shine(132, 330, 34, 240, '#1c0d04', .55);
                    for (const s of [-1, 1]) for (const [y0, cy, y1, w] of [[250, 214, 190, 5], [262, 262, 276, 5], [326, 350, 392, 6], [338, 400, 462, 6]]) { crease(s * 58, y0, s * 100, cy, s * 144, y1, w, '#22100688'); crease(s * 58, y0 - 7, s * 100, cy - 8, s * 144, y1 - 7, w * .55, '#f3c48a44'); }
                });
                // Shirt and the big mustard tie.
                path([[-40, -12], [40, -12], [0, 200]], cream);
                const tie = g.createLinearGradient(-30, 0, 30, 0);
                tie.addColorStop(0, '#a87410'); tie.addColorStop(.5, '#f2c23a'); tie.addColorStop(1, '#b07a12');
                path([[-16, 10], [16, 10], [12, 34], [-12, 34]], tie, ink, 2);
                path([[-12, 32], [12, 32], [30, 180], [0, 214], [-30, 180]], tie, ink, 2);
                inside(() => { for (let i = 0; i < 11; i++) line([[-34, 44 + i * 18], [34, 22 + i * 18]], i % 2 ? '#7a4a0888' : '#fff0a855', 4); shine(20, 120, 12, 100, '#5a3404', .5); crease(-2, 34, 5, 60, 1, 92, 3, '#6e4406aa'); });
                line([[-4, 40], [-10, 180]], '#ffe58a88', 3);
                for (const s of [-1, 1]) {
                    // Long collar points out over the lapels.
                    path([[s * 18, -20], [s * 46, -10], [s * 70, 54], [s * 16, 16]], cream, '#bda97c', 2);
                    // Peaked lapels down to the double row of buttons.
                    path([[s * 44, -12], [s * 112, 18], [s * 128, 70], [s * 96, 84], [s * 112, 112], [s * 8, 236], [s * 30, 150]], s < 0 ? '#8a5a32' : '#5a3418', ink, 3);
                    inside(() => { weave(); shine(s * 26, 150, 18, 110, '#1c0d04', .5); shine(s * 92, 40, 36, 30, '#ffe0a0', .4); });
                    line([[s * 104, 24], [s * 119, 66], [s * 90, 78]], '#f0c48a66', 1.6); line([[s * 102, 112], [s * 14, 224]], '#f0c48a55', 1.6);
                    line([[s * 100, 82], [s * 128, 70]], ink, 2);
                }
                path([[-8, 236], [-60, 226], [-70, 480], [70, 480], [60, 226], [8, 236]], suit);
                inside(() => {
                    weave(); shine(-34, 300, 34, 120, '#c08a50', .35); shine(8, 380, 16, 150, '#1c0d04', .5);
                    for (const y of [250, 320]) { crease(-34, y, 0, y + 12, 34, y, 4, '#22100677'); crease(-34, y - 5, 0, y + 5, 34, y - 5, 2, '#f3c48a44'); }
                    crease(-50, 330, -30, 400, -44, 480, 5, '#22100666'); crease(50, 330, 34, 400, 46, 480, 5, '#22100666');
                });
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
                    inside(() => {
                        glow(-6, -160, 46, '#ffeccb', .5); shine(0, -182, 74, 17, '#5a3218', .55); shine(56, -90, 20, 70, '#9a5630', .55); shine(-62, -84, 12, 60, '#9a5630', .35);
                        for (const s of [-1, 1]) { glow(s * 37, -82, 21, '#ffe2c0', .6); shine(s * 28, -128, 20, 12, '#8a4a28', .45); shine(s * 38, -46, 15, 18, '#9a5630', .4); }
                        shine(0, -4, 32, 9, '#7a4020', .55); shine(0, -17, 15, 6, '#ffe6c8', .6); crease(-5, -13, 0, -9, 5, -13, 1.4, '#9a5630aa');
                        for (const y of [-168, -160]) crease(-26, y, 0, y - 5, 28, y, 1.3, '#a0603c88');
                    });
                    curve('#ffd9b244', [-60, -140], [-62, -70, -46, -40, -24, -22], [-40, -80]);
                    for (const s of [-1, 1]) ellipse(s * 38, -76, 16, 10, '#ff8f7a55');
                    const sing = .5 + .5 * Math.sin(beats * Math.PI * 2), open = 8 + 10 * sing * (.4 + .6 * air) + 6 * bass;
                    // Grin: a wide crescent of teeth that opens into a round "lo".
                    curve(ink, [-38, -62], [-20, -64 + open * .2, 20, -64 + open * .2, 38, -62], [28, -58 + open * 1.6, -28, -58 + open * 1.6, -38, -62]);
                    curve('#fffaf0', [-32, -61], [-16, -62, 16, -62, 32, -61], [20, -54, -20, -54, -32, -61]);
                    for (let j = -3; j <= 3; j++) line([[j * 6.4, -62], [j * 6, -57 + Math.abs(j) * -.7]], '#c9b08a99', 1);
                    curve('#e0606a', [-16, -50 + open * .9], [-8, -58 + open * 1.3, 8, -58 + open * 1.3, 16, -50 + open * .9], [0, -48 + open]);
                    for (const s of [-1, 1]) {
                        g.beginPath(); g.moveTo(s * 34, -98); g.quadraticCurveTo(s * 50, -76, s * 42, -56);
                        g.strokeStyle = skinShade; g.lineWidth = 3; g.stroke();
                    }
                    // Nose.
                    curve(skinShade, [-4, -132], [-14, -94], [-10, -86, 0, -84], [10, -86, 14, -94], [4, -132]);
                    curve('#e8b184', [-3, -134], [-9, -96], [-4, -89], [3, -92], [3, -130]); crease(-2, -130, -3, -112, -4, -96, 2, '#fff2dcbb'); ellipse(-4, -96, 4, 6, '#ffd6b0'); ellipse(-7, -88, 2.6, 1.8, '#7a4020'); ellipse(6, -88, 2.6, 1.8, '#7a4020');
                    for (const s of [-1, 1]) for (const j of [-1, 0, 1]) crease(s * 45, -122 + j * 2, s * 51, -122 + j * 4, s * 57, -123 + j * 7, .9, '#9a5630aa');
                    // Smiling eyes and those famously busy eyebrows.
                    const lift = 6 * air + 4 * Math.max(0, Math.sin(beats * Math.PI + 1.2));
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
                    for (let i = 0; i < 16; i++) crease(-30 + i * 2, -182 - i * .6, 12 + i * 4, -222 + i * 3.4, 72 - i * .6, -176 + i * 4.4, 1.3, i % 3 ? '#4a2c1488' : '#d9a76a77');
                    shine(12, -206, 40, 9, '#ffe2ac', .5);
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
            const ink = '#0d0912', neon = '#ff2440', cyan = '#58dcff', beat = period;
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
                gradient(0, 0, 560, 900, '#06040a9c', '#06040a00', true);
                // A strip of neon down the wing, bottles under it, and the door left ajar.
                glow(150, 330, 330, '#ff2f6a', .26); glow(150, 330, 120, '#ff6d9a', .2);
                for (const [x, color] of [[96, '#ff4f86'], [112, '#5ad0ff']]) { rect(x - 4, 116, 12, 420, rgba(color, .16)); rect(x, 120, 4, 412, rgba(color, .75)); }
                rect(150, 440, 230, 8, '#5a2c40'); rect(150, 440, 230, 2, '#ff8aa8');
                for (let i = 0; i < 9; i++) {
                    const x = 168 + i * 24, h = 48 + noise(i + 4) * 26, tint = ['#2f6b55', '#7a3b1c', '#3a4f8c', '#8a2740'][i % 4];
                    rect(x - 8, 440 - h, 16, h, tint); rect(x - 3, 424 - h, 6, 18, tint); rect(x - 6, 442 - h, 2, h - 4, '#ffd5e066'); rect(x - 8, 440 - h * .6, 16, h * .28, '#f0dcc455');
                }
                mist(-60, 600, 1500, 150, '#ff3a68', .14, 71);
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
                const song = Math.floor(beats / 8), fill = beats / 8 % 1;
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
                    const k = Math.floor(beats) + i, x = -176 + (k - beats) * 52;
                    if (x > 200) continue;
                    const tone = k % 4 === 0 ? '#ff3b6b' : k % 2 ? '#45d3ff' : '#ffd23f';
                    ellipse(x, lane, 11, 11, tone, '#ffffff', 2.5);
                    text(k % 4 === 0 ? '●' : '♪', x, lane + 5, 12, '#ffffff', 'Arial', 'center');
                }
                const hit = 1 - beats % 1;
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
            const sway = Math.sin(beats * TAU / 8), push = Math.max(0, Math.sin(beats * Math.PI)) * bass;
            transformed(1150 + 10 * sway, 352 - 8 * bass, .035 * sway, 1, () => {
                const skin = '#d99a74', shade = '#8f5440', hair = '#21150f', hairLit = '#6a4630';
                const suit = '#9a9ca3', suitDark = '#5d5f68', red = '#8e1426', redDark = '#4e0a15';
                const jacket = g.createLinearGradient(-130, 0, 130, 0);
                jacket.addColorStop(0, '#c9d6e4'); jacket.addColorStop(.3, '#a3a5ad'); jacket.addColorStop(.75, '#6e6f78'); jacket.addColorStop(1, '#c98a92');
                const sleeve = (pts, w) => { limb(pts, ink, suit, w); line(pts, '#ffffff22', w * .3); };
                const bend = (x, y, s) => {
                    for (let j = 0; j < 4; j++) crease(x - 23 * s, y - 24 + j * 13, x, y - 32 + j * 15, x + 22 * s, y - 20 + j * 12, 3, '#474954aa');
                    crease(x - 20 * s, y - 30, x, y - 40, x + 18 * s, y - 27, 3, '#f2f6fc77');
                };
                // Fist arm (behind the torso at the shoulder).
                const fy = -20 - 40 * push - 14 * bass, fx = 196 + 6 * sway;
                sleeve([[100, 46], [176, 150]], 56);
                limb([[166, 140], [fx, fy + 30]], ink, suit, 44);
                line([[184, 136], [fx + 16, fy + 44]], '#ff6a7a66', 6); bend(172, 146, 1);
                crease(168, 108, 186, 98, 200, 104, 3, '#474954aa'); crease(174, 82, 188, 74, 206, 82, 2.5, '#47495488');
                limb([[fx - 8, fy + 52], [fx - 2, fy + 36]], ink, red, 40);
                transformed(fx, fy, .2, 1, () => {
                    ellipse(0, 0, 32, 36, skin, ink, 4);
                    glow(-12, -14, 24, '#ffd9ba', .6); shine(4, 22, 24, 11, '#7a3a2c', .5);
                    for (let j = 0; j < 4; j++) { line([[-26, -18 + j * 11], [-6, -20 + j * 11]], shade, 3); shine(-17, -24 + j * 11, 8, 4, '#ffe2c8', .7); }
                    ellipse(18, -2, 10, 16, '#ecb08b'); line([[22, -20], [26, 18]], '#ff8a90', 3);
                });
                // Torso: the grey suit jacket, worn open over the red shirt.
                curve(jacket, [-34, -10], [-112, 14], [-140, 40, -142, 96], [-136, 300], [-126, 540], [132, 540], [140, 300], [144, 96, 116, 14], [34, -10]);
                // Wool: a fine weave, the light of the screen on one shoulder, folds pulled towards the button.
                inside(() => {
                    for (let i = 0; i < 48; i++) rect(-144 + i * 6, -10, 1, 560, i % 2 ? '#ffffff12' : '#1b1c2416');
                    shine(-88, 44, 74, 50, '#eaf6ff', .5); shine(4, 330, 74, 250, '#23242e', .5); shine(122, 340, 46, 270, '#3a2230', .5);
                    for (const [x0, y0, cx, cy, x1, y1, w] of [[-14, 300, -70, 250, -126, 236, 5], [-14, 306, -76, 316, -128, 344, 5], [-16, 314, -66, 372, -112, 432, 6], [16, 300, 74, 254, 130, 226, 5], [16, 306, 80, 322, 134, 352, 5], [18, 316, 66, 380, 110, 452, 6], [-130, 104, -98, 150, -84, 212, 6], [130, 108, 100, 154, 88, 220, 6]]) {
                        crease(x0, y0, cx, cy, x1, y1, w, '#3f414caa'); crease(x0, y0 - 7, cx, cy - 8, x1, y1 - 7, w * .6, '#eef4fb55');
                    }
                });
                curve(red, [-38, -12], [38, -12], [14, 262], [0, 272], [-14, 262]);
                const fold = g.createLinearGradient(-30, 0, 30, 0);
                fold.addColorStop(0, '#b3203a'); fold.addColorStop(1, redDark);
                curve(fold, [-26, 40], [26, 40], [8, 250], [-8, 250]);
                for (const [y, w] of [[92, 20], [128, 17], [162, 14], [196, 11]]) { crease(-w, y - 8, -2, y + 8, w, y - 4, 3, '#3d0610aa'); crease(-w, y - 14, -4, y, w * .4, y - 10, 1.8, '#ff6f8455'); }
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
                    inside(() => { shine(s * 32, 150, 16, 130, '#2c2d38', .5); shine(s * 78, 34, 24, 26, s < 0 ? '#f4faff' : '#ff9aa4', .5); });
                    line([[s * 72, 20], [s * 85, 43], [s * 60, 48]], '#ffffff44', 1.5); line([[s * 71, 74], [s * 17, 250]], '#ffffff33', 1.5);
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
                crease(-22, -34, -14, -14, -5, 4, 3, '#7a4432aa'); crease(22, -34, 14, -14, 5, 4, 3, '#7a4432aa'); crease(-27, -26, -25, -12, -28, -4, 3, '#ffd9ba88');
                // Head on a slower pivot than the body: tilted back into the high note.
                transformed(-2, -104, -.1 - .05 * bass + .03 * Math.sin(t * 1.3), 1, () => {
                    for (const s of [-1, 1]) ellipse(s * 58, 6, 11, 19, s < 0 ? '#c0846a' : skin, ink, 3);
                    // A square, heavy jaw.
                    curve(skin, [-56, -44], [-60, 30], [-58, 66, -36, 90, 0, 92], [36, 90, 58, 66, 60, 30], [56, -44], [0, -76]);
                    inside(() => {
                        glow(-26, 14, 40, '#ffdcbc', .6); glow(-8, -36, 34, '#ffdcbc', .4); shine(0, -52, 66, 20, '#4a261c', .6);
                        for (const s of [-1, 1]) { shine(s * 25, -8, 21, 14, '#7a3f2e', .5); shine(s * 43, 44, 13, 27, '#7a3a2c', .5); }
                        shine(0, 90, 46, 13, '#5a2a20', .6); shine(0, 80, 16, 6, '#ffd2b0', .5); glow(58, 26, 34, '#e0485c', .4);
                        for (let i = 0; i < 90; i++) { const x = (noise(i + 700) - .5) * 104, y = 38 + noise(i + 701) * 52; if (Math.abs(x) > 24 || y > 76) rect(x, y, 1.6, 2.4, '#3a241c36'); }
                    });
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
                    curve('#e3a680', [-4, -14], [-10, 28], [-3, 33], [4, 28], [2, -10]); crease(-3, -10, -4, 10, -3, 26, 2.2, '#fff0dcbb');
                    ellipse(-7, 33, 3, 2, '#5a2a20'); ellipse(6, 33, 3, 2, '#5a2a20');
                    for (const s of [-1, 1]) { crease(s * 15, 28, s * 27, 40, s * 28, 56, 2.2, '#7a3f2eaa'); crease(s * 14, 12, s * 26, 19, s * 38, 11, 1.6, '#7a3f2e88'); }
                    line([[-40, 26], [-30, 40]], '#7a443266', 3); line([[40, 26], [30, 40]], '#7a443266', 3);
                    // Mouth open on the note; wider with the low end.
                    const open = 12 + 7 * bass + 5 * air + 3 * Math.sin(t * 6);
                    ellipse(0, 60, 20, open, '#3a0d16', ink, 3);
                    rect(-14, 60 - open + 3, 28, 5, '#fff7ee');
                    ellipse(0, 60 + open * .55, 11, open * .35, '#d55a6a');
                    line([[-22, 54], [-28, 50]], shade, 2); line([[22, 54], [28, 50]], shade, 2);
                    // Slicked-back hair: combed straight back, short at the sides, two loose strands.
                    curve(hair, [-60, -6], [-64, -66, -32, -108, 6, -108], [46, -108, 68, -70, 60, -6], [54, -34], [40, -50, 10, -56, -12, -54], [-40, -50, -54, -34]);
                    inside(() => {
                        for (let i = 0; i < 26; i++) { const x = -58 + i * 4.6; crease(x * .86, -46 - Math.abs(x) * .1, x * 1.04, -84, x * 1.1, -108 + Math.abs(x) * .36, 1.3, ['#5b3c29', '#100906', '#3e281b'][i % 3]); }
                        shine(-22, -88, 32, 9, '#a9d4f2', .5); shine(34, -86, 24, 9, '#ff7486', .55);
                    });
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
                line([[-164, 150], [hand[0] - 24, hand[1] + 40]], '#dcefff77', 6); bend(-146, 150, -1);
                crease(-128, 116, -112, 126, -104, 142, 3, '#474954aa'); crease(-116, 94, -98, 104, -92, 120, 2.5, '#47495488');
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
                    glow(-10, -2, 20, '#ffe2c8', .6); shine(4, 30, 20, 9, '#7a3a2c', .5);
                    for (let j = 0; j < 4; j++) { line([[-24, -6 + j * 10], [6, -8 + j * 10]], shade, 3); shine(-14, -12 + j * 10, 9, 3.6, '#ffe9d6', .7); }
                    ellipse(14, -10, 9, 13, '#ecb08b');
                });
            });
            // Foreground table: beer, a tambourine and the song catalogue.
            function table() {
                gradient(0, 0, 1440, 210, '#2a1424', '#08060c');
                rect(0, 0, 1440, 5, '#ff7c8a');
                for (let i = 0; i < 60; i++) rect(noise(i) * 1440, 8 + noise(i + 4) * 190, 40 + noise(i + 9) * 160, 2, '#ffffff0a');
                // Lacquer: the neon, the screen and the glasses lie in it upside down.
                gradient(588, 6, 456, 120, '#6f8cff2e', '#6f8cff00'); gradient(1050, 6, 370, 150, '#ff3a5c40', '#ff3a5c00');
                gradient(92, 6, 12, 190, '#ff4f8680', '#ff4f8600'); gradient(110, 6, 8, 190, '#5ad0ff66', '#5ad0ff00');
                for (const [x, y] of [[1012, 110], [1338, 126]]) gradient(x - 30, y, 60, 74, '#ffbf4a66', '#ffbf4a00');
                shine(200, 60, 260, 46, '#ff5a8a', .2);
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
                // The side aisle: lancets with the last light in them, columns, candle stands.
                gradient(0, 0, 600, 640, '#150b12', '#2c1018');
                for (let i = 0; i < 4; i++) {
                    const x = 70 + i * 148, w = 38;
                    const pane = g.createLinearGradient(0, 150, 0, 520); pane.addColorStop(0, rgba(a, .5)); pane.addColorStop(1, '#3a1220');
                    g.beginPath(); g.moveTo(x - w, 520); g.lineTo(x - w, 250); g.quadraticCurveTo(x - w, 180, x, 136); g.quadraticCurveTo(x + w, 180, x + w, 250); g.lineTo(x + w, 520); g.closePath();
                    g.fillStyle = pane; g.fill(); g.strokeStyle = '#474956'; g.lineWidth = 7; g.stroke();
                    rect(x - 2, 150, 4, 370, '#1a0d14');
                    for (let j = 0; j < 5; j++) rect(x - w, 262 + j * 52, w * 2, 3, '#1a0d14');
                    glow(x, 340, 130, a, .2); path([[x - w, 520], [x + w, 520], [x + 210, 860], [x + 60, 860]], rgba(a, .07));
                }
                for (let i = 0; i < 4; i++) {
                    const x = i * 148 - 4;
                    gradient(x - 17, 0, 34, 640, '#3d3f4c', '#0d0b11', true); rect(x - 17, 0, 3, 640, '#7f8494'); rect(x - 24, 108, 48, 12, '#4c4e5c'); rect(x - 26, 622, 52, 22, '#24232c');
                }
                gradient(0, 0, 600, 200, '#0a0709', '#0a070900');
                for (let i = 0; i < 13; i++) {
                    const x = 40 + i * 44, y = 676 + (i % 3) * 26, h = 24 + noise(i) * 20;
                    shine(x, y + 6, 52, 12, '#ff9a4a', .32); rect(x - 5, y - h, 10, h, '#d9c3a4'); rect(x + 1, y - h, 4, h, '#8c6f5c');
                    glow(x, y - h - 8, 42, '#ffb35a', .5); path([[x - 4, y - h], [x, y - h - 17], [x + 4, y - h]], '#fff0c0');
                }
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
            const chord = Math.floor(beats / 4), hit = Math.exp(-(beats % 4) * period * 2.2);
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
            // Age of War (Max Games, 2007): two bases, one dirt lane, five ages of units.
            const ink = '#1c130b', ground = 790, L = 625, R = 1345, US = 1.55, BS = 1.25;
            const names = ['STONE AGE', 'MEDIEVAL AGE', 'RENAISSANCE', 'MODERN AGE', 'FUTURE AGE'];
            const span = dur > 0 ? Math.min(.999, Math.max(0, at / dur)) : (t / 150) % 1;
            const age = Math.min(4, Math.floor(span * 5));
            const clash = 990 + Math.sin(t * .21) * 36 + Math.sin(t * .07) * 20;
            const limb = (pts, color, w) => { line(pts, ink, w + 3); line(pts, color, w); };
            g.lineCap = 'round'; g.lineJoin = 'round';
            // A flash-cartoon foot soldier, feet at 0,0, facing +x.
            function man(o, walk, swing) {
                const st = Math.sin(walk) * 8;
                limb([[-2, -30], [-st, 0]], o.legs, 6); limb([[2, -30], [st, 0]], o.legs, 6);
                if (o.back) o.back();
    path([[-9, -60], [9, -60], [10, -27], [-10, -27]], o.body, ink, 2);
                path([[-8, -59], [-2, -59], [-4, -28], [-9, -28]], '#00000038'); line([[7, -57], [8, -30]], '#ffffff55', 1.6);
                if (o.belt) rect(-10, -34, 20, 4, o.belt);
                ellipse(0, -70, 9.5, 10.5, o.skin, ink, 2); ellipse(-4, -67, 4, 6, '#00000026'); ellipse(4, -75, 3, 2.4, '#ffffff55');
                ellipse(5, -71, 1.6, 1.8, ink);
                if (o.head) o.head();
                transformed(2, -55, swing, 1, () => { limb([[0, 0], [12, 12]], o.arm || o.body, 5); if (o.weapon) o.weapon(); });
            }
            const skin = '#e8b07a';
            // Each age: [light melee, ranged, heavy]. Weapons sit at the hand (12,12) in arm space.
            const roster = [
                [
                    (w, s) => man({ skin, body: skin, legs: skin, arm: skin, belt: '#7a4a22',
                        back: () => path([[-11, -36], [11, -36], [13, -22], [-13, -22]], '#8b5a2b', ink, 2),
                        head: () => path([[-10, -74], [-6, -82], [0, -80], [6, -83], [10, -74], [4, -77], [-4, -76]], '#2a1a10'),
                        weapon: () => { limb([[12, 12], [30, -16]], '#8a5a2c', 6); ellipse(31, -18, 7, 8, '#9a6a36', ink, 2); } }, w, s),
                    (w, s) => man({ skin, body: skin, legs: skin, arm: skin, belt: '#7a4a22',
                        back: () => path([[-11, -36], [11, -36], [13, -22], [-13, -22]], '#a0703c', ink, 2),
                        head: () => path([[-10, -74], [-7, -81], [6, -82], [10, -74]], '#4a2a12'),
                        weapon: () => { line([[12, 12], [20, -6], [12, -12]], '#7a5a3a', 2); ellipse(20, -6, 3, 3, '#999', ink, 1); } }, w, s),
                    (w, s) => {
                        const bob = Math.sin(w * 2) * 2;
                        path([[-60, -40], [-96, -34], [-60, -30]], '#5e8f3a', ink, 2);
                        for (const k of [-1, 1]) limb([[k * 22, -36], [k * 22 + Math.sin(w + k) * 9, 0]], '#4f7d30', 9);
                        ellipse(0, -48 + bob, 58, 26, '#6aa045', ink, 2.5);
                        path([[40, -60 + bob], [62, -96 + bob], [96, -98 + bob], [104, -84 + bob], [70, -76 + bob], [56, -50 + bob]], '#6aa045', ink, 2.5);
                        line([[74, -82 + bob], [102, -84 + bob]], ink, 2); ellipse(86, -92 + bob, 2.4, 2.4, ink);
                        for (let i = 0; i < 5; i++) path([[-30 + i * 14, -72 + bob], [-24 + i * 14, -84 + bob], [-18 + i * 14, -72 + bob]], '#e0c23a', ink, 1.5);
                        transformed(-4, -62 + bob, 0, .85, () => man({ skin, body: '#8b5a2b', legs: skin, arm: skin,
                            head: () => path([[-10, -74], [-6, -82], [6, -82], [10, -74]], '#2a1a10'),
                            weapon: () => { limb([[12, 12], [50, -6]], '#7a5a3a', 3); path([[50, -12], [62, -7], [50, -1]], '#ccc', ink, 1.5); } }, 0, s * .3));
                    }
                ],
                [
                    (w, s) => man({ skin, body: '#a6aeb8', legs: '#6c7480', arm: '#a6aeb8',
                        head: () => { path([[-10, -70], [-10, -80], [0, -84], [10, -80], [10, -70]], '#8d96a1', ink, 2); rect(2, -74, 9, 2.5, ink); },
                        back: () => { g.beginPath(); g.roundRect(4, -62, 16, 30, 6); g.fillStyle = '#9a2a22'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke(); },
                        weapon: () => { limb([[12, 12], [40, -14]], '#e6ecf2', 3); line([[8, 8], [16, 16]], '#7a5a2a', 4); } }, w, s),
                    (w, s) => man({ skin, body: '#3f7a3a', legs: '#5a4a2a', arm: '#3f7a3a',
                        head: () => path([[-11, -66], [-10, -80], [0, -86], [8, -80], [11, -72], [4, -78], [-4, -78]], '#2f5f2a', ink, 2),
                        weapon: () => { g.beginPath(); g.arc(8, 12, 20, -1.2, 1.2); g.strokeStyle = '#6a3e1a'; g.lineWidth = 3; g.stroke(); line([[15, -6], [15, 30]], '#ddd', 1); } }, w, s),
                    (w, s) => {
                        const bob = Math.sin(w * 2) * 2;
                        for (const k of [-1, 1]) for (const j of [0, 1]) limb([[k * 30 + j * 8, -40], [k * 30 + j * 8 + Math.sin(w + k + j * 2) * 10, 0]], '#6a4424', 5);
                        ellipse(0, -50 + bob, 44, 18, '#8a5a30', ink, 2.5);
                        path([[30, -58 + bob], [46, -88 + bob], [62, -86 + bob], [66, -74 + bob], [44, -52 + bob]], '#8a5a30', ink, 2.5);
                        path([[34, -66 + bob], [42, -86 + bob], [30, -70 + bob]], '#3a2412');
                        path([[-44, -56 + bob], [-60, -30 + bob], [-50, -54 + bob]], '#3a2412', ink, 1.5);
                        path([[-30, -62 + bob], [30, -62 + bob], [34, -42 + bob], [-34, -42 + bob]], '#2f4f9a', ink, 2);
                        transformed(-4, -60 + bob, 0, .85, () => man({ skin, body: '#a6aeb8', legs: '#6c7480', arm: '#a6aeb8',
                            head: () => { path([[-10, -70], [-10, -82], [0, -86], [10, -82], [10, -70]], '#8d96a1', ink, 2); rect(2, -76, 9, 2.5, ink); path([[0, -86], [-6, -98], [4, -92]], '#d33'); },
                            weapon: () => { limb([[12, 12], [74, -2]], '#d8c08a', 4); path([[74, -6], [88, -1], [74, 4]], '#ddd', ink, 1.5); } }, 0, -.1));
                    }
                ],
                [
                    (w, s) => man({ skin, body: '#b0342a', legs: '#3a3a4a', arm: '#b0342a', belt: '#e0b84a',
                        head: () => { ellipse(0, -79, 15, 4, '#2a1a12', ink, 1.5); path([[-8, -80], [-6, -90], [6, -90], [8, -80]], '#2a1a12'); path([[-4, -88], [-16, -100], [-10, -88]], '#f2f2f2', ink, 1); },
                        weapon: () => { limb([[12, 12], [46, -4]], '#e6ecf2', 2); ellipse(13, 12, 4, 4, '#e0b84a'); } }, w, s),
                    (w, s) => man({ skin, body: '#2f4f9f', legs: '#e8e0c8', arm: '#2f4f9f', belt: '#e8e0c8',
                        head: () => path([[-14, -76], [0, -90], [14, -76], [0, -80]], '#1a1a22', ink, 1.5),
                        weapon: () => { limb([[4, 10], [52, 0]], '#6a4424', 4); line([[30, 4], [54, 0]], '#4a4a52', 2.5); } }, w, s),
                    (w, s) => {
                        for (const k of [-1, 1]) {
                            ellipse(k * 20, -16, 16, 16, '#7a4a22', ink, 2.5);
                            for (let j = 0; j < 4; j++) line([[k * 20, -16], [k * 20 + Math.cos(w + j) * 14, -16 + Math.sin(w + j) * 14]], ink, 1.5);
                        }
                        path([[-34, -28], [24, -28], [24, -20], [-34, -20]], '#6a4424', ink, 2);
                        transformed(0, -34, -.12, 1, () => {
                            g.beginPath(); g.roundRect(-30, -12, 78, 24, 10); g.fillStyle = '#26282c'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke();
                            rect(40, -14, 10, 28, '#3a3d42'); rect(-22, -6, 54, 3, '#55595f');
                        });
                        transformed(-44, 0, 0, .95, () => man({ skin, body: '#2f4f9f', legs: '#e8e0c8', arm: '#2f4f9f',
                            head: () => path([[-14, -76], [0, -90], [14, -76], [0, -80]], '#1a1a22', ink, 1.5),
                            weapon: () => limb([[12, 12], [26, 30]], '#6a4424', 3) }, w * .5, -.3));
                    }
                ],
                [
                    (w, s) => man({ skin, body: '#5f6b3a', legs: '#4c5530', arm: '#5f6b3a', belt: '#2a2a1a',
                        head: () => { g.beginPath(); g.ellipse(0, -74, 12, 9, 0, Math.PI, TAU); g.fillStyle = '#4a5530'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke(); rect(-13, -75, 26, 3, '#3a4426'); },
                        weapon: () => { limb([[12, 12], [26, 4]], '#c8ccd0', 2.5); } }, w, s),
                    (w, s) => man({ skin, body: '#5f6b3a', legs: '#4c5530', arm: '#5f6b3a', belt: '#2a2a1a',
                        head: () => { g.beginPath(); g.ellipse(0, -74, 12, 9, 0, Math.PI, TAU); g.fillStyle = '#4a5530'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke(); rect(-13, -75, 26, 3, '#3a4426'); },
                        weapon: () => { limb([[2, 10], [44, 4]], '#222', 4); rect(14, 8, 6, 10, '#222'); } }, w, s),
                    (w, s) => {
                        path([[-70, -8], [70, -8], [80, -24], [-78, -24]], '#3a4426', ink, 2.5);
                        g.beginPath(); g.roundRect(-76, -14, 152, 18, 9); g.fillStyle = '#2a2e22'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke();
                        for (let i = 0; i < 7; i++) ellipse(-60 + i * 20, -5, 7, 7, '#4a4e42', ink, 1.5);
                        for (let i = 0; i < 12; i++) rect(-72 + ((i * 13 + w * 6) % 148), -15, 4, 3, '#55594c');
                        path([[-66, -24], [70, -24], [58, -44], [-60, -44]], '#5f6b3a', ink, 2.5);
                        path([[-34, -44], [30, -44], [22, -66], [-26, -66]], '#6b7842', ink, 2.5);
                        rect(28, -60, 76, 8, '#4a5530'); rect(100, -62, 10, 12, ink);
                        star(-46, -34, 7, '#e8e0b0', 0, 5);
                    }
                ],
                [
                    (w, s) => man({ skin: '#cfd8e2', body: '#e2e8ee', legs: '#a8b4c2', arm: '#e2e8ee', belt: '#36e0ff',
                        head: () => { path([[-10, -66], [-10, -80], [0, -84], [10, -78], [10, -66]], '#e2e8ee', ink, 2); rect(1, -74, 10, 3, '#36e0ff'); },
                        weapon: () => { limb([[12, 12], [44, -18]], '#bff6ff', 3); line([[12, 12], [44, -18]], 'rgba(54,224,255,.5)', 8); } }, w, s),
                    (w, s) => man({ skin: '#cfd8e2', body: '#3b4660', legs: '#2a3248', arm: '#3b4660', belt: '#36e0ff',
                        head: () => { path([[-10, -64], [-11, -80], [0, -85], [10, -78], [10, -64]], '#3b4660', ink, 2); rect(0, -75, 11, 4, '#36e0ff'); },
                        weapon: () => { path([[4, 6], [36, 2], [36, 10], [4, 14]], '#9aa6b8', ink, 2); ellipse(38, 6, 3, 3, '#36e0ff'); } }, w, s),
                    (w, s) => {
                        for (const k of [-1, 1]) {
                            const lift = Math.max(0, Math.sin(w + (k > 0 ? 0 : Math.PI))) * 10;
                            limb([[k * 18, -70], [k * 30, -36 - lift], [k * 20 + 6, -lift]], '#7c8aa0', 8);
                            path([[k * 20 - 10, -lift], [k * 20 + 20, -lift], [k * 20 + 16, 4 - lift], [k * 20 - 12, 4 - lift]], '#4a566a', ink, 2);
                        }
                        g.beginPath(); g.roundRect(-40, -120, 80, 58, 12); g.fillStyle = '#c4ced8'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2.5; g.stroke();
                        rect(4, -108, 30, 10, '#36e0ff'); rect(-30, -86, 54, 4, '#8a96a8');
                        limb([[30, -90], [76, -84]], '#7c8aa0', 9); rect(70, -90, 20, 12, '#36e0ff');
                    }
                ]
            ];
            // Each base: [body, turret]. Facing +x (the gate side), feet at 0,0.
            function base(k) {
                if (k === 0) {
                    path([[-120, 0], [-118, -60], [-96, -120], [-60, -160], [-10, -176], [40, -162], [84, -126], [110, -70], [118, 0]], '#8f8274', ink, 3);
                    path([[-96, -120], [-60, -160], [-10, -176], [-20, -150], [-70, -130]], '#b2a594');
                    for (let i = 0; i < 9; i++) ellipse(-90 + noise(i) * 180, -20 - noise(i + 4) * 130, 10 + noise(i + 7) * 14, 7 + noise(i + 2) * 8, '#7a6e61', ink, 1.5);
                    path([[30, 0], [34, -62], [62, -84], [92, -62], [98, 0]], '#1a120c', ink, 2.5);
                    ellipse(100, -6, 8, 5, '#eee6d0', ink, 1); line([[92, -6], [108, -6]], '#eee6d0', 3);
                    rect(-34, -196, 68, 22, '#7a5a2c'); for (let i = 0; i < 4; i++) rect(-30 + i * 18, -198, 6, 26, '#5a3e1c');
                } else if (k === 1) {
                    rect(-110, -170, 190, 170, '#a9a49a'); g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(-110, -170, 190, 170);
                    for (let y = -160; y < 0; y += 18) for (let x = -110 + (y / 18 % 2 ? 0 : 16); x < 78; x += 32) g.strokeRect(x, y, 32, 18);
                    for (let i = 0; i < 6; i++) rect(-110 + i * 34, -192, 20, 24, '#a9a49a');
                    rect(-130, -250, 64, 250, '#b5b0a5'); g.strokeRect(-130, -250, 64, 250);
                    path([[-138, -250], [-98, -310], [-58, -250]], '#b23a2a', ink, 3);
                    line([[-98, -310], [-98, -340]], ink, 3); path([[-98, -340], [-70, -332], [-98, -324]], '#2f6fd0', ink, 1.5);
                    g.beginPath(); g.moveTo(20, 0); g.lineTo(20, -70); g.arc(46, -70, 26, Math.PI, 0); g.lineTo(72, 0); g.fillStyle = '#3a2412'; g.fill(); g.stroke();
                    for (let i = 0; i < 4; i++) line([[26 + i * 13, -86], [26 + i * 13, 0]], '#1a120a', 3);
                    rect(-108, -130, 14, 30, ink); rect(-20, -130, 14, 30, ink);
                    rect(-40, -204, 80, 14, '#6a4a2a');
                } else if (k === 2) {
                    path([[-120, 0], [-110, -150], [90, -150], [104, 0]], '#c9b48e', ink, 3);
                    for (let y = -130; y < 0; y += 22) line([[-116, y], [98, y]], '#a8946e', 2);
                    path([[-80, -150], [-70, -190], [50, -190], [60, -150]], '#bba57e', ink, 3);
                    g.beginPath(); g.arc(-10, -190, 46, Math.PI, 0); g.fillStyle = '#4f7a8a'; g.fill(); g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
                    line([[-10, -236], [-10, -280]], ink, 3); path([[-10, -280], [22, -270], [-10, -260]], '#d0302a', ink, 1.5);
                    for (const x of [-80, -30, 20]) { g.beginPath(); g.arc(x + 12, -100, 12, Math.PI, 0); g.lineTo(x + 24, -76); g.lineTo(x, -76); g.closePath(); g.fillStyle = '#2a1e14'; g.fill(); }
                    g.beginPath(); g.moveTo(40, 0); g.lineTo(40, -60); g.arc(64, -60, 24, Math.PI, 0); g.lineTo(88, 0); g.fillStyle = '#3a2412'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2.5; g.stroke();
                    rect(-60, -212, 50, 12, '#6a4a2a');
                } else if (k === 3) {
                    path([[-124, 0], [-118, -120], [96, -120], [106, 0]], '#8c9087', ink, 3);
                    for (let i = 0; i < 5; i++) rect(-110 + i * 44, -112, 3, 112, '#767a71');
                    rect(-90, -84, 150, 14, ink); rect(-86, -81, 142, 8, '#ffd84a');
                    for (let i = 0; i < 8; i++) ellipse(-112 + i * 30, -6, 17, 10, '#b8a678', ink, 1.5);
                    for (let i = 0; i < 7; i++) ellipse(-98 + i * 30, -22, 17, 10, '#a8966a', ink, 1.5);
                    rect(36, -70, 44, 70, '#5a5e56'); g.strokeStyle = ink; g.lineWidth = 2.5; g.strokeRect(36, -70, 44, 70);
                    line([[-90, -120], [-90, -200]], ink, 3); g.beginPath(); g.arc(-90, -204, 22, .3, Math.PI - .3); g.strokeStyle = '#c8ccd0'; g.lineWidth = 5; g.stroke();
                    rect(-40, -140, 80, 20, '#6a6e66');
                } else {
                    path([[-110, 0], [-94, -200], [-40, -250], [40, -250], [86, -200], [100, 0]], '#d8e4ee', ink, 3);
                    path([[-94, -200], [-40, -250], [-30, -220], [-80, -180]], '#f4f8fb');
                    for (const y of [-60, -120, -180]) line([[-104 + (y + 200) * .02, y], [94 - (y + 200) * .03, y]], '#36e0ff', 3);
                    ellipse(0, -150, 26, 26, '#123', ink, 2.5); glow(0, -150, 40, '#36e0ff', .7); ellipse(0, -150, 12, 12, '#bff6ff');
                    path([[30, 0], [36, -64], [80, -64], [84, 0]], '#2a3348', ink, 2.5); rect(36, -40, 46, 3, '#36e0ff');
                    rect(-40, -270, 80, 20, '#8a96a8');
                }
            }
            function turret(k) {
                if (k === 0) { limb([[0, 0], [0, -24], [-12, -40]], '#7a5a2c', 5); limb([[0, -24], [12, -40]], '#7a5a2c', 5); line([[-12, -40], [8, -30], [12, -40]], '#d8c8a8', 2); }
                else if (k === 1) { rect(-26, -14, 52, 14, '#7a5a2c'); limb([[-16, -14], [26, -52]], '#8a6a3a', 5); ellipse(28, -54, 8, 6, '#5a3e1c', ink, 1.5); ellipse(-14, -4, 8, 8, '#5a3e1c', ink, 2); ellipse(14, -4, 8, 8, '#5a3e1c', ink, 2); }
                else if (k === 2) { ellipse(-8, -8, 10, 10, '#7a4a22', ink, 2); transformed(0, -16, -.25, 1, () => { g.beginPath(); g.roundRect(-20, -9, 60, 18, 8); g.fillStyle = '#26282c'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke(); }); }
                else if (k === 3) { rect(-20, -26, 40, 26, '#5f6b3a'); g.strokeStyle = ink; g.lineWidth = 2; g.strokeRect(-20, -26, 40, 26); rect(18, -22, 40, 5, '#222'); rect(18, -12, 40, 5, '#222'); }
                else { g.beginPath(); g.arc(0, -10, 22, Math.PI, 0); g.fillStyle = '#c4ced8'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2; g.stroke(); rect(10, -26, 46, 8, '#7c8aa0'); rect(52, -27, 8, 10, '#36e0ff'); }
            }
            function field() {
                gradient(0, 0, 1440, 560, '#5f9fd8', '#d4ecf6'); rect(0, 559, 1440, 240, '#d4ecf6');
                glow(1160, 150, 260, '#fff6c8', .7); ellipse(1160, 150, 46, 46, '#fff8d8');
                for (let i = 0; i < 7; i++) {
                    const x = 120 + i * 210 + noise(i) * 80, y = 70 + noise(i + 9) * 150;
                    for (let j = 0; j < 6; j++) ellipse(x + (j - 2.5) * 26, y - Math.sin(j / 5 * Math.PI) * 18, 34, 20, j % 2 ? '#ffffff' : '#f2f8fc');
                    rect(x - 80, y + 6, 160, 12, '#d8e8f2');
                    for (let j = 0; j < 4; j++) ellipse(x + (j - 1.5) * 34, y + 4, 24, 7, '#b9d2e4');
                }
                // A smoking volcano on the horizon, then the ranges in front of it.
                path([[700, 640], [930, 300], [990, 290], [1050, 305], [1300, 640]], '#8a8f9e');
                path([[930, 300], [990, 290], [1050, 305], [1010, 330], [960, 318]], '#5a3a2a');
                for (let i = 0; i < 9; i++) ellipse(990 + Math.sin(i * 1.7) * 20 + i * 14, 270 - i * 26, 24 + i * 7, 18 + i * 5, i % 2 ? '#b8bec8cc' : '#a4aab6cc');
                mountain(640, '#93a9c4', 220, 3); mist(-60, 600, 1560, 120, '#eaf5fa', .4, 17);
                mountain(670, '#7f97b2', 150, 11, -60); mist(-60, 656, 1560, 90, '#eaf5fa', .4, 23);
                // Far woods, then sunlit fields with hedges between them.
                for (let i = 0; i < 120; i++) { const x = i * 12.4, h = 16 + noise(i + 200) * 20; path([[x - 8, 690], [x, 676 - h], [x + 8, 690]], i % 3 ? '#6d9a63' : '#5f8c5c'); }
                hills(700, '#86b05e', 60, 5);
                for (let i = 0; i < 9; i++) shine(80 + i * 168, 716 + noise(i + 210) * 26, 90, 13, i % 2 ? '#d5e67a' : '#4f7f34', .5);
                hills(740, '#6a9a44', 50, 9, -120);
                for (let i = 0; i < 150; i++) ellipse(noise(i + 220) * 1440, 738 + noise(i + 230) * 18, 2, 2, ['#fff3b0', '#ffffff', '#f09a8a'][i % 3]);
                for (let i = 0; i < 40; i++) {
                    const x = noise(i + 50) * 1440, y = 700 + noise(i + 60) * 50;
                    path([[x - 12, y + 10], [x, y - 26 - noise(i) * 20], [x + 12, y + 10]], '#4f7f34'); rect(x - 2, y + 8, 4, 8, '#5a3e1c');
                }
                rect(0, 762, 1440, 138, '#8b6a43');
                gradient(0, 762, 1440, 138, '#9a774a', '#4f3822');
                rect(0, 756, 1440, 12, '#5d9a35'); line([[0, 768], [1440, 768]], '#3e6e22', 3);
                for (let i = 0; i < 160; i++) { const x = noise(i) * 1440; path([[x, 760], [x + 4, 746 - noise(i + 3) * 8], [x + 8, 760]], '#6aaa3e'); }
                gradient(0, 780, 1440, 34, '#a8865400', '#7a5a3488');
                // Cart ruts, and stones with a lit side.
                for (const y of [806, 846]) for (let i = 0; i < 40; i++) rect(i * 37 + noise(i + y) * 12, y + noise(i + y + 3) * 4, 30, 4, '#54391f66');
                for (let i = 0; i < 26; i++) { const x = noise(i + 240) * 1440, y = 788 + noise(i + 241) * 100, r = 5 + noise(i + 242) * 9; ellipse(x + 2, y + r * .5, r * 1.3, r * .5, '#0004'); ellipse(x, y, r, r * .7, '#8b8378', '#3a3026', 1.5); ellipse(x - r * .25, y - r * .25, r * .5, r * .25, '#c9c0b0'); }
                for (let i = 0; i < 260; i++) ellipse(noise(i + 7) * 1440, 800 + noise(i + 17) ** 1.5 * 100, 2 + noise(i) * 6, 1.5 + noise(i + 1) * 3, i % 3 ? '#6a4e30' : '#b09068');
                for (let i = 0; i < 6; i++) ellipse(300 + noise(i + 30) * 1100, 830 + noise(i + 31) * 60, 16, 6, '#e8e0cc', ink, 1);
                gradient(0, 0, 640, 900, '#0c0a0a99', '#0c0a0a00', true);
            }
            const backdrop = layer('lanewar-field', 1440, 900, field);
            if (backdrop) g.drawImage(backdrop, 0, 0); else field();
            // The two bases of the current age (enemy mirrored) with HP bars that drift.
            const fort = layer('lanewar-base' + age, 340, 380, () => transformed(170, 360, 0, 1, () => { base(age); transformed(0, age === 0 ? -196 : age === 1 ? -204 : age === 2 ? -212 : age === 3 ? -140 : -270, 0, 1, () => turret(age)); }));
            for (const s of [1, -1]) transformed(s > 0 ? L : R, ground, 0, 1, () => {
                g.scale(s * BS, BS);
                if (fort) g.drawImage(fort, -170, -360); else { base(age); }
            });
            const hp = [.62 + .22 * Math.sin(t * .11) - bass * .04, .48 + .2 * Math.sin(t * .09 + 2) - bass * .06];
            for (const [i, x] of [[0, L], [1, R]]) {
                const top = ground - BS * [245, 345, 285, 230, 300][age] - 40, w = 190, v = Math.max(.08, Math.min(1, hp[i]));
                rect(x - w / 2 - 3, top - 3, w + 6, 22, ink); rect(x - w / 2, top, w, 16, '#7a1a14');
                rect(x - w / 2, top, w * v, 16, v > .35 ? '#4ccf3a' : '#e8c23a'); rect(x - w / 2, top, w * v, 5, '#ffffff55');
                text(`${Math.round(v * [500, 1100, 2000, 3200, 4500][age])} HP`, x, top - 8, 14, '#fff', 'Arial', 'center');
            }
            // Turret shots arc from each base into the front line.
            const turretY = ground - BS * ([196, 204, 212, 140, 270][age] + 20);
            for (const s of [1, -1]) {
                const p = (t * .7 + (s < 0 ? .5 : 0)) % 1, x0 = (s > 0 ? L : R) + s * 30, x1 = clash + s * 50;
                const x = x0 + (x1 - x0) * p, y = turretY + (ground - 40 - turretY) * p - Math.sin(p * Math.PI) * 120;
                if (age === 4) line([[x0 + s * 30, turretY], [x1, ground - 40]], rgba('#36e0ff', .3 + .5 * Math.sin(p * Math.PI)), 3);
                else ellipse(x, y, age === 1 ? 7 : 5, age === 1 ? 7 : 5, ['#8a8074', '#5a3e1c', '#222', '#ffd84a', '#36e0ff'][age], ink, 1.5);
            }
            // Units: march from the gate, fight at the front, fall back and get replaced.
            const units = roster[age], lineup = [0, 1, 0, 2, 1];
            for (const s of [1, -1]) for (let i = 0; i < 5; i++) {
                const kind = lineup[i], cycle = (t / 7 + i / 5 + (s < 0 ? .1 : 0)) % 1;
                const front = clash - s * (kind === 1 ? 150 + i * 8 : kind === 2 ? 90 : 36 + (i % 3) * 22);
                const gate = (s > 0 ? L : R) + s * 100;
                const march = Math.min(1, cycle / .5), fight = cycle > .5 && cycle < .9, die = Math.max(0, (cycle - .9) / .1);
                const x = gate + (front - gate) * march - s * die * 30, y = ground + (kind === 2 ? 4 : 0) + i % 2 * 6 - Math.sin(die * Math.PI) * 18;
                const swing = fight ? (kind === 1 ? -.2 : Math.sin(t * 9 + i) * .9 - .2) : Math.sin(t * 8 + i) * .2;
                transformed(x, y, s * die * -1.2, US, () => {
                    g.globalAlpha = 1 - die; g.scale(s, 1);
                    units[kind](fight ? 0 : t * 9 + i, swing);
                });
                g.globalAlpha = 1;
                if (fight && kind === 1) {
                    const p = (t * 2.2 + i * .3) % 1, sx = x + s * 56, ex = clash + s * 10;
                    const col = ['#8a8074', '#d8c08a', '#ffe08a', '#ffd84a', '#36e0ff'][age];
                    if (age === 4) line([[sx + (ex - sx) * p, ground - 82], [sx + (ex - sx) * Math.min(1, p + .15), ground - 82]], col, 4);
                    else ellipse(sx + (ex - sx) * p, ground - 82 - Math.sin(p * Math.PI) * (age < 2 ? 50 : 4), 4, 4, col, ink, 1);
                }
            }
            // Hit flashes at the front line on the beat.
            g.save(); g.globalCompositeOperation = 'lighter';
            for (let k = 0; k < 3; k++) {
                const hit = Math.max(0, Math.sin(t * 9 + k * 2.1)) ** 6 * (.35 + bass * .9);
                if (hit > .05) { glow(clash + (k - 1) * 30, ground - 70 - k * 14, 30 + hit * 40, '#fff2a0', hit); star(clash + (k - 1) * 30, ground - 70 - k * 14, 6 + hit * 14, rgba('#ffffff', hit), t * 3, 4); }
            }
            g.restore();
            // The special: a meteor shower that rains on the enemy side when the bass hits.
            const shower = Math.max(0, bass - .1) / .9;
            for (let k = 0; k < 9; k++) {
                if (noise(k + 77) > shower * 1.15) continue;
                const p = (t * .7 + noise(k)) % 1, tx = clash + 40 + noise(k + 5) * 260, sx = tx + 200;
                const x = sx + (tx - sx) * p, y = -80 + (ground + 80) * p, r = 16 + noise(k + 9) * 12;
                g.save(); g.globalCompositeOperation = 'lighter';
                for (let j = 1; j <= 7; j++) {
                    const q = j / 7;
                    glow(x + 200 * .32 * q, y - (ground + 80) * .32 * q, r * (1.8 - q), j < 3 ? '#ffd860' : '#ff5a1a', .55 * (1 - q));
                }
                glow(x, y, r * 2.4, '#ff9a3a', .8);
                g.restore();
                ellipse(x, y, r, r, '#5a3a24', '#ffb04a', 3);
                ellipse(x - r * .3, y - r * .3, r * .35, r * .3, '#8a5a34');
                if (p > .9) { const f = (p - .9) / .1; g.save(); g.globalCompositeOperation = 'lighter'; glow(tx, ground - 10, 40 + f * 80, '#ff9a3a', 1 - f); g.restore(); }
            }
            // The game's HUD: gold and experience top left, unit buttons top right.
            const gold = 175 + Math.floor((at * 41 + t * 3) % 900), xp = Math.floor(Math.pow(span, 1.6) * 200000 + at * 13);
            transformed(0, 0, 0, 1, () => {
                const label = (v, x, y, size) => { g.font = `700 ${size}px Arial`; g.textAlign = 'left'; g.lineWidth = 4; g.strokeStyle = ink; g.strokeText(v, x, y); g.fillStyle = '#fff'; g.fillText(v, x, y); };
                ellipse(48, 46, 13, 13, '#ffd23a', ink, 2.5); text('$', 48, 53, 18, '#a87a10', 'Arial', 'center');
                label(`GOLD: ${gold}`, 70, 54, 24);
                star(48, 86, 13, '#8fd8ff', 0, 5); label(`EXP: ${xp}`, 70, 94, 24);
                label(names[age], 36, 132, 18);
            });
            const panel = layer('lanewar-hud' + age, 470, 110, () => {
                g.lineCap = 'round'; g.lineJoin = 'round';
                g.beginPath(); g.roundRect(4, 4, 460, 100, 10); g.fillStyle = '#d8c49a'; g.fill(); g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
                for (let i = 0; i < 6; i++) {
                    const x = 16 + i * 74;
                    g.beginPath(); g.roundRect(x, 16, 64, 64, 8); g.fillStyle = i < 3 ? '#f4ead2' : i === 5 ? '#ffe08a' : '#e8dcc0'; g.fill(); g.strokeStyle = ink; g.lineWidth = 2.5; g.stroke();
                    g.save(); g.beginPath(); g.rect(x + 2, 18, 60, 60); g.clip();
                    if (i < 3) transformed(x + 32 - (i === 2 ? 4 : 0), 74, 0, i === 2 ? .4 : .62, () => roster[age][i](0, 0));
                    else if (i === 3) transformed(x + 26, 70, 0, 1, () => turret(age));
                    else if (i === 4) { star(x + 32, 48, 22, '#ffd23a', 0, 5); text('UP', x + 32, 56, 14, ink, 'Arial', 'center'); }
                    else { ellipse(x + 38, 40, 12, 12, '#5a3a24', '#ff8a2a', 3); path([[x + 30, 46], [x + 14, 70], [x + 26, 50]], '#ff8a2a'); }
                    g.restore();
                    text(['15', '25', '100', 'TURRET', 'EVOLVE', 'SPECIAL'][i].replace(/^\d+$/, v => '$' + v * [1, 2, 4, 40, 100][age]), x + 32, 96, 11, ink, 'Arial', 'center');
                }
            });
            if (panel) g.drawImage(panel, 950, 14);
            // Training bar and the special's recharge (full when the bass hits).
            rect(966, 128, 200, 10, ink); rect(968, 130, 196 * ((t * .35) % 1), 6, '#4ccf3a');
            rect(1180, 128, 220, 10, ink); rect(1182, 130, 216 * Math.min(1, .3 + bass), 6, bass > .5 ? '#ff8a2a' : '#8fd8ff');
        },
        villain() {
            // Madvillainy, recast: Doctor Doom sits for the grey cover photograph. Three-quarter
            // view, hard side light, film grain and the one small orange square in the corner.
            const SX = 984, SY = 440, K = .9, TILT = -.035, ORANGE = '#f26a1f';
            const yaw = .44, cosY = Math.cos(yaw), sinY = Math.sin(yaw);
            const FX = 380, FY = 318, FS = 1.36;
            const progress = dur > 0 ? Math.min(1, Math.max(0, at / dur)) : 0;
            const unit = v => { const n = Math.hypot(v[0], v[1], v[2]); return v.map(x => x / n); };
            const KEY = unit([.6, -.38, .72]), HALF = unit([.6, -.38, 1.72]);
            // Frontal mask coordinates, turned about the vertical axis and projected.
            const depth = (x, y) => 64 * Math.sqrt(Math.max(0, 1 - (x / 124) ** 2)) +
                (y > -34 && y < 52 ? 24 * Math.max(0, 1 - Math.abs(x) / 17) * Math.min(1, (y + 34) / 22) : 0);
            const P = (x, y, dz = 0) => [FX + FS * (x * cosY - (depth(x, y) + dz) * sinY), FY + FS * y];
            const mirror = poly => poly.map(([x, y]) => [-x, y]);
            function tone(nx, ny) {
                const nz = Math.sqrt(Math.max(.02, 1 - nx * nx - ny * ny));
                const rx = nx * cosY - nz * sinY, rz = nx * sinY + nz * cosY;
                const lam = Math.max(0, rx * KEY[0] + ny * KEY[1] + rz * KEY[2]);
                const spec = Math.max(0, rx * HALF[0] + ny * HALF[1] + rz * HALF[2]) ** 28;
                return Math.min(1.2, .03 + 1.05 * lam ** 1.6 + .85 * spec + .06 * Math.max(0, -rx));
            }
            // The spec pass repaints the steel as a white gloss mask for the light sweep.
            let gloss = false;
            function steel(v) {
                if (gloss) return `rgba(255,255,255,${Math.min(1, .15 + .75 * v).toFixed(3)})`;
                const k = Math.min(1, Math.max(0, v));
                return `rgb(${Math.round(13 + k * 215)},${Math.round(14 + k * 219)},${Math.round(14 + k * 221)})`;
            }
            const seam = a => gloss ? null : `rgba(4,5,5,${a})`;
            function facet(poly, nxA, nxB, ny, dz = 0, edge = .55) {
                const pts = poly.map(([x, y]) => P(x, y, dz));
                let lo = Infinity, hi = -Infinity;
                for (const [x] of pts) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
                const fill = g.createLinearGradient(lo, 0, hi + .5, 0);
                for (let i = 0; i <= 4; i++) fill.addColorStop(i / 4, steel(tone(nxA + (nxB - nxA) * i / 4, ny)));
                path(pts, fill, edge ? seam(edge) : null, 1.6);
            }
            const half = [[0,-152],[42,-150],[78,-138],[100,-112],[108,-70],[110,-30],[108,10],[104,58],[98,100],[84,134],[62,158],[30,170],[0,172]];
            const outline = [...half, ...mirror(half.slice(1, -1)).reverse()];
            const browTop = [[-110,-62],[-52,-57],[0,-45],[52,-57],[110,-62]];
            const browLow = [[110,-34],[84,-40],[22,-29],[0,-25],[-22,-29],[-84,-40],[-110,-34]];
            const slit = [[22,-27],[84,-38],[82,-30],[23,-20]];
            const eyes = [-1, 1].map(s => P(s * 53, -30, 2));
            function faceplate() {
                // Forged planes: crown, brow band, cheeks, nose, muzzle, jaw and chin.
                facet([[-102,-100],[-100,-112],[-78,-138],[-42,-150],[0,-152],[42,-150],[78,-138],[100,-112],[102,-100],[50,-105],[0,-107],[-50,-105]], -.66, .66, -.5);
                facet([[-102,-100],[-50,-105],[0,-107],[50,-105],[102,-100],[108,-70],[110,-62],[52,-57],[0,-45],[-52,-57],[-110,-62],[-108,-70]], -.7, .7, -.16);
                facet([...browTop, ...browLow], -.72, .72, -.52, 4, .8);
                facet(mirror([[13,-22],[23,-20],[82,-30],[110,-33],[108,10],[17,44]]), -.62, -.1, .05);
                facet(mirror([[17,44],[108,10],[104,58],[98,100],[70,108],[44,62]]), -.72, -.22, .3);
                facet(mirror([[70,108],[98,100],[84,134],[62,158]]), -.8, -.55, .45);
                facet([[-44,62],[-17,44],[-12,54],[12,54],[17,44],[44,62],[70,108],[62,158],[30,170],[0,172],[-30,170],[-62,158],[-70,108]], -.42, .42, .16);
                facet([[0,-25],[0,50],[-17,44],[-13,-21]], -.74, -.6, .02, 0, .4);
                facet([[13,-22],[23,-20],[82,-30],[110,-33],[108,10],[17,44]], .1, .62, .05);
                facet([[17,44],[108,10],[104,58],[98,100],[70,108],[44,62]], .22, .72, .3);
                facet([[70,108],[98,100],[84,134],[62,158]], .55, .8, .45);
                facet([[0,-25],[13,-21],[17,44],[0,50]], .3, .42, .06, 0, .4);
                facet([[-17,44],[0,50],[17,44],[12,55],[-12,55]], -.2, .2, .78);
                facet([[-42,116],[42,116],[62,158],[30,170],[0,172],[-30,170],[-62,158]], -.4, .4, .42, 3);
                if (!gloss) {
                    // The ridge of the nose catches the key light; the brow throws a shadow.
                    line([P(0, -44, 4), P(0, -25), P(0, 48)], 'rgba(235,240,240,.45)', 2);
                    line([P(-104, -35, 2), P(-22, -28, 2), P(0, -24, 2), P(22, -28, 2), P(104, -35, 2)], 'rgba(0,0,0,.6)', 5);
                    line([P(-100, -61, 5), P(-52, -56, 5), P(0, -44, 5), P(52, -56, 5), P(100, -61, 5)], 'rgba(240,244,244,.55)', 2);
                }
                // Eye slits and the mouth grille.
                for (const poly of [mirror(slit), slit]) path(poly.map(([x, y]) => P(x, y, 1)), gloss ? 'rgba(0,0,0,0)' : '#030404');
                path([[-38,86],[38,86],[35,104],[-35,104]].map(([x, y]) => P(x, y)), gloss ? 'rgba(0,0,0,0)' : '#040505');
                for (let i = -3; i <= 3; i++) {
                    const x = i * 10;
                    path([[x - 2.4, 87], [x + 2.4, 87], [x + 2.2, 103], [x - 2.2, 103]].map(([u, v]) => P(u, v, 1)), steel(tone(i * .09 + .1, 0)));
                }
                if (!gloss) {
                    line([P(-40, 84, 1), P(40, 84, 1)], 'rgba(230,236,236,.5)', 2);
                    line([P(-36, 107), P(36, 107)], 'rgba(0,0,0,.55)', 3);
                }
                // Rivets around the plate and across the brow.
                const studs = [[90,-104],[100,-50],[101,-12],[99,28],[93,68],[80,108],[60,142]];
                for (const [x, y] of [...studs, ...mirror(studs), [-56,-134],[-20,-143],[20,-143],[56,-134],[-50,96],[50,96]]) {
                    const [px, py] = P(x, y, 2), nx = x / 150, ny = y / 260;
                    const squash = Math.max(.45, cosY - nx * sinY * 1.3);
                    g.beginPath(); g.ellipse(px + 1.5, py + 1.5, 7 * squash, 7, 0, 0, TAU); g.fillStyle = seam(.7) || 'rgba(0,0,0,0)'; g.fill();
                    const dome = g.createRadialGradient(px + 2, py - 2, .5, px, py, 6.5);
                    dome.addColorStop(0, steel(1.1)); dome.addColorStop(.4, steel(tone(nx + .3, ny - .3)));
                    dome.addColorStop(1, steel(tone(nx - .5, ny + .4) * .7));
                    g.beginPath(); g.ellipse(px, py, 6.2 * squash, 6.2, 0, 0, TAU); g.fillStyle = dome; g.fill();
                }
                if (gloss) return;
                // Battle scars, scratches and dents, kept inside the plate.
                g.save(); g.beginPath(); outline.forEach(([x, y], i) => { const [px, py] = P(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); });
                g.closePath(); g.clip();
                for (let i = 0; i < 34; i++) {
                    const x = -70 + noise(i + 4) * 170, y = -146 + noise(i + 11) * 300, a = noise(i + 2) * 2.4 - 1.2, len = 6 + noise(i + 8) * 30;
                    const p0 = P(x, y), p1 = P(x + Math.cos(a) * len, y + Math.sin(a) * len);
                    line([[p0[0] + 1, p0[1] + 1], [p1[0] + 1, p1[1] + 1]], 'rgba(0,0,0,.35)', 1.4);
                    line([p0, p1], `rgba(235,240,240,${(.18 + noise(i + 5) * .35).toFixed(2)})`, 1);
                }
                // A long sword scar from the brow, across the cheek, to the jaw.
                const scar = [[46,-92],[58,-66],[64,-40],[72,-4],[70,30],[80,70]].map(([x, y]) => P(x, y, 1));
                line(scar.map(([x, y]) => [x + 2, y + 1]), 'rgba(0,0,0,.6)', 4); line(scar, 'rgba(225,232,232,.6)', 1.6);
                for (const [x, y, r] of [[30,-120,16],[86,40,12],[-30,128,14],[64,120,10]]) {
                    const [px, py] = P(x, y), dent = g.createRadialGradient(px + r * .3, py + r * .3, 1, px, py, r);
                    dent.addColorStop(0, 'rgba(0,0,0,.42)'); dent.addColorStop(.7, 'rgba(0,0,0,.12)'); dent.addColorStop(1, 'rgba(255,255,255,0)');
                    ellipse(px, py, r, r, dent); line([[px - r * .7, py - r * .6], [px + r * .2, py - r * .9]], 'rgba(240,244,244,.35)', 1.2);
                }
                g.restore();
                path(outline.map(([x, y]) => P(x, y)), null, '#040505', 3);
                line(half.slice(2, 10).map(([x, y]) => { const [px, py] = P(x, y); return [px - 2.5, py]; }), 'rgba(238,242,242,.7)', 2.4);
            }
            function hood() {
                // Cloak over the shoulders, then the hood framing the plate.
                const cloth = g.createLinearGradient(0, 0, 700, 0);
                cloth.addColorStop(0, '#060b08'); cloth.addColorStop(.45, '#122017'); cloth.addColorStop(.82, '#2b4431'); cloth.addColorStop(1, '#46684c');
                path([[-10,710],[-10,600],[80,548],[210,560],[360,604],[520,566],[640,592],[712,640],[712,710]], cloth);
                g.beginPath(); g.moveTo(360, 2);
                g.bezierCurveTo(480, 0, 574, 74, 598, 196); g.bezierCurveTo(620, 306, 606, 438, 584, 526);
                g.bezierCurveTo(616, 584, 664, 612, 712, 640); g.lineTo(712, 712); g.lineTo(392, 712);
                g.bezierCurveTo(306, 690, 206, 642, 146, 602); g.bezierCurveTo(96, 562, 84, 470, 102, 362);
                g.bezierCurveTo(118, 240, 156, 112, 236, 42); g.bezierCurveTo(276, 14, 318, 2, 360, 2); g.closePath();
                const drape = g.createLinearGradient(96, 0, 614, 0);
                drape.addColorStop(0, '#050906'); drape.addColorStop(.36, '#101d14'); drape.addColorStop(.62, '#22382a');
                drape.addColorStop(.86, '#45644a'); drape.addColorStop(1, '#6f906f');
                g.fillStyle = drape; g.fill();
                g.strokeStyle = 'rgba(150,180,150,.16)'; g.lineWidth = 4; g.stroke();
                g.save(); g.clip();
                gradient(0, 420, 712, 300, 'rgba(0,0,0,0)', 'rgba(0,0,0,.55)');
                // Heavy wool folds fall from the crown.
                for (let i = 0; i < 9; i++) {
                    const side = i % 2 ? 1 : -1, k = (i >> 1) / 4, x0 = 360 + side * (30 + k * 90);
                    const x1 = 360 + side * (150 + k * 120), x2 = 360 + side * (200 + k * 70);
                    const fold = [[x0, 10], [x1, 220 + k * 60], [x2, 470 + k * 60]];
                    g.beginPath(); g.moveTo(...fold[0]); g.quadraticCurveTo(...fold[1], ...fold[2]);
                    g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 16 - k * 6; g.stroke();
                    if (side > 0) {
                        g.beginPath(); g.moveTo(x0 + 12, 12); g.quadraticCurveTo(x1 + 14, 220 + k * 60, x2 + 12, 470 + k * 60);
                        g.strokeStyle = 'rgba(150,186,150,.16)'; g.lineWidth = 5; g.stroke();
                    }
                }
                g.restore();
                // The thick hood rim, lit on the near side, and the black inside it.
                const ring = (k, dy, dz) => outline.map(([x, y]) => P(x * k, y * (k * .92 + .08) + dy, dz));
                const rim = g.createLinearGradient(P(-130, 0)[0], 0, P(130, 0)[0], 0);
                rim.addColorStop(0, '#0a120c'); rim.addColorStop(.5, '#2a4430'); rim.addColorStop(.85, '#5f845f'); rim.addColorStop(1, '#88a885');
                path(ring(1.3, -10, -22), rim);
                path(ring(1.1, -3, -12), '#030504');
                line([P(118, -120, -14), P(134, -40, -16), P(132, 40, -16), P(118, 120, -16)], 'rgba(170,200,165,.35)', 3);
                const [nx0, ny0] = P(0, 200), neck = g.createRadialGradient(nx0, ny0, 10, nx0, ny0, 170);
                neck.addColorStop(0, 'rgba(0,0,0,.9)'); neck.addColorStop(1, 'rgba(0,0,0,0)'); ellipse(nx0, ny0, 170, 90, neck);
            }
            function hardware() {
                // A 1950s chrome capsule microphone, pitched towards the grille.
                transformed(566, 456, -.2, 1, () => {
                    const chrome = (x0, x1, v) => {
                        const f = g.createLinearGradient(x0, 0, x1, 0);
                        f.addColorStop(0, steel(.1 * v)); f.addColorStop(.28, steel(.9 * v)); f.addColorStop(.45, steel(.3 * v));
                        f.addColorStop(.78, steel(.55 * v)); f.addColorStop(.92, steel(1.15 * v)); f.addColorStop(1, steel(.18 * v));
                        return f;
                    };
                    path([[-17,58],[17,58],[20,260],[-20,260]], chrome(-20, 20, .95), seam(.9), 2);
                    path([[-10,44],[10,44],[13,62],[-13,62]], chrome(-13, 13, .8), seam(.9), 2);
                    g.beginPath(); g.moveTo(-30, 50); g.bezierCurveTo(-46, 10, -48, -42, -37, -64);
                    g.bezierCurveTo(-26, -86, 26, -86, 37, -64); g.bezierCurveTo(48, -42, 46, 10, 30, 50); g.closePath();
                    g.fillStyle = chrome(-48, 48, 1); g.fill();
                    if (!gloss) {
                        g.strokeStyle = '#040505'; g.lineWidth = 2.5; g.stroke();
                        g.save(); g.clip();
                        for (let y = -78; y < 50; y += 6.5) line([[-48, y], [48, y]], 'rgba(4,5,5,.6)', 2.6);
                        g.restore();
                    }
                    path([[-7,-84],[7,-84],[6,52],[-6,52]], chrome(-7, 7, 1.1), seam(.6), 1.2);
                    // Steel gauntlet: rolled finger plates, a thumb over the top, a flared cuff.
                    const cuff = g.createLinearGradient(40, 0, 190, 0);
                    cuff.addColorStop(0, steel(.18)); cuff.addColorStop(.55, steel(.7)); cuff.addColorStop(.8, steel(1)); cuff.addColorStop(1, steel(.3));
                    path([[126,300],[182,280],[240,420],[120,420]], gloss ? null : '#1d3022');
                    path([[30,150],[78,128],[150,250],[184,276],[132,312],[90,286],[40,210]], cuff, seam(.9), 2.5);
                    path([[96,276],[176,252],[194,282],[116,312]], steel(.85), seam(.9), 2);
                    line([[110,290],[184,266]], gloss ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,.45)', 2);
                    for (let i = 0; i < 4; i++) {
                        const y = 112 + i * 24, w = 82 - i * 6;
                        const roll = g.createLinearGradient(0, y - 12, 0, y + 12);
                        roll.addColorStop(0, steel(.95 - i * .08)); roll.addColorStop(.45, steel(.5 - i * .05)); roll.addColorStop(1, steel(.08));
                        g.beginPath(); g.moveTo(-34, y - 11); g.lineTo(w - 10, y - 12);
                        g.quadraticCurveTo(w + 6, y - 11, w + 6, y); g.quadraticCurveTo(w + 6, y + 12, w - 10, y + 12);
                        g.lineTo(-34, y + 11); g.quadraticCurveTo(-44, y, -34, y - 11); g.closePath();
                        g.fillStyle = roll; g.fill();
                        if (!gloss) {
                            g.strokeStyle = '#040505'; g.lineWidth = 2; g.stroke();
                            for (const jx of [4, 34]) { line([[jx + i * 3, y - 11], [jx + 2 + i * 3, y + 11]], 'rgba(0,0,0,.55)', 2); line([[jx + 3 + i * 3, y - 10], [jx + 5 + i * 3, y + 6]], 'rgba(230,235,235,.35)', 1.2); }
                        }
                    }
                    path([[-46,118],[-30,96],[6,90],[24,98],[10,112],[-24,118],[-34,134]], chrome(-46, 24, .9), seam(.9), 2);
                    path([[56,104],[84,112],[96,146],[88,196],[66,204]], steel(.75), seam(.8), 2);
                });
            }
            function photo() {
                const backdrop = g.createRadialGradient(560, 210, 20, 420, 360, 620);
                backdrop.addColorStop(0, '#666865'); backdrop.addColorStop(.45, '#3a3c3a'); backdrop.addColorStop(1, '#121312');
                rect(0, 0, 700, 700, backdrop);
                g.lineJoin = 'round'; g.lineCap = 'round';
                hood(); faceplate(); hardware();
                // A lens, not a vector: soften the edges a touch before the grain goes on.
                if (g.canvas && 'filter' in g) {
                    g.save(); g.filter = 'blur(.7px)'; g.globalAlpha = .8; g.drawImage(g.canvas, 0, 0); g.restore();
                }
                // Film grain, an S-curve and a vignette, burned in once like a print.
                const image = g.getImageData && g.getImageData(0, 0, 700, 700);
                if (image && image.data) {
                    const d = image.data;
                    for (let p = 0, i = 0; i < d.length; p++, i += 4) {
                        const x = p % 700, y = (p / 700) | 0, vx = (x - 390) / 560, vy = (y - 330) / 560;
                        let h = Math.imul(p ^ (p >>> 13), 0x5bd1e995); h ^= h >>> 15;
                        const grain = ((h & 255) / 255 - .5) * 18, vig = 1 - .45 * (vx * vx + vy * vy);
                        for (let k = 0; k < 3; k++) {
                            const v = Math.min(1, Math.max(0, (d[i + k] * vig + grain) / 255));
                            d[i + k] = 255 * (v * .55 + v * v * (3 - 2 * v) * .45);
                        }
                    }
                    g.putImageData(image, 0, 0);
                }
            }
            // The room: a dark wall, a soft pool of light and the sleeve's shadow.
            const room = () => {
                gradient(0, 0, 1440, 900, '#070807', '#111312');
                glow(1040, 430, 720, '#3c423e', .55);
                // Crates of records along the wall, a lamp over them, dust in its light.
                for (let shelf = 0; shelf < 3; shelf++) {
                    const y = 250 + shelf * 214;
                    rect(0, y - 176, 560, 176, '#0b0c0b');
                    for (let i = 0, x = 6; x < 548; i++) {
                        const k = shelf * 90 + i, w = 5 + noise(k) * 9, h = 146 + noise(k + 8) * 14, lean = noise(k + 3) > .93 ? 7 : 0;
                        const v = Math.round(26 + noise(k + 5) * 40), tint = noise(k + 17) > .95 ? '#a4501d' : noise(k + 17) > .87 ? '#27432f' : `rgb(${v},${v + 3},${v})`;
                        path([[x + lean, y - h], [x + w + lean, y - h], [x + w, y], [x, y]], tint); rect(x + w - 1.5, y - h + 4, 1, h - 6, '#0008'); x += w + 1 + lean;
                    }
                    rect(0, y, 566, 12, '#262019'); rect(0, y, 566, 2, '#5b4a35'); gradient(0, y + 12, 560, 40, '#000a', '#0000');
                }
                rect(560, 60, 12, 640, '#1c1813');
                gradient(0, 700, 1440, 200, '#15130f', '#070706'); rect(0, 700, 1440, 2, '#3d352a');
                shine(300, 730, 420, 46, '#d9a76a', .16); glow(270, 40, 460, '#e0aa66', .3);
                gradient(0, 0, 620, 900, '#050605b0', '#05060540', true);
                // The card is drawn far off the board; only its shadow lands behind the sleeve.
                g.save(); g.translate(-4000, 0); g.translate(SX + 18, SY + 28); g.rotate(TILT); g.scale(K, K);
                g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 70; g.shadowOffsetX = 4000;
                rect(-350, -350, 700, 700, '#000'); g.restore();
            };
            const wall = layer('villain:room', 1440, 900, room);
            if (wall) g.drawImage(wall, 0, 0); else { g.save(); room(); g.restore(); }
            // The record slides out of the sleeve over the song.
            const disc = () => {
                const vinyl = g.createRadialGradient(330, 330, 20, 330, 330, 330);
                vinyl.addColorStop(0, '#1b1c1c'); vinyl.addColorStop(1, '#090a0a');
                ellipse(330, 330, 328, 328, vinyl);
                for (let r = 118; r < 322; r += 2.3) ellipse(330, 330, r, r, null, `rgba(255,255,255,${(.015 + noise(r) * .035).toFixed(3)})`, 1);
                ellipse(330, 330, 327, 327, null, 'rgba(200,205,200,.25)', 2);
                ellipse(330, 330, 112, 112, ORANGE); ellipse(330, 330, 8, 8, '#050505');
            };
            const record = layer('villain:disc', 660, 660, disc);
            const vx = SX - 155 - 42 * progress - 4 * bass, vy = SY - 7;
            transformed(vx, vy, 0, K, () => { if (record) g.drawImage(record, -330, -330); else transformed(-330, -330, 0, 1, disc); });
            g.save(); g.globalCompositeOperation = 'lighter';
            transformed(vx, vy, -.5 + .06 * Math.sin(t * .3), K, () => {
                for (const s of [-1, 1]) path([[0, 0], [s * -320, -46], [s * -320, 46]], rgba('#9aa4a8', .04 + .1 * air + .05 * bass));
            });
            g.restore();
            // The sleeve: the photograph pushes in slowly inside a fixed square.
            g.save(); g.translate(SX, SY); g.rotate(TILT); g.scale(K, K);
            rect(-352, -352, 704, 704, '#cfcac0');
            g.beginPath(); g.rect(-350, -350, 700, 700); g.clip();
            const zoom = 1.08 + .07 * progress + .005 * bass, ax = FX - 350, ay = FY - 350;
            g.save(); g.translate(ax, ay); g.scale(zoom, zoom); g.translate(-ax - 350, -ay - 350);
            const print = layer('villain:photo', 700, 700, photo);
            if (print) g.drawImage(print, 0, 0); else { g.save(); photo(); g.restore(); }
            // A light sweep travels across the steel; the bass turns it up.
            const sweep = (t * .23) % 1.4, bx = -120 + sweep * 760;
            const lift = .12 + .8 * bass;
            const spec = layer('villain:gloss', 350, 350, () => {
                gloss = true; g.lineJoin = 'round'; g.scale(.5, .5);
                try { faceplate(); hardware(); } finally { gloss = false; }
            });
            const scratch = layer('villain:sweep', 350, 350, () => {});
            const s = scratch && scratch.getContext && scratch.getContext('2d');
            if (spec && s) {
                s.globalCompositeOperation = 'copy'; s.drawImage(spec, 0, 0);
                const band = s.createLinearGradient(bx / 2 - 55, 165, bx / 2 + 55, 125);
                band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(.5, `rgba(235,242,240,${(.35 + .5 * lift).toFixed(3)})`);
                band.addColorStop(1, 'rgba(255,255,255,0)');
                s.globalCompositeOperation = 'source-in'; s.fillStyle = band; s.fillRect(0, 0, 350, 350);
                s.globalCompositeOperation = 'source-over';
                g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, lift); g.drawImage(scratch, 0, 0, 700, 700); g.restore();
            } else {
                const band = g.createLinearGradient(bx - 110, 330, bx + 110, 250);
                band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(.5, rgba('#ebf2f0', .2 * lift)); band.addColorStop(1, 'rgba(255,255,255,0)');
                path(outline.map(([x, y]) => P(x, y)), band);
            }
            // The eye slits glow behind the steel, harder on the kick.
            g.save(); g.globalCompositeOperation = 'lighter';
            const flick = .85 + .15 * Math.sin(t * 9.3) * Math.sin(t * 3.1);
            for (const [ex, ey] of eyes) {
                glow(ex, ey, 30 + 26 * bass, '#d6ecd0', (.1 + .42 * bass) * flick);
                ellipse(ex, ey + 1, 14 + 6 * bass, 2.2, rgba('#f2fff0', (.25 + .6 * bass) * flick));
            }
            // A glint runs up the chrome on the high end.
            const tip = [566 - 22 * Math.cos(-.2) + 58 * Math.sin(-.2), 456 - 22 * Math.sin(-.2) - 58 * Math.cos(-.2)];
            glow(tip[0], tip[1], 20 + 46 * air, '#ffffff', .18 + .5 * air);
            star(tip[0], tip[1], 7 + 30 * air, rgba('#ffffff', .5 + .5 * air), .2, 4);
            g.restore();
            g.restore();
            // Fresh grain each film frame, a touch of exposure flicker, then the square.
            const frame = Math.floor(t * 12);
            const tile = layer('villain:grain', 256, 256, () => {
                const image = g.getImageData && g.getImageData(0, 0, 256, 256);
                if (!image || !image.data) return;
                const d = image.data;
                for (let p = 0; p < 65536; p++) {
                    let h = Math.imul(p ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
                    const v = h & 255, i = p * 4;
                    d[i] = d[i + 1] = d[i + 2] = v > 127 ? 255 : 0; d[i + 3] = Math.abs(v - 127) * .5;
                }
                g.putImageData(image, 0, 0);
            });
            if (tile) {
                const ox = Math.floor(noise(frame) * 256), oy = Math.floor(noise(frame + 9) * 256);
                g.save(); g.globalAlpha = .22 + .2 * bass; g.translate(-350 - ox, -350 - oy);
                g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(ox, oy, 700, 700); g.restore();
            }
            rect(-350, -350, 700, 700, `rgba(0,0,0,${(.05 * noise(frame + 3) * (1 - bass * .6)).toFixed(3)})`);
            const sleeve = () => {
                // Ring wear from the record inside and scuffed corners on the card.
                ellipse(350, 350, 318, 318, null, 'rgba(255,255,255,.05)', 9);
                for (let i = 0; i < 90; i++) {
                    const e = noise(i) * 700, side = i % 4, w = .6 + noise(i + 3) ** 3 * 5;
                    const [x, y] = [[e, 1], [699, e], [e, 699], [1, e]][side];
                    ellipse(x, y, w, w * .6, `rgba(230,226,215,${(.06 + noise(i + 7) * .16).toFixed(2)})`);
                }
                gradient(0, 0, 700, 700, 'rgba(255,255,255,.04)', 'rgba(0,0,0,.08)');
                rect(598, 44, 56, 56, ORANGE);
                for (let i = 0; i < 40; i++) rect(598 + noise(i) * 55, 44 + noise(i + 4) * 55, 2, 1, 'rgba(120,40,0,.25)');
            };
            const card = layer('villain:card', 700, 700, sleeve);
            if (card) g.drawImage(card, -350, -350); else transformed(-350, -350, 0, 1, sleeve);
            glow(276, -278, 60 + 30 * bass, ORANGE, .05 + .12 * bass);
            g.restore();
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
                // A few near stars and two far galaxies give the void some distance.
                for (let i = 0; i < 13; i++) {
                    const x = noise(i * 3 + 640) * 1440, y = noise(i * 3 + 741) * 900, k = 3 + noise(i + 842) * 5, tint = i % 3 ? '#bfe0ff' : '#ffd9b0';
                    glow(x, y, k * 3, tint, .22); star(x, y, k, rgba(tint, .6), 0, 4); ellipse(x, y, 1.4, 1.4, '#ffffff');
                }
                for (const [x, y, k, turn, tint] of [[232, 214, 62, -.5, '#b9a2ff'], [402, 742, 40, .7, '#ffc296']]) transformed(x, y, turn, 1, () => {
                    shine(0, 0, k * 1.5, k * .5, tint, .4); shine(0, 0, k * .5, k * .2, '#fff4e0', .7);
                    for (let i = 0; i < 120; i++) { const u = noise(i + 650) * 7, r = k * (.15 + u * .17), v = u + (i % 2) * Math.PI; rect(Math.cos(v) * r, Math.sin(v) * r * .34, 1.4, 1.4, rgba(tint, .75)); }
                });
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
            period = state.period || 0.5; beats = Number.isFinite(state.beat) ? state.beat : at / period;
            g.save(); (scenes[state.mode] || scenes.space)(); g.restore();
        }
    };
})();

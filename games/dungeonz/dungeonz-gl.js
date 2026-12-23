// ===================================================================
// DUNGEONZ 98 — the renderer
//
// The PlayStation half is games/ps1/ps1-gl.js, the same one wizardz draws with:
// 240 lines, wobbling corners, warped textures, dithering, fog. What is here is the
// dungeon, everything standing in it, and the order of a frame.
//
//   the dungeon   one mesh a room, built from the rooms the sim laid out: walls with a
//                 skirting and a dark top, a lit floor with a path across it, lamps that
//                 are baked into the corners, and whatever the theme leaves lying about.
//                 None of the clutter is in the rules: nothing here can block a shot
//   the minions   boxes on hinges, like the wizards. A kind is a list of parts and what
//                 each one does when it walks and winds up
//   the bosses    the same, bigger
// ===================================================================
(function () {
    'use strict';

    const D = window.DZ;
    const S = window.DZ_SIM;
    const P = window.PS1_GL;
    const { M4, Builder, tileUv } = P;
    const { sin, cos, hypot, max, min, abs, floor, round, PI } = Math;
    const T = Object.assign({}, P.TILE, {
        binFloor: 44, binWall: 45, regFloor: 46, regWall: 47,
        bsod: 50, zip: 51, gold: 52, bug: 53, metal: 54, gate: 55, shrine: 56, eye: 57, fire: 58,
        hexFloor: 59, hexWall: 60, carpet: 61, screen: 62, hazard: 63
    });
    const WH = S.WALL_H, TALL = 7.2, DOOR_H = 3.9;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    const times = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    const by = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

    // ---------------------------------------------------------------
    // a few tiles of our own, on the shared page's empty squares
    // ---------------------------------------------------------------
    function paintTiles(k) {
        const { fill, speckle, clip, sprite, CELL } = k;
        // the blue screen itself
        fill(T.bsod, '#0000aa');
        clip(T.bsod, g => {
            g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.fillText(':(', 6, 26);
            g.font = '7px sans-serif';
            ['your pc ran into a', 'problem and needs', 'to restart bradar', '', '12% complete'].forEach((t, i) => g.fillText(t, 6, 38 + i * 6));
        });
        // a zip file: a zipper down the middle
        fill(T.zip, '#e6c35a');
        speckle(T.zip, 160, ['#f2d67c', '#c9a53e']);
        clip(T.zip, g => {
            g.fillStyle = '#7a6420'; g.fillRect(28, 0, 8, CELL);
            g.fillStyle = '#e0e0e0'; for (let y = 0; y < CELL; y += 6) { g.fillRect(24, y, 6, 3); g.fillRect(34, y + 3, 6, 3); }
        });
        fill(T.gold, '#ffcf3a');
        speckle(T.gold, 300, ['#fff3a0', '#c79a12', '#ffe680']);
        fill(T.bug, '#4a3560');
        speckle(T.bug, 400, ['#7a58a0', '#1a1022', '#8fdc5a']);
        clip(T.bug, g => { g.fillStyle = '#00000066'; g.fillRect(31, 0, 2, CELL); });
        fill(T.metal, '#b8bcc8');
        clip(T.metal, g => { g.fillStyle = '#ffffff55'; g.fillRect(0, 10, CELL, 6); g.fillStyle = '#00000028'; g.fillRect(0, 40, CELL, 10); });
        // a portcullis
        fill(T.gate, '#17171d');
        clip(T.gate, g => {
            g.fillStyle = '#9a9aa8';
            for (let x = 4; x < CELL; x += 12) g.fillRect(x, 0, 4, CELL);
            g.fillRect(0, 10, CELL, 4); g.fillRect(0, 44, CELL, 4);
            g.fillStyle = '#ffffff50'; for (let x = 4; x < CELL; x += 12) g.fillRect(x, 0, 1, CELL);
            g.fillStyle = '#ffcf3a'; g.fillRect(24, 24, 16, 14); g.fillStyle = '#17171d'; g.fillRect(30, 28, 4, 7);
        });
        // the shrine floor
        fill(T.shrine, '#123848');
        speckle(T.shrine, 200, ['#184a5e', '#0c2a38']);
        clip(T.shrine, g => {
            g.strokeStyle = '#6fe8ff'; g.lineWidth = 2;
            g.beginPath(); g.arc(32, 32, 26, 0, 7); g.stroke();
            g.beginPath(); for (let i = 0; i <= 6; i++) { const a = -PI / 2 + i * 2 * PI / 6; const x = 32 + cos(a) * 22, y = 32 + sin(a) * 22; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
            g.fillStyle = '#0df259'; g.fillRect(30, 30, 4, 4);
        });
        // ---- the recycle bin: tread plate, and the side of a dumpster ----
        fill(T.binFloor, '#6a6f5c');
        speckle(T.binFloor, 500, ['#5c6150', '#767c66', '#4c5142']);
        clip(T.binFloor, g => {
            g.lineWidth = 2;
            for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
                const a = (x + y) % 2, px = x * 16 + 8, py = y * 16 + 8;
                g.strokeStyle = '#3f4436'; g.beginPath(); g.moveTo(px - 4, py + (a ? -3 : 5)); g.lineTo(px + 4, py + (a ? 5 : -3)); g.stroke();
                g.strokeStyle = '#949a80'; g.beginPath(); g.moveTo(px - 4, py + (a ? -4 : 4)); g.lineTo(px + 4, py + (a ? 4 : -4)); g.stroke();
            }
            g.fillStyle = '#00000066'; g.fillRect(0, 0, CELL, 2); g.fillRect(0, 0, 2, CELL);
        });
        fill(T.binWall, '#4f6b4a');
        clip(T.binWall, g => {
            for (let x = 0; x < CELL; x += 16) {
                g.fillStyle = '#6d8f64'; g.fillRect(x, 0, 4, CELL);
                g.fillStyle = '#5b7a54'; g.fillRect(x + 4, 0, 4, CELL);
                g.fillStyle = '#33472f'; g.fillRect(x + 11, 0, 5, CELL);
            }
            g.fillStyle = '#2a3826'; g.fillRect(0, 30, CELL, 3);
            g.fillStyle = '#8aac7e'; g.fillRect(0, 33, CELL, 1);
        });
        speckle(T.binWall, 130, ['#8a5a30', '#6d4424', '#a06a3a']);
        // ---- the registry: inlaid tiles, and drawers to the ceiling ----
        fill(T.regFloor, '#3b3560');
        speckle(T.regFloor, 400, ['#443d6e', '#322c52', '#4c447a']);
        clip(T.regFloor, g => {
            g.strokeStyle = '#a88a3c'; g.lineWidth = 2; g.strokeRect(5, 5, 54, 54);
            g.beginPath(); g.moveTo(32, 18); g.lineTo(46, 32); g.lineTo(32, 46); g.lineTo(18, 32); g.closePath(); g.stroke();
            g.fillStyle = '#17132a'; g.fillRect(0, 0, CELL, 2); g.fillRect(0, 0, 2, CELL);
        });
        fill(T.regWall, '#4b4272');
        clip(T.regWall, g => {
            for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) {
                const px = x * 32, py = y * 21.33;
                g.fillStyle = '#5f5490'; g.fillRect(px + 2, py + 2, 28, 18);
                g.fillStyle = '#7c70b4'; g.fillRect(px + 2, py + 2, 28, 1); g.fillRect(px + 2, py + 2, 1, 18);
                g.fillStyle = '#2c2648'; g.fillRect(px + 2, py + 19, 28, 2); g.fillRect(px + 29, py + 2, 2, 18);
                g.fillStyle = '#e8dfc0'; g.fillRect(px + 9, py + 5, 14, 5);
                g.fillStyle = '#6a6080'; g.fillRect(px + 11, py + 7, 9, 1);
                g.fillStyle = '#d8b04a'; g.fillRect(px + 12, py + 13, 8, 3);
            }
        });
        // ---- the blue screen: a grid that is still on, and memory, dumped ----
        fill(T.hexFloor, '#10246a');
        speckle(T.hexFloor, 300, ['#0e1f5c', '#15307e']);
        clip(T.hexFloor, g => {
            g.fillStyle = '#4fa8ff'; g.fillRect(0, 0, CELL, 1); g.fillRect(0, 0, 1, CELL);
            g.fillStyle = '#2450b0'; g.fillRect(0, 1, CELL, 2); g.fillRect(1, 0, 2, CELL); g.fillRect(32, 0, 1, CELL); g.fillRect(0, 32, CELL, 1);
            g.fillStyle = '#8fd0ff'; g.fillRect(8, 8, 3, 3); g.fillRect(50, 40, 3, 3);
        });
        fill(T.hexWall, '#0a1a5c');
        clip(T.hexWall, g => {
            g.font = 'bold 8px monospace';
            const rows = ['0x0000', 'DEAD98', 'C000F4', '7F00E1', 'BEEF00', '404404', 'FFFFFF', '0BAD0B'];
            rows.forEach((t, i) => { g.fillStyle = i % 3 ? '#4a7ae0' : '#a8ccff'; g.fillText(t, 4 + (i % 2) * 6, 8 + i * 8); });
            g.fillStyle = '#06103c'; g.fillRect(44, 0, 3, CELL); g.fillStyle = '#2c56c0'; g.fillRect(47, 0, 1, CELL);
        });
        // a runner, a dead monitor, and the tape round things you should not touch
        fill(T.carpet, '#ffffff');
        speckle(T.carpet, 500, ['#e6e6e6', '#d2d2d2', '#f4f4f4']);
        clip(T.carpet, g => {
            g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 5, CELL); g.fillRect(59, 0, 5, CELL);
            g.fillStyle = '#b4b4b4'; for (let y = 4; y < CELL; y += 16) { g.beginPath(); g.moveTo(32, y); g.lineTo(40, y + 6); g.lineTo(32, y + 12); g.lineTo(24, y + 6); g.fill(); }
        });
        fill(T.screen, '#0c1a14');
        clip(T.screen, g => {
            g.fillStyle = '#1c4a34'; for (let y = 0; y < CELL; y += 4) g.fillRect(0, y, CELL, 1);
            g.fillStyle = '#c0c0c0'; g.fillRect(12, 16, 40, 28); g.fillStyle = '#000080'; g.fillRect(13, 17, 38, 7);
            g.fillStyle = '#fff'; g.font = 'bold 6px sans-serif'; g.fillText('error', 15, 23);
            g.fillStyle = '#e4485f'; g.beginPath(); g.arc(21, 33, 5, 0, 7); g.fill();
            g.fillStyle = '#222'; g.fillRect(30, 30, 18, 2); g.fillRect(30, 34, 14, 2);
        });
        fill(T.hazard, '#e8b920');
        clip(T.hazard, g => { g.fillStyle = '#1c1a16'; for (let x = -64; x < 64; x += 32) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 16, 64); g.lineTo(x + 80, 0); g.lineTo(x + 64, 0); g.fill(); } });
        // an eye, for things that should not have eyes
        sprite(T.eye, g => {
            g.fillStyle = '#20202a'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
            g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.fill();
        });
        sprite(T.fire, g => {
            g.fillStyle = '#fff';
            g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(54, 30, 46, 50); g.quadraticCurveTo(32, 64, 18, 50); g.quadraticCurveTo(10, 30, 32, 2); g.fill();
        });
    }

    // ---------------------------------------------------------------
    // where the lamps are, and what is lying about. The same on every screen, because it
    // comes from the dungeon's seed, though nothing in the rules looks at any of it
    // ---------------------------------------------------------------
    const plans = new WeakMap();
    function planOf(dun) {
        let plan = plans.get(dun);
        if (plan) return plan;
        const th = dun.def.theme, r = S.rng(S.mix(dun.seed, 0xdec0));
        const rooms = dun.rooms.map(rm => {
            const lamps = [], props = [], d = rm.z1 - rm.z0, w = rm.x1 - rm.x0;
            const lamp = (x, y, z, col, reach, k, size, style) => lamps.push({ x, y, z, col, reach, k, size: size || 0.4, style: style || 'wall' });
            const n = max(1, round(d / 8));
            for (let q = 0; q < n; q++) {
                const z = rm.z0 + (q + 0.5) * d / n;
                const col = rm.kind === 'shrine' ? [0.35, 0.95, 1] : q % 2 ? th.accent : th.lamp;
                lamp(rm.x0 + 0.35, 2.7, z, col, rm.kind === 'boss' ? 13 : 9, 1);
                lamp(rm.x1 - 0.35, 2.7, z, col, rm.kind === 'boss' ? 13 : 9, 1);
            }
            if (rm.kind === 'shrine') lamp(rm.cx, 1.6, rm.cz, [0.3, 0.95, 1], 9, 1.1, 0, 'none');
            if (rm.kind === 'boss') {
                for (const b of rm.boxes) lamp(b[0], 3.9, b[1], th.accent, 10, 1.1, 0.8, 'brazier');
                lamp(rm.cx, 3, rm.cz + 4, th.lamp, 14, 0.7, 0, 'none');
            }
            // clutter: a slot every two metres along each wall that is not a doorway
            if (rm.kind !== 'shrine') {
                const slot = (x, z, yaw) => {
                    if (lamps.some(l => hypot(l.x - x, l.z - z) < 1.1)) { if (r() < 0.5) props.push({ x, z, yaw, k: 'low', n: floor(r() * 8) }); return; }
                    const q = r();
                    if (q < 0.3) return;
                    props.push({ x, z, yaw, k: q < 0.72 ? 'floor' : 'wall', n: floor(r() * 8) });
                };
                for (let z = rm.z0 + 2; z < rm.z1 - 1; z += 2) { slot(rm.x0, z, PI / 2); slot(rm.x1, z, -PI / 2); }
                const door = (x, at) => at && abs(x - at.x) < 3.2;
                for (let x = rm.x0 + 2; x < rm.x1 - 1; x += 2) {
                    if (!door(x, rm.entry)) slot(x, rm.z0, 0);
                    if (rm.kind === 'boss' ? abs(x - rm.cx) > 6 : !door(x, rm.exit)) slot(x, rm.z1, PI);
                }
                for (const [x, z, yaw] of [[rm.x0, rm.z0, PI / 4], [rm.x1, rm.z0, -PI / 4], [rm.x0, rm.z1, PI * 0.75], [rm.x1, rm.z1, -PI * 0.75]]) props.push({ x, z, yaw, k: 'corner', n: floor(r() * 8) });
            }
            return { lamps, props, w, d };
        });
        const halls = dun.corridors.map(c => [{ x: (c.x0 + c.x1) / 2, y: 3.4, z: (c.z0 + c.z1) / 2, col: th.lamp, reach: 7, k: 0.8, size: 0.35, style: 'hang' }]);
        plan = { rooms, halls };
        plans.set(dun, plan);
        return plan;
    }

    // ---------------------------------------------------------------
    // clutter. Each is built at the foot of a wall with +z into the room, turned to
    // face it, and lit by where it stands
    // ---------------------------------------------------------------
    const WHITE = [1, 1, 1];
    const CLUTTER = {
        bin: {
            floor: [
                b => { b.frustum(0, 0.3, 0.6, 0.38, 7, T.cloth, [0.2, 0.22, 0.24], [0.28, 0.3, 0.33], { oz: 0.45 }); b.frustum(0.6, 0.38, 0.85, 0.06, 7, T.cloth, [0.28, 0.3, 0.33], [0.4, 0.42, 0.46], { oz: 0.45 }); },
                b => { b.box(-0.45, 0, 0.08, 0.45, 0.6, 0.72, T.crate, [0.85, 0.66, 0.42]); b.box(-0.7, 0.55, 0.08, -0.45, 0.6, 0.72, T.crate, [0.95, 0.75, 0.5]); b.frustum(0.6, 0.14, 0.85, 0.05, 5, T.white, [0.95, 0.93, 0.85], [0.8, 0.78, 0.7], { ox: 0.1, oz: 0.4, cap: true }); },
                b => { b.frustum(0, 0.32, 1, 0.42, 8, T.metal, [0.6, 0.64, 0.66], [0.85, 0.9, 0.92], { oz: 0.48 }); b.frustum(1, 0.46, 1.1, 0.3, 8, T.metal, [0.7, 0.74, 0.76], [0.9, 0.95, 0.97], { oz: 0.48, cap: true }); },
                b => { b.box(-0.42, 0, 0.1, 0.42, 0.7, 0.7, T.low, [0.8, 0.77, 0.66]); b.quad([-0.33, 0.12, 0.705], [0.33, 0.12, 0.705], [0.33, 0.6, 0.705], [-0.33, 0.6, 0.705], T.screen, WHITE); }
            ],
            low: [b => { for (let k = 0; k < 4; k++) b.frustum(0, 0.13, 0.22, 0.09, 5, T.white, [0.6, 0.58, 0.5], [0.95, 0.93, 0.84], { ox: -0.5 + k * 0.32, oz: 0.3 + (k % 2) * 0.22, cap: true }); }],
            wall: [
                b => { b.box(-0.6, 1.5, 0, 0.6, 2.6, 0.08, T.white, [0.12, 0.35, 0.2]); for (let k = 0; k < 3; k++) { const a = k / 3 * PI * 2; b.tri([cos(a) * 0.34 - 0.16, 1.92 + sin(a) * 0.28, 0.09], [cos(a) * 0.34 + 0.16, 1.92 + sin(a) * 0.28, 0.09], [cos(a) * 0.34, 2.2 + sin(a) * 0.28, 0.09], T.white, [0.75, 1, 0.8]); } },
                b => { b.box(-1, 2.9, 0.05, 1, 3.1, 0.3, T.metal, [0.55, 0.42, 0.3]); b.box(-0.8, 0, 0.05, -0.6, 2.95, 0.25, T.metal, [0.5, 0.38, 0.28]); b.box(-0.88, 1.3, 0.02, -0.52, 1.5, 0.3, T.metal, [0.8, 0.8, 0.75]); }
            ],
            corner: [b => {
                b.frustum(0, 1.25, 0.55, 0.75, 7, T.cloth, [0.35, 0.36, 0.3], [0.5, 0.5, 0.42], { oz: 0.7 });
                b.frustum(0.55, 0.75, 1.1, 0.2, 7, T.cloth, [0.5, 0.5, 0.42], [0.65, 0.64, 0.52], { oz: 0.7, cap: true });
                b.box(-0.6, 0.35, 0.9, -0.1, 0.85, 1.35, T.crate, [0.85, 0.66, 0.42]);
                b.box(0.3, 0.3, 1, 0.75, 0.36, 1.45, T.disk, [0.7, 0.75, 1]);
            }]
        },
        registry: {
            floor: [
                b => { b.box(-0.5, 0, 0.02, 0.5, 2.1, 0.55, T.metal, [0.42, 0.4, 0.55]); b.quad([-0.45, 0.06, 0.555], [0.45, 0.06, 0.555], [0.45, 2.02, 0.555], [-0.45, 2.02, 0.555], T.regWall, WHITE); },
                b => { b.box(-0.5, 0, 0.02, 0.5, 1.3, 0.55, T.metal, [0.42, 0.4, 0.55]); b.quad([-0.45, 0.06, 0.555], [0.45, 0.06, 0.555], [0.45, 1.24, 0.555], [-0.45, 1.24, 0.555], T.regWall, WHITE); b.box(-0.35, 1.3, 0.1, 0.25, 1.42, 0.5, T.crate, [1, 0.85, 0.45]); b.box(-0.3, 1.42, 0.12, 0.3, 1.5, 0.48, T.white, [0.95, 0.93, 0.85]); },
                b => { b.box(-0.28, 0, 0.15, 0.28, 0.95, 0.7, T.slab, [0.6, 0.55, 0.8]); b.box(-0.04, 1.05, 0.38, 0.04, 1.55, 0.46, T.gold, WHITE); b.box(-0.16, 1.5, 0.38, 0.16, 1.75, 0.46, T.gold, WHITE); b.box(0.04, 1.05, 0.38, 0.18, 1.12, 0.46, T.gold, WHITE); },
                b => { for (let k = 0; k < 6; k++) b.box(-0.35 + (k % 3) * 0.04, k * 0.13, 0.1, 0.3 + (k % 2) * 0.06, k * 0.13 + 0.11, 0.55, k % 2 ? T.crate : T.white, k % 2 ? [1, 0.82, 0.4] : [0.9, 0.88, 0.8]); }
            ],
            low: [b => { b.box(-0.4, 0, 0.1, 0.1, 0.1, 0.5, T.crate, [1, 0.82, 0.4]); b.box(-0.1, 0.1, 0.15, 0.4, 0.18, 0.55, T.white, [0.9, 0.88, 0.8]); }],
            wall: [
                b => { b.quad([-0.5, 1.3, 0.06], [0.5, 1.3, 0.06], [0.5, 3.6, 0.06], [-0.5, 3.6, 0.06], T.cloth, [0.55, 0.12, 0.35], [0.55, 0.12, 0.35], [0.85, 0.25, 0.5], [0.85, 0.25, 0.5]); b.box(-0.6, 3.55, 0.02, 0.6, 3.68, 0.14, T.gold, WHITE); b.tri([-0.5, 1.3, 0.06], [0, 0.95, 0.06], [0.5, 1.3, 0.06], T.cloth, [0.5, 0.1, 0.3]); b.box(-0.05, 2, 0.07, 0.05, 2.6, 0.09, T.gold, WHITE); b.box(-0.18, 2.5, 0.07, 0.18, 2.8, 0.09, T.gold, WHITE); },
                b => { b.box(-0.8, 2, 0, 0.8, 2.08, 0.45, T.crate, [0.7, 0.5, 0.35]); for (let k = 0; k < 6; k++) b.box(-0.7 + k * 0.23, 2.08, 0.05, -0.53 + k * 0.23, 2.5 + (k % 3) * 0.08, 0.38, T.cloth, [[0.8, 0.3, 0.3], [0.3, 0.5, 0.8], [0.85, 0.7, 0.3]][k % 3]); }
            ],
            corner: [b => { b.box(-0.7, 0, 0.35, 0.7, 2.8, 1, T.metal, [0.42, 0.4, 0.55]); b.quad([-0.65, 0.06, 1.005], [0.65, 0.06, 1.005], [0.65, 2.7, 1.005], [-0.65, 2.7, 1.005], T.regWall, WHITE); for (let k = 0; k < 3; k++) b.box(-0.5 + k * 0.05, 2.8 + k * 0.12, 0.45, 0.4, 2.9 + k * 0.12, 0.9, T.crate, [1, 0.82, 0.4]); }]
        },
        bsod: {
            floor: [
                b => { b.box(-0.48, 0, 0.02, 0.48, 2.3, 0.55, T.low, [0.2, 0.24, 0.4]); for (let k = 0; k < 5; k++) { b.box(-0.42, 0.15 + k * 0.42, 0.55, 0.42, 0.48 + k * 0.42, 0.58, T.metal, [0.3, 0.35, 0.55]); b.box(0.18, 0.28 + k * 0.42, 0.58, 0.36, 0.34 + k * 0.42, 0.6, T.white, k % 2 ? [0.3, 1.4, 0.6] : [0.4, 1.1, 1.5]); } },
                b => { b.box(-0.42, 0.35, 0.05, 0.42, 1.1, 0.5, T.low, [0.75, 0.75, 0.8]); b.quad([-0.34, 0.43, 0.505], [0.34, 0.43, 0.505], [0.34, 1.02, 0.505], [-0.34, 1.02, 0.505], T.bsod, [1.3, 1.3, 1.3]); b.box(-0.5, 0, 0.05, 0.5, 0.35, 0.55, T.low, [0.4, 0.42, 0.55]); },
                b => { for (let k = 0; k < 3; k++) b.frustum(k * 0.12, 0.36 - k * 0.05, k * 0.12 + 0.12, 0.36 - k * 0.05, 8, T.white, [0.1, 0.12, 0.2], [0.16, 0.2, 0.34], { oz: 0.42, cap: true }); }
            ],
            low: [b => { b.box(-0.6, 0, 0.1, 0.6, 0.08, 0.2, T.white, [0.1, 0.12, 0.22]); b.box(-0.5, 0, 0.24, 0.4, 0.08, 0.33, T.white, [0.5, 0.12, 0.2]); }],
            wall: [
                b => { b.box(-0.95, 1.5, 0, 0.95, 3, 0.12, T.low, [0.3, 0.33, 0.45]); b.quad([-0.85, 1.6, 0.125], [0.85, 1.6, 0.125], [0.85, 2.9, 0.125], [-0.85, 2.9, 0.125], T.bsod, [1.5, 1.5, 1.5]); },
                b => { b.box(-0.5, 1.4, 0, 0.5, 2.4, 0.1, T.hazard, WHITE); b.tri([-0.3, 1.55, 0.11], [0.3, 1.55, 0.11], [0, 2.2, 0.11], T.white, [0.1, 0.1, 0.1]); },
                b => { for (let k = 0; k < 4; k++) b.box(-0.35 + k * 0.2, 0, 0.03, -0.24 + k * 0.2, WH, 0.14, T.white, [[0.12, 0.14, 0.26], [0.4, 0.1, 0.16], [0.1, 0.3, 0.45], [0.14, 0.16, 0.3]][k]); }
            ],
            corner: [b => { b.box(-0.75, 0, 0.35, 0.75, 3.1, 1, T.low, [0.2, 0.24, 0.4]); b.quad([-0.65, 1.4, 1.005], [0.65, 1.4, 1.005], [0.65, 2.8, 1.005], [-0.65, 2.8, 1.005], T.hexWall, [1.6, 1.6, 1.6]); for (let k = 0; k < 3; k++) b.box(-0.6, 0.2 + k * 0.36, 1, 0.6, 0.45 + k * 0.36, 1.03, T.chip, [0.7, 0.9, 1.3]); }]
        }
    };
    // what is on the back wall of the last room, so you know whose room it is
    const TROPHY = {
        bin: b => {
            b.box(-3.4, 0, 0, 3.4, 0.7, 1.2, T.binWall, [0.8, 0.9, 0.8]);
            b.box(-2.7, 1.2, 0, 2.7, 6, 0.3, T.white, [0.1, 0.28, 0.16]);
            for (let k = 0; k < 3; k++) {
                const a = PI / 2 + k / 3 * PI * 2, q = a + 1.7, m = [cos(a) * 1.5, 3.5 + sin(a) * 1.5], n = [cos(q) * 1.5, 3.5 + sin(q) * 1.5];
                const ux = cos((a + q) / 2) * 0.36, uy = sin((a + q) / 2) * 0.36, g = [0.6, 1.3, 0.75];
                b.quad([m[0] - ux, m[1] - uy, 0.32], [m[0] + ux, m[1] + uy, 0.32], [n[0] + ux, n[1] + uy, 0.32], [n[0] - ux, n[1] - uy, 0.32], T.white, g);
                b.tri([n[0] - ux * 2.2, n[1] - uy * 2.2, 0.33], [n[0] + ux * 2.2, n[1] + uy * 2.2, 0.33], [cos(q + 0.5) * 1.6, 3.5 + sin(q + 0.5) * 1.6, 0.33], T.white, g);
            }
        },
        registry: b => {
            b.box(-3.6, 0, 0, 3.6, 0.35, 2.2, T.slab, [0.7, 0.6, 1]); b.box(-2.6, 0.35, 0, 2.6, 0.7, 1.6, T.slab, [0.8, 0.7, 1.1]);
            b.box(-1.3, 0.7, 0, 1.3, 5.6, 0.5, T.cloth, [0.75, 0.15, 0.4]); b.box(-1.6, 0.7, 0, -1.3, 6, 0.7, T.gold, WHITE); b.box(1.3, 0.7, 0, 1.6, 6, 0.7, T.gold, WHITE);
            b.box(-1.3, 0.7, 0.5, 1.3, 1.5, 1.3, T.cloth, [0.6, 0.1, 0.32]); b.box(-1.7, 5.5, 0, 1.7, 5.9, 0.8, T.gold, WHITE);
            for (let k = -1; k <= 1; k++) b.tri([k * 1.1 - 0.5, 5.9, 0.4], [k * 1.1 + 0.5, 5.9, 0.4], [k * 1.1, 6.9 - abs(k) * 0.3, 0.4], T.gold, WHITE);
        },
        bsod: b => {
            b.box(-5.2, 0.6, 0, 5.2, 6.8, 0.4, T.low, [0.35, 0.38, 0.55]);
            b.quad([-4.9, 0.9, 0.41], [4.9, 0.9, 0.41], [4.9, 6.5, 0.41], [-4.9, 6.5, 0.41], T.bsod, [1.6, 1.6, 1.6]);
            for (let k = 0; k < 9; k++) b.box(-4.6 + k * 1.05, 0, 0.1, -4.2 + k * 1.05, 0.6, 0.5, T.white, [0.1, 0.12, 0.24]);
        }
    };

    // ---------------------------------------------------------------
    // the dungeon, a mesh to a room, with the corridor out of it
    // ---------------------------------------------------------------
    function buildRoom(dun, ri) {
        const B = new Builder();
        const th = dun.def.theme, plan = planOf(dun), rm = dun.rooms[ri], lt = th.light;
        const tileOf = n => T[n] === undefined ? T.floor : T[n];
        const floorA = tileOf(th.floor[0]), floorB = tileOf(th.floor[1]), wallT = tileOf(th.wall), trimT = tileOf(th.trim);
        const tk = th.trimK || 1;   // brass, not a gold bar
        const hall = dun.corridors[ri], prevHall = ri > 0 ? dun.corridors[ri - 1] : null;
        const lamps = plan.rooms[ri].lamps.concat(hall ? plan.halls[ri] : [], prevHall ? plan.halls[ri - 1] : []);
        const base = rm.kind === 'shrine' ? 0.44 : 0.4;
        const lightAt = (x, y, z) => {
            let a = base * lt[0], g = base * lt[1], b = base * lt[2];
            for (const l of lamps) {
                const d = hypot(x - l.x, (y - l.y) * 0.8, z - l.z) / l.reach;
                if (d >= 1) continue;
                const k = (1 - d) * (1 - d) * l.k * 1.15;
                a += l.col[0] * k; g += l.col[1] * k; b += l.col[2] * k;
            }
            return [min(1.7, a), min(1.7, g), min(1.7, b)];
        };
        // ---- a stretch of wall from a to b, left to right as you look at it ----
        const wall = (ax, az, bx, bz, o) => {
            o = o || {};
            const len = hypot(bx - ax, bz - az), n = max(1, Math.ceil(len / 2 - 0.01));
            const ux = (bx - ax) / len, uz = (bz - az) / len, nx = uz * -0.3, nz = ux * 0.3;
            for (let k = 0; k < n; k++) {
                const f = k * 2, t = min(len, f + 2);
                const x0 = ax + ux * f, z0 = az + uz * f, x1 = ax + ux * t, z1 = az + uz * t;
                const L = (x, y, z, m) => times(lightAt(x + nx, y, z + nz), m);
                const band = (y0, y1, tile, m0, m1, v0, v1) => {
                    const u = tileUv(tile), du = u[2] - u[0], dv = u[3] - u[1];
                    B.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], tile, L(x0, y0, z0, m0), L(x1, y0, z1, m0), L(x1, y1, z1, m1), L(x0, y1, z0, m1),
                        [u[0], u[1] + dv * v0, u[0] + du * (t - f) / 2, u[1] + dv * v1]);
                };
                band(0, 0.4, trimT, 0.6 * tk, 0.85 * tk, 0, 0.3);
                band(0.4, 2.5, wallT, 0.75, 1, 0, 1);
                band(2.5, WH, wallT, 1, 0.75, 0, 0.95);
                const top = o.top || TALL, dark = times(th.fog, 0.8), lit = times(lightAt((x0 + x1) / 2, WH, (z0 + z1) / 2), 0.32);
                if (top > WH) B.quad([x0, WH, z0], [x1, WH, z1], [x1, top, z1], [x0, top, z0], wallT, lit, lit, dark, dark);
            }
        };
        // the four sides, less the doors
        const gap = (at, fn) => { if (at === null) { fn(rm.x0, rm.x1); return; } if (at - 2 > rm.x0) fn(rm.x0, at - 2); if (at + 2 < rm.x1) fn(at + 2, rm.x1); };
        wall(rm.x0, rm.z1, rm.x0, rm.z0);
        wall(rm.x1, rm.z0, rm.x1, rm.z1);
        gap(prevHall ? rm.entry.x : null, (a, b) => wall(a, rm.z0, b, rm.z0));
        gap(rm.exit ? rm.exit.x : null, (a, b) => wall(b, rm.z1, a, rm.z1));
        // ---- the floor, a metre at a time so the lamps show on it ----
        const near = (x, z) => { let k = 1; const e = min(x - rm.x0, rm.x1 - x, z - rm.z0, rm.z1 - z); if (e < 1) k = 0.66 + 0.34 * max(0, e); for (const b of rm.boxes) { const d = max(abs(x - b[0]) - b[2], abs(z - b[1]) - b[3]); if (d < 1) k *= 0.72 + 0.28 * max(0, d); } return k; };
        const path = (x, z) => {
            if (rm.kind !== 'fight') return false;
            const a = rm.entry.x, b = rm.exit ? rm.exit.x : a;
            if (z < rm.cz + 1 && abs(x - a) < 1) return true;
            if (z > rm.cz - 1 && abs(x - b) < 1) return true;
            return abs(z - rm.cz) < 1 && x > min(a, b) - 1 && x < max(a, b) + 1;
        };
        const slab = (x, z, y, tile, col, ao) => {
            const u = tileUv(tile), du = (u[2] - u[0]) / 2, dv = (u[3] - u[1]) / 2;
            const sx = ((x % 2) + 2) % 2, sz = ((z % 2) + 2) % 2;
            const L = (px, pz) => by(times(lightAt(px, 0, pz), ao ? ao(px, pz) : 1), col);
            B.quad([x, y, z + 1], [x + 1, y, z + 1], [x + 1, y, z], [x, y, z], tile, L(x, z + 1), L(x + 1, z + 1), L(x + 1, z), L(x, z), [u[0] + du * sx, u[1] + dv * sz, u[0] + du * (sx + 1), u[1] + dv * (sz + 1)]);
        };
        for (let z = rm.z0; z < rm.z1; z++) for (let x = rm.x0; x < rm.x1; x++) {
            const mx = x + 0.5, mz = z + 0.5;
            let tile = floorA, col = WHITE;
            const c = hypot(mx - rm.cx, mz - rm.cz);
            if (rm.kind === 'shrine') tile = c < 5 ? T.shrine : floorB;
            else if (rm.kind === 'boss') { tile = c > 13 ? floorB : floorA; if (c > 13) col = [0.75, 0.75, 0.75]; }
            else if (path(mx, mz)) { tile = floorB; col = [1.18, 1.18, 1.18]; }
            slab(x, z, 0, tile, col, near);
        }
        // ---- pillars and the low walls you can shoot over ----
        for (const b of rm.boxes) {
            const [x, z, hx, hz, h] = b, c = times(lightAt(x, 1.4, z), 1.05);
            if (h > 2) {
                B.box(x - hx, 0, z - hz, x + hx, h, z + hz, wallT, c);
                B.box(x - hx - 0.12, 0, z - hz - 0.12, x + hx + 0.12, 0.45, z + hz + 0.12, trimT, times(c, tk));
                B.box(x - hx - 0.12, h - 0.35, z - hz - 0.12, x + hx + 0.12, h, z + hz + 0.12, trimT, times(c, 0.9 * tk));
            } else {
                B.box(x - hx, 0, z - hz, x + hx, h - 0.12, z + hz, wallT, c);
                B.box(x - hx - 0.06, h - 0.12, z - hz - 0.06, x + hx + 0.06, h, z + hz + 0.06, T.hazard, c);
            }
        }
        // ---- beams overhead, above where the camera can go ----
        if (rm.kind !== 'boss') for (let z = rm.z0 + 3; z < rm.z1 - 1; z += 6) B.box(rm.x0, 4.9, z, rm.x1, 5.4, z + 0.5, trimT, times(lt, 0.34 * tk), { bottom: true });
        // ---- the lamps themselves ----
        for (const l of plan.rooms[ri].lamps) {
            if (l.style === 'wall') {
                const s = l.x < rm.cx ? 1 : -1, x = l.x;
                B.box(min(x - s * 0.35, x), 2.35, l.z - 0.08, max(x - s * 0.35, x), 2.45, l.z + 0.08, T.metal, [0.5, 0.45, 0.4]);
                B.box(x - 0.14, 2.45, l.z - 0.14, x + 0.14, 2.8, l.z + 0.14, T.white, times(l.col, 1.4));
                B.box(x - 0.18, 2.8, l.z - 0.18, x + 0.18, 2.88, l.z + 0.18, T.metal, [0.5, 0.45, 0.4]);
            } else if (l.style === 'brazier') B.frustum(3.6, 0.5, 4.05, 0.85, 8, T.metal, [0.4, 0.36, 0.34], [0.8, 0.7, 0.6], { ox: l.x, oz: l.z });
        }
        // ---- the way out: a doorway, a short tunnel ----
        const door = (x, z, s) => {
            const c = times(lightAt(x, 2, z), 1);
            const z0 = min(z, z + s * 0.5), z1 = max(z, z + s * 0.5);
            B.box(x - 2.35, DOOR_H, z0, x + 2.35, TALL, z1, wallT, times(c, 0.6), { bottom: true });
            B.box(x - 2.2, DOOR_H - 0.02, min(z - s * 0.12, z), x + 2.2, DOOR_H + 0.4, max(z - s * 0.12, z), trimT, times(c, 1.1 * tk));
            for (const q of [-1, 1]) B.box(x + (q < 0 ? -2.3 : 1.95), 0, min(z - s * 0.14, z), x + (q < 0 ? -1.95 : 2.3), DOOR_H, max(z - s * 0.14, z), trimT, times(c, 1.1 * tk));
        };
        if (rm.exit) door(rm.exit.x, rm.z1, 1);
        if (prevHall) door(rm.entry.x, rm.z0, -1);
        if (hall) {
            wall(hall.x0, hall.z1, hall.x0, hall.z0, { top: WH });
            wall(hall.x1, hall.z0, hall.x1, hall.z1, { top: WH });
            for (let z = hall.z0; z < hall.z1; z++) for (let x = hall.x0; x < hall.x1; x++) {
                slab(x, z, 0, abs(x + 0.5 - (hall.x0 + hall.x1) / 2) < 1 ? T.carpet : floorB, abs(x + 0.5 - (hall.x0 + hall.x1) / 2) < 1 ? th.rug : WHITE);
                const d = times(lightAt(x + 0.5, 4, z + 0.5), 0.5);
                B.quad([x, 4.25, z], [x + 1, 4.25, z], [x + 1, 4.25, z + 1], [x, 4.25, z + 1], trimT, times(d, tk));
            }
        }
        // ---- the clutter ----
        const set = CLUTTER[dun.def.id] || CLUTTER.bin;
        const place = (build, x, z, yaw, scale) => {
            const b = new Builder(), c = cos(yaw), s = sin(yaw), k = scale || 1;
            build(b);
            const L = times(lightAt(x + s * 0.6, 1, z + c * 0.6), 1.1);
            for (let i = 0; i < b.v.length; i += 8) {
                const px = b.v[i] * k, pz = b.v[i + 2] * k;
                B.v.push(x + px * c + pz * s, b.v[i + 1] * k, z - px * s + pz * c, b.v[i + 3], b.v[i + 4], b.v[i + 5] * L[0], b.v[i + 6] * L[1], b.v[i + 7] * L[2]);
            }
        };
        for (const p of plan.rooms[ri].props) { const list = set[p.k]; if (list) place(list[p.n % list.length], p.x, p.z, p.yaw); }
        if (rm.kind === 'boss') place(TROPHY[dun.def.id] || TROPHY.bin, rm.cx, rm.z1, PI);
        return B;
    }
    // the whole of it in one, for the check that says every dungeon has something to draw
    function buildDungeon(dun) {
        const B = new Builder();
        dun.rooms.forEach((rm, i) => { const v = buildRoom(dun, i).v; for (let k = 0; k < v.length; k++) B.v.push(v[k]); });
        return B;
    }
    function gateMesh() {
        const B = new Builder();
        B.box(-0.5, 0, -0.5, 0.5, 1, 0.5, T.gate, WHITE);
        return B;
    }
    function chestMesh(open) {
        const B = new Builder();
        B.box(-0.5, 0, -0.35, 0.5, 0.5, 0.35, T.crate, [1, 0.9, 0.75], { bottom: true });
        B.box(-0.52, 0.2, -0.37, 0.52, 0.28, 0.37, T.gold, WHITE);
        for (const x of [-0.4, 0.32]) B.box(x, 0, -0.37, x + 0.08, 0.5, 0.37, T.gold, WHITE);
        if (open) { B.box(-0.5, 0.5, -0.35, 0.5, 0.95, -0.25, T.crate, [0.9, 0.8, 0.65]); B.box(-0.4, 0.42, -0.25, 0.4, 0.52, 0.28, T.gold, [1.3, 1.2, 0.8]); }
        else { B.box(-0.5, 0.5, -0.35, 0.5, 0.7, 0.35, T.crate, [1, 0.9, 0.75]); B.box(-0.09, 0.4, 0.35, 0.09, 0.62, 0.41, T.gold, [1.3, 1.2, 0.8]); }
        return B;
    }
    function shrineMesh() {
        const B = new Builder();
        B.frustum(0, 0.9, 0.3, 0.8, 6, T.slab, [0.5, 0.7, 0.8], [0.7, 0.95, 1.1], { cap: true });
        B.frustum(0.3, 0.3, 1.1, 0.2, 6, T.slab, [0.6, 0.8, 0.9], [0.8, 1, 1.2], { cap: true });
        return B;
    }
    // what floats over it: the save icon, naturally
    function floppyMesh() {
        const B = new Builder();
        B.box(-0.5, -0.5, -0.07, 0.5, 0.5, 0.07, T.white, [0.2, 0.45, 0.95], { bottom: true });
        for (const s of [1, -1]) {
            const q = (x0, y0, x1, y1, c) => s > 0 ? B.quad([x0, y0, 0.075], [x1, y0, 0.075], [x1, y1, 0.075], [x0, y1, 0.075], T.white, c) : B.quad([x1, y0, -0.075], [x0, y0, -0.075], [x0, y1, -0.075], [x1, y1, -0.075], T.white, c);
            q(-0.36, -0.46, 0.36, 0.06, [1.2, 1.2, 1.2]); q(-0.24, 0.2, 0.28, 0.48, [0.7, 0.75, 0.85]); q(0.08, 0.24, 0.2, 0.44, [0.12, 0.2, 0.4]);
        }
        return B;
    }

    // ---------------------------------------------------------------
    // minions: a kind is a list of parts. at: where its hinge is. moves: what it does
    // ---------------------------------------------------------------
    const part = (moves, at, build) => { const b = new Builder(); build(b); return { moves, at, b }; };
    function minionParts(kind) {
        const list = [], add = (moves, at, build) => list.push(part(moves, at, build));
        const legs = (x, y, w, tile, col, foot) => { for (const s of [-1, 1]) add(s < 0 ? 'legL' : 'legR', [s * x, y, 0], b => { b.box(-w, -y, -w, w, 0, w, tile, col); b.box(-w * 1.2, -y, -w, w * 1.2, -y + 0.1, w * 1.9, T.white, foot || times(col, 0.6)); }); };
        switch (kind) {
            case 'gremlin': {
                const g = [0.5, 0.95, 0.38], d = [0.3, 0.6, 0.24];
                legs(0.14, 0.3, 0.09, T.moss, d);
                add('body', [0, 0.3, 0], b => { b.frustum(0, 0.26, 0.5, 0.33, 6, T.moss, d, g); b.quad([-0.17, 0.05, 0.31], [0.17, 0.05, 0.31], [0.17, 0.42, 0.33], [-0.17, 0.42, 0.33], T.white, [0.75, 1, 0.6]); });
                add('head', [0, 0.78, 0.06], b => {
                    b.box(-0.32, 0, -0.26, 0.32, 0.44, 0.26, T.white, g);
                    b.quad([-0.28, 0.02, 0.265], [0.28, 0.02, 0.265], [0.28, 0.42, 0.265], [-0.28, 0.42, 0.265], T.faceAngry, [0.6, 1.1, 0.45]);
                    for (const s of [-1, 1]) { const e = [[s * 0.32, 0.18, 0], [s * 0.32, 0.36, 0], [s * 0.78, 0.5, -0.08]]; b.tri(e[0], e[1], e[2], T.white, g); b.tri(e[1], e[0], e[2], T.white, [0.85, 0.5, 0.45]); }
                    for (const x of [-0.12, 0.08]) b.tri([x, 0.06, 0.27], [x + 0.06, 0.06, 0.27], [x + 0.03, -0.06, 0.29], T.white, WHITE);
                });
                for (const s of [-1, 1]) add(s < 0 ? 'armL' : 'armR', [s * 0.36, 0.72, 0], b => { b.box(-0.07, -0.42, -0.07, 0.07, 0.02, 0.07, T.moss, g); for (let k = -1; k <= 1; k++) b.tri([k * 0.06 - 0.025, -0.4, 0.04], [k * 0.06 + 0.025, -0.4, 0.04], [k * 0.07, -0.58, 0.12], T.white, [1, 1, 0.85]); });
                break;
            }
            case 'swarm': {
                add('body', [0, 0.12, 0], b => { b.frustum(0, 0.2, 0.2, 0.3, 6, T.bug, [0.6, 0.6, 0.6], WHITE, { sz: 1.35 }); b.frustum(0.2, 0.3, 0.34, 0.12, 6, T.bug, WHITE, [1.5, 1.4, 1.6], { sz: 1.35, cap: true }); });
                add('head', [0, 0.2, 0.38], b => { b.box(-0.13, -0.08, -0.05, 0.13, 0.1, 0.12, T.white, [0.25, 0.15, 0.3]); for (const s of [-1, 1]) { b.box(s * 0.08 - 0.04, 0.02, 0.12, s * 0.08 + 0.04, 0.09, 0.14, T.white, [0.8, 1.6, 0.4]); b.tri([s * 0.05, -0.06, 0.12], [s * 0.12, -0.06, 0.12], [s * 0.03, -0.08, 0.28], T.white, [0.9, 0.8, 0.6]); } });
                for (let k = -1; k <= 1; k++) for (const s of [-1, 1]) add((k + (s > 0 ? 1 : 0)) & 1 ? 'crawlA' : 'crawlB', [s * 0.24, 0.2, k * 0.2], b => { b.box(min(0, s * 0.26), -0.02, -0.025, max(0, s * 0.26), 0.04, 0.025, T.white, [0.3, 0.18, 0.36]); b.box(s * 0.24 - 0.025, -0.2, -0.025, s * 0.24 + 0.025, 0.04, 0.025, T.white, [0.22, 0.12, 0.28]); });
                break;
            }
            case 'popup': {
                // a dialog box that has had enough, and the ones that opened behind it
                const u0 = tileUv(T.dialog), u1 = tileUv(T.dialog2), uv = [u0[0], u0[1], u1[2], u0[3]];
                const win = (b, k, z) => {
                    b.box(-0.72, -0.44, -0.05 + z, 0.72, 0.46, 0.05 + z, T.low, times([0.8, 0.8, 0.82], k), { bottom: true });
                    b.quad([-0.7, -0.42, 0.055 + z], [0.7, -0.42, 0.055 + z], [0.7, 0.44, 0.055 + z], [-0.7, 0.44, 0.055 + z], T.dialog, times(WHITE, 1.1 * k), undefined, undefined, undefined, uv);
                };
                add('trailB', [0, 1, -0.44], b => win(b, 0.5, 0));
                add('trailA', [0, 1, -0.22], b => win(b, 0.75, 0));
                add('head', [0, 1, 0], b => win(b, 1, 0));
                for (const s of [-1, 1]) add(s < 0 ? 'armL' : 'armR', [s * 0.8, 0.95, 0], b => { b.box(-0.05, -0.3, -0.05, 0.05, 0, 0.05, T.white, [0.15, 0.15, 0.2]); b.box(-0.1, -0.48, -0.1, 0.1, -0.28, 0.1, T.white, [1.1, 1.1, 1.1]); });
                break;
            }
            case 'brute': {
                const c = [0.72, 0.7, 0.62], d = [0.42, 0.44, 0.56];
                legs(0.36, 0.85, 0.22, T.low, d, [0.25, 0.26, 0.34]);
                add('body', [0, 0.85, 0], b => { b.box(-0.75, 0, -0.45, 0.75, 1.15, 0.45, T.low, c); b.box(-0.5, 0.2, 0.45, 0.5, 0.95, 0.5, T.metal, [0.5, 0.5, 0.56]); for (let k = 0; k < 4; k++) b.box(-0.4, 0.28 + k * 0.16, 0.5, 0.4, 0.34 + k * 0.16, 0.53, T.white, [0.12, 0.12, 0.16]); b.box(-0.95, 0.85, -0.5, 0.95, 1.2, 0.5, T.metal, [0.55, 0.5, 0.66]); });
                add('head', [0, 2.02, 0.12], b => { b.box(-0.46, 0, -0.4, 0.46, 0.74, 0.36, T.low, [0.85, 0.82, 0.7]); b.box(-0.38, 0.08, 0.36, 0.38, 0.66, 0.38, T.white, [0.06, 0.08, 0.1]); b.quad([-0.34, 0.1, 0.39], [0.34, 0.1, 0.39], [0.34, 0.64, 0.39], [-0.34, 0.64, 0.39], T.faceAngry, [1.5, 0.45, 0.3]); });
                for (const s of [-1, 1]) add(s < 0 ? 'armL' : 'armR', [s * 1, 1.85, 0], b => { b.box(-0.2, -0.75, -0.2, 0.2, 0.12, 0.2, T.low, d); b.box(-0.34, -1.3, -0.34, 0.34, -0.7, 0.34, T.metal, [0.75, 0.6, 0.55]); for (let k = -1; k <= 1; k++) b.box(k * 0.2 - 0.06, -1.05, 0.34, k * 0.2 + 0.06, -0.9, 0.42, T.gold, WHITE); });
                break;
            }
            case 'bomber': {
                legs(0.16, 0.24, 0.07, T.white, [0.35, 0.28, 0.14]);
                add('swell', [0, 0.22, 0], b => {
                    b.box(-0.38, 0, -0.24, 0.38, 0.68, 0.24, T.zip, WHITE, { bottom: true });
                    b.box(-0.38, 0.68, -0.24, 0, 0.78, 0.24, T.zip, [1.1, 1.05, 0.9]);
                    b.box(-0.04, 0.7, -0.04, 0.04, 1, 0.04, T.white, [0.3, 0.25, 0.2]);
                    for (const s of [-1, 1]) { b.box(s * 0.19 - 0.09, 0.38, 0.24, s * 0.19 + 0.09, 0.56, 0.26, T.white, [1.2, 1.2, 1.2]); b.box(s * 0.17 - 0.04, 0.4, 0.26, s * 0.17 + 0.04, 0.5, 0.27, T.white, [0.08, 0.05, 0.05]); }
                    b.box(-0.2, 0.14, 0.24, 0.2, 0.26, 0.26, T.white, [0.25, 0.05, 0.05]); for (let k = 0; k < 4; k++) b.box(-0.18 + k * 0.1, 0.19, 0.26, -0.11 + k * 0.1, 0.26, 0.27, T.white, WHITE);
                });
                break;
            }
            case 'shield': {
                legs(0.18, 0.62, 0.13, T.cloth, [0.35, 0.3, 0.42]);
                add('body', [0, 0.62, 0], b => { b.box(-0.36, 0, -0.24, 0.36, 0.8, 0.24, T.cloth, [0.75, 0.35, 0.22]); b.box(-0.38, 0.28, -0.26, 0.38, 0.38, 0.26, T.gold, WHITE); });
                add('head', [0, 1.42, 0], b => { b.box(-0.24, 0, -0.22, 0.24, 0.42, 0.22, T.white, [0.9, 0.72, 0.55]); b.quad([-0.2, 0.02, 0.225], [0.2, 0.02, 0.225], [0.2, 0.36, 0.225], [-0.2, 0.36, 0.225], T.faceAngry, [0.95, 0.75, 0.58]); b.frustum(0.36, 0.34, 0.62, 0.16, 6, T.metal, [0.8, 0.25, 0.2], [1.2, 0.4, 0.3], { cap: true }); });
                // the wall it carries, out in front
                add('wall', [0, 0.1, 0.5], b => { b.box(-0.8, 0, -0.1, 0.8, 1.55, 0.1, T.brick, [1.5, 0.75, 0.6], { bottom: true }); b.box(-0.86, 1.55, -0.14, 0.86, 1.68, 0.14, T.slab, [1, 0.8, 0.7]); });
                break;
            }
            case 'healer': {
                add('spin', [0, 1, 0], b => { for (const s of [1, -1]) for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, q = (i + 1) / 12 * PI * 2, z = s * 0.05, A = [cos(a) * 0.52, sin(a) * 0.52, z], Q = [cos(q) * 0.52, sin(q) * 0.52, z], c = i % 3 ? [0.75, 0.85, 1.1] : [1.2, 1.3, 1.5]; if (s > 0) b.tri(A, Q, [0, 0, z * 2], T.metal, c, c, [0.4, 0.6, 1]); else b.tri(Q, A, [0, 0, z * 2], T.metal, c, c, [0.4, 0.6, 1]); } });
                add('head', [0, 1, 0.14], b => { b.box(-0.08, -0.26, 0, 0.08, 0.26, 0.06, T.white, [0.4, 1.7, 0.7]); b.box(-0.26, -0.08, 0, 0.26, 0.08, 0.06, T.white, [0.4, 1.7, 0.7]); });
                for (const s of [-1, 1]) add('orbit' + (s < 0 ? 'A' : 'B'), [0, 1, 0], b => b.box(0.7, -0.09, -0.09, 0.88, 0.09, 0.09, T.white, [0.5, 1.5, 0.8], { bottom: true }));
                break;
            }
            case 'trojan': {
                const w = [0.95, 0.7, 0.42], d = [0.62, 0.42, 0.24];
                add('body', [0, 0.45, 0], b => {
                    b.box(-0.45, 0.35, -0.8, 0.45, 1.1, 0.7, T.crate, w, { bottom: true });
                    for (const x of [-0.36, 0.22]) for (const z of [-0.7, 0.45]) b.box(x, -0.2, z, x + 0.14, 0.4, z + 0.16, T.crate, d);
                    b.box(-0.5, -0.26, -0.85, 0.5, -0.14, 0.75, T.crate, d);
                    b.box(0.45, 0.5, -0.35, 0.48, 0.95, 0.15, T.white, [0.15, 0.1, 0.08]);
                    b.box(-0.06, 0.6, -1.05, 0.06, 1.05, -0.8, T.hair, [0.5, 0.2, 0.15]);
                });
                add('head', [0, 1.35, 0.6], b => { b.box(-0.2, 0, -0.2, 0.2, 0.8, 0.2, T.crate, w); b.box(-0.22, 0.6, -0.15, 0.22, 0.98, 0.6, T.crate, w, { bottom: true }); b.box(-0.05, 0.2, -0.32, 0.05, 1.12, -0.2, T.hair, [0.7, 0.25, 0.2]); for (const s of [-1, 1]) { b.box(s * 0.23 - 0.015, 0.76, 0.18, s * 0.23 + 0.015, 0.88, 0.3, T.white, [1.6, 0.3, 0.2]); b.tri([s * 0.2, 0.98, -0.1], [s * 0.06, 0.98, -0.1], [s * 0.14, 1.2, -0.12], T.white, w); b.tri([s * 0.06, 0.98, -0.1], [s * 0.2, 0.98, -0.1], [s * 0.14, 1.2, -0.12], T.white, w); } });
                for (const x of [-0.52, 0.52]) for (const z of [-0.55, 0.5]) add('wheel', [x, 0.24, z], b => { b.box(-0.06, -0.24, -0.1, 0.06, 0.24, 0.1, T.metal, [0.5, 0.45, 0.4], { bottom: true }); b.box(-0.06, -0.1, -0.24, 0.06, 0.1, 0.24, T.metal, [0.6, 0.55, 0.5], { bottom: true }); });
                break;
            }
            case 'spooler': {
                const c = [0.92, 0.88, 0.76];
                add('body', [0, 0, 0], b => { b.box(-0.62, 0, -0.45, 0.62, 0.32, 0.45, T.low, [0.55, 0.53, 0.5]); b.box(-0.66, 0.32, -0.5, 0.66, 0.85, 0.5, T.low, c); b.box(-0.42, 0.42, 0.5, 0.42, 0.56, 0.52, T.white, [0.08, 0.08, 0.1]); b.box(0.3, 0.64, 0.5, 0.5, 0.74, 0.52, T.white, [1.7, 0.3, 0.2]); b.box(-0.5, 0.64, 0.5, 0.1, 0.76, 0.52, T.white, [0.35, 0.9, 0.5]); });
                add('head', [0, 0.85, -0.2], b => { b.box(-0.5, 0, -0.1, 0.5, 0.12, 0.45, T.low, times(c, 0.85)); b.box(-0.4, 0.05, -0.1, 0.4, 0.75, -0.02, T.white, [1.2, 1.2, 1.15]); });
                add('sheet', [0, 0.48, 0.5], b => { b.box(-0.34, -0.01, 0, 0.34, 0.01, 0.55, T.white, [1.2, 1.2, 1.15], { bottom: true }); });
                break;
            }
        }
        return list;
    }
    // how each part moves. v: { walk, go (0 to 1), wind, strike, fuse, t, id }
    function pose(moves, v) {
        const s = sin(v.walk), up = v.wind, hit = v.strike, o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, k: 1 };
        switch (moves) {
            case 'legL': o.pitch = s * 0.85 * v.go; break;
            case 'legR': o.pitch = -s * 0.85 * v.go; break;
            case 'armL': o.pitch = -s * 0.7 * v.go - up * 2.5 - hit * 1.1; o.roll = -0.12; break;
            case 'armR': o.pitch = s * 0.7 * v.go - up * 2.5 - hit * 1.1; o.roll = 0.12; break;
            case 'body': o.pitch = -up * 0.16 + hit * 0.22; o.y = abs(s) * 0.03 * v.go; break;
            case 'head': o.pitch = -up * 0.3 + hit * 0.35; o.yaw = sin(v.t * 1.3 + v.id) * 0.14 * (1 - up); o.y = abs(s) * 0.05 * v.go; o.roll = s * 0.06 * v.go; break;
            case 'crawlA': o.yaw = sin(v.walk * 1.6) * 0.5 * v.go; break;
            case 'crawlB': o.yaw = -sin(v.walk * 1.6) * 0.5 * v.go; break;
            case 'trailA': o.x = sin(v.t * 2 + v.id) * 0.14; o.y = 0.1 + cos(v.t * 1.7 + v.id) * 0.06; break;
            case 'trailB': o.x = -sin(v.t * 1.6 + v.id) * 0.24; o.y = 0.22 + cos(v.t * 1.4 + v.id) * 0.08; break;
            case 'swell': o.k = 1 + v.fuse * 0.45 + (v.fuse ? sin(v.t * 40) * 0.05 : 0); o.roll = s * 0.12 * v.go; break;
            case 'wall': o.z = up * -0.25 + hit * 0.5; o.pitch = -up * 0.2 + hit * 0.2; break;
            case 'spin': o.roll = v.t * 5; break;
            case 'orbitA': o.yaw = v.t * 2.6; break;
            case 'orbitB': o.yaw = v.t * 2.6 + PI; break;
            case 'wheel': o.pitch = v.walk * 1.3; break;
            case 'sheet': o.z = -0.5 + up * 0.5; break;
        }
        return o;
    }
    function flat(parts) {
        const B = new Builder();
        for (const p of parts) for (let i = 0; i < p.b.v.length; i += 8) B.v.push(p.b.v[i] + p.at[0], p.b.v[i + 1] + p.at[1], p.b.v[i + 2] + p.at[2], p.b.v[i + 3], p.b.v[i + 4], p.b.v[i + 5], p.b.v[i + 6], p.b.v[i + 7]);
        return B;
    }
    const minionMesh = kind => flat(minionParts(kind));

    // ---------------------------------------------------------------
    // the bosses
    // ---------------------------------------------------------------
    // a bent wire: a ring of n sides carried along a line of points in the xy plane
    function wire(B, pts, r, n, tile, col) {
        const rings = pts.map((p, i) => {
            const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, out = [];
            for (let k = 0; k < n; k++) { const q = k / n * PI * 2; out.push({ p: [p[0] + nx * cos(q) * r, p[1] + ny * cos(q) * r, sin(q) * r], l: 0.62 + 0.38 * max(0, sin(q)) + 0.14 * cos(q) * ny }); }
            return out;
        });
        for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
            const a = rings[i][k], b = rings[i + 1][k], c = rings[i + 1][(k + 1) % n], d = rings[i][(k + 1) % n];
            B.quad(a.p, b.p, c.p, d.p, tile, times(col, a.l), times(col, b.l), times(col, c.l), times(col, d.l));
        }
    }
    function bossParts(kind) {
        const list = [], add = (moves, at, build) => list.push(part(moves, at, build));
        if (kind === 'clippy') {
            add('body', [0, 0.45, 0], b => {
                const pts = [], arc = (cx, cy, r, a0, a1) => { for (let k = 0; k <= 7; k++) { const a = a0 + (a1 - a0) * k / 7; pts.push([cx + cos(a) * r, cy + sin(a) * r]); } };
                pts.push([0.35, 2.6]); arc(0, 1.2, 0.35, 0, -PI); arc(0.25, 3.2, 0.6, PI, 0); arc(0, 0.75, 0.85, 0, -PI); pts.push([-0.85, 2], [-0.85, 3.1]);
                wire(b, pts, 0.15, 6, T.metal, [1.05, 1.1, 1.3]);
            });
            for (const s of [-1, 1]) {
                add(s < 0 ? 'eyeL' : 'eyeR', [s * 0.46 + 0.02, 3.45, 0.24], b => { b.quad([-0.38, -0.42, 0], [0.38, -0.42, 0], [0.38, 0.42, 0], [-0.38, 0.42, 0], T.eye, [1.25, 1.25, 1.25]); });
                add(s < 0 ? 'pupilL' : 'pupilR', [s * 0.46 + 0.02, 3.42, 0.27], b => b.box(-0.12, -0.14, 0, 0.12, 0.14, 0.02, T.white, [0.05, 0.05, 0.09]));
                add(s < 0 ? 'browL' : 'browR', [s * 0.48 + 0.02, 3.98, 0.28], b => b.box(-0.4, -0.07, -0.04, 0.4, 0.07, 0.06, T.white, [0.12, 0.1, 0.12]));
            }
            // the sheet of paper it came with
            add('paper', [0, 0.12, 0], b => { b.box(-1.5, 0, -1.2, 1.5, 0.05, 1.2, T.white, [1, 0.97, 0.72], { bottom: true }); for (let k = 0; k < 5; k++) b.box(-1.2, 0.05, -0.9 + k * 0.4, 1.2, 0.06, -0.84 + k * 0.4, T.white, [0.5, 0.6, 0.95]); });
        } else if (kind === 'troll') {
            const g = [1, 1, 0.94], purple = [0.62, 0.24, 0.7];
            for (const s of [-1, 1]) add(s < 0 ? 'legL' : 'legR', [s * 0.5, 1.1, 0], b => { b.box(-0.34, -1.1, -0.36, 0.34, 0, 0.36, T.cloth, [0.4, 0.2, 0.45]); b.box(-0.4, -1.1, -0.4, 0.4, -0.8, 0.62, T.white, times(g, 0.75)); });
            add('body', [0, 1.1, 0], b => {
                b.box(-1.25, 0, -0.75, 1.25, 1.5, 0.75, T.cloth, purple); b.box(-1.3, 0.18, -0.8, 1.3, 0.42, 0.8, T.gold, WHITE); b.box(-0.3, 0.1, 0.8, 0.3, 0.5, 0.9, T.gold, [1.3, 1.2, 0.8]);
                b.box(-1.6, 1.3, -0.85, 1.6, 1.85, 0.85, T.cloud, [1.3, 1.25, 1.2]); for (let k = 0; k < 6; k++) b.box(-1.4 + k * 0.52, 1.35, 0.85, -1.28 + k * 0.52, 1.55, 0.88, T.white, [0.1, 0.1, 0.1]);
            });
            add('cape', [0, 2.7, -0.8], b => { b.quad([1.4, 0, 0], [-1.4, 0, 0], [-1.9, -2.6, -0.5], [1.9, -2.6, -0.5], T.cloth, [0.85, 0.12, 0.2], undefined, [0.45, 0.05, 0.1], [0.45, 0.05, 0.1]); b.quad([-1.4, 0, 0], [1.4, 0, 0], [1.9, -2.6, -0.5], [-1.9, -2.6, -0.5], T.cloth, [0.5, 0.06, 0.12]); });
            for (const s of [-1, 1]) add(s < 0 ? 'armL' : 'armR', [s * 1.62, 2.65, 0], b => { b.box(-0.32, -1.15, -0.32, 0.32, 0.15, 0.32, T.cloth, purple); b.box(-0.38, -1.3, -0.38, 0.38, -1.1, 0.38, T.gold, WHITE); b.box(-0.46, -2, -0.46, 0.46, -1.28, 0.46, T.white, g, { bottom: true }); for (let k = -1; k <= 1; k++) b.box(k * 0.29 - 0.02, -1.95, 0.46, k * 0.29 + 0.02, -1.5, 0.48, T.white, [0.2, 0.2, 0.2]); });
            add('head', [0, 2.9, 0.15], b => {
                // the face: the site's own troll, on a head
                const u0 = tileUv(T.troll), u1 = tileUv(T.troll + 9), uv = [u0[0], u0[1], u1[2], u1[3]];
                b.box(-1.05, 0.2, -0.75, 1.05, 2.05, 0.2, T.white, times(g, 0.92), { bottom: true });
                b.quad([-1.35, 0, 0.3], [1.35, 0, 0.3], [1.35, 2.4, 0.3], [-1.35, 2.4, 0.3], T.troll, [1.15, 1.15, 1.15], undefined, undefined, undefined, uv);
                const gold = [1.2, 1.05, 0.55];
                b.frustum(2.05, 0.9, 2.45, 0.98, 8, T.gold, gold, gold, { oz: -0.25 });
                for (let i = 0; i < 6; i++) {
                    const a = i / 6 * PI * 2, q = d => [sin(a + d) * 0.98, 2.45, cos(a + d) * 0.98 - 0.25], tip = [sin(a) * 1.05, 3.05, cos(a) * 1.05 - 0.25];
                    b.tri(q(-0.4), q(0.4), tip, T.gold, gold); b.tri(q(0.4), q(-0.4), tip, T.gold, times(gold, 0.6));
                    b.box(sin(a) * 1 - 0.08, 2.2, cos(a) * 1 - 0.33, sin(a) * 1 + 0.08, 2.36, cos(a) * 1 - 0.17, T.white, i % 2 ? [1.6, 0.2, 0.3] : [0.3, 0.6, 1.6]);
                }
            });
        } else {
            // the blue screen: a monitor the size of a house, and what it has pulled out of the wall
            add('body', [0, 0, 0], b => {
                b.frustum(0, 1.5, 0.35, 1.2, 8, T.low, [0.5, 0.5, 0.58], [0.8, 0.8, 0.88], { cap: true });
                b.box(-0.45, 0.3, -0.4, 0.45, 1.3, 0.3, T.low, [0.6, 0.6, 0.68]);
            });
            add('head', [0, 1.2, 0], b => {
                b.box(-2.4, 0, -0.5, 2.4, 4.1, 0.35, T.low, [0.86, 0.85, 0.8], { bottom: true });
                b.box(-1.7, 0.5, -1.3, 1.7, 3.4, -0.5, T.low, [0.6, 0.6, 0.58], { bottom: true });
                b.box(-2.15, 0.35, 0.35, 2.15, 3.85, 0.38, T.white, [0.02, 0.02, 0.1]);
                b.quad([-2.08, 0.42, 0.39], [2.08, 0.42, 0.39], [2.08, 3.78, 0.39], [-2.08, 3.78, 0.39], T.bsod, [1.5, 1.5, 1.6]);
                b.box(1.5, 0.1, 0.35, 1.7, 0.24, 0.4, T.white, [1.8, 0.4, 0.2]);
            });
            for (const s of [-1, 1]) add(s < 0 ? 'armL' : 'armR', [s * 2.5, 3.2, 0], b => { for (let k = 0; k < 5; k++) b.box(-0.13 + s * k * 0.06, -0.5 - k * 0.48, -0.13, 0.13 + s * k * 0.06, -0.04 - k * 0.48, 0.13, T.white, k % 2 ? [0.12, 0.14, 0.24] : [0.2, 0.24, 0.4]); b.box(s * 0.3 - 0.42, -3, -0.3, s * 0.3 + 0.42, -2.4, 0.3, T.white, [1.2, 1.2, 1.25], { bottom: true }); b.box(s * 0.3 - 0.1, -3.4, -0.12, s * 0.3 + 0.1, -2.9, 0.12, T.white, [1.2, 1.2, 1.25], { bottom: true }); });
            const u0 = tileUv(T.dialog), u1 = tileUv(T.dialog2), uv = [u0[0], u0[1], u1[2], u0[3]];
            for (let k = 0; k < 4; k++) add('halo' + k, [0, 3.2, 0], b => { b.box(-0.7, -0.42, 3.35, 0.7, 0.42, 3.41, T.low, [0.7, 0.7, 0.74], { bottom: true }); b.quad([-0.68, -0.4, 3.42], [0.68, -0.4, 3.42], [0.68, 0.4, 3.42], [-0.68, 0.4, 3.42], T.dialog, [1.2, 1.2, 1.2], undefined, undefined, undefined, uv); });
        }
        return list;
    }
    const bossMesh = kind => flat(bossParts(kind));
    // v: { t, walk, go, atk (the attack's kind), u (0 to 1 through its wind up), hit (just let go), phase }
    function bossPose(moves, v) {
        const o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, k: 1 }, s = sin(v.walk), u = v.u, slam = v.atk === 'slam' ? u : 0, aim = v.atk === 'lane' || v.atk === 'volley' ? u : 0;
        const wild = v.atk === 'spiral' || v.atk === 'summon' || v.atk === 'rain' ? u : 0;
        switch (moves) {
            case 'legL': o.pitch = s * 0.6 * v.go; break;
            case 'legR': o.pitch = -s * 0.6 * v.go; break;
            case 'armL': o.pitch = -s * 0.45 * v.go - slam * 2.9 - wild * 2.6 + v.hit * 0.5; o.roll = -0.1 - wild * 0.5 - sin(v.t * 1.4) * 0.04; break;
            case 'armR': o.pitch = s * 0.45 * v.go - slam * 2.9 - wild * 2.6 - aim * 1.6 + v.hit * 0.5; o.roll = 0.1 + wild * 0.5 + sin(v.t * 1.4) * 0.04; break;
            case 'cape': o.pitch = 0.1 + v.go * 0.25 + sin(v.t * 2) * 0.05; break;
            case 'body': o.pitch = -slam * 0.12 + v.hit * 0.15; break;
            case 'head': o.pitch = -slam * 0.14 - wild * 0.12 + v.hit * 0.18; o.roll = sin(v.t * 0.9) * 0.04 + (v.phase > 1 ? sin(v.t * 23) * 0.015 : 0); break;
            case 'pupilL': case 'pupilR': o.x = sin(v.t * 0.8) * 0.12; o.y = slam * 0.14 - 0.04; break;
            case 'browL': o.roll = -0.2 - 0.22 * v.phase - max(slam, aim) * 0.3; o.y = -0.05 * v.phase + sin(v.t * 1.1) * 0.03; break;
            case 'browR': o.roll = 0.2 + 0.22 * v.phase + max(slam, aim) * 0.3; o.y = -0.05 * v.phase + sin(v.t * 1.1) * 0.03; break;
            case 'paper': o.yaw = sin(v.t * 0.5) * 0.1; o.y = sin(v.t * 2) * 0.03; break;
            case 'halo0': case 'halo1': case 'halo2': case 'halo3': o.yaw = v.t * (0.5 + v.phase * 0.25) + +moves[4] * PI / 2; o.y = sin(v.t * 1.3 + +moves[4]) * 0.7; break;
        }
        return o;
    }
    const BOSS_SIZE = { clippy: 1.22, troll: 1.06, bsod: 1.04 };

    // a small solid cube for each kind, to come apart into
    const BIT_COL = { gremlin: [0.5, 1, 0.38], swarm: [0.6, 0.4, 0.8], popup: [0.8, 0.8, 0.85], brute: [0.7, 0.68, 0.6], bomber: [1, 0.85, 0.4], shield: [0.9, 0.42, 0.3], healer: [0.7, 0.85, 1.2], trojan: [0.95, 0.7, 0.42], spooler: [1.1, 1.08, 1], boss: [1, 0.95, 0.8] };

    // ===============================================================
    // the renderer
    // ===============================================================
    function create(canvas, opts) {
        const R = P.core(canvas, Object.assign({ tag: 'dungeonz', paint: paintTiles }, opts || {}));
        if (!R) return null;
        const meshes = {};
        const up = parts => parts.map(p => ({ moves: p.moves, at: p.at, mesh: R.upload(p.b) }));
        let dungeonFor = null;
        function ensure(dun) {
            if (dungeonFor !== dun) {
                (meshes.rooms || []).forEach(m => { if (m) R.gl.deleteBuffer(m.buf); });
                meshes.rooms = dun.rooms.map(() => null);
                if (meshes.sky) R.gl.deleteBuffer(meshes.sky.buf);
                meshes.sky = R.upload(P.skyCan(new Builder(), dun.def.theme, { tile: T.white }));
                meshes.gateUp = dun.gates.map(() => null);
                dungeonFor = dun;
            }
            if (!meshes.gate) {
                meshes.gate = R.upload(gateMesh());
                meshes.chest = R.upload(chestMesh(false));
                meshes.chestOpen = R.upload(chestMesh(true));
                meshes.shrine = R.upload(shrineMesh());
                meshes.floppy = R.upload(floppyMesh());
                meshes.minion = {};
                D.MINION_KINDS.forEach(k => { meshes.minion[k] = up(minionParts(k)); });
                meshes.boss = { clippy: up(bossParts('clippy')), troll: up(bossParts('troll')), bsod: up(bossParts('bsod')) };
                const ice = new Builder(); ice.box(-0.5, 0, -0.5, 0.5, 1, 0.5, T.ice, WHITE);
                meshes.ice = R.upload(ice);
                meshes.bit = {};
                for (const k in BIT_COL) { const b = new Builder(); b.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, T.white, BIT_COL[k], { bottom: true }); meshes.bit[k] = R.upload(b); }
                const crown = new Builder(), gold = [1.3, 1.1, 0.5];
                crown.frustum(0, 0.3, 0.16, 0.33, 6, T.gold, gold, gold);
                for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2, q = d => [sin(a + d) * 0.33, 0.16, cos(a + d) * 0.33]; crown.tri(q(-0.4), q(0.4), [sin(a) * 0.35, 0.42, cos(a) * 0.35], T.gold, gold); crown.tri(q(0.4), q(-0.4), [sin(a) * 0.35, 0.42, cos(a) * 0.35], T.gold, times(gold, 0.6)); }
                meshes.crown = R.upload(crown);
            }
            return meshes;
        }
        // a room is only built when it is about to be seen, one a frame, so a run starts at once
        function room(dun, i, now) {
            if (!meshes.rooms[i]) { if (now.left <= 0 && !now.must) return null; now.left--; meshes.rooms[i] = R.upload(buildRoom(dun, i)); }
            return meshes.rooms[i];
        }
        const tmp = new Float32Array(16);
        function rig(list, root, posed, v) {
            for (const p of list) {
                const o = posed(p.moves, v);
                R.draw(p.mesh, M4.mul(root, M4.trs(p.at[0] + o.x, p.at[1] + o.y, p.at[2] + o.z, o.yaw, o.pitch, o.roll, o.k), tmp));
            }
        }
        const still = { walk: 0, go: 0, wind: 0, strike: 0, fuse: 0, id: 0 };
        // view: { dun, s, cam, fov, fog, tint, heroes (wizard views), minions, boss, bits, t, dt, glow, guide }
        R.frame = function (view) {
            const dun = view.dun, s = view.s, M = ensure(dun), th = dun.def.theme;
            const cam = view.cam;
            R.begin({ cam, fov: view.fov || 1.12, fog: view.fog || [th.near, th.far], fogColor: view.fogColor || th.fog, tint: view.tint, far: 120 });
            R.skyOn();
            R.draw(M.sky, M4.trs(cam.x, -4, cam.z));
            R.skyOff();
            const reach = th.far + 6;
            const now = { left: 1, must: false };
            dun.rooms.forEach((rm, i) => {
                const end = dun.corridors[i] ? dun.corridors[i].z1 : rm.z1;
                if (rm.z0 - cam.z > reach || cam.z - end > reach) return;
                now.must = cam.z > rm.z0 - 12 && cam.z < end + 12;
                const m = room(dun, i, now);
                if (m) R.draw(m, R.IDENT);
            });
            const far = (x, z) => abs(z - cam.z) > reach || abs(x - cam.x) > reach;
            const close = (x, z, r) => hypot(x - cam.x, z - cam.z) < r;
            // gates go down into the floor when they open
            const ease = min(1, (view.dt || 0) * 5);
            dun.gates.forEach((q, k) => {
                const want = s.gateOpen[k] ? 0 : 1;
                M.gateUp[k] = M.gateUp[k] === null ? want : M.gateUp[k] + (want - M.gateUp[k]) * ease;
                if (M.gateUp[k] < 0.02 || far(q.x0, q.z0)) return;
                R.draw(M.gate, M4.trs((q.x0 + q.x1) / 2, (M.gateUp[k] - 1) * DOOR_H, (q.z0 + q.z1) / 2, 0, 0, 0, q.x1 - q.x0, DOOR_H, 0.3));
            });
            dun.chests.forEach((c, k) => { if (!far(c.x, c.z) && !close(c.x, c.z, 1.7)) R.draw(s.chestOpen[k] ? M.chestOpen : M.chest, M4.trs(c.x, 0, c.z, PI + 0.25)); });
            R.cull(false);
            dun.rooms.forEach(rm => {
                if (rm.kind !== 'shrine' || far(rm.cx, rm.cz) || close(rm.cx, rm.cz, 1.5)) return;
                R.draw(M.shrine, M4.trs(rm.cx, 0, rm.cz));
                R.draw(M.floppy, M4.trs(rm.cx, 1.95 + sin(view.t * 2) * 0.12, rm.cz, view.t * 0.9));
            });
            // ice walls
            for (const w of s.walls) R.draw(M.ice, M4.trs(w.x, 0, w.z, -w.ang + PI, 0, 0, w.hw * 2, 1.15, 1));   // low enough to see the fight over
            // minions
            for (const m of view.minions) {
                const parts = M.minion[m.kind];
                if (!parts || close(m.x, m.z, 0.5 + m.r * 1.2)) continue;
                const v = m.v || still;
                v.t = view.t;
                R.add(m.flash, m.flash * 0.6, m.flash * 0.5);
                if (m.tint) R.tint(m.tint);
                const root = M4.trs(m.x, m.y, m.z, P.modelYaw(m.yaw), m.lean || 0, m.roll || 0, m.scale);
                rig(parts, root, pose, v);
                if (m.tint) R.tint();
                if (m.captain) { R.add(0); R.draw(M.crown, M4.trs(m.x, m.y + (D.MINIONS[m.kind].h + 0.1) * m.scale, m.z, view.t, 0, 0, m.scale * 1.1)); }
            }
            R.add(0);
            const b = view.boss;
            if (b) {
                R.add(b.flash, b.flash * 0.6, b.flash * 0.6);
                if (b.safe) R.add(0.2, 0.2, 0.5);
                const k = (b.scale || 1) * (BOSS_SIZE[b.look] || 1);
                const root = M4.trs(b.x, b.y, b.z, P.modelYaw(b.yaw), b.lean || 0, b.roll || 0, k * (b.wide || 1), k * (b.tall || 1), k * (b.wide || 1));
                rig(M.boss[b.look] || M.boss.clippy, root, bossPose, b.v || { t: view.t, walk: 0, go: 0, atk: null, u: 0, hit: 0, phase: 0 });
                R.add(0);
            }
            // what is left of things
            for (const q of view.bits || []) R.draw(M.bit[q.kind] || M.bit.gremlin, M4.trs(q.x, q.y, q.z, q.a, q.a * 1.3, 0, q.size * min(1, q.t * 2)));
            R.cull(true);
            const shadows = [];
            for (const w of view.heroes) if (!w.hidden) shadows.push({ x: w.x, y: 0.02, z: w.z, r: 0.75 });
            for (const m of view.minions) shadows.push({ x: m.x, y: 0.02, z: m.z, r: m.r * 1.7 });
            if (b) shadows.push({ x: b.x, y: 0.02, z: b.z, r: b.r * 1.7 });
            R.shadows(shadows);
            R.wizards(view.heroes, view.t);
            R.glow(g => { decor(g, view, far); if (view.glow) view.glow(g); });
            R.cull(true);
        };
        // the light that comes off the dungeon itself: lamps, gates, the shrine, dust
        function decor(b, view, far) {
            const dun = view.dun, s = view.s, t = view.t, cam = view.cam, plan = planOf(dun), th = dun.def.theme;
            const lamp = l => {
                if (!l.size || far(l.x, l.z)) return;
                const f = 0.86 + sin(t * 9 + l.x * 3 + l.z) * 0.07 + sin(t * 23 + l.z) * 0.04;
                if (l.style === 'brazier') {
                    for (let k = 0; k < 3; k++) { const u = (t * 1.3 + k / 3 + l.x) % 1; b.sprite(l.x + sin(t * 3 + k * 2) * 0.15, 4.1 + u * 1.3, l.z, 0.75 * (1 - u * 0.7), T.fire, times(l.col, (1 - u) * 0.9), 0); }
                    b.sprite(l.x, 4.3, l.z, 1.7 * f, T.glow, times(l.col, 0.4), 0);
                } else { b.sprite(l.x, 2.62, l.z, 0.95 * f, T.glow, times(l.col, 0.5), 0); b.sprite(l.x, 2.62, l.z, 0.2, T.glow, [0.9, 0.9, 0.9], 0); }
            };
            plan.rooms.forEach((pr, i) => {
                const rm = dun.rooms[i];
                if (abs(rm.cz - cam.z) > 46) return;
                pr.lamps.forEach(lamp);
                if (rm.kind === 'shrine') {
                    const live = s.shrine && s.shrine.room === i && !s.shrine.done, k = live ? 1 : 0.45;
                    b.disc(rm.cx, 0.05, rm.cz, 4.6, T.ring, times([0.3, 1, 1], k), t * 0.3);
                    b.disc(rm.cx, 0.06, rm.cz, 3.1, T.sigil, times([0.2, 0.7, 0.8], k), -t * 0.2);
                    b.streak(rm.cx, 0.2, rm.cz, rm.cx, 7, rm.cz, 0.9, T.beam, times([0.12, 0.45, 0.5], k));
                    if (live) for (let q = 0; q < 10; q++) { const u = (t * 0.35 + q / 10) % 1, a = q * 2.4 + t * 0.6; b.sprite(rm.cx + sin(a) * (3.6 - u * 2), u * 4, rm.cz + cos(a) * (3.6 - u * 2), 0.12, T.star, times([0.5, 1, 1], 1 - u), a); }
                }
            });
            // over a door: red while it is shut, green once it is not
            dun.gates.forEach((q, k) => {
                if (q.door || far(q.x0, q.z0)) return;
                const x = (q.x0 + q.x1) / 2, open = s.gateOpen[k], next = open && dun.rooms[q.room].i === s.frontier - 1;
                const c = open ? [0.15, 0.9, 0.35] : [0.95, 0.2, 0.12], y = DOOR_H + 0.2;
                for (const d of [-1.2, 0, 1.2]) { b.sprite(x + d, y, q.z0 - 0.18, 0.13, T.glow, [1, 1, 1], 0); b.sprite(x + d, y, q.z0 - 0.18, 0.42, T.glow, times(c, 0.8), 0); }
                if (next) for (let j = 0; j < 4; j++) { const u = (t * 0.7 + j / 4) % 1; b.disc(x, 0.07, q.z0 - 5 + u * 6, 0.5, T.flare, times([0.2, 1, 0.5], sin(u * PI)), 0); }
            });
            dun.chests.forEach((c, k) => { if (s.chestOpen[k] || far(c.x, c.z)) return; const live = s.cleared[c.room]; b.sprite(c.x, 0.75, c.z, live ? 1 + sin(t * 4) * 0.12 : 0.5, T.glow, live ? [0.7, 0.55, 0.15] : [0.2, 0.16, 0.06], 0); if (live) b.streak(c.x, 0.4, c.z, c.x, 5, c.z, 0.35, T.beam, [0.5, 0.4, 0.12]); });
            // dust, or whatever is in the air here, in a box that follows you round
            for (let k = 0; k < 26; k++) {
                const wrap = (v, c, n) => c + (((v - c) % n) + n * 1.5) % n - n / 2;
                const x = wrap(k * 7.31 + sin(t * 0.3 + k) * 0.8, cam.x, 18), z = wrap(k * 11.7 + cos(t * 0.25 + k * 2) * 0.8, cam.z, 18), y = (k * 1.37 + t * (th.rise || 0.15)) % 4.4;
                b.sprite(x, y, z, 0.035 + (k % 3) * 0.012, T.glow, times(th.accent, 0.55), 0);
            }
            // healers' crosses, firewalls' flames: light that belongs to a body
            for (const m of view.minions) {
                if (m.kind === 'shield') for (let j = -1; j <= 1; j++) { const u = (t * 2 + j * 0.37 + m.v.id) % 1, sx = sin(m.yaw), sz = -cos(m.yaw), k = m.scale; b.sprite(m.x + (sx * 0.5 - sz * j * 0.5) * k, (1.75 + u * 0.5) * k, m.z + (sz * 0.5 + sx * j * 0.5) * k, 0.3 * (1 - u * 0.6) * k, T.fire, [0.9 * (1 - u), 0.35 * (1 - u), 0.08], 0); }
                if (m.kind === 'bomber') b.sprite(m.x, (1.28 + (m.v.fuse || 0) * 0.3) * m.scale, m.z, 0.16 + (m.v.fuse || 0) * 0.5, T.star, [1, 0.75, 0.3], t * 9);
                if (m.kind === 'healer') b.sprite(m.x, 1, m.z, 0.95, T.halo, [0.12, 0.5, 0.25], t);
                if (m.glow) b.disc(m.x, 0.06, m.z, m.r * 2.4, T.ring, m.glow, t * 1.5);
            }
        }
        return R;
    }

    window.DZ_GL = { create, TILE: T, minionMesh, bossMesh, buildDungeon, BOSS_SIZE };
})();

// ===================================================================
// WIZARDZ 98 — the renderer, pretending to be 1995
//
// What makes it look like a PlayStation lives in games/ps1/ps1-gl.js, which this
// game shares with dungeonz 98: the shaders and why they are like that, the texture
// page, the wizards, the batch of glowing things, the height map mesher. What is here
// is the arena, the things on its floor, and the order a frame goes in.
// ===================================================================
(function () {
    'use strict';

    const D = window.WZ;
    const S = window.WZ_SIM;
    const P = window.PS1_GL;
    const { M4, tileUv, Builder } = P;
    const { sin, cos, hypot, max, min, abs, floor, round, ceil, PI } = Math;
    const FOG_COLOR = P.FOG_COLOR;
    const TILE = Object.assign({}, P.TILE, {
        task: 44, tray: 45, banner: 46, frieze: 47,
        pane: 50, ribs: 51, recycle: 52, paper: 53, rack: 54, metal: 55,
        prog: 56, prog2: 57, fire: 58, ivy: 59, wood: 60, stars: 61, sky: 62, sky2: 63,
        // the page is full, so minesweeper paints its own over ones it does not use
        cell: 47, n1: 50, n2: 51, n3: 52, n4: 53, open: 54, smile: 59
    });
    const WHITE = [1, 1, 1];
    const WALL_H = 9;

    // ---------------------------------------------------------------
    // a few tiles of our own, on the shared page's empty squares
    // ---------------------------------------------------------------
    function paintTiles(k) {
        const { c, at, fill, speckle, clip, sprite, rnd, CELL } = k;
        // the low walls are taskbars. This is the end with the button on it
        const bevel = (g, x, y, w, h) => {
            g.fillStyle = '#c0c0c0'; g.fillRect(x, y, w, h);
            g.fillStyle = '#fff'; g.fillRect(x, y, w, 2); g.fillRect(x, y, 2, h);
            g.fillStyle = '#4a4a4a'; g.fillRect(x, y + h - 2, w, 2); g.fillRect(x + w - 2, y, 2, h);
        };
        fill(TILE.task, '#b4b4b4');
        clip(TILE.task, g => {
            g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, CELL, 3);
            bevel(g, 5, 12, 54, 40);
            [['#e04848', 11, 22], ['#30b050', 19, 22], ['#3a6ee8', 11, 31], ['#f0c020', 19, 31]].forEach(q => { g.fillStyle = q[0]; g.fillRect(q[1], q[2], 7, 8); });
            g.fillStyle = '#000'; g.font = 'bold 12px sans-serif'; g.fillText('start', 28, 36);
        });
        // and this is the end with the time on it
        fill(TILE.tray, '#b4b4b4');
        clip(TILE.tray, g => {
            g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, CELL, 3);
            g.fillStyle = '#5a5a5a'; g.fillRect(6, 14, 52, 36); g.fillStyle = '#c8c8c8'; g.fillRect(8, 16, 50, 34);
            g.fillStyle = '#000'; g.font = 'bold 14px sans-serif'; g.fillText('19:98', 13, 38);
        });
        // a banner: white cloth, so the colour is the corner's, and a star nobody voted for
        fill(TILE.banner, '#ffffff');
        speckle(TILE.banner, 260, ['#e4e4e4', '#f4f4f4']);
        clip(TILE.banner, g => {
            g.fillStyle = '#ffe9a0'; g.fillRect(0, 0, 4, CELL); g.fillRect(60, 0, 4, CELL);
            g.fillStyle = '#00000050'; g.beginPath(); g.arc(32, 26, 17, 0, 7); g.fill();
            g.strokeStyle = '#ffe9a0'; g.lineWidth = 3; g.beginPath();
            for (let i = 0; i <= 5; i++) { const a = -PI / 2 + i * 4 * PI / 5, x = 32 + cos(a) * 15, y = 26 + sin(a) * 15; i ? g.lineTo(x, y) : g.moveTo(x, y); }
            g.stroke();
            g.fillStyle = '#ffe9a0'; g.fillRect(12, 50, 40, 3);
        });
        // the top of the temple wall: a meander, which is a greek word for a maze that gave up
        fill(TILE.frieze, '#6a5f7e');
        speckle(TILE.frieze, 160, ['#00000022', '#ffffff10']);
        clip(TILE.frieze, g => {
            g.fillStyle = '#008080'; g.fillRect(0, 8, CELL, 32);
            g.fillStyle = '#ffe9a0'; g.fillRect(0, 6, CELL, 2); g.fillRect(0, 40, CELL, 2);
            for (let x = 0; x < CELL; x += 32) { g.fillRect(x + 4, 13, 22, 3); g.fillRect(x + 4, 13, 3, 21); g.fillRect(x + 4, 31, 15, 3); g.fillRect(x + 16, 22, 3, 12); g.fillRect(x + 11, 22, 8, 3); g.fillRect(x + 26, 13, 3, 21); g.fillRect(x + 26, 31, 8, 3); }
            g.fillStyle = '#00000050'; g.fillRect(0, 52, CELL, 2); g.fillStyle = '#ffffff20'; g.fillRect(0, 54, CELL, 1);
        });
        // stained glass, in the four colours there were
        fill(TILE.pane, '#1a1426');
        clip(TILE.pane, g => {
            g.beginPath(); g.moveTo(8, 64); g.lineTo(8, 26); g.quadraticCurveTo(10, 6, 32, 2); g.quadraticCurveTo(54, 6, 56, 26); g.lineTo(56, 64); g.closePath(); g.clip();
            const cols = [['#ff6a5a', '#5fe08a'], ['#5a9aff', '#ffd84a']];
            for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = cols[y][x]; g.fillRect(x * 32, y * 32, 32, 32); }
            for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#ffffff38' : '#00000026'; g.fillRect(floor(rnd() * 8) * 8, floor(rnd() * 8) * 8, 8, 8); }
            g.fillStyle = '#1a1426'; for (let i = 0; i < 5; i++) { g.fillRect(i * 16 - 1, 0, 2, CELL); g.fillRect(0, i * 16 - 1, CELL, 2); }
            g.fillRect(30, 0, 4, CELL);
        });
        // the inside of a bin
        fill(TILE.ribs, '#8a8078');
        clip(TILE.ribs, g => {
            for (let x = 0; x < CELL; x += 16) {
                g.fillStyle = '#b4a89a'; g.fillRect(x, 0, 4, CELL);
                g.fillStyle = '#9c9084'; g.fillRect(x + 4, 0, 4, CELL);
                g.fillStyle = '#5c544e'; g.fillRect(x + 11, 0, 5, CELL);
            }
            g.fillStyle = '#4c4640'; g.fillRect(0, 0, CELL, 3); g.fillStyle = '#c8bcae'; g.fillRect(0, 3, CELL, 2);
        });
        speckle(TILE.ribs, 150, ['#8a5a30', '#6d4424', '#a06a3a']);
        fill(TILE.recycle, '#2c6a4a');
        clip(TILE.recycle, g => {
            g.translate(32, 34);
            for (let i = 0; i < 3; i++) {
                g.save(); g.rotate(i * PI * 2 / 3);
                g.fillStyle = '#dff5e4'; g.fillRect(-14, -23, 20, 9);
                g.beginPath(); g.moveTo(4, -29); g.lineTo(19, -18); g.lineTo(4, -8); g.closePath(); g.fill();
                g.restore();
            }
        });
        // a page of something, thrown away
        fill(TILE.paper, '#f2efe2');
        clip(TILE.paper, g => {
            g.fillStyle = '#000080'; g.fillRect(6, 6, 30, 4);
            g.fillStyle = '#8a8a90'; for (let i = 0; i < 9; i++) g.fillRect(6, 15 + i * 5, 34 + floor(rnd() * 18), 2);
            g.strokeStyle = '#00000024'; g.beginPath(); g.moveTo(0, 40); g.lineTo(64, 22); g.moveTo(24, 0); g.lineTo(36, 64); g.stroke();
        });
        // a rack of something important, all of it blinking
        fill(TILE.rack, '#161a34');
        clip(TILE.rack, g => {
            for (let y = 0; y < 8; y++) {
                g.fillStyle = y % 2 ? '#262c52' : '#1f2446'; g.fillRect(4, y * 8 + 1, 56, 6);
                g.fillStyle = '#3a4276'; g.fillRect(4, y * 8 + 1, 56, 1);
                g.fillStyle = '#0a0c1c'; for (let x = 0; x < 6; x++) g.fillRect(24 + x * 5, y * 8 + 3, 3, 3);
                for (let x = 0; x < 4; x++) { g.fillStyle = ['#0df259', '#20c0e0', '#e04848', '#ffcf3a', '#2a3060'][floor(rnd() * 5)]; g.fillRect(7 + x * 4, y * 8 + 3, 2, 2); }
            }
            g.fillStyle = '#4a5290'; g.fillRect(0, 0, 3, CELL); g.fillRect(61, 0, 3, CELL);
        });
        fill(TILE.metal, '#b8bcc8');
        clip(TILE.metal, g => { g.fillStyle = '#ffffff55'; g.fillRect(0, 10, CELL, 6); g.fillStyle = '#00000028'; g.fillRect(0, 40, CELL, 10); });
        // the window that has been at 98% since before you got here. two tiles
        {
            const [x, y] = at(TILE.prog), w = CELL * 2;
            c.save(); c.beginPath(); c.rect(x, y, w, CELL); c.clip(); c.translate(x, y);
            bevel(c, 0, 0, w, CELL);
            c.fillStyle = '#000080'; c.fillRect(3, 3, w - 6, 11);
            c.fillStyle = '#fff'; c.font = 'bold 9px sans-serif'; c.textBaseline = 'top'; c.fillText('defragmenting drive c', 6, 4);
            c.fillStyle = '#fff'; c.fillRect(8, 20, w - 16, 14);
            c.fillStyle = '#000080'; for (let i = 0; i < 13; i++) c.fillRect(10 + i * 8, 22, 6, 10);
            c.fillStyle = '#000'; c.font = '9px sans-serif'; c.fillText('98% complete', 8, 38); c.fillText('time left: yes', 8, 49);
            c.restore();
        }
        sprite(TILE.fire, g => {
            g.fillStyle = '#fff';
            g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(54, 30, 46, 50); g.quadraticCurveTo(32, 64, 18, 50); g.quadraticCurveTo(10, 30, 32, 2); g.fill();
        });
        // ivy: cut out, so the wall shows through
        sprite(TILE.ivy, g => {
            for (let i = 0; i < 7; i++) {
                const x = 4 + i * 9, len = 20 + floor(rnd() * 42);
                g.fillStyle = '#2f5a2c'; g.fillRect(x, 0, 2, len);
                for (let y = 0; y < len; y += 5) { g.fillStyle = ['#4a8a42', '#5fa352', '#3a7036'][floor(rnd() * 3)]; g.fillRect(x - 4 + floor(rnd() * 4), y, 7, 5); }
            }
        });
        fill(TILE.wood, '#7a5a3a');
        speckle(TILE.wood, 260, ['#6a4c30', '#8a6844', '#5a4028']);
        clip(TILE.wood, g => { g.fillStyle = '#4c3620'; g.fillRect(14, 0, 2, CELL); g.fillRect(38, 0, 2, CELL); g.fillRect(55, 0, 1, CELL); });
        // night, with the bits left in
        fill(TILE.stars, '#0f1442');
        clip(TILE.stars, g => {
            for (let i = 0; i < 26; i++) { g.fillStyle = ['#ffffff', '#8fb8ff', '#5a6ad0', '#3a4490'][floor(rnd() * 4)]; g.fillRect(floor(rnd() * 63), floor(rnd() * 63), 1, 1); }
            g.fillStyle = '#ffffff'; g.fillRect(18, 40, 2, 2); g.fillStyle = '#ff9ad8'; g.fillRect(47, 13, 2, 2);
        });
        // clouds, two tiles wide, so that it is not the same one all the way round
        {
            const [x, y] = at(TILE.sky), w = CELL * 2;
            c.save(); c.beginPath(); c.rect(x, y, w, CELL); c.clip(); c.translate(x, y);
            c.fillStyle = '#a9bcc8'; c.fillRect(0, 0, w, CELL);
            const puff = (px, py, rx, ry, col) => {
                c.fillStyle = col;
                for (const ox of [-w, 0, w]) for (const oy of [-CELL, 0, CELL]) { c.beginPath(); c.ellipse(px + ox, py + oy, rx, ry, 0, 0, 7); c.fill(); }
            };
            const bank = (px, py, s) => {
                puff(px, py + 3 * s, 25 * s, 4 * s, '#bccbd4');
                puff(px - 9 * s, py, 11 * s, 5 * s, '#d6e0e6'); puff(px + 9 * s, py + 1, 13 * s, 5 * s, '#d6e0e6');
                puff(px - 2 * s, py - 3 * s, 10 * s, 6 * s, '#f0f5f8'); puff(px + 7 * s, py - 2 * s, 7 * s, 4 * s, '#ffffff');
            };
            bank(30, 16, 1); bank(98, 40, 1.15); bank(62, 54, 0.6); bank(104, 9, 0.5); bank(12, 44, 0.55);
            c.restore();
        }
        if (S.LAYOUT.id === 'mines') paintMines(k);
    }

    function paintMines({ fill, speckle, clip, at, c, CELL }) {
        fill(TILE.cell, '#c0c0c0');
        speckle(TILE.cell, 90, ['#b8b8b8', '#c8c8c8']);
        clip(TILE.cell, g => {
            g.fillStyle = '#ffffff'; g.fillRect(0, 0, CELL, 6); g.fillRect(0, 0, 6, CELL);
            g.fillStyle = '#7a7a7a'; for (let i = 0; i < 6; i++) { g.fillRect(i, CELL - 1 - i, CELL - i, 1); g.fillRect(CELL - 1 - i, i, 1, CELL - i); }
        });
        const open = (t, n, col) => {
            fill(t, '#b4b4b8');
            speckle(t, 160, ['#a8a8ae', '#bcbcc0', '#acacb0']);
            clip(t, g => {
                g.fillStyle = '#808086'; g.fillRect(0, 0, CELL, 2); g.fillRect(0, 0, 2, CELL);
                if (n) { g.fillStyle = col; g.font = 'bold 46px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 33, 35); }
            });
        };
        open(TILE.open); open(TILE.n1, '1', '#1a1ae0'); open(TILE.n2, '2', '#0a7a1a'); open(TILE.n3, '3', '#d01818'); open(TILE.n4, '4', '#10106a');
        // the one who has been watching you do this since 1992
        fill(TILE.smile, '#c0c0c0');
        clip(TILE.smile, g => {
            g.fillStyle = '#fff'; g.fillRect(0, 0, CELL, 4); g.fillRect(0, 0, 4, CELL); g.fillStyle = '#7a7a7a'; g.fillRect(0, 60, CELL, 4); g.fillRect(60, 0, 4, CELL);
            g.fillStyle = '#000'; g.beginPath(); g.arc(32, 32, 23, 0, 7); g.fill(); g.fillStyle = '#ffe020'; g.beginPath(); g.arc(32, 32, 21, 0, 7); g.fill();
            g.fillStyle = '#000'; g.fillRect(14, 23, 36, 3); g.fillRect(18, 24, 11, 9); g.fillRect(35, 24, 11, 9);
            g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.arc(32, 34, 12, 0.4, PI - 0.4); g.stroke();
        });
        // how many are left, and how long you have been at it
        const [x, y] = at(TILE.prog), w = CELL * 2;
        c.save(); c.beginPath(); c.rect(x, y, w, CELL); c.clip(); c.translate(x, y);
        c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, w, CELL); c.fillStyle = '#100000'; c.fillRect(4, 4, w - 8, CELL - 8);
        c.font = 'bold 52px "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#400000'; c.fillText('888', w / 2, 35); c.fillStyle = '#ff2018'; c.fillText('098', w / 2, 35);
        c.restore();
    }

    // ---------------------------------------------------------------
    // the dressing
    //
    // What a map looks like, next to what it is. None of it is in the rules: it stands
    // flat against the outer wall, or on top of something nobody gets on top of, or lies
    // on the floor, so nothing here can stop a shot or a wizard. Like the maps, half of
    // it is written down and the other half is that turned round by 180 degrees.
    //   ambient   how much light there is without the lamps
    //   lamps     [x, y, z, colour, reach, strength, size of the flame, style]
    //   wall      a tile for each of the three storeys of the outer wall
    //   bay(k, b) what hangs in the kth eight metre bay of a wall, 0..6: +z is into the room
    //   air       what is floating about: colour, tile, size, how it drifts
    // ---------------------------------------------------------------
    const WARM = [1, 0.62, 0.24], CYAN = [0.25, 0.85, 1], PINK = [1, 0.35, 0.85], LIME = [0.5, 1, 0.45], VIOLET = [0.66, 0.42, 1];
    const banner = (b, col, w, y0, y1) => {
        const dk = [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55];
        b.quad([-w, y0, 0.14], [w, y0, 0.14], [w, y1, 0.1], [-w, y1, 0.1], TILE.banner, dk, dk, col, col);
        b.tri([-w, y0, 0.14], [0, y0 - 0.7, 0.14], [0, y0, 0.14], TILE.white, dk); b.tri([0, y0, 0.14], [0, y0 - 0.7, 0.14], [w, y0, 0.14], TILE.white, dk);
        b.box(-w - 0.2, y1, 0.02, w + 0.2, y1 + 0.14, 0.22, TILE.metal, [0.95, 0.76, 0.35]);
    };
    const DRESS = {
        temple: {
            ambient: 0.72, wall: ['brick', 'brick', 'frieze'], post: 'slab', postCol: [0.86, 0.84, 0.98], sconce: WARM,
            lamps: [[15, 6.9, 15, WARM, 13, 1.1, 0.95, 'bowl'], [-15, 6.9, 15, WARM, 13, 1.1, 0.95, 'bowl'], [27, 3.8, 26, WARM, 9, 0.9, 0.6, 'bowl'], [0, 4.4, 11.5, VIOLET, 9, 0.8, 0.3, 'wisp'], [11.5, 4.4, 0, VIOLET, 9, 0.8, 0.3, 'wisp']],
            bay(k, b) {
                if (k % 2) banner(b, k === 3 ? [0.5, 0.2, 0.75] : [0.05, 0.55, 0.55], 0.95, 2.6, 6.4);
                else { b.quad([-1.1, 2.4, 0.06], [1.1, 2.4, 0.06], [1.1, 5.9, 0.06], [-1.1, 5.9, 0.06], TILE.pane, [1.5, 1.5, 1.5]); b.box(-1.3, 2.2, 0, 1.3, 2.4, 0.26, TILE.slab, WHITE); }
            },
            air: { n: 26, col: [0.9, 0.85, 0.6], tile: 'glow', size: 0.05, vy: 0.12 },
            towers: { col: [0.3, 0.5, 0.58], win: [1, 0.85, 0.5], n: 9, roof: true }
        },
        bin: {
            ambient: 0.68, wall: ['ribs', 'ribs', 'ribs'], post: 'metal', postCol: [0.72, 0.62, 0.55], sconce: [1, 0.72, 0.36],
            lamps: [[27, 7.4, 20, WARM, 14, 1.1, 0.95, 'bowl'], [0, 3.6, 15.5, LIME, 9, 0.75, 0.3, 'wisp'], [15.5, 3.6, 0, LIME, 9, 0.75, 0.3, 'wisp'], [9.5, 3.4, 9.5, LIME, 7, 0.5, 0.2, 'wisp'], [-9.5, 3.4, 9.5, LIME, 7, 0.5, 0.2, 'wisp']],
            bay(k, b) {
                if (k === 3) { b.quad([-2, 4.2, 0.08], [2, 4.2, 0.08], [2, 8.2, 0.08], [-2, 8.2, 0.08], TILE.recycle, [1.1, 1.1, 1.1]); return; }
                if (k % 2) {
                    // what missed the bin
                    b.frustum(3, 0.44, 3.5, 0.2, 6, TILE.cloth, [0.2, 0.21, 0.24], [0.4, 0.42, 0.46], { sx: 1.6, oz: 0.1, cap: true });
                    b.quad([-1.5, 4.4, 0.05], [-0.4, 4.2, 0.05], [-0.2, 5.6, 0.05], [-1.3, 5.8, 0.05], TILE.paper, [0.95, 0.95, 0.95]);
                    b.quad([0.3, 5.2, 0.05], [1.3, 5.4, 0.05], [1.1, 6.7, 0.05], [0.1, 6.5, 0.05], TILE.paper, [0.85, 0.9, 1]);
                } else { b.box(-0.3, 3, 0.05, 0.02, WALL_H, 0.36, TILE.metal, [0.62, 0.42, 0.28]); b.box(-0.4, 5.6, 0.02, 0.12, 5.9, 0.42, TILE.metal, [0.72, 0.5, 0.34]); b.box(0, 7.2, 0.05, 1.7, 7.5, 0.32, TILE.metal, [0.62, 0.42, 0.28]); }
            },
            litter: 30,
            air: { n: 16, col: [0.75, 0.7, 0.6], tile: 'paper', size: 0.13, vy: -0.7, solid: true },
            towers: { col: [0.5, 0.36, 0.38], win: [1, 0.8, 0.5], n: 7 }
        },
        defrag: {
            ambient: 0.52, wall: ['rack', 'rack', 'metal'], post: 'metal', postCol: [0.26, 0.3, 0.52], sconce: CYAN, neon: true,
            lamps: [[8, 4.9, 16, CYAN, 11, 0.95, 0.3, 'beacon'], [-8, 4.9, 16, PINK, 11, 0.95, 0.3, 'beacon'], [16, 4.9, 8, PINK, 11, 0.95, 0.3, 'beacon'], [-16, 4.9, 8, CYAN, 11, 0.95, 0.3, 'beacon'], [24, 4.9, 24, VIOLET, 11, 0.9, 0.3, 'beacon'], [-24, 4.9, 24, VIOLET, 11, 0.9, 0.3, 'beacon']],
            bay(k, b) {
                if (k === 3) {
                    const a = tileUv(TILE.prog), z = tileUv(TILE.prog2);
                    b.quad([-3, 4.6, 0.3], [3, 4.6, 0.3], [3, 7.6, 0.3], [-3, 7.6, 0.3], TILE.prog, [1.25, 1.25, 1.3], null, null, null, [a[0], a[1], z[2], a[3]]);
                    b.box(-3.1, 4.5, 0, 3.1, 7.7, 0.28, TILE.metal, [0.3, 0.32, 0.5]);
                } else for (const x of [-1.7, 1.7]) { b.box(x - 0.09, 0.8, 0.02, x + 0.09, 6, 0.16, TILE.white, k % 2 ? [1.6, 0.6, 1.4] : [0.5, 1.4, 1.7]); }
            },
            air: { n: 40, col: [0.35, 0.8, 1], tile: 'white', size: 0.035, vy: 0.9 },
            towers: { col: [0.09, 0.11, 0.34], win: [0.3, 0.9, 1], n: 12 },
            stars: true, head: true
        },
        wire: {
            ambient: 0.7, wall: ['brick', 'brick', 'brick'], post: 'wood', postCol: [0.9, 0.86, 0.72], sconce: [1, 0.8, 0.42],
            lamps: [[17.5, 4.7, 8, WARM, 11, 1, 0.42, 'lantern'], [17.5, 4.7, 20, WARM, 11, 1, 0.42, 'lantern'], [-17.5, 4.7, 8, WARM, 11, 1, 0.42, 'lantern'], [-17.5, 4.7, 20, WARM, 11, 1, 0.42, 'lantern'], [2.4, 4.9, 17, LIME, 9, 0.8, 0.36, 'lantern'], [-2.4, 4.9, 17, LIME, 9, 0.8, 0.36, 'lantern']],
            bay(k, b) {
                b.quad([-2.6, 5, 0.06], [-0.2, 5, 0.06], [-0.2, WALL_H, 0.06], [-2.6, WALL_H, 0.06], TILE.ivy, [0.95, 1, 0.9]);
                if (k % 2) b.quad([0.4, 3.4, 0.07], [3, 3.4, 0.07], [3, WALL_H, 0.07], [0.4, WALL_H, 0.07], TILE.ivy, [0.8, 0.9, 0.75]);
                else { b.box(0.8, 1.4, 0, 2.2, 2.7, 0.34, TILE.low, [0.85, 0.83, 0.74]); for (let i = 0; i < 4; i++) b.box(1 + i * 0.28, 2.3, 0.34, 1.12 + i * 0.28, 2.42, 0.37, TILE.white, i % 3 ? [0.3, 1.5, 0.5] : [1.6, 0.4, 0.3]); }
            },
            poles: true,
            air: { n: 30, col: [0.75, 1, 0.35], tile: 'glow', size: 0.085, vy: 0.05, blink: true },
            towers: { col: [0.34, 0.52, 0.4], win: [1, 0.95, 0.6], n: 8, roof: true }
        },
        mines: {
            ambient: 0.8, wall: ['cell', 'cell', 'cell'], post: 'metal', postCol: [0.62, 0.64, 0.68], sconce: [1, 0.3, 0.24], neon: true, numbers: true,
            lamps: [[14, 5.9, 26, [1, 0.26, 0.2], 10, 0.7, 0.24, 'wisp'], [-22, 5.9, 22, [1, 0.26, 0.2], 10, 0.7, 0.24, 'wisp']],
            bay(k, b) {
                if (k === 3) {
                    const a = tileUv(TILE.prog), z = tileUv(TILE.prog2);
                    b.quad([-3, 4.4, 0.5], [3, 4.4, 0.5], [3, 7.4, 0.5], [-3, 7.4, 0.5], TILE.prog, [1.3, 1.3, 1.3], null, null, null, [a[0], a[1], z[2], a[3]]);
                    b.box(-3.2, 4.2, 0, 3.2, 7.6, 0.2, TILE.metal, [0.5, 0.5, 0.54]);
                } else if (k % 2) b.quad([-1.5, 4.2, 0.2], [1.5, 4.2, 0.2], [1.5, 7.2, 0.2], [-1.5, 7.2, 0.2], TILE.smile, [1.1, 1.1, 1.1]);
            },
            air: { n: 18, col: [0.9, 0.95, 1], tile: 'glow', size: 0.05, vy: 0.2 },
            towers: { col: [0.36, 0.52, 0.56], win: [1, 1, 0.85], n: 9 }
        }
    };
    const PLAIN = { ambient: 0.8, post: 'slab', postCol: [0.86, 0.84, 0.98], sconce: WARM, lamps: [], bay() { }, air: null, towers: null };
    const dressOf = L => DRESS[L.id] || PLAIN;
    const EDGE = D.ARENA.size / 2 - 1;
    // the four walls: a point along each of them, and which way is into the arena
    const SIDES = [{ yaw: 0, at: t => [t, -EDGE] }, { yaw: PI / 2, at: t => [-EDGE, -t] }, { yaw: PI, at: t => [-t, EDGE] }, { yaw: -PI / 2, at: t => [EDGE, t] }];
    const BAYS = 7, BAY = EDGE * 2 / BAYS;
    // every lamp in the place, both halves, and the ones on the posts between the bays
    function lampsOf(L) {
        const d = dressOf(L), out = [];
        for (const l of d.lamps) for (const m of [1, -1]) {
            if (m < 0 && !l[0] && !l[2]) continue;
            out.push({ x: l[0] * m, y: l[1], z: l[2] * m, col: l[3], reach: l[4], k: l[5], size: l[6], style: l[7] });
        }
        for (const sd of SIDES) for (let i = 1; i < BAYS; i += 1) {
            const p = sd.at(-EDGE + i * BAY), y = L.ground(p[0] * 0.98, p[1] * 0.98) + 3.4;
            out.push({ x: p[0] + sin(sd.yaw) * 0.75, y, z: p[1] + cos(sd.yaw) * 0.75, col: d.sconce, reach: 8, k: 0.8, size: d.neon ? 0.18 : 0.42, style: d.neon ? 'tube' : 'sconce', yaw: sd.yaw });
        }
        return out;
    }

    // ---------------------------------------------------------------
    // the arena, baked
    // ---------------------------------------------------------------
    // Whichever map is in use, from its own height function, so a new map costs no new
    // drawing code, only a dressing if it wants one. The floor and its cliffs come out of
    // P.terrain. Light is worked out once, for every corner of every triangle: what the
    // sky gives, and every lamp that corner can see.
    function buildArena() {
        const B = new Builder();
        const h = S.heightAt;
        const L = S.LAYOUT, T = L.theme, altar = L.altar, dress = dressOf(L), lamps = lampsOf(L);
        const tileOf = name => TILE[name] === undefined ? TILE.floor : TILE[name];
        const floorA = tileOf(T.floor[0]), floorB = tileOf(T.floor[1]), raised = tileOf(T.raised), cliff = tileOf(T.cliff), wallTile = tileOf(T.wall);
        const lt = T.light, amb = dress.ambient;
        // is there anything solid between a corner and a lamp. Not fussy about the two ends
        const seen = (x, y, z, l, d) => {
            const n = ceil(d / 0.8);
            for (let i = 1; i < n; i++) {
                const u = i / n;
                if (u * d < 0.7 || (1 - u) * d < 1.6) continue;
                if (h(x + (l.x - x) * u, z + (l.z - z) * u) > y + 0.15 + (l.y - y) * u) return false;
            }
            return true;
        };
        const lightOf = (x, y, z, k) => {
            const out = [amb * lt[0] * k, amb * lt[1] * k, amb * lt[2] * k];
            for (const l of lamps) {
                const d = hypot(l.x - x, l.y - y, l.z - z);
                if (d >= l.reach || !seen(x, y, z, l, d)) continue;
                const f = (1 - d / l.reach), g = f * f * l.k * (0.55 + 0.45 * k);
                out[0] += l.col[0] * g; out[1] += l.col[1] * g; out[2] += l.col[2] * g;
            }
            return out;
        };
        // how dark a corner of floor is: walls near it shut out the sky, and the altar glows
        const lightAt = (x, z, y) => {
            let occl = 0;
            for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9], [-0.9, -0.9]]) {
                if (h(x + dx, z + dz) > y + 0.6) occl++;
            }
            const glow = max(0, 1 - hypot(x, z) / 14);
            const k = (1 - occl * 0.1) * (1 + 0.1 * sin(x * 0.7) * cos(z * 0.53)) * (0.95 + min(y, 3) * 0.06);
            const c = lightOf(x, y, z, k);
            return [c[0] + glow * 0.16, c[1], c[2] + glow * 0.3];
        };
        // put something built on its own into the arena, turned, and lit by where it ends up
        const stamp = (b, x, y, z, yaw, k) => {
            const c = cos(yaw || 0), s = sin(yaw || 0), v = b.v;
            for (let i = 0; i < v.length; i += 8) {
                const px = v[i] * c + v[i + 2] * s + x, py = v[i + 1] + y, pz = -v[i] * s + v[i + 2] * c + z;
                // brighter than white is something that is lit by itself
                const own = max(v[i + 5], v[i + 6], v[i + 7]) > 1.2, q = own ? WHITE : lightOf(px, py, pz, k || 1);
                B.v.push(px, py, pz, v[i + 3], v[i + 4], v[i + 5] * q[0], v[i + 6] * q[1], v[i + 7] * q[2]);
            }
        };
        // a box cut into pieces about as big as a floor tile, so nothing is stretched, and a
        // lamp makes a pool on it. ends: tiles for the first and last piece of a long side
        const block = (b, x0, y0, z0, x1, y1, z1, tile, col, unit, ends) => {
            const nx = max(1, round((x1 - x0) / unit)), ny = max(1, round((y1 - y0) / unit)), nz = max(1, round((z1 - z0) / unit));
            const X = i => x0 + (x1 - x0) * i / nx, Y = i => y0 + (y1 - y0) * i / ny, Z = i => z0 + (z1 - z0) * i / nz;
            const sh = (k, j) => { const q = k * (0.62 + 0.38 * j / ny) * (j ? 1 : 0.8); return [col[0] * q, col[1] * q, col[2] * q]; };
            const pick = (i, n) => ends && n > 2 ? (i === 0 ? ends[0] : i === n - 1 ? ends[1] : tile) : tile;
            for (let j = 0; j < ny; j++) {
                const a = Y(j), t = Y(j + 1);
                for (let i = 0; i < nx; i++) {
                    b.quad([X(i), a, z1], [X(i + 1), a, z1], [X(i + 1), t, z1], [X(i), t, z1], pick(i, nx), sh(0.86, j), sh(0.86, j), sh(0.86, j + 1), sh(0.86, j + 1));
                    b.quad([X(i + 1), a, z0], [X(i), a, z0], [X(i), t, z0], [X(i + 1), t, z0], pick(nx - 1 - i, nx), sh(0.68, j), sh(0.68, j), sh(0.68, j + 1), sh(0.68, j + 1));
                }
                for (let i = 0; i < nz; i++) {
                    b.quad([x1, a, Z(i + 1)], [x1, a, Z(i)], [x1, t, Z(i)], [x1, t, Z(i + 1)], pick(nz - 1 - i, nz), sh(0.8, j), sh(0.8, j), sh(0.8, j + 1), sh(0.8, j + 1));
                    b.quad([x0, a, Z(i)], [x0, a, Z(i + 1)], [x0, t, Z(i + 1)], [x0, t, Z(i)], pick(i, nz), sh(0.72, j), sh(0.72, j), sh(0.72, j + 1), sh(0.72, j + 1));
                }
            }
            for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) b.quad([X(i), y1, Z(j + 1)], [X(i + 1), y1, Z(j + 1)], [X(i + 1), y1, Z(j)], [X(i), y1, Z(j)], tile, col);
        };

        const g = (x, z) => L.ground(x, z);
        const flat = c => abs(c[0] - c[1]) < 0.001 && abs(c[1] - c[2]) < 0.001 && abs(c[2] - c[3]) < 0.001;
        const tileFor = (x, z, w, c) => {
            const mx = x + w / 2, mz = z + w / 2;
            if (D.octagon(mx, mz) <= altar.r && abs(c[0] - altar.h) < 0.01 && flat(c)) return TILE.rune;
            if (!flat(c)) return TILE.ramp;
            if (c[0] > 0.01) return raised;
            if (dress.numbers) {
                // how many of the eight squares round this one have something in them
                const sx = floor((mx + EDGE) / 2) * 2 - EDGE + 1, sz = floor((mz + EDGE) / 2) * 2 - EDGE + 1;
                let n = 0;
                for (let i = -2; i <= 2; i += 2) for (let j = -2; j <= 2; j += 2) if ((i || j) && abs(sx + i) < EDGE && abs(sz + j) < EDGE && h(sx + i, sz + j) > g(sx + i, sz + j) + 0.9) n++;
                return n ? TILE['n' + min(n, 4)] : TILE.open;
            }
            return (floor((mx + EDGE) / 2) + floor((mz + EDGE) / 2)) % 2 ? floorA : floorB;
        };
        P.terrain(B, {
            x0: -EDGE, z0: -EDGE, x1: EDGE, z1: EDGE,
            ground: g, tileFor, lightAt, light: [lt[0] * amb * 1.2, lt[1] * amb * 1.2, lt[2] * amb * 1.2], cliff,
            big: (x, z, c) => c[0] < 0.01 || D.octagon(x + 1, z + 1) > altar.r + 2
        });

        // ---- the wall round the outside, in three storeys ----
        for (const sd of SIDES) {
            const b = new Builder();
            for (let i = 0; i < EDGE; i++) for (let j = 0; j < 3; j++) {
                const x = -EDGE + i * 2, y = j * 3, dk = [0.62, 0.6, 0.72], md = [0.84, 0.82, 0.94], tp = [0.95, 0.93, 1.04];
                const t = dress.wall ? TILE[dress.wall[j]] : wallTile, lo = j === 0 ? dk : j === 1 ? md : tp, hi = j === 0 ? md : tp;
                b.quad([x, y, 0], [x + 2, y, 0], [x + 2, y + 3, 0], [x, y + 3, 0], t, lo, lo, hi, hi);
            }
            // battlements, because silhouettes are cheap
            for (let x = -EDGE; x < EDGE; x += 4) b.box(x + 0.6, WALL_H, -0.4, x + 2.4, WALL_H + 1.2, 0.4, wallTile, [0.88, 0.86, 1]);
            b.box(-EDGE, WALL_H - 0.12, 0, EDGE, WALL_H + 0.1, 0.3, TILE.slab, [0.7, 0.68, 0.8]);
            // posts, with a lamp on each, and something hung in every bay
            for (let i = 1; i < BAYS; i++) {
                const x = -EDGE + i * BAY, q = sd.at(x), y = g(q[0] * 0.98, q[1] * 0.98);
                block(b, x - 0.55, y, 0, x + 0.55, WALL_H + 0.5, 0.45, TILE[dress.post], dress.postCol, 2.4);
                b.box(x - 0.75, y, 0, x + 0.75, y + 0.45, 0.5, TILE[dress.post], dress.postCol);
                if (dress.neon) b.box(x - 0.1, y + 1, 0.45, x + 0.1, y + 6, 0.55, TILE.white, [dress.sconce[0] * 1.8, dress.sconce[1] * 1.6, dress.sconce[2] * 1.6]);
                else { b.box(x - 0.07, y + 2.7, 0.4, x + 0.07, y + 2.85, 0.75, TILE.metal, [0.4, 0.38, 0.42]); const f = new Builder(); f.frustum(y + 2.8, 0.1, y + 3.15, 0.24, 6, TILE.metal, [0.4, 0.38, 0.42], [0.75, 0.7, 0.7], { ox: x, oz: 0.75 }); b.v.push(...f.v); }
            }
            const o = sd.at(0);
            stamp(b, o[0], 0, o[1], sd.yaw);
            for (let k = 0; k < BAYS; k++) {
                const q = sd.at(-EDGE + (k + 0.5) * BAY), d = new Builder();
                dress.bay(k, d);
                stamp(d, q[0], 0, q[1], sd.yaw);
            }
        }

        // ---- everything solid ----
        const LOOK = {
            pillar: { tile: TILE.slab, col: [1, 1, 1.08] },
            low: { tile: TILE.low, col: WHITE },
            crate: { tile: TILE.crate, col: [1.08, 1.04, 0.96] },
            window: { tile: TILE.low, col: WHITE },
            disk: { tile: TILE.disk, col: [1, 1, 1.05] }
        };
        for (const q of L.boxes) {
            const l = LOOK[q[5]] || LOOK.pillar;
            const x0 = q[0] - q[2], x1 = q[0] + q[2], z0 = q[1] - q[3], z1 = q[1] + q[3], y1 = q[4];
            const y0 = L.ground(q[0], q[1]), b = new Builder();
            if (q[5] === 'window') {
                // the two big sides are the dialog, stretched across two tiles
                const a = tileUv(TILE.dialog), z = tileUv(TILE.dialog2), uv = [a[0], a[1], z[2], a[3]];
                const wide = q[2] > q[3], hw = wide ? q[2] : q[3], hd = wide ? q[3] : q[2], H = y1 - y0;
                const tall = [1, 1, 1.04], dm = [0.72, 0.72, 0.76];
                for (const s of [1, -1]) b.quad([-hw * s, 0, hd * s], [hw * s, 0, hd * s], [hw * s, H, hd * s], [-hw * s, H, hd * s], TILE.dialog, dm, dm, tall, tall, uv);
                b.box(-hw - 0.02, 0, -hd + 0.01, -hw, H, hd - 0.01, TILE.low, [0.8, 0.8, 0.82]);
                b.box(hw, 0, -hd + 0.01, hw + 0.02, H, hd - 0.01, TILE.low, [0.8, 0.8, 0.82]);
                b.quad([-hw, H, hd], [hw, H, hd], [hw, H, -hd], [-hw, H, -hd], TILE.low, WHITE);
                stamp(b, q[0], y0, q[1], wide ? 0 : PI / 2);
                continue;
            }
            const H = y1 - y0;
            if (q[5] === 'low') block(b, x0, y0, z0, x1, y1, z1, l.tile, l.col, 1.3, [TILE.task, TILE.tray]);
            else if (q[5] === 'mine') block(b, x0, y0, z0, x1, y1, z1, TILE.cell, [1.05, 1.05, 1.05], 2);
            else if (q[5] === 'flag') {
                b.box(-0.09, 0, -0.09, 0.09, H, 0.09, TILE.metal, [0.3, 0.3, 0.34]);
                const top = [1, 0.12, 0.1], bot = [0.7, 0.06, 0.06];
                b.tri([0, H - 1.5, 0.02], [1.5, H - 0.8, 0.02], [0, H - 0.1, 0.02], TILE.cloth, top); b.tri([1.5, H - 0.8, -0.02], [0, H - 1.5, -0.02], [0, H - 0.1, -0.02], TILE.cloth, bot);
                stamp(b, q[0], y0, q[1], 0.7);
                continue;
            }
            else if (q[5] === 'crate') block(b, x0, y0, z0, x1, y1, z1, l.tile, l.col, 2.2);
            else if (q[5] === 'disk') {
                block(b, x0, y0, z0, x1, y1, z1, l.tile, l.col, 2.6);
                // a sliver of light round the top of the tall ones
                if (H > 3) for (const [a, c, d, e] of [[x0, z1, x1, z1 + 0.04], [x0, z0 - 0.04, x1, z0], [x1, z0, x1 + 0.04, z1], [x0 - 0.04, z0, x0, z1]]) b.box(a, y1 - 0.35, c, d, y1 - 0.2, e, TILE.white, (round(q[0] / 8) + round(q[1] / 8)) % 2 ? [0.4, 1.3, 1.6] : [1.5, 0.5, 1.3]);
            } else {
                block(b, x0, y0, z0, x1, y1, z1, l.tile, l.col, 2.2);
                // a foot and a head on it, unless it is really a wall
                if (max(q[2], q[3]) < 3) for (const [a, c, o] of [[y0, y0 + 0.4, 0.14], [y1 - 0.4, y1, 0.16]]) b.box(x0 - o, a, z0 - o, x1 + o, c + 0.02, z1 + o, TILE.slab, [0.9, 0.88, 1]);
            }
            stamp(b, 0, 0, 0, 0);
        }

        // ---- what the lamps stand on ----
        for (const l of lamps) {
            const b = new Builder();
            if (l.style === 'bowl') { b.frustum(-0.9, 0.2, -0.75, 0.2, 6, TILE.metal, [0.4, 0.38, 0.42], [0.4, 0.38, 0.42]); b.frustum(-0.75, 0.2, -0.2, 0.75, 8, TILE.metal, [0.42, 0.4, 0.44], [0.8, 0.72, 0.66]); }
            else if (l.style === 'lantern') { b.box(-0.06, -0.7, -0.06, 0.06, -0.3, 0.06, TILE.wood, WHITE); b.box(-0.24, -0.32, -0.24, 0.24, -0.22, 0.24, TILE.metal, [0.35, 0.33, 0.36]); b.box(-0.17, -0.22, -0.17, 0.17, 0.2, 0.17, TILE.white, [l.col[0] * 1.6, l.col[1] * 1.5, l.col[2] * 1.4]); b.frustum(0.2, 0.32, 0.5, 0.02, 4, TILE.metal, [0.35, 0.33, 0.36], [0.6, 0.56, 0.58]); }
            else if (l.style === 'beacon') { b.box(-0.35, -0.7, -0.35, 0.35, -0.3, 0.35, TILE.metal, [0.3, 0.33, 0.5]); b.box(-0.14, -0.3, -0.14, 0.14, 0.2, 0.14, TILE.white, [l.col[0] * 1.6, l.col[1] * 1.6, l.col[2] * 1.6]); }
            if (b.v.length) stamp(b, l.x, l.y, l.z, 0);
        }
        // ---- paper, where somebody missed ----
        for (let i = 0; i < (dress.litter || 0); i++) {
            const a = i * 2.399, r = 7 + (i * 37 % 100) / 100 * 22, x = cos(a) * r, z = sin(a) * r, y = g(x, z), w = 0.34;
            if (h(x, z) > y + 0.05 || [[w, w], [-w, w], [w, -w], [-w, -w]].some(o => abs(g(x + o[0] * 1.5, z + o[1] * 1.5) - y) > 0.001)) continue;
            const b = new Builder(), v = 0.8 + (i % 3) * 0.1;
            b.quad([-w * 0.8, 0.03, w], [w * 0.8, 0.03, w], [w * 0.8, 0.03, -w], [-w * 0.8, 0.03, -w], TILE.paper, [v, v, v]);
            stamp(b, x, y, z, a * 3);
        }
        // ---- the long wire itself: poles along two of the walls, and what hangs off them ----
        if (dress.poles) for (const m of [1, -1]) {
            const b = new Builder(), xs = [-27, -13.5, 0, 13.5, 27], wood = [1, 0.95, 0.85];
            for (const x of xs) { b.box(x - 0.16, 0, 0.05, x + 0.16, 12.4, 0.37, TILE.wood, wood); b.box(x - 0.12, 11.3, -1.1, x + 0.12, 11.55, 1.3, TILE.wood, wood); b.box(x - 0.12, 10.4, -0.8, x + 0.12, 10.6, 1, TILE.wood, wood); }
            for (const [z, y] of [[1.2, 11.6], [-1, 11.6], [0.9, 10.65]]) for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k < 6; k++) {
                const p = u => [xs[i] + (xs[i + 1] - xs[i]) * u, y - sin(u * PI) * 1.1, z], q = p(k / 6), r = p((k + 1) / 6), c = [0.12, 0.13, 0.14];
                b.quad([q[0], q[1] - 0.035, z], [r[0], r[1] - 0.035, z], [r[0], r[1] + 0.035, z], [q[0], q[1] + 0.035, z], TILE.white, c);
                b.quad([r[0], r[1] - 0.035, z], [q[0], q[1] - 0.035, z], [q[0], q[1] + 0.035, z], [r[0], r[1] + 0.035, z], TILE.white, c);
            }
            stamp(b, EDGE * m, 0, 0, m > 0 ? -PI / 2 : PI / 2);
        }
        return B;
    }
    // a tall can round everything, like P.skyCan, with weather in it and a town behind the wall
    function buildSky() {
        const B = new Builder(), th = S.LAYOUT.theme, dress = dressOf(S.LAYOUT), n = 28, R = 90;
        const P3 = (an, y, r) => [sin(an) * r, y, cos(an) * r];
        const lo = th.fog, mid = th.skyMid, top = th.skyTop, high = th.skyHigh, full = [1, 1, 1], far = [0.75, 0.75, 0.85];
        for (let i = 0; i < n; i++) {
            const a = i / n * PI * 2, b = (i + 1) / n * PI * 2, t = dress.stars ? TILE.stars : i % 2 ? TILE.sky : TILE.sky2;
            const [m, u, v] = dress.stars ? [full, full, far] : [mid, top, high];
            B.quad(P3(b, -2, R), P3(a, -2, R), P3(a, 14, R), P3(b, 14, R), TILE.white, lo, lo, mid, mid);
            B.quad(P3(b, 14, R), P3(a, 14, R), P3(a, 42, R * 0.84), P3(b, 42, R * 0.84), t, m, m, u, u);
            B.quad(P3(b, 42, R * 0.84), P3(a, 42, R * 0.84), P3(a, 62, R * 0.5), P3(b, 62, R * 0.5), t, u, u, v, v);
            B.quad(P3(b, 62, R * 0.5), P3(a, 62, R * 0.5), P3(a, 70, 0), P3(b, 70, 0), TILE.white, high, high, high, high);
        }
        const tw = dress.towers;
        if (tw) for (let i = 0; i < tw.n; i++) {
            const an = (i + 0.35 * sin(i * 7.3)) / tw.n * PI * 2, r = 66 + (i * 5 % 3) * 5, w = 3 + (i * 7 % 4), y = 21 + (i * 11 % 7) * 2.6;
            const b = new Builder(), foot = th.fog, c = tw.col, dk = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
            b.quad([-w, -2, 0], [0, -2, w], [0, y, w], [-w, y, 0], TILE.white, foot, foot, c, c);
            b.quad([0, -2, w], [w, -2, 0], [w, y, 0], [0, y, w], TILE.white, foot, foot, dk, dk);
            if (tw.roof) { b.tri([-w * 1.2, y, 0], [0, y, w * 1.2], [0, y + w * 2, 0], TILE.white, c); b.tri([0, y, w * 1.2], [w * 1.2, y, 0], [0, y + w * 2, 0], TILE.white, dk); }
            else { b.quad([-0.25, y - 1, w * 0.5], [0.25, y - 1, w * 0.5], [0.25, y + 5, w * 0.5], [-0.25, y + 5, w * 0.5], TILE.white, dk); }
            for (let k = 0; k < 5; k++) {
                const s = k % 2 ? 1 : -1, u = 0.3 + (k * 3 % 4) * 0.13, wy = y - 2 - k * 2.1, d = w + 0.1;
                if ((i * 3 + k) % 4 === 0) continue;
                b.quad([s * u * d - 0.45, wy, (1 - u) * d + 0.3], [s * u * d + 0.45, wy, (1 - u) * d + 0.3], [s * u * d + 0.45, wy + 1.1, (1 - u) * d + 0.3], [s * u * d - 0.45, wy + 1.1, (1 - u) * d + 0.3], TILE.white, tw.win);
            }
            const ya = an + PI, cs = cos(ya), sn = sin(ya);
            for (let q = 0; q < b.v.length; q += 8) { const v = b.v; B.v.push(v[q] * cs + v[q + 2] * sn + sin(an) * r, v[q + 1], -v[q] * sn + v[q + 2] * cs + cos(an) * r, v[q + 3], v[q + 4], v[q + 5], v[q + 6], v[q + 7]); }
        }
        return B;
    }

    // a spiky thing, for bolts: an octahedron
    function buildGem() {
        const B = new Builder();
        const P = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]];
        const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]];
        faces.forEach((f, i) => {
            const k = 0.72 + (i % 4) * 0.1;
            B.tri(P[f[0]], P[f[1]], P[f[2]], TILE.white, [k, k, k]);
        });
        return B;
    }
    function buildBottle(label) {
        const B = new Builder();
        const c = [1, 1, 1];
        B.frustum(0, 0.26, 0.5, 0.26, 6, label, c, c);
        B.frustum(0.5, 0.26, 0.62, 0.1, 6, TILE.white, [0.7, 0.8, 0.9], [0.7, 0.8, 0.9]);
        B.frustum(0.62, 0.1, 0.8, 0.1, 6, TILE.crate, c, c, { cap: true });
        return B;
    }
    function buildCube(tile) {
        const B = new Builder();
        B.box(-0.34, 0, -0.34, 0.34, 0.68, 0.34, tile, [1, 1, 1], { bottom: true });
        return B;
    }


    // ===============================================================
    // the renderer: the shared core, and this game's frame
    // ===============================================================
    function create(canvas, opts) {
        const R = P.core(canvas, Object.assign({ tag: 'wizardz', paint: paintTiles }, opts || {}));
        if (!R) return null;
        const IDENT = R.IDENT;
        let meshes = null;
        // ---- the parts of the dressing that move: flames, what is in the air ----
        const dress = dressOf(S.LAYOUT), lamps = lampsOf(S.LAYOUT);
        function drawDress(b, view) {
            const cam = view.cam, t = view.t, reach = (view.fog || [12, 40])[1] + 6;
            for (let i = 0; i < lamps.length; i++) {
                const l = lamps[i], dx = l.x - cam.x, dz = l.z - cam.z;
                if (dx * dx + dz * dz > reach * reach || dx * cam.fx + dz * cam.fz < -3) continue;
                const f = 1 + sin(t * 11 + i * 2.3) * 0.07 + sin(t * 17.3 + i) * 0.05, s = l.size, c = l.col;
                const y = l.y + (l.style === 'wisp' ? sin(t * 1.4 + i) * 0.18 : 0);
                b.sprite(l.x, y, l.z, s * 2.6 * f, TILE.glow, [c[0] * 0.4, c[1] * 0.4, c[2] * 0.4], 0);
                if (l.style === 'sconce' || l.style === 'bowl') {
                    b.sprite(l.x, y + s * 0.35, l.z, s * f, TILE.fire, [c[0] * 0.95, c[1] * 0.8, c[2] * 0.6], sin(t * 7 + i) * 0.16);
                    b.sprite(l.x, y + s * 0.1, l.z, s * 0.55 * f, TILE.fire, [1, 0.95, 0.6], -sin(t * 9 + i) * 0.2);
                    // a spark, now and then
                    const u = (t * 0.7 + i * 0.37) % 1;
                    b.sprite(l.x + sin(i * 5 + t) * 0.2, y + s + u * 1.5, l.z, 0.05 * (1 - u), TILE.white, [c[0], c[1] * 0.8, c[2] * 0.5], 0);
                } else if (l.style === 'wisp') {
                    b.sprite(l.x, y, l.z, s, TILE.star, c, t * 1.3 + i);
                    for (let k = 0; k < 3; k++) { const a = t * 2 + k * 2.09 + i; b.sprite(l.x + cos(a) * 0.55, y + sin(a * 1.4) * 0.25, l.z + sin(a) * 0.55, 0.09, TILE.star, c, a); }
                }
            }
            // whatever is in the air. A fixed handful of it that goes round with the camera,
            // each worked out from the time, so there is nothing to keep
            const air = dress.air;
            if (!air) return;
            const wrap = (v, w) => ((v % w) + w) % w - w / 2, tile = TILE[air.tile];
            for (let i = 0; i < air.n; i++) {
                const a = i * 12.9898, sx = sin(a) * 43.7, sy = sin(a * 1.7) * 91.3, sz = sin(a * 2.3) * 67.1;
                const x = cam.x + wrap(sx + sin(t * 0.4 + i) * 1.2 - cam.x, 26), z = cam.z + wrap(sz + cos(t * 0.33 + i) * 1.2 - cam.z, 26);
                const y = 0.3 + ((sy + t * air.vy * (0.7 + (i % 5) * 0.15)) % 9 + 9) % 9;
                if (hypot(x - cam.x, z - cam.z) < 2 || S.heightAt(x, z) > y) continue;
                const k = air.blink ? max(0, sin(t * 1.7 + i * 2)) : 0.55 + 0.45 * sin(t * 0.9 + i), c = air.col;
                b.sprite(x, y, z, air.size, tile, [c[0] * k, c[1] * k, c[2] * k], air.solid ? t * 1.5 + i : 0);
            }
        }
        function ensureMeshes() {
            if (meshes) return meshes;
            const upload = R.upload;
            const square = new Builder();
            square.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], TILE.white, [1, 1, 1]);
            const mk = (t) => { const b = new Builder(); b.box(-0.5, 0, -0.5, 0.5, 1, 0.5, t, [1, 1, 1]); return upload(b); };
            const totem = new Builder();
            const tu = tileUv(TILE.troll), tu2 = tileUv(TILE.troll + 9);
            const uv = [tu[0], tu[1], tu2[2], tu2[3]];
            totem.quad([-1.6, 0, 0], [1.6, 0, 0], [1.6, 3.2, 0], [-1.6, 3.2, 0], TILE.troll, [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], uv);
            totem.quad([1.6, 0, 0], [-1.6, 0, 0], [-1.6, 3.2, 0], [1.6, 3.2, 0], TILE.troll, [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], uv);
            const moon = new Builder();
            const mu = tileUv(TILE.troll2), mu2 = tileUv(TILE.troll2 + 9);
            const uv2 = [mu[0], mu[1], mu2[2], mu2[3]];
            moon.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], TILE.troll2, [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], uv2);
            moon.quad([1, -1, 0], [-1, -1, 0], [-1, 1, 0], [1, 1, 0], TILE.troll2, [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], uv2);
            const plinth = new Builder();
            plinth.frustum(0, 0.34, 1.8, 0.12, 6, TILE.slab, [0.5, 0.42, 0.7], [0.95, 0.9, 1.1], { cap: true });
            const rail = new Builder(), head = new Builder();
            rail.box(-EDGE, 0, -0.6, EDGE, 0.3, -0.35, TILE.metal, [0.5, 0.55, 0.85], { bottom: true }); rail.box(-EDGE, 0, 0.35, EDGE, 0.3, 0.6, TILE.metal, [0.5, 0.55, 0.85], { bottom: true });
            head.box(-1.4, 0, -0.9, 1.4, 1, 0.9, TILE.rack, WHITE, { bottom: true }); head.box(-0.25, -1.4, -0.25, 0.25, 0, 0.25, TILE.metal, [0.7, 0.75, 1], { bottom: true });
            head.box(-0.12, -1.7, -0.12, 0.12, -1.4, 0.12, TILE.white, [0.6, 1.6, 2], { bottom: true });
            meshes = {
                rail: upload(rail), head: upload(head),
                arena: upload(buildArena()), sky: upload(buildSky()), gem: upload(buildGem()),
                bottleInk: upload(buildBottle(TILE.labelInk)), bottleHp: upload(buildBottle(TILE.labelHp)),
                cubeTurbo: upload(buildCube(TILE.turbo)), cubeCpu: upload(buildCube(TILE.cpu)),
                wallIce: mk(TILE.ice), wallRock: mk(TILE.rock), square: upload(square),
                totem: upload(totem), moon: upload(moon), plinth: upload(plinth)
            };
            return meshes;
        }
        // the whole frame. view: {cam, fov, fog:[near, far], fogColor, tint, wizards, walls, gems, pickups, t, glow}
        R.frame = function (view) {
            const M = ensureMeshes();
            const cam = view.cam;
            R.begin({ cam, fov: view.fov || 1.1, fog: view.fog || [12, 40], fogColor: view.fogColor || S.LAYOUT.theme.fog, tint: view.tint });

            R.skyOn();
            R.draw(M.sky, M4.trs(cam.x, 0, cam.z));
            // a very large troll has been watching the whole time
            if (S.LAYOUT.theme.moon) R.draw(M.moon, M4.trs(cam.x - 60, 44, cam.z - 40, 0.9, 0, 0, 13));
            R.skyOff();

            if (view.arena !== false) {
                R.draw(M.arena, IDENT);
                // the idol over the altar, turning slowly
                R.cull(false);
                R.draw(M.plinth, M4.trs(0, S.LAYOUT.altar.h, 0, view.t * 0.4));
                R.add(0.1, 0.05, 0.15);
                // up out of the way, and gone altogether when you are stood under it
                if (hypot(cam.x, cam.z) > 6) R.draw(M.totem, M4.trs(0, S.LAYOUT.altar.h + 4 + sin(view.t * 1.3) * 0.12, 0, view.t * 0.6));
                R.add(0);
                R.cull(true);
                // the head of the disk, going up and down reading everybody
                if (dress.head) {
                    const z = sin(view.t * 0.22) * 26, x = sin(view.t * 0.61) * 22;
                    R.draw(M.rail, M4.trs(0, 10.4, z));
                    R.draw(M.head, M4.trs(x, 10, z));
                }
            }

            // ---- solid things ----
            for (const p of view.pickups || []) {
                const mesh = p.kind === 'ink' ? M.bottleInk : p.kind === 'hp' ? M.bottleHp : p.kind === 'turbo' ? M.cubeTurbo : M.cubeCpu;
                R.draw(mesh, M4.trs(p.x, p.y + 0.35 + sin(view.t * 2 + p.x) * 0.1, p.z, view.t * 1.4));
            }
            const drawWall = b => {
                R.add(b.flash || 0);
                R.draw(b.ice ? M.wallIce : M.wallRock, M4.trs(b.x, b.y, b.z, b.yaw, 0, 0, b.sx, b.sy, b.sz));
            };
            for (const b of view.walls || []) if (!b.ice) drawWall(b);
            R.add(0);
            for (const g of view.gems || []) {
                const c = g.col;
                R.tint(c);
                R.add(c[0] * 0.3, c[1] * 0.3, c[2] * 0.3);
                R.draw(M.gem, M4.trs(g.x, g.y, g.z, g.spin || 0, (g.spin || 0) * 0.7, 0, g.r));
            }
            R.tint();
            R.add(0);

            const wizards = view.wizards || [];
            R.shadows(wizards.filter(w => !w.hidden).map(w => ({ x: w.x, y: w.groundY === undefined ? w.y : w.groundY + 0.02, z: w.z, r: 0.75 })));
            R.wizards(wizards, view.t);
            // ice last, furthest first, because you can see through it: hardly there when it is
            // right in front of the camera, and a wall from across the arena
            const ice = (view.walls || []).filter(b => b.ice);
            if (ice.length) {
                const far = b => hypot(b.x - view.cam.x, b.z - view.cam.z);
                for (const b of ice.sort((p, q) => far(q) - far(p))) { R.alpha(max(0.34, min(0.86, 0.1 + far(b) * 0.045))); drawWall(b); }
                R.alpha(1);
                R.add(0);
            }
            R.glow(b => { if (view.arena !== false) drawDress(b, view); if (view.glow) view.glow(b); });
            R.cull(true);
        };
        return R;
    }

    window.WZ_GL = { create, paintPortrait: P.paintPortrait, modelFacing: P.modelFacing, TILE, hex: P.hex, FOG_COLOR };
})();

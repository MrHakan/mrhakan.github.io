// ===================================================================
// the lounge in 3d: the lounge of the night owl, an old istanbul
// ferry crossing the bosphorus in 1998, with a card table in the middle
//
// An es module, loaded by games/casino/lounge.html (which has the import
// map for three) and only inside a game window. It draws; it decides
// nothing. The game in the desktop window tells it what is on the table
// with sync(model), and who does what with play(), mood(), tell(), and it
// animates the difference: cards fly from the deck and flip, chips slide
// to the pot and back, the camera eases to whoever acts.
//
// The four regulars are stand-ins built here from primitives until a
// rigged model for them is in games/casino/models/ (manifest.json beside
// it); either way they answer to the same eight clips:
//   idle talk clap lose thumbs no think cheer
// ===================================================================
import * as THREE from 'three';
import { cabinLight, fitSaloon } from './saloon.js';
import { makeHelper } from './helper.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos, min, max, abs, atan2, sqrt, floor, round } = Math;
const TAU = PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
export const CLIPS = ['idle', 'talk', 'clap', 'lose', 'thumbs', 'no', 'think', 'cheer'];
// where a model's hips go, from its seat: centred, 3 cm behind the seat's middle
// (the body stands 5 cm nearer the table than its chair), clear of the chair's back
const SEAT_HIPS = { x: 0, z: -0.08 };
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _eu = new THREE.Euler();
const TABLE_Y = 0.76;
const CARD_W = 0.09, CARD_H = 0.126;           // a little bigger than life, to read from a chair
const CHIP_R = 0.021, CHIP_H = 0.0068;
const SUITS = ['\u2663', '\u2666', '\u2665', '\u2660'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
// denominations, most valuable first, and their colours
const DENOMS = [[1000, 0xe8c23a, 0x6a4a10], [500, 0x7b3fb0, 0xf2e6ff], [100, 0x1d1d1d, 0xe8e8e8], [25, 0x1f8a3b, 0xf4f4f4], [5, 0xc2272d, 0xf6f6f6], [1, 0xf2f0ea, 0x2050b0]];

function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
}
function tex(c, o) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (o && o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
    return t;
}
// a small seeded noise for textures, so every load looks the same
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        let t = (s = (s + 0x6D2B79F5) >>> 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Fewer draw calls: every mesh under `group` that never moves on its own is
// baked into one mesh per material (a phone draws a room, not a thousand
// bolts). userData.keep marks the ones that move, blink or hide
function flatten(group) {
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const byMat = new Map();
    const drop = [];
    group.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.keep) return;
        let p = o.parent, moving = false;
        while (p && p !== group) { if (p.userData.keep) moving = true; p = p.parent; }
        if (moving) return;
        const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        const g = o.geometry.index ? o.geometry.clone() : null;
        if (!g || !g.attributes.uv || !g.attributes.normal) return;
        g.applyMatrix4(m);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        const e = byMat.get(o.material) || { geos: [], cast: false, recv: false };
        e.geos.push(g); e.cast = e.cast || o.castShadow; e.recv = e.recv || o.receiveShadow;
        byMat.set(o.material, e);
        drop.push(o);
    });
    for (const [mat, e] of byMat) {
        if (e.geos.length < 2) { e.geos.forEach(g => g.dispose()); byMat.delete(mat); continue; }
    }
    drop.forEach(o => { if (byMat.has(o.material)) o.parent.remove(o); });
    for (const [mat, e] of byMat) {
        const merged = mergeGeometries(e.geos, false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = e.cast; mesh.receiveShadow = e.recv;
        group.add(mesh);
    }
    return group;
}
// the same, one joint at a time: the meshes hanging off each pivot of a body
function flattenJoints(root) {
    const nodes = [];
    root.traverse(o => { if (!o.isMesh) nodes.push(o); });
    for (const node of nodes) {
        const kids = node.children.filter(c => c.isMesh && !c.userData.keep && !c.children.length && !Array.isArray(c.material) && c.geometry.index);
        const byMat = new Map();
        kids.forEach(k => { const a = byMat.get(k.material) || []; a.push(k); byMat.set(k.material, a); });
        for (const [mat, list] of byMat) {
            if (list.length < 2) continue;
            const geos = list.map(k => {
                k.updateMatrix();
                const g = k.geometry.clone().applyMatrix4(k.matrix);
                for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
                return g;
            });
            const merged = mergeGeometries(geos, false);
            if (!merged) continue;
            const mesh = new THREE.Mesh(merged, mat);
            mesh.castShadow = list.some(k => k.castShadow);
            list.forEach(k => node.remove(k));
            node.add(mesh);
        }
    }
}

// ===================================================================
// textures drawn in code
// ===================================================================
function woodTexture(base, dark, seed, planks) {
    const c = canvas(512, 512), g = c.getContext('2d'), r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    const n = planks || 6, w = 512 / n;
    for (let i = 0; i < n; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,220,170'},${0.04 + r() * 0.08})`;
        g.fillRect(i * w, 0, w, 512);
        for (let k = 0; k < 26; k++) {
            g.strokeStyle = `rgba(30,12,4,${0.08 + r() * 0.14})`;
            g.lineWidth = 0.6 + r() * 1.6;
            g.beginPath();
            let x = i * w + r() * w;
            g.moveTo(x, 0);
            for (let y = 0; y <= 512; y += 32) { x += (r() - 0.5) * 3; g.lineTo(x, y); }
            g.stroke();
        }
        g.fillStyle = dark; g.fillRect(i * w, 0, 2, 512);
    }
    return c;
}
function feltTexture(color, seed) {
    const c = canvas(256, 256), g = c.getContext('2d'), r = rng(seed);
    g.fillStyle = color; g.fillRect(0, 0, 256, 256);
    const d = g.getImageData(0, 0, 256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
        const k = (r() - 0.5) * 33;
        d.data[i] += k; d.data[i + 1] += k; d.data[i + 2] += k;
    }
    g.putImageData(d, 0, 0);
    return c;
}
function carpetTexture() {
    const c = canvas(256, 256), g = c.getContext('2d');
    g.drawImage(feltTexture('#461522', 39), 0, 0);
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) {
        g.strokeStyle = '#672629'; g.lineWidth = 4;
        const x = 64 + k * 128, y = 64 + j * 128;
        g.beginPath(); g.moveTo(x, y - 44); g.lineTo(x + 44, y); g.lineTo(x, y + 44); g.lineTo(x - 44, y); g.closePath(); g.stroke();
        g.strokeStyle = '#763733'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 23, 0, TAU); g.stroke();
        g.fillStyle = '#9b6138'; g.fillRect(x - 4, y - 4, 8, 8);
    }
    g.fillStyle = 'rgba(28,8,16,.18)';
    for (let y = 0; y < 256; y += 3) g.fillRect(0, y, 256, 1);
    return c;
}
// the city at night: hills, domes and towers, lit windows, a bridge with a
// string of lights, the water. One long strip, slid past the portholes
function cityPanorama() {
    const W = 2048, H = 256, c = canvas(W, H), g = c.getContext('2d'), r = rng(1998);
    const sky = g.createLinearGradient(0, 0, 0, H * 0.6);
    sky.addColorStop(0, '#06112b'); sky.addColorStop(1, '#364c78');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(255,255,240,${0.3 + r() * 0.6})`; g.fillRect(r() * W, r() * H * 0.4, 1, 1); }
    // the moon, once
    g.fillStyle = '#f4efd8'; g.beginPath(); g.arc(1630, 44, 13, 0, TAU); g.fill();
    g.fillStyle = '#0d1330'; g.beginPath(); g.arc(1636, 40, 12, 0, TAU); g.fill();
    const shore = H * 0.62;
    // far hills
    g.fillStyle = '#121735';
    g.beginPath(); g.moveTo(0, shore);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, shore - 34 - sin(x / 170) * 14 - sin(x / 61) * 6);
    g.lineTo(W, shore); g.fill();
    // near shore: houses, a few domes and towers
    g.fillStyle = '#0b0e22';
    for (let x = 0; x < W;) {
        const w = 14 + r() * 26, h = 10 + r() * 30;
        g.fillRect(x, shore - h, w, h);
        for (let k = 0; k < 4; k++) if (r() < 0.55) { g.fillStyle = r() < 0.8 ? '#f2c661' : '#ffe9a8'; g.fillRect(x + 2 + r() * (w - 5), shore - h + 3 + r() * (h - 6), 2, 2); g.fillStyle = '#0b0e22'; }
        x += w + r() * 4;
    }
    const dome = (x, rad, towers) => {
        g.fillStyle = '#0b0e22';
        g.fillRect(x - rad * 1.3, shore - rad * 1.2, rad * 2.6, rad * 1.2);
        g.beginPath(); g.arc(x, shore - rad * 1.2, rad, PI, 0); g.fill();
        g.fillRect(x - 1, shore - rad * 2.4, 2, rad * 0.5);
        for (let t = 0; t < towers; t++) {
            const tx = x + (t % 2 ? 1 : -1) * rad * (1.6 + (t >> 1) * 0.7);
            g.fillRect(tx - 2, shore - rad * 3.1, 4, rad * 3.1);
            g.beginPath(); g.moveTo(tx - 3, shore - rad * 3.1); g.lineTo(tx, shore - rad * 3.9); g.lineTo(tx + 3, shore - rad * 3.1); g.fill();
            g.fillStyle = '#f7d27a'; g.fillRect(tx - 2, shore - rad * 2.4, 4, 1); g.fillStyle = '#0b0e22';
        }
        g.fillStyle = 'rgba(247,210,122,.5)'; g.fillRect(x - rad * 1.2, shore - rad * 0.6, rad * 2.4, 1);
    };
    dome(310, 22, 2); dome(780, 16, 4); dome(1410, 19, 2); dome(1890, 13, 2);
    // a tower with a cone roof on the far hill
    g.fillStyle = '#0b0e22'; g.fillRect(1100, shore - 70, 12, 50);
    g.beginPath(); g.moveTo(1096, shore - 70); g.lineTo(1106, shore - 92); g.lineTo(1116, shore - 70); g.fill();
    g.fillStyle = '#f2c661'; g.fillRect(1103, shore - 60, 3, 3);
    // the bridge: two towers, a cable, a deck, lights all along
    const bx0 = 470, bx1 = 1030, top = shore - 96, deck = shore - 36;
    g.strokeStyle = '#1c2246'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(bx0, shore); g.lineTo(bx0, top); g.moveTo(bx1, shore); g.lineTo(bx1, top); g.stroke();
    g.lineWidth = 2; g.strokeStyle = '#6386af';
    g.beginPath(); g.moveTo(bx0 - 160, deck + 6); g.quadraticCurveTo((bx0 + bx1) / 2, deck + 70 - 60, bx1 + 160, deck + 6); g.stroke();
    g.beginPath(); g.moveTo(bx0 - 160, deck); g.lineTo(bx0, top); g.quadraticCurveTo((bx0 + bx1) / 2, deck + 30, bx1, top); g.lineTo(bx1 + 160, deck); g.stroke();
    g.fillStyle = '#1c2246'; g.fillRect(bx0 - 160, deck, bx1 - bx0 + 320, 4);
    for (let x = bx0 - 150; x < bx1 + 160; x += 9) {
        g.fillStyle = (x / 9) % 3 < 1 ? '#7fd3ff' : '#f6e08a'; g.fillRect(x, deck - 2, 2, 2);
    }
    for (let k = 0; k <= 24; k++) {
        const t = k / 24, x = lerp(bx0, bx1, t), y = top + (deck + 30 - top) * 2 * t * (1 - t);
        g.fillStyle = '#7085ae'; g.fillRect(x, y, 1, deck - y);
        g.fillStyle = '#c5edff'; g.fillRect(x - 1, y, 3, 3);
    }
    // the water: dark, with long broken reflections
    const sea = g.createLinearGradient(0, shore, 0, H);
    sea.addColorStop(0, '#14294d'); sea.addColorStop(1, '#040b1c');
    g.fillStyle = sea; g.fillRect(0, shore, W, H - shore);
    for (const x of [310, bx0, 780, bx1, 1106, 1410, 1890]) {
        for (let i = 0; i < 45; i++) {
            g.fillStyle = x === bx0 || x === bx1 ? '#91deff99' : '#ffbd5899';
            g.fillRect(x - 8 + (r() - 0.5) * (12 + i), shore + 2 * i, 3 + 14 * r(), 1.5);
        }
    }
    for (let i = 0; i < 520; i++) {
        const x = r() * W, y = shore + 3 + Math.pow(r(), 1.6) * (H - shore - 4);
        g.fillStyle = r() < 0.75 ? `rgba(246,200,110,${0.25 + r() * 0.4})` : `rgba(140,210,255,${0.25 + r() * 0.3})`;
        g.fillRect(x, y, 3 + r() * 9, 1);
    }
    return c;
}
// a playing card: big index top left (it has to read across a table),
// a big pip in the middle, faces as a framed letter. Backs: ferry red
// with a lattice and an anchor
function cardAtlas() {
    const CW = 128, CH = 180, c = canvas(2048, 1024), g = c.getContext('2d');
    const round = (x, y, w, h, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
    for (let s = 0; s < 4; s++) for (let k = 0; k < 13; k++) {
        const x = k * CW, y = s * CH, red = s === 1 || s === 2, col = red ? '#c8141e' : '#141414';
        g.fillStyle = '#fbfaf4'; round(x + 1, y + 1, CW - 2, CH - 2, 12); g.fill();
        g.strokeStyle = '#9a9a9a'; g.lineWidth = 2; g.stroke();
        g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `bold ${RANKS[k] === '10' ? 46 : 54}px Tahoma, Arial, sans-serif`;
        g.fillText(RANKS[k], x + 33, y + 36);
        g.font = 'bold 40px Arial, sans-serif';
        g.fillText(SUITS[s], x + 33, y + 80);
        if (k >= 9 && k <= 11) {
            g.strokeStyle = col; g.lineWidth = 3;
            g.strokeRect(x + 58, y + 60, 56, 104);
            g.fillStyle = red ? '#fbe2c0' : '#e2e6f4'; g.fillRect(x + 60, y + 62, 52, 100);
            g.fillStyle = col; g.font = 'bold 50px Georgia, serif';
            g.fillText(RANKS[k], x + 86, y + 100);
            g.font = 'bold 30px Arial, sans-serif'; g.fillText(SUITS[s], x + 86, y + 142);
        } else {
            g.font = `bold ${k === 12 ? 86 : 70}px Arial, sans-serif`;
            g.fillText(SUITS[s], x + 84, y + 120);
        }
        g.save(); g.translate(x + CW - 20, y + CH - 22); g.rotate(PI);
        g.font = 'bold 26px Tahoma, Arial, sans-serif'; g.fillText(RANKS[k], 0, 0); g.restore();
    }
    // the back, at column 13 row 0
    const bx = 13 * CW, by = 0;
    g.fillStyle = '#fbfaf4'; round(bx + 1, by + 1, CW - 2, CH - 2, 12); g.fill();
    g.fillStyle = '#7d1420'; round(bx + 8, by + 8, CW - 16, CH - 16, 8); g.fill();
    g.save(); round(bx + 8, by + 8, CW - 16, CH - 16, 8); g.clip();
    g.strokeStyle = 'rgba(230,180,90,.45)'; g.lineWidth = 2;
    for (let d = -CH; d < CW + CH; d += 12) { g.beginPath(); g.moveTo(bx + d, by); g.lineTo(bx + d + CH, by + CH); g.moveTo(bx + d + CH, by); g.lineTo(bx + d, by + CH); g.stroke(); }
    g.restore();
    g.fillStyle = '#7d1420'; g.beginPath(); g.arc(bx + CW / 2, by + CH / 2, 30, 0, TAU); g.fill();
    g.strokeStyle = '#e6b45a'; g.lineWidth = 3; g.stroke();
    // the anchor
    const ax = bx + CW / 2, ay = by + CH / 2;
    g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(ax, ay - 18); g.lineTo(ax, ay + 18); g.moveTo(ax - 10, ay - 10); g.lineTo(ax + 10, ay - 10); g.stroke();
    g.beginPath(); g.arc(ax, ay + 4, 15, 0.15 * PI, 0.85 * PI); g.stroke();
    g.beginPath(); g.arc(ax, ay - 22, 4, 0, TAU); g.stroke();
    // a blank face for cards nobody may see turned the right way up (column 13, row 1)
    g.fillStyle = '#fbfaf4'; round(bx + 1, CH + 1, CW - 2, CH - 2, 12); g.fill();
    return { c, CW, CH };
}
// the rules on the 21 felt, around the arc
function feltRules21(lines, color) {
    const c = canvas(2048, 1024), g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 2048, 1024);
    const d = g.getImageData(0, 0, 2048, 1024), r = rng(21);
    for (let i = 0; i < d.data.length; i += 4) { const k = (r() - 0.5) * 42; d.data[i] += k; d.data[i + 1] += k; d.data[i + 2] += k; }
    g.putImageData(d, 0, 0);
    return c;
}

// ===================================================================
// the room
// ===================================================================
function buildRoom(scene, Q, M) {
    const room = new THREE.Group();
    // the table and the company hide much of the floor and walls
    room.renderOrder = 1;
    scene.add(room);
    const RW = 9, RD = 8, RH = 2.75;
    const panel = tex(woodTexture('#6b3a1c', '#2a1408', 7, 8), { repeat: [6, 1] });
    const wallMat = new THREE.MeshStandardMaterial({ map: panel, roughness: 0.62, metalness: 0.0 });
    const upper = new THREE.MeshStandardMaterial({ color: 0x856c55, roughness: 0.9 });
    const floorMat = new THREE.MeshBasicMaterial({ map: tex(carpetTexture(), { repeat: [14, 12] }), toneMapped: false });
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.8 });
    M.brass = new THREE.MeshStandardMaterial({ color: 0xc89a3a, roughness: 0.3, metalness: 0.85, emissive: 0x2a1a04 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), floorMat);
    ground.rotation.x = -PI / 2; room.add(ground);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), ceilMat);
    ceil.rotation.x = PI / 2; ceil.position.y = RH; room.add(ceil);
    for (let k = -3; k <= 3; k++) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(RW, 0.12, 0.16), wallMat);
        beam.position.set(0, RH - 0.06, k * 1.15); room.add(beam);
    }
    // four walls: wood below the rail, cream above
    const wall = (w, x, z, ry) => {
        const lo = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.6), wallMat);
        lo.position.set(x, 0.8, z); lo.rotation.y = ry; lo.receiveShadow = true; room.add(lo);
        const hi = new THREE.Mesh(new THREE.PlaneGeometry(w, RH - 1.6), upper);
        hi.position.set(x, 1.6 + (RH - 1.6) / 2, z); hi.rotation.y = ry; room.add(hi);
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, w, 8), M.brass);
        rail.rotation.z = PI / 2; rail.position.set(x, 1.0, z); rail.rotation.y = ry;
        const off = new THREE.Vector3(0, 0, 0.07).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        rail.position.add(off); room.add(rail);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.04), M.brass);
        trim.position.set(x, 1.6, z); trim.rotation.y = ry; trim.position.add(off.clone().multiplyScalar(0.2)); room.add(trim);
    };
    wall(RW, 0, -RD / 2, 0);
    wall(RW, 0, RD / 2, PI);
    wall(RD, -RW / 2, 0, PI / 2);
    wall(RD, RW / 2, 0, -PI / 2);
    // portholes: brass rings, the city sliding past behind them
    const pano = tex(cityPanorama());
    const views = [];
    const ringGeo = new THREE.TorusGeometry(0.27, 0.045, 10, Q.low ? 20 : 32);
    const glassGeo = new THREE.CircleGeometry(0.255, Q.low ? 20 : 32);
    const porthole = (x, y, z, ry, off) => {
        const t = pano.clone();
        t.wrapS = THREE.RepeatWrapping; t.repeat.set(0.16, 0.9); t.offset.set(off, 0.06);
        const m = new THREE.MeshBasicMaterial({ map: t });
        const glass = new THREE.Mesh(glassGeo, m);
        const ring = new THREE.Mesh(ringGeo, M.brass);
        const grp = new THREE.Group();
        grp.add(glass); grp.add(ring);
        for (let b = 0; b < 6; b++) {
            const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), M.brass);
            bolt.position.set(cos(b / 6 * TAU) * 0.33, sin(b / 6 * TAU) * 0.33, 0.01); grp.add(bolt);
        }
        grp.position.set(x, y, z); grp.rotation.y = ry;
        room.add(grp);
        views.push({ t, base: off });
    };
    const saloon = fitSaloon(room, M, wallMat, pano, tex, () => buildTea(M, Q));
    porthole(-RW / 2 + 0.03, 1.95, -1.6, PI / 2, 0.05);
    porthole(-RW / 2 + 0.03, 1.95, 1.2, PI / 2, 0.55);
    porthole(RW / 2 - 0.03, 1.95, -1.6, -PI / 2, 0.7);
    porthole(RW / 2 - 0.03, 1.95, 1.2, -PI / 2, 0.85);
    // a life ring on the back wall
    const ringMat = [new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.7 })];
    for (let q = 0; q < 4; q++) {
        const seg = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 10, PI / 2), ringMat[q % 2]);
        seg.rotation.z = q * PI / 2;
        seg.position.set(3.77, 1.88, -RD / 2 + 0.1); room.add(seg);
    }
    // the television in the corner: a 1998 set on a cabinet, flickering
    const tv = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.5), new THREE.MeshStandardMaterial({ map: tex(woodTexture('#4a2814', '#1c0c04', 3, 3)), roughness: 0.6 }));
    cab.position.y = 0.35; tv.add(cab);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.5 }));
    box.position.y = 0.95; tv.add(box);
    const tvC = canvas(128, 96);
    const tvT = tex(tvC);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.36), new THREE.MeshBasicMaterial({ map: tvT }));
    screen.position.set(0, 0.96, 0.252); tv.add(screen);
    for (let k = 0; k < 2; k++) {
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 8), M.brass);
        knob.rotation.x = PI / 2; knob.position.set(0.27, 0.8 + k * 0.06, 0.255); tv.add(knob);
    }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 4), M.brass);
    ant.position.set(-0.1, 1.38, 0); ant.rotation.z = 0.5; tv.add(ant);
    const ant2 = ant.clone(); ant2.position.x = 0.1; ant2.rotation.z = -0.5; tv.add(ant2);
    tv.position.set(RW / 2 - 0.46, 0, -2.24); tv.rotation.y = -PI / 3;
    room.add(tv);
    // benches along the sides
    const bench = new THREE.MeshStandardMaterial({ color: 0x6e1a20, roughness: 0.85 });
    [[-RW / 2 + 0.35, 0.6, PI / 2, 4.2], [RW / 2 - 0.35, 0.6, -PI / 2, 4.2]].forEach(([x, z, ry, w]) => {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, 0.55), bench);
        seat.position.set(x, 0.21, z); seat.rotation.y = ry; room.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 0.12), bench);
        back.position.set(x, 0.62, z); back.rotation.y = ry;
        back.position.add(new THREE.Vector3(0, 0, -0.24).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry)); room.add(back);
    });
    // a pool at the buffet, another by the windows
    const sconces = [[-2.94, 1.85, -2.41], [2.91, 1.87, -3.24]].map(([x, y, z]) => {
        const light = new THREE.PointLight(0xffad63, 2.15, 3.45, 2);
        light.position.set(x, y, z); room.add(light);
        return light;
    });
    let tvT0 = 0;
    const snow = rng(1998);
    function drawTv(t) {
        const g = tvC.getContext('2d');
        const phase = floor(t / 9) % 3;
        if (phase === 0) {
            // colour bars with the lounge's own caption
            const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
            bars.forEach((b, i) => { g.fillStyle = b; g.fillRect(i * 128 / 7, 0, 128 / 7 + 1, 70); });
            g.fillStyle = '#111'; g.fillRect(0, 70, 128, 26);
            g.fillStyle = '#fff'; g.font = '10px monospace'; g.fillText('NIGHT OWL TV', 26, 86);
        } else if (phase === 1) {
            // the weather over the strait, a wobbly line and a sun that is a moon
            g.fillStyle = '#0a2a6a'; g.fillRect(0, 0, 128, 96);
            g.strokeStyle = '#7fd0ff'; g.lineWidth = 3; g.beginPath();
            for (let x = 0; x <= 128; x += 4) g.lineTo(x, 50 + sin(x / 14 + t) * 10);
            g.stroke();
            g.fillStyle = '#ffe680'; g.beginPath(); g.arc(98, 22, 9, 0, TAU); g.fill();
            g.fillStyle = '#fff'; g.font = '10px monospace'; g.fillText('LODOS  8\u00b0C', 8, 88);
        } else {
            // snow, between channels
            const d = g.createImageData(128, 96);
            for (let i = 0; i < d.data.length; i += 4) { const v = (snow() * 255) | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
            g.putImageData(d, 0, 0);
        }
        g.fillStyle = 'rgba(0,0,0,.18)';
        for (let y = 0; y < 96; y += 3) g.fillRect(0, y, 128, 1);
        tvT.needsUpdate = true;
    }
    drawTv(0);
    flatten(room);
    // the fittings never move. leave their matrices alone when the lamp sways
    room.traverse(o => {
        if (o === room) return;
        o.updateMatrix(); o.matrixAutoUpdate = false;
    });
    const timber = new THREE.MeshBasicMaterial({ map: panel, color: 0xbd9880, toneMapped: false });
    return {
        group: room,
        quality(low, models) {
            floorMat.map.anisotropy = panel.anisotropy = low ? 1 : 4;
            floorMat.map.needsUpdate = panel.needsUpdate = true;
            room.traverse(o => {
                if (o.material === wallMat || o.material === timber) o.material = low ? timber : wallMat;
            });
            for (const light of sconces) light.visible = !low;
            if (models) saloon.quality(low);
        },
        update(t) {
            saloon.update(t);
            for (const v of views) v.t.offset.x = v.base + t * 0.0024;
            if (!Q.low && t - tvT0 > 0.12) { tvT0 = t; drawTv(t); }
        }
    };
}

// ===================================================================
// the tables
// ===================================================================
// cloth has no shine. on low, paint the pool of light into the nap once
// instead of running the whole lighting shader across the playing surface
function clothLight(felt, source, poker) {
    const lit = felt.material;
    let painted;
    return low => {
        if (!low) { felt.material = lit; return; }
        if (!painted) painted = new THREE.MeshBasicMaterial({ map: tex(canvas(source.width, source.height)), toneMapped: false });
        const g = painted.map.image.getContext('2d');
        g.drawImage(source, 0, 0);
        const x = source.width / 2, y = poker ? 512 : 340;
        const light = g.createRadialGradient(x, y, 0, x, y, x);
        light.addColorStop(0, poker ? '#72bd574d' : '#80dbec55');
        light.addColorStop(0.7, poker ? '#55953a33' : '#67c5f22a');
        light.addColorStop(1, '#04172055');
        g.fillStyle = light; g.fillRect(0, 0, source.width, source.height);
        painted.map.needsUpdate = true;
        felt.material = painted;
    };
}
function buildPokerTable(M, Q) {
    const g = new THREE.Group();
    const R = 1.05, RIM = 0.13;
    const cloth = canvas(1024, 1024), ink = cloth.getContext('2d');
    ink.fillStyle = ink.createPattern(feltTexture('#104735', 5), 'repeat');
    ink.fillRect(0, 0, 1024, 1024);
    ink.strokeStyle = '#d8ba76aa'; ink.lineWidth = 2;
    for (const r of [330, 459, 465]) {
        ink.beginPath(); ink.arc(512, 512, r, 0, TAU); ink.stroke();
    }
    ink.setLineDash([5, 10]);
    ink.beginPath(); ink.arc(512, 512, 452, 0, TAU); ink.stroke();
    const feltM = new THREE.MeshStandardMaterial({ map: tex(cloth), roughness: 1 });
    const railM = new THREE.MeshStandardMaterial({ color: 0x3a1c10, roughness: 0.45, metalness: 0.05 });
    const woodM = new THREE.MeshStandardMaterial({ map: tex(woodTexture('#5a2e14', '#24100a', 11, 4)), roughness: 0.55 });
    const seg = Q.low ? 40 : 72;
    const felt = new THREE.Mesh(new THREE.CylinderGeometry(R - RIM * 0.5, R - RIM * 0.5, 0.04, seg), feltM);
    felt.position.y = TABLE_Y - 0.02; felt.receiveShadow = true; g.add(felt);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(R - RIM * 0.4, RIM * 0.5, 12, seg), railM);
    rail.rotation.x = PI / 2; rail.position.y = TABLE_Y + 0.01; rail.castShadow = !Q.low; rail.receiveShadow = true; g.add(rail);
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.96, 0.12, seg, 1, true), woodM);
    apron.position.y = TABLE_Y - 0.08; g.add(apron);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, TABLE_Y - 0.1, 16), woodM);
    ped.position.y = (TABLE_Y - 0.1) / 2; g.add(ped);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.06, 24), woodM);
    foot.position.y = 0.03; g.add(foot);
    flatten(g);
    return { group: g, radius: R, edge: R - RIM, quality: clothLight(felt, cloth, true) };
}
function buildHalfMoon(M, Q, rules) {
    const g = new THREE.Group();
    const R = 1.25, cz = -0.6;          // the arc's centre sits on the dealer's straight edge
    const shape = new THREE.Shape();
    shape.moveTo(-R, 0);
    shape.absarc(0, 0, R, PI, 0, true);
    shape.lineTo(-R, 0);
    // the felt, with the rules round the arc
    // 2048 x 1024 over 2R x R: the same number of pixels to the metre both ways
    const PX = 1024 / R;
    const fc = canvas(2048, 1024);
    const fg = fc.getContext('2d');
    // the felt can be painted again when the shoe changes size
    function paint(rules) {
        fg.drawImage(feltRules21(rules, '#104966'), 0, 0);
        const ink = 'rgba(240,220,160,.95)';
        fg.fillStyle = ink; fg.strokeStyle = ink; fg.textAlign = 'center'; fg.textBaseline = 'middle';
        // the rules read from the straight edge, like the cards
        const arcText = (text, rad, size, spacing) => {
            fg.font = `bold ${size}px Georgia, serif`;
            const r = rad * PX;
            const ws = [...text].map(ch => fg.measureText(ch).width + (spacing || 0));
            const total = ws.reduce((x, y) => x + y, 0);
            let a = PI / 2 - total / r / 2;
            [...text].forEach((ch, i) => {
                const mid = a + ws[i] / r / 2;
                fg.save(); fg.translate(1024 + cos(mid) * r, sin(mid) * r); fg.rotate(mid + PI / 2); fg.fillText(ch, 0, 0); fg.restore();
                a += ws[i] / r;
            });
        };
        fg.lineWidth = 4;
        for (const radius of [1.11, 1.13]) {
            fg.beginPath(); fg.arc(1024, 0, radius * PX, 0.04, PI - 0.04); fg.stroke();
        }
        arcText(rules[0] || '', 0.6, 56, 6);
        arcText(rules[1] || '', 0.52, 38, 4);
        arcText(rules[2] || '', 0.46, 30, 3);
        fg.beginPath(); fg.arc(1024, 0, 0.416 * PX, PI * 0.16, PI * 0.84); fg.stroke();
        arcText('insurance pays 2 to 1', 0.36, 30, 2);
        // the betting spots, under each seat's cards
        fg.lineWidth = 5;
        for (let k = 0; k < 5; k++) {
            const a = PI * (0.18 + k * 0.16);
            fg.beginPath(); fg.arc(1024 + cos(a) * 0.9 * PX, sin(a) * 0.9 * PX, 0.075 * PX, 0, TAU); fg.stroke();
        }
    }
    paint(rules);
    const feltT = tex(fc);
    const geo = new THREE.ShapeGeometry(shape, Q.low ? 24 : 48);
    // ShapeGeometry's uvs are its x and y; bring them to 0..1
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + R) / (2 * R), 1 - uv.getY(i) / R);
    feltT.flipY = true;
    const felt = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: feltT, roughness: 0.95 }));
    felt.rotation.x = -PI / 2;
    felt.position.set(0, TABLE_Y, cz); felt.receiveShadow = true;
    // the arc goes toward the players (+z)
    felt.scale.y = -1;
    felt.geometry.computeVertexNormals();
    g.add(felt);
    const railM = new THREE.MeshStandardMaterial({ color: 0x3a1c10, roughness: 0.45 });
    const rail = new THREE.Mesh(new THREE.TorusGeometry(R, 0.06, 10, Q.low ? 24 : 48, PI), railM);
    rail.rotation.x = PI / 2; rail.position.set(0, TABLE_Y + 0.01, cz); rail.castShadow = !Q.low; g.add(rail);
    const woodM = new THREE.MeshStandardMaterial({ map: tex(woodTexture('#5a2e14', '#24100a', 13, 4)), roughness: 0.55 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2 * R + 0.1, 0.1, 0.08), woodM);
    back.position.set(0, TABLE_Y - 0.03, cz - 0.03); g.add(back);
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.12, Q.low ? 24 : 48, 1, true, -PI / 2, PI), woodM);
    apron.position.set(0, TABLE_Y - 0.07, cz); g.add(apron);
    for (const x of [-0.8, 0.8, 0]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, TABLE_Y - 0.12, 10), woodM);
        leg.position.set(x, (TABLE_Y - 0.12) / 2, cz + (x ? 0.35 : 0.95)); g.add(leg);
    }
    // the chip tray and the shoe on the dealer's side
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.14), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 }));
    tray.position.set(-0.65, TABLE_Y + 0.015, cz + 0.12); g.add(tray);
    const shoe = new THREE.Group();
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a1a1a, roughness: 0.5 }));
    sb.position.y = 0.055; shoe.add(sb);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.02, 0.05), M.brass);
    lip.position.set(0, 0.03, 0.16); shoe.add(lip);
    shoe.position.set(0.91, TABLE_Y, cz + 0.15); shoe.rotation.y = -PI / 2;
    g.add(shoe);
    flatten(g);
    const quality = clothLight(felt, fc, false);
    return { group: g, radius: R, cz, shoe, quality, rules: lines => { paint(lines); feltT.needsUpdate = true; quality(Q.low); } };
}

// a chair: wood frame and a red velvet seat, facing the table
function buildChair(M) {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.44), M.velvet);
    seat.position.y = 0.46; seat.castShadow = true; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.06), M.velvet);
    back.position.set(0, 0.76, 0.22); back.castShadow = true; g.add(back);
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.2], [0.2, 0.2]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.44, 6), M.chairWood);
        leg.position.set(x, 0.22, z); g.add(leg);
    }
    return g;
}
// a tulip tea glass on a saucer
function buildTea(M, Q) {
    const g = new THREE.Group();
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.022 + sin(t * PI * 1.1 + 0.2) * 0.008 - t * 0.004 + (t > 0.8 ? (t - 0.8) * 0.04 : 0), t * 0.09)); }
    const glass = new THREE.Mesh(new THREE.LatheGeometry(pts, Q.low ? 8 : 14), M.glass);
    glass.position.y = 0.006; g.add(glass);
    const teaPts = pts.slice(0, 8).map(p => new THREE.Vector2(p.x * 0.92, p.y));
    const tea = new THREE.Mesh(new THREE.LatheGeometry(teaPts, Q.low ? 8 : 14), M.tea);
    tea.position.y = 0.007; g.add(tea);
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.008, Q.low ? 12 : 20), M.saucer);
    g.add(saucer);
    return g;
}

// ===================================================================
// cards and chips
// ===================================================================
function makeCardKit(atlasInfo) {
    const atlas = tex(atlasInfo.c);
    atlas.anisotropy = 8;
    const front = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.55 });
    const geos = new Map();
    const geoFor = (col, row) => {
        const key = col + ':' + row;
        if (geos.has(key)) return geos.get(key);
        const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
        const u0 = col * atlasInfo.CW / 2048, u1 = (col + 1) * atlasInfo.CW / 2048;
        const v1 = 1 - row * atlasInfo.CH / 1024, v0 = 1 - (row + 1) * atlasInfo.CH / 1024;
        const uv = geo.attributes.uv;
        uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
        geos.set(key, geo);
        return geo;
    };
    const backGeo = geoFor(13, 0);
    const edgeGeo = new THREE.BoxGeometry(CARD_W * 0.98, 0.0012, CARD_H * 0.98);
    const edgeM = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7 });
    return {
        make() {
            const g = new THREE.Group();
            const f = new THREE.Mesh(geoFor(13, 1), front);
            f.rotation.x = -PI / 2; f.position.y = 0.0007; g.add(f);
            const b = new THREE.Mesh(backGeo, front);
            b.rotation.x = PI / 2; b.position.y = -0.0007; g.add(b);
            const e = new THREE.Mesh(edgeGeo, edgeM); g.add(e);
            g.userData.front = f; g.userData.back = b; g.userData.edge = e;
            return g;
        },
        face(card, code) {
            card.userData.front.geometry = code >= 0 ? geoFor(code % 13, (code / 13) | 0) : geoFor(13, 1);
        }
    };
}
function makeChipKit(scene, Q) {
    const c = canvas(256, 32), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 32);
    g.fillStyle = '#ddd';
    for (let k = 0; k < 8; k++) g.fillRect(k * 32 + 4, 0, 12, 32);
    const side = tex(c);
    const t = canvas(64, 64), tg = t.getContext('2d');
    tg.fillStyle = '#fff'; tg.fillRect(0, 0, 64, 64);
    tg.strokeStyle = '#d8d8d8'; tg.lineWidth = 5; tg.beginPath(); tg.arc(32, 32, 21, 0, TAU); tg.stroke();
    tg.setLineDash([6, 6]); tg.lineWidth = 6; tg.beginPath(); tg.arc(32, 32, 29, 0, TAU); tg.stroke();
    const top = tex(t);
    const geo = new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, Q.low ? 10 : 18);
    const mats = [new THREE.MeshStandardMaterial({ map: side, roughness: 0.5 }), new THREE.MeshStandardMaterial({ map: top, roughness: 0.45 }), new THREE.MeshStandardMaterial({ map: top, roughness: 0.45 })];
    const CAP = Q.low ? 500 : 900;
    const inst = new THREE.InstancedMesh(geo, mats, CAP);
    inst.castShadow = !Q.low;
    inst.receiveShadow = true;
    inst.count = 0;
    inst.frustumCulled = false;
    scene.add(inst);
    const colors = DENOMS.map(d => new THREE.Color(d[1]));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    // single loose chips in the air
    const flyMats = DENOMS.map(d => mats.map(m => { const x = m.clone(); x.color = new THREE.Color(d[1]); return x; }));
    return {
        inst, geo, flyMats, colors,
        // amount to piles of chips: [[denomIndex, count], ...]
        split(amount) {
            const out = [];
            let a = Math.max(0, Math.floor(amount));
            for (let i = 0; i < DENOMS.length && a > 0; i++) {
                const n = Math.floor(a / DENOMS[i][0]);
                if (n) { out.push([i, n]); a -= n * DENOMS[i][0]; }
            }
            return out;
        },
        rebuild(stacks) {
            let n = 0;
            for (const st of stacks) {
                if (!st.amount || st.hidden) continue;
                const piles = this.split(st.amount);
                let col = 0;
                for (const [d, cnt] of piles) {
                    // tall stacks split into more columns
                    let left = Math.min(cnt, 60);
                    while (left > 0) {
                        const h = Math.min(left, 15);
                        const ox = (col % 3) * CHIP_R * 2.15 - CHIP_R * 2.15, oz = Math.floor(col / 3) * CHIP_R * 2.15;
                        const off = new THREE.Vector3(ox, 0, oz).applyAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw || 0);
                        for (let k = 0; k < h && n < CAP; k++) {
                            p.set(st.x + off.x + sin(k * 2.1 + col) * 0.0015, TABLE_Y + CHIP_H * (k + 0.5), st.z + off.z + cos(k * 1.7) * 0.0015);
                            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), k * 0.7 + col);
                            m4.compose(p, q, s);
                            inst.setMatrixAt(n, m4);
                            inst.setColorAt(n, colors[d]);
                            n++;
                        }
                        left -= h; col++;
                    }
                }
            }
            inst.count = n;
            inst.instanceMatrix.needsUpdate = true;
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        }
    };
}

// ===================================================================
// the people
// ===================================================================
// DOT-98's face: a green pixel face on a black screen, by mood
function drawDotFace(c, mood, t) {
    const g = c.getContext('2d');
    const W = c.width, H = c.height, P = 6;           // one face pixel
    if (mood === 'bsod') {
        g.fillStyle = '#0000aa'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#c0c0c0'; g.fillRect(W / 2 - 30, 12, 60, 10);
        g.fillStyle = '#0000aa'; g.font = 'bold 9px monospace'; g.textAlign = 'center'; g.fillText('DOT-98', W / 2, 20);
        g.fillStyle = '#fff';
        for (let k = 0; k < 5; k++) g.fillRect(14, 32 + k * 11, 30 + ((k * 37) % 70), 4);
        if (floor(t * 2) % 2) g.fillRect(14, 32 + 5 * 11, 6, 6);
        return;
    }
    g.fillStyle = '#06140a'; g.fillRect(0, 0, W, H);
    const px = (x, y, w, h) => g.fillRect(W / 2 + x * P, H / 2 + y * P, (w || 1) * P - 1, (h || 1) * P - 1);
    g.fillStyle = '#39ff5a';
    g.shadowColor = '#39ff5a'; g.shadowBlur = 6;
    const blink = (t % 4.3) < 0.12;
    if (mood === 'think') {
        // a loading spinner, and the eyes looking up
        px(-4, -4, 2, 1); px(2, -4, 2, 1);
        for (let k = 0; k < 8; k++) {
            const a = k / 8 * TAU + floor(t * 10) / 8 * TAU;
            g.globalAlpha = 0.25 + 0.75 * (k / 8);
            g.fillRect(W / 2 + cos(a) * 14 - 3, H / 2 + 12 + sin(a) * 14 - 3, 6, 6);
        }
        g.globalAlpha = 1;
    } else {
        // the eyes
        if (mood === 'nervous') {
            // eyes that won't keep still, a wobbly mouth and a drop of sweat
            const dx = [-1, 0, 1, 0][floor(t * 2.6) % 4];
            px(-4 + dx, -3, 2, 2); px(2 + dx, -3, 2, 2);
            for (let k = 0; k < 8; k++) px(-4 + k, 2 + (k % 2), 1, 1);
            g.fillStyle = '#8fdcff'; g.shadowColor = '#8fdcff';
            px(6, -5 + floor(t * 3) % 3, 1, 2);
            g.shadowBlur = 0;
            g.fillStyle = 'rgba(0,0,0,.22)';
            for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
            return;
        }
        if (mood === 'smug') { px(-5, -3, 3, 1); px(2, -3, 3, 1); px(-5, -4, 1, 1); px(4, -4, 1, 1); }
        else if (blink) { px(-5, -2, 3, 1); px(2, -2, 3, 1); }
        else if (mood === 'sad' || mood === 'lose') { px(-4, -3, 2, 2); px(2, -3, 2, 2); px(-5, -4, 1, 1); px(5, -4, 1, 1); }
        else { px(-4, -3, 2, 2); px(2, -3, 2, 2); }
        // the mouth
        const talking = mood === 'talk' && floor(t * 9) % 2;
        if (mood === 'grin' || mood === 'cheer') { px(-5, 1, 1, 1); px(5, 1, 1, 1); px(-4, 2, 9, 1); px(-3, 3, 7, 1); }
        else if (mood === 'smug') { px(-1, 2, 5, 1); px(4, 1, 1, 1); }
        else if (mood === 'sad' || mood === 'lose') { px(-3, 3, 7, 1); px(-4, 4, 1, 1); px(4, 4, 1, 1); }
        else if (talking) { px(-3, 1, 7, 1); px(-3, 2, 1, 2); px(3, 2, 1, 2); px(-3, 4, 7, 1); }
        else if (mood === 'talk') { px(-3, 2, 7, 1); }
        else { px(-4, 2, 1, 1); px(4, 2, 1, 1); px(-3, 3, 7, 1); }
    }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(0,0,0,.22)';
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
}

// A body made of parts, with pivots where joints are. pose() moves them.
// Units are metres, origin at the floor under the seat, facing +z
function standIn(key, M, Q) {
    const root = new THREE.Group();
    const seg = Q.low ? 8 : 14;
    const mat = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.75 }, o || {}));
    // the patron's egg and joe's ball are glossy; people are skin
    const skin = key === 'patron' ? mat(0xf7f5ef, { roughness: 0.22 }) : key === 'crazyjoe' ? mat(0xffc81a, { roughness: 0.18 }) : mat(0xc98d68, { roughness: 0.6 });
    const gold = mat(0xd4af37, { roughness: 0.3, metalness: 0.75 });
    const glove = mat(0xf6f6f2, { roughness: 0.55 });
    const cast = o => { o.traverse(m => { if (m.isMesh) { m.castShadow = !Q.low; } }); return o; };
    const C = {
        reed: { coat: 0x1f2a4a, trouser: 0x4a4a4c, shirt: 0xece4d0, w: 1.18 },
        dot98: { coat: 0xe0d8bf, trouser: 0xb9b19a, shirt: 0xd6cfb4, w: 1.0 },
        patron: { coat: 0xffffff, trouser: 0x17171c, shirt: 0xf4f2ea, w: 1.32 },
        crazyjoe: { coat: 0xffffff, trouser: 0x5a3a20, shirt: 0xf1e8d2, w: 0.74 },
        guest: { coat: 0x5a6f88, trouser: 0x30343c, shirt: 0xd0d0d0, w: 1.0 }
    }[key] || { coat: 0x777777, trouser: 0x333333, shirt: 0xdddddd, w: 1 };
    let coatM = mat(C.coat);
    if (key === 'patron') {
        // black pinstripe
        const c = canvas(64, 64), g = c.getContext('2d');
        g.fillStyle = '#17171c'; g.fillRect(0, 0, 64, 64);
        g.fillStyle = 'rgba(205,205,215,.38)'; for (let x = 2; x < 64; x += 8) g.fillRect(x, 0, 1, 64);
        coatM = new THREE.MeshStandardMaterial({ map: tex(c, { repeat: [3, 2] }), roughness: 0.6 });
    } else if (key === 'crazyjoe') {
        // mustard and brown checks
        const c = canvas(64, 64), g = c.getContext('2d');
        g.fillStyle = '#c9962e'; g.fillRect(0, 0, 64, 64);
        g.fillStyle = '#6b4a1e'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) g.fillRect(x * 16, y * 16, 16, 16);
        g.fillStyle = 'rgba(255,230,150,.25)'; for (let k = 0; k < 4; k++) { g.fillRect(k * 16 + 7, 0, 2, 64); g.fillRect(0, k * 16 + 7, 64, 2); }
        coatM = new THREE.MeshStandardMaterial({ map: tex(c, { repeat: [3, 3] }), roughness: 0.8 });
    }
    const trouserM = mat(C.trouser);
    const W = C.w;
    // the hips sit on the chair, the torso leans a little toward the table
    const hips = new THREE.Group(); hips.position.set(0, 0.5, -0.02); root.add(hips);
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34 * W, 0.12, 0.26), trouserM); pelvis.position.y = 0.02; hips.add(pelvis);
    // thighs forward, shins down
    for (const sx of [-1, 1]) {
        const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.07 * W, 0.32, 4, seg), trouserM);
        thigh.rotation.x = PI / 2; thigh.position.set(sx * 0.09 * W, 0.0, 0.2); hips.add(thigh);
        const lx = sx * (key === 'crazyjoe' ? 0.075 : 0.09 * W);
        const shin = new THREE.Mesh(new THREE.CapsuleGeometry(key === 'crazyjoe' ? 0.042 : 0.055, 0.34, 4, seg), key === 'dot98' ? mat(0xd6cfb4) : trouserM);
        shin.position.set(lx, -0.25, 0.38); hips.add(shin);
        if (key === 'crazyjoe') {
            // cropped trousers over striped socks
            const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.13, 10), mat(0xf4efe2)); sock.position.set(lx, -0.37, 0.38); sock.userData.keep = true; hips.add(sock);
            for (const y of [-0.33, -0.355]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.012, 10), mat(0xb0202a)); r.position.set(lx, y, 0.38); hips.add(r); }
        }
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.2), key === 'dot98' ? mat(0x8a8a8a) : key === 'crazyjoe' ? mat(0x5a3418, { roughness: 0.7 }) : mat(0x111111, { roughness: 0.35 }));
        shoe.position.set(lx, -0.46, 0.43); hips.add(shoe);
        // toe caps: gold for the patron, cream wingtips for joe
        if (key === 'patron') { const cap = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.05, 0.05), gold); cap.position.set(lx, -0.465, 0.515); hips.add(cap); }
        if (key === 'crazyjoe') { const cap = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.074, 0.08), mat(0xeee4c8)); cap.position.set(lx, -0.46, 0.475); hips.add(cap); }
    }
    const spine = new THREE.Group(); spine.position.y = 0.06; hips.add(spine);
    let torso;
    if (key === 'dot98') {
        // a beige tower for a body: floppy slot, vents, the power light
        torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.26), coatM);
        torso.position.y = 0.24; spine.add(torso);
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.01), mat(0x222222)); slot.position.set(0, 0.38, 0.131); spine.add(slot);
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.01), mat(0xcfc7ad)); bay.position.set(0, 0.3, 0.131); spine.add(bay);
        for (let k = 0; k < 5; k++) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.008, 0.01), mat(0x6a6452)); v.position.set(0, 0.12 - k * 0.02, 0.131); spine.add(v); }
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshStandardMaterial({ color: 0x40ff60, emissive: 0x20ff40, emissiveIntensity: 2 }));
        led.position.set(0.12, 0.38, 0.13); spine.add(led);
        root.userData.led = led;
    } else {
        const geo = new THREE.CapsuleGeometry(0.16 * W, 0.26, 6, seg);
        torso = new THREE.Mesh(geo, coatM);
        torso.scale.set(1, 1, 0.72); torso.position.y = 0.24; spine.add(torso);
        // the shirt or the turtleneck showing at the collar
        // joe has a thin yellow neck, no collar to speak of
        const v = key === 'crazyjoe' ? new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.05, seg), mat(C.shirt)) : new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.12, seg), mat(C.shirt)); v.position.set(0, key === 'crazyjoe' ? 0.45 : 0.47, 0.0); spine.add(v);
        if (key === 'reed') {
            // brass buttons, two rows
            for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) {
                const b = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), M.brass); b.position.set(sx * 0.06, 0.34 - k * 0.09, 0.12); spine.add(b);
            }
        } else if (key === 'patron') {
            // double-breasted: a white shirt in the v, the black tie and its gold clip, six gold buttons,
            // gold-edged lapels, the pocket square, the watch chain across the waistcoat
            const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.02), mat(0xf4f2ea)); shirt.position.set(0, 0.41, 0.105); spine.add(shirt);
            const tie = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.15, 0.01), mat(0x070707, { roughness: 0.3 })); tie.position.set(0, 0.4, 0.118); spine.add(tie);
            const clip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.012), gold); clip.position.set(0, 0.39, 0.124); spine.add(clip);
            for (const sx of [-1, 1]) {
                const lap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.2, 0.012), gold); lap.position.set(sx * 0.06, 0.4, 0.12); lap.rotation.z = sx * 0.32; spine.add(lap);
            }
            for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) {
                const btn = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), gold); btn.position.set(sx * 0.055, 0.3 - k * 0.07, 0.125); spine.add(btn);
            }
            const sq = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.04, 3), gold); sq.position.set(0.12, 0.4, 0.1); sq.rotation.z = PI; spine.add(sq);
            const chain = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.0035, 4, 16, PI), gold); chain.position.set(0, 0.2, 0.128); chain.rotation.z = PI; spine.add(chain);
        } else if (key === 'crazyjoe') {
            // cream striped shirt, red braces, the red bow tie, an ace in the breast pocket
            const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.02), mat(0xf1e8d2)); shirt.position.set(0, 0.28, 0.095); spine.add(shirt);
            const stripeM = mat(0xc8b48a);
            for (const x of [-0.03, 0, 0.03]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.33, 0.004), stripeM); st.position.set(x, 0.28, 0.106); spine.add(st); }
            const red = mat(0xb0182a, { roughness: 0.5 });
            for (const sx of [-1, 1]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.32, 0.01), red); br.position.set(sx * 0.035, 0.27, 0.11); spine.add(br); }
            for (const sx of [-1, 1]) { const w = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.05, 4), red); w.rotation.z = sx * PI / 2; w.position.set(sx * 0.024, 0.47, 0.1); spine.add(w); }
            const knot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), red); knot.position.set(0, 0.47, 0.11); spine.add(knot);
            const ace = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.003), mat(0xfbfaf4)); ace.position.set(0.075, 0.4, 0.1); ace.rotation.z = -0.15; spine.add(ace);
            const pip = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 4), mat(0xb0182a)); pip.position.set(0.075, 0.405, 0.103); spine.add(pip);
        } else if (key === 'guest') {
            const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 6, seg), mat(0xe0c060)); stripe.rotation.x = PI / 2; stripe.position.y = 0.3; spine.add(stripe);
        }
    }
    cast(spine);
    // the neck and the head
    const neck = new THREE.Group(); neck.position.y = 0.53; spine.add(neck);
    const head = new THREE.Group(); head.position.y = 0.06; neck.add(head);
    const face = {};
    if (key === 'dot98') {
        // a crt monitor for a head, with a live face on the screen
        const shell = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.28), coatM); shell.position.set(0, 0.15, -0.02); head.add(shell);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.12), coatM); back.position.set(0, 0.14, -0.2); head.add(back);
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.24, 0.02), mat(0xcfc7ad)); bezel.position.set(0, 0.16, 0.12); head.add(bezel);
        const fc = canvas(128, 96);
        drawDotFace(fc, 'idle', 0);
        const ft = tex(fc);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.195), new THREE.MeshBasicMaterial({ map: ft }));
        scr.position.set(0, 0.165, 0.132); head.add(scr);
        const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.06, 10), coatM); stand.position.y = -0.01; head.add(stand);
        face.dot = { c: fc, t: ft, mood: 'idle', until: 0, drawnAt: -1 };
    } else if (key === 'patron') {
        // a big white egg, under a black fedora. our own face: two small dark ovals (his right one
        // behind the monocle, a little raised), a waxed moustache with the tips turned up, a small closed smile
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.15, seg + 4, seg + 2), skin);
        egg.scale.set(0.92, 1.25, 0.92); egg.position.y = 0.17; head.add(egg);
        const eyeM = mat(0x141414, { roughness: 0.3 });
        for (const sx of [-1, 1]) {
            const raised = sx < 0 ? 0.012 : 0;
            const e = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), eyeM); e.scale.set(0.8, 1.35, 0.5); e.userData.sy = 1.35;
            e.position.set(sx * 0.045, 0.2 + raised, 0.132); e.userData.keep = true; head.add(e);
            (face.eyes = face.eyes || []).push(e);
        }
        const mono = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.004, 6, 18), gold); mono.position.set(-0.045, 0.212, 0.136); head.add(mono);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.05 }));
        lens.position.set(-0.045, 0.212, 0.138); lens.userData.keep = true; head.add(lens);
        const chainM = gold;
        const ch = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.0022, 4, 14, PI * 0.55), chainM); ch.position.set(-0.075, 0.15, 0.115); ch.rotation.set(0, 0.5, PI * 0.95); head.add(ch);
        const musM = mat(0x2a1a10, { roughness: 0.4 });
        for (const sx of [-1, 1]) {
            const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.045, 4, 8), musM); m.rotation.z = sx * 1.85; m.position.set(sx * 0.024, 0.13, 0.14); head.add(m);
            const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.02, 4, 6), musM); tip.rotation.z = sx * 0.35; tip.position.set(sx * 0.052, 0.143, 0.135); head.add(tip);
        }
        const jaw = new THREE.Group(); jaw.position.set(0, 0.105, 0.138); head.add(jaw);
        const smile = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0026, 4, 10, PI * 0.7), mat(0x5a3a2a)); smile.rotation.z = PI + PI * 0.15 + 0.12; smile.position.x = 0.003; jaw.add(smile);
        face.jaw = jaw; face.jawY = 0.105;
        const hatM = mat(0x0c0c0e, { roughness: 0.55 });
        const hat = new THREE.Group();
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.012, seg + 4), hatM); hat.add(brim);
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.13, seg + 2), hatM); crown.position.y = 0.068; crown.scale.z = 0.88; hat.add(crown);
        const dent = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.16), mat(0x050506)); dent.position.y = 0.13; hat.add(dent);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.127, 0.127, 0.028, seg + 2), mat(0x1c1c1c, { roughness: 0.3 })); band.position.y = 0.022; band.scale.z = 0.88; hat.add(band);
        hat.position.set(0, 0.33, -0.005); hat.rotation.set(-0.06, 0, 0.08); head.add(hat);
    } else if (key === 'crazyjoe') {
        // a glossy yellow ball on a thin yellow neck, a green see-through visor,
        // googly eyes rolled up and off to one side under heavy lids, the crooked grin, the tongue out
        const neckM = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.1, 10), skin); neckM.position.y = 0.0; head.add(neckM);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, seg + 6, seg + 4), skin); ball.position.y = 0.2; head.add(ball);
        const white = mat(0xffffff, { roughness: 0.15 }), pupil = mat(0x101010, { roughness: 0.2 });
        const lidM = mat(0xe8a800, { roughness: 0.3 });
        for (const sx of [-1, 1]) {
            const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), white); e.scale.set(1, 1.1, 0.7); e.userData.sy = 1.1;
            e.position.set(sx * 0.052, 0.24, 0.13); e.userData.keep = true; head.add(e);
            (face.eyes = face.eyes || []).push(e);
            const pu = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), pupil); pu.position.set(sx * 0.052 + 0.017, 0.262, 0.157); head.add(pu);
            const lid = new THREE.Mesh(new THREE.SphereGeometry(0.043, 12, 6, 0, TAU, 0, PI * 0.42), lidM); lid.scale.set(1, 1.05, 0.75); lid.position.set(sx * 0.052, 0.242, 0.13); lid.rotation.x = 0.35; lid.rotation.z = sx * -0.15; head.add(lid);
        }
        const jaw = new THREE.Group(); jaw.position.set(0.01, 0.14, 0.142); jaw.rotation.z = -0.18; head.add(jaw);
        const grin = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.006, 5, 16, PI * 0.8), mat(0x6a2410)); grin.rotation.z = PI + PI * 0.1; grin.scale.y = 0.6; jaw.add(grin);
        const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat(0xe0405a, { roughness: 0.3 })); tongue.scale.set(1, 0.7, 0.6); tongue.position.set(0.04, -0.03, 0.008); jaw.add(tongue);
        face.jaw = jaw; face.jawY = 0.14;
        const visorM = new THREE.MeshStandardMaterial({ color: 0x1fa64a, transparent: true, opacity: 0.55, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
        const vband = new THREE.Mesh(new THREE.CylinderGeometry(0.163, 0.163, 0.035, seg + 6, 1, true), mat(0x178a3a, { roughness: 0.3 })); vband.position.y = 0.31; head.add(vband);
        // the peak: a half-disc flush with the band at the sides, reaching well out in front
        const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.166, 0.006, seg + 6, 1, false, -PI / 2, PI), visorM);
        peak.scale.z = 1.65; peak.position.set(0, 0.305, 0); peak.rotation.x = 0.3; peak.userData.keep = true; head.add(peak);
    } else {
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, seg + 2, seg), skin);
        skull.scale.set(0.95, 1.08, 1); skull.position.y = 0.11; head.add(skull);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skin); nose.scale.set(0.9, 1, 1.2); nose.position.set(0, 0.1, 0.105); head.add(nose);
        const eyeM = mat(0x161616, { roughness: 0.3 });
        for (const sx of [-1, 1]) {
            const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), eyeM); e.position.set(sx * 0.038, 0.13, 0.093); e.userData.keep = true; head.add(e);
            (face.eyes = face.eyes || []).push(e);
            const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skin); ear.scale.set(0.5, 1, 0.8); ear.position.set(sx * 0.1, 0.11, 0); head.add(ear);
        }
        const jaw = new THREE.Group(); jaw.position.set(0, 0.06, 0.08); head.add(jaw);
        const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, 0.01), mat(0x5a1a14)); jaw.add(mouth);
        face.jaw = jaw;
        if (key === 'reed') {
            // white walrus moustache, white hair at the sides, the captain's cap
            const mus = new THREE.Group();
            for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.05, 4, 8), mat(0xf4f2ec, { roughness: 0.9 })); m.rotation.z = sx * 1.2; m.position.set(sx * 0.03, -0.004, 0); mus.add(m); }
            mus.position.set(0, 0.075, 0.105); head.add(mus);
            for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mat(0xe8e6e0, { roughness: 0.95 })); h.scale.set(0.6, 0.9, 1); h.position.set(sx * 0.09, 0.15, -0.02); head.add(h); }
            const brow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.02), mat(0xe8e6e0)); brow.position.set(0, 0.155, 0.095); head.add(brow);
            const cap = new THREE.Group();
            const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.105, 0.06, seg + 2), mat(0xf6f4ee, { roughness: 0.6 })); crown.position.y = 0.04; cap.add(crown);
            const band = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.04, seg + 2), mat(0x111111)); cap.add(band);
            const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, seg, 1, false, -PI / 2, PI), mat(0x0c0c0c, { roughness: 0.25 }));
            visor.position.set(0, -0.015, 0.07); visor.rotation.x = 0.2; cap.add(visor);
            const badge = new THREE.Mesh(new THREE.CircleGeometry(0.018, 10), M.brass); badge.position.set(0, 0.01, 0.107); cap.add(badge);
            cap.position.set(0, 0.2, 0.0); cap.rotation.x = -0.08; head.add(cap);
        } else {
            const hair = new THREE.Mesh(new THREE.SphereGeometry(0.108, seg, seg), mat(0x3a2a1c)); hair.scale.set(1, 0.75, 1); hair.position.set(0, 0.16, -0.02); head.add(hair);
        }
    }
    cast(head);
    // arms: a shoulder pivot, the upper arm, an elbow pivot, the forearm, a hand
    const arms = {};
    for (const side of ['l', 'r']) {
        const sx = side === 'l' ? 1 : -1;       // the character's left is +x when facing +z
        const sh = new THREE.Group(); sh.position.set(sx * (key === 'dot98' ? 0.2 : key === 'crazyjoe' ? 0.15 : 0.18 * W), 0.44, 0); spine.add(sh);
        const armM = key === 'dot98' ? mat(0x8a8a8a, { roughness: 0.5 }) : coatM;
        const up = new THREE.Mesh(key === 'dot98' ? new THREE.CylinderGeometry(0.035, 0.035, 0.26, 10) : new THREE.CapsuleGeometry(0.052 * W, 0.18, 4, seg), armM);
        up.position.y = -0.13; sh.add(up);
        if (key === 'dot98') for (let k = 0; k < 5; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.006, 4, 10), mat(0x6e6e6e)); r.rotation.x = PI / 2; r.position.y = -0.04 - k * 0.045; sh.add(r); }
        const el = new THREE.Group(); el.position.y = -0.27; sh.add(el);
        // joe's sleeves are pushed up: a thin yellow forearm under a rolled cuff
        const fo = new THREE.Mesh(key === 'dot98' ? new THREE.CylinderGeometry(0.032, 0.032, 0.22, 10) : key === 'crazyjoe' ? new THREE.CapsuleGeometry(0.022, 0.18, 4, seg) : new THREE.CapsuleGeometry(0.045 * W, 0.17, 4, seg), key === 'crazyjoe' ? skin : armM);
        fo.position.y = -0.12; el.add(fo);
        if (key === 'crazyjoe') {
            const roll = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.016, 6, 12), coatM); roll.rotation.x = PI / 2; roll.position.y = -0.01; el.add(roll);
            if (side === 'l') { const ace = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.045, 0.032), mat(0xfbfaf4)); ace.position.set(0.026, -0.08, 0.0); ace.rotation.z = 0.1; el.add(ace); }
        }
        if (key === 'reed' || key === 'patron') { const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 10), mat(0xece4d0)); cuff.position.y = -0.22; el.add(cuff); }
        const gloved = key === 'patron' || key === 'crazyjoe';
        const hand = new THREE.Mesh(new THREE.SphereGeometry(key === 'dot98' ? 0.05 : key === 'crazyjoe' ? 0.05 : 0.042, 10, 8), key === 'dot98' ? mat(0xf4f4f4, { roughness: 0.5 }) : gloved ? glove : skin);
        hand.scale.set(0.9, 1.1, 0.7); hand.position.y = -0.26; el.add(hand);
        arms[side] = { sh, el, hand };
        cast(sh);
    }
    // the props: the captain's beads
    const props = {};
    if (key === 'reed') {
        const beads = new THREE.Group();
        const bm = new THREE.MeshStandardMaterial({ color: 0xd8862a, roughness: 0.25, emissive: 0x3a1800, transparent: true, opacity: 0.92 });
        for (let k = 0; k < 13; k++) { const a = k / 13 * TAU; const b = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), bm); b.position.set(sin(a) * 0.035, -0.04 - cos(a) * 0.05, 0); beads.add(b); }
        const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.04, 5), mat(0x8a1010)); tassel.position.y = -0.11; beads.add(tassel);
        beads.position.y = -0.03;
        arms.r.hand.add(beads);
        props.beads = beads;
    }
    flattenJoints(root);
    return { root, hips, spine, neck, head, arms, face, props, key };
}

// the clips as motion: a pose for any time t into the clip
// joints: spine (x lean, y twist), neck (x, y, z), l/r shoulders (x fwd, z out), elbows (x)
const REST = { spine: [0.08, 0, 0], neck: [0, 0, 0], ls: [-0.55, 0, 0.12], le: [-0.9], rs: [-0.55, 0, -0.12], re: [-0.9], jaw: 0, beads: 0 };
function poseOf(clip, t, key, ph) {
    const p = {
        spine: REST.spine.slice(), neck: REST.neck.slice(), ls: REST.ls.slice(), le: REST.le.slice(), rs: REST.rs.slice(), re: REST.re.slice(), jaw: 0, beads: 0
    };
    const breath = sin(t * 1.6 + ph) * 0.015;
    p.spine[0] += breath;
    switch (clip) {
        case 'idle': {
            p.neck[1] = sin(t * 0.37 + ph) * 0.12;
            p.neck[0] = sin(t * 0.23 + ph * 2) * 0.04;
            if (key === 'patron') {
                // fingers steepled over the waistcoat, chin up, watching you
                p.ls = [-0.75, 0.45, 0.2]; p.rs = [-0.75, -0.45, -0.2];
                p.le = [-1.35 + sin(t * 0.6) * 0.03]; p.re = [-1.35 - sin(t * 0.6) * 0.03];
                p.neck[0] = -0.08; p.spine[0] -= 0.05;
            } else if (key === 'reed') {
                // the beads go round his fingers, slowly
                p.rs = [-0.75, 0, -0.18]; p.re = [-1.2]; p.beads = sin(t * 1.1) * 0.4;
            } else if (key === 'crazyjoe') {
                // never still: the head wobbles, a hand flicks a card that is not there
                p.neck[2] = sin(t * 1.7 + ph) * 0.14; p.neck[0] += sin(t * 2.3) * 0.05;
                p.rs[0] += sin(t * 5.1) * 0.08; p.re[0] += abs(sin(t * 2.6)) * -0.2; p.spine[2] = sin(t * 1.1) * 0.05;
            } else if (key === 'dot98') {
                p.neck[1] = (floor(t * 0.5 + ph) % 3 - 1) * 0.12;
            }
            break;
        }
        case 'talk': {
            p.jaw = abs(sin(t * 11)) * 0.9;
            p.neck[0] = sin(t * 3.1) * 0.06; p.neck[1] += sin(t * 1.3) * 0.08;
            p.rs = [-0.95 + sin(t * 2.6) * 0.25, 0, -0.35]; p.re = [-1.1 + sin(t * 3.4) * 0.2];
            break;
        }
        case 'clap': {
            const c = abs(sin(t * 8));
            p.ls = [-1.2, 0.55 - c * 0.2, 0.15]; p.rs = [-1.2, -0.55 + c * 0.2, -0.15]; p.le = [-0.7]; p.re = [-0.7];
            p.jaw = 0.4; p.neck[0] = -0.08;
            break;
        }
        case 'lose': {
            const k = min(1, t / 0.6);
            p.spine[0] = lerp(0.08, 0.32, k); p.neck[0] = lerp(0, 0.45, k);
            p.ls = [-0.25, 0, 0.1]; p.rs = [-0.25, 0, -0.1]; p.le = [-0.4]; p.re = [-0.4];
            p.neck[1] = sin(t * 1.5) * 0.06;
            break;
        }
        case 'thumbs': {
            const k = min(1, t / 0.35);
            p.rs = [lerp(-0.55, -1.5, k), 0, -0.25]; p.re = [lerp(-0.9, -1.6, k)];
            p.neck[2] = -0.1; p.jaw = 0.25;
            break;
        }
        case 'no': {
            p.neck[1] = sin(t * 11) * 0.35 * max(0, 1 - t / 1.2);
            p.rs = [-1.0, 0, -0.2]; p.re = [-1.4]; p.rs[1] = sin(t * 9) * 0.25;
            break;
        }
        case 'think': {
            p.rs = [-1.25, 0.35, -0.1]; p.re = [-2.15]; p.neck = [0.08, 0.15, 0.12];
            if (key === 'reed') p.beads = sin(t * 3) * 0.5;
            break;
        }
        case 'cheer': {
            const b = abs(sin(t * 6)) * 0.25;
            p.ls = [-2.6 + b, 0, 0.45]; p.rs = [-2.6 + b, 0, -0.45]; p.le = [-0.3]; p.re = [-0.3];
            p.spine[0] = -0.05; p.neck[0] = -0.2; p.jaw = 0.8;
            break;
        }
        case 'beads': {
            // the tell: the beads come up and click through the fingers
            p.rs = [-1.25, 0.15, -0.15]; p.re = [-1.55]; p.beads = sin(t * 14) * 0.8;
            p.neck[0] = 0.12;
            break;
        }
    }
    return p;
}
function mixPose(a, b, w) {
    const o = {};
    for (const k in a) {
        if (Array.isArray(a[k])) o[k] = a[k].map((v, i) => lerp(v, b[k][i], w));
        else o[k] = lerp(a[k], b[k], w);
    }
    return o;
}

// A seated character, either the stand-in or a model, answering to clips
class Character {
    constructor(key, M, Q) {
        this.key = key;
        this.group = new THREE.Group();
        this.body = standIn(key, M, Q);
        this.group.add(this.body.root);
        this.clip = 'idle'; this.prev = 'idle';
        this.t = 0; this.since = 0; this.until = 0; this.prevPose = null;
        this.ph = key.length * 1.7;
        this.look = new THREE.Vector3(); this.lookTarget = null; this.lookYaw = 0; this.lookPitch = 0;
        this.mood = 'idle';
        this.model = null; this.mixer = null; this.actions = {};
        this.beadsUntil = 0;
        this.nervesUntil = 0;
    }
    // before a card comes: quick glances round the table and a tremor, for dur seconds
    nerves(dur) {
        this.nervesUntil = this.t + (dur || 2);
        this.setMood('nervous', dur || 2);
    }
    play(clip, dur) {
        if (!CLIPS.includes(clip) && clip !== 'beads') return;
        if (clip === 'beads') { this.beadsUntil = this.t + (dur || 1.4); return; }
        if (clip === this.clip && clip === 'idle') return;
        this.prevPose = this.lastPose;
        this.prev = this.clip;
        this.clip = clip;
        this.since = this.t;
        const base = { talk: 2.2, clap: 1.8, lose: 2.6, thumbs: 1.5, no: 1.3, think: 2.4, cheer: 2.0 }[clip] || 0;
        this.until = clip === 'idle' ? 0 : this.t + (dur || base);
        if (this.mixer) this.fadeModel(clip);
    }
    // a gltf model, when there is one: crossfade its clips by name
    useModel(gltf, info, THREEref) {
        const scene = gltf.scene;
        scene.traverse(o => {
            if (!o.isMesh) return;
            o.castShadow = true; o.receiveShadow = false;
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            // meshy's metal reads as black under a warm lamp
            ms.forEach(m => { if (m && 'metalness' in m) { m.metalness = Math.min(m.metalness, 0.1); m.roughness = Math.max(m.roughness, 0.5); } });
        });
        this.group.remove(this.body.root);
        this.group.add(scene);
        this.model = scene;
        this.mixer = new THREE.AnimationMixer(scene);
        const clips = info.clips || {};
        for (const c of CLIPS) {
            const name = clips[c];
            const clip = name && THREE.AnimationClip.findByName(gltf.animations, name);
            if (clip) this.actions[c] = this.mixer.clipAction(clip);
        }
        if (this.actions.idle) this.actions.idle.play();
        scene.traverse(o => { if (!this.headBone && o.isBone && /head/i.test(o.name) && !/top|end/i.test(o.name)) this.headBone = o; });
        scene.traverse(o => { if (!this.hipsBone && o.isBone && (/hips$/i.test(o.name) || !(o.parent && o.parent.isBone))) this.hipsBone = o; });
        scene.traverse(o => { if (!this.handBone && o.isBone && /(right|r_|_r\b|\.r\b).*hand|hand.*(right|_r\b|\.r\b)/i.test(o.name)) this.handBone = o; });
        // the props go with the model's hand, the face onto the screen
        if (this.body.props.beads && this.handBone) this.handBone.add(this.body.props.beads);
        if (this.body.face.dot) {
            let screenMesh = null;
            scene.traverse(o => { if (!screenMesh && o.isMesh && /screen|face|display|monitor/i.test(o.name + ' ' + (o.material && o.material.name))) screenMesh = o; });
            const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.165), new THREE.MeshBasicMaterial({ map: this.body.face.dot.t }));
            if (this.headBone) { scr.position.set(0, 0.12, 0.14); this.headBone.add(scr); }
            this.screen = scr;
        }
    }
    fadeModel(clip) {
        const next = this.actions[clip] || this.actions.idle;
        if (!next || next === this.current) return;
        next.reset();
        next.setLoop(clip === 'idle' || clip === 'talk' || clip === 'think' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        next.clampWhenFinished = true;
        next.play();
        if (this.current) this.current.crossFadeTo(next, 0.3, false);
        this.current = next;
    }
    update(dt) {
        this.t += dt;
        if (this.until && this.t > this.until) this.play('idle');
        // the head turns to whoever has the floor
        let yaw = this.lookTarget ? this.lookTarget.yaw : 0, pitch = this.lookTarget ? this.lookTarget.pitch : 0;
        const nervous = this.t < this.nervesUntil;
        if (nervous) {
            // nerves: a glance to one side, to the other, down at the felt, never still for long
            const k = floor(this.t * 1.9 + this.ph) % 4;
            yaw += [-0.34, 0.06, 0.3, -0.1][k];
            pitch += [0.05, 0.2, 0.02, 0.15][k];
        }
        this.lookYaw = lerp(this.lookYaw, yaw, min(1, dt * (nervous ? 9 : 4)));
        this.lookPitch = lerp(this.lookPitch, pitch, min(1, dt * (nervous ? 9 : 4)));
        const tremor = nervous ? sin(this.t * 33) * 0.014 : 0;
        if (this.mixer) {
            this.mixer.update(dt);
            if (this.headBone) {
                // turn the head round the room's up and the body's right, whatever axes
                // the rig gave the bone; dot's whole head is a monitor, so it turns less
                // and hardly nods (a nodding box shows the camera its lid)
                const box = this.key === 'dot98';
                const bone = this.headBone, pq = bone.parent.getWorldQuaternion(_qa), gq = this.group.getWorldQuaternion(_qb);
                _qc.setFromEuler(_eu.set(this.lookPitch * (box ? 0.1 : 0.5), (this.lookYaw + tremor) * (box ? 0.45 : 0.8), tremor * 0.6, 'YXZ'));
                _qc.premultiply(gq).multiply(gq.invert());
                bone.quaternion.premultiply(_qc.premultiply(pq.clone().invert()).multiply(pq));
                if (box) {
                    // and its screen never tips below the horizon, whatever the clip does
                    const n = _va.set(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(_qb));
                    const down = Math.asin(clamp(-n.y, -1, 1)) - 0.05;
                    if (down > 0) {
                        _qc.setFromAxisAngle(_vb.crossVectors(n, _up).normalize(), down);
                        bone.quaternion.premultiply(_qc.premultiply(pq.clone().invert()).multiply(pq));
                    }
                }
            }
            if (this.hipsBone) {
                // the clips sit at different depths (idle and talk some 17 cm further back,
                // through the chair's back), so the hips stay over the seat
                const h = this.group.worldToLocal(this.hipsBone.getWorldPosition(_va));
                this.model.position.x += SEAT_HIPS.x - h.x;
                this.model.position.z += SEAT_HIPS.z - h.z;
            }
            if (this.body.props.beads) this.body.props.beads.rotation.z = this.t < this.beadsUntil ? sin(this.t * 14) * 0.8 : sin(this.t * 1.1) * 0.2;
        } else {
            const cur = poseOf(this.t < this.beadsUntil && this.clip === 'idle' ? 'beads' : this.clip, this.t - this.since, this.key, this.ph);
            const w = this.prevPose ? clamp((this.t - this.since) / 0.3, 0, 1) : 1;
            const p = w < 1 ? mixPose(this.prevPose, cur, ease(w)) : cur;
            this.lastPose = p;
            const B = this.body;
            B.spine.rotation.set(p.spine[0], p.spine[1], (p.spine[2] || 0) + (nervous ? sin(this.t * 2.3) * 0.03 : 0));
            B.neck.rotation.set(p.neck[0] + this.lookPitch, p.neck[1] + this.lookYaw + tremor, p.neck[2]);
            B.arms.l.sh.rotation.set(p.ls[0], p.ls[1], p.ls[2]); B.arms.l.el.rotation.x = p.le[0];
            B.arms.r.sh.rotation.set(p.rs[0], p.rs[1], p.rs[2]); B.arms.r.el.rotation.x = p.re[0];
            if (B.face.jaw) B.face.jaw.position.y = (B.face.jawY || 0.06) - p.jaw * 0.012, B.face.jaw.scale.y = 1 + p.jaw * 3;
            if (B.props.beads) B.props.beads.rotation.z = p.beads;
            if (B.face.eyes) { const bl = (this.t + this.ph) % 3.7 < 0.1 ? 0.15 : 1; B.face.eyes.forEach(e => { e.scale.y = bl * (e.userData.sy || 1); }); }
        }
        const d = this.body.face.dot;
        if (d) {
            const mood = this.t < d.until ? d.mood : (this.clip === 'talk' ? 'talk' : this.clip === 'think' ? 'think' : this.clip === 'cheer' || this.clip === 'clap' ? 'grin' : this.clip === 'lose' ? 'sad' : 'idle');
            if (this.t - d.drawnAt > 0.08 || mood !== d.last) { drawDotFace(d.c, mood, this.t); d.t.needsUpdate = true; d.drawnAt = this.t; d.last = mood; }
            if (this.body.root.userData.led) this.body.root.userData.led.material.emissiveIntensity = 1 + (sin(this.t * 20) > 0.6 && mood === 'think' ? 3 : 0);
        }
    }
    setMood(m, dur) {
        const d = this.body.face.dot;
        if (!d) return;
        d.mood = m; d.until = this.t + (dur || 2.5); d.drawnAt = -1;
    }
}

// ===================================================================
// the stage
// ===================================================================
export function createStage(canvasEl, opts) {
    opts = opts || {};
    const game = opts.game === 'twentyone' ? 'twentyone' : 'poker';
    const phoneish = Math.min(screen.width, screen.height) < 600 || /Mobi|Android/i.test(navigator.userAgent);
    let quality = opts.quality === 'low' || opts.quality === 'high' ? opts.quality : 'auto';
    const Q = { low: quality === 'low' || (quality === 'auto' && phoneish && !opts.forceHigh) };
    const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: !Q.low, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.readable || /[?&]readable=1/.test(location.search) });
    const dprCap = () => (Q.low ? Math.min(1, devicePixelRatio || 1) : Math.min(1.75, devicePixelRatio || 1));
    renderer.setPixelRatio(dprCap());
    renderer.shadowMap.enabled = !Q.low;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0705);
    scene.fog = new THREE.Fog(0x0c0705, 6, 13);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 30);

    const M = {
        velvet: new THREE.MeshStandardMaterial({ color: 0x7a1820, roughness: 0.9 }),
        chairWood: new THREE.MeshStandardMaterial({ color: 0x3a1c0c, roughness: 0.5 }),
        glass: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false }),
        tea: new THREE.MeshStandardMaterial({ color: 0xa8361a, roughness: 0.2, transparent: true, opacity: 0.85 }),
        saucer: new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.4 })
    };
    const room = buildRoom(scene, Q, M);
    const blackjack = game === 'twentyone';
    if (blackjack) room.group.rotation.y = PI;
    // spend reflection samples on shiny things, not on every pixel of cloth
    const reflections = cabinLight();
    function polish(m) {
        m.envMap = Q.low ? null : reflections;
        m.envMapIntensity = 0.56;
    }
    // clip, the coach, in the corner of the picture when the page asks for him
    const clip = makeHelper(renderer, camera, reflections);
    // the backs of the cast's faces and their fine bump maps cost a lot
    // for what fits on a phone. keep the painted colour and the lamp
    const costumes = new WeakMap();
    function dress(o) {
        if (!o.isSkinnedMesh) return;
        if (!costumes.has(o)) {
            const lit = o.material;
            const plain = new THREE.MeshLambertMaterial({ map: lit.map, color: lit.color });
            costumes.set(o, { lit, plain });
        }
        const { lit, plain } = costumes.get(o);
        polish(lit);
        o.material = Q.low ? plain : lit;
    }
    function dressRoom() {
        room.quality(Q.low, opts.models !== false);
        polish(M.glass); polish(M.brass);
        scene.traverse(dress);
    }
    dressRoom();

    // light: the lamp over the table (it sways with the swell), the room's glow
    const hemi = new THREE.HemisphereLight(0xa5c6ff, 0x71362e, Q.low ? 1.26 : 0.86);
    scene.add(hemi);
    const lampPivot = new THREE.Group(); lampPivot.position.set(0, 2.75, game === 'poker' ? 0 : -0.2); scene.add(lampPivot);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 4), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    cable.position.y = -0.35; lampPivot.add(cable);
    const shadeGeo = new THREE.CylinderGeometry(0.07, 0.3, 0.2, 24, 1, true);
    const shade = new THREE.Mesh(shadeGeo, new THREE.MeshStandardMaterial({ color: 0x125640, emissive: 0x0d3426, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide }));
    shade.position.y = -0.8; lampPivot.add(shade);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.297, 0.011, 6, 32), M.brass);
    lip.rotation.x = PI / 2; lip.position.y = -0.9; lampPivot.add(lip);
    const diffuser = new THREE.Mesh(new THREE.CircleGeometry(0.29, 32), new THREE.MeshBasicMaterial({ color: 0xffdb8f, side: THREE.DoubleSide, toneMapped: false }));
    diffuser.position.y = -0.904; diffuser.rotation.x = PI / 2; lampPivot.add(diffuser);
    const spot = new THREE.SpotLight(0xffdcaa, 10.5, 4, 1.04, 0.72, 1.8);
    spot.position.y = -0.85; lampPivot.add(spot);
    spot.target.position.set(0, -2.75 + TABLE_Y, 0); lampPivot.add(spot.target);
    spot.castShadow = !Q.low;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0004;
    spot.shadow.radius = 4;
    spot.shadow.camera.near = 0.5; spot.shadow.camera.far = 4;
    // a soft fill from the front so faces are not black against the lamp
    const fill = new THREE.DirectionalLight(0xffd5a8, 1.4);
    fill.position.set(-1.45, 1.6, blackjack ? -3 : 3); scene.add(fill);

    // the table and the seats
    const tableGroup = new THREE.Group(); scene.add(tableGroup);
    let tableInfo;
    const RULES21 = opts.rules || ['blackjack pays 3 to 2', 'dealer stands on all 17s', '6 decks \u00b7 double after split'];
    if (game === 'poker') { tableInfo = buildPokerTable(M, Q); }
    else { tableInfo = buildHalfMoon(M, Q, RULES21); }
    tableGroup.add(tableInfo.group);
    tableInfo.quality(Q.low);

    // poker counts from the near chair, 21 from the shoe
    let seatCount = game === 'poker' ? 6 : 5;
    let me = 0;
    let handsOf = [];             // 21: how many hands each spot plays
    const seatPos = [];           // {x, z, yaw (facing the table), anchors}
    function layoutSeats(n, meIdx) {
        seatCount = n; me = meIdx;
        seatPos.length = 0;
        for (let i = 0; i < n; i++) {
            if (game === 'poker') {
                // round the table, clockwise from above starting at the camera
                // the player gets the near side to themselves; the others
                // spread over the far half, where the camera sees their faces,
                // and the ones at the ends turn a little towards the player
                const k = (i - me + n) % n;
                const a = k === 0 ? 0 : n === 2 ? PI : (90 + (k - 1) * 180 / (n - 2)) * PI / 180;
                const R = 1.5;
                const x = -sin(a) * R, z = cos(a) * R;
                seatPos.push({ x, z, yaw: atan2(-x, -z) - (k ? sin(a) * 0.3 : 0), a, k });
            } else {
                // spots along the arc, first base on the players' right (+x)
                const a = PI * (0.18 + i * 0.16);
                const R = 1.68, cz = tableInfo.cz;
                const x = cos(a) * R, z = cz + sin(a) * R;
                // chairs turn part way towards the dealer; bets stay radial
                seatPos.push({ x, z, yaw: PI + (PI / 2 - a) * 0.61, a, k: i });
            }
        }
    }
    layoutSeats(seatCount, 0);
    // where things go on the felt for seat i
    function anchorPos(name) {
        const m = /^seat(\d+)\.(\w+?)(\d*)$/.exec(name);
        if (m) {
            const i = +m[1], what = m[2], k = m[3] ? +m[3] : 0, s = seatPos[i];
            if (!s) return null;
            if (game === 'poker') {
                const dir = new THREE.Vector3(-s.x, 0, -s.z).normalize();
                const side = new THREE.Vector3(dir.z, 0, -dir.x);
                const at = r => new THREE.Vector3(s.x + dir.x * r, TABLE_Y, s.z + dir.z * r);
                if (what === 'hole') return { p: at(0.78), yaw: s.yaw, side, dir };
                if (what === 'bet') return { p: at(0.98).add(side.clone().multiplyScalar(0.16)), yaw: s.yaw, side, dir };
                if (what === 'stack') return { p: at(0.62).add(side.clone().multiplyScalar(-0.2)), yaw: s.yaw, side, dir };
                if (what === 'button') return { p: at(0.72).add(side.clone().multiplyScalar(0.2)), yaw: s.yaw, side, dir };
                if (what === 'head') return { p: new THREE.Vector3(s.x * 1.0, 1.35, s.z * 1.0), yaw: s.yaw };
                if (what === 'plate') return { p: at(0.5).setY(TABLE_Y + 0.02), yaw: s.yaw };
            } else {
                const cz = tableInfo.cz;
                const dir = new THREE.Vector3(-s.x, 0, cz - s.z).normalize();
                const side = new THREE.Vector3(dir.z, 0, -dir.x);
                const R = 1.68;
                const spot = new THREE.Vector3(cos(s.a) * (R - 0.78), TABLE_Y, cz + sin(s.a) * (R - 0.78));
                const hands = 1;
                if (what === 'hand') {
                    // split hands side by side along the arc
                    return { p: spot.clone().add(dir.clone().multiplyScalar(0.1)).add(side.clone().multiplyScalar((k - ((handsOf[i] || 1) - 1) / 2) * 0.13)), yaw: s.yaw, side, dir, hands };
                }
                if (what === 'bet') return { p: spot.clone().add(side.clone().multiplyScalar(k * 0.13)).add(dir.clone().multiplyScalar(-0.06)), yaw: s.yaw, side, dir };
                if (what === 'stack') return { p: spot.clone().add(dir.clone().multiplyScalar(-0.17)).add(side.clone().multiplyScalar(-0.17)), yaw: s.yaw, side, dir };
                if (what === 'head') return { p: new THREE.Vector3(s.x, 1.35, s.z), yaw: s.yaw };
                if (what === 'plate') return { p: spot.clone().add(dir.clone().multiplyScalar(-0.32)), yaw: s.yaw };
            }
            return null;
        }
        if (game === 'poker') {
            if (name === 'board') return { p: new THREE.Vector3(0, TABLE_Y, -0.02), yaw: seatPos[0] ? seatPos[0].yaw : 0 };
            if (name === 'pot') return { p: new THREE.Vector3(0, TABLE_Y, -0.28).applyAxisAngle(new THREE.Vector3(0, 1, 0), seatPos[0] ? seatPos[0].a : 0), yaw: 0 };
            if (name === 'deck') return { p: new THREE.Vector3(0.36, TABLE_Y, -0.32), yaw: 0.3 };
            if (name === 'house') return { p: new THREE.Vector3(0, TABLE_Y, -0.28), yaw: 0 };
        } else {
            const cz = tableInfo.cz;
            if (name === 'dealer') return { p: new THREE.Vector3(0, TABLE_Y, cz + 0.17), yaw: PI };
            if (name === 'deck' || name === 'shoe') return { p: new THREE.Vector3(0.82, TABLE_Y + 0.1, cz + 0.15), yaw: -PI / 2 };
            if (name === 'house' || name === 'tray') return { p: new THREE.Vector3(-0.65, TABLE_Y + 0.02, cz + 0.12), yaw: 0 };
            if (name === 'discard') return { p: new THREE.Vector3(-0.62, TABLE_Y, cz + 0.2), yaw: 0.5 };
            if (name === 'rules') return { p: new THREE.Vector3(0, TABLE_Y, cz + 0.75), yaw: 0 };
        }
        return null;
    }

    // chairs, people, tea
    const chairs = [], teas = [];
    const people = {};          // seat index -> Character
    function placeFurniture() {
        chairs.forEach(c => scene.remove(c)); teas.forEach(t => scene.remove(t));
        chairs.length = 0; teas.length = 0;
        const all = new THREE.Group();
        seatPos.forEach((s, i) => {
            if (i !== me) {                     // the camera sits in this one
                const ch = buildChair(M);
                ch.position.set(s.x, 0, s.z);
                ch.rotation.y = s.yaw + PI;
                all.add(ch);
            }
            const tea = buildTea(M, Q);
            const a = anchorPos('seat' + i + '.stack');
            if (a) {
                // the first glass sits on the other side of the stack, clear of the shoe
                const p = a.p.clone().addScaledVector(a.side, blackjack && !i ? 0.32 : -0.14).addScaledVector(a.dir, blackjack ? 0 : 0.09);
                tea.position.set(p.x, TABLE_Y + 0.004, p.z);
            }
            tea.visible = false;
            scene.add(tea); teas.push(tea);
        });
        flatten(all);
        scene.add(all); chairs.push(all);
    }

    // the dealer in 21: a little brass automaton behind the table, no name
    let automaton = null;
    if (game === 'twentyone') {
        const a = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 16), M.brass); body.position.y = 1.0; a.add(body);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.75, 16), new THREE.MeshStandardMaterial({ color: 0x3a1c10, roughness: 0.5 })); base.position.y = 0.375; a.add(base);
        const headG = new THREE.Group(); headG.position.y = 1.36; a.add(headG);
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M.brass); headG.add(h);
        const eyeM = new THREE.MeshStandardMaterial({ color: 0x80e0ff, emissive: 0x40c0ff, emissiveIntensity: 2 });
        for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeM); e.position.set(sx * 0.05, 0.02, 0.115); headG.add(e); }
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0x1a1a1a })); hat.position.y = 0.16; headG.add(hat);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.01, 16), hat.material); brim.position.y = 0.11; headG.add(brim);
        const gear = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12), M.brass); gear.position.set(0, 1.05, 0.17); a.add(gear);
        const arms = [];
        for (const sx of [-1, 1]) {
            const sh = new THREE.Group(); sh.position.set(sx * 0.2, 1.18, 0); a.add(sh);
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8), M.brass); arm.position.y = -0.2; sh.add(arm);
            const glove = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.6 })); glove.position.y = -0.42; sh.add(glove);
            sh.rotation.x = -0.9;
            arms.push(sh);
        }
        a.position.set(-1.04, 0, tableInfo.cz - 0.26);
        a.scale.setScalar(0.77);
        a.rotation.y = 1.63;
        a.traverse(o => { if (o.isMesh) o.castShadow = !Q.low; });
        scene.add(a);
        automaton = { g: a, head: headG, arms, gear, busyUntil: 0 };
    }

    // ---- cards
    const kit = makeCardKit(cardAtlas());
    const cards = new Map();              // id -> card state
    const cardGroup = new THREE.Group(); scene.add(cardGroup);
    function cardTarget(anchor, k, n, o) {
        const a = anchorPos(anchor);
        if (!a) return null;
        const p = a.p.clone();
        const q = new THREE.Quaternion();
        if (anchor === 'board') {
            const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), seatPos[0] ? -seatPos[0].a : 0);
            const sideRot = new THREE.Vector3(cos(seatPos[0] ? seatPos[0].a : 0), 0, sin(seatPos[0] ? seatPos[0].a : 0));
            p.add(sideRot.multiplyScalar((k - 2) * (CARD_W + 0.012)));
            void side;
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(seatPos[0] ? seatPos[0].a : 0));
        } else if (/\.hole$/.test(anchor)) {
            p.add(a.side.clone().multiplyScalar((k - (n - 1) / 2) * CARD_W * 0.62));
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw + PI + (k - 0.5) * 0.12);
        } else if (/\.hand/.test(anchor)) {
            // fan to screen right, leaving the indices clear on the left
            p.add(a.dir.clone().multiplyScalar(k * 0.024)).add(a.side.clone().multiplyScalar(k * 0.041));
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw);
        } else if (anchor === 'dealer') {
            p.x -= (k - (n - 1) / 2) * min(0.15, 0.62 / max(1, n - 1));
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), PI);
        } else {
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw || 0);
        }
        p.y = TABLE_Y + 0.0015 + k * 0.0011;
        if (o && o.lift) p.y += o.lift;
        return { p, q };
    }
    const flipQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), PI);
    // a card: where it is going, from where, and whether it shows its face
    function moveCard(c, to, up, delay, dur, arc) {
        const now = clock;
        c.from = { p: c.obj.position.clone(), q: c.obj.quaternion.clone() };
        const tq = to.q.clone();
        if (!up) tq.multiply(flipQ);
        c.to = { p: to.p.clone(), q: tq };
        c.t0 = now + (delay || 0); c.dur = dur || 0.42; c.arc = arc === undefined ? 0.12 : arc;
        c.heavy = null;
    }
    function spawnCard(id, from) {
        const obj = kit.make();
        obj.traverse(o => { if (o.isMesh) o.castShadow = false; });
        const a = anchorPos(from || 'deck') || anchorPos('deck');
        obj.position.copy(a ? a.p : new THREE.Vector3()); obj.position.y += 0.02;
        obj.quaternion.copy(flipQ);
        cardGroup.add(obj);
        const c = { id, obj, code: -2, up: false, from: null, to: null, t0: 0, dur: 0, arc: 0 };
        cards.set(id, c);
        return c;
    }
    function dropCard(id, toAnchor) {
        const c = cards.get(id);
        if (!c) return;
        cards.delete(id);
        const a = anchorPos(toAnchor || (game === 'poker' ? 'deck' : 'discard'));
        const to = { p: a ? a.p.clone() : c.obj.position.clone(), q: c.obj.quaternion.clone() };
        to.p.y = TABLE_Y + 0.003;
        c.from = { p: c.obj.position.clone(), q: c.obj.quaternion.clone() };
        c.to = { p: to.p, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a ? a.yaw : 0).multiply(flipQ) };
        c.t0 = clock; c.dur = 0.45; c.arc = 0.08; c.dying = true; c.heavy = null;
        leaving.push(c);
    }
    const leaving = [];

    // ---- chips
    const chipKit = makeChipKit(scene, Q);
    const stacks = new Map();     // anchor -> {amount, shown}
    const flying = [];
    function flyChips(fromA, toA, amount, delay) {
        const a = anchorPos(fromA), b = anchorPos(toA);
        if (!a || !b) return 0;
        const piles = chipKit.split(amount);
        let n = 0;
        for (const [d, cnt] of piles) {
            for (let k = 0; k < Math.min(cnt, 3) && n < 8; k++, n++) {
                const m = new THREE.Mesh(chipKit.geo, chipKit.flyMats[d]);
                m.position.copy(a.p); m.position.y = TABLE_Y + 0.02;
                scene.add(m);
                flying.push({ m, from: a.p.clone(), to: b.p.clone(), t0: clock + (delay || 0) + n * 0.05, dur: 0.45 });
            }
        }
        return (delay || 0) + n * 0.05 + 0.45;
    }
    let chipsDirty = true;
    function rebuildChips() {
        const list = [];
        for (const [name, s] of stacks) {
            if (clock < s.showAt) { if (s.prev) { const a = anchorPos(name); if (a) list.push({ x: a.p.x, z: a.p.z, amount: s.prev, yaw: a.yaw }); } continue; }
            const a = anchorPos(name);
            if (a) list.push({ x: a.p.x, z: a.p.z, amount: s.amount, yaw: a.yaw });
        }
        chipKit.rebuild(list);
    }

    // ---- markers: the dealer button, the turn ring, the lesson's highlights
    const btnTex = (() => { const c = canvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#f8f6ee'; g.beginPath(); g.arc(32, 32, 31, 0, TAU); g.fill(); g.fillStyle = '#111'; g.font = 'bold 34px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('D', 32, 34); return tex(c); })();
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 20), [new THREE.MeshStandardMaterial({ color: 0xdedad0 }), new THREE.MeshStandardMaterial({ map: btnTex }), new THREE.MeshStandardMaterial({ color: 0xdedad0 })]);
    button.visible = false; scene.add(button);
    const btnAnim = { from: null, to: null, t0: 0 };
    const ringGeo = new THREE.RingGeometry(0.15, 0.175, 40);
    const turnRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.7, depthWrite: false }));
    turnRing.rotation.x = -PI / 2; turnRing.visible = false; scene.add(turnRing);
    const highlights = [];
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xffe94a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });

    // ---- the people
    const assets = { manifest: null, gltf: {}, loading: null, loader: null, errors: [] };
    function seatPerson(i, key) {
        if (people[i] && people[i].key === key) return;
        if (people[i]) { scene.remove(people[i].group); delete people[i]; }
        if (!key || i === me) { if (teas[i]) teas[i].visible = !!key && i !== me ? true : false; return; }
        const ch = new Character(key, M, Q);
        const s = seatPos[i];
        ch.group.position.set(s.x, key === 'dot98' ? 0.09 : 0, s.z);
        ch.group.rotation.y = s.yaw;
        // closer to the table than the chair's middle
        const dir = new THREE.Vector3(-s.x, 0, (game === 'poker' ? 0 : tableInfo.cz) - s.z).normalize();
        ch.group.position.add(dir.multiplyScalar(0.05));
        scene.add(ch.group);
        people[i] = ch;
        ch.seat = i;
        if (teas[i]) teas[i].visible = true;
        if (assets.gltf[key]) applyModel(ch, key);
    }
    function applyModel(ch, key) {
        const g = assets.gltf[key];
        if (!g || !g.gltf || ch.model) return;
        import('three/addons/utils/SkeletonUtils.js').then(SU => {
            const scene2 = SU.clone(g.gltf.scene);
            ch.useModel({ scene: scene2, animations: g.gltf.animations }, g.info, THREE);
            scene2.traverse(dress);
        }).catch(e => assets.errors.push(String(e && e.message || e)));
    }
    // the models, if somebody made them: manifest.json beside them
    function loadModels() {
        if (assets.loading) return assets.loading;
        const base = new URL('models/', import.meta.url).href;
        assets.loading = fetch(base + 'manifest.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(man => {
            assets.manifest = man;
            if (!man) return null;
            return import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
                const loader = new GLTFLoader();
                return Promise.all(Object.keys(man).map(key => new Promise(res => {
                    const info = man[key];
                    if (!info || !info.file) { res(); return; }
                    loader.load(base + info.file, gltf => {
                        assets.gltf[key] = { gltf, info };
                        Object.values(people).forEach(ch => { if (ch.key === key) applyModel(ch, key); });
                        res();
                    }, undefined, err => { assets.errors.push(key + ': ' + (err && err.message || err)); res(); });
                })));
            });
        });
        return assets.loading;
    }
    if (opts.models !== false) loadModels();

    // ---- poker from the player's chair, 21 from the straight edge
    // shot: a close-up the game asks for ({seat} or {board}), over the focus; shake: a card slammed down
    const cam = { yaw: 0, pitch: 0, dragYaw: 0, dragPitch: 0, focus: null, fx: 0, fy: 0, fz: 0, ready: false, shot: null, shake: 0 };
    let aspect = 1, W = 1, H = 1;
    function cameraBase() {
        const s = seatPos[me] || { x: 0, z: 1.5 };
        const portrait = aspect < 0.8;
        if (blackjack) {
            // see both ends of the arc past the dealer, with room below the
            // house cards for the player's panel on a tall screen
            const pos = new THREE.Vector3(0, portrait ? 2.38 : 2.08, portrait ? -3.16 : -2.43);
            const look = new THREE.Vector3(0, portrait ? 0.39 : 0.94, 0);
            return { pos, look };
        }
        const center = new THREE.Vector3(0, TABLE_Y, 0);
        const back = new THREE.Vector3(s.x, 0, s.z).normalize();
        const dist = portrait ? 2.5 : 2.3;
        const height = portrait ? 2.55 : 1.95;
        const pos = new THREE.Vector3(back.x * dist, height, back.z * dist);
        const look = center.clone().add(back.clone().multiplyScalar(portrait ? -0.25 : -0.2));
        look.y = portrait ? TABLE_Y - 0.15 : TABLE_Y + 0.22;
        return { pos, look };
    }
    function setFov() {
        // keep about the same width of table in view in any shape of window
        const hfov = blackjack ? (aspect < 0.8 ? 57 : 72) : 80;
        const v = 2 * Math.atan(Math.tan(hfov * PI / 360) / aspect) * 180 / PI;
        camera.fov = cam.fov = blackjack ? max(44, v) : aspect < 0.8 ? 80 : clamp(v, 40, 80);
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
    }
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    const _shotP = new THREE.Vector3();
    // the part of the picture's height the panel covers, at the bottom (the hud says)
    let reserveB = 0;
    const _fitU = new THREE.Vector3(), _fitF = new THREE.Vector3(), _fitV = new THREE.Vector3(), _fitH = new THREE.Vector3();
    // a close-up's picture fitted above the panel: how far it has to widen (s, the
    // tangent of the half-angle shrinks by it) and how far up its middle moves (o, a
    // part of the picture's height) so that the top of the head and the near edge of
    // the cards are both in the part the panel does not cover
    function fitShot(pos, look, zoom, ch, cards) {
        const tanV = Math.tan((cam.fov * (1 - 0.13 * zoom)) * PI / 360);
        const f = _fitF.copy(look).sub(pos).normalize();
        const u = _fitU.set(0, 1, 0).addScaledVector(f, -f.y).normalize();
        const t = p => { const v = _fitV.copy(p).sub(pos); return v.dot(u) / max(0.05, v.dot(f)) / tanV; };
        const head = _fitH.set(look.x, 1.5, look.z);
        if (ch) { (ch.headBone || ch.body.head).getWorldPosition(head); head.y += 0.22; }
        const tH = t(head);
        // the near edge of the cards: in from them toward the camera, a card's length
        const near = _fitV.set(pos.x - cards.x, 0, pos.z - cards.z).normalize().multiplyScalar(0.08).add(cards);
        const tC = t(near);
        const room = 1 - reserveB - 0.04 - 0.03;
        const s = clamp(room / max(0.01, 0.5 * (tH - tC)), 0.45, 1);
        const o = clamp(reserveB + 0.04 - 0.5 - 0.5 * s * tC, 0, 0.35);
        return { s, o };
    }
    function updateCamera(dt) {
        const b = cameraBase();
        let look = b.look.clone();
        // at poker the one whose turn it is gets the camera: it turns to them and
        // closes in a little (the fov), eased, so a move is watched, not glimpsed
        const shot = blackjack ? null : cam.shot;
        const on = !shot && cam.focus !== null && seatPos[cam.focus] && cam.focus !== me;
        let zoomTo = on ? 1 : 0, fitTo = null;
        const pos = b.pos.clone();
        if (shot && shot.board) {
            // in over the felt and down at it, where the card is coming
            const a = anchorPos('board');
            if (a) {
                look.copy(a.p);
                pos.lerp(_shotP.copy(a.p).setY(a.p.y + 1.05), aspect < 0.8 ? 0.25 : 0.42);
                zoomTo = aspect < 0.8 ? 1.2 : 2.1;
            }
        } else if (shot && seatPos[shot.seat] && shot.seat !== me) {
            // a close-up: in across the table to the face; at a showdown a little wider
            // and lower, the face and the two cards in front of it both in the picture
            const s = seatPos[shot.seat];
            const a = shot.cards ? anchorPos('seat' + shot.seat + '.hole') : null;
            const c = a ? anchorPos('board') : null;
            if (a && c) {
                // from over the middle of the table, facing them: the face, and the cards
                // turning over in front of it (a wide picture is a short one: aim lower)
                look.set(s.x, 1.12, s.z).lerp(a.p, aspect < 0.8 ? 0.7 : aspect > 1.9 ? 0.62 : 0.45);
                pos.set(c.p.x - (s.x - c.p.x) * 0.1, 1.3, c.p.z - (s.z - c.p.z) * 0.1);
                zoomTo = aspect < 0.8 ? 0.85 : aspect > 1.9 ? 1.1 : 1.5;
                fitTo = fitShot(pos, look, zoomTo, people[shot.seat], a.p);
            } else {
                look.set(s.x, 1.08, s.z);
                pos.lerp(look, aspect < 0.8 ? 0.36 : 0.55);
                pos.y = max(pos.y, 1.4);
                zoomTo = aspect < 0.8 ? 1.6 : 2.8;
            }
        } else if (on) {
            const s = seatPos[cam.focus];
            const head = new THREE.Vector3(s.x, 1.0, s.z);
            look.lerp(head, blackjack ? 0.08 : aspect < 0.8 ? 0.2 : 0.36);
        } else if (cam.focusPoint) look.lerp(cam.focusPoint, 0.3);
        if (!blackjack && cam.fov) {
            const z0 = cam.zoom || 0;
            cam.zoom = z0 + (zoomTo - z0) * min(1, dt * (shot ? 2.8 : 1.6));
            // (eased the same way: the widening and the lift for the panel)
            const kf = min(1, dt * (shot ? 2.8 : 1.6)), fs = cam.fitS || 1, fo = cam.fitO || 0;
            cam.fitS = fs + ((fitTo ? fitTo.s : 1) - fs) * kf;
            cam.fitO = fo + ((fitTo ? fitTo.o : 0) - fo) * kf;
            if (!fitTo && cam.fitS > 0.999 && cam.fitO < 0.001) { cam.fitS = 1; cam.fitO = 0; }
            let fov = cam.fov * (1 - 0.13 * cam.zoom);
            if (cam.fitS < 1) fov = 2 * Math.atan(Math.tan(fov * PI / 360) / cam.fitS) * 180 / PI;
            if (abs(fov - camera.fov) > 0.01 || abs(cam.fitO - (cam.offO || 0)) > 0.0005) {
                camera.fov = fov;
                if (cam.fitO > 0) camera.setViewOffset(aspect, 1, 0, cam.fitO, aspect, 1); else camera.clearViewOffset();
                cam.offO = cam.fitO;
                camera.updateProjectionMatrix();
            }
        }
        // the drag: yaw and pitch round the camera
        const dir = look.clone().sub(pos);
        dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), cam.dragYaw);
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
        dir.applyAxisAngle(right, cam.dragPitch);
        look = pos.clone().add(dir);
        const k = cam.ready ? min(1, dt * (shot ? 3.4 : 2.2)) : 1;
        camPos.lerp(pos, k); camLook.lerp(look, k);
        cam.ready = true;
        camera.position.copy(camPos);
        // the swell: the whole room moves a little, so the camera does too
        camera.position.y += sin(clock * 0.55) * 0.006;
        // and a card slammed down jolts it
        if (cam.shake > 0.0003) { camera.position.y += sin(clock * 95) * cam.shake; cam.shake *= max(0, 1 - dt * 9); } else cam.shake = 0;
        camera.lookAt(camLook);
        camera.rotation.z += sin(clock * 0.42) * 0.004;
        // let go of a drag and the view drifts back
        if (!dragging) { cam.dragYaw *= 1 - min(1, dt * 0.25); cam.dragPitch *= 1 - min(1, dt * 0.25); }
    }
    let dragging = false, dragX = 0, dragY = 0, dragId = null;
    canvasEl.addEventListener('pointerdown', e => { dragging = true; dragX = e.clientX; dragY = e.clientY; dragId = e.pointerId; try { canvasEl.setPointerCapture(e.pointerId); } catch (err) { } });
    canvasEl.addEventListener('pointermove', e => {
        if (!dragging || e.pointerId !== dragId) return;
        cam.dragYaw = clamp(cam.dragYaw + (e.clientX - dragX) * 0.004, -0.6, 0.6);
        cam.dragPitch = clamp(cam.dragPitch - (e.clientY - dragY) * 0.003, -0.25, 0.3);
        dragX = e.clientX; dragY = e.clientY;
    });
    const endDrag = () => { dragging = false; dragId = null; };
    canvasEl.addEventListener('pointerup', endDrag);
    canvasEl.addEventListener('pointercancel', endDrag);

    // ---- sizing and quality
    function resize() {
        const r = canvasEl.parentElement ? canvasEl.parentElement.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
        W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
        aspect = W / H;
        renderer.setSize(W, H, false);
        setFov();
    }
    resize();
    const perf = { frames: 0, acc: 0, samples: [], ms: 0, fps: 0, downgraded: false, mode: Q.low ? 'low' : 'high' };
    function setQuality(qv) {
        quality = qv;
        const low = qv === 'low' || (qv === 'auto' && phoneish && !opts.forceHigh);
        if (low === Q.low && qv !== 'auto') return;
        Q.low = low;
        dressRoom();
        tableInfo.quality(low);
        hemi.intensity = low ? 1.26 : 0.86;
        renderer.setPixelRatio(dprCap());
        renderer.shadowMap.enabled = !low;
        spot.castShadow = !low;
        scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
        perf.mode = low ? 'low' : 'high';
        resize();
    }

    // ===============================================================
    // sync: the table as the game sees it
    // model = { cards: { anchor: [code, ...] }, chips: { anchor: amount },
    //           button: seat, turn: seat, seats: [key|null], me, focus }
    // codes: 0..51 face up, -1 face down. A card keeps its id (anchor:k)
    // ===============================================================
    let lastModel = { cards: {}, chips: {} };
    function sync(model) {
        model = model || {};
        if (Array.isArray(model.handsOf)) handsOf = model.handsOf;
        if (Array.isArray(model.seats)) {
            if (model.seats.length !== seatCount || (model.me !== undefined && model.me !== me)) {
                layoutSeats(model.seats.length, model.me || 0);
                placeFurniture();
                Object.keys(people).forEach(i => { scene.remove(people[i].group); delete people[i]; });
                cam.ready = false;
            } else if (!chairs.length) placeFurniture();
            model.seats.forEach((key, i) => seatPerson(i, key));
        }
        if (!chairs.length) placeFurniture();
        // cards: new ones fly from the deck, gone ones go to the discard
        const want = new Map();
        const order = model.dealOrder || Object.keys(model.cards || {});
        for (const anchor of order) {
            const list = (model.cards || {})[anchor] || [];
            list.forEach((code, k) => want.set(anchor + ':' + k, { anchor, k, n: list.length, code }));
        }
        for (const anchor in model.cards || {}) if (!order.includes(anchor)) (model.cards[anchor] || []).forEach((code, k) => want.set(anchor + ':' + k, { anchor, k, n: model.cards[anchor].length, code }));
        let delay = 0, boardAt = 0;
        const sweepTo = model.sweepTo || null;
        // the board, when the game asks for it ({gap, dur} in seconds): each card on its own, slowly
        const reveal = game === 'poker' && model.reveal && model.reveal.dur > 0 ? model.reveal : null;
        // a showdown's hands ({at, dur, gap} in seconds): turned over slowly
        const flip = game === 'poker' && model.flip && model.flip.dur > 0 ? model.flip : null;
        let flipAt = flip ? flip.at : 0;
        for (const [id] of cards) if (!want.has(id)) dropCard(id, sweepTo);
        for (const [id, w] of want) {
            let c = cards.get(id);
            const fresh = !c;
            if (!c) c = spawnCard(id, game === 'poker' ? 'deck' : 'shoe');
            const up = w.code >= 0;
            const lift = model.peek && w.anchor === 'seat' + me + '.hole' ? 0.0 : 0;
            const to = cardTarget(w.anchor, w.k, w.n, { lift });
            if (!to) continue;
            if (w.code >= 0 && c.code !== w.code) kit.face(c.obj, w.code);
            // the player's own cards stand up a little toward the camera
            if (w.anchor === 'seat' + me + '.hole' && up) to.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.5)), to.p.y += 0.02;
            // (a board card's place does not depend on how many are out: a turn dealt while
            // the flop is still in the air on a slow stage must not snap it down)
            const changed = fresh || c.code !== w.code || c.anchor !== w.anchor || c.k !== w.k || (c.n !== w.n && w.anchor !== 'board');
            if (changed) {
                if (w.anchor === 'dealer') c.obj.scale.set(1.58, 1, 1.58);
                if (fresh && reveal && w.anchor === 'board' && up) {
                    moveCard(c, to, up, boardAt, reveal.dur, 0);
                    c.heavy = { landed: false };
                    if (onCard) setTimeout(() => onCard('deal'), boardAt * 1000);
                    boardAt += reveal.gap;
                } else if (fresh) { moveCard(c, to, up, delay, 0.42, 0.1); delay += 0.11; if (onCard) setTimeout(() => onCard('deal'), (delay - 0.11) * 1000); }
                else if (c.code !== w.code && flip && up && /\.hole$/.test(w.anchor)) {
                    // a showdown: the hand turns over slowly, one card and then the other
                    moveCard(c, to, up, flipAt, flip.dur, 0.16);
                    if (onCard) setTimeout(() => onCard('flip'), flipAt * 1000);
                    flipAt += flip.gap;
                }
                else if (c.code !== w.code) { moveCard(c, to, up, delay * 0.5, 0.4, 0.07); if (onCard) onCard('flip'); }
                else moveCard(c, to, up, 0, 0.3, 0.02);
            }
            c.code = w.code; c.anchor = w.anchor; c.k = w.k; c.n = w.n; c.up = up;
        }
        // chips: what left one pile flies to the one that grew
        const next = model.chips || {};
        const ups = [], downs = [];
        const names = new Set([...Object.keys(next), ...stacks.keys()]);
        for (const name of names) {
            const was = stacks.has(name) ? stacks.get(name).amount : 0, now = next[name] || 0;
            if (now > was) ups.push([name, now - was]);
            else if (now < was) downs.push([name, was - now]);
        }
        const fresh = !lastModel.chipsSeen;
        for (const [name, amt] of ups) {
            const src = fresh ? null : (downs.slice().sort((a, b) => b[1] - a[1])[0] || [model.chipSource || 'house'])[0];
            const s = stacks.get(name) || { amount: 0, prev: 0, showAt: 0 };
            s.prev = s.amount;
            s.amount = next[name];
            if (src && !/\.stack$/.test(name) || src && /\.stack$/.test(name) && !/\.stack$/.test(src)) {
                const t = flyChips(src, name, amt, 0);
                s.showAt = clock + t;
                if (onCard) onCard('chips');
            } else s.showAt = 0;
            stacks.set(name, s);
        }
        for (const [name, amt] of downs) {
            const s = stacks.get(name);
            if (!s) continue;
            s.prev = 0; s.amount = next[name] || 0; s.showAt = 0;
            if (!ups.length && !fresh && model.chipSink !== null) { flyChips(name, model.chipSink || 'house', amt, 0); if (onCard) onCard('chips'); }
            if (!s.amount) stacks.delete(name);
        }
        lastModel.chipsSeen = true;
        chipsDirty = true;
        // the button
        if (model.button !== undefined && model.button >= 0 && game === 'poker') {
            const a = anchorPos('seat' + model.button + '.button');
            if (a) {
                const to = a.p.clone(); to.y = TABLE_Y + 0.006;
                if (!button.visible) { button.position.copy(to); button.visible = true; }
                else if (button.position.distanceTo(to) > 0.01) { btnAnim.from = button.position.clone(); btnAnim.to = to; btnAnim.t0 = clock; }
            }
        }
        // whose turn
        if (model.turn !== undefined && model.turn >= 0) {
            const a = anchorPos(game === 'poker' ? 'seat' + model.turn + '.hole' : 'seat' + model.turn + '.hand' + (model.turnHand || 0));
            if (a) { turnRing.position.set(a.p.x, TABLE_Y + 0.002, a.p.z); turnRing.visible = true; }
        } else turnRing.visible = false;
        if (model.focus !== undefined) cam.focus = model.focus;
        lastModel = Object.assign(lastModel, { cards: model.cards || {}, chips: next });
    }
    let onCard = null;

    // ---- the lesson's highlights: rings under named places
    function highlight(names) {
        highlights.forEach(h => scene.remove(h));
        highlights.length = 0;
        (names || []).forEach(name => {
            const a = anchorPos(name);
            if (!a) return;
            const big = name === 'board' ? 0.36 : name === 'pot' ? 0.18 : name === 'dealer' ? 0.26 : 0.17;
            const m = new THREE.Mesh(new THREE.RingGeometry(big, big + 0.018, 48), hlMat);
            m.rotation.x = -PI / 2;
            m.position.set(a.p.x, TABLE_Y + 0.003, a.p.z);
            if (name === 'board') { m.scale.set(1, 0.42, 1); m.rotation.z = -(seatPos[0] ? seatPos[0].a : 0); }
            scene.add(m); highlights.push(m);
        });
    }

    // ---- screen positions for the page's bubbles and plates
    const v3 = new THREE.Vector3();
    function project(p) {
        v3.copy(p).project(camera);
        return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, on: v3.z < 1 && abs(v3.x) < 1.15 && abs(v3.y) < 1.15 };
    }
    function where(name) {
        if (name === 'clip.head') return clip.head(project);
        // board0..board4: the board's card spots
        const b = /^board(\d)$/.exec(name);
        if (b) { const t = cardTarget('board', +b[1], 5); return t ? project(t.p) : null; }
        // a showdown close-up: the seat's name (and the hand it shows) on its chest,
        // off the cards it is turning over and off its face
        const pl = /^seat(\d+)\.plate$/.exec(name);
        if (pl && cam.shot && cam.shot.cards && cam.shot.seat === +pl[1]) {
            const ch = people[+pl[1]], a = anchorPos('seat' + pl[1] + '.hole');
            if (ch && a) { const p = new THREE.Vector3(); (ch.headBone || ch.body.head).getWorldPosition(p); return project(p.lerp(a.p, 0.45)); }
        }
        if (/^seat\d+\.head$/.test(name)) {
            const i = +name.slice(4, name.indexOf('.'));
            const ch = people[i];
            if (ch) {
                const p = new THREE.Vector3();
                (ch.headBone || ch.body.head).getWorldPosition(p);
                p.y += ch.model ? 0.25 : 0.32;
                return project(p);
            }
        }
        const a = anchorPos(name);
        return a ? project(a.p) : null;
    }

    // ===============================================================
    // the loop
    // ===============================================================
    let clock = 0, last = performance.now(), raf = 0, paused = false, frameNo = 0;
    // behind another window: a frame a second, so the one on top gets the machine
    let slow = false, drewAt = 0;
    const tmpQ = new THREE.Quaternion();
    // a slow display or a throttled tab can miss every other tick even on
    // an empty page. after three slow samples check whether drawing really
    // took the budget. never wait on the gpu in the animation loop
    function checkLoad(start) {
        const gl = renderer.getContext();
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();       // send the fence now, not with the next frame
        const spent = performance.now() - start;
        setTimeout(() => {
            const busy = !fence || gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED;
            if (fence) gl.deleteSync(fence);
            if (quality !== 'auto' || Q.low || paused || document.hidden || gl.isContextLost()) return;
            if (busy || spent >= 20) {
                perf.downgraded = true;
                setQuality('low'); quality = 'auto';
            }
        }, max(0, 20 - spent));
    }
    function frame(now) {
        raf = requestAnimationFrame(frame);
        if (paused) { last = now; return; }
        if (slow && now - drewAt < 1000) return;
        drewAt = now;
        const start = performance.now();
        const dt = Math.min(slow ? 1 : 0.05, Math.max(0, (now - last) / 1000));
        last = now;
        clock += dt;
        frameNo++;
        // the lamp swings with the swell
        lampPivot.rotation.x = sin(clock * 0.55) * 0.035;
        lampPivot.rotation.z = sin(clock * 0.41 + 1) * 0.025;
        room.update(clock, dt);
        // cards in flight
        for (const c of cards.values()) stepCard(c);
        for (let i = leaving.length - 1; i >= 0; i--) {
            const c = leaving[i];
            if (stepCard(c)) { cardGroup.remove(c.obj); leaving.splice(i, 1); }
        }
        for (let i = flying.length - 1; i >= 0; i--) {
            const f = flying[i];
            const t = clamp((clock - f.t0) / f.dur, 0, 1);
            const e = ease(t);
            f.m.position.lerpVectors(f.from, f.to, e);
            f.m.position.y = TABLE_Y + 0.02 + sin(e * PI) * 0.12;
            f.m.visible = clock >= f.t0;
            if (t >= 1) { scene.remove(f.m); flying.splice(i, 1); chipsDirty = true; }
        }
        for (const s of stacks.values()) if (s.showAt && clock >= s.showAt) { s.showAt = 0; chipsDirty = true; }
        if (chipsDirty) { chipsDirty = false; rebuildChips(); }
        if (btnAnim.to) {
            const t = clamp((clock - btnAnim.t0) / 0.6, 0, 1);
            button.position.lerpVectors(btnAnim.from, btnAnim.to, ease(t));
            button.position.y = TABLE_Y + 0.006 + sin(t * PI) * 0.05;
            if (t >= 1) btnAnim.to = null;
        }
        if (turnRing.visible) turnRing.material.opacity = 0.45 + sin(clock * 5) * 0.25;
        highlights.forEach((h, i) => { h.material.opacity = 0.55 + sin(clock * 6 + i) * 0.35; });
        // the people: heads toward whoever has the floor
        for (const i in people) {
            const ch = people[i];
            let target = null;
            // they look at whoever acts, and otherwise at the player now and then
            const look = lookAt[i] !== undefined ? lookAt[i] : (cam.focus !== null && cam.focus !== +i ? cam.focus : ((clock + i * 3.1) % 9 < 5 ? me : 'table'));
            if (look !== null && look !== undefined) {
                const s = seatPos[ch.seat], t = look === 'table' ? { x: 0, z: game === 'poker' ? 0 : tableInfo.cz } : seatPos[look];
                if (t) {
                    const wy = atan2(t.x - s.x, t.z - s.z);
                    let yaw = wy - s.yaw;
                    while (yaw > PI) yaw -= TAU; while (yaw < -PI) yaw += TAU;
                    target = blackjack ? { yaw: clamp(yaw, -0.32, 0.32), pitch: -0.32 }
                        : { yaw: clamp(yaw, -1.0, 1.0), pitch: look === 'table' ? 0.35 : 0.05 };
                }
            }
            ch.lookTarget = target;
            ch.update(dt);
        }
        if (automaton) {
            const busy = clock < automaton.busyUntil;
            automaton.arms[0].rotation.x = -0.9 + (busy ? sin(clock * 9) * 0.25 : sin(clock * 0.8) * 0.03);
            automaton.arms[1].rotation.x = -0.9 + (busy ? -sin(clock * 9) * 0.2 : 0);
            automaton.head.rotation.y = sin(clock * 0.5) * 0.25;
            automaton.gear.rotation.z = clock * (busy ? 4 : 0.6);
        }
        updateCamera(dt);
        clip.frame(clock);
        renderer.render(scene, camera);
        clip.draw();
        // frame time, and the automatic low mode for slow machines (not counted while held back)
        if (slow) return;
        perf.acc += dt; perf.frames++;
        if (perf.acc >= 1) {
            perf.fps = perf.frames / perf.acc;
            perf.ms = 1000 * perf.acc / perf.frames;
            perf.samples.push(perf.ms);
            if (perf.samples.length > 30) perf.samples.shift();
            perf.acc = 0; perf.frames = 0;
            if (quality === 'auto' && !Q.low && !perf.downgraded && perf.samples.length >= 3 && perf.samples.slice(-3).every(x => x > 26) && !document.hidden) {
                checkLoad(start);
            }
        }
    }
    // a board card laid down the slow way: over from the deck face down, held up and turned
    // over in the air, then dropped flat, with a thud
    const _hp = new THREE.Vector3(), _hq = new THREE.Quaternion();
    function stepHeavy(c, t) {
        const travel = 0.4, turn = 0.8, hover = 0.17;
        _hp.copy(c.to.p); _hp.y += hover;
        _hq.copy(c.to.q).multiply(flipQ);
        if (t < travel) {
            const e = easeOut(t / travel);
            c.obj.position.lerpVectors(c.from.p, _hp, e);
            c.obj.quaternion.slerpQuaternions(c.from.q, _hq, e);
        } else if (t < turn) {
            const e = ease((t - travel) / (turn - travel));
            c.obj.position.copy(_hp); c.obj.position.y += sin(e * PI) * 0.035;
            c.obj.quaternion.slerpQuaternions(_hq, c.to.q, e);
        } else {
            const e = (t - turn) / (1 - turn);
            c.obj.position.lerpVectors(_hp, c.to.p, e * e);
            c.obj.quaternion.copy(c.to.q);
        }
        if (t >= 1 && !c.heavy.landed) {
            c.heavy.landed = true;
            cam.shake = 0.006;
            landed.push(clock);
            if (landed.length > 12) landed.shift();
            if (onCard) onCard('thud');
        }
    }
    const landed = [];
    function stepCard(c) {
        if (!c.to) return true;
        if (clock < c.t0) return false;
        const t = clamp((clock - c.t0) / c.dur, 0, 1);
        if (c.heavy) {
            stepHeavy(c, t);
            const { front, back, edge } = c.obj.userData;
            front.visible = t < 1 || c.up; back.visible = t < 1 || !c.up; edge.visible = t < 1 || !Q.low;
            if (t >= 1) { c.to = null; c.heavy = null; return true; }
            return false;
        }
        const e = easeOut(t);
        c.obj.position.lerpVectors(c.from.p, c.to.p, e);
        c.obj.position.y += sin(t * PI) * c.arc;
        tmpQ.slerpQuaternions(c.from.q, c.to.q, e);
        c.obj.quaternion.copy(tmpQ);
        // once flat, only the upper print is visible. bring the other side
        // and the edge back for the flip or the trip to the discard pile
        const { front, back, edge } = c.obj.userData;
        front.visible = t < 1 || c.up;
        back.visible = t < 1 || !c.up;
        edge.visible = t < 1 || !Q.low;
        if (t >= 1) { c.to = null; return true; }
        return false;
    }
    const lookAt = {};
    raf = requestAnimationFrame(frame);

    const api = {
        mode: '3d',
        game,
        sync,
        // a clip by name on the character in seat i (or by key)
        play(who, clip, dur) {
            const ch = typeof who === 'number' ? people[who] : Object.values(people).find(c => c.key === who);
            if (ch) ch.play(clip, dur);
        },
        mood(who, m, dur) {
            const ch = typeof who === 'number' ? people[who] : Object.values(people).find(c => c.key === who);
            if (ch) ch.setMood(m, dur);
        },
        tell(who) { api.play(who, 'beads', 1.6); },
        look(seat, target) { if (target === null || target === undefined) delete lookAt[seat]; else lookAt[seat] = target; },
        focus(seat) { cam.focus = seat; },
        // a close-up over the focus: {seat}, {board}, or null to give the camera back
        shot(s) { cam.shot = s && (s.board || s.seat !== undefined) ? s : null; },
        reserve(f) { reserveB = clamp(+f || 0, 0, 0.6); },
        nerves(seat, sec) { const ch = people[seat]; if (ch) ch.nerves(sec); },
        // the coach: {on, x, y, h} in parts of the picture (his feet, his height), {hop}
        helper(o) { return opts.models !== false && clip.set(o); },
        dealerBusy(sec) { if (automaton) automaton.busyUntil = clock + (sec || 0.8); },
        highlight,
        where,
        rules(lines) { if (tableInfo.rules && Array.isArray(lines)) tableInfo.rules(lines); },
        nudge(dx, dy) { cam.dragYaw = clamp(cam.dragYaw + dx, -0.6, 0.6); cam.dragPitch = clamp(cam.dragPitch + dy, -0.25, 0.3); },
        resize,
        quality(q) { if (q) setQuality(q); return { setting: quality, mode: perf.mode }; },
        pause(on) { paused = !!on; },
        slow(on) { on = !!on; if (on === slow) return; slow = on; perf.acc = 0; perf.frames = 0; },
        onSound(fn) { onCard = fn; },
        stats() {
            const s = perf.samples.slice(-10);
            return { mode: '3d', slow, fps: Math.round(perf.fps * 10) / 10, ms: Math.round(perf.ms * 10) / 10, avgMs: s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length * 10) / 10 : 0, quality: perf.mode, setting: quality, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, frames: frameNo, pixelRatio: renderer.getPixelRatio(), models: Object.keys(assets.gltf), modelErrors: assets.errors.slice(), helper: clip.stats() };
        },
        clips() {
            const o = {};
            for (const i in people) o[people[i].key] = { seat: +i, clip: people[i].clip, model: !!people[i].model, anims: Object.keys(people[i].actions).length, mood: people[i].body.face.dot ? (people[i].body.face.dot.last || 'idle') : undefined, nervous: people[i].t < people[i].nervesUntil };
            return o;
        },
        cardsOnTable() { return [...cards.values()].map(c => ({ id: c.id, code: c.code, up: c.up, moving: !!c.to })); },
        // what the camera is on, and the stage clock when each slow board card landed
        shotNow() { return cam.shot ? (cam.shot.board ? 'board' : 'seat' + cam.shot.seat) : ''; },
        landings() { return landed.slice(); },
        clock: () => clock,
        models: loadModels,
        renderer, scene, camera
    };
    return api;
}

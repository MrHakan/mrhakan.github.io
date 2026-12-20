// ===================================================================
// casino-preview.mjs — join/poker/preview.jpg and join/twentyone/preview.jpg
//
// What a chat app shows when somebody pastes a poker or 21 invite: the
// regulars themselves, big, at the table and looking at you (from across
// the poker table; from the dealer's side at 21), clip on the felt, and the
// game's name on a grey dialog. Drawn by the lounge itself, with the camera
// held where the shot wants it.
//
//   node .github/scripts/casino-preview.mjs [poker|twentyone]
//   PW_CHROMIUM=<chrome binary>: draw with it, on the gpu (else playwright's chromium)
// ===================================================================
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

// cam: where the camera stands, look: what it looks at, clip: his feet and
// height as parts of the picture
const SHOTS = {
    poker: {
        cam: [0, 1.42, 1.05], look: [0, 1.02, -0.9], fov: 48, clip: [0.5, 1.04, 0.5],
        title: 'poker 98', line: 'hold\u2019em with the regulars. pull up a chair.',
        // the far side of an eight-seat table: reed, patron | an empty chair | DOT-98, joe
        model() {
            const seats = Array(8).fill(null), k = [2, 3, 5, 6];
            ['reed', 'patron', 'dot98', 'crazyjoe'].forEach((key, j) => { seats[k[j]] = key; });
            const cards = { board: [38, 37, 36, 9, 22] }, chips = { pot: 1240 };
            k.forEach((i, j) => { cards['seat' + i + '.hole'] = [-1, -1]; chips['seat' + i + '.stack'] = [1400, 1900, 600, 2200][j]; });
            chips['seat3.bet'] = 200; chips['seat6.bet'] = 400;
            return { seats, me: 0, button: 2, turn: -1, focus: null, cards, chips };
        }
    },
    twentyone: {
        cam: [0, 1.7, -2.1], look: [0, 0.95, 0.7], fov: 50, clip: [0.5, 1.04, 0.45],
        title: '21 98', line: 'the brass dealer is shuffling. pull up a chair.',
        model() {
            return {
                seats: ['reed', 'dot98', null, 'crazyjoe', 'patron'], me: 2, handsOf: [1, 1, 1, 1, 1], turn: -1,
                cards: { dealer: [12, -1], 'seat0.hand0': [9, 25], 'seat1.hand0': [47, 7], 'seat3.hand0': [0, 11], 'seat4.hand0': [22, 33, 4], 'seat2.hand0': [38, 48] },
                chips: { 'seat0.bet0': 50, 'seat1.bet0': 200, 'seat3.bet0': 100, 'seat4.bet0': 20, 'seat2.bet0': 50, 'seat0.stack': 900, 'seat1.stack': 1200, 'seat3.stack': 1300, 'seat4.stack': 400 }
            };
        }
    }
};

const only = process.argv[2];
const gpu = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-audio-output'] } : { args: ['--disable-audio-output'] };
const browser = await chromium.launch(gpu);
try {
    for (const game of Object.keys(SHOTS)) {
        if (only && only !== game) continue;
        const S = SHOTS[game];
        // drawn at twice the size, shrunk into the card: smooth edges
        const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
        await ctx.route('**/*', r => r.request().url().startsWith(BASE) || r.request().url().startsWith('data:') ? r.continue() : r.abort());
        const p = await ctx.newPage();
        p.on('pageerror', e => console.log(game, 'pageerror', e.message));
        await p.goto(BASE + '/games/casino/lounge.html', { waitUntil: 'load' });
        await p.evaluate(async ([game, S, model]) => {
            const v = await LOUNGE.start({ game, quality: 'high', forceHigh: true, readable: true });
            // the camera is the shot's: set on every draw, and clip's rig goes with it
            const P = v.camera.position.clone().set(...S.cam), T = v.camera.position.clone().set(...S.look);
            const R = v.renderer, draw = R.render.bind(R);
            R.render = (s, c) => {
                c.position.copy(P); c.lookAt(T); c.fov = S.fov; c.updateProjectionMatrix();
                if (s !== v.scene && s.children[0]) { s.children[0].position.copy(c.position); s.children[0].quaternion.copy(c.quaternion); }
                draw(s, c);
            };
            v.sync(model);
            v.helper({ on: true, x: S.clip[0], y: S.clip[1], h: S.clip[2] });
            v.resize();
        }, [game, { cam: S.cam, look: S.look, fov: S.fov, clip: S.clip }, S.model()]);
        await p.waitForFunction(() => { const c = window.STAGE && STAGE.clips && STAGE.clips(); return c && Object.values(c).length >= 4 && Object.values(c).every(x => x.model); }, null, { timeout: 60000 });
        await p.waitForTimeout(2500);
        // everybody does something
        await p.evaluate(() => { const v = window.STAGE; v.mood('dot98', 'grin', 60); v.play('crazyjoe', 'cheer', 6); v.play('reed', 'thumbs', 6); v.play('patron', 'talk', 6); });
        await p.waitForTimeout(900);
        const shot = await p.screenshot({ type: 'png' });
        await ctx.close();
        const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
        await card.setContent(`<!doctype html><html><body style="margin:0;width:1200px;height:630px;position:relative;overflow:hidden;background:#000">
            <img src="data:image/png;base64,${shot.toString('base64')}" style="position:absolute;left:0;top:0;width:1200px;height:630px">
            <div style="position:absolute;left:36px;bottom:34px;background:#c0c0c0;border:2px solid;border-color:#fff #404040 #404040 #fff;padding:3px;box-shadow:4px 4px 0 rgba(0,0,0,.5);font-family:Tahoma,sans-serif">
                <div style="background:linear-gradient(90deg,#000080,#1084d0);color:#fff;padding:5px 10px;font:bold 26px Tahoma,sans-serif">${S.title}</div>
                <div style="padding:8px 10px;font:19px Tahoma,sans-serif;color:#000">${S.line}</div>
            </div></body></html>`);
        await card.waitForLoadState('load');
        const jpg = await card.screenshot({ type: 'jpeg', quality: 84, clip: { x: 0, y: 0, width: 1200, height: 630 } });
        await card.close();
        const out = path.join(ROOT, 'join', game, 'preview.jpg');
        fs.writeFileSync(out, jpg);
        console.log('wrote ' + path.relative(ROOT, out) + ', ' + Math.round(jpg.length / 1024) + 'kb');
    }
} finally {
    await browser.close();
    server.close();
}

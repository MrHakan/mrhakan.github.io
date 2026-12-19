// check-lobz.mjs - lobz 98 placeholder: both scripts exist, parse, and register
// the game with the lobby. The game's own worker replaces this with the real
// rules checks.
import fs from 'node:fs';
import path from 'node:path';
import { loadGameScript, createTestScope } from './game-test-context.mjs';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}

const read = f => { const p = path.join(ROOT, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const sim = read('games/lobz/lobz-sim.js'), game = read('games/lobz/lobz.js');
ok(sim !== null, 'games/lobz/lobz-sim.js exists');
ok(game !== null, 'games/lobz/lobz.js exists');

const registered = [];
const scope = createTestScope({ window: {} });
scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
let loaded = true;
try {
    loadGameScript(sim || '', scope, 'lobz-sim.js');
    loadGameScript(game || '', scope, 'lobz.js');
} catch (e) { loaded = false; console.log('        ' + e.message); }
ok(loaded, 'both scripts parse and run');
ok(typeof scope.window.startLobz === 'function', 'window.startLobz exists');
const g = registered.find(r => r.id === 'lobz');
ok(g && g.name === 'lobz 98' && typeof g.start === 'function' && typeof g.startSolo === 'function', 'and the game registers with the lobby as lobz 98');

const netplay = read('games/netplay.js');
ok(netplay.includes("id: 'lobz'") && netplay.includes("'games/lobz/lobz-sim.js', 'games/lobz/lobz.js'"), 'NP.CATALOG lists it with its scripts');
ok(fs.existsSync(path.join(ROOT, 'join/lobz/index.html')) && fs.existsSync(path.join(ROOT, 'join/lobz/preview.jpg')), 'join/lobz/ has a page and a preview');

console.log(failures ? failures + ' of ' + checks + ' lobz checks FAILED' : checks + ' lobz checks passed');
process.exit(failures ? 1 : 0);

// check-bombz.mjs - bombz 98 placeholder: both scripts exist, parse, and register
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
const sim = read('games/bombz/bombz-sim.js'), game = read('games/bombz/bombz.js');
ok(sim !== null, 'games/bombz/bombz-sim.js exists');
ok(game !== null, 'games/bombz/bombz.js exists');

const registered = [];
const scope = createTestScope({ window: {} });
scope.window.Netplay = scope.Netplay = { registerGame: g => registered.push(g) };
let loaded = true;
try {
    loadGameScript(sim || '', scope, 'bombz-sim.js');
    loadGameScript(game || '', scope, 'bombz.js');
} catch (e) { loaded = false; console.log('        ' + e.message); }
ok(loaded, 'both scripts parse and run');
ok(typeof scope.window.startBombz === 'function', 'window.startBombz exists');
const g = registered.find(r => r.id === 'bombz');
ok(g && g.name === 'bombz 98' && typeof g.start === 'function' && typeof g.startSolo === 'function', 'and the game registers with the lobby as bombz 98');

const netplay = read('games/netplay.js');
ok(netplay.includes("id: 'bombz'") && netplay.includes("'games/bombz/bombz-sim.js', 'games/bombz/bombz.js'"), 'NP.CATALOG lists it with its scripts');
ok(fs.existsSync(path.join(ROOT, 'join/bombz/index.html')) && fs.existsSync(path.join(ROOT, 'join/bombz/preview.jpg')), 'join/bombz/ has a page and a preview');

console.log(failures ? failures + ' of ' + checks + ' bombz checks FAILED' : checks + ' bombz checks passed');
process.exit(failures ? 1 : 0);

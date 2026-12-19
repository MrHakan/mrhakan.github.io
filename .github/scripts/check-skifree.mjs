// check-skifree.mjs - skifree 98 placeholder: the page the desktop frames exists, says
// what it is, and knows about ?embed=1. The game's own worker replaces this
// with the real rules checks.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}

const page = path.join(ROOT, 'games/skifree/index.html');
ok(fs.existsSync(page), 'games/skifree/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'skifree 98', 'titled skifree 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("skifree: { key: 'skifree', title: 'skifree 98'") && classics.includes("src: 'games/skifree/'"), 'games/classics.js frames it');

console.log(failures ? failures + ' of ' + checks + ' skifree checks FAILED' : checks + ' skifree checks passed');
process.exit(failures ? 1 : 0);

// check-spider.mjs - spider solitaire 98 placeholder: the page the desktop frames exists, says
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

const page = path.join(ROOT, 'games/spider/index.html');
ok(fs.existsSync(page), 'games/spider/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'spider solitaire 98', 'titled spider solitaire 98');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
ok(classics.includes("spider: { key: 'spider', title: 'spider solitaire 98'") && classics.includes("src: 'games/spider/'"), 'games/classics.js frames it');

console.log(failures ? failures + ' of ' + checks + ' spider checks FAILED' : checks + ' spider checks passed');
process.exit(failures ? 1 : 0);

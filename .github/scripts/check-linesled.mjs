// check-linesled.mjs - scribblez 98 rules, no browser: the page is a framed
// game that knows ?embed=1, and the sim inside it (the <script id="linesled-sim">
// block, run here in a vm) is deterministic, collides from both sides, does not
// tunnel, crashes and breaks like it should, and its tracks survive export,
// import and the named save slots.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
let checks = 0, failures = 0;
function ok(cond, what, detail) {
    checks++;
    if (!cond) { failures++; console.log('  FAIL  ' + what + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
}

// ------------------------------------------------------------ the page
const page = path.join(ROOT, 'games/line-sled/index.html');
ok(fs.existsSync(page), 'games/line-sled/index.html exists');
const html = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
ok(/^<!doctype html>/i.test(html) && /<\/html>\s*$/.test(html), 'and is a whole html page');
ok((html.match(/<title>([^<]*)<\/title>/) || [])[1] === 'scribblez 98', 'titled scribblez 98');
ok(/<h1>scribblez 98<\/h1>/.test(html) && !/line sled|scarf|\bhat\b/i.test(html), 'its own name everywhere on the page, and no scarf or hat in sight');
ok(/function drawTray\(/.test(html) && /function drawTail\(/.test(html) && /poseOf\(r\)/.test(html), 'a fox on a tin tray, with his own crash and happy poses');
ok(/'#3b3b3f', '#f7931e', '#a5835a'/.test(html) && /setLineDash/.test(html), 'graphite, orange marker and dashed sepia ink');
ok(((html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '').length > 40, 'with a real description');
ok(/get\('embed'\) === '1'/.test(html) && /dataset\.embedded/.test(html), 'and it marks itself embedded under ?embed=1');
ok(/type === 'game-pause'/.test(html), 'it pauses when the desktop says game-pause');
ok(/unlockAchievement\(id\)/.test(html) && /achieve\('linesled_ride'\)/.test(html), 'and unlocks linesled_ride through the parent');
for (const key of ['mrhakan98-linesled-save', 'mrhakan98-linesled-prefs', 'mrhakan98-linesled-stats', 'mrhakan98-linesled-tracks']) {
    ok(html.includes("'" + key + "'"), 'it uses the ' + key + ' key');
}
ok(!/localStorage\.(get|set)Item/.test(html.replace(/try \{[^\n]*localStorage\.(get|set)Item[^\n]*\} catch/g, '')), 'every localStorage call sits in a try');
ok(/<html lang="en">/.test(html) && /name="viewport"/.test(html), 'it has a language and a viewport');
ok(!/<script[^>]+src=/.test(html) && !/<link[^>]+stylesheet/.test(html), 'no extra files: css and js are inline, so the sw.js precache is the whole game');
const classics = fs.readFileSync(path.join(ROOT, 'games/classics.js'), 'utf8');
// the desktop's title moves to scribblez 98 when the shared files are renamed; either is fine here
ok(/linesled: \{ key: 'linesled', title: '(line sled|scribblez) 98'/.test(classics) && classics.includes("src: 'games/line-sled/'"), 'games/classics.js frames it');
const fun = fs.readFileSync(path.join(ROOT, 'js/fun.js'), 'utf8');
ok(/linesled_ride/.test(fun) && /15 seconds/.test(fun), 'js/fun.js knows linesled_ride is a 15 second ride');

// ------------------------------------------------------------ the sim
const src = (html.match(/<script id="linesled-sim">([\s\S]*?)<\/script>/) || [])[1] || '';
ok(src.length > 1000, 'the sim is its own inline script');
ok(!/document|window\.|localStorage|Math\.random|Date\.now|performance/.test(src.replace(/typeof window !== 'undefined' \? window : globalThis/, '')), 'and it touches no DOM, clock or randomness');
ok(!/Math\.(sin|cos|tan|atan2?|exp|log|pow|hypot)\b/.test(src), 'and it only uses + - * / and sqrt, so every engine rides the same');
const sandbox = {};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
try { vm.runInContext(src, sandbox, { filename: 'linesled-sim' }); } catch (e) { ok(false, 'the sim runs in node', e.message); }
const S = sandbox.LineSledSim;
if (!S) { console.log(failures + 1 + ' of ' + (checks + 1) + ' linesled checks FAILED'); process.exit(1); }
const P = S.POINTS;
const SOLID = P.BODY; // points 0..BODY-1 collide; the tail chain does not
const range = (r, arr, f) => { let v = f === 'max' ? -Infinity : Infinity; for (let i = 0; i < SOLID; i++) v = f === 'max' ? Math.max(v, r[arr][i]) : Math.min(v, r[arr][i]); return v; };

// determinism: same track, same ride, and the ride we shipped is the ride
// that rides. Retune the physics or a demo and these hashes move on purpose.
const HASHES = {
    'first run': '3eb9cc5b:400:--',
    'the lid': '3f4bf34b:400:--',
    'bad idea': 'e9cbadf2:400:cb'
};
const demos = S.demos();
ok(demos.length === 3 && demos.map(d => d.name).join() === 'first run,the lid,bad idea', 'three built-in demo tracks', demos.map(d => d.name));
for (const d of demos) {
    const a = S.createRide(d).run(400).hash(), b = S.createRide(S.demos().find(x => x.name === d.name)).run(400).hash();
    ok(a === b, d.name + ': the same track rides the same twice', [a, b]);
    ok(a === HASHES[d.name], d.name + ': positions after 400 steps match the stored hash', a);
    const c = S.createRide(S.decode(S.encode(d))).run(400).hash();
    ok(c === a, d.name + ': and an exported then imported copy rides the same', c);
}
const run = (d, n) => S.createRide(d).run(n);
const first = run(demos[0], 600), lid = run(demos[1], 600), bad = run(demos[2], 600);
ok(first.qualifies() && !first.crashed, 'first run: 15 seconds without falling off, so it earns the trophy', { crashed: first.crashStep, contact: first.contactSteps });
ok(lid.qualifies() && !lid.crashed, 'the lid: so does the lid, the ceiling keeps him down', { crashed: lid.crashStep });
ok(bad.crashed && bad.sledBroken && !bad.qualifies(), 'bad idea: it ends in tears and a folded tray, as advertised', { crashed: bad.crashStep, broken: bad.sledBroken });
ok(lid.px[P.BUTT] > 1700, 'the lid: he really goes under it', lid.px[P.BUTT]);
const fast = S.createRide(demos[0]); let topSpeed = 0;
for (let i = 0; i < 600; i++) { fast.step(); topSpeed = Math.max(topSpeed, fast.speed()); }
ok(topSpeed > 300, 'the marker lines make him go faster', topSpeed);

// collision from both sides
const flat = y => ({ lines: [S.makeLine(S.NORMAL, -500, y, 500, y)] });
let r = S.createRide(flat(40), { vx: 0 }).run(200);
ok(range(r, 'py', 'max') <= 40 && range(r, 'py', 'max') > 38, 'dropped on a line, he lands on it', range(r, 'py', 'max'));
ok(!r.crashed, 'and a gentle drop is not a crash');
r = S.createRide(flat(-10), { y: 30, vx: 0, vy: -6 });
let top = Infinity;
for (let i = 0; i < 60; i++) { r.step(); top = Math.min(top, range(r, 'py', 'min')); }
ok(top >= -10, 'thrown up into a line from underneath, it stops him: lines work from both sides', top);
r = S.createRide({ lines: [S.makeLine(S.NORMAL, 500, 40, -500, 40)] }, { vx: 0 }).run(200);
ok(range(r, 'py', 'max') <= 40, 'and a line drawn right to left holds as well', range(r, 'py', 'max'));
r = S.createRide({ lines: [S.makeLine(S.SCENERY, -500, 40, 500, 40)] }, { vx: 0 }).run(100);
ok(range(r, 'py', 'min') > 200, 'scenery lines are only for looking at', range(r, 'py', 'min'));

// no tunnelling, even at silly speeds
for (const v of [20, 80, 300]) {
    r = S.createRide(flat(40), { y: -400, vx: 0, vy: v });
    let worst = -Infinity;
    for (let i = 0; i < 100; i++) { r.step(); worst = Math.max(worst, range(r, 'py', 'max')); }
    ok(worst <= 40, 'falling at ' + v + ' units a step, nothing goes through the line', worst);
}
for (const v of [30, 150]) {
    r = S.createRide({ lines: [S.makeLine(S.NORMAL, 60, -200, 60, 200), S.makeLine(S.NORMAL, -300, 20, 300, 20)] }, { vx: v });
    let worst = -Infinity;
    for (let i = 0; i < 100; i++) { r.step(); worst = Math.max(worst, range(r, 'px', 'max')); }
    ok(worst <= 60, 'sliding into a wall at ' + v + ' a step, he stays on his side of it', worst);
    ok(r.crashed, 'and a wall at ' + v + ' throws him off the tray');
}

// marker (accelerate) lines push the way they were drawn
const slide = t => S.createRide({ lines: [S.makeLine(t, -2000, 20, 2000, 20)] }, { vx: 1 }).run(120).px[P.BUTT];
const slideBack = S.createRide({ lines: [S.makeLine(S.ACCELERATE, 2000, 20, -2000, 20)] }, { vx: 1 }).run(120).px[P.BUTT];
ok(slide(S.ACCELERATE) > slide(S.NORMAL) + 100, 'a marker line speeds him up', [slide(S.ACCELERATE), slide(S.NORMAL)]);
ok(slideBack < slide(S.NORMAL), 'and one drawn backwards slows him down');

// the qualifying rule
r = S.createRide({ lines: [] }).run(700);
ok(!r.crashed && !r.qualifies(), 'falling forever is not a ride: 5 of the 15 seconds have to be on a line');
r = S.createRide({ lines: [S.makeLine(S.NORMAL, -100, 20, 100000, 20)] }, { vx: 3 });
r.run(599);
ok(!r.qualifies(), 'one step short of 15 seconds does not count');
r.step();
ok(r.qualifies(), 'and 15 seconds on a long flat does');

// lines, names and the track format
ok(S.makeLine(0, 0, 0, 0.1, 0.1) === null, 'a line too short to see is not kept');
ok(S.makeLine(0, NaN, 0, 5, 5) === null && S.makeLine(0, 1e9, 0, 5, 5) === null, 'and neither are broken or absurd ones');
ok(S.makeLine(7, 0, 0, 10, 0).t === S.NORMAL, 'an unknown line type turns normal');
ok(S.makeLine(0, 1.234, 5.678, 10, 0).x1 === 1.2 && S.makeLine(0, 1.234, 5.678, 10, 0).y1 === 5.7, 'coordinates keep one decimal, so exports stay small');
ok(S.cleanName('  my <b>track</b>\n') === 'my btrack/b' && S.cleanName('x'.repeat(50)).length === 32, 'track names are cleaned and kept short');
const encoded = S.encode(demos[0]);
const back = S.decode(encoded);
ok(back && back.name === 'first run' && back.lines.length === demos[0].lines.length && JSON.stringify(back.lines) === JSON.stringify(demos[0].lines), 'export then import gives the same track back');
ok(encoded.length < demos[0].lines.length * 40, 'and the export is compact', encoded.length);
for (const junk of ['', 'nope', '{"v":2,"l":[]}', '{"v":1,"l":[0,1,2]}', '{"v":1,"l":[0,"a",1,2,3]}', 'null', '[1]']) ok(S.decode(junk) === null, 'import refuses ' + JSON.stringify(junk));
ok(S.decode('{"v":1,"l":[0,0,0,10,10,1,0,0,0,0]}').lines.length === 1, 'import drops lines that are just a dot');

// save slots, on a fake localStorage
const mem = new Map();
const store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
const slots = S.slots(store);
ok(slots.list().length === 0, 'no saved tracks to start with');
ok(slots.save('one', demos[0], 1) && slots.save('two', demos[1], 2), 'two named tracks save');
ok(mem.has('mrhakan98-linesled-tracks') && S.TRACKS_KEY === 'mrhakan98-linesled-tracks', 'under mrhakan98-linesled-tracks');
ok(slots.list().map(s => s.name).join() === 'two,one' && slots.list()[1].lines === demos[0].lines.length, 'listed newest first with their line counts', slots.list());
const loaded = slots.load('one');
ok(loaded && JSON.stringify(loaded.lines) === JSON.stringify(demos[0].lines) && S.createRide(loaded).run(400).hash() === HASHES['first run'], 'loading a slot gives the same track and the same ride');
slots.save('one', demos[2], 3);
ok(slots.list().length === 2 && slots.load('one').lines.length === demos[2].lines.length, 'saving under the same name overwrites it');
ok(slots.remove('two') && !slots.remove('two') && slots.list().length === 1, 'deleting a slot removes it once');
for (let i = 0; i < S.MAX_SLOTS + 5; i++) slots.save('t' + i, demos[2], i);
ok(slots.list().length === S.MAX_SLOTS, 'the slots stop at ' + S.MAX_SLOTS);
ok(!slots.save('   ', demos[0], 0), 'a nameless track is not saved');
mem.set('mrhakan98-linesled-tracks', '{broken');
ok(slots.list().length === 0 && slots.load('one') === null, 'a mangled save is shrugged off');
const full = S.slots({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
ok(full.save('x', demos[0], 0) === false, 'a full or blocked storage says no instead of throwing');

// the editor: undo, redo, one drag is one undo step
const ed = S.createEditor(S.makeTrack('t', []));
const l1 = S.makeLine(0, 0, 0, 10, 0), l2 = S.makeLine(0, 10, 0, 20, 0), l3 = S.makeLine(0, 20, 0, 30, 0);
ed.add([l1, l2]); ed.add([l3]);
ok(ed.lines.length === 3 && ed.undo() && ed.lines.length === 2 && ed.redo() && ed.lines.length === 3, 'undo and redo a stroke');
ed.erase([l2], 7); ed.erase([l1], 7);
ok(ed.lines.length === 1 && ed.undo() && ed.lines.length === 3 && ed.lines.join() === [l1, l2, l3].join(), 'one eraser drag is one undo, and lines come back where they were');
ed.undo(); ed.add([l1]);
ok(!ed.redo(), 'drawing after an undo drops the redo');
const v = ed.version; ed.replace(demos[1]);
ok(ed.version > v && ed.lines.length === demos[1].lines.length && ed.undo() && ed.lines.length === 3, 'loading a track is undoable too');

console.log(failures ? failures + ' of ' + checks + ' linesled checks FAILED' : checks + ' linesled checks passed');
process.exit(failures ? 1 : 0);

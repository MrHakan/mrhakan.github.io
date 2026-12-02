// ===================================================================
// check-icons.mjs — the desktop draws its pictures, it does not borrow them
//
// Emoji are a font the visitor's computer picks: a different picture on
// every OS, and none of them look like 1998. The shell draws from one sprite
// of 16x16 pixel icons instead (src/icons/icons.svg, built from
// src/icons/art.mjs). This holds the sprite to being pixel art, every icon
// name the shell asks for to existing, and the shell to having no emoji left.
// ===================================================================
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = f => fs.existsSync(path.join(ROOT, f));

let checks = 0, failures = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg);
    else { failures++; console.log('  FAIL  ' + msg + (detail ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');
const SPRITE = 'src/icons/icons.svg';

// ===================================================================
section('the sprite is pixel art');
// ===================================================================
const ids = [];
{
    const ok = exists(SPRITE);
    expect(ok, SPRITE + ' exists');
    const svg = ok ? read(SPRITE) : '';
    let palette = null;
    if (exists('src/icons/art.mjs')) {
        try { palette = (await import(pathToFileURL(path.join(ROOT, 'src/icons/art.mjs')).href)).PALETTE; } catch (e) { }
    }
    const colours = palette ? new Set(Object.values(palette).map(c => c.toLowerCase())) : null;
    expect(!!colours && colours.size >= 8 && colours.size <= 32, 'src/icons/art.mjs exports one small fixed palette', colours && colours.size + ' colours');
    expect(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>/.test(svg), 'it is a plain svg document');
    expect(!/<(?:image|text|script|foreignObject|style)\b|href=|url\(/i.test(svg), 'with no images, text, scripts, styles or links inside');

    const bad = [];
    const symbols = [...svg.matchAll(/<symbol\b([^>]*)>([\s\S]*?)<\/symbol>/g)];
    for (const [, attrs, body] of symbols) {
        const id = (/\bid="([^"]+)"/.exec(attrs) || [])[1] || '?';
        const why = [];
        if (!/^i-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) why.push('id');
        if (!/\bviewBox="0 0 16 16"/.test(attrs)) why.push('viewBox');
        if (!/\bshape-rendering="crispEdges"/.test(attrs)) why.push('crispEdges');
        // every pixel is in one rectangle: M x y h w v h h-w z, in whole pixels
        const grid = Array.from({ length: 16 }, () => Array(16).fill(null));
        let leftover = body;
        for (const p of body.matchAll(/<path fill="(#[0-9a-f]{6})" d="([^"]+)"\/>/g)) {
            leftover = leftover.replace(p[0], '');
            if (colours && !colours.has(p[1])) why.push('colour ' + p[1]);
            const rest = p[2].replace(/M(\d+) (\d+)h(\d+)v(\d+)h-\3z/g, (_, x, y, w, h) => {
                for (let j = 0; j < +h; j++) for (let i = 0; i < +w; i++) {
                    const cx = +x + i, cy = +y + j;
                    if (cx > 15 || cy > 15) { why.push('outside 16x16'); continue; }
                    if (grid[cy][cx]) why.push('pixel drawn twice at ' + cx + ',' + cy);
                    grid[cy][cx] = p[1];
                }
                return '';
            });
            if (rest) why.push('not whole pixels: ' + rest.slice(0, 30));
        }
        if (leftover.trim()) why.push('stray markup');
        const px = grid.flat().filter(Boolean);
        if (px.length < 12) why.push('only ' + px.length + ' pixels');
        // the 1px dark outline: the darkest palette colour is on the edge of the shape
        if (!px.includes('#000000')) why.push('no dark outline');
        if (why.length) bad.push(id + ': ' + [...new Set(why)].slice(0, 4).join(', '));
        ids.push(id.replace(/^i-/, ''));
    }
    expect(symbols.length >= 60 && symbols.length <= 200, 'it holds a vocabulary, not a font (' + symbols.length + ' icons)');
    expect(!bad.length, 'every symbol is a 16x16 crisp-edged pixel icon in the palette, with an outline', bad.slice(0, 12).join(' | '));
    const dupes = ids.filter((n, i) => ids.indexOf(n) !== i);
    expect(!dupes.length, 'and no two share a name', dupes.join(', '));
    expect(ids.includes('unknown'), 'there is a generic icon for a name nobody drew');
}
const known = new Set(ids);

// ===================================================================
section('the helper');
// ===================================================================
{
    const lazy = read('js/lazy.js');
    const block = /\/\/ ---- icons ----[\s\S]*?\/\/ ---- end icons ----/.exec(lazy);
    expect(!!block, 'js/lazy.js has the icon helper, so it exists before any other script runs');
    const listed = ((/const ICON_NAMES = '([^']*)'/.exec(lazy) || [])[1] || '').split(' ').filter(Boolean);
    expect(listed.length && listed.join(' ') === [...ids].sort().join(' '),
        'its name list is the sprite\'s, so a missing name can fall back (run: node src/icons/build.mjs)',
        listed.filter(n => !known.has(n)).concat(ids.filter(n => !listed.includes(n))).slice(0, 10).join(', '));
    if (block) {
        const win = {};
        vm.runInNewContext(block[0] + '\nwindow.icon = icon; window.iconName = iconName;', { window: win });
        const t = win.icon('trophy');
        expect(/^<svg class="px-icon" width="16" height="16" aria-hidden="true" focusable="false"><use href="\/src\/icons\/icons\.svg#i-trophy"\/><\/svg>$/.test(t),
            'icon(\'trophy\') is one sized, hidden <svg> using the sprite by absolute path', t);
        expect(win.icon('no-such-thing').includes('#i-unknown'), 'an unknown name is the generic icon, never an empty box');
        expect(win.icon('', { fallback: 'gamepad' }).includes('#i-gamepad'), 'and a caller can pick the fallback');
        expect(!/[<>"]/.test(win.iconName('"><img src=x onerror=alert(1)>')), 'a hostile name cannot escape the markup');
        const big = win.icon('trophy', { size: 32, label: 'a "cup"' });
        expect(/class="px-icon px-32"/.test(big) && /role="img" aria-label="a &quot;cup&quot;"/.test(big) && !/aria-hidden/.test(big),
            'a size is a class, and a label makes it an image with a name', big);
    }
}

// ===================================================================
section('every icon the shell asks for exists');
// ===================================================================
{
    const asked = [];
    const shellJs = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f);
    for (const f of ['index.html', ...shellJs]) {
        const src = read(f);
        for (const m of src.matchAll(/\bicon\(\s*'([^']*)'/g)) asked.push([m[1], f]);
        for (const m of src.matchAll(/icons\.svg#i-([\w-]+)/g)) asked.push([m[1], f]);
        for (const m of src.matchAll(/\bdata-px="([\w-]+)"/g)) asked.push([m[1], f]);
    }
    // the tables whose icon: is a pixel icon (the rest of the site's icon: is
    // a material symbol name handed to createAppWindow)
    for (const f of ['js/fun.js', 'js/trophies.js', 'js/documents.js', 'js/pages.js']) {
        read(f).split('\n').forEach(line => {
            if (/createAppWindow\(|docWindow\(|\blabel:/.test(line)) return;
            for (const m of line.matchAll(/\b(?:icon|px):\s*'([^']*)'/g)) asked.push([m[1], f]);
        });
    }
    let fromData = 0;
    for (const f of fs.readdirSync(path.join(ROOT, 'data')).filter(f => f.endsWith('.json'))) {
        const walk = v => {
            if (Array.isArray(v)) v.forEach(walk);
            else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
                if (k === 'icon' && typeof x === 'string') { asked.push([x, 'data/' + f]); fromData++; } else walk(x);
            }
        };
        walk(JSON.parse(read('data/' + f)));
    }
    expect(fromData >= 100, 'found the icons the data files name (' + fromData + ')');
    expect(asked.length >= 250, 'and the ones the scripts name (' + asked.length + ' in all)');
    const missing = asked.filter(([n]) => !known.has(n));
    expect(!missing.length, 'every one of them is in the sprite',
        [...new Set(missing.map(([n, f]) => JSON.stringify(n) + ' (' + f + ')'))].slice(0, 16).join(', '));
    const css = read('css/style.css');
    expect(/\.px-icon\s*\{[^}]*image-rendering:\s*pixelated/.test(css) || /\.px-icon\s*\{[^}]*shape-rendering:\s*crispEdges/.test(css),
        'css/style.css keeps a scaled icon crisp');
    for (const s of [32, 48]) expect(new RegExp('\\.px-' + s + '\\s*[{,]').test(css), 'and has the px-' + s + ' size, a whole multiple of 16');
    const odd = [...css.matchAll(/\.px-(\d+)\s*[{,]/g)].map(m => +m[1]).filter(n => n % 16);
    expect(!odd.length, 'and no size that is not a whole multiple, which would smear the pixels', odd.join(', '));
}

// ===================================================================
section('no emoji left in the shell');
// ===================================================================
{
    // typographic glyphs that are text, not pictures. Most of these are on
    // code page 437, so a 1998 font has them too
    const ALLOW = new Set([...'←→↑↓↗↔↕✕✓★☆▸▾◀▶•○●♠♣♥♦♂♀☺☻‼©®™♪♫']);
    const files = ['index.html'];
    const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).forEach(e => {
        const p = d + '/' + e.name;
        if (e.isDirectory()) { if (p !== 'js/vendor') walk(p); }
        else if (/\.(js|css)$/.test(e.name)) files.push(p);
    });
    walk('js'); walk('css');
    files.push(...fs.readdirSync(path.join(ROOT, 'data')).filter(f => f.endsWith('.json')).map(f => 'data/' + f));
    const found = [];
    const PICT = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F|\u20E3/u;
    for (const f of files) {
        read(f).split('\n').forEach((raw, i) => {
            // an entity or an escape is the same emoji written longhand
            const line = raw
                .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
                .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
                .replace(/\\u\{([0-9a-f]+)\}/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
                .replace(/\\u([0-9a-f]{4})(?:\\u([0-9a-f]{4}))?/gi, (m, a, b) => String.fromCharCode(parseInt(a, 16)) + (b ? String.fromCharCode(parseInt(b, 16)) : ''));
            for (const ch of line) if (PICT.test(ch) && !ALLOW.has(ch)) found.push(f + ':' + (i + 1) + ' ' + ch);
        });
    }
    expect(files.length > 25, 'scanned index.html, js/, css/ and data/ (' + files.length + ' files)');
    expect(!found.length, 'not one pictographic emoji (' + found.length + ' found)', found.slice(0, 24).join('  '));
}

// ===================================================================
section('the map for the next round');
// ===================================================================
{
    const ok = exists('src/icons/README.md');
    expect(ok, 'src/icons/README.md exists');
    const md = ok ? read('src/icons/README.md') : '';
    const rows = [...md.matchAll(/^\|\s*(\S+?)\s*\|\s*`([\w-]+)`\s*\|/gm)];
    expect(rows.length >= 150, 'with an emoji to icon table (' + rows.length + ' rows)');
    const wrong = rows.filter(r => !known.has(r[2])).map(r => r[1] + ' ' + r[2]);
    expect(!wrong.length, 'that only names icons that exist', wrong.slice(0, 10).join(', '));
}

console.log('\n' + (failures ? failures + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(failures ? 1 : 0);

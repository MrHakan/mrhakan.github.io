// Builds src/icons/icons.svg from the pixel grids in src/icons/art.mjs, and
// writes the name list into js/lazy.js so icon() can fall back without
// fetching the sprite. Not part of any deploy: the sprite is committed, the
// same way css/tailwind.css and feed.json are.
//
//   node src/icons/build.mjs            write the sprite and the name list
//   node src/icons/build.mjs --preview  print every icon, outlines added
//   node src/icons/build.mjs --check    exit 1 if the committed files are stale
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PALETTE, ICONS } from './art.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SPRITE = path.join(HERE, 'icons.svg');
const LAZY = path.join(ROOT, 'js', 'lazy.js');

// '.' is empty and gets the outline when it touches a colour; ':' is empty and
// stays empty (holes, gaps between parts). Every other letter is a palette colour.
export function pixels(name) {
    const src = ICONS[name];
    const rows = (typeof src === 'function' ? src() : src).split('\n').map(r => r.replace(/\s+$/, '')).filter((r, i, a) => r.length || (i > 0 && i < a.length - 1));
    while (rows.length && !rows[0].length) rows.shift();
    if (rows.length !== 16) throw new Error(name + ': ' + rows.length + ' rows, not 16');
    const g = rows.map((r, y) => {
        if (r.length > 16) throw new Error(name + ': row ' + y + ' is ' + r.length + ' wide');
        return r.padEnd(16, '.').split('').map(c => {
            if (c !== '.' && c !== ':' && !PALETTE[c]) throw new Error(name + ': unknown colour ' + c + ' in row ' + y);
            return c;
        });
    });
    // the 1px dark outline, on every empty pixel that touches a colour
    const coloured = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && g[y][x] !== '.' && g[y][x] !== ':' && g[y][x] !== 'k';
    const out = g.map((row, y) => row.map((c, x) => {
        if (c === ':') return '.';
        if (c !== '.') return c;
        return coloured(x - 1, y) || coloured(x + 1, y) || coloured(x, y - 1) || coloured(x, y + 1) ? 'k' : '.';
    }));
    return out;
}

function symbol(name) {
    const g = pixels(name);
    const runs = {};
    const done = g.map(r => r.map(() => false));
    // greedy rectangles: as wide as the colour goes, then as tall as that width holds
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const c = g[y][x];
        if (c === '.' || done[y][x]) continue;
        let w = 1;
        while (x + w < 16 && g[y][x + w] === c && !done[y][x + w]) w++;
        let h = 1;
        while (y + h < 16 && g[y + h].slice(x, x + w).every((p, i) => p === c && !done[y + h][x + i])) h++;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) done[y + j][x + i] = true;
        (runs[c] = runs[c] || []).push(`M${x} ${y}h${w}v${h}h-${w}z`);
    }
    // darkest first, so the outline is the first thing in each symbol
    const order = Object.keys(runs).sort((a, b) => Object.keys(PALETTE).indexOf(a) - Object.keys(PALETTE).indexOf(b));
    const paths = order.map(c => `<path fill="${PALETTE[c]}" d="${runs[c].join('')}"/>`).join('');
    return `<symbol id="i-${name}" viewBox="0 0 16 16" shape-rendering="crispEdges">${paths}</symbol>`;
}

const names = Object.keys(ICONS);
const sprite = '<svg xmlns="http://www.w3.org/2000/svg">\n'
    + '<!-- mrhakan 98 pixel icons: 16x16, drawn in src/icons/art.mjs, built by src/icons/build.mjs -->\n'
    + names.map(symbol).join('\n') + '\n</svg>\n';
const list = [...names].sort().join(' ');
const lazy = fs.readFileSync(LAZY, 'utf8');
const nextLazy = lazy.replace(/const ICON_NAMES = '[^']*'/, `const ICON_NAMES = '${list}'`);

if (process.argv.includes('--preview')) {
    const only = process.argv.slice(3).filter(a => !a.startsWith('--'));
    for (const n of only.length ? only : names) console.log(n + '\n' + pixels(n).map(r => r.join('').replace(/\./g, ' ')).join('\n') + '\n');
} else if (process.argv.includes('--check')) {
    const stale = (fs.existsSync(SPRITE) ? fs.readFileSync(SPRITE, 'utf8') : '') !== sprite || nextLazy !== lazy;
    console.log(stale ? 'icons.svg or the name list in js/lazy.js is stale: run node src/icons/build.mjs' : 'icons are up to date (' + names.length + ')');
    process.exit(stale ? 1 : 0);
} else {
    fs.writeFileSync(SPRITE, sprite);
    if (nextLazy === lazy && !lazy.includes(`const ICON_NAMES = '${list}'`)) console.warn('js/lazy.js has no ICON_NAMES line to update');
    fs.writeFileSync(LAZY, nextLazy);
    console.log('wrote ' + names.length + ' icons, ' + sprite.length + ' bytes');
}

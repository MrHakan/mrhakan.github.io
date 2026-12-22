// ===================================================================
// check-og-cards.mjs — the pictures a chat app shows for a Playground link
//
// Every og:image a Playground page names on this site must exist; the
// share cards from og-cards.mjs (src/og/*.jpg) and the fallback card must
// be 1200x630 baseline JPEGs under the size limit, and the page head must
// say so. A page with NO og:image only warns: the daily publisher must
// never block a deploy, and stage-pages.mjs gives such a page the fallback
// card in the artifact until the nightly job renders its own.
//
//   node .github/scripts/check-og-cards.mjs
// ===================================================================
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FALLBACK, LIMIT, SITE, headTags, images, pages, withCard } from './og-cards.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const errors = [];
const warnings = [];
const fail = message => errors.push(message);

// width and height of a JPEG (first SOF marker) or PNG (IHDR), else null
export function imageSize(buf) {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
        return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    for (let i = 2; i + 9 < buf.length;) {
        if (buf[i] !== 0xff) return null;
        const marker = buf[i + 1];
        if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) { i += marker === 0xff ? 1 : 2; continue; }
        const length = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            return { type: 'jpeg', width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
        }
        i += 2 + length;
    }
    return null;
}

const cardRule = (label, file) => {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) return fail(`${label}: ${file} does not exist`);
    const buf = fs.readFileSync(full);
    const size = imageSize(buf);
    if (size?.type !== 'jpeg') fail(`${label}: ${file} is not a JPEG`);
    else if (size.width !== 1200 || size.height !== 630) fail(`${label}: ${file} is ${size.width}x${size.height}, not 1200x630`);
    if (buf.length > LIMIT) fail(`${label}: ${file} is ${buf.length} bytes, over the ${LIMIT} byte limit`);
    return buf.length;
};

// --- the head editor, on fixtures --------------------------------------
const head = '<!doctype html><html><head><meta charset="utf-8"><title>X</title><meta property="og:title" content="X"><meta property="og:description" content="Y"><style>a{}</style></head><body><p>hi</p></body></html>';
const card = SITE + '/src/og/games-x.jpg';
const block = `<meta property="og:image" content="${card}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`;
const added = withCard(head, 'src/og/games-x.jpg');
assert.equal(added, head.replace('content="Y">', 'content="Y">' + block), 'the card goes right after the last og tag and nothing else moves');
assert.equal(withCard(added, 'src/og/games-x.jpg'), added, 'writing the same card twice changes nothing');
assert.equal(withCard(added), added, 'a page with its own card never gets the fallback');
const custom = head.replace('</head>', '<meta property="og:image" content="https://example.com/x.png"></head>');
assert.equal(withCard(custom, 'src/og/games-x.jpg'), custom, 'a custom og:image is never replaced');
assert.ok(withCard(head).includes(`content="${SITE}/${FALLBACK}"`), 'the fallback is the default card');
const commented = head.replace('<style>', '<!-- <meta property="og:image" content="https://example.com/x.png"> --><script>"<meta property=\'og:image\' content=\'z\'>"</script><style>');
assert.equal(images(headTags(commented)).length, 0, 'tags inside comments and scripts are not head tags');
assert.equal(withCard(commented, 'src/og/games-x.jpg'), commented.replace('content="Y">', 'content="Y">' + block), 'commented and scripted tags are left alone');
const multiline = '<html><head>\n    <meta property="og:title" content="X">\n    <title>X</title>\n</head></html>';
assert.equal(withCard(multiline, 'src/og/games-x.jpg'), multiline.replace('content="X">', 'content="X">' + block.replace(/<meta/g, '\n    <meta')), 'one tag per line keeps the indent');
assert.equal(withCard('<p>no head tags at all</p>'), '<p>no head tags at all</p>', 'a page with nothing to anchor to is left alone');
const fixtures = 9;

// --- the real pages ----------------------------------------------------
let cards = 0, bytes = 0, generic = 0;
const referenced = new Set();
for (const item of pages()) {
    const label = item.url;
    const file = path.join(ROOT, item.file);
    if (!fs.existsSync(file)) { fail(`${label}: ${item.file} does not exist`); continue; }
    const tags = headTags(fs.readFileSync(file, 'utf8'));
    const srcs = images(tags);
    if (!srcs.length) { warnings.push(`${label}: no og:image yet; the deploy uses ${FALLBACK} until og-cards.mjs renders one`); continue; }
    if (srcs.length > 1) fail(`${label}: ${srcs.length} og:image tags`);
    const src = srcs[0];
    const value = key => tags.find(t => t.key === key)?.content;
    if (!src.startsWith(SITE + '/') && !src.startsWith('/')) continue; // someone else's picture
    const local = decodeURIComponent(new URL(src, SITE).pathname).slice(1);
    if (/^src\/og\/[a-z0-9-]+\.jpg$/.test(local)) {
        referenced.add(local);
        bytes += cardRule(label, local) || 0;
        cards++;
        if (value('og:image:width') !== '1200' || value('og:image:height') !== '630') fail(`${label}: og:image:width/height must be 1200/630`);
        if (value('twitter:card') !== 'summary_large_image') fail(`${label}: twitter:card must be summary_large_image`);
        continue;
    }
    if (!fs.existsSync(path.join(ROOT, local))) { fail(`${label}: og:image ${local} does not exist`); continue; }
    const size = imageSize(fs.readFileSync(path.join(ROOT, local)));
    if (!size) fail(`${label}: og:image ${local} is not a JPEG or PNG`);
    for (const [key, real] of [['og:image:width', size?.width], ['og:image:height', size?.height]]) {
        if (value(key) && size && value(key) !== String(real)) fail(`${label}: ${key} says ${value(key)}, the image is ${real}`);
    }
    generic++;
}

bytes += cardRule('fallback', FALLBACK) || 0;
referenced.add(FALLBACK);
const home = headTags(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')).find(t => t.key === 'og:image')?.content;
if (home !== SITE + '/src/og/home.jpg') fail('index.html: og:image is not src/og/home.jpg');
bytes += cardRule('the desktop', 'src/og/home.jpg') || 0;
referenced.add('src/og/home.jpg');
for (const name of fs.existsSync(path.join(ROOT, 'src/og')) ? fs.readdirSync(path.join(ROOT, 'src/og')) : []) {
    if (!referenced.has('src/og/' + name)) warnings.push(`src/og/${name}: no page names it`);
}

for (const message of warnings) console.log('  warn  ' + message);
if (errors.length) {
    for (const message of errors) console.log('  FAIL  ' + message);
    process.exit(1);
}
console.log(`Share cards: ${fixtures} head-editor fixtures, ${cards} page cards + fallback (${(bytes / 1024).toFixed(0)} KB), ${generic} other on-site images, ${warnings.length} warnings.`);

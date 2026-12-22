// ===================================================================
// og-cards.mjs — a share card (og:image) for every Playground page
//
// /games/<slug>/ gets src/og/games-<slug>.jpg and /apps/<slug>/ gets
// src/og/apps-<slug>.jpg: 1200x630, at most LIMIT bytes, the page's own
// screenshot inside a Win98 window with its name in the title bar. The page
// head gets og:image, og:image:width/height and twitter:card right after its
// last og: tag; nothing else in the file moves. A page that already names some
// other og:image keeps it. src/og/playground.jpg is the generic card that
// stage-pages.mjs gives a page which has none yet.
//
//   node .github/scripts/og-cards.mjs [--missing]       pages without a card (default)
//   node .github/scripts/og-cards.mjs --all             redraw every card + the fallback
//   node .github/scripts/og-cards.mjs --page /games/euclid-duel/
//
// The head helpers are also used by stage-pages.mjs and check-og-cards.mjs,
// which run without a browser. Only drawing needs Playwright (PW_CHROMIUM
// picks a local Chromium, OG_PORT a fixed port for the static server).
// ===================================================================
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SCRIPT), '../..');
export const SITE = 'https://mrhakan.github.io';
export const FALLBACK = 'src/og/playground.jpg';
export const LIMIT = 60000;

export function pages() {
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/playground.json'), 'utf8'));
    return catalog.filter(item => !item.external).map(item => {
        if (!/^\/(games|apps)\/[a-z0-9-]+\/$/.test(item.url)) throw new Error('Invalid Playground URL: ' + item.url);
        const dir = item.url.slice(1, -1);
        return { ...item, file: dir + '/index.html', card: 'src/og/' + dir.replace('/', '-') + '.jpg' };
    });
}

// Keep source offsets, even for a one-line page. Skip comments, raw text and quoted
// delimiters so, for example, Meta Preview Lab's sample tags are never edited.
export function headTags(html) {
    const tags = [];
    const token = /<!--[\s\S]*?-->|<(script|style|title)\b(?:"[^"]*"|'[^']*'|[^'">])*?>[\s\S]*?<\/\1\s*>|<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
    for (const match of html.matchAll(token)) {
        const tag = match[0];
        if (/^<\/head\b|^<body\b/i.test(tag)) break;
        if (!/^<meta\s/i.test(tag)) continue;
        const attrs = Object.create(null);
        for (const m of tag.matchAll(/\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
            attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
        }
        const key = (attrs.property || attrs.name || '').toLowerCase();
        tags.push({ key, content: attrs.content?.trim(), start: match.index, end: match.index + tag.length });
    }
    return tags;
}

export function images(tags) {
    return tags.filter(t => t.key === 'og:image' && t.content).map(t => t.content);
}

export function withCard(html, card = FALLBACK) {
    const tags = headTags(html);
    const url = SITE + '/' + card;
    if (images(tags).some(src => src !== url)) return html;
    const fields = ['og:image', 'og:image:width', 'og:image:height', 'twitter:card'];
    const values = [url, 1200, 630, 'summary_large_image'];
    const other = tags.filter(t => !fields.includes(t.key));
    const anchor = other.filter(t => t.key.startsWith('og:')).at(-1) || other.at(-1);
    if (!anchor) return html;
    const indent = html.slice(0, anchor.start).match(/\r?\n[ \t]*$/)?.[0] || '';
    const block = fields.map((key, i) => `${indent}<meta ${i === 3 ? 'name' : 'property'}="${key}" content="${values[i]}">`).join('');
    const old = tags.filter(t => fields.includes(t.key));
    if (old.length === fields.length && html.startsWith(block, anchor.end)) return html;
    // Apply edits from the end so offsets in the original never shift under us.
    const edits = old.map(t => ({ ...t, text: '' }));
    edits.push({ start: anchor.end, end: anchor.end, text: block });
    for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
        html = html.slice(0, start) + text + html.slice(end);
    }
    return html;
}

function localFile(file) {
    const full = path.join(ROOT, file);
    if (fs.realpathSync(path.dirname(full)) !== path.dirname(full) || fs.lstatSync(full, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new Error('Refusing symlink: ' + file);
    }
    return full;
}

export function targets(mode, page) {
    const list = pages().filter(item => !page || item.url === page);
    if (page && !list.length) throw new Error('Not a local Playground page: ' + page);
    return list.filter(({ file, card }) => {
        const src = images(headTags(fs.readFileSync(localFile(file), 'utf8')));
        if (src.some(s => s !== SITE + '/' + card)) return false; // never replace a custom image
        return mode !== '--missing' || !src.length || !fs.existsSync(path.join(ROOT, card));
    });
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
export function serve(req, res) {
    try {
        const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const file = url.endsWith('/') ? url + 'index.html' : url;
        const type = types[path.extname(file)];
        if (type && !/\/(\.|node_modules\/)/.test(file)) {
            const body = fs.readFileSync(localFile(file));
            res.writeHead(200, { 'Content-Type': type });
            return res.end(body);
        }
    } catch { /* missing asset */ }
    res.writeHead(404).end();
}

async function screenshot(browser, base, item) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
        page.setDefaultTimeout(15000);
        await page.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
        await page.addInitScript(() => {
            try {
                sessionStorage.setItem('welcomed', '1');
                sessionStorage.setItem('booted', '1');
                localStorage.setItem('sound-enabled', 'false');
            } catch {}
        });
        const response = await page.goto(base + item.url);
        if (!response?.ok()) throw new Error('Could not load ' + item.url);
        let panel = page.locator('body > main, body > .window').first();
        if (item.app === 'brawlz') {
            // The legacy page redirects into a desktop window. Wait for the fighter art too.
            await page.waitForSelector('.rr-menu');
            await page.waitForFunction(() => window.RIFT_ART?.ready());
            await page.addStyleTag({ content: '#boot-screen, .achv-toast { display:none !important }' });
            panel = page.locator('.app-window:has(.rr-app)');
        }
        await panel.waitFor({ state: 'visible' });
        await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        // A tall page would shrink to an unreadable strip: show its top part, at
        // most a little taller than wide, which is where its title and controls are.
        const box = await panel.boundingBox();
        const scroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
        const clip = { x: box.x + scroll.x, y: box.y + scroll.y, width: box.width, height: Math.min(box.height, Math.round(box.width / 1.3)) };
        return await page.screenshot({ clip, fullPage: true, animations: 'disabled' });
    } finally {
        await page.close();
    }
}

const generic = { name: 'Playground 98', icon: 'computer', type: 'games + apps', card: FALLBACK,
    description: 'Games and tools from my desktop. No installation disks required.' };

export async function frame(page) {
    const sprite = fs.readFileSync(path.join(ROOT, 'src/icons/icons.svg'), 'utf8');
    await page.setContent(`<!doctype html><style>
        * { box-sizing:border-box }
        body { margin:0; background:#008080; font:24px Tahoma,Arial,sans-serif }
        .raised { background:#c0c0c0; border:3px solid; border-color:white black black white;
            box-shadow:inset 3px 3px #dfdfdf,inset -3px -3px #808080 }
        main.raised { position:absolute; inset:24px 32px 30px 24px; padding:5px;
            box-shadow:inset 3px 3px #dfdfdf,inset -3px -3px #808080,8px 8px #004848 }
        header,footer,section { display:flex; align-items:center }
        header { background:linear-gradient(90deg,#000080,#1084d0); color:white; height:64px; padding:0 9px 0 14px }
        header strong { margin:0 auto 0 14px; font-size:34px; white-space:nowrap }
        i { width:42px; height:40px; margin-left:5px; position:relative }
        i::after,i:last-child::before { content:''; position:absolute; background:black; left:8px; width:18px; height:5px; bottom:7px }
        i:nth-last-child(2)::after { background:none; height:18px; box-sizing:border-box; border:3px solid black; border-top-width:6px }
        i:last-child { margin-left:12px }
        i:last-child::after,i:last-child::before { transform:rotate(45deg); width:24px; left:5px; bottom:15px }
        i:last-child::before { transform:rotate(-45deg) }
        section { height:456px; gap:24px; padding:8px 0 8px 32px }
        article { width:400px }
        h1 { margin:14px 0 20px; font:italic 900 55px/1.04 'Arial Black',Arial,sans-serif; text-shadow:2px 2px white,4px 4px #808080; color:navy; text-wrap:balance }
        sup { color:#c02020; font:bold .56em Tahoma,sans-serif; text-shadow:2px 2px white }
        p { margin:0; line-height:1.32; text-wrap:pretty }
        .sunken { border:3px solid; border-color:#808080 white white #808080 }
        aside { flex:1; height:100%; min-width:0; display:grid; place-items:center; background:#008080; box-shadow:inset 3px 3px black }
        img { width:630px; height:390px; object-fit:contain; filter:drop-shadow(5px 5px #004848) }
        #tiles { grid-template-columns:repeat(3,112px); gap:40px 66px; filter:drop-shadow(5px 5px #004848) }
        footer { gap:6px; height:40px; font-size:22px }
        footer div { width:100%; padding:5px 14px } footer div+div { width:220px; text-align:center }
    </style><div hidden>${sprite}</div><main class="raised">
        <header><svg width="32" height="32"><use href="#i-computer"/></svg><strong></strong><i class="raised"></i><i class="raised"></i><i class="raised"></i></header>
        <section><article><svg width="96" height="96"><use/></svg><h1></h1><p></p></article>
        <aside class="sunken"><img><div id="tiles">${['gamepad', 'calculator', 'ship', 'puzzle', 'floppy', 'palette'].map(icon =>
            `<svg width="112" height="112"><use href="#i-${icon}"/></svg>`).join('')}</div></aside></section>
        <footer><div class="sunken">mrhakan.github.io / playground</div><div class="sunken"></div></footer></main>`);
}

export async function render(page, item, shot) {
    await page.evaluate(async ({ name, icon, type, description, image }) => {
        const $ = selector => document.querySelector(selector);
        $('strong').textContent = name.toLowerCase();
        $('article use').setAttribute('href', '#i-' + (document.getElementById('i-' + icon) ? icon : 'computer'));
        const heading = $('h1');
        heading.textContent = name.toLowerCase().replace(/ 98$/, '');
        if (name.endsWith(' 98')) {
            const year = document.createElement('sup');
            year.textContent = '\u00a098';
            heading.append(year);
        }
        $('p').textContent = description;
        $('footer div+div').textContent = type;
        for (let size = 55; size >= 30; size--) {
            heading.style.fontSize = size + 'px';
            $('p').style.fontSize = Math.max(18, Math.round(size * 0.45)) + 'px';
            if (heading.scrollWidth <= 400 && $('article').offsetHeight <= 418) break;
        }
        $('#tiles').style.display = image ? 'none' : 'grid';
        $('img').hidden = !image;
        if (image) {
            $('img').src = 'data:image/png;base64,' + image;
            await $('img').decode();
        }
    }, { ...item, image: shot?.toString('base64') });
    for (const quality of [36, 32, 28, 22, 16]) {
        const jpg = await page.screenshot({ type: 'jpeg', quality });
        if (jpg.length <= LIMIT) return jpg;
    }
    throw new Error('Cannot fit ' + item.card + ' into ' + LIMIT + ' bytes');
}

async function run(args) {
    const [mode = '--missing', arg] = args;
    if (mode === '--page' ? args.length !== 2 : args.length > 1 || !['--all', '--missing'].includes(mode)) {
        throw new Error('usage: og-cards.mjs [--missing | --all | --page /games/slug/]');
    }
    const page = arg && '/' + arg.replace(/^\//, '').replace(/\/(index\.html)?$/, '') + '/';
    const list = targets(mode, page);
    if (mode === '--all' || (!page && !fs.existsSync(path.join(ROOT, FALLBACK)))) list.push(generic);
    if (!list.length) return console.log('No Playground cards to render.');
    const { chromium } = await import('playwright');
    fs.mkdirSync(path.join(ROOT, 'src/og'), { recursive: true });
    const server = http.createServer(serve);
    await new Promise((resolve, reject) => server.on('error', reject).listen(Number(process.env.OG_PORT || 0), '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    let browser;
    try {
        browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
        const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
        await frame(card);
        let failed = 0;
        for (const item of list) {
            // One broken page must not cost the other cards: report it and carry on.
            try {
                const shot = item.file && await screenshot(browser, base, item);
                const jpeg = await render(card, item, shot);
                fs.writeFileSync(localFile(item.card), jpeg);
                if (item.file) {
                    const file = localFile(item.file);
                    const html = fs.readFileSync(file, 'utf8');
                    const updated = withCard(html, item.card);
                    if (html !== updated) fs.writeFileSync(file, updated);
                }
                console.log(`${item.card}: ${jpeg.length} bytes`);
            } catch (error) {
                failed++;
                console.log(`FAIL ${item.url || item.card}: ${error.message.split('\n')[0]}`);
            }
        }
        if (failed) {
            console.log(failed + ' of ' + list.length + ' cards failed; those pages keep the fallback card.');
            process.exitCode = 1;
        }
    } finally {
        server.close();
        await browser?.close();
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT) await run(process.argv.slice(2));

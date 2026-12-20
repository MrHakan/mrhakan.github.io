// ===================================================================
// browser-downloads.mjs — downloads 98, the window that lists every
// release and how often it was downloaded
//
//   node .github/scripts/browser-downloads.mjs
//
// Opened the way a person opens it (start > programs, the projects
// folder's button, a phone), with every request off this machine refused,
// so what shows is data/downloads.json, the offline snapshot. Then the
// worker's address is answered with a fixture that has a different total,
// a release with no tag, a name that is html and a link that is not
// github, and the window has to swap to it, say it is live, and draw all
// of it safely.
// ===================================================================
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif' };
const server = http.createServer((req, res) => {
    let f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const LIVE_URL = 'https://gh-stats.mrhakan.workers.dev/downloads/details.json';
const browser = await chromium.launch();

let checks = 0, fail = 0;
const ok = (c, m, detail) => { checks++; console.log((c ? '  ok    ' : '  FAIL  ') + m + (!c && detail !== undefined ? '\n        ' + detail : '')); if (!c) fail++; };
const section = n => console.log('\n== ' + n + ' ==');

const SNAPSHOT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/downloads.json'), 'utf8'));
const GITHUB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/github.json'), 'utf8'));
const fmt = n => n.toLocaleString('en');

// a worker answer unlike the snapshot in every way that matters
const LIVE = {
    user: 'MrHakan', total: 99999, updated: new Date(Date.now() - 5 * 60000).toISOString(),
    repos: [
        { name: 'FolderLens', downloads: 50000, releases: 12, latest: { tag: 'v9.9.9', url: 'https://github.com/MrHakan/FolderLens/releases/tag/v9.9.9', published: '2026-11-30T10:00:00Z' } },
        { name: '<img src=x onerror="window.__pwned=1">', downloads: 30, releases: 1, latest: { tag: '<b>v1</b>', url: 'javascript:alert(1)', published: 'not a date' } },
        { name: 'Minecraft-Client', downloads: 49000, releases: 41, latest: { tag: 'v2.1.0', url: 'https://github.com/MrHakan/Minecraft-Client/releases/tag/v2.1.0', published: '2026-11-29T10:00:00Z' } },
        { name: 'no-tag-yet', downloads: 0, releases: 0, latest: null }
    ]
};

async function open({ viewport = { width: 1280, height: 800 }, mobile = false, live = null } = {}) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
    await ctx.route('**/*', r => {
        const u = r.request().url();
        if (live && u.split('?')[0] === LIVE_URL) {
            return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(live) });
        }
        return u.startsWith(BASE) || u.startsWith('data:') ? r.continue() : r.abort();
    });
    await ctx.addInitScript(() => {
        try { sessionStorage.setItem('welcomed', '1'); sessionStorage.setItem('booted', '1'); } catch (_) { }
        try { localStorage.setItem('sound-enabled', 'false'); } catch (_) { }
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.dismiss());
    await p.goto(BASE + '/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof startMenuAction === 'function');
    await p.evaluate(() => document.getElementById('boot-screen')?.remove());
    return { ctx, p, errors };
}

// start > programs > downloads 98, with real clicks
async function fromStartMenu(p) {
    await p.click('#start-button');
    await p.waitForFunction(() => !document.getElementById('start-menu').classList.contains('hidden'));
    const sub = '#start-menu .start-sub:has(button[onclick="startMenuAction(\'downloads\')"])';
    await p.click(sub + ' > .has-sub');
    await p.click(sub + ' button[onclick="startMenuAction(\'downloads\')"]');
}

// the window has drawn rows and is no longer waiting on the worker
const settled = p => p.waitForFunction(() => {
    const room = document.querySelector('.dl-room');
    const note = room && room.querySelector('.dl-note');
    return !!(room && room.querySelector('.dl-row') && note && !/asking|loading/.test(note.textContent));
}, null, { timeout: 15000 });

const read = p => p.evaluate(() => {
    const room = document.querySelector('.dl-room');
    const win = room.closest('.app-window');
    return {
        title: win.querySelector('.app-window-title').textContent,
        windows: document.querySelectorAll('.app-window .dl-room').length,
        total: room.querySelector('.dl-total-n').textContent,
        note: room.querySelector('.dl-note').textContent,
        rows: [...room.querySelectorAll('.dl-row')].map(r => ({
            name: r.querySelector('.dl-name').textContent,
            n: Number(r.querySelector('.dl-n b').textContent.replace(/,/g, '')),
            desc: (r.querySelector('.dl-desc') || {}).textContent || '',
            meta: r.querySelector('.dl-meta').textContent,
            href: r.querySelector('.dl-get').getAttribute('href'),
            target: r.querySelector('.dl-get').getAttribute('target'),
            rel: r.querySelector('.dl-get').getAttribute('rel'),
            text: r.querySelector('.dl-get').textContent.trim()
        })),
        cssLoaded: getComputedStyle(room.querySelector('.dl-page')).backgroundColor === 'rgb(255, 255, 255)',
        imgs: room.querySelectorAll('img, b b').length
    };
});

const sorted = rows => rows.every((r, i) => i === 0 || rows[i - 1].n >= r.n);

// WCAG contrast of an element's text against the first colour painted behind it
const contrast = (p, sel) => p.$$eval(sel, els => els.map(el => {
    const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
    const lum = c => c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    let bg = [255, 255, 255];
    for (let n = el; n; n = n.parentElement) {
        const c = rgb(getComputedStyle(n).backgroundColor);
        if (c.length === 3 || c[3] > 0.5) { bg = c; break; }
    }
    const a = lum(rgb(getComputedStyle(el).color)), b = lum(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}));

try {
    // ---------------------------------------------------------------
    section('the offline snapshot, opened from start > programs');
    // ---------------------------------------------------------------
    {
        const { ctx, p, errors } = await open();
        await fromStartMenu(p);
        await settled(p);
        // the rows come from the downloads snapshot and draw at once; descriptions and languages
        // come from data/github.json, a separate fetch that draws them in when it lands (35 KB,
        // which a busy runner can deliver after the rows). Wait for those, not just the rows
        if (GITHUB.repos.some(g => g.description && SNAPSHOT.repos.some(r => r.name === g.name)))
            await p.waitForSelector('.dl-room .dl-desc', { timeout: 10000 }).catch(() => { });
        const s = await read(p);
        ok(s.title === 'downloads 98', 'the window is called downloads 98', s.title);
        ok(s.cssLoaded, 'and its stylesheet came with it');
        ok(s.total === fmt(SNAPSHOT.total), 'the grand total is the snapshot\'s', s.total + ' vs ' + SNAPSHOT.total);
        ok(/offline snapshot/.test(s.note) && !/live/.test(s.note), 'and it says it is the offline snapshot', s.note);
        ok(s.rows.length === SNAPSHOT.repos.length, 'one row per repo with releases', s.rows.length + ' of ' + SNAPSHOT.repos.length);
        ok(sorted(s.rows), 'most downloaded first', s.rows.map(r => r.n).join(','));
        const top = SNAPSHOT.repos.slice().sort((a, b) => b.downloads - a.downloads)[0];
        ok(s.rows[0].name === top.name && s.rows[0].n === top.downloads, 'the top row is the most downloaded repo', s.rows[0].name);
        const byName = Object.fromEntries(SNAPSHOT.repos.map(r => [r.name, r]));
        const badLinks = s.rows.filter(r => {
            const src = byName[r.name];
            const want = src && src.latest ? src.latest.url : 'https://github.com/MrHakan/' + r.name + '/releases';
            return r.href !== want || r.target !== '_blank' || !/\bnoopener\b/.test(r.rel) || r.text !== 'get it';
        });
        ok(!badLinks.length, 'every "get it" goes to that release, in a new tab, with noopener', JSON.stringify(badLinks[0]));
        // a voice-control user says what they see: the link's name starts with it
        const names = await p.$$eval('.dl-room .dl-get', els => els.map(e => ({ text: e.textContent.trim(), name: e.getAttribute('aria-label') || e.textContent.trim() })));
        const mismatch = names.filter(n => !n.name.toLowerCase().startsWith(n.text.toLowerCase()));
        ok(names.length && !mismatch.length, 'every "get it" link\'s name starts with "get it"', JSON.stringify(mismatch[0]));
        // the rows light up under the mouse, so measure both: with the mouse away, and on a row under it
        // (where the mouse was left after the start menu decided this one on CI)
        await p.mouse.move(1, 1);
        const ranks = await contrast(p, '.dl-room .dl-rank');
        ok(ranks.length && Math.min(...ranks) >= 4.5, 'the rank numbers clear 4.5:1 on white', ranks.length && Math.min(...ranks).toFixed(2));
        await p.hover('.dl-room .dl-row');
        const hovered = await contrast(p, '.dl-room .dl-row:hover .dl-rank');
        ok(hovered.length === 1 && hovered[0] >= 4.5, 'and on a row under the mouse', hovered.length && hovered[0].toFixed(2));
        await p.mouse.move(1, 1);
        const tags = s.rows.filter(r => byName[r.name].latest && !r.meta.includes(byName[r.name].latest.tag));
        ok(!tags.length, 'and every row shows its latest tag', tags.map(r => r.name).join(', '));
        ok(s.rows.every(r => /\d{4}/.test(r.meta) || !byName[r.name].latest), 'and the date it came out');
        const known = GITHUB.repos.filter(g => g.description && byName[g.name]);
        const described = s.rows.filter(r => known.some(g => g.name === r.name && r.desc === g.description));
        ok(known.length === 0 || described.length === known.length, 'descriptions come from data/github.json', described.length + ' of ' + known.length);
        const langs = GITHUB.repos.filter(g => g.language && byName[g.name]);
        ok(langs.every(g => s.rows.find(r => r.name === g.name).meta.includes(g.language.toLowerCase())), 'and so do languages');

        // the icon on the start menu row and the title bar is in the font subset
        const iconWidth = await p.evaluate(async () => {
            await document.fonts.ready;
            const el = document.querySelector('.dl-room').closest('.app-window').querySelector('.app-window-header .material-symbols-outlined');
            return { name: el.textContent.trim(), w: el.getBoundingClientRect().width };
        });
        ok(iconWidth.name === 'rocket_launch' && iconWidth.w < 30, 'its icon is a glyph, not a word', JSON.stringify(iconWidth));

        // keyboard: refresh, then tab into the first link
        await p.focus('.dl-room [data-act="refresh"]');
        await p.keyboard.press('Tab');
        const focused = await p.evaluate(() => document.activeElement.className + ' ' + (document.activeElement.closest('.dl-row') || {}).dataset?.repo);
        ok(/dl-get/.test(focused) && focused.includes(s.rows[0].name), 'tab goes from refresh to the first "get it"', focused);
        await p.focus('.dl-room [data-act="refresh"]');
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => document.querySelector('.dl-room [data-act="refresh"]').getAttribute('aria-busy') === 'true'
            || /offline snapshot$/.test(document.querySelector('.dl-note').textContent));
        await settled(p);
        const again = await read(p);
        ok(/offline snapshot/.test(again.note) && again.rows.length === s.rows.length, 'refresh with no network keeps the snapshot, no error wall', again.note);
        ok(await p.evaluate(() => document.activeElement && document.activeElement.dataset.act === 'refresh'), 'and keeps the keyboard where it was');

        // a second open is the same window, brought forward
        await fromStartMenu(p);
        await p.waitForTimeout(0);
        await p.waitForFunction(() => !document.querySelector('.lazy-loading'));
        ok((await read(p)).windows === 1, 'opening it again does not make a second window');

        // find: knows it by what people call it
        const hits = await p.evaluate(() => siteSearchIndex().filter(e => /downloads 98/.test(e.name)).map(e => e.keywords).join(' '));
        ok(/\bdownloads\b/.test(hits) && /\breleases\b/.test(hits), 'find: has it under downloads and releases', hits);

        ok(!errors.length, '0 page errors', errors.join(' | '));
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('the live numbers, from the projects folder');
    // ---------------------------------------------------------------
    {
        const { ctx, p, errors } = await open({ live: LIVE });
        await p.evaluate(() => showSection('github'));
        await p.click('#section-github button[onclick="startMenuAction(\'downloads\')"]');
        await p.waitForFunction(() => /live/.test(document.querySelector('.dl-note')?.textContent || ''), null, { timeout: 15000 });
        await settled(p);
        const s = await read(p);
        ok(s.total === fmt(LIVE.total), 'the total swaps to the live one', s.total);
        ok(/^● live/.test(s.note) && /5 min ago/.test(s.note), 'and the note says live, and when it was counted', s.note);
        const live = await contrast(p, '.dl-room .dl-note.live');
        ok(live.length === 1 && live[0] >= 4.5, 'and that note clears 4.5:1 on the grey', live.map(c => c.toFixed(2)).join());
        ok(s.rows.length === LIVE.repos.length, 'the rows are the live rows', s.rows.map(r => r.name).join(', '));
        ok(sorted(s.rows) && s.rows[0].name === 'FolderLens' && s.rows[1].name === 'Minecraft-Client',
            'still sorted by downloads, whatever order the worker sent', s.rows.map(r => r.name).join(', '));
        ok(s.rows[0].href === LIVE.repos[0].latest.url, 'a live link is the live release', s.rows[0].href);
        const evil = s.rows.find(r => r.name.startsWith('<img'));
        ok(evil && s.imgs === 0 && !(await p.evaluate(() => window.__pwned)), 'a name that is html is drawn as text', evil && evil.name);
        ok(evil && /^https:\/\/github\.com\/MrHakan\/[^/]+\/releases$/.test(evil.href), 'and a link that is not github becomes the repo\'s releases page', evil && evil.href);
        ok(evil && evil.meta.includes('<b>v1</b>'), 'its tag is text too');
        const none = s.rows.find(r => r.name === 'no-tag-yet');
        ok(none && none.href === 'https://github.com/MrHakan/no-tag-yet/releases' && /no tag/.test(none.meta), 'a repo with no latest release still gets a row and a link', none && none.href);
        ok(!errors.length, '0 page errors', errors.join(' | '));
        await ctx.close();
    }

    // ---------------------------------------------------------------
    section('a phone, 390x844');
    // ---------------------------------------------------------------
    {
        const { ctx, p, errors } = await open({ viewport: { width: 390, height: 844 }, mobile: true, live: LIVE });
        await p.tap('#start-button');
        await p.waitForFunction(() => !document.getElementById('start-menu').classList.contains('hidden'));
        const sub = '#start-menu .start-sub:has(button[onclick="startMenuAction(\'downloads\')"])';
        await p.tap(sub + ' > .has-sub');
        await p.tap(sub + ' button[onclick="startMenuAction(\'downloads\')"]');
        await p.waitForFunction(() => /live/.test(document.querySelector('.dl-note')?.textContent || ''), null, { timeout: 15000 });
        const geo = await p.evaluate(() => {
            const de = document.documentElement;
            const win = document.querySelector('.dl-room').closest('.app-window').getBoundingClientRect();
            const out = [...document.querySelectorAll('.dl-room *')].filter(el => {
                const r = el.getBoundingClientRect();
                return r.width && (r.right > win.right + 1 || r.left < win.left - 1);
            }).map(el => el.className);
            return { overflow: de.scrollWidth - de.clientWidth, right: win.right, width: de.clientWidth, out };
        });
        ok(geo.overflow <= 0, 'no horizontal overflow on the page', geo.overflow + 'px');
        ok(geo.right <= geo.width, 'the window fits the screen', geo.right + ' of ' + geo.width);
        ok(!geo.out.length, 'and nothing sticks out of the window', geo.out.slice(0, 5).join(', '));
        // css pixels, before js/scale.js zooms the desktop to fit the phone
        const tap = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.dl-get')).minHeight));
        ok(tap >= 36, '"get it" is big enough for a finger', tap + 'px');
        ok(!errors.length, '0 page errors', errors.join(' | '));
        await ctx.close();
    }
} catch (e) {
    ok(false, 'the run finished', e.stack);
} finally {
    await browser.close();
    server.close();
}

console.log(`\n${checks - fail} of ${checks} checks passed`);
process.exit(fail ? 1 : 0);

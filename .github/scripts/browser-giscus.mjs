// Exercise the real board loader and markup, replacing only remote services.
// This test must report application exceptions and CORS errors, including in
// the embedded Guestbook document. No console-error filter is used here.
//
// Signing the guestbook goes to the board Worker (mock-board.mjs stands in for
// it and for Turnstile); a shout is a comment on the shoutbox gist, which the
// desktop copies and opens, and the wall reads that gist through the Worker's
// cache. Giscus is only reachable through an explicit
// composer link (guestbook.html?composer=giscus), and nothing on the desktop
// offers it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, devices } from 'playwright';
import { mockGiscus } from './mock-giscus.mjs';
import { mockBoard } from './mock-board.mjs';

const BASE = process.env.SITE_URL || 'http://localhost:8099';
const origin = new URL(BASE).origin;
const productionGiscus = JSON.parse(fs.readFileSync('data/site.json', 'utf8')).giscus;
const SHOUT_GIST = JSON.parse(fs.readFileSync('data/site.json', 'utf8')).boards.shouts;
const SHOUT_COMMENTS = [{
    id: 10, created_at: '2026-11-05T16:06:15Z', html_url: 'https://gist.github.com/MrHakan/' + SHOUT_GIST + '#gistcomment-10',
    user: { login: 'lokumisadog', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' }, body: 'name: lokumisadog\n\nAlagar is the goat'
}];
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
fs.mkdirSync('.ci-shots', { recursive: true });
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; console.log('ok ' + message); };

// Keep testing the dormant composer with an explicit enabled fixture while
// separately verifying the actual disabled production configuration below.
async function setup(options = {}, mode = 'ready', config = { ...productionGiscus, enabled: true }) {
    const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
    await context.addInitScript(() => {
        sessionStorage.setItem('welcomed', '1');
        sessionStorage.setItem('booted', '1');
        window.__openedUrls = [];
        window.open = url => { window.__openedUrls.push(String(url)); return null; };
        Object.defineProperty(navigator, 'clipboard', { configurable: true,
            value: { writeText: value => { window.__copied = value; return Promise.resolve(); } } });
    });
    // Decorative images and public APIs have no bearing on board wiring.
    // Keep application files real, and give unrelated services deterministic
    // responses rather than discarding browser errors caused by failed requests.
    await context.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
        const headers = { 'Access-Control-Allow-Origin': '*' };
        if (url.hostname === 'api.github.com') return route.fulfill({ contentType: 'application/json', headers,
            body: url.pathname.endsWith('/MrHakan') ? '{}' : url.pathname === '/gists/' + SHOUT_GIST + '/comments' ? JSON.stringify(SHOUT_COMMENTS) : '[]' });
        if (request.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>', headers });
        if (request.resourceType() === 'stylesheet') return route.fulfill({ contentType: 'text/css', body: '', headers });
        throw new Error('Unmocked external dependency: ' + url.href);
    });
    // registered after the catch-all, so these answer first
    const requests = await mockGiscus(context, { mode });
    const board = await mockBoard(context);
    if (config !== undefined) await context.route('**/data/site.json', async route => {
        const data = await (await route.fetch()).json();
        data.giscus = config;
        await route.fulfill({ json: data });
    });
    const errors = [];
    context.on('page', page => {
        page.on('pageerror', error => errors.push('pageerror: ' + error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    });
    return { context, requests, board, errors, page: await context.newPage() };
}

const draftMessage = 'hello <img src=x onerror="window.__draftExecuted=1">';
const formOf = kind => kind === 'shouts' ? '#shout-form' : '#guestbook-form';
async function fillBoard(scope, kind) {
    await scope.locator(kind === 'shouts' ? '#shout-name' : '#gb-name').fill('test visitor');
    await scope.locator(kind === 'shouts' ? '#shout-message' : '#gb-message').fill(draftMessage);
    if (kind === 'guestbook') await scope.locator('#gb-website').fill('example.com');
    await scope.locator(formOf(kind) + ' button[type="submit"]').click();
}
// what the form says once the Worker has answered
async function outcome(scope, kind) {
    const status = scope.locator(formOf(kind) + ' [role="status"]');
    await status.filter({ hasText: /shouted|signed|slow down|robot check|did not|could not|down/ }).waitFor({ timeout: 15000 }).catch(() => { });
    return (await status.textContent()) || '';
}
// sign / shout, and check it went to the Worker and nowhere else
async function postToWorker(scope, kind, board, label) {
    const before = board.posts.length;
    await fillBoard(scope, kind);
    const said = await outcome(scope, kind);
    check(/^(shouted|signed)\b/.test(said), label + ': ' + kind + ' posts straight to the board Worker and says so (' + said + ')');
    const post = board.posts.slice(before).find(p => p.path === '/' + kind);
    check(!!post && post.origin === origin && post.body.message === draftMessage.trim() && /^XXXX\.DUMMY\.TOKEN\.[a-z0-9]+$/.test(post.body.turnstile)
        && (kind === 'shouts' || post.body.website === 'https://example.com/'),
        label + ': ' + kind + ' sends the draft as typed, with a Turnstile token and its own origin');
    const wall = scope.locator(kind === 'shouts' ? '#shoutbox-messages' : '#guestbook-entries');
    await wall.filter({ hasText: draftMessage }).waitFor({ timeout: 10000 }).catch(() => { });
    const state = await scope.locator('body').evaluate((body, wallSel) => ({
        shown: document.querySelector(wallSel).textContent.includes('hello <img'),
        injected: !!document.querySelector(wallSel + ' img[onerror]'),
        executed: !!window.__draftExecuted, copied: window.__copied, opened: window.__openedUrls.length
    }), kind === 'shouts' ? '#shoutbox-messages' : '#guestbook-entries');
    check(state.shown && !state.injected && !state.executed, label + ': ' + kind + ' entry is on the wall, its markup as text that never executes');
    check(state.copied === undefined && state.opened === 0, label + ': ' + kind + ' posting copies nothing and opens no gist');
}
// a shout is a gist comment: the draft is copied, the gist opens, and
// neither the Worker nor Turnstile hears of it
async function shoutOnGist(page, board, label) {
    const before = { posts: board.posts.length, scripts: board.scripts.length };
    await page.locator('#shout-name').fill('test visitor');
    await page.locator('#shout-message').fill(draftMessage);
    await page.locator('[data-board="shouts"] button').click();
    const dialog = page.locator('.retro-dialog-overlay');
    await dialog.waitFor({ timeout: 10000 });
    check(/shout on the gist/.test(await dialog.textContent()), label + ': shout it! explains the gist comment, it posts nothing by itself');
    await dialog.locator('.retro-dialog-buttons button').first().click();
    const state = await page.evaluate(() => ({ copied: window.__copied, opened: window.__openedUrls.slice(), executed: !!window.__draftExecuted }));
    check(state.opened.length === 1 && state.opened[0] === 'https://gist.github.com/MrHakan/' + SHOUT_GIST + '#comments'
        && /name: test visitor/.test(state.copied || '') && state.copied.includes(draftMessage) && !state.executed,
        label + ': it copies the comment and opens the shoutbox gist');
    check(board.posts.length === before.posts && board.scripts.length === before.scripts,
        label + ': and nothing goes to the Worker or loads Turnstile');
    await page.evaluate(() => { window.__openedUrls.length = 0; window.__copied = undefined; });
}
const closeContext = async context => {
    await context.unrouteAll({ behavior: 'wait' });
    await context.close();
};
// the composer is a page of its own now: nothing on the desktop opens it
async function giscusComposer(context, kind) {
    const page = await context.newPage();
    await page.goto(BASE + '/guestbook.html?composer=giscus' + (kind === 'shouts' ? '&board=shouts' : ''));
    await page.locator('#giscus-mount[data-state="ready"]').waitFor();
    const url = new URL(await page.locator('#giscus-mount iframe').getAttribute('src'));
    check(url.searchParams.get('term') === (kind === 'shouts' ? 'Shoutbox' : 'Guestbook'), kind + ': Giscus reaches its distinct discussion term');
    check(url.searchParams.get('repo') === 'MrHakan/mrhakan.github.io' && url.searchParams.get('categoryId') === 'DIC_kwDOFNnvlM4DEF5L', kind + ': verified repo and category reach the widget');
    check(url.searchParams.get('mapping') === 'specific' && url.searchParams.get('theme') === origin + '/css/giscus-win98.css', kind + ': mapping and Win98 theme survive the optional composer');
    check(!await page.locator('#guestbook-form').isVisible(), kind + ': the composer does not expose the wrong legacy form');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2), kind + ': the composer fits the screen');
    return page;
}

try {
    {
        check(productionGiscus.enabled === false, 'Giscus is explicitly disabled in production');
        const { context, page, requests, board, errors } = await setup({}, 'ready', productionGiscus);
        await page.goto(BASE + '/index.html');
        await page.evaluate(() => showSection('guestbook'));
        const guest = page.frameLocator('#guestbook-frame');
        await guest.locator('#guestbook-form').waitFor();
        await postToWorker(guest, 'guestbook', board, 'production');
        check(await page.locator('.retro-dialog-overlay').count() === 0, 'guestbook: no chooser and no copy-paste dialog on the way');
        await shoutOnGist(page, board, 'production');
        await page.goto(BASE + '/guestbook.html?composer=giscus&board=shouts');
        await page.locator('#giscus-mount').filter({ hasText: 'not configured' }).waitFor();
        check(requests.length === 0 && errors.length === 0, 'disabled Giscus makes no widget requests, including direct composer links: ' + errors.join('\n'));
        await closeContext(context);
    }
    for (const [name, options] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', devices['Pixel 7']]]) {
        const { context, page, requests, board, errors } = await setup(options);
        await page.goto(BASE + '/index.html');
        await page.locator('#shout-name').waitFor();
        await page.evaluate(() => showSection('guestbook'));
        const embedded = page.frameLocator('#guestbook-frame');
        await embedded.locator('#guestbook-form').waitFor();
        // the shoutbox reads its wall once it is on screen, which a phone has to scroll to
        await page.locator('#shoutbox-messages').scrollIntoViewIfNeeded();
        await page.locator('#shoutbox-messages').filter({ hasText: 'Alagar is the goat' }).waitFor({ timeout: 10000 }).catch(() => { });
        await embedded.locator('#guestbook-entries').filter({ hasText: 'pekeren' }).waitFor({ timeout: 10000 }).catch(() => { });
        check(/Alagar is the goat/.test(await page.locator('#shoutbox-messages').textContent())
            && /pekeren/.test(await embedded.locator('#guestbook-entries').textContent()), name + ': the shoutbox reads its gist, the guestbook the board Worker');
        check(board.requests.some(r => r.path === '/shouts/gist/' + SHOUT_GIST)
            && board.requests.filter(r => r.path.startsWith('/shouts')).every(r => r.path === '/shouts/gist/' + SHOUT_GIST && r.method === 'GET'),
            name + ': the shoutbox reads its gist through the Worker\'s cache, and only reads');
        check(requests.length === 0, name + ': both original boards load without contacting Giscus, even with it configured');
        await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
            origin: location.origin, source: window, data: { guestbookSign: { name: 'forged', message: 'not a visitor submission' } }
        })));
        check(await page.locator('.retro-dialog-overlay').count() === 0, name + ': a forged sign message opens nothing');
        check(await page.locator('#shoutbox-messages').isVisible() && await page.locator('#shout-name').isVisible(), name + ': original compact Shoutbox wall and inputs stay visible');
        check(await page.locator('#shout-giscus-mount').count() === 0, name + ': no large widget replaces Shoutbox');
        await page.screenshot({ path: '.ci-shots/boards-legacy-' + name + '.png', fullPage: true });

        await postToWorker(embedded, 'guestbook', board, name);
        await shoutOnGist(page, board, name);
        check(await page.locator('.retro-dialog-overlay').count() === 0 && requests.length === 0, name + ': configured Giscus is never offered by the desktop forms');
        for (const frame of page.frames().filter(frame => new URL(frame.url()).origin === origin)) {
            check(await frame.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2), name + ': board frame ' + new URL(frame.url()).pathname + ' fits the screen');
        }

        const composers = [await giscusComposer(context, 'shouts'), await giscusComposer(context, 'guestbook')];
        check(requests.filter(url => url.includes('/client.js')).length === 2, name + ': widgets load only for the two explicit composer links');
        check(board.posts.length === 1, name + ': and the composers post nothing to the board Worker');
        const css = await context.request.get(BASE + '/css/giscus-win98.css');
        check(css.ok() && (await css.text()).includes('--w98-face'), name + ': real custom stylesheet remains served');
        await composers[1].screenshot({ path: '.ci-shots/boards-giscus-' + name + '.png', fullPage: true });
        for (const p of composers) await p.close();
        check(errors.length === 0, name + ': no browser exceptions or console errors: ' + errors.join('\n'));

        // Keep a real rejected cross-origin request and an application throw:
        // changing the default board must never mask the original CI failure.
        await context.route('https://giscus.app/cors-probe', route => route.fulfill({ body: 'wrong CORS origin', headers: { 'Access-Control-Allow-Origin': 'https://untrusted.invalid' } }));
        await page.evaluate(async () => {
            await fetch('https://giscus.app/cors-probe').catch(() => {});
            setTimeout(() => { throw new Error('application regression sentinel'); }, 0);
        });
        await new Promise(resolve => setTimeout(resolve, 100));
        check(errors.some(error => error.includes('CORS policy')) && errors.some(error => error.includes('application regression sentinel')), name + ': collector still detects real CORS and application failures');
        await closeContext(context);
    }

    for (const [name, config] of [['disabled', {}], ['partial', { repo: 'MrHakan/mrhakan.github.io', repoId: 'R_test', categoryId: '' }]]) {
        const { context, page, requests, board, errors } = await setup({}, 'ready', config);
        await page.goto(BASE + '/guestbook.html');
        await postToWorker(page, 'guestbook', board, name);
        check(await page.locator('#guestbook-form').isVisible() && requests.length === 0, name + ': unconfigured Giscus leaves the guestbook form working');
        await page.goto(BASE + '/guestbook.html?composer=giscus&board=shouts');
        await page.locator('#giscus-mount').filter({ hasText: 'not configured' }).waitFor();
        check(!await page.locator('#guestbook-form').isVisible() && requests.length === 0, name + ': a missing Shoutbox config never posts to Guestbook instead');
        check(errors.length === 0, name + ': no application errors');
        await closeContext(context);
    }
    {
        const { context, page, errors } = await setup({}, 'missing');
        await page.goto(BASE + '/guestbook.html?composer=giscus');
        await page.waitForSelector('#giscus-mount[data-state="ready"]');
        check(!await page.locator('#guestbook-form').isVisible(), 'empty discussions stay available for a first Giscus comment');
        await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
            origin: 'https://giscus.app', source: window, data: { giscus: { error: 'forged failure' } }
        })));
        check(await page.locator('#giscus-mount').getAttribute('data-state') === 'ready', 'another window cannot fail the composer');
        check(errors.length === 0, 'empty-discussion handling has no browser errors');
        await closeContext(context);
    }
    {
        const { context, page, errors } = await setup({}, 'silent');
        await page.clock.install();
        await page.goto(BASE + '/guestbook.html?composer=giscus&board=shouts');
        await page.locator('#giscus-mount').scrollIntoViewIfNeeded();
        await page.waitForSelector('#giscus-mount iframe');
        await page.clock.runFor(16000);
        await page.waitForSelector('#giscus-mount[data-state="failed"]');
        check((await page.locator('#giscus-mount a').getAttribute('href')).includes('Shoutbox'), 'a stalled composer offers the correct GitHub discussion');
        check(!await page.locator('#guestbook-form').isVisible() && errors.length === 0, 'a stalled Shoutbox never exposes a Guestbook posting form');
        await closeContext(context);
    }
    for (const mode of ['blocked', 'error']) {
        const { context, page, board, errors } = await setup({}, mode);
        for (const kind of ['shouts', 'guestbook']) {
            const composer = await context.newPage();
            await composer.goto(BASE + '/guestbook.html?composer=giscus' + (kind === 'shouts' ? '&board=shouts' : ''));
            await composer.locator('#giscus-mount[data-state="failed"]').waitFor();
            check((await composer.locator('#giscus-mount a').getAttribute('href')).includes(kind === 'shouts' ? 'Shoutbox' : 'Guestbook'), mode + ': ' + kind + ' fallback uses its own thread');
            await composer.close();
        }
        // a failed composer takes nothing down with it: the desktop still posts
        await page.goto(BASE + '/index.html');
        await page.evaluate(() => showSection('guestbook'));
        const embedded = page.frameLocator('#guestbook-frame');
        await embedded.locator('#guestbook-form').waitFor();
        await postToWorker(embedded, 'guestbook', board, mode);
        check(!errors.some(error => error.startsWith('pageerror:') || error.includes('CORS')), mode + ': recovery introduces no application exception or CORS error');
        await closeContext(context);
    }
    console.log(`All ${checks} Giscus browser checks passed`);
} finally {
    for (const context of browser.contexts()) await context.unrouteAll({ behavior: 'wait' });
    await browser.close();
}

// ===================================================================
// server/board/test/browser.mjs — the real site against the board Worker
//
//   --live   read only, against https://site-board.mrhakan.workers.dev:
//            the shoutbox and the guestbook show the imported history, the
//            "online" counter shows a number, nothing errors. Posts nothing.
//   --local  posting, against `wrangler dev --local` on :8787 (secret = the
//            always-pass test secret) and :8788 (always-fail), with the
//            page's Worker URL and Turnstile sitekey swapped for those and
//            Cloudflare's test sitekeys. Never touches the live board.
//
// Needs the site on BASE (default http://127.0.0.1:8240) and, for --local,
// the two dev servers; see server/board/README.md for the commands.
// ===================================================================
import { chromium } from 'playwright';
import fs from 'fs';

const MODE = process.argv[2];
if (!['--live', '--local'].includes(MODE)) throw Error('use --live or --local');
const BASE = process.env.BASE || 'http://127.0.0.1:8240';
const LIVE = 'https://site-board.mrhakan.workers.dev';
const PASS_KEY = '1x00000000000000000000AA', BLOCK_KEY = '2x00000000000000000000AB';
const RUN_IP = '10.' + [0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join('.');

let checks = 0, failures = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg);
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});

// opts: { api: where the Worker URL goes, sitekey, person, errorsOk: RegExp }
async function open(path, opts = {}) {
    const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1366, height: 900 } });
    await ctx.addInitScript(() => { try { sessionStorage.setItem('booted', '1'); sessionStorage.setItem('welcomed', '1'); localStorage.setItem('sound-enabled', 'false'); } catch (e) { } });
    // the counter stays away from a browser a test drives; this one is a person
    if (opts.person) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    const log = { errors: [], requests: [], posts: [] };
    ctx.on('request', r => {
        log.requests.push(r.url());
        if (r.method() === 'POST' && r.url().includes('site-board')) log.posts.push(r.url());
    });
    if (opts.api) {
        await ctx.route(LIVE + '/**', async route => {
            if (opts.api === 'down') return route.abort();
            const url = route.request().url().replace(LIVE, opts.api);
            // wrangler dev takes the client's word for its ip (the edge would
            // not), so each run gets its own rate-limit bucket
            const res = await route.fetch({ url, headers: { ...route.request().headers(), 'cf-connecting-ip': RUN_IP } });
            return route.fulfill({ response: res });
        });
    }
    if (opts.sitekey) {
        await ctx.route('**/js/board.js', route => route.fulfill({
            status: 200, contentType: 'text/javascript',
            body: fs.readFileSync(new URL('../../../js/board.js', import.meta.url), 'utf8').replace(/0x4[0-9A-Za-z_-]+/, opts.sitekey)
        }));
    }
    if (opts.gist) {
        await ctx.route('https://api.github.com/**', route => route.fulfill({
            status: 200, contentType: 'application/json',
            body: JSON.stringify(/\/gists\//.test(route.request().url()) ? opts.gist : [])
        }));
    }
    const page = await ctx.newPage();
    const tag = path;
    page.on('pageerror', e => log.errors.push(tag + ' pageerror: ' + e.message));
    page.on('console', m => {
        if (m.type() !== 'error') return;
        const t = m.text() + ' @ ' + ((m.location() || {}).url || '');
        if (opts.errorsOk && opts.errorsOk.test(t)) return;
        log.errors.push(tag + ' console: ' + t);
    });
    await page.goto(path.startsWith('about:') ? path : BASE + '/' + path, { waitUntil: 'load' });
    return { ctx, page, log };
}
const text = (page, sel) => page.locator(sel).first().textContent().catch(() => '');

if (MODE === '--live') {
    // ===============================================================
    section('the desktop, against the live Worker');
    // ===============================================================
    const { ctx, page, log } = await open('index.html', { person: true });
    await page.waitForFunction(() => /lokumisadog/.test(document.getElementById('shoutbox-messages').textContent), null, { timeout: 20000 }).catch(() => { });
    const wall = await text(page, '#shoutbox-messages');
    expect(/lokumisadog/.test(wall) && /Alagar is the goat/.test(wall), 'the shoutbox reads the imported history', wall.slice(0, 160));
    expect(/@KenzoNight/.test(wall), 'with the github account each old shout came from', wall.slice(0, 300));
    expect(log.requests.some(u => u.startsWith(LIVE + '/shouts')) && !log.requests.some(u => /api\.github\.com\/gists/.test(u)),
        'from the Worker, not the gist');
    await page.waitForFunction(() => !document.getElementById('online-col').hidden, null, { timeout: 20000 }).catch(() => { });
    const frame = page.frames().find(f => /embed\/online\.html/.test(f.url()));
    const online = frame ? await frame.locator('output').textContent() : null;
    expect(frame && /^[1-9]\d*$/.test(online || ''), 'the online counter shows a number', online);
    const look = await page.evaluate(() => {
        const panel = document.getElementById('counter-panel').getBoundingClientRect();
        const f = document.querySelector('#online-box iframe').getBoundingClientRect();
        return { fits: f.right <= panel.right && f.width > 0, sandbox: document.querySelector('#online-box iframe').getAttribute('sandbox') };
    });
    expect(look.fits && look.sandbox === null, 'in its box in the taskbar panel', JSON.stringify(look));
    expect(!log.requests.some(u => /whos\.amung\.us|waust\.at|dtscout/.test(u)), 'and nothing asks whos.amung.us or its trackers');
    expect(!log.requests.some(u => /challenges\.cloudflare\.com|\/js\/board\.js/.test(u)), 'a visit that only reads loads no Turnstile and no board.js');
    const cookies = await ctx.cookies();
    expect(!cookies.some(c => /workers\.dev|dtscout|amung/.test(c.domain)), 'no cookie from the Worker or a tracker', JSON.stringify(cookies.map(c => c.domain)));

    // the guestbook window is guestbook.html in a frame
    await page.evaluate(() => showSection('guestbook'));
    const gb = page.frameLocator('#guestbook-frame');
    await gb.locator('#guestbook-entries').filter({ hasText: 'pekeren' }).waitFor({ timeout: 20000 }).catch(() => { });
    const entries = await gb.locator('#guestbook-entries').textContent().catch(() => '');
    expect(/pekeren/.test(entries) && /nigeria'dan selamlar/.test(entries) && /ilk imza benden/.test(entries),
        'the guestbook reads its imported history', entries.slice(0, 200));
    expect(/2026-07-17/.test(entries), 'old date-only entries keep their dates');
    const status = await gb.locator('#guestbook-form [role="status"]').textContent();
    expect(status === '', 'and nobody is told posting is down', status);
    await page.waitForTimeout(1500);
    expect(log.errors.length === 0, 'no page errors and no console errors', log.errors.join('\n        '));
    await ctx.close();

    const phone = await open('guestbook.html', { viewport: { width: 390, height: 844 } });
    await phone.page.locator('#guestbook-entries').filter({ hasText: 'pekeren' }).waitFor({ timeout: 20000 }).catch(() => { });
    const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(/pekeren/.test(await text(phone.page, '#guestbook-entries')) && over <= 0, 'the standalone guestbook reads on a phone without overflowing', over);
    expect(phone.log.errors.length === 0, 'with no errors either', phone.log.errors.join('\n        '));
    await phone.ctx.close();
} else {
    // the dev servers answer 403/429 on purpose below, which chrome logs
    const expected = /status of (403|429)|Failed to load resource/;
    // ===============================================================
    section('posting, against wrangler dev with the always-pass test keys');
    // ===============================================================
    const { ctx, page, log } = await open('index.html', { api: 'http://127.0.0.1:8787', sitekey: PASS_KEY, errorsOk: expected });
    await page.waitForFunction(() => /lokumisadog/.test(document.getElementById('shoutbox-messages').textContent), null, { timeout: 20000 }).catch(() => { });
    expect(!log.requests.some(u => /challenges\.cloudflare\.com|\/js\/board\.js/.test(u)), 'nothing for posting is loaded before a form is touched');
    await page.locator('#shout-name').click();
    await page.waitForFunction(() => window.turnstile && document.querySelector('#shout-form [data-challenge] iframe, #shout-form [data-challenge] input'), null, { timeout: 20000 }).catch(() => { });
    expect(log.requests.some(u => /\/js\/board\.js/.test(u)) && log.requests.some(u => /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/.test(u)),
        'focusing the form fetches board.js and Turnstile');
    const msg = 'local test shout ' + Date.now().toString(36);
    await page.locator('#shout-name').fill('playwright');
    await page.locator('#shout-message').fill(msg);
    await page.locator('#shout-form button[type="submit"]').click();
    await page.waitForFunction(() => /shouted|slow down|robot check|did not|could not/.test(document.querySelector('#shout-form [role="status"]').textContent), null, { timeout: 30000 }).catch(() => { });
    expect(/shouted/.test(await text(page, '#shout-form [role="status"]')), 'a shout goes up and says so', await text(page, '#shout-form [role="status"]'));
    await page.waitForFunction(m => document.getElementById('shoutbox-messages').textContent.includes(m), msg, { timeout: 10000 }).catch(() => { });
    expect((await text(page, '#shoutbox-messages')).includes(msg), 'and is on the wall', (await text(page, '#shoutbox-messages')).slice(0, 120));
    expect(await page.locator('#shout-message').inputValue() === '' && await page.locator('#shout-name').inputValue() === 'playwright',
        'the message box empties, the name stays');

    await page.locator('#shout-message').fill('<img src=x onerror="window.__pwned=1">second');
    await page.locator('#shout-form button[type="submit"]').click();
    await page.waitForFunction(() => /slow down/.test(document.querySelector('#shout-form [role="status"]').textContent), null, { timeout: 30000 }).catch(() => { });
    expect(/slow down bradar.*try again in \d+ s/.test(await text(page, '#shout-form [role="status"]')), 'a second within 20 s is told to wait', await text(page, '#shout-form [role="status"]'));
    expect(await page.locator('#shout-message').inputValue() !== '', 'and keeps what was typed');
    expect(log.errors.length === 0, 'no unexpected errors on the desktop', log.errors.join('\n        '));
    await ctx.close();

    // ===============================================================
    section('the guestbook page');
    // ===============================================================
    {
        const { ctx, page, log } = await open('guestbook.html', { api: 'http://127.0.0.1:8787', sitekey: PASS_KEY, errorsOk: expected });
        await page.locator('#guestbook-entries').filter({ hasText: 'pekeren' }).waitFor({ timeout: 20000 }).catch(() => { });
        const say = 'hello <b>from</b> the local test ' + Date.now().toString(36);
        await page.locator('#gb-name').fill('playwright');
        await page.locator('#gb-website').fill('example.com');
        await page.locator('#gb-message').fill(say);
        await page.locator('#guestbook-form button[type="submit"]').click();
        await page.waitForFunction(() => /signed|slow down|robot check|did not|could not/.test(document.querySelector('#guestbook-form [role="status"]').textContent), null, { timeout: 30000 }).catch(() => { });
        expect(/signed/.test(await text(page, '#guestbook-form [role="status"]')), 'signing works', await text(page, '#guestbook-form [role="status"]'));
        await page.locator('#guestbook-entries').filter({ hasText: say }).waitFor({ timeout: 10000 }).catch(() => { });
        const html = await page.locator('#guestbook-entries').innerHTML();
        expect(html.includes('hello &lt;b&gt;from&lt;/b&gt;') && /href="https:\/\/example\.com\/"/.test(html),
            'the entry shows, markup as text, the bare domain as a link', html.slice(0, 300));

        await page.locator('#gb-website').fill('javascript:alert(1)');
        await page.locator('#gb-message').fill('nope');
        const before = log.posts.length;
        await page.locator('#guestbook-form button[type="submit"]').click();
        await page.waitForTimeout(300);
        expect(/website is not a link/.test(await text(page, '#guestbook-form [role="status"]')) && log.posts.length === before,
            'a javascript: website is refused before it is sent', await text(page, '#guestbook-form [role="status"]'));
        expect(log.errors.length === 0, 'no unexpected errors', log.errors.join('\n        '));
        await ctx.close();
    }
    {
        // a submit in the gap before the scripts arrive is kept, then sent
        const { ctx, page, log } = await open('about:blank', { api: 'http://127.0.0.1:8787', sitekey: PASS_KEY, errorsOk: expected });
        await page.route('**/js/index.js', async r => { await new Promise(x => setTimeout(x, 800)); r.continue(); });
        await page.goto(BASE + '/guestbook.html', { waitUntil: 'commit' });
        await page.locator('#gb-name').fill('early bird');
        await page.locator('#gb-message').fill('typed before the scripts arrived');
        await page.locator('#guestbook-form button[type="submit"]').click({ noWaitAfter: true });
        await page.waitForFunction(() => /signed|slow down|robot check|did not|could not/.test(document.querySelector('#guestbook-form [role="status"]').textContent), null, { timeout: 30000 }).catch(() => { });
        expect(/signed/.test(await text(page, '#guestbook-form [role="status"]')) && /\/guestbook\.html$/.test(page.url()),
            'a guestbook signed before its scripts arrive still gets signed, without a reload', await text(page, '#guestbook-form [role="status"]'));
        expect(log.errors.length === 0, 'no unexpected errors', log.errors.join('\n        '));
        await ctx.close();
    }

    // ===============================================================
    section('when the robot check says no');
    // ===============================================================
    {
        const { ctx, page, log } = await open('guestbook.html', { api: 'http://127.0.0.1:8788', sitekey: PASS_KEY, errorsOk: expected });
        await page.locator('#gb-name').fill('playwright');
        await page.locator('#gb-message').fill('the server-side check fails');
        await page.locator('#guestbook-form button[type="submit"]').click();
        await page.waitForFunction(() => /signed|robot check|did not|could not/.test(document.querySelector('#guestbook-form [role="status"]').textContent), null, { timeout: 30000 }).catch(() => { });
        expect(/robot check said no/.test(await text(page, '#guestbook-form [role="status"]')), 'the always-fail secret is refused by the Worker, and the form says so', await text(page, '#guestbook-form [role="status"]'));
        await ctx.close();
    }
    {
        const { ctx, page, log } = await open('guestbook.html', { api: 'http://127.0.0.1:8787', sitekey: BLOCK_KEY, errorsOk: /./ });
        await page.locator('#gb-name').fill('playwright');
        await page.locator('#gb-message').fill('the widget blocks');
        await page.locator('#guestbook-form button[type="submit"]').click();
        await page.waitForFunction(() => /signed|robot check|did not|could not/.test(document.querySelector('#guestbook-form [role="status"]').textContent), null, { timeout: 40000 }).catch(() => { });
        const st = await text(page, '#guestbook-form [role="status"]');
        expect(/did not go through/.test(st) && log.posts.length === 0, 'the always-block sitekey never gets as far as posting', st);
        await ctx.close();
    }

    // ===============================================================
    section('when the Worker is down');
    // ===============================================================
    {
        const gist = [{ id: 1, body: 'name: old friend\n\nfrom the gist', created_at: '2026-08-14T10:00:00Z', user: { login: 'visitor' } }];
        const { ctx, page, log } = await open('index.html', { api: 'down', gist, errorsOk: /Failed to load resource|ERR_FAILED/ });
        await page.waitForFunction(() => /old friend/.test(document.getElementById('shoutbox-messages').textContent), null, { timeout: 20000 }).catch(() => { });
        expect(/from the gist/.test(await text(page, '#shoutbox-messages')), 'the shoutbox falls back to reading the gist');
        expect(/posting is down/.test(await text(page, '#shout-form [role="status"]')), 'and says posting is down', await text(page, '#shout-form [role="status"]'));
        await page.locator('#shout-name').fill('x');
        await page.locator('#shout-message').fill('y');
        await page.locator('#shout-form button[type="submit"]').click();
        await page.waitForTimeout(500);
        expect(log.posts.length === 0 && !log.requests.some(u => /challenges\.cloudflare\.com/.test(u)), 'a submit then posts nothing and loads no Turnstile');
        expect(log.errors.length === 0, 'and nothing throws', log.errors.join('\n        '));
        await ctx.close();
    }
}

await browser.close();
console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

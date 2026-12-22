import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { isPage, withTouch } from './touch.mjs';

const base = (process.env.SITE_URL || 'http://127.0.0.1:8095').replace(/\/$/, '');
// Native desktop apps are exercised by their integration tests, not the standalone-page contract.
const catalog = JSON.parse(await readFile('data/playground.json', 'utf8')).filter(item => !item.app);
const browser = await chromium.launch({ headless: true,
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
const failures = [];
const notes = [];

for (const viewport of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'mobile', width: 390, height: 844 }]) {
    const phone = viewport.name === 'mobile';
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: phone, hasTouch: phone });
    // the page as it is deployed, with the touch rules stage-pages.mjs adds
    await context.route(url => isPage(url.pathname.slice(1) + 'index.html'), async route => {
        const response = await route.fetch();
        await route.fulfill({ response, body: withTouch(await response.text()) });
    });
    for (const item of catalog) {
        const page = await context.newPage();
        const errors = [];
        const foreign = new Set();
        page.on('pageerror', error => errors.push('pageerror: ' + error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
        page.on('request', request => {
            const url = request.url();
            if (!/^https?:/i.test(url)) return;
            try {
                if (new URL(url).origin !== new URL(base).origin) foreign.add(url);
            } catch {}
        });
        try {
            const response = await page.goto(base + item.url, { waitUntil: 'domcontentloaded', timeout: 12000 });
            if (!response || response.status() >= 400) errors.push('HTTP ' + (response?.status() ?? 'no response'));
            await page.waitForFunction(() => [...document.styleSheets].some(s => /css\/(touch|tailwind)\.css/.test(s.href)), null, { timeout: 5000 });
            await page.waitForTimeout(80);
            const state = await page.evaluate(() => ({
                title: document.title.trim(),
                headings: document.querySelectorAll('h1').length,
                main: !!document.querySelector('main'),
                interactive: !!document.querySelector('button,input,select,textarea,canvas'),
                overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth,
                fields: [...document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=button], [type=submit]), select, textarea')]
                    .filter(e => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.className || e.tagName),
                small: [...document.querySelectorAll('button, a[href="../../"], input, select')]
                    .map(e => [e.id || e.className || e.tagName, e.getBoundingClientRect()]).filter(([, r]) => r.width && r.height && Math.min(r.width, r.height) < 23.5)
                    .map(([name, r]) => `${name} ${Math.round(r.width)}x${Math.round(r.height)}`)
            }));
            if (phone && state.fields.length) errors.push('an iPhone zooms into fields under 16px: ' + state.fields.join(', '));
            // said, not failed: some boards have cells that small on purpose
            if (phone && state.small.length) notes.push(`${item.url}: ${state.small.length} under 24px, ${state.small.slice(0, 3).join(', ')}`);
            if (!state.title) errors.push('document title is empty');
            if (state.headings !== 1) errors.push('expected one page heading, found ' + state.headings);
            if (!state.main) errors.push('main element is missing');
            if (!state.interactive) errors.push('no interactive control/canvas found');
            if (state.overflow > 64) errors.push('horizontal overflow: ' + state.overflow + 'px');
            if (foreign.size) errors.push('unexpected third-party requests: ' + [...foreign].join(', '));
        } catch (error) {
            errors.push(error.message);
        }
        if (errors.length) failures.push(`${viewport.name} ${item.url}: ${errors.join(' | ')}`);
        await page.close();
    }
    await context.close();
}

await browser.close();
if (notes.length) console.log('Small tap targets on a phone (not a failure):\n- ' + notes.join('\n- '));
if (failures.length) {
    console.error('\nPlayground browser smoke failed:\n- ' + failures.join('\n- '));
    process.exit(1);
}
console.log(`Playground browser smoke OK: ${catalog.length} pages × 2 viewports.`);

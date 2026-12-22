// ===================================================================
// mock-board.mjs — the board Worker and Turnstile, for browser tests
//
// CI has no network to https://site-board.mrhakan.workers.dev, so this
// answers for it with page/context routes, the way server/board/test/
// browser.mjs routes the live URL to `wrangler dev`. It is a small model
// of server/board/src/index.js, not a canned reply: the same routes, the
// same Origin rule (a sandboxed frame's `Origin: null` is refused, like
// the real one does), the limits from js/guestbook.js, one shout per 20 s
// and three signatures an hour, and a Turnstile token is good for one post.
//
// Turnstile is a stub too: `render()` puts a hidden input in the form and
// hands the widget's callback a fresh fake token, or calls its error
// callback when the challenge is set to block.
//
//   const board = await mockBoard(contextOrPage, { entries, gist, online, turnstile });
//   board.mode = 'down';            // the Worker stops answering (aborted)
//   board.next(403, { error: 'turnstile' });   // the next POST gets this
//   board.gist                      // the shoutbox gist's comments, as cached
//   board.requests / board.posts / board.presence / board.plays / board.scripts
// ===================================================================
import '../../js/guestbook.js';
import { readFileSync } from 'node:fs';

export const BOARD_API = 'https://site-board.mrhakan.workers.dev';
export const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/**';
// the one gist GET /shouts/gist/<id> serves (wrangler.jsonc's SHOUTS_GIST)
export const SHOUT_GIST = JSON.parse(readFileSync(new URL('../../data/site.json', import.meta.url), 'utf8')).boards.shouts;
// what server/board/src/index.js accepts as an Origin
const LOCAL = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const SITE = 'https://mrhakan.github.io';
const LIMIT = { shouts: { cap: 1, window: 20000, page: 50 }, guestbook: { cap: 3, window: 3600000, page: 100 } };
const TTL = 90000;

export const SAMPLE_ENTRIES = {
    shouts: [
        { id: 2, name: 'lokumisadog', message: 'Alagar is the goat', timestamp: '2026-08-02T10:00:00.000Z', by: 'KenzoNight', url: 'https://gist.github.com/MrHakan/73cb5a6e7e8325e0858427b255a95a87#gistcomment-2' },
        { id: 1, name: 'deckhand', message: 'ahoy from the worker', timestamp: '2026-08-01T09:00:00.000Z' }
    ],
    guestbook: [
        { id: 3, name: '<img src=x onerror="window.__pwned=1">', message: '<script>window.__pwned=1</script> markup is just text here', timestamp: '2026-08-03T12:00:00.000Z' },
        { id: 2, name: 'pekeren', message: "nigeria'dan selamlar", website: 'https://example.org/', timestamp: '2026-07-17' },
        { id: 1, name: 'first mate', message: 'ilk imza benden', timestamp: '2026-07-10T08:00:00.000Z' }
    ]
};
// the shoutbox gist's comments as the Worker's cache holds them (GitHub's shape, trimmed)
export const SAMPLE_GIST = [{
    id: 10, created_at: '2026-11-05T16:06:15Z', html_url: 'https://gist.github.com/MrHakan/' + SHOUT_GIST + '#gistcomment-10',
    user: { login: 'lokumisadog', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' }, body: 'name: lokumisadog\n\nAlagar is the goat'
}];

// the browser half of Turnstile: render / reset / remove / getResponse
function turnstileStub(mode) {
    return `(function () {
    var widgets = {}, n = 0, issued = 0;
    var log = window.__turnstile = { renders: [], tokens: 0 };
    function issue(id) {
        var w = widgets[id];
        if (!w) return;
        if (${JSON.stringify(mode)} === 'block') { if (w.opts['error-callback']) w.opts['error-callback']('600010'); return; }
        // unique across frames: each frame has its own copy of this stub
        var token = 'XXXX.DUMMY.TOKEN.' + (++issued) + Math.random().toString(36).slice(2, 10);
        log.tokens = issued;
        w.input.value = token;
        if (w.opts.callback) w.opts.callback(token);
    }
    window.turnstile = {
        render: function (el, opts) {
            el = typeof el === 'string' ? document.querySelector(el) : el;
            var id = 'cf-' + (++n);
            var input = document.createElement('input');
            input.type = 'hidden';
            input.name = 'cf-turnstile-response';
            el.appendChild(input);
            widgets[id] = { opts: opts, input: input };
            log.renders.push({ sitekey: opts.sitekey, action: opts.action, appearance: opts.appearance, size: opts.size });
            setTimeout(function () { issue(id); }, 30);
            return id;
        },
        reset: function (id) {
            var w = widgets[id];
            if (!w) return;
            w.input.value = '';
            setTimeout(function () { issue(id); }, 30);
        },
        remove: function (id) { var w = widgets[id]; if (w) { w.input.remove(); delete widgets[id]; } },
        getResponse: function (id) { var w = widgets[id]; return w ? w.input.value : undefined; }
    };
})();`;
}

/**
 * opts.entries   { shouts, guestbook } the Worker starts with (copied)
 * opts.gist      the shoutbox gist's comments GET /shouts/gist/<id> serves (SAMPLE_GIST)
 * opts.online    how many other tabs the Worker already counts (default 6)
 * opts.mode      'up' | 'down' (requests aborted) | 'broken' (503s)
 * opts.turnstile 'pass' | 'block' (the widget never gives a token) | 'unreachable'
 */
export async function mockBoard(target, opts = {}) {
    const source = opts.entries || SAMPLE_ENTRIES;
    const board = {
        mode: opts.mode || 'up',
        online: opts.online ?? 6,
        entries: { shouts: (source.shouts || []).map(e => ({ ...e })), guestbook: (source.guestbook || []).map(e => ({ ...e })) },
        gist: (opts.gist || SAMPLE_GIST).map(c => ({ ...c })),
        requests: [], posts: [], presence: [], plays: [], scripts: [],
        canned: [], receipts: [], tabs: new Map(), spent: new Set(),
        next(status, body) { this.canned.push({ status, body }); }
    };
    let nextId = 1000;

    await target.route(BOARD_API + '/**', async route => {
        const req = route.request();
        const origin = await req.headerValue('origin');
        const url = new URL(req.url());
        let frame = null;
        try { frame = req.frame().url(); } catch (e) { }
        let body = null;
        if (req.method() === 'POST') { try { body = req.postDataJSON(); } catch (e) { body = null; } }
        const seen = { method: req.method(), path: url.pathname, origin, frame, body, at: Date.now() };
        board.requests.push(seen);
        if (board.mode === 'down') return route.abort('failed');

        const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
        const reply = (data, status = 200, extra) => route.fulfill({
            status, contentType: 'application/json', headers: { ...headers, ...extra }, body: JSON.stringify(data)
        });
        if (origin !== null) {
            if (origin !== SITE && !LOCAL.test(origin)) return reply({ error: 'origin' }, 403);
            headers['Access-Control-Allow-Origin'] = origin;
        }
        if (req.method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, POST',
                'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' } });
        }
        if (board.mode === 'broken') return reply({ error: 'unavailable' }, 503);
        // the shoutbox gist through the Worker's cache: GET only, its own gist only
        const gist = /^\/shouts\/gist\/([0-9a-f]{5,64})$/.exec(url.pathname);
        if (gist) {
            if (req.method() !== 'GET') return reply({ error: 'method' }, 405, { Allow: 'GET' });
            if (gist[1] !== SHOUT_GIST) return reply({ error: 'gist' }, 404);
            return reply(board.gist, 200, { 'X-Cache': 'hit' });
        }
        const m = /^\/(shouts|guestbook|presence|plays)$/.exec(url.pathname);
        if (!m) return reply({ error: 'not_found' }, 404);
        const kind = m[1];
        if (!['GET', 'POST'].includes(req.method())) return reply({ error: 'method' }, 405, { Allow: 'GET, POST' });
        if (req.method() === 'POST' && (!body || typeof body !== 'object' || Array.isArray(body))) return reply({ error: 'json' }, 400);

        const now = Date.now();
        if (kind === 'presence') {
            if (body) {
                board.presence.push(seen);
                if (typeof body.sid !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(body.sid)) return reply({ error: 'sid' }, 400);
                board.tabs.set(body.sid, now);
            }
            for (const [sid, t] of board.tabs) if (t <= now - TTL) board.tabs.delete(sid);
            return reply({ online: board.online + board.tabs.size });
        }
        // counted from the site itself only, and read with the admin token
        if (kind === 'plays') {
            if (!body) return reply({ error: 'unauthorized' }, 401);
            if (origin !== SITE) return reply({ error: 'origin' }, 403);
            board.plays.push(body.game + ' ' + body.what);
            return reply({ ok: true });
        }
        if (!body) return reply({ entries: board.entries[kind].slice(0, LIMIT[kind].page) });

        board.posts.push(seen);
        if (board.canned.length) {
            const c = board.canned.shift();
            return reply(c.body, c.status, c.status === 429 ? { 'Retry-After': String(c.body.retryAfter || 1) } : undefined);
        }
        const { entry, error } = globalThis.GUESTBOOK.validate(kind, body);
        if (error) return reply({ error }, 400);
        const token = body.turnstile;
        if (typeof token !== 'string' || !/^XXXX\.DUMMY\.TOKEN\.[a-z0-9]+$/.test(token) || board.spent.has(token)) return reply({ error: 'turnstile' }, 403);
        board.spent.add(token);
        const { cap, window: span } = LIMIT[kind];
        const active = board.receipts.filter(r => r.kind === kind && r.expires > now);
        if (active.length >= cap) {
            const retryAfter = Math.max(1, Math.ceil((Math.min(...active.map(r => r.expires)) - now) / 1000));
            return reply({ error: 'rate', retryAfter }, 429, { 'Retry-After': String(retryAfter) });
        }
        board.receipts.push({ kind, expires: now + span });
        const row = { id: ++nextId, ...entry, timestamp: new Date(now).toISOString() };
        board.entries[kind].unshift(row);
        return reply({ entry: row }, 201);
    });

    await target.route(TURNSTILE_URL, route => {
        board.scripts.push(route.request().url());
        if (opts.turnstile === 'unreachable') return route.abort('failed');
        return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' },
            body: turnstileStub(opts.turnstile || 'pass') });
    });
    return board;
}

// everything that says it is whos.amung.us or one of the trackers it brought
export const OLD_COUNTER = /whos\.amung\.us|waust\.at|dtscout/;

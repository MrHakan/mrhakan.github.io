// ===================================================================
// site-board — the guestbook, the shoutbox's history and the "online" counter
//
// The shoutbox went back to its gist (a shout needs a GitHub account, so it
// cannot be spammed), so /shouts is read only: GET serves the imported
// history and POST is a 405. GET /shouts/gist/<id> is the gist's comment
// thread, read from GitHub at most once a minute (see gistComments).
// A Worker with a D1 database, so a visitor can sign without a GitHub
// account. Every write passes Turnstile, the limits in js/guestbook.js
// (the same file the forms use) and a per-IP rate limit. The IP itself is
// never stored: only a hash of it with a secret salt and the day number.
// Presence stores a hash of a random per-tab id and when it was last seen.
// The play counter (/plays) keeps one number per day, game and event, and
// nothing about who. No cookies anywhere. See README.md for the API and the
// chores.
// ===================================================================
import '../../../js/guestbook.js';

const GB = globalThis.GUESTBOOK;
const SITE = 'https://mrhakan.github.io';
const LOCAL = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const HOSTS = ['mrhakan.github.io', 'localhost', '127.0.0.1'];
// a small one on purpose: spam that got through before, not a dictionary
const DENY = new RegExp('\\b(?:' + [
    'viagra', 'cialis', 'casino', 'porn\\w*', 'onlyfans', 'escort', 'crypto ?airdrop', 'free ?bitcoin',
    'buy (?:followers|likes)', 'seo services?', 'nigger\\w*', 'faggot\\w*'
].join('|') + ')\\b', 'i');
const PUBLIC = 'id, name, message, website, timestamp, author AS "by", url, avatar';
const LIMIT = { shouts: { page: 50 }, guestbook: { cap: 3, window: 3600000, page: 100 } };
const DAY = 86400000;
const TTL = 90000;

async function hash(value) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

// Do not trust Content-Length on chunked requests. The longest valid JSON
// (including a 2048 character challenge response) fits comfortably here.
async function readBody(req) {
    if (!req.body || !/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type') || '')) return null;
    const reader = req.body.getReader();
    const decoder = new TextDecoder();
    let data = '', bytes = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 16384) {
            await reader.cancel();
            return null;
        }
        data += decoder.decode(value, { stream: true });
    }
    try {
        const body = JSON.parse(data + decoder.decode());
        return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    } catch { return null; }
}

// Cloudflare's documented test secrets answer for example.com with no
// action, so only the real secret gets the hostname and action checks.
const TEST_SECRET = /^[123]x0+AA$/;
async function verified(secret, token, board, origin) {
    if (!secret || typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST', body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) throw Error('siteverify unavailable');
    const result = await res.json();
    if (result.success !== true) return false;
    if (TEST_SECRET.test(secret)) return true;
    const host = origin ? new URL(origin).hostname : result.hostname;
    return HOSTS.includes(host) && result.hostname === host && result.action === board;
}

async function post(req, env, board, body, reply) {
    const { entry, error } = GB.validate(board, body);
    if (error) return reply({ error }, 400);
    if (DENY.test([entry.name, entry.message, entry.website || ''].join(' '))) return reply({ error: 'blocked' }, 400);
    if (!await verified(env.TURNSTILE_SECRET, body.turnstile, board, req.headers.get('Origin'))) {
        return reply({ error: 'turnstile' }, 403);
    }
    const ip = req.headers.get('CF-Connecting-IP');
    if (!ip || !env.RATE_SALT) return reply({ error: 'unavailable' }, 503);
    const time = Date.now();
    const day = Math.floor(time / DAY);
    const bucket = date => hash(`${env.RATE_SALT}:${date}:${board}:${ip}`);
    // Include yesterday's unexpired receipts so midnight is not a free retry.
    const [today, yesterday] = await Promise.all([bucket(day), bucket(day - 1)]);
    const { cap, window: span } = LIMIT[board];
    const nonce = crypto.randomUUID();
    const db = env.DB;
    const active = 'FROM receipts WHERE bucket IN (?, ?) AND expires > ?';
    // A D1 batch is a transaction. Only the request that reserved this nonce
    // can insert a post, including when simultaneous requests race for a slot.
    const [, inserted, retry] = await db.batch([
        db.prepare(`INSERT INTO receipts (nonce, bucket, expires)
            SELECT ?, ?, ? WHERE (SELECT count(*) ${active}) < ?`)
            .bind(nonce, today, time + span, today, yesterday, time, cap),
        db.prepare(`INSERT INTO entries (board, name, message, website, timestamp)
            SELECT ?, ?, ?, ?, ? FROM receipts WHERE nonce = ? RETURNING ${PUBLIC}`)
            .bind(board, entry.name, entry.message, entry.website || '', new Date(time).toISOString(), nonce),
        db.prepare(`SELECT min(expires) AS until ${active}`).bind(today, yesterday, time)
    ]);
    if (!inserted.results.length) {
        const retryAfter = Math.max(1, Math.ceil(((retry.results[0] || {}).until - time) / 1000) || 1);
        return reply({ error: 'rate', retryAfter }, 429, { 'Retry-After': String(retryAfter) });
    }
    return reply({ entry: tidy(inserted.results[0]) }, 201);
}

// only imported history has a GitHub author, link and avatar
function tidy(row) {
    const out = {};
    for (const k in row) if (row[k] !== null && row[k] !== '') out[k] = row[k];
    return out;
}

async function list(db, board, params, reply) {
    const max = LIMIT[board].page;
    const limit = Number(params.get('limit') ?? max);
    const before = Number(params.get('before') ?? Number.MAX_SAFE_INTEGER);
    if (![limit, before].every(n => Number.isSafeInteger(n) && n > 0)) return reply({ error: 'page' }, 400);
    const { results } = await db.prepare(`SELECT ${PUBLIC} FROM entries
        WHERE board = ? AND id < ? ORDER BY id DESC LIMIT ?`).bind(board, before, Math.min(limit, max)).all();
    return reply({ entries: results.map(tidy) });
}

// Heartbeats are not submissions: no challenge, IP, cookie or visitor profile.
async function presence(db, body, reply) {
    const time = Date.now();
    const count = db.prepare('SELECT count(*) AS online FROM presence WHERE seen > ?').bind(time - TTL);
    if (!body) return reply(await count.first());
    if (typeof body.sid !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(body.sid)) return reply({ error: 'sid' }, 400);
    const [, , result] = await db.batch([
        db.prepare('DELETE FROM presence WHERE seen <= ?').bind(time - TTL),
        db.prepare(`INSERT INTO presence (sid_hash, seen) VALUES (?, ?)
            ON CONFLICT(sid_hash) DO UPDATE SET seen = max(seen, excluded.seen)`).bind(await hash(body.sid), time),
        count
    ]);
    return reply(result.results[0]);
}

// The play counter. A row is a day, a game, an event and a number: there is no
// time of day, address or id in it, so two events can never be tied together.
// open: the game was opened. long: it was played for two minutes. The rest are
// one multiplayer join each, by how it went (games/netplay.js).
const EVENTS = { open: 1, long: 1, direct: 2, relay: 2, nobody: 2, failed: 2 };
const PLAY_DAYS = 400;
const dayBefore = (time, days) => new Date(time - days * DAY).toISOString().slice(0, 10);
// in the games menu but in neither list below; test/worker.mjs compares them
const MENU = 'wizardzbot ageoftrollbot messenger netplay solitaire minesweeper snake pong quiz trophies'.split(' ');
// Only names the site knows get a row, so nobody can fill the table with made
// up ones. The lists come from the site, because a new game lands there daily.
let known = new Set(), knownUntil = 0;
async function isGame(name) {
    if (MENU.includes(name)) return true;
    const time = Date.now();
    if (time >= knownUntil) {
        knownUntil = time + 60000;
        const lists = await Promise.all(['playground', 'desktop-games'].map(async list => {
            const res = await fetch(`${SITE}/data/${list}.json`, { signal: AbortSignal.timeout(5000) });
            if (!res.ok) throw Error(list + '.json ' + res.status);
            return res.json();
        })).catch(() => null);
        if (lists) {
            known = new Set(lists.flat().map(g => g.app || String(g.url).split('/').at(-2)));
            knownUntil = time + 3600000;
        }
    }
    return known.has(name);
}
async function play(req, env, { game, what }, reply) {
    // the address is only the limiter's key, in memory for a minute
    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (env.PLAYS_RATE && !(await env.PLAYS_RATE.limit({ key: ip })).success) return reply({ error: 'rate' }, 429);
    const kind = typeof what === 'string' && Object.hasOwn(EVENTS, what) && EVENTS[what];
    if (!kind || typeof game !== 'string' || (kind === 2 && game !== 'netplay') || !await isGame(game)) return reply({ error: 'fields' }, 400);
    await env.DB.prepare(`INSERT INTO plays (day, game, what, n) VALUES (?, ?, ?, 1)
        ON CONFLICT(day, game, what) DO UPDATE SET n = n + 1`).bind(dayBefore(Date.now(), 0), game, what).run();
    return reply({ ok: true });
}
async function plays(db, params, reply) {
    const days = Number(params.get('days') ?? 30);
    if (!Number.isInteger(days) || days < 1 || days > PLAY_DAYS) return reply({ error: 'days' }, 400);
    const { results } = await db.prepare('SELECT day, game, what, n FROM plays WHERE day > ? ORDER BY day DESC, n DESC')
        .bind(dayBefore(Date.now(), days)).all();
    return reply({ plays: results });
}

// comparing digests keeps the comparison time independent of the token
async function isAdmin(req, env) {
    return !!env.ADMIN_TOKEN && await hash(req.headers.get('Authorization') || '') === await hash('Bearer ' + env.ADMIN_TOKEN);
}

// The shoutbox wall. GitHub allows 60 unauthenticated calls an hour per IP,
// and every visitor used to spend one of their own; here one call a minute
// serves everybody. 60 s is GitHub's own Cache-Control on the thread, so a
// shorter TTL would not be fresher, and a new shout reaches the others within
// a minute (its author reads GitHub directly, see js/index.js). The Cache API
// keeps a copy per data centre (a no-op on some workers.dev setups); D1 keeps
// one for all of them, with GitHub's ETag, and serves it stale while GitHub
// errors or rate-limits.
const GIST_TTL = 60000;
async function gistComments(env, id, key) {
    const cache = globalThis.caches && caches.default;
    const hit = cache && await cache.match(key).catch(() => null);
    if (hit) return { body: await hit.text(), state: 'hit' };
    const time = Date.now();
    const row = await env.DB.prepare('SELECT body, etag, next FROM gists WHERE id = ?').bind(id).first();
    let { body, etag, next } = row || {}, state = 'hit';
    if (!row || time >= next) {
        const headers = { 'User-Agent': 'site-board (mrhakan.github.io)', Accept: 'application/vnd.github+json' };
        if (etag) headers['If-None-Match'] = etag;
        // optional (wrangler secret put GITHUB_TOKEN): 5000 an hour, and a 304 is free
        if (env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + env.GITHUB_TOKEN;
        const res = await fetch(`https://api.github.com/gists/${id}/comments?per_page=100`,
            { headers, signal: AbortSignal.timeout(5000) }).catch(() => null);
        const list = res && res.ok ? await res.json().catch(() => null) : null;
        if (Array.isArray(list)) {
            // a shout is 140 characters; this keeps 65 kB comments out of D1's 2 MB row
            body = JSON.stringify(list.map(c => ({
                id: c.id, created_at: c.created_at, html_url: c.html_url, body: String(c.body || '').slice(0, 1000),
                user: c.user && { login: c.user.login, avatar_url: c.user.avatar_url }
            })));
            etag = res.headers.get('ETag') || '';
            state = 'miss';
        } else state = res && res.status === 304 && row ? 'revalidated' : 'stale';
        // a rate limit says when it resets; wait for that, up to 15 minutes
        const wait = res && [403, 429].includes(res.status) ? (Number(res.headers.get('Retry-After')) * 1000
            || Number(res.headers.get('X-RateLimit-Reset')) * 1000 - time) : 0;
        next = time + Math.min(Math.max(wait || 0, GIST_TTL), 900000);
        if (body) await env.DB.prepare(`INSERT INTO gists (id, body, etag, next) VALUES (?, ?, ?, ?) ON CONFLICT(id)
            DO UPDATE SET body = excluded.body, etag = excluded.etag, next = excluded.next`).bind(id, body, etag, next).run();
    }
    if (!body) return null;
    if (cache) await cache.put(key, new Response(body, { headers: { 'Cache-Control': 'max-age=' + Math.ceil((next - time) / 1000) } })).catch(() => { });
    return { body, state };
}

export default {
    async fetch(req, env) {
        const origin = req.headers.get('Origin');
        const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
        const reply = (data, status = 200, extra) => Response.json(data, { status, headers: { ...headers, ...extra } });
        if (origin !== null) {
            if (origin !== SITE && !LOCAL.test(origin)) return reply({ error: 'origin' }, 403);
            headers['Access-Control-Allow-Origin'] = origin;
        }
        const { pathname, searchParams, origin: self } = new URL(req.url);
        const gist = /^\/shouts\/gist\/([0-9a-f]{5,64})$/.exec(pathname);
        const route = gist ? [, 'gist'] : /^\/(shouts|guestbook|presence|plays)(?:\/([1-9]\d{0,15}))?$/.exec(pathname);
        if (!route || (route[2] && !LIMIT[route[1]])) return reply({ error: 'not_found' }, 404);
        const [, board, id] = route;
        const methods = id ? ['DELETE'] : board === 'shouts' || gist ? ['GET'] : ['GET', 'POST'];
        if (req.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: {
                ...headers, 'Access-Control-Allow-Methods': methods.join(', '),
                'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400'
            } });
        }
        if (!methods.includes(req.method)) return reply({ error: 'method' }, 405, { Allow: methods.join(', ') });
        try {
            // only the shoutbox's own gist: this is not a GitHub proxy
            if (gist) {
                if (!env.SHOUTS_GIST || gist[1] !== env.SHOUTS_GIST) return reply({ error: 'gist' }, 404);
                const out = await gistComments(env, gist[1], self + pathname);
                return out ? new Response(out.body, { headers: { ...headers, 'Content-Type': 'application/json', 'X-Cache': out.state } })
                    : reply({ error: 'unavailable' }, 503);
            }
            if (id) {
                if (!await isAdmin(req, env)) return reply({ error: 'unauthorized' }, 401);
                const deleted = await env.DB.prepare('DELETE FROM entries WHERE board = ? AND id = ? RETURNING id')
                    .bind(board, Number(id)).first();
                return deleted ? reply(deleted) : reply({ error: 'not_found' }, 404);
            }
            const body = req.method === 'POST' ? await readBody(req) : null;
            if (req.method === 'POST' && !body) return reply({ error: 'json' }, 400);
            if (board === 'plays') {
                // counted from the site alone (a local copy is me testing), read by me alone
                if (body) return origin === SITE ? await play(req, env, body, reply) : reply({ error: 'origin' }, 403);
                return await isAdmin(req, env) ? await plays(env.DB, searchParams, reply) : reply({ error: 'unauthorized' }, 401);
            }
            if (board === 'presence') return await presence(env.DB, body, reply);
            if (body) return await post(req, env, board, body, reply);
            return await list(env.DB, board, searchParams, reply);
        } catch (e) {
            console.error(e && e.message);
            return reply({ error: 'unavailable' }, 503);
        }
    },
    async scheduled(event, env) {
        await env.DB.batch([
            env.DB.prepare('DELETE FROM receipts WHERE expires <= ?').bind(event.scheduledTime),
            env.DB.prepare('DELETE FROM presence WHERE seen <= ?').bind(event.scheduledTime - TTL),
            env.DB.prepare('DELETE FROM plays WHERE day <= ?').bind(dayBefore(event.scheduledTime, PLAY_DAYS))
        ]);
    }
};

// ===================================================================
// site-board — the guestbook, the shoutbox's history and the "online" counter
//
// The shoutbox went back to its gist (a shout needs a GitHub account, so it
// cannot be spammed), so /shouts is read only: GET serves the imported
// history and POST is a 405.
// A Worker with a D1 database, so a visitor can sign without a GitHub
// account. Every write passes Turnstile, the limits in js/guestbook.js
// (the same file the forms use) and a per-IP rate limit. The IP itself is
// never stored: only a hash of it with a secret salt and the day number.
// Presence stores a hash of a random per-tab id and when it was last seen.
// No cookies anywhere. See README.md for the API and the chores.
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

export default {
    async fetch(req, env) {
        const origin = req.headers.get('Origin');
        const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
        const reply = (data, status = 200, extra) => Response.json(data, { status, headers: { ...headers, ...extra } });
        if (origin !== null) {
            if (origin !== SITE && !LOCAL.test(origin)) return reply({ error: 'origin' }, 403);
            headers['Access-Control-Allow-Origin'] = origin;
        }
        const { pathname, searchParams } = new URL(req.url);
        const route = /^\/(shouts|guestbook|presence)(?:\/([1-9]\d{0,15}))?$/.exec(pathname);
        if (!route || (route[2] && route[1] === 'presence')) return reply({ error: 'not_found' }, 404);
        const [, board, id] = route;
        const methods = id ? ['DELETE'] : board === 'shouts' ? ['GET'] : ['GET', 'POST'];
        if (req.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: {
                ...headers, 'Access-Control-Allow-Methods': methods.join(', '),
                'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400'
            } });
        }
        if (!methods.includes(req.method)) return reply({ error: 'method' }, 405, { Allow: methods.join(', ') });
        try {
            if (id) {
                // comparing digests keeps the comparison time independent of the token
                const auth = req.headers.get('Authorization') || '';
                if (!env.ADMIN_TOKEN || await hash(auth) !== await hash('Bearer ' + env.ADMIN_TOKEN)) {
                    return reply({ error: 'unauthorized' }, 401);
                }
                const deleted = await env.DB.prepare('DELETE FROM entries WHERE board = ? AND id = ? RETURNING id')
                    .bind(board, Number(id)).first();
                return deleted ? reply(deleted) : reply({ error: 'not_found' }, 404);
            }
            const body = req.method === 'POST' ? await readBody(req) : null;
            if (req.method === 'POST' && !body) return reply({ error: 'json' }, 400);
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
            env.DB.prepare('DELETE FROM presence WHERE seen <= ?').bind(event.scheduledTime - TTL)
        ]);
    }
};

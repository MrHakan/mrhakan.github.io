// ===================================================================
// server/board/test/worker.mjs — the board Worker against a fake D1
//
// D1 is SQLite, so node:sqlite stands in for it with the real schema.sql,
// and siteverify is a stub that answers like Cloudflare's test keys do.
// No network, no wrangler, a few hundred milliseconds:
//
//   node server/board/test/worker.mjs
// ===================================================================
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';

// node:sqlite arrived in node 22.5; CI's node 20 skips rather than fails
let DatabaseSync;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch (e) {
    console.log('skipped: server/board/test/worker.mjs needs node 22.5+ for node:sqlite (this is ' + process.version + ')');
    process.exit(0);
}

let checks = 0, failures = 0;
const expect = (cond, msg, detail) => {
    checks++;
    if (cond) console.log('  ok    ' + msg);
    else { failures++; console.log('  FAIL  ' + msg + (detail !== undefined ? '\n        ' + detail : '')); }
};
const section = n => console.log('\n== ' + n + ' ==');

// ---------- a D1 that is really sqlite ----------
class Statement {
    constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.db, this.sql, args); }
    rows() { return this.db.prepare(this.sql).all(...this.args).map(r => ({ ...r })); }
    async all() { return { results: this.rows(), success: true }; }
    async first(col) { const r = this.rows()[0]; return r ? (col ? r[col] : r) : null; }
    async run() { return { results: this.rows(), success: true }; }
}
class FakeD1 {
    constructor() {
        this.db = new DatabaseSync(':memory:');
        this.db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
    }
    prepare(sql) { return new Statement(this.db, sql); }
    // a batch is a transaction, the way D1 runs one
    async batch(list) {
        this.db.exec('BEGIN');
        try {
            const out = list.map(s => ({ results: s.rows(), success: true }));
            this.db.exec('COMMIT');
            return out;
        } catch (e) {
            this.db.exec('ROLLBACK');
            throw e;
        }
    }
}

// ---------- the outside world ----------
let clock = Date.parse('2026-12-19T10:00:00Z');
Date.now = () => clock;
const verifyCalls = [];
// api.github.com answers with whatever the gist section below sets
const github = { calls: [], answer: () => { throw Error('github is not set up'); } };
// the site's two lists of games, off this disk; a test can take the site down
const pages = { calls: 0, up: true, extra: [] };
// tokens of the form "pass:<hostname>:<action>" pass, anything else fails
globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.github.com/')) {
        github.calls.push({ url: String(url), headers: { ...init.headers } });
        return github.answer(init.headers);
    }
    const list = /^https:\/\/mrhakan\.github\.io\/data\/(playground|desktop-games)\.json$/.exec(url);
    if (list) {
        pages.calls++;
        if (!pages.up) return new Response('nope', { status: 500 });
        const games = JSON.parse(readFileSync(new URL(`../../../data/${list[1]}.json`, import.meta.url), 'utf8'));
        return Response.json(list[1] === 'playground' ? games.concat(pages.extra) : games);
    }
    if (!String(url).startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) throw Error('unexpected fetch ' + url);
    const form = new URLSearchParams(init.body);
    verifyCalls.push(Object.fromEntries(form));
    const token = form.get('response');
    if (token === 'down') return new Response('nope', { status: 500 });
    const [ok, hostname = 'example.com', action = ''] = token.split(':');
    return Response.json(ok === 'pass'
        ? { success: true, hostname, action, 'error-codes': [] }
        : { success: false, 'error-codes': ['invalid-input-response'] });
};

const SECRET = '0x4AAAAAAA-real-looking-secret';
// the gist the Worker may read is its own var, and the site points at the same one
const WRANGLER = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const SITE_JSON = JSON.parse(readFileSync(new URL('../../../data/site.json', import.meta.url), 'utf8'));
const GIST = WRANGLER.vars && WRANGLER.vars.SHOUTS_GIST;
const env = { DB: new FakeD1(), TURNSTILE_SECRET: SECRET, RATE_SALT: 'salt-for-tests', ADMIN_TOKEN: 'admin-token-for-tests', SHOUTS_GIST: GIST };
// caches.default, one data centre's worth: keeps a response for its max-age
const edge = new Map();
globalThis.caches = { default: {
    async match(key) {
        const hit = edge.get(String(key));
        return hit && hit.until > Date.now() ? new Response(hit.body) : undefined;
    },
    async put(key, res) {
        const age = Number((/max-age=(\d+)/.exec(res.headers.get('Cache-Control') || '') || [])[1]);
        if (age > 0) edge.set(String(key), { body: await res.text(), until: Date.now() + age * 1000 });
    }
} };
const SITE = 'https://mrhakan.github.io';
async function call(method, path, { body, origin = SITE, ip = '203.0.113.7', headers = {}, raw } = {}) {
    const h = { ...headers };
    if (origin) h.Origin = origin;
    if (ip) h['CF-Connecting-IP'] = ip;
    if (body !== undefined) h['Content-Type'] = h['Content-Type'] || 'application/json';
    const req = new Request('https://site-board.mrhakan.workers.dev' + path, {
        method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined
    });
    const res = await worker.fetch(req, env);
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { }
    return { status: res.status, headers: res.headers, json };
}
const token = (board, host = 'mrhakan.github.io') => `pass:${host}:${board}`;

// ===================================================================
section('cors');
// ===================================================================
{
    let r = await call('OPTIONS', '/guestbook');
    expect(r.status === 204 && r.headers.get('Access-Control-Allow-Origin') === SITE, 'the site gets a preflight', r.status);
    expect(/POST/.test(r.headers.get('Access-Control-Allow-Methods')) && /Content-Type/.test(r.headers.get('Access-Control-Allow-Headers')),
        'allowing a json POST');
    r = await call('OPTIONS', '/shouts');
    expect(r.status === 204 && r.headers.get('Access-Control-Allow-Methods') === 'GET', 'the shoutbox is read only: its preflight allows GET alone', r.headers.get('Access-Control-Allow-Methods'));
    for (const o of ['http://127.0.0.1:8240', 'http://localhost:3000', 'http://localhost']) {
        r = await call('GET', '/shouts', { origin: o });
        expect(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === o, o + ' is allowed for local testing', r.status);
    }
    for (const o of ['https://evil.example', 'http://mrhakan.github.io', 'null', 'https://mrhakan.github.io.evil.example', 'http://localhost.evil.example']) {
        r = await call('GET', '/shouts', { origin: o });
        expect(r.status === 403 && !r.headers.get('Access-Control-Allow-Origin'), o + ' is refused', r.status);
    }
    r = await call('GET', '/shouts', { origin: null });
    expect(r.status === 200 && !r.headers.get('Access-Control-Allow-Origin'), 'no Origin (curl) reads without a cors header');
    expect(r.headers.get('Vary') === 'Origin' && r.headers.get('Cache-Control') === 'no-store', 'and nothing is cached across origins');
    expect(!r.headers.get('Set-Cookie'), 'no cookie, ever');
    r = await call('GET', '/nope');
    expect(r.status === 404, 'an unknown path is a 404');
    r = await call('PUT', '/shouts', { body: {} });
    expect(r.status === 405, 'and an unknown method a 405');
}

// ===================================================================
section('history, the way import.mjs writes it');
// ===================================================================
{
    env.DB.db.exec(`INSERT INTO entries (board,name,message,website,timestamp,source,author,url,avatar) VALUES
        ('shouts','utapate','dazee','','2026-08-14T17:45:05Z','gist-1','utapate','https://gist.github.com/x#gistcomment-1','https://avatars.githubusercontent.com/u/1'),
        ('guestbook','mrhakan','ilk imza benden','https://mrhakan.github.io','2026-07-16T12:00:00.000Z','guestbook/a.json',NULL,NULL,NULL)`);
    const s = await call('GET', '/shouts');
    const e = s.json.entries[0];
    expect(s.json.entries.length === 1 && e.name === 'utapate' && e.timestamp === '2026-08-14T17:45:05Z', 'imported shouts read back with their dates', JSON.stringify(e));
    expect(e.by === 'utapate' && /gistcomment/.test(e.url) && /avatars/.test(e.avatar), 'and their github author, link and avatar', JSON.stringify(e));
    expect(!('website' in e) && !('source' in e), 'empty fields and the import bookkeeping stay out', JSON.stringify(e));
    const g = await call('GET', '/guestbook');
    expect(g.json.entries.length === 1 && g.json.entries[0].website === 'https://mrhakan.github.io' && !('by' in g.json.entries[0]),
        'the guestbook is its own board', JSON.stringify(g.json));
    for (const q of ['?limit=0', '?limit=-1', '?limit=abc', '?before=0', '?before=1.5']) {
        expect((await call('GET', '/guestbook' + q)).status === 400, 'a page of ' + q + ' is refused');
    }
}

// ===================================================================
section('posting needs a turnstile token');
// ===================================================================
{
    verifyCalls.length = 0;
    let r = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi' } });
    expect(r.status === 403 && r.json.error === 'turnstile' && verifyCalls.length === 0, 'no token, no entry (and no siteverify call)', JSON.stringify(r.json));
    r = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi', turnstile: 'fail' } });
    expect(r.status === 403 && r.json.error === 'turnstile' && verifyCalls.length === 1, 'a token siteverify rejects is refused', JSON.stringify(r.json));
    expect(verifyCalls[0].secret === SECRET && !('remoteip' in verifyCalls[0]), 'the secret goes to siteverify, the visitor\'s ip does not');
    r = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi', turnstile: token('guestbook', 'evil.example') } });
    expect(r.status === 403, 'a token solved on another site is refused');
    r = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi', turnstile: token('shouts') } });
    expect(r.status === 403, 'and one solved for the other board');
    r = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi', turnstile: 'down' } });
    expect(r.status === 503 && r.json.error === 'unavailable', 'siteverify being down is a 503, not a pass');
    const count = env.DB.db.prepare("SELECT count(*) AS n FROM entries WHERE board = 'guestbook'").get().n;
    expect(count === 1, 'none of that wrote anything', count);
    const asked = verifyCalls.length;
    r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: token('shouts') } });
    const shouts = env.DB.db.prepare("SELECT count(*) AS n FROM entries WHERE board = 'shouts'").get().n;
    expect(r.status === 405 && r.headers.get('Allow') === 'GET' && shouts === 1 && verifyCalls.length === asked,
        'a shout, even with a good token, is a 405: the shoutbox is the gist now', JSON.stringify({ status: r.status, shouts }));

    // the documented test secrets answer for example.com without an action
    const real = env.TURNSTILE_SECRET;
    env.TURNSTILE_SECRET = '1x0000000000000000000000000000000AA';
    r = await call('POST', '/guestbook', { body: { name: 'tester', message: 'test keys pass', turnstile: 'pass:example.com:' }, origin: 'http://127.0.0.1:8240', ip: '198.51.100.1' });
    expect(r.status === 201, 'cloudflare\'s always-pass test secret works for wrangler dev', JSON.stringify(r.json));
    env.TURNSTILE_SECRET = '2x0000000000000000000000000000000AA';
    r = await call('POST', '/guestbook', { body: { name: 'tester', message: 'test keys fail', turnstile: 'fail' }, origin: 'http://127.0.0.1:8240', ip: '198.51.100.2' });
    expect(r.status === 403, 'and its always-fail one fails', JSON.stringify(r.json));
    env.TURNSTILE_SECRET = real;
    r = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi', turnstile: token('guestbook') }, ip: '198.51.100.3' });
    env.TURNSTILE_SECRET = undefined;
    const noSecret = await call('POST', '/guestbook', { body: { name: 'bob', message: 'hi', turnstile: token('guestbook') }, ip: '198.51.100.4' });
    env.TURNSTILE_SECRET = real;
    expect(r.status === 201 && noSecret.status === 403, 'with the real secret a real token passes, with none set nothing does', noSecret.status);
}

// ===================================================================
section('the same limits as the forms');
// ===================================================================
{
    let ip = 1;
    const post = (board, fields) => call('POST', '/' + board, { body: { ...fields, turnstile: token(board) }, ip: '192.0.2.' + (ip++) });
    const bad = async (board, fields, error, msg) => {
        const r = await post(board, fields);
        expect(r.status === 400 && r.json.error === error, msg, JSON.stringify(r.json));
    };
    await bad('guestbook', { name: 'n'.repeat(31), message: 'hi' }, 'fields', 'a 31 character guestbook name is refused');
    await bad('guestbook', { name: 'bob', message: 'm'.repeat(501) }, 'fields', 'a 501 character entry is refused');
    await bad('guestbook', { name: 'bob', message: 'hi', website: 'https://x.example/' + 'a'.repeat(90) }, 'website', 'a website over 100 characters is refused');
    await bad('guestbook', { name: '   ', message: 'hi' }, 'fields', 'a blank name is refused');
    await bad('guestbook', { name: 'bob', message: '\u200b\u0007 ' }, 'fields', 'and a message that is only invisible characters');
    await bad('guestbook', { name: 42, message: 'hi' }, 'fields', 'a name that is not a string is refused');
    for (const w of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.example', 'example.com']) {
        await bad('guestbook', { name: 'bob', message: 'hi', website: w }, 'website', 'a website of ' + w + ' is refused on the wire');
    }
    await bad('guestbook', { name: 'bob', message: 'cheap VIAGRA here' }, 'blocked', 'the blocklist catches spam');
    await bad('guestbook', { name: 'bob', message: 'hi', website: 'https://onlyfans.com/x' }, 'blocked', 'in the website too');

    let r = await post('guestbook', { name: '  Ayşe\u0000  ', message: 'line one\n\n\n\nline two <b>bold</b>\u202e', website: 'HTTPS://Example.com' });
    expect(r.status === 201, 'an ordinary entry is accepted', JSON.stringify(r.json));
    const e = r.json.entry;
    expect(e.name === 'Ayşe' && e.message === 'line one\n\nline two <b>bold</b>' && e.website === 'https://example.com/',
        'trimmed, control characters out, markup kept as text for the client to escape', JSON.stringify(e));
    expect(Number.isSafeInteger(e.id) && Number.isFinite(Date.parse(e.timestamp)) && !('by' in e), 'with an id, a time and no github author', JSON.stringify(e));
    r = await post('guestbook', { name: 'n'.repeat(30), message: 'm'.repeat(500) });
    expect(r.status === 201 && r.json.entry.message === 'm'.repeat(500), 'exactly at the limits is fine', JSON.stringify(r.json).slice(0, 120));
    r = await call('POST', '/guestbook', { raw: 'not json', ip: '192.0.2.200' });
    expect(r.status === 400 && r.json.error === 'json', 'a body that is not json is refused');
    r = await call('POST', '/guestbook', { raw: JSON.stringify({ name: 'x', message: 'y'.repeat(20000) }), ip: '192.0.2.201' });
    expect(r.status === 400, 'and so is one over 16 kB');
    r = await call('POST', '/guestbook', { raw: 'name=x', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, ip: '192.0.2.202' });
    expect(r.status === 400, 'and a form post');
}

// ===================================================================
section('rate limits, by a salted hash of the ip');
// ===================================================================
{
    const ip = '203.0.113.50';
    const sign = (msg, at = ip) => call('POST', '/guestbook', { body: { name: 'g', message: msg, turnstile: token('guestbook') }, ip: at });
    const signed = [];
    let r;
    for (let i = 0; i < 4; i++) { r = await sign('hello ' + i); signed.push(r.status); clock += 60000; }
    expect(signed.join() === '201,201,201,429', 'three guestbook entries an hour, the fourth waits', signed.join());
    expect(r.json.error === 'rate' && r.json.retryAfter === 3420 && r.headers.get('Retry-After') === '3420',
        'with a 429 that says when', JSON.stringify(r.json));
    expect((await sign('elsewhere', '203.0.113.51')).status === 201, 'somebody else is not held up by it');
    clock += 60 * 60000;
    expect((await sign('later')).status === 201, 'an hour later there is room again');

    // midnight is not a free retry: yesterday's receipts still count
    clock = Date.parse('2026-12-19T23:59:50Z');
    const late = [];
    for (let i = 0; i < 3; i++) late.push((await sign('before midnight ' + i, '203.0.113.60')).status);
    clock = Date.parse('2026-12-20T00:00:05Z');
    expect(late.join() === '201,201,201' && (await sign('after midnight', '203.0.113.60')).status === 429,
        'three entries at 23:59:50 and a fourth at 00:00:05 still waits');

    const stored = JSON.stringify(env.DB.db.prepare('SELECT * FROM receipts').all());
    expect(!stored.includes('203.0.113') && !stored.includes('192.0.2'), 'no raw ip is stored anywhere', stored.slice(0, 120));
    const everything = JSON.stringify(env.DB.db.prepare('SELECT * FROM entries').all());
    expect(!everything.includes('203.0.113'), 'not next to the entries either');

    r = await call('POST', '/guestbook', { body: { name: 'x', message: 'y', turnstile: token('guestbook') }, ip: null });
    expect(r.status === 503, 'no CF-Connecting-IP (never on cloudflare) refuses rather than sharing one bucket');
}

// ===================================================================
section('who is online');
// ===================================================================
{
    clock = Date.parse('2026-12-21T12:00:00Z');
    const ping = sid => call('POST', '/presence', { body: { sid } });
    const a = crypto.randomUUID(), b = crypto.randomUUID();
    let r = await call('GET', '/presence');
    expect(r.status === 200 && r.json.online === 0, 'nobody to begin with', JSON.stringify(r.json));
    r = await ping(a);
    expect(r.json.online === 1, 'a tab pings and counts itself', JSON.stringify(r.json));
    r = await ping(b);
    expect(r.json.online === 2, 'a second tab makes two');
    clock += 45000;
    r = await ping(a);
    expect(r.json.online === 2, 'the same tab again is still two');
    clock += 50000;
    r = await call('GET', '/presence');
    expect(r.json.online === 1, 'a tab not heard from in 90 s drops off', JSON.stringify(r.json));
    clock += 41000;
    r = await call('GET', '/presence');
    expect(r.json.online === 0, 'and then the other');
    for (const sid of ['', 'short', 'x'.repeat(129), 'has spaces in it here', 42, null]) {
        r = await call('POST', '/presence', { body: { sid } });
        expect(r.status === 400, 'a sid of ' + JSON.stringify(sid).slice(0, 20) + ' is refused');
    }
    await ping(a);
    const rows = JSON.stringify(env.DB.db.prepare('SELECT * FROM presence').all());
    expect(!rows.includes(a) && !rows.includes(b), 'only a hash of the sid is stored', rows);
    expect(!/\d+\.\d+\.\d+\.\d+/.test(rows), 'and no ip');
    await worker.scheduled({ scheduledTime: clock + 3600000 }, env);
    expect(env.DB.db.prepare('SELECT count(*) AS n FROM presence').get().n === 0
        && env.DB.db.prepare('SELECT count(*) AS n FROM receipts').get().n === 0, 'the hourly cron sweeps old heartbeats and receipts');
}

// ===================================================================
section('deleting, for me');
// ===================================================================
{
    const id = (await call('GET', '/guestbook')).json.entries[0].id;
    let r = await call('DELETE', '/guestbook/' + id);
    expect(r.status === 401, 'no token, no delete');
    r = await call('DELETE', '/guestbook/' + id, { headers: { Authorization: 'Bearer wrong' } });
    expect(r.status === 401, 'a wrong token, no delete');
    r = await call('DELETE', '/guestbook/' + id, { headers: { Authorization: 'admin-token-for-tests' } });
    expect(r.status === 401, 'the token without "Bearer", no delete');
    r = await call('DELETE', '/shouts/' + id, { headers: { Authorization: 'Bearer admin-token-for-tests' } });
    expect(r.status === 404, 'an id on the other board is not found there');
    r = await call('DELETE', '/guestbook/' + id, { headers: { Authorization: 'Bearer admin-token-for-tests' } });
    expect(r.status === 200 && r.json.id === id, 'the right token deletes it', JSON.stringify(r.json));
    r = await call('GET', '/guestbook');
    expect(!r.json.entries.some(e => e.id === id), 'and it is gone from the wall');
    r = await call('DELETE', '/guestbook/' + id, { headers: { Authorization: 'Bearer admin-token-for-tests' } });
    expect(r.status === 404, 'twice is a 404');
    r = await call('OPTIONS', '/guestbook/' + id);
    expect(/DELETE/.test(r.headers.get('Access-Control-Allow-Methods')), 'the preflight allows it');
    r = await call('POST', '/guestbook/' + id, { body: {} });
    expect(r.status === 405, 'but nothing else on an id');
    env.ADMIN_TOKEN = undefined;
    r = await call('DELETE', '/guestbook/1', { headers: { Authorization: 'Bearer undefined' } });
    expect(r.status === 401, 'with no admin token set, nobody can delete');
}

// ===================================================================
section('paging');
// ===================================================================
{
    const all = (await call('GET', '/guestbook?limit=100')).json.entries;
    const ids = all.map(e => e.id);
    expect(ids.every((id, i) => i === 0 || id < ids[i - 1]), 'newest first', ids.join());
    const page = (await call('GET', '/guestbook?limit=2&before=' + ids[1])).json.entries.map(e => e.id);
    expect(page.join() === ids.slice(2, 4).join(), 'before=<id> continues where the last page stopped', page.join());
    const capped = (await call('GET', '/guestbook?limit=999')).json.entries.length;
    expect(capped <= 100 && capped > 4, 'and a page is at most 100 entries', capped);
}

// ===================================================================
section('the shoutbox gist, through the edge cache');
// ===================================================================
{
    clock = Date.parse('2026-12-22T09:00:00Z');
    expect(/^[0-9a-f]{20,64}$/.test(GIST || '') && GIST === SITE_JSON.boards.shouts,
        'wrangler.jsonc\'s SHOUTS_GIST is data/site.json\'s boards.shouts', GIST + ' vs ' + SITE_JSON.boards.shouts);
    const path = '/shouts/gist/' + GIST;
    const comment = (id, body, login = 'lokumisadog') => ({
        id, body, created_at: '2026-11-05T16:06:15Z', html_url: 'https://gist.github.com/MrHakan/' + GIST + '#gistcomment-' + id,
        author_association: 'NONE', url: 'https://api.github.com/gists/' + GIST + '/comments/' + id,
        user: { login, id: 1, avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4', type: 'User', site_admin: false }
    });
    let thread = [comment(10, 'name: lokumisadog\n\nAlagar is the goat'), comment(11, 'x'.repeat(70000), 'spammer')];
    const gh = (status, body, headers = {}) => () => new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
    const ok = () => gh(200, thread, { ETag: 'W/"v' + thread.length + '"', 'Content-Type': 'application/json' })();
    github.answer = ok;
    const asked = () => github.calls.length;

    let r = await call('GET', path);
    const first = github.calls[0] || { headers: {} };
    expect(r.status === 200 && r.headers.get('X-Cache') === 'miss' && asked() === 1, 'a cold read asks GitHub once', JSON.stringify({ status: r.status, cache: r.headers.get('X-Cache'), asked: asked() }));
    expect(first.url === 'https://api.github.com/gists/' + GIST + '/comments?per_page=100' && /site-board/.test(first.headers['User-Agent'])
        && first.headers.Accept === 'application/vnd.github+json' && !first.headers.Authorization && !first.headers['If-None-Match'],
        'the same url the wall used, with a User-Agent and without a token when none is set', JSON.stringify(first));
    expect(r.headers.get('Access-Control-Allow-Origin') === SITE && r.headers.get('Cache-Control') === 'no-store' && /json/.test(r.headers.get('Content-Type')),
        'served to the site with its cors header');
    const c = r.json && r.json[0];
    expect(Array.isArray(r.json) && r.json.length === 2 && c.body === thread[0].body && c.user.login === 'lokumisadog' && /avatars/.test(c.user.avatar_url)
        && /#gistcomment-10$/.test(c.html_url) && c.created_at === thread[0].created_at && c.id === 10,
        'in GitHub\'s own shape, so the wall reads it the same way', JSON.stringify(c));
    expect(!('author_association' in c) && !('url' in c) && Object.keys(c.user).join() === 'login,avatar_url' && r.json[1].body.length === 1000,
        'only the fields the wall uses, and a huge comment cut to 1000 characters', JSON.stringify(Object.keys(c)) + ' ' + r.json[1].body.length);

    r = await call('GET', path, { origin: 'http://127.0.0.1:8420' });
    expect(r.status === 200 && r.headers.get('X-Cache') === 'hit' && asked() === 1 && r.headers.get('Access-Control-Allow-Origin') === 'http://127.0.0.1:8420',
        'the next read is a cache hit, GitHub is not asked, and the cors header is per origin', JSON.stringify({ cache: r.headers.get('X-Cache'), asked: asked() }));
    edge.clear();
    clock += 30000;
    r = await call('GET', path);
    expect(r.status === 200 && r.headers.get('X-Cache') === 'hit' && asked() === 1 && r.json.length === 2,
        'another data centre within the minute reads D1, not GitHub', JSON.stringify({ cache: r.headers.get('X-Cache'), asked: asked() }));

    clock += 31000;
    github.answer = gh(304);
    r = await call('GET', path);
    expect(r.status === 200 && r.headers.get('X-Cache') === 'revalidated' && asked() === 2 && github.calls[1].headers['If-None-Match'] === 'W/"v2"' && r.json.length === 2,
        'a minute later GitHub is asked again with the ETag, and a 304 keeps the copy', JSON.stringify(github.calls[1].headers));

    clock += 61000;
    github.answer = gh(502, { message: 'bad gateway' });
    r = await call('GET', path);
    expect(r.status === 200 && r.headers.get('X-Cache') === 'stale' && asked() === 3 && r.json.length === 2 && r.json[0].body === thread[0].body,
        'GitHub erroring serves the last good copy', JSON.stringify({ status: r.status, cache: r.headers.get('X-Cache') }));
    edge.clear();
    r = await call('GET', path);
    expect(r.status === 200 && asked() === 3, 'and does not ask again for a minute, even from another data centre', asked());

    clock += 61000;
    github.answer = () => { throw new TypeError('network down'); };
    r = await call('GET', path);
    expect(r.status === 200 && r.headers.get('X-Cache') === 'stale' && asked() === 4, 'so does GitHub not answering at all');

    clock += 61000;
    const reset = Math.floor(clock / 1000) + 600;
    github.answer = gh(403, { message: 'API rate limit exceeded' }, { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(reset) });
    r = await call('GET', path);
    expect(r.status === 200 && r.headers.get('X-Cache') === 'stale' && r.json.length === 2 && asked() === 5, 'a rate limit (403) serves the stale copy too');
    edge.clear();
    clock += 5 * 60000;
    github.answer = ok;
    r = await call('GET', path);
    expect(r.status === 200 && asked() === 5, 'and GitHub is left alone until the limit resets', asked());
    clock += 6 * 60000;
    thread = [...thread, comment(12, 'name: deckhand\n\na new shout')];
    r = await call('GET', path);
    expect(r.status === 200 && r.headers.get('X-Cache') === 'miss' && asked() === 6 && r.json.length === 3 && r.json[2].body === 'name: deckhand\n\na new shout',
        'after the reset a new shout comes through', JSON.stringify({ cache: r.headers.get('X-Cache'), asked: asked() }));

    clock += 61000;
    env.GITHUB_TOKEN = 'token-for-tests';
    r = await call('GET', path);
    const authed = github.calls.at(-1).headers.Authorization;
    delete env.GITHUB_TOKEN;
    expect(r.status === 200 && authed === 'Bearer token-for-tests' && !JSON.stringify(r.json).includes('token-for-tests'),
        'an optional GITHUB_TOKEN goes to GitHub, never to the browser', authed);

    const sofar = asked();
    for (const p of ['/shouts/gist/' + 'ab'.repeat(16), '/shouts/gist/' + GIST.toUpperCase(), '/shouts/gist/' + GIST + '/x', '/shouts/gist/', '/shouts/gist/..%2Fusers']) {
        r = await call('GET', p);
        expect(r.status === 404 && asked() === sofar, 'another gist id is refused without asking GitHub: ' + p.slice(13, 30), r.status);
    }
    env.SHOUTS_GIST = undefined;
    r = await call('GET', path);
    env.SHOUTS_GIST = GIST;
    expect(r.status === 404 && asked() === sofar, 'and with no SHOUTS_GIST set, every id is');
    r = await call('GET', path, { origin: 'https://evil.example' });
    expect(r.status === 403 && !r.headers.get('Access-Control-Allow-Origin') && asked() === sofar, 'another site is refused, like every route');
    r = await call('OPTIONS', path);
    expect(r.status === 204 && r.headers.get('Access-Control-Allow-Methods') === 'GET', 'its preflight allows GET alone');
    for (const p of [path, '/shouts']) {
        r = await call('POST', p, { body: { name: 'bob', message: 'hi', turnstile: token('shouts') } });
        expect(r.status === 405 && r.headers.get('Allow') === 'GET', 'POST ' + p.slice(0, 14) + ' is still a 405: a shout is a GitHub comment', r.status);
    }

    // a brand new D1 and GitHub down: nothing to serve, so the wall goes to GitHub itself
    const empty = { ...env, DB: new FakeD1() };
    edge.clear();
    github.answer = gh(500, { message: 'oops' });
    const res = await worker.fetch(new Request('https://site-board.mrhakan.workers.dev' + path, { headers: { Origin: SITE } }), empty);
    expect(res.status === 503 && (await res.json()).error === 'unavailable', 'with no copy yet and GitHub down it is a 503', res.status);
}

// ===================================================================
section('the play counter');
// ===================================================================
{
    env.ADMIN_TOKEN = 'admin-token-for-tests';   // taken away above
    const play = (game, what, o) => call('POST', '/plays', { body: { game, what }, ...o });
    const admin = { headers: { Authorization: 'Bearer admin-token-for-tests' }, origin: null };
    const rows = async (days = 30) => (await call('GET', '/plays?days=' + days, admin)).json.plays;

    pages.up = false;
    let r = await play('poker', 'open');
    expect(r.status === 400 && pages.calls === 2, 'with the lists out of reach a game it cannot check is not counted', JSON.stringify([r.status, pages.calls]));
    r = await play('minesweeper', 'open');
    expect(r.status === 200 && pages.calls === 2, 'one from the menu is, without asking for them', r.status);
    pages.up = true;
    clock += 61000;

    for (let i = 0; i < 3; i++) r = await play('poker', 'open');
    expect(r.status === 200 && pages.calls === 4, 'a minute later it asks again, and once is enough', JSON.stringify([r.status, pages.calls]));
    await play('poker', 'long');
    await play('magnet-salvage', 'open');
    await play('netplay', 'relay');
    const day = new Date(clock).toISOString().slice(0, 10);
    const got = await rows();
    expect(JSON.stringify(got[0]) === JSON.stringify({ day, game: 'poker', what: 'open', n: 3 }) && got.length === 5,
        'three opens are one row that says three', JSON.stringify(got));

    // every name the page can send is one the Worker takes
    const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
    const from = html.indexOf('start-flyout-columns');
    const flyout = html.slice(from, html.indexOf('has-sub', from));
    const menu = [...flyout.matchAll(/startMenuAction\('([^']+)'\)/g)].map(m => m[1]);
    const refused = [];
    for (const g of menu) if ((await play(g, 'open')).status !== 200) refused.push(g);
    expect(menu.length > 40 && !refused.length, 'every game in the start menu can be counted (' + menu.length + ')', refused.join(', '));

    pages.extra = [{ name: 'tomorrow', url: '/games/tomorrow/' }];
    r = await play('tomorrow', 'open');
    expect(r.status === 400, 'a drop from an hour ago is not known yet', r.status);
    clock += 3600000;
    r = await play('tomorrow', 'open');
    expect(r.status === 200, 'and is once the list is read again, with no deploy', r.status);

    for (const [game, what] of [['nope', 'open'], ['poker', 'closed'], ['poker', 'relay'], ['poker', ['open']], ['poker', 'constructor'], [7, 'open'], [undefined, 'open'], ['poker', undefined]]) {
        r = await play(game, what);
        expect(r.status === 400, 'refused: ' + JSON.stringify([game, what]), r.status);
    }
    for (const origin of ['http://127.0.0.1:8099', null]) {
        r = await play('poker', 'open', { origin });
        expect(r.status === 403, 'nothing is counted from ' + (origin || 'no page at all'), r.status);
    }

    r = await call('GET', '/plays');
    expect(r.status === 401 && !r.json.plays, 'the numbers are for the admin token', r.status);
    r = await call('GET', '/plays', { headers: { Authorization: 'Bearer nope' } });
    expect(r.status === 401, 'and not for a wrong one', r.status);
    for (const d of ['0', '-1', '1.5', '401', 'x']) {
        r = await call('GET', '/plays?days=' + d, admin);
        expect(r.status === 400, 'days=' + d + ' is refused', r.status);
    }
    r = await call('DELETE', '/plays/1', admin);
    expect(r.status === 404, 'there is no single play to delete', r.status);

    const asked = [];
    env.PLAYS_RATE = { limit: async o => { asked.push(o); return { success: asked.length < 2 }; } };
    r = await play('poker', 'open', { ip: '198.51.100.9' });
    const second = await play('poker', 'open', { ip: '198.51.100.9' });
    delete env.PLAYS_RATE;
    expect(r.status === 200 && second.status === 429 && asked[0].key === '198.51.100.9', 'one address cannot count all day', JSON.stringify([r.status, second.status]));
    const table = env.DB.db.prepare('SELECT * FROM plays').all();
    expect(Object.keys(table[0]).join() === 'day,game,what,n' && !JSON.stringify(table).includes('198.51'), 'and the address is not in the table');

    const total = table.length;
    clock += 86400000;
    await play('poker', 'open');
    expect((await rows(1)).length === 1 && (await rows(2)).length === total + 1, 'days=1 is today', JSON.stringify([(await rows(1)).length, (await rows(2)).length, total]));
    await worker.scheduled({ scheduledTime: clock + 399 * 86400000 }, env);
    const left = env.DB.db.prepare('SELECT day FROM plays').all();
    expect(left.length === 1 && left[0].day === new Date(clock).toISOString().slice(0, 10), 'the cron keeps 400 days', JSON.stringify(left));
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

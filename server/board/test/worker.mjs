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
// tokens of the form "pass:<hostname>:<action>" pass, anything else fails
globalThis.fetch = async (url, init) => {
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
const env = { DB: new FakeD1(), TURNSTILE_SECRET: SECRET, RATE_SALT: 'salt-for-tests', ADMIN_TOKEN: 'admin-token-for-tests' };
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
    let r = await call('OPTIONS', '/shouts');
    expect(r.status === 204 && r.headers.get('Access-Control-Allow-Origin') === SITE, 'the site gets a preflight', r.status);
    expect(/POST/.test(r.headers.get('Access-Control-Allow-Methods')) && /Content-Type/.test(r.headers.get('Access-Control-Allow-Headers')),
        'allowing a json POST');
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
    let r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi' } });
    expect(r.status === 403 && r.json.error === 'turnstile' && verifyCalls.length === 0, 'no token, no shout (and no siteverify call)', JSON.stringify(r.json));
    r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: 'fail' } });
    expect(r.status === 403 && r.json.error === 'turnstile' && verifyCalls.length === 1, 'a token siteverify rejects is refused', JSON.stringify(r.json));
    expect(verifyCalls[0].secret === SECRET && !('remoteip' in verifyCalls[0]), 'the secret goes to siteverify, the visitor\'s ip does not');
    r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: token('shouts', 'evil.example') } });
    expect(r.status === 403, 'a token solved on another site is refused');
    r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: token('guestbook') } });
    expect(r.status === 403, 'and one solved for the other board');
    r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: 'down' } });
    expect(r.status === 503 && r.json.error === 'unavailable', 'siteverify being down is a 503, not a pass');
    const count = env.DB.db.prepare("SELECT count(*) AS n FROM entries WHERE board = 'shouts'").get().n;
    expect(count === 1, 'none of that wrote anything', count);

    // the documented test secrets answer for example.com without an action
    const real = env.TURNSTILE_SECRET;
    env.TURNSTILE_SECRET = '1x0000000000000000000000000000000AA';
    r = await call('POST', '/shouts', { body: { name: 'tester', message: 'test keys pass', turnstile: 'pass:example.com:' }, origin: 'http://127.0.0.1:8240', ip: '198.51.100.1' });
    expect(r.status === 201, 'cloudflare\'s always-pass test secret works for wrangler dev', JSON.stringify(r.json));
    env.TURNSTILE_SECRET = '2x0000000000000000000000000000000AA';
    r = await call('POST', '/shouts', { body: { name: 'tester', message: 'test keys fail', turnstile: 'fail' }, origin: 'http://127.0.0.1:8240', ip: '198.51.100.2' });
    expect(r.status === 403, 'and its always-fail one fails', JSON.stringify(r.json));
    env.TURNSTILE_SECRET = real;
    r = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: token('shouts') }, ip: '198.51.100.3' });
    env.TURNSTILE_SECRET = undefined;
    const noSecret = await call('POST', '/shouts', { body: { name: 'bob', message: 'hi', turnstile: token('shouts') }, ip: '198.51.100.4' });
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
    await bad('shouts', { name: 'n'.repeat(21), message: 'hi' }, 'fields', 'a 21 character shout name is refused');
    await bad('shouts', { name: 'bob', message: 'm'.repeat(141) }, 'fields', 'a 141 character shout is refused');
    await bad('guestbook', { name: 'n'.repeat(31), message: 'hi' }, 'fields', 'a 31 character guestbook name is refused');
    await bad('guestbook', { name: 'bob', message: 'm'.repeat(501) }, 'fields', 'a 501 character entry is refused');
    await bad('guestbook', { name: 'bob', message: 'hi', website: 'https://x.example/' + 'a'.repeat(90) }, 'website', 'a website over 100 characters is refused');
    await bad('guestbook', { name: '   ', message: 'hi' }, 'fields', 'a blank name is refused');
    await bad('guestbook', { name: 'bob', message: '\u200b\u0007 ' }, 'fields', 'and a message that is only invisible characters');
    await bad('guestbook', { name: 42, message: 'hi' }, 'fields', 'a name that is not a string is refused');
    for (const w of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.example', 'example.com']) {
        await bad('guestbook', { name: 'bob', message: 'hi', website: w }, 'website', 'a website of ' + w + ' is refused on the wire');
    }
    await bad('shouts', { name: 'bob', message: 'hi', website: 'https://x.example' }, 'website', 'a shout carries no website');
    await bad('guestbook', { name: 'bob', message: 'cheap VIAGRA here' }, 'blocked', 'the blocklist catches spam');
    await bad('guestbook', { name: 'bob', message: 'hi', website: 'https://onlyfans.com/x' }, 'blocked', 'in the website too');

    let r = await post('guestbook', { name: '  Ayşe\u0000  ', message: 'line one\n\n\n\nline two <b>bold</b>\u202e', website: 'HTTPS://Example.com' });
    expect(r.status === 201, 'an ordinary entry is accepted', JSON.stringify(r.json));
    const e = r.json.entry;
    expect(e.name === 'Ayşe' && e.message === 'line one\n\nline two <b>bold</b>' && e.website === 'https://example.com/',
        'trimmed, control characters out, markup kept as text for the client to escape', JSON.stringify(e));
    expect(Number.isSafeInteger(e.id) && Number.isFinite(Date.parse(e.timestamp)) && !('by' in e), 'with an id, a time and no github author', JSON.stringify(e));
    r = await post('shouts', { name: 'n'.repeat(20), message: 'a\nb ' + 'm'.repeat(136) });
    expect(r.status === 201 && r.json.entry.message === 'a b ' + 'm'.repeat(136), 'exactly at the limits is fine, and a shout is one line', JSON.stringify(r.json));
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
    const shout = (msg, at = ip) => call('POST', '/shouts', { body: { name: 'spam', message: msg, turnstile: token('shouts') }, ip: at });
    let r = await shout('one');
    expect(r.status === 201, 'the first shout goes up');
    r = await shout('two');
    expect(r.status === 429 && r.json.error === 'rate' && r.json.retryAfter === 20 && r.headers.get('Retry-After') === '20',
        'a second within 20 s is a 429 that says when', JSON.stringify(r.json));
    r = await shout('elsewhere', '203.0.113.51');
    expect(r.status === 201, 'somebody else is not held up by it');
    clock += 19000;
    r = await shout('three');
    expect(r.status === 429 && r.json.retryAfter === 1, 'still one second to go at 19 s', JSON.stringify(r.json));
    clock += 1000;
    r = await shout('four');
    expect(r.status === 201, 'and at 20 s it goes through');

    const sign = () => call('POST', '/guestbook', { body: { name: 'g', message: 'hello', turnstile: token('guestbook') }, ip });
    const signed = [];
    for (let i = 0; i < 4; i++) { signed.push((await sign()).status); clock += 60000; }
    expect(signed.join() === '201,201,201,429', 'three guestbook entries an hour, the fourth waits', signed.join());
    clock += 60 * 60000;
    expect((await sign()).status === 201, 'an hour later there is room again');

    // midnight is not a free retry: yesterday's receipts still count
    clock = Date.parse('2026-12-19T23:59:50Z');
    expect((await shout('before midnight')).status === 201, 'a shout at 23:59:50');
    clock = Date.parse('2026-12-20T00:00:05Z');
    expect((await shout('after midnight')).status === 429, 'and another at 00:00:05 still waits');

    const stored = JSON.stringify(env.DB.db.prepare('SELECT * FROM receipts').all());
    expect(!stored.includes('203.0.113') && !stored.includes('192.0.2'), 'no raw ip is stored anywhere', stored.slice(0, 120));
    const everything = JSON.stringify(env.DB.db.prepare('SELECT * FROM entries').all());
    expect(!everything.includes('203.0.113'), 'not next to the entries either');

    r = await call('POST', '/shouts', { body: { name: 'x', message: 'y', turnstile: token('shouts') }, ip: null });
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
    const all = (await call('GET', '/shouts?limit=50')).json.entries;
    const ids = all.map(e => e.id);
    expect(ids.every((id, i) => i === 0 || id < ids[i - 1]), 'newest first', ids.join());
    const page = (await call('GET', '/shouts?limit=2&before=' + ids[1])).json.entries.map(e => e.id);
    expect(page.join() === ids.slice(2, 4).join(), 'before=<id> continues where the last page stopped', page.join());
    const capped = (await call('GET', '/shouts?limit=999')).json.entries.length;
    expect(capped <= 50, 'and a page is at most 50 shouts', capped);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

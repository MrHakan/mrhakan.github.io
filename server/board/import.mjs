// One-time bootstrap: copy the gist threads and the old data/<board>/*.json
// entries into D1, oldest first, keeping names, dates and GitHub authors.
// Safe to re-run: each row remembers where it came from (entries.source).
//   node import.mjs --check | --local | --remote
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import '../../js/guestbook.js';

const GB = globalThis.GUESTBOOK;

const target = process.argv[2];
if (!['--local', '--remote', '--check'].includes(target)) throw Error('use --local, --remote or --check');
const data = new URL('../../data/', import.meta.url);
const json = file => JSON.parse(readFileSync(new URL(file, data), 'utf8'));
const config = GB.boardConfig(json('site.json'));
const rows = [];
for (const board of ['shouts', 'guestbook']) {
    const files = readdirSync(new URL(board + '/', data)).filter(f => f.endsWith('.json'));
    for (const file of files) {
        const entry = json(board + '/' + file);
        rows.push({ ...entry, board, id: board + '/' + file, timestamp: entry.timestamp || entry.date });
    }
    const url = GB.gistCommentsUrl(config, board);
    if (!url) throw Error('missing gist for ' + board);
    let count = 0;
    for (let page = 1; ; page++) {
        const res = await fetch(url + '&page=' + page, { headers: { 'User-Agent': 'mrhakan-site-board' } });
        if (!res.ok) throw Error(`${board}: GitHub ${res.status}`);
        const comments = await res.json();
        for (const comment of comments) {
            const entry = GB.entryFromComment(board, comment);
            if (!entry || !comment.id) throw Error(`check gist comment ${comment.id} before importing`);
            rows.push({ board, ...entry });
            count++;
        }
        if (comments.length < 100) break;
    }
    console.log(`${board}: ${count} gist, ${files.length} archive`);
}
rows.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
// Hex keeps even quotes, semicolons and newlines out of the SQL file parser.
const literal = value => value == null ? 'NULL' : `CAST(X'${Buffer.from(value).toString('hex')}' AS TEXT)`;
const sql = rows.map(e => {
    if (!e.name || !e.message || !Number.isFinite(Date.parse(e.timestamp))) throw Error('invalid entry ' + e.id);
    const values = [e.board, e.name, e.message, e.website || '', e.timestamp, e.id, e.by, e.url, e.avatar];
    return `INSERT INTO entries (board,name,message,website,timestamp,source,author,url,avatar) VALUES (${values.map(literal).join(',')}) ON CONFLICT(source) DO NOTHING;`;
}).join('\n');
if (target !== '--check') {
    const dir = mkdtempSync(join(tmpdir(), 'site-board-'));
    try {
        const file = join(dir, 'history.sql');
        writeFileSync(file, sql, { mode: 0o600 });
        execFileSync('npx', ['-y', 'wrangler@latest', 'd1', 'execute', 'site-board', target, '--file', file, '--yes'],
            { cwd: new URL('.', import.meta.url), stdio: 'inherit' });
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

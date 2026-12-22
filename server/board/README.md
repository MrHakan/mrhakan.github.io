# site-board

The guestbook, the shoutbox's history, the taskbar's "online" count and the
play counter, as one small Cloudflare Worker with a D1 database. Free tier only: Workers, D1,
Turnstile.

The shoutbox went back to its gist: a shout is a GitHub comment on it (see
`postShout()` in `js/index.js`), so an anonymous form cannot be used to spam
it. `/shouts` is read only now. The wall reads the gist's comments through
`/shouts/gist/<id>`, a minute-long cache in front of GitHub (below), and
GitHub itself when that fails.

- Worker: https://site-board.mrhakan.workers.dev
- D1 database: `site-board` (binding `DB`)
- Turnstile widget: `site-board`, managed mode, domains `mrhakan.github.io`,
  `localhost`, `127.0.0.1`. Sitekey `0x4AAAAAAG2xBisp5IGEE7u3` (public, in
  `js/board.js`); its secret is only a Worker secret.
- Secrets: `TURNSTILE_SECRET`, `RATE_SALT`, `ADMIN_TOKEN`. The admin token's
  only copy outside Cloudflare is `~/.hermes/board-admin-token.txt` (0600).
  Never commit or print it. Optional: `GITHUB_TOKEN` (below).
- Var: `SHOUTS_GIST` in `wrangler.jsonc`, the one gist `/shouts/gist/` will
  read. It must be `data/site.json`'s `boards.shouts`; `test/worker.mjs`
  checks that.

## API

JSON in and out. CORS only for `https://mrhakan.github.io` and
`http://localhost:*` / `http://127.0.0.1:*`; any other Origin gets a 403.
A request without an Origin (curl) is served, without CORS headers.

    GET    /shouts?limit=50[&before=<id>]       {entries: [...]}  newest first, max 50
    POST   /shouts                                405, the shoutbox is the gist
    GET    /shouts/gist/<SHOUTS_GIST>            [comments]  GitHub's shape, cached 60 s
    GET    /guestbook?limit=100[&before=<id>]    {entries: [...]}  max 100
    POST   /guestbook  {name, website, message, turnstile}   201 {entry}
    POST   /presence   {sid}                     {online}
    GET    /presence                             {online}
    POST   /plays      {game, what}              {ok}  from the site's own address only
    GET    /plays?days=30                        {plays: [{day, game, what, n}]}  admin token, max 400
    DELETE /shouts/:id, /guestbook/:id           Authorization: Bearer <admin token>

An entry is `{id, name, message, timestamp, website?}`; imported gist
entries also carry `by`, `url` and `avatar` (the GitHub account they came
from). Only the import can set those; a posted name is just a name.

Errors are `{error}` with a status: `400 json|fields|website|blocked`,
`403 origin|turnstile`, `429 rate` (+ `retryAfter` seconds and a
`Retry-After` header), `503 unavailable`.

What a post has to be is `js/guestbook.js`'s `validate()`, the same file the
forms use, so the two cannot drift: trimmed, control/zero-width/bidi
characters out, guestbook name 30 / website 100 / message 500, shout name 20 /
message 140 (one line), website `http(s)` or empty. Too long is refused, not
clipped. HTML is kept as text; the client escapes it. A short word blocklist
(`DENY` in `src/index.js`) catches the usual spam.

Every POST to a board is checked with Turnstile's siteverify, including the
hostname it was solved on and the action (`guestbook`). Then a
rate limit: 3 guestbook entries per hour, per
`SHA-256(RATE_SALT, day, ip)`. Raw IPs are never stored, and the hash changes
every UTC day; yesterday's receipts still count, so midnight is no reset.

Presence stores `SHA-256(sid)` and when it was last seen; online is the
distinct hashes seen in the last 90 s. No IP, no cookie. The page side is
`embed/online.html`, which pings every 45 s while the tab is visible. Its sid
lives in localStorage and is reused while it is fresh (under 90 s since the
last ping), so a reload or a second tab in the same browser is one visitor.

An hourly cron (`17 * * * *`) deletes old receipts and heartbeats, and play
counts older than 400 days.

## The play counter

    node server/board/plays.mjs        # the last 30 days, as a table
    node server/board/plays.mjs 7

One number per UTC day, game and event in the `plays` table:

- `open`: a game from the start menu's games list was opened, or a playground
  drop was launched. Drops open in their own tab, so that click is all there is.
- `long`: its window was open for two minutes with the tab in front. Not known
  for playground drops.
- `direct`, `relay`, `nobody`, `failed`, all under `netplay`: how a guest's
  join went in auto mode. `relay` is the public Nostr relays, `nobody` a code
  no host answered (often a closed lobby), `failed` no way through at all.

There is no time of day, id or address in a row, so two events cannot be tied
to one visitor, and "opened" is opens, not people. The address is only the key
of the `PLAYS_RATE` limiter (30 a minute). The page side is `countPlay()` in
`js/fun.js`: it sends nothing for Do Not Track, Global Privacy Control, scripted
browsers, or any address but the real one. Somebody opening `/games/<name>/`
straight from a search or a link is not counted.

The Worker takes a name only if it is in `data/playground.json` or
`data/desktop-games.json`, read from the live site once an hour, or in `MENU` in
`src/index.js`. A new menu game that is in none of them fails
`test/worker.mjs`. The numbers can be pushed up by anybody who fakes the Origin
header, so read them as a trend, not as proof.

## The shoutbox gist

Unauthenticated, GitHub allows 60 API calls an hour per IP, and the wall used
to spend one of the visitor's on every page open (an office or school NAT
shares those). `GET /shouts/gist/<id>` asks GitHub for the thread at most once
a minute and serves everybody from that copy. No cron: it is fetched when it is
asked for and is older than its TTL.

- Only `SHOUTS_GIST` is fetched; any other id is a 404 without a GitHub call.
- 60 s TTL: GitHub sends the thread with `Cache-Control: max-age=60` itself,
  so a shorter one would not be fresher, and a longer one would keep a new
  shout from everybody else for longer.
- Two copies: the Cache API (per data centre, may be a no-op on workers.dev)
  and D1's `gists` table (global, with GitHub's ETag). A refresh sends
  `If-None-Match`; a 304 keeps the copy.
- GitHub erroring, timing out (5 s) or rate-limiting (403/429): the last good
  copy is served (`X-Cache: stale`), and GitHub is left alone for a minute,
  or until `Retry-After` / `X-RateLimit-Reset` (at most 15 minutes). With no
  copy at all it is a 503 and the wall reads GitHub itself.
- Comments are trimmed to the fields the wall reads, bodies to 1000
  characters (a shout is 140), so a huge comment cannot outgrow a D1 row.
- `X-Cache` says `hit`, `miss`, `revalidated` or `stale`.

Workers share their outgoing IPs, so the anonymous limit can run out for
reasons that are not this site. An optional GitHub token with no scopes or
permissions at all (public gists need none) raises it to 5000 an hour, and
a 304 then costs nothing:

    npx wrangler secret put GITHUB_TOKEN

Without it everything still works; a rate limit just means a staler wall.

The page side (`fetchGistEntries()` in `js/index.js`) waits 4 s for the
Worker, then reads GitHub directly. For 10 minutes after "shout it!" it skips
the cache and reads GitHub, and reads it again when the tab gets focus back,
so whoever shouted sees their shout at once.

## Tests

    node server/board/test/worker.mjs     # part of npm test; node 22.5+, no network

That is the Worker against an in-memory D1 made of `node:sqlite` and the real
`schema.sql`, with siteverify stubbed. The browser checks need the site and
real servers, so they are not in `npm test`:

    python3 -m http.server 8240 --bind 127.0.0.1      # from the repo root

    # read only, against the live Worker: posts nothing
    node server/board/test/browser.mjs --live

    # posting, against two local Workers with Cloudflare's Turnstile test
    # secrets (always pass on :8787, always fail on :8788); the page's
    # sitekey is swapped for the test sitekeys
    cd server/board
    npx wrangler d1 execute site-board --local --file schema.sql
    node import.mjs --local
    npx wrangler dev --local --port 8787 --var TURNSTILE_SECRET:1x0000000000000000000000000000000AA --var RATE_SALT:dev --var ADMIN_TOKEN:dev
    npx wrangler dev --local --port 8788 --inspector-port 9240 --var TURNSTILE_SECRET:2x0000000000000000000000000000000AA --var RATE_SALT:dev --var ADMIN_TOKEN:dev
    node test/browser.mjs --local

Start the second `wrangler dev` once the first says "Ready": the two share
the local D1 file, and starting both at once can fail with SQLITE_BUSY.
`PASS_WORKER` / `FAIL_WORKER` point the test at other ports. The local wall
asks the real GitHub for the shoutbox gist, once a minute.

Do not test posting against the live board.

## Deploying

From `server/board/`, with `npx wrangler login` done once:

    npx wrangler d1 create site-board        # once; put the id in wrangler.jsonc
    npx wrangler d1 execute site-board --remote --file schema.sql
    npx wrangler secret put TURNSTILE_SECRET # from the Turnstile widget
    npx wrangler secret put RATE_SALT        # any long random string
    npx wrangler secret put ADMIN_TOKEN      # see below
    npx wrangler secret put GITHUB_TOKEN     # optional, see the shoutbox gist
    npx wrangler deploy
    node import.mjs --remote                 # once, before the first public write

`schema.sql` is idempotent; run it again whenever it gains a table (the
`gists` table came with `/shouts/gist/`). `import.mjs` copies the two gist
threads and the old `data/{guestbook,shouts}/*.json` files, keeping names and
dates; it skips anything already imported, so re-running it is safe.
`node import.mjs --check` shows what it would import, without writing.

Check it from anywhere:

    curl -s https://site-board.mrhakan.workers.dev/shouts?limit=3
    curl -sD - -o /dev/null https://site-board.mrhakan.workers.dev/shouts/gist/73cb5a6e7e8325e0858427b255a95a87   # X-Cache
    curl -s https://site-board.mrhakan.workers.dev/presence
    curl -s -X POST https://site-board.mrhakan.workers.dev/guestbook \
      -H 'Content-Type: application/json' -d '{"name":"x","message":"y"}'   # -> 403 turnstile

## Rotating the admin token

    openssl rand -hex 32 > ~/.hermes/board-admin-token.txt
    chmod 600 ~/.hermes/board-admin-token.txt
    npx wrangler secret put ADMIN_TOKEN < ~/.hermes/board-admin-token.txt

The old token stops working as soon as the secret is saved. Rotating
`RATE_SALT` the same way just starts every rate limit over.

## Deleting an entry

Find the id (`GET /shouts` or `GET /guestbook`), then:

    curl -s -X DELETE https://site-board.mrhakan.workers.dev/shouts/123 \
      -H "Authorization: Bearer $(cat ~/.hermes/board-admin-token.txt)"

`{"id":123}` means it is gone; 404 means there was no such id
on that board, 401 a wrong token. A deleted post still counts against its
poster's rate limit. Or straight in D1:

    npx wrangler d1 execute site-board --remote --command "DELETE FROM entries WHERE id = 123"

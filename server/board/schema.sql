-- Insertion order is the cursor. Import history oldest first, before opening writes.
CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    board TEXT NOT NULL CHECK (board IN ('guestbook', 'shouts')),
    name TEXT NOT NULL,
    message TEXT NOT NULL,
    website TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL,
    -- Only the migration can set these. A posted name is not a GitHub identity.
    source TEXT UNIQUE,
    author TEXT,
    url TEXT,
    avatar TEXT
);
CREATE INDEX IF NOT EXISTS board_page ON entries(board, id DESC);

-- No foreign key to a message: deleting a post does not refund its rate limit.
CREATE TABLE IF NOT EXISTS receipts (
    nonce TEXT PRIMARY KEY,
    bucket TEXT NOT NULL,
    expires INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS bucket_expiry ON receipts(bucket, expires);

CREATE TABLE IF NOT EXISTS presence (
    sid_hash TEXT PRIMARY KEY,
    seen INTEGER NOT NULL
) WITHOUT ROWID;

-- The shoutbox gist's comments as GitHub last sent them; next is when to ask again.
CREATE TABLE IF NOT EXISTS gists (
    id TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    etag TEXT NOT NULL DEFAULT '',
    next INTEGER NOT NULL
) WITHOUT ROWID;

-- The play counter: how many times a day, never who or when.
CREATE TABLE IF NOT EXISTS plays (
    day TEXT NOT NULL,
    game TEXT NOT NULL,
    what TEXT NOT NULL,
    n INTEGER NOT NULL,
    PRIMARY KEY (day, game, what)
) WITHOUT ROWID;

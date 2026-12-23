// ===================================================================
// NETPLAY — invite-code lobbies for every game on this desktop
//
// The site is static files on github pages. There is no server to run a
// game on, and there never will be, so multiplayer here is peer to peer:
// two browsers open a webrtc data channel and talk straight to each
// other. The only thing a "server" is needed for is introducing them,
// and that is what the invite code does.
//
// Five ways through, same interface, picked in the lobby:
//
//   auto   the default, and the only one most people should ever need.
//          the host listens on peer and bus at once, and a guest tries
//          peer first and drops to bus by itself. see AutoTransport.
//   peer   webrtc through the public peerjs broker. real internet play,
//          no server of mine involved. the fastest way there is, when the
//          two routers in question allow it.
//   bus    the same duel posted through public nostr relays on port 443,
//          encrypted with the invite code. no p2p at all, which is the
//          point: it gets through everything webrtc cannot. still nothing
//          to sign up for and nothing to deploy.
//   relay  a websocket relay you host yourself (server/relay.js). for
//          when you would rather own the thing.
//   local  broadcastchannel between two tabs of the same browser. costs
//          nothing, works offline, and is how you test a game at 3am
//          when nobody is awake to play with you.
//
// Games register themselves here and get a lobby for free — see
// NP.CATALOG at the bottom and games/wizardz/wizardz.js for a worked example.
// A game whose lobby lives on its own page sets `page: '<folder>/'` and
// `scripts: []`: it stays in NP.CATALOG for inviteLink() and open lobbies,
// while the desktop's own lobby window skips it in its game pickers. Its
// page lists itself (games/lobbies.js), and a click on that listing opens
// the game's own desktop window on the room instead of this lobby.
// ===================================================================
(function () {
    'use strict';

    const NP = {};
    window.Netplay = NP;

    NP.VERSION = 2;                 // sender binding; cached v1 clients must refresh
    // The site's root, from this script's own address: a page in a folder of its own
    // (bridge3d/ loads /games/netplay.js) still finds data/, games/ and join/ at the
    // root. Empty when there is no script tag to ask; paths then stay page-relative.
    NP.BASE = (function () {
        try {
            const src = document.currentScript && document.currentScript.src;
            return src ? new URL('..', src).href : '';
        } catch (e) { return ''; }
    })();
    const fromRoot = path => (!NP.BASE || /^([a-z][a-z0-9+.-]*:|\/)/i.test(path) ? path : NP.BASE + path);
    const PEER_PREFIX = 'mrh98-';   // namespaces our codes on the shared public broker
    // our own copy: a cdn's script would run with everything this page can do
    const PEERJS = 'js/vendor/peerjs.min.js';
    // Only STUN, which tells a browser its public address and is all that two
    // agreeable routers need. There is no free TURN left to put here: the
    // servers built into peerjs are gone from dns and Open Relay now resolves
    // to a reserved test address. That is what the public relays further down
    // are for. A TURN server you pay for goes in data/site.json, under
    // multiplayer.iceServers.
    const ICE_DEFAULTS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
    // no 0/O/1/I/L — invite codes get read out loud over discord voice
    const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

    // ===============================================================
    // small helpers
    // ===============================================================
    function makeCode(len) {
        let s = '';
        const buf = new Uint8Array(len || 5);
        (window.crypto || {}).getRandomValues ? crypto.getRandomValues(buf) : buf.forEach((_, i) => buf[i] = Math.random() * 256);
        for (let i = 0; i < buf.length; i++) s += CODE_CHARS[buf[i] % CODE_CHARS.length];
        return s;
    }
    function randId() {
        return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function toast(title, msg) {
        if (typeof showToast === 'function') showToast(title, msg);
    }
    function beep(kind) {
        if (typeof playSound === 'function') playSound(kind);
    }
    NP.makeCode = makeCode;
    NP.esc = esc;

    // ---------------------------------------------------------------
    // profile — the name and wizard you show up as. lives in
    // localstorage, travels to the other player on join.
    // ---------------------------------------------------------------
    const PROFILE_KEY = 'mrhakan98-netplay-profile';
    const NAME_BITS = ['grim', 'mort', 'zap', 'hex', 'rune', 'bog', 'fizz', 'nyx', 'orb', 'cinder', 'gloom', 'thistle', 'vex', 'wisp'];
    function defaultProfile() {
        return {
            id: randId(),
            name: NAME_BITS[Math.floor(Math.random() * NAME_BITS.length)] + Math.floor(Math.random() * 900 + 100),
            avatar: null
        };
    }
    NP.profile = function () {
        let p = null;
        try { p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch (e) { p = null; }
        if (!p || !p.id || !p.name) { p = defaultProfile(); NP.saveProfile(p); }
        return p;
    };
    NP.saveProfile = function (p) {
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { }
        return p;
    };
    NP.setName = function (name) {
        const p = NP.profile();
        p.name = String(name || '').trim().slice(0, 16) || p.name;
        return NP.saveProfile(p);
    };
    // games call this when the player edits their character, so the
    // lobby and the opponent both see the new one
    NP.setAvatar = function (avatar) {
        const p = NP.profile();
        p.avatar = avatar;
        NP.saveProfile(p);
        if (NP.current) NP.current.announceProfile();
        return p;
    };

    // ---------------------------------------------------------------
    // relay url — only used by the relay transport. set it from the
    // lobby, or ship one in data/site.json under multiplayer.relay.
    // ---------------------------------------------------------------
    const RELAY_KEY = 'mrhakan98-netplay-relay';
    NP.relayUrl = function () {
        try { return localStorage.getItem(RELAY_KEY) || NP._siteRelay || ''; } catch (e) { return NP._siteRelay || ''; }
    };
    NP.setRelayUrl = function (url) {
        try { url ? localStorage.setItem(RELAY_KEY, url) : localStorage.removeItem(RELAY_KEY); } catch (e) { }
    };
    // best effort: the site config may carry a default relay
    try {
        if (typeof fetch === 'function' && typeof location !== 'undefined') {
            fetch(fromRoot('data/site.json')).then(r => r.json()).then(j => {
                if (j && j.multiplayer && j.multiplayer.relay) NP._siteRelay = j.multiplayer.relay;
                if (j && j.multiplayer && Array.isArray(j.multiplayer.nostrRelays) && j.multiplayer.nostrRelays.length) {
                    NP._siteNostr = j.multiplayer.nostrRelays;
                }
                if (j && j.multiplayer && Array.isArray(j.multiplayer.iceServers)) NP._siteIce = j.multiplayer.iceServers;
            }).catch(() => { });
        }
    } catch (e) { /* no network, no config, no problem */ }

    NP.iceServers = function () { return ICE_DEFAULTS.concat(NP._siteIce || []); };

    // ===============================================================
    // script loading — games and the peerjs client arrive on demand
    // ===============================================================
    const loaded = {};
    function loadScript(src) {
        if (loaded[src]) return loaded[src];
        loaded[src] = new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = fromRoot(src);
            s.onload = res;
            s.onerror = () => { loaded[src] = null; rej(new Error('could not load ' + src)); };
            document.head.appendChild(s);
        });
        return loaded[src];
    }
    NP.loadScript = loadScript;

    // ===============================================================
    // TRANSPORTS
    //
    // Every transport exposes the same four things:
    //   id            my peer id once open() resolves
    //   open()        promise, rejects with a human-readable message
    //   send(to,msg)  to is a peer id or '*'
    //   close()
    // and calls back through .h — { peer, data, leave, error, status }.
    // ===============================================================

    // ---------- local: two tabs, one browser, no network ----------
    function LocalTransport(code, isHost) {
        const t = { kind: 'local', id: randId(), h: {}, code };
        let ch = null;
        const CH = 'mrhakan98-np-' + code;

        function post(o) { try { ch.postMessage(o); } catch (e) { } }

        t.open = function () {
            return new Promise((resolve, reject) => {
                if (!window.BroadcastChannel) return reject(new Error('this browser has no broadcastchannel, use peer instead'));
                ch = new BroadcastChannel(CH);
                let settled = false;
                ch.onmessage = (ev) => {
                    const m = ev.data;
                    if (!m || m.from === t.id) return;
                    if (isHost) {
                        if (m.k === 'probe') { post({ k: 'busy', from: t.id }); return; }
                        if (m.k === 'knock') {
                            post({ k: 'welcome', from: t.id, to: m.from });
                            t.h.peer && t.h.peer(m.from);
                            return;
                        }
                    } else {
                        if (m.k === 'busy') return;
                        if (m.k === 'welcome' && m.to === t.id) {
                            t.hostId = m.from;
                            if (!settled) { settled = true; resolve(); }
                            t.h.peer && t.h.peer(m.from);
                            return;
                        }
                    }
                    if (m.k === 'bye') { t.h.leave && t.h.leave(m.from); return; }
                    if (m.k === 'data' && (m.to === '*' || m.to === t.id)) t.h.data && t.h.data(m.from, m.msg);
                };
                if (isHost) {
                    // make sure another tab is not already hosting this code
                    let busy = false;
                    const onBusy = (ev) => { if (ev.data && ev.data.k === 'busy') busy = true; };
                    ch.addEventListener('message', onBusy);
                    post({ k: 'probe', from: t.id });
                    setTimeout(() => {
                        ch.removeEventListener('message', onBusy);
                        if (busy) { try { ch.close(); } catch (e) { } reject(new Error('that code is already open in another tab')); }
                        else resolve();
                    }, 350);
                } else {
                    post({ k: 'knock', from: t.id });
                    setTimeout(() => {
                        if (!settled) { settled = true; try { ch.close(); } catch (e) { } reject(new Error('no lobby with that code in this browser')); }
                    }, 1500);
                }
            });
        };
        t.send = function (to, msg) { post({ k: 'data', from: t.id, to: to || '*', msg }); };
        t.close = function () { post({ k: 'bye', from: t.id }); try { ch && ch.close(); } catch (e) { } };
        return t;
    }

    // ---------- peer: webrtc through the public peerjs broker ----------
    function PeerTransport(code, isHost, opts) {
        const t = { kind: 'peer', id: null, h: {}, code };
        const answerMs = (opts && opts.answerMs) || 15000;
        let peer = null;
        const conns = new Map();     // peerId -> DataConnection (host side)
        const signedRoutes = new Map();  // a verified auto identity -> its direct connection
        let hostConn = null;         // guest side
        // Plain peer mode signs too: a broker ID is reusable once its owner
        // leaves, so it is never a player identity on its own. Auto passes
        // rawWire and does its own signing with the key it shares with the relays.
        const sk = opts && opts.rawWire ? null : bip340.newKey();
        let proof = null;
        // nothing goes out under a proof that has not been made yet
        let signedReady = null;
        const signed = sk ? new Promise(resolve => { signedReady = resolve; }) : Promise.resolve();
        const wrap = msg => (sk ? { auth: { id: t.id, proof }, msg } : msg);

        function wire(conn) {
            let identity = null, receiving = Promise.resolve(), ended = false;
            conn.on('data', packet => {
                // AutoTransport owns authentication on its raw direct leg. The
                // standalone peer mode must understand that same signed wrapper.
                // the connection object is the token: a broker ID can be reused
                if (opts && opts.rawWire) return t.h.data && t.h.data(conn.peer, packet, conn);
                receiving = receiving.then(async () => {
                    if (ended) return;
                    const auth = packet && typeof packet === 'object' && packet.auth;
                    const msg = auth ? packet.msg : packet;
                    if (!identity) {
                        if (!auth) {
                            if (packet && typeof packet.v === 'number' && packet.v !== NP.VERSION) t.h.error && t.h.error('version mismatch — one of you needs to refresh');
                            return;
                        }
                        if (!/^[0-9a-f]{64}$/.test(auth.id) || !/^[0-9a-f]{128}$/.test(auth.proof)) return;
                        const hash = await bip340.sha256(new TextEncoder().encode(JSON.stringify(['netplay-direct-v2', code, conn.peer])));
                        if (!await bip340.verify(hash, bip340.fromHex(auth.id), bip340.fromHex(auth.proof)) || ended) return;
                        identity = auth.id;
                        signedRoutes.set(identity, conn);
                        if (!isHost) t.hostId = identity;
                    } else if (!auth || auth.id !== identity) return;
                    t.h.data && t.h.data(identity, msg);
                }).catch(() => { });
            });
            const leave = () => {
                ended = true;
                conns.delete(conn.peer);
                if (signedRoutes.get(identity) === conn) signedRoutes.delete(identity);
                t.h.leave && t.h.leave(identity || conn.peer, conn);
            };
            conn.on('close', leave);
            conn.on('error', leave);
        }

        t.open = function () {
            return loadScript(PEERJS).catch(() => {
                throw new Error('could not load peerjs — try the public relays');
            }).then(() => new Promise((resolve, reject) => {
                if (!window.Peer) return reject(new Error('peerjs did not load'));
                t.h.status && t.h.status(isHost ? 'opening the lobby...' : 'looking for the lobby...');
                peer = new Peer(isHost ? PEER_PREFIX + code : undefined, { debug: 0, config: { iceServers: NP.iceServers() } });
                let settled = false;
                const fail = (msg) => { if (!settled) { settled = true; reject(new Error(msg)); } };

                peer.on('error', (err) => {
                    const type = (err && err.type) || '';
                    if (type === 'unavailable-id') return fail('that code is taken — make a new one');
                    if (type === 'peer-unavailable') return fail('nobody is hosting that code');
                    if (type === 'browser-incompatible') return fail('this browser cannot do webrtc');
                    if (!settled) return fail('could not reach the matchmaking broker (' + (type || 'network') + ')');
                    // after connect: a dead peer is a dropped opponent, not a fatal error
                    t.h.error && t.h.error(type || 'network trouble');
                });
                peer.on('open', (id) => {
                    if (!sk) { t.id = id; return opened(id); }
                    (async () => {
                        t.id = bip340.toHex(await bip340.pubkey(sk));
                        const hash = await bip340.sha256(new TextEncoder().encode(JSON.stringify(['netplay-direct-v2', code, id])));
                        proof = bip340.toHex(await bip340.sign(hash, sk));
                        signedReady();
                    })().then(() => opened(id), () => fail('could not make a signing key'));
                });
                function opened(id) {
                    if (isHost) {
                        if (!settled) { settled = true; resolve(); }
                        return;
                    }
                    const conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
                    hostConn = conn;
                    // Plain peer guests learn the host's logical ID from this
                    // specific channel; auto keeps the physical route internally.
                    t.hostId = opts && opts.rawWire ? PEER_PREFIX + code : null;
                    conn.on('open', () => {
                        wire(conn);
                        if (!settled) { settled = true; resolve(); }
                        t.h.peer && t.h.peer(conn.peer);
                    });
                    // ice has given up, so there is no point waiting out the clock
                    conn.on('iceStateChanged', state => { if (state === 'failed') fail('no direct route to the host'); });
                    setTimeout(() => fail('the host never answered — check the code'), answerMs);
                }
                if (isHost) {
                    peer.on('connection', (conn) => {
                        conn.on('open', () => signed.then(() => {
                            conns.set(conn.peer, conn);
                            wire(conn);
                            t.h.peer && t.h.peer(conn.peer);
                        }));
                    });
                }
                peer.on('disconnected', () => {
                    t.h.status && t.h.status('reconnecting to the broker...');
                    try { peer.reconnect(); } catch (e) { }
                });
                setTimeout(() => fail('the broker took too long to answer'), 20000);
            }));
        };
        t.send = function (to, msg) {
            if (isHost) {
                if (!to || to === '*') conns.forEach(c => { try { c.send(wrap(msg)); } catch (e) { } });
                else { const c = signedRoutes.get(to) || conns.get(to); if (c) { try { c.send(wrap(msg)); } catch (e) { } } }
            } else if (hostConn) {
                try { hostConn.send(wrap(msg)); } catch (e) { }
            }
        };
        t.close = function () {
            conns.forEach(c => { try { c.close(); } catch (e) { } });
            conns.clear();
            signedRoutes.clear();
            try { hostConn && hostConn.close(); } catch (e) { }
            try { peer && peer.destroy(); } catch (e) { }
        };
        return t;
    }

    // ===============================================================
    // bus: public nostr relays
    //
    // The other way to play over the internet without owning a server.
    // Instead of introducing two browsers and getting out of the way,
    // this posts every message to a handful of public relays and reads
    // the room back off them — no p2p, no signup, no account, nothing to
    // deploy. It exists because webrtc is the first thing a corporate or
    // campus network blocks, and these relays are plain wss on port 443,
    // which is the last thing anyone blocks.
    //
    // Relays only accept signed events, so there is a small BIP-340
    // schnorr implementation below (checked against the official test
    // vectors in CI). The key is thrown away when you close the tab.
    // The room is a hash of the invite code and the payload inside each
    // event is encrypted with a key derived from that code, so a public
    // relay carries opaque blobs rather than your duel.
    // ===============================================================
    // Four, because one of them will always be rate limiting, down, or
    // asking for an account this week. Every message goes to all of them
    // and arrives once — duplicates are dropped by event id. This list rots:
    // `npm run relays` measures who will still carry a duel at game rate.
    const NOSTR_DEFAULTS = [
        'wss://relay.primal.net',
        'wss://relay.snort.social',
        'wss://relay.sigit.io',
        'wss://relay.angor.io'
    ];
    const NOSTR_KEY = 'mrhakan98-netplay-relays';
    NP.nostrRelays = function () {
        try {
            const custom = (localStorage.getItem(NOSTR_KEY) || '').split(',').map(s => s.trim()).filter(Boolean);
            if (custom.length) return custom;
        } catch (e) { }
        return (NP._siteNostr && NP._siteNostr.length) ? NP._siteNostr : NOSTR_DEFAULTS;
    };
    NP.setNostrRelays = function (list) {
        try {
            const v = Array.isArray(list) ? list.join(',') : String(list || '');
            v ? localStorage.setItem(NOSTR_KEY, v) : localStorage.removeItem(NOSTR_KEY);
        } catch (e) { }
    };
    const NOSTR_KIND = 21998;      // 20000-29999 is ephemeral: relays pass it on and forget it
    const BATCH_MS = 90;           // messages are pooled into one signed event
    const REFUSED_MS = 60000;      // how long a relay asking for less gets left alone
    const GAP_MS = 250;            // how long later batches wait for one running late

    // ---------- BIP-340 schnorr over secp256k1 ----------
    // one signature per batched event, about a millisecond each
    const bip340 = (function () {
        const P = 2n ** 256n - 2n ** 32n - 977n;
        const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
        const Gx = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
        const Gy = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;
        const mod = (a, m = P) => ((a % m) + m) % m;
        function pow(b, e, m = P) {
            let r = 1n; b = mod(b, m);
            while (e > 0n) { if (e & 1n) r = mod(r * b, m); b = mod(b * b, m); e >>= 1n; }
            return r;
        }
        const inv = (a, m = P) => pow(mod(a, m), m - 2n, m);
        // jacobian coordinates, so a scalar multiply needs no inversions
        function dbl(p) {
            const [x, y, z] = p;
            if (y === 0n) return [0n, 1n, 0n];
            const a = mod(x * x), b = mod(y * y), c = mod(b * b);
            const d = mod(2n * (mod((x + b) * (x + b)) - a - c));
            const e = mod(3n * a), f = mod(e * e);
            const X = mod(f - 2n * d);
            return [X, mod(e * (d - X) - 8n * c), mod(2n * y * z)];
        }
        function add(p, q) {
            const [x1, y1, z1] = p, [x2, y2, z2] = q;
            if (z1 === 0n) return q;
            if (z2 === 0n) return p;
            const z1z1 = mod(z1 * z1), z2z2 = mod(z2 * z2);
            const u1 = mod(x1 * z2z2), u2 = mod(x2 * z1z1);
            const s1 = mod(y1 * z2 * z2z2), s2 = mod(y2 * z1 * z1z1);
            const h = mod(u2 - u1), r = mod(2n * (s2 - s1));
            if (h === 0n) return r === 0n ? dbl(p) : [0n, 1n, 0n];
            const i = mod(mod(2n * h) * mod(2n * h)), j = mod(h * i), v = mod(u1 * i);
            const X = mod(r * r - j - 2n * v);
            return [X, mod(r * (v - X) - 2n * s1 * j), mod((mod((z1 + z2) * (z1 + z2)) - z1z1 - z2z2) * h)];
        }
        function affine(p) {
            const [x, y, z] = p;
            if (z === 0n) return [0n, 0n];
            const zi = inv(z), zi2 = mod(zi * zi);
            return [mod(x * zi2), mod(y * zi2 * zi)];
        }
        const G = [Gx, Gy, 1n];
        // Signing runs on the game's thread, several times a second on the relay
        // road, and nearly all of its cost is multiplying G. So that gets a table,
        // one row per four bits of the scalar, built the first time it is needed.
        let table = null;
        function mulG(k) {
            if (!table) {
                table = [];
                let base = G;
                for (let w = 0; w < 64; w++) {
                    const row = [null];
                    let p = base;
                    for (let i = 1; i < 16; i++) { row[i] = p; p = add(p, base); }
                    table.push(row);
                    base = p;
                }
            }
            let r = [0n, 1n, 0n];
            for (let w = 0; k > 0n; w++, k >>= 4n) {
                const digit = Number(k & 15n);
                if (digit) r = add(r, table[w][digit]);
            }
            return r;
        }
        // any other point, for checking somebody else's signature. Plain double
        // and add: it runs a few times a minute, on the open lobby list only
        function mul(p, k) {
            let r = [0n, 1n, 0n];
            const bits = k.toString(2);
            for (let i = 0; i < bits.length; i++) {
                r = dbl(r);
                if (bits[i] === '1') r = add(r, p);
            }
            return r;
        }
        // and the key's own point never changes between signatures
        let lastKey = null;
        function pointOf(d) {
            if (!lastKey || lastKey.d !== d) lastKey = { d, point: affine(mulG(d)) };
            return lastKey.point;
        }
        const toHex = b => Array.from(b).map(v => v.toString(16).padStart(2, '0')).join('');
        const fromHex = h => new Uint8Array(h.match(/.{2}/g).map(v => parseInt(v, 16)));
        const bytesToBig = b => BigInt('0x' + (toHex(b) || '0'));
        const bigTo32 = n => fromHex(n.toString(16).padStart(64, '0'));
        const cat = (...a) => {
            const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
            let o = 0;
            a.forEach(x => { out.set(x, o); o += x.length; });
            return out;
        };
        const sha256 = async (...parts) => new Uint8Array(await crypto.subtle.digest('SHA-256', cat(...parts)));
        async function tagged(tag, ...parts) {
            const t = await sha256(new TextEncoder().encode(tag));
            return sha256(t, t, cat(...parts));
        }
        return {
            toHex, fromHex, sha256, cat,
            newKey() {
                const sk = new Uint8Array(32);
                crypto.getRandomValues(sk);
                return sk;
            },
            async pubkey(sk) {
                return bigTo32(pointOf(mod(bytesToBig(sk), N))[0]);
            },
            // auxRand is a parameter only so the test suite can replay the
            // official BIP-340 vectors; real signing always uses fresh
            // randomness
            async sign(msg32, sk32, auxRand) {
                const d0 = mod(bytesToBig(sk32), N);
                const [px, py] = pointOf(d0);
                const d = (py % 2n === 0n) ? d0 : N - d0;
                let aux = auxRand;
                if (!aux) { aux = new Uint8Array(32); crypto.getRandomValues(aux); }
                const t = bigTo32(d ^ bytesToBig(await tagged('BIP0340/aux', aux)));
                const rand = await tagged('BIP0340/nonce', t, bigTo32(px), msg32);
                const k0 = mod(bytesToBig(rand), N);
                const [rx, ry] = affine(mulG(k0));
                const k = (ry % 2n === 0n) ? k0 : N - k0;
                const e = mod(bytesToBig(await tagged('BIP0340/challenge', bigTo32(rx), bigTo32(px), msg32)), N);
                return cat(bigTo32(rx), bigTo32(mod(k + e * d, N)));
            },
            // BIP-340 verification. A relay checks signatures before it passes an
            // event on, but the relay is a stranger too, so the open lobby list
            // checks them again. Never throws: anything malformed is just false
            async verify(msg32, pub32, sig64) {
                try {
                    if (!msg32 || msg32.length !== 32 || !pub32 || pub32.length !== 32 || !sig64 || sig64.length !== 64) return false;
                    const px = bytesToBig(pub32), r = bytesToBig(sig64.slice(0, 32)), s = bytesToBig(sig64.slice(32));
                    if (px >= P || r >= P || s >= N) return false;
                    const c = mod(px * px * px + 7n);
                    let y = pow(c, (P + 1n) / 4n);
                    if (mod(y * y) !== c) return false;          // not a point on the curve
                    if (y & 1n) y = P - y;
                    const e = mod(bytesToBig(await tagged('BIP0340/challenge', sig64.slice(0, 32), pub32, msg32)), N);
                    const R = add(mulG(s), mul([px, y, 1n], mod(N - e, N)));
                    if (R[2] === 0n) return false;
                    const [rx, ry] = affine(R);
                    return (ry & 1n) === 0n && rx === r;
                } catch (e) { return false; }
            }
        };
    })();
    NP.bip340 = bip340;   // exported so CI can hold it to the official vectors

    // the invite code is the shared secret: it names the room and it
    // encrypts what goes in it
    async function roomFromCode(code) {
        const enc = new TextEncoder();
        const tagHash = await bip340.sha256(enc.encode('mrhakan98-room|' + code));
        const keyHash = await bip340.sha256(enc.encode('mrhakan98-key|' + code));
        const key = await crypto.subtle.importKey('raw', keyHash, 'AES-GCM', false, ['encrypt', 'decrypt']);
        return { tag: 'mrh98-' + bip340.toHex(tagHash).slice(0, 16), key };
    }
    const b64 = bytes => btoa(String.fromCharCode.apply(null, Array.from(bytes)));
    const unb64 = s => new Uint8Array(atob(s).split('').map(c => c.charCodeAt(0)));
    async function seal(key, obj) {
        const iv = new Uint8Array(12);
        crypto.getRandomValues(iv);
        const data = new TextEncoder().encode(JSON.stringify(obj));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
        return b64(bip340.cat(iv, ct));
    }
    async function unseal(key, text) {
        const raw = unb64(text);
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
        return JSON.parse(new TextDecoder().decode(pt));
    }

    // ---------- signed events ----------
    async function eventId(pub, created, kind, tags, content) {
        return bip340.sha256(new TextEncoder().encode(JSON.stringify([0, pub, created, kind, tags, content])));
    }
    async function signEvent(sk, pub, kind, tags, content) {
        const created = Math.floor(Date.now() / 1000);
        const id = await eventId(pub, created, kind, tags, content);
        const sig = await bip340.sign(id, sk);
        return { id: bip340.toHex(id), pubkey: pub, created_at: created, kind, tags, content, sig: bip340.toHex(sig) };
    }
    // the id has to be the hash of what the event says, and the signature has
    // to be the key's. A caller checks the shape first: this assumes hex
    async function verifyEvent(ev) {
        try {
            const id = await eventId(ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content);
            if (bip340.toHex(id) !== ev.id) return false;
            return bip340.verify(id, bip340.fromHex(ev.pubkey), bip340.fromHex(ev.sig));
        } catch (e) { return false; }
    }

    // ---------- a set of relay sockets ----------
    //
    // What every use of the public relays shares: one socket per relay, a
    // subscription that is sent again whenever a socket comes back, a backoff
    // when one drops, and good manners when one says no. The bus carries a
    // duel on it and the open lobby list (games/lobbies.js) carries listings.
    //
    //   relays    urls, NP.nostrRelays() if not given
    //   sub       the subscription id
    //   filters   () -> [filter, ...], asked for on every (re)connect
    //   maxFrame  frames longer than this are dropped unread
    //   onEvent(ev) onOpen(link) onLost() onBack() onRefusedAll()
    function RelayPool(o) {
        const links = new Map();         // relay url -> { ws, quietUntil, tries }
        let closed = false, everUp = false, lost = false;
        const pool = { links };
        const call = (name, arg) => { if (o[name]) o[name](arg); };

        function subscribe(link) {
            const f = o.filters ? o.filters() : [];
            try { link.ws.send(JSON.stringify(f.length ? ['REQ', o.sub].concat(f) : ['CLOSE', o.sub])); } catch (e) { }
        }
        pool.publish = function (text) {
            const now = Date.now();
            links.forEach(link => {
                if (link.ws.readyState !== 1 || link.quietUntil > now) return;
                try { link.ws.send(text); } catch (e) { }
            });
        };
        pool.sendEvent = ev => pool.publish(JSON.stringify(['EVENT', ev]));
        // A relay says what it thinks of every event. Carrying on at ten a second
        // after it has said no is what gets an address banned, and relay.damus.io
        // has done exactly that: "too many rate-limit violations". So a relay
        // asking for less gets a minute's peace and one that will never take these
        // events gets left alone. Either way it can still be read from.
        function refused(link, why) {
            if (/^duplicate/i.test(why)) return;
            const slowDown = /rate.?limit|slow down/i.test(why) && !/^banned/i.test(why);
            link.quietUntil = slowDown ? Date.now() + REFUSED_MS : Infinity;
            link.why = why;
            const now = Date.now();
            if (![...links.values()].some(l => l.quietUntil <= now)) call('onRefusedAll');
        }
        function connect(url) {
            let ws;
            try { ws = new WebSocket(url); } catch (e) { return; }
            const link = links.get(url) || { url, quietUntil: 0, tries: 0 };
            link.ws = ws;
            links.set(url, link);
            ws.onopen = () => {
                link.tries = 0;
                everUp = true;
                subscribe(link);
                if (lost) { lost = false; call('onBack'); }
                call('onOpen', link);
            };
            ws.onmessage = (e) => {
                if (o.maxFrame && typeof e.data === 'string' && e.data.length > o.maxFrame) return;
                let m = null;
                try { m = JSON.parse(e.data); } catch (err) { return; }
                if (!Array.isArray(m)) return;
                if (m[0] === 'EVENT') call('onEvent', m[2]);
                else if (m[0] === 'OK' && m[2] === false) refused(link, String(m[3] || ''));
            };
            ws.onerror = () => { };
            ws.onclose = () => {
                if (closed) return;
                // relays restart and phones sleep, so none of this is final. One
                // dropping is nothing and all of them at once is worth a mention.
                if (everUp && !lost && ![...links.values()].some(l => l.ws.readyState === 1)) {
                    lost = true;
                    call('onLost');
                }
                link.tries = Math.min(link.tries + 1, 5);
                setTimeout(() => { if (!closed) connect(url); }, 1000 * Math.pow(2, link.tries));
            };
        }
        pool.open = () => { (o.relays || NP.nostrRelays()).forEach(connect); return pool; };
        // the filters changed: tell every relay that is listening
        pool.resubscribe = () => links.forEach(l => { if (l.ws.readyState === 1) subscribe(l); });
        pool.up = () => [...links.values()].some(l => l.ws.readyState === 1);
        pool.close = () => {
            if (closed) return;
            closed = true;
            links.forEach(link => { try { link.ws.close(); } catch (e) { } });
        };
        return pool;
    }
    NP.nostr = { KIND: NOSTR_KIND, bip340, RelayPool, signEvent, verifyEvent };

    function NostrTransport(code, isHost, identity) {
        const t = { kind: 'bus', id: null, h: {}, code };
        const known = new Set();         // peers we have told the session about
        const verifying = new Set();     // duplicate relay copies share one signature check
        const pendingByKey = new Map();  // signature checks in flight, per key
        let strangersPending = 0;
        const streams = new Map();       // peer -> how far through their batches we are
        let seen = new Set(), seenBefore = new Set();   // event ids already handled
        let room = null, sk = null, queue = [], flushTimer = null, closed = false, closing = false;
        let sent = 0, pool = null;
        const inFlight = new Set();

        // batches can overlap while they are sealed and signed; close() must
        // wait for all of them, not just the most recently started one
        function flush() {
            const p = post().finally(() => inFlight.delete(p));
            inFlight.add(p);
            return p;
        }
        async function post() {
            flushTimer = null;
            if (closed || !room || !t.id) { queue = []; return; }
            if (!queue.length) return;
            // the number goes first where an older copy of the site skips over it
            const batch = [{ n: ++sent }].concat(queue);
            queue = [];
            try {
                const content = await seal(room.key, batch);
                const ev = await signEvent(sk, t.id, NOSTR_KIND, [['d', room.tag]], content);
                seen.add(ev.id);
                pool.sendEvent(ev);
            } catch (e) {
                t.h.error && t.h.error('could not post to the relays');
            }
        }
        function enqueue(to, msg) {
            if (closed || closing) return;
            queue.push({ to: to || '*', msg });
            // one signature per batch instead of one per message, which
            // also keeps the relays from calling it flooding
            if (!flushTimer) flushTimer = setTimeout(flush, BATCH_MS);
        }
        function deliver(pub, batch) {
            if (closed) return;
            batch.forEach(item => {
                if (!item || (item.to !== '*' && item.to !== t.id)) return;
                t.h.data && t.h.data(pub, item.msg);
            });
        }
        // Whichever relay is quickest delivers each batch, so they can land out
        // of order, and "key down" arriving after "key up" leaves a wizard walking
        // into a wall. Later batches wait a moment for one that is running late.
        function inOrder(pub, n, batch) {
            let s = streams.get(pub);
            if (!s) { s = { next: n, held: new Map(), timer: 0 }; streams.set(pub, s); }
            // already given up on, but late beats never: a cast is still a cast
            if (n < s.next) { deliver(pub, batch); return; }
            s.held.set(n, batch);
            drain(pub, s);
        }
        function drain(pub, s) {
            clearTimeout(s.timer);
            while (s.held.has(s.next)) {
                const batch = s.held.get(s.next);
                s.held.delete(s.next++);
                deliver(pub, batch);
            }
            if (s.held.size) {
                s.timer = setTimeout(() => {
                    s.next = Math.min(...s.held.keys());
                    drain(pub, s);
                }, GAP_MS);
            }
        }
        async function onEvent(ev) {
            if (closed || !room || !ev || ev.kind !== NOSTR_KIND || ev.pubkey === t.id ||
                !/^[0-9a-f]{64}$/.test(ev.id) || !/^[0-9a-f]{64}$/.test(ev.pubkey) ||
                !/^[0-9a-f]{128}$/.test(ev.sig) || typeof ev.content !== 'string' || ev.content.length > 262144 ||
                !Number.isInteger(ev.created_at) || Math.abs(Date.now() / 1000 - ev.created_at) > 120 ||
                !Array.isArray(ev.tags) || !ev.tags.some(tag => Array.isArray(tag) && tag[0] === 'd' && tag[1] === room.tag) ||
                seen.has(ev.id) || seenBefore.has(ev.id)) return;
            // Only identical signed copies share pending work: an unverified
            // signature must not reserve the ID against a different, valid copy.
            const copy = JSON.stringify([ev.id, ev.sig, ev.pubkey, ev.kind, ev.created_at, ev.tags, ev.content]);
            if (verifying.has(copy)) return;
            // Bounded work for strangers only. A player who already proved the
            // room key is never throttled: its public key is no secret, so a cap
            // per known key would let forgeries that merely claim it use up its
            // share. A stranger's knock and hello repeat until answered, so
            // throttling throwaway keys during a flood delays a join, not a game.
            const stranger = !known.has(ev.pubkey), mine = pendingByKey.get(ev.pubkey) || 0;
            if (stranger && (mine >= 16 || strangersPending >= 64)) return;
            verifying.add(copy);
            pendingByKey.set(ev.pubkey, mine + 1);
            if (stranger) strangersPending++;
            try {
                // A relay is not trusted to check the signature. Do not let an invalid
                // copy poison deduplication, create a peer or affect Session liveness.
                if (!await verifyEvent(ev) || closed) return;
                let batch;
                try { batch = await unseal(room.key, ev.content); } catch (_) { return; }
                if (closed || !Array.isArray(batch) || seen.has(ev.id) || seenBefore.has(ev.id)) return;
                seen.add(ev.id);
                if (seen.size > 400) { seenBefore = seen; seen = new Set(); }
                if (!known.has(ev.pubkey)) {
                    known.add(ev.pubkey);
                    t.h.peer && t.h.peer(ev.pubkey);
                }
                if (batch[0] && typeof batch[0].n === 'number') inOrder(ev.pubkey, batch[0].n, batch.slice(1));
                else deliver(ev.pubkey, batch);
            } finally {
                verifying.delete(copy);
                const left = (pendingByKey.get(ev.pubkey) || 1) - 1;
                if (left) pendingByKey.set(ev.pubkey, left); else pendingByKey.delete(ev.pubkey);
                if (stranger) strangersPending--;
            }
        }
        t.open = function () {
            return new Promise((resolve, reject) => {
                if (!window.crypto || !crypto.subtle) return reject(new Error('this browser has no webcrypto'));
                t.h.status && t.h.status('signing in to the public relays...');
                roomFromCode(code).then(r => {
                    room = r;
                    sk = identity || bip340.newKey();
                    return bip340.pubkey(sk);
                }).then(pub => {
                    if (closed) return reject(new Error('closed before the relays answered'));
                    t.id = bip340.toHex(pub);
                    t.hostId = null;                 // a bus has no host to address
                    let settled = false;
                    pool = RelayPool({
                        sub: 'np',
                        filters: () => [{ kinds: [NOSTR_KIND], '#d': [room.tag], since: Math.floor(Date.now() / 1000) - 20 }],
                        onEvent,
                        onBack: () => { t.h.status && t.h.status('back on the public relays'); },
                        onLost: () => { t.h.error && t.h.error('lost every public relay, trying to get back'); },
                        onRefusedAll: () => { t.h.error && t.h.error('every public relay is refusing this connection'); },
                        onOpen: () => {
                            if (settled) return;
                            settled = true;
                            t.h.status && t.h.status('on the public relays');
                            resolve();
                        }
                    }).open();
                    setTimeout(() => {
                        if (!settled) {
                            settled = true;
                            reject(new Error('no public relay would answer — try p2p, or your own relay'));
                        }
                    }, 12000);
                }).catch(err => reject(err));
            });
        };
        t.send = function (to, msg) { enqueue(to, msg); };
        t.close = function () {
            if (closed || closing) return;
            closing = true;
            const finish = () => {
                closed = true;
                clearTimeout(flushTimer);
                streams.forEach(s => clearTimeout(s.timer));
                if (pool) pool.close();
            };
            // Finish every batch already being signed before draining the last
            // queued messages, which usually include the goodbye.
            clearTimeout(flushTimer);
            if (!inFlight.size && !(queue.length && room)) return finish();
            Promise.all(inFlight)
                .then(() => (queue.length && room ? flush() : null))
                .then(finish, finish);
        };
        return t;
    }

    // ---------- auto: whichever way through works ----------
    //
    // A direct connection is the best thing to have, and nothing guarantees
    // one. Two browsers behind strict or carrier-grade NATs cannot find a way
    // to each other, and the free TURN servers that used to carry those pairs
    // are gone, so whether p2p connects comes down to both players' routers.
    // Making people pick a mode was no answer: they had to pick the same one,
    // and the only sign of getting it wrong was "nobody is hosting that code".
    //
    // So the host is on both at once and a guest tries direct, then the relays.
    // Nobody has to know which it was except the game, which reads .kind and
    // eases off over a relay. A direct link that dies mid-duel moves to the
    // relays the same way, inside the six seconds before Session calls anybody
    // gone. A host can have guests on both roads at once: .kind then says
    // 'bus' so the games ease off, and .shareRoad tells Session which pairs
    // already hear each other, so it forwards between the roads and nowhere else.
    const DIRECT_MS = 7000;        // how long a guest gives webrtc to find a route
    const ANSWER_MS = 6000;        // and how long the relays then get to turn up a host

    function AutoTransport(code, isHost) {
        const t = { id: null, h: {}, code, hostId: null };
        const sk = bip340.newKey();
        const direct = PeerTransport(code, isHost, { answerMs: DIRECT_MS, rawWire: true });
        let relays = NostrTransport(code, isHost, sk);
        let link = null;           // guest: whichever one is carrying the game
        let closed = false, goodbye = false, heard = false, onHeard = null;
        const viaDirect = new Set(), viaRelays = new Set();   // host: who came in which way
        // Authentication belongs to one physical connection, never to a PeerJS
        // ID that a different client may obtain after this one disconnects.
        const bindings = new WeakMap(), receiving = new WeakMap(), retired = new WeakSet();
        const routes = new Map();
        let proof = null, directReady;

        // One proof per connection identity, not one signature per game frame.
        // Domain separation prevents reuse in another room or as a Nostr event.
        const proofHash = pid => bip340.sha256(new TextEncoder().encode(JSON.stringify(['netplay-direct-v2', code, pid])));
        function openDirect() {
            directReady = (async () => {
                await direct.open();
                proof = bip340.toHex(await bip340.sign(await proofHash(direct.id), sk));
            })();
            return directReady;
        }
        function directData(pid, packet, conn) {
            if (!conn || retired.has(conn)) return;
            const previous = receiving.get(conn) || Promise.resolve();
            const next = previous.then(async () => {
                if (closed || retired.has(conn) || !packet || typeof packet !== 'object') return;
                if (!packet.auth && typeof packet.v === 'number' && packet.v !== NP.VERSION) {
                    t.h.error && t.h.error('version mismatch — one of you needs to refresh');
                    return;
                }
                const auth = packet.auth;
                const msg = auth ? packet.msg : packet;
                let id = bindings.get(conn);
                if (!id) {
                    // Every protocol 2 direct mode signs; a broker ID alone is
                    // reusable after its owner leaves and proves nothing.
                    if (!auth || !/^[0-9a-f]{64}$/.test(auth.id) || !/^[0-9a-f]{128}$/.test(auth.proof)) return;
                    if (!await bip340.verify(await proofHash(pid), bip340.fromHex(auth.id), bip340.fromHex(auth.proof))) return;
                    id = auth.id;
                    if (closed || retired.has(conn)) return;
                    bindings.set(conn, id);
                    routes.set(id, pid);
                    if (!isHost) t.hostId = id;
                } else if (!auth || auth.id !== id) return;
                if (!isHost && msg && msg.t === 'np:bye' && msg.f === id) goodbye = true;
                if (isHost || link === direct) t.h.data && t.h.data('p:' + id, msg);
            }).catch(() => { });
            receiving.set(conn, next);
        }
        function retire(pid, conn) {
            if (!conn) return;
            retired.add(conn);
            const id = bindings.get(conn);
            if (id && routes.get(id) === pid) routes.delete(id);
        }
        function sendDirect(to, msg) {
            // Both direct modes understand the signed auto wrapper in protocol 2.
            return directReady.then(() => {
                if (closed) return;
                direct.send(to, { auth: { id: t.id, proof }, msg });
            }).catch(() => { });
        }

        Object.defineProperty(t, 'kind', {
            get: () => (isHost
                ? (viaRelays.size ? 'bus' : viaDirect.size ? 'peer' : 'auto')
                : (link ? link.kind : 'auto'))
        });
        const say = msg => { t.h.status && t.h.status(msg); };

        function openHost() {
            direct.h = {
                peer: pid => { viaDirect.add(pid); t.h.peer && t.h.peer('p:' + pid); say('connected directly'); },
                data: directData,
                // Not a goodbye: those arrive as np:bye, and Session notices real
                // silence by itself. This may be a guest on its way back by relay.
                leave: (pid, conn) => { retire(pid, conn); viaDirect.delete(pid); }
            };
            relays.h = {
                peer: pid => { viaRelays.add(pid); t.h.peer && t.h.peer('b:' + pid); say('connected through the public relays'); },
                data: (pid, msg) => { t.h.data && t.h.data('b:' + pid, msg); },
                error: msg => { if (!viaDirect.size) t.h.error && t.h.error(msg); }
            };
            return new Promise((resolve, reject) => {
                const why = [];
                const down = e => { why.push(e.message); if (why.length === 2) reject(new Error(why.join(', and '))); };
                say('opening the lobby...');
                openDirect().then(resolve, down);
                relays.open().then(resolve, down);
            });
        }

        function listenForHost() {
            relays.h = {
                peer: pid => {
                    heard = true;
                    if (onHeard) onHeard();
                    if (link === relays) t.h.peer && t.h.peer('b:' + pid);
                },
                data: (pid, msg) => { if (link === relays) t.h.data && t.h.data('b:' + pid, msg); },
                error: msg => { if (link === relays) t.h.error && t.h.error(msg); }
            };
        }
        // the relays have no way of saying that nobody is there, so ask out loud
        function knock() {
            return new Promise((resolve, reject) => {
                if (heard) return resolve();
                const env = { v: NP.VERSION, t: 'np:knock', d: null, f: t.id, to: '*' };
                relays.send('*', env);
                const again = setInterval(() => relays.send('*', env), 1500);
                const giveUp = setTimeout(() => {
                    clearInterval(again);
                    reject(Object.assign(new Error('nobody answered that code — check it, and ask them to keep the lobby open'), { nobody: true }));
                }, ANSWER_MS);
                onHeard = () => { clearInterval(again); clearTimeout(giveUp); resolve(); };
            });
        }
        function openGuest() {
            direct.h = {
                data: directData,
                leave: (pid, conn) => { retire(pid, conn); fallBack(); }
            };
            listenForHost();
            const listening = relays.open().then(() => true, () => false);
            say('trying a direct connection...');
            return openDirect().then(() => {
                link = direct;
                relays.close();
                say('connected directly');
            }, () => {
                direct.close();
                say('no direct route, trying the public relays...');
                return listening.then(up => {
                    if (!up) throw new Error('could not reach the host directly or through the public relays');
                    return knock();
                }).then(() => {
                    link = relays;
                    say('connected through the public relays');
                });
            });
        }
        // the direct link died with the game still on
        function fallBack() {
            if (closed || goodbye || link !== direct) return;
            link = null;
            say('lost the direct link, moving to the public relays...');
            relays = NostrTransport(code, false, sk);
            listenForHost();
            relays.open().then(() => {
                link = relays;
                // a new hello down the new road tells the host where to send things
                t.h.peer && t.h.peer('relays');
            }, () => { t.h.error && t.h.error('the direct link died and the public relays will not answer'); });
        }

        t.open = async () => {
            t.id = bip340.toHex(await bip340.pubkey(sk));
            return isHost ? openHost() : openGuest();
        };
        // two guests on the relays hear each other; nobody else does
        t.shareRoad = (a, b) => String(a).slice(0, 2) === 'b:' && String(b).slice(0, 2) === 'b:';
        t.send = function (to, msg) {
            if (!isHost) {
                if (link === direct) sendDirect(direct.hostId, msg);
                else if (link === relays) relays.send('*', msg);
                return;
            }
            if (to && to !== '*') {
                if (to.slice(0, 2) === 'b:') relays.send(to.slice(2), msg);
                else {
                    const id = to.replace(/^p:/, '');
                    sendDirect(routes.get(id) || id, msg);
                }
                return;
            }
            viaDirect.forEach(pid => sendDirect(pid, msg));
            // stay audible on the relays for anyone still looking, until a guest
            // has come in directly and there is nobody left to hear it
            if (viaRelays.size || !viaDirect.size) relays.send('*', msg);
        };
        t.close = function () {
            closed = true;
            try { direct.close(); } catch (e) { }
            try { relays.close(); } catch (e) { }
        };
        return t;
    }

    // ---------- relay: your own websocket server ----------
    function RelayTransport(code, isHost) {
        const t = { kind: 'relay', id: randId(), h: {}, code };
        let ws = null;
        t.open = function () {
            return new Promise((resolve, reject) => {
                const url = NP.relayUrl();
                if (!url) return reject(new Error('no relay url set — put one in lobby settings'));
                let settled = false;
                try { ws = new WebSocket(url); } catch (e) { return reject(new Error('that relay url is not valid')); }
                ws.onopen = () => ws.send(JSON.stringify({ k: 'join', room: code, id: t.id, host: !!isHost, v: NP.VERSION }));
                ws.onmessage = (ev) => {
                    let m = null;
                    try { m = JSON.parse(ev.data); } catch (e) { return; }
                    if (m.k === 'joined') {
                        t.hostId = m.hostId || null;
                        if (!settled) { settled = true; resolve(); }
                        (m.peers || []).forEach(id => t.h.peer && t.h.peer(id));
                    } else if (m.k === 'peer') {
                        t.h.peer && t.h.peer(m.id);
                    } else if (m.k === 'bye') {
                        t.h.leave && t.h.leave(m.id);
                    } else if (m.k === 'data') {
                        t.h.data && t.h.data(m.from, m.msg);
                    } else if (m.k === 'err') {
                        if (!settled) { settled = true; reject(new Error(m.msg || 'the relay said no')); }
                        else t.h.error && t.h.error(m.msg || 'relay error');
                    }
                };
                ws.onerror = () => { if (!settled) { settled = true; reject(new Error('could not reach the relay')); } };
                ws.onclose = () => { if (!settled) { settled = true; reject(new Error('the relay closed the connection')); } else t.h.error && t.h.error('the relay dropped'); };
                setTimeout(() => { if (!settled) { settled = true; reject(new Error('the relay never answered')); } }, 12000);
            });
        };
        t.send = function (to, msg) {
            if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify({ k: 'data', to: to || '*', msg })); } catch (e) { } }
        };
        t.close = function () { try { ws && ws.close(); } catch (e) { } };
        return t;
    }

    NP.TRANSPORTS = {
        auto: { make: AutoTransport, label: 'internet (automatic)', note: 'tries a direct connection first, and goes through the public relays if your routers will not allow one. nothing to set up, and your friend does not have to pick the same thing.' },
        bus: { make: NostrTransport, label: 'public relays only', chip: 'through the public relays', note: 'posts the duel through public nostr relays on port 443. slower than a direct connection, but it gets through anything. no server, no signup, encrypted with your invite code.' },
        relay: { make: RelayTransport, label: 'my relay server', note: 'a websocket relay you host yourself. see server/relay.js.' },
        local: { make: LocalTransport, label: 'same browser', note: 'two tabs on this machine. no network at all — good for testing.' },
        // what auto tries first and what the lobby says when it worked. On its
        // own it can only fail in ways auto recovers from, so it is not on offer.
        peer: { make: PeerTransport, label: 'direct connection', hidden: true, note: 'webrtc straight between the two of you.' }
    };

    // ===============================================================
    // SESSION — roster, routing and the little protocol on top
    //
    // The host is authoritative for the roster and, in most games, for
    // the simulation too. Guests always talk to the host; if a message
    // is addressed to a third player the host forwards it. Star
    // topology, one hop, nothing clever.
    // ===============================================================
    function Session(transport, isHost, code, options) {
        const s = this;
        s.connectionOptions = options || {};
        s.partyOnly = !!s.connectionOptions.partyOnly;
        s.transport = transport;
        s.isHost = !!isHost;
        s.code = code;
        s.id = transport ? (transport.id || randId()) : randId();
        s.players = [];             // [{id,name,avatar,ready,host,ping,me}]
        s.gameId = null;
        s.gameOptions = {};         // whatever the host picked, for games that offer a choice
        s.state = 'lobby';          // lobby | playing | closed
        s.alive = true;
        s._handlers = {};
        s._pingAt = {};

        const me = NP.profile();
        s.me = { id: s.id, name: me.name, avatar: me.avatar, ready: false, host: s.isHost, ping: 0, me: true };
        s.players = [s.me];

        if (transport) {
            transport.h = {
                peer: (pid) => s._onPeer(pid),
                data: (pid, msg) => s._onData(pid, msg),
                leave: (pid) => s._onLeave(pid),
                error: (msg) => s.emit('net:error', msg),
                status: (msg) => s.emit('net:status', msg)
            };
        }
    }

    Session.prototype.on = function (type, fn) {
        (this._handlers[type] = this._handlers[type] || []).push(fn);
        return () => this.off(type, fn);
    };
    Session.prototype.off = function (type, fn) {
        const a = this._handlers[type];
        if (!a) return;
        const i = a.indexOf(fn);
        if (i >= 0) a.splice(i, 1);
    };
    Session.prototype.emit = function (type, data, from) {
        (this._handlers[type] || []).slice().forEach(fn => {
            try { fn(data, from); } catch (e) { console.warn('[netplay] handler for', type, 'threw', e); }
        });
    };
    // games use this one: send(type, payload) reaches everybody else
    Session.prototype.send = function (type, data, to) {
        if (!this.transport || !this.alive) return;
        // a goodbye of our own: a roster without us after it is no reason to knock again
        if (type === 'np:bye') this.saidBye = true;
        const env = { v: NP.VERSION, t: type, d: data, f: this.id, to: to || '*' };
        if (this.connectionOptions.matchId) env.matchId = this.connectionOptions.matchId;
        if (this.isHost) this.transport.send(to && to !== '*' ? this._peerFor(to) : '*', env);
        else this.transport.send(this.transport.hostId, env);
    };
    Session.prototype.sendToHost = function (type, data) {
        const host = this.players.find(p => p.host);
        this.send(type, data, host ? host.id : undefined);
    };
    // did the peer `to` already hear what `from` said, without the host's help?
    // on one shared bus, yes; a transport that mixes roads says per pair
    Session.prototype._heard = function (from, to) {
        const t = this.transport;
        if (t && typeof t.shareRoad === 'function') return t.shareRoad(from, to);
        return !!t && t.kind === 'bus';
    };
    // player ids and transport peer ids are the same thing everywhere
    // except peerjs, where the host addresses guests by connection id
    Session.prototype._peerFor = function (playerId) {
        const p = this.players.find(x => x.id === playerId);
        return (p && p.peerId) || playerId;
    };

    Session.prototype._onPeer = function (pid) {
        if (this.isHost) {
            // a stranger appeared; wait for their hello before seating them
            this.emit('net:status', 'someone is joining...');
        } else {
            this.emit('net:status', 'connected — saying hello');
        }
        this.announceProfile();
    };
    Session.prototype._onLeave = function (pid) {
        const p = this.players.find(x => x.peerId === pid || x.id === pid);
        if (!p) return;
        this.players = this.players.filter(x => x !== p);
        this.emit('player-leave', p);
        if (this.isHost) this.broadcastRoster();
        else if (p.host) { this.emit('net:down', 'the host disappeared'); }
        this.emit('roster', this.players);
    };
    // what only the host says. A guest saying one of these is a bug or a forgery,
    // and on the relays anybody holding the code can post into the room
    const HOST_ONLY = { 'np:roster': 1, 'np:start': 1, 'np:game': 1, 'np:opts': 1, 'np:ping': 1, 'np:full': 1 };
    Session.prototype._onData = function (pid, env) {
        if (!env || typeof env !== 'object' || typeof env.t !== 'string' || typeof env.f !== 'string') return;
        // Party match channels never consume gameplay from another generation.
        if (this.connectionOptions.matchId && !env.t.startsWith('np:') && env.matchId !== this.connectionOptions.matchId) return;
        // Auto exposes the verified logical identity, prefixed only for routing.
        // A host may forward a guest's envelope; no other speaker may claim it.
        const speaker = this.transport && this.transport.shareRoad ? String(pid).replace(/^[pb]:/, '') : pid;
        const forwarded = !this.isHost && this.hostId && speaker === this.hostId;
        if (env.f !== speaker && !forwarded) return;
        // Match guests trust admission-derived host rosters, never stranger hellos.
        if (this.connectionOptions.matchId && !this.isHost) {
            const host = this.hostId || this.connectionOptions.expectedHostId;
            if (env.f !== host && (env.t === 'np:hello' || !this.players.some(p => p.id === env.f))) return;
        }
        if (this.connectionOptions.matchId && this.isHost && env.v !== NP.VERSION && !this.players.some(p => p.id === env.f)) return;
        // Version feedback grants no authority and changes no room/liveness state.
        if (env.v !== NP.VERSION) {
            this.emit('net:error', 'version mismatch — one of you needs to refresh');
            return;
        }
        if (HOST_ONLY[env.t]) {
            // the host takes none of these, and passes none of them on
            if (this.isHost) return;
            // a guest learns who the host is from the first roster that seats it,
            // which the host signs as itself, and after that hears these from it only
            const expectedFullHost = env.t === 'np:full' && (this.connectionOptions.expectedHostId || this.transport.hostId);
            if (!this.hostId && expectedFullHost) {
                if (speaker !== expectedFullHost || env.f !== expectedFullHost) return;
            } else if (!this.hostId) {
                const list = env.t === 'np:roster' && Array.isArray(env.d) ? env.d : null;
                const host = list && list.find(p => p && p.host);
                if (!host || host.id !== speaker || env.f !== speaker || !list.some(p => p && p.id === this.id)) return;
                // A direct connection also anchors the first roster to that peer.
                if (this.transport.hostId && this.transport.hostId !== speaker) return;
                if (this.connectionOptions.expectedHostId && this.connectionOptions.expectedHostId !== speaker) return;
                this.hostId = speaker;
            } else if (speaker !== this.hostId || env.f !== this.hostId) return;
        }
        // Admission-gated matches do not route or execute traffic from unseated senders.
        if (this.isHost && this.connectionOptions.admit && env.t !== 'np:hello' && !this.players.some(p => p.id === env.f)) return;
        // Only authenticated, authorized traffic keeps a player alive.
        this.lastRx = Date.now();
        if (this._downSent) {
            this._downSent = false;
            this.emit('net:up');
            // the host may have let us go in that silence, and the roster that
            // said so went missing with the rest: a hello puts us back if so
            if (!this.saidBye) this.announceProfile();
        }
        const seen = this.players.find(p => p.id === env.f);
        if (seen) seen.seen = this.lastRx;
        // host is the switchboard: anything not addressed to it moves on, to
        // whoever could not have heard it already. Everyone on the relays
        // hears everything said there; a guest on a direct link hears only
        // the host, and an auto host can have guests on both roads at once.
        if (this.isHost && env.to && env.to !== '*' && env.to !== this.id) {
            const to = this._peerFor(env.to);
            if (!this._heard(pid, to)) this.transport.send(to, env);
            return;
        }
        if (this.isHost && env.to === '*' && env.f !== this.id) {
            // fan a guest broadcast out to the other guests
            this.players.forEach(p => {
                if (p.id === env.f || p.id === this.id) return;
                const to = this._peerFor(p.id);
                if (!this._heard(pid, to)) this.transport.send(to, env);
            });
        }
        const from = this.players.find(p => p.id === env.f) || { id: env.f, name: 'someone' };
        switch (env.t) {
            case 'np:hello': return this._onHello(pid, env);
            case 'np:roster': return this._onRoster(env.d);
            case 'np:chat': {
                this.emit('chat', { from: from.name, text: String(env.d && env.d.text || '').slice(0, 200), id: env.f });
                return;
            }
            case 'np:ready': {
                const p = this.players.find(x => x.id === env.f);
                if (p) p.ready = !!(env.d && env.d.ready);
                if (this.isHost) this.broadcastRoster();
                this.emit('roster', this.players);
                return;
            }
            case 'np:game': {
                this.gameId = env.d && env.d.gameId;
                this.emit('game-pick', this.gameId);
                return;
            }
            case 'np:opts': {
                this.gameOptions = (env.d && typeof env.d === 'object') ? env.d : {};
                this.emit('options', this.gameOptions);
                return;
            }
            case 'np:team': {
                const p = this.players.find(x => x.id === env.f);
                if (p && this.isHost) { p.team = env.d && env.d.team === 1 ? 1 : 0; this.broadcastRoster(); this.emit('roster', this.players); }
                return;
            }
            case 'np:start': return this._onStart(env.d);
            case 'np:ping': { this.send('np:pong', { t: env.d && env.d.t }, env.f); return; }
            case 'np:pong': {
                const p = this.players.find(x => x.id === env.f);
                if (p && env.d && env.d.t) p.ping = Math.max(1, Math.round(performance.now() - env.d.t));
                this.emit('roster', this.players);
                return;
            }
            case 'np:full': {
                this.emit('net:error', (env.d && env.d.reason) || 'that lobby is full');
                return;
            }
            case 'np:bye': {
                // the host takes a goodbye only from the road that player came in on
                const p = this.players.find(x => x.id === env.f);
                if (this.isHost && p && p.peerId && p.peerId !== pid) return;
                return this._onLeave(env.f);
            }
            default:
                this.emit(env.t, env.d, from);
        }
    };
    Session.prototype._onHello = function (pid, env) {
        const prof = env.d || {};
        const gate = this.connectionOptions.admit;
        if (this.isHost && gate && !this.players.some(p => p.id === env.f)) {
            this._admitting = this._admitting || new Set();
            if (this._admitting.has(env.f)) return;
            this._admitting.add(env.f);
            Promise.resolve(gate(env.f, prof.admission)).then(ok => {
                if (!ok || !this.alive) return;
                const admit = this.connectionOptions.admit;
                this.connectionOptions.admit = null;
                this._onHello(pid, env);
                this.connectionOptions.admit = admit;
            }).catch(() => {}).finally(() => this._admitting.delete(env.f));
            return;
        }
        let p = this.players.find(x => x.id === env.f);
        if (!p) {
            p = { id: env.f, name: String(prof.name || 'wizard').slice(0, 16), avatar: prof.avatar || null, ready: false, host: false, ping: 0 };
            this.players.push(p);
            this.emit('player-join', p);
            beep('ding');
        } else {
            p.name = String(prof.name || p.name).slice(0, 16);
            p.avatar = prof.avatar || p.avatar;
        }
        p.peerId = pid;
        if (this.isHost) {
            const cap = this.partyOnly ? 32 : (NP.byId(this.gameId) || {}).max || 8;
            if (this.players.length > cap) {
                this.send('np:full', { reason: 'lobby is full' }, p.id);
                this.players = this.players.filter(x => x !== p);
            }
            this.broadcastRoster();
            if (this.gameId) this.send('np:game', { gameId: this.gameId });
            this.send('np:opts', this.gameOptions);
        }
        this.emit('roster', this.players);
    };
    Session.prototype._onRoster = function (list) {
        if (!Array.isArray(list)) return;
        const mine = this.id;
        this.players = list.map(p => Object.assign({}, p, { me: p.id === mine }));
        this.me = this.players.find(p => p.me) || this.me;
        if (this.players.some(p => p.me)) this.seated = true;
        else if (this.seated && this.alive && !this.saidBye) {
            // the host let us go (its silence watch, a tab busy too long) and we
            // are still here: not seated any more, so knock again until we are
            this.seated = false;
            this.announceProfile();
            this._knock();
        }
        this.emit('roster', this.players);
    };
    // a hello can fall between two relays, so a guest keeps knocking until seated
    Session.prototype._knock = function () {
        if (this.isHost || this._knocking) return;
        this._knocking = setInterval(() => {
            if (!this.alive || this.seated || this.saidBye) { clearInterval(this._knocking); this._knocking = null; }
            else this.announceProfile();
        }, 1500);
    };
    Session.prototype._onStart = function (d) {
        if (this.partyOnly || !this.alive || !d || !d.gameId) return;
        if (this.connectionOptions.matchId && d.matchId !== this.connectionOptions.matchId) return;
        this.gameId = d.gameId;
        this.state = 'playing';
        this.emit('start', d);
        NP.launch(this, d);
    };

    Session.prototype.announceProfile = function () {
        const prof = NP.profile();
        this.me.name = prof.name;
        this.me.avatar = prof.avatar;
        this.send('np:hello', { name: prof.name, avatar: prof.avatar, admission: this.connectionOptions.admission });
        if (this.isHost) this.broadcastRoster();
        this.emit('roster', this.players);
    };
    Session.prototype.broadcastRoster = function () {
        if (!this.isHost) return;
        const list = this.players.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, ready: p.ready, host: !!p.host, ping: p.ping || 0, team: p.team }));
        this.send('np:roster', list);
    };
    Session.prototype.chat = function (text) {
        text = String(text || '').trim().slice(0, 200);
        if (!text) return;
        this.send('np:chat', { text });
        this.emit('chat', { from: this.me.name, text, id: this.id, mine: true });
    };
    Session.prototype.setReady = function (v) {
        this.me.ready = !!v;
        this.send('np:ready', { ready: this.me.ready });
        if (this.isHost) this.broadcastRoster();
        this.emit('roster', this.players);
    };
    Session.prototype.pickGame = function (gameId) {
        if (!this.isHost) return;
        this.gameId = gameId;
        this.send('np:game', { gameId });
        this.emit('game-pick', gameId);
    };
    // the host's choice of map and the like, which every guest hears
    Session.prototype.setOption = function (key, value) {
        if (!this.isHost) return;
        this.gameOptions = Object.assign({}, this.gameOptions, { [key]: value });
        this.send('np:opts', this.gameOptions);
        this.emit('options', this.gameOptions);
    };
    // which side somebody is on, until they say otherwise: every other seat
    Session.prototype.teamOf = function (p) {
        if (p.team === 0 || p.team === 1) return p.team;
        return Math.max(0, this.players.indexOf(p)) % 2;
    };
    Session.prototype.setTeam = function (team) {
        this.me.team = team === 1 ? 1 : 0;
        if (this.isHost) this.broadcastRoster();
        else this.send('np:team', { team: this.me.team }, (this.players.find(p => p.host) || {}).id);
        this.emit('roster', this.players);
    };
    Session.prototype.startGame = function () {
        if (!this.isHost) return;
        const g = NP.byId(this.gameId);
        if (!g) return;
        const problem = g.startProblem && g.startProblem(this);
        if (problem) { this.emit('net:error', problem); toast('netplay', problem); return; }
        const slots = this.players.map(p => p.id);
        if (this.partyOnly) return;
        const d = { gameId: this.gameId, seed: Math.floor(Math.random() * 1e9), slots, at: Date.now() };
        if (this.connectionOptions.matchId) d.matchId = this.connectionOptions.matchId;
        if (g.options) d.options = this.gameOptions;
        if (g.teams) { d.teams = {}; this.players.forEach(p => { d.teams[p.id] = this.teamOf(p); }); }
        this.send('np:start', d);
        this._onStart(d);
    };
    Session.prototype.opponent = function () {
        return this.players.find(p => !p.me) || null;
    };
    Session.prototype.player = function (id) {
        return this.players.find(p => p.id === id) || null;
    };
    Session.prototype.leave = function () {
        if (!this.alive) return;
        // the goodbye goes before the door shuts: send() says nothing once
        // the session is no longer alive, and the transport's close() still
        // flushes the batch it lands in
        try { this.send('np:bye', {}); } catch (e) { }
        this.alive = false;
        this.state = 'closed';
        setTimeout(() => { try { this.transport && this.transport.close(); } catch (e) { } }, 60);
        if (NP.current === this) NP.current = null;
        this.emit('closed');
    };
    // The host pings everybody every couple of seconds. That gives the
    // lobby a latency number instead of vibes, and — more importantly —
    // it is how anyone notices a player who did not say goodbye. Closing
    // a tab sends nothing at all on some transports, so silence has to be
    // the signal.
    const SILENCE_MS = 6000;
    Session.prototype.startPings = function () {
        if (this._pingTimer) return;
        this.lastRx = Date.now();
        this.players.forEach(p => { p.seen = Date.now(); });
        this._pingTimer = setInterval(() => {
            if (!this.alive) { clearInterval(this._pingTimer); this._pingTimer = null; return; }
            const now = Date.now();
            if (this.isHost) {
                this.send('np:ping', { t: performance.now() });
                this.players.slice().forEach(p => {
                    if (p.me || !p.seen) return;
                    if (now - p.seen > SILENCE_MS) {
                        this.players = this.players.filter(x => x !== p);
                        this.emit('player-leave', p);
                        this.emit('roster', this.players);
                        this.broadcastRoster();
                    }
                });
            } else if (this.lastRx && now - this.lastRx > SILENCE_MS && !this._downSent) {
                this._downSent = true;
                this.emit('net:down', 'the host went quiet');
            }
        }, 2000);
    };

    NP.Session = Session;

    // ---------------------------------------------------------------
    // solo session — the same object shape with nobody on the other
    // end, so a game's netplay code path is also its practice mode.
    // ---------------------------------------------------------------
    NP.soloSession = function (gameId) {
        const s = new Session(null, true, 'SOLO');
        s.solo = true;
        s.gameId = gameId;
        s.state = 'playing';
        s.send = function () { };
        s.leave = function () { s.alive = false; s.state = 'closed'; s.emit('closed'); };
        return s;
    };

    // ===============================================================
    // GAME CATALOG
    //
    // Static so the lobby can list games before their code is loaded;
    // each game calls NP.registerGame() when its script arrives.
    // Optional `page` names a standalone page that runs its own lobby
    // (e.g. 'bridge3d/'): the desktop lobby window skips those in its
    // pickers, while NP.inviteLink() and NP.byId() still know them.
    // ===============================================================
    NP.CATALOG = [
        {
            id: 'wizardz',
            name: 'wizardz 98',
            icon: 'auto_fix_high',
            min: 2, max: 8,
            blurb: 'a low poly shooter: draw sigils to load your staff, then go and hit somebody. up to 4 v 4, and bots fill the seats',
            teams: true,
            loadouts: true,
            seats: o => 2 * (Number(o.mode) || 1),   // what the open lobby list counts as full
            options: [
                { key: 'mode', label: 'teams', values: [['1', '1 v 1'], ['2', '2 v 2'], ['3', '3 v 3'], ['4', '4 v 4']] },
                { key: 'map', label: 'map', values: [['temple', 'the temple'], ['bin', 'the recycle bin'], ['defrag', 'defrag'], ['wire', 'the long wire'], ['mines', 'minesweeper']] }
            ],
            scripts: ['games/wizardz/wizardz-data.js', 'games/wizardz/wizardz-sigil.js', 'games/ps1/ps1-world.js', 'games/wizardz/wizardz-sim.js', 'games/ps1/ps1-gl.js', 'games/ps1/ps1-audio.js', 'games/wizardz/wizardz-gl.js', 'games/wizardz/wizardz-audio.js', 'games/wizardz/wizardz.js']
        },
        {
            id: 'dungeonz',
            name: 'dungeonz 98',
            icon: 'bug_report',
            min: 2, max: 4,
            blurb: 'a co-op raid for four: rooms of minions, shrines, cards, a boss at the end. bots take the empty seats',
            options: [
                { key: 'dungeon', label: 'dungeon', values: [['bin', 'the recycle bin (easy)'], ['registry', 'the registry (normal)'], ['bsod', 'the blue screen (hard)']] }
            ],
            scripts: ['games/wizardz/wizardz-data.js', 'games/wizardz/wizardz-sigil.js', 'games/ps1/ps1-world.js', 'games/ps1/ps1-gl.js', 'games/ps1/ps1-audio.js', 'games/dungeonz/dungeonz-data.js', 'games/dungeonz/dungeonz-sim.js', 'games/dungeonz/dungeonz-gl.js', 'games/dungeonz/dungeonz-audio.js', 'games/dungeonz/dungeonz.js']
        },
        {
            id: 'ageoftroll',
            name: 'age of troll',
            icon: 'castle',
            min: 2, max: 2,
            blurb: 'march an army of trolls through five ages at somebody\'s wall',
            scripts: ['games/age-of-troll/age-of-troll-data.js', 'games/age-of-troll/age-of-troll-sim.js', 'games/age-of-troll/age-of-troll.js']
        },
        {
            id: 'trollproblem',
            name: 'sir, we have a troll problem',
            icon: 'castle',
            min: 2, max: 4,
            blurb: 'tower defense for up to four: one road, one set of lives, your own money and your own towers',
            options: [
                { key: 'map', label: 'map', values: [['outskirts', 'the desktop'], ['bridge', 'the taskbar'], ['woods', 'my documents'], ['gates', 'the registry'], ['throne', 'the comment section']] }
            ],
            scripts: ['games/troll-problem/troll-problem-data.js', 'games/troll-problem/troll-problem-sim.js', 'games/troll-problem/troll-problem.js']
        },
        {
            id: 'trailz',
            name: 'trailz 98',
            icon: 'bolt',
            min: 2, max: 8,
            blurb: 'light cycles for up to eight: turn at right angles, leave a wall, touch none. bots ride the empty seats',
            seats: o => Math.max(2, Math.min(8, Number(o.cycles) || 4)),   // what the open lobby list counts as full
            options: [
                { key: 'cycles', label: 'cycles', values: [['4', '4 cycles'], ['2', '2 cycles, a duel'], ['6', '6 cycles'], ['8', '8 cycles']] },
                { key: 'bots', label: 'bots', values: [['normal', 'normal'], ['easy', 'easy'], ['hard', 'hard']] },
                { key: 'arena', label: 'arena', values: [['medium', 'medium'], ['small', 'small'], ['large', 'large']] },
                { key: 'rounds', label: 'rounds', values: [['5', '5 rounds'], ['3', '3 rounds'], ['9', '9 rounds']] }
            ],
            scripts: ['games/trailz/trailz-data.js', 'games/trailz/trailz-sim.js', 'games/trailz/trailz-gl.js', 'games/trailz/trailz.js']
        },
        {
            id: 'blastz',
            name: 'blastz 98',
            icon: 'celebration',
            min: 2, max: 4,
            blurb: 'push everybody off the map with guns: no health, just knockback, lives and falling crates. bots fill the empty seats',
            seats: o => Math.max(2, Math.min(4, Number(o.count) || 4)),   // what the open lobby list counts as full
            options: [
                { key: 'count', label: 'fighters', values: [['4', '4 fighters'], ['2', '2 fighters, a duel'], ['3', '3 fighters']] },
                { key: 'mode', label: 'mode', values: [['ffa', 'free for all'], ['teams', 'two teams']] },
                { key: 'lives', label: 'lives', values: [['5', '5 lives'], ['3', '3 lives'], ['10', '10 lives']] },
                { key: 'map', label: 'map', values: [['start', 'the start menu'], ['board', 'the motherboard'], ['tower', 'dial-up tower'], ['mines', 'the minefield']] }
            ],
            scripts: ['games/rift-rumble/rift-data.js', 'games/rift-rumble/rift-animation.js', 'games/rift-rumble/rift-art.js', 'games/blastz/blastz-data.js', 'games/blastz/blastz-sim.js', 'games/blastz/blastz-room.js', 'games/blastz/blastz-render.js', 'games/blastz/blastz.js']
        },
        {
            id: 'tankz',
            name: 'tankz 98',
            icon: 'rocket_launch',
            min: 2, max: 6,
            blurb: 'tanks in a maze for up to six: shells bounce off the walls, yours too. files on the floor are weapons, bots take the empty seats, and you all meet in a room between matches',
            seats: () => 6,   // the open lobby list counts people; bots only fill what is left
            options: [
                { key: 'points', label: 'first to', values: [['5', '5 points'], ['3', '3 points'], ['10', '10 points']] },
                { key: 'size', label: 'maze', values: [['medium', 'medium'], ['small', 'small'], ['large', 'large']] },
                { key: 'bots', label: 'bots', values: [['1', '1 bot'], ['0', 'no bots'], ['2', '2 bots'], ['3', '3 bots']] },
                { key: 'level', label: 'how good', values: [['normal', 'normal'], ['easy', 'easy'], ['hard', 'hard']] }
            ],
            scripts: ['games/tankz/tankz-data.js', 'games/tankz/tankz-sim.js', 'games/tankz/tankz-room.js', 'games/tankz/tankz.js']
        },
        {
            id: 'riftrumble', name: 'Brawlz 98', icon: 'sports_esports',
            min: 2, max: 4, teams: true,
            blurb: 'a 2D pixel platform fighter: double jumps, big knockouts, online 1v1 and 2v2. everyone picks a fighter together, bots fill empty seats',
            seats: o => o.mode === '2' ? 4 : 2,
            options: [
                { key: 'mode', label: 'teams', values: [['1', '1 v 1'], ['2', '2 v 2']] },
                { key: 'arena', label: 'arena', values: [['sky', 'The Taskbar'], ['moon', 'Recycle Rift'], ['sunset', 'Blue Screen']] }
            ],
            scripts: ['games/rift-rumble/rift-data.js', 'games/rift-rumble/rift-sim.js', 'games/rift-rumble/rift-room.js', 'games/rift-rumble/rift-animation.js', 'games/rift-rumble/rift-art.js', 'games/rift-rumble/rift-fighters.js', 'games/rift-rumble/rift-stages.js', 'games/rift-rumble/rift-render.js', 'games/rift-rumble/rift-menu.js', 'games/rift-rumble/rift.js']
        },
        {
            id: 'okey',
            name: 'okey 98',
            icon: 'calculate',
            min: 2, max: 4,
            blurb: 'turkish rummy with tiles for four: draw, discard, make your sets and finish with the okey. classic or 101, bots fill the empty seats',
            options: [
                { key: 'mode', label: 'rules', values: [['classic', 'classic okey'], ['101', 'okey 101']] }
            ],
            scripts: ['games/okey/okey-sim.js', 'games/okey/okey.js']
        },
        {
            id: 'kartz',
            name: 'kartz 98',
            icon: 'style',
            min: 2, max: 4,
            blurb: 'the card table: batak, king and pisti for up to four. bid, take tricks, sweep the pile, and bots fill the empty seats',
            options: [
                { key: 'game', label: 'game', values: [['batak', 'batak'], ['king', 'king'], ['pisti', 'pisti']] }
            ],
            scripts: ['games/kartz/kartz-sim.js', 'games/kartz/kartz.js']
        },
        {
            id: 'tavla',
            name: 'tavla 98',
            icon: 'casino',
            min: 2, max: 2,
            blurb: 'backgammon the way the coffee house plays it: roll, move, hit and bear off. one on one online or against a bot',
            options: [
                { key: 'points', label: 'match', values: [['5', 'first to 5'], ['3', 'first to 3'], ['1', 'one game']] }
            ],
            scripts: ['games/tavla/tavla-sim.js', 'games/tavla/tavla.js']
        },
        {
            id: 'lavatide',
            name: 'lava & tide 98',
            icon: 'castle',
            min: 2, max: 2,
            blurb: 'a two player co-op puzzle platformer: lava walks through fire, tide walks through water, and neither of you leaves without the other',
            options: [
                { key: 'level', label: 'start at', values: [['1', 'level 1'], ['4', 'level 4'], ['7', 'level 7']] }
            ],
            scripts: ['games/lava-tide/lavatide-sim.js', 'games/lava-tide/lavatide.js']
        },
        {
            id: 'popz',
            name: 'popz 98',
            icon: 'celebration',
            min: 1, max: 2,
            blurb: 'shoot a rope up at the bouncing bubbles and split them until nothing is left. alone or two players together',
            options: [
                { key: 'level', label: 'start at', values: [['1', 'level 1'], ['5', 'level 5'], ['10', 'level 10']] }
            ],
            scripts: ['games/popz/popz-sim.js', 'games/popz/popz.js']
        },
        {
            id: 'battleship',
            name: 'battleship 98',
            icon: 'explore',
            min: 2, max: 2,
            blurb: 'hide five ships, fire one shot a turn, sink theirs first. one on one, and the fleets are checked at the end so nobody can lie',
            scripts: ['games/battleship/battleship-sim.js', 'games/battleship/battleship.js']
        },
        {
            id: 'hearts',
            name: 'hearts 98',
            icon: 'favorite',
            min: 1, max: 4,
            blurb: 'the windows 98 card game: pass three, duck the queen of spades, or shoot the moon. four seats, bots fill the empty ones',
            options: [
                { key: 'to', label: 'play to', values: [['100', '100 points'], ['50', '50 points']] }
            ],
            scripts: ['games/hearts/hearts-sim.js', 'games/hearts/hearts.js']
        },
        {
            id: 'bombz',
            name: 'bombz 98',
            icon: 'bug_report',
            min: 1, max: 4,
            blurb: 'four wind-up beetles on a watchmaker\'s bench: drop brass bombs, blast spools and friends, grab sparks and springs. last beetle standing wins the round',
            options: [
                { key: 'rounds', label: 'first to', values: [['3', '3 wins'], ['5', '5 wins']] }
            ],
            scripts: ['games/bombz/bombz-sim.js', 'games/bombz/bombz.js']
        },
        {
            id: 'lobz',
            name: 'lobz 98',
            icon: 'public',
            min: 1, max: 4,
            blurb: 'turn-based artillery on a hill you can blow apart: angle, power, wind, and a few silly shells',
            options: [
                { key: 'map', label: 'terrain', values: [['hills', 'rolling hills'], ['islands', 'islands'], ['canyon', 'canyon']] }
            ],
            scripts: ['games/lobz/lobz-sim.js', 'games/lobz/lobz.js']
        },
        {
            id: 'arrowz',
            name: 'arrowz 98',
            icon: 'emoji_events',
            min: 1, max: 2,
            blurb: 'two hooded rangers on two floating islands, one arrow each turn. pull back, watch the leaves, aim for the hood',
            scripts: ['games/arrowz/arrowz-sim.js', 'games/arrowz/arrowz.js']
        },
        {
            id: 'poker',
            name: 'poker 98',
            icon: 'style',
            min: 1, max: 6,
            blurb: 'no-limit hold\'em in the night lounge of an old bosphorus ferry. an old ferry captain, a 1998 desktop, a polite egg-headed patron and a goofy card sharp take the empty seats',
            options: [
                { key: 'table', label: 'table', values: [['cash', 'cash table, blinds 5/10'], ['high', 'high stakes, blinds 25/50'], ['tourney', 'tournament, rising blinds']] }
            ],
            scripts: ['games/casino/casino-crew.js', 'games/casino/casino-ui.js', 'games/poker/poker-sim.js', 'games/poker/poker.js']
        },
        {
            id: 'twentyone',
            name: '21 98',
            icon: 'style',
            min: 1, max: 5,
            blurb: 'twenty-one against a brass automaton in the same ferry lounge. everyone plays the house; the regulars play the spots nobody takes',
            options: [
                { key: 'decks', label: 'the shoe', values: [['6', '6 decks'], ['2', '2 decks'], ['8', '8 decks']] }
            ],
            scripts: ['games/casino/casino-crew.js', 'games/casino/casino-ui.js', 'games/twentyone/twentyone-sim.js', 'games/twentyone/twentyone.js']
        },
        {
            id: 'bridge3d',
            name: 'bridge3d',
            icon: 'explore',
            min: 1, max: 6,
            blurb: 'up to six ships\' bridges in one exercise: a strait, the suez canal, the mediterranean or the imazu cases',
            page: 'bridge3d/',
            options: [
                { key: 'area', label: 'area', values: [['istanbul', 'istanbul strait'], ['canakkale', 'çanakkale strait'], ['izmit', 'gulf of izmit'], ['gibraltar', 'strait of gibraltar'], ['dover', 'dover strait'], ['singapore', 'singapore strait'], ['zhoushan', 'zhoushan fishing grounds'], ['suez', 'suez canal'], ['med', 'mediterranean sea'], ['imazu', 'open sea: imazu cases']] }
            ],
            scripts: []
        }
    ];
    const lobbyCatalog = () => NP.CATALOG.filter(g => !g.page);
    NP.games = {};
    NP.registerGame = function (g) {
        if (!g || !g.id || typeof g.start !== 'function') return;
        NP.games[g.id] = g;
    };
    NP.byId = function (id) { return NP.CATALOG.find(g => g.id === id) || null; };
    NP.loadGame = function (id) {
        const entry = NP.byId(id);
        if (!entry) return Promise.reject(new Error('no such game'));
        if (NP.games[id]) return Promise.resolve(NP.games[id]);
        // sequential on purpose: engines read their data file at definition time
        return entry.scripts.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve())
            .then(() => {
                if (!NP.games[id]) throw new Error(entry.name + ' did not register itself');
                return NP.games[id];
            });
    };
    // the open lobby list and quick match, which only the lobby window needs
    NP.loadLobbies = function () {
        if (NP.Lobbies) return Promise.resolve(NP.Lobbies);
        return loadScript('games/lobbies.js').then(() => {
            if (!NP.Lobbies) throw new Error('the open lobby list did not load');
            return NP.Lobbies;
        });
    };
    NP.launch = function (session, opts) {
        const id = opts.gameId;
        NP.loadGame(id).then(g => {
            if (!session.alive) return;
            if (session.connectionOptions.matchId) NP.current = session;
            if (NP.lobbyWin) { try { NP.lobbyWin.close(); } catch (e) { } NP.lobbyWin = null; }
            g.start(session, opts);
        }).catch(err => {
            toast('netplay', 'could not start: ' + err.message);
            session.emit('net:error', err.message);
        });
    };

    // ===============================================================
    // CONNECT
    // ===============================================================
    // the lobby is told what is happening while it happens, since a guest can
    // spend seven seconds finding out that there is no direct route
    // Offline, every way through but two tabs of one browser is a wait that
    // ends in a network error. Say so before the wait.
    NP.OFFLINE = 'you are offline bradar. online play needs the internet; the bots and the two-tab local mode still work';
    function opening(t, onStatus) {
        t.h = { status: onStatus };
        if (t.kind !== 'local' && typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.reject(new Error(NP.OFFLINE));
        return t.open().catch(err => {
            try { t.close(); } catch (e) { }
            throw err;
        });
    }
    NP.host = function (mode, gameId, code, onStatus, options) {
        code = code || makeCode(5);
        const spec = NP.TRANSPORTS[mode] || NP.TRANSPORTS.auto;
        const t = spec.make(code, true);
        return opening(t, onStatus).then(() => {
            const s = new Session(t, true, code, options);
            s.mode = NP.TRANSPORTS[mode] ? mode : 'auto';
            s.id = t.id || s.id;
            s.me.id = s.id;
            s.me.host = true;
            s.gameId = gameId || (lobbyCatalog()[0] || NP.CATALOG[0]).id;
            s.startPings();
            if (!s.connectionOptions.background) NP.current = s;
            return s;
        });
    };
    NP.join = function (mode, code, onStatus, options) {
        code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
        if (code.length < 4) return Promise.reject(new Error('that code looks wrong'));
        const spec = NP.TRANSPORTS[mode] || NP.TRANSPORTS.auto;
        const t = spec.make(code, false);
        // the site keeps a daily number of how joins go (js/fun.js). A party that
        // reconnects by itself in the background is not somebody joining a game.
        const count = how => {
            if (spec === NP.TRANSPORTS.auto && !(options && options.background) && typeof countPlay === 'function') countPlay('netplay', how);
        };
        return opening(t, onStatus).catch(err => {
            if (err.message !== NP.OFFLINE) count(err.nobody ? 'nobody' : 'failed');
            throw err;
        }).then(() => {
            count(t.kind === 'bus' ? 'relay' : 'direct');
            const s = new Session(t, false, code, options);
            s.id = t.id || s.id;
            s.me.id = s.id;
            s.startPings();          // the guest side only watches for silence
            if (!s.connectionOptions.background) NP.current = s;
            setTimeout(() => s.announceProfile(), 30);
            s._knock();
            return s;
        });
    };

    // A page per game (join/<id>/), so a link pasted in a chat previews as that
    // game rather than as the whole site. It hands ?lobby= on to the desktop,
    // which still takes the bare ?lobby= of links made before it existed.
    NP.inviteLink = function (code, gameId) {
        const base = NP.BASE || location.origin + location.pathname.replace(/index\.html?$/, '');
        return base + (NP.byId(gameId) ? 'join/' + gameId + '/' : '') + '?lobby=' + code;
    };

    // ===============================================================
    // LOBBY WINDOW
    // ===============================================================
    NP.openLobby = function (opts) {
        opts = opts || {};
        if (typeof createAppWindow !== 'function') return;
        const { body, win, close } = createAppWindow('multiplayer lobby', { icon: 'group', width: 560 });
        body.classList.add('np-body');
        NP.lobbyWin = { close: () => close(), win, body };

        let session = NP.current && NP.current.alive && NP.current.state === 'lobby' ? NP.current : null;
        let mode = localStorage.getItem('mrhakan98-netplay-mode') || 'auto';
        // an invite is for the internet whatever this browser was last used for,
        // and auto can reach a host on any of the internet modes
        if (!NP.TRANSPORTS[mode] || NP.TRANSPORTS[mode].hidden || opts.joinCode) mode = 'auto';
        const defaultGameId = (lobbyCatalog()[0] || NP.CATALOG[0]).id;
        let gameId = opts.gameId || (session && session.gameId) || defaultGameId;
        if (!lobbyCatalog().some(g => g.id === gameId)) gameId = defaultGameId;
        let busy = false;
        const unsubs = [];
        // the open lobby list on the first screen, and a quick match lobby
        // keeping an eye out for an older one to move into
        let listUI = null, quickStop = null;
        const stopList = () => { if (listUI) { listUI.stop(); listUI = null; } };

        win._cleanup = () => {
            unsubs.forEach(u => { try { u(); } catch (e) { } });
            stopList();
            if (quickStop) quickStop();
            NP.lobbyWin = null;
            // leaving the window while still in the lobby means leaving the lobby
            if (session && session.alive && session.state === 'lobby') session.leave();
        };

        const say = msg => {
            const st = body.querySelector('#np-status');
            if (st) st.textContent = msg;
        };
        function paintLink() {
            const chip = body.querySelector('#np-link');
            const spec = session && session.transport && NP.TRANSPORTS[session.transport.kind];
            if (chip && spec) chip.textContent = spec.chip || spec.label;
        }
        function setBusy(v, msg) {
            busy = v;
            const s = body.querySelector('#np-status');
            if (s && msg) s.textContent = msg;
            body.querySelectorAll('button').forEach(b => { if (!b.dataset.always) b.disabled = v; });
        }
        function enter(s) {
            session = s;
            bind(s);
            setBusy(false);
            renderLobby();
            beep('ding');
        }

        // ---------- open lobbies and quick match (games/lobbies.js) ----------
        const internet = m => m === 'auto' || m === 'bus';
        function listPublicly(s, how) {
            return NP.loadLobbies().then(L => {
                if (s.alive && s.state === 'lobby') L.announce(s, how);
                return s.listing;
            }).catch(e => { say('could not list it: ' + e.message); });
        }
        // one click on the list. A lobby that will not have us is hidden for a minute
        function tryJoin(l) {
            say('joining ' + l.name + "'s lobby...");
            return NP.join('auto', l.code, say).catch(err => {
                if (listUI) listUI.hide(l.code);
                throw err;
            });
        }
        // a game with a page of its own (bridge3d) runs its lobby there: its
        // listing opens that game's desktop window on the room, not this one
        function openPage(l) {
            if (typeof window.openClassic !== 'function') { say('could not open ' + NP.byId(l.game).name + ' here'); return; }
            close();
            window.openClassic(l.game, { room: l.code });
        }
        function joinListing(l) {
            if (busy) return;
            if ((NP.byId(l.game) || {}).page) { openPage(l); return; }
            setBusy(true);
            tryJoin(l).then(enter).catch(err => { setBusy(false, 'failed: ' + err.message); beep('error'); });
        }
        function quickMatch(qGame, qMode) {
            if (busy) return;
            // say so now, not after looking for a lobby nobody can reach
            if (typeof navigator !== 'undefined' && navigator.onLine === false) { say(NP.OFFLINE); beep('error'); return; }
            const tried = new Set();
            setBusy(true, 'quick match: looking for an open lobby...');
            NP.loadLobbies().then(L => {
                const attempt = () => L.find(qGame, qMode, 3500, tried).then(l => {
                    if (!l) return hostQuick(L, qGame, qMode);
                    tried.add(l.code);
                    return tryJoin(l).then(enter, () => (tried.size < 3 ? attempt() : hostQuick(L, qGame, qMode)));
                });
                return attempt();
            }).catch(err => { setBusy(false, 'failed: ' + err.message); beep('error'); });
        }
        // nobody about: open one, list it, and wait in it
        function hostQuick(L, qGame, qMode) {
            say('quick match: nobody about, opening one...');
            return NP.host('auto', qGame, undefined, say).then(s => {
                const key = L.modeKey(NP.byId(qGame));
                if (key && qMode) s.setOption(key, qMode);
                gameId = qGame;
                enter(s);
                const a = L.announce(s, { quick: true });
                a.mode = qMode;
                say("quick match: you're listed. waiting on a stranger, bradar");
                watchForOlder(L, s, a);
            });
        }
        function watchForOlder(L, s, a) {
            if (quickStop) quickStop();
            let stopped = false;
            const offs = [];
            const quit = () => {
                if (stopped) return;
                stopped = true;
                offs.forEach(off => off());
                if (quickStop === quit) quickStop = null;
            };
            quickStop = quit;
            offs.push(s.on('closed', quit), s.on('start', quit), s.on('roster', () => { if (s.players.length > 1) quit(); }));
            offs.push(L.watch(list => {
                if (stopped) return;
                if (!s.alive || s.state !== 'lobby' || s.listing !== a || s.players.length > 1) { quit(); return; }
                const older = L.olderMatch(a.info(), list);
                if (!older) return;
                quit();
                s.leave();
                session = null;
                setBusy(true, 'quick match: ' + older.name + ' got here first, moving in...');
                tryJoin(older).then(enter, () => hostQuick(L, a.info().game, a.mode))
                    .catch(err => { setBusy(false, 'failed: ' + err.message); beep('error'); });
            }));
        }
        // the first option a game offers is what quick match matches on
        function fillQuickModes() {
            const sel = body.querySelector('#np-qmode');
            if (!sel) return;
            const g = NP.byId(gameId) || {};
            const opt = (g.options || [])[0];
            sel.classList.toggle('np-hidden', !opt);
            sel.innerHTML = opt ? `<option value="">any ${esc(opt.label)}</option>` +
                opt.values.map(v => `<option value="${esc(v[0])}">${esc(v[1])}</option>`).join('') : '';
        }

        // ---------- the two screens ----------
        function renderConnect() {
            const game = NP.byId(gameId) || lobbyCatalog()[0] || NP.CATALOG[0];
            body.innerHTML = `
                <div class="np-head">
                    <span aria-hidden="true" class="material-symbols-outlined">sports_esports</span>
                    <b>play with someone else</b>
                </div>
                <div class="np-row">
                    <label class="np-label">you are</label>
                    <input id="np-name" class="np-input" maxlength="16" value="${esc(NP.profile().name)}">
                    <button id="np-avatar" class="np-btn np-small" data-always="1">edit wizard</button>
                    ${(NP.byId(gameId) || {}).loadouts ? '<button id="np-loadout" class="np-btn np-small" data-always="1">your eight spells</button>' : ''}
                </div>
                <div class="np-row">
                    <label class="np-label">game</label>
                    <select id="np-game" class="np-input">
                        ${lobbyCatalog().map(g => `<option value="${esc(g.id)}" ${g.id === gameId ? 'selected' : ''}>${esc(g.name)} — ${esc(g.blurb)}</option>`).join('')}
                    </select>
                </div>
                <div class="np-row">
                    <label class="np-label">how</label>
                    <select id="np-mode" class="np-input">
                        ${Object.keys(NP.TRANSPORTS).filter(k => !NP.TRANSPORTS[k].hidden).map(k => `<option value="${k}" ${k === mode ? 'selected' : ''}>${esc(NP.TRANSPORTS[k].label)}</option>`).join('')}
                    </select>
                </div>
                <div class="np-note" id="np-modenote">${esc(NP.TRANSPORTS[mode].note)}</div>
                <div id="np-relay-row" class="np-row ${mode === 'relay' ? '' : 'np-hidden'}">
                    <label class="np-label">relay</label>
                    <input id="np-relay" class="np-input" placeholder="wss://your-relay.example/ws" value="${esc(NP.relayUrl())}">
                </div>
                <div class="np-split">
                    <div class="np-card">
                        <div class="np-card-title">start a lobby</div>
                        <p class="np-p">you get a 5 letter code. whoever types it in joins you.</p>
                        <button id="np-host" class="np-btn np-go">create lobby</button>
                        <label class="np-check ${internet(mode) ? '' : 'np-hidden'}" id="np-public-row"><input type="checkbox" id="np-public"> put it in open lobbies, so strangers can join too</label>
                    </div>
                    <div class="np-card">
                        <div class="np-card-title">join a lobby</div>
                        <p class="np-p">got a code off a friend? in it goes.</p>
                        <div class="np-join">
                            <input id="np-code" class="np-input np-code-input" maxlength="5" placeholder="CODE" value="${esc(opts.joinCode || '')}">
                            <button id="np-join" class="np-btn np-go">join</button>
                        </div>
                    </div>
                </div>
                <div class="np-card">
                    <div class="np-card-title">quick match</div>
                    <p class="np-p">no friends online? fair. this drops you in an open lobby for this game, or opens one and lists it so the next stranger finds you.</p>
                    <div class="np-quickrow">
                        <select id="np-qmode" class="np-input"></select>
                        <button id="np-quick" class="np-btn np-go">quick match</button>
                    </div>
                </div>
                <div id="np-lobbies"></div>
                <div class="np-solo">
                    <button id="np-solo" class="np-btn np-small">or play a bot — no code, no waiting</button>
                </div>
                <div id="np-status" class="np-status">not connected</div>`;

            fillQuickModes();
            body.querySelector('#np-quick').onclick = () => quickMatch(gameId, body.querySelector('#np-qmode').value || null);
            // the list only listens while it is on screen. Nothing connects before this
            stopList();
            const box = body.querySelector('#np-lobbies');
            NP.loadLobbies().then(L => {
                if (!box.isConnected) return;
                listUI = L.mountList(box, { game: () => gameId, mine: () => session && session.code, join: joinListing });
                // whatever the list just drew is clickable only when nothing else is going on
                if (busy) setBusy(true);
            }).catch(e => { box.innerHTML = `<div class="np-note">${esc(e.message)}</div>`; });

            body.querySelector('#np-name').addEventListener('change', e => {
                NP.setName(e.target.value);
                e.target.value = NP.profile().name;
            });
            body.querySelector('#np-game').onchange = e => {
                gameId = e.target.value;
                fillQuickModes();
                if (listUI) listUI.draw();
            };
            body.querySelector('#np-mode').onchange = e => {
                mode = e.target.value;
                localStorage.setItem('mrhakan98-netplay-mode', mode);
                body.querySelector('#np-modenote').textContent = NP.TRANSPORTS[mode].note;
                body.querySelector('#np-relay-row').classList.toggle('np-hidden', mode !== 'relay');
                // a lobby in one browser, or on your own relay, is no use to a stranger
                body.querySelector('#np-public-row').classList.toggle('np-hidden', !internet(mode));
            };
            const relayInput = body.querySelector('#np-relay');
            if (relayInput) relayInput.addEventListener('change', e => NP.setRelayUrl(e.target.value.trim()));
            const loadoutBtn = body.querySelector('#np-loadout');
            if (loadoutBtn) loadoutBtn.onclick = () => {
                NP.loadGame(gameId).then(g => { if (g.editLoadout) g.editLoadout(); }).catch(e => toast('netplay', e.message));
            };
            body.querySelector('#np-avatar').onclick = () => {
                NP.loadGame(gameId).then(g => {
                    if (g.editAvatar) g.editAvatar();
                    else toast('netplay', 'this game has no dress-up screen');
                }).catch(e => toast('netplay', e.message));
            };
            body.querySelector('#np-host').onclick = () => {
                if (busy) return;
                const pub = internet(mode) && body.querySelector('#np-public').checked;
                setBusy(true, 'opening a lobby...');
                NP.host(mode, gameId, undefined, say).then(s => {
                    enter(s);
                    if (pub) listPublicly(s);
                }).catch(err => { setBusy(false, 'failed: ' + err.message); beep('error'); });
            };
            body.querySelector('#np-join').onclick = () => {
                if (busy) return;
                const code = body.querySelector('#np-code').value;
                setBusy(true, 'knocking...');
                NP.join(mode, code, say).then(s => {
                    session = s;
                    bind(s);
                    setBusy(false);
                    renderLobby();
                    beep('ding');
                }).catch(err => { setBusy(false, 'failed: ' + err.message); beep('error'); });
            };
            body.querySelector('#np-code').addEventListener('input', e => {
                e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
            });
            body.querySelector('#np-solo').onclick = () => startSolo(gameId);
        }

        function renderLobby() {
            const s = session;
            if (!s) return renderConnect();
            stopList();
            const game = NP.byId(s.gameId) || lobbyCatalog()[0] || NP.CATALOG[0];
            // a re-render (the host's game pick lands just after you join) must
            // not eat a chat line half typed, or one typed and about to be sent
            const oldChatin = body.querySelector('#np-chatin');
            const draft = oldChatin ? oldChatin.value : '';
            const typing = !!oldChatin && document.activeElement === oldChatin;
            body.innerHTML = `
                <div class="np-head">
                    <span aria-hidden="true" class="material-symbols-outlined">group</span>
                    <b>${esc(game.name)}</b>
                    <span class="np-chip" id="np-link"></span>
                </div>
                <div class="np-codebox">
                    <div>
                        <div class="np-code-label">invite code</div>
                        <div class="np-code">${esc(s.code)}</div>
                    </div>
                    <div class="np-code-actions">
                        <button id="np-copycode" class="np-btn np-small" data-always="1">copy code</button>
                        <button id="np-copylink" class="np-btn np-small" data-always="1">copy link</button>
                    </div>
                </div>
                ${s.isHost && internet(s.mode) ? `<label class="np-check"><input type="checkbox" id="np-listed" ${s.listing ? 'checked' : ''}> listed in open lobbies: strangers can see it and join</label>` : ''}
                <div class="np-players" id="np-players"></div>
                ${s.isHost ? `<div class="np-row">
                    <label class="np-label">game</label>
                    <select id="np-game2" class="np-input">
                        ${lobbyCatalog().map(g => `<option value="${esc(g.id)}" ${g.id === s.gameId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
                    </select>
                </div>` : ''}
                <div id="np-options"></div>
                <div class="np-chat" id="np-chat"></div>
                <div class="np-chatrow">
                    <input id="np-chatin" class="np-input" maxlength="200" placeholder="say something">
                    <button id="np-send" class="np-btn np-small" data-always="1">send</button>
                </div>
                <div class="np-actions">
                    <button id="np-ready" class="np-btn">${s.me.ready ? 'not ready' : "i'm ready"}</button>
                    ${s.isHost ? '<button id="np-start" class="np-btn np-go">start match</button>' : ''}
                    <button id="np-leave" class="np-btn np-small" data-always="1">leave</button>
                </div>
                <div id="np-status" class="np-status">${s.isHost ? 'waiting for someone to join...' : 'in the lobby'}</div>`;

            body.querySelector('#np-copycode').onclick = () => copy(s.code, 'code copied');
            body.querySelector('#np-copylink').onclick = () => copy(NP.inviteLink(s.code, s.gameId), 'invite link copied');
            const listed = body.querySelector('#np-listed');
            if (listed) listed.onchange = () => {
                if (listed.checked) listPublicly(s).then(a => say(a ? 'listed. strangers can find you now' : 'not listed'));
                else if (s.listing) { s.listing.stop('hidden'); say('off the list. only the code gets in now'); }
            };
            const g2 = body.querySelector('#np-game2');
            if (g2) g2.onchange = e => s.pickGame(e.target.value);
            body.querySelector('#np-ready').onclick = () => { s.setReady(!s.me.ready); drawPlayers(); body.querySelector('#np-ready').textContent = s.me.ready ? 'not ready' : "i'm ready"; };
            const startBtn = body.querySelector('#np-start');
            if (startBtn) startBtn.onclick = () => {
                const g = NP.byId(s.gameId);
                if (s.players.length < (g.min || 2)) { toast('lobby', 'you need ' + g.min + ' wizards for that'); return; }
                if (s.players.some(p => !p.ready && !p.host)) { toast('lobby', 'somebody is not ready'); return; }
                setBusy(true, 'loading the game...');
                s.startGame();
            };
            body.querySelector('#np-leave').onclick = () => { s.leave(); session = null; renderConnect(); };
            const chatin = body.querySelector('#np-chatin');
            chatin.value = draft;
            if (typing) chatin.focus({ preventScroll: true });
            const send = () => { if (chatin.value.trim()) { s.chat(chatin.value); chatin.value = ''; } };
            body.querySelector('#np-send').onclick = send;
            chatin.addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); send(); } });
            paintLink();
            drawPlayers();
            drawOptions();
            drawChat();
        }

        // anything the game lets the host pick, and which side you are on
        function drawOptions() {
            const box = body.querySelector('#np-options');
            if (!box || !session) return;
            const s = session;
            const game = NP.byId(s.gameId) || {};
            const label = (o, v) => ((o.values.find(x => x[0] === v) || o.values[0])[1]);
            const opts = game.options || [];
            box.innerHTML = opts.map(o => {
                const cur = s.gameOptions[o.key] || o.values[0][0];
                return `<div class="np-row"><label class="np-label">${esc(o.label)}</label>${s.isHost
                    ? `<select class="np-input" data-opt="${esc(o.key)}">${o.values.map(v => `<option value="${esc(v[0])}" ${v[0] === cur ? 'selected' : ''}>${esc(v[1])}</option>`).join('')}</select>`
                    : `<b data-optshow="${esc(o.key)}">${esc(label(o, cur))}</b>`}</div>`;
            }).join('') + (game.teams ? `<div class="np-row"><button id="np-team" class="np-btn np-small" data-always="1">switch sides</button>${game.loadouts ? '<button id="np-loadout2" class="np-btn np-small" data-always="1">your eight spells</button>' : ''}<span class="np-dim">bots fill the empty seats</span></div>` : '');
            const lo2 = box.querySelector('#np-loadout2');
            if (lo2) lo2.onclick = () => { NP.loadGame(s.gameId).then(g => { if (g.editLoadout) g.editLoadout(); }).catch(e => toast('netplay', e.message)); };
            box.querySelectorAll('[data-opt]').forEach(sel => { sel.onchange = () => s.setOption(sel.dataset.opt, sel.value); });
            const t = box.querySelector('#np-team');
            if (t) t.onclick = () => { s.setTeam(1 - s.teamOf(s.me)); drawPlayers(); };
        }

        function drawPlayers() {
            const box = body.querySelector('#np-players');
            if (!box || !session) return;
            const painter = (NP.games[session.gameId] || {}).paintAvatar;
            // the game's code draws the avatars — pull it in while people
            // are still deciding whether they are ready
            // once a game: one that draws no avatars would otherwise be fetched again forever
            NP._preloaded = NP._preloaded || {};
            if (!painter && !NP._preloading && !NP._preloaded[session.gameId]) {
                NP._preloading = true;
                NP._preloaded[session.gameId] = true;
                NP.loadGame(session.gameId).then(() => { NP._preloading = false; drawPlayers(); })
                    .catch(() => { NP._preloading = false; });
            }
            box.innerHTML = session.players.map(p => `
                <div class="np-player ${p.ready ? 'np-ok' : ''}">
                    <canvas class="np-avatar" width="64" height="64" data-pid="${esc(p.id)}"></canvas>
                    <div class="np-pname">${esc(p.name)}${p.host ? ' <span class="np-tag">host</span>' : ''}${p.me ? ' <span class="np-tag np-you">you</span>' : ''}</div>
                    <div class="np-pstate">${(NP.byId(session.gameId) || {}).teams ? '<span class="np-team' + session.teamOf(p) + '">side ' + (session.teamOf(p) ? 'b' : 'a') + '</span> · ' : ''}${p.ready ? 'ready' : 'waiting'}${p.ping ? ' · ' + p.ping + 'ms' : ''}</div>
                </div>`).join('') +
                (session.players.length < 2
                    ? `<div class="np-player np-empty">
                           <div class="np-slot">empty seat</div>
                           <div class="np-pstate">share the code, or</div>
                           <button id="np-botseat" class="np-btn np-small" data-always="1">play a bot</button>
                       </div>`
                    : '');
            const seatBtn = box.querySelector('#np-botseat');
            // leaving the lobby for a bot match is the honest version of
            // "fill the seat": the code stops working the moment you go
            if (seatBtn) seatBtn.onclick = () => {
                const gid = session.gameId;
                session.leave();
                session = null;
                startSolo(gid);
            };
            if (painter) {
                box.querySelectorAll('canvas.np-avatar').forEach(cv => {
                    const p = session.players.find(x => x.id === cv.dataset.pid);
                    try { painter(cv, p && p.avatar, { scale: 1 }); } catch (e) { }
                });
            }
        }

        // a game may want its own single player front door (wizardz has a
        // roster of opponents); otherwise just start it with a solo session
        function startSolo(gameId) {
            NP.loadGame(gameId).then(g => {
                close();
                if (g.startSolo) g.startSolo();
                else g.start(NP.soloSession(gameId), { solo: true, seed: Math.floor(Math.random() * 1e9) });
            }).catch(e => toast('netplay', e.message));
        }

        const chatLog = [];
        function drawChat() {
            const box = body.querySelector('#np-chat');
            if (!box) return;
            box.innerHTML = chatLog.slice(-40).map(c =>
                `<div class="np-line"><b>${esc(c.from)}:</b> ${esc(c.text)}</div>`).join('') || '<div class="np-line np-dim">say hi</div>';
            box.scrollTop = box.scrollHeight;
        }

        function copy(text, msg) {
            const done = () => toast('lobby', msg);
            if (navigator.clipboard) navigator.clipboard.writeText(text).then(done).catch(() => prompt('copy this:', text));
            else prompt('copy this:', text);
        }

        function bind(s) {
            unsubs.push(s.on('roster', () => { drawPlayers(); paintLink(); }));
            unsubs.push(s.on('chat', c => { chatLog.push(c); drawChat(); if (!c.mine) beep('click'); }));
            unsubs.push(s.on('player-join', p => {
                const st = body.querySelector('#np-status');
                if (st) st.textContent = p.name + ' joined';
            }));
            unsubs.push(s.on('player-leave', p => {
                const st = body.querySelector('#np-status');
                if (st) st.textContent = p.name + ' left';
                drawPlayers();
            }));
            unsubs.push(s.on('game-pick', () => renderLobby()));
            unsubs.push(s.on('options', () => drawOptions()));
            unsubs.push(s.on('net:status', m => { say(m); paintLink(); }));
            unsubs.push(s.on('net:error', m => { const st = body.querySelector('#np-status'); if (st) st.textContent = 'trouble: ' + m; }));
            unsubs.push(s.on('net:down', m => { const st = body.querySelector('#np-status'); if (st) st.textContent = m; }));
            unsubs.push(s.on('start', () => { setBusy(false); }));
            unsubs.push(s.on('listing', () => { const cb = body.querySelector('#np-listed'); if (cb && s === session) cb.checked = !!s.listing; }));
        }

        if (session) { bind(session); renderLobby(); } else renderConnect();

        // an invite link drops you straight into the join box
        if (opts.joinCode && !session && opts.autoJoin) {
            setTimeout(() => { const b = body.querySelector('#np-join'); if (b) b.click(); }, 400);
        }
    };

    // desktop entry points
    window.openLobby = function (opts) { NP.openLobby(opts || {}); };
})();

// ===================================================================
// hearts 98 — the rules of the table, with no page in them
//
// Hearts the way windows played it: four seats, 52 cards, thirteen each.
// Pass three to the left, then the right, then across, then hold. The two of
// clubs leads, nobody may throw a heart or the queen of spades on the first
// trick, and hearts can not be led until one has been thrown (unless that is
// all a hand has left). Every heart taken is a point, the queen of spades 13;
// take all 26 and everybody else gets them instead. Once somebody reaches the
// target (100, or 50) the lowest score wins.
//
// A card is a number 0..51: suit = floor(c / 13) (clubs, diamonds, hearts,
// spades), rank = c % 13 + 2 (2..10, J 11, Q 12, K 13, A 14).
//
// A match is one JSON object with its seeded rng inside. The only ways to
// change it are act(st, seat, action) and advance(st) (sweep a finished
// trick, deal the next hand); both refuse what the rules do not allow, so
// the host, the guests and node all agree on every table.
// ===================================================================
(function (root) {
    'use strict';

    const SUIT_GLYPH = ['\u2663', '\u2666', '\u2665', '\u2660'];
    const SUIT_NAME = ['clubs', 'diamonds', 'hearts', 'spades'];
    const CLUBS = 0, DIAMONDS = 1, HEARTS = 2, SPADES = 3;
    const RANK_LABEL = r => (r <= 10 ? String(r) : ['J', 'Q', 'K', 'A'][r - 11]);
    const suitOf = c => (c / 13) | 0;
    const rankOf = c => (c % 13) + 2;
    const card = (s, r) => s * 13 + r - 2;
    const label = c => RANK_LABEL(rankOf(c)) + SUIT_GLYPH[suitOf(c)];
    const TWO_CLUBS = card(CLUBS, 2);
    const QUEEN = card(SPADES, 12);
    const points = c => (c === QUEEN ? 13 : suitOf(c) === HEARTS ? 1 : 0);
    // the four ways cards travel before a hand: left, right, across, and not at all
    const PASS = [
        { id: 'left', by: 1, name: 'pass left' },
        { id: 'right', by: 3, name: 'pass right' },
        { id: 'across', by: 2, name: 'pass across' },
        { id: 'hold', by: 0, name: 'no passing' }
    ];
    const LEVELS = ['easy', 'normal', 'hard'];
    const TARGETS = [100, 50];
    const BOT_NAMES = ['pauline', 'michele', 'ben', 'shirley', 'gus', 'doris'];

    // ---------------------------------------------------------------
    // the rng lives in the match: mulberry32, one uint32 of state
    // ---------------------------------------------------------------
    function rand(st) {
        let t = (st.rng = (st.rng + 0x6D2B79F5) >>> 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    // a bot's coin, from what is public: the same on the host and in a view,
    // and it never moves the deal
    function coin(st, seat, k) {
        let t = (Math.imul(st.seed ^ 0x85EBCA6B, 31) + Math.imul(st.evN + 1, 0x9E3779B1) + Math.imul(seat + 7, 0xC2B2AE35) + (k || 0)) >>> 0;
        t = Math.imul(t ^ (t >>> 16), 0x45D9F3B);
        t = Math.imul(t ^ (t >>> 16), 0x45D9F3B);
        return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
    }
    function shuffled(st) {
        const d = [];
        for (let i = 0; i < 52; i++) d.push(i);
        for (let i = 51; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
        return d;
    }
    // suits alternate colour in the hand: clubs, diamonds, spades, hearts
    const SUIT_ORDER = [0, 1, 3, 2];
    const sortHand = h => h.sort((a, b) => SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || rankOf(a) - rankOf(b));

    // ---------------------------------------------------------------
    // a match
    // ---------------------------------------------------------------
    // o: { seats: [{id, name, bot}], seed, to: 100|50, level: 'easy'|'normal'|'hard' }
    function newMatch(o) {
        o = o || {};
        const seed = o.seed >>> 0;
        const seats = (o.seats || []).slice(0, 4).map(p => ({ id: String(p.id || ''), name: String(p.name || 'player').slice(0, 16), bot: !!p.bot }));
        let b = 0;
        while (seats.length < 4) { seats.push({ id: 'bot' + seats.length, name: BOT_NAMES[(seed % 6 + b) % BOT_NAMES.length], bot: true }); b++; }
        const st = {
            v: 1, game: 'hearts', n: 4, seats, seed, rng: (seed ^ 0x9E3779B9) >>> 0,
            to: TARGETS.includes(+o.to) ? +o.to : 100,
            level: LEVELS.includes(o.level) ? o.level : 'normal',
            phase: 'deal', handNo: 0, pass: 0, turn: -1, leader: -1,
            hands: [], passes: [null, null, null, null], got: [[], [], [], []],
            trick: [], trickNo: 0, trickWinner: -1, lastTrick: null, broken: false,
            played: [], voids: [0, 0, 0, 0], pts: [0, 0, 0, 0], cardsTaken: [[], [], [], []],
            scores: [0, 0, 0, 0], history: [], log: [], evN: 0, over: false, winners: [], summary: null
        };
        deal(st);
        return st;
    }
    function ev(st, e) {
        e.n = ++st.evN;
        st.log.push(e);
        if (st.log.length > 24) st.log.splice(0, st.log.length - 24);
    }
    function deal(st) {
        const d = shuffled(st);
        st.hands = [];
        for (let s = 0; s < 4; s++) st.hands.push(sortHand(d.slice(s * 13, s * 13 + 13)));
        st.pass = st.handNo % 4;
        st.passes = [null, null, null, null];
        st.got = [[], [], [], []];
        st.trick = []; st.trickNo = 0; st.trickWinner = -1; st.lastTrick = null; st.broken = false;
        st.played = []; st.voids = [0, 0, 0, 0]; st.pts = [0, 0, 0, 0]; st.cardsTaken = [[], [], [], []];
        st.summary = null;
        ev(st, { e: 'deal', h: st.handNo, pass: st.pass });
        if (PASS[st.pass].by) { st.phase = 'pass'; st.turn = -1; }
        else startPlay(st);
    }
    function startPlay(st) {
        st.phase = 'play';
        st.leader = st.turn = st.hands.findIndex(h => h.includes(TWO_CLUBS));
    }

    // ---------------------------------------------------------------
    // what a seat may do now
    // ---------------------------------------------------------------
    // the cards of `hand` its seat may put on the trick on the table
    function playable(st, hand) {
        if (!hand.length) return [];
        const trick = st.trick, first = st.trickNo === 0;
        if (!trick.length) {
            if (first && hand.includes(TWO_CLUBS)) return [TWO_CLUBS];
            if (!st.broken) {
                const other = hand.filter(c => suitOf(c) !== HEARTS);
                if (other.length) return other;
            }
            return hand.slice();
        }
        const L = suitOf(trick[0].c);
        const follow = hand.filter(c => suitOf(c) === L);
        if (follow.length) return follow;
        // void on the first trick: no points, unless points are all there is
        if (first) {
            const clean = hand.filter(c => !points(c));
            if (clean.length) return clean;
            const hearts = hand.filter(c => c !== QUEEN);
            if (hearts.length) return hearts;
        }
        return hand.slice();
    }
    // the moves a seat has now. Passing is three cards at once, far too many
    // to list, so a passing seat gets one entry that stands for all of them
    function legal(st, seat) {
        if (!st || st.over || !Number.isInteger(seat) || seat < 0 || seat > 3) return [];
        const h = st.hands[seat];
        if (!Array.isArray(h) || h.some(c => c < 0)) return [];
        if (st.phase === 'pass') return st.passes[seat] ? [] : [{ t: 'pass' }];
        if (st.phase !== 'play' || seat !== st.turn) return [];
        return playable(st, h).map(c => ({ t: 'play', c }));
    }
    function isLegal(st, seat, a) {
        if (!a || typeof a !== 'object' || typeof a.t !== 'string' || !st || st.over || !Number.isInteger(seat) || seat < 0 || seat > 3) return false;
        if (a.t === 'pass') {
            const cs = a.cards, h = st.hands[seat];
            if (st.phase !== 'pass' || st.passes[seat] || !Array.isArray(h)) return false;
            return Array.isArray(cs) && cs.length === 3 && new Set(cs).size === 3 && cs.every(c => Number.isInteger(c) && c >= 0 && h.includes(c));
        }
        if (a.t === 'play') return legal(st, seat).some(x => x.c === a.c);
        return false;
    }
    const passTarget = (st, seat) => (seat + PASS[st.pass].by) % 4;

    // ---------------------------------------------------------------
    // doing it
    // ---------------------------------------------------------------
    function act(st, seat, a) {
        if (!isLegal(st, seat, a)) return false;
        if (a.t === 'pass') doPass(st, seat, a.cards.slice());
        else doPlay(st, seat, a.c);
        return true;
    }
    function doPass(st, seat, cards) {
        st.passes[seat] = cards;
        ev(st, { e: 'passed', s: seat });
        if (st.passes.some(p => !p)) return;
        // everybody has chosen: the cards change hands at once
        for (let s = 0; s < 4; s++) st.hands[s] = st.hands[s].filter(c => !st.passes[s].includes(c));
        for (let s = 0; s < 4; s++) {
            const to = passTarget(st, s);
            st.got[to] = st.passes[s].slice();
            st.hands[to] = sortHand(st.hands[to].concat(st.passes[s]));
        }
        ev(st, { e: 'swap', pass: st.pass });
        startPlay(st);
    }
    function doPlay(st, seat, c) {
        const h = st.hands[seat];
        h.splice(h.indexOf(c), 1);
        if (st.trick.length && suitOf(c) !== suitOf(st.trick[0].c)) st.voids[seat] |= 1 << suitOf(st.trick[0].c);
        st.trick.push({ s: seat, c });
        st.played.push(c);
        const broke = suitOf(c) === HEARTS && !st.broken;
        if (suitOf(c) === HEARTS) st.broken = true;
        ev(st, { e: 'play', s: seat, c, broke });
        if (st.trick.length < 4) { st.turn = (seat + 1) % 4; return; }
        st.trickWinner = trickWinner(st.trick);
        st.phase = 'trickEnd'; st.turn = -1;
    }
    function trickWinner(trick) {
        const L = suitOf(trick[0].c);
        let best = trick[0];
        for (const t of trick) if (suitOf(t.c) === L && rankOf(t.c) > rankOf(best.c)) best = t;
        return best.s;
    }

    // the table moves on: a finished trick is swept, a finished hand gives way
    // to the next deal. Returns false when there is nothing to move
    function advance(st) {
        if (!st || st.over) return false;
        if (st.phase === 'trickEnd') { sweep(st); return true; }
        if (st.phase === 'handEnd') { st.handNo++; deal(st); return true; }
        return false;
    }
    function sweep(st) {
        const w = st.trickWinner, cards = st.trick.map(t => t.c);
        let p = 0;
        for (const c of cards) { p += points(c); if (points(c)) st.cardsTaken[w].push(c); }
        st.pts[w] += p;
        st.trickNo++;
        st.lastTrick = { w, cards: st.trick.slice(), p };
        ev(st, { e: 'trick', w, no: st.trickNo, p, q: cards.includes(QUEEN) });
        st.trick = []; st.trickWinner = -1;
        if (st.trickNo >= 13) { endHand(st); return; }
        st.phase = 'play';
        st.leader = st.turn = w;
    }
    function endHand(st) {
        const raw = st.pts.slice();
        const moon = raw.indexOf(26);
        const pts = moon >= 0 ? raw.map((v, s) => (s === moon ? 0 : 26)) : raw;
        for (let s = 0; s < 4; s++) st.scores[s] += pts[s];
        const row = { h: st.handNo + 1, pass: st.pass, pts: pts.slice(), raw, moon, queen: st.cardsTaken.findIndex(t => t.includes(QUEEN)) };
        st.history.push(row);
        st.summary = row;
        st.phase = 'handEnd'; st.turn = -1;
        if (moon >= 0) ev(st, { e: 'moon', s: moon });
        ev(st, { e: 'hand', h: row.h });
        if (Math.max.apply(null, st.scores) >= st.to) {
            const low = Math.min.apply(null, st.scores);
            st.winners = [0, 1, 2, 3].filter(s => st.scores[s] === low);
            st.over = true;
            st.phase = 'over';
            ev(st, { e: 'over', w: st.winners.slice() });
        }
    }

    // ---------------------------------------------------------------
    // what one seat may see: its own hand, never anybody else's, nor what
    // the others passed. Everything played face up is public
    // ---------------------------------------------------------------
    function view(st, seat) {
        const v = JSON.parse(JSON.stringify(st));
        v.hands = st.hands.map((h, s) => (s === seat ? h.slice() : h.map(() => -1)));
        v.passes = st.passes.map((p, s) => (s === seat ? (p ? p.slice() : null) : (p ? [-1, -1, -1] : null)));
        v.got = st.got.map((g, s) => (s === seat ? g.slice() : []));
        delete v.rng;
        v.me = seat;
        return v;
    }
    const people = st => st.seats.filter(p => !p.bot).length;

    // ===============================================================
    // the bots. They know what somebody at the table would: their own hand,
    // what they passed and were passed, and every card played face up
    // ===============================================================
    const lowFirst = (a, b) => rankOf(a) - rankOf(b);
    function bySuit(hand) {
        const o = [[], [], [], []];
        for (const c of hand) o[suitOf(c)].push(c);
        o.forEach(a => a.sort(lowFirst));
        return o;
    }
    // the card winning the trick on the table so far
    function topOf(trick) {
        const L = suitOf(trick[0].c);
        let best = trick[0].c;
        for (const t of trick) if (suitOf(t.c) === L && rankOf(t.c) > rankOf(best)) best = t.c;
        return best;
    }
    const trickPts = trick => trick.reduce((a, t) => a + points(t.c), 0);
    // cards nobody has played and this seat does not hold
    function outstanding(st, seat) {
        const mine = new Set(st.hands[seat]), out = [];
        const seen = new Set(st.played);
        for (const t of st.trick) seen.add(t.c);
        for (let c = 0; c < 52; c++) if (!mine.has(c) && !seen.has(c)) out.push(c);
        return out;
    }

    // ---- passing ----
    function passPick(st, seat, level) {
        const hand = st.hands[seat];
        if (level === 'easy') {
            const h = hand.slice(), out = [];
            for (let k = 0; k < 3; k++) out.push(h.splice(Math.floor(coin(st, seat, k) * h.length), 1)[0]);
            return out;
        }
        const s = bySuit(hand);
        const lowSpades = s[SPADES].filter(c => rankOf(c) < 12).length;
        if (level === 'hard' && moonHand(hand)) {
            // going for the moon: pass the low cards that would lose control
            return hand.slice().sort((a, b) => keepForMoon(b) - keepForMoon(a)).slice(0, 3);
        }
        const danger = c => {
            const r = rankOf(c), su = suitOf(c);
            if (c === QUEEN) return lowSpades >= 4 ? 4 : 100;
            if (su === SPADES && r > 12) return lowSpades >= 4 ? 2 : 60 + r;
            if (su === SPADES) return 1 + r / 20;
            let d = r * 2;
            if (su === HEARTS) d += r >= 10 ? 8 : 0;
            // a short side suit is worth emptying: a void lets me throw points
            if (su !== HEARTS && s[su].length <= 3) d += (4 - s[su].length) * 5;
            if (c === TWO_CLUBS) d -= 10;
            return d;
        };
        return hand.slice().sort((a, b) => danger(b) - danger(a) || rankOf(b) - rankOf(a)).slice(0, 3);
    }
    // a hand that could take every trick that matters
    function moonHand(hand) {
        const s = bySuit(hand);
        const hearts = s[HEARTS], highH = hearts.filter(c => rankOf(c) >= 11).length;
        const highs = hand.filter(c => rankOf(c) >= 12).length;
        return hearts.length >= 6 && highH >= 3 && highs >= 7 && hearts.some(c => rankOf(c) === 14);
    }
    const keepForMoon = c => 20 - rankOf(c) + (suitOf(c) === HEARTS ? -6 : 0);

    // ---- playing ----
    function bot(st, seat) {
        const opts = legal(st, seat);
        if (!opts.length) return null;
        const level = st.level || 'normal';
        if (st.phase === 'pass') return { t: 'pass', cards: passPick(st, seat, level) };
        const cards = opts.map(o => o.c);
        if (cards.length === 1) return { t: 'play', c: cards[0] };
        let c;
        if (level === 'easy') c = cards[Math.floor(coin(st, seat) * cards.length)];
        else c = smartPlay(st, seat, cards, level === 'hard');
        return { t: 'play', c: cards.includes(c) ? c : cards[0] };
    }
    // who might shoot the moon: somebody else holding every point taken so
    // far, with enough of them to mean it
    function moonThreat(st, seat) {
        const taken = st.pts.reduce((a, b) => a + b, 0);
        const holders = [0, 1, 2, 3].filter(s => st.pts[s] > 0);
        if (holders.length !== 1 || holders[0] === seat) return -1;
        const s = holders[0];
        const q = st.cardsTaken[s].includes(QUEEN);
        const hearts = st.cardsTaken[s].length - (q ? 1 : 0);
        if ((q && hearts >= 4) || hearts >= 7 || (taken >= 10 && st.trickNo >= 7)) return s;
        return -1;
    }
    // am I the one with every point so far, and the hand to finish it
    function goingForMoon(st, seat) {
        if ([0, 1, 2, 3].some(s => s !== seat && st.pts[s] > 0)) return false;
        const hand = st.hands[seat];
        if (st.trickNo === 0) return moonHand(hand);
        const out = outstanding(st, seat);
        // every heart still out must be catchable: I hold the masters
        const myH = hand.filter(c => suitOf(c) === HEARTS);
        const outH = out.filter(c => suitOf(c) === HEARTS);
        const masters = hand.filter(c => !out.some(o => suitOf(o) === suitOf(c) && rankOf(o) > rankOf(c))).length;
        const qSafe = st.cardsTaken[seat].includes(QUEEN) || hand.includes(QUEEN) || hand.some(c => suitOf(c) === SPADES && rankOf(c) > 12);
        return st.pts[seat] >= 8 && qSafe && masters >= hand.length - 2 && (!outH.length || myH.some(c => rankOf(c) > Math.max.apply(null, outH.map(rankOf))));
    }
    function smartPlay(st, seat, cards, hard) {
        const hand = st.hands[seat];
        const out = hard ? outstanding(st, seat) : null;
        const qOut = !st.played.includes(QUEEN) && !hand.includes(QUEEN) && !st.trick.some(t => t.c === QUEEN);
        const threat = hard ? moonThreat(st, seat) : -1;
        const moon = hard && goingForMoon(st, seat);
        const lens = bySuit(hand).map(a => a.length);
        // ---- leading ----
        if (!st.trick.length) {
            if (moon) return cards.slice().sort((a, b) => rankOf(b) - rankOf(a) || (suitOf(b) === HEARTS) - (suitOf(a) === HEARTS))[0];
            if (threat >= 0) {
                // a master heart taken by me ends their moon
                const hm = cards.filter(c => suitOf(c) === HEARTS && !out.some(o => suitOf(o) === HEARTS && rankOf(o) > rankOf(c)));
                if (hm.length) return hm[0];
            }
            const score = c => {
                const su = suitOf(c), r = rankOf(c);
                let v = r * 2;
                // spades: flush the queen out with a low one, never lead into it with a high one
                if (su === SPADES) {
                    if (c === QUEEN) v += 60;
                    else if (r > 12 && qOut) v += 50;
                    else if (r < 12 && qOut) v -= 6;
                }
                if (su === HEARTS) v += 4;
                v += lens[su] * 0.6;
                if (hard) {
                    const higher = out.filter(o => suitOf(o) === su && rankOf(o) > r).length;
                    const left = out.filter(o => suitOf(o) === su).length;
                    if (!left) v += 30;                    // nobody can follow: they throw points on me
                    else if (!higher) v += 25;             // a master: I take it
                    else v -= Math.min(higher, 4) * 2;
                    // somebody known void in it will dump on me
                    for (let s = 0; s < 4; s++) if (s !== seat && (st.voids[s] >> su) & 1) v += 8;
                }
                return v;
            };
            return cards.slice().sort((a, b) => score(a) - score(b))[0];
        }
        // ---- following ----
        const L = suitOf(st.trick[0].c);
        const top = topOf(st.trick);
        const last = st.trick.length === 3;
        const pts = trickPts(st.trick);
        const winnerSeat = st.trick.find(t => t.c === top).s;
        if (suitOf(cards[0]) === L) {
            const under = cards.filter(c => rankOf(c) < rankOf(top)).sort(lowFirst);
            const over = cards.filter(c => rankOf(c) > rankOf(top)).sort(lowFirst);
            if (moon) return over.length ? over[over.length - 1] : cards.slice().sort(lowFirst)[0];
            if (threat >= 0 && winnerSeat === threat && pts > 0 && over.length) return over[0];
            if (st.trickNo === 0) return cards.slice().sort(lowFirst).pop();      // clubs, no points yet: dump the high one
            if (last && pts === 0 && over.length) {
                // taking a clean trick anyway: with the highest, but not the queen
                const safe = over.filter(c => c !== QUEEN);
                if (safe.length) return safe[safe.length - 1];
            }
            if (under.length) {
                // the queen under a higher spade goes now
                if (under.includes(QUEEN)) return QUEEN;
                return under[under.length - 1];
            }
            // every card takes it: the highest, but never the queen on my own trick
            if (last) { const nq = over.filter(c => c !== QUEEN); const pool = nq.length ? nq : over; return pool[pool.length - 1]; }
            // somebody still to play could take it over: spades low while the queen is out
            if (L === SPADES && qOut) return over.filter(c => c !== QUEEN)[0] || over[0];
            return hard && out.filter(o => suitOf(o) === L && rankOf(o) > rankOf(over[0])).length ? over[0] : over[over.length - 1];
        }
        // ---- void: throw what hurts ----
        if (moon) return cards.slice().sort((a, b) => points(a) - points(b) || rankOf(a) - rankOf(b))[0];
        const blocking = threat >= 0 && winnerSeat === threat;
        const dump = c => {
            const su = suitOf(c), r = rankOf(c);
            if (blocking) return points(c) ? -100 + r : r;     // nothing for the shooter
            if (c === QUEEN) return 200;
            if (su === SPADES && r > 12 && (qOut || hand.includes(QUEEN))) return 150 + r;
            let v = r * 3;
            if (su === HEARTS) v += 40;
            v += (13 - lens[su]) * 1.5;                          // empty the short suits
            if (hard && su !== HEARTS) {
                const lower = out.filter(o => suitOf(o) === su && rankOf(o) < r).length;
                if (!lower) v -= 20;                             // the lowest of its suit is a safe card to keep
            }
            return v;
        };
        return cards.slice().sort((a, b) => dump(b) - dump(a))[0];
    }

    // ---------------------------------------------------------------
    // a guest's word is read, then checked, before it is believed
    // ---------------------------------------------------------------
    function readAction(d) {
        if (!d || typeof d !== 'object') return null;
        const isCard = x => Number.isInteger(x) && x >= 0 && x <= 51;
        if (d.t === 'play') return isCard(d.c) ? { t: 'play', c: d.c } : null;
        if (d.t === 'pass') {
            if (!Array.isArray(d.cards) || d.cards.length !== 3 || !d.cards.every(isCard)) return null;
            return { t: 'pass', cards: d.cards.slice() };
        }
        return null;
    }
    // somebody walked out: a bot plays on in their seat
    function seatBot(st, seat) {
        const p = st.seats[seat];
        if (!p || p.bot) return false;
        p.bot = true;
        p.left = true;
        ev(st, { e: 'left', s: seat });
        return true;
    }
    // and came back: the seat is theirs again, cards, points and all
    function seatBack(st, seat) {
        const p = st.seats[seat];
        if (!p || !p.left) return false;
        p.bot = false;
        delete p.left;
        ev(st, { e: 'back', s: seat });
        return true;
    }

    const API = {
        SUIT_GLYPH, SUIT_NAME, RANK_LABEL, PASS, LEVELS, TARGETS, BOT_NAMES, TWO_CLUBS, QUEEN, CLUBS, DIAMONDS, HEARTS, SPADES,
        suitOf, rankOf, card, label, points, passTarget,
        newMatch, legal, isLegal, playable, act, advance, view, bot, readAction, seatBot, seatBack, people, trickWinner, moonThreat
    };
    root.HZ_SIM = API;
    if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

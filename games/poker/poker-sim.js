// ===================================================================
// poker 98 — no-limit texas hold'em, with no page in it
//
// Two to six seats. Two cards each, five on the board, four betting
// rounds. Blinds, side pots, split pots, all-ins, the showdown order and
// mucking, and the no-limit raise rules: a raise is at least the size of
// the last full raise, and an all-in for less than that does not reopen
// the betting for a seat that has already acted.
//
// A card is a number 0..51: suit = floor(c / 13) (clubs, diamonds, hearts,
// spades), rank = c % 13 + 2 (2..10, J 11, Q 12, K 13, A 14).
//
// A table is one JSON object with its seeded rng inside. It changes only
// through act(st, seat, action) and advance(st) (deal the next street, show
// down, pay, start the next hand); both refuse what the rules do not allow,
// so the host, the guests and node agree on every hand. view(st, seat) is
// what one seat may see: no deck, no rng, nobody else's cards until shown.
// The bots decide from a view and a personality, with a coin made of public
// facts, so a bot picks the same move on the host and in a view.
// ===================================================================
(function (root) {
    'use strict';

    const SUIT_GLYPH = ['\u2663', '\u2666', '\u2665', '\u2660'];
    const SUIT_NAME = ['clubs', 'diamonds', 'hearts', 'spades'];
    const RANK_LABEL = r => (r <= 10 ? String(r) : ['J', 'Q', 'K', 'A'][r - 11]);
    const RANK_WORD = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
    const RANK_PLURAL = r => (r === 6 ? 'sixes' : RANK_WORD[r] + 's');
    const suitOf = c => (c / 13) | 0;
    const rankOf = c => (c % 13) + 2;
    const card = (s, r) => s * 13 + r - 2;
    const label = c => RANK_LABEL(rankOf(c)) + SUIT_GLYPH[suitOf(c)];
    const CATEGORY = ['high card', 'pair', 'two pair', 'three of a kind', 'straight', 'flush', 'full house', 'four of a kind', 'straight flush'];
    const MAX_SEATS = 6;
    // tournament blinds: every LEVEL_HANDS hands the next pair
    const LEVELS = [[10, 20], [15, 30], [25, 50], [40, 80], [60, 120], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [800, 1600], [1200, 2400], [2000, 4000]];
    const LEVEL_HANDS = 8;
    const TOURNEY_STACK = 1500;
    const CASH_BLINDS = [5, 10];
    const CASH_BUYIN = 1000;

    // ---------------------------------------------------------------
    // the rng lives in the table: mulberry32, one uint32 of state
    // ---------------------------------------------------------------
    function rand(st) {
        let t = (st.rng = (st.rng + 0x6D2B79F5) >>> 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function hash32(a, b, c, d) {
        let t = (Math.imul(a ^ 0x85EBCA6B, 31) + Math.imul(b + 1, 0x9E3779B1) + Math.imul(c + 7, 0xC2B2AE35) + (d | 0)) >>> 0;
        t = Math.imul(t ^ (t >>> 16), 0x45D9F3B);
        t = Math.imul(t ^ (t >>> 16), 0x45D9F3B);
        return (t ^ (t >>> 16)) >>> 0;
    }
    // a bot's coin, from what is public: the same on the host and in a view
    function coin(st, seat, k) { return hash32(st.seed, st.evN, seat, k || 0) / 4294967296; }
    // a small private stream for the bots' sampling, seeded by a coin
    function stream(seed) {
        let s = seed >>> 0;
        return () => {
            let t = (s = (s + 0x6D2B79F5) >>> 0);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // ---------------------------------------------------------------
    // the evaluator: any 5, 6 or 7 cards to one number, bigger is better.
    // category * 16^5 + five ranks, most important first
    // ---------------------------------------------------------------
    const RC = new Int8Array(15), SC = new Int8Array(4), SM = new Int32Array(4);
    const B16 = [65536, 4096, 256, 16, 1];
    function straightHigh(m) {
        if (m & (1 << 14)) m |= 2;               // the ace plays low too: the wheel
        for (let h = 14; h >= 5; h--) if (((m >> (h - 4)) & 31) === 31) return h;
        return 0;
    }
    function pack(cat, a, b, c, d, e) {
        return cat * 1048576 + (a | 0) * 65536 + (b | 0) * 4096 + (c | 0) * 256 + (d | 0) * 16 + (e | 0);
    }
    function evaluate(cards) {
        RC.fill(0); SC.fill(0); SM.fill(0);
        let mask = 0;
        for (let i = 0; i < cards.length; i++) {
            const c = cards[i], r = (c % 13) + 2, s = (c / 13) | 0;
            RC[r]++; SC[s]++; SM[s] |= 1 << r; mask |= 1 << r;
        }
        let fs = -1;
        for (let s = 0; s < 4; s++) if (SC[s] >= 5) fs = s;
        if (fs >= 0) {
            const sf = straightHigh(SM[fs]);
            if (sf) return pack(8, sf);
        }
        let q = 0, t1 = 0, t2 = 0, p1 = 0, p2 = 0, p3 = 0;
        for (let r = 14; r >= 2; r--) {
            const n = RC[r];
            if (n === 4) q = r;
            else if (n === 3) { if (!t1) t1 = r; else if (!t2) t2 = r; }
            else if (n === 2) { if (!p1) p1 = r; else if (!p2) p2 = r; else if (!p3) p3 = r; }
        }
        // the highest ranks left over, skipping the ones already used
        const kick = (n, x, y, z) => {
            const out = [];
            for (let r = 14; r >= 2 && out.length < n; r--) if (RC[r] && r !== x && r !== y && r !== z) out.push(r);
            return out;
        };
        if (q) { const k = kick(1, q); return pack(7, q, k[0]); }
        if (t1 && (t2 || p1)) return pack(6, t1, Math.max(t2, p1));
        if (fs >= 0) {
            const out = [];
            for (let r = 14; r >= 2 && out.length < 5; r--) if (SM[fs] & (1 << r)) out.push(r);
            return pack(5, out[0], out[1], out[2], out[3], out[4]);
        }
        const st = straightHigh(mask);
        if (st) return pack(4, st);
        if (t1) { const k = kick(2, t1); return pack(3, t1, k[0], k[1]); }
        if (p1 && p2) { const k = kick(1, p1, p2); return pack(2, p1, p2, k[0]); }
        if (p1) { const k = kick(3, p1); return pack(1, p1, k[0], k[1], k[2]); }
        const k = kick(5);
        return pack(0, k[0], k[1], k[2], k[3], k[4]);
    }
    const categoryOf = v => Math.floor(v / 1048576);
    const rankAt = (v, i) => Math.floor(v / B16[i]) % 16;
    function handName(v) {
        const cat = categoryOf(v), a = rankAt(v, 0), b = rankAt(v, 1);
        switch (cat) {
            case 8: return a === 14 ? 'royal flush' : 'straight flush, ' + RANK_WORD[a] + ' high';
            case 7: return 'four ' + RANK_PLURAL(a);
            case 6: return RANK_PLURAL(a) + ' full of ' + RANK_PLURAL(b);
            case 5: return 'flush, ' + RANK_WORD[a] + ' high';
            case 4: return a === 5 ? 'straight, the wheel' : 'straight, ' + RANK_WORD[a] + ' high';
            case 3: return 'three ' + RANK_PLURAL(a);
            case 2: return 'two pair, ' + RANK_PLURAL(a) + ' and ' + RANK_PLURAL(b);
            case 1: return 'a pair of ' + RANK_PLURAL(a);
            default: return RANK_WORD[a] + ' high';
        }
    }
    // the five cards that make the hand, for the table to lift
    function bestFive(cards) {
        if (cards.length <= 5) return cards.slice();
        let best = -1, pick = null;
        const n = cards.length, idx = [0, 1, 2, 3, 4];
        (function rec(start, depth) {
            if (depth === 5) {
                const five = idx.map(i => cards[i]);
                const v = evaluate(five);
                if (v > best) { best = v; pick = five; }
                return;
            }
            for (let i = start; i <= n - (5 - depth); i++) { idx[depth] = i; rec(i + 1, depth + 1); }
        })(0, 0);
        return pick;
    }

    // ---------------------------------------------------------------
    // preflop strength: every one of the 1326 starting hands gets a place
    // between 0 (seven-two off) and 1 (two aces), by a points formula
    // ---------------------------------------------------------------
    function chen(a, b) {
        const hi = Math.max(rankOf(a), rankOf(b)), lo = Math.min(rankOf(a), rankOf(b));
        const base = r => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
        let p = base(hi);
        if (hi === lo) return Math.max(5, p * 2);
        if (suitOf(a) === suitOf(b)) p += 2;
        const gap = hi - lo - 1;
        p -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
        if (gap <= 1 && hi < 12) p += 1;
        return p;
    }
    const PRE = (function () {
        const all = [];
        for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) all.push(chen(a, b) + (Math.max(rankOf(a), rankOf(b)) + Math.min(rankOf(a), rankOf(b)) / 15) / 100);
        const sorted = all.slice().sort((x, y) => x - y);
        const place = new Map();
        sorted.forEach((v, i) => { if (!place.has(v)) place.set(v, i); });
        const table = new Float32Array(52 * 52);
        let k = 0;
        for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) {
            const v = all[k++];
            let last = place.get(v);
            while (last + 1 < sorted.length && sorted[last + 1] === v) last++;
            const p = ((place.get(v) + last) / 2 + 0.5) / sorted.length;
            table[a * 52 + b] = table[b * 52 + a] = p;
        }
        return table;
    })();
    const preflopPct = (a, b) => PRE[a * 52 + b];

    // ---------------------------------------------------------------
    // a table
    // ---------------------------------------------------------------
    // o: { seats: [{id, name, bot, char}], seed, mode: 'cash'|'tourney'|'lesson',
    //      stack, blinds: [sb, bb], deck: [preset cards for the first hand], button }
    function newTable(o) {
        o = o || {};
        const seed = o.seed >>> 0;
        const mode = o.mode === 'tourney' || o.mode === 'lesson' ? o.mode : 'cash';
        const blinds = Array.isArray(o.blinds) ? o.blinds : mode === 'tourney' ? LEVELS[0] : CASH_BLINDS;
        const stack = Math.max(1, Math.floor(+o.stack || (mode === 'tourney' ? TOURNEY_STACK : CASH_BUYIN)));
        const seats = (o.seats || []).slice(0, MAX_SEATS).map(p => ({
            id: String(p.id || ''), name: String(p.name || 'player').slice(0, 16), bot: !!p.bot,
            char: p.char ? String(p.char) : '', stack: Math.floor(+p.stack || stack), out: false, tilt: 0,
            buyins: 1
        }));
        const st = {
            // the deck's rng starts from a secret the host keeps; the seed is public
            // (the bots' coins) and must not be enough to rebuild a deck
            v: 1, game: 'poker', seed, rng: (o.secret === undefined ? hash32(seed, 1, 2, 3) : o.secret >>> 0) || 1, mode,
            seats, sb: blinds[0] | 0, bb: blinds[1] | 0, level: 0, levelHands: o.levelHands || LEVEL_HANDS,
            buyin: stack, handNo: 0, button: Number.isInteger(o.button) ? o.button - 1 : -1,
            hand: null, preset: Array.isArray(o.deck) ? o.deck.slice() : null,
            evN: 0, log: [], over: false, winner: -1, place: []
        };
        if (st.button < -1 || st.button >= seats.length) st.button = -1;
        return st;
    }
    function ev(st, e) {
        e.n = ++st.evN;
        st.log.push(e);
        if (st.log.length > 80) st.log.splice(0, st.log.length - 80);
    }
    function shuffled(st) {
        const d = [];
        for (let i = 0; i < 52; i++) d.push(i);
        for (let i = 51; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
        return d;
    }
    const inPlay = (st, i) => !st.seats[i].out && !st.seats[i].sitout && st.seats[i].stack > 0;
    function nextFrom(st, i, ok) {
        const n = st.seats.length;
        for (let k = 1; k <= n; k++) { const j = (i + k + n) % n; if (ok(j)) return j; }
        return -1;
    }
    const live = (h, i) => h.dealt[i] && !h.folded[i];
    const canAct = (h, i) => live(h, i) && !h.allin[i];
    const totalPot = h => h.contrib.reduce((a, b) => a + b, 0);

    // between hands: the busted leave, the blinds rise, the button moves
    function startHand(st) {
        const n = st.seats.length;
        st.seats.forEach((p, i) => {
            if (p.stack > 0 || p.out) return;
            if (st.mode === 'tourney') {
                p.out = true;
                st.place.unshift(i);
                ev(st, { e: 'bust', s: i, place: n - st.place.length + 1 });
            } else if (p.bot) {
                p.stack = st.buyin; p.buyins++;
                ev(st, { e: 'rebuy', s: i, amt: st.buyin });
            } else if (!p.sitout) {
                p.sitout = true;
                ev(st, { e: 'sitout', s: i });
            }
        });
        if (st.mode === 'tourney' && st.handNo > 0 && st.handNo % st.levelHands === 0 && st.level < LEVELS.length - 1) {
            st.level++;
            st.sb = LEVELS[st.level][0]; st.bb = LEVELS[st.level][1];
            ev(st, { e: 'level', level: st.level, sb: st.sb, bb: st.bb });
        }
        const players = st.seats.map((p, i) => i).filter(i => inPlay(st, i));
        if (players.length < 2) {
            st.hand = null;
            if (st.mode === 'tourney' || players.length === 1 && st.seats.every((p, i) => i === players[0] || p.out)) {
                st.over = true;
                st.winner = players.length ? players[0] : -1;
                if (players.length) st.place.unshift(players[0]);
                ev(st, { e: 'over', s: st.winner });
            } else ev(st, { e: 'wait' });
            return false;
        }
        st.handNo++;
        st.button = nextFrom(st, st.button, i => inPlay(st, i));
        const heads = players.length === 2;
        const sbSeat = heads ? st.button : nextFrom(st, st.button, i => inPlay(st, i));
        const bbSeat = nextFrom(st, sbSeat, i => inPlay(st, i));
        let deck;
        if (st.preset) {
            const rest = shuffled(st).filter(c => !st.preset.includes(c));
            deck = st.preset.concat(rest);
            st.preset = null;
        } else deck = shuffled(st);
        const h = {
            no: st.handNo, deck, board: [], hole: [], dealt: [], folded: [], allin: [], bet: [], contrib: [], actedAt: [],
            shown: [], mucked: [], street: 0, stage: 'bet', cur: 0, minRaise: st.bb, turn: -1, lastAgg: -1,
            sbSeat, bbSeat, button: st.button, results: null, best: [], vpip: [], pfr: [], startStack: []
        };
        for (let i = 0; i < n; i++) {
            h.dealt[i] = inPlay(st, i); h.folded[i] = false; h.allin[i] = false; h.bet[i] = 0; h.contrib[i] = 0;
            h.actedAt[i] = -1; h.shown[i] = false; h.mucked[i] = false; h.hole[i] = null; h.best[i] = 0;
            h.vpip[i] = false; h.pfr[i] = false; h.startStack[i] = st.seats[i].stack;
        }
        st.hand = h;
        // two cards each, one at a time, from the seat after the button
        for (let round = 0; round < 2; round++) {
            let i = st.button;
            for (let k = 0; k < players.length; k++) {
                i = nextFrom(st, i, j => h.dealt[j]);
                (h.hole[i] = h.hole[i] || []).push(h.deck.shift());
            }
        }
        st.seats.forEach(p => { if (p.tilt > 0) p.tilt--; });
        ev(st, { e: 'hand', no: st.handNo, button: st.button, sb: sbSeat, bb: bbSeat, sbAmt: st.sb, bbAmt: st.bb });
        post(st, sbSeat, st.sb, 'sb');
        post(st, bbSeat, st.bb, 'bb');
        h.cur = st.bb;
        h.minRaise = st.bb;
        h.turn = nextFrom(st, bbSeat, i => canAct(h, i));
        // everybody but one is all in from the blinds: nothing to decide
        if (!roundOpen(st)) closeRound(st);
        return true;
    }
    function post(st, i, amt, kind) {
        const h = st.hand, p = st.seats[i];
        const a = Math.min(amt, p.stack);
        p.stack -= a; h.bet[i] += a; h.contrib[i] += a;
        if (!p.stack) h.allin[i] = true;
        ev(st, { e: 'blind', s: i, kind, amt: a });
    }

    // what this seat may do now, or null
    function legal(st, i) {
        const h = st.hand;
        if (!h || h.stage !== 'bet' || h.turn !== i || !canAct(h, i)) return null;
        const p = st.seats[i];
        const toCall = Math.min(h.cur - h.bet[i], p.stack);
        const all = h.bet[i] + p.stack;                      // everything, as a total for this street
        // a seat that already acted may raise again only if a full raise came since
        const reopened = h.actedAt[i] < 0 || h.cur - h.actedAt[i] >= h.minRaise;
        const moreThanCall = p.stack > h.cur - h.bet[i];
        const canRaise = reopened && moreThanCall && h.dealt.some((d, j) => j !== i && canAct(h, j));
        const minTo = h.cur === 0 ? Math.min(all, st.bb) : Math.min(all, h.cur + h.minRaise);
        return {
            fold: toCall > 0, check: toCall === 0, call: toCall > 0 ? toCall : 0,
            raise: canRaise, bet: h.cur === 0, minTo, maxTo: all, cur: h.cur, pot: totalPot(h)
        };
    }
    // a guest's word is read before it is believed
    function readAction(d) {
        if (!d || typeof d !== 'object') return null;
        if (d.t === 'fold' || d.t === 'check' || d.t === 'call') return { t: d.t };
        if (d.t === 'raise' && Number.isInteger(d.to) && d.to > 0 && d.to < 1e9) return { t: 'raise', to: d.to };
        if (d.t === 'allin') return { t: 'allin' };
        return null;
    }
    // a: {t: 'fold'|'check'|'call'|'raise'|'allin', to}
    function act(st, i, a) {
        const L = legal(st, i);
        if (!L || !a) return false;
        const h = st.hand, p = st.seats[i];
        let t = a.t;
        if (t === 'allin') t = p.stack + h.bet[i] > h.cur && L.raise ? 'raise' : 'call';
        let to = t === 'raise' ? (a.t === 'allin' ? L.maxTo : a.to | 0) : 0;
        if (t === 'fold') {
            if (!L.fold) return false;
            h.folded[i] = true;
            h.actedAt[i] = h.cur;
            ev(st, { e: 'act', s: i, a: 'fold', st: h.street, tell: a.tell ? 1 : 0 });
        } else if (t === 'check') {
            if (!L.check) return false;
            h.actedAt[i] = h.cur;
            ev(st, { e: 'act', s: i, a: 'check', st: h.street, tell: a.tell ? 1 : 0 });
        } else if (t === 'call') {
            if (!L.call) {
                if (a.t === 'allin' && L.check) { h.actedAt[i] = h.cur; ev(st, { e: 'act', s: i, a: 'check', st: h.street }); }
                else return false;
            } else {
                const amt = L.call;
                p.stack -= amt; h.bet[i] += amt; h.contrib[i] += amt;
                if (!p.stack) h.allin[i] = true;
                h.actedAt[i] = h.cur;
                if (h.street === 0) h.vpip[i] = true;
                ev(st, { e: 'act', s: i, a: h.allin[i] ? 'allin' : 'call', amt, to: h.bet[i], st: h.street, tell: a.tell ? 1 : 0 });
            }
        } else if (t === 'raise') {
            if (!L.raise) return false;
            if (to > L.maxTo) to = L.maxTo;
            if (to < L.minTo && to !== L.maxTo) return false;
            if (to <= h.cur) return false;
            const amt = to - h.bet[i];
            const inc = to - h.cur;
            const wasBet = h.cur === 0;
            p.stack -= amt; h.bet[i] = to; h.contrib[i] += amt;
            if (!p.stack) h.allin[i] = true;
            if (inc >= h.minRaise) h.minRaise = inc;           // a full raise: this is the new size
            h.cur = to;
            h.actedAt[i] = to;
            h.lastAgg = i;
            if (h.street === 0) { h.vpip[i] = true; h.pfr[i] = true; }
            ev(st, { e: 'act', s: i, a: h.allin[i] ? 'allin' : wasBet ? 'bet' : 'raise', amt, to, st: h.street, tell: a.tell ? 1 : 0 });
        } else return false;
        // one seat left: it takes the lot without showing
        const alive = h.dealt.map((d, j) => j).filter(j => live(h, j));
        if (alive.length === 1) { returnUncalled(st); finishFold(st, alive[0]); return true; }
        if (roundOpen(st)) h.turn = nextFrom(st, i, j => canAct(h, j) && (h.actedAt[j] < 0 || h.bet[j] < h.cur));
        else closeRound(st);
        return true;
    }
    // somebody still has to act on this street
    function roundOpen(st) {
        const h = st.hand;
        const actors = h.dealt.map((d, j) => j).filter(j => canAct(h, j));
        if (!actors.length) return false;
        if (actors.length === 1) {
            const j = actors[0];
            // the last one with chips only acts if there is something to call
            return h.bet[j] < h.cur || (h.actedAt[j] < 0 && h.cur > h.bet[j]);
        }
        return actors.some(j => h.actedAt[j] < 0 || h.bet[j] < h.cur);
    }
    // the most anyone else put in is all a bet can win: the rest goes back
    function returnUncalled(st) {
        const h = st.hand;
        let top = -1, topAmt = -1, second = 0;
        h.contrib.forEach((c, j) => {
            if (!h.dealt[j]) return;
            if (c > topAmt) { second = Math.max(second, topAmt); topAmt = c; top = j; }
            else second = Math.max(second, c);
        });
        if (top >= 0 && topAmt > second) {
            const back = topAmt - second;
            h.contrib[top] -= back;
            h.bet[top] = Math.max(0, h.bet[top] - back);
            st.seats[top].stack += back;
            ev(st, { e: 'return', s: top, amt: back });
        }
    }
    function closeRound(st) {
        const h = st.hand;
        h.turn = -1;
        h.bet = h.bet.map(() => 0);
        const actors = h.dealt.map((d, j) => j).filter(j => canAct(h, j));
        const alive = h.dealt.map((d, j) => j).filter(j => live(h, j));
        if (h.street === 3) { returnUncalled(st); h.stage = 'show'; ev(st, { e: 'collect' }); return; }
        if (actors.length <= 1 && alive.length > 1) {
            // all in: the cards go face up and the board runs out
            returnUncalled(st);
            alive.forEach(j => { h.shown[j] = true; });
            if (!h.allShown) ev(st, { e: 'allin-show', who: alive.slice(), cards: alive.map(j => h.hole[j]) });
            h.allShown = true;
        }
        h.stage = 'deal';
        ev(st, { e: 'collect' });
    }
    // the table's clock: deal the next street, show down, pay, deal again
    function advance(st) {
        if (st.over) return false;
        const h = st.hand;
        if (!h || h.stage === 'done') return startHand(st);
        if (h.stage === 'deal') {
            h.deck.shift();                                   // burn one
            const k = h.street === 0 ? 3 : 1;
            const cards = h.deck.splice(0, k);
            h.board.push(...cards);
            h.street++;
            h.cur = 0; h.minRaise = st.bb; h.lastAggStreet = h.lastAgg; h.lastAgg = -1;
            h.actedAt = h.actedAt.map(() => -1);
            ev(st, { e: 'street', street: h.street, cards });
            const actors = h.dealt.map((d, j) => j).filter(j => canAct(h, j));
            if (actors.length >= 2) {
                h.stage = 'bet';
                h.turn = nextFrom(st, h.button, j => canAct(h, j));
            } else if (h.street === 3) { h.stage = 'show'; }
            else h.stage = 'deal';
            return true;
        }
        if (h.stage === 'show') { showdown(st); return true; }
        if (h.stage === 'paid') { h.stage = 'done'; return true; }
        return false;
    }
    function finishFold(st, w) {
        const h = st.hand;
        const pot = totalPot(h);
        st.seats[w].stack += pot;
        h.results = [{ amt: pot, winners: [w], shares: [pot], hand: '' }];
        h.turn = -1; h.stage = 'paid';
        h.bet = h.bet.map(() => 0);
        ev(st, { e: 'win', s: w, amt: pot, pot: 0, uncontested: 1 });
        afterHand(st);
    }
    // the pots: one per level of contribution, each to the best hand that paid into it
    function pots(h) {
        const levels = [...new Set(h.contrib.filter((c, j) => h.dealt[j] && c > 0))].sort((a, b) => a - b);
        const out = [];
        let prev = 0;
        for (const lv of levels) {
            let amt = 0;
            h.contrib.forEach((c, j) => { if (h.dealt[j]) amt += Math.max(0, Math.min(c, lv) - prev); });
            const elig = h.dealt.map((d, j) => j).filter(j => live(h, j) && h.contrib[j] >= lv);
            if (amt > 0) {
                if (elig.length) out.push({ amt, elig });
                else if (out.length) out[out.length - 1].amt += amt;   // nobody left at this level: it rides with the one below
            }
            prev = lv;
        }
        // pots with the same people in them are one pot
        const merged = [];
        for (const p of out) {
            const last = merged[merged.length - 1];
            if (last && last.elig.join() === p.elig.join()) last.amt += p.amt;
            else merged.push({ amt: p.amt, elig: p.elig.slice() });
        }
        return merged;
    }
    function showdown(st) {
        const h = st.hand, n = st.seats.length;
        const alive = h.dealt.map((d, j) => j).filter(j => live(h, j));
        alive.forEach(j => { h.best[j] = evaluate(h.hole[j].concat(h.board)); });
        const ps = pots(h);
        // who shows first: the last to bet or raise on the river, else the first after the button
        const first = h.lastAgg >= 0 && live(h, h.lastAgg) ? h.lastAgg : nextFrom(st, h.button, j => live(h, j));
        const order = [];
        for (let k = 0, j = first; k < n; k++, j = (j + 1) % n) if (live(h, j)) order.push(j);
        const shownBest = ps.map(() => -1);
        for (const j of order) {
            let show = h.shown[j];
            ps.forEach((p, pi) => {
                if (!p.elig.includes(j)) return;
                if (h.best[j] >= shownBest[pi]) show = true;
            });
            if (show) {
                ps.forEach((p, pi) => { if (p.elig.includes(j)) shownBest[pi] = Math.max(shownBest[pi], h.best[j]); });
                h.shown[j] = true;
                ev(st, { e: 'show', s: j, cards: h.hole[j].slice(), hand: handName(h.best[j]), cat: categoryOf(h.best[j]) });
            } else {
                h.mucked[j] = true;
                ev(st, { e: 'muck', s: j });
            }
        }
        // pay, the odd chip to the first winner after the button
        h.results = [];
        const won = new Array(n).fill(0);
        ps.forEach((p, pi) => {
            const top = Math.max(...p.elig.map(j => h.best[j]));
            const winners = p.elig.filter(j => h.best[j] === top);
            const byButton = [];
            for (let k = 1; k <= n; k++) { const j = (h.button + k) % n; if (winners.includes(j)) byButton.push(j); }
            const share = Math.floor(p.amt / winners.length);
            let odd = p.amt - share * winners.length;
            const shares = byButton.map(() => share);
            for (let k = 0; odd > 0; k++, odd--) shares[k % shares.length]++;
            byButton.forEach((j, k) => { st.seats[j].stack += shares[k]; won[j] += shares[k]; });
            h.results.push({ amt: p.amt, winners: byButton, shares, hand: handName(top), side: pi > 0 });
            ev(st, { e: 'win', s: byButton[0], who: byButton, shares, amt: p.amt, pot: pi, hand: handName(top), cat: categoryOf(top), split: byButton.length > 1 ? 1 : 0 });
        });
        // a bad beat: a big hand, beaten, at a showdown
        alive.forEach(j => {
            const cat = categoryOf(h.best[j]);
            if (won[j] === 0 && (cat >= 3 || cat === 2 && h.contrib[j] >= h.startStack[j] * 0.3)) {
                if (st.seats[j].char === 'crazyjoe') st.seats[j].tilt = 4;
                ev(st, { e: 'badbeat', s: j, hand: handName(h.best[j]) });
            }
        });
        h.turn = -1; h.stage = 'paid';
        afterHand(st);
    }
    function afterHand(st) {
        ev(st, { e: 'paid', no: st.hand.no });
    }

    // ---------------------------------------------------------------
    // what one seat may see
    // ---------------------------------------------------------------
    function view(st, seat) {
        const v = JSON.parse(JSON.stringify(st));
        delete v.rng; delete v.preset;
        v.me = seat;
        const h = v.hand;
        if (h) {
            delete h.deck;
            h.hole = h.hole.map((c, j) => (c && (j === seat || h.shown[j]) ? c : c ? [-1, -1] : null));
            h.best = h.best.map((b, j) => (j === seat || h.shown[j] ? b : 0));
        }
        return v;
    }
    // somebody walked out: a bot plays on in their seat
    function seatBot(st, seat, char) {
        const p = st.seats[seat];
        if (!p || p.bot) return false;
        p.bot = true; p.left = true;
        if (char) p.char = char;
        ev(st, { e: 'left', s: seat });
        return true;
    }
    function seatBack(st, seat) {
        const p = st.seats[seat];
        if (!p || !p.left) return false;
        p.bot = false; delete p.left; p.char = '';
        ev(st, { e: 'back', s: seat });
        return true;
    }
    // the one who took it without a showdown may turn the cards over anyway
    function flash(st, seat) {
        const h = st.hand;
        if (!h || h.stage !== 'paid' || h.shown[seat] || !h.results || h.results.length !== 1 || h.results[0].winners[0] !== seat) return false;
        h.shown[seat] = true;
        ev(st, { e: 'show', s: seat, cards: h.hole[seat].slice(), hand: h.board.length >= 3 ? handName(evaluate(h.hole[seat].concat(h.board))) : '', flash: 1 });
        return true;
    }
    // cash table: the person at seat sits back in with fresh chips
    function rebuy(st, seat, amt) {
        const p = st.seats[seat];
        if (!p || st.mode !== 'cash' || p.stack > 0 && !p.sitout) return false;
        if (st.hand && st.hand.dealt[seat] && st.hand.stage !== 'done' && st.hand.stage !== 'paid') return false;
        p.stack += Math.max(1, amt | 0); p.sitout = false; p.buyins++;
        ev(st, { e: 'rebuy', s: seat, amt: amt | 0 });
        return true;
    }

    // ---------------------------------------------------------------
    // the bots
    // ---------------------------------------------------------------
    // equity against `opps` random hands, by sampling
    function equity(hole, board, opps, n, rnd, known) {
        const used = new Uint8Array(52);
        hole.forEach(c => { used[c] = 1; });
        board.forEach(c => { used[c] = 1; });
        if (known) known.forEach(c => { if (c >= 0) used[c] = 1; });
        const rest = [];
        for (let c = 0; c < 52; c++) if (!used[c]) rest.push(c);
        const need = 5 - board.length;
        let win = 0;
        const deck = rest.slice();
        const mine = hole.concat(board), other = [0, 0].concat(board);
        for (let s = 0; s < n; s++) {
            // partial shuffle of what we need
            const take = need + opps * 2;
            for (let k = 0; k < take; k++) { const j = k + Math.floor(rnd() * (deck.length - k)); const t = deck[k]; deck[k] = deck[j]; deck[j] = t; }
            for (let k = 0; k < need; k++) { mine[2 + board.length + k] = deck[k]; other[2 + board.length + k] = deck[k]; }
            const me = evaluate(mine);
            let best = 0, ties = 0;
            for (let o = 0; o < opps; o++) {
                other[0] = deck[need + o * 2]; other[1] = deck[need + o * 2 + 1];
                const v = evaluate(other);
                if (v > best) { best = v; ties = 0; }
                if (v === best) ties++;
            }
            if (me > best) win += 1;
            else if (me === best) win += 1 / (ties + 1);
        }
        return win / n;
    }
    // outs to a flush or a straight, for the ones who chase
    function draws(hole, board) {
        if (board.length >= 5) return 0;
        const cards = hole.concat(board);
        const sc = [0, 0, 0, 0];
        cards.forEach(c => sc[suitOf(c)]++);
        let outs = 0;
        if (Math.max(...sc) === 4) outs += 9;
        let m = 0;
        cards.forEach(c => { m |= 1 << rankOf(c); });
        if (m & (1 << 14)) m |= 2;
        for (let h = 14; h >= 5; h--) {
            const w = (m >> (h - 4)) & 31;
            let bits = 0;
            for (let b = 0; b < 5; b++) if (w & (1 << b)) bits++;
            if (bits === 4) { outs += (w === 15 || w === 30) ? 8 : 4; break; }
        }
        return Math.min(15, outs);
    }
    // how each one plays. vpip/pfr are the share of hands to enter and to raise
    const STYLE = {
        reed: { vpip: 0.19, pfr: 0.16, bluff: 0.025, bluffBig: true, value: 0.6, slow: 0.04, cr: 0.08, loose: 0.0, chase: 0.1, size: 0.7, aggr: 0.95, tight: 1.35, limp: 0, tellStrong: 0.85, tellFalse: 0.04 },
        dot98: { vpip: 0.52, pfr: 0.38, bluff: 0.36, value: 0.5, slow: 0.0, cr: 0.12, loose: 0.08, chase: 0.35, size: 0.85, aggr: 0.95, tight: 0.95, limp: 1 },
        patron: { vpip: 0.28, pfr: 0.13, bluff: 0.1, value: 0.56, slow: 0.65, cr: 0.55, loose: 0.04, chase: 0.25, size: 0.6, aggr: 0.5, tight: 1.05, limp: 1 },
        // joe: in too many pots, bluffs far too often, hard to push off one
        crazyjoe: { vpip: 0.44, pfr: 0.24, bluff: 0.28, value: 0.55, slow: 0.05, cr: 0.06, loose: 0.25, chase: 0.7, size: 0.75, aggr: 0.9, tight: 0.8, limp: 1 },
        plain: { vpip: 0.26, pfr: 0.14, bluff: 0.08, value: 0.6, slow: 0.1, cr: 0.1, loose: 0.08, chase: 0.3, size: 0.6, aggr: 0.5, tight: 1, limp: 1 }
    };
    function styleOf(st, i) {
        const p = st.seats[i];
        const base = STYLE[p.char] || STYLE.plain;
        if (!p.tilt) return base;
        // tilted: looser, stickier, a little wilder, for a few hands
        return Object.assign({}, base, { vpip: Math.min(0.85, base.vpip + 0.22), loose: base.loose + 0.3, bluff: base.bluff + 0.08, chase: 1 });
    }
    const roundTo = (x, unit) => Math.max(unit, Math.round(x / unit) * unit);
    // seats from the button: 0 the button, 1 small blind... the later the better
    function lateness(st, i) {
        const h = st.hand, n = st.seats.length;
        const order = [];
        for (let k = 1; k <= n; k++) { const j = (h.button + k) % n; if (h.dealt[j]) order.push(j); }
        return order.indexOf(i) / Math.max(1, order.length - 1);
    }
    // the bot's move: {t, to, tell}
    function bot(st, i) {
        const L = legal(st, i);
        if (!L) return null;
        const h = st.hand, p = st.seats[i];
        const S = styleOf(st, i);
        const c = k => coin(st, i, k);
        const hole = h.hole[i];
        const opps = h.dealt.filter((d, j) => j !== i && live(h, j)).length;
        const pot = L.pot;
        const toCall = L.call;
        const bb = st.bb;
        const raiseTo = x => {
            const to = Math.max(L.minTo, Math.min(L.maxTo, roundTo(x, Math.max(1, Math.floor(bb / 2)))));
            return { t: 'raise', to };
        };
        const callOrCheck = () => (L.check ? { t: 'check' } : { t: 'call' });
        const foldOrCheck = () => (L.check ? { t: 'check' } : { t: 'fold' });
        if (h.street === 0) {
            const pct = preflopPct(hole[0], hole[1]);
            const late = lateness(st, i);
            const raised = h.cur > bb;
            const jitter = (c(1) - 0.5) * 0.1;
            // the share of hands this seat plays from here
            let play = S.vpip * (0.8 + late * 0.45) + jitter;
            let open = S.pfr * (0.8 + late * 0.45) + jitter * 0.5;
            const big = h.cur / bb;
            if (raised) { play *= big > 8 ? 0.45 : 0.75; open *= 0.35; }
            const strength = pct;
            let a;
            if (strength >= 1 - open && L.raise) {
                const size = raised ? h.cur * (2.6 + c(2) * 0.8) : bb * (2.5 + c(2) * 1.5) + bb * opps * 0.25;
                a = (strength > 0.985 && c(3) < S.slow) ? callOrCheck() : raiseTo(size);
            } else if (strength >= 1 - play) a = callOrCheck();
            else if (L.check) a = { t: 'check' };
            else if (S.limp && toCall <= bb / 2 && strength > 0.35) a = { t: 'call' };
            else a = { t: 'fold' };
            // a short stack facing a lot: all in or out
            if (a.t === 'call' && toCall >= p.stack * 0.6 && strength < 0.85 - S.loose * 0.3) a = { t: 'fold' };
            if (p.stack <= bb * 8 && strength >= 1 - play * 0.8 && L.raise) a = { t: 'allin' };
            return tellFor(st, i, a, strength > 0.93);
        }
        // after the flop: how often this wins, against how much it costs
        const rnd = stream(hash32(st.seed, st.evN, i, 77));
        const eq = equity(hole, h.board, Math.min(opps, 4), 160, rnd);
        const outs = draws(hole, h.board);
        const odds = toCall / (pot + toCall || 1);
        const strong = eq >= S.value + (opps - 1) * -0.06;
        const monster = eq >= 0.85;
        const facing = toCall > 0;
        let a;
        if (!facing) {
            if (strong) {
                // the patron checks the monsters and waits for somebody to bet into her
                if ((monster && c(5) < S.slow) || (c(6) < S.cr && opps > 0 && lateness(st, i) < 0.6)) a = { t: 'check', trap: 1 };
                else if (L.raise && c(4) < 0.55 + S.aggr * 0.45) a = raiseTo(pot * (S.size + c(7) * 0.3));
                else a = { t: 'check' };
            } else if (eq > 0.5 && c(8) < S.aggr * 0.45 + S.bluff) a = L.raise ? raiseTo(pot * S.size * 0.8) : { t: 'check' };
            else if (c(9) < S.bluff * (opps <= 2 ? 1 : 0.6)) {
                // the rare one from the captain goes in big
                a = L.raise ? (S.bluffBig ? raiseTo(pot * (1.2 + c(10) * 0.6)) : raiseTo(pot * (0.5 + c(10) * 0.4))) : { t: 'check' };
                if (a.t === 'raise') a.bluff = 1;
            } else a = { t: 'check' };
        } else {
            const priceOk = eq > odds * S.tight * (1 - S.loose * 0.6);
            const chasing = outs >= 8 && h.street < 3 && c(11) < S.chase && toCall <= pot * (0.6 + S.chase);
            if (strong && L.raise && c(12) < S.aggr * 0.75 + S.cr * 0.5) {
                a = monster && c(13) < S.slow * 0.5 ? { t: 'call' } : raiseTo(h.cur * 2.5 + pot * 0.5);
            } else if (strong || priceOk || chasing) a = { t: 'call' };
            else if (c(14) < S.loose * 0.8) a = { t: 'call' };
            else if (L.raise && c(15) < S.bluff * 0.5) { a = raiseTo(h.cur * 3 + pot * 0.4); a.bluff = 1; }
            else a = { t: 'fold' };
            // a call that is most of the stack wants more than a hunch
            if (a.t === 'call' && toCall >= p.stack * 0.5 && eq < 0.45 - S.loose * 0.2 && !chasing) a = { t: 'fold' };
        }
        return tellFor(st, i, a, eq >= 0.78);
    }
    // the captain's beads: he clicks them when he likes his hand (mostly)
    function tellFor(st, i, a, strong) {
        const S = STYLE[st.seats[i].char];
        if (!S || !S.tellStrong) return a;
        const k = coin(st, i, 99);
        if (strong ? k < S.tellStrong : k < S.tellFalse) a.tell = 1;
        return a;
    }

    // the coach: one move and one line why, for the player's seat
    function advise(st, i, samples) {
        const L = legal(st, i);
        if (!L) return null;
        const h = st.hand;
        const hole = h.hole[i];
        const opps = h.dealt.filter((d, j) => j !== i && live(h, j)).length;
        const toCall = L.call;
        const pot = L.pot;
        const rnd = stream(hash32(st.seed, st.evN, i, 5150));
        const known = [];
        const eq = equity(hole, h.board, Math.min(opps, 5), samples || 400, rnd, known);
        const need = toCall / (pot + toCall || 1);
        const pctTxt = x => Math.round(x * 100) + '%';
        const outs = draws(hole, h.board);
        const strength = h.street === 0 ? 'your hand is in the top ' + pctTxt(1 - preflopPct(hole[0], hole[1]) + 0.005) + ' of starting hands' : 'you have ' + handName(evaluate(hole.concat(h.board)));
        if (h.street === 0) {
            const pct = preflopPct(hole[0], hole[1]);
            if (pct > 0.85 && L.raise) return { t: 'raise', to: Math.min(L.maxTo, Math.max(L.minTo, h.cur * 3)), eq, need, why: strength + '. raise and make them pay to see a flop.' };
            if (toCall === 0) return { t: 'check', eq, need, why: strength + '. checking is free.' };
            if (pct > 0.55 && toCall <= st.bb * 4) return { t: 'call', eq, need, why: strength + ', and it costs ' + toCall + ' to see the flop.' };
            return { t: 'fold', eq, need, why: strength + '. not worth ' + toCall + ' here.' };
        }
        if (toCall === 0) {
            if (eq > 0.6 && L.raise) return { t: 'raise', to: Math.min(L.maxTo, Math.max(L.minTo, Math.round(pot * 0.66))), eq, need, why: strength + ', about ' + pctTxt(eq) + ' to win. bet for value.' };
            return { t: 'check', eq, need, why: strength + ', about ' + pctTxt(eq) + ' to win. check and see.' };
        }
        const drawTxt = outs >= 8 ? ' (' + outs + ' outs)' : '';
        if (eq > 0.7 && L.raise) return { t: 'raise', to: Math.min(L.maxTo, Math.max(L.minTo, h.cur * 3)), eq, need, why: 'you win about ' + pctTxt(eq) + drawTxt + '. raise.' };
        if (eq >= need) return { t: 'call', eq, need, why: 'you win about ' + pctTxt(eq) + drawTxt + ' and the pot odds need ' + pctTxt(need) + '. call.' };
        return { t: 'fold', eq, need, why: 'you win about ' + pctTxt(eq) + drawTxt + ' but the pot odds need ' + pctTxt(need) + '. fold.' };
    }

    // the people at the table who are not bots
    const people = st => st.seats.map((p, i) => i).filter(i => !st.seats[i].bot);
    // whose move the table waits on: a seat, or -1 for the clock
    const waitingOn = st => (st.hand && st.hand.stage === 'bet' ? st.hand.turn : -1);

    const API = {
        SUIT_GLYPH, SUIT_NAME, RANK_LABEL, RANK_WORD, CATEGORY, LEVELS, LEVEL_HANDS, TOURNEY_STACK, CASH_BLINDS, CASH_BUYIN, MAX_SEATS, STYLE,
        suitOf, rankOf, card, label, evaluate, categoryOf, handName, bestFive, preflopPct, chen, equity, draws,
        newTable, legal, act, advance, view, bot, advise, readAction, seatBot, seatBack, rebuy, flash, pots, people, waitingOn, totalPot, coin
    };
    root.PK_SIM = API;
    if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

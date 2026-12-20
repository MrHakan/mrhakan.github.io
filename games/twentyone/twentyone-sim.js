// ===================================================================
// 21 98 — blackjack against the house, with no page in it
//
// A shoe of six decks (two, six or eight online) with a cut card three
// quarters of the way in: the round that reaches it is the last before a
// shuffle. Up to five spots. The dealer peeks under an ace or a ten for
// blackjack, stands on every 17 (soft too), and pays 3:2 for a blackjack.
// Hit, stand, double on any first two cards (after a split too), split
// pairs up to four hands, split aces take one card each. Insurance under an
// ace pays 2:1; a blackjack that takes it is even money.
//
// A card is a number 0..51 (rank = c % 13 + 2, suit = floor(c / 13)); the
// shoe holds each one `decks` times. Tens and faces count ten, aces one or
// eleven.
//
// A table is one JSON object with its rng inside. It changes only through
// act(st, seat, action) and advance(st) (deal, peek, the dealer's cards, pay,
// the next round). view(st, seat) never carries the shoe or the hole card.
// The running count (hi-lo) is kept from the cards everybody has seen.
// ===================================================================
(function (root) {
    'use strict';

    const SUIT_GLYPH = ['\u2663', '\u2666', '\u2665', '\u2660'];
    const RANK_LABEL = r => (r <= 10 ? String(r) : ['J', 'Q', 'K', 'A'][r - 11]);
    const suitOf = c => (c / 13) | 0;
    const rankOf = c => (c % 13) + 2;
    const card = (s, r) => s * 13 + r - 2;
    const label = c => RANK_LABEL(rankOf(c)) + SUIT_GLYPH[suitOf(c)];
    // what a card is worth: 2..10, faces 10, the ace 11 (or 1)
    const valueOf = c => { const r = rankOf(c); return r === 14 ? 11 : r > 10 ? 10 : r; };
    const hiLo = c => { const v = valueOf(c); return v <= 6 ? 1 : v >= 10 ? -1 : 0; };
    const MAX_SEATS = 5;
    const MAX_HANDS = 4;
    const DECKS = [6, 2, 8];
    const MIN_BET = 10, MAX_BET = 500, START_STACK = 1000;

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
    function coin(st, seat, k) { return hash32(st.seed, st.evN, seat, k || 0) / 4294967296; }

    // the total of a hand, and whether an ace still counts eleven in it
    function total(cards) {
        let t = 0, aces = 0;
        for (const c of cards) { const v = valueOf(c); t += v; if (v === 11) aces++; }
        while (t > 21 && aces) { t -= 10; aces--; }
        return { t, soft: aces > 0 };
    }
    const isBlackjack = (cards, split) => !split && cards.length === 2 && total(cards).t === 21;

    // ---------------------------------------------------------------
    // basic strategy: six decks, dealer stands on soft 17, double after a
    // split, no surrender, the dealer peeks. H hit, S stand, D double (else
    // hit), X double (else stand), P split
    // ---------------------------------------------------------------
    const UPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const row = s => s.split(' ');
    const HARD = {
        // up:   2   3   4   5   6   7   8   9   10  A
        5: row('H H H H H H H H H H'), 6: row('H H H H H H H H H H'), 7: row('H H H H H H H H H H'), 8: row('H H H H H H H H H H'),
        9: row('H D D D D H H H H H'),
        10: row('D D D D D D D D H H'),
        11: row('D D D D D D D D D H'),
        12: row('H H S S S H H H H H'),
        13: row('S S S S S H H H H H'), 14: row('S S S S S H H H H H'), 15: row('S S S S S H H H H H'), 16: row('S S S S S H H H H H'),
        17: row('S S S S S S S S S S')
    };
    const SOFT = {
        12: row('H H H H H H H H H H'),
        13: row('H H H D D H H H H H'), 14: row('H H H D D H H H H H'),
        15: row('H H D D D H H H H H'), 16: row('H H D D D H H H H H'),
        17: row('H D D D D H H H H H'),
        18: row('S X X X X S S H H H'),
        19: row('S S S S S S S S S S'), 20: row('S S S S S S S S S S'), 21: row('S S S S S S S S S S')
    };
    const PAIRS = {
        2: row('P P P P P P H H H H'), 3: row('P P P P P P H H H H'), 4: row('H H H P P H H H H H'),
        5: row('D D D D D D D D H H'), 6: row('P P P P P H H H H H'), 7: row('P P P P P P H H H H'),
        8: row('P P P P P P P P P P'), 9: row('P P P P P S P P S S'), 10: row('S S S S S S S S S S'),
        11: row('P P P P P P P P P P')
    };
    // the chart's cell for these cards against that up card
    function chartCell(cards, up) {
        const u = UPS.indexOf(valueOf(up));
        if (cards.length === 2 && valueOf(cards[0]) === valueOf(cards[1]) && rankOf(cards[0]) === rankOf(cards[1])) return { kind: 'pair', key: valueOf(cards[0]), a: PAIRS[valueOf(cards[0])][u] };
        const { t, soft } = total(cards);
        if (soft && t >= 12) return { kind: 'soft', key: t, a: SOFT[Math.min(21, t)][u] };
        return { kind: 'hard', key: t, a: HARD[Math.max(5, Math.min(17, t))][u] };
    }
    // the same cards read as a total, not as a pair
    function totalCell(cards, up) {
        const { t, soft } = total(cards);
        const u = UPS.indexOf(valueOf(up));
        return soft && t >= 12 ? SOFT[Math.min(21, t)][u] : HARD[Math.max(5, Math.min(17, t))][u];
    }
    // the move, given what is allowed right now
    function basic(cards, up, can) {
        let a = chartCell(cards, up).a;
        if (a === 'P' && !can.split) a = totalCell(cards, up);
        if (a === 'D') return can.double ? 'D' : 'H';
        if (a === 'X') return can.double ? 'D' : 'S';
        return a;
    }

    // ---------------------------------------------------------------
    // a table
    // ---------------------------------------------------------------
    // o: { seats: [{id, name, bot, char, stack}], seed, secret, decks, shoe: [preset order] }
    function newTable(o) {
        o = o || {};
        const seed = o.seed >>> 0;
        const decks = DECKS.includes(+o.decks) ? +o.decks : 6;
        const st = {
            v: 1, game: 'twentyone', seed, rng: (o.secret === undefined ? hash32(seed, 3, 2, 1) : o.secret >>> 0) || 1,
            decks, min: MIN_BET, max: MAX_BET, shoe: [], pos: 0, cutAt: 0, count: 0, shoeNo: 0,
            preset: Array.isArray(o.shoe) ? o.shoe.slice() : null,
            round: 0, stage: 'bet', turn: -1, hand: 0,
            seats: (o.seats || []).slice(0, MAX_SEATS).map(p => ({
                id: String(p.id || ''), name: String(p.name || 'player').slice(0, 16), bot: !!p.bot, char: p.char ? String(p.char) : '',
                stack: Math.max(0, Math.floor(p.stack === undefined ? START_STACK : +p.stack)), bet: 0, sit: false, decided: false,
                hands: [], ins: 0, streak: 0, last: 0
            })),
            dealer: { cards: [], hide: true },
            house: 0, bought: 0, evN: 0, log: []
        };
        shuffleShoe(st);
        st.turn = nextBetter(st, -1);
        return st;
    }
    function ev(st, e) {
        e.n = ++st.evN;
        st.log.push(e);
        if (st.log.length > 120) st.log.splice(0, st.log.length - 120);
    }
    function shuffleShoe(st) {
        const shoe = [];
        for (let d = 0; d < st.decks; d++) for (let c = 0; c < 52; c++) shoe.push(c);
        for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); const t = shoe[i]; shoe[i] = shoe[j]; shoe[j] = t; }
        if (st.preset) {
            // the lesson's cards first, the rest of the shoe after them
            const rest = shoe.slice();
            for (const c of st.preset) { const k = rest.indexOf(c); if (k >= 0) rest.splice(k, 1); }
            st.shoe = st.preset.concat(rest);
            st.preset = null;
        } else st.shoe = shoe;
        st.pos = 0;
        // the cut card: 70 to 80 percent of the way in
        st.cutAt = Math.floor(st.shoe.length * (0.7 + rand(st) * 0.1));
        st.count = 0;
        st.shoeNo++;
        ev(st, { e: 'shuffle', decks: st.decks, cut: st.cutAt, size: st.shoe.length });
    }
    // a card off the shoe; seen ones go into the count
    function draw(st, faceUp) {
        if (st.pos >= st.shoe.length) {
            // a shoe run dry mid round (eight spots of splits): a fresh one
            shuffleShoe(st);
        }
        const c = st.shoe[st.pos++];
        if (faceUp) st.count += hiLo(c);
        return c;
    }
    const decksLeft = st => Math.max(0.5, (st.shoe.length - st.pos) / 52);
    const trueCount = st => st.count / decksLeft(st);
    const cutReached = st => st.pos >= st.cutAt;

    // the next seat that has to say what it bets
    function nextBetter(st, from) {
        for (let i = from + 1; i < st.seats.length; i++) {
            const p = st.seats[i];
            if (p.decided) continue;
            if (p.stack < st.min || p.away) { p.decided = true; p.sit = true; continue; }
            return i;
        }
        return -1;
    }
    function nextInsurer(st, from) {
        for (let i = from + 1; i < st.seats.length; i++) {
            const p = st.seats[i];
            if (p.hands.length && !p.insDecided) return i;
        }
        return -1;
    }
    // the hand that plays next: seat by seat, hand by hand
    function nextHand(st) {
        for (let i = Math.max(0, st.turn); i < st.seats.length; i++) {
            const p = st.seats[i];
            for (let k = i === st.turn ? st.hand : 0; k < p.hands.length; k++) {
                const h = p.hands[k];
                if (h.done) continue;
                // a split hand gets its second card when its turn comes
                if (h.cards.length === 1) {
                    h.cards.push(draw(st, true));
                    ev(st, { e: 'card', s: i, h: k, c: h.cards[1] });
                    if (h.splitAces) { h.done = true; ev(st, { e: 'stand', s: i, h: k, auto: 1 }); continue; }
                }
                const t = total(h.cards).t;
                if (t >= 21) { h.done = true; if (t > 21) h.bust = true; continue; }
                st.turn = i; st.hand = k;
                return true;
            }
        }
        st.turn = -1; st.hand = 0;
        return false;
    }

    // what this seat may do now, or null
    function legal(st, i) {
        const p = st.seats[i];
        if (!p || st.turn !== i) return null;
        if (st.stage === 'bet') return { bet: true, min: st.min, max: Math.min(st.max, p.stack) };
        if (st.stage === 'insure') {
            const h = p.hands[0];
            return { insure: true, cost: h.bet / 2, can: p.stack >= h.bet / 2, even: isBlackjack(h.cards, false) };
        }
        if (st.stage !== 'play') return null;
        const h = p.hands[st.hand];
        if (!h || h.done) return null;
        const two = h.cards.length === 2;
        const pair = two && rankOf(h.cards[0]) === rankOf(h.cards[1]);
        return {
            hit: true, stand: true,
            double: two && !h.splitAces && p.stack >= h.bet,
            split: pair && p.hands.length < MAX_HANDS && p.stack >= h.bet && !(h.fromSplit && rankOf(h.cards[0]) === 14),
            hand: st.hand
        };
    }
    function readAction(d) {
        if (!d || typeof d !== 'object') return null;
        if (d.t === 'bet' && Number.isInteger(d.amt) && d.amt >= 0 && d.amt <= MAX_BET) return { t: 'bet', amt: d.amt };
        if (d.t === 'insure') return { t: 'insure', yes: !!d.yes };
        if (['hit', 'stand', 'double', 'split'].includes(d.t)) return { t: d.t };
        return null;
    }
    function act(st, i, a) {
        const L = legal(st, i);
        if (!L || !a) return false;
        const p = st.seats[i];
        if (st.stage === 'bet') {
            if (a.t !== 'bet') return false;
            const amt = a.amt | 0;
            if (amt === 0) { p.sit = true; p.decided = true; ev(st, { e: 'sit', s: i }); }
            else {
                if (amt < L.min || amt > L.max || amt % 10) return false;
                p.bet = amt; p.stack -= amt; p.decided = true; p.sit = false; p.last = amt;
                ev(st, { e: 'bet', s: i, amt });
            }
            st.turn = nextBetter(st, i);
            if (st.turn < 0) { st.stage = 'deal'; }
            return true;
        }
        if (st.stage === 'insure') {
            if (a.t !== 'insure') return false;
            const h = p.hands[0];
            p.insDecided = true;
            if (a.yes && L.can) {
                p.ins = h.bet / 2; p.stack -= p.ins;
                ev(st, { e: 'insure', s: i, amt: p.ins, even: L.even ? 1 : 0 });
            } else ev(st, { e: 'noinsure', s: i });
            st.turn = nextInsurer(st, i);
            if (st.turn < 0) st.stage = 'peek';
            return true;
        }
        const h = p.hands[st.hand];
        const k = st.hand;
        if (a.t === 'hit') {
            const c = draw(st, true);
            h.cards.push(c);
            ev(st, { e: 'hit', s: i, h: k, c });
            const t = total(h.cards).t;
            if (t > 21) { h.done = true; h.bust = true; ev(st, { e: 'bust', s: i, h: k, t }); }
            else if (t === 21) { h.done = true; ev(st, { e: 'stand', s: i, h: k, auto: 1 }); }
        } else if (a.t === 'stand') {
            h.done = true;
            ev(st, { e: 'stand', s: i, h: k, t: total(h.cards).t });
        } else if (a.t === 'double') {
            if (!L.double) return false;
            p.stack -= h.bet; h.bet *= 2; h.doubled = true;
            const c = draw(st, true);
            h.cards.push(c);
            h.done = true;
            const t = total(h.cards).t;
            if (t > 21) h.bust = true;
            ev(st, { e: 'double', s: i, h: k, c, t });
            if (t > 21) ev(st, { e: 'bust', s: i, h: k, t });
        } else if (a.t === 'split') {
            if (!L.split) return false;
            p.stack -= h.bet;
            const aces = rankOf(h.cards[0]) === 14;
            const second = { cards: [h.cards.pop()], bet: h.bet, done: false, fromSplit: true, splitAces: aces };
            h.fromSplit = true; h.splitAces = aces;
            p.hands.splice(k + 1, 0, second);
            ev(st, { e: 'split', s: i, h: k });
            const c = draw(st, true);
            h.cards.push(c);
            ev(st, { e: 'card', s: i, h: k, c });
            if (aces) {
                // split aces: one card each, and that is all
                h.done = true;
                const c2 = draw(st, true);
                second.cards.push(c2);
                second.done = true;
                ev(st, { e: 'card', s: i, h: k + 1, c: c2 });
            }
        } else return false;
        if (!nextHand(st)) st.stage = 'dealer';
        return true;
    }

    // the table's clock
    function advance(st) {
        const d = st.dealer;
        if (st.stage === 'deal') {
            const playing = st.seats.map((p, i) => i).filter(i => st.seats[i].bet > 0);
            if (!playing.length) { newRound(st); return true; }
            st.round++;
            playing.forEach(i => { const p = st.seats[i]; p.hands = [{ cards: [], bet: p.bet, done: false }]; p.ins = 0; p.insDecided = false; });
            d.cards = []; d.hide = true;
            for (let r = 0; r < 2; r++) {
                for (const i of playing) {
                    const c = draw(st, true);
                    st.seats[i].hands[0].cards.push(c);
                }
                d.cards.push(draw(st, r === 0));
            }
            ev(st, { e: 'deal', round: st.round, seats: playing, cards: playing.map(i => st.seats[i].hands[0].cards.slice()), up: d.cards[0] });
            playing.forEach(i => {
                const h = st.seats[i].hands[0];
                if (isBlackjack(h.cards, false)) { h.done = true; h.bj = true; ev(st, { e: 'blackjack', s: i }); }
            });
            const up = valueOf(d.cards[0]);
            if (up === 11) { st.stage = 'insure'; st.turn = nextInsurer(st, -1); if (st.turn < 0) st.stage = 'peek'; }
            else if (up === 10) st.stage = 'peek';
            else { st.turn = 0; st.hand = 0; st.stage = nextHand(st) ? 'play' : 'dealer'; }
            return true;
        }
        if (st.stage === 'peek') {
            const bj = total(d.cards).t === 21;
            if (bj) {
                d.hide = false;
                st.count += hiLo(d.cards[1]);
                ev(st, { e: 'reveal', c: d.cards[1], bj: 1 });
                st.stage = 'settle';
            } else {
                ev(st, { e: 'peek', ok: 1 });
                st.turn = 0; st.hand = 0;
                st.stage = nextHand(st) ? 'play' : 'dealer';
            }
            return true;
        }
        if (st.stage === 'dealer') {
            if (d.hide) {
                d.hide = false;
                st.count += hiLo(d.cards[1]);
                ev(st, { e: 'reveal', c: d.cards[1], t: total(d.cards).t });
                return true;
            }
            // nothing left for the dealer to beat: no more cards
            const waiting = st.seats.some(p => p.hands.some(h => !h.bust && !h.bj));
            const t = total(d.cards);
            if (waiting && t.t < 17) {
                const c = draw(st, true);
                d.cards.push(c);
                ev(st, { e: 'dealer', c, t: total(d.cards).t });
                return true;
            }
            st.stage = 'settle';
            return true;
        }
        if (st.stage === 'settle') { settle(st); return true; }
        if (st.stage === 'done') { newRound(st); return true; }
        return false;
    }
    function settle(st) {
        const d = st.dealer;
        const dt = total(d.cards).t;
        const dbj = isBlackjack(d.cards, false);
        const dbust = dt > 21;
        st.seats.forEach((p, i) => {
            if (!p.hands.length) return;
            let net = 0;
            if (p.ins) {
                if (dbj) { const pay = p.ins * 3; p.stack += pay; st.house -= pay - p.ins; net += p.ins * 2; ev(st, { e: 'insurance', s: i, won: 1, amt: p.ins * 2 }); }
                else { st.house += p.ins; net -= p.ins; ev(st, { e: 'insurance', s: i, won: 0, amt: p.ins }); }
            }
            p.hands.forEach((h, k) => {
                const t = total(h.cards).t;
                let res, back;
                if (h.bj && !dbj) { res = 'blackjack'; back = h.bet + h.bet * 1.5; }
                else if (h.bj && dbj) { res = 'push'; back = h.bet; }
                else if (h.bust) { res = 'bust'; back = 0; }
                else if (dbj) { res = 'lose'; back = 0; }
                else if (dbust || t > dt) { res = 'win'; back = h.bet * 2; }
                else if (t === dt) { res = 'push'; back = h.bet; }
                else { res = 'lose'; back = 0; }
                h.result = res;
                h.won = back - h.bet;
                p.stack += back;
                st.house -= back - h.bet;
                net += back - h.bet;
                ev(st, { e: 'result', s: i, h: k, res, amt: back - h.bet, t, five: h.cards.length >= 5 && t === 21 ? 1 : 0, even: h.bj && p.ins ? 1 : 0 });
            });
            p.streak = net > 0 ? Math.max(1, p.streak + 1) : net < 0 ? Math.min(-1, p.streak - 1) : p.streak;
            p.net = net;
        });
        ev(st, { e: 'settled', round: st.round, dealer: dt, dbj: dbj ? 1 : 0 });
        st.stage = 'done';
        st.turn = -1;
    }
    function newRound(st) {
        st.seats.forEach(p => { p.hands = []; p.bet = 0; p.ins = 0; p.insDecided = false; p.decided = false; p.sit = false; p.net = 0; });
        // a character who runs dry reaches into a coat for more
        st.seats.forEach((p, i) => {
            if (!p.bot || p.stack >= st.min) return;
            p.stack += START_STACK; st.bought += START_STACK;
            ev(st, { e: 'rebuy', s: i, amt: START_STACK });
        });
        st.dealer = { cards: [], hide: true };
        if (cutReached(st)) { ev(st, { e: 'cut' }); shuffleShoe(st); }
        st.stage = 'bet';
        st.hand = 0;
        st.turn = nextBetter(st, -1);
        if (st.turn < 0) st.stage = 'deal';
        ev(st, { e: 'round', round: st.round + 1 });
    }

    // what one seat may see: never the shoe, never the hole card
    function view(st, seat) {
        const v = JSON.parse(JSON.stringify(st));
        delete v.rng; delete v.preset;
        v.left = st.shoe.length - st.pos;
        v.cutLeft = Math.max(0, st.cutAt - st.pos);
        delete v.shoe; delete v.cutAt;
        v.pos = st.pos;
        if (v.dealer.hide && v.dealer.cards.length > 1) v.dealer.cards[1] = -1;
        v.me = seat;
        return v;
    }
    // what a view still allows the bots: the cards left, roughly
    const viewDecksLeft = v => Math.max(0.5, (v.left !== undefined ? v.left : v.shoe.length - v.pos) / 52);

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

    // ---------------------------------------------------------------
    // the bots
    // ---------------------------------------------------------------
    const STYLE = {
        reed: { name: 'basic strategy, every time' },
        dot98: { name: 'counts the cards out loud' },
        patron: { name: 'never insures, doubles anything' },
        crazyjoe: { name: 'plays hunches: hits and doubles where the chart would not' },
        plain: { name: 'basic strategy' }
    };
    const round10 = x => Math.max(10, Math.round(x / 10) * 10);
    // the count a counter uses: running over decks left
    function botTrueCount(v) { return v.count / viewDecksLeft(v); }
    function bot(st, i) {
        const L = legal(st, i);
        if (!L) return null;
        const p = st.seats[i];
        const who = p.char || 'plain';
        const c = k => coin(st, i, k);
        const tc = botTrueCount(st);
        if (L.bet) {
            let amt;
            if (who === 'dot98') {
                const unit = round10(p.stack / 80);
                const ramp = tc < 2 ? 1 : tc < 3 ? 2 : tc < 4 ? 4 : 6;
                amt = unit * ramp;
            } else if (who === 'patron') amt = round10(p.stack * 0.03);
            else if (who === 'crazyjoe') {
                const base = round10(p.stack * 0.02);
                // let it ride: after a win the last bet doubles, up to four times the base
                amt = p.streak > 0 && p.last ? Math.min(base * 4, p.last * 2) : base;
            } else amt = round10(p.stack * 0.02);
            amt = Math.max(L.min, Math.min(L.max, amt));
            amt -= amt % 10;
            if (amt < L.min) return { t: 'bet', amt: 0 };
            return { t: 'bet', amt };
        }
        if (L.insure) {
            let yes = false;
            if (who === 'dot98') yes = tc >= 3;
            else if (who === 'crazyjoe') yes = L.even || c(3) < 0.3;
            return { t: 'insure', yes: yes && L.can };
        }
        const h = p.hands[L.hand];
        const up = st.dealer.cards[0];
        const can = { double: L.double, split: L.split };
        let m = basic(h.cards, up, can);
        const { t, soft } = total(h.cards);
        const u = valueOf(up);
        if (who === 'dot98') {
            // the count moves a few cells
            if (!soft && t === 16 && u === 10 && tc >= 0 && h.cards.length >= 2) m = 'S';
            if (!soft && t === 15 && u === 10 && tc >= 4) m = 'S';
            if (!soft && t === 12 && u === 3 && tc >= 2) m = 'S';
            if (!soft && t === 12 && u === 2 && tc >= 3) m = 'S';
            if (!soft && t === 11 && u === 11 && tc >= 1 && L.double) m = 'D';
            if (!soft && t === 10 && u === 10 && tc >= 4 && L.double) m = 'D';
            if (!soft && t === 9 && u === 2 && tc >= 1 && L.double) m = 'D';
        } else if (who === 'patron') {
            // doubles without blinking
            if (L.double && !soft && t >= 9 && t <= 11 && !(t === 9 && u >= 10)) m = 'D';
            if (L.double && !soft && t === 8 && (u === 5 || u === 6)) m = 'D';
            if (L.double && soft && t >= 13 && t <= 18 && u >= 2 && u <= 6) m = 'D';
        } else if (who === 'crazyjoe') {
            // hunches: any eight to eleven is a double, a stiff hand sometimes too; a hard 17 is one card short
            if (L.double && !soft && t >= 8 && t <= 11) m = 'D';
            else if (L.double && t >= 12 && t <= 15 && c(4) < 0.18) m = 'D';
            else if (!soft && t === 17 && c(5) < 0.4) m = 'H';
            else if (!soft && t >= 12 && t <= 16 && c(6) < 0.15) m = m === 'H' ? 'S' : 'H';
        }
        return { t: m === 'H' ? 'hit' : m === 'S' ? 'stand' : m === 'D' ? 'double' : 'split' };
    }
    // the coach: the chart's move and one line why
    function advise(st, i) {
        const L = legal(st, i);
        if (!L) return null;
        if (L.bet) return { t: 'bet', why: 'bet what you can lose ten times over. the cards do not care what you bet.' };
        if (L.insure) return { t: 'insure', yes: false, why: L.even ? 'even money is insurance in a hat. basic strategy says no.' : 'insurance only pays when a ten is under the ace: about 4 times in 13. it loses in the long run.' };
        const h = st.seats[i].hands[L.hand];
        const up = st.dealer.cards[0];
        const m = basic(h.cards, up, { double: L.double, split: L.split });
        const cell = chartCell(h.cards, up);
        const { t, soft } = total(h.cards);
        const u = valueOf(up), uName = u === 11 ? 'an ace' : u === 10 ? 'a ten' : 'a ' + u;
        const what = cell.kind === 'pair' && L.split ? 'a pair of ' + (cell.key === 11 ? 'aces' : cell.key + 's') : (soft ? 'soft ' : 'hard ') + t;
        const why = {
            P: 'split: two hands from here win more than one.',
            D: 'double: you are ahead, so put more on it.',
            S: u <= 6 && t < 17 ? 'stand: the dealer shows ' + uName + ' and busts often. let them.' : 'stand: hitting this hurts more than it helps.',
            H: u >= 7 && t < 17 ? 'hit: the dealer shows ' + uName + ', so expect 17 or more. you need better.' : 'hit: you cannot bust from here, or you are behind.'
        }[m];
        return { t: m === 'H' ? 'hit' : m === 'S' ? 'stand' : m === 'D' ? 'double' : 'split', why: what + ' against ' + uName + '. ' + why };
    }

    // the person at a seat brings more chips to the table, between rounds
    function topUp(st, seat, amt) {
        const p = st.seats[seat];
        amt = Math.floor(+amt) || 0;
        if (!p || amt <= 0 || !(st.stage === 'bet' || st.stage === 'done')) return false;
        if (st.stage === 'bet' && p.decided && !p.sit) return false;
        p.stack += amt; st.bought += amt;
        if (st.stage === 'bet' && p.decided && p.sit && st.turn < 0) { /* the round is already dealing */ }
        ev(st, { e: 'topup', s: seat, amt });
        return true;
    }
    const people = st => st.seats.map((p, i) => i).filter(i => !st.seats[i].bot);
    const waitingOn = st => (['bet', 'insure', 'play'].includes(st.stage) ? st.turn : -1);

    const API = {
        SUIT_GLYPH, RANK_LABEL, MAX_SEATS, MAX_HANDS, DECKS, MIN_BET, MAX_BET, START_STACK, HARD, SOFT, PAIRS, UPS, STYLE,
        suitOf, rankOf, card, label, valueOf, hiLo, total, isBlackjack, chartCell, basic, trueCount, decksLeft,
        newTable, legal, act, advance, view, bot, advise, readAction, seatBot, seatBack, topUp, people, waitingOn, coin
    };
    root.BJ_SIM = API;
    if (typeof module === 'object' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

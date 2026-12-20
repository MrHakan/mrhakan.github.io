// ===================================================================
// 21 98: twenty-one against the house, in the lounge of the night owl
//
// The window, the clock and the talk. The rules are twentyone-sim.js; the
// room, the bubbles and the voices are games/casino/. The house is a small
// brass automaton with no name; the four regulars sit at the other spots and
// play their own hands their own way. Solo keeps a bankroll between visits.
// Online the host runs the shoe and every guest gets view(st, seat): the
// cards on the felt, never the shoe or the hole card.
// ===================================================================
(function () {
    'use strict';
    const S = window.BJ_SIM, C = window.CASINO_CREW, K = window.CASINO;
    const { max, min, floor, round, abs } = Math;
    const esc = K.esc;
    const PREFS = 'mrhakan98-twentyone-prefs', STATS = 'mrhakan98-twentyone-stats', SAVE = 'mrhakan98-twentyone-save';
    const BANKROLL = S.START_STACK;
    const PACE = { think: { reed: 900, dot98: 600, patron: 800, crazyjoe: 1000, plain: 800 }, bet: 380, deal: 1300, peek: 900, dealer: 850, settle: 700, done: 2600, insure: 700 };

    const prefs = () => Object.assign({ coach: false, tutorialDone: false, decks: 6, quality: 'auto', lastBet: 10 }, K.readJson(PREFS) || {});
    const savePrefs = p => K.writeJson(PREFS, Object.assign(prefs(), p));
    const stats = () => Object.assign({ rounds: 0, won: 0, lost: 0, pushes: 0, blackjacks: 0, best: 0, bankroll: BANKROLL, loans: 0, peak: BANKROLL }, K.readJson(STATS) || {});
    const record = f => { const s = stats(); f(s); K.writeJson(STATS, s); return s; };
    function unlock(id) { try { if (typeof unlockAchievement === 'function') unlockAchievement(id); } catch (e) { } }
    const seed32 = () => (floor(performance.now() * 1000) ^ Date.now() ^ (crypto && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : 0)) >>> 0;
    const rulesFor = decks => ['blackjack pays 3 to 2', 'dealer stands on all 17s', decks + ' decks \u00b7 double after split'];

    let T = null, G = null, ff = 1, timer = 0, betAmt = 10, cleared = false;

    // ===============================================================
    // the lesson: one round from a stacked shoe
    // ===============================================================
    const LESSON = {
        // the captain, you, DOT. round one: 10♠ 8♣ K♦ | Q♥ up, then 9♣ 8♦ 8♠ | 7♣ down;
        // then 3♦ J♥ (your first eight, doubled), 6♠ 5♥ (your second)
        shoe: [47, 6, 24, 36, 7, 19, 45, 5, 14, 35, 43, 29],
        steps: [
            { who: 'reed', seat: 0, text: 'hadi bakalım. twenty-one. get closer to 21 than the dealer, without going over. numbers count as they are, jack queen and king count ten, an ace one or eleven.', html: 'hadi bakalım. <b>twenty-one</b>: get closer to 21 than the dealer without going over. over 21 is a <b>bust</b> and you lose, whatever the dealer does.<br>cards count their number. jack, queen and king count <b>ten</b>. an <b>ace</b> counts one or eleven, whichever helps. <button class="cz-tool" data-a="rules">rules</button>' },
            { who: 'dot98', seat: 2, gate: g => g.st.stage === 'bet' && g.st.turn === g.me, wait: ['bet'], waitText: 'press bet 10', text: 'FIRST THE BET. BEFORE THE CARDS. TEN IS THE MINIMUM. PRESS BET. 100.00% MANDATORY.', html: 'FIRST THE <b>BET</b>, BEFORE ANY CARD. the table takes 10 to 500. everyone plays against the house, not against each other. PRESS <b>bet 10</b>.' },
            { who: 'reed', seat: 0, gate: g => myPlay(g, 0, 2), text: 'two cards each, the dealer one up, one down. with a ten up the dealer peeked for blackjack: there is none. you have two eights: sixteen, the worst total there is.', html: 'two cards each. the dealer has one <b>up</b> and one <b>down</b>; with a ten or an ace up, the dealer peeks first for blackjack. none. you have two eights: <b>16</b>, the worst total there is.', hl: ['seat1.hand0', 'dealer'] },
            { who: 'reed', seat: 0, gate: g => myPlay(g, 0, 2), wait: ['split'], waitText: 'press split', text: 'a pair can be split into two hands, each with its own bet. eights against a ten: always split. sixteen loses, two eights have a chance.', html: 'a <b>pair</b> can be <b>split</b>: two hands, each with its own bet, each gets a second card. eights against anything: split. 16 is a loser; two hands starting at 8 are not. press <b>split</b>.' },
            { who: 'reed', seat: 0, gate: g => myPlay(g, 0, 2) && g.st.seats[g.me].hands.length === 2, wait: ['double'], waitText: 'press double', text: 'eight and three, eleven. double: the bet doubles and you get exactly one more card. with eleven, that is what you want.', html: 'eight and three: <b>11</b>. <b>double</b>: the bet doubles and you get exactly one more card. with 11 any ten makes 21. press <b>double</b>.' },
            { who: 'dot98', seat: 2, gate: g => myPlay(g, 1, 2), wait: ['hit'], waitText: 'press hit', text: 'HAND TWO. EIGHT AND SIX. HARD 14. DEALER SHOWS TEN, EXPECTS 17 OR MORE. HIT. BUST RISK 46.15%. STANDING IS WORSE.', html: 'HAND TWO: 8 AND 6, <b>HARD 14</b>. hard means no ace counted as 11; a <b>soft</b> hand has one, and cannot bust on the next card. DEALER SHOWS TEN: EXPECT 17 OR MORE. <b>hit</b> takes a card. BUST RISK 46.15%. STANDING IS WORSE.' },
            { who: 'reed', seat: 0, gate: g => myPlay(g, 1, 3), wait: ['stand'], waitText: 'press stand', text: 'nineteen. stand, and keep what you have.', html: '<b>19</b>. <b>stand</b>: keep what you have, the turn moves on.' },
            { who: 'dot98', seat: 2, gate: g => ['settle', 'done'].includes(g.st.stage) || (g.st.stage === 'dealer' && !g.st.dealer.hide), text: 'THE DEALER HAS NO CHOICES. 16 OR LESS: HIT. ANY 17: STAND. A MACHINE. I RESPECT IT.', html: 'THE DEALER HAS NO CHOICES: <b>16 or less, hit. any 17, stand</b>, soft ones too. A MACHINE. I RESPECT IT.', hl: ['dealer'] },
            { who: 'reed', seat: 0, gate: g => g.st.stage === 'done', text: 'a win pays even money, a tie is a push and you keep your bet. blackjack, an ace and a ten-card first, pays three to two. insurance is a side bet, and a poor one.', html: 'a win pays <b>1 to 1</b>; a tie is a <b>push</b>, you keep the bet. <b>blackjack</b> (an ace and a ten-card as your first two) pays <b>3 to 2</b>. when the dealer shows an ace you are offered <b>insurance</b>: half your bet that the hole card is a ten, paid 2 to 1. it loses in the long run; the patron never takes it, and he is right.' },
            { who: 'reed', seat: 0, last: true, text: 'for every hand against every dealer card there is one best move: basic strategy. i play the chart. the coach shows it to you.', html: 'for every hand against every dealer card there is one best move, worked out over millions of hands: <b>basic strategy</b>. i play the chart, every time. the <b>coach</b> shows you the chart\'s move, and the whole chart is under <b>rules</b>. hadi, a real shoe?' }
        ]
    };
    function myPlay(g, k, n) {
        const st = g.st;
        if (st.stage !== 'play' || st.turn !== g.me || st.hand !== k) return false;
        const h = st.seats[g.me].hands[k];
        return !!h && h.cards.length === n;
    }

    // ===============================================================
    // the window
    // ===============================================================
    function ensureTable(decks) {
        if (T && T.alive && T.win.isConnected) {
            T.win.style.display = '';
            if (typeof ieHighestZ === 'number') T.win.style.zIndex = ++ieHighestZ;
            if (decks && T.decks !== decks) { T.decks = decks; T.v('rules', rulesFor(decks)); }
            return T;
        }
        const d = decks || prefs().decks || 6;
        T = K.createTable({ title: '21 98', icon: 'style', game: 'twentyone', cls: 'tw-window', loading: 'counting the shoe...', quality: prefs().quality, rules: rulesFor(d) });
        T.decks = d;
        T.tools.innerHTML = `<button class="cz-tool" data-a="menu">menu</button><button class="cz-tool" data-a="rules">rules</button><button class="cz-tool" data-a="chart">chart</button><button class="cz-tool" data-a="coach">coach</button><button class="cz-tool" data-a="quality" title="picture quality">picture</button>`;
        T.root.addEventListener('click', onClick);
        T.root.addEventListener('change', onChange);
        T.win.addEventListener('keydown', onKey);
        T.onKey = onKey;
        T.onClose = () => { leave(); clearInterval(timer); timer = 0; T = null; };
        T.onHidden = hid => { if (G && !G.online) G.paused = hid; };
        clearInterval(timer);
        timer = setInterval(tick, 50);
        return T;
    }

    function makeG(o) {
        return Object.assign({
            st: null, host: true, online: false, session: null, me: 0, mid: '', lastEv: 0, waitUntil: 0, paused: false,
            auto: false, offs: [], calling: {}, startD: null, lesson: null, tags: {}, turnSeen: '', recorded: {},
            lastTalk: 0, pending: false, pendingAt: 0, hiAt: 0, net: {}
        }, o);
    }
    function startSolo(o) {
        o = o || {};
        const decks = S.DECKS.includes(+o.decks) ? +o.decks : prefs().decks;
        ensureTable(decks);
        leave();
        const seed = Number.isInteger(o.seed) ? o.seed >>> 0 : seed32();
        const name = (window.Netplay && Netplay.profile && Netplay.profile().name) || 'you';
        let bank = o.stack;
        if (bank === undefined) {
            bank = stats().bankroll;
            if (bank < S.MIN_BET) { record(s => { s.bankroll = BANKROLL; s.loans++; }); bank = BANKROLL; T.news('the captain spots you ' + BANKROLL + '. "pay me back in stories."', 4000); }
        }
        // you sit in the middle of the arc; the regulars on both sides. skinny joe takes the near
        // chair on the left so the patron's hat does not hide him
        const crew = o.crew || ['reed', 'dot98', 'crazyjoe', 'patron'];
        const seats = crew.map(k => ({ id: k, name: C.CREW[k].name, bot: true, char: k }));
        const at = o.seat !== undefined ? o.seat : floor(seats.length / 2);
        seats.splice(at, 0, { id: 'me', name, bot: false, stack: bank });
        const st = S.newTable({ seed, secret: o.secret, decks, seats, shoe: o.shoe });
        G = makeG({ st, me: at, mid: 'solo' + seed, solo: o.stack === undefined });
        T.closeDialog();
        T.clearTalk();
        if (!o.quiet) greet();
        betAmt = max(S.MIN_BET, min(prefs().lastBet || 10, bank));
        G.lastEv = st.evN;
        G.waitUntil = performance.now() + 1500 / ff;
        changed();
        return G;
    }
    function startLesson() {
        const g = startSolo({ seed: 21, secret: 21, decks: 6, crew: ['reed', 'dot98'], seat: 1, stack: 1000, shoe: LESSON.shoe.slice(), quiet: true });
        g.lesson = { i: 0, shown: -1 };
        g.waitUntil = performance.now() + 400;
        betAmt = 10;
        render();
    }
    function resumeSolo() {
        // the bankroll is the save: a fresh shoe each visit
        startSolo({});
    }
    function syncBank() {
        const g = G;
        if (!g || !g.solo || g.lesson || g.online || !g.st) return;
        const p = g.st.seats[g.me];
        // chips on the felt are still mine until the round settles; once it has, the stack is all there is
        const out = g.st.stage === 'done' ? 0 : g.st.stage === 'bet' ? p.bet : p.hands.reduce((a, h) => a + h.bet, 0) + p.ins + (p.hands.length ? 0 : p.bet);
        record(s => { s.bankroll = p.stack + out; s.peak = max(s.peak, s.bankroll); });
    }
    function greet() {
        const g = G;
        let at = 300;
        g.st.seats.forEach((p, i) => {
            if (!p.bot || !p.char) return;
            const k = p.char, d = at;
            setTimeout(() => { if (G === g && T) { T.line(i, k, 'greet', { name: meName() }, { force: true }); if (k === 'dot98') K.sfx.dialup(); } }, d);
            at += 1500;
        });
    }
    const meName = () => (G && G.st && G.st.seats[G.me] ? G.st.seats[G.me].name : 'you');
    const isBot = (st, i) => !!(st.seats[i] && st.seats[i].bot) || (G && G.auto && i === G.me);
    const charOf = (st, i) => (st.seats[i] && st.seats[i].bot ? st.seats[i].char || '' : '');
    const nameOf = (st, i) => (i === (G && G.me) ? 'you' : st.seats[i] ? st.seats[i].name : '?');
    const handTotal = cards => { const t = S.total(cards.filter(c => c >= 0)); return (t.soft && t.t <= 21 ? 'soft ' : '') + t.t; };
    const counts = st => {
        const left = st.left !== undefined ? st.left : st.shoe.length - st.pos;
        const tc = st.count / max(0.5, left / 52);
        const sign = x => (x > 0 ? '+' : '') + x;
        return { rc: sign(st.count), tc: sign(round(tc * 10) / 10) };
    };

    // ===============================================================
    // the clock
    // ===============================================================
    function tick() {
        const g = G;
        if (!T || !T.alive || !g || !g.st) return;
        const now = performance.now();
        if (!g.host) { guestTick(g, now); return; }
        if (g.online) callBack(g);
        if (g.paused || (T.dlgOpen && !g.online)) return;
        idleTalk(g, now);
        if (g.lesson && lessonHolds(g)) return;
        if (now < g.waitUntil) return;
        const st = g.st;
        let moved = false;
        const t = S.waitingOn(st);
        if (t >= 0) {
            if (isBot(st, t)) {
                let a = S.bot(st, t);
                if (G.auto && t === g.me) { const ad = S.advise(st, t); a = ad.t === 'bet' ? { t: 'bet', amt: min(S.legal(st, t).max, 10) } : ad.t === 'insure' ? { t: 'insure', yes: false } : { t: ad.t }; }
                moved = S.act(st, t, a) || S.act(st, t, S.legal(st, t).bet ? { t: 'bet', amt: 0 } : S.legal(st, t).insure ? { t: 'insure', yes: false } : { t: 'stand' });
            }
        } else {
            if (st.stage === 'done' && g.lesson) return;
            if (st.stage === 'done' && g.solo && st.seats[g.me].stack < S.MIN_BET && !g.auto) { broke(); return; }
            moved = S.advance(st);
        }
        if (moved) { setWait(g); changed(); }
    }
    function setWait(g) {
        const st = g.st, now = performance.now();
        let w = 0;
        const t = S.waitingOn(st);
        if (t >= 0) {
            if (isBot(st, t)) {
                w = st.stage === 'bet' ? PACE.bet : st.stage === 'insure' ? PACE.insure : PACE.think[charOf(st, t) || 'plain'] || 800;
                const last = st.log[st.log.length - 1];
                if (last && (last.e === 'deal' || last.e === 'peek')) w += 900;
            }
        } else w = PACE[st.stage] || 600;
        g.waitUntil = now + w / ff;
    }
    function callBack(g) {
        const now = performance.now();
        for (const id of Object.keys(g.calling)) {
            const c = g.calling[id];
            if (now - c.at < 1500) continue;
            if (c.n++ > 12 || !g.session.player(id)) { delete g.calling[id]; continue; }
            c.at = now;
            g.session.send('np:start', g.startD, id);
        }
    }
    function guestTick(g, now) {
        if ((!g.st && now - g.hiAt > 1500) || (g.pending && now - g.pendingAt > 2500)) {
            g.hiAt = now; g.pendingAt = now;
            send(g, 'twentyone:hi', { m: g.mid });
        }
        if (g.auto && g.st && !g.pending && S.legal(g.st, g.me) && now >= g.waitUntil) {
            const L = S.legal(g.st, g.me);
            const ad = S.advise(g.st, g.me);
            doAct(L.bet ? { t: 'bet', amt: min(L.max, 10) } : L.insure ? { t: 'insure', yes: false } : { t: ad.t });
        }
        idleTalk(g, now);
    }
    function idleTalk(g, now) {
        if (!T || g.lesson || ff > 1) return;
        const st = g.st;
        if (!st || now < T.quietSince + 9000) return;
        if (now - g.lastTalk < 15000) return;
        g.lastTalk = now;
        const seatOf = {};
        st.seats.forEach((p, i) => { if (p.bot && p.char && i !== g.me) seatOf[p.char] = i; });
        const keys = Object.keys(seatOf);
        if (!keys.length) return;
        const waiting = S.waitingOn(st) === g.me;
        if (!waiting && keys.length >= 2 && T.rnd() < 0.55 && T.banter(seatOf)) return;
        const k = keys[floor(T.rnd() * keys.length)];
        T.line(seatOf[k], k, k === 'dot98' && T.rnd() < 0.5 ? 'count' : 'idle', Object.assign({ name: meName() }, counts(st)));
        if (k === 'patron') K.sfx.watch(); else if (k === 'crazyjoe') K.sfx.flick();
    }

    // ===============================================================
    // what happened
    // ===============================================================
    function readEvents(g) {
        const st = g.st;
        const fresh = st.log.filter(e => e.n > g.lastEv);
        if (!fresh.length) return;
        g.lastEv = st.log[st.log.length - 1].n;
        for (const e of fresh) onEvent(g, e);
    }
    // crazy joe's move where the chart would make another one
    function hunch(st, i, cards, t) {
        if (charOf(st, i) !== 'crazyjoe' || !cards || cards.length < 2) return false;
        const want = S.basic(cards, st.dealer.cards[0], { double: cards.length === 2, split: false });
        return { H: 'hit', S: 'stand', D: 'double', P: 'split' }[want] !== t;
    }
    function onEvent(g, e) {
        const st = g.st;
        const quick = ff > 1;
        const say = (i, ev, vars, o) => { const k = charOf(st, i); if (k && !quick) return T.line(i, k, ev, Object.assign({ name: meName() }, counts(st), vars || {}), o); return false; };
        const tag = (i, k, text) => { g.tags[i + ':' + k] = text; };
        switch (e.e) {
            case 'round': g.tags = {}; g.net = {}; break;
            case 'shuffle': if (st.round > 0 || st.shoeNo > 1) { T.news('a fresh shoe: ' + e.decks + ' decks, shuffled. the count starts again at 0.', 3000); if (!quick) K.sfx.shuffle(); } break;
            case 'cut': T.news('the cut card is out. new shoe after this one.', 2600); break;
            case 'bet': tag(e.s, 0, 'bets ' + e.amt); break;
            case 'sit': tag(e.s, 0, 'sits out'); break;
            case 'deal': {
                if (!quick && T.rnd() < 0.3) { const b = botSeats(st); if (b.length) say(b[floor(T.rnd() * b.length)], 'deal'); }
                T.v('dealerBusy', 1.4);
                break;
            }
            case 'blackjack':
                tag(e.s, 0, 'blackjack!');
                if (e.s === g.me) { if (!quick) K.sfx.win(); T.news('blackjack!'); }
                else { T.v('play', e.s, 'cheer', 2); say(e.s, 'blackjack', null, { force: true }); }
                break;
            case 'insure': tag(e.s, 0, e.even ? 'takes even money' : 'insures ' + e.amt); if (e.s !== g.me) say(e.s, 'insurance', null, { chance: 0.7 }); break;
            case 'noinsure': if (e.s !== g.me) { if (charOf(st, e.s) === 'patron' || T.rnd() < 0.3) say(e.s, 'insurance', null, { chance: 0.8 }); T.v('play', e.s, 'no', 1.2); } break;
            case 'peek': T.news('the dealer peeks: no blackjack.'); T.v('dealerBusy', 0.9); break;
            case 'hit': {
                const h = st.seats[e.s].hands[e.h];
                const before = h ? S.total(h.cards.slice(0, -1)) : null;
                tag(e.s, e.h, 'hits');
                // joe off the chart: a hunch
                if (h && hunch(st, e.s, h.cards.slice(0, -1), 'hit')) { say(e.s, 'hunch', null, { force: true }); T.v('play', e.s, 'cheer', 1); }
                break;
            }
            case 'stand': if (!e.auto) tag(e.s, e.h, 'stands on ' + e.t); if (!e.auto && charOf(st, e.s) === 'reed' && T.rnd() < 0.2) say(e.s, 'basic'); break;
            case 'double': tag(e.s, e.h, 'doubles'); if (e.s !== g.me) { const hd = st.seats[e.s].hands[e.h]; if (!(hd && hunch(st, e.s, hd.cards.slice(0, -1), 'double') && say(e.s, 'hunch', null, { force: true }))) say(e.s, 'double', null, { chance: charOf(st, e.s) === 'patron' ? 0.9 : 0.5 }); T.v('play', e.s, 'thumbs', 1.2); } if (!quick) K.sfx.chips(); break;
            case 'split': tag(e.s, e.h, 'splits'); if (e.s !== g.me) say(e.s, 'split', null, { chance: 0.7 }); if (!quick) K.sfx.chips(); break;
            case 'bust':
                tag(e.s, e.h, 'bust ' + e.t);
                if (e.s === g.me) { if (!quick) K.sfx.lose(); }
                else { T.v('play', e.s, 'lose', 1.8); T.v('mood', e.s, 'sad', 2.5); say(e.s, 'bust', null, { chance: 0.7 }); }
                break;
            case 'reveal': T.news(e.bj ? 'the dealer has blackjack.' : 'the dealer turns over: ' + e.t + '.'); T.v('dealerBusy', 1); break;
            case 'dealer': T.v('dealerBusy', 0.8); if (e.t > 21) T.news('the dealer busts with ' + e.t + '.'); break;
            case 'insurance': if (e.s === g.me) T.news(e.won ? 'insurance pays ' + e.amt + '.' : 'insurance lost.'); break;
            case 'result': onResult(g, e); break;
            case 'settled': onSettled(g, e); break;
            case 'rebuy': if (e.s !== g.me) { T.news(nameOf(st, e.s) + ' reaches into a coat for ' + e.amt + ' more.'); say(e.s, 'lose', null, { chance: 0.6 }); } break;
            case 'topup': if (e.s !== g.me) T.news(nameOf(st, e.s) + ' brings ' + e.amt + ' more.'); break;
            case 'left': T.news(nameOf(st, e.s) + ' left; ' + (C.CREW[st.seats[e.s].char] ? C.CREW[st.seats[e.s].char].name : 'a bot') + ' plays the spot.', 3500); break;
            case 'back': T.news(nameOf(st, e.s) + ' is back.'); break;
        }
    }
    const botSeats = st => st.seats.map((p, i) => i).filter(i => st.seats[i].bot && st.seats[i].char && i !== (G && G.me));
    function onResult(g, e) {
        const st = g.st;
        g.net[e.s] = (g.net[e.s] || 0) + e.amt;
        const word = { blackjack: 'blackjack +', win: 'wins +', push: 'push', lose: 'loses ', bust: 'bust ' }[e.res];
        g.tags[e.s + ':' + e.h] = word + (e.res === 'push' ? '' : e.amt) + (e.res === 'win' || e.res === 'lose' ? ' (' + e.t + ')' : '');
        if (e.s === g.me) {
            if (e.five && e.res !== 'bust') unlock('twentyone_five');
            if (e.res === 'blackjack') unlock('twentyone_bj');
        }
    }
    function onSettled(g, e) {
        const st = g.st;
        const quick = ff > 1;
        const meP = st.seats[g.me];
        const myNet = g.net[g.me];
        if (myNet !== undefined) {
            T.news(myNet > 0 ? 'you win ' + myNet + '.' : myNet < 0 ? 'you lose ' + (-myNet) + '.' : 'a push: your bet comes back.', 2600);
            if (!quick && myNet > 0) K.sfx.win();
        }
        // the regulars react to their own round
        st.seats.forEach((p, i) => {
            const k = charOf(st, i);
            if (!k || g.net[i] === undefined) return;
            const n = g.net[i];
            if (n > 0) { T.v('play', i, n >= 100 ? 'cheer' : 'thumbs', 1.6); T.v('mood', i, 'smug', 3); }
            else if (n < 0) {
                T.v('play', i, 'lose', 1.6); T.v('mood', i, 'sad', 2.5);
                // DOT loses big: the screen gives up
                if (k === 'dot98' && -n >= 3 * st.min * 4 && -n >= p.stack * 0.08) { T.v('mood', i, 'bsod', 4.5); if (!quick) K.sfx.crash(); }
            }
        });
        if (!quick && !g.lesson) {
            const winners = botSeats(st).filter(i => g.net[i] > 0);
            if (winners.length && T.rnd() < 0.5) {
                const w = winners[floor(T.rnd() * winners.length)];
                T.line(w, charOf(st, w), 'win', Object.assign({ amt: g.net[w] }, counts(st)), { gap: 300 });
            } else {
                // DOT announces the count, and it is right
                const d = st.seats.findIndex((p, i) => p.char === 'dot98' && p.bot && i !== g.me);
                if (d >= 0 && T.rnd() < 0.55) T.line(d, 'dot98', 'count', counts(st), { gap: 300 });
            }
        }
        // the player's streak
        if (meP && meP.streak === 3 || meP && meP.streak === 5) {
            const b = botSeats(st);
            const w = b[floor(T.rnd() * b.length)];
            if (w !== undefined && !quick) T.line(w, charOf(st, w), 'streak', { name: meName() }, { force: true });
        }
        if (myNet !== undefined && !g.lesson && !g.auto) {
            const key = 'r' + st.round + g.mid;
            if (!g.recorded[key]) {
                g.recorded[key] = 1;
                const bj = meP.hands.some(h => h.result === 'blackjack');
                if (g.solo || !g.online) record(s => { s.rounds++; if (myNet > 0) s.won++; else if (myNet < 0) s.lost++; else s.pushes++; if (bj) s.blackjacks++; s.best = max(s.best, myNet); });
                if (myNet > 0 && g.online) unlock('twentyone_online');
                // the whole crew lost the round and you won it
                const crewSeats = botSeats(st).filter(i => g.net[i] !== undefined);
                if (myNet > 0 && crewSeats.length === 4 && crewSeats.every(i => g.net[i] < 0)) unlock('twentyone_crew');
            }
        }
        syncBank();
    }

    // ===============================================================
    // the player's move
    // ===============================================================
    function doAct(a) {
        const g = G;
        if (!g || !g.st) return false;
        const L = S.legal(g.st, g.me);
        if (!L) return false;
        if (g.lesson) {
            const step = LESSON.steps[g.lesson.i];
            if (!step || !step.wait || !step.wait.includes(a.t)) { T.news('the lesson wants: ' + (step && step.waitText || 'the next button') + '.'); return false; }
        }
        if (a.t === 'bet') { a = { t: 'bet', amt: a.amt | 0 }; savePrefs({ lastBet: a.amt || prefs().lastBet }); }
        if (!g.host) {
            g.pending = true; g.pendingAt = performance.now();
            send(g, 'twentyone:act', { m: g.mid, a });
            render();
            return true;
        }
        if (!S.act(g.st, g.me, a)) return false;
        if (g.lesson) g.lesson.i++;
        setWait(g);
        changed();
        syncBank();
        return true;
    }

    // ===============================================================
    // drawing
    // ===============================================================
    function changed() {
        const g = G;
        if (!g) return;
        readEvents(g);
        if (g.host && g.online) broadcast(g);
        render();
    }
    function stageModel(g) {
        const st = g.st;
        const seats = st.seats.map((p, i) => (i === g.me ? null : p.bot ? (p.char || 'guest') : 'guest'));
        const cards = {}, chips = {}, order = [];
        const handsOf = st.seats.map(p => max(1, p.hands.length));
        const live = st.stage !== 'bet' || st.round === 0 ? st.stage !== 'bet' : false;
        if (live) {
            // dealt in two passes: everyone's first card, the dealer's, then the second
            st.seats.forEach((p, i) => p.hands.forEach((h, k) => { cards['seat' + i + '.hand' + k] = h.cards.slice(); }));
            st.seats.forEach((p, i) => p.hands.forEach((h, k) => order.push('seat' + i + '.hand' + k)));
            if (st.dealer.cards.length) { cards.dealer = st.dealer.cards.map((c, k) => (k === 1 && st.dealer.hide ? -1 : c)); order.push('dealer'); }
        }
        st.seats.forEach((p, i) => {
            if (p.stack > 0) chips['seat' + i + '.stack'] = p.stack;
            if (p.hands.length && st.stage !== 'bet') p.hands.forEach((h, k) => { if (h.bet > 0 && st.stage !== 'done') chips['seat' + i + '.bet' + k] = h.bet; });
            else if (p.bet > 0) chips['seat' + i + '.bet0'] = p.bet;
            if (p.ins > 0 && st.stage !== 'done') chips['seat' + i + '.bet' + (p.hands.length || 1)] = p.ins;
        });
        const t = S.waitingOn(st);
        return { seats, me: g.me, cards, chips, dealOrder: order, handsOf, turn: t, focus: t >= 0 && t !== g.me ? t : null, sweepTo: 'discard', chipSource: 'house', chipSink: 'house' };
    }
    function render() {
        const g = G;
        if (!T) return;
        if (!g || !g.st) { T.setPlates([]); T.panel.innerHTML = ''; return; }
        const st = g.st;
        T.me = g.me;
        T.v('sync', stageModel(g));
        const t = S.waitingOn(st);
        const turnKey = st.stage + ':' + t + ':' + st.hand;
        if (turnKey !== g.turnSeen) {
            g.turnSeen = turnKey;
            if (t >= 0 && t !== g.me && charOf(st, t) && st.stage === 'play') {
                T.v('play', t, 'think', 1);
                if (charOf(st, t) === 'dot98') { T.v('mood', t, 'think', 1); if (ff === 1 && T.rnd() < 0.25) K.sfx.floppy(); }
            }
            if (t === g.me && ff === 1) K.sfx.turn();
        }
        T.setPlates(st.seats.map((p, i) => {
            const tags = p.hands.length ? p.hands.map((h, k) => g.tags[i + ':' + k] || (h.cards.length ? handTotal(h.cards) : '')).filter(Boolean) : [g.tags[i + ':0'] || ''];
            return {
                seat: i,
                html: `<b>${esc(i === g.me ? 'you' : p.name)}</b> ${p.stack}${tags.join('') ? `<span class="cz-tag">${esc(tags.filter(Boolean).join(' \u00b7 '))}</span>` : ''}`,
                turn: t === i, dim: p.sit
            };
        }));
        renderPanel(g);
        renderLesson(g);
        T.bar.textContent = barText(g);
        const coachBtn = T.tools.querySelector('[data-a="coach"]');
        if (coachBtn) coachBtn.classList.toggle('cz-on', !!prefs().coach);
    }
    function barText(g) {
        const st = g.st;
        const left = st.left !== undefined ? st.left : st.shoe.length - st.pos;
        let s = '21 98 \u00b7 ' + (g.lesson ? 'lesson' : g.online ? 'online' : 'the lounge') + ' \u00b7 ' + st.decks + ' decks \u00b7 ' + left + ' cards in the shoe';
        if (st.round) s += ' \u00b7 round ' + st.round;
        return s;
    }
    function renderPanel(g) {
        const st = g.st, me = st.seats[g.me];
        const L = S.legal(st, g.me);
        const step = g.lesson ? LESSON.steps[g.lesson.i] : null;
        const allow = t => !step || (step.wait && step.wait.includes(t));
        const coach = prefs().coach && L && !g.auto ? S.advise(st, g.me) : null;
        const hint = t => (coach && coach.t === t ? ' cz-hint' : step && step.wait && step.wait.includes(t) ? ' cz-hint' : '');
        let status = '', btns = '';
        const up = st.dealer.cards.length ? st.dealer.cards[0] : -1;
        const dealerTxt = st.dealer.cards.length ? (st.dealer.hide ? 'the dealer shows ' + S.label(up) : 'the dealer has ' + handTotal(st.dealer.cards)) : '';
        if (L && L.bet) {
            betAmt = max(L.min, min(L.max, betAmt - betAmt % 10));
            status = '<b>your bet</b> \u00b7 ' + S.MIN_BET + ' to ' + L.max + ' \u00b7 you have ' + me.stack;
            btns += [10, 50, 100].map(v => `<button class="cz-tool" data-a="chip" data-v="${v}"${allow('bet') ? '' : ' disabled'}>+${v}</button>`).join('');
            btns += `<button class="cz-tool" data-a="chipclear"${allow('bet') ? '' : ' disabled'}>clear</button>`;
            btns += `<button class="cz-btn${hint('bet')}" data-a="bet"${allow('bet') ? '' : ' disabled'}>bet <span data-bet-amt>${betAmt}</span></button>`;
            if (!g.lesson) btns += `<button class="cz-btn" data-a="sit">sit this one out</button>`;
        } else if (L && L.insure) {
            status = 'the dealer shows an ace. ' + (L.even ? '<b>even money?</b> take 1 to 1 for your blackjack now' : '<b>insurance?</b> ' + L.cost + ' pays 2 to 1 if the dealer has blackjack');
            btns += `<button class="cz-btn${coach && coach.yes ? ' cz-hint' : ''}" data-a="ins-yes"${L.can ? '' : ' disabled'}>${L.even ? 'even money' : 'insure ' + L.cost}</button><button class="cz-btn${coach && !coach.yes ? ' cz-hint' : ''}" data-a="ins-no">no thanks</button>`;
        } else if (L) {
            const h = me.hands[L.hand];
            status = (me.hands.length > 1 ? 'hand ' + (L.hand + 1) + ' of ' + me.hands.length + ': ' : 'you have ') + '<b>' + handTotal(h.cards) + '</b> \u00b7 ' + dealerTxt + ' \u00b7 <b>your move</b>';
            btns += `<button class="cz-btn${hint('hit')}" data-a="hit"${allow('hit') ? '' : ' disabled'}>hit</button>`;
            btns += `<button class="cz-btn${hint('stand')}" data-a="stand"${allow('stand') ? '' : ' disabled'}>stand</button>`;
            btns += `<button class="cz-btn${hint('double')}" data-a="double"${L.double && allow('double') ? '' : ' disabled'}>double</button>`;
            btns += `<button class="cz-btn${hint('split')}" data-a="split"${L.split && allow('split') ? '' : ' disabled'}>split</button>`;
        } else {
            const tt = S.waitingOn(st);
            status = st.stage === 'done' ? (g.net[g.me] !== undefined ? (g.net[g.me] > 0 ? 'you won ' + g.net[g.me] : g.net[g.me] < 0 ? 'you lost ' + (-g.net[g.me]) : 'a push') + ' \u00b7 ' + dealerTxt : 'next round coming...')
                : tt >= 0 ? 'waiting on ' + esc(nameOf(st, tt)) + (dealerTxt ? ' \u00b7 ' + dealerTxt : '') : dealerTxt || 'dealing...';
            status += ' \u00b7 you have ' + me.stack;
            btns += `<button class="cz-btn" disabled>hit</button><button class="cz-btn" disabled>stand</button>`;
            if (g.online && me.stack < S.MIN_BET && (st.stage === 'bet' || st.stage === 'done')) btns += `<button class="cz-btn" data-a="topup">bring ${S.START_STACK} more</button>`;
        }
        if (g.pending) status += ' \u00b7 sending...';
        if (g.netDown) status += ' \u00b7 the line is down, waiting...';
        // the coach is clip, in the corner of the picture
        T.helper(!!prefs().coach);
        T.tip(coach ? `<em>${esc(coach.t === 'bet' ? 'bet' : coach.t === 'insure' ? (coach.yes ? 'take it' : 'no thanks') : coach.t)}.</em> ${esc(coach.why)}` : '');
        const chat = g.online ? `<span class="cz-chat"><input data-chat maxlength="120" placeholder="say something"><button class="cz-tool" data-a="chat">say</button></span>` : '';
        const mine = me.hands.length ? me.hands.map((h, k) => `<span style="display:inline-flex;gap:2px${me.hands.length > 1 && L && !L.bet && !L.insure && L.hand === k ? ';outline:2px solid #000080;outline-offset:2px' : ''}">${h.cards.map(c => K.cardHtml(c, { sm: me.hands.length > 1 || h.cards.length > 3 })).join('')}</span>`).join('') : '';
        const html = `<div class="cz-box cz-mine" data-mine>${mine || `<span class="cz-status">${me.bet ? 'bet ' + me.bet : 'no cards'}</span>`}</div>
            <div class="cz-box cz-ctl"><div class="cz-status" data-status>${status}</div><div class="cz-btns">${btns}${chat}</div></div>`;
        const input = T.panel.querySelector('[data-chat]');
        const draft = input ? input.value : '', typing = input && document.activeElement === input;
        if (T.panel._html === html) return;
        T.panel.innerHTML = html;
        T.panel._html = html;
        const inp2 = T.panel.querySelector('[data-chat]');
        if (inp2) { inp2.value = draft; if (typing) inp2.focus({ preventScroll: true }); }
    }
    function renderLesson(g) {
        if (!g.lesson) { if (T.lessonBox) T.lesson(null); return; }
        const L = g.lesson;
        const step = LESSON.steps[L.i];
        if (!step) { T.lesson(null); return; }
        const visible = !step.gate || step.gate(g);
        if (!visible) { if (T.lessonBox) T.lesson(null); L.shown = -1; return; }
        if (L.shown === L.i) return;
        L.shown = L.i;
        T.lesson(step, L.i + 1, LESSON.steps.length);
        if (step.who === 'dot98' && ff === 1) K.sfx.floppy();
    }
    function lessonHolds(g) {
        const step = LESSON.steps[g.lesson.i];
        if (!step) return false;
        const visible = !step.gate || step.gate(g);
        if (visible && g.lesson.shown !== g.lesson.i) render();
        return visible && !step.wait;
    }
    function lessonNext() {
        const g = G;
        if (!g || !g.lesson) return;
        const step = LESSON.steps[g.lesson.i];
        if (!step || step.wait) return;
        if (step.last) { finishLesson(); return; }
        g.lesson.i++;
        g.waitUntil = performance.now() + 400 / ff;
        render();
    }
    function finishLesson() {
        savePrefs({ tutorialDone: true });
        unlock('twentyone_lesson');
        if (T) T.lesson(null);
        leave();
        openMenu(true);
    }

    // ===============================================================
    // dialogs
    // ===============================================================
    function crewHtml() {
        return `<div class="cz-crew">${C.ORDER.map(k => `<div><b>${esc(C.CREW[k].name)}</b>${esc(C.CREW[k].blurb)}</div>`).join('')}</div>`;
    }
    function openMenu(force) {
        ensureTable();
        if (!force && G && G.st) { T.closeDialog(); render(); return; }
        const p = prefs(), s = stats();
        const lost = T._lost ? `<div class="cz-lost">${esc(T._lost)}</div>` : '';
        T._lost = '';
        T.dialog('21 98', `${lost}<p>twenty-one against the house, in the lounge of the <b>night owl</b>, an old ferry crossing the bosphorus at night. the dealer is a brass automaton; the regulars play the other spots.</p>
            <div class="cz-menu">
                ${G && G.st ? `<button class="cz-btn" data-a="dlgclose">back to the table<small>${G.online ? 'the online game is still on' : 'the round is waiting for you'}</small></button>` : ''}
                <button class="cz-btn" data-a="lesson">learn to play<small>${p.tutorialDone ? 'one stacked round, explained step by step' : 'new here? one stacked round, explained step by step'}</small></button>
                <button class="cz-btn" data-a="play">sit down with the regulars<small>${s.bankroll} in your bankroll \u00b7 bets 10 to 500</small></button>
                <button class="cz-btn" data-a="online">play online<small>with people; the regulars take the empty spots</small></button>
            </div>
            <div class="cz-row"><label>the shoe: <select data-decks>${S.DECKS.slice().sort((a, b) => a - b).map(n => `<option value="${n}"${n === p.decks ? ' selected' : ''}>${n} decks</option>`).join('')}</select></label>
            <label><input type="checkbox" data-coach${p.coach ? ' checked' : ''}> coach</label></div>
            ${crewHtml()}
            <p style="margin-top:8px;color:#444">rounds ${s.rounds} \u00b7 won ${s.won} \u00b7 lost ${s.lost} \u00b7 pushes ${s.pushes} \u00b7 blackjacks ${s.blackjacks} \u00b7 best round +${s.best}</p>`, '', { noClose: !(G && G.st) });
    }
    function chartHtml(here) {
        const ups = S.UPS;
        const head = `<tr><th></th>${ups.map(u => `<th>${u === 11 ? 'A' : u}</th>`).join('')}</tr>`;
        const rows = (title, table, keys, name) => `<tr><th colspan="${ups.length + 1}" style="text-align:left">${title}</th></tr>` + keys.map(k => `<tr><th>${name(k)}</th>${ups.map((u, j) => { const m = table[k][j]; const isHere = here && here.kind === title && here.key === k && here.up === u; return `<td class="${m}${isHere ? ' cz-here' : ''}">${m === 'X' ? 'Ds' : m}</td>`; }).join('')}</tr>`).join('');
        const hk = Object.keys(S.HARD).map(Number).sort((a, b) => b - a);
        const sk = Object.keys(S.SOFT).map(Number).sort((a, b) => b - a).filter(k => k >= 13);
        const pk = Object.keys(S.PAIRS).map(Number).sort((a, b) => b - a);
        return `<p>the best move for every hand against the dealer's up card, for this table (${'any decks'}, dealer stands on soft 17, double on any two, double after split). <b>H</b> hit, <b>S</b> stand, <b>D</b> double (else hit), <b>Ds</b> double (else stand), <b>P</b> split.</p>
            <table class="cz-tbl">${head}${rows('hard', S.HARD, hk, k => k)}${rows('soft', S.SOFT, sk, k => 'A,' + (k - 11))}${rows('pairs', S.PAIRS, pk, k => (k === 11 ? 'A,A' : k + ',' + k))}</table>`;
    }
    function rulesHtml() {
        const p = G && G.st ? G.st.decks : prefs().decks;
        return `<h3>the goal</h3><p>beat the dealer: finish closer to 21 without going over. you play the house, not the others at the table.</p>
            <h3>card values</h3><p>2 to 10 count their number; jack, queen, king count 10; an ace counts 1 or 11. a hand with an ace counted as 11 is <b>soft</b> (A,6 is soft 17): one more card cannot bust it. otherwise it is <b>hard</b>.</p>
            <h3>a round</h3><ul><li>bet 10 to 500, then two cards each, face up. the dealer gets one up and one down.</li>
            <li>dealer shows an ace: <b>insurance</b> is offered (half your bet, pays 2 to 1 if the hole card is a ten). with a blackjack it is called <b>even money</b>. with an ace or a ten up the dealer peeks: a dealer blackjack ends the round at once.</li>
            <li><b>hit</b>: one more card. <b>stand</b>: stop. <b>double</b>: double the bet on your first two cards and take exactly one card. <b>split</b>: a pair becomes two hands with a bet each; up to four hands; split aces get one card each; doubling after a split is allowed.</li>
            <li>the dealer then plays by a fixed rule: <b>hit 16 or less, stand on every 17</b>, soft 17 too.</li>
            <li>win pays 1 to 1, <b>blackjack</b> (ace and a ten-card as the first two, not after a split) pays 3 to 2, a tie is a push.</li></ul>
            <h3>the shoe</h3><p>${p} decks shuffled together; a cut card goes in 70 to 80 percent of the way, and when it comes out the shoe is shuffled after the round.</p>
            <h3>basic strategy</h3>${chartHtml()}
            <h3>the regulars</h3>${crewHtml()}
            <h3>keys</h3><p>h hit, s stand, d double, p split, b bet. drag the picture or use the arrows to look around.</p>`;
    }
    function broke() {
        const s = stats();
        T.dialog('broke', `<p>your chips are gone. the captain looks at the sea, then at you.</p><p>bankroll: <b>${s.bankroll}</b>.</p>`,
            `<button class="cz-btn" data-a="loan">borrow ${BANKROLL} from the captain</button><button class="cz-btn" data-a="leave">leave the table</button>`, { noClose: true });
        T.dlgOpen = 'broke';
    }

    // ===============================================================
    // input
    // ===============================================================
    function onClick(e) {
        const b = e.target.closest('[data-a]');
        if (!b || b.disabled) return;
        const a = b.dataset.a;
        const g = G;
        const L = g && g.st ? S.legal(g.st, g.me) : null;
        switch (a) {
            case 'menu': openMenu(true); break;
            case 'dlgclose': T.closeDialog(); T.panel._html = ''; render(); break;
            case 'rules': T.dialog('the rules', rulesHtml(), '', { wide: true }); break;
            case 'chart': {
                let here = null;
                if (L && L.hit) { const h = g.st.seats[g.me].hands[L.hand]; const c = S.chartCell(h.cards, g.st.dealer.cards[0]); here = { kind: c.kind === 'pair' ? 'pairs' : c.kind, key: c.key, up: S.valueOf(g.st.dealer.cards[0]) }; }
                T.dialog('basic strategy', chartHtml(here), '', { wide: true });
                break;
            }
            case 'coach': savePrefs({ coach: !prefs().coach }); T.panel._html = ''; render(); break;
            case 'quality': {
                const q = prefs().quality === 'low' ? 'high' : prefs().quality === 'high' ? 'auto' : 'low';
                savePrefs({ quality: q });
                T.v('quality', q);
                T.news('picture: ' + q + (q === 'auto' ? ' (drops to low when it runs slow)' : '') + '.');
                break;
            }
            case 'lesson': startLesson(); break;
            case 'play': resumeSolo(); break;
            case 'online':
                if (typeof openNetplay === 'function') openNetplay({ gameId: 'twentyone' });
                break;
            case 'lnext': lessonNext(); break;
            case 'lquit': if (T) T.lesson(null); leave(); openMenu(true); break;
            // the first chip after a clear starts the bet, the next ones add to it
            case 'chip': if (L && L.bet) { betAmt = max(S.MIN_BET, min(L.max, (cleared ? 0 : betAmt) + +b.dataset.v)); cleared = false; T.panel._html = ''; render(); } break;
            case 'chipclear': betAmt = S.MIN_BET; cleared = true; T.panel._html = ''; render(); break;
            case 'bet': doAct({ t: 'bet', amt: betAmt }); break;
            case 'sit': doAct({ t: 'bet', amt: 0 }); break;
            case 'ins-yes': doAct({ t: 'insure', yes: true }); break;
            case 'ins-no': doAct({ t: 'insure', yes: false }); break;
            case 'hit': case 'stand': case 'double': case 'split': doAct({ t: a }); break;
            case 'topup': if (g && !g.host) send(g, 'twentyone:topup', { m: g.mid }); else if (g && S.topUp(g.st, g.me, S.START_STACK)) changed(); break;
            case 'loan': record(s => { s.bankroll += BANKROLL; s.loans++; }); T.closeDialog(); if (g && S.topUp(g.st, g.me, BANKROLL)) { setWait(g); changed(); syncBank(); } break;
            case 'leave': T.closeDialog(); leave(); openMenu(true); break;
            case 'chat': sendChat(); break;
        }
    }
    function onChange(e) {
        if (e.target.matches('[data-coach]')) { savePrefs({ coach: e.target.checked }); if (T) T.panel._html = ''; render(); }
        else if (e.target.matches('[data-decks]')) { const d = +e.target.value; savePrefs({ decks: d }); if (T) { T.decks = d; T.v('rules', rulesFor(d)); } }
    }
    function onKey(e) {
        if (!G || !T || T.dlgOpen) return;
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-chat]')) sendChat(); return; }
        const k = e.key.toLowerCase();
        if (k.startsWith('arrow')) {
            T.v('nudge', k === 'arrowleft' ? -0.08 : k === 'arrowright' ? 0.08 : 0, k === 'arrowup' ? 0.05 : k === 'arrowdown' ? -0.05 : 0);
            e.preventDefault(); return;
        }
        const L = S.legal(G.st, G.me);
        if (!L) return;
        if (L.bet && k === 'b') doAct({ t: 'bet', amt: betAmt });
        else if (L.hit && k === 'h') doAct({ t: 'hit' });
        else if (L.hit && k === 's') doAct({ t: 'stand' });
        else if (L.double && k === 'd') doAct({ t: 'double' });
        else if (L.split && k === 'p') doAct({ t: 'split' });
        else return;
        e.preventDefault();
    }
    function sendChat() {
        const g = G;
        const inp = T && T.panel.querySelector('[data-chat]');
        if (!g || !g.session || !inp || !inp.value.trim()) return;
        g.session.chat(inp.value.trim().slice(0, 120));
        inp.value = '';
    }

    // ===============================================================
    // online
    // ===============================================================
    const hostIdOf = s => s.hostId || ((s.players.find(p => p.host) || {}).id) || '';
    function send(g, type, data, to) {
        const s = g.session;
        if (!s || !s.alive) return;
        if (g.host) s.send(type, data, to);
        else s.sendToHost(type, data);
    }
    function broadcast(g) {
        g.st.seats.forEach((p, i) => {
            if (p.bot || p.id === g.session.id) return;
            send(g, 'twentyone:state', { m: g.mid, st: S.view(g.st, i) }, p.id);
        });
    }
    function startOnline(session, opts) {
        const o = opts || {};
        const decks = S.DECKS.includes(+((o.options && o.options.decks) || (session.gameOptions && session.gameOptions.decks))) ? +((o.options && o.options.decks) || session.gameOptions.decks) : 6;
        ensureTable(decks);
        if (G && G.online && !G.host && G.session === session) { G.hiAt = performance.now(); send(G, 'twentyone:hi', { m: G.mid }); return; }
        leave(true);
        const ids = Array.isArray(o.slots) && o.slots.length ? o.slots : session.players.map(p => p.id);
        const people = ids.slice(0, S.MAX_SEATS).map(id => { const p = session.player(id); return { id, name: p ? p.name : 'player', bot: false }; });
        const seed = Number.isFinite(+o.seed) ? (+o.seed >>> 0) : seed32();
        const g = makeG({ session, host: !!session.isHost, online: true, mid: 'm' + seed });
        g.startD = o;
        G = g;
        T.closeDialog();
        T.clearTalk();
        if (g.host) {
            const fill = C.ORDER.slice(0, max(0, S.MAX_SEATS - people.length));
            // people in the middle spots, the regulars around them
            const seats = fill.slice(0, floor(fill.length / 2)).map(k => ({ id: k, name: C.CREW[k].name, bot: true, char: k }))
                .concat(people, fill.slice(floor(fill.length / 2)).map(k => ({ id: k, name: C.CREW[k].name, bot: true, char: k })));
            const secret = crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
            g.st = S.newTable({ seed, secret, decks, seats });
            g.me = max(0, g.st.seats.findIndex(p => p.id === session.id));
            g.lastEv = g.st.evN;
            g.waitUntil = performance.now() + 2200;
        }
        bindNet(g);
        if (g.host) { greet(); changed(); }
        else { g.hiAt = performance.now(); send(g, 'twentyone:hi', { m: g.mid }); render(); }
    }
    function freeChar(st) { return C.ORDER.find(k => !st.seats.some(p => p.char === k)) || ''; }
    function welcomeBack(g, id) {
        const i = g.st.seats.findIndex(p => p.id === id && p.left);
        if (i >= 0 && S.seatBack(g.st, i)) { changed(); return true; }
        return false;
    }
    function bindNet(g) {
        const s = g.session;
        g.offs.push(s.on('chat', c => {
            if (G !== g || !g.st || !T) return;
            const i = g.st.seats.findIndex(p => p.id === c.id);
            T.say(i >= 0 ? i : -1, null, String(c.text).slice(0, 120), { name: c.mine ? 'you' : c.from, force: true });
        }));
        if (g.host) {
            g.offs.push(
                s.on('twentyone:act', (d, from) => {
                    if (G !== g || !from || !d || typeof d !== 'object' || d.m !== g.mid) return;
                    delete g.calling[from.id];
                    welcomeBack(g, from.id);
                    const i = g.st.seats.findIndex(p => p.id === from.id && !p.bot);
                    const a = S.readAction(d.a);
                    if (i >= 0 && a && S.act(g.st, i, a)) { setWait(g); changed(); return; }
                    if (i >= 0) send(g, 'twentyone:state', { m: g.mid, st: S.view(g.st, i) }, from.id);
                }),
                s.on('twentyone:topup', (d, from) => {
                    if (G !== g || !from || !d || d.m !== g.mid) return;
                    const i = g.st.seats.findIndex(p => p.id === from.id && !p.bot);
                    if (i >= 0 && g.st.seats[i].stack < S.MIN_BET && S.topUp(g.st, i, S.START_STACK)) changed();
                }),
                s.on('twentyone:hi', (d, from) => {
                    if (G !== g || !from) return;
                    delete g.calling[from.id];
                    if (welcomeBack(g, from.id)) return;
                    const i = g.st.seats.findIndex(p => p.id === from.id);
                    if (i >= 0) send(g, 'twentyone:state', { m: g.mid, st: S.view(g.st, i) }, from.id);
                }),
                s.on('player-join', p => {
                    if (G !== g || !p) return;
                    const seats = g.st.seats;
                    let i = seats.findIndex(x => x.left && x.id === p.id);
                    if (i < 0) i = seats.findIndex(x => x.left && x.name === p.name);
                    if (i < 0) return;
                    seats[i].id = p.id;
                    if (g.startD) g.calling[p.id] = { at: 0, n: 0 };
                    welcomeBack(g, p.id);
                }),
                s.on('player-leave', p => {
                    if (G !== g || !p) return;
                    const i = g.st.seats.findIndex(x => x.id === p.id);
                    if (i >= 0 && S.seatBot(g.st, i, freeChar(g.st))) { setWait(g); changed(); }
                })
            );
        } else {
            g.offs.push(
                s.on('twentyone:state', (d, from) => {
                    if (G !== g || !from || from.id !== hostIdOf(s) || !d || typeof d !== 'object') return;
                    const st = d.st;
                    if (!st || st.v !== 1 || st.game !== 'twentyone' || !Array.isArray(st.seats) || !Array.isArray(st.log) || !st.dealer) return;
                    if (d.m !== g.mid) { g.mid = String(d.m); g.lastEv = 0; g.recorded = {}; }
                    else if (g.st && st.evN < g.st.evN) return;
                    const first = !g.st;
                    g.st = st; g.me = st.me; g.pending = false; g.netDown = false;
                    if (first) { g.lastEv = st.evN; greet(); if (T.decks !== st.decks) { T.decks = st.decks; T.v('rules', rulesFor(st.decks)); } }
                    g.waitUntil = performance.now() + 700;
                    readEvents(g);
                    render();
                }),
                s.on('player-leave', p => { if (G === g && p && p.host) lost('the host left the table.'); }),
                s.on('net:down', () => { if (G === g) { g.netDown = true; render(); } }),
                s.on('net:up', () => { if (G === g && g.netDown) { g.netDown = false; send(g, 'twentyone:hi', { m: g.mid }); render(); } }),
                s.on('closed', () => { if (G === g) lost('the table closed.'); })
            );
        }
    }
    function lost(why) {
        const s = G && G.session;
        leave();
        if (T) T._lost = why;
        openMenu(true);
        if (s && s.alive) s.leave();
    }
    function leave(keepSession) {
        const g = G;
        if (!g) return;
        syncBank();
        g.offs.forEach(off => { try { off(); } catch (e) { } });
        g.offs = [];
        if (!keepSession && g.session && g.session.alive) g.session.leave();
        if (T && g.st && !g.lesson) {
            const bots = botSeats(g.st);
            if (bots.length) T.line(bots[0], charOf(g.st, bots[0]), 'leave', null, { force: true });
        }
        G = null;
        if (T) { T.v('sync', idleModel()); T.setPlates([]); T.panel.innerHTML = ''; T.panel._html = ''; }
    }
    const idleModel = () => ({ seats: ['reed', 'dot98', null, 'crazyjoe', 'patron'], me: 2, cards: {}, chips: {}, handsOf: [1, 1, 1, 1, 1], turn: -1 });

    window.startTwentyOne = function () {
        ensureTable();
        if (G && G.st) { T.closeDialog(); render(); }
        else { T.v('sync', idleModel()); openMenu(true); }
        return T.win;
    };
    function paintAvatar(canvas) {
        const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
        const s = window.Netplay && Netplay.current;
        const i = s ? max(0, s.players.findIndex(p => p.id === canvas.dataset.pid)) : 0;
        c.fillStyle = '#1b5e78'; c.fillRect(0, 0, w, h);
        const draw = (x, y, rot, label, red) => {
            c.save(); c.translate(x, y); c.rotate(rot);
            c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = max(1, w / 48);
            c.fillRect(-w * 0.2, -h * 0.28, w * 0.4, h * 0.56); c.strokeRect(-w * 0.2, -h * 0.28, w * 0.4, h * 0.56);
            c.fillStyle = red ? '#c8141e' : '#141414'; c.font = 'bold ' + floor(h * 0.24) + 'px Tahoma, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText(label, 0, 0); c.restore();
        };
        const pairs = [['A', 'K'], ['10', 'A'], ['J', 'A'], ['A', 'Q'], ['7', '7'], ['9', '2']];
        const pr = pairs[i % pairs.length];
        draw(w * 0.38, h * 0.52, -0.18, pr[0], i % 2 === 0);
        draw(w * 0.62, h * 0.48, 0.16, pr[1], i % 2 === 1);
    }
    if (window.Netplay) {
        Netplay.registerGame({
            id: 'twentyone',
            name: '21 98',
            start: (s, opts) => { if (opts && opts.solo) { window.startTwentyOne(); return; } startOnline(s, opts); },
            startSolo: () => window.startTwentyOne(),
            soloLabel: 'play with the regulars',
            paintAvatar
        });
    }
    window.TWENTYONE_ENGINE = {
        sim: S,
        LESSON,
        state: () => (G ? G.st : null),
        game: () => G,
        table: () => T,
        stage: () => (T ? T.view : null),
        screen: () => (!T ? 'none' : G && G.st ? (G.lesson ? 'lesson' : 'play') : 'menu'),
        startSolo: o => { startSolo(o); return G; },
        startLesson,
        lessonNext,
        lessonStep: () => (G && G.lesson ? G.lesson.i : -1),
        act: a => doAct(a),
        legal: () => (G && G.st ? S.legal(G.st, G.me) : null),
        ff: n => { ff = max(1, n | 0); if (G) G.waitUntil = 0; },
        auto: on => { if (G) { G.auto = !!on; G.waitUntil = 0; } },
        counts: () => (G && G.st ? counts(G.st) : null),
        stats,
        prefs,
        redraw: () => { if (T) T.panel._html = ''; render(); },
        menu: () => openMenu(true),
        leave: () => { leave(); openMenu(true); }
    };
    void abs;
})();

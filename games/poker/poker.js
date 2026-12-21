// ===================================================================
// poker 98: no-limit hold'em in the lounge of the night owl
//
// The window, the clock and the talk. The rules are poker-sim.js; the
// room, the bubbles and the voices are games/casino/. Solo is a cash table
// (a bankroll that stays between visits, rebuys from it) or a tournament
// (blinds rise every few hands, last one with chips wins); the four
// regulars fill the seats. Online the host runs the table and every guest
// gets view(st, seat): their own cards, nobody else's, never the deck.
// ===================================================================
(function () {
    'use strict';
    const S = window.PK_SIM, C = window.CASINO_CREW, K = window.CASINO;
    const { max, min, floor, round } = Math;
    const esc = K.esc;
    const PREFS = 'mrhakan98-poker-prefs', STATS = 'mrhakan98-poker-stats', SAVE = 'mrhakan98-poker-save';
    const BANKROLL = 5000;
    // how long the table waits, in ms, before the next thing happens
    // a move is a beat: the camera turns to the one whose turn it is while they think,
    // they act with their move called out over their plate, and the camera stays on
    // them for `hold` before it moves on (`mine`: after the player's own move)
    const PACE = { think: { reed: 2100, dot98: 1300, patron: 1800, crazyjoe: 1500, plain: 1500 }, street: 1300, show: 900, paid: 3300, done: 600, first: 1200, hold: 1500, mine: 650 };

    const prefs = () => Object.assign({ coach: false, tutorialDone: false, opps: 4, quality: 'auto' }, K.readJson(PREFS) || {});
    const savePrefs = p => K.writeJson(PREFS, Object.assign(prefs(), p));
    const stats = () => Object.assign({ hands: 0, won: 0, biggest: 0, best: -1, tourneys: 0, tourneyWins: 0, bankroll: BANKROLL, loans: 0, beat: {} }, K.readJson(STATS) || {});
    const record = f => { const s = stats(); f(s); K.writeJson(STATS, s); return s; };
    // (earned in a showdown not yet played out: kept now, its toast comes with the winner)
    function unlock(id) {
        try {
            if (typeof unlockAchievement !== 'function') return;
            const sd = G && G.show && !G.show.paid ? G.show : null;
            const toast = unlockAchievement(id, sd ? { quiet: true } : undefined);
            if (sd && typeof toast === 'function') sd.toasts.push(toast);
        } catch (e) { }
    }
    const seed32 = () => (Math.floor(performance.now() * 1000) ^ Date.now() ^ (crypto && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : 0)) >>> 0;

    let T = null;         // the table window (casino-ui)
    let G = null;         // the game in it
    let ff = 1;           // the clock, turned up for the tests
    let timer = 0;
    let raiseTo = 0;      // the slider

    // ===============================================================
    // the lesson: a dealt hand, a script for the two at the table
    // ===============================================================
    const LESSON = {
        // you on the button, the captain small blind, DOT big blind.
        // dealt from the captain: Q♠ 8♣ A♥ J♦ 6♦ K♥, burn, Q♥ 7♥ 2♣, burn, 9♠, burn, 3♥
        deck: [49, 6, 38, 22, 17, 37, 42, 36, 31, 0, 15, 46, 8, 27],
        moves: [
            { s: 1, t: 'call' }, { s: 2, t: 'call' },
            { s: 1, t: 'check' }, { s: 2, t: 'raise', to: 60 }, { s: 1, t: 'call' },
            { s: 1, t: 'check' }, { s: 2, t: 'check' },
            { s: 1, t: 'raise', to: 120 }, { s: 2, t: 'fold' }, { s: 1, t: 'call' }
        ],
        steps: [
            { who: 'reed', seat: 1, text: 'hadi bakalım. this is texas hold\'em. everyone gets two cards of their own, five more come in the middle for everybody, and you make the best five out of those seven. the best hand, or the last one still in, takes the chips.', html: 'hadi bakalım. this is <b>texas hold\'em</b>. everyone gets two cards of their own, five more come in the middle for everybody, and you make the <b>best five out of those seven</b>. the best hand, or the last one still in, takes the chips. <button class="cz-tool" data-a="rules">see the hand ranks</button>' },
            { who: 'dot98', seat: 2, text: 'BLINDS. TWO SEATS LEFT OF THE BUTTON PAY BEFORE THEY SEE A CARD. SMALL BLIND 10, BIG BLIND 20. THE BUTTON MOVES ONE SEAT EVERY HAND. 100.00% FAIR.', html: 'BLINDS. the two seats left of the <b>button</b> (the white disc, that is you) pay before they see a card: the captain the <b>small blind</b>, 10, me the <b>big blind</b>, 20. the button moves one seat every hand, so everyone pays in turn. the later you act, the more you know. 100.00% FAIR.', hl: ['seat0.button', 'seat1.bet', 'seat2.bet'] },
            { who: 'reed', seat: 1, text: 'those two cards in front of you are yours alone. ace and king, both hearts. a fine start.', html: 'the two cards at the bottom are <b>yours alone</b>. nobody else sees them. ace and king, both hearts: a fine start.', hl: ['seat0.hole'] },
            {
                who: 'reed', seat: 1, gate: g => myTurnOn(g, 0), wait: ['raise'], waitText: 'press raise', raise: 60,
                text: 'four rounds of betting. on each you may fold, check, call or raise. with ace king, we raise.',
                html: 'there are <b>four betting rounds</b>: now, after the flop, the turn and the river. on your turn:<br><b>fold</b> gives up the hand. <b>check</b> passes, if nobody bet. <b>call</b> matches the bet. <b>raise</b> puts in more, and the others must match it.<br>with ace king, we raise. press <b>raise</b>.'
            },
            {
                who: 'reed', seat: 1, gate: g => myTurnOn(g, 1),
                text: 'the flop. three cards for everybody. you have four hearts: one more heart and you have a flush.',
                html: 'the <b>flop</b>: three cards in the middle, for everybody. read the board: queen, seven, two. you have nothing paired, but <b>four hearts</b>: one more and you have a flush. that is a draw.', hl: ['board']
            },
            {
                who: 'dot98', seat: 2, wait: ['call'], waitText: 'press call',
                text: 'I BET 60. YOU PAY 60 TO WIN 240. NINE HEARTS LEFT. 34.97%. CALL.',
                html: 'I BET 60. <b>pot odds</b> in one sentence: you pay 60 to win the 240 in the middle, so you need to win more than one time in five (20%). nine hearts are left with two cards to come: about 35%. 34.97%, IN FACT. so: <b>call</b>.', hl: ['pot', 'seat2.bet']
            },
            {
                who: 'reed', seat: 1, gate: g => myTurnOn(g, 2), wait: ['check'], waitText: 'press check',
                text: 'the turn. no heart. nobody bet, so you can check: see the last card for free.',
                html: 'the <b>turn</b>, a nine. no heart. nobody bet, so <b>check</b>: you see the last card for free.', hl: ['board']
            },
            {
                who: 'reed', seat: 1, gate: g => myTurnOn(g, 3), wait: ['raise'], waitText: 'press raise', raise: 360,
                text: 'the river. a heart. you have the best flush there is. i bet, so raise and make me pay.',
                html: 'the <b>river</b>: the three of hearts. you have an ace-high flush, the best hand this board allows (the <b>nuts</b>). i bet 120. so <b>raise</b> and make me pay. aman.', hl: ['board']
            },
            {
                who: 'dot98', seat: 2, gate: g => g.st.hand && (g.st.hand.stage === 'paid' || g.st.hand.stage === 'done'),
                text: 'SHOWDOWN. THE LAST ONE WHO BET SHOWS FIRST. THEN EVERYONE ELSE STILL IN. FLUSH BEATS ONE PAIR. I FOLDED. 0.00% REGRET.',
                html: 'SHOWDOWN. when the last bet is called, the cards come up: <b>the last one who bet or raised shows first</b>, then everyone else still in, one by one. flush beats one pair. you win the pot. I FOLDED. 0.00% REGRET.'
            },
            {
                who: 'reed', seat: 1, last: true,
                text: 'that is the whole game. the rest is patience, and watching the others. hadi, a real table.',
                html: 'that is the whole game. the rest is patience, and <b>watching the others</b>: everyone at this table has habits. the <b>coach</b> button gives you a hint on every move, and the <b>rules</b> are always one click away. hadi, a real table?'
            }
        ]
    };
    function myTurnOn(g, street) {
        const h = g.st.hand;
        return !!h && h.stage === 'bet' && h.street === street && h.turn === g.me;
    }

    // ===============================================================
    // the window
    // ===============================================================
    function ensureTable() {
        if (T && T.alive && T.win.isConnected) {
            T.win.style.display = '';
            if (typeof ieHighestZ === 'number') T.win.style.zIndex = ++ieHighestZ;
            return T;
        }
        T = K.createTable({ title: 'poker 98', icon: 'style', game: 'poker', cls: 'pk-window', loading: 'shuffling the deck...', quality: prefs().quality });
        T.tools.innerHTML = `<button class="cz-tool" data-a="menu">menu</button><button class="cz-tool" data-a="rules">rules</button><button class="cz-tool" data-a="coach">coach</button><button class="cz-tool" data-a="quality" title="picture quality">picture</button>`;
        T.root.addEventListener('click', onClick);
        T.root.addEventListener('input', onInput);
        T.win.addEventListener('keydown', onKey);
        T.onKey = onKey;
        T.onClose = () => { leave(); clearInterval(timer); timer = 0; T = null; };
        T.onHidden = hid => { if (G && !G.online) G.paused = hid; };
        clearInterval(timer);
        timer = setInterval(tick, 50);
        return T;
    }

    // ===============================================================
    // a game
    // ===============================================================
    function makeG(o) {
        return Object.assign({
            st: null, host: true, online: false, session: null, me: 0, mid: '', lastEv: 0, waitUntil: 0, paused: false,
            auto: false, offs: [], calling: {}, startD: null, lesson: null, tags: {}, turnSeen: -1, bluff: {}, streak: 0,
            recorded: {}, startStacks: [], lastTalk: 0, idleAt: 0, pending: false, pendingAt: 0, hiAt: 0, chat: []
        }, o);
    }
    function crewFor(n) { return C.ORDER.slice(0, n); }
    function startSolo(o) {
        ensureTable();
        leave();
        o = o || {};
        const p = prefs();
        const mode = o.mode === 'tourney' ? 'tourney' : 'cash';
        const opps = max(1, min(4, o.opps || p.opps || 4));
        savePrefs({ opps });
        const seed = Number.isInteger(o.seed) ? o.seed >>> 0 : seed32();
        const name = (window.Netplay && Netplay.profile && Netplay.profile().name) || 'you';
        const seats = [{ id: 'me', name, bot: false }].concat(crewFor(opps).map(k => ({ id: k, name: C.CREW[k].name, bot: true, char: k })));
        let stack;
        if (mode === 'cash') {
            // the buy-in comes out of the bankroll; a broke bankroll gets a loan from the captain
            let bank = stats().bankroll;
            if (bank < S.CASH_BUYIN) { record(s => { s.bankroll = BANKROLL; s.loans++; }); bank = BANKROLL; T.news('the captain spots you ' + BANKROLL + '. "pay me back in stories."', 4000); }
            record(s => { s.bankroll -= S.CASH_BUYIN; });
            stack = S.CASH_BUYIN;
        }
        const st = S.newTable({ seed, secret: o.secret, mode, seats, stack, blinds: o.blinds, button: Number.isInteger(o.button) ? o.button : undefined, deck: o.deck });
        seats.forEach((s, i) => { if (s.bot && mode === 'cash') st.seats[i].stack = S.CASH_BUYIN; });
        G = makeG({ st, host: true, me: 0, mid: 'solo' + seed });
        T.closeDialog();
        T.clearTalk();
        if (!o.quiet) greet();
        G.waitUntil = performance.now() + 1800 / ff;
        changed(true);
        return G;
    }
    function startLesson() {
        const g = startSolo({ mode: 'cash', opps: 2, seed: 98, secret: 98, button: 0, blinds: [10, 20], deck: LESSON.deck.slice(), quiet: true });
        // the lesson is not on the bankroll
        record(s => { s.bankroll += S.CASH_BUYIN; });
        g.st.mode = 'lesson';
        g.lesson = { i: 0, moves: LESSON.moves.slice(), shown: -1 };
        // the hand is dealt before the first word
        S.advance(g.st);
        g.waitUntil = performance.now() + 600;
        changed(true);
    }
    function resumeSolo() {
        const sv = K.readJson(SAVE);
        if (!sv || !sv.st || sv.st.game !== 'poker' || sv.st.v !== 1) return;
        ensureTable();
        leave();
        G = makeG({ st: sv.st, host: true, me: 0, mid: 'solo' + sv.st.seed });
        G.lastEv = sv.st.evN;
        T.closeDialog();
        T.clearTalk();
        greet();
        T.news('back at the table.');
        changed(true);
    }
    function saveSolo() {
        const g = G;
        if (!g || g.online || g.lesson || !g.st) return;
        if (g.st.over) { try { localStorage.removeItem(SAVE); } catch (e) { } return; }
        K.writeJson(SAVE, { st: g.st, at: Date.now() });
    }
    // cashing out: what is in front of you goes back to the bankroll
    function cashOut() {
        const g = G;
        if (!g || g.online || g.lesson || !g.st || g.st.mode !== 'cash' || g.cashed) return;
        const p = g.st.seats[g.me];
        const h = g.st.hand;
        const inHand = h && h.dealt[g.me] && !['paid', 'done'].includes(h.stage) ? h.contrib[g.me] : 0;
        g.cashed = true;
        record(s => { s.bankroll += p.stack; });
        T && T.news('you cash out ' + p.stack + (inHand ? ' (and leave ' + inHand + ' in the pot)' : '') + '.', 3000);
        try { localStorage.removeItem(SAVE); } catch (e) { }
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

    // ===============================================================
    // the clock
    // ===============================================================
    function tick() {
        const g = G;
        if (!T || !T.alive || !g || !g.st) return;
        const now = performance.now();
        stepReveal(g, now);
        stepShow(g, now);
        if (g.hold && now >= g.hold.until) { g.hold = null; render(); }
        if (!g.host) { guestTick(g, now); return; }
        if (g.online) callBack(g);
        if (g.paused || g.st.over || (T.dlgOpen && !g.online)) return;
        // the table waits for the board to be down and the showdown to be played out
        // (endReveal and endShow set the next wait)
        if (g.reveal || g.show) return;
        idleTalk(g, now);
        if (g.lesson && lessonHolds(g)) return;
        if (now < g.waitUntil) return;
        const st = g.st;
        const h = st.hand;
        let moved = false;
        if (!h || h.stage === 'done') {
            // a cash table: out of chips, the player decides what next
            const meP = st.seats[g.me];
            if (!g.online && st.mode === 'cash' && meP.stack === 0 && !g.auto) { broke(); return; }
            if (g.lesson && h && h.stage === 'done') return;
            // the last hand of a tournament advances to nothing, but the table still has to hear it is over
            moved = S.advance(st) || st.over;
        } else if (h.stage === 'bet') {
            const t = h.turn;
            if (t >= 0 && isBot(st, t)) {
                let a = null;
                if (g.lesson && g.lesson.moves.length && g.lesson.moves[0].s === t) a = g.lesson.moves.shift();
                if (!a || !S.legal(st, t)) a = S.bot(st, t);
                if (a && a.bluff) g.bluff[t] = h.no;
                moved = S.act(st, t, a) || S.act(st, t, S.legal(st, t).check ? { t: 'check' } : { t: 'fold' });
            }
        } else moved = S.advance(st);
        if (moved) { changed(); setWait(g); }
    }
    function setWait(g) {
        const st = g.st, h = st.hand, now = performance.now();
        let w = 0;
        if (!h) w = PACE.first;
        else if (h.stage === 'bet') {
            const t = h.turn;
            if (t >= 0 && isBot(st, t)) {
                const last = st.log[st.log.length - 1];
                w = PACE.think[charOf(st, t) || 'plain'] || 900;
                if (last && (last.e === 'street' || last.e === 'hand' || last.e === 'blind')) w += 700;
                if (st.seats[t].tilt) w *= 0.6;               // tilted: quick and careless
            }
        } else if (h.stage === 'deal') w = PACE.street;
        else if (h.stage === 'show') w = PACE.show;
        else if (h.stage === 'paid') w = PACE.paid;
        else if (h.stage === 'done') w = PACE.done;
        // the next one starts thinking once the last move has been seen
        g.waitUntil = max(now, g.hold ? g.hold.until : 0) + w / ff;
    }
    // the board, the way it goes on TV: before the cards come, the camera goes round
    // whoever is still in and lets them sweat; then each card is laid down on its own,
    // slowly, and only then does the betting start. a hold with no seat (s -1) keeps
    // the turn and the buttons back meanwhile. not on a test clock, nor in a lesson
    const REVEAL = { look: 720, lookOne: 560, gap: 760, fly: 1000, flyOne: 1150, settle: 450 };
    function startReveal(g, e) {
        const st = g.st, h = st.hand;
        const n = e.cards ? e.cards.length : 0;
        if (!h || !n || g.lesson || PACE.hold / ff < 50) return;
        const seats = [];
        for (let k = 1; k <= st.seats.length; k++) {
            const j = (g.me + k) % st.seats.length;
            if (j !== g.me && h.dealt[j] && !h.folded[j] && !h.mucked[j]) seats.push(j);
        }
        const per = n > 1 ? REVEAL.look : REVEAL.lookOne;
        const sweep = seats.length * per;
        const fly = n > 1 ? REVEAL.fly : REVEAL.flyOne;
        const land = (n - 1) * REVEAL.gap + fly;
        const end = sweep + land + REVEAL.settle;
        const now = performance.now();
        g.reveal = { t0: now, last: now, shotAt: now, from: max(0, h.board.length - n), seats, per, sweep, fly, end, step: -1, dealt: false };
        g.hold = { s: -1, until: max(g.hold ? g.hold.until : 0, now + end / ff) };
        seats.forEach(s => T.v('nerves', s, (sweep + land) / 1000 / ff));
        // the title under the faces, gone before the cards come down
        T.title(e.street === 1 ? 'the flop' : e.street === 2 ? 'the turn' : 'the river', max(900, sweep) / ff);
    }
    function stepReveal(g, now) {
        const r = g.reveal;
        if (!r) return;
        // while the picture stands still (minimised, a hidden tab, a phone held upright) so
        // does a solo reveal: its clocks move on with the time that went by. an online
        // host's table can't wait for one player's window: there the reveal runs on, and
        // is not kept for cards that can't be seen land
        const gone = now - r.last;
        r.last = now;
        const still = T.hidden || T.upright || document.hidden;
        if (still && !g.online) { r.t0 += gone; r.shotAt += gone; return; }
        if (!g.st || !g.st.hand) { endReveal(g); render(); return; }
        // the faces: each one gets its own time on screen from when it was shown, however
        // late the tick (a busy machine), so none is skipped
        if (r.step < r.seats.length && !still) {
            if (r.step >= 0 && now - r.shotAt < r.per / ff) return;
            r.step++;
            if (r.step < r.seats.length) { r.shotAt = now; T.v('shot', { seat: r.seats[r.step] }); return; }
        }
        if (!r.dealt) {
            // the cards get their whole time to come down from here
            r.dealt = true;
            r.t0 = now - r.sweep / ff;
            T.v('shot', { board: true });
            render();
            return;
        }
        const el = (now - r.t0) * ff;
        if (el < r.end) return;
        // a frame counts at most 50 ms. wait for the last card, however slow the
        // picture, but not forever if it stops. count visible time, not the test clock.
        const v = T.view;
        if (!still && v && v.cardsOnTable && v.cardsOnTable().some(c => c.moving && /^board/.test(c.id))) {
            const progress = v.clock ? v.clock() : v.stats().frames;
            if (progress !== r.progress) { r.progress = progress; r.movedAt = now - r.t0; }
            if (now - r.t0 - r.movedAt < 4000) return;
        }
        endReveal(g);
        render();
    }
    // the reveal is over, or called off (a new hand, the clock changed, the table left):
    // its hold goes, the camera comes back, the table plays on after a normal wait
    function endReveal(g) {
        if (!g.reveal) return;
        g.reveal = null;
        if (g.hold && g.hold.s === -1) g.hold = null;
        if (T) T.v('shot', null);
        if (g.host && g.st) setWait(g);
    }
    // the showdown, the way it goes on TV: the camera goes to each one who shows, in
    // the order they show, and their two cards turn over slowly, the hand named once
    // they are up. then the winner, and only then the chips. the sim has settled it all at once: the table holds back the cards,
    // the payout and what is said about it (the events after the shows) until their
    // moment. not on a test clock, nor in a lesson
    const SHOW = { first: 350, look: 2300, name: 1500, win: 2700, after: 1800, flip: 0.85, flipGap: 0.3, flipAt: 0.4 };
    const showOn = (g, h) => (g.show && h && g.show.no === h.no ? g.show : null);
    const showable = (g, h) => !!(T && h && h.stage === 'paid' && !g.lesson && PACE.hold / ff >= 50);
    function collectShow(g, h) {
        if (!g.show) {
            const won = () => h.results ? h.results.reduce((a, r) => (r.winners.forEach((w, k) => { a[w] = (a[w] || 0) + r.shares[k]; }), a), {}) : {};
            const pre = {};
            if (h.allShown) h.dealt.forEach((d, j) => { if (d && !h.folded[j]) pre[j] = 1; });
            g.show = { h, no: h.no, steps: [], later: [], toasts: [], up: pre, paid: false, started: false, i: -1, at: 0, last: 0, named: false, namedAt: 0, won: won(), pot: (h.results || []).reduce((a, r) => a + r.amt, 0) };
        }
        return g.show;
    }
    function startShow(g) {
        const sd = g.show, now = performance.now();
        sd.started = true;
        sd.at = now; sd.last = now;
        const win = (sd.h.results || [])[0];
        sd.steps.push({ kind: 'win', s: win ? win.winners[0] : -1 });
        render();
    }
    function stepShow(g, now) {
        const sd = g.show;
        if (!sd || !sd.started) return;
        const gone = now - sd.last;
        sd.last = now;
        if ((T.hidden || T.upright || document.hidden) && !g.online) { sd.at += gone; sd.namedAt += gone; return; }
        // (a guest gets a fresh copy of the hand with every update: it is the same hand by number)
        if (!g.st || !g.st.hand || g.st.hand.no !== sd.no) { endShow(g); return; }
        const st = g.st;
        const step = sd.steps[sd.i];
        // the hand is named once both cards are up: on the stage's clock, which runs
        // slower than this one on a busy machine (up to six times as long; a table
        // nobody is looking at does not wait on it)
        if (step && step.kind === 'show' && !sd.named) {
            const el = now - sd.at, v = T.view;
            const seen = !(T.hidden || T.upright || document.hidden);
            const turning = seen && v && v.cardsOnTable ? v.cardsOnTable().some(c => c.id.startsWith('seat' + step.s + '.hole') && (c.moving || c.code < 0)) : false;
            if (el < SHOW.name / ff || (turning && el < 6 * SHOW.name / ff)) return;
            sd.named = true;
            sd.namedAt = now;
            g.tags[step.s] = step.hand;
            if (step.s === g.me) T.news('you show ' + step.hand + '.', 2600);
            else T.callout(step.s, nameOf(st, step.s), step.hand, 'show', (SHOW.look - SHOW.name + 900) / ff);
            render();
        }
        // then a good look at it before the next one
        if (sd.i < 0 ? now - sd.at < SHOW.first / ff : step.kind === 'show' ? now - sd.namedAt < (SHOW.look - SHOW.name) / ff : now - sd.at < SHOW.win / ff) return;

        if (sd.i + 1 >= sd.steps.length) { endShow(g); return; }
        sd.i++; sd.at = now; sd.named = false;
        const s = sd.steps[sd.i];
        T.v('shot', s.s >= 0 && s.s !== g.me ? { seat: s.s, cards: s.kind !== 'win' } : null);
        if (s.kind === 'show') { sd.up[s.s] = 1; if (s.s !== g.me) T.v('play', s.s, 'talk', SHOW.look / 1000 / ff); }
        else {
            // the winner: the chips go, the table says what it has to say about it
            sd.paid = true;
            sd.toasts.splice(0).forEach(f => f());
            for (const w in sd.won) if (+w !== g.me) T.callout(+w, nameOf(st, +w), 'wins ' + sd.won[w], 'win', SHOW.win / ff);
            const later = sd.later; sd.later = [];
            later.forEach(f => f());
        }
        render();
    }
    // the showdown is over, or called off (a new hand, the clock changed, another match):
    // what was held back happens now (if it is still the same hand), the camera comes back, the table plays on after a short wait
    function endShow(g, drop) {
        const sd = g.show;
        if (!sd) return;
        const same = !!(g.st && g.st.hand && g.st.hand.no === sd.no);
        g.show = null;
        // what the table was going to see and hear: now, or not at all once the hand is gone
        const later = sd.later; sd.later = [];
        const toasts = sd.toasts.splice(0);
        if (same && !drop) { toasts.forEach(f => f()); later.forEach(f => f()); }
        if (T) T.v('shot', null);
        if (g.host && g.st) { setWait(g); if (sd.started && same) g.waitUntil = performance.now() + SHOW.after / ff; }
        render();
    }
    // the board as far as the table has seen it
    const shownBoard = (g, h) => (g.reveal && !g.reveal.dealt ? h.board.slice(0, g.reveal.from) : h.board);
    // the moment after a move: the camera is still on whoever made it and
    // nobody's turn is shown yet (the player's buttons come after it too)
    const held = g => !!(g && (g.reveal || g.show || (g.hold && performance.now() < g.hold.until)));
    const myMove = g => (g && g.st && !held(g) ? S.legal(g.st, g.me) : null);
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
            send(g, 'poker:hi', { m: g.mid });
        }
        if (g.auto && g.st && !g.pending && myMove(g) && now >= g.waitUntil) {
            const a = S.advise(g.st, g.me, 120);
            if (a) doAct({ t: a.t, to: a.to });
        }
        idleTalk(g, now);
    }
    // the player is slow, or nobody is talking: the regulars fill the air
    function idleTalk(g, now) {
        if (!T || g.lesson) return;
        const st = g.st;
        if (!st || now < T.quietSince + 9000 / max(1, ff) || ff > 1) return;
        if (now - g.lastTalk < 16000) return;
        g.lastTalk = now;
        const seatOf = {};
        st.seats.forEach((p, i) => { if (p.bot && p.char && i !== g.me && !p.out) seatOf[p.char] = i; });
        const keys = Object.keys(seatOf);
        if (!keys.length) return;
        const waiting = st.hand && st.hand.stage === 'bet' && st.hand.turn === g.me;
        if (!waiting && keys.length >= 2 && T.rnd() < 0.55 && T.banter(seatOf)) return;
        const k = keys[floor(T.rnd() * keys.length)];
        T.line(seatOf[k], k, waiting ? 'idle' : (T.rnd() < 0.5 ? 'idle' : 'think'), { name: meName(), odds: C.fakeOdds(T.rnd) });
        if (k === 'patron') K.sfx.watch(); else if (k === 'crazyjoe') K.sfx.flick();
    }

    // ===============================================================
    // what happened: talk, sounds, the news line, the stats
    // ===============================================================
    function readEvents(g) {
        const st = g.st;
        const fresh = st.log.filter(e => e.n > g.lastEv);
        if (!fresh.length) return;
        g.lastEv = st.log[st.log.length - 1].n;
        for (const e of fresh) onEvent(g, e);
        if (g.show && !g.show.started) startShow(g);
    }
    function nameOf(st, i) { const p = st.seats[i]; if (!p) return '?'; return i === (G && G.me) ? 'you' : p.name; }
    function onEvent(g, e) {
        const st = g.st, h = st.hand;
        const quick = ff > 1;
        const say = (i, ev, vars, o) => { const k = charOf(st, i); if (k && !quick) return T.line(i, k, ev, Object.assign({ name: meName() }, vars || {}), o); return false; };
        // a showdown being put together: what comes after the shows waits for the winner,
        // and runs against the state it came with (a guest's copy is replaced every update)
        // the hand's accounting is done at once (a save or a leave mid-showdown must not
        // lose it); only what the table sees and hears waits
        if (g.show && !g.show.started && e.e !== 'show' && e.e !== 'hand') {
            if (e.e === 'paid') { onPaid(g, e); return; }
            if (e.e === 'win') royal(g, e);
            g.show.later.push(() => { const cur = g.st; g.st = st; try { onEvent(g, e); } finally { g.st = cur; } });
            return;
        }
        switch (e.e) {
            case 'hand': {
                endShow(g);
                // a line still waiting from the last hand is not said over this one
                T.talkQ.length = 0;
                g.tags = {};
                endReveal(g);
                g.startStacks = st.seats.map(p => p.stack);
                if (h) h.startStack && h.startStack.forEach((v, i) => { g.startStacks[i] = v; });
                if (!quick) K.sfx.shuffle();
                if (T.rnd() < 0.22) { const bots = botSeats(st); if (bots.length) say(bots[floor(T.rnd() * bots.length)], 'deal'); }
                // joe on tilt: you can see it on him
                st.seats.forEach((p, i) => { if (p.char === 'crazyjoe' && p.tilt > 0) { g.tags[i] = 'on tilt'; if (T.rnd() < 0.5) say(i, 'tilt', null, { gap: 400 }); } });
                break;
            }
            case 'blind': g.tags[e.s] = (e.kind === 'sb' ? 'small blind ' : 'big blind ') + e.amt; break;
            case 'act': {
                const p = st.seats[e.s];
                const bb = st.bb;
                const pot = h ? S.totalPot(h) : 0;
                g.tags[e.s] = e.a === 'fold' ? 'folds' : e.a === 'check' ? 'checks' : e.a === 'call' ? 'calls ' + e.amt : e.a === 'allin' ? 'all in ' + e.to : (e.a === 'bet' ? 'bets ' : 'raises to ') + e.to;
                // the beat, where it can be seen: on a test clock so fast that it would be
                // over within a tick (50 ms) the table just plays on, as it always did
                if (PACE.hold / ff >= 50) {
                    const mine = e.s === g.me;
                    const hold = (mine ? PACE.mine : PACE.hold) / ff;
                    g.hold = { s: e.s, until: performance.now() + hold };
                    const word = e.a === 'fold' ? 'fold' : e.a === 'check' ? 'check' : e.a === 'call' ? 'call ' + e.amt : e.a === 'allin' ? 'all in ' + e.to : (e.a === 'bet' ? 'bet ' : 'raise to ') + e.to;
                    T.callout(e.s, nameOf(st, e.s), word, e.a, hold + (mine ? 500 : 250) / ff);
                }
                if (e.s === g.me) break;
                const k = charOf(st, e.s);
                if (e.tell) { T.v('tell', e.s); if (!quick) K.sfx.beads(); }
                if (!k) break;
                T.v('mood', e.s, e.a === 'fold' ? 'sad' : e.a === 'allin' || e.a === 'raise' || e.a === 'bet' ? 'grin' : 'idle', 2);
                if (e.a === 'fold') { T.v('play', e.s, 'no', 1.4); say(e.s, 'fold', null, { chance: 0.3 }); }
                else if (e.a === 'check') {
                    g.checked = g.checked || {}; g.checked[e.s] = h ? h.no * 10 + h.street : 0;
                    say(e.s, 'check', null, { chance: 0.15 });
                } else if (e.a === 'call') say(e.s, 'call', null, { chance: 0.18 });
                else if (e.a === 'allin') { T.v('play', e.s, 'cheer', 1.6); say(e.s, 'allin', { amt: e.to }, { force: true }); if (k === 'dot98' && !quick) K.sfx.dialup(); }
                else {
                    // a check-raise is a trap sprung
                    const trap = g.checked && h && g.checked[e.s] === h.no * 10 + h.street;
                    if (trap) { say(e.s, 'trap', null, { force: true }); T.v('play', e.s, 'thumbs', 1.4); }
                    else if (e.to >= max(bb * 10, pot * 0.6)) { say(e.s, 'bigbet', { amt: e.to, odds: C.fakeOdds(T.rnd) }, { chance: 0.75 }); T.v('play', e.s, 'thumbs', 1.2); }
                    else say(e.s, 'call', null, { chance: 0.1 });
                }
                if (p.tilt) g.tags[e.s] += ' (on tilt)';
                break;
            }
            case 'street':
                startReveal(g, e);
                if (!quick && T.rnd() < 0.25) {
                    const d = st.seats.findIndex((p, i) => p.char === 'dot98' && h && h.dealt[i] && !h.folded[i]);
                    if (d >= 0) say(d, 'think', { odds: C.fakeOdds(T.rnd) });
                }
                break;
            case 'allin-show': T.news('all in: the cards go face up.'); break;
            case 'show':
                if (!e.flash && showable(g, h)) { collectShow(g, h).steps.push({ kind: 'show', s: e.s, hand: e.hand || 'shows' }); break; }
                g.tags[e.s] = e.hand || 'shows'; if (e.flash && charOf(st, e.s)) say(e.s, 'bluff', null, { force: true });
                break;
            case 'muck': g.tags[e.s] = 'mucks'; break;
            case 'return': break;
            case 'win': onWin(g, e); break;
            case 'badbeat': {
                if (e.s === g.me) { T.news('a bad beat. it happens to everyone.'); break; }
                T.v('play', e.s, 'lose', 2.2);
                say(e.s, 'badbeat', null, { force: true });
                if (charOf(st, e.s) === 'dot98') { T.v('mood', e.s, 'bsod', 4.5); if (!quick) K.sfx.crash(); }
                break;
            }
            case 'paid': onPaid(g, e); break;
            case 'level': T.news('blinds up: ' + e.sb + '/' + e.bb + '.', 3200); { const d = st.seats.findIndex(p => p.char === 'dot98' && !p.out); if (d >= 0 && !quick) T.say(d, 'dot98', 'BLINDS NOW ' + e.sb + '/' + e.bb + '. MY ADVANTAGE: +' + C.fakeOdds(T.rnd) + '%.', { force: false }); } break;
            case 'bust':
                T.news(nameOf(st, e.s) + ' ' + (e.s === g.me ? 'are' : 'is') + ' out, in place ' + e.place + '.', 3600);
                if (e.s !== g.me) {
                    say(e.s, 'leave', null, { force: true });
                    const k = charOf(st, e.s);
                    if (k && !st.seats[g.me].out && g.host && !g.online) record(s => { s.beat[k] = (s.beat[k] || 0) + 1; });
                    checkCrew();
                } else if (!g.online) tourneyEnd(g, e.place);
                break;
            case 'rebuy': if (e.s !== g.me) { T.news(nameOf(st, e.s) + ' buys back in for ' + e.amt + '.'); say(e.s, 'lose', null, { chance: 0.5 }); } break;
            case 'sitout': if (e.s !== g.me) T.news(nameOf(st, e.s) + ' sits out.'); break;
            case 'over':
                if (e.s === g.me) {
                    T.news('you win the tournament.', 5000);
                    if (!g.online && !g.recorded['over']) { g.recorded['over'] = 1; record(s => { s.tourneys++; s.tourneyWins++; }); unlock('poker_tourney'); }
                    if (g.online) unlock('poker_online');
                    st.seats.forEach((p, i) => { if (p.char && i !== g.me) { T.v('play', i, 'clap', 2); } });
                }
                if (!g.online) setTimeout(() => { if (G === g) overDialog(g); }, 1800 / ff);
                break;
            case 'left': T.news(nameOf(st, e.s) + ' left; ' + (C.CREW[st.seats[e.s].char] ? C.CREW[st.seats[e.s].char].name : 'a bot') + ' plays on in the seat.', 3500); break;
            case 'back': T.news(nameOf(st, e.s) + ' is back.'); break;
        }
    }
    const botSeats = st => st.seats.map((p, i) => i).filter(i => st.seats[i].bot && st.seats[i].char && !st.seats[i].out && i !== (G && G.me));
    function onWin(g, e) {
        const st = g.st, h = st.hand;
        const who = e.who || [e.s];
        const quick = ff > 1;
        who.forEach((w, k) => { g.tags[w] = (e.split ? 'splits ' : 'wins ') + (e.shares ? e.shares[k] : e.amt) + (e.hand ? ', ' + e.hand : ''); });
        const names = who.map(w => nameOf(st, w)).join(' and ');
        T.news(names + (who.length > 1 ? ' split ' : (who[0] === g.me ? ' win ' : ' wins ')) + e.amt + (e.hand ? ' with ' + e.hand : '') + (e.pot > 0 ? ' (side pot)' : '') + '.', 3600);
        if (who.includes(g.me)) {
            if (!quick) K.sfx.win();
        }
        royal(g, e);
        who.forEach(w => {
            const k = charOf(st, w);
            if (!k || e.pot > 0) return;
            const big = e.amt >= st.bb * 15;
            T.v('play', w, big ? 'cheer' : 'thumbs', big ? 2.4 : 1.4);
            T.v('mood', w, 'smug', 3);
            // the one who stole it with nothing sometimes shows it
            if (e.uncontested && g.host && g.bluff[w] === h.no && S.coin(st, w, 31) < 0.6) {
                setTimeout(() => { if (G === g && g.st.hand === h && S.flash(g.st, w)) changed(); }, 700 / ff);
                return;
            }
            if (!quick) T.line(w, k, 'win', { amt: e.amt }, { chance: big ? 0.95 : 0.55, gap: 300 });
        });
        // the losers at a showdown
        if (!e.uncontested && e.pot === 0 && h) {
            h.dealt.forEach((d, j) => {
                if (!d || h.folded[j] || who.includes(j) || !charOf(st, j)) return;
                T.v('play', j, 'lose', 1.8);
                T.v('mood', j, 'sad', 3);
                if (charOf(st, j) === 'dot98' && (g.startStacks[j] || 0) > 0 && h.contrib[j] >= g.startStacks[j] * 0.4) { T.v('mood', j, 'bsod', 4.5); if (!quick) K.sfx.crash(); }
                else if (T.rnd() < 0.35) T.line(j, charOf(st, j), 'lose', null, { gap: 600 });
            });
            // the one who bet the river with nothing, shown
            if (h.lastAgg >= 0 && !who.includes(h.lastAgg) && charOf(st, h.lastAgg) && S.categoryOf(h.best[h.lastAgg] || 0) === 0) T.line(h.lastAgg, charOf(st, h.lastAgg), 'bluff', null, { force: true });
        }
    }
    function royal(g, e) {
        if ((e.who || [e.s]).includes(g.me) && e.cat === 8 && e.hand && /royal/.test(e.hand)) unlock('poker_royal');
    }
    function onPaid(g, e) {
        const st = g.st, h = st.hand;
        if (!h || !h.dealt[g.me]) return;
        // (a guest catching up can get the last hand's 'paid' with the next hand's state)
        if (e && e.no !== undefined && e.no !== h.no) return;
        const key = 'h' + h.no + g.mid;
        if (g.recorded[key]) return;
        g.recorded[key] = 1;
        const won = (h.results || []).reduce((a, r) => a + r.winners.reduce((b, w, k) => b + (w === g.me ? r.shares[k] : 0), 0), 0);
        const net = won - h.contrib[g.me];
        if (net > 0) g.streak++; else if (h.contrib[g.me] > 0) g.streak = 0;
        if (g.streak === 3 || g.streak === 5) {
            const bots = botSeats(st);
            const b = bots[floor(T.rnd() * bots.length)];
            // (at a showdown, not before the winner is named)
            const line = () => T.line(b, charOf(st, b), 'streak', { name: meName() }, { force: true });
            if (b !== undefined) { if (g.show && !g.show.paid) g.show.later.push(line); else line(); }
        }
        if (g.lesson || g.auto) return;
        const best = h.shown[g.me] || h.best[g.me] ? S.categoryOf(h.best[g.me] || 0) : -1;
        record(s => {
            s.hands++;
            if (won > 0) s.won++;
            s.biggest = max(s.biggest, won);
            if (h.best[g.me] && best > s.best) s.best = best;
            // a showdown won against one of the regulars
            if (won > 0 && !h.results.every(r => r.hand === '')) {
                h.dealt.forEach((d, j) => { const k = charOf(st, j); if (d && k && !h.folded[j] && j !== g.me) s.beat[k] = (s.beat[k] || 0) + 1; });
            }
        });
        checkCrew();
        saveSolo();
    }
    function checkCrew() {
        const s = stats();
        if (C.ORDER.every(k => (s.beat[k] || 0) > 0)) unlock('poker_crew');
    }

    // ===============================================================
    // the player's move
    // ===============================================================
    function doAct(a) {
        const g = G;
        if (!g || !g.st) return false;
        const L = S.legal(g.st, g.me);
        if (!L || g.reveal) return false;
        if (g.lesson) {
            const step = LESSON.steps[g.lesson.i];
            if (!step || !step.wait || !step.wait.includes(a.t === 'allin' ? 'raise' : a.t)) { T.news('the lesson wants: ' + (step && step.waitText || 'the next button') + '.'); return false; }
        }
        if (a.t === 'raise') a = { t: 'raise', to: max(L.minTo, min(L.maxTo, a.to | 0)) };
        if (!g.host) {
            g.pending = true; g.pendingAt = performance.now();
            send(g, 'poker:act', { m: g.mid, a });
            render();
            return true;
        }
        if (!S.act(g.st, g.me, a)) return false;
        if (g.lesson) { g.lesson.i++; }
        changed();
        setWait(g);
        return true;
    }

    // ===============================================================
    // drawing: the table's picture, the plates, the panel
    // ===============================================================
    function changed(full) {
        const g = G;
        if (!g) return;
        readEvents(g);
        if (g.host && g.online) broadcast(g);
        render(full);
    }
    function stageModel(g) {
        const st = g.st, h = st.hand;
        const seats = st.seats.map((p, i) => (i === g.me ? null : p.out ? null : p.bot ? (p.char || 'guest') : 'guest'));
        const cards = {}, chips = {};
        const order = [];
        if (h && h.stage !== 'done') {
            // dealt one at a time, from the seat after the button
            const n = st.seats.length;
            for (let k = 1; k <= n; k++) { const j = (h.button + k) % n; if (h.dealt[j]) order.push('seat' + j + '.hole'); }
            h.dealt.forEach((d, j) => {
                if (!d || !h.hole[j]) return;
                if (h.folded[j] || h.mucked[j]) return;
                // at a showdown a hand turns over only when its turn comes
                const sd = showOn(g, h);
                const mine = j === g.me;
                const up = h.shown[j] && (!sd || sd.up[j]);
                cards['seat' + j + '.hole'] = h.hole[j].map(c => (mine || up ? c : -1));
            });
            const board = shownBoard(g, h);
            if (board.length) { cards.board = board.slice(); order.push('board'); }
            const inBets = h.bet.reduce((a, b) => a + b, 0);
            const pot = S.totalPot(h) - inBets;
            if (pot > 0 && !['paid'].includes(h.stage)) chips.pot = pot;
            h.bet.forEach((b, j) => { if (b > 0 && h.stage !== 'paid') chips['seat' + j + '.bet'] = b; });
        }
        st.seats.forEach((p, j) => { const s = stackShown(g, j); if (!p.out && s > 0) chips['seat' + j + '.stack'] = s; });
        // the pot stays out in the middle until the showdown's winner is named
        const unpaid = showOn(g, h) && !g.show.paid;
        if (unpaid && g.show.pot > 0) chips.pot = g.show.pot;
        const holding = held(g);
        const hold = holding && g.hold ? g.hold.s : -1;
        const turn = h && h.stage === 'bet' && !holding ? h.turn : -1;
        const focus = hold >= 0 ? hold : turn;
        const reveal = g.reveal && g.reveal.dealt ? { gap: REVEAL.gap / 1000 / ff, dur: g.reveal.fly / 1000 / ff } : null;
        const flip = g.show ? { at: SHOW.flipAt / ff, dur: SHOW.flip / ff, gap: SHOW.flipGap / ff } : null;
        return { seats, me: g.me, cards, chips, dealOrder: order, button: h ? h.button : st.button, turn, focus: focus >= 0 && focus !== g.me ? focus : null, sweepTo: 'deck', reveal, flip };
    }
    // a seat's chips as the table has seen them: before a showdown's winner is named,
    // without what it is about to win
    function stackShown(g, j) {
        const p = g.st.seats[j];
        const sd = g.show;
        return sd && showOn(g, g.st.hand) && !sd.paid ? p.stack - (sd.won[j] || 0) : p.stack;
    }
    function render() {
        const g = G;
        if (!T) return;
        if (!g || !g.st) { T.setPlates([]); T.setPot(''); T.panel.innerHTML = ''; return; }
        const st = g.st, h = st.hand;
        T.me = g.me;
        T.v('sync', stageModel(g));
        // the one whose turn it is thinks (once the last move has been seen)
        const turn = h && h.stage === 'bet' && !held(g) ? h.turn : -1;
        if (turn !== g.turnSeen) {
            g.turnSeen = turn;
            if (turn >= 0 && turn !== g.me && charOf(st, turn)) {
                T.v('play', turn, 'think', 1.2);
                if (charOf(st, turn) === 'dot98') { T.v('mood', turn, 'think', 1.2); if (ff === 1 && T.rnd() < 0.3) K.sfx.floppy(); }
            }
            if (turn === g.me && ff === 1) K.sfx.turn();
            if (turn === g.me) raiseTo = 0;
        }
        // plates
        T.setPlates(st.seats.map((p, i) => {
            if (p.out) return { seat: i, html: `<b>${esc(p.name)}</b><span class="cz-tag">out</span>`, dim: true };
            const tag = g.tags[i] || '';
            const folded = h && h.dealt[i] && h.folded[i];
            return {
                seat: i,
                html: `<b>${esc(i === g.me ? 'you' : p.name)}</b> ${stackShown(g, i)}${p.sitout ? ' \u00b7 sitting out' : ''}${tag ? `<span class="cz-tag">${esc(tag)}</span>` : ''}`,
                turn: turn === i, dim: folded || p.sitout
            };
        }));
        renderPanel(g);
        renderLesson(g);
        const sdPot = showOn(g, h) && !g.show.paid ? g.show.pot : 0;
        T.setPot(sdPot ? 'pot ' + sdPot : h && h.stage !== 'done' && h.stage !== 'paid' && S.totalPot(h) > 0 ? 'pot ' + S.totalPot(h) : '');
        T.bar.textContent = barText(g);
        const coachBtn = T.tools.querySelector('[data-a="coach"]');
        if (coachBtn) coachBtn.classList.toggle('cz-on', !!prefs().coach);
    }
    function barText(g) {
        const st = g.st;
        const mode = g.lesson ? 'lesson' : st.mode === 'tourney' ? 'tournament' : 'cash table';
        let s = 'poker 98 \u00b7 ' + mode + ' \u00b7 blinds ' + st.sb + '/' + st.bb;
        if (st.mode === 'tourney' && !g.lesson) s += ' \u00b7 next level in ' + (st.levelHands - (st.handNo % st.levelHands)) + ' hands';
        if (st.handNo) s += ' \u00b7 hand ' + st.handNo;
        if (g.online) s += ' \u00b7 online';
        return s;
    }
    function renderPanel(g) {
        const st = g.st, h = st.hand, me = st.seats[g.me];
        const L = myMove(g);
        const step = g.lesson ? LESSON.steps[g.lesson.i] : null;
        const allow = t => !step || (step.wait && step.wait.includes(t));
        const mine = h && h.dealt[g.me] && h.hole[g.me] && !(h.folded[g.me]) ? h.hole[g.me] : null;
        const coach = prefs().coach && L && !g.auto ? S.advise(st, g.me, 300) : null;
        // a showdown not yet paid: nothing that gives the result away
        const unpaid = !!(showOn(g, h) && !g.show.paid);
        let status = '';
        if (h && h.stage !== 'done') {
            const pot = S.totalPot(h);
            status = 'pot <b>' + pot + '</b>';
            // the hand is named once the cards are down, not while they fly
            const board = g.reveal ? h.board.slice(0, g.reveal.from) : h.board;
            if (mine && board.length >= 3) status += ' \u00b7 you have <b>' + esc(S.handName(S.evaluate(mine.concat(board)))) + '</b>';
            else if (mine && board.length < 3) status += ' \u00b7 you hold ' + esc(S.label(mine[0]) + ' ' + S.label(mine[1]));
            if (h.folded[g.me]) status += ' \u00b7 you folded';
            if (L) status += ' \u00b7 <b>your move</b>' + (L.call ? ', ' + L.call + ' to call' : '');
            else if (held(g) && g.hold && g.hold.s >= 0 && g.hold.s !== g.me) status += ' \u00b7 ' + esc(nameOf(st, g.hold.s) + ' ' + (g.tags[g.hold.s] || ''));
            else if (h.stage === 'bet' && h.turn >= 0 && h.turn !== g.me && !g.reveal) status += ' \u00b7 waiting on ' + esc(nameOf(st, h.turn));
        } else status = st.over ? 'the table is closed.' : me.sitout || me.stack === 0 ? 'you are out of chips.' : 'next hand coming...';
        if (g.pending) status += ' \u00b7 sending...';
        if (g.netDown) status += ' \u00b7 the line is down, waiting...';
        let btns = '';
        if (L) {
            const minTo = L.minTo, maxTo = L.maxTo;
            if (step && step.raise) raiseTo = max(minTo, min(maxTo, step.raise));
            if (!raiseTo || raiseTo < minTo || raiseTo > maxTo) raiseTo = coach && coach.t === 'raise' ? coach.to : minTo;
            const hint = t => (coach && coach.t === t ? ' cz-hint' : step && step.wait && step.wait.includes(t) ? ' cz-hint' : '');
            btns += `<button class="cz-btn${hint('fold')}" data-a="fold"${L.fold && allow('fold') ? '' : ' disabled'}>fold</button>`;
            btns += L.check ? `<button class="cz-btn${hint('check')}" data-a="check"${allow('check') ? '' : ' disabled'}>check</button>` : `<button class="cz-btn${hint('call')}" data-a="call"${allow('call') ? '' : ' disabled'}>call ${L.call}</button>`;
            if (L.raise) {
                const word = L.bet ? 'bet' : 'raise to';
                const pot = L.pot;
                btns += `<span class="cz-raise"><button class="cz-btn${hint('raise')}" data-a="raise"${allow('raise') ? '' : ' disabled'}>${word} <span class="cz-amt" data-raise-amt>${raiseTo}</span></button>
                    <input type="range" data-raise min="${minTo}" max="${maxTo}" step="1" value="${raiseTo}" aria-label="raise amount"${allow('raise') ? '' : ' disabled'}>
                    <button class="cz-tool" data-a="r-half"${allow('raise') ? '' : ' disabled'}>\u00bd pot</button><button class="cz-tool" data-a="r-pot"${allow('raise') ? '' : ' disabled'}>pot</button><button class="cz-tool" data-a="allin"${allow('raise') ? '' : ' disabled'}>all in ${maxTo}</button></span>`;
                void pot;
            }
        } else {
            btns += `<button class="cz-btn" disabled>fold</button><button class="cz-btn" disabled>check</button>`;
            if (!unpaid && !g.online && st.mode === 'cash' && !g.lesson && h && (h.stage === 'done' || h.stage === 'paid') && me.stack > 0) btns += `<button class="cz-tool" data-a="cashout">cash out</button>`;
            if (!unpaid && g.online && (me.sitout || me.stack === 0) && st.mode === 'cash') btns += `<button class="cz-btn" data-a="rebuy">buy back in</button>`;
        }
        // the coach is clip, in the corner of the picture
        T.helper(!!prefs().coach);
        T.tip(coach ? `<em>${esc(coach.t === 'raise' ? 'raise to ' + coach.to : coach.t)}.</em> ${esc(coach.why)}` : '');
        const chat = g.online ? `<span class="cz-chat"><input data-chat maxlength="120" placeholder="say something"><button class="cz-tool" data-a="chat">say</button></span>` : '';
        const cardsHtml = mine ? mine.map(c => K.cardHtml(c, { lit: step && step.hl && step.hl.includes('seat0.hole') })).join('') : (h && h.dealt[g.me] && h.stage !== 'done' ? '' : '');
        const html = `<div class="cz-box cz-mine" data-mine>${cardsHtml || '<span class="cz-status">no cards</span>'}</div>
            <div class="cz-box cz-ctl"><div class="cz-status" data-status>${status}</div><div class="cz-btns">${btns}${chat}</div></div>`;
        // a chat line half typed survives the redraw
        const input = T.panel.querySelector('[data-chat]');
        const draft = input ? input.value : '', typing = input && document.activeElement === input;
        const slider = T.panel.querySelector('[data-raise]');
        const dragging = slider && document.activeElement === slider;
        if (T.panel._html === html) return;
        if (dragging && L) {
            // only the words move while the slider is held
            const st2 = T.panel.querySelector('[data-status]');
            if (st2) st2.innerHTML = status;
            return;
        }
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
    // the lesson holds the clock while it is talking and nobody has to move
    function lessonHolds(g) {
        const step = LESSON.steps[g.lesson.i];
        if (!step) return false;
        const visible = !step.gate || step.gate(g);
        if (visible) { if (g.lesson.shown !== g.lesson.i) render(); }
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
        unlock('poker_lesson');
        if (T) T.lesson(null);
        leave();
        openMenu(true);
    }

    // ===============================================================
    // dialogs: the menu, the rules, the end
    // ===============================================================
    function crewHtml() {
        return `<div class="cz-crew">${C.ORDER.map(k => `<div><b>${esc(C.CREW[k].name)}</b>${esc(C.CREW[k].blurb)}</div>`).join('')}</div>`;
    }
    function openMenu(force) {
        ensureTable();
        if (!force && G && G.st && !G.st.over) { T.closeDialog(); render(); return; }
        const p = prefs(), s = stats();
        const sv = K.readJson(SAVE);
        const canResume = sv && sv.st && sv.st.game === 'poker' && !sv.st.over;
        const lost = T._lost ? `<div class="cz-lost">${esc(T._lost)}</div>` : '';
        T._lost = '';
        T.dialog('poker 98', `${lost}<p>no-limit texas hold'em in the lounge of the <b>night owl</b>, an old ferry crossing the bosphorus at night. the regulars are already sitting down.</p>
            <div class="cz-menu">
                ${G && G.st && !G.st.over ? `<button class="cz-btn" data-a="dlgclose">back to the table<small>${G.online ? 'the online game is still on' : 'leaving it later cashes you out'}</small></button>` : ''}
                <button class="cz-btn" data-a="lesson">learn to play<small>${p.tutorialDone ? 'one dealt hand, explained step by step' : 'new here? one dealt hand, explained step by step'}</small></button>
                ${canResume ? `<button class="cz-btn" data-a="resume">pick up where i left off<small>${sv.st.mode === 'tourney' ? 'tournament' : 'cash table'}, hand ${sv.st.handNo}</small></button>` : ''}
                <button class="cz-btn" data-a="cash">cash table<small>blinds ${S.CASH_BLINDS[0]}/${S.CASH_BLINDS[1]}, buy in ${S.CASH_BUYIN} from your bankroll (${s.bankroll})</small></button>
                <button class="cz-btn" data-a="tourney">tournament<small>${S.TOURNEY_STACK} chips each, the blinds go up every ${S.LEVEL_HANDS} hands, last one standing wins</small></button>
                <button class="cz-btn" data-a="online">play online<small>with people; the regulars take the empty seats</small></button>
            </div>
            <div class="cz-row"><label>at the table: <select data-opps>${[1, 2, 3, 4].map(n => `<option value="${n}"${n === p.opps ? ' selected' : ''}>${n === 4 ? 'all four regulars' : n + ' of the regulars'}</option>`).join('')}</select></label>
            <label><input type="checkbox" data-coach${p.coach ? ' checked' : ''}> coach</label></div>
            ${crewHtml()}
            <p style="margin-top:8px;color:#444">hands ${s.hands} \u00b7 won ${s.won} \u00b7 biggest pot ${s.biggest} \u00b7 tournaments won ${s.tourneyWins}</p>`, '', { noClose: !(G && G.st) });
    }
    function rulesHtml() {
        const ex = [
            ['royal flush', [38, 37, 36, 35, 34], 'A K Q J 10 of one suit'],
            ['straight flush', [20, 19, 18, 17, 16], 'five in a row, one suit'],
            ['four of a kind', [11, 24, 37, 50, 3], 'four of one rank'],
            ['full house', [10, 23, 36, 5, 18], 'three of one rank, two of another'],
            ['flush', [38, 34, 31, 29, 27], 'five of one suit'],
            ['straight', [8, 20, 32, 44, 4], 'five in a row; the ace can be low (A 2 3 4 5)'],
            ['three of a kind', [7, 20, 33, 1, 49], 'three of one rank'],
            ['two pair', [12, 25, 5, 18, 46], 'two pairs'],
            ['pair', [9, 22, 3, 40, 27], 'two of one rank'],
            ['high card', [12, 48, 33, 18, 2], 'none of the above: the highest card plays']
        ];
        return `<h3>the hands, best first</h3><table class="cz-tbl" style="width:100%">${ex.map(([n, cards, d]) => `<tr><td style="text-align:left;white-space:nowrap"><b>${n}</b></td><td style="white-space:nowrap">${cards.map(c => K.cardHtml(c, { sm: true })).join(' ')}</td><td style="text-align:left">${d}</td></tr>`).join('')}</table>
            <p>suits never rank. the same hand is split; ties are broken by the next highest cards (the <b>kickers</b>). if the board is the best hand, everyone left splits it.</p>
            <h3>a hand</h3>
            <ul><li>the two seats after the <b>button</b> post the <b>small</b> and <b>big blind</b>. everybody gets two cards face down.</li>
            <li><b>preflop</b>: the seat after the big blind acts first. then the <b>flop</b> (three cards), the <b>turn</b> (one), the <b>river</b> (one), a betting round after each, starting after the button.</li>
            <li><b>fold</b> gives the hand up. <b>check</b> passes when there is no bet. <b>call</b> matches the bet. <b>bet</b> or <b>raise</b> puts in more.</li>
            <li>no limit: you can bet everything you have (<b>all in</b>). a raise is at least as big as the last bet or raise. an all in for less than that does not let the ones who already acted raise again.</li>
            <li>someone all in can only win what they matched from each player: the rest is a <b>side pot</b> among the others.</li>
            <li><b>showdown</b>: the last one who bet or raised on the river shows first (else the first after the button), then everyone else still in turns their cards over. the best five of your two and the board's five win.</li></ul>
            <h3>pot odds, in one sentence</h3><p>if a call costs 50 and the pot will then be 250, you need to win more than one time in five to make it pay.</p>
            <h3>the tables</h3><p><b>cash table</b>: blinds ${S.CASH_BLINDS.join('/')}, you buy in for ${S.CASH_BUYIN} from your bankroll and cash out when you leave. <b>tournament</b>: ${S.TOURNEY_STACK} chips each, the blinds go up every ${S.LEVEL_HANDS} hands (${S.LEVELS.slice(0, 5).map(l => l.join('/')).join(', ')}...).</p>
            <h3>the regulars</h3>${crewHtml()}<p style="margin-top:6px">everyone at this table has a habit. watch their hands, not just their chips.</p>
            <h3>keys</h3><p>f fold, c check or call, r raise, a all in. drag the picture or use the arrows to look around.</p>`;
    }
    function broke() {
        const g = G;
        const s = stats();
        T.dialog('broke', `<p>you are out of chips. the captain looks at the sea, then at you.</p><p>bankroll: <b>${s.bankroll}</b>.</p>`,
            `${s.bankroll >= S.CASH_BUYIN ? `<button class="cz-btn" data-a="rebuy">buy back in (${S.CASH_BUYIN})</button>` : `<button class="cz-btn" data-a="loan">borrow ${BANKROLL} from the captain</button>`}<button class="cz-btn" data-a="leave">leave the table</button>`, { noClose: true });
        T.dlgOpen = 'broke';
        void g;
    }
    function rebuyMe() {
        const g = G;
        if (!g) return;
        if (!g.host) { send(g, 'poker:rebuy', { m: g.mid }); return; }
        if (!g.online) {
            let s = stats();
            if (s.bankroll < S.CASH_BUYIN) s = record(x => { x.bankroll += BANKROLL; x.loans++; });
            record(x => { x.bankroll -= S.CASH_BUYIN; });
        }
        if (S.rebuy(g.st, g.me, S.CASH_BUYIN)) { T.closeDialog(); setWait(g); changed(); }
    }
    function tourneyEnd(g, place) {
        if (g.recorded['over']) return;
        g.recorded['over'] = 1;
        record(s => { s.tourneys++; });
        setTimeout(() => {
            if (G !== g || !T) return;
            T.dialog('tournament', `<p>you finished in place <b>${place}</b> of ${g.st.seats.length}.</p><p>${place === 2 ? 'so close. the captain nods at you, which is a lot from him.' : 'the regulars play on without you. tomorrow is another crossing.'}</p>`,
                `<button class="cz-btn" data-a="tourney">another tournament</button><button class="cz-btn" data-a="menu">menu</button>`);
        }, 1500 / ff);
    }
    function overDialog(g) {
        if (!T || G !== g) return;
        const st = g.st;
        const w = st.winner;
        if (w === g.me) {
            T.dialog('tournament', `<p><b>you win the tournament.</b> every chip on the table is yours.</p><p>the regulars applaud. DOT-98 recalculates.</p>`, `<button class="cz-btn" data-a="tourney">another tournament</button><button class="cz-btn" data-a="menu">menu</button>`);
        } else if (st.seats[g.me].out) {
            // already told
        } else T.dialog('poker 98', `<p>the table is done. ${esc(nameOf(st, w))} has every chip.</p>`, `<button class="cz-btn" data-a="menu">menu</button>`);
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
        K.soundOn();
        switch (a) {
            case 'menu': openMenu(true); break;
            case 'dlgclose': T.closeDialog(); render(); break;
            case 'rules': T.dialog('the rules', rulesHtml(), '', { wide: true }); break;
            case 'coach': savePrefs({ coach: !prefs().coach }); render(); break;
            case 'quality': {
                const q = prefs().quality === 'low' ? 'high' : prefs().quality === 'high' ? 'auto' : 'low';
                savePrefs({ quality: q });
                T.v('quality', q);
                T.news('picture: ' + q + (q === 'auto' ? ' (drops to low when it runs slow)' : '') + '.');
                break;
            }
            case 'lesson': startLesson(); break;
            case 'resume': resumeSolo(); break;
            case 'cash': startSolo({ mode: 'cash', opps: +(T.root.querySelector('[data-opps]') || {}).value || prefs().opps }); break;
            case 'tourney': startSolo({ mode: 'tourney', opps: +(T.root.querySelector('[data-opps]') || {}).value || prefs().opps }); break;
            case 'online':
                if (typeof openNetplay === 'function') openNetplay({ gameId: 'poker' });
                else if (window.Netplay) Netplay.openLobby({ gameId: 'poker' });
                break;
            case 'lnext': lessonNext(); break;
            case 'lquit': if (T) T.lesson(null); leave(); openMenu(true); break;
            case 'fold': doAct({ t: 'fold' }); break;
            case 'check': doAct({ t: 'check' }); break;
            case 'call': doAct({ t: 'call' }); break;
            case 'raise': doAct({ t: 'raise', to: raiseTo }); break;
            case 'allin': if (L) doAct(L.raise ? { t: 'raise', to: L.maxTo } : { t: 'call' }); break;
            case 'r-half': case 'r-pot': if (L) { const pot = L.pot + L.call; raiseTo = max(L.minTo, min(L.maxTo, L.cur + round(pot * (a === 'r-pot' ? 1 : 0.5)))); T.panel._html = ''; render(); } break;
            case 'cashout': cashOut(); leave(); openMenu(true); break;
            case 'rebuy': rebuyMe(); break;
            case 'loan': record(s => { s.bankroll += BANKROLL; s.loans++; }); rebuyMe(); break;
            case 'leave': T.closeDialog(); leave(); openMenu(true); break;
            case 'chat': sendChat(); break;
        }
        if (a === 'coach' || a === 'rules') return;
        const c = T && T.root.querySelector('[data-coach]');
        if (c && e.target === c) savePrefs({ coach: c.checked });
    }
    function onInput(e) {
        if (e.target.matches('[data-raise]')) {
            raiseTo = +e.target.value;
            const amt = T.panel.querySelector('[data-raise-amt]');
            if (amt) amt.textContent = raiseTo;
        } else if (e.target.matches('[data-coach]')) { savePrefs({ coach: e.target.checked }); render(); }
        else if (e.target.matches('[data-opps]')) savePrefs({ opps: +e.target.value });
    }
    function onKey(e) {
        if (!G || !T || T.dlgOpen) return;
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' && e.target.type !== 'range' || tag === 'TEXTAREA' || tag === 'SELECT') { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-chat]')) sendChat(); return; }
        const L = myMove(G);
        const k = e.key.toLowerCase();
        if (k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown') {
            T.v('nudge', k === 'arrowleft' ? -0.08 : k === 'arrowright' ? 0.08 : 0, k === 'arrowup' ? 0.05 : k === 'arrowdown' ? -0.05 : 0);
            e.preventDefault(); return;
        }
        if (!L) return;
        if (k === 'f' && L.fold) doAct({ t: 'fold' });
        else if (k === 'c') doAct(L.check ? { t: 'check' } : { t: 'call' });
        else if (k === 'r' && L.raise) doAct({ t: 'raise', to: raiseTo || L.minTo });
        else if (k === 'a') doAct(L.raise ? { t: 'raise', to: L.maxTo } : { t: 'call' });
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
    // online: the host runs the table, guests ask
    // ===============================================================
    const hostIdOf = s => s.hostId || ((s.players.find(p => p.host) || {}).id) || '';
    function send(g, type, data, to) {
        const s = g.session;
        if (!s || !s.alive) return;
        if (g.host) s.send(type, data, to);
        else s.sendToHost(type, data);
    }
    function broadcast(g) {
        const st = g.st;
        st.seats.forEach((p, i) => {
            if (p.bot || p.id === g.session.id) return;
            send(g, 'poker:state', { m: g.mid, st: S.view(st, i) }, p.id);
        });
    }
    function startOnline(session, opts) {
        ensureTable();
        if (G && G.online && !G.host && G.session === session) { G.hiAt = performance.now(); send(G, 'poker:hi', { m: G.mid }); return; }
        leave(true);
        const o = opts || {};
        const want = String((o.options && o.options.table) || (session.gameOptions && session.gameOptions.table) || 'cash');
        const ids = Array.isArray(o.slots) && o.slots.length ? o.slots : session.players.map(p => p.id);
        const people = ids.slice(0, S.MAX_SEATS).map(id => { const p = session.player(id); return { id, name: p ? p.name : 'player', bot: false }; });
        const seed = Number.isFinite(+o.seed) ? (+o.seed >>> 0) : seed32();
        const g = makeG({ session, host: !!session.isHost, online: true, mid: 'm' + seed });
        g.startD = o;
        G = g;
        T.closeDialog();
        T.clearTalk();
        if (g.host) {
            // the regulars fill the table up to five
            const fill = C.ORDER.slice(0, max(0, min(4, 5 - people.length)));
            const seats = people.concat(fill.map(k => ({ id: k, name: C.CREW[k].name, bot: true, char: k })));
            const mode = want === 'tourney' ? 'tourney' : 'cash';
            const blinds = want === 'high' ? [25, 50] : undefined;
            // the deck's own secret never leaves this page
            const secret = crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
            g.st = S.newTable({ seed, secret, mode, seats, blinds, stack: mode === 'cash' ? (want === 'high' ? 5000 : S.CASH_BUYIN) : undefined });
            g.me = max(0, g.st.seats.findIndex(p => p.id === session.id));
            g.lastEv = g.st.evN;
            g.waitUntil = performance.now() + 2200;
        }
        bindNet(g);
        if (g.host) { greet(); changed(true); }
        else { g.hiAt = performance.now(); send(g, 'poker:hi', { m: g.mid }); render(); }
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
                s.on('poker:act', (d, from) => {
                    if (G !== g || !from || !d || typeof d !== 'object' || d.m !== g.mid) return;
                    delete g.calling[from.id];
                    welcomeBack(g, from.id);
                    const i = g.st.seats.findIndex(p => p.id === from.id && !p.bot);
                    const a = S.readAction(d.a);
                    if (i >= 0 && a && S.act(g.st, i, a)) { setWait(g); changed(); return; }
                    if (i >= 0) send(g, 'poker:state', { m: g.mid, st: S.view(g.st, i) }, from.id);
                }),
                s.on('poker:rebuy', (d, from) => {
                    if (G !== g || !from || !d || d.m !== g.mid) return;
                    const i = g.st.seats.findIndex(p => p.id === from.id && !p.bot);
                    if (i >= 0 && S.rebuy(g.st, i, g.st.buyin)) changed();
                }),
                s.on('poker:hi', (d, from) => {
                    if (G !== g || !from) return;
                    delete g.calling[from.id];
                    if (welcomeBack(g, from.id)) return;
                    const i = g.st.seats.findIndex(p => p.id === from.id);
                    if (i >= 0) send(g, 'poker:state', { m: g.mid, st: S.view(g.st, i) }, from.id);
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
                s.on('poker:state', (d, from) => {
                    if (G !== g || !from || from.id !== hostIdOf(s) || !d || typeof d !== 'object') return;
                    const st = d.st;
                    if (!st || st.v !== 1 || st.game !== 'poker' || !Array.isArray(st.seats) || !Array.isArray(st.log)) return;
                    if (d.m !== g.mid) { endShow(g, true); g.mid = String(d.m); g.lastEv = 0; g.recorded = {}; }
                    else if (g.st && st.evN < g.st.evN) return;
                    const first = !g.st;
                    g.st = st; g.me = st.me; g.pending = false; g.netDown = false;
                    if (first) { g.lastEv = st.evN; greet(); }
                    g.waitUntil = performance.now() + 700;
                    readEvents(g);
                    render();
                }),
                s.on('player-leave', p => { if (G === g && p && p.host) lost('the host left the table.'); }),
                s.on('net:down', () => { if (G === g) { g.netDown = true; render(); } }),
                s.on('net:up', () => { if (G === g && g.netDown) { g.netDown = false; send(g, 'poker:hi', { m: g.mid }); render(); } }),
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
        if (!g.online && !g.lesson && g.st && g.st.mode === 'cash' && !g.st.over) { saveSolo(); cashOut(); }
        else if (!g.online && g.st && g.st.mode === 'tourney') saveSolo();
        g.offs.forEach(off => { try { off(); } catch (e) { } });
        g.offs = [];
        if (!keepSession && g.session && g.session.alive) g.session.leave();
        if (T && g.st) {
            const bots = botSeats(g.st);
            if (bots.length && !g.lesson) T.line(bots[0], charOf(g.st, bots[0]), 'leave', null, { force: true });
        }
        G = null;
        if (T) { T.v('shot', null); T.v('sync', { seats: [null, 'reed', 'dot98', 'patron', 'crazyjoe'], me: 0, cards: {}, chips: {}, turn: -1 }); T.setPlates([]); T.setPot(''); T.panel.innerHTML = ''; T.panel._html = ''; }
    }

    // ===============================================================
    // the way in
    // ===============================================================
    window.startPoker = function () {
        ensureTable();
        if (G && G.st) { T.closeDialog(); render(); }
        else {
            T.v('sync', { seats: [null, 'reed', 'dot98', 'patron', 'crazyjoe'], me: 0, cards: {}, chips: {}, turn: -1 });
            openMenu(true);
        }
        return T.win;
    };
    function paintAvatar(canvas) {
        const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
        const s = window.Netplay && Netplay.current;
        const i = s ? max(0, s.players.findIndex(p => p.id === canvas.dataset.pid)) : 0;
        c.fillStyle = '#17512d'; c.fillRect(0, 0, w, h);
        const cols = ['#c0392b', '#2a5db0', '#1f1f1f', '#d8a23a', '#6a3d9a', '#2e9e4f'];
        for (let k = 0; k < 4; k++) {
            c.fillStyle = cols[(i + k) % cols.length];
            c.beginPath(); c.ellipse(w / 2, h * 0.78 - k * h * 0.11, w * 0.3, h * 0.08, 0, 0, Math.PI * 2); c.fill();
            c.strokeStyle = '#fff'; c.lineWidth = max(1, w / 32); c.setLineDash([w / 12, w / 14]); c.stroke(); c.setLineDash([]);
        }
        c.fillStyle = '#fff'; c.font = 'bold ' + floor(h * 0.28) + 'px Tahoma, sans-serif'; c.textAlign = 'center';
        c.fillText(['A', 'K', 'Q', 'J', '10', '9'][i % 6], w / 2, h * 0.3);
    }
    if (window.Netplay) {
        Netplay.registerGame({
            id: 'poker',
            name: 'poker 98',
            start: (s, opts) => { if (opts && opts.solo) { window.startPoker(); return; } startOnline(s, opts); },
            startSolo: () => window.startPoker(),
            soloLabel: 'play with the regulars',
            paintAvatar
        });
    }
    // for the tests: the table, the clock turned up, a bot in the player's seat
    window.POKER_ENGINE = {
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
        legal: () => myMove(G),
        ff: n => { ff = max(1, n | 0); if (G) { const was = !!(G.reveal || G.show); endReveal(G); endShow(G); G.waitUntil = 0; G.hold = null; if (was) render(); } },
        auto: on => { if (G) { G.auto = !!on; G.waitUntil = 0; } },
        stats,
        prefs,
        redraw: () => { if (T) T.panel._html = ''; render(); },
        menu: () => openMenu(true),
        leave: () => { leave(); openMenu(true); }
    };
})();

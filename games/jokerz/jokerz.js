// ===================================================================
// jokerz 98 — engine
//
// A poker-hand roguelike set in an office in 1998. A run is eight
// weeks; every week ends in three deadlines (memo, report, review).
// You meet a deadline by submitting poker hands until their points
// reach the target. Between deadlines the software catalogue sells
// plug-ins (rules that bend the scoring), macros (one-shot edits to
// your cards), patches (a level for one poker hand) and hardware.
//
// The content lives in jokerz-data.js (JKZ), the animations in
// jokerz-fx.js (JKFX). Nothing here touches the dom until the window
// opens, so the same file runs headless for the seeded checks.
// ===================================================================

let JG = null;                // the active run
let jkWinBody = null;         // the app window body we render into
let jkSuppressRender = false; // true while a scoring animation owns the dom
let jkAnimating = false;      // re-entrancy guard for the submit flow

// ---------- seeded rng ----------
// mulberry32 over a 32-bit state, seeded by an fnv-1a hash of the seed text
let jkRngState = 1;
function jkHash(s) {
    let h = 2166136261 >>> 0;
    s = String(s);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
}
function jkSeedFrom(seed) { jkRngState = jkHash(seed) || 1; }
function jkRand() {
    let t = (jkRngState = (jkRngState + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function jkRandInt(n) { return Math.floor(jkRand() * n); }
function jkPick(arr) { return arr[jkRandInt(arr.length)]; }
function jkShuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = jkRandInt(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
}
function jkNewSeed() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 7; i++) s += abc[Math.floor(Math.random() * abc.length)];
    return s;
}

// ---------- cards ----------
let jkUidN = 0;
function jkUid() { return 'c' + (++jkUidN); }
function jkMakeCard(rank, suit) { return { uid: jkUid(), rank, suit, mod: null, bonus: 0 }; }
function jkCloneCard(c) { return { ...c, uid: jkUid(), down: false }; }
function jkIsRed(c) { return JKZ.SUITS[c.suit].red; }
function jkRandomRank() { return 2 + jkRandInt(13); }
function jkIsCourt(c) { return c.rank >= 11 && c.rank <= 13; }
// a card's own points: face value, courts 10, aces 11, plus whatever it has been given
function jkPtsOf(c) {
    const base = c.rank === 14 ? 11 : c.rank >= 11 ? 10 : c.rank;
    return base + (c.bonus || 0);
}
function jkSuitIs(c, s, g) { return c.mod === 'sticky' || c.suit === s; }
function jkSameSuit(a, b, g) { return a.mod === 'sticky' || b.mod === 'sticky' || a.suit === b.suit; }
function jkCardLabel(c) { return JKZ.RANK_LABEL[c.rank] + JKZ.SUITS[c.suit].glyph; }

// ---------- what the run currently allows ----------
function jkHas(g, id) { return g.plugins.some(p => p.def.id === id && jkPluginOn(g, p)); }
function jkHasHw(g, id) { return g.hw.includes(id); }
function jkReviewOn(g) { return g.slot === 2 && !g.reviewOff; }
function jkReview(g) { return JKZ.REVIEWS.find(r => r.id === g.reviewId) || JKZ.REVIEWS[0]; }
function jkReviewIs(g, id) { return g.screen === 'play' && jkReviewOn(g) && g.reviewId === id; }
// legal redacts one suit for a review; redacted cards score nothing
function jkCovered(g, c) { return !!g && jkReviewIs(g, 'legal') && c.suit === g.reviewSuit && c.mod !== 'sticky'; }
function jkPluginOn(g, p) {
    if (g.screen !== 'play' || !jkReviewOn(g)) return true;
    if (g.reviewId === 'itguy' && g.plugins[0] === p) return false;
    if (g.reviewId === 'merger' && !g.shredsUsed) return false;
    return true;
}
function jkPluginSlots(g) {
    return 5 + (jkHasHw(g, 'h_monitor') ? 1 : 0) + (jkHasHw(g, 'h_monitor2') ? 1 : 0)
        + g.plugins.reduce((s, p) => s + (p.def.slots || 0), 0);
}
function jkClipSlots(g) { return 2 + (jkHasHw(g, 'h_zip') ? 1 : 0); }
function jkSellValue(p) { return Math.max(1, Math.floor(p.def.cost / 2) + (p.extra || 0)); }
function jkHandSize(g) {
    let n = g.deskId === 'cubicle' ? 10 : 8;
    n += (jkHasHw(g, 'h_ram') ? 1 : 0) + (jkHasHw(g, 'h_ram2') ? 1 : 0) + (g.handSizeMod || 0);
    g.plugins.forEach(p => { n += p.def.handSize || 0; });
    if (g.screen === 'play' || g.screen === 'bundle') n += g.earlyStart || 0;
    if (jkReviewIs(g, 'facilities')) n -= 2;
    if (jkReviewIs(g, 'printer')) n -= g.jam || 0;
    return Math.max(1, n);
}
function jkMaxSubmits(g) {
    let n = g.deskId === 'cubicle' ? 3 : 4;
    n += (jkHasHw(g, 'h_chair') ? 1 : 0) + (g.submitsMod || 0);
    if (g.slot === 2 && !g.reviewOff) {
        if (g.reviewId === 'consultant') n += 2;
        if (g.reviewId === 'offsite') n = Math.min(n, 2);
    }
    return Math.max(1, n);
}
function jkMaxShreds(g) {
    let n = 3 + (jkHasHw(g, 'h_standing') ? 1 : 0);
    if (g.deskId === 'homeoffice') n -= 1;
    if (g.grade >= 4) n -= 1;
    g.plugins.forEach(p => { n += p.def.shreds || 0; });
    if (g.slot === 2 && !g.reviewOff && g.reviewId === 'procurement') n = 0;
    return Math.max(0, n);
}
function jkChance(g, a, b) { return jkRand() < a / b; }

// ---------- poker hands ----------
function jkLevelUp(g, key, n) { g.handLevels[key] = (g.handLevels[key] || 1) + n; }
function jkHandValues(g, key) {
    const h = JKZ.HANDS[key];
    let level = g.handLevels[key] || 1;
    if (jkReviewIs(g, 'nephew')) level = 1;
    const steps = (level - 1) * (g.plugins.some(p => p.def.id === 'sheet') ? 2 : 1);
    return { pts: h.pts + h.lp * steps, mul: h.x + h.lx * steps, level };
}
function jkMostPlayedHand(g) {
    let best = 'high_card', n = -1;
    JKZ.HAND_ORDER.forEach(k => { if ((g.handPlays[k] || 0) > n) { n = g.handPlays[k] || 0; best = k; } });
    return best;
}
function jkLeastPlayedHand(g) {
    let best = 'high_card', n = Infinity;
    JKZ.HAND_ORDER.slice().reverse().forEach(k => {
        if (JKZ.HIDDEN_HANDS.includes(k)) return;
        if ((g.handPlays[k] || 0) < n) { n = g.handPlays[k] || 0; best = k; }
    });
    return best;
}
function jkNeverPlayed(g) {
    return JKZ.HAND_ORDER.filter(k => !JKZ.HIDDEN_HANDS.includes(k) && !(g.handPlays[k] > 0)).length;
}

// which poker hand a set of cards makes, which of them score, and
// which smaller hands are inside it (plug-ins ask "does it have a pair")
function jkEvaluate(g, cards) {
    const parts = {};
    if (!cards.length) return { key: 'high_card', scoring: [], parts };
    const byRank = {};
    cards.forEach(c => { (byRank[c.rank] = byRank[c.rank] || []).push(c); });
    const groups = Object.values(byRank).sort((a, b) => b.length - a.length || b[0].rank - a[0].rank);
    const counts = groups.map(x => x.length);

    let flush = null;
    if (cards.length === 5) {
        for (let s = 0; s < 4; s++) if (cards.every(c => jkSuitIs(c, s, g))) { flush = cards.slice(); break; }
    }
    const straight = cards.length === 5 ? jkFindStraight(g, cards) : null;

    if (counts[0] >= 2) parts.pair = true;
    if (counts[0] >= 2 && counts[1] >= 2) parts.two_pair = true;
    if (counts[0] >= 3) parts.three = true;
    if (counts[0] >= 4) parts.four = true;
    if (counts[0] >= 5) parts.five = true;
    if (counts[0] >= 3 && counts[1] >= 2) parts.full_house = true;
    if (straight) parts.straight = true;
    if (flush) parts.flush = true;

    let key = 'high_card', scoring = [];
    if (parts.five && flush) { key = 'suited_five'; scoring = cards.slice(); }
    else if (parts.full_house && flush) { key = 'suited_house'; scoring = cards.slice(); }
    else if (parts.five) { key = 'five'; scoring = groups[0].slice(); }
    else if (straight && flush) { key = 'straight_flush'; scoring = cards.slice(); }
    else if (parts.four) { key = 'four'; scoring = groups[0].slice(); }
    else if (parts.full_house) { key = 'full_house'; scoring = groups[0].concat(groups[1]); }
    else if (flush) { key = 'flush'; scoring = flush; }
    else if (straight) { key = 'straight'; scoring = straight; }
    else if (parts.three) { key = 'three'; scoring = groups[0].slice(); }
    else if (parts.two_pair) { key = 'two_pair'; scoring = groups[0].concat(groups[1]); }
    else if (parts.pair) { key = 'pair'; scoring = groups[0].slice(); }
    else { scoring = [cards.reduce((a, b) => b.rank > a.rank ? b : a)]; }
    // scoring cards keep the order they were played in
    scoring = cards.filter(c => scoring.includes(c));
    return { key, scoring, parts };
}
function jkFindStraight(g, cards) {
    const ranks = [...new Set(cards.map(c => c.rank))];
    if (ranks.length !== 5) return null;
    const wrap = g && g.plugins && g.plugins.some(p => p.def.id === 'wrap');
    // positions on a 13-step ring: 2..A are 0..12; an ace may also sit below the 2
    const pos = ranks.map(r => r - 2).sort((a, b) => a - b);
    const run = arr => arr.every((v, i) => i === 0 || v === arr[i - 1] + 1);
    if (run(pos)) return cards.slice();
    if (ranks.includes(14) && run(pos.map(p => p === 12 ? -1 : p).sort((a, b) => a - b))) return cards.slice();
    if (wrap) {
        for (let start = 0; start < 13; start++) {
            const want = [0, 1, 2, 3, 4].map(i => (start + i) % 13);
            if (want.every(w => pos.includes(w))) return cards.slice();
        }
    }
    return null;
}

// ---------- scoring ----------
// plug-ins fire left to right; windows 98 makes freeware fire twice
function jkEachPlugin(g, fn) {
    const twice = g.plugins.some(p => p.def.id === 'win98' && jkPluginOn(g, p));
    g.plugins.forEach(p => {
        if (!jkPluginOn(g, p)) return;
        fn(p);
        if (twice && p.def.rarity === 1) fn(p);
    });
}
function jkApply(ctx, r, label) {
    if (!r) return;
    const bits = [];
    if (r.pts) { ctx.pts += r.pts; bits.push(`+${r.pts} pts`); }
    if (r.mul) { ctx.mul += r.mul; bits.push(`+${r.mul} x`); }
    if (r.xmul !== undefined && r.xmul !== null) { ctx.mul *= r.xmul; bits.push(`x${+r.xmul.toFixed(2)}`); }
    if (r.money) { ctx.money += r.money; bits.push(`+$${r.money}`); }
    if (r.make) ctx.make.push(r.make);
    if (r.msg) bits.push(r.msg);
    if (bits.length) ctx.log.push({ t: label, v: bits.join(' '), pts: ctx.pts, mul: ctx.mul });
}

function jkScoreHand(g, played) {
    const ev = jkEvaluate(g, played);
    const held = g.hand.filter(c => !played.includes(c));
    const ctx = {
        g, key: ev.key, played, scoring: ev.scoring, held, parts: ev.parts,
        pts: 0, mul: 0, money: 0, log: [], after: [], make: [], total: 0
    };
    // before the hand's values are read: a plug-in may level the hand up first
    jkEachPlugin(g, p => { if (p.def.onPlay) { ctx.self = p; p.def.onPlay(ctx); } });
    const vals = jkHandValues(g, ev.key);
    ctx.pts = vals.pts;
    ctx.mul = vals.mul;
    ctx.log.push({ t: JKZ.HANDS[ev.key].name, v: `lvl ${vals.level}`, pts: ctx.pts, mul: ctx.mul });
    const noNumbers = jkReviewIs(g, 'marketing');

    // the scoring cards, left to right, each as many times as it has coming
    ctx.scoring.forEach(cd => {
        if (jkCovered(g, cd)) { ctx.log.push({ t: jkCardLabel(cd), v: 'redacted', pts: ctx.pts, mul: ctx.mul }); return; }
        let times = 1 + (cd.mod === 'cc' ? 1 : 0);
        jkEachPlugin(g, p => { if (p.def.again) { ctx.self = p; times += p.def.again(ctx, cd) || 0; } });
        for (let t = 0; t < times; t++) {
            const label = jkCardLabel(cd);
            const own = noNumbers && cd.rank <= 10 ? (cd.bonus || 0) : jkPtsOf(cd);
            if (own) jkApply(ctx, { pts: own }, label);
            if (cd.mod === 'hl') jkApply(ctx, { pts: 25 }, label);
            if (cd.mod === 'bold') jkApply(ctx, { mul: 4 }, label);
            if (cd.mod === 'stamp') jkApply(ctx, { money: 2 }, label);
            jkEachPlugin(g, p => { if (p.def.scored) { ctx.self = p; jkApply(ctx, p.def.scored(ctx, cd), p.def.name); } });
        }
    });
    // what stayed in your hand
    held.forEach(cd => {
        if (cd.mod === 'clip' && !jkCovered(g, cd)) jkApply(ctx, { mul: 3 }, jkCardLabel(cd));
        jkEachPlugin(g, p => { if (p.def.held) { ctx.self = p; jkApply(ctx, p.def.held(ctx, cd), p.def.name); } });
    });
    // and the plug-ins on their own
    jkEachPlugin(g, p => {
        ctx.self = p;
        if (p.def.indep) jkApply(ctx, p.def.indep(ctx), p.def.name);
        if (p.oc) jkApply(ctx, { xmul: Math.pow(1.5, p.oc) }, p.def.name);
    });

    let factor = 1;
    if (jkReviewIs(g, 'compliance') && played.length < 4) { factor *= 0.5; ctx.log.push({ t: 'compliance', v: 'x0.5', pts: ctx.pts, mul: ctx.mul * factor }); }
    if (jkReviewIs(g, 'auditor')) {
        const n = g.roundHands.filter(k => k === ev.key).length;
        if (n) { factor *= Math.pow(0.7, n); ctx.log.push({ t: 'the auditor', v: 'x' + Math.pow(0.7, n).toFixed(2), pts: ctx.pts, mul: ctx.mul * factor }); }
    }
    ctx.mul *= factor;
    ctx.total = Math.floor(Math.max(0, ctx.pts) * Math.max(0, ctx.mul));
    return ctx;
}

function jkToast(g, title, text) {
    if (g) g.toasts = (g.toasts || []).concat([[title, text]]).slice(-3);
    if (typeof showToast === 'function' && jkWinBody) { try { showToast(title + ': ' + text); } catch (e) { } }
}

// ---------- buying and making things ----------
function jkAddPlugin(g, def, extra) {
    if (g.plugins.length >= jkPluginSlots(g) && !(def.slots > 0)) return null;
    const p = { uid: jkUid(), def, counter: def.counter || 0, extra: 0, oc: 0, ...(extra || {}) };
    g.plugins.push(p);
    return p;
}
function jkRollRarity(g, forced) {
    if (forced) return forced;
    const r = jkRand();
    return r < 0.004 ? 4 : r < 0.07 ? 3 : r < 0.34 ? 2 : 1;
}
function jkPluginPool(g, rarity) {
    const owned = new Set(g.plugins.map(p => p.def.id));
    let pool = JKZ.PLUGINS.filter(p => p.rarity === rarity && !owned.has(p.id));
    if (!pool.length) pool = JKZ.PLUGINS.filter(p => p.rarity === 1);
    return pool;
}
function jkRandomPluginDef(g, rarity) { return jkPick(jkPluginPool(g, jkRollRarity(g, rarity))); }
function jkMakeClip(kind, def) { return { uid: jkUid(), kind, id: def.id, name: def.name }; }
function jkRandomClip(g, kind) {
    if (kind === 'patch') {
        const pool = JKZ.PATCHES.filter(p => !p.hidden || (g.handPlays[p.hand] || 0) > 0);
        return jkMakeClip('patch', jkPick(pool));
    }
    return jkMakeClip('macro', jkPick(JKZ.MACROS));
}
function jkGiveClip(g, kind) {
    if (g.clip.length >= jkClipSlots(g)) return false;
    g.clip.push(jkRandomClip(g, kind));
    return true;
}
function jkRemoveFromDeck(g, c) {
    if (!c) return;
    ['deck', 'hand', 'drawPile', 'discardPile', 'selected'].forEach(k => {
        const i = g[k].indexOf(c);
        if (i >= 0) g[k].splice(i, 1);
    });
}
function jkRandomSticker() { return jkPick(Object.keys(JKZ.STICKERS)); }

// ---------- a new run ----------
function jkBuildDeck(deskId) {
    const deck = [];
    for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) {
        if (deskId === 'mailroom' && r <= 4) continue;
        deck.push(jkMakeCard(r, s));
    }
    if (deskId === 'breakroom') jkShuffle(deck.slice()).slice(0, 12).forEach(c => { c.mod = jkRandomSticker(); });
    return deck;
}
function jkNewRun(deskId, grade, seed) {
    seed = (seed || jkNewSeed()).toUpperCase();
    jkSeedFrom(seed);
    if (!JKZ.DESKS.some(d => d.id === deskId)) deskId = 'temp';
    grade = Math.max(1, Math.min(JKZ.GRADES.length, grade | 0 || 1));
    const g = {
        seed, deskId, grade, week: 1, round: 1, slot: 0, reviewId: null, reviewSuit: 0, seenReviews: [],
        money: deskId === 'corner' ? 14 : deskId === 'breakroom' ? 1 : 4,
        handLevels: {}, handPlays: {}, hw: [], plugins: [], clip: [], perks: [], perkOffer: [],
        deck: jkBuildDeck(deskId), hand: [], drawPile: [], discardPile: [], selected: [],
        submits: 0, shreds: 0, submitsMade: 0, shredsUsed: 0, roundHands: [],
        score: 0, required: 0, screen: 'week', sortMode: 'rank', handSizeMod: 0, submitsMod: 0,
        earlyStart: 0, jam: 0, shop: null, bundle: null, lastScore: null, hwOffer: null,
        stats: { submitted: 0, bestHand: 0, macrosUsed: 0, patchesUsed: 0, sold: 0, skipped: 0 }
    };
    g.startDeckSize = g.deck.length;
    jkRollWeek(g);
    JG = g;
    return g;
}

// the review and the perks on offer for this week
function jkRollWeek(g) {
    const final = g.week % JKZ.WEEKS === 0;
    let pool = JKZ.REVIEWS.filter(r => !!r.final === final && !g.seenReviews.includes(r.id));
    if (!pool.length) { g.seenReviews = g.seenReviews.filter(id => !JKZ.REVIEWS.some(r => r.id === id && !!r.final === final)); pool = JKZ.REVIEWS.filter(r => !!r.final === final); }
    g.reviewId = jkPick(pool).id;
    g.seenReviews.push(g.reviewId);
    g.perkOffer = [jkPick(JKZ.PERKS).id, jkPick(JKZ.PERKS).id];
    g.hwOffer = jkNextHardware(g);
}

// ---------- deadlines ----------
function jkDeadlineInfo(g, slot) {
    const s = JKZ.SLOTS[slot];
    const review = slot === 2 ? jkReview(g) : null;
    const mult = review ? review.mult : s.mult;
    let pay = s.pay;
    if (slot === 0 && g.grade >= 2) pay = 0;
    return {
        name: review ? review.name : s.name, kind: s.name,
        req: Math.round(JKZ.target(g.week, g.grade) * mult),
        pay, text: review ? review.text : '', perk: slot < 2 ? JKZ.PERKS.find(p => p.id === g.perkOffer[slot]) : null
    };
}
function jkFaceHtml(g, slot, opts) {
    const f = JKZ.faceFor(g.week, slot, g.reviewId);
    const cls = 'jk-face' + (opts && opts.size === 'big' ? ' jk-face-big' : '');
    return `<img class="${cls}" src="${f.src}" alt="" title="${escapeHtml(f.name)}" style="filter:hue-rotate(${f.hue}deg)" draggable="false">`;
}

function jkStartDeadline() {
    const g = JG;
    if (!g || g.screen !== 'week') return;
    const info = jkDeadlineInfo(g, g.slot);
    g.reviewOff = false;
    if (g.slot === 2) {
        const fw = g.plugins.find(p => p.def.id === 'firewall');
        if (fw) { g.reviewOff = true; fw.burn = true; }
        if (g.reviewId === 'legal') g.reviewSuit = jkRandInt(4);
    }
    if (jkTakePerk(g, 'k_early')) g.earlyStart = 2;
    g.required = info.req;
    g.score = 0;
    g.submitsMade = 0;
    g.shredsUsed = 0;
    g.roundHands = [];
    g.jam = 0;
    g.dealt = 0;
    g.lastScore = null;
    g.screen = 'play';
    g.submits = jkMaxSubmits(g);
    g.shreds = jkMaxShreds(g);
    g.drawPile = jkShuffle(g.deck.slice());
    g.deck.forEach(c => { c.down = false; });
    g.discardPile = [];
    g.hand = [];
    g.selected = [];
    g.plugins.forEach(p => { if (p.def.onStart) p.def.onStart(g, p); });
    if (g.deskId === 'helpdesk') jkGiveClip(g, 'macro');
    jkDraw(g);
    jkSfx('start');
    jkRender();
}

function jkSkipDeadline() {
    const g = JG;
    if (!g || g.screen !== 'week' || g.slot === 2) return;
    const perk = g.perkOffer[g.slot];
    g.stats.skipped++;
    jkSfx('select');
    jkAdvance(g);
    jkGetPerk(g, perk);
    jkSave();
    jkRender();
}
function jkGetPerk(g, id) {
    switch (id) {
        case 'k_bonus': g.money += 9; break;
        case 'k_overtime': g.money += Math.min(20, g.stats.submitted); break;
        case 'k_matching': g.money += Math.min(15, Math.max(0, g.money)); break;
        case 'k_show': jkOpenBundle(g, JKZ.BUNDLES.find(b => b.id === 'b_plug_big'), 'week'); break;
        case 'k_training': jkOpenBundle(g, JKZ.BUNDLES.find(b => b.id === 'b_macro_big'), 'week'); break;
        case 'k_update': jkOpenBundle(g, JKZ.BUNDLES.find(b => b.id === 'b_patch_big'), 'week'); break;
        default: g.perks.push(id);
    }
    const p = JKZ.PERKS.find(x => x.id === id);
    if (p) jkToast(g, 'called in sick', p.name);
}
function jkTakePerk(g, id) {
    const i = g.perks.indexOf(id);
    if (i < 0) return false;
    g.perks.splice(i, 1);
    return true;
}

// to the next deadline, and to the next week after a review
function jkAdvance(g) {
    g.slot++;
    g.round++;
    if (g.slot > 2) {
        g.slot = 0;
        g.week++;
        jkRollWeek(g);
    }
    g.screen = 'week';
    g.earlyStart = 0;
}

function jkDraw(g) {
    const want = jkHandSize(g);
    const fresh = [];
    while (g.hand.length < want && g.drawPile.length) {
        const c = g.drawPile.pop();
        g.dealt = (g.dealt || 0) + 1;
        c.down = jkReviewIs(g, 'fax') && g.dealt % 3 === 0;
        g.hand.push(c);
        fresh.push(c.uid);
    }
    jkSortHand(g);
    g.pendingDeal = (g.pendingDeal || []).concat(fresh);
}
function jkSortHand(g) {
    const bySuit = g.sortMode === 'suit';
    g.hand.sort((a, b) => bySuit ? (a.suit - b.suit || b.rank - a.rank) : (b.rank - a.rank || a.suit - b.suit));
}

function jkCanSubmit(g) {
    if (g.screen !== 'play') return 'not now';
    if (!g.selected.length) return 'pick up to 5 cards first';
    if (g.selected.length > 5) return 'five cards at most';
    if (g.submits <= 0) return 'no submits left';
    return null;
}

function jkSubmit() {
    const g = JG;
    if (jkCanSubmit(g)) return null;
    if (jkReviewIs(g, 'reorg')) jkShuffle(g.plugins);
    const played = g.selected.slice();
    played.forEach(c => { c.down = false; });
    const ctx = jkScoreHand(g, played);
    g.submits--;
    g.stats.submitted++;
    g.handPlays[ctx.key] = (g.handPlays[ctx.key] || 0) + 1;
    g.roundHands.push(ctx.key);
    g.score += ctx.total;
    g.money += ctx.money;
    if (jkReviewIs(g, 'payroll')) g.money -= 2;
    if (ctx.total > g.stats.bestHand) g.stats.bestHand = ctx.total;
    ctx.after.forEach(fn => fn());
    ctx.make.forEach(kind => jkGiveClip(g, kind));
    g.plugins = g.plugins.filter(p => !p.gone);
    g.submitsMade++;
    g.lastScore = { total: ctx.total, key: ctx.key, log: ctx.log, pts: ctx.pts, mul: ctx.mul };

    // the played cards go to the discard pile
    g.hand = g.hand.filter(c => !played.includes(c));
    g.discardPile.push(...played);
    g.selected = [];

    if (g.score >= g.required) {
        if (g.submitsMade === 1) g.plugins.forEach(p => { if (p.def.id === 'highscore') p.counter += 2; });
        jkWinDeadline(g);
        return ctx;
    }
    if (jkReviewIs(g, 'hr') && g.hand.length) {
        const v = jkPick(g.hand);
        g.hand.splice(g.hand.indexOf(v), 1);
        g.discardPile.push(v);
    }
    if (jkReviewIs(g, 'printer')) g.jam++;
    if (g.submits <= 0) {
        const tape = g.plugins.find(p => p.def.id === 'tapebackup');
        if (tape) {
            g.plugins.splice(g.plugins.indexOf(tape), 1);
            g.submits = 1;
            jkToast(g, 'tape backup', 'restored one more submit');
        } else {
            jkGameOver(g);
            return ctx;
        }
    }
    jkDraw(g);
    // an empty hand with an empty draw pile cannot submit anything
    if (!g.hand.length) jkGameOver(g);
    return ctx;
}

// shredding: the animated path for the table, then the real thing
async function jkShredUI() {
    const g = JG;
    if (jkAnimating || !g || g.screen !== 'play') return;
    if (!g.selected.length) { jkSfx('error'); jkStatus('pick the cards to shred first'); return; }
    if (g.shreds <= 0) { jkSfx('error'); jkStatus('no shreds left'); return; }
    jkAnimating = true;
    jkSfx('shred');
    const els = g.selected.map(c => jkWinBody && jkWinBody.querySelector(`.jk-hand .jk-card[data-uid="${c.uid}"]`)).filter(Boolean);
    if (els.length && JKFX.on()) {
        jkWinBody.classList.add('jk-animating');
        await JKFX.flyOut(els, jkWinBody.querySelector('.jk-deckcount'));
        if (jkWinBody) jkWinBody.classList.remove('jk-animating');
    }
    jkAnimating = false;
    jkShred();
    jkRender();
}
function jkShred() {
    const g = JG;
    if (!g || g.screen !== 'play' || !g.selected.length || g.shreds <= 0) return false;
    const cards = g.selected.slice();
    let money = 0;
    jkEachPlugin(g, p => {
        if (!p.def.onShred) return;
        const r = p.def.onShred(g, cards, p);
        if (r && r.money) money += r.money;
    });
    g.money += money;
    g.shreds--;
    g.shredsUsed++;
    g.hand = g.hand.filter(c => !cards.includes(c));
    g.discardPile.push(...cards);
    g.selected = [];
    jkDraw(g);
    if (!g.hand.length) jkGameOver(g);
    return true;
}

function jkInterest(g) {
    const per = g.deskId === 'accounting' ? 4 : 6;
    let cap = (g.deskId === 'accounting' ? 6 : 4) + (jkHasHw(g, 'h_savings') ? 4 : 0) + (jkHasHw(g, 'h_stock') ? 6 : 0);
    if (g.grade >= 6) cap = Math.min(cap, 2);
    return Math.max(0, Math.min(cap, Math.floor(Math.max(0, g.money) / per)));
}

function jkWinDeadline(g) {
    const info = jkDeadlineInfo(g, g.slot);
    const rows = [];
    if (info.pay) rows.push([info.kind + ' met', info.pay]);
    if (g.submits > 0) rows.push([`${g.submits} unused submit${g.submits === 1 ? '' : 's'}`, g.submits]);
    const interest = jkInterest(g);
    if (interest) rows.push(['savings interest', interest]);
    const kept = [];
    g.plugins.forEach(p => {
        let gone = false;
        if (p.def.onRoundEnd) {
            const r = p.def.onRoundEnd(g, p);
            if (r && r.money) rows.push([p.def.name, r.money]);
            if (r && r.destroy) { gone = true; jkToast(g, p.def.name, r.msg || 'gone'); }
        }
        if (p.burn && g.slot === 2) { gone = true; jkToast(g, p.def.name, 'burnt out'); }
        if (!gone) kept.push(p);
    });
    g.plugins = kept;
    if (g.slot === 2 && g.deskId === 'homeoffice') {
        const k = jkMostPlayedHand(g);
        jkLevelUp(g, k, 1);
        jkToast(g, 'home office', JKZ.HANDS[k].name + ' level up');
    }
    g.payRows = rows;
    g.screen = 'payday';
    if (g.slot === 2 && g.week >= 3) jkUnlock('jokerz_week3');
    jkRecordBest(g);
    if (g.slot === 2 && g.week === JKZ.WEEKS) {
        jkUnlock('jokerz_win');
        g.wonPending = true;
    }
}
function jkPayday() {
    const g = JG;
    if (!g || g.screen !== 'payday') return;
    g.money += (g.payRows || []).reduce((s, r) => s + r[1], 0);
    g.payRows = null;
    if (g.wonPending) { g.wonPending = false; g.screen = 'won'; jkSaveClear(); jkRender(); return; }
    jkOpenShop(g);
    g.screen = 'shop';
    jkSave();
    jkRender();
}
function jkGameOver(g) {
    g.screen = 'over';
    g.over = true;
    jkRecordBest(g);
    jkSaveClear();
}
function jkUnlock(id) {
    if (typeof unlockAchievement === 'function') { try { unlockAchievement(id); } catch (e) { } }
}

// best week reached on each grade, for the menu
const JK_BEST_KEY = 'jokerz98-best';
function jkBest() {
    try { return JSON.parse(localStorage.getItem(JK_BEST_KEY)) || {}; } catch (e) { return {}; }
}
function jkRecordBest(g) {
    try {
        const b = jkBest();
        const reached = g.screen === 'over' ? g.week : (g.slot === 2 ? g.week + 1 : g.week);
        const k = 'g' + g.grade;
        if (!b[k] || reached > b[k]) b[k] = reached;
        if (g.slot === 2 && g.week === JKZ.WEEKS && g.screen !== 'over') b.wins = (b.wins || 0) + 1;
        localStorage.setItem(JK_BEST_KEY, JSON.stringify(b));
    } catch (e) { }
}

// ===================================================================
// the catalogue
// ===================================================================
function jkNextHardware(g) {
    const open = JKZ.HARDWARE.filter(h => !g.hw.includes(h.id) && (!h.req || g.hw.includes(h.req)));
    return open.length ? jkPick(open).id : null;
}
function jkRestockCost(g) {
    if (g.shop && g.shop.freeRestocks) return 0;
    let c = 4 + (g.shop ? g.shop.restocks : 0);
    if (jkHasHw(g, 'h_modem')) c -= 1;
    if (jkHasHw(g, 'h_isdn')) c -= 2;
    return Math.max(0, c);
}
function jkPriceOf(g, item) {
    if (item.free) return 0;
    let base;
    if (item.type === 'plugin') base = JKZ.PLUGINS_BY_ID[item.id].cost;
    else if (item.type === 'bundle') base = JKZ.BUNDLES.find(b => b.id === item.id).cost;
    else if (item.type === 'hw') base = JKZ.HARDWARE.find(h => h.id === item.id).cost;
    else if (item.type === 'card') base = item.card.mod ? 4 : 2;
    else base = 3;
    let f = 1;
    if (jkHasHw(g, 'h_corp')) f = 0.6;
    else if (jkHasHw(g, 'h_coupon')) f = 0.8;
    let price = Math.max(1, Math.round(base * f));
    if (g.deskId === 'corner') price += 1;
    if (g.grade >= 5) price += 1;
    return price;
}
function jkShopItem(g) {
    const r = jkRand();
    const cards = jkHasHw(g, 'h_label');
    if (cards && r < 0.15) {
        const c = jkMakeCard(jkRandomRank(), jkRandInt(4));
        if (jkHasHw(g, 'h_laminator') || jkChance(g, 1, 3)) c.mod = jkRandomSticker();
        return { type: 'card', card: c };
    }
    if (r < 0.62) return { type: 'plugin', id: jkRandomPluginDef(g).id };
    if (r < 0.81) return { type: 'macro', id: jkPick(JKZ.MACROS).id };
    const pool = JKZ.PATCHES.filter(p => !p.hidden || (g.handPlays[p.hand] || 0) > 0);
    return { type: 'patch', id: jkPick(pool).id };
}
function jkRollBundle() {
    const total = JKZ.BUNDLES.reduce((s, b) => s + b.weight, 0);
    let r = jkRand() * total;
    for (const b of JKZ.BUNDLES) { r -= b.weight; if (r <= 0) return { type: 'bundle', id: b.id }; }
    return { type: 'bundle', id: JKZ.BUNDLES[0].id };
}
function jkOpenShop(g) {
    const items = [jkShopItem(g), jkShopItem(g)];
    if (jkHasHw(g, 'h_jaz') && !items.some(i => i.type === 'macro')) items[1] = { type: 'macro', id: jkPick(JKZ.MACROS).id };
    if (jkTakePerk(g, 'k_hunter')) items.push({ type: 'plugin', id: jkPick(jkPluginPool(g, 2)).id, free: true });
    g.shop = {
        items, bundles: [jkRollBundle(), jkRollBundle()],
        hw: g.hwOffer ? [{ type: 'hw', id: g.hwOffer }] : [],
        restocks: 0, freeRestocks: jkTakePerk(g, 'k_expense'), lunch: jkTakePerk(g, 'k_lunch')
    };
    if (g.shop.lunch) {
        const first = g.shop.items.find(i => i.type === 'plugin');
        if (first) { first.free = true; g.shop.lunch = false; }
    }
}
function jkRestock() {
    const g = JG;
    if (!g || g.screen !== 'shop') return;
    const cost = jkRestockCost(g);
    if (g.money < cost) { jkSfx('error'); jkStatus('not enough money to restock'); return; }
    g.money -= cost;
    if (!g.shop.freeRestocks) g.shop.restocks++;
    g.shop.items = [jkShopItem(g), jkShopItem(g)];
    if (g.shop.lunch) {
        const first = g.shop.items.find(i => i.type === 'plugin');
        if (first) { first.free = true; g.shop.lunch = false; }
    }
    jkSfx('restock');
    jkRender();
}
function jkItemName(it) {
    if (it.type === 'plugin') return JKZ.PLUGINS_BY_ID[it.id].name;
    if (it.type === 'macro') return JKZ.MACROS.find(m => m.id === it.id).name;
    if (it.type === 'patch') return JKZ.PATCHES.find(m => m.id === it.id).name;
    if (it.type === 'bundle') return JKZ.BUNDLES.find(b => b.id === it.id).name;
    if (it.type === 'hw') return JKZ.HARDWARE.find(h => h.id === it.id).name;
    if (it.type === 'card') return jkCardLabel(it.card);
    return '?';
}
function jkBuy(list, i) {
    const g = JG;
    if (!g || g.screen !== 'shop') return false;
    const arr = g.shop[list];
    const it = arr && arr[i];
    if (!it) return false;
    const price = jkPriceOf(g, it);
    if (g.money < price) { jkSfx('error'); jkStatus(`${jkItemName(it)} costs $${price}`); return false; }
    if (it.type === 'plugin') {
        if (!jkAddPlugin(g, JKZ.PLUGINS_BY_ID[it.id])) { jkSfx('error'); jkStatus('no free plug-in slot. sell one first'); return false; }
    } else if (it.type === 'macro' || it.type === 'patch') {
        if (g.clip.length >= jkClipSlots(g)) { jkSfx('error'); jkStatus('the clipboard is full'); return false; }
        const def = it.type === 'macro' ? JKZ.MACROS.find(m => m.id === it.id) : JKZ.PATCHES.find(m => m.id === it.id);
        g.clip.push(jkMakeClip(it.type, def));
    } else if (it.type === 'card') {
        const c = it.card;
        c.uid = jkUid();
        g.deck.push(c);
    } else if (it.type === 'hw') {
        g.hw.push(it.id);
        g.hwOffer = null;
    } else if (it.type === 'bundle') {
        g.money -= price;
        arr.splice(i, 1);
        jkSfx('buy');
        jkOpenBundle(g, JKZ.BUNDLES.find(b => b.id === it.id), 'shop');
        jkRender();
        return true;
    }
    g.money -= price;
    arr.splice(i, 1);
    jkSfx('buy');
    jkRender();
    return true;
}
function jkLeaveShop() {
    const g = JG;
    if (!g || g.screen !== 'shop') return;
    g.shop = null;
    jkAdvance(g);
    jkSave();
    jkRender();
}

// ---------- bundles ----------
function jkOpenBundle(g, def, back) {
    const cards = [];
    for (let i = 0; i < def.size; i++) {
        if (def.kind === 'plugin') cards.push({ type: 'plugin', id: jkRandomPluginDef(g).id });
        else if (def.kind === 'card') {
            const c = jkMakeCard(jkRandomRank(), jkRandInt(4));
            if (jkChance(g, 1, 3)) c.mod = jkRandomSticker();
            cards.push({ type: 'card', card: c });
        } else {
            const cl = jkRandomClip(g, def.kind);
            cards.push({ type: def.kind, id: cl.id });
        }
    }
    g.bundle = { id: def.id, cards, taken: [], picks: def.pick, back };
    // macros need cards to work on: deal a hand from the deck to aim them at
    if (def.kind === 'macro') {
        g.hand = jkShuffle(g.deck.slice()).slice(0, jkHandSize(g));
        g.hand.forEach(c => { c.down = false; });
        jkSortHand(g);
    } else g.hand = [];
    g.selected = [];
    g.screen = 'bundle';
    jkSfx('open');
}
function jkBundleTake(i) {
    const g = JG;
    if (!g || g.screen !== 'bundle' || !g.bundle) return false;
    const b = g.bundle;
    const it = b.cards[i];
    if (!it || b.taken.includes(i) || b.picks <= 0) return false;
    if (it.type === 'plugin') {
        if (!jkAddPlugin(g, JKZ.PLUGINS_BY_ID[it.id])) { jkSfx('error'); jkStatus('no free plug-in slot'); return false; }
    } else if (it.type === 'card') {
        g.deck.push(it.card);
    } else if (it.type === 'patch') {
        jkUsePatch(g, JKZ.PATCHES.find(p => p.id === it.id));
    } else if (it.type === 'macro') {
        const err = jkRunMacro(g, JKZ.MACROS.find(m => m.id === it.id));
        if (err) { jkSfx('error'); jkStatus(err); return false; }
    }
    b.taken.push(i);
    b.picks--;
    jkSfx('take');
    if (b.picks <= 0) jkBundleClose();
    else jkRender();
    return true;
}
function jkBundleClose() {
    const g = JG;
    if (!g || !g.bundle) return;
    g.screen = g.bundle.back || 'shop';
    g.bundle = null;
    g.hand = [];
    g.selected = [];
    jkSave();
    jkRender();
}

// ---------- the clipboard ----------
function jkUsePatch(g, def) {
    jkLevelUp(g, def.hand, 1);
    g.stats.patchesUsed++;
    jkToast(g, def.name, JKZ.HANDS[def.hand].name + ' is level ' + g.handLevels[def.hand]);
}
// returns an error string, or null when the macro ran
function jkRunMacro(g, def) {
    const sel = g.selected.slice();
    if (def.need) {
        const [lo, hi] = def.need;
        if (!g.hand.length) return 'use this while you have a hand of cards';
        if (sel.length < lo || sel.length > hi) return lo === hi ? `select exactly ${lo} card${lo > 1 ? 's' : ''}` : `select ${lo} to ${hi} cards`;
    }
    if (def.sticker) sel.forEach(c => { c.mod = def.sticker; });
    switch (def.id) {
        case 'm_autocorrect': { const r = Math.max(...sel.map(c => c.rank)); sel.forEach(c => { c.rank = r; }); break; }
        case 'm_font': { const ordered = g.hand.filter(c => sel.includes(c)); ordered.forEach(c => { c.suit = ordered[0].suit; }); break; }
        case 'm_shredder': sel.forEach(c => jkRemoveFromDeck(g, c)); g.money += sel.length; break;
        case 'm_copy': { const c = jkCloneCard(sel[0]); g.deck.push(c); if (g.screen === 'play') g.drawPile.splice(jkRandInt(g.drawPile.length + 1), 0, c); break; }
        case 'm_petty': g.money += Math.min(10, 2 * g.plugins.length); break;
        case 'm_wizard':
            if (g.plugins.length >= jkPluginSlots(g)) return 'no free plug-in slot';
            jkAddPlugin(g, jkRandomPluginDef(g, 1));
            break;
        case 'm_defrag': g.deck.forEach(c => { c.bonus = (c.bonus || 0) + 2; }); break;
        case 'm_ping': jkGiveClip(g, 'patch'); jkGiveClip(g, 'patch'); break;
        case 'm_overclock':
            if (!g.plugins.length) return 'you have no plug-ins to overclock';
            { const p = jkPick(g.plugins); p.oc = (p.oc || 0) + 1; }
            g.submitsMod = (g.submitsMod || 0) - 1;
            if (g.screen === 'play') g.submits = Math.max(1, g.submits - 1);
            break;
        case 'm_trash': {
            const n = g.hand.length;
            g.hand.slice().forEach(c => jkRemoveFromDeck(g, c));
            g.money += 2 * n;
            if (g.screen === 'play') jkDraw(g);
            break;
        }
    }
    g.selected = [];
    g.stats.macrosUsed++;
    return null;
}
function jkUseClip(uid) {
    const g = JG;
    if (!g) return false;
    const i = g.clip.findIndex(c => c.uid === uid);
    if (i < 0) return false;
    const c = g.clip[i];
    if (c.kind === 'patch') {
        g.clip.splice(i, 1);
        jkUsePatch(g, JKZ.PATCHES.find(p => p.id === c.id));
    } else {
        const def = JKZ.MACROS.find(m => m.id === c.id);
        if (!def) { g.clip.splice(i, 1); jkRender(); return false; }
        if (def.need && g.screen !== 'play' && g.screen !== 'bundle') { jkSfx('error'); jkStatus('this one works on cards in your hand: use it during a deadline'); return false; }
        g.clip.splice(i, 1);
        const err = jkRunMacro(g, def);
        if (err) { g.clip.splice(i, 0, c); jkSfx('error'); jkStatus(err); return false; }
    }
    jkSfx('use');
    jkRender();
    return true;
}
function jkSellPlugin(uid) {
    const g = JG;
    const i = g ? g.plugins.findIndex(p => p.uid === uid) : -1;
    if (i < 0) return false;
    const p = g.plugins[i];
    g.money += jkSellValue(p);
    g.plugins.splice(i, 1);
    g.stats.sold++;
    g.focus = null;
    jkSfx('sell');
    jkRender();
    return true;
}
function jkSellClip(uid) {
    const g = JG;
    const i = g ? g.clip.findIndex(c => c.uid === uid) : -1;
    if (i < 0) return false;
    g.clip.splice(i, 1);
    g.money += 1;
    g.stats.sold++;
    g.focus = null;
    jkSfx('sell');
    jkRender();
    return true;
}

// ===================================================================
// save / load
// ===================================================================
const JK_SAVE_KEY = 'jokerz98-run';

function jkSave() {
    const g = JG;
    if (!g || g.over || !g.deck || typeof localStorage === 'undefined') return;
    try {
        const uids = arr => (arr || []).map(c => c.uid);
        // the run details page is a view over whatever screen it came from
        let screen = g.screen === 'info' ? (g.prevScreen || 'week') : g.screen;
        if (screen === 'over' || screen === 'won' || screen === 'menu') return;
        const data = {
            v: 2, seed: g.seed, rng: jkRngState, deskId: g.deskId, grade: g.grade,
            week: g.week, round: g.round, slot: g.slot, reviewId: g.reviewId, reviewSuit: g.reviewSuit, reviewOff: !!g.reviewOff,
            seenReviews: g.seenReviews, perkOffer: g.perkOffer, perks: g.perks, hwOffer: g.hwOffer,
            money: g.money, handLevels: g.handLevels, handPlays: g.handPlays, hw: g.hw,
            handSizeMod: g.handSizeMod, submitsMod: g.submitsMod, earlyStart: g.earlyStart, startDeckSize: g.startDeckSize,
            deck: g.deck.map(c => ({ uid: c.uid, rank: c.rank, suit: c.suit, mod: c.mod || null, bonus: c.bonus || 0, down: !!c.down })),
            plugins: g.plugins.map(p => ({ id: p.def.id, counter: p.counter, extra: p.extra, oc: p.oc, burn: !!p.burn })),
            clip: g.clip.map(c => ({ kind: c.kind, id: c.id })), stats: g.stats, sortMode: g.sortMode,
            shop: g.shop || null, bundle: screen === 'bundle' ? g.bundle : null,
            payRows: screen === 'payday' ? g.payRows : null, wonPending: !!g.wonPending,
            screen
        };
        if (screen === 'play') {
            Object.assign(data, {
                hand: uids(g.hand), drawPile: uids(g.drawPile), discardPile: uids(g.discardPile),
                score: g.score, required: g.required, submits: g.submits, shreds: g.shreds,
                submitsMade: g.submitsMade, shredsUsed: g.shredsUsed, roundHands: g.roundHands, jam: g.jam, dealt: g.dealt,
                lastScore: g.lastScore ? { total: g.lastScore.total, key: g.lastScore.key, log: [] } : null
            });
        }
        if (screen === 'bundle') data.hand = uids(g.hand);
        localStorage.setItem(JK_SAVE_KEY, JSON.stringify(data));
    } catch (e) { /* storage full or blocked: the run just won't resume */ }
}
function jkHasSave() {
    try { return !!localStorage.getItem(JK_SAVE_KEY); } catch (e) { return false; }
}
function jkSaveClear() {
    try { localStorage.removeItem(JK_SAVE_KEY); } catch (e) { }
}

function jkLoad() {
    let d;
    try { d = JSON.parse(localStorage.getItem(JK_SAVE_KEY)); } catch (e) { return false; }
    if (d && d.v === 1) d = jkMigrate(d);
    if (!d || d.v !== 2) return false;
    return jkRestore(d);
}
function jkRestore(d) {
    const g = jkNewRun(d.deskId, d.grade, d.seed);
    if (d.rng) jkRngState = d.rng >>> 0 || 1;
    Object.assign(g, {
        week: d.week || 1, round: d.round || 1, slot: Math.max(0, Math.min(2, d.slot | 0)),
        reviewId: JKZ.REVIEWS.some(r => r.id === d.reviewId) ? d.reviewId : g.reviewId,
        seenReviews: d.seenReviews || [], perkOffer: d.perkOffer && d.perkOffer.length === 2 ? d.perkOffer : g.perkOffer,
        perks: (d.perks || []).filter(id => JKZ.PERKS.some(p => p.id === id)),
        hwOffer: d.hwOffer !== undefined ? d.hwOffer : g.hwOffer,
        money: +d.money || 0, handLevels: d.handLevels || {}, handPlays: d.handPlays || {},
        hw: (d.hw || []).filter(id => JKZ.HARDWARE.some(h => h.id === id)),
        handSizeMod: d.handSizeMod || 0, submitsMod: d.submitsMod || 0,
        startDeckSize: d.startDeckSize || 52, stats: Object.assign(g.stats, d.stats || {})
    });
    g.deck = (d.deck || []).filter(c => c && c.rank >= 2 && c.rank <= 14 && c.suit >= 0 && c.suit <= 3)
        .map(c => ({ uid: c.uid || jkUid(), rank: c.rank, suit: c.suit, mod: JKZ.STICKERS[c.mod] ? c.mod : null, bonus: c.bonus || 0, down: !!c.down }));
    if (!g.deck.length) g.deck = jkBuildDeck(g.deskId);
    g.plugins = (d.plugins || []).map(p => {
        const def = JKZ.PLUGINS_BY_ID[p.id];
        return def ? { uid: jkUid(), def, counter: p.counter !== undefined ? p.counter : (def.counter || 0), extra: p.extra || 0, oc: p.oc || 0, burn: !!p.burn } : null;
    }).filter(Boolean);
    g.clip = (d.clip || []).filter(c => c && (c.kind === 'macro' ? JKZ.MACROS : JKZ.PATCHES).some(x => x.id === c.id))
        .map(c => ({ uid: jkUid(), kind: c.kind, id: c.id, name: (c.kind === 'macro' ? JKZ.MACROS : JKZ.PATCHES).find(x => x.id === c.id).name }));
    g.sortMode = d.sortMode === 'suit' ? 'suit' : 'rank';
    g.earlyStart = d.earlyStart || 0;
    // keep the uid counter ahead of everything just restored
    g.deck.forEach(c => { const n = +String(c.uid).slice(1); if (n > jkUidN) jkUidN = n; });
    // a review must suit its week: the last week of eight gets a final one
    const rv = JKZ.REVIEWS.find(r => r.id === g.reviewId);
    if (!rv || !!rv.final !== (g.week % JKZ.WEEKS === 0)) g.reviewId = JKZ.REVIEWS.find(r => !!r.final === (g.week % JKZ.WEEKS === 0)).id;
    const byUid = new Map(g.deck.map(c => [c.uid, c]));
    const cards = arr => (arr || []).map(u => byUid.get(u)).filter(Boolean);
    g.screen = 'week';
    g.shop = d.shop && Array.isArray(d.shop.items) ? d.shop : null;
    if (d.screen === 'play' && Array.isArray(d.hand) && d.required > 0) {
        Object.assign(g, {
            score: +d.score || 0, required: d.required, submits: Math.max(1, d.submits | 0), shreds: Math.max(0, d.shreds | 0),
            submitsMade: d.submitsMade | 0, shredsUsed: d.shredsUsed | 0, roundHands: d.roundHands || [], jam: d.jam | 0, dealt: d.dealt | 0,
            reviewSuit: d.reviewSuit | 0, reviewOff: !!d.reviewOff, lastScore: d.lastScore && JKZ.HANDS[d.lastScore.key] ? d.lastScore : null
        });
        g.hand = cards(d.hand);
        g.drawPile = cards(d.drawPile);
        g.discardPile = cards(d.discardPile);
        const seen = new Set([...g.hand, ...g.drawPile, ...g.discardPile]);
        // anything the piles lost track of goes back in the draw pile
        g.deck.forEach(c => { if (!seen.has(c)) g.drawPile.push(c); });
        g.screen = 'play';
        jkSortHand(g);
    } else if (d.screen === 'bundle' && d.bundle && Array.isArray(d.bundle.cards)) {
        g.bundle = d.bundle;
        g.hand = cards(d.hand);
        g.screen = 'bundle';
    } else if (d.screen === 'shop') {
        if (!g.shop) jkOpenShop(g);
        g.screen = 'shop';
    } else if (d.screen === 'payday' && d.payRows) {
        g.payRows = d.payRows;
        g.wonPending = !!d.wonPending;
        g.screen = 'payday';
    }
    g.deck.forEach(c => { if (g.screen !== 'play') c.down = false; });
    JG = g;
    return true;
}

// Saves from before the overhaul (v: 1) used the content ids of the
// game this one used to copy. Those names are not kept in the source;
// each old id is matched by an fnv-1a hash of "kind:id" instead, and
// whatever has no counterpart is refunded rather than lost.
const JK_LEGACY = {
    '005tawv': 'fortune', '0103av2': 'guestbook', '0116bi0': 'mixtape', '015ad20': 'parity', '01cyyzl': 'stocks',
    '01rbbjy': 'stocks', '01x5c27': 'intranet', '01y6aaz': 'coffee', '02dfk6h': 'stamp', '02dnio0': 'm_wizard',
    '02z3nhh': 'h_ram', '03l71ka': 'ceo', '03llec0': 'temp', '03oj7g2': 'minesweeper', '03q4udx': 'helpdesk',
    '03x499q': 'legal', '03zryev': 'errorpage', '04mvy9l': 'procurement', '04sw16o': 'lottery', '052hqxy': 'dialup',
    '052tenz': 'win98', '05329u0': 'hr', '05egbkx': 'guestbook', '05ngqza': 'legal', '05oo0xf': 'm_copy', '05pc2yf': 'm_ping',
    '05ssggb': 'trophy', '06fdb2j': 'k_lunch', '06jdic0': 'raid', '06pwkou': 'mailroom', '06w2wpl': 'sysadmin',
    '06wylkp': 'screensaver', '06ze3ux': 'm_ping', '074b3uq': 'nephew', '074xojt': 'mp3', '0789o74': 'idbadge',
    '07mi8tn': 'crt', '07r1jix': 'millennium', '07yg0p1': 'coffee', '08fvqv6': 'm_petty', '08idhbw': 'm_copy',
    '08ndtgi': 'zip', '08u8jof': 'troll', '0928ejg': 'nightshift', '094j6yt': 'hitcounter', '096krko': 'calendar',
    '09h7dlv': 'firewall', '09pu0c4': 'compliant', '09z7y9b': 'swatch', '0a8q2sz': 'intranet', '0adnyax': 'mp3',
    '0b0ctl6': 'clip', '0b4ay6d': 'minesweeper', '0b6s1pt': 'm_font', '0bkne68': 'offsite', '0bvhthp': 'm_trash',
    '0c9kcxk': 'overtime', '0c9r1bj': 'errorpage', '0d3ni3l': 'procurement', '0d5zoaf': 'nightshift', '0d8i4sl': 'reorg',
    '0dinzxd': 'temp', '0e5cd9a': 'cubicle', '0f0fn6b': 'budget', '0f4e8x9': 'suited_five', '0fbim8d': 'troll',
    '0fbz3ie': 'p_straight', '0fgfnoz': 'm_hl', '0fjcx1d': 'calc', '0fyxu7c': 'dialup', '0g2a5mp': 'fax', '0g88z8p': 'k_early',
    '0gok1hm': 'lottery', '0h1nrw7': 'fortune', '0h2on7k': 'h_standing', '0hpl231': 'cache', '0hpqvom': 'quota',
    '0hq9v10': 'marketing', '0htwobp': 'trial', '0hvv6gm': 'trial', '0hzkqqg': 'h_coupon', '0i3vyxv': 'sysadmin',
    '0iidldj': 'auditor', '0imx5rl': 'millennium', '0j9vb54': 'minesweeper', '0ja7zrq': 'payroll', '0jlqq24': 'troll',
    '0jut0cs': 'stamp', '0jyq2g2': 'rack', '0k1ohiq': 'breakroom', '0kdhy64': 'trophy', '0lekmvx': 'stamp',
    '0lg5iiy': 'm_bold', '0lmomth': 'orgchart', '0lp40lx': 'overtime', '0lryayq': 'p_straight_flush', '0lv56uh': 'holdmusic',
    '0m6jzc0': 'mailroom', '0mgnb40': 'ergo', '0mo9mpb': 'facilities', '0monrsf': 'mixtape', '0mvdn6x': 'quota',
    '0n0j31i': 'wrap', '0nayoqv': 'solitaire', '0npmnus': 'p_five', '0nsrfxr': 'stapler', '0nzb35r': 'sticky',
    '0oba7ja': 'm_hl', '0oc0ycu': 'swatch', '0oodc15': 'cache', '0p82wbw': 'breakroom', '0p8plgy': 'm_trash',
    '0p9ixc5': 'ergo', '0pg01km': 'highscore', '0pojqsv': 'screensaver', '0pw3pdb': 'rolodex', '0q19zg6': 'p_three',
    '0q39mh7': 'zip', '0q3yxiz': 'stocks', '0qd1mu3': 'cubicle', '0qfxj1v': 'h_isdn', '0qsxlx8': 'zip', '0r5ct7t': 'nephew',
    '0r6lh4u': 'm_bold', '0rjthiy': 'hr', '0s93wy6': 'sysadmin', '0s9r11o': 'm_wizard', '0slgc67': 'solitaire',
    '0sr2ail': 'bold', '0su4qgr': 'mp3', '0t6njc8': 'paperweight', '0tfhwe9': 'minesweeper', '0torcbr': 'itguy',
    '0ttgytk': 'calc', '0tzkouv': 'm_font', '0u7y9sf': 'h_stock', '0u8fhfb': 'guestbook', '0uh2u3t': 'm_overclock',
    '0ut4vqw': 'hl', '0uyd7ox': 'm_overclock', '0v0b1pf': 'office', '0v2gnhc': 'wrap', '0vcr0po': 'm_defrag',
    '0vm295s': 'facilities', '0vom9sp': 'bluescreen', '0w2n994': 'mousepad', '0wkcurh': 'stapler', '0wnnh3q': 'sheet',
    '0ws0xot': 'idbadge', '0wyff5r': 'k_expense', '0x2fgje': 'tempagency', '0x4kjaq': 'paperweight', '0x8o0ug': 'orgchart',
    '0xbl0q7': 'piggy', '0xsgna8': 'ruler', '0ye46x5': 'h_ram2', '0yrinit': 'm_font', '0ysgwth': 'h_chair',
    '0z8mr2u': 'holdmusic', '0zarae6': 'firewall', '10ccn5n': 'm_clip', '10obmnv': 'office', '10s97l4': 'tapebackup',
    '10ydzct': 'raid', '11082mo': 'takeover', '11945x1': 'helpdesk', '11bo1ok': 'consultant', '11im3br': 'k_bonus',
    '11nhrem': 'zip', '11sxm8q': 'm_sticky', '123oh3f': 'wastebasket', '124160u': 'quota', '127vkz1': 'millennium',
    '12emmo7': 'crt', '12wq5ak': 'h_zip', '1384oan': 'legal', '13eb25j': 'm_autocorrect', '13qpqcu': 'compliance',
    '13viepf': 'h_laminator', '1416r0m': 'ruler', '14m5g8p': 'crt', '14s7fxo': 'k_bonus', '15dw9ak': 'auditor',
    '15dwm7v': 'k_bonus', '15hdkns': 'ergo', '15ss8kz': 'overtime', '15ym8g3': 'k_hunter', '16cw21t': 'trial',
    '16ikxh6': 'binder', '16m85na': 'solitaire', '177pp69': 'accounting', '17v0y22': 'hitcounter', '17z1p32': 'p_pair',
    '186vy9u': 'tempagency', '18odjmw': 'office', '19fqudk': 'temp', '19i40vt': 'p_suited_house', '19o3jqh': 'consultant',
    '19vfy6i': 'construction', '1af56nn': 'm_petty', '1ai6un0': 'bluescreen', '1al057l': 'bold', '1aluo1r': 'guestbook',
    '1arwnez': 'compliant', '1au1xmp': 'rack', '1bbfevw': 'nightshift', '1bd3ki4': 'k_bonus', '1bpy79c': 'm_stamp',
    '1bveqby': 'helpdesk', '1c0uprh': 'm_stamp', '1ciw7gt': 'mixtape', '1cnqrux': 'parity', '1cwcesc': 'm_font',
    '1d2dxho': 'm_copy', '1d7o0vw': 'firewall', '1dacjb0': 'h_savings', '1dtmpul': 'cache', '1e52y0m': 'piggy',
    '1eiq6yh': 'm_copy', '1ekhgq7': 'turbo', '1ekjy1p': 'p_high_card', '1eldvbb': 'tapebackup', '1eqfc3c': 'p_four',
    '1euia45': 'm_font', '1ezoj8p': 'turbo', '1fk4aad': 'sheet', '1fqb10e': 'budget', '1fr9b6s': 'inbox', '1gmzp4v': 'h_corp',
    '1hg4gjk': 'takeover', '1hnflgt': 'temp', '1hr8bst': 'k_hunter', '1i9mnz6': 'cache', '1ieqbmr': 'punchclock',
    '1igz4x0': 'bluescreen', '1irksex': 'construction', '1izm2z0': 'm_copy', '1izp4ei': 'p_suited_five', '1jdgjjt': 'k_lunch',
    '1jjhvd5': 'punchclock', '1jl357w': 'errorpage', '1jn6fy1': 'turbo', '1k6i69x': 'memopad', '1klg5um': 'reorg',
    '1kvuhsi': 'inbox', '1l2i35v': 'wastebasket', '1lcg7ff': 'takeover', '1liu7jz': 'h_jaz', '1m0n844': 'hitcounter',
    '1mkm71g': 'printer', '1mskxio': 'k_bonus', '1n11oj3': 'm_wizard', '1n6wkpa': 'corner', '1n7hikv': 'mousepad',
    '1nftuy7': 'turbo', '1nrb7xn': 'binder', '1nsh395': 'compliance', '1o0hm4n': 'p_full_house', '1o1xmve': 'dialup',
    '1o72x8x': 'intranet', '1oajprc': 'k_bonus', '1odpk84': 'k_bonus', '1oon2b0': 'printer', '1oxkgvy': 'hl',
    '1p8r41i': 'p_flush', '1phvzfh': 'm_ping', '1q555lp': 'helpdesk', '1q96xjr': 'wrap', '1qb7moh': 'memopad',
    '1qe4ggw': 'raid', '1qto4mu': 'offsite', '1r2uwgt': 'p_two_pair', '1r7wz7r': 'rolodex', '1ro29nk': 'payroll',
    '1s4l5q1': 'k_bonus', '1s52il0': 'troll', '1tqaouj': 'solitaire', '1u2o6le': 'compliant', '1ua63qf': 'marketing',
    '1uq1tww': 'calendar', '1uxatf7': 'suited_house', '1uy7uoa': 'h_label', '1v1035o': 'm_shredder', '1v3dqf8': 'ceo',
    '1v3qg8o': 'raid', '1v5tz8u': 'tapebackup', '1v6g1vp': 'cc', '1vgzing': 'crt', '1vh93rb': 'highscore',
    '1vwqwyr': 'h_monitor', '1x9lb4t': 'itguy', '1xb3zf5': 'sheet', '1xdkqkt': 'errorpage', '1xj42tf': 'bluescreen',
    '1xnfppa': 'homeoffice', '1xqbe6x': 'h_modem', '1xsnrdj': 'fax', '1xusuzo': 'm_autocorrect', '1ylgm11': 'rack',
    '1ynogrd': 'hitcounter'
};
function jkLegacy(kind, id) { return JK_LEGACY[jkHash(kind + ':' + id).toString(36).padStart(7, '0')] || null; }
// four v1 field names are in that vocabulary too; they are found the same way
const JK_V1_FIELD = { grade: '12hes7j', week: '113uaov', slot: '1j9jpha', skipped: 'uaq8n5' };
function jkV1(obj, field) {
    const k = Object.keys(obj || {}).find(x => jkHash('field:' + x).toString(36) === JK_V1_FIELD[field]);
    return k === undefined ? undefined : obj[k];
}
function jkMigrate(d) {
    let refund = 0;
    const out = {
        v: 2, seed: d.seed || jkNewSeed(), rng: d.rng, deskId: jkLegacy('desk', d.deckId) || 'temp',
        grade: [1, 1, 2, 3, 3, 4, 5, 5, 6][Math.max(1, Math.min(8, jkV1(d, 'grade') | 0))] || 1,
        week: Math.max(1, jkV1(d, 'week') | 0), round: Math.max(1, d.round | 0), slot: Math.max(0, Math.min(2, jkV1(d, 'slot') | 0)),
        reviewId: jkLegacy('review', d.bossId), seenReviews: [], perkOffer: null,
        money: d.money | 0, handLevels: {}, handPlays: {}, hw: [], perks: [],
        handSizeMod: d.handSizeMod | 0, submitsMod: 0, startDeckSize: d.startingDeckSize || 52,
        deck: [], plugins: [], clip: [], stats: {},
        screen: d.screen === 'shop' ? 'shop' : 'week'
    };
    const hand = k => JKZ.HANDS[k] ? k : jkLegacy('hand', k);
    Object.keys(d.handLevels || {}).forEach(k => { const n = hand(k); if (n) out.handLevels[n] = d.handLevels[k]; });
    Object.keys(d.handPlays || {}).forEach(k => { const n = hand(k); if (n) out.handPlays[n] = d.handPlays[k]; });
    (d.deck || []).forEach(c => {
        if (!c || !(c.rank >= 2 && c.rank <= 14)) return;
        const mod = (c.enhancement && jkLegacy('mod', c.enhancement)) || (c.seal && jkLegacy('seal', c.seal)) || null;
        out.deck.push({ uid: c.uid, rank: c.rank, suit: c.suit, mod, bonus: c.bonusChips || 0 });
    });
    (d.jokers || []).forEach(j => {
        const id = JKZ.PLUGINS_BY_ID[j.id] ? j.id : jkLegacy('plugin', j.id);
        if (id && !out.plugins.some(p => p.id === id)) out.plugins.push({ id });
        else refund += 3;
    });
    (d.consumables || []).forEach(c => {
        const id = jkLegacy('clip:' + c.kind, c.id);
        if (id) out.clip.push({ kind: id.startsWith('p_') ? 'patch' : 'macro', id });
        else refund += 1;
    });
    (d.vouchers || []).forEach(v => { const id = jkLegacy('hw', v); if (id && !out.hw.includes(id)) out.hw.push(id); else refund += 5; });
    // a perk that pays out on the spot is paid now; the rest wait for their deadline
    (d.pendingTags || []).forEach(t => { const id = jkLegacy('perk', t); if (id === 'k_bonus') out.money += 9; else if (id) out.perks.push(id); });
    const s = d.stats || {};
    out.stats = { submitted: s.handsPlayed | 0, bestHand: s.bestHandScore || 0, sold: s.cardsSold | 0, skipped: jkV1(s, 'skipped') | 0, macrosUsed: 0, patchesUsed: 0 };
    out.money += refund;
    out.refund = refund;
    return out;
}

// ===================================================================
// look: the stylesheet only arrives with the game
// ===================================================================
const JK_CSS = `
.jk-body { padding: 0; background: #c0c0c0; max-height: calc(80vh / var(--z, 1)); position: relative; overflow: auto; }
.jk-app { position: relative; display: flex; flex-direction: column; min-height: 100%; font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; background: #c0c0c0; outline: none; user-select: none; -webkit-user-select: none; }
.jk-btn { font: 12px Tahoma, "MS Sans Serif", sans-serif; color: #000; background: #c0c0c0; min-height: 24px; padding: 2px 8px; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: inset -1px -1px #808080; cursor: pointer; white-space: nowrap; touch-action: manipulation; }
.jk-btn:active, .jk-btn[aria-pressed="true"] { border-color: #404040 #fff #fff #404040; box-shadow: inset 1px 1px #808080; }
.jk-btn:disabled { color: #808080; text-shadow: 1px 1px #fff; cursor: default; }
.jk-btn:focus-visible { outline: 1px dotted #000; outline-offset: -5px; }
.jk-go { font-weight: bold; }
.jk-sm { min-height: 22px; padding: 1px 6px; font-size: 11px; }
.jk-bar { display: flex; align-items: center; gap: 4px; padding: 3px 4px; border-bottom: 1px solid #808080; box-shadow: 0 1px #fff; flex-wrap: wrap; }
.jk-bar .jk-sp { flex: 1; }
.jk-chip { display: inline-flex; gap: 4px; align-items: baseline; padding: 1px 6px; border: 1px solid; border-color: #808080 #fff #fff #808080; background: #c0c0c0; white-space: nowrap; font-variant-numeric: tabular-nums; }
.jk-chip b { font-weight: bold; }
.jk-money b { color: #006000; }
.jk-table { flex: 1; padding: 6px; background: #008080 repeating-conic-gradient(#007676 0 25%, #008080 0 50%) 0 0 / 4px 4px; display: flex; flex-direction: column; gap: 6px; }
.jk-panel { background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; box-shadow: inset -1px -1px #808080; }
.jk-titlebar { display: flex; align-items: center; gap: 6px; padding: 2px 4px; color: #fff; font-weight: bold; background: linear-gradient(90deg, #000080, #1084d0); }
.jk-titlebar.jk-rev { background: linear-gradient(90deg, #800000, #d04010); }
.jk-titlebar .jk-sp { flex: 1; }
.jk-face { width: 26px; height: 26px; object-fit: contain; flex: 0 0 auto; image-rendering: auto; }
.jk-face-big { width: 54px; height: 54px; }
.jk-dl { display: flex; align-items: center; gap: 8px; padding: 4px 6px; }
.jk-dl-text { flex: 1; min-width: 0; }
.jk-dl-name { font-weight: bold; }
.jk-dl-twist { color: #800000; font-size: 11px; }
.jk-dl-score { font: bold 13px "Courier New", monospace; white-space: nowrap; }
.jk-prog { margin: 0 6px 6px; height: 16px; padding: 2px; border: 1px solid; border-color: #808080 #fff #fff #808080; background: #fff; position: relative; }
.jk-prog-fill { height: 100%; width: 0; background: repeating-linear-gradient(90deg, #000080 0 8px, transparent 8px 10px); }
.jk-rack { display: flex; gap: 6px; align-items: stretch; }
.jk-rack-plugs, .jk-rack-clip { padding: 3px; display: flex; gap: 4px; flex-wrap: wrap; align-content: flex-start; min-height: 66px; }
.jk-rack-plugs { flex: 1; }
.jk-rack-label { font-size: 10px; color: #404040; width: 100%; line-height: 12px; }
.jk-slot { width: 58px; height: 52px; border: 1px dashed #808080; box-sizing: border-box; }
.jk-plug { width: 58px; height: 52px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; background: #c0c0c0; border: 1px solid; border-color: #fff #000 #000 #fff; cursor: pointer; position: relative; padding: 0; font: inherit; color: #000; }
.jk-plug-bar { width: 100%; height: 5px; background: var(--rar, #808080); }
.jk-plug svg { margin-top: 3px; }
.jk-plug-name { font-size: 9px; line-height: 10px; text-align: center; width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 1px 2px 0; box-sizing: border-box; }
.jk-plug.off { opacity: .45; filter: grayscale(1); }
.jk-plug.focus, .jk-clip.focus { outline: 2px solid #000080; outline-offset: 1px; }
.jk-plug.jk-pulse { background: #ffffa0; }
.jk-oc { position: absolute; top: 6px; right: 2px; font-size: 9px; font-weight: bold; color: #a00000; }
.jk-clip { width: 50px; height: 52px; box-sizing: border-box; padding: 2px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; background: #fffff0; border: 1px solid #808080; cursor: pointer; font: inherit; font-size: 9px; text-align: center; color: #000; line-height: 10px; overflow: hidden; }
.jk-clip.patch { background: #f0f0ff; }
.jk-calc { padding: 4px 6px; display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; align-items: center; }
.jk-hand-name { font-weight: bold; }
.jk-hand-name small { font-weight: normal; color: #404040; }
.jk-sum { display: flex; align-items: center; gap: 4px; grid-row: span 2; }
.jk-lcd { min-width: 52px; padding: 2px 6px; text-align: right; font: bold 18px "Courier New", monospace; background: #fff; border: 2px solid; border-color: #808080 #fff #fff #808080; box-shadow: inset 1px 1px #000; font-variant-numeric: tabular-nums; }
.jk-pts { color: #000080; }
.jk-x { color: #800000; }
.jk-times { font: bold 16px Tahoma, sans-serif; }
.jk-last { font-size: 11px; color: #404040; }
.jk-calc.jk-finale .jk-lcd { background: #ffffa0; }
.jk-lcd.tick { background: #f0f0f0; }
.jk-hand { display: flex; justify-content: center; gap: 4px; min-height: 88px; align-items: flex-end; padding-top: 12px; flex-wrap: nowrap; }
.jk-card { width: 52px; height: 74px; flex: 0 0 auto; box-sizing: border-box; position: relative; background: #fff; border: 1px solid #000; box-shadow: inset -1px -1px #c0c0c0, inset 1px 1px #fff, 1px 1px 0 rgba(0,0,0,.35); cursor: pointer; transition: transform .12s ease-out; color: #000; touch-action: manipulation; }
.jk-card.red { color: #c00000; }
.jk-card.sel { transform: translateY(-12px); outline: 2px solid #000080; outline-offset: 0; }
.jk-card .jk-r { position: absolute; top: 2px; left: 3px; font: bold 14px Tahoma, sans-serif; line-height: 14px; }
.jk-card .jk-s { position: absolute; top: 16px; left: 3px; font-size: 12px; line-height: 12px; }
.jk-card .jk-big { position: absolute; left: 0; right: 0; bottom: 8px; text-align: center; font-size: 26px; line-height: 26px; }
.jk-card .jk-court { position: absolute; right: 5px; bottom: 6px; }
.jk-card.down { background: #000080 repeating-conic-gradient(#000080 0 25%, #1084d0 0 50%) 0 0 / 4px 4px; box-shadow: inset 0 0 0 3px #fff, 1px 1px 0 rgba(0,0,0,.35); }
.jk-card.covered { opacity: .5; }
.jk-card.covered::after { content: ''; position: absolute; left: 3px; right: 3px; top: 32px; height: 9px; background: #000; }
.jk-tag { position: absolute; right: 2px; top: 2px; min-width: 12px; height: 12px; padding: 0 2px; font: bold 9px/12px Tahoma, sans-serif; color: #fff; background: var(--tag); border: 1px solid #000; box-sizing: border-box; text-align: center; }
.jk-card.m-hl .jk-r { background: #fff23a; }
.jk-card.m-bold .jk-r { text-shadow: 1px 0 currentColor; }
.jk-bonus { position: absolute; left: 3px; bottom: 2px; font-size: 9px; color: #006000; }
.jk-acts { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center; }
.jk-acts .jk-btn { min-height: 28px; }
.jk-acts .jk-main { min-width: 92px; font-weight: bold; }
.jk-deckcount { font-size: 11px; color: #fff; text-shadow: 1px 1px #000; }
.jk-left { color: #fff; text-shadow: 1px 1px #000; font-size: 12px; white-space: nowrap; }
.jk-left b { font-size: 14px; }
.jk-status { display: flex; gap: 4px; padding: 2px 3px; border-top: 1px solid #fff; }
.jk-status-text { flex: 1; min-height: 16px; padding: 1px 4px; border: 1px solid; border-color: #808080 #fff #fff #808080; font-size: 11px; line-height: 14px; overflow: hidden; }
.jk-status-text b { color: #000080; }
.jk-dialog { margin: 8px auto; max-width: 560px; width: calc(100% - 12px); box-sizing: border-box; }
.jk-dialog-body { padding: 8px 10px; }
.jk-logo { font: italic 900 30px "Arial Black", Tahoma, sans-serif; color: #000080; text-shadow: 2px 2px 0 #fff, 3px 3px 0 #808080; margin: 2px 0 4px; }
.jk-logo sup { font-size: 15px; color: #c00000; }
.jk-p { margin: 4px 0 8px; line-height: 1.35; }
.jk-row { display: flex; gap: 8px; align-items: center; margin: 6px 0; flex-wrap: wrap; }
.jk-row > label { min-width: 44px; }
.jk-list { border: 2px solid; border-color: #808080 #fff #fff #808080; background: #fff; max-height: 170px; overflow: auto; }
.jk-opt { display: flex; gap: 8px; padding: 3px 6px; cursor: pointer; width: 100%; text-align: left; background: none; border: 0; font: inherit; color: #000; box-sizing: border-box; }
.jk-opt b { min-width: 98px; }
.jk-opt span { color: #404040; }
.jk-opt.sel { background: #000080; color: #fff; }
.jk-opt.sel span { color: #fff; }
.jk-grades { display: flex; gap: 2px; flex-wrap: wrap; }
.jk-grade-text { font-size: 11px; color: #404040; margin-top: 2px; }
.jk-input { font: 12px "Courier New", monospace; padding: 2px 4px; border: 2px solid; border-color: #808080 #fff #fff #808080; width: 120px; text-transform: uppercase; }
.jk-btns { display: flex; gap: 6px; justify-content: flex-end; flex-wrap: wrap; margin-top: 8px; }
.jk-note { font-size: 11px; color: #404040; margin-top: 6px; }
.jk-week { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.jk-dlcard { display: flex; flex-direction: column; }
.jk-dlcard .jk-dialog-body { flex: 1; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 3px; padding: 6px; }
.jk-dlcard.done { opacity: .6; }
.jk-req { font: bold 16px "Courier New", monospace; }
.jk-sub { font-size: 11px; color: #404040; }
.jk-twist { font-size: 11px; color: #800000; min-height: 26px; }
.jk-perk { font-size: 11px; border-top: 1px solid #808080; padding-top: 3px; margin-top: 2px; }
.jk-dlcard .jk-btn { margin-top: 2px; }
.jk-pay { margin: 6px 0; border: 2px solid; border-color: #808080 #fff #fff #808080; background: #fff; padding: 4px 8px; font: 12px "Courier New", monospace; }
.jk-payrow { display: flex; justify-content: space-between; gap: 10px; }
.jk-payrow.total { border-top: 1px dashed #000; margin-top: 3px; padding-top: 3px; font-weight: bold; }
.jk-victim { display: flex; justify-content: center; margin: 4px 0; }
.jk-shop { display: flex; flex-direction: column; gap: 6px; }
.jk-shelf { display: flex; gap: 6px; flex-wrap: wrap; }
.jk-item { width: 150px; display: flex; flex-direction: column; gap: 3px; padding: 4px; box-sizing: border-box; background: #fff; border: 1px solid #808080; }
.jk-item-head { display: flex; gap: 5px; align-items: center; }
.jk-item-name { font-weight: bold; line-height: 13px; }
.jk-item-kind { font-size: 10px; color: var(--rar, #404040); }
.jk-item-text { font-size: 11px; line-height: 13px; color: #202020; flex: 1; }
.jk-item-dyn { font-size: 10px; color: #000080; }
.jk-item .jk-btn { align-self: flex-start; }
.jk-item.taken { opacity: .4; }
.jk-item .jk-card { cursor: default; }
.jk-levels { width: 100%; border-collapse: collapse; font-size: 11px; }
.jk-levels td { padding: 1px 4px; border-bottom: 1px solid #e0e0e0; }
.jk-levels td:nth-child(n+2) { text-align: right; font-variant-numeric: tabular-nums; }
.jk-help li { margin: 3px 0; }
.jk-help kbd { font: 11px "Courier New", monospace; padding: 0 3px; border: 1px solid #808080; background: #fff; }
.jk-over { position: absolute; inset: 0; background: rgba(0,0,0,.35); display: flex; align-items: flex-start; justify-content: center; z-index: 30; overflow: auto; }
.jk-end { text-align: center; }
.jk-end .jk-logo { font-size: 26px; }
.jk-float { position: absolute; z-index: 50; pointer-events: none; font: bold 15px Tahoma, sans-serif; text-shadow: 1px 1px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000; white-space: nowrap; }
.jk-bonk { position: absolute; z-index: 60; pointer-events: none; }
.jk-shook { animation: jk-shake .2s steps(4) 1; }
@keyframes jk-shake { 25% { transform: translate(-2px, 1px); } 75% { transform: translate(2px, -1px); } }
.jk-animating .jk-btn, .jk-animating .jk-card { pointer-events: none; }
@media (max-width: 560px) {
  .jk-card { width: 40px; height: 60px; }
  .jk-card .jk-r { font-size: 12px; left: 2px; }
  .jk-card .jk-s { top: 14px; left: 2px; font-size: 10px; }
  .jk-card .jk-big { font-size: 20px; bottom: 6px; }
  .jk-card .jk-court { right: 2px; bottom: 3px; }
  .jk-hand { gap: 2px; min-height: 74px; }
  .jk-week { grid-template-columns: 1fr; }
  .jk-dlcard .jk-dialog-body { flex-direction: row; flex-wrap: wrap; text-align: left; justify-content: flex-start; }
  .jk-face-big { width: 40px; height: 40px; }
  .jk-item { width: calc(50% - 3px); }
  .jk-rack { gap: 4px; }
  .jk-rack-plugs, .jk-rack-clip { flex-wrap: nowrap; gap: 3px; min-height: 0; padding: 2px; flex-direction: row; position: relative; padding-top: 13px; }
  .jk-rack-label { position: absolute; top: 1px; left: 3px; }
  .jk-plug, .jk-slot { width: 42px; height: 46px; flex: none; }
  .jk-plug-name { font-size: 8px; padding: 1px 1px 0; }
  .jk-clip, .jk-rack-clip .jk-slot { width: 38px !important; height: 46px; flex: none; }
  .jk-lcd { font-size: 16px; min-width: 44px; }
  .jk-opt b { min-width: 86px; }
}
@media (pointer: coarse), (max-width: 560px) { .jk-app .jk-btn { min-height: 32px; } }
`;
function jkEnsureCss() {
    if (typeof document === 'undefined' || document.getElementById('jokerz-css')) return;
    const s = document.createElement('style');
    s.id = 'jokerz-css';
    s.textContent = JK_CSS;
    document.head.appendChild(s);
}

// 8x8 (or 7x8) bitmaps from the data file, drawn as one svg
function jkPix(rows, ink, light, scale) {
    const w = rows[0].length, h = rows.length;
    let a = '', b = '';
    rows.forEach((row, y) => {
        for (let x = 0; x < w; x++) {
            if (row[x] === '#') a += `M${x} ${y}h1v1h-1z`;
            else if (row[x] === 'o') b += `M${x} ${y}h1v1h-1z`;
        }
    });
    return `<svg width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">`
        + (b ? `<path fill="${light}" d="${b}"/>` : '') + `<path fill="${ink}" d="${a}"/></svg>`;
}

// ===================================================================
// rendering
// ===================================================================
function jkCardHtml(g, c, opts) {
    opts = opts || {};
    if (c.down && !opts.reveal) return `<div class="jk-card down${opts.selected ? ' sel' : ''}" data-uid="${c.uid}" title="face down"></div>`;
    const suit = JKZ.SUITS[c.suit];
    const cls = ['jk-card'];
    if (suit.red) cls.push('red');
    if (c.mod) cls.push('m-' + c.mod);
    if (opts.selected) cls.push('sel');
    if (g && jkCovered(g, c)) cls.push('covered');
    const st = c.mod ? JKZ.STICKERS[c.mod] : null;
    const ink = suit.red ? '#c00000' : '#000000';
    const art = jkIsCourt(c) ? `<span class="jk-court">${jkPix(JKZ.COURT[c.rank], ink, '#f0d0a0', 3)}</span>` : `<span class="jk-big">${suit.glyph}</span>`;
    const title = jkCardTitle(c);
    return `<div class="${cls.join(' ')}" data-uid="${c.uid}" title="${escapeHtml(title)}">
        <span class="jk-r">${JKZ.RANK_LABEL[c.rank]}</span><span class="jk-s">${suit.glyph}</span>${art}
        ${st ? `<span class="jk-tag" style="--tag:${st.color}">${escapeHtml(st.name[0])}</span>` : ''}
        ${c.bonus ? `<span class="jk-bonus">+${c.bonus}</span>` : ''}
    </div>`;
}
function jkCardTitle(c) {
    const bits = [JKZ.RANK_NAME[c.rank] + ' of ' + JKZ.SUITS[c.suit].name, jkPtsOf(c) + ' pts'];
    if (c.mod) bits.push(JKZ.STICKERS[c.mod].name + ': ' + JKZ.STICKERS[c.mod].text);
    return bits.join(' · ');
}

function jkPluginText(g, p) {
    const def = p.def;
    let t = def.text;
    const dyn = def.desc ? def.desc(g, p) : '';
    if (dyn) t += ' (' + dyn + ')';
    if (p.oc) t += ` · overclocked x${+Math.pow(1.5, p.oc).toFixed(2)}`;
    return t;
}
function jkPluginHtml(g, p, i) {
    const def = p.def;
    const cls = ['jk-plug'];
    if (!jkPluginOn(g, p)) cls.push('off');
    if (g.focus === p.uid) cls.push('focus');
    return `<button class="${cls.join(' ')}" data-plug="${p.uid}" data-i="${i}" style="--rar:${JKZ.RARITY_COLOR[def.rarity]}" title="${escapeHtml(def.name + ': ' + jkPluginText(g, p))}">
        <span class="jk-plug-bar"></span>${jkPix(JKZ.ICONS[def.icon] || JKZ.ICONS.floppy, def.color, '#ffffff', 3)}
        <span class="jk-plug-name">${escapeHtml(def.name)}</span>${p.oc ? '<span class="jk-oc">oc</span>' : ''}
    </button>`;
}
function jkClipDef(c) { return c.kind === 'macro' ? JKZ.MACROS.find(m => m.id === c.id) : JKZ.PATCHES.find(m => m.id === c.id); }
function jkClipText(g, c) {
    const def = jkClipDef(c);
    if (!def) return '';
    if (c.kind === 'patch') {
        const v = jkHandValues(g, def.hand);
        return `${JKZ.HANDS[def.hand].name} to level ${v.level + 1} (+${JKZ.HANDS[def.hand].lp} pts +${JKZ.HANDS[def.hand].lx} x)`;
    }
    return def.text;
}
function jkClipHtml(g, c) {
    return `<button class="jk-clip ${c.kind}${g.focus === c.uid ? ' focus' : ''}" data-clip="${c.uid}" title="${escapeHtml(c.name + ': ' + jkClipText(g, c))}">
        ${jkPix(c.kind === 'patch' ? JKZ.ICONS.floppy : JKZ.ICONS.doc, c.kind === 'patch' ? '#000080' : '#806000', '#ffffff', 2)}
        <span>${escapeHtml(c.name)}</span></button>`;
}

function jkRender() {
    if (jkSuppressRender || !jkWinBody || !JG) return;
    const g = JG;
    const screens = {
        menu: jkRenderMenu, week: jkRenderWeek, play: jkRenderPlay, payday: jkRenderPayday,
        shop: jkRenderShop, bundle: jkRenderBundle, over: jkRenderOver, won: jkRenderWon, info: jkRenderInfo
    };
    const changed = jkLastScreen !== g.screen;
    jkLastScreen = g.screen;
    const moneyBefore = jkLastMoney;
    jkLastMoney = g.money;
    const app = `<div class="jk-app" tabindex="0">${(screens[g.screen] || jkRenderPlay)(g)}${jkHelpOpen ? jkRenderHelp() : ''}</div>`;
    const hadFocus = jkWinBody.contains(document.activeElement);
    jkWinBody.innerHTML = app;
    jkBind(g);
    if (hadFocus) { const r = jkWinBody.querySelector('.jk-app'); if (r) r.focus({ preventScroll: true }); }
    // money is the one number that changes on screens where nothing else
    // moved, so it says so itself. typeof, not != null: the menu has no money
    if (typeof moneyBefore === 'number' && typeof g.money === 'number' && g.money !== moneyBefore) {
        const el = jkWinBody.querySelector('.jk-money b');
        const d = g.money - moneyBefore;
        JKFX.pop(el, { scale: 1.3 });
        JKFX.floatOff(el, (d > 0 ? '+$' : '-$') + Math.abs(d), { color: d > 0 ? '#ffe040' : '#ff6060', up: 22 });
    }
    // arriving somewhere new is worth announcing; redrawing the table
    // you are already sitting at is not
    if (changed) JKFX.screenIn(jkWinBody.querySelector('.jk-table') || jkWinBody.querySelector('.jk-app'));
    if (g.screen === 'play') jkDealPending(g);
    // you made the deadline, so something heavy lands on their head
    if (changed && g.screen === 'payday') {
        setTimeout(() => {
            const face = jkWinBody && jkWinBody.querySelector('.jk-victim .jk-face');
            if (face) JKFX.bonk(face, JKZ.WIN_HEAD, () => jkSfx('bonk'));
        }, 260);
    }
}
let jkLastScreen = null;
let jkLastMoney = null;
let jkHelpOpen = false;

// the readout is the only part of the table a selection changes, so
// selecting a card updates that instead of rebuilding everything
function jkUpdateReadout(g) {
    if (!jkWinBody) return;
    const ev = g.selected.length ? jkEvaluate(g, g.selected) : null;
    const vals = ev ? jkHandValues(g, ev.key) : null;
    const nameEl = jkWinBody.querySelector('.jk-hand-name');
    const ptsEl = jkWinBody.querySelector('.jk-pts');
    const xEl = jkWinBody.querySelector('.jk-x');
    if (nameEl) {
        const was = nameEl.dataset.key || '';
        nameEl.innerHTML = ev ? escapeHtml(JKZ.HANDS[ev.key].name) + ` <small>lvl ${vals.level}</small>` : 'pick up to 5 cards';
        nameEl.dataset.key = ev ? ev.key : '';
        if (ev && was !== ev.key) JKFX.pop(nameEl, { scale: 1.12, duration: 220 });
    }
    // with nothing selected it reads zero, not whatever the last hand
    // happened to score: that is on the "last" line underneath
    if (ptsEl) JKFX.countTo(ptsEl, ev ? vals.pts : 0, { duration: 200 });
    if (xEl) JKFX.countTo(xEl, ev ? vals.mul : 0, { duration: 200 });
}

// cards drawn while the table was not on screen get their deal-in the
// moment it is
function jkDealPending(g) {
    if (!g.pendingDeal || !g.pendingDeal.length || !jkWinBody) return;
    const uids = g.pendingDeal;
    g.pendingDeal = null;
    const els = uids.map(u => jkWinBody.querySelector(`.jk-hand .jk-card[data-uid="${u}"]`)).filter(Boolean);
    JKFX.dealIn(els, jkWinBody.querySelector('.jk-deckcount'));
}

function jkSoundBtns() {
    return `<button class="jk-btn jk-sm" data-act="sfx" aria-pressed="${jkSfxOn() ? 'false' : 'true'}" title="sound effects (m)">${jkSfxOn() ? 'sfx on' : 'sfx off'}</button>
        <button class="jk-btn jk-sm" data-act="music" title="background music">${jkMusic.isOn() ? '♪ on' : '♪ off'}</button>
        <button class="jk-btn jk-sm" data-act="help" title="how to play (h)">?</button>`;
}
function jkTopBar(g) {
    const info = jkDeadlineInfo(g, g.slot);
    return `<div class="jk-bar">
        <span class="jk-chip">week <b>${g.week}/${JKZ.WEEKS}</b></span>
        <span class="jk-chip">${escapeHtml(info.kind)}</span>
        <span class="jk-chip jk-money">$<b>${g.money}</b></span>
        <span class="jk-sp"></span>
        ${jkSoundBtns()}
        <button class="jk-btn jk-sm" data-act="info" title="run details and poker hand levels">run</button>
    </div>`;
}
function jkStatusBar(g, text) {
    return `<div class="jk-status"><div class="jk-status-text" role="status">${text || ''}</div>${g && g.focus ? jkFocusBtns(g) : ''}</div>`;
}
function jkFocusBtns(g) {
    const p = g.plugins.find(x => x.uid === g.focus);
    if (p) return `<button class="jk-btn jk-sm" data-act="sellfocus">sell $${jkSellValue(p)}</button>`;
    const c = g.clip.find(x => x.uid === g.focus);
    if (c) return `<button class="jk-btn jk-sm jk-go" data-act="usefocus">use</button><button class="jk-btn jk-sm" data-act="sellfocus">sell $1</button>`;
    return '';
}
function jkFocusText(g) {
    const p = g.plugins.find(x => x.uid === g.focus);
    if (p) return `<b>${escapeHtml(p.def.name)}</b> · ${escapeHtml(JKZ.RARITY_NAME[p.def.rarity])} · ${escapeHtml(jkPluginText(g, p))}${jkPluginOn(g, p) ? '' : ' · unplugged right now'}`;
    const c = g.clip.find(x => x.uid === g.focus);
    if (c) return `<b>${escapeHtml(c.name)}</b> · ${c.kind} · ${escapeHtml(jkClipText(g, c))}`;
    return '';
}
function jkRack(g) {
    const slots = jkPluginSlots(g);
    const plugs = g.plugins.map((p, i) => jkPluginHtml(g, p, i)).join('');
    const empty = Math.max(0, slots - g.plugins.length);
    const clipSlots = jkClipSlots(g);
    return `<div class="jk-rack">
        <div class="jk-panel jk-rack-plugs"><span class="jk-rack-label">plug-ins ${g.plugins.length}/${slots}</span>${plugs}${'<span class="jk-slot"></span>'.repeat(empty)}</div>
        <div class="jk-panel jk-rack-clip"><span class="jk-rack-label">clipboard ${g.clip.length}/${clipSlots}</span>${g.clip.map(c => jkClipHtml(g, c)).join('')}${'<span class="jk-slot" style="width:46px"></span>'.repeat(Math.max(0, clipSlots - g.clip.length))}</div>
    </div>`;
}

// ---------- new job: desk and grade ----------
function jkRenderMenu(g) {
    const best = jkBest();
    const desk = g.pickDesk || 'temp';
    const grade = g.pickGrade || 1;
    const gr = JKZ.GRADES[grade - 1];
    const bestLine = Object.keys(best).filter(k => k[0] === 'g').length
        ? 'best so far: ' + JKZ.GRADES.filter(x => best['g' + x.id]).map(x => `${x.name} week ${Math.min(best['g' + x.id], JKZ.WEEKS + 1) > JKZ.WEEKS ? 'done' : best['g' + x.id]}`).join(', ')
        : 'no runs yet. the coffee machine is broken too.';
    return `<div class="jk-bar"><span class="jk-chip">new job</span><span class="jk-sp"></span>${jkSoundBtns()}</div>
    <div class="jk-table">
    <div class="jk-panel jk-dialog">
        <div class="jk-titlebar"><span>jokerz 98 setup</span></div>
        <div class="jk-dialog-body">
            <div class="jk-logo">jokerz <sup>98</sup></div>
            <p class="jk-p">eight weeks at the office. each week ends in three deadlines: submit poker hands until your points reach the target. between deadlines, buy plug-ins that bend the rules.</p>
            <div class="jk-row"><label>desk</label></div>
            <div class="jk-list" role="listbox" aria-label="desk">${JKZ.DESKS.map(d => `
                <button class="jk-opt${d.id === desk ? ' sel' : ''}" data-desk="${d.id}" role="option" aria-selected="${d.id === desk}"><b>${escapeHtml(d.name)}</b><span>${escapeHtml(d.text)}</span></button>`).join('')}
            </div>
            <div class="jk-row"><label>grade</label><div class="jk-grades">${JKZ.GRADES.map(x => `
                <button class="jk-btn jk-sm" data-grade="${x.id}" aria-pressed="${x.id === grade}">${escapeHtml(x.name)}</button>`).join('')}</div></div>
            <div class="jk-grade-text">${escapeHtml(gr.name)}: ${escapeHtml(gr.text)}${grade > 1 ? ', plus everything below it' : ''}</div>
            <div class="jk-row"><label for="jk-seed">seed</label><input class="jk-input" id="jk-seed" placeholder="random" spellcheck="false" autocomplete="off" maxlength="12"></div>
            <div class="jk-btns">
                <button class="jk-btn" data-act="help">how to play</button>
                ${jkHasSave() ? '<button class="jk-btn" data-act="continue">continue</button>' : ''}
                <button class="jk-btn jk-go" data-act="start">start</button>
            </div>
            <div class="jk-note">${escapeHtml(bestLine)}</div>
        </div>
    </div></div>`;
}

// ---------- the week: three deadlines ----------
function jkRenderWeek(g) {
    const cards = [0, 1, 2].map(i => {
        const info = jkDeadlineInfo(g, i);
        const done = i < g.slot, now = i === g.slot;
        return `<div class="jk-panel jk-dlcard${done ? ' done' : ''}">
            <div class="jk-titlebar${i === 2 ? ' jk-rev' : ''}"><span>${escapeHtml(info.kind)}</span><span class="jk-sp"></span><span>${done ? 'done' : now ? 'next' : ''}</span></div>
            <div class="jk-dialog-body">
                ${jkFaceHtml(g, i, { size: 'big' })}
                <div><div class="jk-dl-name">${escapeHtml(info.name)}</div>
                <div class="jk-req">${jkNum(info.req)}</div><div class="jk-sub">points needed · pays $${info.pay}</div></div>
                ${i === 2 ? `<div class="jk-twist">${escapeHtml(info.text)}</div>` : info.perk ? `<div class="jk-perk">call in sick for: <b>${escapeHtml(info.perk.name)}</b><br>${escapeHtml(info.perk.text)}</div>` : ''}
                ${now ? `<button class="jk-btn jk-go" data-act="select">start ${escapeHtml(info.kind)}</button>
                    ${i < 2 ? '<button class="jk-btn jk-sm" data-act="skip">call in sick</button>' : ''}` : ''}
            </div>
        </div>`;
    }).join('');
    const perks = g.perks.length ? `<div class="jk-panel jk-dialog-body">waiting for you: ${g.perks.map(id => escapeHtml(JKZ.PERKS.find(p => p.id === id).name)).join(', ')}</div>` : '';
    return `${jkTopBar(g)}<div class="jk-table">${jkRack(g)}<div class="jk-week">${cards}</div>${perks}</div>
        ${jkStatusBar(g, g.focus ? jkFocusText(g) : 'start the deadline, or call in sick to skip it for the perk. the review cannot be skipped.')}`;
}

// ---------- the table ----------
function jkRenderPlay(g) {
    const info = jkDeadlineInfo(g, g.slot);
    const ev = g.selected.length ? jkEvaluate(g, g.selected) : null;
    const vals = ev ? jkHandValues(g, ev.key) : null;
    const last = g.lastScore;
    const review = g.slot === 2;
    let twist = review ? (g.reviewOff ? 'blocked by the firewall' : info.text) : '';
    if (review && !g.reviewOff && g.reviewId === 'legal') twist = JKZ.SUITS[g.reviewSuit].name + ' are redacted: they score nothing';
    return `${jkTopBar(g)}
    <div class="jk-table">
        <div class="jk-panel">
            <div class="jk-dl jk-dlbar">
                ${jkFaceHtml(g, g.slot)}
                <div class="jk-dl-text"><div class="jk-dl-name">${escapeHtml(info.name)}</div>${twist ? `<div class="jk-dl-twist">${escapeHtml(twist)}</div>` : ''}</div>
                <span class="jk-dl-score">${jkNum(g.score)} / ${jkNum(g.required)}</span>
            </div>
            <div class="jk-prog"><div class="jk-prog-fill" style="width:${Math.min(100, (g.score / g.required) * 100)}%"></div></div>
        </div>
        ${jkRack(g)}
        <div class="jk-panel jk-calc">
            <div class="jk-hand-name" data-key="${ev ? ev.key : ''}">${ev ? escapeHtml(JKZ.HANDS[ev.key].name) + ` <small>lvl ${vals.level}</small>` : 'pick up to 5 cards'}</div>
            <div class="jk-sum"><span class="jk-lcd jk-pts">${ev ? vals.pts : 0}</span><span class="jk-times">×</span><span class="jk-lcd jk-x">${ev ? vals.mul : 0}</span></div>
            <div class="jk-last">${last ? `last: ${escapeHtml(JKZ.HANDS[last.key].name)} for ${jkNum(last.total)}` : 'pts × x = points'}</div>
        </div>
        <div class="jk-hand">${g.hand.map(c => jkCardHtml(g, c, { selected: g.selected.includes(c) })).join('')}</div>
        <div class="jk-acts">
            <button class="jk-btn jk-main jk-go" data-act="play" title="submit the selected cards (enter)">submit</button>
            <span class="jk-left">submits <b>${g.submits}</b> · shreds <b>${g.shreds}</b></span>
            <button class="jk-btn jk-main" data-act="shred" title="shred the selected cards and draw new ones (d)">shred</button>
        </div>
        <div class="jk-acts">
            <button class="jk-btn jk-sm" data-act="sort-rank" aria-pressed="${g.sortMode !== 'suit'}" title="sort by rank (r)">rank</button>
            <button class="jk-btn jk-sm" data-act="sort-suit" aria-pressed="${g.sortMode === 'suit'}" title="sort by suit (s)">suit</button>
            <span class="jk-deckcount">deck ${g.drawPile.length}/${g.deck.length}</span>
        </div>
    </div>
    ${jkStatusBar(g, g.focus ? jkFocusText(g) : jkPlayHint(g))}`;
}
function jkPlayHint(g) {
    if (g.lastScore && g.lastScore.log.length > 1) {
        return g.lastScore.log.slice(1).map(l => `${escapeHtml(String(l.t))} ${escapeHtml(String(l.v))}`).join(' · ');
    }
    return 'pick cards, then submit. tap a plug-in or clipboard item to read it.';
}

// ---------- payday ----------
function jkRenderPayday(g) {
    const rows = g.payRows || [];
    const total = rows.reduce((s, r) => s + r[1], 0);
    const info = jkDeadlineInfo(g, g.slot);
    return `${jkTopBar(g)}<div class="jk-table">
        <div class="jk-panel jk-dialog">
            <div class="jk-titlebar"><span>payslip</span></div>
            <div class="jk-dialog-body jk-end">
                <div class="jk-victim">${jkFaceHtml(g, g.slot, { size: 'big' })}</div>
                <div><b>${escapeHtml(info.name)}</b> is satisfied. for now.</div>
                <div class="jk-pay">${rows.map(([l, v]) => `<div class="jk-payrow"><span>${escapeHtml(l)}</span><span>$${v}</span></div>`).join('') || '<div class="jk-payrow"><span>nothing this time</span><span>$0</span></div>'}
                    <div class="jk-payrow total"><span>total</span><span>$${total}</span></div></div>
                <button class="jk-btn jk-go" data-act="cashout">collect $${total}</button>
            </div>
        </div></div>${jkStatusBar(g, '')}`;
}

// ---------- the catalogue ----------
function jkItemHtml(g, it, attrs, btn) {
    let head = '', text = '', kind = '', dyn = '', style = '';
    if (it.type === 'plugin') {
        const def = JKZ.PLUGINS_BY_ID[it.id];
        head = jkPix(JKZ.ICONS[def.icon] || JKZ.ICONS.floppy, def.color, '#ffffff', 3);
        kind = JKZ.RARITY_NAME[def.rarity] + ' plug-in';
        style = `--rar:${JKZ.RARITY_COLOR[def.rarity]}`;
        text = def.text;
        if (def.desc) dyn = def.desc(g, { def, counter: def.counter || 0, extra: 0 });
    } else if (it.type === 'macro' || it.type === 'patch') {
        const c = { kind: it.type, id: it.id };
        const def = jkClipDef(c);
        head = jkPix(it.type === 'patch' ? JKZ.ICONS.floppy : JKZ.ICONS.doc, it.type === 'patch' ? '#000080' : '#806000', '#ffffff', 3);
        kind = it.type;
        text = jkClipText(g, c);
        it = { ...it, name: def.name };
    } else if (it.type === 'bundle') {
        const def = JKZ.BUNDLES.find(b => b.id === it.id);
        head = jkPix(JKZ.ICONS.box, '#806000', '#ffffff', 3);
        kind = 'bundle';
        text = `${def.size} ${def.kind === 'card' ? 'playing card' : def.kind === 'plugin' ? 'plug-in' : def.kind}s inside, keep ${def.pick}`;
    } else if (it.type === 'hw') {
        const def = JKZ.HARDWARE.find(h => h.id === it.id);
        head = jkPix(JKZ.ICONS.cpu, '#404040', '#ffffff', 3);
        kind = 'hardware, for good';
        text = def.text;
    } else if (it.type === 'card') {
        head = jkCardHtml(g, it.card, { reveal: true });
        kind = 'playing card';
        text = 'goes into your deck' + (it.card.mod ? `. ${JKZ.STICKERS[it.card.mod].name}: ${JKZ.STICKERS[it.card.mod].text}` : '');
    }
    const name = it.type === 'card' ? jkCardLabel(it.card) : jkItemName(it);
    return `<div class="jk-item" ${attrs} style="${style}">
        <div class="jk-item-head">${head}<div><div class="jk-item-name">${escapeHtml(name)}</div><div class="jk-item-kind">${escapeHtml(kind)}</div></div></div>
        <div class="jk-item-text">${escapeHtml(text)}</div>${dyn ? `<div class="jk-item-dyn">${escapeHtml(dyn)}</div>` : ''}
        ${btn}
    </div>`;
}
function jkRenderShop(g) {
    if (!g.shop) jkOpenShop(g);
    const s = g.shop;
    const shelf = (list, label) => s[list].length ? `<div class="jk-panel"><div class="jk-titlebar"><span>${label}</span></div><div class="jk-dialog-body jk-shelf">${s[list].map((it, i) =>
        jkItemHtml(g, it, `data-buy="${list}" data-i="${i}"`, `<button class="jk-btn jk-sm jk-buy">${jkPriceOf(g, it) ? 'buy $' + jkPriceOf(g, it) : 'take, free'}</button>`)).join('')}</div></div>` : '';
    return `${jkTopBar(g)}<div class="jk-table">
        ${jkRack(g)}
        <div class="jk-shop">
            <div class="jk-panel jk-dl"><b>software catalogue</b><span class="jk-sp" style="flex:1"></span>
                <button class="jk-btn jk-sm" data-act="reroll">restock $${jkRestockCost(g)}</button>
                <button class="jk-btn jk-go" data-act="leave">next deadline</button></div>
            ${shelf('items', 'on the shelf')}
            ${shelf('bundles', 'bundles')}
            ${shelf('hw', 'hardware')}
        </div></div>${jkStatusBar(g, g.focus ? jkFocusText(g) : 'buy what helps. tap a plug-in you own to sell it.')}`;
}

// ---------- a bundle, opened ----------
function jkRenderBundle(g) {
    const b = g.bundle;
    const def = JKZ.BUNDLES.find(x => x.id === b.id);
    return `${jkTopBar(g)}<div class="jk-table">
        ${jkRack(g)}
        <div class="jk-panel">
            <div class="jk-titlebar"><span>${escapeHtml(def.name)}</span><span class="jk-sp"></span><span>keep ${b.picks} more</span></div>
            <div class="jk-dialog-body jk-shelf">${b.cards.map((it, i) => b.taken.includes(i)
                ? `<div class="jk-item taken"><div class="jk-item-text">taken</div></div>`
                : jkItemHtml(g, it, `data-take="${i}"`, '<button class="jk-btn jk-sm jk-buy">take</button>')).join('')}</div>
            <div class="jk-btns" style="padding:0 8px 6px"><button class="jk-btn" data-act="skippack">done</button></div>
        </div>
        ${g.hand.length ? `<div class="jk-hand">${g.hand.map(c => jkCardHtml(g, c, { selected: g.selected.includes(c), reveal: true })).join('')}</div>` : ''}
    </div>${jkStatusBar(g, def.kind === 'macro' ? 'macros that work on cards use the ones you select below' : '')}`;
}

// ---------- run details ----------
function jkLevelsHtml(g) {
    return `<table class="jk-levels"><tbody>${JKZ.HAND_ORDER.map(k => {
        const v = jkHandValues(g, k);
        const n = g.handPlays[k] || 0;
        if (JKZ.HIDDEN_HANDS.includes(k) && !n) return '';
        return `<tr><td>${escapeHtml(JKZ.HANDS[k].name)}</td><td>lvl ${v.level}</td><td>${v.pts} × ${v.mul}</td><td>${n}×</td></tr>`;
    }).join('')}</tbody></table>`;
}
function jkRenderInfo(g) {
    const s = g.stats;
    const row = (k, v) => `<div class="jk-payrow"><span>${k}</span><span>${v}</span></div>`;
    return `${jkTopBar(g)}<div class="jk-table"><div class="jk-panel jk-dialog">
        <div class="jk-titlebar"><span>run details</span></div>
        <div class="jk-dialog-body">
            <div class="jk-pay">
                ${row('seed', escapeHtml(g.seed))}
                ${row('desk', escapeHtml(JKZ.DESKS.find(d => d.id === g.deskId).name))}
                ${row('grade', escapeHtml(JKZ.GRADES[g.grade - 1].name))}
                ${row('hands submitted', s.submitted)}
                ${row('best hand', jkNum(s.bestHand))}
                ${row('macros used', s.macrosUsed)}
                ${row('patches used', s.patchesUsed)}
                ${row('deadlines skipped', s.skipped)}
                ${row('deck', g.deck.length + ' cards')}
                ${row('hardware', g.hw.length ? g.hw.map(id => escapeHtml(JKZ.HARDWARE.find(h => h.id === id).name)).join(', ') : 'none')}
            </div>
            ${jkLevelsHtml(g)}
            <div class="jk-btns"><button class="jk-btn" data-act="abandon">quit this job</button><button class="jk-btn jk-go" data-act="back">back</button></div>
        </div></div></div>${jkStatusBar(g, '')}`;
}

function jkRenderHelp() {
    return `<div class="jk-over" data-act="help-close"><div class="jk-panel jk-dialog" data-stop="1">
        <div class="jk-titlebar"><span>how to play</span><span class="jk-sp"></span><button class="jk-btn jk-sm" data-act="help">×</button></div>
        <div class="jk-dialog-body jk-help"><ol>
            <li>pick up to five cards and <b>submit</b> them. they score as a poker hand: <b>pts × x</b>.</li>
            <li>the cards' own values add to the pts. reach the deadline's target before the submits run out.</li>
            <li><b>shred</b> swaps the cards you picked for new ones. you get a few per deadline.</li>
            <li>after each deadline you get paid. spend it in the catalogue: <b>plug-ins</b> bend the scoring, <b>macros</b> edit cards, <b>patches</b> level up one poker hand.</li>
            <li>every third deadline is a review with a twist. get through week 8 to keep the job.</li>
            <li>money you keep earns savings interest. calling in sick skips a memo or report for a perk.</li>
        </ol>
        <p class="jk-p">keys: <kbd>1</kbd>–<kbd>9</kbd> pick cards, <kbd>enter</kbd> submit, <kbd>d</kbd> shred, <kbd>r</kbd>/<kbd>s</kbd> sort, <kbd>m</kbd> sound, <kbd>h</kbd> this help, <kbd>esc</kbd> close.</p>
        <div class="jk-btns"><button class="jk-btn jk-go" data-act="help">got it</button></div></div>
    </div></div>`;
}

function jkRenderOver(g) {
    const info = jkDeadlineInfo(g, g.slot);
    return `${jkTopBar(g)}<div class="jk-table"><div class="jk-panel jk-dialog">
        <div class="jk-titlebar jk-rev"><span>jokerz 98</span></div>
        <div class="jk-dialog-body jk-end">
            <div class="jk-logo">you're fired</div>
            <p class="jk-p">${escapeHtml(info.name)} wanted ${jkNum(g.required)} points by the end of week ${g.week}. you had ${jkNum(g.score)}.</p>
            <p class="jk-sub">best hand ${jkNum(g.stats.bestHand)} · ${g.stats.submitted} hands submitted · seed ${escapeHtml(g.seed)}</p>
            <div class="jk-btns" style="justify-content:center"><button class="jk-btn jk-go" data-act="menu">find a new job</button></div>
        </div></div></div>${jkStatusBar(g, '')}`;
}
function jkRenderWon(g) {
    return `${jkTopBar(g)}<div class="jk-table"><div class="jk-panel jk-dialog">
        <div class="jk-titlebar"><span>jokerz 98</span></div>
        <div class="jk-dialog-body jk-end">
            <div class="jk-logo">you're hired</div>
            <p class="jk-p">eight weeks at the ${escapeHtml(JKZ.DESKS.find(d => d.id === g.deskId).name)} as ${escapeHtml(JKZ.GRADES[g.grade - 1].name)}. they made it permanent.</p>
            <p class="jk-sub">best hand ${jkNum(g.stats.bestHand)} · ${g.stats.submitted} hands submitted · seed ${escapeHtml(g.seed)}</p>
            <div class="jk-btns" style="justify-content:center"><button class="jk-btn jk-go" data-act="endless">work overtime</button><button class="jk-btn" data-act="menu">new job</button></div>
        </div></div></div>${jkStatusBar(g, '')}`;
}

function jkNum(n) {
    if (n < 1000) return String(Math.floor(n));
    if (n < 1e6) return (n / 1000).toFixed(n < 1e4 ? 2 : 1).replace(/\.?0+$/, '') + 'k';
    if (n < 1e9) return (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'm';
    if (n < 1e12) return (n / 1e9).toFixed(2) + 'b';
    return n.toExponential(2);
}
function jkStatus(text) {
    const el = jkWinBody && jkWinBody.querySelector('.jk-status-text');
    if (el) { el.textContent = text; JKFX.pop(el, { scale: 1.03, duration: 200 }); }
}

// ===================================================================
// input
// ===================================================================
function jkBind(g) {
    const b = jkWinBody;
    const on = (sel, fn) => b.querySelectorAll(sel).forEach(el => el.onclick = e => { e.stopPropagation(); fn(el, e); });

    // every button on the table acknowledges the click
    on('[data-act]', el => { JKFX.press(el); jkAction(el.dataset.act, el); });
    on('[data-stop]', () => { });
    on('[data-desk]', el => { g.pickDesk = el.dataset.desk; jkSfx('select'); jkRender(); });
    on('[data-grade]', el => { g.pickGrade = +el.dataset.grade; jkSfx('select'); jkRender(); });

    // picking a card touches that card and the readout, nothing else:
    // the element survives the click, so its lift actually animates
    on('.jk-hand .jk-card', el => {
        if (jkAnimating) return;
        const c = g.hand.find(x => x.uid === el.dataset.uid);
        if (!c) return;
        const i = g.selected.indexOf(c);
        let picked;
        if (i >= 0) { g.selected.splice(i, 1); jkSfx('deselect'); picked = false; }
        else if (g.selected.length < 5) { g.selected.push(c); jkSfx('select'); picked = true; }
        else { jkSfx('error'); JKFX.refuse(el); return; }
        // keep the selection in the order shown on the table
        g.selected.sort((a, x) => g.hand.indexOf(a) - g.hand.indexOf(x));
        el.classList.toggle('sel', picked);
        JKFX.selectCard(el, picked);
        if (g.screen === 'play') jkUpdateReadout(g);
    });

    // plug-ins and the clipboard: tap to read, then sell or use from the status bar
    on('[data-plug]', el => { g.focus = g.focus === el.dataset.plug ? null : el.dataset.plug; jkSfx('select'); jkRender(); });
    on('[data-clip]', el => { g.focus = g.focus === el.dataset.clip ? null : el.dataset.clip; jkSfx('select'); jkRender(); });
    on('[data-buy] .jk-buy', el => { const it = el.closest('[data-buy]'); jkBuy(it.dataset.buy, +it.dataset.i); });
    on('[data-take] .jk-buy', el => jkBundleTake(+el.closest('[data-take]').dataset.take));

    const root = b.querySelector('.jk-app');
    if (root) root.onkeydown = jkKey;
}
function jkKey(e) {
    const g = JG;
    if (!g || e.target.closest && e.target.closest('input')) return;
    const k = e.key.toLowerCase();
    // the desktop closes the top window on esc and opens its shortcuts on
    // ?, so a key the game uses stops here
    const eat = () => { e.preventDefault(); e.stopPropagation(); };
    if (jkHelpOpen) { if (k === 'escape' || k === 'h' || k === '?') { eat(); jkAction('help'); } return; }
    if (k === 'h' || k === '?') { eat(); jkAction('help'); return; }
    if (k === 'm') { jkAction('sfx'); return; }
    if (g.screen === 'play' || g.screen === 'bundle') {
        if (k >= '1' && k <= '9') {
            const el = jkWinBody.querySelectorAll('.jk-hand .jk-card')[+k - 1];
            if (el) { e.preventDefault(); el.click(); }
            return;
        }
    }
    if (e.target.closest && e.target.closest('button') && (k === 'enter' || k === ' ')) return;
    if (g.screen === 'play') {
        if (k === 'enter') { e.preventDefault(); jkAction('play'); }
        else if (k === 'd' || k === 'delete' || k === 'backspace') { e.preventDefault(); jkAction('shred'); }
        else if (k === 'r') jkAction('sort-rank');
        else if (k === 's') jkAction('sort-suit');
        else if (k === 'escape' && g.selected.length) { eat(); g.selected = []; jkRender(); }
    } else if (k === 'enter') {
        const go = jkWinBody.querySelector('.jk-table .jk-go');
        if (go) { e.preventDefault(); go.click(); }
    }
}

// submits for real (jkSubmit), then plays back the already-decided
// result before handing over to jkRender: the animation cannot change it
async function jkPlayHandUI() {
    if (jkAnimating) return;
    const g = JG;
    const err = jkCanSubmit(g);
    if (err) { jkStatus(err); jkSfx('error'); return; }
    jkAnimating = true;
    jkSfx('submit');
    jkSuppressRender = true;
    const ctx = jkSubmit();
    jkSuppressRender = false;
    await jkAnimateScoring(g.lastScore || ctx);
    if (g.screen === 'payday') jkSfx('met');
    else if (g.screen === 'over') jkSfx('fired');
    jkSave();
    jkAnimating = false;
    jkRender();
}

function jkAction(act, el) {
    const g = JG;
    if (!g) return;
    switch (act) {
        case 'start': {
            const seedEl = jkWinBody && jkWinBody.querySelector('#jk-seed');
            const seed = seedEl && seedEl.value.trim() ? seedEl.value.trim() : null;
            jkNewRun(g.pickDesk || 'temp', g.pickGrade || 1, seed);
            jkSfx('newrun');
            jkMusic.start();
            jkSave();
            jkRender();
            break;
        }
        case 'continue': if (jkLoad()) { jkSave(); jkSfx('newrun'); jkMusic.start(); jkRender(); } break;
        case 'select': jkMusic.start(); jkStartDeadline(); break;
        case 'skip': jkSkipDeadline(); break;
        case 'play': jkPlayHandUI(); break;
        case 'shred': jkShredUI(); break;
        case 'sort-rank': g.sortMode = 'rank'; jkSortHand(g); jkRender(); break;
        case 'sort-suit': g.sortMode = 'suit'; jkSortHand(g); jkRender(); break;
        case 'cashout': jkSfx('money'); jkPayday(); break;
        case 'reroll': jkRestock(); break;
        case 'leave': jkLeaveShop(); break;
        case 'skippack': jkSfx('shred'); jkBundleClose(); break;
        case 'sellfocus': if (!jkSellPlugin(g.focus)) jkSellClip(g.focus); break;
        case 'usefocus': { const id = g.focus; g.focus = null; if (!jkUseClip(id)) g.focus = id; break; }
        case 'info': g.prevScreen = g.screen; g.screen = 'info'; jkRender(); break;
        case 'back': g.screen = g.prevScreen || 'week'; jkRender(); break;
        case 'abandon':
        case 'menu': jkMusic.stop(); jkSaveClear(); JG = { screen: 'menu', pickDesk: g.deskId || g.pickDesk || 'temp', pickGrade: g.grade || g.pickGrade || 1 }; jkRender(); break;
        case 'endless': g.over = false; g.week++; g.slot = 0; jkRollWeek(g); g.screen = 'week'; jkSave(); jkRender(); break;
        case 'music': jkMusic.toggle(); jkSfx('select'); jkRender(); break;
        case 'sfx': jkSfxToggle(); jkSfx('select'); jkRender(); break;
        case 'help': jkHelpOpen = !jkHelpOpen; jkRender(); break;
        case 'help-close': jkHelpOpen = false; jkRender(); break;
    }
}

// ===================================================================
// sound: every cue and the background loop are synthesized with web
// audio, no files. obeys the site's mute and its own sfx switch.
// ===================================================================
const JK_SFX_KEY = 'jokerz98-sfx';
const JK_MUSIC_KEY = 'jokerz98-music';
function jkPref(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function jkSetPref(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
function jkSfxOn() { return jkPref(JK_SFX_KEY) !== 'off'; }
function jkSfxToggle() { jkSetPref(JK_SFX_KEY, jkSfxOn() ? 'off' : 'on'); }
let jkActx = null;
function jkAudioCtx() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!jkActx) jkActx = new AC();
    if (jkActx.state === 'suspended') jkActx.resume().catch(() => { });
    return jkActx;
}
function jkSoundOn() {
    if (!jkWinBody) return false;
    return typeof soundEnabled === 'undefined' ? true : soundEnabled;
}
function jkTone(freq, dur, opts) {
    if (!jkSoundOn() || !jkSfxOn()) return;
    const ctx = jkAudioCtx();
    if (!ctx) return;
    opts = opts || {};
    try {
        const t0 = ctx.currentTime + (opts.delay || 0);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = opts.type || 'square';
        osc.frequency.setValueAtTime(Math.max(1, freq), t0);
        if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slideTo), t0 + dur);
        const peak = opts.gain !== undefined ? opts.gain : 0.08;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.015, dur / 3));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
    } catch (e) { /* audio can fail quietly on locked-down browsers */ }
}
function jkNoise(dur, opts) {
    if (!jkSoundOn() || !jkSfxOn()) return;
    const ctx = jkAudioCtx();
    if (!ctx) return;
    opts = opts || {};
    try {
        const t0 = ctx.currentTime + (opts.delay || 0);
        const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, n, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = opts.band ? 'bandpass' : 'lowpass';
        filter.frequency.setValueAtTime(opts.from || 4000, t0);
        if (opts.to) filter.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(opts.gain || 0.1, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
        src.start(t0);
    } catch (e) { }
}
// office noises: keyboard clicks, a printer, a cash drawer, a shredder
function jkSfx(name, opts) {
    opts = opts || {};
    switch (name) {
        case 'select': jkNoise(0.025, { from: 5000, gain: 0.08, band: true }); jkTone(1200, 0.03, { type: 'square', gain: 0.03 }); break;
        case 'deselect': jkNoise(0.025, { from: 3000, gain: 0.07, band: true }); break;
        case 'cardtick': jkTone(520 + Math.min(8, opts.pitch || 0) * 40, 0.06, { type: 'square', gain: 0.05 }); break;
        case 'pts': jkTone(760 + Math.random() * 40, 0.045, { type: 'square', gain: 0.05 }); break;
        case 'mul': jkTone(330, 0.08, { type: 'triangle', gain: 0.08, slideTo: 440 }); break;
        case 'xmul': jkTone(262, 0.1, { type: 'square', gain: 0.06 }); jkTone(523, 0.12, { type: 'square', gain: 0.05, delay: 0.05 }); break;
        case 'money': jkTone(1318, 0.05, { type: 'square', gain: 0.06 }); jkTone(1760, 0.09, { type: 'square', gain: 0.06, delay: 0.05 }); break;
        case 'plug': jkTone(880, 0.05, { type: 'sine', gain: 0.06 }); break;
        case 'total': jkTone(392, 0.1, { type: 'square', gain: 0.07 }); jkTone(587, 0.18, { type: 'square', gain: 0.07, delay: 0.08 }); break;
        case 'submit': jkNoise(0.22, { from: 1800, to: 600, gain: 0.07, band: true }); break;
        case 'shred': jkNoise(0.28, { from: 900, to: 200, gain: 0.1 }); jkTone(70, 0.25, { type: 'sawtooth', gain: 0.03 }); break;
        case 'buy': jkTone(988, 0.05, { type: 'square', gain: 0.06 }); jkTone(1318, 0.08, { type: 'square', gain: 0.06, delay: 0.05 }); break;
        case 'sell': jkTone(1318, 0.05, { type: 'triangle', gain: 0.06 }); jkTone(988, 0.08, { type: 'triangle', gain: 0.05, delay: 0.05 }); break;
        case 'restock': jkNoise(0.15, { from: 2400, gain: 0.06, band: true }); jkTone(660, 0.05, { type: 'square', gain: 0.04, delay: 0.06 }); break;
        case 'open': jkTone(523, 0.06, { type: 'triangle', gain: 0.06 }); jkTone(659, 0.06, { type: 'triangle', gain: 0.06, delay: 0.06 }); jkTone(784, 0.09, { type: 'triangle', gain: 0.06, delay: 0.12 }); break;
        case 'take': jkTone(784, 0.07, { type: 'triangle', gain: 0.06 }); break;
        case 'use': jkTone(660, 0.05, { type: 'sine', gain: 0.06 }); jkTone(990, 0.08, { type: 'sine', gain: 0.05, delay: 0.05 }); break;
        case 'start': jkTone(440, 0.08, { type: 'triangle', gain: 0.06 }); jkTone(330, 0.14, { type: 'triangle', gain: 0.06, delay: 0.07 }); break;
        case 'bonk': jkTone(90, 0.18, { type: 'sine', gain: 0.12, slideTo: 55 }); jkNoise(0.09, { from: 1400, to: 180, gain: 0.09 }); break;
        case 'newrun': jkTone(523, 0.07, { type: 'square', gain: 0.05 }); jkTone(659, 0.07, { type: 'square', gain: 0.05, delay: 0.07 }); jkTone(1046, 0.14, { type: 'square', gain: 0.05, delay: 0.14 }); break;
        case 'met': jkTone(523, 0.09, { type: 'square', gain: 0.07 }); jkTone(784, 0.09, { type: 'square', gain: 0.07, delay: 0.08 }); jkTone(1046, 0.2, { type: 'square', gain: 0.07, delay: 0.16 }); break;
        case 'fired': jkTone(440, 0.2, { type: 'sawtooth', gain: 0.07, slideTo: 220 }); jkTone(220, 0.35, { type: 'sawtooth', gain: 0.07, delay: 0.18, slideTo: 98 }); break;
        case 'error': jkTone(200, 0.1, { type: 'square', gain: 0.06 }); jkTone(150, 0.12, { type: 'square', gain: 0.05, delay: 0.06 }); break;
    }
}

// a short office-radio loop, scheduled with a lookahead timer so a
// stalled tab cannot make it drift or stack notes
const jkMusic = (() => {
    let playing = false, timer = null, nextTime = 0, step = 0;
    const bpm = 104, stepDur = 60 / bpm / 2;
    const bass = [98, 0, 98, 147, 0, 98, 0, 147, 87, 0, 87, 131, 0, 87, 110, 0];
    const lead = [0, 392, 0, 0, 440, 0, 494, 0, 0, 349, 0, 0, 392, 0, 440, 0];
    function note(freq, time, dur, type, peak) {
        const ctx = jkAudioCtx();
        if (!ctx) return;
        try {
            const osc = ctx.createOscillator(), gain = ctx.createGain();
            osc.type = type; osc.frequency.setValueAtTime(freq, time);
            gain.gain.setValueAtTime(0.0001, time);
            gain.gain.exponentialRampToValueAtTime(peak, time + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(time); osc.stop(time + dur + 0.02);
        } catch (e) { }
    }
    function tick() {
        const ctx = jkAudioCtx();
        if (!ctx) return;
        while (nextTime < ctx.currentTime + 0.12) {
            if (jkSoundOn()) {
                const b = bass[step % bass.length];
                const a = lead[step % lead.length];
                if (b) note(b, nextTime, stepDur * 1.6, 'triangle', 0.04);
                if (a && (step >> 4) % 2 === 0) note(a, nextTime, stepDur * 1.8, 'square', 0.012);
            }
            step++;
            nextTime += stepDur;
        }
    }
    return {
        start() {
            if (playing || jkPref(JK_MUSIC_KEY) === 'off' || !jkWinBody) return;
            const ctx = jkAudioCtx();
            if (!ctx) return;
            playing = true; step = 0; nextTime = ctx.currentTime + 0.1;
            timer = setInterval(tick, 100);
        },
        stop() { playing = false; if (timer) clearInterval(timer); timer = null; },
        toggle() {
            const wasOn = jkPref(JK_MUSIC_KEY) !== 'off';
            jkSetPref(JK_MUSIC_KEY, wasOn ? 'off' : 'on');
            if (wasOn) this.stop(); else this.start();
        },
        isOn: () => jkPref(JK_MUSIC_KEY) !== 'off'
    };
})();

// ===================================================================
// scoring animation: plays back the log jkScoreHand already recorded.
// it changes nothing, it only shows what happened.
// ===================================================================
function jkAnimateScoring(ctx) {
    return new Promise(resolve => {
        if (!jkWinBody || !ctx || !ctx.log || !ctx.log.length) { resolve(); return; }
        const ptsEl = jkWinBody.querySelector('.jk-pts');
        const xEl = jkWinBody.querySelector('.jk-x');
        if (!ptsEl || !xEl) { resolve(); return; }
        const calc = jkWinBody.querySelector('.jk-calc');
        jkWinBody.classList.add('jk-animating');

        const cardEls = [...jkWinBody.querySelectorAll('.jk-hand .jk-card.sel')];
        const plugEls = [...jkWinBody.querySelectorAll('.jk-rack .jk-plug')];
        const findPlug = name => plugEls.find(el => {
            const n = el.querySelector('.jk-plug-name');
            return n && n.textContent === name;
        });

        const rows = ctx.log;
        const perStep = Math.max(30, Math.min(110, Math.floor(1000 / rows.length)));
        const cardStep = Math.max(55, Math.min(120, perStep));
        const phaseA = cardEls.length ? cardEls.length * cardStep + 100 : 0;

        cardEls.forEach((el, i) => {
            setTimeout(() => {
                if (!jkWinBody) return;
                el.classList.remove('down');
                JKFX.scorePulse(el);
                jkSfx('cardtick', { pitch: i });
            }, i * cardStep);
        });

        let step = 0;
        const finish = () => {
            if (jkWinBody) {
                ptsEl.textContent = jkNum(Math.round(ctx.pts));
                xEl.textContent = jkMulText(ctx.mul);
                jkSfx('total');
                if (calc) calc.classList.add('jk-finale');
                JKFX.pop(calc, { scale: 1.05, duration: 320 });
                hitTheTarget();
            }
            setTimeout(() => {
                if (calc) calc.classList.remove('jk-finale');
                if (jkWinBody) jkWinBody.classList.remove('jk-animating');
                resolve();
            }, JKFX.on() ? 620 : 260);
        };
        // the deadline is what you are up against, so the total lands on
        // it: the bar takes a knock, the fill runs up, the number floats off
        const hitTheTarget = () => {
            const g = JG;
            const bar = jkWinBody.querySelector('.jk-dlbar');
            const fill = jkWinBody.querySelector('.jk-prog-fill');
            const scoreEl = jkWinBody.querySelector('.jk-dl-score');
            const total = ctx.total || 0;
            const before = Math.max(0, g.score - total);
            if (scoreEl) JKFX.countTo(scoreEl, g.score, {
                from: before, duration: 520, format: v => jkNum(Math.round(v)) + ' / ' + jkNum(g.required)
            });
            JKFX.damage(bar, fill, {
                percent: Math.min(100, (g.score / g.required) * 100),
                amount: total, required: g.required, text: '+' + jkNum(Math.round(total))
            });
        };
        const tally = () => {
            if (!jkWinBody || step >= rows.length) { finish(); return; }
            const row = rows[step];
            const prev = step > 0 ? rows[step - 1] : { pts: 0, mul: 0 };
            const dPts = row.pts - prev.pts;
            const dMul = +(row.mul - prev.mul).toFixed(4);
            ptsEl.textContent = jkNum(Math.round(row.pts));
            xEl.textContent = jkMulText(row.mul);
            ptsEl.classList.remove('tick'); void ptsEl.offsetWidth; ptsEl.classList.add('tick');
            xEl.classList.remove('tick'); void xEl.offsetWidth; xEl.classList.add('tick');
            const v = String(row.v || '');
            if (v.includes('+$')) jkSfx('money');
            else if (dMul > 0) jkSfx(v.startsWith('x') ? 'xmul' : 'mul');
            else if (dPts > 0) jkSfx('pts');
            else jkSfx('plug');
            const pe = findPlug(row.t);
            if (pe) {
                pe.classList.add('jk-pulse');
                JKFX.trigger(pe);
                if (v) JKFX.floatOff(pe, v, { color: v.includes('+$') ? '#ffe040' : v.startsWith('x') ? '#ff6060' : '#80ff80', up: 30 });
                setTimeout(() => pe.classList.remove('jk-pulse'), 260);
            }
            JKFX.pop(dMul > 0 ? xEl : ptsEl, { scale: 1.18, duration: 200 });
            step++;
            setTimeout(tally, perStep);
        };
        setTimeout(tally, phaseA);
    });
}
function jkMulText(m) { const r = Math.round(m * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); }

// ===================================================================
// entry point
// ===================================================================
// the head that lands on them is fetched now, not when it is needed:
// its drop lasts a third of a second
let jkWinHeadImg = null;
function jkPreloadWinHead() {
    if (jkWinHeadImg || typeof Image === 'undefined') return;
    jkWinHeadImg = new Image();
    jkWinHeadImg.src = JKZ.WIN_HEAD;
}
function startJokerz() {
    jkEnsureCss();
    // one run, one window: opening it again brings the open one forward
    const open = jkWinBody && jkWinBody.isConnected && jkWinBody.closest('.app-window');
    if (open) {
        open.style.display = 'flex';
        if (typeof ieHighestZ === 'number') open.style.zIndex = ++ieHighestZ;
        return;
    }
    jkPreloadWinHead();
    const vw = typeof viewportWidth === 'function' ? viewportWidth() : innerWidth;
    const { body, win } = createAppWindow('jokerz 98', { icon: 'casino', width: Math.min(760, vw - 20) });
    body.classList.add('jk-body');
    jkWinBody = body;
    win._cleanup = () => { jkSave(); jkMusic.stop(); jkWinBody = null; jkLastScreen = null; };
    if (!JG || JG.over) JG = { screen: 'menu', pickDesk: 'temp', pickGrade: 1 };
    jkHelpOpen = false;
    jkRender();
    if (JG.screen !== 'menu') jkMusic.start();
    jkUnlock('jokerz');
}

// ===================================================================
// check-games.mjs — the test suite for the multiplayer half of the site
//
// There is no build step here and no test framework, so this script is
// both. It loads the real game files the same way the browser does and
// then asks the awkward questions:
//
//   · do all fifty spells exist, with sane numbers and legal effects?
//   · can the recogniser actually tell the fifty sigils apart, including
//     when they are drawn by a shaky hand? this is the one that matters:
//     two sigils that look alike to the recogniser make a spell
//     uncastable, and you would only find out mid-duel.
//   · is the game wired into the desktop — start menu, search, service
//     worker, run box?
//
// Run it locally with:  node .github/scripts/check-games.mjs
// ===================================================================
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = process.cwd();
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = p => fs.existsSync(path.join(ROOT, p));

let failures = 0, checks = 0;
function ok(what) { checks++; console.log('  ok    ' + what); }
function bad(what, detail) {
    checks++; failures++;
    console.log('  FAIL  ' + what + (detail ? '\n        ' + detail : ''));
}
function expect(cond, what, detail) { cond ? ok(what) : bad(what, detail); }
function section(name) { console.log('\n== ' + name + ' =='); }

// ===================================================================
section('javascript parses');
// ===================================================================
// every directory that holds this site's own javascript. Named rather than
// discovered: the scripts moved into js/ once and this quietly stopped
// checking thirteen files, which is not a thing a syntax check should be
// able to do silently.
const JS_DIRS = ['', 'js', 'games', 'server'];
// games/ has a folder per game, so this walks rather than lists — the last
// time it only listed, thirteen files quietly stopped being checked
function jsUnder(dir, depth) {
    const abs = dir ? path.join(ROOT, dir) : ROOT;
    if (!fs.existsSync(abs)) return [];
    const out = [];
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        const rel = dir ? dir + '/' + entry.name : entry.name;
        if (entry.isDirectory()) {
            if (depth > 0 && dir) out.push(...jsUnder(rel, depth - 1));
        } else if (entry.name.endsWith('.js')) out.push(rel);
    }
    return out;
}
const JS_FILES = JS_DIRS.flatMap(dir => jsUnder(dir, 2));
expect(JS_FILES.length >= 30, 'the syntax check can see the whole site', JS_FILES.length + ' files');
expect(JS_FILES.some(f => /^games\/[a-z-]+\//.test(f)),
    'including the games in their own folders', JS_FILES.filter(f => f.startsWith('games/')).join(', '));
expect(JS_FILES.some(f => f.startsWith('js/')) && JS_FILES.some(f => f.startsWith('games/')),
    'including both js/ and games/');
for (const f of JS_FILES) {
    try {
        execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' });
        ok(f);
    } catch (e) {
        bad(f, String(e.stderr || e.message).split('\n').slice(0, 3).join('\n        '));
    }
}

// ===================================================================
section('game files load');
// ===================================================================
// a browser-shaped hole for the game files to be poured into
function makeWindow() {
    const store = new Map();
    const win = {
        addEventListener() { }, removeEventListener() { },
        localStorage: {
            getItem: k => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: k => store.delete(k)
        },
        location: { search: '', origin: 'https://mrhakan.github.io', pathname: '/' },
        crypto: globalThis.crypto,
        performance: globalThis.performance,
        BroadcastChannel: function () { },
        WebSocket: function () { }
    };
    win.window = win;
    return win;
}
const win = makeWindow();
function loadInto(w, file) {
    // eslint-disable-next-line no-new-func
    new Function('window', 'localStorage', 'performance', read(file))(w, w.localStorage, w.performance);
}
try { loadInto(win, 'games/netplay.js'); ok('games/netplay.js runs without a dom'); }
catch (e) { bad('games/netplay.js runs without a dom', e.message); }
try { loadInto(win, 'games/wizardz/wizardz-data.js'); ok('games/wizardz/wizardz-data.js runs'); }
catch (e) { bad('games/wizardz/wizardz-data.js runs', e.message); }
for (const f of ['ps1/ps1-world', 'ps1/ps1-gl', 'wizardz/wizardz-sigil', 'wizardz/wizardz-sim', 'wizardz/wizardz-gl', 'wizardz/wizardz']) {
    try { loadInto(win, 'games/' + f + '.js'); ok('games/' + f + '.js runs'); }
    catch (e) { bad('games/' + f + '.js runs', e.message); }
}

const WZ = win.WZ;
const ENGINE = win.WZ_ENGINE;
const NP = win.Netplay;
if (!WZ || !ENGINE) {
    console.log('\nthe game did not load at all — nothing else can be checked');
    process.exit(1);
}
expect(typeof win.startWizardz === 'function', 'wizardz exposes its entry point');
expect(!!NP && typeof NP.openLobby === 'function', 'netplay exposes a lobby');
expect(!!(NP && NP.games && NP.games.wizardz), 'wizardz registered itself with netplay');

// ===================================================================
section('the fifty spells');
// ===================================================================
const S = WZ.SPELLS;
const KINDS = ['shot', 'beam', 'strike', 'wall', 'zone', 'trap', 'summon', 'nova', 'self', 'move'];
expect(S.length === 50, 'there are exactly 50 spells', 'found ' + S.length);
expect(new Set(S.map(s => s.id)).size === S.length, 'every spell id is unique');
expect(new Set(S.map(s => s.name)).size === S.length, 'every spell name is unique');

const elCounts = {};
let badFields = [];
for (const s of S) {
    elCounts[s.el] = (elCounts[s.el] || 0) + 1;
    if (!WZ.EL[s.el]) badFields.push(s.id + ': unknown element ' + s.el);
    if (!KINDS.includes(s.kind)) badFields.push(s.id + ': unknown kind ' + s.kind);
    if (typeof s.cost !== 'number' || s.cost < 0 || s.cost > 60) badFields.push(s.id + ': silly mana cost ' + s.cost);
    if (typeof s.cd !== 'number' || s.cd < 0 || s.cd > 40) badFields.push(s.id + ': silly cooldown ' + s.cd);
    if (s.dmg !== undefined && (s.dmg < 0 || s.dmg > WZ.ARENA.maxHp / 2)) badFields.push(s.id + ': damage out of range ' + s.dmg);
    if (!s.blurb || s.blurb.length < 10) badFields.push(s.id + ': no blurb');
    if (s.cost === 0 && !s.hp) badFields.push(s.id + ': free, which nothing should be');
    const st = s.p && s.p.status;
    if (st && !WZ.STATUS[st.k]) badFields.push(s.id + ': unknown status ' + st.k);
}
expect(!badFields.length, 'every spell has sane numbers and legal effects', badFields.join('\n        '));
expect(Object.keys(elCounts).length === Object.keys(WZ.EL).length, 'every element is used',
    JSON.stringify(elCounts));
expect(WZ.DEFAULT_LOADOUT.length === 8 && WZ.DEFAULT_LOADOUT.every(id => WZ.byId(id)),
    'the default loadout is eight real spells');

// ===================================================================
section('sigils are drawable');
// ===================================================================
let glyphProblems = [];
for (const s of S) {
    const g = s.glyph;
    if (!Array.isArray(g) || !g.length) { glyphProblems.push(s.id + ': no sigil'); continue; }
    if (g.length > 6) glyphProblems.push(s.id + ': ' + g.length + ' strokes is too many to draw in a duel');
    let len = 0, pts = 0;
    for (const stroke of g) {
        if (!Array.isArray(stroke) || stroke.length < 2) { glyphProblems.push(s.id + ': a stroke with no line in it'); continue; }
        pts += stroke.length;
        for (let i = 0; i < stroke.length; i++) {
            const p = stroke[i];
            if (typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) {
                glyphProblems.push(s.id + ': a point that is not a point'); break;
            }
            if (p.x < -6 || p.x > 106 || p.y < -6 || p.y > 106) {
                glyphProblems.push(s.id + ': point outside the 0..100 box (' + Math.round(p.x) + ',' + Math.round(p.y) + ')'); break;
            }
            if (i) len += Math.hypot(p.x - stroke[i - 1].x, p.y - stroke[i - 1].y);
        }
    }
    if (len < 60) glyphProblems.push(s.id + ': sigil is too short to be a gesture (' + Math.round(len) + ')');
    if (pts < 10) glyphProblems.push(s.id + ': sigil has too few points (' + pts + ')');
}
expect(!glyphProblems.length, 'all 50 sigils are well formed', glyphProblems.join('\n        '));

// The recogniser has a file of its own now, check-sigils.mjs, with a confusion matrix.

// ===================================================================
section('the faces you play against');
//
// Every ante has an opponent portrait, and a missing image file is the
// kind of thing nobody notices until a stranger opens the game and gets
// a broken-image icon staring at them.
// ===================================================================
{
    let JD = null, w2 = null;
    try {
        w2 = makeWindow();
        // jokerz-data.js declares `const JKZ` rather than hanging it off
        // window, which is right for the browser and useless here, so
        // the harness asks for it on the way out
        new Function('window', 'localStorage', 'performance',
            read('games/jokerz/jokerz-data.js') + '\n;window.JKZ = JKZ;')(w2, w2.localStorage, w2.performance);
        JD = w2.JKZ;
        expect(!!JD, 'jokerz-data.js loads');
    } catch (e) { bad('jokerz-data.js loads', e.message); }

    if (JD) {
        const faces = (JD.WEEK_FACES || []).concat(JD.REVIEW_FACES || []);
        expect(JD.WEEK_FACES.length === 8, 'there is a face for each of the eight weeks',
            String(JD.WEEK_FACES.length));
        expect(JD.REVIEW_FACES.length >= 4, 'and a separate set for the reviews', String(JD.REVIEW_FACES.length));
        const gone = faces.map(f => f.src).concat([JD.WIN_HEAD]).filter(src => !exists(src));
        expect(!gone.length, 'every portrait is a file that exists', gone.join(', '));
        expect(faces.every(f => f.name && f.name.length > 2), 'and each one is named, so it has a tooltip');

        // the same week must always produce the same face, or the face
        // changes every time the screen redraws
        const twice = [JD.faceFor(3, 0).src, JD.faceFor(3, 0).src];
        expect(twice[0] === twice[1], 'the same deadline always shows the same face');
        const perWeek = [1, 2, 3, 4, 5, 6, 7, 8].map(a => JD.faceFor(a, 0).src);
        expect(new Set(perWeek).size === 8, 'the eight weeks are eight different people',
            String(new Set(perWeek).size));
        // memo and report of one week: same face, different colour
        const memo = JD.faceFor(2, 0), report = JD.faceFor(2, 1);
        expect(memo.src === report.src && memo.hue !== report.hue,
            'memo and report are the same face at a different hue', JSON.stringify([memo, report]));
        expect(JD.faceFor(2, 2, 'legal').review === true && JD.faceFor(2, 2, 'legal').src !== memo.src,
            'and the review is somebody else entirely');
        expect(JD.faceFor(2, 2, 'legal').src === JD.faceFor(5, 2, 'legal').src,
            'a review keeps its own face wherever it turns up');
        const looks = JD.REVIEWS.map(r => { const f = JD.faceFor(2, 2, r.id); return f.src + '@' + f.hue; });
        expect(new Set(looks).size === looks.length, 'and no two reviews share a face in the same colour',
            looks.length + ' reviews, ' + new Set(looks).size + ' looks');
        // overtime past week 8 must keep working
        const far = JD.faceFor(19, 0);
        expect(far && far.src && far.hue > 0, 'overtime past week 8 wraps with a new tint', JSON.stringify(far));

        // the content hangs together: ids are unique, every reference resolves
        const ids = list => list.map(x => x.id);
        const dupes = list => ids(list).filter((id, i, a) => a.indexOf(id) !== i);
        const lists = { plugins: JD.PLUGINS, macros: JD.MACROS, hardware: JD.HARDWARE, perks: JD.PERKS, desks: JD.DESKS, reviews: JD.REVIEWS, bundles: JD.BUNDLES };
        const dup = Object.entries(lists).filter(([, l]) => dupes(l).length).map(([k, l]) => k + ': ' + dupes(l).join(','));
        expect(!dup.length, 'every plug-in, macro, upgrade, perk, desk, review and bundle has its own id', dup.join('; '));
        const noText = Object.values(lists).flat().filter(x => x.text !== undefined && !(x.text && x.text.length > 3)).map(x => x.id);
        expect(!noText.length, 'and says what it does', noText.join(', '));
        const noIcon = JD.PLUGINS.filter(p => !JD.ICONS[p.icon] || !JD.RARITY_NAME[p.rarity]).map(p => p.id);
        expect(!noIcon.length, 'every plug-in has a drawn icon and a rarity', noIcon.join(', '));
        const rows = Object.values(JD.ICONS).concat(Object.values(JD.COURT));
        expect(rows.every(r => r.length === 8 && r.every(l => l.length === r[0].length)), 'every pixel icon is a full grid');
        const badReq = JD.HARDWARE.filter(h => h.req && !JD.HARDWARE.some(x => x.id === h.req)).map(h => h.id);
        expect(!badReq.length, 'every upgrade that needs another names one that exists', badReq.join(', '));
        const badSticker = JD.MACROS.filter(m => m.sticker && !JD.STICKERS[m.sticker]).map(m => m.id);
        expect(!badSticker.length, 'every sticker macro puts on a sticker that exists', badSticker.join(', '));
        expect(JD.PATCHES.length === JD.HAND_ORDER.length && JD.PATCHES.every(p => JD.HANDS[p.hand]),
            'there is a patch for every poker hand');
        expect(JD.REVIEWS.some(r => r.final) && JD.REVIEWS.filter(r => !r.final).length >= 8,
            'there are final reviews for week 8 and enough ordinary ones to vary a run');
        const t = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(w => JD.target(w, 1));
        expect(t.every((v, i) => i === 0 || v > t[i - 1]), 'targets only ever go up, into overtime too', t.join(' '));
        expect(JD.target(4, 6) > JD.target(4, 3) && JD.target(4, 3) > JD.target(4, 1),
            'and a higher grade asks for more');
    }

    // the engine runs without a page, so its rules can be checked here
    let api = null;
    if (JD) {
        try {
            w2.escapeHtml = s => String(s);
            api = new Function('window', 'localStorage', 'performance', 'escapeHtml',
                read('games/jokerz/jokerz-data.js') + '\n;' + read('games/jokerz/jokerz.js')
                + '\n;return { jkNewRun, jkStartDeadline, jkEvaluate, jkScoreHand, jkSubmit, jkShred, jkSave, jkLoad, get G() { return JG; } };')(
                w2, w2.localStorage, w2.performance, w2.escapeHtml);
            ok('jokerz.js runs headless');
        } catch (e) { bad('jokerz.js runs headless', e.message); }
    }
    if (api) {
        const card = (rank, suit) => ({ uid: 'x' + rank + suit, rank, suit, mod: null, bonus: 0 });
        const g0 = api.jkNewRun('temp', 1, 'CHECK');
        const hand = (...cs) => api.jkEvaluate(g0, cs.map(([r, s]) => card(r, s))).key;
        const checks = [
            [hand([14, 0], [13, 0], [12, 0], [11, 0], [10, 0]), 'straight_flush'],
            [hand([14, 1], [2, 0], [3, 2], [4, 3], [5, 0]), 'straight'],
            [hand([9, 1], [9, 0], [9, 2], [4, 3], [4, 0]), 'full_house'],
            [hand([9, 1], [9, 0], [4, 2], [4, 3], [2, 0]), 'two_pair'],
            [hand([2, 1], [6, 1], [8, 1], [11, 1], [13, 1]), 'flush'],
            [hand([12, 1], [13, 0], [14, 2], [2, 3], [3, 0]), 'high_card'],
            [hand([7, 1]), 'high_card']
        ];
        const wrongHands = checks.filter(([got, want]) => got !== want).map(([got, want]) => want + ' read as ' + got);
        expect(!wrongHands.length, 'poker hands are read the standard way (an ace plays low in a wheel, a straight does not wrap)', wrongHands.join(', '));

        // the same seed deals the same game
        const deal = seed => { api.jkNewRun('temp', 1, seed); api.jkStartDeadline(); return api.G.hand.map(c => c.rank + '/' + c.suit).join(' '); };
        expect(deal('SAMESEED') === deal('SAMESEED') && deal('SAMESEED') !== deal('OTHERSEED'),
            'a seed always deals the same hand, and another seed another one');

        // a submit scores pts x x, as the hand's own log says
        api.jkNewRun('temp', 1, 'SCORE');
        api.jkStartDeadline();
        const g = api.G;
        g.selected = g.hand.slice(0, 1);
        const top = g.selected[0];
        const ctx = api.jkSubmit();
        const own = top.rank === 14 ? 11 : top.rank >= 11 ? 10 : top.rank;
        expect(ctx && ctx.key === 'high_card' && ctx.total === (5 + own) * 1 && g.score === ctx.total && g.submits === 3,
            'one card scores its value plus the high card base, and costs a submit', JSON.stringify(ctx && { key: ctx.key, total: ctx.total, score: g.score }));

        // a run in the middle of a deadline survives a reload exactly
        const before = JSON.stringify({ hand: g.hand.map(c => c.uid), score: g.score, submits: g.submits, money: g.money });
        api.jkSave();
        api.jkNewRun('temp', 1, 'SOMETHINGELSE');
        expect(api.jkLoad() && api.G.screen === 'play', 'a saved deadline loads back into the deadline');
        const after = JSON.stringify({ hand: api.G.hand.map(c => c.uid), score: api.G.score, submits: api.G.submits, money: api.G.money });
        expect(before === after, 'with the same hand, score, submits and money', before + ' vs ' + after);
    }
}

// ===================================================================
section('avatars');
// ===================================================================
const av = WZ.randomAvatar();
const parts = ['skin', 'hat', 'hatColor', 'hair', 'beard', 'robe', 'robeColor', 'staff', 'familiar', 'aura', 'eyes', 'title'];
expect(parts.every(k => av[k] !== undefined), 'a random wizard has every part', JSON.stringify(av));
const combos = WZ.AVATAR.hat.length * WZ.AVATAR.robe.length * WZ.AVATAR.beard.length *
    WZ.AVATAR.staff.length * WZ.AVATAR.familiar.length * WZ.AVATAR.aura.length *
    WZ.AVATAR.eyes.length * WZ.AVATAR.skin.length * WZ.AVATAR.palette.length;
expect(combos > 100000, 'there are enough wizards to go round', combos.toLocaleString() + ' combinations');
console.log('        ' + combos.toLocaleString() + ' visible combinations before colours are doubled up');

// ===================================================================
section('the bots');
// ===================================================================
const B = WZ.BOTS;
expect(Array.isArray(B) && B.length >= 4, 'there is a roster to fight', 'found ' + (B || []).length);
expect(new Set(B.map(b => b.id)).size === B.length, 'every bot id is unique');
expect(new Set(B.map(b => b.name)).size === B.length, 'every bot has its own name');
const botProblems = [];
const TIERS = ['easy', 'normal', 'hard'];
for (const b of B) {
    if (!TIERS.includes(b.tier)) botProblems.push(b.id + ': unknown tier ' + b.tier);
    if (!b.blurb || b.blurb.length < 15) botProblems.push(b.id + ': no blurb');
    const s = b.skill || {};
    // react is the real difficulty knob: a person needs about 1.5s to
    // draw a sigil, so anything under 1s is a machine being unfair
    if (!(s.react >= 1 && s.react <= 5)) botProblems.push(b.id + ': react ' + s.react + ' is outside 1..5s');
    if (!(s.dodge >= 0 && s.dodge <= 1)) botProblems.push(b.id + ': dodge out of range');
    if (!(s.quality >= 0 && s.quality <= 1)) botProblems.push(b.id + ': quality out of range');
    (b.style && b.style.els || []).forEach(el => { if (!WZ.EL[el]) botProblems.push(b.id + ': unknown element ' + el); });
    (b.style && b.style.pool || []).forEach(id => { if (!WZ.byId(id)) botProblems.push(b.id + ': pool has no spell ' + id); });
    if (b.style && b.style.pool && b.style.pool.length < 5) botProblems.push(b.id + ': pool too small to fight with');
    ['start', 'win', 'lose'].forEach(k => {
        if (!(b.lines && Array.isArray(b.lines[k]) && b.lines[k].length)) botProblems.push(b.id + ': nothing to say on ' + k);
    });
    const av = b.avatar || {};
    ['skin', 'hat', 'robe', 'staff', 'eyes'].forEach(k => { if (!av[k]) botProblems.push(b.id + ': avatar missing ' + k); });
    if (av.hat && !WZ.AVATAR.hat.includes(av.hat)) botProblems.push(b.id + ': unknown hat ' + av.hat);
    if (av.familiar && !WZ.AVATAR.familiar.includes(av.familiar)) botProblems.push(b.id + ': unknown familiar ' + av.familiar);
}
expect(!botProblems.length, 'every bot is playable and says something', botProblems.join('\n        '));
expect(TIERS.every(t => B.some(b => b.tier === t)), 'the roster spans easy to hard',
    B.map(b => b.tier).join(', '));
// a bot with no spell pool draws on all fifty, so only the pooled ones
// need checking — but every bot must be able to actually hurt someone
const toothless = B.filter(b => {
    const pool = (b.style.pool || []).map(id => WZ.byId(id));
    return b.style.pool && !pool.some(s => s && s.dmg > 0);
});
expect(!toothless.length, 'every bot owns at least one spell that deals damage', toothless.map(b => b.id).join(', '));
expect(Object.keys(WZ.BOT_DIFFICULTY).length === 3, 'the difficulty dropdown has three settings');
console.log('        roster: ' + B.map(b => `${b.name} (${b.tier}, ${b.skill.react}s)`).join(', '));

// ===================================================================
section('the public relay transport');
//
// The "public relays" mode posts the duel through nostr relays, which
// only accept signed events, so the site carries its own BIP-340
// schnorr. These are the official test vectors — if this drifts, real
// relays start rejecting everything and the mode silently dies.
// ===================================================================
{
    const hexToBytes = h => new Uint8Array(h.match(/.{2}/g).map(v => parseInt(v, 16)));
    const B = NP.bip340;
    expect(!!B && typeof B.sign === 'function', 'netplay ships a signer');
    const VECTORS = [
        ['0000000000000000000000000000000000000000000000000000000000000003',
            'F9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9',
            '0000000000000000000000000000000000000000000000000000000000000000',
            '0000000000000000000000000000000000000000000000000000000000000000',
            'E907831F80848D1069A5371B402410364BDF1C5F8307B0084C55F1CE2DCA821525F66A4A85EA8B71E482A74F382D2CE5EBEEE8FDB2172F477DF4900D310536C0'],
        ['B7E151628AED2A6ABF7158809CF4F3C762E7160F38B4DA56A784D9045190CFEF',
            'DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659',
            '0000000000000000000000000000000000000000000000000000000000000001',
            '243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89',
            '6896BD60EEAE296DB48A229FF71DFE071BDE413E6D43F917DC8DCF8C78DE33418906D11AC976ABCCB20B091292BFF4EA897EFCB639EA871CFA95F6DE339E4B0A'],
        ['C90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B14E5C9',
            'DD308AFEC5777E13121FA72B9CC1B7CC0139715309B086C960E18FD969774EB8',
            'C87AA53824B4D7AE2EB035A2B5BBBCCC080E76CDC6D1692C4B0B62D798E6D906',
            '7E2D58D8B3BCDF1ABADEC7829054F90DDA9805AAB56C77333024B9D0A508B75C',
            '5831AAEED7B44BB74E5EAB94BA9D4294C49BCF2A60728D8B4C200F50DD313C1BAB745879A5AD954A72C45A91C3A51D3C7ADEA98D82F8481E0E1E03674A6F3FB7'],
        ['0B432B2677937381AEF05BB02A66ECD012773062CF3FA2549E44F58ED2401710',
            '25D1DFF95105F5253C4022F628A996AD3A0D95FBF21D468A1B33F8C160D8F517',
            'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
            'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
            '7EB0509757E246F19449885651611CB965ECC1A187DD51B64FDA1EDC9637D5EC97582B9CB13DB3933705B32BA982AF5AF25FD78881EBB32771FC5922EFC66EA3']
    ];
    const wrong = [];
    for (const [sk, pk, aux, msg, sig] of VECTORS) {
        const gotPk = B.toHex(await B.pubkey(hexToBytes(sk))).toUpperCase();
        const gotSig = B.toHex(await B.sign(hexToBytes(msg), hexToBytes(sk), hexToBytes(aux))).toUpperCase();
        if (gotPk !== pk) wrong.push('pubkey for ' + sk.slice(0, 8) + ' came out ' + gotPk.slice(0, 16));
        if (gotSig !== sig) wrong.push('signature for ' + msg.slice(0, 8) + ' came out ' + gotSig.slice(0, 16));
    }
    expect(!wrong.length, 'schnorr matches all four official BIP-340 vectors', wrong.join('\n        '));
    const t0 = Date.now();
    const sk = B.newKey();
    for (let i = 0; i < 10; i++) await B.sign(await B.sha256(new TextEncoder().encode('x' + i)), sk);
    const ms = (Date.now() - t0) / 10;
    expect(ms < 60, 'signing is fast enough to batch at ten a second', ms.toFixed(1) + 'ms per signature');
    console.log('        ' + ms.toFixed(1) + 'ms per signature');

    expect(NP.nostrRelays().length >= 3, 'more than one public relay is configured, since one is always down',
        NP.nostrRelays().join(', '));
    expect(NP.TRANSPORTS.bus && NP.TRANSPORTS.bus.make, 'the lobby offers a non-p2p way online');
}

// ===================================================================
section('netplay');
// ===================================================================
expect(Array.isArray(NP.CATALOG) && NP.CATALOG.length >= 1, 'the lobby lists at least one game');
let missingScripts = [];
NP.CATALOG.forEach(g => {
    (g.scripts || []).forEach(src => { if (!exists(src)) missingScripts.push(g.id + ' -> ' + src); });
    if (!g.min || !g.max || g.min > g.max) missingScripts.push(g.id + ': bad player counts');
});
expect(!missingScripts.length, 'every catalogued game points at files that exist', missingScripts.join(', '));
expect(Object.keys(NP.TRANSPORTS).length >= 2, 'there is more than one way to connect',
    Object.keys(NP.TRANSPORTS).join(', '));
const codes = new Set();
for (let i = 0; i < 2000; i++) codes.add(NP.makeCode(5));
expect(codes.size > 1900, 'invite codes do not collide constantly', codes.size + '/2000 unique');
expect([...codes].every(c => /^[2-9A-HJ-NP-Z]{5}$/.test(c)), 'invite codes avoid characters people misread');

// ===================================================================
section('wired into the desktop');
// ===================================================================
const sw = read('sw.js');
const html = read('index.html');
const indexJs = read('js/index.js');
const extras = read('js/extras.js');
['games/netplay.js', 'games/ps1/ps1-world.js', 'games/ps1/ps1-gl.js', 'games/wizardz/wizardz-data.js', 'games/wizardz/wizardz-sigil.js', 'games/wizardz/wizardz-sim.js', 'games/wizardz/wizardz-gl.js', 'games/wizardz/wizardz.js'].forEach(f =>
    expect(sw.includes('/' + f), 'service worker precaches ' + f));
expect(/const CACHE = 'mrhakan98-v(\d+)'/.test(sw), 'service worker has a cache version');
expect(html.includes("startMenuAction('wizardz')"), 'wizardz is in the start menu');
expect(html.includes("startMenuAction('netplay')"), 'the lobby is in the start menu');
expect(/wizardz: \(\) => openWizardz\(\)/.test(indexJs), 'wizardz is in the app action table');
expect(/netplay: \(\) => openNetplay\(\)/.test(indexJs), 'the lobby is in the app action table');
expect(/'wizardz':/.test(indexJs) && /'lobby':/.test(indexJs), 'both are reachable from the run box');
expect(/function openWizardz/.test(extras), 'js/extras.js has the wizardz loader');
expect(/function openNetplay/.test(extras), 'js/extras.js has the lobby loader');
expect(/\['wizardz 98', 'game'/.test(extras), 'wizardz is in find: files');
const css = read('css/style.css');
expect(/\.wz-canvas/.test(css) && /\.np-code/.test(css), 'the stylesheet has the game and lobby styles');

// every precached url has to actually be there, or the service worker
// installs a cache full of holes
const precache = [...sw.matchAll(/PRECACHE(?:_LATER)? = \[([\s\S]*?)\]/g)].map(m => m[1]).join('\n');
const missingPre = precache.split('\n').map(l => (l.match(/'([^']+)'/) || [])[1])
    .filter(Boolean)
    .map(u => decodeURIComponent(u).split('?')[0])
    .filter(u => u !== '/' && !exists(u.replace(/^\//, '')));
expect(!missingPre.length, 'every precached file exists', missingPre.join(', '));

// ===================================================================
section('the touch layer');
// ===================================================================
// Half these games were built for a keyboard, which a phone does not have.
// The layer that fixes that is only useful if it detects the device
// honestly and if every game that needs it actually asks for it.
{
    const win = {
        matchMedia: q => ({ matches: /coarse/.test(q), addEventListener() { }, addListener() { } }),
        addEventListener() { }, removeEventListener() { },
        navigator: { maxTouchPoints: 5 },
        document: {
            documentElement: { clientWidth: 412, classList: { toggle() { } } },
            addEventListener() { }, createElement: () => ({
                classList: { toggle() { }, add() { }, remove() { } }, dataset: {}, style: {},
                setAttribute() { }, appendChild() { }, addEventListener() { }, remove() { },
                children: [], querySelector: () => null
            })
        }
    };
    win.window = win;
    try {
        // eslint-disable-next-line no-new-func
        new Function('window', 'document', 'navigator', read('js/touch.js'))(win, win.document, win.navigator);
        ok('touch.js runs');
    } catch (e) { bad('touch.js runs', e.message); }

    const T = win.TOUCH;
    if (T) {
        expect(T.coarse() === true, 'a coarse pointer is detected as touch');
        // the width the layout is actually done at, which is not innerWidth
        expect(T.viewportWidth() === 412, 'the viewport is measured from documentElement.clientWidth',
            String(T.viewportWidth()));
        expect(T.narrow() === true, 'and 412px counts as narrow');
        // innerWidth lies on a phone when anything overflows: it must not be
        // the thing layout decisions are made from
        win.innerWidth = 1648;
        expect(T.viewportWidth() === 412, 'even when innerWidth has been widened by an overflow',
            String(T.viewportWidth()));
        expect(typeof T.pad === 'function' && typeof T.longPress === 'function',
            'the pad and the long press are both there');
        expect(T.pad(null, {}) === null, 'a pad with nowhere to go is not built');
    }

    // and the sources: every game that needed a hand actually got one
    const echoes = read('games/echoes/echoes.js');
    expect(/TOUCH\.pad|T\.pad\(/.test(echoes), 'echoes builds a pad — it is walked with the arrow keys');
    expect(/et-padhost/.test(echoes), 'and the world screen has somewhere to put it');
    expect(/g\.world\.held\[dir\] = down/.test(echoes),
        'and the pad sets the same held flags the keyboard sets, rather than a second movement path');

    const apps = read('js/apps.js');
    expect(/snake-padhost/.test(apps), 'snake has a pad');
    expect(/swipe|swipeX/.test(apps), 'and a swipe across the board');
    expect(/pointermove/.test(apps) && /touchAction/.test(apps), 'pong follows a dragged finger');

    expect(/TOUCH\.longPress\(cell/.test(read('js/programs.js')), 'minesweeper flags with a long press, since a finger has no right button');
    expect(/viewportWidth\(\) < 768/.test(indexJs), 'and windows are placed from the real viewport width');
    expect(!/window\.innerWidth < 768/.test(indexJs), 'with no innerWidth width tests left to go wrong');

    const css = read('css/style.css');
    expect(/\.is-touch \.tp-pad/.test(css), 'the pad only shows where there is a finger');
    expect(/max-width: 100%/.test(css), 'and an image cannot push the page wider than the screen');
    expect(read('index.html').includes('js/touch.js'), 'index.html loads the layer');
    expect(read('sw.js').includes("'/js/touch.js'"), 'and the service worker precaches it');
}

// ===================================================================
section('my documents');
// ===================================================================
// Every game keeps its progress in localStorage, which is per browser and
// gone when somebody clears their site data. This folder is the only way
// any of it leaves the machine, so its envelope has to be strict about
// what it will write back.
{
    const store = new Map();
    const win = {
        localStorage: {
            getItem: k => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: k => store.delete(k)
        },
        btoa: str => Buffer.from(str, 'binary').toString('base64'),
        atob: str => Buffer.from(str, 'base64').toString('binary'),
        unescape: unescape, escape: escape,
        encodeURIComponent: encodeURIComponent, decodeURIComponent: decodeURIComponent
    };
    win.window = win;
    try {
        // eslint-disable-next-line no-new-func
        new Function('window', 'localStorage', 'btoa', 'atob', read('js/documents.js'))(
            win, win.localStorage, win.btoa, win.atob);
        ok('documents.js runs without a dom');
    } catch (e) { bad('documents.js runs without a dom', e.message); }

    const DOC = win.DOCUMENTS;
    if (DOC) {
        const ids = DOC.DOCS.map(d => d.id);
        expect(new Set(ids).size === ids.length, 'every document has its own id', ids.join(', '));
        // a key owned by two documents means deleting one silently guts the other
        const owner = {}, shared = [];
        for (const d of DOC.DOCS) for (const k of d.keys) {
            if (owner[k]) shared.push(k + ' (' + owner[k] + ' + ' + d.id + ')');
            owner[k] = d.id;
        }
        expect(shared.length === 0, 'and no key belongs to two of them', shared.join(', '));
        // the games the site actually has should all be in the folder
        for (const want of ['echoes', 'jokerz', 'becomeuser', 'trollproblem', 'wizardz', 'dungeonz', 'brawlz', 'waveshaper']) {
            expect(ids.indexOf(want) >= 0, want + ' has a document');
        }
        // the keys have to be the ones the games really write
        const realKeys = [read('games/echoes/echoes-core.js'), read('games/jokerz/jokerz.js'), read('games/become-user/become-user.js'),
            read('games/troll-problem/troll-problem.js'), read('games/wizardz/wizardz.js'), read('games/dungeonz/dungeonz.js'),
            read('games/rift-rumble/rift.js'), read('games/waveshaper/waveshaper.js')].join('\n');
        const wrong = ['ECHOES_OF_THE_TIDE_SAVE', 'jokerz98-run', 'becomeuser-run-v1',
            'trollproblem-run-v3', 'mrhakan98-wizardz-avatar', 'mrhakan98-dungeonz-meta', 'mrhakan98-dungeonz-dungeon',
            'mrhakan98-dungeonz-settings', 'mrhakan98-rift-record', 'mrhakan98-rift-prefs', 'mrhakan98-waveshaper-v2']
            .filter(k => !realKeys.includes(k));
        expect(wrong.length === 0, 'and each one names a key its game really writes', wrong.join(', '));

        // a document with nothing saved reports nothing, not a broken row
        expect(DOC.DOCS.every(d => !DOC.present(d)), 'an empty machine has no documents');
        expect(DOC.DOCS.every(d => DOC.summaryOf(d) === null), 'and no summaries to show');

        // the envelope
        win.localStorage.setItem('snake-best', '412');
        win.localStorage.setItem('ECHOES_OF_THE_TIDE_SAVE', JSON.stringify({ player: { name: 'x', level: 3 } }));
        const code = DOC.pack(null);
        const back = DOC.unpack(code);
        expect(back.ok && Object.keys(back.files).length === 2, 'a backup packs and unpacks',
            JSON.stringify(back.error || Object.keys(back.files)));
        expect(!DOC.unpack('hello there').ok, 'a paste of something else is refused');
        expect(!DOC.unpack(win.btoa(JSON.stringify({ format: 'elsewhere', files: {} }))).ok,
            'and so is a code from another site');
        expect(DOC.unpack(win.btoa(JSON.stringify({
            format: DOC.ENVELOPE, version: DOC.ENVELOPE_VERSION + 5, files: { 'snake-best': '1' }
        }))).error === 'that backup is newer than this site', 'a backup from the future says so');
        // tampering has to be caught: the checksum is the only thing that can
        const tampered = JSON.parse(DOC.decode(code));
        tampered.files['snake-best'] = '999999';
        expect(!DOC.unpack(DOC.encode(JSON.stringify(tampered))).ok, 'and a damaged one is refused');
        // and a valid backup may not put arbitrary keys in somebody's storage
        const smuggled = JSON.parse(DOC.decode(code));
        smuggled.files['not-ours'] = 'evil';
        smuggled.checksum = DOC.checksum(JSON.stringify(smuggled.files));
        const opened = DOC.unpack(DOC.encode(JSON.stringify(smuggled)));
        expect(opened.ok && (opened.skipped || []).indexOf('not-ours') >= 0 && !opened.files['not-ours'],
            'a key this site does not own is dropped rather than written',
            JSON.stringify(opened.skipped));

        // the newer games travel too, and read back as a line a person understands
        win.localStorage.setItem('mrhakan98-dungeonz-meta', JSON.stringify({ runs: 3, wins: { bin: 1, registry: 1 }, best: {}, wipes: 2 }));
        win.localStorage.setItem('mrhakan98-rift-record', JSON.stringify({ matches: 4, wins: 3 }));
        win.localStorage.setItem('mrhakan98-waveshaper-v2', JSON.stringify({ best: 57, muted: false }));
        const line = id => (DOC.summaryOf(DOC.DOCS.find(d => d.id === id)) || {}).line;
        expect(line('dungeonz') === '3 runs · 2 dungeons cleared · 2 wipes' && line('brawlz') === '4 matches · 3 won'
            && line('waveshaper') === 'best 57', 'dungeonz, brawlz and waveshaper have documents that say what is in them',
            [line('dungeonz'), line('brawlz'), line('waveshaper')].join(' | '));
        const newer = DOC.unpack(DOC.pack(null));
        expect(newer.ok && ['mrhakan98-dungeonz-meta', 'mrhakan98-rift-record', 'mrhakan98-waveshaper-v2'].every(k => k in newer.files),
            'and they go in the backup', JSON.stringify(newer.error || Object.keys(newer.files)));
        ['mrhakan98-dungeonz-meta', 'mrhakan98-rift-record', 'mrhakan98-waveshaper-v2'].forEach(k => win.localStorage.removeItem(k));

        // and it survives a real round trip
        const saved = win.localStorage.getItem('ECHOES_OF_THE_TIDE_SAVE');
        DOC.wipe(DOC.DOCS.find(d => d.id === 'echoes'));
        expect(win.localStorage.getItem('ECHOES_OF_THE_TIDE_SAVE') === null, 'deleting a document deletes it');
        DOC.restore(DOC.unpack(code).files);
        expect(win.localStorage.getItem('ECHOES_OF_THE_TIDE_SAVE') === saved, 'and restoring brings it back byte for byte');
    }

    expect(/'js\/documents\.js': \['openDocuments'\]/.test(read('js/lazy.js')), 'js/lazy.js loads it when it is opened');
    expect(/startMenuAction\('documents'\)/.test(read('index.html')), 'and it is in the start menu');
    expect(/documents: openDocuments/.test(indexJs) && /'documents': openDocuments/.test(indexJs),
        'the app table and the run box both know it');
    expect(read('sw.js').includes("'/js/documents.js'"), 'the service worker precaches it');
    expect(/openDocuments\(\)/.test(read('js/extras.js')), 'and find: files finds it');
}

// ===================================================================
section('the github snapshot');
// ===================================================================
// The repo grid and user.dat used to call the anonymous GitHub API, which
// is sixty requests an hour per IP. They read a committed snapshot now.
expect(exists('data/github.json'), 'the snapshot is in the repo');
if (exists('data/github.json')) {
    let snap = null;
    try { snap = JSON.parse(read('data/github.json')); } catch (e) { /* reported below */ }
    expect(!!snap, 'and it is valid json');
    if (snap) {
        expect(!!(snap.user && snap.user.login), 'it has a profile');
        expect(Array.isArray(snap.repos) && snap.repos.length > 0, 'and repositories',
            String(snap.repos && snap.repos.length));
        expect(typeof snap.generated_at === 'string', 'and says when it was taken');
        // this file is served from a public site
        const priv = (snap.repos || []).filter(r => r.private || r.visibility === 'private');
        expect(priv.length === 0, 'and carries no private repository', priv.map(r => r.name).join(', '));
        // every field index.js renders has to be there or the grid shows holes
        const need = ['name', 'html_url', 'stargazers_count', 'forks_count', 'has_pages', 'fork'];
        const thin = (snap.repos || []).filter(r => need.some(k => !(k in r)));
        expect(thin.length === 0, 'and every repo carries the fields the grid renders',
            thin.slice(0, 3).map(r => r.name).join(', '));
    }
}
expect(/fetch\('data\/github\.json'/.test(indexJs), 'js/index.js reads the snapshot');
expect(indexJs.indexOf("fetch('data/github.json'") < indexJs.indexOf("fetch('https://api.github.com/users/mrhakan/repos"),
    'and reaches for it before it reaches for the api');
expect(/api\.github\.com\/users\/mrhakan/.test(indexJs), 'with the live api still there as a fallback');
expect(sw.includes("'/data/github.json'"), 'the service worker precaches it');
expect(exists('.github/workflows/github-data.yml') && exists('.github/scripts/fetch-github-data.mjs'),
    'and something refreshes it on a schedule');
const ghWorkflow = exists('.github/workflows/github-data.yml') ? read('.github/workflows/github-data.yml') : '';
expect(/schedule:/.test(ghWorkflow) && /cron:/.test(ghWorkflow), 'the refresh is on a cron');
expect(/contents: write/.test(ghWorkflow), 'and it is allowed to commit what it finds');
const ghScript = exists('.github/scripts/fetch-github-data.mjs') ? read('.github/scripts/fetch-github-data.mjs') : '';
expect(/private/.test(ghScript), 'and the fetcher refuses to write a private repository into it');

// ===================================================================
console.log('\n' + '='.repeat(58));
console.log(failures ? `${failures} of ${checks} checks failed` : `all ${checks} checks passed`);
process.exit(failures ? 1 : 0);

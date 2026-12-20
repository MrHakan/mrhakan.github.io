// ===================================================================
// jokerz 98 — content
//
// You are the new temp at an office in 1998 and every week ends in three
// deadlines: a memo, a report and a review with somebody from upstairs.
// You meet them by submitting poker hands; what keeps you employed is
// the junk you install between deadlines from the software catalogue.
//
// This file is pure content: poker hands, card stickers, plug-ins,
// macros, patches, hardware, bundles, perks, desks, grades and reviews.
// The engine lives in jokerz.js.
//
// Plug-in hooks — any plug-in may implement:
//   scored(c, card)   -> {pts, mul, xmul, money, msg} | null  per scoring card
//   held(c, card)     -> same                                per card left in hand
//   indep(c)          -> same                                once, left to right
//   again(c, card)    -> int     extra times a scoring card scores
//   onPlay(c)         -> void    before scoring; may set c.after()
//   onShred(g, cards, p)  -> {money} | null
//   onRoundEnd(g, p)  -> {money, msg, destroy} | null
//   onStart(g, p)     -> void    when a deadline starts
//   desc(g, p)        -> string  the live part of the text
// ===================================================================

const JKZ = {};

// ---------- cards ----------
JKZ.SUITS = [
    { id: 0, name: 'spades', glyph: '♠', red: false },
    { id: 1, name: 'hearts', glyph: '♥', red: true },
    { id: 2, name: 'diamonds', glyph: '♦', red: true },
    { id: 3, name: 'clubs', glyph: '♣', red: false }
];
// rank 2..14, where 11=J 12=Q 13=K 14=A
JKZ.RANK_LABEL = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
JKZ.RANK_NAME = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' };

// stickers: one per playing card, put there by macros or bought that way
JKZ.STICKERS = {
    hl: { name: 'highlighted', text: '+25 pts when it scores', color: '#fff23a' },
    bold: { name: 'bold', text: '+4 x when it scores', color: '#000080' },
    cc: { name: 'carbon copy', text: 'scores twice', color: '#5a5aff' },
    stamp: { name: 'approved', text: '+$2 when it scores', color: '#c00000' },
    clip: { name: 'paper-clipped', text: '+3 x while it stays in your hand', color: '#808080' },
    sticky: { name: 'sticky note', text: 'counts as every suit', color: '#ff9ad5' }
};

// ---------- poker hands ----------
// pts/x at level 1, then what each level adds
JKZ.HANDS = {
    suited_five: { name: 'suited five', pts: 170, x: 14, lp: 50, lx: 3 },
    suited_house: { name: 'suited full house', pts: 150, x: 12, lp: 40, lx: 3 },
    five: { name: 'five of a kind', pts: 130, x: 10, lp: 35, lx: 3 },
    straight_flush: { name: 'straight flush', pts: 110, x: 8, lp: 40, lx: 3 },
    four: { name: 'four of a kind', pts: 64, x: 6, lp: 30, lx: 3 },
    full_house: { name: 'full house', pts: 48, x: 4, lp: 24, lx: 2 },
    flush: { name: 'flush', pts: 38, x: 4, lp: 18, lx: 2 },
    straight: { name: 'straight', pts: 36, x: 4, lp: 28, lx: 2 },
    three: { name: 'three of a kind', pts: 32, x: 3, lp: 20, lx: 2 },
    two_pair: { name: 'two pair', pts: 24, x: 2, lp: 18, lx: 1 },
    pair: { name: 'pair', pts: 12, x: 2, lp: 14, lx: 1 },
    high_card: { name: 'high card', pts: 5, x: 1, lp: 10, lx: 1 }
};
// best first: the evaluator walks this order
JKZ.HAND_ORDER = ['suited_five', 'suited_house', 'five', 'straight_flush', 'four', 'full_house',
    'flush', 'straight', 'three', 'two_pair', 'pair', 'high_card'];
// the three that need duplicate cards stay off the lists until you have made one
JKZ.HIDDEN_HANDS = ['suited_five', 'suited_house', 'five'];

// ---------- patches: one level for one poker hand ----------
JKZ.PATCHES = JKZ.HAND_ORDER.slice().reverse().map(k => ({
    id: 'p_' + k, name: k.replace(/_/g, '') + '.dll', hand: k, cost: 3,
    hidden: JKZ.HIDDEN_HANDS.includes(k)
}));

// ---------- macros: one-shot edits ----------
// need: [min, max] cards selected in hand, or 0 for none
JKZ.MACROS = [
    { id: 'm_hl', name: 'highlighter', need: [1, 3], sticker: 'hl', text: 'highlight up to 3 selected cards (+25 pts when they score)' },
    { id: 'm_bold', name: 'bold.mac', need: [1, 2], sticker: 'bold', text: 'make up to 2 selected cards bold (+4 x when they score)' },
    { id: 'm_carbon', name: 'carbon paper', need: [1, 1], sticker: 'cc', text: '1 selected card becomes a carbon copy (scores twice)' },
    { id: 'm_stamp', name: 'rubber stamp', need: [1, 2], sticker: 'stamp', text: 'approve up to 2 selected cards (+$2 when they score)' },
    { id: 'm_clip', name: 'paper clips', need: [1, 2], sticker: 'clip', text: 'clip up to 2 selected cards (+3 x while held)' },
    { id: 'm_sticky', name: 'sticky notes', need: [1, 2], sticker: 'sticky', text: 'up to 2 selected cards count as every suit' },
    { id: 'm_autocorrect', name: 'autocorrect', need: [2, 3], text: 'the selected cards all take the rank of the highest one' },
    { id: 'm_font', name: 'change font', need: [2, 4], text: 'the selected cards all take the suit of the leftmost one' },
    { id: 'm_shredder', name: 'paper shredder', need: [1, 3], text: 'remove the selected cards from your deck, +$1 each' },
    { id: 'm_copy', name: 'copy & paste', need: [1, 1], text: 'add a copy of the selected card to your deck' },
    { id: 'm_petty', name: 'petty cash', need: 0, text: '+$2 for each plug-in you have (at most $10)' },
    { id: 'm_wizard', name: 'install wizard', need: 0, text: 'installs a random freeware plug-in (needs a free slot)' },
    { id: 'm_defrag', name: 'defragmenter', need: 0, text: 'every card in your deck gets +2 pts, for good' },
    { id: 'm_ping', name: 'ping', need: 0, text: 'puts 2 random patches on your clipboard' },
    { id: 'm_overclock', name: 'overclock', need: 0, text: 'a random plug-in gets x1.5 for good, but you lose a submit for good' },
    { id: 'm_trash', name: 'empty trash', need: 0, text: 'throw out every card in your hand, +$2 each' }
];

// ---------- hardware: permanent, one on offer per catalogue ----------
// each pair: the second one only turns up once you own the first
JKZ.HARDWARE = [
    { id: 'h_ram', name: 'more ram', cost: 10, text: '+1 hand size' },
    { id: 'h_ram2', name: 'even more ram', cost: 10, req: 'h_ram', text: '+1 hand size' },
    { id: 'h_zip', name: 'zip drive', cost: 10, text: '+1 clipboard slot' },
    { id: 'h_jaz', name: 'jaz drive', cost: 10, req: 'h_zip', text: 'the catalogue always stocks a macro' },
    { id: 'h_coupon', name: 'coupon book', cost: 10, text: 'everything in the catalogue is 20% off' },
    { id: 'h_corp', name: 'corporate account', cost: 10, req: 'h_coupon', text: 'everything in the catalogue is 40% off' },
    { id: 'h_modem', name: '56k modem', cost: 10, text: 'restocks cost $1 less' },
    { id: 'h_isdn', name: 'isdn line', cost: 10, req: 'h_modem', text: 'restocks cost another $2 less' },
    { id: 'h_chair', name: 'ergonomic chair', cost: 10, text: '+1 submit per deadline' },
    { id: 'h_standing', name: 'standing desk', cost: 10, req: 'h_chair', text: '+1 shred per deadline' },
    { id: 'h_savings', name: 'savings account', cost: 10, text: 'savings interest can reach $4 more' },
    { id: 'h_stock', name: 'stock options', cost: 10, req: 'h_savings', text: 'savings interest can reach another $6 more' },
    { id: 'h_label', name: 'label maker', cost: 10, text: 'the catalogue sells playing cards, some with stickers' },
    { id: 'h_laminator', name: 'laminator', cost: 10, req: 'h_label', text: 'catalogue playing cards always have a sticker' },
    { id: 'h_monitor', name: 'second monitor', cost: 10, text: '+1 plug-in slot' },
    { id: 'h_monitor2', name: 'third monitor', cost: 10, req: 'h_monitor', text: '+1 plug-in slot' }
];

// ---------- bundles ----------
JKZ.BUNDLES = [
    { id: 'b_plug', name: 'plug-in sampler', kind: 'plugin', size: 2, pick: 1, cost: 4, weight: 1.4 },
    { id: 'b_plug_big', name: 'plug-in megapack', kind: 'plugin', size: 4, pick: 1, cost: 6, weight: 0.6 },
    { id: 'b_macro', name: 'macro disk', kind: 'macro', size: 3, pick: 1, cost: 4, weight: 3 },
    { id: 'b_macro_big', name: 'macro cd-rom', kind: 'macro', size: 5, pick: 2, cost: 7, weight: 1 },
    { id: 'b_patch', name: 'patch disk', kind: 'patch', size: 3, pick: 1, cost: 4, weight: 3 },
    { id: 'b_patch_big', name: 'patch cd-rom', kind: 'patch', size: 5, pick: 2, cost: 7, weight: 1 },
    { id: 'b_cards', name: 'card pack', kind: 'card', size: 3, pick: 1, cost: 4, weight: 2.4 },
    { id: 'b_cards_big', name: 'card box', kind: 'card', size: 5, pick: 2, cost: 7, weight: 0.8 }
];

// ---------- perks: what calling in sick gets you ----------
JKZ.PERKS = [
    { id: 'k_lunch', name: 'free lunch', text: 'the first plug-in in the next catalogue is free' },
    { id: 'k_bonus', name: 'holiday bonus', text: '+$9, right now' },
    { id: 'k_early', name: 'early start', text: '+2 hand size in the next deadline' },
    { id: 'k_show', name: 'trade show', text: 'a free plug-in megapack' },
    { id: 'k_training', name: 'training day', text: 'a free macro cd-rom' },
    { id: 'k_update', name: 'windows update', text: 'a free patch cd-rom' },
    { id: 'k_hunter', name: 'headhunter', text: 'the next catalogue has a free shareware plug-in' },
    { id: 'k_expense', name: 'expense account', text: 'restocks in the next catalogue are free' },
    { id: 'k_overtime', name: 'overtime pay', text: '+$1 for every hand submitted this run (at most $20)' },
    { id: 'k_matching', name: 'matching funds', text: 'doubles your money (at most +$15)' }
];

// ---------- desks: the deck you start with ----------
JKZ.DESKS = [
    { id: 'temp', name: 'temp desk', text: 'a chair, 52 cards and $4. nothing else is promised' },
    { id: 'corner', name: 'corner office', text: 'start with $14, but the catalogue charges you $1 more per item' },
    { id: 'helpdesk', name: 'help desk', text: 'every deadline starts with a random macro on the clipboard' },
    { id: 'mailroom', name: 'mailroom', text: 'a 40 card deck: no 2s, 3s or 4s' },
    { id: 'accounting', name: 'accounting', text: 'savings pay $1 for every $4, up to $6' },
    { id: 'cubicle', name: 'cubicle farm', text: 'hand size 10, but only 3 submits per deadline' },
    { id: 'breakroom', name: 'break room', text: '12 cards start with a random sticker, but you start with $1' },
    { id: 'homeoffice', name: 'home office', text: '1 shred fewer; after each review your most submitted hand levels up' }
];

// ---------- grades: how hard the job is. each one includes the last ----------
JKZ.GRADES = [
    { id: 1, name: 'intern', color: '#c0c0c0', text: 'the standard job' },
    { id: 2, name: 'clerk', color: '#3a8a3a', text: 'memos pay nothing' },
    { id: 3, name: 'associate', color: '#1f5fbf', text: 'targets grow faster every week' },
    { id: 4, name: 'analyst', color: '#7a3ab0', text: '1 shred fewer per deadline' },
    { id: 5, name: 'manager', color: '#b05a10', text: 'everything in the catalogue costs $1 more' },
    { id: 6, name: 'director', color: '#a01010', text: 'targets grow faster still, savings stop at $2' }
];

// ---------- deadlines ----------
JKZ.SLOTS = [
    { name: 'memo', mult: 1, pay: 4 },
    { name: 'report', mult: 1.5, pay: 5 },
    { name: 'review', mult: 2, pay: 6 }
];
JKZ.WEEKS = 8;
JKZ.WEEK_BASE = [150, 360, 800, 1600, 3000, 5600, 9500, 16000];
JKZ.target = function (week, grade) {
    let base;
    if (week <= JKZ.WEEKS) base = JKZ.WEEK_BASE[Math.max(1, week) - 1];
    else {
        // overtime: the curve keeps bending upward
        base = JKZ.WEEK_BASE[JKZ.WEEKS - 1];
        for (let w = JKZ.WEEKS + 1; w <= week; w++) base = Math.round(base * (1.7 + (w - JKZ.WEEKS) * 0.1));
    }
    if (grade >= 6) base = Math.round(base * (1 + 0.18 * week));
    else if (grade >= 3) base = Math.round(base * (1 + 0.05 * week));
    return base;
};

// ---------- reviews: who you meet at the end of the week ----------
// mult: target relative to the week's base (a normal review is 2)
JKZ.REVIEWS = [
    { id: 'legal', name: 'legal', mult: 2, text: 'one suit is redacted: its cards score nothing' },
    { id: 'payroll', name: 'payroll', mult: 2, text: 'every submit costs $2' },
    { id: 'itguy', name: 'the it guy', mult: 2, text: 'your leftmost plug-in is unplugged' },
    { id: 'compliance', name: 'compliance', mult: 2, text: 'hands of fewer than 4 cards score half' },
    { id: 'facilities', name: 'facilities', mult: 2, text: 'hand size -2' },
    { id: 'procurement', name: 'procurement', mult: 2, text: 'no shreds' },
    { id: 'consultant', name: 'the consultant', mult: 3, text: 'triple target, but 2 extra submits' },
    { id: 'marketing', name: 'marketing', mult: 2, text: 'number cards give no pts' },
    { id: 'hr', name: 'hr', mult: 2, text: 'after each submit, a random card in your hand is shredded' },
    { id: 'nephew', name: "the ceo's nephew", mult: 2, text: 'every poker hand counts as level 1' },
    { id: 'auditor', name: 'the auditor', mult: 2, text: 'a hand type scores 30% less each time you repeat it' },
    { id: 'fax', name: 'the fax machine', mult: 2, text: 'every third card arrives face down' },
    { id: 'printer', name: 'the printer', mult: 2, text: 'paper jam: 1 fewer card drawn after each submit' },
    { id: 'reorg', name: 'the reorg', mult: 2, text: 'your plug-ins shuffle before every submit' },
    { id: 'offsite', name: 'the offsite', mult: 1.5, text: 'only 2 submits, but a smaller target' },
    // week 8, 16, ...
    { id: 'board', name: 'the board', mult: 4, final: true, text: 'quadruple target' },
    { id: 'merger', name: 'the merger', mult: 2.5, final: true, text: 'every plug-in is unplugged until you shred once' }
];

// ---------- faces ----------
// Every week gets somebody to answer to, out of the cast the rest of the
// site is built from. Ordered as an escalation: week 1 could not care
// less, week 8 wants you gone. Past week 8 they wrap, tinted.
const JKZ_EMOJ = 'src/emoj/';
const JKZ_PACK = JKZ_EMOJ + 'Cursed Pack 1-emojigg-pack/';
JKZ.WEEK_FACES = [
    { src: JKZ_PACK + '7161-joe-cool.png', name: 'unbothered' },
    { src: JKZ_PACK + '2825-joe-haha-funny.png', name: 'amused' },
    { src: JKZ_PACK + '5771-hmmm.png', name: 'suspicious' },
    { src: JKZ_PACK + '8394-joe-woah.png', name: 'alarmed' },
    { src: JKZ_PACK + '3353-joe-angry.png', name: 'annoyed' },
    { src: JKZ_PACK + '8332-joe-disgust.png', name: 'disgusted' },
    { src: JKZ_PACK + '9637-joe-fight.png', name: 'furious' },
    { src: JKZ_PACK + '9270-joe-murder.png', name: 'homicidal' }
];
// the person at the review wears a different face entirely
JKZ.REVIEW_FACES = [
    { src: JKZ_PACK + '3666-hot.png', name: 'overheating' },
    { src: JKZ_PACK + '2421-big-sad.png', name: 'despairing' },
    { src: JKZ_PACK + '8074-big-eyes.png', name: 'unblinking' },
    { src: JKZ_EMOJ + 'xdtroll.png', name: 'trolling' },
    { src: JKZ_EMOJ + 'yeterartik.png', name: 'done with you' },
    { src: JKZ_EMOJ + 'hasiktir.png', name: 'appalled' }
];
// the head that comes down on them when you make the deadline
JKZ.WIN_HEAD = JKZ_PACK + '7161-joe-cool.png';

// A face plus a hue, so the three deadlines of one week are visibly
// three moods of the same person, and the review is somebody else.
JKZ.faceFor = function (week, slot, reviewId) {
    if (slot === 2) {
        // by place in the list, so no two reviews look alike
        const n = Math.max(0, JKZ.REVIEWS.findIndex(r => r.id === reviewId));
        const f = JKZ.REVIEW_FACES[n % JKZ.REVIEW_FACES.length];
        return { src: f.src, name: f.name, hue: Math.floor(n / JKZ.REVIEW_FACES.length) * 120 % 360, review: true };
    }
    const i = Math.max(0, (week || 1) - 1);
    const f = JKZ.WEEK_FACES[i % JKZ.WEEK_FACES.length];
    const wraps = Math.floor(i / JKZ.WEEK_FACES.length);
    return { src: f.src, name: f.name, hue: (wraps * 55 + (slot === 1 ? 25 : 0)) % 360, review: false };
};

// ---------- pixel art ----------
// 8x8, '#' ink, 'o' light, anything else clear. drawn as svg by the engine
JKZ.ICONS = {
    floppy: ['########', '#.oooo.#', '#.oo#o.#', '#.oooo.#', '########', '#oooooo#', '#o####o#', '########'],
    mug: ['........', '.#####..', '.#ooo###', '.#ooo#.#', '.#ooo#.#', '.#ooo###', '.#####..', '..###...'],
    cpu: ['.#.#.#.#', '########', '#oooooo#', '#o####o#', '#o####o#', '#oooooo#', '########', '.#.#.#.#'],
    monitor: ['########', '#oooooo#', '#o####o#', '#o####o#', '#oooooo#', '########', '...##...', '.######.'],
    clip: ['..####..', '.#....#.', '.#.##.#.', '.#.#..#.', '.#.#..#.', '.#.#..#.', '.#....#.', '..####..'],
    doc: ['.#####..', '.#ooo##.', '.#oooo#.', '.#o##o#.', '.#oooo#.', '.#o##o#.', '.#oooo#.', '.######.'],
    star: ['...#....', '...#....', '..###...', '#######.', '.#####..', '..###...', '.##.##..', '.#...#..'],
    bug: ['#.....#.', '.#...#..', '..###...', '.#####..', '#.#o#.#.', '.#####..', '#.###.#.', '........'],
    coin: ['..####..', '.#oooo#.', '#oo#ooo#', '#o####o#', '#oo#ooo#', '#o####o#', '.#oo#o#.', '..####..'],
    gear: ['.#.##.#.', '########', '.##oo##.', '##oooo##', '##oooo##', '.##oo##.', '########', '.#.##.#.'],
    bolt: ['....##..', '...##...', '..##....', '.#####..', '...##...', '..##....', '.##.....', '##......'],
    face: ['..####..', '.#oooo#.', '#o#oo#o#', '#oooooo#', '#o#oo#o#', '#oo##oo#', '.#oooo#.', '..####..'],
    globe: ['..####..', '.#o#oo#.', '#oo##oo#', '########', '#o#oo#o#', '#oo#o#o#', '.#oo#o#.', '..####..'],
    shield: ['..####..', '.#....#.', '.#....#.', '########', '#oo##oo#', '#oo##oo#', '#oooooo#', '########'],
    clock: ['..####..', '.#oooo#.', '#ooo#oo#', '#ooo#oo#', '#ooo##o#', '#oooooo#', '.#oooo#.', '..####..'],
    chart: ['#.......', '#.....#.', '#.....#.', '#..#..#.', '#..#.##.', '#.##.##.', '#.######', '########'],
    box: ['.######.', '#oooooo#', '########', '#oo##oo#', '#oo##oo#', '#oooooo#', '#oooooo#', '########']
};
// the court cards: who you work with, 7 wide, 8 tall
JKZ.COURT = {
    11: ['..###..', '.#####.', '..ooo..', '..o#o..', '..ooo..', '.#####.', '#######', '#.###.#'],
    12: ['.#####.', '##ooo##', '#o#o#o#', '#ooooo#', '##o#o##', '.#####.', '#######', '##.#.##'],
    13: ['#.#.#.#', '#######', '..ooo..', '..#o#..', '..ooo..', '###o###', '####o##', '###o###']
};

// ===================================================================
// plug-ins
// rarity: 1 freeware, 2 shareware, 3 pro, 4 enterprise
// ===================================================================
const jkFace = (cd, g) => cd.rank >= 11 && cd.rank <= 13 && !jkCovered(g, cd);
JKZ.PLUGINS = [
    // ---------- freeware ----------
    { id: 'screensaver', name: 'screensaver.scr', rarity: 1, cost: 3, icon: 'monitor', color: '#008080', text: '+4 x',
        indep: () => ({ mul: 4 }) },
    { id: 'mousepad', name: 'mouse pad', rarity: 1, cost: 4, icon: 'box', color: '#404040', text: '+2 x, and +2 x more for each empty plug-in slot',
        indep: c => ({ mul: 2 + 2 * Math.max(0, jkPluginSlots(c.g) - c.g.plugins.length) }),
        desc: g => `+${2 + 2 * Math.max(0, jkPluginSlots(g) - g.plugins.length)} x now` },
    { id: 'stapler', name: 'stapler', rarity: 1, cost: 4, icon: 'clip', color: '#c00000', text: '+30 pts and +2 x if the hand has a pair in it',
        indep: c => c.parts.pair ? { pts: 30, mul: 2 } : null },
    { id: 'binder', name: 'ring binder', rarity: 1, cost: 4, icon: 'doc', color: '#1f5fbf', text: '+50 pts and +3 x if the hand has three of a kind in it',
        indep: c => c.parts.three ? { pts: 50, mul: 3 } : null },
    { id: 'ruler', name: 'ruler', rarity: 1, cost: 5, icon: 'chart', color: '#806000', text: '+45 pts and +4 x if the hand has a straight in it',
        indep: c => c.parts.straight ? { pts: 45, mul: 4 } : null },
    { id: 'swatch', name: 'colour swatch', rarity: 1, cost: 5, icon: 'star', color: '#b000b0', text: '+40 pts and +4 x if the hand has a flush in it',
        indep: c => c.parts.flush ? { pts: 40, mul: 4 } : null },
    { id: 'calendar', name: 'desk calendar', rarity: 1, cost: 4, icon: 'clock', color: '#c00000', text: '+9 x on the last submit of a deadline',
        indep: c => c.g.submits === 0 ? { mul: 9 } : null },
    { id: 'inbox', name: 'inbox zero', rarity: 1, cost: 4, icon: 'doc', color: '#008000', text: '+3 x for every shred you have used this deadline',
        indep: c => c.g.shredsUsed ? { mul: 3 * c.g.shredsUsed } : null, desc: g => `+${3 * (g.shredsUsed || 0)} x now` },
    { id: 'coffee', name: 'coffee mug', rarity: 1, cost: 4, icon: 'mug', color: '#6b3a10', text: '+8 x on the first two submits of each deadline',
        indep: c => c.g.submitsMade < 2 ? { mul: 8 } : null },
    { id: 'mixtape', name: 'mixtape', rarity: 1, cost: 5, icon: 'globe', color: '#b000b0', text: '+3 x for every different suit among the scoring cards',
        indep: c => { const n = [0, 1, 2, 3].filter(s => c.scoring.some(cd => jkSuitIs(cd, s, c.g))).length; return n ? { mul: 3 * n } : null; } },
    { id: 'paperweight', name: 'paperweight', rarity: 1, cost: 4, icon: 'box', color: '#606060', text: 'each 2, 3 or 4 left in your hand gives +25 pts',
        held: (c, cd) => (cd.rank <= 4 && !jkCovered(c.g, cd)) ? { pts: 25 } : null },
    { id: 'punchclock', name: 'punch clock', rarity: 1, cost: 5, icon: 'clock', color: '#806000', text: 'earn $2 at the end of every deadline',
        onRoundEnd: () => ({ money: 2 }) },
    { id: 'piggy', name: 'piggy bank', rarity: 1, cost: 5, icon: 'coin', color: '#ff7ab0', text: '+1 x for every $4 you have (at most +10)',
        indep: c => ({ mul: Math.min(10, Math.floor(Math.max(0, c.g.money) / 4)) }), desc: g => `+${Math.min(10, Math.floor(Math.max(0, g.money) / 4))} x now` },
    { id: 'fortune', name: 'fortune cookie', rarity: 1, cost: 4, icon: 'doc', color: '#c08000', text: '1 in 3: submitting a pair puts a random macro on your clipboard',
        indep: c => (c.key === 'pair' && jkChance(c.g, 1, 3)) ? { make: 'macro', msg: 'macro!' } : null },
    { id: 'calc', name: 'calculator.exe', rarity: 1, cost: 5, icon: 'chart', color: '#000080', text: 'scoring 10s and court cards give +2 x',
        scored: (c, cd) => (cd.rank >= 10 && cd.rank <= 13) ? { mul: 2 } : null },
    { id: 'parity', name: 'parity check', rarity: 1, cost: 5, icon: 'cpu', color: '#008000', text: 'scoring cards of even rank give +15 pts, odd ranks give +2 x',
        scored: (c, cd) => cd.rank % 2 === 0 ? { pts: 15 } : { mul: 2 } },
    { id: 'trophy', name: 'trophy.gif', rarity: 1, cost: 5, icon: 'star', color: '#c08000', text: 'scoring aces give +40 pts and +2 x',
        scored: (c, cd) => cd.rank === 14 ? { pts: 40, mul: 2 } : null },
    { id: 'budget', name: 'budget cuts', rarity: 1, cost: 5, icon: 'coin', color: '#808080', text: '+12 x if every scoring card is a 6 or lower',
        indep: c => c.scoring.length && c.scoring.every(cd => cd.rank <= 6) ? { mul: 12 } : null },
    { id: 'memopad', name: 'memo pad', rarity: 1, cost: 4, icon: 'doc', color: '#c0a000', text: '+5 x for each card fewer than 5 you submit',
        indep: c => c.played.length < 5 ? { mul: 5 * (5 - c.played.length) } : null },
    { id: 'holdmusic', name: 'hold music', rarity: 1, cost: 4, icon: 'globe', color: '#008080', text: 'every card left in your hand gives +8 pts',
        held: () => ({ pts: 8 }) },
    { id: 'tempagency', name: 'temp agency', rarity: 1, cost: 5, icon: 'face', color: '#1f5fbf', text: '+1 hand size', handSize: 1 },
    { id: 'wastebasket', name: 'wastebasket', rarity: 1, cost: 4, icon: 'box', color: '#408040', text: '+1 shred per deadline', shreds: 1 },
    { id: 'orgchart', name: 'org chart', rarity: 1, cost: 5, icon: 'chart', color: '#b05a10', text: 'scoring court cards give +3 x',
        scored: (c, cd) => jkFace(cd, c.g) ? { mul: 3 } : null },
    { id: 'idbadge', name: 'id badge', rarity: 1, cost: 4, icon: 'face', color: '#606060', text: 'scoring court cards give +25 pts',
        scored: (c, cd) => jkFace(cd, c.g) ? { pts: 25 } : null },
    { id: 'highscore', name: 'high score', rarity: 1, cost: 5, icon: 'star', color: '#c00000', text: 'gains +2 x every time one submit finishes a deadline on its own', counter: 0,
        indep: c => c.self.counter ? { mul: c.self.counter } : null, desc: (g, p) => `+${p.counter} x now` },
    { id: 'rolodex', name: 'rolodex', rarity: 1, cost: 4, icon: 'doc', color: '#806000', text: 'the first shred of each deadline pays $1 per card',
        onShred: (g, cards) => g.shredsUsed === 0 ? { money: cards.length } : null },
    { id: 'lottery', name: 'lottery ticket', rarity: 1, cost: 4, icon: 'coin', color: '#008000', text: '1 in 8 on every submit: +$10',
        indep: c => jkChance(c.g, 1, 8) ? { money: 10, msg: 'winner' } : null },
    { id: 'dialup', name: 'dial-up', rarity: 1, cost: 5, icon: 'globe', color: '#404040', text: '+150 pts on the first submit of each deadline',
        indep: c => c.g.submitsMade === 0 ? { pts: 150 } : null },
    { id: 'office', name: 'office assistant', rarity: 1, cost: 4, icon: 'clip', color: '#c0a000', text: 'it looks like you are submitting your least used hand. +7 x',
        indep: c => c.key === jkLeastPlayedHand(c.g) ? { mul: 7 } : null, desc: g => `least used: ${JKZ.HANDS[jkLeastPlayedHand(g)].name}` },
    { id: 'trial', name: '30-day trial', rarity: 1, cost: 3, icon: 'floppy', color: '#c00000', text: '+20 x, but it expires after 3 deadlines', counter: 3,
        indep: () => ({ mul: 20 }), onRoundEnd: (g, p) => { p.counter--; return p.counter <= 0 ? { destroy: true, msg: 'trial expired' } : null; },
        desc: (g, p) => `${p.counter} deadline${p.counter === 1 ? '' : 's'} left` },
    { id: 'construction', name: 'under construction', rarity: 1, cost: 4, icon: 'gear', color: '#c08000', text: 'gains +15 pts at the end of every deadline, forever', counter: 0,
        onRoundEnd: (g, p) => { p.counter += 15; return null; }, indep: c => c.self.counter ? { pts: c.self.counter } : null, desc: (g, p) => `+${p.counter} pts now` },

    // ---------- shareware ----------
    { id: 'zip', name: 'zip archive', rarity: 2, cost: 6, icon: 'box', color: '#806000', text: 'scoring 2s, 3s, 4s and 5s give +4 x',
        scored: (c, cd) => cd.rank <= 5 ? { mul: 4 } : null },
    { id: 'turbo', name: 'turbo button', rarity: 2, cost: 7, icon: 'bolt', color: '#c00000', text: 'on the first submit of a deadline every scoring card scores twice',
        again: c => c.g.submitsMade === 0 ? 1 : 0 },
    { id: 'raid', name: 'raid array', rarity: 2, cost: 6, icon: 'cpu', color: '#404040', text: 'the first and the last scoring card score twice',
        again: (c, cd) => (cd === c.scoring[0] || cd === c.scoring[c.scoring.length - 1]) ? 1 : 0 },
    { id: 'wrap', name: 'y2k bug', rarity: 2, cost: 6, icon: 'bug', color: '#008000', text: 'straights can wrap round the ace: Q K A 2 3 counts' },
    { id: 'sheet', name: 'spreadsheet', rarity: 2, cost: 7, icon: 'chart', color: '#008000', text: 'your poker hand levels count double' },
    { id: 'firewall', name: 'firewall', rarity: 2, cost: 6, icon: 'shield', color: '#c00000', text: 'blocks the twist of the next review, then burns out' },
    { id: 'cache', name: 'disk cache', rarity: 2, cost: 6, icon: 'floppy', color: '#000080', text: 'gains +4 pts for every card you shred', counter: 0,
        onShred: (g, cards, p) => { p.counter += 4 * cards.length; return null; }, indep: c => c.self.counter ? { pts: c.self.counter } : null, desc: (g, p) => `+${p.counter} pts now` },
    { id: 'hitcounter', name: 'hit counter', rarity: 2, cost: 6, icon: 'chart', color: '#000000', text: 'gains +1 x every submit, and never resets', counter: 0,
        onPlay: c => { c.after.push(() => c.self.counter++); }, indep: c => c.self.counter ? { mul: c.self.counter } : null, desc: (g, p) => `+${p.counter} x now` },
    { id: 'guestbook', name: 'guestbook', rarity: 2, cost: 6, icon: 'doc', color: '#b000b0', text: 'earn $1 for every plug-in you have at the end of each deadline',
        onRoundEnd: g => ({ money: g.plugins.length }), desc: g => `$${g.plugins.length} now` },
    { id: 'crt', name: 'crt monitor', rarity: 2, cost: 7, icon: 'monitor', color: '#404040', text: 'every scoring card scores twice, but -1 hand size', handSize: -1,
        again: () => 1 },
    { id: 'minesweeper', name: 'minesweeper', rarity: 2, cost: 6, icon: 'bug', color: '#808080', text: 'x0.3 for each scoring card, but 1 in 8 it blows up a random card in your deck',
        indep: c => {
            const x = 1 + 0.3 * c.scoring.length;
            if (jkChance(c.g, 1, 8) && c.g.deck.length > 20) { jkRemoveFromDeck(c.g, jkPick(c.g.deck)); return { xmul: x, msg: 'boom' }; }
            return { xmul: x };
        } },
    { id: 'solitaire', name: 'solitaire', rarity: 2, cost: 6, icon: 'star', color: '#008000', text: 'x2 if the scoring cards go red, black, red... or black, red, black...',
        indep: c => { const s = c.scoring; if (s.length < 2) return null; for (let i = 1; i < s.length; i++) if (jkIsRed(s[i]) === jkIsRed(s[i - 1])) return null; return { xmul: 2 }; } },
    { id: 'mp3', name: 'mp3 player', rarity: 2, cost: 6, icon: 'globe', color: '#c08000', text: '+2 x for each card left in your hand',
        indep: c => c.held.length ? { mul: 2 * c.held.length } : null },
    { id: 'quota', name: 'sales quota', rarity: 2, cost: 7, icon: 'chart', color: '#1f5fbf', text: 'gains x0.25 every deadline you finish without shredding', counter: 0,
        onRoundEnd: (g, p) => { if (!g.shredsUsed) p.counter += 0.25; return null; }, indep: c => c.self.counter ? { xmul: 1 + c.self.counter } : null,
        desc: (g, p) => `x${(1 + p.counter).toFixed(2)} now` },
    { id: 'overtime', name: 'overtime', rarity: 2, cost: 6, icon: 'clock', color: '#b05a10', text: 'x0.5 for every submit already made this deadline',
        indep: c => c.g.submitsMade ? { xmul: 1 + 0.5 * c.g.submitsMade } : null },
    { id: 'sysadmin', name: 'sysadmin', rarity: 2, cost: 6, icon: 'gear', color: '#404040', text: 'x2 if no court card is in the submitted hand',
        indep: c => c.played.some(cd => cd.rank >= 11 && cd.rank <= 13) ? null : { xmul: 2 } },
    { id: 'intranet', name: 'intranet', rarity: 2, cost: 7, icon: 'globe', color: '#1f5fbf', text: 'cards left in your hand that share a suit with the first scoring card give x1.2',
        held: (c, cd) => (c.scoring[0] && jkSameSuit(cd, c.scoring[0], c.g)) ? { xmul: 1.2 } : null },
    { id: 'stocks', name: 'stock ticker', rarity: 2, cost: 7, icon: 'chart', color: '#c08000', text: 'x0.25 for every $10 you have',
        indep: c => c.g.money >= 10 ? { xmul: 1 + 0.25 * Math.floor(c.g.money / 10) } : null, desc: g => `x${(1 + 0.25 * Math.floor(Math.max(0, g.money) / 10)).toFixed(2)} now` },
    { id: 'millennium', name: 'millennium clock', rarity: 2, cost: 7, icon: 'clock', color: '#000080', text: 'x0.04 for every card still in your draw pile',
        indep: c => ({ xmul: 1 + 0.04 * c.g.drawPile.length }), desc: g => `x${(1 + 0.04 * g.drawPile.length).toFixed(2)} now` },
    { id: 'troll', name: 'troll face', rarity: 2, cost: 6, icon: 'face', color: '#606060', text: 'x4, but 1 in 4 it gives x0 instead. problem?',
        indep: c => jkChance(c.g, 1, 4) ? { xmul: 0, msg: 'problem?' } : { xmul: 4 } },
    { id: 'tapebackup', name: 'tape backup', rarity: 2, cost: 7, icon: 'floppy', color: '#806000', text: 'if you are about to miss a deadline, you get one more submit. then it is used up' },

    // ---------- pro ----------
    { id: 'rack', name: 'server rack', rarity: 3, cost: 9, icon: 'cpu', color: '#000080', text: 'x0.5 for every plug-in you have',
        indep: c => ({ xmul: 1 + 0.5 * c.g.plugins.length }), desc: g => `x${(1 + 0.5 * g.plugins.length).toFixed(1)} now` },
    { id: 'takeover', name: 'hostile takeover', rarity: 3, cost: 9, icon: 'shield', color: '#a01010', text: 'x3 if the hand is a full house or better',
        indep: c => JKZ.HAND_ORDER.indexOf(c.key) <= JKZ.HAND_ORDER.indexOf('full_house') ? { xmul: 3 } : null },
    { id: 'ergo', name: 'ergonomic keyboard', rarity: 3, cost: 9, icon: 'gear', color: '#008080', text: 'the first hand you submit each deadline goes up a level first',
        onPlay: c => { if (c.g.submitsMade === 0) { jkLevelUp(c.g, c.key, 1); jkToast(c.g, 'ergonomic keyboard', JKZ.HANDS[c.key].name + ' level up'); } } },
    { id: 'errorpage', name: 'error 404', rarity: 3, cost: 9, icon: 'bug', color: '#a01010', text: 'x0.5 for every common poker hand you have never submitted',
        indep: c => { const n = jkNeverPlayed(c.g); return n ? { xmul: 1 + 0.5 * n } : null; }, desc: g => `x${(1 + 0.5 * jkNeverPlayed(g)).toFixed(1)} now` },
    { id: 'bluescreen', name: 'blue screen', rarity: 3, cost: 8, icon: 'monitor', color: '#0000a8', text: 'x5, but 1 in 6 at the end of each deadline it crashes for good',
        indep: () => ({ xmul: 5 }), onRoundEnd: g => jkChance(g, 1, 6) ? { destroy: true, msg: 'fatal exception' } : null },
    { id: 'nightshift', name: 'night shift', rarity: 3, cost: 9, icon: 'clock', color: '#000040', text: 'gains x0.5 each submit in a deadline, back to x1 when the next one starts', counter: 0,
        onPlay: c => { c.self.counter += 0.5; }, onStart: (g, p) => { p.counter = 0; }, indep: c => c.self.counter ? { xmul: 1 + c.self.counter } : null,
        desc: (g, p) => `x${(1 + p.counter).toFixed(1)} now` },

    // ---------- enterprise: only from the catalogue's rarest rolls ----------
    { id: 'ceo', name: 'the ceo', rarity: 4, cost: 15, icon: 'star', color: '#c08000', text: 'x3, and +1 plug-in slot', slots: 1,
        indep: () => ({ xmul: 3 }) },
    { id: 'compliant', name: 'y2k compliant', rarity: 4, cost: 15, icon: 'shield', color: '#008000', text: 'every scoring card gives x1.2',
        scored: () => ({ xmul: 1.2 }) },
    { id: 'win98', name: 'windows 98', rarity: 4, cost: 15, icon: 'floppy', color: '#000080', text: 'every freeware plug-in you have fires twice' }
];

JKZ.PLUGINS_BY_ID = {};
JKZ.PLUGINS.forEach(p => { JKZ.PLUGINS_BY_ID[p.id] = p; });
JKZ.RARITY_NAME = { 1: 'freeware', 2: 'shareware', 3: 'pro', 4: 'enterprise' };
JKZ.RARITY_COLOR = { 1: '#808080', 2: '#008000', 3: '#000080', 4: '#800080' };

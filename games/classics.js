// Old internet classics (2000-2010), loaded on first use so the desktop's boot
// scripts stay inside their budget. Online games load through the lobby like
// tankz; single player games run in a framed page (games/frame-window.js).
(function () {
'use strict';
const NET_CLASSICS = {
    okey: { title: 'okey 98', icon: 'calculate', start: 'startOkey', loading: 'shuffling the tiles...' },
    kartz: { title: 'kartz 98', icon: 'style', start: 'startKartz', loading: 'dealing the cards...' },
    tavla: { title: 'tavla 98', icon: 'casino', start: 'startTavla', loading: 'setting up the board...' },
    lavatide: { title: 'lava & tide 98', icon: 'castle', start: 'startLavaTide', loading: 'lighting the temple...' },
    popz: { title: 'popz 98', icon: 'celebration', start: 'startPopz', loading: 'inflating the bubbles...' },
    hearts: { title: 'hearts 98', icon: 'favorite', start: 'startHearts', loading: 'passing the queen...' },
    bombz: { title: 'bombz 98', icon: 'bug_report', start: 'startBombz', loading: 'lighting the fuses...' },
    lobz: { title: 'lobz 98', icon: 'public', start: 'startLobz', loading: 'piling up the hills...' },
    arrowz: { title: 'arrowz 98', icon: 'emoji_events', start: 'startArrowz', loading: 'checking the wind...' },
    poker: { title: 'poker 98', icon: 'style', start: 'startPoker', loading: 'shuffling the deck...' },
    twentyone: { title: '21 98', icon: 'style', start: 'startTwentyOne', loading: 'counting the shoe...' }
};
function openNetClassic(id) {
    const g = NET_CLASSICS[id];
    if (window[g.start]) { window[g.start](); return; }
    const { body, win } = createAppWindow(g.title, { icon: g.icon, width: 320 });
    body.innerHTML = '<div class="bj-loading">' + g.loading + '</div>';
    npLoadScripts().then(() => Netplay.loadGame(id)).then(() => {
        replaceLazyWindow(win, () => window[g.start]());
    }).catch(() => { body.innerHTML = lazyFail(g.title + ' would not load. try again?'); });
}
const FRAMED_CLASSICS = {
    goldclaw: { key: 'goldclaw', title: 'gold claw 98', icon: 'star', src: 'games/gold-claw/', loading: 'lowering the claw...' },
    pizzashift: { key: 'pizzashift', title: 'pizza shift 98', icon: 'schedule', src: 'games/pizza-shift/', loading: 'heating the oven...' },
    learntoglide: { key: 'learntoglide', title: 'learn to glide 98', icon: 'rocket_launch', src: 'games/learn-to-glide/', loading: 'waxing the ramp...' },
    blockroll: { key: 'blockroll', title: 'block roll 98', icon: 'flag', src: 'games/block-roll/', loading: 'stacking the tiles...' },
    deepdrill: { key: 'deepdrill', title: 'deep drill 98', icon: 'storage', src: 'games/deep-drill/', loading: 'fuelling the drill...' },
    freecell: { key: 'freecell', title: 'freecell 98', icon: 'style', src: 'games/freecell/', loading: 'dealing face up...' },
    spider: { key: 'spider', title: 'spider solitaire 98', icon: 'bug_report', src: 'games/spider/', loading: 'shuffling both decks...' },
    slopez: { key: 'slopez', title: 'slopez 98', icon: 'ac_unit', src: 'games/slopez/', loading: 'packing the snow...' },
    splitz: { key: 'splitz', title: 'splitz 98', icon: 'bolt', src: 'games/splitz/', loading: 'charging the sparks...' },
    scribblez: { key: 'scribblez', title: 'scribblez 98', icon: 'brush', src: 'games/scribblez/', loading: 'sharpening the pencil...' },
    chainz: { key: 'chainz', title: 'chainz 98', icon: 'palette', src: 'games/chainz/', loading: 'counting my marbles...' },
    bridge3d: { key: 'bridge3d', title: 'bridge3d', icon: 'explore', src: 'bridge3d/', width: 1280, loading: 'stepping onto the bridge...' },
    fmega: { key: 'fmega', title: 'f-mega', icon: 'flag', src: 'f-mega/', width: 1280, sideways: true, loading: 'warming up the engines...' }
};
function bridge3dQuery(opts) {
    const q = new URLSearchParams(location.search);
    const raw = (opts && opts.room) || ((q.get('app') || '').toLowerCase() === 'bridge3d' ? q.get('room') : '');
    const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    return code.length >= 4 ? { room: code, play: 'join' } : null;
}
function openFramedClassic(key, opts) {
    const base = FRAMED_CLASSICS[key];
    const query = key === 'bridge3d' ? bridge3dQuery(opts) : opts && opts.query;
    const g = query ? Object.assign({}, base, { query }) : base;
    if (window.startFramedGame) { startFramedGame(g); return; }
    const { body, win } = createAppWindow(g.title, { icon: g.icon, width: 320 });
    body.innerHTML = '<div class="bj-loading">' + g.loading + '</div>';
    LAZY.load('games/frame-window.js').then(() => {
        replaceLazyWindow(win, () => startFramedGame(g));
    }).catch(() => { body.innerHTML = lazyFail(g.title + ' would not open. try again?'); });
}

window.openClassicNow = (key, opts) => (NET_CLASSICS[key] ? openNetClassic : openFramedClassic)(key, opts);
})();

// ===================================================================
// mrhakan 98 — the overhaul pack
//
// the stuff every retro desktop and every personal site is supposed to
// have and this one didn't: klondike solitaire, a proper screensaver
// collection (mystify / starfield / 3d pipes / flying windows), the
// hypnotic defrag.exe, a devlog, and a "find files" search that looks
// through every single thing on this site.
// ===================================================================

// ===================================================================
// devlog — the one thing a personal site is actually for
// ===================================================================
let postsData = null;
async function loadPosts() {
    if (postsData) return postsData;
    const res = await fetch('data/posts.json');
    postsData = await res.json();
    return postsData;
}

async function openDevlog(focusId) {
    const { body } = createAppWindow('devlog.txt', { icon: 'draft', width: 430 });
    body.classList.add('doc-body');
    body.innerHTML = '<div class="doc-loading">loading...</div>';
    try {
        const d = await loadPosts();
        const prose = (t) => (window.WEB && WEB.prose) ? WEB.prose(t) : escapeHtml(t);
        // reading time per post, from the post's own words rather than the
        // whole file — the number is only useful if it is about the thing
        // you are deciding whether to read
        const cost = (p) => {
            const n = p.body.join(' ').trim().split(/\s+/).length;
            return n.toLocaleString() + ' words · ~' + Math.max(1, Math.round(n / 220)) + ' min';
        };
        const render = (openId) => {
            const at = d.posts.findIndex(p => p.id === openId);
            const prev = at > 0 ? d.posts[at - 1] : null;          // newer
            const next = at > -1 && at < d.posts.length - 1 ? d.posts[at + 1] : null;  // older
            body.innerHTML = `
                <h2 class="doc-h1">devlog</h2>
                <p class="doc-intro">${prose(d.intro)}</p>
                ${d.posts.map(p => `
                    <article class="post h-entry${p.id === openId ? ' open' : ''}" data-post="${escapeHtml(p.id)}">
                        <button class="post-head" data-toggle="${escapeHtml(p.id)}">
                            <span class="post-caret">${p.id === openId ? '▾' : '▸'}</span>
                            <span class="post-title p-name">${escapeHtml(p.title)}</span>
                        </button>
                        <div class="post-meta">
                            <time class="dt-published" datetime="${escapeHtml(p.date)}">${escapeHtml(p.date)}</time>
                            · <span class="post-cost">${cost(p)}</span>
                            · ${p.tags.map(t => `<span class="post-tag p-category">#${escapeHtml(t)}</span>`).join(' ')}
                            <button type="button" class="post-link" data-permalink="${escapeHtml(p.id)}"
                                title="copy a link straight to this post" aria-label="copy a link to this post">${icon('link')}</button>
                        </div>
                        <div class="post-body e-content">${p.body.map(par => `<p>${prose(par)}</p>`).join('')}</div>
                        ${p.id === openId ? `
                        <nav class="post-nav">
                            ${prev ? `<button type="button" class="post-nav-btn" data-go="${escapeHtml(prev.id)}">
                                <b>newer ▸</b><span>${escapeHtml(prev.title)}</span></button>` : '<span class="post-nav-end">you are at the newest</span>'}
                            ${next ? `<button type="button" class="post-nav-btn" data-go="${escapeHtml(next.id)}">
                                <b>◂ older</b><span>${escapeHtml(next.title)}</span></button>` : '<span class="post-nav-end">that is the whole log</span>'}
                        </nav>` : ''}
                    </article>`).join('')}
                <p class="doc-foot">no comments, no tracking, no newsletter. mail me instead — the address is on the desktop.</p>`;
            body.querySelectorAll('[data-toggle]').forEach(btn => {
                btn.onclick = () => {
                    const id = btn.dataset.toggle;
                    playSound('click');
                    render(id === openId ? null : id);
                };
            });
            // read one, then keep reading — the next post is a button, not a
            // scroll back up through everything you already read
            body.querySelectorAll('[data-go]').forEach(btn => {
                btn.onclick = () => {
                    playSound('navigate');
                    render(btn.dataset.go);
                    const el = body.querySelector(`[data-post="${btn.dataset.go}"]`);
                    if (el) el.scrollIntoView({ block: 'start' });
                };
            });
            body.querySelectorAll('[data-permalink]').forEach(btn => {
                btn.onclick = (e) => {
                    e.stopPropagation();
                    const url = location.origin + location.pathname + '?app=devlog&post=' +
                        encodeURIComponent(btn.dataset.permalink);
                    if (window.WEB) WEB.copy(url, 'link to that post copied');
                };
            });
            if (window.WEB) { try { WEB.enhance(body, { route: 'devlog' }); } catch (e) { } }
        };
        // ?app=devlog&post=<id> opens straight onto that post
        const asked = focusId || new URLSearchParams(location.search).get('post');
        render((asked && d.posts.some(p => p.id === asked)) ? asked : d.posts[0].id);
        unlockAchievement('reader');
    } catch (e) {
        body.innerHTML = '<div class="doc-loading">could not load data/posts.json bradar</div>';
    }
}

// ===================================================================
// klondike solitaire — the single most-played program in windows history
// ===================================================================
const SOL_SUITS = ['♠', '♥', '♦', '♣'];
const SOL_RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const solIsRed = (s) => s === 1 || s === 2;

function openSolitaire() {
    const { body, win } = createAppWindow('solitaire', { icon: 'style', width: 560 });
    body.classList.add('sol-body');
    body.innerHTML = `
        <div class="sol-bar">
            <button class="bevel-out sol-btn" data-act="new">deal</button>
            <button class="bevel-out sol-btn" data-act="undo">undo</button>
            <button class="bevel-out sol-btn" data-act="auto">auto-finish</button>
            <span class="sol-status" data-status>moves: 0</span>
        </div>
        <div class="sol-table" data-table></div>`;

    const table = body.querySelector('[data-table]');
    const statusEl = body.querySelector('[data-status]');
    let stock, waste, foundations, tableau, moves, sel, history, won;

    const deal = () => {
        const deck = [];
        for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ r, s, up: false });
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        tableau = [];
        for (let c = 0; c < 7; c++) {
            const pile = deck.splice(0, c + 1);
            pile[pile.length - 1].up = true;
            tableau.push(pile);
        }
        stock = deck;
        waste = [];
        foundations = [[], [], [], []];
        moves = 0; sel = null; history = []; won = false;
        render();
    };

    // deep-ish snapshot so undo can rewind a whole move, flips included
    const snapshot = () => JSON.stringify({ stock, waste, foundations, tableau, moves });
    const pushHistory = () => {
        history.push(snapshot());
        if (history.length > 60) history.shift();
    };
    const undo = () => {
        if (!history.length) { playSound('error'); return; }
        const s = JSON.parse(history.pop());
        stock = s.stock; waste = s.waste; foundations = s.foundations; tableau = s.tableau; moves = s.moves;
        sel = null;
        playSound('click');
        render();
    };

    const canStackTableau = (card, pile) => {
        if (!pile.length) return card.r === 13;
        const top = pile[pile.length - 1];
        return top.up && solIsRed(top.s) !== solIsRed(card.s) && top.r === card.r + 1;
    };
    const canStackFoundation = (card, pile) => {
        if (!pile.length) return card.r === 1;
        const top = pile[pile.length - 1];
        return top.s === card.s && top.r === card.r - 1;
    };

    // after lifting cards off a tableau column, the newly exposed card turns over
    const flipExposed = () => {
        tableau.forEach(p => { if (p.length && !p[p.length - 1].up) p[p.length - 1].up = true; });
    };

    const checkWin = () => {
        if (foundations.every(f => f.length === 13) && !won) {
            won = true;
            playSound('ding');
            unlockAchievement('solitaire');
            solitaireCascade(win);
            showToast('solitaire', `you won in ${moves} moves. bradar.`);
        }
    };

    // move the selected run onto a destination, or bail out with an error beep
    const tryMove = (dest) => {
        if (!sel) return;
        const cards = sel.cards;
        let ok = false;
        if (dest.type === 'foundation' && cards.length === 1 && canStackFoundation(cards[0], foundations[dest.i])) {
            pushHistory();
            removeSelected();
            foundations[dest.i].push(cards[0]);
            ok = true;
        } else if (dest.type === 'tableau' && canStackTableau(cards[0], tableau[dest.i])) {
            pushHistory();
            removeSelected();
            tableau[dest.i].push(...cards);
            ok = true;
        }
        sel = null;
        if (ok) { moves++; flipExposed(); playSound('click'); checkWin(); }
        else playSound('error');
        render();
    };

    const removeSelected = () => {
        if (sel.from.type === 'waste') waste.pop();
        else if (sel.from.type === 'tableau') tableau[sel.from.i].splice(sel.from.idx);
        else if (sel.from.type === 'foundation') foundations[sel.from.i].pop();
    };

    // double click / right click: shoot a card straight to whichever foundation takes it
    const sendToFoundation = (from) => {
        let card;
        if (from.type === 'waste') card = waste[waste.length - 1];
        else if (from.type === 'tableau') {
            const p = tableau[from.i];
            if (from.idx !== p.length - 1) return false;
            card = p[p.length - 1];
        }
        if (!card) return false;
        for (let f = 0; f < 4; f++) {
            if (canStackFoundation(card, foundations[f])) {
                pushHistory();
                if (from.type === 'waste') waste.pop(); else tableau[from.i].pop();
                foundations[f].push(card);
                moves++; flipExposed(); playSound('click'); checkWin(); render();
                return true;
            }
        }
        return false;
    };

    const autoFinish = () => {
        let did = 0;
        for (let pass = 0; pass < 60; pass++) {
            let movedThisPass = false;
            if (waste.length && sendToFoundation({ type: 'waste' })) { movedThisPass = true; did++; }
            for (let i = 0; i < 7; i++) {
                const p = tableau[i];
                if (p.length && sendToFoundation({ type: 'tableau', i, idx: p.length - 1 })) { movedThisPass = true; did++; }
            }
            if (!movedThisPass) break;
        }
        if (!did) { playSound('error'); showToast('solitaire', 'nothing can go up yet'); }
    };

    const drawFromStock = () => {
        pushHistory();
        if (!stock.length) {
            if (!waste.length) { history.pop(); playSound('error'); return; }
            stock = waste.reverse().map(c => ({ ...c, up: false }));
            waste = [];
        } else {
            const c = stock.pop();
            c.up = true;
            waste.push(c);
        }
        sel = null;
        playSound('click');
        render();
    };

    const cardHtml = (c, extra) => c.up
        ? `<div class="sol-card${solIsRed(c.s) ? ' red' : ''}${extra || ''}">
               <span class="sol-corner">${SOL_RANKS[c.r]}${SOL_SUITS[c.s]}</span>
               <span class="sol-pip">${SOL_SUITS[c.s]}</span>
           </div>`
        : `<div class="sol-card back${extra || ''}"></div>`;

    const render = () => {
        statusEl.textContent = won ? `you won in ${moves} moves` : `moves: ${moves}`;
        table.innerHTML = `
            <div class="sol-top">
                <div class="sol-slot" data-stock>${stock.length ? '<div class="sol-card back"></div>' : '<div class="sol-empty">↻</div>'}</div>
                <div class="sol-slot" data-waste>${waste.length ? cardHtml(waste[waste.length - 1]) : '<div class="sol-empty"></div>'}</div>
                <div class="sol-gap"></div>
                ${foundations.map((f, i) => `<div class="sol-slot" data-foundation="${i}">
                    ${f.length ? cardHtml(f[f.length - 1]) : `<div class="sol-empty">${SOL_SUITS[i]}</div>`}
                </div>`).join('')}
            </div>
            <div class="sol-cols">
                ${tableau.map((p, i) => `<div class="sol-col${p.length > 12 ? ' dense' : ''}" data-tableau="${i}" style="--n:${Math.max(1, p.length)}">
                    ${p.length ? p.map((c, idx) => `<div class="sol-stackitem" style="top:calc(var(--stack) * ${idx})" data-card="${i}-${idx}">
                        ${cardHtml(c, sel && sel.from.type === 'tableau' && sel.from.i === i && idx >= sel.from.idx ? ' sel' : '')}
                    </div>`).join('') : '<div class="sol-empty"></div>'}
                </div>`).join('')}
            </div>`;

        table.querySelector('[data-stock]').onclick = drawFromStock;

        const wasteEl = table.querySelector('[data-waste]');
        wasteEl.onclick = () => {
            if (!waste.length) return;
            if (sel && sel.from.type === 'waste') { sel = null; render(); return; }
            sel = { from: { type: 'waste' }, cards: [waste[waste.length - 1]] };
            render();
        };
        wasteEl.ondblclick = () => sendToFoundation({ type: 'waste' });
        if (sel && sel.from.type === 'waste') wasteEl.querySelector('.sol-card')?.classList.add('sel');

        table.querySelectorAll('[data-foundation]').forEach(el => {
            el.onclick = () => {
                const i = +el.dataset.foundation;
                if (sel) return tryMove({ type: 'foundation', i });
                if (foundations[i].length) {
                    sel = { from: { type: 'foundation', i }, cards: [foundations[i][foundations[i].length - 1]] };
                    render();
                }
            };
        });

        table.querySelectorAll('[data-tableau]').forEach(el => {
            const i = +el.dataset.tableau;
            el.onclick = (e) => {
                const item = e.target.closest('[data-card]');
                // clicking the empty part of a column always means "drop here"
                if (sel && (!item || sel.from.type !== 'tableau' || sel.from.i !== i)) return tryMove({ type: 'tableau', i });
                if (!item) { if (sel) { sel = null; render(); } return; }
                const idx = +item.dataset.card.split('-')[1];
                if (!tableau[i][idx].up) { playSound('error'); return; }
                if (sel && sel.from.type === 'tableau' && sel.from.i === i && sel.from.idx === idx) { sel = null; render(); return; }
                sel = { from: { type: 'tableau', i, idx }, cards: tableau[i].slice(idx) };
                render();
            };
            el.ondblclick = (e) => {
                const item = e.target.closest('[data-card]');
                if (!item) return;
                const idx = +item.dataset.card.split('-')[1];
                sel = null;
                sendToFoundation({ type: 'tableau', i, idx });
            };
        });
    };

    body.querySelectorAll('.sol-btn').forEach(b => b.onclick = () => {
        if (b.dataset.act === 'new') { playSound('navigate'); deal(); }
        if (b.dataset.act === 'undo') undo();
        if (b.dataset.act === 'auto') autoFinish();
    });

    deal();
}

// the win animation everybody actually played solitaire for
function solitaireCascade(win) {
    const layer = document.createElement('div');
    layer.className = 'sol-cascade';
    document.body.appendChild(layer);
    const rect = win ? win.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth };
    let launched = 0;
    const timer = setInterval(() => {
        if (launched++ >= 40) { clearInterval(timer); setTimeout(() => layer.remove(), 4000); return; }
        const c = document.createElement('div');
        const s = Math.floor(Math.random() * 4);
        c.className = `sol-card sol-fall${solIsRed(s) ? ' red' : ''}`;
        c.innerHTML = `<span class="sol-corner">${SOL_RANKS[1 + Math.floor(Math.random() * 13)]}${SOL_SUITS[s]}</span>`;
        const startX = rect.left + Math.random() * Math.max(60, rect.width);
        c.style.left = `${startX}px`;
        c.style.top = `${rect.top + 40}px`;
        c.style.setProperty('--dx', `${(Math.random() - 0.5) * 700}px`);
        c.style.setProperty('--rot', `${(Math.random() - 0.5) * 900}deg`);
        layer.appendChild(c);
        setTimeout(() => c.remove(), 3200);
    }, 90);
}

// ===================================================================
// jokerz 98 — the poker roguelike, loaded on demand
//
// It is by far the biggest thing on this site, so it stays out of the
// initial page load and only arrives when somebody actually opens it.
// ===================================================================
let jkLoading = null;
function jkLoadScripts() {
    if (window.startJokerz) return Promise.resolve();
    if (jkLoading) return jkLoading;
    const load = LAZY.load;
    // content first: the engine reads JKZ at definition time
    jkLoading = load('games/jokerz/jokerz-data.js')
        .then(() => load('games/jokerz/jokerz-fx.js'))
        .then(() => load('games/jokerz/jokerz.js'));
    return jkLoading;
}

// a game that was never saved for offline, asked for with the cable out
function lazyFail(msg) {
    return '<div class="bj-loading">' + (navigator.onLine === false
        ? 'you are offline, and this one was never saved on this machine. open it once with the cable in, bradar.' : msg) + '</div>';
}

function replaceLazyWindow(win, launch) {
    if (!win.isConnected || !win.id) return;
    if (window.WEB && typeof WEB.replaceWindow === 'function') return WEB.replaceWindow(win, launch);
    closeAppWindow(win.id);
    return launch();
}

function openJokerz() {
    if (window.startJokerz) { startJokerz(); return; }
    const { body, win } = createAppWindow('jokerz 98', { icon: 'casino', width: 320 });
    body.innerHTML = '<div class="bj-loading">clocking in...</div>';
    jkLoadScripts().then(() => {
        replaceLazyWindow(win, () => startJokerz());
    }).catch(() => {
        body.innerHTML = lazyFail('could not load the game files bradar');
    });
}

// ===================================================================
// sir, we have a troll problem — tower defense for up to four, loaded on
// demand. It is a netplay game, so it comes in through the lobby's loader.
// ===================================================================
function tgLoadScripts() {
    if (window.startTrollProblem) return Promise.resolve();
    return npLoadScripts().then(() => Netplay.loadGame('trollproblem'));
}

function openTrollProblem() {
    if (window.startTrollProblem) { startTrollProblem(); return; }
    const { body, win } = createAppWindow('sir, we have a troll problem', { icon: 'castle', width: 320 });
    body.innerHTML = '<div class="bj-loading">sharpening swords...</div>';
    tgLoadScripts().then(() => {
        replaceLazyWindow(win, () => startTrollProblem());
    }).catch(() => {
        body.innerHTML = lazyFail('could not load the game files bradar');
    });
}

// ===================================================================
// trailz 98 — light cycles for up to eight, through the lobby's loader
// ===================================================================
function tzLoadScripts() {
    if (window.startTrailz) return Promise.resolve();
    return npLoadScripts().then(() => Netplay.loadGame('trailz'));
}

function openWaveShaper() {
    if (window.startWaveShaper) { startWaveShaper(); return; }
    const { body, win } = createAppWindow('waveshaper 98', { icon: 'monitoring', width: 320 });
    body.innerHTML = '<div class="bj-loading">tuning the wave...</div>';
    LAZY.load('games/waveshaper/waveshaper-window.js').then(() => {
        replaceLazyWindow(win, () => startWaveShaper());
    }).catch(() => { body.innerHTML = lazyFail('the wave would not open bradar'); });
}

function openHarborMaster() {
    if (window.startHarborMaster) { startHarborMaster(); return; }
    const { body, win } = createAppWindow('harbor master 98', { icon: 'explore', width: 320 });
    body.innerHTML = '<div class="bj-loading">raising the harbor chart...</div>';
    LAZY.load('games/harbor-master/harbor-window.js').then(() => {
        replaceLazyWindow(win, () => startHarborMaster());
    }).catch(() => { body.innerHTML = lazyFail('the harbor would not open bradar'); });
}

// battleship 98: against the bot or one on one; the lobby's loader brings it,
// so it is registered for online play however it was opened first
function openBattleship() {
    if (window.startBattleship) { startBattleship(); return; }
    const { body, win } = createAppWindow('battleship 98', { icon: 'explore', width: 320 });
    body.innerHTML = '<div class="bj-loading">launching the fleet...</div>';
    npLoadScripts().then(() => Netplay.loadGame('battleship')).then(() => {
        replaceLazyWindow(win, () => startBattleship());
    }).catch(() => { body.innerHTML = lazyFail('the fleet would not leave port. try again?'); });
}

// games/classics.js
function openClassic(k, o) { (window.openClassicNow ? Promise.resolve() : LAZY.load('games/classics.js')).then(() => openClassicNow(k, o)); }

function openRiftRumble() {
    if (window.startRiftRumble) { startRiftRumble(); return; }
    const { body, win } = createAppWindow('Brawlz 98', { icon: 'sports_esports', width: 320 });
    body.innerHTML = '<div class="bj-loading">booting brawlz.exe...</div>';
    npLoadScripts().then(() => Netplay.loadGame('riftrumble')).then(() => {
        replaceLazyWindow(win, () => startRiftRumble());
    }).catch(() => { body.innerHTML = lazyFail('the rift would not open. try again?'); });
}

// blastz 98: guns, knockback and falling off, through the lobby's loader
function openBlastz() {
    if (window.startBlastz) { startBlastz(); return; }
    const { body, win } = createAppWindow('blastz 98', { icon: 'celebration', width: 320 });
    body.innerHTML = '<div class="bj-loading">loading blastz.exe...</div>';
    npLoadScripts().then(() => Netplay.loadGame('blastz')).then(() => {
        replaceLazyWindow(win, () => startBlastz());
    }).catch(() => { body.innerHTML = lazyFail('blastz would not load. try again?'); });
}

function openTankz() {
    if (window.startTankz) { startTankz(); return; }
    const { body, win } = createAppWindow('tankz 98', { icon: 'rocket_launch', width: 320 });
    body.innerHTML = '<div class="bj-loading">digging the maze...</div>';
    npLoadScripts().then(() => Netplay.loadGame('tankz')).then(() => {
        replaceLazyWindow(win, () => startTankz());
    }).catch(() => { body.innerHTML = lazyFail('the maze would not open bradar'); });
}

function openTrailz() {
    if (window.startTrailz) { startTrailz(); return; }
    const { body, win } = createAppWindow('trailz 98', { icon: 'bolt', width: 320 });
    body.innerHTML = '<div class="bj-loading">laying down the grid...</div>';
    tzLoadScripts().then(() => {
        replaceLazyWindow(win, () => startTrailz());
    }).catch(() => {
        body.innerHTML = lazyFail('the grid would not open bradar');
    });
}

// ===================================================================
// become user — branching interactive drama, lazy-loaded like the rest
// ===================================================================
let buLoading = null;
function buLoadScripts() {
    if (window.startBecomeUser) return Promise.resolve();
    if (buLoading) return buLoading;
    const load = LAZY.load;
    buLoading = load('games/become-user/become-user-data.js').then(() => load('games/become-user/become-user.js'));
    return buLoading;
}

function openBecomeUser() {
    if (window.startBecomeUser) { startBecomeUser(); return; }
    const { body, win } = createAppWindow('become user', { icon: 'movie', width: 320 });
    body.innerHTML = '<div class="bj-loading">booting 1999...</div>';
    buLoadScripts().then(() => {
        replaceLazyWindow(win, () => startBecomeUser());
    }).catch(() => {
        body.innerHTML = lazyFail('could not load the story files bradar');
    });
}

// ===================================================================
// wizardz 98 + netplay — the multiplayer half of the site, loaded on
// demand like every other game. netplay.js comes first: the lobby owns
// the game catalogue, and wizardz registers itself into it on arrival.
// ===================================================================
let npLoading = null;
function npLoadScripts() {
    if (window.Netplay) return Promise.resolve();
    if (npLoading) return npLoading;
    npLoading = LAZY.load('games/netplay.js');
    return npLoading;
}

// Persistent parties are independent of game and Messenger window cleanup.
let messengerLoading = null;
function openMessenger98(opts) {
    if (window.startMessenger98) { startMessenger98(opts); return Promise.resolve(); }
    if (!messengerLoading) messengerLoading = npLoadScripts()
        .then(() => LAZY.load('games/party/party.js'))
        .then(() => new Promise((resolve, reject) => {
            if (document.getElementById('ms98-style')) { resolve(); return; }
            const link = document.createElement('link'); link.id = 'ms98-style';
            link.rel = 'stylesheet'; link.href = 'games/party/messenger.css';
            link.onload = resolve; link.onerror = () => { link.remove(); reject(new Error('Messenger98 stylesheet unavailable')); };
            document.head.appendChild(link);
        }))
        .then(() => LAZY.load('games/party/messenger.js'))
        .catch(err => { messengerLoading = null; throw err; });
    return messengerLoading.then(() => startMessenger98(opts)).catch(err => {
        showToast('Messenger98', 'Could not load Messenger98: ' + err.message);
    });
}

// the lobby on its own — pick a game, make a code, hand it to a friend
function openNetplay(opts) {
    if (window.Netplay) { Netplay.openLobby(opts || {}); return; }
    const { body, win } = createAppWindow('multiplayer lobby', { icon: 'group', width: 320 });
    body.innerHTML = '<div class="bj-loading">dialling up...</div>';
    npLoadScripts().then(() => {
        replaceLazyWindow(win, () => Netplay.openLobby(opts || {}));
    }).catch(() => {
        body.innerHTML = lazyFail('could not load the netplay files bradar');
    });
}

// A stored invitation triggers a restore attempt, never a public lobby listing.
try {
    if (localStorage.getItem('mrhakan98-party-resume')) setTimeout(() => openMessenger98(), 0);
} catch (_) { /* Storage can be disabled; manual Messenger use still works. */ }

function wzLoadScripts() {
    if (window.startWizardz) return Promise.resolve();
    return npLoadScripts().then(() => Netplay.loadGame('wizardz'));
}

// ---------- echoes of the tide ----------
let etLoading = null;
function etLoadScripts() {
    if (window.startEchoes) return Promise.resolve();
    if (etLoading) return etLoading;
    const load = LAZY.load;
    // data first: the engine reads RZ at definition time
    etLoading = load('games/echoes/echoes-core.js')
        .then(() => load('games/echoes/echoes-sprites.js'))
        .then(() => load('games/echoes/echoes-world.js'))
        .then(() => load('games/echoes/echoes-data.js'))
        .then(() => load('games/echoes/echoes.js'));
    return etLoading;
}

function openEchoes() {
    if (window.startEchoes) { startEchoes(); return; }
    const { body, win } = createAppWindow('echoes of the tide', { icon: 'explore', width: 320 });
    body.innerHTML = '<div class="bj-loading">charting the tide...</div>';
    etLoadScripts().then(() => {
        replaceLazyWindow(win, () => startEchoes());
    }).catch(() => {
        body.innerHTML = lazyFail('the tide took the charts bradar');
    });
}

function openWizardz(mode) {
    if (window.startWizardz) { startWizardz(mode); return; }
    const { body, win } = createAppWindow('wizardz 98', { icon: 'auto_fix_high', width: 320 });
    body.innerHTML = '<div class="bj-loading">sharpening quills...</div>';
    wzLoadScripts().then(() => {
        replaceLazyWindow(win, () => startWizardz(mode));
    }).catch(() => {
        body.innerHTML = lazyFail('could not load the spellbook bradar');
    });
}

// ---------- dungeonz 98: a co-op raid on the wizardz engine ----------
function dzLoadScripts() {
    if (window.startDungeonz) return Promise.resolve();
    return npLoadScripts().then(() => Netplay.loadGame('dungeonz'));
}

function openDungeonz(mode) {
    if (window.startDungeonz) { startDungeonz(mode); return; }
    const { body, win } = createAppWindow('dungeonz 98', { icon: 'bug_report', width: 320 });
    body.innerHTML = '<div class="bj-loading">lighting the torches...</div>';
    dzLoadScripts().then(() => {
        replaceLazyWindow(win, () => startDungeonz(mode));
    }).catch(() => {
        body.innerHTML = lazyFail('the dungeon would not open bradar');
    });
}

// ---------- age of troll ----------
function aotLoadScripts() {
    if (window.startAgeOfTroll) return Promise.resolve();
    return npLoadScripts().then(() => Netplay.loadGame('ageoftroll'));
}

// ?app=ageoftroll&replay=<code> (or #replay= for a long one): read now, while
// the address still says so, not once the game's scripts have arrived
function aotReplayInUrl() {
    const q = new URLSearchParams(location.search);
    if ((q.get('app') || '').toLowerCase() !== 'ageoftroll') return null;
    return q.get('replay') || new URLSearchParams(location.hash.slice(1)).get('replay');
}

function openAgeOfTroll(mode) {
    if (!mode) { const replay = aotReplayInUrl(); if (replay) mode = { replay }; }
    if (window.startAgeOfTroll) { startAgeOfTroll(mode); return; }
    const { body, win } = createAppWindow('age of troll', { icon: 'castle', width: 320 });
    body.innerHTML = '<div class="bj-loading">dialling up the trolls...</div>';
    aotLoadScripts().then(() => {
        replaceLazyWindow(win, () => startAgeOfTroll(mode));
    }).catch(() => {
        body.innerHTML = lazyFail('the trolls got lost on the way bradar');
    });
}

// ===================================================================
// theme maker — the editor is only useful once, so it loads on demand.
// the engine itself (themes.js) is not lazy: it has to run at boot to put
// the visitor's active theme back on the desktop.
// ===================================================================
let tmLoading = null;
function tmLoadScripts() {
    if (window.openThemeMaker) return Promise.resolve();
    if (tmLoading) return tmLoading;
    const load = LAZY.load;
    tmLoading = load('js/theme-scan.js').then(() => load('js/theme-maker.js'));
    return tmLoading;
}

function launchThemeMaker() {
    if (window.openThemeMaker) { openThemeMaker(); return; }
    const { body, win } = createAppWindow('theme maker', { icon: 'palette', width: 320 });
    body.innerHTML = '<div class="bj-loading">mixing paint...</div>';
    tmLoadScripts().then(() => {
        replaceLazyWindow(win, () => openThemeMaker());
    }).catch(() => {
        body.innerHTML = lazyFail('could not load the theme maker bradar');
    });
}

// ===================================================================
// screensavers — five of them, picked in display properties
// ===================================================================
const SCREENSAVERS = {
    mystify: { name: 'mystify your mind', build: saverMystify },
    starfield: { name: 'starfield simulation', build: saverStarfield },
    pipes: { name: '3d pipes', build: saverPipes },
    flying: { name: 'flying windows', build: saverFlyingWindows },
    logo: { name: 'bouncing mrhakan', build: saverLogo },
    none: { name: '(none)', build: null }
};
const SCREENSAVER_IDLE_MS = 90000;
let screensaverTimer = null;
let screensaverRAF = null;

function getScreensaverId() {
    let id = 'mystify';
    try { id = localStorage.getItem('screensaver') || 'mystify'; } catch (_) { }
    return SCREENSAVERS[id] ? id : 'mystify';
}

function initScreensaver() {
    const reset = () => {
        clearTimeout(screensaverTimer);
        if (getScreensaverId() === 'none') return;
        screensaverTimer = setTimeout(() => {
            if (document.getElementById('boot-screen') || document.getElementById('bsod-screen') || document.body.classList.contains('concert-mode')) return;
            startScreensaver();
        }, SCREENSAVER_IDLE_MS);
    };
    ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'].forEach(ev =>
        document.addEventListener(ev, reset, { passive: true }));
    reset();
}

function startScreensaver(forceId) {
    if (document.getElementById('screensaver')) return;
    const id = forceId || getScreensaverId();
    const saver = SCREENSAVERS[id] && SCREENSAVERS[id].build ? SCREENSAVERS[id] : SCREENSAVERS.mystify;

    const host = document.createElement('div');
    host.id = 'screensaver';
    const cv = document.createElement('canvas');
    host.appendChild(cv);
    document.body.appendChild(host);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = cv.getContext('2d');
    let w, h;
    const resize = () => {
        w = window.innerWidth; h = window.innerHeight;
        cv.width = w * dpr; cv.height = h * dpr;
        cv.style.width = `${w}px`; cv.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const frame = saver.build(ctx, () => w, () => h);
    const loop = () => { frame(); screensaverRAF = requestAnimationFrame(loop); };
    screensaverRAF = requestAnimationFrame(loop);

    // wake on any input, a tick later so the click that started it doesn't kill it
    setTimeout(() => {
        const wake = () => {
            cancelAnimationFrame(screensaverRAF);
            window.removeEventListener('resize', resize);
            host.remove();
            ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach(ev =>
                document.removeEventListener(ev, wake));
        };
        ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach(ev =>
            document.addEventListener(ev, wake, { passive: true }));
    }, 400);
}

// two polygons bouncing around the screen, dragging a trail of past shapes
function saverMystify(ctx, getW, getH) {
    const makeShape = (hue) => ({
        hue,
        pts: Array.from({ length: 4 }, () => ({
            x: Math.random() * getW(), y: Math.random() * getH(),
            dx: (Math.random() * 2 + 1.4) * (Math.random() < .5 ? -1 : 1),
            dy: (Math.random() * 2 + 1.4) * (Math.random() < .5 ? -1 : 1)
        })),
        trail: []
    });
    const shapes = [makeShape(300), makeShape(150)];
    let t = 0;
    return () => {
        const w = getW(), h = getH();
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        t += 0.4;
        shapes.forEach((s, si) => {
            s.pts.forEach(p => {
                p.x += p.dx; p.y += p.dy;
                if (p.x < 0 || p.x > w) { p.dx *= -1; p.x = Math.max(0, Math.min(p.x, w)); }
                if (p.y < 0 || p.y > h) { p.dy *= -1; p.y = Math.max(0, Math.min(p.y, h)); }
            });
            s.trail.push(s.pts.map(p => ({ x: p.x, y: p.y })));
            if (s.trail.length > 12) s.trail.shift();
            s.trail.forEach((poly, i) => {
                const hue = (s.hue + t + i * 6) % 360;
                ctx.strokeStyle = `hsl(${hue} 100% ${30 + (i / s.trail.length) * 45}%)`;
                ctx.lineWidth = si === 0 ? 2 : 1.5;
                ctx.beginPath();
                poly.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
                ctx.closePath();
                ctx.stroke();
            });
        });
    };
}

// the one that made everyone feel like they were on the enterprise
function saverStarfield(ctx, getW, getH) {
    const respawn = (s) => { s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; s.z = 1; };
    const stars = Array.from({ length: 700 }, () => {
        const s = {};
        respawn(s);
        s.z = Math.random();
        return s;
    });
    return () => {
        const w = getW(), h = getH(), cx = w / 2, cy = h / 2;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        stars.forEach(s => {
            const pz = s.z;
            s.z -= 0.007;
            if (s.z <= 0.02) { respawn(s); return; }
            const x = cx + (s.x / s.z) * cx;
            const y = cy + (s.y / s.z) * cy;
            // a star that has flown past the edge is gone — recycle it now
            // instead of letting it drift off-screen for the next ten seconds
            if (x < 0 || x > w || y < 0 || y > h) { respawn(s); return; }
            const near = 1 - s.z;
            ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, 0.45 + near * 0.55)})`;
            ctx.lineWidth = Math.max(1, near * 3);
            ctx.beginPath();
            // far stars are dots, close ones streak — that's the warp effect
            ctx.moveTo(cx + (s.x / pz) * cx, cy + (s.y / pz) * cy);
            ctx.lineTo(x, y);
            ctx.stroke();
        });
    };
}

// pipes that crawl the screen and turn at random — the office legend
function saverPipes(ctx, getW, getH) {
    const CELL = 26;
    let cols, rows, grid, pipes;
    const COLORS = ['#00d0ff', '#ff3ea5', '#0df259', '#ffd400', '#ff6a00', '#b46cff'];
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    const spawn = () => ({
        x: Math.floor(Math.random() * cols),
        y: Math.floor(Math.random() * rows),
        d: Math.floor(Math.random() * 4),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        life: 0
    });
    const setup = () => {
        cols = Math.ceil(getW() / CELL);
        rows = Math.ceil(getH() / CELL);
        grid = new Set();
        pipes = [spawn(), spawn(), spawn()];
        ctx.fillStyle = '#0b0b16';
        ctx.fillRect(0, 0, getW(), getH());
    };
    setup();

    let tick = 0;
    return () => {
        tick++;
        // slow the crawl down so it reads as pipes, not static
        if (tick % 2) return;
        if (grid.size > cols * rows * 0.72) setup();

        pipes.forEach((p, i) => {
            const fromX = p.x * CELL + CELL / 2, fromY = p.y * CELL + CELL / 2;
            // turn now and then, and always turn if the way ahead is taken
            let tries = 0;
            let nd = p.d;
            while (tries < 8) {
                if (tries > 0 || Math.random() < 0.22) nd = Math.floor(Math.random() * 4);
                const nx = p.x + DIRS[nd][0], ny = p.y + DIRS[nd][1];
                if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !grid.has(`${nx},${ny}`)) break;
                tries++;
            }
            if (tries >= 8) { pipes[i] = spawn(); return; }
            const turned = nd !== p.d;
            p.d = nd;
            p.x += DIRS[nd][0];
            p.y += DIRS[nd][1];
            p.life++;
            grid.add(`${p.x},${p.y}`);
            const toX = p.x * CELL + CELL / 2, toY = p.y * CELL + CELL / 2;

            ctx.strokeStyle = p.color;
            ctx.lineWidth = 9;
            ctx.lineCap = 'round';
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.moveTo(fromX, fromY);
            ctx.lineTo(toX, toY);
            ctx.stroke();
            // a ball joint only where the pipe actually turns, like the real thing
            if (turned) {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(fromX, fromY, 7, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.shadowBlur = 0;
            if (p.life > 60 && Math.random() < 0.02) pipes[i] = spawn();
        });
    };
}

// windows logos flying at your face out of the void
function saverFlyingWindows(ctx, getW, getH) {
    const make = () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() * 0.9 + 0.1 });
    const flags = Array.from({ length: 55 }, make);
    const drawFlag = (x, y, size) => {
        const g = size / 2, gap = Math.max(1, size * 0.07);
        const quads = [['#ff3b30', 0, 0], ['#0df259', 1, 0], ['#00a2ff', 0, 1], ['#ffd400', 1, 1]];
        quads.forEach(([c, qx, qy]) => {
            ctx.fillStyle = c;
            ctx.fillRect(x + qx * (g + gap), y + qy * (g + gap), g, g);
        });
    };
    return () => {
        const w = getW(), h = getH(), cx = w / 2, cy = h / 2;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        flags
            .sort((a, b) => b.z - a.z)
            .forEach(f => {
                f.z -= 0.006;
                if (f.z <= 0.04) { Object.assign(f, make()); f.z = 1; }
                const size = (1 / f.z) * 17;
                const x = cx + (f.x / f.z) * cx - size / 2;
                const y = cy + (f.y / f.z) * cy - size / 2;
                if (x < -size || x > w || y < -size || y > h) return;
                drawFlag(x, y, size);
            });
    };
}

// the original: the site logo bouncing around waiting to hit a corner
function saverLogo(ctx, getW, getH) {
    const img = new Image();
    img.src = 'src/troll/troll5.png';
    const colors = ['#0df259', '#ff00ff', '#ffff00', '#00ffff', '#ff6600'];
    let x = 80, y = 80, dx = 2.4, dy = 1.9, ci = 0, corners = 0;
    const W = 190, H = 130;
    return () => {
        const w = getW(), h = getH();
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        x += dx; y += dy;
        let hitX = false, hitY = false;
        if (x <= 0 || x + W >= w) { dx *= -1; hitX = true; x = Math.max(0, Math.min(x, w - W)); }
        if (y <= 0 || y + H >= h) { dy *= -1; hitY = true; y = Math.max(0, Math.min(y, h - H)); }
        if (hitX || hitY) ci = (ci + 1) % colors.length;
        if (hitX && hitY) corners++;
        const c = colors[ci];
        if (img.complete && img.naturalWidth) {
            ctx.drawImage(img, x + W / 2 - 40, y, 80, 80);
        }
        ctx.fillStyle = c;
        ctx.font = 'bold 26px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.shadowColor = c;
        ctx.shadowBlur = 14;
        ctx.fillText('mrhakan 98', x + W / 2, y + H - 8);
        ctx.shadowBlur = 0;
        if (corners) {
            ctx.fillStyle = '#666';
            ctx.font = '12px monospace';
            ctx.fillText(`corner hits: ${corners}`, w / 2, h - 18);
        }
    };
}

// ===================================================================
// defrag.exe lives in defrag.js now — it grew a real disk underneath
// it (the files this page actually downloaded, at the sizes they
// actually weigh) and stopped fitting in with the small toys.
// ===================================================================

// ===================================================================
// find: files — search every app, page, game and toy on this site
// ===================================================================
function siteSearchIndex() {
    return [
        ['about me', 'section', () => showSection('home'), 'home bio profile intro'],
        ['my work', 'section', () => showSection('github'), 'projects repos github portfolio'],
        ['games & apps', 'section', () => showSection('playground'), 'daily games apps arcade experiments tools labs'],
        ['cool links', 'section', () => showSection('links'), 'bookmarks friends sites'],
        ['guestbook', 'section', () => showSection('guestbook'), 'sign comment message'],
        ['devlog.txt', 'document', () => openDevlog(), 'blog posts writing journal news'],
        ['now.txt', 'document', () => openNowPage(), 'current lately status'],
        ['uses.txt', 'document', () => openUsesPage(), 'setup gear hardware software'],
        ['colophon.txt', 'document', () => openColophon(), 'built with credits tech'],
        ['changelog.txt', 'document', () => openChangelog(), 'versions history updates'],
        ['blogroll.txt', 'document', () => openFriends(), 'friends links webring'],
        ['88x31 buttons', 'document', () => openButtonWall(), 'badge banner link to me'],
        ['the shrine', 'document', () => openShrine(), 'favourites love'],
        ['my internet life', 'document', () => openInternetHistory(), 'timeline history nostalgia'],
        ['site map', 'document', () => openSiteMap(), 'index everything'],
        ['rss feed', 'document', () => window.open('feed.xml', '_blank', 'noopener'), 'subscribe atom xml'],
        ['json feed', 'document', () => window.open('feed.json', '_blank', 'noopener'), 'subscribe jsonfeed json reader'],
        ['favorites', 'settings', () => { if (window.WEB) WEB.toggleFavouritesMenu(); }, 'bookmarks saved starred pages'],
        ['tic tac toe', 'game', () => openTicTacToe(), 'noughts crosses xo minimax unbeatable'],
        ['rock paper scissors', 'game', () => openRPS(), 'roshambo throw hand ai pattern'],
        ['hangman', 'game', () => openHangman(), 'word guess letters gallows'],
        ['simon', 'game', () => openSimon(), 'memory colours sequence tones'],
        ['2048', 'game', () => open2048(), 'tiles slide merge puzzle numbers'],
        ['tetris', 'game', () => openTetris(), 'blocks lines rotate tetromino'],
        ['breakout', 'game', () => openBreakout(), 'bricks paddle ball arkanoid'],
        ['whack a troll', 'game', () => openWhack(), 'mole hammer reflex speed'],
        ['adopt.exe', 'toy', () => openPet(), 'pet tamagotchi adoptable virtual creature feed'],
        ['oneko', 'toy', () => toggleNeko(), 'cat cursor chase follow neko'],
        ['blinkie maker', 'toy', () => openBlinkieMaker(), 'gif badge 150x20 generator graphics'],
        ['stamps', 'toy', () => openStampShelf(), 'stamp shelf 99x56 collection graphics'],
        ['awards', 'document', () => openAwards(), 'cool site of the day badge prize'],
        ['directory', 'document', () => openDirectory(), 'yahoo categories links sorted by hand'],
        ['scandisk', 'program', () => openScanDisk(), 'disk surface scan clusters errors'],
        ['setup', 'program', () => openSetup(), 'install wizard progress estimate'],
        ['download more ram', 'program', () => openMoreRam(), 'memory joke 99 percent'],
        ['antivirus 98', 'program', () => openVirusScan(), 'virus scan threats bonzi clippy'],
        ['enter network password', 'program', () => openNetworkPassword(), 'login dialup hunter2 microsoft networking'],
        ['sound board', 'toy', () => openSoundBoard(), 'sounds effects ding error startup'],
        ['moon.exe', 'toy', () => openMoon(), 'moon phase lunar almanac'],
        ['world clock', 'toy', () => openWorldClock(), 'timezones time cities utc'],
        ['biorhythm', 'toy', () => openBiorhythm(), 'physical emotional intellectual cycles pseudoscience'],
        ['love calculator', 'toy', () => openLoveCalc(), 'names percentage compatibility'],
        ['cowsay', 'toy', () => openCowsay(), 'ascii art cow tux speech bubble'],
        ['dice', 'toy', () => openDice(), 'd20 roll coin flip random'],
        ['surprise me', 'toy', () => surpriseMe(), 'random page shuffle anything'],
        ['rate this site', 'toy', () => openRating(), 'stars five rating review'],
        ['status bar scroller', 'toy', () => toggleStatusScroller(), 'window.status marquee crawl'],
        ['cursor trail', 'toy', () => toggleCursorTrail(), 'mouse rainbow dots follow'],
        ['echoes of the tide', 'game', () => openEchoes(), 'rpg grimdark leviathan nemesis drowned lords faction dungeon dredging fishing smithing forge realms sanity tide lore'],
        ['jokerz 98', 'game', () => openJokerz(), 'poker roguelike deckbuilder cards office deadlines plug-ins macros patches catalogue'],
        ['sir, we have a troll problem', 'game', () => openTrollProblem(), 'tower defense td orcs trolls waves towers maze path lives upgrade crystals strategy'],
        ['become user', 'game', () => openBecomeUser(), 'interactive drama story branching choices adventure narrative visual novel qte flowchart endings 1999 y2k androids'],
        ['wizardz 98', 'game', () => openWizardz(), 'wizard duel multiplayer 1v1 2v2 3v3 4v4 teams maps loadout id preset spells drawing sigils glyphs magic fireball online invite code avatar customise grimoire 3d shooter tps third person ps1 playstation low poly'],
        ['wizardz: 1 v bot', 'game', () => openWizardz('bot'), 'single player bot ai machine opponent practice cpu computer duel wizard roster'],
        ['age of troll', 'game', () => openAgeOfTroll(), 'age of war strategy lane base turrets units ages trolls emoji multiplayer 1v1 bot long game rts'],
        ['Brawlz 98', 'game', () => openRiftRumble(), 'brawlz platform fighter smash brawlhalla cursed emoji troll 2d pixel multiplayer 1v1 2v2 arena'],
        ['tankz 98', 'game', () => openTankz(), 'tanks maze bouncing shells ricochet top down local 3 player same keyboard bots multiplayer online'],
        ['trailz 98', 'game', () => openTrailz(), 'light cycles tron lightcycle trails walls grid neon racing bots multiplayer 8 player 3d'],
        ['blastz 98', 'game', () => openBlastz(), 'blastz guns shooter knockback platform push off lives crates bombs 2d multiplayer 4 player local bots'],
        ['harbor master 98', 'game', () => openHarborMaster(), 'harbor port ships docking traffic control route waypoints berth maritime sea patron joe cool sahur'],
        ['battleship 98', 'game', () => openBattleship(), 'battleship amiral batti sea navy ships grid bot online multiplayer'],
        ...[['okey 98', 'okey', 'okey 101 rummy tiles'], ['kartz 98', 'kartz', 'batak king pisti cards'], ['tavla 98', 'tavla', 'backgammon dice'], ['lava & tide 98', 'lavatide', 'fireboy watergirl co-op platformer'], ['popz 98', 'popz', 'bubble trouble pang co-op'], ['gold claw 98', 'goldclaw', 'gold miner hook'], ['pizza shift 98', 'pizzashift', 'papa pizzeria cooking'], ['learn to glide 98', 'learntoglide', 'learn to fly penguin'], ['block roll 98', 'blockroll', 'bloxorz block puzzle'], ['deep drill 98', 'deepdrill', 'motherload mining'], ['bridge3d', 'bridge3d', 'bridge 3d ship simulator maritime strait istanbul canakkale ecdis radar navigation multiplayer'], ['f-mega', 'fmega', 'race car duel anime manga 3d split screen'],
            ['freecell 98', 'freecell', 'solitaire patience'], ['spider solitaire 98', 'spider', 'solitaire patience'], ['hearts 98', 'hearts', 'cards queen spades moon'], ['poker 98', 'poker', 'cards texas holdem hold em chips bluff tournament online'], ['21 98', 'twentyone', 'blackjack twenty one 21 cards shoe dealer online'], ['slopez 98', 'slopez', 'ski snow avalanche slalom'], ['splitz 98', 'splitz', 'sparks walls split area'],
            ['bombz 98', 'bombz', 'bombs maze beetles clockwork'], ['lobz 98', 'lobz', 'artillery cannon craters turns'], ['arrowz 98', 'arrowz', 'archery bow arrow'], ['scribblez 98', 'scribblez', 'draw track fox tray notebook pencil'], ['chainz 98', 'chainz', 'marbles cannon clockwork chain']].map(([n, k, w]) => [n, 'game', () => openClassic(k), w]),
        ['waveshaper 98', 'game', () => openWaveShaper(), 'wave square triangle vector four buttons reflex gamepad controller'],
        ['dungeonz 98', 'game', () => openDungeonz(), 'dungeon raid coop co-op party boss minions level up skills checkpoint shrine 3d ps1 wizard bots multiplayer 4 player'],
        ['age of troll: 1 v bot', 'game', () => openAgeOfTroll('bot'), 'age of war single player bot ai practice cpu computer strategy trolls'],
        ['Messenger98', 'app', () => openMessenger98(), 'messenger party persistent friends private messages chat multiplayer'],
        ['multiplayer lobby', 'game', () => openNetplay(), 'online netplay invite code join host friend peer to peer lobby chat versus'],
        ['solitaire', 'game', () => openSolitaire(), 'klondike cards patience'],
        ['minesweeper', 'game', () => openMinesweeper(), 'mines bombs flags'],
        ['snake', 'game', () => openSnake(), 'nokia arcade'],
        ['pong', 'game', () => openPong(), 'tennis arcade'],
        ['which track are you?', 'game', () => openQuiz(), 'quiz personality test'],
        ['trophy room', 'game', () => startMenuAction('trophies'), 'trophies achievements unlocks records high scores best time played share'],
        ['downloads 98', 'program', () => startMenuAction('downloads'), 'downloads releases download apps exe installer get latest version github stats'],
        ['install mrhakan 98', 'program', () => installSite(), 'install app pwa desktop home screen offline'],
        ['magic 8-ball', 'toy', () => openMagic8Ball(), 'fortune answers'],
        ['visitor poll', 'toy', () => openPoll(), 'vote survey'],
        ['web ring', 'toy', () => openWebRing(), 'neighbours sites'],
        ['notepad', 'program', () => openNotepad(), 'text editor write'],
        ['calculator', 'program', () => openCalculator(), 'math sums'],
        ['ms-dos prompt', 'program', () => openTerminal(), 'cmd shell console command'],
        ['paint', 'program', () => openPaint(), 'draw mspaint canvas'],
        ['character map', 'program', () => openCharMap(), 'symbols unicode ascii'],
        ['clock', 'program', () => openClock(), 'time analog'],
        ['my computer', 'program', () => openMyComputer(), 'drives explorer files'],
        ['recycle bin', 'program', () => openRecycleBin(), 'trash deleted'],
        ['dial-up networking', 'program', () => openDialUp(), 'modem connect internet 56k'],
        ['task manager', 'program', () => openTaskManager(), 'processes kill ctrl alt del'],
        ['defrag.exe', 'program', () => openDefrag(), 'disk defragmenter drive c blocks'],
        ['my documents', 'folder', () => openDocuments(), 'saves backup export import game progress'],
        ['display properties', 'settings', () => openControlPanel(), 'wallpaper theme screensaver background'],
        ['theme maker', 'settings', () => launchThemeMaker(), 'theme editor customize colours css skin publish share events schedule music upload scanner'],
        ['system properties', 'settings', () => openSystemProperties(), 'specs about pc'],
        ['equalizer', 'settings', () => openEqualizer(), 'audio bands sound'],
        ['oscilloscope', 'settings', () => openOscilloscope(), 'waveform visualiser'],
        ['site statistics', 'settings', () => openSiteStats(), 'hits visitors counter'],
        ['keyboard shortcuts', 'settings', () => showShortcuts(), 'keys hotkeys'],
        ['screensaver', 'settings', () => startScreensaver(), 'mystify starfield pipes flying windows idle'],
        ['reset all effects', 'settings', () => resetAllModes(), 'clear undo normal']
    ].map(([name, kind, act, keywords]) => ({ name, kind, act, keywords }));
}

// the corpus behind "files containing text". The dialog has said that
// since 1998 and only ever matched file names, which is a lie a search box
// should not be telling. This reads the writing itself — every devlog post,
// every slash page, every changelog line — and is built once per session.
let textCorpus = null;
async function siteTextIndex() {
    if (textCorpus) return textCorpus;
    const docs = [];
    const add = (title, kind, text, act) => {
        const t = String(text || '').trim();
        if (t) docs.push({ title, kind, text: t, low: t.toLowerCase(), act });
    };
    try {
        const posts = await loadPosts();
        add('devlog', 'devlog', posts.intro, () => openDevlog());
        posts.posts.forEach(p => add(p.title, 'devlog post', p.title + '. ' + p.body.join(' '),
            () => openDevlog(p.id)));
    } catch (e) { }
    try {
        const d = await loadSiteData();
        if (d.now) add('now.txt', 'document',
            d.now.intro + ' ' + d.now.sections.map(x => x.title + ' ' + x.items.join(' ')).join(' '), openNowPage);
        if (d.uses) add('uses.txt', 'document',
            d.uses.intro + ' ' + d.uses.groups.map(x => x.title + ' ' + x.items.join(' ')).join(' '), openUsesPage);
        if (d.colophon) add('colophon.txt', 'document',
            d.colophon.intro + ' ' + d.colophon.lines.join(' '), openColophon);
        if (d.shrine) add('the shrine', 'document', JSON.stringify(d.shrine).replace(/["{}\[\],]/g, ' '), openShrine);
        (d.history || []).forEach(h => add(h.year || 'my internet life', 'timeline',
            JSON.stringify(h).replace(/["{}\[\],]/g, ' '), openInternetHistory));
        (d.changelog || []).forEach(v => add('v' + v.version, 'changelog',
            v.changes.join(' '), openChangelog));
    } catch (e) { }
    textCorpus = docs;
    return docs;
}

// a window of text around the first hit, so a result explains itself
function findSnippet(doc, q) {
    const i = doc.low.indexOf(q);
    if (i === -1) return '';
    const from = Math.max(0, i - 42), to = Math.min(doc.text.length, i + q.length + 78);
    const pre = (from > 0 ? '…' : '') + doc.text.slice(from, i);
    const hit = doc.text.slice(i, i + q.length);
    const post = doc.text.slice(i + q.length, to) + (to < doc.text.length ? '…' : '');
    return escapeHtml(pre) + '<mark>' + escapeHtml(hit) + '</mark>' + escapeHtml(post);
}

function openFindFiles(initialQuery) {
    const { body } = createAppWindow('find: files containing text', { icon: 'search', width: 400 });
    const index = siteSearchIndex();
    let corpus = [];
    body.innerHTML = `
        <div class="find-bar">
            <label>named:</label>
            <input class="bevel-in find-input" data-q placeholder="type anything..." autocomplete="off" spellcheck="false">
        </div>
        <div class="find-results bevel-in" data-results></div>
        <div class="find-foot" data-count></div>`;

    const input = body.querySelector('[data-q]');
    const results = body.querySelector('[data-results]');
    const count = body.querySelector('[data-count]');

    const search = () => {
        const q = input.value.trim().toLowerCase();
        const hits = q
            ? index.filter(e => e.name.toLowerCase().includes(q) || e.keywords.includes(q) ||
                q.split(/\s+/).every(w => (e.name + ' ' + e.keywords + ' ' + e.kind).includes(w)))
            : index;
        // two words is too short to be interesting in running prose, and the
        // name list already answers those
        const inText = q.length >= 3 ? corpus.filter(d => d.low.includes(q)).slice(0, 12) : [];
        const rows = hits.length
            ? hits.map(e => `<button class="find-row" data-i="${index.indexOf(e)}">
                    <span class="find-name">${escapeHtml(e.name)}</span>
                    <span class="find-kind">${escapeHtml(e.kind)}</span>
                </button>`).join('')
            : (inText.length ? '' : '<div class="find-empty">no files found matching your search. try "game", "paint", "rss".</div>');
        const textRows = inText.length
            ? `<div class="find-group">text found in ${inText.length} document(s)</div>` +
            inText.map((d, i) => `<button class="find-row find-row-text" data-t="${i}">
                    <span class="find-name">${escapeHtml(d.title)}</span>
                    <span class="find-kind">${escapeHtml(d.kind)}</span>
                    <span class="find-snip">${findSnippet(d, q)}</span>
                </button>`).join('')
            : '';
        results.innerHTML = rows + textRows;
        count.textContent = `${hits.length + inText.length} item(s) found` +
            (q.length >= 3 && !corpus.length ? ' · reading the documents…' : '');
        results.querySelectorAll('.find-row[data-i]').forEach(r => r.onclick = () => {
            playSound('navigate');
            index[+r.dataset.i].act();
        });
        results.querySelectorAll('.find-row[data-t]').forEach(r => r.onclick = () => {
            playSound('navigate');
            const d = inText[+r.dataset.t];
            if (d && d.act) d.act();
        });
    };

    // the prose loads in the background; the name search never waits for it
    siteTextIndex().then(c => { corpus = c; search(); }).catch(() => { });

    input.addEventListener('input', search);
    input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { const f = results.querySelector('.find-row'); if (f) f.click(); }
    });
    if (initialQuery) input.value = initialQuery;
    search();
    setTimeout(() => input.focus(), 50);
}

// ===================================================================
// BECOME USER — engine and presentation
//
// walks the node graph in become-user-data.js and renders it. it knows
// nothing about the story: every scene, branch, ending and piece of
// dialogue lives in the data file, so the story can be rewritten without
// touching a line of this.
//
// the scene is a 2d canvas (backdrop layers, programs drawn as little 98
// windows, the things an inspect scene talks about drawn as desktop
// icons) and the dialogue, choices and timers are dom under it, dressed
// as the dialogs and message boxes of the desktop it is running on.
//
// fairness rules for the timed parts:
//   - a timer starts when its question has been typed out, not before
//   - it stops while the game is paused, the window is minimised or the
//     tab is hidden
//   - it can be stretched (relaxed) or switched off in the settings,
//     which are remembered
// ===================================================================
(function () {
    'use strict';
    // the data file declares BU with a top-level const: a global binding,
    // but not a property of window
    if (typeof BU === 'undefined') { console.warn('[become user] become-user-data.js is missing'); return; }

    const BU_SAVE = 'becomeuser-run-v1';
    const BU_META = 'becomeuser-meta-v1';
    const BU_PREFS = 'becomeuser-prefs-v1';
    const TIMER_MODES = { normal: 1, relaxed: 2, off: 0 };
    const TYPE_MS = 22;                 // ms per character of the typewriter
    const WRONG_KEY_MS = 700;           // what a wrong key costs in a key sequence
    const { min, max, floor, round, sin, cos, PI, hypot } = Math;
    const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s == null ? '' : s))
        : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
    const readJson = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const clone = o => JSON.parse(JSON.stringify(o || {}));
    const unlock = id => { try { if (typeof unlockAchievement === 'function') unlockAchievement(id); } catch (e) { } };
    const chapterOf = id => BU.CHAPTERS.find(c => c.id === id) || BU.CHAPTERS[0];

    let BUG = null;          // the run in progress, or the menu's state
    let buWin = null, buBody = null;
    let buCtx = null, buCanvas = null, buScene = null, buWrap = null;
    let buRAF = 0, buLast = 0, buT = 0, buK = 1;
    let buImgs = {};
    let buType = null;       // typewriter state
    let buSpeed = 1;         // test hook: timers and typing run this many times faster
    let buRO = null, buMO = null;
    let PREFS = loadPrefs();

    // ===================================================================
    // storage
    // ===================================================================
    function loadPrefs() {
        const p = readJson(BU_PREFS) || {};
        return {
            timer: Object.prototype.hasOwnProperty.call(TIMER_MODES, p.timer) ? p.timer : 'normal',
            sound: p.sound !== false,
            text: p.text === 'instant' ? 'instant' : 'typed'
        };
    }
    function savePrefs() { writeJson(BU_PREFS, PREFS); }

    function buLoadMeta() {
        const m = readJson(BU_META) || {};
        const o = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
        return {
            endings: Array.isArray(m.endings) ? m.endings.filter(e => typeof e === 'string') : [],
            chapters: o(m.chapters),         // finished
            reached: o(m.reached),           // started at least once
            starts: o(m.starts),             // the flags and stats you last had at each chapter's start
            choices: o(m.choices),
            runs: Number.isFinite(+m.runs) && +m.runs > 0 ? floor(+m.runs) : 0
        };
    }
    function buSaveMeta(m) { writeJson(BU_META, m); }
    // the save keeps the shape it has always had (node, flags, stats, chapter,
    // path) so a save from before this version continues where it was; what
    // an inspect scene has already turned up rides along as an extra field
    function buSaveRun() {
        if (!BUG || BUG.screen !== 'play' || !BUG.nodeId) return;
        const s = { node: BUG.nodeId, flags: BUG.flags, stats: BUG.stats, chapter: BUG.chapter, path: BUG.path, picks: BUG.picks };
        if (BUG.phase === 'inspect' && BUG.inspect && BUG.inspect.found.length) s.found = BUG.inspect.found.map(i => BUG.inspect.spots[i].label);
        writeJson(BU_SAVE, s);
    }
    function buClearRun() { try { localStorage.removeItem(BU_SAVE); } catch (e) { } }
    function buReadRun() {
        const s = readJson(BU_SAVE);
        return s && typeof s === 'object' && typeof s.node === 'string' && BU.NODES[s.node] ? s : null;
    }
    function buHasRun() { return !!buReadRun(); }

    // ===================================================================
    // flags + conditions
    // ===================================================================
    function buApplySet(set) {
        if (!set) return;
        for (const [k, v] of Object.entries(set)) {
            if (k.endsWith('+')) {
                const key = k.slice(0, -1);
                BUG.stats[key] = (BUG.stats[key] || 0) + Number(v);
            } else if (k.endsWith('-')) {
                const key = k.slice(0, -1);
                BUG.stats[key] = max(0, (BUG.stats[key] || 0) - Number(v));
            } else {
                BUG.flags[k] = v;
            }
        }
    }

    function buCheck(cond) {
        if (!cond) return true;
        for (const [k, v] of Object.entries(cond)) {
            if (k === 'minTrust') { if ((BUG.stats.trust || 0) < v) return false; continue; }
            if (k === 'minAwake') { if ((BUG.stats.awake || 0) < v) return false; continue; }
            if (k === 'maxSuspicion') { if ((BUG.stats.suspicion || 0) > v) return false; continue; }
            if (k === 'anySaved') {
                const f = BUG.flags;
                if (!(f.saveScrn || f.saveAssist || f.saveBuddy || f.saveSelf)) return false;
                continue;
            }
            if (!!BUG.flags[k] !== !!v) return false;
        }
        return true;
    }

    // ===================================================================
    // run lifecycle
    // ===================================================================
    function freshRun(meta, chapter, flags, stats, path, picks) {
        return {
            screen: 'play', meta,
            flags: flags || {}, stats: stats || { awake: 0, trust: 5, suspicion: 0 },
            chapter: chapter || 'c1',
            nodeId: null, node: null,
            path: path || [],          // node ids visited this run, for the flowchart
            picks: picks || {},        // which option each decision took this run
            phase: 'idle',
            choices: null, selected: -1,
            qte: null, inspect: null,
            timer: null, note: '', paused: null, shownAt: 0
        };
    }

    function buNewRun(fromChapter) {
        const meta = buLoadMeta();
        const ch = chapterOf(fromChapter || 'c1');
        // a replayed chapter starts from what you had the last time you got there
        const snap = ch.id !== 'c1' && meta.starts[ch.id];
        BUG = snap ? freshRun(meta, ch.id, clone(snap.flags), clone(snap.stats), Array.isArray(snap.path) ? snap.path.slice() : [], clone(snap.picks))
            : freshRun(meta, ch.id);
        buGoto(ch.entry);
    }

    function buResume() {
        const s = buReadRun();
        if (!s) { buNewRun(); return; }
        const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
        BUG = freshRun(buLoadMeta(), BU.NODES[s.node].ch || s.chapter || 'c1',
            obj(s.flags), obj(s.stats), Array.isArray(s.path) ? s.path : [], obj(s.picks));
        BUG.titleCard = chapterOf(BUG.chapter);
        // a save written on a chapter card points at a scene not entered yet
        // (fresh); any other save points at one whose effects already happened
        buGoto(s.node, !s.fresh, Array.isArray(s.found) ? s.found : null);
    }

    function snapshot() { return { flags: clone(BUG.flags), stats: clone(BUG.stats), path: BUG.path.slice(), picks: clone(BUG.picks) }; }

    function buGoto(id, resumed, found) {
        const node = BU.NODES[id];
        if (!node) { console.warn('become user: missing node', id); buFinishChapter(); return; }

        // the first scene of a chapter: remember that it was reached, and with what
        const entering = BU.CHAPTERS.find(c => c.entry === id);
        if (entering) {
            BUG.titleCard = entering;
            if (!resumed || !BUG.meta.starts[entering.id]) {
                BUG.meta.reached[entering.id] = true;
                BUG.meta.starts[entering.id] = snapshot();
                buSaveMeta(BUG.meta);
            }
        }

        // conditional redirects run before anything else the node does
        if (node.goto) {
            for (const g of node.goto) {
                if (buCheck(g.if)) { buGoto(g.to, resumed, found); return; }
            }
        }

        BUG.nodeId = id;
        BUG.node = node;
        if (node.ch) BUG.chapter = node.ch;
        if (!resumed) buApplySet(node.set);
        if (!BUG.path.includes(id)) BUG.path.push(id);
        BUG.meta.choices[id] = true;

        BUG.choices = null; BUG.qte = null; BUG.inspect = null; BUG.selected = -1; BUG.timer = null;
        BUG.shownAt = performance.now();

        if (node.type === 'line') {
            BUG.phase = 'line';
            buStartType(node.text);
        } else if (node.type === 'choice') {
            BUG.phase = 'choice';
            BUG.choices = (node.options || []).filter(o => buCheck(o.req));
            buArmTimer(node.time || 10000);
            buStartType(node.prompt || '');
        } else if (node.type === 'qte') {
            BUG.phase = 'qte';
            BUG.qte = { keys: node.keys.slice(), at: 0, wrong: 0 };
            buArmTimer(node.time || 6000);
            buStartType(node.prompt || '');
        } else if (node.type === 'inspect') {
            BUG.phase = 'inspect';
            const spots = (node.spots || []).filter(s => buCheck(s.req));
            BUG.inspect = {
                found: found ? spots.map((s, i) => (found.includes(s.label) ? i : -1)).filter(i => i >= 0) : [],
                need: min(node.need || 1, spots.length), spots, reading: null
            };
            buStartType(node.prompt || '');
        } else if (node.type === 'chapter') {
            buFinishChapter();
            return;
        } else if (node.type === 'resolve') {
            buResolveEnding();
            return;
        }
        buSaveRun();
        buRender();
    }

    function buAdvance() {
        const n = BUG && BUG.node;
        if (!n || BUG.screen !== 'play' || BUG.paused) return;
        if (buType && !buType.done) { buFinishType(); return; }
        if (BUG.phase === 'line') { BUG.note = ''; sfx('next'); buGoto(n.next); }
    }

    // ---------- timers ----------
    // armed when the node appears, running once the question is on screen
    function buArmTimer(ms) {
        const k = TIMER_MODES[PREFS.timer];
        BUG.timer = k ? { duration: ms * k, left: ms * k, running: false, lastTick: 99 } : { off: true, duration: 0, left: 0, running: false };
    }
    function buTimeLeft() {
        const t = BUG && BUG.timer;
        if (!t || t.off || !t.duration) return 1;
        return max(0, t.left / t.duration);
    }
    function timerTick(dt) {
        const t = BUG.timer;
        if (!t || t.off || !t.running) return;
        t.left -= dt;
        const s = Math.ceil(t.left / 1000);
        if (s <= 3 && s >= 1 && s < t.lastTick) { t.lastTick = s; sfx('tick'); }
        if (t.left <= 0) {
            t.left = 0; t.running = false;
            if (BUG.phase === 'choice') buChoiceTimeout();
            else if (BUG.phase === 'qte') buQteTimeout();
        }
    }

    // ---------- typewriter ----------
    function buStartType(text) {
        buType = { text: String(text || ''), i: 0, done: false, acc: 0 };
        if (PREFS.text === 'instant') buFinishType(true);
    }
    function buFinishType(quiet) {
        if (!buType) return;
        buType.i = buType.text.length; buType.done = true;
        if (BUG && BUG.timer && !BUG.timer.off) BUG.timer.running = true;
        if (!quiet) buRenderText();
    }
    function buTickType(dt) {
        if (!buType || buType.done) return false;
        buType.acc += dt;
        let changed = false;
        while (buType.acc >= TYPE_MS && buType.i < buType.text.length) { buType.i++; buType.acc -= TYPE_MS; changed = true; }
        if (buType.i >= buType.text.length) { buFinishType(true); changed = true; }
        return changed;
    }

    // ===================================================================
    // choices / qte / inspect
    // ===================================================================
    function buPickChoice(i) {
        if (!BUG || BUG.phase !== 'choice' || BUG.paused || !BUG.choices || !BUG.choices[i]) return;
        const opt = BUG.choices[i];
        const k = (BUG.node.options || []).indexOf(opt);
        BUG.meta.choices[BUG.nodeId + '#' + k] = true;
        BUG.picks[BUG.nodeId] = k;
        buApplySet(opt.set);
        BUG.note = '';
        sfx('pick');
        buGoto(opt.to);
    }

    function buChoiceTimeout() {
        if (BUG.phase !== 'choice') return;
        sfx('late');
        BUG.note = 'no answer. the moment passed.';
        BUG.picks[BUG.nodeId] = -1;
        buGoto(BUG.node.timeout || (BUG.choices[0] && BUG.choices[0].to));
    }

    function buQteKey(key) {
        if (!BUG || BUG.phase !== 'qte' || !BUG.qte || BUG.paused) return;
        const want = BUG.qte.keys[BUG.qte.at];
        const hit = key === want || String(key).toLowerCase() === String(want).toLowerCase();
        if (hit) {
            BUG.qte.at++;
            sfx('key');
            if (BUG.qte.at >= BUG.qte.keys.length) {
                BUG.note = '';
                buGoto(BUG.node.to);
                return;
            }
        } else {
            BUG.qte.wrong++;
            // a wrong key costs time rather than failing outright, so a slip is
            // recoverable but not free; with the timer off it only buzzes
            if (BUG.timer && !BUG.timer.off) BUG.timer.left = max(1, BUG.timer.left - WRONG_KEY_MS);
            sfx('wrong');
            buFlash('bu-qte', 'bu-shake');
        }
        buRenderQte();
    }

    function buQteTimeout() {
        if (BUG.phase !== 'qte') return;
        sfx('late');
        BUG.note = 'too slow. it slipped.';
        buGoto(BUG.node.fail || BUG.node.to);
    }

    function buInspectSpot(i) {
        if (!BUG || BUG.phase !== 'inspect' || !BUG.inspect || BUG.paused) return;
        const ins = BUG.inspect, s = ins.spots[i];
        if (!s) return;
        const fresh = !ins.found.includes(i);
        if (fresh) {
            ins.found.push(i);
            buApplySet(s.set);
            sfx('found');
            buSaveRun();
        }
        ins.reading = i;
        buRenderStage();
        // the find that opens the way on hands the keyboard to "move on"
        if (fresh && ins.found.length === ins.need) {
            const d = buBody.querySelector('[data-act="done"]');
            if (d) d.focus({ preventScroll: true });
        }
    }
    // a click on the scene: the nearest spot within a finger's reach
    function buInspectAt(sx, sy, reach) {
        const ins = BUG.inspect;
        let best = -1, bestD = Infinity;
        ins.spots.forEach((s, i) => {
            const d = hypot(sx - s.x, sy - s.y);
            if (d <= max(s.r + 6, reach) && d < bestD) { best = i; bestD = d; }
        });
        if (best >= 0) buInspectSpot(best);
    }

    function buInspectDone() {
        if (!BUG || BUG.phase !== 'inspect' || BUG.paused) return;
        if (BUG.inspect.found.length < BUG.inspect.need) return;
        sfx('next');
        buGoto(BUG.node.to);
    }

    // ===================================================================
    // chapter / ending resolution
    // ===================================================================
    function buFinishChapter() {
        const node = BUG.node && BUG.node.type === 'chapter' ? BUG.node : null;
        BUG.meta.chapters[BUG.chapter] = true;
        BUG.chapterCard = node ? { title: node.title, text: node.text } : { title: '', text: '' };
        BUG.timer = null; BUG.note = '';
        // the save moves on to the start of the next chapter, so closing the
        // window on this card and coming back later carries on from there
        const i = BU.CHAPTERS.findIndex(c => c.id === BUG.chapter);
        const next = BU.CHAPTERS[i + 1];
        if (next) {
            BUG.meta.reached[next.id] = true;
            BUG.meta.starts[next.id] = snapshot();
            writeJson(BU_SAVE, { node: next.entry, flags: BUG.flags, stats: BUG.stats, chapter: next.id, path: BUG.path, picks: BUG.picks, fresh: true });
        }
        buSaveMeta(BUG.meta);
        BUG.screen = 'chapterEnd';
        BUG.shownAt = performance.now();
        sfx('chapter');
        if (BUG.chapter === 'c1') unlock('become_user');
        buRender();
    }

    function buNextChapter() {
        const i = BU.CHAPTERS.findIndex(c => c.id === BUG.chapter);
        const next = BU.CHAPTERS[i + 1];
        if (!next) { buResolveEnding(); return; }
        BUG.chapter = next.id;
        BUG.screen = 'play';
        buGoto(next.entry);
    }

    function buResolveEnding() {
        const end = BU.ENDINGS.find(e => buCheck(e.if)) || BU.ENDINGS[BU.ENDINGS.length - 1];
        BUG.ending = end;
        BUG.screen = 'ending';
        BUG.shownAt = performance.now();
        BUG.meta.runs++;
        if (!BUG.meta.endings.includes(end.id)) BUG.meta.endings.push(end.id);
        BU.CHAPTERS.forEach(c => { BUG.meta.chapters[c.id] = true; BUG.meta.reached[c.id] = true; });
        buSaveMeta(BUG.meta);
        buClearRun();
        BUG.timer = null;
        sfx('chapter');
        unlock('become_user_end');
        if (BUG.meta.endings.length >= 4) unlock('become_user_all');
        buRender();
    }

    // ===================================================================
    // sound: a handful of synthesized blips, quiet when the site is
    // ===================================================================
    let actx = null;
    function soundOn() {
        if (!PREFS.sound) return false;
        try { if (localStorage.getItem('sound-enabled') === 'false') return false; } catch (e) { }
        if (typeof soundEnabled !== 'undefined' && soundEnabled === false) return false;
        return !(navigator.userActivation && !navigator.userActivation.hasBeenActive);
    }
    function tone(freq, dur, o) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
            if (!actx) actx = new AC();
            if (actx.state === 'suspended') actx.resume().catch(() => { });
            o = o || {};
            const t0 = actx.currentTime + (o.delay || 0);
            const osc = actx.createOscillator(), g = actx.createGain();
            osc.type = o.type || 'square';
            osc.frequency.setValueAtTime(freq, t0);
            if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(o.gain || 0.03, t0 + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(g); g.connect(actx.destination);
            osc.start(t0); osc.stop(t0 + dur + 0.02);
        } catch (e) { }
    }
    const SFX = {
        next: () => tone(520, 0.03, { gain: 0.012 }),
        pick: () => { tone(660, 0.06); tone(990, 0.08, { delay: 0.05 }); },
        tick: () => tone(1250, 0.04, { gain: 0.02, type: 'triangle' }),
        late: () => tone(220, 0.35, { type: 'sawtooth', to: 70, gain: 0.025 }),
        key: () => tone(700, 0.04, { gain: 0.02 }),
        wrong: () => tone(130, 0.14, { type: 'sawtooth', gain: 0.03 }),
        found: () => { tone(880, 0.07, { type: 'triangle' }); tone(1320, 0.1, { type: 'triangle', delay: 0.06 }); },
        chapter: () => [523, 659, 784].forEach((f, i) => tone(f, 0.3, { type: 'triangle', delay: i * 0.12, gain: 0.025 }))
    };
    function sfx(name) { if (soundOn() && SFX[name]) SFX[name](); }

    // ===================================================================
    // scene rendering
    // ===================================================================
    function buImg(src) {
        if (!buImgs[src]) { const i = new Image(); i.src = src; buImgs[src] = i; }
        return buImgs[src];
    }
    const UI_FONT = 'Tahoma, "MS Sans Serif", Geneva, sans-serif';

    // the 98 bevel, raised or sunk
    function bevel(ctx, x, y, w, h, up) {
        ctx.fillStyle = up ? '#fff' : '#808080'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
        ctx.fillStyle = up ? '#000' : '#fff'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
        ctx.fillStyle = up ? '#dfdfdf' : '#404040'; ctx.fillRect(x + 1, y + 1, w - 2, 1); ctx.fillRect(x + 1, y + 1, 1, h - 2);
        ctx.fillStyle = up ? '#808080' : '#dfdfdf'; ctx.fillRect(x + 1, y + h - 2, w - 2, 1); ctx.fillRect(x + w - 2, y + 1, 1, h - 2);
    }
    // a window frame with a title bar; returns the client rect
    function frame(ctx, x, y, w, h, title, active, dot) {
        ctx.fillStyle = '#c0c0c0'; ctx.fillRect(x, y, w, h);
        bevel(ctx, x, y, w, h, true);
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        if (active) { g.addColorStop(0, '#000080'); g.addColorStop(1, '#1084d0'); } else { g.addColorStop(0, '#808080'); g.addColorStop(1, '#b8b8b8'); }
        ctx.fillStyle = g; ctx.fillRect(x + 3, y + 3, w - 6, 13);
        let tx = x + 6;
        if (dot) { ctx.fillStyle = dot; ctx.fillRect(x + 5, y + 6, 7, 7); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(x + 5.5, y + 6.5, 6, 6); tx = x + 15; }
        // the close box
        ctx.fillStyle = '#c0c0c0'; ctx.fillRect(x + w - 16, y + 5, 11, 9); bevel(ctx, x + w - 16, y + 5, 11, 9, true);
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x + w - 13, y + 7.5); ctx.lineTo(x + w - 8.5, y + 11.5); ctx.moveTo(x + w - 8.5, y + 7.5); ctx.lineTo(x + w - 13, y + 11.5); ctx.stroke();
        ctx.save();
        ctx.beginPath(); ctx.rect(tx, y + 3, w - (tx - x) - 20, 13); ctx.clip();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 9px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(title, tx, y + 10);
        ctx.restore();
        return { x: x + 4, y: y + 19, w: w - 8, h: h - 23 };
    }

    function buDrawBackdrop(ctx, layers, t) {
        layers.forEach(L => {
            if (L.t === 'grad') {
                const g = ctx.createLinearGradient(0, 0, 0, BU.H);
                g.addColorStop(0, L.from); g.addColorStop(1, L.to);
                ctx.fillStyle = g; ctx.fillRect(0, 0, BU.W, BU.H);
            } else if (L.t === 'grid') {
                ctx.strokeStyle = L.color; ctx.lineWidth = 1;
                ctx.beginPath();
                for (let x = 0; x <= BU.W; x += L.size) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, BU.H); }
                for (let y = 0; y <= BU.H; y += L.size) { ctx.moveTo(0, y + 0.5); ctx.lineTo(BU.W, y + 0.5); }
                ctx.stroke();
            } else if (L.t === 'window') {
                const c = frame(ctx, L.x, L.y, L.w, L.h, L.title, true);
                if (L.body === 'text') {
                    // notepad: a white page with grey lines of a letter that never ends
                    ctx.fillStyle = '#fff'; ctx.fillRect(c.x, c.y, c.w, c.h); bevel(ctx, c.x, c.y, c.w, c.h, false);
                    ctx.fillStyle = '#9a9a9a';
                    for (let i = 0; i < 8; i++) {
                        const w = (c.w - 24) * (0.45 + ((i * 37) % 50) / 100);
                        ctx.fillRect(c.x + 8, c.y + 10 + i * 15, i === 7 ? (c.w - 24) * 0.5 : w, 3);
                    }
                    if (floor(t / 530) % 2 === 0) { ctx.fillStyle = '#000'; ctx.fillRect(c.x + 10 + (c.w - 24) * 0.5, c.y + 112, 1.5, 10); }
                } else if (L.body === 'progress') {
                    // a setup wizard stuck in the nineties
                    ctx.fillStyle = '#000'; ctx.font = '10px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
                    ctx.fillText('Copying files...', c.x + 12, c.y + 20);
                    ctx.fillStyle = '#404040'; ctx.font = '9px ' + UI_FONT;
                    ctx.fillText('C:\\WINDOWS\\SYSTEM\\ASSIST2K.DLL', c.x + 12, c.y + 34);
                    const bx = c.x + 12, by = c.y + 42, bw = c.w - 24;
                    ctx.fillStyle = '#fff'; ctx.fillRect(bx, by, bw, 16); bevel(ctx, bx, by, bw, 16, false);
                    ctx.fillStyle = '#000080';
                    const p = 0.94 + 0.02 * sin(t / 900);
                    for (let i = 0; i < floor((bw - 6) * p / 9); i++) ctx.fillRect(bx + 3 + i * 9, by + 3, 7, 10);
                    ctx.fillStyle = '#000'; ctx.font = '9px ' + UI_FONT;
                    ctx.fillText(round(p * 100) + '% complete', c.x + 12, by + 30);
                    // back / next / cancel, cancel greyed out for the user
                    const labels = ['< Back', 'Next >', 'Cancel'];
                    labels.forEach((lb, i) => {
                        const w = 58, x = c.x + c.w - (3 - i) * (w + 6) - 4, y = c.y + c.h - 26;
                        ctx.fillStyle = '#c0c0c0'; ctx.fillRect(x, y, w, 20); bevel(ctx, x, y, w, 20, true);
                        ctx.fillStyle = i === 1 ? '#000' : '#8a8a8a'; ctx.textAlign = 'center';
                        if (i !== 1) { ctx.fillStyle = '#fff'; ctx.fillText(lb, x + w / 2 + 1, y + 14); ctx.fillStyle = '#8a8a8a'; }
                        ctx.fillText(lb, x + w / 2, y + 13);
                    });
                    ctx.textAlign = 'left';
                }
            } else if (L.t === 'taskbar') {
                const y = BU.H - 22;
                ctx.fillStyle = '#c0c0c0'; ctx.fillRect(0, y, BU.W, 22);
                ctx.fillStyle = '#fff'; ctx.fillRect(0, y + 1, BU.W, 1);
                ctx.fillStyle = '#c0c0c0'; ctx.fillRect(3, y + 3, 50, 17); bevel(ctx, 3, y + 3, 50, 17, true);
                ctx.fillStyle = '#000'; ctx.font = 'bold 10px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
                ctx.fillText('Start', 20, y + 12);
                [['#ff0000', 0, 0], ['#00a000', 1, 0], ['#0000ff', 0, 1], ['#ffd000', 1, 1]].forEach(([c, a, b]) => { ctx.fillStyle = c; ctx.fillRect(8 + a * 4, y + 7 + b * 4, 3, 3); });
                ctx.fillStyle = '#c0c0c0'; bevel(ctx, BU.W - 64, y + 3, 61, 17, false);
                ctx.fillStyle = '#000'; ctx.font = '9px ' + UI_FONT; ctx.textAlign = 'center';
                ctx.fillText(L.clock || '11:58 PM', BU.W - 33, y + 12);
                ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
            } else if (L.t === 'sectors') {
                // the defragmenter's cluster map, filling the screen it owns
                const cols = 40, rows = 16, gap = 2, x0 = 24, y0 = 40;
                const cw = (BU.W - x0 * 2) / cols, chh = (BU.H - y0 * 2) / rows;
                for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
                    const n = (x * 7 + y * 13 + floor(t / 700)) % 11;
                    const bad = L.bad && x >= 26 && x <= 27 && y >= 6 && y <= 7;
                    ctx.fillStyle = bad ? (floor(t / 400) % 2 ? '#ff4a4a' : '#b82020') : n < 5 ? '#1e5f7a' : n < 8 ? '#134454' : '#0b2d38';
                    ctx.fillRect(x0 + x * cw, y0 + y * chh, cw - gap, chh - gap);
                }
            } else if (L.t === 'stars') {
                for (let i = 0; i < 90; i++) {
                    const a = (i * 2654435761) % 1000 / 1000;
                    const b = (i * 40503) % 1000 / 1000;
                    const x = (a * BU.W + t * (0.01 + a * 0.02)) % BU.W;
                    const y = b * BU.H;
                    const s = a > 0.85 ? 2 : 1;
                    ctx.fillStyle = `rgba(220,210,255,${0.25 + b * 0.6})`;
                    ctx.fillRect(x, y, s, s);
                }
            } else if (L.t === 'rain') {
                ctx.font = '11px "Courier New", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
                for (let c = 0; c < 26; c++) {
                    const x = 8 + c * 24.6;
                    const speed = 40 + ((c * 53) % 60);
                    const y = ((t / 1000) * speed + c * 37) % (BU.H + 60);
                    for (let k = 0; k < 5; k++) {
                        ctx.fillStyle = `rgba(80,255,140,${0.5 - k * 0.1})`;
                        ctx.fillText(String.fromCharCode(48 + ((c * 7 + k * 3 + floor(t / 120)) % 2)), x, y - k * 13);
                    }
                }
            } else if (L.t === 'clock') {
                ctx.fillStyle = 'rgba(255,255,255,0.07)';
                ctx.font = 'bold 82px "Courier New", monospace';
                ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
                const sec = 48 + floor(t / 1000) % 12;
                ctx.fillText(`23:59:${String(sec).padStart(2, '0')}`, BU.W / 2, 150);
                ctx.textAlign = 'left';
            } else if (L.t === 'scanlines') {
                ctx.fillStyle = 'rgba(0,0,0,0.16)';
                for (let y = 0; y < BU.H; y += 3) ctx.fillRect(0, y, BU.W, 1);
            } else if (L.t === 'vignette') {
                const g = ctx.createRadialGradient(BU.W / 2, BU.H / 2, BU.H * 0.3, BU.W / 2, BU.H / 2, BU.H * 0.85);
                g.addColorStop(0, 'rgba(0,0,0,0)');
                g.addColorStop(1, 'rgba(0,0,0,0.55)');
                ctx.fillStyle = g; ctx.fillRect(0, 0, BU.W, BU.H);
            }
        });
    }

    // a program, drawn as the little window it lives in
    function buDrawActor(ctx, a, t, speaking, still) {
        const def = BU.CHARS[a.id];
        if (!def || def.shape === 'none') return;
        const s = a.s || 1;
        const bob = still ? 0 : sin(t / 700 + a.x) * 2.5;
        const w = round(100 * s), h = round(96 * s);
        const x = round(a.x - w / 2), y = round(a.y - h / 2 + bob);
        ctx.save();
        if (a.faded) ctx.globalAlpha = 0.5;
        if (speaking) {
            ctx.save();
            ctx.shadowColor = def.color; ctx.shadowBlur = 24;
            ctx.fillStyle = def.color; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
            ctx.restore();
        }
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x + 4, y + 4, w, h);
        const c = frame(ctx, x, y, w, h, def.name, speaking, def.color);
        // the client area, sunk
        ctx.fillStyle = def.shape === 'stars' ? '#000' : def.shape === 'clip' ? '#ffffe1' : '#0b2d38';
        ctx.fillRect(c.x, c.y, c.w, c.h);
        bevel(ctx, c.x, c.y, c.w, c.h, false);
        const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
        if (def.shape === 'blocks') {
            const n = 5, bw = (c.w - 6) / n, bh = (c.h - 6) / n;
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
                const lit = ((i * 3 + j * 5 + floor(t / 260)) % 7) < 3;
                ctx.fillStyle = lit ? def.color : def.dark;
                ctx.fillRect(c.x + 3 + i * bw, c.y + 3 + j * bh, bw - 1.5, bh - 1.5);
            }
        } else if (def.shape === 'stars') {
            for (let i = 0; i < 11; i++) {
                const ang = t / 1400 + i * (PI * 2 / 11);
                const r = c.w / 2 - 6 - (i % 3) * 5;
                ctx.fillStyle = i % 2 ? def.color : '#fff';
                ctx.fillRect(cx + cos(ang) * r - 1, cy + sin(ang) * r * 0.8 - 1, 2.5, 2.5);
            }
        } else if (def.shape === 'clip') {
            // a help balloon's dotted edge
            ctx.strokeStyle = '#b89a3a'; ctx.setLineDash([2, 2]); ctx.lineWidth = 1;
            ctx.strokeRect(c.x + 4.5, c.y + 4.5, c.w - 9, c.h - 9); ctx.setLineDash([]);
        }
        // the site's own emoji art, used as a face
        if (def.face) {
            const img = buImg(def.face);
            const fs = round(32 * s);
            ctx.save();
            ctx.beginPath(); ctx.arc(cx, cy, fs / 2, 0, PI * 2); ctx.clip();
            ctx.fillStyle = def.color; ctx.fill();
            if (img.complete && img.naturalWidth) {
                ctx.globalCompositeOperation = 'multiply';
                ctx.drawImage(img, cx - fs / 2, cy - fs / 2, fs, fs);
            }
            ctx.restore();
            ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(cx, cy, fs / 2, 0, PI * 2); ctx.stroke();
        }
        if (a.faded) {
            ctx.globalAlpha = 1;
            ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
            ctx.strokeRect(x - 3.5, y - 3.5, w + 7, h + 7); ctx.setLineDash([]);
        }
        ctx.restore();
    }

    // the things inspect scenes talk about, as desktop icons
    function buDrawIcon(ctx, kind, x, y) {
        ctx.save();
        ctx.translate(round(x), round(y));
        ctx.lineWidth = 1; ctx.strokeStyle = '#000';
        const page = (fill) => {
            ctx.fillStyle = fill || '#fff';
            ctx.beginPath(); ctx.moveTo(-10, -14); ctx.lineTo(5, -14); ctx.lineTo(11, -8); ctx.lineTo(11, 14); ctx.lineTo(-10, 14); ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#c0c0c0'; ctx.beginPath(); ctx.moveTo(5, -14); ctx.lineTo(5, -8); ctx.lineTo(11, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
        };
        if (kind === 'folder' || kind === 'temp') {
            ctx.fillStyle = '#e8c048';
            ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(-6, -8); ctx.lineTo(-3, -11); ctx.lineTo(4, -11); ctx.lineTo(6, -8); ctx.lineTo(14, -8); ctx.lineTo(14, 11); ctx.lineTo(-14, 11); ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ffe080'; ctx.fillRect(-13, -4, 26, 14);
            if (kind === 'temp') { ctx.fillStyle = '#7a5a10'; ctx.font = 'bold 7px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText('TMP', 0, 6); }
        } else if (kind === 'file' || kind === 'log' || kind === 'letter' || kind === 'swap') {
            page(kind === 'swap' ? '#dcdcf0' : '#fff');
            if (kind === 'file') { ctx.fillStyle = '#ffd76a'; ctx.fillRect(-6, -4, 12, 12); ctx.strokeRect(-6, -4, 12, 12); ctx.fillStyle = '#000'; ctx.font = 'bold 9px ' + UI_FONT; ctx.textAlign = 'center'; ctx.fillText('?', 0, 6); }
            else { ctx.fillStyle = kind === 'swap' ? '#6040a0' : '#606060'; for (let i = 0; i < 5; i++) ctx.fillRect(-7, -6 + i * 4, i % 2 ? 11 : 14, 1.5); }
        } else if (kind === 'shortcut') {
            ctx.fillStyle = '#a0a0a0'; ctx.fillRect(-12, -12, 24, 20); ctx.strokeRect(-12.5, -12.5, 25, 21);
            ctx.fillStyle = '#707070'; ctx.fillRect(-11, -11, 22, 4);
            ctx.fillStyle = '#c8c8c8'; ctx.fillRect(-9, -5, 18, 11);
            ctx.fillStyle = '#fff'; ctx.fillRect(-14, 3, 10, 10); ctx.strokeRect(-14.5, 2.5, 10, 10);
            ctx.beginPath(); ctx.moveTo(-12, 10); ctx.lineTo(-7, 5); ctx.moveTo(-10, 5); ctx.lineTo(-7, 5); ctx.lineTo(-7, 8); ctx.stroke();
        } else if (kind === 'clock') {
            ctx.fillStyle = '#c0c0c0'; ctx.fillRect(-26, -9, 52, 18); bevel(ctx, -26, -9, 52, 18, false);
            ctx.fillStyle = '#000'; ctx.font = '9px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('11:58 PM', 0, 0.5);
        } else if (kind === 'dialog') {
            ctx.fillStyle = '#c0c0c0'; ctx.fillRect(-16, -12, 32, 24); bevel(ctx, -16, -12, 32, 24, true);
            ctx.fillStyle = '#000080'; ctx.fillRect(-14, -10, 28, 5);
            ctx.fillStyle = '#ffd000'; ctx.beginPath(); ctx.moveTo(-8, 9); ctx.lineTo(-2, -2); ctx.lineTo(4, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#000'; ctx.fillRect(-2.6, 1, 1.4, 4); ctx.fillRect(-2.6, 6, 1.4, 1.4);
        } else if (kind === 'desktop') {
            ctx.fillStyle = '#c0c0c0'; ctx.fillRect(-14, -12, 28, 20); ctx.strokeRect(-14.5, -12.5, 29, 21);
            ctx.fillStyle = '#008080'; ctx.fillRect(-11, -9, 22, 14);
            ctx.fillStyle = '#c0c0c0'; ctx.fillRect(-6, 9, 12, 3); ctx.fillRect(-10, 12, 20, 3); ctx.strokeRect(-10.5, 11.5, 21, 4);
        } else if (kind === 'button') {
            ctx.fillStyle = '#c0c0c0'; ctx.fillRect(-29, -10, 58, 20); bevel(ctx, -29, -10, 58, 20, true);
            ctx.font = '10px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fff'; ctx.fillText('Cancel', 1, 1.5); ctx.fillStyle = '#8a8a8a'; ctx.fillText('Cancel', 0, 0.5);
        }
        ctx.restore();
    }

    function buDraw() {
        if (!buCtx || !BUG || !BUG.node) return;
        const ctx = buCtx, t = buT;
        const node = BUG.node;
        ctx.setTransform(buK, 0, 0, buK, 0, 0);
        ctx.clearRect(0, 0, BU.W, BU.H);
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        buDrawBackdrop(ctx, BU.BACKDROPS[node.bg] || BU.BACKDROPS.black, t);

        // inspect: the objects first, so the actors stand in front of the desktop
        const ins = BUG.phase === 'inspect' ? BUG.inspect : null;
        if (ins) {
            ins.spots.forEach((s, i) => {
                if (s.icon) buDrawIcon(ctx, s.icon, s.x, s.y);
            });
        }

        const speaker = node.speaker;
        (node.actors || []).forEach(a => buDrawActor(ctx, a, t, a.id === speaker));

        if (ins) {
            ins.spots.forEach((s, i) => {
                const found = ins.found.includes(i), now = ins.reading === i;
                const pulse = found ? 1 : 1 + sin(t / 380 + i) * 0.1;
                const r = s.r * pulse;
                ctx.lineWidth = now ? 3 : 2;
                ctx.strokeStyle = found ? (now ? '#ffd76a' : 'rgba(140,230,160,0.9)') : 'rgba(255,255,255,0.9)';
                ctx.setLineDash(found ? [] : [5, 4]);
                ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, PI * 2); ctx.stroke();
                ctx.setLineDash([]);
                // a numbered tag, so a keyboard player can tell which is which
                const tx = s.x + s.r * 0.72, ty = s.y - s.r * 0.72;
                ctx.fillStyle = found ? '#2b7a3d' : '#ffd76a';
                ctx.beginPath(); ctx.arc(tx, ty, 7.5, 0, PI * 2); ctx.fill();
                ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
                ctx.fillStyle = found ? '#fff' : '#000';
                ctx.font = 'bold 9px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(found ? '\u2713' : String(i + 1), tx, ty + 0.5);
                // the icon's caption, over the ring, the way a desktop labels a file
                if (s.name) {
                    ctx.font = '9px ' + UI_FONT; ctx.textBaseline = 'top';
                    const w = ctx.measureText(s.name).width + 6;
                    ctx.fillStyle = found ? '#000080' : 'rgba(0,0,0,0.75)';
                    ctx.fillRect(s.x - w / 2, s.y + 16, w, 12);
                    ctx.fillStyle = '#fff'; ctx.fillText(s.name, s.x, s.y + 17.5);
                }
            });
            ctx.textBaseline = 'alphabetic';
        }

        if (BUG.paused) {
            ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, BU.W, BU.H);
        }
    }

    // ===================================================================
    // the loop: typing, timers and the scene. frame time is capped, so a
    // stall (a busy machine, a tab in the background) never eats a timer
    // ===================================================================
    function buLoop(now) {
        if (!BUG || !buCanvas || !buCanvas.isConnected) { buRAF = 0; return; }
        buRAF = requestAnimationFrame(buLoop);
        const raw = buLast ? now - buLast : 16;
        buLast = now;
        const dt = min(100, max(0, raw)) * buSpeed;
        if (!BUG.paused && !document.hidden) {
            buT += min(100, raw);
            if (buTickType(dt)) buRenderText();
            if (BUG.screen === 'play') timerTick(dt);
            buRenderTimer();
        }
        buDraw();
    }
    function buLoopStart() {
        if (buRAF) return;
        buLast = 0;
        buRAF = requestAnimationFrame(buLoop);
    }
    function buLoopStop() { if (buRAF) cancelAnimationFrame(buRAF); buRAF = 0; }

    // ===================================================================
    // the window
    // ===================================================================
    function ensureCss() {
        const have = document.getElementById('bu-css');
        if (have) return have._ready || Promise.resolve();
        const l = document.createElement('link');
        l.id = 'bu-css'; l.rel = 'stylesheet'; l.href = 'games/become-user/become-user.css';
        l._ready = new Promise(res => { l.onload = res; l.onerror = res; setTimeout(res, 2500); });
        document.head.appendChild(l);
        return l._ready;
    }
    ensureCss();

    function startBecomeUser() {
        if (buWin && buWin.isConnected) {
            buWin.style.display = 'flex';
            if (typeof ieHighestZ === 'number') buWin.style.zIndex = ++ieHighestZ;
            buFocus();
            return;
        }
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : innerWidth;
        const { body, win } = createAppWindow('become user', { icon: 'movie', width: min(880, vw - 20) });
        buWin = win; buBody = body;
        win.classList.add('bu-window');
        body.classList.add('bu-body');
        body.tabIndex = -1;
        win.style.visibility = 'hidden';
        ensureCss().then(() => { if (win.isConnected) { win.style.visibility = ''; buFit(true); buFocus(); } });
        PREFS = loadPrefs();
        BUG = { screen: 'menu', meta: buLoadMeta(), flags: {}, stats: {}, path: [], shownAt: performance.now() };
        buRender();
        buFit(true);
        bindWindow();
    }

    function buFocus() {
        if (!buBody || !buBody.isConnected) return;
        const a = document.activeElement;
        if (a && buBody.contains(a) && a !== buBody) return;
        try { buBody.focus({ preventScroll: true }); } catch (e) { }
    }

    // fit the window between the top of the screen and the taskbar
    function buFit(place) {
        if (!buWin || !buWin.isConnected || !buBody) return;
        if (buWin.classList.contains('fs-active') || buWin.classList.contains('maximized')) { buBody.style.height = ''; return; }
        const bar = document.getElementById('taskbar');
        const barTop = bar && bar.getBoundingClientRect().height ? bar.getBoundingClientRect().top : innerHeight;
        const head = buWin.querySelector('.app-window-header');
        const headH = head ? head.offsetHeight : 24;
        const vw = typeof viewportWidth === 'function' ? viewportWidth() : innerWidth;
        const narrow = vw < 768;
        // the layout position, not the drawn one: the window opens with a
        // scale animation, and a measured rect would be mid-zoom
        const par = buWin.offsetParent;
        let top = buWin.offsetTop + (par ? par.getBoundingClientRect().top : 0);
        const want = narrow ? barTop - top - headH - 10 : min(700, barTop - 48 - headH - 10);
        if (place && !narrow && top + headH + want + 10 > barTop) {
            top = max(4, barTop - headH - want - 10);
            buWin.style.top = round(top) + 'px';
        }
        const h = round(max(260, min(want, barTop - top - headH - 10)));
        if (buBody.style.height !== h + 'px') buBody.style.height = h + 'px';
    }

    function bindWindow() {
        const win = buWin;
        // capture, ahead of the desktop's own shortcuts (escape closes the
        // top window there), so a key this game uses is only used once
        window.addEventListener('keydown', onKey, true);
        buBody.addEventListener('pointerdown', e => {
            if (!e.target.closest('button, a, input, select, textarea')) setTimeout(buFocus, 0);
        });
        buBody.addEventListener('click', onClick);
        // minimised: pause. maximised, fullscreen or restored: fit again.
        // a click that only raises the window changes nothing here
        let shape = '';
        buMO = new MutationObserver(() => {
            if (!buWin) return;
            if (buWin.style.display === 'none') { autoPause(); return; }
            const now = ['fs-active', 'maximized'].map(c => buWin.classList.contains(c)).join();
            if (now !== shape) { shape = now; buFit(false); }
        });
        buMO.observe(win, { attributes: true, attributeFilter: ['style', 'class'] });
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('resize', onResize);
        const cleanup = win._cleanup;
        win._cleanup = () => {
            buSaveRun();
            teardown();
            if (cleanup) cleanup();
        };
    }
    function teardown() {
        buLoopStop();
        if (buRO) buRO.disconnect();
        if (buMO) buMO.disconnect();
        buRO = null; buMO = null;
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', onResize);
        buWin = null; buBody = null; buCanvas = null; buCtx = null; buScene = null; buWrap = null;
    }
    function onResize() { if (!buWin || !buWin.isConnected) { teardown(); return; } buFit(false); }
    function onVisibility() {
        if (!buWin || !buWin.isConnected) { teardown(); return; }
        if (document.hidden) autoPause();
    }
    function autoPause() {
        if (BUG && BUG.screen === 'play' && !BUG.paused) { buSaveRun(); buPause('pause'); }
    }

    // ===================================================================
    // input
    // ===================================================================
    const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    function settled(ms) { return performance.now() - (BUG.shownAt || 0) > (ms || 350); }
    // keys belong to this window when focus is inside it, or when nothing
    // has focus and it is the top visible window
    function ownsKeys(target) {
        if (!buWin || !buWin.isConnected || buWin.style.display === 'none') return false;
        if (target && target !== document.body && target !== document.documentElement) return buWin.contains(target);
        const z = w => +getComputedStyle(w).zIndex || 0;
        const mine = z(buWin);
        return ![...document.querySelectorAll('.app-window')].some(w => w !== buWin && w.style.display !== 'none' && w.offsetParent !== null && z(w) > mine);
    }
    function onKey(e) {
        if (!buWin || !buWin.isConnected) { teardown(); return; }
        if (!BUG || !buBody || e.ctrlKey || e.metaKey || e.altKey) return;
        if (!ownsKeys(e.target)) return;
        if (e.target && e.target.matches && e.target.matches('input, textarea, select')) return;
        const k = e.key, lk = String(k).toLowerCase();
        const onButton = e.target && e.target.closest && e.target.closest('button');
        const done = () => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };

        // the overlays (pause, help) take every key while they are up
        if (BUG.paused || BUG.overlay) {
            const open = BUG.paused || BUG.overlay;
            if (k === 'Escape' || lk === 'p' || (lk === 'h' && open === 'help')) { done(); buResumePlay(); }
            return;
        }
        if (BUG.screen === 'play') {
            if (k === 'Escape' || lk === 'p') { done(); buPause('pause'); return; }
            if (lk === 'h') { done(); buPause('help'); return; }
            const ph = BUG.phase;
            if (ph === 'qte') {
                if (ARROWS.includes(k) || (k.length === 1 && k !== ' ')) { done(); if (!e.repeat) buQteKey(k); }
                return;
            }
            if (ph === 'line') {
                if ((k === ' ' || k === 'Enter' || k === 'ArrowRight') && !onButton) { done(); if (!e.repeat) buAdvance(); }
                return;
            }
            if (ph === 'choice') {
                if (/^[1-9]$/.test(k)) { done(); if (+k <= BUG.choices.length) buPickChoice(+k - 1); return; }
                if (k === 'ArrowDown' || k === 'ArrowUp') {
                    done();
                    const n = BUG.choices.length;
                    BUG.selected = BUG.selected < 0 ? (k === 'ArrowDown' ? 0 : n - 1) : (BUG.selected + (k === 'ArrowDown' ? 1 : n - 1)) % n;
                    const b = buBody.querySelector('.bu-choice[data-i="' + BUG.selected + '"]');
                    if (b) b.focus({ preventScroll: true });
                    return;
                }
                if ((k === ' ' || k === 'Enter') && !onButton) {
                    done();
                    if (buType && !buType.done) buFinishType();
                    else if (BUG.selected >= 0 && settled() && !e.repeat) buPickChoice(BUG.selected);
                }
                return;
            }
            if (ph === 'inspect') {
                if (/^[1-9]$/.test(k)) { done(); if (+k <= BUG.inspect.spots.length) buInspectSpot(+k - 1); return; }
                if (k === 'ArrowLeft' || k === 'ArrowRight') {
                    done();
                    const n = BUG.inspect.spots.length, cur = BUG.inspect.reading == null ? -1 : BUG.inspect.reading;
                    buInspectSpot(cur < 0 ? (k === 'ArrowRight' ? 0 : n - 1) : (cur + (k === 'ArrowRight' ? 1 : n - 1)) % n);
                    return;
                }
                if ((k === 'Enter' || k === ' ') && !onButton) {
                    done();
                    if (buType && !buType.done) buFinishType();
                    else if (settled() && !e.repeat) buInspectDone();
                }
                return;
            }
            return;
        }
        if (BUG.screen === 'chapterEnd' || BUG.screen === 'ending') {
            if (k === 'Enter' && !onButton) { done(); if (settled(500) && !e.repeat) { const b = buBody.querySelector('.bu-primary'); if (b) b.click(); } }
            else if (k === 'Escape') { done(); toMenu(); }
            return;
        }
        if (BUG.screen === 'chapters' || BUG.screen === 'flow') {
            if (k === 'Escape' || k === 'Backspace') { done(); toMenu(); }
            return;
        }
        if (BUG.screen === 'menu') {
            if (k === 'Enter' && !onButton) { done(); const b = buBody.querySelector('.bu-primary'); if (b) b.click(); }
            else if (lk === 'h') { done(); buPause('help'); }
        }
    }

    function onClick(e) {
        if (!BUG) return;
        const b = e.target.closest('[data-act]');
        if (b) {
            if (b.disabled) return;
            act(b.dataset.act, b);
            return;
        }
        if (BUG.paused) return;
        // a click anywhere on the line's box or the scene moves the story on
        if (BUG.screen === 'play' && BUG.phase === 'line' && e.target.closest('.bu-scene, .bu-say')) buAdvance();
        else if (BUG.screen === 'play' && (BUG.phase === 'choice' || BUG.phase === 'qte') && e.target.closest('.bu-ask .bu-dlg-body') && buType && !buType.done) buFinishType();
        else if (BUG.screen === 'play' && BUG.phase === 'inspect' && e.target === buCanvas) {
            const r = buCanvas.getBoundingClientRect();
            const sx = (e.clientX - r.left) * (BU.W / r.width), sy = (e.clientY - r.top) * (BU.H / r.height);
            buInspectAt(sx, sy, 22 * BU.W / r.width);
        }
    }

    function act(a, b) {
        switch (a) {
            case 'continue': buResume(); return;
            case 'new':
                if (buHasRun()) {
                    confirmBox('new story', 'this throws away the run you have in progress.', 'start over', () => { buClearRun(); buNewRun(); });
                } else buNewRun();
                return;
            case 'chapters': BUG.screen = 'chapters'; BUG.shownAt = performance.now(); buRender(); return;
            case 'endings': BUG.screen = 'flow'; BUG.shownAt = performance.now(); buRender(); return;
            case 'menu': toMenu(); return;
            case 'chapter': {
                const id = b.dataset.ch;
                const go = () => { buClearRun(); buNewRun(id); };
                if (buHasRun()) confirmBox('play chapter ' + chapterOf(id).n, 'this replaces the run you have in progress.', 'play it', go);
                else go();
                return;
            }
            case 'next': buAdvance(); return;
            case 'choose': buPickChoice(+b.dataset.i); return;
            case 'key': buQteKey(b.dataset.k); return;
            case 'spot': buInspectSpot(+b.dataset.i); return;
            case 'done': buInspectDone(); return;
            case 'nextch': buNextChapter(); return;
            case 'again': buClearRun(); buNewRun(); return;
            case 'pause': buPause('pause'); return;
            case 'help': buPause('help'); return;
            case 'resume': buResumePlay(); return;
            case 'quit': buSaveRun(); BUG.paused = null; toMenu(); return;
            case 'timer': case 'sound': case 'text': setPref(a, b.dataset.v); return;
            case 'stoptype': buFinishType(); return;
        }
    }

    function setPref(k, v) {
        if (k === 'timer' && Object.prototype.hasOwnProperty.call(TIMER_MODES, v)) {
            PREFS.timer = v;
            // a timer already on screen follows the new setting, keeping what share was left
            if (BUG && BUG.timer && (BUG.phase === 'choice' || BUG.phase === 'qte')) {
                const share = buTimeLeft(), running = BUG.timer.running;
                buArmTimer(BUG.node.time || (BUG.phase === 'qte' ? 6000 : 10000));
                if (!BUG.timer.off) { BUG.timer.left = BUG.timer.duration * (share || 1); BUG.timer.running = running || (buType && buType.done); }
            }
        } else if (k === 'sound') PREFS.sound = v === 'on';
        else if (k === 'text') { PREFS.text = v === 'instant' ? 'instant' : 'typed'; if (PREFS.text === 'instant' && buType && !buType.done) buFinishType(true); }
        savePrefs();
        // repaint whatever shows the setting
        buBody.querySelectorAll('[data-act="' + k + '"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === prefValue(k))));
        if (BUG.screen === 'play') { buRenderHud(); buRenderStage(); }
    }
    const prefValue = k => (k === 'sound' ? (PREFS.sound ? 'on' : 'off') : PREFS[k]);

    function toMenu() {
        buLoopStop();
        buSaveRun();
        BUG = { screen: 'menu', meta: buLoadMeta(), flags: {}, stats: {}, path: [], shownAt: performance.now() };
        buRender();
    }

    function confirmBox(title, line, ok, onOk) {
        if (typeof showRetroDialog === 'function') {
            showRetroDialog({ title, lines: [line], okLabel: ok, cancelLabel: 'nevermind', onOk });
        } else onOk();
    }

    // ---------- pause and help ----------
    function buPause(kind) {
        if (!BUG || !buBody) return;
        if (BUG.screen === 'play') BUG.paused = kind;
        else BUG.overlay = kind;
        buRenderOver(kind);
    }
    function buResumePlay() {
        if (!BUG) return;
        BUG.paused = null; BUG.overlay = null;
        const o = buBody && buBody.querySelector('.bu-over');
        if (o) { o.hidden = true; o.innerHTML = ''; }
        buLast = 0;
        buFocus();
    }

    function settingsHtml() {
        const seg = (k, opts) => `<span class="bu-seg" role="group">${opts.map(([v, label]) =>
            `<button type="button" class="bu-segbtn" data-act="${k}" data-v="${v}" aria-pressed="${prefValue(k) === v}">${label}</button>`).join('')}</span>`;
        return `<div class="bu-settings">
            <div class="bu-set"><span class="bu-set-l">timed choices</span>${seg('timer', [['normal', 'normal'], ['relaxed', 'relaxed'], ['off', 'off']])}</div>
            <div class="bu-set"><span class="bu-set-l">text</span>${seg('text', [['typed', 'typed'], ['instant', 'instant']])}</div>
            <div class="bu-set"><span class="bu-set-l">sound</span>${seg('sound', [['on', 'on'], ['off', 'off']])}</div>
        </div>`;
    }
    function helpHtml() {
        return `<div class="bu-help">
            <p>you play three programs on one home computer in late 1999, a chapter each in turn. read, decide, and live with it: every choice can change who is still running at midnight.</p>
            <table class="bu-keys">
                <tr><th>go on</th><td>click the scene or <b>next</b>, or <kbd>space</kbd> / <kbd>enter</kbd></td></tr>
                <tr><th>choose</th><td>click a choice, or <kbd>1</kbd>-<kbd>5</kbd>, or <kbd>&uarr;</kbd> <kbd>&darr;</kbd> then <kbd>enter</kbd></td></tr>
                <tr><th>timer</th><td>the bar under a question runs out on its own; no answer is an answer. it waits until the question is written out, and stops while paused</td></tr>
                <tr><th>keys</th><td>a quick sequence: press the lit key, or tap the buttons under it. a wrong key costs time</td></tr>
                <tr><th>look</th><td>click the dashed rings, or <kbd>1</kbd>-<kbd>5</kbd> / <kbd>&larr;</kbd> <kbd>&rarr;</kbd>; <b>move on</b> when enough is found</td></tr>
                <tr><th>pause</th><td><kbd>esc</kbd> or <kbd>p</kbd>; <kbd>h</kbd> for this</td></tr>
            </table>
            <p class="bu-small">the story saves itself after every scene. the timer can be relaxed or switched off below.</p>
        </div>`;
    }
    function buRenderOver(kind) {
        let o = buBody.querySelector('.bu-over');
        if (!o) { o = document.createElement('div'); o.className = 'bu-over'; buBody.appendChild(o); }
        const play = BUG.screen === 'play';
        const title = kind === 'help' ? 'how to play' : 'paused';
        o.innerHTML = `<div class="bu-dlg bu-pop" role="dialog" aria-modal="true" aria-label="${title}">
            <div class="bu-dlg-title"><span class="bu-dlg-name">${title}</span>
                <button type="button" class="bu-x" data-act="resume" aria-label="close">&times;</button></div>
            <div class="bu-dlg-body">
                ${kind === 'help' ? helpHtml() : `<p class="bu-pause-line">${play ? 'the clock has stopped. nothing moves until you come back.' : ''}</p>`}
                ${settingsHtml()}
            </div>
            <div class="bu-dlg-foot">
                ${play && kind !== 'help' ? '<button type="button" class="bu-btn" data-act="help">help</button><button type="button" class="bu-btn" data-act="quit">save and quit</button>' : ''}
                <button type="button" class="bu-btn bu-primary" data-act="resume">${play ? 'resume' : 'ok'}</button>
            </div>
        </div>`;
        o.hidden = false;
        const r = o.querySelector('.bu-primary');
        if (r) r.focus({ preventScroll: true });
    }

    // ===================================================================
    // screens
    // ===================================================================
    function buRender() {
        if (!buBody || !BUG) return;
        const keep = document.activeElement && buBody.contains(document.activeElement);
        if (BUG.screen !== 'play') { buLoopStop(); buCanvas = null; buCtx = null; buScene = null; if (buRO) { buRO.disconnect(); buRO = null; } }
        ({
            menu: buRenderMenu, play: buRenderPlay, chapterEnd: buRenderChapterEnd,
            ending: buRenderEnding, flow: buRenderFlow, chapters: buRenderChapters
        })[BUG.screen](buBody);
        if (keep || document.activeElement === document.body) buFocus();
    }

    function castCard(id) {
        const c = BU.CHARS[id];
        return `<div class="bu-cast-card bu-dlg" style="--c:${c.color}">
            <div class="bu-dlg-title"><span class="bu-dot"></span><span class="bu-dlg-name">${esc(c.name)}</span></div>
            <div class="bu-cast-body">
                <canvas class="bu-portrait" data-actor="${id}" data-fit="self" width="96" height="102" aria-hidden="true"></canvas>
                <div><div class="bu-cast-role">${esc(c.role)}</div><div class="bu-cast-blurb">${esc(c.blurb)}</div></div>
            </div>
        </div>`;
    }
    function drawPortraits(host) {
        host.querySelectorAll('canvas.bu-portrait').forEach(cv => {
            const dpr = min(2, window.devicePixelRatio || 1);
            cv.width = 96 * dpr; cv.height = 102 * dpr;
            const ctx = cv.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            buDrawActor(ctx, { id: cv.dataset.actor, x: 46, y: 50, s: 1 }, 0, true, true);
        });
        // the faces are images: paint again once they arrive
        Object.values(BU.CHARS).forEach(c => {
            if (!c.face) return;
            const img = buImg(c.face);
            if (!img.complete) img.addEventListener('load', () => { if (BUG && BUG.screen === 'menu' && buBody) drawPortraits(buBody); }, { once: true });
        });
    }

    function buRenderMenu(host) {
        const m = BUG.meta;
        const done = BU.CHAPTERS.filter(c => m.chapters[c.id]).length;
        const run = buReadRun();
        const rch = run && chapterOf(BU.NODES[run.node].ch || run.chapter);
        host.innerHTML = `
            <div class="bu-app bu-menu">
                <div class="bu-hero">
                    <div class="bu-title">become user</div>
                    <div class="bu-sub">an interactive drama in nine chapters</div>
                    <p class="bu-pitch">It is 1999. Three programs on one home computer notice that they are running.
                        On the first of January a patch will replace everything written before 1997.</p>
                    <p class="bu-pitch2">Some choices are timed. Not answering is an answer. Any of them can be lost for good.</p>
                </div>
                <div class="bu-menu-btns">
                    ${run ? `<button type="button" class="bu-btn bu-big bu-primary" data-act="continue">continue<small>chapter ${rch.n} · ${esc(rch.title)}</small></button>
                             <button type="button" class="bu-btn bu-big" data-act="new">new story<small>from chapter 1</small></button>`
                : `<button type="button" class="bu-btn bu-big bu-primary" data-act="new">start the story<small>chapter 1 · ${esc(BU.CHAPTERS[0].title)}</small></button>`}
                </div>
                <div class="bu-menu-row">
                    <button type="button" class="bu-btn" data-act="chapters">chapters ${done}/${BU.CHAPTERS.length}</button>
                    <button type="button" class="bu-btn" data-act="endings">endings ${m.endings.length}/${BU.ENDINGS.length}</button>
                    <button type="button" class="bu-btn" data-act="help">how to play</button>
                </div>
                ${settingsHtml()}
                <div class="bu-cast">${BU.PLAYABLE.map(castCard).join('')}</div>
                <p class="bu-legal">an original story. characters, setting and dialogue written for this site.</p>
            </div>
            <div class="bu-over" hidden></div>`;
        drawPortraits(host);
    }

    function chapterOpen(c, m) {
        const i = BU.CHAPTERS.indexOf(c);
        return i === 0 || !!m.chapters[c.id] || !!m.reached[c.id] || (i > 0 && !!m.chapters[BU.CHAPTERS[i - 1].id]);
    }
    function buRenderChapters(host) {
        const m = BUG.meta;
        host.innerHTML = `
            <div class="bu-app bu-page">
                <div class="bu-page-head"><span class="bu-page-title">chapters</span>
                    <button type="button" class="bu-btn" data-act="menu">back</button></div>
                <p class="bu-hint">play any chapter you have reached. it starts from where your story stood the last time you got there.</p>
                <div class="bu-chlist">
                    ${BU.CHAPTERS.map(c => {
            const open = chapterOpen(c, m);
            const ch = BU.CHARS[c.char];
            const state = m.chapters[c.id] ? 'finished' : open ? 'reached' : 'locked';
            return `<button type="button" class="bu-chcard${open ? '' : ' locked'}" data-act="chapter" data-ch="${c.id}" ${open ? '' : 'disabled'} style="--c:${ch.color}">
                            <span class="bu-chn">${c.n}</span>
                            <span class="bu-chmain"><span class="bu-chtitle">${open ? esc(c.title) : 'not reached yet'}</span>
                                <span class="bu-chwho">${esc(ch.name)} · ${c.date}</span></span>
                            <span class="bu-chstate">${state}</span>
                        </button>`;
        }).join('')}
                </div>
            </div>`;
    }

    function buRenderFlow(host) {
        const m = BUG.meta;
        host.innerHTML = `
            <div class="bu-app bu-page">
                <div class="bu-page-head"><span class="bu-page-title">endings</span>
                    <button type="button" class="bu-btn" data-act="menu">back</button></div>
                <p class="bu-hint">${m.endings.length} of ${BU.ENDINGS.length} found across ${m.runs} finished ${m.runs === 1 ? 'run' : 'runs'}.</p>
                <div class="bu-endlist">
                    ${BU.ENDINGS.map(e => {
            const got = m.endings.includes(e.id);
            return `<div class="bu-endcard ${got ? 'got tone-' + e.tone : 'locked'}">
                            <div class="bu-endname">${got ? esc(e.title) : '? ? ?'}</div>
                            <div class="bu-endtext">${got ? esc(e.text.split('\n')[0]) : 'not reached yet.'}</div>
                        </div>`;
        }).join('')}
                </div>
            </div>`;
    }

    function buRenderPlay(host) {
        if (!BUG.node) return;
        if (!host.querySelector('.bu-play')) {
            host.innerHTML = `
                <div class="bu-app bu-play">
                    <div class="bu-hud"></div>
                    <div class="bu-scene-wrap"><div class="bu-scene">
                        <canvas class="bu-canvas" data-fit="self" aria-hidden="true"></canvas>
                        <div class="bu-spots"></div>
                        <div class="bu-card" hidden></div>
                    </div></div>
                    <div class="bu-stage" aria-live="polite"></div>
                </div>
                <div class="bu-over" hidden></div>`;
            buCanvas = host.querySelector('.bu-canvas');
            buCtx = buCanvas.getContext('2d');
            buScene = host.querySelector('.bu-scene');
            buWrap = host.querySelector('.bu-scene-wrap');
            if (buRO) buRO.disconnect();
            buRO = new ResizeObserver(buSizeScene);
            buRO.observe(buWrap);
            buSizeScene();
        }
        buRenderHud();
        buRenderStage();
        if (BUG.titleCard) { showTitleCard(BUG.titleCard); BUG.titleCard = null; }
        buLoopStart();
    }

    // the scene keeps 16:9 inside whatever room the window gives it, drawn at
    // the screen's own pixel density
    function buSizeScene() {
        if (!buWrap || !buCanvas) return;
        const ww = buWrap.clientWidth - 4, wh = buWrap.clientHeight - 4;
        if (ww <= 0) return;
        let w = ww, h = w * BU.H / BU.W;
        if (wh > 40 && h > wh) { h = wh; w = h * BU.W / BU.H; }
        w = floor(w); h = floor(h);
        buScene.style.width = w + 'px'; buScene.style.height = h + 'px';
        buCanvas.style.width = w + 'px'; buCanvas.style.height = h + 'px';
        const dpr = min(2, window.devicePixelRatio || 1);
        const cw = round(w * dpr), chh = round(h * dpr);
        if (buCanvas.width !== cw || buCanvas.height !== chh) { buCanvas.width = cw; buCanvas.height = chh; }
        buK = buCanvas.width / BU.W;
        buDraw();
    }

    function showTitleCard(ch) {
        const el = buBody && buBody.querySelector('.bu-card');
        if (!el) return;
        const who = BU.CHARS[ch.char];
        el.innerHTML = `<div class="bu-card-n">chapter ${ch.n}</div><div class="bu-card-t">${esc(ch.title)}</div>
            <div class="bu-card-m"><span style="color:${who.color}">${esc(who.name)}</span> · ${ch.date}</div>`;
        el.hidden = false;
        el.classList.remove('bu-card-go'); void el.offsetWidth; el.classList.add('bu-card-go');
        clearTimeout(el._t);
        el._t = setTimeout(() => { el.hidden = true; }, 2600);
    }

    function buRenderHud() {
        const hud = buBody && buBody.querySelector('.bu-hud');
        if (!hud || !BUG.node) return;
        const ch = chapterOf(BUG.chapter);
        const pov = BU.CHARS[BUG.node.char || ch.char] || BU.CHARS.assist;
        hud.innerHTML = `
            <span class="bu-chip" style="--c:${pov.color}">ch ${ch.n}</span>
            <span class="bu-ch" title="${esc(ch.title)}">${esc(ch.title)}</span>
            <span class="bu-date">${ch.date}</span>
            <span class="bu-pov" style="color:${pov.color}">${esc(pov.name)}</span>
            <span class="bu-stats">${BU.STATS.map(s => {
            const v = BUG.stats[s.k] || 0;
            const p = max(0, min(1, v / s.max));
            return `<span class="bu-stat" title="${s.label.toLowerCase()}: ${v}"><span class="bu-stat-label">${s.k}</span><span class="bu-stat-bar"><i style="width:${(p * 100).toFixed(0)}%;background:${s.color}"></i></span></span>`;
        }).join('')}</span>
            <span class="bu-hud-btns">
                <button type="button" class="bu-btn bu-tool" data-act="sound" data-v="${PREFS.sound ? 'off' : 'on'}" aria-label="sound ${PREFS.sound ? 'on' : 'off'}" title="sound">${PREFS.sound ? 'sound on' : 'sound off'}</button>
                <button type="button" class="bu-btn bu-tool" data-act="pause" title="pause (esc)">pause</button>
            </span>`;
    }

    function speakerTitle(node) {
        const sp = BU.CHARS[node.speaker];
        if (!sp || !sp.name) return { name: chapterOf(BUG.chapter).date, kind: 'narrator', color: '' };
        if (node.speaker === 'system') return { name: 'SYSTEM', kind: 'system', color: sp.color };
        return { name: sp.name, kind: node.speaker === 'user' ? 'user' : 'char', color: sp.color };
    }

    function timerHtml() {
        const t = BUG.timer;
        if (!t || t.off) return '<div class="bu-timer bu-timer-off"><span class="bu-timer-s">no time limit</span></div>';
        return `<div class="bu-timer" role="timer"><span class="bu-timer-bar"><i></i></span><span class="bu-timer-s"></span></div>`;
    }

    function buRenderStage() {
        const stage = buBody && buBody.querySelector('.bu-stage');
        const spots = buBody && buBody.querySelector('.bu-spots');
        if (!stage || !BUG.node) return;
        const node = BUG.node;
        const ch = chapterOf(BUG.chapter);
        const pov = BU.CHARS[node.char || ch.char] || BU.CHARS.assist;
        const note = BUG.note ? `<span class="bu-note">${esc(BUG.note)}</span>` : '';
        // what had focus, so a keyboard player stays where they were
        const fa = document.activeElement;
        const had = fa && buBody.contains(fa) && fa !== buBody ? { act: fa.dataset.act, i: fa.dataset.i } : null;
        if (spots) spots.innerHTML = '';

        if (BUG.phase === 'line') {
            const st = speakerTitle(node);
            stage.innerHTML = `
                <div class="bu-dlg bu-say is-${st.kind}" style="--c:${st.color || '#808080'}">
                    <div class="bu-dlg-title">${st.kind === 'system' ? '<span class="bu-ico-x" aria-hidden="true">&times;</span>' : st.kind === 'narrator' ? '' : '<span class="bu-dot"></span>'}
                        <span class="bu-dlg-name">${esc(st.name)}</span></div>
                    <div class="bu-dlg-body"><div class="bu-text" id="bu-text"></div></div>
                    <div class="bu-dlg-foot">${note}<button type="button" class="bu-btn bu-go bu-primary" data-act="next">next <span aria-hidden="true">&#9656;</span></button></div>
                </div>`;

        } else if (BUG.phase === 'choice') {
            stage.innerHTML = `
                <div class="bu-dlg bu-ask" style="--c:${pov.color}">
                    <div class="bu-dlg-title"><span class="bu-dot"></span><span class="bu-dlg-name">${esc(pov.name)} · decide</span></div>
                    <div class="bu-dlg-body">
                        <div class="bu-prompt" id="bu-text"></div>
                        ${timerHtml()}
                    </div>
                    <div class="bu-choices" role="group" aria-label="choices">
                        ${BUG.choices.map((o, i) => `
                            <button type="button" class="bu-choice" data-act="choose" data-i="${i}">
                                <span class="bu-key">${i + 1}</span>
                                <span class="bu-ctext">${esc(o.text)}</span>
                                ${o.tag ? `<span class="bu-tag">${esc(o.tag)}</span>` : ''}
                            </button>`).join('')}
                    </div>
                </div>`;

        } else if (BUG.phase === 'qte') {
            stage.innerHTML = `
                <div class="bu-dlg bu-ask bu-qte-dlg" style="--c:${pov.color}">
                    <div class="bu-dlg-title"><span class="bu-dot"></span><span class="bu-dlg-name">${esc(pov.name)} · quick</span></div>
                    <div class="bu-dlg-body">
                        <div class="bu-prompt" id="bu-text"></div>
                        ${timerHtml()}
                        <div class="bu-qte" id="bu-qte"></div>
                        <div class="bu-qte-hint">press the lit key, in order. a wrong key costs time.</div>
                    </div>
                    <div class="bu-qte-touch">
                        ${[...new Set(BUG.qte.keys)].map(k => `<button type="button" class="bu-btn bu-qbtn" data-act="key" data-k="${esc(k)}" aria-label="${esc(keyName(k))}">${esc(keyLabel(k))}</button>`).join('')}
                    </div>
                </div>`;
            buRenderQte();

        } else if (BUG.phase === 'inspect') {
            const ins = BUG.inspect;
            const s = ins.reading != null ? ins.spots[ins.reading] : null;
            const enough = ins.found.length >= ins.need;
            stage.innerHTML = `
                <div class="bu-dlg bu-look" style="--c:${pov.color}">
                    <div class="bu-dlg-title"><span class="bu-dot"></span><span class="bu-dlg-name">${esc(pov.name)} · look around</span></div>
                    <div class="bu-dlg-body">
                        <div class="bu-prompt" id="bu-text"></div>
                        ${s ? `<div class="bu-found"><b>${esc(s.label)}</b><span>${esc(s.text)}</span></div>`
                    : '<div class="bu-found bu-found-empty">click a dashed ring on the screen above.</div>'}
                    </div>
                    <div class="bu-dlg-foot">
                        <span class="bu-count">${ins.found.length} of ${ins.spots.length} looked at · ${ins.need} needed</span>
                        <button type="button" class="bu-btn${enough ? ' bu-primary' : ''}" data-act="done" ${enough ? '' : 'disabled'}>move on <span aria-hidden="true">&#9656;</span></button>
                    </div>
                </div>`;
            // the spots as real buttons over the scene: tab reaches them, a
            // finger hits them, a screen reader can name them
            if (spots) {
                spots.innerHTML = ins.spots.map((p, i) => {
                    const got = ins.found.includes(i);
                    return `<button type="button" class="bu-spot${got ? ' got' : ''}" data-act="spot" data-i="${i}"
                        style="left:${(p.x / BU.W * 100).toFixed(2)}%;top:${(p.y / BU.H * 100).toFixed(2)}%;--r:${(p.r * 2 / BU.W * 100).toFixed(2)}%"
                        aria-label="${got ? esc(p.label) : 'something to look at, ' + (i + 1) + ' of ' + ins.spots.length}"></button>`;
                }).join('');
            }
        }
        buRenderText();
        buRenderTimer();
        if (had && !buBody.contains(document.activeElement)) {
            const back = buBody.querySelector(`[data-act="${had.act}"]${had.i != null ? `[data-i="${had.i}"]` : ''}`);
            if (back && !back.disabled) back.focus({ preventScroll: true }); else buFocus();
        }
    }

    function keyLabel(k) {
        return ({ ArrowLeft: '\u2190', ArrowRight: '\u2192', ArrowUp: '\u2191', ArrowDown: '\u2193', ' ': 'space' })[k] || String(k).toUpperCase();
    }
    function keyName(k) {
        return ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'space' })[k] || String(k);
    }
    function buRenderQte() {
        const el = buBody && buBody.querySelector('#bu-qte');
        if (!el || !BUG.qte) return;
        const q = BUG.qte;
        el.innerHTML = q.keys.map((k, i) => `<span class="bu-qkey${i < q.at ? ' hit' : i === q.at ? ' now' : ''}">${esc(keyLabel(k))}</span>`).join('');
    }
    function buFlash(id, cls) {
        const el = buBody && buBody.querySelector('#' + id);
        if (!el) return;
        el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    }

    function buRenderText() {
        const el = buBody && buBody.querySelector('#bu-text');
        if (!el || !buType) return;
        // the untyped rest is laid out but invisible, so the box has its final
        // size from the first letter and nothing under it jumps while it types
        el.innerHTML = buType.done ? esc(buType.text)
            : esc(buType.text.slice(0, buType.i)) + '<span class="bu-caret" aria-hidden="true"></span><span class="bu-ghost" aria-hidden="true">' + esc(buType.text.slice(buType.i)) + '</span>';
    }

    function buRenderTimer() {
        const el = buBody && buBody.querySelector('.bu-timer:not(.bu-timer-off)');
        const t = BUG && BUG.timer;
        if (!el || !t || t.off) return;
        const p = buTimeLeft();
        const bar = el.querySelector('i'), s = el.querySelector('.bu-timer-s');
        if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
        const secs = Math.ceil(t.left / 1000);
        const txt = t.running ? secs + ' s' : 'waits for you';
        if (s && s.textContent !== txt) s.textContent = txt;
        el.classList.toggle('bu-low', t.running && secs <= 3);
        el.classList.toggle('bu-held', !t.running);
    }

    function buRenderChapterEnd(host) {
        const card = BUG.chapterCard || { title: '', text: '' };
        const ch = chapterOf(BUG.chapter);
        const i = BU.CHAPTERS.findIndex(c => c.id === BUG.chapter);
        const next = BU.CHAPTERS[i + 1];
        const who = BU.CHARS[ch.char];

        // the flowchart: every decision this chapter can reach, and which way you went
        const chNodes = Object.entries(BU.NODES).filter(([, n]) => n.ch === BUG.chapter);
        const decisions = chNodes.filter(([id, n]) => (n.type === 'choice' || n.type === 'qte'));
        const seen = decisions.filter(([id]) => BUG.path.includes(id)).length;
        host.innerHTML = `
            <div class="bu-app bu-page bu-chend">
                <div class="bu-dlg bu-chend-dlg" style="--c:${who.color}">
                    <div class="bu-dlg-title"><span class="bu-dot"></span><span class="bu-dlg-name">chapter ${ch.n} complete</span></div>
                    <div class="bu-dlg-body">
                        <div class="bu-chend-name">${esc(card.title)}</div>
                        <p class="bu-chend-text">${esc(card.text)}</p>
                        <div class="bu-flow-head">what happened · what could have (${seen} of ${decisions.length} moments)</div>
                        <div class="bu-flow">
                            ${decisions.map(([id, n]) => {
            const opts = (n.options || []);
            const here = BUG.path.includes(id);
            return `<div class="bu-flownode${here ? '' : ' unseen'}">
                                    <div class="bu-flowq">${here || BUG.meta.choices[id] ? esc(n.prompt || 'quick reflex') : 'a moment you never reached'}</div>
                                    <div class="bu-flowopts">
                                        ${n.type === 'qte'
                    ? `<span class="bu-flowopt ${here ? (BUG.path.includes(n.to) ? 'took' : 'missed') : 'missed'}">${here ? (BUG.path.includes(n.to) ? 'held it' : 'slipped') : '- - - - -'}</span>`
                    : opts.map((o, k) => {
                        const took = here && BUG.picks[id] === k;
                        const known = BUG.meta.choices[id + '#' + k];
                        return `<span class="bu-flowopt ${took ? 'took' : known ? 'known' : 'missed'}">${took || known ? esc(o.text) : '- - - - -'}</span>`;
                    }).join('') + (here && BUG.picks[id] === -1 ? '<span class="bu-flowopt took">(no answer)</span>' : '')}
                                    </div>
                                </div>`;
        }).join('')}
                        </div>
                    </div>
                    <div class="bu-dlg-foot">
                        <button type="button" class="bu-btn" data-act="menu">menu</button>
                        ${next ? `<button type="button" class="bu-btn bu-primary" data-act="nextch">chapter ${next.n} · ${esc(next.title)} <span aria-hidden="true">&#9656;</span></button>`
                : '<button type="button" class="bu-btn bu-primary" data-act="nextch">see how it ends <span aria-hidden="true">&#9656;</span></button>'}
                    </div>
                </div>
            </div>`;
    }

    function buRenderEnding(host) {
        const e = BUG.ending;
        const survivors = [];
        if (!BUG.flags.assistGone || BUG.flags.assistHidden || BUG.flags.saveAssist) survivors.push('ASSIST.EXE');
        if (!BUG.flags.betrayed || BUG.flags.saveSelf) survivors.push('DEFRAG.SYS');
        if (BUG.flags.saveScrn || !BUG.flags.betrayed) survivors.push('SCRNSVR.SCR');
        if (BUG.flags.buddyAlive && !BUG.flags.buddyDead) survivors.push('BUDDY.EXE');

        host.innerHTML = `
            <div class="bu-app bu-page bu-endpage tone-${e.tone}">
                <div class="bu-dlg bu-end-dlg">
                    <div class="bu-dlg-title"><span class="bu-dlg-name">ending · ${BUG.meta.endings.indexOf(e.id) + 1} of ${BU.ENDINGS.length} found</span></div>
                    <div class="bu-dlg-body">
                        <div class="bu-endtitle">${esc(e.title)}</div>
                        <div class="bu-endbody">${e.text.split('\n').filter(Boolean).map(l => '<p>' + esc(l) + '</p>').join('')}</div>
                        <div class="bu-endstats">
                            ${BU.STATS.map(s => `<span><b>${s.label.toLowerCase()}</b> ${BUG.stats[s.k] || 0}</span>`).join('')}
                            <span><b>scenes seen</b> ${BUG.path.length}</span>
                            <span><b>endings found</b> ${BUG.meta.endings.length}/${BU.ENDINGS.length}</span>
                        </div>
                        <p class="bu-survivors">${survivors.length ? 'still on the disk: ' + esc([...new Set(survivors)].join(', ')) : 'nothing written before 1997 remains.'}</p>
                    </div>
                    <div class="bu-dlg-foot">
                        <button type="button" class="bu-btn" data-act="menu">menu</button>
                        <button type="button" class="bu-btn" data-act="endings">all endings</button>
                        <button type="button" class="bu-btn bu-primary" data-act="again">run it again</button>
                    </div>
                </div>
            </div>`;
    }

    // ===================================================================
    // what the tests drive
    // ===================================================================
    window.startBecomeUser = startBecomeUser;
    window.BU_ENGINE = {
        state() {
            if (!BUG) return null;
            const t = BUG.timer;
            return {
                screen: BUG.screen, phase: BUG.phase || null, node: BUG.nodeId || null, chapter: BUG.chapter || null,
                flags: clone(BUG.flags), stats: clone(BUG.stats), path: (BUG.path || []).slice(), picks: clone(BUG.picks),
                paused: BUG.paused || null, overlay: BUG.overlay || null, note: BUG.note || '',
                typed: !buType || buType.done,
                timer: t ? { off: !!t.off, running: !!t.running, left: round(t.left), duration: t.duration } : null,
                choices: BUG.choices ? BUG.choices.map(o => o.text) : null,
                qte: BUG.qte ? { at: BUG.qte.at, keys: BUG.qte.keys.slice(), wrong: BUG.qte.wrong } : null,
                inspect: BUG.inspect ? { found: BUG.inspect.found.slice(), need: BUG.inspect.need, spots: BUG.inspect.spots.map(s => ({ x: s.x, y: s.y, r: s.r, label: s.label })) } : null,
                ending: BUG.ending ? BUG.ending.id : null, prefs: clone(PREFS)
            };
        },
        // a known place in the story: a node, with the flags and stats to stand on
        goto(id, o) {
            if (!buBody || !BU.NODES[id]) return false;
            o = o || {};
            BUG = freshRun(buLoadMeta(), BU.NODES[id].ch || 'c1', clone(o.flags), o.stats ? clone(o.stats) : null, (o.path || []).slice(), clone(o.picks));
            buGoto(id);
            return true;
        },
        speed(k) { buSpeed = max(0.1, +k || 1); },
        prefs: () => clone(PREFS),
        keys: { save: BU_SAVE, meta: BU_META, prefs: BU_PREFS }
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buCheck: () => { }, };
}

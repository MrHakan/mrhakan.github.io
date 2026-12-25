// ===================================================================
// documents.js — My Documents
//
// Every game on this site keeps its progress in localStorage, which is
// per browser, per device, and gone the moment somebody clears their
// site data. Echoes of the Tide had an export button. The other five
// did not, so anyone who switched browsers lost a run of Jokerz, a
// Become User playthrough, a Troll Problem meta, and a wizard.
//
// This is the folder that was missing: one window that knows where each
// game keeps its save, reads a human summary out of it, and lets you
// take the lot with you. The export is a base64 envelope with a version
// and a checksum on it, so an import can tell our blob from a paste of
// something else and refuse the second kind.
//
// The registry is the whole design. A game is a row in DOCS; adding one
// is adding an entry, and the window does not need to know anything
// else about it.
// ===================================================================

(function () {
    'use strict';

    const ENVELOPE = 'mrhakan98-documents';
    const ENVELOPE_VERSION = 1;

    // ---------- reading what is on the disk ----------
    const raw = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const json = k => { try { return JSON.parse(raw(k) || 'null'); } catch (e) { return null; } };

    const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

    // when a save was last written, if it says. not every game records it.
    function whenever(stamp) {
        if (!stamp) return '';
        const t = typeof stamp === 'number' ? stamp : Date.parse(stamp);
        if (!isFinite(t)) return '';
        const mins = Math.round((Date.now() - t) / 60000);
        if (mins < 1) return 'just now';
        if (mins < 60) return plural(mins, 'minute') + ' ago';
        const hours = Math.round(mins / 60);
        if (hours < 24) return plural(hours, 'hour') + ' ago';
        return plural(Math.round(hours / 24), 'day') + ' ago';
    }

    // ---------- the registry ----------
    // keys: everything this document owns. the first is the one that
    // decides whether the document exists at all.
    // summary: one line a person can read, out of whatever is stored.
    // 2000s classics: one row each so a backup carries their saves.
    const CLASSIC_DOCS = [
        ['battleship', 'battleship 98', 'ship', ['mrhakan98-battleship-stats', 'mrhakan98-battleship-save', 'mrhakan98-battleship-prefs']],
        ['okey', 'okey 98', 'tile', ['mrhakan98-okey-stats', 'mrhakan98-okey-save', 'mrhakan98-okey-prefs']],
        ['kartz', 'kartz 98', 'cards', ['mrhakan98-kartz-stats', 'mrhakan98-kartz-save', 'mrhakan98-kartz-prefs']],
        ['tavla', 'tavla 98', 'dice', ['mrhakan98-tavla-stats', 'mrhakan98-tavla-save', 'mrhakan98-tavla-prefs']],
        ['popz', 'popz 98', 'balloon', ['mrhakan98-popz-best', 'mrhakan98-popz-prefs']],
        ['goldclaw', 'gold claw 98', 'pickaxe', ['mrhakan98-goldclaw-best-level', 'mrhakan98-goldclaw-best-money']],
        ['pizzashift', 'pizza shift 98', 'pizza', ['mrhakan98-pizzashift-save']],
        ['learntoglide', 'learn to glide 98', 'penguin', ['mrhakan98-learntoglide-save', 'mrhakan98-learntoglide-records', 'mrhakan98-learntoglide-howto']],
        ['blockroll', 'block roll 98', 'brick', ['mrhakan98-blockroll-save']],
        ['deepdrill', 'deep drill 98', 'hand-rock', ['mrhakan98-deepdrill-save', 'mrhakan98-deepdrill-best']],
        ['lavatide', 'lava & tide 98', 'fire', ['mrhakan98-lavatide-best', 'mrhakan98-lavatide-prefs']],
        ['freecell', 'freecell 98', 'cards', ['mrhakan98-freecell-stats', 'mrhakan98-freecell-save', 'mrhakan98-freecell-prefs']],
        ['spider', 'spider solitaire 98', 'cards', ['mrhakan98-spider-stats', 'mrhakan98-spider-save', 'mrhakan98-spider-prefs']],
        ['hearts', 'hearts 98', 'heart', ['mrhakan98-hearts-stats', 'mrhakan98-hearts-save', 'mrhakan98-hearts-prefs']],
        ['poker', 'poker 98', 'cards', ['mrhakan98-poker-stats', 'mrhakan98-poker-save', 'mrhakan98-poker-prefs']],
        ['twentyone', '21 98', 'cards', ['mrhakan98-twentyone-stats', 'mrhakan98-twentyone-prefs']],
        ['slopez', 'slopez 98', 'ice', ['mrhakan98-slopez-stats', 'mrhakan98-slopez-save', 'mrhakan98-slopez-prefs']],
        ['splitz', 'splitz 98', 'sparkles', ['mrhakan98-splitz-stats', 'mrhakan98-splitz-save', 'mrhakan98-splitz-prefs']],
        ['bombz', 'bombz 98', 'bomb', ['mrhakan98-bombz-stats', 'mrhakan98-bombz-save', 'mrhakan98-bombz-prefs']],
        ['lobz', 'lobz 98', 'explosion', ['mrhakan98-lobz-stats', 'mrhakan98-lobz-save', 'mrhakan98-lobz-prefs']],
        ['arrowz', 'arrowz 98', 'target', ['mrhakan98-arrowz-stats', 'mrhakan98-arrowz-save', 'mrhakan98-arrowz-prefs']],
        ['scribblez', 'scribblez 98', 'pen', ['mrhakan98-scribblez-stats', 'mrhakan98-scribblez-save', 'mrhakan98-scribblez-prefs', 'mrhakan98-scribblez-tracks']],
        ['chainz', 'chainz 98', 'gem', ['mrhakan98-chainz-stats', 'mrhakan98-chainz-save', 'mrhakan98-chainz-prefs']]
    ].map(([id, name, icon, keys]) => ({
        id, name, icon, keys, open: id,
        summary() {
            const set = keys.filter(k => raw(k) !== null);
            return set.length ? { line: plural(set.length, 'saved file'), when: '' } : null;
        }
    }));
    const DOCS = [
        {
            id: 'echoes',
            name: 'echoes of the tide',
            icon: 'wave',
            keys: ['ECHOES_OF_THE_TIDE_SAVE', 'ECHOES_OF_THE_TIDE_SAVE_BACKUP'],
            open: 'echoes',
            summary() {
                const d = json('ECHOES_OF_THE_TIDE_SAVE');
                if (!d || !d.player) return null;
                const p = d.player;
                const bits = [p.name || 'a diver', 'level ' + (p.level || 1)];
                if (p.realm) bits.push(String(p.realm).replace(/_/g, ' '));
                if (p.act) bits.push('act ' + p.act);
                const stats = p.stats || {};
                if (stats.kills) bits.push(plural(stats.kills, 'kill'));
                if (stats.deaths) bits.push(plural(stats.deaths, 'death'));
                return { line: bits.join(' · '), when: whenever(d.save_timestamp) };
            }
        },
        {
            id: 'jokerz',
            name: 'jokerz 98',
            icon: 'cards',
            keys: ['jokerz98-run', 'jokerz98-best'],
            open: 'jokerz',
            summary() {
                const d = json('jokerz98-run');
                if (!d) return null;
                const bits = [];
                // saves from before the overhaul only share round and money
                if (d.week) bits.push('week ' + d.week);
                if (d.round) bits.push('round ' + d.round);
                if (typeof d.money === 'number') bits.push('$' + d.money);
                if (Array.isArray(d.plugins)) bits.push(plural(d.plugins.length, 'plug-in'));
                return { line: bits.length ? bits.join(' · ') : 'a run in progress', when: '' };
            }
        },
        {
            id: 'becomeuser',
            name: 'become user',
            icon: 'computer',
            keys: ['becomeuser-run-v1', 'becomeuser-meta-v1', 'becomeuser-prefs-v1'],
            open: 'becomeuser',
            summary() {
                const run = json('becomeuser-run-v1'), meta = json('becomeuser-meta-v1');
                if (!run && !meta) return null;
                const bits = [];
                if (run && /^c\d$/.test(run.chapter)) bits.push('chapter ' + run.chapter.slice(1));
                if (meta && meta.runs) bits.push(plural(meta.runs, 'run'));
                if (meta && Array.isArray(meta.endings) && meta.endings.length) bits.push(plural(meta.endings.length, 'ending'));
                return { line: bits.length ? bits.join(' · ') : (run ? 'a run in progress' : 'no run, but a history'), when: '' };
            }
        },
        {
            id: 'trailz',
            name: 'trailz 98',
            icon: 'motorbike',
            keys: ['mrhakan98-trailz-meta', 'mrhakan98-trailz-prefs'],
            open: 'trailz',
            summary() {
                const meta = json('mrhakan98-trailz-meta');
                if (!meta) return null;
                const bits = [];
                if (meta.matches) bits.push(plural(meta.matches, 'match', 'matches'));
                if (meta.wins) bits.push(meta.wins + ' won');
                if (meta.best) bits.push('longest ride ' + meta.best + 's');
                return { line: bits.length ? bits.join(' · ') : 'settings, no matches yet', when: '' };
            }
        },
        {
            id: 'blastz',
            name: 'blastz 98',
            icon: 'explosion',
            keys: ['mrhakan98-blastz-meta', 'mrhakan98-blastz-prefs'],
            open: 'blastz',
            summary() {
                const meta = json('mrhakan98-blastz-meta');
                if (!meta) return null;
                const bits = [];
                if (meta.matches) bits.push(plural(meta.matches, 'match', 'matches'));
                if (meta.wins) bits.push(meta.wins + ' won');
                if (meta.kos) bits.push(plural(meta.kos, 'knockout', 'knockouts'));
                return { line: bits.length ? bits.join(' · ') : 'settings, no matches yet', when: '' };
            }
        },
        {
            id: 'tankz',
            name: 'tankz 98',
            icon: 'helmet',
            keys: ['mrhakan98-tankz-meta', 'mrhakan98-tankz-prefs'],
            open: 'tankz',
            summary() {
                const meta = json('mrhakan98-tankz-meta');
                if (!meta) return null;
                const bits = [];
                if (meta.matches) bits.push(plural(meta.matches, 'match', 'matches'));
                if (meta.wins) bits.push(meta.wins + ' won');
                if (meta.kills) bits.push(meta.kills + ' hits');
                return { line: bits.length ? bits.join(' · ') : 'settings, no matches yet', when: '' };
            }
        },
        {
            id: 'dungeonz',
            name: 'dungeonz 98',
            icon: 'candle',
            keys: ['mrhakan98-dungeonz-meta', 'mrhakan98-dungeonz-dungeon', 'mrhakan98-dungeonz-settings'],
            open: 'dungeonz',
            summary() {
                const meta = json('mrhakan98-dungeonz-meta');
                if (!meta) return null;
                const bits = [];
                const cleared = Object.values(meta.wins || {}).reduce((a, n) => a + (Number(n) || 0), 0);
                if (meta.runs) bits.push(plural(meta.runs, 'run'));
                if (cleared) bits.push(plural(cleared, 'dungeon') + ' cleared');
                if (meta.wipes) bits.push(plural(meta.wipes, 'wipe'));
                return { line: bits.length ? bits.join(' · ') : 'settings, no runs yet', when: '' };
            }
        },
        {
            id: 'brawlz',
            name: 'brawlz 98',
            icon: 'swords',
            keys: ['mrhakan98-rift-record', 'mrhakan98-rift-prefs'],
            open: 'brawlz',
            summary() {
                const rec = json('mrhakan98-rift-record');
                if (!rec) return null;
                const bits = [];
                if (rec.matches) bits.push(plural(rec.matches, 'match', 'matches'));
                if (rec.wins) bits.push(rec.wins + ' won');
                return { line: bits.length ? bits.join(' · ') : 'settings, no matches yet', when: '' };
            }
        },
        {
            id: 'waveshaper',
            name: 'waveshaper 98',
            icon: 'waveform',
            keys: ['mrhakan98-waveshaper-v2'],
            open: 'waveshaper',
            summary() {
                const d = json('mrhakan98-waveshaper-v2');
                if (!d) return null;
                return { line: d.best ? 'best ' + d.best : 'settings, no score yet', when: '' };
            }
        },
        {
            id: 'trollproblem',
            name: 'the troll problem',
            icon: 'tram',
            keys: ['trollproblem-run-v3', 'trollproblem-meta-v2', 'trollproblem-prefs'],
            open: 'trollproblem',
            summary() {
                const run = json('trollproblem-run-v3'), meta = json('trollproblem-meta-v2');
                if (!run && !meta) return null;
                const bits = [];
                if (run && run.wave) bits.push('wave ' + run.wave);
                const best = meta && meta.bestWave && typeof meta.bestWave === 'object' ? Math.max(0, ...Object.values(meta.bestWave).map(Number).filter(isFinite)) : 0;
                if (best) bits.push('best wave ' + best);
                if (meta && meta.runs) bits.push(plural(meta.runs, 'run'));
                return { line: bits.length ? bits.join(' · ') : 'a run in progress', when: '' };
            }
        },
        {
            id: 'ageoftroll',
            name: 'age of troll',
            icon: 'castle',
            keys: ['mrhakan98-ageoftroll-save', 'mrhakan98-ageoftroll-meta', 'mrhakan98-ageoftroll-meta-pref'],
            open: 'ageoftroll',
            summary() {
                const save = json('mrhakan98-ageoftroll-save'), meta = json('mrhakan98-ageoftroll-meta');
                if (!save && !meta) return null;
                const bits = [];
                if (save && save.s) bits.push('a match in progress, age ' + (save.s.p[0].age + 1) + ' vs ' + save.diff);
                if (meta) bits.push((meta.wins || 0) + ' won, ' + (meta.losses || 0) + ' lost');
                return { line: bits.join(' · ') || 'a troll or two', when: save ? new Date(save.at).toLocaleDateString() : '' };
            }
        },
        {
            id: 'wizardz',
            name: 'wizardz 98',
            icon: 'wizard',
            keys: ['mrhakan98-wizardz-avatar', 'mrhakan98-wizardz-loadout', 'mrhakan98-wizardz-difficulty', 'mrhakan98-wizardz-manual-cast', 'mrhakan98-wizardz-settings', 'mrhakan98-wizardz-mode', 'mrhakan98-wizardz-map'],
            open: 'wizardz',
            summary() {
                const av = json('mrhakan98-wizardz-avatar'), lo = json('mrhakan98-wizardz-loadout');
                const diff = raw('mrhakan98-wizardz-difficulty');
                if (!av && !lo && !diff) return null;
                const bits = [];
                if (av && av.name) bits.push(av.name);
                if (Array.isArray(lo)) bits.push(plural(lo.length, 'spell') + ' picked');
                if (diff) bits.push(diff);
                return { line: bits.length ? bits.join(' · ') : 'a wizard', when: '' };
            }
        },
        {
            id: 'harbormaster',
            name: 'harbor master 98',
            icon: 'anchor',
            keys: ['harbor-master-98-best'],
            open: 'harbormaster',
            summary() {
                const saved = raw('harbor-master-98-best'), best = Number(saved);
                if (saved === null || !Number.isSafeInteger(best) || best < 0) return null;
                return { line: 'best ' + best + ' points', when: '' };
            }
        },
        {
            id: 'bridge3d',
            name: 'bridge3d',
            icon: 'ship',
            keys: ['bridge3d.input', 'bridge3d.fx'],
            open: 'bridge3d',
            summary() {
                const set = this.keys.filter(k => raw(k) !== null);
                return set.length ? { line: plural(set.length, 'saved setting'), when: '' } : null;
            }
        },
        {
            id: 'fmega',
            name: 'f-mega',
            icon: 'flag-checkered',
            keys: ['fmini.best', 'fmini.opt', 'fmini.pick2', 'fmini.ghost.kizil', 'fmini.ghost.fener',
                'fmini.ghost.burun', 'fmini.ghost.kutup', 'fmini.ghost.derin'],
            open: 'fmega',
            summary() {
                const best = Object.keys(json('fmini.best') || {}).length;
                if (best) return { line: 'best times on ' + plural(best, 'track'), when: '' };
                return this.keys.some(k => raw(k) !== null) ? { line: 'saved settings', when: '' } : null;
            }
        },
        {
            id: 'snake',
            name: 'snake',
            icon: 'snake',
            keys: ['snake-best'],
            open: 'snake',
            summary() {
                const best = raw('snake-best');
                if (!best) return null;
                return { line: 'best score ' + best, when: '' };
            }
        },
        ...CLASSIC_DOCS,
        {
            id: 'gamesfinder',
            name: 'games menu',
            icon: 'star',
            keys: ['mrhakan98-games-favs', 'mrhakan98-games-recent'],
            summary() {
                const f = json('mrhakan98-games-favs'), r = json('mrhakan98-games-recent');
                const bits = [];
                if (Array.isArray(f) && f.length) bits.push(plural(f.length, 'favorite'));
                if (Array.isArray(r) && r.length) bits.push(plural(r.length, 'recent game'));
                return bits.length ? { line: bits.join(' · '), when: '' } : null;
            }
        },
        {
            id: 'achievements',
            name: 'trophy room',
            icon: 'trophy',
            keys: ['achievements', 'mrhakan98-playtime'],
            open: 'trophies',
            summary() {
                const a = json('achievements');
                if (!a) return null;
                const got = Array.isArray(a) ? a.length : Object.keys(a).length;
                if (!got) return null;
                return { line: plural(got, 'unlocked', 'unlocked'), when: '' };
            }
        },
        {
            id: 'desktop',
            name: 'desktop settings',
            icon: 'computer',
            keys: [
                'wallpaper', 'screensaver', 'sound-enabled', 'crt-off', 'sparkles-off',
                'stars-off', 'motion-off', 'assistant-off', 'jokerz98-music',
                'mrhakan98-netplay-profile', 'mrhakan98-netplay-mode',
                'mrhakan98-party-prefs', 'mrhakan98-party-contacts', 'mrhakan98-party-history',
                'mrhakan98-netplay-relay', 'mrhakan98-netplay-relays'
            ],
            summary() {
                const set = this.keys.filter(k => raw(k) !== null);
                if (!set.length) return null;
                const bits = [];
                if (raw('wallpaper')) bits.push('a wallpaper');
                if (raw('screensaver')) bits.push('a screensaver');
                const prof = json('mrhakan98-netplay-profile');
                if (prof && prof.name) bits.push('signed in as ' + prof.name);
                bits.push(plural(set.length, 'setting'));
                return { line: bits.join(' · '), when: '' };
            }
        }
    ];

    // ---------- what is actually on this machine ----------
    function present(doc) {
        return doc.keys.some(k => raw(k) !== null);
    }
    function bytes(doc) {
        return doc.keys.reduce((n, k) => n + ((raw(k) || '').length), 0);
    }
    function readable(n) {
        if (n < 1024) return n + ' b';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' kb';
        return (n / 1048576).toFixed(1) + ' mb';
    }
    function summaryOf(doc) {
        try { return doc.summary() || null; } catch (e) { return { line: 'unreadable', when: '', broken: true }; }
    }

    // ---------- the envelope ----------
    // DJB2, the same corruption check the Echoes save layer uses. Not a
    // security measure — nobody is being kept out of their own files.
    function checksum(str) {
        let hash = 5381;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) + hash) + str.charCodeAt(i);
            hash = hash & hash;
        }
        return Math.abs(hash).toString(16);
    }

    // base64 that survives anything anybody typed into a guestbook
    const encode = s => btoa(unescape(encodeURIComponent(s)));
    const decode = s => decodeURIComponent(escape(atob(s)));

    function pack(ids) {
        const files = {};
        for (const doc of DOCS) {
            if (ids && ids.indexOf(doc.id) < 0) continue;
            for (const k of doc.keys) {
                const v = raw(k);
                if (v !== null) files[k] = v;
            }
        }
        const body = JSON.stringify(files);
        return encode(JSON.stringify({
            format: ENVELOPE,
            version: ENVELOPE_VERSION,
            saved_at: new Date().toISOString(),
            checksum: checksum(body),
            files: files
        }));
    }

    // returns { ok, files, error }. A paste of something else has to come
    // back as a refusal and not as a half-applied restore.
    function unpack(text) {
        let doc;
        try { doc = JSON.parse(decode(String(text || '').trim())); }
        catch (e) { return { ok: false, error: 'that is not a backup code' }; }
        if (!doc || doc.format !== ENVELOPE) return { ok: false, error: 'that code is from somewhere else' };
        if (doc.version > ENVELOPE_VERSION) return { ok: false, error: 'that backup is newer than this site' };
        if (!doc.files || typeof doc.files !== 'object') return { ok: false, error: 'there are no files in it' };
        const body = JSON.stringify(doc.files);
        if (doc.checksum && doc.checksum !== checksum(body)) return { ok: false, error: 'that backup is damaged' };
        // only keys this site owns get written back: a backup is not a
        // licence to put arbitrary things in somebody's localStorage
        const known = {};
        for (const d of DOCS) for (const k of d.keys) known[k] = true;
        const files = {}, strangers = [];
        for (const k in doc.files) {
            if (known[k] && typeof doc.files[k] === 'string') files[k] = doc.files[k];
            else strangers.push(k);
        }
        if (!Object.keys(files).length) return { ok: false, error: 'nothing in that backup belongs to this site' };
        return { ok: true, files: files, skipped: strangers, saved_at: doc.saved_at || '' };
    }

    function restore(files) {
        let n = 0;
        for (const k in files) {
            try { localStorage.setItem(k, files[k]); n++; } catch (e) { /* quota, private mode */ }
        }
        return n;
    }

    function wipe(doc) {
        for (const k of doc.keys) { try { localStorage.removeItem(k); } catch (e) { } }
    }

    // ---------- the window ----------
    function openDocuments() {
        const { body, win } = createAppWindow('my documents', { icon: 'folder', width: 560 });
        body.classList.add('docs-body');

        function render() {
            const rows = DOCS.map(doc => {
                const here = present(doc);
                const s = here ? summaryOf(doc) : null;
                return `
                <div class="docs-row${here ? '' : ' empty'}" data-doc="${doc.id}">
                    <span class="docs-icon">${icon(doc.icon, { fallback: 'floppy' })}</span>
                    <span class="docs-name">${doc.name}
                        <i>${here ? ((s && s.line) || 'saved') + ((s && s.when) ? ' — ' + s.when : '') : 'nothing saved'}</i>
                    </span>
                    <span class="docs-size">${here ? readable(bytes(doc)) : '—'}</span>
                    <span class="docs-acts">
                        ${here ? `<button class="bevel-out docs-btn" data-act="export" data-id="${doc.id}">export</button>` : ''}
                        ${here && doc.open ? `<button class="bevel-out docs-btn" data-act="open" data-id="${doc.id}">open</button>` : ''}
                        ${here ? `<button class="bevel-out docs-btn danger" data-act="delete" data-id="${doc.id}">delete</button>` : ''}
                    </span>
                </div>`;
            }).join('');

            const total = DOCS.filter(present).reduce((n, d) => n + bytes(d), 0);
            body.innerHTML = `
                <div class="docs-head">
                    <span>C:\\My Documents</span>
                    <span class="docs-total">${DOCS.filter(present).length} of ${DOCS.length} · ${readable(total)}</span>
                </div>
                <div class="docs-note">everything on this page lives in this browser only. take a backup and it will
                    still be here on the next machine.</div>
                <div class="docs-list bevel-in">${rows}</div>
                <div class="docs-actions">
                    <button class="bevel-out docs-btn wide" data-act="export-all">back everything up</button>
                    <button class="bevel-out docs-btn wide" data-act="import">restore from a code</button>
                </div>`;
        }

        // a code, in a box, with a copy button — the same way the rest of
        // the site hands somebody a string
        function offer(title, code, note) {
            showRetroDialog({
                title: title,
                lines: note ? [note] : [],
                preview: code,
                okLabel: 'copy',
                cancelLabel: 'close',
                onOk: () => {
                    const done = () => showToast('my documents', 'copied. paste it somewhere you will find it again.');
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(code).then(done).catch(() => showToast('my documents', 'clipboard blocked — select the text and copy it'));
                    } else {
                        showToast('my documents', 'clipboard blocked — select the text and copy it');
                    }
                }
            });
        }

        function ask(title, lines, onYes) {
            showRetroDialog({ title: title, lines: lines, okLabel: 'yes', cancelLabel: 'no', onOk: onYes });
        }

        body.addEventListener('click', e => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const act = btn.getAttribute('data-act');
            const doc = DOCS.find(d => d.id === btn.getAttribute('data-id'));
            if (typeof playSound === 'function') playSound('click');

            if (act === 'export' && doc) {
                offer('export — ' + doc.name, pack([doc.id]),
                    'this is ' + doc.name + ', as a code. paste it into restore on another browser.');
            } else if (act === 'export-all') {
                const ids = DOCS.filter(present).map(d => d.id);
                if (!ids.length) return showToast('my documents', 'there is nothing saved yet.');
                offer('back everything up', pack(ids),
                    plural(ids.length, 'document') + ', in one code. it is the whole desktop.');
            } else if (act === 'open' && doc && typeof startMenuAction === 'function') {
                startMenuAction(doc.open);
            } else if (act === 'delete' && doc) {
                ask('delete ' + doc.name + '?', [
                    'this cannot be undone, and there is no recycle bin for it.',
                    'export it first if you might want it back.'
                ], () => {
                    wipe(doc);
                    if (typeof playSound === 'function') playSound('ding');
                    showToast('my documents', doc.name + ' deleted.');
                    render();
                });
            } else if (act === 'import') {
                const code = prompt('paste a backup code:');
                if (!code) return;
                const got = unpack(code);
                if (!got.ok) {
                    if (typeof playSound === 'function') playSound('error');
                    return showToast('my documents', got.error + '.');
                }
                const n = Object.keys(got.files).length;
                ask('restore ' + plural(n, 'file') + '?', [
                    got.saved_at ? 'that backup was taken ' + whenever(got.saved_at) + '.' : '',
                    'anything already saved under the same name is overwritten.',
                    got.skipped && got.skipped.length ? plural(got.skipped.length, 'entry', 'entries') + ' in it are not from this site and will be ignored.' : ''
                ].filter(Boolean), () => {
                    const wrote = restore(got.files);
                    if (typeof playSound === 'function') playSound('ding');
                    showToast('my documents', plural(wrote, 'file') + ' restored. reload to see them.');
                    render();
                });
            }
        });

        render();
        win._cleanup = () => { };
    }

    window.openDocuments = openDocuments;

    // the pure half, so the test suite can load it with no dom in the room
    window.DOCUMENTS = {
        DOCS: DOCS, ENVELOPE: ENVELOPE, ENVELOPE_VERSION: ENVELOPE_VERSION,
        checksum: checksum, pack: pack, unpack: unpack, restore: restore, wipe: wipe,
        present: present, bytes: bytes, readable: readable, summaryOf: summaryOf,
        whenever: whenever, encode: encode, decode: decode
    };
})();

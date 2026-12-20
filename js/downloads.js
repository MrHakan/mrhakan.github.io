// ===================================================================
// downloads.js — downloads 98, every release of mine and how often it
// got downloaded
//
// The numbers come from a little worker that adds up the release assets
// of every repo about once an hour. data/downloads.json is a copy of its
// answer, so the window opens on that copy straight away and then swaps
// in the live numbers if the worker answers within a few seconds. If it
// does not, the copy stays and says it is a copy. There is no error page.
//
// The description and language of each repo come from data/github.json,
// which the projects folder already uses, when it has them.
//
// Everything that ends up in the html is escaped: repo names and tags are
// other people's typing as far as this file is concerned.
//
// Loaded the first time somebody opens it (appActions().downloads).
// ===================================================================

(function () {
    'use strict';

    const LIVE_URL = 'https://gh-stats.mrhakan.workers.dev/downloads/details.json';
    const SNAPSHOT_URL = 'data/downloads.json';
    const GITHUB_URL = 'data/github.json';
    const LIVE_TIMEOUT_MS = 5000;
    // the worker refreshes about hourly, so a second open soon after the first
    // does not need to ask again
    const LIVE_FRESH_MS = 10 * 60 * 1000;

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const fmt = n => n.toLocaleString('en');
    const GH = 'https://github.com/';

    // only ever link to github, whatever the json says
    function safeUrl(u, fallback) {
        return typeof u === 'string' && u.indexOf(GH) === 0 && !/[\s"'<>]/.test(u) ? u : fallback;
    }

    function date(iso) {
        const t = Date.parse(iso);
        if (!isFinite(t)) return '';
        return new Date(t).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();
    }
    function ago(iso) {
        const t = Date.parse(iso);
        if (!isFinite(t)) return '';
        const m = Math.round((Date.now() - t) / 60000);
        if (m < 1) return 'just now';
        if (m < 60) return m + ' min ago';
        const h = Math.round(m / 60);
        if (h < 48) return h + (h === 1 ? ' hour ago' : ' hours ago');
        return date(iso);
    }

    // whatever came over the wire, as something safe to draw, or null
    function normalise(data) {
        if (!data || typeof data !== 'object' || !Array.isArray(data.repos)) return null;
        const user = typeof data.user === 'string' && /^[\w.-]+$/.test(data.user) ? data.user : 'MrHakan';
        const repos = data.repos.filter(r => r && typeof r.name === 'string' && r.name).map(r => {
            const l = r.latest && typeof r.latest === 'object' ? r.latest : null;
            const base = GH + user + '/' + encodeURIComponent(r.name);
            return {
                name: r.name.slice(0, 80),
                downloads: num(r.downloads),
                releases: num(r.releases),
                latest: l ? {
                    tag: typeof l.tag === 'string' ? l.tag.slice(0, 60) : '',
                    url: safeUrl(l.url, base + '/releases'),
                    published: typeof l.published === 'string' ? l.published : ''
                } : null,
                url: base + '/releases'
            };
        });
        const published = r => (r.latest && Date.parse(r.latest.published)) || 0;
        repos.sort((a, b) => b.downloads - a.downloads || published(b) - published(a) || a.name.localeCompare(b.name));
        const sum = repos.reduce((n, r) => n + r.downloads, 0);
        return {
            user,
            total: typeof data.total === 'number' && isFinite(data.total) && data.total >= 0 ? Math.floor(data.total) : sum,
            updated: typeof data.updated === 'string' ? data.updated : '',
            repos
        };
    }

    function getJson(url, opts) {
        return fetch(url, opts).then(r => {
            if (!r.ok) throw new Error(url + ' ' + r.status);
            return r.json();
        });
    }

    let liveCache = null;   // { data, at }
    function fetchLive() {
        if (liveCache && Date.now() - liveCache.at < LIVE_FRESH_MS) return Promise.resolve(liveCache.data);
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => { if (ctl) ctl.abort(); }, LIVE_TIMEOUT_MS);
        return getJson(LIVE_URL, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
            .then(normalise)
            .then(d => {
                if (!d) throw new Error('not the shape it should be');
                liveCache = { data: d, at: Date.now() };
                return d;
            })
            .finally(() => clearTimeout(timer));
    }

    let infoPromise = null;
    function repoInfo() {
        if (!infoPromise) {
            infoPromise = getJson(GITHUB_URL).then(g => {
                const out = {};
                (g && Array.isArray(g.repos) ? g.repos : []).forEach(r => {
                    if (r && typeof r.name === 'string') out[r.name.toLowerCase()] = {
                        description: typeof r.description === 'string' ? r.description : '',
                        language: typeof r.language === 'string' ? r.language : ''
                    };
                });
                return out;
            }).catch(() => { infoPromise = null; return {}; });
        }
        return infoPromise;
    }

    // ---------- the window ----------
    let cssAsked = false;
    function loadCss() {
        if (cssAsked || document.getElementById('dl-css')) return;
        cssAsked = true;
        const l = document.createElement('link');
        l.id = 'dl-css'; l.rel = 'stylesheet'; l.href = 'css/downloads.css';
        document.head.appendChild(l);
    }

    function openDownloads() {
        loadCss();
        // one window: asking again brings the open one forward
        const existing = document.querySelector('.app-window .dl-room');
        if (existing && existing._show) { existing._show(); return; }

        const { body, win } = createAppWindow('downloads 98', { icon: 'rocket_launch', width: 580 });
        body.classList.add('dl-body');
        const room = document.createElement('div');
        room.className = 'dl-room';
        body.appendChild(room);

        let data = null, source = 'none', info = {}, checking = false;

        function rowHtml(r, i, max) {
            const meta = info[r.name.toLowerCase()] || {};
            const pct = max ? Math.max(2, Math.round(r.downloads / max * 100)) : 0;
            const tag = r.latest && r.latest.tag ? esc(r.latest.tag) : 'no tag';
            const when = r.latest ? date(r.latest.published) : '';
            const href = r.latest ? r.latest.url : r.url;
            return `<li class="dl-row" data-repo="${esc(r.name)}">
                <span class="dl-rank" aria-hidden="true">${i + 1}.</span>
                <span class="dl-main">
                    <span class="dl-name">${esc(r.name)}</span>
                    ${meta.description ? `<span class="dl-desc" title="${esc(meta.description)}">${esc(meta.description)}</span>` : ''}
                    <span class="dl-meta">${meta.language ? `<span class="dl-lang">${esc(meta.language.toLowerCase())}</span> · ` : ''}<span class="dl-tag">${tag}</span>${when ? ` · <span class="dl-date">${esc(when)}</span>` : ''} · ${r.releases} ${r.releases === 1 ? 'release' : 'releases'}</span>
                </span>
                <span class="dl-count">
                    <span class="dl-n"><b>${fmt(r.downloads)}</b> ${r.downloads === 1 ? 'download' : 'downloads'}</span>
                    <span class="dl-bar bevel-in" aria-hidden="true"><span class="dl-fill" style="width:${pct}%"></span></span>
                </span>
                <a class="dl-get bevel-out" href="${esc(href)}" target="_blank" rel="noopener" aria-label="get it: ${esc(r.name)}${tag === 'no tag' ? '' : ' ' + tag} on github">get it</a>
            </li>`;
        }

        function noteText() {
            if (source === 'live') {
                const when = data && data.updated && data.updated !== 'seed' ? ago(data.updated) : '';
                return '● live' + (when ? ' · counted ' + when : '');
            }
            if (source === 'snapshot') return checking ? 'offline snapshot · asking for live numbers...' : 'offline snapshot';
            return checking ? 'loading...' : 'nothing here right now';
        }

        function render() {
            const repos = data ? data.repos : [];
            const max = repos.reduce((m, r) => Math.max(m, r.downloads), 0);
            // a redraw must not throw the keyboard back to the top of the page
            const a = room.contains(document.activeElement) ? document.activeElement : null;
            const row = a && a.closest('.dl-row');
            const refocus = !a ? null : a.dataset.act ? '[data-act="refresh"]'
                : row && window.CSS && CSS.escape ? '.dl-row[data-repo="' + CSS.escape(row.dataset.repo) + '"] .dl-get' : null;
            room.innerHTML = `
                <div class="dl-head">
                    <div class="dl-icon" aria-hidden="true">${icon('floppy', { size: 32 })}</div>
                    <div class="dl-sum">
                        <div class="dl-path">C:\\My Downloads\\${esc(data ? data.user : 'MrHakan')}</div>
                        <div class="dl-total"><b class="dl-total-n">${data ? fmt(data.total) : '—'}</b> downloads, all time</div>
                        <div class="dl-line">${repos.length} ${repos.length === 1 ? 'app' : 'apps'} with releases · sorted by downloads</div>
                    </div>
                    <button type="button" class="bevel-out dl-btn" data-act="refresh" aria-busy="${checking}">refresh</button>
                </div>
                <div class="dl-page bevel-in">${repos.length
                    ? `<ol class="dl-list" aria-label="released apps, most downloaded first">${repos.map((r, i) => rowHtml(r, i, max)).join('')}</ol>`
                    : `<div class="dl-none">${checking ? 'counting the downloads...' : `no numbers to show right now. the releases are all on <a href="${GH}MrHakan?tab=repositories" target="_blank" rel="noopener">github</a> anyway, bradar.`}</div>`}</div>
                <div class="dl-status bevel-in" aria-live="polite"><span class="dl-note ${source === 'live' ? 'live' : 'snapshot'}">${esc(noteText())}</span>
                    <a class="dl-all" href="${GH}MrHakan?tab=repositories" target="_blank" rel="noopener">all repos</a></div>`;
            if (refocus) { try { const f = room.querySelector(refocus); if (f) f.focus(); } catch (e) { } }
        }

        function show(d, from) {
            if (!d || !room.isConnected) return;
            // live numbers are never replaced by the older copy
            if (from === 'snapshot' && source === 'live') return;
            data = d; source = from;
            render();
        }

        function goLive(force) {
            if (force) liveCache = null;
            checking = true;
            render();
            fetchLive().then(d => { checking = false; show(d, 'live'); }, () => { checking = false; render(); });
        }

        room.addEventListener('click', e => {
            const t = e.target.closest('[data-act]');
            if (t && t.dataset.act === 'refresh' && !checking) {
                if (typeof playSound === 'function') playSound('click');
                goLive(true);
            }
        });

        room._show = () => {
            win.style.display = '';
            if (typeof ieHighestZ === 'number') win.style.zIndex = ++ieHighestZ;
        };

        render();
        getJson(SNAPSHOT_URL).then(normalise).then(d => show(d, 'snapshot'), () => { });
        repoInfo().then(i => { info = i; if (data && room.isConnected) render(); });
        goLive(false);
    }

    window.openDownloads = openDownloads;
    window.DOWNLOADS = { LIVE_URL, SNAPSHOT_URL, normalise };
})();

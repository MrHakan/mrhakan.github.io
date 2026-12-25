// One popup for every framed single player game: the desktop owns the
// titlebar, taskbar and fullscreen; the iframe isolates the game's keyboard,
// canvas and styles. A game page reads ?embed=1 (hides its own chrome) and
// pauses on {type: 'game-pause'} when the window is minimised.
(function () {
    'use strict';
    function ensureCss() {
        if (document.getElementById('frame-window-css')) return;
        const style = document.createElement('link');
        style.id = 'frame-window-css'; style.rel = 'stylesheet';
        style.href = 'games/frame-window.css';
        document.head.appendChild(style);
    }
    // a game played sideways takes the whole screen of a phone as it opens, once, so
    // leaving fullscreen sticks. Android also turns the screen; iphones leave that to the hand
    function fillPhone(win) {
        if (!matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) >= 600) return;
        win.classList.add('framed-sideways');
        document.addEventListener('fullscreenchange', () => {
            if (document.fullscreenElement === win) screen.orientation?.lock?.('landscape')?.catch(() => { });
        }, { once: true });
        toggleWindowFullscreen(win);
    }
    window.startFramedGame = function (g) {
        const cls = 'framed-' + g.key + '-window';
        const params = new URLSearchParams({ embed: '1' });
        if (g.query) for (const [k, v] of new URLSearchParams(g.query)) params.set(k, v);
        const src = g.src + '?' + params.toString();
        const existing = document.querySelector('.' + cls);
        const running = existing?.querySelector('.framed-game');
        if (running) {
            if (g.query && running.getAttribute('src') !== src) running.src = src;
            existing.style.display = 'flex';
            existing.style.zIndex = ++ieHighestZ;
            running.contentWindow?.focus();
            return existing;
        }
        ensureCss();
        const app = createAppWindow(g.title, { icon: g.icon, width: Math.min(g.width || 960, viewportWidth() - 24) });
        app.win.classList.add('framed-window', cls);
        const frame = document.createElement('iframe');
        frame.className = 'framed-game';
        frame.title = g.title + ' game';
        frame.src = src;
        frame.allow = 'fullscreen';
        frame.allowFullscreen = true;
        app.body.appendChild(frame);
        if (g.sideways) fillPhone(app.win);
        let hidden = false;
        const visibility = new MutationObserver(() => {
            const next = app.win.style.display === 'none';
            if (next === hidden) return;
            hidden = next;
            if (hidden) frame.contentWindow?.postMessage({ type: 'game-pause' }, location.origin);
            else frame.contentWindow?.focus();
        });
        visibility.observe(app.win, { attributes: true, attributeFilter: ['style'] });
        frame.addEventListener('load', () => {
            if (app.win.isConnected && !hidden) frame.contentWindow?.focus();
        });
        const cleanup = app.win._cleanup;
        app.win._cleanup = () => {
            visibility.disconnect();
            frame.remove(); // stops the game loop at once
            if (cleanup) cleanup();
        };
        return app.win;
    };
})();

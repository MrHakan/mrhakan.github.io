// lobz 98 (placeholder until the game lands)
(function () {
    'use strict';
    window.startLobz = function () {
        const app = createAppWindow('lobz 98', { icon: 'public', width: 420 });
        app.body.innerHTML = '<p>lobz 98 is still being built.</p>';
        return app.win;
    };
    if (window.Netplay) Netplay.registerGame({ id: 'lobz', name: 'lobz 98', start: () => window.startLobz(), startSolo: () => window.startLobz(), soloLabel: 'play with bots' });
})();

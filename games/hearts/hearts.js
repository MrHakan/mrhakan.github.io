// hearts 98 (placeholder until the game lands)
(function () {
    'use strict';
    window.startHearts = function () {
        const app = createAppWindow('hearts 98', { icon: 'favorite', width: 420 });
        app.body.innerHTML = '<p>hearts 98 is still being built.</p>';
        return app.win;
    };
    if (window.Netplay) Netplay.registerGame({ id: 'hearts', name: 'hearts 98', start: () => window.startHearts(), startSolo: () => window.startHearts(), soloLabel: 'play with bots' });
})();

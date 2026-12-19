// bowman 98 (placeholder until the game lands)
(function () {
    'use strict';
    window.startBowman = function () {
        const app = createAppWindow('bowman 98', { icon: 'emoji_events', width: 420 });
        app.body.innerHTML = '<p>bowman 98 is still being built.</p>';
        return app.win;
    };
    if (window.Netplay) Netplay.registerGame({ id: 'bowman', name: 'bowman 98', start: () => window.startBowman(), startSolo: () => window.startBowman(), soloLabel: 'play with bots' });
})();

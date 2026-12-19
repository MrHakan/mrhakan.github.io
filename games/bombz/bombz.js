// bombz 98 (placeholder until the game lands)
(function () {
    'use strict';
    window.startBombz = function () {
        const app = createAppWindow('bombz 98', { icon: 'power_settings_new', width: 420 });
        app.body.innerHTML = '<p>bombz 98 is still being built.</p>';
        return app.win;
    };
    if (window.Netplay) Netplay.registerGame({ id: 'bombz', name: 'bombz 98', start: () => window.startBombz(), startSolo: () => window.startBombz(), soloLabel: 'play with bots' });
})();

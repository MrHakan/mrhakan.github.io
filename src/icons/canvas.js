// canvas.js — the pixel icons for pictures drawn on a canvas.
// A canvas cannot <use> a sprite symbol, so this reads src/icons/icons.svg once
// and fills an icon's own rectangles: whole pixels at a whole scale stay sharp.
// Standalone on purpose, for the desktop and for framed pages alike:
//   loadIconPaths().then(() => drawIcon(ctx, 'trophy', x, y, 4));
// drawIcon() returns false (and draws nothing) until the sprite is read.
(function () {
    const SPRITE = '/src/icons/icons.svg';
    let asked = null, all = null;
    function loadIconPaths() {
        return asked || (asked = fetch(SPRITE).then(r => r.text()).then(svg => {
            const got = {};
            for (const m of svg.matchAll(/<symbol id="i-([\w-]+)"[^>]*>([\s\S]*?)<\/symbol>/g)) {
                got[m[1]] = [...m[2].matchAll(/fill="(#[0-9a-f]{6})" d="([^"]+)"/g)].map(p => [p[1], p[2]]);
            }
            all = got;
            return got;
        }).catch(() => { asked = null; return null; }));
    }
    function drawIcon(ctx, name, x, y, scale) {
        if (!all || typeof Path2D !== 'function') return false;
        const paths = all[String(name || '').toLowerCase()] || all.unknown || [];
        const s = Math.max(1, Math.round(scale || 1));
        ctx.save();
        ctx.translate(Math.round(x), Math.round(y));
        ctx.scale(s, s);
        paths.forEach(([fill, d]) => { ctx.fillStyle = fill; ctx.fill(new Path2D(d)); });
        ctx.restore();
        return true;
    }
    window.loadIconPaths = loadIconPaths;
    window.drawIcon = drawIcon;
})();

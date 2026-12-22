// ===================================================================
// touch.mjs — css/touch.css on every standalone page
//
// The pages under /games/ and /apps/ carry their own styles and a new pair
// lands most days from a publisher outside this repo. So the link to the
// shared touch rules is not in the files: stage-pages.mjs adds it to the
// deployed copy, and browser-playground.mjs to what it tests. Pages built on
// the desktop's own stylesheet are left alone.
// ===================================================================
export const LINK = '<link rel="stylesheet" href="/css/touch.css">';
export const isPage = file => /^(games|apps)\/[^/]+\/index\.html$/.test(file);

export function withTouch(html) {
    if (html.includes('/css/touch.css') || html.includes('tailwind.css')) return html;
    const end = html.search(/<\/head>/i);
    return end < 0 ? html : html.slice(0, end) + LINK + html.slice(end);
}

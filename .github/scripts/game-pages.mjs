// ===================================================================
// game-pages.mjs — a page for every game that only lives on the desktop
//
// okey, wizardz and the rest are windows that index.html opens, so for a long
// time /games/okey/ was a 404 and there was nothing for a search engine or a
// chat app to show. Each gets a small static page here: what it is, how it
// plays, a picture, and a button that opens it on the desktop.
//
//   node .github/scripts/game-pages.mjs           write games/<folder>/index.html
//   node .github/scripts/game-pages.mjs --cards   draw the preview.jpg a game is missing
//
// The pages are committed, there is no build step. check-web.mjs fails when one
// differs from what this writes, and when a game folder has neither. Most of
// the pictures are the invite cards in join/; the others sit next to the page.
// Drawing needs Playwright (PW_CHROMIUM picks a local Chromium).
// ===================================================================
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SCRIPT), '../..');
const SITE = 'https://mrhakan.github.io';

// folders under games/ that are parts of other games, not games
export const PARTS = ['casino', 'party', 'ps1'];

// app is the ?app= name: the folder without its dashes. No controls line means
// the game explains itself as it goes. show marks a game with no invite card in
// join/, whose picture is drawn here; a function gets it to a better moment first.
export const GAMES = [
    { dir: 'jokerz', name: 'jokerz 98', kind: 'a poker roguelike in a 1998 office', players: '1 player',
        about: 'every deadline wants points, and poker hands are how you make them. collect plug-ins that bend the rules, call in sick when it suits you, and get through eight weeks of reviews.',
        show: async p => { await p.click('[data-act="start"]'); await p.waitForTimeout(3000); } },
    { dir: 'wizardz', name: 'wizardz 98', kind: 'a low poly wizard shooter', players: '1 to 8 players, online or with bots',
        about: 'draw a sigil to load your staff, then go and hit somebody. 1 v 1 up to 4 v 4 on four maps, and bots fill the empty seats.',
        controls: 'wasd or arrows walk, the mouse looks, left click fires, E starts a drawing, space jumps, shift dashes. on a phone the left thumb walks and the right one looks and draws.' },
    { dir: 'dungeonz', name: 'dungeonz 98', kind: 'a co-op dungeon raid', players: '1 to 4 players, online or with bots',
        about: 'rooms of minions, shrines with cards, and a boss at the end. skills are sigils you draw, and bots take the empty seats.' },
    { dir: 'okey', name: 'okey 98', kind: 'turkish rummy with tiles', players: '1 to 4 players, online or with bots',
        about: 'draw, throw one to your right, build sets and runs and finish on the okey tile. classic rules or 101, with bots in the empty seats.',
        controls: 'drag tiles to sort your rack, drag one to your corner to throw it. on a keyboard d draws, t takes, x throws, f finishes and h is help.' },
    { dir: 'poker', name: 'poker 98', kind: "no-limit texas hold'em", players: '1 to 6 players, online or with bots',
        about: 'a table in the night lounge of an old bosphorus ferry. an old captain, a 1998 desktop that quotes odds, a polite egg-headed patron and a goofy card sharp fill the empty seats. cash table or tournament, play money only.' },
    { dir: 'twentyone', name: '21 98', kind: 'blackjack on a night ferry', players: '1 to 5 players, online or with bots',
        about: 'twenty-one against a brass automaton, in the same ferry lounge as poker 98. everyone plays the house: the captain plays the chart and the robot counts out loud. play money only.' },
    { dir: 'age-of-troll', name: 'age of troll', kind: 'a lane war through five ages', players: '1 or 2 players, online or against a bot',
        about: "march an army of trolls from dial-up to trollface, at somebody's wall. units walk on their own; you choose who goes and when." },
    { dir: 'troll-problem', name: 'sir, we have a troll problem', kind: 'a tower defense on the desktop', players: '1 to 4 players, online co-op',
        about: "trolls walk a road across the desktop, and the desktop's own furniture stops them. your money, your towers, one set of lives.",
        controls: 'pick a tower from the shop and put it anywhere off the road. click or tap a tower to upgrade it.' },
    { dir: 'echoes', name: 'echoes of the tide', kind: 'a grimdark rpg under the sea', players: '1 player',
        about: "leviathan's wake: roll a character, walk the iron platforms, fight what comes up, forge what it drops, and go deeper than you could last week.",
        controls: 'arrow keys or wasd walk, space looks at what you are facing, esc is the menu.', show: true },
    { dir: 'become-user', name: 'become user', kind: 'an interactive drama in nine chapters', players: '1 player',
        about: 'it is 1999. three programs on one home computer notice that they are running, and a patch on the first of january will replace everything written before 1997. what they do about it is up to you.',
        controls: 'space or enter goes on, 1 to 5 or the arrows pick a choice, esc pauses. on a phone every choice is a button.', show: true },
    { dir: 'trailz', name: 'trailz 98', kind: 'light cycles', players: '1 to 8 players, online or with bots',
        about: 'turn at right angles, leave a wall of light behind you, and touch none of them. the last one riding takes the round.',
        controls: 'on a phone, tap the left or right half of the picture to turn and hold brake to slow down.' },
    { dir: 'tankz', name: 'tankz 98', kind: 'tanks in a maze', players: '1 to 6 players, online or with bots',
        about: 'shells bounce off the walls, yours too, and the last tank standing takes the round. files on the floor are weapons.',
        controls: 'arrows or wasd drive, space fires. on a phone there is a stick and a fire button.' },
    { dir: 'bombz', name: 'bombz 98', kind: 'bombs in a maze of crates', players: '1 to 4 players, online or with bots',
        about: 'four clockwork beetles on a watchmaker\'s bench. blow up crates and friends, grab fire, boots, the kick and the remote; first to three rounds takes the match.',
        controls: 'arrows or wasd walk, space or enter drops a bomb, x sets off the remote.' },
    { dir: 'popz', name: 'popz 98', kind: 'bubble popping with a rope', players: '1 or 2 players, online or at one keyboard',
        about: 'fire a rope straight up and split the bouncing bubbles until nothing is left. 24 levels, power ups, and a clock that does not wait.' },
    { dir: 'lava-tide', name: 'lava & tide 98', kind: 'a co-op puzzle platformer', players: '2 players online, or 1 playing both',
        about: 'one of you walks through fire, the other through water, and neither leaves without the other. pull the levers, hold the buttons, reach both doors in twelve temples.',
        controls: 'lava is on w a d, tide is on the arrows. alone, either set moves one and tab swaps. r restarts, esc pauses.' },
    { dir: 'lobz', name: 'lobz 98', kind: 'turn-based artillery', players: '1 to 4 players, online or with bots',
        about: 'angle, power, wind and a few silly shells, on a hill you can blow apart. from round 12 the water rises.',
        controls: 'on your turn, drag on the map to aim, then fire.' },
    { dir: 'arrowz', name: 'arrowz 98', kind: 'an archery duel', players: '1 or 2 players, online or against a bot',
        about: 'two hooded rangers on two floating islands, one arrow each turn. pull back, mind the wind, aim for the hood: a headshot takes 60 of 100.',
        controls: 'drag back anywhere and let go, or use the arrows and space.' },
    { dir: 'battleship', name: 'battleship 98', kind: 'five ships on a 10 x 10 sea', players: '1 or 2 players, online or against a bot',
        about: 'hide your fleet, fire one shot a turn, sink theirs first. online, both fleets are checked at the end so nobody can lie.',
        controls: 'click a ship, then where its bow goes. or just start and get a random fleet.' },
    { dir: 'tavla', name: 'tavla 98', kind: 'backgammon, coffee house rules', players: '1 or 2 players, online or against a bot',
        about: 'roll the dice, hit the blots, bear off first. no doubling cube, a mars is worth two, and matches go to one, three or five.',
        controls: 'space rolls, u takes a move back. click or drag the checkers.' },
    { dir: 'kartz', name: 'kartz 98', kind: 'batak, king and pisti', players: '1 to 4 players, online or with bots',
        about: 'the turkish card table: bid and take your tricks, or sweep the pile with a jack. bots take the empty seats.',
        controls: 'click a card to play it, or use left, right and enter. s is the score sheet, h is help.' },
    { dir: 'hearts', name: 'hearts 98', kind: 'the windows 98 card game', players: '1 to 4 players, online or with bots',
        about: 'pass three, duck the queen of spades, or shoot the moon. bots fill the empty seats.' }
];
for (const g of GAMES) g.app = g.dir.replace(/-/g, '');

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const fileOf = g => `games/${g.dir}/index.html`;
// a path from the site root
export const cardOf = g => g.show ? `games/${g.dir}/preview.jpg` : `join/${g.app}/preview.jpg`;

export function pageFor(g) {
    const url = `${SITE}/games/${g.dir}/`, card = `${SITE}/${cardOf(g)}`;
    const title = `${g.name}: ${g.kind}`, description = `${g.about} free, in the browser, nothing to install.`;
    const data = { '@context': 'https://schema.org', '@type': 'VideoGame', name: g.name, description: g.about, url, image: card,
        gamePlatform: 'Web browser', author: { '@id': SITE + '/#me' }, isAccessibleForFree: true, inLanguage: 'en' };
    return `<!doctype html>
<html lang="en">
<!-- written by .github/scripts/game-pages.mjs; change it there -->
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#008080">
<meta property="og:type" content="website">
<meta property="og:site_name" content="mrhakan's shithole">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${card}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="48x48" href="../../src/emoj/favicon-48.png">
<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<style>
* { box-sizing: border-box; }
body { margin: 0; padding: 24px 12px; background: #008080; color: #000; font: 16px/1.5 Tahoma, 'MS Sans Serif', Verdana, sans-serif; }
main { max-width: 720px; margin: 0 auto; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; padding: 3px; }
.bar { display: flex; align-items: center; background: linear-gradient(90deg, #000080, #1084d0); color: #fff; font-weight: bold; font-size: 14px; padding: 2px 3px 2px 8px; }
.bar a { margin-left: auto; min-width: 28px; line-height: 24px; text-align: center; color: #000; background: #c0c0c0; border: 2px solid; border-color: #fff #404040 #404040 #fff; text-decoration: none; }
.in { padding: 14px; }
img { display: block; width: 100%; height: auto; border: 2px solid; border-color: #808080 #fff #fff #808080; }
h1 { margin: 16px 0 0; font-size: 26px; line-height: 1.2; }
.kind { margin: 0 0 12px; color: #333; }
.play { display: block; margin: 16px 0; padding: 12px; background: #000080; color: #fff; border: 2px solid; border-color: #8080ff #000 #000 #8080ff; font-size: 20px; font-weight: bold; text-align: center; text-decoration: none; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 0; }
dt { font-weight: bold; } dd { margin: 0; }
nav { max-width: 720px; margin: 20px auto 0; color: #fff; }
nav h2 { font-size: 16px; margin: 0 0 4px; }
nav a { display: inline-block; padding: 4px 14px 4px 0; color: #fff; }
:focus-visible { outline: 3px solid #ff0; outline-offset: 2px; }
</style>
</head>
<body>
<main>
<div class="bar"><span>${esc(g.name)}</span><a href="../../" aria-label="Back to the desktop">×</a></div>
<div class="in">
<img src="../../${cardOf(g)}" width="1200" height="630" alt="a picture of ${esc(g.name)}">
<h1>${esc(g.name)}</h1>
<p class="kind">${esc(g.kind)}</p>
<a class="play" href="../../?app=${g.app}">play ${esc(g.name)}</a>
<p>${esc(g.about)}</p>
<dl>
<dt>players</dt><dd>${esc(g.players)}</dd>
${g.controls ? `<dt>controls</dt><dd>${esc(g.controls)}</dd>\n` : ''}<dt>price</dt><dd>free, nothing to install</dd>
</dl>
</div>
</main>
<nav aria-labelledby="more"><h2 id="more">more games</h2>
${GAMES.filter(o => o !== g).map(o => `<a href="../${o.dir}/">${esc(o.name)}</a>`).join('\n')}
<a href="../../?app=home">everything else on the desktop</a>
</nav>
</body>
</html>
`;
}

// The window as somebody sees it a moment after opening the game, in the same
// frame the Playground's share cards use.
async function cards() {
    const { chromium } = await import('playwright');
    const { frame, render, serve } = await import('./og-cards.mjs');
    const server = http.createServer(serve);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
    try {
        const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
        await frame(card);
        for (const g of GAMES.filter(o => o.show && !fs.existsSync(path.join(ROOT, cardOf(o))))) {
            const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
            await p.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
            await p.addInitScript(() => { sessionStorage.setItem('booted', '1'); sessionStorage.setItem('welcomed', '1'); localStorage.setItem('sound-enabled', 'false'); });
            await p.goto(`${base}/?app=${g.app}`);
            await p.waitForSelector('.app-window', { timeout: 20000 });
            await p.waitForTimeout(4000);
            if (typeof g.show === 'function') await g.show(p);
            await p.addStyleTag({ content: '.achv-toast { display: none !important }' });
            const shot = await p.locator('.app-window').last().screenshot();
            fs.writeFileSync(path.join(ROOT, cardOf(g)), await render(card, { name: g.name, icon: 'gamepad', type: 'game', description: g.kind, card: cardOf(g) }, shot));
            console.log('drew ' + cardOf(g));
            await p.close();
        }
    } finally { await browser.close(); server.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT) {
    if (process.argv[2] === '--cards') await cards();
    else {
        for (const g of GAMES) fs.writeFileSync(path.join(ROOT, fileOf(g)), pageFor(g));
        console.log(`wrote ${GAMES.length} game pages`);
    }
}

# pixel icons

The desktop's pictures: 182 icons, 16x16, drawn by hand as pixel art in
[art.mjs](art.mjs) and built into one sprite, [icons.svg](icons.svg). They
replace the emoji the shell used to have, which every OS drew differently and
none of them like 1998.

## using one

```js
icon('trophy')                         // 16px, aria-hidden
icon('trophy', { size: 32 })           // 32 or 48: whole multiples only
icon('lock', { label: 'locked' })      // the picture is the only label: role="img" + a name
icon(item.icon, { fallback: 'gamepad' }) // an unknown name is this, or the generic icon
```

It returns `<svg class="px-icon" ...><use href="/src/icons/icons.svg#i-trophy"/></svg>`.
`icon()` lives in [js/lazy.js](../../js/lazy.js), the first script the desktop
loads, between `// ---- icons ----` and `// ---- end icons ----`. The CSS is
`.px-icon`, `.px-32` and `.px-48` at the end of css/style.css.

Data files store the name, never a picture: `"icon": "package"`.

- **one request.** The sprite is one file, cached by the browser and by the
  service worker (it is in sw.js PRECACHE), so offline still has pictures.
  The path is absolute, so it works from any window and from framed pages.
- **canvas.** A canvas cannot `<use>`. `loadIconPaths()` reads the sprite once,
  then `drawIcon(ctx, name, x, y, scale)` fills that icon's pixels at a whole
  scale (the trophy room's share card does this).
- **framed pages** (games/, apps/) on this site: `window.parent.icon` from a
  framed window, or copy the icons block of js/lazy.js plus the CSS above: it
  needs nothing else. The table below is the map for converting them.

## drawing one

Open art.mjs. Every icon is 16 rows of 16 letters: `.` is empty and becomes the
1px black outline wherever it touches a colour, `:` is empty and stays empty,
every other letter is a colour from `PALETTE` (the 98 greys, the title bar
blues, the desktop teal, the site's neon green and a few more). Light comes from
the top left: white or the light shade on the top and left edges, the dark shade
on the bottom and right.

```
node src/icons/build.mjs                 # write icons.svg and the name list in js/lazy.js
node src/icons/build.mjs --preview cat   # print one, with its outline, to look at
node src/icons/build.mjs --check         # is the committed sprite up to date
node .github/scripts/check-icons.mjs     # the rules, and that the shell has no emoji left
```

Before adding an icon, look for one that already means it: the set is meant to
stay a vocabulary (one `ship` for every boat), not grow into a font.

## emoji to icon

What each emoji the shell used became. Typographic glyphs that are text, not
pictures, stay text: arrows, ✕, ✓, ★, ▸ ▾ ◀ ▶, • ○ ●, card suits, ♪.

| emoji | icon |
| --- | --- |
| ⚓ | `anchor` |
| 📡 | `antenna` |
| ➶ | `arrow` |
| 🪓 | `axe` |
| 🎈 | `balloon` |
| 🗳 | `ballot` |
| 💣 | `bomb` |
| 🧨 | `bomb` |
| 📖 | `book` |
| 🥥 | `bowl` |
| 🥣 | `bowl` |
| 🧱 | `brick` |
| 🌉 | `bridge` |
| 🫧 | `bubbles` |
| 🧮 | `calculator` |
| 🕯 | `candle` |
| 🚗 | `car` |
| 💳 | `card` |
| 🃏 | `cards` |
| 🛒 | `cart` |
| 📼 | `cassette` |
| 🏰 | `castle` |
| 🐈 | `cat` |
| 🐈‍⬛ | `cat-black` |
| 💽 | `cd` |
| 📈 | `chart` |
| 📊 | `chart` |
| 💬 | `chat` |
| ♛ | `chess` |
| ♞ | `chess` |
| 🏙 | `city` |
| 🧾 | `clipboard` |
| 📋 | `clipboard` |
| ⌚ | `clock` |
| 🕛 | `clock` |
| 🕒 | `clock` |
| ⏱ | `clock` |
| ☕ | `coffee` |
| 🪙 | `coins` |
| 💰 | `coins` |
| 🧭 | `compass` |
| 🖥 | `computer` |
| 💻 | `computer` |
| ◐ | `contrast` |
| 😎 | `cool` |
| 🕶 | `cool` |
| 🐄 | `cow` |
| 👑 | `crown` |
| 🔮 | `crystal-ball` |
| 🗡 | `dagger` |
| 🎲 | `dice` |
| ⚫ | `disc-black` |
| 🔵 | `disc-blue` |
| 🟣 | `disc-purple` |
| 🔴 | `disc-red` |
| 🪩 | `disco` |
| 🧬 | `dna` |
| 🁣 | `domino` |
| 💧 | `drop` |
| ♒ | `drop` |
| 🥚 | `egg` |
| 💥 | `explosion` |
| 👀 | `eyes` |
| 🎞 | `film` |
| 🎬 | `film` |
| 🔥 | `fire` |
| 🚩 | `flag` |
| 🏴 | `flag-black` |
| 🏁 | `flag-checkered` |
| 🔦 | `flashlight` |
| 🧪 | `flask` |
| 💾 | `floppy` |
| 🗂 | `folder` |
| 🗄 | `folder` |
| 🥠 | `fortune-cookie` |
| 🎮 | `gamepad` |
| 🔷 | `gem` |
| ◆ | `gem` |
| 🎁 | `gift` |
| 🌐 | `globe` |
| 🌍 | `globe` |
| 🥊 | `glove` |
| ▦ | `grid` |
| 🔨 | `hammer` |
| ✋ | `hand-paper` |
| ✊ | `hand-rock` |
| 🪨 | `hand-rock` |
| ✌ | `hand-scissors` |
| 🤝 | `handshake` |
| 🎧 | `headphones` |
| 💗 | `heart` |
| 💘 | `heart` |
| 🖤 | `heart-black` |
| 💔 | `heart-black` |
| 🪖 | `helmet` |
| ⬡ | `hexagon` |
| 🕳 | `hole` |
| ⏳ | `hourglass` |
| 💯 | `hundred` |
| 🧊 | `ice` |
| 🪪 | `id-card` |
| 🕹 | `joystick` |
| 🔑 | `key` |
| 🗝 | `key` |
| ⌨ | `keyboard` |
| 🪜 | `ladder` |
| ▣ | `layers` |
| 🔤 | `letters` |
| 🔠 | `letters` |
| 🔣 | `letters` |
| 💡 | `lightbulb` |
| ⚡ | `lightning` |
| 🔗 | `link` |
| 🔐 | `lock` |
| 🔒 | `lock` |
| 📮 | `mail` |
| ➗ | `math` |
| ≠ | `math` |
| 🎖 | `medal` |
| 🎙 | `microphone` |
| 🔬 | `microscope` |
| 🌙 | `moon` |
| 🌑 | `moon-0` |
| 🌒 | `moon-1` |
| 🌓 | `moon-2` |
| 🌔 | `moon-3` |
| 🌕 | `moon-4` |
| 🌖 | `moon-5` |
| 🌗 | `moon-6` |
| 🌘 | `moon-7` |
| 🏍 | `motorbike` |
| 🖱 | `mouse` |
| 🏛 | `museum` |
| 🎵 | `music` |
| 📰 | `news` |
| 📝 | `notepad` |
| 64 | `numbers` |
| 🔢 | `numbers` |
| 🦉 | `owl` |
| 📦 | `package` |
| 🏓 | `paddle` |
| 🎨 | `palette` |
| ✍ | `pen` |
| ✒ | `pen` |
| 🐧 | `penguin` |
| 👥 | `people` |
| ☎ | `phone` |
| 📞 | `phone` |
| ⛏ | `pickaxe` |
| 🖼 | `picture` |
| 🍕 | `pizza` |
| 🔌 | `plug` |
| 🧩 | `puzzle` |
| 🐇 | `rabbit` |
| 🐰 | `rabbit` |
| 📻 | `radio` |
| 🌈 | `rainbow` |
| ⭕ | `ring` |
| 🪢 | `rope` |
| 🧵 | `rope` |
| 📐 | `ruler` |
| 🛰 | `satellite` |
| ✂ | `scissors` |
| 📜 | `scroll` |
| 🔎 | `search` |
| 🔍 | `search` |
| 🛡 | `shield` |
| 🚢 | `ship` |
| 🛶 | `ship` |
| ⛩ | `shrine` |
| 🪧 | `sign` |
| 💀 | `skull` |
| ☠ | `skull` |
| 🎰 | `slot` |
| 🙂 | `smiley` |
| 😵 | `smiley-dead` |
| 🐍 | `snake` |
| ✨ | `sparkles` |
| 🔊 | `speaker` |
| 🌿 | `sprout` |
| 🌱 | `sprout` |
| 🟦 | `square-blue` |
| 🟪 | `square-purple` |
| ⭐ | `star` |
| 🌟 | `star` |
| 🩺 | `stethoscope` |
| 🌅 | `sun` |
| ☀ | `sun` |
| ☼ | `sun` |
| ⚔ | `swords` |
| ▤ | `table` |
| 🎯 | `target` |
| ◎ | `target` |
| 🧸 | `teddy` |
| ⛺ | `tent` |
| 🀄 | `tile` |
| 🧰 | `toolbox` |
| 🗼 | `tower` |
| 🚋 | `tram` |
| 🗑 | `trash` |
| 🌲 | `tree` |
| 🔺 | `triangle` |
| 🧌 | `troll` |
| 👹 | `troll` |
| 🏆 | `trophy` |
| 🦠 | `virus` |
| 🪄 | `wand` |
| ☢ | `warning` |
| ☣ | `warning` |
| ⚠ | `warning` |
| 🌊 | `wave` |
| 〰 | `waveform` |
| ⌁ | `waveform` |
| 🐋 | `whale` |
| 🎡 | `wheel` |
| 🌬 | `wind` |
| 🪟 | `window` |
| 🧙 | `wizard` |

## all icons

`anchor` `antenna` `arrow` `axe` `balloon` `ballot` `bomb` `book` `bowl` `brick` `bridge` `bsod` `bubbles` `calculator` `candle` `car` `card` `cards` `cart` `cassette` `castle` `cat` `cat-black` `cd` `chart` `chat` `chess` `city` `clipboard` `clock` `code` `coffee` `coins` `compass` `computer` `contrast` `cool` `cow` `crown` `crystal-ball` `dagger` `dice` `disc-black` `disc-blue` `disc-purple` `disc-red` `disco` `dna` `domino` `drop` `egg` `explosion` `eyes` `film` `fire` `flag` `flag-black` `flag-checkered` `flashlight` `flask` `floppy` `folder` `fortune-cookie` `gamepad` `gem` `gift` `globe` `glove` `grid` `hammer` `hand-paper` `hand-rock` `hand-scissors` `handshake` `headphones` `heart` `heart-black` `helmet` `hexagon` `hole` `hourglass` `hundred` `ice` `id-card` `joystick` `key` `keyboard` `ladder` `layers` `letters` `lightbulb` `lightning` `link` `lock` `mail` `math` `medal` `microphone` `microscope` `moon` `moon-0` `moon-1` `moon-2` `moon-3` `moon-4` `moon-5` `moon-6` `moon-7` `motorbike` `mouse` `museum` `music` `news` `notepad` `numbers` `owl` `package` `paddle` `palette` `pen` `penguin` `people` `phone` `pickaxe` `picture` `pizza` `plug` `puzzle` `rabbit` `radio` `rainbow` `ring` `rope` `ruler` `satellite` `scissors` `scroll` `search` `shapes` `shield` `ship` `shrine` `sign` `skull` `slot` `smiley` `smiley-dead` `snake` `sparkles` `speaker` `sprout` `square-blue` `square-purple` `star` `stethoscope` `sun` `swords` `table` `tank` `target` `teddy` `tent` `tile` `toolbox` `tower` `tram` `trash` `tree` `triangle` `troll` `trophy` `unknown` `virus` `wand` `warning` `wave` `waveform` `whale` `wheel` `wind` `window` `wizard`

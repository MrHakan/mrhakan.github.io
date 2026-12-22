# Motion

`motion.js` is the unmodified browser bundle of **Motion 14.1.0**, licensed under
MIT. Its license is preserved in `MOTION-LICENSE.md`.

Source: https://cdn.jsdelivr.net/npm/motion@14.1.0/dist/motion.js

Package: https://www.npmjs.com/package/motion/v/14.1.0

The concert uses `animate()` sequences, `stagger()` and spring transitions for
finite title/set reveals. Audio, scene drawing and animation lifetime remain
controlled by `music-stage.js`. This local copy loads the first time concert mode
opens, and the service worker keeps it for offline use.

# PeerJS

`peerjs.min.js` is the unmodified browser bundle of **PeerJS 1.5.4**, licensed
under MIT. Its license is preserved in `PEERJS-LICENSE.md`.

Package: https://www.npmjs.com/package/peerjs/v/1.5.4 (`dist/peerjs.min.js`)

SHA-256: `ad5d8870d1e389914f9cba8d35be313c4327c69ee0a221e482e9bf7621136fe5`

`games/netplay.js` loads it the first time somebody opens a lobby that can go
direct. `check-netplay.mjs` compares the file with the hash above.

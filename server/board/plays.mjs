// ===================================================================
// plays.mjs — what the play counter counted
//
//   node server/board/plays.mjs        # the last 30 days
//   node server/board/plays.mjs 7      # the last 7
//
// Reads GET /plays with the admin token from ~/.hermes/board-admin-token.txt.
// ===================================================================
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const days = Number(process.argv[2] || 30);
const token = readFileSync(homedir() + '/.hermes/board-admin-token.txt', 'utf8').trim();
const res = await fetch('https://site-board.mrhakan.workers.dev/plays?days=' + days, { headers: { Authorization: 'Bearer ' + token } });
if (!res.ok) { console.error('the board said ' + res.status + ' ' + await res.text()); process.exit(1); }
const { plays } = await res.json();

const sum = {};
for (const { game, what, n } of plays) (sum[game] ||= {})[what] = (sum[game][what] || 0) + n;
const dates = [...new Set(plays.map(p => p.day))].sort();
console.log(dates.length ? `${dates[0]} to ${dates.at(-1)}, ${dates.length} of the last ${days} days have plays\n` : `nothing counted in the last ${days} days`);
if (dates.length) console.log('game'.padEnd(26) + 'opened'.padStart(8) + '2+ min'.padStart(8) + 'stayed'.padStart(8));
Object.entries(sum).sort((a, b) => (b[1].open || 0) - (a[1].open || 0)).forEach(([game, { open = 0, long = 0 }]) =>
    console.log(game.padEnd(26) + String(open).padStart(8) + String(long).padStart(8) + (open ? Math.round(long / open * 100) + '%' : '').padStart(8)));

const { direct = 0, relay = 0, nobody = 0, failed = 0 } = sum.netplay || {};
if (direct + relay + nobody + failed) console.log(`\nmultiplayer joins: ${direct} direct, ${relay} through the public relays, ${failed} failed, ${nobody} with nobody at that code`);

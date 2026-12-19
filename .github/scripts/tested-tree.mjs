// tested-tree.mjs - did this exact tree already pass "Check the games"?
//
// A pull request run of games-ci.yml tests the merge GitHub would make and
// keeps that merge's tree hash as its `tested-tree` artifact. When the merge
// lands on main with the same tree (main did not move in between), the
// deploy has nothing new to verify, so it can publish without running the
// same eighteen minutes of browsers again. Anything else - a direct push, a
// merge on top of a newer main, a failed or old run, an API hiccup - prints
// an empty run and deploy.yml verifies in full, as before.
//
// usage: node .github/scripts/tested-tree.mjs [commit]   (default HEAD)
// prints `run=<id>` or `run=` for $GITHUB_OUTPUT; the reasons go to stderr.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_AGE_DAYS = 7;   // the artifact's retention; older runs verify again
const repo = process.env.GITHUB_REPOSITORY || 'MrHakan/mrhakan.github.io';
const commit = process.argv[2] || 'HEAD';
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const say = msg => console.error('tested-tree: ' + msg);

function find() {
    const event = process.env.GITHUB_EVENT_NAME;
    if (event && event !== 'push') return say(event + ' always verifies in full');
    const tree = run('git', ['rev-parse', commit + '^{tree}']);
    const parents = run('git', ['rev-list', '--parents', '-n', '1', commit]).split(' ').slice(1);
    if (parents.length !== 2) return say(commit + ' is not a pull request merge, so it verifies in full');
    const head = parents[1];
    const runs = JSON.parse(run('gh', ['api', `repos/${repo}/actions/workflows/games-ci.yml/runs?event=pull_request&head_sha=${head}&per_page=20`,
        '--jq', '[.workflow_runs[] | {id, conclusion, created_at}]']));
    const fresh = runs.filter(r => r.conclusion === 'success' && Date.now() - Date.parse(r.created_at) < MAX_AGE_DAYS * 864e5);
    if (!fresh.length) return say(`no passed games-ci run for ${head.slice(0, 7)} in the last ${MAX_AGE_DAYS} days`);
    for (const r of fresh) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tested-tree-'));
        try {
            run('gh', ['run', 'download', String(r.id), '-R', repo, '-n', 'tested-tree', '-D', dir]);
            const tested = fs.readFileSync(path.join(dir, 'tested-tree.txt'), 'utf8').trim();
            if (tested === tree) { say(`run ${r.id} passed tree ${tree.slice(0, 12)}, the same as ${commit}`); return String(r.id); }
            say(`run ${r.id} passed tree ${tested.slice(0, 12)}, not ${tree.slice(0, 12)}: main moved after it`);
        } catch (e) {
            say(`run ${r.id} has no readable tested-tree artifact (${String(e.message).split('\n')[0]})`);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
}

let id = '';
try { id = find() || ''; } catch (e) { say('could not tell, verifying in full: ' + String(e.message).split('\n')[0]); }
console.log('run=' + id);

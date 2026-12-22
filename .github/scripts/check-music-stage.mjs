import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const source = fs.readFileSync('js/music-stage.js', 'utf8');
const tracks = JSON.parse(fs.readFileSync('src/music/music.json', 'utf8'));
const artwork = ['js/music-cues.js', 'js/music-live.js', 'js/music-scenes.js'];
const PALETTE = ['#123456', '#789abc', '#def012'];
let checks = 0;
function test(name, run) { run(); checks++; console.log('  ok    ' + name); }
async function testAsync(name, run) { await run(); checks++; console.log('  ok    ' + name); }

function setup(noCanvas = false, withMotion = false, lazyLoads = null) {
    const frames = new Map(), events = {}, mediaEvents = {}, variables = new Map();
    const drawingCommands = [], reveals = new Set();
    let sequence = 0, observer, draws = 0, enabled = true, slowDevice = false;
    const drawing = new Proxy({}, {
        get: (_, key) => key === 'measureText' ? value => ({ width: String(value).length * 12 }) : /^create.*Gradient$/.test(key) ? (...args) => {
            drawingCommands.push([key, ...args]);
            return { addColorStop(...stops) { drawingCommands.push(['colorStop', ...stops]); } };
        } :
            (...args) => { if (key === 'clearRect') draws++; drawingCommands.push([key, ...args]); },
        set: (_, key, value) => { drawingCommands.push([key, value]); return true; }
    });
    function element() {
        const classes = new Set(), styles = new Map(), selectors = new Map();
        return {
            hidden: false, textContent: '', dataset: {}, children: [], attributes: {}, isConnected: true,
            classList: {
                add: (...names) => names.forEach(n => classes.add(n)),
                remove: (...names) => names.forEach(n => classes.delete(n)),
                contains: n => classes.has(n),
                toggle(n, on) { if (on) classes.add(n); else classes.delete(n); }
            },
            style: {
                setProperty: (name, value) => styles.set(name, value),
                getPropertyValue: name => styles.get(name) || '',
                removeProperty: name => styles.delete(name)
            },
            appendChild(child) { this.children.push(child); },
            replaceChildren(...children) { this.children = children; },
            setAttribute(name, value) { this.attributes[name] = value; },
            addEventListener(name, callback) { this['on' + name] = callback; },
            getContext: () => noCanvas ? null : drawing,
            querySelector(selector) {
                if (!selectors.has(selector)) selectors.set(selector, element());
                return selectors.get(selector);
            },
            querySelectorAll() { return this.querySelector('.music-stage-title').children; },
            focus() { doc.activeElement = this; }
        };
    }
    const body = element(), root = element(), audio = element(), button = element();
    root.clientWidth = 1280;
    root.style.setProperty = (name, value) => variables.set(name, value);
    audio.paused = true; audio.ended = false; audio.currentTime = 0;
    audio.addEventListener = (name, callback) => mediaEvents[name] = callback;
    const doc = {
        body, documentElement: root, readyState: 'complete', hidden: false, activeElement: button,
        getElementById: id => id === 'audio-player' ? audio : id === 'winamp-concert' ? button : null,
        createElement: () => element(),
        addEventListener: (name, callback) => events[name] = callback
    };
    const FX = { on: () => enabled, slow: () => slowDevice };
    const win = { FX, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2, addEventListener: (name, fn) => events[name] = fn };
    const motion = {
        stagger: () => 0,
        animate() { const control = { cancel() { reveals.delete(control); } }; reveals.add(control); return control; }
    };
    if (withMotion) win.Motion = motion;
    if (lazyLoads) win.LAZY = { load(src) {
        lazyLoads.push(src);
        return Promise.resolve().then(() => { if (src.includes('motion')) win.Motion = motion; if (artwork.includes(src)) vm.runInContext(fs.readFileSync(src, 'utf8'), context); });
    } };
    const calls = [];
    const context = vm.createContext({
        window: win, document: doc, FX,
        playTrack: () => calls.push('play'), pauseTrack: () => calls.push('pause'),
        requestAnimationFrame: fn => { frames.set(++sequence, fn); return sequence; },
        cancelAnimationFrame: id => frames.delete(id),
        MutationObserver: class { constructor(fn) { observer = fn; } observe() {} }
    });
    if (!lazyLoads) for (const src of artwork) vm.runInContext(fs.readFileSync(src, 'utf8'), context);
    vm.runInContext(source, context);
    const hud = body.children[0], container = element();
    return {
        calls, stage: win.MusicStage, container, audio, button, hud, doc, events, frames, variables,
        drawingCommands, reveals, live: win.MusicLive, scenes: win.MusicScenes, cues: win.MusicCues,
        get draws() { return draws; },
        mount: song => win.MusicStage.mount(container, song),
        play() { audio.paused = false; mediaEvents.play(); },
        pause() { audio.paused = true; audio.currentTime = 10; mediaEvents.pause(); },
        motion(on) { enabled = on; observer(); },
        slow(on) { slowDevice = on; observer(); },
        step(now) { const [id, fn] = frames.entries().next().value; frames.delete(id); fn(now); },
        key(key, tagName) { let kept = true; events.keydown({ key, target: { tagName }, preventDefault() { kept = false; }, stopPropagation() {} }); return !kept; }
    };
}

test('every uploaded audio/video file is in the playlist exactly once', () => {
    const media = fs.readdirSync('src/music').filter(name => /\.(mp3|mp4)$/i.test(name));
    assert.equal(new Set(tracks.map(t => t.id)).size, tracks.length);
    assert.equal(new Set(tracks.map(t => t.filename)).size, tracks.length);
    assert.deepEqual(tracks.map(t => t.filename).sort(), media.sort());
    for (const song of tracks) assert.ok(song.memes.length && fs.existsSync('src/music/' + song.filename));
});
test('the setlist counts what is actually in the playlist', () => {
    const total = tracks.length;
    assert.ok(source.includes(`padStart(2, '0')} / ${total}`), 'SET nn / total in js/music-stage.js');
    assert.ok(source.includes(`setlist / ${total} tracks`), 'the setlist button in js/music-stage.js');
    assert.ok(fs.readFileSync('index.html', 'utf8').includes(`setlist / ${total} tracks`), 'the setlist button in index.html');
});
// what a set puts on the canvas at one moment of its song
function paint(env, song, at, low = 0.3) {
    env.drawingCommands.length = 0;
    env.live.render(env.container.children[0].getContext('2d'), { id: song.id, mode: env.stage.profileFor(song).mode, at, duration: 200, low, high: low, live: true, speed: 1, colors: PALETTE });
    assert.ok(env.drawingCommands.length > 20, song.title + ' draws something');
    const wrong = env.drawingCommands.find(cmd => cmd.slice(1).some(v => (typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'string' && /NaN|undefined/.test(v))));
    assert.ok(!wrong, `${song.title} at ${at}: ${JSON.stringify(wrong)}`);
    return JSON.stringify(env.drawingCommands.filter(cmd => cmd[0] !== 'fillText'));
}
test('every set leans on the live bass', () => {
    const env = setup(); env.mount(tracks[0]);
    for (const song of tracks) {
        const at = env.live.poster(song.id, env.stage.profileFor(song).mode);
        assert.notEqual(paint(env, song, at, 0), paint(env, song, at, 1), song.title + ' should react to the music');
    }
});
test('every song has its own set, and no two sets draw the same picture', () => {
    const env = setup(), modes = new Set(), fingerprints = new Set();
    assert.equal(tracks.length, 26); env.mount(tracks[0]);
    for (const song of tracks) {
        const { mode, description, label } = env.stage.profileFor(song);
        assert.ok(env.scenes.modes.includes(mode), mode + ' has artwork'); assert.ok(description && label);
        modes.add(mode); fingerprints.add(createHash('sha256').update(paint(env, song, 40)).digest('hex'));
    }
    assert.equal(modes.size, tracks.length); assert.equal(fingerprints.size, tracks.length);
});
test('every set holds up from the first second to the last, and changes on the way', () => {
    const env = setup(); env.mount(tracks[0]);
    for (const song of tracks) {
        const cue = env.cues[song.id], end = cue.b.at(-1), seen = new Set();
        for (const at of [0, ...cue.s.flatMap(act => [act[0], act[0] + 1.7]), end, end + 5]) seen.add(paint(env, song, at));
        assert.ok(seen.size > cue.s.length, song.title + ' follows the song');
        // The same second is the same picture, whatever was played before it. The code
        // rain is the exception: it slows down in the breakdowns, so it keeps a count.
        if (env.stage.profileFor(song).mode !== 'matrix') assert.equal(paint(env, song, 40), paint(env, song, 40), song.title + ' keeps no count of its own');
    }
});
test('the camera never shows the edge of the artboard', () => {
    const env = setup(); env.mount(tracks[0]);
    const g = env.container.children[0].getContext('2d');
    for (const song of tracks) for (const act of env.cues[song.id].s) for (const later of [0, 0.05, 0.2, 0.6, 1.5, 8]) {
        const cam = env.live.camera(env.stage.profileFor(song).mode, env.live.songAt(song.id, act[0] + later), act[0] + later);
        for (const [size, at, push] of [[1440, cam.x, cam.dx], [900, cam.y, cam.dy]]) {
            assert.ok(at * (1 - cam.zoom) + push <= 0.01, `${song.title} at ${act[0] + later}: left or top`);
            assert.ok(at + push + (size - at) * cam.zoom >= size - 0.01, `${song.title} at ${act[0] + later}: right or bottom`);
        }
    }
});
test('the measured beats are in order and as fast as a song', () => {
    const { cues } = setup();
    for (const song of tracks) {
        const cue = cues[song.id];
        assert.ok(cue, song.title + ' has been measured');
        assert.ok(cue.b.every((at, i) => !i || at > cue.b[i - 1]) && cue.s.every((act, i) => !i || act[0] > cue.s[i - 1][0]), song.title);
        const bpm = (cue.n - 1) * 60 / (cue.b.at(-1) - cue.b[0]);
        assert.ok(bpm > 60 && bpm < 185, `${song.title}: ${bpm}`);
        assert.equal(cue.b.length, Math.ceil((cue.n - 1) / 16) + 1, song.title);
    }
});
test('the stage hands each set the song clock, which survives pauses and hidden tabs', () => {
    const env = setup(), seen = [], song = tracks.find(one => one.id === 26);
    env.live.render = (context, state) => { seen.push(state); };
    env.mount(song);
    assert.equal(seen.at(-1).at, env.live.poster(song.id, env.stage.profileFor(song).mode), 'a song nobody started shows its best moment');
    env.audio.currentTime = 107.5; env.audio.duration = 170.7; env.play(); env.step(1);
    assert.equal(seen.at(-1).at, 107.5); assert.equal(seen.at(-1).duration, 170.7); assert.equal(seen.at(-1).id, song.id);
    env.pause(); env.audio.currentTime = 12; env.doc.hidden = true; env.events.visibilitychange();
    env.doc.hidden = false; env.events.visibilitychange();
    assert.equal(seen.at(-1).at, 12, 'a paused, re-shown stage draws the song where it is');
});
test('the clock runs through the steps of currentTime and follows a real jump', () => {
    const env = setup(), seen = [];
    env.live.render = (context, state) => { seen.push(state.at); };
    env.mount(tracks[0]); env.audio.currentTime = 20; env.play(); env.step(1000);
    env.step(1040); env.step(1080);         // the audio element has not reported yet
    assert.ok(seen.at(-1) > 20.05 && seen.at(-1) < 20.1, String(seen.at(-1)));
    env.audio.currentTime = 90; env.step(1120); assert.equal(seen.at(-1), 90);
});
test('the song map has a block for every part, and each one starts it', () => {
    const env = setup(); env.audio.duration = 170.7; env.mount(tracks[25]); env.stage.toggleConcert(true);
    const blocks = env.hud.querySelector('.music-stage-map').children, acts = env.cues[26].s;
    assert.equal(blocks.length, acts.length);
    blocks[4].onclick(); assert.equal(env.audio.currentTime, acts[4][0]);
    env.play(); env.step(1);
    assert.equal(blocks[3].style.getPropertyValue('--done'), '1.000'); assert.equal(blocks[4].style.getPropertyValue('--done'), '0.000');
});
test('the room goes quiet after eight seconds and any hand brings it back', () => {
    const env = setup(), resting = () => env.doc.body.classList.contains('concert-rest');
    env.mount(tracks[0]); env.play(); env.stage.toggleConcert(true);
    let now = 0; const run = seconds => { for (const end = now + seconds * 1000; now < end;) env.step(now += 50); };
    run(7); assert.equal(resting(), false); run(2); assert.equal(resting(), true);
    env.events.pointermove({ movementX: 0, movementY: 0 }); assert.equal(resting(), true, 'a cursor lying still is not a hand');
    env.events.pointermove({ movementX: 3, movementY: 0 }); assert.equal(resting(), false);
    run(9); assert.equal(resting(), true); env.pause(); assert.equal(resting(), false);
    env.play(); env.stage.toggleSetlist(true); run(12); assert.equal(resting(), false, 'not while somebody is choosing a song');
    env.stage.toggleSetlist(false); run(9); env.stage.toggleConcert(false); assert.equal(resting(), false);
});
test('the keys play and seek in concert mode, and only there', () => {
    const env = setup(); env.mount(tracks[0]); env.audio.duration = 100; env.audio.currentTime = 30;
    assert.equal(env.key('ArrowRight'), false); assert.equal(env.audio.currentTime, 30);
    env.stage.toggleConcert(true);
    assert.ok(env.key('ArrowRight')); assert.equal(env.audio.currentTime, 40);
    env.audio.currentTime = 4; env.key('ArrowLeft'); assert.equal(env.audio.currentTime, 0);
    env.key(' '); assert.deepEqual(env.calls, ['play']); env.play(); env.key(' '); assert.deepEqual(env.calls, ['play', 'pause']);
    assert.equal(env.key(' ', 'BUTTON'), false, 'a focused button keeps its space bar');
    assert.equal(env.key('ArrowRight', 'INPUT'), false, 'and the volume slider its arrows');
});
test('the tab names a song only while it plays', () => {
    const env = setup(); env.doc.title = 'home';
    env.mount(tracks[0]); assert.equal(env.doc.title, 'home', 'loading a track leaves the title alone');
    env.play(); assert.ok(env.doc.title.startsWith('▶') && env.doc.title.includes(tracks[0].title));
    env.mount(tracks[1]); assert.ok(env.doc.title.includes(tracks[1].title), 'the next track takes over');
    env.pause(); assert.equal(env.doc.title, 'home');
    env.doc.title = 'a theme set this'; env.events.visibilitychange();
    assert.equal(env.doc.title, 'a theme set this', 'and somebody else\'s title is not ours to change');
    env.play(); env.pause(); assert.equal(env.doc.title, 'a theme set this');
});
test('slow devices draw in concert mode but rest behind the desktop', () => {
    const env = setup(); env.slow(true); env.mount(tracks[15]); env.play();
    assert.equal(env.frames.size, 0);
    env.stage.toggleConcert(true); assert.equal(env.frames.size, 1);
    const canvas = env.container.children[0];
    assert.equal(canvas.width, 1280); assert.equal(canvas.height, 720);
    env.stage.toggleConcert(false); assert.equal(env.frames.size, 0);
});
test('selecting a new set closes the setlist and leaving concert restores the desktop', () => {
    const env = setup(); env.mount(tracks[15]); env.stage.toggleConcert(true);
    env.stage.toggleSetlist(true); assert.ok(env.doc.body.classList.contains('concert-setlist'));
    env.mount(tracks[16]); assert.equal(env.doc.body.classList.contains('concert-setlist'), false);
    env.stage.toggleConcert(false); assert.equal(env.doc.body.classList.contains('concert-mode'), false);
});
test('Motion reveals are cleaned up on fast track changes, pause, exit and reduced motion', () => {
    const env = setup(false, true); env.mount(tracks[15]); env.play(); env.stage.toggleConcert(true);
    assert.equal(env.reveals.size, 2);
    for (const song of tracks) { env.mount(song); assert.equal(env.reveals.size, 2); }
    env.pause(); assert.equal(env.reveals.size, 0);
    env.play(); env.mount(tracks[0]); assert.equal(env.reveals.size, 2);
    env.motion(false); assert.equal(env.reveals.size, 0);
    env.mount(tracks[1]); assert.equal(env.reveals.size, 0);
    env.motion(true); env.mount(tracks[3]); assert.equal(env.reveals.size, 2);
    env.stage.toggleConcert(false); assert.equal(env.reveals.size, 0);
});
await testAsync('the set follows the first paint and Motion waits for concert mode', async () => {
    const loads = [];
    const env = setup(false, false, loads); env.mount(tracks[15]); env.play();
    assert.deepEqual(loads, artwork);
    const before = env.draws;
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(env.draws > before, 'the scene draws itself in when it arrives');
    env.stage.toggleConcert(true);
    assert.ok(loads.includes('js/vendor/motion.js'));
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    assert.equal(env.reveals.size, 2, 'and the entrance plays once it does');
});
test('every song has a usable stage palette, including the older dark themes', () => {
    const env = setup();
    for (const song of tracks) {
        const profile = env.stage.profileFor(song);
        assert.ok(profile.mode && profile.label);
        assert.equal(profile.colors.length, 3);
        assert.ok(profile.colors.every(c => /^#[0-9a-f]{6}$/i.test(c) && c !== '#000000'));
    }
});
test('changing songs replaces the stage without accumulating canvases or animation loops', () => {
    const env = setup(); env.play();
    for (const song of tracks) {
        env.mount(song);
        assert.equal(env.container.children.length, 1);
        assert.equal(env.frames.size, 1);
        assert.equal(env.hud.querySelector('.music-stage-title').textContent, song.title);
    }
});
test('silence and loud samples produce different bounded stage lighting', () => {
    const env = setup(); env.mount(tracks[15]); env.play();
    env.stage.audioFrame(new Uint8Array(128)); env.step(1);
    const quiet = Number(env.container.style.getPropertyValue('--stage-energy'));
    env.stage.audioFrame(new Uint8Array(128).fill(255));
    for (let i = 1; i < 12; i++) env.step(i * 40);
    const loud = Number(env.container.style.getPropertyValue('--stage-energy'));
    assert.ok(loud > quiet + 0.5 && loud <= 1);
    assert.match(env.hud.querySelector('.music-stage-status').textContent, /AUDIO REACTIVE/);
});
test('pause freezes the lighting and resume starts exactly one loop', () => {
    const env = setup(); env.mount(tracks[0]); env.play(); env.pause();
    assert.equal(env.frames.size, 0);
    assert.match(env.hud.querySelector('.music-stage-status').textContent, /PAUSED/);
    env.play(); env.play(); assert.equal(env.frames.size, 1);
});
test('both live motion preference changes and hidden tabs stop animation', () => {
    const env = setup(); env.mount(tracks[0]); env.play(); env.motion(false);
    assert.equal(env.frames.size, 0);
    const frozen = env.draws;
    env.stage.audioFrame(new Uint8Array(128).fill(255));
    assert.equal(env.draws, frozen);
    env.motion(true); assert.equal(env.frames.size, 1);
    env.doc.hidden = true; env.events.visibilitychange(); assert.equal(env.frames.size, 0);
    env.doc.hidden = false; env.events.visibilitychange(); assert.equal(env.frames.size, 1);
});
test('reduced motion is respected even when a new song is mounted', () => {
    const env = setup(); env.play(); env.motion(false);
    for (const song of tracks) { env.mount(song); assert.equal(env.frames.size, 0); }
});
test('concert mode exposes the stage, announces its state and restores keyboard focus', () => {
    const env = setup(); env.mount(tracks[15]);
    env.stage.toggleConcert(true);
    assert.ok(env.doc.body.classList.contains('concert-mode'));
    assert.equal(env.hud.hidden, false);
    assert.equal(env.button.attributes['aria-pressed'], 'true');
    env.stage.toggleConcert(false);
    assert.equal(env.hud.hidden, true);
    assert.equal(env.button.attributes['aria-pressed'], 'false');
    assert.equal(env.doc.activeElement, env.button);
});
test('Escape exits concert mode without leaking to hidden desktop shortcuts', () => {
    const env = setup(); env.mount(tracks[0]); env.stage.toggleConcert(true);
    let prevented = false, stopped = false;
    env.events.keydown({ key: 'Escape', preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
    assert.ok(prevented && stopped && env.hud.hidden);
    assert.equal(env.doc.body.classList.contains('concert-mode'), false);
});
test('resizing a paused stage keeps a bounded backing canvas and does not animate', () => {
    const env = setup(); env.mount(tracks[0]); env.events.resize();
    const canvas = env.container.children[0];
    assert.ok(canvas.width * canvas.height <= 1604000);
    assert.equal(env.frames.size, 0);
});
test('unknown custom profiles fall back and excessive speeds are clamped', () => {
    const env = setup();
    const profile = env.stage.profileFor({ effect: 'unrecognised', stage: { mode: 'bad', colors: ['invalid'], speed: 900 } });
    assert.equal(profile.mode, 'space'); assert.equal(profile.speed, 2);
    assert.ok(profile.colors.every(c => /^#[0-9a-f]{6}$/i.test(c)));
});
test('missing canvas support does not prevent the player or concert controls working', () => {
    const env = setup(true); env.mount(tracks[0]); env.play(); env.stage.toggleConcert(true);
    assert.equal(env.frames.size, 0); assert.equal(env.hud.hidden, false);
});

console.log(`\n${checks} music stage regression checks passed.`);

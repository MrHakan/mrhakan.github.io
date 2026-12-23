// A concert behind the desktop, using the player's existing audio graph.
// No second MediaElementSource, downloads, or timers per particle.
(function () {
    'use strict';

    const presets = {
        notepad_typing: ['space', 'BROADBAND DREAMS', '#4285ff', '#7deaff', '#dcecff'],
        falling_rain_dark: ['rain', 'MIDNIGHT CATHEDRAL', '#5963e8', '#b2baff', '#dbe5ff'],
        flashing_rainbow_strobe: ['candy', 'KAWAII MAIN STAGE', '#ff55c8', '#67edff', '#fff09a'],
        matrix_digital_rain: ['matrix', 'THE CONSTRUCT', '#00cd72', '#a2ffb2', '#00e7c5'],
        rotating_vinyl_neon: ['disco', 'FRENCH TOUCH / VINYL CLUB', '#00c8e8', '#ff60b7', '#e8ffff'],
        robotic_glitch_text: ['circuit', 'ROBOT ASSEMBLY LINE', '#ff593c', '#4de2ff', '#ffdf7b'],
        comic_book_dots: ['comic', 'FOURTH WALL TOUR', '#ee334a', '#ffce51', '#fff2dc'],
        bouncing_smiley_faces: ['smiley', 'SMILEY WAREHOUSE', '#ffb12a', '#8b7dff', '#fff08a'],
        evolution_morphing: ['evolution', 'EVOLUTION AFTER HOURS', '#46dbaa', '#b8ffc4', '#fcce67'],
        walking_line_man: ['line', 'LA LINEA DISCO', '#93b8ff', '#ffffff', '#ffb86b'],
        dust_particles_wind: ['dust', 'HYBRID DESERT', '#d3a86a', '#dbe3ed', '#77b4ce'],
        troll_bouncing: ['memory', 'FORGOTTEN BALLROOM', '#b39266', '#ead8b4', '#ccaa88'],
        screen_shake_pulse: ['metal', 'MOSH PIT SIGNAL', '#ef3828', '#ff993b', '#ffe0a5'],
        lens_flare_explosions: ['flare', 'HIGHWAY FINALE', '#ffac63', '#58cbe8', '#ffe9c5'],
        unregistered_hypercam_watermark: ['hypercam', 'UNREGISTERED MAIN STAGE', '#6571ff', '#e0ff64', '#7de5ff'],
        phantom_thief: ['phantom', 'PHANTOM FREQUENCY', '#f32647', '#ffffff', '#ff817d'],
        aperture_radio: ['portal', 'RIFT FM / TEST BAY 00', '#3baeff', '#ff9b3b', '#e0f4ff'],
        winter_wonderland: ['winter', 'PARADISE / NUCLEAR WINTER', '#6ccad6', '#e5efcf', '#f4c66b'],
        red_sun_rays: ['sun', 'RED SUN TRANSMISSION', '#f44532', '#ffce63', '#ffe8aa'],
        eastern_mist: ['eastern', 'ENTER THE EAST / VILLAGE 01', '#58c6ae', '#ffb6c5', '#ead7a0'],
        retro_tv_stage: ['retro', 'LIVE FROM STUDIO 1976', '#ffb85c', '#81d6c7', '#fff0bd'],
        lane_war: ['lanewar', 'THE LANE AT DUSK', '#e0a23c', '#8fd14f', '#ffe9b0'],
        midnight_karaoke: ['karaoke', 'MOTH QUAY / LAST CALL', '#d34e78', '#f2c879', '#77c7db'],
        cyber_cathedral: ['ultrachurch', 'ULTRACHURCH / CYBER GRIND', '#c44338', '#d7b578', '#9fbad0'],
        doom_mic: ['villain', 'OPERATION: ALL CAPS', '#2f8a5f', '#ffc93c', '#ef4b3c'],
        world_incursion: ['incursion', 'INCURSION / THE LAST SUNRISE', '#3f7cff', '#ffb46a', '#e9f1ff']
    };
    const modes = new Set(Object.values(presets).map(p => p[0]));
    const REST_AFTER = 8;       // seconds without a hand on anything
    let canvas, ctx, container, track, profile, raf = 0;
    let width = 0, height = 0, lastTime = 0, clock = 0;
    let low = 0, high = 0, targetLow = 0, targetHigh = 0, hasSamples = false;
    let playing = false, concert = false, still = 0, rest = 0;
    let audio, hud, status, button, map, previousFocus;
    let reveals = [], pageTitle = '', songTitle = '', acts = [];

    function profileFor(song) {
        const p = presets[song.effect] || presets.notepad_typing;
        const custom = song.stage || {};
        return {
            mode: modes.has(custom.mode) ? custom.mode : p[0],
            label: custom.label || p[1],
            description: custom.description || '',
            colors: p.slice(2).map((color, i) => {
                const candidate = custom.colors && custom.colors[i];
                return /^#[0-9a-f]{6}$/i.test(candidate) ? candidate : color;
            }),
            speed: Math.max(0.2, Math.min(2, Number(custom.speed) || 1)),
            font: custom.font || '"Courier New", monospace'
        };
    }
    function motionOn() {
        return !(window.FX && !FX.on()) && !document.documentElement.classList.contains('no-motion');
    }
    function animateOn() {
        return canvas && ctx && playing && motionOn() && !document.hidden &&
            !(window.FX && FX.slow() && !concert);
    }
    function cancel() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
    }
    function cancelReveal() {
        reveals.forEach(control => control.cancel());
        reveals = [];
        // Cancelling during the first frames can retain Motion's starting
        // transforms. Always settle to the readable CSS state, including the
        // curtain, rather than leaving a paused set behind an opaque wipe.
        if (hud) {
            hud.querySelectorAll('.music-stage-word, .music-stage-label, .music-stage-artist, .music-stage-description, .music-stage-curtain').forEach(el => {
                el.style.removeProperty('opacity'); el.style.removeProperty('transform');
            });
        }
        if (canvas) { canvas.style.removeProperty('opacity'); canvas.style.removeProperty('transform'); }
    }
    // a long word never breaks in the middle: the title shrinks until its widest word fits the column
    function fitTitle() {
        const title = hud && hud.querySelector('.music-stage-title');
        if (!title) return;
        title.style.removeProperty('font-size');
        const room = title.clientWidth;
        if (!room) return;
        let widest = 0;
        for (const word of title.children) widest = Math.max(widest, word.offsetWidth);
        if (widest <= room) return;
        const size = parseFloat(getComputedStyle(title).fontSize);
        title.style.fontSize = Math.floor(size * room / widest * 0.97) + 'px';
    }
    function reveal() {
        fitTitle();
        cancelReveal();
        if (!concert || !playing || !motionOn() || document.hidden || !window.Motion) return;
        const { animate, stagger } = window.Motion;
        const words = hud.querySelectorAll('.music-stage-word');
        const punchy = ['phantom', 'comic', 'metal', 'hypercam', 'circuit', 'ultrachurch', 'villain'].includes(profile.mode);
        // A finite, overlapping timeline: curtain → label → artist → words.
        // Motion controls are cancelled on replacement, pause and reduced motion.
        reveals.push(animate([
            [hud.querySelector('.music-stage-curtain'), { transform: ['scaleX(1)', 'scaleX(0)'] }, { duration: 0.65, ease: [0.76, 0, 0.24, 1], at: 0 }],
            [hud.querySelector('.music-stage-label'), { opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0px)'] }, { duration: 0.45, at: 0.15 }],
            [hud.querySelector('.music-stage-artist'), { opacity: [0, 1], transform: ['translateX(-16px)', 'translateX(0px)'] }, { duration: 0.45, at: 0.22 }],
            [words, { opacity: [0, 1], transform: [`translateY(${punchy ? 65 : 30}px) rotate(${punchy ? -6 : 0}deg)`, 'translateY(0px) rotate(0deg)'] },
                { delay: stagger(0.045), type: 'spring', duration: punchy ? 0.6 : 0.9, bounce: punchy ? 0.25 : 0.08, at: 0.26 }],
            [hud.querySelector('.music-stage-description'), { opacity: [0, 1], transform: ['translateY(8px)', 'translateY(0px)'] }, { duration: 0.6, at: 0.55 }]
        ]));
        if (canvas) reveals.push(animate(canvas, { opacity: [0.3, 1], transform: ['scale(1.035)', 'scale(1)'] },
            { duration: 1.1, ease: 'easeOut' }));
    }
    function updateStatus() {
        if (!status) return;
        status.textContent = playing
            ? (hasSamples ? 'LIVE / AUDIO REACTIVE' : 'LIVE / AMBIENT LIGHTS')
            : (audio && audio.currentTime > 0 ? 'PAUSED / LIGHTS ON HOLD' : 'READY / PRESS PLAY');
        hud.classList.toggle('music-is-playing', playing);
    }
    // The tab carries the song only while it plays. Naming it as soon as a track
    // was loaded put a song in bookmarks and search results nobody had started.
    function nameTab() {
        if (playing && track) {
            if (document.title !== songTitle) pageTitle = document.title;
            document.title = songTitle = `▶ ${track.artist} - ${track.title} | mrhakan's basement`;
        } else if (songTitle && document.title === songTitle) document.title = pageTitle;
    }
    function sync() {
        cancel();
        playing = !!(audio && !audio.paused && !audio.ended);
        if (!playing || !motionOn() || document.hidden) cancelReveal();
        nameTab();
        if (!playing) low = high = targetLow = targetHigh = 0;
        updateStatus(); wake();
        lastTime = 0; clock = audio && audio.currentTime || 0;
        if (ctx) draw();
        if (animateOn()) raf = requestAnimationFrame(tick);
    }
    function resize() {
        fitTitle();
        if (!canvas || !ctx) return;
        width = document.documentElement.clientWidth || window.innerWidth;
        height = window.innerHeight;
        const slow = window.FX && FX.slow();
        const ratio = Math.min(window.devicePixelRatio || 1, slow ? 1 : 1.5,
            Math.sqrt(1600000 / Math.max(1, width * height)));
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        draw();
    }
    function draw() {
        if (!ctx || !profile || !width) return;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#080b14'; ctx.fillRect(0, 0, width, height);
        // Cover the canvas with a 1440 x 900 artboard. A tall screen frames the
        // set's focal point between the title and the player; a wide one moves the
        // picture out from under the title, and back to the middle when it rests.
        const live = window.MusicScenes && window.MusicLive, portrait = width <= 700, focus = live ? live.focus(profile.mode) : 720;
        const scale = portrait ? Math.max(width / 1100, height * 0.52 / 900) : Math.max(width / 1440, height / 1000);
        const spare = width - 1440 * scale, aside = concert ? 90 * scale * (1 - rest) : 0;
        const x = portrait ? width / 2 - focus * scale
            : aside + (spare < 0 ? Math.max(spare, Math.min(0, width / 2 - focus * scale)) : spare / 2);
        const y = portrait ? height * 0.15 : (height - 900 * scale) / 2;
        if (live) {
            // before the first play, and for anybody who asked for no motion, the
            // set stands at its best moment instead of its first
            const moving = motionOn() && (playing || clock > 0);
            ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
            live.render(ctx, {
                id: track.id, mode: profile.mode, colors: profile.colors, speed: profile.speed,
                low, high, live: hasSamples && playing, still: !moving,
                at: moving ? clock : live.poster(track.id, profile.mode), duration: audio && audio.duration || 0
            });
            ctx.restore();
        }
        if (portrait) {
            // the picture hangs between the title and the player, without a hard edge
            const bottom = y + 900 * scale, fade = ctx.createLinearGradient(0, y - 1, 0, bottom);
            fade.addColorStop(0, '#080b14'); fade.addColorStop(0.2, 'rgba(8,11,20,0)');
            fade.addColorStop(0.8, 'rgba(8,11,20,0)'); fade.addColorStop(1, '#080b14');
            ctx.fillStyle = fade; ctx.fillRect(0, 0, width, height);
        }
        // a quiet read area for the title, which leaves with it
        const shade = ctx.createLinearGradient(0, 0, portrait ? 0 : width, portrait ? height * 0.5 : 0);
        shade.addColorStop(0, `rgba(5,7,14,${0.78 - 0.6 * rest})`);
        shade.addColorStop(portrait ? 0.7 : 0.48, `rgba(5,7,14,${0.24 - 0.22 * rest})`);
        shade.addColorStop(1, 'rgba(5,7,14,0)');
        ctx.fillStyle = shade; ctx.fillRect(0, 0, width, height);
        const vignette = ctx.createLinearGradient(0, height * 0.68, 0, height);
        vignette.addColorStop(0, 'rgba(5,7,14,0)'); vignette.addColorStop(1, 'rgba(5,7,14,0.62)');
        ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);
        container.style.setProperty('--stage-energy', String(low));
        follow();
    }
    function tick(now) {
        raf = 0;
        if (!animateOn()) return;
        // the room itself runs at full rate; behind the desktop half of it is plenty
        const fps = window.FX && FX.slow() ? 20 : concert ? 60 : 30;
        if (!lastTime || now - lastTime >= 1000 / fps - 3) {
            const dt = lastTime ? Math.min(0.08, (now - lastTime) / 1000) : 1 / 30;
            // currentTime can stand still for a few frames and then jump. This runs
            // through the steps, and gives in when the two really disagree.
            const real = audio.currentTime || 0, guess = clock + dt * (audio.playbackRate || 1);
            clock = !lastTime || Math.abs(guess - real) > 0.12 ? real : guess + (real - guess) * 0.08;
            low += (targetLow - low) * (1 - Math.exp(-dt * 12));
            high += (targetHigh - high) * (1 - Math.exp(-dt * 6));
            still += dt;
            if (still > REST_AFTER && concert && !document.body.classList.contains('concert-setlist')) document.body.classList.add('concert-rest');
            rest += ((document.body.classList.contains('concert-rest') ? 1 : 0) - rest) * (1 - Math.exp(-dt * 2.5));
            lastTime = now;
            draw();
        }
        raf = requestAnimationFrame(tick);
    }
    // any hand on anything brings the title, the player and the buttons back
    function wake() {
        still = 0;
        document.body.classList.remove('concert-rest');
        if (!playing || !concert) rest = 0;
    }
    function audioFrame(samples) {
        if (!track || !playing || !samples || !samples.length) return;
        const split = Math.max(1, Math.floor(samples.length * 0.025));
        let bass = 0, treble = 0;
        for (let i = 0; i < split; i++) bass += samples[i] / 255;
        for (let i = split; i < samples.length; i++) treble += samples[i] / 255;
        targetLow = bass / split;
        targetHigh = treble / Math.max(1, samples.length - split);
        if (!hasSamples) { hasSamples = true; updateStatus(); }
    }
    // The song as a row of blocks, one for each act, as tall as it is loud. They
    // fill as it plays, and a click starts that part.
    function chart() {
        if (!map || !track) return;
        const cue = window.MusicCues && window.MusicCues[track.id];
        const end = cue && Math.max(audio.duration || 0, cue.b[cue.b.length - 1]);
        acts = cue ? cue.s.map((act, i) => {
            const el = document.createElement('button'), to = cue.s[i + 1] ? cue.s[i + 1][0] : end;
            const name = `${Math.floor(act[0] / 60)}:${String(Math.floor(act[0] % 60)).padStart(2, '0')}`;
            el.type = 'button'; el.title = name; el.setAttribute('aria-label', 'jump to ' + name);
            el.style.setProperty('flex-grow', String(to - act[0])); el.style.setProperty('--loud', String(act[1]));
            el.addEventListener('click', () => { audio.currentTime = act[0]; });
            return { el, from: act[0], to, done: -1 };
        }) : [];
        map.replaceChildren(...acts.map(act => act.el));
        follow();
    }
    function follow() {
        if (concert) for (const act of acts) {
            const done = Math.max(0, Math.min(1, (clock - act.from) / (act.to - act.from)));
            if (done === act.done || (Math.abs(done - act.done) < 0.004 && done > 0 && done < 1)) continue;
            act.done = done; act.el.style.setProperty('--done', done.toFixed(3));
        }
    }
    // The artwork is not worth holding up the desktop for, so it follows the
    // first paint and draws itself in when it gets here.
    function fetchSet() {
        if (window.MusicScenes && window.MusicLive && window.MusicCues) return chart();
        if (window.LAZY) Promise.all(['cues', 'live', 'scenes'].map(name => window.LAZY.load(`js/music-${name}.js`, { low: true })))
            .then(() => { chart(); draw(); }, () => { });
    }
    function mount(target, song) {
        cancel(); cancelReveal();
        if (concert) toggleSetlist(false);
        container = target; track = song; profile = profileFor(song);
        if (!container || !hud) return;
        container.classList.add('music-stage');
        container.style.removeProperty('opacity');
        canvas = document.createElement('canvas');
        canvas.className = 'music-stage-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        container.replaceChildren(canvas);
        ctx = canvas.getContext('2d');
        hasSamples = false; low = high = targetLow = targetHigh = clock = 0; acts = [];
        const root = document.documentElement;
        root.style.setProperty('--stage-primary', profile.colors[0]);
        root.style.setProperty('--stage-accent', profile.colors[1]);
        root.style.setProperty('--stage-highlight', profile.colors[2]);
        root.style.setProperty('--music-font', profile.font);
        hud.querySelector('.music-stage-artist').textContent = song.artist;
        const title = hud.querySelector('.music-stage-title');
        title.textContent = song.title;
        const words = song.title.split(/\s+/).map(word => {
            const span = document.createElement('span');
            span.className = 'music-stage-word'; span.textContent = word + ' ';
            return span;
        });
        title.replaceChildren(...words);
        hud.querySelector('.music-stage-label').textContent = profile.label;
        hud.querySelector('.music-stage-description').textContent = profile.description;
        hud.querySelector('.music-stage-number').textContent = `SET ${String(song.id).padStart(2, '0')} / 26`;
        hud.dataset.scene = profile.mode;
        container.dataset.scene = profile.mode;
        resize(); sync(); reveal(); fetchSet();
    }
    function toggleConcert(force) {
        const next = typeof force === 'boolean' ? force : !concert;
        if (next && !track) {
            if (typeof tracks === 'undefined' || !tracks.length || typeof loadTrack !== 'function') return;
            loadTrack(currentTrackIndex);
        }
        if (!hud || next === concert) return;
        concert = next;
        document.body.classList.toggle('concert-mode', concert);
        hud.hidden = !concert;
        if (button) {
            button.setAttribute('aria-pressed', String(concert));
            button.textContent = concert ? '✦ return to desktop' : '✦ enter concert mode';
        }
        if (concert) {
            previousFocus = document.activeElement;
            // the room, not its exit: the space bar belongs to the song in here
            hud.focus();
        } else {
            if (document.fullscreenElement) document.exitFullscreen();
            if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        }
        document.body.classList.remove('concert-rest'); rest = 0;
        resize(); sync();
        if (concert) {
            reveal();
            // Motion is the titles' entrance, and only concert mode has one
            if (!window.Motion && window.LAZY) window.LAZY.load('js/vendor/motion.js').then(reveal, () => { });
        } else cancelReveal();
    }
    function toggleSetlist(force) {
        const next = typeof force === 'boolean' ? force : !document.body.classList.contains('concert-setlist');
        document.body.classList.toggle('concert-setlist', next);
        wake();
        const control = document.getElementById('winamp-setlist');
        if (control) {
            control.setAttribute('aria-expanded', String(next));
            control.textContent = next ? 'close setlist ↓' : 'setlist / 26 tracks ↑';
        }
    }
    function fullscreen() {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(() => { });
    }
    const keys = {
        Escape: () => toggleConcert(false),
        ' ': () => playing ? pauseTrack() : playTrack(),
        ArrowLeft: () => { audio.currentTime = Math.max(0, audio.currentTime - 10); },
        ArrowRight: () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10); },
        n: () => nextTrack(), p: () => prevTrack(), f: fullscreen
    };
    function init() {
        audio = document.getElementById('audio-player');
        button = document.getElementById('winamp-concert');
        if (!audio || !button) return;
        hud = document.createElement('section');
        hud.className = 'music-stage-hud'; hud.hidden = true;
        hud.setAttribute('aria-label', 'concert stage'); hud.tabIndex = -1;
        hud.innerHTML = '<div class="music-stage-curtain" aria-hidden="true"></div><div class="music-stage-top"><span class="music-stage-brand">MRHAKAN <b>LIVE</b><small class="music-stage-number"></small></span><button class="music-stage-exit music-stage-full" type="button">full screen <span>F</span></button><button class="music-stage-exit" type="button">back to desktop <span>ESC ↗</span></button></div>' +
            '<div class="music-stage-copy"><p class="music-stage-label"></p><p class="music-stage-artist"></p><h1 class="music-stage-title"></h1><p class="music-stage-description"></p><p class="music-stage-status"></p><p class="music-stage-keys">space plays &nbsp; ← → ten seconds &nbsp; n p next, previous</p></div>' +
            '<div class="music-stage-map" role="group" aria-label="parts of the song"></div>';
        document.body.appendChild(hud);
        status = hud.querySelector('.music-stage-status');
        map = hud.querySelector('.music-stage-map');
        hud.querySelector('.music-stage-exit:last-child').addEventListener('click', () => toggleConcert(false));
        const full = hud.querySelector('.music-stage-full');
        full.hidden = !document.fullscreenEnabled;
        full.addEventListener('click', fullscreen);
        // on its way before the click, so the entrance is ready when the stage is
        const warm = () => { if (window.LAZY) window.LAZY.load('js/vendor/motion.js').catch(() => { }); };
        button.addEventListener('pointerenter', warm, { once: true });
        button.addEventListener('focus', warm, { once: true });
        ['play', 'pause', 'ended', 'emptied', 'seeked'].forEach(event => audio.addEventListener(event, sync));
        audio.addEventListener('loadedmetadata', chart);
        document.addEventListener('visibilitychange', sync);
        ['pointerdown', 'focusin'].forEach(event => document.addEventListener(event, wake));
        // a cursor lying still also reports in when something moves under it
        document.addEventListener('pointermove', event => { if (event.movementX || event.movementY) wake(); }, { passive: true });
        window.addEventListener('resize', resize);
        document.addEventListener('keydown', event => {
            if (!concert) return;
            wake();
            const key = event.key.length === 1 ? event.key.toLowerCase() : event.key, own = event.target && event.target.tagName;
            if (!keys[key] || event.ctrlKey || event.metaKey || event.altKey) return;
            // a field keeps its letters, and a button its space bar
            if (key !== 'Escape' && (/^(INPUT|TEXTAREA|SELECT)$/.test(own) || (key === ' ' && own === 'BUTTON'))) return;
            event.preventDefault(); event.stopPropagation(); keys[key]();
        }, true);
        // Covers both the OS preference and Display Properties while playing.
        new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    window.MusicStage = { mount, audioFrame, toggleConcert, toggleSetlist, profileFor };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();

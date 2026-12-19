let tracks = [];
let currentTrackIndex = 0;
let isPlaying = false;
let audioContext, analyser, dataArray, mediaSource = null;
// guestbook.html and links.html load this without js/lazy.js: no pictures there
if (typeof window.icon !== 'function') window.icon = () => '';

// The inline Guestbook has its own document to isolate Giscus from Shoutbox.
// Resize only from that same-origin document, keeping long threads scrollable.
window.addEventListener('message', event => {
    const frame = document.getElementById('guestbook-frame');
    if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const draft = event.data && event.data.guestbookSign;
    if (draft && typeof draft.name === 'string' && typeof draft.message === 'string' && draft.name.trim() && draft.message.trim()) {
        chooseBoardSigning('guestbook', {
            name: draft.name, message: draft.message,
            website: typeof draft.website === 'string' ? draft.website : ''
        });
        return;
    }
    const height = event.data && event.data.guestbookHeight;
    if (Number.isFinite(height) && height > 0) frame.style.height = Math.min(1000, Math.max(240, height)) + 'px';
});

document.addEventListener('DOMContentLoaded', () => {
    const audio = document.getElementById('audio-player');
    initVisitorCounter();
    initOnlineCounter();
    // two calls to the github api per visit, for a box a phone has to scroll to
    whenOnScreen(document.getElementById('shoutbox-window'), fetchShoutbox);


    fetch('src/music/music.json')
        .then(response => response.json())
        .then(data => {
            tracks = data;
            initPlaylist();
            if (window.MusicStage && tracks.length) applyTheme(tracks[currentTrackIndex]);
            // this replaced the array, so an active theme has to put its own
            // track back on the end
            if (typeof themeOnTracksLoaded === 'function') themeOnTracksLoaded();
            startHeldTrack();
        })
        .catch(err => console.error('Error loading music:', err));

    if (audio) {
        audio.addEventListener('timeupdate', updateProgressBar);
        audio.addEventListener('ended', nextTrack);
        audio.addEventListener('play', () => {
            initAudioVisualizer();
            startVisualizer();
            // loadTrack already built the stage. Resuming should continue its
            // light positions instead of destroying and recreating the scene.
            if (!window.MusicStage) applyTheme(tracks[currentTrackIndex]);
        });
    }

    document.addEventListener('mousemove', createSparkle);
    initDraggable();
    initKonamiCode();
    initBootScreen();
    initTaskbarClock();
    initSeekAndVolume();
    initTypedTagline();
    updateSoundUI();
    initCounterEgg();
    initStartFlyouts();
    whenIdle(fetchGitHubUser);
    // the screensaver lives in extras.js, and not every page loads it —
    // guestbook.html is index.js on its own. without this the boot block
    // threw there and everything after it was quietly skipped.
    if (typeof initScreensaver === 'function') initScreensaver();
    initAssistant();

    if (viewportWidth() < 768) {
        const mainWindow = document.getElementById('main-window');
        if (mainWindow) mainWindow.style.position = 'relative';
        console.log('PDA mode detected - drag disabled');
    }
});

function whenIdle(fn) {
    if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 });
    else setTimeout(fn, 300);
}

function whenOnScreen(el, fn) {
    if (!el) return;
    if (!window.IntersectionObserver) { fn(); return; }
    const io = new IntersectionObserver(entries => {
        if (!entries.some(e => e.isIntersecting)) return;
        io.disconnect();
        fn();
    });
    io.observe(el);
}

function initBootScreen() {
    const boot = document.getElementById('boot-screen');
    if (!boot) return;
    if (sessionStorage.getItem('booted')) {
        boot.remove();
        return;
    }
    const log = document.getElementById('boot-log');
    const prompt = document.getElementById('boot-prompt');
    const lines = [
        'mrhakan BIOS v4.20 (c) 1998 shithole industries',
        'CPU: Intel Pentium II 400MHz .......... OK',
        'Memory Test: 65536K ................... OK',
        'Detecting IDE drives .................. OK',
        'Loading shithole.sys .................. OK',
        'Initializing winamp.exe ............... OK',
        'Mounting guestbook.dat ................ OK',
        'Starting mrhakan 98 ...'
    ];
    let ready = false;
    lines.forEach((line, i) => {
        setTimeout(() => {
            const div = document.createElement('div');
            const okIndex = line.lastIndexOf('OK');
            if (okIndex !== -1) {
                div.textContent = line.slice(0, okIndex);
                const ok = document.createElement('span');
                ok.className = 'ok';
                ok.textContent = 'OK';
                div.appendChild(ok);
            } else {
                div.textContent = line;
            }
            log.appendChild(div);
            if (i === lines.length - 1) {
                prompt.classList.add('visible');
                ready = true;
            }
        }, 200 + i * 250);
    });
    const enter = () => {
        if (!ready) return;
        sessionStorage.setItem('booted', '1');
        playSound('startup');
        boot.classList.add('booted');
        document.removeEventListener('keydown', enter);
        setTimeout(() => boot.remove(), 600);
        const desktop = document.querySelector('.container');
        if (desktop) {
            desktop.classList.add('crt-on');
            setTimeout(() => desktop.classList.remove('crt-on'), 700);
        }
    };
    boot.addEventListener('click', enter);
    document.addEventListener('keydown', enter);
}

function initTaskbarClock() {
    const el = document.getElementById('taskbar-clock');
    if (!el) return;
    const tick = () => {
        const d = new Date();
        let h = d.getHours();
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12 || 12;
        el.textContent = `${h}:${d.getMinutes().toString().padStart(2, '0')} ${ampm}`;
        // it shows minutes, so it wakes up when one changes
        clearTimeout(timer);
        timer = setTimeout(tick, 60000 - Date.now() % 60000);
    };
    let timer;
    tick();
    // timers do not run while a laptop is asleep
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

function initSeekAndVolume() {
    const audio = document.getElementById('audio-player');
    const seek = document.getElementById('winamp-seek');
    const volume = document.getElementById('winamp-volume');
    if (seek && audio) {
        seek.addEventListener('click', (e) => {
            if (!audio.duration) return;
            const rect = seek.getBoundingClientRect();
            const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
            audio.currentTime = ratio * audio.duration;
            updateProgressBar();
        });
    }
    if (volume && audio) {
        audio.volume = volume.value / 100;
        volume.addEventListener('input', () => {
            audio.volume = volume.value / 100;
        });
    }
}

function initTypedTagline() {
    const el = document.getElementById('typed-tagline');
    if (!el) return;
    const strings = [
        'just a simple man trying to make his way in the universe...',
        'dont forget to sign the guestbook!',
        'now playing: absolute bangers only',
        'best viewed at 800x600 with ie4',
        'try the konami code ;)',
        'made with notepad and pure love'
    ];
    if (typeof Typed !== 'undefined') {
        new Typed('#typed-tagline', {
            strings, typeSpeed: 40, backSpeed: 20, backDelay: 2200, loop: true, smartBackspace: false
        });
        return;
    }
    // fallback typewriter (runs if the typed.js file fails to load for any reason)
    let si = 0, ci = 0, deleting = false;
    (function tick() {
        const s = strings[si];
        el.textContent = deleting ? s.slice(0, ci--) : s.slice(0, ci++);
        let delay = deleting ? 20 : 40;
        if (!deleting && ci > s.length) { deleting = true; delay = 2200; }
        else if (deleting && ci < 0) { deleting = false; ci = 0; si = (si + 1) % strings.length; delay = 300; }
        setTimeout(tick, delay);
    })();
}

let startMenuOpen = false;
function toggleStartMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById('start-menu');
    if (!menu) return;
    startMenuOpen = !startMenuOpen;
    menu.classList.toggle('hidden', !startMenuOpen);
    if (startMenuOpen) playSound('click');
}

document.addEventListener('click', (e) => {
    const menu = document.getElementById('start-menu');
    if (menu && startMenuOpen && !menu.contains(e.target)) {
        startMenuOpen = false;
        menu.classList.add('hidden');
    }
});

// every start-menu / run-dialog entry point lives in one map so the menu,
// the run box and the terminal all stay in sync
function appActions() {
    return {
        discord: copyDiscord,
        shutdown: shutDown,
        run: showRunDialog,
        minesweeper: openMinesweeper,
        paint: openPaint,
        taskmgr: openTaskManager,
        echoes: () => openEchoes(),
        notepad: () => openNotepad(),
        calc: openCalculator,
        terminal: openTerminal,
        charmap: openCharMap,
        clock: openClock,
        mycomputer: openMyComputer,
        recycle: openRecycleBin,
        dialup: openDialUp,
        snake: openSnake,
        pong: openPong,
        achievements: openAchievements,
        trophies: openTrophies,
        '8ball': openMagic8Ball,
        fortune: showFortune,
        roast: roastMe,
        l33t: hackerName,
        mood: moodRing,
        horoscope: showHoroscope,
        poll: openPoll,
        webring: openWebRing,
        snow: toggleSnow,
        confetti: () => { launchConfetti(); playSound('ding'); },
        // the news button: the newest song on the list
        music: () => { if (tracks.length) loadTrack(currentTrackIndex = tracks.length - 1); playTrack(); },
        control: openControlPanel,
        thememaker: launchThemeMaker,
        sysprops: openSystemProperties,
        equalizer: openEqualizer,
        scope: openOscilloscope,
        stats: openSiteStats,
        shortcuts: showShortcuts,
        reset: resetAllModes,
        now: openNowPage,
        usespage: openUsesPage,
        colophon: openColophon,
        changelog: openChangelog,
        buttons: openButtonWall,
        blogroll: openFriends,
        shrine: openShrine,
        nethistory: openInternetHistory,
        sitemap: openSiteMap,
        quiz: openQuiz,
        solitaire: openSolitaire,
        jokerz: openBalatro,
        trollproblem: openTrollProblem,
        trailz: openTrailz,
        tankz: openTankz,
        riftrumble: openRiftRumble,
        blastz: openBlastz,
        brawlz: openRiftRumble,
        waveshaper: openWaveShaper,
        harbormaster: openHarborMaster,
        harbor: openHarborMaster,
        battleship: openBattleship,
        okey: () => openClassic('okey'),
        kartz: () => openClassic('kartz'),
        tavla: () => openClassic('tavla'),
        lavatide: () => openClassic('lavatide'),
        popz: () => openClassic('popz'),
        goldclaw: () => openClassic('goldclaw'),
        pizzashift: () => openClassic('pizzashift'),
        learntoglide: () => openClassic('learntoglide'),
        blockroll: () => openClassic('blockroll'),
        deepdrill: () => openClassic('deepdrill'),
        freecell: () => openClassic('freecell'),
        spider: () => openClassic('spider'),
        hearts: () => openClassic('hearts'),
        slopez: () => openClassic('slopez'),
        splitz: () => openClassic('splitz'),
        bombz: () => openClassic('bombz'),
        lobz: () => openClassic('lobz'),
        arrowz: () => openClassic('arrowz'),
        scribblez: () => openClassic('scribblez'),
        chainz: () => openClassic('chainz'),
        bridge3d: () => openClassic('bridge3d'),
        becomeuser: openBecomeUser,
        wizardz: () => openWizardz(),
        wizardzbot: () => openWizardz('bot'),
        ageoftroll: () => openAgeOfTroll(),
        ageoftrollbot: () => openAgeOfTroll('bot'),
        dungeonz: () => openDungeonz(),
        dungeonzbot: () => openDungeonz('solo'),
        messenger: () => openMessenger98(),
        netplay: () => openNetplay(),
        defrag: openDefrag,
        documents: openDocuments,
        // downloads 98 — js/downloads.js, fetched the first time it is opened
        downloads: () => {
            const route = window.WEB ? WEB.pendingRoute() : null;
            LAZY.load('js/downloads.js').then(() => window.WEB ? WEB.withRoute(route, () => openDownloads()) : openDownloads(),
                () => showToast('downloads 98', 'could not load that bradar. check the cable?'));
        },
        devlog: openDevlog,
        find: openFindFiles,
        rss: () => window.open('feed.xml', '_blank', 'noopener'),
        jsonfeed: () => window.open('feed.json', '_blank', 'noopener'),
        favorites: () => { if (window.WEB) WEB.toggleFavouritesMenu(); },
        // the arcade — js/arcade.js
        tictactoe: openTicTacToe,
        rps: openRPS,
        hangman: openHangman,
        simon: openSimon,
        g2048: open2048,
        tetris: openTetris,
        breakout: openBreakout,
        whack: openWhack,
        // the toys and the old-web furniture — js/toys.js
        pet: openPet,
        neko: toggleNeko,
        blinkie: openBlinkieMaker,
        stamps: openStampShelf,
        awards: openAwards,
        directory: openDirectory,
        scandisk: openScanDisk,
        setup: openSetup,
        moreram: openMoreRam,
        virus: openVirusScan,
        netpassword: openNetworkPassword,
        soundboard: openSoundBoard,
        moon: openMoon,
        worldclock: openWorldClock,
        biorhythm: openBiorhythm,
        love: openLoveCalc,
        cowsay: openCowsay,
        dice: openDice,
        surprise: surpriseMe,
        rating: openRating,
        scroller: toggleStatusScroller,
        trail: toggleCursorTrail
    };
}

function closeStartMenu() {
    startMenuOpen = false;
    const menu = document.getElementById('start-menu');
    if (menu) { menu.classList.add('hidden'); menu.querySelectorAll('.start-sub.open').forEach(s => s.classList.remove('open')); }
}

function startMenuAction(action) {
    closeStartMenu();
    const actions = appActions();
    if (actions[action]) actions[action]();
    else showSection(action);
}

// start menu flyouts: hover on desktop, tap on touch
// long flyouts spill into columns, down to the taskbar
function fitFlyoutColumns(sub) {
    const fly = sub.querySelector('.start-flyout-columns'), item = fly && fly.querySelector('.start-item:not(.gf-hide)');
    if (!item) return;
    // search, favorites and recent (js/games-finder.js) come the first time it opens
    LAZY.load('js/games-finder.js').catch(() => { });
    const room = (document.getElementById('taskbar')?.getBoundingClientRect().top ?? innerHeight) - sub.getBoundingClientRect().top - 12;
    fly.style.setProperty('--flyout-rows', Math.max(6, Math.floor(room / (item.getBoundingClientRect().height || 28))));
}

function initStartFlyouts() {
    document.querySelectorAll('.start-sub').forEach(sub => {
        const btn = sub.querySelector('.has-sub');
        if (!btn) return;
        sub.addEventListener('mouseenter', () => fitFlyoutColumns(sub));
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const wasOpen = sub.classList.contains('open');
            document.querySelectorAll('.start-sub').forEach(s => s.classList.remove('open'));
            if (!wasOpen) { fitFlyoutColumns(sub); sub.classList.add('open'); playSound('click'); }
        });
    });
}


// ===== start > run... =====
function showRunDialog() {
    document.querySelectorAll('.retro-dialog-overlay').forEach(d => d.remove());
    const overlay = document.createElement('div');
    overlay.className = 'retro-dialog-overlay';
    const dialog = document.createElement('div');
    dialog.className = 'retro-dialog bevel-out';
    dialog.innerHTML = `
        <div class="retro-dialog-title">run<button class="retro-dialog-close bevel-out" onclick="this.closest('.retro-dialog-overlay').remove()">✕</button></div>
        <div class="retro-dialog-body">
            <p>type the name of a program, folder, or vibe, and windows will open it for you.</p>
            <input id="run-input" class="bevel-in run-input" placeholder="C:\\>" autocomplete="off" spellcheck="false">
            <p style="color:#666;font-size:10px;">try: troll, jokerz, sol, defrag, blog, find, mystify, pipes, snake, pong, calc, notepad, cmd, computer, 8ball, snow, disco, gravity, achievements, help</p>
        </div>
        <div class="retro-dialog-buttons">
            <button class="bevel-out retro-dialog-btn" onclick="execRunCommand()">ok</button>
            <button class="bevel-out retro-dialog-btn" onclick="this.closest('.retro-dialog-overlay').remove()">cancel</button>
        </div>`;
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    playSound('notify');
    const input = document.getElementById('run-input');
    input.focus();
    input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
            // prevent the browser's default Enter activation from "clicking"
            // whatever button gets focused by the dialog we open next
            e.preventDefault();
            execRunCommand();
        }
        if (e.key === 'Escape') overlay.remove();
    });
}

function execRunCommand() {
    const input = document.getElementById('run-input');
    const cmd = (input?.value || '').trim().toLowerCase().replace(/\.exe$/, '');
    document.querySelectorAll('.retro-dialog-overlay').forEach(d => d.remove());
    const commands = {
        ...appActions(),
        'home': () => showSection('home'),
        'about': () => showSection('home'),
        'work': () => showSection('github'),
        'projects': () => showSection('github'),
        'links': () => showSection('links'),
        'guestbook': () => showSection('guestbook'),
        'discord': copyDiscord,
        'minesweeper': openMinesweeper,
        'mines': openMinesweeper,
        'paint': openPaint,
        'mspaint': openPaint,
        'taskmgr': openTaskManager,
        'taskmanager': openTaskManager,
        'cmd': openTerminal,
        'command': openTerminal,
        'computer': openMyComputer,
        'bin': openRecycleBin,
        'trash': openRecycleBin,
        'wallpaper': openControlPanel,
        'theme': launchThemeMaker,
        'themes': launchThemeMaker,
        'skin': launchThemeMaker,
        'eq': openEqualizer,
        'scope': openOscilloscope,
        'achievements': openAchievements,
        'achv': openAchievements,
        'trophy': openTrophies,
        'trophies': openTrophies,
        'releases': () => startMenuAction('downloads'),
        'install': installSite,
        'ball': openMagic8Ball,
        '8ball': openMagic8Ball,
        'snow': toggleSnow,
        'disco': toggleDiscoFloor,
        'drunk': toggleDrunk,
        'flip': toggleUpsideDown,
        'pixel': togglePixelate,
        'rainbow': toggleRainbow,
        'invert': toggleInvert,
        'gravity': toggleGravity,
        'bubbles': toggleBubbles,
        'fireworks': toggleFireworks,
        'boom': toggleFireworks,
        'reset': resetAllModes,
        'party': togglePartyMode,
        'sparta': startSpartaRemix,
        'troll': () => { startTrollBouncing(); showToast('troll.exe', 'problem?'); },
        'bsod': triggerBSOD,
        'matrix': () => window.hax(),
        'hax': () => window.hax(),
        'play': () => playTrack(),
        'winamp': () => playTrack(),
        'shutdown': shutDown,
        'echoes': () => openEchoes(),
        'tide': () => openEchoes(),
        'rpg': () => openEchoes(),
        'leviathan': () => openEchoes(),
        'jokerz': openBalatro,
        'troll': openTrollProblem,
        'trollproblem': openTrollProblem,
        'orcs': openTrollProblem,
        'become': openBecomeUser,
        'becomeuser': openBecomeUser,
        'story': openBecomeUser,
        'ageoftroll': () => openAgeOfTroll(),
        'ageofwar': () => openAgeOfTroll(),
        'dungeonz': () => openDungeonz(),
        'trailz': openTrailz,
        'tankz': openTankz,
        'tanks': openTankz,
        'riftrumble': openRiftRumble,
        'brawlz': openRiftRumble,
        'tron': openTrailz,
        'blastz': openBlastz,
        'guns': openBlastz,
        'lightcycle': openTrailz,
        'lightcycles': openTrailz,
        'waveshaper': openWaveShaper,
        'dungeon': () => openDungeonz(),
        'raid': () => openDungeonz(),
        'wizardz': () => openWizardz(),
        'wizards': () => openWizardz(),
        'bot': () => openWizardz('bot'),
        '1vbot': () => openWizardz('bot'),
        'wizard': () => openWizardz(),
        'duel': () => openWizardz(),
        'magic': () => openWizardz(),
        'lobby': () => openNetplay(),
        'netplay': () => openNetplay(),
        'multiplayer': () => openNetplay(),
        'join': () => openNetplay(),
        'balatro': openBalatro,
        'poker': openBalatro,
        'sol': openSolitaire,
        'cards': openSolitaire,
        'klondike': openSolitaire,
        'defrag': openDefrag,
        'documents': openDocuments,
        'docs': openDocuments,
        'saves': openDocuments,
        'blog': openDevlog,
        'posts': openDevlog,
        'search': openFindFiles,
        'screensaver': () => startScreensaver(),
        'mystify': () => startScreensaver('mystify'),
        'starfield': () => startScreensaver('starfield'),
        'pipes': () => startScreensaver('pipes'),
        'flying': () => startScreensaver('flying'),
        'help': () => showRetroDialog({
            title: 'help.txt',
            lines: ['mrhakan 98 - digital soul v2.0', 'built with notepad and pure love.', 'secrets: konami code, click the counter 5x, press the maximize button, type party/troll/bsod anywhere.'],
            okLabel: 'nice'
        })
    };
    if (!cmd) return;
    if (commands[cmd]) {
        commands[cmd]();
    } else {
        playSound('error');
        showRetroDialog({
            title: 'error',
            lines: [`'${cmd}' is not recognized as an internal or external command, operable program or vibe.`],
            okLabel: 'my bad'
        });
    }
}

function shutDown() {
    playSound('navigate');
    const screen = document.createElement('div');
    screen.id = 'shutdown-screen';
    const msg = document.createElement('span');
    msg.innerHTML = "It's now safe to turn off<br>your computer.<br><br><small style='font-size:1rem;'>(click anywhere to turn it back on)</small>";
    screen.appendChild(msg);
    document.body.appendChild(screen);
    const wake = () => {
        screen.remove();
        document.removeEventListener('keydown', wake);
        playSound('startup');
    };
    setTimeout(() => {
        screen.addEventListener('click', wake);
        document.addEventListener('keydown', wake);
    }, 300);
}

function showToast(title, message) {
    document.querySelectorAll('.retro-toast').forEach(t => t.remove());
    const toast = document.createElement('div');
    toast.className = 'retro-toast';
    const titleEl = document.createElement('div');
    titleEl.className = 'toast-title';
    titleEl.textContent = title;
    titleEl.insertAdjacentHTML('afterbegin', icon('chat'));
    const msgEl = document.createElement('div');
    msgEl.textContent = message;
    toast.appendChild(titleEl);
    toast.appendChild(msgEl);
    document.body.appendChild(toast);
    playSound('balloon');
    FX.toastIn(toast);
    setTimeout(() => { toast.classList.add('fading'); FX.toastOut(toast); }, 3000);
    setTimeout(() => toast.remove(), 3500);
}

function applyTheme(track) {
    if (!track) return;
    eqColor = null;

    const root = document.documentElement;
    const body = document.body;
    const effectsContainer = document.getElementById('effects-container');


    if (track.theme) {
        root.style.setProperty('--primary-color', track.theme.primaryColor);
        root.style.setProperty('--accent-color', track.theme.accentColor);
    }

    // tint the space background towards the track color instead of painting the
    // whole page with it (raw #0000FF backgrounds made everything unreadable)
    body.classList.add('theme-transition');
    if (track.theme && track.theme.backgroundColor) {
        body.style.backgroundColor = track.theme.backgroundColor;
    } else if (track.theme && window.CSS && CSS.supports('background-color', 'color-mix(in srgb, red 50%, black)')) {
        body.style.backgroundColor = `color-mix(in srgb, ${track.theme.primaryColor} 30%, #0d0517)`;
    } else if (track.theme) {
        body.style.backgroundColor = '#1a0b2e';
    }

    document.title = `▶ ${track.artist} - ${track.title} | mrhakan's shithole`;


    effectsContainer.className = "absolute inset-0 z-1 pointer-events-none h-full w-full fixed overflow-hidden";
    effectsContainer.innerHTML = '';
    document.getElementById('main-window').classList.remove('effect-pulse');
    if (typeof trollInterval !== 'undefined') clearInterval(trollInterval);
    stopMatrixRain();

    if (window.MusicStage) {
        MusicStage.mount(effectsContainer, track);
    } else if (track.effect) {
        if (track.effect === 'matrix_digital_rain') {
            effectsContainer.classList.add('effect-matrix');
            startMatrixRain(effectsContainer);
        } else if (track.effect === 'falling_rain_dark') {
            effectsContainer.classList.add('effect-rain');
        } else if (track.effect === 'flashing_rainbow_strobe') {
            effectsContainer.classList.add('effect-strobe');
        } else if (track.effect === 'notepad_typing') {
            effectsContainer.classList.add('effect-notepad');
        } else if (track.effect === 'robotic_glitch_text') {
            effectsContainer.classList.add('effect-glitch');
        } else if (track.effect === 'comic_book_dots') {
            effectsContainer.classList.add('effect-comic');
        } else if (track.effect === 'screen_shake_pulse') {
            document.getElementById('main-window').classList.add('effect-pulse');
        } else if (track.effect === 'unregistered_hypercam_watermark') {
            const watermark = document.createElement('div');
            watermark.className = 'hypercam-watermark';
            watermark.textContent = 'Unregistered Hypercam 2';
            effectsContainer.appendChild(watermark);
        } else if (track.effect === 'troll_bouncing') {
            startTrollBouncing();
        }
    }


    const marqueeText = document.querySelector('.animate-marquee span');
    if (marqueeText) {
        // reuse the meme loadTrack() already rolled for this play so both
        // ticker boxes read the same line instead of two random ones
        const meme = track._currentMeme || pickTrackMeme(track);
        marqueeText.textContent = `::: NOW PLAYING: ${track.artist} - ${track.title} ::: ${meme} :::`;
        marqueeText.style.color = track.theme ? track.theme.accentColor : '#0df259';
    }
}

let matrixRAF = null;
let matrixResizeHandler = null;
function startMatrixRain(container) {
    stopMatrixRain();
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const fontSize = 16;
    let drops = [];
    const resize = () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        const cols = Math.floor(canvas.width / fontSize);
        drops = Array.from({ length: cols }, () => Math.floor(Math.random() * canvas.height / fontSize));
    };
    resize();
    matrixResizeHandler = resize;
    window.addEventListener('resize', resize);
    const chars = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ01010101';
    let last = 0;
    const draw = (t) => {
        matrixRAF = requestAnimationFrame(draw);
        if (t - last < 50) return;
        last = t;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = `${fontSize}px monospace`;
        for (let i = 0; i < drops.length; i++) {
            const ch = chars[Math.floor(Math.random() * chars.length)];
            ctx.fillStyle = Math.random() > 0.975 ? '#ccffcc' : '#00FF41';
            ctx.fillText(ch, i * fontSize, drops[i] * fontSize);
            if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) drops[i] = 0;
            drops[i]++;
        }
    };
    matrixRAF = requestAnimationFrame(draw);
}

function stopMatrixRain() {
    if (matrixRAF) {
        cancelAnimationFrame(matrixRAF);
        matrixRAF = null;
    }
    if (matrixResizeHandler) {
        window.removeEventListener('resize', matrixResizeHandler);
        matrixResizeHandler = null;
    }
}

let trollInterval;
function startTrollBouncing() {
    const container = document.getElementById('effects-container');
    const images = ['src/troll/troll1.gif', 'src/troll/troll2.gif', 'src/troll/troll3.gif'];
    const trolls = [];


    for (let i = 0; i < 10; i++) {
        const img = document.createElement('img');
        img.src = images[Math.floor(Math.random() * images.length)];
        img.style.position = 'absolute';
        img.style.width = '100px';
        img.style.userSelect = 'none';

        const troll = {
            element: img,
            x: Math.random() * (window.innerWidth - 100),
            y: Math.random() * (window.innerHeight - 100),
            dx: (Math.random() - 0.5) * 10,
            dy: (Math.random() - 0.5) * 10
        };

        container.appendChild(img);
        trolls.push(troll);
    }

    if (trollInterval) clearInterval(trollInterval);

    trollInterval = setInterval(() => {
        trolls.forEach(troll => {
            troll.x += troll.dx;
            troll.y += troll.dy;

            if (troll.x <= 0 || troll.x + 100 >= window.innerWidth) troll.dx *= -1;
            if (troll.y <= 0 || troll.y + 100 >= window.innerHeight) troll.dy *= -1;

            troll.element.style.left = `${troll.x}px`;
            troll.element.style.top = `${troll.y}px`;
        });
    }, 20);
}

// The visualiser needs the track's samples, and the only way to get them is
// createMediaElementSource. That call is a one-way door: the moment it is
// made, the <audio> element stops going to the speakers by itself and its
// output belongs to the web audio graph instead. If the AudioContext is not
// actually running when that happens the graph goes nowhere — and a phone
// creates its context suspended, because of autoplay policy, and the play
// event is not reliably inside the gesture that started it.
//
// The result was a track playing with the clock ticking, the progress bar
// filling, the playlist row lit up, and no sound at all. Nothing in the
// player looked broken because nothing in the player was.
//
// So the door is only opened once the context is genuinely running. Until
// then the element keeps its own straight line to the speakers, and the
// music being audible matters more than the bars moving.
function resumeAudioContext() {
    if (!audioContext) return Promise.resolve(false);
    if (audioContext.state === 'running') return Promise.resolve(true);
    return Promise.resolve(audioContext.resume())
        .then(() => audioContext.state === 'running', () => false);
}

function initAudioVisualizer() {
    const audio = document.getElementById('audio-player');
    if (!audio) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;                       // no graph here, but the music still plays
    if (!audioContext) audioContext = new Ctx();
    if (audioContext.state !== 'running') {
        // wake it if we are allowed to, and only wire anything up if that worked
        resumeAudioContext().then(awake => { if (awake) initAudioVisualizer(); });
        return;
    }
    if (mediaSource) return;                // the door only opens once
    try {
        mediaSource = audioContext.createMediaElementSource(audio);
    } catch (e) {
        return;                             // already routed: leave the sound where it is
    }
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    mediaSource.connect(analyser);
    analyser.connect(audioContext.destination);
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    startVisualizer();
}

// A suspended context can only be woken from inside a real user gesture, so
// every tap on the page is an opportunity to try. If the graph is already
// built and the context went to sleep behind it — a phone locking, a tab
// backgrounded — this is also what brings the sound back mid-track.
['pointerdown', 'keydown', 'touchend'].forEach(ev => {
    document.addEventListener(ev, () => {
        if (!audioContext) return;
        resumeAudioContext().then(awake => { if (awake && !mediaSource) initAudioVisualizer(); });
    }, { passive: true });
});


function initDraggable() {
    const windows = [
        { window: 'main-window', header: 'draggable-header' },
        { window: 'winamp-window', header: 'winamp-header' },
        { window: 'shoutbox-window', header: 'shoutbox-header' }
    ];
    let highestZ = 100;
    windows.forEach(({ window: winId, header: headerId }) => {
        const win = document.getElementById(winId);
        const header = document.getElementById(headerId);
        if (!win || !header) return;
        let isDragging = false;
        let offsetX, offsetY;
        header.addEventListener('mousedown', (e) => {
            // clicking title-bar buttons (✕, □) must not start a drag
            if (e.target.closest('button') || document.body.classList.contains('concert-mode')) return;
            const rect = win.getBoundingClientRect();
            isDragging = true;
            offsetX = e.clientX - rect.left;
            offsetY = e.clientY - rect.top;
            win.classList.add('dragging');
            win.style.position = 'fixed';
            win.style.left = `${rect.left}px`;
            win.style.top = `${rect.top}px`;
            highestZ++;
            win.style.zIndex = highestZ;
        });
        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            win.style.left = `${e.clientX - offsetX}px`;
            win.style.top = `${e.clientY - offsetY}px`;
        });
        const endDrag = () => {
            isDragging = false;
            win.classList.remove('dragging');
        };
        document.addEventListener('mouseup', endDrag);
        window.addEventListener('blur', endDrag);
        win.addEventListener('mousedown', () => {
            highestZ++;
            win.style.zIndex = highestZ;
        });
    });
}
const konamiCode = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let konamiIndex = 0;
function initKonamiCode() {
    document.addEventListener('keydown', (e) => {
        if (e.key === konamiCode[konamiIndex]) {
            konamiIndex++;
            if (konamiIndex === konamiCode.length) {
                triggerEasterEgg();
                konamiIndex = 0;
            }
        } else {
            konamiIndex = 0;
        }
    });
}
function triggerEasterEgg() {
    const egg = document.createElement('div');
    egg.style.cssText = 'position:fixed;inset:0;background:black;z-index:9999;display:flex;align-items:center;justify-content:center;flex-direction:column;';
    egg.innerHTML = `
        <img src="src/troll/troll1.gif" style="max-width:200px;" alt="troll">
        <h1 class="rainbow-text" style="font-family:'Comic Sans MS',cursive;font-size:3rem;margin-top:20px;">YOU FOUND THE SECRET!</h1>
        <p style="color:white;font-family:monospace;">30 lives granted. caramelldansen initiated.</p>
        <p style="color:#666;font-family:monospace;font-size:12px;margin-top:8px;">press any key to return...</p>
    `;
    document.body.appendChild(egg);
    // konami reward: blast caramelldansen + troll invasion
    if (tracks.length > 2) {
        currentTrackIndex = 2;
        loadTrack(2);
        playTrack();
    }
    startTrollBouncing();
    if (typeof unlockAchievement === 'function') unlockAchievement('konami');
    const removeEgg = () => {
        egg.remove();
        document.removeEventListener('keydown', removeEgg);
    };
    setTimeout(() => document.addEventListener('keydown', removeEgg), 500);
}

// ===== more hidden stuff =====
function triggerBSOD() {
    if (document.getElementById('bsod-screen')) return;
    if (typeof unlockAchievement === 'function') unlockAchievement('bsod');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    playSound('error');
    const bsod = document.createElement('div');
    bsod.id = 'bsod-screen';
    bsod.innerHTML = `
        <div class="bsod-inner">
            <p class="bsod-title">&nbsp;mrhakan&nbsp;</p>
            <p><br>A fatal exception 0E has occurred at 0028:C0011E36 in VXD VIBES(01) +
            00010E36. The current application will be terminated.</p>
            <p><br>*&nbsp; Press any key to terminate the current vibe.</p>
            <p>*&nbsp; Press CTRL+ALT+DEL again to restart your shithole. You will
            lose any unsaved swag in all applications.</p>
            <p><br><br><span class="bsod-center">Press any key to continue _</span></p>
        </div>
    `;
    document.body.appendChild(bsod);
    const dismiss = () => {
        bsod.remove();
        document.removeEventListener('keydown', dismiss);
        playSound('startup');
    };
    setTimeout(() => {
        bsod.addEventListener('click', dismiss);
        document.addEventListener('keydown', dismiss);
    }, 300);
}

let partyMode = false;
function togglePartyMode() {
    partyMode = !partyMode;
    document.body.classList.toggle('party-mode', partyMode);
    if (partyMode) {
        showToast('party.exe', 'PARTY MODE ACTIVATED!! type "party" again to chill');
        if (typeof unlockAchievement === 'function') unlockAchievement('party');
        if (typeof launchConfetti === 'function') launchConfetti(60);
        playSound('notify');
    } else {
        showToast('party.exe', 'party over. back to work bradar');
    }
}

// secret words: type them anywhere (outside inputs) — party / troll / bsod
const secretWords = { 'party': togglePartyMode, 'troll': () => { startTrollBouncing(); showToast('troll.exe', 'problem?'); }, 'bsod': triggerBSOD };
let typedBuffer = '';
document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length !== 1) return;
    typedBuffer = (typedBuffer + e.key.toLowerCase()).slice(-10);
    for (const word of Object.keys(secretWords)) {
        if (typedBuffer.endsWith(word)) {
            typedBuffer = '';
            secretWords[word]();
            break;
        }
    }
});

// clicking the visitor counter 5 times = h4x0r mode
// the real count is a third-party badge image, so the egg hides it and spins
// the LED display in its place, then puts the badge back
let counterClicks = 0;
function initCounterEgg() {
    const box = document.getElementById('visitor-box');
    const badge = document.getElementById('visitor-badge');
    const led = document.getElementById('visitor-count');
    if (!box || !led) return;
    box.style.cursor = 'pointer';
    box.addEventListener('click', () => {
        counterClicks++;
        if (counterClicks < 5) return;
        counterClicks = 0;
        playSound('error');
        const badgeWasShowing = badge && !badge.classList.contains('hidden');
        const original = led.textContent;
        if (badge) badge.classList.add('hidden');
        led.classList.remove('hidden');
        let spins = 0;
        const spin = setInterval(() => {
            led.textContent = String(Math.floor(Math.random() * 999999)).padStart(6, '0');
            if (++spins > 20) {
                clearInterval(spin);
                led.textContent = '999999';
                showToast('h4x0r.exe', 'counter overclocked!! the feds are on their way');
                setTimeout(() => {
                    led.textContent = original;
                    if (badgeWasShowing) { led.classList.add('hidden'); badge.classList.remove('hidden'); }
                }, 5000);
            }
        }, 50);
    });
}

// console egg for the devtools crowd
console.log(`%c
  ███╗   ███╗██████╗ ██╗  ██╗ █████╗ ██╗  ██╗ █████╗ ███╗   ██╗
  ████╗ ████║██╔══██╗██║  ██║██╔══██╗██║ ██╔╝██╔══██╗████╗  ██║
  ██╔████╔██║██████╔╝███████║███████║█████╔╝ ███████║██╔██╗ ██║
  ██║╚██╔╝██║██╔══██╗██╔══██║██╔══██║██╔═██╗ ██╔══██║██║╚██╗██║
  ██║ ╚═╝ ██║██║  ██║██║  ██║██║  ██║██║  ██╗██║  ██║██║ ╚████║
  ╚═╝     ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═══╝
`, 'color:#0df259;font-family:monospace;');
console.log('%cyo bradar, poking around? try window.hax() — or type "party", "troll" or "bsod" on the page. konami code works too.', 'color:#ff00ff;font-size:14px;');
window.hax = function () {
    const container = document.getElementById('effects-container');
    if (!container) return 'no effects container, no hax';
    startMatrixRain(container);
    showToast('hax.exe', 'wake up, neo...');
    setTimeout(stopMatrixRain, 10000);
    return 'ACCESS GRANTED';
};
function createSparkle(e) {
    if (Math.random() > 0.5) return;
    // trails follow the cursor whether you asked for them or not, which
    // makes them exactly the kind of motion the reduced-motion setting
    // is about. the sparkles tickbox in display properties is separate
    // and still wins on its own.
    if (!FX.on()) return;
    // not a div: the embedded guestbook styles `body > div:last-of-type`, and a
    // sparkle in body would take that over for the second it is alive
    const sparkle = document.createElement('i');
    sparkle.classList.add('sparkle');
    sparkle.style.left = `${e.pageX}px`;
    sparkle.style.top = `${e.pageY}px`;
    const colors = ['#fff', '#0df259', '#ff00ff', '#ffff00'];
    sparkle.style.background = colors[Math.floor(Math.random() * colors.length)];
    sparkle.style.boxShadow = `0 0 4px ${sparkle.style.background}`;
    document.body.appendChild(sparkle);
    setTimeout(() => {
        sparkle.remove();
    }, 1000);
}
function playTrack() {
    const audio = document.getElementById('audio-player');
    const text = document.getElementById('winamp-text');
    if (!audio.src || audio.src === window.location.href) {
        loadTrack(currentTrackIndex);
    }
    return audio.play().then(() => {
        isPlaying = true;
        text.classList.add('animate-marquee');
        return true;
    }).catch(e => {
        // somebody stopped it or changed the song before it got going, which is fine
        if (e.name === 'AbortError') return false;
        console.error("Playback failed (likely autoplay policy)", e);
        text.textContent = "*** click play to start ***";
        return false;
    });
}
function pauseTrack() {
    const audio = document.getElementById('audio-player');
    const text = document.getElementById('winamp-text');
    audio.pause();
    isPlaying = false;
    text.classList.remove('animate-marquee');
}
function stopTrack() {
    const audio = document.getElementById('audio-player');
    const text = document.getElementById('winamp-text');
    audio.pause();
    audio.currentTime = 0;
    isPlaying = false;
    text.classList.remove('animate-marquee');
    updateProgressBar();
}
let shuffleOn = false;
let repeatOn = false;

// A window can ask winamp to keep one song going for as long as it is open.
// Age of Troll does. It is the real player doing the real thing, so the display,
// the seek bar, the visualizer and concert mode all carry on working, and the
// visitor still owns it: pause stays paused, and picking another song or turning
// repeat off ends the arrangement, and that song is left alone afterwards.
let heldTrack = null;
function holdTrack(filename) {
    heldTrack = { filename, started: false };
    const hold = heldTrack;
    startHeldTrack();
    return () => {
        if (heldTrack !== hold) return;
        dropHeldTrack();
        if (hold.started) stopTrack();
    };
}
function startHeldTrack() {
    const hold = heldTrack;
    if (!hold || hold.started || !soundEnabled) return;
    // not here yet means music.json is on its way, and it calls this when it lands
    const index = tracks.findIndex(t => t.filename === hold.filename);
    if (index < 0) return;
    // opened from a link, nobody has touched the page and the browser would only refuse
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) { startHeldTrackOnGesture(); return; }
    const audio = document.getElementById('audio-player');
    hold.started = true;
    audio.loop = true;
    paintRepeat(true);
    // it might already be the song on, and then it should not jump back to the start
    if (index !== currentTrackIndex || audio.paused) {
        currentTrackIndex = index;
        loadTrack(index);
        playTrack().then(played => {
            // some phones want the tap itself, and this comes after a download
            if (played || heldTrack !== hold) return;
            hold.started = false;
            startHeldTrackOnGesture();
        });
    }
}
let waitingForGesture = false;
function startHeldTrackOnGesture() {
    if (waitingForGesture) return;
    waitingForGesture = true;
    const kinds = ['pointerdown', 'pointerup', 'keydown'];
    const go = () => {
        // a finger going down does not count as a gesture yet, and its lifting does
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
        kinds.forEach(k => document.removeEventListener(k, go, true));
        waitingForGesture = false;
        startHeldTrack();
    };
    kinds.forEach(k => document.addEventListener(k, go, true));
}
function dropHeldTrack() {
    heldTrack = null;
    document.getElementById('audio-player').loop = false;
    paintRepeat(repeatOn);
}
function paintRepeat(on) {
    const btn = document.getElementById('winamp-repeat');
    if (btn) btn.classList.toggle('winamp-toggle-on', on);
}
function nextTrack() {
    if (!tracks.length) return;
    // called on 'ended' too: honor repeat-one, then shuffle, then sequential
    if (repeatOn) {
        loadTrack(currentTrackIndex);
        playTrack();
        return;
    }
    if (shuffleOn && tracks.length > 1) {
        let next;
        do { next = Math.floor(Math.random() * tracks.length); } while (next === currentTrackIndex);
        currentTrackIndex = next;
    } else {
        currentTrackIndex = (currentTrackIndex + 1) % tracks.length;
    }
    loadTrack(currentTrackIndex);
    playTrack();
}
function toggleShuffle() {
    shuffleOn = !shuffleOn;
    const btn = document.getElementById('winamp-shuffle');
    if (btn) btn.classList.toggle('winamp-toggle-on', shuffleOn);
    showToast('winamp', shuffleOn ? 'shuffle on' : 'shuffle off');
}
function toggleRepeat() {
    // a held song has the button lit, so a click on it is a click to turn it off
    if (heldTrack && heldTrack.started) { dropHeldTrack(); repeatOn = true; }
    repeatOn = !repeatOn;
    paintRepeat(repeatOn);
    showToast('winamp', repeatOn ? 'repeat one on' : 'repeat off');
}
function prevTrack() {
    currentTrackIndex = (currentTrackIndex - 1 + tracks.length) % tracks.length;
    loadTrack(currentTrackIndex);
    playTrack();
}
function initPlaylist() {
    const list = document.getElementById('winamp-playlist');
    if (!list) return;
    list.innerHTML = '';

    tracks.forEach((track, index) => {
        const item = document.createElement('div');
        item.className = 'cursor-pointer hover:bg-[#000080] hover:text-white px-1 whitespace-nowrap overflow-hidden text-ellipsis';
        item.textContent = `${index + 1}. ${track.artist} - ${track.title}`;

        if (index === currentTrackIndex) {
            item.classList.add('bg-[#000080]', 'text-white');
        }

        item.onclick = () => {
            currentTrackIndex = index;
            loadTrack(index);
            playTrack();
        };

        list.appendChild(item);
    });
}

// one random meme line per track, per load — not lyrics, just original
// commentary on where the song sits in internet culture. re-rolled every
// time the track is (re)loaded, and shared between the winamp ticker and
// the top marquee so both boxes agree for the length of that play.
function pickTrackMeme(track) {
    if (!track || !Array.isArray(track.memes) || !track.memes.length) return '';
    track._currentMeme = track.memes[Math.floor(Math.random() * track.memes.length)];
    return track._currentMeme;
}

function loadTrack(index) {
    const audio = document.getElementById('audio-player');
    if (heldTrack && tracks[index].filename !== heldTrack.filename) dropHeldTrack();
    const text = document.getElementById('winamp-text');

    const src = tracks[index].filename ? `src/music/${tracks[index].filename}` : tracks[index].url;

    audio.src = src;
    audio.load();

    const title = tracks[index].title || "Unknown Track";
    const artist = tracks[index].artist || "Unknown Artist";
    const meme = pickTrackMeme(tracks[index]);
    text.textContent = meme
        ? `*** ${artist} - ${title} *** (kbps: 128) *** ${meme} ***`
        : `*** ${artist} - ${title} *** (kbps: 128) ***`;


    const list = document.getElementById('winamp-playlist');
    Array.from(list.children).forEach((child, i) => {
        if (i === index) {
            child.classList.add('bg-[#000080]', 'text-white');
        } else {
            child.classList.remove('bg-[#000080]', 'text-white');
        }
    });

    applyTheme(tracks[index]);
    if (typeof noteTrackPlayed === 'function') noteTrackPlayed(index);
}

let cachedEqBars = null;
let eqColor = null;
let visualizerFrame = 0;

function startVisualizer() {
    if (analyser && !visualizerFrame) visualizerFrame = requestAnimationFrame(updateVisualizer);
}

function updateVisualizer() {
    visualizerFrame = 0;
    if (!analyser) return;
    if (!cachedEqBars) cachedEqBars = document.querySelectorAll('.eq-bar');

    // The graph stays built once it exists, but a stopped track has nothing to
    // draw. Starting again is the audio element's 'play' event.
    if (document.getElementById('audio-player').paused) {
        cachedEqBars.forEach(bar => { bar.style.height = '10%'; });
        return;
    }
    analyser.getByteFrequencyData(dataArray);

    // reading this forces a style recalculation, so once per track, not per frame
    if (!eqColor) {
        eqColor = (getComputedStyle(document.documentElement).getPropertyValue('--stage-accent') || '#0df259').trim();
        cachedEqBars.forEach(bar => { bar.style.backgroundColor = eqColor; });
    }
    const moving = !window.FX || FX.on();
    cachedEqBars.forEach((bar, i) => {
        const value = dataArray[Math.floor(i * dataArray.length / cachedEqBars.length)] || 0;
        bar.style.height = `${moving ? Math.max(10, (value / 255) * 100) : 10}%`;
    });

    // Keep beat lighting inside the stage. Filtering the whole body made text
    // flash and turned fixed windows into descendants of a filter container.
    if (window.MusicStage) MusicStage.audioFrame(dataArray);

    visualizerFrame = requestAnimationFrame(updateVisualizer);
}
function updateProgressBar() {
    const audio = document.getElementById('audio-player');
    const progress = document.getElementById('winamp-progress');
    const timeDisplay = document.getElementById('winamp-time');
    if (audio.duration) {
        const percent = (audio.currentTime / audio.duration) * 100;
        progress.style.width = `${percent}%`;
        const minutes = Math.floor(audio.currentTime / 60);
        const seconds = Math.floor(audio.currentTime % 60).toString().padStart(2, '0');
        timeDisplay.textContent = `${minutes.toString().padStart(2, '0')}:${seconds}`;
    }
}
const win98Sounds = {
    navigate: 'src/windowsxpstartup_201910/Windows Navigation Start.mp3',
    click: 'src/windowsxpstartup_201910/Windows XP Menu Command.mp3',
    startup: 'src/windowsxpstartup_201910/Windows XP Startup.mp3',
    error: 'src/windowsxpstartup_201910/Windows XP Error.mp3',
    ding: 'src/windowsxpstartup_201910/Windows XP Ding.mp3',
    notify: 'src/windowsxpstartup_201910/Windows XP Notify.mp3',
    balloon: 'src/windowsxpstartup_201910/Windows XP Balloon.mp3'
};
function readDesktopPreference(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
}
function saveDesktopPreference(key, value) {
    try { localStorage.setItem(key, value); } catch (_) { }
}
let soundEnabled = readDesktopPreference('sound-enabled') !== 'false';
function playSound(type) {
    if (!soundEnabled) return;
    // Until the visitor touches the page the browser refuses to play anything,
    // but only after downloading it. The welcome popup alone was two mp3s a visit.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const audio = new Audio(win98Sounds[type] || win98Sounds.ding);
    audio.volume = 0.3;
    audio.play().catch(() => { });
}
function toggleSound() {
    soundEnabled = !soundEnabled;
    saveDesktopPreference('sound-enabled', soundEnabled);
    updateSoundUI();
    if (soundEnabled) playSound('ding');
    // the button means quiet, and a song nobody chose should listen to it
    if (heldTrack) {
        if (!soundEnabled && heldTrack.started) { pauseTrack(); heldTrack.started = false; }
        startHeldTrack();
    }
}
function updateSoundUI() {
    const btn = document.getElementById('sound-toggle');
    if (btn) btn.textContent = soundEnabled ? '[sound: on]' : '[sound: off]';
    const tray = document.getElementById('tray-sound');
    if (tray) tray.textContent = soundEnabled ? 'volume_up' : 'volume_off';
}
// Sections that start hidden fetch their data and build their grids the first
// time they open. The repo cards and the playground catalog were most of the
// nodes on the page, for two tabs a visit might never click.
const sectionLoaders = {
    github: () => { fetchManualProjects(); fetchGitHubRepos(); },
    playground: () => fetchPlaygroundCatalog()
};
function showSection(sectionId) {
    if (sectionLoaders[sectionId]) {
        sectionLoaders[sectionId]();
        delete sectionLoaders[sectionId];
    }
    if (sectionId === 'home') {
        playSound('click');
    } else {
        playSound('navigate');
    }
    document.getElementById('section-home').classList.add('hidden');
    document.getElementById('section-github').classList.add('hidden');
    const playgroundSection = document.getElementById('section-playground');
    if (playgroundSection) playgroundSection.classList.add('hidden');
    const linksSection = document.getElementById('section-links');
    if (linksSection) linksSection.classList.add('hidden');
    const guestbookSection = document.getElementById('section-guestbook');
    if (guestbookSection) guestbookSection.classList.add('hidden');
    document.getElementById(`section-${sectionId}`).classList.remove('hidden');
    const title = document.getElementById('window-title');
    if (sectionId === 'home') title.textContent = "about me.html - microsoft internet explorer";
    if (sectionId === 'github') title.textContent = "my projects - github explorer";
    if (sectionId === 'playground') title.textContent = "games & apps - daily drops";
    if (sectionId === 'links') title.textContent = "cool links - netscape navigator";
    if (sectionId === 'guestbook') {
        title.textContent = "guestbook.exe - sign my guestbook!";
        loadGuestbook();
    }
}
function hideSection(type) {
    if (type === 'all') {
        showSection('home');
    }
}
function handleTab(type) {
    switch (type) {
        case 'file':
            showRetroDialog({
                title: 'file',
                lines: ['what do you want to do bradar?'],
                okLabel: 'go home', cancelLabel: 'print (lol)',
                onOk: () => showSection('home')
            });
            break;
        case 'edit':
            openPaint();
            break;
        case 'view':
            togglePartyMode();
            break;
        case 'favorites':
            // this used to claim it had bookmarked the site and do nothing.
            // A bookmark is a url, and since js/web.js there are urls.
            if (window.WEB) { WEB.toggleFavouritesMenu(); playSound('click'); }
            else showToast('favorites', 'favorites need js/web.js, which did not load');
            break;
        case 'tools':
            openTaskManager();
            break;
        case 'help':
            showRetroDialog({
                title: 'about digital soul',
                lines: ['mrhakan 98 - digital soul v2.0', 'created by: mrhakan', 'built with: notepad + pure love', 'secrets everywhere. go find them.'],
                okLabel: 'cool'
            });
            break;
    }
}
const langColors = {
    'JavaScript': '#f1e05a', 'TypeScript': '#3178c6', 'Java': '#b07219', 'Python': '#3572A5',
    'C#': '#178600', 'HTML': '#e34c26', 'CSS': '#563d7c', 'Kotlin': '#A97BFF', 'GLSL': '#5686a5',
    'AutoHotkey': '#6594b9', 'Shell': '#89e051', 'C++': '#f34b7d', 'C': '#555555', 'Go': '#00ADD8', 'Rust': '#dea584'
};
let allRepos = [];

function relativeTime(dateStr) {
    if (!dateStr) return '';
    const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
    if (days < 1) return 'updated today';
    if (days === 1) return 'updated yesterday';
    if (days < 30) return `updated ${days}d ago`;
    if (days < 365) return `updated ${Math.floor(days / 30)}mo ago`;
    return `updated ${Math.floor(days / 365)}y ago`;
}

function repoPagesUrl(repo) {
    // project sites live under the user site's domain: mrhakan.github.io/<repo>/
    if (!repo.has_pages || repo.name.toLowerCase() === 'mrhakan.github.io') return null;
    return `https://mrhakan.github.io/${repo.name}/`;
}

// A snapshot of the GitHub side of the site, refreshed once a day by
// .github/workflows/github-data.yml and committed. The anonymous API is
// sixty requests an hour per IP, which is a budget shared by everyone
// behind one address — this file is the same data, cached, and it is
// still there when the connection is not. Both readers share one fetch.
let ghSnapshot = null;
function githubSnapshot() {
    if (!ghSnapshot) {
        ghSnapshot = fetch('data/github.json', { cache: 'no-cache' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => (d && d.user && Array.isArray(d.repos) ? d : null))
            .catch(() => null);
    }
    return ghSnapshot;
}

async function fetchGitHubRepos() {
    const container = document.getElementById('github-repos');
    if (!container) return;
    try {
        const snap = await githubSnapshot();
        let repos = snap && snap.repos;
        if (!repos) {
            // no snapshot yet: go and ask, and take the rate limit as it comes
            const res = await fetch('https://api.github.com/users/mrhakan/repos?sort=updated&per_page=100');
            repos = await res.json();
            if (!Array.isArray(repos)) throw new Error((repos && repos.message) || 'unexpected response');
        }
        allRepos = repos.filter(r => !r.fork);
        renderRepos();
    } catch (e) {
        container.innerHTML = '<div class="text-red-500 font-pixel">error loading git objects... (github api rate limit? try again later)</div>';
    }
}

function renderRepos() {
    const container = document.getElementById('github-repos');
    if (!container || !allRepos.length) return;
    const sortBy = document.getElementById('repo-sort')?.value || 'updated';
    const liveOnly = document.getElementById('repo-live-only')?.checked || false;

    let repos = [...allRepos];
    if (liveOnly) repos = repos.filter(r => repoPagesUrl(r));
    if (sortBy === 'stars') repos.sort((a, b) => b.stargazers_count - a.stargazers_count);
    else if (sortBy === 'name') repos.sort((a, b) => a.name.localeCompare(b.name));
    else repos.sort((a, b) => new Date(b.pushed_at || b.updated_at) - new Date(a.pushed_at || a.updated_at));

    const countEl = document.getElementById('repo-count');
    if (countEl) countEl.textContent = `${repos.length} object(s)`;

    if (!repos.length) {
        container.innerHTML = '<div class="text-center w-full py-8 text-xs font-pixel text-gray-500">nothing here bradar</div>';
        return;
    }

    container.innerHTML = repos.map(repo => {
        const live = repoPagesUrl(repo);
        const langColor = langColors[repo.language] || '#8b949e';
        return `
            <div class="bg-white border-2 border-black p-2 shadow-[2px_2px_0_rgba(0,0,0,0.5)] hover:bg-[#f0f0f0] flex flex-col">
                <div class="flex items-start justify-between gap-2 mb-1">
                    <a href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener"
                       class="font-bold text-blue-800 underline font-header text-sm break-all">${escapeHtml(repo.name)}</a>
                    ${live ? '<span class="live-badge font-pixel text-[9px] flex-shrink-0"><span class="blink-live">●</span> LIVE</span>' : ''}
                </div>
                <div class="text-[10px] min-h-8 overflow-hidden text-black font-body mb-2 flex-1">${escapeHtml(repo.description || 'no description available.')}</div>
                <div class="flex flex-wrap items-center gap-2 text-[10px] font-pixel text-gray-600">
                    <span>★ ${repo.stargazers_count}</span>
                    <span>⑂ ${repo.forks_count}</span>
                    <span class="flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-full" style="background:${langColor}"></span>${escapeHtml(repo.language || 'txt')}</span>
                    <span class="ml-auto text-gray-400">${relativeTime(repo.pushed_at || repo.updated_at)}</span>
                </div>
                ${live ? `
                <div class="flex gap-2 mt-2 pt-2 border-t border-dashed border-gray-300">
                    <button onclick="openIEWindow('${escapeHtml(live)}', '${escapeHtml(repo.name)}')"
                        class="bevel-out bg-retro-gray px-3 py-[2px] text-black font-header text-xs font-bold active:translate-y-[1px]">&#9654; run</button>
                    <a href="${escapeHtml(live)}" target="_blank" rel="noopener"
                        class="bevel-out bg-retro-gray px-3 py-[2px] text-black font-header text-xs font-bold active:translate-y-[1px]">open in new tab</a>
                </div>` : ''}
            </div>
        `;
    }).join('');
}

// ===== in-site retro internet explorer windows =====
let ieWindowCount = 0;
let ieHighestZ = 200;
function openIEWindow(url, title) {
    playSound('navigate');
    ieWindowCount++;
    const id = `ie-win-${ieWindowCount}`;
    const win = document.createElement('div');
    win.className = 'ie-window bevel-out';
    win.id = id;
    const isMobile = viewportWidth() < 768;
    win.style.left = isMobile ? '2vw' : `${60 + (ieWindowCount * 35) % 220}px`;
    win.style.top = isMobile ? '60px' : `${70 + (ieWindowCount * 30) % 160}px`;
    win.style.zIndex = ++ieHighestZ;

    const header = document.createElement('div');
    header.className = 'ie-window-header';
    header.innerHTML = `
        <img src="src/emoj/Cursed Pack 1-emojigg-pack/7161-joe-cool.png" class="w-4 h-4" alt="">
        <span class="ie-window-title">${escapeHtml(title)} - microsoft internet explorer</span>`;
    const btns = document.createElement('div');
    // the tailwind classes are the nice version; app-window-btns is the
    // floor under them, for a tailwind.css that has not arrived yet
    btns.className = 'app-window-btns flex gap-[2px] ml-auto flex-shrink-0';
    const minBtn = document.createElement('button');
    minBtn.className = 'ie-titlebar-btn bevel-out';
    minBtn.textContent = '_';
    minBtn.title = 'minimize';
    minBtn.onclick = () => toggleIEWindow(id);
    const closeBtn = document.createElement('button');
    closeBtn.className = 'ie-titlebar-btn bevel-out';
    closeBtn.textContent = '\u2715';
    closeBtn.title = 'close';
    closeBtn.onclick = () => closeIEWindow(id);
    btns.appendChild(minBtn);
    btns.appendChild(closeBtn);
    header.appendChild(btns);

    const addressBar = document.createElement('div');
    addressBar.className = 'ie-address-bar';
    addressBar.innerHTML = `<span class="font-header text-xs text-black flex-shrink-0">address:</span>
        <input class="ie-address-input bevel-in" value="${escapeHtml(url)}" readonly>
        <a href="${escapeHtml(url)}" target="_blank" rel="noopener" title="open in real browser"
           class="bevel-out bg-retro-gray px-2 text-black font-header text-xs flex-shrink-0">go</a>`;

    const frameWrap = document.createElement('div');
    frameWrap.className = 'ie-frame-wrap bevel-in';
    const iframe = document.createElement('iframe');
    iframe.src = url;
    iframe.className = 'ie-frame';
    iframe.setAttribute('loading', 'lazy');
    frameWrap.appendChild(iframe);

    const statusBar = document.createElement('div');
    statusBar.className = 'ie-status-bar bevel-in';
    statusBar.textContent = `loading ${title}...`;
    iframe.addEventListener('load', () => { statusBar.textContent = 'done'; });

    win.appendChild(header);
    win.appendChild(addressBar);
    win.appendChild(frameWrap);
    win.appendChild(statusBar);
    document.body.appendChild(win);

    // drag by header
    let dragging = false, offX = 0, offY = 0;
    header.addEventListener('mousedown', (e) => {
        if (e.target.closest('button') || e.target.closest('a')) return;
        dragging = true;
        const rect = win.getBoundingClientRect();
        offX = e.clientX - rect.left;
        offY = e.clientY - rect.top;
        win.style.zIndex = ++ieHighestZ;
    });
    document.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        win.style.left = `${e.clientX - offX}px`;
        win.style.top = `${e.clientY - offY}px`;
    });
    document.addEventListener('mouseup', () => { dragging = false; });
    win.addEventListener('mousedown', () => { win.style.zIndex = ++ieHighestZ; });

    // taskbar button
    const tbContainer = document.getElementById('taskbar-windows');
    if (tbContainer) {
        const tbBtn = document.createElement('button');
        tbBtn.className = 'taskbar-window-btn bevel-out';
        tbBtn.id = `${id}-tb`;
        tbBtn.innerHTML = `<img src="src/emoj/Cursed Pack 1-emojigg-pack/7161-joe-cool.png" class="w-3 h-3" alt=""><span class="truncate">${escapeHtml(title)}</span>`;
        tbBtn.onclick = () => toggleIEWindow(id);
        tbContainer.appendChild(tbBtn);
    }
}

function toggleIEWindow(id) {
    const win = document.getElementById(id);
    if (!win) return;
    const hidden = win.style.display === 'none';
    win.style.display = hidden ? 'flex' : 'none';
    if (hidden) win.style.zIndex = ++ieHighestZ;
    playSound('click');
}

function closeIEWindow(id) {
    document.getElementById(id)?.remove();
    document.getElementById(`${id}-tb`)?.remove();
    playSound('click');
}

// ===== github user stats (user.dat) =====
async function fetchGitHubUser() {
    const panel = document.getElementById('user-stats');
    if (!panel) return;
    try {
        const snap = await githubSnapshot();
        let user = snap && snap.user;
        if (!user) {
            const res = await fetch('https://api.github.com/users/mrhakan');
            user = await res.json();
        }
        if (!user || !user.login) return;
        // shown at 48px, and github resizes for free
        document.getElementById('gh-avatar').src = user.avatar_url + (user.avatar_url.includes('?') ? '&' : '?') + 's=96';
        document.getElementById('gh-repos').textContent = user.public_repos;
        document.getElementById('gh-followers').textContent = user.followers;
        document.getElementById('gh-since').textContent = user.created_at ? new Date(user.created_at).getFullYear() : '?';
        panel.classList.remove('hidden');
    } catch (e) { /* panel stays hidden */ }
}

async function fetchManualProjects() {
    const container = document.getElementById('manual-projects');
    if (!container) return;
    try {
        const res = await fetch('data/projects.json');
        const projects = await res.json();
        container.innerHTML = projects.map(project => `
            <div class="bg-white border-2 border-black p-2 shadow-[2px_2px_0_rgba(0,0,0,0.5)] hover:bg-[#f0f0f0]">
                <a href="${escapeHtml(project.url)}" target="_blank" rel="noopener" class="block">
                    ${project.image ? `<div class="mb-2 border border-black overflow-hidden h-32 relative group-hover:opacity-80 transition-opacity">
                        <img src="${escapeHtml(project.image)}" alt="${escapeHtml(project.name)}" class="w-full h-full object-cover" loading="lazy">
                    </div>` : ''}
                    <div class="font-bold text-blue-800 underline font-header mb-1 text-sm">${escapeHtml(project.name)}</div>
                    <div class="text-[10px] h-8 overflow-hidden text-black font-body mb-2">${escapeHtml(project.description || 'no description available.')}</div>
                    <div class="flex gap-2 text-[10px] font-pixel text-gray-600">
                        <span>★ ${escapeHtml(project.type || 'Project')}</span>
                        <span>⑂ ${escapeHtml(project.language || 'N/A')}</span>
                    </div>
                </a>
            </div>
        `).join('');
    } catch (e) {
        console.error("Failed to load manual projects", e);
        container.innerHTML = '<div class="text-red-500 font-pixel">error loading special projects...</div>';
    }
}
function copyDiscord() {
    const username = 'mrhakan';
    const notify = () => showToast('discord.exe', `username "${username}" copied to clipboard! add me bradar`);
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(username).then(notify).catch(() => {
            showToast('discord.exe', `clipboard blocked - my username is "${username}"`);
        });
    } else {
        showToast('discord.exe', `my discord username is "${username}"`);
    }
}
// The hit counter is komarev's ghpvc badge — the same one on my github profile
// readme, so the number is "people who looked at my stuff" across both places.
// Loading the image is what registers the hit; there is no api call to make and
// no key to keep secret. If the badge cannot load — offline, blocked, adblock —
// fall back to a local count so the panel is never an empty box.
function initVisitorCounter() {
    const badge = document.getElementById('visitor-badge');
    const led = document.getElementById('visitor-count');
    if (!badge || !led) return;
    let done = false;
    const fallback = () => {
        if (done) return;
        done = true;
        badge.classList.add('hidden');
        led.classList.remove('hidden');
        const count = parseInt(readDesktopPreference('visitor-count') || '0', 10) + 1;
        saveDesktopPreference('visitor-count', count);
        led.textContent = String(count).padStart(6, '0');
    };
    badge.addEventListener('error', fallback);
    // the browser starts loading the badge while parsing the html, so a blocked
    // request (adblock, offline) can fail before this listener exists — a
    // finished image with no intrinsic width is one that already failed
    if (badge.complete && badge.naturalWidth === 0) fallback();
}
// whos.amung.us, for how many are here right now. It is a script from
// somebody else's server and it brings a crowd of ad trackers along, so it
// never runs in this page: embed/online.html runs it in a frame sandboxed
// without allow-same-origin, where it cannot see this site's storage, cookies
// or windows. The frame waits until the page has loaded and gone quiet, and
// stays away from a connection that asked to save data and from a browser a
// test is driving. The column only shows once the frame says it has drawn.
function initOnlineCounter() {
    const col = document.getElementById('online-col');
    const box = document.getElementById('online-box');
    if (!col || !box || navigator.webdriver) return;
    const c = navigator.connection;
    if (c && c.saveData) return;
    const start = () => whenIdle(() => {
        const frame = document.createElement('iframe');
        frame.title = 'who is online, from whos.amung.us';
        frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
        frame.src = 'embed/online.html';
        const drawn = event => {
            if (event.source !== frame.contentWindow || !event.data || event.data.online !== true) return;
            col.hidden = false;
            window.removeEventListener('message', drawn);
        };
        window.addEventListener('message', drawn);
        box.appendChild(frame);
    });
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
}
const GH_REPO = 'MrHakan/mrhakan.github.io';
const GH_BRANCH = 'main';
const shoutboxAvatars = [
    'src/emoj/Cursed Pack 1-emojigg-pack/5771-hmmm.png',
    'src/emoj/Cursed Pack 1-emojigg-pack/2825-joe-haha-funny.png',
    'src/emoj/Cursed Pack 1-emojigg-pack/3166-joe-love.png',
    'src/emoj/Cursed Pack 1-emojigg-pack/8394-joe-woah.png',
    'src/emoj/Cursed Pack 1-emojigg-pack/9550-idk.png',
    'src/emoj/xdtroll.png',
    'src/emoj/thehehe.png',
    'src/emoj/heh.png'
];
function nameHash(s) {
    let h = 0;
    for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h;
}

// the boards (guestbook, shoutbox) are the comment threads of two public
// gists — signing is a comment, nothing is committed here. these json
// files are what was signed before the move; they still show up on the
// wall, they just cannot grow any more.
async function fetchEntriesFromRepo(kind) {
    const cacheKey = `repo-${kind}-cache`;
    try {
        const res = await fetch(`https://api.github.com/repos/${GH_REPO}/contents/data/${kind}?ref=${GH_BRANCH}`);
        const files = await res.json();
        if (!Array.isArray(files)) throw new Error((files && files.message) || 'unexpected response');
        const jsonFiles = files
            .filter(f => f.name.endsWith('.json'))
            .sort((a, b) => b.name.localeCompare(a.name))
            .slice(0, 30);
        const entries = await Promise.all(jsonFiles.map(f =>
            fetch(f.download_url).then(r => r.json()).catch(() => null)
        ));
        const valid = entries.filter(e => e && e.name && e.message);
        localStorage.setItem(cacheKey, JSON.stringify(valid));
        return valid;
    } catch (e) {
        const cached = readDesktopPreference(cacheKey);
        if (cached) return JSON.parse(cached);
        throw e;
    }
}

// which gist each board points at, out of data/site.json. read once and
// kept — the boards ask for it on every load.
let boardsCache = null;
async function boardConfig() {
    if (boardsCache) return boardsCache;
    let site = {};
    try {
        // pages.js already caches site.json when it is on the page;
        // guestbook.html loads index.js on its own, so fall back to fetching
        site = (typeof loadSiteData === 'function')
            ? await loadSiteData()
            : await (await fetch('data/site.json')).json();
    } catch (e) { /* no config, no gist — handled below */ }
    boardsCache = GUESTBOOK.boardConfig(site);
    return boardsCache;
}

// giscus, if it has been set up: a visitor comments on a GitHub
// Discussion in one click instead of copying an entry, opening a gist and
// pasting it. It is an optional posting method; the original Gist wall
// stays visible by default, and an incomplete config keeps that flow working.
let siteCache = null;
async function giscusSite() {
    if (siteCache) return siteCache;
    try {
        siteCache = (typeof loadSiteData === 'function')
            ? await loadSiteData()
            : await (await fetch('data/site.json')).json();
    } catch (e) { siteCache = {}; }
    return siteCache;
}
async function giscusConfig(kind) {
    return GUESTBOOK.giscusConfig(await giscusSite(), kind || 'guestbook');
}

// The old board stays the default. Giscus only runs in its own document after
// the visitor chooses it; drafts never travel in a URL or get posted for them.
// Keep Giscus's reserved OAuth session query parameter untouched.
function giscusOnlyMode() {
    return new URLSearchParams(location.search).get('composer') === 'giscus';
}

async function chooseBoardSigning(kind, entry) {
    // Show the chooser over the desktop rather than clipping it inside the
    // embedded Guestbook's scroll area. Only our known same-origin host uses it.
    if (kind === 'guestbook' && window.parent !== window && window.frameElement && window.frameElement.id === 'guestbook-frame') {
        window.parent.postMessage({ guestbookSign: entry }, location.origin);
        return;
    }
    const cfg = await giscusConfig(kind);
    if (!cfg.ready) return signViaGist(kind, entry);
    showRetroDialog({
        title: kind === 'shouts' ? 'shoutbox.exe - gönderme yöntemi' : 'guestbook.exe - gönderme yöntemi',
        lines: [
            'Giscus: GitHub hesabınla giriş yap, kopyalanan mesajını yapıştırıp paylaş.',
            'Eski usul: mesajı kopyala ve burada gösterilen Gist panosunda yorum olarak paylaş.',
            'İki yöntemin mesajları kendi panosunda görünür. Seçim yapmak mesajını otomatik göndermez.'
        ],
        preview: GUESTBOOK.composeSignature(kind, entry),
        okLabel: 'Giscus ile devam et',
        onOk: () => openGiscusComposer(kind, entry),
        secondaryLabel: 'Eski usul',
        onSecondary: () => signViaGist(kind, entry),
        cancelLabel: 'vazgeç'
    });
}

function openGiscusComposer(kind, entry) {
    const draft = GUESTBOOK.composeSignature(kind, entry);
    copyText(draft);
    const content = document.createElement('div');
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'mesaj taslağın (elle kopyalamak için aç)';
    const preview = document.createElement('pre');
    preview.className = 'retro-dialog-pre bevel-in';
    preview.textContent = draft;
    details.append(summary, preview);
    const frame = document.createElement('iframe');
    frame.title = kind === 'shouts' ? 'Giscus Shoutbox' : 'Giscus Guestbook';
    frame.src = 'guestbook.html?embedded=1&composer=giscus&board=' + (kind === 'shouts' ? 'shouts' : 'guestbook');
    frame.style.cssText = 'display:block;width:100%;height:calc(52vh / var(--z, 1));min-height:260px;border:0;margin-top:8px';
    content.append(details, frame);
    showRetroDialog({
        title: kind === 'shouts' ? 'giscus - shoutbox' : 'giscus - guestbook',
        lines: ['Taslağın kopyalandı. GitHub ile giriş yap, mesajını yapıştır ve paylaş. Taslağın aşağıda da duruyor.'],
        content: content,
        okLabel: 'yöntem seçimine dön',
        onOk: () => chooseBoardSigning(kind, entry),
        cancelLabel: 'kapat'
    });
}

// Each document hosts one Giscus client. The inline guestbook is a separate
// document so the standard client's singleton container cannot replace Shoutbox.
async function mountGiscus(kind, mountId) {
    const mount = document.getElementById(mountId || 'giscus-mount');
    if (!mount) return false;
    if (mount.dataset.failed) return false;
    if (mount.dataset.mounted) return true;
    const cfg = await giscusConfig(kind);
    if (mount.dataset.mounted) return !mount.dataset.failed;
    if (!cfg.ready) return false;
    const s = document.createElement('script');
    s.src = 'https://giscus.app/client.js';
    s.crossOrigin = 'anonymous';
    s.async = true;
    s.setAttribute('data-repo', cfg.repo);
    s.setAttribute('data-repo-id', cfg.repoId);
    if (cfg.category) s.setAttribute('data-category', cfg.category);
    s.setAttribute('data-category-id', cfg.categoryId);
    // the board's thread is the discussion whose *title* is this term. strict
    // matching hashes the term instead of using it literally, which would
    // walk straight past a discussion opened by hand — so it stays off, and
    // the discussion just has to be titled "guestbook" or "shoutbox".
    s.setAttribute('data-mapping', 'specific');
    s.setAttribute('data-term', cfg.term);
    s.setAttribute('data-strict', '0');
    s.setAttribute('data-reactions-enabled', '1');
    s.setAttribute('data-emit-metadata', '1');
    s.setAttribute('data-input-position', 'top');
    // the frame is on another origin, so style.css cannot reach into it —
    // giscus takes a theme by url and this one is served from this repo
    s.setAttribute('data-theme', new URL('css/giscus-win98.css', location.href).href);
    s.setAttribute('data-lang', 'en');
    s.setAttribute('data-loading', 'lazy');
    // A script tag alone is not a loaded board. The iframe reports resize /
    // metadata messages once it is usable; trust only this board's own frame.
    // Start the watchdog when visible because Giscus lazy-loads its iframe.
    let timer, observer;
    const finish = () => {
        clearTimeout(timer);
        if (observer) observer.disconnect();
    };
    const fail = () => {
        if (mount.dataset.failed) return;
        finish();
        window.removeEventListener('message', onMessage);
        mount.dataset.failed = '1';
        mount.dataset.state = 'failed';
        const notice = document.createElement('p');
        notice.setAttribute('role', 'status');
        notice.style.cssText = 'background:#ffffe1;color:#000;border:1px solid #808080;padding:8px;font:12px monospace';
        notice.textContent = 'Comments could not connect. ';
        const link = document.createElement('a');
        link.href = 'https://github.com/' + cfg.repo + '/discussions?discussions_q=' + encodeURIComponent('"' + cfg.term + '" in:title');
        link.target = '_blank';
        link.rel = 'noopener';
        link.style.cssText = 'color:#000080;text-decoration:underline';
        link.textContent = 'Open ' + cfg.term + ' on GitHub';
        notice.append(link, document.createTextNode(giscusOnlyMode()
            ? '. Close this window and choose old school to use the original board.'
            : ' or use the legacy board below.'));
        mount.replaceChildren(notice);
        if (giscusOnlyMode()) return;
        const legacy = kind === 'shouts' ? 'shouts' : 'gist';
        document.querySelectorAll('[data-board="' + legacy + '"]').forEach(el => {
            el.classList.remove('hidden');
            el.style.display = '';
        });
        if (kind !== 'shouts') document.querySelectorAll('p[data-board="giscus"]').forEach(el => {
            el.classList.add('hidden');
            el.style.display = 'none';
        });
        if (kind === 'shouts') fetchShoutbox();
        else loadGuestbook();
    };
    const onMessage = event => {
        const frame = mount.querySelector('iframe');
        if (event.origin !== 'https://giscus.app' || !frame || event.source !== frame.contentWindow) return;
        const message = event.data && event.data.giscus;
        if (!message) return;
        // No discussion yet is normal: Giscus creates it on the first comment.
        if (message.error && !String(message.error).includes('Discussion not found')) {
            fail();
        } else if (message.resizeHeight || message.discussion || message.error) {
            finish();
            mount.dataset.state = 'ready';
        }
    };
    s.onerror = fail;
    window.addEventListener('message', onMessage);
    mount.dataset.mounted = '1';
    mount.dataset.state = 'loading';
    mount.appendChild(s);
    const start = () => { if (!timer && mount.dataset.state === 'loading') timer = setTimeout(fail, 15000); };
    if (typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) start(); });
        observer.observe(mount);
    } else start();
    return true;
}

// hide the copy-paste half of a board and show the giscus half
function showGiscusBoard(kind) {
    // the guestbook's copy-paste half is marked data-board="gist" and the
    // shoutbox's is data-board="shouts"; only the one being replaced goes
    const hide = kind === 'shouts' ? 'shouts' : 'gist';
    document.querySelectorAll('[data-board="' + hide + '"]').forEach(el => {
        el.classList.add('hidden');
        el.style.display = 'none';
    });
    const mountId = kind === 'shouts' ? 'shout-giscus-mount' : 'giscus-mount';
    const mount = document.getElementById(mountId);
    const shown = [mount].concat(kind === 'shouts' ? []
        : [...document.querySelectorAll('p[data-board="giscus"]')]);
    shown.forEach(el => {
        if (!el) return;
        el.classList.remove('hidden');
        el.style.display = '';
    });
}

// one request for the whole board: the gist's comment thread
async function fetchGistEntries(kind) {
    const cfg = await boardConfig();
    const url = GUESTBOOK.gistCommentsUrl(cfg, kind);
    if (!url) return [];
    const res = await fetch(url, { headers: { 'Accept': 'application/vnd.github+json' } });
    const comments = await res.json();
    if (!Array.isArray(comments)) throw new Error((comments && comments.message) || 'unexpected response');
    return comments.map(c => GUESTBOOK.entryFromComment(kind, c)).filter(Boolean);
}

// the gist comments and the old json files, newest first. either half can
// fail on its own (rate limit, deleted gist) without taking the board
// down, and the last good result is kept for when github says no.
async function fetchBoard(kind) {
    const cacheKey = `board-${kind}-cache`;
    const [gist, archive] = await Promise.all([
        fetchGistEntries(kind).catch(() => null),
        fetchEntriesFromRepo(kind).catch(() => null)
    ]);
    if (gist === null && archive === null) {
        const cached = readDesktopPreference(cacheKey);
        if (cached) return JSON.parse(cached);
        throw new Error('the board would not load');
    }
    const entries = GUESTBOOK.mergeEntries([gist || [], archive || []], 60);
    try { localStorage.setItem(cacheKey, JSON.stringify(entries)); } catch (e) { }
    return entries;
}

// Signing used to open a pull request (fork the repo to say hello), then
// a pre-filled issue (a robot with write access committing a stranger's
// text). Both were more machinery than a guestbook deserves. Now the
// guestbook *is* a public gist's comment thread: we write the comment,
// copy it, and open the gist with the box waiting.
async function signViaGist(kind, entry) {
    const cfg = await boardConfig();
    const page = GUESTBOOK.gistPage(cfg, kind);
    const comment = GUESTBOOK.composeSignature(kind, entry);
    const isShout = kind === 'shouts';
    if (!page) {
        showRetroDialog({
            title: 'not wired up yet',
            lines: [
                `this board lives on a github gist and no gist id is set in data/site.json yet.`,
                'copying what you wrote — poke me on discord and it goes up by hand bradar.'
            ],
            preview: comment,
            okLabel: 'copy it',
            cancelLabel: 'nevermind',
            onOk: () => {
                copyText(comment);
                showToast('clipboard.exe', 'copied. sorry about the manual bit.');
            }
        });
        return;
    }
    showRetroDialog({
        title: isShout ? 'shout on the gist' : 'sign the gist',
        lines: [
            'the guestbook is a github gist, and signing it is a comment on it:',
            '1. this gets copied to your clipboard',
            '2. the gist opens — scroll down to the comment box',
            '3. paste, hit "comment". that is the whole job.',
            'no fork, no pull request, nothing lands in my repo. it shows up here on the next load.'
        ],
        preview: comment,
        okLabel: 'copy + open the gist',
        cancelLabel: 'nevermind',
        onOk: () => {
            copyText(comment);
            window.open(page + '#comments', '_blank', 'noopener');
            showToast('github.exe', 'copied — paste it in the comment box and hit comment.');
        }
    });
}

// clipboard api first, the old textarea trick when it is not allowed
// (http, an old browser, permissions) — the dialog shows the text either
// way, so nobody is stuck
function copyText(value) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(value).catch(() => fallbackCopy(value));
    }
    return Promise.resolve(fallbackCopy(value));
}
function fallbackCopy(value) {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { }
    ta.remove();
}

// a dialog has to sit above whatever is already on the desktop. app windows
// start at z-index 100 and climb every time one is clicked, and the ie
// windows start at 200, so a fixed number in the stylesheet loses that race
// — which is why the export dialog inside a game window was being drawn
// behind it. take the top of the stack and go one better.
function topWindowZ() {
    let top = 0;
    document.querySelectorAll('.app-window, .ie-window, .np-window').forEach(el => {
        const z = parseInt(el.style.zIndex || getComputedStyle(el).zIndex, 10);
        if (isFinite(z) && z > top) top = z;
    });
    return top;
}

function showRetroDialog({ title, lines, preview, content, okLabel, cancelLabel, onOk, secondaryLabel, onSecondary, icon: pic }) {
    document.querySelectorAll('.retro-dialog-overlay').forEach(d => d.remove());
    const overlay = document.createElement('div');
    overlay.className = 'retro-dialog-overlay';
    overlay.style.zIndex = String(Math.max(topWindowZ() + 1, 9000));
    const dialog = document.createElement('div');
    dialog.className = 'retro-dialog bevel-out';
    if (content || secondaryLabel) {
        dialog.style.maxHeight = 'calc(100dvh / var(--z, 1) - 32px)';
        dialog.style.overflowY = 'auto';
    }
    if (content) dialog.style.maxWidth = 'min(640px, calc(100vw / var(--z, 1) - 32px))';
    const titleBar = document.createElement('div');
    titleBar.className = 'retro-dialog-title';
    titleBar.textContent = title;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'retro-dialog-close bevel-out';
    closeBtn.textContent = '\u2715';
    closeBtn.onclick = () => overlay.remove();
    titleBar.appendChild(closeBtn);
    const body = document.createElement('div');
    body.className = 'retro-dialog-body';
    // the picture a 98 message box has on its left, when there is one
    if (pic) body.insertAdjacentHTML('afterbegin', '<span class="retro-dialog-icon">' + icon(pic, { size: 32 }) + '</span>');
    lines.forEach(line => {
        const p = document.createElement('p');
        p.textContent = line;
        body.appendChild(p);
    });
    // for the guestbook: show exactly what is going on the clipboard, so
    // it can be read (and selected by hand) before it goes anywhere
    if (preview) {
        const pre = document.createElement('pre');
        pre.className = 'retro-dialog-pre bevel-in';
        pre.textContent = preview;
        body.appendChild(pre);
    }
    if (content) body.appendChild(content);
    const buttons = document.createElement('div');
    buttons.className = 'retro-dialog-buttons';
    if (secondaryLabel) buttons.style.flexWrap = 'wrap';
    const ok = document.createElement('button');
    ok.className = 'bevel-out retro-dialog-btn';
    ok.textContent = okLabel || 'ok';
    ok.onclick = () => { overlay.remove(); if (onOk) onOk(); };
    buttons.appendChild(ok);
    if (secondaryLabel) {
        const secondary = document.createElement('button');
        secondary.className = 'bevel-out retro-dialog-btn';
        secondary.textContent = secondaryLabel;
        secondary.onclick = () => { overlay.remove(); if (onSecondary) onSecondary(); };
        buttons.appendChild(secondary);
    }
    if (cancelLabel) {
        const cancel = document.createElement('button');
        cancel.className = 'bevel-out retro-dialog-btn';
        cancel.textContent = cancelLabel;
        cancel.onclick = () => overlay.remove();
        buttons.appendChild(cancel);
    }
    dialog.appendChild(titleBar);
    dialog.appendChild(body);
    dialog.appendChild(buttons);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    playSound('notify');
    ok.focus();
}

async function fetchShoutbox() {
    const container = document.getElementById('shoutbox-messages');
    if (!container) return;
    // Keep the compact, original wall and inputs. Posting offers both methods.
    container.innerHTML = '<div class="text-center text-gray-500">loading shouts...</div>';
    try {
        const messages = await fetchBoard('shouts');
        if (!messages.length) {
            container.innerHTML = '<div class="text-center text-gray-500">no shouts yet - be the first!</div>';
            return;
        }
        container.innerHTML = messages.map(msg => `
            <div class="border-b border-dashed border-gray-300 pb-1 flex gap-2">
                <img src="${escapeHtml(avatarFor(msg))}" alt="" class="w-6 h-6 rounded-full bg-black flex-shrink-0">
                <div>
                    <p class="font-bold text-blue-600">${escapeHtml(msg.name)}${byBadge(msg)} <span
                            class="text-gray-400 font-normal text-[10px]">${formatEntryTime(msg)}</span></p>
                    <p class="text-black">${escapeHtml(msg.message)}</p>
                </div>
            </div>
        `).join('');
    } catch (e) {
        container.innerHTML = '<div class="text-center text-gray-500">couldnt load shouts... (github api limit? try later)</div>';
    }
}
// a shout off the gist comes with the commenter's github avatar; the old
// json entries get one of the cursed ones, picked from the name
function avatarFor(entry) {
    return safeUrl(entry.avatar || '') || shoutboxAvatars[nameHash(entry.name) % shoutboxAvatars.length];
}
// the display name is whatever somebody typed, so the github account that
// actually wrote it is always shown next to it
function byBadge(entry) {
    if (!entry.by) return '';
    const at = '@' + escapeHtml(entry.by);
    const link = safeUrl(entry.url || '');
    return link
        ? ` <a href="${escapeHtml(link)}" target="_blank" rel="noopener nofollow" class="text-gray-500 font-normal text-[10px] underline">${at}</a>`
        : ` <span class="text-gray-500 font-normal text-[10px]">${at}</span>`;
}
function postShout() {
    const name = document.getElementById('shout-name')?.value?.trim();
    const message = document.getElementById('shout-message')?.value?.trim();
    if (!name || !message) {
        showToast('shoutbox.exe', 'please fill in name and message!');
        return;
    }
    chooseBoardSigning('shouts', { name: name, message: message });
}
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
// format an entry's timestamp for display. new entries store a full ISO
// `timestamp`; older entries only have a date-only `date` string, which we
// show as-is so nothing breaks.
function formatEntryTime(entry) {
    const raw = entry.timestamp || entry.date || '';
    if (!raw) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const d = new Date(raw);
    if (isNaN(d.getTime())) return escapeHtml(raw);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function safeUrl(url) {
    try {
        const u = new URL(url, window.location.href);
        if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch (e) { /* invalid url */ }
    return '';
}
async function loadGuestbook() {
    const container = document.getElementById('guestbook-entries');
    if (!container) return;
    const params = new URLSearchParams(location.search);
    const kind = params.get('board') === 'shouts' ? 'shouts' : 'guestbook';
    // Only the explicitly opened composer replaces the form with a widget.
    if (giscusOnlyMode() && await mountGiscus(kind, 'giscus-mount')) {
        // .hidden is a tailwind utility, and which board shows is not
        // something to leave to whether that file has arrived
        showGiscusBoard('guestbook');
        container.innerHTML = '';
        return;
    }
    if (giscusOnlyMode() && kind === 'shouts') {
        container.textContent = 'Giscus is unavailable. Close this window and choose old school for Shoutbox.';
        document.querySelectorAll('[data-board="gist"]').forEach(el => { el.style.display = 'none'; });
        const mount = document.getElementById('giscus-mount');
        mount.style.display = '';
        mount.classList.remove('hidden');
        mount.textContent = 'Giscus is not configured. Close this window and choose old school for Shoutbox.';
        return;
    }
    container.innerHTML = '<div class="text-center text-gray-500 font-pixel">loading entries...</div>';
    try {
        const entries = await fetchBoard('guestbook');
        if (entries.length === 0) {
            container.innerHTML = '<div class="text-center text-gray-500 font-pixel">no entries yet - be the first!</div>';
            return;
        }
        container.innerHTML = entries.map(entry => {
            const website = entry.website ? safeUrl(entry.website) : '';
            return `
            <div class="p-3 bg-[#f0f0f0] border border-gray-400">
                <div class="flex justify-between items-start mb-1">
                    <span class="font-bold text-blue-600 font-header">${escapeHtml(entry.name)}${byBadge(entry)}</span>
                    <span class="text-[10px] text-gray-500">${formatEntryTime(entry)}</span>
                </div>
                ${website ? `<a href="${escapeHtml(website)}" target="_blank" rel="noopener nofollow" class="text-xs text-purple-600 underline">${escapeHtml(website)}</a>` : ''}
                <p class="text-black font-pixel text-sm mt-1">${escapeHtml(entry.message)}</p>
            </div>
        `;
        }).join('');
    } catch (e) {
        container.innerHTML = '<div class="text-center text-gray-500 font-pixel">couldnt load entries... (github api limit? try later)</div>';
    }
}
document.addEventListener('DOMContentLoaded', () => {
    const gbForm = document.getElementById('guestbook-form');
    if (gbForm) {
        gbForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('gb-name')?.value?.trim();
            const website = document.getElementById('gb-website')?.value?.trim();
            const message = document.getElementById('gb-message')?.value?.trim();
            if (!name || !message) return;
            playSound('ding');
            if (typeof unlockAchievement === 'function') unlockAchievement('signer');
            chooseBoardSigning('guestbook', { name: name, message: message, website: website });
        });
        // signed while this script was still on its way: see the form's onsubmit
        if (gbForm.dataset.early) gbForm.requestSubmit();
    }
});

// ===== screensaver =====
// the savers themselves live in extras.js (mystify / starfield / 3d pipes /
// flying windows / bouncing logo), picked in display properties.

// ===================================================================
// generic app window manager (used by minesweeper / paint / task mgr)
// ===================================================================
let appWinCount = 0;
// the width css is actually laid out at. window.innerWidth is not it on a
// phone — see the note in js/touch.js. This is the same function, kept here
// so index.js still lays windows out correctly if touch.js has not loaded.
function viewportWidth() {
    if (window.TOUCH && TOUCH.viewportWidth) return TOUCH.viewportWidth();
    return (document.documentElement && document.documentElement.clientWidth) || window.innerWidth || 0;
}

function createAppWindow(title, opts = {}) {
    appWinCount++;
    ieHighestZ = (typeof ieHighestZ === 'number' ? ieHighestZ : 200) + 1;
    const id = `app-win-${appWinCount}`;
    const win = document.createElement('div');
    win.className = 'app-window bevel-out';
    win.id = id;
    const isMobile = viewportWidth() < 768;
    const w = opts.width || 320;
    win.style.width = isMobile ? '94vw' : `${w}px`;
    win.style.left = isMobile ? '3vw' : `${Math.max(10, (viewportWidth() - w) / 2 + (appWinCount * 24) % 120 - 60)}px`;
    win.style.top = isMobile ? '54px' : `${70 + (appWinCount * 26) % 130}px`;
    win.style.zIndex = ieHighestZ;

    const header = document.createElement('div');
    header.className = 'app-window-header';
    header.innerHTML = `<span class="material-symbols-outlined text-white text-sm">${opts.icon || 'terminal'}</span>
        <span class="app-window-title">${escapeHtml(title)}</span>`;
    const btns = document.createElement('div');
    btns.className = 'flex gap-[2px] ml-auto flex-shrink-0';
    // minimize sends the window to its taskbar button
    const minBtn = document.createElement('button');
    minBtn.className = 'ie-titlebar-btn bevel-out';
    minBtn.textContent = '_';
    minBtn.title = 'minimize';
    minBtn.onclick = () => {
        playSound('click');
        if (!FX.on()) { win.style.display = 'none'; return; }
        FX.minimizeWindow(win).finished.then(() => {
            win.style.display = 'none';
            // the animation left its transform behind; the taskbar button
            // restores display, so clear it or the window comes back small
            win.style.transform = '';
            win.style.opacity = '';
        });
    };
    // maximize toggles a full-desktop layout, remembering the restore geometry
    const maxBtn = document.createElement('button');
    maxBtn.className = 'ie-titlebar-btn bevel-out';
    maxBtn.textContent = '□';
    maxBtn.title = 'maximize';
    maxBtn.onclick = () => {
        if (win.classList.toggle('maximized')) {
            win._restore = { left: win.style.left, top: win.style.top, width: win.style.width };
            win.style.left = '0px'; win.style.top = '40px'; win.style.width = 'calc(100vw / var(--z, 1))';
        } else if (win._restore) {
            win.style.left = win._restore.left; win.style.top = win._restore.top; win.style.width = win._restore.width;
        }
        playSound('click');
    };
    // real fullscreen — hands the whole screen to the window and scales any
    // canvas inside it up to fit. esc gets you out, same as every other app.
    const fsBtn = document.createElement('button');
    fsBtn.className = 'ie-titlebar-btn bevel-out fs-btn';
    paintFsButton(fsBtn, false);
    fsBtn.title = 'full screen';
    fsBtn.onclick = () => toggleWindowFullscreen(win);
    const closeBtn = document.createElement('button');
    closeBtn.className = 'ie-titlebar-btn bevel-out';
    closeBtn.textContent = '✕';
    closeBtn.title = 'close';
    closeBtn.onclick = () => closeAppWindow(id);
    btns.appendChild(minBtn);
    btns.appendChild(maxBtn);
    btns.appendChild(fsBtn);
    btns.appendChild(closeBtn);
    header.appendChild(btns);

    const body = document.createElement('div');
    body.className = 'app-window-body bevel-in';

    win.appendChild(header);
    win.appendChild(body);
    document.body.appendChild(win);
    playSound('navigate');

    // drag
    //
    // Pointer events rather than mouse events. A finger dragging a titlebar
    // never emits mousemove — a browser only synthesises a mouse *click* at
    // the end of a tap — so on a phone a window could not be moved at all.
    // Capture on the header keeps the drag alive when the finger slides off
    // the bar, and it releases itself, which the old pair of listeners on
    // `document` never did: one window opened, one listener leaked.
    let dragging = false, offX = 0, offY = 0, dragId = null;
    const dragStart = (e) => {
        if (e.target.closest('button')) return;
        if (e.button !== undefined && e.button > 0) return;   // a right click is not a drag
        if (win.classList.contains('fs-active')) return;      // fullscreen has nowhere to go
        dragging = true;
        const rect = win.getBoundingClientRect();
        offX = e.clientX - rect.left; offY = e.clientY - rect.top;
        dragId = e.pointerId;
        if (header.setPointerCapture && dragId !== undefined) {
            try { header.setPointerCapture(dragId); } catch (err) { }
        }
        win.style.zIndex = ++ieHighestZ;
        e.preventDefault();
    };
    const dragMove = (e) => {
        if (!dragging || (dragId !== null && e.pointerId !== dragId)) return;
        const vw = viewportWidth(), vh = window.innerHeight;
        const w = win.offsetWidth, headH = header.offsetHeight || 24;
        let minLeft, maxLeft;
        if (e.pointerType === 'touch') {
            // on a phone the window is nearly the width of the screen, so
            // there is no useful reason to push it off the side and every
            // reason not to: drag it right and the close button goes with
            // it, and there is no page scroll to go and find it again.
            minLeft = Math.min(0, vw - w);
            maxLeft = Math.max(0, vw - w);
        } else {
            // a mouse keeps the desktop behaviour — a window may hang off
            // the edge — but never so far that there is no titlebar left to
            // grab it back by
            minLeft = 90 - w;
            maxLeft = vw - 90;
        }
        win.style.left = `${Math.min(Math.max(e.clientX - offX, minLeft), maxLeft)}px`;
        win.style.top = `${Math.min(Math.max(e.clientY - offY, 0), Math.max(0, vh - headH - 46))}px`;
    };
    const dragEnd = (e) => {
        if (dragId !== null && e && e.pointerId !== undefined && e.pointerId !== dragId) return;
        dragging = false; dragId = null;
    };
    header.addEventListener('pointerdown', dragStart);
    header.addEventListener('pointermove', dragMove);
    header.addEventListener('pointerup', dragEnd);
    header.addEventListener('pointercancel', dragEnd);
    win.addEventListener('pointerdown', () => { win.style.zIndex = ++ieHighestZ; });

    // taskbar button
    const tb = document.getElementById('taskbar-windows');
    if (tb) {
        const b = document.createElement('button');
        b.className = 'taskbar-window-btn bevel-out';
        b.id = `${id}-tb`;
        b.innerHTML = `<span class="material-symbols-outlined text-sm">${opts.icon || 'terminal'}</span><span class="truncate">${escapeHtml(title)}</span>`;
        b.onclick = () => {
            const hidden = win.style.display === 'none';
            win.style.display = hidden ? 'flex' : 'none';
            if (hidden) { win.style.zIndex = ++ieHighestZ; FX.openWindow(win); }
            playSound('click');
        };
        tb.appendChild(b);
    }
    // the drag listeners live on the header and are removed with it; games
    // hang their own teardown off this, so it stays as a hook
    win._cleanup = () => { };
    FX.openWindow(win);
    return { win, body, id, close: () => closeAppWindow(id) };
}
// ---------- fullscreen ----------
// the browser only grants fullscreen from a user gesture, and only one element
// at a time, so this always targets the window the button belongs to.
// Fullscreen, twice.
//
// The Fullscreen API is the real thing and it is used wherever it exists.
// It does not exist everywhere: safari on iphone has never implemented
// requestFullscreen on an element, only on <video>, so on the single most
// common device for playing a browser game the button did nothing but
// apologise. A kiosk browser or an iframe with no allow="fullscreen" says
// no for its own reasons and gets the same apology.
//
// So there is a second one: the window is pinned over the viewport with
// css, the desktop behind it is hidden, and everything downstream —
// .fs-active, the canvas fitting, the escape handling, the pad staying
// on screen — is driven off the same class either way. The only
// difference is who owns the pixels.
let fauxFullscreenWin = null;

function fullscreenWindow() {
    return document.fullscreenElement && document.fullscreenElement.classList &&
        document.fullscreenElement.classList.contains('app-window')
        ? document.fullscreenElement
        : fauxFullscreenWin;
}

function toggleWindowFullscreen(win) {
    if (!win) return;
    playSound('click');
    if (fullscreenWindow() === win) { exitWindowFullscreen(); return; }
    // something else is fullscreen: leave it before taking over
    if (fullscreenWindow()) exitWindowFullscreen();

    const req = win.requestFullscreen || win.webkitRequestFullscreen || win.msRequestFullscreen;
    if (!req) { enterFauxFullscreen(win); return; }
    Promise.resolve(req.call(win)).catch(() => enterFauxFullscreen(win));
}

function enterFauxFullscreen(win) {
    fauxFullscreenWin = win;
    win.classList.add('fs-active', 'fs-faux');
    document.documentElement.classList.add('fs-locked');
    // the window is positioned; css cannot pin it without these gone
    win._fauxGeom = { left: win.style.left, top: win.style.top, width: win.style.width, zIndex: win.style.zIndex };
    win.style.left = ''; win.style.top = ''; win.style.width = '';
    markFullscreenButton(win, true);
    fitFullscreenCanvas(win);
    // there is no escape key on a phone, so say how to get out
    showToast('display', 'fullscreen. the exit button in the title bar gets you out');
}

function exitFauxFullscreen() {
    const win = fauxFullscreenWin;
    fauxFullscreenWin = null;
    if (!win) return;
    win.classList.remove('fs-active', 'fs-faux');
    document.documentElement.classList.remove('fs-locked');
    const g = win._fauxGeom || {};
    win.style.left = g.left || ''; win.style.top = g.top || '';
    win.style.width = g.width || ''; win.style.zIndex = g.zIndex || '';
    markFullscreenButton(win, false);
    fitFullscreenCanvas(win);
    fsLeftAt = Date.now();
}

function exitWindowFullscreen() {
    if (fauxFullscreenWin) { exitFauxFullscreen(); return; }
    const ex = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (ex && document.fullscreenElement) ex.call(document);
}

// The way out of fullscreen used to be the icon font's fullscreen_exit, which is not in
// the site's subset of that font: it drew the way IN, followed by a stray "_exit", so on
// a phone the one button that got you out looked like nothing in particular. Both are
// drawn here instead, and on a touch screen the way out also says so in words.
const FS_ICONS = {
    in: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
    out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"/></svg><span class="fs-label">exit</span>'
};
function paintFsButton(btn, on) {
    btn.innerHTML = on ? FS_ICONS.out : FS_ICONS.in;
}
function markFullscreenButton(win, on) {
    const btn = win.querySelector('.fs-btn');
    if (btn) paintFsButton(btn, on);
    if (btn) {
        btn.title = on ? 'leave full screen' : 'full screen';
        btn.setAttribute('aria-label', btn.title);
    }
}

// a canvas has a fixed bitmap size, so going fullscreen has to scale it by
// hand — css alone cannot grow a replaced element past its intrinsic size
// without losing the aspect ratio.
function fitFullscreenCanvas(win) {
    if (!win) return;
    win.querySelectorAll('canvas').forEach(cv => {
        if (!cv.width || !cv.height) return;
        // a game that sizes its own canvases every frame: measuring round its stage, which
        // is still there at full size, left the 3d games a box in the corner of the screen
        if (cv.dataset.fit === 'self') return;
        if (!win.classList.contains('fs-active')) { cv.style.width = ''; cv.style.height = ''; return; }
        const box = cv.closest('.app-window-body') || win;
        // shrink the canvas to nothing and measure where the surrounding chrome
        // actually sits. scrollHeight is useless here — it never reports less
        // than clientHeight, so on a tall fullscreen box it claims the chrome
        // fills the whole thing and the canvas gets scaled down to nothing.
        cv.style.width = '1px';
        cv.style.height = '1px';
        const boxRect = box.getBoundingClientRect();
        const cvRect = cv.getBoundingClientRect();
        let contentBottom = boxRect.top;
        for (const child of box.children) {
            contentBottom = Math.max(contentBottom, child.getBoundingClientRect().bottom);
        }
        const above = Math.max(0, cvRect.top - boxRect.top);
        const below = Math.max(0, contentBottom - cvRect.bottom);
        const availW = Math.max(80, box.clientWidth - 10);
        const availH = Math.max(80, box.clientHeight - above - below - 10);
        const scale = Math.min(availW / cv.width, availH / cv.height);
        if (!isFinite(scale) || scale <= 0) return;
        cv.style.width = Math.floor(cv.width * scale) + 'px';
        cv.style.height = Math.floor(cv.height * scale) + 'px';
    });
}

// escape is the browser's universal "leave fullscreen" key, and it is also the
// site's "close the top window" key. without this, leaving fullscreen also
// closed the game you were playing.
let fsLeftAt = 0;
function fullscreenSwallowsEscape() {
    return !!document.fullscreenElement || !!fauxFullscreenWin || (Date.now() - fsLeftAt) < 500;
}

function onFullscreenChange() {
    const fs = document.fullscreenElement;
    if (!fs) fsLeftAt = Date.now();
    document.querySelectorAll('.app-window.fs-active').forEach(w => {
        if (w !== fs) {
            w.classList.remove('fs-active');
            markFullscreenButton(w, false);
            fitFullscreenCanvas(w);
        }
    });
    if (fs && fs.classList && fs.classList.contains('app-window')) {
        fs.classList.add('fs-active');
        markFullscreenButton(fs, true);
        // let the fullscreen layout settle before measuring it
        requestAnimationFrame(() => requestAnimationFrame(() => fitFullscreenCanvas(fs)));
    }
}
['fullscreenchange', 'webkitfullscreenchange', 'msfullscreenchange'].forEach(e =>
    document.addEventListener(e, onFullscreenChange));
// a rotation changes the box the canvas has to fit in, and the viewport
// is not the new one yet at the moment the event fires — hence the second
// pass. Both kinds of fullscreen refit; so does a window that is merely
// maximised, since that is the same problem one size down.
function refitFullscreen() {
    const fs = fullscreenWindow();
    if (fs) { fitFullscreenCanvas(fs); setTimeout(() => fitFullscreenCanvas(fs), 220); }
}
window.addEventListener('resize', refitFullscreen);
window.addEventListener('orientationchange', () => setTimeout(refitFullscreen, 120));
if (window.visualViewport) {
    // ios changes the visual viewport when the url bar slides away, without
    // firing resize
    window.visualViewport.addEventListener('resize', refitFullscreen);
}

function closeAppWindow(id) {
    const win = document.getElementById(id);
    if (win && fullscreenWindow() === win) exitWindowFullscreen();
    if (win && win._cleanup) win._cleanup();
    document.getElementById(`${id}-tb`)?.remove();
    playSound('click');
    if (!win) return;
    // the window is gone the moment you click the ✕ as far as the rest of
    // the page is concerned — it loses its id and stops taking clicks —
    // it just takes another tenth of a second to leave the screen
    win.id = '';
    win.style.pointerEvents = 'none';
    if (!FX.on()) { win.remove(); return; }
    FX.closeWindow(win).finished.then(() => win.remove());
}

// ===================================================================
// minesweeper.exe (actually playable)
// ===================================================================
function openMinesweeper() {
    const { body, close } = createAppWindow('minesweeper', { icon: 'flag', width: 300 });
    const COLS = 9, ROWS = 9, MINES = 10;
    let grid, revealed, flagged, gameOver, won, firstClick, timer, seconds;
    const numColors = ['', '#0000ff', '#008000', '#ff0000', '#000080', '#800000', '#008080', '#000000', '#808080'];

    body.innerHTML = `
        <div class="ms-panel">
            <div class="ms-counter" id="ms-mines">010</div>
            <button class="ms-face bevel-out" id="ms-face" aria-label="new game">${icon('smiley')}</button>
            <div class="ms-counter" id="ms-timer">000</div>
        </div>
        <div class="ms-grid bevel-in" id="ms-grid"></div>
        <p class="text-[10px] font-pixel text-black mt-1 text-center">${window.TOUCH && TOUCH.coarse()
            ? 'tap: dig &middot; hold: flag'
            : 'left: dig &middot; right: flag'}</p>`;
    const gridEl = body.querySelector('#ms-grid');
    const faceEl = body.querySelector('#ms-face');
    const minesEl = body.querySelector('#ms-mines');
    const timerEl = body.querySelector('#ms-timer');
    gridEl.style.gridTemplateColumns = `repeat(${COLS}, 22px)`;

    function reset() {
        grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
        revealed = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
        flagged = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
        gameOver = false; won = false; firstClick = true; seconds = 0;
        clearInterval(timer);
        timerEl.textContent = '000';
        minesEl.textContent = String(MINES).padStart(3, '0');
        faceEl.innerHTML = icon('smiley');
        render();
    }
    function placeMines(safeR, safeC) {
        let placed = 0;
        while (placed < MINES) {
            const r = Math.floor(Math.random() * ROWS), c = Math.floor(Math.random() * COLS);
            if (grid[r][c] === -1 || (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1)) continue;
            grid[r][c] = -1; placed++;
        }
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
            if (grid[r][c] === -1) continue;
            let n = 0;
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                const nr = r + dr, nc = c + dc;
                if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc] === -1) n++;
            }
            grid[r][c] = n;
        }
    }
    function flood(r, c) {
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS || revealed[r][c] || flagged[r][c]) return;
        revealed[r][c] = true;
        if (grid[r][c] === 0) {
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
                if (dr || dc) flood(r + dr, c + dc);
        }
    }
    function reveal(r, c) {
        if (gameOver || revealed[r][c] || flagged[r][c]) return;
        if (firstClick) { placeMines(r, c); firstClick = false; timer = setInterval(() => { seconds++; timerEl.textContent = String(Math.min(seconds, 999)).padStart(3, '0'); }, 1000); }
        if (grid[r][c] === -1) {
            revealed[r][c] = true; gameOver = true; clearInterval(timer);
            faceEl.innerHTML = icon('smiley-dead'); playSound('error');
            render(); checkWin(); return;
        }
        flood(r, c);
        playSound('click');
        render(); checkWin();
    }
    function toggleFlag(r, c) {
        if (gameOver || revealed[r][c]) return;
        flagged[r][c] = !flagged[r][c];
        const count = flagged.flat().filter(Boolean).length;
        minesEl.textContent = String(Math.max(0, MINES - count)).padStart(3, '0');
        render();
    }
    function checkWin() {
        if (gameOver) return;
        let safe = 0;
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
            if (grid[r][c] !== -1 && revealed[r][c]) safe++;
        if (safe === ROWS * COLS - MINES) {
            won = true; gameOver = true; clearInterval(timer);
            faceEl.innerHTML = icon('cool'); playSound('ding');
            showToast('minesweeper.exe', `you win! ${seconds}s. certified minesweeper legend`);
            if (typeof unlockAchievement === 'function') unlockAchievement('minesweeper');
            if (typeof launchConfetti === 'function') launchConfetti(80);
        }
    }
    function render() {
        gridEl.innerHTML = '';
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
            const cell = document.createElement('button');
            cell.className = 'ms-cell';
            if (revealed[r][c]) {
                cell.classList.add('ms-open', 'bevel-in-light');
                if (grid[r][c] === -1) { cell.innerHTML = icon('bomb', { label: 'mine' }); if (won === false && gameOver) cell.classList.add('ms-boom'); }
                else if (grid[r][c] > 0) { cell.textContent = grid[r][c]; cell.style.color = numColors[grid[r][c]]; }
            } else {
                cell.classList.add('bevel-out');
                if (flagged[r][c]) cell.innerHTML = icon('flag', { label: 'flag' });
                if (gameOver && grid[r] && grid[r][c] === -1 && !flagged[r][c]) cell.innerHTML = icon('bomb', { label: 'mine' });
            }
            cell.addEventListener('click', () => reveal(r, c));
            cell.addEventListener('contextmenu', (e) => { e.preventDefault(); toggleFlag(r, c); });
            // a finger has no right button, so holding still is the flag
            if (window.TOUCH) TOUCH.longPress(cell, () => toggleFlag(r, c));
            gridEl.appendChild(cell);
        }
    }
    faceEl.addEventListener('click', reset);
    reset();
}

// ===================================================================
// paint.exe (draw + save png)
// ===================================================================
function openPaint() {
    const { body } = createAppWindow('untitled - paint', { icon: 'brush', width: 340 });
    const colors = ['#000000', '#808080', '#c0c0c0', '#ffffff', '#ff0000', '#ff8000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#800080', '#8b4513', '#0df259'];
    body.innerHTML = `
        <div class="paint-toolbar">
            <div class="paint-colors" id="paint-colors"></div>
            <label class="paint-size">size <input id="paint-size" type="range" min="1" max="24" value="4"></label>
            <button class="bevel-out paint-btn" id="paint-clear">clear</button>
            <button class="bevel-out paint-btn" id="paint-save">save png</button>
        </div>
        <canvas id="paint-canvas" class="bevel-in" width="320" height="240"></canvas>`;
    const canvas = body.querySelector('#paint-canvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineJoin = ctx.lineCap = 'round';
    let color = '#000000', size = 4, drawing = false;

    const swatches = body.querySelector('#paint-colors');
    colors.forEach((c, i) => {
        const b = document.createElement('button');
        b.className = 'paint-swatch' + (i === 0 ? ' selected' : '');
        b.style.background = c;
        b.onclick = () => {
            color = c;
            swatches.querySelectorAll('.paint-swatch').forEach(s => s.classList.remove('selected'));
            b.classList.add('selected');
        };
        swatches.appendChild(b);
    });
    body.querySelector('#paint-size').addEventListener('input', e => { size = +e.target.value; });

    function pos(e) {
        const r = canvas.getBoundingClientRect();
        const cx = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
        const cy = (e.touches ? e.touches[0].clientY : e.clientY) - r.top;
        return { x: cx * (canvas.width / r.width), y: cy * (canvas.height / r.height) };
    }
    function start(e) { drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); e.preventDefault(); }
    function move(e) {
        if (!drawing) return;
        const p = pos(e);
        ctx.strokeStyle = color; ctx.lineWidth = size;
        ctx.lineTo(p.x, p.y); ctx.stroke();
        e.preventDefault();
    }
    function end() { drawing = false; }
    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);

    body.querySelector('#paint-clear').onclick = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); playSound('click'); };
    body.querySelector('#paint-save').onclick = () => {
        const a = document.createElement('a');
        a.download = 'mrhakan-masterpiece.png';
        a.href = canvas.toDataURL('image/png');
        a.click();
        showToast('paint.exe', 'masterpiece saved. put it in a museum');
        if (typeof unlockAchievement === 'function') unlockAchievement('painter');
        playSound('ding');
    };
}

// ===================================================================
// task manager (fake processes, real interactions)
// ===================================================================
function openTaskManager() {
    const { body, close } = createAppWindow('task manager', { icon: 'monitoring', width: 340 });
    let procs = [
        { name: 'winamp.exe', cpu: 12, mem: 4200, kill: () => { stopTrack && stopTrack(); } },
        { name: 'guestbook.exe', cpu: 3, mem: 1100, kill: () => showSection('home') },
        { name: 'shoutbox.exe', cpu: 5, mem: 900 },
        { name: 'trolls.dll', cpu: 42, mem: 6666, kill: () => { if (typeof trollInterval !== 'undefined') clearInterval(trollInterval); document.getElementById('effects-container').querySelectorAll('img').forEach(i => i.remove()); } },
        { name: 'vibes.sys', cpu: 88, mem: 13337 },
        { name: 'explorer.exe', cpu: 2, mem: 2400 },
        { name: 'clippy.exe', cpu: 1, mem: 300, kill: () => hideAssistant() }
    ];
    body.innerHTML = `
        <div class="tm-tabs">applications | <button class="tm-tab is-on" data-tab="processes">processes</button> | <button class="tm-tab" data-tab="performance">performance</button></div>
        <div id="tm-pane-processes">
            <div class="tm-header"><span>image name</span><span>cpu</span><span>mem</span></div>
            <div class="tm-list" id="tm-list"></div>
        </div>
        <div id="tm-pane-performance" hidden>
            <div class="tm-perf">
                <div class="tm-perf-cell">
                    <div class="tm-perf-cap">cpu usage history</div>
                    <canvas id="tm-cpu" class="tm-canvas bevel-in"></canvas>
                </div>
                <div class="tm-perf-cell">
                    <div class="tm-perf-cap">memory</div>
                    <canvas id="tm-mem" class="tm-canvas bevel-in"></canvas>
                </div>
                <div class="tm-perf-cell tm-perf-cell--split">
                    <div>
                        <div class="tm-perf-cap">load</div>
                        <canvas id="tm-ring" class="tm-canvas tm-canvas--ring bevel-in"></canvas>
                    </div>
                    <div class="tm-perf-grow">
                        <div class="tm-perf-cap">per process</div>
                        <canvas id="tm-bars" class="tm-canvas bevel-in"></canvas>
                    </div>
                </div>
            </div>
        </div>
        <div class="tm-footer">
            <span id="tm-count"></span>
            <button class="bevel-out tm-endbtn" id="tm-end">end task</button>
        </div>`;
    const listEl = body.querySelector('#tm-list');
    const countEl = body.querySelector('#tm-count');
    let selected = null;

    // the performance tab. the numbers are the same made-up ones the
    // process list shows — the point is that they are now drawn the way
    // a 1998 task manager drew them, scrolling right to left.
    const cpuTrack = Charts.track(60), memTrack = Charts.track(60);
    let scroll = 0, tab = 'processes';
    const totalCpu = () => Math.min(100, procs.reduce((s, p) => s + p.cpu, 0));
    const totalMem = () => procs.reduce((s, p) => s + p.mem, 0);
    const MEM_CEIL = 32768;   // 32 megs ought to be enough for anybody
    function paint() {
        if (tab !== 'performance') return;
        const cpu = totalCpu();
        Charts.history(body.querySelector('#tm-cpu'), {
            series: [{ points: cpuTrack.points, color: Charts.PALETTE.ink, fill: 'rgba(13,242,89,.35)' }],
            max: 100, scroll: scroll, label: cpu + '%  peak ' + Math.round(cpuTrack.peak()) + '%'
        });
        Charts.history(body.querySelector('#tm-mem'), {
            series: [{ points: memTrack.points, color: Charts.PALETTE.warn, fill: 'rgba(255,225,77,.25)' }],
            max: MEM_CEIL, scroll: scroll, rows: 3,
            label: Math.round(totalMem() / 1024) + 'M / 32M', labelColor: Charts.PALETTE.warn
        });
        Charts.ring(body.querySelector('#tm-ring'), {
            value: cpu, max: 100,
            color: cpu > 80 ? Charts.PALETTE.hot : cpu > 50 ? Charts.PALETTE.warn : Charts.PALETTE.ink
        });
        Charts.bars(body.querySelector('#tm-bars'), {
            items: procs.slice().sort((a, b) => b.cpu - a.cpu).slice(0, 5)
                .map(p => ({ label: p.name.replace(/\.(exe|dll|sys)$/, ''), value: p.cpu })),
            max: 100
        });
    }
    body.querySelectorAll('.tm-tab').forEach(btn => {
        btn.onclick = () => {
            tab = btn.dataset.tab;
            body.querySelectorAll('.tm-tab').forEach(b => b.classList.toggle('is-on', b === btn));
            body.querySelector('#tm-pane-processes').hidden = tab !== 'processes';
            body.querySelector('#tm-pane-performance').hidden = tab !== 'performance';
            playSound('click');
            paint();
            if (tab === 'performance') FX.reveal(body.querySelectorAll('.tm-perf-cell'), { each: 0.05 });
        };
    });

    function render() {
        listEl.innerHTML = '';
        procs.forEach((p, i) => {
            const row = document.createElement('div');
            row.className = 'tm-row' + (selected === i ? ' selected' : '');
            row.innerHTML = `<span>${escapeHtml(p.name)}</span><span>${p.cpu}%</span><span>${p.mem.toLocaleString()}K</span>`;
            row.onclick = () => { selected = i; render(); };
            listEl.appendChild(row);
        });
        countEl.textContent = `processes: ${procs.length}  cpu: ${totalCpu()}%`;
        paint();
    }
    body.querySelector('#tm-end').onclick = () => {
        if (selected == null || !procs[selected]) { showToast('task manager', 'select a process first bradar'); return; }
        const p = procs[selected];
        // vibes.sys is protected... UNLESS it's the last one standing. ending the
        // final process empties the list and unleashes the windows error remix.
        if (p.name === 'vibes.sys' && procs.length > 1) {
            playSound('error');
            showRetroDialog({ title: 'access denied', lines: ['cannot end vibes.sys.', 'this process is critical to the shithole.', '(kill everything else first if you dare)'], okLabel: 'fair enough' });
            return;
        }
        if (p.kill) p.kill();
        procs.splice(selected, 1);
        selected = null;
        playSound('click');
        render();
        if (procs.length === 0) {
            startSpartaRemix();
        } else {
            showToast('task manager', `${p.name} terminated`);
        }
    };
    // live-ish cpu jitter. the history ticks four times faster than the
    // list redraws, because a graph that moves once a second and a half
    // is not a graph, it is a slideshow.
    const jitter = setInterval(() => {
        procs.forEach(p => { if (p.name !== 'vibes.sys') p.cpu = Math.max(0, Math.min(99, p.cpu + Math.floor(Math.random() * 7) - 3)); });
        render();
    }, 1500);
    const ticker = setInterval(() => {
        cpuTrack.push(totalCpu());
        memTrack.push(totalMem());
        scroll += 4;
        paint();
    }, 380);
    const win = document.getElementById(`app-win-${appWinCount}`);
    if (win) { const orig = win._cleanup; win._cleanup = () => { clearInterval(jitter); clearInterval(ticker); orig && orig(); }; }
    render();
}

// ===================================================================
// troll assistant (clippy but cursed) — occasional tips
// ===================================================================
const assistantTips = [
    "it looks like you're trying to have fun. want me to stop that?",
    "psst... try the konami code. up up down down...",
    "click the visitor counter 5 times. trust me bradar.",
    "type 'party' anywhere. i dare you.",
    "did you sign the guestbook yet? DID YOU?",
    "press the maximize button on the window. what could go wrong?",
    "minesweeper is in the start menu. procrastinate responsibly.",
    "there's a paint app now. draw me something nice.",
    "type 'bsod' if you miss windows crashing.",
    "solitaire is in the start menu. your boss can't see you.",
    "jokerz 98 is a whole poker roguelike. it will eat your evening.",
    "there is a troll problem in the start menu. build towers, hold the gate.",
    "run defrag.exe and stare at it. that's the whole activity.",
    "press F3. it finds every single thing on this site.",
    "change your screensaver in display properties. mystify is the correct answer.",
    "i'm watching you browse. no reason."
];
let assistantTimer = null;
function initAssistant() {
    if (readDesktopPreference('assistant-off') === '1') return;
    assistantTimer = setTimeout(showAssistant, 25000);
}
function showAssistant() {
    if (document.getElementById('troll-assistant')) return;
    if (document.getElementById('boot-screen') || document.getElementById('screensaver') || document.body.classList.contains('concert-mode')) {
        assistantTimer = setTimeout(showAssistant, 15000); return;
    }
    const tip = assistantTips[Math.floor(Math.random() * assistantTips.length)];
    const el = document.createElement('div');
    el.id = 'troll-assistant';
    el.innerHTML = `
        <div class="assistant-bubble">
            <p>${escapeHtml(tip)}</p>
            <div class="assistant-actions">
                <button id="assistant-ok">ok ok</button>
                <button id="assistant-off">go away forever</button>
            </div>
        </div>
        <img src="src/emoj/xdtroll.png" alt="assistant" class="assistant-troll">`;
    document.body.appendChild(el);
    playSound('balloon');
    el.querySelector('#assistant-ok').onclick = () => { hideAssistant(); assistantTimer = setTimeout(showAssistant, 45000); };
    el.querySelector('#assistant-off').onclick = () => { saveDesktopPreference('assistant-off', '1'); hideAssistant(); showToast('clippy.exe', 'fine. i never liked you either'); };
    el.querySelector('.assistant-troll').onclick = () => { el.querySelector('.assistant-troll').classList.add('spin'); playSound('click'); };
}
function hideAssistant() {
    document.getElementById('troll-assistant')?.remove();
}

// ===================================================================
// WINDOWS ERROR REMIX ("this is sparta" but made of XP error sounds)
// triggered when every process is ended in task manager.
// recreates the classic youtube meme: the error sound chopped into a
// rhythmic beat while error dialogs cascade across the screen in sync.
// ===================================================================
let spartaCtx = null, spartaBuffer = null, spartaActive = false;
let spartaTimers = [], spartaSources = [], spartaGain = null, spartaZ = 9000;

async function loadSpartaBuffer() {
    if (spartaBuffer) return spartaBuffer;
    spartaCtx = spartaCtx || new (window.AudioContext || window.webkitAudioContext)();
    const res = await fetch(win98Sounds.error);
    const arr = await res.arrayBuffer();
    spartaBuffer = await spartaCtx.decodeAudioData(arr);
    return spartaBuffer;
}

async function startSpartaRemix() {
    if (spartaActive) return;
    spartaActive = true;

    let buffer = null;
    try { buffer = await loadSpartaBuffer(); } catch (e) { buffer = null; }
    if (spartaCtx && spartaCtx.state === 'suspended') { try { await spartaCtx.resume(); } catch (e) { } }
    if (spartaCtx) {
        spartaGain = spartaCtx.createGain();
        spartaGain.gain.value = 0.42;
        spartaGain.connect(spartaCtx.destination);
    }

    document.body.classList.add('sparta-mode');
    if (typeof unlockAchievement === 'function') unlockAchievement('sparta');

    // steady rhythm of the REAL windows error sound (natural pitch, no melody).
    // each beat plays the error sound and pops an error dialog on screen.
    const beat = 0.42;   // seconds between error sounds
    const count = 26;    // how many error hits total
    const audioStart = spartaCtx ? spartaCtx.currentTime + 0.12 : 0;

    for (let i = 0; i < count; i++) {
        const t = i * beat;
        // schedule the audio at natural pitch
        if (buffer && spartaCtx) {
            const src = spartaCtx.createBufferSource();
            src.buffer = buffer;
            src.connect(spartaGain);
            try { src.start(audioStart + t); } catch (e) { }
            spartaSources.push(src);
        } else {
            // fallback: plain HTMLAudio at natural pitch
            spartaTimers.push(setTimeout(() => {
                if (!spartaActive || !soundEnabled) return;
                const a = new Audio(win98Sounds.error);
                a.volume = 0.35;
                a.play().catch(() => { });
            }, t * 1000 + 120));
        }
        // spawn a cascading error dialog on each beat + a small screen kick
        spartaTimers.push(setTimeout(() => {
            if (!spartaActive) return;
            spawnSpartaError();
            document.body.classList.add('sparta-kick');
            setTimeout(() => document.body.classList.remove('sparta-kick'), 100);
        }, t * 1000 + 120));
    }

    const total = count * beat * 1000 + 700;
    spartaTimers.push(setTimeout(stopSpartaRemix, total));

    spartaEscHandler = (e) => { if (e.key === 'Escape') stopSpartaRemix(); };
    document.addEventListener('keydown', spartaEscHandler);
}

const spartaMessages = [
    'A fatal exception 0E has occurred', 'vibes.sys is not responding',
    'Illegal operation: too much swag', 'C:\\ is on fire', 'kernel panic: too lit',
    'Error 404: chill not found', 'Windows', 'not enough RAM for these vibes',
    'stack overflow of pure energy', 'CRITICAL_PROCESS_DIED', 'the trolls escaped',
    'This program has performed an illegal operation'
];
function spawnSpartaError() {
    if (document.querySelectorAll('.sparta-error').length > 55) return;
    const el = document.createElement('div');
    el.className = 'sparta-error bevel-out';
    const w = 240, h = 120;
    el.style.left = `${Math.random() * Math.max(0, window.innerWidth - w)}px`;
    el.style.top = `${Math.random() * Math.max(0, window.innerHeight - h - 40)}px`;
    el.style.transform = `rotate(${(Math.random() * 10 - 5).toFixed(1)}deg)`;
    el.style.zIndex = ++spartaZ;
    const msg = spartaMessages[Math.floor(Math.random() * spartaMessages.length)];
    el.innerHTML = `
        <div class="sparta-error-title">Error<span class="sparta-error-x">✕</span></div>
        <div class="sparta-error-body">
            <span class="sparta-error-icon">✕</span>
            <span>${escapeHtml(msg)}</span>
        </div>
        <div class="sparta-error-buttons">
            <button class="bevel-out">OK</button>
            <button class="bevel-out">Cancel</button>
        </div>`;
    // clicking any button removes this popup; if it's the last, stop the madness
    el.querySelectorAll('button, .sparta-error-x').forEach(b => b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        el.remove();
        if (spartaActive && document.querySelectorAll('.sparta-error').length === 0) stopSpartaRemix();
    }));
    document.body.appendChild(el);
}

let spartaEscHandler = null;
function stopSpartaRemix() {
    if (!spartaActive) return;
    spartaActive = false;
    spartaTimers.forEach(clearTimeout); spartaTimers = [];
    spartaSources.forEach(s => { try { s.stop(); } catch (e) { } }); spartaSources = [];
    if (spartaEscHandler) { document.removeEventListener('keydown', spartaEscHandler); spartaEscHandler = null; }
    document.body.classList.remove('sparta-mode', 'sparta-kick');
    document.querySelectorAll('.sparta-error').forEach(e => e.remove());
    showToast('system', 'vibes.sys restored. that was close bradar');
    playSound('startup');
}


// ===== daily games & apps catalog =====
let playgroundCatalog = [];
let playgroundFilter = 'all';

async function fetchPlaygroundCatalog() {
    try {
        const res = await fetch('data/playground.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error('catalog http ' + res.status);
        const data = await res.json();
        playgroundCatalog = Array.isArray(data) ? data : [];
        renderPlaygroundCatalog();
    } catch (err) {
        console.error('games & apps catalog:', err);
        const grid = document.getElementById('playground-grid');
        if (grid) grid.innerHTML = '<div class="col-span-full bg-[#ffffe1] border border-black p-3 text-black font-pixel text-xs">could not load data/playground.json</div>';
    }
}

function setPlaygroundFilter(type) {
    playgroundFilter = ['game', 'app'].includes(type) ? type : 'all';
    document.querySelectorAll('.playground-filter').forEach(btn => {
        const active = btn.dataset.playgroundFilter === playgroundFilter;
        btn.classList.toggle('bevel-in', active);
        btn.classList.toggle('bevel-out', !active);
    });
    renderPlaygroundCatalog();
}

function playgroundEscape(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
}

function getVisiblePlaygroundItems() {
    const query = (document.getElementById('playground-search')?.value || '').trim().toLowerCase();
    return playgroundCatalog
        .filter(item => playgroundFilter === 'all' || item.type === playgroundFilter)
        .filter(item => !query || [item.name, item.description, item.type, ...(item.tags || [])].join(' ').toLowerCase().includes(query))
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(a.name).localeCompare(String(b.name)));
}

function launchRandomPlayground() {
    const visible = getVisiblePlaygroundItems();
    if (!visible.length) {
        if (typeof showToast === 'function') showToast('playground', 'nothing to launch with the current filter');
        return;
    }
    const item = visible[Math.floor(Math.random() * visible.length)];
    if (item.app && appActions()[item.app]) { startMenuAction(item.app); return; }
    window.open(item.url, '_blank', 'noopener,noreferrer');
}

function renderPlaygroundCatalog() {
    const grid = document.getElementById('playground-grid');
    if (!grid) return;
    const visible = getVisiblePlaygroundItems();

    const count = document.getElementById('playground-count');
    if (count) {
        const games = playgroundCatalog.filter(x => x.type === 'game').length;
        const apps = playgroundCatalog.filter(x => x.type === 'app').length;
        count.textContent = visible.length + ' shown · ' + games + ' games · ' + apps + ' apps';
    }

    if (!visible.length) {
        grid.innerHTML = '<div class="col-span-full bg-[#ffffe1] border border-black p-4 text-black font-pixel text-xs">nothing matched that filter bradar.</div>';
        return;
    }

    grid.innerHTML = visible.map(item => {
        const kind = item.type === 'game' ? 'GAME' : 'APP';
        const tags = (item.tags || []).slice(0, 3).map(t =>
            '<span class="bg-black text-[#0df259] px-1 py-[2px] text-[9px] font-pixel">' + playgroundEscape(t) + '</span>'
        ).join('');
        const launchClass = 'mt-3 text-center bg-retro-gray bevel-out active:translate-y-[1px] px-3 py-2 text-black font-header font-bold text-sm';
        const launch = item.app && appActions()[item.app]
            ? '<button type="button" data-playground-app="' + playgroundEscape(item.app) + '" class="' + launchClass + '">launch game ▸</button>'
            : '<a href="' + playgroundEscape(item.url) + '" target="_blank" rel="noopener" class="' + launchClass + '">launch ' + (item.type === 'game' ? 'game' : 'app') + ' ↗</a>';
        return '<article class="bg-[#f0f0f0] border-2 border-black shadow-[3px_3px_0_#808080] p-3 flex flex-col min-h-[190px]">' +
            '<div class="flex items-start gap-2">' +
              '<div class="pg-icon">' + icon(item.icon, { size: 32, fallback: item.type === 'game' ? 'gamepad' : 'toolbox' }) + '</div>' +
              '<div class="min-w-0 flex-1"><div class="flex items-center gap-2 flex-wrap">' +
                '<h3 class="font-header font-bold text-black text-lg leading-tight">' + playgroundEscape(item.name) + '</h3>' +
                '<span class="text-[9px] font-pixel border border-black bg-retro-gray px-1">' + kind + '</span>' +
              '</div><div class="font-pixel text-[10px] text-gray-600 mt-1">' + playgroundEscape(item.date || '') + '</div></div>' +
            '</div>' +
            '<p class="text-black font-body text-sm leading-snug mt-3 flex-1">' + playgroundEscape(item.description || '') + '</p>' +
            '<div class="flex flex-wrap gap-1 mt-3">' + tags + '</div>' +
            launch +
          '</article>';
    }).join('');
    grid.querySelectorAll('[data-playground-app]').forEach(button => {
        button.addEventListener('click', () => startMenuAction(button.dataset.playgroundApp));
    });
}

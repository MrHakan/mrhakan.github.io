// ===================================================================
// programs.js — minesweeper, paint and the task manager
//
// Three accessories from the start menu that the desktop does not need
// to paint itself. They used to sit in index.js and ride along with
// every first visit; js/lazy.js stands in for them now and fetches this
// file the first time one is opened. They still lean on index.js for
// createAppWindow, playSound, showToast and the rest, which is always
// there by the time anybody can click.
// ===================================================================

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
    // js/charts.js draws this tab and nothing else, so it comes down with
    // the first task manager. The window opens without waiting for it and
    // the history starts once it is here.
    let cpuTrack = null, memTrack = null;
    const charts = () => {
        if (!window.Charts) return false;
        if (!cpuTrack) { cpuTrack = Charts.track(60); memTrack = Charts.track(60); }
        return true;
    };
    if (!window.Charts && window.LAZY) window.LAZY.load('js/charts.js').then(() => paint(), () => { });
    let scroll = 0, tab = 'processes';
    const totalCpu = () => Math.min(100, procs.reduce((s, p) => s + p.cpu, 0));
    const totalMem = () => procs.reduce((s, p) => s + p.mem, 0);
    const MEM_CEIL = 32768;   // 32 megs ought to be enough for anybody
    function paint() {
        if (tab !== 'performance' || !charts()) return;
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
        if (!charts()) return;
        cpuTrack.push(totalCpu());
        memTrack.push(totalMem());
        scroll += 4;
        paint();
    }, 380);
    const win = document.getElementById(`app-win-${appWinCount}`);
    if (win) { const orig = win._cleanup; win._cleanup = () => { clearInterval(jitter); clearInterval(ticker); orig && orig(); }; }
    render();
}

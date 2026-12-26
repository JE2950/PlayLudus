/* Ludus game styles: the same questions played as an arcade game instead of answer buttons.
   Every style plays one question at a time. The game shows the question and its answers as targets;
   when a pupil reaches, flies into or whacks an answer, the game calls onPick(index). Whoever runs the game
   marks it (the teacher's board in a live game, the pupil's own device in homework) and calls result().
   The game never knows the right answer until result() tells it, so a live game keeps answers off devices.

   const g = GAMES.mount(element, 'maze', { onPick(i) {} });
   g.question({ q, image, answers });   g.result({ right, correctIndex, choice, gain, lockMs, note });
   g.pause(true|false);  g.destroy(); */
(function () {
  'use strict';
  const L = window.LB;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STYLES = {
    quiz:  { name: 'Quiz',         about: 'Answer buttons, as now.' },
    maze:  { name: 'Maze chase',   about: 'Run to the corner with the right answer. Don’t get caught by the ghosts.' },
    plane: { name: 'Airplane',     about: 'Steer up and down to fly into the right answer.' },
    mole:  { name: 'Whack-a-mole', about: 'Moles pop up holding answers. Whack the right one.' },
    tower: { name: 'Tower defence', about: 'Right answers build towers and keep them firing. Hold back the invaders.' },
    type:    { name: 'Type the answer', about: 'Type the answer. Spelling counts; accents and capitals don’t.', words: true },
    anagram: { name: 'Anagram',         about: 'Put the jumbled letters in order to spell the answer.', words: true },
    hangman: { name: 'Hangman',         about: 'Guess the answer one letter at a time. Six wrong letters and it’s over.', words: true },
    find:    { name: 'Find the match',  about: 'Six answers on the board. Tap the one that matches each question.', board: true },
    pairs:   { name: 'Matching pairs',  about: 'Turn over two cards at a time to find each question and its answer.', board: true }
  };
  const ARCADE = ['maze', 'plane', 'mole', 'tower'], WORD = ['type', 'anagram', 'hangman'], BOARD = ['find', 'pairs'];
  /* Drawn pictures for the games (assets/games). A page can supply them itself in window.GAME_ART. */
  const IMG = {};
  const art = name => {
    if (!IMG[name]) { const im = new Image(); im.src = (window.GAME_ART && window.GAME_ART[name]) || 'assets/games/' + name + '.webp'; IMG[name] = im; }
    return IMG[name].complete && IMG[name].naturalWidth ? IMG[name] : null;
  };
  const flyer = () => ({ latin: 'chariot', french: 'balloon' })[window.THEME && THEME.current] || 'biplane';
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const palette = () => ({ ink: css('--ink') || '#1d2433', paper: css('--paper') || '#f3efe6', surface: css('--surface') || '#fff', sunk: css('--sunk') || '#e8e2d6',
    line: css('--line') || '#d6cebf', accent: css('--accent') || '#002664', good: css('--good') || '#16936b', bad: css('--bad') || '#c7392b',
    a: [css('--a1') || '#c7392b', css('--a2') || '#1f6fb5', css('--a3') || '#16936b', css('--a4') || '#c98a2b'] });

  function mount(el, style, opts) {
    if (WORD.includes(style)) return mountWord(el, style, opts);
    if (BOARD.includes(style)) return mountMatch(el, style, opts);
    if (style === 'tower') return mountTower(el, opts);
    const make = { maze: Maze, plane: Plane, mole: Mole }[style];
    if (!make) return null;
    el.innerHTML = `<div class="arc arc-${style}">
      <div class="arc-q" aria-live="polite"></div>
      <div class="arc-field"><canvas></canvas><div class="arc-toks"></div><div class="arc-msg" aria-live="assertive"></div></div>
      <div class="arc-ctrl"></div>
      <p class="arc-help hint"></p></div>`;
    const root = el.firstElementChild, field = root.querySelector('.arc-field'), cv = field.querySelector('canvas'), ctx = cv.getContext('2d');
    const toksEl = field.querySelector('.arc-toks'), msg = field.querySelector('.arc-msg'), qEl = root.querySelector('.arc-q');
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, paused = false, dead = false;
    const S = { q: null, waiting: false, toks: [], pal: palette() };
    function size() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = field.clientWidth;
      // Fit the game in the window below where it starts, leaving room for the controls underneath
      const top = field.getBoundingClientRect().top + window.scrollY, below = root.querySelector('.arc-ctrl').offsetHeight + root.querySelector('.arc-help').offsetHeight + 40;
      const avail = window.innerHeight - Math.min(top, window.innerHeight * 0.5) - below;
      H = Math.round(Math.max(240, Math.min(avail, W * (style === 'mole' ? 0.72 : 0.62), 560)));
      field.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      game.resize && game.resize(W, H);
    }
    const api = {
      root, field, ctx, msg, get W() { return W; }, get H() { return H; }, S,
      pick(i) { if (S.waiting || paused || !S.q) return; S.waiting = true; S.picked = i; S.toks.forEach((t, j) => t.el.classList.toggle('picked', j === i)); opts.onPick(i); },
      ctrl(html) { root.querySelector('.arc-ctrl').innerHTML = html; },
      help(t) { root.querySelector('.arc-help').textContent = t; }
    };
    const game = make(api);
    function frame(t) {
      if (dead) return;
      const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
      if (!paused) game.step(paused || S.frozen ? 0 : dt, t / 1000);
      game.draw(t / 1000);
      S.toks.forEach(k => { if (k.x != null) k.el.style.transform = `translate(${Math.round(k.x - k.el.offsetWidth / 2)}px,${Math.round(k.y - k.el.offsetHeight / 2)}px)`; k.el.style.opacity = k.hide ? 0 : 1; });
      raf = requestAnimationFrame(frame);
    }
    const onKey = e => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || dead) return;
      if (game.key && game.key(e)) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    const ro = new ResizeObserver(size); ro.observe(field);
    size(); raf = requestAnimationFrame(frame);
    api.help(game.help);
    return {
      question(q) {
        S.q = q; S.waiting = false; S.picked = null; S.frozen = false; msg.className = 'arc-msg'; msg.innerHTML = '';
        qEl.innerHTML = L.qHTML(q);
        toksEl.innerHTML = q.answers.map((a, j) => `<button class="arc-tok a${j}" data-i="${j}" tabindex="-1"><span class="key">${THEME.keyLabel(j)}</span><span class="t">${L.ansHTML(a)}</span></button>`).join('');
        S.toks = [...toksEl.children].map((b, j) => ({ el: b, j, x: null, y: null, hide: false }));
        S.toks.forEach(t => t.el.addEventListener('click', () => game.tap ? game.tap(t.j) : null));
        if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([qEl, toksEl]).catch(() => {});
        game.round(q);
      },
      result(r) {
        S.frozen = true;
        S.toks.forEach((t, j) => { t.el.classList.toggle('right', j === r.correctIndex); t.el.classList.toggle('wrong', !r.right && j === r.choice); });
        msg.className = 'arc-msg show ' + (r.right ? 'good' : 'bad');
        msg.innerHTML = r.right ? `<b>${esc(r.note || 'Correct!')}</b>` : `<b>${esc(r.note || 'Not quite')}</b><span>It was ${S.q ? L.ansHTML(S.q.answers[r.correctIndex]) : ''}</span>`;
        game.result && game.result(r);
      },
      pause(on) { paused = !!on; tune(); },
      destroy() { dead = true; song.pause(); song.removeAttribute('src'); document.removeEventListener('pointerdown', kick); document.removeEventListener('keydown', kick); cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); el.innerHTML = ''; }
    };
  }

  /* ---------- Maze chase ---------- */
  const MAZE = [
    '###############',
    '#A....#.#....B#',
    '#.###.....###.#',
    '#.#...###...#.#',
    '#.#.#.....#.#.#',
    '#.....#P#.....#',
    '#.#.#.....#.#.#',
    '#.#...###...#.#',
    '#.###.....###.#',
    '#C....#.#....D#',
    '###############'];
  function Maze(api) {
    const cols = MAZE[0].length, rows = MAZE.length;
    const wall = (x, y) => !MAZE[y] || MAZE[y][x] === undefined || MAZE[y][x] === '#';
    const zones = [[1, 1], [13, 1], [1, 9], [13, 9]];
    const start = [7, 5], ghostStart = [[7, 1], [7, 9]];
    let cell = 30, ox = 0, oy = 0;
    const me = { x: 7, y: 5, dir: [0, 0], want: [0, 0] }, ghosts = [{ x: 7, y: 1, dir: [0, 1] }, { x: 7, y: 9, dir: [0, -1] }];
    let caughtUntil = 0, n = 4, speedUp = 0;
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    function reset() {
      Object.assign(me, { x: start[0], y: start[1], dir: [0, 0], want: [0, 0] });
      ghosts.forEach((g, i) => Object.assign(g, { x: ghostStart[i][0], y: ghostStart[i][1], dir: [0, i ? -1 : 1], wait: 1.2 }));
    }
    let side = 0;   // width of the answer columns beside the maze
    function place() {
      api.S.toks.forEach((t, j) => {
        const z = zones[j]; if (!z) { t.hide = true; return; }
        const right = z[0] > 7, bottom = z[1] > 5;
        t.el.style.maxWidth = (side - 12) + 'px';
        const w = Math.min(t.el.offsetWidth || side, side - 12);
        t.x = right ? ox + cols * cell + 6 + w / 2 : ox - 6 - w / 2;
        t.y = oy + (z[1] + 0.5) * cell + (bottom ? -4 : 4);
      });
    }
    // Distances to the pupil, worked out across the maze for the ghosts
    function bfs(tx, ty) {
      const d = Array.from({ length: rows }, () => Array(cols).fill(1e9)); d[ty][tx] = 0; const q = [[tx, ty]];
      while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (!wall(nx, ny) && d[ny][nx] > d[y][x] + 1) { d[ny][nx] = d[y][x] + 1; q.push([nx, ny]); } } }
      return d;
    }
    // Each actor moves from the centre of one square to the next and only chooses a new direction on arriving.
    function moveActor(o, sp, choose) {
      let left = sp;
      if (!o.dir[0] && !o.dir[1]) { o.x = Math.round(o.x); o.y = Math.round(o.y); choose(o); if (!o.dir[0] && !o.dir[1]) return; }
      while (left > 1e-9) {
        const tx = o.dir[0] > 0 ? Math.floor(o.x + 1e-6) + 1 : o.dir[0] < 0 ? Math.ceil(o.x - 1e-6) - 1 : o.x;
        const ty = o.dir[1] > 0 ? Math.floor(o.y + 1e-6) + 1 : o.dir[1] < 0 ? Math.ceil(o.y - 1e-6) - 1 : o.y;
        const dist = Math.abs(tx - o.x) + Math.abs(ty - o.y);
        if (left < dist) { o.x += o.dir[0] * left; o.y += o.dir[1] * left; return; }
        o.x = tx; o.y = ty; left -= dist;
        choose(o);
        if (!o.dir[0] && !o.dir[1]) return;
      }
    }
    const g = {
      help: 'Arrow keys or WASD to move. On a tablet, swipe on the maze or use the arrows. Reach the corner with the right answer.',
      resize(W, H) {
        side = Math.min(220, Math.max(110, W * 0.24));
        cell = Math.floor(Math.min((W - 2 * side) / cols, (H - 12) / rows));
        ox = Math.round((W - cell * cols) / 2); oy = Math.round((H - cell * rows) / 2); place();
      },
      round(q) { n = q.answers.length; reset(); place(); speedUp = Math.min(0.6, speedUp + 0.03); },
      result() {},
      key(e) {
        const k = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] }[e.key];
        if (!k) return false; if (e.type === 'keydown') me.want = k; return true;
      },
      step(dt, t) {
        if (!dt || api.S.waiting) return;
        if (caughtUntil > t) return;
        if (caughtUntil && caughtUntil <= t) { caughtUntil = 0; api.msg.className = 'arc-msg'; reset(); }
        if (me.want[0] === -me.dir[0] && me.want[1] === -me.dir[1] && (me.want[0] || me.want[1])) me.dir = me.want;   // turning back works at once
        moveActor(me, dt * 4.6, o => {
          if (o.want[0] || o.want[1]) { if (!wall(o.x + o.want[0], o.y + o.want[1])) o.dir = o.want; }
          if (wall(o.x + o.dir[0], o.y + o.dir[1])) o.dir = [0, 0];
        });
        // Reached an answer corner
        const zi = zones.findIndex(z => Math.abs(me.x - z[0]) < 0.35 && Math.abs(me.y - z[1]) < 0.35);
        if (zi >= 0 && zi < n) { api.pick(zi); return; }
        const d = bfs(Math.round(me.x), Math.round(me.y));
        ghosts.forEach((gh, i) => {
          if (gh.wait > 0) { gh.wait -= dt; return; }
          moveActor(gh, dt * (3.0 + speedUp + i * 0.25), o => {
            const opts = DIRS.filter(([dx, dy]) => !wall(o.x + dx, o.y + dy) && !(dx === -o.dir[0] && dy === -o.dir[1]));
            const all = opts.length ? opts : DIRS.filter(([dx, dy]) => !wall(o.x + dx, o.y + dy));
            all.sort((a, b) => d[o.y + a[1]][o.x + a[0]] - d[o.y + b[1]][o.x + b[0]]);
            o.dir = Math.random() < (i ? 0.35 : 0.2) ? all[Math.floor(Math.random() * all.length)] : all[0];
          });
          if (Math.hypot(gh.x - me.x, gh.y - me.y) < 0.6) {
            caughtUntil = t + 1.2;
            api.msg.className = 'arc-msg show bad'; api.msg.innerHTML = '<b>Caught!</b><span>Back to the middle.</span>';
          }
        });
      },
      draw(t) {
        const c = api.ctx, P = api.S.pal;
        c.clearRect(0, 0, api.W, api.H);
        c.fillStyle = P.surface; c.fillRect(ox, oy, cell * cols, cell * rows);
        zones.forEach((z, j) => { if (j < n) { c.fillStyle = P.a[j]; c.globalAlpha = 0.28 + 0.12 * Math.sin(t * 3 + j); c.fillRect(ox + z[0] * cell, oy + z[1] * cell, cell, cell); c.globalAlpha = 1; } });
        c.fillStyle = P.accent;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (wall(x, y)) {
          const r = Math.max(2, cell * 0.22);
          c.beginPath(); c.roundRect(ox + x * cell + 1, oy + y * cell + 1, cell - 2, cell - 2, r); c.fill();
        }
        // each answer's number in its corner, and a line out to its label
        zones.forEach((z, j) => { if (j < n) { c.fillStyle = P.a[j]; c.font = `700 ${Math.round(cell * 0.5)}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(THEME.keyLabel(j), ox + z[0] * cell + cell / 2, oy + z[1] * cell + cell / 2); } });
        // the pupil
        const px = ox + (me.x + 0.5) * cell, py = oy + (me.y + 0.5) * cell, mouth = 0.25 + 0.2 * Math.abs(Math.sin(t * 10));
        const ang = Math.atan2(me.dir[1], me.dir[0] || (me.dir[1] ? 0 : 1));
        c.fillStyle = P.a[3]; c.beginPath(); c.moveTo(px, py); c.arc(px, py, cell * 0.4, ang + mouth, ang + Math.PI * 2 - mouth); c.closePath(); c.fill();
        // the ghosts
        ghosts.forEach((gh, i) => {
          const gx = ox + (gh.x + 0.5) * cell, gy = oy + (gh.y + 0.5) * cell, r = cell * 0.4;
          c.fillStyle = i ? '#7b4bb5' : P.bad;
          c.beginPath(); c.arc(gx, gy - r * 0.15, r, Math.PI, 0); c.lineTo(gx + r, gy + r * 0.8);
          for (let k = 0; k < 4; k++) c.lineTo(gx + r - (k + 0.5) * r / 2, gy + r * (k % 2 ? 0.8 : 0.5));
          c.lineTo(gx - r, gy + r * 0.8); c.closePath(); c.fill();
          c.fillStyle = '#fff'; c.beginPath(); c.arc(gx - r * 0.35, gy - r * 0.2, r * 0.25, 0, 7); c.arc(gx + r * 0.35, gy - r * 0.2, r * 0.25, 0, 7); c.fill();
          c.fillStyle = '#111'; c.beginPath(); c.arc(gx - r * 0.3, gy - r * 0.15, r * 0.11, 0, 7); c.arc(gx + r * 0.4, gy - r * 0.15, r * 0.11, 0, 7); c.fill();
        });
      }
    };
    // Swipes and the on-screen arrows
    let sx = 0, sy = 0;
    api.field.addEventListener('touchstart', e => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; }, { passive: true });
    api.field.addEventListener('touchmove', e => { const p = e.touches[0], dx = p.clientX - sx, dy = p.clientY - sy; if (Math.hypot(dx, dy) > 24) { me.want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; sx = p.clientX; sy = p.clientY; } e.preventDefault(); }, { passive: false });
    api.ctrl(`<div class="dpad"><button data-d="0,-1" aria-label="Up">▲</button><button data-d="-1,0" aria-label="Left">◀</button><button data-d="1,0" aria-label="Right">▶</button><button data-d="0,1" aria-label="Down">▼</button></div>`);
    api.root.querySelectorAll('.dpad button').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); me.want = b.dataset.d.split(',').map(Number); }));
    return g;
  }

  /* ---------- Airplane (a sun chariot for Latin, a balloon for French, a biplane otherwise) ---------- */
  function Plane(api) {
    let lanes = 4, laneY = [], items = [], speed = 0, n = 4, clouds = [];
    const me = { x: 0, y: 0, tx: 0, ty: 0 };
    const wave = () => {
      const order = L.shuffle([...Array(n).keys()]);
      items = order.map((j, k) => ({ j, lane: k, x: api.W + 60 + Math.random() * api.W * 0.35 }));
    };
    const size = () => Math.max(80, Math.min(api.H * 0.34, 170));
    const laneOf = y => { let b = 0; laneY.forEach((ly, k) => { if (Math.abs(ly - y) < Math.abs(laneY[b] - y)) b = k; }); return b; };
    const g = {
      help: 'Drag your finger or move the mouse to fly, or use the arrow keys. Fly into the right answer.',
      resize(W, H) {
        laneY = [...Array(lanes).keys()].map(k => H * (k + 0.5) / lanes);
        if (!me.x) { me.x = me.tx = W * 0.14; me.y = me.ty = laneY[Math.min(1, lanes - 1)]; }
        me.tx = Math.min(me.tx, W * 0.5); me.ty = Math.max(20, Math.min(H - 20, me.ty));
        clouds = Array.from({ length: 6 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 0.4 + Math.random() * 0.6 }));
      },
      round(q) { n = q.answers.length; lanes = n; g.resize(api.W, api.H); speed = Math.min(api.W / 3.2, api.W / 5.5 + (speed ? 6 : 0)); wave(); },
      key(e) {
        const up = ['ArrowUp', 'w', 'W'].includes(e.key), down = ['ArrowDown', 's', 'S'].includes(e.key), lr = ['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(e.key);
        if (e.type !== 'keydown') return up || down || lr;
        if (up || down) { me.ty = laneY[Math.max(0, Math.min(lanes - 1, laneOf(me.ty) + (up ? -1 : 1)))]; return true; }
        if (lr) { me.tx = Math.max(api.W * 0.08, Math.min(api.W * 0.5, me.tx + (/Left|a|A/.test(e.key) ? -60 : 60))); return true; }
        return false;
      },
      step(dt) {
        if (!dt) return;
        const k = Math.min(1, dt * 9);
        me.x += (me.tx - me.x) * k; me.y += (me.ty - me.y) * k;
        clouds.forEach(c => { c.x -= dt * speed * 0.3 * c.s; if (c.x < -80) { c.x = api.W + 40; c.y = Math.random() * api.H; } });
        if (api.S.waiting) return;
        const half = size() * 0.36;
        items.forEach(it => {
          it.x -= dt * speed;
          const t = api.S.toks[it.j]; if (!t) return;
          t.x = it.x; t.y = laneY[it.lane];
          const w = t.el.offsetWidth, h = t.el.offsetHeight;
          if (Math.abs(it.x - me.x) < w / 2 + half && Math.abs(laneY[it.lane] - me.y) < h / 2 + half * 0.6) api.pick(it.j);
        });
        if (items.length && items.every(it => it.x < -api.W * 0.25)) wave();
      },
      draw(t) {
        const c = api.ctx, P = api.S.pal, sub = window.THEME && THEME.current;
        const sky = c.createLinearGradient(0, 0, 0, api.H);
        sky.addColorStop(0, sub === 'latin' ? '#d9c8f0' : '#bfe0f5'); sky.addColorStop(1, sub === 'latin' ? '#f6f0fb' : '#eef7fc');
        c.fillStyle = sky; c.fillRect(0, 0, api.W, api.H);
        c.fillStyle = 'rgba(255,255,255,.85)';
        clouds.forEach(cl => { c.beginPath(); c.ellipse(cl.x, cl.y, 46 * cl.s, 16 * cl.s, 0, 0, 7); c.ellipse(cl.x + 22 * cl.s, cl.y - 9 * cl.s, 26 * cl.s, 14 * cl.s, 0, 0, 7); c.fill(); });
        c.strokeStyle = 'rgba(0,0,0,.06)'; c.setLineDash([6, 10]);
        laneY.forEach(ly => { c.beginPath(); c.moveTo(0, ly); c.lineTo(api.W, ly); c.stroke(); }); c.setLineDash([]);
        const im = art(flyer()), sz = size(), bob = Math.sin(t * 4) * 3;
        c.save(); c.translate(me.x, me.y + bob); c.rotate(Math.max(-0.25, Math.min(0.25, (me.ty - me.y) * 0.006)));
        if (im) { const s2 = sz / Math.max(im.width, im.height); c.drawImage(im, -im.width * s2 / 2, -im.height * s2 / 2, im.width * s2, im.height * s2); }
        else { c.fillStyle = P.accent; c.beginPath(); c.ellipse(0, 0, 34, 9, 0, 0, 7); c.fill(); }
        c.restore();
      }
    };
    api.ctrl('');
    // Follow the finger (while touching) or the mouse (while over the sky)
    const follow = e => {
      if (e.target.closest && e.target.closest('.arc-tok') && e.type === 'pointerdown') return;
      const r = api.field.getBoundingClientRect();
      me.tx = Math.max(api.W * 0.06, Math.min(api.W * 0.5, e.clientX - r.left)); me.ty = Math.max(20, Math.min(api.H - 20, e.clientY - r.top));
    };
    api.field.addEventListener('pointerdown', e => { follow(e); try { api.field.setPointerCapture(e.pointerId); } catch (x) {} });
    api.field.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure) follow(e); });
    return g;
  }

  /* ---------- Whack-a-mole ---------- */
  function Mole(api) {
    let holes = [], moles = [], n = 4, nextPop = 0, whack = null, clock = 0;
    const g = {
      help: 'Click or tap the mole holding the right answer, or press its number while it’s up.',
      resize(W, H) {
        const cols = 3, rows = 3, cw = W / cols, ch = (H - 10) / rows;
        holes = []; const rr = Math.min(cw * 0.3, H * 0.1); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) holes.push({ x: cw * (c + 0.5), y: H * (0.36 + 0.29 * r), r: rr });
      },
      round(q) { n = q.answers.length; moles = []; nextPop = clock + 0.3; whack = null; api.S.toks.forEach(t => { t.hide = true; t.x = -999; t.y = -999; }); },
      tap(j) { if (moles.some(m => m.j === j && m.up > 0.5)) { const m = moles.find(m => m.j === j); whack = { x: holes[m.h].x, y: holes[m.h].y, t: performance.now() / 1000 }; api.pick(j); } },
      key(e) {
        if (e.type !== 'keydown' || !/^[1-6]$/.test(e.key)) return false;
        g.tap(+e.key - 1); return true;
      },
      step(dt) {
        clock += dt;
        if (!dt) return;
        // pop a new mole now and then: at most three up, never the same answer twice at once
        if (!api.S.waiting && clock >= nextPop && moles.length < Math.min(3, n)) {
          const freeH = holes.map((_, i) => i).filter(i => !moles.some(m => m.h === i));
          const freeJ = [...Array(n).keys()].filter(j => !moles.some(m => m.j === j));
          if (freeH.length && freeJ.length) moles.push({ h: freeH[Math.floor(Math.random() * freeH.length)], j: freeJ[Math.floor(Math.random() * freeJ.length)], t: 0, life: 2.4 + Math.random() * 1.2, up: 0 });
          nextPop = clock + 0.45 + Math.random() * 0.6;
        }
        moles.forEach(m => {
          if (!api.S.waiting || m.j !== api.S.picked) m.t += dt;
          const rise = Math.min(1, m.t / 0.25), fall = Math.min(1, Math.max(0, (m.life - m.t) / 0.25));
          m.up = Math.min(rise, fall);
        });
        moles = moles.filter(m => m.t < m.life || (api.S.waiting && m.j === api.S.picked));
        api.S.toks.forEach(t => { const m = moles.find(m => m.j === t.j); if (m && m.up > 0.4) { const h = holes[m.h]; t.hide = false; t.x = h.x; t.y = h.y - h.r * (0.9 + 1.4 * m.up); } else t.hide = true; });
      },
      draw(now) {
        const c = api.ctx, mole = art('mole'), hammer = art('hammer');
        c.fillStyle = '#9cc27a'; c.fillRect(0, 0, api.W, api.H);
        c.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 40; i++) c.fillRect((i * 97) % api.W, (i * 53) % api.H, 3, 8);
        holes.forEach((h, i) => {
          c.fillStyle = '#5b3d22'; c.beginPath(); c.ellipse(h.x, h.y, h.r * 1.05, h.r * 0.36, 0, 0, 7); c.fill();
          const m = moles.find(m => m.h === i);
          if (m && m.up > 0) {
            const w = h.r * 2.5, ht = mole ? w * mole.height / mole.width : w * 0.76;
            const top = h.y + h.r * 0.25 - ht * (0.15 + 0.85 * m.up);
            c.save(); c.beginPath(); c.rect(h.x - w, h.y - ht * 2, w * 2, ht * 2 + h.r * 0.3); c.clip();
            if (mole) c.drawImage(mole, h.x - w / 2, top, w, ht);
            else { c.fillStyle = '#8a5a35'; c.beginPath(); c.ellipse(h.x, top + ht * 0.5, w * 0.3, ht * 0.45, 0, 0, 7); c.fill(); }
            c.restore();
          }
        });
        if (whack && now - whack.t < 0.45) {
          const k = Math.min(1, (now - whack.t) / 0.18), sz = holes[0] ? holes[0].r * 2.6 : 90;
          c.save(); c.translate(whack.x + sz * 0.35, whack.y - sz * 0.55); c.rotate(-0.2 - 0.9 * (1 - k));
          if (hammer) c.drawImage(hammer, -sz / 2, -sz / 2, sz, sz * hammer.height / hammer.width);
          c.restore();
        }
      }
    };
    api.field.addEventListener('pointerdown', e => {
      const r = api.field.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const m = moles.find(m => { const h = holes[m.h]; return m.up > 0.5 && Math.abs(x - h.x) < h.r * 0.9 && y > h.y - h.r * 2.2 && y < h.y + h.r * 0.3; });
      if (m) g.tap(m.j);
    });
    api.ctrl('');
    return g;
  }

  /* ---------- Word games: Type the answer, Anagram, Hangman ----------
     opts.onType(text) sends a typed answer; opts.onLetter(letter) a Hangman guess, answered by letter({ shape, misses, hit }). */
  function mountWord(el, style, opts) {
    el.innerHTML = `<div class="arc wordg wordg-${style}"><div class="arc-q" aria-live="polite"></div>
      <div class="word-area"><div class="word-play"></div><div class="arc-msg" aria-live="assertive"></div></div><p class="arc-help hint"></p></div>`;
    const root = el.firstElementChild, qEl = root.querySelector('.arc-q'), play = root.querySelector('.word-play'), msg = root.querySelector('.arc-msg');
    let S = { q: null, waiting: false, dead: false };
    const help = { type: 'Type the answer and press Enter.', anagram: 'Click the letters in order, or type them. Backspace takes the last one back.', hangman: 'Click a letter or type it. Six wrong letters and the question is lost.' }[style];
    root.querySelector('.arc-help').textContent = help;
    const send = text => { if (S.waiting || !S.q) return; S.waiting = true; play.classList.add('sent'); opts.onType(text); };
    let anag = null;
    function draw() {
      const q = S.q;
      if (style === 'type') {
        play.innerHTML = `<form class="type-form" autocomplete="off"><input class="in word-in" id="word-in" maxlength="80" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Your answer" placeholder="Type the answer"><button class="btn primary">Check</button></form>`;
        const f = play.querySelector('form'), inp = play.querySelector('input');
        f.addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (v) { inp.disabled = true; send(v); } });
        setTimeout(() => inp.focus(), 30);
      } else if (style === 'anagram') {
        const lengths = q.lengths && q.lengths.length ? q.lengths : [q.letters.length];
        anag = { tiles: q.letters.map((c, i) => ({ c, i, used: false })), slots: [] };
        lengths.forEach((n, w) => { for (let k = 0; k < n; k++) anag.slots.push({ w, tile: null }); });
        renderAnag();
      } else if (style === 'hangman') renderHang(q.shape, q.misses || []);
    }
    function renderAnag() {
      const words = []; anag.slots.forEach((s2, k) => { (words[s2.w] = words[s2.w] || []).push([s2, k]); });
      play.innerHTML = `<div class="ana-slots">${words.map(ws => `<span class="ana-word">${ws.map(([s2, k]) => `<button class="ana-slot ${s2.tile ? 'full' : ''}" data-slot="${k}" aria-label="${s2.tile ? 'Take back ' + esc(s2.tile.c) : 'Empty'}">${s2.tile ? esc(s2.tile.c) : ''}</button>`).join('')}</span>`).join('')}</div>
        <div class="ana-tiles">${anag.tiles.map((t, k) => `<button class="ana-tile" data-tile="${k}" ${t.used ? 'disabled' : ''}>${esc(t.c)}</button>`).join('')}</div>
        <button class="btn ghost small ana-clear">Clear</button>`;
    }
    function anagPut(k) {
      const t = anag.tiles[k], slot = anag.slots.find(s2 => !s2.tile); if (!t || t.used || !slot || S.waiting) return;
      t.used = true; slot.tile = t; renderAnag();
      if (anag.slots.every(s2 => s2.tile)) {
        const words = []; anag.slots.forEach(s2 => { words[s2.w] = (words[s2.w] || '') + s2.tile.c; });
        send(words.join(' '));
      }
    }
    function anagBack(k) { const s2 = k == null ? [...anag.slots].reverse().find(x => x.tile) : anag.slots[k]; if (!s2 || !s2.tile || S.waiting) return; s2.tile.used = false; s2.tile = null; renderAnag(); }
    const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    function renderHang(shape, misses) {
      const m = misses.length;
      const parts = ['<line x1="20" y1="150" x2="120" y2="150"/>', '<line x1="45" y1="150" x2="45" y2="15"/><line x1="45" y1="15" x2="105" y2="15"/><line x1="105" y1="15" x2="105" y2="35"/>', '<circle cx="105" cy="48" r="13"/>', '<line x1="105" y1="61" x2="105" y2="100"/>', '<line x1="105" y1="72" x2="88" y2="88"/><line x1="105" y1="72" x2="122" y2="88"/>', '<line x1="105" y1="100" x2="90" y2="128"/><line x1="105" y1="100" x2="120" y2="128"/>'];
      const tried = new Set([...misses, ...shape.filter(c => /\p{L}/u.test(c)).map(c => L.foldLetter(c))]);
      play.innerHTML = `<div class="hang-top"><svg class="hang-pic" viewBox="0 0 140 160" aria-label="${m} of 6 wrong letters">${parts.slice(0, m).join('')}</svg>
        <div><div class="hang-shape">${shape.map(c => c === ' ' ? '<span class="hang-gap"></span>' : `<span class="hang-c ${c === '_' ? 'blank' : ''}">${c === '_' ? '' : esc(c)}</span>`).join('')}</div>
        <p class="hint" style="margin:6px 0 0">${m ? `Wrong: ${misses.map(esc).join(' ')} · ${6 - m} left` : '6 wrong letters allowed'}</p></div></div>
        <div class="hang-keys">${ROWS.map(r => `<div>${[...r].map(c => `<button class="hang-key ${misses.includes(c) ? 'miss' : tried.has(c) ? 'hit' : ''}" data-key="${c}" ${tried.has(c) ? 'disabled' : ''}>${c}</button>`).join('')}</div>`).join('')}</div>`;
    }
    play.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.tile != null) anagPut(+b.dataset.tile);
      else if (b.dataset.slot != null) anagBack(+b.dataset.slot);
      else if (b.classList.contains('ana-clear')) { anag.slots.forEach(s2 => { if (s2.tile) { s2.tile.used = false; s2.tile = null; } }); renderAnag(); }
      else if (b.dataset.key && !S.waiting) { b.disabled = true; opts.onLetter(b.dataset.key); }
    });
    const onKey = e => {
      if (S.dead || !S.q || S.waiting || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement && document.activeElement.tagName; if (tag === 'INPUT') return;
      if (style === 'anagram') {
        if (e.key === 'Backspace') { e.preventDefault(); anagBack(); return; }
        const k = anag && anag.tiles.findIndex(t => !t.used && L.foldLetter(t.c) === L.foldLetter(e.key));
        if (e.key.length === 1 && k >= 0) { e.preventDefault(); anagPut(k); }
      } else if (style === 'hangman' && /^\p{L}$/u.test(e.key)) {
        const c = L.foldLetter(e.key), b = play.querySelector(`[data-key="${c}"]`);
        if (b && !b.disabled) { e.preventDefault(); b.disabled = true; opts.onLetter(c); }
      }
    };
    document.addEventListener('keydown', onKey);
    return {
      question(q) {
        S = { q, waiting: false, dead: false }; play.classList.remove('sent'); msg.className = 'arc-msg'; msg.innerHTML = '';
        qEl.innerHTML = L.qHTML(q);
        if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([qEl]).catch(() => {});
        draw();
      },
      letter(r) { if (S.q && r) { S.q.shape = r.shape; S.q.misses = r.misses; renderHang(r.shape, r.misses); } },
      result(r) {
        S.waiting = true;
        if (style === 'hangman' && r.answer) renderHang([...String(r.answer).trim()], (S.q && S.q.misses) || []);
        msg.className = 'arc-msg show ' + (r.right ? 'good' : 'bad');
        const ans = esc(String(r.answer || '').trim());
        msg.innerHTML = r.right ? `<b>${esc(r.note || 'Correct!')}</b>${r.typed && r.exact === false ? `<span>Answer: <b class="plain">${ans}</b></span>` : ''}` : `<b>${esc(r.note || 'Not quite')}</b><span>It was <b class="plain">${ans}</b></span>`;
      },
      pause() {},
      destroy() { S.dead = true; document.removeEventListener('keydown', onKey); el.innerHTML = ''; }
    };
  }

  /* ---------- Matching games: Find the match, Matching pairs ----------
     question({ board: { items: [{ q, image }], answers: [answer], done: [itemIndex] } }); opts.onMatch(item, ans);
     matchResult({ item, ans, right, ... }) after each pair is marked. */
  function mountMatch(el, style, opts) {
    el.innerHTML = `<div class="arc matchg matchg-${style}"><div class="arc-q" aria-live="polite"></div>
      <div class="word-area"><div class="match-play"></div><div class="arc-msg" aria-live="assertive"></div></div><p class="arc-help hint"></p></div>`;
    const root = el.firstElementChild, qEl = root.querySelector('.arc-q'), play = root.querySelector('.match-play'), msg = root.querySelector('.arc-msg');
    root.querySelector('.arc-help').textContent = style === 'find' ? 'Tap or click the answer that matches the question at the top.' : 'Turn over two cards. A question and its answer stay face up.';
    let B = null, cur = 0, busy = false, open = [], cards = [], dead = false, msgT = 0;
    const flash = (good, html, ms = 900) => { clearTimeout(msgT); msg.className = 'arc-msg show ' + (good ? 'good' : 'bad'); msg.innerHTML = html; msgT = setTimeout(() => { msg.className = 'arc-msg'; }, ms); };
    const typeset = () => { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([root]).catch(() => {}); };
    function nextPrompt() {
      const left = B.items.map((_, i) => i).filter(i => !B.done.includes(i));
      if (!left.length) { qEl.innerHTML = '<span class="hint">Well done. Next board coming…</span>'; return; }
      if (!left.includes(cur)) cur = left[0];
      qEl.innerHTML = L.qHTML(B.items[cur]);
    }
    function drawFind() {
      play.innerHTML = `<div class="find-grid">${B.answers.map((a, j) => `<button class="find-ans a${j % 4} ${B.taken.includes(j) ? 'gone' : ''}" data-ans="${j}" ${B.taken.includes(j) ? 'disabled' : ''}>${L.ansHTML(a)}</button>`).join('')}</div>`;
      nextPrompt(); typeset();
    }
    function drawPairs() {
      play.innerHTML = `<div class="pair-grid">${cards.map((c, k) => `<button class="pair-card ${c.up || c.done ? 'up' : ''} ${c.done ? 'done' : ''} ${c.kind}" data-card="${k}" aria-label="${c.up || c.done ? '' : 'Face-down card'}">
        <span class="pc-back" aria-hidden="true"></span><span class="pc-face">${c.kind === 'q' ? L.qHTML(B.items[c.i]) : L.ansHTML(B.answers[c.i])}</span></button>`).join('')}</div>`;
      typeset();
    }
    play.addEventListener('click', e => {
      if (busy || dead || !B) return;
      const fa = e.target.closest('[data-ans]'), pc = e.target.closest('[data-card]');
      if (fa && style === 'find') { busy = true; fa.classList.add('picked'); B.pending = +fa.dataset.ans; opts.onMatch(cur, +fa.dataset.ans); }
      if (pc && style === 'pairs') {
        const c = cards[+pc.dataset.card]; if (c.up || c.done) return;
        c.up = true; open.push(c); drawPairs();
        if (open.length === 2) {
          const [a, b] = open;
          if (a.kind === b.kind) { busy = true; setTimeout(() => { a.up = b.up = false; open = []; busy = false; drawPairs(); }, 900); return; }
          const qc = a.kind === 'q' ? a : b, ac = a.kind === 'q' ? b : a;
          busy = true; B.pending = { qc, ac }; opts.onMatch(qc.i, ac.i);
        }
      }
    });
    return {
      multi: true,
      question(q) {
        B = { ...q.board, taken: [], done: (q.board.done || []).slice() };
        busy = false; open = []; cur = 0; msg.className = 'arc-msg';
        if (style === 'find') drawFind();
        else {
          cards = L.shuffle([...B.items.map((_, i) => ({ kind: 'q', i })), ...B.answers.map((_, i) => ({ kind: 'a', i }))]);
          qEl.innerHTML = '<span class="qlabel">Find the pairs</span>'; drawPairs();
        }
      },
      matchResult(r) {
        if (!B) return;
        if (style === 'find') {
          if (r.right) { B.done.push(r.item); B.taken.push(r.ans); flash(true, `<b>${r.fish ? 'Found it!' : 'Correct! +' + (r.gain || 0)}</b>`, 700); }
          else flash(false, `<b>Not quite</b><span>Try another</span>`, 1100);
          setTimeout(() => { busy = false; drawFind(); }, r.right ? 250 : (r.lockMs || 1100));
        } else {
          const { qc, ac } = B.pending || {};
          if (r.right && qc) { qc.done = ac.done = true; open = []; busy = false; B.done.push(r.item); flash(true, `<b>${r.gain ? 'Pair! +' + r.gain : 'Pair!'}</b>`, 700); drawPairs(); }
          else setTimeout(() => { if (qc) qc.up = false; if (ac) ac.up = false; open = []; busy = false; drawPairs(); }, 1000);
        }
      },
      result() {}, pause() {},
      destroy() { dead = true; clearTimeout(msgT); el.innerHTML = ''; }
    };
  }

  /* ---------- Tower defence ----------
     Invaders march along a road. Right answers earn coins to build and upgrade towers, and keep every tower
     powered for a few more seconds: stop answering and the towers fall silent, so the questions never stop. */
  const TD = {
    POWER_PER: 8, POWER_MAX: 24, COINS: 25, START_COINS: 100, LIVES: 15, MAXLV: 15,
    W: 1000, H: 560,
    PATH: [[-40, 120], [230, 120], [230, 330], [470, 330], [470, 110], [720, 110], [720, 420], [380, 470], [150, 470], [150, 545]],
    PADS: [[120, 230], [340, 220], [340, 430], [590, 220], [600, 40], [830, 230], [600, 520], [830, 470], [260, 540], [40, 380]],
    // Five kinds of tower. Each levels up to 15 and changes its look at levels 6 and 11.
    TOWERS: [
      { cost: 50, range: 175, rate: 1.1, dmg: 1, kind: 'shot', about: 'Quick shots; 2 targets from level 6, 3 from level 11' },
      { cost: 90, range: 195, rate: 0.45, dmg: 2, splash: 75, kind: 'lob', about: 'Hits a whole group; bigger blast at level 11' },
      { cost: 70, range: 150, rate: 0.7, dmg: 0, slow: 0.45, kind: 'pulse', about: 'Slows invaders; hurts them too from level 11' },
      { cost: 110, range: 330, rate: 0.35, dmg: 6, kind: 'snipe', about: 'Long range, hits the toughest; more targets as it levels' },
      { cost: 100, range: 150, rate: 0, dmg: 0, boost: 0.3, kind: 'aura', about: 'Makes nearby towers fire faster' }
    ],
    // Powers cost coins and recharge after use
    POWERS: [
      { key: 'strike', cost: 60, cd: 25, drop: true, icon: '⚡', about: 'Drag onto the road: a blast hits every invader there' },
      { key: 'freeze', cost: 50, cd: 30, icon: '⏸️', about: 'Every invader stops for 5 seconds' },
      { key: 'frenzy', cost: 80, cd: 30, icon: '🔥', about: 'All towers fire twice as fast for 10 seconds' },
      { key: 'repair', cost: 70, cd: 45, icon: '🧱', about: '+5 lives' },
      { key: 'gold', cost: 40, cd: 40, icon: '💰', about: 'Your next 5 right answers earn double coins' }
    ],
    ENEMIES: [{ hp: 3, speed: 62, lives: 1, size: 58 }, { hp: 10, speed: 44, lives: 2, size: 70 }, { hp: 34, speed: 30, lives: 4, size: 96 }],
    THEMES: {
      latin:  { path: [[-26, 140], [814, 140], [869, 155], [902, 215], [869, 277], [814, 299], [104, 299], [65, 326], [51, 391], [72, 449], [130, 477], [586, 479], [684, 511], [775, 533], [817, 539]], pads: [[314, 67], [627, 67], [188, 215], [472, 215], [765, 215], [174, 381], [431, 384], [678, 378], [278, 564], [573, 564]], goal: '🏛️', name: 'the fort',
        towers: ['Archer tower', 'Catapult', 'Sacred geese', 'Scorpio', 'Eagle standard'], powers: ['Jupiter’s thunderbolt', 'Senate’s decree', 'Fury of Mars', 'Rebuild the walls', 'Golden aurei'],
        enemies: ['barbarians', 'a chieftain', 'a war elephant'], ground: '#b9c77d', ground2: '#a8b86c', road: '#d8c49a', edge: '#9c875c', shot: '#5a3b1c', lob: '#7d7468' },
      french: { path: [[-26, 140], [814, 140], [869, 155], [902, 215], [869, 277], [814, 299], [104, 299], [65, 326], [51, 391], [72, 449], [130, 477], [586, 479], [677, 505], [729, 521], [762, 524]], pads: [[314, 65], [627, 65], [188, 215], [471, 215], [764, 215], [174, 381], [430, 385], [678, 378], [277, 564], [573, 564]], goal: '🥐', name: 'the bistro',
        towers: ['Baguette baker', 'Cheese catapult', 'Mime', 'Champagne cannon', 'Accordion player'], powers: ['Pluie de croissants', 'La grève !', 'Double espresso', 'Réparations', 'Pourboire'],
        enemies: ['pigeons', 'a rat', 'a hungry tourist'], ground: '#c9d6a3', ground2: '#b8c891', road: '#cfc6bb', edge: '#8f857a', shot: '#d9a45b', lob: '#f2c94c' },
      castle: { path: [[-26, 140], [814, 140], [869, 155], [902, 215], [869, 277], [814, 299], [104, 299], [65, 326], [51, 391], [72, 449], [130, 477], [586, 479], [677, 501], [723, 521], [758, 531]], pads: [[314, 65], [605, 65], [188, 215], [471, 215], [764, 215], [174, 381], [430, 385], [661, 378], [277, 564], [552, 564]], goal: '🏰', name: 'the castle',
        towers: ['Archer tower', 'Cannon', 'Tar pot', 'Crossbowman', 'War drummer'], powers: ['Cannon volley', 'Drop the portcullis', 'Battle cry', 'Mend the walls', 'King’s treasure'],
        enemies: ['raiders', 'a knight', 'a battering ram'], ground: '#9fc07a', ground2: '#8fb06a', road: '#c9b48a', edge: '#8a7550', shot: '#5a3b1c', lob: '#333' }
    }
  };
  const tdTheme = () => ({ latin: 'latin', french: 'french' })[window.THEME && THEME.current] || 'castle';
  const tdTier = lv => (lv >= 11 ? 3 : lv >= 6 ? 2 : 1);
  // The picture for a tower at a level: falls back to the lower look until the higher one exists
  const tdArt = (th, type, lv) => { for (let t = tdTier(lv); t >= 1; t--) { const im = art(`td-${th}-t${type}${t > 1 ? '-' + t : ''}`); if (im) return im; } return null; };
  const tdSrc = name => (window.GAME_ART && window.GAME_ART[name]) || 'assets/games/' + name + '.webp';

  function mountTower(el, opts) {
    const th = tdTheme(), T = TD.THEMES[th];
    // A painted map (assets/games/td-<theme>-map.webp) brings its own road and build spots, measured in a 1000 x 667 frame
    const PATH = T.path || TD.PATH, PADS = T.pads || TD.PADS, MW = 1000, MH = T.path ? 667 : TD.H;
    el.innerHTML = `<div class="arc arc-tower td-${th}">
      <div class="td-hud"><span class="td-coins" title="Coins: earn them with right answers">🪙 <b>0</b></span><span class="td-lives" title="Lives">❤️ <b>0</b></span><span class="td-wave">Wave <b>1</b></span>
        <button class="td-mute" type="button" aria-pressed="false" title="Music on or off">♪</button>${opts.board ? '<button class="td-auto" type="button" aria-pressed="false" title="Spend the class’s coins automatically">Auto-build: off</button>' : ''}
        <span class="td-power" title="Power: each right answer keeps your towers firing for ${TD.POWER_PER} more seconds"><span class="td-pbar"><i></i></span><b>0s</b></span></div>
      <div class="td-main">
        <div class="arc-field td-field"><canvas></canvas><div class="td-menu" hidden></div><div class="arc-msg" aria-live="assertive"></div><div class="td-banner" aria-live="polite"></div>${opts.board ? '<ol class="td-feed" aria-live="polite"></ol><div class="td-top"></div>' : ''}</div>
        <aside class="td-side" aria-label="Towers and powers">
          <div class="td-tabs" role="tablist"><button role="tab" class="on" data-tab="towers">Towers</button><button role="tab" data-tab="powers">Powers</button></div>
          <div class="td-list"></div>
        </aside>
      </div>
      ${opts.board ? '' : '<div class="td-qa"><div class="arc-q" aria-live="polite"></div><div class="answers td-ans"></div></div>'}
      <p class="arc-help hint" ${opts.board ? 'hidden' : ''}>Each right answer earns ${TD.COINS} coins and powers your towers for ${TD.POWER_PER} seconds. Drag a tower onto a stone base (or tap a tower, then a base). Tap a tower on the map to level it up. Keys 1 to 4 answer.</p></div>`;
    const root = el.firstElementChild, field = root.querySelector('.td-field'), cv = field.querySelector('canvas'), ctx = cv.getContext('2d');
    const menu = field.querySelector('.td-menu'), msg = field.querySelector('.arc-msg'), banner = field.querySelector('.td-banner');
    const side = root.querySelector('.td-side'), list = root.querySelector('.td-list'), main = root.querySelector('.td-main');
    const qEl = root.querySelector('.arc-q') || document.createElement('div'), ansEl = root.querySelector('.td-ans') || document.createElement('div');
    if (opts.board) root.classList.add('td-board');
    const hudC = root.querySelector('.td-coins b'), hudL = root.querySelector('.td-lives b'), hudW = root.querySelector('.td-wave b'), hudP = root.querySelector('.td-power b'), pbar = root.querySelector('.td-pbar i');
    let W = 0, H = 0, k = 1, dpr = 1, raf = 0, last = 0, paused = false, dead = false, msgT = 0, bannerT = 0, tab = 'towers';
    /* Music: the subject's game track, the same one live games play. Each device remembers mute. */
    const MUTE = 'quizapp.tdMuted', muteBtn = root.querySelector('.td-mute');
    let muted = false; try { muted = localStorage.getItem(MUTE) === '1'; } catch (e) {}
    const song = new Audio((window.THEME && THEME.music && THEME.music(THEME.current, 'game')) || 'assets/music/classic.mp3');
    song.loop = true; song.volume = 0.35;
    song.addEventListener('error', () => { if (!/classic\.mp3$/.test(song.src)) { song.src = 'assets/music/classic.mp3'; if (!muted && !paused) song.play().catch(() => {}); } });
    if (opts.music === false) muteBtn.hidden = true;   // live games: music plays from the teacher's laptop only
    const tune = () => { if (opts.music === false) { song.pause(); return; } muteBtn.setAttribute('aria-pressed', String(muted)); muteBtn.textContent = muted ? '♪ off' : '♪'; muteBtn.classList.toggle('off', muted); if (muted || paused || dead) song.pause(); else song.play().catch(() => {}); };
    muteBtn.addEventListener('click', () => { muted = !muted; try { localStorage.setItem(MUTE, muted ? '1' : '0'); } catch (e) {} tune(); });
    // Browsers only start sound after a tap: try now, and again on the first tap or key
    const kick = () => { tune(); document.removeEventListener('pointerdown', kick); document.removeEventListener('keydown', kick); };
    document.addEventListener('pointerdown', kick); document.addEventListener('keydown', kick);
    const S = {
      q: null, waiting: false, coins: TD.START_COINS, lives: TD.LIVES, power: TD.POWER_PER, streak: 0,
      wave: 0, spawnLeft: [], spawnT: 0, gap: 3, enemies: [], towers: PADS.map(() => null), shots: [], pops: [], t: 0, fell: 0,
      sel: null, drag: null, freezeT: 0, frenzyT: 0, goldN: 0, cds: {}, recent: [], inBreak: false, tally: {}
    };
    // Path lengths, so an enemy's place is one number: how far it has walked
    const segs = []; let total = 0;
    for (let i = 1; i < PATH.length; i++) { const [x1, y1] = PATH[i - 1], [x2, y2] = PATH[i], len = Math.hypot(x2 - x1, y2 - y1); segs.push({ x1, y1, x2, y2, len, at: total }); total += len; }
    const posAt = d => { for (const s of segs) if (d <= s.at + s.len) { const f = (d - s.at) / s.len; return { x: s.x1 + (s.x2 - s.x1) * f, y: s.y1 + (s.y2 - s.y1) * f, dx: s.x2 - s.x1 }; } const s = segs[segs.length - 1]; return { x: s.x2, y: s.y2, dx: 1 }; };

    function size() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      // The sidebar sits beside the map on wide screens and under it on narrow ones
      const wide = root.clientWidth >= 720;
      main.classList.toggle('stack', !wide);
      const full = wide ? root.clientWidth - side.offsetWidth - 10 : root.clientWidth;
      const qa = root.querySelector('.td-qa'), top = field.getBoundingClientRect().top + window.scrollY, below = (qa ? qa.offsetHeight + 60 : opts.board ? 30 : 60) + (wide ? 0 : side.offsetHeight);
      const avail = opts.board ? (opts.full ? window.innerHeight - 90 : window.innerHeight * 0.55) : Math.max(window.innerHeight * 0.45, window.innerHeight - Math.min(top, window.innerHeight * 0.4) - below);
      H = Math.round(Math.max(200, Math.min(full * MH / MW, avail)));
      // The field takes the map's own shape, so there are no empty bands at the sides
      W = Math.round(Math.min(full, H * MW / MH));
      field.style.width = W + 'px';
      k = Math.min(W / MW, H / MH);
      field.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      if (wide) side.style.height = H + 'px'; else side.style.height = '';
    }
    const ox = () => (W - MW * k) / 2, oy = () => (H - MH * k) / 2;
    const toMap = (cx, cy) => ({ x: (cx - ox()) / k, y: (cy - oy()) / k });
    const toScreen = (x, y) => ({ x: ox() + x * k, y: oy() + y * k });

    let lastSide = '';
    function hud() {
      hudC.textContent = S.coins; hudL.textContent = S.lives; hudW.textContent = Math.max(1, S.wave);
      hudP.textContent = Math.ceil(S.power) + 's'; pbar.style.width = (100 * S.power / TD.POWER_MAX) + '%';
      root.classList.toggle('td-off', S.power <= 0);
      // Grey out what can't be afforded; show powers recharging
      const key = S.coins + '|' + S.sel + '|' + tab + '|' + TD.POWERS.map(p => Math.ceil(S.cds[p.key] || 0)).join(',');
      if (key !== lastSide) { lastSide = key; sideState(); }
    }
    function say(html, good, ms) { msg.className = 'arc-msg show ' + (good ? 'good' : 'bad'); msg.innerHTML = html; clearTimeout(msgT); msgT = setTimeout(() => { msg.className = 'arc-msg'; }, ms || 1300); }
    function shout(text, ms) { banner.textContent = text; banner.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => banner.classList.remove('show'), ms || 1800); }

    /* Waves: more invaders each wave, tougher ones from wave 2, a big one every fifth wave */
    function nextWave() {
      S.wave++;
      const n = S.wave, ls = [];
      for (let i = 0; i < 5 + 2 * n; i++) ls.push(0);
      for (let i = 0; i < Math.floor((n - 1) * 1.2); i++) ls.splice(2 + Math.floor(Math.random() * ls.length), 0, 1);
      if (n % 5 === 0) for (let i = 0; i < n / 5; i++) ls.push(2);
      S.inBreak = false; S.spawnLeft = ls; S.spawnT = 0.5; S.gap = Math.max(0.4, 1.05 - n * 0.04) * (diff() < 1 ? 1.2 : 1);
      shout(`Wave ${n}${n % 5 === 0 ? ': here comes ' + T.enemies[2] + '!' : ''}`);
    }
    // Difficulty follows the last ten answers: gentler below 60% right, tougher above 90%
    const diff = () => { const r = S.recent; if (r.length < 6) return 1; const a = r.reduce((n, x) => n + x, 0) / r.length; return a < 0.6 ? 0.75 : a > 0.9 ? 1.2 : 1; };
    const note = right => { S.recent.push(right ? 1 : 0); if (S.recent.length > 10) S.recent.shift(); };
    function spawn(type) {
      const e = TD.ENEMIES[type], hp = Math.max(1, Math.round(e.hp * (1 + 0.2 * (S.wave - 1)) * (S.wave > 15 ? 1 + 0.04 * (S.wave - 15) : 1) * diff()));
      S.enemies.push({ type, d: 0, hp, max: hp, speed: e.speed * (1 + Math.min(0.45, S.wave * 0.02)), slowT: 0, bob: Math.random() * 6 });
    }
    function lose(e) {
      S.lives -= TD.ENEMIES[e.type].lives;
      if (S.lives <= 0) {
        // The walls fall: clear the road, rebuild and try the wave again. Towers stay.
        S.enemies = []; S.shots = []; S.spawnLeft = []; S.lives = TD.LIVES; S.wave = Math.max(0, S.wave - 1); S.fell++; S.gap = 3; S.power = Math.max(S.power, TD.POWER_PER);
        shout(W < 560 ? 'They broke through! Rebuilding…' : `They broke through to ${T.name}! Rebuilding: keep answering to hold them off`, 2600);
        S.spawnT = 3.5;
      }
    }
    // Boosters nearby make a tower fire faster
    function boostAt(i) {
      let b = 0; const [x, y] = PADS[i];
      S.towers.forEach((o, j) => { if (o && j !== i && TD.TOWERS[o.type].kind === 'aura') { const r = TD.TOWERS[4].range * (1 + 0.03 * (o.level - 1)); if (Math.hypot(PADS[j][0] - x, PADS[j][1] - y) <= r) b = Math.max(b, TD.TOWERS[4].boost + 0.025 * (o.level - 1)); } });
      return b;
    }
    function stats(t, i) {
      const b = TD.TOWERS[t.type], lv = t.level - 1, boost = i == null ? 0 : boostAt(i);
      return { range: b.range * (1 + 0.03 * lv) * (boost ? 1.08 : 1), rate: b.rate * (1 + 0.07 * lv) * (1 + boost) * (S.frenzyT > 0 ? 2 : 1), dmg: b.dmg * (1 + 0.22 * lv), splash: b.splash ? b.splash * (1 + 0.02 * lv) : 0, slow: b.slow ? Math.min(0.75, b.slow + 0.02 * lv) : 0 };
    }
    const upCost = t => Math.round(TD.TOWERS[t.type].cost * (0.45 + 0.12 * t.level) / 5) * 5;
    const sellFor = t => { let v = TD.TOWERS[t.type].cost; for (let l = 1; l < t.level; l++) v += upCost({ type: t.type, level: l }); return Math.round(v * 0.6 / 5) * 5; };

    function step(dt) {
      S.t += dt;
      S.freezeT = Math.max(0, S.freezeT - dt); S.frenzyT = Math.max(0, S.frenzyT - dt);
      for (const k2 in S.cds) S.cds[k2] = Math.max(0, S.cds[k2] - dt);
      // Spawning
      if (!S.spawnLeft.length && !S.enemies.length) {
        // A short build break after each wave: the invaders wait, the questions carry on
        if (S.wave > 0 && !S.inBreak) { S.inBreak = true; S.gap = 6; shout(`Wave ${S.wave} held! Build break`, 1800); }
        S.gap -= dt; if (S.gap <= 0) nextWave();
      }
      else if (S.spawnLeft.length && !S.freezeT) { S.spawnT -= dt; if (S.spawnT <= 0) { spawn(S.spawnLeft.shift()); S.spawnT = S.gap; } }
      // Power drains only while invaders are on the road
      if (S.enemies.length) S.power = Math.max(0, S.power - dt);
      // Invaders walk (unless frozen)
      if (!S.freezeT) for (const e of S.enemies) {
        e.slowT = Math.max(0, e.slowT - dt);
        e.d += e.speed * (e.slowT > 0 ? 1 - e.slowF : 1) * dt;
        if (e.d >= total) { e.gone = true; lose(e); }
      }
      // Towers fire while powered
      if (S.power > 0) S.towers.forEach((t, i) => {
        if (!t) return;
        const b = TD.TOWERS[t.type];
        if (b.kind === 'aura') { t.cd -= dt; if (t.cd <= 0) { t.cd = 2.2; t.fire = 0.3; S.pops.push({ x: PADS[i][0], y: PADS[i][1], r: b.range * (1 + 0.03 * (t.level - 1)), t: 0.7, max: 0.7, ring: true, gold: true }); } return; }
        t.cd -= dt; if (t.cd > 0) return;
        const st = stats(t, i), [px, py] = PADS[i];
        const inRange = S.enemies.filter(e => !e.gone && e.hp > 0 && (p => Math.hypot(p.x - px, p.y - py) <= st.range)(posAt(e.d)));
        if (!inRange.length) return;
        t.cd = 1 / st.rate; t.fire = 0.25;
        const tier = tdTier(t.level);
        // Slowers: stronger with each look, and from level 11 they hurt as well
        if (b.kind === 'pulse') { inRange.forEach(e => { e.slowT = 1.4 + 0.3 * tier; e.slowF = st.slow; if (tier === 3) hit(e, 0.6 + 0.15 * (t.level - 1)); }); S.pops.push({ x: px, y: py, r: st.range, t: 0.5, max: 0.5, ring: true, tier }); return; }
        // Snipers pick the toughest invaders; the rest the ones furthest along. Quick shooters and snipers hit more targets with each look.
        const order = inRange.slice().sort(b.kind === 'snipe' ? (a, c) => c.hp - a.hp : (a, c) => c.d - a.d);
        const n = b.kind === 'shot' || b.kind === 'snipe' ? tier : 1;
        order.slice(0, n).forEach((tgt, k2) => {
          const p = posAt(tgt.d);
          t.face = p.x < px ? -1 : 1;
          S.shots.push({ x: px, y: py - 30, tgt, tx: p.x, ty: p.y, speed: b.kind === 'lob' ? 420 : b.kind === 'snipe' ? 1500 : 720, dmg: st.dmg, splash: st.splash * (tier === 3 ? 1.35 : 1), kind: b.kind, tier, sx: px, sy: py - 30, spin: Math.random() * 6, trail: [], delay: k2 * 0.06 });
        });
      });
      // Shots fly
      for (const s of S.shots) {
        if (s.delay > 0) { s.delay -= dt; continue; }
        s.spin += dt * 14; s.trail.push([s.x, s.y]); if (s.trail.length > (s.tier === 3 ? 9 : s.tier === 2 ? 5 : 3)) s.trail.shift();
        if (!s.tgt.gone && s.tgt.hp > 0) { const p = posAt(s.tgt.d); s.tx = p.x; s.ty = p.y; }
        const dx = s.tx - s.x, dy = s.ty - s.y, dist = Math.hypot(dx, dy), mv = s.speed * dt;
        if (dist <= mv) {
          s.done = true;
          if (s.splash) { S.enemies.forEach(e => { const p = posAt(e.d); if (Math.hypot(p.x - s.tx, p.y - s.ty) <= s.splash) hit(e, s.dmg); }); S.pops.push({ x: s.tx, y: s.ty, r: s.splash, t: 0.35, max: 0.35, ring: true, boom: true }); }
          else if (!s.tgt.gone) hit(s.tgt, s.dmg);
        } else { s.x += dx / dist * mv; s.y += dy / dist * mv; }
      }
      S.shots = S.shots.filter(s => !s.done);
      S.enemies = S.enemies.filter(e => !e.gone);
      S.towers.forEach(t => { if (t) t.fire = Math.max(0, t.fire - dt); });
      S.pops.forEach(p => { p.t -= dt; }); S.pops = S.pops.filter(p => p.t > 0);
    }
    function hit(e, dmg) { e.hp -= dmg; if (e.hp <= 0 && !e.gone) { e.gone = true; const p = posAt(e.d); S.pops.push({ x: p.x, y: p.y, t: 0.4, max: 0.4 }); } }

    function sprite(im, x, y, h, flip, alpha) {
      if (typeof im === 'string') im = art(im);
      if (!im) return false;
      const w = h * im.naturalWidth / im.naturalHeight;
      ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
      ctx.drawImage(im, -w / 2, -h, w, h); ctx.restore(); return true;
    }
    // Grass tufts, flowers and stones for the plain map, scattered once (away from the road and the stone bases)
    const deco = [];
    (function () {
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const nearRoad = (x, y) => segs.some(sg => { const t = Math.max(0, Math.min(1, ((x - sg.x1) * (sg.x2 - sg.x1) + (y - sg.y1) * (sg.y2 - sg.y1)) / (sg.len * sg.len))); return Math.hypot(x - (sg.x1 + t * (sg.x2 - sg.x1)), y - (sg.y1 + t * (sg.y2 - sg.y1))) < 46; });
      for (let i = 0; i < 140; i++) {
        const x = rnd() * MW, y = rnd() * MH;
        if (nearRoad(x, y) || PADS.some(([px, py]) => Math.hypot(px - x, py - y) < 44)) continue;
        deco.push({ x, y, kind: rnd() < 0.7 ? 'tuft' : rnd() < 0.6 ? 'flower' : 'stone', c: Math.floor(rnd() * 3), s: 0.7 + rnd() * 0.6 });
      }
    })();
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = T.ground2; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(ox(), oy()); ctx.scale(k, k);
      const mapIm = T.path && art('td-' + th + '-map');
      if (mapIm) ctx.drawImage(mapIm, 0, 0, MW, MH);
      else {
        ctx.fillStyle = T.ground; ctx.fillRect(0, 0, MW, MH);
        for (const d of deco) {
          if (d.kind === 'tuft') { ctx.strokeStyle = 'rgba(40,80,20,.28)'; ctx.lineWidth = 2.2; ctx.beginPath(); for (let j = -1; j <= 1; j++) { ctx.moveTo(d.x + j * 4 * d.s, d.y); ctx.lineTo(d.x + j * 7 * d.s, d.y - 9 * d.s); } ctx.stroke(); }
          else if (d.kind === 'flower') { ctx.fillStyle = ['#fff6d6', '#f7b2c4', '#f2d16b'][d.c]; for (let j = 0; j < 5; j++) { const a = j * 1.2566; ctx.beginPath(); ctx.arc(d.x + Math.cos(a) * 3.2 * d.s, d.y + Math.sin(a) * 3.2 * d.s, 2.4 * d.s, 0, 7); ctx.fill(); } }
          else { ctx.fillStyle = 'rgba(120,110,95,.45)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, 7 * d.s, 4.5 * d.s, 0.3, 0, 7); ctx.fill(); }
        }
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        const road = () => { ctx.beginPath(); PATH.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
        ctx.strokeStyle = T.edge; ctx.lineWidth = 64; road();
        ctx.strokeStyle = T.road; ctx.lineWidth = 52; road();
        const end = PATH[PATH.length - 1];
        ctx.font = '62px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(T.goal, end[0], end[1] + 10);
      }
      if (S.freezeT > 0) { ctx.fillStyle = 'rgba(170,210,255,.18)'; ctx.fillRect(0, 0, MW, MH); }
      if (S.inBreak && S.gap > 0) { ctx.font = '800 30px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.fillStyle = '#fff'; const tx = `Next wave in ${Math.ceil(S.gap)}`; ctx.strokeText(tx, MW / 2, MH - 40); ctx.fillText(tx, MW / 2, MH - 40); }
      const dragging = S.drag && S.drag.over, placing = S.drag || S.sel != null;
      // Range of the tower being placed
      if (S.drag && S.drag.type != null && S.drag.pad != null) { const [x, y] = PADS[S.drag.pad]; ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, TD.TOWERS[S.drag.type].range, 0, 7); ctx.fill(); ctx.stroke(); }
      if (S.drag && S.drag.power && S.drag.mx != null) { ctx.strokeStyle = 'rgba(255,200,60,.9)'; ctx.fillStyle = 'rgba(255,200,60,.18)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(S.drag.mx, S.drag.my, 130, 0, 7); ctx.fill(); ctx.stroke(); }
      // Pads and towers (back to front)
      const order = PADS.map((p, i) => i).sort((a, b) => PADS[a][1] - PADS[b][1]);
      for (const i of order) {
        const [x, y] = PADS[i], t = S.towers[i];
        if (!mapIm) {
          ctx.fillStyle = t ? '#b8ad9a' : '#cfc5b3'; ctx.strokeStyle = '#7d7262'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(x, y, 34, 12, 0, 0, 7); ctx.fill(); ctx.stroke();
        }
        if (!t) {
          const hot = placing && S.drag && S.drag.pad === i, pulse = placing ? 0.75 + 0.25 * Math.sin(S.t * 6) : 0.5 + 0.2 * Math.sin(S.t * 3 + i);
          ctx.strokeStyle = hot ? '#ffe27a' : `rgba(255,255,255,${pulse})`; ctx.lineWidth = hot ? 5 : 3; ctx.setLineDash(hot ? [] : [8, 6]); ctx.beginPath(); ctx.ellipse(x, y, 32, 16, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
          continue;
        }
        if (menu.dataset.pad == i) { const st = stats(t, i); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, st.range, 0, 7); ctx.fill(); ctx.stroke(); }
        const off = S.power <= 0, kick = t.fire > 0 ? 1 + t.fire * 0.2 : 1, h = (mapIm ? 80 : 92) * (1 + 0.1 * (tdTier(t.level) - 1));
        if (!sprite(tdArt(th, t.type, t.level), x, y + 6, h * kick, t.face < 0, off ? 0.55 : 1)) { ctx.fillStyle = ['#7a5230', '#6b6b6b', '#e8e2d0', '#5b4a3a', '#b8892b'][t.type]; ctx.fillRect(x - 18, y - 60, 36, 60); }
        if (S.frenzyT > 0 && !off) { ctx.fillStyle = `rgba(255,120,40,${0.25 + 0.15 * Math.sin(S.t * 12)})`; ctx.beginPath(); ctx.ellipse(x, y, 34, 14, 0, 0, 7); ctx.fill(); }
        // Level badge: gold from level 6, purple from level 11
        const tier = tdTier(t.level);
        ctx.fillStyle = ['#ffffff', '#f2c94c', '#8e5cd9'][tier - 1]; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x + 26, y + 10, 12, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = tier === 3 ? '#fff' : '#2a1c00'; ctx.font = '800 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.level, x + 26, y + 11);
        if (off) { ctx.font = '700 22px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 4; const z = 'z z', zy = y - h + 6 - (S.t * 8 % 10); ctx.strokeText(z, x + 26, zy); ctx.fillText(z, x + 26, zy); }
      }
      // Invaders
      const es = S.enemies.slice().sort((a, b) => posAt(a.d).y - posAt(b.d).y);
      for (const e of es) {
        const p = posAt(e.d), sz = TD.ENEMIES[e.type].size, bob = S.freezeT ? 0 : Math.abs(Math.sin(S.t * 8 + e.bob)) * 4;
        ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 10, sz * 0.32, 7, 0, 0, 7); ctx.fill();
        if (e.slowT > 0 || S.freezeT) { ctx.fillStyle = 'rgba(120,180,255,.4)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, sz * 0.4, 12, 0, 0, 7); ctx.fill(); }
        if (!sprite(`td-${th}-e${e.type}`, p.x, p.y + 12 - bob, sz, p.dx < 0)) { ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(p.x, p.y - sz / 3 - bob, sz / 3, 0, 7); ctx.fill(); }
        if (e.hp < e.max) { const w = sz * 0.6; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(p.x - w / 2, p.y - sz - 6, w, 7); ctx.fillStyle = e.hp / e.max > 0.4 ? '#3cb371' : '#e74c3c'; ctx.fillRect(p.x - w / 2 + 1, p.y - sz - 5, (w - 2) * Math.max(0, e.hp / e.max), 5); }
      }
      // Shots
      for (const s of S.shots) if (!(s.delay > 0)) drawShot(s);
      // Bursts
      for (const p of S.pops) {
        const f = p.t / p.max;
        if (p.ring) { ctx.strokeStyle = p.boom ? `rgba(255,170,60,${f})` : p.gold ? `rgba(255,215,90,${f * 0.8})` : p.tier === 3 ? `rgba(185,140,255,${f})` : `rgba(140,200,255,${f})`; ctx.lineWidth = p.boom ? 8 : 5; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.1 - f * 0.5), 0, 7); ctx.stroke(); }
        else { ctx.fillStyle = `rgba(255,255,255,${f})`; for (let j = 0; j < 6; j++) { const a = j * Math.PI / 3; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * (1 - f) * 30, p.y - 20 + Math.sin(a) * (1 - f) * 30, 5, 0, 7); ctx.fill(); } }
      }
      ctx.restore();
    }

    /* Projectiles: each tower throws its own thing, bigger and brighter at levels 6 and 11 */
    const TIERC = ['#ffffff', '#f2c94c', '#b98cff'];
    function drawShot(s) {
      const tier = s.tier || 1, a = Math.atan2(s.ty - s.y, s.tx - s.x);
      let lift = 0;
      if (s.kind === 'lob') { const f = 1 - Math.min(1, Math.hypot(s.tx - s.x, s.ty - s.y) / Math.max(1, Math.hypot(s.tx - s.sx, s.ty - s.sy))); lift = Math.sin(f * Math.PI) * 70; }
      // Trail
      if (tier > 1 || s.kind === 'snipe') s.trail.forEach(([x, y], j) => { const f = (j + 1) / s.trail.length; ctx.fillStyle = s.kind === 'lob' && tier === 3 ? `rgba(255,${120 + 80 * f | 0},40,${0.45 * f})` : `rgba(${tier === 3 ? '185,140,255' : '255,225,120'},${0.4 * f})`; ctx.beginPath(); ctx.arc(x, y - (s.kind === 'lob' ? lift * f : 0), (s.kind === 'lob' ? 6 : 3) * f + 1, 0, 7); ctx.fill(); });
      ctx.save(); ctx.translate(s.x, s.y - lift);
      if (tier === 3) { ctx.shadowColor = s.kind === 'lob' ? '#ff9a2e' : TIERC[2]; ctx.shadowBlur = 14; }
      if (s.kind === 'shot') {
        if (th === 'french') {
          // A spinning baguette (golden at the top level)
          ctx.rotate(s.spin); const L = 16 + 3 * tier;
          ctx.fillStyle = tier === 3 ? '#f7d35c' : tier === 2 ? '#e3a44f' : '#d9a45b'; ctx.strokeStyle = '#6b4218'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(0, 0, L, 4.5 + tier * 0.5, 0, 0, 7); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,245,220,.9)'; ctx.lineWidth = 1.5; for (let j = -1; j <= 1; j++) { ctx.beginPath(); ctx.moveTo(j * L / 2.5 - 3, -2); ctx.lineTo(j * L / 2.5 + 3, 2); ctx.stroke(); }
        } else {
          // An arrow: longer, with coloured flights, as it levels up
          ctx.rotate(a); const L = 18 + 4 * tier;
          ctx.strokeStyle = tier === 3 ? '#f2c94c' : '#6b4a2b'; ctx.lineWidth = 2 + tier * 0.6; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L * 0.6, 0); ctx.stroke();
          ctx.fillStyle = tier === 3 ? '#fff2b0' : '#cfd6dd'; ctx.beginPath(); ctx.moveTo(L * 0.6 + 7, 0); ctx.lineTo(L * 0.6 - 2, -4); ctx.lineTo(L * 0.6 - 2, 4); ctx.closePath(); ctx.fill();
          ctx.fillStyle = ['#e8e2d0', '#d64545', '#8e5cd9'][tier - 1]; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(-L - 6, -5); ctx.lineTo(-L + 4, 0); ctx.lineTo(-L - 6, 5); ctx.closePath(); ctx.fill();
        }
      } else if (s.kind === 'lob') {
        const R = 8 + 3 * tier;
        if (th === 'french') {
          // A wheel of cheese, then a bigger one, then a flaming one
          ctx.rotate(s.spin * 0.5); ctx.fillStyle = '#f2c94c'; ctx.strokeStyle = '#a07514'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#d9a52a'; [[-.35, -.3, .22], [.3, .1, .18], [-.1, .4, .14]].forEach(([u, v, w]) => { ctx.beginPath(); ctx.arc(u * R, v * R, w * R, 0, 7); ctx.fill(); });
        } else {
          // A stone (Rome) or a cannonball (castle), banded at level 6, ablaze at level 11
          const g = ctx.createRadialGradient(-R / 3, -R / 3, 1, 0, 0, R);
          if (tier === 3) { g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ff9a2e'); g.addColorStop(1, '#c2410c'); }
          else if (th === 'latin') { g.addColorStop(0, '#d8d2c6'); g.addColorStop(1, '#7d7468'); } else { g.addColorStop(0, '#6b6b6b'); g.addColorStop(1, '#1d1d1d'); }
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
          if (tier === 2) { ctx.strokeStyle = '#c9963a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, R - 1, 0, 7); ctx.stroke(); }
        }
      } else if (s.kind === 'snipe') {
        ctx.rotate(a);
        if (th === 'french') {
          // A champagne cork with a spray of fizz
          ctx.fillStyle = '#c9a46a'; ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-6, -5, 12, 10, 3) : ctx.rect(-6, -5, 12, 10); ctx.fill(); ctx.stroke();
          ctx.fillStyle = TIERC[tier - 1]; for (let j = 0; j < 3 + tier * 2; j++) { ctx.beginPath(); ctx.arc(-10 - j * 5, Math.sin(s.spin + j) * 4, 1.5 + tier * 0.4, 0, 7); ctx.fill(); }
        } else {
          // A heavy bolt
          ctx.strokeStyle = TIERC[tier - 1]; ctx.lineWidth = 3 + tier; ctx.beginPath(); ctx.moveTo(-30 - 6 * tier, 0); ctx.lineTo(10, 0); ctx.stroke();
          ctx.fillStyle = '#9aa4ad'; ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(8, -5); ctx.lineTo(8, 5); ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
    }

    function frame(t) {
      if (dead) return;
      const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
      if (!paused) { step(dt); autoBuild(dt); }
      draw(); hud();
      raf = requestAnimationFrame(frame);
    }

    /* The sidebar: towers to drag onto the map, and powers */
    function sideHTML() {
      if (tab === 'towers') return TD.TOWERS.map((b, j) => `<button class="td-card" data-type="${j}" title="${esc(b.about)}"><span class="td-cimg" style="background-image:url('${esc(tdSrc(`td-${th}-t${j}`))}')"></span><span class="td-cname">${esc(T.towers[j])}<small>${esc(b.about)}</small></span><b class="td-cost">🪙 ${b.cost}</b></button>`).join('');
      return TD.POWERS.map((p, j) => `<button class="td-card td-pw" data-power="${j}" title="${esc(p.about)}"><span class="td-cimg td-picon" data-icon="${p.icon}" style="background-image:url('${esc(tdSrc(`td-${th}-p-${p.key}`))}')"></span><span class="td-cname">${esc(T.powers[j])}<small>${esc(p.about)}</small></span><b class="td-cost">🪙 ${p.cost}</b><i class="td-cd"></i></button>`).join('');
    }
    function drawSide() { list.innerHTML = sideHTML(); root.querySelectorAll('.td-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); }); lastSide = ''; }
    function sideState() {
      list.querySelectorAll('.td-card').forEach(c => {
        if (c.dataset.type != null) { const j = +c.dataset.type; c.classList.toggle('poor', S.coins < TD.TOWERS[j].cost); c.classList.toggle('sel', S.sel === j); }
        else { const p = TD.POWERS[+c.dataset.power], cd = S.cds[p.key] || 0; c.classList.toggle('poor', S.coins < p.cost || cd > 0); c.querySelector('.td-cd').textContent = cd > 0 ? Math.ceil(cd) + 's' : ''; c.classList.toggle('cooling', cd > 0); }
      });
    }
    root.querySelector('.td-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; S.sel = null; drawSide(); });
    function build(j, i) {
      if (S.towers[i] || S.coins < TD.TOWERS[j].cost) { if (S.coins < TD.TOWERS[j].cost) say('<b>Not enough coins</b><span>Answer questions to earn more</span>', false, 1100); return false; }
      S.coins -= TD.TOWERS[j].cost; S.towers[i] = { type: j, level: 1, cd: 0, fire: 0, face: 1 }; S.sel = null; return true;
    }
    function usePower(j, at) {
      const p = TD.POWERS[j];
      if ((S.cds[p.key] || 0) > 0) return;
      if (S.coins < p.cost) { say('<b>Not enough coins</b><span>Answer questions to earn more</span>', false, 1100); return; }
      if (p.drop && !at) { say(`<b>${esc(T.powers[j])}</b><span>Drag it onto the road</span>`, true, 1300); return; }
      S.coins -= p.cost; S.cds[p.key] = p.cd;
      if (p.key === 'strike') { const dmg = 10 + 2.5 * S.wave; S.enemies.forEach(e => { const q = posAt(e.d); if (Math.hypot(q.x - at.x, q.y - at.y) <= 130) hit(e, dmg); }); S.pops.push({ x: at.x, y: at.y, r: 130, t: 0.6, max: 0.6, ring: true, boom: true }); }
      if (p.key === 'freeze') S.freezeT = 5;
      if (p.key === 'frenzy') S.frenzyT = 10;
      if (p.key === 'repair') S.lives = Math.min(TD.LIVES + 10, S.lives + 5);
      if (p.key === 'gold') S.goldN = 5;
      shout(T.powers[j] + '!', 1400);
    }
    // Nearest empty base to a point on the map
    const padNear = (m, free) => { let best = null, bd = 75; PADS.forEach(([x, y], i) => { if (free && S.towers[i]) return; const d = Math.hypot(x - m.x, (y - 25) - m.y); if (d < bd) { bd = d; best = i; } }); return best; };
    const mapPoint = (cx, cy) => { const r = cv.getBoundingClientRect(); if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null; return toMap(cx - r.left, cy - r.top); };
    // Drag and drop with the mouse or a finger; a tap selects instead
    let ghost = null;
    list.addEventListener('pointerdown', e => {
      const c = e.target.closest('.td-card'); if (!c || paused) return;
      const type = c.dataset.type != null ? +c.dataset.type : null, pw = c.dataset.power != null ? +c.dataset.power : null;
      S.drag = { type, power: pw != null ? pw : null, sx: e.clientX, sy: e.clientY, moved: false, id: e.pointerId };
      c.setPointerCapture(e.pointerId);
    });
    list.addEventListener('pointermove', e => {
      const d = S.drag; if (!d || d.id !== e.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) return;
      if (d.power != null && !TD.POWERS[d.power].drop) return;
      d.moved = true; closeMenu();
      if (!ghost) { ghost = document.createElement('div'); ghost.className = 'td-ghost'; ghost.style.backgroundImage = `url('${d.type != null ? tdSrc(`td-${th}-t${d.type}`) : tdSrc(`td-${th}-p-${TD.POWERS[d.power].key}`)}')`; if (d.power != null) ghost.textContent = TD.POWERS[d.power].icon; document.body.appendChild(ghost); }
      ghost.style.transform = `translate(${e.clientX - 36}px,${e.clientY - 60}px)`;
      const m = mapPoint(e.clientX, e.clientY);
      d.over = !!m;
      if (d.type != null) d.pad = m ? padNear(m, true) : null;
      else { d.mx = m ? m.x : null; d.my = m ? m.y : null; }
    });
    const endDrag = e => {
      const d = S.drag; if (!d || d.id !== e.pointerId) return;
      if (ghost) { ghost.remove(); ghost = null; }
      S.drag = null;
      if (!d.moved) {
        if (d.type != null) { S.sel = S.sel === d.type ? null : d.type; if (S.sel != null) say(`<b>${esc(T.towers[d.type])}</b><span>Now tap a stone base</span>`, true, 1200); }
        else usePower(d.power, null);
        return;
      }
      if (d.type != null && d.pad != null) build(d.type, d.pad);
      if (d.power != null && d.mx != null) usePower(d.power, { x: d.mx, y: d.my });
    };
    list.addEventListener('pointerup', endDrag); list.addEventListener('pointercancel', endDrag);

    /* Levelling up and selling */
    function closeMenu() { menu.hidden = true; delete menu.dataset.pad; }
    function openMenu(i) {
      const t = S.towers[i]; if (!t) return closeMenu();
      const [x, y] = PADS[i], p = toScreen(x, y), nextLook = t.level === 5 || t.level === 10;
      menu.dataset.pad = i;
      menu.innerHTML = `<b>${esc(T.towers[t.type])} · level ${t.level} of ${TD.MAXLV}</b>
        ${t.level < TD.MAXLV ? `<button class="btn primary" data-up="${i}" ${S.coins < upCost(t) ? 'disabled' : ''}>Level up · 🪙 ${upCost(t)}</button>${nextLook ? '<span class="hint">The next level gives it a new look</span>' : ''}` : '<span class="hint">Top level</span>'}
        <div class="td-mrow"><button class="btn" data-sell="${i}">Sell · 🪙 ${sellFor(t)}</button><button class="btn" data-close>Close</button></div>`;
      menu.hidden = false;
      const mw = menu.offsetWidth, mh = menu.offsetHeight;
      menu.style.left = Math.max(4, Math.min(W - mw - 4, p.x - mw / 2)) + 'px';
      menu.style.top = Math.max(4, Math.min(H - mh - 4, p.y + 24 > H - mh ? p.y - mh - 20 : p.y + 24)) + 'px';
    }
    menu.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) return closeMenu();
      if (b.dataset.up != null) { const i = +b.dataset.up, t = S.towers[i]; if (!t || t.level >= TD.MAXLV || S.coins < upCost(t)) return; S.coins -= upCost(t); t.level++; if (t.level === 6 || t.level === 11) shout(`${T.towers[t.type]}: new look!`, 1500); openMenu(i); }
      if (b.dataset.sell != null) { const i = +b.dataset.sell, t = S.towers[i]; if (!t) return; S.coins += sellFor(t); S.towers[i] = null; closeMenu(); }
    });
    cv.addEventListener('click', e => {
      const r = cv.getBoundingClientRect(), m = toMap(e.clientX - r.left, e.clientY - r.top), i = padNear(m, false);
      if (i == null) { S.sel = null; return closeMenu(); }
      if (!S.towers[i] && S.sel != null) { closeMenu(); build(S.sel, i); return; }
      if (!S.towers[i]) { closeMenu(); tab = 'towers'; drawSide(); say('<b>Pick a tower</b><span>Drag one from the side onto this base</span>', true, 1200); return; }
      if (menu.dataset.pad == i) return closeMenu();
      openMenu(i);
    });

    // Longer questions and pictures earn more power, so reading time isn't punished
    function powerFor(q) {
      if (!q) return TD.POWER_PER;
      const txt = String(q.q || '').replace(/<[^>]+>/g, '').length + Math.max(0, ...(q.answers || []).map(a => String(a).length));
      const pics = q.image || (q.answers || []).some(a => /^img:/i.test(String(a)));
      return TD.POWER_PER + Math.min(6, Math.max(0, Math.round((txt - 24) / 25))) + (pics ? 3 : 0);
    }

    /* The class's map on the board: every right answer from any pupil earns coins and power */
    const feed = root.querySelector('.td-feed'), autoBtn = root.querySelector('.td-auto');
    let auto = !!opts.auto, autoT = 0;
    if (autoBtn) { autoBtn.classList.toggle('on', auto); autoBtn.setAttribute('aria-pressed', String(auto)); autoBtn.textContent = 'Auto-build: ' + (auto ? 'on' : 'off'); }
    if (autoBtn) autoBtn.addEventListener('click', () => { auto = !auto; autoBtn.classList.toggle('on', auto); autoBtn.setAttribute('aria-pressed', String(auto)); autoBtn.textContent = 'Auto-build: ' + (auto ? 'on' : 'off'); });
    function feedLine(text, cls, ms) { if (!feed) return; const li = document.createElement('li'); li.textContent = text; if (cls) li.className = cls; feed.prepend(li); while (feed.children.length > 6) feed.lastChild.remove(); setTimeout(() => li.classList.add('go'), ms || 1400); setTimeout(() => li.remove(), (ms || 1400) + 800); }
    const topEl = root.querySelector('.td-top');
    function classAnswer(right, name) {
      note(right);
      if (!right) return;
      S.coins += 10; S.power = Math.min(TD.POWER_MAX, S.power + 1.5);
      if (name) { feedLine(`✓ ${name}`); S.tally[name] = (S.tally[name] || 0) + 1; }
      if (topEl) topEl.innerHTML = '<b>Powering the towers</b>' + Object.entries(S.tally).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, c], i) => `<span>${i + 1}. ${esc(n)} <i>${c}</i></span>`).join('');
    }
    // A pupil spends a build he earned: a new tower on an empty base, or one level on a tower
    function boardBuild(i, type, name) {
      if (i < 0 || i >= PADS.length || S.towers[i] || !TD.TOWERS[type]) return false;
      S.towers[i] = { type, level: 1, cd: 0, fire: 0, face: 1, by: name };
      S.pops.push({ x: PADS[i][0], y: PADS[i][1], r: 60, t: 0.7, max: 0.7, ring: true, gold: true });
      feedLine(`🏗️ ${name} built ${T.towers[type]}`, 'build', 2600); return true;
    }
    function boardUp(i, name) {
      const t = S.towers[i]; if (!t || t.level >= TD.MAXLV) return false;
      t.level++; S.pops.push({ x: PADS[i][0], y: PADS[i][1], r: 60, t: 0.7, max: 0.7, ring: true, gold: true });
      feedLine(`⬆️ ${name}: ${T.towers[t.type]} to level ${t.level}`, 'build', 2600);
      if (t.level === 6 || t.level === 11) shout(`${T.towers[t.type]}: new look!`, 1500);
      return true;
    }
    // Auto-build: spends the class's coins every few seconds, building first and then levelling the weakest tower
    function autoBuild(dt) {
      if (!opts.board || !auto) return;
      autoT -= dt; if (autoT > 0) return; autoT = 2.5;
      const empty = S.towers.map((t, i) => (t ? -1 : i)).filter(i => i >= 0), count = S.towers.filter(Boolean).length;
      const want = [0, 1, 0, 2, 3, 0, 1, 4, 3, 1][count % 10];
      if (empty.length && S.coins >= TD.TOWERS[want].cost) { build(want, empty[Math.floor(Math.random() * empty.length)]); return; }
      const low = S.towers.map((t, i) => [t, i]).filter(([t]) => t && t.level < TD.MAXLV).sort((a, b) => a[0].level - b[0].level)[0];
      if (low && (!empty.length || low[0].level < 4) && S.coins >= upCost(low[0])) { S.coins -= upCost(low[0]); low[0].level++; if (low[0].level === 6 || low[0].level === 11) shout(`${T.towers[low[0].type]}: new look!`, 1500); }
    }

    /* Questions: always on screen under the map */
    function pick(j) {
      if (S.waiting || paused || !S.q) return;
      S.waiting = true;
      [...ansEl.children].forEach((b, i) => b.classList.toggle('picked', i === j));
      opts.onPick(j);
    }
    ansEl.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) pick(+b.dataset.i); });
    const onKey = e => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || dead || e.type !== 'keydown') return;
      const n = +e.key;
      if (n >= 1 && n <= 4 && S.q && n <= S.q.answers.length) { e.preventDefault(); pick(n - 1); }
      if (e.key === 'Escape') { closeMenu(); S.sel = null; }
    };
    document.addEventListener('keydown', onKey);
    const ro = new ResizeObserver(() => { size(); if (!menu.hidden) openMenu(+menu.dataset.pad); }); ro.observe(root);
    drawSide(); size(); hud(); raf = requestAnimationFrame(frame); tune();
    shout(opts.board ? `Defend ${T.name} together! Every right answer powers the towers` : W < 560 ? `Defend ${T.name}!` : `Defend ${T.name}! Answer questions to power your towers`, 2600);

    return {
      question(q) {
        S.q = q; S.waiting = false;
        qEl.innerHTML = L.qHTML(q);
        ansEl.className = 'answers td-ans' + (L.hasImgAnswers && L.hasImgAnswers(q) ? ' pics' : '');
        ansEl.innerHTML = q.answers.map((a, j) => `<button class="ans a${j}" data-i="${j}"><span class="key">${THEME.keyLabel(j)}</span><span>${L.ansHTML(a)}</span></button>`).join('');
        if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([qEl, ansEl]).catch(() => {});
      },
      result(r) {
        [...ansEl.children].forEach((b, j) => { b.disabled = true; b.classList.toggle('right', j === r.correctIndex); b.classList.toggle('wrong', !r.right && j === r.choice); b.classList.toggle('dim', j !== r.correctIndex && !(j === r.choice)); });
        note(r.right);
        if (r.right) {
          S.streak++;
          const bonus = Math.min(4, S.streak - 1) * 5, dbl = S.goldN > 0, coins = (TD.COINS + bonus) * (dbl ? 2 : 1), secs = powerFor(S.q);
          if (dbl) S.goldN--;
          S.coins += coins; S.power = Math.min(TD.POWER_MAX + (secs - TD.POWER_PER), S.power + secs);
          say(`<b>Correct! +${coins} 🪙</b><span>Towers powered for ${secs} more seconds${dbl ? ' · double coins' : bonus ? ' · streak bonus' : ''}</span>`, true, 900);
        } else {
          S.streak = 0;
          say(`<b>Not quite</b><span>It was ${S.q ? L.ansHTML(S.q.answers[r.correctIndex]) : ''}</span>`, false, Math.max(1700, r.lockMs || 0));
        }
        if (!menu.hidden) openMenu(+menu.dataset.pad);
      },
      pause(on) { paused = !!on; tune(); },
      destroy() { dead = true; song.pause(); song.removeAttribute('src'); if (ghost) ghost.remove(); document.removeEventListener('pointerdown', kick); document.removeEventListener('keydown', kick); cancelAnimationFrame(raf); ro.disconnect(); clearTimeout(msgT); clearTimeout(bannerT); document.removeEventListener('keydown', onKey); el.innerHTML = ''; },
      classAnswer, boardBuild, boardUp, slots: () => S.towers.map(t => (t ? [t.type, t.level] : 0)),
      setFull(on) { opts.full = !!on; size(); },
      summary() { const ts = S.towers.filter(Boolean); return { w: Math.max(1, S.wave), l: S.lives, t: ts.length, v: ts.reduce((n, t) => n + t.level, 0), f: S.fell }; },
      _state: S,
      _pad(i) { const r = cv.getBoundingClientRect(), p = toScreen(PADS[i][0], PADS[i][1] - 30); return [r.left + p.x, r.top + p.y]; },
      _card(sel) { const c = list.querySelector(sel); if (!c) return null; const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }
    };
  }

  // What a pupil's device needs to show the class's map in miniature
  function tdInfo() {
    const th = tdTheme(), T = TD.THEMES[th];
    return { th, pads: T.pads || TD.PADS, w: 1000, h: T.path ? 667 : TD.H, map: T.path ? tdSrc('td-' + th + '-map') : '', towers: T.towers, about: TD.TOWERS.map(b => b.about), max: TD.MAXLV,
      art: (type, lv) => tdSrc(`td-${th}-t${type}${tdTier(lv || 1) > 1 ? '-' + tdTier(lv) : ''}`) };
  }

  window.GAMES = { STYLES, ARCADE, WORD, BOARD, mount, isArcade: s => ARCADE.includes(s), isWord: s => WORD.includes(s), isBoard: s => BOARD.includes(s), isGame: s => ARCADE.includes(s) || WORD.includes(s) || BOARD.includes(s), tdInfo };
})();

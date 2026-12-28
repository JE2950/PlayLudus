/* Card quiz: a whole-class quiz without pupil devices. Pupils hold up printed cards turned to their answer;
   a school iPad or the teacher's phone (scan.html) or this computer's camera reads them, and this board runs the game.
   cards.html            how it works, and the cards to print
   cards.html?set=<id>   the board for one set
   Names come from a class list file on this computer and never leave it: the scanner only sees card numbers. */
(function () {
  const cfg = window.APP, LB = window.LB, esc = LB.esc;
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const setId = params.get('set');
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  const LET = CARDSCAN.LETTERS;
  const TIMES = [[20, '20 seconds'], [30, '30 seconds'], [60, '1 minute'], [0, 'No timer']];

  let G = null, ch = null, cam = null, tickT = null, stT = null;
  const ui = { cf: null, cfRecent: [], phone: false, phoneAt: 0, useCam: false, err: '' };

  /* ---------- the landing page: how it works and the cards to print ---------- */
  function landing() {
    document.title = 'Ludus · Card quiz';
    const n = Math.max(1, Math.min(40, +(params.get('n') || 32))), big = params.get('size') === 'big';
    app.innerHTML = `<div class="wrap cards-page">
      <header class="cq-top"><a class="brand" href="teacher.html" aria-label="Ludus library">${LB.mark || ''}</a><a class="btn ghost small" href="teacher.html">Back to the library</a></header>
      <section class="cq-hero"><span class="qlabel">Card quiz</span><h1>A class quiz with paper cards.</h1>
        <p class="lede">Every pupil holds a printed card turned to his answer. An iPad or phone reads the whole room at once and the board runs the game. No pupil devices, no app.</p></section>
      <section class="cq-steps">
        <div class="card"><b>1. Print the cards</b><span class="hint">One card per pupil, on matt white card or paper. Don’t laminate: shine stops the camera reading them.</span></div>
        <div class="card"><b>2. Start a card quiz</b><span class="hint">In the library, open a set and click <b>🃏 Card quiz</b>. Open your class list there to put names to card numbers.</span></div>
        <div class="card"><b>3. Pair the iPad</b><span class="hint">Scan the code on the board with the iPad’s camera (a phone works too). It becomes the scanner. <b>Check the scanner</b> tries a few cards before the lesson.</span></div>
        <div class="card"><b>4. Cards up</b><span class="hint">Pupils turn the card so their letter is at the top and hold it up. Pan the iPad slowly across the room; names light up as they come in.</span></div>
      </section>
      <section class="cq-print"><div class="cq-print-head"><h2>Cards to print</h2>
        <label>Cards <select id="cq-n">${[16, 24, 32, 40].map(x => `<option ${x === n ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <div class="seg" role="radiogroup" aria-label="Card size"><button class="${big ? '' : 'on'}" data-size="std" aria-pressed="${!big}">Two to a page</button><button class="${big ? 'on' : ''}" data-size="big" aria-pressed="${big}">Big: one to a page</button></div>
        <button class="btn primary" data-act="print">Print the cards</button></div>
        <p class="hint">${big ? 'One big card to a page, for a big room or the sports hall: it reads from twice as far away.' : 'Two cards to a page.'} Each pupil keeps the same card for good: his number shows beside his name on the Class lists page. A new pupil takes the lowest free number.</p>
        <div class="cq-sheet ${big ? 'big' : ''}">${Array.from({ length: n }, (_, i) => `<div class="cq-card">${CARDSCAN.cardSVG(i + 1)}<span class="cq-tip">Turn your answer to the top</span></div>`).join('')}</div>
      </section></div>`;
    app.querySelector('[data-act=print]').onclick = () => window.print();
    app.querySelector('#cq-n').onchange = e => { const u = new URL(location.href); u.searchParams.set('n', e.target.value); location.href = u; };
    app.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { const u = new URL(location.href); if (b.dataset.size === 'big') u.searchParams.set('size', 'big'); else u.searchParams.delete('size'); location.href = u; });
  }

  /* ---------- the board ---------- */
  async function boot() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return fatal('Sign in first', 'A card quiz needs a teacher account.', '<a class="btn primary" href="teacher.html">Sign in</a>');
    const { data, error } = await sb.from('sets').select('*').eq('id', setId).single();
    if (error || !data) return fatal('Couldn’t load that set', 'Check your connection, or go back to the library and try again.');
    const questions = LB.cleanQs(data.questions).filter(q => q.answers.length >= 2);
    if (!questions.length) return fatal('This set has no finished questions', 'Add at least one question with its answers first.');
    G = { setId, title: data.title || 'Untitled set', subject: THEME.subjectFor(data), all: questions,
      settings: { count: Math.min(10, questions.length), time: 30, order: 'shuffle' },
      phase: 'setup', list: [], i: 0, q: null, order: [], answers: {}, endAt: 0, scores: {}, streaks: {}, log: [], seen: new Set(),
      code: String(Math.floor(100000 + Math.random() * 900000)), secret: LB.rid(16), startedAt: 0, check: {} };
    document.title = `Ludus · Card quiz · ${G.title}`;
    THEME.takeover(G.subject, render);
    CF.recent().then(r => { ui.cfRecent = r; if (G.phase === 'setup') render(); });
    await openChannel();
    render();
  }
  function fatal(h, p, extra) { app.innerHTML = `<div class="gate"><div class="gate-card">${LB.mark || ''}<h1 style="font-size:24px">${h}</h1><p>${p}</p>${extra || '<a class="btn" href="teacher.html">Back to the library</a>'}</div></div>`; }

  // The phone joins a private channel named by the code and a long secret in the QR link
  function openChannel() {
    return new Promise(resolve => {
      ch = sb.channel(`lmc-${G.code}-${G.secret}`, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'hello' }, () => { ui.phone = true; ui.phoneAt = Date.now(); pushState(); render(); });
      ch.on('broadcast', { event: 'seen' }, ({ payload }) => { ui.phone = true; ui.phoneAt = Date.now(); took(payload && payload.cards); });
      let done = false;
      ch.subscribe(st => { if (!done && (st === 'SUBSCRIBED' || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT')) { done = true; resolve(); } });
      setTimeout(() => { if (!done) { done = true; resolve(); } }, 6000);
    });
  }
  const send = (ev, payload) => ch && ch.send({ type: 'broadcast', event: ev, payload }).catch(() => {});
  function pushState(fresh) {
    send('st', { phase: G.phase, qn: G.i + 1, total: G.list.length, logged: Object.keys(G.answers).map(Number), expect: roster().length, fresh: !!fresh });
  }
  const scanLink = () => new URL(`scan.html?c=${G.code}&s=${G.secret}`, location.href).href;
  function qrSVG(text) {
    if (!window.qrcode) return '';
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
  }

  // Cards in play: the class list's pupils (card 1 = first on the list), or every card the scanner has seen
  function roster() {
    if (ui.cf) return CF.live(ui.cf.data).filter(p => p.card >= 1 && p.card <= CARDSCAN.MAX).sort((a, b) => a.card - b.card).map(p => ({ card: p.card, name: p.name, id: p.id }));
    return [...G.seen].sort((a, b) => a - b).map(n => ({ card: n, name: `Card ${n}` }));
  }
  const nameOf = n => { const r = roster().find(x => x.card === n); return r ? r.name : `Card ${n}`; };
  const inRoster = n => !ui.cf || roster().some(r => r.card === n);

  // Readings from the phone or this computer's camera
  function took(cards) {
    if (!cards) return;
    if (G.phase === 'check') {
      Object.entries(cards).forEach(([k, letter]) => { const n = +k; if (n >= 1 && n <= CARDSCAN.MAX && LET.includes(letter)) { G.check[n] = { letter, at: Date.now() }; G.seen.add(n); } });
      const c = document.getElementById('cq-check'); if (c) c.innerHTML = checkGridHTML(); else render();
      return;
    }
    if (G.phase !== 'open') return;
    let changed = false;
    Object.entries(cards).forEach(([k, letter]) => {
      const n = +k; if (!(n >= 1 && n <= CARDSCAN.MAX) || !LET.includes(letter) || !inRoster(n)) return;
      const idx = LET.indexOf(letter); if (idx >= G.order.length) return;      // a letter this question doesn't have
      if (!G.seen.has(n)) G.seen.add(n);
      if (G.answers[n] !== idx) { G.answers[n] = idx; changed = true; }
    });
    if (changed) { liveUpdate(); pushState(); if (ui.cf && roster().every(r => G.answers[r.card] != null) && G.settings.autoReveal) reveal(); }
  }

  /* ---------- game flow ---------- */
  function start(list) {
    const s = G.settings;
    G.list = list || (s.order === 'shuffle' ? LB.shuffle([...G.all]) : [...G.all]).slice(0, s.count);
    G.i = -1; G.scores = {}; G.streaks = {}; G.log = []; G.startedAt = Date.now(); G.saved = null;
    next();
  }
  function next() {
    G.i++;
    if (G.i >= G.list.length) return finish();
    G.q = G.list[G.i];
    G.order = LB.shuffle(G.q.answers.map((_, k) => k)).slice(0, 4);
    if (!G.order.includes(G.q.correct)) G.order[Math.floor(Math.random() * G.order.length)] = G.q.correct;
    G.answers = {}; G.phase = 'open'; G.bonus = (G.i + 1) % 5 === 0;
    G.endAt = G.settings.time ? Date.now() + G.settings.time * 1000 : 0;
    if (cam) cam.reset();
    pushState(true); render();
    if (!G.endAt) chime();
  }
  function reveal() {
    if (G.phase !== 'open') return;
    G.phase = 'reveal';
    const right = G.order.indexOf(G.q.correct);
    roster().forEach(r => {
      const a = G.answers[r.card]; if (a == null) return;
      const ok = a === right;
      G.streaks[r.card] = ok ? (G.streaks[r.card] || 0) + 1 : 0;
      const pts = ok ? (1000 + Math.min(4, G.streaks[r.card] - 1) * 100) * (G.bonus ? 2 : 1) : 0;
      G.scores[r.card] = (G.scores[r.card] || 0) + pts;
      G.log.push({ card: r.card, qi: G.i, choice: G.order[a], right: ok, at: Date.now() });
    });
    pushState(); render();
  }
  function finish() { G.phase = 'ended'; pushState(); render(); }

  const ranked = () => roster().filter(r => G.scores[r.card] != null || G.log.some(e => e.card === r.card))
    .map(r => ({ ...r, score: G.scores[r.card] || 0, right: G.log.filter(e => e.card === r.card && e.right).length, n: G.log.filter(e => e.card === r.card).length }))
    .sort((a, b) => b.score - a.score || a.card - b.card);

  /* ---------- the class list ---------- */
  async function useClass(how, id, file) {
    ui.err = '';
    try {
      ui.cf = how === 'pick' ? await CF.pick() : how === 'recent' ? await CF.open(id) : await CF.fromFile(file);
    } catch (e) { if (e && e.name !== 'AbortError') ui.err = e.message || 'That class list couldn’t be opened.'; }
    render();
  }
  async function saveToClassList() {
    if (!ui.cf || G.saved) return;
    const qs = new Map(), byCard = {};
    roster().forEach(r => (byCard[r.card] = r));
    const players = roster().map(r => {
      const answers = G.log.filter(e => e.card === r.card).map(e => { const q = G.list[e.qi]; const k = CF.qkey(q); qs.set(k, { key: k, q: LB.qText(q), a: LB.ansText(q.answers[q.correct]) }); return [k, LB.ansText(q.answers[e.choice]), e.right, e.at]; });
      return answers.length ? { pupil: r.id, nick: r.name, answers, review: [], ms: 0 } : null;
    }).filter(Boolean);
    CF.record(ui.cf.data, { at: G.startedAt, title: G.title, setId: G.setId, mode: 'cards', players, questions: [...qs.values()] });
    try { G.saved = await CF.save(ui.cf); } catch (e) { G.saved = 'error'; ui.err = e.message; }
    render();
  }
  function downloadCSV() {
    const rows = [['Card', 'Pupil', 'Question', 'Their answer', 'Right answer', 'Correct']];
    G.log.forEach(e => { const q = G.list[e.qi]; rows.push([e.card, nameOf(e.card), LB.qText(q), LB.ansText(q.answers[e.choice]), LB.ansText(q.answers[q.correct]), e.right ? 'Yes' : 'No']); });
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `Ludus card quiz - ${G.title.replace(/[\\/:*?"<>|]/g, '')}.csv`; document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- this computer's camera, for a small group ---------- */
  async function toggleCam() {
    if (cam) { cam.stop(); cam = null; ui.useCam = false; return render(); }
    ui.useCam = true; render();
    try {
      cam = await CARDSCAN.start({ video: document.getElementById('cq-video'), overlay: document.getElementById('cq-overlay'), facing: 'user',
        onRead: (c, l) => took({ [c]: l }), done: c => G.answers[c] != null });
    } catch (e) { ui.useCam = false; cam = null; ui.err = 'The camera couldn’t start. Allow it for this site in the browser, then try again.'; render(); }
  }

  /* ---------- the scanner check: hold up cards before the lesson and see what reads ---------- */
  function startCheck() { G.phase = 'check'; G.check = {}; if (cam) cam.reset(); pushState(true); render(); }
  function checkGridHTML() {
    const nums = Object.keys(G.check).map(Number).sort((a, b) => a - b);
    if (!nums.length) return `<p class="hint cq-wait">Nothing read yet. Hold a card up two or three metres from the camera.</p>`;
    return `<div class="cq-tiles">${nums.map(n => `<div class="cq-tile in" title="Card ${n}"><span class="n">${n}</span>${esc(ui.cf ? nameOf(n) : 'Card ' + n)}<b>${G.check[n].letter}</b></div>`).join('')}</div>`;
  }
  function checkHTML() {
    return `<div class="cq-game"><div class="cq-head"><span class="qlabel">Scanner check</span></div>
      <h1 class="cq-q" style="font-size:clamp(26px,3.4vw,40px)">Hold up some cards.</h1>
      <p class="lede" style="margin:0">Each card the camera reads appears here with the letter at its top. Turn a card to check its letters, and try the back of the room.</p>
      <div id="cq-check">${checkGridHTML()}</div>
      <div class="cq-acts"><button class="btn primary" data-act="check-done">Done</button></div>
      <aside class="cq-side">${phoneHTML(true)}${camHTML()}${musicHTML()}</aside></div>`;
  }

  /* ---------- music and the Cards up sound: the same tracks, volume and mute as live games ---------- */
  const pref = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const MK = (cfg.storagePrefix || 'ludus') + '.music';
  const music = {
    el: null, key: null, vol: pref.get(MK + 'Vol', 0.5), muted: pref.get(MK + 'Muted', false), armed: false,
    want(key) {
      if (!this.armed || key === this.key) return;
      this.key = key;
      if (this.el) { this.el.pause(); this.el = null; }
      if (!key) return;
      const own = key === 'end' ? null : THEME.music(G.subject, key === 'game' ? 'classic' : 'lobby');
      const a = new Audio(own || `assets/music/${key === 'game' ? 'classic' : key}.mp3`);
      a.loop = key !== 'end'; a.volume = this.muted ? 0 : this.vol; this.el = a;
      a.onerror = () => { if (own && this.el === a) { a.src = `assets/music/${key === 'game' ? 'classic' : key}.mp3`; a.play().catch(() => {}); } };
      a.play().catch(() => {});
    },
    mute() { this.muted = !this.muted; pref.set(MK + 'Muted', this.muted); if (this.el) this.el.volume = this.muted ? 0 : this.vol; },
    setVol(v) { this.vol = v; pref.set(MK + 'Vol', v); if (this.el && !this.muted) this.el.volume = v; }
  };
  const musicKey = () => !G ? null : G.phase === 'ended' ? 'end' : G.phase === 'open' || G.phase === 'reveal' ? 'game' : 'lobby';
  let actx = null;
  function chime() {
    if (music.muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime;
      [[659.25, 0], [987.77, .12]].forEach(([f, d]) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.25 * music.vol + .05, t + d + .02); g.gain.exponentialRampToValueAtTime(.001, t + d + .5);
        o.start(t + d); o.stop(t + d + .55);
      });
    } catch (e) { /* no sound here */ }
  }
  const musicHTML = () => `<div class="music cq-music" role="group" aria-label="Music"><button class="btn small ghost" data-act="music-mute" aria-pressed="${music.muted}">${music.muted ? '♪ Off' : '♪ On'}</button><label class="sr" for="music-vol">Music volume</label><input type="range" id="music-vol" min="0" max="1" step="0.05" value="${music.vol}" ${music.muted ? 'disabled' : ''}></div>`;

  /* ---------- drawing ---------- */
  const phoneLive = () => ui.phone && Date.now() - ui.phoneAt < 60000;
  function phoneHTML(small) {
    return phoneLive()
      ? `<div class="cq-phone on"><span class="dot"></span><b>Scanner connected</b><span class="hint">It reads the cards; names stay on this board.</span></div>`
      : `<div class="cq-phone ${small ? 'small' : ''}"><div class="cq-qr">${qrSVG(scanLink())}</div><div><b>Pair the iPad</b><span class="hint">Scan this with the iPad’s or a phone’s camera and tap <b>Start the camera</b>. Or use this computer’s camera for a small group.</span></div></div>`;
  }
  function setupHTML() {
    const s = G.settings, r = roster();
    const cl = ui.cf
      ? `<div class="cq-class"><b>${esc(ui.cf.data.name)}</b> <span class="hint">${r.length} pupils with cards${CF.live(ui.cf.data).length > r.length ? ` (${CF.live(ui.cf.data).length - r.length} over card 40 have none)` : ''}</span> <button class="btn small ghost" data-act="cl-close">Use a different list</button>
         <details><summary>Card numbers</summary><ol class="cq-numbers">${r.map(x => `<li><b>${x.card}</b> ${esc(x.name)}</li>`).join('')}</ol></details></div>`
      : `<div class="cq-class"><span class="hint">Open a class list to put names to card numbers. Without one, the board shows card numbers.</span>
         <div class="row">${CF.supported ? `<button class="btn small" data-act="cl-pick">Open a class list</button>` : `<label class="btn small">Open a class list<input type="file" id="cl-file" accept=".json,application/json" hidden></label>`}
         ${ui.cfRecent.slice(0, 3).map(x => `<button class="btn small ghost" data-act="cl-recent" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div></div>`;
    return `<div class="cq-setup">
      <div class="cq-col"><span class="qlabel">Card quiz</span><h1>${esc(G.title)}</h1>
        <div class="field"><label for="cq-count">Questions</label><select id="cq-count">${[5, 10, 15, 20, G.all.length].filter((x, i, a) => x <= G.all.length && a.indexOf(x) === i).map(x => `<option value="${x}" ${s.count === x ? 'selected' : ''}>${x === G.all.length ? `All ${x}` : x}</option>`).join('')}</select></div>
        <div class="field"><label for="cq-time">Time to think</label><select id="cq-time">${TIMES.map(([v, t]) => `<option value="${v}" ${s.time === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <label class="tog-row"><input type="checkbox" id="cq-auto" ${s.autoReveal ? 'checked' : ''}> Show the answer as soon as every pupil on the class list is in</label>
        <h3>Class list</h3>${cl}
        ${ui.err ? `<p class="note-bad">${esc(ui.err)}</p>` : ''}
        <div class="row" style="margin-top:18px"><button class="btn primary big-go" data-act="start">Start the quiz</button><button class="btn" data-act="check">Check the scanner</button><a class="btn ghost" href="cards.html" target="_blank" rel="noopener">Print the cards</a></div>
      </div>
      <div class="cq-col">${phoneHTML()}${camHTML()}${musicHTML()}</div></div>`;
  }
  function camHTML() {
    return `<div class="cq-cam ${ui.useCam ? 'on' : ''}">${ui.useCam ? `<div class="cq-vid"><video id="cq-video" muted playsinline></video><canvas id="cq-overlay"></canvas></div>` : ''}
      <button class="btn small ${ui.useCam ? '' : 'ghost'}" data-act="cam">${ui.useCam ? 'Stop this computer’s camera' : 'Use this computer’s camera'}</button></div>`;
  }
  function tilesHTML() {
    const r = roster(), right = G.phase === 'reveal' ? G.order.indexOf(G.q.correct) : -1;
    if (!r.length) return `<p class="hint cq-wait">Cards appear here as the scanner reads them.</p>`;
    const waiting = ui.cf && G.phase === 'open' ? r.filter(x => G.answers[x.card] == null) : [];
    const wait = waiting.length && waiting.length < r.length ? `<p class="cq-waiting"><b>Still waiting for ${waiting.length}:</b> ${waiting.slice(0, 12).map(x => esc(x.name)).join(', ')}${waiting.length > 12 ? ` and ${waiting.length - 12} more` : ''}</p>` : '';
    return wait + `<div class="cq-tiles">${r.map(x => {
      const a = G.answers[x.card], cls = a == null ? '' : right < 0 ? 'in' : a === right ? 'ok' : 'no';
      return `<div class="cq-tile ${cls}" title="Card ${x.card}"><span class="n">${x.card}</span>${esc(x.name)}${right >= 0 && a != null ? `<b>${LET[a]}</b>` : ''}</div>`;
    }).join('')}</div>`;
  }
  function questionHTML() {
    const q = G.q, right = G.phase === 'reveal' ? G.order.indexOf(G.q.correct) : -1, r = roster();
    const counts = G.order.map((_, k) => Object.values(G.answers).filter(a => a === k).length), tot = Object.keys(G.answers).length;
    const left = G.endAt ? Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000)) : null;
    return `<div class="cq-game">
      <div class="cq-head"><span class="qlabel">Question ${G.i + 1} of ${G.list.length}${G.bonus ? ' · Bonus round: double points' : ''}</span>
        <div class="cq-status"><span id="cq-count-in">${tot}${r.length && ui.cf ? ` of ${r.length}` : ''} in</span>${G.phase === 'open' && left != null ? `<span class="cq-timer" id="cq-timer">${left}</span>` : ''}</div></div>
      <h1 class="cq-q">${LB.qHTML(q)}</h1>
      <div class="cq-cue" id="cq-cue">${G.phase === 'open' ? (left === 0 ? 'Cards up!' : left == null ? 'Cards up when you’re ready' : 'Think, then turn your card') : ''}</div>
      <div class="cq-answers">${G.order.map((k, i) => `<div class="ans a${i} ${right >= 0 ? (i === right ? 'right' : 'dim') : ''}"><span class="key">${LET[i]}</span><span class="t">${LB.ansHTML(q.answers[k])}</span>${right >= 0 ? `<span class="cq-bar"><i style="width:${tot ? Math.round(counts[i] / tot * 100) : 0}%"></i><em>${counts[i]}</em></span>` : ''}</div>`).join('')}</div>
      <div id="cq-tiles-slot">${tilesHTML()}</div>
      <div class="cq-acts">${G.phase === 'open' ? `<button class="btn primary" data-act="reveal">Show the answer <kbd>Enter</kbd></button>` : `<button class="btn primary" data-act="next">${G.i + 1 < G.list.length ? 'Next question' : 'See the results'} <kbd>Enter</kbd></button>`}
        <button class="btn ghost small" data-act="end">End the quiz</button></div>
      ${G.phase === 'reveal' ? boardHTML(5) : ''}
      <aside class="cq-side">${phoneHTML(true)}${camHTML()}${musicHTML()}</aside></div>`;
  }
  function boardHTML(n) {
    const rk = ranked().slice(0, n);
    return rk.length ? `<div class="cq-board"><h3>Leaderboard</h3><ol>${rk.map(p => `<li><span>${esc(p.name)}</span><b>${p.score.toLocaleString('en-GB')}</b></li>`).join('')}</ol></div>` : '';
  }
  function endedHTML() {
    const rk = ranked(), pod = rk.slice(0, 3);
    const byQ = G.list.map((q, i) => { const es = G.log.filter(e => e.qi === i); return { q, i, n: es.length, ok: es.filter(e => e.right).length }; });
    const hard = byQ.filter(x => x.n).sort((a, b) => a.ok / a.n - b.ok / b.n).slice(0, 5);
    const acc = G.log.length ? Math.round(G.log.filter(e => e.right).length / G.log.length * 100) : 0;
    return `<div class="cq-end"><span class="qlabel">Card quiz finished</span><h1>${esc(G.title)}</h1>
      <div class="cq-podium">${pod.map((p, i) => `<div class="p p${i + 1}"><span class="pos">${i + 1}</span><b>${esc(p.name)}</b><span>${p.score.toLocaleString('en-GB')}</span></div>`).join('')}</div>
      <div class="cq-stats"><div class="stat"><div class="k">Class accuracy</div><div class="v">${acc}%</div></div><div class="stat"><div class="k">Pupils</div><div class="v">${rk.length}</div></div><div class="stat"><div class="k">Questions</div><div class="v">${G.list.length}</div></div></div>
      ${hard.length ? `<h3>Trickiest questions</h3><ol class="cq-hard">${hard.map(x => `<li><span>${esc(LB.qText(x.q))}</span><b>${Math.round(x.ok / x.n * 100)}%</b></li>`).join('')}</ol>` : ''}
      ${boardHTML(rk.length)}
      ${ui.err ? `<p class="note-bad">${esc(ui.err)}</p>` : ''}
      <div class="row">${ui.cf ? (G.saved ? `<span class="note-ok">${G.saved === 'saved' ? 'Saved to the class list.' : G.saved === 'downloaded' ? 'The updated class list downloaded: keep it in place of the old one.' : 'The class list couldn’t be saved.'}</span>` : `<button class="btn primary" data-act="cl-save">Save to the class list</button>`) : ''}
        ${hard.some(x => x.ok < x.n) ? `<button class="btn" data-act="again-wrong">Play the ones we got wrong</button>` : ''}
        <button class="btn" data-act="csv">Download the answers</button><button class="btn ghost" data-act="again">Play again</button><a class="btn ghost" href="teacher.html">Back to the library</a></div></div>`;
  }

  function render() {
    if (!G) return;
    const keepCam = cam && document.getElementById('cq-video');
    const h = G.phase === 'setup' ? setupHTML() : G.phase === 'check' ? checkHTML() : G.phase === 'ended' ? endedHTML() : questionHTML();
    // Keep a running camera's video element across redraws
    const v = keepCam ? document.getElementById('cq-video').parentNode : null;
    app.innerHTML = `<div class="wrap cq-wrap">${h}</div>`;
    if (v) { const slot = app.querySelector('.cq-vid'); if (slot) slot.replaceWith(v); }
    if (G.phase === 'open' || G.phase === 'reveal') LB.typeset && LB.typeset(app);
    clearInterval(tickT);
    if (G.phase === 'open' && G.endAt) tickT = setInterval(tick, 250);
    music.want(musicKey());
  }
  function liveUpdate() {
    const t = document.getElementById('cq-tiles-slot'); if (t) t.innerHTML = tilesHTML();
    const c = document.getElementById('cq-count-in'), r = roster(), tot = Object.keys(G.answers).length;
    if (c) c.textContent = `${tot}${r.length && ui.cf ? ` of ${r.length}` : ''} in`;
  }
  function tick() {
    const left = Math.max(0, Math.ceil((G.endAt - Date.now()) / 1000));
    const t = document.getElementById('cq-timer'), cue = document.getElementById('cq-cue');
    if (t) t.textContent = left;
    if (cue) cue.textContent = left === 0 ? 'Cards up!' : 'Think, then turn your card';
    if (left === 0) { clearInterval(tickT); cue && cue.classList.add('go'); chime(); }
  }

  /* ---------- events ---------- */
  function readSetup() {
    const c = document.getElementById('cq-count'), t = document.getElementById('cq-time'), a = document.getElementById('cq-auto');
    if (c) G.settings.count = +c.value; if (t) G.settings.time = +t.value; if (a) G.settings.autoReveal = a.checked;
  }
  app.addEventListener('click', e => {
    if (G && !music.armed) { music.armed = true; setTimeout(() => music.want(musicKey()), 0); }
    const b = e.target.closest('[data-act]'); if (!b || !G) return;
    const act = b.dataset.act;
    if (act === 'music-mute') { music.mute(); return render(); }
    if (act === 'start') { readSetup(); start(); }
    if (act === 'check') { readSetup(); startCheck(); }
    if (act === 'check-done') { G.phase = 'setup'; pushState(); render(); }
    if (act === 'reveal') reveal();
    if (act === 'next') next();
    if (act === 'end') finish();
    if (act === 'cam') toggleCam();
    if (act === 'cl-pick') useClass('pick');
    if (act === 'cl-recent') useClass('recent', b.dataset.id);
    if (act === 'cl-close') { ui.cf = null; render(); }
    if (act === 'cl-save') saveToClassList();
    if (act === 'csv') downloadCSV();
    if (act === 'again') { G.phase = 'setup'; pushState(); render(); }
    if (act === 'again-wrong') { const wrong = [...new Set(G.log.filter(e => !e.right).map(e => e.qi))].map(i => G.list[i]); start(wrong); }
  });
  app.addEventListener('change', e => {
    if (!G) return;
    if (e.target.id === 'cl-file' && e.target.files[0]) useClass('file', null, e.target.files[0]);
    if (['cq-count', 'cq-time', 'cq-auto'].includes(e.target.id)) readSetup();
    if (e.target.id === 'music-vol') music.setVol(+e.target.value);
  });
  document.addEventListener('keydown', e => {
    if (!G || (e.target.closest && e.target.closest('input,select,textarea'))) return;
    if (e.key === 'Enter') { if (G.phase === 'open') reveal(); else if (G.phase === 'reveal') next(); }
  });
  // The phone's status stays fresh, and it hears the board's state now and then in case a message was lost
  stT = setInterval(() => { if (G && G.phase !== 'setup') pushState(); if (G && G.phase === 'setup' && ui.phone && !phoneLive()) render(); }, 4000);

  window.CQ = { get G() { return G; }, took, ui };   // for tests
  if (setId) boot(); else landing();
})();

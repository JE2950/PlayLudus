/* Quiz app — pupil page: join with a code and a name, then answer at your own pace.
   No account and nothing saved online. The teacher's screen marks every answer. */
(function () {
'use strict';
if (!window.APP.configured) return; // config.js shows the setup message

const { esc, fmtTime, multFor, fmtMult, typeset } = LB;
const sb = LB.client();
const app = document.getElementById('app');
const SESSION = window.APP.storagePrefix + '.pupil', KEYS = window.APP.storagePrefix + '.keys';

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
// This browser's key pair. The public half identifies this pupil to the teacher's tab; the private half never leaves this laptop.
let keys = store.get(KEYS);
async function myKeys() {
  if (!keys || !keys.pub || !keys.priv) { keys = await LB.kx.newPair(); store.set(KEYS, keys); }
  return keys;
}

let S = { screen: 'join', code: '', name: '', score: 0, streak: 0, answered: 0, correct: 0 };
let ch = null, retryT = null, tickT = null, waitT = null;

/* ---------- realtime ---------- */
function subscribe(name, handlers) {
  return new Promise(resolve => {
    const c = sb.channel(name, { config: { broadcast: { self: false } } });
    Object.entries(handlers).forEach(([ev, fn]) => c.on('broadcast', { event: ev }, ({ payload }) => fn(payload || {})));
    let done = false;
    c.subscribe(status => {
      if (status === 'SUBSCRIBED' && !done) { done = true; resolve(c); }
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !done) { done = true; resolve(null); }
    });
  });
}
const send = (event, payload) => ch && ch.send({ type: 'broadcast', event, payload }).catch(() => {});
function retry(fn, ms = 3000) { clearInterval(retryT); fn(); retryT = setInterval(fn, ms); }
function stopRetry() { clearInterval(retryT); retryT = null; }

async function join(code, name) {
  S = { ...S, screen: 'connecting', code, name, msg: '' }; render();
  let settled = false, t = null, k;
  try { if (!LB.kx.ok) throw 0; k = await myKeys(); }
  catch (e) { S.screen = 'join'; S.msg = 'This browser can’t join. Open the page with https:// at the start of the address, or try another browser.'; return render(); }
  const lobby = await subscribe(LB.lobbyChannel(code), {
    joined: async m => {
      if (m.to !== k.pub || settled) return;
      if (!m.ok) { settled = true; clearTimeout(t); sb.removeChannel(lobby); S.msg = String(m.msg || 'Couldn’t join.');
        if (Array.isArray(m.pick)) { S.pick = m.pick.map(String).slice(0, 60); S.screen = 'pickname'; } else S.screen = 'join';
        return render(); }
      let chan;
      try { if (!LB.kx.validPub(m.hpub)) throw 0; chan = await LB.kx.secret(k.priv, m.hpub, code); } catch (e) { return; }
      if (settled) return;
      settled = true; clearTimeout(t); sb.removeChannel(lobby);
      // A game page (Le Petit Bistro, Officina Scribarum): hand the pupil's channel to that page
      if (m.game === 'bistro' || m.game === 'officina') { store.set(window.APP.storagePrefix + '.' + m.game, { code, chan, name: m.name, at: Date.now() }); location.href = m.game + '/#play'; return; }
      S.chan = chan; S.name = m.name;
      store.set(SESSION, { code, chan, name: m.name, at: Date.now() });
      connect();
    }
  });
  if (!lobby) { S.screen = 'join'; S.msg = 'Couldn’t connect. Check the internet connection and try again.'; return render(); }
  lobby.send({ type: 'broadcast', event: 'join', payload: { pub: k.pub, name } }).catch(() => {});
  t = setTimeout(() => {
    if (settled) return; settled = true; sb.removeChannel(lobby);
    S.screen = 'join'; S.msg = `No game found with code ${code}. Check the code on the board.`; render();
  }, 7000);
}

async function connect() {
  S.screen = S.screen === 'join' ? 'connecting' : S.screen; render();
  if (ch) { sb.removeChannel(ch); ch = null; }
  ch = await subscribe(LB.pupilChannel(S.code, S.chan), {
    state: onState, result: onResult, td: onTd, mresult: onMatchResult, letter: r => { if (arc && S.q && r.seq === S.q.seq && arc.letter) { S.q.shape = r.shape; S.q.misses = r.misses; arc.letter(r); } },
    challenge: onChallengeResult,
    act: onAct, ms: m => { S.ms = fixMs(m.ms); if (m.score != null) S.score = m.score; refreshMode(); },
    mnote: m => { S.ms = fixMs(m.ms || S.ms); if (m.score != null) S.score = m.score; showToast(m.text); refreshMode(); },
    kicked: m => leave(m.cancelled ? 'Your teacher closed the game.' : 'Your teacher has removed you from this game.'),
    replaced: () => leave('You joined this game on another laptop.')
  });
  if (!ch) { S.screen = 'lost'; return render(); }
  S.awaitingState = true;
  retry(() => send('hello', {}));
  clearTimeout(waitT);
  waitT = setTimeout(() => { if (S.awaitingState) { stopRetry(); S.screen = 'lost'; render(); } }, 15000);
}
function leave(msg) {
  stopRetry(); clearInterval(tickT); clearTimeout(waitT);
  if (ch) { sb.removeChannel(ch); ch = null; }
  store.del(SESSION);
  S = { screen: 'join', code: '', name: S.name || '', msg: msg || '', score: 0, streak: 0, answered: 0, correct: 0 };
  render();
  THEME.takeover(null, render);   // back to the home look
}

/* ---------- messages from the teacher's screen ---------- */
function onState(st) {
  S.td = st.td || null; buildUI();
  S.ms = fixMs(st.ms || null);
  S.rejoin = false;
  if (S.awaitingState) { S.awaitingState = false; stopRetry(); clearTimeout(waitT); }
  if ((st.subject || null) !== THEME.current) THEME.takeover(st.subject, render);   // the subject's look takes over
  S.subject = st.subject || null;
  if (st.runner) S.runner = st.runner;
  S.team = st.team || null;
  Object.assign(S, { title: st.title, name: st.name, score: st.score, streak: st.streak, answered: st.answered, correct: st.correct, mode: st.mode, kg: st.kg || 0, lure: st.lure || 1, style: st.style || 'quiz' });
  S.frenzyUntil = st.frenzyIn ? Date.now() + st.frenzyIn : 0;
  S.paused = !!st.paused;
  S.endAt = st.endIn != null ? Date.now() + st.endIn : null;
  if (st.phase === 'lobby') { S.screen = 'lobby'; return render(); }
  if (st.phase === 'ended') { stopRetry(); clearInterval(tickT); S.final = st.final; S.screen = 'ended'; store.del(SESSION); return render(); }
  // playing
  startTick();
  if (st.cls) {
    if (st.cls.answered || st.cls.phase !== 'question') stopRetry();
    const fresh = !S.cls || S.cls.n !== st.cls.n;
    if (fresh) { S.bet = null; S.sentChoice = null; }
    S.cls = st.cls; S.clsEndAt = Date.now() + (st.cls.endIn || 0); S.screen = 'class';
    if (st.cls.phase === 'reveal' && st.cls.last && !st.cls.last.none && S.revealedN !== st.cls.n) { S.revealedN = st.cls.n; if (st.cls.last.right) RUNNER.boost(); else RUNNER.trip(); }
    return render();
  }
  if (arcade()) {
    const sameA = S.q && st.q && S.q.seq === st.q.seq;
    if (S.screen === 'arcade' && sameA) { if (st.q.shape && arc && arc.letter && !S.arcWait) { S.q = st.q; arc.letter({ shape: st.q.shape, misses: st.q.misses || [] }); } return render(); }
    if (S.screen === 'arcade' && S.arcWait) return render();   // a result is on screen; the next question follows it
    S.q = st.q; S.result = null; S.screen = 'arcade'; S.lockUntil = Date.now() + (st.lockMs || 0);
    render(); arcRound(); return;
  }
  const sameQ = S.q && st.q && S.q.seq === st.q.seq;
  if (sameQ && (S.screen === 'question' || S.screen === 'checking')) return render();
  if (S.screen === 'casting') return;
  if (S.screen === 'feedback' && S.nextQ && st.q && S.nextQ.seq === st.q.seq) return render();
  S.q = st.q; S.result = null;
  S.lockUntil = Date.now() + (st.lockMs || 0);
  S.screen = 'ready';
  render();
}
function onResult(r) {
  if (r.td) { S.td = r.td; buildUI(); }
  if (arcade() && S.screen === 'arcade') return arcResult(r);
  if (!S.q || r.seq !== S.q.seq || S.screen !== 'checking') return;
  stopRetry();
  S.result = r; S.act = null; S.mSel = null;
  if (r.ms) S.ms = fixMs(r.ms);
  if (r.right) RUNNER.boost(); else RUNNER.trip();
  Object.assign(S, { score: r.score, streak: r.streak, answered: r.answered, correct: r.correct, kg: r.kg || 0, lure: r.lure || 1 });
  S.nextQ = r.next;
  S.lockUntil = Date.now() + r.lockMs;
  // Fishing mode: a right answer plays a quick cast before the catch card
  if (r.fish && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    S.screen = 'casting'; render();
    setTimeout(() => { if (S.screen === 'casting') { S.screen = 'feedback'; render(); } }, 1000);
    return;
  }
  S.screen = 'feedback';
  render();
  if (r.lockMs) setTimeout(() => {
    const b = document.getElementById('go');
    if (b && S.screen === 'feedback') { b.disabled = false; b.classList.remove('locking'); b.querySelector('.lbl').textContent = 'Next question'; b.focus(); }
  }, r.lockMs);
}

/* ---------- One map for the class: every 5 right answers earns a build on the board's map ---------- */
let buildOpen = false, buildPick = null, buildMsg = '';
function onTd(m) {
  S.td = m; buildMsg = m.msg || '';
  if (m.ok) { buildOpen = false; buildPick = null; buildMsg = ''; S.tdDone = Date.now(); setTimeout(buildUI, 2600); }
  buildUI();
}
function buildUI() {
  let box = document.getElementById('td-build');
  const on = S.td && ['ready', 'question', 'checking', 'feedback'].includes(S.screen) && window.GAMES && GAMES.tdInfo;
  if (!on) { if (box) box.remove(); buildOpen = false; return; }
  if (!box) { box = document.createElement('div'); box.id = 'td-build'; app.after(box); box.addEventListener('click', buildClick); }
  box.classList.toggle('open', buildOpen);
  const t = S.td, I = GAMES.tdInfo();
  const btn = S.tdDone && Date.now() - S.tdDone < 2500 ? '<span class="tdb-btn done">✓ Built! Look at the board.</span>' : t.tokens > 0
    ? `<button class="tdb-btn ready" data-b="open">🏗️ Build on the class map${t.tokens > 1 ? ` (${t.tokens})` : ''}</button>`
    : `<span class="tdb-btn">🏗️ Next build in ${t.next} right answer${t.next === 1 ? '' : 's'}</span>`;
  if (!buildOpen) { box.innerHTML = btn; return; }
  const slots = t.slots || [];
  const pads = I.pads.map(([x, y], i) => {
    const s = slots[i];
    return `<button class="tdb-pad ${s ? 'has' : 'empty'} ${buildPick && buildPick.pad === i ? 'on' : ''}" data-b="pad" data-i="${i}" style="left:${x / 10}%;top:${100 * y / I.h}%">${s ? `<img src="${esc(I.art(s[0], s[1]))}" alt=""><i>${s[1]}</i>` : '+'}</button>`;
  }).join('');
  let pick = '<p class="hint">Tap an empty base to build, or a tower to level it up.</p>';
  if (buildPick && !slots[buildPick.pad]) pick = `<div class="tdb-types">${I.towers.map((n, j) => `<button data-b="type" data-t="${j}"><img src="${esc(I.art(j, 1))}" alt=""><b>${esc(n)}</b><small>${esc(I.about[j])}</small></button>`).join('')}</div>`;
  else if (buildPick && slots[buildPick.pad]) { const s = slots[buildPick.pad]; pick = s[1] >= I.max ? '<p class="hint">That tower is at the top level. Pick another.</p>' : `<button class="btn primary" data-b="up">Level up ${esc(I.towers[s[0]])} to level ${s[1] + 1}</button>`; }
  box.innerHTML = `<div class="tdb-panel" role="dialog" aria-label="Build on the class map"><div class="tdb-head"><b>Your build${t.tokens > 1 ? `s: ${t.tokens}` : ''}</b><button class="btn small ghost" data-b="close">Close</button></div>
    <div class="tdb-map" style="aspect-ratio:${I.w}/${I.h};${I.map ? `background-image:url('${esc(I.map)}')` : ''}">${pads}</div>
    ${buildMsg ? `<p class="err">${esc(buildMsg)}</p>` : ''}${pick}</div>`;
}
function buildClick(e) {
  const b = e.target.closest('[data-b]'); if (!b) return;
  const a = b.dataset.b;
  if (a === 'open') { buildOpen = true; buildPick = null; buildMsg = ''; send('tdq', {}); }
  if (a === 'close') { buildOpen = false; buildPick = null; }
  if (a === 'pad') buildPick = { pad: +b.dataset.i };
  if (a === 'type' && buildPick) send('build', { pad: buildPick.pad, type: +b.dataset.t });
  if (a === 'up' && buildPick) send('build', { pad: buildPick.pad, up: true });
  buildUI();
}

/* ---------- arcade styles (games.js): the same questions as a maze, a plane or moles ---------- */
const arcade = () => window.GAMES && GAMES.isGame(S.style);
let arc = null, arcT = 0;
function arcMount() {
  const el = document.getElementById('arcade');
  if (!el) return;
  if (arc && el.firstElementChild) return;
  if (arc) arc.destroy();
  arc = GAMES.mount(el, S.style, {
    music: false,
    onPick: j => { if (S.paused || !S.q) return; S.choice = j; const seq = S.q.seq, td = arc && arc.summary ? arc.summary() : undefined; retry(() => send('answer', { seq, choice: j, td })); },
    onType: text => { if (S.paused || !S.q) return; const seq = S.q.seq; retry(() => send('type', { seq, text })); },
    onLetter: ch => { if (S.paused || !S.q) return; send('letter', { seq: S.q.seq, ch }); },
    onMatch: (item, ans) => { if (S.paused || !S.q) return; const seq = S.q.seq; retry(() => send('match', { seq, item, ans })); }
  });
}
function arcRound() {
  clearTimeout(arcT);
  arcMount();
  if (!arc || !S.q) return;
  const wait = Math.max(0, (S.lockUntil || 0) - Date.now());
  arcT = setTimeout(() => { S.arcWait = false; if (arc && S.q) arc.question(S.q); }, wait);
}
function arcResult(r) {
  if (!S.q || r.seq !== S.q.seq || S.arcWait) return;
  stopRetry();
  S.result = r; S.arcWait = true;
  if (r.right) RUNNER.boost(); else RUNNER.trip();
  Object.assign(S, { score: r.score, streak: r.streak, answered: r.answered, correct: r.correct, kg: r.kg || 0, lure: r.lure || 1 });
  const note = r.right ? (r.fish ? `${r.fish.icon ? 'You found' : 'You caught'} ${LB.catchPhrase(r.fish, S.subject)}! ${LB.fmtCatch(r.fish.kg, S.subject)}` : `Correct! +${r.gain}`) : (fishing() ? LB.missText(S.subject) : 'Not quite');
  if (arc) arc.result({ ...r, note });
  updateHud();
  S.q = r.next; S.lockUntil = Date.now() + Math.max(r.lockMs || 0, r.right ? 900 : 1800);
  arcRound();
}
/* Matching games: each pair is marked on its own; a finished board brings the next one */
function onMatchResult(r) {
  if (!arc || !S.q || r.seq !== S.q.seq) return;
  stopRetry();
  if (r.score != null) { Object.assign(S, { score: r.score, streak: r.streak, answered: r.answered, correct: r.correct, kg: r.kg || 0, lure: r.lure || 1 }); if (r.right) RUNNER.boost(); else RUNNER.trip(); }
  arc.matchResult(r); updateHud();
  if (r.next) { const nx = r.next; S.arcWait = true; setTimeout(() => { S.q = nx; S.arcWait = false; if (arc) arc.question(nx); }, 1100); }
}
function updateHud() { const h = document.getElementById('hud-slot'); if (h) h.innerHTML = hud(); }

function clsPick(j) {
  const c = S.cls;
  if (!c || c.phase !== 'question' || c.answered || S.sentChoice != null || S.paused || j >= c.q.answers.length) return;
  S.sentChoice = j; render();
  const seq = c.n, bet = S.bet;
  retry(() => send('answer', { seq, choice: j, bet }));
}

/* ---------- actions ---------- */
function answer(j) {
  if (S.paused) return;
  if (S.screen !== 'question' || !S.q || j >= S.q.answers.length) return;
  S.choice = j; S.screen = 'checking'; render();
  const seq = S.q.seq;
  retry(() => send('answer', { seq, choice: j }));
}
/* Typed questions: the pupil writes his answer */
function typedAnswer(text) {
  if (S.paused || S.screen !== 'question' || !S.q || !S.q.typed) return;
  text = String(text || '').trim().slice(0, 80); if (!text) return;
  S.typedText = text; S.screen = 'checking'; render();
  const seq = S.q.seq;
  retry(() => send('type', { seq, text }));
}
function typedHTML(done) {
  const r = S.result;
  if (done && r) return `<div class="typed-done ${r.right ? 'ok' : 'no'}"><div><span class="qlabel">You wrote</span><b>${esc(r.typed || S.typedText || '')}</b></div>${r.right && r.exact ? '' : `<div><span class="qlabel">${r.right ? 'Spelt' : 'Answer'}</span><b>${LB.ansHTML(r.answer)}</b></div>`}</div>`;
  return `<form class="typed-form" id="typed-form"><label class="sr" for="typed-in">Your answer</label>
    <input class="in typed-in" id="typed-in" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="Type your answer" ${S.screen === 'checking' ? `disabled value="${esc(S.typedText || '')}"` : 'data-autofocus'}>
    <button class="btn primary" ${S.screen === 'checking' ? 'disabled' : ''}>${S.screen === 'checking' ? 'Checking…' : 'Check'}</button></form>`;
}
// A challenge goes to the teacher; the pupil carries on playing
function challenge() {
  const r = S.result; if (!r || !r.canChallenge || S.challenged === r.logAt) return;
  S.challenged = r.logAt; S.chalNote = 'Sent to your teacher. Carry on: you’ll hear if it’s accepted.';
  send('challenge', { at: r.logAt }); render();
}
/* ---------- the newer modes (modes.js) ---------- */
const fixMs = ms => (ms && ms.frozenIn != null ? { ...ms, frozenUntil: Date.now() + ms.frozenIn } : ms);
const MD = () => (window.MODES && MODES[S.mode]) || null;
function onAct(a) {
  if (a.ms) S.ms = fixMs(a.ms); if (a.score != null) S.score = a.score;
  if (a.kind === 'password' || a.kind === 'build' || a.kind === 'throw') { if (a.kind !== 'password') showToast(a.text); S.mSel = null; return render(); }
  S.act = a; render();
}
function mact(t) {
  const d = { ...t.dataset }; delete d.act;
  if (d.i != null) d.i = +d.i; if (d.k != null) d.k = +d.k;
  send('act', d);
  if (['chest', 'packet', 'steal', 'guess'].includes(d.kind)) { S.actWait = true; app.querySelectorAll('[data-act=mact]').forEach(b => (b.disabled = true)); }
}
function showToast(text) { if (!text) return; S.toast = text; render(); clearTimeout(S.toastT); S.toastT = setTimeout(() => { S.toast = ''; render(); }, 2500); }
// Cash and snowballs change while the pupil is reading a question: refresh the panel without redrawing the question
function refreshMode() {
  const pn = document.getElementById('m-panel'); const md = MD();
  if (pn && md && md.ui.panel) pn.innerHTML = md.ui.panel(S);
  const h = document.getElementById('hud-slot') || null; if (!h) { const hs = app.querySelector('.pupil-hud'); if (hs && md) hs.outerHTML = hud(); } else h.innerHTML = hud();
  if (md && md.ui.blocked && (md.ui.blocked(S) ? !app.querySelector('.m-frozen') : app.querySelector('.m-frozen'))) render();
  if (md && md.ui.before && md.ui.before(S) && !app.querySelector('.m-pw')) render();
}
// After a right answer some modes ask for a choice (a chest, a packet, a hack) before the next question
const mPending = r => { const md = MD(); if (!md || !r || !r.right) return false; if (r.prompt && !S.act) return true; return !!(S.act && (S.act.targets || S.act.hack)); };
const mOwnNext = r => { const md = MD(); return !!(md && r && r.right && r.prompt && S.act && md.ui.outcome); };   // the prompt's outcome carries its own Next button
function mPromptHTML(r) {
  const md = MD(); if (!md || !r) return '';
  if (r.prompt && !S.act && md.ui.prompt) return md.ui.prompt(r, S);
  if (S.act && md.ui.outcome) return md.ui.outcome(S.act, S) + (mPending(r) ? '' : `<button class="btn primary go" id="go" data-act="next" data-autofocus><span class="lbl">Next question</span><span class="bar"></span></button>`);
  return '';
}
const modePanel = () => { const md = MD(); return md && md.ui.panel ? `<div id="m-panel">${md.ui.panel(S)}</div>` : ''; };
function onChallengeResult(m) {
  if (m.score != null) Object.assign(S, { score: m.score, correct: m.correct });
  S.toast = m.status === 'accepted' ? `Your teacher accepted “${m.text}”${m.gain ? `: +${m.gain}` : ''}` : `Your teacher checked “${m.text}”: it stays wrong.`;
  render(); clearTimeout(S.toastT); S.toastT = setTimeout(() => { S.toast = ''; render(); }, 3500);
}
function nextQuestion() {
  if (S.paused) return;
  if (Date.now() < (S.lockUntil || 0)) return;
  if (S.screen === 'feedback' && mPending(S.result)) return;
  if (S.screen === 'feedback') { S.q = S.nextQ; S.result = null; S.act = null; }
  if (!S.q) return;
  S.screen = 'question'; render();
}
function startTick() {
  if (tickT) return;
  tickT = setInterval(() => {
    if (S.paused) return;
    const el = document.getElementById('hud-time');
    const cl = document.getElementById('cls-left');
    if (cl && S.cls) { const left = Math.ceil((S.clsEndAt - Date.now()) / 1000); if (left > 0) cl.textContent = left; else if (S.screen === 'class' && !S.cls.answered && S.cls.phase === 'question') render(); }
    const fz = document.getElementById('frenzy-left');
    if (fz) { const f = Math.ceil((S.frenzyUntil - Date.now()) / 1000); if (f > 0) fz.textContent = f; else { S.frenzyUntil = 0; render(); } }
    if (!S.endAt) return;
    const left = S.endAt - Date.now();
    if (el) el.textContent = fmtTime(left);
    if (left <= 0 && !['ended', 'timeup'].includes(S.screen)) { stopRetry(); S.screen = 'timeup'; render(); }
  }, 250);
}

/* ---------- rendering ---------- */
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const fishing = () => S.mode === 'fishing';
const lurePips = n => `<span class="flames lure" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${n >= i ? 'on' : ''}"></i>`).join('')}</span>`;
function frenzyBar() {
  return fishing() && S.frenzyUntil > Date.now() ? `<div class="frenzy-banner" role="status"><b>${esc(THEME.modes().event)}!</b><span>Every catch weighs double for <span id="frenzy-left">${Math.ceil((S.frenzyUntil - Date.now()) / 1000)}</span>s</span></div>` : '';
}
const teamLine = () => (S.team ? `<div class="team-strip" style="--team:${esc(S.team.colour)}">Team <b>${esc(S.team.name)}</b></div>` : '');
function hud() {
  if (fishing()) return `${frenzyBar()}${teamLine()}<div class="hud pupil-hud fish-hud">
    <div class="stat"><div class="k">Time left</div><div class="v" id="hud-time">${S.endAt ? fmtTime(S.endAt - Date.now()) : '∞'}</div></div>
    <div class="stat"><div class="k">Total ${LB.catchNoun(S.subject)}</div><div class="v">${LB.fmtCatch(S.kg, S.subject)}</div></div>
    <div class="stat mult"><div class="k">Lure level</div><div class="v">${S.lure}${lurePips(S.lure)}</div></div>
  </div>`;
  const showNext = S.screen === 'question' || S.screen === 'ready' || S.screen === 'arcade';
  const m = showNext ? multFor(S.streak + 1) : multFor(Math.max(1, S.streak));
  return `${teamLine()}<div class="hud pupil-hud">
    <div class="stat"><div class="k">Time left</div><div class="v" id="hud-time">${S.endAt ? fmtTime(S.endAt - Date.now()) : '∞'}</div></div>
    <div class="stat"><div class="k">${MD() ? MD().ui.hud(S)[0] : 'Points'}</div><div class="v">${MD() ? MD().ui.hud(S)[1] : S.score.toLocaleString('en-GB')}</div></div>
    <div class="stat"><div class="k">Streak</div><div class="v">${S.streak}${LB.flames(S.streak)}</div></div>
    <div class="stat mult"><div class="k">${showNext ? 'Next correct' : 'Multiplier'}</div><div class="v">${fmtMult(m)}</div></div>
  </div>`;
}
function answersHTML(done) {
  const q = S.q, r = S.result;
  return `<div class="answers ${LB.hasImgAnswers(q) ? 'pics' : ''}">${q.answers.map((a, j) => {
    let cls = `ans a${j}`;
    if (done && r) cls += j === r.correctIndex ? ' right' : j === r.choice ? ' wrong' : ' dim';
    else if (S.screen === 'checking') cls += j === S.choice ? ' picked' : ' dim';
    return `<button class="${cls}" data-act="answer" data-i="${j}" ${S.screen !== 'question' ? 'disabled' : ''}><span class="key">${THEME.keyLabel(j)}</span><span>${LB.ansHTML(a)}</span></button>`;
  }).join('')}</div>`;
}
function joinHTML() {
  return `<div class="gate"><form class="gate-card" id="join">
    ${LB.mark}
    ${window.APP.schoolLine()}
    <h1 style="font-size:24px">Join a game</h1>
    <div class="field"><label for="code">Game code</label><input class="in code-in" id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="Code" value="${esc(S.code)}"></div>
    <div class="field"><label for="name">Your name</label><input class="in" id="name" autocomplete="off" maxlength="20" placeholder="First name" value="${esc(S.name)}"></div>
    <p class="err" id="join-msg" role="alert">${esc(S.msg || '')}</p>
    <button class="btn primary">Join</button>
    <p class="foot"><a href="${window.APP.teacherUrl}">Teacher sign-in</a></p>
  </form></div>`;
}
const GAME_SCREENS = ['ready', 'question', 'checking', 'casting', 'feedback', 'arcade', 'class'];
/* Gameshow quiz and Win or lose: the teacher sets the pace; this screen follows the board */
function classHTML() {
  const c = S.cls, gs = c.mode === 'gameshow';
  const head = `<span class="qlabel">Question ${c.n} of ${c.of}${c.bonus ? ' · <b class="cls-bonus">Bonus: double points</b>' : ''}${c.double ? ' · <b class="cls-bonus">×2 on</b>' : ''}</span>`;
  const score = `<div class="hud pupil-hud cls-hud"><div class="stat"><div class="k">Points</div><div class="v">${(S.score || 0).toLocaleString('en-GB')}</div></div><div class="stat"><div class="k">Streak</div><div class="v">${S.streak || 0}${LB.flames(S.streak || 0)}</div></div>${c.phase === 'question' && !c.answered ? `<div class="stat"><div class="k">Time</div><div class="v" id="cls-left">${Math.max(0, Math.ceil((S.clsEndAt - Date.now()) / 1000))}</div></div>` : ''}</div>`;
  if (c.phase === 'reveal') {
    const L = c.last || {}, right = c.q.answers[L.correctIndex];
    const verdict = L.none ? `<div class="verdict bad pop"><div><h3>No answer</h3><p>The answer was ${LB.ansHTML(right)}.</p></div></div>`
      : L.right ? `<div class="verdict good pop"><div><h3>Correct! +${L.gain}</h3><p>${c.mode === 'winlose' ? `You bet ${L.bet} and won it.` : `Streak ${S.streak}`}</p></div></div>`
      : `<div class="verdict bad pop"><div><h3>Not quite${L.gain < 0 ? ` · ${L.gain}` : ''}</h3><p>The answer was ${LB.ansHTML(right)}.${c.mode === 'winlose' && L.bet ? ` You bet ${L.bet}.` : ''}</p></div></div>`;
    return `<div class="wrap play">${score}<div class="stage pop">${head}${LB.qHTML(c.q)}${verdict}${L.why ? `<span class="why" style="margin:0 auto">${esc(L.why)}</span>` : ''}<p class="hint" style="margin:0;text-align:center">Look at the board. The next question comes when your teacher is ready.</p></div></div>`;
  }
  if (c.answered) return `<div class="wrap play">${score}<div class="stage center pop">${head}<h2 style="margin:0">Answer locked in</h2><p class="hint">${LB.ansHTML(c.q.answers[c.answered.shown])}${c.answered.bet ? ` · bet ${c.answered.bet}` : ''}</p><p class="hint">Look at the board.</p></div></div>`;
  const left = S.clsEndAt - Date.now();
  if (left <= 0) return `<div class="wrap play">${score}<div class="stage center pop">${head}<h2 style="margin:0">Time’s up</h2><p class="hint">Look at the board.</p></div></div>`;
  if (c.mode === 'winlose' && !S.bet) return `<div class="wrap play">${score}<div class="stage pop">${head}${LB.qHTML(c.q)}<h2 style="margin:0;text-align:center">How many points do you bet?</h2>
    <div class="bets">${c.bets.map((b, k) => `<button class="btn big-go bet" data-act="cls-bet" data-bet="${b}"><span class="key">${k + 1}</span>${b}</button>`).join('')}</div></div></div>`;
  const life = gs && c.life ? `<div class="lifelines"><button class="btn small" data-act="cls-life" data-kind="fifty" ${c.life.fifty ? '' : 'disabled'}>50:50</button><button class="btn small" data-act="cls-life" data-kind="time" ${c.life.time ? '' : 'disabled'}>+10 s</button><button class="btn small" data-act="cls-life" data-kind="double" ${c.life.double ? '' : 'disabled'}>Double</button></div>` : '';
  return `<div class="wrap play">${score}<div class="stage pop">${head}${LB.qHTML(c.q)}
    <div class="answers ${LB.hasImgAnswers(c.q) ? 'pics' : ''}">${c.q.answers.map((a, j) => c.hide.includes(j) ? `<button class="ans a${j} gone" disabled aria-hidden="true"></button>` : `<button class="ans a${j} ${S.sentChoice === j ? 'picked' : ''}" data-act="cls-answer" data-i="${j}" ${S.sentChoice != null ? 'disabled' : ''}><span class="key">${THEME.keyLabel(j)}</span><span>${LB.ansHTML(a)}</span></button>`).join('')}</div>
    ${life}${S.bet ? `<p class="hint" style="margin:0;text-align:center">Bet: ${S.bet}</p>` : ''}</div></div>`;
}
function render() {
  clearInterval(app._lock);
  let h = '';
  if (S.screen === 'arcade' && !S.paused) {
    if (arc && document.getElementById('arcade')) { updateHud(); return; }
    app.innerHTML = `<div class="wrap play arcade-wrap"><div id="hud-slot">${hud()}</div><div class="stage arcade-stage" id="arcade"></div></div>`;
    document.body.classList.toggle('water', false);
    if (S.mode === 'classic' && S.style !== 'tower') RUNNER.show(THEME.current, S.runner); else RUNNER.hide();
    arc = null; arcMount();
    if (S.q && !S.arcWait) arcRound();
    return;
  }
  if (arc && S.screen !== 'arcade') { arc.destroy(); arc = null; }
  if (arc && S.paused) { arc.destroy(); arc = null; }
  if (S.paused && GAME_SCREENS.includes(S.screen)) {
    app.innerHTML = `<div class="wrap play">${hud()}<div class="stage center pop"><div class="paused-card"><div class="bars" aria-hidden="true"><i></i><i></i></div>
      <h1 style="font-size:clamp(30px,6vw,48px)">Paused</h1><p class="hint" style="margin:0">Eyes on the board. The game carries on when your teacher is ready.</p></div></div></div>`;
    document.body.classList.toggle('water', fishing());
    return;
  }
  switch (S.screen) {
    case 'join': h = joinHTML(); break;
    case 'pickname': h = `<div class="gate"><div class="gate-card" style="max-width:640px">${LB.mark}<h1 style="font-size:24px">Which one are you?</h1>
      <p class="hint" style="margin:0">Your teacher is using the class list. Tap your name.</p>
      ${S.pick.length ? `<div class="pick-names">${S.pick.map(n => `<button data-act="pick-name" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '<p>Every name on the list has joined. Ask your teacher.</p>'}
      <button class="btn ghost small" data-act="leave">Back</button></div></div>`; break;
    case 'class': h = classHTML(); break;
    case 'connecting': h = S.rejoin
      ? `<div class="gate"><div class="gate-card center">${LB.mark}<h1 style="font-size:24px">Rejoining your game…</h1><p>Game ${esc(S.code)} as ${esc(S.name || '')}</p><button class="btn" data-act="leave">Join a different game</button></div></div>`
      : `<div class="gate"><div class="gate-card center">${LB.mark}<h1 style="font-size:24px">Joining…</h1><p>Finding game ${esc(S.code)}</p></div></div>`; break;
    case 'lost': h = `<div class="gate"><div class="gate-card">${LB.mark}<h1 style="font-size:24px">Can’t reach your game</h1><p>Check the internet connection, then try again. If the game has finished, join a new one.</p>
      <button class="btn primary" data-act="reconnect">Try again</button><button class="btn" data-act="leave">Join a different game</button></div></div>`; break;
    case 'lobby': h = `<div class="gate"><div class="gate-card center">${LB.mark}<span class="qlabel">${esc(S.title || '')}</span><h1 style="font-size:30px">You’re in, ${esc(S.name)}!</h1>${S.team ? `<p class="team-badge" style="--team:${esc(S.team.colour)}">Team <b>${esc(S.team.name)}</b></p>` : ''}
      <p>Look at the board. The game starts when your teacher is ready.</p><div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>
      <button class="btn ghost small" data-act="leave">Leave game</button></div></div>`; break;
    case 'ready': {
      const locked = Date.now() < (S.lockUntil || 0);
      h = `<div class="wrap play">${hud()}<div class="stage center pop"><span class="qlabel">Question ${S.answered + 1}</span>
        <button class="btn primary big-go" data-act="show" ${locked ? 'disabled' : 'data-autofocus'}>Show question</button><span class="hint">or press Enter</span></div></div>`;
      if (locked) app._lock = setTimeout(render, S.lockUntil - Date.now() + 20);
      break;
    }
    case 'question': case 'checking':
      if (MD() && MD().ui.before && MD().ui.before(S)) { h = `<div class="wrap play">${hud()}${MD().ui.before(S)}</div>`; break; }
      if (MD() && MD().ui.blocked && MD().ui.blocked(S)) { h = `<div class="wrap play">${hud()}${MD().ui.blocked(S)}</div>`; setTimeout(() => { if (!(MD() && MD().ui.blocked(S))) render(); else { const e = document.getElementById('m-thaw'); if (e) e.textContent = Math.ceil((S.ms.frozenUntil - Date.now()) / 1000); } }, 500); break; }
      h = `<div class="wrap play">${hud()}${MD() && MD().ui.banner ? MD().ui.banner(S) : ''}<div class="stage pop">${S.q.review ? `<div class="review-banner">↺ Review ${S.q.review.n} of ${S.q.review.of}: a question you got wrong last time. No points, just practice.</div>` : `<span class="qlabel">Question ${S.answered + 1}</span>`}${LB.qHTML(S.q)}${S.q.typed ? typedHTML(false) : answersHTML(false)}
        <span class="hint">${S.screen === 'checking' ? 'Checking…' : S.q.typed ? 'Type your answer, then press Enter' : `Click an answer, or press 1–${S.q.answers.length}`}</span></div>${modePanel()}</div>`; break;
    case 'casting':
      h = `<div class="wrap play">${hud()}<div class="stage center cast-stage"><div class="rod" role="img" aria-label="Casting"></div><span class="qlabel">Casting…</span></div></div>`; break;
    case 'feedback': {
      const r = S.result, locked = Date.now() < S.lockUntil;
      if (r.fish) {
        const f = r.fish, t = LB.FISH_TIERS[f.tier];
        h = `<div class="wrap play">${hud()}<div class="stage center catch ${f.tier >= 3 ? 'sparkle' : ''}" style="--tier:${t.colour}">
          ${f.tier >= 3 ? `<div class="burst" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg"></i>`).join('')}</div>` : ''}
          <span class="tier-chip">${t.name}</span>
          <div class="catch-fish">${LB.catchSVG(f, 220)}</div>
          <h2 class="catch-name">${f.icon ? 'You found' : 'You caught'} ${esc(LB.catchPhrase(f, S.subject))}!</h2>
          <div class="catch-kg">${LB.fmtCatch(f.kg, S.subject)}${f.doubled ? ` <span class="x2">×2 ${esc(THEME.modes().event)}</span>` : ''}</div>
          <p class="hint" style="margin:0">Streak ${r.streak} · next cast with lure level ${r.lure}</p>
          <button class="btn primary go" id="go" data-act="next" data-autofocus><span class="lbl">Next question</span><span class="bar"></span></button>
        </div></div>`;
        break;
      }
      const verdict = r.review
        ? `<div class="verdict ${r.right ? 'good' : 'bad'} pop"><div><h3>${r.right ? 'Right!' : 'Not quite'}</h3><p>${r.reviewDone ? 'Review done. Now the game proper.' : 'Review question: practice only.'}</p>${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}</div>`
        : r.right
        ? `<div class="verdict good pop"><div><h3>Correct!${MD() && MD().ui.gainText ? ' ' + MD().ui.gainText(r) : r.gain ? ' +' + r.gain : ''}</h3><p>Streak ${r.streak}${MD() ? '' : ' · ' + fmtMult(multFor(r.streak))}${r.note ? ' · ' + esc(r.note) : ''}</p>${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}</div>`
        : `<div class="verdict bad pop"><div><h3>${fishing() ? LB.missText(S.subject) : 'Not quite'}</h3><p>${S.q.typed ? 'The answer is shown above.' : 'The right answer is highlighted.'}${r.lost > 1 ? ` Streak of ${r.lost} lost.` : ''}${fishing() ? ' Lure back to level 1.' : ''}</p>${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}</div>`;
      h = `<div class="wrap play">${hud()}<div class="stage"><span class="qlabel">Question ${S.answered}</span>${LB.qHTML(S.q)}${S.q.typed ? typedHTML(true) : answersHTML(true)}
        ${verdict}${r.canChallenge ? (S.challenged === r.logAt ? `<p class="hint chal-sent">${esc(S.chalNote)}</p>` : `<button class="btn small ghost chal-btn" data-act="challenge" title="Ask your teacher to check this answer">Challenge this marking</button>`) : ''}${mPending(r) || mOwnNext(r) ? '' : `<button class="btn primary go ${locked ? 'locking' : ''}" id="go" data-act="next" ${locked ? 'disabled' : 'data-autofocus'}><span class="lbl">${locked ? 'Wait a moment…' : 'Next question'}</span><span class="bar"></span></button>`}</div>${mPromptHTML(r)}</div>${modePanel()}</div>`;
      break;
    }
    case 'timeup': h = `<div class="wrap play">${hud()}<div class="stage center pop"><h1 style="font-size:clamp(32px,6vw,52px)">Time’s up!</h1><p class="hint">Look at the board for the results.</p></div></div>`; break;
    case 'ended': {
      const f = S.final || {};
      const acc = f.answered ? Math.round(100 * f.correct / f.answered) : 0;
      h = `<div class="wrap play"><div class="stage center pop">
        <span class="qlabel">Game over · ${esc(S.title || '')}</span>
        ${f.team ? `<p class="team-badge" style="--team:${esc(f.team.colour)}">Team <b>${esc(f.team.name)}</b> came ${ordinal(f.team.place)} of ${f.team.of} with ${esc(f.team.total)}</p>` : ''}
        ${f.rank ? `<h1 style="font-size:clamp(32px,6vw,56px)">You came ${ordinal(f.rank)}</h1><p class="hint" style="margin:0">out of ${f.of} ${f.rankBy === 'points' ? '' : `(ranked by ${f.rankBy === 'correct' ? 'correct answers' : `accuracy, for pupils with ${LB.MIN_FOR_ACCURACY} or more answers`})`}</p>` : '<h1>Game over</h1>'}
        <div class="summary" style="max-width:640px">
          ${f.mode === 'fishing'
            ? `<div class="stat"><div class="k">Total ${LB.catchNoun(S.subject)}</div><div class="v">${LB.fmtCatch(f.kg || 0, S.subject)}</div></div>`
            : `<div class="stat"><div class="k">${esc(f.unit || 'Points')}</div><div class="v">${f.valText ? esc(f.valText) : (f.score || 0).toLocaleString('en-GB')}</div></div>`}
          <div class="stat"><div class="k">Correct</div><div class="v">${f.correct || 0}/${f.answered || 0}</div></div>
          <div class="stat"><div class="k">Accuracy</div><div class="v">${acc}%</div></div>
          <div class="stat"><div class="k">Best streak</div><div class="v">${f.best || 0}</div></div>
        </div>
        ${f.mode === 'fishing' && f.biggest ? `<p class="hint" style="margin:0">${LB.catchUnit() ? "Your best treasure" : "Your biggest catch"}: <strong style="color:${LB.FISH_TIERS[f.biggest.tier].colour}">${LB.FISH_TIERS[f.biggest.tier].name} ${esc(f.biggest.name)}</strong>, ${LB.fmtCatch(f.biggest.kg, S.subject)}</p>` : ''}
        ${(f.review || []).length ? `<div class="review"><h2 class="side-h" style="margin-top:8px">Questions to look at again</h2><ol>${f.review.map(r => `<li><div class="rq">${esc(r.q)}</div><div class="ra"><span class="yours">You said: ${esc(r.yours)}</span><span class="right">Answer: ${esc(r.answer)}</span></div>${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}</li>`).join('')}</ol></div>`
          : (f.answered ? '<p class="hint" style="margin:0">You didn’t get any questions wrong. Brilliant!</p>' : '')}
        <button class="btn" data-act="leave">Join another game</button></div></div>`;
      break;
    }
  }
  app.innerHTML = h + (S.toast ? `<div class="toast show pupil-toast" role="status">${esc(S.toast)}</div>` : '');
  document.body.classList.toggle('water', fishing() && ['ready', 'question', 'checking', 'casting', 'feedback', 'timeup'].includes(S.screen));
  // Classic mode: the runner strip sits above the question
  if (S.mode === 'classic' && S.style !== 'tower' && [...GAME_SCREENS, 'timeup'].includes(S.screen)) RUNNER.show(THEME.current, S.runner); else RUNNER.hide();
  typeset(app);
  const f = app.querySelector('[data-autofocus]') || (S.screen === 'join' && document.getElementById(S.code ? 'name' : 'code'));
  if (f) f.focus();
  buildUI();
}

/* ---------- events ---------- */
// DEMO as the game code opens the guided demo (real codes never contain an O)
app.addEventListener('input', e => { if (e.target.id === 'code' && e.target.value.replace(/\s/g, '').toUpperCase() === 'DEMO') location.href = 'demo.html'; });
app.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'typed-form') { if (S.screen === 'question' && S.q && S.q.typed) { const el = document.getElementById('typed-in'); typedAnswer(el ? el.value : ''); } return; }
  if (e.target.id !== 'join') return;
  const typed = document.getElementById('code').value.replace(/\s/g, '').toUpperCase();
  const raw = document.getElementById('name').value;
  if (typed === 'DEMO') { location.href = 'demo.html'; return; }
  const msg = document.getElementById('join-msg');
  // A 5-character code with letters is an assignment or revision folder, played on your own
  if (window.ASSIGN && ASSIGN.isCode(typed)) { S.screen = 'assign'; return ASSIGN.start(typed, raw); }
  const code = typed.replace(/\D/g, '');
  S.code = code; S.name = raw;
  if (code.length !== 6) { msg.textContent = 'Check the code: live games have 6 numbers, assignments have 5 letters and numbers.'; return; }
  const chk = LB.checkName(raw);
  if (!chk.ok) { msg.textContent = chk.msg; return; }
  join(code, chk.name);
});
app.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t || t.disabled) return;
  const act = t.dataset.act;
  if (act === 'answer') answer(+t.dataset.i);
  if (act === 'challenge') challenge();
  if (act === 'pick-name') join(S.code, t.dataset.name);
  if (act === 'mact') mact(t);
  if (act === 'mbay') { const i = +t.dataset.i, sl = S.ms && S.ms.slots && S.ms.slots[i]; if (sl) send('act', { kind: 'build', i, k: sl.k }); else { S.mSel = S.mSel === i ? null : i; refreshMode(); } }
  if (act === 'cls-answer') clsPick(+t.dataset.i);
  if (act === 'cls-bet') { S.bet = +t.dataset.bet; render(); }
  if (act === 'cls-life') send('life', { kind: t.dataset.kind });
  if (act === 'show' || act === 'next') nextQuestion();
  if (act === 'leave') leave('');
  if (act === 'reconnect') { S.screen = 'connecting'; connect(); }
});
document.addEventListener('keydown', e => {
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT') return;
  if (S.screen === 'class' && S.cls && S.cls.phase === 'question' && /^[1-6]$/.test(e.key)) {
    e.preventDefault();
    if (S.cls.mode === 'winlose' && !S.bet) { const b = S.cls.bets[+e.key - 1]; if (b) { S.bet = b; render(); } }
    else if (!S.cls.hide.includes(+e.key - 1)) clsPick(+e.key - 1);
    return;
  }
  if (S.screen === 'feedback' && /^[1-3]$/.test(e.key) && S.result && S.result.prompt && !S.act) { const b = app.querySelectorAll('.m-chest[data-act=mact]')[+e.key - 1]; if (b) { e.preventDefault(); mact(b); } return; }
  if (S.screen === 'feedback' && (e.key === 'Enter' || e.key === ' ') && mPending(S.result)) return;
  if (S.screen === 'question' && /^[1-4]$/.test(e.key)) { e.preventDefault(); answer(+e.key - 1); }
  else if ((e.key === 'Enter' || e.key === ' ') && (S.screen === 'ready' || S.screen === 'feedback') && tag !== 'BUTTON') { e.preventDefault(); nextQuestion(); }
});

/* ---------- start: rejoin automatically after a refresh ---------- */
// A QR code from the host screen opens this page with ?code=123456: fill it in and go to the name box
{ const c = (new URLSearchParams(location.search).get('code') || '').replace(/\D/g, '').slice(0, 6); if (c.length === 6) S.code = c; }
// A QR code or link for an assignment opens it straight away (?a=CODE)
const assignCode = (new URLSearchParams(location.search).get('a') || '').toUpperCase();
if (location.search) history.replaceState(null, '', location.pathname);
let saved = assignCode ? null : store.get(SESSION);
// A new code from a QR code or link wins over the last game this device was in
if (saved && S.code && S.code !== saved.code) { store.del(SESSION); saved = null; }
if (assignCode && window.ASSIGN && ASSIGN.isCode(assignCode)) { S.screen = 'assign'; ASSIGN.start(assignCode, ''); } else
// Rejoin only a game from the last hour (a refresh or a dropped laptop), and say so with a way out
if (saved && saved.chan && Date.now() - saved.at < 3600e3) {
  Object.assign(S, { code: saved.code, chan: saved.chan, name: saved.name, screen: 'connecting', rejoin: true });
  connect();
} else render();
})();

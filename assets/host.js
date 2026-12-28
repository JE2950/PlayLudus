/* Quiz app — host screen: lobby, live leaderboard and stats, results download.
   The teacher's tab is the game: it marks every answer and holds all scores.
   Pupil names and scores live only in this tab (and this laptop's browser storage so a refresh can resume). */
(function () {
'use strict';
if (!window.APP.configured) return; // config.js shows the setup message

const { esc, rid, shuffle, fmtTime, multFor, fmtMult, typeset } = LB;
const cfg = window.APP;
const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey); // shares the teacher's sign-in
const app = document.getElementById('app');
const STORE = window.APP.storagePrefix + '.hostgame';
const JOIN_URL = window.APP.joinAddress;
const setId = new URLSearchParams(location.search).get('set');

let G = null;                 // the game
let lobby = null;             // lobby channel
const chans = new Map();      // pid -> pupil channel
let ui = { tab: 'board' };
let tickTimer = null;

const validQ = LB.validQ;

/* ---------- persistence (this laptop only) ---------- */
let saveT;
function persist(now) {
  clearTimeout(saveT);
  const go = () => { try { G.savedAt = Date.now(); localStorage.setItem(STORE, JSON.stringify(G)); } catch (e) {} };
  if (now) go(); else saveT = setTimeout(go, 800);
}
function stored() {
  try {
    const g = JSON.parse(localStorage.getItem(STORE) || 'null');
    // A saved game is only for resuming after an accidental close. After 3 hours it is wiped from this laptop.
    if (g && Date.now() - g.savedAt >= 3 * 3600e3) { localStorage.removeItem(STORE); return null; }
    if (g && g.setId === setId && g.phase !== 'setup' && g.kx) return g;
  } catch (e) {}
  return null;
}
window.addEventListener('beforeunload', e => {
  if (G && (G.phase === 'lobby' || G.phase === 'playing')) { persist(true); e.preventDefault(); e.returnValue = ''; }
});

/* ---------- boot ---------- */
async function boot() {
  if (!setId) return fatal('No set chosen', 'Open the teacher library and click Host on a set.');
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return fatal('Sign in first', 'Hosting a game needs a teacher account.', true);
  const { data, error } = await sb.from('sets').select('*').eq('id', setId).single();
  if (error || !data) return fatal('Couldn’t load that set', 'Check your connection, or go back to the library and try again.');
  const questions = LB.cleanQs(data.questions);
  if (!questions.length) return fatal('This set has no finished questions', 'Add at least one question with its answers first.');
  G = {
    code: null, setId, title: data.title || 'Untitled set', questions,
    subject: THEME.subjectFor(data), kx: null,
    settings: { minutes: 10, rankBy: 'points', mode: 'classic', style: 'quiz' /* live games use answer buttons, or Tower defence; the other single-player games are for assignments only */, shuffle: true, teams: 0, answers: 'pick', challenges: true, raceKm: 20, steal: true, freezeS: 5, safeS: 20, hackOn: true, hackPct: 20 },
    feed: [],
    accepted: {}, challenges: [],
    roster: null, rosterName: '', review: { how: 'open', n: 5 }, reviewFile: null,   // class list (names only) and review-first settings   // typed answers: extra answers accepted this game, and pupils' challenges
    paused: false, pausedAt: null,
    biggest: null, frenzyUntil: null, nextFrenzyAt: null,
    phase: 'setup', endAt: null, startedAt: null, endedAt: null,
    pupils: {}, blocked: [], blockedNames: [], qstats: {}
  };
  questions.forEach(q => (G.qstats[q.id] = { seen: 0, right: 0, wrong: {} }));
  try { G.classId = new URLSearchParams(location.search).get('class') || localStorage.getItem(cfg.storagePrefix + '.class.' + setId) || ''; } catch (e) { G.classId = ''; }
  ui.resume = stored();
  // Classes are optional: if the table isn't there yet, the picker simply doesn't show
  sb.from('classes').select('id,name').eq('archived', false).order('name').then(r => {
    ui.classes = r.error ? null : r.data || [];
    if (ui.classes && G.classId && !ui.classes.some(c => c.id === G.classId)) G.classId = '';
    if (G.phase === 'setup') render();
  }, () => {});
  render();
  THEME.takeover(G.subject, render);   // the subject's look takes over from the library's
}
function fatal(title, msg, signIn) {
  app.innerHTML = `<div class="gate"><div class="gate-card">${LB.mark}<h1 style="font-size:24px">${esc(title)}</h1><p>${esc(msg)}</p>
    <a class="btn primary" href="teacher.html">${signIn ? 'Go to teacher sign-in' : 'Back to the library'}</a></div></div>`;
}

/* ---------- realtime ---------- */
function subscribe(name, handlers) {
  return new Promise(resolve => {
    const ch = sb.channel(name, { config: { broadcast: { self: false } } });
    Object.entries(handlers).forEach(([ev, fn]) => ch.on('broadcast', { event: ev }, ({ payload }) => fn(payload || {})));
    let done = false;
    ch.subscribe(status => {
      if (status === 'SUBSCRIBED' && !done) { done = true; resolve(ch); }
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !done) { done = true; resolve(null); }
    });
  });
}
const send = (ch, event, payload) => ch && ch.send({ type: 'broadcast', event, payload }).catch(() => {});

async function openLobby() {
  CF.recent().then(r => { ui.cfRecent = r; if (G.phase === 'lobby') render(); });
  lobby = await subscribe(LB.lobbyChannel(G.code), { join: onJoin });
  return !!lobby;
}
async function pupilChannel(pid) {
  if (chans.has(pid)) return chans.get(pid);
  const ch = await subscribe(LB.pupilChannel(G.code, G.pupils[pid].chan), {
    hello: () => { const p = G.pupils[pid]; if (p) { p.lastActive = Date.now(); send(ch, 'state', stateFor(p)); } },
    answer: m => onAnswer(pid, m),
    type: m => onTyped(pid, m),
    letter: m => onLetter(pid, m),
    match: m => onMatch(pid, m),
    life: m => onLife(pid, m),
    tdq: () => { const p = G.pupils[pid]; if (p && pupilsBuild()) send(ch, 'td', tdFor(p)); },
    build: m => onBuild(pid, m),
    challenge: m => onChallenge(pid, m),
    act: m => onAct(pid, m)
  });
  if (ch) chans.set(pid, ch);
  return ch;
}
function dropChannel(pid) {
  const ch = chans.get(pid);
  if (ch) { sb.removeChannel(ch); chans.delete(pid); }
}

/* ---------- game logic ---------- */
function newPupil(name, pub, chan) {
  let pid; do { pid = rid(10); } while (G.pupils[pid]);   // pid is this tab's own label for the pupil; it is never sent anywhere
  return { pid, pub, chan, name, runner: RUNNER.deal(G.subject, G.runnerBag || (G.runnerBag = [])), score: 0, kg: 0, catches: 0, biggest: null, streak: 0, best: 0, answered: 0, correct: 0, deck: [], last: null, cur: null, perm: null, log: [], seq: 0, lockUntil: 0, lastActive: Date.now(), lastResult: null, joinedAt: Date.now() };
}
const towerOn = () => G && G.settings.style === 'tower' && G.settings.mode === 'classic';
const classSiege = () => towerOn() && G.settings.towerMode === 'class';
const pupilsBuild = () => classSiege() && G.settings.towerBuild === 'pupils';
const wordStyle = () => window.GAMES && GAMES.isWord(G.settings.style);
const playStyle = () => (classSiege() ? 'quiz' : wordStyle() && !playable().length ? 'quiz' : G.settings.style || 'quiz');   // a word game needs written answers
/* The newer live modes (modes.js): Tower Climb, Grand Prix, Gold Rush, Snowball Fight, Factory, Code Breakers */
const MODE = () => (G && window.MODES && MODES[G.settings.mode]) || null;
const moleOn = () => G && G.settings.mode === 'classic' && G.settings.style === 'mole';
function mctx() {
  return { G, subject: G.subject, ranked,
    feed: t => { G.feed.unshift({ t, at: Date.now() }); G.feed.length = Math.min(G.feed.length, 14); },
    notify: (v, text, urgent) => { const c = chans.get(v.pid); if (c) send(c, 'mnote', { text, urgent: !!urgent, score: v.score, ms: msFor(v) }); } };
}
const msFor = p => { const m = MODE(); return m && m.pupil ? m.pupil(p, mctx()) : null; };
function onAct(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid), md = MODE();
  if (!p || !ch || !md || !md.act || G.phase !== 'playing' || G.paused) return;
  p.lastActive = Date.now();
  const out = md.act(p, m || {}, mctx()); if (!out) return;
  if (m && m.i != null && out.all) out.picked = m.i | 0;
  send(ch, 'act', { ...out, score: p.score, ms: msFor(p) });
  persist(); liveRender();
}
/* Typed answers: a typed question, or every question when the teacher picks "Pupils type every answer" (a picture answer can't be typed) */
const typedPlay = () => G.settings.answers === 'type' && !towerOn() && !classMode();
const typedQ = q => !!q && (q.typed || typedPlay()) && !LB.isImg(q.answers[q.correct]) && playStyle() === 'quiz' && !classMode();
const hasTyped = () => G.questions.some(q => q.typed);
const challengesOn = () => G.settings.challenges && (typedPlay() || hasTyped());
const playable = () => wordStyle() ? G.questions.filter(q => LB.wordAnswer(q.answers[q.correct])) : G.questions;
const boardStyle = () => window.GAMES && GAMES.isBoard(G.settings.style);
/* Matching games deal a board of up to six questions at once; the pupil pairs each with its answer */
function dealBoard(p) {
  const items = [];
  while (items.length < Math.min(6, G.questions.length)) {
    if (!p.deck.length) p.deck = shuffle(G.questions.map(q => q.id)).filter(id => !items.includes(id));
    if (!p.deck.length) break;
    items.push(p.deck.shift());
  }
  p.seq++; p.board = { items, done: [], order: shuffle(items.map((_, i) => i)) };
  p.cur = items[0]; p.last = p.cur;
}
function deal(p) {
  p.hang = null; p.jumble = null;
  if (boardStyle()) return dealBoard(p);
  // Review first: the questions this pupil got wrong last time, before the game proper
  p.inReview = !!(p.review && p.review.length);
  if (p.inReview) {
    p.cur = p.review.shift(); p.seq++;
    const rq = qById(p.cur), ridx = rq ? rq.answers.map((_, i) => i) : [];
    p.perm = G.settings.shuffle ? shuffle(ridx) : ridx; return;
  }
  if (!p.deck.length) {
    p.deck = shuffle((playable().length ? playable() : G.questions).map(q => q.id));
    if (p.deck.length > 1 && p.deck[0] === p.last) p.deck.push(p.deck.shift());
  }
  p.cur = p.deck.shift(); p.last = p.cur; p.seq++;
  // Order the answers are shown in for this delivery (original indexes)
  const q = qById(p.cur), idx = q ? q.answers.map((_, i) => i) : [];
  p.perm = G.settings.shuffle ? shuffle(idx) : idx;
}
const qById = id => G.questions.find(q => q.id === id);
const fishing = () => G.settings.mode === 'fishing';
const frenzyOn = () => !!(G.frenzyUntil && Date.now() < G.frenzyUntil);
const val = p => (fishing() ? p.kg : p.score);            // the 'points' measure for the current mode
const fmtVal = v => (fishing() ? LB.fmtCatch(v) : MODE() ? MODE().fmt(v) : v.toLocaleString('en-GB'));
function qPayload(p) {
  if (boardStyle() && p.board) {
    const qs = p.board.items.map(qById);
    return { seq: p.seq, board: { items: qs.map(q => ({ q: q.q, image: q.image })), answers: p.board.order.map(i => qs[i].answers[qs[i].correct]), done: p.board.done } };
  }
  const q = qById(p.cur);
  if (!q) return null;
  const perm = p.perm && p.perm.length === q.answers.length ? p.perm : q.answers.map((_, i) => i);
  const base = { seq: p.seq, q: q.q, image: q.image, review: p.inReview ? { n: (p.reviewLog || []).length + 1, of: p.reviewTotal } : undefined };
  // Word games: no answer choices. Anagram gets the letters jumbled; Hangman the shape, with the letters found so far.
  const st = playStyle(), a = String(q.answers[q.correct]);
  if (st === 'type') return base;
  if (typedQ(q)) return { ...base, typed: true };
  if (st === 'anagram') return { ...base, letters: p.jumble || (p.jumble = shuffle([...a].filter(c => /\p{L}/u.test(c)))), lengths: a.trim().split(/\s+/).map(w => [...w].filter(c => /\p{L}/u.test(c)).length).filter(Boolean) };
  if (st === 'hangman') { const h = p.hang || { found: [], misses: [] }; return { ...base, shape: LB.answerShape(a).map((c, k) => c === '_' && h.found.includes(LB.foldLetter([...a.trim()][k])) ? [...a.trim()][k] : c), misses: h.misses }; }
  return { ...base, answers: perm.map(i => q.answers[i]) };
}
function stateFor(p) {
  return {
    phase: G.phase, title: G.title, name: p.name, subject: G.subject, runner: p.runner,
    team: teamOf(p) ? { name: teamOf(p)[0], colour: teamOf(p)[1] } : null,
    endIn: G.phase === 'playing' && G.endAt ? G.endAt - (G.paused ? G.pausedAt : Date.now()) : null,
    mode: G.settings.mode, style: playStyle(), kg: p.kg, lure: LB.lureFor(p.streak + 1),
    frenzyIn: frenzyOn() ? G.frenzyUntil - (G.paused ? G.pausedAt : Date.now()) : 0,
    paused: G.phase === 'playing' && G.paused,
    score: p.score, streak: p.streak, answered: p.answered, correct: p.correct,
    q: G.phase === 'playing' && !classMode() ? qPayload(p) : null,
    cls: G.phase === 'playing' && classMode() ? clsState(p) : null,
    lockMs: Math.max(0, p.lockUntil - Date.now()),
    td: tdFor(p), ms: G.phase === 'playing' ? msFor(p) : null,
    final: G.phase === 'ended' ? finalFor(p) : null
  };
}

async function onJoin(m) {
  if (!LB.kx.validPub(m.pub) || !G.kx) return;
  // Replies go out on the lobby, addressed by the pupil's public key. They carry nothing another pupil could use.
  const reply = body => send(lobby, 'joined', { to: m.pub, hpub: G.kx.pub, ...body });
  if (G.phase === 'ended') return reply({ ok: false, msg: 'This game has finished.' });
  // With a class list open, a pupil picks his name from it (names already in the game are left off)
  if (G.roster && !Object.values(G.pupils).some(x => x.pub === m.pub)) {
    const taken = new Set(Object.values(G.pupils).map(x => x.rid));
    const match = G.roster.find(r => LB.foldAnswer(r.name) === LB.foldAnswer(m.name || '') && !taken.has(r.id));
    if (!match) return reply({ ok: false, pick: G.roster.filter(r => !taken.has(r.id)).map(r => r.name), msg: 'Pick your name from the class list.' });
    m.name = match.name; m.rid = match.id;
  }
  const chk = LB.checkName(m.name);
  if (!chk.ok) return reply({ ok: false, msg: chk.msg });
  if (G.blocked.includes(m.pub) || G.blockedNames.includes(chk.name.toLowerCase())) return reply({ ok: false, msg: 'Your teacher has removed you from this game.' });
  let p = Object.values(G.pupils).find(x => x.pub === m.pub);
  if (!p) {
    let chan;
    try { chan = await LB.kx.secret(G.kx.priv, m.pub, G.code); } catch (e) { return; }
    p = Object.values(G.pupils).find(x => x.pub === m.pub);   // the same join can arrive twice
    const same = !p && Object.values(G.pupils).find(x => x.name.toLowerCase() === chk.name.toLowerCase());
    if (p) { /* already in */ }
    else if (same) {
      // A second laptop using a name already in the game only gets in if the teacher has just allowed it
      if (!(same.allowRejoinUntil > Date.now())) {
        return reply({ ok: false, msg: G.phase === 'lobby'
          ? `Someone called ${chk.name} has already joined. Add your surname initial.`
          : `Someone called ${chk.name} is already playing. If that is you, ask your teacher to let you back in.` });
      }
      const old = chans.get(same.pid); if (old) send(old, 'replaced', {});
      dropChannel(same.pid);
      same.pub = m.pub; same.chan = chan; same.allowRejoinUntil = 0; p = same;   // score kept
    } else {
      p = newPupil(chk.name, m.pub, chan);
      if (m.rid) p.rid = m.rid;
      G.pupils[p.pid] = p; placeInTeam(p);
      if (G.phase === 'playing') deal(p);
    }
  }
  p.lastActive = Date.now();
  const ch = await pupilChannel(p.pid);
  if (!ch) return reply({ ok: false, msg: 'The game couldn’t connect you. Try again.' });
  reply({ ok: true, name: p.name });
  persist(); liveRender();
}

function onAnswer(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid);
  if (!p || !ch) return;
  if (classMode()) return clsAnswer(p, m);
  p.lastActive = Date.now();
  // Tower defence: each answer carries the pupil's defence (wave, lives, towers), for the board
  if (m.td && typeof m.td === 'object') p.td = { w: Math.max(0, Math.min(999, m.td.w | 0)), l: Math.max(0, Math.min(99, m.td.l | 0)), t: Math.max(0, Math.min(20, m.td.t | 0)), v: Math.max(0, Math.min(60, m.td.v | 0)), f: Math.max(0, Math.min(999, m.td.f | 0)) };
  if (G.phase !== 'playing' || G.paused) return send(ch, 'state', stateFor(p));
  if (MODE() && MODE().blocked && MODE().blocked(p)) return send(ch, 'state', stateFor(p));
  if (p.lastResult && m.seq === p.lastResult.seq) return send(ch, 'result', p.lastResult); // resend a lost result
  if (m.seq !== p.seq) return send(ch, 'state', stateFor(p));
  const q = qById(p.cur), st = G.qstats[p.cur];
  const shown = +m.choice;
  if (!q || !(shown >= 0 && shown < q.answers.length)) return;
  if (typedQ(q)) return send(ch, 'state', stateFor(p));   // this question wants a typed answer
  const perm = p.perm && p.perm.length === q.answers.length ? p.perm : q.answers.map((_, i) => i);
  const choice = perm[shown];                       // original answer index
  mark(p, q, choice === q.correct, choice, { choice: shown, correctIndex: perm.indexOf(q.correct) });
}
/* Word games: the pupil typed his answer. Right if it matches once case, accents and spare words are set aside. */
function onTyped(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid);
  if (!p || !ch) return;
  p.lastActive = Date.now();
  if (G.phase !== 'playing' || G.paused) return send(ch, 'state', stateFor(p));
  if (MODE() && MODE().blocked && MODE().blocked(p)) return send(ch, 'state', stateFor(p));
  if (p.lastResult && m.seq === p.lastResult.seq) return send(ch, 'result', p.lastResult);
  if (m.seq !== p.seq) return send(ch, 'state', stateFor(p));
  const q = qById(p.cur); if (!q) return;
  const text = String(m.text || '').slice(0, 80).trim();
  if (!text) return;
  const extra = G.accepted[q.id];
  const right = LB.typedRight(text, q, extra);
  const exact = right && LB.typedExact(text, q, extra);
  mark(p, q, right, right ? q.correct : text, { typed: text, exact, canChallenge: !right && challengesOn() && typedQ(q) });
}
/* Challenges: a pupil thinks his typed answer was marked wrong unfairly. It waits for the teacher; he carries on playing. */
function onChallenge(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid);
  if (!p || !ch || G.phase !== 'playing' || !challengesOn()) return;
  const entry = [...p.log].reverse().find(l => l.at === m.at && typeof l.choice === 'string' && !l.right);
  if (!entry || G.challenges.some(c => c.pid === pid && c.at === entry.at)) return;
  const q = qById(entry.qid); if (!q) return;
  // Already accepted for everyone while he was writing the challenge: accept it at once
  const c = { id: LB.rid(8), pid, name: p.name, qid: q.id, text: entry.choice, at: entry.at, status: 'open' };
  G.challenges.push(c);
  if (LB.typedRight(c.text, q, G.accepted[q.id])) return resolveChallenge(c.id, true, false);
  persist(); liveRender();
}
// Accepting counts the answer as right: points as for a right answer at his streak then, and the question's stats corrected
function resolveChallenge(id, ok, forAll) {
  const c = G.challenges.find(x => x.id === id); if (!c || c.status !== 'open') return;
  c.status = ok ? 'accepted' : 'rejected';
  const p = G.pupils[c.pid], q = qById(c.qid);
  if (ok && p && q) {
    const entry = p.log.find(l => l.at === c.at && l.qid === c.qid);
    if (entry && !entry.right) {
      entry.right = true; entry.challenged = true;
      p.correct++;
      const st = G.qstats[q.id], key = 't:' + c.text;
      st.right++; if (st.wrong[key]) { st.wrong[key]--; if (!st.wrong[key]) delete st.wrong[key]; }
      const gain = creditFor(p); c.gain = gain;
    }
    if (forAll) {
      (G.accepted[q.id] = G.accepted[q.id] || []).push(c.text);
      G.challenges.filter(x => x.status === 'open' && x.qid === c.qid && LB.typedRight(x.text, q, G.accepted[q.id])).forEach(x => resolveChallenge(x.id, true, false));
    }
  }
  const ch = p && chans.get(c.pid);
  if (ch) send(ch, 'challenge', { at: c.at, status: c.status, text: c.text, gain: c.gain || 0, score: p.score, correct: p.correct });
  persist(); liveRender();
}
function modeBoardHTML() { const m = MODE(); return m && m.board && G.phase === 'playing' ? m.board(mctx()) : ''; }
function feedHTML() {
  if (!MODE() || !['gold', 'snow', 'crypto', 'race'].includes(G.settings.mode)) return '';
  return `<h3 class="side-h">Latest</h3>${G.feed.length ? `<ul class="m-feed">${G.feed.slice(0, 8).map(f => `<li>${esc(f.t)}</li>`).join('')}</ul>` : `<p class="hint" style="margin-top:0">${{ gold: 'Steals and big finds appear here.', snow: 'Snowball throws appear here.', crypto: 'Hacks appear here.', race: 'Finishers appear here.' }[G.settings.mode]}</p>`}`;
}
function challengesHTML() {
  if (!challengesOn() || G.phase !== 'playing') return '';
  const open = G.challenges.filter(c => c.status === 'open'), done = G.challenges.filter(c => c.status !== 'open').slice(-6).reverse();
  const card = c => { const q = qById(c.qid); return `<li class="chal ${c.status}"><div><b>${esc(c.name)}</b> typed <b>“${esc(c.text)}”</b><div class="hint">${q ? esc(LB.qText(q)) + ' · answer ' + esc(LB.ansText(q.answers[q.correct])) : ''}</div></div>
    ${c.status === 'open' ? `<div class="chal-acts"><button class="btn small primary" data-act="chal-ok" data-id="${c.id}">✓ Accept</button><button class="btn small" data-act="chal-all" data-id="${c.id}" title="Accept it, and accept this answer from anyone for the rest of the game">✓ Accept for everyone</button><button class="btn small ghost" data-act="chal-no" data-id="${c.id}">✕ Reject</button></div>` : `<span class="chip">${c.status === 'accepted' ? 'Accepted' : 'Rejected'}</span>`}</li>`; };
  return `<h3 class="side-h">Challenges${open.length ? ` <span class="chal-n">${open.length}</span>` : ''}</h3>
    ${open.length ? `<ul class="chal-list">${open.map(card).join('')}</ul>` : '<p class="hint" style="margin-top:0">No challenges waiting. When a pupil thinks a typed answer was marked wrong unfairly, it appears here and he carries on playing.</p>'}
    ${done.length ? `<details class="chal-done"><summary>Checked (${G.challenges.length - open.length})</summary><ul class="chal-list">${done.map(card).join('')}</ul></details>` : ''}`;
}
// What an accepted challenge is worth in each mode
function creditFor(p) {
  if (fishing()) { const f = LB.rollFish(1, G.subject); p.kg = Math.round((p.kg + f.kg) * 10) / 10; p.catches++; return 0; }
  if (window.MODES && MODES[G.settings.mode] && MODES[G.settings.mode].credit) return MODES[G.settings.mode].credit(p);
  const gain = LB.BASE; p.score += gain; return gain;
}
/* Hangman: the pupil guesses a letter; the board says where it comes. Six misses and the question counts as wrong. */
function onLetter(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid);
  if (!p || !ch || G.phase !== 'playing' || G.paused || m.seq !== p.seq) return;
  const q = qById(p.cur); if (!q) return;
  const a = [...String(q.answers[q.correct]).trim()], c = LB.foldLetter(String(m.ch || '').slice(0, 1));
  if (!/^\p{L}$/u.test(c)) return;
  const h = p.hang || (p.hang = { found: [], misses: [] });
  if (h.found.includes(c) || h.misses.includes(c)) return send(ch, 'state', stateFor(p));
  const hit = a.some(x => LB.foldLetter(x) === c);
  (hit ? h.found : h.misses).push(c);
  const done = a.every(x => !/\p{L}/u.test(x) || h.found.includes(LB.foldLetter(x)));
  if (done) return mark(p, q, true, q.correct, { letters: true });
  if (h.misses.length >= 6) return mark(p, q, false, a.map(x => /\p{L}/u.test(x) && !h.found.includes(LB.foldLetter(x)) ? '_' : x).join(''), { letters: true });
  p.lastActive = Date.now(); persist();
  send(ch, 'letter', { seq: p.seq, ch: c, hit, shape: qPayload(p).shape, misses: h.misses });
}
function mark(p, q, right, choice, extra) {
  const ch = chans.get(p.pid);
  if (p.inReview) {
    // A review answer: no points, no stats; just the answer, the explanation and on to the next
    (p.reviewLog = p.reviewLog || []).push([CF.qkey(q), LB.ansText(LB.said(q, choice)), right, Date.now()]);
    const seq = p.seq; deal(p);
    p.lastResult = { seq, ...extra, right, review: true, answer: q.answers[q.correct], gain: 0, score: p.score, streak: p.streak, lost: 0, answered: p.answered, correct: p.correct,
      lockMs: right ? 0 : 1500, next: qPayload(p), why: LB.whyFor(q, choice, right) || undefined, reviewDone: !p.inReview };
    send(ch, 'result', p.lastResult); persist(); liveRender(); return;
  }
  const { gain, catchMade } = score(p, q, right, choice);
  const seq = p.seq;
  deal(p);
  p.lastResult = {
    seq, ...extra, right, answer: q.answers[q.correct], gain, fish: catchMade, kg: p.kg, lure: LB.lureFor(p.streak + 1),
    score: p.score, streak: p.streak, lost: right ? 0 : p.lostStreak, answered: p.answered, correct: p.correct,
    lockMs: right ? 0 : LB.WRONG_LOCK_MS, next: qPayload(p), logAt: p.log.length ? p.log[p.log.length - 1].at : 0
  };
  const why = LB.whyFor(q, choice, right);
  if (why) { p.lastResult.why = why; if (!right) p.lastResult.lockMs += LB.WHY_MS; }
  if (p._mres) { if (p._mres.prompt) p.lastResult.prompt = p._mres.prompt; if (p._mres.note) p.lastResult.note = p._mres.note; p._mres = null; }
  if (MODE()) p.lastResult.ms = msFor(p);
  if (classSiege() && right) p.tdRight = (p.tdRight || 0) + 1;
  if (pupilsBuild() && right && p.tdRight % 5 === 0) p.tdTok = (p.tdTok || 0) + 1;
  if (pupilsBuild()) p.lastResult.td = tdFor(p);
  send(ch, 'result', p.lastResult);
  raceStep(p, right);
  persist(); liveRender();
}
function raceStep(p, right) { if (classSiege() && siegeGame) siegeGame.classAnswer(right, p.name); if (!fishing() && race) { updateRace(); const rid = G.settings.teams && p.team != null ? 'team' + p.team : p.pid; if (right) race.boost(rid); else race.trip(rid); } }
/* Matching games: the pupil paired question 'item' on his board with answer 'ans'.
   Find the match counts a wrong pair as a wrong answer; in Matching pairs (a memory game) a wrong pair only turns the cards back. */
function onMatch(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid);
  if (!p || !ch) return;
  p.lastActive = Date.now();
  if (G.phase !== 'playing' || G.paused || !p.board) return send(ch, 'state', stateFor(p));
  const key = m.seq + ':' + m.item + ':' + m.ans;
  if (p.lastMatch && p.lastMatch.key === key) return send(ch, 'mresult', p.lastMatch.r);
  if (m.seq !== p.seq) return send(ch, 'state', stateFor(p));
  const b = p.board, item = +m.item, ans = +m.ans;
  if (!(item >= 0 && item < b.items.length && ans >= 0 && ans < b.items.length) || b.done.includes(item)) return;
  const q = qById(b.items[item]), picked = qById(b.items[b.order[ans]]);
  const pickedA = picked.answers[picked.correct];
  const right = b.order[ans] === item || (!LB.isImg(pickedA) && LB.sameAnswer(LB.ansText(pickedA), LB.ansText(q.answers[q.correct])));
  let r = { seq: m.seq, item, ans, right };
  if (right || G.settings.style === 'find') {
    p.cur = q.id;
    const { gain, catchMade } = score(p, q, right, right ? q.correct : (LB.ansText(pickedA) || '(a picture)'));
    if (right) b.done.push(item);
    r = { ...r, gain, fish: catchMade, kg: p.kg, lure: LB.lureFor(p.streak + 1), score: p.score, streak: p.streak, lost: right ? 0 : p.lostStreak,
      answered: p.answered, correct: p.correct, answer: q.answers[q.correct], lockMs: right ? 0 : 1200 };
    if (b.done.length === b.items.length) { deal(p); r.next = qPayload(p); }
    raceStep(p, right);
  }
  p.lastMatch = { key, r };
  send(ch, 'mresult', r);
  persist(); liveRender();
}
/* Marks one answer: the log, the question's statistics, the streak and the points or the catch */
function score(p, q, right, choice) {
  const st = G.qstats[q.id];
  p.log.push({ qid: q.id, choice, right, at: Date.now() });
  p.answered++; st.seen++;
  let gain = 0, catchMade = null;
  if (right) {
    p.streak++; p.best = Math.max(p.best, p.streak); p.correct++; st.right++;
    if (fishing()) {
      // Cast with the lure earned by the streak so far, then land a fish
      catchMade = LB.rollFish(LB.lureFor(p.streak), G.subject);
      catchMade.doubled = frenzyOn();
      if (catchMade.doubled) catchMade.kg = Math.round(catchMade.kg * 20) / 10;
      p.kg = Math.round((p.kg + catchMade.kg) * 10) / 10; p.catches++;
      if (!p.biggest || catchMade.kg > p.biggest.kg) p.biggest = { name: catchMade.name, tier: catchMade.tier, shape: catchMade.shape, icon: catchMade.icon, kg: catchMade.kg };
      if (!G.biggest || catchMade.kg > G.biggest.kg) G.biggest = { who: p.name, name: catchMade.name, tier: catchMade.tier, shape: catchMade.shape, icon: catchMade.icon, kg: catchMade.kg };
    } else if (MODE()) {
      p._mres = MODE().right(p, mctx()) || {}; gain = p._mres.gain || 0;
    } else {
      gain = Math.round(LB.BASE * multFor(p.streak)); p.score += gain;
    }
    p.lockUntil = 0;
  } else {
    p.lostStreak = p.streak; p.streak = 0;
    const key = typeof choice === 'string' ? 't:' + choice : choice;   // typed answers are kept as words, picks as their number
    st.wrong[key] = (st.wrong[key] || 0) + 1;
    p.lockUntil = Date.now() + LB.WRONG_LOCK_MS;
    if (MODE() && MODE().wrong) p._mres = MODE().wrong(p, mctx()) || {};
  }
  return { gain, catchMade };
}

async function startGame() {
  G.phase = 'playing'; G.startedAt = Date.now();
  G.endAt = G.settings.minutes ? Date.now() + G.settings.minutes * 60000 : null;
  G.nextFrenzyAt = fishing() ? Date.now() + 120000 + Math.random() * 60000 : null;
  G.feed = []; if (MODE() && MODE().init) MODE().init(G);
  if (classMode()) { G.endAt = null; G.cls = { order: shuffle(G.questions.map(q => q.id)).slice(0, G.settings.clsCount || 20), i: -1 }; return clsNext(); }
  setReviews();
  Object.values(G.pupils).forEach(p => { if (!p.cur || p.review) deal(p); send(chans.get(p.pid), 'state', stateFor(p)); });
  startTick(); persist(true); render();
}
/* ---------- class lists and review-first ---------- */
// Each pupil's questions to go over first: from the class list's history, or from a To-review file (matched by name)
function setReviews() {
  if (boardStyle() || classMode()) return;
  const how = G.review.how, n = G.review.n;
  Object.values(G.pupils).forEach(p => {
    let ids = [];
    if (how !== 'off' && ui.cf && p.rid) ids = CF.reviewFor(ui.cf.data, p.rid, G.questions, how, n);
    else if (how !== 'off' && G.reviewFile) {
      const keys = G.reviewFile.pupils[Object.keys(G.reviewFile.pupils).find(k => LB.foldAnswer(k) === LB.foldAnswer(p.name))] || [];
      const byKey = new Map(G.questions.map(q => [CF.qkey(q), q.id]));
      ids = keys.map(k => byKey.get(k)).filter(Boolean).slice(0, n);
    }
    p.review = ids; p.reviewTotal = ids.length; p.reviewLog = [];
  });
}
function useClass(cf) {
  ui.cf = cf; ui.cfErr = '';
  G.roster = CF.live(cf.data).map(x => ({ id: x.id, name: x.name })); G.rosterName = cf.data.name;
  G.reviewFile = null; persist(); render();
}
async function classAction(fn) {
  try { await fn(); } catch (e) { if (e && e.name === 'AbortError') return; ui.cfErr = (e && e.message) || 'That didn’t work.'; render(); }
}
// The finished game goes into the class list: each pupil's answers, review answers and time per answer
async function saveToClassList() {
  if (!ui.cf || G.cfSaved) return;
  const qs = new Map();
  const players = Object.values(G.pupils).filter(p => p.rid).map(p => {
    const answers = (p.log || []).map(e => { const q = qById(e.qid); if (!q) return null; const k = CF.qkey(q); qs.set(k, { key: k, q: LB.qText(q), a: LB.ansText(q.answers[q.correct]) }); return [k, LB.ansText(LB.said(q, e.choice)), !!e.right, e.at]; }).filter(Boolean);
    const span = answers.length > 1 ? (answers[answers.length - 1][3] - answers[0][3]) / (answers.length - 1) : 0;
    return { pupil: p.rid, nick: p.name, answers, review: p.reviewLog || [], ms: Math.round(span) };
  });
  CF.record(ui.cf.data, { at: G.startedAt || Date.now(), title: G.title, setId: G.setId, mode: G.settings.mode, players, questions: [...qs.values()] });
  try { const how = await CF.save(ui.cf); G.cfSaved = how; } catch (e) { G.cfSaved = 'error'; ui.cfErr = e.message; }
  persist(true); if (G.phase === 'ended') render();
}
// Without a class list: a small file listing each pupil's questions to go over next time
function reviewFileDownload() {
  const pupils = {};
  Object.values(G.pupils).forEach(p => {
    const open = new Map();
    [...(p.reviewLog || []).map(a => [a[0], a[2]]), ...(p.log || []).map(e => { const q = qById(e.qid); return q ? [CF.qkey(q), !!e.right] : null; }).filter(Boolean)].forEach(([k, ok]) => ok ? open.delete(k) : open.set(k, 1));
    if (open.size) pupils[p.name] = [...open.keys()];
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(CF.reviewFile(G.title, G.setId, pupils))], { type: 'application/json' }));
  a.download = `${G.title.replace(/[\\/:*?"<>|]/g, '')} - to review.json`; document.body.appendChild(a); a.click(); a.remove();
}
function classListHTML() {
  if (classMode() || boardStyle()) return '';
  const rv = `<div class="field"><label for="rv-how">Review first</label><select id="rv-how">${[['off', 'Off'], ['last', 'Last game’s mistakes'], ['open', 'Every mistake not yet put right']].map(([k, l]) => `<option value="${k}" ${G.review.how === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label for="rv-n">Up to</label><select id="rv-n">${[3, 5, 8, 10].map(n => `<option value="${n}" ${G.review.n === n ? 'selected' : ''}>${n} questions</option>`).join('')}</select></div>`;
  if (G.roster) return `<section class="cl-box on"><div><span class="qlabel">Class list</span><h3>${esc(G.rosterName)} <span class="hint">${G.roster.length} pupils</span></h3>
      <p class="hint" style="margin:0">Pupils pick their name from the list. ${ui.cf ? 'At the end, the game is added to the file.' : 'The file isn’t open on this laptop any more: open it again to save this game to it.'}</p></div>
      <div class="ed-row">${rv}<button class="btn small ghost" data-act="cl-close">Close the list</button></div>${ui.cfErr ? `<p class="err" role="alert">${esc(ui.cfErr)}</p>` : ''}</section>`;
  const recent = ui.cfRecent || [];
  return `<section class="cl-box"><div><span class="qlabel">Class list · optional</span>
      <p class="hint" style="margin:4px 0 0">Open your class list to keep a record of this game and give each pupil the questions he got wrong last time first. Pupils pick their name from the list. The file stays on your computer: nothing in it goes online.</p></div>
    ${ui.newList ? `<form class="cl-new" id="cl-new"><div class="field"><label for="cl-name">Class</label><input class="in" id="cl-name" maxlength="60" placeholder="e.g. 7B Latin" required></div>
        <div class="field"><label for="cl-names">Pupils’ names, one per line</label><textarea id="cl-names" rows="6" placeholder="Hugo B&#10;Alfie M" required></textarea></div>
        <p class="hint" style="margin:0">First names with a surname initial. Never full surnames. ${CF.supported ? 'Save it in your school OneDrive so it’s backed up.' : 'Your browser downloads the file: keep it in your school OneDrive and open it next time.'}</p>
        <div class="ed-row"><button class="btn primary small">Make the class list</button><button type="button" class="btn small ghost" data-act="cl-new-cancel">Cancel</button></div></form>`
    : `<div class="ed-row">${recent.map(c => `<span class="cl-recent"><button class="btn small" data-act="cl-open" data-id="${c.id}">${esc(c.name)}</button><button class="btn small ghost" data-act="cl-forget" data-id="${c.id}" aria-label="Forget ${esc(c.name)}" title="Forget">✕</button></span>`).join('')}
        ${CF.supported ? `<button class="btn small" data-act="cl-pick">${recent.length ? 'Another class list…' : 'Open a class list…'}</button>` : `<label class="btn small">Open a class list…<input type="file" id="cl-file" accept=".json,application/json" class="sr"></label>`}
        <button class="btn small ghost" data-act="cl-new">+ New class list</button>
        <label class="btn small ghost">${G.reviewFile ? `To-review file: ${Object.keys(G.reviewFile.pupils).length} pupils ✓` : 'Or use a To-review file'}<input type="file" id="rv-file" accept=".json,application/json" class="sr"></label></div>
      ${G.reviewFile ? `<div class="ed-row">${rv}</div>` : ''}`}
    ${ui.cfErr ? `<p class="err" role="alert">${esc(ui.cfErr)}</p>` : ''}</section>`;
}
function endGame() {
  if (G.phase !== 'playing' && G.phase !== 'lobby') return;
  G.phase = 'ended'; G.endedAt = Date.now(); stopTick();
  window.APP.loadXLSX().catch(() => {});
  Object.values(G.pupils).forEach(p => send(chans.get(p.pid), 'state', stateFor(p)));
  persist(true); ui.confirmEnd = false; render();
  saveClass(); saveToClassList();
}
// The class's totals for each question go into its review schedule (no names)
async function saveClass() {
  if (!G.classId || G.classSaved || !ui.classes) return;
  const entries = G.questions.map(q => {
    const st = G.qstats[q.id], wrong = {};
    if (!st || !st.seen) return null;
    Object.entries(st.wrong).forEach(([k, n]) => { const key = k.startsWith('t:') ? k.slice(0, 42) : LB.wrongKey(q, +k); wrong[key] = (wrong[key] || 0) + n; });
    return { ...LB.srcOf(G.setId, q), seen: st.seen, right: st.right, wrong };
  }).filter(Boolean);
  if (!entries.length) return;
  const cls = ui.classes.find(c => c.id === G.classId);
  try { const n = await LB.saveToClass(sb, G.classId, entries); G.classSaved = { n, name: cls ? cls.name : 'the class' }; }
  catch (e) { console.error(e); G.classSaved = { err: true, name: cls ? cls.name : 'the class' }; }
  persist(true); if (G.phase === 'ended') render();
}
function kick(pid) {
  const p = G.pupils[pid]; if (!p) return;
  send(chans.get(pid), 'kicked', {});
  G.blocked.push(p.pub); G.blockedNames.push(p.name.toLowerCase());
  setTimeout(() => dropChannel(pid), 500);
  delete G.pupils[pid];
  persist(); render();
}
function startTick() {
  stopTick();
  tickTimer = setInterval(() => {
    if (G.phase !== 'playing' || G.paused) return;
    const el = document.getElementById('host-time');
    if (G.endAt) {
      const left = G.endAt - Date.now();
      if (el) el.textContent = fmtTime(left);
      if (left <= 0) return endGame();
    }
    if (fishing()) frenzyTick();
    if (classMode()) clsTick();
    const md = MODE();
    if (md) {
      if (md.tick) md.tick(mctx(), 0.25);
      if (md.allDone && md.allDone(mctx())) return endGame();
      // Every 2 seconds: fresh numbers to each pupil (cash, snowballs, a thaw) and to the board
      if (!G.msAt || Date.now() - G.msAt > 2000) { G.msAt = Date.now(); if (md.pupil) Object.values(G.pupils).forEach(p => { const c = chans.get(p.pid); if (c) send(c, 'ms', { score: p.score, ms: msFor(p) }); }); liveRender(); }
    }
  }, 250);
}
function stopTick() { clearInterval(tickTimer); tickTimer = null; }

/* ---------- Class-paced games: Gameshow quiz and Win or lose ----------
   Everyone gets the same question at once. The board shows it with a timer; when everyone has answered or time runs out,
   it shows the right answer and how many picked each, and the teacher moves on. */
const CLS_MS = { gameshow: 20000, winlose: 30000 };
const BETS = [100, 250, 500];
const classMode = () => ['gameshow', 'winlose'].includes(G.settings.mode);
const clsQ = () => G.cls && qById(G.cls.order[G.cls.i]);
function clsNext() {
  const c = G.cls; c.i++;
  if (c.i >= c.order.length) return endGame();
  const q = clsQ();
  Object.assign(c, { phase: 'question', perm: shuffle(q.answers.map((_, i) => i)), startAt: Date.now(), endAt: Date.now() + CLS_MS[G.settings.mode],
    bonus: G.settings.mode === 'gameshow' && (c.i + 1) % 5 === 0, answers: {}, counts: null });
  Object.values(G.pupils).forEach(p => { p.clsHide = null; p.clsExtra = 0; p.clsDouble = false; p.clsLast = null; });
  broadcastState(); persist(); render();
}
const clsLeft = p => (G.cls.endAt + (p ? p.clsExtra || 0 : 0)) - (G.paused ? G.pausedAt : Date.now());
function clsTick() {
  const c = G.cls; if (!c || c.phase !== 'question') return;
  const el = document.getElementById('cls-time'), bar = document.getElementById('cls-bar');
  const left = clsLeft(null), all = CLS_MS[G.settings.mode];
  if (el) el.textContent = Math.max(0, Math.ceil(left / 1000));
  if (bar) bar.style.width = Math.max(0, Math.min(100, 100 * left / all)) + '%';
  const longest = Math.max(0, ...Object.values(G.pupils).map(p => clsLeft(p)));
  if (longest <= 0) clsReveal();
}
function clsAnswer(p, m) {
  const c = G.cls, ch = chans.get(p.pid);
  if (G.phase !== 'playing' || G.paused || !c || c.phase !== 'question' || m.seq !== c.i + 1 || c.answers[p.pid]) return send(ch, 'state', stateFor(p));
  if (clsLeft(p) <= 0) return send(ch, 'state', stateFor(p));
  const q = clsQ(), shown = +m.choice;
  if (!(shown >= 0 && shown < q.answers.length)) return;
  const bet = G.settings.mode === 'winlose' ? (BETS.includes(+m.bet) ? +m.bet : BETS[0]) : 0;
  c.answers[p.pid] = { choice: c.perm[shown], shown, at: Date.now(), bet };
  p.lastActive = Date.now();
  send(ch, 'state', stateFor(p));
  persist(); liveRender();
  if (Object.keys(c.answers).length >= Object.keys(G.pupils).length) clsReveal();
}
/* Gameshow lifelines, once each per game: 50:50 hides two wrong answers, +10 s adds time, Double doubles this question's points */
function onLife(pid, m) {
  const p = G.pupils[pid], c = G.cls;
  if (!p || G.settings.mode !== 'gameshow' || !c || c.phase !== 'question' || c.answers[pid] || G.paused) return;
  p.life = p.life || { fifty: true, time: true, double: true };
  if (!p.life[m.kind]) return;
  const q = clsQ();
  if (m.kind === 'fifty') {
    const wrong = c.perm.map((orig, shown) => ({ orig, shown })).filter(x => x.orig !== q.correct);
    p.clsHide = shuffle(wrong).slice(0, Math.max(1, Math.min(2, wrong.length - 1))).map(x => x.shown);
  }
  if (m.kind === 'time') p.clsExtra = 10000;
  if (m.kind === 'double') p.clsDouble = true;
  p.life[m.kind] = false;
  send(chans.get(pid), 'state', stateFor(p)); persist();
}
function clsReveal() {
  const c = G.cls; if (!c || c.phase !== 'question') return;
  const q = clsQ(); c.phase = 'reveal';
  c.counts = q.answers.map(() => 0);
  Object.values(G.pupils).forEach(p => {
    const a = c.answers[p.pid];
    if (!a) { p.lostStreak = p.streak; p.streak = 0; p.clsLast = { none: true, why: LB.whyFor(q, null, true) || undefined }; return; }
    c.counts[a.shown]++;
    const right = a.choice === q.correct, st = G.qstats[q.id];
    p.log.push({ qid: q.id, choice: a.choice, right, at: a.at }); p.answered++; st.seen++;
    let gain = 0;
    if (right) {
      p.streak++; p.best = Math.max(p.best, p.streak); p.correct++; st.right++;
      if (G.settings.mode === 'winlose') gain = a.bet;
      else { const speed = Math.max(0, 1 - (a.at - c.startAt) / (CLS_MS.gameshow + (p.clsExtra || 0))); gain = Math.round((500 + 500 * speed) * (c.bonus ? 2 : 1) * (p.clsDouble ? 2 : 1) / 10) * 10; }
      p.score += gain;
    } else {
      p.lostStreak = p.streak; p.streak = 0; st.wrong[a.choice] = (st.wrong[a.choice] || 0) + 1;
      if (G.settings.mode === 'winlose') { gain = -Math.min(a.bet, p.score); p.score += gain; }
    }
    p.clsLast = { right, gain, shown: a.shown, bet: a.bet, why: LB.whyFor(q, a.choice, right) || undefined };
  });
  broadcastState(); persist(); render();
}
function clsState(p) {
  const c = G.cls; if (!c || c.i < 0) return null;
  const q = clsQ(), a = c.answers[p.pid];
  return {
    mode: G.settings.mode, n: c.i + 1, of: c.order.length, phase: c.phase, bonus: c.bonus, bets: BETS,
    q: { q: q.q, image: q.image, answers: c.perm.map(i => q.answers[i]) }, hide: p.clsHide || [],
    endIn: c.phase === 'question' ? clsLeft(p) : 0, answered: a ? { shown: a.shown, bet: a.bet } : null,
    life: G.settings.mode === 'gameshow' ? (p.life || { fifty: true, time: true, double: true }) : null, double: !!p.clsDouble,
    last: c.phase === 'reveal' ? { ...(p.clsLast || { none: true }), correctIndex: c.perm.indexOf(q.correct) } : null
  };
}
function clsBoardHTML() {
  const c = G.cls; if (!c || c.i < 0) return '';
  const q = clsQ(), reveal = c.phase === 'reveal', total = Object.keys(G.pupils).length, n = Object.keys(c.answers).length;
  const correct = c.perm.indexOf(q.correct), max = Math.max(1, ...(c.counts || [0]));
  const top = ranked().slice(0, 5);
  return `<section class="cls-board">
    <div class="cls-top"><span class="qlabel">Question ${c.n || c.i + 1} of ${c.order.length}${c.bonus ? ' · <b class="cls-bonus">Bonus round: double points</b>' : ''}</span>
      ${reveal ? '' : `<span class="cls-count"><b id="cls-n">${n}</b> of ${total} answered</span>`}
      ${reveal ? `<button class="btn primary" data-act="cls-next">${c.i + 1 >= c.order.length ? 'See the results' : 'Next question ▸'}</button>` : `<button class="btn" data-act="cls-reveal">Show the answer now</button>`}</div>
    ${reveal ? '' : `<div class="cls-timer"><div class="cls-bar" id="cls-bar"></div><b id="cls-time">${Math.ceil(Math.max(0, clsLeft(null)) / 1000)}</b></div>`}
    <div class="cls-q">${LB.qHTML(q)}</div>
    <div class="answers cls-ans ${LB.hasImgAnswers(q) ? 'pics' : ''}">${c.perm.map((orig, j) => `<div class="ans a${j} ${reveal ? (j === correct ? 'right' : 'dim') : ''}"><span class="key">${THEME.keyLabel(j)}</span><span>${LB.ansHTML(q.answers[orig])}</span>${reveal ? `<span class="cls-tally" style="--w:${Math.round(100 * c.counts[j] / max)}%"><i></i><b>${c.counts[j]}</b></span>` : ''}</div>`).join('')}</div>
    ${reveal && q.why ? `<p class="why board-why">${esc(q.why)}</p>` : ''}
    ${reveal ? `<div class="cls-leaders"><h2 class="side-h">Top ${top.length}</h2><ol>${top.map(p => `<li><span>${esc(p.name)}</span><b>${p.score.toLocaleString('en-GB')}</b></li>`).join('')}</ol></div>` : ''}
  </section>`;
}

/* Pause freezes the timer, any double-weight event and every pupil screen */
function setPaused(on) {
  if (G.phase !== 'playing' || G.paused === on) return;
  if (on) { G.paused = true; G.pausedAt = Date.now(); }
  else {
    const d = Date.now() - G.pausedAt;
    if (G.endAt) G.endAt += d;
    if (G.cls && G.cls.phase === 'question') { G.cls.endAt += d; G.cls.startAt += d; }
    if (G.frenzyUntil) G.frenzyUntil += d;
    if (G.nextFrenzyAt) G.nextFrenzyAt += d;
    Object.values(G.pupils).forEach(p => { if (p.lockUntil > G.pausedAt) p.lockUntil += d; });
    G.paused = false; G.pausedAt = null;
  }
  broadcastState(); persist(true); render();
}

/* Frenzy: about every 3 minutes, 30 seconds of double-weight catches. Never in the first two minutes or the last minute. */
function frenzyTick() {
  const now = Date.now();
  if (G.frenzyUntil && now >= G.frenzyUntil) {
    G.frenzyUntil = null;
    G.nextFrenzyAt = now + 150000 + Math.random() * 60000;
    broadcastState(); persist(); render();
  } else if (!G.frenzyUntil && G.nextFrenzyAt && now >= G.nextFrenzyAt) {
    if (G.endAt && G.endAt - now < LB.FRENZY_MS + 60000) { G.nextFrenzyAt = null; return; }
    G.frenzyUntil = now + LB.FRENZY_MS;
    broadcastState(); persist(); render();
  }
  const fz = document.getElementById('frenzy-left');
  if (fz && G.frenzyUntil) fz.textContent = Math.max(0, Math.ceil((G.frenzyUntil - now) / 1000));
}
function broadcastState() { Object.values(G.pupils).forEach(p => send(chans.get(p.pid), 'state', stateFor(p))); }

/* ---------- teams: pupils' scores add up for their team. Nothing to buy, no power-ups. ---------- */
const teamDefs = () => (window.APP.teams[G.subject] || window.APP.teams.none).slice(0, G.settings.teams || 0);
const teamOf = p => (G.settings.teams && p.team != null ? teamDefs()[p.team] : null);
function placeInTeam(p) {
  if (!G.settings.teams) { p.team = null; return; }
  const counts = teamDefs().map((_, i) => Object.values(G.pupils).filter(x => x !== p && x.team === i).length);
  const least = Math.min(...counts), open = counts.map((c, i) => [c, i]).filter(([c]) => c === least).map(([, i]) => i);
  p.team = open[Math.floor(Math.random() * open.length)];
}
function shuffleTeams() {
  const ps = shuffle(Object.values(G.pupils)), n = G.settings.teams;
  ps.forEach((p, i) => (p.team = n ? i % n : null));
}
function teamTotals() {
  return teamDefs().map(([name, colour], i) => {
    const members = Object.values(G.pupils).filter(p => p.team === i);
    return { i, name, colour, members, total: members.reduce((n, p) => n + val(p), 0), correct: members.reduce((n, p) => n + p.correct, 0), answered: members.reduce((n, p) => n + p.answered, 0) };
  }).sort((a, b) => b.total - a.total || b.correct - a.correct);
}
const teamChip = p => { const t = teamOf(p); return t ? `<span class="team-dot" style="--team:${t[1]}" title="${esc(t[0])}"></span>` : ''; };
function teamsBarHTML() {
  if (!G.settings.teams) return '';
  const ts = teamTotals(), top = Math.max(1, ...ts.map(t => t.total));
  return `<div class="teams-bar">${ts.map((t, k) => `<div class="team-total" style="--team:${t.colour}">
    <div class="team-head"><span class="lb-rank">${k + 1}</span><b>${esc(t.name)}</b><span class="hint">${t.members.length}</span></div>
    <div class="team-num">${fmtVal(t.total)}</div><div class="meter"><i style="width:${Math.round(100 * t.total / top)}%;background:var(--team)"></i></div></div>`).join('')}</div>`;
}

/* ---------- ranking & results ---------- */
const acc = p => (p.answered ? p.correct / p.answered : 0);
const enough = p => (p.answered >= LB.MIN_FOR_ACCURACY ? 1 : 0);
function ranked() {
  const by = G.settings.rankBy;
  return Object.values(G.pupils).sort((a, b) => {
    if (by === 'correct') return b.correct - a.correct || val(b) - val(a) || a.name.localeCompare(b.name);
    // Accuracy: pupils with enough answers rank above those without, so one lucky answer can't win
    if (by === 'accuracy') return enough(b) - enough(a) || acc(b) - acc(a) || b.answered - a.answered || a.name.localeCompare(b.name);
    if (MODE() && MODE().rank) return MODE().rank(a, b) || a.name.localeCompare(b.name);
    return val(b) - val(a) || b.correct - a.correct || a.name.localeCompare(b.name);
  });
}
function reviewFor(p) {
  // Each question the pupil got wrong at least once: their latest wrong answer and the right one
  const seen = new Map();
  (p.log || []).forEach(e => { if (!e.right) seen.set(e.qid, e.choice); });
  return [...seen].slice(-30).map(([qid, choice]) => { const q = qById(qid); return q ? { q: LB.qText(q), yours: LB.ansText(LB.said(q, choice)), answer: LB.ansText(q.answers[q.correct]), why: LB.whyFor(q, choice, false) || undefined } : null; }).filter(Boolean);
}
function finalFor(p) {
  const list = ranked();
  const tt = G.settings.teams ? teamTotals() : [], tp = tt.findIndex(t => t.i === p.team);
  return { team: tp >= 0 ? { name: tt[tp].name, colour: tt[tp].colour, place: tp + 1, of: tt.length, total: fmtVal(tt[tp].total) } : null, rank: list.indexOf(p) + 1, of: list.length, unit: MODE() ? MODE().unit : null, valText: MODE() ? MODE().fmt(p.score) : null, score: p.score, kg: p.kg, biggest: p.biggest, mode: G.settings.mode, answered: p.answered, correct: p.correct, best: p.best, rankBy: G.settings.rankBy, review: reviewFor(p) };
}
// One click: a revision set of the questions the class got wrong, and a homework code for it
async function reviseFromGame() {
  const qs = questionRows().filter(r => r.st.seen && r.st.right < r.st.seen).sort((a, b) => (b.st.seen - b.st.right) - (a.st.seen - a.st.right)).map(r => r.q);
  if (!qs.length) { G.revised = { n: 0 }; return render(); }
  try {
    const { asg } = await LB.makeRevision(sb, { title: 'Revision: ' + G.title, subject: G.subject, questions: qs.map(q => ({ ...q, setId: G.setId })), classId: G.classId || undefined });
    G.revised = { n: qs.length, code: asg.code }; persist();
  } catch (e) { console.error(e); G.revised = { err: true }; }
  render();
}
function questionRows() {
  return G.questions.map(q => {
    const st = G.qstats[q.id];
    const top = Object.entries(st.wrong).sort((a, b) => b[1] - a[1])[0];
    const raw = top ? (top[0].startsWith('t:') ? top[0].slice(2) : q.answers[top[0]]) : null;
    return { q, st, pct: st.seen ? st.right / st.seen : null, topWrong: top ? { text: LB.ansText(raw), raw, n: top[1] } : null };
  });
}
/* One row per pupil per question they met: how often they saw it, got it right and got it wrong,
   and what they put when wrong. Laid out flat so another program can read it straight in. */
function pupilQuestionRows() {
  const subject = THEME.label(G.subject) || '';
  const d = new Date(G.startedAt || Date.now());
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const rows = [];
  ranked().forEach(p => {
    const by = new Map();
    (p.log || []).forEach(e => {
      const r = by.get(e.qid) || { seen: 0, right: 0, wrong: 0, wrongAnswers: [], last: null };
      r.seen++; if (e.right) r.right++; else { r.wrong++; r.wrongAnswers.push(e.choice); }
      r.last = e.right; by.set(e.qid, r);
    });
    G.questions.forEach(q => {
      const r = by.get(q.id); if (!r) return;
      const wrongs = [...new Set(r.wrongAnswers)].map(i => LB.ansText(LB.said(q, i)));
      const result = r.wrong === 0 ? 'Right' : r.right === 0 ? 'Wrong' : 'Mixed';
      rows.push({ Date: date, Set: G.title, Subject: subject, Pupil: p.name, Question: LB.qText(q), 'Correct answer': LB.ansText(q.answers[q.correct]),
        'Times asked': r.seen, 'Times right': r.right, 'Times wrong': r.wrong, Result: result,
        'Last attempt': r.last ? 'Right' : 'Wrong', 'Weakness': r.wrong > 0 ? 'Yes' : 'No', 'Their wrong answers': wrongs.join(' | ') });
    });
  });
  return rows;
}
function fileStem() {
  const d = new Date(G.startedAt || Date.now());
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${window.APP.name} - ${G.title.replace(/[\\/:*?"<>|]/g, '')} - ${date}`;
}
function downloadCSV() {
  const rows = pupilQuestionRows();
  const cols = ['Date', 'Set', 'Subject', 'Pupil', 'Question', 'Correct answer', 'Times asked', 'Times right', 'Times wrong', 'Result', 'Last attempt', 'Weakness', 'Their wrong answers'];
  const cell = v => { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = '\uFEFF' + [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = fileStem() + ' - by pupil and question.csv';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function download() {
  try { await window.APP.loadXLSX(); } catch (e) { return; }
  const fish = fishing();
  const unit = LB.catchUnit(G.subject), noun = unit ? 'treasure' : 'fish';
  const pupils = [['Rank', 'Name', ...(G.settings.teams ? ['Team'] : []), fish ? LB.catchLabel(G.subject) : 'Points', 'Answered', 'Correct', 'Accuracy %', 'Best streak', ...(fish ? [unit ? 'Treasures found' : 'Fish caught', `Best ${noun}`, `Best ${noun} ${unit || 'kg'}`] : [])]];
  ranked().forEach((p, i) => pupils.push([i + 1, p.name, ...(G.settings.teams ? [teamOf(p) ? teamOf(p)[0] : ''] : []), fish ? (unit ? Math.round(p.kg * 10) : p.kg) : p.score, p.answered, p.correct, p.answered ? Math.round(100 * acc(p)) : '', p.best,
    ...(fish ? [p.catches, p.biggest ? `${p.biggest.name} (${LB.FISH_TIERS[p.biggest.tier].name})` : '', p.biggest ? (unit ? Math.round(p.biggest.kg * 10) : p.biggest.kg) : ''] : [])]));
  const qs = [['Question', 'Times answered', 'Correct %', 'Most common wrong answer', 'Times chosen', 'Answer 1', 'Answer 2', 'Answer 3', 'Answer 4', 'Correct answer']];
  questionRows().forEach(r => {
    const counts = r.q.answers.map((a, j) => `${LB.ansText(a)} (${j === r.q.correct ? r.st.right : (r.st.wrong[j] || 0)})`);
    while (counts.length < 4) counts.push('');
    qs.push([LB.qText(r.q), r.st.seen, r.pct == null ? '' : Math.round(100 * r.pct), r.topWrong ? r.topWrong.text : '', r.topWrong ? r.topWrong.n : '', ...counts, LB.ansText(r.q.answers[r.q.correct])]);
  });
  const wb = XLSX.utils.book_new();
  const s1 = XLSX.utils.aoa_to_sheet(pupils); s1['!cols'] = [{ wch: 6 }, { wch: 22 }, { wch: 9 }, { wch: 10 }, { wch: 9 }, { wch: 11 }, { wch: 12 }, { wch: 11 }, { wch: 30 }, { wch: 15 }];
  const s2 = XLSX.utils.aoa_to_sheet(qs); s2['!cols'] = [{ wch: 50 }, { wch: 14 }, { wch: 10 }, { wch: 26 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, s1, 'Pupils');
  if (G.settings.teams) {
    const tsh = XLSX.utils.aoa_to_sheet([['Place', 'Team', fish ? LB.catchLabel(G.subject) : 'Points', 'Pupils', 'Answered', 'Correct', 'Accuracy %'],
      ...teamTotals().map((t, k) => [k + 1, t.name, fish && unit ? Math.round(t.total * 10) : t.total, t.members.map(p => p.name).join(', '), t.answered, t.correct, t.answered ? Math.round(100 * t.correct / t.answered) : ''])]);
    tsh['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 10 }, { wch: 50 }, { wch: 10 }, { wch: 9 }, { wch: 11 }];
    XLSX.utils.book_append_sheet(wb, tsh, 'Teams');
  }
  const pq = XLSX.utils.json_to_sheet(pupilQuestionRows());
  pq['!cols'] = [{ wch: 11 }, { wch: 24 }, { wch: 8 }, { wch: 18 }, { wch: 44 }, { wch: 24 }, { wch: 7 }, { wch: 7 }, { wch: 7 }, { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, pq, 'By pupil and question');
  XLSX.utils.book_append_sheet(wb, s2, 'Questions');
  const log = [['Name', 'Question', 'Their answer', 'Correct answer', 'Right?']];
  ranked().forEach(p => (p.log || []).forEach(e => { const q = qById(e.qid); if (q) log.push([p.name, LB.qText(q), LB.ansText(LB.said(q, e.choice)), LB.ansText(q.answers[q.correct]), e.right ? 'Yes' : 'No']); }));
  const s3 = XLSX.utils.aoa_to_sheet(log); s3['!cols'] = [{ wch: 20 }, { wch: 50 }, { wch: 18 }, { wch: 18 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, s3, 'Every answer');
  const d = new Date(G.startedAt || Date.now());
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  XLSX.writeFile(wb, `${window.APP.name} - ${G.title.replace(/[\\/:*?"<>|]/g, '')} - ${date}.xlsx`);
}

/* ---------- music (plays from the host laptop only) ---------- */
const TRACKS = { lobby: 'assets/music/lobby.mp3', classic: 'assets/music/classic.mp3', fishing: 'assets/music/fishing.mp3', end: 'assets/music/end.mp3',
  'mode-gold': 'assets/music/mode-gold.mp3', 'mode-crypto': 'assets/music/mode-crypto.mp3', 'mode-factory': 'assets/music/mode-factory.mp3', 'mode-race': 'assets/music/mode-factory.mp3',
  'mode-climb': 'assets/music/mode-climb.mp3', 'mode-snow': 'assets/music/mode-snow.mp3', 'mode-mole': 'assets/music/mode-mole.mp3' };
const pref = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const music = {
  el: null, key: null, vol: pref.get(window.APP.storagePrefix + '.musicVol', 0.5), muted: pref.get(window.APP.storagePrefix + '.musicMuted', false), fadeT: null,
  target() { return this.muted ? 0 : this.vol; },
  fadeTo(v, ms, done) {
    clearInterval(this.fadeT);
    const a = this.el; if (!a) { if (done) done(); return; }
    const from = a.volume, steps = Math.max(1, Math.round(ms / 40)); let i = 0;
    this.fadeT = setInterval(() => { i++; a.volume = Math.min(1, Math.max(0, from + (v - from) * i / steps)); if (i >= steps) { clearInterval(this.fadeT); if (done) done(); } }, 40);
  },
  missing: {},
  want(key) {
    if (key === this.key) return;
    this.key = key;
    // A subject's single track carries on from the lobby into the game without restarting
    const own = key && !TRACKS[key].includes('/mode-') && key !== 'end' && !this.missing[G.subject] ? THEME.music(G.subject, key) : null;
    if (own && this.el && this.src === own) return;
    const start = () => {
      if (this.el) { this.el.pause(); this.el = null; }
      if (!key) return;
      // The subject's own track if there is one, otherwise the default track
      const own = this.missing[G.subject] || /^mode-|^end$/.test(key) ? null : THEME.music(G.subject, key);
      const a = new Audio(own || TRACKS[key]); a.loop = key !== 'end'; a.volume = 0; this.el = a; this.src = own || TRACKS[key];
      const go = () => a.play().then(() => this.fadeTo(this.target(), 1200)).catch(() => {});
      if (own) a.addEventListener('error', () => { this.missing[G.subject] = true; if (this.el === a) { a.src = this.src = TRACKS[key]; go(); } }, { once: true });
      go();
    };
    if (this.el) this.fadeTo(0, 800, start); else start();
  },
  setVol(v) { this.vol = v; pref.set(window.APP.storagePrefix + '.musicVol', v); if (this.el) { clearInterval(this.fadeT); this.el.volume = this.target(); } },
  toggle() { this.muted = !this.muted; pref.set(window.APP.storagePrefix + '.musicMuted', this.muted); if (this.el) this.fadeTo(this.target(), 300); }
};
function musicKey() {
  if (G.phase === 'lobby') return 'lobby';
  if (G.phase === 'playing') {
    const m = moleOn() ? 'mole' : MODE() ? G.settings.mode : null;
    if (m && TRACKS['mode-' + m]) return 'mode-' + m;
    return fishing() ? 'fishing' : 'classic';
  }
  if (G.phase === 'ended') return 'end';
  return null;
}
// What the board shows in each live mode, for the tour
function modeTourText() {
  const tail = ' The reward sits on top of the questions: a pupil only earns by answering right.';
  const t = {
    gold: 'Each pupil’s gold, with the latest finds and steals in the feed. After a right answer a pupil opens one of three chests.' + (G.settings.steal !== false ? ' A steal takes gold from another pupil.' : ' Steals are off.'),
    crypto: 'Each pupil’s secrets, with hacks in the feed. A right answer opens a packet; a hack lets a pupil guess a leader’s password and take a share. A hacked pupil answers one right to reboot.',
    factory: 'Each pupil’s cash and machines. Right answers build or upgrade machines that earn every few seconds; a wrong answer jams the factory for 5 seconds.',
    race: `Each pupil’s car on the track. Right answers drive it forward, more on a streak; first to the ${G.settings.raceKm || 20} km flag.`,
    climb: 'Each pupil’s tower. Right answers add floors, more on a streak; a wrong answer knocks the top floor off.',
    snow: 'Points as in Classic, with frozen pupils marked. Three right in a row earns a snowball to freeze another pupil. Stop all throws from the bar above the board.'
  }[G.settings.mode];
  return (t || 'Each pupil’s progress in this mode.') + tail;
}
function musicHTML() {
  return `<div class="music" role="group" aria-label="Music">
    <button class="btn small ghost" data-act="music-mute" aria-pressed="${music.muted}" title="${music.muted ? 'Turn music on' : 'Mute music'}">${music.muted ? '♪ Off' : '♪ On'}</button>
    <label class="sr" for="music-vol">Music volume</label>
    <input type="range" id="music-vol" min="0" max="1" step="0.05" value="${music.vol}" ${music.muted ? 'disabled' : ''}>
  </div>`;
}

/* ---------- rendering ---------- */
let liveT = null;
function liveRender() {
  if (liveT) return;
  liveT = setTimeout(() => {
    liveT = null;
    if (G.phase === 'lobby') return render();
    if (G.phase !== 'playing') return;
    const b = document.getElementById('board'), s = document.getElementById('stats'), c = document.getElementById('count');
    if (b) { const top = b.scrollTop; b.innerHTML = boardRows(); b.scrollTop = top; }
    if (s) { s.innerHTML = statsHTML(); typeset(s); }
    if (c) c.textContent = Object.keys(G.pupils).length;
    const cn = document.getElementById('cls-n'); if (cn && G.cls) cn.textContent = Object.keys(G.cls.answers || {}).length;
    const tl = document.getElementById('teams-live'); if (tl) tl.innerHTML = teamsBarHTML();
    const mb = document.getElementById('mode-board'); if (mb) mb.innerHTML = modeBoardHTML();
    const hb = document.getElementById('mode-bar'); if (hb && MODE() && MODE().hostBar) hb.innerHTML = MODE().hostBar(G);
    updateRace();
    const d = document.getElementById('drawer');
    if (d && ui.pupil) { const sc = d.querySelector('.drawer'); const top = sc ? sc.scrollTop : 0; d.innerHTML = pupilDrawer(); typeset(d); const n2 = d.querySelector('.drawer'); if (n2) n2.scrollTop = top; }
  }, 300);
}
const rankLabels = () => ({ points: fishing() ? LB.catchLabel(G.subject) : MODE() ? MODE().unit : 'Points', correct: 'Correct answers', accuracy: `Accuracy (${LB.MIN_FOR_ACCURACY}+ answers)` });

/* One map for the class: every 5 right answers earns a boy a build, a new tower or a level on one */
const tdFor = p => (pupilsBuild() ? { tokens: p.tdTok || 0, next: 5 - ((p.tdRight || 0) % 5), slots: siegeGame ? siegeGame.slots() : [] } : undefined);
function onBuild(pid, m) {
  const p = G.pupils[pid], ch = chans.get(pid);
  if (!p || !ch || !pupilsBuild() || !siegeGame) return;
  const pad = m.pad | 0; let ok = false, msg = '';
  if (!(p.tdTok > 0)) msg = 'Earn a build with 5 more right answers.';
  else if (G.paused || G.phase !== 'playing') msg = 'Wait until the game is running.';
  else if (m.up) { ok = siegeGame.boardUp(pad, p.name); if (!ok) msg = 'That tower can’t go any higher. Pick another.'; }
  else { ok = siegeGame.boardBuild(pad, m.type | 0, p.name); if (!ok) msg = 'Someone has just built there. Pick another base.'; }
  if (ok) { p.tdTok--; p.tdBuilt = (p.tdBuilt || 0) + 1; }
  send(ch, 'td', { ...tdFor(p), ok, msg });
  persist();
}

/* Tower defence on the board: a card for each boy's defences, or one map the whole class defends */
let siegeGame = null;
function updateSiege() {
  const show = G.phase === 'playing';
  let box = document.getElementById('siege');
  if (!show) { if (siegeGame) { siegeGame.destroy(); siegeGame = null; } if (box) box.remove(); if (presenting) { presenting = false; document.body.classList.remove('presenting'); } return; }
  if (!box) { box = document.createElement('div'); box.id = 'siege'; box.className = 'race siege'; document.body.insertBefore(box, app); }
  box.classList.toggle('siege-class', classSiege());
  if (classSiege()) {
    if (!siegeGame) { box.innerHTML = '<div class="siege-game"></div>'; siegeGame = GAMES.mount(box.firstElementChild, 'tower', { board: true, auto: !pupilsBuild(), music: false, onPick() {} }); }
    siegeGame.pause(!!G.paused); siegeGame.setFull(presenting);
  } else {
    const ps = Object.values(G.pupils).sort((a, b) => ((b.td && b.td.w) || 0) - ((a.td && a.td.w) || 0) || ((b.td && b.td.l) || 0) - ((a.td && a.td.l) || 0) || a.name.localeCompare(b.name));
    box.innerHTML = `<div class="siege-grid">${ps.map(p => {
      const d = p.td || { w: 1, l: 15, t: 0, v: 0, f: 0 }, was = p.tdShown || d;
      const fx = d.f > was.f ? 'fell' : d.w > was.w ? 'up' : '';
      p.tdShown = d;
      return `<div class="siege-card ${fx}"><b>${teamChip(p)}${esc(p.name)}</b><div class="siege-walls" title="Lives"><i style="width:${Math.max(0, Math.min(100, 100 * d.l / 15))}%"></i></div><span>Wave <b>${d.w}</b> · ${d.t} tower${d.t === 1 ? '' : 's'}${d.v ? ` · levels ${d.v}` : ''}${d.f ? ` · fell ${d.f}×` : ''}</span></div>`;
    }).join('') || '<p class="hint">Waiting for the first answers…</p>'}</div>`;
  }
  if (presenting && !box.querySelector('.present-exit')) box.insertAdjacentHTML('beforeend', '<button class="present-exit" data-act="present-off" title="Back to the dashboard (Esc)">Back to dashboard</button>');
}


/* Present mode for the live modes: the game board, the leaders and the latest events, full screen on a painted background */
function updateModePresent() {
  let box = document.getElementById('mpresent');
  const mole = !MODE() && moleOn();
  if (!presenting || G.phase !== 'playing' || !(MODE() || mole)) { if (box) box.remove(); return; }
  const m = mole ? { label: 'Whack-a-Mole' } : MODE(), key = mole ? 'mole' : G.settings.mode, th = ({ latin: 'latin', french: 'french', history: 'castle' })[G.subject] || 'generic';
  const bgName = key === 'factory' ? 'floor' : key === 'race' ? 'track' : 'present';
  const bgs = [th, 'generic'].map(t => `url("assets/modes/${key}-${t}-${bgName}.webp")`).join(', ');
  if (!box) {
    box = document.createElement('div'); box.id = 'mpresent'; box.className = `mpresent mp-${key}`;
    const dim = ({ climb: .04, snow: .04, mole: .04, gold: .15, crypto: .1 })[key] ?? .35;   // the sky and snow pictures are already light and calm
    box.style.backgroundImage = `linear-gradient(rgba(0,0,0,${dim}), rgba(0,0,0,${dim})), ${bgs}`;
    document.body.appendChild(box);
  }
  const board = !mole && m.board ? m.board(mctx()) : '';
  const list = G.settings.teams ? teamTotals().map(t => ({ name: t.name, v: fmtVal(t.total), colour: t.colour })) : ranked().slice(0, board ? 8 : 10).map(p => ({ name: p.name, v: fmtVal(val(p)), frozen: (p.frozenUntil || 0) > Date.now() }));
  const feed = ['gold', 'snow', 'crypto', 'race'].includes(key) ? G.feed.slice(0, 5) : [];
  box.innerHTML = `<div class="mp-head"><span class="mp-mode">${esc(m.label)}</span><span class="mp-title">${esc(G.title || '')}</span><span class="mp-n">${Object.keys(G.pupils).length} playing${G.paused ? ' · Paused' : ''}</span></div>
    <div class="mp-body ${board ? '' : 'mp-solo'}">
      ${board ? `<div class="mp-board">${board}</div>` : ''}
      <div class="mp-side"><ol class="mp-leaders">${list.map((r, i) => `<li class="${i < 3 ? 'top' + (i + 1) : ''}">${r.colour ? `<i class="mp-dot" style="background:${r.colour}"></i>` : `<span class="mp-pos">${i + 1}</span>`}<span class="mp-name">${esc(r.name)}${r.frozen ? ' ❄️' : ''}</span><b>${esc(r.v)}</b></li>`).join('') || '<li><span class="mp-name">Waiting for the first right answers…</span></li>'}</ol>
        ${feed.length ? `<ul class="mp-feed">${feed.map(f => `<li>${esc(f.t)}</li>`).join('')}</ul>` : ''}</div>
    </div>
    <button class="present-exit" data-act="present-off" title="Back to the dashboard (Esc)">Back to dashboard</button>`;
}
/* Classic mode: the top pupils race across the top of the projector screen */
let race = null, presenting = false;
/* Present mode: the race on its own, filling the screen, for the board */
function setPresent(on) {
  presenting = !!on && G.phase === 'playing' && !fishing();
  document.body.classList.toggle('presenting', presenting);
  const box = document.getElementById('race');
  if (box) { box.querySelectorAll('.present-exit').forEach(b => b.remove()); }
  if (presenting && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  if (!presenting && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  updateRace();
}
function updateRace() {
  if (moleOn() && presenting && G.phase === 'playing') { if (race) { race.stop(); race = null; } const rb = document.getElementById('race'); if (rb) rb.hidden = true; return updateModePresent(); }
  { const mp = document.getElementById('mpresent'); if (mp && !MODE()) mp.remove(); }
  if (MODE()) { if (race) { race.stop(); race = null; } const rb = document.getElementById('race'); if (rb) rb.hidden = true; return updateModePresent(); }
  if (towerOn()) { if (race) { race.stop(); race = null; } const rb = document.getElementById('race'); if (rb) rb.hidden = true; return updateSiege(); }
  const show = G.phase === 'playing' && !fishing() && !MODE() && Object.keys(G.pupils).length > 0;
  let box = document.getElementById('race');
  if (!show) { if (race) { race.stop(); race = null; } if (box) box.hidden = true; if (presenting) { presenting = false; document.body.classList.remove('presenting'); } return; }
  if (!box) { box = document.createElement('div'); box.id = 'race'; box.className = 'race'; box.setAttribute('aria-hidden', 'true'); document.body.insertBefore(box, app); }
  box.hidden = false;
  if (!race) race = RUNNER.race(box);
  race.full = presenting;
  if (presenting && !box.querySelector('.present-exit')) box.insertAdjacentHTML('beforeend', '<button class="present-exit" data-act="present-off" title="Back to the dashboard (Esc)">Back to dashboard</button>');
  if (G.settings.teams) {   // one runner per team
    G.teamRunners = G.teamRunners || (bag => teamDefs().map(() => RUNNER.deal(G.subject, bag)))([]);
    race.set(G.subject, teamTotals().map(t => ({ id: 'team' + t.i, name: t.name, kind: G.teamRunners[t.i], value: t.total })));
  } else race.set(G.subject, ranked().slice(0, presenting ? 10 : 6).map(p => ({ id: p.pid, name: p.name, kind: p.runner || 'athlete', value: val(p) })));
}
/* Guided tours for the host screen (the ? button) */
const HOST_TOURS = {
  setup: () => [
    { sel: '.modes', title: 'Choose the game', ev: 'games', text: `${THEME.modes().classic}: points for every right answer, more for a streak, and a race on the board. ${THEME.modes().fishing}: right answers bring up ${THEME.treasure(G.subject) ? 'treasures' : 'fish'}, rarer with a streak. Tower defence: each boy defends his own map, and right answers build towers and keep them firing. Gameshow quiz and Win or lose: you set the pace, one question at a time for the whole class. Whack-a-Mole, Tower Climb, Grand Prix, Gold Rush, Snowball Fight, Factory and Code Breakers all ask the same questions; only the reward changes. Each shows its rules and options below once chosen.` },
    { sel: '[data-act="answers"]', title: 'Pick or type', ev: 'generation', text: 'Typing an answer takes recall, not recognition. Marking forgives capitals, spare spaces, accents left off and numbers written another way, such as 0.5 for ½.' },
    { sel: '#challenges', only: true, title: 'Challenges', text: 'A pupil who thinks a typed answer was marked wrong unfairly can send it to you. You accept it for him, accept it for everyone, or reject it, from the side of the board.' },
    { sel: '.cl-box, #cl-file', title: 'Class list', ev: 'spacing', text: 'Open a class list file from this computer and pupils pick their name from it as they join. Each pupil then starts with the questions due for his own review. Full names stay in the file on this computer and never go online.' },
    { sel: '.class-pick', only: true, title: 'Class', ev: 'spacing', text: 'Choose the class you are teaching. When the game ends, the class’s totals for each question join its review schedule, so the ones it gets wrong come back on the right days. No pupil names are saved.' },
    { sel: '#minutes', title: 'How long', text: 'The questions are shuffled for each pupil and repeat until the time is up. Until I end it leaves the game running until you press End game.' },
    { sel: '#teams', title: 'Teams', ev: 'games', text: 'Two to four teams. Boys join the smallest team as they arrive, and you can shuffle the teams in the lobby. Team totals add up each boy’s points. There is no shop and nothing to buy.' },
    { sel: '#rankby', title: 'Ranking', text: 'Points, correct answers, or accuracy. Accuracy only ranks boys who have answered at least ten, so one lucky answer can’t win.' },
    { sel: '[data-act="open"]', title: 'Open the lobby', text: 'Shows the address, the game code and a QR code for the board. Music plays from this laptop only.' }
  ],
  lobby: () => [
    { sel: '.join-banner', title: 'Getting the boys in', text: 'They go to the address and type the code and their name, or scan the QR code. Each name appears below as they join.' },
    { sel: '.team-cols, .main-head', title: 'Who has joined', text: 'Click a name to remove that pupil. With teams on, Shuffle teams mixes them again.' },
    { sel: '.music', title: 'Music', text: 'Mute or turn it down here. It only plays from this laptop.' },
    { sel: '[data-act="start"]', title: 'Start', text: 'Starts the game on every screen at once.' }
  ],
  playing: () => [
    { sel: '#siege', only: true, title: 'Tower defence on the board', ev: 'difficulty', text: classSiege() ? 'The class’s map. Every right answer from any pupil earns coins and keeps the towers firing. Auto-build spends the coins for you; switch it off to drag towers on yourself.' : 'A card for every boy: his walls, the wave he has reached and his towers. A card flashes red when his walls fall and green when he reaches a new wave.' },
    MODE() ? { sel: '#mode-board > *, .m-feed, #board', title: MODE().label + ' on the board', ev: 'rewards', text: modeTourText() } : null,
    { sel: '.chal-list', only: true, title: 'Challenges', text: 'Typed answers pupils think were marked wrong unfairly. Accept for everyone adds the answer to the accepted list for the rest of the game.' },
    { sel: '#race', only: true, title: 'The race', ev: 'rewards', text: 'The top six boys, or each team, race across the board. A right answer gives a burst of speed; a wrong one trips the runner over.' },
    { sel: '[data-act="present"]', only: true, title: 'Present mode', text: (MODE() ? 'Shows the game full screen for the projector: the board, the leaders in big type and the latest events.' : 'Shows only the race, full screen, for the projector.') + ' Press P to switch it on or off, and Esc to come back.' },
    { sel: '#board', title: 'Leaderboard', ev: 'formative', text: `Click a name to see every answer that boy has given. The cross removes him from the game.${towerOn() ? ' In Tower defence each name shows the wave he has reached, his towers and his lives.' : ''}` },
    { sel: '#stats', title: 'Trickiest questions', ev: 'formative', text: 'The questions the class finds hardest, with the most common wrong answer. Useful for stopping the game and teaching that point.' },
    { sel: '[data-act="pause"], [data-act="resume-game"]', title: 'Pause and end', text: 'Pause freezes every pupil’s screen so you have their attention. End game shows the podium and the results to download.' }
  ],
  ended: () => [
    { sel: '.podium', title: 'Results', text: 'The podium, then every pupil. Click a name for his answers.' },
    { sel: '[data-act="weak-open"]', title: 'Weakness sheets', ev: 'repeat', text: 'A printable page for each boy, with his name and the questions he got wrong, in the subject’s look. Print it, or choose Save as PDF for a file.' },
    { sel: '[data-act="revise"]', title: 'Revision homework', ev: 'repeat', text: 'Makes a new set of every question the class got wrong, most-missed first, with a homework code due in a week.' },
    { sel: '[data-act="download"]', title: 'Download', ev: 'formative', text: 'The spreadsheet has a sheet by pupil and question, ready to load into another program to target each boy’s weak spots. The CSV holds the same rows.' }
  ]
};
const tourKey = () => (G.phase === 'playing' ? 'playing' : G.phase === 'lobby' ? 'lobby' : G.phase === 'ended' ? 'ended' : 'setup');
function render() {
  if (!G) return;
  if (G.phase === 'setup') app.innerHTML = setupHTML();
  else if (G.phase === 'lobby') app.innerHTML = lobbyHTML();
  else if (G.phase === 'playing') app.innerHTML = playingHTML();
  else app.innerHTML = endedHTML();
  document.body.classList.toggle('water', G.phase === 'playing' && fishing());
  updateRace();
  music.want(musicKey());
  typeset(app);
  autoScroll();
}

function fishingRulesHTML() {
  const tr = THEME.treasure(G.subject);
  const pics = LB.FISH_TIERS.map((t, i) => tr && tr.items[i]
    ? LB.catchArt(tr.items[i][0][0], G.subject, 64) || LB.itemSVG(tr.items[i][0][1], i, 64)
    : LB.catchArt(t.fish[0][0], null, 64) || LB.fishSVG(i, t.fish[0][1], 64));
  const range = t => tr ? `${tr.symbol || ''}${(t.min * 10).toLocaleString('en-GB')}–${tr.symbol || ''}${(t.max * 10).toLocaleString('en-GB')}` : `${t.min}–${t.max} kg`;
  return `<div class="fish-tiers">${LB.FISH_TIERS.map((t, i) => `<div class="fish-tier">${pics[i]}<b style="color:${t.colour}">${t.name}</b><span>${range(t)}</span></div>`).join('')}</div>
    <p class="hint" style="margin:0;max-width:60ch">${tr ? `Every right answer brings up a treasure, worth ${esc(tr.unit)}.` : 'Every right answer catches a fish.'} A streak raises the pupil’s lure level (up to 4), which roughly doubles the chance of Rare or better. A wrong answer ${tr ? 'finds nothing' : 'catches nothing'}, resets the streak and pauses the pupil for 2 seconds. About every 3 minutes a 30-second ${esc(THEME.modes().event)} doubles every ${tr ? 'find' : 'catch'}.</p>`;
}
function readSetup() {
  if (G.settings.style !== 'tower' && G.settings.style !== 'mole') G.settings.style = 'quiz';
  if (MODE() && MODE().read) MODE().read(G.settings);
  const gc = document.getElementById('g-class');
  if (gc) { G.classId = gc.value; try { localStorage.setItem(cfg.storagePrefix + '.class.' + setId, gc.value); } catch (e) {} }
  const m = document.getElementById('minutes'), r = document.getElementById('rankby');
  if (m) G.settings.minutes = +m.value;
  if (r) G.settings.rankBy = r.value;
  const sh = document.getElementById('shuffle'); if (sh) G.settings.shuffle = sh.checked;
  const tm = document.getElementById('teams'); if (tm) G.settings.teams = +tm.value;
  const cc = document.getElementById('cls-count'); if (cc) G.settings.clsCount = +cc.value;
  const chg = document.getElementById('challenges'); if (chg) G.settings.challenges = chg.checked;
}
function setupHTML() {
  const r = ui.resume;
  return `<div class="wrap host">
    <div class="toolbar"><a class="btn ghost small" href="teacher.html">← Library</a><span class="sp"></span>${LB.mark}${LB.helpButton()}</div>
    ${r ? `<div class="ro" style="margin-bottom:20px"><strong>Game ${esc(r.code)} is still open on this laptop</strong> (${Object.keys(r.pupils).length} pupils, ${r.phase === 'ended' ? 'finished' : r.phase === 'lobby' ? 'in the lobby' : 'in progress'}).
      <button class="btn small primary" data-act="resume">${r.phase === 'ended' ? 'Show its results' : 'Resume it'}</button><button class="btn small ghost" data-act="discard">Start fresh</button></div>` : ''}
    <div class="stage center"><div class="setup">
      <span class="qlabel">Host a live game</span>
      <h1 style="font-size:clamp(30px,5vw,48px)">${esc(G.title)}</h1>
      <p class="hint" style="margin:0">${G.questions.length} ${G.questions.length === 1 ? 'question' : 'questions'}, shuffled for each pupil and repeated until time is up.</p>
      ${ui.classes && ui.classes.length ? `<label class="class-pick">Class <select id="g-class"><option value="">None: don’t save to a class</option>${ui.classes.map(c => `<option value="${c.id}" ${c.id === G.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <span class="hint">At the end, the class’s totals for each question go into its review schedule. No pupil names are saved.</span></label>` : ''}
      <div class="modes" role="radiogroup" aria-label="Game mode">
        <button class="mode ${G.settings.mode === 'classic' && !towerOn() && !moleOn() ? 'on' : ''}" role="radio" aria-checked="${G.settings.mode === 'classic' && !towerOn() && !moleOn()}" data-act="mode" data-mode="classic"><b>${esc(THEME.modes().classic)}</b><span>Points for every right answer, boosted by streaks.</span></button>
        <button class="mode fishing ${fishing() ? 'on' : ''}" role="radio" aria-checked="${fishing()}" data-act="mode" data-mode="fishing"><b>${esc(THEME.modes().fishing)}</b><span>${THEME.treasure(G.subject) ? 'Right answers bring up treasures. Streaks bring rarer, more valuable ones.' : 'Right answers catch fish. Streaks bring rarer, heavier fish.'}</span></button>
        <button class="mode ${towerOn() ? 'on' : ''}" role="radio" aria-checked="${towerOn()}" data-act="mode" data-mode="tower"><b>Tower defence</b><span>Each pupil defends a map. Right answers build towers and keep them firing.</span></button>
        <button class="mode ${G.settings.mode === 'gameshow' ? 'on' : ''}" role="radio" aria-checked="${G.settings.mode === 'gameshow'}" data-act="mode" data-mode="gameshow"><b>Gameshow quiz</b><span>You set the pace. Everyone answers the same question against the clock, with lifelines and bonus rounds.</span></button>
        <button class="mode ${G.settings.mode === 'winlose' ? 'on' : ''}" role="radio" aria-checked="${G.settings.mode === 'winlose'}" data-act="mode" data-mode="winlose"><b>Win or lose</b><span>You set the pace. Pupils bet points on each answer: right wins the bet, wrong loses it.</span></button>
        <button class="mode ${moleOn() ? 'on' : ''}" role="radio" aria-checked="${moleOn()}" data-act="mode" data-mode="mole"><b>Whack-a-Mole</b><span>The answers pop up on moles. Whack the right one.</span></button>
        ${Object.entries(window.MODES || {}).map(([k, m]) => `<button class="mode ${G.settings.mode === k ? 'on' : ''}" role="radio" aria-checked="${G.settings.mode === k}" data-act="mode" data-mode="${k}"><b>${esc(m.label)}</b><span>${esc(m.blurb)}</span></button>`).join('')}
      </div>
      ${towerOn() ? `<div class="modes td-modes" role="radiogroup" aria-label="Tower defence">
        <button class="mode ${!classSiege() ? 'on' : ''}" role="radio" aria-checked="${!classSiege()}" data-act="tower-mode" data-tm="solo"><b>Each boy’s own map</b><span>Every pupil builds and defends his own map. The board shows every boy’s defences: walls, wave and towers.</span></button>
        <button class="mode ${classSiege() ? 'on' : ''}" role="radio" aria-checked="${classSiege()}" data-act="tower-mode" data-tm="class"><b>One map for the class</b><span>The map is on the board. Pupils answer on their devices, and every right answer earns coins and power for the class’s towers.</span></button>
      </div>` : ''}
      ${classSiege() ? `<div class="modes td-modes" role="radiogroup" aria-label="Who builds the towers">
        <button class="mode ${!pupilsBuild() ? 'on' : ''}" role="radio" aria-checked="${!pupilsBuild()}" data-act="tower-build" data-tb="auto"><b>Auto-build</b><span>The class’s right answers earn coins, and the board builds and levels up towers by itself. You can switch it off and drag towers on yourself.</span></button>
        <button class="mode ${pupilsBuild() ? 'on' : ''}" role="radio" aria-checked="${pupilsBuild()}" data-act="tower-build" data-tb="pupils"><b>Pupils build</b><span>Every 5 right answers earns a boy a build: he picks an empty base for a new tower, or a tower to level up, on his device.</span></button>
      </div>` : ''}
      ${!towerOn() && !classMode() && !moleOn() ? `<div class="field" style="align-items:center"><span class="qlabel">Answers</span><div class="seg" role="radiogroup" aria-label="Answers">
        <button class="${G.settings.answers !== 'type' ? 'on' : ''}" role="radio" aria-checked="${G.settings.answers !== 'type'}" data-act="answers" data-a="pick">Pupils pick from the options</button>
        <button class="${G.settings.answers === 'type' ? 'on' : ''}" role="radio" aria-checked="${G.settings.answers === 'type'}" data-act="answers" data-a="type">Pupils type every answer</button></div>
        ${hasTyped() && G.settings.answers !== 'type' ? `<span class="hint">${G.questions.filter(q => q.typed).length} typed ${G.questions.filter(q => q.typed).length === 1 ? 'question asks' : 'questions ask'} for a written answer either way.</span>` : ''}
        ${typedPlay() || hasTyped() ? `<label class="tog-row"><input type="checkbox" id="challenges" ${G.settings.challenges ? 'checked' : ''}> Pupils can challenge a typed answer marked wrong</label>` : ''}</div>` : ''}
      <div class="ed-row" style="justify-content:center">
        ${classMode() ? `<div class="field"><label for="cls-count">Questions</label><select id="cls-count">${[5, 10, 15, 20, 30].filter(n => n < G.questions.length).concat([G.questions.length]).map(n => `<option value="${n}" ${(G.settings.clsCount || Math.min(20, G.questions.length)) === n ? 'selected' : ''}>${n === G.questions.length ? `All ${n}` : n}</option>`).join('')}</select></div>`
        : `<div class="field"><label for="minutes">Game length</label><select id="minutes">${[3, 5, 10, 15, 20, 30, 0].map(m => `<option value="${m}" ${G.settings.minutes === m ? 'selected' : ''}>${m ? m + ' minutes' : 'Until I end it'}</option>`).join('')}</select></div>`}
        <div class="field"><label for="teams">Teams</label><select id="teams">${[0, 2, 3, 4].map(n => `<option value="${n}" ${G.settings.teams === n ? 'selected' : ''}>${n ? n + ' teams' : 'No teams'}</option>`).join('')}</select></div>
        <label class="tog-row" style="align-self:flex-end;padding-bottom:8px"><input type="checkbox" id="shuffle" ${G.settings.shuffle ? 'checked' : ''}> Shuffle answer order</label>
        <div class="field"><label for="rankby">Rank pupils by</label><select id="rankby">${Object.entries(rankLabels()).map(([k, v]) => `<option value="${k}" ${G.settings.rankBy === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      </div>
      ${G.settings.mode === 'gameshow' ? `<p class="hint" style="margin:0;max-width:60ch">20 seconds a question. A right answer scores 500 to 1,000 points: the faster, the more. Every fifth question is a bonus round worth double. Each pupil has three lifelines to use once in the game: 50:50 hides two wrong answers, +10 s adds time, Double doubles the next answer’s points.</p>`
      : G.settings.mode === 'winlose' ? `<p class="hint" style="margin:0;max-width:60ch">30 seconds a question. Before the answers appear, each pupil bets 100, 250 or 500 points. A right answer wins the bet; a wrong one loses it (never below zero).</p>`
      : MODE() ? `${MODE().options ? `<div class="ed-row" style="justify-content:center">${MODE().options(G.settings)}</div>` : ''}${MODE().rules(G.settings, G.subject)}`
      : moleOn() ? `<p class="hint" style="margin:0;max-width:60ch">Scored like Classic: ${LB.BASE} points per right answer, times the streak multiplier. Pupils see the question, then moles pop up holding the answers and duck back down. They whack the right one. A wrong answer resets the streak and pauses the pupil for 2 seconds.</p>`
      : fishing() ? fishingRulesHTML() : `<div class="tiers">${LB.TIERS.map(t => `<div class="tier"><b>${fmtMult(t.m)}</b><span>${t.label}</span></div>`).join('')}</div>
      <p class="hint" style="margin:0;max-width:56ch">${LB.BASE} points per correct answer, times the streak multiplier. A wrong answer resets the streak and pauses the pupil for 2 seconds.</p>`}
      <p class="err" id="setup-err" style="text-align:center"></p>
      <button class="btn primary big-go" data-act="open">Open the lobby</button>
    </div></div></div>`;
}

/* Link that opens the join page with this game's code filled in, for the QR code and for pushing to pupils' devices */
const joinLink = () => window.APP.joinUrl + '?code=' + G.code + window.APP.plainParam();

/* QR code that opens the join page with this game's code filled in */
function qrHTML() {
  if (!window.qrcode) return '';
  try {
    const q = window.qrcode(0, 'M'); q.addData(joinLink()); q.make();
    return `<div><span class="qlabel">Or scan</span><div class="join-qr" role="img" aria-label="QR code for the join page">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div></div>`;
  } catch (e) { return ''; }
}
function lobbyHTML() {
  const list = Object.values(G.pupils).sort((a, b) => a.joinedAt - b.joinedAt);
  return `<div class="wrap host">
    <div class="toolbar"><button class="btn ghost small" data-act="cancel-lobby">← Cancel</button><span class="sp"></span>${musicHTML()}${G.subject ? `<span class="chip subj">${esc(THEME.label(G.subject))}</span>` : ''}<span class="chip">${esc(G.title)}</span>${LB.helpButton()}</div>
    <section class="join-banner">
      <div><span class="qlabel">Go to</span><div class="join-url">${esc(JOIN_URL)}</div></div>
      <div><span class="qlabel">Game code</span><div class="join-code">${esc(G.code)}</div></div>
      ${qrHTML()}
    </section>
    <div class="join-link"><span class="qlabel">Joining link</span><input id="join-link" readonly value="${esc(joinLink())}" aria-label="Joining link for this game"><button class="btn small" data-act="copy-join">Copy link</button><span class="hint" id="join-msg" aria-live="polite"></span></div>
    <div class="main-head" style="margin-top:24px"><div><h1><span id="count">${list.length}</span> ${list.length === 1 ? 'pupil' : 'pupils'} joined</h1><p>Click a name to remove that pupil.</p></div>
      <div class="head-acts"><button class="btn primary big-go" data-act="start" ${list.length ? '' : 'disabled'}>Start game</button></div></div>
    ${G.settings.teams && list.length ? `<div class="ed-row" style="margin-bottom:10px"><button class="btn small" data-act="shuffle-teams">Shuffle teams</button></div>
      <div class="team-cols">${teamDefs().map(([name, colour], i) => `<div class="team-col" style="--team:${colour}"><h3>${esc(name)} <span class="hint">${list.filter(p => p.team === i).length}</span></h3>
        <div class="names">${list.filter(p => p.team === i).map(p => `<button class="name-chip pop" data-act="ask-kick" data-id="${p.pid}" title="Remove ${esc(p.name)}">${esc(p.name)}</button>`).join('')}</div></div>`).join('')}</div>`
    : `<div class="names">${list.length ? list.map(p => `<button class="name-chip pop" data-act="ask-kick" data-id="${p.pid}" title="Remove ${esc(p.name)}">${esc(p.name)}</button>`).join('') : '<p class="hint">Waiting for pupils to join…</p>'}</div>`}
    ${kickConfirm()}
    ${classListHTML()}
  </div>`;
}
function kickConfirm() {
  const p = ui.kick && G.pupils[ui.kick];
  return p ? `<div class="confirm" style="margin-top:16px">Remove ${esc(p.name)} from this game? That laptop and that name are blocked for the rest of the game. <button class="btn small danger" data-act="kick" data-id="${p.pid}">Remove</button><button class="btn small ghost" data-act="no-kick">Keep</button></div>` : '';
}

function boardRows() {
  const list = ranked(), by = G.settings.rankBy;
  if (!list.length) return '<p class="hint" style="padding:12px">No pupils yet.</p>';
  return list.map((p, i) => `<div class="lb-row ${i < 3 ? 'top' + (i + 1) : ''}">
    <span class="lb-rank">${i + 1}</span>
    <button class="lb-name" data-act="pupil" data-id="${p.pid}" title="See ${esc(p.name)}’s answers">${teamChip(p)}${esc(p.name)}${p.streak >= 3 ? LB.flames(p.streak) : ''}${towerOn() && p.td ? ` <span class="td-chip" title="Wave reached, towers built, lives left">🏰 W${p.td.w} · ${p.td.t}🗼 · ❤️${p.td.l}</span>` : ''}</button>
    <span class="lb-num ${by === 'points' ? 'key' : ''}">${fmtVal(val(p))}</span>
    <span class="lb-num ${by === 'correct' ? 'key' : ''}">${p.correct}/${p.answered}</span>
    <span class="lb-num ${by === 'accuracy' ? 'key' : ''}">${p.answered ? Math.round(100 * acc(p)) + '%' : '–'}</span>
    ${G.phase === 'playing' ? `<button class="lb-x" data-act="ask-kick" data-id="${p.pid}" aria-label="Remove ${esc(p.name)}">✕</button>` : ''}
  </div>`).join('');
}
function boardHTML() {
  return `<div class="lb">
    <div class="lb-row lb-head"><span class="lb-rank">#</span><span class="lb-name">Name</span><span class="lb-num">${fishing() ? 'Catch' : MODE() ? esc(MODE().unit) : 'Points'}</span><span class="lb-num">Correct</span><span class="lb-num">Accuracy</span>${G.phase === 'playing' ? '<span></span>' : ''}</div>
    <div class="lb-body" id="board">${boardRows()}</div></div>`;
}
function statsHTML() {
  const chal = challengesHTML();
  const ps = Object.values(G.pupils);
  const answered = ps.reduce((n, p) => n + p.answered, 0), correct = ps.reduce((n, p) => n + p.correct, 0);
  const rows = questionRows().filter(r => r.st.seen).sort((a, b) => a.pct - b.pct || b.st.seen - a.st.seen);
  const big = G.biggest;
  const bigHTML = fishing() ? `<h3 class="side-h">${LB.catchUnit(G.subject) ? 'Best treasure so far' : 'Biggest catch so far'}</h3>${big
    ? `<div class="big-catch">${LB.catchSVG(big, 96)}<div><b>${esc(big.who)}</b><span style="color:${LB.FISH_TIERS[big.tier].colour}">${LB.FISH_TIERS[big.tier].name} ${esc(big.name)}</span><span class="lb-num key">${LB.fmtCatch(big.kg)}</span></div></div>`
    : '<p class="hint">No fish yet.</p>'}` : '';
  return chal + feedHTML() + `${bigHTML}<div class="summary" style="grid-template-columns:repeat(2,minmax(0,1fr))">
      <div class="stat"><div class="k">Answers</div><div class="v">${answered}</div></div>
      <div class="stat"><div class="k">Class accuracy</div><div class="v">${answered ? Math.round(100 * correct / answered) + '%' : '–'}</div></div>
    </div>
    <h3 class="side-h">Trickiest questions so far</h3>
    ${rows.length ? `<div class="tricky">${rows.slice(0, 6).map(r => `<div class="tricky-row">
      <div class="tricky-q">${qMini(r.q)}</div>
      <div class="tricky-m"><div class="meter"><i style="width:${Math.round(100 * r.pct)}%"></i></div><span class="lb-num">${Math.round(100 * r.pct)}% of ${r.st.seen}</span></div>
      ${r.topWrong ? `<div class="hint">Most common wrong answer: <strong>${LB.ansHTML(r.topWrong.raw)}</strong> (${r.topWrong.n})</div>` : ''}
    </div>`).join('')}</div>` : '<p class="hint">Stats appear as pupils answer.</p>'}`;
}
/* A question in a list: its picture as a thumbnail, then its words */
const qMini = q => `${q.image && LB.safeSrc(q.image) ? `<img class="q-thumb" src="${esc(LB.safeSrc(q.image))}" alt="">` : ''}${esc(q.q || (q.image ? '' : ''))}`;
function playingHTML() {
  return `<div class="wrap host wide">
    ${G.paused ? `<div class="pause-banner" role="status"><b>Paused</b><span>Eyes on the board. Pupils’ screens are frozen.</span><button class="btn primary" data-act="resume-game">▶ Resume</button></div>` : ''}
    ${frenzyOn() && !G.paused ? `<div class="frenzy-banner" role="status"><b>${esc(THEME.modes().event)}!</b><span>Every catch weighs double for <span id="frenzy-left">${Math.ceil((G.frenzyUntil - Date.now()) / 1000)}</span>s</span></div>` : ''}
    <div class="host-bar">
      ${LB.mark}
      <div class="host-code"><span class="qlabel">Join at ${esc(JOIN_URL)}</span><b>${esc(G.code)}</b></div>
      <span class="sp"></span>
      ${musicHTML()}${LB.helpButton()}<span id="mode-bar">${MODE() && MODE().hostBar ? MODE().hostBar(G) : ''}</span>
      <div class="stat"><div class="k">Pupils</div><div class="v" id="count">${Object.keys(G.pupils).length}</div></div>
      <div class="stat"><div class="k">Time left</div><div class="v" id="host-time">${G.endAt ? fmtTime(G.endAt - Date.now()) : '∞'}</div></div>
      ${ui.confirmEnd
        ? `<span class="confirm">End the game for everyone? <button class="btn small danger" data-act="end">End game</button><button class="btn small ghost" data-act="no-end">Keep playing</button></span>`
        : `${!fishing() && !classMode() ? `<button class="btn" data-act="present" id="present-btn" title="${MODE() ? 'Show the game full screen, for the projector (P)' : 'Show only the race, full screen (P)'}">Present</button>` : ''}<button class="btn ${G.paused ? 'primary' : ''}" data-act="${G.paused ? 'resume-game' : 'pause'}">${G.paused ? '▶ Resume' : '❚❚ Pause'}</button><button class="btn" data-act="ask-end">End game</button>`}
    </div>
    ${kickConfirm()}
    ${classMode() ? clsBoardHTML() + `<div id="drawer">${pupilDrawer()}</div></div>` : ''}${classMode() ? '' : `
    <div class="host-grid">
      <section style="min-width:0"><div id="mode-board">${modeBoardHTML()}</div><div id="teams-live">${teamsBarHTML()}</div><h2 class="side-h">Leaderboard · ranked by ${rankLabels()[G.settings.rankBy].toLowerCase()}</h2>${boardHTML()}</section>
      <aside id="stats" style="min-width:0">${statsHTML()}</aside>
    </div><div id="drawer">${pupilDrawer()}</div></div>`}`;
}
function pupilDrawer() {
  const p = ui.pupil && G.pupils[ui.pupil];
  if (!p) return '';
  const log = (p.log || []).slice().reverse();
  const acc = p.answered ? Math.round(100 * p.correct / p.answered) : 0;
  return `<aside class="drawer" role="dialog" aria-label="${esc(p.name)}’s answers">
    <div class="drawer-head"><div><span class="qlabel">Pupil</span><h2>${esc(p.name)}</h2></div><button class="btn small ghost" data-act="close-pupil" aria-label="Close">✕</button></div>
    <div class="summary" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="stat"><div class="k">Correct</div><div class="v">${p.correct}/${p.answered}</div></div>
      <div class="stat"><div class="k">Accuracy</div><div class="v">${p.answered ? acc + '%' : '–'}</div></div>
      <div class="stat"><div class="k">${fishing() ? 'Catch' : 'Points'}</div><div class="v">${fmtVal(val(p))}</div></div>
    </div>
    <h3 class="side-h" style="margin-top:16px">Answers, newest first</h3>
    ${log.length ? `<ol class="plog">${log.map(e => { const q = qById(e.qid); if (!q) return ''; return `<li class="${e.right ? 'ok' : 'no'}">
        <span class="mk" aria-label="${e.right ? 'Right' : 'Wrong'}">${e.right ? '✓' : '✗'}</span>
        <div><div class="plog-q">${esc(LB.qText(q))}</div><div class="hint">Answered <strong>${LB.ansHTML(LB.said(q, e.choice))}</strong>${e.right ? '' : ` · right answer <strong>${LB.ansHTML(q.answers[q.correct])}</strong>`}</div></div></li>`; }).join('')}</ol>`
      : '<p class="hint">No answers yet.</p>'}
    ${G.phase === 'playing' ? `<div class="ed-row" style="margin-top:12px">
      ${p.allowRejoinUntil > Date.now()
        ? `<span class="hint">${esc(p.name)} can now join on another laptop with the same name, for the next 2 minutes.</span>`
        : `<button class="btn small" data-act="allow-rejoin" data-id="${p.pid}">Let ${esc(p.name)} join on another laptop</button>`}
      <button class="btn small ghost danger" data-act="ask-kick" data-id="${p.pid}">Remove from game</button></div>` : ''}
  </aside>`;
}
function endedHTML() {
  const list = ranked(), rows = questionRows();
  const ps = Object.values(G.pupils);
  const answered = ps.reduce((n, p) => n + p.answered, 0), correct = ps.reduce((n, p) => n + p.correct, 0);
  const podium = list.slice(0, 3);
  return `<div class="wrap host wide">
    <div class="toolbar"><a class="btn ghost small" href="teacher.html">← Library</a><span class="sp"></span>${LB.mark}</div>
    <div class="main-head"><div><span class="qlabel">Game over · ${esc(G.title)}</span><h1 style="font-size:clamp(32px,5vw,52px)">Results</h1></div>
      <div class="head-acts"><button class="btn primary" data-act="download">⇩ Download results</button><button class="btn" data-act="weak-open" title="A printable page for each pupil with the questions he got wrong">🖨 Weakness sheets</button><button class="btn" data-act="download-csv" title="One row per pupil per question, for importing into another program">⇩ Pupil weaknesses (CSV)</button><button class="btn" data-act="revise" ${G.revised && !G.revised.err ? 'disabled' : ''} title="A new set of every question the class got wrong, most-missed first, with its own homework code">📝 Revision homework from mistakes</button><button class="btn" data-act="again">Play again</button></div></div>
    ${G.classSaved ? `<div class="${G.classSaved.err ? 'note-bad' : 'note-ok'}" style="padding:12px 16px;border-radius:var(--r)">${G.classSaved.err ? `Couldn’t save to ${esc(G.classSaved.name)}’s review schedule. Check your connection, then click <button class="btn small" data-act="class-retry">Try again</button>` : `Saved to ${esc(G.classSaved.name)}’s review schedule: ${G.classSaved.n} question${G.classSaved.n === 1 ? '' : 's'}. Each comes back when it is due.`}</div>` : ''}
    ${G.roster ? `<div class="${G.cfSaved === 'error' ? 'note-bad' : 'note-ok'}" style="padding:12px 16px;border-radius:var(--r)">${!ui.cf ? `This game used the class list ${esc(G.rosterName)}, but the file isn’t open on this laptop any more, so the game wasn’t added to it.`
      : G.cfSaved === 'saved' ? `Added to the class list ${esc(G.rosterName)}. Each pupil’s mistakes come up first next time.`
      : G.cfSaved === 'downloaded' ? `The updated class list ${esc(G.rosterName)} has downloaded. Replace your old copy with it. <button class="btn small" data-act="cl-download">Download again</button>`
      : G.cfSaved === 'error' ? `Couldn’t save the class list: ${esc(ui.cfErr || '')} <button class="btn small" data-act="cl-save">Try again</button>` : 'Saving to the class list…'}</div>`
      : `<div class="note-ok" style="padding:12px 16px;border-radius:var(--r)">No class list this time. <button class="btn small" data-act="rv-download">⇩ To-review file</button> Upload it in the lobby of your next game and each pupil goes over the questions he got wrong first.</div>`}
    ${G.revised ? `<div class="note-ok" style="padding:12px 16px;border-radius:var(--r)">${G.revised.err ? 'Couldn’t make the revision homework. Check your connection and try again.' : G.revised.n ? `Revision homework made: ${G.revised.n} question${G.revised.n === 1 ? '' : 's'}, code <b>${esc(G.revised.code)}</b>, due in a week. Pupils go to ${esc(JOIN_URL)} and type the code. The new set and its results are in your <a href="teacher.html">library</a>.` : 'Nobody got a question wrong, so there is nothing to revise.'}</div>` : ''}
    ${G.settings.teams ? `<h2 class="side-h">Teams</h2>${teamsBarHTML()}<h2 class="side-h" style="margin-top:18px">Pupils</h2>` : ''}
    ${podium.length ? `<div class="podium">${podium.map((p, i) => `<div class="pod pod${i + 1}"><span class="pod-rank">${i + 1}</span><span class="pod-name">${esc(p.name)}</span><span class="pod-score">${G.settings.rankBy === 'points' ? (fishing() ? LB.fmtCatch(p.kg) : p.score.toLocaleString('en-GB') + ' pts') : G.settings.rankBy === 'correct' ? p.correct + ' correct' : Math.round(100 * acc(p)) + '%'}</span></div>`).join('')}</div>` : ''}
    ${classSiege() ? (top => top.length ? `<div class="td-top-end"><h2 class="side-h">Powered the class’s towers most</h2><ol>${top.map(p => `<li><b>${esc(p.name)}</b> <span>${p.tdRight} right answer${p.tdRight === 1 ? '' : 's'}${p.tdBuilt ? ` · ${p.tdBuilt} build${p.tdBuilt === 1 ? '' : 's'}` : ''}</span></li>`).join('')}</ol></div>` : '')(ps.filter(p => p.tdRight).sort((a, b) => b.tdRight - a.tdRight).slice(0, 5)) : ''}
    ${fishing() && G.biggest ? `<div class="big-catch wide-catch">${LB.catchSVG(G.biggest, 110)}<div><span class="qlabel">${LB.catchUnit(G.subject) ? 'Best treasure of the game' : 'Biggest catch of the game'}</span><b>${esc(G.biggest.who)}</b><span style="color:${LB.FISH_TIERS[G.biggest.tier].colour}">${LB.FISH_TIERS[G.biggest.tier].name} ${esc(G.biggest.name)} · ${LB.fmtCatch(G.biggest.kg)}</span></div></div>` : ''}
    <div class="summary" style="margin-block:20px">
      <div class="stat"><div class="k">Pupils</div><div class="v">${ps.length}</div></div>
      <div class="stat"><div class="k">Answers</div><div class="v">${answered}</div></div>
      <div class="stat"><div class="k">Class accuracy</div><div class="v">${answered ? Math.round(100 * correct / answered) + '%' : '–'}</div></div>
      <div class="stat"><div class="k">Longest streak</div><div class="v">${Math.max(0, ...ps.map(p => p.best))}</div></div>
    </div>
    <div class="host-grid">
      <section style="min-width:0"><h2 class="side-h">Final leaderboard</h2>${boardHTML()}</section>
      <section style="min-width:0"><h2 class="side-h">Questions</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Question</th><th>Seen</th><th>Correct</th><th>Most common wrong answer</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td>${qMini(r.q)}</td><td class="num">${r.st.seen}</td><td class="num">${r.pct == null ? '–' : Math.round(100 * r.pct) + '%'}</td><td>${r.topWrong ? LB.ansHTML(r.topWrong.raw) + ` <span class="hint">(${r.topWrong.n})</span>` : '<span class="hint">–</span>'}</td></tr>`).join('')}
      </tbody></table></div></section>
    </div>
    <p class="hint" style="margin-top:20px">Click a name to see that pupil’s answers. Results are kept on this laptop only. Download them before closing if you want a copy.</p>
    <div id="drawer">${pupilDrawer()}</div>
  </div>`;
}

/* ---------- weakness sheets ----------
   A printable page for each pupil, with his name and the questions he got wrong, in the subject's look.
   Opens over the results; Print, then Save as PDF, makes one file with a page per boy. */
const weak = { which: 'any', key: true };
function weakPupils() {
  const brand = [window.APP.school, window.APP.name, G.subject && THEME.label(G.subject)].filter(Boolean).join(' · ');
  const side = a => LB.isImg(a) ? { text: '', img: LB.safeSrc(LB.imgOf(a)) } : { text: String(a || '').trim(), img: '' };
  return Object.values(G.pupils).sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const last = new Map(), wrong = new Set();
    (p.log || []).forEach(e => { last.set(e.qid, e.right); if (!e.right) wrong.add(e.qid); });
    const qs = G.questions.filter(q => weak.which === 'last' ? last.get(q.id) === false : wrong.has(q.id));
    const items = qs.map(q => {
      const answer = side(q.answers[q.correct]);
      const pics = q.answers.some(a => LB.isImg(a));
      const options = pics ? q.answers.filter(a => String(a).trim()).map(side) : null;
      return { prompt: { text: String(q.q || '').trim(), img: LB.safeSrc(q.image || '') }, answer: options ? options[q.answers.filter(a => String(a).trim()).indexOf(q.answers[q.correct])] : answer, options };
    });
    return { name: p.name, brand, items };
  });
}
async function weakDoc() {
  const all = weakPupils(), with_ = all.filter(p => p.items.length);
  const look = WS.LOOK[G.subject] || WS.LOOK.none;
  const [body, key, defs] = await WS.typeset(WS.weakBody(with_, G.title), weak.key ? WS.weakKey(with_) : '');
  const base = location.href.replace(/[^/]*([?#].*)?$/, '');
  return { html: WS.weakPage({ title: G.title, brand: with_[0] ? with_[0].brand : '', look, base, body, key, defs }), with_, without: all.filter(p => !p.items.length) };
}
function weakOpen() {
  let box = document.getElementById('weak-box');
  if (!box) {
    box = document.createElement('div'); box.id = 'weak-box'; box.className = 'weak-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Weakness sheets');
    document.body.appendChild(box);
    box.addEventListener('click', e => { const t = e.target.closest('[data-weak]'); if (!t) { if (e.target === box) weakClose(); return; } const a = t.dataset.weak; if (a === 'close') weakClose(); if (a === 'print') weakPrint(); });
    box.addEventListener('change', e => { const t = e.target; if (t.name === 'weak-which') weak.which = t.value; if (t.name === 'weak-key') weak.key = t.checked; weakFill(); });
    document.addEventListener('keydown', weakEsc);
  }
  box.innerHTML = `<div class="weak-panel">
    <div class="weak-head"><div><span class="qlabel">Weakness sheets</span><h2>${esc(G.title)}</h2></div><span class="sp"></span><button class="btn" data-weak="close">Close</button><button class="btn primary" data-weak="print">🖨 Print or save as PDF</button></div>
    <div class="weak-opts">
      <label class="tog-row"><input type="radio" name="weak-which" value="any" ${weak.which === 'any' ? 'checked' : ''}> Every question he got wrong</label>
      <label class="tog-row"><input type="radio" name="weak-which" value="last" ${weak.which === 'last' ? 'checked' : ''}> Only questions still wrong at his last try</label>
      <label class="tog-row"><input type="checkbox" name="weak-key" ${weak.key ? 'checked' : ''}> Answers on the last page</label>
    </div>
    <p class="hint" id="weak-note"></p>
    <div class="ws-preview"><iframe id="weak-frame" title="Weakness sheets preview"></iframe></div></div>`;
  weakFill();
  box.querySelector('[data-weak="print"]').focus();
}
let weakTurn = 0;
async function weakFill() {
  const turn = ++weakTurn, f = document.getElementById('weak-frame'), note = document.getElementById('weak-note');
  if (!f) return;
  const d = await weakDoc();
  if (turn !== weakTurn) return;
  const btn = document.querySelector('[data-weak="print"]'); if (btn) btn.disabled = !d.with_.length;
  note.textContent = !d.with_.length ? 'Nobody has a question to practise.'
    : `${d.with_.length} ${d.with_.length === 1 ? 'sheet' : 'sheets'}, one page for each pupil, in alphabetical order.` + (d.without.length ? ` No sheet for ${d.without.map(p => p.name).join(', ')}: nothing to practise.` : '') + ' In the print box, choose Save as PDF to keep a file.';
  f.onload = () => { try { f.style.height = (f.contentDocument.documentElement.scrollHeight + 4) + 'px'; } catch (e) {} };
  f.srcdoc = d.html;
}
function weakPrint() {
  const f = document.getElementById('weak-frame'); if (!f || !f.contentWindow) return;
  const was = document.title; document.title = `${fileStem()} - weakness sheets`;
  try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => { document.title = was; }, 1000); }
}
function weakEsc(e) { if (e.key === 'Escape' && document.getElementById('weak-box')) { e.stopPropagation(); weakClose(); } }
function weakClose() { const b = document.getElementById('weak-box'); if (b) b.remove(); document.removeEventListener('keydown', weakEsc); const o = document.querySelector('[data-act="weak-open"]'); if (o) o.focus(); }

/* Slowly scroll a long leaderboard so everyone appears on the projector */
let scrollTimer = null;
function autoScroll() {
  clearInterval(scrollTimer);
  const b = document.getElementById('board');
  if (!b || G.phase !== 'playing') return;
  let pause = 60, dir = 1;
  scrollTimer = setInterval(() => {
    if (b.scrollHeight <= b.clientHeight + 2 || b.matches(':hover')) return;
    if (pause > 0) { pause--; return; }
    b.scrollTop += dir;
    if (b.scrollTop + b.clientHeight >= b.scrollHeight - 1) { pause = 60; dir = 0; setTimeout(() => { b.scrollTop = 0; dir = 1; }, 2400); }
  }, 40);
}

/* ---------- events ---------- */
app.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t || t.disabled) return;
  const act = t.dataset.act;
  switch (act) {
    case 'tower-build': readSetup(); G.settings.towerBuild = t.dataset.tb; render(); break;
    case 'tower-mode': readSetup(); G.settings.towerMode = t.dataset.tm; render(); break;
    case 'cl-open': classAction(async () => useClass(await CF.open(t.dataset.id))); break;
    case 'cl-pick': classAction(async () => useClass(await CF.pick())); break;
    case 'cl-forget': await CF.forget(t.dataset.id); ui.cfRecent = await CF.recent(); render(); break;
    case 'cl-new': ui.newList = true; render(); break;
    case 'cl-new-cancel': ui.newList = false; render(); break;
    case 'cl-close': ui.cf = null; G.roster = null; G.rosterName = ''; persist(); render(); break;
    case 'cl-save': saveToClassList(); break;
    case 'cl-download': if (ui.cf) CF.download(ui.cf); break;
    case 'rv-download': reviewFileDownload(); break;
    case 'snow-toggle': G.snowOn = !G.snowOn; Object.values(G.pupils).forEach(p => { const c = chans.get(p.pid); if (c) send(c, 'ms', { score: p.score, ms: msFor(p) }); }); persist(); liveRender(); { const hb = document.getElementById('mode-bar'); if (hb) hb.innerHTML = MODE().hostBar(G); } break;
    case 'answers': readSetup(); G.settings.answers = t.dataset.a; render(); break;
    case 'chal-ok': resolveChallenge(t.dataset.id, true, false); break;
    case 'chal-all': resolveChallenge(t.dataset.id, true, true); break;
    case 'chal-no': resolveChallenge(t.dataset.id, false); break;
    case 'mode': readSetup(); if (t.dataset.mode === 'tower') { G.settings.mode = 'classic'; G.settings.style = 'tower'; } else if (t.dataset.mode === 'mole') { G.settings.mode = 'classic'; G.settings.style = 'mole'; } else { G.settings.mode = t.dataset.mode; G.settings.style = 'quiz'; } render(); break;
    case 'cls-next': clsNext(); break;
    case 'cls-reveal': clsReveal(); break;
    case 'open': {
      readSetup();
      t.disabled = true; t.textContent = 'Opening…';
      G.code = String(Math.floor(100000 + Math.random() * 900000));
      try { if (!LB.kx.ok) throw 0; G.kx = await LB.kx.newPair(); }
      catch (err) { t.disabled = false; t.textContent = 'Open the lobby'; document.getElementById('setup-err').textContent = 'This browser can’t host a game. Open the page with https:// at the start of the address.'; return; }
      if (!(await openLobby())) {
        t.disabled = false; t.textContent = 'Open the lobby';
        document.getElementById('setup-err').textContent = 'Couldn’t open the lobby. Check your connection and try again.';
        return;
      }
      G.phase = 'lobby'; persist(true); render();
      break;
    }
    case 'resume': {
      const r = ui.resume; ui.resume = null;
      Object.assign(G, r, { subject: G.subject });
      G.blockedNames = G.blockedNames || [];
      t.disabled = true;
      if (G.phase !== 'ended') {
        await openLobby();
        await Promise.all(Object.keys(G.pupils).map(pupilChannel));
        Object.values(G.pupils).forEach(p => send(chans.get(p.pid), 'state', stateFor(p)));
        if (G.phase === 'playing') { startTick(); if (G.endAt && G.endAt < Date.now()) endGame(); }
      }
      render();
      break;
    }
    case 'discard': try { localStorage.removeItem(STORE); } catch (err) {} ui.resume = null; render(); break;
    case 'cancel-lobby':
      Object.values(G.pupils).forEach(p => send(chans.get(p.pid), 'kicked', { cancelled: true }));
      setTimeout(() => { chans.forEach((c, pid) => dropChannel(pid)); if (lobby) sb.removeChannel(lobby); lobby = null; }, 400);
      G.phase = 'setup'; G.pupils = {}; G.code = null; G.kx = null; G.blocked = []; G.blockedNames = [];
      try { localStorage.removeItem(STORE); } catch (err) {}
      render();
      break;
    case 'start': startGame(); break;
    case 'copy-join': {
      const box = document.getElementById('join-link'), msg = document.getElementById('join-msg');
      const fallback = () => { box.focus(); box.select(); if (msg) msg.textContent = 'Press Ctrl+C to copy.'; };
      try { navigator.clipboard.writeText(joinLink()).then(() => { if (msg) msg.textContent = 'Copied.'; }, fallback); } catch (err) { fallback(); }
      break;
    }
    case 'shuffle-teams': shuffleTeams(); Object.values(G.pupils).forEach(p => send(chans.get(p.pid), 'state', stateFor(p))); persist(); render(); break;
    case 'ask-kick': ui.kick = t.dataset.id; render(); break;
    case 'no-kick': ui.kick = null; render(); break;
    case 'kick': ui.kick = null; if (ui.pupil === t.dataset.id) ui.pupil = null; kick(t.dataset.id); break;
    case 'ask-end': ui.confirmEnd = true; render(); break;
    case 'pause': setPaused(true); break;
    case 'revise': reviseFromGame(); break;
    case 'class-retry': G.classSaved = null; saveClass(); break;
    case 'help': LB.tour.start(HOST_TOURS[tourKey()]()); break;
    case 'present': setPresent(true); break;
    case 'resume-game': setPaused(false); break;
    case 'pupil': ui.pupil = t.dataset.id; render(); break;
    case 'close-pupil': ui.pupil = null; render(); break;
    case 'allow-rejoin': { const p = G.pupils[t.dataset.id]; if (p) { p.allowRejoinUntil = Date.now() + 120000; persist(); render(); } break; }
    case 'no-end': ui.confirmEnd = false; render(); break;
    case 'end': endGame(); break;
    case 'download': download(); break;
    case 'weak-open': weakOpen(); break;
    case 'download-csv': downloadCSV(); break;
    case 'music-mute': music.toggle(); t.textContent = music.muted ? '♪ Off' : '♪ On'; t.setAttribute('aria-pressed', music.muted); { const v = document.getElementById('music-vol'); if (v) v.disabled = music.muted; } break;
    case 'again': try { localStorage.removeItem(STORE); } catch (err) {} location.reload(); break;
  }
});

app.addEventListener('input', e => { if (e.target.id === 'music-vol') music.setVol(+e.target.value); });
app.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'rv-how') { G.review.how = t.value; persist(); }
  if (t.id === 'rv-n') { G.review.n = +t.value; persist(); }
  if (t.id === 'cl-file' && t.files[0]) classAction(async () => useClass(await CF.fromFile(t.files[0])));
  if (t.id === 'rv-file' && t.files[0]) classAction(async () => {
    const d = JSON.parse(await t.files[0].text());
    if (!CF.validReview(d)) throw new Error('That isn’t a To-review file from a Ludus game.');
    G.reviewFile = d; ui.cfErr = ''; persist(); render();
  });
});
app.addEventListener('submit', e => {
  if (e.target.id !== 'cl-new') return;
  e.preventDefault();
  const name = document.getElementById('cl-name').value.trim(), names = document.getElementById('cl-names').value;
  if (!CF.cleanNames(names).length) { ui.cfErr = 'Add at least one name.'; return render(); }
  classAction(async () => { ui.newList = false; useClass(await CF.create(name, names)); if (!CF.supported) CF.download(ui.cf); });
});
document.addEventListener('keydown', e => {
  if (LB.tour.open()) return;
  if (e.key === '?' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && G) { LB.tour.start(HOST_TOURS[tourKey()]()); return; }
  if (e.key === 'Escape' && presenting) { setPresent(false); return; }
  if (e.key === 'Escape' && ui.pupil) { ui.pupil = null; render(); }
  const t = e.target.tagName;
  if ((e.key === 'p' || e.key === 'P') && !/INPUT|TEXTAREA|SELECT/.test(t) && G && G.phase === 'playing' && !fishing()) setPresent(!presenting);
});
document.addEventListener('click', e => { if (e.target.closest('[data-act="present-off"]')) setPresent(false); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && presenting) setPresent(false); });

boot();
})();

/* Class lists page: open a class list (a file on this computer) to see how the class is doing over time.
   Everything is read and written in this browser: nothing in the file goes online. */
(() => {
  'use strict';
  const app = document.getElementById('app'), esc = LB.esc;
  let cf = null, ui = { tab: 'overview', sort: 'name', dir: 1 }, recent = [];
  const fmtDay = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const pct = (a, b) => (b ? Math.round(100 * a / b) : null);

  /* ---------- working out the picture ---------- */
  function analyse(d) {
    const h = CF.history(d);
    const games = d.games.map(g => { let a = 0, r = 0; (g.players || []).forEach(p => (p.answers || []).forEach(x => { a++; if (x[2]) r++; })); return { at: g.at, title: g.title, acc: pct(r, a), n: (g.players || []).length }; });
    const accs = d.pupils.map(p => pct(h[p.id].right, h[p.id].answers)).filter(v => v != null);
    const classAcc = accs.length ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : null;
    const allMs = d.pupils.flatMap(p => h[p.id].ms).filter(Boolean).sort((a, b) => a - b), medMs = allMs.length ? allMs[Math.floor(allMs.length / 2)] : 0;
    const pupils = d.pupils.map(p => {
      const o = h[p.id], acc = pct(o.right, o.answers), ms = o.ms.length ? o.ms.reduce((a, b) => a + b, 0) / o.ms.length : 0;
      const mine = d.games.map(g => (g.players || []).find(x => x.pupil === p.id)).filter(Boolean).map(x => pct((x.answers || []).filter(a => a[2]).length, (x.answers || []).length)).filter(v => v != null);
      const recentAcc = mine.slice(-3), before = mine.slice(0, -3);
      const P = { ...p, games: o.games, answers: o.answers, acc, open: [...o.open.entries()].sort((a, b) => b[1] - a[1]), fixed: [...o.fixed], last: lastPlayed(d, p.id), flags: [] };
      if (medMs && ms && ms < medMs * 0.6 && acc != null && classAcc != null && acc <= classAcc - 12) P.flags.push('Answers fast but gets a lot wrong: may be rushing');
      if (P.open.length >= 8) P.flags.push(`${P.open.length} mistakes still to put right`);
      if (recentAcc.length === 3 && before.length >= 2) { const a = avg(recentAcc), b = avg(before); if (a <= b - 15) P.flags.push(`Accuracy down from ${b}% to ${a}% over the last three games`); if (a >= b + 15) P.flags.push(`Accuracy up from ${b}% to ${a}% over the last three games`); }
      return P;
    });
    const qs = new Map();
    d.games.forEach(g => (g.players || []).forEach(p => (p.answers || []).forEach(([k, said, right]) => {
      const e = qs.get(k) || { k, n: 0, r: 0, wrong: {} }; e.n++; if (right) e.r++; else e.wrong[said] = (e.wrong[said] || 0) + 1; qs.set(k, e);
    })));
    return { games, pupils, classAcc, questions: [...qs.values()].filter(q => q.n >= 3).map(q => ({ ...q, acc: pct(q.r, q.n), top: Object.entries(q.wrong).sort((a, b) => b[1] - a[1])[0] })).sort((a, b) => a.acc - b.acc).slice(0, 40) };
  }
  const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  const lastPlayed = (d, id) => { for (let i = d.games.length - 1; i >= 0; i--) if ((d.games[i].players || []).some(x => x.pupil === id)) return d.games[i].at; return null; };
  const qInfo = k => (cf.data.questions || {})[k] || { q: k.split('|')[0], a: k.split('|')[1] };

  /* ---------- drawing ---------- */
  function chartHTML(games) {
    const pts = games.map((g, i) => ({ i, v: g.acc, g })).filter(p => p.v != null);
    if (pts.length < 2) return '<p class="hint">The chart appears after two games.</p>';
    const W = 640, H = 200, pad = 28, x = i => pad + (W - pad * 2) * (games.length === 1 ? 0.5 : i / (games.length - 1)), y = v => H - pad - (H - pad * 2) * v / 100;
    const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const step = Math.max(1, Math.ceil(pts.length / 8));
    return `<svg class="cl-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Class accuracy, game by game">
      ${[0, 50, 100].map(v => `<line x1="${pad}" x2="${W - pad}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="4" y="${y(v) + 4}" class="ax">${v}%</text>`).join('')}
      <path d="${line}" class="ln"/>
      ${pts.map((p, k) => `<circle cx="${x(p.i)}" cy="${y(p.v)}" r="4.5" class="pt"><title>${esc(fmtDay(p.g.at))} · ${esc(p.g.title)} · ${p.v}%</title></circle>${k % step === 0 || k === pts.length - 1 ? `<text x="${x(p.i)}" y="${H - 6}" class="ax" text-anchor="middle">${esc(fmtDay(p.g.at))}</text>` : ''}`).join('')}
    </svg>`;
  }
  function render() {
    if (!cf) return renderOpen();
    const d = cf.data, A = analyse(d);
    const flagged = A.pupils.filter(p => p.flags.length && !p.archived);
    const tabs = [['overview', 'Overview'], ['pupils', 'Pupils'], ['questions', 'Questions'], ['list', 'Class list']];
    app.innerHTML = `<div class="wrap">
      <div class="toolbar"><a class="btn ghost small" href="teacher.html">← Library</a><button class="btn ghost small" data-act="close">Other class lists</button><span class="sp"></span>${LB.mark}</div>
      <div class="main-head"><div><span class="qlabel">Class list</span><h1>${esc(d.name)}</h1><p>${CF.live(d).length} pupils · ${d.games.length} ${d.games.length === 1 ? 'game' : 'games'}${A.classAcc != null ? ` · ${A.classAcc}% right on average` : ''}. This file stays on your computer.</p></div>
        <div class="head-acts">${cf.dirty ? `<button class="btn primary" data-act="save">${cf.handle ? 'Save changes' : '⇩ Download the updated file'}</button>` : ''}</div></div>
      ${cf.dirty && !cf.handle ? '<div class="note-ok" style="padding:10px 14px;border-radius:12px;margin-bottom:14px">You’ve changed the class list. Download the updated file and replace your old copy.</div>' : ''}
      <div class="seg cl-tabs" role="tablist">${tabs.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" role="tab" aria-selected="${ui.tab === k}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>
      ${ui.pupil ? pupilHTML(A.pupils.find(p => p.id === ui.pupil)) : ui.tab === 'overview' ? `
        <section class="card cl-card"><h2 class="side-h">Class accuracy, game by game</h2>${chartHTML(A.games)}</section>
        <section class="card cl-card"><h2 class="side-h">Worth a word</h2>${flagged.length ? `<ul class="cl-flags">${flagged.map(p => `<li><button class="link-btn" data-act="pupil" data-id="${p.id}">${esc(p.name)}</button>: ${p.flags.map(esc).join('; ')}</li>`).join('')}</ul>` : '<p class="hint">Nothing stands out at the moment.</p>'}</section>`
      : ui.tab === 'pupils' ? pupilsHTML(A) : ui.tab === 'questions' ? questionsHTML(A) : listHTML(d)}
    </div>`;
  }
  function pupilsHTML(A) {
    const cols = [['name', 'Pupil'], ['games', 'Games'], ['acc', 'Accuracy'], ['open', 'Still to put right'], ['fixed', 'Put right'], ['last', 'Last played']];
    const v = (p, k) => k === 'open' ? p.open.length : k === 'fixed' ? p.fixed.length : p[k] == null ? -1 : p[k];
    const rows = A.pupils.filter(p => !p.archived).sort((a, b) => { const x = v(a, ui.sort), y = v(b, ui.sort); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * ui.dir; });
    return `<p class="hint">Click a name for that pupil’s details, or a column heading to sort.</p><div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map(([k, l]) => `<th><button class="th-sort" data-act="sort" data-k="${k}">${l}${ui.sort === k ? (ui.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>
      ${rows.map(p => `<tr><td><button class="link-btn" data-act="pupil" data-id="${p.id}">${esc(p.name)}</button>${p.flags.length ? ' <span class="chip warn" title="' + esc(p.flags.join('; ')) + '">!</span>' : ''}</td><td>${p.games}</td><td>${p.acc == null ? '–' : p.acc + '%'}</td><td>${p.open.length}</td><td>${p.fixed.length}</td><td>${p.last ? fmtDay(p.last) : '–'}</td></tr>`).join('')}
    </tbody></table></div>`;
  }
  function pupilHTML(p) {
    if (!p) { ui.pupil = null; return ''; }
    const item = k => { const i = qInfo(k); return `<li><b>${esc(i.q)}</b> <span class="hint">answer ${esc(i.a)}</span></li>`; };
    return `<div class="toolbar"><button class="btn ghost small" data-act="back">← All pupils</button></div>
      <h2>${esc(p.name)}</h2><p class="hint">${p.games} ${p.games === 1 ? 'game' : 'games'} · ${p.acc == null ? 'no answers yet' : p.acc + '% right'}${p.last ? ' · last played ' + fmtDay(p.last) : ''}</p>
      ${p.flags.length ? `<ul class="cl-flags">${p.flags.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
      <div class="cl-two"><section class="card cl-card"><h3 class="side-h">Still to put right (${p.open.length})</h3><p class="hint">Questions he has got wrong and not got right since. These come up first when review is on.</p>${p.open.length ? `<ol class="cl-qs">${p.open.map(([k]) => item(k)).join('')}</ol>` : '<p class="hint">None.</p>'}</section>
      <section class="card cl-card"><h3 class="side-h">Put right (${p.fixed.length})</h3><p class="hint">Mistakes he has since fixed.</p>${p.fixed.length ? `<ol class="cl-qs">${p.fixed.map(item).join('')}</ol>` : '<p class="hint">None yet.</p>'}</section></div>`;
  }
  function questionsHTML(A) {
    return `<p class="hint">The class’s trickiest questions (answered at least 3 times), with the wrong answer picked most often. A popular wrong answer usually points to a misconception.</p>
      ${A.questions.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Question</th><th>Answer</th><th>Right</th><th>Most common wrong answer</th></tr></thead><tbody>${A.questions.map(q => { const i = qInfo(q.k); return `<tr><td>${esc(i.q)}</td><td>${esc(i.a)}</td><td>${q.acc}% of ${q.n}</td><td>${q.top ? `${esc(q.top[0])} (${q.top[1]})` : '–'}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="hint">Nothing yet: questions appear once the class has answered them three times.</p>'}`;
  }
  function listHTML(d) {
    return `<p class="hint">These are the names pupils pick from when they join. Renaming keeps a pupil’s history. Hide a pupil who has left: his history stays in the file, but he’s not on the list to pick. Each pupil keeps his card quiz card number for good; a new pupil takes the lowest free number.</p>
      <ul class="cl-names">${d.pupils.map(p => `<li class="${p.archived ? 'off' : ''}">${ui.rename === p.id ? `<form id="rename" data-id="${p.id}" class="ed-row"><input class="in" value="${esc(p.name)}" maxlength="30" aria-label="New name"><button class="btn small primary">Save</button><button type="button" class="btn small ghost" data-act="rename-cancel">Cancel</button></form>`
        : `<span>${p.card ? `<span class="chip" title="Card quiz card">Card ${p.card}</span> ` : ''}${esc(p.name)}${p.archived ? ' <span class="hint">(hidden)</span>' : ''}</span><span><button class="btn small ghost" data-act="rename" data-id="${p.id}">Rename</button><button class="btn small ghost" data-act="hide" data-id="${p.id}">${p.archived ? 'Show' : 'Hide'}</button></span>`}</li>`).join('')}</ul>
      <form id="add-names" class="cl-new"><label for="add-n">Add pupils, one per line</label><textarea id="add-n" rows="3" placeholder="Freddie T"></textarea><p class="hint" style="margin:0">First names with a surname initial. Never full surnames.</p><div><button class="btn small primary">Add</button></div></form>`;
  }
  function renderOpen() {
    app.innerHTML = `<div class="wrap"><div class="toolbar"><a class="btn ghost small" href="teacher.html">← Library</a><span class="sp"></span>${LB.mark}</div>
      <div class="main-head"><div><h1>Class lists</h1><p>Open a class list to see how a class is doing over time. Ludus reads the file in this browser: nothing in it goes online. Make a class list here, or in the lobby when you host a game.</p></div></div>
      <section class="cl-box">
        ${recent.length ? `<div class="ed-row">${recent.map(c => `<span class="cl-recent"><button class="btn" data-act="open" data-id="${c.id}">${esc(c.name)}</button><button class="btn ghost small" data-act="forget" data-id="${c.id}" aria-label="Forget ${esc(c.name)}">✕</button></span>`).join('')}</div>` : ''}
        <div class="ed-row">${CF.supported ? `<button class="btn primary" data-act="pick">Open a class list…</button>` : `<label class="btn primary">Open a class list…<input type="file" id="cl-file" accept=".json,application/json" class="sr"></label>`}<button class="btn" data-act="new">+ New class list</button></div>
        ${ui.newList ? `<form class="cl-new" id="cl-new"><div class="field"><label for="cl-name">Class</label><input class="in" id="cl-name" maxlength="60" placeholder="e.g. 7B Latin" required></div>
          <div class="field"><label for="cl-names">Pupils’ names, one per line</label><textarea id="cl-names" rows="8" placeholder="Hugo B&#10;Alfie M" required></textarea></div>
          <p class="hint" style="margin:0">Use names pupils will recognise: first names, with a surname initial. Never full surnames. Tip: save it in your school OneDrive so it’s backed up and opens on any computer.</p>
          <div class="ed-row"><button class="btn primary small">Make the class list</button><button type="button" class="btn small ghost" data-act="new-cancel">Cancel</button></div></form>` : ''}
        ${ui.err ? `<p class="err" role="alert">${esc(ui.err)}</p>` : ''}
      </section></div>`;
  }
  async function run(fn) { try { ui.err = ''; await fn(); } catch (e) { if (e && e.name === 'AbortError') return; ui.err = (e && e.message) || 'That didn’t work.'; } render(); }
  const changed = () => { cf.dirty = true; if (cf.handle) CF.save(cf).then(() => render(), e => { ui.err = e.message; render(); }); render(); };

  app.addEventListener('click', async e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    const a = t.dataset.act, id = t.dataset.id;
    if (a === 'open') return run(async () => { cf = await CF.open(id); ui = { tab: 'overview', sort: 'name', dir: 1 }; });
    if (a === 'pick') return run(async () => { cf = await CF.pick(); ui = { tab: 'overview', sort: 'name', dir: 1 }; });
    if (a === 'forget') { await CF.forget(id); recent = await CF.recent(); return render(); }
    if (a === 'new') { ui.newList = true; return render(); }
    if (a === 'new-cancel') { ui.newList = false; return render(); }
    if (a === 'close') { cf = null; recent = await CF.recent(); return render(); }
    if (a === 'save') return run(async () => { await CF.save(cf); });
    if (a === 'tab') { ui.tab = t.dataset.tab; ui.pupil = null; return render(); }
    if (a === 'pupil') { ui.pupil = id; return render(); }
    if (a === 'back') { ui.pupil = null; ui.tab = 'pupils'; return render(); }
    if (a === 'sort') { if (ui.sort === t.dataset.k) ui.dir = -ui.dir; else { ui.sort = t.dataset.k; ui.dir = t.dataset.k === 'name' ? 1 : -1; } return render(); }
    if (a === 'rename') { ui.rename = id; return render(); }
    if (a === 'rename-cancel') { ui.rename = null; return render(); }
    if (a === 'hide') { const p = cf.data.pupils.find(x => x.id === id); if (p) { p.archived = !p.archived; changed(); } }
  });
  app.addEventListener('change', e => { if (e.target.id === 'cl-file' && e.target.files[0]) run(async () => { cf = await CF.fromFile(e.target.files[0]); }); });
  app.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'cl-new') { const n = document.getElementById('cl-name').value, names = document.getElementById('cl-names').value; return run(async () => { cf = await CF.create(n, names); if (!cf.handle) CF.download(cf); ui.newList = false; }); }
    if (e.target.id === 'add-names') { const added = CF.addNames(cf.data, document.getElementById('add-n').value); if (added.length) changed(); else { ui.err = 'Those names are already on the class list.'; render(); } }
    if (e.target.id === 'rename') { const p = cf.data.pupils.find(x => x.id === e.target.dataset.id), v = e.target.querySelector('input').value.trim(); if (p && v) { p.name = v.slice(0, 30); ui.rename = null; changed(); } }
  });
  window.addEventListener('beforeunload', e => { if (cf && cf.dirty && !cf.handle) { e.preventDefault(); e.returnValue = ''; } });
  CF.recent().then(r => { recent = r; render(); });
})();

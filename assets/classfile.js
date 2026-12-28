/* Class lists: a file on the teacher's own computer (or school OneDrive) with the class's names and the history
   of every game played with it. Ludus reads and writes it in this browser only: nothing in it goes online.
   Where the browser allows (Chrome, Edge), the file is opened once and then saved in place, and the last few
   files are remembered for one-click opening. Elsewhere, Ludus opens an uploaded copy and saves by downloading
   the updated file. */
(function () {
  'use strict';
  const CF = {};
  const L = window.LB;
  CF.supported = typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';
  const TYPES = [{ description: 'Ludus class list', accept: { 'application/json': ['.json'] } }];

  /* ---------- the file's contents ---------- */
  // A question's identity across sets and edits: its words and its answer, folded
  CF.qkey = q => L.foldAnswer(L.qText ? L.qText(q) : q.q) + '|' + L.foldAnswer(L.ansText ? L.ansText(q.answers[q.correct]) : q.answers[q.correct]);
  CF.blank = (name, names) => ({ kind: 'ludus-class', version: 1, name: String(name || 'My class').slice(0, 60), created: new Date().toISOString(),
    pupils: CF.cleanNames(names).map((n, i) => ({ id: L.rid(8), name: n, card: i + 1 })), games: [], questions: {} });
  /* Card quiz numbers: each pupil keeps his card for good. New pupils take the lowest number nobody has,
     and a hidden pupil keeps his so his old card never scores for someone else. Returns true if any changed. */
  CF.cards = d => {
    const used = new Set(d.pupils.map(p => p.card).filter(n => n >= 1));
    let changed = false, n = 1;
    d.pupils.forEach(p => { if (!(p.card >= 1)) { while (used.has(n)) n++; p.card = n; used.add(n); changed = true; } });
    return changed;
  };
  CF.cleanNames = text => [...new Set(String(Array.isArray(text) ? text.join('\n') : text || '').split(/\n|,/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).map(s => s.slice(0, 30)))];
  CF.valid = d => d && d.kind === 'ludus-class' && Array.isArray(d.pupils) && Array.isArray(d.games);
  CF.live = d => d.pupils.filter(p => !p.archived);
  CF.find = (d, name) => d.pupils.find(p => !p.archived && L.foldAnswer(p.name) === L.foldAnswer(name));
  CF.addNames = (d, text) => {
    const have = new Set(d.pupils.map(p => L.foldAnswer(p.name))), added = [];
    CF.cleanNames(text).forEach(n => { if (!have.has(L.foldAnswer(n))) { d.pupils.push({ id: L.rid(8), name: n }); have.add(L.foldAnswer(n)); added.push(n); } });
    CF.cards(d);
    return added;
  };

  // One finished game: each pupil's answers as [question key, what he said, right, time], review answers kept apart
  CF.record = (d, game) => {
    d.games.push(game);
    (game.questions || []).forEach(q => { d.questions[q.key] = { q: q.q, a: q.a }; });
    delete game.questions;
  };

  /* ---------- review questions from the history ----------
     last: the questions each pupil got wrong in the last game he played
     open: every question he has got wrong and not got right since, across all games and reviews */
  CF.history = d => {
    const out = {};
    d.pupils.forEach(p => (out[p.id] = { last: [], open: new Map(), fixed: new Set(), games: 0, answers: 0, right: 0, ms: [] }));
    d.games.forEach(g => (g.players || []).forEach(pl => {
      const o = out[pl.pupil]; if (!o) return;
      o.games++;
      o.last = [...new Set((pl.answers || []).filter(a => !a[2]).map(a => a[0]))];
      [...(pl.review || []), ...(pl.answers || [])].sort((a, b) => a[3] - b[3]).forEach(a => {
        if (a[2]) { if (o.open.has(a[0])) { o.open.delete(a[0]); o.fixed.add(a[0]); } }
        else o.open.set(a[0], (o.open.get(a[0]) || 0) + 1);
      });
      (pl.answers || []).forEach(a => { o.answers++; if (a[2]) o.right++; });
      if (pl.ms) o.ms.push(pl.ms);
    }));
    return out;
  };
  // Questions in this set that a pupil should go over first: 'last' or 'open', most-missed first, up to n
  CF.reviewFor = (d, pupilId, questions, how, n) => {
    const h = CF.history(d)[pupilId]; if (!h || how === 'off') return [];
    const byKey = new Map(questions.map(q => [CF.qkey(q), q.id]));
    const keys = how === 'last' ? h.last.filter(k => h.open.has(k)) : [...h.open.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    return keys.map(k => byKey.get(k)).filter(Boolean).slice(0, n || 5);
  };

  /* ---------- remembered files (Chrome and Edge keep a handle in this browser) ---------- */
  function db() {
    return new Promise((res, rej) => { const r = indexedDB.open('ludus-classes', 1); r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function tx(mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('files', mode), st = t.objectStore('files'), out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); }
  CF.recent = async () => { try { const all = await tx('readonly', st => st.getAll()); return (all || []).sort((a, b) => b.at - a.at); } catch (e) { return []; } };
  const remember = async (id, name, handle) => { try { await tx('readwrite', st => st.put({ id, name, handle, at: Date.now() })); } catch (e) {} };
  CF.forget = async id => { try { await tx('readwrite', st => st.delete(id)); } catch (e) {} };

  async function readHandle(handle) {
    const f = await handle.getFile();
    const d = JSON.parse(await f.text());
    if (!CF.valid(d)) throw new Error('That file isn’t a Ludus class list.');
    CF.cards(d);
    return d;
  }
  async function allowed(handle, write) {
    const o = { mode: write ? 'readwrite' : 'read' };
    if ((await handle.queryPermission(o)) === 'granted') return true;
    return (await handle.requestPermission(o)) === 'granted';
  }
  // Open a remembered file (one click), a picked file, or an uploaded copy (browsers without file access)
  CF.open = async id => {
    const rec = (await CF.recent()).find(r => r.id === id);
    if (!rec) throw new Error('That class list couldn’t be found. Open it again.');
    if (!(await allowed(rec.handle, true))) throw new Error('Ludus needs your permission to open the class list. Try again and click Allow.');
    const data = await readHandle(rec.handle);
    await remember(rec.id, data.name, rec.handle);
    return { id: rec.id, handle: rec.handle, data, dirty: false };
  };
  CF.pick = async () => {
    const [handle] = await window.showOpenFilePicker({ types: TYPES, multiple: false });
    const data = await readHandle(handle);
    const id = L.rid(10); await remember(id, data.name, handle);
    return { id, handle, data, dirty: false };
  };
  CF.fromFile = async file => {
    const data = JSON.parse(await file.text());
    if (!CF.valid(data)) throw new Error('That file isn’t a Ludus class list.');
    CF.cards(data);
    return { id: null, handle: null, data, dirty: false, name: file.name };
  };
  CF.create = async (name, names) => {
    const data = CF.blank(name, names);
    if (!CF.supported) return { id: null, handle: null, data, dirty: true };
    const handle = await window.showSaveFilePicker({ suggestedName: CF.fileName(data), types: TYPES });
    const cf = { id: L.rid(10), handle, data, dirty: true };
    await CF.save(cf); await remember(cf.id, data.name, handle);
    return cf;
  };
  CF.fileName = d => `${String(d.name || 'Class').replace(/[\\/:*?"<>|]/g, '')} - Ludus class list.json`;
  // Save in place where possible; otherwise download the updated file for the teacher to keep
  CF.save = async cf => {
    const text = JSON.stringify(cf.data);
    if (cf.handle) {
      if (!(await allowed(cf.handle, true))) throw new Error('Ludus needs your permission to save the class list.');
      const w = await cf.handle.createWritable(); await w.write(text); await w.close();
      cf.dirty = false; return 'saved';
    }
    CF.download(cf); cf.dirty = false; return 'downloaded';
  };
  CF.download = cf => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cf.data, null, 1)], { type: 'application/json' }));
    a.download = CF.fileName(cf.data); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  /* ---------- To-review files: for a game without a class list ----------
     The results page offers one; uploading it in the next lobby gives each pupil (matched by name) his questions first. */
  CF.reviewFile = (title, setId, pupils) => ({ kind: 'ludus-review', version: 1, title, setId, made: new Date().toISOString(), pupils });
  CF.validReview = d => d && d.kind === 'ludus-review' && d.pupils && typeof d.pupils === 'object';

  window.CF = CF;
})();

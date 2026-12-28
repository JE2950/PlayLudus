/* Live game modes beyond Classic and the fishing game. Loaded by the host and the pupil pages.
   Each mode has a host part (scoring, choices after a right answer, actions such as throwing a snowball, the board)
   and a ui part (what the pupil sees). The host is in charge: pupils only send what they chose.

   Score: every mode keeps its main number in p.score (floors, tenths of a km, gold, cash, bits). */
(function () {
  'use strict';
  const L = window.LB, esc = s => L.esc(s);
  const M = {};
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pickW = list => { const t = list.reduce((n, x) => n + x.w, 0); let r = Math.random() * t; for (const x of list) { r -= x.w; if (r <= 0) return x; } return list[list.length - 1]; };
  const nf = n => Math.round(n).toLocaleString('en-GB');

  /* Painted art for each mode, per subject look. A missing picture falls back to its emoji. */
  M.theme = subject => ({ latin: 'latin', french: 'french', history: 'castle' }[subject] || 'generic');
  M.art = (mode, name, subject) => `assets/modes/${mode}-${M.theme(subject)}-${name}.webp`;
  // The subject's own picture if there is one, else the shared one, else the emoji
  M.img = (mode, name, subject, emoji, cls = '') => `<img class="m-art ${cls}" src="${M.art(mode, name, subject)}" alt="" data-g="assets/modes/${mode}-generic-${name}.webp" onerror="if(this.dataset.g&&this.src.indexOf(this.dataset.g)<0){this.src=this.dataset.g}else{this.replaceWith(Object.assign(document.createElement('span'),{className:'m-emoji ${cls}',textContent:'${emoji}'}))}">`;
  M.bg = (mode, name, subject) => `url('${M.art(mode, name, subject)}'), url('assets/modes/${mode}-generic-${name}.webp')`;

  /* Words for each look: Gold Rush and Factory goods, Code Breakers passwords */
  const WORDS = {
    latin: { gold: 'denarii', cash: 'sestertii', bits: 'secrets', pw: ['AQUILA', 'GLADIUS', 'FORUM', 'LEGIO', 'VESTA', 'TOGA', 'JUPITER', 'ROMULUS'] },
    french: { gold: 'louis d’or', cash: 'euros', bits: 'secrets', pw: ['CROISSANT', 'BAGUETTE', 'FROMAGE', 'MACARON', 'TOUR EIFFEL', 'CHÂTEAU', 'LOUVRE', 'CRÊPE'] },
    castle: { gold: 'gold crowns', cash: 'pennies', bits: 'secrets', pw: ['DRAGON', 'KNIGHT', 'FALCON', 'TOWER', 'SHIELD', 'LANCE', 'CROWN', 'MOAT'] },
    generic: { gold: 'gold', cash: 'credits', bits: 'bits', pw: ['NEUTRON', 'PIXEL', 'QUASAR', 'ORBIT', 'CIRCUIT', 'MATRIX', 'VECTOR', 'PRISM'] }
  };
  M.words = subject => WORDS[M.theme(subject)];

  /* Factory machines for each look: name, product, emoji, base value of one product, seconds to make it */
  const MACHINES = {
    latin: [['Potter’s wheel', 'amphora', '🏺', 6, 3], ['Mint', 'denarius', '🪙', 14, 5], ['Mosaic bench', 'mosaic', '🧩', 30, 8], ['Forge', 'gladius', '🗡️', 60, 12]],
    french: [['Bread oven', 'baguette', '🥖', 6, 3], ['Croissant press', 'croissant', '🥐', 14, 5], ['Cheese cellar', 'cheese', '🧀', 30, 8], ['Pâtisserie', 'macaron box', '🧁', 60, 12]],
    castle: [['Fletcher', 'arrow bundle', '🏹', 6, 3], ['Blacksmith', 'sword', '⚔️', 14, 5], ['Armourer', 'shield', '🛡️', 30, 8], ['Mason', 'stone block', '🧱', 60, 12]],
    generic: [['3D printer', 'part', '⚙️', 6, 3], ['Circuit press', 'chip', '💾', 14, 5], ['Robot arm', 'gadget', '🤖', 30, 8], ['Assembly line', 'rover', '🚙', 60, 12]]
  };
  M.machines = subject => MACHINES[M.theme(subject)];
  const SLOTS = 8, MAX_LV = 5;
  // Each extra machine of the same kind adds a quarter to that kind's output (Blooket's class multiplier)
  const kindBonus = (slots, k) => 1 + 0.25 * Math.max(0, slots.filter(x => x && x.k === k).length - 1);
  const rate = (slots, subject) => slots.reduce((n, x) => { if (!x) return n; const m = MACHINES[M.theme(subject)][x.k]; return n + m[3] / m[4] * Math.pow(2, x.lv - 1) * kindBonus(slots, x.k); }, 0);

  const streakMult = s => (s >= 8 ? 3 : s >= 5 ? 2 : s >= 3 ? 1.5 : 1);

  /* ============================== The modes ============================== */
  const MODES = {};

  /* ---------- Tower Climb: right answers add floors, a wrong one knocks the top floor off ---------- */
  MODES.climb = {
    label: 'Tower Climb', blurb: 'Right answers add floors to your tower. Wrong ones knock one off.', unit: 'Floors', fmt: v => nf(v),
    rules: () => `<div class="tiers"><div class="tier"><b>+1</b><span>floor (1–4 in a row)</span></div><div class="tier"><b>+2</b><span>floors (5–7 in a row)</span></div><div class="tier"><b>+3</b><span>floors (8+ in a row)</span></div></div>
      <p class="hint" style="margin:0;max-width:60ch">Each right answer adds floors to the pupil’s tower. A wrong answer knocks the top floor off and pauses him for 2 seconds. The board shows the whole class’s skyline.</p>`,
    right: (p) => { const g = p.streak >= 8 ? 3 : p.streak >= 5 ? 2 : 1; p.score += g; return { gain: g, note: `+${g} floor${g > 1 ? 's' : ''}` }; },
    wrong: (p) => { if (p.score > 0) p.score--; return { note: p.score ? 'The top floor fell off' : '' }; },
    credit: p => { p.score++; return 1; },
    board: (ctx) => {
      const ps = ctx.ranked().slice(0, 16);
      // Drawn top-down: roof, the floors from the highest, then the ground floor. Up to 6 floors show; a label counts the rest.
      const SHOW = 6, kind = i => ['floor-a', 'floor-b', 'floor-c'][i % 3];
      return `<div class="m-skyline">${ps.map(p => {
        const n = p.score, vis = Math.min(n, SHOW), hidden = n - vis;
        const floors = Array.from({ length: vis }, (_, k) => vis - 1 - k).map(i => `<div class="m-floor">${M.img('climb', kind(i), ctx.subject, '🟫')}</div>`).join('');
        return `<div class="m-tower" title="${esc(p.name)}: ${n} floors">
        <div class="m-floors">${n ? `<div class="m-roof">${M.img('climb', 'roof', ctx.subject, '🏁')}</div>` : ''}${hidden ? `<div class="m-more">+${hidden} floors</div>` : ''}${floors}<div class="m-base">${M.img('climb', 'base', ctx.subject, '🏛️')}</div></div><span class="m-tname">${esc(p.name)}</span><b>${n}</b></div>`;
      }).join('')}</div>`;
    },
    ui: { hud: S => ['Floors', nf(S.score)], gainText: r => `+${r.gain} floor${r.gain > 1 ? 's' : ''}` }
  };

  /* ---------- Grand Prix: right answers drive the car round the track ---------- */
  MODES.race = {
    label: 'Grand Prix', blurb: 'Right answers drive your car round the track. First to the flag wins.', unit: 'Distance', fmt: v => (v / 10).toFixed(1).replace(/\.0$/, '') + ' km',
    options: st => `<div class="field"><label for="m-race">Race length</label><select id="m-race">${[10, 15, 20, 30, 40].map(k => `<option value="${k}" ${st.raceKm === k ? 'selected' : ''}>${k} km</option>`).join('')}</select></div>`,
    read: st => { const e = document.getElementById('m-race'); if (e) st.raceKm = +e.value; },
    rules: st => `<p class="hint" style="margin:0;max-width:60ch">Each right answer drives 1 km, or 1.5 km on a streak of 3 and 2 km on a streak of 5. A wrong answer stalls the car for 2 seconds. The board shows every car on the track. Finishers can keep practising; the game ends when everyone has finished or time runs out. Allow roughly one right answer every 10–15 seconds when choosing the length (${st.raceKm || 20} km is about ${Math.round((st.raceKm || 20) * 12 / 60)} minutes).</p>`,
    right: (p, ctx) => {
      const before = p.score, g = p.streak >= 5 ? 20 : p.streak >= 3 ? 15 : 10, target = (ctx.G.settings.raceKm || 20) * 10;
      p.score = Math.min(target, p.score + g);
      if (before < target && p.score >= target) { ctx.G.finishCount = (ctx.G.finishCount || 0) + 1; p.finished = ctx.G.finishCount; ctx.feed(`🏁 ${p.name} crossed the line ${L.ordinal ? L.ordinal(p.finished) : '#' + p.finished}`); }
      return { gain: p.score - before, note: p.finished ? 'You’ve finished! Keep practising.' : '' };
    },
    wrong: () => ({}),
    credit: p => { p.score += 10; return 10; },
    rank: (a, b) => (a.finished || 1e9) - (b.finished || 1e9) || b.score - a.score,
    allDone: ctx => { const ps = Object.values(ctx.G.pupils); return ps.length > 0 && ps.every(p => p.finished); },
    board: (ctx) => {
      const target = (ctx.G.settings.raceKm || 20) * 10, ps = ctx.ranked().slice(0, 24);
      return `<div class="m-track" style="background-image:${M.bg('race', 'track', ctx.subject)}"><div class="m-flag">${M.img('race', 'flag', ctx.subject, '🏁')}</div>
        ${ps.map((p, i) => `<div class="m-lane"><span class="m-lname">${esc(p.name)}</span><div class="m-road"><div class="m-car" style="left:calc(${Math.min(100, 100 * p.score / target)}% - 34px)">${M.img('race', 'car-' + (i % 6), ctx.subject, '🏎️')}</div></div><b>${(p.score / 10).toFixed(1).replace(/\.0$/, '')}</b></div>`).join('')}</div>`;
    },
    ui: { hud: S => ['Distance', (S.score / 10).toFixed(1).replace(/\.0$/, '') + ' km'], gainText: r => `+${(r.gain / 10).toFixed(1).replace(/\.0$/, '')} km` }
  };

  /* ---------- Gold Rush: a right answer opens one of three chests ---------- */
  const CHESTS = [
    { k: 'gold', w: 34 }, { k: 'big', w: 14 }, { k: 'double', w: 7 }, { k: 'boost', w: 12 }, { k: 'empty', w: 14 }, { k: 'leak', w: 8 }, { k: 'steal', w: 11 }
  ];
  MODES.gold = {
    label: 'Gold Rush', blurb: 'Right answers open a treasure chest. Some luck involved.', unit: 'Gold', fmt: v => nf(v),
    options: st => `<label class="tog-row"><input type="checkbox" id="m-steal" ${st.steal !== false ? 'checked' : ''}> Allow stealing <span class="hint">(takes 15% of another pupil’s gold, shown on the board)</span></label>`,
    read: st => { const e = document.getElementById('m-steal'); if (e) st.steal = e.checked; },
    rules: (st, subject) => `<p class="hint" style="margin:0;max-width:60ch">Each right answer lets the pupil open one of three chests: ${esc(M.words(subject).gold)} (more on a streak), a big find, double, +25%, an empty chest, a leaky chest that loses 10%${st.steal !== false ? ', or a steal' : ''}. A wrong answer resets the streak and pauses the pupil for 2 seconds.</p>`,
    right: (p, ctx) => {
      const pool = CHESTS.filter(c => c.k !== 'steal' || (ctx.G.settings.steal !== false && Object.keys(ctx.G.pupils).length > 1));
      p.chests = [0, 1, 2].map(() => pickW(pool).k);
      return { gain: 0, prompt: { kind: 'chest' } };
    },
    wrong: () => ({}),
    credit: p => { const g = 20; p.score += g; return g; },
    act: (p, m, ctx) => {
      if (m.kind === 'chest') {
        if (!p.chests) return null;
        const i = Math.max(0, Math.min(2, m.i | 0)), k = p.chests[i], all = p.chests; p.chests = null;
        const base = Math.round(rnd(10, 30) * streakMult(p.streak)), unit = M.words(ctx.subject).gold;
        let out = { kind: 'chest', got: k, all };
        if (k === 'gold') { p.score += base; out.text = `+${base} ${unit}`; }
        if (k === 'big') { const g = base * 3; p.score += g; out.text = `+${g} ${unit}!`; ctx.feed(`💰 ${p.name} found ${g} ${unit}`); }
        if (k === 'double') { p.score *= 2; out.text = 'Double!'; if (p.score > 200) ctx.feed(`✨ ${p.name} doubled to ${nf(p.score)}`); }
        if (k === 'boost') { const g = Math.max(5, Math.round(p.score * 0.25)); p.score += g; out.text = `+25%: +${g}`; }
        if (k === 'empty') out.text = 'Empty';
        if (k === 'leak') { const g = Math.round(p.score * 0.1); p.score -= g; out.text = `Leaky! −${g}`; }
        if (k === 'steal') {
          const rich = Object.values(ctx.G.pupils).filter(x => x.pid !== p.pid && x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
          if (!rich.length) { p.score += base; out = { kind: 'chest', got: 'gold', all, text: `Nobody to steal from: +${base}` }; }
          else { p.stealFrom = rich.map(x => x.pid); out.text = 'Steal!'; out.targets = rich.map(x => ({ pid: x.pid, name: x.name, v: x.score })); }
        }
        return out;
      }
      if (m.kind === 'steal') {
        if (!p.stealFrom || !p.stealFrom.includes(m.pid)) return null;
        const v = ctx.G.pupils[m.pid]; p.stealFrom = null; if (!v) return null;
        const g = Math.round(v.score * 0.15); v.score -= g; p.score += g;
        ctx.feed(`🦹 ${p.name} stole ${g} from ${v.name}`); ctx.notify(v, `${p.name} stole ${g} ${M.words(ctx.subject).gold} from you!`);
        return { kind: 'stolen', text: `You took ${g} from ${v.name}` };
      }
      return null;
    },
    ui: {
      hud: S => ['Gold', nf(S.score)],
      prompt: (r, S) => `<div class="m-prompt"><h3>Pick a chest</h3><div class="m-chests">${[0, 1, 2].map(i => `<button class="m-chest" data-act="mact" data-kind="chest" data-i="${i}">${M.img('gold', 'chest', S.subject, '🧰')}<span class="key">${i + 1}</span></button>`).join('')}</div><p class="hint">Click a chest, or press 1–3</p></div>`,
      outcome: (a, S) => a.kind === 'chest' && a.targets
        ? `<div class="m-prompt"><h3>Steal from…</h3><div class="m-targets">${a.targets.map(t => `<button class="btn" data-act="mact" data-kind="steal" data-pid="${esc(t.pid)}">${esc(t.name)} <span class="hint">${nf(t.v)}</span></button>`).join('')}</div></div>`
        : `<div class="m-out">${a.all ? `<div class="m-chests opened">${a.all.map((k, i) => `<div class="m-chest ${i === a.picked ? 'mine' : ''}">${M.img('gold', 'chest-' + k, S.subject, { gold: '🪙', big: '💰', double: '✨', boost: '📈', empty: '🕸️', leak: '💧', steal: '🦹' }[k])}<span>${{ gold: 'Gold', big: 'Big find', double: 'Double', boost: '+25%', empty: 'Empty', leak: 'Leaky', steal: 'Steal' }[k]}</span></div>`).join('')}</div>` : ''}<h3>${esc(a.text || '')}</h3></div>`
    }
  };

  /* ---------- Snowball Fight: streaks earn snowballs that freeze another player for a few seconds ---------- */
  MODES.snow = {
    label: 'Snowball Fight', blurb: 'Streaks earn snowballs. Throw them to freeze other players.', unit: 'Points', fmt: v => nf(v),
    options: st => `<div class="field"><label for="m-freeze">Freeze for</label><select id="m-freeze">${[3, 5, 8].map(s => `<option value="${s}" ${(st.freezeS || 5) === s ? 'selected' : ''}>${s} seconds</option>`).join('')}</select></div>
      <div class="field"><label for="m-safe">Safe after a hit</label><select id="m-safe">${[10, 20, 30].map(s => `<option value="${s}" ${(st.safeS || 20) === s ? 'selected' : ''}>${s} seconds</option>`).join('')}</select></div>`,
    read: st => { const a = document.getElementById('m-freeze'), b = document.getElementById('m-safe'); if (a) st.freezeS = +a.value; if (b) st.safeS = +b.value; },
    rules: st => `<div class="tiers">${L.TIERS.map(t => `<div class="tier"><b>×${t.m}</b><span>${t.label}</span></div>`).join('')}</div>
      <p class="hint" style="margin:0;max-width:60ch">Scored like Classic. Every 3 right in a row earns a snowball (up to 3 at once). A pupil can throw one at anyone in the game, freezing them for ${st.freezeS || 5} seconds. After being hit, a pupil is safe for ${st.safeS || 20} seconds. Throws show on the board, and you can stop throwing at any moment with the ❄ button.</p>`,
    init: (G) => { G.snowOn = true; },
    right: (p, ctx) => {
      const g = Math.round(L.BASE * L.multFor(p.streak)); p.score += g;
      if (p.streak % 3 === 0 && (p.balls || 0) < 3) { p.balls = (p.balls || 0) + 1; return { gain: g, note: '❄ You earned a snowball!' }; }
      return { gain: g };
    },
    wrong: () => ({}),
    credit: p => { p.score += L.BASE; return L.BASE; },
    blocked: p => (p.frozenUntil || 0) > Date.now(),
    act: (p, m, ctx) => {
      if (m.kind !== 'throw' || !(p.balls > 0) || !ctx.G.snowOn) return null;
      const v = ctx.G.pupils[m.pid]; const now = Date.now();
      if (!v || v.pid === p.pid || (v.frozenUntil || 0) > now || (v.safeUntil || 0) > now) return { kind: 'throw', text: 'They can’t be hit right now. Pick someone else.' };
      p.balls--; v.frozenUntil = now + (ctx.G.settings.freezeS || 5) * 1000; v.safeUntil = v.frozenUntil + (ctx.G.settings.safeS || 20) * 1000;
      ctx.feed(`❄ ${p.name} froze ${v.name}`); ctx.notify(v, `${p.name} hit you with a snowball!`, true);
      return { kind: 'throw', text: `Splat! ${v.name} is frozen.` };
    },
    pupil: (p, ctx) => {
      const now = Date.now();
      return { balls: p.balls || 0, frozenIn: Math.max(0, (p.frozenUntil || 0) - now), on: !!ctx.G.snowOn,
        targets: ctx.G.snowOn && p.balls ? Object.values(ctx.G.pupils).filter(x => x.pid !== p.pid).map(x => ({ pid: x.pid, name: x.name, ok: !((x.frozenUntil || 0) > now || (x.safeUntil || 0) > now) })) : [] };
    },
    hostBar: G => `<button class="btn ${G.snowOn ? '' : 'primary'}" data-act="snow-toggle" title="Stop or allow snowball throwing">${G.snowOn ? '❄ Stop throwing' : '❄ Allow throwing'}</button>`,
    ui: {
      hud: S => ['Points', nf(S.score)],
      panel: S => S.ms && (S.ms.balls || !S.ms.on) ? `<div class="m-panel snow">${!S.ms.on ? '<span class="hint">Your teacher has paused snowball throwing.</span>' : `${M.img('snow', 'snowball', S.subject, '❄️', 'small')}<b>${S.ms.balls}</b><span>Throw at:</span>${S.ms.targets.map(t => `<button class="btn small" data-act="mact" data-kind="throw" data-pid="${esc(t.pid)}" ${t.ok ? '' : 'disabled'}>${esc(t.name)}</button>`).join('')}`}</div>` : '',
      blocked: S => S.ms && S.ms.frozenUntil > Date.now() ? `<div class="stage center m-frozen">${M.img('snow', 'frozen', S.subject, '🥶', 'big')}<h1>Frozen!</h1><p>Thawing in <b id="m-thaw">${Math.ceil((S.ms.frozenUntil - Date.now()) / 1000)}</b></p></div>` : ''
    }
  };

  /* ---------- Factory: right answers earn builds; machines make goods worth cash every few seconds ---------- */
  MODES.factory = {
    label: 'Factory', blurb: 'Right answers build machines. Machines make goods that earn cash.', unit: 'Cash', fmt: v => '£' + nf(v),
    rules: (st, subject) => `<div class="m-machines">${M.machines(subject).map((m, k) => `<div class="tier">${M.img('factory', 'machine-' + k, subject, m[2], 'small')}<b>${esc(m[0])}</b><span>${esc(m[1])} · £${m[3]} every ${m[4]} s</span></div>`).join('')}</div>
      <p class="hint" style="margin:0;max-width:62ch">Each right answer earns a build and £10 times the streak multiplier. A build places a machine in one of 8 bays, or upgrades one (up to level 5, each level doubling its output). Every extra machine of the same kind adds 25% to that kind’s output. A wrong answer jams every machine for 5 seconds as well as the usual 2-second pause. The pupil with the most cash at the end wins.</p>`,
    init: () => {},
    right: (p) => { p.slots = p.slots || Array(SLOTS).fill(null); const g = Math.round(10 * L.multFor(p.streak)); p.score += g; p.builds = (p.builds || 0) + 1; return { gain: g, note: '+1 build' }; },
    wrong: (p) => { p.jamUntil = Date.now() + 5000; return { note: 'Your machines jammed for 5 seconds' }; },
    credit: p => { p.builds = (p.builds || 0) + 1; return 0; },
    act: (p, m, ctx) => {
      p.slots = p.slots || Array(SLOTS).fill(null);
      if (m.kind !== 'build' || !(p.builds > 0)) return null;
      const i = m.i | 0, k = m.k | 0; if (i < 0 || i >= SLOTS || k < 0 || k > 3) return null;
      const s = p.slots[i];
      if (s) { if (s.lv >= MAX_LV) return { kind: 'build', text: 'That machine is at its top level.' }; s.lv++; }
      else p.slots[i] = { k, lv: 1 };
      p.builds--;
      const mm = M.machines(ctx.subject)[p.slots[i].k];
      return { kind: 'build', text: s ? `${mm[0]} up to level ${p.slots[i].lv}` : `${mm[0]} built` };
    },
    tick: (ctx, dt) => {
      const now = Date.now();
      Object.values(ctx.G.pupils).forEach(p => {
        if (!p.slots || (p.jamUntil || 0) > now) return;
        const r = rate(p.slots, ctx.subject); if (!r) return;
        p.cashFrac = (p.cashFrac || 0) + r * dt; const whole = Math.floor(p.cashFrac); p.cashFrac -= whole; p.score += whole; p.made = (p.made || 0) + whole;
      });
    },
    pupil: (p, ctx) => ({ slots: p.slots || Array(SLOTS).fill(null), builds: p.builds || 0, rate: Math.round(rate(p.slots || [], ctx.subject) * 10) / 10, jamIn: Math.max(0, (p.jamUntil || 0) - Date.now()) }),
    board: ctx => {
      const ps = ctx.ranked().slice(0, 8);
      return `<div class="m-factory-board">${ps.map(p => `<div class="m-fac"><b>${esc(p.name)}</b><div class="m-bays">${(p.slots || []).map(s => s ? `<span class="m-bay lv${s.lv}">${M.img('factory', 'machine-' + s.k, ctx.subject, M.machines(ctx.subject)[s.k][2], 'tiny')}</span>` : '<span class="m-bay empty"></span>').join('')}</div><span class="hint">£${nf(rate(p.slots || [], ctx.subject))}/s</span></div>`).join('')}</div>`;
    },
    ui: {
      hud: S => ['Cash', '£' + nf(S.score)],
      panel: S => {
        if (!S.ms) return '';
        const ms = M.machines(S.subject), sel = S.mSel;
        return `<div class="m-panel factory"><div class="m-fhead"><b>${S.ms.builds} build${S.ms.builds === 1 ? '' : 's'}</b><span>£${nf(S.ms.rate)} a second${S.ms.jamIn > 0 ? ' · <b class="bad">jammed</b>' : ''}</span></div>
          <div class="m-floor-bays" style="background-image:${M.bg('factory', 'floor', S.subject)}">${S.ms.slots.map((s, i) => `<button class="m-bay ${s ? 'lv' + s.lv : 'empty'} ${S.ms.builds ? 'can' : ''}" data-act="mbay" data-i="${i}" ${S.ms.builds ? '' : 'disabled'} title="${s ? `${esc(ms[s.k][0])}, level ${s.lv}${s.lv < MAX_LV ? ': tap to upgrade' : ''}` : 'Empty bay: tap to build'}">${s ? `${M.img('factory', 'machine-' + s.k, S.subject, ms[s.k][2])}<i>${s.lv}</i>` : '+'}</button>`).join('')}</div>
          ${sel != null && !S.ms.slots[sel] ? `<div class="m-pickm">${ms.map((m, k) => `<button class="btn small" data-act="mact" data-kind="build" data-i="${sel}" data-k="${k}">${M.img('factory', 'machine-' + k, S.subject, m[2], 'tiny')} ${esc(m[0])}<span class="hint">£${m[3]}/${m[4]}s</span></button>`).join('')}</div>` : ''}</div>`;
      }
    }
  };

  /* ---------- Code Breakers: right answers open data packets; a hack guesses another pupil's password ---------- */
  const PACKETS = [{ k: 'bits', w: 40 }, { k: 'mult', w: 14 }, { k: 'mult2', w: 5 }, { k: 'none', w: 14 }, { k: 'hack', w: 27 }];
  MODES.crypto = {
    label: 'Code Breakers', blurb: 'Crack passwords to steal secrets. Guard your own.', unit: 'Secrets', fmt: v => nf(v),
    options: st => `<label class="tog-row"><input type="checkbox" id="m-hack" ${st.hackOn !== false ? 'checked' : ''}> Allow hacking</label>
      <div class="field"><label for="m-hackpct">A hack takes</label><select id="m-hackpct">${[10, 20, 30].map(n => `<option value="${n}" ${(st.hackPct || 20) === n ? 'selected' : ''}>${n}%</option>`).join('')}</select></div>`,
    read: st => { const a = document.getElementById('m-hack'), b = document.getElementById('m-hackpct'); if (a) st.hackOn = a.checked; if (b) st.hackPct = +b.value; },
    rules: (st, subject) => `<p class="hint" style="margin:0;max-width:62ch">Before the first question, each pupil picks a password. Each right answer opens one of three data packets: ${esc(M.words(subject).bits)}, a ×1.25 or ×1.5 boost, nothing${st.hackOn !== false ? `, or a hack. A hack shows another pupil and three passwords: guess his and you take ${st.hackPct || 20}% of his ${esc(M.words(subject).bits)}. A wrong guess crosses that password off for next time. A pupil who is hacked must answer one question right to reboot before he earns again` : ''}.</p>`,
    right: (p, ctx) => {
      if (p.rebooting) { p.rebooting = false; return { gain: 0, note: 'System rebooted. You’re back in.' }; }
      const pool = PACKETS.filter(x => x.k !== 'hack' || (ctx.G.settings.hackOn !== false && Object.values(ctx.G.pupils).some(o => o.pid !== p.pid && o.pw)));
      p.packets = [0, 1, 2].map(() => pickW(pool).k);
      return { gain: 0, prompt: { kind: 'packet' } };
    },
    wrong: () => ({}),
    credit: p => { p.score += 20; return 20; },
    act: (p, m, ctx) => {
      const W = M.words(ctx.subject);
      if (m.kind === 'password') { if (!p.pw && W.pw.includes(m.pw)) p.pw = m.pw; return { kind: 'password', text: `Your password is ${p.pw}` }; }
      if (m.kind === 'packet') {
        if (!p.packets) return null;
        const i = Math.max(0, Math.min(2, m.i | 0)), k = p.packets[i], all = p.packets; p.packets = null;
        const base = Math.round(rnd(10, 30) * streakMult(p.streak)), out = { kind: 'packet', got: k, all, picked: i };
        if (k === 'bits') { p.score += base; out.text = `+${base} ${W.bits}`; }
        if (k === 'mult') { const g = Math.max(5, Math.round(p.score * 0.25)); p.score += g; out.text = `×1.25: +${g}`; }
        if (k === 'mult2') { const g = Math.max(10, Math.round(p.score * 0.5)); p.score += g; out.text = `×1.5: +${g}`; ctx.feed(`⚡ ${p.name} boosted to ${nf(p.score)}`); }
        if (k === 'none') out.text = 'An empty packet';
        if (k === 'hack') {
          const others = Object.values(ctx.G.pupils).filter(o => o.pid !== p.pid && o.pw);
          const t = others.sort((a, b) => b.score - a.score)[Math.floor(Math.random() * Math.min(3, others.length))];
          if (!t) { p.score += base; out.text = `+${base} ${W.bits}`; out.got = 'bits'; return out; }
          p.crossed = p.crossed || {}; const no = p.crossed[t.pid] || [];
          const decoys = L.shuffle(W.pw.filter(w => w !== t.pw && !no.includes(w))).slice(0, 2);
          p.hack = { pid: t.pid, opts: L.shuffle([t.pw, ...decoys]) };
          out.text = 'Hack!'; out.hack = { name: t.name, v: t.score, opts: p.hack.opts };
        }
        return out;
      }
      if (m.kind === 'guess') {
        const h = p.hack; if (!h) return null; p.hack = null;
        const t = ctx.G.pupils[h.pid]; if (!t) return null;
        if (m.pw === t.pw) {
          const g = Math.round(t.score * (ctx.G.settings.hackPct || 20) / 100); t.score -= g; p.score += g; t.rebooting = true;
          ctx.feed(`💻 ${p.name} hacked ${t.name} for ${g}`); ctx.notify(t, `${p.name} cracked your password and took ${g}! Answer a question right to reboot.`, true);
          return { kind: 'guess', ok: true, text: `Cracked! You took ${g} from ${t.name}` };
        }
        p.crossed = p.crossed || {}; (p.crossed[t.pid] = p.crossed[t.pid] || []).push(m.pw);
        return { kind: 'guess', ok: false, text: `Wrong password. ${m.pw} is crossed off for ${t.name}.` };
      }
      return null;
    },
    pupil: (p, ctx) => ({ pw: p.pw || null, pwOpts: p.pw ? null : M.words(ctx.subject).pw.slice(0, 6), rebooting: !!p.rebooting }),
    ui: {
      hud: S => ['Secrets', nf(S.score)],
      before: S => S.ms && !S.ms.pw ? `<div class="stage center m-pw"><span class="qlabel">Before you start</span><h1>Choose your password</h1><p class="hint">Other pupils will try to guess it. Keep it secret.</p>
        <div class="m-targets">${S.ms.pwOpts.map(w => `<button class="btn" data-act="mact" data-kind="password" data-pw="${esc(w)}">${esc(w)}</button>`).join('')}</div></div>` : '',
      banner: S => S.ms && S.ms.rebooting ? `<div class="review-banner bad">💻 You were hacked. Answer this question right to reboot.</div>` : S.ms && S.ms.pw ? `<div class="m-pwline">🔒 Your password: <b>${esc(S.ms.pw)}</b></div>` : '',
      prompt: (r, S) => `<div class="m-prompt"><h3>Pick a data packet</h3><div class="m-chests">${[0, 1, 2].map(i => `<button class="m-chest" data-act="mact" data-kind="packet" data-i="${i}">${M.img('crypto', 'packet', S.subject, '💾')}<span class="key">${i + 1}</span></button>`).join('')}</div><p class="hint">Click a packet, or press 1–3</p></div>`,
      outcome: (a, S) => a.hack
        ? `<div class="m-prompt"><h3>Hack ${esc(a.hack.name)}</h3><p class="hint">Which is ${esc(a.hack.name)}’s password?</p><div class="m-targets">${a.hack.opts.map(w => `<button class="btn" data-act="mact" data-kind="guess" data-pw="${esc(w)}">${esc(w)}</button>`).join('')}</div></div>`
        : `<div class="m-out">${a.all ? `<div class="m-chests opened">${a.all.map((k, i) => `<div class="m-chest ${i === a.picked ? 'mine' : ''}">${M.img('crypto', 'packet-' + k, S.subject, { bits: '🔐', mult: '⚡', mult2: '⚡⚡', none: '🕳️', hack: '💻' }[k])}<span>${{ bits: 'Secrets', mult: '×1.25', mult2: '×1.5', none: 'Empty', hack: 'Hack' }[k]}</span></div>`).join('')}</div>` : ''}<h3 class="${a.ok === false ? 'bad' : ''}">${esc(a.text || '')}</h3></div>`
    }
  };

  /* Whack-a-Mole live is Classic scoring with the moles game on each pupil's screen (games.js): no entry needed here */
  M.MODES = MODES;
  M.SLOTS = SLOTS;
  window.MODES = MODES;
  window.LMODES = M;
})();

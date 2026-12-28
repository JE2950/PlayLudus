/* The teacher's phone as the card scanner for a card quiz. Opened from the QR code on the board:
   scan.html?c=<code>&s=<secret>. It sends each steady card reading to the board and shows what the board has logged.
   No names come to the phone: cards are numbers here. */
(function () {
  const app = document.getElementById('app');
  const q = new URLSearchParams(location.search);
  const code = (q.get('c') || '').replace(/[^0-9]/g, ''), secret = (q.get('s') || '').replace(/[^a-z0-9]/g, '');
  const S = { phase: 'connecting', qn: 0, total: 0, logged: new Set(), expect: 0, connected: false, zoom: 1 };
  let lock = null;
  let ch = null, cam = null, pending = {}, flushT = null;

  const gate = (h, p, btn) => { app.innerHTML = `<div class="gate"><div><h1>${h}</h1><p>${p}</p>${btn || ''}</div></div>`; };
  if (!code || !secret) return gate('Open this from the board', 'On the card quiz board, scan the code with this iPad’s or phone’s camera.');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return gate('This browser can’t use the camera', 'Open the link in Safari on an iPhone or iPad, or Chrome on Android.');

  const sb = window.supabase.createClient(window.APP.supabaseUrl, window.APP.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 20 } } });
  const send = (ev, payload) => ch && ch.send({ type: 'broadcast', event: ev, payload }).catch(() => {});

  function connect() {
    ch = sb.channel(`lmc-${code}-${secret}`, { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'st' }, ({ payload }) => {
      const p = payload || {};
      S.connected = true; S.phase = p.phase; S.qn = p.qn || 0; S.total = p.total || 0; S.expect = p.expect || 0;
      S.logged = new Set(p.logged || []);
      if ((p.phase === 'open' || p.phase === 'check') && p.fresh && cam) cam.reset();
      bar();
    });
    ch.subscribe(status => {
      if (status === 'SUBSCRIBED') { send('hello', {}); bar(); }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { S.connected = false; bar(); }
    });
  }

  // Readings go to the board in small batches
  function onRead(card, letter) {
    pending[card] = letter;
    if (!flushT) flushT = setTimeout(() => { send('seen', { cards: pending }); pending = {}; flushT = null; }, 250);
    if (navigator.vibrate && !S.logged.has(card)) navigator.vibrate(15);
  }

  function bar() {
    const b = document.getElementById('bar'), m = document.getElementById('msg');
    if (!b) return;
    const status = !S.connected ? 'Connecting to the board…' : S.phase === 'check' ? 'Scanner check' : S.phase === 'open' ? `Question ${S.qn} of ${S.total}` : S.phase === 'reveal' ? 'Answer shown' : S.phase === 'ended' ? 'Quiz finished' : 'Waiting for the first question';
    b.innerHTML = `<b><span class="dot ${S.connected ? 'on' : ''}"></span>${status}</b><span>${S.phase === 'open' || S.phase === 'check' ? `${S.logged.size}${S.expect && S.phase === 'open' ? ' of ' + S.expect : ''} read` : ''}</span>`;
    m.textContent = !S.connected ? 'Keep this page open' : S.phase === 'check' ? 'Hold up cards: the board shows each one it reads' : S.phase === 'open' ? 'Pan slowly across the room' : S.phase === 'ended' ? 'You can close this page' : 'Scanning starts with the next question';
    const zb = document.getElementById('zoom');
    if (zb) zb.innerHTML = [1, 2, 3].map(z => `<button class="${S.zoom === z ? 'on' : ''}" data-z="${z}" aria-pressed="${S.zoom === z}">${z}×</button>`).join('');
  }

  async function start() {
    app.innerHTML = `<div id="wrap"><video muted playsinline></video><canvas></canvas><div class="bar" id="bar"></div><div class="zoom" id="zoom" aria-label="Zoom"></div><div class="big" id="msg"></div></div>`;
    app.querySelector('#zoom').addEventListener('click', e => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      S.zoom = +b.dataset.z; app.querySelector('video').style.transform = `scale(${S.zoom})`; bar();
    });
    awake();
    bar();
    try {
      cam = await CARDSCAN.start({ video: app.querySelector('video'), overlay: app.querySelector('canvas'), facing: 'environment',
        zoom: () => S.zoom, onRead: (c, l) => { if (S.phase === 'open' || S.phase === 'check') onRead(c, l); }, done: c => S.logged.has(c) });
    } catch (e) {
      return gate('Allow the camera', 'The scanner needs the camera. Allow it in the browser’s settings for this site, then try again.', '<button onclick="location.reload()">Try again</button>');
    }
    connect();
  }

  // Cameras start from a tap on iPhones
  gate('Card scanner', 'Point this camera at the class when the board says Cards up. Names stay on the board; this device only sees card numbers.', '<button id="go">Start the camera</button>');
  document.getElementById('go').onclick = start;
  // Keep the iPad or phone from locking while it scans (Safari on iPadOS 16.4 and later, Chrome)
  async function awake() { try { if ('wakeLock' in navigator && !document.hidden) lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed here: the screen may dim */ } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (ch) send('hello', {}); if (cam) awake(); } });
})();

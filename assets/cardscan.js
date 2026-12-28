/* Card quiz scanning: reads Ludus answer cards (ArUco 4x4 markers, ids 0–39 = cards 1–40) from a camera.
   A card's answer is the letter printed on the edge held at the top: A top, B right, C bottom, D left.
   A reading only counts once the same card shows the same letter in two frames in a row. */
(function () {
  const CS = {};
  CS.MAX = 40;
  CS.LETTERS = ['A', 'B', 'C', 'D'];

  // Which printed edge is at the top, from the direction of the marker's own top edge in the picture
  CS.letterOf = corners => {
    const dx = corners[1].x - corners[0].x, dy = corners[1].y - corners[0].y;
    const a = Math.atan2(dy, dx) * 180 / Math.PI;          // 0 = pointing right (card upright)
    if (a > -45 && a <= 45) return 'A';                     // upright
    if (a > -135 && a <= -45) return 'B';                   // turned so the right edge is at the top
    if (a > 45 && a <= 135) return 'D';                     // turned so the left edge is at the top
    return 'C';                                             // upside down
  };

  let detector = null;
  const det = () => detector || (detector = new AR.Detector({ dictionaryName: 'ARUCO_4X4_1000', maxHammingDistance: 1 }));

  // Find every card in one frame of image data: [{ card, letter, corners }]
  CS.read = img => det().detect(img).filter(m => m.id < CS.MAX).map(m => ({ card: m.id + 1, letter: CS.letterOf(m.corners), corners: m.corners }));

  /* Run a camera into a video element and report steady readings.
     opts: { video, overlay (canvas, optional), facing: 'environment'|'user', onRead(card, letter), onFrame(found), done(card) → true to draw it as logged } */
  CS.start = async opts => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: opts.facing || 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } } });
    const v = opts.video; v.srcObject = stream; v.setAttribute('playsinline', ''); v.muted = true; await v.play();
    const work = document.createElement('canvas'), wx = work.getContext('2d', { willReadFrequently: true });
    const last = {}; let stopped = false, raf = 0, busy = false, crop = { sx: 0, sy: 0, k: 1, z: 1 };
    const tick = () => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      if (busy || !v.videoWidth) return;
      busy = true;
      try {
        // Zoom crops the middle of the camera's full picture, so a 4K camera gains real detail at the back of the room.
        // The crop is read at up to 2560 wide: a few frames a second on an iPad or phone.
        const z = Math.max(1, (opts.zoom && opts.zoom()) || 1), sw = v.videoWidth / z, sh = v.videoHeight / z, sx = (v.videoWidth - sw) / 2, sy = (v.videoHeight - sh) / 2;
        const W = Math.round(Math.min(sw, 2560)), H = Math.round(sh * W / sw);
        if (work.width !== W || work.height !== H) { work.width = W; work.height = H; }
        wx.drawImage(v, sx, sy, sw, sh, 0, 0, W, H);
        crop = { sx, sy, k: sw / W, z };
        const found = CS.read(wx.getImageData(0, 0, W, H));
        found.forEach(f => {
          const prev = last[f.card];
          if (prev && prev.letter === f.letter) { if (!prev.sent) { prev.sent = true; opts.onRead && opts.onRead(f.card, f.letter); } }
          else last[f.card] = { letter: f.letter, sent: false };
        });
        if (opts.overlay) draw(opts.overlay, v, crop, found, opts.done);
        opts.onFrame && opts.onFrame(found);
      } catch (e) { /* a bad frame: try the next one */ }
      busy = false;
    };
    tick();
    return { stop() { stopped = true; cancelAnimationFrame(raf); stream.getTracks().forEach(t => t.stop()); v.srcObject = null; }, reset() { Object.keys(last).forEach(k => delete last[k]); } };
  };

  // Outline each card found, with its number and letter, over the video
  function draw(cv, v, crop, found, done) {
    const r = cv.getBoundingClientRect();
    if (cv.width !== Math.round(r.width) || cv.height !== Math.round(r.height)) { cv.width = Math.round(r.width); cv.height = Math.round(r.height); }
    const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height);
    // The video shows the whole frame with object-fit: cover, scaled up by the zoom about the middle
    const VW = v.videoWidth, VH = v.videoHeight, cs = Math.max(cv.width / VW, cv.height / VH) * crop.z;
    const map = p => ({ x: cv.width / 2 + (crop.sx + p.x * crop.k - VW / 2) * cs, y: cv.height / 2 + (crop.sy + p.y * crop.k - VH / 2) * cs });
    found.forEach(f => {
      const ok = done && done(f.card);
      x.lineWidth = 4; x.strokeStyle = ok ? '#34c759' : '#ffcc00'; x.fillStyle = ok ? 'rgba(52,199,89,.25)' : 'rgba(255,204,0,.2)';
      const pts = f.corners.map(map);
      x.beginPath(); pts.forEach((c, i) => (i ? x.lineTo : x.moveTo).call(x, c.x, c.y)); x.closePath(); x.fill(); x.stroke();
      const cx = pts.reduce((n, c) => n + c.x, 0) / 4, cy = pts.reduce((n, c) => n + c.y, 0) / 4;
      x.font = '700 18px -apple-system, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const label = `${f.card} · ${f.letter}`, w = x.measureText(label).width + 16;
      x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(cx - w / 2, cy - 14, w, 28);
      x.fillStyle = '#fff'; x.fillText(label, cx, cy);
    });
  }

  // The printable card: the marker, the four letters on their edges and the card number
  CS.cardSVG = (n) => {
    const d = new AR.Dictionary('ARUCO_4X4_1000'), code = d.codeList[n - 1];
    const cell = 20, size = 6 * cell, pad = 22, W = size + pad * 2;   // the white edge is just over one square: enough for the camera, and the marker stays big
    let bits = '';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (code[y * 4 + x] === '1') bits += `<rect x="${pad + (x + 1) * cell}" y="${pad + (y + 1) * cell}" width="${cell}" height="${cell}" fill="#fff"/>`;
    const L = (t, x, y, rot) => `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y})" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#888">${t}</text>`;
    const mid = W / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" class="card-svg"><rect width="${W}" height="${W}" fill="#fff"/>`
      + `<rect x="${pad}" y="${pad}" width="${size}" height="${size}" fill="#000"/>${bits}`
      + L('A', mid, pad / 2, 0) + L('B', W - pad / 2, mid, 90) + L('C', mid, W - pad / 2, 180) + L('D', pad / 2, mid, -90)
      + `<text x="${pad / 2}" y="${pad / 2}" font-size="9" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#bbb">${n}</text></svg>`;
  };

  window.CARDSCAN = CS;
})();

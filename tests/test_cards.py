"""Card quiz: the scanner reads every card's number and the letter at the top, many cards in one frame."""
import json

READ_SCRIPT = """async ([size, n, blur]) => {
  const W = 1920, H = 1080, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'); x.fillStyle = '#8a7f72'; x.fillRect(0, 0, W, H);
  const want = {};
  const cols = Math.floor(W / (size * 1.6));
  for (let i = 0; i < n; i++) {
    const card = i + 1, letter = 'ABCD'[(i * 7) % 4];
    want[card] = letter;
    const img = new Image(); img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(CARDSCAN.cardSVG(card));
    await img.decode();
    const cx = (i % cols + .6) * size * 1.6, cy = (Math.floor(i / cols) + .6) * size * 1.6;
    // Turning the card so B (its right edge) is at the top is a quarter turn anticlockwise
    const turn = { A: 0, B: -90, C: 180, D: 90 }[letter] + ((i * 13) % 17 - 8);   // plus a slight tilt
    x.save(); x.translate(cx, cy); x.rotate(turn * Math.PI / 180); x.transform(1, 0, ((i % 5) - 2) * .06, 1, 0, 0);
    if (blur) x.filter = `blur(${blur}px)`;
    x.drawImage(img, -size / 2, -size / 2, size, size); x.restore();
  }
  const got = {}; CARDSCAN.read(x.getImageData(0, 0, W, H)).forEach(f => (got[f.card] = f.letter));
  return { want, got };
}"""

def check(page, size, n, blur=0):
    r = page.evaluate(READ_SCRIPT, [size, n, blur])
    want, got = r['want'], r['got']
    wrong = {k: (want[k], got[k]) for k in got if k in want and got[k] != want[k]}
    extra = [k for k in got if k not in want]
    return len([k for k in want if got.get(k) == want[k]]), wrong, extra

def test_letters_and_numbers_read_en_masse(site):
    s = site()
    p = s.page('/cards.html', wait=1500)
    assert 'Cards to print' in p.inner_text('body')
    # 32 cards at about 110 px across: everyone found, every letter right
    ok, wrong, extra = check(p, 110, 32)
    assert ok == 32 and not wrong and not extra, (ok, wrong, extra)
    # Small and slightly blurred, like the back of a room: never a wrong letter or a card that isn't there
    ok, wrong, extra = check(p, 60, 40, blur=0.8)
    assert not wrong and not extra, (wrong, extra)
    assert ok >= 34, ok


def test_board_phone_answers_scores_and_results(site):
    s = site()
    b = s.page('/cards.html?set=s1', width=1280, wait=2500)
    assert 'Pair the iPad' in b.inner_text('body')
    code, secret = b.evaluate('[CQ.G.code, CQ.G.secret]')
    # The phone: stand in for the camera and hand its readings to the page
    ph = s.page(f'/scan.html?c={code}&s={secret}', width=390, height=844, wait=1200)
    ph.evaluate("""() => { CARDSCAN.start = async o => { window.__read = o.onRead; return { stop(){}, reset(){} }; }; }""")
    ph.click('#go'); ph.wait_for_timeout(1500)
    assert 'Scanner connected' in b.inner_text('body')
    n = b.evaluate('CQ.G.all.length')
    b.select_option('#cq-count', str(n)); b.select_option('#cq-time', '0')
    b.click('[data-act=start]'); b.wait_for_timeout(800)
    assert f'question 1 of {n}' in b.inner_text('body').lower()
    assert f'Question 1 of {n}' in ph.inner_text('#bar')
    for qi in range(n):
        right = b.evaluate('"ABCD"[CQ.G.order.indexOf(CQ.G.q.correct)]')
        wrong = 'B' if right == 'A' else 'A'
        # Card 1 always right, card 2 always wrong, card 3 changes its mind to the right answer
        ph.evaluate(f"""() => {{ __read(1, '{right}'); __read(2, '{wrong}'); __read(3, '{wrong}'); setTimeout(() => __read(3, '{right}'), 400); }}""")
        b.wait_for_timeout(1400)
        assert '3 in' in b.inner_text('.cq-status')
        b.keyboard.press('Enter'); b.wait_for_timeout(400)      # show the answer
        tiles = b.inner_text('.cq-tiles')
        assert 'Card 1' in tiles
        b.keyboard.press('Enter'); b.wait_for_timeout(600)      # next
    body = b.inner_text('body')
    assert 'card quiz finished' in body.lower()
    sc = b.evaluate('CQ.G.scores')
    assert sc['2'] == 0 and sc['1'] == sc['3'] and sc['1'] >= 1000 * n, sc
    assert 'Play the ones we got wrong' in body
    assert 'Quiz finished' in ph.inner_text('#bar')

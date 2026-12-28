"""The newer live modes: each one plays end to end with two pupils without errors."""
import pytest
from conftest import join_live, open_game, end_game, ANSWERS


def play(pg, n, right=True):
    for _ in range(n):
        for _ in range(30):
            if pg.query_selector('.m-pw [data-act=mact]'):
                pg.click('.m-pw [data-act=mact] >> nth=0'); pg.wait_for_timeout(500)
            if pg.query_selector('.answers .ans:not([disabled])') or pg.query_selector('#arcade'):
                break
            pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
        if pg.query_selector('#arcade'):
            pg.keyboard.press('1'); pg.wait_for_timeout(1200); continue
        q = pg.inner_text('.qtext').strip(); a = ANSWERS.get(q)
        for b in pg.query_selector_all('.answers .ans:not([disabled])'):
            if a is None or (a in b.inner_text()) == right:
                b.click(); break
        pg.wait_for_timeout(700)
        for _ in range(3):
            c = pg.query_selector('.m-prompt [data-act=mact]:not([disabled])')
            if not c: break
            c.click(); pg.wait_for_timeout(600)
        pg.wait_for_timeout(300)


@pytest.mark.parametrize('mode', ['climb', 'race', 'gold', 'snow', 'factory', 'crypto', 'mole'])
def test_mode_plays(site, mode):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    h.click(f'[data-act=mode][data-mode={mode}]')
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    q = join_live(s, code, 'Alfie')
    h.click('[data-act=start]')
    h.wait_for_timeout(2500)
    play(q, 2)
    play(p, 4)
    if mode == 'factory':
        p.click('.m-bay.can >> nth=0'); p.wait_for_timeout(300)
        p.click('.m-pickm [data-act=mact] >> nth=0'); p.wait_for_timeout(800)
        assert p.query_selector('.m-bay:not(.empty)'), 'A machine should be built'
        h.wait_for_timeout(2500)
    if mode == 'snow':
        play(p, 3)
        btn = p.query_selector('.m-panel.snow [data-act=mact]:not([disabled])')
        if btn:
            btn.click(); q.wait_for_timeout(1200)
    h.wait_for_timeout(800)
    board = h.inner_text('body')
    assert 'Hugo' in board
    end_game(h)


def test_game_tour_only_covers_the_mode_on_screen(site):
    """A Gold Rush tour talks about Gold Rush, not tower defence or the race, and has no Present step."""
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    h.click('[data-act=mode][data-mode=gold]')
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    h.click('[data-act=start]'); h.wait_for_timeout(2000)
    play(p, 2); h.wait_for_timeout(1500)
    assert h.query_selector('[data-act=present]') is not None
    h.click('[data-act=help]'); h.wait_for_timeout(300)
    n = int(h.text_content('.tour-step').split(' of ')[1])
    seen = []
    for _ in range(n):
        seen.append(h.text_content('.tour-card'))
        h.click('[data-tour=next]'); h.wait_for_timeout(120)
    text = ' '.join(seen).lower()
    assert 'gold rush on the board' in text and 'chest' in text
    assert 'present mode' in text and 'full screen for the projector' in text
    for bad in ['tower defence', 'the race', 'only the race']:
        assert bad not in text, bad


@pytest.mark.parametrize('mode', ['gold', 'crypto', 'factory', 'race', 'climb', 'snow', 'mole'])
def test_present_shows_the_mode_full_screen(site, mode):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    h.click(f'[data-act=mode][data-mode={mode}]')
    code = open_game(h)
    p = join_live(s, code, 'Hugo'); q = join_live(s, code, 'Alfie')
    h.click('[data-act=start]'); h.wait_for_timeout(2000)
    play(p, 3); play(q, 1); h.wait_for_timeout(1200)
    h.click('[data-act=present]'); h.wait_for_timeout(1500)
    box = h.query_selector('#mpresent')
    assert box and box.is_visible()
    txt = box.inner_text()
    assert 'Hugo' in txt and 'Alfie' in txt
    h.screenshot(path=f'/tmp/present-{mode}.png')
    h.keyboard.press('Escape'); h.wait_for_timeout(400)
    assert h.query_selector('#mpresent') is None

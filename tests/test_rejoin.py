from conftest import join_live, open_game

def test_new_code_wins_over_last_game_and_refresh_still_rejoins(site):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    assert 'Hugo' in h.inner_text('body')
    url = p.url.split('?')[0]
    # A refresh goes back into the same game
    p.reload(); p.wait_for_timeout(3000)
    assert p.query_selector('#join') is None
    # A QR code for another game opens that game's name box instead
    p.goto(url + '?code=123456'); p.wait_for_timeout(1500)
    assert p.query_selector('#join') is not None
    assert p.input_value('#join input >> nth=0') == '123456'

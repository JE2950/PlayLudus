"""Live class games: the host opens a game, pupils join from other tabs, play, and the results add up."""
from conftest import join_live, open_game, answer, end_game, inserted


def test_class_quiz(site):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    q = join_live(s, code, 'Alfie')
    assert 'Hugo' in h.inner_text('body') and 'Alfie' in h.inner_text('body')
    h.click('[data-act=start]')
    h.wait_for_timeout(3000)
    for _ in range(3):
        answer(p, True)
        answer(q, False)
        h.wait_for_timeout(1500)
    end_game(h)
    txt = h.inner_text('body')
    assert 'Hugo' in txt and 'Alfie' in txt


def tower_game(site, mode, build=None):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    h.click('[data-act=mode][data-mode=tower]')
    h.click(f'[data-act=tower-mode][data-tm={mode}]')
    if build:
        h.click(f'[data-act=tower-build][data-tb={build}]')
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    h.click('[data-act=start]')
    h.wait_for_timeout(3000)
    return s, h, p


def test_tower_each_boys_own_map(site):
    s, h, p = tower_game(site, 'solo')
    for _ in range(4):
        answer(p)
    assert h.query_selector('#siege'), 'The host should show the siege board'
    end_game(h)


def test_tower_class_map_pupils_build(site):
    s, h, p = tower_game(site, 'class', 'pupils')
    for _ in range(5):
        answer(p)
    p.click('[data-b=open]', force=True)
    p.wait_for_timeout(600)
    p.click('[data-b=pad][data-i="3"]')
    p.click('[data-b=type][data-t="3"]')
    p.wait_for_timeout(800)
    assert 'Hugo' in h.inner_text('#siege .td-feed'), 'The class map should log Hugo’s build'
    end_game(h)
    assert 'powered the class' in h.inner_text('body').lower()


def test_revision_homework_from_a_live_game(site):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    h.click('[data-act=start]')
    h.wait_for_timeout(3000)
    missed = {answer(p, False)}
    h.wait_for_timeout(1500)
    answer(p, True)
    h.wait_for_timeout(1500)
    end_game(h)
    h.click('[data-act=revise]')
    h.wait_for_timeout(800)
    rows = inserted(h)
    sets = [r for t, r in rows if t == 'sets']
    asg = [r for t, r in rows if t == 'assignments']
    assert len(sets) == 1 and len(asg) == 1
    assert {q['q'] for q in sets[0]['questions']} == missed
    assert asg[0]['set_id'] == sets[0]['id'] and asg[0]['code'] in h.inner_text('.note-ok')

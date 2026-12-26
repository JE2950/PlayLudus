"""Homework codes: a pupil enters his name, picks a game and plays without errors."""
import pytest

STYLES = ['quiz', 'maze', 'plane', 'mole', 'tower', 'type', 'anagram', 'hangman', 'find', 'pairs']


def start(site, style, hw_set='DB.sets[0]'):
    s = site(seed=f'DB.hw={hw_set};')
    p = s.page('/index.html?a=ABCDE')
    p.fill('#a-first', 'Hugo')
    p.fill('#a-init', 'B')
    p.click('#a-name button.primary')
    p.wait_for_timeout(2500)
    p.click(f'[data-a=style][data-style={style}]')
    p.click('[data-a=go]')
    p.wait_for_timeout(2500)
    return p


@pytest.mark.parametrize('style', STYLES)
def test_every_game_plays(site, style):
    p = start(site, style)
    for i in range(5):
        p.keyboard.press(str(1 + i % 4))
        p.wait_for_timeout(700)
    assert p.query_selector('#app') and p.inner_text('#app').strip(), 'The game should show something'


@pytest.mark.parametrize('hw_set,theme', [('DB.sets[0]', 'latin'), ('DB.sets[1]', 'french'), ('DB.sets[3]', 'castle')])
def test_tower_uses_the_subject_map(site, hw_set, theme):
    p = start(site, 'tower', hw_set)
    p.wait_for_timeout(1500)
    imgs = p.evaluate("[...document.images].map(i => i.src).concat(performance.getEntriesByType('resource').map(r => r.name))")
    assert any(f'td-{theme}-map' in u for u in imgs), f'Expected the {theme} map'
    assert not any('td-' in u and f'td-{theme}' not in u and '/games/p-' not in u for u in imgs), 'Only this subject’s tower art should download'

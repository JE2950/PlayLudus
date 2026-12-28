"""Class lists kept on the teacher's computer: pupils pick their name, review comes first, the game is saved to the file."""
import json, os, tempfile
from conftest import open_game, end_game

NOFS = "window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined;"
CLASS = {'kind': 'ludus-class', 'version': 1, 'name': '7B Latin', 'pupils': [{'id': 'h1', 'name': 'Hugo B'}, {'id': 'a1', 'name': 'Alfie M'}],
         'games': [{'at': 1, 'title': 'Old game', 'players': [{'pupil': 'h1', 'nick': 'Hugo B', 'answers': [['puella|girl', 'boy', False, 1]], 'review': []}]}],
         'questions': {'puella|girl': {'q': 'puella', 'a': 'girl'}}}


def class_file():
    f = tempfile.NamedTemporaryFile('w', suffix='.json', delete=False)
    json.dump(CLASS, f); f.close(); return f.name


def test_pick_name_and_review_first(site):
    s = site(); s.ctx.add_init_script(NOFS)
    h = s.page('/host.html?set=s1', wait=2000)
    code = open_game(h)
    h.set_input_files('#cl-file', class_file())
    h.wait_for_timeout(500)
    assert '7B Latin' in h.inner_text('.cl-box')
    p = s.page('/index.html', width=1000, wait=1200)
    ins = p.query_selector_all('#join input'); ins[0].fill(code); ins[1].fill('Zed Q'); p.click('#join button.primary')
    p.wait_for_timeout(2000)
    assert 'Which one are you' in p.inner_text('body')
    p.click('[data-act=pick-name][data-name="Hugo B"]')
    p.wait_for_timeout(2000)
    assert 'Hugo B' in h.inner_text('body')
    h.click('[data-act=start]')
    h.wait_for_timeout(2500)
    for _ in range(8):
        if p.query_selector('.review-banner'):
            break
        p.keyboard.press('Enter'); p.wait_for_timeout(300)
    assert 'Review 1 of 1' in p.inner_text('.review-banner')
    assert p.inner_text('.qtext').strip() == 'puella'
    with h.expect_download() as dl:
        end_game(h)
    data = json.load(open(dl.value.path()))
    assert len(data['games']) == 2 and data['games'][1]['players'][0]['pupil'] == 'h1'


def test_class_lists_page(site):
    s = site(); s.ctx.add_init_script(NOFS)
    p = s.page('/classlists.html', wait=1500)
    p.set_input_files('#cl-file', class_file())
    p.wait_for_timeout(600)
    assert '7B Latin' in p.inner_text('h1')
    p.click('[data-act=tab][data-tab=pupils]')
    p.click('[data-act=pupil][data-id=h1]')
    p.wait_for_timeout(300)
    assert 'puella' in p.inner_text('body')

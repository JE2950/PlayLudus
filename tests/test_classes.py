"""Classes, the review schedule, explanations and the evidence notes in the tours."""
from conftest import join_live, open_game, answer, end_game

WHY = """const q = DB.sets[0].questions;
q[0].why = 'puella, puellae: a 1st declension noun meaning girl.';
q[0].whys = ['', 'Puer is boy. Puella ends in -a.', 'Queen is regina.', 'Table is mensa.'];
q[0].mis = ['', 'gender', '', ''];
DB.classes.push({id:'c1',owner:'u1',name:'7B Latin',archived:false,review_set_id:null,synced_at:'2026-12-01T00:00:00Z',created_at:'2026-12-01T00:00:00Z'});"""

DUE = WHY + """
const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
DB.class_items.push({class_id:'c1',set_id:'s1',qid:q[0].id,box:1,due_on:d(0),seen:22,right_n:9,wrong:{boy:11,queen:2}},
  {class_id:'c1',set_id:'s1',qid:q[1].id,box:3,due_on:d(5),seen:20,right_n:18,wrong:{law:2}});"""


def test_leitner_boxes(site):
    p = site().page('/index.html')
    r = p.evaluate("""() => { const t = '2027-01-10', N = LB.nextBox;
      return [N(null, 10, 9, t), N(null, 10, 3, t), N({ box: 2, due_on: '2027-01-10' }, 10, 9, t), N({ box: 2, due_on: '2027-01-15' }, 10, 9, t),
              N({ box: 4, due_on: '2027-01-01' }, 10, 6, t), N({ box: 4, due_on: '2027-01-01' }, 10, 2, t), N({ box: 5, due_on: '2027-01-01' }, 10, 10, t)]; }""")
    assert r[0] == {'box': 2, 'due_on': '2027-01-13'}, 'New and mostly right: box 2, back in 3 days'
    assert r[1] == {'box': 1, 'due_on': '2027-01-11'}, 'New and mostly wrong: box 1, back tomorrow'
    assert r[2] == {'box': 3, 'due_on': '2027-01-17'}, 'Right when due: up a box'
    assert r[3] == {'box': 2, 'due_on': '2027-01-15'}, 'Right before it was due: no change'
    assert r[4]['box'] == 3 and r[5]['box'] == 1 and r[6]['box'] == 5


def test_live_game_saves_to_class_and_shows_why(site):
    s = site(seed=WHY)
    h = s.page('/host.html?set=s1', wait=2000)
    h.select_option('#g-class', 'c1')
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    h.click('[data-act=start]')
    h.wait_for_timeout(3000)
    seen_why = False
    for i in range(6):
        q = answer(p, right=False)
        if q == 'puella':
            seen_why = seen_why or bool(p.query_selector('.verdict .why'))
        p.wait_for_timeout(4200)
    end_game(h)
    h.wait_for_timeout(1500)
    assert seen_why, 'A wrong answer to puella should show its explanation'
    assert '7B Latin' in h.inner_text('.note-ok')
    rows = h.evaluate("JSON.parse(localStorage.getItem('mockdb')).class_items")
    assert rows and all(r['class_id'] == 'c1' and r['box'] == 1 for r in rows), 'All wrong: every question in box 1'
    assert not any('Hugo' in str(r) for r in rows), 'No pupil names in class data'


def test_class_page_and_review(site):
    s = site(seed=DUE)
    t = s.page('/teacher.html', wait=2000)
    t.click('[data-act=classes]')
    t.click('[data-act=class][data-id=c1]')
    t.wait_for_timeout(1200)
    assert '1 question due for review' in t.inner_text('.class-due')
    assert 'gender' in t.inner_text('.class-mis') and '×11' in t.inner_text('.class-mis')
    t.click('[data-act=class-review-live]')
    t.wait_for_timeout(2500)
    assert 'host.html' in t.url and 'class=c1' in t.url
    assert t.inner_text('h1') == '7B Latin review'
    db = t.evaluate("JSON.parse(localStorage.getItem('mockdb'))")
    review = [x for x in db['sets'] if x['title'] == '7B Latin review'][0]
    assert review['questions'][0]['src'] == {'s': 's1', 'q': db['sets'][0]['questions'][0]['id']}


def test_editor_explanations_save(site):
    s = site(seed=WHY)
    t = s.page('/teacher.html', wait=2000)
    t.click('.card:has-text("Ma famille") [data-act=edit]')
    t.wait_for_timeout(600)
    t.click('.q-why summary >> nth=0')
    t.fill('.q-why textarea >> nth=0', 'Sœur is sister.')
    t.fill('[data-field=mis][data-i="1"] >> nth=0', 'false friend')
    t.wait_for_timeout(1500)
    q = t.evaluate("JSON.parse(localStorage.getItem('mockdb')).sets[1].questions[0]")
    assert q['why'] == 'Sœur is sister.' and q['mis'][1] == 'false friend'


def test_tours_show_evidence(site):
    t = site().page('/teacher.html', wait=2000)
    t.click('[data-act=help]')
    t.wait_for_timeout(300)
    found = 0
    for _ in range(8):
        box = t.query_selector('.tour-ev:not([hidden])')
        if box:
            found += 1
            assert box.query_selector('a.tour-ref').get_attribute('href').startswith('https://doi.org/')
        t.keyboard.press('ArrowRight')
        t.wait_for_timeout(150)
    assert found >= 3, 'Learning features in the tour should carry a reference'


def test_homework_plays_feed_the_class(site):
    seed = WHY + """
const old = new Date(Date.now() - 5 * 3600e3).toISOString();
DB.assignments.push({id:'a1',code:'ABCDE',title:'CE nouns',mode:'classic',minutes:10,open:true,set_id:'s1',folder_id:null,class_id:'c1',created_at:old});
DB.attempts.push({id:'t1',assignment_id:'a1',set_id:'s1',pupil:'Hugo B',score:0,answered:3,correct:1,best_streak:1,finished:true,started_at:old,updated_at:old,
  log:[{qid:q[0].id,right:false,choice:1},{qid:q[0].id,right:false,choice:1},{qid:q[1].id,right:true}]});"""
    t = site(seed=seed).page('/teacher.html', wait=2000)
    t.click('[data-act=classes]')
    t.click('[data-act=class][data-id=c1]')
    t.wait_for_timeout(1500)
    items = t.evaluate("JSON.parse(localStorage.getItem('mockdb')).class_items")
    puella = [i for i in items if i['wrong'].get('boy')]
    assert len(items) == 2 and puella and puella[0]['wrong']['boy'] == 2 and puella[0]['box'] == 1
    assert 'gender' in t.inner_text('.class-mis')


def test_homework_shows_why(site):
    s = site(seed=WHY)
    p = s.page('/index.html?a=ABCDE')
    p.fill('#a-first', 'Hugo'); p.fill('#a-init', 'B'); p.click('#a-name button.primary'); p.wait_for_timeout(2500)
    p.click('[data-a=style][data-style=quiz]'); p.click('[data-a=go]'); p.wait_for_timeout(1500)
    for _ in range(8):
        if p.inner_text('.qtext').strip() == 'puella':
            break
        p.keyboard.press('1'); p.wait_for_timeout(300)
        btn = p.query_selector('[data-a=next]:not([disabled])')
        p.wait_for_timeout(4500)
        p.click('[data-a=next]')
        p.wait_for_timeout(500)
    for b in p.query_selector_all('.answers .ans'):
        if 'boy' in b.inner_text():
            b.click(); break
    p.wait_for_timeout(500)
    assert 'Puer is boy' in p.inner_text('.verdict')

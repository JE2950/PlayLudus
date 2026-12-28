"""Typed-answer questions: forgiving marking, live typing with challenges, homework and the editor."""
from conftest import join_live, open_game, end_game

TYPED = """const q = DB.sets[0].questions; q[1].typed = true; q[1].answers = ['king', 'a king', 'ruler']; q[1].correct = 0;"""


def test_marking_is_forgiving(site):
    p = site().page('/index.html')
    r = p.evaluate("""() => { const q = { typed: true, accept: ['King', 'ruler'], answers: ['King'], correct: 0 }, n = { accept: ['1000'], answers: ['1000'], correct: 0 }, m = { accept: ['-5'], answers: ['-5'], correct: 0 };
      return [LB.typedRight(' king. ', q), LB.typedRight('the King', q), LB.typedRight('RULER', q), LB.typedRight('queen', q), LB.typedRight('1,000', n), LB.typedRight('1 000', n), LB.typedRight('−5', m), LB.typedRight('rex', q, ['rex'])]; }""")
    assert r == [True, True, True, False, True, True, True, True]


def test_clean_gives_typed_questions_options(site):
    p = site(seed=TYPED).page('/index.html')
    q = p.evaluate("""() => { const qs = LB.cleanQs(JSON.parse(localStorage.getItem('mockdb') || 'null')?.sets?.[0]?.questions || []); return null; }""")
    q = p.evaluate("""() => LB.cleanQs([{ id: 'a', q: 'rex', typed: true, answers: ['king', 'ruler'], correct: 0 }, { id: 'b', q: 'puella', answers: ['girl', 'boy'], correct: 0 }, { id: 'c', q: 'amicus', answers: ['friend', 'enemy'], correct: 0 }])[0]""")
    assert q['accept'] == ['king', 'ruler'] and q['answers'][0] == 'king' and len(q['answers']) == 3


def test_live_typing_and_challenge(site):
    s = site()
    h = s.page('/host.html?set=s1', wait=2000)
    h.click('[data-act=answers][data-a=type]')
    assert h.is_checked('#challenges')
    code = open_game(h)
    p = join_live(s, code, 'Hugo')
    h.click('[data-act=start]')
    h.wait_for_timeout(2500)
    for _ in range(10):
        if p.query_selector('#typed-in:not([disabled])'):
            break
        p.keyboard.press('Enter'); p.wait_for_timeout(300)
    q = p.inner_text('.qtext').strip()
    p.fill('#typed-in', 'zzz wrong')
    p.keyboard.press('Enter')
    p.wait_for_timeout(900)
    assert 'zzz wrong' in p.inner_text('.typed-done')
    p.click('[data-act=challenge]')
    p.wait_for_timeout(700)
    assert 'Sent to your teacher' in p.inner_text('body')
    assert 'zzz wrong' in h.inner_text('.chal-list')
    h.click('[data-act=chal-all]')
    h.wait_for_timeout(700)
    assert 'accepted' in p.inner_text('body')
    acc = h.evaluate("JSON.parse(localStorage.getItem('quizapp.host') || localStorage.getItem(Object.keys(localStorage).find(k => /host/.test(k))) || '{}')")
    end_game(h)


def test_homework_typed_question(site):
    s = site(seed=TYPED + " DB.hw = DB.sets[0];")
    p = s.page('/index.html?a=ABCDE')
    p.fill('#a-first', 'Hugo'); p.fill('#a-init', 'B'); p.click('#a-name button.primary'); p.wait_for_timeout(2500)
    p.click('[data-a=style][data-style=quiz]'); p.click('[data-a=go]'); p.wait_for_timeout(1500)
    for _ in range(12):
        if p.inner_text('.qtext').strip() == 'rēx':
            break
        p.keyboard.press('1'); p.wait_for_timeout(300)
        p.wait_for_timeout(4500); p.click('[data-a=next]'); p.wait_for_timeout(400)
    assert p.query_selector('#typed-in'), 'A typed question shows a box to write in'
    p.fill('#typed-in', 'Ruler'); p.keyboard.press('Enter'); p.wait_for_timeout(500)
    assert 'Correct' in p.inner_text('.verdict')


def test_editor_switches_question_type(site):
    t = site().page('/teacher.html', wait=2000)
    t.click('.card:has-text("CE Level 1 nouns") [data-act=edit]')
    t.wait_for_timeout(600)
    t.click('[data-act=q-type] >> nth=0')
    t.wait_for_timeout(1200)
    q = t.evaluate("JSON.parse(localStorage.getItem('mockdb')).sets[0].questions[0]")
    assert q['typed'] and q['answers'] == ['girl']
    t.click('[data-act=q-type] >> nth=0')
    t.wait_for_timeout(1200)
    q = t.evaluate("JSON.parse(localStorage.getItem('mockdb')).sets[0].questions[0]")
    assert not q.get('typed') and len(q['answers']) == 4 and q['answers'][0] == 'girl'

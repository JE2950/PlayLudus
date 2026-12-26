"""The teacher's library and homework results."""
from conftest import inserted

SEED = """const q = DB.sets[0].questions;
DB.assignments.push({id:'a1',code:'ABCDE',title:'CE nouns homework',mode:'classic',minutes:10,open:true,set_id:'s1',folder_id:null,created_at:'2026-12-20T10:00:00Z',due_at:'2026-12-31T18:00:00Z'});
DB.attempts.push(
 {id:'t1',assignment_id:'a1',set_id:'s1',pupil:'Hugo B',score:30,answered:4,correct:2,best_streak:1,finished:true,started_at:'2026-12-21T10:00:00Z',updated_at:'2026-12-21T10:05:00Z',
  log:[{qid:q[0].id,right:false,choice:1},{qid:q[1].id,right:true},{qid:q[0].id,right:false,choice:2},{qid:q[2].id,right:true}]},
 {id:'t2',assignment_id:'a1',set_id:'s1',pupil:'Alfie M',score:40,answered:3,correct:2,best_streak:2,finished:true,started_at:'2026-12-21T11:00:00Z',updated_at:'2026-12-21T11:05:00Z',
  log:[{qid:q[1].id,right:false,choice:3},{qid:q[0].id,right:true},{qid:q[2].id,right:true}]});"""


def open_results(site):
    p = site(seed=SEED).page('/teacher.html', wait=2000)
    p.evaluate("document.querySelector('[data-act=assignments]').click()")
    p.wait_for_timeout(500)
    p.click('[data-act=assignment][data-id=a1] >> nth=0')
    p.wait_for_timeout(1200)
    return p


def test_library_lists_sets(site):
    p = site().page('/teacher.html', wait=2000)
    txt = p.inner_text('body')
    for title in ['CE Level 1 nouns', 'Ma famille', 'Norman Conquest']:
        assert title in txt


def test_homework_results_show_pupils(site):
    p = open_results(site)
    txt = p.inner_text('body')
    assert 'Hugo B' in txt and 'Alfie M' in txt and '2 pupils, 2 plays' in txt


def test_revision_homework_from_results(site):
    p = open_results(site)
    p.click('[data-act=asg-revise]')
    p.wait_for_timeout(1200)
    rows = inserted(p)
    sets = [r for t, r in rows if t == 'sets']
    asg = [r for t, r in rows if t == 'assignments']
    assert [q['q'] for q in sets[0]['questions']] == ['puella', 'rēx'], 'Most-missed question first'
    assert asg[0]['set_id'] == sets[0]['id'] and asg[0]['title'].startswith('Revision:')

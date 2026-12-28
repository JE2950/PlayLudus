"""Favourites, the import template, sign-up and the approval gate."""


def test_star_a_set(site):
    t = site().page('/teacher.html', wait=2000)
    t.click('.card:has-text("Ma famille") [data-act=fav]')
    t.wait_for_timeout(500)
    t.click('[data-act=folder][data-id=favs]')
    t.wait_for_timeout(400)
    cards = t.inner_text('body')
    assert 'Ma famille' in cards and 'CE Level 1 nouns' not in cards


def test_template_downloads(site):
    t = site().page('/teacher.html', wait=2000)
    t.click('.card:has-text("CE Level 1 nouns") [data-act=edit]')
    t.wait_for_timeout(500)
    t.click('[data-act=toggle-import]')
    t.wait_for_timeout(500)
    assert t.query_selector('[data-act=template]')


def test_waiting_for_approval(site):
    t = site(seed="DB.teachers = [{ user_id: 'u1', email: 'x@gmail.com', approved: false }];").page('/teacher.html', wait=2000)
    assert 'Waiting for approval' in t.inner_text('body')


def test_privacy_rules_then_library(site):
    t = site(seed="DB.teachers = [{ user_id: 'u1', email: 'teacher@example.com', approved: true, agreed_at: null }];").page('/teacher.html', wait=2000)
    assert 'Before you start' in t.inner_text('body')
    t.evaluate("window.__agree = true")

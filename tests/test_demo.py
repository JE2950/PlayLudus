"""The guided demo opens from the join page and the logo, and runs without errors."""


def test_demo_code_opens_demo(site):
    p = site().page('/index.html')
    p.fill('#code', 'demo')
    p.wait_for_url('**/demo.html', timeout=5000)
    assert 'Ludus' in p.inner_text('h1')


def test_logo_then_typing_demo(site):
    p = site().page('/teacher.html', wait=2000)
    p.click('.mark')
    p.keyboard.type('demo')
    p.wait_for_url('**/demo.html', timeout=5000)


def test_demo_plays_through(site):
    s = site()
    p = s.page('/demo.html', wait=800)
    for i in range(10):
        p.evaluate(f'go({i})')
        p.wait_for_timeout(700)
    p.evaluate('go(3)')
    p.wait_for_timeout(500)
    p.click('#ra .ansb >> nth=0')
    p.wait_for_timeout(300)
    assert p.query_selector('#rv .verdict'), 'Answering the Roman quiz shows a verdict'

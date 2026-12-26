"""Every page opens without script errors and stays light enough for school wifi."""
import pytest

PAGES = ['/index.html', '/teacher.html', '/host.html?set=s1', '/index.html?a=ABCDE']
BUDGET_KB = 900   # everything a page downloads before a game starts


@pytest.mark.parametrize('path', PAGES)
def test_page_loads_light(site, path):
    s = site()
    sizes = {}
    p = s.ctx.new_page()
    p.on('pageerror', lambda e: s.errors.append(f'{path}: {e}'))
    p.on('requestfinished', lambda r: sizes.__setitem__(r.url, (r.sizes() or {}).get('responseBodySize', 0)))
    p.goto(s.base + path)
    p.wait_for_timeout(2500)
    assert not any('mathjax' in u for u in sizes), 'The maths library should only load when a question needs it'
    total = sum(sizes.values()) / 1024
    assert total < BUDGET_KB, f'{path} downloads {total:.0f} KB, over the {BUDGET_KB} KB budget'


def test_maths_loads_on_demand(site):
    p = site().page('/index.html')
    ok = p.evaluate("""async () => { const d = document.createElement('div'); d.textContent = 'Solve $x^2 = 9$';
        document.body.appendChild(d); await LB.typeset(d); return !!d.querySelector('mjx-container'); }""")
    assert ok, 'A question with $...$ should render as maths'


def test_plain_text_does_not_load_maths(site):
    p = site().page('/index.html')
    p.evaluate("""async () => { const d = document.createElement('div'); d.textContent = 'puella'; document.body.appendChild(d); await LB.typeset(d); }""")
    p.wait_for_timeout(300)
    assert not p.evaluate("!!document.querySelector('script[src*=mathjax]')")

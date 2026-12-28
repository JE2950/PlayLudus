"""Shared set-up for the Ludus browser tests.

Serves the site from the repo folder, swaps Supabase for tests/mock-supabase.js, blocks every
other website, and collects page errors so a test fails if any script breaks.
"""
import functools
import http.server
import os
import re
import shutil
import threading

import pytest
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOCK = open(os.path.join(ROOT, 'tests', 'mock-supabase.js'), encoding='utf-8').read()

# Each tab keeps its own pupil name and keys, so several "pupils" can share one browser
ISOLATE = (
    "if(!window.name) window.name='p'+Math.random().toString(36).slice(2);"
    "(()=>{const P=window.name+':',g=Storage.prototype.getItem,s=Storage.prototype.setItem,r=Storage.prototype.removeItem,"
    "m=k=>/^quizapp\\.(keys|pupil|session)/.test(k)?P+k:k;"
    "Storage.prototype.getItem=function(k){return g.call(this,m(k))};"
    "Storage.prototype.setItem=function(k,v){return s.call(this,m(k),v)};"
    "Storage.prototype.removeItem=function(k){return r.call(this,m(k))};})();"
)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@pytest.fixture(scope='session')
def base_url():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f'http://127.0.0.1:{srv.server_address[1]}'
    srv.shutdown()


@pytest.fixture(scope='session')
def browser():
    with sync_playwright() as pw:
        chrome = os.environ.get('CHROME') or shutil.which('google-chrome')
        opts = {'args': ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']}
        if chrome:
            opts['executable_path'] = chrome
        b = pw.chromium.launch(**opts)
        yield b
        b.close()


class Site:
    """One browser context with the mock database. Open tabs with .page(path)."""

    def __init__(self, browser, base_url, seed=None):
        self.base = base_url
        self.errors = []
        self.ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        self.ctx.add_init_script(ISOLATE)
        if seed:
            self.ctx.add_init_script('window.__seed=function(DB){' + seed + '}')
        self.ctx.route(re.compile(r'.*/vendor/supabase-js.*'), lambda r: r.fulfill(body=MOCK, content_type='application/javascript'))
        self.ctx.route(re.compile(r'^https?://(?!127\.0\.0\.1).*'), lambda r: r.abort())

    def page(self, path, width=1280, height=900, wait=1500):
        p = self.ctx.new_page()
        p.set_viewport_size({'width': width, 'height': height})
        p.on('pageerror', lambda e, u=path: self.errors.append(f'{u}: {e} {getattr(e, "stack", "")[:300]}'))
        p.goto(self.base + path)
        p.wait_for_timeout(wait)
        return p

    def close(self):
        self.ctx.close()


@pytest.fixture
def site(browser, base_url):
    made = []

    def make(seed=None):
        s = Site(browser, base_url, seed)
        made.append(s)
        return s

    yield make
    for s in made:
        errs = s.errors
        s.close()
        assert not errs, 'Page errors: ' + ' | '.join(errs[:5])


# ---------- helpers used by several tests ----------

def join_live(site_obj, code, name):
    p = site_obj.page('/index.html', width=1000, wait=1200)
    inputs = p.query_selector_all('#join input')
    inputs[0].fill(code)
    inputs[1].fill(name)
    p.click('#join button.primary')
    p.wait_for_timeout(2500)
    return p


def open_game(host):
    host.click('[data-act=open]') if host.query_selector('[data-act=open]') else host.click('button.big-go')
    host.wait_for_timeout(2500)
    return host.inner_text('.join-code').strip().replace(' ', '')


ANSWERS = {'puella': 'girl', 'rēx': 'king', 'amīcus': 'friend', 'la sœur': 'sister', 'le père': 'father'}


def answer(pg, right=True):
    """Answer the question on a pupil's screen, right or wrong. Returns the question text."""
    for _ in range(30):
        if pg.query_selector('.answers .ans:not([disabled])'):
            break
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(300)
    q = pg.inner_text('.qtext').strip()
    a = ANSWERS.get(q)
    for b in pg.query_selector_all('.answers .ans:not([disabled])'):
        if a is None or (a in b.inner_text()) == right:
            b.click()
            break
    pg.wait_for_timeout(900)
    return q


def end_game(host):
    host.evaluate("document.querySelector('[data-act=ask-end]').click()")
    host.wait_for_timeout(500)
    host.evaluate("document.querySelector('[data-act=end]').click()")
    host.wait_for_timeout(1500)


def inserted(page):
    """Rows the page has saved to the mock database, as (table, row) pairs."""
    return page.evaluate('(window.__inserted||[]).map(x=>[x[0],x[1]])')

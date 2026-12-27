/* The Apple-style look (JE Learning Tools design language), on every page.
   Light or dark follows the device until the round button picks one. Subject games keep their own look. */
(() => {
  const T = 'ludus.theme', root = document.documentElement;
  try { localStorage.removeItem('ludus.look'); } catch (e) {}
  root.dataset.look = 'apple';
  const pick = () => { try { return localStorage.getItem(T); } catch (e) { return null; } };
  const apply = () => { root.dataset.theme = pick() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); };
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!pick()) apply(); });
  addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('button');
    b.className = 'look-theme'; b.type = 'button'; b.setAttribute('aria-label', 'Light or dark');
    b.innerHTML = '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
    b.onclick = () => { const t = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(T, t); } catch (e) {} apply(); };
    document.body.appendChild(b);
  });
  // Click the Ludus logo, then type "demo", to open the guided demo
  let armed = 0, typed = '';
  addEventListener('click', e => { if (e.target.closest && e.target.closest('.mark')) { armed = Date.now() + 6000; typed = ''; } });
  addEventListener('keydown', e => {
    if (Date.now() > armed || e.key.length !== 1) return;
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === 'demo') location.href = 'demo.html';
  });
})();

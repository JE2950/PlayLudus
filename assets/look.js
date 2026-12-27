/* Test switch for the Apple-style look. ?look=apple turns it on for this browser, ?look=classic turns it off.
   With it on, light or dark follows the device until the round button picks one. Subject games keep their own look. */
(() => {
  const K = 'ludus.look', T = 'ludus.theme', root = document.documentElement;
  try {
    const want = new URLSearchParams(location.search).get('look');
    if (want === 'apple') localStorage.setItem(K, 'apple'); else if (want === 'classic') localStorage.removeItem(K);
    if (localStorage.getItem(K) !== 'apple') return;
  } catch (e) { return; }
  root.dataset.look = 'apple';
  const pick = () => { try { return localStorage.getItem(T); } catch (e) { return null; } };
  const apply = () => { root.dataset.theme = pick() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); };
  apply();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!pick()) apply(); });
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assets/apple.css'; document.head.appendChild(l);
  addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('button');
    b.className = 'look-theme'; b.type = 'button'; b.setAttribute('aria-label', 'Light or dark');
    b.innerHTML = '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
    b.onclick = () => { const t = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(T, t); } catch (e) {} apply(); };
    document.body.appendChild(b);
  });
})();

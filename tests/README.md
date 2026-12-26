# Ludus tests

Browser tests that open the real pages and click through them like a teacher and pupils would.
Supabase is swapped for `mock-supabase.js` (an in-memory database), so the tests never touch the
live site or any pupil data, and every other website is blocked.

They check that:

- every page opens without script errors and downloads under 900 KB before a game starts
- the maths library loads only when a question contains maths
- each homework game plays, and tower defence downloads only its own subject's art
- a live class quiz, both tower defence modes and pupil builds on the class map work end to end
- homework results show each pupil, and "Revision homework from mistakes" makes the right set and code

## Running them

```
pip install pytest playwright
python -m playwright install chromium
python -m pytest tests -q
```

They take about five minutes. GitHub runs them on every push (Actions tab, "Tests").
To use an installed Chrome instead, set `CHROME=/path/to/chrome`.

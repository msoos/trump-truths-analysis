# Trump Truths

Donald Trump's Truth Social posts, filtered with `jq`.

## Files
Filter steps, their `jq` commands and counts are in `README.md`; keep it and `reproduce.sh` in sync when a filter changes.
`truth_archive.json` is the source: don't modify it. Analyse `2nd-presidency-own-words.json`.
`own_words.py` does steps 4-7; after changing its rules, check `site/public/data/removed.json` for his own words cut by mistake.

## Format
Array of objects, newest first, unique ids: `id`, `created_at` (UTC, ISO 8601 with ms), `content`, `url`,
`media` (array of URLs), `replies_count`, `reblogs_count`, `favourites_count`.

## Gotchas
- The three `*_count` fields are missing on some records.
- `content` is never null; it is `""` for media-only posts.
- No field marks reposts or replies. Reposts start with `RT @user` or `RT: <url>`. Replies can only be guessed from the text.
- Paragraph breaks are lost: a comment, signature and headline can run together (`Thank you!NATO is...`).
- Some `content` has broken encoding (UTF-8 read as Latin-1, e.g. `â` for a quote or dash).
- Some `content` has leftover HTML tags/entities, mostly pre-2025.

## Website
`site/` (Vite + TypeScript + ECharts) must stay fully static: HTML + JS only, no backend.
Python does the analysis and writes small JSON files to `site/public/data/`; the site only draws them.
New analysis: write its JSON from Python, add it to `reproduce.sh`, add a chart in `site/src/main.ts`.

All times are converted from UTC to Washington time (`local_time` in `words.py`).

`words.json`:
- `source` totals, `months` (labels for each `monthly` array), `month_words` (use to normalise)
- `words` (used 5+ times): `count`, `truths` (number containing it), `caps` (times in ALL CAPS),
  `stop` (common filler word; hidden by default), `monthly`,
  `posts` (indexes into `posts.json` of all posts containing it: the first one, then the steps to each next one),
  `examples` (indexes into `posts.json`, most liked first)
- `phrases` (2-4 words, used 20+ times, plus `SET_PHRASES`); fragments of a longer phrase are dropped

`stats.json`: weekday (Monday first) x hour grid of the final posts.

`insights.json`: `source` (filter counts, shown on the site), `months` (up to 5 words that stand out, each in 5+ posts and twice as many as expected), `capitals` (share of words in ALL CAPS).
`posts.json`: the final posts, only for download. The site loads `index.json` (one array each of `id`, `created_at`, `likes`,
`length` in characters and `ratio` of likes to the month's median post, same order)
and, when a post is shown, the texts of its month (Washington time, same order) from `texts/<month>.json`. `removed.json`: what steps 4-7 cut, for download.

`orders.json`: `orders` (date signed, title, `proclamation`, `url`) and `about` (lowercase word or phrase to indexes into `orders`). Texts are cached in `.orders-cache/`.

`context.json`: `approval` (`polls` and their 14-day `average`), `golf` (`days` with golf, `visits` to a club with known times, ids of the `posts` in between), `shouted` (words in ALL CAPS by month: the 10 most frequent and `PICKED`),
`looked_up` (his posts and Wikipedia views for each of `weeks`, `r` is their rank correlation).
Downloads are cached in `.context-cache/`.

`threats.json`: edited by hand, not generated. Tariffs he threatened in a post: `posts` (ids), `label`, `result` (what happened, in a few words), `outcome` (`came`, also if late; `partly`: lower or for fewer goods; `no`; `open`: not due yet), `note`,
`due` (day he named), `end` (day the tariff began), `orders` (`url` as in `orders.json`, `quote` from its text), `source` (another link).

`ratings.json`: edited by hand, not generated. His posts that praise his own ratings: `id`, `quote`, `best` (says they are the best ever), `figure` (approval he names; not those among Republicans only), `label` (quote written in the chart, on line `row` from 0 to 2).

`golf.json`: edited by hand, not generated. Quotes written in the golf chart: `id`, `label`, `row` (1 to 3 above the chart, -1 and -2 below).

`people.json`: edited by hand, not generated. People he names: `label` (short name), `quote` (his words), and the ids of the posts naming them in `kind`, `neutral`, `harsh`.

URL parameter: `terms` (comma-separated, up to 4).

# Trump Truths

Word analysis of Donald Trump's Truth Social posts from his second presidency.

**The data is filtered**: the website covers only his own words, without reposts, replies, endorsements, shared headlines,
quotes of others, campaign templates or his signature.

| Step | File | Truths |
|---|---|---|
| Source | `truth_archive.json` | 38,518 |
| 1 | `2nd-presidency.json` | 13,856 |
| 2 | `2nd-presidency-original.json` | 7,154 |
| 3 | `2nd-presidency-no-endorsements.json` | 5,792 |
| 4 | shared headlines and quotes removed | 4,610 |
| 5 | templates removed | 4,545 |
| 6 | signatures cut | 4,545 |
| 7 | `2nd-presidency-own-words.json` (attributed quotes removed) | 4,347 |

The source is [CNN's Truth Social archive](https://ix.cnn.io/data/truth-social/truth_archive.json), as of 2026-12-24.
A newer download gives different counts.

Rebuild everything from the source with `./reproduce.sh` (needs `jq` and `python3`). It runs these steps:

## 1. Second presidency only
Since the inauguration, 2025-01-20 12:00 in Washington (17:00 UTC).
```
jq 'map(select(.created_at >= "2025-01-20T17:00:00"))' truth_archive.json > 2nd-presidency.json
```

## 2. Only his own text
Drops reposts, replies, comments on another Truth, and posts with no text or only links.
Text posts that also have media are kept.
```
jq -f filter.jq 2nd-presidency.json > 2nd-presidency-original.json
```
`filter.jq`:
```
# usage: jq -f filter.jq 2nd-presidency.json > 2nd-presidency-original.json
map(select(
  (.content // "")
  | (test("^\\s*RT\\b") | not)
    and (test("^\\s*@\\w+\\s") | not)  # "@name: quote" is an attribution, not a reply
    and (test("truthsocial\\.com/(@|users/)[^/\\s]+/(statuses/)?[0-9]+") | not)
    and (gsub("https?://\\S+"; "") | test("\\S"))
))
```
The archive doesn't mark replies, so they are recognised from the text only and some may remain.

## 3. No endorsements
Drops posts containing "Complete and Total Endorsement": near-identical boilerplate that skews the word counts.
Endorsements worded differently remain.
```
jq 'map(select(.content | test("complete\\s+(and|&)\\s+total\\s+(re-)?endorsement"; "i") | not))' 2nd-presidency-original.json > 2nd-presidency-no-endorsements.json
```

## 4-7. Only his own words
```
./own_words.py 2nd-presidency-no-endorsements.json 2nd-presidency-own-words.json site/public/data/removed.json
```
4. **Shared headlines and quotes.** Text before a closing link is a headline if it ends in a colon, or if it repeats at least
   half of the words in the link's address. His own comment before a headline is kept ("Thank you!NATO is stronger…" becomes
   "Thank you!"), as are lead-ins like "Get your tickets:". Posts that are entirely in quotation marks are dropped.
5. **Templates.** Drops the state-by-state "Early Voting, in-person, is UNDERWAY NOW" and "I will be doing a TeleRally, LIVE" posts.
6. **Signatures.** Cuts "President DONALD J. TRUMP", "President DJT" and variants from the end of posts.
7. **Attributed quotes.** Drops posts that, once the signature is cut, are only a quote with its speaker: `Tom Homan: "…"` or
   `"…" Mark Levin`. Quotes he comments on are kept.

These steps also repair broken encoding and drop HTML. Everything they removed is in `removed.json` with the reason.
They work from the text only, so a few mistakes remain.

## Website data
```
./words.py 2nd-presidency-own-words.json site/public/data/words.json site/public/data/posts.json
./stats.py 2nd-presidency-own-words.json site/public/data/stats.json
./insights.py site/public/data/insights.json
./orders.py site/public/data/words.json site/public/data/orders.json
./context.py 2nd-presidency-own-words.json site/public/data/context.json
./schedule.py 2nd-presidency-own-words.json site/public/data/days.json site/public/data/schedule.json
./prices.py site/public/data/prices.json
./market.py 2nd-presidency-own-words.json hourly.json site/public/data/market.json
./courts.py 2nd-presidency-own-words.json rulings.json site/public/data/courts.json
./news.py 2nd-presidency-own-words.json site/public/data/news.json
```
`orders.py` downloads executive orders and proclamations from the Federal Register, without ceremonial ones. An order is about a word
if it is in the title or used 3 or more times; for tariffs, wording such as "rate of duty" counts too.
`context.py` downloads approval polls (VoteHub) and Wikipedia page views; `schedule.py` his schedule (Factba.se).
`prices.py` downloads gasoline and egg prices (BLS), mortgage rates (Freddie Mac), oil and the Dow (Yahoo Finance).
`market.py` compares hourly S&P 500 and Brent futures (Yahoo Finance) around his posts with other hours of nearby days.
Yahoo keeps only two years of hourly prices, so `hourly.json` collects them and can't be rebuilt later.
`courts.py` downloads Just Security's litigation tracker. Who won is worked out from the type and summary of each ruling;
decisions on appeal were judged by reading them, in `rulings.json`.
`news.py` downloads the daily share of US online news about a topic (GDELT) and averages it over the days around his posts, up to a week before and after.
Word counts ignore links and @handles.
Hours, weekdays and months are in Washington time.
When a post is shown, its likes are compared with the median post of the same month, because typical counts vary about fivefold between months.

## Website
Static site in `site/`: TypeScript, Vite and ECharts.
```
cd site
npm install
npm run dev
npm run build
```
`npm run build` writes the site to `site/dist/`, which can be hosted on any web server. It doesn't work opened as a local file.

Pushes to `main` publish it to GitHub Pages (`.github/workflows/pages.yml`). This needs Settings > Pages > Source set to "GitHub Actions".

## License
The code is under the [MIT license](LICENSE). It doesn't cover the posts, in `truth_archive.json` and the files derived from it.

Independent project, not affiliated with Donald Trump, Truth Social or CNN.

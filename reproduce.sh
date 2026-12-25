#!/bin/sh
# Rebuild all derived files from truth_archive.json. Needs jq and python3.
set -eu
cd "$(dirname "$0")"

jq 'map(select(.created_at >= "2025-01-20T17:00:00"))' truth_archive.json > 2nd-presidency.json
jq -f filter.jq 2nd-presidency.json > 2nd-presidency-original.json
jq 'map(select(.content | test("complete\\s+(and|&)\\s+total\\s+(re-)?endorsement"; "i") | not))' 2nd-presidency-original.json > 2nd-presidency-no-endorsements.json
./own_words.py 2nd-presidency-no-endorsements.json 2nd-presidency-own-words.json site/public/data/removed.json
./words.py 2nd-presidency-own-words.json site/public/data/words.json site/public/data/posts.json
./stats.py 2nd-presidency-own-words.json site/public/data/stats.json
./insights.py site/public/data/insights.json
# Needs the internet, for the Federal Register.
./orders.py site/public/data/words.json site/public/data/orders.json
# Needs the internet, for polls, his schedule and page views.
./context.py 2nd-presidency-own-words.json site/public/data/context.json
# Needs the internet, for prices and court cases.
./schedule.py 2nd-presidency-own-words.json site/public/data/days.json site/public/data/schedule.json
./prices.py site/public/data/prices.json
./market.py 2nd-presidency-own-words.json hourly.json site/public/data/market.json
./courts.py 2nd-presidency-own-words.json rulings.json site/public/data/courts.json
# Needs the internet. Slow the first time each day, as GDELT refuses quick requests.
./news.py 2nd-presidency-own-words.json site/public/data/news.json

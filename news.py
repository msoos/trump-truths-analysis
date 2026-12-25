#!/usr/bin/env python3
"""News coverage of a topic in the days around his posts about it, and by week. Usage: ./news.py 2nd-presidency-own-words.json site/public/data/news.json"""
import json, re, sys, time, urllib.error
from collections import Counter
from datetime import datetime, timedelta
from statistics import mean
from urllib.parse import quote

from context import CACHE, DAY, START, fetch
from words import clean

TOPICS = {
    "Iran": ("iran", r"iran"), "Tariffs": ("tariffs", r"tariff"), "Ukraine": ("ukraine", r"ukrain"), "Israel": ("israel", r"israel"),
    "Venezuela": ("venezuela", r"venezuela"), "Epstein": ("epstein", r"epstein"), "Greenland": ("greenland", r"greenland"),
    "Powell": ('"jerome powell"', r"powell|too late"), "Canada": ("canada", r"canad"), "China": ("china", r"chin(a|ese)"),
    "NATO": ("nato", r"nato\b"), "Harvard": ("harvard", r"harvard"), "Musk": ('"elon musk"', r"elon|musk"),
    "Filibuster": ("filibuster", r"filibuster"), "Shutdown": ('"government shutdown"', r"shutdown"),
    "Supreme Court": ('"supreme court"', r"supreme court"), "Massie": ('"thomas massie"', r"massie"), "Comey": ('"james comey"', r"comey"),
    "Newsom": ('"gavin newsom"', r"newsc?om"), "Obama": ('"barack obama"', r"obama"), "Autopen": ("autopen", r"autopen"),
    "Ballroom": ('"white house ballroom"', r"ballroom"),
}
AROUND = range(-7, 8)
MIN_DAYS = 10
PAUSE = 12  # GDELT takes one request every 5 seconds, and refuses more often than that


def volume(name, query, last):
    slug = f"news-{re.sub(r'[^a-z]+', '-', name.lower())}"
    cached = (CACHE / f"{slug}.json").exists()
    url = f"https://api.gdeltproject.org/api/v2/doc/doc?query={quote(query + ' sourcecountry:US')}&mode=timelinevol&format=json&startdatetime={START:%Y%m%d}000000&enddatetime={last:%Y%m%d}235959"
    data = fetch(url, slug, pause=30)
    if not cached:
        time.sleep(PAUSE)
    return {datetime.strptime(p["date"][:8], "%Y%m%d").date(): p["value"] for p in data["timeline"][0]["data"]}


def main(src, dst):
    truths = json.load(open(src))
    posted = [(datetime.fromisoformat(t["created_at"][:10]).date(), clean(t["content"])) for t in truths]  # UTC days, like the news
    last = max(d for d, _ in posted) - DAY
    weeks = [START + 7 * n * DAY for n in range((last - START).days // 7)]
    topics, missing = [], []
    for name, (query, pattern) in TOPICS.items():
        try:
            news = volume(name, query, last)
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            missing.append(name)
            continue
        about = Counter(d for d, text in posted if re.search(rf"\b(?:{pattern})", text, re.I))
        windows = [w for d in about if None not in (w := [news.get(d + n * DAY) for n in AROUND]) and mean(w)]
        if len(windows) < MIN_DAYS:
            continue
        # Each day he posted counts the same, however much coverage the topic had then
        around = [round(mean(w[i] / mean(w) for w in windows), 3) for i in range(len(AROUND))]
        week = lambda k: [k + n * DAY for n in range(7)]
        topics.append({"name": name, "days": len(windows), "around": around, "posts": [sum(about[d] for d in week(k)) for k in weeks],
                       "news": [round(mean(known), 3) if (known := [news[d] for d in week(k) if d in news]) else None for k in weeks]})
    json.dump({"weeks": [str(k) for k in weeks], "around": list(AROUND), "topics": topics}, open(dst, "w"), separators=(",", ":"))
    if missing:
        print("GDELT refused these, run it again later:", ", ".join(missing), file=sys.stderr)


if __name__ == "__main__":
    main(*sys.argv[1:])

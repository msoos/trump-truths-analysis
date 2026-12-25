#!/usr/bin/env python3
"""His approval, and his posts next to Wikipedia views. Usage: ./context.py 2nd-presidency-own-words.json site/public/data/context.json"""
import json, sys, time, urllib.error, urllib.request
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import correlation, mean

from words import clean, local_time, words

CACHE = Path(__file__).with_name(".context-cache")
START = date(2025, 1, 20)
ARTICLES = {"greenland": "Greenland", "epstein": "Jeffrey_Epstein", "venezuela": "Venezuela", "powell": "Jerome_Powell",
            "harvard": "Harvard_University", "putin": "Vladimir_Putin", "canada": "Canada", "ukraine": "Ukraine",
            "israel": "Israel", "nato": "NATO", "elon": "Elon_Musk", "hamas": "Hamas", "iran": "Iran", "biden": "Joe_Biden",
            "obama": "Barack_Obama", "zelenskyy": "Volodymyr_Zelenskyy", "hormuz": "Strait_of_Hormuz", "massie": "Thomas_Massie",
            "comey": "James_Comey", "autopen": "Autopen", "filibuster": "Filibuster_in_the_United_States_Senate",
            "tariffs": "Tariffs_in_the_second_Trump_administration", "kimmel": "Jimmy_Kimmel", "newscum": "Gavin_Newsom"}
WINDOW = 14
DAY = timedelta(days=1)


def fetch(url, name, parse=json.loads, pause=3):
    path = CACHE / f"{name}.json"
    if path.exists() and time.time() - path.stat().st_mtime < 86400:
        return json.loads(path.read_text())
    for attempt in range(4):
        try:
            data = parse(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "trump-truths/1.0"}), timeout=60).read())
            break
        except (OSError, ValueError) as e:
            if attempt == 3:
                raise
            wait = e.headers.get("Retry-After") if isinstance(e, urllib.error.HTTPError) else None
            time.sleep(int(wait) + 1 if wait and wait.isdigit() else pause * (attempt + 1))
    CACHE.mkdir(exist_ok=True)
    path.write_text(json.dumps(data))
    return data


def views(word, last):
    url = f"https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/{ARTICLES[word]}/daily/{START - 21 * DAY:%Y%m%d}/{last:%Y%m%d}"
    return {datetime.strptime(i["timestamp"], "%Y%m%d%H").date(): i["views"] for i in fetch(url, f"wiki-{word}")["items"]}


def polls():
    out, offset = {}, 0
    while True:
        items = fetch(f"https://polling.votehub.com/polls?poll_type=approval&subject=Donald%20Trump&offset={offset}", f"polls-{offset}")["items"]
        out |= {p["id"]: p for p in items}
        if not items or min(p["end_date"] for p in items) < str(START):
            return list(out.values())
        offset += len(items)


def approval(last):
    """Every poll, and for each day the mean of the pollsters' means over WINDOW days, so that daily trackers don't dominate."""
    found = []
    for p in polls():
        pct = {"Disapprove" if a["choice"] == "Dissaprove" else a["choice"]: a["pct"] for a in p["answers"]}
        if p["end_date"] >= str(START) and {"Approve", "Disapprove"} <= pct.keys():
            found.append((date.fromisoformat(p["end_date"]), pct["Approve"], pct["Disapprove"], p["pollster"]))
    found.sort()
    average = []
    for n in range((min(last, found[-1][0]) - START).days + 1):
        d = START + n * DAY
        by = defaultdict(list)
        for p in found:
            if d - WINDOW * DAY < p[0] <= d:
                by[p[3]].append(p)
        if by:
            average.append([str(d)] + [round(mean(mean(p[k] for p in ps) for ps in by.values()), 1) for k in (1, 2)])
    return {"polls": [[str(p[0]), *p[1:]] for p in found], "average": average}


def main(src, dst):
    truths = json.load(open(src))
    local = [local_time(t) for t in truths]
    tokens = [list(words(clean(t["content"]))) for t in truths]
    last = max(local).date()

    seen = {w: views(w, last) for w in ARTICLES}  # Wikimedia refuses several at once
    weeks = [START + 7 * n * DAY for n in range((last - START).days // 7)]
    looked_up = []
    for w in ARTICLES:
        about = [i for i, toks in enumerate(tokens) if any(x == w for _, x in toks)]
        by_week = Counter((local[i].date() - START).days // 7 for i in about)
        posts = [by_week[n] for n in range(len(weeks))]
        read = [round(mean(seen[w].get(k + n * DAY, 0) for n in range(7))) for k in weeks]
        looked_up.append({"word": w, "article": ARTICLES[w], "posts": posts, "views": read, "r": round(correlation(posts, read, method="ranked"), 2)})
    looked_up.sort(key=lambda t: -t["r"])
    out = {"approval": approval(last), 
           "weeks": [str(w) for w in weeks], "looked_up": looked_up}
    json.dump(out, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

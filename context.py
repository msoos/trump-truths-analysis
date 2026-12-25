#!/usr/bin/env python3
"""His approval and words in capitals, and his posts next to Wikipedia views. Usage: ./context.py 2nd-presidency-own-words.json site/public/data/context.json"""
import json, sys, time, urllib.error, urllib.request
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from statistics import correlation, mean

from insights import ACRONYM
from words import clean, is_stop, local_time, words

CACHE = Path(__file__).with_name(".context-cache")
START = date(2025, 1, 20)
ARTICLES = {"greenland": "Greenland", "epstein": "Jeffrey_Epstein", "venezuela": "Venezuela", "powell": "Jerome_Powell",
            "harvard": "Harvard_University", "putin": "Vladimir_Putin", "canada": "Canada", "ukraine": "Ukraine",
            "israel": "Israel", "nato": "NATO", "elon": "Elon_Musk", "hamas": "Hamas", "iran": "Iran", "biden": "Joe_Biden",
            "obama": "Barack_Obama", "zelenskyy": "Volodymyr_Zelenskyy", "hormuz": "Strait_of_Hormuz", "massie": "Thomas_Massie",
            "comey": "James_Comey", "autopen": "Autopen", "filibuster": "Filibuster_in_the_United_States_Senate",
            "tariffs": "Tariffs_in_the_second_Trump_administration", "kimmel": "Jimmy_Kimmel", "newscum": "Gavin_Newsom"}
SLOGAN = "make america great again".split()
SHOUTED = 10
PICKED = "dead truth scam filibuster terminate hottest loser hoax crazy rigged".split()
WINDOW = 14
DAY = timedelta(days=1)


def fetch(url, name):
    path = CACHE / f"{name}.json"
    if path.exists() and time.time() - path.stat().st_mtime < 86400:
        return json.loads(path.read_text())
    for attempt in range(4):
        try:
            data = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "trump-truths/1.0"}), timeout=60).read())
            break
        except (OSError, ValueError) as e:
            if attempt == 3:
                raise
            wait = e.headers.get("Retry-After") if isinstance(e, urllib.error.HTTPError) else None
            time.sleep(int(wait) + 1 if wait and wait.isdigit() else 3 * (attempt + 1))
    CACHE.mkdir(exist_ok=True)
    path.write_text(json.dumps(data))
    return data


def month_starts(last):
    d = START.replace(day=1)
    while d <= last:
        yield d
        d = (d + 31 * DAY).replace(day=1)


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


def shouted(tokens, month_of, months):
    """The words most often in capitals, without acronyms, filler words and his slogan, and the PICKED ones."""
    caps, count = defaultdict(Counter), defaultdict(Counter)
    for toks, m in zip(tokens, month_of):
        low = [w for _, w in toks]
        slogan = {i + k for i in range(len(low)) if low[i:i + 4] == SLOGAN for k in range(4)}
        for i, (form, w) in enumerate(toks):
            if len(form) > 1 and i not in slogan and not is_stop(w):
                count[w][m] += 1
                caps[w][m] += form.isupper()
    normal = [w for w in count if caps[w].total() < ACRONYM * count[w].total()]
    ranked = sorted(normal, key=lambda w: (-caps[w].total(), w))
    top = [w for i, w in enumerate(ranked) if i < SHOUTED or w in PICKED]
    return {"months": months, "words": [{"word": w, "caps": [caps[w][m] for m in months], "count": [count[w][m] for m in months]} for w in top]}


def main(src, dst):
    truths = json.load(open(src))
    local = [local_time(t) for t in truths]
    tokens = [list(words(clean(t["content"]))) for t in truths]
    last = max(local).date()
    months = [f"{m:%Y-%m}" for m in month_starts(last)]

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
    out = {"approval": approval(last), "shouted": shouted(tokens, [f"{d:%Y-%m}" for d in local], months),
           "weeks": [str(w) for w in weeks], "looked_up": looked_up}
    json.dump(out, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

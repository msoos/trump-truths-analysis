#!/usr/bin/env python3
"""How often he posts at each place, and where he was on the days in days.json. Usage: ./schedule.py 2nd-presidency-own-words.json site/public/data/days.json site/public/data/schedule.json"""
import json, re, sys
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

from context import DAY, START, fetch
from words import local_time

PLACES = [
    ("travel", r"airport|air (reserve |force |national guard )?base|joint base|heliport|airfield|\bfield\b|RAF |ramstein"),
    ("golf", r"golf club (west palm|washington|jupiter|los angeles)|doral"),
    ("home", r"mar-a-lago|bedminster"),
    ("house", r"white ho|oval office|south (lawn|portico|court)|(east|cabinet|roosevelt|dining|blue|briefing|palm|map|green|red|treaty) room|rose garden|ellipse|sticks|stakeout|grand foyer|cross hall|eisenhower executive|people's house|residence$"),
]
WAKE = 6 * 60  # nights would make home look quiet
# Longer than this, an entry is missing and his place is unknown
LONGEST_FLIGHT, LONGEST_TRIP, LONGEST_GOLF = timedelta(hours=16), timedelta(hours=6), timedelta(hours=11)


def place(event, abroad):
    where = event["location"] or ""
    for name, pattern in PLACES:
        if re.search(pattern, where, re.I) and not (name == "house" and abroad and re.search(r"ambassador|deerfield", where, re.I)):
            return name
    return "abroad" if abroad and not re.search(r"alaska|\bAK\b", where, re.I) else "us"


def main(src, picked, dst):
    truths = json.load(open(src))
    end = max(local_time(t) for t in truths).replace(tzinfo=None)
    calendar = [e for e in fetch("https://media-cdn.factba.se/rss/json/trump/calendar-full.json", "calendar") if str(START) <= e["date"] <= str(end.date())]
    trips = {e["date"] for e in calendar if (e.get("day_summary") or {}).get("international")}
    his = sorted(((datetime.fromisoformat(f"{e['date']}T{e['time']}"), e) for e in calendar
                  if e["time"] and e["details"].startswith("The President ") and not e["details"].startswith("The President and Vice")), key=lambda x: x[0])
    his = [(t, e) for t, e in his if t <= end]

    spans = []
    for i, (t, e) in enumerate(his):
        until = his[i + 1][0] if i + 1 < len(his) else end
        moving = re.search(r"\bdeparts\b", e["details"])
        where = "travel" if moving else place(e, e["date"] in trips)
        near_trip = any(str(t.date() + n * DAY) in trips for n in (0, 1))
        if where == "travel" and until - t > (LONGEST_FLIGHT if near_trip else LONGEST_TRIP):
            where = None
        if where == "golf" and until - t > LONGEST_GOLF and "Doral" not in (e["location"] or ""):  # Doral is also a hotel
            where = None
        if where and until > t:
            if spans and spans[-1][2] == where and spans[-1][1] == t:
                spans[-1][1] = until
            else:
                spans.append([t, until, where])

    names = ["house", "home", "golf", "us", "abroad", "travel"]
    rows = []  # [day, from minute, to minute, place], cut at midnight
    for a, b, where in spans:
        while a < b:
            midnight = datetime.combine(a.date() + DAY, datetime.min.time())
            stop = min(b, midnight)
            rows.append([(a.date() - START).days, a.hour * 60 + a.minute, 1440 if stop == midnight else stop.hour * 60 + stop.minute, names.index(where)])
            a = stop
    by_day = defaultdict(list)
    for day, a, b, where in rows:
        by_day[day].append((a, b, names[where]))
    hours, count = Counter(), Counter()
    for day in by_day.values():
        for a, b, where in day:
            hours[where] += max(0, b - max(a, WAKE)) / 60
    for t in truths:
        at = local_time(t)
        minute = at.hour * 60 + at.minute
        if minute >= WAKE:
            count[next((w for a, b, w in by_day[(at.date() - START).days] if a <= minute < b), None)] += 1
    days = {d["date"]: by_day[(date.fromisoformat(d["date"]) - START).days] for d in json.load(open(picked))}
    per_day = Counter(str(local_time(t).date()) for t in truths)
    least = min(per_day[d] for d in days)
    if new := {d for d, n in per_day.items() if n > least} - days.keys():
        print("Busier than some of days.json:", ", ".join(sorted(new)), file=sys.stderr)
    json.dump({"rate": {w: round(10 * count[w] / hours[w], 1) for w in names}, "days": days},
              open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

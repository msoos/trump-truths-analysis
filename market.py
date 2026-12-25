#!/usr/bin/env python3
"""Prices in the hours around his posts. Usage: ./market.py 2nd-presidency-own-words.json hourly.json site/public/data/market.json

Yahoo keeps only two years of hourly prices, so hourly.json collects them: don't delete it."""
import json, re, sys
from datetime import datetime
from pathlib import Path
from statistics import median

from context import fetch
from words import clean

URL = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1h&range=2y"
CHARTS = [("ES=F", "tariffs", r"\btariff"), ("BZ=F", "iran", r"\biran|hormuz")]
HOUR = 3600
BEFORE, AFTER = 3, 6
BREAK = 2


def update(path):
    kept = json.loads(path.read_text()) if path.exists() else {}
    for symbol, *_ in CHARTS:
        r = fetch(URL.format(symbol), f"hourly-{symbol.replace('=', '')}")["chart"]["result"][0]
        bars = {int(t): p for t, p in kept.get(symbol, [])}
        bars |= {t: round(p, 2) for t, p in zip(r["timestamp"], r["indicators"]["quote"][0]["open"]) if p is not None and t % HOUR == 0}
        kept[symbol] = sorted(bars.items())
    path.write_text(json.dumps(kept, separators=(",", ":")))
    return kept


def path_around(prices, bar):
    """Percent from the price at the start of hour `bar`, or None if trading stopped for longer than the daily break."""
    at = lambda t: next((p for back in range(BREAK + 1) if (p := prices.get(t - back * HOUR))), None)
    hours = [at(bar + n * HOUR) for n in range(-BEFORE, AFTER + 1)]
    return None if None in hours else [round(100 * (p / hours[BEFORE] - 1), 2) for p in hours]


def main(src, hourly, dst):
    truths = json.load(open(src))[::-1]
    kept = update(Path(hourly))
    out = {"before": BEFORE, "after": AFTER}
    for symbol, topic, pattern in CHARTS:
        prices = dict(kept[symbol])
        about = [t for t in truths if re.search(pattern, clean(t["content"]), re.I)]
        by_hour = {}
        for t in about:
            at = datetime.fromisoformat(t["created_at"].replace("Z", "+00:00")).timestamp()
            by_hour.setdefault(int(at // HOUR * HOUR), []).append(t["id"])
        moves = [{"posts": ids, "path": p} for bar, ids in by_hour.items() if (p := path_around(prices, bar))]
        # Hours without such a post, within two days of one and at the same hours of the day, as he posts most when prices already move
        near = {bar + d * 24 * HOUR for bar in by_hour for d in (-2, -1, 1, 2)} - by_hour.keys()
        rest = [p[-1] for bar in near if bar in prices and (p := path_around(prices, bar))]
        out[topic] = {"moves": moves, "about": len(about), "shown": sum(len(m["posts"]) for m in moves),
                      "typical": round(median(abs(m["path"][-1]) for m in moves), 2), "usual": round(median(map(abs, rest)), 2), "others": len(rest)}
        print(topic, {k: v for k, v in out[topic].items() if k != "moves"}, len(moves), file=sys.stderr)
    json.dump(out, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

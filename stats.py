#!/usr/bin/env python3
"""Timing and length stats. Usage: ./stats.py 2nd-presidency-own-words.json 2nd-presidency.json site/public/data/stats.json"""
import json, re, sys
from bisect import bisect_right
from collections import Counter
from datetime import timedelta
from statistics import median

from words import clean, local_time

LENGTH_EDGES = [1, 50, 100, 200, 400, 800, 1600]


def partial_months(truths):
    first, last = (f(local_time(t) for t in truths) for f in (min, max))
    partial = set()
    if first.day > 1:
        partial.add(first.strftime("%Y-%m"))
    if (last + timedelta(days=1)).month == last.month:
        partial.add(last.strftime("%Y-%m"))
    return partial


def timing(truths, partial):
    grid = [[0] * 24 for _ in range(7)]
    monthly = Counter()
    for t in truths:
        d = local_time(t)
        grid[d.weekday()][d.hour] += 1
        monthly[d.strftime("%Y-%m")] += 1
    return {"truths": len(truths), "weekday_hour": grid,
            "monthly": [{"month": m, "count": c, "partial": m in partial} for m, c in sorted(monthly.items())]}


def text_length(t):
    return len(re.sub(r"\s+", " ", clean(t["content"]).replace(" | ", " ")).strip())


def main(own_src, all_src, dst):
    own, everything = json.load(open(own_src)), json.load(open(all_src))
    lengths = [text_length(t) for t in own]
    lengths = [n for n in lengths if n]
    bins = Counter(bisect_right(LENGTH_EDGES, n) - 1 for n in lengths)
    partial = partial_months(everything)
    out = {
        "timing": {"own": timing(own, partial), "all": timing(everything, partial)},
        "length": {"median": median(lengths), "max": max(lengths), "truths": len(lengths),
                   "bins": [{"from": lo, "to": hi and hi - 1, "count": bins[i]}
                            for i, (lo, hi) in enumerate(zip(LENGTH_EDGES, LENGTH_EDGES[1:] + [None]))]},
    }
    json.dump(out, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

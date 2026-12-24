#!/usr/bin/env python3
"""Timing stats. Usage: ./stats.py 2nd-presidency-own-words.json site/public/data/stats.json"""
import json, sys

from words import local_time


def main(src, dst):
    truths = json.load(open(src))
    grid = [[0] * 24 for _ in range(7)]
    for t in truths:
        d = local_time(t)
        grid[d.weekday()][d.hour] += 1
    json.dump({"truths": len(truths), "weekday_hour": grid}, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

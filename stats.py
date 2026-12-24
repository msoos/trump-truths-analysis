#!/usr/bin/env python3
"""Timing stats. Usage: ./stats.py 2nd-presidency-own-words.json 2nd-presidency.json site/public/data/stats.json"""
import json, sys

from words import local_time


def timing(truths):
    grid = [[0] * 24 for _ in range(7)]
    for t in truths:
        d = local_time(t)
        grid[d.weekday()][d.hour] += 1
    return {"truths": len(truths), "weekday_hour": grid}


def main(own_src, all_src, dst):
    own, everything = json.load(open(own_src)), json.load(open(all_src))
    out = {"timing": {"own": timing(own), "all": timing(everything)}}
    json.dump(out, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

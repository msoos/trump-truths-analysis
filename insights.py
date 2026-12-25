#!/usr/bin/env python3
"""Capitals and filter counts for the website. Usage: ./insights.py site/public/data/insights.json"""
import json, sys
from collections import Counter

from words import clean, words

ACRONYM = 0.9  # words in capitals at least this often are taken to be acronyms or names (USA, MAGA)


def load(path):
    return json.load(open(path))


def capitals(tokens):
    count, caps = Counter(), Counter()
    for toks in tokens:
        for form, w in toks:
            if len(form) > 1:
                count[w] += 1
                caps[w] += form.isupper()
    normal = {w for w in count if caps[w] < ACRONYM * count[w]}
    return {"share": sum(caps[w] for w in normal) / sum(count[w] for w in normal)}


def pipeline(removed):
    archive = load("truth_archive.json")
    steps = [("All posts in the archive", len(archive)),
             ("Since the second inauguration", len(load("2nd-presidency.json"))),
             ("Without reposts, replies, and posts with only media or links", len(load("2nd-presidency-original.json"))),
             ("Without “Complete and Total Endorsement” posts", len(load("2nd-presidency-no-endorsements.json")))]
    dropped = Counter(r["reason"] for r in removed if r["post_dropped"])
    for reason, label in (("headline or quote", "Without shared headlines and quotes of others"),
                          ("template", "Without early voting and TeleRally templates"),
                          ("signature", "Signatures cut from the end"),
                          ("quote", "Without posts that only quote somebody by name")):
        steps.append((label, steps[-1][1] - dropped[reason]))
    return {"updated": max(t["created_at"] for t in archive), "steps": [{"label": l, "truths": n} for l, n in steps],
            "headlines_cut": sum(r["reason"] == "headline or quote" and not r["post_dropped"] for r in removed),
            "signatures_cut": sum(r["reason"] == "signature" for r in removed)}


def main(dst):
    truths = load("2nd-presidency-own-words.json")
    tokens = [list(words(clean(t["content"]))) for t in truths]
    source = pipeline(load("site/public/data/removed.json"))
    assert source["steps"][-1]["truths"] == len(truths)
    out = {"source": source, "capitals": capitals(tokens)}
    json.dump(out, open(dst, "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

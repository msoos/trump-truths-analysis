#!/usr/bin/env python3
"""Defining words, capitals, engagement and filter counts for the website. Usage: ./insights.py site/public/data/insights.json"""
import json, sys
from bisect import bisect_right
from collections import Counter, defaultdict
from math import log
from statistics import median

from stats import LENGTH_EDGES, text_length
from words import clean, is_stop, local_time, words

MONTHS = set("january february march april may june july august september october november december".split())
ACRONYM = 0.9  # words in capitals at least this often are taken to be acronyms or names (USA, MAGA)


def load(path):
    return json.load(open(path))


def month_words(tokens, months, names):
    """Words in at least 5 posts of a month and twice as many as expected, ranked by log-likelihood.
    Counts posts, not uses, so one long post can't define a month."""
    posts = defaultdict(Counter)
    for toks, m in zip(tokens, months):
        posts[m].update({w for _, w in toks if not is_stop(w) and w not in MONTHS})
    total = sum(posts.values(), Counter())
    size = Counter(months)
    out = []
    for m in sorted(posts):
        scores = {}
        for w, a in posts[m].items():
            b = total[w] - a
            ea, eb = (total[w] * n / len(months) for n in (size[m], len(months) - size[m]))
            if a >= 5 and a >= 2 * ea:
                scores[w] = a * log(a / ea) + (b * log(b / eb) if b else 0)
        ranked = []
        for w in sorted(scores, key=lambda w: (-scores[w], w)):
            name = next((n for n in names if w in n.split() and all(p in scores for p in n.split())), w)
            if name not in ranked:
                ranked.append(name)
        out.append({"month": m, "words": ranked[:5]})
    return out


def capitals(tokens):
    count, caps = Counter(), Counter()
    for toks in tokens:
        for form, w in toks:
            if len(form) > 1:
                count[w] += 1
                caps[w] += form.isupper()
    normal = {w for w in count if caps[w] < ACRONYM * count[w]}
    return {"share": sum(caps[w] for w in normal) / sum(count[w] for w in normal)}


def engagement(truths, tokens, months, field):
    """How posts do against the median post of the same month, as audience size changes over time."""
    typical = defaultdict(list)
    for t, m in zip(truths, months):
        if t.get(field):
            typical[m].append(t[field])
    typical = {m: median(v) for m, v in typical.items()}
    by_word, by_length = defaultdict(list), defaultdict(list)
    for t, toks, m in zip(truths, tokens, months):
        if not t.get(field):
            continue
        ratio = t[field] / typical[m]
        by_length[bisect_right(LENGTH_EDGES, text_length(t)) - 1].append(ratio)
        for w in {w for _, w in toks if not is_stop(w)}:
            by_word[w].append(ratio)
    ranked = sorted(({"word": w, "ratio": round(median(r), 3), "truths": len(r)} for w, r in by_word.items() if len(r) >= 40),
                    key=lambda x: (-x["ratio"], x["word"]))
    return {"most": ranked[:10], "least": ranked[-10:], "words": len(ranked),
            "length": [{"ratio": round(median(by_length[i]), 3), "truths": len(by_length[i])} for i in range(len(LENGTH_EDGES))]}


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
    months = [local_time(t).strftime("%Y-%m") for t in truths]
    stats = load("site/public/data/words.json")
    count = {w["word"]: w["count"] for w in stats["words"]}
    # Two words are shown as one if the rarer one mostly occurs in that phrase: Los Angeles, Supreme Court.
    names = [p["phrase"] for p in stats["phrases"] if len(p["phrase"].split()) == 2
             and p["count"] >= 0.6 * min(count[w] for w in p["phrase"].split())]
    source = pipeline(load("site/public/data/removed.json"))
    assert source["steps"][-1]["truths"] == len(truths)
    out = {"source": source, "months": month_words(tokens, months, names), "capitals": capitals(tokens),
           "engagement": {"likes": engagement(truths, tokens, months, "favourites_count"),
                          "reposts": engagement(truths, tokens, months, "reblogs_count")}}
    json.dump(out, open(dst, "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

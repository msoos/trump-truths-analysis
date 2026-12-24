#!/usr/bin/env python3
"""Word stats for the website. Usage: ./words.py 2nd-presidency-own-words.json site/public/data/words.json site/public/data/posts.json"""
import html, json, re, sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from statistics import median
from zoneinfo import ZoneInfo

WASHINGTON = ZoneInfo("America/New_York")
MIN_COUNT = 5
MIN_PHRASE = 20
EXAMPLES = 4

STOP = set("""a about above after again against all almost also although always am among an and any anyone anything are
around as at away back be became because become been before being below between both but by came can cannot come comes
could did do does doing done down during each either else even ever every everyone everything few for from further get
gets getting go goes going gone got had has have having he her here hers herself him himself his how however i if in
into is it its itself just last let like made make makes making many may me might more most much must my myself never no
nobody none nor not nothing now of off on once one only onto or other others our ours ourselves out over own per put
said same say saying says see she should since so some someone something soon still such take taken than that the their
theirs them themselves then there therefore these they thing things this those though through thus to together too took
toward two under until up upon us very was way we well went were what whatever when where whether which while who whole
whom whose why will with within without would yet you your yours yourself yourselves""".split())
# Set phrases that start or end in a filler word or are longer than 4 words.
SET_PHRASES = ["make america great again".split(), "thank you for your attention to this matter".split()]
CONTRACTED_S = {"it", "that", "he", "she", "what", "there", "let", "who", "here", "where", "how", "one", "everyone"}

MOJIBAKE = re.compile(r"[\u00c2-\u00f4][\u0080-\u00bf]+")
TOKEN = re.compile(r"MS-13|U\.S\.A\.?|U\.S\.?|[Rr][Ee]-[^\W\d_]+|[^\W\d_]+(?:'[^\W\d_]+)*")


def unmangle(m):
    try:
        return m[0].encode("latin-1").decode("utf-8")
    except UnicodeDecodeError:
        return m[0]


def repair(s):
    return html.unescape(re.sub(r"</?[a-zA-Z][^>]*>", " ", MOJIBAKE.sub(unmangle, s)))


def clean(s):
    s = repair(s)
    s = re.sub(r"https?://\S+|www\.\S+|[@#]\w+", " | ", s)
    s = re.sub(r"\b\d+(?:st|nd|rd|th)\b", " ", s, flags=re.I)
    return s.replace("\u2019", "'").replace("\u2018", "'").replace("\u02bc", "'")


def words(segment):
    for t in TOKEN.findall(segment):
        low = t.lower()
        if low.endswith("'s") and low[:-2] not in CONTRACTED_S:
            t, low = t[:-2], low[:-2]
        if low.startswith("u.s"):
            t = low = "usa" if "a" in low else "u.s."
            t = t.upper()
        if len(low) > 1 or low in "ai":
            yield t, low


def local_time(truth):
    return datetime.fromisoformat(truth["created_at"]).astimezone(WASHINGTON)


def phrases_in(low):
    """(start, end) of every phrase. Parts of a set phrase aren't phrases of their own."""
    whole = [(i, i + len(s)) for s in SET_PHRASES for i in range(len(low) - len(s) + 1) if low[i:i + len(s)] == s]
    yield from whole
    for n in (2, 3, 4):
        for i in range(len(low) - n + 1):
            if not is_stop(low[i]) and not is_stop(low[i + n - 1]) and not any(a <= i and i + n <= b for a, b in whole):
                yield i, i + n


def drop_fragments(phrases):
    """Drop phrases that nearly always occur inside a longer one ("york times")."""
    longest = Counter()
    for p, c in phrases.items():
        w = p.split()
        for n in range(2, len(w)):
            for i in range(len(w) - n + 1):
                sub = " ".join(w[i:i + n])
                longest[sub] = max(longest[sub], c)
    return {p: c for p, c in phrases.items() if longest[p] < 0.9 * c}


def is_stop(w):
    return w in STOP or "'" in w


def display(forms):
    """The most common spelling, in ALL CAPS only if there is no other."""
    return max(forms, key=lambda f: (not f.isupper(), forms[f]))


def text_length(t):
    return len(re.sub(r"\s+", " ", clean(t["content"]).replace(" | ", " ")).strip())


def like_ratios(truths):
    """Likes compared with the median post of the same month, as audience size changes over time."""
    months = [local_time(t).strftime("%Y-%m") for t in truths]
    likes = [t.get("favourites_count") for t in truths]
    by_month = defaultdict(list)
    for m, n in zip(months, likes):
        if n:
            by_month[m].append(n)
    typical = {m: median(v) for m, v in by_month.items()}
    return [round(n / typical[m], 3) if n else None for m, n in zip(months, likes)]


def gaps(indexes):
    """The first index, then the steps to each next one: much smaller as JSON."""
    return [b - a for a, b in zip([0] + indexes, indexes)]


def most_liked(posts, truths):
    """Indexes of the most liked posts, without verbatim repeats."""
    out, seen = [], set()
    for i in sorted(posts, key=lambda i: -(truths[i].get("favourites_count") or 0)):
        if truths[i]["content"] not in seen:
            seen.add(truths[i]["content"])
            out.append(i)
        if len(out) == EXAMPLES:
            break
    return out


def main(src, dst, posts_dst):
    truths = json.load(open(src))
    months = sorted({local_time(t).strftime("%Y-%m") for t in truths})
    mi = {m: i for i, m in enumerate(months)}
    count, caps, forms = Counter(), Counter(), defaultdict(Counter)
    docs, phrase_docs = defaultdict(list), defaultdict(list)
    monthly = defaultdict(lambda: [0] * len(months))
    month_words, month_truths = [0] * len(months), [0] * len(months)
    phrases, phrase_forms = Counter(), defaultdict(Counter)
    phrase_monthly = defaultdict(lambda: [0] * len(months))

    for index, t in enumerate(truths):
        m = mi[local_time(t).strftime("%Y-%m")]
        month_truths[m] += 1
        seen, pseen = set(), set()
        text = re.sub(r"\bU\.S\.(A\.)?", lambda x: x[0].replace(".", "\0"), clean(t["content"]))
        text = re.sub(r"\bJ\.", "J ", text)  # "Donald J. Trump" is one phrase, not two sentences
        for seg in re.split(r"[.!?;:,|\n()\"“”…–—]+", text):
            toks = list(words(seg.replace("\0", ".")))
            for form, w in toks:
                count[w] += 1
                forms[w][form] += 1
                monthly[w][m] += 1
                month_words[m] += 1
                caps[w] += len(form) > 1 and form.isupper()
                seen.add(w)
            low = [w for _, w in toks]
            for a, b in phrases_in(low):
                p = " ".join(low[a:b])
                phrases[p] += 1
                phrase_forms[p][" ".join(form for form, _ in toks[a:b])] += 1
                phrase_monthly[p][m] += 1
                pseen.add(p)
        for w in seen:
            docs[w].append(index)
        for p in pseen:
            phrase_docs[p].append(index)

    phrases = drop_fragments({p: c for p, c in phrases.items() if c >= MIN_PHRASE})
    phrases.pop("united states of america", None)  # already counted as "united states"
    out = {
        "source": {"truths": len(truths), "from": min(t["created_at"] for t in truths),
                   "to": max(t["created_at"] for t in truths),
                   "total_words": sum(count.values()), "distinct_words": len(count)},
        "months": months, "month_truths": month_truths, "month_words": month_words,
        "words": [{"word": w, "display": forms[w].most_common(1)[0][0], "count": c, "truths": len(docs[w]),
                   "caps": caps[w], "stop": is_stop(w), "monthly": monthly[w], "posts": gaps(docs[w]),
                   "examples": most_liked(docs[w], truths)}
                  for w, c in sorted(count.items(), key=lambda x: (-x[1], x[0])) if c >= MIN_COUNT],
        "phrases": [{"phrase": p, "display": display(phrase_forms[p]), "count": c, "truths": len(phrase_docs[p]), "monthly": phrase_monthly[p], "posts": gaps(phrase_docs[p]),
                     "examples": most_liked(phrase_docs[p], truths)}
                    for p, c in sorted(phrases.items(), key=lambda x: (-x[1], x[0]))],
    }
    json.dump(out, open(dst, "w"), ensure_ascii=False, separators=(",", ":"))
    posts = [{"id": t["id"], "created_at": t["created_at"], "likes": t.get("favourites_count"), "text": t["content"]} for t in truths]
    json.dump(posts, open(posts_dst, "w"), ensure_ascii=False, separators=(",", ":"))
    # The site loads the index at once, and the texts of a month only when one of them is shown.
    index = {k: [p[k] for p in posts] for k in ("id", "created_at", "likes")}
    index |= {"length": [text_length(t) for t in truths], "ratio": like_ratios(truths)}
    json.dump(index, open(Path(posts_dst).with_name("index.json"), "w"), separators=(",", ":"))
    texts = defaultdict(list)
    for t in truths:
        texts[local_time(t).strftime("%Y-%m")].append(t["content"])
    folder = Path(posts_dst).with_name("texts")
    folder.mkdir(exist_ok=True)
    for month, contents in texts.items():
        json.dump(contents, open(folder / f"{month}.json", "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

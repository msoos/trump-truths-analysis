#!/usr/bin/env python3
"""Executive orders and proclamations, and the words they are about. Usage: ./orders.py site/public/data/words.json site/public/data/orders.json"""
import html, json, re, sys, time, urllib.parse, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

from words import words

CACHE = Path(__file__).with_name(".orders-cache")
MIN_USES = 3  # fewer is mostly a mention in passing
CEREMONIAL = re.compile(r"\b(Days?|Week|Weekend|Month|Anniversary|Birthday|Holiday)\b.*\b20\d\d$|^National Day of|^Flying the Flag|^Death of|^Honoring|Anniversary of")
# Tariff orders often only say "duties", which alone would also find the duties of officials.
TARIFF = re.compile(r"\btariffs?\b|\bad valorem\b|\brates? of duty\b|\badditional duties\b|\bduty-free\b", re.I)
TARIFF_TITLE = re.compile(r"\btariffs?\b|\bduties\b|\bduty-free\b", re.I)


def fetch(url):
    for attempt in range(4):
        try:
            return urllib.request.urlopen(url, timeout=20).read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2 * (attempt + 1))


def documents():
    fields = ("title", "signing_date", "publication_date", "subtype", "document_number", "html_url")
    query = [("conditions[type][]", "PRESDOCU"), ("conditions[president][]", "donald-trump"),
             ("conditions[signing_date][gte]", "2025-01-20"), ("per_page", "1000"), ("order", "oldest")] + [("fields[]", f) for f in fields]
    url = "https://www.federalregister.gov/api/v1/documents.json?" + urllib.parse.urlencode(query)
    docs = []
    while url:
        page = json.loads(fetch(url))
        docs += page["results"]
        url = page.get("next_page_url")
    # R1-... and C1-... are reprints and corrections of an earlier document.
    return [d for d in docs if not re.match(r"[RC]\d", d["document_number"]) and (d["subtype"] == "Executive Order"
            or d["subtype"] == "Proclamation" and not CEREMONIAL.search(d["title"]))]


def text(doc):
    path = CACHE / f"{doc['document_number']}.txt"
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        # Same files as on federalregister.gov, which slows down after about 100.
        path.write_bytes(fetch(f"https://www.govinfo.gov/content/pkg/FR-{doc['publication_date']}/html/{doc['document_number']}.htm"))
    return html.unescape(re.sub(r"<[^>]+>", " ", path.read_text(errors="replace")))


def main(words_src, dst):
    known = json.load(open(words_src))
    docs = sorted(documents(), key=lambda d: (d["signing_date"], d["document_number"]))
    about = defaultdict(list)
    for i, doc in enumerate(docs):
        body = text(doc)
        uses = Counter(w for _, w in words(body))
        title = {w for _, w in words(doc["title"])}
        flat, flat_title = (" " + " ".join(w for _, w in words(s)) + " " for s in (body, doc["title"]))
        tariff = len(TARIFF.findall(body)) >= MIN_USES or TARIFF_TITLE.search(doc["title"])
        for w in known["words"]:
            if w["stop"]:
                continue
            word = w["word"]
            forms = {word, word + "s", word.removesuffix("s")}
            if tariff if word in ("tariff", "tariffs") else forms & title or sum(uses[f] for f in forms) >= MIN_USES:
                about[w["display"].lower()].append(i)
        for p in known["phrases"]:
            phrase = f" {p['phrase']} "
            if phrase in flat_title or flat.count(phrase) >= MIN_USES:
                about[p["display"].lower()].append(i)
    out = {"orders": [{"title": d["title"], "date": d["signing_date"], "proclamation": d["subtype"] == "Proclamation", "url": d["html_url"]} for d in docs],
           "about": about}
    json.dump(out, open(dst, "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

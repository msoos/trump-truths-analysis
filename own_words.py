#!/usr/bin/env python3
"""Steps 4-7: keep only his own words (README.md explains each rule, removed.json lists every cut). Usage: ./own_words.py 2nd-presidency-no-endorsements.json 2nd-presidency-own-words.json removed.json"""
import json, re, sys
from collections import Counter

from words import clean, repair

LINK_AT_END = re.compile(r"(https?://\S+)\s*$")
TEMPLATE = re.compile(r"Early Voting, in-person, is UNDERWAY|\bdoing (?:a|two) TeleRall(?:y|ies), LIVE\b", re.I)

NAME = r"(?:DONALD\s+J\.?\s*TRUMP|DONALD\s+TRUMP|D\.?J\.?T\.?)"
OFFICE = r"(?:,?\s*(?:the\s+)?(?:45th\s*(?:&|and)\s*47th\s+)?PRESIDENT\s+OF\s+THE\s+UNITED\s+STATES(?:\s+OF\s+AMERICA)?)"
SIGNED = rf"(?:your\s+favou?rite\s+)?(?:President,?\s*)?{NAME}{OFFICE}?"
# After a comma it is only a signature without closing punctuation ("a gentleman known as, President DONALD J. TRUMP!").
SIGNATURE = re.compile(
    rf"(?:^|(?<=[^\w\s,$])|(?<=[^\w\s,$]\s)|(?<=MAGA\s))\s*{SIGNED}[\s.!]*$|(?<=,)\s*{SIGNED}\s*$|\s+President\s+DJT[\s.!]*$", re.I)

# The archive drops paragraph breaks, so his comment runs straight into the headline: "Thank you!NATO is stronger"
BREAK = re.compile(r"""(?<=[.!?…])(?<!\bJ\.)(?=['"“‘]?[A-Z][^.])
    |(?<=[.!?…]["”])\s?(?=[A-Z])
    |(?<=[.!?…:])\s*(?=["“][^"“”]*["”]$)
    |(?<=DJT)\s?(?=['"“‘]?[A-Z])
    |(?<=J\.\sTRUMP)\s?(?=['"“‘]?[A-Z][A-Za-z])
    |(?<=[.!?…]\u00a0)""", re.X)
# His own lead-in to a link, not a headline.
LEAD_IN = re.compile(r"\b(here|today|now|tickets|facts|memorandum|proclamation|executive order|copy|below|book|go to|tribute|website|watch|live)\W*$", re.I)


# Tom Homan: "..."
SPEAKER_FIRST = re.compile(r"([^\"“”!?]{2,140}):\s*[\"“].+[\"”]\W*", re.S)
# "..." Mark Levin
SPEAKER_LAST = re.compile(r"[\"“][^\"“”]{40,}[\"”]\s*[-—–]?\s*([A-Z][^\"“”!?:]{3,70})")
HIS = re.compile(r"\b(I|my|we|you|by President Donald J\. Trump)\b", re.I)


def tokens(s):
    return {w for w in re.findall(r"[a-z0-9]+", re.sub(r"['’‘]", "", s.lower())) if len(w) > 3}


def is_quoted(s):
    return len(s) > 2 and s[0] in "“\"" and s[-1] in "”\"" and not re.search(r"”.*“", s)


def is_headline(text, link, whole):
    if is_quoted(text):
        return True
    if len(text) > 250:
        return False
    slug = {w for w in tokens(re.sub(r"https?://[^/]+", "", link)) if not w.isdigit()}
    if LEAD_IN.search(text) and text.endswith(":"):
        return False
    shared = len(tokens(text) & slug)
    return text.endswith(":") or (whole and shared >= 4 and shared >= 0.5 * len(slug))


def is_only_quote(text):
    if is_quoted(text):
        return True
    m = SPEAKER_FIRST.fullmatch(text) or SPEAKER_LAST.fullmatch(text)
    return bool(m) and not HIS.search(m[1])


def split_headline(content):
    """Return (his text, what he shared: a headline or somebody's quoted words)."""
    m = LINK_AT_END.search(content)
    text, link = (content[:m.start()].strip(), m[1]) if m else (content, "")
    if is_quoted(text):
        return "", text
    if not link:
        return content, ""
    for cut in (max([b.start() for b in BREAK.finditer(text)], default=0), 0):
        own, shared = text[:cut].strip(), text[cut:].strip()
        if shared and is_headline(shared, link, cut == 0):
            if own.endswith(":") and len(own) < 60:  # Greg Gutfeld: "..."
                return "", text
            return own, shared
    return content, ""


def has_words(s):
    return re.search(r"\w", clean(s).replace("|", ""))


def main(src, dst, removed_dst):
    kept, removed, left = [], [], Counter()

    def log(t, reason, text, dropped):
        removed.append({"id": t["id"], "created_at": t["created_at"], "url": t["url"],
                        "reason": reason, "post_dropped": dropped, "removed": text})

    for t in json.load(open(src)):
        text, headline = split_headline(repair(t["content"]).strip())
        if headline:
            log(t, "headline or quote", headline, not has_words(text))
            if not has_words(text):
                continue
        left["headlines"] += 1

        if TEMPLATE.search(text):
            log(t, "template", text, True)
            continue
        left["templates"] += 1

        link = LINK_AT_END.search(text)
        body, tail = (text[:link.start()], " " + link[1]) if link else (text, "")
        sig = SIGNATURE.search(body)
        if sig:
            text = (body[:sig.start()].rstrip() + tail).strip()
            log(t, "signature", sig[0].strip(), not has_words(text))
            if not has_words(text):
                continue
        left["signatures"] += 1

        if is_only_quote(LINK_AT_END.sub("", text).strip()):
            log(t, "quote", text, True)
            continue
        left["quotes"] += 1
        kept.append({**t, "content": text})

    json.dump(kept, open(dst, "w"), ensure_ascii=False, indent=1)
    json.dump(removed, open(removed_dst, "w"), ensure_ascii=False, indent=1)
    print(f"after headlines {left['headlines']}, templates {left['templates']}, signatures {left['signatures']}, quotes {left['quotes']}")


if __name__ == "__main__":
    main(*sys.argv[1:])

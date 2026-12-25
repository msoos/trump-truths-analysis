#!/usr/bin/env python3
"""Rulings for and against his administration. Usage: ./courts.py 2nd-presidency-own-words.json rulings.json site/public/data/courts.json

rulings.json is edited by hand: who won the decisions on appeal and in the Supreme Court, as "case date"."""
import html, json, re, sys

from context import START, fetch
from words import local_time

URL = "https://www.justsecurity.org/wp-content/uploads/js-tracker/{}.json"
CLEAR = {
    "tro-granted": "against", "pi-granted": "against", "permanent-injunction": "against", "stay-action-granted": "against",
    "tro-denied": "for", "pi-denied": "for", "stay-action-denied": "for", "pi-partial": "partly", "sj-partial": "partly",
}
KIND = {
    "tro-granted": "Temporary restraining order granted", "tro-denied": "Temporary restraining order denied",
    "pi-granted": "Preliminary injunction granted", "pi-denied": "Preliminary injunction denied", "pi-partial": "Preliminary injunction granted in part",
    "permanent-injunction": "Permanent injunction", "sj-granted": "Summary judgment", "sj-partial": "Summary judgment in part",
    "stay-action-granted": "Government action put on hold", "stay-action-denied": "Request to put the action on hold denied",
    "stay-granted": "Ruling against the government put on hold", "stay-denied": "Government’s request to put a ruling on hold denied",
    "dismissal-granted": "Case dismissed", "appeal-decided": "Decision on appeal", "scotus-decided": "Supreme Court",
}
GOVERNMENT = r"(?:government|administration|(?:federal )?defendants?|respondents?|justice department|trump)"
WEIGHT = ["scotus-decided", "appeal-decided", "permanent-injunction", "sj-granted", "pi-granted", "pi-denied", "pi-partial", "sj-partial", "tro-granted", "tro-denied",
          "stay-granted", "stay-denied", "stay-action-granted", "stay-action-denied", "dismissal-granted"]


def side(code, text):
    """Who won, or None if the text doesn't make it clear."""
    if code in CLEAR:
        return CLEAR[code]
    if code.startswith("stay-") and re.search(r"grant(?:ed|ing) in part|in part and den", text, re.I):
        return "partly"
    plaintiffs = re.search(r"plaintiffs?[’'] [^.]{0,60}(?:motion|request)[^.]{0,40}\bstay", text, re.I)
    if code == "stay-granted":
        refused = re.search(r"den(?:ied|ying) [^.]{0,40}" + GOVERNMENT + r"[^.]{0,100}\bstay|motion to stay them", text, re.I)
        return None if plaintiffs or refused or not re.search(r"\bstay", text, re.I) else "for"
    if code == "stay-denied":
        return "against" if not plaintiffs and re.search(GOVERNMENT + r"[^.]{0,120}\bstay|stay pending appeal|declined to stay", text, re.I) else None
    if code == "sj-granted":
        if re.search(r"\b(?:joint motion for entry|amicus|mandate|appealed)\b|filed (?:a|their) motion", text, re.I):
            return None
        won = re.search(r"grant(?:ed|ing) (?:the )?" + GOVERNMENT + r"[’'] (?:[\w-]+ )?motions? for summary judgment|summary judgment (?:for|to|in favor of) (?:the )?" + GOVERNMENT, text, re.I)
        lost = re.search(r"grant(?:ed|ing) (?:the )?(?:\w+ )?plaintiffs?[’'] |summary judgment (?:for|to|in favor of) (?:the )?(?:\w+ )?plaintiff", text, re.I)
        return "partly" if won and lost else "for" if won else "against" if re.search(r"summary judgment", text, re.I) else None
    if code == "dismissal-granted":
        if re.search(r"voluntar|stipulat|parties|\bmoot|the appeal|plaintiffs?[’'] (?:unopposed )?motion", text, re.I):
            return None
        return "for" if re.search(r"dismiss", text, re.I) else None


def main(src, judged, dst):
    truths = json.load(open(src))
    last = max(local_time(t) for t in truths).date()
    by_hand = {key: who for who, keys in json.load(open(judged)).items() for key in keys}
    index, bodies = fetch(URL.format("index"), "courts-index"), fetch(URL.format("bodies"), "courts-bodies")["bodies"]
    day = lambda s: (type(START).fromisoformat(s) - START).days
    cases, used, skipped = [], set(), 0
    for c in index["cases"]:
        texts = {}
        for updates in (v for v in bodies.get(str(c["id"]), {}).values() if isinstance(v, list)):
            for u in updates:
                if u.get("date"):
                    texts[u["date"]] = texts.get(u["date"], "") + " " + html.unescape(re.sub(r"<[^>]+>", " ", u["html"]))
        rulings = {}
        for date, code in sorted(c["events"], key=lambda e: WEIGHT.index(e[1]) if e[1] in WEIGHT else 99):
            if code not in KIND or date in rulings or not str(START) <= date <= str(last):
                continue
            key = f"{c['id']} {date}"
            won = by_hand[key] if key in by_hand else side(code, re.sub(r"\s+", " ", texts.get(date, "")))
            if won:
                used.add(key)
                rulings[date] = (won, KIND[code])
            elif code not in ("appeal-decided", "scotus-decided"):
                skipped += 1
        url = next((d["url"] for d in c["dockets"] if d.get("url")), "")
        if rulings:
            cases.append({"name": html.unescape(c["name"]), "court": c["court"], "url": url,
                          "rulings": [[day(d), who, kind] for d, (who, kind) in sorted(rulings.items())]})
    if missing := by_hand.keys() - used:
        print("No longer in the tracker:", ", ".join(sorted(missing)), file=sys.stderr)
    json.dump({"first": str(START), "updated": index["updated_at"][:10], "cases": cases}, open(dst, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"{len(cases)} cases, {skipped} unclear events left out", file=sys.stderr)


if __name__ == "__main__":
    main(*sys.argv[1:])

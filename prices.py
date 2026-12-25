#!/usr/bin/env python3
"""Prices he makes claims about. Usage: ./prices.py site/public/data/prices.json"""
import csv, json, sys
from datetime import date, datetime, timezone

from context import START, fetch

BLS = "https://api.bls.gov/publicAPI/v2/timeseries/data/{}?startyear=2025&endyear={}"
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&period1={}&period2={}"


def bls(series):
    data = fetch(BLS.format(series, date.today().year), f"bls-{series}")
    if data["status"] != "REQUEST_SUCCEEDED":
        raise SystemExit(f"BLS: {data['message']}")
    # A month without a price has "-", as October 2025, when the government was shut down.
    return sorted([f"{p['year']}-{p['period'][1:]}-15", float(p["value"])] for p in data["Results"]["series"][0]["data"] if p["value"] != "-")


def yahoo(symbol):
    now = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    start = datetime(START.year, START.month, START.day, tzinfo=timezone.utc)
    r = fetch(YAHOO.format(symbol, int(start.timestamp()), int(now.timestamp())), f"daily-{symbol.strip('^').replace('=', '')}")["chart"]["result"][0]
    return [[str(datetime.fromtimestamp(t + r["meta"]["gmtoffset"], timezone.utc).date()), round(c, 2)]
            for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c is not None]


def mortgage():
    rows = fetch("https://www.freddiemac.com/pmms/docs/PMMS_history.csv", "mortgage", lambda s: list(csv.DictReader(s.decode().splitlines())))
    found = [[str(datetime.strptime(r["date"], "%m/%d/%Y").date()), float(r["pmms30"])] for r in rows if r["pmms30"].strip()]
    return [p for p in found if p[0] >= str(START)]


def main(dst):
    out = {"gasoline": bls("APU000074714"), "eggs": bls("APU0000708111"), "mortgage": mortgage(), "oil": yahoo("BZ=F"), "dow": yahoo("^DJI")}
    json.dump(out, open(dst, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(*sys.argv[1:])

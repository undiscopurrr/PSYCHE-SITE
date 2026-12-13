#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
#
# MIT License
#
# Copyright (c) 2026 PSYCHE
#
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
#
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.
"""Repeat verification cost template: reference computation.

Reads the figures file (CSV with the columns key, example, value) and prints
the same ledger the web page and the spreadsheet show.

    python3 repeat-verification-cost.py figures.csv            your figures only
    python3 repeat-verification-cost.py figures.csv --example  blanks take the example
    python3 repeat-verification-cost.py figures.csv --json     machine-readable
    python3 repeat-verification-cost.py --vectors repeat-verification-cost-vectors.json
                                                               every test-vector set, against its ledger

Every amount is a whole number of cents. Two figures are rounded, half up, to
the cent: the internal cost of one verification, and interest. A blank figure
stays blank: nothing that depends on it is printed.
"""
import csv
import json
import re
import sys

# key, kind, example, label
FIELDS = [
    ("n_draw", "count", "3", "Draw verifications"),
    ("n_assign", "count", "1", "Assignment or syndication reviews"),
    ("n_post", "count", "4", "Post-closing reviews"),
    ("b_days", "pdays", "12", "Before: person-days per verification"),
    ("b_rate", "rate", "800", "Before: cost per person-day"),
    ("b_ext_first", "usd", "15000", "Before: outside check at the first verification"),
    ("b_post_fee", "usd", "0", "Before: outside adviser fee per post-closing review"),
    ("b_ext_n", "count", "3", "Before: later major events with an outside review"),
    ("b_ext_fee", "usd", "15000", "Before: outside review fee per later major event"),
    ("a_prep", "usd", "18000", "After: outside fee to prepare the first schedule"),
    ("a_export", "usd", "4000", "After: internal export for the first schedule"),
    ("a_negot", "usd", "15000", "After: first negotiation of the format"),
    ("a_unit", "usd", "1500", "After: internal recomputation per later verification"),
    ("a_post_fee", "usd", "0", "After: outside adviser fee per post-closing review"),
    ("a_ext_total", "usd", "", "After: outside review fees at later major events, total"),
    ("d_days", "days", "0", "Optional: days of delay caused by document round trips"),
    ("d_batch", "big", "300000000", "Optional: amount of the delayed batch"),
    ("d_ref", "pct", "4.3", "Optional: reference rate, percent a year"),
    ("d_margin", "pct", "2.375", "Optional: margin, percent a year"),
]
# kind: (digits before the point, digits after it, largest scaled value)
KINDS = {
    "count": (3, 0, 999),
    "days": (4, 0, 3660),
    "pdays": (3, 2, 99999),
    "rate": (5, 2, 9999999),
    "usd": (9, 2, 99999999999),
    "big": (11, 2, 9999999999999),
    "pct": (2, 4, 999999),
}
YEAR = 360  # day-count year for interest


def parse(kind, text):
    """Scaled integer for a figure, None for a blank, 'bad' for anything else."""
    s = re.sub(r"[\s,$%]", "", text or "")
    if s == "":
        return None
    whole, places, top = KINDS[kind]
    m = re.fullmatch(r"([0-9]{0,%d})(?:\.([0-9]{0,%d}))?" % (whole, places or 1), s)
    if not m or not re.search(r"[0-9]", s) or (places == 0 and "." in s):
        return "bad"
    v = int(m.group(1) or 0) * 10 ** places + int((m.group(2) or "").ljust(places, "0") or 0)
    return v if v <= top else "bad"


def half_up(n, d):
    return (2 * n + d) // (2 * d)


def times(count, amount):
    """count x amount; a count of zero needs no amount."""
    if count == 0:
        return 0
    return None if count is None or amount is None else count * amount


def plus(*xs):
    return None if any(x is None for x in xs) else sum(xs)


def minus(a, b):
    return None if a is None or b is None else a - b


def compute(p):
    """p maps each key to a scaled integer or None. Returns the ledger."""
    g = p.get
    o = {}
    n = plus(g("n_draw"), g("n_assign"), g("n_post"))
    o["no_checks"] = n == 0
    n = n or None
    later = None if n is None else n - 1
    unit_b = None if g("b_days") is None or g("b_rate") is None else half_up(g("b_days") * g("b_rate"), 100)
    o.update(N=n, later=later, unit_b=unit_b)
    o["r1_b"] = plus(unit_b, g("b_ext_first"))
    o["r1_a"] = plus(g("a_prep"), g("a_export"), g("a_negot"))
    o["r2_b"] = times(later, unit_b)
    o["r2_a"] = times(later, g("a_unit"))
    o["r3_b"] = times(g("n_post"), g("b_post_fee"))
    o["r3_a"] = times(g("n_post"), g("a_post_fee"))
    for r in ("r1", "r2", "r3"):
        o[r + "_d"] = minus(o[r + "_a"], o[r + "_b"])
    o["A_b"] = plus(o["r1_b"], o["r2_b"], o["r3_b"])
    o["A_a"] = plus(o["r1_a"], o["r2_a"], o["r3_a"])
    o["r4_b"] = times(g("b_ext_n"), g("b_ext_fee"))
    o["r4_a"] = g("a_ext_total")
    o["r4_d"] = minus(o["r4_a"], o["r4_b"])
    o["r4_zero"] = o["r4_b"] == 0
    # C is printed only when A and both cells of row 4 are filled.
    ready = None not in (o["A_b"], o["A_a"], o["r4_b"], o["r4_a"])
    o["C_b"] = o["A_b"] + o["r4_b"] if ready else None
    o["C_a"] = o["A_a"] + o["r4_a"] if ready else None
    o["C_d"] = o["C_a"] - o["C_b"] if ready else None
    # Optional add-on: interest on a batch delayed by document round trips.
    rate = plus(g("d_ref"), g("d_margin"))
    o["rate"] = rate
    per = None if rate is None or g("d_batch") is None else g("d_batch") * rate
    o["per_day"] = None if per is None else half_up(per, YEAR * 10 ** 6)
    o["int_b"] = 0 if g("d_days") == 0 else (None if per is None or g("d_days") is None else half_up(per * g("d_days"), YEAR * 10 ** 6))
    with_addon = ready and o["int_b"] is not None and g("d_days") > 0
    o["T_b"] = o["C_b"] + o["int_b"] if with_addon else None
    o["T_a"] = o["C_a"] if with_addon else None
    o["T_d"] = o["T_a"] - o["T_b"] if with_addon else None
    needed = ["n_draw", "n_assign", "n_post", "b_days", "b_rate", "b_ext_first", "b_ext_n",
              "a_prep", "a_export", "a_negot", "a_ext_total"]
    if later != 0:
        needed.append("a_unit")
    if g("n_post") != 0:
        needed += ["b_post_fee", "a_post_fee"]
    if g("b_ext_n") != 0:
        needed.append("b_ext_fee")
    o["waiting"] = [k for k, _, _, _ in FIELDS if k in needed and g(k) is None]
    o["warn_ext_n"] = later is not None and g("b_ext_n") is not None and g("b_ext_n") > later
    if o["no_checks"]:
        # The three counts add up to zero: nothing is verified, so no row carries an amount and no figure is awaited.
        for k in ("r1_b", "r1_a", "r1_d", "r2_b", "r2_a", "r2_d", "r3_b", "r3_a", "r3_d", "A_b", "A_a",
                  "r4_b", "r4_a", "r4_d", "C_b", "C_a", "C_d", "int_b", "T_b", "T_a", "T_d"):
            o[k] = None
        o["r4_zero"] = False
        o["waiting"] = []
    return o


def usd(cents, signed=False):
    if cents is None:
        return "(blank)"
    a = abs(cents)
    s = "${:,}".format(a // 100) + (".%02d" % (a % 100) if a % 100 else "")
    if signed:
        return ("+" if cents > 0 else "−" if cents < 0 else "") + s
    return ("−" if cents < 0 else "") + s


def read(path, use_example):
    rows = {r["key"]: r for r in csv.DictReader(open(path, newline="", encoding="utf-8-sig"))}
    p, bad = {}, []
    for key, kind, _, _ in FIELDS:
        row = rows.get(key, {})
        text = (row.get("value") or "").strip()
        if text == "" and use_example:
            text = (row.get("example") or "").strip()
        v = parse(kind, text)
        if v == "bad":
            bad.append(key)
            v = None
        p[key] = v
    return p, bad


def check_vectors(path):
    """Computes every set of the test-vector file and compares the result with the ledger it gives."""
    data = json.load(open(path, encoding="utf-8"))
    kind = dict((k, t) for k, t, _, _ in FIELDS)
    differ = []
    for s in data["sets"]:
        p, bad = {}, []
        for f in s["figures"]:
            v = parse(kind[f["key"]], f["typed"])
            if v == "bad":
                bad.append(f["key"])
                v = None
            p[f["key"]] = v
        o = dict((k, str(v) if isinstance(v, int) and not isinstance(v, bool) else v) for k, v in compute(p).items())
        if o != s["ledger"] or bad != s["unreadable"]:
            differ.append(s["name"])
    print("%d sets, %d match" % (len(data["sets"]), len(data["sets"]) - len(differ)))
    for name in differ:
        print("differs:", name)
    sys.exit(1 if differ else 0)


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    if argv[1] == "--vectors" and len(argv) > 2:
        check_vectors(argv[2])
    p, bad = read(argv[1], "--example" in argv)
    o = compute(p)
    if "--json" in argv:
        print(json.dumps({"figures": p, "unreadable": bad, "ledger": o}, indent=1))
        return
    label = dict((k, text) for k, _, _, text in FIELDS)
    for k in bad:
        print("Unreadable, treated as blank:", label[k])
    print("%-46s %18s %18s %14s" % ("", "Before", "After", "After - Before"))
    rows = [("1 First setup", "r1"), ("2 Later verifications, internal", "r2"),
            ("3 Post-closing reviews, outside adviser", "r3"), ("A subtotal", "A"),
            ("4 Later major events, outside review", "r4"), ("C Full-cycle ledger (A + B)", "C"),
            ("C plus the optional interest line", "T")]
    for name, r in rows:
        if r == "T" and o["T_d"] is None:
            continue
        diff = "" if r == "A" else usd(o[r + "_d"], True)
        print("%-46s %18s %18s %14s" % (name, usd(o[r + "_b"]), usd(o[r + "_a"]), diff))
    print("Optional interest: %s a day of delay; %s for the days entered" % (usd(o["per_day"]), usd(o["int_b"])))
    if o["no_checks"]:
        print("The three counts add up to zero, so there is nothing to verify.")
    if o["C_d"] is None:
        print("No total yet. Blank:", "; ".join(label[k] for k in o["waiting"]) or "none")
    elif o["C_d"] < 0:
        print("The recomputable schedule totals %s less than manual spreadsheets." % usd(-o["C_d"]))
    elif o["C_d"] > 0:
        print("Manual spreadsheets total %s less than the recomputable schedule." % usd(o["C_d"]))
    else:
        print("The two columns total the same.")


if __name__ == "__main__":
    main(sys.argv)

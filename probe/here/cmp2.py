# cmp2.py CASES BEFORE AFTER: what changed between two judgings of one case set, against what bash ran.
import json, sys, collections
c = json.load(open(sys.argv[1])); a = json.load(open(sys.argv[2])); b = json.load(open(sys.argv[3]))
def tab(xs, k): return sorted(collections.Counter(x[k] for x in xs).items(), key=lambda t: -t[1])
rows = list(zip(c, a, b))
lost = [x for x, p, q in rows if p.get("found") and not q.get("found")]
new = [x for x, p, q in rows if not p.get("found") and q.get("found")]
miss = [x for x, p, q in rows if x["ran"] and not q.get("found")]
missb = [x for x, p, q in rows if x["ran"] and not p.get("found")]
over = [x for x, p, q in rows if not x["ran"] and q.get("found")]
overb = [x for x, p, q in rows if not x["ran"] and p.get("found")]
more = [x for x, p, q in rows if p.get("found") and q.get("n", 0) > p.get("n", 0)]
less = [x for x, p, q in rows if q.get("found") and q.get("n", 0) < p.get("n", 0)]
print("cases", len(c), "ran", sum(x["ran"] for x in c), "| found before", sum(1 for p in a if p.get("found")), "after", sum(1 for q in b if q.get("found")))
print("LOST", len(lost), "of which bash ran", sum(1 for x in lost if x["ran"]), tab([x for x in lost if x["ran"]], "body"), tab([x for x in lost if x["ran"]], "owner"))
print("  lost and not run, by body", tab([x for x in lost if not x["ran"]], "body"))
print("NEW", len(new), "of which bash ran none", sum(1 for x in new if not x["ran"]), tab([x for x in new if not x["ran"]], "body"), tab([x for x in new if not x["ran"]], "owner"))
print("ran but unread: before", len(missb), "after", len(miss), tab(miss, "body"), tab(miss, "owner"))
print("found but not run: before", len(overb), "after", len(over))
print("counted more than before", len(more), tab(more, "body"), tab(more, "owner"))
print("counted less than before, still found", len(less), tab(less, "body"), tab(less, "owner"))
if "times" in c[0]:
    above = [x for x, p, q in rows if q.get("n", 0) > x["times"] and x["times"] > 0]
    aboveb = [x for x, p, q in rows if p.get("n", 0) > x["times"] and x["times"] > 0]
    print("counted more than bash ran: before", len(aboveb), "after", len(above), tab(above, "body"), tab(above, "owner"))
json.dump({"lost": lost, "miss": miss, "more": more, "new": new}, open("cmp2.json", "w"))

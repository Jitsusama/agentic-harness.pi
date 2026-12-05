import json, sys, collections
c = json.load(open(sys.argv[3] if len(sys.argv) > 3 else "cases.json")); a = json.load(open(sys.argv[1])); b = json.load(open(sys.argv[2]))
lost = [x for x, p, q in zip(c, a, b) if p.get("found") and not q.get("found")]
new = [(x, q) for x, p, q in zip(c, a, b) if not p.get("found") and q.get("found")]
newnot = [x for x, q in new if not x["ran"]]
miss = [x for x, q in zip(c, b) if x["ran"] and not q.get("found")]
missold = [x for x, q in zip(c, a) if x["ran"] and not q.get("found")]
over = [x for x, q in zip(c, b) if not x["ran"] and q.get("found")]
overold = [x for x, q in zip(c, a) if not x["ran"] and q.get("found")]
more = [(x, p, q) for x, p, q in zip(c, a, b) if p.get("n", 0) and q.get("n", 0) > p.get("n", 0)]
print("cases", len(c), "ran", sum(x["ran"] for x in c))
print("found before", sum(1 for p in a if p.get("found")), "after", sum(1 for q in b if q.get("found")))
print("LOST", len(lost)); print("NEWLY FOUND", len(new), "of which bash ran no delete", len(newnot))
print("ran but unread: before", len(missold), "after", len(miss))
print("found but not run: before", len(overold), "after", len(over))
print("counted more times than before", len(more))
def tab(rows, key): return sorted(collections.Counter(x[key] for x in rows).items(), key=lambda t: -t[1])
print("newnot by body", tab(newnot, "body")); print("newnot by owner", tab(newnot, "owner")); print("newnot by name", tab(newnot, "name"))
print("miss by body", tab(miss, "body")); print("miss by owner", tab(miss, "owner")); print("miss by name", tab(miss, "name"))
print("over-after by owner", tab(over, "owner")); print("over-after by body", tab(over, "body"))
print("lost by body", tab(lost, "body")); print("lost that bash ran", sum(1 for x in lost if x["ran"])); print("more by body", tab([x for x,_,_ in more], "body")); print("more by owner", tab([x for x,_,_ in more], "owner"))
json.dump({"newnot": newnot, "miss": miss, "lost": lost, "more": [x for x,_,_ in more]}, open("cmp.json", "w"))

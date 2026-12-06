# cmp-asks.py CASES A B: scripts A asks about (or throws on) that B answers nothing for, against what bash ran.
import json, sys
c = json.load(open(sys.argv[1])); a = json.load(open(sys.argv[2])); b = json.load(open(sys.argv[3]))
let = [x for x, p, q in zip(c, a, b) if p != 0 and q == 0]
print("cases", len(c), "| first asks", sum(1 for p in a if p), "second asks", sum(1 for q in b if q), "| asked by the first and let by on the second:", len(let), "of which bash ran", sum(1 for x in let if x["ran"]))
json.dump(let, open("cmp-asks.json", "w"))

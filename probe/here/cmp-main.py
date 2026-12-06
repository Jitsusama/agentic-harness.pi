import json, sys
cases, a, b = [json.load(open(f)) for f in sys.argv[1:4]]
diff = [i for i in range(len(cases)) if a[i] != b[i]]
print("cases", len(cases), "differ", len(diff))
for i in diff[: int(sys.argv[4]) if len(sys.argv) > 4 else 3]:
    print("---", repr(cases[i]["script"])[:400]); print(" base:", repr(a[i])[:300]); print(" head:", repr(b[i])[:300])

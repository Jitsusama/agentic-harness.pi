import json, sys
cases, a, b = [json.load(open(f)) for f in sys.argv[1:4]]
diff = [i for i in range(len(cases)) if a[i] != b[i]]
print("cases", len(cases), "costs differ", len(diff))
for i in diff[: int(sys.argv[4]) if len(sys.argv) > 4 else 3]:
    print("---", i, repr(cases[i]["script"])[:300]); print(" first:", a[i]); print(" second:", b[i])

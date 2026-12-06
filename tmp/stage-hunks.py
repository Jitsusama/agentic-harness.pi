# stage-hunks.py FILE N...: stages (index only) the Nth hunks, from 1, of FILE's diff against the index, run in the folder it stands in.
import subprocess, sys, re
f = sys.argv[1]; want = {int(n) for n in sys.argv[2:]}
d = subprocess.run(["git", "diff", "--", f], capture_output=True, text=True, check=True).stdout
at = [m.start() for m in re.finditer(r"^@@ ", d, re.M)]
head = d[: at[0]]
hunks = [d[a:b] for a, b in zip(at, at[1:] + [len(d)])]
patch = head + "".join(h for n, h in enumerate(hunks, 1) if n in want)
r = subprocess.run(["git", "apply", "--cached", "--recount", "-"], input=patch, text=True, capture_output=True)
print(f, "hunks", len(hunks), "staged", sorted(want), "rc", r.returncode, r.stderr[:200])

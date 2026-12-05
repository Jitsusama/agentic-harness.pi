import json, os, subprocess, shutil, sys, tempfile
rows = json.load(open(sys.argv[1])); bash = shutil.which("bash"); stub = os.path.abspath("stub")
for x in rows:
    d = tempfile.mkdtemp(dir=os.environ["TMPDIR"]); log = d + "/log"
    subprocess.run([bash, "-c", x["script"]], cwd=d, env={"PATH": stub, "HOME": d, "PROBE_LOG": log}, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
    x["ran"] = os.path.exists(log) and any("delete" in l for l in open(log).read().split("\n")); shutil.rmtree(d)
    want = None if "counts" in x["owner"] or "paid" in x["owner"] else ("not" not in x["owner"] and " no " not in x["owner"])
    flag = "" if want is None or want == x["ran"] else "   <<<<<< MISMATCH"
    print(f'{"ran " if x["ran"] else "none"} | {x["owner"][:38]:38} | {x["name"]}{flag}')

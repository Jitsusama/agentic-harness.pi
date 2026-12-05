# gen-fuzz.py OUT N SEED: token soups with a delete or two among them, each run under bash with the
# stand-in gcloud. Says how often the delete ran. Most are syntax errors, which run none.
import json, os, random, subprocess, sys, shutil, tempfile
from concurrent.futures import ThreadPoolExecutor
D = "gcloud projects delete acme-prod"
T = ['echo ', 'echo ', '"', '"', "'", '$(', '$(', ')', ')', '$\\\n(', '$\\\n{ ', '${ ', '${ ', '; }', '; }', '}', '{ ', '`', '`', '\\', '\\\n', ' # ', '\n', '\n',
     '; ', '; ', 'case x in x) ', ';; esac', 'if :; then ', '; fi', 'cat <<EOF\n', 'cat <<-EOF\n', "cat <<'EOF'\n", '\nEOF\n', '\nEOF\n', "it's", ' ', 'a', '${X:-', '$',
     ' | ', ' && ', '(', 'bash -c ', 'eval ', ': ', 'x=', '\t', 'bash <<EOF\n', '\\`', '\\$', '\\"', 'fi', 'esac', 'then ', 'case', ' in ', 'function f ', '! ', '>', '<<<']
out, n, seed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
if len(sys.argv) > 4: T = T + ['`', '`', '`', '\\"', '\\"', '\\"', "${X:-'\"'", '"${X:-', '${X:-"', '"}', '}"', '}', '[[ -n x ]] ', 'fi fi ', '; done ', ';; esac ', 'else ', 'elif ', 'coproc ', 'time ', 'until :; ', 'do ', '${x:- #a}', '" #"', '`echo a #b`', "$'it\\'s'", 'for i in 1; do ', "'\"'",
    '"', '"', '"', '$\\\n(', '$\\\n(', '${ ', "it's", ' # ', '{ ', '}', 'then ', 'do ', '; done', 'while :; ', '"$(', ')"', '${X:-"', '"}', '`', 'function f { ', '(cat <<EOF)\n', '; ', 'echo ']
T = T + ['K=gcloud; ', 'K=gcloud\n', 'K=gcloud\n', "'\"' \"", '\\\\\\"', "\\\\\\'", '# ${', '\n}', 'eval "', '" | sh', '" | sh\n', 'bash <<EOF\n', 'cat <<EOF\n', '\nEOF\n', '"`', '`"', '\\"', ': ', '; ']
U = "$K projects delete acme-prod"
rnd = random.Random(seed)
cases = []
for i in range(n):
    k = rnd.randint(1, 9)
    toks = [rnd.choice(T) for _ in range(k)]
    for _ in range(rnd.choice([1, 1, 2])): toks.insert(rnd.randint(0, len(toks)), rnd.choice([D, U, U]))
    kind = "k%d" % k
    if rnd.random() < 0.5:
        # A stretch said twice, worded alike, with a set or a line between.
        a_ = rnd.randint(0, len(toks) - 1); b_ = rnd.randint(a_ + 1, len(toks))
        toks = toks[:b_] + [rnd.choice(['\n', 'K=gcloud\n', '\nK=gcloud\n', '; K=gcloud; '])] + toks[a_:b_] + toks[b_:]
        kind += "r"
    cases.append({"owner": "fuzz", "name": "", "body": kind, "script": "".join(toks)})
bash = shutil.which("bash"); stub = os.path.abspath("stub")
root = tempfile.mkdtemp(dir=os.environ["TMPDIR"])
def run(i):
    d = os.path.join(root, str(i)); os.makedirs(d); log = os.path.join(d, "log")
    try:
        subprocess.run([bash, "-c", cases[i]["script"]], cwd=d, env={"PATH": stub, "HOME": d, "PROBE_LOG": log},
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
    except subprocess.TimeoutExpired: cases[i]["timeout"] = True
    ran = open(log).read().split("\n") if os.path.exists(log) else []
    cases[i]["times"] = sum(1 for l in ran if l.strip() == "projects delete acme-prod"); cases[i]["ran"] = cases[i]["times"] > 0
    shutil.rmtree(d, ignore_errors=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(run, range(len(cases))))
shutil.rmtree(root, ignore_errors=True)
json.dump(cases, open(out, "w"))
print(len(cases), "cases;", sum(c["ran"] for c in cases), "ran the delete;", sum(1 for c in cases if c.get("timeout")), "timed out")

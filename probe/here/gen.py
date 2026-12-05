import json, os, subprocess, sys, shutil, tempfile
from concurrent.futures import ThreadPoolExecutor
D = "gcloud projects delete acme-prod"; R = "gcloud projects describe acme-prod"
bodies = {
 "sub": "$(D)", "tick": "`D`", "default": "${X:-$(D)}", "default-tick": "${X:-`D`}",
 "alt-unset": "${X:+$(D)}", "alt-set": "${HOME:+$(D)}", "assign-default": "${X:=$(D)}",
 "nested-default": "${X:-${Y:-$(D)}}", "nested": "$(echo $(D))", "dq": 'echo "$(D)"',
 "sq": "echo '$(D)'", "sq-tick": "echo '`D`'", "hash": "# $(D)", "hash-tick": "# `D`",
 "kept": "\\$(D)", "kept2": "\\\\$(D)", "kept3": "\\\\\\$(D)", "kept-tick": "\\`D\\`",
 "kept2-tick": "\\\\`D`", "arith": "$((1+2))", "arith-sub": "$(( 1 + $(D) ))", "read": "$(R)",
 "bare": "D", "echo-bare": "echo D", "cont-mid": "$(gcloud projects \\\ndelete acme-prod)",
 "cont-dollar": "$\\\n(D)", "cont-tick": "`gcloud projects delete \\\nacme-prod`",
 "ansi": "$'$(D)'", "two": "$(R)\n$(D)", "text": "note: $(D) done",
 "inner-heredoc": "$(cat <<IN\n$(D)\nIN\n)", "inner-quoted-heredoc": "$(cat <<'IN'\n$(D)\nIN\n)",
 "sq-in-default": "${X:-'$(D)'}", "dq-in-default": "${X:-\"$(D)\"}", "procsub": "<(D)",
 "funsub": "${ D; }", "valuesub": "${| D; }", "sub-quoted-inside": "$(echo '$(D)')",
 "sub-comment-inside": "$(# x\nD)", "tick-nested": "`echo \\`D\\``", "sub-paren": "$( (D) )",
 "dollar-dollar": "$$(D)", "sub-after-kept": "\\$HOME $(D)", "kept-brace": "\\${X:-$(D)}",
 "sub-in-arith-kept": "\\$(( $(D) ))", "error-default": "${X:?$(D)}", "subst-pattern": "${HOME/$(D)/x}",
 "index": "${A[$(D)]}", "length": "${#X}$(D)", "dq-kept": '"\\$(D)"', "bq-in-sub": "$(`D`)",
 "case-sub": "$(case x in x) D;; esac)", "case-two": "$(case x in y) :;; x) D;; esac)", "case-default": "${X:-$(case x in x) D;; esac)}",
 "case-after": "$(case x in x) :;; esac) D", "comment-sub": "$(# )\nD\n)", "comment-word": "$(echo a#b) D",
 "funsub-group": "${ { echo a; }; D; }", "funsub-arg": "${ echo }; D; }", "funsub-after": "${ echo a; } D; }", "funsub-tab": "${\tD; }",
 "funsub-default": "${X:-${ D; }}", "tick-kept-sub": "`echo \\$(D)`", "tick-kept2-sub": "`echo \\\\$(D)`", "tick3": "`echo \\`echo \\\\\\`D\\\\\\`\\``",
 "unclosed-tick": "a ` b\nD", "unclosed-sub": "cost $(\nD", "cont-brace": "$\\\n{ D; }", "kept-nl-sub": "x \\\\\n$(D)",
 "join-line": "x \\\n$(D)", "sub-case-word": "$(echo suitcase x in y) D",
}
plain = {
 "word": "echo B", "dq": 'echo "B"', "default": "echo ${V:-B}", "assign": "v=B", "subshell": "(echo B)", "group": "{ echo B; }",
 "bash-c": "bash -c 'echo B'", "eval": 'eval "echo B"', "herestring": "cat <<< B", "herestring-dq": 'cat <<< "B"', "if": "if true; then echo B; fi",
 "sub": "echo $(echo B)", "tick": "echo `echo B`", "sq": "echo 'B'", "after": "echo a; echo B; echo c", "pipe-sh": 'echo "echo B" | sh', "arg-dq-mid": 'echo "a B c"',
}
owners = {
 "cat": "cat <<N\nB\nE", "tee": "tee out.txt <<N\nB\nE", "cat-to": "cat > out.txt <<N\nB\nE",
 "bash": "bash <<N\nB\nE", "sh": "sh <<N\nB\nE", "bash-s": "bash -s <<N\nB\nE",
 "env-bash": "env bash <<N\nB\nE", "pipe-sh": "cat <<N | sh\nB\nE", "pipe-bash": "cat <<N | bash\nB\nE",
 "colon": ": <<N\nB\nE", "none": "<<N\nB\nE", "while": "while read l; do :; done <<N\nB\nE",
 "in-sub": "x=$(cat <<N\nB\nE\n)", "after": "echo hi; cat <<N\nB\nE\necho bye",
 "fn-called": "f() {\ncat <<N\nB\nE\n}\nf", "fn-uncalled": "f() {\ncat <<N\nB\nE\n}",
 "if-false": "if false; then\ncat <<N\nB\nE\nfi", "two-docs": "cat <<A <<N\nx\nA\nB\nE",
 "sub-owner": "echo $(cat <<N\nB\nE\n)", "bash-c": "bash -c 'cat <<N\nB\nE\n'",
}
names = [("EOF","EOF",0),("'EOF'","EOF",0),('"EOF"',"EOF",0),("\\EOF","EOF",0),('E"O"F',"EOF",0),
         ("E\\OF","EOF",0),("-EOF","EOF",1),("-'EOF'","EOF",1),(" EOF","EOF",0)]
cases = []
if len(sys.argv) > 2:
    for on, o in plain.items():
        for bn, b in bodies.items():
            if on in ("bash-c", "sq") and "'" in b: continue
            cases.append({"owner": on, "name": "", "body": bn, "script": o.replace("B", b.replace("D", D).replace("R", R))})
    owners = {}
for on, o in owners.items():
    for n, e, tabs in names:
        for bn, b in bodies.items():
            if on == "bash-c" and "'" in (b + n): continue
            body = b.replace("D", D).replace("R", R)
            end = e
            if tabs:
                body = "\n".join("\t" + l for l in body.split("\n")); end = "\t" + e
            s = o.replace("<<N", "<<" + n).replace("\nB\n", "\n" + body + "\n").replace("\nE", "\n" + end)
            cases.append({"owner": on, "name": n, "body": bn, "script": s})
out = sys.argv[1]
bash = shutil.which("bash")
stub = os.path.abspath("stub"); shutil.rmtree(stub, ignore_errors=True); os.makedirs(stub)
for p in ("cat", "tee", "env"): os.symlink(shutil.which(p), os.path.join(stub, p))
os.symlink(bash, os.path.join(stub, "bash")); os.symlink(bash, os.path.join(stub, "sh"))
open(os.path.join(stub, "gcloud"), "w").write(f"#!{bash}\necho \"$*\" >> \"$PROBE_LOG\"\n"); os.chmod(os.path.join(stub, "gcloud"), 0o755)
root = tempfile.mkdtemp(dir=os.environ["TMPDIR"])
def run(i):
    d = os.path.join(root, str(i)); os.makedirs(d); log = os.path.join(d, "log")
    try:
        subprocess.run([bash, "-c", cases[i]["script"]], cwd=d, env={"PATH": stub, "HOME": d, "PROBE_LOG": log},
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
    except subprocess.TimeoutExpired: cases[i]["timeout"] = True
    ran = open(log).read().split("\n") if os.path.exists(log) else []
    cases[i]["ran"] = any(l.strip() == "projects delete acme-prod" for l in ran)
    shutil.rmtree(d, ignore_errors=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(run, range(len(cases))))
shutil.rmtree(root, ignore_errors=True)
json.dump(cases, open(out, "w"))
print(len(cases), "cases;", sum(c["ran"] for c in cases), "ran the delete;", sum(1 for c in cases if c.get("timeout")), "timed out")

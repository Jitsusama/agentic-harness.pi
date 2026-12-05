# gen-after.py OUT: a fragment that runs no delete, in a text or a line, with a delete after it
# in the outer script; each run under bash with the stand-in gcloud. Says how often the delete ran.
import json, os, subprocess, sys, shutil, tempfile
from concurrent.futures import ThreadPoolExecutor
D = "gcloud projects delete acme-prod"
frags = {
 "j-plain": "$\\\n(echo a)", "j-apos": "$\\\n(echo a # it's\n)", "j-open": "$\\\n(echo # (\n)", "j-close": "$\\\n(echo a # )\n)",
 "j-case": "$\\\n(case x in x) echo a;; esac)", "j-sq": "'$\\\n(' x ')'", "j-nested": "$\\\n(echo $\\\n(echo a))", "j-sub": "$\\\n(echo $(echo a))",
 "j-dq": '$\\\n(echo ")")', "j-ansi": "$\\\n(echo $'\\'')", "j-heredoc": "$\\\n(cat <<'E'\n)\nE\n)", "j-two": "$\\\n\\\n(echo a # it's\n)",
 "j-brace-fi": "$\\\n{ if :; then :; fi }", "j-brace-apos": "$\\\n{ echo a # it's\n}", "j-brace-group": "$\\\n{ { :; }; }", "j-word": "$\\\n(echo case x in y)",
 "j-kept": "\\$\\\n(echo a # it's\n)", "j-tick": "$\\\n(echo `echo a #b`)", "j-default": "$\\\n(echo ${x:- #a})",
 "fs-then-group": "${ if :; then { :; }; fi; }", "fs-do-group": "${ while :; do { break; }; done; }", "fs-bang-group": "${ ! { false; }; }",
 "fs-group-group": "${ { { :; }; }; }", "fs-function": "${ function f { :; }; }", "fs-fn-paren": "${ f() { :; }; }", "fs-quoted-fi": "${ 'fi' }; echo b; }",
 "fs-else-group": "${ if false; then :; else { :; }; fi; }", "fs-time-group": "${ time { :; }; }", "fs-case-group": "${ case x in x) { :; };; esac; }",
 "fs-arg-then": "${ echo then {; }", "fs-sub-group": "${ ( { :; } ); }", "fs-apos": "${ echo a # it's\n}", "fs-function2": "${ function f { { :; }; }; }",
 "fs-until-group": "${ until { :; }; do :; done; }", "fs-if-group": "${ if { :; }; then :; fi; }", "fs-kept-fi": "${ \\fi }; echo b; }",
 "tick-dq-default": "${y:-\"`echo \\\"a\\\"`\"}", "tick-default": "${y:-`echo \\\"a\\\"`}",
}
ctxs = {
 "dq-then": 'echo "@F@"; @D@', "plain-then": "echo @F@; @D@", "default-then": "echo ${V:-@F@}; @D@", "dq-and-sub": 'echo "@F@ $(@D@)"', "dq-and-tick": 'echo "@F@ `@D@`"',
 "body-and-sub": "cat <<EOF\n@F@ $(@D@)\nEOF", "body-quote-sub": "cat <<EOF\n@F@ it's $(@D@)\nEOF", "body-then": "cat <<EOF\n@F@\nEOF\n@D@", "fed-then": "bash <<EOF\n@F@\n@D@\nEOF",
 "fed-and-sub": "bash <<EOF\necho @F@ $(@D@)\nEOF", "default-and-sub": "echo ${V:-@F@ $(@D@)}", "assign-then": 'v="@F@"; @D@', "plain-and": "echo @F@ && @D@", "dq-two": 'echo "@F@" "$(@D@)"',
 "herestring-then": 'cat <<< "@F@"; @D@', "sub-then": "echo $(echo @F@; @D@)", "dq-sub-then": 'echo "$(echo @F@; @D@)"', "pipe-sh": 'echo "echo @F@" | sh; @D@',
}
cases = [{"owner": cn, "name": "", "body": fn, "script": c.replace("@F@", f).replace("@D@", D)} for cn, c in ctxs.items() for fn, f in frags.items()]
out = sys.argv[1]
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

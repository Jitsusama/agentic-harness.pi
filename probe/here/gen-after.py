# gen-after.py OUT: a fragment that runs no delete, in a text or a line, with a delete after it
# in the outer script; each run under bash with the stand-in gcloud. Says how often the delete ran.
import json, os, subprocess, sys, shutil, tempfile
from concurrent.futures import ThreadPoolExecutor
D = "gcloud projects delete acme-prod"
frags = {
 "default-hash": "$(echo ${x:- #a})", "default-hash2": "$(echo ${x:-a #b})", "pattern-hash": "$(echo ${x/ #/y})",
 "ticks-hash": "$(echo `echo a #b`)", "case-word": "$(echo case x in y)", "case-word2": "$(echo a; echo case x in y)",
 "case-real": "$(case x in x) echo a;; esac)", "case-paren": "$(case x in (x) echo a;; esac)", "case-two": "$(case x in y) :;; x) echo a;; esac)",
 "case-nl": "$(case x\nin x) echo a;; esac)", "case-esac-arg": "$(case x in x) echo esac;; esac)", "case-empty": "$(case x in esac)",
 "case-then": "$(if true; then case x in x) echo a;; esac; fi)", "case-nested": "$(case x in x) case y in y) echo a;; esac;; esac)",
 "comment-nl": "$(echo a # x)\n)", "comment-quote": "$(echo a # it's\n)", "comment-tick": "$(echo a # `\n)", "word-hash": "$(echo a#b)",
 "arg-count": "$(echo $#)", "len": "$(echo ${#x})", "arith": "$(echo $(( 1 + 2 )))", "quoted-paren": "$(echo ')')", "dq-paren": '$(echo ")")',
 "kept-paren": "$(echo \\))", "sub-sub": "$(echo $(echo a))", "subshell": "$( (echo a) )", "tick": "`echo a`", "tick-nested": "`echo \\`echo a\\``",
 "funsub": "${ echo a; }", "funsub-value": "${| REPLY=a; }", "funsub-fi": "${ if true; then echo a; fi }", "funsub-done": "${ for i in 1; do echo a; done }",
 "funsub-esac": "${ case x in x) echo a;; esac }", "funsub-paren": "${ (echo a) }", "funsub-group": "${ { echo a; } }", "funsub-kept": "${ echo \\}; }",
 "funsub-dq": '${ echo "}"; }', "funsub-sq": "${ echo '}'; }", "funsub-arg": "${ echo }; echo b; }", "funsub-fi-arg": "${ echo fi }; echo b; }",
 "funsub-nested": "${ echo ${ echo a; }; }", "funsub-sub": "${ echo $(echo a); }", "funsub-nl": "${\necho a\n}", "funsub-amp": "${ echo a & }",
 "funsub-word": "${ echo a}; }", "param": "${x:-a}", "param-sub": "${x:-$(echo a)}", "param-brace": "${x:-}}", "join-sub": "$\\\n(echo a)", "join-brace": "$\\\n{ echo a; }",
 "join-in-brace": "${\\\n echo a; }", "heredoc-paren": "$(cat <<'E'\n)\nE\n)", "heredoc-in": "$(cat <<E\na\nE\n)", "ansi-quote": "$(echo $'\\'')",
 "case-comment": "$(case x in # )\n x) echo a;; esac)", "sub-comment-case": "$(# case x in\necho a)", "funsub-comment": "${ echo a # }\n}",
 "funsub-heredoc": "${ cat <<E\n}\nE\n}", "case-fall": "$(case x in x) :;& y) echo a;; esac)", "select": "$(for case in a; do echo $case; done)",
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

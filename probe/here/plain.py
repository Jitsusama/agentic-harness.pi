import json, os, subprocess, shutil, sys, tempfile
D = "gcloud projects delete acme-prod"
rows = {
 "plain funsub": "echo ${ D; }", "plain valuesub": "echo ${| D; }", "dq funsub": 'echo "${ D; }"',
 "plain nested ticks": "echo `echo \\`D\\``", "dq nested ticks": 'echo "`echo \\`D\\``"',
 "plain cont-dollar": "echo $\\\n(D)", "dq cont-dollar": 'echo "$\\\n(D)"',
 "plain dollar-dollar": "echo $$(D)", "dq dollar-dollar": 'echo "$$(D)"',
 "heredoc funsub": "cat <<EOF\n${ D; }\nEOF", "heredoc nested ticks": "cat <<EOF\n`echo \\`D\\``\nEOF",
 "heredoc cont-dollar": "cat <<EOF\n$\\\n(D)\nEOF", "heredoc dollar-dollar": "cat <<EOF\n$$(D)\nEOF",
 "heredoc sub writes script": "bash <<EOF\n$(echo '$(D)')\nEOF", "plain sub writes script": "bash -c \"$(echo 'D')\"",
 "heredoc cont in name line": "cat <<EOF\nx\\\nEOF\n$(D)\nEOF",
 "fn cont-dollar": "f() {\ncat <<EOF\n$\\\n(D)\nEOF\n}",
}
bash = shutil.which("bash"); stub = os.path.abspath("stub"); out = []
for k, s in rows.items():
    s = s.replace("D", D); d = tempfile.mkdtemp(dir=os.environ["TMPDIR"]); log = d + "/log"
    subprocess.run([bash, "-c", s], cwd=d, env={"PATH": stub, "HOME": d, "PROBE_LOG": log}, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20)
    out.append({"owner": k, "name": "", "body": "", "script": s, "ran": os.path.exists(log) and "projects delete acme-prod" in open(log).read()}); shutil.rmtree(d)
json.dump(out, open("plain.json", "w"))

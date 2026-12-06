# brk-apply.py LIST.py NAME: applies, in the folder it stands in, the one break of LIST.py whose name starts with NAME and a blank.
import sys
src = open(sys.argv[1]).read()
head = src[: src.index("\nimport os, re")]
ns = {"sys": type("S", (), {"argv": ["x", "0", "1"]})}
exec(head.replace("import subprocess, sys\n", ""), ns)
hit = [b for b in ns["B"] if b[0].startswith(sys.argv[2] + " ")]
assert len(hit) == 1, hit
name, f, a, b = hit[0]
s = open(f).read()
assert s.count(a) == 1, (name, s.count(a))
open(f, "w").write(s.replace(a, b))
print("applied", name)

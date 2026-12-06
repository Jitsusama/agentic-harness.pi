# mkx.py N KEY [LIST]: remakes probe/xN/lib as followup's lib with the break of LIST (default brk-late2) whose name starts with KEY applied.
import shutil, sys, os
lane="/world/trees/wcjqsg-1205124927-1765835e/"
n, want = sys.argv[1], sys.argv[2]
name = sys.argv[3] if len(sys.argv) > 3 else "brk-late2"
src=open(lane+".tmp/"+name+".py").read().split("\n")
out=[]
for at,l in enumerate(src):
    if "sys.argv" in l and not l.startswith("import"): continue
    out.append(l)
    if l.strip()=="]":
        out+=[x for x in src[at+1:at+3] if "brk-fix" in x or x.startswith("B=fixed")]
        break
ns={}
exec("\n".join(out),ns)
found=[t for t in ns["B"] if t[0].split()[0]==want]
assert len(found)==1, (want, len(found))
_, f, a, b = found[0]
d=lane+"probe/x"+n
shutil.rmtree(d, ignore_errors=True)
shutil.copytree(lane+"followup/lib", d+"/lib")
text=open(d+"/"+f).read()
assert text.count(a)==1, text.count(a)
open(d+"/"+f,"w").write(text.replace(a,b))
print("x"+n, found[0][0])

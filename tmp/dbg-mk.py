import sys,shutil,os
d=sys.argv[1]; src=sys.argv[2]
root="/world/trees/wcjqsg-1205124927-1765835e/"
dst=root+"probe/"+d+"/lib"
shutil.rmtree(dst,ignore_errors=True); shutil.copytree(root+src+"/lib",dst)
p=dst+"/core/internal/guardian/cloud-scripts.ts"
s=open(p).read()
a="""			if (past) {
				left(run.path);"""
assert s.count(a)==1
s=s.replace(a,"""			if (past) {
				console.error("PAST", run.path, "guess", guess, JSON.stringify(count), "placed", placed, "known", known, "deep", deep);
				left(run.path);""")
a="""			const seen = tried.has(key) || alone.has(what) || alone.has(mere);"""
assert s.count(a)==1
s=s.replace(a,a+"""
			console.error("RUN", depth, run.path, "guess", guess, "seen", seen, "gone", gone);""")
a="""			tried.add(as);
			if (known !== undefined) elsewhere += 1;"""
assert s.count(a)==1
s=s.replace(a,a+"""
			console.error("FIRST turn", turn, run.path, "beside", other);""")
a="function judgedThrough("
i=s.index(a); j=s.index("{\n",s.index("):",i))
s=s[:j+2]+'	console.error("PASS", JSON.stringify([...arguments].slice(4)));\n'+s[j+2:]
open(p,"w").write(s)

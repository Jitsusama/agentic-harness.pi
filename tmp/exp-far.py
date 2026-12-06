import subprocess,statistics
S='brk7/lib/core/internal/guardian/cloud-shell.ts'
src=open(S).read()
V={
 'v0 head':[],
 'v1 no add at depth 0':[('if (!hands) past.plain.add(command);','if (!hands && depth > 0) past.plain.add(command);')],
 'v2 no has, no add at depth 0':[('if (!hands) past.plain.add(command);','if (!hands && depth > 0) past.plain.add(command);'),('if (past.plain.has(command)) continue;','if (depth > 0 && past.plain.has(command)) continue;')],
 'v3 group only braced':[('\t\t\tthis.group.word(this.text, this.quoted);','\t\t\tif (this.braced) this.group.word(this.text, this.quoted);'),('\t\tthis.group.clear();','\t\tif (this.braced) this.group.clear();')],
 'v5 all':[('if (!hands) past.plain.add(command);','if (!hands && depth > 0) past.plain.add(command);'),('if (past.plain.has(command)) continue;','if (depth > 0 && past.plain.has(command)) continue;'),('\t\t\tthis.group.word(this.text, this.quoted);','\t\t\tif (this.braced) this.group.word(this.text, this.quoted);'),('\t\tthis.group.clear();','\t\tif (this.braced) this.group.clear();')],
}
try:
    for name,subs in V.items():
        s=src
        for a,b in subs:
            assert s.count(a)==1,(name,a); s=s.replace(a,b)
        open(S,'w').write(s)
        r=subprocess.run(['node','--disable-warning=MODULE_TYPELESS_PACKAGE_JSON','--stack-size=4000','cost-far.mts','brk7','6'],capture_output=True,text=True)
        t=[int(x) for x in r.stdout.strip().splitlines()[-1].split('cpu ms')[1].split()]
        print(name,'min',min(t),'med',statistics.median(t),t)
finally:
    open(S,'w').write(src)
r=subprocess.run(['node','--disable-warning=MODULE_TYPELESS_PACKAGE_JSON','--stack-size=4000','cost-far.mts','h3-f84','6'],capture_output=True,text=True)
t=[int(x) for x in r.stdout.strip().splitlines()[-1].split('cpu ms')[1].split()]
print('base','min',min(t),'med',statistics.median(t),t)

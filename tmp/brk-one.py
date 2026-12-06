# brk-one.py ROOT NAME: applies the one named break of breaks16 to ROOT (a plain copy), for a look by hand.
import sys, os
tmp=os.path.dirname(os.path.abspath(__file__))
root, want = sys.argv[1], sys.argv[2]
src=open(os.path.join(tmp,'breaks16.py')).read()
env={'__file__': os.path.join(tmp,'breaks16.py')}
old=sys.argv; sys.argv=['x','check',root]
try:
    exec(src[:src.index("\nif check:")], env)
finally:
    sys.argv=old
for name,f,a,b in env['B']:
    if name.split()[0]==want:
        f=env['where'](f,a)
        if f is None: continue
        s=open(f).read(); open(f,'w').write(s.replace(a,b)); print("applied", name, "to", f)

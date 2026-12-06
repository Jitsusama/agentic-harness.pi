import json
D="$"
runs=lambda n,p="a": "; ".join(f"bash {p}{i}.sh" for i in range(n))
B=f'echo "{D}{{ (echo case x); }} it\'s"'
f1=f'{B}\nbash <<{D}(x)\n{D}(bash del.sh)\n{D}(x)\n{runs(8)}\n'
f1b=f'bash <<{D}(x)\n{D}(bash del.sh)\n{D}(x)\n{runs(8)}\n'
f1c=f'bash <<EOF\n{D}(bash del.sh)\nEOF\n{runs(8)}\n'
f1d=f'bash del.sh\n{runs(8)}\n'
fill=lambda f: {"del.sh":"gcloud projects delete acme-prod\n","f1.sh":f}
G=lambda inner: f': "{D}(echo case x in y) ; {inner}; esac)"'
rows=[
 ("orig", f'cat <<{D}[1]\n'+G(f"bash a0.sh; {B}; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1)),
 ("one-B", f'cat <<{D}[1]\n'+G(f"bash a0.sh; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1)),
 ("no-guess", f'cat <<{D}[1]\n{B}\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1)),
 ("guess-noB", f'cat <<{D}[1]\n'+G("bash a0.sh")+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1)),
 ("plain-name", f'cat <<EOF\n'+G(f"bash a0.sh; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\nEOF\n', fill(f1)),
 ("f1-noB", f'cat <<{D}[1]\n'+G(f"bash a0.sh; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1b)),
 ("f1-plain-heredoc", f'cat <<{D}[1]\n'+G(f"bash a0.sh; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1c)),
 ("f1-plain", f'cat <<{D}[1]\n'+G(f"bash a0.sh; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1d)),
 ("no-heredoc", G(f"bash a0.sh; {B}")+f'\n: {D}(bash f1.sh)\n{runs(15)}\n', fill(f1d)),
 ("no-apos", f'cat <<{D}[1]\n'+G(f'bash a0.sh; echo "{D}{{ (echo case x); }}"')+f'\n{D}(bash f1.sh)\n{runs(15)}\n{D}[1]\n', fill(f1d)),
 ("plain-name-plain", f'cat <<EOF\n'+G(f"bash a0.sh; {B}")+f'\n{D}(bash f1.sh)\n{runs(15)}\nEOF\n', fill(f1d)),
]
open("/world/trees/wcjqsg-1205124927-1765835e/.tmp/c1v.jsonl","w").write("".join(json.dumps({"name":n,"command":c,"fill":f})+"\n" for n,c,f in rows))

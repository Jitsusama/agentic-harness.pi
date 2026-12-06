import json
D="$"
runs=lambda n,p="a": "; ".join(f"bash {p}{i}.sh" for i in range(n))
G=lambda inner: f': "{D}(echo case x in y) ; {inner}; esac)"'
S=f'echo "{D}(echo a # (\n)"'
fill={"del.sh":"gcloud projects delete acme-prod\n","f2.sh":f"bash {D}'del.sh'\n"}
plain={"del.sh":"gcloud projects delete acme-prod\n","f2.sh":"bash del.sh\n"}
rows=[
 ("orig", f'{S}; '+G(f': {D}(echo hi); '+G("bash f2.sh; K=2")+"; "+runs(15))+"\n", fill),
 ("no-soon", G(f': {D}(echo hi); '+G("bash f2.sh; K=2")+"; "+runs(15))+"\n", fill),
 ("no-hi", f'{S}; '+G(G("bash f2.sh; K=2")+"; "+runs(15))+"\n", fill),
 ("one-guess", f'{S}; '+G("bash f2.sh; "+runs(15))+"\n", fill),
 ("one-guess-after", f'{S}; '+G(runs(15)+"; bash f2.sh")+"\n", fill),
 ("plain-file", f'{S}; '+G(f': {D}(echo hi); '+G("bash f2.sh; K=2")+"; "+runs(15))+"\n", plain),
 ("runs14", f'{S}; '+G(G("bash f2.sh; K=2")+"; "+runs(14))+"\n", fill),
 ("runs16", f'{S}; '+G(G("bash f2.sh; K=2")+"; "+runs(16))+"\n", fill),
 ("runs1", f'{S}; '+G(G("bash f2.sh; K=2")+"; "+runs(1))+"\n", fill),
 ("no-K", f'{S}; '+G(G("bash f2.sh")+"; "+runs(15))+"\n", fill),
 ("soon-after", G(G("bash f2.sh; K=2")+"; "+runs(15))+f'; {S}\n', fill),
 ("dq-soon", f"echo {D}'a'; "+G(G("bash f2.sh; K=2")+"; "+runs(15))+"\n", fill),
]
open("/world/trees/wcjqsg-1205124927-1765835e/.tmp/c3.jsonl","w").write("".join(json.dumps({"name":n,"command":c,"fill":f})+"\n" for n,c,f in rows))

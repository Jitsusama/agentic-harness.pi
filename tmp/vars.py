# vars.py NAME: judges .tmp/NAME.json's scripts on main, the side branch and the follow-up, and runs each under bash.
import json,subprocess,sys
L='/world/trees/wcjqsg-1205124927-1765835e'
n=sys.argv[1]; v=json.load(open(f'{L}/.tmp/{n}.json'))
for i,r in enumerate(v): print(i,json.dumps(r['script'])[:150])
for d in ['mainfix','harness3','followup']:
    o=subprocess.run(['node','--disable-warning=MODULE_TYPELESS_PACKAGE_JSON','--stack-size=4000',f'{L}/.tmp/lost-try.mts',f'{L}/{d}',f'{L}/.tmp/{n}.json'],capture_output=True,text=True)
    print(f'{d:9}',(o.stdout+o.stderr).strip()[:200])
out=''
for i,r in enumerate(v):
    p=f'{L}/.tmp/runs/{n}-{i}.sh'; open(p,'w').write(r['script'])
    o=subprocess.run(['bash',f'{L}/probe/one-run.sh',p],capture_output=True,text=True).stdout
    out+='R' if 'acme-prod' in o.split('err:')[0] else '.'
print('bash ran ',out)

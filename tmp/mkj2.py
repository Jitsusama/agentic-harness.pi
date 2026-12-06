import json
BS="\\"
DEL="gcloud projects delete acme-prod"
rows=[
 ("echo-args", f"echo a {BS}\n{DEL}\n"),
 ("cat-args", f"cat a {BS}\n{DEL}\n"),
 ("cat-lt", f"cat <<\n{DEL}\n"),
 ("cat-lt-args", f"cat << {DEL}\n"),
 ("cat-x-args", f"cat x {DEL}\n"),
 ("cat-lt-bs", f"cat <<{BS} {DEL}\n"),
]
open("/world/trees/wcjqsg-1205124927-1765835e/.tmp/cj2.jsonl","w").write("".join(json.dumps({"name":n,"command":c,"fill":{}})+"\n" for n,c in rows))

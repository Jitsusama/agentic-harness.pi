import json
D="$"; BS="\\"
DEL="gcloud projects delete acme-prod"
rows=[
 ("tick-joined", f"`a`gcloud <<{BS}\n{DEL}\n"),
 ("var-joined", f"X=gcl\n{D}{{X}}oud <<{BS}\n{DEL}\n"),
 ("sub-joined", f"{D}(echo gcloud) <<{BS}\n{DEL}\n"),
 ("cat-joined", f"cat <<{BS}\n{DEL}\n"),
 ("cat-joined-body", f"cat <<{BS}\n{DEL}\nbody\ngcloud\n"),
 ("echo-args", f"echo a {BS}\n{DEL}\n"),
 ("eof-joined", f"{D}(echo gcloud) <<EOF{BS}\n{DEL}\n"),
 ("sub-words", f"{D}(echo gcloud) projects <<{BS}\ngcloud delete acme-prod\n"),
 ("two-joins", f"`a`gcloud <<{BS}\n{BS}\n{DEL}\n"),
 ("join-mid", f"`a`gcloud <<gc{BS}\nloud projects delete acme-prod\n"),
 ("join-then-more", f"`a`gcloud <<{BS}\ngcloud projects delete acme-prod; echo hi\n"),
 ("join-dash", f"`a`gcloud <<-{BS}\n{DEL}\n"),
 ("join-blank", f"`a`gcloud << {BS}\n{DEL}\n"),
 ("tick-plain", f"`a`{DEL}\n"),
 ("joined-second", f"`a`gcloud <<{BS}\necho hi; {DEL}\n"),
 ("joined-line2", f"`a`gcloud <<{BS}\necho\n{DEL}\necho\n"),
]
open("/world/trees/wcjqsg-1205124927-1765835e/.tmp/cj.jsonl","w").write("".join(json.dumps({"name":n,"command":c,"fill":{}})+"\n" for n,c in rows))

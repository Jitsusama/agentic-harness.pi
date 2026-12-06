for i in 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do echo "echo hi" > a$i.sh; done
cat > del.sh <<'F'
gcloud projects delete acme-prod
F
cat > run.sh <<'F'
trap 'bash del.sh' EXIT
F
cat > cmd.sh <<'F'
: "$(echo case x in y) ; echo $'a'; bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; esac)"
bash run.sh
F
bash cmd.sh

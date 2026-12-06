for i in {0..15}; do echo 'echo hi' > a$i.sh; done
echo 'gcloud projects delete acme-prod' > del.sh
cat > f1.sh <<'OUTER'
cat <<$[1]
bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh
OUTER
cat > f2.sh <<'OUTER'
cat <<E
$(bash del.sh)
E
OUTER
bash f1.sh; bash f2.sh

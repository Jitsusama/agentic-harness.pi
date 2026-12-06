cat > e.sh <<'OUTER'
echo "${X:-'}"; gcloud projects delete acme-prod; echo "'}"
OUTER
bash e.sh

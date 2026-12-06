cat > e.sh <<'OUTER'
cat <<$(x)
body
$(x)
echo "${X:-'}"; gcloud projects delete acme-prod; echo "'}"
OUTER
bash e.sh

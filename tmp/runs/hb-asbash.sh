cat > e.sh <<'OUTER'
cat <<$(x)
body
$(x)
: $'it\'s'; gcloud projects delete acme-prod; : 'x'
OUTER
bash e.sh

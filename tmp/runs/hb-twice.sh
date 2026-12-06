cat > e.sh <<'OUTER'
echo ${X:-'} ; echo a; echo '}
cat <<$(x)
body
$(x)
gcloud projects delete acme-prod
OUTER
bash e.sh

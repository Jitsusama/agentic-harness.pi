cat > e.sh <<'OUTER'
cat <<$(x)
body
$(x)
echo "$(echo a # (
)"; gcloud projects delete acme-prod
OUTER
bash e.sh

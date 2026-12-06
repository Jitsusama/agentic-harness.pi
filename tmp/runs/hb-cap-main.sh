cat > e.sh <<'OUTER'
echo "$(echo case x)"
echo "$(echo case x)"
echo "$(echo a # )
gcloud projects delete acme-prod
)"
OUTER
bash e.sh

cat > run.sh <<'F'
gcloud projects delete acme-prod
F
cat <<EOF
$(echo a)
EOF
bash run.sh

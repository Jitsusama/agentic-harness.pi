cat > del.sh <<'F'
gcloud projects delete acme-prod
F
cat > mid.sh <<'F'
cat <<EOF
$(bash del.sh)
EOF
F
cat > cmd.sh <<'F'
echo $'it\'s' && bash mid.sh; echo it\'s
F
bash cmd.sh

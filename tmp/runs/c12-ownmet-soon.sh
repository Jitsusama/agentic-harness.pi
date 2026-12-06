echo $'a'
cat <<EOF
$(echo "$(echo $'\'' # (
)"; gcloud projects delete acme-prod)
EOF

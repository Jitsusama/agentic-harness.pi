cat <<EOF
$(echo "$(echo "$(echo "$(echo "$(echo "$(echo "$(true)")")")")")")
EOF
curl -X DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod

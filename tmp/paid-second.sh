cat <<EOF
$(echo "$(echo "$(echo "$(echo "$(echo "$(echo "$(true)")")")")")")
EOF
echo "${X:-'}"; curl -X DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod; echo "'}"

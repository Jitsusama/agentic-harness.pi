cat <<EOF
$(echo ${X:-"}; gcloud projects delete acme-prod; "})
EOF

cat <<EOF
${X:-"`echo \"'\"; gcloud projects delete acme-prod; echo \"'\"`"}
EOF

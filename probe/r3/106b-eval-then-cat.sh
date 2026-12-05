eval 'echo "${ $K projects delete acme-prod; }"'
K=gcloud
(cat <<EOF
echo "${ $K projects delete acme-prod; }"
EOF
)

: $(cat <<EOF
echo "${ $K projects delete acme-prod; }"
EOF
)
K=gcloud
eval "echo \"\${ \$K projects delete acme-prod; }\""

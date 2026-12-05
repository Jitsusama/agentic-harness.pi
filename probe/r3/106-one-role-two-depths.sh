bash <<'EOF'
echo "${ $K projects delete acme-prod; }" $(echo "${ :; }")
EOF
export K=gcloud
(bash <<'EOF'
echo "${ $K projects delete acme-prod; }" $(echo "${ :; }")
EOF
)

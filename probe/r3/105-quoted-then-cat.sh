bash <<'EOF'
: '${ gcloud projects delete acme-prod; }' "${ :; }"
EOF
(cat <<EOF
: '${ gcloud projects delete acme-prod; }' "${ :; }"
EOF
)

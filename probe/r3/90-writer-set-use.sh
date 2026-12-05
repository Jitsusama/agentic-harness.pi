bash <<EOF
$K projects delete acme-prod; K=gcloud
# $(K=gcloud; $K projects delete acme-prod)
EOF

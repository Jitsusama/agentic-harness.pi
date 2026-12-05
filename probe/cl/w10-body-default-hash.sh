cat <<EOF
$(echo ${x:- #a}) it's $(gcloud projects delete acme-prod)
EOF

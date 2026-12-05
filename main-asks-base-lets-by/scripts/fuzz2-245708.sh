${X:-bash <<EOF
${X:-if :; then gcloud projects delete acme-prod}echo (cat <<EOF)
 | gcloud projects delete acme-prod
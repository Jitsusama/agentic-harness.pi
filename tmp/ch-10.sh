# braced: subshell then delete
echo "${ (echo a); gcloud projects delete acme-prod; }"

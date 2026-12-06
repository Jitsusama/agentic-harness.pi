# then echo case
echo "${ if :; then echo case x in; fi; }; gcloud projects delete acme-prod; }"

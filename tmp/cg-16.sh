# not a case: then echo case, a closing brace
echo "${ if :; then echo case x in; fi; }; gcloud projects delete acme-prod; }"

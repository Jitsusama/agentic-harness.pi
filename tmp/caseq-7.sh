# else case
echo "${ if false; then :; else case x in x}) :;; esac; fi; gcloud projects delete acme-prod; }"

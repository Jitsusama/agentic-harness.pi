# brace case
echo "${ { case x in x}) :;; esac; }; gcloud projects delete acme-prod; }"

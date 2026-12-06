# is not taken to stand open: one in brackets that ended
echo "${ (case x in x) :;; esac); } gcloud projects delete acme-prod; }"

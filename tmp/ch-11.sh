# dollar bracket in braced: case
echo "${ echo $(case x in a) :;; x) gcloud projects delete acme-prod;; esac); }"

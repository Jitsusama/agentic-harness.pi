# braced: subshell case, first pattern
echo "${ (case x in x) gcloud projects delete acme-prod;; esac); }"

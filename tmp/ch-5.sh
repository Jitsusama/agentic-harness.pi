# braced: subshell case, bracketed patterns
echo "${ (case x in (a) :;; (x) gcloud projects delete acme-prod;; esac); }"

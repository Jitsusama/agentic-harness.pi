# braced: subshell, delete after
echo "${ (case x in a) :;; esac); gcloud projects delete acme-prod; }"

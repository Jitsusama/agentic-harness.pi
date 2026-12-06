# braced: subshell case, brace pattern
x=}; echo "${ (case $x in a) :;; }) gcloud projects delete acme-prod;; esac); }"

# is read past the brace: after else
x=}; echo "${ if false; then :; else case $x in a) false;; }) gcloud projects delete acme-prod;; esac; fi; }"

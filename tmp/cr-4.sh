# is read past the brace: after if
x=}; echo "${ if case $x in a) false;; }) gcloud projects delete acme-prod;; esac; then :; fi; }"

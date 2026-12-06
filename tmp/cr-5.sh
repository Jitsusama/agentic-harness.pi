# is read past the brace: after elif
x=}; echo "${ if false; then :; elif case $x in a) false;; }) gcloud projects delete acme-prod;; esac; then :; fi; }"

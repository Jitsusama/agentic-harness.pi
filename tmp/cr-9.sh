# is read past the brace: after time
x=}; echo "${ time case $x in a) false;; }) gcloud projects delete acme-prod;; esac; }"

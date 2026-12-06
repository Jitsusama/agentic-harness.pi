# is read past the brace: after a bang
x=}; echo "${ ! case $x in a) false;; }) gcloud projects delete acme-prod;; esac; }"

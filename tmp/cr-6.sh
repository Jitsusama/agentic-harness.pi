# is read past the brace: after while
x=}; echo "${ while case $x in a) false;; }) gcloud projects delete acme-prod;; esac; do break; done; }"

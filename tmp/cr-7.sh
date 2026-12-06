# is read past the brace: after until
x=}; echo "${ until case $x in a) false;; }) gcloud projects delete acme-prod;; esac; do break; done; }"

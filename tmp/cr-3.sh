# is read past the brace: after do
x=}; echo "${ for i in 1; do case $x in a) false;; }) gcloud projects delete acme-prod;; esac; done; }"

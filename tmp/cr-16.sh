# is read past the brace: in brackets
x=}; echo "${ (case $x in a) :;; }) gcloud projects delete acme-prod;; esac); }"

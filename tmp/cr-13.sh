# is read past the brace: whose in stands past an empty line
x=}; echo "${ case $x

in a) :;; }) gcloud projects delete acme-prod;; esac; }"

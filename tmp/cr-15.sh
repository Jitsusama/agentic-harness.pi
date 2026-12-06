# is read past the brace: after then, its in past an empty line
x=}; echo "${ if :; then case $x

in a) :;; }) gcloud projects delete acme-prod;; esac; fi; }"

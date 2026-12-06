# is read past the brace: whose in stands past two, a line above its pattern
x=}; echo "${ case $x


in
}) gcloud projects delete acme-prod;; esac; }"

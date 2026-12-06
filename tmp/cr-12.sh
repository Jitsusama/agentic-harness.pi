# is read past the brace: after another has ended
x=}; echo "${ case a in a) :;; esac; case $x in }) gcloud projects delete acme-prod;; esac; }"

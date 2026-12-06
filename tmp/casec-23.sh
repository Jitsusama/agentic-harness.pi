# body $( ) / case first
cat <<EOF
$( echo ${ case x in x}) :;; esac; gcloud projects delete acme-prod; } )
EOF

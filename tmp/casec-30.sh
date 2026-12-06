# body $( ) / and case
cat <<EOF
$( echo ${ true && case x in x}) :;; esac; gcloud projects delete acme-prod; } )
EOF

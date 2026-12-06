# body $( ) / bang case
cat <<EOF
$( echo ${ ! case x in x}) :;; esac; gcloud projects delete acme-prod; } )
EOF

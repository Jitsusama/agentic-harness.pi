# body $( ) / no case
cat <<EOF
$( echo ${ :; gcloud projects delete acme-prod; } )
EOF

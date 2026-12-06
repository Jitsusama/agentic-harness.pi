# body $( ) / do case
cat <<EOF
$( echo ${ for i in 1; do case x in x}) :;; esac; done; gcloud projects delete acme-prod; } )
EOF

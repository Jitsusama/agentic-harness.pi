# body $( ) / blank in
cat <<EOF
$( echo ${ case x

in x}) :;; esac; gcloud projects delete acme-prod; } )
EOF

# quoted $( ) / no case
echo "$( echo ${ :; gcloud projects delete acme-prod; } )"

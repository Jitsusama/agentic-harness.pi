# default $( ) / no case
echo "${x:-$( echo ${ :; gcloud projects delete acme-prod; } )}"

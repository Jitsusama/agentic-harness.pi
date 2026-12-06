# default $( ) / pipe case
echo "${x:-$( echo ${ true | case x in x}) :;; esac; gcloud projects delete acme-prod; } )}"

# default $( ) / brace case
echo "${x:-$( echo ${ { case x in x}) :;; esac; }; gcloud projects delete acme-prod; } )}"

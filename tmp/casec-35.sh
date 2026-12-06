# default $( ) / then case
echo "${x:-$( echo ${ if true; then case x in x}) :;; esac; fi; gcloud projects delete acme-prod; } )}"

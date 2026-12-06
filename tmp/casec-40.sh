# default $( ) / else case
echo "${x:-$( echo ${ if false; then :; else case x in x}) :;; esac; fi; gcloud projects delete acme-prod; } )}"

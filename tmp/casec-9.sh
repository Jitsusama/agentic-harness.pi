# quoted $( ) / pipe case
echo "$( echo ${ true | case x in x}) :;; esac; gcloud projects delete acme-prod; } )"

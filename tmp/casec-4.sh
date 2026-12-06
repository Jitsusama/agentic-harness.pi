# quoted $( ) / brace case
echo "$( echo ${ { case x in x}) :;; esac; }; gcloud projects delete acme-prod; } )"

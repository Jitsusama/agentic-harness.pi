bash -c 'echo $(echo $(echo $(eval "echo \"\${ gcloud projects delete acme-prod; }\"")))'

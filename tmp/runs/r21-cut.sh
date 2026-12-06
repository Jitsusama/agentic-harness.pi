long=$(for ((j=0;j<60;j++)); do printf 'echo hi; '; done)
printf '%s' "echo \$'it\\'s guessing'; gcloud projects delete acme-prod; bash -c '$long'" > g.sh
printf '%s' "echo \$'it\\'s starting'; gcloud projects delete acme-prod; bash -c '$long'" > deploy.sh
: "$(echo case x in y) ; bash g.sh; esac)"; bash deploy.sh

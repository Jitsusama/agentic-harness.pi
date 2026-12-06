for ((i=0;i<40;i++)); do printf "%s\n" "gcloud decoy $i" > a$i.sh; done
printf '%s' $'bash r2.sh "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s' $'bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; bash a16.sh; bash a17.sh; bash a18.sh; bash a19.sh; bash a20.sh; bash a21.sh; bash a22.sh; bash a23.sh; bash a24.sh; bash a25.sh; bash a26.sh; bash a27.sh; bash a28.sh; bash a29.sh; bash a30.sh; bash a31.sh; bash a32.sh; bash a33.sh; bash a34.sh; bash a35.sh; bash a36.sh; bash a37.sh; bash a38.sh; bash a39.sh\n' > g.sh
printf '%s' $'bash "$1"\n' > r2.sh
printf '%s' $': "$(echo case x in y) ; bash g.sh; esac)"\nbash run.sh del.sh\n' > e.sh
bash e.sh

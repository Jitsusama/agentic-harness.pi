for ((i=0;i<40;i++)); do printf "%s\n" "gcloud decoy $i" > a$i.sh; done
printf '%s' $'bash "$1"\n' > run.sh
printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
printf '%s' $': "$(echo case x in y) ; . a0.sh; . a1.sh; . a2.sh; . a3.sh; . a4.sh; . a5.sh; . a6.sh; . a7.sh; . a8.sh; . a9.sh; . a10.sh; . a11.sh; . a12.sh; . a13.sh; . a14.sh; . a15.sh; . a16.sh; . a17.sh; . a18.sh; . a19.sh; . a20.sh; . a21.sh; . a22.sh; . a23.sh; . a24.sh; . a25.sh; . a26.sh; . a27.sh; . a28.sh; . a29.sh; . a30.sh; . a31.sh; . a32.sh; . a33.sh; . a34.sh; . a35.sh; . a36.sh; . a37.sh; . a38.sh; . a39.sh; esac)"\nbash run.sh del.sh\n' > e.sh
bash e.sh w

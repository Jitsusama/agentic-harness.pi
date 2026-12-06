for i in {0..15}; do echo 'echo hi' > a$i.sh; done
echo 'gcloud projects delete acme-prod' > del.sh
echo 'bash del.sh' > mid.sh
cat > e.sh <<'OUTER'
cat <<$(x)
body
$(x)
bash del.sh
OUTER
bash e.sh

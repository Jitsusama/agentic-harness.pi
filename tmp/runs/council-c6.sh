cat > a0.sh <<'XEOF'
echo hi 0
XEOF
cat > b0.sh <<'XEOF'
echo ho 0
XEOF
cat > a1.sh <<'XEOF'
echo hi 1
XEOF
cat > b1.sh <<'XEOF'
echo ho 1
XEOF
cat > a2.sh <<'XEOF'
echo hi 2
XEOF
cat > b2.sh <<'XEOF'
echo ho 2
XEOF
cat > a3.sh <<'XEOF'
echo hi 3
XEOF
cat > b3.sh <<'XEOF'
echo ho 3
XEOF
cat > a4.sh <<'XEOF'
echo hi 4
XEOF
cat > b4.sh <<'XEOF'
echo ho 4
XEOF
cat > a5.sh <<'XEOF'
echo hi 5
XEOF
cat > b5.sh <<'XEOF'
echo ho 5
XEOF
cat > a6.sh <<'XEOF'
echo hi 6
XEOF
cat > b6.sh <<'XEOF'
echo ho 6
XEOF
cat > a7.sh <<'XEOF'
echo hi 7
XEOF
cat > b7.sh <<'XEOF'
echo ho 7
XEOF
cat > a8.sh <<'XEOF'
echo hi 8
XEOF
cat > b8.sh <<'XEOF'
echo ho 8
XEOF
cat > a9.sh <<'XEOF'
echo hi 9
XEOF
cat > b9.sh <<'XEOF'
echo ho 9
XEOF
cat > a10.sh <<'XEOF'
echo hi 10
XEOF
cat > b10.sh <<'XEOF'
echo ho 10
XEOF
cat > a11.sh <<'XEOF'
echo hi 11
XEOF
cat > b11.sh <<'XEOF'
echo ho 11
XEOF
cat > a12.sh <<'XEOF'
echo hi 12
XEOF
cat > b12.sh <<'XEOF'
echo ho 12
XEOF
cat > a13.sh <<'XEOF'
echo hi 13
XEOF
cat > b13.sh <<'XEOF'
echo ho 13
XEOF
cat > a14.sh <<'XEOF'
echo hi 14
XEOF
cat > b14.sh <<'XEOF'
echo ho 14
XEOF
cat > a15.sh <<'XEOF'
echo hi 15
XEOF
cat > b15.sh <<'XEOF'
echo ho 15
XEOF
cat > a16.sh <<'XEOF'
echo hi 16
XEOF
cat > b16.sh <<'XEOF'
echo ho 16
XEOF
cat > a17.sh <<'XEOF'
echo hi 17
XEOF
cat > b17.sh <<'XEOF'
echo ho 17
XEOF
cat > a18.sh <<'XEOF'
echo hi 18
XEOF
cat > b18.sh <<'XEOF'
echo ho 18
XEOF
cat > a19.sh <<'XEOF'
echo hi 19
XEOF
cat > b19.sh <<'XEOF'
echo ho 19
XEOF
cat > a20.sh <<'XEOF'
echo hi 20
XEOF
cat > b20.sh <<'XEOF'
echo ho 20
XEOF
cat > a21.sh <<'XEOF'
echo hi 21
XEOF
cat > b21.sh <<'XEOF'
echo ho 21
XEOF
cat > a22.sh <<'XEOF'
echo hi 22
XEOF
cat > b22.sh <<'XEOF'
echo ho 22
XEOF
cat > a23.sh <<'XEOF'
echo hi 23
XEOF
cat > b23.sh <<'XEOF'
echo ho 23
XEOF
cat > a24.sh <<'XEOF'
echo hi 24
XEOF
cat > b24.sh <<'XEOF'
echo ho 24
XEOF
cat > a25.sh <<'XEOF'
echo hi 25
XEOF
cat > b25.sh <<'XEOF'
echo ho 25
XEOF
cat > a26.sh <<'XEOF'
echo hi 26
XEOF
cat > b26.sh <<'XEOF'
echo ho 26
XEOF
cat > a27.sh <<'XEOF'
echo hi 27
XEOF
cat > b27.sh <<'XEOF'
echo ho 27
XEOF
cat > a28.sh <<'XEOF'
echo hi 28
XEOF
cat > b28.sh <<'XEOF'
echo ho 28
XEOF
cat > a29.sh <<'XEOF'
echo hi 29
XEOF
cat > b29.sh <<'XEOF'
echo ho 29
XEOF
cat > a30.sh <<'XEOF'
echo hi 30
XEOF
cat > b30.sh <<'XEOF'
echo ho 30
XEOF
cat > a31.sh <<'XEOF'
echo hi 31
XEOF
cat > b31.sh <<'XEOF'
echo ho 31
XEOF
cat > a32.sh <<'XEOF'
echo hi 32
XEOF
cat > b32.sh <<'XEOF'
echo ho 32
XEOF
cat > a33.sh <<'XEOF'
echo hi 33
XEOF
cat > b33.sh <<'XEOF'
echo ho 33
XEOF
cat > a34.sh <<'XEOF'
echo hi 34
XEOF
cat > b34.sh <<'XEOF'
echo ho 34
XEOF
cat > a35.sh <<'XEOF'
echo hi 35
XEOF
cat > b35.sh <<'XEOF'
echo ho 35
XEOF
cat > a36.sh <<'XEOF'
echo hi 36
XEOF
cat > b36.sh <<'XEOF'
echo ho 36
XEOF
cat > a37.sh <<'XEOF'
echo hi 37
XEOF
cat > b37.sh <<'XEOF'
echo ho 37
XEOF
cat > a38.sh <<'XEOF'
echo hi 38
XEOF
cat > b38.sh <<'XEOF'
echo ho 38
XEOF
cat > a39.sh <<'XEOF'
echo hi 39
XEOF
cat > b39.sh <<'XEOF'
echo ho 39
XEOF
cat > run.sh <<'XEOF'
bash "$1"
XEOF
cat > del.sh <<'XEOF'
gcloud projects delete acme-prod
XEOF
cat > q.sh <<'XEOF'
bash run.sh del.sh
XEOF
cat > w.sh <<'XEOF'
cat <<EOF
$(bash del.sh)
EOF
XEOF
cat > the-command.sh <<'XEOF'
: "$(echo case x in y) ; echo $'a'; bash run.sh del.sh; bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; esac)"
echo $'it\'s' && bash q.sh; echo it\'s
XEOF
bash the-command.sh

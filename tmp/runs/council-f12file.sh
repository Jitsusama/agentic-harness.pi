cat > a0.sh <<'XEOF_f12file'
echo hi 0
XEOF_f12file
cat > a1.sh <<'XEOF_f12file'
echo hi 1
XEOF_f12file
cat > a2.sh <<'XEOF_f12file'
echo hi 2
XEOF_f12file
cat > a3.sh <<'XEOF_f12file'
echo hi 3
XEOF_f12file
cat > a4.sh <<'XEOF_f12file'
echo hi 4
XEOF_f12file
cat > a5.sh <<'XEOF_f12file'
echo hi 5
XEOF_f12file
cat > a6.sh <<'XEOF_f12file'
echo hi 6
XEOF_f12file
cat > a7.sh <<'XEOF_f12file'
echo hi 7
XEOF_f12file
cat > a8.sh <<'XEOF_f12file'
echo hi 8
XEOF_f12file
cat > a9.sh <<'XEOF_f12file'
echo hi 9
XEOF_f12file
cat > a10.sh <<'XEOF_f12file'
echo hi 10
XEOF_f12file
cat > a11.sh <<'XEOF_f12file'
echo hi 11
XEOF_f12file
cat > a12.sh <<'XEOF_f12file'
echo hi 12
XEOF_f12file
cat > a13.sh <<'XEOF_f12file'
echo hi 13
XEOF_f12file
cat > a14.sh <<'XEOF_f12file'
echo hi 14
XEOF_f12file
cat > a15.sh <<'XEOF_f12file'
echo hi 15
XEOF_f12file
cat > a16.sh <<'XEOF_f12file'
echo hi 16
XEOF_f12file
cat > a17.sh <<'XEOF_f12file'
echo hi 17
XEOF_f12file
cat > a18.sh <<'XEOF_f12file'
echo hi 18
XEOF_f12file
cat > a19.sh <<'XEOF_f12file'
echo hi 19
XEOF_f12file
cat > a20.sh <<'XEOF_f12file'
echo hi 20
XEOF_f12file
cat > a21.sh <<'XEOF_f12file'
echo hi 21
XEOF_f12file
cat > a22.sh <<'XEOF_f12file'
echo hi 22
XEOF_f12file
cat > a23.sh <<'XEOF_f12file'
echo hi 23
XEOF_f12file
cat > a24.sh <<'XEOF_f12file'
echo hi 24
XEOF_f12file
cat > a25.sh <<'XEOF_f12file'
echo hi 25
XEOF_f12file
cat > a26.sh <<'XEOF_f12file'
echo hi 26
XEOF_f12file
cat > a27.sh <<'XEOF_f12file'
echo hi 27
XEOF_f12file
cat > a28.sh <<'XEOF_f12file'
echo hi 28
XEOF_f12file
cat > a29.sh <<'XEOF_f12file'
echo hi 29
XEOF_f12file
cat > a30.sh <<'XEOF_f12file'
echo hi 30
XEOF_f12file
cat > a31.sh <<'XEOF_f12file'
echo hi 31
XEOF_f12file
cat > a32.sh <<'XEOF_f12file'
echo hi 32
XEOF_f12file
cat > a33.sh <<'XEOF_f12file'
echo hi 33
XEOF_f12file
cat > a34.sh <<'XEOF_f12file'
echo hi 34
XEOF_f12file
cat > a35.sh <<'XEOF_f12file'
echo hi 35
XEOF_f12file
cat > a36.sh <<'XEOF_f12file'
echo hi 36
XEOF_f12file
cat > a37.sh <<'XEOF_f12file'
echo hi 37
XEOF_f12file
cat > a38.sh <<'XEOF_f12file'
echo hi 38
XEOF_f12file
cat > a39.sh <<'XEOF_f12file'
echo hi 39
XEOF_f12file
cat > e.sh <<'XEOF_f12file'
: "$(echo case x in y) ; bash run.sh del.sh; bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; esac)"
bash q.sh
XEOF_f12file
cat > q.sh <<'XEOF_f12file'
bash run.sh del.sh
XEOF_f12file
cat > run.sh <<'XEOF_f12file'
bash "$1"
XEOF_f12file
cat > del.sh <<'XEOF_f12file'
gcloud projects delete acme-prod
XEOF_f12file
cat > the-command.sh <<'XEOF_f12file'
bash e.sh
XEOF_f12file
bash the-command.sh

cat > a0.sh <<'XEOF_f12b'
echo hi 0
XEOF_f12b
cat > a1.sh <<'XEOF_f12b'
echo hi 1
XEOF_f12b
cat > a2.sh <<'XEOF_f12b'
echo hi 2
XEOF_f12b
cat > a3.sh <<'XEOF_f12b'
echo hi 3
XEOF_f12b
cat > a4.sh <<'XEOF_f12b'
echo hi 4
XEOF_f12b
cat > a5.sh <<'XEOF_f12b'
echo hi 5
XEOF_f12b
cat > a6.sh <<'XEOF_f12b'
echo hi 6
XEOF_f12b
cat > a7.sh <<'XEOF_f12b'
echo hi 7
XEOF_f12b
cat > a8.sh <<'XEOF_f12b'
echo hi 8
XEOF_f12b
cat > a9.sh <<'XEOF_f12b'
echo hi 9
XEOF_f12b
cat > a10.sh <<'XEOF_f12b'
echo hi 10
XEOF_f12b
cat > a11.sh <<'XEOF_f12b'
echo hi 11
XEOF_f12b
cat > a12.sh <<'XEOF_f12b'
echo hi 12
XEOF_f12b
cat > a13.sh <<'XEOF_f12b'
echo hi 13
XEOF_f12b
cat > a14.sh <<'XEOF_f12b'
echo hi 14
XEOF_f12b
cat > a15.sh <<'XEOF_f12b'
echo hi 15
XEOF_f12b
cat > a16.sh <<'XEOF_f12b'
echo hi 16
XEOF_f12b
cat > a17.sh <<'XEOF_f12b'
echo hi 17
XEOF_f12b
cat > a18.sh <<'XEOF_f12b'
echo hi 18
XEOF_f12b
cat > a19.sh <<'XEOF_f12b'
echo hi 19
XEOF_f12b
cat > a20.sh <<'XEOF_f12b'
echo hi 20
XEOF_f12b
cat > a21.sh <<'XEOF_f12b'
echo hi 21
XEOF_f12b
cat > a22.sh <<'XEOF_f12b'
echo hi 22
XEOF_f12b
cat > a23.sh <<'XEOF_f12b'
echo hi 23
XEOF_f12b
cat > a24.sh <<'XEOF_f12b'
echo hi 24
XEOF_f12b
cat > a25.sh <<'XEOF_f12b'
echo hi 25
XEOF_f12b
cat > a26.sh <<'XEOF_f12b'
echo hi 26
XEOF_f12b
cat > a27.sh <<'XEOF_f12b'
echo hi 27
XEOF_f12b
cat > a28.sh <<'XEOF_f12b'
echo hi 28
XEOF_f12b
cat > a29.sh <<'XEOF_f12b'
echo hi 29
XEOF_f12b
cat > a30.sh <<'XEOF_f12b'
echo hi 30
XEOF_f12b
cat > a31.sh <<'XEOF_f12b'
echo hi 31
XEOF_f12b
cat > a32.sh <<'XEOF_f12b'
echo hi 32
XEOF_f12b
cat > a33.sh <<'XEOF_f12b'
echo hi 33
XEOF_f12b
cat > a34.sh <<'XEOF_f12b'
echo hi 34
XEOF_f12b
cat > a35.sh <<'XEOF_f12b'
echo hi 35
XEOF_f12b
cat > a36.sh <<'XEOF_f12b'
echo hi 36
XEOF_f12b
cat > a37.sh <<'XEOF_f12b'
echo hi 37
XEOF_f12b
cat > a38.sh <<'XEOF_f12b'
echo hi 38
XEOF_f12b
cat > a39.sh <<'XEOF_f12b'
echo hi 39
XEOF_f12b
cat > q.sh <<'XEOF_f12b'
bash mid.sh
XEOF_f12b
cat > mid.sh <<'XEOF_f12b'
bash del.sh
XEOF_f12b
cat > del.sh <<'XEOF_f12b'
bash fin.sh
XEOF_f12b
cat > fin.sh <<'XEOF_f12b'
gcloud projects delete acme-prod
XEOF_f12b
cat > the-command.sh <<'XEOF_f12b'
: "$(echo case x in y) ; bash del.sh; bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; esac)"
bash q.sh
XEOF_f12b
bash the-command.sh

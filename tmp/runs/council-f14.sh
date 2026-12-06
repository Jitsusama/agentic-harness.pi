cat > a0.sh <<'XEOF_f14'
echo hi 0
XEOF_f14
cat > a1.sh <<'XEOF_f14'
echo hi 1
XEOF_f14
cat > a2.sh <<'XEOF_f14'
echo hi 2
XEOF_f14
cat > a3.sh <<'XEOF_f14'
echo hi 3
XEOF_f14
cat > a4.sh <<'XEOF_f14'
echo hi 4
XEOF_f14
cat > a5.sh <<'XEOF_f14'
echo hi 5
XEOF_f14
cat > a6.sh <<'XEOF_f14'
echo hi 6
XEOF_f14
cat > a7.sh <<'XEOF_f14'
echo hi 7
XEOF_f14
cat > a8.sh <<'XEOF_f14'
echo hi 8
XEOF_f14
cat > a9.sh <<'XEOF_f14'
echo hi 9
XEOF_f14
cat > a10.sh <<'XEOF_f14'
echo hi 10
XEOF_f14
cat > a11.sh <<'XEOF_f14'
echo hi 11
XEOF_f14
cat > a12.sh <<'XEOF_f14'
echo hi 12
XEOF_f14
cat > a13.sh <<'XEOF_f14'
echo hi 13
XEOF_f14
cat > a14.sh <<'XEOF_f14'
echo hi 14
XEOF_f14
cat > a15.sh <<'XEOF_f14'
echo hi 15
XEOF_f14
cat > a16.sh <<'XEOF_f14'
echo hi 16
XEOF_f14
cat > a17.sh <<'XEOF_f14'
echo hi 17
XEOF_f14
cat > a18.sh <<'XEOF_f14'
echo hi 18
XEOF_f14
cat > a19.sh <<'XEOF_f14'
echo hi 19
XEOF_f14
cat > a20.sh <<'XEOF_f14'
echo hi 20
XEOF_f14
cat > a21.sh <<'XEOF_f14'
echo hi 21
XEOF_f14
cat > a22.sh <<'XEOF_f14'
echo hi 22
XEOF_f14
cat > a23.sh <<'XEOF_f14'
echo hi 23
XEOF_f14
cat > a24.sh <<'XEOF_f14'
echo hi 24
XEOF_f14
cat > a25.sh <<'XEOF_f14'
echo hi 25
XEOF_f14
cat > a26.sh <<'XEOF_f14'
echo hi 26
XEOF_f14
cat > a27.sh <<'XEOF_f14'
echo hi 27
XEOF_f14
cat > a28.sh <<'XEOF_f14'
echo hi 28
XEOF_f14
cat > a29.sh <<'XEOF_f14'
echo hi 29
XEOF_f14
cat > a30.sh <<'XEOF_f14'
echo hi 30
XEOF_f14
cat > a31.sh <<'XEOF_f14'
echo hi 31
XEOF_f14
cat > a32.sh <<'XEOF_f14'
echo hi 32
XEOF_f14
cat > a33.sh <<'XEOF_f14'
echo hi 33
XEOF_f14
cat > a34.sh <<'XEOF_f14'
echo hi 34
XEOF_f14
cat > a35.sh <<'XEOF_f14'
echo hi 35
XEOF_f14
cat > a36.sh <<'XEOF_f14'
echo hi 36
XEOF_f14
cat > a37.sh <<'XEOF_f14'
echo hi 37
XEOF_f14
cat > a38.sh <<'XEOF_f14'
echo hi 38
XEOF_f14
cat > a39.sh <<'XEOF_f14'
echo hi 39
XEOF_f14
cat > run.sh <<'XEOF_f14'
bash "$1"
XEOF_f14
cat > mid.sh <<'XEOF_f14'
echo $'it\'s' && bash del.sh; echo it\'s; echo $'a\' : "$(echo case x in y) ; bash del.sh; esac)" \''
XEOF_f14
cat > del.sh <<'XEOF_f14'
gcloud projects delete acme-prod
XEOF_f14
cat > the-command.sh <<'XEOF_f14'
: "$(echo case x in y) ; bash a0.sh; bash a1.sh; bash a2.sh; bash a3.sh; bash a4.sh; bash a5.sh; bash a6.sh; bash a7.sh; bash a8.sh; bash a9.sh; bash a10.sh; bash a11.sh; bash a12.sh; bash a13.sh; bash a14.sh; bash a15.sh; esac)"
bash run.sh mid.sh
XEOF_f14
bash the-command.sh

cat <<$(x)
: "$(echo case x in y) ; esac)"; bash b3.sh; bash b4.sh; bash b5.sh; bash b6.sh; bash b7.sh; bash b8.sh; bash b9.sh; bash b10.sh; bash b11.sh; bash b12.sh; bash b13.sh; bash b14.sh; bash b15.sh
: "$(echo case x in y) ; : $(bash f2.sh)
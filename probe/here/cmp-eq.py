import json,sys
cases,a,b=sys.argv[1:4]
A=json.load(open(a)); B=json.load(open(b)); C=json.load(open(cases))
diff=[i for i in range(len(A)) if A[i]!=B[i]]
print(cases, 'cases', len(A), 'differ', len(diff), [C[i]['script'][:160] for i in diff[:4]])

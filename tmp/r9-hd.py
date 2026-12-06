p='tests/core/internal/guardian/cloud-heredoc.test.ts'
s=open(p).read()
a='''/** The changes the guard finds in `script`. */'''
assert s.count(a)==1
s=s.replace(a,'''/** The readings as ever a command's calls are judged from, main's last. */
function judgedFrom(script: string, budget?: { left: number }) {
	const { asEver, asMain } = callReadings(script, budget);
	return asMain === undefined ? asEver : [...asEver, asMain];
}

'''+a)
n=s.count('expect(callReadings(')
assert n==5,n
s=s.replace('expect(callReadings(','expect(judgedFrom(')
open(p,'w').write(s)

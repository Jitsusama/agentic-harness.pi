p='tests/core/internal/guardian/cloud-dollar-quote.test.ts'
s=open(p).read()
a='''		mainReadings(script, budget).map((reading) =>
			reading.map((one) => one.words.map((w) => w.text).join(" ")),'''
assert s.count(a)==1
s=s.replace(a,'''		mainReadings(script, budget).map((reading) =>
			reading.all.map((one) => one.words.map((w) => w.text).join(" ")),''')
open(p,'w').write(s)

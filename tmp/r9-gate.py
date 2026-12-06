import re
p='lib/core/internal/guardian/production-cloud-gate.ts'
s=open(p).read()
pat=re.compile(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n', re.S)
blocks=pat.findall(s)
assert len(blocks)==1
ours,theirs=blocks[0]
head=theirs[:theirs.index("/**\n * The cloud calls among one reading's commands")]
head=head.replace("ever.flatMap((reading) => callsIn(reading, budget))","ever.flatMap((reading) => callsOf(reading, budget))")
head=head.replace("asBash.map((reading) => callsIn(reading, sum))","asBash.map((reading) => callsOf(reading, sum))")
assert head.count("callsOf")==2
tail=ours[ours.index("/**\n * Whether two calls are worded alike"):]
mid='''/**
 * One reading's calls, paid from `budget`. The text's own cost what
 * they did; the whole's are paid for apart, and left out where that
 * sum runs out.
 */
function callsOf(
	{ all, own, again }: ShellReading,
	budget: ReadBudget | undefined,
): CloudCall[] {
	const idle = again ? new WeakSet<ShellCommand>() : undefined;
	if (own === all) return callsIn(all, idle, budget);
	const kept = callsIn(own, idle, budget);
	const { found } = aside(budget, (sum) => callsIn(all, idle, sum));
	return found ? found.concat(unsaid(kept, found, sameCall)) : kept;
}

'''
s=pat.sub(lambda m: head+mid+tail, s)
open(p,'w').write(s)

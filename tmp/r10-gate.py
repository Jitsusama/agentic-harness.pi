import re
p='lib/core/internal/guardian/production-cloud-gate.ts'
s=open(p).read()
pat=re.compile(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n', re.S)
blocks=pat.findall(s)
assert len(blocks)==1
ours,theirs=blocks[0]
head=theirs[:theirs.index("/**\n * The cloud calls among one reading's commands")]
def hrep(a,b):
    global head
    assert head.count(a)==1,a
    head=head.replace(a,b)
hrep('''	const [own = [], ...ownAsBash] = mains ? mainReadings(command, budget) : [];
	const { asEver, asMain, asBash } = mains
		? { asEver: [own], asMain: undefined, asBash: ownAsBash }''','''	const [own, ...ownAsBash] = mains ? mainReadings(command, budget) : [];
	const { asEver, asMain, asBash } = own
		? { asEver: [own], asMain: undefined, asBash: ownAsBash }''')
hrep("ever.flatMap((reading) => callsIn(reading, budget, !mains))","ever.flatMap((reading) => callsOf(reading, budget, !mains))")
hrep("asBash.map((reading) => callsIn(reading, sum, !mains))","asBash.map((reading) => callsOf(reading, sum, !mains))")
same=ours[ours.index("/**\n * Whether two calls are worded alike"):ours.index("/**\n * The calls in one reading's `commands`")]
mid='''/**
 * One reading's calls, paid from `budget`. The text's own cost what
 * they did; the whole's are paid for apart, and left out where that
 * sum runs out.
 */
function callsOf(
	{ all, own, again }: ShellReading,
	budget: ReadBudget | undefined,
	holds: boolean,
): CloudCall[] {
	const idle = again ? new WeakSet<ShellCommand>() : undefined;
	if (own === all) return callsIn(all, idle, budget, holds);
	const kept = callsIn(own, idle, budget, holds);
	const { found } = aside(budget, (sum) => callsIn(all, idle, sum, holds));
	return found ? found.concat(unsaid(kept, found, sameCall)) : kept;
}

'''
tail='''/**
 * The calls in one reading's `commands`, in order, paid from
 * `budget`. What a variable holds is held for one reading of the
 * command, where `holds` says one is followed: main followed none,
 * and paid for none. A text said again is said by the same commands,
 * so where one was, a command that holds no call, uses no variable
 * and sets none is kept in `idle` and looked through once.
 */
function callsIn(
	commands: readonly ShellCommand[],
	idle: WeakSet<ShellCommand> | undefined,
	budget: ReadBudget | undefined,
	holds: boolean,
): CloudCall[] {
	const held: HeldCalls = new Map();
	const each = (words: readonly ShellWord[]) =>
		holds ? withHeldPrograms(words, held, CLOUD_PROGRAMS, budget) : [words];
	return commands.flatMap((found) => {
		if (idle?.has(found)) return [];
		const calls = each(found.words).flatMap((words) =>
			callsAmong(words, found.piped, budget),
		);
		const plain = !found.words.some((word) => /[$=]/.test(word.text));
		if (plain && calls.length === 0) idle?.add(found);
		return calls;
	});
'''
s=pat.sub(lambda m: head+mid+same+tail, s)
def rep(a,b):
    global s
    assert s.count(a)==1,(a,s.count(a))
    s=s.replace(a,b)
rep('import { aside } from "./cloud-budget.ts";\n','')
rep('import { readAsBash } from "./cloud-read-budget.ts";','import { aside, readAsBash } from "./cloud-read-budget.ts";')
rep('''import {
	callReadings,
	lengthOf,
	mainReadings,
''','''import {
	lengthOf,
''')
open(p,'w').write(s)

import re
pat=re.compile(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n', re.S)
def resolve(p,res):
    s=open(p).read()
    blocks=pat.findall(s)
    assert len(blocks)==len(res),(p,len(blocks))
    it=iter(res)
    s=pat.sub(lambda m: next(it)(*m.groups()), s)
    open(p,'w').write(s)
resolve('lib/core/internal/guardian/cloud-script-words.ts',[lambda o,t:o])
resolve('tests/core/internal/guardian/cloud-shell.test.ts',[lambda o,t:o+t])
steps='''	const { asEver, asBash } = stepsApart(command, budget);
	return [...asEver, ...asBash];
}

/**
 * The steps of `command` in each reading made as ever, and apart
 * from them in each made as bash has a dollar-quoted string: main's
 * so read first, which is made wherever one is, since main follows
 * what that runs before all else its own reading doesn't run
 * ({@link callReadings}). In each kind the text's own readings
 * stand first and the wholes after them.
 */
export function stepsApart(
	command: string,
	budget?: ReadBudget,
): { asEver: Steps; asBash: Steps } {
	const { asEver, asBash } = callReadings(command, budget, true);
	// A text said again is said by the same commands, so the steps
	// of each are worked out once.
	const again = [...asEver, ...asBash].some((one) => one.again);
	const known = again ? new WeakMap<ShellCommand, Step[]>() : undefined;
	const steps = (readings: readonly ShellReading[]) => {
		const whole = readings.filter((one) => one.all !== one.own);
		const all = [...readings.map((one) => one.own), ...whole.map((one) => one.all)];
		return all.map((reading) => stepsIn(reading, known));
	};
	return { asEver: steps(asEver), asBash: steps(asBash) };
'''
resolve('lib/core/internal/guardian/cloud-script-steps.ts',[lambda o,t:'	type ShellReading,\n', lambda o,t:steps])

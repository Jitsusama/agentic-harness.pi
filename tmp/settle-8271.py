# Settles the merge of HBZALA's 82717592 (callReadings, parted) into the heredoc branch.
import re
def conflict(s):
    return re.search(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n', s, re.S)
p='lib/core/internal/guardian/cloud-shell.ts'
s=open(p).read()
m=conflict(s); s=s[:m.start()]+m.group(1)+m.group(2)+s[m.end():]
m=conflict(s)
new='''): ShellReading[] {
	return readingsOf(script, budget).found;
}

/**
 * Each reading a command's calls are judged from: those of
 * {@link shellReadings} and, where one parted from main's, main's
 * too ({@link readingAsMain}). Main ended a `${` at its first `}` and
 * read what stood past it as script, so a call it found there is
 * found still, beside what is read now. Its reading is paid as main
 * paid for it, from a sum of its own as large as `budget` came, so
 * the readings made now are paid no less for it.
 */
export function callReadings(
	script: string,
	budget?: ReadBudget,
): ShellReading[] {
	const asMain = budget && { left: budget.left };
	const { found, parted } = readingsOf(script, budget);
	return parted ? [...found, readingAsMain(script, asMain)] : found;
}

/** The readings of {@link shellReadings}, and whether one parted from main's. */
function readingsOf(
	script: string,
	budget?: ReadBudget,
): { found: ShellReading[]; parted: boolean } {
	const read = (quotes: boolean) => {
		const reading: Reading = { ...UNREAD, quotes };
		const whole = (sum?: ReadBudget) => shellCommands(script, 0, sum, reading);
		const { found, cost } = aside(budget, whole);
		if (found !== undefined && !reading.guessed) {
			spend(budget, cost);
			return { all: found, own: found, ...reading };
		}
		const alone: Reading = { ...UNREAD, quotes };
		const own = shellCommands(script, 0, budget, alone, nonePast(true));
		const again = reading.again || alone.again;
		const torn = reading.torn || alone.torn;
		const parted = reading.parted || alone.parted;
		return { all: found ?? own, own, again, torn, parted };
	};
	const first = read(true);
	if (!first.torn) return { found: [first], parted: first.parted === true };
	// A quote kept one from ending at its first `}`.
	return { found: [first, read(false)], parted: true };
'''
s=s[:m.start()]+new+s[m.end():]
m=conflict(s)
s=s[:m.start()]+'		if (end !== this.script.indexOf("}", this.at)) reading.parted = true;\n'+m.group(1)+s[m.end():]
assert '<<<<<<<' not in s and '>>>>>>>' not in s
open(p,'w').write(s)
p='lib/core/internal/guardian/production-cloud-gate.ts'
s=open(p).read()
m=conflict(s); s=s[:m.start()]+m.group(1)+s[m.end():]
assert '<<<<<<<' not in s
assert s.count('return shellReadings(command, budget).flatMap(')==1
s=s.replace('return shellReadings(command, budget).flatMap(','return callReadings(command, budget).flatMap(')
open(p,'w').write(s)

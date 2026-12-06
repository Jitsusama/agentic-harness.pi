import re,sys
p='lib/core/internal/guardian/cloud-shell.ts'
s=open(p).read()
pat=re.compile(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n', re.S)
blocks=pat.findall(s)
assert len(blocks)==13, len(blocks)
res=[None]*13
# 1 header doc
res[0]=''' * as `cat <<EOF | bash` does. So does what the shell that writes a
 * heredoc runs in its body, whatever the heredoc is fed to: each `$( )`,
 * backtick pair and default under an unquoted name. Past those, a quoted
 * word or a heredoc fed to anything else is data: a commit message or a
 * file that mentions `gcloud` runs nothing. Bash takes a `$'...'` whole
 * for its text and a `$"..."` without its `$`, so a command that holds
 * one is read once more with each as bash has it.
'''
# 2 imports
res[1]='''import {
	aside,
	type ReadBudget,
	readAsBash,
	spend,
	sumAsBash,
} from "./cloud-read-budget.ts";
import {
	apart,
	Group,
	keep,
	keptAt,
	mark,
	nonePast,
	type Past,
	putBefore,
	type ShellReading,
	saidIn,
	unread,
	within,
} from "./cloud-shell-beside.ts";
import {
	backtickEnd,
	bodyLines,
	closing,
	commandsEnd,
	dollarQuote,
	type HeredocNaming,
	heredocNamed,
	parameterEnd,
	pastJoins,
	ticked,
} from "./cloud-shell-ends.ts";
import { feedsAShell, scriptsWithin } from "./cloud-shell-hands.ts";

export {
	lengthOf,
'''
res[2]='''} from "./cloud-read-budget.ts";
export type { ShellReading } from "./cloud-shell-beside.ts";
export { programName } from "./cloud-shell-hands.ts";
'''
res[3]=blocks[3][0]
assert res[3]=='' , repr(res[3][:80])
# 5 shellReadings doc
res[4]=''' * Each way `script` is read. A quote inside `${...}` is one in a
 * script and a character in double quotes or a heredoc's body, and
 * which of them a part was isn't known. So where a quote alone keeps
 * one from ending sooner, however deep, the whole is read a second
 * time with every such quote a character. Each reading stands
 * alone: a folder changed to or a variable set counts for the
 * commands after it in that reading and in no other. A call found
 * and not run only asks. Where anything is read beside the text's
 * own reading, the whole is paid for from a sum of its own
 * ({@link aside}) and the text's own from `budget`, which it costs
 * what it did; a whole that sum can't pay for is left out.
 *
 * Bash takes a `$'...'` whole for its text and a `$"..."` without
 * its `$`, and these read each as a `$` before a quote. So where one
 * is met the whole is read once more as bash has it
 * ({@link asBashToo}).
'''
res[5]='''): ShellReading[] {
	const { found, asBash } = readingsOf(script, budget);
	return [...found, ...asBash];
}

/** The readings a command's calls are judged from ({@link callReadings}). */
export interface CallReadings {
	/** Those made as ever ({@link shellReadings}'s, but for the last). */
	readonly asEver: ShellReading[];
	/** Main's, where one of those parted from it. */
	readonly asMain?: ShellReading | undefined;
	/** Each made once more as bash has a dollar-quoted string, main's too. */
	readonly asBash: ShellReading[];
'''
res[6]='''	always = false,
): CallReadings {
	const came = budget && { left: budget.left };
	const { found, asBash, parted, partedAsBash } = readingsOf(script, budget);
	const asMainToo = parted || partedAsBash || (always && asBash.length > 0);
	if (!asMainToo) return { asEver: found, asBash };
	// Where only the reading as bash parted, main's is the first, which
	// met what that was made for.
	const main: Reading = { ...AS_MAIN };
	const asMain = parted ? readAsMain(script, came, main) : undefined;
	const more = mainAsBash(script, budget, parted ? main.met : true);
	return { asEver: found, asMain, asBash: [...more, ...asBash] };
'''
res[7]='''): {
	found: ShellReading[];
	asBash: ShellReading[];
	parted: boolean;
	partedAsBash: boolean;
} {
	// Asked for before a reading spends, to be as large as they may be.
	sumAsBash(budget);
	const read = (how: Reading, sum = budget) => {
		const reading: Reading = { ...how };
		const whole = (apart?: ReadBudget) =>
			shellCommands(script, 0, apart, reading);
		const { found, cost } = aside(sum, whole);
		how.parted ||= reading.parted;
		if (found !== undefined && !reading.guessed) {
			spend(sum, cost);
			return { all: found, own: found, ...reading };
		}
		const alone: Reading = { ...how };
		const own = withParted(how, alone, () =>
			shellCommands(script, 0, sum, alone, nonePast(true)),
		);
		const again = reading.again || alone.again;
		const torn = reading.torn || alone.torn;
		const met = reading.met || alone.met;
		return { all: found ?? own, own, again, torn, parted: how.parted, met };
	};
	const first = read({ ...UNREAD });
	const more: Reading = { ...UNREAD, asBash: true };
	const asBash = asBashToo(budget, first.met, (sum) => read(more, sum));
	const partedAsBash = more.parted === true;
	const parted = first.parted === true;
	if (!first.torn) return { found: [first], asBash, parted, partedAsBash };
	// A quote kept one from ending at its first `}`.
	const second = read({ ...UNREAD, quotes: false });
	return { found: [first, second], asBash, parted: true, partedAsBash };
}

/** What `reads` finds, `how` told whether `reading` parted even where it stops. */
function withParted<Found>(how: Reading, reading: Reading, reads: () => Found) {
	try {
		return reads();
	} finally {
		how.parted ||= reading.parted;
	}
}

/**
 * What `reads` finds where the reading before `met` a `$'...'` or a
 * `$"..."`: the script read once more as bash has it, a `$'...'`
 * ended past an apostrophe a backslash stands before and taken for
 * its text, a `$"..."` without its `$`, a `$$` whole, and a
 * backslash inside double quotes kept where bash keeps it; as the
 * reading before was in all else. That one stands as it was, so
 * this only adds. It is paid for from the sum every reading as bash
 * under `budget` is ({@link sumAsBash}), and left out and counted
 * where that runs out ({@link readAsBash}).
 */
function asBashToo(
	budget: ReadBudget | undefined,
	met: boolean | undefined,
	reads: (sum: ReadBudget | undefined) => ShellReading,
): ShellReading[] {
	if (!met) return [];
	const found = readAsBash(budget, reads);
	return found ? [found] : [];
'''
res[8]='''			else if (c === "$" && next === "$" && this.reading.asBash)
				this.add("$$", 2);
			else if (c === "$" && (next === "'" || next === '"'))
				this.dollarQuoted(next);
			else if (c === "$") this.dollar(next);
'''
res[9]=blocks[9][0]
h=blocks[10][0]
a="const end = closing(s, this.at + 1);"
assert h.count(a)==1
h=h.replace(a,"const end = closing(s, this.at + 1, this.reading.asBash);")
a="const end = closing(text, open);"
assert h.count(a)==1
h=h.replace(a,"const end = closing(text, open, this.reading.asBash);")
t=blocks[10][1]
keep=t[:t.index("\tprivate substitution(open: number): void {")]
assert keep.rstrip().endswith("}")
# backslashed first, then HEAD's dollar/ran/braces
res[10]=keep+h
res[11]=blocks[11][0]
res[12]=blocks[12][0]
assert res[12]==''
it=iter(res)
s=pat.sub(lambda m: next(it), s)
def rep(a,b):
    global s
    assert s.count(a)==1,(a[:60],s.count(a))
    s=s.replace(a,b)
rep('''/** A reading that has met nothing yet. */
const UNREAD = { quotes: true, torn: false, guessed: false, again: false };
''','''/** A reading that has met nothing yet. */
const UNREAD = { quotes: true, torn: false, guessed: false, again: false };

/** Main's, that has met nothing yet ({@link shellAsMain}). */
const AS_MAIN = { ...UNREAD, quotes: false, asMain: true };
''')
rep('''/** That reading ({@link shellAsMain}), and whether a text was said again. */
export function readingAsMain(
	script: string,
	budget?: ReadBudget,
): ShellReading {
	const reading: Reading = { ...UNREAD, quotes: false, asMain: true };
	const all = shellCommands(script, 0, budget, reading, nonePast(true));
	return { all, own: all, again: reading.again };
}
''','''/** That reading ({@link shellAsMain}), and whether a text was said again. */
export function readingAsMain(
	script: string,
	budget?: ReadBudget,
): ShellReading {
	return readAsMain(script, budget, { ...AS_MAIN });
}

/** Main's reading of `script`, which `reading` is told of. */
function readAsMain(
	script: string,
	budget: ReadBudget | undefined,
	reading: Reading,
): ShellReading {
	const all = shellCommands(script, 0, budget, reading, nonePast(true));
	return { all, own: all, again: reading.again };
}

/** Main's reading once more as bash has it, where main's `met` cause. */
function mainAsBash(
	script: string,
	budget: ReadBudget | undefined,
	met: boolean | undefined,
): ShellReading[] {
	return asBashToo(budget, met, (sum) =>
		readAsMain(script, sum, { ...AS_MAIN, asBash: true }),
	);
}
''')
rep('''	sumAsBash(budget);
	const main: Reading = { quotes: false, torn: false, asMain: true };
	const first = shellCommands(script, 0, budget, main);
	return [first, ...asBashToo(script, budget, main)];
''','''	sumAsBash(budget);
	const main: Reading = { ...AS_MAIN };
	const first = readAsMain(script, budget, main).all;
	const more = mainAsBash(script, budget, main.met);
	return [first, ...more.map((one) => one.all)];
''')
open(p,'w').write(s)

/**
 * The readings of a shell script the production cloud gate judges
 * from: each way the reader in `cloud-shell.ts` takes it, main's
 * beside them, and each once more as bash has a dollar-quoted string.
 */

import {
	aside,
	type ReadBudget,
	ranOutBefore,
	readAsBash,
	readSooner,
	spend,
	sumAsBash,
	tallied,
} from "./cloud-read-budget.ts";
import {
	type Reading,
	type ShellCommand,
	shellCommands,
	UNREAD,
} from "./cloud-shell.ts";
import {
	nonePast,
	type Seen,
	type ShellReading,
} from "./cloud-shell-beside.ts";
import { mayJoin } from "./cloud-shell-ends.ts";

/** Main's, that has met nothing yet ({@link shellAsMain}). */
const AS_MAIN = { ...UNREAD, quotes: false, asMain: true };

/**
 * Each way `script` is read. A quote inside `${...}` is one in a
 * script and a character in double quotes or a heredoc's body, and
 * which of them a part was isn't known. So where a quote alone keeps
 * one from ending sooner, however deep, the whole is read a second
 * time with every such quote a character. Each reading stands
 * alone: a folder changed to or a variable set counts for the
 * commands after it in that reading and in no other. A call found
 * and not run only asks. Where anything is read beside the text's
 * own reading, the whole is paid for from a sum of its own
 * ({@link aside}) and the text's own from `budget`, which it costs
 * what it did; a whole that sum can't pay for is left out. A quote,
 * a dollar-quoted string or a bracket bash may end sooner that only
 * what is read beside met has the whole alone read once more for
 * it, so paid too, and the text's own, which met none, is not.
 *
 * Bash takes a `$'...'` whole for its text and a `$"..."` without
 * its `$`, and these read each as a `$` before a quote. So where one
 * is met the whole is read once more as bash has it
 * ({@link asBashToo}). And where bash may end a `$( )` in a text
 * sooner than it was read to, at a `(` or a quote a comment or a
 * `\${...}` holds, the whole is read once more as bash has it with
 * each ended there ({@link readSooner}).
 */
export function shellReadings(
	script: string,
	budget?: ReadBudget,
): ShellReading[] {
	const { found, asBash, sooner } = readingsOf(script, budget);
	return [...found, ...asBash, ...sooner];
}

/** The readings a command's calls are judged from ({@link callReadings}). */
export interface CallReadings {
	/** Those made as ever ({@link shellReadings}'s, but for the last). */
	readonly asEver: ShellReading[];
	/** Main's, where one of those parted from it. */
	readonly asMain?: ShellReading | undefined;
	/** Each made once more as bash has a dollar-quoted string, main's too. */
	readonly asBash: ShellReading[];
	/** Those among them that main never made, which stand last. */
	readonly late: ShellReading[];
}

/**
 * Each reading a command's calls are judged from: those of
 * {@link shellReadings} and, where one parted from main's, main's
 * too ({@link readingAsMain}). Main ended a `${` at its first `}` and
 * read what stood past it as script, so a call it found there is
 * found still, beside what is read now. Its reading is paid as main
 * paid for it, from a sum of its own as large as `budget` came, so
 * the readings made now are paid no less for it. Main reads a
 * command that holds a dollar-quoted string once more as bash has
 * it, and so is its reading here: where a reading parted from it,
 * or with `always` wherever one was read as bash, and before the
 * others so read. The reading that ends a bracket sooner is the
 * last of them, and brings no reading of main's with it.
 */
export function callReadings(
	script: string,
	budget?: ReadBudget,
	always = false,
): CallReadings {
	const came = budget && { left: budget.left };
	const made = readingsOf(script, budget);
	const { found, asBash, sooner, late, parted, partedAsBash } = made;
	const asMainToo = parted || partedAsBash || (always && asBash.length > 0);
	if (!asMainToo)
		return { asEver: found, asBash: [...asBash, ...sooner], late };
	// Where only the reading as bash parted, main's is the first, which
	// met what that was made for.
	const main: Reading = { ...AS_MAIN };
	const asMain = parted ? readAsMain(script, came, main) : undefined;
	const more = mainAsBash(script, budget, parted ? main.met : true);
	const all = [...more, ...asBash, ...sooner];
	return { asEver: found, asMain, asBash: all, late };
}

/**
 * The readings of {@link shellReadings}, and whether one made as ever
 * `parted` from main's, or the one made as bash did from main's so
 * read. Those in `sooner` stand last: one only a guess asked for as
 * bash, the one that ends a bracket sooner, and that for a guess.
 * All of them but the first are `late`: main read a text as bash
 * where only a guess met a dollar-quoted string, and made no other.
 */
interface Readings {
	found: ShellReading[];
	asBash: ShellReading[];
	sooner: ShellReading[];
	late: ShellReading[];
	parted: boolean;
	partedAsBash: boolean;
}

/**
 * A text's readings and what they left of its budget, by what that
 * was, with how many readings ran out of their sum in the making.
 */
const READ = new Map<
	string,
	{ made: Readings; left?: ReadBudget; ranOut: number }
>();

/** The most characters the texts kept there have in all, each with its budget. */
const MOST_KEPT = 64_000;

/** `budget`, or one made, left as `was` in itself and each sum it holds. */
function leftAs<Sum extends ReadBudget>(was: Sum, budget?: Sum): Sum {
	const { asBash, sooner, ...own } = was;
	const left = Object.assign(budget ?? {}, own) as Sum;
	if (asBash) left.asBash = leftAs(asBash, left.asBash);
	if (sooner) left.sooner = leftAs(sooner, left.sooner);
	return left;
}

/**
 * The readings of `script` ({@link readingsMade}), said again where
 * they were made before of a budget that stood as this one, which
 * is left as that was: each judgement of a command reads its text
 * anew for its steps and for its calls, and reads the same. They are
 * kept while the texts kept are {@link MOST_KEPT} characters in all,
 * the one said longest ago going first: a command is judged up to
 * nine times, with each file it runs read between. Readings said
 * again lack what ran out in their making, so a caller that keeps a
 * tally hears of that each time, as it did the first.
 */
function readingsOf(script: string, budget?: ReadBudget): Readings {
	const key = `${JSON.stringify(budget)} ${script}`;
	const kept = READ.get(key);
	if (kept?.left) leftAs(kept.left, budget);
	if (kept) {
		READ.delete(key);
		READ.set(key, kept);
		ranOutBefore(kept.ranOut);
		return kept.made;
	}
	const { found: made, ranOut } = tallied(() => readingsMade(script, budget));
	let size = key.length;
	for (const old of READ.keys()) size += old.length;
	for (const old of READ.keys()) {
		if (size <= MOST_KEPT) break;
		READ.delete(old);
		size -= old.length;
	}
	READ.set(key, { made, left: structuredClone(budget), ranOut });
	return made;
}

/** How a text's readings take a `"` that a `${` in double quotes holds. */
type Held = Pick<Reading, "seen" | "kept" | "numbered">;

/**
 * The readings of `script`. Bash matches each quote written inside
 * a `${` that double quotes hold, so a `"` there ends no word; and
 * which `"` it matches can't be told without reading as bash does.
 * So every reading is made with none held, as each was before one
 * was, and where one of them says a `${` may hold a `"` every
 * reading is made again with each held ({@link readingsJoined} with
 * `kept`): all that a line with a held quote is read with, a bracket
 * ended sooner or held farther and the lines below a name among
 * them. Those stand last, with the readings main never made, and
 * take no place, name or sum of one made before: they are paid from
 * a sum of their own as large as the budget came, as those that
 * join a heredoc's name are, and a text's own that this sum can't
 * pay for stops the judgement as it does read from the budget. Where
 * a `$$`
 * stands before a `{` they are made a third time, with that brace
 * taken for a `${`, as they were once made: bash opens nothing
 * there, and no line asked about is to go unasked.
 */
function readingsMade(script: string, budget?: ReadBudget): Readings {
	const seen: Seen = { held: false, numbered: false };
	const came = budget && { left: budget.left };
	const made = readingsJoined(script, budget, { seen });
	if (!seen.held) return made;
	const held = (seen.numbered ? [true, false] : [true]).map((numbered) => {
		const how = { seen, kept: true, numbered };
		return readingsJoined(script, came && { ...came }, how);
	});
	const all = held.flatMap((one) => [
		...one.found,
		...one.asBash,
		...one.sooner,
	]);
	return {
		...made,
		sooner: [...made.sooner, ...all],
		late: [...made.late, ...all],
		parted: made.parted || held.some((one) => one.parted),
		partedAsBash: made.partedAsBash || held.some((one) => one.partedAsBash),
	};
}

/**
 * {@link readingsMade}'s, each made as `held` says. Bash joins a line
 * a lone backslash ends
 * to the next before it reads a heredoc's name, and main did not:
 * it named none there and read the lines below as commands. So
 * where a name may be so joined main's readings are made as they
 * were, with none joined, and those that join one are `late` and
 * stand last, paid from a sum of their own as large as the budget
 * came: what bash runs is read no less, and nothing main read has a
 * place taken.
 */
function readingsJoined(
	script: string,
	budget: ReadBudget | undefined,
	held: Held,
): Readings {
	if (!mayJoin(script)) return readingsNamed(script, budget, false, held);
	const came = budget && { left: budget.left };
	const mains = readingsNamed(script, budget, true, held);
	const ours = readingsNamed(script, came, false, held);
	const all = [...ours.found, ...ours.asBash, ...ours.sooner];
	const [sooner, late] = [mains.sooner, mains.late].map((those) => [
		...those,
		...all,
	]) as [ShellReading[], ShellReading[]];
	return { ...mains, sooner, late };
}

/** {@link readingsJoined}'s, a heredoc's name `unjoined` or as bash has it. */
function readingsNamed(
	script: string,
	budget: ReadBudget | undefined,
	unjoined: boolean,
	held: Held,
): Readings {
	const unread: Reading = { ...UNREAD, unjoined, ...held };
	// Asked for before a reading spends, to be as large as they may be.
	sumAsBash(budget);
	const came = budget && { left: budget.left };
	const read = (how: Reading, sum = budget) => {
		const reading: Reading = { ...how, less: true };
		const whole = (apart?: ReadBudget) =>
			shellCommands(script, 0, apart, reading);
		const { found, cost } = aside(sum, whole);
		how.parted ||= reading.parted;
		if (found !== undefined && !reading.guessed) {
			spend(sum, cost);
			return { all: found, own: found, ...reading, guess: undefined };
		}
		const alone: Reading = { ...how };
		const own = shellCommands(script, 0, sum, alone, nonePast(true));
		how.parted ||= alone.parted;
		const again = reading.again || alone.again;
		const { torn, met, soon } = alone;
		// What only the commands read beside met.
		const guess = found && {
			torn: reading.torn && !torn,
			met: reading.met && !met,
			soon: reading.soon && !soon,
		};
		const parted = how.parted;
		const unsure = reading.unsure || alone.unsure;
		if (found && reading.more) heldFarther(how, reading);
		const kept = { again, torn, parted, met, soon, unsure, guess };
		return { all: found ?? own, own, ...kept };
	};
	// A reading that only what a guess met asks for: the whole so
	// read, from a sum of its own as large as the budget came, the
	// text's own being as it was. As bash it is not: a backslash in
	// double quotes stays, so with `own` the text's is read so too,
	// from a sum of its own as well.
	const beside = (how: Reading, own = false, lines = false) => {
		const reading: Reading = { ...how, less: true };
		const whole = (sum?: ReadBudget) => shellCommands(script, 0, sum, reading);
		const { found } = aside(came, whole);
		if (!found) return [];
		const alone = (sum?: ReadBudget) =>
			shellCommands(script, 0, sum, { ...how }, nonePast(true));
		const text = own ? aside(came, alone).found : undefined;
		const { again, soon, met } = reading;
		if (reading.more) heldFarther(how, reading, lines);
		return [{ all: found, own: text ?? [], again, guess: { soon, met } }];
	};
	// Each whole is read with a bracket held only as far as main held
	// one, which is main's guess as it was. Where bash may hold one
	// farther, the whole so held is read too, from a sum of its own,
	// and stands last, with the readings main never made: as bash
	// too where only it met what that is for, and ended sooner.
	const farther: ShellReading[] = [];
	const heldFarther = (how: Reading, main: Reading, lines = false): void => {
		const reading: Reading = { ...how };
		const whole = (sum?: ReadBudget) => shellCommands(script, 0, sum, reading);
		const { found } = aside(came, whole);
		if (!found) return;
		const { again, soon, met } = reading;
		farther.push({ all: found, own: [], again, lines });
		const asBash = met && !main.met && !how.asBash;
		const sooner = soon && !main.soon && !how.sooner;
		if (asBash || sooner)
			heldFarther({ ...how, asBash: true, sooner: !asBash }, main, lines);
	};
	const first = read({ ...unread });
	const more: Reading = { ...unread, asBash: true };
	const asBash = asBashToo(budget, first.met, (sum) => read(more, sum));
	const guessAsBash = first.guess?.met ? beside(more, true) : [];
	// As bash has a quote, one may end sooner that didn't before.
	const soon = first.soon || asBash.some((one) => one.soon);
	const ended = soon
		? readSooner(budget, (sum) => read({ ...more, sooner: true }, sum))
		: undefined;
	const guessSoon = [first, ...asBash, ...guessAsBash].some(
		(one) => one.guess?.soon,
	);
	const guessSooner = guessSoon ? beside({ ...more, sooner: true }) : [];
	// What stands below a name bash may read otherwise is read in a
	// reading more as ever, as bash and ended sooner, the last of
	// all: a guess that takes no place, name or sum of any reading
	// main made. With none made as bash, the text's own is read so
	// beside them. There a quote is one, as in any script.
	const lines = (how: Reading, own = false) =>
		beside({ ...how, below: 0, work: 0 }, own, true).map((one) => ({
			...one,
			lines: true,
		}));
	const made = asBash.length + guessAsBash.length > 0;
	const unsure = [first, ...asBash, ended].some((one) => one?.unsure);
	const below = unsure ? lines({ ...unread }) : [];
	if (below.some((one) => one.guess.met)) below.push(...lines(more, !made));
	if (below.some((one) => one.guess.soon))
		below.push(...lines({ ...more, sooner: true }));
	const soonest = [...(ended ? [ended] : []), ...guessSooner];
	const late = [...soonest, ...below, ...farther];
	const sooner = [...guessAsBash, ...late];
	const partedAsBash = more.parted === true;
	const parted = first.parted === true;
	const both = { asBash, sooner, late, partedAsBash };
	// Where a `${` in double quotes may hold a `"`, the whole is read
	// with it held, as bash, a quote read as one and as a letter,
	// whether or not a dollar-quoted string was met: beside every
	// reading made with none held, and last of them.
	const heldToo = (): void => {
		if (!held.seen?.held || held.kept) return;
		const kept = [true, false].flatMap((quotes) =>
			beside({ ...more, quotes, kept: true, numbered: true }),
		);
		for (const last of [sooner, late]) last.push(...kept);
	};
	if (!first.torn) {
		const guessTorn = first.guess?.torn
			? beside({ ...unread, quotes: false })
			: [];
		heldToo();
		return { found: [first, ...guessTorn], ...both, parted };
	}
	// A quote kept one from ending at its first `}`.
	const second = read({ ...unread, quotes: false });
	heldToo();
	return { found: [first, second], ...both, parted: true };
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
function asBashToo<Found extends ShellReading>(
	budget: ReadBudget | undefined,
	met: boolean | undefined,
	reads: (sum: ReadBudget | undefined) => Found,
): Found[] {
	if (!met) return [];
	const found = readAsBash(budget, reads);
	return found ? [found] : [];
}

/**
 * The simple commands of `script` as main read it, before the gate
 * read a file with its words: a `${` ended at the first `}` and
 * nothing inside it was run, a `trap`'s word was no script, a
 * heredoc was named by one pair of quotes at most, and its body was
 * read once. What the gate found then is found by this, so that no
 * reading since takes its place.
 */
export function shellAsMain(
	script: string,
	budget?: ReadBudget,
): ShellCommand[] {
	return readingAsMain(script, budget).all;
}

/** That reading ({@link shellAsMain}), and whether a text was said again. */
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

/**
 * The readings main makes of `script`: its own ({@link shellAsMain})
 * and, where that meets a dollar-quoted string, the same once more
 * as bash has one, paid for and counted as {@link asBashToo} says.
 */
export function mainReadings(
	script: string,
	budget?: ReadBudget,
): [ShellReading, ...ShellReading[]] {
	sumAsBash(budget);
	const main: Reading = { ...AS_MAIN };
	const first = readAsMain(script, budget, main);
	return [first, ...mainAsBash(script, budget, main.met)];
}

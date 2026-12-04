/**
 * What a word of a secret ask's command may be made into by what reads
 * it, for the names the words are searched for (room-ask-production.ts).
 *
 * A name need not be written to be said. A shell makes
 * `prod-{project,x}` into `prod-project` and one more word; curl
 * makes an address's `{a,b}` and `[a-c]` into each address in turn,
 * with no shell at all. Whether anything reads a
 * word so is the program's to say (git's alias, tmux and make each
 * hand a word to a shell), so every word is read as though something
 * did: what it could be made into is worked out here, and searched as
 * the word itself is (the round on #2748, A).
 *
 * Since 4 December a room may not ask for those programs at all
 * (room-ask-programs.ts), and a shell is handed only a line that
 * holds no list or pattern outside quotes, and curl is given a brace
 * or a bracket in an address only with `--globoff`, which sends the
 * word as written (room-ask-sends.ts). Some of what a room may ask
 * for still makes a word into others: the shell of a pod, handed the
 * words after `kubectl exec --`, curl, which takes a list for the
 * files `-T` sends, and the tools for storage, which read a pattern
 * in an object's name. So a project's name is sought in what a word could be
 * made into, and elsewhere all the same: a name shown to Joel in
 * pieces is not put to him.
 *
 * Only what is made from the word alone is worked out: a list or a
 * run in braces and a range in brackets. What a `$` would fill in is
 * refused before it is read (room-ask-plain.ts). Until 5 December a
 * shell's pattern for a file's name was matched against a tool's name
 * too; no tool's name is sought any more (room-ask-command.ts).
 */

/** The most words one word is made into before it is taken as unread. */
const MOST_MADE = 256;

/**
 * The most characters read in looking for one word's choices before
 * it is taken as unread. A word of braces that never close is read
 * again from each, and every word made from it again: 8 KiB of them
 * took minutes, on the machine every ask is judged on (the round on
 * #2753, G). An honest body of that size, braces closed, takes a
 * hundredth of this.
 */
const MOST_STEPS = 4_000_000;

/** How many characters a making has read so far. */
interface Spent {
	steps: number;
}

/** A choice a word holds: where it stands, and each thing it may be. */
interface Choice {
	readonly from: number;
	readonly to: number;
	readonly options: readonly string[];
}

/** Where the brace opened at `from` closes, or nothing where it doesn't. */
function closes(text: string, from: number, spent: Spent): number | undefined {
	let depth = 0;
	for (let at = from; at < text.length; at += 1) {
		if (text[at] === "{") depth += 1;
		if (text[at] === "}") depth -= 1;
		if (depth === 0) {
			spent.steps += at - from;
			return at;
		}
	}
	spent.steps += text.length - from;
	return undefined;
}

/** A list's parts, split at the commas that stand in no inner braces. */
function parts(list: string): string[] {
	const found: string[] = [];
	let depth = 0;
	let part = "";
	for (const char of list) {
		if (char === "{") depth += 1;
		if (char === "}") depth -= 1;
		if (char === "," && depth === 0) {
			found.push(part);
			part = "";
		} else part += char;
	}
	return [...found, part];
}

/**
 * Each step from `first` to `last`, where both are one letter or both
 * are whole numbers; one more than `MOST_MADE` at most, which is
 * enough to say there are too many. A number written with a nought
 * before it keeps its width, as curl's `[001-003]` does: until 4
 * December `[012-012]` was made into `12`, and a name ending `012`
 * went unmade (the round on #2753, E). A shell's run takes the wider
 * of its two numbers where either starts with a nought; curl's range
 * takes its first number's width and never its last's, so `[2-012]`
 * ends at `12`, which was made as `012` until the round on #2758
 * (E). Numbers past what a count holds exactly are no range to curl
 * or to a shell, and none here.
 */
function steps(
	first: string,
	last: string,
	as: "run" | "range",
): string[] | undefined {
	const letters = /^[A-Za-z]$/.test(first) && /^[A-Za-z]$/.test(last);
	const numbers = /^\d{1,15}$/.test(first) && /^\d{1,15}$/.test(last);
	if (!(letters || numbers)) return undefined;
	const from = letters ? first.charCodeAt(0) : Number(first);
	const to = letters ? last.charCodeAt(0) : Number(last);
	const count = Math.min(Math.abs(to - from), MOST_MADE) + 1;
	const noughts = (number: string) => /^0\d/.test(number);
	const width =
		as === "range"
			? noughts(first)
				? first.length
				: 0
			: noughts(first) || noughts(last)
				? Math.max(first.length, last.length)
				: 0;
	return Array.from({ length: count }, (_, at) => {
		const step = from + (to < from ? -at : at);
		return letters
			? String.fromCharCode(step)
			: String(step).padStart(width, "0");
	});
}

/**
 * The first choice `text` holds: a list in braces (`{a,b}`), a run in
 * braces (`{a..c}`), or a range in brackets as curl reads one
 * (`[a-c]`, `[1-9:2]`).
 */
function choiceIn(text: string, spent: Spent): Choice | undefined {
	let from = text.indexOf("{");
	for (; from !== -1; from = text.indexOf("{", from + 1)) {
		if (spent.steps > MOST_STEPS) return undefined;
		const to = closes(text, from, spent);
		if (to === undefined) continue;
		const inner = text.slice(from + 1, to);
		const listed = parts(inner);
		const run = /^([^.]+)\.\.([^.]+)/.exec(inner);
		const options =
			listed.length > 1
				? listed
				: run && steps(run[1] ?? "", run[2] ?? "", "run");
		if (options) return { from, to: to + 1, options };
	}
	const range = /\[([A-Za-z0-9]+)-([A-Za-z0-9]+)(?::\d+)?\]/.exec(text);
	const options = range && steps(range[1] ?? "", range[2] ?? "", "range");
	return range && options
		? { from: range.index, to: range.index + range[0].length, options }
		: undefined;
}

/**
 * Every word `text` may be made into by its lists and ranges, itself
 * alone where it holds none, or nothing where there are more than
 * `MOST_MADE` or finding them reads past `MOST_STEPS`.
 */
export function madeFrom(text: string): string[] | undefined {
	const spent: Spent = { steps: 0 };
	let made = [text];
	for (;;) {
		const next: string[] = [];
		let chose = false;
		for (const each of made) {
			const choice = choiceIn(each, spent);
			if (spent.steps > MOST_STEPS) return undefined;
			if (!choice) {
				next.push(each);
				continue;
			}
			chose = true;
			for (const option of choice.options) {
				next.push(each.slice(0, choice.from) + option + each.slice(choice.to));
			}
		}
		if (next.length > MOST_MADE) return undefined;
		if (!chose) return next;
		made = next;
	}
}

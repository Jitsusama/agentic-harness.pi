/**
 * What a word of a secret ask's command may be made into by what reads
 * it, for the names the words are searched for (room-ask-production.ts).
 *
 * A name need not be written to be said. A shell makes `ku{be,}ctl`
 * into `kubectl` and one more word, and `/bin/kubect?` into whatever
 * file it matches; curl makes an address's `{a,b}` and `[a-c]` into
 * each address in turn, with no shell at all. Whether anything reads a
 * word so is the program's to say (git's alias, tmux and make each
 * hand a word to a shell), so every word is read as though something
 * did: what it could be made into is worked out here, and searched as
 * the word itself is (the round on #2748, A).
 *
 * Only what is made from the word alone is worked out. A pattern is
 * matched against a name, never against the files on this machine, and
 * what a `$` would fill in is refused before it is read
 * (room-ask-plain.ts).
 */

/** The most words one word is made into before it is taken as unread. */
const MOST_MADE = 256;

/** A choice a word holds: where it stands, and each thing it may be. */
interface Choice {
	readonly from: number;
	readonly to: number;
	readonly options: readonly string[];
}

/** Where the brace opened at `from` closes, or nothing where it doesn't. */
function closes(text: string, from: number): number | undefined {
	let depth = 0;
	for (let at = from; at < text.length; at += 1) {
		if (text[at] === "{") depth += 1;
		if (text[at] === "}") depth -= 1;
		if (depth === 0) return at;
	}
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
 * enough to say there are too many.
 */
function steps(first: string, last: string): string[] | undefined {
	const letters = /^[A-Za-z]$/.test(first) && /^[A-Za-z]$/.test(last);
	const numbers = /^\d+$/.test(first) && /^\d+$/.test(last);
	if (!(letters || numbers)) return undefined;
	const from = letters ? first.charCodeAt(0) : Number(first);
	const to = letters ? last.charCodeAt(0) : Number(last);
	const count = Math.min(Math.abs(to - from), MOST_MADE) + 1;
	return Array.from({ length: count }, (_, at) => {
		const step = from + (to < from ? -at : at);
		return letters ? String.fromCharCode(step) : String(step);
	});
}

/**
 * The first choice `text` holds: a list in braces (`{a,b}`), a run in
 * braces (`{a..c}`), or a range in brackets as curl reads one
 * (`[a-c]`, `[1-9:2]`).
 */
function choiceIn(text: string): Choice | undefined {
	let from = text.indexOf("{");
	for (; from !== -1; from = text.indexOf("{", from + 1)) {
		const to = closes(text, from);
		if (to === undefined) continue;
		const inner = text.slice(from + 1, to);
		const listed = parts(inner);
		const run = /^([^.]+)\.\.([^.]+)/.exec(inner);
		const options =
			listed.length > 1 ? listed : run && steps(run[1] ?? "", run[2] ?? "");
		if (options) return { from, to: to + 1, options };
	}
	const range = /\[([A-Za-z0-9]+)-([A-Za-z0-9]+)(?::\d+)?\]/.exec(text);
	const options = range && steps(range[1] ?? "", range[2] ?? "");
	return range && options
		? { from: range.index, to: range.index + range[0].length, options }
		: undefined;
}

/**
 * Every word `text` may be made into by its lists and ranges, itself
 * alone where it holds none, or nothing where there are more than
 * `MOST_MADE`.
 */
export function madeFrom(text: string): string[] | undefined {
	let made = [text];
	for (;;) {
		const next: string[] = [];
		let chose = false;
		for (const each of made) {
			const choice = choiceIn(each);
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

/**
 * A path a word ends in, from the root, the home folder, here or the
 * folder above, standing at the word's start or after what is part of
 * no path (`alias.x=!~/bin/x`). An address's `//` starts none, and
 * neither does a path from nowhere (`*\/*` in a header).
 */
const ENDS_IN_A_PATH = /(?:^|[^A-Za-z0-9_.~/*?[\]-])((?:~|\.{1,2})?\/[^/].*)$/;

/**
 * What the last part of the path `word` ends in matches as a shell's
 * pattern for a file's name, or nothing where it ends in no such path
 * or the path holds no pattern there. A path may name a program by
 * one (`/run/current-system/sw/bin/kubect?`).
 */
export function patternOf(word: string): RegExp | undefined {
	const path = ENDS_IN_A_PATH.exec(word)?.[1] ?? "";
	const last = path.slice(path.lastIndexOf("/") + 1);
	if (!/[*?[]/.test(last)) return undefined;
	let source = "";
	for (let at = 0; at < last.length; at += 1) {
		const char = last[at] ?? "";
		const end = char === "[" ? last.indexOf("]", at + 2) : -1;
		if (char === "*") source += ".*";
		else if (char === "?") source += ".";
		else if (end !== -1) {
			const set = last.slice(at + 1, end);
			const not = /^[!^]/.test(set);
			const members = (not ? set.slice(1) : set).replace(/[\\\]^]/g, "\\$&");
			source += `[${not ? "^" : ""}${members}]`;
			at = end;
		} else source += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}
	return new RegExp(`^${source}$`);
}

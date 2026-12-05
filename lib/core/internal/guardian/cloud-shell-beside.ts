/**
 * What the reader in `cloud-shell.ts` finds beside its own reading of
 * a line: how one call is told from another, where the calls a
 * heredoc's writing shell makes are put among the line's commands, how
 * far a reading beside a text has got, and which braces open and close
 * a group inside a `${ command; }`.
 */

import type { ShellCommand } from "./cloud-shell.ts";

/**
 * The readings made beside a text's own, and the ways a backtick
 * pair is read beside the way it stands.
 */
type Kind = "braces" | "bracket" | "joined" | "ways";

/** How far each kind of reading has got in a text, by depth. */
type Marks = Record<Kind, number[]>;

/**
 * Where a text stands in the one it was cut from, and how far the
 * readings beside that one have got: the commands of a
 * `${ command; }`, what a `$( )` holds past a bracket that closes
 * nothing to bash, and what a `$` a backslash joins to its bracket
 * runs. Each is kept by the depth it was read from and shared by
 * every reader of a part of the same text, so no stretch is read
 * beside twice from one depth, whichever reader comes to it, and a
 * text costs its length a fixed number of times over. A reading
 * that ran on over a later one's place leaves that one unmade. A
 * text that is no part of another, as a heredoc's body with its
 * lines joined, is known by its words in `texts`, which the whole
 * script shares: one worded as a text read before is that text.
 */
export interface Past {
	readonly at: number;
	readonly marks: Marks;
	readonly texts: Map<string, Marks>;
}

/** No reading made yet. */
const none = (): Marks => ({ braces: [], bracket: [], joined: [], ways: [] });

/** The record of a script cut from no other, with nothing read yet. */
export function nonePast(): Past {
	return { at: 0, marks: none(), texts: new Map() };
}

/** The record of the part of `past`'s text that starts at `from`. */
export function within(past: Past, from: number): Past {
	return { ...past, at: past.at + from };
}

/** The record of `text`, made of `past`'s script and no part of it. */
export function apart(past: Past, text: string): Past {
	const marks = past.texts.get(text) ?? none();
	past.texts.set(text, marks);
	return { at: 0, marks, texts: past.texts };
}

/** Whether no reading of `kind` from `depth` has got to `at` yet. */
export function unread(
	past: Past,
	kind: Kind,
	depth: number,
	at: number,
): boolean {
	return past.at + at >= (past.marks[kind][depth] ?? 0);
}

/** Keeps that a reading of `kind` from `depth` got to `to`. */
export function mark(past: Past, kind: Kind, depth: number, to: number): void {
	const list = past.marks[kind];
	list[depth] = Math.max(list[depth] ?? 0, past.at + to);
}

/** The words that end a compound command, after which one could start. */
const CLOSERS = new Set(["fi", "done", "esac"]);

/** The words a command may follow in the same command's words. */
const LEADS = new Set([
	..."if then else elif while until do ! time { coproc".split(" "),
]);

/** The words a name follows that a group may follow in turn. */
const NAMERS = new Set(["function", "coproc"]);

/**
 * What the words of the command at hand say of a brace inside a
 * `${ command; }`, kept as each word ends, so a brace costs no walk
 * over them. Bash takes a brace for a group's where a command could
 * start, which is also after a word that leads one or ends a
 * compound one.
 */
export class Group {
	private count = 0;
	private leads = true;
	private ends = true;
	private named = false;
	private test = false;
	private last = "";

	/** Takes the command's next word. */
	word(text: string, quoted: boolean): void {
		if (this.count === 0) {
			this.named = !quoted && NAMERS.has(text);
			this.test = !quoted && text === "[[";
			this.ends = !quoted && CLOSERS.has(text);
		}
		this.count += 1;
		this.leads &&= !quoted && LEADS.has(text);
		this.last = text;
	}

	/** Starts the next command. */
	clear(): void {
		this.count = 0;
		this.leads = true;
		this.ends = true;
	}

	/**
	 * Whether a `{` here opens a group: after no word or words that
	 * lead a command, as `then {`, and after a function's name.
	 */
	get opens(): boolean {
		return this.leads || (this.named && this.count === 2);
	}

	/**
	 * Whether a `}` here closes something: after no word, after a
	 * word that ends a compound command, which only its like may
	 * follow, as `fi fi`, and after the `]]` of a `[[`.
	 */
	get closes(): boolean {
		if (this.ends) return true;
		return this.test && this.last === "]]";
	}
}

/**
 * A command as what is judged of it: whether a pipe feeds it, and its
 * words, each marked where it is quoted.
 */
function said(command: ShellCommand): string {
	const words = command.words.map((w) => [w.text, w.quoted]);
	return JSON.stringify([command.piped, words]);
}

/**
 * Whether `found` says each of `added`, in the same order: what a
 * second reading of the same text adds to the first, which is then
 * nothing. One command worded as another is not left out for that
 * alone, since where it stands may be what it means: a variable used
 * after it is set, a file run after a `cd`.
 */
export function saidIn(
	added: readonly ShellCommand[],
	found: readonly ShellCommand[],
): boolean {
	const all = found.map(said);
	let at = 0;
	for (const one of added) {
		at = all.indexOf(said(one), at) + 1;
		if (at === 0) return false;
	}
	return true;
}

/**
 * Puts each list of `puts` before the command at the place it is
 * kept under, among `commands` from `start` on: one pass over them,
 * however many lists there are. A place past the last command puts
 * its list last.
 */
export function putBefore(
	commands: ShellCommand[],
	start: number,
	puts: ReadonlyMap<number, readonly ShellCommand[]>,
): void {
	const line = commands.splice(start);
	// One at a time: a line may hold more commands than a call takes.
	for (const [i, one] of line.entries()) {
		for (const put of puts.get(start + i) ?? []) commands.push(put);
		commands.push(one);
	}
	for (const put of puts.get(start + line.length) ?? []) commands.push(put);
}

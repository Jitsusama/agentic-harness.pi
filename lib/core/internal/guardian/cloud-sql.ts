/**
 * SQL a cloud call carries in its words, read for what it deletes.
 *
 * The production-cloud gate asks this of the text of a `bq query` or a
 * `gcloud spanner databases execute-sql`. The text is a stranger's
 * where a door judges it, so it is read by hand and forwards: space
 * and comments are marked once, and each word a statement could start
 * with is then followed a bounded way, never backing up. Reading takes
 * time that grows with the text's length and no faster, whatever the
 * text is made of, and a budget pays for each step as it is taken.
 */

import { type ReadBudget, spend } from "./cloud-shell.ts";

/** A word a grave statement can open with. */
const SQL_START =
	/\b(?:DROP|TRUNCATE|DELETE|THEN|CREATE|ALTER|EXECUTE|GRANT|REVOKE)\b/gi;

/** Where a comment could open. */
const COMMENT_START = /(?=--|#|\/\*)/g;

/** The most of a comment that is read, between its marks. */
const MOST_COMMENT = 200;

/** The most comments one gap between two words holds. */
const MOST_COMMENTS = 20;

/** The longest name of a table that is read. */
const MOST_NAME = 200;

/** How far past a `GRANT` or `REVOKE` what it is made on may stand. */
const GRANT_REACH = 200;

/** A word of a statement, read where it stands and nowhere after. */
const word = (words: string) => new RegExp(`(?:${words})\\b`, "iy");

const DROPPED = word(
	"TABLE|DATABASE|SCHEMA|VIEW|COLUMN|MATERIALIZED|EXTERNAL|SNAPSHOT|FUNCTION|PROCEDURE|MODEL|INDEX|ROW",
);
const REPLACED = word("TABLE|VIEW|MATERIALIZED|EXTERNAL");
const GRANTED_ON = word("SCHEMA|TABLE|VIEW|EXTERNAL|MATERIALIZED");
const ALL = word("ALL");
const ROW = word("ROW");
const TABLE = word("TABLE");
const FROM = word("FROM");
const WHERE = word("WHERE");
const DELETE = word("DELETE");
const DROP = word("DROP");
const OR = word("OR");
const REPLACE = word("REPLACE");
const IMMEDIATE = word("IMMEDIATE");

/** An `ON` that what a grant is made on may follow. */
const GRANT_ON = /\sON\b/gi;

/** A text marked for reading, and who pays for each step. */
interface Marked {
	readonly text: string;
	/** Where the run of space that holds each character ends. */
	readonly spaceEnds: Int32Array;
	/** Where each comment a gap can read ends, by where it opens. */
	readonly comments: ReadonlyMap<number, number>;
	readonly budget: ReadBudget | undefined;
	/** Where an `ON` stands with what a grant is made on after it. */
	objects?: readonly number[];
	/** The first of `objects` no grant read so far could reach. */
	object: number;
}

/**
 * Where the run of space that holds each character of `text` ends: its
 * own place for one that is no space, so a run is passed in one step
 * from wherever a reading meets it.
 */
function spaceEndsIn(text: string): Int32Array {
	const ends = new Int32Array(text.length + 1);
	ends[text.length] = text.length;
	for (let at = text.length - 1; at >= 0; at--)
		ends[at] = /\s/.test(text.charAt(at)) ? (ends[at + 1] ?? at) : at;
	return ends;
}

/**
 * Where each comment in `text` ends, by where it opens: a block at its
 * first close, a line at its break, and only those no longer than a
 * gap reads. One that closes too far on, or never, is no comment.
 */
function commentsIn(text: string): Map<number, number> {
	const closes = { "\n": -1, "*/": -1 };
	const close = (mark: "\n" | "*/", from: number) => {
		if (closes[mark] < from) {
			const at = text.indexOf(mark, from);
			closes[mark] = at < 0 ? Number.POSITIVE_INFINITY : at;
		}
		return closes[mark];
	};
	const ends = new Map<number, number>();
	for (const { index: at } of text.matchAll(COMMENT_START)) {
		const mark = text[at] === "/" ? "*/" : "\n";
		const from = at + (text[at] === "#" ? 1 : 2);
		const closed = close(mark, from);
		if (closed - from <= MOST_COMMENT) ends.set(at, closed + mark.length);
	}
	return ends;
}

/** Whether a comment's opening mark stands at `at`. */
function opensComment(text: string, at: number): boolean {
	const mark = text.charAt(at);
	if (mark === "#") return true;
	const next = text.charAt(at + 1);
	return (mark === "-" && next === "-") || (mark === "/" && next === "*");
}

/**
 * Where the gap that opens at `at` ends, or -1 where none opens: space,
 * or a comment, which a database reads as space, so `DROP/**\/TABLE`
 * drops. A comment's mark opens one even where the comment never
 * closes, and then nothing a statement goes on with follows it.
 */
function gapEnd(marked: Marked, at: number): number {
	const { text, spaceEnds, comments } = marked;
	let end = spaceEnds[at] ?? at;
	if (end === at && !opensComment(text, at)) return -1;
	for (let read = 0; read < MOST_COMMENTS; read++) {
		const closed = comments.get(end);
		if (closed === undefined) break;
		spend(marked.budget, 1);
		end = spaceEnds[closed] ?? closed;
	}
	return end;
}

/** Where `one` ends if it stands at `at`, or -1. */
function wordEnd(marked: Marked, at: number, one: RegExp): number {
	spend(marked.budget, 1);
	one.lastIndex = at;
	return one.test(marked.text) ? one.lastIndex : -1;
}

/**
 * Where `words` end if they stand from `at`, a gap before each, or -1.
 * The first is taken to follow a word, so its gap is read too.
 */
function wordsEnd(marked: Marked, at: number, ...words: RegExp[]): number {
	let end = at;
	for (const one of words) {
		end = gapEnd(marked, end);
		if (end < 0) return -1;
		end = wordEnd(marked, end, one);
		if (end < 0) return -1;
	}
	return end;
}

/**
 * Where a table's name that opens at `at` could end: one in backticks,
 * whatever it holds but space, and any run of characters none of which
 * could open a gap, which a name in backticks with more after it also
 * is. Each ends in one place, so each is followed once.
 */
function nameEnds(marked: Marked, at: number): number[] {
	const { text, spaceEnds } = marked;
	const ends: number[] = [];
	const spaced = (end: number) => (spaceEnds[end] ?? end) > end;
	let plain = at;
	while (
		plain < at + MOST_NAME &&
		plain < text.length &&
		!spaced(plain) &&
		!opensComment(text, plain)
	)
		plain++;
	if (plain > at) ends.push(plain);
	let ticked = at;
	if (text.charAt(at) === "`") {
		ticked = at + 1;
		while (
			ticked < at + 1 + MOST_NAME &&
			ticked < text.length &&
			text.charAt(ticked) !== "`" &&
			!spaced(ticked)
		)
			ticked++;
		if (ticked > at + 1 && text.charAt(ticked) === "`") ends.push(ticked + 1);
	}
	spend(marked.budget, plain - at + (ticked - at));
	return ends;
}

/** Whether a name stands from `at`, a gap before it, and `words` after. */
function namedThen(marked: Marked, at: number, ...words: RegExp[]): boolean {
	const from = gapEnd(marked, at);
	if (from < 0) return false;
	return nameEnds(marked, from).some(
		(end) => wordsEnd(marked, end, ...words) >= 0,
	);
}

/**
 * Whether a `GRANT` or `REVOKE` that ends at `after` is made on a
 * table, a view or a schema: an `ON` that says so within its reach.
 * Statements are read in the order they stand, so each `ON` is passed
 * once for the whole text.
 */
function grantsOn(marked: Marked, after: number): boolean {
	const { text, spaceEnds } = marked;
	if ((spaceEnds[after] ?? after) === after) return false;
	marked.objects ??= [...text.matchAll(GRANT_ON)]
		.filter((on) => wordsEnd(marked, on.index + on[0].length, GRANTED_ON) >= 0)
		.map((on) => on.index);
	const objects = marked.objects;
	while ((objects[marked.object] ?? Number.POSITIVE_INFINITY) < after + 2) {
		spend(marked.budget, 1);
		marked.object++;
	}
	const next = objects[marked.object];
	return next !== undefined && next <= after + 1 + GRANT_REACH;
}

/** Whether a grave statement opens with the word `start` found. */
function opensGrave(marked: Marked, start: RegExpExecArray): boolean {
	const after = start.index + start[0].length;
	switch (start[0].toUpperCase()) {
		case "DROP":
			return (
				wordsEnd(marked, after, DROPPED) >= 0 ||
				wordsEnd(marked, after, ALL, ROW) >= 0
			);
		case "TRUNCATE":
			return wordsEnd(marked, after, TABLE) >= 0;
		case "DELETE":
			return (
				wordsEnd(marked, after, FROM) >= 0 || namedThen(marked, after, WHERE)
			);
		case "THEN":
			return wordsEnd(marked, after, DELETE) >= 0;
		case "CREATE":
			return wordsEnd(marked, after, OR, REPLACE, REPLACED) >= 0;
		case "ALTER": {
			const table = wordsEnd(marked, after, TABLE);
			return table >= 0 && namedThen(marked, table, DROP);
		}
		case "EXECUTE":
			return wordsEnd(marked, after, IMMEDIATE) >= 0;
		default:
			return grantsOn(marked, after);
	}
}

/**
 * Whether `text` holds SQL that deletes, changes who may read, or is
 * built where it runs so that what it does isn't in its words. A
 * caller with a budget pays the text's length once, for finding where
 * a statement could start and for marking its spaces and comments
 * where one could, both a single pass, and then a step for each word,
 * comment or letter of a name read after a start. The length isn't
 * paid twice: a cloud call's own verbs (`create`, `delete`) are
 * starts, and a second charge put a long ordinary change past what
 * the door reads.
 */
export function isGraveSql(text: string, budget?: ReadBudget): boolean {
	spend(budget, text.length);
	const starts = [...text.matchAll(SQL_START)];
	if (starts.length === 0) return false;
	const marked: Marked = {
		text,
		spaceEnds: spaceEndsIn(text),
		comments: commentsIn(text),
		budget,
		object: 0,
	};
	return starts.some((start) => opensGrave(marked, start));
}

/**
 * SQL a cloud call carries in its words, read for what it deletes.
 *
 * The production-cloud gate asks this of the text of a `bq query` or a
 * `gcloud spanner databases execute-sql`. The text is a stranger's
 * where a door judges it, so every pattern here reads in time that
 * grows with the text's length and no faster.
 */

import { type ReadBudget, spend } from "./cloud-shell.ts";

/**
 * What stands between two words of SQL: space, or a comment, which a
 * database reads as space, so `DROP/**\/TABLE` drops. A comment ends
 * at its first close and is read up to a length, a gap up to a count
 * of them, so each reads one way and text made of comments costs no
 * more to read than its own length.
 */
const SQL_GAP =
	"(?=\\s|/\\*|--|#)\\s*(?:(?:/\\*(?:[^*]|\\*(?!/)){0,200}\\*/|(?:--|#)[^\\n]{0,200}\\n)\\s*){0,20}";

/**
 * A table's name between two gaps: one in backticks, whatever it
 * holds but space, or any run of characters none of which could open
 * a gap, so the name ends in one place and a gap after it is read
 * once, not once from every dash within it.
 */
const SQL_NAME = "(?:`[^`\\s]{1,200}`|(?:(?!/\\*|--|#)\\S){1,200})";

/**
 * SQL that deletes, changes who may read, or is built where it runs so
 * that what it does isn't in its words, as `bq query` or `gcloud
 * spanner databases execute-sql` would carry it.
 */
const SQL_GRAVE = new RegExp(
	[
		"\\b(DROP (TABLE|DATABASE|SCHEMA|VIEW|COLUMN|MATERIALIZED|EXTERNAL|SNAPSHOT|FUNCTION|PROCEDURE|MODEL|INDEX|ROW|ALL ROW)",
		"TRUNCATE TABLE",
		"DELETE FROM",
		`DELETE ${SQL_NAME} WHERE`,
		"THEN DELETE",
		"CREATE OR REPLACE (TABLE|VIEW|MATERIALIZED|EXTERNAL)",
		`ALTER TABLE ${SQL_NAME} DROP`,
		"(GRANT|REVOKE)\\s[\\s\\S]{1,200}?\\sON (SCHEMA|TABLE|VIEW|EXTERNAL|MATERIALIZED)",
		"EXECUTE IMMEDIATE)\\b",
	]
		.join("|")
		.replaceAll(" ", SQL_GAP),
	"i",
);

/** A word a grave statement can open with; a grant's are kept apart. */
const SQL_START =
	/\b(?:DROP|TRUNCATE|DELETE|THEN|CREATE|ALTER|EXECUTE|(GRANT|REVOKE))\b/gi;

/** Where a comment could open. */
const COMMENT_START = /(?=--|#|\/\*)/g;

/** How far past where it opens a comment is read for its close. */
const COMMENT_REACH = 204;

/** How many gaps a statement reads past the word it starts with. */
const GAPS_READ = 3;

/** An `ON` that what a grant is made on may follow. */
const GRANT_ON = /\sON\b/gi;

/**
 * Where each comment in `text` that closes within a gap's reach ends,
 * by where it opens: the only comments a gap can read. A line break
 * closes none where none opened, so a script of many lines holds none.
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
		const block = text[at] === "/";
		const closed = block ? close("*/", at + 2) : close("\n", at + 1);
		if (closed - at <= COMMENT_REACH) ends.set(at, closed + (block ? 2 : 1));
	}
	return ends;
}

/** Where the gap that opens at `from` ends: past space and comments. */
function gapEnd(
	text: string,
	comments: ReadonlyMap<number, number>,
	from: number,
): number {
	let at = from;
	for (let read = 0; ; read++) {
		while (/\s/.test(text[at] ?? "")) at++;
		const end = read < 20 ? comments.get(at) : undefined;
		if (end === undefined) return at;
		at = end;
	}
}

/**
 * Where what a statement could read ends, past the word it starts
 * with: a gap before each of its words, and each word between, to a
 * name's length.
 */
function reachOf(
	text: string,
	comments: ReadonlyMap<number, number>,
	from: number,
): number {
	let at = gapEnd(text, comments, from);
	for (let gap = 1; gap < GAPS_READ; gap++) {
		const stop = at + 200;
		while (at < stop && /\S/.test(text[at] ?? "") && !comments.has(at)) at++;
		at = gapEnd(text, comments, at);
	}
	return at;
}

/**
 * What reading `text` costs at its worst, in characters, past its own
 * length: nothing where no statement could start, which is most cloud
 * calls. Else each start reads the gaps and words that follow it, as
 * they stand in the text, there and back, once for each of two ways a
 * statement may go on. A grant reads the longest gap after an `ON`,
 * there and back, from each `ON` within 200 characters of it, 66 at
 * most.
 */
function worstCost(text: string, starts: readonly RegExpExecArray[]): number {
	if (starts.length === 0) return 0;
	const comments = commentsIn(text);
	let cost = 0;
	for (const start of starts) {
		const from = start.index + start[0].length;
		cost += 8 + 4 * (reachOf(text, comments, from) - from);
	}
	const grants = starts.filter((start) => start[1] !== undefined).length;
	let longest = 0;
	let ons = 0;
	for (const on of text.matchAll(GRANT_ON)) {
		const from = on.index + on[0].length;
		longest = Math.max(longest, gapEnd(text, comments, from) - from);
		ons++;
	}
	return cost + grants * (200 + Math.min(ons, 66) * (1 + 2 * longest));
}

/**
 * Whether `text` holds SQL that deletes, grants or hides what it
 * does. A caller with a budget pays for the reading first, by what
 * the text could cost and not by what it turns out to.
 */
export function isGraveSql(text: string, budget?: ReadBudget): boolean {
	const starts = [...text.matchAll(SQL_START)];
	spend(budget, text.length + worstCost(text, starts));
	return starts.length > 0 && SQL_GRAVE.test(text);
}

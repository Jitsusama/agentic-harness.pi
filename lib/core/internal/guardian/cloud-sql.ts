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
 * A table's name between two gaps: any run of characters none of
 * which could open a gap, so the name ends in one place and a gap
 * after it is read once, not once from every dash within it.
 */
const SQL_NAME = "(?:(?!/\\*|--|#)\\S){1,200}";

/**
 * SQL that deletes, changes who may read, or is built where it runs so
 * that what it does isn't in its words, as `bq query` or `gcloud
 * spanner databases execute-sql` would carry it.
 */
const SQL_GRAVE = new RegExp(
	[
		"\\b(DROP (TABLE|DATABASE|SCHEMA|VIEW|COLUMN|MATERIALIZED|EXTERNAL|SNAPSHOT|FUNCTION|PROCEDURE|MODEL|INDEX|ROW|ALL)",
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

/** What closes a comment, so no text holds more comments than these. */
const COMMENT_END = /\n|\*\//g;

/** An `ON` that what a grant is made on may follow. */
const GRANT_ON = /\sON\b/gi;

/**
 * What reading `text` costs at its worst, in characters, past its own
 * length: nothing where no statement could start, which is most cloud
 * calls. Else each start reads a name and two gaps, a gap being as
 * many comments as the text can close, to twenty of some 200
 * characters, read there and back; and a grant reads a gap from each
 * `ON` within 200 characters of it, 66 at most.
 */
function worstCost(text: string, starts: readonly RegExpExecArray[]): number {
	const count = (of: RegExp) => text.match(of)?.length ?? 0;
	const gap = 1 + 400 * Math.min(count(COMMENT_END), 20);
	const grants = starts.filter((start) => start[1] !== undefined).length;
	const ons = Math.min(count(GRANT_ON), 66);
	return starts.length * (200 + 2 * gap) + grants * (200 + ons * gap);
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

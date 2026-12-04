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
 * SQL that deletes, changes who may read, or is built where it runs so
 * that what it does isn't in its words, as `bq query` or `gcloud
 * spanner databases execute-sql` would carry it.
 */
const SQL_GRAVE = new RegExp(
	[
		"\\b(DROP (TABLE|DATABASE|SCHEMA|VIEW|COLUMN|MATERIALIZED|EXTERNAL|SNAPSHOT|FUNCTION|PROCEDURE|MODEL|INDEX|ROW|ALL)",
		"TRUNCATE TABLE",
		"DELETE FROM",
		'DELETE [`"\\w.-]{1,200} WHERE',
		"THEN DELETE",
		"CREATE OR REPLACE (TABLE|VIEW|MATERIALIZED|EXTERNAL)",
		"ALTER TABLE \\S{1,200} DROP",
		"(GRANT|REVOKE)\\s[\\s\\S]{1,200}?\\sON (SCHEMA|TABLE|VIEW|EXTERNAL|MATERIALIZED)",
		"EXECUTE IMMEDIATE)\\b",
	]
		.join("|")
		.replaceAll(" ", SQL_GAP),
	"i",
);

/**
 * How many characters of a script's reading one character read here
 * costs at its worst, which is text made of `GRANT`s within comments.
 */
const SQL_COST = 20;

/**
 * Whether `text` holds SQL that deletes, grants or hides what it
 * does. A caller with a budget pays for the reading first.
 */
export function isGraveSql(text: string, budget?: ReadBudget): boolean {
	spend(budget, text.length * SQL_COST);
	return SQL_GRAVE.test(text);
}

/**
 * The SQL a request to Google runs, for the door's judge of one
 * (cloud-request.ts): which field of a body holds it, whether it is
 * one statement that only reads, and whether it is grave.
 */

import { field, type Json, ownKeys, plainKey } from "./cloud-request-body.ts";
import { type ReadBudget, ReadBudgetSpent } from "./cloud-shell.ts";
import { isGraveSql } from "./cloud-sql.ts";

/**
 * Words a statement that only reads doesn't hold: a change after a
 * WITH, or a SELECT into a table. The grave ones are here too, since
 * the grave reader wants more than the word.
 */
const CHANGES_WORD =
	/\b(INSERT|UPDATE|INTO|DELETE|MERGE|TRUNCATE|DROP|ALTER|CREATE|GRANT|REVOKE|CALL)\b/i;

/** A query job's own fields that leave it a read. */
const JOB_READS = new Set(["query", "dryrun", "labels", "jobtype"]);

/** A query's field that has it write what it reads. */
const JOB_WRITES = /^(destination|write|create|schema)/i;

/** The two words a delete is written with, whatever stands between. */
const DELETE = /\bDELETE\b/i;
const WHERE = /\bWHERE\b/i;

/** A line's end some databases take and others don't. */
const BARE_RETURN = /\r(?!\n)/g;

/**
 * The SQL a request to a path ending so runs, where its body holds
 * any and its service is the one that reads a body so: Spanner's two
 * verbs, BigQuery's queries, and its jobs where the job is a query
 * that writes nowhere.
 */
export function sqlOf(
	last: { name: string; verb?: string },
	body: Json,
	services: ReadonlySet<string>,
): Json {
	if (last.verb === "executeSql" || last.verb === "executeStreamingSql") {
		return services.has("spanner") ? field(body, "sql") : undefined;
	}
	if (last.verb !== undefined || !services.has("bigquery")) return undefined;
	if (last.name === "queries") return field(body, "query");
	if (last.name !== "jobs") return undefined;
	const setup = field(body, "configuration");
	const job = field(setup, "query");
	const reads =
		ownKeys(setup).every((key) => JOB_READS.has(plainKey(key))) &&
		!ownKeys(job).some((key) => JOB_WRITES.test(key));
	return reads ? field(job, "query") : undefined;
}

/**
 * Whether `sql` is one statement that reads: a SELECT, after any
 * comments and brackets, with nothing grave in it and no word a
 * change is written with. No read where databases would read it two
 * ways: a line that ends in a bare return, a comment within a
 * comment. Read forwards and once, within the budget.
 */
export function readsSql(sql: string, budget: ReadBudget): boolean {
	// First, since it stops a text longer than the budget pays for.
	if (gravelyReads(sql, budget) !== undefined) return false;
	if (sql.search(BARE_RETURN) >= 0 || CHANGES_WORD.test(sql)) return false;
	let at = 0;
	for (let from = -1; from !== at; ) {
		from = at;
		while (/\s/.test(sql[at] ?? "")) at += 1;
		if (sql.startsWith("--", at) || sql.startsWith("#", at)) {
			const end = sql.indexOf("\n", at);
			at = end < 0 ? sql.length : end + 1;
		} else if (sql.startsWith("/*", at)) {
			const end = sql.indexOf("*/", at + 2);
			if (sql.slice(at + 2, end < 0 ? sql.length : end).includes("/*")) {
				return false;
			}
			at = end < 0 ? sql.length : end + 2;
		} else if (sql[at] === "(") at += 1;
	}
	if (!/^(SELECT|WITH)\b/i.test(sql.slice(at, at + 7))) return false;
	const end = sql.indexOf(";", at);
	return end < 0 || sql.slice(end + 1).trim() === "";
}

/**
 * Whether `text` holds grave SQL, or is longer than may be read: read
 * as it stands, and with each bare return a line's end, since some
 * databases end a comment there. A `DELETE` with a `WHERE` anywhere
 * after it is grave too: the session's reader wants the table's name
 * straight before the `WHERE`, and a delete may name it by another.
 */
export function gravelyReads(
	text: string,
	budget: ReadBudget,
): "grave" | "long" | undefined {
	try {
		const from = text.search(DELETE);
		const grave =
			isGraveSql(text, budget) ||
			(from >= 0 && WHERE.test(text.slice(from))) ||
			(text.search(BARE_RETURN) >= 0 &&
				isGraveSql(text.replace(BARE_RETURN, "\n"), budget));
		return grave ? "grave" : undefined;
	} catch (error) {
		if (error instanceof ReadBudgetSpent) return "long";
		throw error;
	}
}

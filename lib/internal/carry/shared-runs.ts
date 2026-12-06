/**
 * A quest's run table, kept beside its record by each machine that ran
 * a fleet or a review round for it, for the quest's other machines to
 * read.
 *
 * A machine's runs are rows in its own state
 * (`lib/core/observability/store.ts`), and a room's state goes with the
 * room. So how a round run on a room did, and what it cost, was gone
 * when the room ended, was never seen at home while it lasted, and a
 * room's session asked how a round at home did found nothing. Each
 * machine now adds a run it records for a quest to
 * `attachments/runs-from-<machine>.json`, which rides the record as a
 * machine's notes do (`shared-notes.ts`): each writes its own file and
 * no other, and reads the others' without taking a row into its own
 * table.
 *
 * Read that way a run stays its writer's claim. A file is read as the
 * machine's its name says, written by whoever could write there, so a
 * reader is told whose file a run is from, its counts and cost are
 * never added into this machine's own, and its words (a run's id, a
 * model, a persona) are said only in a tool's answer, each on one line.
 *
 * A row says how a run did and what it cost: no folder it ran in, no
 * repository it ran in, and none of its subagents' sessions, which
 * name places on the machine that wrote it and are nothing another
 * machine can open. A run's id is the one word of a row said back to
 * a reader, so it is held to the letters an id is made of.
 *
 * A review round's row from a worker says one thing more, the change
 * it read, by its repository's key and its id as the round's ledger
 * holds them. A worker's ledger never leaves it, so this is what ties
 * its round to the change at home; a machine a person sits at writes
 * none, since its table rides out to the quest's rooms. Both words
 * are held to the letters a table sent home may hold, and one said
 * any other way, or keyed by a folder as a checkout no host claims
 * is, is left off its row.
 *
 * A machine reads its own file more kindly than another's: a row that
 * is a run is kept whatever else the file says, and the count of rows
 * gone is carried on, since those rows are this machine's and a file
 * that read wrongly once (written by a clock since set back, say)
 * would else be begun again from one row, saying none had gone (the
 * round on #2737, A). It is written under a lock of this machine's
 * own, waited on without holding the session up, since no other
 * machine writes it: the quest's lock is waited on by spinning, a
 * row at a time (the same round, D).
 *
 * The record rides one way to a worker, a cloud room: home takes
 * nothing a worker writes into it. A worker's table goes home by its
 * node's outbox instead (`runs-outbox.ts`), and is read there held
 * tighter than one beside the record, since a worker may run on a
 * machine others administer: every word of it is of a closed set of
 * letters, and whose table it is the node says, not the file's name.
 */

import { existsSync, mkdirSync } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isLockHeld, withFileLock } from "../../core/internal/file-lock.ts";
import {
	ATTACHMENT_LIMITS,
	ATTACHMENTS_FOLDER,
	SHARED_RUNS_ATTACHMENT,
} from "../../core/internal/quest/record.ts";
import type {
	RunRecord,
	RunSummary,
	RunTokens,
} from "../../core/observability/types.ts";
import { isRecord } from "../record.ts";
import {
	AHEAD_MOST_MS,
	codeOf,
	isMissing,
	LeftUnread,
	MACHINE_NAME_MOST,
	namesAFile,
	READ_ONLY,
	regularFileText,
	WRITTEN_AT,
	whyUnopened,
	whyUnwritten,
	writeIfUnchanged,
} from "./beside-record.ts";
import { takenTables } from "./runs-outbox.ts";
import { isCount, isPlain, sharedRunIn } from "./shared-run-row.ts";

/**
 * The most rows a file may hold. A review round is five rows and a
 * fleet at most eight, so this is some three hundred of them; past it
 * the oldest go and the file says how many went.
 */
export const SHARED_RUNS_MOST = 2000;

/** The most machines' tables that are read for one quest. */
export const SHARED_RUN_FILES_MOST = 16;

/**
 * The most files named as run tables that are opened for one quest, so
 * a folder of planted names costs a reader no more than this many
 * reads.
 */
const NAMES_MOST = 64;

/** How often a write starts over when another session wrote meanwhile. */
const WRITE_TRIES = 3;

/** How many unread files a reading names before it stops naming them. */
const UNREAD_NAMED = 8;

/** A machine's runs for a quest, as its file holds them. */
export interface SharedRuns {
	readonly quest: string;
	readonly machine: string;
	/** When the file was written, as an ISO time. */
	readonly written: string;
	/** How many older rows the file no longer holds. */
	readonly dropped: number;
	/** Its rows, oldest first. */
	readonly runs: readonly RunRecord[];
	/** Set where home's node took the file from a worker's outbox. */
	readonly sentHome?: true;
}

/** What became of runs a machine went to keep beside its quest's record. */
export type Kept =
	| {
			readonly kind: "written";
			/** How many of them weren't runs a file may hold, and were left out. */
			readonly unheld: number;
	  }
	/** None of them was a run a file may hold, so nothing was written. */
	| { readonly kind: "unheld" }
	/** Other sessions of the quest wrote the file each time this looked. */
	| { readonly kind: "behind" }
	| {
			readonly kind: "unwritable";
			readonly why: string;
			/** The record may only be read on this machine. */
			readonly readOnly: boolean;
	  };

/** What the quest's other machines keep of their runs. */
export interface RunsView {
	/**
	 * Each machine's table: those beside the record, the one written
	 * last first, then those sent home, in the same order.
	 */
	readonly from: readonly SharedRuns[];
	/** The files that couldn't be read as a machine's table, and why. */
	readonly unread: readonly { readonly name: string; readonly why: string }[];
	/** What one reading takes no more of, so the view isn't the whole. */
	readonly past: RunsPast;
	/**
	 * How much of `past` is of tables sent home, where any is; the
	 * rest is of the tables beside the record. Told apart so that many
	 * sent tables left out don't read as a record whose tables weren't
	 * all read (the hold on #2795).
	 */
	readonly sentPast?: RunsPast;
}

/** How much of what lies beside a record one reading left out. */
export interface RunsPast {
	/** Files named as run tables that weren't opened. */
	readonly unopened: number;
	/** Tables read that aren't among `from`, written before those that are. */
	readonly tables: number;
	/** Files that couldn't be read and aren't among `unread`. */
	readonly unread: number;
}

/** Whether a view holds all there was to read. */
export function isWhole(view: RunsView): boolean {
	const { unopened, tables, unread } = view.past;
	return unopened + tables + unread === 0;
}

/** The attachment `machine`'s runs are kept in. */
function sharedRunsName(machine: string): string {
	return `runs-from-${machine}.json`;
}

/** Where `machine`'s runs are kept, in the record at `questDir`. */
export function sharedRunsPath(questDir: string, machine: string): string {
	return join(questDir, ATTACHMENTS_FOLDER, sharedRunsName(machine));
}

/** Why a table sent home with a row that isn't plain is left unread. */
const NOT_PLAIN =
	"one of its rows holds a word outside the letters a table sent home may (letters, digits and . _ - / :), or a number below nought";

/** What the file at a path turned out to be. */
type Read =
	| {
			readonly kind: "runs";
			readonly runs: SharedRuns;
			/** The file as it read, to tell a later change by. */
			readonly text: string;
	  }
	| { readonly kind: "none" }
	| {
			readonly kind: "unreadable";
			readonly why: string;
			/** What was read, where it was text that held no table. */
			readonly text?: string;
			/**
			 * Set where what lies there is no file that could hold rows:
			 * a link, a pipe or one past what an attachment may be.
			 */
			readonly noFile?: true;
	  };

/**
 * The table at `path`, read as data: a regular file within what an
 * attachment may be, in the shape written here, naming `quest` and
 * `machine`. Anything else is unreadable as a whole, never in part.
 */
async function readShared(
	path: string,
	quest: string,
	machine: string,
	now: Date,
	sentHome = false,
): Promise<Read> {
	let file: { text: string } | { why: string };
	try {
		file = await regularFileText(path);
	} catch (error) {
		if (isMissing(error)) return { kind: "none" };
		return codeOf(error) === "ELOOP"
			? { kind: "unreadable", why: whyUnopened(error), noFile: true }
			: { kind: "unreadable", why: whyUnopened(error) };
	}
	if ("why" in file) {
		return { kind: "unreadable", why: file.why, noFile: true };
	}
	const runs = sharedRunsIn(file.text, quest, machine, now);
	if (typeof runs === "string") {
		return { kind: "unreadable", why: runs, text: file.text };
	}
	if (!sentHome) return { kind: "runs", runs, text: file.text };
	return runs.runs.every(isPlain)
		? { kind: "runs", runs: { ...runs, sentHome: true }, text: file.text }
		: { kind: "unreadable", why: NOT_PLAIN };
}

/**
 * The table `text` holds for `quest` as `machine`'s, or why it holds
 * none, read at `now`.
 */
function sharedRunsIn(
	text: string,
	quest: string,
	machine: string,
	now: Date,
): SharedRuns | string {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		// Not JSON at all: nothing in it is read.
		return "it isn't JSON";
	}
	if (!isRecord(parsed)) return "it isn't an object";
	if (parsed.quest !== quest) return "it names another quest, or none";
	if (parsed.machine !== machine) {
		return "it names another machine than its name does, or none";
	}
	const { written, dropped, runs } = parsed;
	if (
		typeof written !== "string" ||
		!WRITTEN_AT.test(written) ||
		Number.isNaN(Date.parse(written))
	) {
		return "it doesn't say when";
	}
	if (Date.parse(written) > now.getTime() + AHEAD_MOST_MS) {
		return "it says a time yet to come";
	}
	if (!isCount(dropped)) return "it doesn't say how many rows it dropped";
	if (!Array.isArray(runs)) return "it holds no list of runs";
	if (runs.length > SHARED_RUNS_MOST) {
		return `it holds ${runs.length} rows, past the ${SHARED_RUNS_MOST} a file may`;
	}
	const rows: RunRecord[] = [];
	for (const run of runs) {
		const row = sharedRunIn(run);
		if (row === undefined) return "one of its rows isn't a run";
		rows.push(row);
	}
	return { quest, machine, written, dropped, runs: rows };
}

/** `runs` with `run` among them, in place of the row it was before. */
function withRun(
	runs: readonly RunRecord[],
	run: RunRecord,
): readonly RunRecord[] {
	const others = runs.filter(
		(row) => row.runId !== run.runId || row.subagentId !== run.subagentId,
	);
	return [...others, run].sort((one, other) => one.startedAt - other.startedAt);
}

/** The file's text for `runs`, a row a line, oldest first. */
function fileText(
	quest: string,
	machine: string,
	now: Date,
	dropped: number,
	runs: readonly RunRecord[],
): string {
	const head = JSON.stringify(
		{ quest, machine, written: now.toISOString(), dropped },
		null,
		"\t",
	).slice(0, -"\n}".length);
	const rows = runs.map((run) => {
		// A row read from a file holds none of its subagents' sessions,
		// so the file doesn't say that it holds none either.
		const { subagentSessionIds: _none, ...said } = run;
		return `\t\t${JSON.stringify(said)}`;
	});
	const list = rows.length === 0 ? "" : `\n${rows.join(",\n")}\n\t`;
	return `${head},\n\t"runs": [${list}]\n}\n`;
}

/**
 * The text of a file holding `runs`, less the oldest that don't fit
 * what a file or an attachment may be, counted with `dropped`.
 */
function fitted(
	quest: string,
	machine: string,
	now: Date,
	dropped: number,
	runs: readonly RunRecord[],
): string {
	let kept = runs.slice(-SHARED_RUNS_MOST);
	for (;;) {
		const gone = dropped + runs.length - kept.length;
		const text = fileText(quest, machine, now, gone, kept);
		if (
			kept.length === 0 ||
			Buffer.byteLength(text) <= ATTACHMENT_LIMITS.textBytes
		) {
			return text;
		}
		kept = kept.slice(Math.ceil(kept.length / 10));
	}
}

/** What a machine's own file held before, as far as it can be read. */
interface Before {
	readonly dropped: number;
	readonly runs: readonly RunRecord[];
}

/**
 * What `text`, this machine's own file that didn't read as a table,
 * still holds for `quest`: each row that is a run, and the rows it
 * says have gone with those that aren't runs added. Nothing where it
 * is no file of this machine's for the quest at all.
 */
function ownBefore(text: string, quest: string, machine: string): Before {
	const nothing: Before = { dropped: 0, runs: [] };
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		// Not JSON: no row of it can be told from another.
		return nothing;
	}
	if (!isRecord(parsed)) return nothing;
	if (parsed.quest !== quest || parsed.machine !== machine) return nothing;
	const listed = Array.isArray(parsed.runs) ? parsed.runs : [];
	const runs = listed.flatMap((value) => {
		const row = sharedRunIn(value);
		return row === undefined ? [] : [row];
	});
	const said = isCount(parsed.dropped) ? parsed.dropped : 0;
	return { dropped: said + listed.length - runs.length, runs };
}

/**
 * Adds `runs` to the table `machine` keeps for `quest` beside its
 * record at `questDir`, each in place of the row the same subagent of
 * the same run had there, in one write under the lock made beside
 * `lock`, a path on this machine. A file that doesn't read as this
 * machine's table keeps the rows of it that are runs.
 *
 * The lock orders the writers that share its path, the sessions of one
 * home on this machine. Two writers whose state folders differ share
 * none: each still writes only where the file is as it read it, and
 * where both pass that look at once the later write stands, the
 * other's rows staying in its own table (the round on #2739, C).
 */
export async function keepRuns(opts: {
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string;
	readonly runs: readonly RunRecord[];
	readonly lock: string;
	readonly now?: () => Date;
}): Promise<Kept> {
	const { quest, questDir, machine } = opts;
	const unwritable = (why: string): Kept => ({
		kind: "unwritable",
		why,
		readOnly: false,
	});
	if (!namesAFile(machine)) {
		return unwritable(
			`this machine's name, ${JSON.stringify(machine.slice(0, MACHINE_NAME_MOST))}, names no file`,
		);
	}
	if (!existsSync(questDir)) {
		return unwritable("the quest has no record on this machine");
	}
	const rows = opts.runs.flatMap((value) => {
		const row = sharedRunIn(value);
		return row === undefined ? [] : [row];
	});
	if (rows.length === 0) return { kind: "unheld" };
	const path = sharedRunsPath(questDir, machine);
	const clock = opts.now ?? (() => new Date());
	for (let tried = 0; tried < WRITE_TRIES; tried += 1) {
		const there = await readShared(path, quest, machine, clock());
		// The time it is written, read after the look at what lies there.
		const now = clock();
		// A link, a pipe or a file past what one may be holds nothing of
		// this machine's, and the write puts a file in its place without
		// opening it. Until 4 December it was left, and this machine's
		// runs reached the record never again (the round on #2739, B).
		const nothingRead = there.kind === "unreadable" && there.noFile === true;
		// A file that couldn't be opened for any other reason may hold
		// this machine's rows, so it is left as it lies: written over, a
		// refusal that passes lost every row before it (the round on
		// #2755, A).
		if (
			there.kind === "unreadable" &&
			there.text === undefined &&
			!nothingRead
		) {
			return unwritable(
				`what lies in its place is left as it lies: ${there.why}`,
			);
		}
		const before: Before =
			there.kind === "runs"
				? there.runs
				: there.kind === "unreadable"
					? ownBefore(there.text ?? "", quest, machine)
					: { dropped: 0, runs: [] };
		const text = fitted(
			quest,
			machine,
			now,
			before.dropped,
			rows.reduce(withRun, before.runs),
		);
		const back = sharedRunsIn(text, quest, machine, now);
		if (typeof back === "string") {
			return unwritable(
				`what would be written doesn't read back as runs: ${back}`,
			);
		}
		const seen = there.kind === "none" ? undefined : there.text;
		// The lock is this machine's own, not the record's: a failure to
		// make or take it says nothing of the record, and until 4 December
		// one the folder refused read as a record that may only be read,
		// which is told to nobody (the round on #2739, D).
		let wrote: { readonly done: boolean } | { readonly failed: unknown };
		try {
			mkdirSync(dirname(opts.lock), { recursive: true });
			wrote = await withFileLock(opts.lock, async () => {
				try {
					return { done: writeIfUnchanged(path, seen, text, "left") };
				} catch (failed) {
					// The record's refusal, told apart from the lock's below.
					return { failed };
				}
			});
		} catch (error) {
			if (isLockHeld(error)) return { kind: "behind" };
			return unwritable(
				`this machine's lock on its table can't be taken: ${failureSaid(error)}`,
			);
		}
		if ("failed" in wrote) {
			// One file that couldn't be read, in a folder that may well be
			// written: said as the look says it, never as a record that may
			// only be read, which nobody is told of (the round on #2763).
			if (wrote.failed instanceof LeftUnread) {
				return unwritable(
					`what lies in its place is left as it lies: ${wrote.failed.message}`,
				);
			}
			return {
				kind: "unwritable",
				why:
					nothingRead && there.kind === "unreadable"
						? `what lies in its place can't be read or written over: ${there.why}`
						: whyUnwritten(wrote.failed),
				readOnly: READ_ONLY.has(codeOf(wrote.failed)),
			};
		}
		if (wrote.done) {
			return { kind: "written", unheld: opts.runs.length - rows.length };
		}
	}
	return { kind: "behind" };
}

/** A failure's code, or what it said itself where it has none. */
function failureSaid(error: unknown): string {
	const code = codeOf(error);
	if (code !== "unknown") return code;
	const said = error instanceof Error ? error.message : String(error);
	return said.trim().replace(/\s+/g, " ").slice(0, 200);
}

/**
 * What the other machines than `machine` keep of their runs for
 * `quest`, read from beside its record at `questDir`: the tables of
 * the machines whose files were written last. A file that can't be
 * read as its machine's table for the quest is left out whole and
 * named. What one reading takes no more of is counted, so a reader is
 * told the view isn't the whole: until 4 December the files past the
 * most opened, the tables past the most kept and the unread past the
 * most named went unsaid, and a run in one of them read as recorded
 * nowhere (the round on #2737, B).
 *
 * Where `workspaces` is given, the tables home's node took from the
 * quest's workers are read from the quest's scratch there as well,
 * each marked as sent home. One never stands in place of a table
 * beside the record: the folder it lies in is believed by its name,
 * and more than the node writes a quest's scratch, so a folder made
 * there for another machine's name would else hide that machine's
 * table (HBZALA's hold on #2791). Each kind is read to its own most,
 * so what was sent home only ever adds to what is read.
 */
export async function readSharedRuns(opts: {
	readonly quest: string;
	readonly questDir: string;
	readonly machine: string;
	readonly workspaces?: string;
	readonly now?: () => Date;
}): Promise<RunsView> {
	const { quest, questDir, machine } = opts;
	const now = opts.now?.() ?? new Date();
	const beside = await namedBeside(questDir);
	const kept = await tablesRead(
		beside.names
			.sort()
			.map((name) => ({ name, machine: writerOf(name) }))
			.flatMap(({ name, machine: writer }) =>
				writer === undefined || writer === machine
					? []
					: [
							{
								name,
								machine: writer,
								path: join(questDir, ATTACHMENTS_FOLDER, name),
							},
						],
			),
		{ quest, now, sentHome: false, unread: beside.unread },
	);
	if (opts.workspaces === undefined) return kept;
	const taken = await takenTables({
		workspaces: opts.workspaces,
		quest,
		machine,
	});
	const sent = await tablesRead(taken.tables, {
		quest,
		now,
		sentHome: true,
		unread: taken.unread,
	});
	return {
		// The tables beside the record come first, each kind written
		// last first: a reader names the first few, and a table sent
		// home says its own time, up to five minutes ahead, so by time
		// alone three sent ones pushed every real machine's out of
		// what a digest names (the round on #2791, A).
		from: [...kept.from, ...sent.from],
		unread: [...kept.unread, ...sent.unread],
		past: {
			unopened: kept.past.unopened + sent.past.unopened,
			tables: kept.past.tables + sent.past.tables,
			unread: kept.past.unread + sent.past.unread,
		},
		...(isWhole(sent) ? {} : { sentPast: sent.past }),
	};
}

/**
 * The machines written last are the ones still at work on the quest;
 * a name is the writer's to choose, so it only breaks a tie.
 */
function lastWrittenFirst(one: SharedRuns, other: SharedRuns): number {
	return (
		Date.parse(other.written) - Date.parse(one.written) ||
		one.machine.localeCompare(other.machine)
	);
}

/**
 * The tables at `theirs`, read to the most one reading takes, with
 * what it left out counted; `unread` are those already known unread.
 */
async function tablesRead(
	theirs: readonly {
		readonly name: string;
		readonly machine: string;
		readonly path: string;
	}[],
	how: {
		readonly quest: string;
		readonly now: Date;
		readonly sentHome: boolean;
		readonly unread: readonly { readonly name: string; readonly why: string }[];
	},
): Promise<RunsView> {
	const from: SharedRuns[] = [];
	const unread = [...how.unread];
	for (const their of theirs.slice(0, NAMES_MOST)) {
		const there = await readShared(
			their.path,
			how.quest,
			their.machine,
			how.now,
			how.sentHome,
		);
		if (there.kind === "runs") from.push(there.runs);
		if (there.kind === "unreadable") {
			unread.push({ name: their.name, why: there.why });
		}
	}
	from.sort(lastWrittenFirst);
	return {
		from: from.slice(0, SHARED_RUN_FILES_MOST),
		unread: unread.slice(0, UNREAD_NAMED),
		past: {
			unopened: Math.max(0, theirs.length - NAMES_MOST),
			tables: Math.max(0, from.length - SHARED_RUN_FILES_MOST),
			unread: Math.max(0, unread.length - UNREAD_NAMED),
		},
	};
}

/** The files beside the record at `questDir`, by name, or why none was listed. */
async function namedBeside(questDir: string): Promise<{
	readonly names: string[];
	readonly unread: readonly { readonly name: string; readonly why: string }[];
}> {
	const folder = join(questDir, ATTACHMENTS_FOLDER);
	try {
		// The folder itself may be a link planted for a reader to follow.
		if (!(await lstat(folder)).isDirectory()) {
			return {
				names: [],
				unread: [
					{ name: ATTACHMENTS_FOLDER, why: "it is a link or no folder" },
				],
			};
		}
		return { names: await readdir(folder), unread: [] };
	} catch (error) {
		return isMissing(error)
			? { names: [], unread: [] }
			: {
					names: [],
					unread: [{ name: ATTACHMENTS_FOLDER, why: whyUnopened(error) }],
				};
	}
}

/** The machine an attachment's name says wrote it, if it is a run table. */
function writerOf(name: string): string | undefined {
	if (!SHARED_RUNS_ATTACHMENT.test(`${ATTACHMENTS_FOLDER}/${name}`)) {
		return undefined;
	}
	const writer = name.slice("runs-from-".length, -".json".length);
	return namesAFile(writer) ? writer : undefined;
}

/**
 * One run's subagents among `rows` summed, as a machine's own table
 * sums them (`run-summary.sql`), or null where none is of `runId`. A
 * subagent that reported no usage adds nothing and is counted as
 * unmetered.
 */
export function summarized(
	runId: string,
	rows: readonly RunRecord[],
): RunSummary | null {
	const of = rows.filter((row) => row.runId === runId);
	if (of.length === 0) return null;
	const sum = (amount: (row: RunRecord) => number): number =>
		of.reduce((total, row) => total + amount(row), 0);
	const tokens: RunTokens = {
		input: sum((row) => row.tokens?.input ?? 0),
		output: sum((row) => row.tokens?.output ?? 0),
		cacheRead: sum((row) => row.tokens?.cacheRead ?? 0),
		cacheWrite: sum((row) => row.tokens?.cacheWrite ?? 0),
		total: sum((row) => row.tokens?.total ?? 0),
	};
	const fresh = tokens.input + tokens.cacheRead;
	return {
		runId,
		subagentCount: of.length,
		passed: of.filter((row) => row.verifyOutcome === "passed").length,
		failed: of.filter((row) => row.verifyOutcome === "failed").length,
		totalRetries: sum((row) => row.retriesToValid),
		totalWarnings: sum((row) => row.warningCount),
		unmetered: of.filter((row) => row.cost === null).length,
		tokens,
		cost: {
			input: sum((row) => row.cost?.input ?? 0),
			output: sum((row) => row.cost?.output ?? 0),
			cacheRead: sum((row) => row.cost?.cacheRead ?? 0),
			cacheWrite: sum((row) => row.cost?.cacheWrite ?? 0),
			total: sum((row) => row.cost?.total ?? 0),
		},
		cacheReadRatio: fresh === 0 ? 0 : tokens.cacheRead / fresh,
	};
}

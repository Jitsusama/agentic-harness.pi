/**
 * A session's part in its quest's run tables
 * (`lib/internal/carry/shared-runs.ts`): each run the session records
 * is added to the table this machine keeps beside the quest's record,
 * and what the quest's other machines keep there is said in
 * `observe_runs`' answer.
 *
 * Keeping a run fails nothing: it is in this machine's own table
 * whether or not it reached the record, as telemetry is everywhere
 * here. What went wrong is logged to the quest once for each change,
 * where the person finds it later, and never where the record may only
 * be read, which is no fault to report; `observe_runs` says either,
 * since a reader on another machine would else take the quest's runs
 * here for none (the round on #2737, E).
 *
 * Runs recorded while a write is under way go in the next write
 * together, so a round's rows ending at once cost one or two writes of
 * the file and not one each (the same round, D). Each goes to the
 * quest its session was on as it was recorded: until 4 December the
 * quest was asked for as the write came, once for all that waited, so
 * a run recorded before its session took up another quest went to
 * that one's table (the round on #2739, A).
 *
 * Another machine's runs are said as what its file says, apart from
 * this machine's own and in none of its totals: the file was written
 * elsewhere, by whoever could write it.
 *
 * On a room, a worker of a node elsewhere, the record goes nowhere:
 * home takes nothing a worker writes into it. So a room's table is
 * put in its node's outbox as well, each time it is written
 * (`lib/internal/carry/runs-outbox.ts`), and home reads what its node
 * took from there. Until 4 December a room's runs were seen at home
 * never, though the room's log said nothing was wrong.
 */

import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
	RunRecord,
	RunSummary,
} from "../../lib/core/observability/types.ts";
import { onRoom } from "../../lib/internal/away/room.ts";
import {
	sendRunsHome,
	TAKEN_UNLISTED,
} from "../../lib/internal/carry/runs-outbox.ts";
import {
	isWhole,
	type Kept,
	keepRuns,
	type RunsView,
	readSharedRuns,
	type SharedRuns,
	sharedRunsPath,
	summarized,
} from "../../lib/internal/carry/shared-runs.ts";
import { thisMachineRead } from "../../lib/internal/machine/machine.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { appendHarnessLog } from "../../lib/internal/quest/documents/harness-log.ts";
import {
	type QuestRecord,
	questRecordOf,
} from "../../lib/internal/quest/workspace/record-of.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";

/** How many of a machine's runs a digest names, its latest. */
const RUNS_NAMED = 5;

/**
 * How many machines' runs a digest names, those written last: the
 * rest are said in a line each, so what other machines chose to write
 * is a few lines of an answer and not most of it.
 */
const TABLES_NAMED = 3;

/** What a session's part in its quest's run tables is given to work with. */
export interface BesideDeps {
	/** The session's quest and record; `questRecordOf` unless given. */
	readonly record?: (ctx: ExtensionContext) => Promise<QuestRecord | undefined>;
	/** This machine's name; the one its node gave it unless given. */
	readonly machine?: () => string;
	/** Appends a line to a quest's harness log. */
	readonly log?: (questDir: string, line: string) => void;
	/**
	 * The path, on this machine, that the lock on its table for a quest
	 * is made beside; one in this extension's state unless given.
	 */
	readonly lock?: (quest: string) => string;
	/** Whether this machine is a worker of a node elsewhere; asked of its environment unless given. */
	readonly worker?: () => boolean;
	/** Where quests' scratch folders are; this machine's unless given. */
	readonly workspaces?: () => string;
}

/** A session's keeping and reading of its quest's run tables. */
export interface Beside {
	/**
	 * Adds `run` to the table this machine keeps beside the record of
	 * the session's quest; nothing for a session on no quest. It never
	 * fails.
	 */
	keep(run: RunRecord, ctx: ExtensionContext | null): Promise<void>;
	/**
	 * What the quest's other machines keep of their runs; undefined for
	 * a session on no quest, or where it couldn't be read.
	 */
	elsewhere(ctx: ExtensionContext): Promise<RunsView | undefined>;
	/**
	 * Why the session's runs for its quest aren't reaching the record,
	 * as the last write found; undefined where they are, or none was
	 * tried.
	 */
	unkept(ctx: ExtensionContext): Promise<string | undefined>;
}

/**
 * One session's part: its runs kept a write at a time, so the rows of
 * a round that ends all at once don't each write over the file the one
 * before read, and what went wrong logged once per change.
 */
export function createBeside(deps: BesideDeps = {}): Beside {
	const record = deps.record ?? questRecordOf;
	const machine = deps.machine ?? (() => thisMachineRead());
	const log =
		deps.log ??
		((questDir: string, line: string) => {
			appendHarnessLog(questDir, line);
		});
	const lock =
		deps.lock ??
		((quest: string) =>
			join(
				stateDir("observability"),
				"beside",
				quest.replace(/[^A-Za-z0-9._-]/g, "_"),
			));
	const worker = deps.worker ?? (() => onRoom());
	const workspaces = deps.workspaces ?? questWorkspacesRoot;
	/** What each quest's log was last told, to tell it once. */
	const told = new Map<string, string>();
	/** What a reader is told of each quest's runs the last write left out. */
	const failing = new Map<string, string>();
	/**
	 * The runs recorded since the last write began, each with the quest
	 * its session was on as it was recorded.
	 */
	const waiting: {
		readonly run: RunRecord;
		readonly at: Promise<QuestRecord | undefined>;
	}[] = [];
	let keeping: Promise<void> = Promise.resolve();

	/** The quest a session is on now; none where it can't be found. */
	const questOf = (ctx: ExtensionContext): Promise<QuestRecord | undefined> => {
		const none = (): undefined => undefined;
		try {
			return record(ctx).catch(none);
		} catch {
			// No record to speak of: the run is kept in no quest's table.
			return Promise.resolve(undefined);
		}
	};

	const tell = (at: QuestRecord, line: string | undefined): void => {
		if (line === undefined) {
			told.delete(at.quest);
			return;
		}
		if (told.get(at.quest) === line) return;
		told.set(at.quest, line);
		try {
			log(at.dir, line);
		} catch {
			// A record that can't be written keeps no log of it either.
		}
	};

	/** Writes `runs` to the table of the quest at `at`, in one write. */
	const keepFor = async (
		at: QuestRecord,
		runs: readonly RunRecord[],
	): Promise<void> => {
		let kept: Kept;
		try {
			kept = await keepRuns({
				quest: at.quest,
				questDir: at.dir,
				machine: machine(),
				runs,
				lock: lock(at.quest),
			});
		} catch (error) {
			const said = error instanceof Error ? error.message : String(error);
			const why = said.trim().replace(/\s+/g, " ").slice(0, 300);
			failing.set(at.quest, noneReach(why));
			tell(at, `${UNKEPT}: ${why}.`);
			return;
		}
		// Runs no file may hold asked nothing of the record, so what the
		// last write found of it stands: said as some left out, it took
		// the place of a record that no run reaches (the round on #2755,
		// D).
		if (kept.kind === "unheld" && failing.has(at.quest)) return;
		// A worker's record goes nowhere, so its table is sent home as
		// written; one that couldn't be is said as runs home doesn't see.
		const notHome =
			kept.kind === "written" && worker()
				? await sendRunsHome({
						workspaces: workspaces(),
						quest: at.quest,
						machine: machine(),
						table: sharedRunsPath(at.dir, machine()),
						lock: lock(at.quest),
					})
				: undefined;
		if (notHome !== undefined) {
			const unread = notHome.kind === "unread";
			failing.set(
				at.quest,
				unread ? notReadAtHome(notHome.why) : notSentHome(notHome.why),
			);
			tell(at, `${unread ? UNREAD_AT_HOME : UNSENT}: ${notHome.why}.`);
			return;
		}
		const why = whyUnkept(kept);
		if (why === undefined) failing.delete(at.quest);
		else failing.set(at.quest, wrote(kept) ? someLeftOut(why) : noneReach(why));
		tell(at, keptSays(kept));
	};

	/** Writes every run waiting, each quest's in one write of its table. */
	const keepWaiting = async (): Promise<void> => {
		const quests = new Map<string, { at: QuestRecord; runs: RunRecord[] }>();
		for (const { run, at } of waiting.splice(0)) {
			const found = await at;
			if (found === undefined) continue;
			const quest = quests.get(found.quest) ?? { at: found, runs: [] };
			quest.runs.push(run);
			quests.set(found.quest, quest);
		}
		for (const { at, runs } of quests.values()) await keepFor(at, runs);
	};

	return {
		keep(run, ctx) {
			if (ctx === null) return Promise.resolve();
			// Only a worker's rows name the change a round read: its ledger
			// goes nowhere, so the row is all home has. A table written
			// where a person sits rides out to the quest's rooms, and says
			// of no repository that it was reviewed (the round on #2916).
			const { change: _change, ...unnamed } = run;
			waiting.push({ run: worker() ? run : unnamed, at: questOf(ctx) });
			keeping = keeping.then(keepWaiting).catch(() => {
				// Telemetry: a run that didn't reach the record is still in
				// this machine's own table, and no run waits on it.
			});
			return keeping;
		},
		async unkept(ctx) {
			try {
				const at = await record(ctx);
				return at === undefined ? undefined : failing.get(at.quest);
			} catch {
				// No record to speak of: nothing was kept, and nothing failed.
				return undefined;
			}
		},
		async elsewhere(ctx) {
			try {
				const at = await record(ctx);
				if (at === undefined) return undefined;
				return await readSharedRuns({
					quest: at.quest,
					questDir: at.dir,
					machine: machine(),
					// Home's node takes workers' tables into the quest's
					// scratch; a worker's own node takes none.
					...(worker() ? {} : { workspaces: workspaces() }),
				});
			} catch {
				// Unreadable for a reason of this machine's own: the answer
				// says this machine's runs, as it did before.
				return undefined;
			}
		},
	};
}

const UNKEPT =
	"A run was not added to this quest's run table for its other machines";

const UNSENT =
	"This room's run table for this quest was not put where its node takes it home from";

/** What the quest's log is told where home will leave a worker's table unread. */
const UNREAD_AT_HOME =
	"This room's run table for this quest will be left unread at home";

/** What a reader is told where home will leave a worker's table unread. */
function notReadAtHome(why: string): string {
	return `This room's runs for this quest are left unread at home, so they are seen only here: ${why}.`;
}

/** What a reader is told where a worker's table didn't reach its outbox. */
function notSentHome(why: string): string {
	return `This room's runs for this quest are not going home, so they are seen only here: its run table could not be put in the quest's outbox (${why}).`;
}

/** Whether the record was sound, whatever the runs were. */
function wrote(kept: Kept): boolean {
	return kept.kind === "written" || kept.kind === "unheld";
}

/** What a reader is told where no run reaches the record. */
function noneReach(why: string): string {
	return `This machine's runs for this quest are not reaching its record, so its other machines don't see them: ${why}.`;
}

/**
 * What a reader is told where the record took what it was given and
 * some runs were no rows for it. Until 4 December one such run read as
 * none reaching the record (the round on #2739, D).
 */
function someLeftOut(why: string): string {
	return `Some of this machine's runs for this quest were left out of its record, where its other machines read them: ${why}.`;
}

/** Why runs didn't reach the record: undefined where every one did. */
function whyUnkept(kept: Kept): string | undefined {
	switch (kept.kind) {
		case "unheld":
			return "none of those last recorded is a run a file may hold";
		case "behind":
			return "other sessions of the quest wrote the table each time this one looked";
		case "unwritable":
			return kept.readOnly
				? "the record may only be read on this machine"
				: kept.why;
		default:
			return kept.unheld === 0
				? undefined
				: `${kept.unheld} of those last recorded ${kept.unheld === 1 ? "is" : "are"} no run a file may hold`;
	}
}

/** What the quest's log is told of a run's keeping: undefined when all is well. */
function keptSays(kept: Kept): string | undefined {
	// A record this machine may only read is no fault, and takes no log.
	if (kept.kind === "unwritable" && kept.readOnly) return undefined;
	const why = whyUnkept(kept);
	if (why === undefined) return undefined;
	return kept.kind === "behind"
		? `${UNKEPT}: ${why}. It is in this machine's own table.`
		: `${UNKEPT}: ${why}.`;
}

/** A run found in another machine's table. */
export interface FoundElsewhere {
	readonly machine: string;
	/** When that machine's file was written, as an ISO time. */
	readonly written: string;
	readonly summary: RunSummary;
	/** Set where the table came home by its machine's outbox. */
	readonly sentHome?: true;
	/**
	 * Set where the table was sent home and not every table beside the
	 * record was read: one there, unread, may be the machine's own.
	 */
	readonly unchecked?: true;
}

/**
 * The run `runId` as the first of the quest's other machines to hold
 * it says, the machine written last looked at first. A table beside
 * the record is looked at before any sent home: a folder a table was
 * sent home in is believed by its name, so one made there with a
 * run's id and a later time would else be the one a run is said from,
 * in place of the table of the machine that ran it.
 */
export function foundElsewhere(
	runId: string,
	view: RunsView | undefined,
): FoundElsewhere | undefined {
	if (view === undefined) return undefined;
	// A sent table said the run though a table beside the record was
	// there and not read, and the answer read as the whole (the round
	// on #2791, B).
	const sent = view.sentPast ?? { unopened: 0, tables: 0, unread: 0 };
	const partly =
		view.unread.some((file) => !file.name.startsWith(TAKEN_PREFIX)) ||
		view.past.unopened > sent.unopened ||
		view.past.tables > sent.tables ||
		view.past.unread > sent.unread;
	for (const table of [
		...view.from.filter((table) => !table.sentHome),
		...view.from.filter((table) => table.sentHome),
	]) {
		const summary = summarized(runId, table.runs);
		if (summary !== null) {
			return {
				machine: table.machine,
				written: table.written,
				summary,
				...(table.sentHome ? { sentHome: true as const } : {}),
				...(table.sentHome && partly ? { unchecked: true as const } : {}),
			};
		}
	}
	return undefined;
}

/** Whose file a run was read from, said after its summary. */
export function fromSays(found: FoundElsewhere): string {
	const says = `As ${found.machine}'s run table ${found.sentHome ? "sent home for this quest" : "beside this quest's record"} says, written ${found.written}: it ran on that machine, and this machine's own table holds none of it.`;
	return found.unchecked
		? `${says} Not every run table beside this quest's record was read, so none there is known to say otherwise.`
		: says;
}

/**
 * A machine's table as a digest's lines: what it holds, then its
 * latest runs where `named`.
 */
function tableLines(table: SharedRuns, named: boolean): string[] {
	const ids = [...new Set(table.runs.map((run) => run.runId))];
	const cost = table.runs.reduce(
		(total, run) => total + (run.cost?.total ?? 0),
		0,
	);
	const unmetered = table.runs.filter((run) => run.cost === null).length;
	const gone =
		table.dropped === 0
			? ""
			: `; ${table.dropped} older ${table.dropped === 1 ? "row is" : "rows are"} no longer in it`;
	const lines = [
		`- ${table.machine}${table.sentHome ? " (a room, its table sent home)" : ""}, written ${table.written}: ${ids.length} ${ids.length === 1 ? "run" : "runs"}, ` +
			`${table.runs.length} subagents, $${cost.toFixed(4)}` +
			`${unmetered > 0 ? ` (${unmetered} unmetered, so a lower bound)` : ""}${gone}`,
	];
	for (const runId of named ? ids.slice(-RUNS_NAMED).reverse() : []) {
		const run = summarized(runId, table.runs);
		if (run === null) continue;
		lines.push(
			`  - ${runId}: ${run.subagentCount} subagents, ${run.passed} passed / ${run.failed} failed, $${run.cost.total.toFixed(4)}`,
		);
	}
	return lines;
}

/**
 * What the quest's other machines keep, as lines to follow a digest of
 * this machine's own runs; undefined where they keep nothing and every
 * file was read.
 */
export function elsewhereSays(view: RunsView | undefined): string | undefined {
	if (view === undefined) return undefined;
	const lines: string[] = [];
	if (view.from.length > 0) {
		lines.push(
			view.from.some((table) => table.sentHome)
				? "On this quest's other machines, as each one's run table for it says, beside its record or sent home (read-only here, and in no figure above):"
				: "On this quest's other machines, as each one's run table beside its record says (read-only here, and in no figure above):",
			...view.from.flatMap((table, at) => tableLines(table, at < TABLES_NAMED)),
			"Pass a runId from one to summarize it.",
		);
	}
	for (const { name, why } of view.unread) {
		lines.push(unreadSays(name, why));
	}
	const past = pastSays(view);
	if (past !== undefined) lines.push(past);
	return lines.length === 0 ? undefined : lines.join("\n");
}

/** How the folders home's node takes a worker's files into begin. */
const TAKEN_PREFIX = TAKEN_UNLISTED.slice(0, -1);

/** A file that wasn't read, as a digest's line says it. */
function unreadSays(name: string, why: string): string {
	if (name === TAKEN_UNLISTED) {
		return `No run table a room sent home for this quest was read: the quest's scratch could not be listed (${why}).`;
	}
	return name.startsWith(TAKEN_PREFIX)
		? `${name}, a room's run table sent home, was not read: ${why}.`
		: `${name} beside this quest's record was not read: ${why}.`;
}

/**
 * What a reading left out for being past what one takes, as a line;
 * undefined where it took all there was.
 */
export function pastSays(view: RunsView | undefined): string | undefined {
	if (view === undefined || isWhole(view)) return undefined;
	const { unopened, tables, unread } = view.past;
	const parts = [
		unopened > 0
			? `${unopened} more ${unopened === 1 ? "file named as a run table was" : "files named as run tables were"} not opened`
			: undefined,
		tables > 0
			? `${tables} more ${tables === 1 ? "table, written before those read, was" : "tables, written before those read, were"} left out`
			: undefined,
		unread > 0
			? `${unread} more ${unread === 1 ? "file" : "files"} could not be read`
			: undefined,
	].filter((part) => part !== undefined);
	return `Not all of what lies beside this quest's record was taken: ${parts.join("; ")}. A run not found here may be in one of them.`;
}

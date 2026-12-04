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
 * be read, which is no fault to report.
 *
 * Another machine's runs are said as what its file says, apart from
 * this machine's own and in none of its totals: the file was written
 * elsewhere, by whoever could write it.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
	RunRecord,
	RunSummary,
} from "../../lib/core/observability/types.ts";
import {
	type Kept,
	keepRun,
	type RunsView,
	readSharedRuns,
	type SharedRuns,
	summarized,
} from "../../lib/internal/carry/shared-runs.ts";
import { thisMachineRead } from "../../lib/internal/machine/machine.ts";
import { appendHarnessLog } from "../../lib/internal/quest/documents/harness-log.ts";
import {
	type QuestRecord,
	questRecordOf,
} from "../../lib/internal/quest/workspace/record-of.ts";

/** How many of a machine's runs a digest names, its latest. */
const RUNS_NAMED = 5;

/** What a session's part in its quest's run tables is given to work with. */
export interface BesideDeps {
	/** The session's quest and record; `questRecordOf` unless given. */
	readonly record?: (ctx: ExtensionContext) => Promise<QuestRecord | undefined>;
	/** This machine's name; the one its node gave it unless given. */
	readonly machine?: () => string;
	/** Appends a line to a quest's harness log. */
	readonly log?: (questDir: string, line: string) => void;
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
}

/**
 * One session's part: its runs kept one at a time, so the rows of a
 * round that ends all at once don't each write over the file the one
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
	/** What each quest's log was last told, to tell it once. */
	const told = new Map<string, string>();
	let keeping: Promise<void> = Promise.resolve();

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

	const keepAt = async (
		run: RunRecord,
		ctx: ExtensionContext,
	): Promise<void> => {
		const at = await record(ctx);
		if (at === undefined) return;
		let kept: Kept;
		try {
			kept = await keepRun({
				quest: at.quest,
				questDir: at.dir,
				machine: machine(),
				run,
			});
		} catch (error) {
			const said = error instanceof Error ? error.message : String(error);
			tell(at, `${UNKEPT}: ${said.trim().replace(/\s+/g, " ").slice(0, 300)}.`);
			return;
		}
		tell(at, keptSays(kept));
	};

	return {
		keep(run, ctx) {
			if (ctx === null) return Promise.resolve();
			keeping = keeping
				.then(() => keepAt(run, ctx))
				.catch(() => {
					// Telemetry: a run that didn't reach the record is still in
					// this machine's own table, and no run waits on it.
				});
			return keeping;
		},
		async elsewhere(ctx) {
			try {
				const at = await record(ctx);
				if (at === undefined) return undefined;
				return await readSharedRuns({
					quest: at.quest,
					questDir: at.dir,
					machine: machine(),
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

/** What the quest's log is told of a run's keeping: undefined when all is well. */
function keptSays(kept: Kept): string | undefined {
	switch (kept.kind) {
		case "behind":
			return `${UNKEPT}: other sessions of the quest wrote it each time this one looked. It is in this machine's own table.`;
		case "unwritable":
			// A record this machine may only read is no fault, and takes
			// no log either.
			return kept.readOnly ? undefined : `${UNKEPT}: ${kept.why}.`;
		default:
			return undefined;
	}
}

/** A run found in another machine's table. */
export interface FoundElsewhere {
	readonly machine: string;
	/** When that machine's file was written, as an ISO time. */
	readonly written: string;
	readonly summary: RunSummary;
}

/**
 * The run `runId` as the first of the quest's other machines to hold
 * it says, the machine written last looked at first.
 */
export function foundElsewhere(
	runId: string,
	view: RunsView | undefined,
): FoundElsewhere | undefined {
	for (const table of view?.from ?? []) {
		const summary = summarized(runId, table.runs);
		if (summary !== null) {
			return { machine: table.machine, written: table.written, summary };
		}
	}
	return undefined;
}

/** Whose file a run was read from, said after its summary. */
export function fromSays(found: FoundElsewhere): string {
	return `As ${found.machine}'s run table beside this quest's record says, written ${found.written}: it ran on that machine, and this machine's own table holds none of it.`;
}

/** A machine's table as a digest's lines: what it holds, then its latest runs. */
function tableLines(table: SharedRuns): string[] {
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
		`- ${table.machine}, written ${table.written}: ${ids.length} ${ids.length === 1 ? "run" : "runs"}, ` +
			`${table.runs.length} subagents, $${cost.toFixed(4)}` +
			`${unmetered > 0 ? ` (${unmetered} unmetered, so a lower bound)` : ""}${gone}`,
	];
	for (const runId of ids.slice(-RUNS_NAMED).reverse()) {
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
			"On this quest's other machines, as each one's run table beside its record says (read-only here, and in no figure above):",
			...view.from.flatMap(tableLines),
			"Pass a runId from one to summarize it.",
		);
	}
	for (const { name, why } of view.unread) {
		lines.push(`${name} beside this quest's record was not read: ${why}.`);
	}
	return lines.length === 0 ? undefined : lines.join("\n");
}

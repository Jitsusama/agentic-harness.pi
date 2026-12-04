/**
 * Observability Workflow extension.
 *
 * Records one telemetry row per subagent as it finishes,
 * into a SQLite table kept in this extension's own state
 * directory (separate from the memory store, so telemetry
 * pruning can never touch curated facts). The parent
 * session is the single writer; ephemeral subagents never
 * touch the file.
 *
 * The extension registers a recorder sink that the fleet
 * dispatcher and the council runner emit into, and exposes a
 * no-command `observe_runs` query tool.
 *
 * Nothing is ever discarded. Rows used to be rolled into
 * weekly summaries and deleted at session start, which
 * destroyed the detail behind 2,199 runs and $11,926 before
 * anyone looked. Summaries are computed from the rows now,
 * so they cost a query instead of the evidence.
 *
 * A run recorded for a quest is also added to the table this machine
 * keeps beside the quest's record, and the tool says what the quest's
 * other machines keep there (beside.ts): a room's own table goes with
 * the room, and home never saw it.
 *
 * It also keeps each model call's timing and each typed message in the
 * session's own log (timing.ts), for the latency pass to read.
 *
 * It deliberately shows no cost of its own. `spend-workflow`
 * subscribes to the same recorder and folds fan-out into the
 * one money figure on the status line, because a council round
 * is the same money as the turn that asked for it and two
 * readings of it invite adding them together.
 */

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type {
	AgentToolResult,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { registerRunRecorder } from "../../lib/core/observability/recorder.ts";
import {
	openRunStore,
	type RunStore,
} from "../../lib/core/observability/store.ts";
import type {
	RunRecord,
	RunRollup,
	RunSummary,
} from "../../lib/core/observability/types.ts";
import { citeListing } from "../../lib/core/result/listing.ts";
import { openSessionStore } from "../../lib/core/result/location.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { repoOf } from "../../lib/ledger/session.ts";
import {
	createBeside,
	elsewhereSays,
	foundElsewhere,
	fromSays,
	pastSays,
} from "./beside.ts";
import { timeCalls } from "./timing.ts";

/** Result payload the observe_runs tool returns. */
interface ObserveDetails {
	readonly ok: boolean;
	readonly summary?: RunSummary | null;
	readonly runCount?: number;
}

export default function observabilityWorkflow(pi: ExtensionAPI) {
	let store: RunStore | null = null;
	let ctxRef: ExtensionContext | null = null;
	let unregister: (() => void) | null = null;
	// In-flight writes, drained at shutdown so a run recorded just
	// before the process exits is not lost to the async gap between
	// recordRun and the sqlite flush.
	const pendingWrites = new Set<Promise<unknown>>();
	const beside = createBeside();

	timeCalls(pi);

	pi.on("session_start", async (_event, ctx) => {
		// Held so each record is stamped with the session current when
		// it lands, not the one current when the sink was registered.
		ctxRef = ctx;
		if (store === null) {
			const dir = stateDir("observability");
			mkdirSync(dir, { recursive: true });
			store = await openRunStore(join(dir, "runs.db"));
			unregister = registerRunRecorder((record) => {
				// Stamped here rather than by the producers, because only
				// the parent knows which session it is and where it is
				// working. Without this, fan-out could not be traced to the
				// work that caused it.
				const stamped = { ...record, ...whereFrom(ctxRef) };
				// Asked for its quest now, not once this machine's table has
				// it: the session may be on another quest by then.
				const kept = beside.keep(stamped, ctxRef);
				const write = (
					store?.recordRun(stamped).catch(() => {
						// Best-effort telemetry: never disturb the run.
					}) ?? Promise.resolve()
				).then(() => kept);
				pendingWrites.add(write);
				void write.finally(() => pendingWrites.delete(write));
			});
		}
	});

	const teardown = async (): Promise<void> => {
		unregister?.();
		unregister = null;
		// Let in-flight writes reach disk before the store closes, so
		// a run recorded moments before shutdown is not dropped.
		await Promise.allSettled([...pendingWrites]);
		const closing = store;
		store = null;
		if (closing) {
			try {
				await closing.close();
			} catch {
				// Closing a telemetry DB is best-effort at shutdown.
			}
		}
	};
	pi.on("session_shutdown", async () => {
		await teardown();
	});

	pi.registerTool({
		name: "observe_runs",
		// Called in 7 of 77 sessions from 8 October: loaded on demand.
		exposure: "deferred",
		label: "Observe Runs",
		description:
			"Query subagent and council run telemetry: how a fleet did " +
			"and what it cost. Pass a runId to summarize one run (subagent " +
			"count, verify pass/fail, retries, warnings, tokens, cost, cache " +
			"ratio); omit it for recent runs in the retention window plus the " +
			"weekly per-model and per-persona trend rollups.",
		promptSnippet:
			"Answer how a council or fleet run did and what it cost from the " +
			"recorded run table.",
		parameters: Type.Object({
			runId: Type.Optional(
				Type.String({
					description:
						"A specific fleet or council run id to summarize. Omit for a recent-runs digest plus trend rollups.",
				}),
			),
		}),
		async execute(
			_toolCallId,
			params,
			_signal,
			_onUpdate,
			ctx,
		): Promise<AgentToolResult<ObserveDetails>> {
			if (!store) {
				return {
					content: [{ type: "text", text: "Observability store is not open." }],
					details: { ok: false },
				};
			}
			if (params.runId) {
				const here = await store.summarizeRun(params.runId);
				// Another machine's table is asked only for a run this one
				// doesn't hold: a run is one machine's, and this machine's
				// own rows are the ones it can vouch for.
				const view = here ? undefined : await beside.elsewhere(ctx);
				const there = foundElsewhere(params.runId, view);
				const summary = here ?? there?.summary ?? null;
				// Found nowhere, it may still lie in what a reading left out.
				const past = summary ? undefined : pastSays(view);
				const text = summary
					? formatRunSummary(summary)
					: `No runs recorded for ${params.runId}.${past ? `\n${past}` : ""}`;
				return {
					content: [
						{
							type: "text",
							text: there ? `${text}\n${fromSays(there)}` : text,
						},
					],
					details: { ok: true, summary },
				};
			}
			const rows = await store.queryRuns();
			const rollups = await store.queryRollups();
			const digest = boundedDigest(rows, rollups, ctx);
			const after = [
				await beside.unkept(ctx),
				elsewhereSays(await beside.elsewhere(ctx)),
			].filter((part) => part !== undefined);
			return {
				content: [
					{
						type: "text",
						text: [digest, ...after].join("\n\n"),
					},
				],
				details: { ok: true, runCount: rows.length },
			};
		},
	});
}

interface RunSummaryLike {
	readonly runId: string;
	readonly subagentCount: number;
	readonly passed: number;
	readonly failed: number;
	readonly totalRetries: number;
	readonly totalWarnings: number;
	readonly tokens: { readonly total: number };
	readonly cost: { readonly total: number };
	readonly cacheReadRatio: number;
	readonly unmetered: number;
}

/** Say the cost is a lower bound when some of it went unreported. */
function unmeteredNote(count: number): string {
	return count > 0 ? ` (${count} unmetered, so a lower bound)` : "";
}

function formatRunSummary(s: RunSummaryLike): string {
	return [
		`Run ${s.runId}: ${s.subagentCount} subagents, ${s.passed} passed, ${s.failed} failed`,
		`retries ${s.totalRetries}, warnings ${s.totalWarnings}`,
		`tokens ${s.tokens.total}, cost $${s.cost.total.toFixed(4)}${unmeteredNote(s.unmetered)}, cache-read ${(s.cacheReadRatio * 100).toFixed(0)}%`,
	].join("\n");
}

/**
 * The digest, bounded the way every other large answer in this package
 * is. Weekly trends are computed over every row ever kept, one line per
 * week, model and persona, so they grow without limit: one call once
 * answered with 140,393 characters. The view is cut to the listing
 * budget and every rollup is stored under a handle to query instead.
 */
export function boundedDigest(
	rows: readonly RunRecord[],
	rollups: readonly RunRollup[],
	ctx: Pick<ExtensionContext, "sessionManager">,
): string {
	return citeListing(openSessionStore(ctx), {
		view: formatDigest(rows, rollups),
		records: rollups,
		unit: "weekly rollups",
		narrowing: "Pass a runId to summarize one run instead.",
	});
}

export function formatDigest(
	rows: readonly RunRecord[],
	rollups: readonly RunRollup[],
): string {
	if (rows.length === 0 && rollups.length === 0) {
		return "No runs recorded yet.";
	}
	const lines: string[] = [];
	const byRun = groupByRun(rows);
	if (byRun.length > 0) {
		lines.push(`Recent runs (${byRun.length} in window):`);
		for (const run of byRun.slice(0, 10)) {
			lines.push(
				`- ${run.runId} (${run.kind}): ${run.subagentCount} subagents, ` +
					`${run.passed} passed / ${run.failed} failed, $${run.cost.toFixed(4)}` +
					unmeteredNote(run.unmetered),
			);
		}
	}
	if (rollups.length > 0) {
		lines.push("", "Weekly trends:");
		for (const r of rollups) {
			const week = new Date(r.weekStart).toISOString().slice(0, 10);
			lines.push(
				`- ${week} ${r.model || "(default)"} / ${r.persona}: ` +
					`${r.runCount} runs, ${r.totalRetries} retries, ` +
					`$${r.costTotal.toFixed(4)}, cache-read ${(r.cacheReadRatio * 100).toFixed(0)}%`,
			);
		}
	}
	return lines.join("\n");
}

interface RunGroup {
	runId: string;
	kind: string;
	subagentCount: number;
	passed: number;
	failed: number;
	cost: number;
	/** Subagents with no reported usage, so the cost is a lower bound. */
	unmetered: number;
}

/** Where a record came from: the parent's session, directory and repo. */
function whereFrom(ctx: ExtensionContext | null): {
	sessionId: string | null;
	cwd: string | null;
	repo: string | null;
	endedAt: number;
} {
	const cwd = ctx?.cwd ?? null;
	return {
		sessionId: ctx?.sessionManager.getSessionId() ?? null,
		cwd,
		repo: repoOf(cwd),
		endedAt: Date.now(),
	};
}

export function groupByRun(rows: readonly RunRecord[]): RunGroup[] {
	const groups = new Map<string, RunGroup>();
	for (const row of rows) {
		const group = groups.get(row.runId) ?? {
			runId: row.runId,
			kind: row.kind,
			subagentCount: 0,
			passed: 0,
			failed: 0,
			cost: 0,
			unmetered: 0,
		};
		group.subagentCount += 1;
		if (row.verifyOutcome === "passed") group.passed += 1;
		if (row.verifyOutcome === "failed") group.failed += 1;
		if (row.cost) group.cost += row.cost.total;
		else group.unmetered += 1;
		groups.set(row.runId, group);
	}
	return [...groups.values()];
}

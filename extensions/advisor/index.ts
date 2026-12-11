/**
 * Advisor Extension
 *
 * A second model that watches the main agent at work. After each
 * substantive turn it reviews the new transcript delta against
 * the captured governance rules, investigates suspicions with a
 * read-only tool palette, and raises evidence-backed findings.
 * Asides arrive as quiet tail notes; concerns and blockers
 * interrupt through the steer channel, framed as advice to weigh.
 *
 * It runs on a cheap side model (GLM via the proxy) and keeps one
 * long-lived context per session, so its prefix caches turn to
 * turn. It is off by default and turned on by asking for it in
 * conversation, which calls the `advisor` tool; the choice
 * persists across sessions. It watches the main agent only
 * (subagents load an isolated config without it), and self-heals
 * its review cursor when the transcript is compacted or rewritten.
 */

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { runInvestigation } from "../../lib/completion/index.ts";
import { sayingOnce } from "../../lib/completion/told.ts";
import {
	advisorCharter,
	reviewPrompt,
} from "../../lib/core/advisor/charter.ts";
import {
	channelFor,
	type Finding,
	nextImmuneTurns,
	parseFindings,
} from "../../lib/core/advisor/findings.ts";
import {
	loadAdvisorEnabled,
	saveAdvisorEnabled,
} from "../../lib/core/advisor/settings.ts";
import { isSubstantiveTurn } from "../../lib/core/advisor/substantive.ts";
import { investigationTools } from "../../lib/core/advisor/tools.ts";
import { condenseTranscript } from "../../lib/core/governance/distill.ts";
import {
	openRuleStore,
	type RuleStore,
} from "../../lib/core/governance/store.ts";
import {
	recordRunEverywhere,
	runRecordFrom,
} from "../../lib/core/observability/recorder.ts";
import { entriesToTurns } from "../../lib/internal/logs/transcript.ts";
import { dataDir } from "../../lib/internal/paths.ts";
import { onTurnEnd } from "../../lib/internal/session/turn-end.ts";
import { asText, renderToolCall } from "../../lib/ui/tool-call.ts";

/**
 * The runtime context fields the advisor uses that the older
 * typecheck dependency does not yet declare. They are present at
 * runtime (pi 0.80.x), so the context is read through this view.
 */
interface RuntimeContext {
	readonly sessionId?: string;
}

/** The custom message type the advisor's notes go out as. */
const ADVISOR_NOTE = "advisor-note";

/** View a context through its runtime-only fields. */
function runtime(ctx: ExtensionContext): RuntimeContext {
	return ctx as unknown as RuntimeContext;
}

/** Marker prefixing the advisor's own steered notes. */
const NOTE_MARKER = "[advisor]";
/** Maximum model round-trips per review. */
const MAX_STEPS = 6;
/** Reset the caching context once it grows past this many chars. */
const MAX_CONTEXT_CHARS = 60_000;
/** Wall-clock bound on one whole review (model plus tool steps). */
const REVIEW_TIMEOUT_MS = 60_000;

/** A finding the advisor injected, to skip on later reviews. */
function isAdvisorNote(text: string): boolean {
	return text.trimStart().startsWith(NOTE_MARKER);
}

/** Tool names used across a slice of session entries. */
function toolNamesOf(entries: unknown[]): string[] {
	const names: string[] = [];
	for (const entry of entries as Array<{
		type: string;
		toolName?: string;
		message?: { content?: unknown };
	}>) {
		if (entry.type === "toolResult" && entry.toolName) {
			names.push(entry.toolName);
			continue;
		}
		const content = entry.message?.content;
		if (Array.isArray(content)) {
			for (const block of content as Array<{ type: string; name?: string }>) {
				if (block.type === "toolCall" && block.name) names.push(block.name);
			}
		}
	}
	return names;
}

/** Total characters held in the persistent context. */
function contextChars(messages: unknown[]): number {
	return JSON.stringify(messages).length;
}

/** Render a finding as an advisory note the doer can weigh. */
function formatFinding(finding: Finding): string {
	const evidence = finding.evidence ? `\n  evidence: ${finding.evidence}` : "";
	return `${NOTE_MARKER} ${finding.severity}: ${finding.claim}${evidence}`;
}

export default function advisor(pi: ExtensionAPI) {
	// Off until turned on in conversation. The flag is loaded at
	// session start and flipped by the advisor tool; while off, the
	// turn_end handler returns at once, so a session that did not
	// ask for the advisor pays nothing.
	let enabled = false;
	const settingsPath = () => join(dataDir("advisor"), "settings.json");

	// What the side model has said of a model it can't ask, so a review
	// each turn says it once a session.
	const noticed = new Set<string>();

	let store: RuleStore | null = null;
	function ruleStore(): RuleStore {
		if (!store) {
			const dir = dataDir("governance");
			mkdirSync(dir, { recursive: true });
			store = openRuleStore(join(dir, "rules.json"));
		}
		return store;
	}

	let messages: unknown[] = [];
	let cursor = 0;
	let immuneTurns = 0;
	let runSeq = 0;
	// True while a review awaits the model, so overlapping turn_end
	// events do not run concurrent reviews over the shared context.
	let reviewing = false;
	// Bumped on every context reset; a review captures it before its
	// await and refuses to write back if a reset intervened.
	let generation = 0;

	function resetContext(): void {
		generation += 1;
		messages = [];
		cursor = 0;
		immuneTurns = 0;
		runSeq = 0;
	}

	pi.on("session_start", async () => {
		enabled = loadAdvisorEnabled(settingsPath());
		resetContext();
	});
	// A compaction rewrites the transcript, so any index into it is
	// stale; drop the cursor and the cached context and start fresh.
	pi.on("session_compact", async () => resetContext());

	pi.registerTool({
		name: "advisor",
		// Not called once in 77 sessions from 8 October: loaded on demand.
		exposure: "deferred",
		label: "Advisor",
		description:
			"Turn the background advisor on or off, or check its status. " +
			"The advisor is a second cheap model that reviews your " +
			"substantive turns against the captured rules and raises " +
			"evidence-backed notes. It is off by default; enable it when you " +
			"want a second set of eyes, and the choice persists across " +
			"sessions until disabled.",
		parameters: Type.Object({
			action: Type.Union(
				[
					Type.Literal("enable"),
					Type.Literal("disable"),
					Type.Literal("status"),
				],
				{ description: "Turn the advisor on, off, or report its state." },
			),
		}),
		renderCall(args, theme, context) {
			const action = typeof args.action === "string" ? args.action : "status";
			return renderToolCall(
				{ tool: "advisor", action },
				theme,
				asText(context?.lastComponent),
			);
		},
		async execute(_toolCallId, params) {
			if (params.action === "status") {
				return {
					content: [
						{
							type: "text" as const,
							text: `Advisor is ${enabled ? "enabled" : "disabled"}.`,
						},
					],
					details: { enabled },
				};
			}
			enabled = params.action === "enable";
			saveAdvisorEnabled(settingsPath(), enabled);
			return {
				content: [
					{
						type: "text" as const,
						text: enabled
							? "Advisor enabled. It will review substantive turns this " +
								"session and future ones until you disable it."
							: "Advisor disabled. It will not run until you enable it again.",
					},
				],
				details: { enabled },
			};
		},
	});

	onTurnEnd(pi, async (_event, ctx: ExtensionContext) => {
		// Skip while a prior review is still in flight: single-flight
		// reviews keep the shared context from being mutated by two
		// runs at once. The skipped turn is picked up by the next
		// review, which sees it in the accumulated delta.
		if (!enabled || reviewing) return;
		reviewing = true;
		// The loop awaits this handler before its next model call, so
		// the review runs beside the turns that follow rather than in
		// front of them, which held each reviewed turn back for up to a
		// minute. Its notes arrive as messages whenever it answers. The
		// run's signal is read now, since the context answers with
		// whichever run is current when asked.
		const run = ctx.signal;
		void review(ctx, run)
			.catch(() => {
				// The advisor is advisory: a failure in it must never
				// disturb the turn it was watching.
			})
			.finally(() => {
				reviewing = false;
			});
	});

	async function review(
		ctx: ExtensionContext,
		run: AbortSignal | undefined,
	): Promise<void> {
		const entries = ctx.sessionManager.getEntries();
		// Self-heal: a shorter transcript than last seen means it was
		// rewritten, so the old cursor and context no longer apply.
		if (entries.length < cursor) resetContext();

		const startGen = generation;
		const deltaEntries = entries.slice(cursor);

		const turns = entriesToTurns(deltaEntries).filter(
			(t) => !isAdvisorNote(t.text),
		);
		if (turns.length === 0) {
			cursor = entries.length;
			immuneTurns = nextImmuneTurns(immuneTurns, false);
			return;
		}
		if (!isSubstantiveTurn(toolNamesOf(deltaEntries))) {
			cursor = entries.length;
			immuneTurns = nextImmuneTurns(immuneTurns, false);
			return;
		}

		if (contextChars(messages) > MAX_CONTEXT_CHARS) messages = [];
		messages.push({
			role: "user",
			content: reviewPrompt(ruleStore().list(), condenseTranscript(turns)),
			timestamp: Date.now(),
		});

		const startedAt = Date.now();
		// Bound the whole review: without a signal a stalled model
		// call or a wedged search tool would hang the review forever.
		// Stopping the run it watched stops it too, since a review of
		// work the person just halted is not one they are waiting on.
		const clock = AbortSignal.timeout(REVIEW_TIMEOUT_MS);
		const signal = run ? AbortSignal.any([clock, run]) : clock;
		const result = await runInvestigation(ctx.modelRegistry, {
			systemPrompt: advisorCharter(),
			messages,
			tools: investigationTools(ctx.cwd, signal),
			maxSteps: MAX_STEPS,
			current: ctx.model,
			onNotice: sayingOnce(noticed, (text) => ctx.ui.notify(text, "warning")),
			signal,
		});
		// A compaction or reset during the await invalidated the
		// context; drop this review's writeback rather than resurrect
		// the stale prefix the reset just cleared.
		if (generation !== startGen) return;
		messages = result.messages;
		cursor = entries.length;
		recordCost(ctx, result, startedAt);

		if (!result.ok) return;

		let firedInterrupt = false;
		for (const finding of parseFindings(result.text)) {
			const message = {
				customType: ADVISOR_NOTE,
				content: formatFinding(finding),
				display: true,
			};
			if (channelFor(finding.severity, immuneTurns) === "steer") {
				// Steers the run under way. With none, it waits for the next
				// one rather than starting a turn in the person's name.
				pi.sendMessage(message, { deliverAs: "steer" });
				firedInterrupt = true;
			} else {
				pi.sendMessage(message);
			}
		}
		immuneTurns = nextImmuneTurns(immuneTurns, firedInterrupt);
	}

	/** Record the review's cost so observability can show it. */
	function recordCost(
		ctx: ExtensionContext,
		result: Awaited<ReturnType<typeof runInvestigation>>,
		startedAt: number,
	): void {
		const tokens = {
			input: result.usage.input,
			output: result.usage.output,
			cacheRead: result.usage.cacheRead,
			cacheWrite: result.usage.cacheWrite,
			total: result.usage.totalTokens,
		};
		recordRunEverywhere(
			runRecordFrom({
				runId: `advisor-${runtime(ctx).sessionId ?? "session"}`,
				subagentId: `review-${++runSeq}`,
				kind: "advisor",
				model: result.model ?? "unknown",
				persona: "advisor",
				// The advisor asks for no level, and what the provider does
				// then depends on the model: some turn thinking off, some
				// think adaptively at high. So nobody knows it from here.
				thinkingLevel: null,
				startedAt,
				result: {
					exitCode: result.ok ? 0 : 1,
					// Run in this process, so there was no child session; its
					// calls bill under the parent's.
					sessionIds: [],
					warnings: result.error ? [result.error] : [],
					usage: { tokens, cost: result.usage.cost },
				},
			}),
		);
	}
}

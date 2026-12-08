/**
 * Compaction Workflow extension.
 *
 * Compacts when compacting pays and not before, writes the summary in
 * the background so nobody waits for it, and resumes the run it
 * interrupted.
 *
 * pi compacts when the context is nearly the size of the model's
 * window. On a 1M model that lets a long run read close to a million
 * tokens on every turn. The window stays the ceiling, since some work
 * genuinely needs it, and pi's own trigger still fires there. Below it,
 * each turn adds what the context a compaction would drop cost to read
 * (`droppableRent`), and once that rent since the last compaction has
 * reached what compacting would cost (`compactionPays`), it compacts.
 * That is the cheapest rhythm for a cost that accrues per turn and a
 * fixed cost to clear it; see `lib/compaction/trigger.ts`.
 *
 * The cost is priced from what this session measured, not assumed: the
 * output of its last summary, what the first turn after it rewrote, and
 * what its turns cost beyond their reads. Until the session has
 * compacted once, the defaults below stand in, each from measurement.
 * The summary itself is priced by the provider that would write it,
 * since a summary from the cache and one from pi's uncached summariser
 * differ several times over.
 *
 * Providers: the summary comes from a chain of them (`host.ts`), the
 * `conversation` provider first, which writes from the cached
 * conversation, and `pi` last, which is pi's own summariser. Other
 * extensions add theirs over the bus; see `lib/compaction/provider.ts`.
 *
 * Written ahead: when the trigger fires, the summary is started in the
 * background (`CompactionHost.prepare`) and work carries on. At
 * the first turn's end after it is ready, or at once when the session
 * is idle, the compaction applies it, which takes no time. One that
 * failed is written ahead once more, at half the size if it stopped at
 * its cap; past two failures, each next try ahead waits twice as many
 * firing turns as the last. The trigger compacts on the spot only when
 * it cannot be written from the cache, and the notice says why. A
 * summary the conversation outgrew while it was written counts as one
 * that failed at its cap. A compaction asked for any other way writes
 * on the spot when the summary written ahead can't become it
 * (`applicable` in `host.ts` says when), as does pi's own trigger at
 * the window's edge.
 *
 * Idle: an idle session's cache expires after its lifetime, and the
 * first turn back then writes the whole context at the write price.
 * Just before it expires, a session whose context is well past what a
 * compaction keeps is compacted, from the cache while it is still warm
 * (`idleCompactionPays`), so coming back writes only what was kept.
 * One-hour retention only: at five minutes that would compact every
 * pause for coffee.
 *
 * Warming comes first (`warm.ts`): an idle session's last request is
 * sent again with a one-token cap every 54 minutes, up to four times,
 * which keeps its cache entry for nearly five hours at a twentieth of
 * the price of writing it. While warming runs, idle compaction waits;
 * once it ends with the session still idle, idle compaction falls due
 * five minutes before the entry's last refresh expires.
 *
 * Interrupt, trigger, resume: pi's `compact()` aborts the run in
 * progress and does not continue it, so when the turn that tripped the
 * policy made tool calls (the run was going to carry on), a message
 * resumes it once the compaction lands. The resume is a user message,
 * not a custom one: the pi this was written against started a run from
 * `sendMessage(..., { triggerTurn: true })` without emitting
 * `before_agent_start`, so that run went out missing everything
 * extensions append to the system prompt, and the next typed message
 * put it back at the cache-write price. pi 1.4.0 and 1.6.1 emit the
 * hook for every run, a custom message's included (`_prepareRun`), so
 * that cost is gone; the user message stays, as it still reads.
 *
 * A failed compaction resumes the run it interrupted too, is written
 * to the session log (`FAILURE_ENTRY`), and holds the trigger off for
 * a number of turns that doubles with each failure in a row
 * (`turnsBeforeRetry`). A cancelled compaction holds off the same way
 * but is not resumed, since somebody stopped it on purpose.
 *
 * Resumed from the log too: each ask is written (`ASKED_ENTRY`) before
 * the compaction starts, and settled (`SETTLED_ENTRY`) by whichever
 * runtime answers it. The one that asked may be gone by the time its
 * compaction lands: a reload replaced it, or the host or pi stopped.
 * Then the runtime after it reads the ask and resumes the run it owes,
 * once its start is done, or once the compaction lands when that is
 * later. An idle compaction asks with no run going on, so it resumes
 * only a run begun after its ask, which its abort cut.
 *
 * A landed compaction is the one still moment a session nobody is at
 * has, so it is offered on the bus (`STILL_MOMENT`) before a run is
 * resumed, and as pi rests where none was cut. What takes it replaces
 * the runtime, a rollover for one; the resume is then left unsettled
 * in the log for the runtime that comes next, or sent here after all
 * if the moment comes back or is never used (still.ts).
 *
 * Completed turns only: a turn whose request failed is where pi
 * retries, and compacting there aborts the run it was about to retry.
 * One that was stopped is somebody pressing Escape. Neither triggers a
 * compaction, applies one written ahead, or counts toward the rent;
 * the next turn that completes does.
 *
 * Interactive and RPC sessions only: a subagent runs pi in `--mode
 * json` and ends when its run does, so interrupting one is not
 * something to assume is safe. `PI_COMPACTION_POLICY=off` turns this
 * off, and `PI_COMPACTION_FLOOR_TOKENS` sets a size it never compacts
 * at or below; there is none by default. Past a ceiling set by
 * `PI_COMPACTION_CEILING_TOKENS`, none by default, it compacts whatever
 * rent has been paid, since every turn uploads its whole context; a
 * summary that keeps failing ahead still waits its turns there, so past
 * the ceiling only pi's trigger at the window's edge is certain.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	FAILURE_ENTRY,
	failureRecord,
	STALLED_ENTRY,
	wasCancelled,
} from "../../lib/compaction/failure.ts";
import {
	compactionHistory,
	FIRST_PROMPT_CARRY,
} from "../../lib/compaction/history.ts";
import { emitOutcome } from "../../lib/compaction/outcome.ts";
import {
	ASKED_ENTRY,
	askLanded,
	type CompactionAsk,
	type CompactionSettled,
	cutSince,
	FAILED_RESUME_TEXT,
	FAILED_WAITING_TEXT,
	OWED_WITHIN_MS,
	RESUME_TEXT,
	SETTLED_ENTRY,
	type SettledBy,
	unsettledAsk,
	WAITING_TEXT,
} from "../../lib/compaction/resume.ts";
import {
	type CompactionCost,
	type CompactionPrices,
	compactionCost,
	compactionPays,
	droppableRent,
	idleCompactionPays,
} from "../../lib/compaction/trigger.ts";
import { stoppingFromOutside } from "../../lib/internal/away/state.ts";
import { cachePrices } from "../../lib/internal/cache/cache-prices.ts";
import {
	isStaleContext,
	whileCurrent,
} from "../../lib/internal/errors/stale.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { contextUsageOf } from "../../lib/internal/session/context-usage.ts";
import {
	ROLLOVER_CARRY,
	rolledFrom,
} from "../../lib/internal/session/rollover.ts";
import { onTurnEnd } from "../../lib/internal/session/turn-end.ts";
import { ceilingTokens } from "./context-ceiling.ts";
import { conversationProvider } from "./conversation.ts";
import { registerFirstHead } from "./head.ts";
import { registerCompactionHost } from "./host.ts";
import { idleTimer } from "./idle.ts";
import { registerLastEnd } from "./last-end.ts";
import {
	compactionFailureNotice,
	compactionNotice,
	idleCompactionNotice,
} from "./notice.ts";
import { piSummaryProvider } from "./pi-summary.ts";
import { registerCompactionStatus } from "./status.ts";
import { registerStillMoments } from "./still.ts";
import { registerThinkingTrim } from "./trim.ts";
import { registerIdleWarming } from "./warm.ts";

/** Modes whose runs continue after a compaction and can be resumed. */
const RESUMABLE_MODES: ReadonlySet<string> = new Set(["tui", "rpc"]);

/**
 * Tokens a compaction keeps beyond the fixed prompt, before the session
 * has compacted and measured it: pi's default `keepRecentTokens` of
 * 20k, plus room for the summary it writes.
 */
const KEPT_BEYOND_FLOOR = 30_000;

/**
 * How far past that estimate a compaction's keep may run and still say
 * what the next one will keep. One that ran further kept what a late
 * summary never covered: on 9 November two that had waited nine hours
 * kept 510k and 616k, and counting rent only above that, the next
 * compactions waited until 748k and 903k. Healthy ones keep about 100k.
 */
const OUTSIZED_KEEP_TOKENS = 100_000;

/**
 * Output of a summary written from the conversation, thinking included,
 * before the session has one of its own to go by: the median of 36
 * real compactions replayed through it with the summary sized to what
 * it replaces, which wrote 7,148 to 27,067.
 */
const DEFAULT_SUMMARY_OUTPUT_TOKENS = 12_600;

/**
 * Turns spent fetching back what a compaction dropped. Over 97
 * compactions in September, re-fetched tool output cost a median $0.19
 * and a mean $0.35 a compaction under 400k, about three turns at that
 * size, and a comparison cut that dropped nothing found 61 percent as
 * much re-reading. Three is the gross figure, so it errs toward
 * compacting later.
 */
const REFETCH_TURNS = 3;

/**
 * Summaries written ahead of one compaction, one straight after
 * another, before each next try waits. A summary written on the spot
 * holds the session while it writes: on 22 November four that failed
 * ahead, three at the output cap, each sent the next turn to the spot,
 * holding it 7 to 16 minutes. A try ahead, asked for half as much after
 * a cap, costs a summary but no wait, so the cost trigger never writes
 * on the spot for a failure; it only spaces the tries out.
 */
const AHEAD_TRIES = 2;

/**
 * The most firing turns a try ahead waits after the one before it
 * failed. The waits double from two, so a summary that keeps failing
 * costs a try every 32 firing turns at most, not one each turn.
 */
const AHEAD_WAIT_MOST_TURNS = 32;

/**
 * The firing turns the next try ahead waits after `tries` have failed:
 * none before AHEAD_TRIES, then two, four, eight and so on, up to
 * AHEAD_WAIT_MOST_TURNS.
 */
function aheadWaitTurns(tries: number): number {
	if (tries < AHEAD_TRIES) return 0;
	return Math.min(2 ** (tries - AHEAD_TRIES + 1), AHEAD_WAIT_MOST_TURNS);
}

/**
 * What a turn costs beyond reading its context, before the session has
 * turns of its own to go by: at 100k to 200k tokens under one-hour
 * retention a turn cost $0.076, of which reading was $0.031.
 */
const DEFAULT_TURN_OVERHEAD = 0.045;

/** Weight of each new turn in the running average of turn overhead. */
const OVERHEAD_SMOOTHING = 1 / 50;

/** pi prices models in dollars per million tokens. */
const TOKENS_PER_PRICE_UNIT = 1_000_000;

/** How long before an idle cache expires to compact it. */
const IDLE_LEAD_MS = 5 * 60_000;

/** One-hour cache lifetime, the only retention idle compaction runs under. */
const LONG_CACHE_LIFETIME_MS = 60 * 60_000;

/**
 * Starts the interrupted run again with the same system prompt a typed
 * message gets. Queued behind a run already under way rather than
 * refused, should one have started in the meantime.
 */
function resumeRun(pi: ExtensionAPI, text: string): void {
	pi.sendUserMessage(text, { deliverAs: "followUp" });
}

/**
 * Write that a compaction's ask is answered, before any resume is sent,
 * so a runtime that replaces this one before the resume is logged
 * doesn't send it again.
 */
function settleAsk(pi: ExtensionAPI, resumed: boolean, by: SettledBy): void {
	const settled: CompactionSettled = { at: Date.now(), resumed, by };
	pi.appendEntry(SETTLED_ENTRY, settled);
}

/** How often a check waiting for pi to be idle looks again, in ms. */
const IDLE_LOOKS_EVERY_MS = 250;

/**
 * How long a check waits for pi to be idle, in ms. pi clears its
 * compacting state once every extension's session_compact handler has
 * returned, so one that awaits the disk holds it seconds, not minutes;
 * a run another resumer started is still going after this, and leaves
 * nothing owed by its end.
 */
const IDLE_LOOKS_FOR_MS = 60_000;

/**
 * How long a run for waiting messages holds its first look, in ms. A
 * prompt pi's screen sends as a compaction ends is idle until its input
 * handlers and its auth check are done, and only this extension's own
 * input handler says it has begun: one loaded before it that awaits the
 * disk holds that past the next turn of the loop. Messages that waited
 * through a whole compaction lose nothing to half a second more.
 */
const WAITING_SETTLES_MS = 500;

/** How a check waiting for pi to be idle begins and gives up. */
interface IdleWait {
	/** How long the first look waits, in ms; the next turn of the loop if unsaid. */
	readonly firstLookMs?: number;
	/** What it does once pi has stayed busy IDLE_LOOKS_FOR_MS. */
	readonly busy: () => void;
}

/** Says so, for a run a compaction owed, which nothing else will start. */
const OWED_WAIT: IdleWait = {
	busy: () =>
		say(
			`pi stayed busy for ${IDLE_LOOKS_FOR_MS / 1000} s, so the run a compaction owed wasn't started`,
		),
};

/**
 * Run `then` once pi is idle: on the first look, and again every
 * IDLE_LOOKS_EVERY_MS until IDLE_LOOKS_FOR_MS has passed, after which it
 * gives up as `wait` says. A context a reload replaced ends it quietly.
 * Any other failure is said rather than thrown, since a throw from a
 * timer has nobody above it to catch and takes pi down.
 */
function whenIdle(
	ctx: ExtensionContext,
	then: () => void,
	wait: IdleWait = OWED_WAIT,
	until: number = Date.now() + IDLE_LOOKS_FOR_MS,
	looked = false,
): void {
	const look = () => {
		try {
			if (ctx.isIdle()) then();
			else if (Date.now() < until) whenIdle(ctx, then, wait, until, true);
			else wait.busy();
		} catch (error) {
			if (isStaleContext(error)) return;
			const why = error instanceof Error ? error.message : String(error);
			say(`couldn't start the run a compaction owed: ${why}`);
		}
	};
	if (looked) {
		// Later looks are spaced, so a long wait costs the loop little.
		setTimeout(look, IDLE_LOOKS_EVERY_MS);
	} else if (wait.firstLookMs === undefined) {
		// pi's own state settles once the handler that asked returns.
		setImmediate(look);
	} else {
		setTimeout(look, wait.firstLookMs);
	}
}

/**
 * Say something on standard error, where a host journals it and an
 * interactive pi's stray-output keeps it off the screen.
 */
function say(line: string): void {
	process.stderr.write(`compaction-workflow: ${line}\n`);
}

/** The starts after which a compaction's owed run is still this session's. */
const OWING_STARTS: ReadonlySet<string> = new Set(["startup", "reload"]);

/**
 * Whether a start is a rollover's switch into its fresh log, in its own
 * process: pi calls it a resume, as it does a log a person chose, but
 * this one comes from the log the rollover's record names as the one
 * it rolled, and the run a compaction cut there is still this
 * session's. The header's parent is not asked: a fork names one too.
 * A person who steps from a rolled log into its fresh one is read the
 * same way, and where nothing has run there since, the run is theirs
 * to have resumed.
 */
function rolledInto(
	event: { reason: string; previousSessionFile?: string },
	ctx: ExtensionContext,
): boolean {
	if (event.reason !== "resume" || !event.previousSessionFile) return false;
	const record = rolledFrom(ctx.sessionManager.getBranch());
	return record?.parentSession === event.previousSessionFile;
}

function enabled(): boolean {
	return process.env.PI_COMPACTION_POLICY !== "off";
}

/** The floor, from the environment when it names a positive number. */
function floorTokens(): number {
	const raw = Number.parseInt(process.env.PI_COMPACTION_FLOOR_TOKENS ?? "", 10);
	return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/** The active model's prices per token, or nothing without cache pricing. */
function pricesOf(ctx: ExtensionContext): CompactionPrices | undefined {
	const model = ctx.model;
	if (!model) return undefined;
	const cache = cachePrices(
		model.cost,
		model.api,
		process.env.PI_CACHE_RETENTION,
	);
	if (!cache) return undefined;
	return {
		readPrice: cache.readPrice / TOKENS_PER_PRICE_UNIT,
		writePrice: cache.writePrice / TOKENS_PER_PRICE_UNIT,
		outputPrice: model.cost.output / TOKENS_PER_PRICE_UNIT,
	};
}

/** What a turn cost beyond its cache reads, from its usage, if it says. */
function overheadOf(message: unknown): number | null {
	const usage = (
		message as { usage?: { cost?: { total?: unknown; cacheRead?: unknown } } }
	)?.usage;
	const cost = usage?.cost;
	if (typeof cost?.total !== "number") return null;
	return Math.max(
		0,
		cost.total - (typeof cost.cacheRead === "number" ? cost.cacheRead : 0),
	);
}

/**
 * Whether a turn ended without completing, by pi's outcome where it
 * gives one and by the assistant message's stop reason where it does
 * not.
 */
function didNotComplete(event: {
	readonly message: unknown;
	readonly outcome?: string;
}): boolean {
	if (event.outcome === "error" || event.outcome === "aborted") return true;
	const stopReason = (event.message as { stopReason?: unknown })?.stopReason;
	return stopReason === "error" || stopReason === "aborted";
}

function cacheWriteOf(message: unknown): number | null {
	const written = (message as { usage?: { cacheWrite?: unknown } })?.usage
		?.cacheWrite;
	return typeof written === "number" ? written : null;
}

/**
 * Carry the session's first prompt into a fresh log, so the trigger
 * there still knows the fixed overhead its first turn paid.
 */
function carryFirstPrompt(carry: unknown, firstPromptTokens: number | null) {
	if (firstPromptTokens === null) return;
	if (!isRecord(carry) || !isRecord(carry.carried)) return;
	carry.carried[FIRST_PROMPT_CARRY] = { firstPromptTokens };
}

export default function compactionWorkflow(pi: ExtensionAPI) {
	let firstTurnTokens: number | null = null;
	let observedRetained: number | null = null;
	let observedRewrite: number | null = null;
	let summaryOutput: number | null = null;
	let turnOverhead: number | null = null;
	let awaitingRetained = false;
	let rentPaid = 0;
	let compacting = false;
	// The compaction asked of pi and not yet landed or failed, until a
	// run that overtook it has been logged.
	let asked: { at: number; tokens: number } | null = null;
	// Whether this runtime asked for a compaction it hasn't yet answered,
	// so its own landing is left to its onComplete rather than resumed
	// from the log too: pi awaits the work item's end between the two.
	let askOpen = false;
	// When a prompt that starts a run of its own last began, which pi
	// says before it is busy (see waitingRun).
	let runPromptAt = Number.NEGATIVE_INFINITY;
	let failures = 0;
	let holdTurns = 0;
	// Firing turns left before a summary that failed ahead past its tries
	// is written ahead again (aheadWaitTurns).
	let aheadWait = 0;
	/** The failure the wait under way began on, for the try that ends it. */
	let waitedOn: string | undefined;

	// First of all, so the summary written from the cached conversation
	// and a warm both send the request as it went.
	registerThinkingTrim(pi);
	registerLastEnd(pi);
	const conversation = conversationProvider(pi);
	const host = registerCompactionHost(pi, {
		providers: [conversation, piSummaryProvider(pi)],
		expectedOutputTokens: () => summaryOutput ?? DEFAULT_SUMMARY_OUTPUT_TOKENS,
	});
	registerFirstHead(pi);
	// The turn that paid the first prompt stays in the parent log.
	pi.events.on(ROLLOVER_CARRY, (data) =>
		carryFirstPrompt(data, firstTurnTokens),
	);

	// The still moment a landed compaction makes. What took one and
	// replaced nothing leaves the run it kept waiting to be resumed here
	// after all, as its asker would have.
	const still = registerStillMoments(pi, (by) => {
		settleAsk(pi, true, by);
		resumeRun(pi, RESUME_TEXT);
	});

	// Declared before warming, whose end hands the idle session to it.
	const idle = idleTimer(
		(ctx) => compactIdle(ctx),
		LONG_CACHE_LIFETIME_MS - IDLE_LEAD_MS,
	);

	const warming = registerIdleWarming(pi, {
		onStart: () => idle.cancel(),
		onWarmed: (payload, at) => conversation.refreshed(payload, at),
		onEnd: (ctx, refreshedAt) => {
			if (!enabled() || !RESUMABLE_MODES.has(ctx.mode)) return;
			const wait =
				refreshedAt + LONG_CACHE_LIFETIME_MS - IDLE_LEAD_MS - Date.now();
			if (wait > 0) idle.start(ctx, wait);
		},
	});

	registerCompactionStatus(pi, () => ({
		enabled: enabled(),
		floorTokens: floorTokens(),
		ceilingTokens: ceilingTokens(),
		retention: process.env.PI_CACHE_RETENTION,
		chain: host.chain(),
		ahead: host.state(),
		warming: warming.describe(),
	}));

	const keptEstimate = () => (firstTurnTokens ?? 0) + KEPT_BEYOND_FLOOR;
	const retained = () => observedRetained ?? keptEstimate();
	/** Whether a compaction kept far more than compactions keep. */
	const outsized = (kept: number) =>
		kept - keptEstimate() > OUTSIZED_KEEP_TOKENS;

	/** What compacting a context of this size would cost now. */
	const costAt = (
		ctx: ExtensionContext,
		tokens: number,
		prices: CompactionPrices,
	): CompactionCost =>
		compactionCost({
			summaryDollars: host.summaryDollars(ctx, tokens),
			contextTokens: tokens,
			summaryOutputTokens: summaryOutput ?? DEFAULT_SUMMARY_OUTPUT_TOKENS,
			// Unmeasured, everything kept is assumed rewritten, which errs
			// toward compacting later.
			rewriteTokens: observedRewrite ?? retained(),
			refetchTurns: REFETCH_TURNS,
			refetchTurnCost:
				retained() * prices.readPrice + (turnOverhead ?? DEFAULT_TURN_OVERHEAD),
			prices,
		});

	/** Compact now, resuming the run afterwards when it was going to go on. */
	const compactNow = (
		ctx: ExtensionContext,
		tokens: number,
		resume: boolean,
	) => {
		compacting = true;
		askOpen = true;
		const ask: CompactionAsk = { at: Date.now(), resume };
		asked = { at: ask.at, tokens };
		// A compaction that cannot start (a context the session replaced
		// throws on first use) ends here, or the flag would stay set and
		// keep every later compaction off for the session.
		try {
			// Written first, so a runtime that replaces this one before the
			// compaction lands can tell from the log whether a run is owed.
			pi.appendEntry(ASKED_ENTRY, ask);
			startCompaction(ctx, tokens, ask);
		} catch (error) {
			compacting = false;
			askOpen = false;
			asked = null;
			// An ask that never started is settled, so no later compaction
			// inherits it; a stale pi can't write, and has nothing to settle.
			try {
				settleAsk(pi, false, "asker");
			} catch {
				// The throw below says what went wrong; this one adds nothing.
			}
			throw error;
		}
	};

	const startCompaction = (
		ctx: ExtensionContext,
		tokens: number,
		ask: CompactionAsk,
	) => {
		// A run begun after the ask, which the compaction's abort cut, is
		// owed one too, whatever the turn that asked said.
		const owed = () =>
			ask.resume || cutSince(ctx.sessionManager.getBranch(), ask.at);
		// pi calls these when the compaction ends, which can be after a
		// reload replaced this runtime: on 22 October onError wrote through
		// the stale pi, and the throw, with nothing above it, took pi down.
		// The runtime that replaced it resumes from the log instead (see
		// session_start).
		// pi's compact stops the run under way first; that stop is the
		// harness's, not the person pressing Escape, so away mode stays on.
		// On 30 November two compactions called the machine back while
		// Joel slept. An idle session has no run to stop, and a mark left
		// on it would be taken by the next run the person stops. pi 1.6.1's
		// compact throws only on a stale context, which isIdle throws on
		// first; every other failure reaches onError after the stop.
		if (!ctx.isIdle()) stoppingFromOutside(ctx);
		ctx.compact({
			onComplete: whileCurrent(() => {
				askOpen = false;
				if (owed()) {
					// Taken, the ask stays unsettled in the log, which the
					// runtime that comes next resumes from. A prompt begun
					// since the ask has a run of its own coming, which a
					// runtime replaced now would never start.
					if (runPromptAt < ask.at && still.offer(ctx)) return;
					settleAsk(pi, true, "asker");
					resumeRun(pi, RESUME_TEXT);
				} else {
					// Settled once the waiting run is decided, so a reload before
					// then leaves the landing for its successor to answer.
					// With no run cut and none to start, nothing waits on this
					// moment: given back, the log owes no run to resume.
					waitingRun(ctx, WAITING_TEXT, ask.at, "asker", () => {
						still.offer(ctx);
					});
				}
			}),
			onError: whileCurrent((error: Error) => {
				askOpen = false;
				compacting = false;
				asked = null;
				failures += 1;
				const failure = failureRecord(tokens, error, failures);
				holdTurns = failure.retryAfterTurns;
				pi.appendEntry(FAILURE_ENTRY, failure);
				emitOutcome(pi.events, {
					kind: "failed",
					sessionId: ctx.sessionManager.getSessionId(),
					failure,
				});
				if (ctx.hasUI) {
					ctx.ui.notify(
						compactionFailureNotice(error, failure.retryAfterTurns),
						"warning",
					);
				}
				const cancelled = wasCancelled(error);
				const resume = !cancelled && owed();
				settleAsk(pi, resume, "asker");
				if (resume) resumeRun(pi, FAILED_RESUME_TEXT);
				else if (!cancelled) waitingRun(ctx, FAILED_WAITING_TEXT, ask.at);
			}),
		});
	};

	/**
	 * Start a run for messages still waiting once pi is idle, settling the
	 * ask first as `by` when it is still to answer. pi's interactive screen
	 * sends what was typed during the compaction itself as it ends, and any
	 * run drains the queue before it ends, so messages still waiting once
	 * pi rests are those only a run of ours delivers. A prompt that starts
	 * a run is idle until its input handlers and its auth check are done,
	 * so one begun since the ask (`since`) counts as that run. pi busy past
	 * the wait is a run going, which delivers them, so it is not said.
	 * `rests` is called instead where pi rests with nothing waiting and
	 * no prompt begun since.
	 */
	function waitingRun(
		ctx: ExtensionContext,
		text: string,
		since: number,
		by?: SettledBy,
		rests?: () => void,
	): void {
		const settle = () => {
			if (by) settleAsk(pi, false, by);
		};
		whenIdle(
			ctx,
			() => {
				const unprompted = runPromptAt < since;
				const waiting = ctx.hasPendingMessages() && unprompted;
				settle();
				if (waiting) resumeRun(pi, text);
				else if (unprompted) rests?.();
			},
			{ firstLookMs: WAITING_SETTLES_MS, busy: settle },
		);
	}

	// pi gives a prompt that will start a run no streaming behaviour, and
	// says it before the run is under way.
	pi.on("input", (event) => {
		if (event.streamingBehavior === undefined) runPromptAt = Date.now();
	});

	// A summary finished while nobody is working is applied at once: a
	// compaction between runs interrupts nothing. One the conversation
	// outgrew gives way to a shorter one, begun now since no turn is
	// coming to begin it, which is applied here as it lands.
	host.whenReady((ctx) => {
		if (compacting || !ctx.isIdle()) return;
		const tokens = contextUsageOf(ctx)?.tokens ?? 0;
		if (host.failOutgrown(ctx, tokens) && host.prepare(ctx, tokens).ok) return;
		compactNow(ctx, tokens, false);
	});

	function compactIdle(ctx: ExtensionContext) {
		if (!enabled() || compacting || !ctx.isIdle() || ctx.hasPendingMessages())
			return;
		if (process.env.PI_CACHE_RETENTION !== "long") return;
		const tokens = contextUsageOf(ctx)?.tokens ?? null;
		const prices = pricesOf(ctx);
		if (tokens === null || !prices || tokens <= floorTokens()) return;
		const cost = costAt(ctx, tokens, prices);
		const input = {
			contextTokens: tokens,
			retainedTokens: retained(),
			cost,
			prices,
		};
		if (!idleCompactionPays(input)) return;
		if (ctx.hasUI) {
			const avoided = Math.max(0, tokens - retained()) * prices.writePrice;
			ctx.ui.notify(idleCompactionNotice(tokens, avoided, cost), "info");
		}
		compactNow(ctx, tokens, false);
	}

	/**
	 * The context of a start that may owe a run, checked once every
	 * extension's start is done (resources_discover, below).
	 */
	let startOwing: { ctx: ExtensionContext; reason: string } | undefined;

	pi.on("session_start", async (event, ctx) => {
		idle.cancel();
		// A fork, a /resume or a new session is somebody choosing a log, not
		// a runtime coming back to its own: none of them owes a run.
		startOwing =
			OWING_STARTS.has(event.reason) || rolledInto(event, ctx)
				? { ctx, reason: event.reason }
				: undefined;
		// Seeded from the session's own log, not from this process: a resumed
		// session's first turn here is its whole resumed context, which read
		// as the fixed prompt made nothing look droppable.
		const history = compactionHistory(ctx.sessionManager.getBranch());
		firstTurnTokens = history.firstPromptTokens;
		// The log names only the last compaction's keep; an outsized one
		// leaves the estimate to stand in for it.
		const usual =
			history.retainedTokens !== null && !outsized(history.retainedTokens);
		observedRetained = usual ? history.retainedTokens : null;
		observedRewrite = usual ? history.rewriteTokens : null;
		summaryOutput = history.summaryOutputTokens;
		turnOverhead = history.turnOverhead;
		awaitingRetained = false;
		compacting = false;
		askOpen = false;
		asked = null;
		failures = 0;
		holdTurns = 0;
		aheadWait = 0;
		const prices = pricesOf(ctx);
		rentPaid = prices
			? history.promptsSinceCompaction.reduce(
					(sum, prompt) =>
						sum + droppableRent(prompt, retained(), prices.readPrice),
					0,
				)
			: 0;
		// Last, since it may start the idle timer cancelled above: a reload
		// or a restart carries an idle session's warming on (see warm.ts).
		warming.resume(ctx);
	});

	// Sent once every extension's start has finished, as quest-workflow's
	// first words are: a prompt sent from session_start goes out before
	// later extensions settle their tools, and the tool set declared again
	// after the first turn cost about 21,700 tokens a turn in November.
	pi.on("resources_discover", () => {
		const start = startOwing;
		startOwing = undefined;
		if (start) resumeOwed(start.ctx, start.reason);
	});

	/**
	 * Resume a run the last compaction stopped when the runtime that asked
	 * for it is gone: a reload between the abort and the landing drops
	 * that runtime's resume, and so does a host or pi that stopped. The
	 * ask is settled first, so a reload before the resume is logged can't
	 * send it twice. On a start after pi stopped, an ask whose compaction
	 * neither landed nor failed was cut short with it, and nothing else
	 * will answer it; after a reload its compaction may still land, and
	 * session_compact answers it then.
	 *
	 * Resumed though messages wait to go: pi's compaction aborted the run
	 * they were queued for, which leaves them queued, and only a run
	 * delivers them. With no run owed, a landing that answers an ask, seen
	 * as it lands or from a reload's start (when the asker's onComplete
	 * went with the runtime it replaced), starts one for messages waiting.
	 * A landing nobody here asked for starts nothing: after its own
	 * compaction pi goes on to a turn for queued messages itself
	 * (`_runAutoCompaction` answers `hasQueuedMessages`), so one from here
	 * would be a second.
	 */
	function resumeOwed(ctx: ExtensionContext, reason?: string): void {
		if (!enabled() || !RESUMABLE_MODES.has(ctx.mode)) return;
		whenIdle(ctx, () => {
			const branch = ctx.sessionManager.getBranch();
			const landed = askLanded(branch, Date.now());
			if (landed?.owed) {
				settleAsk(pi, true, "successor");
				resumeRun(pi, RESUME_TEXT);
				return;
			}
			if (landed && ctx.hasPendingMessages()) {
				waitingRun(ctx, WAITING_TEXT, landed.ask.at, "successor");
				return;
			}
			if (reason !== "startup") return;
			const ask = unsettledAsk(branch, Date.now(), OWED_WITHIN_MS);
			if (ask === undefined) return;
			const resume = ask.resume || cutSince(branch, ask.at);
			settleAsk(pi, resume, "successor");
			if (resume) resumeRun(pi, FAILED_RESUME_TEXT);
		});
	}

	/**
	 * Answer an ask whose compaction failed after the runtime that asked
	 * was gone, as its onError would have: a cancel was somebody stopping
	 * it, so it resumes nothing; otherwise a run it cut is resumed. Read
	 * from the log once pi is idle, so an ask another resumer answered
	 * meanwhile is left alone. With no run to resume, messages left
	 * waiting get a run of their own, unless it was cancelled.
	 */
	function answerFailed(ctx: ExtensionContext, cancelled: boolean): void {
		if (!enabled() || !RESUMABLE_MODES.has(ctx.mode)) return;
		whenIdle(ctx, () => {
			const branch = ctx.sessionManager.getBranch();
			const ask = unsettledAsk(branch, Date.now());
			if (ask === undefined) return;
			const resume = !cancelled && (ask.resume || cutSince(branch, ask.at));
			settleAsk(pi, resume, "successor");
			if (resume) resumeRun(pi, FAILED_RESUME_TEXT);
			else if (!cancelled && ctx.hasPendingMessages()) {
				waitingRun(ctx, FAILED_WAITING_TEXT, ask.at);
			}
		});
	}

	pi.on("session_compact_failed", async (event, ctx) => {
		// One this runtime asked for is its onError's to answer, which pi
		// calls after this event.
		if (!askOpen) answerFailed(ctx, event.aborted);
	});

	pi.on("session_shutdown", async () => {
		idle.cancel();
		// Whatever comes next reads the log, as any start does.
		still.stop();
	});

	pi.on("session_compact", async (event, ctx) => {
		// A compaction another runtime asked for, landing after this one
		// started: a reload while it summarised. Checked once pi is idle
		// again, since it is still compacting while this handler runs. One
		// this runtime asked for is its onComplete's to answer.
		if (!askOpen) resumeOwed(ctx);
		rentPaid = 0;
		compacting = false;
		asked = null;
		awaitingRetained = true;
		failures = 0;
		holdTurns = 0;
		aheadWait = 0;
		const entry = event.compactionEntry as {
			usage?: { output?: unknown };
			details?: { summariser?: unknown };
		};
		if (
			entry.details?.summariser === "conversation" &&
			typeof entry.usage?.output === "number"
		) {
			summaryOutput = entry.usage.output;
		}
	});

	pi.on("agent_start", async () => {
		idle.cancel();
		// pi refuses a prompt while it compacts, so a run starting while a
		// compaction is asked for means pi has not begun it: a prompt sent
		// as the stopped run settled went first, and the compaction waits
		// for the next idle moment. Said once, so the logs can count it.
		if (compacting && asked) {
			pi.appendEntry(STALLED_ENTRY, {
				contextTokens: asked.tokens,
				askedMsAgo: Date.now() - asked.at,
			});
			asked = null;
		}
	});

	pi.on("agent_end", async (_event, ctx) => {
		if (enabled() && RESUMABLE_MODES.has(ctx.mode)) idle.start(ctx);
	});

	onTurnEnd(pi, async (event, ctx) => {
		if (!enabled() || !RESUMABLE_MODES.has(ctx.mode)) return;
		if (didNotComplete(event)) return;
		// Shared with the status line and the mesh, which ask at the same
		// leaf: each rebuild holds pi's main thread.
		const tokens = contextUsageOf(ctx)?.tokens ?? null;
		if (tokens === null) return;
		if (firstTurnTokens === null) firstTurnTokens = tokens;
		const overhead = overheadOf(event.message);
		if (overhead !== null) {
			turnOverhead =
				turnOverhead === null
					? overhead
					: turnOverhead + OVERHEAD_SMOOTHING * (overhead - turnOverhead);
		}
		if (awaitingRetained) {
			// The first measured prompt after a compaction is what that
			// compaction actually kept, and its cache write what keeping it
			// cost: better estimates than any constant for the next one,
			// unless it kept far more than compactions keep, when the last
			// usual one still says it better.
			if (!outsized(tokens)) {
				observedRetained = tokens;
				observedRewrite = cacheWriteOf(event.message) ?? observedRewrite;
			}
			awaitingRetained = false;
		}
		const prices = pricesOf(ctx);
		if (!prices) return;
		rentPaid += droppableRent(tokens, retained(), prices.readPrice);
		if (compacting) return;
		if (holdTurns > 0) {
			holdTurns -= 1;
			return;
		}

		const resume = event.toolResults.length > 0;
		// One the conversation outgrew while it was written goes on below
		// as a try ahead that failed, and to the spot only once the
		// shorter one written in its place is outgrown too.
		if (host.state() === "ready" && !host.failOutgrown(ctx, tokens)) {
			compactNow(ctx, tokens, resume);
			return;
		}

		const decision = compactionPays({
			contextTokens: tokens,
			rentPaid,
			cost: costAt(ctx, tokens, prices),
			floorTokens: floorTokens(),
			ceilingTokens: ceilingTokens(),
			droppableTokens: Math.max(0, tokens - retained()),
		});
		if (!decision.fire) return;

		// A wait lasts only while the failures it waits out still count: a
		// count started again, by a move off the point they covered or a
		// compaction that landed, ends it with them.
		if (aheadWait > 0 && host.failedAhead() >= AHEAD_TRIES) {
			aheadWait -= 1;
			return;
		}
		aheadWait = 0;
		const fresh = host.takeFailure();
		// The try a wait ends on follows the failure the wait began on.
		const failed =
			fresh ?? (host.failedAhead() >= AHEAD_TRIES ? waitedOn : undefined);
		waitedOn = undefined;
		if (host.state() === "writing") return;
		// A summary that failed ahead is written ahead again, never on the
		// spot, which holds the session while it writes; past its tries, a
		// wait first, so one that keeps failing isn't paid for every turn.
		const wait = fresh === undefined ? 0 : aheadWaitTurns(host.failedAhead());
		if (fresh !== undefined && wait > 0) {
			aheadWait = wait - 1;
			waitedOn = fresh;
			const notice = compactionNotice(tokens, decision, {
				ahead: "later",
				afterTurns: wait,
				reason: fresh,
			});
			// A session with no one watching, a background host's, still leaves
			// the wait in its journal (5BACCAC3's F91 on #2082).
			if (ctx.hasUI) ctx.ui.notify(notice, "info");
			else say(notice);
			return;
		}
		const prepared = host.prepare(ctx, tokens);
		if (ctx.hasUI) {
			const timing = prepared.ok
				? { ahead: true as const, againAfter: failed }
				: { ahead: false as const, reason: prepared.reason };
			ctx.ui.notify(compactionNotice(tokens, decision, timing), "info");
		}
		if (!prepared.ok) compactNow(ctx, tokens, resume);
	});
}

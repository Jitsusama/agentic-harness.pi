/**
 * Away Workflow Extension
 *
 * Makes working while the person is away a mode the harness knows
 * about. While it is on, nothing waits on them: an approval guard that
 * blocks holds its call instead of opening a panel (nothing is sent),
 * `ask` takes the asker's recommendation, and a run that ends without
 * saying `Done:`, `Blocked:` or `Waiting:` is sent back to work with
 * the goal.
 *
 * The model switches it on with the `away` tool when the person says
 * they are leaving; a typed message that reads like a departure adds a
 * hint to the turn, but the harness never decides on a phrase match.
 * `/away` is a fallback. Only the person ends it. Submitting a message
 * or stopping a run with Escape ends it in that conversation alone, and
 * a line typed in the void never does; `/away off`, or saying they are
 * back, which the model passes on through the `away` tool, ends it
 * everywhere. Their message goes through at once, with a note listing
 * what was held and decided. Nothing held
 * is approved by coming back; a call still wanted is made again and
 * asks in its own panel.
 *
 * The state is `lib/internal/away/`, keyed by conversation on a host,
 * so the gates, `ask` and quest-workflow read it without importing this.
 *
 * The absence is the machine's, not the window's: leaving in one
 * interactive session puts every interactive session on the machine
 * away, and saying they are back in any of them brings them all back
 * (`lib/internal/away/machine.ts`). Hosted conversations follow and
 * publish it without a viewer, keeping goals and held calls local.
 * Plain pi without a UI, such as subagents and print-mode runs, neither
 * follows nor publishes it, since nobody is at it to leave or come back.
 *
 * What needs the absent person reaches them through a desktop
 * notification (`reach.ts`): the first call held in an absence, and a
 * run that rests `Blocked:`. A run that rests `Waiting:`, on a peer, a
 * job or a time, reaches nobody and takes back a `Blocked:` before it,
 * since it says nothing needs them. The session carries on with the
 * rest. A notice is taken back once it no longer applies (`notices.ts`).
 *
 * A person who never said they were leaving is covered too
 * (`carry-on.ts`): when a run ends with a plan in build still open and
 * nobody answers for a quiet stretch, the session takes the next item,
 * and a question it asked reaches the desktop. `PI_CARRY_ON=off` turns
 * that off.
 *
 * Whether or not the person is away, a run that ends only naming a
 * background job still running, such as "waiting on j27", is sent back
 * once to say where things stand (`job-wait.ts`). It speaks for that
 * run alone; keep-going and carrying on judge the run that answers.
 *
 * Long because its events, the `/away` command and the `away` tool are
 * one closure sharing the session's context, its run so far and the
 * nudge it holds back, so a split by reason would pass that state
 * between files; the work each does lives in the modules beside it.
 */

import { basename } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import {
	hosted,
	sessionEnv,
	sessionKeyOf,
	withSession,
} from "../../lib/core/session/index.ts";
import {
	isTheVoid,
	machineAwayPath,
	machineWordUnreadable,
	readMachineWord,
	watchMachineWord,
} from "../../lib/internal/away/machine.ts";
import type { Notice } from "../../lib/internal/away/notify.ts";
import {
	comeBack,
	goAway,
	heldCalls,
	hereAloneFrom,
	isAway,
	onAwayChange,
	planProgress,
	sawTyping,
	snapshot,
	takeStoppedFromOutside,
	typedSince,
} from "../../lib/internal/away/state.ts";
import {
	blockedLine,
	endingOf,
	restingLine,
} from "../../lib/internal/session/ending.ts";
import { sessionLeft } from "../../lib/internal/session/left.ts";
import {
	UNWOKEN_ENTRY,
	type Unwoken,
} from "../../lib/internal/session/wakers.ts";
import {
	ownWants,
	sessionWants,
	wantsShown,
} from "../../lib/internal/session/wants.ts";
import { findJobHost, type Job } from "../../lib/jobs/index.ts";
import { asText, drawInto, renderToolCall } from "../../lib/ui/tool-call.ts";
import { firstText } from "../../lib/ui/tool-result.ts";
import {
	askedNotice,
	carryOnText,
	endsAsking,
	freshCarryOn,
	lastLine,
	QUIET_MS,
	shouldWait,
} from "./carry-on.ts";
import {
	HELD_BACK_ENTRY,
	HELD_LOOK_MS,
	type HeldBack,
	heldBackIn,
	movedOn,
	moveWaits,
} from "./held-back.ts";
import { afterJobWait, freshJobWait } from "./job-wait.ts";
import {
	afterRun,
	combine,
	freshMemory,
	type RunSummary,
	summarize,
} from "./keep-going.ts";
import { restoreAway, STATUS_KEY, saveAway, statusText } from "./lifecycle.ts";
import { machineVoice } from "./machine-word.ts";
import {
	awayNow,
	BACK_EVERYWHERE,
	BACK_HERE_ONLY,
	BACK_UNTYPED,
	backUnread,
	DEPARTURE_HINT,
	type ReturnHow,
	readsLikeDeparture,
	returnMessage,
	VOID_AWAY,
	VOID_UNTOLD,
	voidUnread,
} from "./messages.ts";
import {
	EVERY_NOTICE,
	type NoticeKind,
	raiseNotice,
	signed,
	withdrawNotices,
} from "./notices.ts";
import {
	blockedNotice,
	freshReach,
	heldAsk,
	heldNotice,
	heldWant,
	stopNotice,
} from "./reach.ts";
import { wakersOf } from "./wakers.ts";

/**
 * How long an ending session waits on the desktop to take its notices
 * back: well inside the 3 s a mycelium holder gives pi before killing
 * it, since 8 of 10 held sessions outlived that in the 14 November
 * reboot while the notification daemon was stopping too.
 */
const SHUTDOWN_WITHDRAW_MS = 1_000;

/** Custom message types away mode speaks in. */
const RETURN_MESSAGE = "away-return";
const HINT_MESSAGE = "away-hint";
const STOPPED_MESSAGE = "away-stopped";
/** The starts that open a session on its log, as a move's does. */
const OPENINGS: ReadonlySet<string> = new Set(["startup", "resume"]);
/** A send-back a move held back, sent on where the session opened next. */
const SENT_ON_MESSAGE = "away-sent-on";

const NOTHING_RUN: RunSummary = { lastText: "", toolCalls: 0, aborted: false };

/**
 * Whether pi says the run was aborted. Its settled event carries the
 * flag from pi 1.1; older versions do not, which is why the run's own
 * last message is read as well.
 */
function settledAborted(event: unknown): boolean {
	return (
		typeof event === "object" &&
		event !== null &&
		"aborted" in event &&
		event.aborted === true
	);
}

export default function awayWorkflow(pi: ExtensionAPI) {
	let latest: ExtensionContext | undefined;
	let restoring = false;
	let run = NOTHING_RUN;
	let pendingNudge: Job | undefined;
	// A send-back held back for a move, looking whether the move is off.
	let heldLook: ReturnType<typeof setInterval> | undefined;
	let stopWatching: () => void = () => {};
	const memory = freshMemory();
	const reached = freshReach();
	const carrying = freshCarryOn();
	// What this session waits on the person for, said on the bus for the
	// mesh to show in its presence: calls held, a run ended blocked, a run
	// ended asking. The same ones across a reload, which comes just when
	// a session rests on one of these.
	const wanting = ownWants("away-workflow");
	let quiet: ReturnType<typeof setTimeout> | undefined;
	let pendingCarry: Job | undefined;
	const jobWait = freshJobWait();
	let pendingJobWait: Job | undefined;

	/** Stop waiting out a quiet stretch: something answered it. */
	const stopWaiting = () => {
		if (quiet) clearTimeout(quiet);
		quiet = undefined;
	};

	/**
	 * Put a notice in front of the person, from an interactive session
	 * only: a subagent's needs reach them through the session that ran it.
	 * Never waited on, so a slow desktop holds nothing up. It replaces
	 * this session's notice of the same kind, and is taken back once it
	 * no longer applies. It names this session's own address, so the
	 * launcher can lead from it to this session.
	 */
	const reach = (kind: NoticeKind, notice: Notice | undefined) => {
		if (!notice || !latest?.hasUI) return;
		void raiseNotice(
			kind,
			signed(notice, latest.sessionManager.getSessionId()),
		);
	};

	/**
	 * Reach the person about something also said as a want, only when
	 * nothing shows them the want: where presence does, the launcher's
	 * notice for it is the one they get.
	 */
	const reachUnlessWanted = (kind: NoticeKind, notice: Notice | undefined) => {
		if (!wantsShown()) reach(kind, notice);
	};

	/** The name a notice gives this session: its document, else its folder. */
	const where = (): string =>
		planProgress()?.document ?? (basename(latest?.cwd ?? "") || "pi");

	const showStatus = (ctx: ExtensionContext | undefined) => {
		if (!ctx?.hasUI) return;
		ctx.ui.setStatus(STATUS_KEY, statusText(snapshot(), ctx.ui.theme));
	};

	/** Say what the absence holds for the person, or that it is over. */
	const sayHeld = (now: ReturnType<typeof snapshot>) => {
		if (now.since === undefined) {
			wanting.settle("approval");
			wanting.settle("blocked");
			// Over with the absence: what it held and how it ended.
			void withdrawNotices(["held", "blocked", "resting"]);
			return;
		}
		const said = heldWant(now.held);
		if (said) wanting.say("approval", said, undefined, heldAsk(now.held));
		else void withdrawNotices(["held"]);
	};

	const disposeListener = onAwayChange((now) => {
		if (restoring) return;
		saveAway(pi, now);
		showStatus(latest);
		sayHeld(now);
		if (now.since !== undefined) {
			// Keep-going speaks for an absence; one voice is enough.
			stopWaiting();
			reachUnlessWanted(
				"held",
				heldNotice(where(), now.since, now.held.length, reached),
			);
		}
	});

	/**
	 * Say something to the model with the person's next message, or
	 * alongside the run under way when there is one, so it is read now
	 * rather than a turn late.
	 */
	const sayWithTurn = (
		ctx: ExtensionContext,
		customType: string,
		content: string,
	) => {
		pi.sendMessage(
			{ customType, content, display: true },
			{ deliverAs: ctx.isIdle() ? "nextTurn" : "steer" },
		);
	};

	/** The person is here: end the absence and say what waited, and how. */
	const endAway = (ctx: ExtensionContext, how: ReturnHow = "everywhere") => {
		// A nudge not yet said would tell the model they are still away.
		pendingNudge?.withdraw();
		pendingNudge = undefined;
		const back = comeBack();
		if (!back) return;
		const text = returnMessage(back, how);
		if (text) sayWithTurn(ctx, RETURN_MESSAGE, text);
	};

	const { publishAway, backHere, backEverywhere, follow } =
		machineVoice(endAway);

	/**
	 * What the model hears for passing on that the person is back: only
	 * a session they typed in since they left may say so for them.
	 */
	const sayBack = (ctx: ExtensionContext): string => {
		// An unreadable word may hold an absence begun after any line typed
		// here, and saying they are back would write over it.
		if (machineWordUnreadable()) return backUnread(machineAwayPath());
		const absence =
			readMachineWord()?.away?.since ?? snapshot().since ?? hereAloneFrom();
		if (absence !== undefined && !typedSince(absence)) return BACK_UNTYPED;
		return backEverywhere(ctx, "said they are back")
			? BACK_EVERYWHERE
			: BACK_HERE_ONLY;
	};

	/** A run settled while away: send it back to work, or let it rest. */
	const keepGoing = (finished: RunSummary) => {
		const since = snapshot().since;
		if (since === undefined) return;
		const progress = planProgress();
		const held = heldCalls().length;
		const ending = endingOf(finished.lastText);
		const wakers =
			ending === "blocked" || ending === "waiting"
				? wakersOf(
						pi.events,
						latest?.sessionManager.getSessionId(),
						held,
						restingLine(finished.lastText),
					)
				: undefined;
		const verdict = afterRun(
			finished,
			{
				since,
				...(snapshot().goal ? { goal: snapshot().goal } : {}),
				held,
				...(progress ? { progress } : {}),
				...(wakers ? { wakers } : {}),
			},
			memory,
		);
		if (wakers?.length === 0) {
			const unwoken: Unwoken = {
				line: lastLine(finished.lastText) ?? "",
				sentBack: verdict.kind === "nudge",
			};
			pi.appendEntry(UNWOKEN_ENTRY, unwoken);
		}
		// A Waiting: line says nothing left needs the person, so a Blocked:
		// ask before it is taken back however the run goes on: sent back,
		// resting or past the nudging. Its notice may then come again.
		if (ending === "waiting") {
			wanting.settle("blocked");
			void withdrawNotices(["blocked"]);
			reached.blockedSaid.clear();
		}
		if (verdict.kind === "rest" && verdict.why === "blocked") {
			wanting.say(
				"blocked",
				blockedLine(finished.lastText) ?? "Blocked",
				undefined,
				finished.lastText,
			);
			reachUnlessWanted(
				"blocked",
				blockedNotice(where(), since, finished.lastText, reached),
			);
			return;
		}
		if (verdict.kind === "stop") {
			reach("resting", stopNotice(where(), since, verdict.note, reached));
			pi.sendMessage(
				{ customType: STOPPED_MESSAGE, content: verdict.note, display: true },
				{ triggerTurn: false },
			);
			return;
		}
		if (verdict.kind !== "nudge") return;
		const session = latest?.sessionManager.getSessionId();
		if (session !== undefined && moveWaits(session)) {
			holdBack(session, verdict.text);
			return;
		}
		sendBack(verdict.text);
	};

	/** Send the run back to work with `text`, as its next turn. */
	const sendBack = (text: string) => {
		const job = startJob("away", "keep working while the user is away");
		if (!job) return;
		pendingNudge = job;
		job.onDelivered(() => {
			if (pendingNudge === job) pendingNudge = undefined;
		});
		job.finish({ summary: text });
	};

	/**
	 * A session opening on a log whose last word is a send-back held back
	 * for a move, while the person is still away: send it on now. Said as
	 * a message rather than through a job, since the job host may not be
	 * up yet as the session starts.
	 */
	const sendOnHeldBack = (ctx: ExtensionContext) => {
		if (!isAway()) return;
		let text: string | undefined;
		try {
			text = heldBackIn(ctx.sessionManager.getBranch());
		} catch {
			// No history to read: nothing was held back in it.
			return;
		}
		if (text === undefined) return;
		pi.sendMessage(
			{ customType: SENT_ON_MESSAGE, content: text, display: true },
			{ triggerTurn: true },
		);
	};

	const stopHeldLook = () => {
		if (heldLook !== undefined) clearInterval(heldLook);
		heldLook = undefined;
	};

	/**
	 * A move waits for this session: write the send-back into its log
	 * rather than start a run, so the move finds it free, and whichever pi
	 * opens it next sends it on (held-back.ts). A move called off instead
	 * leaves the session here, which sends it on itself.
	 */
	const holdBack = (session: string, text: string) => {
		const held: HeldBack = { text };
		pi.appendEntry(HELD_BACK_ENTRY, held);
		stopHeldLook();
		heldLook = setInterval(() => {
			if (movedOn(session)) {
				stopHeldLook();
				return;
			}
			if (moveWaits(session)) return;
			stopHeldLook();
			if (latest?.sessionManager.getSessionId() === session && isAway())
				sendBack(text);
		}, HELD_LOOK_MS);
		heldLook.unref?.();
	};

	/**
	 * A job whose summary will start the next turn once it is finished,
	 * or nothing, said, when no job host is loaded.
	 */
	const startJob = (kind: string, label: string): Job | undefined => {
		const host = findJobHost(pi.events);
		if (!host) {
			latest?.ui.notify(
				"Away mode cannot send the run back to work: job-workflow is not loaded.",
				"warning",
			);
			return undefined;
		}
		return host.start({ kind, label });
	};

	/**
	 * The quiet stretch after a run ran out with nobody answering: carry
	 * on with the plan, reaching the person if the run asked them
	 * something. Rechecked now, since the stretch is long.
	 */
	const carryOn = (finished: RunSummary) => {
		quiet = undefined;
		if (isAway() || !latest) return;
		try {
			if (!latest.isIdle()) return;
		} catch {
			// A context a reload replaced; its successor waits for itself.
			return;
		}
		const progress = planProgress();
		if (!progress || progress.total - progress.done <= 0) return;
		const asked = endsAsking(finished.lastText);
		if (asked) {
			reachUnlessWanted(
				"asked",
				askedNotice(where(), finished.lastText, carrying),
			);
		}
		const job = startJob(
			"carry-on",
			"carry on with the plan while nobody answers",
		);
		if (!job) return;
		carrying.carried += 1;
		pendingCarry = job;
		job.onDelivered(() => {
			if (pendingCarry === job) pendingCarry = undefined;
		});
		job.finish({ summary: carryOnText(progress, asked) });
	};

	/**
	 * A run that ended only naming a job still running is sent back to say
	 * where things stand, and answers nothing; any other goes on to be
	 * judged, counting the bare run it answers. Only where somebody reads
	 * the session: a subagent's last word goes to the session that ran it.
	 * Never while a move waits for the session, which a run would hold up,
	 * and that run answers any send-back before it. `PI_JOB_WAIT=off`
	 * turns it off.
	 */
	const answerJobWait = (
		ctx: ExtensionContext,
		finished: RunSummary,
	): RunSummary | undefined => {
		if (!ctx.hasUI && !hosted()) return finished;
		if (sessionEnv(ctx).get("PI_JOB_WAIT") === "off") return finished;
		if (moveWaits(ctx.sessionManager.getSessionId())) {
			Object.assign(jobWait, freshJobWait());
			return finished;
		}
		const running = findJobHost(pi.events)?.running?.() ?? [];
		const verdict = afterJobWait(finished, running, jobWait, isAway());
		if (verdict.kind === "go-on") return verdict.run;
		const job = startJob("job-wait", "say where things stand while jobs run");
		if (!job) return finished;
		pendingJobWait = job;
		job.onDelivered(() => {
			if (pendingJobWait === job) pendingJobWait = undefined;
		});
		job.finish({ summary: verdict.text });
		return undefined;
	};

	/** A run settled with the person here: wait for them, then carry on. */
	const waitForAnswer = (ctx: ExtensionContext, finished: RunSummary) => {
		stopWaiting();
		if (
			(!ctx.hasUI && !hosted()) ||
			sessionEnv(ctx).get("PI_CARRY_ON") === "off"
		)
			return;
		if (!shouldWait(finished, planProgress(), carrying)) return;
		const session = sessionKeyOf(ctx);
		quiet = setTimeout(
			() => withSession(session, () => carryOn(finished)),
			QUIET_MS,
		);
		quiet.unref?.();
	};

	pi.on("session_start", async (event, ctx) => {
		// A log this process rolled away from is the live session's no
		// longer, so its copy neither follows the absence nor writes it.
		if (sessionLeft(ctx.sessionManager.getSessionId())) {
			disposeListener();
			return;
		}
		latest = ctx;
		restoring = true;
		try {
			restoreAway(ctx);
		} finally {
			restoring = false;
		}
		if (ctx.hasUI || hosted()) {
			sessionWants().bind(pi.events);
			sayHeld(snapshot());
			follow(ctx, readMachineWord());
			// Only a session opened on the log takes it up, as a move's jobs
			// are (job-workflow); a reload's copy keeps the session's own look.
			if (OPENINGS.has(event.reason)) sendOnHeldBack(ctx);
			stopWatching();
			const session = sessionKeyOf(ctx);
			stopWatching = watchMachineWord((word) =>
				withSession(session, () => {
					if (!latest) return;
					try {
						follow(latest, word);
					} catch {
						// A context a reload replaced throws; the live copy's own
						// watch follows the same word.
					}
				}),
			);
		}
		showStatus(ctx);
	});

	pi.on("session_shutdown", async (event) => {
		// A reload's new copy takes over what is up; any other end leaves
		// nothing for the person to act on here.
		if (event.reason !== "reload") {
			await withdrawNotices(EVERY_NOTICE, {}, SHUTDOWN_WITHDRAW_MS);
		}
		sessionWants().unbind(pi.events);
		stopWaiting();
		stopHeldLook();
		stopWatching();
		stopWatching = () => {};
		disposeListener();
		pendingNudge?.withdraw();
		pendingNudge = undefined;
		pendingCarry?.withdraw();
		pendingCarry = undefined;
		pendingJobWait?.withdraw();
		pendingJobWait = undefined;
		latest = undefined;
	});

	// A message the person submits is the surest sign they are back.
	// Commands never reach here: pi runs them before input handlers,
	// which is why `/away` handles its own ending.
	pi.on("input", async (event, ctx) => {
		latest = ctx;
		if (event.source !== "interactive") return;
		// The person answered: nothing carries on in their place, and
		// nothing waits on them any more.
		stopWaiting();
		wanting.settle("question");
		wanting.settle("blocked");
		void withdrawNotices(EVERY_NOTICE);
		pendingCarry?.withdraw();
		pendingCarry = undefined;
		Object.assign(carrying, freshCarryOn());
		// A send-back taken back is answered by nothing, so their run is
		// judged afresh; one already said is still answered by the run that
		// reads it, whatever they typed into it.
		if (pendingJobWait?.withdraw()) Object.assign(jobWait, freshJobWait());
		pendingJobWait = undefined;
		sawTyping();
		if (isAway()) backHere(ctx, "typed here");
		if (readsLikeDeparture(event.text)) {
			sayWithTurn(ctx, HINT_MESSAGE, DEPARTURE_HINT);
		}
	});

	// A run can end more than once before it settles (a retry, a queued
	// follow-up), so what it did is gathered until it does.
	// Any run starting, the person's or one a message woke, answers the
	// quiet stretch; its own settling decides whether to wait again.
	// A run starting is a session no longer resting, so its notice goes.
	pi.on("agent_start", async () => {
		stopWaiting();
		void withdrawNotices(["resting"]);
	});

	pi.on("agent_end", async (event) => {
		run = combine(run, summarize(event.messages));
	});

	pi.on("agent_settled", async (event, ctx) => {
		latest = ctx;
		const ran = run;
		run = NOTHING_RUN;
		const fromOutside = takeStoppedFromOutside();
		// A stopped run answers no send-back: the next bare wait starts afresh.
		if (settledAborted(event) || ran.aborted)
			Object.assign(jobWait, freshJobWait());
		if (!isAway()) {
			if (settledAborted(event)) return;
			const finished = answerJobWait(ctx, ran);
			if (!finished) return;
			const asked = lastLine(finished.lastText);
			if ((ctx.hasUI || hosted()) && asked && endsAsking(asked)) {
				// Its line is the last of the reply; the launcher shows the whole.
				wanting.say("question", asked, undefined, finished.lastText);
			}
			waitForAnswer(ctx, finished);
			return;
		}
		if (settledAborted(event) || ran.aborted) {
			// A steer stopped it, not the person: they are still away, and
			// the run stays stopped, as the steer asked.
			if (fromOutside) return;
			// Escape is the person, here, saying stop.
			backHere(ctx, "stopped the run");
			return;
		}
		const finished = answerJobWait(ctx, ran);
		if (finished) keepGoing(finished);
	});

	pi.registerCommand("away", {
		description:
			"Away mode: hold blocking approvals, take ask's recommendations and keep the run going until it says Done, Blocked or Waiting. Run again, or /away off, to end it everywhere; typing ends it in that session alone.",
		handler: async (args, ctx) => {
			latest = ctx;
			const off = args.trim() === "off";
			// A bare /away in the void over a word it can't read would write
			// a fresh absence over it, sending back every session that is back.
			if (isTheVoid(ctx.cwd) && args.trim() === "" && machineWordUnreadable()) {
				ctx.ui.notify(voidUnread(machineAwayPath()), "warning");
				return;
			}
			// The void is never away itself, so there it is the machine's word
			// that a bare /away ends; one with a goal says the goal afresh.
			const on = isTheVoid(ctx.cwd)
				? args.trim() === "" && readMachineWord()?.away !== undefined
				: isAway();
			if (off || on) {
				const told = backEverywhere(ctx, off ? "ran /away off" : "ran /away");
				ctx.ui.notify(
					told
						? "Away mode ended everywhere. Welcome back."
						: "Away mode ended here; the others couldn't be told.",
					"info",
				);
				return;
			}
			const goal = args.trim() || undefined;
			// The void stays at hand; the rest of the machine goes.
			if (isTheVoid(ctx.cwd)) {
				ctx.ui.notify(
					publishAway(ctx, goal)
						? "Away mode on everywhere but here: this session stays at hand."
						: "Away mode couldn't be told to the others.",
					"info",
				);
				return;
			}
			goAway(goal);
			publishAway(ctx, goal);
			ctx.ui.notify(
				"Away mode on: approvals are held and the run keeps going.",
				"info",
			);
		},
	});

	pi.registerTool({
		name: "away",
		label: "Away",
		description:
			"Switch on away mode when the user says they are leaving or asks you to work unattended. Until they are back, blocking approvals are held instead of waiting on them (nothing is sent), ask takes your recommendation, and a run that does not end with a `Done:`, `Blocked:` or `Waiting:` line is sent back to work. It covers interactive pi sessions and hosted conversations on the machine, so call it once. A line the user types ends it in that session alone; when they say they are back, call it with back set to end it everywhere.",
		promptSnippet:
			"Switch on away mode when the user says they are leaving now or wants unattended work.",
		promptGuidelines: [
			"Call away when the user says, of themselves and now, that they are leaving, going to sleep or want you to work unattended; pass their goal in their words. Not when a pasted or quoted text mentions being away.",
			"While away, a held call is not a blocker: carry on with other work, and do not look for another way round the gate.",
			"While away, end a run only with a last line starting `Done:` (goal met), `Blocked:` (everything left needs the user) or `Waiting:` (everything left waits on a named peer, job or time, and nothing on the user).",
			"Call away with back set only when the user says, of themselves and now, that they are back at the machine; a line they type ends away in its own session alone.",
		],
		parameters: Type.Object({
			goal: Type.Optional(
				Type.String({
					description:
						"What the user asked to have done while they are away, in their words, e.g. 'work through the remaining subquests'.",
				}),
			),
			back: Type.Optional(
				Type.Boolean({
					description:
						"true when the user says they are back: away mode ends on every session, and goal is left out.",
				}),
			),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			latest = ctx;
			if (params.back === true) {
				return {
					content: [{ type: "text", text: sayBack(ctx) }],
					details: { started: false },
				};
			}
			if (isTheVoid(ctx.cwd)) {
				const told = publishAway(ctx, params.goal);
				return {
					content: [{ type: "text", text: told ? VOID_AWAY : VOID_UNTOLD }],
					details: { started: false },
				};
			}
			const started = goAway(params.goal);
			publishAway(ctx, params.goal);
			return {
				content: [
					{
						type: "text",
						text: awayNow(params.goal ?? snapshot().goal, !started),
					},
				],
				details: { started },
			};
		},
		renderCall(args, theme, context) {
			const goal = typeof args.goal === "string" ? args.goal : undefined;
			return renderToolCall(
				{ tool: "away", subject: goal },
				theme,
				asText(context?.lastComponent),
			);
		},
		renderResult(result, _options, theme, context) {
			return drawInto(
				context?.lastComponent,
				theme.fg("warning", firstText(result).split("\n")[0] ?? ""),
			);
		},
	});
}

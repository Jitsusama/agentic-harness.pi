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
 * everywhere. Their words from the launcher count as typed for that,
 * though they end nothing by themselves. Their message goes through at
 * once, with a note listing what was held and decided. Nothing held is
 * approved by coming back; a call still wanted is made again and asks
 * in its own panel. A room's session follows the mark the person's own
 * machine keeps of whether they are there, and nothing of the room's.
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
 * that off. What a reply needs them for is listed whether they are
 * away or not (`here.ts`).
 *
 * Whether or not the person is away, a run that ends only naming a
 * background job still running, such as "waiting on j27", is sent back
 * once to say where things stand (`job-wait.ts`). It speaks for that
 * run alone; keep-going and carrying on judge the run that answers.
 *
 * Long because its events, the `/away` command and the `away` tool are
 * one closure sharing the session's context, its run so far and the nudge it holds
 * back; the work each does lives in the modules beside it.
 */

import { basename } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	hosted,
	sessionEnv,
	sessionKeyOf,
	withSession,
} from "../../lib/core/session/index.ts";
import {
	askHomeMark,
	watchHomeMark,
} from "../../lib/internal/away/home-mark.ts";
import {
	isTheVoid,
	machineAwayPath,
	machineWordUnreadable,
	markAsWordStands,
	readMachineWord,
	watchMachineWord,
} from "../../lib/internal/away/machine.ts";
import type { Notice } from "../../lib/internal/away/notify.ts";
import { onRoom } from "../../lib/internal/away/room.ts";
import {
	calledAway,
	comeBack,
	goAway,
	heldCalls,
	hereAloneFrom,
	isAway,
	onAwayChange,
	planProgress,
	runBegan,
	sawTyping,
	snapshot,
	takeStoppedFromOutside,
	typedSince,
} from "../../lib/internal/away/state.ts";
import { PERSON_TALKED, talkedAt } from "../../lib/internal/priority/typed.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { isPersonsOwnText } from "../../lib/internal/session/driven.ts";
import { endingOf, restingLine } from "../../lib/internal/session/ending.ts";
import {
	readKept,
	readTaken,
	writeKept,
} from "../../lib/internal/session/kept-wants.ts";
import { sessionLeft } from "../../lib/internal/session/left.ts";
import { sayPersonWord } from "../../lib/internal/session/person-word.ts";
import { ROLLOVER_CARRY } from "../../lib/internal/session/rollover.ts";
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
import { meansPresence } from "../../lib/ui/terminal-reports.ts";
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
	TAKEN_BACK_ENTRY,
	type TakenBack,
	takeBackOnNothingLeft,
} from "./carry-on.ts";
import {
	HELD_BACK_ENTRY,
	HELD_LOOK_MS,
	type HeldBack,
	heldBackIn,
	movedOn,
	moveWaits,
} from "./held-back.ts";
import { hereWants } from "./here.ts";
import { afterJobWait, freshJobWait } from "./job-wait.ts";
import {
	afterRun,
	combine,
	freshMemory,
	type RunSummary,
	settledAborted,
	summarize,
} from "./keep-going.ts";
import {
	ASKED_AGAIN_ENTRY,
	carriedKept,
	keptWants,
	WANTS_CARRY,
} from "./kept-wants.ts";
import { restoreAway, STATUS_KEY, saveAway, statusText } from "./lifecycle.ts";
import { GOAL_LET_GO_ENTRY, machineVoice } from "./machine-word.ts";
import {
	awayNow,
	BACK_AS_HOME,
	BACK_EVERYWHERE,
	BACK_HERE_ONLY,
	BACK_SEAT_ALONE,
	BACK_SEAT_NOT_AWAY,
	BACK_THIS_SEAT,
	BACK_UNTYPED,
	backUnread,
	backUntypedOnRoom,
	DEPARTURE_HINT,
	type ReturnHow,
	readsLikeDeparture,
	returnMessage,
	VOID_AWAY,
	VOID_UNTOLD,
	voidUnread,
} from "./messages.ts";
import { learnsNoPerson } from "./no-person.ts";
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
import { takeBackAsked, takeBackSubject } from "./take-back.ts";
import { tellOfAway } from "./told.ts";
import { AWAY_COMMAND_DESCRIPTION, AWAY_TOOL } from "./tool-words.ts";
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

export default function awayWorkflow(pi: ExtensionAPI) {
	learnsNoPerson(pi);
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
	// Whether they are away, kept said to the model through every way
	// it can change, a compaction among them.
	tellOfAway(pi);
	// What this session waits on the person for, said on the bus for the
	// mesh to show in its presence: calls held, a run ended blocked, a run
	// ended asking. The same ones across a reload, which comes just when
	// a session rests on one of these, and its question and `Blocked:`
	// kept on disk for the start after a park (kept-wants.ts).
	const wanting = keptWants(ownWants("away-workflow"), {
		// Only a session someone can read says a want at all.
		session: () =>
			latest && (latest.hasUI || hosted())
				? latest.sessionManager.getSessionId()
				: undefined,
		load: (session) =>
			readKept(session) ??
			(latest ? carriedKept(latest.sessionManager.getBranch()) : []),
		taken: readTaken,
		save: (session, wants, taken) =>
			writeKept(session, wants, undefined, taken),
		// Said in the log, so a launcher that stayed quiet for an ask
		// can be explained afterwards.
		askedAgain: (again) => pi.appendEntry(ASKED_AGAIN_ENTRY, again),
	});
	// A roll's fresh log has another name, so what stands goes in its
	// record for the session that starts on it (kept-wants.ts).
	const unlistenCarry = pi.events.on(ROLLOVER_CARRY, (data) => {
		if (!isRecord(data) || !isRecord(data.carried)) return;
		const standing = wanting.all();
		if (standing.length > 0) data.carried[WANTS_CARRY] = standing;
	});
	const here = hereWants(wanting);
	// What a `Needs you: nothing` line took back, said in the log.
	const tookBack = (taken: TakenBack | undefined) => {
		if (taken !== undefined) pi.appendEntry(TAKEN_BACK_ENTRY, taken);
	};
	let unlistenKeys: (() => void) | undefined;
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
			// A `Blocked:` stands past the absence it was said in: the
			// session is blocked on them still, until they write to it or a
			// later reply ends otherwise (here.ts).
			wanting.settle("approval");
			// Over with the absence: what it held and how it ended.
			void withdrawNotices(["held", "blocked", "resting"]);
			return;
		}
		const said = heldWant(now.held);
		if (said) {
			// Said as held: it waits for them to be back and nobody can
			// answer it now, which a reader ringing for approvals must know.
			wanting.say("approval", said, undefined, heldAsk(now.held), true);
			return;
		}
		// None held, or the last taken back: nothing waits on them for it.
		wanting.settle("approval");
		void withdrawNotices(["held"]);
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

	const {
		publishAway,
		crosses,
		spoke,
		runStarted,
		backHere,
		typedHere,
		backEverywhere,
		start,
		follow,
		homeSays,
	} = machineVoice(
		endAway,
		(goal) => {
			try {
				pi.appendEntry(GOAL_LET_GO_ENTRY, {
					goal,
					at: new Date().toISOString(),
				});
			} catch {
				// A stale runtime has no log to write to.
			}
		},
		(ctx, word) => {
			sayPersonWord(pi.events, ctx.sessionManager.getSessionId(), word);
		},
	);

	/**
	 * What the model hears for passing on that the person is back: only
	 * a session they typed in since they left may say so for them.
	 */
	const sayBack = async (ctx: ExtensionContext): Promise<string> => {
		// A room keeps no word to read or write over: its seat is back alone.
		if (onRoom()) {
			const { since, unbidden } = snapshot();
			const absence = since ?? hereAloneFrom();
			const typed = () => absence === undefined || typedSince(absence);
			const backTyped = () => {
				const crossed = crosses(ctx);
				backEverywhere(ctx, "said they are back");
				return crossed ? BACK_THIS_SEAT : BACK_SEAT_ALONE;
			};
			if (typed()) return backTyped();
			if (since === undefined) return BACK_SEAT_NOT_AWAY;
			// An absence that is theirs, by their line or command, keeps
			// to a line they type: home's `here` says only that they never
			// said there that they left, which a leave said here outranks.
			if (unbidden !== true) return BACK_UNTYPED;
			// Nobody said this one, so their own machine speaks for them,
			// asked now: its `here` is older than the absence, so the
			// watch ended nothing by it, and a seat nobody types in had no
			// door back.
			const home = await askHomeMark();
			// The ask waited on the node: a line typed meanwhile is their
			// return, and an absence that moved is no longer the one asked of.
			if (typed()) return backTyped();
			const now = snapshot();
			if (now.since === undefined) return BACK_SEAT_NOT_AWAY;
			if (now.since !== since || now.unbidden !== true) return BACK_UNTYPED;
			if (home?.mark !== "here") {
				return backUntypedOnRoom(home ? "away" : home);
			}
			backEverywhere(ctx, "said they are back", "home");
			return BACK_AS_HOME;
		}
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
	const keepGoing = (finished: RunSummary, answers: boolean) => {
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
		tookBack(takeBackOnNothingLeft(finished.lastText, wanting, carrying));
		// The absence's end no longer takes a `Blocked:` back, so a run
		// that says nothing is left for them does, and its notice with
		// it. One that ends unmarked is no ending: it is sent back.
		if (ending === "done" || ending === "waiting") {
			wanting.settle("blocked");
			void withdrawNotices(["blocked"]);
			reached.blockedSaid.clear();
		}
		if (verdict.kind === "rest" && verdict.why === "blocked") {
			here.restedBlocked(finished.lastText, answers);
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
		job.finish({ summary: carryOnText(progress, asked || here.asksStill()) });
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
			start(ctx);
			// Only a session opened on the log takes it up, as a move's jobs
			// are (job-workflow); a reload's copy keeps the session's own look.
			if (OPENINGS.has(event.reason)) sendOnHeldBack(ctx);
			here.restore();
			unlistenKeys?.();
			stopWatching();
			const session = sessionKeyOf(ctx);
			unlistenKeys = ctx.ui.onTerminalInput?.((data) => {
				if (meansPresence(data)) here.present();
				return undefined;
			});
			// A context a reload replaced throws; the live copy's own watch
			// follows the same word.
			const agreeing = (agrees: (ctx: ExtensionContext) => void) =>
				withSession(session, () => {
					if (!latest) return;
					try {
						agrees(latest);
					} catch {
						// Left to the live copy.
					}
				});
			// A room's seat follows the person's own machine, by its node.
			stopWatching = onRoom()
				? watchHomeMark((mark) => agreeing((at) => homeSays(at, mark)))
				: watchMachineWord((word) => {
						// A session on a harness from before the mark writes the
						// word alone: this one carries it to the mark rooms follow.
						markAsWordStands();
						agreeing((at) => follow(at, word));
					});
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
		unlistenKeys?.();
		unlistenKeys = undefined;
		stopWaiting();
		stopHeldLook();
		stopWatching();
		stopWatching = () => {};
		disposeListener();
		unlistenTalk();
		unlistenCarry();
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
		// Words handed to its host as the launcher opens it are theirs,
		// though they end no absence: a room's brief comes the same way.
		if (event.source === "rpc" && isPersonsOwnText(event.text)) {
			here.wrote(Date.now());
		}
		if (event.source !== "interactive") return;
		// The person answered: nothing carries on in their place, and
		// nothing waits on them any more.
		stopWaiting();
		here.wrote(Date.now());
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
		typedHere(ctx, event.text);
		if (readsLikeDeparture(event.text)) {
			sayWithTurn(ctx, HINT_MESSAGE, DEPARTURE_HINT);
		}
	});

	// The person's own words from the launcher arrive as an extension's
	// message, not typed input, so the mesh says them on the bus; they are
	// a line typed here, which lets the model pass on that they are back.
	// On 1 December Joel's "i'm back", said to the void from the launcher,
	// was refused as untyped, though his leaving said the same way took.
	// Like a typed line in the void, they end no absence by themselves.
	// They count from when they were written, not taken: a session parked
	// or restarting takes words written before the person left. They
	// answer what the session asked, as a typed line does.
	const unlistenTalk = pi.events.on(PERSON_TALKED, (said) => {
		const at = talkedAt(said);
		if (!(latest && at)) return;
		withSession(sessionKeyOf(latest), () => {
			sawTyping(at);
			spoke();
			// Only what their words answered: a notice for a want that
			// first stood after they were written stays with it.
			const ended = here.wrote(at.getTime());
			void withdrawNotices(
				ended.map((kind) => (kind === "question" ? "asked" : "blocked")),
			);
		});
	});

	// A run can end more than once before it settles (a retry, a queued
	// follow-up), so what it did is gathered until it does.
	// Any run starting, the person's or one a message woke, answers the
	// quiet stretch; its own settling decides whether to wait again.
	// A run starting is a session no longer resting, so its notice goes.
	pi.on("agent_start", async () => {
		runBegan();
		runStarted();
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
			if (settledAborted(event)) {
				here.passed();
				return;
			}
			const finished = answerJobWait(ctx, ran);
			if (!finished) return;
			tookBack(takeBackOnNothingLeft(finished.lastText, wanting, carrying));
			if (ctx.hasUI || hosted()) here.settled(ctx, finished.lastText);
			waitForAnswer(ctx, finished);
			return;
		}
		// Their absence judges this run, which answers any line of theirs:
		// words from the launcher, since a line typed here ended it.
		const answers = here.passed();
		if (settledAborted(event) || ran.aborted) {
			// A steer stopped it, not the person: they are still away, and
			// the run stays stopped, as the steer asked.
			if (fromOutside) return;
			// Escape is the person, here, saying stop.
			backHere(ctx, "stopped the run");
			return;
		}
		const finished = answerJobWait(ctx, ran);
		if (finished) keepGoing(finished, answers);
	});

	pi.registerCommand("away", {
		description: AWAY_COMMAND_DESCRIPTION,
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
				const home = crosses(ctx, true)
					? "Away mode ended in this session; your own machine is told, which the others follow."
					: "Away mode ended in this session; it moves no other.";
				const told = backEverywhere(
					ctx,
					off ? "ran /away off" : "ran /away",
					undefined,
					true,
				);
				const untold = onRoom()
					? home
					: "Away mode ended here; the others couldn't be told.";
				ctx.ui.notify(
					told ? "Away mode ended everywhere. Welcome back." : untold,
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
			const at = new Date();
			goAway(goal, at, true);
			publishAway(ctx, goal, true, at);
			ctx.ui.notify(
				"Away mode on: approvals are held and the run keeps going.",
				"info",
			);
		},
	});

	pi.registerTool({
		name: "away",
		label: "Away",
		...AWAY_TOOL,
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			latest = ctx;
			const said = (text: string, started = false) => ({
				content: [{ type: "text" as const, text }],
				details: { started },
			});
			const tookBack = takeBackAsked(params);
			if (tookBack !== undefined) return said(tookBack);
			if (params.back === true) return said(await sayBack(ctx));
			if (isTheVoid(ctx.cwd)) {
				return said(publishAway(ctx, params.goal) ? VOID_AWAY : VOID_UNTOLD);
			}
			const at = new Date();
			const started = goAway(params.goal, at, true);
			calledAway(started);
			const crossed = crosses(ctx);
			publishAway(ctx, params.goal, false, at);
			return said(
				awayNow(params.goal ?? snapshot().goal, !started, onRoom(), crossed),
				started,
			);
		},
		renderCall(args, theme, context) {
			const goal = typeof args.goal === "string" ? args.goal : undefined;
			const subject = takeBackSubject(args.withdraw) ?? goal;
			return renderToolCall(
				{ tool: "away", subject },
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

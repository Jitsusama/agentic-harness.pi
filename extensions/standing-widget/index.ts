/**
 * Standing Widget Extension
 *
 * Pins a session's standing above its input: what last landed, what it
 * does now and what it waits on, each with the time it was said. Joel
 * asked a session "where are we at?" for the twentieth time in a
 * fortnight on 1 December, at its window; a standing kept as the last
 * thing a turn printed was scrolled away by the next mesh note or short
 * turn, three times for that one cause. A row in the dock above the
 * input is where nothing scrolls it.
 *
 * The session sets it with the `standing` tool, each call saying only
 * the lines that changed. Each change is kept as an entry on the session,
 * so a park, a rejoin or a reload, each of which starts the session
 * again, shows the latest again. A session that never set it shows
 * nothing. A fleet's subagent is never given the tool: nobody watches
 * its screen, and its standing is its parent's to say.
 *
 * Two notes are said to the model (`told.ts`). A line the person says
 * after a stretch nobody attended, an hour since their last or ten
 * minutes with work run unattended, has a note placed behind it that
 * asks for the standing once the line is answered. A session that
 * merged a change and went a turn on with the Landed line naming
 * nothing of it is told which change and when.
 *
 * And a Now line the session's own work has passed (`passed.ts`), by
 * thirty turns that worked twenty minutes, is told to it once, in the
 * run under way, while the strip says how many turns ago it was said.
 *
 * A session on a quest that proposed changes has the Landed row say by
 * itself how many of them are on trunk, of how many, and when the last
 * one landed (`count.ts`), read on a clock so the row moves in a window
 * whose session takes no turn; what the session said stays beside it.
 *
 * On a cloud room only the hour counts. Its sessions once went away
 * as they started, since nobody sits at its screen, and one from then
 * may be away still; with that counted, every line ten minutes after
 * their last was told wherever a job's report or a mesh note had
 * started a run between (council 000011, F40). A room's session now
 * follows the mark the person's own machine keeps, and whether its
 * "away" should count here again is not yet settled.
 */

import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted, sessionSlot } from "../../lib/core/session/index.ts";
import { onRoom } from "../../lib/internal/away/room.ts";
import { isAway, onAwayChange } from "../../lib/internal/away/state.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { PERSON_TALKED, talkedAt } from "../../lib/internal/priority/typed.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	type StartWords,
	startWords,
	takeStartWords,
} from "../../lib/internal/session/first-prompt.ts";
import { type Landing, onLanded } from "../../lib/internal/session/landings.ts";
import {
	keepOwnLine,
	ownLineOf,
} from "../../lib/internal/session/own-lines.ts";
import {
	type Carry,
	ROLLOVER_CARRY,
} from "../../lib/internal/session/rollover.ts";
import {
	lineWords,
	saidBehind,
} from "../../lib/internal/session/said-behind.ts";
import { sayStrip } from "../../lib/internal/session/strip.ts";
import { onTurnEnd } from "../../lib/internal/session/turn-end.ts";
import { findJobHost, type Job } from "../../lib/jobs/host.ts";
import { loadedQuest } from "../../lib/mesh/address.ts";
import { isSubagent } from "../../lib/mesh/hand.ts";
import { type Docked, dock } from "../../lib/ui/dock.ts";
import { asText, drawInto, renderToolCall } from "../../lib/ui/tool-call.ts";
import { firstText } from "../../lib/ui/tool-result.ts";
import {
	COUNT_EVERY_MS,
	type Counted,
	type CountPlaces,
	counted,
	countFor,
	countPlaces,
} from "./count.ts";
import {
	ENDED_JOB,
	ENDED_LABEL,
	ENDED_MESSAGE,
	endedAs,
	endedBehind,
	endedNote,
	mergedIn,
	type RunWork,
	runAt,
	sentBackIn,
	tendedIn,
	wentOn,
	workedTurn,
} from "./ended.ts";
import {
	countedFrom,
	hasPassed,
	PASSED_MESSAGE,
	type Passed,
	passedNote,
	passedSaid,
	runBegan,
	turnEnded,
} from "./passed.ts";
import { registerPersonSaid } from "./person-said.ts";
import {
	oneLine,
	STANDING_ENTRY,
	type Standing,
	type StandingSaid,
	saysAnything,
	standingAfter,
	standingOf,
} from "./standing.ts";
import { BESIDE, personZone, stripRows, timeOf } from "./strip.ts";
import {
	carriedStretch,
	isMerge,
	isSaidLine,
	landedBehind,
	OWED_MESSAGE,
	owedNote,
	owesStanding,
	type Run,
	ranUnattended,
	STALE_MESSAGE,
	STANDING_CARRY,
	type Stretch,
	staleNote,
	stretchOf,
} from "./told.ts";
import { STANDING_TOOL } from "./tool-words.ts";

/** The id of the entry a `branch` ends at, where it has one. */
function leafOf(branch: readonly unknown[]): string | undefined {
	const leaf = branch[branch.length - 1];
	return isRecord(leaf) && typeof leaf.id === "string" ? leaf.id : undefined;
}

/** The dock's key for the strip. */
const KEY = "standing";

/**
 * How many turns end after a landing before the session is told the
 * Landed line is behind it: the turn that merged it, and one more of
 * the session's own to set the line in.
 */
const TOLD_AFTER_TURNS = 2;

export default function standingWidget(
	pi: ExtensionAPI,
	env: NodeJS.ProcessEnv = process.env,
	places: CountPlaces = countPlaces(),
) {
	// Council 000072, D: a subagent's tool would cost every one of its
	// requests the tool's words for a strip nobody sees.
	if (isSubagent(env)) return;
	let standing: Standing = {};
	let docked: Docked | undefined;
	/** The count of the quest's changes, as last read, where it has one. */
	let count: Counted | undefined;
	/** The clock the count is read again on, and which start set it. */
	let counting: ReturnType<typeof setInterval> | undefined;
	let started = 0;
	/** The person's zone, where this session's start named one. */
	let zone: string | undefined;
	/** Whether "away" says anything here of the person seeing the work. */
	const attended = !onRoom(env);
	/**
	 * What this pi's command line handed it that no line has been read
	 * as yet, and when each that was came, kept over a reload: a session
	 * started again finds its start's words in its log, and must neither
	 * take them for the person's last line nor wait for them again.
	 */
	const startsOf = (ctx: ExtensionContext) =>
		sessionSlot<{ left: StartWords; at: number[] }>(
			"agentic-harness.pi/standing-start-words",
			ctx,
			() => ({ left: startWords(), at: [] }),
		);
	/** Whether the person was away when last looked. */
	let away = isAway();
	/** What has gone by since the person last said a line here. */
	let stretch: Stretch = { ranAway: false };
	/** The run under way, as far as who attended it. */
	let run: Run | undefined;
	/**
	 * Whether the run under way has answered anything yet: one that has
	 * not is only beginning, on the line that started it, so that line is
	 * not one read into work that went on unattended.
	 */
	let worked = false;
	/** When words from the launcher not yet read were written. */
	let written: number | undefined;
	/** The id of the entry the session's branch ends at now, once it has one. */
	let leafNow: () => string | undefined = () => undefined;
	/** The lines the person is owed the standing with, and the note behind each. */
	const owed = saidBehind(OWED_MESSAGE);
	/** The newest change merged that the session wasn't told of, and the turns ended since. */
	let behind: { landing: Landing; turns: number } | undefined;
	/**
	 * The session's own work since its Now line was said, or since the
	 * session started again; nothing while it has no Now line, which
	 * claims nothing for work to pass.
	 */
	let passed: Passed | undefined;
	/** Whether the session was told that work has passed its Now line. */
	let toldPassed = false;
	/**
	 * The run under way, as far as its end is held to the strip: kept
	 * from its start until it settles, through each time it ends.
	 */
	let work: RunWork | undefined;
	/** The send-back not yet gone out, to take back once the strip is set. */
	let back: Job | undefined;
	/** Whether the next run to begin is the one that reads a send-back. */
	let startsBack = false;

	/** The send-back's note is read: by the run under way, or the next. */
	const noteRead = () => {
		if (work === undefined) startsBack = true;
		else work = sentBackIn(work);
	};

	/**
	 * Send the run that just settled back to set its strip, with `note`:
	 * through a job, whose result starts the next turn, and where no job
	 * host is loaded beside the next run instead, which starts none. One
	 * still waiting to go out is enough.
	 */
	const sendBack = (note: string) => {
		if (back !== undefined) return;
		const host = pi.events ? findJobHost(pi.events) : undefined;
		if (!host) {
			pi.sendMessage(
				{ customType: ENDED_MESSAGE, content: note, display: true },
				{ deliverAs: "nextTurn" },
			);
			startsBack = true;
			return;
		}
		const job = host.start({ kind: ENDED_JOB, label: ENDED_LABEL });
		back = job;
		// A host tells these as the result is read, which is after the run
		// it starts has begun, and as a job is taken back, which no run
		// reads (council 000016).
		job.onDelivered(() => {
			if (back !== job) return;
			back = undefined;
			noteRead();
		});
		job.finish({ summary: note });
	};

	/** Take back a send-back still waiting to go out: nothing reads it. */
	const takeBack = () => {
		const job = back;
		back = undefined;
		job?.withdraw();
	};
	/** What the strip says of work past the Now line, once enough is. */
	const behindNow = () =>
		passed !== undefined && standing.now !== undefined && hasPassed(passed)
			? passedSaid(passed)
			: undefined;

	/**
	 * pi read a line of the person's, in a message made at `readAt`.
	 * Where a stretch nobody attended went before it, the note asking
	 * for the standing is recorded to stand behind it. Words from the
	 * launcher count from when they were written, never after now
	 * (`talkedAt`), since a session parked or restarting takes them long
	 * after, and never before the line that went ahead of them, which a
	 * typed line read first is. The run it is read into is judged as far
	 * as it has got, since one that worked on while they were away has
	 * not ended yet (council 000011, F42).
	 */
	const personSpoke = (readAt: number) => {
		const at = Math.max(written ?? readAt, stretch.lastLineAt ?? 0);
		written = undefined;
		if (run && worked && attended && ranUnattended(run, isAway())) {
			stretch = { ...stretch, ranAway: true };
		}
		if (owesStanding(stretch, at)) {
			const record = { at: readAt, says: owedNote(stretch, standing, at) };
			// Written before it is taken up, so a write that fails leaves a
			// line the session and its log both hold nothing behind.
			pi.appendEntry(OWED_MESSAGE, record);
			owed.read(record);
		}
		stretch = { lastLineAt: at, ranAway: false };
		if (run) run = { ...run, theirs: true, left: false };
	};

	/**
	 * Show the standing as it now is, or take the strip down when it says
	 * nothing; whether a strip now shows, which a session with no terminal
	 * to draw on never has.
	 */
	const show = (ctx: ExtensionContext): boolean => {
		if (!saysAnything(standing) && count === undefined) {
			docked?.close();
			docked = undefined;
			return false;
		}
		if (docked && !docked.gone) {
			docked.refresh();
			return true;
		}
		docked = dock(
			ctx,
			KEY,
			{
				render: (width) =>
					stripRows(
						standing,
						width,
						ctx.ui.theme,
						new Date(),
						behindNow(),
						zone,
						count,
					),
			},
			{
				name: "standing",
				onGone: () => {
					docked = undefined;
				},
			},
		);
		return !docked.gone;
	};

	/** The standing the session's branch keeps, shown, and its notes placed again. */
	const restore = (ctx: ExtensionContext): readonly unknown[] => {
		const branch = ctx.sessionManager.getBranch();
		leafNow = () => leafOf(ctx.sessionManager.getBranch());
		standing = standingOf(branch) ?? {};
		// Said for the session's presence, which keeps none across a start.
		sayStrip(pi.events, ctx.sessionManager.getSessionId(), standing);
		// Counted from here: a log that rolled over keeps too few of the
		// session's answers to count from (council 000030).
		passed = standing.now ? countedFrom(Date.now()) : undefined;
		toldPassed = false;
		owed.restore(branch);
		show(ctx);
		return branch;
	};

	/**
	 * Read the quest's count again, and draw the strip where it changed.
	 * A read that fails throws before the count is touched, so it stands
	 * as it was for the next.
	 */
	const recount = async (ctx: ExtensionContext, start: number) => {
		const tally = await countFor(ctx.sessionManager.getSessionId(), places);
		// A session started again since reads its own.
		if (start !== started) return;
		const now = Date.now();
		const next = tally
			? counted(tally, now, (at) => timeOf(new Date(at), new Date(now), zone))
			: undefined;
		if (next?.words === count?.words && next?.at === count?.at) return;
		count = next;
		show(ctx);
	};

	pi.on("session_start", async (_event, ctx) => {
		docked = undefined;
		count = undefined;
		clearInterval(counting);
		started += 1;
		const start = started;
		const again = () => {
			recount(ctx, start).catch(() => {
				// Unreadable now: the count stands as it was until the next read.
			});
		};
		counting = setInterval(again, COUNT_EVERY_MS);
		counting.unref();
		run = undefined;
		written = undefined;
		away = isAway();
		// Read here, where a host's conversation reads its own environment.
		zone = personZone(env);
		stretch = stretchOf(
			restore(ctx),
			Date.now(),
			attended ? [] : startsOf(ctx).at,
		);
		again();
	});
	// A move in the session's tree leaves the branch the standing was
	// kept on, so the strip shows the new branch's (council 000072, A).
	// When the person last spoke is a fact of the clock and not of the
	// branch, so the stretch stays as it is (council 000009, F5).
	pi.on("session_tree", async (_event, ctx) => {
		restore(ctx);
	});

	/** This machine's name, as first read: one file a day for a session. */
	let machine: string | undefined;
	/** Whether the window was told that its lines aren't being kept. */
	let unkeptSaid = false;
	/**
	 * Write a line of the person's to the one record of what they asked
	 * for and where, as it is read: an account of it rebuilt from every
	 * session's log came late and by hand. A line that can't be written
	 * is dropped, never failing the prompt, and the window is told once,
	 * since a record that stopped hearing lines would otherwise be found
	 * out days later by what it lacked.
	 */
	const keepLine = (ctx: ExtensionContext, words: string, at: number) => {
		try {
			const session = ctx.sessionManager.getSessionId();
			machine ??= thisMachine(env);
			const why = keepOwnLine(
				stateDir("own-lines"),
				{
					at,
					session,
					quest: loadedQuest(
						session,
						join(stateDir("quest-workflow"), "sessions"),
					),
					machine,
					...ownLineOf(words),
				},
				zone,
			);
			if (why === undefined || unkeptSaid) return;
			unkeptSaid = true;
			ctx.ui.notify(
				`The record of the lines you say isn't being written (${why}), so what you say here is kept only in this session's log.`,
				"warning",
			);
		} catch {
			// The record is a convenience: the line is read all the same.
		}
	};

	// A line of the person's as pi reads it, typed at the window, sent by
	// a client or said from the launcher: the prompt a run starts with,
	// or a line read into a run. Words under the harness's header (a
	// reopen's, a spawn's brief), in a peer's frame or written for a
	// bare Resume are no line of theirs, though they come the same way,
	// and a line pi never reads is no line here. Nor, on a room, are
	// the words pi's command line gave it: a seat's starter types that
	// line there, never the person, so they are kept as a start's and
	// leave when the person last spoke where it was. pi submits each
	// once, so the same words read again are a line typed.
	pi.on("message_start", async (event, ctx) => {
		if (event.message.role === "assistant") worked = true;
		const words = lineWords(event.message);
		if (words === undefined || !isSaidLine(words)) return;
		const starts = !attended && takeStartWords(startsOf(ctx).left, words);
		if (starts) startsOf(ctx).at.push(event.message.timestamp);
		else personSpoke(event.message.timestamp);
		keepLine(ctx, words, event.message.timestamp);
	});
	// What each request sends: the person's line, then the note behind it.
	pi.on("context", (event) => {
		const messages = owed.beside(event.messages);
		return messages ? { messages } : undefined;
	});
	// The launcher says when its words were written just before the mesh
	// hands them to pi, which reads them as a line above.
	const unlistenTalk = pi.events?.on(PERSON_TALKED, (said) => {
		written = talkedAt(said)?.getTime();
	});
	// A rollover may drop every message as old as their last line, so
	// the fresh log is handed when that was (council 000011, F41), under
	// the leaf its record will name, so a later record that only copies
	// it is told apart (council 000013, F71).
	const unlistenCarry = pi.events?.on(ROLLOVER_CARRY, (data) => {
		const carry = data as Partial<Carry> | undefined;
		if (typeof carry?.carried !== "object" || carry.carried === null) return;
		try {
			const carried = carriedStretch(stretch, leafNow());
			if (carried !== undefined) carry.carried[STANDING_CARRY] = carried;
		} catch {
			// A session whose branch can't be read now carries nothing, and
			// its fresh log counts from the roll: the roll itself goes on.
		}
	});
	// The person going away while a run works, as "carry on, I'm off".
	const unlistenAway = onAwayChange(() => {
		const now = isAway();
		if (now && !away && run) run = { ...run, left: true };
		away = now;
	});
	pi.on("agent_start", async () => {
		run = { awayAtStart: isAway(), theirs: false, left: false };
		worked = false;
		// A run that ended and goes on, a retry or a queued follow-up, is
		// the same run until it settles.
		work = work === undefined ? runAt(Date.now()) : wentOn(work, Date.now());
		if (startsBack) work = sentBackIn(work);
		startsBack = false;
		// The wait before a run is no work of the session's.
		if (passed !== undefined) passed = runBegan(passed, Date.now());
		// A session begun with no entries, as a spawn's is, began now.
		if (stretch.ranSince === undefined) {
			stretch = { ...stretch, ranSince: Date.now() };
		}
	});
	pi.on("agent_end", async () => {
		// Words from the launcher this run never read are read, if ever,
		// long after: they count from then (council 000011, F62).
		written = undefined;
		if (run === undefined) return;
		const unattended = attended && ranUnattended(run, isAway());
		run = undefined;
		if (unattended) stretch = { ...stretch, ranAway: true };
	});

	// A change the session merged. A ticked plan item lands too: the
	// Landed line is for a merge, not for each item.
	const unlistenLanded = pi.events
		? onLanded(pi.events, (landing) => {
				if (!isMerge(landing)) return;
				behind = { landing, turns: 0 };
				if (work !== undefined) work = mergedIn(work);
			})
		: undefined;
	// Heard for each turn that ended, the merge's own first, as the next
	// one starts or as the run ends (turn-end.ts). A steer said as a
	// turn starts is read once that turn's calls are done, so the note
	// is read a turn after the count is reached; one said as a run ends
	// would wait unread, so there it is kept for the next run.
	onTurnEnd(pi, (turn, ctx) => {
		if (work !== undefined) {
			work = workedTurn(work, Date.now());
			// A run the person stopped, or one that failed, ended on their
			// word or a fault, not on its work.
			if (turn.endsRun === true) {
				work = endedAs(work, turn.outcome === "completed");
			}
		}
		const now = standing.now;
		if (passed !== undefined && now !== undefined) {
			passed = turnEnded(passed, Date.now());
			if (hasPassed(passed)) {
				// The strip counts on with each turn, told or not.
				show(ctx);
				if (!toldPassed) {
					toldPassed = true;
					pi.sendMessage(
						{
							customType: PASSED_MESSAGE,
							content: passedNote(now, passed, Date.now()),
							display: true,
						},
						{ deliverAs: turn.endsRun === true ? "nextTurn" : "steer" },
					);
				}
			}
		}
		if (behind === undefined) return;
		behind = { ...behind, turns: behind.turns + 1 };
		if (behind.turns < TOLD_AFTER_TURNS) return;
		const landing = landedBehind(standing, behind.landing);
		// Told once, or not at all where the line caught up by itself.
		behind = undefined;
		if (landing === undefined) return;
		pi.sendMessage(
			{
				customType: STALE_MESSAGE,
				content: staleNote(standing, landing, Date.now()),
				display: true,
			},
			{ deliverAs: turn.endsRun === true ? "nextTurn" : "steer" },
		);
	});
	// A run is judged once it settles, as away mode judges one: it can
	// end more than once before it does. Only where somebody reads the
	// session, since a send-back starts a run.
	pi.on("agent_settled", async (event, ctx) => {
		const settled = work;
		work = undefined;
		if (settled === undefined || event.aborted === true) return;
		if (!ctx.hasUI && !hosted()) return;
		if (!endedBehind(settled, passed?.kept)) return;
		sendBack(endedNote(settled, standing, Date.now()));
	});
	pi.on("session_shutdown", async () => {
		// A send-back left waiting would start a turn at the next open.
		takeBack();
		clearInterval(counting);
		started += 1;
		unlistenTalk?.();
		unlistenCarry?.();
		unlistenAway();
		unlistenLanded?.();
	});

	pi.registerTool({
		name: "standing",
		label: "Standing",
		...STANDING_TOOL,
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const said = Date.now();
			const before = standing.now?.text;
			standing = standingAfter(standing, saidIn(params), said);
			// A Now line said, the same words or new, has no work behind it,
			// and one cleared claims nothing. Words kept as they were after a
			// telling make the next one take twice the work.
			if (params.now !== undefined) {
				// A send-back still waiting to go out asks for what was just done.
				takeBack();
				const same = standing.now?.text === before;
				// Kept as it was after either telling: the note of work past
				// it, or a send-back's, read by this run.
				const told = toldPassed || work?.sentBack === true;
				const kept = same ? (passed?.kept ?? 0) + (told ? 1 : 0) : 0;
				if (work !== undefined) work = tendedIn(work);
				passed = standing.now ? countedFrom(said, kept) : undefined;
				toldPassed = false;
			}
			pi.appendEntry<Standing>(STANDING_ENTRY, standing);
			sayStrip(pi.events, ctx.sessionManager.getSessionId(), standing);
			const shown = show(ctx);
			return {
				content: [{ type: "text", text: answerFor(standing, shown, count) }],
				details: { standing },
			};
		},
		renderCall(args, theme, context) {
			return renderToolCall(
				{ tool: "standing", subject: subjectOf(args) },
				theme,
				asText(context?.lastComponent),
			);
		},
		renderResult(result, _options, theme, context) {
			return drawInto(
				context?.lastComponent,
				theme.fg("muted", firstText(result).split("\n")[0] ?? ""),
			);
		},
	});
	registerPersonSaid(pi);
}

/** What a call says of each line, from its arguments. */
function saidIn(params: StandingSaid): StandingSaid {
	return {
		...(params.landed === undefined ? {} : { landed: params.landed }),
		...(params.now === undefined ? {} : { now: params.now }),
		...(params.waitingOn === undefined ? {} : { waitingOn: params.waitingOn }),
	};
}

/**
 * The tool's answer: the strip as it now reads, that it is down, or that
 * it is kept but `shown` nowhere, as in a session with no terminal.
 * `count` is what the Landed row says by itself of the quest's changes,
 * which a session that said nothing still shows.
 */
function answerFor(
	standing: Standing,
	shown: boolean,
	count?: Counted,
): string {
	if (!saysAnything(standing)) {
		return count && shown
			? `The standing says nothing now, so the strip shows only its quest's count:\nLanded: ${count.words}`
			: "The standing says nothing now, so no strip shows.";
	}
	const landed = [count?.words, standing.landed?.text]
		.filter((one) => one !== undefined)
		.join(BESIDE);
	const said = [
		landed !== "" && `Landed: ${landed}`,
		standing.now && `Now: ${standing.now.text}`,
		standing.waitingOn && `Waiting on: ${standing.waitingOn.text}`,
	].filter((line): line is string => typeof line === "string");
	return shown
		? `The strip above the input now reads:\n${said.join("\n")}`
		: `The standing is kept, but this session has no terminal to show a strip on. It reads:\n${said.join("\n")}`;
}

/**
 * The call's row: the newest line it says, as the person reads it, held
 * to one row as the strip's lines are, since the transcript draws it to
 * the same terminal (council 000059, A).
 */
function subjectOf(args: unknown): string | undefined {
	if (typeof args !== "object" || args === null) return undefined;
	for (const part of ["now", "landed", "waitingOn"]) {
		const words: unknown = Reflect.get(args, part);
		if (typeof words !== "string") continue;
		const row = oneLine(words);
		if (row !== "") return row;
	}
	return undefined;
}

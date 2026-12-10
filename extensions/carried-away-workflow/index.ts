/**
 * Carried Away Workflow: a start on a session that was carried from
 * this machine, with nothing come back, opens no log here, so the log
 * never runs beside its copy on the machine the session went to.
 *
 * At each session start, the session is looked up in what its carries
 * left here (lib/internal/carry/went.ts): a few file times, and nothing
 * more for a session that never left. One that left is looked for in
 * the machine's node. Where it runs on another machine, arrived there
 * or is arriving, a pi its holder runs itself hands its window to the
 * carried join there (scripts/carried-join.ts) and ends as a park, so
 * the person lands in the session where it lives; any other pi says
 * where it is and how to join it, and ends with HELD_ELSEWHERE_EXIT.
 * Where a machine is only said to have held it, where its arrival said
 * it didn't come whole, or where no machine says it holds the session,
 * the pi says so and ends the same way, naming the variable that opens
 * the log here all the same. That variable opens it, saying what was
 * known of where the session is, and sets aside for good a carry whose
 * word that it failed was wrong, which nothing the session takes here
 * outweighs: he is asked once, told so, and the starts after open
 * without it. One that has run here since its carry opens as it always
 * did. So does one whose carry its node said failed before anything
 * started elsewhere (lib/internal/carry/carry-failed.ts), and that
 * start sets the failed carry's done file aside, so a later carry of
 * its quest doesn't push it again; where it can't be moved, the start
 * says so and why, on its screen or with none on standard error, and
 * under a host in its journal too, since that carry would.
 *
 * A start turned away is marked on the process
 * (lib/internal/session/turned-away.ts) until a later start of the
 * session is let in: it takes no prompt, a command typed with `!` is
 * refused before it runs, any run that starts on it is stopped, and
 * the mesh makes no peer of it, through a reload too. A session its
 * own carry marked is held to the same (mesh-workflow's carrying.ts),
 * and a start of it again, as a host opens a conversation closed
 * part-way through its carry, leaves the mark of a carry still under
 * way. Such a session, left open by a close that failed, is let in by
 * the carry that marked it once its node said that carry failed
 * (mesh-workflow's carrying.ts): a prompt here asks only whether the
 * mark stands, as a steer and a reload do, so none of them answers
 * differently from another.
 *
 * A host's conversation is closed by its host instead, with a carried
 * note left for the windows viewing it
 * (lib/internal/session/carried-note.ts). Where that close fails it
 * stays open and turned away, and says why at each prompt it swallows
 * that somebody gave it. What an extension sent comes to nothing
 * without a word: nobody typed it, a job's result is sent again every
 * half minute, and a person's talk from outside the window is answered
 * where it is taken (mesh-workflow's steerer).
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted } from "../../lib/core/session/host.ts";
import { endConversation } from "../../lib/core/session/owner.ts";
import {
	lookedIn,
	placedIn,
	UNRECORDED_LOOKED,
	UNRECORDED_TOLD,
	unrecordedOf,
	unrecordedSaid,
} from "../../lib/internal/carry/arrival-unrecorded.ts";
import { doubtSaid } from "../../lib/internal/carry/carry-failed.ts";
import { followedFor } from "../../lib/internal/carry/crossing.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import {
	byHand,
	dropFailedCarries,
	dropWrongCarries,
	leftUnsaid,
	letInHere,
	type Stood,
} from "../../lib/internal/carry/set-aside.ts";
import {
	type Away,
	carriedAway,
	OPEN_HERE_ENV,
	type Where,
	whereItWent,
} from "../../lib/internal/carry/went.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import {
	carriedNotePath,
	noteCarried,
	unnoteCarried,
} from "../../lib/internal/session/carried-note.ts";
import { goQuiet, tellHolder } from "../../lib/internal/session/hand-over.ts";
import { carriedJoinWords } from "../../lib/internal/session/host-holds.ts";
import { holderFiles, promptIn } from "../../lib/internal/session/park.ts";
import { askQuit } from "../../lib/internal/session/quit-asker.ts";
import { refuseStart } from "../../lib/internal/session/refuse-start.ts";
import {
	awayForNow,
	letIn,
	staysOpen,
	turnAway,
	turnedAway,
} from "../../lib/internal/session/turned-away.ts";
import { treesHeldByNow } from "../../lib/internal/work-records.ts";
import {
	type NodeSession,
	nodeSessionsAt,
	nodeSocket,
} from "../../lib/mesh/node.ts";
import { codesShown } from "../../lib/mesh/one-line.ts";

/** Who asks, as a quit or a host's close names it. */
const WHO = "carried-away";

/** Where a start looks, and its own process; the machine's unless a test sets them. */
export interface CarriedLooking {
	/** The folder every quest's scratch lies in. */
	readonly workspaces?: string;
	/** The folder the work tool's records of trees lie in. */
	readonly records?: string;
	/** How long a start waits on its look at those records, in milliseconds. */
	readonly lookMs?: number;
	/** This machine, as its carries name their handover. */
	readonly here?: string;
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly rows?: () => Promise<readonly NodeSession[] | undefined>;
	readonly now?: () => number;
	readonly env?: NodeJS.ProcessEnv;
	readonly pid?: number;
	/** The arguments pi was started with. */
	readonly args?: readonly string[];
	/** Go quiet on the terminal and end as a park; a test says otherwise. */
	readonly quiet?: () => void;
}

/** The extension, looking where `looking` says. */
export function carriedAwayWorkflow(looking: CarriedLooking = {}) {
	return (pi: ExtensionAPI) => {
		/** What the session's carries are asked of, for this pi's `ctx`. */
		const askedOf = (ctx: ExtensionContext) => {
			const env = looking.env ?? process.env;
			return {
				workspaces: looking.workspaces ?? questWorkspacesRoot(),
				session: ctx.sessionManager.getSessionId(),
				here: looking.here ?? thisMachine(env),
				log: ctx.sessionManager.getSessionFile(),
				now: (looking.now ?? Date.now)(),
			};
		};
		pi.on("session_start", async (event, ctx) => {
			// A reload is of a session this pi already opened, or one it
			// turned away, which the process still holds as such.
			if (event.reason === "reload") return;
			const env = looking.env ?? process.env;
			const asked = askedOf(ctx);
			const { session, log, now } = asked;
			let away = log === undefined ? undefined : carriedAway(asked);
			if (away === undefined) {
				// A carry still under way keeps its own mark: its done file
				// isn't written yet, and what the session took now would stay
				// in a log it is leaving.
				if (awayForNow(session)) return;
				// It runs here again, so a carry that failed is none of its:
				// unless, looked at afresh, its node took that word back.
				const settled =
					log === undefined ? { stood: [] } : letInHere(askedOf(ctx));
				if ("stood" in settled) {
					letIn(session);
					unnoted(session, env);
					for (const left of settled.stood) {
						const stood = stoodOf(session, left);
						// A screen draws over standard error; a host's is its journal.
						if (ctx.hasUI) ctx.ui.notify(stood, "warning");
						if (!ctx.hasUI || hosted()) process.stderr.write(`${stood}\n`);
					}
					await tellUnrecorded(
						lookUnrecorded(pi, ctx, session, asked.workspaces, looking.records),
						looking.lookMs,
					);
					return;
				}
				away = settled.away;
			}
			const rows = await (
				looking.rows ?? (() => nodeSessionsAt(nodeSocket(env)))
			)();
			const where = whereItWent(away, { ...asked, rows });
			if (env[OPEN_HERE_ENV] === session) {
				letIn(session);
				// The session may still run where its note says. A host that
				// opens it here runs the conversation its windows view, so the
				// note goes; a plain pi is none of theirs, and the note is how
				// they join the copy that does run.
				if (hosted()) unnoted(session, env);
				// He chose this machine, so a carry whose word was wrong, which
				// nothing it takes here outweighs, turns no later start away.
				const { stood: unsettled, moved } = dropWrongCarries(asked);
				// It runs here again, so another carry of it that failed is none
				// of its either, as at a start that was let in.
				const stood = dropFailedCarries(asked);
				// Said of what was moved and what stands now, not of what was
				// read before the node was asked: a word taken back or said
				// again meanwhile leaves a carry no move here set aside, whose
				// done file the quest's next carry pushes, or which turns the
				// next start away as before.
				const settled =
					moved.length > 0 &&
					unsettled.length === 0 &&
					carriedAway(askedOf(ctx)) === undefined;
				const lines = [
					openedOf(session, away, where, settled),
					...unsettled.map((left) => unsettledOf(session, left)),
					...stood.map((left) => stoodOf(session, left)),
				];
				for (const line of lines) {
					// A screen draws over standard error; a host's is its journal,
					// which keeps the line once the window that views it is gone.
					if (ctx.hasUI) ctx.ui.notify(line, "warning");
					if (!ctx.hasUI || hosted()) process.stderr.write(`${line}\n`);
				}
				return;
			}
			const { workspaces, here } = asked;
			const follows = followedFor(workspaces, here, session, away.quests);
			const followed = now - away.at <= follows;
			const line = refusalOf(session, away, where, now, followed);
			turnAway(session, line);
			if (hosted()) {
				closeInHost(ctx, session, where, line, env, away.wrong === true);
				return;
			}
			// Handed to the join, a window draws over what it was told: one
			// whose carry's word was wrong is told first that its log here may
			// hold what the copy elsewhere lacks, and joins by the line's words.
			if (where.kind !== "there" || ctx.mode !== "tui" || away.wrong) {
				refuseStart(ctx, line, WHO);
				return;
			}
			const handing = handedOver(ctx, session, where.to, {
				...looking,
				startup: event.reason === "startup",
			});
			if (handing.handed) return;
			// The why comes first, so the command that joins the session still
			// ends the line, as a person copies it.
			refuseStart(
				ctx,
				handing.why === undefined
					? line
					: `Its window couldn't be handed to the join on ${where.to}: ${handing.why}. ${line}`,
				WHO,
			);
		});
		// A prompt given on the command line, or typed before the end lands.
		pi.on("input", (event, ctx) => {
			const session = ctx.sessionManager.getSessionId();
			const line = turnedAway(session);
			if (line === undefined) return undefined;
			// What an extension sent, nobody typed: it comes to nothing as
			// any prompt does, and is told to nobody.
			if (event.source === "extension") return { action: "handled" as const };
			// A conversation its host couldn't close stays open, so whoever
			// prompts it is told why nothing came of it.
			if (hosted()) {
				process.stderr.write(`pi-host: ${line}\n`);
				if (ctx.hasUI) ctx.ui.notify(line, "error");
			} else if (staysOpen(session)) {
				// As does a session its own carry turned away, which no
				// start ever told: on its screen, or with none on standard
				// error, where whatever ran it reads why nothing came back.
				if (ctx.hasUI) ctx.ui.notify(line, "error");
				else process.stderr.write(`${line}\n`);
			}
			return { action: "handled" as const };
		});
		// A command typed with `!` is no prompt, yet pi writes its result
		// into the log as a message, which a later start would read as the
		// session having run here since its carry. A result answered here
		// would be written all the same, so it is refused by throwing, which
		// pi shows as this extension's error and runs nothing after.
		pi.on("user_bash", (_event, ctx) => {
			const line = turnedAway(ctx.sessionManager.getSessionId());
			if (line === undefined) return undefined;
			throw new Error(line);
		});
		// A turn another extension starts is no prompt, and pi has no way
		// to refuse one before it begins, so it is stopped as it does. All
		// it leaves is an aborted message, which went.ts counts for nothing.
		pi.on("agent_start", (_event, ctx) => {
			if (turnedAway(ctx.sessionManager.getSessionId()) === undefined) return;
			ctx.abort();
		});
	};
}

/** What not opening the log here keeps, as each refusal says it. */
const KEEPS =
	"run here beside its copy, each would take lines the other never sees, and the next carry would write one over the other";

/** Where to look for a session, as each refusal with no sure answer says it. */
const LOOK = "`mycelium sessions` says where each session runs.";

/**
 * What a start that was let in says of a failed carry's done file it
 * couldn't set aside, to whoever reads its output: the quest's next
 * carry pushes that file as it stands, which would start the session
 * a second time on the machine it was for.
 */
function stoodOf(session: string, stood: Stood): string {
	const { file, why } = stood;
	if (stood.unsaid) return `carried-away: ${session}: ${leftUnsaid(stood)}`;
	return `carried-away: ${session}: its carry from here failed before it left, but its done file, ${file}, couldn't be set aside, so a later carry of its quest would push it again: ${byHand(stood)}. What moving it said: ${why}`;
}

/**
 * How long a start waits on the work tool's records for the trees
 * its session holds. A listing this process keeps answers at once;
 * a reading of thousands of records on a loaded machine has run for
 * most of a minute, which no start is held for.
 */
const LOOK_WITHIN_MS = 2_000;

/**
 * Holds a start on {@link lookUnrecorded} for `lookMs` at most,
 * {@link LOOK_WITHIN_MS} unless said. A look still running then runs
 * on and tells the session when it lands: the start gives it no
 * bound of its own, since a reading cut short refuses the session's
 * next ask until it ends, and that ask is a carry's.
 */
async function tellUnrecorded(
	look: Promise<void>,
	lookMs: number = LOOK_WITHIN_MS,
): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const waited = new Promise<void>((done) => {
		timer = setTimeout(done, lookMs);
	});
	try {
		await Promise.race([look, waited]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Tells the session, once for each arrival, of the trees its arrival
 * here put in place and the work tool's records in `records`, the
 * machine's unless said, don't name it on (arrival-unrecorded.ts).
 * It starts no turn and is steered into none. The session's log
 * keeps which arrivals were looked at, told of or not, so each costs
 * one reading of the records, and that one off the thread, where it
 * reads them for this session's trees alone and removes none. The
 * records are asked as a carry asks them, so a carry of the session
 * asked meanwhile shares the reading. Records that can't be read, or
 * weren't in the time any ask is given, tell the session nothing and
 * keep nothing, so the next start looks again, and say why to
 * whoever reads the pi's output; so does a reading that lands once
 * the session is turned away here, as one whose carry is under way
 * or has left is, or once the pi runs another session, since a
 * message written then would be in a log that is leaving, in the
 * copy that stays behind, or in another's. A reading two starts of
 * the session share tells once: each reads the log again as the
 * reading lands.
 */
async function lookUnrecorded(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	session: string,
	workspaces: string,
	records: string | undefined,
): Promise<void> {
	try {
		const asked = placedIn(
			workspaces,
			session,
			lookedIn(ctx.sessionManager.getEntries()),
		);
		if (asked.length === 0) return;
		const held = await treesHeldByNow(session, records);
		if (ctx.sessionManager.getSessionId() !== session) return;
		if (turnedAway(session) !== undefined) return;
		const looked = lookedIn(ctx.sessionManager.getEntries());
		const placed = asked.filter((one) => !looked.has(one.at));
		if (placed.length === 0) return;
		const found = unrecordedOf(placed, held);
		if (found.length > 0) {
			pi.sendMessage(
				{
					customType: UNRECORDED_TOLD,
					content: unrecordedSaid(session, found),
					display: true,
					details: { arrivals: found.map((one) => one.at) },
				},
				{ triggerTurn: false },
			);
		}
		pi.appendEntry(UNRECORDED_LOOKED, {
			arrivals: placed.map((one) => one.at),
		});
	} catch (error) {
		// A word of what a carry would leave is no reason to keep a
		// session from starting: it starts untold, with nothing kept, and
		// the next start looks again. Said, so that somebody can know it.
		sayLookFailed(ctx, session, messageOf(error));
	}
}

/**
 * Says that a start's look for `session`'s unrecorded trees failed
 * and `why`, to whoever reads the pi's output. It never throws: the
 * look may have run on past its start, where nothing waits on it to
 * catch one.
 */
function sayLookFailed(
	ctx: ExtensionContext,
	session: string,
	why: string,
): void {
	try {
		const line = `carried-away: ${session}: the look for trees its arrival left unrecorded failed, so it starts untold of any and its next start looks again: ${why}`;
		// A screen draws over standard error; a host's is its journal.
		if (ctx.hasUI) ctx.ui.notify(line, "warning");
		if (!ctx.hasUI || hosted()) process.stderr.write(`${line}\n`);
	} catch {
		// The pi that would say it is going, or its output is shut: the
		// session starts untold all the same, and the next start looks again.
	}
}

/**
 * What a start the person's variable opened says of a carry's file it
 * couldn't set aside, where that carry's word was wrong: the start
 * after is turned away again, whatever the session took here.
 */
function unsettledOf(session: string, stood: Stood): string {
	const { file, why } = stood;
	return `carried-away: ${session}: ${OPEN_HERE_ENV} opened it here, but the done file of its carry that a machine said it took, ${file}, couldn't be set aside, so a start without ${OPEN_HERE_ENV} is turned away again: ${byHand(stood)}. What moving it said: ${why}`;
}

/**
 * What is said of a carry whose word that it failed was wrong, where
 * nothing else says where the session is: why a start is turned away
 * whatever the log holds, which the lines around it don't say.
 */
const WORD_WAS_WRONG =
	"Its node said that carry failed before it left, but a machine said home since that its arrival there began";

/**
 * What a start turned away for such a carry is told of its log here:
 * a start let in on that word may have taken lines the copy elsewhere
 * never saw, which is why the log's own say counts for nothing.
 */
const TOOK_HERE =
	"whatever the session took here on that word is in its log here alone";

/**
 * What a start turned away says of what lies beside its carry's done
 * file: of a word that isn't believed, why, being one of the
 * reader's own few reasons and no letter of the word
 * (carry-failed.ts), since whoever finds that word can't otherwise
 * tell why the start was refused all the same; and, beside such a
 * word or one proved wrong, where a file lies under the name its node
 * keeps what a failed pi-carry said by. That is said as what lies on
 * the disk and never as its node's: a command under a fence can write
 * the name, and a line that vouched for it would send a person to
 * read that command's words as this machine's.
 */
function besideOf(away: Away): string {
	const kept =
		away.failedSaid === undefined
			? ""
			: ` A file lies at ${codesShown(away.failedSaid)}, under the name its node keeps what a failed pi-carry said by; a command under a fence can write that name too.`;
	return `${doubtSaid(away.doubted)}${kept}`;
}

/** What his variable settles for such a carry, beyond the one start. */
const EVERY_LATER = ", which also lets every later start of it open here";

/** How long ago `ms` was, in whole minutes, as a line says it. */
function agoOf(ms: number): string {
	const minutes = Math.round(ms / 60_000);
	if (minutes < 1) return "under a minute ago";
	return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
}

/**
 * What a start turned away says: where the session is, as surely as
 * it is known and no more, what not opening its log here keeps, and
 * the way on, last, as a person copies it. Where the carry's word was
 * wrong, each says so, what the log here may hold, and what the
 * variable then settles; the one that names a machine to join names
 * the variable too, which it otherwise leaves out.
 */
function refusalOf(
	session: string,
	away: Away,
	where: Where,
	now: number,
	followed: boolean,
): string {
	const through = `${OPEN_HERE_ENV}=${session} pi --session ${session}`;
	const left = `was carried from this machine at ${new Date(away.at).toISOString()}`;
	const wrong = `${away.wrong ? ` ${WORD_WAS_WRONG}: ${TOOK_HERE}.` : ""}${besideOf(away)}`;
	const later = away.wrong ? EVERY_LATER : "";
	switch (where.kind) {
		case "there": {
			const seen = {
				runs: " and runs there now",
				arrived: ", which said it arrived whole",
				arriving: ", where its arrival is under way",
			}[where.seen];
			const open = away.wrong
				? ` To open it here all the same, only once it runs nowhere${later}: ${through}.`
				: "";
			return `Session ${session} was carried to ${where.to}${seen}, so its log here wasn't opened: ${KEEPS}.${wrong}${open} Join it there with: ${carriedJoinWords(session, where.to).join(" ")}`;
		}
		case "listed":
			return `Session ${session} ${left} and was last said to be on ${where.to}, though nothing says it runs there now, so its log here wasn't opened: ${KEEPS}.${wrong} ${LOOK} To open it here all the same, only once it runs nowhere${later}: ${through}. To join it on ${where.to}: ${carriedJoinWords(session, where.to).join(" ")}`;
		case "unstarted":
			return `Session ${session} was carried to ${where.to}, which said its arrival didn't come whole (${JSON.stringify(where.why)}). Its log here still wasn't opened: an arrival tried again there would run beside it.${wrong} ${LOOK} To open it here, once it runs nowhere${later}: ${through}`;
		case "unknown": {
			// An arrival says nothing home until it began, and takes a while.
			if (followed) {
				return `Session ${session} was carried from this machine ${agoOf(now - away.at)} and its arrival may still be under way, so its log here wasn't opened: ${KEEPS}.${wrong} ${LOOK} To open it here all the same, only once it runs nowhere${later}: ${through}`;
			}
			// One whose word was wrong started somewhere, so it is opened
			// here only once that is known to have ended.
			const once = away.wrong ? "only once" : "as when";
			return `Session ${session} ${left} and nothing here says it came back or where it runs, so its log here wasn't opened: ${KEEPS}.${wrong} ${LOOK} To open it here all the same, ${once} it runs nowhere${later}: ${through}`;
		}
	}
}

/**
 * What a start the person's variable opened says: that the variable
 * opened the log, and what was known of where the session is, since
 * he typed it and is owed what it may cost; and, where the carry's
 * word was wrong and `settled` says no carry turns a start away any
 * more, that later starts open unasked.
 */
function openedOf(
	session: string,
	away: Away,
	where: Where,
	settled: boolean,
): string {
	const opened = `Session ${session}'s log was opened here because ${OPEN_HERE_ENV} names it`;
	// The one carry the variable settles for good, so he is told it did.
	const wrong = !away.wrong
		? ""
		: settled
			? ` ${WORD_WAS_WRONG}, so that carry is now set aside for good: later starts of this session open here without ${OPEN_HERE_ENV}.`
			: ` ${WORD_WAS_WRONG}.`;
	if (where.kind === "there" || where.kind === "listed") {
		const seen =
			where.kind === "there" && where.seen === "runs"
				? `it runs on ${where.to} now`
				: `it was last said to be on ${where.to}`;
		return `${opened}, though ${seen}: whichever of the two is carried next writes over the other's lines.${wrong} To join it there instead: ${carriedJoinWords(session, where.to).join(" ")}`;
	}
	return `${opened}. It was carried from this machine at ${new Date(away.at).toISOString()}, and nothing here says it came back.${wrong}`;
}

/**
 * Takes back, for a session that is let in here, the note its carry
 * wrote as it asked its host's close, good for minutes yet: a window
 * whose view of it ended meanwhile would read the note and join a
 * machine the session isn't on. Whoever is let in here on its node's
 * word takes it back, a plain pi too: the note is as stale under
 * either. Opened by the person's variable, only a host does.
 */
function unnoted(session: string, env: NodeJS.ProcessEnv): void {
	unnoteCarried(carriedNotePath(session, env));
}

/**
 * Has the host close its conversation on a session that isn't here,
 * saying `line` in the host's journal, which is where a conversation
 * with no terminal of its own says anything. One that is on another
 * machine leaves the windows viewing it a carried note first, so each
 * joins it there once the close ends its view; a note that can't be
 * written only costs them that. A close that fails leaves the note,
 * since the session is there all the same. No note is left where its
 * carry's word was `wrong`, and the one its carry wrote as it asked
 * its own close, good for minutes yet, is taken back: joined there
 * unsaid, a window would show the copy and never that the log here
 * alone holds what the session took on that word, so its windows end
 * and the close says why.
 */
function closeInHost(
	ctx: ExtensionContext,
	session: string,
	where: Where,
	line: string,
	env: NodeJS.ProcessEnv,
	wrong: boolean,
): void {
	process.stderr.write(`pi-host: ${line}\n`);
	const note = carriedNotePath(session, env);
	if (wrong) unnoteCarried(note);
	else if (where.kind === "there") {
		try {
			noteCarried(note, where.to);
		} catch {
			// Its windows end as they would have; the close still goes.
			unnoteCarried(note);
		}
	}
	const since =
		where.kind !== "there"
			? "it was carried and hasn't come back"
			: where.seen === "runs"
				? `it runs on ${where.to}`
				: `it was carried to ${where.to}`;
	const unsaid = wrong
		? "; its log here alone holds what it took on a word that its carry failed, which was wrong, and the host's journal says what opens it here"
		: "";
	endConversation(
		ctx,
		`${WHO}, since ${since}${unsaid}`,
		// The host's journal says a close that failed; it stays turned away.
		() => undefined,
	);
}

/**
 * Hand this pi's window to the carried join for `session` on `to`, and
 * end as a park, so its holder starts the join at once in the same
 * window. Only a pi its holder runs itself, with no prompt given at its
 * start, which the join couldn't take on; not where the holder's files
 * can't be written, saying why. It goes quiet first, as a move does, so
 * pi's last frame stays until the join draws over it.
 */
function handedOver(
	ctx: ExtensionContext,
	session: string,
	to: string,
	own: CarriedLooking & { readonly startup: boolean },
): Handing {
	const files = holderFiles(own.env ?? process.env, own.pid ?? process.pid);
	if (files === undefined) return { handed: false };
	if (own.startup && promptIn(own.args ?? process.argv.slice(2)))
		return { handed: false };
	const told = tellHolder(files, carriedJoinWords(session, to), {
		session,
		carriedTo: to,
		at: new Date().toISOString(),
	});
	if (!told.told) return { handed: false, why: told.why };
	(own.quiet ?? goQuiet)();
	askQuit(`${WHO}, handing its window to the join on ${to}`);
	ctx.shutdown();
	return { handed: true };
}

/** Whether the join took this pi's window, and why not where its holder couldn't be told. */
type Handing =
	| { readonly handed: true }
	| { readonly handed: false; readonly why?: string };

export default carriedAwayWorkflow();

/**
 * Carrying this session's work to another machine, when the person
 * steers it to (pausing.ts's Carry): every tree the work broker holds
 * for it, its own file, the fence its commands run under and its quest's
 * remembered facts, into its quest's handover, with the done file
 * mycelium waits for written last (lib/internal/carry/carry-away.ts).
 *
 * Its run is ended first and waited out, so the file carried holds the
 * whole session. It goes whole or not at all: a tree that can't be
 * carried keeps it here, with what it wrote taken back and that tree
 * named, since mycelium closes it once its done file is there. A session
 * with no quest loaded has no handover to carry into, so it refuses, and
 * stays open. So does one still running a harness its install left long
 * ago (lib/internal/carry/current-code.ts), so it carries only once it
 * reloads onto current code. A person's Carry (pausing.ts) and an
 * ordered one (ordered-carry.ts, at its first look) read the same before
 * they end or wait on its run, so a refusal costs no run, and say so
 * (`judged`), so the check here, kept for any caller that doesn't,
 * never refuses once the run they ended is gone.
 *
 * One holding a tree the room it would go to doesn't take refuses too
 * (lib/internal/carry/room-takes.ts), naming the tree. What that gives
 * the person: their session never ends here to arrive on a room
 * without the tree it was working in. Both callers ask that first as
 * well, before a run is ended for it; it is asked again here whoever
 * judged, under the carry's hold and before the run is waited on, since
 * a tree taken up meanwhile would otherwise leave without being seen.
 * The hold is taken first so that no wait lies between finding no carry
 * under way and holding this one.
 *
 * A carry under way holds the doors that would end the process it runs
 * in unasked (lib/internal/carry/under-way.ts lists them), but for a host
 * restart for its heap and a person's Close or /exit, which go anyway:
 * one ordered through the node
 * holds them from the order, and passes its hold in; one the person
 * asked for takes its own. A second carry of a session already being
 * carried refuses, since the first one's success closes it; one that
 * carried keeps its hold until its close lands, or its time is up.
 *
 * From the time its run is ended, a session being carried takes
 * nothing here: it is marked as a start turned away is
 * (lib/internal/session/turned-away.ts), so a prompt comes to nothing,
 * a run another extension begins on it is stopped as it starts, and
 * whoever prompts it is told why. What that gives the person: nothing
 * they type is left in a log the session is leaving, in no copy that
 * went, where it would also have a later start read the session as
 * living here beside its copy. A carry that fails takes the mark back
 * before it says so, putting back what the session was marked with
 * before it: nothing for one that never left, and an earlier carry's
 * mark for one whose done file that carry wrote. One that hangs is
 * marked only as long as its hold holds, so a session that hasn't left
 * is never left taking nothing for good. One that carried keeps the
 * mark, since its done file is written whatever becomes of its close,
 * until its node says that carry failed before anything started on
 * the machine it was for (lib/internal/carry/carry-failed.ts): then it
 * never left, and a session a failed close left open here would
 * otherwise take nothing for good, with no start coming to ask. The
 * mark asks at each look, so a prompt and a steer find it lifted
 * together, and a reload, a rollover and a park look at it before
 * they wait on the carry's hold (`carryHoldsYet`,
 * lib/internal/carry/under-way.ts); the failed carry's done file is
 * set aside, its
 * hold on the session's doors goes, and whoever latched the session
 * as carried is told (`neverLeft`). What stays as it was: a close
 * already asked may still land and end the session, and what the done
 * file named stays in the handover.
 */

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { spawnExec } from "../../lib/core/exec/index.ts";
import { hosted } from "../../lib/core/session/index.ts";
import { isRoom } from "../../lib/internal/away/room.ts";
import type { AboveGathered } from "../../lib/internal/carry/above.ts";
import {
	aboveOnThisMachine,
	tellAboveLeft,
} from "../../lib/internal/carry/above-left.ts";
import { carryAway } from "../../lib/internal/carry/carry-away.ts";
import {
	type FailedStep,
	stepSaid,
} from "../../lib/internal/carry/carry-failed.ts";
import {
	behindItsInstall,
	type RanBehind,
} from "../../lib/internal/carry/current-code.ts";
import { fenceKindOf } from "../../lib/internal/carry/fence.ts";
import { handoverOf, readHandover } from "../../lib/internal/carry/handover.ts";
import { tellOfBehind } from "../../lib/internal/carry/left-behind.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import {
	type CarriedNote,
	keepingHolds,
	notesOf,
	recordOwed,
} from "../../lib/internal/carry/notes.ts";
import {
	alongTaken,
	type TreeLeft,
	tellOfLeft,
	treesTakenBy,
} from "../../lib/internal/carry/quest-trees-along.ts";
import { roomLeftFor } from "../../lib/internal/carry/room-git.ts";
import {
	type Going,
	type LeavingFrom,
	roomRefusesOrdered,
} from "../../lib/internal/carry/room-takes.ts";
import {
	byHand,
	leftUnsaid,
	letInHere,
	type Stood,
} from "../../lib/internal/carry/set-aside.ts";
import {
	saidOnScreen,
	saidUnseen,
} from "../../lib/internal/carry/stayed-said.ts";
import { tellOfUnnamedBy } from "../../lib/internal/carry/stays-unnamed.ts";
import { tellWhatStays } from "../../lib/internal/carry/stays-unsaid.ts";
import {
	type Act,
	keepTiming,
	type Stopwatch,
	stopwatch,
	timedAct,
} from "../../lib/internal/carry/timings.ts";
import {
	type CarryHold,
	carryNeverLeft,
	carryUnderWay,
	type HoldTiming,
	holdForCarry,
} from "../../lib/internal/carry/under-way.ts";
import { neverLeft } from "../../lib/internal/carry/went.ts";
import { packageRoot } from "../../lib/internal/fence/installed-only.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { roomShared } from "../../lib/internal/paths.ts";
import { questLoadedIn } from "../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import { standingWants } from "../../lib/internal/session/kept-wants.ts";
import {
	turnAway,
	turnedAway,
} from "../../lib/internal/session/turned-away.ts";
import {
	cutTreeDir,
	keptSnapshots,
	treesHeldByNow,
} from "../../lib/internal/work-records.ts";
import { memoryDbPath, openMemoryStore } from "../../lib/memory/index.ts";
import { codesShown, oneLine } from "../../lib/mesh/one-line.ts";

/** How long an ended run may take to wind down before the carry gives up. */
const WIND_DOWN_MS = 30_000;

/** How often winding down is looked at. */
const WIND_DOWN_LOOK_MS = 100;

/** What carrying reads of the session. */
export type CarriedContext = Pick<
	ExtensionContext,
	"sessionManager" | "isIdle" | "hasUI" | "ui"
>;

/** Where carrying looks, given in tests. */
export interface CarryingPlaces {
	readonly home?: string;
	/** Where the broker cuts this machine's trees; its own folder by default. */
	readonly trees?: string;
	readonly windDownMs?: number;
	/** The session's environment, whose `PI_SANDBOX` says its fence. */
	readonly env?: NodeJS.ProcessEnv;
	/** The quest's remembered facts; this machine's memory store's by default. */
	readonly notes?: (quest: string) => Promise<readonly CarriedNote[]>;
	/** What it takes and leaves of the quests above it; as this machine holds them by default. */
	readonly above?: (quest: string) => AboveGathered;
	/**
	 * Writes a note into the session's conversation, which its carry then
	 * takes with it; with none, nothing is said there.
	 */
	readonly note?: (text: string) => void | Promise<void>;
	/** Tells whoever ordered the carry what it names nowhere; with none, nobody. */
	readonly orderer?: (text: string) => void | Promise<void>;
	/**
	 * How many facts are remembered in a folder under no quest; this
	 * machine's memory store's by default.
	 */
	readonly loose?: (folder: string) => Promise<number>;
	/**
	 * The hold already taken for this carry, as an ordered one takes it
	 * at its order and lets it go itself; else the carry takes its own,
	 * timed by `timing`.
	 */
	readonly hold?: CarryHold;
	readonly timing?: HoldTiming;
	/** The harness this session runs, this package's own by default. */
	readonly root?: string;
	/** Where its kept wants are read; this machine's state by default. */
	readonly wantsFrom?: string;
	/** A time its done file says none before, as an ordered carry hands its order's. */
	readonly notBefore?: Date;
	/**
	 * Whether its caller already judged the code it runs before touching
	 * its run, as a person's Carry and an ordered one do, so the carry
	 * never judges it again once that run is ended and the bar has passed
	 * in between.
	 */
	readonly judged?: boolean;
	/**
	 * Told once, where the session carried and its node then said that
	 * carry failed before anything started elsewhere: whatever latched
	 * the session as carried takes its runs and its orders again.
	 */
	readonly neverLeft?: () => void;
	/** The time each look at its carries reads; this machine's clock by default. */
	readonly now?: () => number;
}

/** `going` as a machine and its word, where only its name was given. */
const goingTo = (going: string | Going): Going =>
	typeof going === "string" ? { to: going } : going;

/**
 * What the session `id` holds that the machine `going` names wouldn't
 * take, said as why it can't go there, or nothing: by the room's name,
 * and by its own word on what its arrival takes where `going` holds
 * one, as an ordered carry's does (room-takes.ts). Only a room is
 * asked of, so a carry anywhere else answers nothing at once, with no
 * wait and no tree read before its own gathering. A tree the carry
 * would leave here is no reason. Rejects where the trees it holds
 * can't be read.
 */
export function untakenBy(
	id: string,
	going: string | Going,
	from?: LeavingFrom,
): Promise<string | undefined> | undefined {
	const at = goingTo(going);
	if (!isRoom(at.to)) return undefined;
	return treesHeldByNow(id).then((trees) =>
		roomRefusesOrdered(at, trees, spawnExec(), from),
	);
}

/**
 * As {@link untakenBy}, looked at under the carry's own hold, for a
 * caller that looks before it carries: the look waits on the disk, and
 * a Park or a second Carry landing in that wait finds a carry under
 * way rather than a session nothing holds. The hold is let go once it
 * has looked, so the carry that follows takes its own. Nothing is held
 * for a machine that is no room, which is never looked at.
 */
export function lookUnderHold(
	id: string,
	to: string,
	from?: LeavingFrom,
	timing?: HoldTiming,
): Promise<string | undefined> | undefined {
	if (!isRoom(to)) return undefined;
	const hold = holdForCarry(id, to, timing);
	const looking = untakenBy(id, to, from) ?? Promise.resolve(undefined);
	return looking.finally(() => hold.release());
}

/** Where this machine's home and trees lie, as `places` gives them. */
function leavingFrom(places: CarryingPlaces): LeavingFrom {
	return {
		home: places.home ?? homedir(),
		trees: places.trees ?? cutTreeDir(),
	};
}

/**
 * Carries this session's work for the machine `going` names, answering
 * the done file it wrote; throws, saying why, when it couldn't carry at
 * all. A word `going` holds on what that machine's arrival takes, as
 * an ordered carry's does, judges each look the carry takes at its
 * trees, so one taken up after the order's own look is judged by it
 * too.
 *
 * A machine's name alone is a person's Carry, which has no order and
 * so no order's time: only an order hands `notBefore`, and it hands
 * itself whole, so an order's carry that named its machine alone,
 * dropping the word, doesn't compile.
 */
export async function carryThisSession(
	ctx: CarriedContext,
	to: string,
	places?: CarryingPlaces & { readonly notBefore?: undefined },
): Promise<string>;
export async function carryThisSession(
	ctx: CarriedContext,
	ordered: Going,
	places?: CarryingPlaces,
): Promise<string>;
export async function carryThisSession(
	ctx: CarriedContext,
	going: string | Going,
	places: CarryingPlaces = {},
): Promise<string> {
	const at = goingTo(going);
	const { to } = at;
	const id = ctx.sessionManager.getSessionId();
	const other = carryUnderWay(id, { except: places.hold });
	if (other !== undefined) {
		throw new Error(`a carry to ${other} is already under way.`);
	}
	// Before its run winds down or a hold is taken, so the follower may
	// reload it as soon as it is idle.
	const behind =
		places.judged === true
			? undefined
			: behindItsInstall(places.root ?? packageRoot());
	if (behind !== undefined) throw new Error(`${behind}.`);
	if (places.hold !== undefined) {
		return await carryOut(ctx, at, places, places.hold);
	}
	const hold = holdForCarry(id, to, places.timing);
	try {
		const done = await carryOut(ctx, at, places, hold);
		hold.carried();
		return done;
	} finally {
		hold.release();
	}
}

async function carryOut(
	ctx: CarriedContext,
	going: Going,
	places: CarryingPlaces,
	hold: CarryHold,
): Promise<string> {
	const { to } = going;
	const sessions = ctx.sessionManager;
	const id = sessions.getSessionId();
	// Read before its run is touched: once the done file is written the
	// carry went, and a context gone stale by then throws at any read.
	const log = sessions.getSessionFile();
	// Only a room is looked at, so nothing is resolved for any other.
	const from = isRoom(to) ? leavingFrom(places) : undefined;
	// Looked at before its run is touched, so a carry that can't go ends
	// nothing.
	const untaken = await untakenBy(id, going, from);
	if (untaken !== undefined) throw new Error(`${untaken}.`);
	// Its run is ended from here, so it takes nothing until the carry
	// fails or its hold lapses; once it has carried, nothing for as long
	// as it stays open, unless its node says it never left.
	const back = turnAway(id, leaving(to), { while: () => hold.holds() });
	try {
		const file = await carriedOut(ctx, going, places, from);
		const carry = { session: id, log, to, done: file };
		turnAway(id, left(to), { until: unleft(ctx, places, carry) });
		return file;
	} catch (error) {
		back();
		throw error;
	}
}

/**
 * Marks the session `id` as being carried where a carry holds it and
 * nothing marks it, for as long as one does. A host frees a
 * conversation's marks as it closes, and a person's Close goes through
 * a carry, so one opened again before that carry ended would take
 * prompts into the log it is leaving.
 */
export function markCarriedStill(id: string): void {
	const to = carryUnderWay(id);
	if (to === undefined || turnedAway(id) !== undefined) return;
	turnAway(id, leaving(to), { while: () => carryUnderWay(id) !== undefined });
}

/** What keeping a prompt out of a log the session leaves gives, as each line says it. */
const KEPT = "what it took now would stay in a log it";

/** What a session is turned away with while its carry to `to` is under way. */
function leaving(to: string): string {
	return `This session is being carried to ${to}, so it takes nothing here until that ends, a quarter hour at most: ${KEPT} is leaving.`;
}

/** What a session is turned away with once it has carried to `to`. */
function left(to: string): string {
	return `This session was carried to ${to} and is closing here, so it takes nothing here: ${KEPT} has left. \`mycelium sessions\` says where each session runs.`;
}

/**
 * Whether the session, carried to `to` and still open here, never
 * left, asked at each look at its mark: its node said its newest
 * carry failed before anything started elsewhere, and nothing else
 * says it is away (went.ts's neverLeft). Answering that it didn't, it
 * sets that carry's done file aside, lets its hold go, tells whoever
 * latched the session as carried and says so once, on its screen and,
 * with none or in a host, on standard error. It is asked only where
 * nothing turned the session away before this carry (turned-away.ts).
 *
 * It asks of the carry that wrote the done file at `done` alone, by
 * the stamp that file holds now: the session may run here again in
 * another pi and be carried from it, and that carry's failing says
 * nothing of this one, which went. Whoever was latched is told before
 * the line is said, since a window whose close still hangs wrote to
 * nothing until then. A look that throws before anything was moved
 * answers that it left: the doors that look here read any throw as a
 * context gone, and one of them then stops looking for good. Such a
 * look says what it threw, on the session's screen and, with none or
 * in a host, on standard error, so a session that stays shut beside
 * its node's word has a line to be found by. The looks after say
 * nothing more unless what they threw is something else, which is
 * then the cause that holds it shut; no more than
 * {@link MOST_THROWS_SAID} lines are said for one mark, since a line
 * a look would fill a host's journal.
 *
 * Nothing of `ctx` is read as this is made, and only its screen at a
 * look: the done file is written by now, so the carry went, and a
 * context gone stale meanwhile must not report it as refused.
 */
function unleft(
	ctx: CarriedContext,
	places: CarryingPlaces,
	carry: Carried,
): () => boolean {
	const { session, log, to, done } = carry;
	const own = { stamp: readHandover(done)?.at };
	const looked = lookedAt(ctx, to, places, { session, log, own });
	let last: string | undefined;
	let lines = 0;
	return () => {
		try {
			return looked();
		} catch (error) {
			// Nothing here says it never left, so it stays as carried.
			const threw = codesShown(oneLine(messageOf(error)));
			if (threw !== last && lines < MOST_THROWS_SAID) {
				lines += 1;
				told(
					ctx,
					session,
					`couldn't look whether its carry to ${oneLine(to)} ever left (${threw}), so it stays as carried here and each look asks again; this is said again only where what a look threw changes.`,
				);
			}
			last = threw;
			return false;
		}
	};
}

/** The most lines one mark says of looks that threw. */
const MOST_THROWS_SAID = 4;

/** A carry that went, as the look at its mark asks of it. */
interface Carried {
	readonly session: string;
	readonly log: string | undefined;
	readonly to: string;
	/** The done file it wrote. */
	readonly done: string;
}

/**
 * Says `line` of `session` on its screen where it has one and, with
 * none or in a host, on standard error: a screen draws over standard
 * error, and a host's is its journal. Neither failing is thrown, since
 * what is said changes nothing of what the look answered.
 */
function told(ctx: CarriedContext, session: string, line: string): void {
	let seen = false;
	try {
		if (ctx.hasUI) {
			ctx.ui.notify(line, "warning");
			seen = true;
		}
	} catch {
		// The screen is gone with its context: standard error has it.
	}
	if (seen && !hosted()) return;
	try {
		process.stderr.write(`${WHO}: ${session}: ${line}\n`);
	} catch {
		// Standard error is closed; the look's answer stands either way.
	}
}

/** One look of {@link unleft}, for the `session` whose own carry is `own`. */
function lookedAt(
	ctx: CarriedContext,
	to: string,
	places: CarryingPlaces,
	of: {
		readonly session: string;
		readonly log: string | undefined;
		readonly own: { readonly stamp: unknown };
	},
): () => boolean {
	const { session, log, own } = of;
	return () => {
		const asked = () => ({
			workspaces: questWorkspacesRoot(),
			session,
			here: thisMachine(places.env ?? process.env),
			...(log === undefined ? {} : { log }),
			now: (places.now ?? Date.now)(),
		});
		const step = neverLeft(asked(), own);
		if (step === undefined) return false;
		// Its node may take that word back before the done file is moved:
		// asked again, a carry whose word went is one that left.
		const settled = letInHere(asked());
		if ("away" in settled) return false;
		const { stood } = settled;
		carryNeverLeft(session);
		try {
			places.neverLeft?.();
		} catch {
			// A latch that can't be told keeps what it held. The done file is
			// set aside and the hold let go by now, so the session takes
			// prompts all the same: stopped here, nothing would lift its mark.
		}
		// A carry asked since holds it yet, and marks it as this is said.
		const next = carryUnderWay(session);
		told(
			ctx,
			session,
			`${stayed(to, step, next)}${stood.map((one) => standsYet(one, next)).join("")}`,
		);
		return true;
	};
}

/**
 * What a session whose carry to `to` failed at `step` says as it takes
 * prompts again; or, where a carry to `next` is under way by then,
 * that it takes none until that ends.
 */
function stayed(
	to: string,
	step: FailedStep,
	next: string | undefined,
): string {
	const never = `This session's carry to ${to} failed at its ${stepSaid(step)}, as its node said, before anything started there, so it never left`;
	return next === undefined
		? `${never}: it takes prompts here again.`
		: `${never}; its carry to ${next} is under way, so it takes nothing here until that ends.`;
}

/**
 * What is said of a failed carry's done file that couldn't be set
 * aside, and why. Where a carry to `next` is under way, nothing is
 * asked of a hand while it goes: that carry writes its own done file
 * under the same name, and a rename typed a moment later would move
 * that one. It may be refused before it writes one, though, and this
 * line is the last said of the file that stands, so it says what to
 * do then.
 */
function standsYet(stood: Stood, next: string | undefined): string {
	const { file, why } = stood;
	if (stood.unsaid) return ` Of its done file: ${leftUnsaid(stood)}`;
	const then =
		next === undefined
			? `so a later carry of its quest would push it again: ${byHand(stood)}`
			: `and the carry under way writes its own under that name, so leave it as it is while that carry goes; should that carry be refused before it writes one, a later carry of its quest would push this one again: ${byHand(stood)}`;
	return ` Its done file, ${file}, couldn't be set aside, ${then}. What moving it said: ${why}`;
}

/** The carry itself, once its session takes nothing: its run wound down, its work gathered and written. */
async function carriedOut(
	ctx: CarriedContext,
	going: Going,
	places: CarryingPlaces,
	from: LeavingFrom | undefined,
): Promise<string> {
	const { to } = going;
	const id = ctx.sessionManager.getSessionId();
	await windDown(ctx, places.windDownMs ?? WIND_DOWN_MS);
	const quest = await questLoadedIn(id);
	if (quest === undefined) {
		throw new Error(
			"no quest is loaded, and a carry goes in its quest's handover.",
		);
	}
	// Its handover is timed as pi-carry times a resting session's, so the
	// line pairs with the arrival the other machine times.
	const handover: Act = {
		act: "handover",
		subject: id,
		from: thisMachine(),
		to,
	};
	const gathered = await gatheredFor(id, quest, places, handover, (tree) =>
		roomRefusesOrdered(going, [tree], spawnExec(), from),
	);
	// Judged again over the trees it holds, by the room's word too where
	// its order held one: its run may have taken one up as it wound down,
	// and a done file naming it would end the session for a room that
	// can't place it. Its quest's that the room refuses are left instead.
	const late = await roomRefusesOrdered(
		going,
		gathered.trees,
		spawnExec(),
		from,
	);
	if (late !== undefined) throw new Error(`${late}.`);
	// Before its log is carried, so the session reads it where it arrives.
	await tellWhatStays(
		{
			exec: spawnExec(),
			trees: [...gathered.trees, ...gathered.along],
			room: roomShared(),
			to,
			here: thisMachine(),
			folder: ctx.sessionManager.getCwd(),
			loose: places.loose,
		},
		places.note,
	);
	await tellOfLeft(gathered.left, places.note);
	await tellAboveLeft(gathered.aboveLeft, to, places.note);
	// The repositories under its folders that none of the above names.
	await tellOfUnnamedBy(
		{ session: id, cwd: ctx.sessionManager.getCwd(), quest, to },
		[
			...gathered.trees,
			...gathered.along,
			...gathered.left.map((one) => one.path),
		],
		places,
	);
	// The harness that makes this carry, where another is in its place.
	const harness = await tellOfBehind(
		places.root ?? packageRoot(),
		{ who: WHO, session: id, to, here: thisMachine(), journal: !!hosted() },
		places.note,
	);
	const carried = await timedAct(
		Date,
		(timed) => keepTiming(WHO, handover, timed),
		(watch) => carryWatched(ctx, gathered, places, watch, to, harness),
	);
	// What stays now: its quest's trees left here, one of those refused
	// as it was carried, and a skipped tree: on no branch, gone from
	// here, or a snapshot whose checkout is gone.
	const stayed = [
		...gathered.left,
		...carried.trees.flatMap((one) =>
			one.kind === "carried" ? [] : [{ path: one.path, why: one.why }],
		),
	];
	if (stayed.length > 0) {
		const seen = saidOnScreen(ctx, to, stayed);
		// A host's screen may have nobody at it, and it goes with the
		// session: its journal is told too. Plain pi's is its terminal.
		if (!seen || hosted() !== undefined) saidUnseen(WHO, id, to, stayed);
	}
	return carried.file;
}

/**
 * What `id`'s carry takes, gathered before its act's time starts, so that
 * time is only the carry's own. Where gathering throws, the carry fails
 * before its act, so a line of its own says it failed gathering. Of its
 * quest's trees that would go along (quest-trees-along.ts), one
 * `refuses` gives a reason for is left here.
 */
async function gatheredFor(
	id: string,
	quest: string,
	places: CarryingPlaces,
	handover: Act,
	refuses: (tree: string) => Promise<string | undefined>,
): Promise<Gathered> {
	const watch = stopwatch(Date);
	try {
		return await watch.step(GATHER, async () => {
			const taken = await treesTakenBy(
				id,
				quest,
				places.home ?? homedir(),
				handoverOf(questWorkspacesRoot(), quest, thisMachine()),
			);
			const along = await alongTaken(taken.along, refuses);
			const above = (places.above ?? aboveOnThisMachine)(quest);
			return {
				id,
				quest,
				trees: taken.own,
				along: along.go,
				left: along.left,
				notes: await (places.notes ?? questNotes)(quest),
				above: above.above,
				aboveLeft: above.left,
			};
		});
	} catch (error) {
		// It never throws, so the gathering's own error is the one that goes on.
		keepTiming(WHO, handover, watch.stop());
		throw error;
	}
}

/** Who says, on stderr for the host's log, that a timings line was lost. */
const WHO = "carry";

/** The step a carry that failed gathering failed at. */
const GATHER = "gather";

/** What a session's carry takes, gathered before its time starts. */
interface Gathered {
	readonly id: string;
	readonly quest: string;
	/** The trees the session holds: a refused one keeps it here. */
	readonly trees: readonly string[];
	/** Its quest's that go along: a refused one stays, and is said. */
	readonly along: readonly string[];
	/** Its quest's left here, each with why. */
	readonly left: readonly TreeLeft[];
	readonly notes: readonly CarriedNote[];
	/** The README of each quest above its own that it takes. */
	readonly above: AboveGathered["above"];
	/** Each quest above it whose README stays, with why. */
	readonly aboveLeft: AboveGathered["left"];
}

/**
 * Carries the session `id` into `quest`'s handover with the trees and
 * notes gathered for it, each step on `watch`, naming `harness` if any.
 */
async function carryWatched(
	ctx: CarriedContext,
	{ id, quest, trees, along, notes, above }: Gathered,
	places: CarryingPlaces,
	watch: Stopwatch,
	to: string,
	harness: RanBehind | undefined,
) {
	const sessions = ctx.sessionManager;
	const file = sessions.getSessionFile();
	const title = sessions.getSessionName();
	return carryAway({
		exec: spawnExec(),
		into: handoverOf(questWorkspacesRoot(), quest, thisMachine()),
		home: places.home ?? homedir(),
		quest,
		session: {
			id,
			cwd: sessions.getCwd(),
			...(title ? { title } : {}),
			...(file !== undefined && existsSync(file) ? { file } : {}),
		},
		trees: [...trees, ...along],
		optional: along,
		// On a room a fenced command writes a tree's own settings, which
		// this git, run outside every fence, puts aside.
		room: roomLeftFor(to, roomShared()),
		// A snapshot git reads no tree in stays here and keeps nothing back.
		pinned: keptSnapshots(),
		fence: fenceKindOf(places.env ?? process.env),
		notes,
		above,
		harness,
		wants: standingWants(id, places.wantsFrom),
		// The node closes this session once its done file is written, so a
		// refused tree it holds throws first and the carry is refused,
		// saying why.
		whole: true,
		watch,
		...(places.notBefore === undefined ? {} : { notBefore: places.notBefore }),
	});
}

/**
 * The quest's facts in this machine's memory store that may leave it,
 * each hold the store owes the record written by its reason: those
 * this look marked and those an earlier look's record didn't take. A
 * carry never stops for its record, so what can't be written stays
 * owed and whatever reading the notes threw is what goes on.
 */
async function questNotes(quest: string): Promise<CarriedNote[]> {
	const store = await openMemoryStore(await memoryDbPath());
	try {
		return await notesOf(store, quest, keepingHolds().judging);
	} finally {
		await recordOwed(store, quest);
		await store.close();
	}
}

/** Waits until the session is between runs, or throws once it never is. */
async function windDown(ctx: CarriedContext, within: number): Promise<void> {
	const until = Date.now() + within;
	while (!ctx.isIdle()) {
		if (Date.now() >= until) {
			throw new Error(`its run didn't end within ${within / 1000} s.`);
		}
		await new Promise((done) => setTimeout(done, WIND_DOWN_LOOK_MS));
	}
}

/**
 * The record of council starts on one machine. A round starts when it
 * is asked.
 *
 * Until 4 December 2026 this was a line. A council starts several
 * reviewer processes at once, each holding a pi's worth of memory for
 * minutes, so each round took a place, kept in one file under one
 * lock, and started once it was first, a spacing had passed since the
 * last start and the machine read no memory or CPU short. Each rule
 * answered a real failure: two sessions that both read "no start
 * lately" (22 November), slots nobody would use, a place lost to a
 * busy lock, a CPU bar nothing could pass (26 November).
 *
 * The line also held rounds on machines with room for them: 755 of 773
 * starts waited a minute or more on 30 November, and on 4 December a
 * round waited five minutes on a Mac's memory while its person watched.
 * He ruled the waiting out that day: rounds run side by side, and a
 * machine that can't carry them sends its reviewers to a room. So no
 * round waits here on a place, a spacing or a reading. What the
 * machine reads short of is for the round's answer to say
 * (`awaitRosterStart`), never for its start to wait on.
 *
 * What stays is what the line recorded, kept in the same file under
 * the same lock. A round takes its place at the ask (`takePlace`),
 * before any snapshot or diff, since a start that threw before then
 * left no trace: on 27 November fourteen booked rounds never started
 * and nobody was told. One that fails before it opens stays as failed,
 * with the first line of why (`failPlace`). A ticket may say whom it
 * is owed to, the question that asked for it and by when it was
 * promised, and that asker is told once, on a failure or on a start
 * that comes past its promise. A newer ask from the same session for
 * the same change and kind replaces the older one, which ends saying
 * so. A ticket whose process is gone is dropped by whoever looks next,
 * or kept as failed where its start was owed to another.
 *
 * Long because the file is one record every session on the machine
 * rewrites, so how a look reads and writes it under its lock and what
 * each ticket keeps change together.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isLockHeld, withFileLock } from "../../internal/file-lock.ts";
import { recordStart } from "./start-history.ts";

/**
 * How long after a look that failed, on a lock held too long or a line
 * that couldn't be read or written, before the round looks again.
 */
const LOOK_AGAIN_MS = 1_000;

/**
 * How far ahead of now a ticket may say it was last seen before it is
 * dropped, as a clock moved back or a line written by hand.
 */
const UNSEEN_TICKET_MS = 2 * 60_000;

/**
 * How long the line keeps what it remembers: a ticket still reading its
 * change while its process lives, a change's first ask, and a ticket a
 * newer ask replaced. Long enough for a session to reload and ask
 * again, and short enough that tickets a reload abandoned in a host
 * that runs for days don't pile up.
 */
const REMEMBERED_MS = 6 * 60 * 60_000;

/** What a machine reads short of for a round, as its room reads it. */
export interface RoomHeld {
	/** Every reading that is short, with its value and bar, for the answer. */
	readonly said: string;
	/** The names of the readings that are short, for the line to show. */
	readonly readings: readonly string[];
	/** Whether the reading is one that lifts by itself, as the CPU's does. */
	readonly passable: boolean;
}

/**
 * How many looks in a row may fail, on a lock held too long or a line
 * that can't be read or written, before the round gives up and says
 * why. One failed look is retried at the next, since a lock one
 * session holds a moment too long should not end a round.
 */
const FAILED_LOOKS_AT_MOST = 4;

/** One round's place in the line, as kept on disk. */
interface Ticket {
	/** Its own id, so two rounds of one process are told apart. */
	readonly id: string;
	/** Who asked, as the session. */
	readonly by: string;
	/** What it reads, as a change's label. */
	readonly change: string;
	/** The process asking, which keeps the ticket only while it lives. */
	readonly pid: number;
	/** When it took its place, in ISO form. */
	readonly askedAt: string;
	/** When its round last looked at the line, in ISO form. */
	readonly seenAt: string;
	/**
	 * What kind of round it is, such as a council or a critique, so a
	 * session's newer ask replaces only its own kind. A ticket an older
	 * install wrote has none, and replaces and is replaced by nothing.
	 */
	readonly kind?: string;
	/**
	 * Whether its round took its place at the ask and is still reading
	 * its change, so it has yet to start.
	 */
	readonly building?: boolean;
	/** Whom its start is owed to, when another asked for it. */
	readonly owed?: Owed;
}

/** Whom a round's start is owed to, so the line can tell them. */
export interface Owed {
	/** Who asked for the round, as their mesh address. */
	readonly asker: string;
	/** The id of the question that asked for it, answered by what is told. */
	readonly question?: string;
	/** When its start was promised by, in ISO form. */
	readonly promisedBy?: string;
}

/** A round whose start failed before it opened, as kept on disk. */
export interface FailedStart {
	/** Its ticket's id, or one of its own for a round that took none. */
	readonly id: string;
	readonly by: string;
	readonly change: string;
	readonly kind?: string;
	/** When it was asked, in ISO form. */
	readonly askedAt: string;
	/** When it failed, in ISO form. */
	readonly failedAt: string;
	/** The first line of why it failed. */
	readonly said: string;
	readonly owed?: Owed;
}

/** A place taken at the ask, which the round's wait for its start keeps. */
export interface HeldPlace {
	readonly id: string;
	readonly askedAt: string;
}

/** A start that happened, as kept on disk. */
interface Started {
	/** When, in ISO form. */
	readonly at: string;
	/** Who started it. */
	readonly by: string;
	/** What it reads. */
	readonly change: string;
	/** The ticket that took it, so a look that failed after taking it knows. */
	readonly ticket?: string;
	/**
	 * The start it replaced, kept so a look that finds its own start
	 * again can still give it back.
	 */
	readonly follows?: Omit<Started, "follows">;
}

/** The machine's line, as kept on disk. */
interface Line {
	readonly started?: Started;
	readonly waiting: readonly Ticket[];
	/** When each change still reading, or lately asked, was first asked about. */
	readonly firstAsked?: Readonly<Record<string, string>>;
	/** Tickets a newer ask replaced, with when, so their rounds can end. */
	readonly replaced?: Readonly<Record<string, string>>;
	/** Rounds whose start failed before they opened, newest last. */
	readonly failed?: readonly FailedStart[];
	/** What the line has told an asker, by what it told, with when. */
	readonly told?: Readonly<Record<string, string>>;
	/**
	 * The tickets whose start was given back unopened, with when, so a
	 * round refused once its wait was over is still kept as failed.
	 */
	readonly gaveBack?: Readonly<Record<string, string>>;
}

/**
 * How long a failed start stays in the line: a day, so an asker reading
 * the line the next morning still finds why. An ask again for the same
 * change by the same session and kind takes its place sooner.
 */
const FAILED_KEPT_MS = 24 * 60 * 60_000;

/** The most failed starts the line keeps, the newest. */
const FAILED_AT_MOST = 100;

/** Who is starting a council now, and on what. */
export interface StartClaim {
	/** The session asking. */
	readonly by: string;
	/** The change it reads, by label. */
	readonly change: string;
	/**
	 * What kind of round asks, such as a council, a stack or a critique.
	 * A newer ask replaces an older one of the same session, change and
	 * kind, never another kind's, which still takes its own start.
	 */
	readonly kind?: string;
	/**
	 * The place its round took at the ask, which its start keeps rather
	 * than taking another.
	 */
	readonly held?: HeldPlace;
	/** Whom the start is owed to, kept on the ticket. */
	readonly owed?: Owed;
	/**
	 * Tells the asker its start comes past the time it was promised by,
	 * called once for a ticket.
	 */
	readonly onLate?: (owed: Owed) => Promise<void>;
	/**
	 * Tells the asker of another round, owed to it, that the round's
	 * process ended before it started, called once for that round, by the
	 * look that kept it as failed. A start given none leaves such a round
	 * in the line for a look that can tell, until it is a day unseen.
	 */
	readonly onEnded?: (failed: FailedStart) => Promise<void>;
	/** How long after a failed look to look again; {@link LOOK_AGAIN_MS} unless given. */
	readonly lookAgainMs?: number;
	/** Whether a process still runs; a real check unless given. */
	readonly alive?: (pid: number) => boolean;
}

/** What taking a start answers. */
export interface CouncilStart {
	/** What the round's answer says of how it started, when a caller has something to say. */
	readonly said?: string;
	/** Why it starts nothing, when it was stopped before or as it started. */
	readonly cancelled?: string;
	/**
	 * Takes the start back, for a round refused once it has its start,
	 * so its refusal is kept as a start that never came.
	 */
	readonly release?: () => Promise<void>;
	/**
	 * Ties the start to the run its round opened, by id, where the start
	 * is held for the round until that run's folder comes.
	 */
	readonly named?: (runId: string) => Promise<void>;
	/**
	 * Tells the askers of rounds the look that took the start kept as
	 * failed, for the caller to run once its start is claimed: until then
	 * no reading of room sees the round, and a slow mesh would leave it
	 * unseen by the next start.
	 */
	readonly tellEnded?: () => Promise<void>;
}

/** Where the line is kept, beside the fixed slot older installs keep at `path`. */
function linePath(path: string): string {
	return join(dirname(path), LINE_FILE);
}

/**
 * Takes a round's start in the machine's record, kept beside `path`,
 * at once: whatever else is starting or running there, and whatever
 * the machine reads short of. Stopped by `signal` before or as it
 * looks, it says so in `cancelled` and leaves nothing in the line.
 */
export async function awaitCouncilStart(
	path: string,
	claim: StartClaim,
	signal?: AbortSignal,
): Promise<CouncilStart> {
	if (signal?.aborted === true) {
		return { cancelled: "It was stopped before it took a start." };
	}
	const at = linePath(path);
	await mkdir(dirname(at), { recursive: true });
	const asked = claim.held?.askedAt ?? new Date().toISOString();
	const ticket: Ticket = {
		// Random rather than counted, since a reload loads this module
		// again in the same process, and two copies would count alike.
		id: claim.held?.id ?? randomUUID(),
		by: claim.by,
		change: claim.change,
		pid: process.pid,
		askedAt: asked,
		seenAt: asked,
		...(claim.kind === undefined ? {} : { kind: claim.kind }),
		...(claim.owed === undefined ? {} : { owed: claim.owed }),
	};
	let failed = 0;
	for (;;) {
		let turn: Turn;
		try {
			turn = await takeTurn(at, ticket, claim);
		} catch (error) {
			// A lock another live round holds past the wait is a busy line,
			// not a broken one: on 24 November a round lost its place to it
			// with 67 in the line. Only a line that can't be read or written
			// counts against the round.
			if (!isLockHeld(error)) failed += 1;
			if (failed >= FAILED_LOOKS_AT_MOST) {
				// A place taken at the ask stays for `failPlace` to mark failed,
				// which it can't once its ticket is gone; any other leaves.
				if (claim.held === undefined) {
					await leave(at, ticket).catch(() => {
						// The line can't be written either; the ticket is dropped
						// by the next reader once its process ends.
					});
				}
				throw error;
			}
			try {
				await sleep(
					claim.lookAgainMs ?? LOOK_AGAIN_MS,
					undefined,
					signal === undefined ? {} : { signal },
				);
			} catch {
				// Only an abort rejects the timer: the round was given up
				// between two looks, which the answer says.
				await leave(at, ticket).catch(() => {
					// As above: the next reader drops it.
				});
				return { cancelled: STOPPED_SAID };
			}
			continue;
		}
		if ("replaced" in turn) {
			// Nothing of its own to leave: the newer ask holds its place.
			return { cancelled: REPLACED_SAID };
		}
		const { started, before } = turn;
		const ended = turn.ended ?? [];
		const tellEnded = async () => {
			for (const each of ended) {
				// Kept as failed under the lock that dropped it, so no other look
				// tells it again; a bus gone stale tells nobody.
				await claim.onEnded?.(each).catch(() => undefined);
			}
		};
		const release = () =>
			giveBack(at, ticket, started, before).catch(() => {
				// The start stands as taken, which is better than a refused
				// round's caller being cut off partway by a throw.
			});
		if (stoppedBy(signal)) {
			// Given up during the look that took the start: nothing is
			// started in its name, so the start goes back.
			await release();
			await tellEnded();
			return { cancelled: STOPPED_SAID };
		}
		if (promiseGone(claim.owed)) {
			// The line's own record keeps the telling to once.
			await tellLate(at, ticket, claim).catch(() => undefined);
		}
		// Not waited for: the history is only ever read afterwards.
		void recordStart(dirname(at), {
			ticket: ticket.id,
			by: ticket.by,
			change: ticket.change,
			...(ticket.kind === undefined ? {} : { kind: ticket.kind }),
			askedAt: asked,
			startAt: started.at,
			// From the start's own stamp, so the line reads as its two times:
			// how long the round took to read its change, mostly.
			waitedMs: Date.parse(started.at) - Date.parse(asked),
		}).catch(() => {
			// The history is for reading starts back afterwards; a round
			// whose line can't be appended to still starts.
		});
		// A look that took the start tells once its round has its claim, so
		// nothing it says can widen the window before the claim is written.
		return { release, ...(ended.length === 0 ? {} : { tellEnded }) };
	}
}

/**
 * Whether `signal` has been given up. A function, since the narrowing
 * from the check before the wait would otherwise say it never is.
 */
function stoppedBy(signal: AbortSignal | undefined): boolean {
	return signal?.aborted === true;
}

/** What one look at the line found. */
type Turn =
	| {
			/** The start taken. */
			readonly started: Started;
			/** The start it replaced, put back if the round is refused. */
			readonly before?: Started;
			/**
			 * Rounds owed to another whose process ended before they started,
			 * kept as failed by this look's write, for its round to tell.
			 */
			readonly ended?: readonly FailedStart[];
	  }
	/** A newer ask for its change took its place. */
	| { readonly replaced: true };

async function takeTurn(
	at: string,
	ticket: Ticket,
	claim: StartClaim,
): Promise<Turn> {
	return withFileLock(at, async () => {
		const now = Date.now();
		const seen = look(await readLine(at, now), {
			ticket,
			now,
			alive: claim.alive ?? isAlive,
			tells: claim.onEnded !== undefined,
		});
		if (seen.next !== undefined) await keep(at, seen.next);
		return seen.turn;
	});
}

/** What one look needs beside the line. */
interface LookAt {
	readonly ticket: Ticket;
	readonly now: number;
	readonly alive: (pid: number) => boolean;
	/**
	 * Whether its round can tell the asker of another round whose process
	 * ended, so the look may keep that round as failed.
	 */
	readonly tells: boolean;
}

/** What a look found, and the line to write back, when it changed. */
interface Look {
	readonly turn: Turn;
	readonly next?: Line;
}

/**
 * One look at `line` for a round: its start, and the line as it should
 * be kept. Pure, so it can be judged without a file. A round starts at
 * its look, whoever else is in the line.
 */
function look(line: Line, at: LookAt): Look {
	const { ticket, now } = at;
	if (line.started?.follows?.ticket === ticket.id) {
		// An earlier look took the start and failed on its way out, and
		// another round started since: it is started all the same, though
		// no longer the start to give back.
		return { turn: { started: line.started.follows } };
	}
	if (line.started?.ticket === ticket.id) {
		// An earlier look took the start and then failed on its way out:
		// it is started, not owed another.
		const { follows } = line.started;
		return {
			turn: {
				started: line.started,
				...(follows === undefined ? {} : { before: follows }),
			},
		};
	}
	if (line.replaced?.[ticket.id] !== undefined) {
		return { turn: { replaced: true } };
	}
	const replaced = remembered(line.replaced, now);
	const others = line.waiting.filter(
		(each) =>
			each.id !== ticket.id &&
			at.alive(each.pid) &&
			// A ticket seen in the future is a clock moved or a line written
			// by hand, and would otherwise stay for as long as its process
			// lives.
			Date.parse(each.seenAt) - now < UNSEEN_TICKET_MS &&
			now - Date.parse(each.seenAt) < REMEMBERED_MS,
	);
	// A round owed to another whose process ended never starts: a look
	// that can tell its asker keeps it as failed, and one that can't
	// leaves it for a look that can (F122 of #2510's third round: a host
	// restart dropped every such round untold). One its session asked
	// again for, which a live ask now holds, only goes: its asker's round
	// still comes, and is told nothing of a failure.
	const asksAgain = [ticket, ...others];
	const ended = line.waiting.filter(
		(each) =>
			each.id !== ticket.id &&
			each.owed !== undefined &&
			!at.alive(each.pid) &&
			now - Date.parse(each.seenAt) < FAILED_KEPT_MS &&
			!asksAgain.some((live) => live.id !== each.id && sameAsk(each, live)),
	);
	const lingering = at.tells ? [] : ended;
	const failing = at.tells ? ended.map((each) => endedStart(each, now)) : [];
	const firstAsked = remembered(line.firstAsked, now);
	// An older ask of this session's for the same change and kind gives
	// way now, once this one has read its change and starts.
	const older = others.filter((each) => sameAsk(each, ticket));
	for (const each of older) replaced[each.id] = new Date(now).toISOString();
	const still = others.filter((each) => !older.includes(each));
	let carried = carriedOn(line, now, ticket);
	if (failing.length > 0) {
		carried = {
			...carried,
			failed: [...(carried.failed ?? []), ...failing].slice(-FAILED_AT_MOST),
		};
	}
	const before = withoutFollows(line.started);
	const started: Started = {
		at: new Date(now).toISOString(),
		by: ticket.by,
		change: ticket.change,
		ticket: ticket.id,
		...(before === undefined ? {} : { follows: before }),
	};
	// Its change has had its start, so an ask after this one is asked
	// afresh rather than from this one's first ask.
	const { [ticket.change]: _started, ...asked } = firstAsked;
	// A start given back before is no longer its last word: this one
	// came, so a failure after it is no failed start.
	const { [ticket.id]: _givenBack, ...stillGivenBack } = carried.gaveBack ?? {};
	const { gaveBack: _gaveBack, ...carriedRest } = carried;
	return {
		turn: {
			started,
			...(before === undefined ? {} : { before }),
			...(failing.length === 0 ? {} : { ended: failing }),
		},
		next: {
			...remembering(
				{ started, waiting: [...still, ...lingering] },
				asked,
				replaced,
			),
			...carriedRest,
			...(Object.keys(stillGivenBack).length === 0
				? {}
				: { gaveBack: stillGivenBack }),
		},
	};
}

/** What a round whose process ended before it started says it failed of. */
const ENDED_SAID =
	"its session's process ended before it started, so nothing was started; ask again for a round.";

/** A round whose process ended before it started, kept as failed. */
function endedStart(ticket: Ticket, now: number): FailedStart {
	return {
		id: ticket.id,
		by: ticket.by,
		change: ticket.change,
		...(ticket.kind === undefined ? {} : { kind: ticket.kind }),
		askedAt: ticket.askedAt,
		failedAt: new Date(now).toISOString(),
		said: ENDED_SAID,
		...(ticket.owed === undefined ? {} : { owed: ticket.owed }),
	};
}

/** Whether two asks are one session's for the same change and kind. */
function sameAsk(
	a: Pick<Ticket, "by" | "change" | "kind">,
	b: Pick<Ticket, "by" | "change" | "kind">,
): boolean {
	return (
		a.by === b.by &&
		a.change === b.change &&
		a.kind !== undefined &&
		a.kind === b.kind
	);
}

/**
 * What a look keeps of the line's failed starts, what it has told and
 * which starts were given back, as of `now`: a failed start a day old
 * goes, and so does one that `joining`'s ask for the same change takes
 * the place of.
 */
function carriedOn(
	line: Line,
	now: number,
	joining?: Ticket,
): Pick<Line, "failed" | "told" | "gaveBack"> {
	const failed = (line.failed ?? []).filter(
		(each) =>
			now - Date.parse(each.failedAt) < FAILED_KEPT_MS &&
			(joining === undefined || !sameAsk(each, joining)),
	);
	const told = rememberedFor(line.told, now, FAILED_KEPT_MS);
	const gaveBack = rememberedFor(line.gaveBack, now, REMEMBERED_MS);
	return {
		...(failed.length === 0 ? {} : { failed }),
		...(Object.keys(told).length === 0 ? {} : { told }),
		...(Object.keys(gaveBack).length === 0 ? {} : { gaveBack }),
	};
}

/**
 * Takes a place in the line kept beside `path` for a round at its ask,
 * before its snapshot and diff are read, so a round that fails reading
 * them is still seen to have been asked. Its start keeps the place
 * (`StartClaim.held`).
 */
export async function takePlace(
	path: string,
	claim: Pick<StartClaim, "by" | "change" | "kind" | "owed">,
	alive: (pid: number) => boolean = isAlive,
): Promise<HeldPlace> {
	const at = linePath(path);
	await mkdir(dirname(at), { recursive: true });
	return await withFileLock(at, async () => {
		const now = Date.now();
		const line = await readLine(at, now);
		const asked = new Date(now).toISOString();
		const ticket: Ticket = {
			id: randomUUID(),
			by: claim.by,
			change: claim.change,
			pid: process.pid,
			askedAt: asked,
			seenAt: asked,
			building: true,
			...(claim.kind === undefined ? {} : { kind: claim.kind }),
			...(claim.owed === undefined ? {} : { owed: claim.owed }),
		};
		// A round owed to another stays though its process ended, for a
		// look to keep as failed and tell its asker of.
		const others = line.waiting.filter(
			(each) => alive(each.pid) || each.owed !== undefined,
		);
		const firstAsked = remembered(line.firstAsked, now);
		const replaced = remembered(line.replaced, now);
		// Placed as an older ask of this session's for the change was, but
		// beside it rather than in its place: the older one gives way only
		// at this one's first look, once it has read its change, so an ask
		// again that fails reading it leaves the first still waiting.
		const mine: Ticket = {
			...ticket,
			askedAt: earliest([
				asked,
				firstAsked[ticket.change],
				...others
					.filter((each) => sameAsk(each, ticket))
					.map((each) => each.askedAt),
			]),
		};
		await keep(at, {
			...remembering(
				{
					...(line.started === undefined ? {} : { started: line.started }),
					waiting: [...others, mine],
				},
				firstAsked,
				replaced,
			),
			...carriedOn(line, now, ticket),
		});
		return { id: mine.id, askedAt: mine.askedAt };
	});
}

/** A round whose start failed, as `failPlace` is told it. */
export interface FailingStart {
	/** The place it took at its ask, when it took one. */
	readonly held?: HeldPlace;
	readonly by: string;
	readonly change: string;
	readonly kind?: string;
	readonly owed?: Owed;
}

/**
 * Marks a round's start failed in the line kept beside `path`, with the
 * first line of `said`, taking its ticket out of those waiting: it
 * stays in the line as failed, for a day or until the same session asks
 * about the change again, rather than going without a trace. Answers
 * the failed start when this marked it, or nothing when it was marked
 * already, its place was taken by a newer ask, or it took a place that
 * no longer waits and whose start was not given back (its round
 * started, and failed after), so the asker is told once and only of a
 * start that never came.
 */
export async function failPlace(
	path: string,
	round: FailingStart,
	said: string,
): Promise<FailedStart | undefined> {
	const at = linePath(path);
	await mkdir(dirname(at), { recursive: true });
	return await withFileLock(at, async () => {
		const now = Date.now();
		const line = await readLine(at, now);
		const id = round.held?.id ?? randomUUID();
		if (line.replaced?.[id] !== undefined) return undefined;
		if ((line.failed ?? []).some((each) => each.id === id)) return undefined;
		const waits = line.waiting.some((each) => each.id === id);
		const gaveBack = line.gaveBack?.[id] !== undefined;
		if (round.held !== undefined && !waits && !gaveBack) return undefined;
		const failing: FailedStart = {
			id,
			by: round.by,
			change: round.change,
			...(round.kind === undefined ? {} : { kind: round.kind }),
			askedAt: round.held?.askedAt ?? new Date(now).toISOString(),
			failedAt: new Date(now).toISOString(),
			said: firstLineOf(said),
			...(round.owed === undefined ? {} : { owed: round.owed }),
		};
		const carried = carriedOn(line, now);
		const { failed: _failed, told: _told, gaveBack: _gaveBack, ...rest } = line;
		const { [id]: _marked, ...stillGivenBack } = carried.gaveBack ?? {};
		await keep(at, {
			...rest,
			...(carried.told === undefined ? {} : { told: carried.told }),
			...(Object.keys(stillGivenBack).length === 0
				? {}
				: { gaveBack: stillGivenBack }),
			waiting: line.waiting.filter((each) => each.id !== id),
			failed: [...(carried.failed ?? []), failing].slice(-FAILED_AT_MOST),
		});
		return failing;
	});
}

/**
 * Takes a place taken at the ask out of the line kept beside `path`,
 * for a round stopped on purpose before it opened: a stop is no failed
 * start, so it is kept as nothing and nobody is told.
 */
export async function leavePlace(path: string, held: HeldPlace): Promise<void> {
	const at = linePath(path);
	await mkdir(dirname(at), { recursive: true });
	await withFileLock(at, async () => {
		const line = await readLine(at);
		if (!line.waiting.some((each) => each.id === held.id)) return;
		await keep(at, {
			...line,
			waiting: line.waiting.filter((each) => each.id !== held.id),
		});
	});
}

/** The first line of `said`, trimmed, or a plain word when it has none. */
function firstLineOf(said: string): string {
	const first = said.split("\n").find((each) => each.trim() !== "");
	return first === undefined ? "It failed, saying nothing." : first.trim();
}

/** Whether the start owed has gone past the time it was promised by. */
function promiseGone(owed: Owed | undefined, now = Date.now()): boolean {
	if (owed?.promisedBy === undefined) return false;
	const by = Date.parse(owed.promisedBy);
	return Number.isFinite(by) && now > by;
}

/** What the line keeps to say it told an asker a promise had gone by. */
function lateKey(ticket: Ticket): string {
	return `late:${ticket.id}`;
}

/**
 * Tells the asker its start comes past its promise, once for its
 * ticket: the line keeps that it told, under its lock, so a round
 * looking again tells nobody twice.
 */
async function tellLate(
	at: string,
	ticket: Ticket,
	claim: StartClaim,
): Promise<void> {
	const owed = claim.owed;
	if (owed === undefined || claim.onLate === undefined) return;
	const key = lateKey(ticket);
	const newly = await withFileLock(at, async () => {
		const now = Date.now();
		const line = await readLine(at, now);
		if (line.told?.[key] !== undefined) return false;
		const carried = carriedOn(line, now);
		await keep(at, {
			...line,
			...carried,
			told: { ...carried.told, [key]: new Date(now).toISOString() },
		});
		return true;
	});
	if (newly) await claim.onLate(owed);
}

/**
 * The line with what it remembers: each waiting change's first ask,
 * folded into those remembered, and the tickets lately replaced.
 */
function remembering(
	line: Pick<Line, "started" | "waiting">,
	firstAsked: Record<string, string>,
	replaced: Record<string, string>,
): Line {
	const asked = { ...firstAsked };
	for (const each of line.waiting) {
		asked[each.change] = earliest([each.askedAt, asked[each.change]]);
	}
	return {
		...line,
		...(Object.keys(asked).length === 0 ? {} : { firstAsked: asked }),
		...(Object.keys(replaced).length === 0 ? {} : { replaced }),
	};
}

/** What `record` holds from the last {@link REMEMBERED_MS}, as a copy. */
function remembered(
	record: Readonly<Record<string, string>> | undefined,
	now: number,
): Record<string, string> {
	return rememberedFor(record, now, REMEMBERED_MS);
}

/** What `record` holds from the last `forMs`, as a copy. */
function rememberedFor(
	record: Readonly<Record<string, string>> | undefined,
	now: number,
	forMs: number,
): Record<string, string> {
	const kept: Record<string, string> = {};
	for (const [key, when] of Object.entries(record ?? {})) {
		const age = now - Date.parse(when);
		if (age < forMs && age > -forMs) kept[key] = when;
	}
	return kept;
}

/** The earliest of some ISO times, the first given when none is earlier. */
function earliest(times: readonly (string | undefined)[]): string {
	let first: string | undefined;
	for (const each of times) {
		if (each === undefined || !Number.isFinite(Date.parse(each))) continue;
		if (first === undefined || Date.parse(each) < Date.parse(first)) {
			first = each;
		}
	}
	return first ?? new Date().toISOString();
}

/** A start without the one it replaced, so the line never nests deeper. */
function withoutFollows(
	started: Started | undefined,
): Omit<Started, "follows"> | undefined {
	if (started === undefined) return undefined;
	const { follows: _replaced, ...rest } = started;
	return rest;
}

/**
 * Takes `ticket` out of the line, as a round given up between two
 * looks, along with any start a look took in its name and failed to
 * answer:
 * nothing starts for it, so the start before goes back.
 */
async function leave(at: string, ticket: Ticket): Promise<void> {
	await withFileLock(at, async () => {
		const line = await readLine(at);
		const waiting = line.waiting.filter((each) => each.id !== ticket.id);
		const started =
			line.started?.ticket === ticket.id ? line.started.follows : line.started;
		const { started: _was, ...rest } = line;
		await keep(
			at,
			started === undefined
				? { ...rest, waiting }
				: { ...rest, started, waiting },
		);
	});
}

/**
 * Takes back a start for a round refused once it had its start,
 * putting back the one before it while this is still the last. The
 * line keeps that it gave its start back either way, since a later
 * round's start can follow it before it is refused, and its refusal is
 * a failed start all the same (`failPlace`).
 */
async function giveBack(
	at: string,
	ticket: Ticket,
	started: Started | undefined,
	before: Started | undefined,
): Promise<void> {
	await withFileLock(at, async () => {
		const line = await readLine(at);
		const ours =
			started !== undefined &&
			line.started?.at === started.at &&
			line.started.ticket === ticket.id;
		const gaveBack = {
			...rememberedFor(line.gaveBack, Date.now(), REMEMBERED_MS),
			[ticket.id]: new Date().toISOString(),
		};
		if (!ours) {
			await keep(at, { ...line, gaveBack });
			return;
		}
		const { started: _taken, ...rest } = line;
		const given = { ...rest, gaveBack };
		await keep(
			at,
			before === undefined ? given : { ...given, started: before },
		);
	});
}

/**
 * Keeps the line at `at` whole, its places and records with it, in the
 * one file every install reads. A copy of the records kept beside it
 * for installs older than records, which reloading between runs retires
 * within a run, brought back what an install that knows them had
 * cleared (F3, F15 and F18 of #2510's fifth round).
 */
async function keep(at: string, line: Line): Promise<void> {
	const next = `${at}.${process.pid}.tmp`;
	await writeFile(next, `${JSON.stringify(line)}\n`);
	await rename(next, at);
}

/**
 * The line kept at `at`: empty when none is, or when what is there
 * can't be read or isn't a line.
 */
async function readLine(at: string, _now = Date.now()): Promise<Line> {
	// A line that can't be read or parsed lost whatever it held. The look
	// that reads it writes a whole line over it, so it heals rather than
	// failing every round on the machine.
	const garbled: Line = { waiting: [] };
	let text: string;
	try {
		text = await readFile(at, "utf8");
	} catch (error) {
		if (isMissing(error)) return { waiting: [] };
		// A machine short of descriptors or a disk that hiccupped may read
		// the line whole at the next look; writing over it now would lose
		// its places and its records, so the look fails and is retried.
		if (isPassing(error)) throw error;
		return garbled;
	}
	try {
		const parsed: unknown = JSON.parse(text);
		// Every line kept here holds a waiting list; anything else, `{}` or a
		// start that isn't one among them, is not a line this wrote.
		if (
			typeof parsed !== "object" ||
			parsed === null ||
			!("waiting" in parsed) ||
			!Array.isArray(parsed.waiting) ||
			("started" in parsed && !isStarted(parsed.started))
		) {
			return garbled;
		}
		const started =
			"started" in parsed && isStarted(parsed.started)
				? parsed.started
				: undefined;
		const waiting = parsed.waiting.filter(isTicket);
		const firstAsked =
			"firstAsked" in parsed ? timesIn(parsed.firstAsked) : undefined;
		const replaced =
			"replaced" in parsed ? timesIn(parsed.replaced) : undefined;
		const failed =
			"failed" in parsed && Array.isArray(parsed.failed)
				? parsed.failed.filter(isFailedStart)
				: [];
		const told = "told" in parsed ? timesIn(parsed.told) : undefined;
		const gaveBack =
			"gaveBack" in parsed ? timesIn(parsed.gaveBack) : undefined;
		return {
			...(started === undefined ? {} : { started }),
			waiting,
			...(firstAsked === undefined ? {} : { firstAsked }),
			...(replaced === undefined ? {} : { replaced }),
			...(failed.length === 0 ? {} : { failed }),
			...(told === undefined ? {} : { told }),
			...(gaveBack === undefined ? {} : { gaveBack }),
		};
	} catch {
		// Cut short or overwritten by hand: read as empty.
		return garbled;
	}
}

/**
 * Read errors that say nothing about the line, only about this moment:
 * a process or machine short of descriptors, or a call interrupted. EIO
 * and EBUSY are left out, since a disk or mount that answers so often
 * goes on answering so, and a line that can never be read must heal
 * rather than fail every round on the machine.
 */
const PASSING_READ_ERRORS: ReadonlySet<string> = new Set([
	"EMFILE",
	"ENFILE",
	"EAGAIN",
	"EINTR",
]);

/** Whether a read failed for a reason the next look may not meet. */
function isPassing(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		typeof error.code === "string" &&
		PASSING_READ_ERRORS.has(error.code)
	);
}

/** Whether a read failed only because nothing is kept there yet. */
function isMissing(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === "ENOENT"
	);
}

/**
 * The times a record kept in the line names, by key, leaving out any
 * that isn't one; nothing when it holds none, or isn't a record.
 */
function timesIn(value: unknown): Record<string, string> | undefined {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return undefined;
	}
	const times: Record<string, string> = {};
	for (const [key, when] of Object.entries(value)) {
		if (typeof when === "string" && Number.isFinite(Date.parse(when))) {
			times[key] = when;
		}
	}
	return Object.keys(times).length === 0 ? undefined : times;
}

function isStarted(value: unknown): value is Started {
	return (
		typeof value === "object" &&
		value !== null &&
		"at" in value &&
		typeof value.at === "string" &&
		Number.isFinite(Date.parse(value.at)) &&
		"by" in value &&
		typeof value.by === "string" &&
		"change" in value &&
		typeof value.change === "string" &&
		(!("ticket" in value) || typeof value.ticket === "string") &&
		(!("follows" in value) || isStarted(value.follows))
	);
}

function isTicket(value: unknown): value is Ticket {
	return (
		typeof value === "object" &&
		value !== null &&
		"id" in value &&
		typeof value.id === "string" &&
		"by" in value &&
		typeof value.by === "string" &&
		"change" in value &&
		typeof value.change === "string" &&
		"pid" in value &&
		typeof value.pid === "number" &&
		"askedAt" in value &&
		typeof value.askedAt === "string" &&
		Number.isFinite(Date.parse(value.askedAt)) &&
		"seenAt" in value &&
		typeof value.seenAt === "string" &&
		Number.isFinite(Date.parse(value.seenAt)) &&
		(!("kind" in value) || typeof value.kind === "string") &&
		(!("building" in value) || typeof value.building === "boolean") &&
		(!("owed" in value) || isOwed(value.owed))
	);
}

function isOwed(value: unknown): value is Owed {
	return (
		typeof value === "object" &&
		value !== null &&
		"asker" in value &&
		typeof value.asker === "string" &&
		(!("question" in value) || typeof value.question === "string") &&
		(!("promisedBy" in value) || typeof value.promisedBy === "string")
	);
}

function isFailedStart(value: unknown): value is FailedStart {
	return (
		typeof value === "object" &&
		value !== null &&
		"id" in value &&
		typeof value.id === "string" &&
		"by" in value &&
		typeof value.by === "string" &&
		"change" in value &&
		typeof value.change === "string" &&
		"askedAt" in value &&
		typeof value.askedAt === "string" &&
		"failedAt" in value &&
		typeof value.failedAt === "string" &&
		Number.isFinite(Date.parse(value.failedAt)) &&
		"said" in value &&
		typeof value.said === "string" &&
		(!("kind" in value) || typeof value.kind === "string") &&
		(!("owed" in value) || isOwed(value.owed))
	);
}

/** Whether a process with `pid` runs on this machine. */
function isAlive(pid: number): boolean {
	// Zero and below name a process group to kill(2), never one process.
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// EPERM means it runs under another user, which still counts as
		// running; only ESRCH says nothing holds the id.
		return (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			error.code === "EPERM"
		);
	}
}

const ROSTER_RUN =
	/^(?:council|stack|critique)-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})-\d+$/;

/**
 * When the roster round a transcripts folder is named for started, in
 * milliseconds, or nothing when the name is no roster round's.
 */
export function rosterStartOf(name: string): number | undefined {
	const parts = ROSTER_RUN.exec(name);
	if (parts === null) return undefined;
	const [, y, mo, d, h, mi, s, ms] = parts;
	const at = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`);
	return Number.isFinite(at) ? at : undefined;
}

/** What a round replaced by a newer ask for its change answers. */
const REPLACED_SAID =
	"It was replaced by a newer ask for this change from the same session, so nothing was started.";

/** What a round given up as it took its start answers. */
const STOPPED_SAID =
	"It was stopped as it took its start, so nothing was started.";

/**
 * The rounds on `change` whose start failed before they opened, as the
 * line kept beside `path` holds them, oldest first; none when it can't
 * be read this moment.
 */
export async function failedInLine(
	path: string,
	change: string,
	now = Date.now(),
): Promise<FailedStart[]> {
	try {
		const line = await readLine(linePath(path), now);
		return (carriedOn(line, now).failed ?? []).filter(
			(each) => each.change === change,
		);
	} catch {
		return [];
	}
}

/** The line's file name. */
const LINE_FILE = "line.json";

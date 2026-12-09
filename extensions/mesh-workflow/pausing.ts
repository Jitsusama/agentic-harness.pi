/**
 * Pause, Resume, Stop, Park, Close and Carry: what the person does to a
 * session from outside its window besides talk, through a steer's `act`.
 *
 * - Stop ends the run in progress at once; the session stays open and
 *   listening.
 * - Pause lets the run finish the turn it is on, tools and all, then
 *   ends it; until Resume, a talk or the person typing in the window,
 *   any other run that starts is ended as it starts, whatever started
 *   it, and the mesh hands its messages over without a turn.
 * - Resume clears the pause and has the session carry on; a talk or
 *   typing in the window does the same, its words being the turn.
 * - Park ends its process now if it is idle, or else once the turn it is
 *   on ends, as Pause waits, so it holds no memory; it stays held, and a
 *   message, a key or a window wakes it, as a park after an idle hour
 *   does (park-workflow). It is refused, saying why, where anything else
 *   holds it, where parking is off, or where neither a holder nor a host
 *   keeps it to wake it, since parking that one would only end it;
 *   mid-run, that is asked as it arrives and again before the turn is
 *   ended, so a refused Park leaves the run going. A talk, Resume, Stop, Pause, Close or Carry
 *   before it lands calls it off.
 * - Close ends the session for good, as /exit does: any run in progress
 *   is ended, then pi shuts down, so its record reads closed rather
 *   than lost and nothing offers it back unasked. Its quest, trees and
 *   what waits on the person stay as they are (the launcher's Close,
 *   VKCF3Z's ruling, 7 November).
 * - Carry takes the session's work to another machine, as the person
 *   does moving from one laptop to another: any run in progress is
 *   ended, every tree it holds and its own file are put in its quest's
 *   handover with a done file saying so (carrying.ts), and then it
 *   closes as Close does. A run that starts from then on is ended, so
 *   the file carried is the whole session. A carry that fails leaves it
 *   open, saying why, so nothing is lost. A Carry pressed while one is
 *   already under way, the person's or one the node ordered, is left to
 *   that one, which closes the session once it has carried: it neither
 *   ends a run nor stops the first from ending them, so a second press
 *   never lets a run start mid-carry.
 *
 * A run ended from here leaves away mode on (away-workflow): a steer
 * stopped it, not the person at the desk.
 *
 * A cell may hold a session or wake it too, by a Pause or a Resume its
 * address signs, as `/cell` sends through the node (Joel, 24 November:
 * "any interface i'm in should be directly engagable to a meaningful
 * level"). The node passes such a steer as it was said, so the address
 * is whom it claims, and a cell's steer is held within what the person
 * left (HBZALA and KP0L6A, 6 December): its Pause adds nothing to
 * theirs, its Resume lifts only a hold a cell put, and anyone else's
 * words end a cell's hold and never the person's pause. Each says who
 * signed it, in the window and a host's journal, and the peer keeps the
 * cell beside the pause, in presence as `pausedBy`.
 *
 * The pause itself is kept by the peer, in presence as `paused`, so it
 * outlasts a reload and the desktop shows it. A paused session is idle,
 * so it parks like any other, and its presence then says `parked` for
 * its state: the pause rides beside that as `paused: true`, with the
 * cell that held it, and the start that wakes it takes both up again.
 * Until 6 December a park lost the pause, the person's included, and
 * the first words that woke the session ran.
 *
 * A session that parks takes its inbox only as it starts again, so a
 * Stop pressed on a row still showing it under way was read on the next
 * wake and ended the run a key the person typed had begun (KP0L6A, 17
 * November). So a Stop written before the run in progress began is
 * dropped, as is a Pause written before the person last talked to it,
 * since a talk ends a pause, and a Park written before the person last
 * talked to it or before it last started here: a Park doesn't wake a
 * session already parked, so one left for it is read as a message wakes
 * it, and would park it again at once. Each is said in the window and
 * in a host's journal. A Pause left for a parked session with no talk since still
 * holds when it wakes, and from its start: a session takes its inbox
 * three seconds after it starts, so its start reads what waits there
 * first, and counts as paused until then where that leaves it paused
 * ({@link leavesPaused}). Writer and reader keep their own clocks, so a
 * steer within {@link CLOCKS_DIFFER_MS} of either moment still acts, as
 * does one with no time that can be read. A session made in the middle
 * of a run, as a reload makes one, knows no start for that run, so a
 * Stop then acts whatever its time.
 */

import { automatedHeader } from "../../lib/internal/automated.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import type { Steer, SteerAct } from "../../lib/mesh/steer.ts";
import { type HeldBy, heldAfter } from "../../lib/mesh/steer-held.ts";
import { isFromPerson } from "../../lib/mesh/steer-who.ts";
import {
	type CarriedClose,
	closeCarried,
	handingOver,
	stoppedRun,
	unhandedWindow,
} from "./carried-close.ts";
import type { HandOver } from "./in-place.ts";

/**
 * Why a Park is refused where no park watch answers: one starts only for
 * a person's session that a holder or a host keeps (park-workflow), and
 * parking any other would only end it.
 */
export const NOTHING_WAKES =
	"nothing here would wake it: neither a holder nor a host that parks one conversation alone keeps it, so parking it would only end it";

/** What pausing needs from its session. */
export interface PausingHost {
	/** The time now, in ms since the epoch, as Date.now gives it. */
	readonly now: () => number;
	/** Whether the session is between runs. */
	readonly idle: () => boolean;
	/** End the run in progress. */
	readonly abort: () => void;
	/** Whether it is paused, as its peer keeps it. */
	readonly paused: () => boolean;
	/**
	 * The cell whose steer holds it paused, as its peer keeps it; nothing
	 * while the person does, or while nothing does.
	 */
	readonly heldBy: () => string | undefined;
	/** Keep it paused or not, in its peer, and held by the cell `by` where one is. */
	readonly setPaused: (paused: boolean, by?: string) => void;
	/** Have the session carry on where it left off, told the cell `by` woke it where one did. */
	readonly carryOn: (by?: string) => void;
	/** Say on screen what the person did. */
	readonly tell: (text: string) => void;
	/** Say it in the host's journal too, where the session has one. */
	readonly journal: (text: string) => void;
	/**
	 * End the session, as /exit does, saying `by` asked; where `failed`
	 * is given, a close that fails throws or is told to it once it has,
	 * as a host's close does after this returns, and one that lands is
	 * told to `closed`.
	 */
	readonly close: (
		by: string,
		failed?: (error: unknown) => void,
		closed?: () => void,
	) => void;
	/** How long a carried close may take before it counts as failed (carried-close.ts). */
	readonly closeMs?: number;
	/**
	 * How its window hands itself to the session carried to `to`, where a
	 * holder of its own keeps it (carried-window.ts); else nothing.
	 */
	readonly carriedHandOver?: (to: string) => HandOver | undefined;
	/**
	 * Carry its work for the machine `to`, once its run has wound down,
	 * settling once its done file is written.
	 */
	readonly carry: (to: string) => Promise<void>;
	/** The machine a carry under way takes its work to, if one is. */
	readonly carryUnderWay: () => string | undefined;
	/**
	 * Why the code it runs keeps it from carrying, as a harness its install
	 * left long ago does (lib/internal/carry/current-code.ts), or nothing:
	 * asked before its run is ended, so a refusal costs the person no run.
	 */
	readonly behind?: () => string | undefined;
	/**
	 * What it holds that the machine `to` wouldn't take, said as why it
	 * can't go there (lib/internal/carry/room-takes.ts), or nothing:
	 * asked before its run is ended, so the person's session never ends
	 * here to arrive without the tree it was working in. Nothing at once
	 * where `to` is a machine nothing need be looked at for, which leaves
	 * that carry no wait before it is under way. A look that waits is
	 * itself under way, as {@link carryUnderWay} says it, until it
	 * settles: a Park or a second Carry landing in the wait finds it.
	 */
	readonly untakenBy?: (to: string) => Promise<string | undefined> | undefined;
	/**
	 * Park it now, idle time aside, as its park watch does once nothing
	 * holds it; answers why not.
	 */
	readonly park: () => string | undefined;
	/**
	 * What would refuse a park once its run settles, parking nothing, so a
	 * Park asked mid-run stops the run only where, as far as can be told
	 * before it settles, it will park.
	 */
	readonly parkable: () => string | undefined;
	/**
	 * Settles as work on what the session heard next ends, or answers
	 * nothing where none is under way. A Park waits on it, asking again
	 * until it answers nothing: the line is this session's to take and
	 * is handed over within seconds, where a refusal would call the
	 * person's Park off for good.
	 */
	readonly heard?: () => Promise<void> | undefined;
}

/**
 * How long a Park waits for what the session heard to be handed over.
 * One line takes about thirteen seconds at the most, the node asked
 * four times and the classifier twice; past this, lines kept coming,
 * and the park watch is asked and says why it won't.
 */
export const HEARD_WITHIN_MS = 30_000;

/** Pausing for one session. */
export interface Pausing {
	/**
	 * Whether it is paused now, or will be once it takes a pause that
	 * waits in its inbox as it starts.
	 */
	readonly paused: boolean;
	/**
	 * Whether steers waiting in its inbox as it starts leave it paused
	 * once taken: said as it starts, and unsaid once its first look has
	 * taken them. Words that reach it before then unsay it too.
	 */
	ahead(waits: boolean): void;
	/**
	 * The person did this from outside the window, in a steer `from`
	 * wrote, as the steer names its writer, at the ISO time `at` it says.
	 */
	act(act: Exclude<SteerAct, "carry">, from?: string, at?: string): void;
	/**
	 * The person carried it to the machine `to` from outside the window,
	 * in a steer `from` wrote: settles once it has carried and closed, or
	 * said why it couldn't.
	 */
	carry(to: string, from?: string): Promise<void>;
	/**
	 * The person talked to it, from the launcher or by typing in its
	 * window, at the ISO time `at` a steer says or now: a pause ends, and
	 * what they said is the turn. Words `from` anyone else end only a
	 * hold a cell put, and are no talk of the person's.
	 */
	talked(at?: string, from?: string): void;
	/** A run started: a paused session ends it at once. */
	started(): void;
	/** A turn ended, its tools done: a pause or park asked for mid-run lands. */
	turnEnded(): void;
	/** Its run settled, pi idle: a park asked for mid-run parks it. */
	settled(): void;
	/**
	 * Its carry said it never left, as where its node said the carry
	 * failed before anything started elsewhere: a run that starts is no
	 * longer stopped for a session that is closing.
	 */
	neverLeft(): void;
}

/** The cell a steer claims wrote it, or nothing where it claims the person or nobody. */
function cellOf(from: string | undefined): string | undefined {
	return isFromPerson(from) ? undefined : from?.toUpperCase();
}

/**
 * Whether steers waiting in a session's inbox, in the order written,
 * leave it paused once it takes them, by the rules `act` and `talked`
 * keep ({@link heldAfter}). It reads no times, so a steer pausing would
 * drop as stale counts here; a start that held a turn for one hands its
 * messages over all the same, to be read at the turn after.
 */
export function leavesPaused(
	waiting: readonly Pick<Steer, "act" | "from" | "ordered">[],
): boolean {
	let held: HeldBy;
	for (const one of waiting) held = heldAfter(one, held);
	return held !== undefined;
}

/**
 * What a session reads when a cell's steer wakes it from a cell's hold,
 * under the harness's own header, so nothing takes it for the person's
 * words.
 */
export function resumedBy(cell: string): string {
	return `${automatedHeader(`resumed by a steer ${cell} signed, not by the person, after a cell's steer held this session`)} Carry on where you left off.`;
}

/** Where a steer came from, as its writer signed it, for a host's journal. */
function steeredBy(from: string | undefined): string {
	return `from outside its window, steered by ${from === undefined || from === "" ? "a writer that didn't sign it" : from}`;
}

/**
 * How far apart a steer's writer's clock and this session's may be
 * before a steer written just after a moment reads as just before it:
 * the launcher writes on this machine, and the node brings steers from
 * machines it keeps in time.
 */
export const CLOCKS_DIFFER_MS = 2_000;

/** When a steer says it was written, in ms, or NaN when it doesn't say. */
function writtenAt(at: string | undefined): number {
	return at === undefined ? Number.NaN : Date.parse(at);
}

/** Pausing, as its peer last left it. */
export function createPausing(host: PausingHost): Pausing {
	let carrying = false;
	// When this session started here, before which a Park is stale.
	const began = host.now();
	// A Park asked for mid-run, by whom, to land once its run settles.
	let parking: { from: string | undefined } | undefined;
	// The close asked once carried, which says where this session's work
	// went though it couldn't close here, as each run it then stops says.
	let closing: CarriedClose | undefined;
	// Whether a Carry is at its carrying, between its latch and its close.
	let leaving = false;
	// Whether a pause waits in its inbox, unread, as it starts.
	let pauseAhead = false;
	// When the run in progress began, unknown until one begins here.
	let runBegan = Number.NEGATIVE_INFINITY;
	// When the person last talked to it, as their talk says.
	let talkedAt = Number.NEGATIVE_INFINITY;
	// A steer written before `moment`, beyond what clocks differ by.
	const before = (at: string | undefined, moment: number): boolean =>
		writtenAt(at) < moment - CLOCKS_DIFFER_MS;
	const dropped = (
		what: string,
		from: string | undefined,
		at: string | undefined,
		why: string,
	) => {
		// Said as a time and nothing else, since the steer's own word for
		// it is whatever its writer put there.
		const said = writtenAt(at);
		const when = Number.isNaN(said) ? "no time" : new Date(said).toISOString();
		const line = `${what} ${steeredBy(from)}, written at ${when}, was dropped: ${why}.`;
		host.tell(line);
		host.journal(line);
	};
	const refused = (from: string | undefined, why: string) => {
		const line = `A Park ${steeredBy(from)}, was refused: ${why}.`;
		// Each said whatever the other meets: the journal keeps it for a
		// window nobody watches.
		sayAnyway(() => host.tell(line));
		sayAnyway(() => host.journal(line));
	};
	const park = (from: string | undefined, since?: number) => {
		const asked = since ?? host.now();
		const heard =
			host.now() - asked < HEARD_WITHIN_MS ? host.heard?.() : undefined;
		if (heard !== undefined) {
			const held = { from };
			parking = held;
			if (since === undefined) {
				host.tell(
					"Parking from outside this window once a message it heard is handed over.",
				);
			}
			void heard.then(() => {
				// Called off since, or the line gave it a turn, which it
				// parks after as a Park asked mid-run does.
				if (parking !== held || !host.idle()) return;
				parking = undefined;
				park(from, asked);
			});
			return;
		}
		const why = host.park();
		if (why === undefined) {
			sayAnyway(() => host.journal(`Parked ${steeredBy(from)}.`));
			return;
		}
		refused(from, why);
	};
	// A Park waiting on its run, called off by what the person did since.
	const callOffPark = (by: string) => {
		if (parking === undefined) return;
		parking = undefined;
		host.tell(`The Park from outside this window is called off: ${by}.`);
	};
	const heldByCell = (cell: string, from: string | undefined) => {
		// The person's pause stands as it is, and stays theirs to lift.
		if (host.paused() && host.heldBy() === undefined) return;
		host.setPaused(true, cell);
		const line = host.idle()
			? `Held from outside this window by a steer ${cell} signed, until a Resume or a talk.`
			: `Holding from outside this window after the current turn, by a steer ${cell} signed, until a Resume or a talk.`;
		host.tell(line);
		sayAnyway(() => host.journal(`Held ${steeredBy(from)}.`));
	};
	const wokenByCell = (cell: string, from: string | undefined) => {
		if (!host.paused()) return;
		if (host.heldBy() === undefined) {
			const line = `A Resume ${steeredBy(from)}, was left: the person holds this session, and only they wake it, from the launcher, by a talk or by typing here.`;
			host.tell(line);
			sayAnyway(() => host.journal(line));
			return;
		}
		host.setPaused(false);
		host.tell(`Resumed from outside this window by a steer ${cell} signed.`);
		sayAnyway(() => host.journal(`Resumed ${steeredBy(from)}.`));
		// A hold that hadn't landed stopped nothing, so its run goes on
		// with nothing to carry on from.
		if (host.idle()) host.carryOn(cell);
	};
	return {
		get paused() {
			return host.paused() || pauseAhead;
		},
		ahead(waits) {
			pauseAhead = waits;
		},
		act(act, from, at) {
			// A cell holds or wakes, and does nothing else (lib/mesh/steer.ts).
			const cell = cellOf(from);
			if (cell !== undefined && act !== "pause" && act !== "resume") return;
			if (act === "stop" && !host.idle() && before(at, runBegan)) {
				dropped("A Stop", from, at, "it came before the run in progress began");
				return;
			}
			if (act === "pause" && before(at, talkedAt)) {
				dropped(
					"A Pause",
					from,
					at,
					"it came before the person last talked to this session",
				);
				return;
			}
			// A Park wakes nothing, so one left for a parked session is read
			// as it wakes: one that can't say when it was written may be that.
			if (act === "park" && Number.isNaN(writtenAt(at))) {
				dropped(
					"A Park",
					from,
					at,
					"it can't say when it was written, so it may be one left for this session before it woke",
				);
				return;
			}
			if (act === "park" && before(at, talkedAt)) {
				dropped(
					"A Park",
					from,
					at,
					"it came before the person last talked to this session",
				);
				return;
			}
			if (act === "park" && before(at, began)) {
				dropped("A Park", from, at, "it came before this session last started");
				return;
			}
			if (act === "park") {
				if (host.idle()) {
					park(from);
					return;
				}
				// Asked first, so a Park that would be refused never stops the
				// person's run for nothing.
				const why = host.parkable();
				if (why !== undefined) {
					refused(from, why);
					return;
				}
				parking = { from };
				host.tell("Parking from outside this window after the current turn.");
				return;
			}
			// A cell holds or wakes, and only within what the person left: its
			// pause adds nothing to theirs, and its resume never lifts theirs
			// (HBZALA and KP0L6A, 6 December). The address is whom the steer
			// claims, so the window and the journal say it as signed.
			if (cell !== undefined) {
				if (act === "pause") heldByCell(cell, from);
				else wokenByCell(cell, from);
				return;
			}
			// Any other act is the person's latest word on it.
			callOffPark(`a ${act[0]?.toUpperCase()}${act.slice(1)} came after it`);
			if (act === "close") {
				if (!host.idle()) host.abort();
				host.tell("Closed from outside this window.");
				host.close(`Close ${steeredBy(from)}`);
				return;
			}
			if (act === "stop") {
				host.setPaused(false);
				if (!host.idle()) host.abort();
				host.tell("Stopped from outside this window; listening.");
				return;
			}
			if (act === "pause") {
				host.setPaused(true);
				host.tell(
					host.idle()
						? "Paused from outside this window, until Resume or a talk."
						: "Pausing from outside this window after the current turn, until Resume or a talk.",
				);
				return;
			}
			if (!host.paused()) return;
			host.setPaused(false);
			host.tell("Resumed from outside this window.");
			host.carryOn();
		},
		talked(at, from) {
			// Words reached it, typed or taken from its inbox: what waited
			// there says for itself from here, as these do.
			pauseAhead = false;
			if (cellOf(from) !== undefined) {
				// Anyone else's words leave the person's pause, and when they
				// last talked, as they were. Those words start no run: they are
				// handed over with no turn (peer/steerer.ts), so a Park the
				// person asked stays asked too.
				if (host.paused() && host.heldBy() === undefined) {
					const line = `Words ${steeredBy(from)}, came while the person holds this session: they start no run, and wait to be read once the person resumes it.`;
					host.tell(line);
					sayAnyway(() => host.journal(line));
					return;
				}
				// They end a hold a cell put, which is said as its start was.
				const holder = host.heldBy();
				if (holder !== undefined) {
					host.setPaused(false);
					const line = `The hold a steer ${holder} signed put is ended by words ${steeredBy(from)}.`;
					host.tell(line);
					sayAnyway(() => host.journal(line));
				}
				callOffPark("words came for this session from outside its window");
				return;
			}
			const said = writtenAt(at);
			talkedAt = Math.max(talkedAt, Number.isNaN(said) ? host.now() : said);
			host.setPaused(false);
			callOffPark("the person talked to this session");
		},
		async carry(to, from) {
			// One under way may yet be refused, an ordered one by what it
			// finds, so this one is said as left, not promised a close, and
			// kept in the journal for a window nobody watches. Asked before
			// anything is looked at: the first Carry's own look is under way
			// too (the host looks under its hold), so a second finds it here.
			const other = host.carryUnderWay();
			if (other !== undefined) {
				const line = `A Carry to ${to} ${steeredBy(from)}, was left to the carry to ${other} already under way, which closes this session if it carries; if that one is refused, Carry again.`;
				host.tell(line);
				host.journal(line);
				return;
			}
			const behind = host.behind?.();
			if (behind !== undefined) {
				host.tell(
					`This session's work couldn't be carried to ${to}, so it stays open: ${behind}.`,
				);
				return;
			}
			// The one wait before anything is touched. A run that starts
			// during it is ended below, as one already under way is.
			let untaken: string | undefined;
			try {
				const looking = host.untakenBy?.(to);
				if (looking !== undefined) untaken = await looking;
			} catch (error) {
				untaken = `what it holds couldn't be looked at: ${messageOf(error)}`;
			}
			if (untaken !== undefined) {
				host.tell(
					`This session's work couldn't be carried to ${to}, so it stays open: ${untaken}.`,
				);
				return;
			}
			callOffPark("a Carry came after it");
			carrying = true;
			leaving = true;
			if (!host.idle()) host.abort();
			host.tell(
				`Carrying this session's work to ${to}, from outside this window.`,
			);
			try {
				await host.carry(to).finally(() => {
					leaving = false;
				});
			} catch (error) {
				carrying = false;
				host.tell(
					`This session's work couldn't be carried to ${to}, so it stays open: ${error instanceof Error ? error.message : String(error)}`,
				);
				return;
			}
			host.tell(`Carried to ${to}; closing.`);
			closing = closeCarried({
				to,
				close: (failed, closed) =>
					host.close(`a carry to ${to} ${steeredBy(from)}`, failed, closed),
				// Kept in the journal too, for a window nobody watches.
				unclosed: (why) => {
					const line = `Carried to ${to}, but it couldn't close here: ${why}. Each run here is stopped, so the two never both work.`;
					sayAnyway(() => host.tell(line));
					sayAnyway(() => host.journal(line));
				},
				closedLate: () => {
					const line = `Carried to ${to}, and it closed here after all.`;
					sayAnyway(() => host.tell(line));
					sayAnyway(() => host.journal(line));
				},
				unhanded: (why) => {
					const line = unhandedWindow(to, why);
					sayAnyway(() => host.tell(line));
					sayAnyway(() => host.journal(line));
				},
				...(host.closeMs === undefined ? {} : { closeMs: host.closeMs }),
				...handingOver(host.carriedHandOver, to),
			});
		},
		neverLeft() {
			// A Carry under way looks at the mark of the one before it, which
			// is the one that never left: its own latch stays.
			if (!leaving) carrying = false;
			closing?.neverLeft();
			closing = undefined;
		},
		started() {
			runBegan = host.now();
			if (!host.paused() && !carrying) return;
			const goneTo = closing?.goneTo();
			if (goneTo !== undefined) sayAnyway(() => host.tell(stoppedRun(goneTo)));
			host.abort();
		},
		turnEnded() {
			// Asked again as the run would be stopped, since the run itself
			// may have come to hold it: a hold it sent, work it led, text typed.
			const why =
				parking !== undefined && !host.idle() ? host.parkable() : undefined;
			if (parking !== undefined && why !== undefined) {
				const { from } = parking;
				parking = undefined;
				refused(from, why);
			}
			if ((host.paused() || parking) && !host.idle()) host.abort();
		},
		settled() {
			if (parking === undefined) return;
			const { from } = parking;
			parking = undefined;
			park(from);
		},
	};
}

/** Runs `say`, which a stale screen or journal may throw from, regardless. */
function sayAnyway(say: () => void): void {
	try {
		say();
	} catch {
		// Nothing more can say it; the run is still stopped.
	}
}

/**
 * A carry an orchestrator orders, or this machine's node chooses: the
 * steer `ordered-carry`. For an orchestrator, the mycelium node writes it
 * only once it has proved, from its own record, that the session asking
 * orchestrates this one's quest, stamping `by` with
 * the orchestrator's address (mycelium's PROTOCOL.md, A Carry an
 * Orchestrator Orders). The node also writes it for a carry it chose
 * itself to ease its stalled machine, stamping `by` with
 * `node@<machine>`, which this machine takes only as its own node's
 * name. A carry the session asked of itself is stamped with the address
 * it goes by (A Session Carrying Itself, there), and said as its own asking,
 * never as an order. It is never the person's Carry (pausing.ts), and
 * nothing that trusts the person's carry reads it: lib/mesh/steer.ts
 * keeps it apart from every act.
 *
 * ISXEG8 ruled on 15 November that an agent may order a carry on five
 * conditions; this is the session's part of the fourth. It carries only
 * when nothing of its own would be lost: no background job out (a work
 * push moved to the background is one), no lease held by it or its
 * hands, no rebase halted part-way in a tree it holds, no tree the room
 * it would go to doesn't take, by its name or by the room's own word in
 * the order (lib/internal/carry/room-takes.ts), no message waiting, no
 * prompt open for the person, no words typed and unsent.
 * Any of those refuses at once, the run under way untouched. A run under
 * way alone is let finish the turn it is on, as Pause does, and any other
 * run that starts meanwhile is ended; once it has ended, what holds is
 * looked at again, a run's own leases now counting too. A run that
 * doesn't end within {@link ORDERED_WAIT_MS} refuses, as does a carry
 * that fails. Every refusal says why, writes it where mycelium reads it
 * (lib/internal/carry/ordered.ts), and leaves the session working: a run
 * it ended is taken up again, by an order taken since if one is, and
 * not while another carry takes the session. A person's Carry that
 * then fails leaves that run for the person, who pressed it, to start
 * again. A second carry while one is under way, or
 * while a refusal stamped as it was asked is being written, is said on
 * screen alone, leaving the refusal file to the carry before it.
 *
 * Carried, it closes as the person's Carry does, saying in its journal
 * who ordered, chose or asked it and why, only an order as an order,
 * and ends any run that starts before it has closed, leaving any
 * later order. Background commands that only wait
 * (lib/internal/priority/only-waits.ts) claim no lease, so they don't
 * refuse it: the close stops them, and a note written into the
 * conversation before it is carried names them, so it reads on arrival
 * what to start again.
 *
 * From the moment it is taken until it is refused, or, carried, until
 * its close lands, it holds the doors that would end the session's
 * process unasked (`hold`, lib/internal/carry/under-way.ts), let go
 * only while a seat is asked to start again first: the run it waits
 * out and the holds it looks at again leave the session idle, and a
 * park in that gap would end it with nothing written for its node;
 * carried, a door or a second carry before the close would end or
 * carry a session whose work is already elsewhere. A refusal lets go
 * as it begins, since it carries nothing: a park or restart while it
 * is written can lose it, taken over turning away a person's Carry.
 *
 * A stale context throws on every read. Whatever throws before an order
 * has said how it went, the hold taken included, refuses it; what
 * throws once it has, refused or carried, is only said. What is said on
 * screen, and the run taken up again, never stop a refusal being
 * written.
 */

import { readFile } from "node:fs/promises";
import type {
	EventBus,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { automatedText } from "../../lib/internal/automated.ts";
import {
	behindItsInstall,
	unreadBehind,
} from "../../lib/internal/carry/current-code.ts";
import { handoverOf } from "../../lib/internal/carry/handover.ts";
import { messageOf } from "../../lib/internal/carry/message.ts";
import { writeRefused } from "../../lib/internal/carry/ordered.ts";
import type { CarryHold } from "../../lib/internal/carry/under-way.ts";
import { packageRoot } from "../../lib/internal/fence/installed-only.ts";
import { thisMachineOff } from "../../lib/internal/machine/machine.ts";
import { wholeWait } from "../../lib/internal/priority/only-waits.ts";
import { questLoadedIn } from "../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import {
	type StartAgainAnswer,
	startAgainFirst,
	wentUnreloaded,
} from "../../lib/internal/reload/start-again.ts";
import { allOf } from "../../lib/internal/session/free.ts";
import { sessionAddress } from "../../lib/mesh/address.ts";
import type { Board } from "../../lib/mesh/lease.ts";
import {
	machineRecordUnread,
	nodeMachine,
	type OrderedCarry,
} from "../../lib/mesh/steer-who.ts";
import {
	type CarriedClose,
	closeCarried,
	handingOver,
	stoppedRun,
	unhandedWindow,
} from "./carried-close.ts";
import type { HandOver } from "./in-place.ts";
import { leasesHolding, treesHolding } from "./leases/holding.ts";
import { holdsOf } from "./moving.ts";

export type { OrderedCarry } from "../../lib/mesh/steer-who.ts";

/**
 * How long an ordered carry waits for the run under way to end before it
 * refuses: ten minutes, inside the quarter hour mycelium waits for a
 * carry in all, so the node hears the refusal before it gives up.
 */
export const ORDERED_WAIT_MS = 10 * 60_000;

/** Said after how far behind a session is, where no follower was left to ask. */
const NOTHING_FOLLOWS =
	"nothing follows its install any more to reload it first";

/** How often a waiting ordered carry looks at whether the run has ended. */
const ORDERED_LOOK_MS = 500;

/** How long a refusal may take to write before it is given up. */
export const REFUSE_WRITE_MS = 30_000;

/**
 * An ordered carry in words, by whoever chose it: an orchestrator's
 * order, or this machine's node's own choice or the session's asking,
 * marked so by its inbox or stamped `own`, neither said as an order.
 */
function wordsOf(
	ordered: OrderedCarry,
	own: string | undefined,
): { readonly a: string; readonly as: string; readonly opens: string } {
	if (ordered.itself || ordered.by.toUpperCase() === own) {
		return {
			a: `a carry to ${ordered.to} it asked of itself`,
			as: "as it asked itself",
			opens: `This session asked to be carried to ${ordered.to}`,
		};
	}
	const node = nodeMachine(ordered.by);
	if (node === undefined) {
		return {
			a: `an ordered carry to ${ordered.to} by ${ordered.by}`,
			as: `as ${ordered.by} ordered`,
			opens: `${ordered.by} ordered this session carried to ${ordered.to}`,
		};
	}
	const whose = `the mycelium node on ${node}`;
	return {
		// Turned down as it was taken, it may be no node's here, so it is
		// only said to come from one.
		a:
			ordered.refused === undefined
				? `a carry to ${ordered.to} that ${whose} chose`
				: `a carry to ${ordered.to} said to come from ${whose}`,
		as: `as ${whose} chose`,
		opens: `The mycelium node on ${node} chose to carry this session to ${ordered.to}`,
	};
}

/**
 * The end of the millisecond `ordered`'s steer was put in, which its
 * name floors: its node read the carry's start before it put the
 * steer, so this is after that start whatever either clock does
 * since. Nothing where the steer's name gave no time.
 */
function putEnd(ordered: OrderedCarry): Date | undefined {
	return ordered.put === undefined
		? undefined
		: new Date(ordered.put.getTime() + 1);
}

/** `words` with its first letter in capitals, to open a line. */
function opening(words: string): string {
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A background job running as a carried session closes. */
export interface StoppingJob {
	/** As the job list names it, cut short where its command is long. */
	readonly label: string;
	/**
	 * Judged a wait by its whole command as it was handed off; false for
	 * one that runs no command, a fleet or a round, and left out where
	 * only its label can tell.
	 */
	readonly waits?: boolean;
}

/** What an ordered carry needs from its session. */
export interface OrderedCarryHost {
	/** Whether the session is between runs. */
	readonly idle: () => boolean;
	/** End the run in progress. */
	readonly abort: () => void;
	/**
	 * What keeps it from the machine `going` names, judged with that
	 * machine's word where its order holds one, besides a run under way;
	 * `runEnded` once the run has ended, when its own leases count too.
	 */
	readonly holds: (
		runEnded: boolean,
		going: Pick<OrderedCarry, "to" | "takes">,
	) => Promise<string | undefined>;
	/**
	 * Hold the doors that would end the session's process unasked for a
	 * carry to `to` (lib/internal/carry/under-way.ts), until the answer's
	 * release, or, once carried, while the session closes.
	 */
	readonly hold: (to: string) => DoorsHeld;
	/**
	 * Carry its work as `ordered` asks, judged by the word it holds as
	 * `holds` is, settling once it is carried, its done file saying when
	 * it is written and no time before `notBefore`.
	 */
	readonly carry: (ordered: OrderedCarry, notBefore?: Date) => Promise<void>;
	/**
	 * Say why it refused where mycelium reads it, in this machine's
	 * handover beside its done file, whoever chose the carry. Stamped
	 * `at`, whenever it is written.
	 */
	readonly refuse: (why: string, at: Date) => Promise<void>;
	/** Say on screen what happened. */
	readonly tell: (text: string) => void;
	/**
	 * Keep a line in the host's journal, for a conversation nobody
	 * watches; plain pi keeps none.
	 */
	readonly journal?: (text: string) => void;
	/**
	 * Whether a carry of this session is under way besides this
	 * ordering's, as a person's Carry is once a refusal has let go.
	 */
	readonly carrying?: () => boolean;
	/**
	 * End the session, as /exit does, saying `by` asked; a close that
	 * fails throws, or is told to `failed` once it has, as a host's close
	 * does after this returns, and one that lands is told to `closed`.
	 */
	readonly close: (
		by: string,
		failed: (error: unknown) => void,
		closed: () => void,
	) => void;
	/** How long its close may take before it counts as failed (carried-close.ts). */
	readonly closeMs?: number;
	/**
	 * How its window hands itself to the session carried to `to`, where a
	 * holder of its own keeps it (carried-window.ts); else nothing.
	 */
	readonly carriedHandOver?: (to: string) => HandOver | undefined;
	/**
	 * Ask the seat to start again now on the harness its node laid
	 * (lib/internal/reload/start-again.ts), `back` run just before it
	 * quits, and `behind` how far behind its install the first look
	 * found it, where too far, or why that couldn't be read. It is
	 * asked only where `followed` says something does, or isn't given.
	 */
	readonly again?: (
		back: () => void,
		behind?: string,
	) => Promise<StartAgainAnswer | undefined> | undefined;
	/** Whether something follows its install, read once as an order's first look begins. */
	readonly followed?: () => boolean;
	/**
	 * Why the session is too far behind its install to go as it is
	 * (lib/internal/carry/current-code.ts), this package's by default,
	 * read once at the first look: refused with there where nothing
	 * follows, and otherwise once what follows was asked to reload it
	 * first and the session stays, where its run doesn't end for that,
	 * or where nothing follows any more by the time it would be asked.
	 */
	readonly behind?: () => string | undefined;
	/** Why that can't be read, read with it: refuses nothing, asks a reload. */
	readonly unread?: () => string | undefined;
	/** Start a turn with these words, to take up a run it ended. */
	readonly carryOn: (text: string) => void;
	/**
	 * The background jobs running as the session closes; only those judged
	 * waits by their whole command, or whose labels read whole as waits,
	 * are named as stopped.
	 */
	readonly stopping?: () => readonly StoppingJob[];
	/** Write words into the conversation, carried with it, starting no turn. */
	readonly note?: (text: string) => void | Promise<void>;
	/** The session's id: a carry stamped with its address is its own, as a marked one is. */
	readonly session: () => string | undefined;
	readonly waitMs?: number;
	readonly lookMs?: number;
	/** How long a refusal may take to write before it is given up. */
	readonly refuseMs?: number;
	readonly now?: () => number;
	readonly sleep?: (ms: number) => Promise<void>;
}

/** Ordered carries for one session. */
export interface OrderedCarrying {
	/**
	 * A carry an orchestrator ordered or this machine's node chose:
	 * settles once carried or refused, or once the seat is leaving to
	 * start again first, where `back` puts the order where that start
	 * takes it up, saying whether it ended a run to go.
	 */
	order(ordered: OrderedCarry, back?: (ended: boolean) => void): Promise<void>;
	/** A run started: one is ended while a carry is under way. */
	started(): void;
	/** A turn ended, its tools done: the run waited on is ended. */
	turnEnded(): void;
	/** Its carry said it never left: it takes runs and orders again. */
	neverLeft(): void;
}

/** The doors an order holds, as {@link OrderedCarryHost.hold} takes them. */
export interface DoorsHeld {
	/** Let them go, unless carried; a second call does nothing. */
	readonly release: () => void;
	/** Carried: kept while the session closes, through any release. */
	readonly carried: () => void;
}

/**
 * One order taken: the doors it holds, whether it ended a run, and
 * whether it has said how it went, by a refusal or by carrying, which
 * no later throw then says again.
 */
interface Taken {
	held: DoorsHeld;
	ended: boolean;
	settled: boolean;
}

/** Doors not yet held, as an order is before its hold is taken. */
const NO_DOORS: DoorsHeld = {
	release: () => undefined,
	carried: () => undefined,
};

/** Ordered carries, none under way. */
export function createOrderedCarrying(host: OrderedCarryHost): OrderedCarrying {
	const now = host.now ?? Date.now;
	const sleep =
		host.sleep ??
		((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
	const waitMs = host.waitMs ?? ORDERED_WAIT_MS;
	const lookMs = host.lookMs ?? ORDERED_LOOK_MS;
	const refuseMs = host.refuseMs ?? REFUSE_WRITE_MS;
	const behind = host.behind ?? (() => behindItsInstall(packageRoot()));
	const unread = host.unread ?? (() => unreadBehind(packageRoot()));
	const carryOf = (ordered: OrderedCarry) => {
		const session = host.session();
		return wordsOf(ordered, session && sessionAddress(session));
	};
	// The order under way, whose runs are ended while it is.
	let underWay: Taken | undefined;
	// Whether this session was carried, so it is closing: a later order
	// is left, and a run that starts is ended.
	let carried = false;
	// The run an order ended that waits to be taken up, with the order
	// that ended it and why that one couldn't go: taken up once, by the
	// first refusal to finish with no order under way, however many
	// orders ended runs while their refusals were written, and said as
	// the order's that ended the newest.
	let owed:
		| { readonly ordered: OrderedCarry; readonly why: string }
		| undefined;
	// Whether a refusal stamped as it was asked is being written, while
	// which a carry is said on screen alone, since its node may read that
	// refusal as its own. One stamped from its steer's name is older than
	// any carry begun since, so carries come through while it is written.
	let refusing = false;
	// The close asked once carried, which says where this session's work
	// went though it couldn't close here, as each run it then stops says,
	// so none is stopped unexplained.
	let closing: CarriedClose | undefined;

	// Said on screen, never stopping what it goes with: a stale screen
	// throws, and a refusal or a carry must still be written.
	const say = (text: string) => {
		try {
			host.tell(text);
		} catch {
			// The screen is gone; what it said is written where it matters.
		}
	};
	// Said on screen and kept in the host's journal, for a conversation
	// nobody watches; neither stops what it goes with.
	const sayAndKeep = (text: string) => {
		say(text);
		try {
			host.journal?.(text);
		} catch {
			// A journal that can't be written leaves the screen to say it.
		}
	};

	const end = () => {
		if (underWay) underWay.ended = true;
		host.abort();
	};

	const refuse = async (taken: Taken, ordered: OrderedCarry, why: string) => {
		// Its node counts any refusal no older than the carry it began, and
		// began it before it put the steer, so a refusal stamped at the end
		// of that millisecond (a name floors it) is never a later carry's,
		// however late it is written. One whose steer's time can't be told,
		// or is named later than now, which no node's steer is, is stamped
		// as it is asked for, so no name can date a refusal ahead.
		const asked = now();
		const end = putEnd(ordered);
		const stamp =
			end !== undefined && end.getTime() <= asked + 1 ? end : undefined;
		const stamped = stamp !== undefined;
		const at = stamp ?? new Date(asked);
		taken.settled = true;
		if (taken.ended) owed = { ordered, why };
		if (underWay === taken) underWay = undefined;
		// Refused, it carries nothing, so it holds nothing while its refusal
		// is written: a later order, or a person's Carry, would otherwise be
		// turned away by a carry that isn't happening.
		taken.held.release();
		say(
			`This session refused ${carryOf(ordered).a}: ${why}. It stays here, working.`,
		);
		if (!stamped) refusing = true;
		// One not written in time is given up, as one that fails is, so it
		// never turns away every later carry; landing late, it reads as its
		// own carry's by its stamp, and replaces no newer refusal.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<"late">((done) => {
			timer = setTimeout(() => done("late"), refuseMs);
		});
		try {
			const written = await Promise.race([host.refuse(why, at), late]);
			if (written === "late") {
				say(
					`Its refusal wasn't written where mycelium reads it within ${refuseMs / 1000} s; it may still land there, or the carry waits out its time there.`,
				);
			}
		} catch (error) {
			say(
				`Its refusal couldn't be written where mycelium reads it, so the carry waits out its time there: ${messageOf(error)}`,
			);
		} finally {
			clearTimeout(timer);
			if (!stamped) refusing = false;
		}
		// Whether its refusal was written, late or not at all, a run an
		// order ended is taken up again, once, unless the session is carried
		// since and closing, or another carry is taking it: told to carry on,
		// it would write into the conversation being carried that nothing
		// was. An order taken since takes it up in its turn, if it refuses
		// too, since it ends no run of its own on a session already idle; a
		// refusal that finished first has taken it up already.
		const debt = owed;
		if (debt === undefined || carried || underWay !== undefined) return;
		owed = undefined;
		if (host.carrying?.() === true) {
			say(
				"The run it ended isn't taken up: a carry begun since is taking this session.",
			);
			return;
		}
		try {
			// Headed as automated, so a host starting runs never counts it as Joel's.
			host.carryOn(
				automatedText(
					"a carry couldn't go",
					`${opening(carryOf(debt.ordered).a)} ended this run to go, then couldn't: ${debt.why}. Nothing was carried; carry on where you left off.`,
				),
			);
		} catch (error) {
			say(`The run it ended couldn't be taken up: ${messageOf(error)}`);
		}
	};

	/** Waits for the run under way to end, answering whether it did. */
	const runEnds = async () => {
		const until = now() + waitMs;
		while (!host.idle()) {
			if (now() >= until) return false;
			await sleep(lookMs);
		}
		return true;
	};

	/**
	 * Takes back a note naming `noted` as stopped, once the carry that
	 * would have stopped them didn't go: they still run here.
	 */
	const unsay = async (ordered: OrderedCarry, noted: readonly string[]) => {
		try {
			await host.note?.(
				automatedText(
					"a carry didn't go",
					`${opening(carryOf(ordered).a)} didn't go, so the background commands named as stopped still run here: ${noted.join("; ")}.`,
				),
			);
		} catch {
			// The refusal still goes and says nothing was carried, which
			// matters more than taking the note back.
		}
	};

	/** Carries a taken order, or refuses it, saying why. */
	const carryOrdered = async (
		taken: Taken,
		ordered: OrderedCarry,
		back?: (ended: boolean) => void,
	): Promise<void> => {
		taken.held = host.hold(ordered.to);
		// Both read once, before anything is waited on: a follower that
		// starts or stops while the holds are read changes neither, and a
		// bar passed since refuses nothing. Where something follows, it is
		// asked to reload first, as it is where its lag can't be read.
		const follows = host.followed?.() === true;
		const lagged = behind();
		const doubt = lagged === undefined ? unread() : undefined;
		const before = allOf([
			await host.holds(false, ordered),
			follows ? undefined : lagged,
		]);
		if (before !== undefined) return refuse(taken, ordered, before);
		if (!host.idle()) {
			say(
				`${carryOf(ordered).opens}, for ${ordered.why}: letting the turn under way end first.`,
			);
		}
		if (!(await runEnds())) {
			const unended = `its run didn't end within ${waitMs / 1000} s`;
			return refuse(
				taken,
				ordered,
				lagged === undefined
					? unended
					: `${lagged}; ${unended} for it to reload first`,
			);
		}
		const after = await host.holds(true, ordered);
		if (after !== undefined) return refuse(taken, ordered, after);
		// A seat on another harness than its node laid starts again on that
		// one first, where it can, and its start takes the order up. It is
		// asked with its doors let go: a start waits on a carry's hold.
		if (back && host.again && host.followed?.() !== false) {
			taken.held.release();
			const put = () => back(taken.ended);
			const carry = opening(carryOf(ordered).a);
			const went = await startAgainFirst(host.again, put, carry, lagged, doubt);
			if (went.say !== undefined) sayAndKeep(went.say);
			// It stays on a harness its install left too long ago to go on.
			if (went.refuse !== undefined) {
				return refuse(taken, ordered, went.refuse);
			}
			if (went.leaving) {
				// Its node waits on for the start, so nothing is refused or said
				// carried; a seat whose quit didn't hold takes the order again.
				taken.settled = true;
				return;
			}
			taken.held = host.hold(ordered.to);
			const since = await host.holds(true, ordered);
			if (since !== undefined) return refuse(taken, ordered, since);
		} else if (lagged === undefined) {
			if (doubt !== undefined) sayAndKeep(wentUnreloaded(doubt));
		} else return refuse(taken, ordered, `${lagged}; ${NOTHING_FOLLOWS}`);
		// A fleet or a round is carried with it, not stopped, and one known
		// only by a label cut short can't be told a wait, so neither is named.
		const stopping = (host.stopping?.() ?? [])
			.filter(
				(job) =>
					job.waits === true ||
					(job.waits === undefined && wholeWait(job.label)),
			)
			.map((job) => job.label);
		let noted: readonly string[] = [];
		try {
			if (stopping.length > 0) {
				await host.note?.(
					automatedText(
						"a carry stopped background commands",
						`${opening(carryOf(ordered).a)} stopped ${stopping.length === 1 ? "a background command that" : `${stopping.length} background commands that`} only waited, as the session closed here:\n${stopping.map((label) => `- ${label}`).join("\n")}\nThe session now runs on ${ordered.to}: start again there any you still need, minding that one watching this machine's files or units finds them only here.`,
					),
				);
				noted = stopping;
			}
			// A refusal is of one order, so it is dated at that order; a
			// done file says the session left, which is so for any carry
			// its node began before it was written, so it is dated then,
			// and at its order only where the clock stands before that.
			await host.carry(ordered, putEnd(ordered));
		} catch (error) {
			if (noted.length > 0) await unsay(ordered, noted);
			// A carry says why as a sentence; the refusal ends it with its own stop.
			const why = messageOf(error).replace(/\.$/, "");
			return refuse(taken, ordered, `its work couldn't be carried: ${why}`);
		}
		// Carried, its done file written: nothing after this refuses it, and
		// its doors stay held while it closes, so neither a door nor a
		// second carry, a person's included, goes before the close lands.
		taken.settled = true;
		carried = true;
		taken.held.carried();
		if (underWay === taken) underWay = undefined;
		say(
			`Carried to ${ordered.to}, ${carryOf(ordered).as} for ${ordered.why}; closing.`,
		);
		closing = closeCarried({
			to: ordered.to,
			close: (failed, closed) =>
				host.close(`${carryOf(ordered).a}, for ${ordered.why}`, failed, closed),
			unclosed: (why) => {
				// Only the close stops them, so those its note named still run.
				const running =
					noted.length === 0
						? ""
						: ` The background commands its note named as stopped still run here, so stop them too: ${noted.join("; ")}.`;
				sayAndKeep(
					`Carried to ${ordered.to}, ${carryOf(ordered).as} for ${ordered.why}, but it couldn't close here: ${why}. Each run here is stopped, so the two never both work.${running}`,
				);
			},
			closedLate: () =>
				sayAndKeep(
					`Carried to ${ordered.to}, ${carryOf(ordered).as} for ${ordered.why}, and it closed here after all.`,
				),
			unhanded: (why) => sayAndKeep(unhandedWindow(ordered.to, why)),
			...(host.closeMs === undefined ? {} : { closeMs: host.closeMs }),
			...handingOver(host.carriedHandOver, ordered.to),
		});
	};

	// Ends a run this carried session mustn't do, saying why where its
	// close failed, so none is stopped unexplained.
	const stopRun = () => {
		const goneTo = closing?.goneTo();
		if (goneTo !== undefined) say(stoppedRun(goneTo));
		end();
	};

	return {
		async order(ordered, back) {
			// No node here began it, or none can be told to have, and this
			// machine's node reads its handover, where it could take a refusal
			// of this one as its own carry's: said on screen alone, touching
			// nothing a live carry or a refusal being written holds.
			if (ordered.refused !== undefined) {
				say(
					`This session refused ${carryOf(ordered).a}: ${ordered.refused}. It stays here, working.`,
				);
				return;
			}
			// Said on screen alone: the node counts any refusal no older than
			// its steer, so one written now would read as the live carry's,
			// and one stamped as it was asked, being written, as this one's.
			if (carried) {
				say(
					`${opening(carryOf(ordered).a)} came once this session was carried, so it is left: it is closing.`,
				);
				return;
			}
			if (refusing) {
				say(
					`${opening(carryOf(ordered).a)} came while a refusal is being written, so it is left unanswered: its node may read that refusal as this one's, or waits out its time.`,
				);
				return;
			}
			if (underWay) {
				say(
					`${opening(carryOf(ordered).a)} came while a carry is under way, so it is left to the one under way.`,
				);
				return;
			}
			// Put back by a seat that ended a run to go, it is that run's too.
			const ended = ordered.endedRun === true;
			const taken: Taken = { held: NO_DOORS, ended, settled: false };
			underWay = taken;
			try {
				await carryOrdered(taken, ordered, back);
			} catch (error) {
				const said = messageOf(error);
				// A hold or a look that threw, as a stale context's does, is
				// refused like any hold, so its node isn't left waiting out its
				// time. One that has said how it went, refused or carried, says
				// only what threw after: never a refusal of a carry that went.
				if (taken.settled) {
					say(`After ${carryOf(ordered).a} was settled: ${said}`);
				} else {
					// It says its own failures, so nothing is left to say here.
					await refuse(
						taken,
						ordered,
						`it couldn't be looked at: ${said}`,
					).catch(() => undefined);
				}
			} finally {
				if (underWay === taken) underWay = undefined;
				taken.held.release();
			}
		},
		// Carried, it ends a run that starts before it has closed, as the
		// person's Carry does: what the run did would be missing from the
		// session carried.
		started() {
			if (!underWay && !carried) return;
			stopRun();
		},
		turnEnded() {
			if ((underWay || carried) && !host.idle()) stopRun();
		},
		neverLeft() {
			carried = false;
			closing?.neverLeft();
			closing = undefined;
		},
	};
}

/**
 * Writes `session`'s refusal into its quest's handover for this
 * machine, beside the done file, where mycelium looks whoever chose the
 * carry: the folder is named as the done file's is, by this machine's
 * name, never by a `node@` name, so no carry's refusal lands in another
 * machine's folder. Throws when no quest is loaded, since then there is no
 * handover to write it in. It is stamped `at`, as its carry's steer was
 * put, so one written late, after its carry was given up on, reads as
 * older than any carry that began since; it is asked for, never
 * defaulted, so no caller can leave it out. The machine's name is read
 * off the thread, and while its record is there but can't be read it
 * throws, writing nothing: its node reads its folder by that record's
 * name, which the hostname may not be, and a stalled read must not
 * hold the session.
 */
export async function refuseInHandover(
	session: string,
	why: string,
	at: Date,
): Promise<void> {
	const quest = await questLoadedIn(session);
	if (quest === undefined) {
		throw new Error(
			"no quest is loaded, so its refusal has no handover to go in",
		);
	}
	let here: string;
	try {
		here = await thisMachineOff((path) => readFile(path, "utf8"));
	} catch (error) {
		// Said as the record and its file, never a bare code the person
		// can't place.
		throw new Error(machineRecordUnread(error));
	}
	writeRefused(handoverOf(questWorkspacesRoot(), quest, here), {
		session,
		why,
		at,
	});
}

/** Where what holds a session is read from. */
export interface HoldsAt {
	readonly ctx: ExtensionContext | undefined;
	readonly events: EventBus | undefined;
	/** Prompts open for the person. */
	readonly prompts: number;
	readonly board: Board;
	readonly session: string;
	/** The asking carry's own hold, which holds nothing against it. */
	readonly ownCarry?: CarryHold;
	/**
	 * The machine the carry would go to, whose taking of its trees is
	 * asked, and that machine's own word on it where the order held one.
	 */
	readonly going?: Pick<OrderedCarry, "to" | "takes">;
}

/**
 * What keeps a session from an ordered carry besides a run under way:
 * what would keep it from moving (moving.ts's holdsOf, its run aside),
 * the leases it holds, a rebase halted in a tree it holds, a tree the
 * room it would go to doesn't take or doesn't say it makes. A harness
 * its install left long ago isn't read here: the carry reads that
 * itself, once, at its first look, with whether anything follows the
 * install to reload the session first.
 */
export async function orderedHolds(
	at: HoldsAt,
	runEnded: boolean,
): Promise<string | undefined> {
	// Every hold at once, so one ask of the session can clear them all.
	return allOf([
		holdsOf(at.ctx, at.events, at.prompts, {
			runAside: true,
			ownCarry: at.ownCarry,
		}),
		leasesHolding(at.board, at.session, runEnded),
		...(await treesHolding(at.session, at.going)),
	]);
}

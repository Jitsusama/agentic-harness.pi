/**
 * The carries under way in this process, which the doors that would end
 * a session's process unasked check before they go: its park and
 * restart in place (the mesh's park ask), a move (moving.ts's holdsOf),
 * its host's settled and ceiling restarts (host/engine/stopping.ts),
 * and every reload, whether the follower, the agent or the person asks
 * for it (reload-workflow's follow.ts and transitions.ts, and the host
 * engine's reload, through {@link carryHoldsReload}), and a rollover's
 * switch of logs in place (rollover-workflow's rollOverNow).
 *
 * Two doors go anyway. A host restart for its heap running out only
 * names the carry it ends, since a host out of memory loses every
 * conversation; and a person's Close or /exit is theirs to press.
 *
 * A carry ends its session's run before it bundles the session's
 * trees, so the session reads as idle while it writes, and its done
 * file is written last. On 23 November a background conversation idle
 * five minutes parked part-way through a carry its node had ordered,
 * and wrote no done file (BMDYSH, 01:03). A reload is held too, since
 * it replaces the context a carry under way reads and closes through,
 * as a rollover's switch does.
 *
 * A carry that carried keeps its hold while its session closes, so no
 * door and no second carry of the session goes before the close lands;
 * its session's shutdown says it has ({@link closeLanded}), since in a
 * host, whose process outlives the conversation, the hold would turn
 * the session away if it opened there again. Where its carry says the
 * session never left ({@link carryNeverLeft}), as its node's word that
 * the carry failed has it, the hold goes too: no close is coming, and
 * kept, it would refuse the node's next carry of the session for the
 * rest of its quarter hour. Its carry says so at a look at the
 * session's mark, which a prompt makes and a session nobody prompts
 * never gets, so a reload, a rollover's switch and a park make that
 * look themselves before they wait ({@link carryHoldsYet}). A move
 * and a host's restarts ask the hold as it stands, and wait out its
 * time where nothing else looked.
 *
 * Held on `globalThis`, so a reload's fresh modules and a host's engine
 * see the carries the modules before them started; each carry holds
 * its own entry, so of two carries of one session the first to end
 * lifts only its own.
 */

import { performance } from "node:perf_hooks";
import { processGlobal } from "../process/process-global.ts";
import { turnedAway } from "../session/turned-away.ts";

/**
 * How long a carry holds its session's doors at most, so one that hangs
 * never keeps a dead conversation's memory for good (ISXEG8, 23
 * November). A carry takes a minute or two; a node gives an ordered one
 * a quarter hour in all, counted from about when its hold begins. One
 * past it is taken as hung, by every door and by a second carry of the
 * session alike: in a host, whose process outlives a conversation's
 * park, a hold that never lapsed for any of them would turn away every
 * later carry of the session until the host restarted, which costs more
 * than a hung carry waking to write beside a second.
 */
export const CARRY_HOLDS_MOST_MS = 15 * 60_000;

/** One carry's hold on its session, let go once the carry has ended. */
export interface CarryHold {
	readonly session: string;
	/** The machine the work goes to. */
	readonly to: string;
	/**
	 * Let the session's doors go, unless its carry carried; a second call
	 * does nothing.
	 */
	release(): void;
	/**
	 * The carry carried, so its session closes: the hold stays, through
	 * any release, until its close lands or its time is up, when it goes
	 * saying that its close never landed. Called once its time is up, it
	 * changes nothing, so its release lets it go; called once its close
	 * has landed already, as a person's Close mid-carry lands, it goes.
	 */
	carried(): void;
	/**
	 * Whether it holds its session's doors yet: not let go, and within
	 * its time on its own clock. What a carry marks its session with
	 * for as long as it is under way asks this, so the mark lapses with
	 * the hold (lib/internal/session/turned-away.ts).
	 */
	holds(): boolean;
}

/** How a hold is timed, given in tests. */
export interface HoldTiming {
	/** A clock that never jumps: suspend and clock steps move no hold. */
	readonly now?: () => number;
	readonly mostMs?: number;
	/**
	 * Told once, if the hold lapses before the carry lets it go, or, for
	 * one `carried`, before its session's close lands.
	 */
	readonly lapsed?: (hold: CarryHold, carried: boolean) => void;
}

/**
 * What a lapsed hold says, so the park that may end its session next
 * isn't taken for an ordinary one. One that carried says its close
 * never landed, as a failed host close leaves it, since a second carry
 * would now write its work again.
 */
export function lapsedWords(hold: CarryHold, carried: boolean): string {
	return carried
		? `a carry to ${hold.to} carried, but this session's close never landed in its whole time, so it lets the session go; a park, a restart or a second carry may now go, and a second carry would write its work again.`
		: `a carry to ${hold.to} has held this session its whole time and lets it go, so it takes prompts again; a park, a restart or a second carry may now go beside it.`;
}

interface Entry {
	readonly hold: CarryHold;
	readonly since: number;
	readonly until: number;
	/**
	 * Its session's close landed: a carried hold goes, and one still under
	 * way goes as it carries, since no later close will say so.
	 */
	readonly landed: () => void;
	/**
	 * Its session started again since that close: what it closed is open
	 * once more, so a carry that carries later waits for its next close.
	 */
	readonly opened: () => void;
	/** Its session never left: a carried hold goes, with no close to wait on. */
	readonly unleft: () => void;
}

/**
 * The version changes with the shape. `unleft` was added without one,
 * so a host's engine on the code before still sees these carries, and
 * {@link carryNeverLeft} asks it only of an entry that has it.
 */
const UNDER_WAY_KEY = "agentic-harness.carry.under-way.v1";

const underWay = () =>
	processGlobal(UNDER_WAY_KEY, () => new Map<string, Set<Entry>>());

const monotonic = () => performance.now();

/**
 * Hold `session`'s doors for a carry of its work to `to`, until the
 * hold is released or {@link CARRY_HOLDS_MOST_MS} has passed.
 */
export function holdForCarry(
	session: string,
	to: string,
	timing: HoldTiming = {},
): CarryHold {
	const now = timing.now ?? monotonic;
	const mostMs = timing.mostMs ?? CARRY_HOLDS_MOST_MS;
	const all = underWay();
	let released = false;
	let closing = false;
	let closed = false;
	let timedOut = false;
	let lapse: ReturnType<typeof setTimeout> | undefined;
	const letGo = () => {
		if (released) return;
		released = true;
		clearTimeout(lapse);
		const held = all.get(session);
		held?.delete(entry);
		if (held?.size === 0) all.delete(session);
	};
	const since = now();
	const hold: CarryHold = {
		session,
		to,
		release() {
			if (!closing) letGo();
		},
		carried() {
			if (released || timedOut) return;
			if (closed) letGo();
			else closing = true;
		},
		holds: () => !released && now() < since + mostMs,
	};
	const entry: Entry = {
		hold,
		since,
		until: since + mostMs,
		landed: () => {
			closed = true;
			if (closing) letGo();
		},
		opened: () => {
			closed = false;
		},
		unleft: () => {
			if (closing) letGo();
		},
	};
	const held = all.get(session) ?? new Set<Entry>();
	held.add(entry);
	all.set(session, held);
	// Says once that a carry outlived its hold, so a park that ends it
	// isn't silent, and lets a carried session's go, saying its close
	// never landed, since a second carry may now write its work again;
	// unref'd, so it never keeps a process up.
	lapse = setTimeout(() => {
		if (released) return;
		timedOut = true;
		const wasCarried = closing;
		if (wasCarried) letGo();
		try {
			timing.lapsed?.(hold, wasCarried);
		} catch {
			// Thrown from a bare timer, it would end a host and every
			// conversation in it, for a warning: the hold has lapsed either way.
		}
	}, mostMs);
	lapse.unref?.();
	return hold;
}

/**
 * `session`'s close has landed, as its shutdown says: the holds of its
 * carries that carried go, and a carry still under way keeps its own
 * until it ends, carried or not.
 */
export function closeLanded(session: string): void {
	for (const entry of [...(underWay().get(session) ?? [])]) entry.landed();
}

/**
 * `session` never left, as the carry that carried it says once its
 * node said that carry failed before anything started elsewhere: the
 * holds of its carries that carried go, since the close each waits on
 * isn't coming. A carry still under way keeps its own. A hold made by
 * the module a reload replaced, before holds could be told so, is
 * passed by, and lapses by its own time: asked, it would throw at the
 * look that lifts the session's mark, each time.
 */
export function carryNeverLeft(session: string): void {
	for (const entry of [...(underWay().get(session) ?? [])]) {
		(entry as Partial<Entry>).unleft?.();
	}
}

/**
 * `session` has started, as a host that outlives a conversation may
 * open it again while a carry its close left running still runs: that
 * carry, once it carries, holds the session until this opening closes,
 * rather than letting go of a conversation that now runs again.
 */
export function sessionOpened(session: string): void {
	for (const entry of underWay().get(session) ?? []) entry.opened();
}

/**
 * Why a reload of `session` waits, while a carry of its work is under
 * way: a reload replaces the context the carry reads and closes
 * through. Undefined when nothing holds it.
 */
export function carryHoldsReload(session: string): string | undefined {
	const to = carryHoldsYet(session);
	return to === undefined
		? undefined
		: `its work is being carried to ${to}, and a reload would end the carry part-way`;
}

/**
 * The machine a carry holds `session` for yet, asked at a door that
 * would wait on it. Where one holds, the session's mark is looked at
 * first, as a prompt looks at it (turned-away.ts): a carry that
 * carried holds until that look finds its session never left, and a
 * session nobody prompts would keep the door shut for the rest of the
 * hold's quarter hour. Nothing is looked at where no carry holds.
 */
export function carryHoldsYet(session: string): string | undefined {
	if (carryUnderWay(session) === undefined) return undefined;
	turnedAway(session);
	return carryUnderWay(session);
}

/**
 * The machine `session`'s work is being carried to, while a carry other
 * than `except` holds it within its time; the newest, when several do.
 */
export function carryUnderWay(
	session: string,
	options: { readonly except?: CarryHold; readonly now?: number } = {},
): string | undefined {
	const now = options.now ?? monotonic();
	let newest: Entry | undefined;
	for (const entry of underWay().get(session) ?? []) {
		if (entry.hold === options.except) continue;
		if (now >= entry.until) continue;
		if (newest === undefined || entry.since >= newest.since) newest = entry;
	}
	return newest?.hold.to;
}

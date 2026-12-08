/**
 * A session under pausing (extensions/mesh-workflow/pausing.ts), on a
 * host that records what pausing did to it, told it and journalled, with
 * its clock and whether it is idle in the test's hands.
 */
import {
	createPausing,
	type Pausing,
	type PausingHost,
} from "../../../../extensions/mesh-workflow/pausing.ts";

/** A session under pausing, with what it did, was told and journalled. */
export interface Session {
	idle: boolean;
	/** The time its pausing reads, in ms; it starts at 0. */
	time: number;
	readonly pausing: Pausing;
	readonly did: string[];
	readonly told: string[];
	/** What it said in a host's journal. */
	readonly journal: string[];
	/** Who each close said asked for it. */
	readonly closedBy: string[];
	/** The cell whose steer holds it paused, as its peer would keep it. */
	readonly heldBy: () => string | undefined;
	/** What it was told to carry on with, by which cell where one woke it. */
	readonly carriedOn: (string | undefined)[];
}

/** A session, idle or mid-run, on pausing with a host that records. */
export function session(
	idle: boolean,
	carry: (to: string) => Promise<void> = async () => {},
	closing: Pick<PausingHost, "closeMs" | "carriedHandOver"> & {
		/** What the host's close then does, given its failed and closed. */
		readonly afterwards?: (
			failed: (error: unknown) => void,
			closed: () => void,
		) => void;
		/** Why its park watch won't park it, or nothing where it parks. */
		readonly park?: () => string | undefined;
		/** Why its park watch would refuse once the run settles, asked mid-run. */
		readonly parkable?: () => string | undefined;
		/** When it started here, by its clock; 0 unless given. */
		readonly startsAt?: number;
		/** Run as each line is told, to throw as a stale screen does. */
		readonly telling?: () => void;
		/** Why it can't carry from the code it runs, or nothing where it can. */
		readonly behind?: () => string | undefined;
		/** What it holds that the machine `to` wouldn't take, or nothing. */
		readonly untakenBy?: PausingHost["untakenBy"];
		/** What it heard and has yet to be handed, settling once it is. */
		readonly heard?: () => Promise<void> | undefined;
	} = {},
): Session {
	const did: string[] = [];
	const told: string[] = [];
	const journal: string[] = [];
	const closedBy: string[] = [];
	let paused = false;
	let heldBy: string | undefined;
	const carriedOn: (string | undefined)[] = [];
	const state = { idle, time: closing.startsAt ?? 0 };
	// The machine a carry under way takes its work to, as the carry's
	// hold says it from when it is asked until it settles.
	let underWay: string | undefined;
	const at: Session = {
		get idle() {
			return state.idle;
		},
		set idle(now) {
			state.idle = now;
		},
		get time() {
			return state.time;
		},
		set time(now) {
			state.time = now;
		},
		pausing: createPausing({
			now: () => state.time,
			idle: (): boolean => state.idle,
			abort: () => did.push("abort"),
			paused: () => paused,
			heldBy: () => heldBy,
			setPaused: (now, by) => {
				paused = now;
				heldBy = now ? by : undefined;
			},
			carryOn: (by) => {
				did.push("carry on");
				carriedOn.push(by);
			},
			tell: (text) => {
				closing.telling?.();
				told.push(text);
			},
			journal: (text) => journal.push(text),
			close: (by, failed, closed) => {
				did.push("close");
				closedBy.push(by);
				if (closing.afterwards && failed && closed)
					closing.afterwards(failed, closed);
				else closed?.();
			},
			...(closing.closeMs === undefined ? {} : { closeMs: closing.closeMs }),
			...(closing.carriedHandOver === undefined
				? {}
				: { carriedHandOver: closing.carriedHandOver }),
			carry: async (to) => {
				did.push(`carry to ${to}`);
				underWay = to;
				try {
					await carry(to);
				} finally {
					underWay = undefined;
				}
			},
			carryUnderWay: () => underWay,
			park: () => {
				did.push("park");
				return closing.park?.();
			},
			parkable: () => closing.parkable?.(),
			...(closing.behind === undefined ? {} : { behind: closing.behind }),
			// As the session's own host looks: under the carry's hold where
			// there is anything to look at, so the look itself is under way.
			...(closing.untakenBy === undefined
				? {}
				: {
						untakenBy: (to) => {
							const looking = closing.untakenBy?.(to);
							if (looking === undefined) return undefined;
							underWay = to;
							return looking.finally(() => {
								underWay = undefined;
							});
						},
					}),
			...(closing.heard === undefined ? {} : { heard: closing.heard }),
		}),
		did,
		told,
		journal,
		closedBy,
		heldBy: () => heldBy,
		carriedOn,
	};
	return at;
}

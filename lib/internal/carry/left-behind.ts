/**
 * What a carry says where its session ran another harness than its
 * machine has in its place.
 */

import type { RanBehind } from "./current-code.ts";

/** A carry about to go, as what it ran is said for it. */
export interface LeavingBehind {
	/** Who says it on standard error, as each of its lines opens. */
	readonly who: string;
	readonly session: string;
	/** The machine the session is carried to. */
	readonly to: string;
	/** This machine. */
	readonly here: string;
	/**
	 * Whether standard error is a journal that outlasts the session, as
	 * a host's is: it is told there too.
	 */
	readonly journal: boolean;
}

/**
 * Tells the session of the carry `leaving`, through `note`, that it
 * ran the harness at `root` where its machine has another in its
 * place, answering both names for its done file; nothing where it
 * runs the one in place.
 */
export async function tellOfBehind(
	_root: string,
	_leaving: LeavingBehind,
	_note: ((text: string) => void | Promise<void>) | undefined,
	_link?: string,
): Promise<RanBehind | undefined> {
	return undefined;
}

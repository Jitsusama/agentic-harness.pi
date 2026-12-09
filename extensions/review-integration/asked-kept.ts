/**
 * A person's asks for a review, kept while pi starts again: not yet,
 * so nothing is kept anywhere and nothing is read back.
 */

import { createHash } from "node:crypto";
import type { NamedChange } from "../../lib/core/review/posting/posting.ts";

/** One ask as a record holds it. */
export interface KeptAsk {
	readonly at: number;
	readonly order: number;
	readonly hash: string;
	readonly names: readonly NamedChange[];
	readonly pointer?: true;
	readonly read?: readonly string[];
}

/** What a session was asked, as a record holds it. */
export interface Kept {
	readonly order: number;
	readonly asks: readonly KeptAsk[];
	readonly settled: readonly (readonly [string, number])[];
	readonly declined: readonly string[];
}

/** Where one session's record lies, and the generation it stands at. */
export interface Keeping {
	readonly folder: string;
	readonly session: string;
	gen: number;
	last?: string;
}

/** The hash a typed line is named by. */
export function lineHash(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}

/** What the machine is, as far as where records may lie. */
interface Machine {
	readonly platform: string;
	readonly env: NodeJS.ProcessEnv;
	readonly home: string;
	readonly state: string;
}

/** The folder asks are kept in on this machine: none yet. */
export function keptFolder(_at?: Machine): string | undefined {
	return undefined;
}

/** Where `session`'s record would lie in `folder`. */
export function keepingOf(
	folder: string | undefined,
	session: string,
): Keeping | undefined {
	return folder === undefined ? undefined : { folder, session, gen: 0 };
}

/** Write `kept` as `keeping`'s record: not yet. */
export function writeKept(_keeping: Keeping, _kept: Kept): boolean {
	return false;
}

/** Remove `keeping`'s record: none is written yet. */
export function removeKept(_keeping: Keeping): boolean {
	return true;
}

/** Take back what `keeping`'s session was asked: nothing yet. */
export function takeKept(
	_keeping: Keeping,
	_now = Date.now(),
): Kept | "none" | "lost" {
	return "none";
}

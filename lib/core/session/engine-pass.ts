/**
 * The host engine's folders nothing holds any longer, taken off the
 * disk a bounded pass at a time. Not yet written: this names what its
 * cases call, and takes nothing.
 */

import { join } from "node:path";
import { stateDir } from "../../internal/paths.ts";

/** Where a sighting and a pass read, and when; this machine's and now by default. */
export interface EnginePassOptions {
	/** The folder every key's engine folder lies in. */
	readonly engine?: string;
	/** The folder every roster lies in. */
	readonly rosters?: string;
	/** The clock, for a test to move. */
	readonly now?: () => number;
	/** The most one pass frees, in bytes on the disk. */
	readonly mostBytes?: number;
	/** The least time between two passes. */
	readonly everyMs?: number;
	/** The moment, by the machine's clock, past which nothing more is taken. */
	readonly until?: number;
}

/** What a pass took, and what it left with why. */
export interface EnginePass {
	taken: number;
	bytes: number;
	held: number;
	unknown: number;
	recent: number;
	undated: number;
	odd: number;
	full?: true;
}

/** The stamp of the pass over the folders under `engine`. */
export function engineFoldersStamp(
	engine: string = stateDir("host-engine"),
): string {
	return join(engine, ".passed.json");
}

/** Mark each folder no roster holds; not yet written. */
export async function sightEngineFolders(
	options: EnginePassOptions = {},
): Promise<void> {
	void options;
}

/** Remove the folders that may go; not yet written. */
export async function takeEngineFolders(
	options: EnginePassOptions = {},
): Promise<EnginePass | undefined> {
	void options;
	return undefined;
}

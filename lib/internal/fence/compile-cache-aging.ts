/**
 * Sweeping node's compile cache where it lies in pi's state: not
 * written yet.
 */

/** How long an entry may lie unread and unwritten in pi's state. */
export const IDLE_IN_STATE_MS = 7 * 24 * 60 * 60 * 1000;

/** How long after one pass a session's start leaves the folder alone. */
export const AGE_EVERY_MS = 24 * 60 * 60 * 1000;

/** What a pass did: whether it walked, and what it removed. */
export interface AgedCompiled {
	readonly walked: boolean;
	/** Entries removed. */
	readonly removed: number;
	/** Folders removed, each empty and unchanged past the bound. */
	readonly folders: number;
}

/** When a pass runs and what it takes; the defaults are the product's. */
export interface CompiledAging {
	readonly now?: number;
	readonly idleMs?: number;
	readonly everyMs?: number;
}

/** Remove what under `folder` nothing used for a week: a stub. */
export async function ageCompiledInState(
	_folder: string,
	_how: CompiledAging = {},
): Promise<AgedCompiled> {
	return { walked: false, removed: 0, folders: 0 };
}

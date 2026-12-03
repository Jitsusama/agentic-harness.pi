/**
 * The context ceiling: a size past which the trigger fires whatever
 * rent has been paid.
 *
 * Named by `PI_COMPACTION_CEILING_TOKENS`, which a session reads from
 * the environment it started with, or else by a switch file every turn
 * reads afresh, so a machine whose uplink is full can lower the ceiling
 * for every running session without restarting one (WCJQSG, 2 December,
 * on Joel's "we need to protect my home uplink": optimus's sessions
 * sent the model about 33 MB a minute at prompts of 150k to 225k).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "../../lib/internal/paths.ts";

/**
 * No ceiling unless one is set: a 200k ceiling cut uploads by 11.7
 * percent but cost about $130 a day more.
 */
const DEFAULT_CEILING_TOKENS = 0;

/** The switch file holding a ceiling in tokens, as digits. */
export function ceilingSwitch(): string {
	return join(stateDir("compaction-workflow"), "ceiling");
}

/**
 * The ceiling in tokens, 0 for none: the environment's when it names a
 * number, else the switch file's when it holds one.
 */
export function ceilingTokens(): number {
	const named = asTokens(process.env.PI_COMPACTION_CEILING_TOKENS);
	if (named !== undefined) return named;
	return asTokens(switchText()) ?? DEFAULT_CEILING_TOKENS;
}

/** What the switch file says, or nothing when it isn't there or can't be read. */
function switchText(): string | undefined {
	try {
		return readFileSync(ceilingSwitch(), "utf8");
	} catch {
		// No switch, or one that won't read: no ceiling from it, as before
		// it existed.
		return undefined;
	}
}

/** A count of tokens from `text`, 0 for one at or below zero, nothing for none. */
function asTokens(text: string | undefined): number | undefined {
	const raw = Number.parseInt((text ?? "").trim(), 10);
	if (!Number.isFinite(raw)) return undefined;
	return raw > 0 ? raw : 0;
}

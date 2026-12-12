/**
 * The context ceiling: a size past which the trigger fires whatever
 * rent has been paid.
 *
 * Named by `PI_COMPACTION_CEILING_TOKENS`, which a session reads from
 * the environment it started with, or else by a switch file every turn
 * reads afresh, so a machine whose uplink is full can lower the ceiling
 * for every running session without restarting one (WCJQSG, 2 December,
 * on Joel's "we need to protect my home uplink": the desktop's sessions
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

/**
 * A ceiling as it may be written: digits alone, around blank space.
 * Anything else ("120k", "1.2e5", "120,000") is no ceiling rather
 * than its leading digits, which would shrink every session on the
 * machine to a few tokens at once.
 */
const DIGITS = /^\d+$/;

/** The switch file holding a ceiling in tokens, as digits. */
export function ceilingSwitch(): string {
	return join(stateDir("compaction-workflow"), "ceiling");
}

/**
 * The ceiling in tokens, 0 for none: the environment's when it names
 * one above zero, else the switch file's when it holds one, so a zero
 * a session started with leaves the switch able to lower it.
 */
export function ceilingTokens(): number {
	const named = asTokens(process.env.PI_COMPACTION_CEILING_TOKENS);
	if (named !== undefined && named > 0) return named;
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

/** A count of tokens from `text` written as digits alone, nothing for anything else. */
function asTokens(text: string | undefined): number | undefined {
	const written = (text ?? "").trim();
	if (!DIGITS.test(written)) return undefined;
	const tokens = Number(written);
	return Number.isSafeInteger(tokens) ? tokens : undefined;
}

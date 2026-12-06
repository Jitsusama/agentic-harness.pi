/**
 * Who holds a session once steers are taken, in the order written: the
 * rule pausing keeps as it takes them (extensions/mesh-workflow's
 * pausing.ts), read ahead of the taking by a start that looks at what
 * waits in its inbox, and by whoever judges whether a steer wakes a
 * parked session (parked.ts). Kept here, apart from both, so the three
 * can't come to differ.
 */

import type { Steer } from "./steer.ts";
import { isFromPerson } from "./steer-who.ts";

/** Who holds a session: its person, a cell, or nobody. */
export type HeldBy = "person" | "cell" | undefined;

/**
 * Who holds a session held by `held` once it takes `one`. The person's
 * pause stands until their own resume, stop or talk; a cell's hold
 * adds nothing to theirs, and stands until a resume or anyone's words.
 * A carry an orchestrator ordered changes nothing. It reads no times,
 * so a steer pausing would drop as stale counts here.
 */
export function heldAfter(
	one: Pick<Steer, "act" | "from" | "ordered">,
	held: HeldBy,
): HeldBy {
	if (one.ordered) return held;
	const person = isFromPerson(one.from);
	if (one.act === "pause") return person ? "person" : (held ?? "cell");
	const lifts =
		one.act === undefined ||
		one.act === "resume" ||
		(one.act === "stop" && person);
	return lifts && (person || held === "cell") ? undefined : held;
}

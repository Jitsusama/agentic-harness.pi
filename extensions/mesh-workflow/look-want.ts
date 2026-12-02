/**
 * A look said as a want, for a session on a machine whose look list no
 * launcher reads, such as a cloud room's. A look kept in the room's own
 * folder never reached the person (2 December), while a want crosses in
 * the session's presence to the launcher's Needs You, and the person's
 * pick comes back as a steer the session takes up. So such a session
 * raises each look it points at as an approval, which is always the
 * person's to answer however the session is orchestrated, offering the
 * look's choices, or one that says it was seen; its pick is told to the
 * session as a message, and the want is lowered. Taking the look back
 * lowers it too.
 *
 * One want stands per kind (wants.ts), so a look raised while a gate's
 * approval waits says the newer of the two until one is answered, then
 * the other again. A look that takes the person's own words takes them
 * here too.
 */

import {
	type GivenAnswer,
	sessionWants,
	type WantChoice,
	type Wants,
} from "../../lib/internal/session/wants.ts";
import type { Look } from "../../lib/mesh/looks/looks.ts";

/** The choice a look that asks nothing back offers, saying it was seen. */
export const SEEN = "seen";

/** The customType of the message telling a session the person's pick. */
export const LOOK_PICKED = "mesh-look-picked";

/** The parts of a look said in the want's whole ask, before what opens. */
const LOOK_LINES = ["happened", "matters"] as const;

/** Each raised look's lowering, by what it opens. */
const raised = new Map<string, () => void>();

/** The key a look's want is kept under: what it opens. */
function keyOf(kind: string, target: string): string {
	return `${kind}\u0000${target}`;
}

/** The choices a look offers as a want's, or the one saying it was seen. */
function choicesOf(look: Look): WantChoice[] {
	if (look.choices && look.choices.length > 0) {
		return look.choices.map((one) => ({
			value: one.label,
			label: one.label,
			...(one.follows ? { description: one.follows } : {}),
		}));
	}
	return [{ value: SEEN, label: look.act?.trim() || "Seen" }];
}

/** The whole of what a look's want asks: what happened, why, what opens. */
function askedOf(look: Look): string {
	const said = LOOK_LINES.map((line) => look[line]?.trim() ?? "").filter(
		(line) => line !== "",
	);
	return [...said, `Open: ${look.target}`].join("\n");
}

/** What the session is told of the person's pick. */
export function pickedText(look: Look, given: GivenAnswer): string {
	if ("other" in given) {
		return `The person answered the look "${look.title}" (${look.target}) in their own words: ${given.other}`;
	}
	const picked = given.value;
	return picked === SEEN
		? `The person saw the look "${look.title}" (${look.target}) from the launcher.`
		: `The person picked "${picked}" on the look "${look.title}" (${look.target}).`;
}

/**
 * Raise `look` as an approval on the session's wants, telling `tell` the
 * person's pick, which lowers it; a look raised again replaces the one
 * standing at the same thing.
 */
export function raiseLook(
	look: Look,
	tell: (text: string) => void,
	wants: Wants = sessionWants(),
): void {
	const key = keyOf(look.kind, look.target);
	const before = raised.get(key);
	// Taken only once the person answers, long after the raise returned.
	const lower: () => void = wants.raise(
		"approval",
		`Look: ${look.title}`,
		new Date(),
		{
			choices: choicesOf(look),
			...(look.wants?.words === true ? { allowOther: true } : {}),
			take(given) {
				if (raised.get(key) === lower) raised.delete(key);
				lower();
				tell(pickedText(look, given));
			},
		},
		askedOf(look),
	);
	// Raised anew before the old is lowered, so the want never ends between.
	before?.();
	raised.set(key, lower);
}

/** Lower the want a look at this thing raised, if one stands. */
export function lowerLook(kind: string, target: string): void {
	const key = keyOf(kind, target);
	raised.get(key)?.();
	raised.delete(key);
}

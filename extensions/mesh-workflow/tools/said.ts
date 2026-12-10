/** How the mesh's tools say a time gone by and what a peer waits on. */

import type { Message } from "../../../lib/mesh/message.ts";
import type { Want, WantKind } from "../../../lib/mesh/want.ts";

/** How long ago a message was sent, in minutes, or hours past two. */
export function since(message: Message, now: number): string {
	return lastedText(now - Date.parse(message.at));
}

/** A span of time in minutes, or hours past two. */
export function lastedText(ms: number): string {
	const minutes = Math.max(0, Math.floor(ms / 60_000));
	return minutes < 120 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
}

export function capitalized(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * What a send naming `person` is told once the word was read as the
 * steward. An ask of the session's own (`own`: a question that answers
 * and replaces nothing) is told three things: that the steward carries
 * only what no session can put to the person itself, that this one is
 * with the steward and is not to be put again, since a session that
 * went on to ask the person too asked twice, and where its next ask
 * goes, as its standing note has it: the last line, or mesh_wait, or
 * on a room (`onARoom`), where no launcher reads what mesh_wait keeps,
 * a look with choices. Anything else handed up (an fyi, a finding, a
 * hold, an answer) asks nothing, and is told only whom it reached.
 */
export function personRead(
	steward: string,
	own: boolean,
	onARoom: boolean,
): string {
	const read = `\`person\` was read as ${steward}, the person's steward`;
	if (!own) return `${read}, which carries only what needs the person`;
	const next = onARoom
		? "as a look with choices (show_person)"
		: "with mesh_wait";
	return `${read}, which carries only what no session can put to the person itself. This one is with ${steward} now, so do not put it to the person again unless ${steward} sends it back. From here on an ask of your own goes to them in your own name, on a last line starting \`Needs you:\`, or ${next} where your run carries on or they are away`;
}

/**
 * What a peer waits on, as the mesh's tools say it: a look a room raised
 * as an approval is said as the look it is, not as a gate held open
 * (WCJQSG, 2 December).
 */
export function wantingOf(want: Want): string {
	return want.ask?.look ? "showing the person a look" : WANTING[want.kind];
}

/** A want's kind, as mesh_groups says it. */
export const WANTING: Record<WantKind, string> = {
	question: "asked",
	approval: "held at an approval",
	blocked: "blocked",
	"secret-ask": "waiting on a secret ask sent home",
};

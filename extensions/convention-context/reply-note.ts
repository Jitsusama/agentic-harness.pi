/**
 * Opening each run of the sessions a switch names with the standing
 * note on writing to their person (lib/prose/reply-note.ts says what
 * the note is and why it is a message): the wiring, and the switch.
 *
 * Off unless `~/.local/state/pi/agentic-harness.pi/convention-context/reply-note`
 * names the session on a line, by its id or as `all`, followed by the
 * reader's name, since the note speaks of them by name and this
 * package names nobody:
 *
 *   all Ada
 *
 * Read when each run starts, so it starts and stops with no restart,
 * and one session can try it before the rest.
 *
 * Only a session somebody reads is given it: a subagent and a print
 * run write to no person. A run carried on after a restart is the run
 * that already holds its note.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { stateDir } from "../../lib/internal/paths.ts";
import { noteReader, replyNote } from "../../lib/prose/reply-note.ts";

/** What the note is kept as in a session's log. */
export const REPLY_NOTE_TYPE = "reply-note";

/** The switch naming the sessions given the note, and their reader. */
export function replyNoteSwitch(): string {
	return join(stateDir("convention-context"), "reply-note");
}

/** Modes where a person reads what the session writes. */
const READ_MODES: ReadonlySet<string> = new Set(["tui", "rpc"]);

/** What starts a run that a host carries on after a restart. */
const CARRIED_ON = "continue";

/** Open each run of a switched session with the reply note. */
export function registerReplyNote(pi: ExtensionAPI): void {
	pi.on("before_agent_start", (event, ctx) => {
		const trigger: string = event.messageType;
		if (trigger === CARRIED_ON || !READ_MODES.has(ctx.mode)) return undefined;
		const reader = switchedReader(ctx.sessionManager.getSessionId());
		if (reader === undefined) return undefined;
		return {
			message: {
				customType: REPLY_NOTE_TYPE,
				content: replyNote(reader),
				display: false,
			},
		};
	});
}

/** The reader the switch names for `session`, or nothing. */
function switchedReader(session: string): string | undefined {
	let text: string;
	try {
		text = readFileSync(replyNoteSwitch(), "utf8");
	} catch {
		// No switch, or one that won't read: no session is given the note.
		return undefined;
	}
	return noteReader(text, session);
}

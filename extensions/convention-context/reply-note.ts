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
 * Read when each run starts, so one session can try it before the
 * rest and a change needs no restart. A session named by its id keeps
 * its line across a rollover, whose fresh log has another id: the ids
 * it had are carried in the roll's record.
 *
 * A terminal session and a hosted conversation are given it, whoever
 * started them; a subagent and a print run write to no person. A run
 * a host carries on (after a restart, or for words left queued when
 * the carried run settled) is passed over: pi holds such a run's
 * message for the prompt after it, which would then be given two.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { stateDir } from "../../lib/internal/paths.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	carriedBy,
	ROLLOVER_CARRY,
} from "../../lib/internal/session/rollover.ts";
import {
	noteSwitch,
	REPLY_NOTE_TYPE,
	replyNote,
} from "../../lib/prose/reply-note.ts";

/** The switch naming the sessions given the note, and their reader. */
export function replyNoteSwitch(): string {
	return join(stateDir("convention-context"), "reply-note");
}

/** Modes whose session a person can read: a terminal, and a hosted conversation. */
const READ_MODES: ReadonlySet<string> = new Set(["tui", "rpc"]);

/** What starts a run that a host carries on. */
const CARRIED_ON = "continue";

/** What a roll's record keeps the session's earlier ids under. */
const CARRY_NAME = "reply-note";

/** Most earlier ids kept, which is more rolls than a switch outlives. */
const IDS_KEPT = 8;

/** Open each run of a switched session with the reply note. */
export function registerReplyNote(pi: ExtensionAPI): void {
	let known: readonly string[] = [];
	const warned = new Set<string>();

	// A log about to roll over names the ids this session has had, so
	// a line that names one still finds the session on its fresh log.
	pi.events?.on(ROLLOVER_CARRY, (data: unknown) => {
		if (known.length === 0) return;
		if (!isRecord(data) || !isRecord(data.carried)) return;
		data.carried[CARRY_NAME] = known;
	});

	pi.on("before_agent_start", (event, ctx) => {
		// The roll's record is read once for each log, not at every run.
		if (known[0] !== ctx.sessionManager.getSessionId()) known = idsOf(ctx);
		const trigger: string = event.messageType;
		if (trigger === CARRIED_ON || !READ_MODES.has(ctx.mode)) return undefined;
		const { reader, unread } = noteSwitch(switchText(), known);
		if (unread !== undefined && !warned.has(unread) && ctx.hasUI) {
			warned.add(unread);

			ctx.ui.notify(
				`The reply note's switch has a line for this session that names no reader, so it was passed over: ${unread}`,
				"warning",
			);
		}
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

/** The session's id, then the ids it had before its log rolled over. */
function idsOf(ctx: ExtensionContext): string[] {
	const sessions = ctx.sessionManager;
	const carried = carriedBy(sessions.getBranch(), CARRY_NAME);
	const earlier = Array.isArray(carried)
		? carried.filter((id): id is string => typeof id === "string")
		: [];
	return [...new Set([sessions.getSessionId(), ...earlier])].slice(0, IDS_KEPT);
}

/** What the switch says, or nothing where there is none. */
function switchText(): string {
	try {
		return readFileSync(replyNoteSwitch(), "utf8");
	} catch {
		// No switch, or one that won't read: no session is given the note.
		return "";
	}
}

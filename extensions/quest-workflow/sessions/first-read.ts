/**
 * A session that starts on a quest reads first what the last cell on it
 * left as it ended: its necromass (lib/internal/quest/sessions/necromass.ts).
 *
 * Said once, as one message rather than standing context, so it costs a
 * few hundred tokens at the start and leaves the prompt's head as it was.
 * It is another model's words, so it is shown to the person, held to the
 * sweep's limits and framed as notes rather than instructions.
 * It goes to a session with no turns yet alone: one resumed or reloaded
 * has its own history, and the tool's `necromass` action reads the rest.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { firstRead } from "../../../lib/internal/quest/sessions/necromass.ts";
import type { QuestState } from "../state.ts";

/** The customType of the message holding the first read. */
export const FIRST_READ_MESSAGE = "quest-workflow-necromass";

/**
 * Tell a session starting on its quest, with no turns yet, the newest
 * necromass on that quest; nothing when there is none.
 */
export function sayFirstRead(
	state: QuestState,
	pi: ExtensionAPI,
	ctx: ExtensionContext,
): void {
	if (!state.questId) return;
	const entries = ctx.sessionManager.getEntries();
	const begun = entries.some(
		(e) =>
			(e.type === "message" && e.message.role === "assistant") ||
			(e.type === "custom_message" && e.customType === FIRST_READ_MESSAGE),
	);
	if (begun) return;
	const said = firstRead(state.questId);
	if (!said) return;
	pi.sendMessage({
		customType: FIRST_READ_MESSAGE,
		content: said,
		display: true,
	});
}

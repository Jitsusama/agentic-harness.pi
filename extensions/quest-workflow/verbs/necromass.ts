/**
 * `necromass`: what the cells that worked a quest left when they ended,
 * newest first, read from this machine's humus. omni's twin is
 * `omni necromass show <hypha>`.
 */

import {
	DAYS_READ,
	NOTES_NOT_ORDERS,
	necromassOf,
	necromassSaid,
} from "../../../lib/internal/quest/sessions/necromass.ts";
import type { QuestState } from "../state.ts";
import {
	ok,
	type QuestResult,
	type QuestToolParams,
	refuse,
} from "./shared.ts";

/** How many are said when the call names no limit. */
const SAID_AT_FIRST = 5;

/** Say the necromass of the quest `id` names, or the loaded one. */
export function necromass(
	state: QuestState,
	params: QuestToolParams,
): QuestResult {
	const hypha = (params.id ?? state.questId ?? "").trim();
	if (!hypha) {
		return refuse(
			"Load a quest first, or pass the quest `id` whose necromass to read.",
		);
	}
	const lines = necromassOf(hypha);
	if (lines.length === 0) {
		return ok(
			`No cell on ${hypha} has a necromass in this machine's humus from its newest ${DAYS_READ} days.`,
			{ necromass: [] },
		);
	}
	const said = lines.slice(0, params.limit ?? SAID_AT_FIRST);
	const more =
		lines.length > said.length
			? `\n\n${lines.length - said.length} more; raise limit to read them.`
			: "";
	return ok(
		`${lines.length === 1 ? "One cell" : `${lines.length} cells`} on ${hypha} left a necromass, newest first. ${NOTES_NOT_ORDERS}\n\n${said.map(necromassSaid).join("\n\n")}${more}`,
		{ necromass: said },
	);
}

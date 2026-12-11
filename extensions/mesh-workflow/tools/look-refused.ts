/**
 * What show_person answers a look it refuses, and the one line it keeps
 * of each refusal.
 *
 * The answer says first that nothing was added and then the refusal,
 * whose last sentence is the call that takes the look, so the call is
 * the last thing a session reads. Until 11 December it closed on
 * "Nothing was added.", past the one sentence worth acting on.
 *
 * Which refusals sessions meet most was never counted: a refusal
 * lived only in the log of the session it was said to. So each is kept
 * as a line in its quest's harness log, by its first clause alone,
 * which states the rule and holds no word of the look. It costs a
 * write under the quest's lock for each refusal, and a session on no
 * quest leaves no line.
 */

import { join } from "node:path";
import { appendHarnessLog } from "../../../lib/internal/quest/documents/harness-log.ts";
import { answer } from "./local.ts";

/** How a refusal's line in the harness log opens, for whoever counts them. */
export const REFUSED_LINE = "show_person refused:";

/**
 * Where a refusal's first clause ends. What a refusal says of the look
 * itself (a length, a count, what a host answered) comes past one of
 * these, so the clause before it is the rule alone.
 */
const CLAUSE_END = /[.;:(]/;

/** Which refusal `refused` is: its first clause, the rule it states. */
export function whichRefusal(refused: string): string {
	return (refused.split(CLAUSE_END, 1)[0] ?? "").trim();
}

/** Keep the refusals met since the last keeping. Not yet: each is kept as it is met. */
export function keepRefusals(): void {}

/**
 * Answer a look refused for `refused`, keeping which refusal it was in
 * the harness log of `quest`, a folder of `quests`, where the session is
 * on one.
 */
export function lookRefused(
	refused: string,
	quests: string | undefined,
	quest: string | undefined,
) {
	if (quests && quest) {
		try {
			appendHarnessLog(
				join(quests, quest),
				`${REFUSED_LINE} ${whichRefusal(refused)}`,
			);
		} catch {
			// The line is a count for later. A log that can't be written,
			// its quest's lock held or its folder gone, costs the count
			// one refusal and the session nothing: it is answered below.
		}
	}
	return answer(`⊘ Nothing was added. ${refused}`);
}

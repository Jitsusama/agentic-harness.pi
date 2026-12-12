/**
 * What show_person answers a look it refuses, what it answers where it
 * can neither keep a look nor take one back, and the one line it keeps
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
 * which states the rule and holds no word of the look.
 *
 * The line is kept when the session's run ends, not as the refusal is
 * answered. The log is written under the quest's lock, which waits
 * where another writer holds it, and a refusal is answered from its
 * words alone, so it waits on nothing. A refusal met again in the run
 * adds to its line's count rather than a line, so a session refused
 * over and over costs the log one line a run for each refusal, not one
 * a try. A quest whose log can't be written is tried once: its other
 * lines of that run are left, so a held lock holds the run's end one
 * wait and not one for each refusal. What it costs: the write and its
 * wait fall at the run's end, a quest whose first line fails keeps
 * none of that run's, a pi killed before a run's end keeps nothing of
 * that run, and a session on no quest leaves no line.
 */

import { join } from "node:path";
import { appendHarnessLog } from "../../../lib/internal/quest/documents/harness-log.ts";
import { isQuestId } from "../../../lib/mesh/hyphae.ts";
import { type Answer, answer } from "./local.ts";

/** How a refusal's line in the harness log opens, for whoever counts them. */
export const REFUSED_LINE = "show_person refused:";

/**
 * What show_person answers where this pi keeps no look list. No call
 * of the session's makes the folder, and it isn't the person's to
 * make, so it names who is told and the call that tells them.
 */
export const NO_LIST =
	"Nothing was kept: this pi keeps no folder for the person's look list. No call puts a look up from this session, and the folder isn't the person's to make: tell your orchestrator, as a finding, that this pi keeps no look list, by calling mesh_send with intent finding, to orchestrator.";

/**
 * What show_person answers a taking back that found no look of this
 * session's or its quest's: what owes nothing, what is another's, and
 * the call that takes back one put up another way.
 */
export const NOT_TAKEN =
	"Nothing to take back: neither this session nor its quest has a look standing at that. One already taken back or answered owes nothing more, and one another quest put up isn't this session's to take back: tell your orchestrator, as a finding, which look should go. One of this quest's put up under another kind or target is taken back by those: call show_person again with withdraw set to true and that kind and target.";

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

/** The refusals one session's show_person met in a run, and their keeping. */
interface Refusals {
	/**
	 * Answer a look refused for `refused`, noting which refusal it was
	 * for the harness log of `quest`, a folder of `quests`, where the
	 * session is on one. A quest not shaped as a quest's id is noted
	 * nowhere: it is read from the session's presence, which holds it to
	 * one line and no more, and it names the folder written to.
	 */
	answer(
		refused: string,
		quests: string | undefined,
		quest: string | undefined,
	): Answer;
	/**
	 * Keep in each quest's harness log the refusals met since the last
	 * keeping, a line for each, with how often where more than once.
	 */
	keep(): void;
}

/**
 * A session's refusals, none met yet, for its tools to keep at each
 * run's end; `keepLine` writes one to a quest's log.
 */
export function refusalsMet(
	keepLine: (dir: string, line: string) => unknown = appendHarnessLog,
): Refusals {
	// By a quest's folder, then by which refusal, how often.
	const met = new Map<string, Map<string, number>>();
	return {
		answer(refused, quests, quest) {
			if (quests && quest && isQuestId(quest)) {
				const dir = join(quests, quest);
				const which = whichRefusal(refused);
				const refusals = met.get(dir) ?? new Map<string, number>();
				refusals.set(which, (refusals.get(which) ?? 0) + 1);
				met.set(dir, refusals);
			}
			return answer(`⊘ Nothing was added. ${refused}`);
		},
		keep() {
			const waiting = [...met];
			met.clear();
			for (const [dir, refusals] of waiting) {
				for (const [which, times] of refusals) {
					const often = times > 1 ? ` (${times} times in one run)` : "";
					try {
						keepLine(dir, `${REFUSED_LINE} ${which}${often}`);
					} catch {
						// The line is a count for later. A log that can't be
						// written, its quest's lock held past its wait or its
						// folder gone, costs the count this quest's refusals of
						// the run and nothing else: the rest aren't tried, since
						// each would wait on the same lock again.
						break;
					}
				}
			}
		},
	};
}

/**
 * Canonical verb registry for the quest tool. Fully
 * pi-agnostic; most of it lives in agentic-harness.core, and the
 * verbs this package adds on top are appended here.
 */

import {
	QUEST_ACTIONS as CORE_ACTIONS,
	suggestAction as suggestCoreAction,
} from "../../lib/core/quest/actions.ts";

/**
 * Verbs this package has that core's registry does not yet. `retitle`
 * landed here first because the quests under one parent needed new
 * titles the same evening, and a core release waits on a person.
 * `queue-first` and `queue-normal` came the same way, for one lab's
 * builds to go ahead of the rest that night. `orchestrate` and
 * `unorchestrate` mark a quest whose session orchestrates the quests
 * below it, while core is not published. `need-add` and `need-remove`
 * say what a quest needs of a machine, in mycelium's words, which core
 * knows nothing of. `budget` names what a quest's model calls draw on,
 * which core knows nothing of either, and `budget-sweep` names one for
 * every live quest nothing ever named one for. `necromass` reads what
 * the cells on a quest left as they ended, which core's sweep writes.
 */
const LOCAL_ACTIONS = [
	"retitle",
	"queue-first",
	"queue-normal",
	"orchestrate",
	"unorchestrate",
	"need-add",
	"need-remove",
	"budget",
	"budget-sweep",
	"necromass",
] as const;

/** Every action the quest tool takes. */
export const QUEST_ACTIONS = [...CORE_ACTIONS, ...LOCAL_ACTIONS] as const;

/** One action the quest tool takes. */
export type QuestAction = (typeof QUEST_ACTIONS)[number];

/** Whether `action` is one the quest tool takes. */
export function isQuestAction(action: string): action is QuestAction {
	return (QUEST_ACTIONS as readonly string[]).includes(action);
}

/** How much of a local verb a typo must share before it is suggested. */
const SHARED_PREFIX = 3;

/**
 * The action a mistyped one most likely meant, if any is close: core's
 * nearest by edit distance, else a local verb it is the start of.
 */
export function suggestAction(typed: string): string | undefined {
	return (
		suggestCoreAction(typed) ??
		(typed.length >= SHARED_PREFIX
			? LOCAL_ACTIONS.find((action) => action.startsWith(typed))
			: undefined)
	);
}

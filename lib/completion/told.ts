/**
 * What a side completion says when a model it was told to use can't
 * be asked: one the provider says is gone, or one the session can't
 * reach at all.
 *
 * A side completion moves on to the next model without a word, which
 * is right for a guess and wrong for a model someone named: the walk
 * went on asking two retired models for six weeks, and nobody heard
 * of it until another team's report named the tokens it billed. So a
 * named model that fails that way is said once, in words for the
 * person, through the caller's `onNotice`, and the completion goes on
 * with the next model as before.
 */

import type { ModelRef, ModelTarget } from "./resolve.ts";

/** The most of a provider's answer a notice repeats. */
const REASON_CHARS = 160;

/** True when `model` is the one `target` told the walk to use. */
export function isTold(model: ModelRef, target: ModelTarget): boolean {
	if (target.model === undefined || model.id !== target.model) return false;
	return target.provider === undefined || model.provider === target.provider;
}

/** The name a notice gives a model the walk was told to use. */
function nameOf(target: ModelTarget): string {
	return target.provider === undefined
		? `${target.model}`
		: `${target.provider}/${target.model}`;
}

/** What is said when a model the walk was told to use answers as gone. */
export function toldGone(model: ModelRef, reason: string): string {
	const said =
		reason.length > REASON_CHARS
			? `${reason.slice(0, REASON_CHARS)}...`
			: reason;
	return `Side model ${model.provider}/${model.id}, which this was told to use, is gone: its provider answered ${said}. It is passed over for a day, and the next model is asked instead.`;
}

/**
 * What is said when the model the walk was told to use is not among
 * `candidates`, or nothing when it is or none was named.
 */
export function toldMissing(
	target: ModelTarget,
	candidates: readonly ModelRef[],
): string | undefined {
	if (target.model === undefined) return undefined;
	if (candidates.some((model) => isTold(model, target))) return undefined;
	return `Side model ${nameOf(target)}, which this was told to use, is not among the models this session can reach, so the next model is asked instead.`;
}

/**
 * `say`, passing each text on the first time alone, as `said` keeps
 * them: a setting naming a model the session can't reach would
 * otherwise be said before every completion.
 */
export function sayingOnce(
	said: Set<string>,
	say: (text: string) => void,
): (text: string) => void {
	return (text) => {
		if (said.has(text)) return;
		said.add(text);
		say(text);
	};
}

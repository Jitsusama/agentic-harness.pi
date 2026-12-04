/**
 * A cloud program's call kept in a shell variable, as
 * `KUBECTL="kubectl --context prod"` keeps one, and each `$KUBECTL`
 * after it read as the call it stands for. It follows a variable set
 * by a plain `NAME=value` and used as a word of its own. It does not
 * see one set by a substitution, a `read` or a loop, one set outside
 * the text, or one that holds less than a program's name.
 */

import {
	lengthOf,
	programName,
	type ReadBudget,
	type ShellWord,
	spend,
} from "./cloud-shell.ts";

/** How many variables holding a cloud program's call are kept. */
const MOST_HELD = 64;

/** How many calls one variable is kept as set to. */
const MOST_SET = 32;

/** The calls each variable was set to, by its name, the first first. */
export type HeldCalls = Map<string, (readonly ShellWord[])[]>;

/** The calls the variable a word is, alone, was set to. */
function heldBy(
	word: ShellWord,
	held: HeldCalls,
): (readonly ShellWord[])[] | undefined {
	return held.get(/^\$\{?([A-Za-z_]\w*)\}?$/.exec(word.text)?.[1] ?? "");
}

/**
 * `words` with each `$NAME` that `held` knows replaced by a call it
 * was set to, once for each call the most-set of them was set to,
 * since a later `NAME=` may stand in a branch not taken. Each
 * `NAME=value` among them whose value names one of `programs` in any
 * word, as `sudo kubectl` does, is kept in `held`. Set anywhere and
 * used anywhere after, whatever branch or function either stands in,
 * since a call found and not run only asks. Each use spends what it
 * stands for from `budget`. Past {@link MOST_HELD} names a new one
 * isn't kept, and past {@link MOST_SET} calls the newest takes the
 * last one's place.
 */
export function withHeldPrograms(
	words: readonly ShellWord[],
	held: HeldCalls,
	programs: ReadonlySet<string>,
	budget?: ReadBudget,
): (readonly ShellWord[])[] {
	// Most commands use no variable and set none, and a script may hold
	// a great many: those are handed back as they came.
	const uses = held.size > 0 && words.some((word) => word.text.startsWith("$"));
	const most = uses
		? words.reduce(
				(count, word) => Math.max(count, heldBy(word, held)?.length ?? 0),
				1,
			)
		: 1;
	const read = uses
		? Array.from({ length: most }, (_, nth) =>
				words.flatMap((word) => {
					const calls = heldBy(word, held) ?? [];
					const call = calls[Math.min(nth, calls.length - 1)];
					if (call === undefined) return [word];
					spend(budget, lengthOf(call));
					return call;
				}),
			)
		: [words];
	for (const word of words) {
		if (!word.text.includes("=")) continue;
		const [, name, value = ""] =
			/^([A-Za-z_]\w*)=(\S[\s\S]*)$/.exec(word.text) ?? [];
		const call = value.split(/\s+/).filter((one) => one !== "");
		if (name === undefined) continue;
		if (!call.some((one) => programs.has(programName(one)))) continue;
		const set = held.get(name) ?? [];
		if (set.length === 0 && held.size >= MOST_HELD) continue;
		const same = (one: readonly ShellWord[]) =>
			one.map((w) => w.text).join(" ") === call.join(" ");
		if (set.some(same)) continue;
		held.set(name, [
			...set.slice(0, MOST_SET - 1),
			call.map((one) => ({ text: one, quoted: false })),
		]);
	}
	return read;
}

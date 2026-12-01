/**
 * How a program's options are read from its words, as getopt reads
 * them: which take the next word as their value, where they end, and
 * the line a `-c` hands on. runs.ts says which programs have which.
 */

/**
 * A program's options: the single letters that take a value, and the
 * long options that do, written without their `=`. One that
 * `abbreviates` reads a long option as getopt_long does, from any start
 * of its name; it is set only where no long option taking no value
 * starts the name of one that does, since getopt_long takes that one by
 * its whole name, and reading it as the longer would pass over the word
 * after it.
 */
export interface Options {
	readonly letters: string;
	readonly long?: ReadonlySet<string>;
	readonly abbreviates?: boolean;
}

/**
 * A program's options, as `Options` says, and the long ones that hand it
 * a line to run as its `-c` does.
 */
export interface LineOptions extends Options {
	readonly lines: ReadonlySet<string>;
}

/**
 * Where a program's own options end: the index of its first word that
 * isn't one, past a `--`. A short option whose last letter takes a value
 * takes the next word; one whose value follows its letter, or a long
 * option written with `=`, takes none.
 */
export function optionsEnd(args: string[], options: Options, from = 0): number {
	let at = from;
	while (at < args.length) {
		const word = args[at] ?? "";
		if (word === "--") return at + 1;
		if (!word.startsWith("-") || word === "-") return at;
		at += takesNext(word, options) ? 2 : 1;
	}
	return at;
}

/** Whether an option word takes the word after it as its value. */
export function takesNext(word: string, options: Options): boolean {
	if (word.startsWith("--"))
		return !word.includes("=") && named(word, options.long, options);
	const letters = word.slice(1);
	for (let at = 0; at < letters.length; at += 1) {
		if (options.letters.includes(letters[at] ?? ""))
			return at === letters.length - 1;
	}
	return false;
}

/**
 * The line a program given `options` runs, read as getopt reads its
 * words wherever they sit: from `-c`, alone or in a cluster such as
 * `-lc`, its line the rest of the cluster or else the next word, or from
 * one of its long line options; none when it is given no line.
 */
export function givenLine(
	args: string[],
	options: LineOptions,
): string | undefined {
	for (let at = 0; at < args.length; at += 1) {
		const word = args[at] ?? "";
		if (word === "--") return undefined;
		if (word.startsWith("--")) {
			const equals = word.indexOf("=");
			const name = equals < 0 ? word : word.slice(0, equals);
			const value = equals < 0 ? undefined : word.slice(equals + 1);
			const valued = named(name, options.long, options);
			const lines =
				options.lines.has(name) ||
				(!options.long?.has(name) && named(name, options.lines, options));
			if (lines) return value ?? args[at + 1];
			if (valued && value === undefined) at += 1;
			continue;
		}
		if (!word.startsWith("-") || word === "-") continue;
		for (let letter = 1; letter < word.length; letter += 1) {
			const option = word[letter] ?? "";
			if (option !== "c" && !options.letters.includes(option)) continue;
			const joined = word.slice(letter + 1);
			if (option === "c") return joined === "" ? args[at + 1] : joined;
			if (joined === "") at += 1;
			break;
		}
	}
	return undefined;
}

/**
 * Whether a long option's `name` is one of `names`: the whole name, or,
 * for a program that abbreviates, a start of one. A start of more than
 * one is a mistake the program refuses, so whichever is read runs
 * nothing.
 */
export function named(
	name: string,
	names: ReadonlySet<string> | undefined,
	options: Options,
): boolean {
	if (names === undefined) return false;
	if (names.has(name)) return true;
	return (
		options.abbreviates === true &&
		name.length > "--".length &&
		[...names].some((whole) => whole.startsWith(name))
	);
}

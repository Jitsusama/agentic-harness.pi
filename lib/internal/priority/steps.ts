/**
 * A shell command read as its steps: heredocs and quotes set aside, and
 * the steps that only look at work rather than run it left out.
 */

/** A heredoc's body, from the line after `<<WORD` to WORD alone. */
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2[ \t]*(?=\n|$)/g;

/**
 * A quoted string: `$'...'` or double with its escapes, or single; or a
 * character escaped outside them, which opens no quote, as `it\'s` does
 * not (F69 on #2506).
 */
const QUOTED = /\$'(?:[^'\\]|\\[\s\S])*'|'[^']*'|"(?:[^"\\]|\\.)*"|\\[\s\S]/g;

/** Where a shell command's steps end, but for a lone `&` ({@link BACKGROUND}). */
const STEPS = /\n|;|&&|\|\|/;

/**
 * A lone `&`, which ends a step as `;` does, though the step it ends runs
 * in the background: `git push origin x & git fetch origin y` is two
 * steps. Never the `&` of `&&`, of a redirection (`>&2`, `2>&1`, `&>`,
 * `&>>`, `<&3`), of bash's `|&` pipe, or one escaped as `\&`.
 */
const BACKGROUND = String.raw`(?<![&<>|\\])&(?![&>])`;

/**
 * A quoted string, kept as it is, or a lone `&` outside one, for
 * {@link stepsOf}, which reads quotes as they are: `'a?b=1&c=2'` ends
 * no step.
 */
const QUOTED_OR_BACKGROUND = new RegExp(
	String.raw`'[^']*'|"(?:[^"\\]|\\.)*"|${BACKGROUND}`,
	"g",
);

/**
 * A command's steps as the shell runs them: quoted prose and heredocs
 * blanked, and the steps that only look left out.
 */
export function runSteps(command: string): string[] {
	return markedRunSteps(command).map(({ step }) => step);
}

/**
 * A step as {@link runSteps} gives it, whether a lone `&` sends it to
 * the background ({@link BACKGROUND}), and the subshells it runs in,
 * outermost first, each by a number of its own: what a step exports,
 * unsets or moves to reaches the later steps of its own subshells but
 * never a step outside them. The shell runs a subshell for a list a
 * lone `&` sends to the background, a compound command among it, each
 * part of a pipe of more than one, and each `( ... )` or `$( ... )`.
 */
export interface RunStep {
	readonly step: string;
	readonly background: boolean;
	readonly subshells: readonly number[];
	/**
	 * The closing words, as `fi` and `done`, that close a compound
	 * command open at this step, in order; never a case pattern's.
	 */
	readonly closes: readonly string[];
	/**
	 * Whether it starts within an array's words, as the lines of a
	 * `kw=(` that spans several do, so none of its words is a command.
	 */
	readonly inArray: boolean;
	/**
	 * Whether it starts within the body of an `if`, a `case` or a loop,
	 * which may run once, many times or never.
	 */
	readonly inBranch: boolean;
	/**
	 * Whether it starts within a `case`'s arms, any of which may run or
	 * none, so what one sets may not reach past its `esac`.
	 */
	readonly inCase: boolean;
	/**
	 * Whether it runs only where the step before it lets it, after `&&`
	 * or `||`, as `[ -d x ] && cd x` runs its cd.
	 */
	readonly guarded: boolean;
	/**
	 * Whether it runs only where the step before it succeeded, after
	 * `&&`, as `cd x && git push` runs its push only from x.
	 */
	readonly afterSuccess: boolean;
	/**
	 * Whether every join after it, to the command's end, is `&&`, read
	 * from the command as written, before any step is dropped, so each
	 * step after it runs only where it succeeded: `cd x && echo hi && git
	 * push` holds, `cd x; echo go && git push` doesn't (F42, F44, F64 of
	 * the rounds on #2526).
	 */
	readonly andToEnd: boolean;
}

/**
 * {@link runSteps}, each marked as {@link RunStep} says. The `&` sends
 * its whole list to the background, back to the `;`, line or `&` before
 * it, as `a && b | c &` runs all three there, and a compound command
 * whole, as `{ a; b; } &` and `if a; then b; fi &` run every step of it
 * there (see {@link shellShape}).
 */
export function markedRunSteps(command: string): RunStep[] {
	return markedShellSteps(command).filter(({ step }) => !onlyLooks(step));
}

/**
 * Every step of a command as {@link shellSteps} gives it, marked as
 * {@link RunStep} says, and whether a pipe feeds it. A line break after
 * `&&`, `||` or `|` goes on with the list, as the shell reads it, so
 * it ends no step.
 */
export function markedShellSteps(
	command: string,
): (RunStep & { readonly piped: boolean })[] {
	const pieces = blanked(command).split(SEPARATED);
	// The same split with quoted parens blanked too, for the shape alone:
	// a quoted `(` opens nothing (F43 on #2506), while the step itself
	// keeps them, as a quoted `cd "a(b)"` names `a(b)`. A paren blanked to
	// a space makes or ends no step, so the two split alike.
	const shapes = blanked(command, true).split(SEPARATED);
	const steps: string[] = [];
	const shaped: string[] = [];
	const ends: string[] = [];
	for (let at = 0; at < pieces.length; at += 2) {
		const step = pieces[at] ?? "";
		const end = pieces[at + 1] ?? "";
		const before = ends.at(-1);
		if (step.trim() === "" && end === "\n" && JOINS.has(before ?? "")) {
			continue;
		}
		steps.push(step);
		shaped.push(shapes[at] ?? step);
		ends.push(end);
	}
	const { background, subshells, closes, inArray, inBranch, inCase } =
		shellShape(shaped, ends);
	return steps.map((step, at) => ({
		step,
		background: background[at] ?? false,
		subshells: subshells[at] ?? [],
		closes: closes[at] ?? [],
		inArray: inArray[at] ?? false,
		inBranch: inBranch[at] ?? false,
		inCase: inCase[at] ?? false,
		guarded: ends[at - 1] === "&&" || ends[at - 1] === "||",
		afterSuccess: ends[at - 1] === "&&",
		andToEnd: ends.slice(at, -1).every((end) => end === "&&"),
		piped: ends[at - 1] === "|",
	}));
}

/**
 * The words that open a compound command, by the word that closes it.
 * A `(` opens a subshell wherever it starts a word, or follows a `$`.
 */
const OPENED_BY: ReadonlyMap<string, string> = new Map([
	["if", "fi"],
	["while", "done"],
	["until", "done"],
	["for", "done"],
	["select", "done"],
	["case", "esac"],
	["{", "}"],
]);

/** The words that close a compound command {@link OPENED_BY} opens. */
const CLOSERS: ReadonlySet<string> = new Set(OPENED_BY.values());

/** The closers of the compounds whose bodies may not run: `fi`, `done`, `esac`. */
const BRANCHING: ReadonlySet<string> = new Set(["fi", "done", "esac"]);

/** The words a command may follow in the same step, as `then` and `!` do. */
const LEAD_INTO: ReadonlySet<string> = new Set([
	"then",
	"do",
	"else",
	"elif",
	"!",
	"time",
	"if",
	"while",
	"until",
	"{",
]);

/** A compound command or subshell as {@link shellShape} opens it. */
interface Frame {
	/** The word that closes it, `)` for a subshell. */
	readonly closer: string;
	/** The step it opens in. */
	readonly at: number;
	/**
	 * Whether it is a `$(...)`, or a `<(...)` or `>(...)`, a substitution
	 * rather than a subshell.
	 */
	readonly substitution?: boolean;
	/**
	 * Whether it is an array's `(`, as `kw=(` opens: words to its `)`,
	 * however many lines it spans, rather than a command or a subshell.
	 */
	readonly array?: boolean;
}

/**
 * How deep each step of a command sits in its compound commands and
 * subshells, read from its words without a full parser: `if` to `fi`,
 * `while`, `until`, `for` and `select` to `done`, `case` to `esac`, `{`
 * to `}`, and `(` or `$(` to `)`. A closer that closes nothing open is
 * read as a word, as a `case` pattern's `)` is. Each step says the depth
 * it starts at, the depth it ends at, the least depth it reaches, and the
 * step that opened what it closed to reach that, so a list that ends in
 * `fi &` reaches back to its `if`.
 */
function depths(steps: readonly string[]): {
	readonly before: number[];
	readonly after: number[];
	readonly low: number[];
	readonly opened: number[];
	readonly closes: string[][];
	readonly inArray: boolean[];
	readonly inBranch: boolean[];
	readonly inCase: boolean[];
	readonly subshells: { readonly from: number; readonly to: number }[];
} {
	const open: Frame[] = [];
	const before: number[] = [];
	const after: number[] = [];
	const low: number[] = [];
	const opened: number[] = [];
	const closes: string[][] = [];
	const inArray: boolean[] = [];
	const inBranch: boolean[] = [];
	const inCase: boolean[] = [];
	const subshells: { from: number; to: number }[] = [];
	const close = (closer: string, at: number): boolean => {
		const frame = open.at(-1);
		if (frame?.closer !== closer) return false;
		open.pop();
		// A `$(...)` within one step runs apart from the step, but the step
		// itself still runs in the shell, as `cd ~/w $(true)` does; so it, and
		// a subshell inside it, is none of the step's (F31 on #2506). One
		// across steps still keeps the steps inside it to itself.
		const within = (one: Frame) => one.substitution === true && one.at === at;
		if (
			closer === ")" &&
			frame.array !== true &&
			!within(frame) &&
			!open.some(within)
		) {
			subshells.push({ from: frame.at, to: at });
		}
		if (open.length < (low[at] ?? 0)) {
			low[at] = open.length;
			opened[at] = frame.at;
		}
		return true;
	};
	for (const [at, step] of steps.entries()) {
		before[at] = open.length;
		low[at] = open.length;
		opened[at] = at;
		closes[at] = [];
		inArray[at] = open.at(-1)?.array === true;
		inBranch[at] = open.some(({ closer }) => BRANCHING.has(closer));
		inCase[at] = open.some(({ closer }) => closer === "esac");
		let command = true;
		for (const whole of step.trim().split(/\s+/).filter(Boolean)) {
			let word = whole;
			// Within an array, even on a line of its own, a word is a word.
			if (open.at(-1)?.array === true) command = false;
			while (word.startsWith("(")) {
				open.push({ closer: ")", at });
				word = word.slice(1);
			}
			const opens = OPENED_BY.get(word);
			if (command && opens !== undefined) {
				open.push({ closer: opens, at });
				command = LEAD_INTO.has(word);
				continue;
			}
			// A closer glued to a `)` or a redirection, as `fi)`, `done<f` and
			// `done&>log` are, closes as the shell splits it (F49, F64, F19 on
			// #2506); what is glued on is read on below. A case pattern
			// spelled `done)` closes nothing, since no `done` is open on top.
			const closer = /^[^)<>&]*/.exec(word)?.[0] ?? word;
			if (command && CLOSERS.has(closer)) {
				if (close(closer, at)) closes[at]?.push(closer);
				if (closer === word) continue;
				word = word.slice(closer.length);
			}
			// A bare `(` starts a command, so the word after it may open one,
			// as `( if` does (F1, F2 of 2cb083a7's round on #2506).
			if (word === "" || (command && LEAD_INTO.has(word))) continue;
			command = false;
			let previous = "";
			const chars = [...word];
			for (const [index, char] of chars.entries()) {
				const after = previous;
				previous = after === "\\" ? "" : char;
				// An escaped paren, as `find . \( -name x \)` has, is a word.
				if (after === "\\") continue;
				if (char === "(") {
					// An array's `(`, as `kw=(` and `kw+=(` have, holds words, not a
					// command, so a `for` in it opens nothing, and its `)` ends no
					// subshell (F5 of d990bdee's round, F1 and F2 of 5512eb30's).
					const array = after === "=";
					open.push({
						closer: ")",
						at,
						substitution: after === "$" || after === "<" || after === ">",
						array,
					});
					if (array) continue;
					// What follows a `(` within a word starts a command too: a
					// `$(if` opens its if, and a word ending `$(` leaves the next
					// word to open one.
					const rest = chars.slice(index + 1).join("");
					const opens = OPENED_BY.get(rest);
					if (opens !== undefined) {
						open.push({ closer: opens, at });
						command = LEAD_INTO.has(rest);
						break;
					}
					if (rest === "") command = true;
				} else if (char === ")") {
					const pattern = open.at(-1)?.closer === "esac";
					if (pattern) command = true;
					else close(")", at);
				}
			}
		}
		after[at] = open.length;
	}
	const last = steps.length - 1;
	while (open.length > 0) close(open.at(-1)?.closer ?? "", last);
	return {
		before,
		after,
		low,
		opened,
		closes,
		inArray,
		inBranch,
		inCase,
		subshells,
	};
}

/**
 * Which of a command's steps a lone `&` sends to the background, and the
 * subshells each runs in, as {@link RunStep} says: a list the `&` ends,
 * back across `&&`, `||` and `|` at its own depth and across each
 * compound command it holds, from its first word; each part of a pipe of
 * more than one, a compound command whole; and each `( ... )`.
 */
function shellShape(
	steps: readonly string[],
	ends: readonly string[],
): {
	readonly background: boolean[];
	readonly subshells: number[][];
	readonly closes: string[][];
	readonly inArray: boolean[];
	readonly inBranch: boolean[];
	readonly inCase: boolean[];
} {
	const shape = depths(steps);
	const { before, after, low, opened } = shape;
	// The step a command ending at `at` starts in: the one that opened
	// the compound command it closes, or its own.
	const commandStart = (at: number) =>
		(after[at] ?? 0) === (low[at] ?? 0) ? (opened[at] ?? at) : at;
	const listStart = (at: number) => {
		const depth = after[at] ?? 0;
		let start = commandStart(at);
		while (
			start > 0 &&
			JOINS.has(ends[start - 1] ?? "") &&
			(after[start - 1] ?? 0) === depth
		) {
			start = commandStart(start - 1);
		}
		return start;
	};
	// The step a command starting at `at` ends in: the one that closes
	// every compound command it opens.
	const commandEnd = (at: number) => {
		let end = at;
		while (end < steps.length - 1 && (after[end] ?? 0) > (before[at] ?? 0)) {
			end += 1;
		}
		return end;
	};
	const background = steps.map(() => false);
	const units = new Map<string, { from: number; to: number }>();
	const unit = (from: number, to: number) => {
		units.set(`${from}-${to}`, { from, to });
	};
	for (const { from, to } of shape.subshells) unit(from, to);
	for (const [at, end] of ends.entries()) {
		if (end === "&") {
			const from = listStart(at);
			for (let step = from; step <= at; step += 1) background[step] = true;
			unit(from, at);
		}
		if (end === "|" && at + 1 < steps.length) {
			unit(commandStart(at), at);
			unit(at + 1, commandEnd(at + 1));
		}
	}
	const ordered = [...units.values()].sort(
		(one, other) => one.from - other.from || other.to - one.to,
	);
	const subshells = steps.map((_, at) =>
		ordered.flatMap(({ from, to }, id) => (from <= at && at <= to ? [id] : [])),
	);
	return {
		background,
		subshells,
		closes: shape.closes,
		inArray: shape.inArray,
		inBranch: shape.inBranch,
		inCase: shape.inCase,
	};
}

/**
 * Each of `steps`, read in order with what the steps before it left in
 * `state`: `read` gives a step's value and the state after it. A step
 * in a subshell leaves its state to the later steps of that subshell
 * alone; once the subshell ends, the state is the shell's own again, as
 * it was when the subshell began. Where only part of the state is the
 * shell's, as a variable is and the compound commands it is reading
 * through are not, `restore` takes the state within and the one it began
 * with and gives the state after.
 */
export function throughSubshells<Step extends RunStep, State, Value>(
	steps: readonly Step[],
	start: State,
	read: (step: Step, state: State) => readonly [Value, State],
	restore: (within: State, began: State) => State = (_, began) => began,
): Value[] {
	let state = start;
	const open: { readonly id: number; readonly state: State }[] = [];
	return steps.map((step) => {
		const left = open.findIndex(({ id }) => !step.subshells.includes(id));
		const leaving = open[left];
		if (leaving !== undefined) {
			state = restore(state, leaving.state);
			open.splice(left);
		}
		for (const id of step.subshells) {
			if (!open.some((one) => one.id === id)) open.push({ id, state });
		}
		const [value, next] = read(step, state);
		state = next;
		return value;
	});
}

/**
 * Whether a step only looks, past what it runs under: a step finding a
 * tool, as `direnv exec . which changed-checks` does, or asking it how
 * it is called, as `changed-checks --help` does, runs none of its work.
 * On 10 November those three waited 964 s, 104 s and 754 s for a turn
 * as a run of changed-checks, while memory was short.
 */
function onlyLooks(step: string): boolean {
	const bare = programPart(step);
	return LOOKS.test(bare) || asksHowToCall(bare);
}

/**
 * A step past the variables it sets and what it runs under
 * ({@link UNDER}), so its first word is the program it runs.
 */
export function programPart(step: string): string {
	let bare = step.replace(ASSIGNMENTS, "");
	for (let under = UNDER.exec(bare); under; under = UNDER.exec(bare)) {
		bare = bare.slice(under[0].length);
	}
	return bare;
}

/**
 * What a step runs under, as its first words: a subshell or a
 * substitution it opens, a loop over what one finds, a time limit, a
 * changed environment, or direnv's environment for a folder. A time
 * limit's options read one way only: `-s` and `-k` take the word after
 * them and no other option is read as either.
 */
export const UNDER =
	/^\s*(?:\(\s*|\$\(\s*|for\s+\w+\s+in\s+\$\(\s*|timeout(?:\s+-[sk]\s+\S+|\s+--\w[\w-]*(?:=\S+)?|\s+-(?![sk](?:\s|$))\w[\w-]*(?:=\S+)?)*\s+\S+\s+|env(?:\s+-u\s+\S+|\s+-i|\s+[A-Za-z_]\w*=\S*)*\s+|direnv\s+exec\s+\S+\s+)/;

/** The flags that ask a tool how it is called or which version it is. */
const ASKS = new Set(["--help", "-h", "--version"]);

/** Whether a step's arguments, up to what it writes to, only ask {@link ASKS}. */
export function asksHowToCall(step: string): boolean {
	const args: string[] = [];
	for (const word of step.trim().split(/\s+/).slice(1)) {
		if (/^(?:\d|&)?>|^[|;&)]/.test(word)) break;
		args.push(word);
	}
	return args.length > 0 && args.every((arg) => ASKS.has(arg));
}

/**
 * A quoted string (`$'...'` with its escapes) or an escaped character,
 * kept as it is, or a comment: a `#` starting a word outside quotes, to
 * the end of its line, which the shell never runs. `$#`, `${#x}` and
 * `.#checks` start no word. A backslash ending a line joins the next to
 * it, so a `#` there starts a word.
 */
const COMMENT =
	/\$'(?:[^'\\]|\\[\s\S])*'|'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[^\n]|(^|[\s;&|()])#[^\n]*/g;

/**
 * A command with its heredocs' bodies and its comments taken out. On 22
 * November a `# cargo check` comment beside two systemd-run starts held
 * the whole command as a build (48UZ44).
 */
export function withoutComments(command: string): string {
	return command
		.replace(HEREDOC, "\n")
		.replace(COMMENT, (match, before: string | undefined) =>
			before === undefined ? match : before,
		);
}

/** A command's steps as the shell runs them, quoted prose, comments and heredocs blanked. */
export function shellSteps(command: string): string[] {
	return markedShellSteps(command).map(({ step }) => step);
}

/**
 * Whether a command runs a step behind a lone `&` ({@link BACKGROUND}),
 * outside quoted prose, comments and heredocs. {@link shellSteps} drops
 * the `&` it splits at, so a reader that must refuse one asks this.
 */
export function runsInBackground(command: string): boolean {
	return new RegExp(BACKGROUND).test(blanked(command));
}

/**
 * A command's steps as {@link shellSteps} gives them, each saying
 * whether a pipe feeds it, as `rg node` is fed in `ps aux | rg node`.
 */
export function pipedSteps(
	command: string,
): (RunStep & { readonly piped: boolean })[] {
	return markedShellSteps(command);
}

/**
 * A command with its heredocs, comments and quoted prose blanked, and
 * with `parens`, the parens left in a quoted word too, but a `$(...)`'s.
 */
function blanked(command: string, parens = false): string {
	return (
		withoutComments(command)
			// A pipe or a semicolon inside the word is its own, as in
			// `pgrep -af 'run-subtests|changed-checks'`, and splits no step.
			// Spaces only inside a `$(...)`, as in a flake pinned with
			// `?rev=$(git rev-parse HEAD)`, still make one word.
			.replace(QUOTED, (quoted) => {
				if (quoted.startsWith("\\")) return quoted;
				if (/\s/.test(quoted.replace(/\$\([^()]*\)/g, ""))) return "''";
				const word = quoted
					.slice(quoted.startsWith("$") ? 2 : 1, -1)
					.replace(/[|;&]/g, " ");
				return parens
					? word.replace(/\$\([^()]*\)|[()]/g, (part) =>
							part.length === 1 ? " " : part,
						)
					: word;
			})
	);
}

/** What joins a step to the next in one list, which a lone `&` ends. */
const JOINS: ReadonlySet<string> = new Set(["|", "||", "&&"]);

/**
 * Where a command's steps and the parts of its pipes end, a lone `&`
 * among them ({@link BACKGROUND}), kept in the split so a step knows
 * what came before it. Read once quotes are blanked.
 */
const SEPARATED = new RegExp(String.raw`(\n|;|&&|\|\|?|${BACKGROUND})`);

/**
 * A git command that only reads the history, past options such as
 * `-C <dir>` and `--no-pager`: `git grep -n 'changed-checks' origin/main`
 * waited 51 s for a turn as an evaluation of every check. Each option
 * reads one way only, as in world-walk.ts's `GIT_WALK`: `-c` and `-C`
 * take the word after them and no other option is read as either, so a
 * long run of options before a subcommand that isn't a read fails at
 * once rather than trying every way to split them.
 */
const GIT_READS = String.raw`git(?:\s+(?:-C\s+\S+|-c\s+\S+|--\w[\w-]*(?:=\S+)?|-(?![cC](?:\s|$))\w[\w-]*(?:=\S+)?))*\s+(?:grep|log|show|diff|blame|status|ls-files|ls-tree|rev-parse|rev-list|cat-file|shortlog|describe|merge-base)\b`;

/**
 * A step whose command finds processes or text, or reports on them, or
 * reads a file, a path or git's history, as
 * `readlink -f $d/bin/nixos-test-driver` does without running the driver.
 */
const LOOKS = new RegExp(
	String.raw`^\s*(?:sudo\s+)?(?:(?:pgrep|pkill|pidof|ps|kill|killall|grep|egrep|fgrep|rg|systemctl|journalctl|echo|printf|which|whereis|type|readlink|realpath|ls|stat|file|cat|head|tail|wc|test)\b|command\s+-[vV]\b|\[\s|${GIT_READS})`,
);

/**
 * Variables set at the start of a step, as `A=1 B="two" cmd` sets two.
 * One set from `$(` leaves the command inside, since that is what the
 * step runs: `w=$(readlink -f x)` reads, `d=$(nix build ...)` builds.
 */
export const ASSIGNMENTS =
	/^\s*(?:export\s+)?(?:[A-Za-z_][A-Za-z0-9_]*=(?:\$\(\s*|(?:"[^"]*"|'[^']*'|\S*)(?:\s+|$)))+/;

/** A command's steps, in order, each whole, never a line of a heredoc or a comment. */
export function stepsOf(command: string): string[] {
	return withoutComments(command)
		.replace(QUOTED_OR_BACKGROUND, (match) =>
			match.startsWith("'") || match.startsWith('"') ? match : "\n",
		)
		.split(STEPS)
		.map((step) => step.replace(ASSIGNMENTS, "").trim())
		.filter((step) => step !== "");
}

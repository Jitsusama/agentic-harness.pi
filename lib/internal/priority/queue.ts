/**
 * The machine's queue: heavy work takes turns by the room it needs.
 *
 * Every pi session on the machine shares one queue, kept as files in
 * the account's runtime directory (see folder.ts), with no daemon and
 * nobody in charge: whichever session looks next starts the next job.
 * An agent learns nothing new. Its bash call runs as it always did; the
 * harness reads what kind of work the command is from one map, so no
 * agent names its own place, and the command's shell waits for its
 * turn before it starts. pi itself never waits, only the shell does.
 *
 * What a turn is decided by:
 *
 * - **Memory**, the one hard limit: CPU is shared by weight, so an idle
 *   build only takes what nobody else wants, but memory past what the
 *   machine has is what systemd-oomd ends work for. A job starts when
 *   the memory left past the floors core.nix keeps for Joel's programs
 *   covers what its kind needs, and pressure is under a set point,
 *   which only quick work too small to feel waits past (see
 *   `LIGHT_GIB` in needs.ts).
 * - **Kinds held to a number at once**: VMs, whose tests time out when
 *   they share the CPU with too much else. The VMs running are counted
 *   on the machine as well as in the queue, since a command can pick
 *   its check from a variable the queue can't read, and a session on
 *   older code runs its VMs outside the queue. And walks of World's git
 *   objects, whose packs evict each other from the page cache that the
 *   memory available counts as free (see {@link WALKS_AT_ONCE}), and
 *   which go one at a time once memory stalls (see needs.ts's walksAtOnce).
 * - **Order**: timed work before bulk, quick work before the rest of
 *   bulk, then work another session waits on (see awaited.ts), then the
 *   oldest first. Walks of World's objects then take the places walks
 *   hold by the class their caller gave World's push gate
 *   (`WORLD_PUSH_CLASS`, 0 first, see push-class.ts), and within a class
 *   pushes, fetches of main and a branch's own work ahead of other
 *   walks, each in the order they had. A job its limit holds back lets
 *   the next one past; a
 *   job memory holds back holds everyone behind it but quick work, one
 *   quick job at a time, so a big job is never starved by small ones
 *   slipping in and a check of seconds never waits on it; once the
 *   memory it waits for is held by a long run, it holds only the work
 *   that would still run when that ends.
 * - **One at a time, a little apart**: memory is read a moment after
 *   it is taken, and everyone reacting at once to one reading is what
 *   makes a group overshoot and swing back, so turns are given out one
 *   at a time, a few seconds apart, with what was just started counted
 *   as taken until it has had time to grow.
 *
 * The room left over is said too ({@link roomLeft}): the queue only
 * fills the machine with work somebody starts, and most of the idle
 * minutes measured on 22 October (35 of 43 under half busy) had no VM
 * running at all, while agents ran their tests one after another.
 *
 * This file reads what kind of work a command is. The rest of the queue
 * lives beside it, each part in the file its reason to change names, and
 * every name other files take from the queue is still said from here.
 */

import { homedir } from "node:os";
import {
	CARGO,
	CHANGED_CHECKS,
	EVAL_TESTS,
	EVAL_TESTS_GIB,
	EVALUATES,
	EVERY_CHECK,
	type Kind,
	NIX_FAST_BUILD,
	needsGibOf,
	SYSTEM_EVALUATION,
	THERE_HERE,
} from "./needs.ts";
import { programsRun } from "./programs-run.ts";
import { MOST_SHELLS_DEEP, shellBodies } from "./shell-bodies.ts";
import { markedRunSteps, type RunStep, runSteps, stepsOf } from "./steps.ts";
import {
	GIT_WALK,
	onlyPushesDry,
	worldWalkSteps,
	worldWalks,
} from "./world-git-walks.ts";
import {
	searchesHomeWhole,
	searchesWorldWhole,
	type Where,
} from "./world-walk.ts";

export {
	CAPPED_NIX,
	CAPS_BUILDS_FROM_CPU_PRESSURE,
	FEWER_VMS,
	GREW_BYTES,
	MOST_CPU_PRESSURE_BESIDE_VMS,
	MOST_CPU_PRESSURE_FOR_BUILDS,
	MOST_FLOORS_CPU_PRESSURE,
	MOST_FLOORS_PRESSURE,
	MOST_IO_PRESSURE_FOR_BUILDS,
	MOST_MEMORY_PRESSURE,
	MOST_MEMORY_STALL_FOR_ONE,
	MOST_VMS,
	pressedPast,
	QUICK_NIX,
	QUICK_OUTRUN_MS,
	VM_SETTLE_MS,
	VM_SPREAD_MS,
	VM_STEADY_MS,
} from "./bounds.ts";
export {
	isVm,
	type Job,
	type Offload,
	type Pressed,
	type Room,
	type RoomLeft,
	RULES,
	type Rules,
	type WaitedOn,
	type WaitReason,
} from "./job.ts";
export {
	CHANGED_CHECKS_GIB,
	CHANGED_CHECKS_SENT_GIB,
	CLASS_OF,
	type Class,
	EVAL_TESTS_GIB,
	EVALUATION_GIB,
	EVERY_CHECK_GIB,
	type Kind,
	NEEDS_GIB,
	needsGibOf,
	ONE_WALK_FROM_PRESSURE,
	PUSH_GIB,
	runsChangedChecks,
	WALKS_AT_ONCE,
} from "./needs.ts";
export {
	JOINS_FOR_MS,
	KEEPS_LINE_FOR_MS,
	LENDING_WAIT_MS,
	nextTurn,
	PASS_AFTER_MS,
	RAMP_MS,
	RULES_VERSION,
	roomLeft,
	roomSaid,
	SPREAD_MS,
	WALK_SETTLES_MS,
	waitingInOrder,
	waitReasons,
	waitsWithRoom,
} from "./next-turn.ts";
export { stepsOf } from "./steps.ts";
export {
	pushesRoomWorld,
	pushesWithin,
	pushesWorld,
	skipsWorldPushHooks,
	type Where,
	walkOf,
} from "./world-walk.ts";

/**
 * The least a command is held to whatever its earlier runs held: a zone's
 * evaluation tests' {@link EVAL_TESTS_GIB} when a step of it runs them,
 * else nothing. A chain that runs them last may have stopped before them
 * every time it ran, so what it held then says nothing of them.
 */
export function leastGibOfCommand(command: string): number {
	return runSteps(command).some((step) => EVAL_TESTS.test(step))
		? EVAL_TESTS_GIB
		: 0;
}

/** The type checkers: TypeScript's own, Vue's over it, and the Go port. */
const CHECKER = "(?:vue-tsc|tsc|tsgo)";

/**
 * What leaves a type check out, read only up to the end of its own
 * command, so a pipe's `grep -v` is not its: the runs that compile
 * nothing, asking its version or help or writing a config, and a watch,
 * which never ends and would hold a turn for good. `-v` asks the version
 * except under `-b`, where it means --verbose over a whole build.
 */
const COMPILES_NOTHING = String.raw`(?![^\n|]*\s(?:--version|-h|--help|--all|--init|--showConfig|--clean|-w|--watch)(?![\w-]))(?!(?![^\n|]*\s(?:-b|--build)(?![\w-]))[^\n|]*\s-v(?![\w-]))`;

/**
 * A type check: a checker by its name, or by its path in a bin folder,
 * or TypeScript's own entry run by node, over a project or files, each
 * holding a gigabyte and a core for minutes. Two took no turn on
 * the Mac at load 155 to 264 on 16 November (VRZKID). Only a bin
 * folder's path counts, since `rm -rf dist/tsc` works on a folder
 * named tsc rather than running one; a path is read only from the start
 * of its word, so a long one costs a single pass.
 */
const TYPE_CHECK = new RegExp(
	String.raw`(?:(?<![\w./-])${CHECKER}|(?<!\S)\S*\/\.?bin\/${CHECKER}|(?<!\S)\S*\/typescript\/lib\/tsc\.js)(?![\w./-])${COMPILES_NOTHING}`,
);

/**
 * A runner's flags, each with its value if it takes one, as `-C dir`,
 * `--filter=x` and `-r` are. A flag opens with one dash or two and then
 * a word character, so each reads one way and a long run of them that
 * fails to match fails in a single pass.
 */
const RUNNER_FLAGS = String.raw`(?:\s+-{1,2}\w[\w-]*(?:=\S*|\s+[^\s-]\S*)?)*`;

/**
 * A package script named typecheck or type-check, or either with
 * `:<anything>` after it, run by pnpm, bun or yarn (yarn in a workspace
 * too), or npm's run, with flags before and after `run`. A watch is left
 * out as {@link COMPILES_NOTHING} leaves tsc's out: a script named for
 * one, or one given `-w` or `--watch`.
 */
const TYPE_CHECK_SCRIPT = new RegExp(
	String.raw`(?<![\w./-])(?:(?:pnpm|bun)${RUNNER_FLAGS}(?:\s+run${RUNNER_FLAGS})?|yarn${RUNNER_FLAGS}(?:\s+workspace\s+\S+)?(?:\s+run${RUNNER_FLAGS})?|npm${RUNNER_FLAGS}\s+run(?:-script)?${RUNNER_FLAGS})\s+(?!\S*watch)type-?check(?::[\w-]+)*(?![\w:-])(?![^\n|]*\s(?:-w|--watch)(?![\w-]))`,
);

/**
 * Tectonix's build or install of a World target, which evaluates World
 * and builds it: on 3 December six ran at once, none waiting a turn, at
 * a load of 99 to 115 on 12 cores (76BFA599). Its run is left out but
 * for evalTests, as one can serve for as long as it runs.
 *
 * tec counts only as the program a step runs, by its name or its path
 * through a bin folder, past what the step sets and runs under and the
 * shell's words that open its part of a compound command: `mv tec
 * build` and `cp ~/bin/tec install/` move files (lean 000004 on #2698,
 * A). Its words are spaced within the step, so they never cross the
 * line that joins two, and one asked for its help builds nothing
 * (council 000018 on #2696). An option's name opens with a word
 * character, so `--ab` reads only one way, and the help is looked for
 * only once a space follows tec, so a step of words like tech isn't
 * scanned again from each (lean 000004, B).
 */
const TEC_BUILDS =
	/^\s*(?:\S*\/\.?bin\/)?tec(?=[ \t])(?![^\n|]*[ \t](?:--help|-h)(?![\w-]))(?:[ \t]+--?\w[\w-]*(?:=\S+|[ \t]+[^\s-]\S*)?)*[ \t]+(?:build|install)(?![\w-])/;

/** A test of what runs, one step a line, as `kindOf` joins them. */
interface ReadsRuns {
	readonly test: (runs: string) => boolean;
}

/**
 * A merge gate's check, by a script named for a gate, run as its program
 * or by a shell: `merge-gate.sh check`, `./main-gate.sh check --there x`.
 * It evaluates here even where it sends the build elsewhere: at 12:32 on
 * 3 December three began within 96 seconds and each evaluated for two
 * minutes at once, while nothing held a turn (76BFA599). Gate stands as
 * a word of the name, so `navigate.sh` and `gateway.sh` are not gates,
 * and asking a check for its help runs none.
 */
const GATE_CHECKS =
	/^\s*(?:(?:\S*\/)?(?:ba|da|z)?sh(?:\s+-[a-zA-Z]+)*\s+)?(?:\S*\/)?(?:[\w.-]*[_-])?gate(?:[_-][\w.-]*)?\.sh\s+check(?![\w-])(?![^\n|;&]*\s(?:--help|-h)(?![\w-]))/;

/** Whether any step of `runs` runs a merge gate's check ({@link GATE_CHECKS}). */
const GATE_CHECK: ReadsRuns = {
	test: (runs) =>
		runs
			.split("\n")
			.some((step) =>
				programsRun(step).some((program) => GATE_CHECKS.test(program)),
			),
};

/** Whether any step of `runs` builds or installs with Tectonix. */
const TEC_BUILD: ReadsRuns = {
	test: (runs) =>
		runs
			.split("\n")
			.some((step) =>
				programsRun(step).some((program) => TEC_BUILDS.test(program)),
			),
};

/**
 * The one map from a command to its kind, first match winning. A VM
 * test is a VM or a test driver run here; building a test's driver is a
 * build; a VM check is a Nix build or check of something named for a
 * VM test, which the daemon runs.
 */
const KINDS: readonly (readonly [ReadsRuns, Kind])[] = [
	[
		// Each as a program, not a store path or folder named after one, as
		// `/nix/store/<hash>-nixos-test-driver-1.1/lib` is: a grep there
		// waited for a turn as a VM test.
		/\bqemu-system-[\w-]+(?![\w.*/-])|\bqemu-kvm(?![\w.*/-])|\bnixos-test-driver(?![\w.*/-])|\/bin\/run-[\w-]+-vm\b|(?<![\w./-])run-subtests(?![\w.-])(?!\s+--there\b)/,
		"vm-test",
	],
	[/\bnix\s+build\b[^\n]*\.driver\b/, "build"],
	// A dry run only evaluates: one naming a VM check waited 16th in line
	// for a VM slot on 29 October.
	[/\bnix\s+build\b[^\n]*\s--dry-run\b/, "build"],
	[
		/\bnix(?:\s+--?\S+)*\s+(?:build|flake\s+check)\b[^\n]*(?:\bvm-|\.vm\b|nixosTests|vmTest)/,
		"vm-check",
	],
	[
		new RegExp(`${THERE_HERE}[^\\n]*(?:\\bvm-|\\.vm\\b|nixosTests|vmTest)`),
		"vm-check",
	],
	[
		new RegExp(
			`${CHANGED_CHECKS.source}(?=[^\\n]*\\s--build\\b)(?![^\\n]*\\s--no-vm\\b)`,
		),
		"vm-check",
	],
	[new RegExp(`${CARGO}bench\\b|\\bhyperfine\\b`), "benchmark"],
	[
		new RegExp(
			[
				// nix-build as a program, not a build's cgroup or a glob over them,
				// as in `$D/nix-build-*`, which held a read-only loop 315 s.
				/\bnix\s+flake\s+check\b|\bnix\s+build\b|\bnix-build(?![\w.*-])|\bnixos-rebuild\b/,
				// An image for containers, which compiles what it holds.
				/\b(?:podman|docker)\s+(?:buildx\s+|compose\s+)?build\b|\bbuildah\s+(?:build|bud)\b/,
				/\b(?:darwin-rebuild\s+(?:switch|build|check|test)|home-manager\s+(?:switch|build))\b/,
				NIX_FAST_BUILD,
				EVAL_TESTS,
				new RegExp(
					`${CARGO}(?:build|b|check|c|clippy|test|t|nextest|run|r|install|doc|llvm-cov|miri|insta)\\b`,
				),
				/\bmake\b[^\n]*\s-j\s*\d*|\bcmake\s+--build\b|\bgo\s+(?:build|test|install|vet)\b/,
				// A test suite's workers fill the cores as a build does: vitest as
				// a program, not a file named for it, and the package scripts
				// that run it. Several ran at once at 21:09 on 7 November. npm's
				// test is left alone: a work project's deploy waits on its, which
				// is timed work rather than bulk (N3Q98W).
				/(?<![\w./-])vitest(?![\w.-])|\bpnpm\s+(?:run\s+)?(?:check|test(?::[\w-]+)?)(?![\w:-])/,
				TYPE_CHECK,
				TYPE_CHECK_SCRIPT,
			]
				.map((pattern) => pattern.source)
				.join("|"),
		),
		"build",
	],
	[TEC_BUILD, "build"],
	[GATE_CHECK, "build"],
	[CHANGED_CHECKS, "build"],
	[new RegExp(THERE_HERE), "build"],
	[EVERY_CHECK, "build"],
];

/**
 * The kind of heavy work a command runs, read only where the shell runs
 * it: text in quotes or a heredoc names work rather than running it.
 * A quoted single word is an argument, as a quoted flake reference
 * such as `"path:$W#checks.x86_64-linux.vm-desktop-works"` is, so it
 * is read; quoted words with spaces between them are prose. A step that
 * only looks, as `pgrep -x qemu-system-x86` does, names work without
 * running it: read as a VM, it waited 30 seconds for a turn and timed
 * out. Nothing for a command that runs none.
 */
export function kindOf(
	command: string,
	where: Where = { home: homedir() },
): Kind | undefined {
	return kindWithin(command, where, 0);
}

/**
 * {@link kindOf}, read `depth` shells in: what a shell runs from its one
 * quoted word ({@link shellBodies}) is read as a command of its own.
 */
function kindWithin(
	command: string,
	where: Where,
	depth: number,
): Kind | undefined {
	const marked = markedRunSteps(command).filter(
		({ step }) => !testsOneFile(step),
	);
	const runs = marked.map(({ step }) => step).join("\n");
	// Before a stamp: what a timed run times may be the stamp's own suite.
	if (timesARun(runs, where)) return "timed-run";
	if (stamps(runs, where)) return "stamp";
	// A search of the whole home folder runs and is spoken to on its
	// result (world-walk.ts's homeSearchWords). It walks World's
	// checkouts with everything else, so it waits as a whole-World
	// search does.
	if (searchesWorldWhole(command, where)) return "build";
	if (searchesHomeWhole(command, where) !== undefined) return "build";
	// An evaluation's expression is quoted, which reading the steps blanks
	// as prose, so what it evaluates is read from the command as written.
	if (EVALUATES.test(runs) && SYSTEM_EVALUATION.test(command)) return "build";
	const kind = KINDS.find(([pattern]) => pattern.test(runs))?.[1];
	if (kind !== undefined) return kind;
	if (depth < MOST_SHELLS_DEEP) {
		for (const body of shellBodies(command)) {
			const within = kindWithin(body, where, depth + 1);
			if (within !== undefined) return within;
		}
	}
	// A dry push with its hooks off walks nothing, so it waits behind none.
	if (onlyPushesDry(command)) return undefined;
	return worldWalks(marked, where).length > 0 ? "world-walk" : undefined;
}

/**
 * Where among `marked`, `command`'s steps as step-variable.ts's
 * `markedStepsOf` reads them, each one {@link kindOf} reads as
 * heavy work runs, in order,
 * read in one pass over them: each step by the patterns kindOf reads,
 * with what kindOf reads off the rest of the command (a work project's
 * folder, a system the command's quotes evaluate, the folders and
 * variables before a walk). Reading kindOf over each run of steps
 * instead costs the square of their count, and a quoted expression the
 * steps blank reads as no evaluation at all. None when no one step
 * runs it, as a search of a whole World checkout or home, which kindOf
 * reads off the whole command, runs none.
 */
export function heavyStepsAt(
	marked: readonly RunStep[],
	command: string,
	where: Where = { home: homedir() },
): number[] {
	// A step left out of kindOf's reading still holds its place here.
	const read = marked.map((run) =>
		testsOneFile(run.step) ? { ...run, step: "" } : run,
	);
	const runs = read.map(({ step }) => step).join("\n");
	// Read only for a step that runs a wrapper or a suite, as kindOf
	// reads it: the wrapper's path is found by backtracking, which takes
	// seconds over a command of one long word.
	let inTimedProject: boolean | undefined;
	const timedProject = () => {
		inTimedProject ??= runsInTimedProject(runs, where);
		return inTimedProject;
	};
	const evaluatesSystem = SYSTEM_EVALUATION.test(command);
	const walking = new Set(worldWalkSteps(read, where).map(({ at }) => at));
	return read.flatMap(({ step }, place) =>
		((TIMED_RUN.test(step) || NPM_TEST.test(step)) && timedProject()) ||
		STAMP_SUITE.test(step) ||
		(EVALUATES.test(step) && evaluatesSystem) ||
		KINDS.some(([pattern]) => pattern.test(step)) ||
		walking.has(place)
			? [place]
			: [],
	);
}

/** The first of {@link heavyStepsAt}, or nothing when no one step is heavy. */
export function heavyStepAt(
	marked: readonly RunStep[],
	command: string,
	where: Where = { home: homedir() },
): number | undefined {
	return heavyStepsAt(marked, command, where)[0];
}

/**
 * Whether a step is vitest run over one test file alone: one worker for
 * seconds, the focused run P9R1KI left the machine itself when every
 * other suite went to a builder (8 November). Held as a build, one
 * waited minutes behind a cargo build short of memory, for a turn it
 * barely needed.
 */
function testsOneFile(step: string): boolean {
	const words = step.trim().split(/\s+/);
	const at = words.indexOf("vitest");
	if (at < 0 || words[at + 1] !== "run") return false;
	const files: string[] = [];
	for (const word of words.slice(at + 2)) {
		// A redirection ends its arguments; what follows is a file it writes.
		if (/^(?:\d|&)?>/.test(word) || /^[|;&]/.test(word)) break;
		if (!word.startsWith("-")) files.push(word);
	}
	return files.length === 1 && /\.test\.[cm]?tsx?$/.test(files[0] ?? "");
}

/** The suite a deploy of the timed project, or of the work project beside it, runs as its stamp. */
const STAMP_SUITE =
	/(?<![\w.-])node\s+(?:\S*\/)?(?:deploy|estero)\/suite\.mjs(?![\w.-])/;

/** npm's test, which in the timed project's checkout runs the deploy's suite. */
const NPM_TEST = /(?<![\w.-])npm\s+(?:run\s+)?test(?![\w:-])/;

/**
 * A folder of the timed project, the one work project whose runs go
 * through a timing wrapper: its checkout, or a tree or snapshot of it.
 */
const TIMED_PROJECT = /(?:^|\/)[^/\s]*acceluary[^/\s]*(?:\/|$)/;

/**
 * Whether a command runs a deploy's stamp: the suite by its file, or
 * `npm test` from the timed project's own folder, named by where the command
 * runs or the `cd` it makes. Elsewhere `npm test` is somebody's tests.
 */
function stamps(runs: string, where: Where): boolean {
	if (STAMP_SUITE.test(runs)) return true;
	return NPM_TEST.test(runs) && runsInTimedProject(runs, where);
}

/** The timed project's wrapper every timed run goes through, by its file. */
const TIMED_RUN = /(?<![\w.-])node\s+(?:\S*\/)?tools\/timed\.mjs(?![\w.-])/;

/**
 * Whether a command runs one of the timed project's timed runs: its wrapper,
 * from that project's own folder. Elsewhere a `tools/timed.mjs` is
 * somebody else's.
 */
function timesARun(runs: string, where: Where): boolean {
	return TIMED_RUN.test(runs) && runsInTimedProject(runs, where);
}

/**
 * Whether a command runs in the timed project's folder, named by where it
 * runs, the `cd` it makes, or the path it gives its wrapper.
 */
function runsInTimedProject(runs: string, where: Where): boolean {
	const inIt = (path: string | undefined) =>
		path !== undefined && TIMED_PROJECT.test(path);
	const cds = [...runs.matchAll(/(?:^|\n)\s*cd\s+(\S+)/g)].map((m) => m[1]);
	const wrapper = runs.match(/(\S*)\/tools\/timed\.mjs/)?.[1];
	return inIt(where.cwd) || cds.some(inIt) || inIt(wrapper);
}

/** Each kind as a sentence names one, so every surface says it alike. */
export const KIND_SAID: Readonly<Record<Kind, string>> = {
	"vm-test": "a VM test",
	"vm-check": "a VM check",
	benchmark: "a benchmark",
	build: "a build",
	"world-walk": "a walk of World's git objects",
	stamp: "a deploy stamp",
	"timed-run": "a timed run",
};

/**
 * The step of a command that does its heavy work, whole, never a line of
 * a heredoc: a commit message naming changed-checks was once the step
 * named, and the build beside it was held to that tool's memory. A
 * zone's evaluation tests name it wherever they come in a chain, since
 * they hold the most: named by the cargo build before them, a chain's
 * peak would be charged to every plain run of that build.
 */
export function stepOf(command: string): string {
	const steps = stepsOf(command);
	return (
		steps.find((one) => EVAL_TESTS.test(one) && kindOf(one) !== undefined) ??
		steps.find((one) => kindOf(one) !== undefined) ??
		// A walk alone says nothing of the folder a `cd` before it gave it.
		steps.find((one) => GIT_WALK.test(one)) ??
		steps[0] ??
		""
	);
}

/**
 * Each step of a command that runs heavy work, in order, as written,
 * with its kind. The queue gives the whole command one turn, as the
 * heaviest of these, so a VM step beside a build makes the build hold a
 * VM slot (shell/shell-habits.ts refuses that).
 */
export function heavySteps(
	command: string,
): { readonly step: string; readonly kind: Kind }[] {
	return stepsOf(command).flatMap((step) => {
		const kind = kindOf(step);
		return kind === undefined ? [] : [{ step, kind }];
	});
}

/**
 * The memory a command of `kind` is held to need, in GiB: its heaviest
 * step's, not its first's. Y9XISP's on 24 October built changed-checks
 * and then ran it, and was held to the build's 4 GiB while the tool
 * used 11.8.
 */
export function needsGibOfCommand(kind: Kind, command: string): number {
	return Math.max(
		needsGibOf({ kind, what: stepOf(command) }),
		...stepsOf(command)
			.filter((step) => kindOf(step) !== undefined)
			.map((step) => needsGibOf({ kind, what: step })),
	);
}

/** How long a job's `what` may be before it is cut. */
const MOST_WHAT = 120;

/** The step of a command that does its heavy work, as one short line. */
export function whatOf(command: string): string {
	const step = stepOf(command);
	return step.length > MOST_WHAT ? `${step.slice(0, MOST_WHAT - 3)}...` : step;
}

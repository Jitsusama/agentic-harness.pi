/**
 * Where an `elsewhere run` runs: never on the person's own machine.
 * core.nix's elsewhere sends a heavy job wherever mycelium places it,
 * and makes it here when mycelium places it here, when the session is
 * on no quest, or when told `--here`. A word saying a machine a person
 * works at checks nothing didn't hold: on 5 December a harness check
 * sent through it from the desktop ran there (OSPHT4), after Joel's "we
 * should not be building fuck all on this machine" of the day before.
 * So the shell's call is refused there unless it plainly leaves, naming
 * where the work goes instead.
 *
 * What goes ahead rests on elsewhere as core.nix's `modules/elsewhere`
 * had it on 4 December (de12fff4): a run takes its job only after `--`
 * and is refused without one (exit 64), its options stand between the
 * kind and that `--`, and one told `--there` is sent to the first
 * machine without asking mycelium and is never made here. A placement
 * that moves between this guard's ask and the run still runs here:
 * that is elsewhere's own to close.
 */

import { reroutesElsewhere } from "./needs.ts";
import { programsRun } from "./programs-run.ts";
import { MOST_SHELLS_DEEP, shellBodies } from "./shell-bodies.ts";
import { markedShellSteps, programPart } from "./steps.ts";
import { BUILDS_SENT_FROM } from "./world-builds.ts";
import { nameOf, wrappedPrograms } from "./wrapped-program.ts";

/** The program whose runs are read. */
const ELSEWHERE: ReadonlySet<string> = new Set(["elsewhere"]);

/** The longest a refused run is quoted, cut past it. */
const MOST_QUOTED = 120;

/** A line the shell joins to the next: a backslash ending it. */
const CONTINUED = /\\\r?\n/g;

/** What quotes or escapes a word without changing what it says. */
const QUOTING = /["'\\]/g;

/**
 * What a run under it may not hand the session's quest, so elsewhere
 * would make the run here for want of one: `env` clearing or unsetting
 * variables, and what starts a program as another unit or account.
 */
const DROPS_QUEST =
	/(?<![\w./-])(?:env\s+(?:(?:-\S*|\w+=\S*)\s+)*?(?:-i|-|--ignore-environment|-u|--unset)(?=[\s=])|(?:systemd-run|sudo|su|doas|run0|pkexec)(?![\w.-]))/;

/** Where a step opens a process substitution, whose command it runs. */
const PROCESS_SUBSTITUTION = /[<>]\(\s*/g;

/** What ends a step, or opens a command within one. */
const STEP_EDGE = /[;&|\n('"`]/;

/**
 * The first thing a command runs an `elsewhere` under that may not hand
 * it its quest, read in the words of its own step before it; the job's
 * own words, after it, are the far machine's.
 */
function dropsQuest(command: string): string | undefined {
	for (const before of command.split("elsewhere").slice(0, -1)) {
		const step = before.split(STEP_EDGE).pop() ?? "";
		const drops = DROPS_QUEST.exec(step)?.[0].trim().split(/\s+/)[0];
		if (drops !== undefined) return drops;
	}
	return undefined;
}

/** A word as the shell hands it on: without its quotes and escapes. */
function plain(word: string): string {
	return word.replace(QUOTING, "");
}

/**
 * Every `elsewhere run` a command makes, each as its words from
 * `elsewhere` on: read as the queue reads work, past prefixes and
 * wrappers, within `find -exec`, a substitution of either kind and `bash -c`, never in
 * quotes or a heredoc. A line continued with a backslash is read as the
 * one line the shell makes of it, and a step that only looks, as `echo`
 * does, is still read for what a substitution in it runs.
 */
export function elsewhereRunsOf(command: string): string[][] {
	return runsWithin(command.replace(CONTINUED, ""), 0);
}

/** {@link elsewhereRunsOf}, read `depth` shells in. */
function runsWithin(command: string, depth: number): string[][] {
	const seen = new Set<string>();
	const runs: string[][] = [];
	for (const { step } of markedShellSteps(command)) {
		const within = [...step.matchAll(PROCESS_SUBSTITUTION)].map((opens) =>
			step.slice(opens.index + opens[0].length),
		);
		for (const typed of [
			step,
			programPart(step),
			...programsRun(step),
			...within,
		]) {
			for (const words of wrappedPrograms(typed, ELSEWHERE)) {
				if (nameOf(words[0]) !== "elsewhere" || words[1] !== "run") continue;
				const said = words.join(" ");
				if (seen.has(said)) continue;
				seen.add(said);
				runs.push([...words]);
			}
		}
	}
	if (depth >= MOST_SHELLS_DEEP) return runs;
	for (const body of shellBodies(command)) {
		runs.push(...runsWithin(body, depth + 1));
	}
	return runs;
}

/** What says where an `elsewhere run` would go from here. */
export interface ElsewhereWhere {
	/** The machine's host name. */
	readonly machine: string;
	/** The quest the command's session has loaded, if any. */
	readonly quest?: string;
	/**
	 * Whether elsewhere places a kind of job on another machine now, or
	 * nothing when it gave no answer.
	 */
	readonly placedFar: (kind: string) => boolean | undefined;
}

/**
 * Why one run would be made here, or nothing when it leaves or
 * elsewhere itself refuses it.
 */
function whyHere(
	words: readonly string[],
	command: string,
	where: ElsewhereWhere,
): string | undefined {
	// elsewhere takes the job only after `--`, and refuses a run without
	// one (exit 64), so such a run makes nothing anywhere.
	const end = words.findIndex((word, at) => at > 1 && plain(word) === "--");
	if (end === -1) return undefined;
	// Where the run goes is said before that `--`; the job's own words
	// after it are the far machine's to read.
	const said = words.slice(2, end);
	const options = said.slice(1).map(plain);
	if (options.includes("--here")) return "it asks for `--here`";
	const kind = plain(said[0] ?? "");
	if (said.some((word) => /[$`]/.test(word)) || !/^\w[\w.-]*$/.test(kind)) {
		return "its kind or options hold something the shell works out first (a `$(...)`, a backtick or a variable), so where it goes can't be told; write them plain";
	}
	if (options.includes("--there")) return undefined;
	if (!where.quest) {
		return "this session is on no quest, and only a quest's handover carries a run's files";
	}
	if (reroutesElsewhere(command)) {
		return "the command names PI_QUEST or PATH, or changes HOME or what `elsewhere` names, so where it goes can't be told";
	}
	const drops = dropsQuest(command);
	if (drops !== undefined) {
		return `the command runs something under \`${drops}\`, which may not hand the run its quest, so where it goes can't be told`;
	}
	const far = where.placedFar(kind);
	if (far === true) return undefined;
	return far === false
		? `mycelium places a ${kind} job here now (\`elsewhere where ${kind}\` says why)`
		: `elsewhere didn't say where it places a ${kind} job, and a run it can't place it makes here (\`elsewhere where ${kind}\` asks it)`;
}

/**
 * Why `command` is refused on `where.machine`, or nothing: it makes an
 * `elsewhere run` that would run on a machine a person works at. A run
 * that leaves, one told `--there`, and `elsewhere where` and `kinds`
 * go ahead, as everything does on any other machine.
 */
export function elsewhereHereRefusal(
	command: string,
	where: ElsewhereWhere,
): string | undefined {
	if (!BUILDS_SENT_FROM.has(where.machine)) return undefined;
	if (!namesElsewhere(command)) return undefined;
	const read = command.replace(CONTINUED, "");
	for (const words of elsewhereRunsOf(command)) {
		const why = whyHere(words, read, where);
		if (why === undefined) continue;
		const run = words.join(" ");
		const quoted =
			run.length > MOST_QUOTED ? `${run.slice(0, MOST_QUOTED - 3)}...` : run;
		return `\`${quoted}\` would run on ${where.machine}, since ${why}. A machine a person works at checks, builds and tests nothing. For the harness, commit, push the branch and run \`bash scripts/lent-check.sh\`, which has a cloud room judge that commit. For anything else, do the work in a cloud room, started with mesh_sprout, or send it with \`--there\`, which elsewhere never makes here.`;
	}
	return undefined;
}

/**
 * Whether a command could run elsewhere at all, however the name is
 * quoted or broken over lines: the cheap reading made before any other.
 */
export function namesElsewhere(command: string): boolean {
	return plain(command.replace(CONTINUED, "")).includes("elsewhere");
}

/**
 * Three shell habits the harness's standing rules forbid, which rules
 * in the prompt did not stop.
 *
 * QCXZEB's learning sensor read the session logs of 2026-W44's first
 * day: of 17 sessions active, 14 cut build or test output with tail or
 * head, 13 waited with sleep, and 5 ran git stash, each against a rule
 * every one of them was given. Saying it again changed nothing, so the
 * commands are caught as they run instead.
 *
 * Each detector reads the command as the guardians do, with heredoc
 * bodies and quoted data stripped, so a script or a message that only
 * mentions one of these is never caught.
 *
 * A fourth came later from the same sensor: a tracked file edited from
 * the shell, by a redirect, `tee`, `sed -i` or `perl -i`, seen in 45
 * sessions from 2026-10-19 to 2026-10-26, against a rule Joel captured
 * after a language server kept answering from a file the shell had
 * rewritten under it.
 *
 * A fifth came from the machine queue's own log: VM work chained after
 * a build in one call, which holds a VM slot through the build.
 */

import {
	type CommandPlace,
	resolveBashWrites,
} from "../../core/internal/quest/bash-write.ts";
import { heavySteps, isVm, KIND_SAID } from "../priority/queue.ts";
import { isTracked } from "../quest/workspace/git-signals.ts";

/**
 * The programs whose output is a build's or a test run's: what the
 * rule about tail and head is for, since pi keeps the end of what a
 * command prints and saves the rest, and a pipe holds it all back.
 */
const RUNNER =
	/(?:^|[\s;&|(])(?:vitest|jest|pytest|cargo\s+(?:test|build|clippy|nextest)|pnpm\s+(?:test|lint|typecheck|build|exec|run)|npm\s+(?:test|run)|yarn\s+(?:test|build)|nix\s+(?:build|flake\s+check)|nix-build|changed-checks|go\s+(?:test|build)|make|tsc|biome)\b/;

/** A trailing pipe into tail or head, with only a line count. */
const TRAILING_CUT =
	/\s*\|\s*(?:tail|head)(?:\s+(?:-n\s*)?-?\d+|\s+-n\s+\d+)?\s*$/;

/**
 * The command without a trailing `| tail -N` or `| head -N`, when what
 * it pipes is a build or a test run; nothing when there is none to drop.
 *
 * `stripped` is the command with its heredocs and quoted data taken
 * out, which is where the pipe has to be found: one inside a string is
 * the string's.
 */
export function withoutOutputCut(
	command: string,
	stripped: string,
): string | undefined {
	if (!TRAILING_CUT.test(stripped) || !TRAILING_CUT.test(command)) {
		return undefined;
	}
	const before = stripped.replace(TRAILING_CUT, "");
	if (!RUNNER.test(before)) return undefined;
	return command.replace(TRAILING_CUT, "");
}

/** `git stash` saving work, as opposed to reading or restoring a stash. */
const STASH_SAVE =
	/(?:^|[\s;&|(])git(?:\s+-C\s+\S+)?\s+stash(?!\s+(?:list|show|pop|apply|drop|clear|branch)\b)/;

/** Why a command that stashes work is refused, or nothing. */
export function stashRefusal(stripped: string): string | undefined {
	if (!STASH_SAVE.test(stripped)) return undefined;
	return "git stash keeps work where no other session and no quest can see it, in a list every worktree of the repo shares. Keep it on a branch instead: work's branch action, then record, or copy the file aside into $TMPDIR.";
}

/**
 * What the result of a command that stashed work says. The refusal
 * gave the session one fact, that a stash is where nothing else looks,
 * and the result gives it with the way back.
 *
 * It is said of the command, not of what it did, so it speaks only of
 * a stash the output says was saved, and names the entry to pop: a
 * bare pop after a stash that saved nothing takes whichever stash is
 * on top of a list every worktree shares.
 */
export const STASH_SAID =
	"This command stashes work, which no other session and no quest can see, in a list every worktree of the repo shares. If its output says it saved something and did not bring it back itself, `git stash list` shows which entry it is; the top of the list may be another session's, so bring it back by its entry, `git stash pop stash@{N}`. Work a later session should find belongs on a branch: work's branch action, then record.";

/**
 * The files git tracks that a command rewrites from the shell: the
 * targets of its redirects, `tee`, `sed -i` and `perl -i`, placed in
 * the directory each part of the command runs in. A target whose place
 * the command does not say is left out rather than guessed, and so is
 * anything git does not track: a new file, scratch, `/dev/null`.
 *
 * A file only a `touch` names is left out too: it changes when the file
 * changed, never what it holds, and agents touch sources to make cargo
 * rebuild them (15 of the 38 overrides found from 4 to 8 November).
 *
 * Git is asked off the loop, and not at all for a target in no
 * checkout: this runs before every bash call, and its git started with
 * execFileSync held a host's every conversation while it answered.
 */
export async function trackedShellEdits(
	command: string,
	place: CommandPlace,
	tracked: (path: string) => Promise<boolean> = isTracked,
): Promise<string[]> {
	const { paths, touched } = resolveBashWrites(command, place);
	const named = paths.filter((path) => !touched.includes(path));
	const answers = await Promise.all(named.map(tracked));
	return named.filter((_, at) => answers[at]);
}

/** Why a command that rewrites tracked files from the shell is refused. */
export function shellEditRefusal(files: readonly string[]): string {
	const named = files.map((file) => `\`${file}\``).join(", ");
	return `This rewrites ${named} from the shell, which git tracks. Use the edit tool for a change in place, or write for a whole file: a shell rewrite skips the edit path, and the language server goes on answering from what it last read.`;
}

/**
 * What the result of a command that rewrites tracked files from the
 * shell says, where the rewrite is let run: what the refusal said, as
 * something done. It says the command writes them, since it may have
 * failed.
 */
export function shellEditSaid(files: readonly string[]): string {
	const named = files.map((file) => `\`${file}\``).join(", ");
	return `This command writes ${named} from the shell, which git tracks. A shell rewrite skips the edit path, so the language server goes on answering from what it last read and no edit gate saw the change: read what it wrote before relying on it, and use edit or write for the next change in place.`;
}

/** A sleep and its length, with an optional unit. */
const SLEEP =
	/(?:^|[\s;&|(]|\b(?:do|then)\s)sleep\s+(\d+(?:\.\d+)?)([smhd]?)\b/g;

/** How long a sleep may hold the session before it is a wait, in seconds. */
const LONGEST_SLEEP_S = 10;

const SECONDS: Record<string, number> = {
	"": 1,
	s: 1,
	m: 60,
	h: 3600,
	d: 86_400,
};

/**
 * Why a command whose heavy steps mix VM work with other heavy work is
 * refused, or nothing; it prints the split, each step a call of its own,
 * the VM work last. The machine queue gives a call one turn, as its
 * heaviest step, for the call's whole length, so a build or changed-checks
 * run before a VM test holds a VM slot the whole time: on 28 October 32
 * of 41 VM-test jobs did, 9.6 of 10.6 slot hours. One build naming VM
 * checks among others is one step, and passes.
 */
export function mixedTurnRefusal(command: string): string | undefined {
	const steps = heavySteps(command);
	const vms = steps.filter((one) => isVm(one));
	const rest = steps.filter((one) => !isVm(one));
	if (vms.length === 0 || rest.length === 0) return undefined;
	const split = [...rest, ...vms].map(
		(one, at) => `${at + 1}. \`${one.step}\` (${KIND_SAID[one.kind]})`,
	);
	return [
		"This call runs VM work beside other heavy work, and the machine queue gives a call one turn, as its heaviest, for its whole length: the other steps would hold a VM slot that VM tests wait for. Run each in its own call, with background: true, the VM work last:",
		...split,
	].join("\n");
}

/**
 * A `read` fed from a device that never runs dry: it takes bytes as
 * fast as the device gives them until its timeout, rather than resting.
 */
const READ_SPINS =
	/(?:^|[\s;&|(])read\b[^;&|\n]*?<\s*(\/dev\/(?:zero|u?random))\b/;

/** `yes` thrown away: a pause that writes as fast as it can. */
const YES_SPINS = /(?:^|[\s;&(])yes(?:\s+[^;&|<>\n]*)?\s*>\s*\/dev\/null/;

/**
 * Why a command that pauses by spinning a core is refused, or nothing.
 * On 2026-11-12 a background merge watch paused with
 * `read -t 120 < /dev/zero`, which held 82% of a core for 28 minutes,
 * the largest share of the jobs slice's pressure; a sleep would have
 * rested. It is refused in the background too, where a sleep goes ahead.
 */
export function spinningPauseRefusal(stripped: string): string | undefined {
	const read = READ_SPINS.exec(stripped);
	const spinner = read
		? `reading ${read[1]}`
		: YES_SPINS.test(stripped)
			? "running yes into /dev/null"
			: undefined;
	if (!spinner) return undefined;
	return `This pauses by ${spinner}, which keeps a core busy for the whole pause. Pause with sleep, which rests: in a call sent with background: true a sleep of any length goes ahead, or use a tool's own watch.`;
}

/**
 * Why a command that waits with a long sleep is refused, or nothing.
 * A short sleep between polls of something is how a wait should go,
 * so only one of ten seconds or more is refused.
 */
export function sleepRefusal(stripped: string): string | undefined {
	for (const match of stripped.matchAll(SLEEP)) {
		const seconds = Number(match[1]) * (SECONDS[match[2] ?? ""] ?? 1);
		if (seconds >= LONGEST_SLEEP_S) {
			return `A sleep of ${seconds} s holds this session and hears nothing meanwhile. Run what you are waiting on with background: true and carry on: its result arrives as a message of its own. To wait on something already running, check it in short calls.`;
		}
	}
	return undefined;
}

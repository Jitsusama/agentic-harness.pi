/**
 * The fence's first stage for what `quest spawn` starts: once spawns
 * join the stage (a file under it says so), a fresh spawn is listed, so
 * its pi starts fenced; until then, nothing is; a reopen never is, since a reopened
 * attended session would fence Joel's own typing, and joins only at the
 * everyone stage (ISXEG8 [1309c590]). A listing that can't be written
 * leaves the spawn to start as before the stage, rather than not at all,
 * and a line in the system's log saying so (fence-log.ts).
 *
 * Whatever the stage says, a spawn made from inside a sandbox stays
 * inside one: a session whose own commands run fenced or strict could
 * otherwise start a pi, or any command, with none (the security desk's
 * row of 7 December). So an undeclared spawn is handed its spawner's
 * sandbox (`spawnFenced`), and from inside one a spawn starts pi
 * alone, named bare (`refusedInside`), since a command word runs as it
 * is written, outside every sandbox, and a pi told to load a file the
 * spawner wrote runs that file outside it too.
 */

import {
	type DeclarationRead,
	type DeclaredFence,
	declarationSettled,
	type FenceDeclaration,
	fenceDeclared,
	isDeclaredFence,
	type SpawnSettled,
	sandboxFor,
	UNFENCED,
	undeclaredRuns,
} from "../../../lib/internal/fence/fence-declaration.ts";
import {
	codeOf,
	recordUnlisted,
} from "../../../lib/internal/fence/fence-log.ts";
import {
	askedSandbox,
	listForStage,
	listSpawnForStage,
	spawnsJoin,
} from "../../../lib/internal/fence/fence-stage.ts";
import { SANDBOX_NAMES } from "../../../lib/internal/sandbox/sandbox.ts";
import { runsAsAsked } from "../../../lib/mesh/node.ts";
import { resumedBy } from "./spawn-launcher.ts";

/** What a spawn is, as far as the stage goes. */
export interface StagedSpawn {
	readonly questId: string;
	/** The session it reopens, picked for it, if any. */
	readonly resuming?: string | undefined;
	/** The command the call names, which may reopen one itself. */
	readonly command?: string | undefined;
	readonly dryRun?: boolean | undefined;
}

/** What a spawn says of its fence, before it is known where it starts. */
export interface AskedFence {
	/** The word the call gives. */
	readonly fence?: string | undefined;
	/** The word its quest's README gives. */
	readonly quest: unknown;
	/** The environment of the session spawning it. */
	readonly parent: Readonly<Record<string, string | undefined>>;
}

/**
 * The fence a spawn tells the node it runs in, as it would start fresh
 * here: what the call or its quest declares, else what it runs, which
 * counts the stage taking it once spawns join, on a dry run too, so it
 * says what the spawn it previews would. Asked before the node places
 * it, so it lists nothing; `declarationSettled` corrects it once it is
 * known how the spawn starts.
 */
export function spawnFence(asked: AskedFence): DeclarationRead {
	const runs = undeclaredRuns({ parent: asked.parent, staged: spawnsJoin() });
	return fenceDeclared(asked.fence, asked.quest, runs);
}

/**
 * Whether a spawn reopens a session, picked or by its command: the one
 * test for both the stage and the sandbox a fresh spawn is given, so
 * neither a reopen by command gains a sandbox nor a fresh pi with a
 * command of its own loses one.
 */
export function reopens(spawn: StagedSpawn): boolean {
	return (
		spawn.resuming !== undefined || resumedBy(spawn.command ?? "") !== undefined
	);
}

/** Why a spawn was listed, as its listing says. */
function whyOf(spawn: StagedSpawn): string {
	return `quest spawn for ${spawn.questId}`;
}

/**
 * List a fresh spawn for the stage, answering the token its environment
 * names it by (`STAGE_VARIABLE`), or nothing before spawns join, for a
 * reopen, a dry run or a listing that couldn't be written.
 */
export function stagedSpawn(spawn: StagedSpawn): string | undefined {
	if (spawn.dryRun || !wouldStage(spawn)) return undefined;
	try {
		return listSpawnForStage(whyOf(spawn));
	} catch (error) {
		// Unlisted, it starts as every session outside the stage does.
		void recordUnlisted({
			kind: "spawn",
			session: process.env.PI_SESSION_ID,
			quest: spawn.questId,
			error: codeOf(error),
		});
		return undefined;
	}
}

/** What a spawn's placement ask knows of whether it reopens. */
export interface PlacementAsked {
	/** The command the call gives, if any. */
	readonly command?: string | undefined;
	/** Whether a session of the quest would resume, if nothing else is said. */
	readonly resumes: boolean;
	/** Whether a machine in the realm starts its own agent in pi's place. */
	readonly swapped?: boolean;
}

/** What a shell reads as more than one program, or as a word it fills in. */
const SHELL_OPERATOR = /[;&|`$()<>\n]/;

/** pi's flags that load none of the package, its fence included. */
const WITHOUT_EXTENSIONS = new Set(["--no-extensions", "-ne"]);

/**
 * Whether `command` runs pi alone, the one program the fence's variables
 * reach: none given starts pi, and else its first word must name it and
 * nothing may follow it in another program (`pi && bash`), nor may it
 * leave out the extensions that lay the fence (`pi --no-extensions`). A
 * command that starts pi another way (through env or a wrapper) counts
 * as not, so it claims less than it may run, never more.
 */
export function runsPi(command: string | undefined): boolean {
	const trimmed = command?.trim() ?? "";
	if (SHELL_OPERATOR.test(trimmed)) return false;
	const [first = "", ...flags] = trimmed.split(/\s+/);
	if (flags.some((flag) => WITHOUT_EXTENSIONS.has(flag))) return false;
	return first === "" || first.split("/").pop() === "pi";
}

/**
 * The fence a spawn tells the node when asking where it runs, asked
 * before it is known whether it reopens or where it lands: one that may
 * reopen, which is given no sandbox, or runs something other than pi
 * claims none, and so does the fence, declared or not, which a start on
 * another machine may run without (an older pi there, or a Mac where
 * nothing sandboxes pi, lifts it), since under-claiming is safe. Strict, which no pi lifts, stays,
 * unless a machine in the realm starts its own agent in pi's place, which
 * may be where it lands (`claimRunning`).
 */
export function placementFence(
	fence: FenceDeclaration,
	asked: PlacementAsked,
): FenceDeclaration {
	const command = asked.command?.trim() ?? "";
	const mayReopen =
		resumedBy(command) !== undefined || (asked.resumes && command === "");
	const mayLandElsewhere = fence.kind === "fence";
	return mayReopen ||
		mayLandElsewhere ||
		asked.swapped === true ||
		!runsPi(command)
		? UNFENCED
		: fence;
}

/** A spawn once it is known where it starts and what listed it. */
export interface StartedSpawn extends StagedSpawn {
	/** Whether the stage listed it (`stagedSpawn`). */
	readonly listed: boolean;
	/** Whether a node holds it, on this machine or another. */
	readonly held: boolean;
	/** Whether it starts on this machine, held or not. */
	readonly here: boolean;
}

/**
 * How `spawn` starts, for the claim it settles: a dry run is staged as
 * the stage would list it; the token reaches what opens here, in a
 * terminal, the launcher, a host or a hold of this machine's node, but
 * never a start held on another machine, whose stage it isn't (council
 * 000144, D). A declared fence's mark goes wherever its `PI_SANDBOX` does,
 * but is claimed kept only on Linux, where a pi of this install keeps
 * it: a start on another machine may meet an older pi, which lifts it.
 * A Mac's pi keeps it only inside some other sandbox around pi, which
 * the spawner can't see from here, so a Mac's spawn claims none: claiming
 * less than runs is safe, claiming more is not.
 */
export function spawnSettled(
	spawn: StartedSpawn,
	platform: NodeJS.Platform = process.platform,
): SpawnSettled {
	return {
		staged: spawn.dryRun ? wouldStage(spawn) : spawn.listed,
		carried: !spawn.held || spawn.here,
		reopens: reopens(spawn),
		pi: runsPi(spawn.command),
		kept: spawn.here && platform === "linux",
	};
}

/** A started spawn's fence: what it claims, and the sandbox it is handed. */
export interface SpawnFenced {
	/** The fence it tells the node, never more than is sure to run. */
	readonly claim: FenceDeclaration;
	/** The `PI_SANDBOX` it starts with, if any. */
	readonly sandbox: DeclaredFence | undefined;
}

/**
 * The sandbox the session with this environment runs its own commands
 * in, as its pi works it out (`askedSandbox`): what it was started
 * with, or the fence where the stage lists it; none where neither.
 */
export function insideSandbox(
	env: Readonly<Record<string, string | undefined>>,
): DeclaredFence | undefined {
	const { name } = askedSandbox(env, SANDBOX_NAMES);
	return isDeclaredFence(name) ? name : undefined;
}

/** What pi may be told on a command line from inside a sandbox: a flag and its value. */
const BARE_FLAG =
	/^--(?:model|models|provider|thinking|session|session-id)(?:=[\w./:@][\w./:@-]*)?$/;

/**
 * A flag's value, as a word of its own: never one that opens with a
 * dash, which pi could read as a flag of its own (`--model -ne`).
 */
const BARE_VALUE = /^[\w./:@][\w./:@-]*$/;

/**
 * What a command from inside a sandbox may be written in: the letters
 * of a flag and its value, and the spaces between them. A newline is
 * a second command to the shell that runs it, a quote or any other
 * mark is the shell's to read, and a tab is its completion key, since
 * the command is typed into a login shell the terminal opens.
 */
const PLAIN_LINE = /^[\w./:@= -]*$/;

/** The flags that carry a session on and take no value. */
const CARRIES_ON = new Set(["-c", "--continue"]);

/**
 * Whether `command` is pi named bare: none, or `pi` by its name alone
 * and only words it may be told inside a sandbox. Not pi by a path,
 * which may name a file the spawner wrote.
 */
function barePi(command: string | undefined): boolean {
	if (!PLAIN_LINE.test(command ?? "")) return false;
	const [first = "", ...words] = (command?.trim() ?? "").split(/ +/);
	if (first !== "" && first !== "pi") return false;
	for (let at = 0; at < words.length; at++) {
		const word = words[at] ?? "";
		if (CARRIES_ON.has(word)) continue;
		if (!BARE_FLAG.test(word)) return false;
		if (word.includes("=")) continue;
		at += 1;
		if (!BARE_VALUE.test(words[at] ?? "")) return false;
	}
	return true;
}

/**
 * Why a spawn asked from `inside` a sandbox may not land on another
 * machine, or nothing where it may. A spawn that lands away gives that
 * machine the quest first, through mycelium, from pi's own process:
 * outside the sandbox and as the person's account. So from inside one
 * only the quest the session was `started` on goes: the one it has
 * loaded is its own to move with the quest tool, so held to that a
 * session could load any quest and give it to any machine it names.
 */
export function refusedAway(
	inside: DeclaredFence | undefined,
	spawn: {
		readonly questId: string;
		readonly started: string | undefined;
		/** The machine it lands on, where that is not this one. */
		readonly away: string | undefined;
	},
): string | undefined {
	if (inside === undefined || spawn.away === undefined) return undefined;
	if (spawn.questId === spawn.started) return undefined;
	const has =
		spawn.started === undefined
			? "and this one was started on none: a pi a person starts bare, and one started again, reopened or adopted since, is started on none"
			: `which is ${spawn.started}`;
	return `Nothing was started: this session's commands run in the ${inside} sandbox, and a spawn onto ${spawn.away} gives that machine quest ${spawn.questId}, outside the sandbox. From inside a sandbox a spawn gives another machine only the quest this session was started on, ${has}. Start it on this machine, or from a session started on that quest.`;
}

/**
 * Why a spawn asked from `inside` a sandbox is refused, or nothing
 * where it may start: from inside one a spawn starts pi alone, with no
 * word but its model, its thinking level and the session it carries
 * on. Any other command runs as written, outside every sandbox, and a
 * pi told an extension, a skill or words of the spawner's own would
 * run those outside it. A spawner in no sandbox is refused nothing.
 */
export function refusedInside(
	inside: DeclaredFence | undefined,
	command: string | undefined,
): string | undefined {
	if (inside === undefined || barePi(command)) return undefined;
	return `Nothing was started: this session's commands run in the ${inside} sandbox, and a spawn's command runs outside it. From inside a sandbox a spawn starts pi alone, with no word but its model, its thinking level and the session it carries on, and that pi keeps the sandbox. Leave command out, say the work in note, and run anything else as a command of this session's own.`;
}

/**
 * The fence a started spawn claims and the sandbox it is handed. They
 * part where a pi may lift what it was given: a declared fence held on
 * another machine or opened on a Mac is still handed on, so whatever
 * keeps it there does, but claimed as none. A reopen keeps its own, as
 * the stage leaves a reopen alone, so nothing declared is handed to
 * it. A spawn nobody declared a sandbox for, and a reopen, is handed
 * the one its spawner runs `inside`, whatever the stage says, and
 * claims none for it, since claiming less than runs is safe: a session
 * in a sandbox could otherwise reopen one that had none and drive it.
 * And a fresh spawn is handed the stricter of what was declared for it
 * and what its spawner runs in, so a strict session's word for the
 * fence lowers nothing.
 */
export function spawnFenced(
	declared: FenceDeclaration,
	spawn: StartedSpawn,
	platform: NodeJS.Platform = process.platform,
	inside?: DeclaredFence,
): SpawnFenced {
	return {
		claim: declarationSettled(declared, spawnSettled(spawn, platform)),
		sandbox: reopens(spawn) ? inside : stricter(sandboxFor(declared), inside),
	};
}

/** The stricter of two sandboxes, either of which may be none. */
function stricter(
	one: DeclaredFence | undefined,
	other: DeclaredFence | undefined,
): DeclaredFence | undefined {
	return one === "strict" || other === "strict" ? "strict" : (one ?? other);
}

/**
 * A started spawn's claim once what it runs is known: a realm's node may
 * declare its own agent in pi's place (pi-claude, on Joel's own plan),
 * and nothing here sees whether that hands pi's variables on, so a spawn
 * whose `runs` was swapped from `asked` claims none, unless the swap only
 * names pi by its path. Its sandbox is still handed on.
 */
export function claimRunning(
	claim: FenceDeclaration,
	asked: string,
	runs: string,
): FenceDeclaration {
	return runsAsAsked(asked, runs) ? claim : UNFENCED;
}

/** Whether the stage would list `spawn`, dry run or not. */
export function wouldStage(spawn: StagedSpawn): boolean {
	return !reopens(spawn) && spawnsJoin();
}

/** List a fresh spawn the launcher starts by the id it hands on alone. */
export function stagedById(session: string, spawn: StagedSpawn): void {
	try {
		listForStage(session, whyOf(spawn));
	} catch (error) {
		// Unlisted by id, it starts as every session outside the stage does.
		void recordUnlisted({
			kind: "id",
			session,
			quest: spawn.questId,
			error: codeOf(error),
		});
	}
}

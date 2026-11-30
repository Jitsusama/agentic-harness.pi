/**
 * Which pis the agent fence takes by default while it rolls out in
 * stages (ISXEG8's reshape [0ed98522]): the sessions named for it by
 * hand and, once a file says spawns join, a fleet's subagents and the
 * sessions `quest spawn` starts fresh. Once another file says everyone
 * joins, every agent's pi joins too: a fleet's subagents and a
 * conversation of a background host, whoever started it, since it is an agent's: a window the
 * launcher opens on one attaches to that agent's session, and what Joel
 * types there runs in its fence like the rest of its work. A pi in a
 * terminal or in the attended host stays out at every stage, and a
 * reopen joins only as a background conversation, since a reopened
 * attended session would fence Joel's own typing [1309c590]. Which
 * host a pi runs in is the host's own word (`hosted()`), never the
 * PI_HOST_KEY a conversation's commands inherit, which a terminal one
 * of them opens carries on to the pi Joel types into there. A fresh
 * `quest spawn` is listed only by the spawns' own file, never by
 * everyone's, since it may open in a terminal or the attended host.
 *
 * A pi reads its stage once, as its session starts: its bash takes its
 * sandbox then, so a file written or removed mid-run must not move its
 * file tools, `secret_run` or git rules away from it. The read is kept
 * once for the whole process, since each extension loads its own copy
 * of this module and a reload loads another. Under a host it is kept
 * for each conversation; under none, one bash serves the process and
 * reads before any session is named, so the process keeps one read, and
 * a session it resumes later keeps the stage the process started with.
 *
 * The default is worked out from how the pi was started and never
 * written into its environment, so a reload, a park file or a session's
 * record carries nothing forward: on 13 November a default written into
 * process.env outlived its revert in every running pi.
 *
 * A session is listed by a file under pi's state, which only pi writes,
 * from outside the fence: inside, pi's whole state folder is read-only
 * (#1550), so no command can unlist its own session. The launcher hands
 * a spawn on with nothing but its id, so the id is all a listing can go
 * by. A spawn whose id isn't known until it starts (a terminal's pi, a
 * host's conversation) is listed by a token in its environment instead
 * (`PI_FENCE_STAGE`), which names a listing only pi wrote, so a token
 * alone fences nothing; as it starts, its session is listed by id too,
 * so a pi opening it by id keeps it fenced as it first ran.
 */

import {
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { hosted } from "../../core/session/host.ts";
import { stateDir } from "../paths.ts";
import { processGlobal } from "../process/process-global.ts";
import { uuidv7 } from "../session/uuidv7.ts";

/** The variable naming a fresh spawn's listing, before its id is known. */
export const STAGE_VARIABLE = "PI_FENCE_STAGE";

/** A session id as pi mints it, or anything that could leave the folder. */
const SESSION_ID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The id at the end of a session log's name, as pi names its logs. */
const LOG_ID =
	/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i;

/** Where the sessions listed for the fence's first stage are kept. */
export function stageFolder(): string {
	return stateDir("fence-stage");
}

/** Whether this pi is a fleet's subagent, as its supervisor marks it. */
export function isSubagent(env: NodeJS.ProcessEnv): boolean {
	return env.SUBAGENT_SUPERVISOR === "1" || Boolean(env.SUBAGENT_RUN_ID);
}

/** The value given `flag` on a command line, as `--flag v` or `--flag=v`. */
function flagValue(argv: readonly string[], flag: string): string | undefined {
	for (let at = 0; at < argv.length; at += 1) {
		const arg = argv[at] ?? "";
		if (arg === "--") return undefined;
		if (arg === flag) return argv[at + 1];
		if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
	}
	return undefined;
}

/**
 * The session this pi runs, as it was started: its command line's
 * `--session-id`, or the session `--session` reopens, by id or by its
 * log's name, and else the conversation a host gives it. The command
 * line comes first, since a pi a command started inherits the asking
 * session's PI_SESSION_ID along with the rest of its environment.
 */
export function startedSession(
	env: NodeJS.ProcessEnv,
	argv: readonly string[] = process.argv,
): string | undefined {
	const named =
		flagValue(argv, "--session-id") ?? flagValue(argv, "--session") ?? "";
	const id = LOG_ID.exec(basename(named))?.[1] ?? named;
	if (SESSION_ID.test(id)) return id.toLowerCase();
	const hosted = env.PI_SESSION_ID?.trim() ?? "";
	return SESSION_ID.test(hosted) ? hosted.toLowerCase() : undefined;
}

/** Whether `session` is listed for the fence's first stage. */
export function listedForStage(
	session: string | undefined,
	folder: string = stageFolder(),
): boolean {
	if (!session || !SESSION_ID.test(session)) return false;
	return (
		statSync(join(folder, `${session.toLowerCase()}.json`), {
			throwIfNoEntry: false,
		})?.isFile() ?? false
	);
}

/**
 * List `session` for the fence's first stage, saying why, so its pi
 * starts fenced. Written whole before it is seen.
 */
export function listForStage(
	session: string,
	why: string,
	folder: string = stageFolder(),
	now: Date = new Date(),
): void {
	if (!SESSION_ID.test(session)) {
		throw new Error(`not a session id: ${session}`);
	}
	mkdirSync(folder, { recursive: true });
	const path = join(folder, `${session.toLowerCase()}.json`);
	const writing = `${path}.writing`;
	writeFileSync(
		writing,
		`${JSON.stringify({ v: 1, why, at: now.toISOString() })}\n`,
	);
	renameSync(writing, path);
}

/**
 * Take `session` off the first stage, so its pi starts as before once it
 * starts again; answers whether it was listed.
 */
export function unlistForStage(
	session: string,
	folder: string = stageFolder(),
): boolean {
	if (!listedForStage(session, folder)) return false;
	rmSync(join(folder, `${session.toLowerCase()}.json`));
	return true;
}

/** Every session or spawn listed for the first stage. */
export function stagedSessions(folder: string = stageFolder()): string[] {
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		// No folder yet: nothing has been listed.
		return [];
	}
	return names
		.filter((name) => name.endsWith(".json"))
		.map((name) => name.slice(0, -".json".length))
		.filter((id) => SESSION_ID.test(id))
		.sort();
}

/**
 * List a fresh spawn for the first stage before it starts, answering the
 * token its environment names it by (`STAGE_VARIABLE`).
 */
export function listSpawnForStage(
	why: string,
	folder: string = stageFolder(),
	now: Date = new Date(),
): string {
	const token = uuidv7(now.getTime());
	listForStage(token, why, folder, now);
	return token;
}

/**
 * List `session` by its id once it starts, where the token it was
 * spawned with is listed, so a reopen by id starts fenced as it first
 * ran. Answers whether it listed it.
 */
export function settleStage(
	env: NodeJS.ProcessEnv,
	session: string,
	folder: string = stageFolder(),
	now: Date = new Date(),
): boolean {
	const token = env[STAGE_VARIABLE]?.trim();
	if (!token || !listedForStage(token, folder)) return false;
	if (!SESSION_ID.test(session) || listedForStage(session, folder)) {
		return false;
	}
	listForStage(session, `spawned listed as ${token}`, folder, now);
	return true;
}

/** The value that runs one session's commands as they are. */
export const OFF = "off";

/**
 * `env` as a pi it starts is to be given it: without `PI_SANDBOX=off`,
 * which is one session's way back and never what it starts (ISXEG8
 * [8599528b]), so a subagent or a fresh spawn of a session set off is
 * fenced as the stage says. Any other value goes on as it is, a fence
 * asked for included; `env` itself when there is nothing to drop.
 */
export function withoutOff(
	env: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string | undefined>> {
	if (env.PI_SANDBOX?.trim() !== OFF) return env;
	const { PI_SANDBOX: _off, ...rest } = env;
	return rest;
}

/**
 * The sandbox this pi's commands run in, by name, from `PI_SANDBOX` and
 * the stage: a name `known` holds as given; `off`, or nothing asked of a
 * pi outside the stage, as they are; nothing asked of a pi in it, the
 * fence. Anything else, empty included, reads as the fence, with a note
 * saying so: refusing would stop every command of a session a stray
 * `PI_SANDBOX=` reached, and the fence fails closed and keeps it working
 * (ISXEG8 [1309c590]).
 */
export function askedSandbox(
	env: NodeJS.ProcessEnv,
	names: { readonly fence: string; readonly known: readonly string[] },
	staged: (env: NodeJS.ProcessEnv) => boolean = inFirstStageAsStarted,
): { readonly name?: string; readonly note?: string } {
	const given = env.PI_SANDBOX;
	if (given === undefined) return staged(env) ? { name: names.fence } : {};
	const asked = given.trim();
	if (asked === OFF) return {};
	if (names.known.includes(asked)) return { name: asked };
	return {
		name: names.fence,
		note: `PI_SANDBOX=${JSON.stringify(given)} names no sandbox, so it was read as ${names.fence}; set PI_SANDBOX=${OFF} to run this session's commands as they are.`,
	};
}

/**
 * The file whose presence lets subagents and fresh spawns join the first
 * stage. Without it the stage takes the sessions listed by hand alone, so
 * one session goes first and the rest follow by one file, with no change
 * of code (ISXEG8 [b7fd4f3a]). It ends in no `.json`, so it never reads
 * as a listing.
 */
const SPAWNS_JOIN = "spawns-join";

/**
 * The file whose presence lets every agent's pi join: subagents, fresh
 * spawns and every background host's conversations. Like `SPAWNS_JOIN`,
 * one file takes the stage on and off with no change of code, and ends
 * in no `.json`.
 */
const EVERYONE_JOINS = "everyone-joins";

/** Whether `name` is a file in `folder`. */
function present(folder: string, name: string): boolean {
	return (
		statSync(join(folder, name), { throwIfNoEntry: false })?.isFile() ?? false
	);
}

/**
 * Whether subagents and fresh spawns have joined the first stage by
 * their own file. Everyone joining takes subagents too, but never a
 * fresh spawn, which may open where Joel types.
 */
export function spawnsJoin(folder: string = stageFolder()): boolean {
	return present(folder, SPAWNS_JOIN);
}

/** Whether every agent's pi has joined the stage. */
export function everyoneJoins(folder: string = stageFolder()): boolean {
	return present(folder, EVERYONE_JOINS);
}

/**
 * Whether subagents have joined the first stage: by the spawns' own
 * file, or with everyone.
 */
export function subagentsJoin(folder: string = stageFolder()): boolean {
	return spawnsJoin(folder) || everyoneJoins(folder);
}

/**
 * When every agent's pi joined the stage, in ms, as its file was last
 * written; nothing while they haven't.
 */
export function everyoneJoinedAt(
	folder: string = stageFolder(),
): number | undefined {
	const file = statSync(join(folder, EVERYONE_JOINS), {
		throwIfNoEntry: false,
	});
	return file?.isFile() ? file.mtimeMs : undefined;
}

/** Let every agent's pi join the stage, saying why. */
export function joinEveryone(
	why: string,
	folder: string = stageFolder(),
	now: Date = new Date(),
): void {
	mkdirSync(folder, { recursive: true });
	const path = join(folder, EVERYONE_JOINS);
	const writing = `${path}.writing`;
	writeFileSync(
		writing,
		`${JSON.stringify({ v: 1, why, at: now.toISOString() })}\n`,
	);
	renameSync(writing, path);
}

/**
 * Take every agent's pi back off the stage, leaving spawns as their own
 * file says; answers whether everyone had joined.
 */
export function leaveEveryone(folder: string = stageFolder()): boolean {
	if (!everyoneJoins(folder)) return false;
	rmSync(join(folder, EVERYONE_JOINS));
	return true;
}

/**
 * Whether a pi running under the host keyed `hostKey` is a background
 * host's conversation (`work-background`): nobody types in one, so it
 * is an agent's, however it was started. The key is the running host's
 * (`hosted()`), nothing for a pi of its own, a terminal's among them.
 */
export function isBackgroundConversation(
	hostKey: string | undefined = hosted()?.key,
): boolean {
	return isBackgroundKey(hostKey);
}

/** Whether `hostKey` names a background host, nothing naming none. */
function isBackgroundKey(hostKey: string | undefined): boolean {
	return /-background$/.test(hostKey?.trim() ?? "");
}

/** Whether `hostKey` names the attended host, which Joel types in. */
function isAttendedKey(hostKey: string | undefined): boolean {
	return /-attended$/.test(hostKey?.trim() ?? "");
}

/**
 * Whether a pi under the host keyed `hostKey` runs in a terminal: no
 * host holds it, and its environment names a terminal (`TERM`), as
 * every terminal sets it and no host's service does. A `dumb` one names
 * none, as a program given no screen is told.
 */
function isTerminalPi(
	env: NodeJS.ProcessEnv,
	hostKey: string | undefined,
): boolean {
	const term = env.TERM?.trim() ?? "";
	return hostKey === undefined && term !== "" && term !== "dumb";
}

/**
 * Why the stage leaves a pi out: it runs in a terminal, it is the
 * attended host's, it is a subagent or a background conversation whose
 * step the stage hasn't reached yet (`later`), or neither, which the
 * stage leaves out by no design, so it should have taken it.
 */
export type LeftOut = "terminal" | "attended" | "later" | "neither";

/**
 * Why the fence's first stage leaves a pi under the host keyed `hostKey`
 * out, or nothing when it takes it (`inFirstStageUnder`).
 */
export function leftOutUnder(
	env: NodeJS.ProcessEnv,
	argv: readonly string[],
	folder: string,
	hostKey: string | undefined,
): LeftOut | undefined {
	if (inFirstStageUnder(env, argv, folder, hostKey)) return undefined;
	if (isAttendedKey(hostKey)) return "attended";
	// Out by the stage's own order until its step is taken, so a census of
	// a lower stage doesn't fail on what that stage leaves out by design.
	if (isSubagent(env) || isBackgroundKey(hostKey)) return "later";
	return isTerminalPi(env, hostKey) ? "terminal" : "neither";
}

/** Let subagents and fresh spawns join the first stage, saying why. */
export function joinSpawns(
	why: string,
	folder: string = stageFolder(),
	now: Date = new Date(),
): void {
	mkdirSync(folder, { recursive: true });
	const path = join(folder, SPAWNS_JOIN);
	const writing = `${path}.writing`;
	writeFileSync(
		writing,
		`${JSON.stringify({ v: 1, why, at: now.toISOString() })}\n`,
	);
	renameSync(writing, path);
}

/**
 * Take subagents and fresh spawns back off the first stage, leaving the
 * sessions listed by hand, though they stay while everyone joins;
 * answers whether their own file was there.
 */
export function leaveSpawns(folder: string = stageFolder()): boolean {
	if (!present(folder, SPAWNS_JOIN)) return false;
	rmSync(join(folder, SPAWNS_JOIN));
	return true;
}

/**
 * Whether the fence takes this pi by default, as its stage stands now: a
 * session listed for the first stage, by its id or its spawn's token, a
 * subagent once spawns join, or a conversation of the background host
 * keyed `hostKey` once everyone joins.
 */
export function inFirstStage(
	env: NodeJS.ProcessEnv,
	argv: readonly string[] = process.argv,
	folder: string = stageFolder(),
	hostKey: string | undefined = hosted()?.key,
): boolean {
	return inFirstStageUnder(env, argv, folder, hostKey);
}

/**
 * Whether the fence takes a pi by default under the host keyed `hostKey`,
 * nothing meaning no host at all: unlike `inFirstStage`, an unknown host
 * never falls back to the one this process runs in, so a census reading
 * other pis judges each by its own.
 */
export function inFirstStageUnder(
	env: NodeJS.ProcessEnv,
	argv: readonly string[],
	folder: string,
	hostKey: string | undefined,
): boolean {
	return (
		(isSubagent(env) && subagentsJoin(folder)) ||
		(isBackgroundKey(hostKey) && everyoneJoins(folder)) ||
		listedForStage(startedSession(env, argv), folder) ||
		listedForStage(env[STAGE_VARIABLE]?.trim(), folder)
	);
}

/**
 * The stage each session read as it started, by session and folder, one
 * for the whole process, across extensions and reloads.
 */
const asStarted = processGlobal(
	"agentic-harness.fence-stage.as-started.v1",
	() => new Map<string, boolean>(),
);

/**
 * Whether the fence takes this pi by default, as its stage stood when
 * its session first asked: a session's bash takes its sandbox as it
 * starts, so what it asks later must agree with it. Under no host the
 * process runs one bash, which reads before any session is named, so
 * the read is one for the process, whatever session asks.
 */
export function inFirstStageAsStarted(
	env: NodeJS.ProcessEnv,
	argv: readonly string[] = process.argv,
	folder: string = stageFolder(),
	hostKey: string | undefined = hosted()?.key,
): boolean {
	const key = [
		folder,
		hostKey === undefined ? "" : (startedSession(env, argv) ?? ""),
		env[STAGE_VARIABLE]?.trim() ?? "",
		hostKey ?? "",
	].join("\0");
	const read = asStarted.get(key);
	if (read !== undefined) return read;
	const now = inFirstStageUnder(env, argv, folder, hostKey);
	asStarted.set(key, now);
	return now;
}

/**
 * Spawn into a shared host: the realm's attended or background pi-durable
 * host opens a fresh conversation for a quest, or adopts the quest's
 * resumable session from its log, over the host's control socket.
 *
 * It is a target chosen by `host`, or for a plain spawn by quest-workflow's
 * spawnHost setting; never a terminal driver and never a fallback: a host
 * that refuses, or whose answer never arrives, opens nothing else, since a
 * second pi on the same work would split it. Only a host that isn't there
 * at all, under the setting, leaves the spawn to its terminal.
 *
 * /quest-resume in a hosted conversation goes this way too, through
 * resumeInHost, since a host's conversation can't switch its own log.
 *
 * Long because opening, adopting, resuming and waking a parked session
 * are one exchange with the host's control socket, sharing its address,
 * its answers and its refusals, which change together when the host's
 * protocol does.
 */

import { isAbsolute } from "node:path";
import {
	type HostKind,
	hostKey,
	hostRealm,
	hostSocketPath,
} from "../../../host/service/address.ts";
import type {
	ControlRequest,
	SessionIdentity,
} from "../../../host/service/protocol.ts";
import { REPEAT_WINDOW_MS } from "../../../host/service/repeat-key.ts";
import { unsettledSession } from "../../../host/service/unsettled-open.ts";
import type { SpawnHostSetting } from "../../../lib/core/quest/config.ts";
import {
	DECLARED_VARIABLE,
	declaredSandbox,
} from "../../../lib/internal/fence/fence-lifted.ts";
import { recordUnlisted } from "../../../lib/internal/fence/fence-log.ts";
import { STAGE_VARIABLE } from "../../../lib/internal/fence/fence-stage.ts";
import { runtimeDir, sessionsDir } from "../../../lib/internal/paths.ts";
import { spawnedWords } from "../../../lib/internal/quest/sessions/first-words.ts";
import {
	type SessionView,
	sessionActivity,
} from "../../../lib/internal/quest/sessions/session-liveness.ts";
import {
	SANDBOX_VARIABLE,
	STRICT,
} from "../../../lib/internal/sandbox/sandbox.ts";
import type { CarriedEnvironment } from "../../../lib/internal/session/carried-environment.ts";
import {
	attachWords,
	type HostHold,
	heldByHost,
	holdOf,
	hostHold,
	type WakeWriter,
	wakeHeld,
} from "../../../lib/internal/session/host-holds.ts";
import { uuidv7 } from "../../../lib/internal/session/uuidv7.ts";
import {
	controlRequest,
	HostClientUnloaded,
	hostProtocol,
} from "../../../lib/mesh/host-control.ts";
import { agentIsPi } from "../../../lib/mesh/node.ts";
import { withRoomsRoad } from "../../../lib/mesh/rooms-road.ts";
import {
	isThinkingLevel,
	type ThinkingLevel,
} from "../../../lib/thinking/index.ts";
import { spawnHostSetting } from "../config.ts";
import { readRecord } from "../sessions/records.ts";
import {
	ok,
	type QuestResult,
	type QuestToolParams,
	refuse,
} from "./shared.ts";
import { clearUnanswered, noteUnanswered, pendingId } from "./spawn-pending.ts";
import { insideSandbox } from "./spawn-stage.ts";
import { stillOpening } from "./spawn-still-opening.ts";

/** Sends one control request to a host's socket and reads its reply. */
export type ControlCall = typeof controlRequest;

/**
 * How long an open or adopt may take to answer. The host loads pi and
 * every extension of the harness for the conversation before it commits,
 * which took past the client's 30 s on a fresh host (E15, 12 November);
 * given up sooner, the outcome is unknown, and a window opened then
 * would make a second session. The host E tests give it as long.
 */
export const OPEN_PATIENCE_MS = 120_000;

function knownLevel(value: string | undefined): value is ThinkingLevel {
	return value !== undefined && isThinkingLevel(value);
}

/** Errors a connection gives before any request is written. */
const NEVER_SENT = new Set(["ENOENT", "ECONNREFUSED", "ENOTSOCK"]);

/**
 * The host a spawn asks for, or why it can't be one. Undefined when the
 * call names none. A host spawn opens no window, so every parameter that
 * shapes a terminal, places the session elsewhere or runs another command
 * is refused beside it rather than quietly ignored.
 */
export function hostTargetOf(
	params: QuestToolParams,
): { ok: true; kind?: HostKind } | { ok: false; refusal: string } {
	const asked = params.host?.trim();
	if (!asked) return { ok: true };
	if (asked !== "attended" && asked !== "background") {
		return {
			ok: false,
			refusal: `host is attended or background, not "${asked}".`,
		};
	}
	const clashing = [
		params.action !== "spawn" ? params.action : undefined,
		params.terminal?.trim() ? "terminal" : undefined,
		params.layout?.trim() ? "layout" : undefined,
		params.nesting?.trim() ? "nesting" : undefined,
		params.machine?.trim() ? "machine" : undefined,
		params.needs !== undefined ? "needs" : undefined,
		params.command?.trim() ? "command" : undefined,
	].filter((name): name is string => name !== undefined);
	if (clashing.length > 0) {
		return {
			ok: false,
			refusal: `A host spawn opens no terminal and runs the host's own pi on this machine, so ${clashing.join(", ")} can't go with host; use spawn with host alone.`,
		};
	}
	return { ok: true, kind: asked };
}

/** What a plain spawn needs to know to follow the spawnHost setting. */
export interface SettingSpawn {
	/** quest-workflow's spawnHost, undefined when unset. */
	readonly setting?: SpawnHostSetting;
	/** The setting's name, as its notes say it: spawnHost unless named. */
	readonly named?: string;
	/** Why the setting couldn't be read, when it couldn't. */
	readonly unreadable?: string;
	readonly params: QuestToolParams;
	/** Whether the spawn starts on this machine, the only one a host is on. */
	readonly placedHere: boolean;
	/** Whether the node placed it here, to start held as its cell. */
	readonly heldHere?: boolean;
	/** The agent command this machine's realm starts its sessions with. */
	readonly agent: () => Promise<string>;
	/** The asking conversation's environment, never the host process's. */
	readonly env: Readonly<Record<string, string | undefined>>;
}

/**
 * The host the spawnHost setting sends a plain spawn to, with a note for
 * its answer either way. A spawn that names a terminal, a layout, a
 * machine, needs or a command, or a suffixed verb, goes as it says, and
 * so does one placed on another machine or in a realm whose sessions
 * start an agent other than pi, which no host runs, and one the node
 * placed here, which starts held as its cell. A host that isn't
 * there, with no realm or socket or nothing listening on it, leaves the
 * spawn to its terminal and says so; any other answer counts as there,
 * so a host that then refuses opens nothing else.
 */
export async function hostBySetting(
	spawn: SettingSpawn,
	call: ControlCall = controlRequest,
): Promise<{ kind?: HostKind; note?: string }> {
	const { setting, params } = spawn;
	const named = `quest-workflow.${spawn.named ?? "spawnHost"}`;
	if (!plainSpawn(params)) return {};
	if (spawn.unreadable) {
		return {
			note: `${named} was left off, since the config says what it can't read: ${spawn.unreadable}.`,
		};
	}
	if (setting === undefined || setting === "off") return {};
	const said = `${named} is ${setting}`;
	if (!spawn.placedHere) {
		return {
			note: `${said}, but this quest's needs place it on another machine, where no host of this one's runs it, so it opens there in a terminal.`,
		};
	}
	if (spawn.heldHere) {
		return {
			note: `${said}, but the node placed it here, and a session the node places starts held as its cell rather than in a host.`,
		};
	}
	const agent = (await spawn.agent()).split(" ")[0] ?? "pi";
	if (!agentIsPi(agent)) {
		return {
			note: `${said}, but this realm starts ${agent} for its sessions, which no host runs, so it opens in a terminal.`,
		};
	}
	let key: string;
	let socket: string;
	try {
		const realm = hostRealm(spawn.env);
		key = hostKey(realm, setting);
		socket = hostSocketPath(realm, setting, runtimeDir(spawn.env));
	} catch (error) {
		return {
			note: `${said}, but there's no host here (${messageOf(error)}), so it opens in a terminal.`,
		};
	}
	try {
		await call(socket, { v: 1, id: uuidv7(), op: "list" });
	} catch (error) {
		if (neverSent(error)) {
			return {
				note: `${said}, but no ${key} host is listening at ${socket}, so it opens in a terminal.`,
			};
		}
		if (error instanceof HostClientUnloaded) {
			return {
				note: `${said}, but this pi couldn't ask the ${key} host anything (${messageOf(error)}), so it opens in a terminal.`,
			};
		}
		// Anything else, such as a host too busy to list in time, is a host
		// that is there, so its own answer to the spawn decides.
	}
	return {
		kind: setting,
		note: `${said}, so it went to the host; name a terminal or a layout, or use spawn-tab, to open a window instead.`,
	};
}

/** What spawn has resolved, for the host it may go to. */
export interface HostChoice {
	/** The host the call named, if it named one. */
	readonly asked?: HostKind;
	readonly params: QuestToolParams;
	/** The machine the quest's needs place it on, when not this one. */
	readonly elsewhere?: string;
	/** Whether the node placed it here, to start held as its cell. */
	readonly heldHere?: boolean;
	/** The agent command this machine's realm starts its sessions with. */
	readonly agent: () => Promise<string>;
	/** The spawn to send, once a host is chosen. */
	readonly spawn: Omit<HostSpawn, "kind">;
}

/**
 * Spawn in the host the call names, or the one spawnHost sends a plain
 * spawn to, with the setting's note on its answer; or, when neither
 * chooses one, the note a terminal answer ends with, empty or saying
 * why the setting's host didn't take it.
 */
export async function spawnByHost(
	choice: HostChoice,
	call: ControlCall = controlRequest,
): Promise<{ result: QuestResult } | { terminalNote: string }> {
	const { spawn } = choice;
	if (choice.asked) {
		// The host is this machine's, so a quest its needs place elsewhere
		// can't be hosted here.
		if (choice.elsewhere) {
			return {
				result: refuse(
					`${spawn.questId}'s needs place it on ${choice.elsewhere}, and a host spawn opens here only; spawn it without host to start it there.`,
				),
			};
		}
		return {
			result: await spawnInHost({ ...spawn, kind: choice.asked }, call),
		};
	}
	// Read now, so turning it on or off takes at the next spawn.
	const bySetting = await hostBySetting(
		{
			...(await spawnHostSetting()),
			params: choice.params,
			placedHere: choice.elsewhere === undefined,
			...(choice.heldHere ? { heldHere: true } : {}),
			agent: choice.agent,
			env: spawn.env,
		},
		call,
	);
	const note = bySetting.note ? ` ${bySetting.note}` : "";
	if (!bySetting.kind) return { terminalNote: note };
	const hosted = await spawnInHost({ ...spawn, kind: bySetting.kind }, call);
	return {
		result: hosted.ok
			? { ...hosted, message: `${hosted.message}${note}` }
			: { ...hosted, guidance: `${hosted.guidance}${note}` },
	};
}

/** A bare spawn that names nothing a host spawn refuses beside it. */
function plainSpawn(params: QuestToolParams): boolean {
	return (
		params.action === "spawn" &&
		!params.host?.trim() &&
		!params.terminal?.trim() &&
		!params.layout?.trim() &&
		!params.nesting?.trim() &&
		!params.machine?.trim() &&
		params.needs === undefined &&
		!params.command?.trim()
	);
}

/** What a host spawn needs from the spawn that resolved it. */
export interface HostSpawn {
	readonly kind: HostKind;
	readonly questId: string;
	readonly cwd: string;
	/** What chose the folder, as the answer says it. */
	readonly chosenBy: string;
	/** What the new session is told first, when it is fresh. */
	readonly note?: string;
	/**
	 * The first words as a spawn already left them, in place of the note's,
	 * for a launched spawn handing itself on (launched-spawn.ts).
	 */
	readonly first?: string;
	/**
	 * Opened told nothing, for the person to type its first words, as the
	 * launcher's own start is.
	 */
	readonly untold?: boolean;
	/** Whether a fresh session orchestrates its quest. */
	readonly orchestrate?: boolean;
	/** How a fresh session runs its commands, as the pi it stands for did. */
	readonly carried?: CarriedEnvironment;
	/**
	 * The sandbox the asking session runs its own commands in, if any.
	 * From inside one a host is never asked again without the fence's
	 * own variables, which would start the session outside it.
	 */
	readonly inside?: string;
	/** The session to adopt, as the spawn picked it, with its liveness. */
	readonly resume?: SessionView;
	/** The asking session's model, carried to a fresh one. */
	readonly model?: { readonly provider: string; readonly id: string };
	readonly thinkingLevel?: string;
	/** The asking conversation's environment, never the host process's. */
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly dryRun?: boolean;
	/** Where pi keeps session logs; the home's by default. */
	readonly logs?: string;
	/** Where spawns left unanswered are kept; spawn-pending.ts's by default. */
	readonly pending?: string;
}

/**
 * Open or adopt the quest's session in the realm's host. A fresh session
 * is opened with its first words in the request itself, so it sets to
 * work at once; a resumed one is adopted from its log and told nothing,
 * since adopt carries no first words and a later prompt sent apart from
 * it could land on another run.
 */
export async function spawnInHost(
	spawn: HostSpawn,
	call: ControlCall = controlRequest,
): Promise<QuestResult> {
	let realm: string;
	let socket: string;
	try {
		realm = hostRealm(spawn.env);
		socket = hostSocketPath(realm, spawn.kind, runtimeDir(spawn.env));
	} catch (error) {
		return refuse(
			withRoomsRoad(
				`No ${spawn.kind} host to spawn into: ${messageOf(error)}.`,
				spawn.env,
				{ takesUp: spawn.resume !== undefined },
			),
		);
	}
	const key = hostKey(realm, spawn.kind);
	const built = requestFor(spawn);
	if (!built.ok) return refuse(built.refusal);
	// A spawn asked again after its answer was lost sends the first's id,
	// so the host answers with what it opened then (spawn-pending.ts).
	const where = { questId: spawn.questId, kind: spawn.kind };
	const kept = { dir: spawn.pending };
	const request: ControlRequest = {
		...built.request,
		id: pendingId(where, built.request, built.request.id, kept),
	};
	const what =
		request.op === "adopt"
			? `adopt session ${spawn.resume?.id} from ${request.sessionFile}`
			: `open a fresh session in ${spawn.cwd} (${spawn.chosenBy}), ${spawn.untold ? "loading" : "told to carry on with"} ${spawn.questId}`;
	if (spawn.dryRun) {
		return ok(`Would ask the ${key} host at ${socket} to ${what}.`, {
			how: "host",
			host: key,
			socket,
			request,
		});
	}
	let sent: Shedding;
	// The kept id's window runs from when it was first sent, which is before
	// the host settles it, so the host never forgets one the spawn repeats.
	const asked = { ...kept, now: Date.now() };
	try {
		sent = await sendShedding(
			call,
			socket,
			request,
			spawn.inside === undefined,
		);
	} catch (error) {
		// What this send opened is nothing, but an earlier unanswered ask it
		// repeats may have opened one, which a host gone since keeps held
		// without the ask itself, so it is said here.
		const earlier =
			request.id === built.request.id
				? ""
				: ` An earlier spawn of ${spawn.questId} (id ${request.id}) went unanswered, so check the host's list for it once a host answers.`;
		if (neverSent(error)) {
			return refuse(
				withRoomsRoad(
					`No ${key} host is listening at ${socket}, so nothing was opened.${earlier}`,
					spawn.env,
					// An adopt takes up a session already there, and an earlier
					// ask may have opened one: a new cell would be a second.
					{ takesUp: request.op === "adopt" || earlier !== "" },
				),
			);
		}
		if (error instanceof HostClientUnloaded) {
			return refuse(
				`This pi couldn't ask the ${key} host anything: ${messageOf(error)}. Nothing was sent, so nothing was opened.${earlier}`,
			);
		}
		const repeat = noteUnanswered(where, request, asked)
			? request.id
			: undefined;
		return refuse(unknownOutcome(key, messageOf(error), repeat));
	}
	const { reply, shed } = sent;
	if (sent.unshed) {
		// Refused, and a repeat would be refused the same: a new id next time.
		clearUnanswered(where, request, kept);
		return refuse(
			`The ${key} host refused to ${what} as an invalid request. It may run code from before the fence's own variables reached hosts, and from inside a sandbox a session is opened in that sandbox or not at all, so it was not asked again without them. Nothing else was opened.`,
		);
	}
	// The host's own child runs it, though it answered late: it is opened,
	// so the spawn attaches rather than report a refusal and open another.
	const late = reply.ok ? undefined : unsettledSession(reply.error);
	if (late !== undefined) {
		clearUnanswered(where, request, kept);
		const adopting = request.op === "adopt";
		const opening = stillOpening(spawn, key, late, adopting);
		return shedSaid(opening, shed, spawn.questId);
	}
	if (!reply.ok) {
		// A refusal is an answer, and a repeat would get the same one, so the
		// next spawn sends a new id. What a failed start left held is named
		// in the refusal and listed by the host.
		clearUnanswered(where, request, kept);
		return refuse(
			`The ${key} host refused to ${what}: ${reply.error.code}, ${reply.error.message}. Nothing else was opened.`,
		);
	}
	let held: SessionIdentity;
	try {
		const { parseAdoptResult, parseOpenResult } = await hostProtocol();
		held =
			request.op === "adopt"
				? parseAdoptResult(reply.result)
				: parseOpenResult(reply.result);
	} catch {
		// A yes unread is no answer to trust, so its id is kept for a retry.
		const repeat = noteUnanswered(where, request, asked)
			? request.id
			: undefined;
		return refuse(
			unknownOutcome(
				key,
				"it said yes, but what it opened is unreadable",
				repeat,
			),
		);
	}
	clearUnanswered(where, request, kept);
	const attach =
		spawn.kind === "attended"
			? attachWords(holdOf(key, true), held.sessionId)
			: undefined;
	const screen = attach
		? `Its screen waits in the host until a viewer attaches: ${attach.join(" ")}`
		: "It runs in the background, with no screen.";
	const said =
		request.op === "adopt"
			? `The ${key} host adopted session ${held.sessionId}, which picks up its own history in ${held.cwd}; it isn't told anything, so it waits where its log stopped. ${screen}`
			: `The ${key} host opened session ${held.sessionId} in ${held.cwd} (${spawn.chosenBy}), which loads ${spawn.questId} and ${spawn.untold ? "waits for its first words" : "was told to carry on"}. ${screen}`;
	const opened = ok(said, {
		how: "host",
		host: key,
		sessionId: held.sessionId,
		file: held.file,
		cwd: held.cwd,
		state: held.state,
		since: held.since,
		attended: spawn.kind === "attended",
		autoloadQuestId: spawn.questId,
		...(attach ? { attach } : {}),
		...(request.op === "adopt" ? { resumedSessionId: held.sessionId } : {}),
		// What an adopt carried, which its record's strict may have won.
		...(request.op === "adopt" && request.env?.[SANDBOX_VARIABLE]
			? { sandbox: request.env[SANDBOX_VARIABLE] }
			: {}),
	});
	return shedSaid(opened, shed, spawn.questId);
}

/** What /quest-resume in a hosted conversation needs to carry a session on. */
export interface HostResume {
	readonly questId: string;
	/** The quest's record of the session, with its liveness. */
	readonly session: SessionView;
	/** The asking conversation's environment, never the host process's. */
	readonly env: Readonly<Record<string, string | undefined>>;
	/** Where pi keeps session logs; the home's by default. */
	readonly logs?: string;
}

/**
 * Carry a quest's session on in the realm's attended host, since a
 * resume is for a person to look at. A session the host already holds
 * is only pointed at; any other is adopted from its log, with spawn's
 * refusals (live elsewhere, no log). Either way the answer says how to
 * view it, and adopted says which happened.
 */
export async function resumeInHost(
	resume: HostResume,
	call: ControlCall = controlRequest,
	holdOfSession: (
		sessionId: string,
	) => Promise<HostHold | undefined> = hostHold,
): Promise<QuestResult> {
	const kind = "attended";
	const { session } = resume;
	let realm: string;
	let socket: string;
	try {
		realm = hostRealm(resume.env);
		socket = hostSocketPath(realm, kind, runtimeDir(resume.env));
	} catch (error) {
		return refuse(`No ${kind} host to resume into: ${messageOf(error)}.`);
	}
	const key = hostKey(realm, kind);
	// A host holding it is the only writer it may have: another host, or
	// this one's roster while it is down or starting, takes it up again
	// itself, so adopting it here would make a second. Only this host
	// having it open is left to its list, which says so.
	const elsewhere = await holdOfSession(session.id);
	if (elsewhere && !(elsewhere.key === key && elsewhere.open))
		return reachedInHost(session.id, elsewhere);
	let reply: Awaited<ReturnType<ControlCall>>;
	try {
		reply = await call(socket, { v: 1, id: uuidv7(), op: "list" });
	} catch (error) {
		if (neverSent(error)) {
			return refuse(
				`No ${key} host is listening at ${socket}, so nothing was opened.`,
			);
		}
		return refuse(
			`The ${key} host didn't say what it holds (${messageOf(error)}), so nothing was adopted.`,
		);
	}
	if (!reply.ok) {
		return refuse(
			`The ${key} host refused to list what it holds: ${reply.error.code}, ${reply.error.message}. Nothing was adopted.`,
		);
	}
	let holds: boolean;
	try {
		const { parseListResult } = await hostProtocol();
		holds = parseListResult(reply.result).sessions.some(
			(held) => held.sessionId === session.id,
		);
	} catch {
		return refuse(
			`The ${key} host's list is unreadable, so nothing was adopted.`,
		);
	}
	if (holds) {
		const attach = attachWords(holdOf(key, true), session.id);
		return ok(
			`The ${key} host already holds session ${session.id}, so nothing was adopted. View it: ${attach.join(" ")}`,
			{ how: "host", host: key, sessionId: session.id, adopted: false, attach },
		);
	}
	// A conversation in a sandbox adopts into it, as its spawn would: a
	// host runs first words that name a command, so /quest-resume laid as
	// a spawn's note would otherwise bring a session back with no sandbox,
	// to be driven from inside one. And from inside one the host is never
	// asked again without it.
	const inside = insideSandbox(resume.env);
	const adopted = await spawnInHost(
		{
			kind,
			questId: resume.questId,
			cwd: session.cwd ?? "",
			chosenBy: "the session's own folder",
			resume: session,
			env: resume.env,
			...(inside ? { carried: declaredSandbox(inside), inside } : {}),
			...(resume.logs ? { logs: resume.logs } : {}),
		},
		call,
	);
	if (!adopted.ok) return adopted;
	return { ...adopted, details: { ...adopted.details, adopted: true } };
}

/**
 * The answer for a conversation a host holds: nothing opened, and how to
 * reach it through that host. One its running host holds parked, idle or
 * after its process ended, is woken through its wake file first and
 * answered as one open there (#2483): refusing it left 1DZYLJ parked for
 * four hours while its quest owned four open PRs. One whose wake can't be
 * written is answered as held, saying how it wakes. A dry run wakes
 * nothing: it only says it would, as it opens nothing either.
 */
export function reachedInHost(
	sessionId: string,
	hold: HostHold,
	options: { readonly dryRun?: boolean; readonly write?: WakeWriter } = {},
): QuestResult {
	if (options.dryRun && hold.parked && hold.wake !== undefined)
		return ok(
			`Would wake session ${sessionId}, which the ${hold.key} host holds parked, through its wake file, so nothing else would open on its log. ${heldByHost(sessionId, hold)}`,
			{
				how: "hosted",
				host: hold.key,
				sessionId,
				open: hold.open,
				wouldWake: true,
				adopted: false,
				attach: attachWords(hold, sessionId),
			},
		);
	const woken = options.dryRun
		? undefined
		: wakeHeld(sessionId, hold, "quest-spawn", options.write);
	const said = woken
		? `Woke session ${sessionId}, which the ${hold.key} host held parked, through its wake file, so nothing else was opened on its log. ${heldByHost(sessionId, woken)}`
		: heldByHost(sessionId, hold);
	return ok(said, {
		how: "hosted",
		host: hold.key,
		sessionId,
		open: (woken ?? hold).open,
		...(woken ? { woken: true } : {}),
		adopted: false,
		attach: attachWords(hold, sessionId),
	});
}

/**
 * The request a spawn sends: adopt for a resumable session, open
 * otherwise. A session still live elsewhere is never adopted, since its
 * log would gain a second writer, and a note can't be told to an adopted
 * one; both refuse rather than start something else.
 */
function requestFor(
	spawn: HostSpawn,
): { ok: true; request: SpawnRequest } | { ok: false; refusal: string } {
	const envelope = { v: 1 as const, id: uuidv7() };
	const attended = spawn.kind === "attended";
	const resumed = spawn.resume;
	if (resumed) {
		if (resumed.liveness === "live") {
			return {
				ok: false,
				refusal: `Session ${resumed.id} is still live, so adopting its log would give it a second writer; nothing was opened. End it first, or detach it from the quest to start fresh.`,
			};
		}
		if (spawn.note?.trim()) {
			return {
				ok: false,
				refusal: `Session ${resumed.id} would be adopted, and a host adopts a session without first words, so the note can't reach it; nothing was opened. Spawn without a note, or detach it from the quest to start fresh.`,
			};
		}
		const found = sessionActivity(resumed.id, spawn.logs ?? sessionsDir());
		if (!found) {
			return {
				ok: false,
				refusal: `Session ${resumed.id} has no log on this machine for the host to adopt; nothing was opened.`,
			};
		}
		return {
			ok: true,
			request: {
				...envelope,
				op: "adopt",
				sessionFile: found.path,
				attended,
				quest: spawn.questId,
				// Run its commands as it last ran them, as a reopen after a reboot
				// does, and in its spawner's sandbox where that is the stricter.
				...ranWith(resumed.id, spawn.carried),
			},
		};
	}
	// Only a fresh session is opened in a folder; an adopted one keeps its own.
	if (!isAbsolute(spawn.cwd)) {
		return {
			ok: false,
			refusal: `A host opens sessions only in an absolute folder, not "${spawn.cwd}".`,
		};
	}
	return {
		ok: true,
		request: {
			...envelope,
			op: "open",
			cwd: spawn.cwd,
			attended,
			quest: spawn.questId,
			...(spawn.untold
				? {}
				: { first: spawn.first ?? spawnedWords(spawn.questId, spawn.note) }),
			...(spawn.orchestrate ? { orchestrate: true } : {}),
			...(spawn.carried ? { env: spawn.carried } : {}),
			...(spawn.model
				? { model: { provider: spawn.model.provider, id: spawn.model.id } }
				: {}),
			...(knownLevel(spawn.thinkingLevel)
				? { thinkingLevel: spawn.thinkingLevel }
				: {}),
		},
	};
}

/** What a host answers a request its protocol doesn't take (dispatch.ts). */
const INVALID_REQUEST = "invalid_request";

/** What a spawn a host too old for what it carried took says. */
function olderHostSaid(shed: Shed): string {
	const lost = shed.token
		? `the fence's first stage, so the session starts outside the stage${shed.mark ? ", and its pi lifts the fence it declared," : ""}`
		: shed.mark
			? "declared fences reached hosts, so the session's pi lifts the fence it declared"
			: `pi's ${NEWEST_LEVEL} thinking level, so the session runs at the host's default level`;
	const level =
		shed.level && (shed.mark || shed.token)
			? ` It runs at the host's default thinking level too, since the host predates ${NEWEST_LEVEL}.`
			: "";
	return `Its host runs code from before ${lost} until the host restarts onto the installed harness.${level}`;
}

/** A request a host opens or adopts a session by. */
type SpawnRequest = Extract<ControlRequest, { op: "open" | "adopt" }>;

/** A host's answer, and which newer variables the request was sent without. */
interface Shedding {
	readonly reply: Awaited<ReturnType<ControlCall>>;
	readonly shed: Shed;
	/** Refused as invalid with a variable it was not to go without. */
	readonly unshed?: true;
}

/** Which newer variables an older host's request went without. */
interface Shed {
	/** The declared fence's mark, so its pi lifts the fence. */
	readonly mark: boolean;
	/** The first stage's token, so it starts outside the stage. */
	readonly token: boolean;
	/** The thinking level {@link NEWEST_LEVEL}, so it opens at the host's default. */
	readonly level: boolean;
}

/**
 * The thinking level hosts took last: one older than it refuses an open
 * carrying it as invalid, where before the level was left out and the
 * host opened at its default (F9 of council ...000053's round).
 */
const NEWEST_LEVEL: ThinkingLevel = "max";

/** `request` again, without a thinking level its host may predate. */
function withoutNewestLevel(request: SpawnRequest): SpawnRequest | undefined {
	if (request.op !== "open" || request.thinkingLevel !== NEWEST_LEVEL) {
		return undefined;
	}
	const { thinkingLevel: _shed, ...rest } = request;
	return { ...rest, id: uuidv7() };
}

/**
 * Send `request`, and again without the newer variables a host refused
 * it as invalid for, one at a time, newest first: a host on main before
 * declared fences reached hosts knows the token but not the mark, and
 * one before the stage knows neither, so each loses only what it must.
 * Newest of all is the `max` thinking level, shed first.
 * An adopt is sent again too, since its variables come from its
 * session's record, and from the spawn where its spawner runs in a
 * sandbox; only its mark can be lost. A session started without either
 * beats none (fence-stage.ts); still invalid without both, it is
 * refused as before. Where `sheds` is false, as from inside a sandbox,
 * neither is dropped: the answer says so, and only the level is.
 */
async function sendShedding(
	call: ControlCall,
	socket: string,
	request: SpawnRequest,
	sheds: boolean,
): Promise<Shedding> {
	let sent = request;
	let reply = await call(socket, sent, OPEN_PATIENCE_MS);
	let shed: Shed = { mark: false, token: false, level: false };
	const leveled = withoutNewestLevel(sent);
	if (!reply.ok && reply.error.code === INVALID_REQUEST && leveled) {
		sent = leveled;
		shed = { ...shed, level: true };
		reply = await call(socket, sent, OPEN_PATIENCE_MS);
	}
	for (const [name, part] of SHED_ORDER) {
		if (reply.ok || reply.error.code !== INVALID_REQUEST) break;
		const { [name]: dropped, ...rest } = sent.env ?? {};
		if (dropped === undefined) continue;
		if (!sheds) return { reply, shed, unshed: true };
		const env = Object.keys(rest).length > 0 ? rest : undefined;
		sent = { ...sent, id: uuidv7(), env };
		shed = { ...shed, [part]: true };
		reply = await call(socket, sent, OPEN_PATIENCE_MS);
	}
	// An adopted session was listed by id as it first started with its
	// token (fence-stage.ts), so going without the token loses it nothing.
	return {
		reply,
		shed: request.op === "adopt" ? { ...shed, token: false } : shed,
	};
}

/** The newer variables an older host's request goes without, newest first. */
const SHED_ORDER: readonly (readonly [string, keyof Shed])[] = [
	[DECLARED_VARIABLE, "mark"],
	[STAGE_VARIABLE, "token"],
];

/**
 * What a session an older host took answers: said once, and logged as
 * the stage's miss only where the token was dropped, so the count the
 * everyone stage's pre-flight reads holds no request refused for another
 * reason and no dropped mark. Its details say what it went without, so
 * the fence it claims says what that runs.
 */
function shedSaid(result: QuestResult, shed: Shed, quest: string): QuestResult {
	if (!(result.ok && (shed.mark || shed.token || shed.level))) return result;
	if (shed.token) {
		void recordUnlisted({
			kind: "host",
			session: process.env.PI_SESSION_ID,
			quest,
			error: "older-host",
		});
	}
	const said = noted(result, olderHostSaid(shed));
	return said.ok
		? {
				...said,
				details: { ...said.details, unstaged: shed.token, unmarked: shed.mark },
			}
		: said;
}

/** A result with a note after what it says. */
function noted(result: QuestResult, note: string): QuestResult {
	return result.ok
		? { ...result, message: `${result.message} ${note}` }
		: { ...result, guidance: `${result.guidance} ${note}` };
}

/**
 * How a session's record says it ran its commands, for its adopt, in
 * the sandbox its spawner hands it where that is the stricter of the
 * two. Adopted by its record alone, a session with no sandbox came
 * back with none though a session inside one reopened it, and could
 * then be driven from inside it.
 */
function ranWith(
	sessionId: string,
	carried?: CarriedEnvironment,
): { env?: CarriedEnvironment } {
	const ran = readRecord(sessionId)?.env;
	const handed = carried?.[SANDBOX_VARIABLE];
	if (handed === undefined) return ran ? { env: ran } : {};
	const sandbox = ran?.[SANDBOX_VARIABLE] === STRICT ? STRICT : handed;
	// The mark goes only beside the fence, never beside a strict that won.
	const { [DECLARED_VARIABLE]: _mark, ...rest } = { ...ran, ...carried };
	return { env: { ...rest, ...declaredSandbox(sandbox) } };
}

function neverSent(error: unknown): boolean {
	if (!(error instanceof Error) || !("code" in error)) return false;
	return typeof error.code === "string" && NEVER_SENT.has(error.code);
}

/**
 * What a spawn with no answer to trust says. With `repeat`, the id kept
 * for the spawn asked again, which a host answers with what this one
 * opened; the client can't tell a host that restarted since, or runs
 * code from before repeats, which opens another, so the list comes first
 * either way.
 */
function unknownOutcome(key: string, why: string, repeat?: string): string {
	const unknown = `The ${key} host gave no answer to trust (${why}), so whether it opened the session is unknown. Nothing else was opened and nothing was retried; check the host's list before spawning again.`;
	return repeat === undefined
		? unknown
		: `${unknown} A spawn asked again within ${REPEAT_WINDOW_MS / 60_000} minutes sends this same request (id ${repeat}), which a host that remembers it answers with what it opened; one that restarted since, or runs code from before it remembered requests, may open another.`;
}

function messageOf(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.replace(/\.$/, "");
}

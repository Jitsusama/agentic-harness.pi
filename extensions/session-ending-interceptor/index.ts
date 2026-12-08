/**
 * Session Ending Interceptor: no ask of the person to end a machine's
 * sessions while others are live there.
 *
 * A log-out, reboot, restart, shutdown or switch of users ends every pi
 * session on the machine, busy or idle. On 18 November a session asked
 * Joel to log out on equilibrius and five sessions ended mid-run. So an
 * `ask` or a `show_person` look asking for one is refused while
 * the machine's mycelium node says any session other than the asker's
 * is there in any state but ended, under the
 * no-session-ending-ask-while-live guard. When the node can't be read
 * the ask goes, and a report and the call's result say the sessions
 * there weren't counted: a reboot is often wanted for exactly that. A session a
 * log-out leaves running, hosted or held where the user's services
 * outlive it, doesn't count for a log-out; a command ending every
 * process of the user's is no log-out, and counts them all. An idle
 * session on this machine in a pi host, whose presence says it parked,
 * whose park marker is from this boot and which no live host still
 * runs, doesn't count for a reboot, restart or shut-down, which is how
 * a disruption once scheduled goes through. Either spare stands only
 * where every command shown beside the ask is a plain reboot, shut-down
 * or log-out, and every check a wait runs names none, and what it let
 * past is kept in the session's log; what the run says or runs after
 * one, until the person types or speaks through a host or the run ends,
 * may name no command those sessions might not outlive. Every
 * realm's node on the machine is read, since a reboot ends the sessions
 * of all of them. So is a
 * `mesh_wait` putting one on the person's list, or done by a check that
 * ends sessions. Where no realm is named, as for a consumer without
 * mycelium, there is no node and nothing is refused; where one is named
 * and its node can't be found, that is a node that can't be read.
 * Under redirect, the same ask made again goes through, however the
 * sessions it would end have moved between busy and idle since.
 *
 * A call is refused before it runs. A reply is never withheld: it has
 * streamed by the time pi finalizes it, and in the week to 6 December
 * every one of the 39 replies withheld was a false alarm (a step that
 * said "production restarts then", a failing test's name), each costing
 * the reply and a turn. So the rule is said up front instead, in the
 * resident prompt, and a reply is only read for what later calls are
 * read beside.
 */

import { userInfo } from "node:os";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { type Exec, spawnExec } from "../../lib/core/exec/index.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import { guardMode } from "../../lib/guardian/policy.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { type SayOnResult, saidOnResults } from "../../lib/guardian/said.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	logOutSpares,
	parkedHere,
	withinPatience,
} from "../../lib/internal/session-ending/here.ts";
import type {
	PartRead,
	Refusal,
} from "../../lib/internal/session-ending/judge.ts";
import {
	asShown,
	checksNamedIn,
} from "../../lib/internal/session-ending/plain.ts";
import {
	machineNamesAt,
	type NodeSession,
	nodeServes,
	nodeSessionsAt,
	nodeSockets,
	realmNamed,
} from "../../lib/mesh/node.ts";
import { registerPromptContributor } from "../../lib/prompt/index.ts";
import {
	refusalAfterASpare,
	refusalFor,
	type Said,
	type SessionEndingDeps,
	type SpareTrace,
	saidByAsk,
	saidByLook,
	saidByWait,
	saidInReply,
} from "./refuse.ts";
import { rememberedMachinesFile, rememberMachines } from "./remembered.ts";

export type { SessionEndingDeps } from "./refuse.ts";

const GUARD = GUARDS.noSessionEndingAskWhileLive;

/**
 * What a spare's trace is kept in the session's log as: kept, never
 * sent to the model, so what a spare let past can be read after.
 */
export const SPARE_ENTRY = "session-ending-spare";

/**
 * The rule, said once in the resident prompt where a node is named,
 * so the model never writes the ask a call check would refuse.
 */
export const SESSION_ENDING_RULE = [
	"## Ending a Machine's Sessions",
	"",
	"A log-out, reboot, restart, shut-down or switch of users ends every pi",
	"session on the machine. Never ask the person to do one, in a reply, an",
	"ask, a look or a wait, while other sessions are live there; say what",
	"needs it to the orchestrator, or wait until the machine is quiet. An",
	"ask, look or wait that does is refused before it runs.",
].join("\n");

/** What a report of an ask that went uncounted is titled. */
const UNCOUNTED = "An ask to end a machine's sessions, uncounted";

/** The rule sits after the conventions and the learned rules. */
const RULE_ORDER = 2;

/** What reads the tool calls that say something to the person. */
const READERS: Readonly<Record<string, (input: unknown) => Said>> = {
	ask: saidByAsk,
	show_person: saidByLook,
	mesh_wait: saidByWait,
};

/**
 * Forgets what the run showed once the person speaks, typed or through
 * a host, since they have answered it, and every spare it let through.
 * An extension's message, a job's result or a peer's nudge, is no word
 * of theirs, so it forgets nothing. Nor is the launcher's talk, which
 * comes as an extension's, or an ask's answer, both taken from a steer
 * inbox anything running as the person can write; and an answer comes
 * just as they act on the spared ask, when what follows matters most.
 */
function forgetOnThePersonsWord(beside: Beside, source: string): void {
	if (source === "extension") return;
	forgetTheRun(beside);
}

/** Forgets everything the run showed, and every spare in it. */
function forgetTheRun(beside: Beside): void {
	beside.texts = [];
	beside.spareStood = false;
}

/** What reads the tool `name`, its own key only, never the prototype's. */
function readerOf(name: string): ((input: unknown) => Said) | undefined {
	return Object.hasOwn(READERS, name) ? READERS[name] : undefined;
}

/**
 * What the run's replies have said, their text and every call they
 * made, which the person reads beside each call now being read, until
 * they speak or the run settles.
 */
interface Beside {
	texts: readonly string[];
	/** Whether a spare let an ask through in this run. */
	spareStood: boolean;
}

/** `traced`, noting in `beside` each spare it is told of. */
function notingSpares(
	beside: Beside,
	traced: (trace: SpareTrace) => void,
): (trace: SpareTrace) => void {
	return (trace) => {
		if (trace.outcome === "spared") beside.spareStood = true;
		traced(trace);
	};
}

/**
 * Why `said` may not go to the person: as `refusalFor` says, or, after a
 * spare stood in the run, for naming a command its sessions might not
 * outlive. pi awaits each call's `tool_call` before the next one's, so
 * a spare one call lets through stands against the calls after it.
 */
async function refusalOfSaid(
	said: Said,
	ctx: ExtensionContext,
	deps: SessionEndingDeps,
	traced: (trace: SpareTrace) => void,
	beside: Beside,
): Promise<{ refusal: Refusal; afterASpare: boolean } | undefined> {
	// Only a spare before this stands against it: one this lets through
	// already held its own words and checks to the plain list, which is
	// stricter than what is held after it.
	const stoodBefore = beside.spareStood;
	const refusal = await refusalFor(
		said,
		selfOf(ctx),
		deps,
		notingSpares(beside, traced),
		beside.texts,
	);
	if (refusal && !refusal.uncounted) return { refusal, afterASpare: false };
	const after = stoodBefore ? refusalAfterASpare(said, traced) : undefined;
	if (after) return { refusal: after, afterASpare: true };
	return refusal ? { refusal, afterASpare: false } : undefined;
}

/** How long logind, and the read of parked sessions, have to answer. */
const SPARES_PATIENCE_MS = 2000;

/**
 * How long a command past its time has to exit before it is killed, so
 * one that ignores being stopped holds a refusal up little past
 * SPARES_PATIENCE_MS.
 */
const SPARES_KILL_GRACE_MS = 250;

/** The interceptor, reading the node and the machine through `deps`. */
export function sessionEndingInterceptor(deps: SessionEndingDeps) {
	return (pi: ExtensionAPI): void => {
		declareGuards(GUARD);
		registerPromptContributor({
			id: "session-ending-rule",
			order: RULE_ORDER,
			contribute: async () => (deps.onMesh() ? SESSION_ENDING_RULE : undefined),
		});
		const beside: Beside = {
			texts: [],
			spareStood: false,
		};
		const traced = (trace: SpareTrace) => pi.appendEntry(SPARE_ENTRY, trace);
		// What is said under a call that went uncounted.
		const say = saidOnResults(pi);
		pi.on("tool_call", (event, ctx) =>
			refuseCall(event, ctx, deps, traced, beside, say),
		);
		pi.on("input", (event) => {
			forgetOnThePersonsWord(beside, event.source);
		});
		pi.on("message_end", (event) => {
			noteBeside(beside, event.message);
		});
		pi.on("agent_settled", () => {
			forgetTheRun(beside);
		});
	};
}

/**
 * The machine's nodes: the one for the realm `env` names, and any other
 * realm's the machine serves. A realm named with no runtime folder to
 * find its socket in, or one no socket's file may carry, is still on
 * the mesh, so its node reads as one that can't be; when only some
 * can't be read, what the others named is still counted.
 * logind is asked on `env`'s PATH; presences are read where every store
 * of the package keeps its state, from the process's own environment,
 * and none can be told while `nextRoot` holds a tree. Each read has
 * `patienceMs` to answer.
 */
export function nodeDeps(
	env: NodeJS.ProcessEnv = process.env,
	{
		nextRoot = "/run/nextroot",
		patienceMs = SPARES_PATIENCE_MS,
	}: { nextRoot?: string; patienceMs?: number } = {},
): SessionEndingDeps {
	return {
		onMesh: () => realmNamed(env),
		sessions: () =>
			everyRealmsSessions(nodeSockets(env), async (socket) => {
				const sessions = await nodeSessionsAt(socket);
				const named = (sessions ?? []).flatMap((one) => one.machine ?? []);
				await rememberMachines(rememberedMachinesFile(env), named);
				return sessions;
			}),
		machines: async () => {
			const each = await Promise.all(
				nodeSockets(env).map((socket) => machineNamesAt(socket)),
			);
			const read = each.flatMap((names) => names ?? []);
			return rememberMachines(rememberedMachinesFile(env), read);
		},
		here: () => thisMachine(),
		spares: async () => {
			const exec = spawnExec({
				timeoutMs: patienceMs,
				killGraceMs: SPARES_KILL_GRACE_MS,
				...(env.PATH ? { env: { PATH: env.PATH } } : {}),
			});
			const [lingers, parked] = await Promise.all([
				lingersHere(exec),
				withinPatience(
					() => parkedHere(undefined, undefined, nextRoot),
					patienceMs,
				).then(
					(sessions) => ({ sessions }),
					(error: unknown) => ({
						sessions: new Set<string>(),
						unread: error instanceof Error ? error.message : String(error),
					}),
				),
			]);
			return "unread" in parked
				? { lingers, parked: parked.sessions, unread: parked.unread }
				: { lingers, parked: parked.sessions };
		},
	};
}

/**
 * Whether a log-out here leaves this user's services running; not
 * where the user can't be told, so the parked sessions are still read.
 */
async function lingersHere(exec: Exec): Promise<boolean> {
	let uid: number;
	try {
		uid = userInfo().uid;
	} catch {
		// No user entry for this process: nothing says what lingers.
		return false;
	}
	return logOutSpares(exec, String(uid));
}

/**
 * The sessions every socket's node holds: the session's own realm's
 * first, then each other realm's, of which one whose socket nothing
 * serves any more, as a node that ended leaves behind, holds none.
 * Where one can't say, what the others named is given as a part read,
 * so a session one node says is live still counts, or nothing when
 * they named none. Each socket is read with `read`, and a second
 * time before it counts as one that can't say: a node that is busy
 * for a moment is no reason to leave a machine's sessions uncounted.
 */
async function everyRealmsSessions(
	sockets: readonly string[],
	read: (socket: string) => Promise<NodeSession[] | undefined>,
): Promise<NodeSession[] | PartRead | undefined> {
	const [own, ...others] = sockets;
	if (own === undefined) return undefined;
	const twice = async (socket: string) =>
		(await read(socket)) ?? (await read(socket));
	const each = await Promise.all([
		twice(own),
		...others.map(async (socket) => {
			const sessions = await twice(socket);
			if (sessions !== undefined) return sessions;
			return (await nodeServes(socket)) ? undefined : [];
		}),
	]);
	const named = each.flatMap((sessions) => sessions ?? []);
	if (!each.includes(undefined)) return named;
	return named.length === 0 ? undefined : { partly: named };
}

export default sessionEndingInterceptor(nodeDeps());

async function refuseCall(
	call: {
		readonly toolName: string;
		readonly toolCallId: string;
		readonly input: unknown;
	},
	ctx: ExtensionContext,
	deps: SessionEndingDeps,
	traced: (trace: SpareTrace) => void,
	beside: Beside,
	say: SayOnResult,
) {
	const read = readerOf(call.toolName);
	if (!read) return undefined;
	const refused = await refusalOfSaid(
		read(call.input),
		ctx,
		deps,
		traced,
		beside,
	);
	if (!refused) return undefined;
	if (refused.refusal.uncounted) {
		const body = refused.refusal.reason;
		reportGuard({ guard: GUARD.name, kind: "said", title: UNCOUNTED, body });
		// Off, the guard tells the person alone and the session nothing.
		if (guardMode(GUARD.name) !== "off") say(call.toolCallId, body);
		return undefined;
	}
	return refusalUnder(
		GUARD.name,
		{ block: true, reason: refused.refusal.reason },
		refused.afterASpare
			? "A command named after an ask to end sessions went through"
			: "An ask to end a machine's sessions",
		JSON.stringify(call.input),
		refused.refusal.key,
	);
}

/**
 * Adds what an assistant's reply says, refused or not, to what later
 * calls are read beside: its text, what each call it makes says, and
 * each check one runs that does more than read the system, since pi
 * ends the message before its calls run, in whatever order.
 */
function noteBeside(beside: Beside, message: { role: string }): void {
	if (message.role !== "assistant" || !("content" in message)) return;
	const blocks: unknown[] = Array.isArray(message.content)
		? message.content
		: [];
	const calls = blocks.flatMap((block) => {
		if (!isRecord(block) || block.type !== "toolCall") return [];
		const read =
			typeof block.name === "string" ? readerOf(block.name) : undefined;
		return read ? [read(block.arguments)] : [];
	});
	beside.texts = [
		...beside.texts,
		...[saidInReply(message.content), ...calls].flatMap((said) => [
			...said.prose,
			...said.labels,
			...checksNamedIn(said.commands ?? []).map(asShown),
		]),
	];
}

/** The asker's own session, which its ask doesn't end for anyone else. */
function selfOf(ctx: ExtensionContext): string | undefined {
	try {
		return ctx.sessionManager.getSessionId();
	} catch {
		// A context without a session (a stand-in, or one torn down)
		// names none, so no session is taken for the asker's.
		return undefined;
	}
}

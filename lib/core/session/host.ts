/** The contract a multi-session host installs before loading extensions. */
import type { TickedOwner } from "../../internal/process-ticks.ts";
import type { FenceKind } from "../../mesh/presence.ts";

/** An open conversation's standing in its host. */
export type HostedState = "busy" | "idle" | "parked";

/** A session's mutable environment, not the host process's environment. */
export interface SessionEnvironment {
	get(name: string): string | undefined;
	set(name: string, value: string): void;
	delete(name: string): void;
	snapshot(): NodeJS.ProcessEnv;
	/**
	 * The names it holds, without copying it, where it can say them
	 * cheaply. A host's process.env lists through this on every child
	 * started with no env of its own.
	 */
	names?(): readonly string[];
}

/** Hints consumed once when a conversation starts, not on reload. */
export interface LaunchHints {
	questId?: string;
	orchestrate?: boolean;
	/** Hosted words are literal; plain pi uses firstWordsToken to read its file. */
	firstWords?: string;
	firstWordsToken?: string;
	/** What a sprout seeded this session with, as the node wrote it, unread. */
	sprout?: string;
}

/** What a conversation asks of its host when its extensions should load again. */
export interface HostReloadRequest {
	/** Why, in the asker's words. */
	readonly reason: string;
	/**
	 * A tree to load in place of what runs. A host refuses one, since its
	 * extensions load into a process every conversation shares.
	 */
	readonly onto?: string;
	/**
	 * Whether a move waiting for the conversation holds this reload off,
	 * as it does the install follower's own, which asks again once the
	 * move lets go. A host refuses one once the conversation is idle if a
	 * move waits then, since the reload would stop the move unwritten.
	 */
	readonly yieldsToMove?: boolean;
}

/** The host supplies one of these before any extension is loaded. */
export interface Host {
	readonly kind: "pi-durable";
	readonly key: string;
	readonly owner: TickedOwner;
	holds(sessionId: string): HostedState | undefined;
	env(sessionId: string): SessionEnvironment;
	/** Returns and consumes the launch hints for this session. */
	hints(sessionId: string): LaunchHints;
	close(sessionId: string, why: string): void | Promise<void>;
	stamp(sessionId: string, how: StampedEnding): void | Promise<void>;
	/**
	 * Reload one conversation's extensions, keeping its ownership, slots
	 * and environment, and leaving every other conversation running. A
	 * host whose runner can't reload a conversation leaves it out.
	 */
	reload?(sessionId: string, request: HostReloadRequest): Promise<void>;
	/**
	 * Park one idle conversation, as plain pi's park ends its process: its
	 * session, extensions and screen go, while the host keeps it held, its
	 * viewers connected, and wakes it in place when its wake file is
	 * written (MYCELIUM_WAKE in its environment), a viewer types or one
	 * attaches. Asked by the conversation itself once its park rule holds;
	 * the park happens after the asking call returns, and one that never
	 * stopped the conversation is said with PARK_REFUSED_EVENT. A host
	 * that can't park a conversation leaves it out.
	 */
	park?(sessionId: string): void;
	/**
	 * Whether the host drains this conversation for a restart: it parks as
	 * soon as its park rule holds, idle time aside, so a host whose
	 * conversations take turns that overlap reaches a moment with none
	 * running. Asked at each look, so a drain lifted lets it wait its usual
	 * time again; one the person woke during the drain isn't drained again.
	 * A host that never drains leaves it out.
	 */
	draining?(sessionId: string): boolean;
	/**
	 * Whether this conversation rolls onto new host code: its host's own
	 * code is stale, a window viewing it or not, so it parks as soon as its
	 * park rule holds, idle time aside, and its next wake starts on current
	 * code: its wake is held here, as a drain's is, until its child ends.
	 * One a window views waits for its screen to rest (`rests`) and its
	 * person to leave it, since the window follows it onto a fresh child
	 * and loses whatever the screen showed. Asked at each look. A host
	 * that never rolls leaves it out.
	 */
	rolling?(sessionId: string): boolean;
	/**
	 * Whether this conversation's screen is at rest, as a host restart
	 * waits for: pi's editor empty and focused with nothing over it, no
	 * gate docked or waiting, nobody in their own editor. Asked at each
	 * look. A host without screens leaves it out; one that knows what its
	 * windows view but not whether they rest says a viewed one isn't.
	 */
	rests?(sessionId: string): boolean;
	/**
	 * Whether a wake of this conversation asked now would be held for its
	 * next start, rather than wake it in this host at once: a run steps off
	 * mid-way only where it does, or its host would wake it again here and
	 * it would park and wake in a loop. A host that never holds a wake
	 * leaves it out.
	 */
	wakeHeld?(sessionId: string): boolean;
	/**
	 * Whether a drain for a restart stands, not whether a wake is held: a
	 * shared host past its restart's ceiling lets wakes through while its
	 * drain stands. A child never passes one, so for a child started
	 * before hosts said `wakeHeld`, which holds every wake while it drains
	 * and none otherwise, this answers it. A host that never drains leaves
	 * it out.
	 */
	drains?(): boolean;
	/**
	 * Whether a window views this conversation now, so the person may be
	 * reading it and would pay its wake at their next key. Asked at each
	 * look. A host without screens leaves it out.
	 */
	viewed?(sessionId: string): boolean;
	/**
	 * Whether a park of this conversation carries its bash calls: the host
	 * keeps a carried call alive through the stop, and wakes the
	 * conversation once the last ends, so a call out need not keep it
	 * awake. Asked at each look. A host that keeps none leaves it out.
	 */
	carries?(sessionId: string): boolean;
	/**
	 * Told the fence one of this conversation's tools holds it to, `by`
	 * its shell, as its runner starts and before each command, or by the
	 * guard on pi's file tools, as its runner starts and at each call. The
	 * record names the loosest told since the conversation opened here, and
	 * only once its present runner's shell and file guard have both told
	 * one, since a runner without either runs those tools unfenced. False
	 * when the record could be neither written nor cleared of its fences,
	 * so the tool refuses what it would run. A host that keeps no record
	 * leaves it out.
	 */
	fenced?(sessionId: string, fence: FenceKind, by: FenceTeller): boolean;
	/**
	 * Told one of this conversation's guards shut down with its runner, as
	 * pi shuts a runner down before it reloads one, whoever asked, so the
	 * record names no fence until the next runner's shell and file guard
	 * tell one. A host that keeps no record leaves it out.
	 */
	left?(sessionId: string): void;
}

/** Which of a conversation's tools told its host a fence (Host.fenced). */
export type FenceTeller = "shell" | "files";

/** Host.stamp emits this on the conversation bus within withSession. */
export const SESSION_STAMP_EVENT = "agentic-harness:session-stamp";

/**
 * How a host ended a conversation: `signalled` for a stop the machine
 * made (a signal, or a host's stop or restart), `parked` for a park, a
 * roll's among them, and `closed` for a close for good.
 */
export type StampedEnding = "signalled" | "parked" | "closed";

/**
 * A host ending, never a runner reload or a viewer detachment. A park is
 * said as `signalled` marked `parked`, never as a `how` of its own: an
 * install moved back reloads older extensions into a conversation this
 * host still runs, and they took any `how` but `signalled` for its quit,
 * killing the bash calls its park carries with no word of it (#2500's
 * council, F127). Read as signalled, a park is what it was before.
 */
export interface SessionStamp {
	session: string;
	how: "signalled" | "closed";
	/** Its host parked it, rather than stopping it. */
	parked?: true;
}

/** The stamp a host says for a conversation it ended so. */
export function sessionStamp(
	session: string,
	how: StampedEnding,
): SessionStamp {
	return how === "parked"
		? { session, how: "signalled", parked: true }
		: { session, how };
}

/** How a stamp says its conversation ended. */
export function stampedEnding(stamp: SessionStamp): StampedEnding {
	return stamp.parked === true ? "parked" : stamp.how;
}

/** Narrow an event from the shared bus before changing a session record. */
export function isSessionStamp(value: unknown): value is SessionStamp {
	return (
		!!value &&
		typeof value === "object" &&
		"session" in value &&
		typeof value.session === "string" &&
		value.session.length > 0 &&
		"how" in value &&
		(value.how === "signalled" || value.how === "closed") &&
		(!("parked" in value) || value.parked === true)
	);
}

/**
 * A host emits this on a conversation's bus, within withSession, just
 * before it stamps the conversation `signalled` for a restart it asked
 * for itself, or for any stop where its engine can keep bash calls alive
 * (host/engine/carried-shells.ts): the next host resumes the
 * conversation, so what can outlive the stop may be carried to it, as a
 * move carries it. A separate event
 * rather than a third stamp, since a reader of stamps takes any other
 * than `signalled` for the conversation's own quit, and one that never
 * hears this stops its work as at any other stop.
 */
export const HOST_RESTARTING_EVENT = "agentic-harness:host-restarting";

/** What HOST_RESTARTING_EVENT carries. */
export interface HostRestarting {
	session: string;
}

/** Whether an event from the shared bus says a host is restarting. */
export function isHostRestarting(value: unknown): value is HostRestarting {
	return (
		!!value &&
		typeof value === "object" &&
		"session" in value &&
		typeof value.session === "string" &&
		value.session.length > 0
	);
}

/**
 * A host emits this on a conversation's bus, within withSession, when a
 * park it was asked for never stopped the conversation: its stop threw
 * before it began, so the conversation runs on as it was. The park ran
 * after the asking call returned (Host.park), so whatever said the
 * conversation parks hears it here and takes that back.
 */
export const PARK_REFUSED_EVENT = "agentic-harness:park-refused";

/** What PARK_REFUSED_EVENT carries: the conversation, and why it runs on. */
export interface ParkRefused {
	session: string;
	why: string;
}

/** Whether an event from the shared bus says a host refused a park. */
export function isParkRefused(value: unknown): value is ParkRefused {
	return (
		!!value &&
		typeof value === "object" &&
		"session" in value &&
		typeof value.session === "string" &&
		value.session.length > 0 &&
		"why" in value &&
		typeof value.why === "string"
	);
}

/**
 * The custom entry a host leaves in a conversation's log as it parks it
 * to roll onto new host code, which the next pi to start on that log
 * reads (host/engine/rolled.ts) to tell the session of its roll.
 */
export const HOST_ROLLED_ENTRY = "host:rolled";

/** The host code a conversation rolls from and onto, each a version's name. */
export interface RolledCode {
	readonly from: string;
	readonly onto: string;
}

/** What HOST_ROLLED_ENTRY holds. */
export interface HostRolled extends RolledCode {
	/** When it parked, as an ISO time. */
	readonly at: string;
	/**
	 * Whether the host wakes it on the new code with nobody sending it
	 * anything, as it does once the bash calls its park carried end; left
	 * out where it doesn't.
	 */
	readonly wakes?: true;
}

/** An entry in the host's list of currently open conversations. */
export interface HostedSession {
	readonly id: string;
	readonly state: HostedState;
	/** ISO timestamp of the last state change. */
	readonly since: string;
	/**
	 * How the agent's tools are fenced, the loosest they told the host
	 * since the conversation opened in it, a park, a release or a
	 * replacement between, so a command an earlier runner started counts
	 * too, though not yet across a host's restart: a host's
	 * process says nothing of any one session's, so a mycelium node
	 * carrying it reads this (KP0L6A, 19 November). A command the person
	 * types with `!` runs as pi runs it, outside this. It speaks for
	 * what pi's shell and file guards hold: a runner where neither loaded
	 * tells nothing, so what it started isn't counted here, and the
	 * language servers the lsp tool starts, a project's own among them,
	 * run outside any fence. Missing until its
	 * present runner's shell and file guard both say, from an older
	 * harness's record, where a later harness's word isn't known here, and
	 * wherever the record lies past a link, outside what the fence keeps
	 * read-only or under a folder another account may write, from pi's
	 * state folder down, now or when the host started, so the node refuses.
	 */
	readonly fence?: FenceKind;
}

/** Rewritten atomically by the host on every open, close and state change. */
export interface HostRegistry {
	readonly key: string;
	readonly owner: TickedOwner;
	readonly sessions: readonly HostedSession[];
}

const HOST_KEY = Symbol.for("agentic-harness.host.v1");

/** The host installed in this process, absent on plain pi. */
export function hosted(): Host | undefined {
	return (globalThis as { [HOST_KEY]?: Host })[HOST_KEY];
}

/** Install one host per process; the returned cleanup removes only that host. */
export function installHost(host: Host): () => void {
	const holder = globalThis as { [HOST_KEY]?: Host };
	if (holder[HOST_KEY] !== undefined)
		throw new Error("A session host is already installed");
	holder[HOST_KEY] = host;
	return () => {
		if (holder[HOST_KEY] === host) delete holder[HOST_KEY];
	};
}

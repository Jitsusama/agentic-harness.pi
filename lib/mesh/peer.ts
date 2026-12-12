/**
 * This session's own peer on the mesh: who it is, which groups it is
 * in, and the presence it publishes.
 *
 * A peer's addresses follow the quest it has loaded, so they are looked
 * up again whenever they might have changed, and each time its presence
 * is published afresh. It is in two kinds of group: those its work puts
 * it in (its scopes, see scope.ts), which are worked out again with its
 * work, and those it joined, which are its own to change and survive a
 * reload, because they are kept with its presence.
 *
 * Presence is published when something in it changes (its addresses,
 * its work, its groups, whether it is mid-run, what it waits on its
 * person for, what it landed), never on a clock, so a peer at rest
 * writes nothing however long it rests. Its file is written again only
 * when a refresh finds it names another process or host, which another
 * process must have written. What it landed is kept, like
 * its joined groups, across a reload and a rollover.
 *
 * What it waits on is never kept across a start, since whatever asked
 * belonged to the process that ended. What it wants word of from outside
 * (sense.ts) is kept, since the cell itself asked and its conversation
 * remembers asking: dropped at a start, it would wait on word nobody
 * watches for.
 *
 * Long because `localPeer` is one closure over the peer's state: its
 * addresses, groups, roles and the presence last published are refreshed
 * together, each read from the others, and split apart every part would
 * pass that state around. Pure readers it uses stand outside it, above.
 */

import { sameProcess } from "../core/process/process.ts";
import type { LeavingFrom } from "../internal/carry/room-takes.ts";
import type { TickedOwner } from "../internal/process-ticks.ts";
import type { Orchestration } from "../internal/quest/fields/orchestration.ts";
import type { Served } from "../internal/quest/fields/serves.ts";
import { type Doing, readDoing } from "../internal/quest/sessions/doing.ts";
import { scrubSecrets } from "../internal/secrets/secrets.ts";
import type { SaidCode } from "../internal/session/code.ts";
import { recentEvents, type SessionEvent } from "../internal/session/events.ts";
import type { SaidFooter } from "../internal/session/footer.ts";
import {
	type Landing,
	standing,
	withLanding,
	withoutLanding,
} from "../internal/session/landings.ts";
import type { SaidStrip } from "../internal/session/strip.ts";
import type { JobWait } from "../jobs/waits.ts";
import type { TerminalSessionHandle } from "../terminal/index.ts";
import {
	addressesOf,
	heldBy,
	loadedAddress,
	olderAddresses,
	olderAddressesOff,
	type QuestRecords,
	questAddress,
	sessionAddress,
	signaturesOfOthers,
	signingSince,
	yieldsTo,
} from "./address.ts";
import type { Receiver } from "./attention.ts";
import { takeHeldAtStart } from "./kept-holding.ts";
import type { LandingKeeper } from "./landing-history.ts";
import type { Look } from "./looks/looks.ts";
import type { Listener } from "./message.ts";
import type { MoveOff, Moving } from "./moving.ts";
import { hubTakesNone } from "./need-route.ts";
import { cutWhole, oneLine } from "./one-line.ts";
import {
	type FenceKind,
	joinedWithin,
	joinRefused,
	type Lineage,
	ownsWith,
	type PeerState,
	type Presence,
	type PresenceLeases,
	type Presences,
	type QuestInfo,
	questKeptHome,
	type StandsAtTop,
	workOf,
} from "./presence.ts";
import { type Code, codeToSay } from "./presence-code.ts";
import { type Footer, footerToSay } from "./presence-footer.ts";
import { looksToSay, type SaidLook } from "./presence-looks.ts";
import { personToSay } from "./presence-person.ts";
import { type QuestRead, roomsRefusedOf } from "./presence-rooms.ts";
import { type ScreenFocus, screenToSay } from "./presence-screen.ts";
import type { Share } from "./presence-shares.ts";
import { type Strip, stripToSay } from "./presence-strip.ts";
import { heldTreesOf } from "./scope.ts";
import { type Sense, sensesIn } from "./sense.ts";
import { DETAIL_CHARS, type StepDetail, stepName } from "./step.ts";
import type { Stop } from "./stop.ts";
import { ownedPrefixes, subjectsOf } from "./subjects.ts";
import { carriedUsage, type SessionUsage } from "./usage.ts";
import {
	shownFirst,
	type Want,
	type WantKind,
	wantsThePerson,
} from "./want.ts";

export interface Peer {
	readonly session: string;
	/** Stop trailing publication when this runtime shuts down. */
	dispose(): void;
	/** The addresses it answers to, the one it signs with first. */
	readonly addresses: readonly string[];
	/** The address it signs with. */
	readonly signature: string;
	/**
	 * Every group it is in, its scopes and those it joined, sorted, less
	 * any joined group set aside (`setAside`).
	 */
	readonly groups: readonly string[];
	/** The groups its work puts it in, sorted. */
	readonly scopes: readonly string[];
	/** The groups it joined itself, sorted, set aside or not. */
	readonly joined: readonly string[];
	/**
	 * The groups it joined that its scopes leave no room for, sorted: it
	 * hears none of them, but they stay its choice and are in force again
	 * once there is room (`joinedWithin`).
	 */
	readonly setAside: readonly string[];
	/** The peers it has stopped reaching it (see stop.ts). */
	readonly stops: readonly Stop[];
	/** Who messages reach, as `reaches` asks. */
	readonly listener: Listener;
	/** What it works on and owns, as attention asks. */
	readonly receiver: Receiver;
	/** Whether it is in the middle of a run. */
	readonly busy: boolean;
	/** Whether it is paused, until a resume or a talk that may lift it. */
	readonly paused: boolean;
	/** The cell whose steer holds it paused; nothing while its person does. */
	readonly pausedBy: string | undefined;
	/** The move its person asked, while it waits for the session to be free. */
	readonly moving: Moving | undefined;
	/**
	 * Whether a person has written in its session (driven.ts), or in
	 * the log it rolled over from.
	 */
	readonly driven: boolean;
	/** Whether it is its person's own window (own-window.ts). */
	readonly ownWindow: boolean;
	/** What it says of its window's focus; nothing while that is unknown. */
	readonly screen: ScreenFocus | undefined;
	/**
	 * The address of the orchestrator its quest answers to, when one is
	 * above it.
	 */
	readonly orchestratedBy: string | undefined;
	/**
	 * The address of the orchestration it heads, when its quest
	 * orchestrates and this is the session playing the role.
	 */
	readonly orchestrates: string | undefined;
	/**
	 * The address of the person's steward above its quest, while a live
	 * session other than this one answers to it: who carries what needs
	 * the person, never work questions. A steward with nobody there
	 * carries nothing, so the person's path falls back as if none were set.
	 */
	readonly stewardedBy?: string;
	/**
	 * The address of its own quest, when that quest is the person's
	 * steward: this session ends the person's path, talking with the
	 * person rather than through its orchestrator or another steward.
	 */
	readonly stewards?: string;
	/**
	 * The address of the orchestration its quest heads, whether this
	 * session plays the role or another on the quest does; a hub from use
	 * above it would be a second voice over that work.
	 */
	readonly questHeads?: string;
	/**
	 * The quest it has loaded, as its session's record names it, when it
	 * has one; its presence says the same once published.
	 */
	readonly quest?: string;
	/**
	 * Whether the quest it is on keeps its documents home, so whatever
	 * tells of what it lands says none of the session's words.
	 */
	readonly keepsHome: boolean;
	/** What it waits on its person for, standing longest (see want.ts). */
	readonly wants: Want | undefined;
	/**
	 * The live peer it left its quest's address to, since that peer
	 * already signed with it (see address.ts).
	 */
	readonly yieldedTo: Presence | undefined;
	/** What it landed within the day, newest first. */
	readonly landings: readonly Landing[];
	/** What it did within the hour, newest first (internal/session/events.ts). */
	readonly events: readonly SessionEvent[];
	/** Say it did this, keeping the newest twenty of the hour. */
	did(event: SessionEvent): void;
	/** Say it landed this, in place of any earlier landing of its ref. */
	landed(landing: Landing): void;
	/** Take back what landed as `ref`, when it did. */
	unlanded(ref: string): void;
	/** Say it waits on its person for this, in place of any of its kind. */
	want(want: Want): void;
	/** Say it no longer waits for this kind; answers whether it did. */
	settle(kind: WantKind): boolean;
	/** What it wants word of from outside, oldest first (see sense.ts). */
	readonly senses: readonly Sense[];
	/** Say it wants word of this, in place of any sense of its id. */
	sense(sense: Sense): void;
	/** Say it no longer wants word of this; answers whether it did. */
	unsense(id: string): boolean;
	/**
	 * Look its addresses and work up again, and publish any change; from
	 * `everyone`, when a clock has just listed every peer off the thread,
	 * and otherwise from a listing of its own.
	 */
	refresh(everyone?: readonly Presence[]): void;
	/**
	 * The node says a session on another machine answers to `address`:
	 * sign as this session from now on, rather than with that address,
	 * for as long as this peer lasts: a start or reload makes another
	 * (heldElsewhereIn, address.ts). True only when it answered to
	 * `address` and now doesn't; an address it doesn't answer to is
	 * left alone, so a later quest of that name is judged afresh.
	 */
	heldElsewhere(address: string): boolean;
	/**
	 * A node this peer can't see refused words signed `address`, while
	 * nothing this machine shows holds it but this session: sign as this
	 * session from now on and go on answering to `address`, so a line
	 * put to it still arrives, for as long as this peer lasts. One stale
	 * node's word then costs a session its signature, not its name: on
	 * 5 December a room started with an old store told eight live seats
	 * their names were another's, and each gave its name up whole. True
	 * only when it signed with `address`, its loaded quest's or an older
	 * quest's, and now doesn't. A line signed `address` after that is
	 * another's, and is heard (`Listener.unsigned`).
	 */
	signAsItself(address: string): boolean;
	/**
	 * Answer again to an address given up with `heldElsewhere`, to offer
	 * it to the node once more. True only when it had been given up.
	 */
	answerAgain(address: string): boolean;
	/** Say whether it is in the middle of a run. */
	setBusy(busy: boolean): void;
	/** Say whether it is paused, and by which cell's steer where not its person's. */
	setPaused(paused: boolean, by?: string): void;
	/**
	 * Say the move it waits to make and what holds it, or that none waits;
	 * a move asked passes over why the last was called off.
	 */
	setMoving(moving: Moving | undefined): void;
	/** Say the move waiting is off rather than made, and why. */
	callOffMove(off: MoveOff): void;
	/** Say a person has written in its session; it stays said. */
	setDriven(): void;
	/** Say whether it is its person's own window, where that changed. */
	setOwnWindow(own: boolean): void;
	/**
	 * Say it is parking: ending idle to hold no memory until it is woken
	 * (parked.ts). It says so to the end, and its next start, a new peer,
	 * does not carry it. `wake` is the file its holder wakes it on, said
	 * in its presence so a node steering it can wake it with no live
	 * session on the machine.
	 */
	park(wake?: string): void;
	/** Say a park that failed part-way is taken back: it is up after all. */
	unpark(): void;
	/**
	 * Say its session has ended for good, as its last word, so the
	 * presence it leaves reads apart from a crashed session's. A parked
	 * peer says nothing more: it is still there to wake.
	 */
	end(): void;
	/**
	 * Say the step a run is on: the tool it is running, and what the call
	 * is about (see step.ts). Said at most once every STEP_MS, since the
	 * desktop watches presence and a run starts a tool every few seconds;
	 * the newest step said inside that window is said when it ends.
	 */
	setStep(tool: string, detail?: string): void;
	/** Say the run is thinking between tools, under the same clock. */
	setThinking(): void;
	/** What its model calls took, carried in from its last presence today. */
	readonly usage: SessionUsage | undefined;
	/** Keep this usage, said with the next presence written (usage.ts). */
	setUsage(usage: SessionUsage): void;
	/**
	 * Say the jobs it has running, as its running note names them, at
	 * once; none says it waits on nothing (see Presence's `waits`).
	 */
	setWaits(waits: readonly JobWait[]): void;
	/**
	 * Say its strip as it stands, at once; one with no line says none
	 * (see Presence's `strip`).
	 */
	setStrip(strip: SaidStrip): void;
	/**
	 * Say its footer as it stands, at once (see Presence's `footer`).
	 */
	setFooter(footer: SaidFooter): void;
	/**
	 * Say what the person said in it of themselves, at once: that they
	 * left or are back, since when. One out of shape leaves what stood
	 * (see Presence's `person`).
	 */
	setPerson(word: unknown): void;
	/**
	 * Say the looks it holds, as their folder keeps them, at once: those
	 * still standing are said and the rest left out, and none says it
	 * has none (see Presence's `looks`).
	 */
	setLooks(looks: readonly Look[]): void;
	/**
	 * Say what code it runs and whether it follows its install, at once,
	 * in place of what it said before (see Presence's `code`).
	 */
	setCode(code: SaidCode): void;
	/**
	 * Say whether the window showing it has its person's focus, as of
	 * `at`, a time in milliseconds. Told the same again, it keeps the time
	 * focus last changed; told a time that is none, it keeps what it said
	 * (see Presence's `screen`).
	 */
	setScreen(focused: boolean, at: number): void;
	/**
	 * Say of its window exactly `said`, its time as it was, or nothing:
	 * what it said before a park that was taken back, or nothing once
	 * what it last said may be of another window than the one showing it.
	 */
	sayScreen(said: ScreenFocus | undefined): void;
	/**
	 * Join a canonical group; answers whether it was new and is in force.
	 * One it may not join (`joinRefused`) is not joined, and answers false
	 * too, as does one the refresh after it must set aside at once.
	 */
	join(group: string): boolean;
	/**
	 * Leave a canonical group it joined; answers whether it had. A scope
	 * is not left this way: it follows the work.
	 */
	leave(group: string): boolean;
	/** Stop a peer reaching this one; answers whether it was new. */
	stop(stop: Stop): boolean;
	/** Lift the stop on an address; answers whether there was one. */
	lift(address: string): Stop | undefined;
}

/** Where a peer finds what it needs to know about itself. */
export interface Surroundings {
	readonly session: string;
	readonly cwd: string;
	readonly records: QuestRecords;
	readonly presences: Presences;
	/**
	 * The machine it would leave for a room, whose folders say which of
	 * its trees a room takes (presence-rooms.ts); this machine's home and
	 * the work broker's trees when not given.
	 */
	readonly leaving?: LeavingFrom;
	/** The process holding this session, when the machine would say. */
	readonly owner?: TickedOwner;
	readonly hosted?: Presence["hosted"];
	/**
	 * The session this one carries on from, when pi rolled its log over
	 * into a fresh one: the same peer under a new session id.
	 */
	readonly previous?: string;
	/**
	 * The sessions last counted still there (see liveness.ts), or nothing
	 * before any count, when every presence is taken as there.
	 */
	readonly live?: () => ReadonlySet<string> | undefined;
	/**
	 * The window title pi gives this session now, read at each publish so
	 * a rename reaches presence with the next thing the peer says.
	 */
	readonly title?: () => string | undefined;
	/** The terminal window this session runs in, when a driver names one. */
	readonly terminal?: TerminalSessionHandle;
	/** The clock, in milliseconds; the system's unless a test sets one. */
	readonly now?: () => number;
	/**
	 * Where what it lands is kept past its presence, told whose each one
	 * is (see landing-history.ts).
	 */
	readonly history?: LandingKeeper;
	/** How its commands are fenced, when the harness says. */
	readonly fence?: FenceKind;
	/** The failed-carry steps its harness believes, when it says. */
	readonly carryFailedSteps?: readonly string[];
	/** What its harness leases, when it says (see Presence's `leases`). */
	readonly leases?: PresenceLeases;
	/**
	 * The owner lines in Joel's config, `prefix=ADDRESS` each, read at
	 * each refresh so a switch that rewrites them is said with the next
	 * (see subjects.ts). Left out, it owns no subjects by them.
	 */
	readonly owners?: () => readonly string[];
	/**
	 * The areas a quest's landings led, read at each refresh for the
	 * quest it has loaded and said after its README's subjects (see
	 * led-areas.ts). Left out, it says none.
	 */
	readonly ledAreas?: (quest: string) => readonly string[];
	/**
	 * Told the joined groups a refresh newly sets aside (`setAside`), as a
	 * scope gained at a refresh no join is asked about, so the session
	 * knows it no longer hears them, at its first refresh too for a scope
	 * gained while it was down. Not told of those its last presence held
	 * aside, which it was told of then, nor of a group its own join sets
	 * aside at once, which mesh_join says. One that throws is told again
	 * at the next refresh.
	 */
	readonly onSetAside?: (groups: readonly string[]) => void;
	/**
	 * The senses its log kept on another machine, which it was carried
	 * from (senses-kept.ts): they stand in place of any its presence here
	 * last held, which is older than its time there.
	 */
	readonly carriedSenses?: readonly Sense[];
	/**
	 * Told the senses it holds each time one is said or lowered, so its
	 * log keeps them for a machine it is carried to. One that throws
	 * costs only the keeping.
	 */
	readonly onSenses?: (senses: readonly Sense[]) => void;
}

/** How long a step said stands before a newer one is said. */
export const STEP_MS = 30_000;

/**
 * What a peer is doing, as the desktop shows it: paused by its person
 * (over all else, since nothing runs until they resume it), busy
 * (mid-run, since when and on what step), waiting on its person while
 * idle, or listening.
 */
export function stateOf(
	busy: boolean,
	waiting: boolean,
	paused = false,
	parked = false,
): PeerState {
	if (parked) return "parked";
	if (paused) return "paused";
	if (busy) return "busy";
	return waiting ? "waiting" : "listening";
}

/** A step as a run says it, and when it began. */
interface Step {
	readonly kind: "tool" | "thinking";
	readonly name: string;
	readonly detail: string;
	readonly began: number;
}

/** Whether two steps are the same, whenever each began. */
function sameStep(one: Step, other: Step): boolean {
	return (
		one.kind === other.kind &&
		one.name === other.name &&
		one.detail === other.detail
	);
}

/** A list under `name` as a presence says it: left out when empty. */
function listed<Name extends string, Item>(
	name: Name,
	items: readonly Item[],
): Partial<Record<Name, readonly Item[]>> {
	return items.length > 0
		? ({ [name]: items } as Record<Name, readonly Item[]>)
		: {};
}

/**
 * The step presence says in full: waiting, while the person's want
 * stands mid-run, since a gate is holding the run; else the step said.
 */
function stepDetailOf(
	busy: boolean,
	step: Step | undefined,
	want: Want | undefined,
): { stepDetail?: StepDetail } {
	if (!busy) return {};
	if (want) {
		return {
			stepDetail: {
				kind: "waiting",
				name: want.kind,
				detail: want.said,
				since: want.since,
			},
		};
	}
	if (!step) return {};
	return {
		stepDetail: {
			kind: step.kind,
			name: step.name,
			detail: step.detail,
			since: new Date(step.began).toISOString(),
		},
	};
}

/**
 * A presence's doing field, read from what the quest workflow last
 * said for this session, when it said anything.
 */
function doingOf(
	folder: string | undefined,
	session: string,
): { doing?: Doing } {
	const doing = folder ? readDoing(folder, session) : undefined;
	return doing ? { doing } : {};
}

/** The most jobs a presence says its session waits on. */
const MOST_WAITS = 12;

/**
 * The jobs a session waits on as its presence says them, which every
 * peer and node reads: the first MOST_WAITS, each label with its
 * credentials put out of sight, on one line and no longer than a
 * step's detail, since a shell job's label is its command as typed.
 */
function waitsToSay(waits: readonly JobWait[]): readonly JobWait[] {
	return waits.slice(0, MOST_WAITS).map((wait) => ({
		...wait,
		label: cutWhole(oneLine(scrubSecrets(wait.label).text), DETAIL_CHARS),
	}));
}

/** A presence's title field, when there is a title to say. */
function titled(title: string | undefined): { title?: string } {
	return title ? { title } : {};
}

/**
 * What a peer says of the orchestrations it is in: the orchestrator its
 * quest answers to, and the one it heads, which only the session signing
 * with the orchestrating quest's address does. That is the session that
 * had the quest first, since a later one leaves the address to it (see
 * address.ts), so two sessions on one orchestrating quest never both
 * play the role. And the person's steward above it, apart from both.
 */
export function orchestrationRoles(
	orchestration: Orchestration,
	signature: string | undefined,
): Roles {
	const heads = orchestration.heads
		? questAddress(orchestration.heads)
		: undefined;
	return {
		...(orchestration.by
			? { orchestratedBy: questAddress(orchestration.by) }
			: {}),
		...(heads && heads === signature ? { orchestrates: heads } : {}),
		...(orchestration.steward
			? { stewardedBy: questAddress(orchestration.steward) }
			: {}),
	};
}

/**
 * The roles, with the steward kept only while a live session other than
 * this one signs with its address, as yieldsTo reads a signature. Read
 * from the quests alone, a steward whose window closed would keep every
 * quest below it off the person's launcher, and sends to it would reach
 * nobody; counting any session that answers to the address would keep
 * one that only ran the steward's quest earlier, which carries nothing.
 * The signature is each peer's own word, trusted here as yieldsTo trusts
 * it: a session of the person's that wrongly signs as the steward keeps
 * questions off his launcher until it stops.
 */
export function withLiveSteward(
	roles: Roles,
	live: readonly Presence[],
	session: string,
): Roles {
	const steward = roles.stewardedBy;
	if (steward === undefined) return roles;
	const there = live.some(
		(one) => one.session !== session && heldBy(one) === steward,
	);
	if (there) return roles;
	const { stewardedBy: _absent, ...rest } = roles;
	return rest;
}

/** What a peer's presence says of the orchestrations it is in. */
export type Roles = {
	readonly orchestratedBy?: string;
	readonly orchestrates?: string;
	readonly stewardedBy?: string;
};

/**
 * Whether a presence names the process and host this peer runs in: the
 * same owner pid, and the same host and conversation or none.
 */
function heldAsSaid(
	presence: Presence,
	at: Pick<Surroundings, "owner" | "hosted">,
): boolean {
	return (
		presence.owner?.pid === at.owner?.pid &&
		presence.hosted?.host === at.hosted?.host &&
		presence.hosted?.conversation === at.hosted?.conversation
	);
}

/** This session's peer, with the groups it last joined. */
export function localPeer(at: Surroundings): Peer {
	// A peer carried on from an earlier session is the same peer: it takes
	// that session's presence as its own, and the presence is forgotten,
	// so nobody signs with its addresses and this peer keeps them.
	const carried =
		at.previous !== undefined && at.previous !== at.session
			? at.presences.of(at.previous)
			: undefined;
	if (carried) at.presences.forget(carried.session);
	const before = at.presences.of(at.session) ?? carried;
	let joined = [...(before?.joined ?? before?.groups ?? [])].sort();
	let stops: Stop[] = [...(before?.stops ?? [])];
	const now = at.now ?? Date.now;
	let landings: Landing[] = standing(before?.landings ?? [], now());
	let events: SessionEvent[] = recentEvents(before?.events ?? [], now());
	// The trees it holds, read again at each publish (scope.ts), those it
	// said before standing until the process has read the records.
	const held = heldTreesOf(at.session, at.records.trees, before?.trees);
	// Why no room would take it for one of those trees, read as they are,
	// or for one of its quest's, as each refresh last read the quest.
	let questRead: QuestRead | undefined;
	const refused = roomsRefusedOf(
		at.session,
		at.records.trees,
		before?.refusesRooms,
		at.leaving,
		now,
		() => questRead,
	);
	// A pause outlasts a reload, as its person left it, and a park: a
	// paused session is idle, so it parks, and the wake after it is no
	// resume. Until 6 December a park lost the pause, since a parked
	// presence says `parked` for its state.
	let paused =
		before?.state === "paused" ||
		(before?.state === "parked" && before.paused === true);
	let pausedBy = paused ? before?.pausedBy : undefined;
	// A move outlasts a reload, in the same process; the conversation that
	// takes the moved file up runs in another, and must not move again.
	let moving =
		before?.moving !== undefined &&
		before.owner !== undefined &&
		before.owner.pid === at.owner?.pid
			? before.moving
			: undefined;
	// Why its last move was called off, kept as its move would be.
	let moveOff =
		before?.moveOff !== undefined &&
		before.owner !== undefined &&
		before.owner.pid === at.owner?.pid
			? before.moveOff
			: undefined;
	// What it said of its window stands through a reload, which leaves
	// its process and so its window as they were. A park ends the process
	// or the screen, and what wakes is shown wherever it is opened next.
	// A process killed leaves its presence as it stood, and a later one
	// given its pid is told apart by when it started.
	let screen =
		before?.screen !== undefined &&
		before.state !== "parked" &&
		before.owner !== undefined &&
		at.owner !== undefined &&
		before.owner.pid === at.owner.pid &&
		sameProcess(before.owner.startedAt, at.owner.startedAt)
			? before.screen
			: undefined;
	// Words a person wrote stay in its log, whichever process holds it,
	// and a log rolled over into a fresh one is the same conversation,
	// which holds none of them: so it is read from the presence it
	// carries on from too, and passes to no other session.
	let driven = before?.driven === true;
	// What the person said in it of themselves is a dated state, which
	// stands through a start until they say otherwise in it.
	let person = at.presences.of(at.session)?.person;
	// Judged anew by each start, from its window and its log.
	let ownWindow = false;
	let parked = false;
	// When its session ended for good, once it has.
	let ended: string | undefined;
	// The file its holder wakes it on, while it's parked.
	let wakeFile: string | undefined;
	let scopes: string[] = [];
	let addresses: string[] = [];
	// The addresses the node said a session elsewhere answers to, which
	// this peer can't see: a room hears only the machines it links to.
	const heldAway = new Set<string>();
	// The addresses it answers to and no longer signs with, a node it
	// can't see having refused words signed so, each with when it stopped.
	const signedAway = new Map<string, string>();
	// Since when it signs with its quest's address, which a restart keeps,
	// so a holder reloaded, parked, restarted in place or rolled over still
	// holds it longer than one that took it meanwhile (address.ts); a
	// hosted one's presence goes, so its process keeps it (kept-holding.ts).
	let signsSince = takeHeldAtStart(before, at, now());
	// Found once a start: reading every README on each refresh would
	// cost a few hundred file reads per message.
	const remembered = [
		...(carried?.addresses ?? []),
		// Its own last presence, which a reload or a rolled-over log may
		// no longer find through the quests or the carried presence.
		...(before?.addresses ?? []),
	];
	// A peer that answered before answers to that at once, and reads the
	// READMEs off the thread: on 26 November the reading on the thread
	// held one start for 12.7 s. One new to the mesh still waits for them.
	const readOff = remembered.length > 0;
	let older = [
		...new Set([
			...(readOff ? [] : olderAddresses(at.session, at.records)),
			...remembered,
		]),
	];
	// A cell never split from itself, as the asking cell's own session
	// would say once it loaded the quest it sprouted. In any letters.
	const isOwn = (from: string, mine: readonly string[]): boolean =>
		mine.some((one) => one.toUpperCase() === from.toUpperCase());
	// The quests are read afresh, since the quest it asked under may have
	// listed it after it began, or be signed for by another peer now, and
	// it was still this cell's. Read once per loaded quest and split, not
	// on each refresh: a quest loaded later is a new pair, so it's read.
	// A peer that reads its older addresses off the thread reads these
	// off it too, since every sprouted quest names a split: it says the
	// split meanwhile, and takes it back if the reading finds it its own.
	// The first to ask starts a reading and the other joins it, rather
	// than sweep the store twice at once; a disposed peer reads no more.
	// A joined reading may have passed a quest listed since it began, so
	// a split it doesn't find is judged again at the next refresh.
	let reading: Promise<string[]> | undefined;
	const readOlderOff = (): { found: Promise<string[]>; joined: boolean } => {
		if (reading) return { found: reading, joined: true };
		reading = olderAddressesOff(at.session, at.records, () => disposed).finally(
			() => {
				reading = undefined;
			},
		);
		return { found: reading, joined: false };
	};
	let splitJudged: { key: string; itself: boolean } | undefined;
	const splitFromItself = (from: string, loaded?: string): boolean => {
		if (isOwn(from, [...addresses, ...older, sessionAddress(at.session)])) {
			return true;
		}
		const key = `${loaded ?? ""}\u0000${from.toUpperCase()}`;
		if (splitJudged?.key === key) return splitJudged.itself;
		if (!readOff) {
			splitJudged = {
				key,
				itself: isOwn(from, olderAddresses(at.session, at.records)),
			};
			return splitJudged.itself;
		}
		const judging = { key, itself: false };
		splitJudged = judging;
		const { found: answer, joined } = readOlderOff();
		answer
			.then((found) => {
				if (disposed || splitJudged !== judging) return;
				if (!isOwn(from, found)) {
					if (joined) splitJudged = undefined;
					return;
				}
				judging.itself = true;
				refresh();
			})
			.catch(() => {
				// A refresh that threw has the judgement already made, so the
				// peer's next refresh, at its next message or publish, says it.
			});
		return judging.itself;
	};
	let receiver: Receiver = { addresses, worksOn: "", owns: [] };
	let roles: Roles = {};
	// Kept beside the roles rather than in them, since the roles are said
	// in the presence and this is for the peer's own sends.
	let questHeads: string | undefined;
	// Kept beside the roles too: whether its own quest is the person's
	// steward, which ends the person's path here.
	let stewards: string | undefined;
	let quest: string | undefined;
	let questInfo: QuestInfo | undefined;
	let standsAtTop: StandsAtTop | undefined;
	let home = false;
	// What a quest kept home leaves behind it. The session's own words
	// name what it works on: its strip, what it landed and did, what it
	// asks its person, the step it is on. So while it is on such a quest,
	// and for whatever it said until it put the quest down, the row says
	// none of them, nor a window title it had then.
	let keptUntil: number | undefined;
	let keptQuest: string | undefined;
	const keptTitles = new Set<string>();
	const keep = () => {
		if (!home) return;
		keptUntil = now();
		keptQuest = quest ?? keptQuest;
		const title = at.title?.();
		if (title) keptTitles.add(title);
	};
	/** Whether something said at `when` was said on a quest kept home. */
	const kept = (when: string): boolean =>
		home || (keptUntil !== undefined && !(Date.parse(when) > keptUntil));
	/**
	 * A want as the row says it: that it stands, and no word of what.
	 * The whole of what it asked and the choices it offered are its words
	 * too, so the person answers one kept home in the session's window.
	 */
	const asked = (want: Want): Want => {
		if (!kept(want.since)) return want;
		const { asked: _whole, ask: _choices, ...standing } = want;
		return {
			...standing,
			said: `kept home with ${keptQuest ?? "its quest"}`,
		};
	};
	/** Whether the step it is on was said on a quest kept home. */
	const keptStep = (): boolean =>
		home ||
		(keptUntil !== undefined && step !== undefined && !(step.at > keptUntil));
	let subjects: readonly string[] = [];
	let serves: readonly Served[] = [];
	let lineage: Lineage | undefined;
	let shares: readonly Share[] = [];
	let repo: string | undefined;
	let workspace: string | undefined;
	let busy = false;
	// When the run in progress began, and the step it was last said on.
	let since: string | undefined;
	// When this peer was made, or its session last began or ended a
	// run: nothing else stamps it (Presence.changed).
	let changed: string | undefined;
	let step: (Step & { at: number }) | undefined;
	// The newest step said inside the window, said when the window ends,
	// so a long tool started just after a short one is not hidden by it.
	let pending: Step | undefined;
	let trailing: ReturnType<typeof setTimeout> | undefined;
	const dropPending = () => {
		if (trailing) clearTimeout(trailing);
		trailing = undefined;
		pending = undefined;
	};
	const sayStep = (next: Step) => {
		step = { ...next, at: now() };
		publish();
	};
	const offerStep = (next: Step) => {
		if (!busy) return;
		if (step && sameStep(step, next)) {
			pending = undefined;
			return;
		}
		const wait = step ? STEP_MS - (now() - step.at) : 0;
		if (wait <= 0) {
			dropPending();
			sayStep(next);
			return;
		}
		pending = next;
		if (trailing) return;
		trailing = setTimeout(() => {
			const later = pending;
			trailing = undefined;
			pending = undefined;
			if (busy && later && !(step && sameStep(step, later))) sayStep(later);
		}, wait);
		trailing.unref?.();
	};
	// Every want standing, the person's or not; presence says which.
	const wanting = new Map<WantKind, Want>();
	const forPerson = (want: Want) => wantsThePerson(want.kind);
	const personal = () => [...wanting.values()].filter(forPerson);
	// What it wants word of from outside, as its last presence said it,
	// or as its log kept it on the machine it was carried from.
	const senses = new Map<string, Sense>(
		(at.carriedSenses ?? sensesIn(before?.wanting)).map((one) => [one.id, one]),
	);
	const sensesChanged = () => {
		try {
			at.onSenses?.([...senses.values()]);
		} catch {
			// Only the keeping is lost: the presence still says them.
		}
	};
	let usage = carriedUsage(before?.usage, new Date(now()));
	// Never carried from its last presence: its job host says them again
	// at each start, and a start asks it (lib/jobs/waits.ts).
	let waits: readonly JobWait[] = [];
	// Never carried either: whoever keeps the strip says it again as the
	// session starts (lib/internal/session/strip.ts).
	let strip: Strip | undefined;
	// Never carried either: whoever draws the footer says it again as
	// the session starts (lib/internal/session/footer.ts).
	let footer: Footer | undefined;
	// Never carried either: whoever keeps the looks says them again as
	// the session starts and on each tick of their clock.
	let looks: readonly SaidLook[] | undefined;
	// Never carried either: the code that loads says what it is as the
	// session starts (lib/internal/session/code.ts).
	let code: Code | undefined;
	// The joined groups in force: its scopes go first, as its work puts
	// it there, and those past the room are set aside, still its choice.
	const inForce = () => joinedWithin(scopes, joined);
	const groups = () => [...new Set([...scopes, ...inForce()])].sort();
	// What was last published, less its time, so an unchanged presence is
	// not written again.
	let published: string | undefined;
	let disposed = false;
	const publish = () => {
		if (disposed) return;
		keep();
		changed ??= new Date(now()).toISOString();
		const waited = shownFirst(personal());
		const doing = doingOf(at.records.doing, at.session);
		const title = at.title?.();
		const lines = Object.fromEntries(
			Object.entries(strip ?? {}).filter(([, line]) => !kept(line.at)),
		);
		const said: Omit<Presence, "at"> = {
			session: at.session,
			addresses,
			groups: groups(),
			joined,
			...(stops.length > 0 ? { stops } : {}),
			worksOn: receiver.worksOn,
			owns: receiver.owns,
			...(quest ? { quest } : {}),
			busy,
			state: stateOf(busy, personal().length > 0, paused, parked),
			...(paused && parked ? { paused: true as const } : {}),
			...(paused && pausedBy !== undefined ? { pausedBy } : {}),
			...(parked && wakeFile ? { wake: wakeFile } : {}),
			...(ended ? { ended } : {}),
			...(busy && since ? { since } : {}),
			changed,
			...(busy && step ? { step: stepName(step) } : {}),
			// The step in full is the call's own words, as a ticked item's.
			...(keptStep() ? {} : stepDetailOf(busy, step, waited && asked(waited))),
			...(waited ? { wants: asked(waited) } : {}),
			// Its senses go after its wants, as the node reads them: each as
			// it was said, with no word of the person, whom none waits on.
			...(wanting.size + senses.size > 0
				? {
						wanting: [
							...[...wanting.values()]
								.sort(
									(one, other) =>
										Date.parse(one.since) - Date.parse(other.since),
								)
								.map((want) => ({
									...asked(want),
									forPerson: forPerson(want),
								})),
							...senses.values(),
						],
					}
				: {}),
			...(usage ? { usage } : {}),
			// An ended session runs nothing, whatever its job host last said.
			...(waits.length > 0 && !ended ? { waits } : {}),
			...(Object.keys(lines).length > 0 ? { strip: lines } : {}),
			// An ended session draws no line, and a parked one's pi has
			// gone until it is woken, so none is said for either: what
			// one held from before would read as how it stands now.
			...(footer && !ended && !parked ? { footer } : {}),
			// Said by an ended session too: it is the person's word, not
			// the session's state.
			...(person ? { person } : {}),
			// A look's words are its quest's, so one kept home says none; an
			// ended session holds none, since whoever carries its quest on
			// says them and the rest resolve.
			...listed(
				"looks",
				ended ? [] : (looks ?? []).filter((look) => !kept(look.at)),
			),
			// An ended session runs nothing, whatever it last said.
			...(code && !ended ? { code } : {}),
			...listed(
				"landings",
				landings.filter((landing) => !kept(landing.at)),
			),
			...listed(
				"events",
				events.filter((event) => !kept(event.at)),
			),
			...held(),
			...refused(),
			...(at.owner ? { owner: at.owner } : {}),
			...(at.hosted ? { hosted: at.hosted } : {}),
			// A quest kept home names its session, so its window says it, and
			// goes on saying it once the quest is put down.
			...(home || (title !== undefined && keptTitles.has(title))
				? {}
				: titled(title)),
			...(at.terminal ? { terminal: at.terminal } : {}),
			...roles,
			...(signsSince ? { signsSince: signsSince.since } : {}),
			...(workspace ? { workspace } : {}),
			...(questInfo ? { questInfo } : {}),
			// A line of its plan and of its Journey, which a quest kept home
			// keeps, as it does one still standing from before it was put down.
			...(doing.doing && kept(doing.doing.at) ? {} : doing),
			...(standsAtTop ? { standsAtTop } : {}),
			...(subjects.length > 0 ? { subjects } : {}),
			// An ended session works with nobody, so its last word serves and
			// shares none.
			...(serves.length > 0 && !ended ? { serves } : {}),
			// Where its work came from stays true once it ends, for the map.
			...(lineage ? { lineage } : {}),
			...(shares.length > 0 && !ended ? { shares } : {}),
			cwd: at.cwd,
			...(repo ? { repo } : {}),
			...(moving ? { moving } : {}),
			...(moveOff ? { moveOff } : {}),
			driven,
			// An ended session takes nothing, a turn or otherwise.
			...(ownWindow && !ended ? { ownWindow: true as const } : {}),
			// An ended session is shown in no window.
			...(screen && !ended ? { screen } : {}),
			...(at.fence ? { fence: at.fence } : {}),
			// Said by an ended session too: its node may still be writing
			// the word that its carry failed.
			...(at.carryFailedSteps && at.carryFailedSteps.length > 0
				? { carryFailedSteps: at.carryFailedSteps }
				: {}),
			...(at.leases ? { leases: at.leases } : {}),
		};
		const text = JSON.stringify(said);
		if (text === published) return;
		try {
			at.presences.publish({ ...said, at: new Date().toISOString() });
			published = text;
		} catch {
			// Unpublished, this peer still hears its groups until it ends;
			// it is only other senders who cannot see it there.
		}
	};
	let yieldedTo: Presence | undefined;
	// The joined groups last found set aside, first those its last
	// presence held aside, which it was told of then, so a scope gained
	// while it was down is told at its first refresh; and the group a
	// join is adding, said by the join itself.
	const heardBefore = new Set(before?.groups ?? []);
	let aside: ReadonlySet<string> = new Set(
		(before?.joined ?? []).filter((group) => !heardBefore.has(group)),
	);
	let joining: string | undefined;
	const refresh = (listed?: readonly Presence[]) => {
		const everyone = listed ?? at.presences.all();
		// Another process wrote this peer's file: on 10 November a plain pi
		// opened a hosted conversation's log and left its own pid there,
		// which the host's peer, publishing only changes, never wrote over.
		// Two writers still alive would take turns at it each refresh; the
		// one-writer workflow ends a plain pi on a hosted log, so that's rare.
		// One that reads as nobody, as a host part no reader can name does,
		// or one swept away while this peer lives, is said again too, or the
		// peer stays unseen until something else it says changes (round
		// 000014 on #2803, B).
		const onDisk = everyone.find((one) => one.session === at.session);
		if (!onDisk || !heldAsSaid(onDisk, at)) published = undefined;
		const counted = at.live?.();
		const live = counted
			? everyone.filter((one) => counted.has(one.session))
			: everyone;
		const signing = loadedAddress(at.session, at.records);
		const heldSince =
			signsSince?.address === signing ? signsSince?.since : undefined;
		yieldedTo = yieldsTo(
			at.session,
			signing,
			signing !== undefined &&
				heldBy({ session: at.session, addresses }) === signing,
			live,
			heldSince,
		);
		addresses = addressesOf(
			at.session,
			at.records,
			older,
			// An address the node says a session elsewhere answers to is as
			// taken as a local peer's, whichever quest of its it was.
			new Set([...signaturesOfOthers(at.session, everyone), ...heldAway]),
			yieldedTo !== undefined ||
				(signing !== undefined && heldAway.has(signing.toUpperCase())),
			new Set(signedAway.keys()),
		);
		signsSince = signingSince(signing, addresses, heldSince, now());
		const work = workOf(at.session, at.cwd, at.records);
		scopes = [...work.scopes];
		// A scope this refresh brought may leave no room for every joined
		// group; it owns only those in force, and those set aside stay
		// joined to come back once there is room.
		const kept = joinedWithin(scopes, joined);
		const inForceNow = new Set(kept);
		const nowAside = joined.filter((group) => !inForceNow.has(group));
		const newly = nowAside.filter(
			(group) => !aside.has(group) && group !== joining,
		);
		aside = new Set(nowAside);
		receiver = {
			addresses,
			worksOn: work.worksOn,
			owns: ownsWith(work.owns, kept),
			...(work.hears ? { hears: work.hears } : {}),
		};
		roles = withLiveSteward(
			// By the address it holds, so one signing as itself for a node's
			// word still says it orchestrates what is put to that address.
			orchestrationRoles(
				work.orchestration,
				heldBy({ session: at.session, addresses }),
			),
			live,
			at.session,
		);
		questHeads = work.orchestration.heads
			? questAddress(work.orchestration.heads)
			: undefined;
		stewards = work.orchestration.stewards
			? questAddress(work.orchestration.stewards)
			: undefined;
		quest = work.quest;
		questRead = work.questRead;
		workspace = work.workspace;
		questInfo = work.questInfo;
		home = work.home === true;
		standsAtTop = work.standsAtTop;
		// Owned by the work it does now: the quest it signs for, unless it
		// yielded that to another live peer, and its session's own address,
		// never an older quest's it still answers to, or a need about that
		// quest's prefix would find every session that once ran it.
		const working = [
			...(signing && yieldedTo === undefined ? [signing] : []),
			sessionAddress(at.session),
		];
		// A README subject whose hub takes no need, declared before config
		// refused one, comes after the led areas, so within MOST_SUBJECTS it
		// never pushes out an area a need does reach (#2220's sixth
		// council, F58).
		const declared = work.subjects ?? [];
		subjects = subjectsOf(ownedPrefixes(at.owners?.() ?? [], working), [
			...declared.filter((one) => !hubTakesNone(one)),
			// The areas its changes led are read from the landing history,
			// which a quest kept home is kept out of.
			...(quest && !home && at.ledAreas ? at.ledAreas(quest) : []),
			...declared.filter(hubTakesNone),
		]);
		serves = work.serves ?? [];
		lineage =
			work.lineage && !splitFromItself(work.lineage.split_from, work.quest)
				? work.lineage
				: undefined;
		shares = work.shares ?? [];
		repo = work.repo;
		publish();
		// Told last, so the peer it tells of is whole and published first.
		if (newly.length === 0) return;
		try {
			at.onSetAside?.(newly);
		} catch {
			// Untold, as a stale pi throws once a reload replaced it: the next
			// refresh tells them, and the caller's refresh still stands.
			aside = new Set(nowAside.filter((group) => !newly.includes(group)));
		}
	};
	refresh();
	if (readOff) {
		readOlderOff()
			.found.then((found) => {
				const more = found.filter((address) => !older.includes(address));
				if (disposed || more.length === 0) return;
				older = [...older, ...more];
				refresh();
			})
			.catch(() => {
				// A refresh that threw here has `older` already grown, so the
				// peer's next refresh, at its next message or publish, says it.
			});
	}
	return {
		session: at.session,
		get addresses() {
			return addresses;
		},
		get signature() {
			return addresses[0] ?? at.session;
		},
		get groups() {
			return groups();
		},
		get scopes() {
			return scopes;
		},
		get joined() {
			return joined;
		},
		get setAside() {
			const kept = new Set(inForce());
			return joined.filter((group) => !kept.has(group));
		},
		get stops() {
			return stops;
		},
		dispose() {
			disposed = true;
			dropPending();
		},
		get listener() {
			const unsigned = Object.fromEntries(
				[...signedAway].filter(([address]) => addresses.includes(address)),
			);
			return {
				addresses,
				groups: groups(),
				...(at.hosted ? { hosted: true } : {}),
				...(Object.keys(unsigned).length > 0 ? { unsigned } : {}),
			};
		},
		get receiver() {
			return receiver;
		},
		get busy() {
			return busy;
		},
		get paused() {
			return paused;
		},
		get pausedBy() {
			return pausedBy;
		},
		get moving() {
			return moving;
		},
		get driven() {
			return driven;
		},
		get ownWindow() {
			return ownWindow;
		},
		get screen() {
			return screen;
		},
		get orchestratedBy() {
			return roles.orchestratedBy;
		},
		get orchestrates() {
			return roles.orchestrates;
		},
		get stewardedBy() {
			return roles.stewardedBy;
		},
		get questHeads() {
			return questHeads;
		},
		get stewards() {
			return stewards;
		},
		get quest() {
			return quest;
		},
		get keepsHome() {
			return home;
		},
		get wants() {
			return shownFirst(personal());
		},
		get senses() {
			return [...senses.values()];
		},
		get usage() {
			return usage;
		},
		setUsage(next) {
			usage = next;
		},
		setWaits(next) {
			waits = waitsToSay(next);
			publish();
		},
		setStrip(next) {
			strip = stripToSay(next);
			publish();
		},
		setFooter(next) {
			footer = footerToSay(next);
			publish();
		},
		setPerson(word) {
			const next = personToSay(word);
			if (next === undefined) return;
			person = next;
			publish();
		},
		setLooks(next) {
			// A look's file outlives the session that laid it, so one laid on
			// a quest kept home is judged by its quest's README, which a
			// start that remembers nothing of the last still reads.
			const said = next.filter(
				(look) =>
					look.quest === undefined ||
					!questKeptHome(at.records.quests, look.quest),
			);
			looks = looksToSay(said);
			publish();
		},
		setCode(next) {
			code = codeToSay(next);
			publish();
		},
		setScreen(focused, since) {
			if (screen?.focused === focused) return;
			const next = screenToSay(focused, since);
			if (next === undefined) return;
			screen = next;
			publish();
		},
		sayScreen(said) {
			if (screen?.focused === said?.focused && screen?.since === said?.since) {
				return;
			}
			screen = said;
			publish();
		},
		get yieldedTo() {
			return yieldedTo;
		},
		get landings() {
			return landings;
		},
		get events() {
			return events;
		},
		did(event) {
			events = recentEvents([event, ...events], now());
			publish();
		},
		landed(landing) {
			landings = withLanding(landings, landing, now());
			publish();
			// The history is a file the node serves whole, for a month: what
			// a quest kept home lands stays in this session's own memory.
			if (home) return;
			at.history?.landed(landing, {
				session: at.session,
				address: addresses[0] ?? at.session,
				...(quest ? { quest } : {}),
				...(repo ? { repo } : {}),
			});
		},
		unlanded(ref) {
			landings = withoutLanding(landings, ref);
			publish();
			at.history?.unlanded(at.session, ref);
		},
		want(want) {
			wanting.set(want.kind, want);
			publish();
		},
		settle(kind) {
			if (!wanting.delete(kind)) return false;
			publish();
			return true;
		},
		sense(sense) {
			senses.set(sense.id, sense);
			publish();
			sensesChanged();
		},
		unsense(id) {
			if (!senses.delete(id)) return false;
			publish();
			sensesChanged();
			return true;
		},
		refresh,
		heldElsewhere(address) {
			const held = address.toUpperCase();
			const answers = () => addresses.some((one) => one.toUpperCase() === held);
			if (heldAway.has(held) || !answers()) return false;
			heldAway.add(held);
			refresh();
			return !answers();
		},
		signAsItself(address) {
			const held = address.toUpperCase();
			// Once said, it signs with it no longer, so a second word is no
			// news; its own address it has nothing to sign with in place of.
			if (addresses[0] !== held) return false;
			if (held === sessionAddress(at.session)) return false;
			signedAway.set(held, new Date(now()).toISOString());
			refresh();
			return true;
		},
		answerAgain(address) {
			if (!heldAway.delete(address.toUpperCase())) return false;
			refresh();
			return true;
		},
		setBusy(running) {
			const stamp = new Date(now()).toISOString();
			if (running && !busy) since = stamp;
			if (!running) since = undefined;
			if (running !== busy) changed = stamp;
			step = undefined;
			dropPending();
			busy = running;
			publish();
		},
		setPaused(now, by) {
			const cell = now ? by : undefined;
			if (paused === now && pausedBy === cell) return;
			paused = now;
			pausedBy = cell;
			publish();
		},
		setMoving(now) {
			moving = now;
			if (now !== undefined) moveOff = undefined;
			publish();
		},
		callOffMove(off) {
			moving = undefined;
			moveOff = off;
			publish();
		},
		setDriven() {
			if (driven) return;
			driven = true;
			publish();
		},
		setOwnWindow(own) {
			if (ownWindow === own) return;
			ownWindow = own;
			publish();
		},
		park(wake) {
			parked = true;
			wakeFile = wake;
			publish();
			// A sender finds it parked by this, so it lands before the park.
			at.presences.settle();
		},
		unpark() {
			if (!parked) return;
			parked = false;
			wakeFile = undefined;
			publish();
		},
		end() {
			// A parked session is still there to wake, so it hasn't ended.
			if (parked) return;
			ended = new Date(now()).toISOString();
			publish();
		},
		setStep(tool, detail = "") {
			offerStep({ kind: "tool", name: tool, detail, began: now() });
		},
		setThinking() {
			offerStep({ kind: "thinking", name: "", detail: "", began: now() });
		},
		join(group) {
			if (joined.includes(group)) return false;
			if (joinRefused(groups(), group) !== undefined) return false;
			joined = [...joined, group].sort();
			joining = group;
			try {
				refresh();
			} finally {
				// Only this join's own refresh leaves its group untold.
				joining = undefined;
			}
			return groups().includes(group);
		},
		leave(group) {
			if (!joined.includes(group)) return false;
			joined = joined.filter((one) => one !== group);
			refresh();
			return true;
		},
		stop(stop) {
			if (stops.some((one) => one.address === stop.address)) return false;
			stops = [...stops, stop];
			publish();
			return true;
		},
		lift(address) {
			const lifted = stops.find((one) => one.address === address);
			if (!lifted) return undefined;
			stops = stops.filter((one) => one !== lifted);
			publish();
			return lifted;
		},
	};
}

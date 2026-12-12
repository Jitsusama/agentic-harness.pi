/**
 * Presence: what a peer publishes about itself, so others can tell who
 * is on the mesh and what bears on whom.
 *
 * A peer's work is written down in the quest it has loaded: the
 * README's title and the opening of its summary say what the work is,
 * and its trees say which repositories it owns. A peer on no quest is
 * known by where it runs, unless that is the home directory, which says
 * nothing about anything. Presence is kept by session id, which
 * survives a reload and a restore, so a peer stays in the groups it
 * joined.
 *
 * A presence also says which process holds it, so whether the peer is
 * still there is asked of the machine rather than of a clock: a peer
 * whose process has ended is gone, however recently it wrote.
 *
 * Long because it is one record, written and read back field by field:
 * each field's reader keeps to what its writer says, and split apart
 * they would drift. A field with rules of its own, as the shares a
 * presence says, is read in its own file (presence-shares.ts).
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { readFile as readFileOff } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { isOwner } from "../core/process/index.ts";
import { hosted } from "../core/session/host.ts";
import {
	type Feed,
	type FeedEvents,
	type FolderMirror,
	folderMirrors,
	folderRead,
	type Mirrored,
	type MirroredFiles,
} from "../internal/files/folder-mirror.ts";
import { readStamped, type Stamped } from "../internal/files/stamped-read.ts";
import { everyRealmsDir, stateDir } from "../internal/paths.ts";
import { keepTicks, type TickedOwner } from "../internal/process-ticks.ts";
import { parsedFiles } from "../internal/quest/documents/parsed-file.ts";
import { shownReadme } from "../internal/quest/documents/quest-doc.ts";
import {
	type Orchestration,
	orchestrationOf,
	windowWorkspaceOf,
} from "../internal/quest/fields/orchestration.ts";
import { type Served, servedFrom } from "../internal/quest/fields/serves.ts";
import {
	SPLIT_FROM,
	splitFromOf,
} from "../internal/quest/fields/split-from.ts";
import { type Doing, isDoing } from "../internal/quest/sessions/doing.ts";
import { isSealedStatus } from "../internal/quest/status.ts";
import { readmeFor } from "../internal/quest/workspace/above.ts";
import { isRecord } from "../internal/record.ts";
import { eventsFrom, type SessionEvent } from "../internal/session/events.ts";
import { isLanding, type Landing } from "../internal/session/landings.ts";
import type { PersonWord } from "../internal/session/person-word.ts";
import {
	type RefusedWake,
	readRefusedWake,
	refusedWakePath,
} from "../internal/session/refused-wake.ts";
import {
	asWaiting,
	overWaiting,
	type WholeWritesOptions,
	wholeWrites,
	writeWhole,
} from "../internal/write-whole.ts";
import { isJobWait, type JobWait } from "../jobs/waits.ts";
import type { QuestFrontMatter } from "../quest/types.ts";
import type { TerminalSessionHandle } from "../terminal/index.ts";
import {
	isAddress,
	loadedQuest,
	type QuestRecords,
	questAddress,
} from "./address.ts";
import { groupNamed, hears, isJoinable, MOST_GROUP_CHARS } from "./group.ts";
import {
	type MoveOff,
	type Moving,
	moveOffFrom,
	movingFrom,
} from "./moving.ts";
import { homeNodeSocket } from "./node.ts";
import { watchSessions } from "./node-watch.ts";
import { oneLine } from "./one-line.ts";
import { type Code, codeSaid } from "./presence-code.ts";
import { type Footer, footerSaid } from "./presence-footer.ts";
import { looksSaid, type SaidLook } from "./presence-looks.ts";
import { personSaid } from "./presence-person.ts";
import { type QuestRead, refusesRoomsSaid } from "./presence-rooms.ts";
import { type ScreenFocus, screenSaid } from "./presence-screen.ts";
import { questShared, type Share, sharesSaid } from "./presence-shares.ts";
import { type Strip, stripSaid } from "./presence-strip.ts";
import {
	checkoutOf,
	type HeldTree,
	repositoryName,
	scopesOf,
	treesFrom,
} from "./scope.ts";
import { type Sense, sensesIn } from "./sense.ts";
import { isStepDetail, type StepDetail } from "./step.ts";
import { type Stop, stopsFrom } from "./stop.ts";
import { declaredSubjects, subjectsOf } from "./subjects.ts";
import { removeQuietly, removeStaged, touchedAt } from "./transport.ts";
import { isUsage, type SessionUsage } from "./usage.ts";
import { type Want, wantFrom } from "./want.ts";
import { zonedTimeOf } from "./zoned-time.ts";

/** Every state a presence may say. */
export const PEER_STATES = [
	"listening",
	"busy",
	"waiting",
	"paused",
	"parked",
] as const;

/** What a peer is doing, as its presence says. */
export type PeerState = (typeof PEER_STATES)[number];

function isPeerState(value: unknown): value is PeerState {
	return (PEER_STATES as readonly unknown[]).includes(value);
}

/** The well-formed landings in a presence's field, or none. */
function landingsFrom(value: unknown): Landing[] {
	return Array.isArray(value) ? value.filter(isLanding) : [];
}

/** One peer, as it is seen on the mesh. */
export interface Presence {
	/** The pi session id, which outlives the process. */
	readonly session: string;
	/** The addresses it answers to, the one it signs with first. */
	readonly addresses: readonly string[];
	/**
	 * Every group it is in, canonical (see group.ts): those its work puts
	 * it in (see scope.ts) and those it joined.
	 */
	readonly groups: readonly string[];
	/**
	 * The groups it joined itself, which it keeps across a reload; its
	 * scopes are worked out again. Missing from an older presence, whose
	 * groups were all joined.
	 */
	readonly joined?: readonly string[];
	/** The peers it has stopped reaching it (see stop.ts). */
	readonly stops?: readonly Stop[];
	/** Its work in a phrase: the quest's title and summary, or where it runs. */
	readonly worksOn: string;
	/** What it owns by name: its quest, its repositories, its groups. */
	readonly owns: readonly string[];
	/**
	 * The quest it has loaded, by id, so a reader such as the machine's
	 * mycelium node says which quest a session is on without picking it
	 * out of what it owns. Missing while it has none, and from an older
	 * presence.
	 */
	readonly quest?: string;
	/**
	 * Since when, as an ISO time, it has signed with its quest's address,
	 * so two that both do leave it to the one that has longer (see
	 * address.ts). Missing while it signs with none, and from an older
	 * presence.
	 */
	readonly signsSince?: string;
	/** Whether it is in the middle of a run, as of when it last said. */
	readonly busy: boolean;
	/**
	 * What it is doing, as the desktop shows it: `listening` when idle,
	 * `busy` mid-run, `waiting` when idle with a want standing, `paused`
	 * when its person paused it, over all the rest, and `parked` once it
	 * ended idle to hold no memory until it is woken (parked.ts). Missing
	 * from an older presence, where `busy` and `wants` say the same.
	 */
	readonly state?: PeerState;
	/**
	 * That it was paused as it parked, said only while `state` is
	 * `parked`, which says nothing of a pause: its next start takes the
	 * pause up again (peer.ts).
	 */
	readonly paused?: true;
	/**
	 * The cell whose steer holds it, while it is paused, by its `state`
	 * or as it parked, and a cell's steer paused it, as the address the
	 * steer claimed. Missing while its person paused it, which only they
	 * lift.
	 */
	readonly pausedBy?: string;
	/**
	 * When its session ended for good, as an ISO time: put down, or
	 * switched away from, rather than parked, reloaded or killed. Its
	 * presence stays a day so senders hear it ended, and this tells that
	 * from a crash, which leaves none (health's agents that died).
	 */
	readonly ended?: string;
	/** When the run in progress began, as an ISO time, while busy. */
	readonly since?: string;
	/**
	 * When its session last went from idle to a run or from a run to
	 * idle, or its peer was made, at a process's start or a reload, as
	 * an ISO time in UTC. Nothing else stamps it, where `at` moves with
	 * every publish: a node reads it to tell whether a lane moved
	 * between two looks, and a step said or a group joined between them
	 * is no move (KP0L6A d9bf5e11, 5 December). A peer made on a session
	 * that had a presence stamps it anew: a start is a change, and a
	 * newer time only makes a node ask again. A host resting a child
	 * whose pi never ended its run stamps it for that end (parked.ts).
	 */
	readonly changed?: string;
	/**
	 * The step the run is on, such as the tool it runs, while busy. Said
	 * at most every 30 seconds, so it can lag the run by that much.
	 */
	readonly step?: string;
	/**
	 * What it is waiting on its person for, standing longest, while any
	 * want stands (see want.ts).
	 */
	readonly wants?: Want;
	/**
	 * What it landed within the day, newest first, at most five (see
	 * internal/session/landings.ts): its status, kept where an
	 * orchestrator reads it rather than sent. Missing while it has none.
	 */
	readonly landings?: readonly Landing[];
	/**
	 * What it did in its repositories and quests within the hour, newest
	 * first, at most twenty (see internal/session/events.ts).
	 */
	readonly events?: readonly SessionEvent[];
	/**
	 * The trees its session holds, as the work broker's records say, so
	 * mycelium draws a tree two cells hold as a network of its own.
	 * Missing while it holds none.
	 */
	readonly trees?: readonly HeldTree[];
	/**
	 * Why a carry to any room would be refused for a tree among those,
	 * on one line (presence-rooms.ts); missing while none would, while
	 * its trees can't be read, and from a peer whose harness doesn't say.
	 */
	readonly refusesRooms?: string;
	/** The process holding it, when the machine would say. */
	readonly owner?: TickedOwner;
	/** A hosted conversation, independently live within its owner process. */
	readonly hosted?: {
		readonly host: string;
		readonly conversation: string;
		/**
		 * When the host opened the conversation, or reloaded it, in epoch
		 * ms: the owner is the host, started long before, so this says of a
		 * hosted conversation what the owner's start says of a pi of its
		 * own. Missing from a presence older than 4 December.
		 */
		readonly openedAt?: number;
		/**
		 * The words a window runs to view it: the join
		 * (scripts/host-join.ts), which becomes its viewer while the host
		 * holds it and carries on as plain pi once the host lets it go.
		 * Mycelium's node gives them as the session's attach.
		 */
		readonly view?: readonly string[];
	};
	/**
	 * The terminal window title pi gives its session, exactly, so the
	 * desktop can tell which window is this peer's without parsing it
	 * (see windowTitle).
	 */
	readonly title?: string;
	/**
	 * The terminal window it runs in, as the driver that drew it names it:
	 * for kitty, the window's id and kitty's remote-control socket. The
	 * desktop finds and raises a peer's window by this, since a title can
	 * be cut, shared or overridden. Missing when pi runs in no terminal a
	 * driver knows, and from an older presence.
	 */
	readonly terminal?: TerminalSessionHandle;
	/**
	 * The address of the orchestrator its quest answers to, when one is
	 * above it (see internal/quest/fields/orchestration.ts). The mesh resolves
	 * "the orchestrator" from this alone.
	 */
	readonly orchestratedBy?: string;
	/**
	 * The address of the orchestration it heads, when its quest
	 * orchestrates and it is the session playing the role: the one that
	 * signs with the quest's address, which is the one that had it first.
	 */
	readonly orchestrates?: string;
	/**
	 * The address of the person's steward above its quest, while a live
	 * session signs with it (see internal/quest/fields/orchestration.ts).
	 * Said for others to see, and trusted by nobody: a peer writes its own
	 * presence, so a send reads `person` from its own quest walk, kept
	 * only while another live presence signs with the steward's address.
	 */
	readonly stewardedBy?: string;
	/** Its window's niri workspace, by name (windowWorkspaceOf). */
	readonly workspace?: string;
	/**
	 * The machine it runs on, when that is another one: a mycelium node
	 * writes the presence of a session elsewhere here, with its owner
	 * taken out, since only its own machine can judge its process.
	 */
	readonly machine?: string;
	/**
	 * The machine it runs on, where `machine` is only the one its
	 * presence came through: a node passes on the sessions living past
	 * its other links as stubs (mycelium #810), each naming the link it
	 * landed through as its machine and its own here. A stub says its
	 * addresses, state and title and nothing of its work or groups.
	 */
	readonly relayedFrom?: string;
	/**
	 * The quest it has loaded, as the launcher shows it, so the desktop
	 * draws a session's quest without reading its README (see QuestInfo).
	 * `quest` stays the id alone, as every peer reads it.
	 */
	readonly questInfo?: QuestInfo;
	/** Its focused plan's next item and its quest's newest choice. */
	readonly doing?: Doing;
	/** The folder it runs in. Missing from an older presence. */
	readonly cwd?: string;
	/**
	 * The file its holder wakes it on, while it's parked: anything written
	 * there starts it again, and the holder deletes it. The same path its
	 * park marker names, said here so a mycelium node steering a parked
	 * session can wake it itself (KP0L6A, 8 November). A park from before
	 * the machine's latest boot names a holder that is gone: check the
	 * owner's bootId first.
	 */
	readonly wake?: string;
	/**
	 * The boot its holder woke it in, said while it names no owner: from a
	 * wake until its pi's first publish names its own. A link stands such a
	 * presence only in that boot, so a reboot mid-wake ends it there as it
	 * ends a park (KP0L6A, 1 December).
	 */
	readonly boot?: string;
	/** The repository that folder is a checkout of, by name, when it is one. */
	readonly repo?: string;
	/**
	 * Every want standing, oldest first, each saying whether it is the
	 * person's to answer: all but a secret ask sent home, which their
	 * own machine answers. `wants` stays the person's longest standing, as
	 * every peer reads it. After them, what the cell wants word of from
	 * outside (sense.ts), which the node's receptors read here and which
	 * waits on nobody. Missing while none of either stands.
	 */
	readonly wanting?: readonly (StandingWant | Sense)[];
	/** The step a run is on, in full, while busy (see step.ts). */
	readonly stepDetail?: StepDetail;
	/** What its model calls took, today and last (see usage.ts). */
	readonly usage?: SessionUsage;
	/**
	 * The jobs it has running, as its running note names them, so a node
	 * judging whether it is idle, on this machine or across a link, sees
	 * what it waits on and until when (lib/jobs/waits.ts). Missing while
	 * none runs, never empty.
	 */
	readonly waits?: readonly JobWait[];
	/**
	 * Its strip: what last landed, what it does now and what it waits
	 * on, as it says them above its input, each with when it was said, so
	 * where a session stands is read here rather than asked of it
	 * (presence-strip.ts). Missing while it says no line.
	 */
	readonly strip?: Strip;
	/**
	 * Its footer: the parts of its one line along the bottom, each
	 * with the rank it gives way by, and whether its pi draws the line
	 * itself, for a window that frames the session to draw the one
	 * line (presence-footer.ts). Missing from a session whose pi says
	 * none, one from before this among them, and from one that ended.
	 */
	readonly footer?: Footer;
	/**
	 * What the person said in it of themselves: that they left, or are
	 * back, and since when (presence-person.ts). A dated state, kept
	 * through a start; missing where they said neither in it.
	 */
	readonly person?: PersonWord;
	/**
	 * The looks it has standing on the person's list, longest standing
	 * first: said on every machine, so a list of looks is drawn from
	 * presences alone, and no want, so none rings (presence-looks.ts).
	 * Missing while none stands.
	 */
	readonly looks?: readonly SaidLook[];
	/**
	 * What code it runs and whether it follows its install, as its
	 * harness says: the version, then `following`, `waiting` or
	 * `cannot` with why and since when, and when that code was loaded
	 * (presence-code.ts), so who runs what, and each reload, is counted
	 * from presences rather than read out of each log.
	 * Said as of its last publish: a parked session runs nothing until
	 * it is woken. Missing once it has ended, and from a peer whose
	 * harness doesn't say.
	 */
	readonly code?: Code;
	/**
	 * While a move its person asked waits for it to be free: where to,
	 * since when, and what holds it now (lib/internal/session/move.ts).
	 */
	readonly moving?: Moving;
	/**
	 * The last move that was called off rather than made, and why, until
	 * another is asked (extensions/mesh-workflow/moving.ts).
	 */
	readonly moveOff?: MoveOff;
	/**
	 * Whether its log holds words a person wrote, or the log it rolled
	 * over from did, so a person drives it
	 * (lib/internal/session/driven.ts); missing from a peer whose harness
	 * doesn't say.
	 */
	readonly driven?: boolean;
	/**
	 * Whether it is its person's own window, where an agent's question,
	 * hold or pivot starts no turn and is read with the person's next
	 * line (own-window.ts); missing from every other session.
	 */
	readonly ownWindow?: true;
	/**
	 * Whether the window showing it has its person's focus, and since
	 * when (presence-screen.ts); missing while that is unknown: before its
	 * terminal reports focus, with no terminal, or from a peer whose
	 * harness doesn't say. A parked session's is what its park left.
	 */
	readonly screen?: ScreenFocus;
	/**
	 * How its commands are fenced: as they are (`none`), in the fence, or
	 * in the strict sandbox, as its `PI_SANDBOX` asks. A mycelium node
	 * carries a session only to a machine that offers the same, at least
	 * as strictly (ISXEG8's condition 2, 15 November); missing from a peer
	 * whose harness doesn't say, which the node refuses to carry.
	 */
	readonly fence?: FenceKind;
	/**
	 * The steps its harness believes in a word that its carry failed
	 * (lib/internal/carry/carry-failed.ts), never empty. A mycelium node
	 * writes a step only where the session's presence names it; missing
	 * from a peer whose harness doesn't say, which believes `push` and
	 * `share` alone or no word at all.
	 */
	readonly carryFailedSteps?: readonly string[];
	/**
	 * What its harness leases: `background` when each command it hands
	 * to the background holds a heavy lease until it ends, so a node
	 * moving only idle sessions can judge it; missing from a peer whose
	 * harness doesn't, which can't be told idle (5HJZ8Z, 16 November).
	 */
	readonly leases?: PresenceLeases;
	/**
	 * The name Agents shows it under at the launcher's top, never folded,
	 * and the words that find it, as its README's `stands-at-top` says.
	 */
	readonly standsAtTop?: StandsAtTop;
	/**
	 * What it says it works on (see subjects.ts): the owner prefixes the
	 * config names its address for, then its quest's own `subjects`, then
	 * the areas its quest's landings led (led-areas.ts), which
	 * mycelium's node serves on its cell and a need is routed by. Missing
	 * while it declares none, and from an older presence.
	 */
	readonly subjects?: readonly string[];
	/**
	 * The needs its quest took from other cells (see
	 * internal/quest/fields/serves.ts), which mycelium's node shows on its
	 * forage as what it serves. Missing while it took none, while its
	 * quest is sealed or the session has ended, and from an older presence.
	 */
	readonly serves?: readonly Served[];
	/**
	 * Where its work came from, named as mycelium's node reads a cell's
	 * `lineage`: `split_from`, the cell that sprouted its quest, by address
	 * (see internal/quest/fields/split-from.ts). Kept once its quest is
	 * sealed or its session has ended, since where work came from stays
	 * true; missing while its quest split from none, and from an older
	 * presence.
	 */
	readonly lineage?: Lineage;
	/**
	 * The folders it works in with others, each named alike on every
	 * machine: its quest's shared folder, beside its scratch, while its
	 * quest isn't sealed, the folder is there, at a path a node would draw
	 * as it is, and its session hasn't ended. Two cells or
	 * more saying one key make a mycelium node form the network
	 * `files.<key>` (KP0L6A, 18 November); missing from a peer whose
	 * harness doesn't say.
	 */
	readonly shares?: readonly Share[];
	/** When it last said so, as an ISO time. */
	readonly at: string;
}

/** How a session's commands are fenced, as its presence says. */
export type FenceKind = "none" | "fence" | "strict";

/** What a session's harness leases, as its presence says. */
export interface PresenceLeases {
	readonly background: boolean;
}

/** How a session stands at the launcher's top: its name, words and what. */
export interface StandsAtTop {
	readonly name: string;
	readonly keywords: readonly string[];
	/** A sentence saying what it is for, when its quest gives one. */
	readonly what?: string;
}

/** A want standing, and whether it is the person's to answer. */
export interface StandingWant extends Want {
	readonly forPerson: boolean;
}

/** A session's quest as the launcher draws it. */
export interface QuestInfo {
	readonly id: string;
	/** Its README's heading. */
	readonly title: string;
	/** The address it gives a peer: its id's last six letters. */
	readonly short: string;
	/** Its front matter's status, such as active or concluded. */
	readonly status: string;
}

/** Where presence is kept, and what can be asked of it. */
export interface Presences {
	/**
	 * This session's presence, when it has published one. A plain pi reads
	 * it from the disk; a host answers from its mirror, which holds what
	 * the folder's last listing held and this process wrote, so another
	 * process's publish reads absent until the next refresh, within a
	 * second while asked.
	 */
	of(session: string): Presence | undefined;
	/** Publish a peer's presence. */
	publish(presence: Presence): void;
	/** Every peer's presence. */
	all(): Presence[];
	/**
	 * Every peer's presence as `all()` answers it, read off the thread, for
	 * a clock: a host runs every conversation's on one thread, and a disk
	 * that stalls holds them all for as long as a synchronous read waits.
	 */
	listed(): Promise<Presence[]>;
	/**
	 * Why its host refused the last wake of a peer that says it is parked,
	 * while the refusal is kept beside its wake file
	 * (internal/session/refused-wake.ts); none for a peer not parked.
	 */
	refusal(presence: Presence): RefusedWake | undefined;
	/** Let go of a peer's presence, once it has ended, now. */
	forget(session: string): void;
	/** Let go of what nothing has touched since this time. */
	expire(before: number): void;
	/** Write now every publish a host still has on its way, as one ends. */
	settle(): void;
}

/**
 * What pi puts before the rest of a window title. Pi keeps its own
 * (APP_TITLE) out of its public exports; it is "π" unless a fork
 * renames the app.
 */
const PI_TITLE = "\u03c0";

/**
 * The window title pi sets for a session, as pi composes it: its mark,
 * the session's name when it has one, and the base name of the folder
 * it runs in, joined by " - ".
 */
export function windowTitle(
	sessionName: string | undefined,
	cwd: string,
): string {
	const folder = basename(cwd);
	return sessionName
		? `${PI_TITLE} - ${sessionName} - ${folder}`
		: `${PI_TITLE} - ${folder}`;
}

/**
 * What a window title says of a session's work, with pi's mark and the
 * folder it runs in taken off: its name where it has one, else the
 * folder. For a peer whose presence says a title and no work, as a
 * stub of a session past another machine's link does.
 */
export function titleWork(title: string): string {
	const parts = title.split(" - ");
	if (parts[0] !== PI_TITLE) return title;
	return parts.length > 2 ? parts.slice(1, -1).join(" - ") : (parts[1] ?? "");
}

/** What a peer's work is, as presence says it. */
export interface PeerWork {
	readonly worksOn: string;
	readonly owns: readonly string[];
	/** The quest it has loaded, by id, when its README can be read. */
	readonly quest?: string;
	/** That quest as the launcher draws it. */
	readonly questInfo?: QuestInfo;
	/** That quest as read, for what it says of rooms (presence-rooms.ts). */
	readonly questRead?: QuestRead;
	/** The repository its folder is a checkout of, by name, when it is one. */
	readonly repo?: string;
	/** The groups the work puts it in (see scope.ts). */
	readonly scopes: readonly string[];
	/** Where its quest sits among orchestrations, by quest id. */
	readonly orchestration: Orchestration;
	/** The workspace its window belongs on, by name (see Presence). */
	readonly workspace?: string;
	/** Its quest hears only what is put to it (see attention.ts). */
	readonly hears?: "addressed";
	/** Its quest stands at the launcher's top (see Presence). */
	readonly standsAtTop?: StandsAtTop;
	/** The subjects its quest's README lists, which presence says after those it owns. */
	readonly subjects?: readonly string[];
	/** The needs its quest took from other cells (see Presence). */
	readonly serves?: readonly Served[];
	/** Where its quest's work came from (see Presence). */
	readonly lineage?: Lineage;
	/** The folders it works in with others (see Presence). */
	readonly shares?: readonly Share[];
	/**
	 * Its quest keeps its documents home, so its presence says the
	 * quest's id alone: no title, summary or window title, nothing its
	 * README declares in words, and nothing of what it is doing, which
	 * is a line of its plan and of its Journey. What it says of rooms
	 * may still name the path of a tree its README lists
	 * (presence-rooms.ts): a place, as its own trees' are, not words.
	 */
	readonly home?: true;
}

/** Where a cell's work came from, in the node's own field names. */
export interface Lineage {
	/** The cell its work split from, by address. */
	readonly split_from: string;
}

/** A lineage naming `splitFrom` as a presence says it: left out when none. */
function lineageSaid(splitFrom: string | undefined): { lineage?: Lineage } {
	return splitFrom ? { lineage: { split_from: splitFrom } } : {};
}

/** How far up a quest's parents are followed, against a loop. */
const MOST_PARENTS = 8;

/**
 * What this session's peer works on and owns, from its quest, before
 * the groups it joined: those come after (`ownsWith`), once its scopes
 * say how many of them it has room for.
 */
export function workOf(
	sessionId: string,
	cwd: string,
	records: QuestRecords,
): PeerWork {
	const here = cwd !== homedir() ? [basename(cwd)] : [];
	const checkout = checkoutOf(cwd);
	const runsIn = checkout ? [repositoryName(checkout)] : [];
	const quest = loadedQuest(sessionId, records.sessions);
	const parsed = quest ? parsedReadme(records.quests, quest) : undefined;
	const repo = runsIn[0];
	if (!quest || !parsed) {
		return {
			...(repo ? { repo } : {}),
			worksOn: `the work in ${cwd}`,
			owns: [...new Set([...runsIn, ...here])],
			scopes: scopesOf({ questChain: [], repositories: runsIn }),
			orchestration: {},
			// A quest whose README stands and can't be read may be one kept
			// home, as its node takes it to be, and its session is named
			// after it. One with no README here is not: a room that has not
			// been brought a quest's folder yet would otherwise say nothing
			// of what its seats do or ask.
			...(quest && existsSync(join(records.quests, quest, "README.md"))
				? { home: true as const }
				: {}),
		};
	}
	const read = frontMatterReader(records, quest, parsed.frontMatter);
	// Only a tree still checked out names its repository: one taken away
	// since has no git config to read, and its folder's name is the
	// broker's (worktree-github-...), which would make a group nobody
	// else is in.
	const trees = (parsed.frontMatter.trees ?? []).flatMap((tree) =>
		[tree.repoRoot, tree.path]
			.filter((at): at is string => at !== undefined)
			.filter((at) => existsSync(join(at, ".git")))
			.slice(0, 1)
			.map(repositoryName),
	);
	const repositories = [...new Set([...trees, ...runsIn])];
	const orchestration = orchestrationOf(quest, read);
	return {
		quest,
		questInfo: {
			id: quest,
			title: parsed.title,
			short: questAddress(quest),
			status: parsed.frontMatter.status,
		},
		questRead: {
			dir: join(records.quests, quest),
			frontMatter: parsed.frontMatter,
		},
		...(repo ? { repo } : {}),
		worksOn: parsed.worksOn,
		owns: [...new Set([quest, ...repositories, ...here])],
		scopes: scopesOf({
			questChain: questChain(quest, parsed.frontMatter.parent, read),
			repositories,
			orchestrations: [orchestration.by, orchestration.heads].filter(
				(one): one is string => one !== undefined,
			),
		}),
		orchestration,
		workspace: questAddress(windowWorkspaceOf(quest, read) ?? quest),
		// A quest sealed is done with, its folder left or not, so shares none.
		...(isSealedStatus(parsed.frontMatter.status)
			? {}
			: questShared(quest, parsed.title)),
		...(parsed.frontMatter.hears ? { hears: parsed.frontMatter.hears } : {}),
		// A quest kept home says none of what its README declares in its
		// own words: where it stands at the top, its subjects, what it serves.
		...(parsed.home
			? { home: true as const }
			: {
					...standingAtTop(parsed.frontMatter._extra?.["stands-at-top"]),
					...subjectsSaid(
						declaredSubjects(parsed.frontMatter._extra?.subjects),
					),
					// A sealed quest serves nobody now, as it shares nothing.
					...(isSealedStatus(parsed.frontMatter.status)
						? {}
						: servesSaid(servedFrom(parsed.frontMatter._extra?.serves))),
				}),
		...lineageSaid(splitFromOf(parsed.frontMatter._extra?.[SPLIT_FROM])),
	};
}

/**
 * What a peer owns from its work and the joined `groups` in force, each
 * owned as a message would mention it: harness, not #harness.
 */
export function ownsWith(
	owns: readonly string[],
	groups: readonly string[],
): string[] {
	return [...new Set([...owns, ...groups.map((group) => group.slice(1))])];
}

/** The needs taken as a presence or its work says them: left out when none. */
function servesSaid(serves: readonly Served[]): {
	serves?: readonly Served[];
} {
	return serves.length > 0 ? { serves } : {};
}

/** Subjects as a presence or its work says them: left out when none. */
function subjectsSaid(subjects: readonly string[]): {
	subjects?: readonly string[];
} {
	return subjects.length > 0 ? { subjects } : {};
}

/** A `stands-at-top` as `{name, keywords, what?}`, or nothing unnamed. */
function standingAtTop(said: unknown): { standsAtTop?: StandsAtTop } {
	const standsAtTop = standsAtTopFrom(said);
	return standsAtTop ? { standsAtTop } : {};
}

/** A standing at the top read from outside, or nothing. */
function standsAtTopFrom(said: unknown): StandsAtTop | undefined {
	if (!isRecord(said) || typeof said.name !== "string") return undefined;
	const name = said.name.trim();
	if (name === "") return undefined;
	const keywords = Array.isArray(said.keywords)
		? said.keywords
				.filter((word): word is string => typeof word === "string")
				.map((word) => word.trim())
				.filter((word) => word !== "")
		: [];
	const what = typeof said.what === "string" ? said.what.trim() : "";
	return { name, keywords, ...(what ? { what } : {}) };
}

/**
 * Each quest's front matter, read once for one working out of presence,
 * which reads the same parents for the quest chain and the orchestration.
 */
function frontMatterReader(
	records: QuestRecords,
	quest: string,
	own: QuestFrontMatter,
): (quest: string) => QuestFrontMatter | undefined {
	const read = new Map<string, QuestFrontMatter | undefined>([[quest, own]]);
	return (id) => {
		if (!read.has(id)) {
			read.set(id, readmeAbove(records, quest, id)?.frontMatter);
		}
		return read.get(id);
	};
}

/** A quest, then each parent up to its root, as their READMEs say. */
function questChain(
	quest: string,
	parent: string | null | undefined,
	read: (quest: string) => QuestFrontMatter | undefined,
): string[] {
	const chain = [quest];
	let next = parent;
	while (next && !chain.includes(next) && chain.length <= MOST_PARENTS) {
		chain.push(next);
		next = read(next)?.parent;
	}
	return chain;
}

/** The presence in this folder, a file a peer, written off a host's thread. */
export function createPresences(
	dir: string,
	options: Pick<WholeWritesOptions, "failed" | "write"> = {},
): Presences {
	const file = (session: string) => join(dir, presenceFileName(session));
	// Each file's parse, kept while the file is the one it was read from:
	// a publish renames a new file in, so its inode says a change, and
	// mtime and size say one written in place. Every pi lists every
	// presence at least once a minute (the minute's look, which the peer
	// refresh, the live count and the steer wakes share), and a hundred
	// parses each time were most of what an idle pi allocated. A host
	// holds every conversation on one thread, so there they all read the
	// folder's one mirror instead, refreshed off the thread.
	const direct = folderRead(dir, PRESENCE_FILES);
	const folder = (): FolderMirror<Presence> =>
		hosted() === undefined ? direct : mirrored(dir);
	const writes = wholeWrites({ ...options, offThread: () => !!hosted() });
	// A parked peer's refused wake, by the file it is kept in, read the
	// same way, so a listing costs a stat for each parked peer.
	const refusals = new Map<string, Stamped<RefusedWake>>();
	// The presences read, with the refusals of peers no longer parked let go.
	const presentOf = (listed: Mirrored<Presence>): Presence[] => {
		// A listing read before a publish landed holds the file as it was.
		const over = overWaiting(writes, dir, listed, parsed);
		const present = [...over.values()].filter(
			(one): one is Presence => one !== undefined,
		);
		// Each park names a wake of its own, so only the parked keep theirs.
		const sleeping = new Set(
			present.flatMap(({ state, wake }) =>
				state === "parked" && wake !== undefined ? [refusedWakePath(wake)] : [],
			),
		);
		for (const path of refusals.keys()) {
			if (!sleeping.has(path)) refusals.delete(path);
		}
		return present;
	};
	return {
		// Only forget takes one away, on the thread, so what waits is a publish.
		of: (session) =>
			asWaiting(writes, file(session), parsed)?.value ??
			folder().file(file(session)),
		publish(presence) {
			const text = JSON.stringify(presence);
			writes.ask(file(presence.session), text);
			folder().put(file(presence.session), parsed(text));
		},
		all: () => presentOf(folder().files()),
		listed: async () => presentOf(await folder().refresh()),
		refusal({ state, wake }) {
			if (state !== "parked" || wake === undefined) return undefined;
			return readStamped(refusals, refusedWakePath(wake), () =>
				readRefusedWake(wake),
			);
		},
		forget(session) {
			const path = file(session);
			try {
				writes.now(path, null);
			} catch {
				// Left for the next sweep, as removeQuietly leaves it.
			}
			folder().drop(path);
		},
		// A presence is current while its peer is, so only what a publish
		// staged and never renamed is old here, and a file no reader can
		// read, which the census never lists and so never forgets; ended
		// peers are forgotten.
		expire(before) {
			removeStaged(dir, before);
			for (const { path, stamp } of unreadable(dir, before)) {
				// A publish renamed over it before this re-stat is a live
				// writer's, so it is kept. One landing between the re-stat
				// and the unlink is still lost: the race is narrowed, not
				// closed, since nothing unlinks a path only at one inode.
				if (stampOf(path) !== stamp) continue;
				removeQuietly(path);
				folder().drop(path);
			}
		},
		settle: () => writes.settle(),
	};
}

/**
 * One session's presence as its file under `dir` says it now, read off
 * the thread; nothing where there is none or it can't be read.
 */
export function presenceOf(
	dir: string,
	session: string,
): Promise<Presence | undefined> {
	return readOff(join(dir, presenceFileName(session)));
}

/**
 * Rewrite one session's presence file now, as `change` makes what it says,
 * for a holder speaking for a session whose own pi can't: a host whose
 * child ended, or that wakes one (parked.ts). Read and written on the
 * thread, past any host's mirror, so it lands before whatever the holder
 * does next, a child's own first publish among it. Answers what it wrote;
 * nothing where there is no presence, or `change` leaves it as it is.
 */
export function rewritePresence(
	dir: string,
	session: string,
	change: (presence: Presence) => Presence | undefined,
): Presence | undefined {
	const path = join(dir, presenceFileName(session));
	const now = read(path);
	if (now === undefined) return undefined;
	const next = change(now);
	if (next === undefined) return undefined;
	writeWhole(path, JSON.stringify(next));
	return next;
}

/** Presence files, as a folder of them is read or mirrored. */
const PRESENCE_FILES: MirroredFiles<Presence> = {
	suffix: ".json",
	read,
	readOff,
	feed(dir, events) {
		// `PI_PRESENCE_FEED=off` reads the folder, should the node's word
		// ever be doubted, without stopping the node.
		if (process.env.PI_PRESENCE_FEED === "off") return undefined;
		if (dir !== nodesPresenceFolder()) return undefined;
		const socket = homeNodeSocket();
		// No node named yet, as before one first runs: lost, so asked again.
		if (socket === undefined) return endedAtOnce(events);
		return watchSessions(
			socket,
			{
				nameOf: presenceFileName,
				parse(presence) {
					try {
						return presenceFrom(presence);
					} catch {
						// Not a presence this reader knows: none, as a torn file gives.
						return undefined;
					}
				},
			},
			events,
		);
	},
};

/** A feed that ends as soon as it is asked, for a node not yet named. */
function endedAtOnce(events: FeedEvents<Presence>): Feed {
	let closed = false;
	queueMicrotask(() => {
		if (!closed) events.ended();
	});
	return {
		close() {
			closed = true;
		},
	};
}

/** A session's presence file's name, by its id. */
export function presenceFileName(session: string): string {
	return `${session.replace(/[^A-Za-z0-9-]/g, "_")}.json`;
}

/**
 * The presence folder the machine's node follows, which is the home
 * realm's: none for a session of another realm, whose node may follow
 * a folder of its own, so its mirror reads its folder itself.
 */
function nodesPresenceFolder(): string | undefined {
	const home = everyRealmsDir("state", "mesh-workflow")[0];
	return home !== undefined && stateDir("mesh-workflow") === home
		? join(home, "presence")
		: undefined;
}

/** Presence's mirror of each folder, one for each copy of this module. */
const mirrored = folderMirrors(PRESENCE_FILES);

/** A presence file the sweep judged unreadable, and its stat as judged. */
interface Judged {
	readonly path: string;
	readonly stamp: string;
}

/**
 * What a file's stat says of which file it is and when it last changed,
 * or nothing once it is gone: a publish renames a new file over the
 * path, which changes it.
 */
function stampOf(path: string): string | undefined {
	try {
		const { ino, mtimeMs, size } = statSync(path);
		return `${ino}:${mtimeMs}:${size}`;
	} catch {
		// Gone, or not ours to stat: nothing to judge or remove.
		return undefined;
	}
}

/**
 * The presence files in a folder untouched since `before` whose text was
 * read and holds no presence: torn, or refused at the read boundary.
 * Only what was read is judged, so a read that failed (too many open
 * files, a permission, a disk error) keeps the file: an idle or parked
 * peer's presence can go untouched for longer than `before` while its
 * peer is still on the mesh, and it publishes only what changed. Each is
 * stamped as judged, so a publish landing after keeps it.
 */
function unreadable(dir: string, before: number): Judged[] {
	let files: string[] = [];
	try {
		files = readdirSync(dir).filter((file) => file.endsWith(".json"));
	} catch {
		// No folder yet: nothing in it to read.
		return [];
	}
	return files.flatMap((file) => {
		const path = join(dir, file);
		const stamp = stampOf(path);
		if (stamp === undefined || touchedAt(path) >= before) return [];
		let text: string;
		try {
			text = readFileSync(path, "utf8");
		} catch {
			// A read that failed says nothing of what the file holds.
			return [];
		}
		return holdsNoPresence(text) ? [{ path, stamp }] : [];
	});
}

/** Whether a presence file's text, as read, holds no presence. */
function holdsNoPresence(text: string): boolean {
	try {
		return parsed(text) === undefined;
	} catch {
		// Torn: no reader can parse it.
		return true;
	}
}

/** A presence as its file's text says it, or nothing. */
const parsed = (text: string) => presenceFrom(JSON.parse(text));

function read(path: string): Presence | undefined {
	try {
		return presenceFrom(JSON.parse(readFileSync(path, "utf8")));
	} catch {
		return undefined;
	}
}

async function readOff(path: string): Promise<Presence | undefined> {
	try {
		return presenceFrom(JSON.parse(await readFileOff(path, "utf8")));
	} catch {
		// Gone or torn since it was listed: no presence to read.
		return undefined;
	}
}

/** Whether a value read from a presence file is a terminal handle. */
function isTerminalHandle(value: unknown): value is TerminalSessionHandle {
	if (typeof value !== "object" || value === null) return false;
	const one = value as Record<string, unknown>;
	return (
		typeof one.driverId === "string" &&
		typeof one.kind === "string" &&
		typeof one.hostId === "string" &&
		typeof one.value === "string" &&
		(one.scope === undefined || typeof one.scope === "string")
	);
}

/**
 * The most groups or joined groups a presence may name, each printed
 * a line of its own; the most any on equilibrius named on 23 November
 * was 20. Past it the rest are dropped where it is read, so a join
 * past it is refused (`joinRefused`).
 */
export const MOST_GROUPS = 64;

/**
 * Why a peer in these groups may not join one more: `heard` when it is
 * full but hears the group already through a part of it it is in, so
 * it is not told to make room for what it has.
 */
export type JoinRefusal = "unjoinable" | "full" | "heard";

/**
 * Why a peer in `groups` may not join `group`, or nothing when it may:
 * a group it can't join, or one more past `MOST_GROUPS`, which a
 * presence would drop where it is read, so it would be heard by none.
 * Every join goes through this, whether by mesh_join, a send or an
 * invite, so none goes round it.
 */
export function joinRefused(
	groups: readonly string[],
	group: string,
): JoinRefusal | undefined {
	if (!isJoinable(group)) return "unjoinable";
	if (groups.includes(group) || groups.length < MOST_GROUPS) return undefined;
	return hears(groups, group) ? "heard" : "full";
}

/**
 * The groups of `joined` a peer in `scopes` keeps, so the two together
 * name at most `MOST_GROUPS`. A scope comes of a quest loaded or a tree
 * gained, at a refresh no join is asked about, so a full peer gaining
 * one lets go of the joined groups that sort last rather than have its
 * presence drop whatever sorts last, as often its quest's own scope.
 * A joined group that is also a scope costs no room.
 */
export function joinedWithin(
	scopes: readonly string[],
	joined: readonly string[],
): string[] {
	const scoped = new Set(scopes);
	const room = Math.max(0, MOST_GROUPS - scoped.size);
	const kept = new Set(
		[...joined]
			.filter((group) => !scoped.has(group))
			.sort()
			.slice(0, room),
	);
	return joined.filter((group) => scoped.has(group) || kept.has(group));
}

/** The set-aside groups named in `roomToJoin`; the rest are counted. */
const ROOM_NAMES = 3;

/**
 * What a peer in the most groups does to join one more, holding
 * `setAside`, as words after "so": each leave gives its room to the
 * set-aside group that sorts first (`joinedWithin`), so it leaves one
 * more than it holds aside.
 */
export function roomToJoin(setAside: readonly string[]): string {
	if (setAside.length === 0) {
		return "leave one it no longer works on with mesh_leave";
	}
	const named = setAside.slice(0, ROOM_NAMES).join(", ");
	const more = setAside.length - ROOM_NAMES;
	const aside = more > 0 ? `${named} and ${more} more` : named;
	return `leave ${setAside.length + 1} of the groups it joined and no longer works on with mesh_leave, set aside or not, since those it set aside (${aside}) take any room first`;
}

/**
 * What a peer holding `setAside` does to hear `group` again, one of
 * them, as words after "so": set-aside groups come back in sort order,
 * so each leave of a group it hears makes room for one, and each leave
 * of one set aside before it takes one from the line ahead.
 */
export function roomToBringBack(
	setAside: readonly string[],
	group: string,
): string {
	const leaves = Math.max(setAside.indexOf(group), 0) + 1;
	const which = leaves === 1 ? "one of the groups" : `${leaves} of the groups`;
	return `leave ${which} it joined and no longer works on with mesh_leave, heard or set aside before it, and it comes back by itself`;
}

/**
 * Whether a group a presence names is one a group is named as, read
 * back to itself by `groupNamed` (`#harness`, `#quest/wcjqsg`,
 * `@5GV2AH`), so none starts a line or forges a field: the shape held
 * to rather than a list of breaks, which can't hold, as mesh_groups
 * already lists them. All 555 groups and joined groups on equilibrius's
 * presences on 24 November read back so. And no longer than a group
 * runs, so none floods the line it is on.
 */
function isGroupShaped(group: string): boolean {
	return group.length <= MOST_GROUP_CHARS && groupNamed(group) === group;
}

/** The groups a presence names that may be printed, at most `MOST_GROUPS`. */
function groupsShaped(groups: readonly string[]): string[] {
	return groups.filter(isGroupShaped).slice(0, MOST_GROUPS);
}

/**
 * A presence's `signsSince` when it reads as a time, written the one way
 * so comparing two as text compares them as times: anything else, which
 * would otherwise win or lose every tie as text, counts as no time.
 */
function signsSinceOf(value: unknown): { signsSince?: string } {
	const signsSince = zonedTimeOf(value);
	return signsSince === undefined ? {} : { signsSince };
}

/** When a presence says it last changed, where it says a time. */
function changedOf(value: unknown): { changed?: string } {
	const changed = zonedTimeOf(value);
	return changed === undefined ? {} : { changed };
}

/**
 * What a presence says of a pause: that it was paused as it parked,
 * and the cell whose steer holds it, read only as an address and only
 * while it is paused, by its state or as it parked.
 */
function pauseOf(
	one: Record<string, unknown>,
): Pick<Presence, "paused" | "pausedBy"> {
	const asParked = one.state === "parked" && one.paused === true;
	if (!(asParked || one.state === "paused")) return {};
	const by = one.pausedBy;
	return {
		...(asParked ? { paused: true as const } : {}),
		...(typeof by === "string" && isAddress(by)
			? { pausedBy: by.toUpperCase() }
			: {}),
	};
}

/** Presence read from outside, or nothing when it is not one. */
export function presenceFrom(value: unknown): Presence | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const one = value as Record<string, unknown>;
	const strings = (list: unknown): list is string[] =>
		Array.isArray(list) && list.every((item) => typeof item === "string");
	if (
		typeof one.session !== "string" ||
		!strings(one.addresses) ||
		!strings(one.groups)
	) {
		return undefined;
	}
	// The one boundary every reader of a peer comes through: each prints
	// what a presence says as it stands, so what would start a line of its
	// own goes here. Every address (its own, and the orchestration it is
	// in or heads) is held to an address's shape, and none is the
	// person's or the machine's name, which no session is minted with and
	// which every reader would otherwise turn away on its own; one that
	// named addresses and kept none is no peer, and one that named none,
	// as a paused presence may, prints nothing forged and stays. A group
	// is one token, and the free text a listing prints is said on one
	// line. The shape guards printing, not identity: a well-shaped address
	// another process wrote still reads as whoever it names.
	const addresses = one.addresses.filter(isAddress);
	if (one.addresses.length > 0 && addresses.length === 0) return undefined;
	// A session that says it runs in a host shares that host's process,
	// its owner. Read without a host and a conversation it would be a pi
	// of its own, ended by signalling the whole host and counted as one
	// process with every conversation there, so it is no peer to read
	// (round 000008 on #2802, A). A session on another machine is judged
	// and ended only by its own node, so nothing here reaches its process:
	// it stays a peer, read with no owner, rather than leaving every group
	// and send because this version can't read its host (round 000014 on
	// #2803, A).
	const elsewhere = typeof one.machine === "string" && one.machine !== "";
	// A null host part says none, as it always has (F1 of the same round).
	const hostUnread =
		one.hosted !== undefined && one.hosted !== null && !hostedFrom(one.hosted);
	if (hostUnread && !elsewhere) return undefined;
	const shaped = (value: unknown): value is string =>
		typeof value === "string" && isAddress(value);
	const said = (value: unknown): string | undefined =>
		typeof value === "string" ? oneLine(value) : undefined;
	const title = said(one.title);
	const quest = said(one.quest);
	const step = said(one.step);
	return {
		session: one.session,
		addresses,
		groups: groupsShaped(one.groups),
		...(strings(one.joined) ? { joined: groupsShaped(one.joined) } : {}),
		...(stopsFrom(one.stops).length > 0 ? { stops: stopsFrom(one.stops) } : {}),
		worksOn: said(one.worksOn) ?? "",
		owns: strings(one.owns) ? one.owns : [],
		...(quest !== undefined ? { quest } : {}),
		...signsSinceOf(one.signsSince),
		// A stub says its state and never whether a run is under way, which
		// its state says for it.
		busy:
			one.busy === true ||
			(one.busy === undefined &&
				typeof one.relayedFrom === "string" &&
				oneLine(one.relayedFrom) !== "" &&
				one.state === "busy"),
		...(isPeerState(one.state) ? { state: one.state } : {}),
		...pauseOf(one),
		...(typeof one.since === "string" ? { since: one.since } : {}),
		...changedOf(one.changed),
		...(step !== undefined ? { step } : {}),
		...(wantFrom(one.wants) ? { wants: wantFrom(one.wants) } : {}),
		...(eventsFrom(one.events).length > 0
			? { events: eventsFrom(one.events) }
			: {}),
		...(treesFrom(one.trees).length > 0 ? { trees: treesFrom(one.trees) } : {}),
		...refusesRoomsSaid(one.refusesRooms),
		...(landingsFrom(one.landings).length > 0
			? { landings: landingsFrom(one.landings) }
			: {}),
		...(isOwner(one.owner) && !hostUnread
			? { owner: keepTicks(one.owner) }
			: {}),
		...(hostedFrom(one.hosted) ? { hosted: hostedFrom(one.hosted) } : {}),
		...(title !== undefined ? { title } : {}),
		...(isTerminalHandle(one.terminal) ? { terminal: one.terminal } : {}),
		...(shaped(one.orchestratedBy)
			? { orchestratedBy: one.orchestratedBy }
			: {}),
		...(shaped(one.orchestrates) ? { orchestrates: one.orchestrates } : {}),
		...(shaped(one.stewardedBy) ? { stewardedBy: one.stewardedBy } : {}),
		...(typeof one.workspace === "string" && one.workspace !== ""
			? { workspace: one.workspace }
			: {}),
		...(typeof one.machine === "string" && one.machine !== ""
			? { machine: one.machine }
			: {}),
		// On one line before it is asked whether it says anything: one made
		// only of breaks names no machine, and its record is no stub.
		...(typeof one.relayedFrom === "string" && oneLine(one.relayedFrom) !== ""
			? { relayedFrom: oneLine(one.relayedFrom) }
			: {}),
		...(isQuestInfo(one.questInfo) ? { questInfo: one.questInfo } : {}),
		...(isDoing(one.doing) ? { doing: one.doing } : {}),
		...(typeof one.cwd === "string" ? { cwd: one.cwd } : {}),
		...(typeof one.wake === "string" && one.wake !== ""
			? { wake: one.wake }
			: {}),
		...(typeof one.boot === "string" && one.boot !== ""
			? { boot: one.boot }
			: {}),
		...(typeof one.ended === "string" && one.ended !== ""
			? { ended: one.ended }
			: {}),
		...(typeof one.repo === "string" ? { repo: one.repo } : {}),
		...(standingFrom(one.wanting).length > 0
			? { wanting: standingFrom(one.wanting) }
			: {}),
		...(isStepDetail(one.stepDetail) ? { stepDetail: one.stepDetail } : {}),
		...(isUsage(one.usage) ? { usage: one.usage } : {}),
		...waitsSaid(one.waits),
		...stripSaid(one.strip),
		...footerSaid(one.footer),
		...personSaid(one.person),
		...looksSaid(one.looks),
		...codeSaid(one.code),
		...(movingFrom(one.moving) ? { moving: movingFrom(one.moving) } : {}),
		...(moveOffFrom(one.moveOff) ? { moveOff: moveOffFrom(one.moveOff) } : {}),
		...(typeof one.driven === "boolean" ? { driven: one.driven } : {}),
		...(one.ownWindow === true ? { ownWindow: true as const } : {}),
		...screenSaid(one.screen),
		...(isFenceKind(one.fence) ? { fence: one.fence } : {}),
		...stepsSaid(one.carryFailedSteps),
		...(isPresenceLeases(one.leases)
			? { leases: { background: one.leases.background } }
			: {}),
		...standingAtTop(one.standsAtTop),
		...subjectsSaid(subjectsOf([], declaredSubjects(one.subjects))),
		...servesSaid(servedFrom(one.serves)),
		...lineageSaid(
			isRecord(one.lineage) ? splitFromOf(one.lineage.split_from) : undefined,
		),
		...sharesSaid(one.shares),
		at: typeof one.at === "string" ? one.at : "",
	};
}

/**
 * The jobs a presence says it waits on, each held to a wait's shape
 * with its label on one line and only the times that read as times, or
 * nothing when none is well formed.
 */
function waitsSaid(value: unknown): { waits?: readonly JobWait[] } {
	if (!Array.isArray(value)) return {};
	const waits = value.filter(isJobWait).map(({ job, label, since, until }) => ({
		job,
		label: oneLine(label),
		...(readsAsTime(since) ? { since } : {}),
		...(readsAsTime(until) ? { until } : {}),
	}));
	return waits.length > 0 ? { waits } : {};
}

/** Whether a wait's time is one a reader can place. */
function readsAsTime(time: string | undefined): time is string {
	return time !== undefined && Number.isFinite(Date.parse(time));
}

/** Whether a value is one of the fence kinds a presence says. */
function isFenceKind(value: unknown): value is FenceKind {
	return value === "none" || value === "fence" || value === "strict";
}

/** The most failed-carry steps a presence is read as naming. */
const MOST_STEPS = 16;

/**
 * The failed-carry steps a presence names: its strings, each a short
 * word of letters, digits and dashes, and no field where none is.
 */
function stepsSaid(value: unknown): { carryFailedSteps?: string[] } {
	if (!Array.isArray(value)) return {};
	const steps = value
		.filter(
			(one): one is string =>
				typeof one === "string" && /^[a-z0-9-]{1,32}$/.test(one),
		)
		.slice(0, MOST_STEPS);
	return steps.length > 0 ? { carryFailedSteps: steps } : {};
}

/** Whether a value says what a harness leases. */
function isPresenceLeases(value: unknown): value is PresenceLeases {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { background?: unknown }).background === "boolean"
	);
}

/**
 * The hosted conversation a presence names, read field by field: the
 * host and conversation make it, and an opening time or window words
 * this version can't read are passed over alone. Dropping the whole
 * part for one bad extra would leave only the owner, the shared host's
 * process, for an ending to signal.
 */
function hostedFrom(value: unknown): Presence["hosted"] {
	if (typeof value !== "object" || value === null) return undefined;
	const { host, conversation, openedAt, view } = value as Record<
		string,
		unknown
	>;
	if (typeof host !== "string" || host === "") return undefined;
	if (typeof conversation !== "string" || conversation === "") {
		return undefined;
	}
	return {
		host,
		conversation,
		...(typeof openedAt === "number" && Number.isFinite(openedAt)
			? { openedAt }
			: {}),
		...(isWords(view) ? { view } : {}),
	};
}

/** Whether a value is a non-empty list of words. */
function isWords(value: unknown): value is readonly string[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every((word) => typeof word === "string")
	);
}

/**
 * The wants a presence lists, then its senses, skipping any this
 * version can't read.
 */
function standingFrom(value: unknown): (StandingWant | Sense)[] {
	if (!Array.isArray(value)) return [];
	const wants = value.flatMap((one) => {
		const want = wantFrom(one);
		const forPerson = (one as { forPerson?: unknown } | null)?.forPerson;
		return want && typeof forPerson === "boolean"
			? [{ ...want, forPerson }]
			: [];
	});
	return [...wants, ...sensesIn(value)];
}

function isQuestInfo(value: unknown): value is QuestInfo {
	if (typeof value !== "object" || value === null) return false;
	const { id, title, short, status } = value as Record<string, unknown>;
	return [id, title, short, status].every((one) => typeof one === "string");
}

/**
 * Quest READMEs, each parsed again only once it changes. Every peer
 * works out its presence from its quest and each parent's on every
 * refresh, and orchestrators' front matter runs to tens of kilobytes
 * of YAML: on 11 November an idle pi allocated 35 MB in 90 s parsing
 * READMEs that hadn't changed. Only what a peer shows of each is kept.
 */
const readmes = parsedFiles(shownReadme);

/**
 * Whether the quest `quest` under `quests` has ended, concluded or
 * retired. A quest whose README can't be read hasn't, since it may only
 * be being written.
 */
export function questEnded(quests: string, quest: string): boolean {
	return isSealedStatus(parsedReadme(quests, quest)?.frontMatter.status);
}

/**
 * Whether the quest `quest` under `quests` keeps its words home: its
 * README says so, or stands and can't be read as one, as its node
 * takes it to be. One with no README here does not.
 */
export function questKeptHome(quests: string, quest: string): boolean {
	const parsed = parsedReadme(quests, quest);
	if (parsed) return parsed.home === true;
	return existsSync(join(quests, quest, "README.md"));
}

/**
 * The README of `id`, a quest above `quest`: the quests root's, or
 * where none stands there and a carry brought `quest` here, the copy
 * it laid beside the scratches (internal/quest/workspace/above.ts).
 */
function readmeAbove(
	records: QuestRecords,
	quest: string,
	id: string,
): ReturnType<typeof readmes> {
	const { above } = records;
	const found = readmeFor(
		records.quests,
		id,
		above === undefined ? undefined : { workspaces: above, quest },
	);
	try {
		return readmes(found.path);
	} catch {
		// A quest whose README can't be read works out as no quest.
		return undefined;
	}
}

function parsedReadme(
	quests: string,
	quest: string,
): ReturnType<typeof readmes> {
	try {
		return readmes(join(quests, quest, "README.md"));
	} catch {
		// A quest whose README can't be read works out as no quest.
		return undefined;
	}
}

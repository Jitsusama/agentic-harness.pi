/**
 * What every mesh tool acts through: the session's place on the mesh,
 * the peers standing on it, and how a tool answers and tells a peer.
 */

import type { QueueRecord } from "../../../lib/internal/priority/folder.ts";
import type { TickedOwner } from "../../../lib/internal/process-ticks.ts";
import { answeringTo } from "../../../lib/mesh/address.ts";
import type { CrossAnswer, Crossing } from "../../../lib/mesh/flow.ts";
import type { GoneElsewhere } from "../../../lib/mesh/gone-elsewhere.ts";
import { homeOf } from "../../../lib/mesh/group.ts";
import type { Board } from "../../../lib/mesh/lease.ts";
import {
	type Census,
	census,
	type HeldAsk,
} from "../../../lib/mesh/liveness.ts";
import { type Message, senderIdentity } from "../../../lib/mesh/message.ts";
import type { NeedAsked, NeedRecord } from "../../../lib/mesh/need-route.ts";
import type { Tie } from "../../../lib/mesh/node.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import type { Presence, Presences } from "../../../lib/mesh/presence.ts";
import type { Served } from "../../../lib/mesh/receptor.ts";
import type { Judge } from "../../../lib/mesh/routing.ts";
import type { Transport } from "../../../lib/mesh/transport.ts";
import type { DoneProbes } from "../../../lib/orchestration/done-acts.ts";
import type { Waiting } from "../wait.ts";

/** What the tools act through, once the session has started. */
export interface Local {
	readonly peer: Peer;
	readonly transport: Transport;
	readonly presences: Presences;
	/** The leases every peer holds (see lib/mesh/lease.ts). */
	readonly board: Board;
	/** The classifier, for routing a message that names no group. */
	readonly route?: Judge;
	/** The machine queue's jobs, while some session keeps it. */
	readonly queue?: () => QueueRecord["jobs"] | undefined;
	/** The realms the node lets this one send to (see lib/mesh/flow.ts). */
	readonly flows?: () => Promise<readonly string[]>;
	/** This peer's ties, strongest first, as the node keeps them (lib/mesh/node.ts). */
	readonly ties?: () => Promise<readonly Tie[] | undefined>;
	/**
	 * The hub from use this peer keeps, if it still holds as the peer
	 * stands now (see `keepHub` in above.ts), for a send whose own find
	 * the node left unfinished, with that find's census judging who is
	 * live.
	 */
	readonly keptHub?: (gone: readonly string[]) => string | undefined;
	/**
	 * Tell the hub this peer keeps that a send's own find heard the node
	 * answer, so a keeping backed off from a node that was down finds its
	 * hub now rather than at its next wait.
	 */
	readonly nodeAnswered?: () => void;
	/**
	 * Find the live cell that works on a need, over the node's hubs and
	 * ties, and keep where it went (lib/mesh/need-route.ts); nothing when
	 * no node answers. `live` names every present cell, those that stopped
	 * this peer among them, since a need goes to its fit alone and may be
	 * found through one. `stopped` is always said, as it alone keeps such a
	 * cell from being taken or named as ended.
	 */
	readonly need?: (
		asked: NeedAsked,
		live: (address: string) => boolean,
		stopped: (address: string) => boolean,
	) => Promise<NeedRecord | undefined>;
	/**
	 * Which messages the node serves, which vouches for one under a
	 * receptor's name (lib/mesh/receptor.ts). Without it, none is vouched.
	 */
	readonly served?: Served;
	/**
	 * One message as it lies, a receptor's name and all, for a reader that
	 * vouches for what it shows, read off the thread. Without it,
	 * `transport` reads it.
	 */
	readonly asWrittenOff?: (id: string) => Promise<Message | undefined>;
	/**
	 * The messages the session's own log holds (tools/logged.ts), read
	 * only for a send naming one the folder lacks, as a session carried
	 * here from the machine that holds it does. Without it, such a send
	 * answers and replaces nothing.
	 */
	readonly logged?: () => readonly Message[];
	/** Hand a message to the node to send into another realm. */
	readonly cross?: (crossing: Crossing) => Promise<CrossAnswer>;
	/** Note a message this peer sent, so it is never handed back to it. */
	sent(message: Message): void;
	/**
	 * Ask the person to confirm ending another peer's hold on their word:
	 * why it may not be sent, or nothing once it may (see end-hold.ts).
	 */
	confirmEnd?(hold: Message, text: string): Promise<string | undefined>;
	/** Where what waits on the person is kept (see wait.ts). */
	readonly waiting?: Waiting;
	/** Where what sessions point the person at is kept (lib/mesh/looks/looks.ts). */
	readonly looks?: string;
	/** Where the quests' folders are, for a line in a quest's harness log. */
	readonly quests?: string;
	/**
	 * Whether this machine is a room, one whose node serves its sessions
	 * through a worker socket and whose folders no launcher reads, as the
	 * session's own environment names it: there a send to the person is
	 * told a look, not mesh_wait, for its next ask (`personRead`).
	 */
	readonly onARoom?: boolean;
	/** Where the asks opened for looks and to-dos are kept until closed (lib/mesh/asks-kept.ts). */
	readonly asks?: string;
	/** Where each group's bearing is kept on this machine (lib/mesh/bearing.ts). */
	readonly bearings?: string;
	/**
	 * What this session remembers of telling its asks for as long as it
	 * runs (tools/ask.ts): whose turn it is to tell of each thing, so a
	 * tool and the minute's pass never tell of one inside each other,
	 * and which lines went, so none is said twice where its record
	 * couldn't be kept or forgotten.
	 */
	readonly asksRun?: {
		readonly turns: Map<string, Promise<unknown>>;
		readonly went: Set<string>;
	};
	/**
	 * The session on a linked machine that went by an address and has
	 * gone, as the node keeps it (lib/mesh/gone-elsewhere.ts); without it,
	 * none is known to have gone.
	 */
	readonly goneElsewhere?: (address: string) => GoneElsewhere | undefined;
	/**
	 * Wait out a presence's blink, before a send reads the folder again
	 * for an address no presence names. Given only where a node keeps
	 * the presence folder, which takes a file away and makes it again
	 * while its session lives; without it a send reads the folder once.
	 */
	readonly blinkWait?: () => Promise<void>;
	/**
	 * An answer to the question with this id was refused, its asker gone,
	 * so that asking of it is not counted (lib/mesh/owed.ts).
	 */
	readonly refused?: (id: string) => void;
	/** Ask a session's process to end; pi's own SIGTERM by default. */
	readonly endProcess?: EndProcess;
	/** Ask a parked session's holder to wake it; whether it was parked. */
	readonly wakeParked?: (session: string, why: string) => boolean;
	/**
	 * How mesh_end finds a session's log and how long it waits there for
	 * its necromass line (see end.ts); this machine's pi store by default.
	 */
	readonly ownWords?: {
		readonly logOf: (session: string) => string | undefined;
		readonly waitMs?: number;
		readonly lookMs?: number;
	};
	/** Whether a host is bringing a conversation back as it starts again; its roster by default. */
	readonly heldAsk?: HeldAsk;
	/**
	 * The records that say whether an act of the person's hands is done
	 * (lib/orchestration/done-acts.ts); none, and nothing is judged.
	 */
	readonly doneProbes?: DoneProbes;
}

/**
 * Asks the process a presence names to end, once it is sure it is that
 * one, saying `by` asked, for a host's journal.
 */
export type EndProcess = (
	owner: TickedOwner,
	by: string,
) => Promise<"ended" | "gone" | "unsure">;

export type Answer = ReturnType<typeof answer> & {
	/** Set where the call failed, so pi reports the tool's error and not its answer. */
	readonly isError?: true;
};

/**
 * Every peer, answering only to its own addresses, sorted by whether
 * it is still on the mesh, and whether a restarting host is bringing it
 * back as mesh_end asks.
 */
export function peers(
	at: Pick<Local, "presences" | "heldAsk">,
): Promise<Census> {
	return censusOf(at.presences.all(), at);
}

/**
 * Every peer as {@link peers} answers them, the folder read afresh: a
 * host answers `all()` from a mirror that may be a second old.
 */
export async function peersAfresh(
	at: Pick<Local, "presences" | "heldAsk">,
): Promise<Census> {
	return censusOf(await at.presences.listed(), at);
}

function censusOf(
	everyone: readonly Presence[],
	at: Pick<Local, "heldAsk">,
): Promise<Census> {
	return census(
		everyone.map((one) => ({
			...one,
			addresses: answeringTo(one, everyone),
		})),
		undefined,
		undefined,
		undefined,
		at.heldAsk,
	);
}

/** Say something to one peer's home group, as the mesh itself would. */
export function tell(at: Local, address: string, text: string): void {
	const message = at.transport.send({
		from: at.peer.signature,
		to: [homeOf(address)],
		intent: "fyi",
		text,
		...senderIdentity(),
	});
	at.sent(message);
}

export function answer(text: string, details: unknown = {}) {
	return { content: [{ type: "text" as const, text }], details };
}

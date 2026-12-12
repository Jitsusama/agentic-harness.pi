/**
 * The mesh in a subagent: its parent's hands (see lib/mesh/hand.ts).
 *
 * Every peer registers this extension with the fleet, which loads it
 * into each subagent it starts, isolated ones included. Here it claims
 * on the board, as the parent's, the files the subagent changes and the
 * heavy work it runs, and tells it of the holds that reach its parent:
 * as it starts, as each hold begins and ends, and once more before any
 * heavy command while one stands. It gives the subagent no tool, no
 * address and no messages of its own: the one line it says, to a peer
 * its work overlaps, is its parent's, and on a room it is laid for
 * the parent to say (lib/mesh/hand-lines.ts).
 */

import { join } from "node:path";
import {
	type ExtensionAPI,
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import {
	hosted,
	sessionCwd,
	sessionEnv,
} from "../../lib/core/session/index.ts";
import { machineBooted } from "../../lib/internal/machine/booted.ts";
import { kindOf, whatOf } from "../../lib/internal/priority/queue.ts";
import { whereItRuns } from "../../lib/internal/priority/send.ts";
import { onTurnEnd } from "../../lib/internal/session/turn-end.ts";
import { onJobFinished } from "../../lib/jobs/index.ts";
import {
	handIn,
	holdsReaching,
	type StandingHold,
} from "../../lib/mesh/hand.ts";
import { HAND_LINES, layLine } from "../../lib/mesh/hand-lines.ts";
import {
	createBoard,
	LEASE_KINDS,
	type OwnLeases,
	ownLeases,
	RUN_KINDS,
} from "../../lib/mesh/lease.ts";
import { clock, shortId } from "../../lib/mesh/message.ts";
import { createPresences } from "../../lib/mesh/presence.ts";
import { heedingNoReceptor } from "../../lib/mesh/receptor.ts";
import { toldIn } from "../../lib/mesh/told.ts";
import {
	folderTransport,
	stamped,
	type Transport,
} from "../../lib/mesh/transport.ts";
import { HAND_LEASES, handBoard } from "../../lib/mesh/worker-held-leases.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";
import { keptByAnother } from "../../lib/mesh/worker-tidies.ts";
import { inItsWords, NOTED } from "./delivery.ts";
import { type MeshPaths, machinePaths, registerHands } from "./index.ts";
import {
	createCallNotes,
	createHeavyCalls,
	createLeasing,
	heavySaid,
	type Leaser,
	queueKept,
} from "./leases.ts";

/** How a hand asks the peers it overlaps: through its parent. */
const ASKING = "say so in your answer, for the session that started you";

/** The extension, as a subagent's hands on the mesh at these paths. */
export function meshHand(
	paths: MeshPaths = machinePaths(),
	env: NodeJS.ProcessEnv = hosted() ? sessionEnv().snapshot() : process.env,
) {
	return (pi: ExtensionAPI) => {
		const hand = handIn(env);
		if (!hand) return;
		// A subagent's own fleet works for the same peer.
		registerHands(pi.events);
		// A hand never asks the node, so a message under a receptor's name,
		// a planted hold above all, reads to it as nothing.
		const messagesDir = join(paths.mesh, "messages");
		const { transport: kept } = heedingNoReceptor(folderTransport(messagesDir));
		// On a room the messages folder is the node's: what a hand would
		// say is laid beside it, for its peer to say on its own connection.
		const transport: Transport = {
			...kept,
			send(draft) {
				if (!(workerSocket(env) !== undefined && keptByAnother(messagesDir))) {
					return kept.send(draft);
				}
				try {
					layLine(join(paths.mesh, HAND_LINES), hand.session, draft);
				} catch {
					// The line is lost; the hand still holds back and says the
					// overlap in its answer, which a throw here would skip.
				}
				return stamped(draft);
			},
		};
		const presences = createPresences(join(paths.mesh, "presence"));
		// On a room the leases folder is the node's: a hand keeps its own
		// beside it, for its peer to say (lib/mesh/worker-held-leases.ts).
		const leasesDir = join(paths.mesh, "leases");
		const board = handBoard(
			createBoard(leasesDir),
			createBoard(join(paths.mesh, HAND_LEASES)),
			hand.session,
			() => workerSocket(env) !== undefined && keptByAnother(leasesDir),
		);
		let own: OwnLeases | undefined;

		/** The parent, as leasing stands it in for this hand. */
		const parent = (): Leaser | undefined => {
			const presence = presences.of(hand.of);
			const signature = presence?.addresses[0];
			return presence && signature
				? { session: hand.of, signature, addresses: presence.addresses }
				: undefined;
		};
		const leasing = createLeasing({
			board,
			presences,
			transport,
			own: () => own,
			peer: parent,
			// Nothing reaches a hand, so nothing it sends needs keeping from it.
			sent: () => {},
			asking: ASKING,
			queueKept: () => queueKept(env),
			// Shared with the peer it works for, so a hand never tells its
			// holder what the peer already has.
			told: toldIn(join(paths.mesh, "told")),
		});
		const say = (content: string) =>
			pi.sendMessage(
				{
					customType: NOTED,
					content,
					display: true,
					details: { messages: [], glanced: [] },
				},
				{ triggerTurn: false },
			);
		const heavyCalls = createHeavyCalls(
			(event) =>
				void leasing
					.heavy(event)
					.then((said) => {
						if (said) say(said);
					})
					// The lease only tells other peers; a board that can't be
					// written must not fail the heavy call it announces.
					.catch(() => {}),
			(command) => `${whatOf(command)}, by a subagent`,
		);
		const callNotes = createCallNotes();

		// The holds this hand was told of, and those a heavy command was
		// stopped for, each once.
		const told = new Set<string>();
		const stoppedFor = new Set<string>();
		const standing = (): StandingHold[] => {
			const presence = presences.of(hand.of);
			if (!presence) return [];
			return holdsReaching(
				board.all(),
				(id) => transport.read(id),
				{ addresses: presence.addresses, groups: presence.groups },
				presence.owner?.pid ?? -1,
				Date.now(),
				machineBooted(),
			);
		};
		/**
		 * What began and ended since the hand was last told, said once; a
		 * hold the hand is told of some other way is not said to begin.
		 */
		const news = (
			holds: readonly StandingHold[],
			saidElsewhere: readonly StandingHold[] = [],
		): string | undefined => {
			for (const { hold } of saidElsewhere) told.add(hold.id);
			const begun = holds.filter(({ hold }) => !told.has(hold.id));
			const over = [...told].filter(
				(id) => !holds.some(({ hold }) => hold.id === id),
			);
			for (const { hold } of begun) told.add(hold.id);
			for (const id of over) told.delete(id);
			const lines = [
				...begun.map(holdBegun),
				...over.map((id) => `The mesh hold [${shortId({ id })}] is over.`),
			];
			return lines.length > 0 ? lines.join("\n\n") : undefined;
		};
		const tell = () => {
			const said = news(standing());
			if (said) say(said);
		};

		pi.on("session_start", async () => {
			own = ownLeases(board, hand.session, Date.now(), hand.of);
		});
		// The holds standing as it starts reach it with its task.
		pi.on("before_agent_start", async () => {
			const said = news(standing());
			return said
				? {
						message: {
							customType: NOTED,
							content: said,
							display: true,
							details: { messages: [], glanced: [] },
						},
					}
				: undefined;
		});
		onTurnEnd(pi, async () => {
			tell();
		});

		// Never throws: pi blocks a tool whose handler fails.
		pi.on(
			"tool_call",
			async (event, called): Promise<ToolCallEventResult | undefined> => {
				try {
					const holds = standing();
					if (isToolCallEventType("bash", event)) {
						// The command as it will run: a VM check bound for the
						// builder is no VM work here, held or leased (send.ts).
						const written = event.input.command;
						const command =
							typeof written === "string"
								? ((await whereItRuns(
										event.toolCallId,
										written,
										sessionCwd(called),
										called?.signal,
									)) ?? written)
								: written;
						const work =
							typeof command === "string" ? kindOf(command) : undefined;
						const unheard = holds.filter(
							({ hold }) => !stoppedFor.has(hold.id),
						);
						const blocked = work && unheard.length > 0;
						const said = news(holds, blocked ? unheard : []);
						if (said) say(said);
						if (work && blocked) {
							for (const { hold } of unheard) stoppedFor.add(hold.id);
							return { block: true, reason: heldBack(unheard, work) };
						}
						if (typeof command === "string") {
							const stopped = callNotes.met(
								event.toolCallId,
								await leasing.rewrite(command, sessionCwd(called)),
							);
							if (stopped) return stopped;
						}
						if (own) heavyCalls.called(event.toolCallId, command);
						return undefined;
					}
					const said = news(holds);
					if (said) say(said);
					const path =
						isToolCallEventType("edit", event) ||
						isToolCallEventType("write", event)
							? event.input.path
							: undefined;
					if (typeof path !== "string" || path === "") return undefined;
					callNotes.met(
						event.toolCallId,
						await leasing.reach(path, sessionCwd(called)),
					);
					return undefined;
				} catch {
					return undefined;
				}
			},
		);
		pi.on("tool_result", async (event) => {
			heavyCalls.answered(event.toolCallId, event.content);
			const content = callNotes.noted(event.toolCallId, event.content);
			return content ? { content } : undefined;
		});
		// A call another handler refused ends with no tool_result.
		pi.on("tool_execution_end", async (event) => {
			heavyCalls.closed(event.toolCallId);
			callNotes.closed(event.toolCallId);
		});
		if (pi.events) {
			onJobFinished(pi.events, ({ toolCallId }) => {
				if (toolCallId !== undefined) heavyCalls.finished(toolCallId);
			});
		}

		pi.on("agent_end", async () => {
			own?.releaseAll(RUN_KINDS);
		});
		pi.on("session_shutdown", async () => {
			own?.releaseAll(new Set(LEASE_KINDS));
			heavyCalls.clear();
		});
	};
}

/** A hold that reaches this hand's parent, as the hand is told of it. */
function holdBegun({ hold }: StandingHold): string {
	return `Mesh hold [${shortId(hold)}] (hold) from ${hold.from} at ${clock(hold)}, which reaches the session that started you:\n\n${inItsWords(hold.text)}\n\nDo not start what it names until it is over; you will be told when it is. If your task cannot go on without it, stop and say so in your answer. You cannot answer on the mesh; the session that started you can.`;
}

/** Why a heavy command waits, once, while holds stand. */
function heldBack(holds: readonly StandingHold[], work: string): string {
	const each = holds.map(
		({ hold, lease }) =>
			`${hold.from} holds [${shortId(hold)}] since ${clock(hold)}, until ${clock({ at: lease.until })} at the latest: "${inItsWords(hold.text)}"`,
	);
	return `Not run yet: this runs ${heavySaid(work)}, and ${each.join("; and ")}. If a hold names this, leave it and say in your answer that it waits on the hold. Running it again goes ahead anyway.`;
}

export default meshHand();

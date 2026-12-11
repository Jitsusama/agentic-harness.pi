/**
 * What the mesh tools see of this peer: its transport, leases and groups,
 * and what follows a message it sends.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
	askWakeForMessage,
	isParked,
} from "../../../lib/internal/session/park.ts";
import { bearingsIn } from "../../../lib/mesh/bearing.ts";
import { cross } from "../../../lib/mesh/crossing.ts";
import { crossAt } from "../../../lib/mesh/flow.ts";
import { goneElsewhere } from "../../../lib/mesh/gone-elsewhere.ts";
import { isCurrent, ownerOf } from "../../../lib/mesh/lease.ts";
import { answeredByName } from "../../../lib/mesh/named-answer.ts";
import { needAt } from "../../../lib/mesh/need-route.ts";
import { nodeSocket, servedAt, tiesAmong } from "../../../lib/mesh/node.ts";
import { wakeParked } from "../../../lib/mesh/parked.ts";
import { questEnded } from "../../../lib/mesh/presence.ts";
import { answeredBy } from "../../../lib/mesh/thread.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";
import {
	liveProbes,
	PROBE_WITHIN_MS,
} from "../../../lib/orchestration/done-acts.ts";
import { slackOfThePerson } from "../../../lib/orchestration/done-acts-slack.ts";
import { confirmEnd } from "../end-hold.ts";
import { queueJobs } from "../leases.ts";
import { asksHeldTrue } from "../tools/asks-true.ts";
import { loggedIn } from "../tools/logged.ts";
import { type Local, registerTools } from "../tools.ts";
import type { Hearing } from "./hearing.ts";
import type { MeshState } from "./mesh.ts";
import type { Waits } from "./waits.ts";

/** How long a send waits before it reads the folder again for an address no presence names. */
const BLINK_WAIT_MS = 300;

/** Register the mesh tools over this peer. */
export function registerLocal(m: MeshState, f: Waits & Hearing) {
	/** Who waits on a hold, by the address each signs with. */
	const waitingOn = (id: string): string[] => {
		const now = Date.now();
		return m.board
			.all()
			.filter((holding) =>
				holding.leases.some(
					(lease) =>
						lease.kind === "wait" &&
						lease.subject === id &&
						isCurrent(lease, now),
				),
			)
			.flatMap((holding) => {
				const address = m.presences.of(ownerOf(holding))?.addresses[0];
				return address ? [address] : [];
			});
	};

	// What this session remembers of telling its asks, while it runs.
	const asksRun = {
		turns: new Map<string, Promise<unknown>>(),
		went: new Set<string>(),
	};

	const local = (): Local | undefined =>
		m.peer
			? {
					peer: m.peer,
					transport: m.transport,
					presences: m.presences,
					board: m.board,
					route: f.routing,
					queue: () => queueJobs(m.env),
					flows: () => m.flows,
					cross: (crossing) => crossAt(nodeSocket(m.env), crossing),
					ties: () =>
						tiesAmong(
							[workerSocket(m.env), nodeSocket(m.env)],
							m.peer?.addresses ?? [],
						),
					onARoom: workerSocket(m.env) !== undefined,
					keptHub: (gone) => m.hub?.current(gone),
					nodeAnswered: () => m.hub?.nodeAnswered(),
					need: (asked, live, stopped) =>
						needAt(nodeSocket(m.env), asked, {
							live,
							stopped,
							keep: m.paths.mesh,
							worker: workerSocket(m.env),
						}),
					served: (ids) => servedAt(nodeSocket(m.env), ids),
					goneElsewhere: (address) => {
						const claims = m.paths.claims;
						return claims ? goneElsewhere(address, claims) : undefined;
					},
					...(m.nodeKeepsPresence()
						? { blinkWait: () => delay(BLINK_WAIT_MS) }
						: {}),
					refused: (id) => m.owing.refused(id),
					asWrittenOff: m.asWrittenOff,
					logged: () => loggedIn(m.ctx?.sessionManager.getBranch?.() ?? []),
					sent: (message) => {
						m.seen.add(message.id);
						// A proposal pays nothing; a reply to one pays what it proposed for.
						for (const re of answeredBy(
							message,
							(id) => m.transport.read(id),
							() => m.peer?.addresses ?? [message.from],
						)) {
							m.owing.paid(re);
						}
						// A line put to an asker that names its question pays it too.
						for (const question of answeredByName(message, {
							find: f.named,
							read: (id) => m.transport.read(id),
							asker: (asked) => f.addressesOf(asked.from),
							sender: () => m.peer?.addresses ?? [message.from],
						})) {
							m.owing.paid(question.id);
						}
						m.awaiting.asked(message, m.peer?.addresses ?? []);
						m.leasing.sent(message);
						f.watchWaits();
						// A parked peer it gives a turn is started again to take it.
						wakeParked(
							message,
							m.presences.all(),
							(id) => m.transport.read(id),
							(session) => isParked(session),
							(session, id) => {
								askWakeForMessage(session, id);
							},
						);
						// A machine hold reaches the machine's other realms too.
						try {
							cross(message, m.crossings, (id) => m.transport.read(id));
						} catch {
							// Sent here already; another realm's mesh that can't be
							// written to misses this one hold, and its holds lapse.
						}
					},
					confirmEnd: (hold, text) =>
						confirmEnd(m.ctx, hold, text, waitingOn(hold.id)),
					doneProbes: liveProbes(
						(command, args) =>
							m.pi.exec(command, args, { timeout: PROBE_WITHIN_MS }),
						slackOfThePerson,
					),
					...(m.paths.looks ? { looks: m.paths.looks } : {}),
					...(m.paths.quests ? { quests: m.paths.quests } : {}),
					asks: join(m.paths.mesh, "asks"),
					bearings: bearingsIn(m.paths.mesh),
					asksRun,
					...(m.waiting ? { waiting: m.waiting } : {}),
				}
			: undefined;
	// A pass that comes while the last still tells is passed over.
	let passing = false;
	m.asksTrue = async (ended) => {
		const at = local();
		if (!at || passing) return;
		passing = true;
		// A quest whose README isn't there can't say whether it ended.
		const known = (quest: string) =>
			existsSync(join(m.paths.quests, quest, "README.md"))
				? ended(quest)
				: undefined;
		try {
			await asksHeldTrue(at, { ended: known });
		} catch {
			// The asks or the looks unreadable now: the next pass reads again.
		} finally {
			passing = false;
		}
	};
	registerTools(
		m.pi,
		local,
		() => m.quiet,
		() => m.paths.looks,
		// Heard in the run's one end handler, beside the rest it settles.
		(run) => m.atRunEnd.push(run),
		() => {
			const folder = m.paths.waiting;
			const quests = m.paths.quests;
			return folder
				? { folder, ended: (quest: string) => questEnded(quests, quest) }
				: undefined;
		},
	);
}

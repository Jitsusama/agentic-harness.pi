/**
 * What the mesh tools see of this peer: its transport, leases and groups,
 * and what follows a message it sends.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	askWakeForMessage,
	isParked,
} from "../../../lib/internal/session/park.ts";
import { cross } from "../../../lib/mesh/crossing.ts";
import { crossAt } from "../../../lib/mesh/flow.ts";
import { goneElsewhere } from "../../../lib/mesh/gone-elsewhere.ts";
import { isCurrent, ownerOf } from "../../../lib/mesh/lease.ts";
import { answeredByName } from "../../../lib/mesh/named-answer.ts";
import { needAt } from "../../../lib/mesh/need-route.ts";
import { nodeSocket, servedAt, tiesAt } from "../../../lib/mesh/node.ts";
import { wakeParked } from "../../../lib/mesh/parked.ts";
import { questEnded } from "../../../lib/mesh/presence.ts";
import { answeredBy } from "../../../lib/mesh/thread.ts";
import {
	liveProbes,
	PROBE_WITHIN_MS,
} from "../../../lib/orchestration/done-acts.ts";
import { slackOfThePerson } from "../../../lib/orchestration/done-acts-slack.ts";
import { untestedCausesFound } from "../../../lib/prose/claims.ts";
import { UNJUDGED } from "../delivery.ts";
import { confirmEnd } from "../end-hold.ts";
import { queueJobs } from "../leases.ts";
import { asksHeldTrue } from "../tools/asks-true.ts";
import { type Local, registerTools } from "../tools.ts";
import type { Hearing } from "./hearing.ts";
import type { MeshState } from "./mesh.ts";
import type { Waits } from "./waits.ts";

/** Register the mesh tools over this peer. */
export function registerLocal(m: MeshState, f: Waits & Hearing) {
	/**
	 * Why the claim check judged nothing, each kind said once a session in
	 * the log, with the first line of what went wrong. Counted only once
	 * written, so a log that refused one line says it at the next send.
	 */
	const unjudged = (why: string, detail?: string) => {
		if (m.unjudgedSaid.has(why)) return;
		try {
			m.pi.appendEntry(
				UNJUDGED,
				detail === undefined ? { why } : { why, detail },
			);
			m.unjudgedSaid.add(why);
		} catch {
			// A log that won't take the line costs it here; the send is judged
			// as far as it was, and the next one tries the line again.
		}
	};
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
					ties: () => tiesAt(nodeSocket(m.env), m.peer?.addresses ?? []),
					keptHub: (gone) => m.hub?.current(gone),
					nodeAnswered: () => m.hub?.nodeAnswered(),
					need: (asked, live, stopped) =>
						needAt(nodeSocket(m.env), asked, {
							live,
							stopped,
							keep: m.paths.mesh,
						}),
					served: (ids) => servedAt(nodeSocket(m.env), ids),
					goneElsewhere: (address) => {
						const claims = m.paths.claims;
						return claims ? goneElsewhere(address, claims) : undefined;
					},
					refused: (id) => m.owing.refused(id),
					asWrittenOff: m.asWrittenOff,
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
					untested: async (text) => {
						try {
							return await untestedCausesFound(
								text,
								m.classifier,
								unjudged,
								// Judged in full by a classifier that answered: a reason
								// that comes back is news again. A send nothing judged, as
								// with the classifier off or no part long enough, clears
								// nothing, nor does one judged only in part.
								() => m.unjudgedSaid.clear(),
							);
						} catch {
							// With no classifier to be had, nothing is judged and the
							// message goes as written.
							return [];
						}
					},
					...(m.paths.looks ? { looks: m.paths.looks } : {}),
					asks: join(m.paths.mesh, "asks"),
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

/**
 * A start hearing afresh: the classifier looked for, what an earlier
 * session took forgotten, a fresh watch on the transport with the
 * minute's look behind it, and the hub its own tells go to.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	type FoundClassifier,
	findClassifier,
	JUDGE_MS,
	SLOW_LOOKUP,
} from "../../../lib/classifier/jev.ts";
import { settledWithin } from "../../../lib/internal/settled.ts";
import { nodeSocket, tiesAmong } from "../../../lib/mesh/node.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";
import { type Entry, handedIn } from "../glances.ts";
import { keepHub } from "../tools/above.ts";
import type { Handing } from "./handing.ts";
import type { Hearing } from "./hearing.ts";
import { MESH_CLASSIFIER_ENV, type MeshState } from "./mesh.ts";

/** Hear afresh for the session `started`, whose log holds `branch`. */
export function hearAfresh(
	m: MeshState,
	f: Handing & Hearing,
	started: ExtensionContext,
	branch: readonly Entry[],
): void {
	// Looked for once a session, not once a message, and not waited
	// on: a message judged before it is found waits for it, briefly.
	const finding = findClassifier(
		started,
		m.env[MESH_CLASSIFIER_ENV],
		MESH_CLASSIFIER_ENV,
	).catch(
		(error): FoundClassifier => ({
			ok: false,
			reason: error instanceof Error ? error.message : String(error),
		}),
	);
	// Waited on no longer than JUDGE_MS from the session's start, so a
	// lookup that hangs costs the first sends that, not every send.
	const capped = settledWithin(finding, JUDGE_MS).then(
		(found): FoundClassifier => found ?? { ok: false, reason: SLOW_LOOKUP },
	);
	m.classifier = capped;
	// A lookup that ends late is read from then on, unless another
	// session has looked since; a reason it gives is its own, so it is
	// said once in its turn.
	void finding.then((found) => {
		if (m.classifier !== capped) return;
		m.classifier = Promise.resolve(found);
	});
	// A peer reads afresh: what another session took is not this one's,
	// and what this one handed over before a reload its entries say.
	m.seen.clear();
	m.left.clear();
	for (const id of handedIn(branch)) m.seen.add(id);
	// Watching before looking, so what lands between the two is heard
	// by one of them, and seen keeps it to once.
	m.stopWatching?.();
	m.stopWatching = undefined;
	try {
		m.stopWatching = m.transport.watch((id) => {
			const message = f.hear(id);
			if (message) void f.route([message]);
		});
	} catch (error) {
		// A transport that cannot be watched leaves this peer slow to
		// hear, which nothing else would show.
		if (started.hasUI) {
			started.ui.notify(
				`Mesh: cannot watch for messages (${error instanceof Error ? error.message : String(error)}), so this session looks for them once a minute instead.`,
				"warning",
			);
		}
	}
	clearInterval(m.lookClock);
	m.lookClock = setInterval(() => {
		// Its windows come and go with no word to it: its host is asked.
		if (m.peer) m.screen.looked(m.peer, Date.now());
		f.lookOnTheClock();
	}, m.lookAgainMs);
	m.lookClock.unref?.();
	// Where the mesh's own tells and notices go on a quest with no
	// mark, found now and kept, since they are said without waiting. A
	// finding kept for want of anyone to hear it is told once one is.
	m.hub?.stop();
	m.hub = keepHub(
		() =>
			m.peer
				? {
						peer: m.peer,
						presences: m.presences,
						ties: () =>
							tiesAmong(
								[workerSocket(m.env), nodeSocket(m.env)],
								m.peer?.addresses ?? [],
							),
					}
				: undefined,
		{
			...m.hubTiming,
			found: () => {
				if (m.onNoModelUntold) f.tellNoModel(m.onNoModelUntold);
				if (m.endingsUntold.length > 0) f.tellConcluded();
			},
		},
	);
}

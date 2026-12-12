/**
 * What a start picks up again: what the session noted before its
 * peer was made, and what outlives a reload in its log and on the
 * board, its wants, waits, acts and leases.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { hosted, sessionEnv } from "../../../lib/core/session/index.ts";
import { isPersonWords } from "../../../lib/internal/session/driven.ts";
import { showWants } from "../../../lib/internal/session/wants.ts";
import { waitsOf } from "../../../lib/jobs/waits.ts";
import { MESH_SESSION_ENV } from "../../../lib/mesh/hand.ts";
import { ownLeases } from "../../../lib/mesh/lease.ts";
import { drivenBeforeRoll } from "../../../lib/mesh/own-window.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { usageFromLog } from "../../../lib/mesh/usage.ts";
import { heldAgain, keptIn } from "../../../lib/mesh/worker-leases.ts";
import { createActs } from "../acts.ts";
import { type Entry, saidIn } from "../glances.ts";
import { markOwnerRunning, settleFromVerdicts } from "../wait.ts";
import { keepOwnChanges } from "./bus.ts";
import type { Handing } from "./handing.ts";
import type { HeavyWork } from "./heavy.ts";
import type { MeshState } from "./mesh.ts";
import { ownWindowNow } from "./own-window.ts";
import type { Waits } from "./waits.ts";

/** Give the new `peer` what the session noted and kept before it. */
export function pickUpKept(
	m: MeshState,
	f: Waits & Handing & HeavyWork,
	started: ExtensionContext,
	branch: readonly Entry[],
	peer: Peer,
): void {
	for (const want of m.wanting.values()) peer.want(want);
	if (m.strip?.session === peer.session) peer.setStrip(m.strip.strip);
	const footer = m.footers?.get(peer.session);
	if (footer) peer.setFooter(footer);
	if (m.person?.session === peer.session) peer.setPerson(m.person.word);
	const code = m.codes?.get(peer.session);
	if (code) peer.setCode(code);
	// A move asked before a reload goes on waiting for the session.
	if (peer.moving) m.moving.look();
	// Read from the log pi holds, so the cutover need read no log.
	// A rolled log holds none of their words: its roll's record says it.
	if (branch.some(isPersonWords) || drivenBeforeRoll(branch)) {
		peer.setDriven();
	}
	// Said in its presence from the start, for a sender to read.
	ownWindowNow(m);
	// Today's usage, carried in its last presence or counted from its log.
	if (!peer.usage) {
		peer.setUsage(usageFromLog(branch, new Date()));
	}
	// The jobs its host noted before this peer was made, as at a reload.
	if (m.pi.events) {
		const waits = waitsOf(m.pi.events, peer.session);
		if (waits) peer.setWaits(waits);
	}
	m.hideWants?.();
	m.hideWants = showWants();
	for (const landing of m.unlanded.splice(0)) peer.landed(landing);
	for (const event of m.undone.splice(0)) peer.did(event);
	const proposed = m.unproposed.splice(0);
	if (proposed.length > 0) keepOwnChanges(m, proposed);
	// A line a hand laid before anything watched its folder.
	m.sayHandLines();
	if (m.onNoModelUntold) f.tellNoModel(m.onNoModelUntold);
	if (m.waiting) {
		settleFromVerdicts(m.waiting);
		markOwnerRunning(m.waiting, true);
		// The first look learns what waits; what settles after is told.
		try {
			m.settleWatch?.settled();
		} catch {
			// A file being replaced: the next change this session makes looks again.
		}
		f.watchSettled();
	}
	// Named to whatever this process starts, so a subagent knows whose
	// hands it is.
	if (hosted()) sessionEnv(started).set(MESH_SESSION_ENV, peer.session);
	else m.env[MESH_SESSION_ENV] = peer.session;
	m.glances.recover(branch);
	m.damper.recover(saidIn(branch));
	m.acts?.stop();
	m.acts = createActs(peer.session, m.settling, (waiting) => {
		// Counted as heard and not yet handed over until it is (handing.ts).
		void f.under(() => f.settled(waiting));
	});
	m.resumes?.stop();
	m.resumes = createActs(peer.session, m.settling, f.resumed);
	// Its holds and waits outlive a reload; what a run claimed does not.
	// Where a node keeps its lease file, the node took that away as the
	// last connection closed, so its log says what it held.
	m.own = m.workerLink
		? heldAgain(m.board, peer.session, keptIn(branch, peer.session))
		: ownLeases(m.board, peer.session);
	// Restored after a reboot, nothing it claimed is under way.
	m.leasing.forgetEarlierBoots();
	for (const event of m.unowned.splice(0)) f.claim(event);
	for (const [toolCallId, jobId, label] of m.takenUnowned.splice(0))
		f.heavyCalls.takenUp(toolCallId, jobId, label);
	clearInterval(m.waitClock);
	m.waitClock = undefined;
	f.watchWaits();
}

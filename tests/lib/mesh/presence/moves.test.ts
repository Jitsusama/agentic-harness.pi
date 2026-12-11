/**
 * What this session's peer says for a node that would move it: a move
 * waiting or called off, whether a person drives it, how its commands
 * are fenced, what it leases and which failed-carry steps it believes.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import {
	createPresences,
	rewritePresence,
} from "../../../../lib/mesh/presence.ts";
import { session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-presence-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("this session's peer", () => {
	const surroundings = () => surroundingsAt(root);

	it("says a move waiting and what holds it, kept through a reload in its own process alone", () => {
		const at = {
			...surroundings(),
			owner: { pid: 4100, startedAt: 1000 },
		};
		const peer = localPeer(at);
		const moving = {
			to: "background" as const,
			since: "2026-11-10T09:00:00.000Z",
			holds: "background jobs are out",
		};
		peer.setMoving(moving);
		expect(at.presences.of(session)?.moving).toEqual(moving);

		expect(localPeer(at).moving, "a reload goes on waiting").toEqual(moving);
		// The host that takes the file up runs it in another process.
		const adopted = localPeer({
			...at,
			owner: { pid: 5200, startedAt: 2000 },
		});
		expect(adopted.moving, "the adopted conversation moves no more").toBe(
			undefined,
		);
		expect(at.presences.of(session)?.moving).toBeUndefined();
	});

	it("says why a move was called off, until another is asked", () => {
		const at = { ...surroundings(), owner: { pid: 4100, startedAt: 1000 } };
		const peer = localPeer(at);
		peer.setMoving({ to: "attended", since: "2026-11-10T09:00:00.000Z" });
		const off = {
			to: "attended" as const,
			since: "2026-11-10T09:00:00.000Z",
			at: "2026-11-10T09:45:00.000Z",
			why: "it waited 45 minutes and is still held: a fleet is out",
		};
		peer.callOffMove(off);
		expect(at.presences.of(session)?.moving).toBeUndefined();
		expect(at.presences.of(session)?.moveOff).toEqual(off);
		const reloaded = localPeer(at);
		reloaded.refresh();
		expect(
			at.presences.of(session)?.moveOff,
			"a reload still says why",
		).toEqual(off);

		reloaded.setMoving({
			to: "background",
			since: "2026-11-10T10:00:00.000Z",
		});
		expect(at.presences.of(session)?.moveOff).toBeUndefined();
	});

	it("says a person drives it, kept for its own session in any process and passed to no other conversation", () => {
		const at = { ...surroundings(), owner: { pid: 4100, startedAt: 1000 } };
		const peer = localPeer(at);
		expect(at.presences.of(session)?.driven, "said either way").toBe(false);
		peer.setDriven();
		expect(at.presences.of(session)?.driven, "said once a person wrote").toBe(
			true,
		);

		const adopted = localPeer({ ...at, owner: { pid: 5200, startedAt: 2000 } });
		expect(adopted.driven, "the host's conversation says so too").toBe(true);
		const fresh = localPeer({ ...at, session: "01a19244-new" });
		expect(fresh.driven, "a new session starts undriven").toBe(false);
	});

	// A seat the person had typed eight lines into said nobody drove
	// it once its log rolled over (read at their machine, 11 December):
	// what keeps a seat by whether they write in it would let it go.
	it("says a person drives the session its log rolled over into, as the same conversation", () => {
		const at = { ...surroundings(), owner: { pid: 4100, startedAt: 1000 } };
		localPeer(at).setDriven();

		const rolled = localPeer({
			...at,
			session: "01a19244-rolled",
			previous: session,
		});
		const again = localPeer({ ...at, session: "01a19244-rolled" });

		expect(rolled.driven, "the log it rolled over into").toBe(true);
		expect(
			at.presences.of("01a19244-rolled")?.driven,
			"said in its presence",
		).toBe(true);
		expect(again.driven, "kept through its next start").toBe(true);
	});

	it("says nobody drives a session rolled over from one nobody wrote in", () => {
		const at = { ...surroundings(), owner: { pid: 4100, startedAt: 1000 } };
		localPeer(at);

		const rolled = localPeer({
			...at,
			session: "01a19244-rolled",
			previous: session,
		});

		expect(rolled.driven, "the log it rolled over into").toBe(false);
	});

	// ISXEG8's condition 2: a node carries a session only to a machine
	// fenced at least as strictly, so it reads how this one is fenced.
	it("says how its commands are fenced, as its surroundings say", () => {
		for (const fence of ["none", "fence", "strict"] as const) {
			const at = { ...surroundings(), fence };
			localPeer(at);
			expect(at.presences.of(session)?.fence, fence).toBe(fence);
		}
		const unsaid = surroundings();
		localPeer(unsaid);
		expect(
			unsaid.presences.of(session),
			"left out where the harness doesn't say",
		).not.toHaveProperty("fence");
	});

	// 5HJZ8Z, 16 November: a node tells a harness that leases its
	// background commands from an older one, which it can't judge idle.
	it("says it leases its background commands, where its harness does", () => {
		const at = { ...surroundings(), leases: { background: true } };
		localPeer(at);
		expect(at.presences.of(session)?.leases).toEqual({ background: true });
		const unsaid = surroundings();
		localPeer(unsaid);
		expect(
			unsaid.presences.of(session),
			"left out where the harness doesn't say",
		).not.toHaveProperty("leases");
	});

	// A node writes a step in the word that a carry failed only where
	// the session's harness names it: a harness that doesn't know the
	// step would doubt the word, and its session would stay unopened.
	it("says which steps of a failed carry its harness believes, and goes on saying them once it has ended", () => {
		const steps = ["push", "share", "start-unsent"];
		const at = { ...surroundings(), carryFailedSteps: steps };
		const peer = localPeer(at);
		expect(at.presences.of(session)?.carryFailedSteps).toEqual(steps);

		// Its node may write the word after the session it carried ended.
		peer.end();

		expect(at.presences.of(session), "it ended").toHaveProperty("ended");
		expect(at.presences.of(session)?.carryFailedSteps).toEqual(steps);
	});

	it("says no steps where its harness names none", () => {
		const unsaid = surroundings();
		localPeer(unsaid);
		const none = {
			...surroundingsAt(join(root, "none")),
			carryFailedSteps: [],
		};
		localPeer(none);

		expect(unsaid.presences.of(session)).not.toHaveProperty("carryFailedSteps");
		expect(
			none.presences.of(session),
			"never an empty list, which reads as a harness that believes none",
		).not.toHaveProperty("carryFailedSteps");
	});

	// A host rewrites a session's presence from the file as read (a
	// park, a wake), so what a read drops is gone from what it writes.
	it("keeps the steps through a presence read and written again", () => {
		const steps = ["push", "share", "start-unsent"];
		const at = { ...surroundings(), carryFailedSteps: steps };
		localPeer(at);

		const kept = join(root, "presence");
		rewritePresence(kept, session, (one) => ({ ...one, repo: "again" }));

		const read = createPresences(kept).of(session);
		expect(read?.repo, "it was rewritten").toBe("again");
		expect(read?.carryFailedSteps).toEqual(steps);
	});

	// A presence file is whatever its writer left: only short words are
	// read as steps, and only so many.
	it("reads as steps only the short words a presence names", () => {
		const kept = join(root, "presence");
		mkdirSync(kept, { recursive: true });
		const said = (carryFailedSteps: unknown) => {
			writeFileSync(
				join(kept, "s-read.json"),
				JSON.stringify({
					session: "s-read",
					addresses: ["Z9Y8X7"],
					groups: [],
					carryFailedSteps,
				}),
			);
			return createPresences(kept).of("s-read");
		};

		expect(
			said(["push", 7, "Start Now", "", "x".repeat(33), "start-unsent"])
				?.carryFailedSteps,
		).toEqual(["push", "start-unsent"]);
		expect(
			said(Array.from({ length: 40 }, (_, i) => `step-${i}`))?.carryFailedSteps,
			"no more than sixteen",
		).toHaveLength(16);
		expect(said("push"), "no list").not.toHaveProperty("carryFailedSteps");
		expect(said([7, ""]), "none of them a step").not.toHaveProperty(
			"carryFailedSteps",
		);
	});
});

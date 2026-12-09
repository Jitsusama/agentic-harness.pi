/**
 * What this session's peer says it wants word of from outside: its
 * senses, said in its presence's `wanting` list beside its wants.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { type Sense, senseOf } from "../../../../lib/mesh/sense.ts";
import { wantId } from "../../../../lib/mesh/want.ts";
import { session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-senses-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A sense of one change, begun at `at` milliseconds. */
function sense(number: number, at = number): Sense {
	const made = senseOf(
		`changes/git.example/jsama/tern/${number}`,
		new Date(at),
		[],
	);
	if (typeof made === "string") throw new Error(made);
	return made;
}

describe("this session's senses", () => {
	const surroundings = () => surroundingsAt(root);
	const kept = () => surroundings().presences.of(session);

	it("says each as the node reads it, and never as a wait on its person", () => {
		const peer = localPeer(surroundings());

		peer.sense(sense(12));

		expect(kept()?.wanting).toEqual([
			{
				id: "sense@1970-01-01T00:00:00.012Z",
				kind: "sense",
				since: "1970-01-01T00:00:00.012Z",
				said: "changes/git.example/jsama/tern/12",
			},
		]);
		expect(kept()?.wants).toBeUndefined();
		expect(kept()?.state).not.toBe("waiting");
		expect(peer.senses).toEqual([sense(12)]);
	});

	it("says its senses after its wants, each kept whole", () => {
		const peer = localPeer(surroundings());
		const asked = {
			id: wantId("question", "2026-10-22T08:00:00.000Z"),
			kind: "question" as const,
			since: "2026-10-22T08:00:00.000Z",
			said: "Which launcher?",
		};

		peer.sense(sense(12));
		peer.want(asked);

		expect(kept()?.wanting?.map((one) => one.kind)).toEqual([
			"question",
			"sense",
		]);
		expect(kept()?.wants).toEqual(asked);
	});

	it("drops one by its id, and says no list once none stands", () => {
		const peer = localPeer(surroundings());
		peer.sense(sense(12));
		peer.sense(sense(13));

		expect(peer.unsense(sense(12).id), "the first is dropped").toBe(true);
		expect(peer.unsense(sense(12).id), "it is dropped only once").toBe(false);
		expect(kept()?.wanting?.map((one) => one.id)).toEqual([sense(13).id]);

		peer.unsense(sense(13).id);
		expect(kept()?.wanting).toBeUndefined();
	});

	// A want belonged to the process that asked. A sense is the cell's own
	// ask, which its conversation remembers making, so a start that dropped
	// it would leave the cell waiting on word nobody watches for.
	it("keeps its senses across a start, as its presence said them", () => {
		const peer = localPeer(surroundings());
		peer.sense(sense(12));

		const again = localPeer(surroundings());
		again.refresh();

		expect(again.senses).toEqual([sense(12)]);
		expect(kept()?.wanting).toEqual([sense(12)]);
	});

	// Carried from another machine, its presence here is older than its
	// time there, so what its log kept there is what stands.
	it("says the senses it was carried with in place of its presence's", () => {
		localPeer(surroundings()).sense(sense(12));

		const arrived = localPeer({
			...surroundings(),
			carriedSenses: [sense(13)],
		});
		arrived.refresh();

		expect(arrived.senses).toEqual([sense(13)]);
		expect(kept()?.wanting).toEqual([sense(13)]);
	});

	it("tells what it senses each time one is said or lowered", () => {
		const told: (readonly Sense[])[] = [];
		const peer = localPeer({
			...surroundings(),
			onSenses: (senses) => told.push(senses),
		});

		peer.sense(sense(12));
		peer.sense(sense(13));
		peer.unsense(sense(12).id);
		peer.unsense(sense(12).id);

		expect(told).toEqual([[sense(12)], [sense(12), sense(13)], [sense(13)]]);
	});

	it("still says a sense where telling of it throws", () => {
		const peer = localPeer({
			...surroundings(),
			onSenses: () => {
				throw new Error("no log");
			},
		});

		peer.sense(sense(12));

		expect(kept()?.wanting).toEqual([sense(12)]);
	});
});

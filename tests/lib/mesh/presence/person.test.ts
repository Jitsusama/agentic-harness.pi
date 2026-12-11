/**
 * The person's word in a seat's presence: said at once, read back by
 * whoever reads presences, and kept through a start, since it is a
 * dated state and not an event.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { createPresences } from "../../../../lib/mesh/presence.ts";
import { session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-person-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const LEFT = "2026-12-11T08:00:00.000Z";
const BACK = "2026-12-11T09:00:00.000Z";

describe("the person's word in a seat's presence", () => {
	it("is said at once and read back by another reader", () => {
		const peer = localPeer(surroundingsAt(root));
		// Read as another process would, from the file.
		const read = () => createPresences(join(root, "presence")).of(session);
		expect(read()).not.toHaveProperty("person");

		peer.setPerson({ mark: "away", since: LEFT, goal: "carry on" });
		const left = read()?.person;
		peer.setPerson({ mark: "here", since: BACK });

		expect(left).toEqual({ mark: "away", since: LEFT, goal: "carry on" });
		expect(read()?.person).toEqual({ mark: "here", since: BACK });
	});

	it("keeps what stood where it is told one out of shape", () => {
		const at = surroundingsAt(root);
		const peer = localPeer(at);
		peer.setPerson({ mark: "away", since: LEFT });

		peer.setPerson({ mark: "away", since: "noon" });

		expect(at.presences.of(session)?.person).toEqual({
			mark: "away",
			since: LEFT,
		});
	});

	it("is kept through a start, as the state it is", () => {
		const at = surroundingsAt(root);
		localPeer(at).setPerson({ mark: "away", since: LEFT });

		localPeer(at);

		expect(at.presences.of(session)?.person).toEqual({
			mark: "away",
			since: LEFT,
		});
	});
});

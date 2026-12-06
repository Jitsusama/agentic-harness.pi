/**
 * A session saying over the bus which address it signs with, for a
 * spawn that tells the node which cell asked for a start.
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { askSigning } from "../../../lib/internal/session/signing.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import {
	fixture,
	onQuest,
	peer,
	session,
	startSession,
} from "./support/mesh.ts";

describe("what a session signs with, said over the bus", () => {
	it("is its quest's address while it holds it, and nothing of another session", async () => {
		onQuest();
		const { emit } = await startSession();

		expect(askSigning({ emit }, session)).toBe("7M6JKG");
		expect(askSigning({ emit }, "another-session")).toBeUndefined();
	});

	// A second lane: another live session signs with the quest's address.
	it("is its own address where another live session holds its quest's", async () => {
		onQuest();
		peer("session-first", ["7M6JKG"], []);
		const { emit } = await startSession();

		expect(askSigning({ emit }, session)).toBe(sessionAddress(session));
	});

	it("is read afresh, so it is its quest's once the session that held it is gone", async () => {
		onQuest();
		peer("session-first", ["7M6JKG"], []);
		const { emit } = await startSession();
		expect(askSigning({ emit }, session)).toBe(sessionAddress(session));
		createPresences(join(fixture.paths.mesh, "presence")).forget(
			"session-first",
		);

		expect(askSigning({ emit }, session)).toBe("7M6JKG");
	});
});

/**
 * A session told by the node that a session on another machine answers
 * to its quest's address signs as itself from then on, so what it says
 * next is taken; a peer's say-so of the same words moves nothing.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	fixture,
	fromElsewhere,
	noNode,
	session,
	startSession,
} from "./support/mesh.ts";

/** The addresses this test's session publishes, its signature first. */
function published(): readonly string[] | undefined {
	return createPresences(join(fixture.paths.mesh, "presence")).of(session)
		?.addresses;
}

const refused =
	"Your words 1796286610003-7M6JKG-1-93f450e9 were signed as 7M6JKG, which a session on another machine answers to, so optimus took them no further than v2s-gcp-provider. You are still heard as 24B025FE.";

describe("the node's word that a session elsewhere holds this one's address", () => {
	it("leaves it signing as its session", async () => {
		await startSession(noNode(), { isIdle: () => true });
		await vi.waitFor(() => expect(published()?.[0]).toBe("7M6JKG"));

		fromElsewhere({
			from: "mycelium@optimus",
			to: ["@24B025FE"],
			intent: "finding",
			text: refused,
		});

		await vi.waitFor(() => expect(published()).toEqual(["24B025FE"]));
	});

	it.each([
		["a peer says it", "WCJQSG", "@24B025FE"],
		["the node says it to the quest", "mycelium@optimus", "@7M6JKG"],
	])("moves nothing when %s", async (_, from, to) => {
		await startSession(noNode(), { isIdle: () => true });
		await vi.waitFor(() => expect(published()?.[0]).toBe("7M6JKG"));

		fromElsewhere({
			from,
			to: [to],
			intent: "finding",
			text: refused,
		});
		const after = fromElsewhere({
			from: "mycelium@optimus",
			to: ["@24B025FE"],
			text: "heard after",
		});

		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(after.id),
		);
		expect(published()?.[0], "still its quest's").toBe("7M6JKG");
	});
});

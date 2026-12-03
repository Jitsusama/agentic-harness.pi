/**
 * A session told by the node that a session on another machine answers
 * to its quest's address signs as itself from then on, so what it says
 * next is taken, and says so in its log once; a peer's say-so of the
 * same words moves nothing.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { HELD_ELSEWHERE } from "../../../extensions/mesh-workflow/delivery.ts";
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

	it("says so in its log once, however often the node says it", async () => {
		const { entries } = await startSession(noNode(), { isIdle: () => true });
		await vi.waitFor(() => expect(published()?.[0]).toBe("7M6JKG"));

		const word = fromElsewhere({
			from: "mycelium@optimus",
			to: ["@24B025FE"],
			intent: "finding",
			text: refused,
		});
		await vi.waitFor(() => expect(published()).toEqual(["24B025FE"]));
		const again = fromElsewhere({
			from: "mycelium@optimus",
			to: ["@24B025FE"],
			intent: "finding",
			text: refused,
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"24B025FE",
				]),
				"the second word was read",
			).toBe(again.id),
		);

		expect(
			entries.filter((one) => one.type === HELD_ELSEWHERE),
			"the yield went unsaid, or was said twice",
		).toEqual([
			{
				type: HELD_ELSEWHERE,
				data: expect.objectContaining({
					address: "7M6JKG",
					id: word.id,
					from: "mycelium@optimus",
					why: expect.stringContaining(
						"a word signed mycelium@optimus says a session on another machine answers to 7M6JKG, so this session no longer answers to it and signs as 24B025FE until",
					),
				}),
			},
		]);
	});

	it("says nothing in its log when the word names an address it never signed with", async () => {
		const { entries } = await startSession(noNode(), { isIdle: () => true });
		await vi.waitFor(() => expect(published()?.[0]).toBe("7M6JKG"));

		const word = fromElsewhere({
			from: "mycelium@optimus",
			to: ["@24B025FE"],
			intent: "finding",
			text: refused.replaceAll("7M6JKG", "QUEST1"),
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
				"the word was read",
			).toBe(word.id),
		);

		expect(published()?.[0], "still its quest's").toBe("7M6JKG");
		expect(
			entries.filter((one) => one.type === HELD_ELSEWHERE),
			"a yield was said that never moved its signature",
		).toEqual([]);
	});

	it.each([
		["a peer says it", "WCJQSG", "@24B025FE"],
		["the node says it to the quest", "mycelium@optimus", "@7M6JKG"],
	])("moves nothing when %s", async (_, from, to) => {
		const { entries } = await startSession(noNode(), { isIdle: () => true });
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
		expect(
			entries.filter((one) => one.type === HELD_ELSEWHERE),
			"a yield was said that never happened",
		).toEqual([]);
	});
});

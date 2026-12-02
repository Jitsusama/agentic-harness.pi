/**
 * The drop rule: a fact from a tool that reads other people's data or
 * answers a credential, from Talent, or whose words carry a support case or a person's id is
 * held, and every other fact is kept, the hold saying its reason alone.
 */

import { describe, expect, it } from "vitest";
import { heldFact } from "../../../lib/memory/drop-rule.ts";

const listed = {
	readsOthers: (tool: string) => tool === "slack_search_public",
	answersCredential: (tool: string) =>
		tool === "shop_server_create_app_test_user",
};
const none = { readsOthers: () => false, answersCredential: () => false };

describe("the drop rule", () => {
	it("keeps a fact about the work, whatever tool it came from", () => {
		expect(
			heldFact(
				{
					text: "the merge gate runs host-gate.sh at the exact head",
					tags: ["gate"],
					source: "AGENTS.md",
					origin: { tool: "read", call: "toolu_1" },
				},
				listed,
			),
		).toBeUndefined();
	});

	it("holds a fact from a tool its owner lists as reading others' data", () => {
		expect(
			heldFact(
				{
					text: "the channel agreed",
					tags: [],
					origin: { tool: "slack_search_public" },
				},
				listed,
			),
		).toEqual({ reason: "reads-others" });
	});

	it("holds a fact from a tool its owner lists as answering a credential", () => {
		expect(
			heldFact(
				{
					text: "the test user signs in with these",
					tags: [],
					origin: { tool: "shop_server_create_app_test_user" },
				},
				listed,
			),
		).toEqual({ reason: "credential" });
	});

	it("holds a fact from any of Talent's tools, listed or not", () => {
		expect(
			heldFact(
				{ text: "a note", tags: [], origin: { tool: "talent_profile" } },
				none,
			),
		).toEqual({ reason: "talent" });
	});

	it("holds a fact naming a support case, in its text, tags or source", () => {
		const cases = [
			{ text: "the Zendesk ticket says the shop was charged twice", tags: [] },
			{ text: "seen first", tags: ["case #482113"] },
			{ text: "seen first", tags: [], source: "support case for a merchant" },
		];
		for (const fact of cases) {
			expect(heldFact(fact, none), JSON.stringify(fact)).toEqual({
				reason: "support-case",
			});
		}
	});

	it("holds a fact giving a person's id, and not one that only names the field", () => {
		const held = [
			"the failing account is user_id: 88412",
			"employee id E-10233 owns it",
			"see gid://shopify/Customer/5521",
		];
		for (const text of held) {
			expect(heldFact({ text, tags: [] }, none), text).toEqual({
				reason: "person-id",
			});
		}
		expect(
			heldFact(
				{ text: "the user id is read from the session", tags: [] },
				none,
			),
			"a field named, with no id given",
		).toBeUndefined();
	});

	it("judges the origin before the words, so a listed tool's hold says so", () => {
		expect(
			heldFact(
				{
					text: "employee id 4411",
					tags: [],
					origin: { tool: "slack_search_public" },
				},
				listed,
			),
		).toEqual({ reason: "reads-others" });
	});
});

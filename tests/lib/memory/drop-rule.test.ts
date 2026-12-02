/**
 * The drop rule: a fact from a tool that reads other people's data or
 * answers a credential, from Talent, or whose words carry a credential,
 * a support case or a person's id is held, and every other fact is
 * kept, the hold saying its reason alone.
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

	// The council on #2634: no list reaches the harness yet, so a
	// credential in a fact's words must hold it by itself.
	it("holds a fact whose words carry a credential, from no listed tool", () => {
		// Made whole only as the test runs, so no scanner reads one here.
		const held = [
			`the bot signs in with ghp_${"Ab3".repeat(12)}`,
			`its admin token is shpat_${"0a".repeat(16)}`,
			"sign in at https://shop.app/login?token=Zm9vYmFyYmF6cXV4MTIzNDU2",
			"it landed on https://app.example/cb#access_token=Zm9vYmFyYmF6cXV4MTIzNDU2",
		];
		for (const text of held) {
			expect(heldFact({ text, tags: [] }, none), text).toEqual({
				reason: "credential",
			});
		}
		expect(
			heldFact(
				{ text: "the token is read from the keyring at start", tags: [] },
				none,
			),
			"a credential named, with none given",
		).toBeUndefined();
	});

	// The council on #2634 (000142 A): a token of no known shape is held
	// once the machine says it holds that value.
	it("holds a fact giving a value this machine holds as a credential", () => {
		const value = `pk${"9qZ".repeat(8)}`;
		const fact = { text: `the proxy takes ${value} as its key`, tags: [] };
		expect(heldFact(fact, none), "no shape of its own").toBeUndefined();
		expect(heldFact(fact, none, [{ name: "PROXY_KEY", value }])).toEqual({
			reason: "credential",
		});
	});

	it("holds a fact naming a support case, in its text, tags or source", () => {
		const cases = [
			{ text: "the Zendesk ticket says the shop was charged twice", tags: [] },
			{ text: "seen first", tags: ["case #482113"] },
			{ text: "seen first", tags: [], source: "support case for a merchant" },
			{ text: "ticket 4821377 has the logs", tags: [] },
			{ text: "case id: 90211 was escalated", tags: [] },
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
			"the request had userId=48213",
			'its payload was {"customer_id": 77120}',
			"customer #55120 saw it",
			"the token's sub: 9910442",
			"the row's shop_user_id=88412",
			"its ownerUserId: 48213",
			"the account_id: 55120 was locked",
			"its uid=123456 signed in",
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
		expect(
			heldFact(
				{ text: "the fence runs it as uid=1000(jitsusama)", tags: [] },
				none,
			),
			"a system account's number",
		).toBeUndefined();
		// Council 000185, C: the two boundaries 000142 B set.
		expect(
			heldFact({ text: "it runs as uid=12345", tags: [] }, none),
			"five digits, a system account's",
		).toBeUndefined();
		expect(
			heldFact(
				{
					text: "it deploys as gsa_account_id sbwi-aquifer-v2-deploy",
					tags: [],
				},
				none,
			),
			"an account id inside a service's name",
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

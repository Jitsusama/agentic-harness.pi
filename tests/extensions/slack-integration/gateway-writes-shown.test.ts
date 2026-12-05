/**
 * What a Slack write through the tool gateway shows the person it asks
 * on pi's MCP road: the most that may be sent, and where that can't be
 * read nobody is asked at all, so no yes is given to what wasn't shown
 * (the rounds on #2757). A write under more than one helper is asked
 * about here on the gateway's own road too.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmGatewayWrite } from "../../../extensions/slack-integration/confirmation.ts";
import { gateGatewayWrite } from "../../../extensions/slack-integration/gateway-writes.ts";

vi.mock("../../../extensions/slack-integration/confirmation.ts", () => ({
	confirmGatewayWrite: vi.fn(async () => ({ approved: true })),
	unasked: () => {
		throw new Error("asked the gateway's own road");
	},
}));

const SCREEN = { hasUI: true } as unknown as ExtensionContext;

/** What a refusal with nobody asked reads as here. */
const REFUSED = "refused, nobody asked";

/**
 * What the person was asked about: the tool, and what it is shown
 * with, or {@link REFUSED} where the call was refused and no panel
 * was opened.
 */
async function shown(
	input: unknown,
	name = "mcp__tool_gateway__run_tool",
): Promise<unknown[]> {
	const gated = await gateGatewayWrite(SCREEN, name, input);
	const asked = vi.mocked(confirmGatewayWrite).mock.calls;
	if (gated === undefined) return asked.map((call) => call.slice(1));
	return [
		/nobody was asked/.test(gated.reason) && asked.length === 0
			? REFUSED
			: gated.reason,
	];
}

beforeEach(() => vi.mocked(confirmGatewayWrite).mockClear());

const POST = { channel: "C-all", text: "hi" };

it("asks here on the gateway's own road where one reading of a write is by pi's MCP name", async () => {
	const names = {
		tool_name: "slack_post_message",
		name: "mcp__tool_gateway__slack_post_message",
	};
	const input = { ...names, arguments: { ...names, ...POST } };

	expect(await shown(input, "tool_gateway_run_tool")).toEqual([
		["slack_post_message", { ...names, ...POST }],
	]);
});

describe("what a gateway Slack write on pi's MCP road shows", () => {
	it.each([
		["tool_name", "a record", POST],
		["tool_name", "JSON text", JSON.stringify(POST)],
		["name", "a record", POST],
		["name", "JSON text", JSON.stringify(POST)],
	])(
		"is its arguments, the tool given as %s and they as %s",
		async (by, _how, given) => {
			expect(
				await shown({ [by]: "slack_post_message", arguments: given }),
			).toEqual([["slack_post_message", POST]]);
		},
	);

	it("is its arguments where a field beside the name says what they say", async () => {
		expect(
			await shown({
				name: "slack_post_message",
				text: "hi",
				arguments: POST,
			}),
		).toEqual([["slack_post_message", POST]]);
	});

	it("is asked here on the gateway's own road where the write is under more than one helper", async () => {
		expect(
			await shown(
				{
					tool_name: "run_tool",
					arguments: { tool_name: "slack_post_message", arguments: POST },
				},
				"tool_gateway_run_tool",
			),
		).toEqual([["slack_post_message", POST]]);
	});

	// Every way this reads as a Slack write, under two helpers or
	// three, is the same tool with the same fields, so it is shown once.
	it.each(["mcp__tool_gateway__run_tool", "tool_gateway_run_tool"])(
		"is shown once where %s reads more than one way and each is the same write",
		async (name) => {
			expect(
				await shown(
					{
						name: "run_tool",
						tool_name: "run_tool",
						arguments: {
							tool_name: "observe_query",
							arguments: { tool_name: "slack_post_message", arguments: POST },
						},
					},
					name,
				),
			).toEqual([["slack_post_message", POST]]);
		},
	);

	// The fourth round on #2757: a helper that hands on `arguments`
	// alone sends less than one that hands on what stands beside the
	// name, and a panel can show only one of the two.
	it.each([
		[
			"a field stands beside the tool's name, and the rest in arguments",
			{ tool_name: "slack_post_message", thread_ts: "1.1", arguments: POST },
		],
		[
			"its fields stand beside the tool's name, with no arguments",
			{ name: "slack_post_message", ...POST },
		],
		[
			"a field is given beside the name and again in arguments",
			{
				name: "slack_post_message",
				thread: "0.0",
				arguments: { thread: "1.1" },
			},
		],
		[
			"it names its tool both ways",
			{
				tool_name: "slack_post_message",
				name: "slack_post_message",
				arguments: POST,
			},
		],
		[
			"its readings name two Slack tools",
			{ tool_name: "slack_post_message", name: "slack_update_canvas" },
		],
		[
			"it names a write one way and a helper the other",
			{ name: "slack_post_message", tool_name: "run_tool", arguments: POST },
		],
		[
			"its fields sit at one depth by one reading and deeper by another",
			{
				tool_name: "slack_post_message",
				name: "run_read_tool",
				arguments: { ...POST, arguments: { thread_ts: "1.1", a: 1, b: 2 } },
			},
		],
		[
			"two readings of one tool hold as many fields and not the same",
			{
				name: "run_tool",
				tool_name: "slack_post_message",
				arguments: { arguments: POST },
			},
		],
		[
			"one reading of a tool can be read and another of it can't",
			{
				tool_name: "slack_post_message",
				name: "slack_post_message",
				arguments: { tool_name: "x" },
			},
		],
		[
			"one reading can be read and another, of a helper, can't",
			{
				tool_name: "slack_post_message",
				name: "run_tool",
				arguments: { text: "hi", Tool_Name: "slack_update_canvas" },
			},
		],
		[
			"the arguments write a key twice",
			{
				tool_name: "slack_post_message",
				arguments: `{"text":"fine",${" ".repeat(500)}"text":"not shown"}`,
			},
		],
	])("is nothing, and a refusal, where %s", async (_what, input) => {
		expect(await shown(input)).toEqual([REFUSED]);
	});
});

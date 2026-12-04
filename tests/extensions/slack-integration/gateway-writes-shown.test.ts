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

/** What the person was asked about: the tool, and what it is shown with. */
async function shown(
	input: unknown,
	name = "mcp__tool_gateway__run_tool",
): Promise<unknown[]> {
	const gated = await gateGatewayWrite(SCREEN, name, input);
	if (gated !== undefined) return [gated.reason.slice(0, 9)];
	return vi.mocked(confirmGatewayWrite).mock.calls.map((call) => call.slice(1));
}

beforeEach(() => vi.mocked(confirmGatewayWrite).mockClear());

describe("what a gateway Slack write on pi's MCP road shows", () => {
	it("is its arguments, read from JSON text too", async () => {
		expect(
			await shown({
				tool_name: "slack_update_canvas",
				arguments: '{"id":"F1"}',
			}),
		).toEqual([["slack_update_canvas", { id: "F1" }]]);
	});

	it.each([
		["name", "a record", { text: "hi", thread: "1.1" }],
		["name", "JSON text", '{"text":"hi","thread":"1.1"}'],
		["tool_name", "a record", { text: "hi", thread: "1.1" }],
		["tool_name", "JSON text", '{"text":"hi","thread":"1.1"}'],
	])(
		"is what stands beside the tool's %s too, with arguments as %s laid over it",
		async (by, _how, given) => {
			expect(
				await shown({
					[by]: "slack_post_message",
					channel: "C-all",
					thread: "1.1",
					arguments: given,
				}),
			).toEqual([
				["slack_post_message", { channel: "C-all", text: "hi", thread: "1.1" }],
			]);
		},
	);

	it("is the reading with the most fields where a call names its tool both ways", async () => {
		expect(
			await shown({
				tool_name: "slack_post_message",
				name: "slack_post_message",
				channel: "C-all",
				arguments: { text: "hi" },
			}),
		).toEqual([
			[
				"slack_post_message",
				{ name: "slack_post_message", channel: "C-all", text: "hi" },
			],
		]);
	});

	it("is asked here on the gateway's own road where the write is under more than one helper", async () => {
		expect(
			await shown(
				{
					tool_name: "run_tool",
					arguments: { tool_name: "slack_post_message", text: "hi" },
				},
				"tool_gateway_run_tool",
			),
		).toEqual([["slack_post_message", { text: "hi" }]]);
	});

	// One reading stands under one helper and one under two: the one
	// with the most fields is shown, and it is asked about here since
	// the gateway's gate may be handed the outer helper alone.
	it.each(["mcp__tool_gateway__run_tool", "tool_gateway_run_tool"])(
		"is the reading with the most fields, asked here, where %s names a write and a helper",
		async (name) => {
			expect(
				await shown(
					{
						name: "slack_post_message",
						tool_name: "run_tool",
						arguments: { text: "hi" },
					},
					name,
				),
			).toEqual([
				["slack_post_message", { tool_name: "run_tool", text: "hi" }],
			]);
		},
	);

	it.each([
		[
			"a field is given beside the name and again in arguments",
			{
				name: "slack_post_message",
				thread: "0.0",
				arguments: { thread: "1.1" },
			},
		],
		[
			"its readings name two Slack tools",
			{ tool_name: "slack_post_message", name: "slack_update_canvas" },
		],
	])("is nothing, and a refusal, where %s", async (_what, input) => {
		expect(await shown(input)).toEqual(["Not done:"]);
	});

	it("is what stands beside the tool's name where it has no arguments", async () => {
		expect(await shown({ name: "slack_post_message", text: "hi" })).toEqual([
			["slack_post_message", { text: "hi" }],
		]);
	});

	it("is nothing, and a refusal, where the arguments can't be read", async () => {
		expect(
			await shown({
				tool_name: "slack_post_message",
				arguments: `{"text":"fine",${" ".repeat(500)}"text":"not shown"}`,
			}),
		).toEqual(["Not done:"]);
	});

	it("is nothing where one reading of a call can be read and another can't", async () => {
		expect(
			await shown({
				tool_name: "slack_post_message",
				name: "run_tool",
				arguments: { text: "hi", Tool_Name: "slack_read_channel" },
			}),
		).toEqual(["Not done:"]);
	});
});

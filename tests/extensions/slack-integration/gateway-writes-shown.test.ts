/**
 * What a Slack write through the tool gateway shows the person it asks
 * on pi's MCP road: the most that may be sent, and where that can't be
 * read nobody is asked at all, so no yes is given to what wasn't shown
 * (the rounds on #2757).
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
async function shown(input: unknown): Promise<unknown[]> {
	await gateGatewayWrite(SCREEN, "mcp__tool_gateway__run_tool", input);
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
		["a record", { text: "hi", thread: "1.1" }],
		["JSON text", '{"text":"hi","thread":"1.1"}'],
	])(
		"is what stands beside the tool's name too, with arguments as %s laid over it",
		async (_how, given) => {
			expect(
				await shown({
					name: "slack_post_message",
					channel: "C-all",
					thread: "0.0",
					arguments: given,
				}),
			).toEqual([
				["slack_post_message", { channel: "C-all", text: "hi", thread: "1.1" }],
			]);
		},
	);

	it("is what stands beside the tool's name where it has no arguments", async () => {
		expect(await shown({ name: "slack_post_message", text: "hi" })).toEqual([
			["slack_post_message", { text: "hi" }],
		]);
	});

	it("is nothing, and no panel, where the arguments can't be read", async () => {
		expect(
			await shown({
				tool_name: "slack_post_message",
				arguments: `{"text":"fine",${" ".repeat(500)}"text":"not shown"}`,
			}),
		).toEqual([]);
	});

	it("is nothing where one reading of a call can be read and another can't", async () => {
		expect(
			await shown({
				tool_name: "slack_post_message",
				name: "run_tool",
				arguments: { text: "hi", Tool_Name: "slack_read_channel" },
			}),
		).toEqual([]);
	});
});

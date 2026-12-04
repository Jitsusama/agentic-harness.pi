/**
 * What a Slack write through the tool gateway shows the person it asks
 * on pi's MCP road: the arguments as they were read, and where they
 * couldn't be read, their start, so no yes is given to nothing (the
 * round on #2757).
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

	it("is the start of arguments that can't be read", async () => {
		expect(
			await shown({ tool_name: "slack_update_canvas", arguments: "post it" }),
		).toEqual([["slack_update_canvas", { unread: "post it" }]]);
	});

	it("is the start of a helper's input that can't be read", async () => {
		const [[tool, args]] = (await shown({
			tool_name: "run_tool",
			arguments: `[${"7,".repeat(500)}7]`,
		})) as [[string, { unread: string }]];

		expect(tool).toMatch(/^slack_.*input_unread/);
		expect(args.unread).toMatch(/^\[7,7,/);
		expect(args.unread).toHaveLength(400);
	});
});

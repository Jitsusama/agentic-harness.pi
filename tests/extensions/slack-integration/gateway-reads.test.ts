/**
 * Which gateway Slack tools read, by their names: a read is never held
 * for the person, at a screen or away, so a name that reads and is
 * taken for a write stops work that asks nothing of them. On
 * 10 December a look-up of a user by id was held for an absent person.
 */

import { describe, expect, it } from "vitest";
import { gatewaySlackWrite } from "../../../extensions/slack-integration/gateway-writes.ts";

/** Each way a gateway tool is called, as pi's tool_call sees it. */
const calls = (tool: string) =>
	[
		["the gateway's helper", "tool_gateway_run_tool", { tool_name: tool }],
		["its helper for reads", "tool_gateway_run_read_tool", { tool_name: tool }],
		["a direct tool", tool, {}],
		["pi's own MCP tool", `mcp__tool_gateway__${tool}`, {}],
	] as const;

describe("which gateway Slack tools read", () => {
	it.each(["slack_get_users_info", "slack_get_channel_info"])(
		"lets %s by, since its name says it gets",
		(tool) => {
			for (const [how, name, input] of calls(tool))
				expect(gatewaySlackWrite(name, input), how).toBeUndefined();
		},
	);

	// Slack has lists that are written to, so a name opening with the
	// word says nothing of whether its tool reads.
	it.each([
		"slack_list_channels",
		"slack_list_add_item",
		"slack_get",
		"slack_list",
		"slack_getaway_post",
		"slack_listen_and_post",
		"slack_set_users_info",
		"slack_delete_list_item",
	])("still counts %s as a write", (tool) => {
		for (const [how, name, input] of calls(tool))
			expect(gatewaySlackWrite(name, input), how).toBe(tool);
	});
});

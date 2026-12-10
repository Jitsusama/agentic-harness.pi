/**
 * Each way a gateway tool is called, as pi's tool_call sees it: the
 * roads every case of the gateway's Slack guard walks, so a name read
 * one way on one road is caught on another.
 */
export const calls = (tool: string) =>
	[
		["the gateway's helper", "tool_gateway_run_tool", { tool_name: tool }],
		["its helper for reads", "tool_gateway_run_read_tool", { tool_name: tool }],
		["the helper, the tool as `name`", "tool_gateway_run_tool", { name: tool }],
		["a direct tool", tool, {}],
		[
			"a helper the helper runs",
			"tool_gateway_run_tool",
			{ tool_name: "tool_gateway_run_read_tool", arguments: { name: tool } },
		],
		["pi's own MCP tool", `mcp__tool_gateway__${tool}`, {}],
		[
			"pi's own MCP tool for the helper",
			"mcp__tool_gateway__tool_gateway_run_tool",
			{ tool_name: tool },
		],
	] as const;

/**
 * A Slack write through the tool gateway needs Joel's yes at the screen,
 * as the slack tool's own do, however it's called: by the gateway's
 * helper, as a direct tool, or as pi's own MCP tool from a codemode
 * script (item 234, slice 2).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
	gateGatewayWrite,
	gatewaySlackWrite,
} from "../../../extensions/slack-integration/gateway-writes.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";

/** A session nobody sits at. */
const NO_SCREEN = { hasUI: false } as unknown as ExtensionContext;

/** A session the person sits at. */
const SCREEN = { hasUI: true } as unknown as ExtensionContext;

/** Each way a gateway tool is called, as pi's tool_call sees it. */
const calls = (tool: string) =>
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

beforeAll(() => declareGuards(GUARDS.slack));
afterEach(() => restoreSessionModes({}));

describe("which gateway calls write to Slack", () => {
	it.each(["slack_update_canvas", "slack_create_canvas", "slack_post_message"])(
		"counts %s as a write, however it's called",
		(tool) => {
			for (const [how, name, input] of calls(tool))
				expect(gatewaySlackWrite(name, input), how).toBe(tool);
		},
	);

	it.each([
		"slack_read_channel",
		"slack_read_canvas",
		"slack_search_public",
		"slack_find_group_dm",
		"slack_who_am_i",
		"slack_send_message_draft",
	])("lets %s by, since it reads or only drafts", (tool) => {
		for (const [how, name, input] of calls(tool))
			expect(gatewaySlackWrite(name, input), how).toBeUndefined();
	});

	it("leaves the slack tool's own calls and other backends to their gates", () => {
		expect(gatewaySlackWrite("slack", { action: "send_message" })).toBe(
			undefined,
		);
		expect(
			gatewaySlackWrite("tool_gateway_run_tool", {
				tool_name: "observe_query",
			}),
			"another backend",
		).toBeUndefined();
		expect(
			gatewaySlackWrite("tool_gateway_run_tool", {}),
			"no name",
		).toBeUndefined();
	});

	// The third round on #2751: which spelling the gateway runs is its
	// to say, so a read under one can't cover a write under the other.
	it.each([
		["slack_read_channel", "slack_post_message"],
		["slack_post_message", "slack_read_channel"],
		["", "slack_post_message"],
		["observe_query", "slack_post_message"],
	])(
		"counts the helper's call as a write where it says %j as `tool_name` and %j as `name`",
		(tool_name, name) => {
			expect(
				gatewaySlackWrite("tool_gateway_run_tool", { tool_name, name }),
			).toBe("slack_post_message");
		},
	);

	it.each(["tool_gateway_run_tool", "run_tool", "run_read_tool"])(
		"reads %s on pi's MCP road as the helper it is",
		(helper) => {
			const mcp = `mcp__tool_gateway__${helper}`;
			expect(gatewaySlackWrite(mcp, { tool_name: "slack_post_message" })).toBe(
				"slack_post_message",
			);
			expect(
				gatewaySlackWrite(mcp, { tool_name: "slack_read_channel" }),
				"a read",
			).toBeUndefined();
		},
	);

	// The third round on #2757: a tool registered under the helper's
	// short name is the same helper, whatever road it is called by.
	it("takes a tool named as the helper's short name for the helper on any road", () => {
		expect(
			gatewaySlackWrite("run_tool", { tool_name: "slack_post_message" }),
		).toBe("slack_post_message");
	});

	it.each([
		[
			"the helper",
			"Tool_Gateway_Run_Tool",
			{ tool_name: "slack_post_message" },
		],
		["its tool", "tool_gateway_run_tool", { tool_name: "SLACK_Post_Message" }],
		[
			"a nested helper",
			"run_tool",
			{ name: "RUN_TOOL", arguments: { name: "slack_post_message" } },
		],
	])(
		"reads %s named in another case as a reader that folds case would",
		(_what, name, input) => {
			expect(gatewaySlackWrite(name, input)).toBe("slack_post_message");
		},
	);

	// The second round on #2751: what a helper is handed is the
	// gateway's to read, and its helper takes arguments as JSON text.
	it.each([
		[
			"its arguments as JSON text",
			{
				tool_name: "tool_gateway_run_read_tool",
				arguments: JSON.stringify({ tool_name: "slack_post_message" }),
			},
		],
		[
			"the helper by its short name",
			{ tool_name: "run_tool", arguments: { tool_name: "slack_post_message" } },
		],
		[
			"both",
			{
				name: "run_read_tool",
				arguments: JSON.stringify({ name: "slack_post_message" }),
			},
		],
	])("reads a helper the helper runs with %s", (_how, input) => {
		expect(gatewaySlackWrite("tool_gateway_run_tool", input)).toBe(
			"slack_post_message",
		);
	});

	// The round on #2757: pi's own helper takes its tool as `name` and
	// hands on what stands beside it, so a name under `arguments` is no
	// proof of what runs.
	it("reads what a helper is handed from beside its name", () => {
		expect(
			gatewaySlackWrite("tool_gateway_run_tool", {
				name: "run_tool",
				tool_name: "slack_post_message",
				arguments: { text: "hi" },
			}),
		).toBe("slack_post_message");
	});

	// A field given beside the name and again in the arguments with
	// another value can't be shown as one, so it is read by nobody.
	it.each([
		[
			"a record",
			{
				name: "observe_query",
				arguments: { tool_name: "slack_post_message", arguments: {} },
			},
		],
		[
			"JSON text",
			JSON.stringify({
				name: "observe_query",
				arguments: { tool_name: "slack_post_message" },
			}),
		],
		[
			"a record that names another tool",
			{
				tool_name: "observe_query",
				arguments: { tool_name: "slack_post_message" },
			},
		],
	])(
		"counts a helper's name given beside it and again in arguments as %s as a write",
		(_how, given) => {
			expect(
				gatewaySlackWrite("tool_gateway_run_tool", {
					name: "run_tool",
					tool_name: "run_tool",
					arguments: given,
				}),
			).toMatch(/^slack_.*input_unread/);
		},
	);

	it.each([
		["text that is no JSON", "post it"],
		["JSON text that is no record", '"slack_post_message"'],
		["the JSON text null", "null"],
		["a number", 5],
		["a list", [{ tool_name: "slack_read_channel" }]],
		[
			"JSON text that writes a key twice",
			'{"tool_name":"slack_post_message","tool_name":"slack_read_channel"}',
		],
		[
			"JSON text that writes a key twice, once another way",
			'{"tool_name":"slack_post_message","tool_\\u006eame":"slack_read_channel"}',
		],
		[
			"JSON text that writes a key twice, a space before its colon",
			'{"tool_name" :"slack_post_message","tool_name":"slack_read_channel"}',
		],
		["JSON text cut short inside a string", '{"tool_name":"slack_post_me'],
		[
			"a field spelled in another case",
			{ tool_name: "slack_read_channel", Tool_Name: "slack_post_message" },
		],
		[
			"JSON text that writes a key twice further in",
			'{"tool_name":"run_tool","arguments":{"name":"slack_post_message","name":"observe_query"}}',
		],
	])(
		"counts a helper the helper runs with %s for input as a write",
		(_how, unread) => {
			expect(
				gatewaySlackWrite("tool_gateway_run_tool", {
					tool_name: "tool_gateway_run_tool",
					arguments: unread,
				}),
			).toMatch(/^slack_.*input_unread/);
		},
	);

	it.each([
		[
			"its tool's name, to name a Slack tool",
			{ tool_name: "observe_query", Tool_Name: "slack_post_message" },
		],
		[
			"its tool's name, to name a helper",
			{ name: "observe_query", NAME: "run_tool" },
		],
		[
			"arguments, beside a helper",
			{ tool_name: "run_tool", Arguments: { tool_name: "slack_post_message" } },
		],
		[
			"arguments, beside a helper named in another case",
			{ tool_name: "Run_Tool", Arguments: { tool_name: "slack_post_message" } },
		],
		[
			"its tool's name, to name a Slack tool in another case",
			{ tool_name: "observe_query", Tool_Name: "Slack_Post_Message" },
		],
		[
			"arguments with a long s, beside a helper",
			{
				tool_name: "run_tool",
				"argument\u017f": { tool_name: "observe_query" },
			},
		],
	])(
		"counts a helper whose input spells %s in another case as a write",
		(_what, input) => {
			expect(gatewaySlackWrite("tool_gateway_run_tool", input)).toMatch(
				/^slack_.*input_unread/,
			);
		},
	);

	it("lets by another backend's tool whose own field is a naming field in another case", () => {
		for (const input of [
			{ name: "observe_query", Name: "cpu" },
			{ tool_name: "observe_query", Arguments: { Name: "cpu" } },
			{ tool_name: "slack_read_channel", Arguments: { id: "C1" } },
		])
			expect(
				gatewaySlackWrite("tool_gateway_run_tool", input),
				JSON.stringify(input),
			).toBeUndefined();
	});

	// Nothing there names a Slack write to either reader, so the call is
	// the gateway's to answer, and a read is not held back.
	it.each([
		["nothing", { tool_name: "run_tool" }],
		["no value", { tool_name: "run_tool", arguments: null }],
		[
			"a record naming no tool",
			{ tool_name: "run_read_tool", arguments: { query: "errors" } },
		],
		[
			"a read as JSON text",
			{
				tool_name: "run_tool",
				arguments: JSON.stringify({ tool_name: "slack_read_channel" }),
			},
		],
		[
			"another backend's tool as JSON text",
			{
				tool_name: "run_tool",
				arguments: JSON.stringify({
					tool_name: "observe_query",
					arguments: { note: 'say "a": b', parts: [1, { "x:y": [] }] },
				}),
			},
		],
		[
			"a read as JSON text with a space before its colon",
			{
				tool_name: "run_tool",
				arguments: '{"tool_name" : "slack_read_channel"}',
			},
		],
		[
			"a read as JSON text set out over lines",
			{
				tool_name: "run_tool",
				arguments: JSON.stringify(
					{ tool_name: "slack_read_channel", arguments: { id: ["C1"] } },
					null,
					2,
				),
			},
		],
		[
			"a read beside its name",
			{ name: "run_read_tool", tool_name: "slack_read_channel" },
		],
		[
			"another backend's tool beside its name",
			{ name: "run_tool", tool_name: "observe_query" },
		],
		[
			"a read as JSON text that holds a quote and a colon",
			{
				tool_name: "run_tool",
				arguments: JSON.stringify({
					tool_name: "slack_read_channel",
					note: 'a": "b\\',
					more: "\\",
				}),
			},
		],
	])("lets by a helper the helper runs with %s", (_how, input) => {
		expect(gatewaySlackWrite("tool_gateway_run_tool", input)).toBeUndefined();
	});

	it("takes a helper that names no tool, run by no helper, to run nothing", () => {
		expect(
			gatewaySlackWrite("tool_gateway_run_tool", { arguments: { text: "hi" } }),
		).toBeUndefined();
	});

	it("counts helpers nested too deep to read as a write", () => {
		const nested = (deep: number): unknown =>
			deep === 0
				? { tool_name: "observe_query" }
				: { tool_name: "tool_gateway_run_tool", arguments: nested(deep - 1) };

		expect(
			gatewaySlackWrite("tool_gateway_run_tool", nested(3)),
			"read through",
		).toBeUndefined();
		expect(gatewaySlackWrite("tool_gateway_run_tool", nested(4))).toMatch(
			/^slack_.*too_deep/,
		);
	});
});

describe("a gateway Slack write", () => {
	it.each(calls("slack_update_canvas"))(
		"through %s is refused with no screen, whatever guard is off",
		async (_how, name, input) => {
			for (const key of [undefined, GUARDS.slack.name, "send", "all"]) {
				if (key) setSessionMode(key, "off");
				const gated = await gateGatewayWrite(NO_SCREEN, name, input);
				expect(gated, `${key ?? "nothing"} off let it through`).toMatchObject({
					block: true,
					reason: expect.stringContaining("no one is at this session"),
				});
				restoreSessionModes({});
			}
		},
	);

	// A write under more than one helper is asked about here
	// (gateway-writes-shown.test.ts): the gateway's gate is handed the
	// outer helper, and whether it reads through it isn't known.
	it("through the gateway's own tools is left to its gate at a screen, so Joel is asked once", async () => {
		const own = calls("slack_update_canvas").filter(
			([how, name]) =>
				!name.startsWith("mcp__") && how !== "a helper the helper runs",
		);
		expect(own.map(([how]) => how)).toEqual([
			"the gateway's helper",
			"its helper for reads",
			"the helper, the tool as `name`",
			"a direct tool",
		]);
		for (const [how, name, input] of own)
			expect(await gateGatewayWrite(SCREEN, name, input), how).toBeUndefined();
	});

	// The round on #2757: a yes to what can't be read is a yes to
	// nothing, so such a call is refused on every road, screen or none.
	it.each([
		[
			"pi's MCP tool, the arguments writing a key twice",
			"mcp__tool_gateway__run_tool",
			{
				tool_name: "slack_post_message",
				arguments: '{"text":"a","text":"b"}',
			},
		],
		[
			"pi's MCP tool, a helper's input no record",
			"mcp__tool_gateway__run_tool",
			{ tool_name: "run_tool", arguments: "post it" },
		],
		[
			"the gateway's helper, a helper's input no record",
			"tool_gateway_run_tool",
			{ tool_name: "tool_gateway_run_tool", arguments: [1] },
		],
		[
			"the gateway's helper, the arguments no record",
			"tool_gateway_run_tool",
			{ tool_name: "slack_post_message", arguments: "post it" },
		],
		[
			"pi's MCP tool, its arguments spelled in another case",
			"mcp__tool_gateway__run_tool",
			{ tool_name: "slack_post_message", Arguments: { text: "hi" } },
		],
		[
			"the gateway's helper, a field given beside the name and in arguments",
			"tool_gateway_run_tool",
			{ name: "slack_post_message", text: "a", arguments: { text: "b" } },
		],
		[
			"the gateway's helper, fields beside the name and arguments no record",
			"tool_gateway_run_tool",
			{ name: "slack_post_message", channel: "C1", arguments: "post it" },
		],
		[
			"the gateway's helper, naming two Slack tools",
			"tool_gateway_run_tool",
			{ tool_name: "slack_post_message", name: "slack_update_canvas" },
		],
		[
			"pi's MCP tool, under more helpers than are read",
			"mcp__tool_gateway__run_tool",
			[1, 2, 3, 4].reduce<unknown>(
				(inner) => ({ tool_name: "run_tool", arguments: inner }),
				{ tool_name: "observe_query" },
			),
		],
	])(
		"through %s is refused unasked, at a screen or with none",
		async (_how, name, input) => {
			for (const ctx of [SCREEN, NO_SCREEN])
				expect(await gateGatewayWrite(ctx, name, input)).toMatchObject({
					block: true,
					reason: expect.stringMatching(
						/^Not done: slack_\w+ wasn't run, and nobody was asked.*can't be read here/,
					),
				});
		},
	);

	it("lets a read whose arguments can't be read through with no screen", async () => {
		expect(
			await gateGatewayWrite(NO_SCREEN, "mcp__tool_gateway__run_tool", {
				tool_name: "slack_read_channel",
				arguments: "the channel",
			}),
		).toBeUndefined();
	});

	it("lets a read through with no screen", async () => {
		expect(
			await gateGatewayWrite(
				NO_SCREEN,
				"mcp__tool_gateway__slack_read_channel",
				{},
			),
		).toBeUndefined();
	});
});

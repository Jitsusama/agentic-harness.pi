/**
 * Slack writes through the tool gateway, held to the slack guard as the
 * slack tool's own are: each needs Joel's yes at the screen, since it
 * lands in his name, and none goes with no screen, whatever a session
 * or config sets (item 234, slice 2).
 *
 * The gateway's Slack tools are reached three ways: its helper
 * `tool_gateway_run_tool`, a direct tool its integration registers,
 * and pi's own MCP tool `mcp__tool_gateway__<tool>`, which codemode
 * scripts call, the helper among them. Every one passes pi's
 * `tool_call`, codemode's included.
 * The integration's own write gate already asks at a screen, so this
 * asks only for pi's MCP tool, which nothing else gates, and keeps Joel
 * from being asked twice; with no screen, or while he's away, it
 * refuses all three.
 *
 * A gateway Slack tool counts as a write unless its name says it reads
 * (`slack_read_`, `slack_search_`, `slack_find_`, `slack_who_am_i`) or
 * it only saves a draft Joel sends himself, so a tool the gateway adds
 * later is asked about until it's known.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { confirmGatewayWrite, unasked } from "./confirmation.ts";

/**
 * The gateway's helpers that run one of its tools by name. The second
 * runs only what the gateway labels a read, and is read all the same,
 * since that label is the gateway's to change.
 */
const RUN_TOOLS = new Set([
	"tool_gateway_run_tool",
	"tool_gateway_run_read_tool",
]);

/** How pi names the gateway's tools as an MCP server's. */
const MCP_PREFIX = "mcp__tool_gateway__";

/** What a helper may be called as an MCP server's tool, its own prefix dropped. */
const MCP_RUN_TOOLS = new Set([...RUN_TOOLS, "run_tool", "run_read_tool"]);

/** How many helpers deep a call is read. */
const DEEPEST = 4;

/** What a helper past {@link DEEPEST} is taken to run: unread, so a write. */
const UNREAD = "slack_call_nested_too_deep_to_read";

/** What a helper run by a helper is taken to run where it names no tool. */
const UNNAMED = "slack_call_nested_names_no_tool";

/** Gateway Slack tools that read, by how their names begin. */
const READS = /^slack_(read_|search_|find_|who_am_i$)/;

/** Gateway Slack tools that only save a draft for Joel to send. */
const DRAFTS = new Set(["slack_send_message_draft"]);

/** What pi's tool_call takes to stop a call. */
type Blocked = { readonly block: true; readonly reason: string };

/**
 * A record's fields, or none when the value isn't one. A record given
 * as JSON text is read, since the gateway's helper takes its tool's
 * arguments that way too.
 */
function fieldsOf(value: unknown): Record<string, unknown> {
	const read: unknown = typeof value === "string" ? parsed(value) : value;
	return typeof read === "object" && read !== null
		? Object.fromEntries(Object.entries(read))
		: {};
}

/** What JSON text holds, or nothing where it is no JSON. */
function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** A gateway tool a call may run, and with what. */
interface GatewayCall {
	readonly tool: string;
	readonly args: Record<string, unknown>;
	/** Whether it came by pi's MCP road, which nothing else gates. */
	readonly mcp: boolean;
}

/**
 * Every gateway tool a call may run. pi's MCP prefix comes off first,
 * so a helper reached on that road is read as a helper. The helper
 * takes its tool as `tool_name`; `name` is read too, and both where a
 * call gives both, since which of them the gateway runs is its to say.
 * A helper asked to run a helper is read through, and one too deep to
 * read counts as a write. The name a helper is handed is the gateway's
 * own, so there a helper's short name is one whatever road the call
 * came by, and a helper so run that names no tool counts as a write:
 * its arguments weren't read as the gateway may read them.
 */
function gatewayCalls(
	toolName: string,
	input: unknown,
	mcp = false,
	depth = 0,
): GatewayCall[] {
	if (toolName.startsWith(MCP_PREFIX)) {
		const rest = toolName.slice(MCP_PREFIX.length);
		return gatewayCalls(rest, input, true, depth);
	}
	const fields = fieldsOf(input);
	const helpers = mcp || depth > 0 ? MCP_RUN_TOOLS : RUN_TOOLS;
	if (!helpers.has(toolName)) return [{ tool: toolName, args: fields, mcp }];
	if (depth >= DEEPEST) return [{ tool: UNREAD, args: fields, mcp }];
	const names = [fields.tool_name, fields.name].filter(
		(one) => typeof one === "string",
	);
	if (names.length === 0 && depth > 0)
		return [{ tool: UNNAMED, args: fields, mcp }];
	return names.flatMap((name) =>
		gatewayCalls(name, fields.arguments, mcp, depth + 1),
	);
}

/** The Slack write among what a call may run, or undefined when none is. */
function slackWrite(toolName: string, input: unknown): GatewayCall | undefined {
	return gatewayCalls(toolName, input).find(
		({ tool }) =>
			tool.startsWith("slack_") && !READS.test(tool) && !DRAFTS.has(tool),
	);
}

/**
 * The gateway Slack tool a call writes with, or undefined when it reads,
 * drafts, or isn't a gateway Slack call.
 */
export function gatewaySlackWrite(
	toolName: string,
	input: unknown,
): string | undefined {
	return slackWrite(toolName, input)?.tool;
}

/**
 * Whether pi should stop a call: a gateway Slack write with no screen,
 * while Joel is away, or one he turned down; undefined lets it run.
 */
export async function gateGatewayWrite(
	ctx: ExtensionContext,
	toolName: string,
	input: unknown,
): Promise<Blocked | undefined> {
	const call = slackWrite(toolName, input);
	if (!call) return undefined;
	const tool = call.tool;
	if (!call.mcp) {
		const skip = unasked(ctx, true as const, `Run ${tool} on Slack`);
		if ("approved" in skip && !skip.approved)
			return { block: true, reason: skip.redirect };
		if (!("asked" in skip)) return undefined;
		// At a screen the gateway's own write gate asks, and waits for as
		// long as it takes: with nobody seen since a panel here went
		// unanswered, the call is refused before that gate opens.
		const seen = await skip.asked(async () => true);
		return "takenBack" in seen
			? { block: true, reason: seen.takenBack }
			: undefined;
	}
	const answer = await confirmGatewayWrite(ctx, tool, call.args);
	if (answer?.approved) return undefined;
	return {
		block: true,
		reason: answer ? answer.redirect : `Cancelled: ${tool} wasn't run.`,
	};
}

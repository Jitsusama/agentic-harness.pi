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

/** What a helper is taken to run where its input can't be read. */
const GARBLED = "slack_call_nested_with_input_unread";

/** The fields of a helper's input that say what it runs, and with what. */
const SAYS_WHAT = new Set(["tool_name", "name", "arguments"]);

/**
 * What the model is told of a call that may write to Slack and can't
 * be read: nobody is asked, since a yes would be to what wasn't shown.
 */
const CANT_BE_READ =
	"wasn't run, and nobody was asked: it goes through the tool gateway, where it may write to Slack, and what it would send can't be read here, so it can't be shown to the person. Its arguments are text that is no JSON record, write a key twice, spell tool_name, name or arguments in another case, or sit under more helpers than are read. Send it again as the tool itself, or through one helper, with the arguments as a record that writes each key once.";

/** Gateway Slack tools that read, by how their names begin. */
const READS = /^slack_(read_|search_|find_|who_am_i$)/;

/** Gateway Slack tools that only save a draft for Joel to send. */
const DRAFTS = new Set(["slack_send_message_draft"]);

/** What pi's tool_call takes to stop a call. */
type Blocked = { readonly block: true; readonly reason: string };

/**
 * A record's fields: none where no value is given, and undefined where
 * one is given that can't be read as a record. A record given as JSON
 * text is read, since a helper takes its tool's arguments that way too.
 */
function recordOf(value: unknown): Record<string, unknown> | undefined {
	if (value === undefined || value === null) return {};
	const read: unknown = typeof value === "string" ? parsed(value) : value;
	return typeof read === "object" && read !== null && !Array.isArray(read)
		? Object.fromEntries(Object.entries(read))
		: undefined;
}

/**
 * What JSON text holds, or nothing where it is no JSON, or writes a
 * key twice in one record: which of the two another reader keeps is
 * its own to say, so such text is read by nobody here.
 */
function parsed(text: string): unknown {
	try {
		const value: unknown = JSON.parse(text);
		return keysWritten(text) === keysHeld(value) ? value : undefined;
	} catch {
		return undefined;
	}
}

/** A colon after a key, where the key's closing quote ends. */
const AFTER_KEY = /\s*:/y;

/**
 * How many keys JSON text writes: its strings that a colon follows.
 * Text that is no JSON is counted wrongly, and never without end.
 */
function keysWritten(text: string): number {
	let keys = 0;
	let at = text.indexOf('"');
	while (at !== -1) {
		let end = at + 1;
		while (end < text.length && text[end] !== '"')
			end += text[end] === "\\" ? 2 : 1;
		AFTER_KEY.lastIndex = end + 1;
		if (AFTER_KEY.test(text)) keys++;
		at = text.indexOf('"', end + 1);
	}
	return keys;
}

/** How many keys a value read from JSON holds, at every depth. */
function keysHeld(value: unknown): number {
	if (typeof value !== "object" || value === null) return 0;
	const own = Array.isArray(value) ? 0 : Object.keys(value).length;
	return Object.values(value).reduce(
		(sum: number, part: unknown) => sum + keysHeld(part),
		own,
	);
}

/**
 * Whether a helper's input spells one of the fields that say what it
 * runs in another case, which a reader that folds case takes for it.
 */
function spelledAnotherWay(fields: Record<string, unknown>): boolean {
	return Object.keys(fields).some(
		(key) => !SAYS_WHAT.has(key) && SAYS_WHAT.has(key.toLowerCase()),
	);
}

/**
 * What a helper hands the tool it runs. The gateway's hands on its
 * `arguments`. pi's own (lib/mcp/surface/helpers.ts), which takes its
 * tool as `name`, hands on every other field beside it with
 * `arguments` laid over them. So a tool named as `name` is read with
 * both: whatever `arguments` alone would run, they run too, and they
 * are the most the person could be shown of what is sent.
 */
function handedOn(fields: Record<string, unknown>, by: string): unknown {
	const { name: _name, arguments: given, ...beside } = fields;
	if (by !== "name" || Object.keys(beside).length === 0) return given;
	const over = recordOf(given);
	return over === undefined ? given : { ...beside, ...over };
}

/** A gateway tool a call may run, and with what. */
interface GatewayCall {
	readonly tool: string;
	readonly args: Record<string, unknown>;
	/** Whether it came by pi's MCP road, which nothing else gates. */
	readonly mcp: boolean;
	/** Whether what it would be run with couldn't be read. */
	readonly unread: boolean;
}

/**
 * Every gateway tool a call may run. pi's MCP prefix comes off first,
 * so a helper reached on that road is read as a helper. The helper
 * takes its tool as `tool_name`; `name` is read too, and both where a
 * call gives both, since which of them the gateway runs is its to say.
 * A helper asked to run a helper is read through, by what a helper
 * hands on ({@link handedOn}), and one too deep to read counts as a
 * write. The name a helper is handed is the gateway's own, so there a
 * helper's short name is one whatever road the call came by. A helper
 * whose input is given and can't be read as a record, or spells a
 * field another way, counts as a write, since another reader may read
 * it; one that is read and names no tool runs nothing, and the gateway
 * says so.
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
	const fields = recordOf(input);
	const helpers = mcp || depth > 0 ? MCP_RUN_TOOLS : RUN_TOOLS;
	if (!helpers.has(toolName)) {
		const unread = fields === undefined;
		return [{ tool: toolName, args: fields ?? {}, mcp, unread }];
	}
	const unread = { args: {}, mcp, unread: true };
	if (depth >= DEEPEST) return [{ tool: UNREAD, ...unread }];
	if (fields === undefined || spelledAnotherWay(fields))
		return [{ tool: GARBLED, ...unread }];
	return ["tool_name", "name"].flatMap((by) => {
		const name = fields[by];
		if (typeof name !== "string") return [];
		return gatewayCalls(name, handedOn(fields, by), mcp, depth + 1);
	});
}

/**
 * The Slack write among what a call may run, or undefined when none
 * is: one that couldn't be read before any that could, since it is
 * the one nobody can be asked about.
 */
function slackWrite(toolName: string, input: unknown): GatewayCall | undefined {
	const writes = gatewayCalls(toolName, input).filter(
		({ tool }) =>
			tool.startsWith("slack_") && !READS.test(tool) && !DRAFTS.has(tool),
	);
	return writes.find(({ unread }) => unread) ?? writes[0];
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
 * while Joel is away, one he turned down, or one that can't be read,
 * on any road and with nobody asked; undefined lets it run.
 */
export async function gateGatewayWrite(
	ctx: ExtensionContext,
	toolName: string,
	input: unknown,
): Promise<Blocked | undefined> {
	const call = slackWrite(toolName, input);
	if (!call) return undefined;
	const tool = call.tool;
	if (call.unread)
		return { block: true, reason: `Not done: ${tool} ${CANT_BE_READ}` };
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

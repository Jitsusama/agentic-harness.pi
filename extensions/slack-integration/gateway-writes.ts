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
 * asks only where nothing else is known to: for pi's MCP tool, and for
 * a write found under more than one helper, of which that gate is
 * handed the outer helper alone. That keeps Joel from being asked
 * twice; with no screen, or while he's away, it refuses all three.
 *
 * A gateway Slack tool counts as a write unless its name says it reads
 * (`slack_read_`, `slack_search_`, `slack_find_`, `slack_get_`,
 * `slack_who_am_i`) or it only saves a draft Joel sends himself, so a
 * tool the gateway adds later is asked about until it's known.
 * `slack_get_` names no tool of the gateway's today: it is what a
 * model reaches for when it guesses a look-up, and the gateway answers
 * such a guess that there is no such tool, which costs nothing, where
 * holding it for an absent person stopped the work and rang for them
 * (10 December). `slack_list_` is not among them, since Slack has lists
 * that are written to, and a tool named for one would pass as a read.
 * A `slack_get_` name with a word that acts in it (`create`, `upload`,
 * `post` and the like) is asked about all the same. A later tool named
 * `slack_get_` and nothing that acts, which writes, would pass: the
 * whole cure is to read what the gateway lists, a row of its own.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { confirmGatewayWrite, unasked } from "./confirmation.ts";

/**
 * The gateway's helpers that run one of its tools by name, by their
 * long names and by the short ones they bear as an MCP server's tools:
 * either is a helper on every road and at every depth, since a tool
 * registered under a short name is the same helper. Those that run
 * only what the gateway labels a read are read all the same, since
 * that label is the gateway's to change.
 */
const RUN_TOOLS = new Set([
	"tool_gateway_run_tool",
	"tool_gateway_run_read_tool",
	"run_tool",
	"run_read_tool",
]);

/** How pi names the gateway's tools as an MCP server's. */
const MCP_PREFIX = "mcp__tool_gateway__";

/** How many helpers deep a call is read. */
const DEEPEST = 4;

/** How many readings of one call are followed, a helper's or a tool's. */
const MOST_READINGS = 64;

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
	"wasn't run, and nobody was asked: it goes through the tool gateway, where it may write to Slack, and what it would send can't be read one way here, so it can't be shown to the person. Send it again as the tool itself, or through one helper that names it once, by the field that helper takes (tool_name, or name), with every field of the tool in arguments and none beside the name, as a record that writes each key once.";

/**
 * What the model is told of a tool whose name holds more than the
 * gateway names a tool with. The name isn't said back: it may hold
 * marks a terminal acts on.
 */
const ODD_NAME =
	"wasn't run, and nobody was asked: it names a Slack tool, or a helper that runs one, by a name that holds more than small letters, digits and underscores, so the person can't be shown what would run. Send it by the tool's name as the gateway lists it.";

/** How many fields a write the person is shown may hold. */
const MOST_FIELDS = 16;

/** How long a field's name in a write the person is shown may be. */
const LONGEST_NAME = 40;

/**
 * What the model is told of a write with more fields, or a longer
 * field name, than a panel's first screen can name.
 */
const PAST_SHOWING = `wasn't run, and nobody was asked: it would send more than ${MOST_FIELDS} fields, or a field whose name is longer than ${LONGEST_NAME} characters, which is more than the person can be shown at once. Send only the fields the tool takes.`;

/** Gateway Slack tools that read, by how their names begin. */
const READS = /^slack_(read_|search_|find_|get_|who_am_i$)/;

/** A name that says it gets, the one opening no tool of the gateway's has. */
const GETS = /^slack_get_/;

/**
 * A word of a name that says its tool acts. A name that gets and says
 * this too is asked about: Slack's own names open so for a get-or-make
 * of a conversation and for the address an upload starts at.
 */
const ACTS =
	/_(?:create|make|open|upload|add|post|send|set|update|edit|delete|remove|archive|join|leave|invite|kick|write|put|mark|pin|react|schedule|start)(?:_|$)/;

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
 * A name as a reader that trims it and folds case takes it: through
 * upper case first, so the long s and the Kelvin sign fold to their
 * letters too.
 */
function folded(name: string): string {
	return name.trim().toUpperCase().toLowerCase();
}

/**
 * A tool's name as a reader takes it: folded, and with pi's MCP prefix
 * off however often it stands, trimmed again after each, since a
 * reader that takes the prefix off may trim what is left. And whether
 * the prefix stood there. The name is folded once and walked once,
 * so a name of many prefixes costs no more than its length.
 */
function bare(name: string): { tool: string; mcp: boolean } {
	const whole = folded(name);
	let at = 0;
	while (whole.startsWith(MCP_PREFIX, at)) {
		at += MCP_PREFIX.length;
		while (at < whole.length && whole.charAt(at).trim() === "") at += 1;
	}
	return { tool: whole.slice(at), mcp: at > 0 };
}

/**
 * Whether a name is a Slack tool's, or a helper's, with more in it
 * than the gateway names a tool with: a mark before it, in it or
 * after it, which another reader may drop where this one keeps it.
 */
function isOddName(tool: string): boolean {
	const plain = tool.replace(/[^a-z0-9_]/g, "");
	return plain !== tool && (plain.startsWith("slack_") || RUN_TOOLS.has(plain));
}

/**
 * Whether a write's fields are more, or longer named, than the first
 * screen of a panel names.
 */
function isPastShowing(fields: Record<string, unknown> = {}): boolean {
	const names = Object.keys(fields);
	return (
		names.length > MOST_FIELDS ||
		names.some((name) => name.length > LONGEST_NAME)
	);
}

/** Whether a gateway tool, by its folded name, writes to Slack. */
function writesToSlack(tool: string): boolean {
	if (!tool.startsWith("slack_") || DRAFTS.has(tool)) return false;
	return !READS.test(tool) || (GETS.test(tool) && ACTS.test(tool));
}

/**
 * The fields of a helper's input that spell one of those that say
 * what it runs another way, which a reader that folds case takes for
 * it.
 */
function spelledAnotherWay(fields: Record<string, unknown>): string[] {
	return Object.keys(fields).filter(
		(key) => !SAYS_WHAT.has(key) && SAYS_WHAT.has(folded(key)),
	);
}

/**
 * Whether a value names a helper or a Slack tool that writes, in
 * whatever case and with pi's MCP prefix or without.
 */
function namesWhatMayWrite(value: unknown): boolean {
	if (typeof value !== "string") return false;
	const { tool } = bare(value);
	return writesToSlack(tool) || RUN_TOOLS.has(tool) || isOddName(tool);
}

/**
 * Each thing a helper may hand the tool it runs, named by the field
 * `by`. pi's own (lib/mcp/surface/helpers.ts) hands on every field
 * beside its tool's name with `arguments` laid over them; whether the
 * gateway's hands on more than `arguments` isn't known here. So where
 * fields stand beside the name, the tool is read each way a helper
 * could hand them on: `arguments` alone, the fields beside with
 * `arguments` laid over, and `arguments` with the fields beside laid
 * over. Arguments that are no record are handed on as they are, to be
 * read by nobody.
 */
function handedOn(fields: Record<string, unknown>, by: string): unknown[] {
	const { [by]: _named, arguments: given, ...beside } = fields;
	if (Object.keys(beside).length === 0) return [given];
	const over = recordOf(given);
	if (over === undefined) return [given];
	return [over, { ...beside, ...over }, { ...over, ...beside }];
}

/** A gateway tool a call may run, and with what. */
interface GatewayCall {
	readonly tool: string;
	readonly args: Record<string, unknown>;
	/** Whether it came by pi's MCP road, which nothing else gates. */
	readonly mcp: boolean;
	/**
	 * Whether it stands under more than one helper, where the
	 * integration's own gate is handed the outer helper and not it.
	 */
	readonly nested: boolean;
	/** Whether what it would be run with couldn't be read. */
	readonly unread: boolean;
	/** What the model is told of it, where it is unread for its own reason. */
	readonly why?: string;
}

/**
 * Every gateway tool a call may run, each by its name folded, as a
 * reader that folds case would take it, and each way it may be read.
 * pi's MCP prefix comes off first, so a helper reached on that road is
 * read as a helper. The helper takes its tool as `tool_name`; `name`
 * is read too, and both where a call gives both, since which of them
 * the gateway runs is its to say. A helper asked to run a helper is
 * read through, by each thing a helper may hand on ({@link handedOn}),
 * and one too deep to read, or read more ways than are followed,
 * counts as a write. So does a Slack tool or a helper whose name
 * holds what the gateway names no tool with ({@link isOddName}), and
 * a tool with more fields than a panel names at once. A helper whose
 * input is given and can't be read
 * as a record counts as a write, since another reader may read it; so
 * does one that spells a naming field another way to name a helper or
 * a Slack tool that writes, and what a helper runs is unread where
 * `arguments` is spelled another way beside it. One that is read and
 * names no tool runs nothing, and the gateway says so.
 */
function gatewayCalls(
	toolName: string,
	input: unknown,
	byMcp = false,
	depth = 0,
	readings = { left: MOST_READINGS },
): GatewayCall[] {
	const { tool, mcp: prefixed } = bare(toolName);
	const mcp = byMcp || prefixed;
	const fields = recordOf(input);
	const found = { mcp, nested: depth > 1 };
	const unread = { args: {}, unread: true, ...found };
	readings.left -= 1;
	if (readings.left < 0) return [{ tool: GARBLED, ...unread }];
	// A name the gateway names no tool with is shown to nobody.
	if (isOddName(tool)) return [{ tool: GARBLED, ...unread, why: ODD_NAME }];
	if (!RUN_TOOLS.has(tool)) {
		if (isPastShowing(fields)) return [{ tool, ...unread, why: PAST_SHOWING }];
		const garbled = fields === undefined;
		return [{ tool, args: fields ?? {}, unread: garbled, ...found }];
	}
	if (depth >= DEEPEST) return [{ tool: UNREAD, ...unread }];
	if (fields === undefined) return [{ tool: GARBLED, ...unread }];
	const odd = spelledAnotherWay(fields);
	const named = odd.filter((key) => folded(key) !== "arguments");
	const given = named.length < odd.length;
	const runs = ["tool_name", "name"].flatMap((by) => {
		const name = fields[by];
		return typeof name === "string" ? [{ by, name }] : [];
	});
	// Arguments spelled another way beside a helper's name may be what
	// that helper is handed, which is read nowhere here.
	const handsOn = runs.some(({ name }) => RUN_TOOLS.has(bare(name).tool));
	if (named.some((key) => namesWhatMayWrite(fields[key])) || (given && handsOn))
		return [{ tool: GARBLED, ...unread }];
	const calls = runs.flatMap(({ by, name }) =>
		handedOn(fields, by).flatMap((handed) =>
			gatewayCalls(name, handed, mcp, depth + 1, readings),
		),
	);
	return given ? calls.map((call) => ({ ...call, unread: true })) : calls;
}

/** A write as one text, the same for the same tool and fields. */
function said({ tool, args }: GatewayCall): string {
	const fields = Object.entries(args).sort(([a], [b]) => (a < b ? -1 : 1));
	return JSON.stringify([tool, fields]);
}

/**
 * The Slack write among what a call may run, or undefined when none
 * is: one that couldn't be read before any that could, since it is
 * the one nobody can be asked about. A call is shown only where every
 * way it reads as a Slack write is the same tool with the same
 * fields. Where two readings differ, by the tool, by a field beside
 * the name that `arguments` alone doesn't hold, or by how deep the
 * fields sit, nobody can be shown which is sent, so it is unread. It
 * came by pi's MCP road, or under more than one helper, where any
 * reading of it did.
 */
function slackWrite(toolName: string, input: unknown): GatewayCall | undefined {
	const writes = gatewayCalls(toolName, input).filter(({ tool }) =>
		writesToSlack(tool),
	);
	const unread = writes.find((write) => write.unread);
	const [first, ...others] = writes;
	if (unread !== undefined || first === undefined) return unread;
	return {
		...first,
		mcp: writes.some(({ mcp }) => mcp),
		nested: writes.some(({ nested }) => nested),
		unread: others.some((write) => said(write) !== said(first)),
	};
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
		return {
			block: true,
			reason: `Not done: ${tool} ${call.why ?? CANT_BE_READ}`,
		};
	if (!call.mcp && !call.nested) {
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

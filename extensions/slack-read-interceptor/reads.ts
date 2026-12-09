/**
 * Which Slack thread or channel a tool call reads.
 *
 * In 48 hours 19 sessions made 1,132 reads of a thread or a channel,
 * and 139 of them were one session reading the same one again within
 * ten minutes: a session waiting on a reply by looking. A read is told
 * here by the tool's own arguments, so what it read is known without
 * running anything: the tool gateway's `slack_read_thread` and
 * `slack_read_channel`, called directly, by pi's own MCP name, or
 * run by name through one of the gateway's helpers. A helper's call
 * is read as the helper takes it: its tool as `tool_name` or `name`,
 * its arguments as a record or as JSON text, laid over what stands
 * beside them. A read that is missed is only a session that looks
 * again as before, so a call in a shape not known here is passed
 * over, never guessed at.
 *
 * A read is named as the node's receptors name what it read:
 * `slack/WORKSPACE/channels/CHANNEL` for a channel and
 * `slack/WORKSPACE/channels/CHANNEL/TIME` for a thread, `TIME` its
 * parent message's. The node matches a unit byte for byte and nothing
 * on a machine tells the workspace's name, so it comes from the
 * setting (`settings.ts`), and with none set no call is a read.
 *
 * Passed over rather than guessed at: a channel given by name, a
 * direct message's channel or a person's id, which the node reads for
 * nobody, a thread whose time is a number, which has lost the digits
 * a thread is told by, a call that names two channels or two times
 * that differ, and a call that goes back through history, by a
 * cursor or up to a time, which waits on nothing. A thread is named
 * by the time the call gives: one read by a reply's time is watched
 * as that reply's, which gains nothing.
 */

import { isRecord } from "../../lib/internal/record.ts";

/** A thread or channel a call read, as the node names it and as a person would. */
export interface SlackRead {
	/** The unit the node's receptors tell of. */
	readonly unit: string;
	/** How it is named to the model. */
	readonly label: string;
	/** Whether it is a thread, which has a count of replies. */
	readonly thread: boolean;
}

/** The tool that reads a thread, and the one that reads a channel. */
const READ_THREAD = "slack_read_thread";
const READ_CHANNEL = "slack_read_channel";

/** What pi's own MCP road puts before a gateway tool's name. */
const MCP_PREFIX = "mcp__tool_gateway__";

/** The helpers that run another tool by its name, with its arguments. */
const RUNNERS: ReadonlySet<string> = new Set([
	"tool_gateway_run_read_tool",
	"tool_gateway_run_tool",
	"run_read_tool",
	"run_tool",
]);

/** A workspace as a unit's part: no slash, and no dash to open it. */
const WORKSPACE = "[A-Za-z0-9][A-Za-z0-9._-]{0,99}";

/** A channel's id, public or private: never a direct message's or a person's. */
const CHANNEL = "[CG][A-Z0-9]{2,30}";

/** A message's time, as Slack writes one. */
const TIME = String.raw`\d{1,12}\.\d{1,9}`;

/** A whole workspace, a whole id and a whole time. */
const IS_WORKSPACE = new RegExp(`^${WORKSPACE}$`);
const IS_CHANNEL = new RegExp(`^${CHANNEL}$`);
const IS_TIME = new RegExp(`^${TIME}$`);

/** A unit: its groups the workspace, the channel and a thread's time. */
const UNIT = new RegExp(
	`^slack/(${WORKSPACE})/channels/(${CHANNEL})(?:/(${TIME}))?$`,
);

/** Whether `workspace` can be a unit's part. */
export function isWorkspace(workspace: string): boolean {
	return IS_WORKSPACE.test(workspace);
}

/** What a read of `channel`, or of its thread at `time`, is named. */
function named(workspace: string, channel: string, time?: string): SlackRead {
	return time === undefined
		? {
				unit: `slack/${workspace}/channels/${channel}`,
				label: `the Slack channel ${channel}`,
				thread: false,
			}
		: {
				unit: `slack/${workspace}/channels/${channel}/${time}`,
				label: `the Slack thread ${time} in ${channel}`,
				thread: true,
			};
}

/** The thread or channel `unit` names, where it names one. */
export function readOf(unit: string): SlackRead | undefined {
	const [, workspace, channel, time] = UNIT.exec(unit) ?? [];
	return workspace === undefined || channel === undefined
		? undefined
		: named(workspace, channel, time);
}

/** A tool's name with pi's MCP prefix off, where it stands there. */
function bare(name: string): string {
	return name.startsWith(MCP_PREFIX) ? name.slice(MCP_PREFIX.length) : name;
}

/** Whether a field says nothing: left out, null or empty. */
function unsaid(value: unknown): boolean {
	return value === undefined || value === null || value === "";
}

/**
 * The one value `keys` say in `input`: undefined where none says any,
 * and null where one is no string or two differ, since which of them
 * another reader takes is its own to say.
 */
function said(
	input: Record<string, unknown>,
	keys: readonly string[],
): string | undefined | null {
	let found: string | undefined;
	for (const key of keys) {
		const value = input[key];
		if (unsaid(value)) continue;
		if (typeof value !== "string") return null;
		if (found !== undefined && found !== value) return null;
		found = value;
	}
	return found;
}

/** What `tool`, one of the two reads, read with `input`. */
function inRead(
	tool: string,
	input: Record<string, unknown>,
	workspace: string,
): SlackRead[] {
	// Going back through history is no wait on what comes next.
	if (!unsaid(input.cursor) || !unsaid(input.latest)) return [];
	const channel = said(input, ["channel_id", "channel"]);
	if (typeof channel !== "string" || !IS_CHANNEL.test(channel)) return [];
	if (tool === READ_CHANNEL) return [named(workspace, channel)];
	const time = said(input, ["message_ts", "ts", "thread_ts"]);
	return typeof time === "string" && IS_TIME.test(time)
		? [named(workspace, channel, time)]
		: [];
}

/** A helper's arguments as a record: given as one, or as JSON text. */
function argumentsOf(given: unknown): Record<string, unknown> | undefined {
	if (given === undefined || given === null) return {};
	if (typeof given !== "string") return isRecord(given) ? given : undefined;
	try {
		const parsed: unknown = JSON.parse(given);
		return isRecord(parsed) ? parsed : undefined;
	} catch {
		return undefined;
	}
}

/** What a helper's call read, where it runs one of the two reads. */
function inRun(input: Record<string, unknown>, workspace: string): SlackRead[] {
	const { tool_name: _tool, name: _name, arguments: given, ...beside } = input;
	const name = said(input, ["tool_name", "name"]);
	if (typeof name !== "string") return [];
	const tool = bare(name);
	if (tool !== READ_THREAD && tool !== READ_CHANNEL) return [];
	const args = argumentsOf(given);
	// What stands beside the arguments is handed on under them, so a
	// cursor there pages back through history as one within does.
	return args === undefined
		? []
		: inRead(tool, { ...beside, ...args }, workspace);
}

/**
 * The thread or channel a call of `tool` with `input` read, in the
 * workspace the machine's node names `workspace`: none where no
 * workspace is set, or what is set can be no unit's part.
 */
export function slackReads(
	tool: string,
	input: unknown,
	workspace: string | undefined,
): SlackRead[] {
	if (workspace === undefined || !isWorkspace(workspace)) return [];
	if (!isRecord(input)) return [];
	const called = bare(tool);
	if (called === READ_THREAD || called === READ_CHANNEL) {
		return inRead(called, input, workspace);
	}
	return RUNNERS.has(called) ? inRun(input, workspace) : [];
}

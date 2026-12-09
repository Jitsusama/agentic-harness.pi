/**
 * Which Slack thread or channel a tool call reads.
 *
 * In 48 hours 19 sessions made 1,132 reads of a thread or a channel,
 * and 139 of them were one session reading the same one again within
 * ten minutes: a session waiting on a reply by looking. A read is told
 * here by the tool's own arguments, so what it read is known without
 * running anything: the tool gateway's `slack_read_thread` and
 * `slack_read_channel`, called directly or run by name through the
 * gateway.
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
 * a thread is told by, and a call that goes back through history, by
 * a cursor or up to a time, which waits on nothing.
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

/** The tools that run another by its name, with its arguments. */
const RUNNERS: ReadonlySet<string> = new Set([
	"tool_gateway_run_read_tool",
	"tool_gateway_run_tool",
]);

/** A workspace as a unit's part: no slash, and no dash to open it. */
const WORKSPACE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** A channel's id, public or private: never a direct message's or a person's. */
const CHANNEL = "[CG][A-Z0-9]{2,30}";

/** A message's time, as Slack writes one. */
const TIME = String.raw`\d{1,12}\.\d{1,9}`;

/** A whole id, and a whole time. */
const IS_CHANNEL = new RegExp(`^${CHANNEL}$`);
const IS_TIME = new RegExp(`^${TIME}$`);

/** A unit: its groups the workspace, the channel and a thread's time. */
const UNIT = new RegExp(
	`^slack/([A-Za-z0-9][A-Za-z0-9._-]{0,99})/channels/(${CHANNEL})(?:/(${TIME}))?$`,
);

/** Whether `workspace` can be a unit's part. */
export function isWorkspace(workspace: string): boolean {
	return WORKSPACE.test(workspace);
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

/** The first of `keys` that `input` holds as a string. */
function said(
	input: Record<string, unknown>,
	keys: readonly string[],
): string | undefined {
	for (const key of keys) {
		const value = input[key];
		if (typeof value === "string") return value;
	}
	return undefined;
}

/** What `tool`, one of the two reads, read with `input`. */
function inRead(
	tool: string,
	input: Record<string, unknown>,
	workspace: string,
): SlackRead[] {
	// Going back through history is no wait on what comes next.
	if (input.cursor !== undefined || input.latest !== undefined) return [];
	const channel = said(input, ["channel_id", "channel"]);
	if (channel === undefined || !IS_CHANNEL.test(channel)) return [];
	if (tool === READ_CHANNEL) return [named(workspace, channel)];
	const time = said(input, ["message_ts", "ts", "thread_ts"]);
	return time !== undefined && IS_TIME.test(time)
		? [named(workspace, channel, time)]
		: [];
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
	if (tool === READ_THREAD || tool === READ_CHANNEL) {
		return inRead(tool, input, workspace);
	}
	const run = input.tool_name;
	return RUNNERS.has(tool) &&
		(run === READ_THREAD || run === READ_CHANNEL) &&
		isRecord(input.arguments)
		? inRead(run, input.arguments, workspace)
		: [];
}

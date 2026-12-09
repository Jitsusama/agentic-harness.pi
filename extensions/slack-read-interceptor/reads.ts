/**
 * Which Slack thread or channel a tool call reads.
 */

/** A thread or channel a call read, as the node names it and as a person would. */
export interface SlackRead {
	/** The unit the node's receptors tell of. */
	readonly unit: string;
	/** How it is named to the model. */
	readonly label: string;
}

/** The thread or channel `unit` names, where it names one. */
export function readOf(_unit: string): SlackRead | undefined {
	return undefined;
}

/**
 * The thread or channel a call of `tool` with `input` read, in the
 * workspace the machine's node names `workspace`.
 */
export function slackReads(
	_tool: string,
	_input: unknown,
	_workspace: string | undefined,
): SlackRead[] {
	return [];
}

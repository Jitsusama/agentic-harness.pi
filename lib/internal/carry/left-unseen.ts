/**
 * Whether a session may have left this machine alive with its node
 * never seeing it go. Not read yet: every session may have.
 */

/** What {@link leftUnseen} is asked. */
export interface UnseenAsked {
	readonly workspaces: string;
	readonly here: string;
	readonly session: string;
	readonly quests: readonly string[];
}

/** Why `session` may have left this machine alive unseen. */
export function leftUnseen(asked: UnseenAsked): string | undefined {
	return asked.session === "" ? undefined : "not read yet";
}

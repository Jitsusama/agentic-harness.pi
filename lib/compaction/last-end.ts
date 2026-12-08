/**
 * A cache marker kept where the request before ended.
 */

/** Where a request's cached prefix ended: its last marked block. */
export interface RequestEnd {
	/** The message's place in the request. */
	readonly message: number;
	/** The block's place in the message. */
	readonly block: number;
	/** What the block held, to know it again. */
	readonly print: string;
}

/** The last marked block of `payload`'s messages, or nothing when none is. */
export function endOf(_payload: unknown): RequestEnd | undefined {
	return undefined;
}

/** `payload` with a marker where the request before ended, or nothing. */
export function withLastEnd(
	_payload: unknown,
	_last: RequestEnd | undefined,
): Record<string, unknown> | undefined {
	return undefined;
}

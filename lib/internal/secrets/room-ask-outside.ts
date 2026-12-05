/**
 * How a word of a room's ask names a path outside the folder its
 * command runs in, where the room has no files: one of Joel's, or a
 * step above an address that would lead it past what a row of
 * room-ask-programs.ts holds it to.
 */

import { unescaped } from "./room-ask-held.ts";

/** `/dev/null` and `/dev/stdin`, where either is all a word or its value names. */
const NOTHING_OF_HOMES = /(^|[=@]|^-[A-Za-z0-9#:]+)\/dev\/(?:null|stdin)$/;

/**
 * How a word names a path outside the folder a command runs in: from
 * the root or a home folder, at the word's start, after `=` or `@`,
 * or after short options written against it (`-o/etc/x`, `-4o/x`:
 * until the round on #2758 only letters were read as such); after a
 * colon that begins no address (`dir:/x`, `pod:/x`); through a `..`
 * part; or as a `file:` address.
 */
const OUTSIDE: readonly RegExp[] = [
	/(?:^|[=@]|^-[A-Za-z0-9#:]+)\//,
	/(?:^|[=@]|^-[A-Za-z0-9#:]+)~[A-Za-z0-9._-]*(?:\/|$)/,
	/:\/(?!\/)/,
	/(?:^|[/=@:]|^-[A-Za-z0-9#:]+)\.\.(?:\/|$)/,
	/(?:^|[^A-Za-z])file:/i,
];

/** A `..` part, wherever it stands in a word read as a path. */
const THROUGH_ABOVE = /(?:^|[/=@:?])\.\.(?:[/?#]|$)/;

/** Whether `word` names a path outside the folder its command runs in. */
export function namesOutside(word: string): boolean {
	const read = word.replace(NOTHING_OF_HOMES, "$1");
	// A `..` written by its numbers (`%2e%2e`) is one where a server
	// reads the word, and would lead an address past what a row holds
	// it to (the round on #2799).
	return (
		OUTSIDE.some((outside) => outside.test(read)) ||
		THROUGH_ABOVE.test(unescaped(read).replaceAll("\\", "/"))
	);
}

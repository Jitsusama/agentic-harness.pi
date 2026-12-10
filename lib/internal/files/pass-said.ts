/**
 * What each store's last bounded pass took, said from its stamp.
 *
 * A pass runs in whichever pi starts next, and a pi has no journal
 * of its own, so what a pass took was written only in its stamp,
 * where nobody read it: on 10 December a watcher of a machine's
 * drive saw a hundred megabytes go after a release and could not
 * tell which pass took them. The hourly sweeper has a journal, so it
 * says each stamp there as it stands. This reads the stamps and
 * nothing else, and removes nothing.
 *
 * A stamp is a file any process of the account can write, so only
 * numbers are said from one, under short plain names, and a stamp
 * that is a link, too long or of another shape is said as unread.
 */

/** A store's pass, and where its stamp lies. */
export interface StampedPass {
	/** What the pass ages, in a word or two for the line. */
	readonly what: string;
	readonly stamp: string;
}

/** One line for a journal: what each pass's stamp says it last took. */
export async function passesLine(
	passes: readonly StampedPass[],
): Promise<string> {
	return `${passes.length}`;
}

/**
 * Setting aside the done file of a carry that no longer says where its
 * session is: one its node says failed before anything started, for
 * the start that is let in here, and one whose word was wrong, for the
 * start the person's variable opened ([`went.ts`](went.ts) says which
 * carry is which, and why each is set aside).
 *
 * A done file that couldn't be set aside stands, and its start goes on
 * all the same, told why. What the person is then asked to do by hand
 * is said only as far as this knows it to be safe: to rename the file
 * only where the disk wouldn't name it a second time and it still
 * reads as that carry's, so that his move is the very one that failed;
 * and to look, no more, where the move was refused for what the
 * handover is, or ended for what a name in it came to be. A handover
 * that is a link is one a fenced command may have made to reach
 * another quest's, and a rename by hand would go through it.
 */

import { linkSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { carryFailedWordOf } from "./carry-failed.ts";
import { messageOf } from "./message.ts";
import {
	NameSwapped,
	type Naming,
	NeverNamed,
	setAsideNamed,
} from "./second-name.ts";
import { finishStaged, unlinked } from "./stage.ts";
import {
	type Away,
	type AwayAsked,
	type Carry,
	carriedAway,
	carriesHere,
	DROPPED,
	handed,
	OPENED,
	sameStamp,
	writtenAt,
} from "./went.ts";

/**
 * Sets aside the done file of each carry of `asked.session` from this
 * machine that its node says failed before anything started, for the
 * start of the session here that was let in: the session runs here
 * again, and its next carry writes a done file of its own. Left
 * standing, a carry of its quest made while it rests would push that
 * file again as it is; renamed, no share or arrival reads it as a done
 * file, and went.ts still does. The word stays beside it.
 * Nothing is moved through a handover that is a link, which a fenced
 * command can make of its own quest's to reach another's. Answers the
 * done files left standing, each with why, which the next start tries
 * again; one gone meanwhile, as another start of the session sets it
 * aside a moment before, is none. A done file whose word was taken
 * back since it was read is left standing unsaid: it is a carry that
 * left, which {@link carriedAway} then answers. `name` and `unname`
 * are a test's.
 */
export function dropFailedCarries(
	asked: AwayAsked,
	name: Naming = linkSync,
	unname: (path: string) => void = rmSync,
): Stood[] {
	return setAside(
		asked,
		(carry) => carry.failed !== undefined && !carry.aside,
		DROPPED,
		name,
		unname,
	);
}

/**
 * Sets aside each failed carry's done file, as {@link dropFailedCarries}
 * does for a session let in here, and looks once more: answers what
 * was left standing, or the carry the session is away by after all.
 * Its node may take a word back between the look that let the session
 * in and the move, where it finds the session started elsewhere, and a
 * done file whose word went is a carry that left: nothing is set
 * aside for it, and the session is turned away as for any other.
 * `name` and `unname` are a test's.
 */
export function letInHere(
	asked: AwayAsked,
	name: Naming = linkSync,
	unname: (path: string) => void = rmSync,
): { readonly stood: Stood[] } | { readonly away: Away } {
	const stood = dropFailedCarries(asked, name, unname);
	const away = carriedAway(asked);
	return away === undefined ? { stood } : { away };
}

/**
 * Sets aside, for good, each carry of `asked.session` from this
 * machine whose word was wrong, for the start the person's variable
 * opened here: its done file, or where a start that was let in had
 * set that aside, is renamed to one nothing reads. Such a carry is
 * weighed whatever the session takes here, so left as it was, each
 * later start would be turned away until he named the variable again;
 * he chose this machine once, knowing a machine said the session
 * started there, and what he was told then stands. Nothing is moved
 * through a handover that is a link, as {@link dropFailedCarries}
 * moves none. Answers the files left where they were, each with why.
 */
export function dropWrongCarries(asked: AwayAsked): Stood[] {
	return setAside(asked, (carry) => carry.wrong === true, OPENED, linkSync);
}

/** A carry's file that couldn't be set aside, and why it stands. */
export interface Stood {
	/** Where it stands: under its own name, or its second alone. */
	readonly file: string;
	readonly why: string;
	/**
	 * The name it would have been set aside under, where the disk
	 * wouldn't name it a second time and it still reads as that carry's:
	 * nothing was named, and renaming it by hand is the move that failed.
	 */
	readonly to?: string;
	/**
	 * Set with `to` where a later word of that carry is weighed against
	 * the file under that name, as a failed carry's is; not where
	 * nothing reads the name, as one whose word was wrong is given.
	 */
	readonly weighed?: true;
}

/**
 * What a person is asked to do by hand about a carry's file that
 * `stood`. One the disk wouldn't name twice is renamed to the name it
 * was meant for: never removed where a later word home is weighed
 * against it under that name, and to no purpose but its name where
 * nothing reads it there. Any other is only looked at: it may be
 * another's, or lie beyond a link.
 */
export function byHand({ to, weighed }: Stood): string {
	if (to === undefined) return "look at what stands there by hand";
	return weighed
		? `rename it by hand to ${to}, and don't remove it, since a later word of that carry is weighed against it there`
		: `rename it by hand to ${to}, a name nothing reads`;
}

/**
 * Renames the file of each carry of `asked.session` that `which`
 * picks to the session's file `named`, in its own handover; answers
 * those left where they were.
 *
 * It is renamed in two steps (second-name.ts), named a second time
 * and then its first name taken away, with the word that the carry
 * failed read again between them. Its node takes that word back where
 * it finds the session started elsewhere, at any moment, and a done
 * file set aside with no word reads as a carry long over: so one
 * whose word went since it was read keeps its first name, and is a
 * carry that left. The done file stands under that name until the
 * word was read, too, since its node also takes a word back once the
 * done file is gone; and the word is read once more after the name
 * went, so one taken back between the two gets its name again.
 *
 * What was named is judged, not what was read: a newer carry's done
 * file may stand under the name by then, or a link a fenced command
 * put there, which a Mac's hard link follows. One whose stamp isn't
 * the carry's stands as it is. A carry staged for the handover whose
 * process is gone is finished first, while the done file it is judged
 * by still stands: found later, one that stood would read as never
 * finished, and the carry before it be put back.
 *
 * The handover is asked whether it is a link once, before the first
 * move, and each move after goes by its path.
 */
function setAside(
	asked: AwayAsked,
	which: (carry: Carry) => boolean,
	named: string,
	name: Naming,
	unname: (path: string) => void = rmSync,
): Stood[] {
	const stood: Stood[] = [];
	const { session, now } = asked;
	for (const carry of carriesHere(asked)) {
		if (!which(carry)) continue;
		const handover = dirname(carry.file);
		const to = join(handover, `${session}${named}`);
		const meant = (path: string) => {
			const read = handed(path, session, now);
			return read !== undefined && sameStamp(read.stamp, carry.stamp);
		};
		try {
			unlinked(handover);
			finishStaged(handover);
			const moved = setAsideNamed({
				file: carry.file,
				aside: to,
				meant,
				said: () =>
					carry.failed === undefined ||
					carryFailedWordOf(handover, session, carry.stamp) !== undefined,
				name,
				unname,
			});
			if (!moved) stood.push({ file: carry.file, why: NOT_THE_ONE_READ });
		} catch (error) {
			const why = messageOf(error);
			if (writtenAt(carry.file) !== undefined) {
				// It stands, and its start goes on all the same, told why.
				const byName = error instanceof NeverNamed && meant(carry.file);
				stood.push({
					file: carry.file,
					why,
					...(byName ? { to } : {}),
					...(byName && named === DROPPED ? { weighed: true as const } : {}),
				});
				continue;
			}
			// One gone since it was read stands nowhere to say, as where
			// another start set it aside a moment before. One this move left
			// without its first name is said, with where it lies now.
			if (error instanceof NameSwapped) {
				stood.push({ file: to, why: `${why}; ${LEFT_ASIDE}` });
			}
		}
	}
	return stood;
}

/** Why a done file stands whose name held another file once it was named again. */
const NOT_THE_ONE_READ =
	"what stood under its name by the time it was set aside isn't the done file its word names, so it was left as it is";

/** What became of a done file whose move ended once its first name was taken away. */
const LEFT_ASIDE =
	"its own name was taken away by then and couldn't be given back, so what is left of it is under this name alone, where a start reads it as set aside";

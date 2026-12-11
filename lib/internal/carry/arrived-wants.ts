/**
 * What a carried session waits on its person for, kept on the machine
 * it lands on.
 *
 * A session's question and its `Blocked:` are kept in a file under its
 * machine's state (../session/kept-wants.ts), which its start reads to
 * say them again. A carry places the same session on the same log on
 * another machine, where that file isn't: its start there said none of
 * what it waited on, or, with no file to say otherwise, what the newest
 * roll in its log had carried, or what an earlier stay there had left.
 * So its done file names them, and arriving writes them as the
 * session's own file here before its log is placed.
 *
 * A done file that says nothing of them, as an older harness's and a
 * resting session's that kept no file do, leaves what is kept here as
 * it was. One that names them is written over whatever lies here, none
 * included: it is the later word. One that names a list in which
 * nothing reads as a want says nothing either: none that could be read
 * is not none.
 */

import {
	carriedWants,
	type KeptWant,
	writeKept,
} from "../session/kept-wants.ts";
import { oneLine } from "../session/wants.ts";
import type { Handover } from "./handover.ts";
import { messageOf } from "./message.ts";

/**
 * A done file as it may name what its session waits on its person
 * for: its question and its `Blocked:`, as its kept file held them
 * where it left, none where none stood; absent from older harnesses,
 * from trees no session held, and for a session that kept no file.
 * Named here and not with the rest of a done file (handover.ts),
 * whose reader keeps every field it is given and judges none it
 * doesn't know: arriving alone reads this one, and one that is no want
 * never turns the done file away, since `carriedWants` leaves such a
 * one out.
 */
export interface WaitingHandover extends Handover {
	readonly wants?: unknown;
}

/** A want as a line that tells of it names it. */
const named = (want: KeptWant): string =>
	`${want.kind === "blocked" ? "Blocked" : "a question"}: ${oneLine(want.said)}`;

/** What a session's start says where what it waited on isn't kept. */
const INSTEAD =
	"its start here says what an earlier stay or its log's newest roll left instead.";

/**
 * Keeps what `handover` says its session waits on as that session's
 * own under `into`, this machine's state where none is named. Its
 * caller has held the done file to the session asked to arrive, since
 * the file kept is named for the session it names. A list in which
 * nothing reads as a want, and a reading or a write that fails, is
 * told to `left`, with what it waited on where that was read, and
 * nothing is thrown: the arrival is whole without it.
 */
export function keepArrivedWants(
	handover: WaitingHandover,
	into: string | undefined,
	left: ((why: string) => void) | undefined,
): void {
	if (!Array.isArray(handover.wants)) return;
	let wants: KeptWant[] | undefined;
	try {
		wants = carriedWants(handover.wants);
		if (wants.length === 0 && handover.wants.length > 0) {
			left?.(
				`What its done file says session ${handover.session} waits on names nothing that reads as a question or a Blocked, so none of it is kept here: ${INSTEAD}`,
			);
			return;
		}
		writeKept(handover.session, wants, into);
	} catch (error) {
		// Its work and its log still arrive; whoever reads this says the rest.
		const why = `(${messageOf(error)}): ${INSTEAD}`;
		if (wants === undefined) {
			left?.(
				`What its done file says session ${handover.session} waits on couldn't be read here ${why}`,
			);
		} else if (wants.length === 0) {
			left?.(
				`That session ${handover.session} waits on nothing couldn't be kept here ${why}`,
			);
		} else {
			left?.(
				`What session ${handover.session} waits on its person for couldn't be kept here ${why} It waited on ${wants.map(named).join("; ")}`,
			);
		}
	}
}

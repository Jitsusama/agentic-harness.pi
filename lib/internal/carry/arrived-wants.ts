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
 * included: it is the later word.
 */

import {
	carriedWants,
	type KeptWant,
	writeKept,
} from "../session/kept-wants.ts";
import type { Handover } from "./handover.ts";
import { messageOf } from "./message.ts";

/** A want as a line that tells of it names it. */
const named = (want: KeptWant): string =>
	`${want.kind === "blocked" ? "Blocked" : "a question"}: ${want.said}`;

/**
 * Keeps what `handover` says its session waits on as that session's
 * own under `into`, this machine's state where none is named. Its
 * caller has held the done file to the session asked to arrive, since
 * the file kept is named for the session it names. A write that fails
 * is told to `left`, with what it waited on, and nothing is thrown: the
 * arrival is whole without it.
 */
export function keepArrivedWants(
	handover: Handover,
	into: string | undefined,
	left: ((why: string) => void) | undefined,
): void {
	if (!Array.isArray(handover.wants)) return;
	const wants = carriedWants(handover.wants);
	try {
		writeKept(handover.session, wants, into);
	} catch (error) {
		// Its work and its log still arrive; whoever reads this says the rest.
		left?.(
			wants.length === 0
				? `That session ${handover.session} waits on nothing couldn't be kept here, so its start may say again what an earlier stay here left: ${messageOf(error)}`
				: `What session ${handover.session} waits on its person for couldn't be kept here, so its start says none of it: ${messageOf(error)} It waited on ${wants.map(named).join("; ")}`,
		);
	}
}

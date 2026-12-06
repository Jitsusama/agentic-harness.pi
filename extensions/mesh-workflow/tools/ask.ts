/**
 * The ask a tool opens with a message: who asks, and the record a
 * question to the person carries (lib/mesh/ask.ts).
 */

import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import {
	type AskFrom,
	type AskRecord,
	askOpened,
	askRefusal,
	asOmni,
} from "../../../lib/mesh/ask.ts";
import type { Omni } from "../../../lib/mesh/omni.ts";
import type { Local } from "./local.ts";

/**
 * Who asks, as a face shows it: the address this peer signs with, its
 * quest's title and id where its presence says them, and its machine.
 */
export function askerOf(at: Local, machine: string = thisMachine()): AskFrom {
	const quest = at.presences.of(at.peer.session)?.questInfo;
	const hypha = quest?.id ?? at.peer.quest;
	return {
		cell: at.peer.signature,
		...(quest?.title ? { name: quest.title } : {}),
		...(hypha ? { hypha } : {}),
		machine,
	};
}

/** An ask a message opens: its record and the `omni` it rides in. */
export interface Opening {
	readonly record: AskRecord;
	readonly omni: Omni;
}

/**
 * The ask a question to the person opens, carrying the question's own
 * words and no title or act, since the tool was given none; or why
 * the question goes with no record.
 */
export function questionAsk(
	at: Local,
	words: string,
	opened: Date = new Date(),
): Opening | { readonly unfit: string } {
	const record = askOpened(
		{ kind: "answer", from: askerOf(at), words },
		opened,
	);
	const unfit = askRefusal(record);
	return unfit === undefined ? { record, omni: asOmni(record) } : { unfit };
}

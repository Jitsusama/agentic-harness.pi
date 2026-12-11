/**
 * Whose words a session is given are, read from how they open: the
 * person's, a peer agent's, the machine's, or a program's under the
 * person's name. Split from steer.ts, which reads and takes the
 * inbox, since who a frame names changes for its own reasons.
 */

import { automatedReasonOf, isAutomatedText } from "../internal/automated.ts";
import { FROM_PERSON } from "./address.ts";
import {
	ASKING_FROM_OUTSIDE,
	MACHINE_SAYS,
	NOT_THE_PERSONS_STEER,
} from "./steer.ts";

/**
 * The askers the person's own steers read as, unnamed or by name, in
 * lower case, since the asker keeps the case of the `from` that
 * isFromPerson reads without it.
 */
const PERSON_ASKERS = new Set(["the person", FROM_PERSON, "joel"]);

/**
 * Who a frame extensions/mesh-workflow/steer.ts puts over an asker's
 * words names, in lower case, and the words after the frame; nothing
 * where `text` opens with no such frame.
 */
function askersFrame(
	text: string,
): { readonly asker: string; readonly words: string } | undefined {
	if (!text.startsWith("[")) return undefined;
	const at = text.indexOf(ASKING_FROM_OUTSIDE);
	const closed = text.indexOf("]");
	if (at < 0 || (closed >= 0 && closed < at)) return undefined;
	return {
		asker: text.slice(1, at).toLowerCase(),
		words: closed < 0 ? "" : text.slice(closed + 1),
	};
}

/**
 * Whether `text`, as a session is given it, is words a program sent
 * under the person's name: in the person's frame, yet opening after
 * it with the harness's header, as a launcher's line to every session
 * it reopens after a restart does. The header says no human wrote
 * them, and its opening alone decides, as for words under no frame
 * (`isAutomatedText`). The person's own words that quote the header
 * further in stay theirs. Known and kept: nothing tells a header the
 * person pasted first from one a program wrote, so such a line of
 * theirs reads as a program's. The frame over the words still names
 * the person to the model, which acts on them either way.
 */
export function isProgramsLineAsPerson(text: string): boolean {
	const frame = askersFrame(text);
	return (
		frame !== undefined &&
		PERSON_ASKERS.has(frame.asker) &&
		isAutomatedText(frame.words)
	);
}

/**
 * Whether `text`, as a session is given it, is a steer someone other
 * than the person wrote: the machine's, or a peer agent's asking from
 * outside the window, as extensions/mesh-workflow/steer.ts frames them.
 * They come under the harness's header, whose reason says so; logs
 * hold them from before they did, in frames with no header, which
 * without this read as the person's words. So do words a program
 * sent under the person's name (`isProgramsLineAsPerson`).
 */
export function isOthersSteerText(text: string): boolean {
	if (automatedReasonOf(text)?.endsWith(NOT_THE_PERSONS_STEER) === true) {
		return true;
	}
	if (text.startsWith(MACHINE_SAYS)) return true;
	const frame = askersFrame(text);
	if (frame === undefined) return false;
	return !PERSON_ASKERS.has(frame.asker) || isAutomatedText(frame.words);
}

/**
 * What a session says of its window in its presence: whether it has its
 * person's focus and since when (lib/mesh/presence-screen.ts).
 *
 * A machine's node puts to sleep and carries only sessions its person
 * is not looking at, and until 8 December no session said which those
 * were, so it kept every one. Two things say it here. While a session
 * runs, its terminal's focus reports do, which pi asks for in
 * fullscreen. As it parks, what the park learned of its window does,
 * since a parked session's presence stands as the park left it and is
 * all a node reads of a sleeper: the desktop put the window out of
 * sight, or it is a hosted conversation no window views. Where neither
 * is known the last focus heard stands, so a window left open in front
 * of its person is never said to be out of sight.
 */

import { hosted } from "../../lib/core/session/index.ts";
import type { Parking } from "../../lib/internal/session/park.ts";
import type { Peer } from "../../lib/mesh/peer.ts";
import { focusReport, isReply } from "../../lib/ui/terminal-reports.ts";
import { focusFrom } from "../../lib/ui/working-spinner.ts";

/**
 * Whether `data` says the window has focus (true), lost it (false) or
 * neither. A key or a click reaches only the focused window, but counts
 * only from a terminal `known` to report focus: one that reports none
 * never says focus left, and a key would read as focus kept for good.
 */
export function focusHeard(data: string, known: boolean): boolean | undefined {
	const report = focusReport(data);
	if (report !== undefined) return report === "in";
	if (!known || isReply(data)) return undefined;
	return focusFrom(data);
}

/**
 * Take `data`, which the terminal showing `peer`'s session sent at
 * `at`, into what its presence says of its window. A terminal is known
 * to report focus once the presence says anything of it.
 */
export function hearScreen(
	peer: Peer | undefined,
	data: string,
	at: number,
): void {
	if (!peer) return;
	const focused = focusHeard(data, peer.screen !== undefined);
	if (focused !== undefined) peer.setScreen(focused, at);
}

/**
 * Say in `peer`'s presence what its park, said at `at`, learned of its
 * window, before the presence says it parked: no focus, where the
 * desktop put the window out of sight or its host says no window views
 * it. Anything else leaves what the terminal last said, or nothing.
 */
export function sayParkedScreen(
	peer: Peer,
	parking: Parking,
	at: number,
): void {
	const unviewed = hosted()?.viewed?.(parking.session) === false;
	if (parking.outOfSight === true || unviewed) peer.setScreen(false, at);
}

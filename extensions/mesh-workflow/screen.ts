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
 * all a node reads of a sleeper: the park closed every window showing
 * it, or it is a hosted conversation no window views.
 *
 * Saying no focus of a window in front of its person is the costly
 * mistake, since a node acts on it, so wherever the last word heard may
 * no longer be of the window showing the session, it says nothing:
 *
 * - A hosted conversation's windows all send down one stream, which
 *   doesn't say which window spoke. Focus leaving one says nothing of
 *   the others, and a window joining reports nothing until its focus
 *   changes, so from what its windows send a hosted conversation says
 *   it has focus or says nothing. That it has none is said from what
 *   its host knows: at its park, and at each look of the clock, where
 *   the host says no window views it. A window that closes sends
 *   nothing, so until 11 December a conversation that ran on after
 *   its last one went said the focus that window last reported. A
 *   window joining may or may not have focus, so what a look said is
 *   unsaid by the next look that finds one on it, by the first thing
 *   a window sends where its host no longer says none views it, and
 *   by a park that begins with one on it. It makes no terminal one
 *   known to report focus. And no look is taken once a park begins:
 *   a host parking a conversation holds no screen for it a while,
 *   and answers as if no window viewed it.
 * - A held session is shown by whichever terminal joins it, and the one
 *   sign of a join is a resize. A terminal reports focus only as it
 *   changes, so after a resize a window that had lost focus is unsaid.
 * - A park taken back puts back what stood before it.
 * - A report that comes as a session reloads, before it is on the mesh
 *   again, is kept for the presence it makes.
 */

import { hosted } from "../../lib/core/session/index.ts";
import type { Parking } from "../../lib/internal/session/park.ts";
import type { Peer } from "../../lib/mesh/peer.ts";
import type { ScreenFocus } from "../../lib/mesh/presence-screen.ts";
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
 * Whether the host this process runs in says a window views `session`;
 * nothing where there is no host, it says nothing of windows, or asking
 * it throws.
 */
export function hostViews(session: string): boolean | undefined {
	try {
		return hosted()?.viewed?.(session);
	} catch {
		return undefined;
	}
}

/** What one session's presence says of its window, as it is heard. */
export interface ScreenSaying {
	/**
	 * Take `data`, which the terminal showing the session sent at `at`.
	 * A terminal is known to report focus once the presence says
	 * anything of it. With no `peer` yet, a focus report is kept for
	 * {@link ScreenSaying.onMesh}.
	 */
	heard(peer: Peer | undefined, data: string, at: number): void;
	/** The session is on the mesh as `peer`: say the report kept for it. */
	onMesh(peer: Peer): void;
	/** Another terminal may show the session now, as after a resize. */
	shownAnew(peer: Peer | undefined): void;
	/**
	 * The clock's look, at `at`: no focus where its host says no window
	 * views it, and that unsaid where one does again. Nothing once its
	 * park has begun, and nothing where the host's answer throws.
	 */
	looked(peer: Peer, at: number): void;
	/**
	 * Its park, said at `at`, begins, before the presence says it
	 * parked: no focus, where its host says no window views it.
	 */
	parking(peer: Peer, parking: Parking, at: number): void;
	/** Its park closed every window showing it, as of `at`. */
	outOfSight(peer: Peer, at: number): void;
	/** Its park is taken back: what it said before it stands again. */
	parkUndone(peer: Peer): void;
}

/** What a session says of its window, nothing heard yet. */
export function createScreenSaying(): ScreenSaying {
	// The last focus report heard while the session had no peer.
	let kept: { readonly focused: boolean; readonly at: number } | undefined;
	// What the presence said as its park began, nothing included.
	let beforePark: { readonly said: ScreenFocus | undefined } | undefined;

	// Whether its host says a window views it; nothing where it can't.
	const viewed = hostViews;
	// Awake in a host, no focus is said by a look alone: what its
	// windows send says focus or nothing.
	const lookSaidNone = (peer: Peer) =>
		hosted() !== undefined && peer.screen?.focused === false;
	// A window is on it again, as far as its host says: what a look
	// said of none is unsaid.
	const unsayLook = (peer: Peer) => {
		if (lookSaidNone(peer) && viewed(peer.session) !== false) {
			peer.sayScreen(undefined);
		}
	};

	const say = (peer: Peer, focused: boolean, at: number) => {
		// One stream for every window on a hosted conversation: focus
		// leaving one of them says nothing of the rest.
		if (!focused && hosted()) peer.sayScreen(undefined);
		else peer.setScreen(focused, at);
	};

	return {
		heard(peer, data, at) {
			if (!peer) {
				const report = focusReport(data);
				if (report !== undefined) kept = { focused: report === "in", at };
				return;
			}
			unsayLook(peer);
			const known = peer.screen !== undefined && !lookSaidNone(peer);
			const focused = focusHeard(data, known);
			if (focused !== undefined) say(peer, focused, at);
		},
		onMesh(peer) {
			const report = kept;
			kept = undefined;
			if (report !== undefined) say(peer, report.focused, report.at);
		},
		shownAnew(peer) {
			if (peer?.screen?.focused === false) peer.sayScreen(undefined);
		},
		looked(peer, at) {
			if (beforePark !== undefined) return;
			if (viewed(peer.session) === false) peer.setScreen(false, at);
			else unsayLook(peer);
		},
		parking(peer, parking, at) {
			unsayLook(peer);
			beforePark = { said: peer.screen };
			if (hosted()?.viewed?.(parking.session) === false) {
				peer.setScreen(false, at);
			}
		},
		outOfSight(peer, at) {
			peer.setScreen(false, at);
		},
		parkUndone(peer) {
			if (beforePark === undefined) return;
			peer.sayScreen(beforePark.said);
			beforePark = undefined;
		},
	};
}

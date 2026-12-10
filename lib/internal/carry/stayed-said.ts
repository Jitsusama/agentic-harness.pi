/**
 * How a carry that went says which trees it left on the machine it
 * left: on the session's screen where it has one, and on standard
 * error where no screen took them or the pi is a host, whose journal
 * outlasts the session. A tree left behind is said somewhere that
 * stays, or its work is found only by reading the machine by hand.
 * A path is written with its breaks as codes and a why on one line,
 * since either may hold a file's name: each tree is one line.
 */

import { codesShown, oneLine } from "../../mesh/one-line.ts";

/** A tree a carry left here, and why. */
export interface Stayed {
	readonly path: string;
	readonly why: string;
}

/** A session's screen, as much of it as saying what stayed needs. */
export interface Screen {
	readonly hasUI: boolean;
	readonly ui: {
		readonly notify: (text: string, kind: "warning") => void;
	};
}

/**
 * Tells the session's screen which trees its carry to `to` left here,
 * answering whether it took them: not where it has none, nor where it
 * throws. Its done file is written by now, so the carry went: a stale
 * screen that threw past here would report it as refused, and let a
 * second carry write its work again.
 */
export function saidOnScreen(
	screen: Screen,
	to: string,
	stayed: readonly Stayed[],
): boolean {
	try {
		if (!screen.hasUI) return false;
		screen.ui.notify(
			`Carried to ${to}, but these trees stay here:\n${stayed.map((one) => `${codesShown(one.path)}: ${oneLine(one.why)}`).join("\n")}`,
			"warning",
		);
		return true;
	} catch {
		// The screen is gone with its context, so it took nothing.
		return false;
	}
}

/**
 * Says on standard error, as `who`, which trees `id`'s carry to `to`
 * left here. A line a tree, each naming the carry and the session,
 * since a journal is searched by the line; a path is written with its
 * breaks as codes and a why on one line, so neither forges a line of
 * another session's.
 */
export function saidUnseen(
	who: string,
	id: string,
	to: string,
	stayed: readonly Stayed[],
): void {
	for (const one of stayed) {
		try {
			process.stderr.write(
				`${who}: ${id}: Carried to ${oneLine(to)}, but this tree stays here: ${codesShown(one.path)}: ${oneLine(one.why)}\n`,
			);
		} catch {
			// Standard error is closed; the carry went either way.
		}
	}
}

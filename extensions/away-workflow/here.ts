/**
 * What a run that settled with its person not away says it needs them
 * for, and what takes that back.
 *
 * Three things are said, each a want the launcher lists: a reply that
 * asks (asking.ts), as a question; a reply that ends `Blocked:`, which
 * said a want only while away, though the machine's word of an absence
 * can be wrong for a day; and a reply that answered a line they wrote
 * while no window showed it (answered.ts). The question and the
 * `Blocked:` are kept on disk (kept-wants.ts).
 *
 * A line the person writes settles them, typed here or sent from the
 * launcher: before this their words from the launcher answered a
 * question and left it listed.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { hosted } from "../../lib/core/session/index.ts";
import { blockedLine, endingOf } from "../../lib/internal/session/ending.ts";
import { sessionWants } from "../../lib/internal/session/wants.ts";
import {
	type Answering,
	answeredLine,
	answersLine,
	freshAnswering,
	heard,
} from "./answered.ts";
import { askIn } from "./asking.ts";
import { type KeptWants, sweepKept } from "./kept-wants.ts";

/** What the session's events tell of its person being here. */
export interface HereWants {
	/** Their line arrived, written at `at`: what asked for them is answered. */
	wrote(at: number): void;
	/** A run settled on `text` with them not away, in a session they can read. */
	settled(ctx: ExtensionContext, text: string, now?: number): void;
	/** A key, a click or focus came in its window. */
	present(): void;
	/** Take up what the session's file says still stands. */
	restore(): void;
}

/** Whether a window shows this session's conversation, as its host says. */
function unseen(ctx: ExtensionContext): boolean {
	const host = hosted();
	return (
		host !== undefined &&
		host.viewed?.(ctx.sessionManager.getSessionId()) !== true
	);
}

/** The wants of a session whose person is not away, over `wanting`. */
export function hereWants(wanting: KeptWants): HereWants {
	const answering: Answering = freshAnswering();
	return {
		wrote(at) {
			wanting.settle("question");
			wanting.settle("blocked");
			heard(answering, at);
		},
		settled(ctx, text, now = Date.now()) {
			const answers = answersLine(answering, now);
			const ending = endingOf(text);
			if (ending === "blocked") {
				wanting.say("blocked", blockedLine(text) ?? "Blocked", undefined, text);
				return;
			}
			const asked = askIn(text);
			if (asked !== undefined) {
				// Its line asks; the launcher shows the whole.
				wanting.say("question", asked, undefined, text);
				return;
			}
			if (ending === undefined && answers && unseen(ctx)) {
				wanting.sayAnswered(answeredLine(text), text);
			}
		},
		present() {
			if (wanting.standing("question")?.answered) wanting.settle("question");
		},
		restore() {
			sweepKept(Date.now());
			wanting.restore((kind) => sessionWants().stands?.(kind) ?? false);
		},
	};
}

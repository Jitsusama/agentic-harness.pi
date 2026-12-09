/**
 * Change Read Interceptor Extension
 *
 * A session that reads one change's state twice within ten minutes is
 * waiting on it by looking. Where the machine's node tells of the
 * change running, the read's result is followed by a note that the
 * node now watches the change for the session, and the session is
 * told once, as a background job's result, when the change comes to
 * rest. So it reads the change once more for the details instead of
 * every half minute until then (`reads.ts` says which reads are told, `word.ts`
 * what is watched and said, `watching.ts` how reads are counted).
 *
 * Nothing is refused or changed: the read runs as it was asked. Where
 * no node tells, nothing is said at all.
 */

import { setTimeout as delay } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../../lib/core/session/index.ts";
import { findJobHost } from "../../lib/jobs/index.ts";
import { takesUpCarried } from "../../lib/jobs/take-up.ts";
import {
	newReadWatching,
	type ReadDeps,
	type ReadWatching,
	rearmWords,
} from "../../lib/mesh/read-watching.ts";
import { findSenseWatcher } from "../../lib/mesh/sense-watch.ts";
import { changeReads } from "./reads.ts";
import { countRead, takeUpRead } from "./watching.ts";
import { WORD_WORK } from "./word.ts";

/** The slot keeping a session's reads of changes across its reloads. */
const READS_SLOT = "agentic-harness.change-read-interceptor.reads.v1";

/** The reads of the session whose hook is running. */
function readsHere(): ReadWatching {
	return sessionSlot(READS_SLOT, undefined, newReadWatching);
}

export default function changeReadInterceptor(pi: ExtensionAPI) {
	const deps: ReadDeps = {
		watcher: () => findSenseWatcher(pi.events),
		jobs: () => findJobHost(pi.events),
		now: Date.now,
		later: (ms, fn) => {
			const timer = setTimeout(fn, ms);
			timer.unref();
			return () => clearTimeout(timer);
		},
		wait: (ms) => delay(ms, undefined, { ref: false }),
	};

	// A reload ended the watcher the standing watches went by: this
	// load's takes them up.
	pi.on("session_start", () => {
		rearmWords(readsHere(), deps.watcher);
	});

	takesUpCarried(pi.events, WORD_WORK, (work) =>
		takeUpRead(readsHere(), work, deps),
	);

	pi.on("tool_result", async (event) => {
		// A command that reads a change's checks ends in an error while
		// they run or fail, and is a read all the same; a tool that
		// failed read nothing.
		if (event.isError && event.toolName !== "bash") return undefined;
		const reads = changeReads(event.toolName, event.input);
		if (reads.length === 0) return undefined;
		const state = readsHere();
		// Together, so a call reading three changes is held no longer
		// than one reading one.
		const notes = (
			await Promise.all(reads.map((read) => countRead(state, read, deps)))
		).filter((note) => note !== undefined);
		if (notes.length === 0) return undefined;
		return {
			content: [
				...event.content,
				{ type: "text", text: `\n${notes.join("\n")}` },
			],
		};
	});
}

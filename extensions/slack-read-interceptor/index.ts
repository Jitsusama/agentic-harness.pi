/**
 * Slack Read Interceptor Extension
 *
 * A session that reads one Slack thread or channel twice within ten
 * minutes is waiting on it by looking. Where the machine's node tells
 * of the thread, the read's result is followed by a note that the node
 * now watches it for the session, and the session is told once, as a
 * background job's result, when a message or a reply arrives. So it
 * reads the thread once more for what was said instead of every
 * minute until then (`reads.ts` says which reads are told, `word.ts`
 * what is watched and said, `settings.ts` the one setting;
 * `lib/mesh/read-watching.ts` counts the reads).
 *
 * Nothing is refused or changed: the read runs as it was asked. On a
 * machine whose config names no workspace nothing is done, and where
 * no node tells of the thread nothing is said. Which realm's node
 * reads Slack is the machine's to say, so no realm is named here: a
 * session in any says the sense, and a node that takes it and never
 * reads the thread tells nothing.
 */

import { setTimeout as delay } from "node:timers/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../../lib/core/session/index.ts";
import { findJobHost } from "../../lib/jobs/index.ts";
import { takesUpCarried } from "../../lib/jobs/take-up.ts";
import {
	countUnitRead,
	newReadWatching,
	type ReadDeps,
	type ReadWatching,
	rearmWords,
	takeUpUnitRead,
} from "../../lib/mesh/read-watching.ts";
import { findSenseWatcher } from "../../lib/mesh/sense-watch.ts";
import { slackReads } from "./reads.ts";
import { type Settled, settledWorkspace } from "./settings.ts";
import { SLACK_WORD_WORK, takeUpSlackWord, watchSlackWord } from "./word.ts";

/** The slot keeping a session's reads of Slack across its reloads. */
const READS_SLOT = "agentic-harness.slack-read-interceptor.reads.v1";

/**
 * The most threads and channels watched for a session at once. The
 * change read interceptor takes six of a cell's sixteen senses; four
 * here leave six for what the session asks for itself and for the
 * review tool's watches.
 */
const SLACK_WATCHES_MOST = 4;

/** The reads of the session whose hook is running. */
function readsHere(): ReadWatching {
	return sessionSlot(READS_SLOT, undefined, () =>
		newReadWatching(SLACK_WATCHES_MOST),
	);
}

/** What the extension runs by, where a test stands in for the machine. */
export interface SlackReadFrom {
	/** What the machine's config settles of the workspace. */
	readonly settled?: () => Promise<Settled>;
}

export default function slackReadInterceptor(
	pi: ExtensionAPI,
	from: SlackReadFrom = {},
) {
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
	/** The workspace the config names, as this load's start read it. */
	let workspace: string | undefined;

	pi.on("session_start", async (_event, ctx) => {
		// A reload ended the watcher the standing watches went by: this
		// load's takes them up.
		rearmWords(readsHere(), deps.watcher);
		let settled: Settled;
		try {
			settled = await (from.settled ?? settledWorkspace)();
		} catch {
			// A config that can't be read names no workspace.
			settled = {};
		}
		workspace = settled.workspace;
		if (settled.warning !== undefined) {
			ctx.ui.notify(settled.warning, "warning");
		}
	});

	takesUpCarried(pi.events, SLACK_WORD_WORK, (work) => {
		const state = readsHere();
		return takeUpUnitRead(state, deps, (held, ended) =>
			takeUpSlackWord(work, deps, held, ended),
		);
	});

	pi.on("tool_result", async (event) => {
		// A tool that failed read nothing.
		if (event.isError) return undefined;
		const reads = slackReads(event.toolName, event.input, workspace);
		if (reads.length === 0) return undefined;
		const state = readsHere();
		const notes = (
			await Promise.all(
				reads.map((read) =>
					countUnitRead(state, read.unit, deps, (ended) =>
						watchSlackWord(read, deps, ended),
					),
				),
			)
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

/**
 * The change, line, thread and forge capabilities the draft tests share:
 * one change on a forge, a thread anchored on one of its lines, and a
 * forge that batches anchored reviews but declines to thread onto a
 * top-level message. The thread is anchored so the reply a test
 * publishes is an ordinary thread reply, which those capabilities take.
 */

import type {
	ConversationCapabilities,
	LineAnchor,
	Message,
	ReviewTarget,
	Thread,
} from "../../../../../lib/core/review/index.ts";

/** The change under review: o/r#7 on the forge. */
export const target: ReviewTarget = {
	kind: "change",
	change: {
		provider: "forge",
		repo: { key: "forge:o/r" },
		id: "7",
		label: "o/r#7",
	},
};

/** Line 3 of lib/app.ts, on the change's side. */
export const anchor: LineAnchor = {
	subject: "line",
	path: "lib/app.ts",
	blob: "new",
	line: 3,
};

/** The comment the thread opens with, which the reaction tests react to. */
export const question: Message = {
	id: "c1",
	author: { id: "someone" },
	body: "why?",
};

/** An open thread on {@link anchor}, opened by {@link question}. */
export const thread: Thread = {
	id: "t1",
	resolved: false,
	anchor,
	comments: [question],
};

/** What the forge can do with a conversation. */
export const capabilities: ConversationCapabilities = {
	anchoredBatchReview: true,
	fileLevelComments: "batch",
	multiLineRanges: true,
	unresolve: true,
	reactions: ["rocket"],
	topLevelThreading: false,
	staleness: "pinned",
};

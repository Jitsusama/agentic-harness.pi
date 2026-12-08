/**
 * The compaction workflow keeps a cache marker where each session's
 * last answered request ended: session by session, for the session's
 * own turns alone, across every conversation of one process, and no
 * longer once the marker itself is found to get requests refused.
 */

import { readFileSync, rmSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it } from "vitest";
import {
	lastEndLog,
	registerLastEnd,
} from "../../../extensions/compaction-workflow/last-end.ts";

const MARK = { type: "ephemeral" };
const text = (words: string) => ({ type: "text", text: words });
const user = (...content: unknown[]) => ({ role: "user", content });
const answered = (...content: unknown[]) => ({ role: "assistant", content });
const marked = (words: string) => ({ ...text(words), cache_control: MARK });

type Handler = (event: unknown, ctx: unknown) => unknown;

/**
 * The handlers one conversation's copy of the workflow registers, by
 * the event each hears. A host loads a copy for each conversation.
 */
function registered(): Map<string, Handler> {
	const heard = new Map<string, Handler>();
	const pi = {
		on: (name: string, fn: Handler) => {
			heard.set(name, fn);
		},
	} as unknown as ExtensionAPI;
	registerLastEnd(pi);
	return heard;
}

const session = (id: string, api = "anthropic-messages") => ({
	sessionManager: { getSessionId: () => id },
	model: { api },
});

function handler(heard: Map<string, Handler>, name: string): Handler {
	const found = heard.get(name);
	if (!found) throw new Error(`no ${name} handler registered`);
	return found;
}

/** What the workflow makes of a request sent outside the session's turns. */
function aside(
	heard: Map<string, Handler>,
	id: string,
	messages: unknown[],
	api?: string,
) {
	return handler(heard, "before_provider_request")(
		{ payload: { model: "m", messages } },
		session(id, api),
	) as { messages: unknown[] } | undefined;
}

/** What it makes of a turn's request, or nothing when it is left alone. */
function sends(
	heard: Map<string, Handler>,
	id: string,
	messages: unknown[],
	api?: string,
) {
	handler(heard, "context")({}, session(id, api));
	return aside(heard, id, messages, api);
}

/** The provider's answer to the request `id` sent last. */
function answers(heard: Map<string, Handler>, id: string, status: number) {
	handler(heard, "after_provider_response")({ status }, session(id));
}

/** A turn's request sent and answered well. */
function goes(heard: Map<string, Handler>, id: string, messages: unknown[]) {
	const sent = sends(heard, id, messages);
	answers(heard, id, 200);
	return sent;
}

/** What the log says happened, in order. */
function logged(): { session?: string; event?: string }[] {
	let lines: string;
	try {
		lines = readFileSync(lastEndLog(), "utf8");
	} catch {
		return [];
	}
	return lines
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line));
}

const opening = [user(marked("go"))];
const next = [user(text("go")), answered(text("gone")), user(marked("on"))];
const later = [...next.slice(0, 2), user(text("on")), user(marked("more"))];
const further = [...later.slice(0, 3), user(text("more")), user(marked("yet"))];
const cut = [user(marked("a summary"))];
const cutOn = [user(text("a summary")), user(marked("on"))];
const other = [user(marked("summarise what was said"))];

beforeEach(() => {
	// What is kept for the process, so each case starts with none.
	delete (globalThis as Record<symbol, unknown>)[
		Symbol.for("agentic-harness.compaction.last-end")
	];
	rmSync(lastEndLog(), { force: true });
});

describe("the last request's end", () => {
	it("is marked in the session's next request", () => {
		const heard = registered();

		expect(goes(heard, "a", opening), "the first").toBeUndefined();
		const second = goes(heard, "a", next);
		const third = goes(heard, "a", later);

		expect(second?.messages[0]).toEqual(user(marked("go")));
		expect(third?.messages[2], "where the second ended").toEqual(
			user(marked("on")),
		);
		expect(third?.messages[0], "no longer where the first did").toEqual(
			user(text("go")),
		);
	});

	it("is kept session by session", () => {
		const heard = registered();

		goes(heard, "a", opening);

		expect(sends(heard, "b", next), "another session's").toBeUndefined();
		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	// A request sent again after a failed call must still find the last
	// end that was cached, which is the answered request's, not its own.
	it.each([
		["overloaded", 529],
		["rate limited", 429],
		["failing", 500],
	])(
		"stays where the last answered request ended when the next is %s",
		(_, status) => {
			const heard = registered();
			goes(heard, "a", opening);

			sends(heard, "a", next);
			answers(heard, "a", status);

			expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
		},
	);

	it("stays there when the next request is never answered", () => {
		const heard = registered();
		goes(heard, "a", opening);

		sends(heard, "a", next);

		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	// A summary or a side call goes through the same hook with other
	// messages: marked or kept, it would lose the conversation's end.
	it("leaves alone a request that is not one of the session's turns, and keeps nothing of it", () => {
		const heard = registered();
		goes(heard, "a", opening);

		expect(aside(heard, "a", other), "the side call").toBeUndefined();
		answers(heard, "a", 200);

		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	it("takes no side call's answer for the turn's still to come", () => {
		const heard = registered();
		goes(heard, "a", opening);

		sends(heard, "a", next);
		aside(heard, "a", other);
		answers(heard, "a", 200);

		expect(sends(heard, "a", later)?.messages[0]).toEqual(user(marked("go")));
	});

	it("takes each answer once", () => {
		const heard = registered();
		goes(heard, "a", opening);
		goes(heard, "a", next);

		answers(heard, "a", 400);

		expect(sends(heard, "a", later)?.messages[2]).toEqual(user(marked("on")));
	});

	it("is marked only for a model that speaks the messages API", () => {
		const heard = registered();
		goes(heard, "a", opening);

		expect(
			sends(heard, "a", next, "openai-responses"),
			"another API",
		).toBeUndefined();
		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	it("is kept across a new copy of the workflow, as a reload loads", () => {
		goes(registered(), "a", opening);

		expect(sends(registered(), "a", next)?.messages[0]).toEqual(
			user(marked("go")),
		);
	});

	it("is kept for the sessions heard from last, sixty-four of them", () => {
		const heard = registered();
		const others = Array.from({ length: 63 }, (_, at) => `s${at}`);

		goes(heard, "a", opening);
		for (const id of others) goes(heard, id, opening);
		goes(heard, "a", next);
		goes(heard, "one more", opening);

		expect(sends(heard, "a", later), "heard from since").toBeDefined();
		expect(sends(heard, "s1", next), "the next oldest").toBeDefined();
		expect(sends(heard, "s0", next), "the oldest").toBeUndefined();
	});
});

describe("a marked request that is refused", () => {
	/** `id` sends a marked request, which is refused. */
	function refusedIn(heard: Map<string, Handler>, id: string) {
		goes(heard, id, opening);
		expect(sends(heard, id, next), "marked").toBeDefined();
		answers(heard, id, 400);
	}

	it("is sent again with no marker", () => {
		const heard = registered();
		refusedIn(heard, "a");

		expect(sends(heard, "a", next)).toBeUndefined();
	});

	it("ends the marking for its session once the same request goes through unmarked", () => {
		const heard = registered();
		refusedIn(heard, "a");
		goes(heard, "a", next);
		goes(heard, "b", opening);

		expect(sends(heard, "a", later), "the refused session's").toBeUndefined();
		expect(sends(heard, "b", next), "another session's").toBeDefined();
	});

	it("stays unmarked while the request sent again is only failing", () => {
		const heard = registered();
		refusedIn(heard, "a");
		sends(heard, "a", next);
		answers(heard, "a", 529);

		expect(sends(heard, "a", next), "still to be shown").toBeUndefined();
		expect(logged().map((line) => line.event)).toEqual(["refused"]);
	});

	it("ends it too once a request that has grown since goes through unmarked", () => {
		const heard = registered();
		refusedIn(heard, "a");
		goes(heard, "a", later);

		expect(sends(heard, "a", further)).toBeUndefined();
	});

	// A request grown too long is refused as well, and pi then sends a
	// shorter conversation, which going through says nothing of the marker.
	it("is not the marker's doing when a conversation cut short then goes through", () => {
		const heard = registered();
		refusedIn(heard, "a");
		goes(heard, "a", cut);

		expect(sends(heard, "a", cutOn)?.messages[0]).toEqual(
			user(marked("a summary")),
		);
		expect(logged().at(-1)?.event).toBe("cleared");
	});

	// A request is refused for other reasons too, one grown too long
	// among them, and then it is refused with no marker as well.
	it("is not the marker's doing when it is refused unmarked too, and the marking goes on", () => {
		const heard = registered();
		refusedIn(heard, "a");
		sends(heard, "a", next);
		answers(heard, "a", 400);

		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	it("ends the marking everywhere in the process once three sessions' are the marker's doing", () => {
		for (const id of ["a", "b"]) {
			const heard = registered();
			refusedIn(heard, id);
			goes(heard, id, next);
		}
		const third = registered();
		goes(third, "d", opening);
		refusedIn(third, "c");
		expect(sends(third, "d", next), "after two").toBeDefined();
		goes(third, "c", next);

		expect(sends(third, "d", next), "after three").toBeUndefined();
		expect(
			sends(registered(), "e", opening),
			"a session not yet heard from",
		).toBeUndefined();
		goes(registered(), "e", opening);
		expect(
			sends(registered(), "e", next),
			"in a copy loaded after",
		).toBeUndefined();
	});

	it("goes on when a request it left alone is refused", () => {
		const heard = registered();

		sends(heard, "a", opening);
		answers(heard, "a", 400);
		goes(heard, "a", opening);

		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	it("is written down, with what was made of it", () => {
		const heard = registered();
		refusedIn(heard, "a");
		goes(heard, "a", next);
		refusedIn(heard, "b");
		sends(heard, "b", next);
		answers(heard, "b", 400);

		expect(logged().map((line) => `${line.session} ${line.event}`)).toEqual([
			"a refused",
			"a stopped",
			"b refused",
			"b cleared",
		]);
	});

	it("is written in the workflow's state folder", () => {
		expect(lastEndLog()).toMatch(/compaction-workflow\/last-end\.jsonl$/);
	});

	it("says in the log when it stops for every session", () => {
		const heard = registered();
		for (const id of ["a", "b", "c"]) {
			refusedIn(heard, id);
			goes(heard, id, next);
		}

		expect(logged().at(-1)?.event).toBe("stopped for all");
	});
});

/**
 * The compaction workflow keeps a cache marker where each session's
 * request before ended, session by session, and stops for good once
 * a request it marked is refused.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { registerLastEnd } from "../../../extensions/compaction-workflow/last-end.ts";

const MARK = { type: "ephemeral" };
const text = (words: string) => ({ type: "text", text: words });
const user = (...content: unknown[]) => ({ role: "user", content });
const answered = (...content: unknown[]) => ({ role: "assistant", content });
const marked = (words: string) => ({ ...text(words), cache_control: MARK });

type Handler = (event: unknown, ctx: unknown) => unknown;

/** The handlers the workflow registers, by the event each hears. */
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

const session = (id: string) => ({
	sessionManager: { getSessionId: () => id },
});

/** What the workflow makes of a request `id` sends, or nothing when it is left alone. */
function sends(heard: Map<string, Handler>, id: string, messages: unknown[]) {
	const handler = heard.get("before_provider_request");
	if (!handler) throw new Error("no request handler registered");
	return handler({ payload: { model: "m", messages } }, session(id)) as
		| { messages: unknown[] }
		| undefined;
}

const opening = [user(marked("go"))];
const next = [user(text("go")), answered(text("gone")), user(marked("on"))];
const later = [...next.slice(0, 2), user(text("on")), user(marked("more"))];

describe("the last request's end", () => {
	it("is marked in the session's next request", () => {
		const heard = registered();

		expect(sends(heard, "a", opening), "the first").toBeUndefined();
		const second = sends(heard, "a", next);
		const third = sends(heard, "a", later);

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

		sends(heard, "a", opening);

		expect(sends(heard, "b", next), "another session's").toBeUndefined();
		expect(sends(heard, "a", next)?.messages[0]).toEqual(user(marked("go")));
	});

	it("is marked no more once a marked request is refused", () => {
		const heard = registered();
		const answer = heard.get("after_provider_response");
		if (!answer) throw new Error("no response handler registered");

		sends(heard, "a", opening);
		answer({ status: 400 }, session("a"));
		expect(sends(heard, "a", next), "refused unmarked").toBeDefined();
		answer({ status: 400 }, session("a"));

		expect(sends(heard, "a", later)).toBeUndefined();
		expect(sends(heard, "b", opening)).toBeUndefined();
		expect(sends(heard, "b", next), "another session's too").toBeUndefined();
	});

	it("goes on after a request it marked is answered", () => {
		const heard = registered();
		const answer = heard.get("after_provider_response");

		sends(heard, "a", opening);
		sends(heard, "a", next);
		answer?.({ status: 200 }, session("a"));

		expect(sends(heard, "a", later)?.messages[2]).toEqual(user(marked("on")));
	});
});

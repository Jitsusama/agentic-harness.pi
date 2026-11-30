// The host's words for a begin it refused as too late, and what it tells
// a caller of a child's answer.
import { describe, expect, it } from "vitest";
import {
	beganTooLate,
	fromChild,
} from "../../../host/service/child-requests.ts";

describe("a begin refused as too late", () => {
	// F17 on #2097: each part rounded alone could add up past the whole.
	it("says a weighing and a turn's wait that add up to the time it spent", () => {
		const reply = beganTooLate("open-1", 2_400, 10_000, {
			kind: "turn",
			weighedMs: 1_500,
		});

		expect(reply.ok ? "" : reply.error.message).toContain(
			"The host spent 2 s of its 10 s before it could begin this one, 2 s weighing the conversations it runs and 0 s waiting for its turn",
		);
	});
});

/** What a child writes for a request it couldn't read (dispatch.ts). */
const UNREAD = {
	v: 1,
	id: null,
	ok: false,
	error: { code: "invalid_request", message: "Invalid host control request" },
};

/** A child's answer as the line it writes. */
function line(reply: unknown): Buffer {
	return Buffer.from(JSON.stringify(reply));
}

describe("what the host tells a caller of a child's answer", () => {
	// F5 on #2492: a child older than a field the request carries refuses
	// it unread, with no id, since it read none. The host asks a child one
	// request a connection, so that refusal answers this one, and its
	// caller asks again without the field (scripts/host-memory.ts).
	it("passes on a refusal the child gave unread as the caller's own request's, where the caller asks again", () => {
		const told = fromChild(line(UNREAD), "snap", {
			unreadRefusalAnswers: true,
		});

		expect(told).toEqual({
			v: 1,
			id: "snap",
			ok: false,
			error: {
				code: "invalid_request",
				message: "Invalid host control request",
			},
		});
	});

	// F36/F43 on #2492: every routed request reads a child's answer, and a
	// spawn that is told invalid_request sheds the fence's first stage and
	// asks again, so only a caller that asks for it is told the refusal.
	it("says a child that refused unread didn't answer, where the caller didn't ask to be told", () => {
		const told = fromChild(line(UNREAD), "begin");

		expect(told).toMatchObject({
			id: "begin",
			ok: false,
			error: { code: "child_unreachable" },
		});
	});

	it("says a child that answered another request didn't answer", () => {
		const told = fromChild(
			line({ v: 1, id: "other", ok: true, result: {} }),
			"snap",
		);

		expect(told).toMatchObject({
			id: "snap",
			ok: false,
			error: { code: "child_unreachable" },
		});
	});

	// F48/F50 on #2504: each of these is a case the caller's opt-in must
	// not take as its own refusal, so each runs with it on.
	it("says a child that refused another request unread didn't answer, though the caller asks to be told", () => {
		const told = fromChild(
			line({
				v: 1,
				id: "other",
				ok: false,
				error: { code: "invalid_request", message: "Invalid" },
			}),
			"snap",
			{ unreadRefusalAnswers: true },
		);

		expect(told).toMatchObject({
			ok: false,
			error: { code: "child_unreachable" },
		});
	});

	it("says a child's unread failure of another kind didn't answer, though the caller asks to be told", () => {
		const told = fromChild(
			line({
				v: 1,
				id: null,
				ok: false,
				error: { code: "internal", message: "Broke" },
			}),
			"snap",
			{ unreadRefusalAnswers: true },
		);

		expect(told).toMatchObject({
			id: "snap",
			ok: false,
			error: { code: "child_unreachable" },
		});
	});
});

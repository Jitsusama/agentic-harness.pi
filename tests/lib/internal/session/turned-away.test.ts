/** The session a pi turned away at its start, and what it was told. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Host, installHost } from "../../../../lib/core/session/host.ts";
import {
	awayForNow,
	letIn,
	staysOpen,
	turnAway,
	turnedAway,
} from "../../../../lib/internal/session/turned-away.ts";

const SESSION = "01a19111-turned";

afterEach(() => {
	letIn(SESSION);
	letIn("another");
});

describe("a session turned away while it stays open here", () => {
	it("is said to stay open, as one turned away at its start isn't", () => {
		turnAway(SESSION, "It is being carried to penelope.", "open");

		expect(turnedAway(SESSION)).toBe("It is being carried to penelope.");
		expect(staysOpen(SESSION), "the one being carried").toBe(true);
		expect(staysOpen("another"), "a session nothing turned away").toBe(false);

		// A plain pi holds one mark, so this takes the first one's place.
		turnAway("another", "It runs on laptop.");

		expect(staysOpen("another"), "the one turned away at its start").toBe(
			false,
		);
	});

	it("is no longer said to once it is let in, or turned away at a start", () => {
		turnAway(SESSION, "It is being carried to penelope.", "open");
		letIn(SESSION);

		expect(staysOpen(SESSION), "once let in").toBe(false);

		turnAway(SESSION, "It is being carried to penelope.", "open");
		turnAway(SESSION, "It runs on penelope.");

		expect(staysOpen(SESSION), "once a start turned it away").toBe(false);
	});
});

describe("a session turned away only while something holds it", () => {
	it("is turned away while that holds, and no longer once it lets go", () => {
		let held = true;
		turnAway(SESSION, "It is being carried to penelope.", {
			while: () => held,
		});

		expect(turnedAway(SESSION)).toBe("It is being carried to penelope.");
		expect(staysOpen(SESSION), "told as one that stays open").toBe(true);
		expect(awayForNow(SESSION), "away only for now").toBe(true);

		held = false;

		expect(turnedAway(SESSION)).toBeUndefined();
		expect(staysOpen(SESSION), "once it let go").toBe(false);
		expect(awayForNow(SESSION), "once it let go").toBe(false);
	});

	// A carry that hung past its hold may be followed by another, whose
	// hold says nothing of the first one's mark.
	it("stays let in though what held it holds again", () => {
		let held = true;
		turnAway(SESSION, "It is being carried to penelope.", {
			while: () => held,
		});
		held = false;
		turnedAway(SESSION);

		held = true;

		expect(turnedAway(SESSION)).toBeUndefined();
	});

	// A carry of a session an earlier carry left open, hung past its hold:
	// the earlier one's done file is written all the same.
	it("is turned away as it was before, once what held it lets go", () => {
		let held = true;
		turnAway(SESSION, "It was carried to penelope.", "open");
		turnAway(SESSION, "It is being carried to laptop.", {
			while: () => held,
		});

		held = false;

		expect(turnedAway(SESSION)).toBe("It was carried to penelope.");
		expect(awayForNow(SESSION), "for good, as before").toBe(false);
	});

	it("isn't away only for now where it was turned away for good", () => {
		turnAway(SESSION, "It was carried to penelope.", "open");

		expect(awayForNow(SESSION), "one that stays open").toBe(false);

		turnAway(SESSION, "It runs on penelope.");

		expect(awayForNow(SESSION), "one turned away at its start").toBe(false);
		expect(awayForNow("another"), "one nothing turned away").toBe(false);
	});
});

describe("a turning away taken back", () => {
	it("puts back what the session was turned away with before", () => {
		turnAway(SESSION, "It was carried to penelope.", "open");
		const back = turnAway(SESSION, "It is being carried to laptop.", {
			while: () => true,
		});

		back();

		expect(turnedAway(SESSION)).toBe("It was carried to penelope.");
		expect(staysOpen(SESSION), "as it stayed open before").toBe(true);
		expect(awayForNow(SESSION), "as it was for good before").toBe(false);
	});

	it("lets the session in where nothing had turned it away before", () => {
		const back = turnAway(SESSION, "It is being carried to penelope.", "open");

		back();

		expect(turnedAway(SESSION)).toBeUndefined();
	});

	it("changes nothing once the session was turned away again since", () => {
		turnAway(SESSION, "It was carried to penelope.", "open");
		const back = turnAway(SESSION, "It is being carried to laptop.", "open");
		turnAway(SESSION, "It runs on laptop.");

		back();

		expect(turnedAway(SESSION)).toBe("It runs on laptop.");
	});

	it("changes nothing once the session was let in since", () => {
		turnAway(SESSION, "It was carried to penelope.", "open");
		const back = turnAway(SESSION, "It is being carried to laptop.", "open");
		letIn(SESSION);

		back();

		expect(turnedAway(SESSION)).toBeUndefined();
	});
});

describe("a session turned away at its start", () => {
	it("answers nothing of a session nothing turned away", () => {
		expect(turnedAway(SESSION)).toBeUndefined();
	});

	it("answers what the session was told, and of no other session", () => {
		turnAway(SESSION, "It runs on penelope.");

		expect(turnedAway(SESSION)).toBe("It runs on penelope.");
		expect(turnedAway("another")).toBeUndefined();
	});

	it("answers the latest word where it was turned away again", () => {
		turnAway(SESSION, "It runs on penelope.");
		turnAway(SESSION, "It runs on laptop.");

		expect(turnedAway(SESSION)).toBe("It runs on laptop.");
	});

	it("answers nothing once a later start of it was let in", () => {
		turnAway(SESSION, "It runs on penelope.");

		letIn(SESSION);

		expect(turnedAway(SESSION)).toBeUndefined();
	});

	// A plain pi holds one mark, and goes from session to session.
	it("keeps a mark through the letting in of another session", () => {
		turnAway(SESSION, "It runs on penelope.");

		letIn("another");

		expect(turnedAway(SESSION)).toBe("It runs on penelope.");
	});

	// A host runs many conversations in one process, each its own.
	it("holds each conversation's own mark in a host, and lets each in alone", () => {
		const uninstall = installHost({
			kind: "pi-durable",
			key: "work-background",
			owner: { pid: process.pid, startedAt: 1 },
		} as unknown as Host);
		try {
			turnAway(SESSION, "It runs on penelope.");
			turnAway("another", "It runs on laptop.");

			expect(turnedAway(SESSION)).toBe("It runs on penelope.");
			expect(turnedAway("another")).toBe("It runs on laptop.");

			letIn(SESSION);

			expect(turnedAway(SESSION)).toBeUndefined();
			expect(turnedAway("another")).toBe("It runs on laptop.");
			letIn("another");
		} finally {
			uninstall();
		}
	});

	// A reload loads every module afresh, and the session it reloads is
	// still the one that was turned away.
	it("still answers to a module loaded afresh, as a reload loads it", async () => {
		turnAway(SESSION, "It runs on penelope.");
		vi.resetModules();

		const afresh = await import(
			"../../../../lib/internal/session/turned-away.ts"
		);

		expect(afresh.turnedAway(SESSION)).toBe("It runs on penelope.");
		afresh.letIn(SESSION);
		expect(turnedAway(SESSION)).toBeUndefined();
	});
});

// Its own carry turns a session away for good once it has carried.
// Where that carry then failed before anything left, nothing told the
// session: it went on refusing for a carry that never went.
describe("a session turned away until something says it never left", () => {
	it("stays open and turned away while that answers no, asked at each look", () => {
		let looks = 0;
		turnAway(SESSION, "It was carried to penelope.", {
			until: () => {
				looks += 1;
				return false;
			},
		});

		expect(turnedAway(SESSION)).toBe("It was carried to penelope.");
		expect(staysOpen(SESSION), "whoever prompts it is told").toBe(true);
		expect(awayForNow(SESSION), "no carry under way holds it").toBe(false);
		expect(looks, "looks asked of").toBe(3);
	});

	it("is let in for good at the look that answers yes, and asked no more", () => {
		let never = false;
		let looks = 0;
		turnAway(SESSION, "It was carried to penelope.", {
			until: () => {
				looks += 1;
				return never;
			},
		});
		turnedAway(SESSION);
		never = true;

		expect(turnedAway(SESSION), "at the look that answers yes").toBeUndefined();
		expect(staysOpen(SESSION), "once let in").toBe(false);
		never = false;
		expect(
			turnedAway(SESSION),
			"though it would answer no again",
		).toBeUndefined();
		expect(looks, "looks asked of").toBe(2);
	});

	// What it was marked with before was the carry under way, which is
	// over: nothing of it is put back.
	it("puts back nothing it was marked with before", () => {
		turnAway(SESSION, "It is being carried to penelope.", {
			while: () => true,
		});
		turnAway(SESSION, "It was carried to penelope.", { until: () => true });

		expect(turnedAway(SESSION)).toBeUndefined();
		expect(awayForNow(SESSION), "the mark before it").toBe(false);
	});

	// A session still open once it carried may be carried again, and
	// that carry writes its done file over the first's: a word that the
	// second failed says nothing of the first, which went. Nor does it
	// of a start that was turned away, whose session is elsewhere.
	it.each([
		["a carry before it had carried it", { until: () => false }],
		["it stayed open turned away for good", "open" as const],
		["a start of it was turned away", undefined],
	])("stays turned away, asked nothing, where %s", (_, earlier) => {
		let looks = 0;
		turnAway(SESSION, "It was carried to penelope.", earlier);
		turnAway(SESSION, "It is being carried to kestrel.", {
			while: () => true,
		});
		turnAway(SESSION, "It was carried to kestrel.", {
			until: () => {
				looks += 1;
				return true;
			},
		});

		expect(turnedAway(SESSION)).toBe("It was carried to kestrel.");
		expect(looks, "looks asked of").toBe(0);
	});

	// What it tells as it lifts may carry the session again, which
	// marks it anew: that mark is the new carry's, and stands.
	it("leaves a mark made while it was asked", () => {
		let marked = false;
		turnAway(SESSION, "It was carried to penelope.", {
			until: () => {
				// Once: marking looks at the mark that stands, which asks again.
				if (!marked) {
					marked = true;
					turnAway(SESSION, "It is being carried to kestrel.", "open");
				}
				return true;
			},
		});

		expect(turnedAway(SESSION)).toBe("It is being carried to kestrel.");
	});
});

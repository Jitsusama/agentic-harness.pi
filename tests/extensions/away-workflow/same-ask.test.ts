/**
 * A run that ends again on an ask already said and unanswered says
 * nothing anew. On 9 December a seat ended eleven runs in seventeen
 * minutes on one `Needs you:` line, each started by a peer's message,
 * and each end said the want again with that reply's own words, so
 * the one ask was raised to its person eleven times.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	freshCarryOn,
	takeBackOnNothingLeft,
} from "../../../extensions/away-workflow/carry-on.ts";
import { hereWants } from "../../../extensions/away-workflow/here.ts";
import { keptWants } from "../../../extensions/away-workflow/kept-wants.ts";
import {
	readKept,
	readTaken,
	writeKept,
} from "../../../lib/internal/session/kept-wants.ts";
import type { OwnWants } from "../../../lib/internal/session/wants.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "same-ask-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/**
 * A session its person can read, with each say and settle listed;
 * `id` is the session's, or null where it has none yet.
 */
function session(id: string | null = "sess-1") {
	const said: unknown[][] = [];
	// The kinds being said now, as the session's own wants hold them.
	const live = new Set<string>();
	const inner: OwnWants = {
		say: (kind, line, _now, asked) => {
			live.add(kind);
			said.push([kind, line, asked]);
		},
		settle: (kind) => {
			live.delete(kind);
			said.push([kind, null]);
		},
	};
	const wants = keptWants(inner, {
		session: () => id ?? undefined,
		load: (one) => readKept(one, dir) ?? [],
		taken: (one) => readTaken(one, dir),
		save: (one, all, taken) => writeKept(one, all, dir, taken),
	});
	const ctx = { sessionManager: { getSessionId: () => "sess-1" } };
	const here = hereWants(wants, (kind) => live.has(kind));
	return {
		said,
		here,
		wants,
		live,
		/** A run ends on `text`. */
		ends: (text: string) => here.settled(ctx as never, text),
		/** A run his absence judges rests blocked on `text`. */
		rests: (text: string, answers = false) => here.restedBlocked(text, answers),
		/** Each time a want was said, its settles left out. */
		says: () => said.filter((one) => one[1] !== null),
	};
}

const ASK = "Needs you: pick 5 or 7 PRs; I recommend 7";

describe("a run that ends again on the ask it last said", () => {
	it("says the ask once, however many runs end on it", () => {
		const { said, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		for (let run = 2; run <= 11; run++) {
			ends(`A peer wrote (run ${run}); nothing changes.\n\n${ASK}`);
		}

		expect(said).toEqual([
			["question", ASK.slice("Needs you: ".length), expect.any(String)],
		]);
	});

	it("keeps the words it was first said with", () => {
		const { said, ends } = session();
		const first = `The seven are listed above.\n\n${ASK}`;

		ends(first);
		ends(`A peer wrote; nothing changes.\n\n${ASK}`);

		expect(said.at(-1)?.[2]).toContain("The seven are listed above.");
	});

	it("says a Blocked: line once too", () => {
		const { said, ends } = session();

		ends("Blocked: the login needs his hands");
		ends("A peer wrote.\n\nBlocked: the login needs his hands");

		expect(said).toHaveLength(1);
	});
});

// On 12 December a session's question had stood ninety minutes when
// its reply to a peer ended `Needs you: nothing`; twelve minutes on it
// asked again in near words, and the ask reached his launcher as new.
describe("a session that takes its ask back and asks it again", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("asks the one ask, from when it first stood", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-12T06:41:36.000Z"));
		const { ends, wants } = session();
		const since = () => readKept("sess-1", dir)?.[0]?.since;

		ends("The head is ready.\n\nNeeds you: merge it now, or hold it?");
		const first = since();
		vi.setSystemTime(new Date("2026-12-12T07:58:36.000Z"));
		const unsaid = "A peer wrote.\n\nNeeds you: nothing, the peer has it.";
		takeBackOnNothingLeft(unsaid, wants, freshCarryOn());
		ends(unsaid);
		expect(since(), "taken back").toBeUndefined();
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));
		ends(
			"Still ready.\n\nNeeds you: merge it now, or hold it for the release?",
		);

		expect(first).toBe("2026-12-12T06:41:36.000Z");
		expect(since()).toBe(first);
	});

	/** The day's first two replies: the ask at 06:41, taken back at 07:58. */
	function askedAndTakenBack(by = "Needs you: nothing, the peer has it.") {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-12T06:41:36.000Z"));
		const first = session();
		first.ends("The head is ready.\n\nNeeds you: merge it now, or hold it?");
		vi.setSystemTime(new Date("2026-12-12T07:58:36.000Z"));
		const unsaid = `A peer wrote.\n\n${by}`;
		takeBackOnNothingLeft(unsaid, first.wants, freshCarryOn());
		first.ends(unsaid);
		return first;
	}
	const AGAIN =
		"Still ready.\n\nNeeds you: merge it now, or hold it for the release?";
	const since = () => readKept("sess-1", dir)?.[0]?.since;

	// A background conversation parks five minutes idle: the reply
	// twelve minutes on came from another process.
	it("asks the one ask from the process that woke it after a park", () => {
		askedAndTakenBack();
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));

		session().ends(AGAIN);

		expect(since()).toBe("2026-12-12T06:41:36.000Z");
	});

	it("asks the one ask where a run's end on Waiting: took it back", () => {
		const { ends } = askedAndTakenBack("Waiting: the gate's second line.");
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));

		ends(AGAIN);

		expect(since()).toBe("2026-12-12T06:41:36.000Z");
	});

	it("asks a new ask once he wrote while nothing stood", () => {
		const { ends, here } = askedAndTakenBack();
		vi.setSystemTime(new Date("2026-12-12T08:05:00.000Z"));
		here.wrote(Date.now());
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));

		ends(AGAIN);

		expect(since()).toBe("2026-12-12T08:11:09.000Z");
	});

	it("asks a new ask where it comes hours after it was taken back", () => {
		const { ends } = askedAndTakenBack();
		vi.setSystemTime(new Date("2026-12-12T11:11:09.000Z"));

		ends(AGAIN);

		expect(since()).toBe("2026-12-12T11:11:09.000Z");
	});

	// His words from the launcher count from when they were written,
	// and a session parked takes them late.
	it("is not ended by words he wrote while nothing stood, taken after it was asked again", () => {
		const { ends, here } = askedAndTakenBack();
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));
		ends(AGAIN);

		const ended = here.wrote(Date.parse("2026-12-12T08:05:00.000Z"));

		expect(ended).not.toContain("question");
		expect(since()).toBe("2026-12-12T06:41:36.000Z");
	});

	it("is ended by words he wrote after it was asked again", () => {
		const { ends, here } = askedAndTakenBack();
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));
		ends(AGAIN);

		const ended = here.wrote(Date.parse("2026-12-12T08:12:00.000Z"));

		expect(ended).toContain("question");
		expect(since()).toBeUndefined();
	});
});

describe("a run that ends on another ask, or on one he answered", () => {
	it("says an ask whose line changed", () => {
		const { said, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		ends("Two more came in.\n\nNeeds you: pick 5, 7 or 9 PRs");

		expect(said.map((one) => one[1])).toEqual([
			"pick 5 or 7 PRs; I recommend 7",
			"pick 5, 7 or 9 PRs",
		]);
	});

	it("says the same ask again once he has written since", () => {
		const { said, here, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		here.wrote(Date.now() + 1_000);
		ends(`That was no answer I can use.\n\n${ASK}`);

		expect(said.filter((one) => one[1] !== null)).toHaveLength(2);
	});

	it("says a Blocked: line whose words changed", () => {
		const { said, ends } = session();

		ends("Blocked: the login needs his hands");
		ends("Blocked: the token expired, and only he can renew it");

		expect(said).toHaveLength(2);
	});
});

describe("an ask that only looks the same", () => {
	it("says a Blocked: that names nothing each time, as nothing tells two apart", () => {
		const { says, ends } = session();

		ends("The login failed.\n\nBlocked:");
		ends("The disk is full.\n\nBlocked:");

		expect(says()).toHaveLength(2);
		expect(says()[1]?.[2]).toContain("The disk is full.");
	});

	it("says a reply to words he wrote before the ask stood, though it ends on that ask", () => {
		const { says, here, ends } = session();
		const before = Date.now() - 60_000;

		ends(`The seven are listed above.\n\n${ASK}`);
		here.wrote(before);
		ends(`The lock you asked about is free.\n\n${ASK}`);

		expect(says()).toHaveLength(2);
		expect(says()[1]?.[2]).toContain("The lock you asked about is free.");
	});

	it("says it again where its file says it stands and nothing is being said", () => {
		const { says, live, ends } = session();

		ends(`The seven are listed above.\n\n${ASK}`);
		live.clear();
		ends(`A peer wrote; nothing changes.\n\n${ASK}`);

		expect(says()).toHaveLength(2);
	});

	it("says an ask after an answer nobody has seen, though their lines are one", () => {
		const { says, wants, ends } = session();

		wants.sayAnswered(ASK.slice("Needs you: ".length), "It is done.");
		ends(`The seven are listed above.\n\n${ASK}`);

		expect(says()).toHaveLength(2);
	});

	it("says each end where the session has no id yet, as nothing is kept", () => {
		const { says, ends } = session(null);

		ends(`The seven are listed above.\n\n${ASK}`);
		ends(`A peer wrote; nothing changes.\n\n${ASK}`);

		expect(says()).toHaveLength(2);
	});
});

describe("a run his absence judges that rests on the block it last said", () => {
	const BLOCK = "Blocked: the login needs his hands";

	it("says the block once, however many runs rest on it", () => {
		const { said, rests } = session();

		rests(`The registry refused.\n\n${BLOCK}`);
		for (let run = 2; run <= 11; run++) {
			rests(`A peer wrote (run ${run}); nothing changes.\n\n${BLOCK}`);
		}

		expect(said).toEqual([
			[
				"blocked",
				BLOCK.slice("Blocked: ".length),
				`The registry refused.\n\n${BLOCK}`,
			],
		]);
	});

	it("says a block whose words changed", () => {
		const { says, rests } = session();

		rests(BLOCK);
		rests("Blocked: the token expired, and only he can renew it");

		expect(says()).toHaveLength(2);
	});

	it("says a block that names nothing each time", () => {
		const { says, rests } = session();

		rests("The login failed.\n\nBlocked:");
		rests("The disk is full.\n\nBlocked:");

		expect(says()).toHaveLength(2);
		expect(says()[1]?.[2]).toContain("The disk is full.");
	});

	it("says it again where its file says it stands and nothing is being said", () => {
		const { says, live, rests } = session();

		rests(BLOCK);
		live.clear();
		rests(`A peer wrote; nothing changes.\n\n${BLOCK}`);

		expect(says()).toHaveLength(2);
	});

	// A run his absence judges that ends with nothing left for him takes
	// the block back itself (index.ts): none of those settles here.
	it("says it again once the block was taken back between", () => {
		const { says, rests, wants } = session();

		rests(BLOCK);
		wants.settle("blocked");
		rests(BLOCK);

		expect(says()).toHaveLength(2);
	});

	it("says a reply that answers a line of his, though the block stands", () => {
		const { says, rests } = session();

		rests(BLOCK);
		rests(`The log is above.\n\n${BLOCK}`, true);

		expect(says()).toHaveLength(2);
		expect(says()[1]?.[2]).toContain("The log is above.");
	});

	it("says the block he was told of here, as he left, nothing anew", () => {
		const { says, rests, ends } = session();

		ends(`The registry refused.\n\n${BLOCK}`);
		rests(`A peer wrote; nothing changes.\n\n${BLOCK}`);

		expect(says()).toHaveLength(1);
	});
});

describe("a line that holds a credential", () => {
	it("is the one it kept without it, so is said once", () => {
		const { says, ends } = session();
		const ask = `Needs you: retry with Authorization: Bearer ${"a1B2c3D4e5".repeat(4)}?`;

		ends(`The call was refused.\n\n${ask}`);
		ends(`A peer wrote; nothing changes.\n\n${ask}`);

		expect(says()).toHaveLength(1);
		expect(readKept("sess-1", dir)?.[0]?.said).toContain("[secret scrubbed");
	});
});

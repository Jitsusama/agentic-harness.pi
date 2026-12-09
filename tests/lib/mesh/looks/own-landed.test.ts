/**
 * How each change a quest proposed stands on its host, kept beside the
 * record of what it proposed, and the count made of them: how many are
 * on trunk, of how many, and what is asked of next.
 */

import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carryProposed,
	keepProposed,
	keptProposed,
	ownerFolder,
} from "../../../../lib/mesh/looks/own-changes.ts";
import {
	dueToAsk,
	keepStands,
	MOST_ASKED_ELSEWHERE,
	MOST_PULLS_ASKED,
	type OwnChange,
	ownChanges,
	ownQueryFor,
	standsFrom,
	standsOf,
	tallyOf,
} from "../../../../lib/mesh/looks/own-landed.ts";

const QUEST = "QEST-20261201-ABC123";
const NOON = Date.parse("2026-12-08T12:00:00Z");
const MINUTE = 60_000;

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "own-landed-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A pull request's page in a made-up repository. */
function pull(number: number): string {
	return `https://github.com/acme/widgets/pull/${number}`;
}

/** The quest's changes, in the order of their URLs. */
function kept(): OwnChange[] {
	return ownChanges(dir, QUEST).sort((a, b) => a.url.localeCompare(b.url));
}

/** The change at `url` among the quest's. */
function change(url: string): OwnChange {
	const found = kept().find((one) => one.url === url);
	if (found === undefined) throw new Error(`${url} is not kept`);
	return found;
}

describe("how a quest's own changes stand", () => {
	it("names every change proposed, unread until its host is read", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);

		expect(kept().map((one) => [one.url, one.stands])).toEqual([
			[pull(1), undefined],
			[pull(2), undefined],
		]);
	});

	it("keeps how one stands, in place of what was kept", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON });
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON + MINUTE,
			mergedAt: NOON + 30_000,
			onTrunk: true,
		});

		expect(change(pull(1)).stands).toEqual({
			state: "merged",
			readAt: NOON + MINUTE,
			mergedAt: NOON + 30_000,
			onTrunk: true,
		});
	});

	it("reads a torn standing, or one of no known state, as unread", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		const state = (url: string) =>
			change(url).file.replace(/\.json$/, ".state");
		writeFileSync(state(pull(1)), '{"v":1,"state":"mer');
		writeFileSync(state(pull(2)), '{"v":1,"state":"gone","readAt":5}');
		writeFileSync(state(pull(3)), '{"v":1,"state":"open"}');

		expect(kept().map((one) => one.stands)).toEqual([
			undefined,
			undefined,
			undefined,
		]);
	});

	it("leaves the record of what was proposed as it was", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON });

		expect(keptProposed(dir, [QUEST])).toEqual([pull(1)]);
	});

	it("is not carried with a session's record to its next log", () => {
		keepProposed(dir, "session-one", [pull(1)]);
		const [only] = ownChanges(dir, "session-one");
		if (only === undefined) throw new Error("nothing kept");
		keepStands(only, { state: "open", readAt: NOON });

		carryProposed(dir, "session-one", "session-two");

		expect(readdirSync(ownerFolder(dir, "session-two"))).toHaveLength(1);
		expect(ownChanges(dir, "session-two").map((one) => one.stands)).toEqual([
			undefined,
		]);
	});
});

describe("what is asked of next", () => {
	it("asks of the unread first, then the open ones longest unread", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON + MINUTE });
		keepStands(change(pull(2)), { state: "open", readAt: NOON });

		expect(dueToAsk(kept()).pulls.map((one) => one.url)).toEqual([
			pull(3),
			pull(2),
			pull(1),
		]);
	});

	it("never asks again of one merged or closed", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON,
			onTrunk: true,
		});
		keepStands(change(pull(2)), { state: "closed", readAt: NOON });
		keepStands(change(pull(3)), {
			state: "merged",
			readAt: NOON,
			onTrunk: false,
		});

		expect(dueToAsk(kept())).toEqual({ pulls: [], elsewhere: [] });
	});

	it("names each pull request by its owner, repository and number", () => {
		keepProposed(dir, QUEST, [`${pull(7)}/files`]);

		expect(dueToAsk(kept()).pulls.map((one) => one.pull)).toEqual([
			{ owner: "acme", repo: "widgets", number: 7 },
		]);
	});

	it("asks another host's change apart, and at most a few a turn", () => {
		const elsewhere = Array.from(
			{ length: MOST_ASKED_ELSEWHERE + 3 },
			(_, at) => `https://changes.example/c/${at + 1}`,
		);
		keepProposed(dir, QUEST, [pull(1), ...elsewhere]);

		const due = dueToAsk(kept());

		expect(due.pulls.map((one) => one.url)).toEqual([pull(1)]);
		expect(due.elsewhere).toHaveLength(MOST_ASKED_ELSEWHERE);
	});

	it("asks GitHub of at most fifty at once", () => {
		keepProposed(
			dir,
			QUEST,
			Array.from({ length: MOST_PULLS_ASKED + 5 }, (_, at) => pull(at + 1)),
		);

		expect(dueToAsk(kept()).pulls).toHaveLength(MOST_PULLS_ASKED);
	});
});

describe("GitHub's word of a quest's pull requests", () => {
	it("asks each one's state, when it merged, its base and the trunk", () => {
		const query = ownQueryFor([
			{ owner: "acme", repo: "widgets", number: 7 },
			{ owner: "acme", repo: "gears", number: 9 },
		]);

		expect(query).toContain(
			'p0: repository(owner: "acme", name: "widgets") { defaultBranchRef { name } pullRequest(number: 7) { state mergedAt baseRefName } }',
		);
		expect(query).toContain('p1: repository(owner: "acme", name: "gears")');
	});

	it("reads one merged onto trunk, with when", () => {
		const answer = {
			data: {
				p0: {
					defaultBranchRef: { name: "main" },
					pullRequest: {
						state: "MERGED",
						mergedAt: "2026-12-08T11:30:00Z",
						baseRefName: "main",
					},
				},
			},
		};

		expect(standsFrom(1, answer, NOON)).toEqual([
			{
				state: "merged",
				readAt: NOON,
				mergedAt: Date.parse("2026-12-08T11:30:00Z"),
				onTrunk: true,
			},
		]);
	});

	it("reads one merged onto another branch as not on trunk", () => {
		const answer = {
			data: {
				p0: {
					defaultBranchRef: { name: "main" },
					pullRequest: {
						state: "MERGED",
						mergedAt: "2026-12-08T11:30:00Z",
						baseRefName: "someone/the-change-beneath",
					},
				},
			},
		};

		expect(
			standsFrom(1, answer, NOON)[0]?.onTrunk,
			"merged beneath another change isn't on trunk",
		).toBe(false);
	});

	it("reads open and closed ones, and nothing for one not answered", () => {
		const answer = {
			data: {
				p0: { pullRequest: { state: "OPEN" } },
				p1: { pullRequest: { state: "CLOSED" } },
				p2: null,
				p3: { pullRequest: { state: "SOMETHING NEW" } },
			},
		};

		expect(standsFrom(5, answer, NOON)).toEqual([
			{ state: "open", readAt: NOON },
			{ state: "closed", readAt: NOON },
			undefined,
			undefined,
			undefined,
		]);
	});

	it("reads nothing from an answer with no data", () => {
		expect(standsFrom(2, { errors: [{ message: "no" }] }, NOON)).toEqual([
			undefined,
			undefined,
		]);
	});
});

describe("another host's word of a change", () => {
	it("counts a merge onto a branch named as a trunk is as on trunk", () => {
		expect(standsOf({ state: "merged", base: "main" }, NOON)).toEqual({
			state: "merged",
			readAt: NOON,
			onTrunk: true,
		});
		expect(
			standsOf({ state: "merged" }, NOON).onTrunk,
			"a host naming no base merged it onto trunk",
		).toBe(true);
	});

	it("counts a merge onto any other branch as not on trunk", () => {
		expect(
			standsOf({ state: "merged", base: "someone/beneath" }, NOON).onTrunk,
			"another branch isn't trunk",
		).toBe(false);
	});

	it("says an open or closed one is so, and when it was read", () => {
		expect(standsOf({ state: "open", base: "main" }, NOON)).toEqual({
			state: "open",
			readAt: NOON,
		});
		expect(standsOf({ state: "closed" }, NOON)).toEqual({
			state: "closed",
			readAt: NOON,
		});
	});
});

describe("the count of a quest's changes", () => {
	it("is nothing where the quest proposed nothing", () => {
		expect(tallyOf(kept())).toBeUndefined();
	});

	it("counts those merged onto trunk, of those proposed", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON - 5 * MINUTE,
			onTrunk: true,
		});
		keepStands(change(pull(2)), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON - 2 * MINUTE,
			onTrunk: true,
		});
		keepStands(change(pull(3)), { state: "open", readAt: NOON });

		expect(tallyOf(kept())).toEqual({
			proposed: 3,
			onMain: 2,
			last: NOON - 2 * MINUTE,
			unread: 0,
			readAt: NOON,
		});
	});

	it("leaves one closed unmerged out of both counts", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		keepStands(change(pull(1)), { state: "closed", readAt: NOON });
		keepStands(change(pull(2)), { state: "open", readAt: NOON });

		expect(tallyOf(kept())).toMatchObject({ proposed: 1, onMain: 0 });
	});

	it("is nothing where every change was closed unmerged", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), { state: "closed", readAt: NOON });

		expect(tallyOf(kept())).toBeUndefined();
	});

	it("counts one merged onto another branch as proposed, not on main", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON,
			onTrunk: false,
		});

		expect(tallyOf(kept())).toEqual({ proposed: 1, onMain: 0, unread: 0 });
	});

	it("says how many were never read", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON });

		expect(tallyOf(kept())).toMatchObject({ proposed: 3, unread: 2 });
	});

	it("says when the open one read longest ago was read", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON });
		keepStands(change(pull(2)), { state: "open", readAt: NOON - MINUTE });

		expect(tallyOf(kept())?.readAt).toBe(NOON - MINUTE);
	});

	it("takes when one was read as when it landed, its host not saying", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), { state: "merged", readAt: NOON });

		expect(tallyOf(kept())).toEqual({
			proposed: 1,
			onMain: 1,
			last: NOON,
			unread: 0,
		});
	});
});

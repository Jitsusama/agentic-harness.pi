/**
 * How each change a quest proposed stands on its host, kept beside the
 * record of what it proposed, and the count made of them: how many are
 * on trunk, of how many, and what is asked of next.
 */

import {
	chmodSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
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
	keepUnanswered,
	MOST_ASKED_ELSEWHERE,
	MOST_PULLS_ASKED,
	NO_ANSWER,
	type OwnChange,
	ownChanges,
	ownQueryFor,
	SLOW_ASK_MS,
	type Stands,
	saidStands,
	standsFrom,
	standsOf,
	tallyOf,
	UNANSWERED_WAIT_MS,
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

		expect(
			dueToAsk(kept(), NOON + 2 * MINUTE).pulls.map((one) => one.url),
		).toEqual([pull(3), pull(2), pull(1)]);
	});

	it("never asks again of one merged onto trunk", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON,
			onTrunk: true,
		});

		expect(dueToAsk(kept(), NOON + 30 * 24 * 60 * MINUTE)).toEqual({
			pulls: [],
			elsewhere: [],
		});
	});

	// A closed change can be opened again, and one answer can be wrong:
	// believed for good, either left the count wrong for the quest's life.
	it("asks again each hour of one closed, or merged and not on trunk", () => {
		keepProposed(dir, QUEST, [pull(2), pull(3), pull(4)]);
		keepStands(change(pull(2)), { state: "closed", readAt: NOON });
		keepStands(change(pull(3)), {
			state: "merged",
			readAt: NOON,
			onTrunk: false,
		});
		keepStands(change(pull(4)), { state: "merged", readAt: NOON });

		expect(dueToAsk(kept(), NOON + SLOW_ASK_MS - 1), "within the hour").toEqual(
			{ pulls: [], elsewhere: [] },
		);
		expect(
			dueToAsk(kept(), NOON + SLOW_ASK_MS).pulls.map((one) => one.url),
			"the hour past",
		).toEqual([pull(2), pull(3), pull(4)]);
	});

	// One no host answers for sorted first every turn, so past the most
	// asked at once it kept the open ones from ever being asked of.
	it("puts one given no answer behind those waiting, a turn longer each try", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		keepUnanswered(change(pull(1)), NOON, "Could not resolve to a PullRequest");
		keepStands(change(pull(2)), { state: "open", readAt: NOON - MINUTE });

		expect(
			dueToAsk(kept(), NOON + UNANSWERED_WAIT_MS - 1).pulls.map(
				(one) => one.url,
			),
			"within its first wait",
		).toEqual([pull(2)]);
		expect(
			dueToAsk(kept(), NOON + UNANSWERED_WAIT_MS).pulls.map((one) => one.url),
			"its first wait past, behind the one asked longer ago",
		).toEqual([pull(2), pull(1)]);

		keepUnanswered(change(pull(1)), NOON + UNANSWERED_WAIT_MS, "still not");
		expect(change(pull(1)).unanswered).toEqual({
			at: NOON + UNANSWERED_WAIT_MS,
			tries: 2,
			why: "still not",
		});
		expect(
			dueToAsk(kept(), NOON + 3 * UNANSWERED_WAIT_MS - 1).pulls.map(
				(one) => one.url,
			),
			"two turns after its second try",
		).toEqual([pull(2)]);
		expect(dueToAsk(kept(), NOON + 3 * UNANSWERED_WAIT_MS).pulls).toHaveLength(
			2,
		);
	});

	it("waits at most an hour between tries, however many went unanswered", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		for (let tried = 0; tried < 40; tried += 1) {
			keepUnanswered(change(pull(1)), NOON + tried, "no");
		}

		expect(
			dueToAsk(kept(), NOON + 39 + 12 * UNANSWERED_WAIT_MS - 1).pulls,
			"within the hour",
		).toHaveLength(0);
		expect(
			dueToAsk(kept(), NOON + 39 + 12 * UNANSWERED_WAIT_MS).pulls,
		).toHaveLength(1);
	});

	it("asks of all in turn, past the most asked at once", () => {
		const all = Array.from({ length: MOST_PULLS_ASKED + 5 }, (_, at) =>
			pull(at + 1),
		);
		keepProposed(dir, QUEST, all);
		const first = dueToAsk(kept(), NOON).pulls;
		for (const one of first) keepStands(one, { state: "open", readAt: NOON });

		const second = dueToAsk(kept(), NOON + 5 * MINUTE).pulls;

		const asked = new Set([...first, ...second].map((one) => one.url));
		expect(asked.size, "every one asked within two turns").toBe(all.length);
		expect(
			second.slice(0, 5).every((one) => one.stands === undefined),
			"those the first turn left out lead the second",
		).toBe(true);
	});

	it("names each pull request by its owner, repository and number", () => {
		keepProposed(dir, QUEST, [`${pull(7)}/files`]);

		expect(dueToAsk(kept(), NOON).pulls.map((one) => one.pull)).toEqual([
			{ owner: "acme", repo: "widgets", number: 7 },
		]);
	});

	it("asks another host's change apart, and at most a few a turn", () => {
		const elsewhere = Array.from(
			{ length: MOST_ASKED_ELSEWHERE + 3 },
			(_, at) => `https://changes.example/c/${at + 1}`,
		);
		keepProposed(dir, QUEST, [pull(1), ...elsewhere]);

		const due = dueToAsk(kept(), NOON);

		expect(due.pulls.map((one) => one.url)).toEqual([pull(1)]);
		expect(due.elsewhere).toHaveLength(MOST_ASKED_ELSEWHERE);
	});

	it("asks GitHub of at most fifty at once", () => {
		keepProposed(
			dir,
			QUEST,
			Array.from({ length: MOST_PULLS_ASKED + 5 }, (_, at) => pull(at + 1)),
		);

		expect(dueToAsk(kept(), NOON).pulls).toHaveLength(MOST_PULLS_ASKED);
	});
});

describe("GitHub's word of a quest's pull requests", () => {
	it("asks each one's state, when it merged, its base and the trunk", () => {
		const query = ownQueryFor([
			{ owner: "acme", repo: "widgets", number: 7 },
			{ owner: "acme", repo: "gears", number: 9 },
		]);

		expect(query).toContain(
			'p0: repository(owner: "acme", name: "widgets") { defaultBranchRef { name } pullRequest(number: 7) { state mergedAt baseRefName headRefName } }',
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
						headRefName: "someone/a-change",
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
				base: "main",
				head: "someone/a-change",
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

		expect(standsFrom(1, answer, NOON)[0]).toMatchObject({
			onTrunk: false,
			base: "someone/the-change-beneath",
		});
	});

	it("reads open and closed ones, and why nothing for one not answered", () => {
		const answer = {
			data: {
				p0: { pullRequest: { state: "OPEN", headRefName: "someone/a" } },
				p1: { pullRequest: { state: "CLOSED" } },
				p2: null,
				p3: { pullRequest: { state: "SOMETHING NEW" } },
			},
			errors: [
				{ path: ["p2"], message: "Could not resolve to a Repository" },
				{ path: ["p2", "pullRequest"], message: "said second" },
			],
		};

		expect(standsFrom(5, answer, NOON)).toEqual([
			{ state: "open", readAt: NOON, head: "someone/a" },
			{ state: "closed", readAt: NOON },
			{ why: "Could not resolve to a Repository" },
			{ why: NO_ANSWER },
			{ why: NO_ANSWER },
		]);
	});

	it("reads nothing from an answer with no data", () => {
		const read = standsFrom(2, { errors: [{ message: "no" }] }, NOON);

		expect(read).toEqual([{ why: NO_ANSWER }, { why: NO_ANSWER }]);
		expect(read.some(saidStands), "none says how a change stands").toBe(false);
	});
});

describe("another host's word of a change", () => {
	it("counts a merge onto a branch with a trunk's name as on trunk", () => {
		expect(
			standsOf({ state: "merged", base: "main", head: "someone/a" }, NOON),
		).toEqual({
			state: "merged",
			readAt: NOON,
			onTrunk: true,
			base: "main",
			head: "someone/a",
		});
	});

	it("leaves a merge onto a branch not named unplaced", () => {
		expect(standsOf({ state: "merged" }, NOON)).toEqual({
			state: "merged",
			readAt: NOON,
		});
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
			base: "main",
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
			beneath: 0,
			unread: 0,
			unanswered: 0,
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

		expect(tallyOf(kept())).toEqual({
			proposed: 1,
			onMain: 0,
			beneath: 1,
			unread: 0,
			unanswered: 0,
		});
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
			lastSeen: true,
			beneath: 0,
			unread: 0,
			unanswered: 0,
		});
	});
});

describe("an answer that comes late", () => {
	const merged: Stands = {
		state: "merged",
		readAt: NOON + MINUTE,
		mergedAt: NOON + 30_000,
		onTrunk: true,
	};

	// An ask in flight as the change merged answered open after the
	// landing's own ask had kept it merged.
	it("never puts a change settled back to open", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const one = change(pull(1));
		keepStands(one, merged);
		keepStands(one, { state: "open", readAt: NOON + 2 * MINUTE });
		keepUnanswered(one, NOON + 3 * MINUTE, "no");

		expect(change(pull(1)).stands).toEqual(merged);
		expect(change(pull(1)).unanswered).toBeUndefined();
	});

	it("never replaces what an ask begun later read", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const one = change(pull(1));
		keepStands(one, { state: "closed", readAt: NOON + MINUTE });
		keepStands(one, { state: "open", readAt: NOON });
		keepUnanswered(one, NOON, "the earlier ask timed out");

		expect(change(pull(1)).stands).toEqual({
			state: "closed",
			readAt: NOON + MINUTE,
		});
		expect(change(pull(1)).unanswered).toBeUndefined();
	});

	it("keeps why a later ask went unanswered beside what an earlier one read", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const one = change(pull(1));
		keepUnanswered(one, NOON + MINUTE, "gh: not logged in\nand a second line");
		keepStands(one, { state: "open", readAt: NOON });

		expect(change(pull(1))).toMatchObject({
			stands: { state: "open", readAt: NOON },
			unanswered: { at: NOON + MINUTE, tries: 1, why: "gh: not logged in" },
		});
	});

	it("forgets an ask unanswered once a later one is answered", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const one = change(pull(1));
		keepUnanswered(one, NOON, "no");
		keepStands(one, { state: "open", readAt: NOON + MINUTE });

		expect(change(pull(1)).unanswered).toBeUndefined();
	});

	it("keeps at most a line of why, bounded", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepUnanswered(change(pull(1)), NOON, "x".repeat(500));

		expect(change(pull(1)).unanswered?.why).toHaveLength(160);
	});
});

describe("what the count says isn't yet known", () => {
	it("counts one its host gave no answer for apart from one never asked of", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		keepUnanswered(change(pull(1)), NOON, "no");
		keepStands(change(pull(2)), { state: "open", readAt: NOON - MINUTE });
		keepUnanswered(change(pull(2)), NOON, "no");

		expect(tallyOf(kept())).toMatchObject({
			proposed: 3,
			unread: 1,
			unanswered: 2,
		});
	});

	it("counts one answered since as answered", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepUnanswered(change(pull(1)), NOON, "no");
		keepStands(change(pull(1)), { state: "open", readAt: NOON + MINUTE });

		expect(tallyOf(kept())).toMatchObject({ unread: 0, unanswered: 0 });
	});
});

describe("a change merged beneath another", () => {
	/** Keep `number` as merged onto `base` from `head` at `mergedAt`. */
	const mergedOnto = (
		number: number,
		base: string,
		head: string,
		mergedAt: number,
		onTrunk: boolean,
	) =>
		keepStands(change(pull(number)), {
			state: "merged",
			readAt: NOON,
			mergedAt,
			onTrunk,
			base,
			head,
		});

	it("counts as on trunk once the change it went into is, at that one's time", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		mergedOnto(3, "someone/two", "someone/three", NOON - 9 * MINUTE, false);
		mergedOnto(2, "someone/one", "someone/two", NOON - 8 * MINUTE, false);
		mergedOnto(1, "main", "someone/one", NOON - 5 * MINUTE, true);

		expect(tallyOf(kept())).toEqual({
			proposed: 3,
			onMain: 3,
			last: NOON - 5 * MINUTE,
			beneath: 0,
			unread: 0,
			unanswered: 0,
		});
	});

	it("stays beneath while the change it went into is open", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		mergedOnto(2, "someone/one", "someone/two", NOON - 8 * MINUTE, false);
		keepStands(change(pull(1)), {
			state: "open",
			readAt: NOON,
			base: "main",
			head: "someone/one",
		});

		expect(tallyOf(kept())).toMatchObject({
			proposed: 2,
			onMain: 0,
			beneath: 1,
		});
	});

	// Merged into a branch after that branch's own change merged, it is
	// on the branch and not on trunk.
	it("stays beneath where it merged after the change it went into did", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		mergedOnto(1, "main", "someone/one", NOON - 5 * MINUTE, true);
		mergedOnto(2, "someone/one", "someone/two", NOON - 2 * MINUTE, false);

		expect(tallyOf(kept())).toMatchObject({ onMain: 1, beneath: 1 });
	});

	it("stays beneath where no change of the quest's holds that branch", () => {
		keepProposed(dir, QUEST, [pull(2)]);
		mergedOnto(2, "someone/elses", "someone/two", NOON, false);

		expect(tallyOf(kept())).toMatchObject({ onMain: 0, beneath: 1 });
	});

	it("follows a branch only within its own repository", () => {
		const other = "https://github.com/acme/gears/pull/1";
		keepProposed(dir, QUEST, [other, pull(2)]);
		keepStands(change(other), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON,
			onTrunk: true,
			base: "main",
			head: "someone/one",
		});
		mergedOnto(2, "someone/one", "someone/two", NOON - MINUTE, false);

		expect(tallyOf(kept())).toMatchObject({ onMain: 1, beneath: 1 });
	});

	it("ends where two branches name each other", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		mergedOnto(1, "someone/two", "someone/one", NOON, false);
		mergedOnto(2, "someone/one", "someone/two", NOON, false);

		expect(tallyOf(kept())).toMatchObject({ onMain: 0, beneath: 2 });
	});

	it("follows through one closed after it was merged into", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		keepStands(change(pull(1)), {
			state: "closed",
			readAt: NOON,
			base: "main",
			head: "someone/one",
		});
		mergedOnto(2, "someone/one", "someone/two", NOON, false);

		expect(tallyOf(kept())).toMatchObject({
			proposed: 1,
			onMain: 0,
			beneath: 1,
		});
	});
});

describe("a quest's record read again and again", () => {
	it("reads a settled change from disk once", () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON,
			onTrunk: true,
		});
		keepStands(change(pull(2)), { state: "open", readAt: NOON });
		const state = (url: string) =>
			change(url).file.replace(/\.json$/, ".state");
		expect(kept().map((one) => one.stands?.state)).toEqual(["merged", "open"]);

		// Gone from disk, as nothing here ever does to them: only one read
		// before still has it.
		rmSync(state(pull(1)));
		rmSync(state(pull(2)));

		expect(kept().map((one) => one.stands?.state)).toEqual([
			"merged",
			undefined,
		]);
	});

	it("drops a settled change whose own file has gone", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		keepStands(change(pull(1)), {
			state: "merged",
			readAt: NOON,
			onTrunk: true,
		});
		const { file } = change(pull(1));
		expect(readFileSync(file, "utf8")).toContain(pull(1));

		rmSync(file);

		expect(kept()).toEqual([]);
	});

	it("throws where the record is there and can't be listed", () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const folder = ownerFolder(dir, QUEST);
		chmodSync(folder, 0o000);
		try {
			// One who may read anything lists it all the same.
			if (process.getuid?.() === 0) return;
			expect(() => ownChanges(dir, QUEST)).toThrow();
		} finally {
			chmodSync(folder, 0o700);
		}
	});

	it("reads no record as nothing proposed", () => {
		expect(ownChanges(dir, "QEST-20261201-NOSUCH")).toEqual([]);
	});
});

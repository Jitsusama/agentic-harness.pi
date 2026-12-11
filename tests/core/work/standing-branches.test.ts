import { describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import {
	RESTED_MS,
	type StandingBranch,
	standingBranches,
	standingCensus,
} from "../../../lib/core/work/standing-branches.ts";

const NOW = Date.parse("2026-12-11T15:00:00Z");
const DAY = 24 * 60 * 60_000;

/** When a tip `days` old at {@link NOW} was committed. */
const aged = (days: number) => new Date(NOW - days * DAY).toISOString();

/** A branch whose tip is `days` old, under `changes`. */
const branch = (
	name: string,
	days: number,
	changes: StandingBranch["changes"] = [],
): StandingBranch => ({
	name,
	sha: `${name.length}`.padEnd(40, "a"),
	committed: aged(days),
	changes,
});

/** A change at the tip of the branch `branch` makes for `name`. */
const change = (
	name: string,
	number: number,
	state: "open" | "closed" | "merged",
	draft = false,
) => ({ number, state, draft, head: `${name.length}`.padEnd(40, "a") });

const census = (branches: readonly StandingBranch[]) =>
	standingCensus(branches, { trunk: "main", now: NOW });

describe("what stands on origin, counted", () => {
	it("says no branch stands where trunk stands alone", () => {
		expect(census([branch("main", 0)])).toEqual({
			lines: ["On origin, no branch stands besides main."],
			records: [],
		});
	});

	it("counts each branch once, by what became of its change", () => {
		const said = census([
			branch("main", 0),
			branch("one/open", 1, [change("one/open", 11, "open")]),
			branch("two/draft", 9, [change("two/draft", 12, "open", true)]),
			branch("three/draft", 2, [change("three/draft", 13, "open", true)]),
			branch("four/merged", 40, [change("four/merged", 14, "merged")]),
			branch("five/closed", 5, [change("five/closed", 15, "closed")]),
			branch("six", 8),
			branch("seven", 3),
			branch("eight", 30),
		]);
		expect(said.lines).toEqual([
			"On origin, 8 branches stand besides main.",
			"   3 under an open change, 2 of them drafts; 1 with a tip over a week old",
			"   3 no change proposes; 2 with a tip over a week old",
			"   1 whose change was closed unmerged",
			"   1 whose change merged",
		]);
		expect(said.records).toHaveLength(8);
	});

	it("says one branch as one, and leaves out what counts none", () => {
		expect(census([branch("main", 0), branch("lone", 1)]).lines).toEqual([
			"On origin, 1 branch stands besides main.",
			"   1 no change proposes",
		]);
	});

	it("keeps a branch under an open change, naming it and a draft", () => {
		expect(
			census([
				branch("a", 1, [change("a", 7, "open")]),
				branch("bb", 10, [change("bb", 8, "open", true)]),
			]).records,
		).toEqual([
			{ what: "origin/a", verdict: "kept", why: "#7 is open on it" },
			{
				what: "origin/bb",
				verdict: "kept",
				why: "#8 is open on it, a draft, and its tip is 10 days old",
			},
		]);
	});

	it("lets a branch go whose change merged or was closed at its tip", () => {
		expect(
			census([
				branch("a", 40, [change("a", 7, "merged")]),
				branch("bb", 2, [change("bb", 8, "closed")]),
			]).records,
		).toEqual([
			{ what: "origin/a", verdict: "can go", why: "#7 merged it" },
			{
				what: "origin/bb",
				verdict: "can go",
				why: "#8 was closed unmerged at this tip, which its host keeps",
			},
		]);
	});

	it("counts an open change before one settled earlier on the same branch", () => {
		const said = census([
			branch("a", 1, [change("a", 7, "closed"), change("a", 9, "open")]),
		]);
		expect(said.records).toEqual([
			{ what: "origin/a", verdict: "kept", why: "#9 is open on it" },
		]);
	});

	it("reads a branch that moved on since its change settled as proposed by none", () => {
		const moved = {
			...branch("a", 9, [change("a", 7, "merged")]),
			sha: "f".repeat(40),
		};
		expect(census([moved]).records).toEqual([
			{
				what: "origin/a",
				verdict: "decide",
				why: "no change proposes its tip, which moved on since #7, and it is 9 days old",
			},
		]);
	});

	it("leaves a rested branch nothing proposes for a person, and keeps a fresh one", () => {
		expect(census([branch("a", 7), branch("bb", 6)]).records).toEqual([
			{
				what: "origin/a",
				verdict: "decide",
				why: "no change proposes its tip, and it is 7 days old",
			},
			{
				what: "origin/bb",
				verdict: "kept",
				why: "no change proposes its tip, and it is under a week old",
			},
		]);
	});

	it("counts the week by the stamp handed in, to the millisecond", () => {
		const just = (ms: number): StandingBranch => ({
			...branch("a", 0),
			committed: new Date(NOW - ms).toISOString(),
		});
		expect(census([just(RESTED_MS - 1)]).records[0]?.verdict).toBe("kept");
		expect(census([just(RESTED_MS)]).records[0]?.verdict).toBe("decide");
	});

	it("keeps a branch whose tip's time its host didn't say", () => {
		expect(
			census([{ ...branch("a", 0), committed: "some time ago" }]).records,
		).toEqual([
			{
				what: "origin/a",
				verdict: "kept",
				why: "no change proposes its tip, and its host didn't say how old it is",
			},
		]);
	});
});

describe("what stands on origin, read", () => {
	/** An exec answering the origin's URL and gh's listing, noting each ask. */
	const answering =
		(
			origin: string,
			listed: { code: number; stdout: string; stderr?: string },
			asked: string[][],
		): Exec =>
		async (command, args) => {
			asked.push([command, ...args]);
			if (command === "git") return { code: 0, stdout: origin, stderr: "" };
			return { stderr: "", ...listed };
		};

	const node = (name: string, pulls: readonly Record<string, unknown>[] = []) =>
		JSON.stringify({
			name,
			target: { committedDate: "2026-12-01T00:00:00Z", oid: "c".repeat(40) },
			associatedPullRequests: { nodes: pulls },
		});

	it("asks a GitHub origin's host once, by name, and reads each branch", async () => {
		const asked: string[][] = [];
		const read = await standingBranches(
			answering(
				"git@github.com:owner/some.repo.git\n",
				{
					code: 0,
					stdout: `${node("main")}\n${node("a/b", [
						{
							number: 7,
							state: "OPEN",
							isDraft: true,
							headRefOid: "d".repeat(40),
						},
						{
							number: 5,
							state: "MERGED",
							isDraft: false,
							headRefOid: "e".repeat(40),
						},
					])}\n`,
				},
				asked,
			),
			"/checkout",
		);
		expect(read).toEqual([
			{
				name: "main",
				sha: "c".repeat(40),
				committed: "2026-12-01T00:00:00Z",
				changes: [],
			},
			{
				name: "a/b",
				sha: "c".repeat(40),
				committed: "2026-12-01T00:00:00Z",
				changes: [
					{ number: 7, state: "open", draft: true, head: "d".repeat(40) },
					{ number: 5, state: "merged", draft: false, head: "e".repeat(40) },
				],
			},
		]);
		const listings = asked.filter(([command]) => command === "gh");
		expect(listings).toHaveLength(1);
		const [listing = []] = listings;
		// Its host named, so a GH_HOST set to another forge can't send the
		// listing to a same-named repository there; every page asked for.
		expect(listing.slice(0, 6)).toEqual([
			"gh",
			"api",
			"graphql",
			"--hostname",
			"github.com",
			"--paginate",
		]);
		expect(listing).toContain("owner=owner");
		expect(listing).toContain("name=some.repo");
	});

	it("says why there is no listing for another forge, asking no host", async () => {
		const asked: string[][] = [];
		expect(
			await standingBranches(
				answering("/srv/git/repo", { code: 0, stdout: "" }, asked),
				"/checkout",
			),
		).toBe("its origin isn't on GitHub");
		expect(
			asked.some(([command]) => command === "gh"),
			"no host is asked of a repository it doesn't hold",
		).toBe(false);
	});

	it("says why where its host can't list them, in the host's first words", async () => {
		expect(
			await standingBranches(
				answering(
					"https://github.com/owner/repo",
					{ code: 4, stdout: "", stderr: "gh: not logged in\nmore" },
					[],
				),
				"/checkout",
			),
		).toBe(
			"gh couldn't list its origin's branches (exit 4: gh: not logged in)",
		);
	});

	it("trusts no listing holding a line it can't read", async () => {
		expect(
			await standingBranches(
				answering(
					"https://github.com/owner/repo",
					{ code: 0, stdout: `${node("main")}\n{"name": 4}\n` },
					[],
				),
				"/checkout",
			),
		).toBe("gh's listing of its origin's branches held a line that names none");
		expect(
			await standingBranches(
				answering(
					"https://github.com/owner/repo",
					{ code: 0, stdout: "<html>\n" },
					[],
				),
				"/checkout",
			),
		).toBe("gh's listing of its origin's branches held a line that names none");
	});
});

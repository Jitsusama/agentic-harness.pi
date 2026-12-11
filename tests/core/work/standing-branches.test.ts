import { describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import {
	RESTED_MS,
	type StandingBranch,
	type StandingListing,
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

/** The tip `branch` gives the branch it makes for `name`. */
const tip = (name: string) => `${name.length}`.padEnd(40, "a");

/** A change at the tip of the branch `branch` makes for `name`. */
const change = (
	name: string,
	number: number,
	state: "open" | "closed" | "merged",
	draft = false,
	base = "main",
) => ({ number, state, draft, head: tip(name), base });

/** The census of `branches` on a host whose trunk is main, asked of main. */
const census = (
	branches: readonly StandingBranch[],
	listing: Partial<StandingListing> = {},
	trunk = "main",
) =>
	standingCensus({ trunk: "main", branches, ...listing }, { trunk, now: NOW });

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
			branch("nine/stacked", 12, [
				change("nine/stacked", 16, "merged", false, "one/open"),
			]),
			{
				...branch("ten/many", 1, [change("ten/many", 17, "merged")]),
				unlisted: 3,
			},
		]);
		expect(said.lines).toEqual([
			"On origin, 10 branches stand besides main.",
			"   3 under an open change, 2 of them drafts; 1 with a tip over a week old",
			"   3 no change proposes; 2 with a tip over a week old",
			"   1 whose change merged into another branch; 1 with a tip over a week old",
			"   1 whose change was closed unmerged",
			"   1 whose change merged",
			"   1 with more changes than its host listed, judged by none",
		]);
		expect(said.records).toHaveLength(10);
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
			{
				what: "origin/a",
				verdict: "kept",
				why: "#7 is open on it",
				tip: tip("a"),
			},
			{
				what: "origin/bb",
				verdict: "kept",
				why: "#8 is open on it, a draft, and its tip is 10 days old",
				tip: tip("bb"),
			},
		]);
	});

	it("lets a branch go whose change merged into trunk at its tip", () => {
		expect(
			census([branch("a", 40, [change("a", 7, "merged")])]).records,
		).toEqual([
			{
				what: "origin/a",
				verdict: "can go",
				why: "#7 merged it into main",
				tip: tip("a"),
			},
		]);
	});

	it("leaves a branch whose change was closed at its tip for a person", () => {
		// Whoever opened a change can close it, so a close ends nothing here.
		expect(
			census([branch("bb", 2, [change("bb", 8, "closed")])]).records,
		).toEqual([
			{
				what: "origin/bb",
				verdict: "decide",
				why: "#8 was closed unmerged at this tip, which its host keeps",
				tip: tip("bb"),
			},
		]);
	});

	it("reads a change closed at an earlier tip as settling nothing", () => {
		const moved = {
			...branch("a", 2, [change("a", 7, "closed")]),
			sha: "f".repeat(40),
		};
		expect(census([moved]).records).toEqual([
			{
				what: "origin/a",
				verdict: "kept",
				why: "no change proposes its tip, which moved on since #7, and its tip is under a week old",
				tip: "f".repeat(40),
			},
		]);
	});

	it("lets nothing go on a merge into a branch that is not trunk", () => {
		expect(
			census([
				branch("a", 9, [change("a", 7, "merged", false, "stack/below")]),
				branch("bb", 2, [change("bb", 8, "merged", false, "stack/below")]),
			]).records,
		).toEqual([
			{
				what: "origin/a",
				verdict: "decide",
				why: "#7 merged it into stack/below, which is not trunk, and its tip is 9 days old",
				tip: tip("a"),
			},
			{
				what: "origin/bb",
				verdict: "kept",
				why: "#8 merged it into stack/below, which is not trunk, and its tip is under a week old",
				tip: tip("bb"),
			},
		]);
	});

	it("judges a branch by none of its changes where its host listed only some", () => {
		// The open one may be among those unlisted, so a merged one listed
		// lets nothing go.
		const many = Array.from({ length: 20 }, (_, at) =>
			change("a", at + 1, "merged"),
		);
		expect(census([{ ...branch("a", 30, many), unlisted: 3 }]).records).toEqual(
			[
				{
					what: "origin/a",
					verdict: "kept",
					why: "its host listed 20 of the 23 changes that name it, so none is judged",
					tip: tip("a"),
				},
			],
		);
		expect(census([branch("a", 30, many)]).records[0]?.verdict).toBe("can go");
	});

	it("counts an open change before one settled earlier on the same branch", () => {
		const said = census([
			branch("a", 1, [change("a", 7, "closed"), change("a", 9, "open")]),
		]);
		expect(said.records).toEqual([
			{
				what: "origin/a",
				verdict: "kept",
				why: "#9 is open on it",
				tip: tip("a"),
			},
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
				why: "no change proposes its tip, which moved on since #7, and its tip is 9 days old",
				tip: "f".repeat(40),
			},
		]);
	});

	it("leaves a rested branch nothing proposes for a person, and keeps a fresh one", () => {
		expect(census([branch("a", 7), branch("bb", 6)]).records).toEqual([
			{
				what: "origin/a",
				verdict: "decide",
				why: "no change proposes its tip, and its tip is 7 days old",
				tip: tip("a"),
			},
			{
				what: "origin/bb",
				verdict: "kept",
				why: "no change proposes its tip, and its tip is under a week old",
				tip: tip("bb"),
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
				why: "no change proposes its tip, and its host didn't say how old its tip is",
				tip: tip("a"),
			},
		]);
	});
});

describe("what stands on origin, besides which trunk", () => {
	const both = [branch("main", 0), branch("develop", 0), branch("lone", 1)];

	it("leaves out the trunk its host names, whatever trunk was asked of", () => {
		const said = census(both, { trunk: "develop" }, "elsewhere");
		expect(said.lines[0]).toBe("On origin, 2 branches stand besides develop.");
		expect(said.records.map((record) => record.what)).toEqual([
			"origin/main",
			"origin/lone",
		]);
	});

	it("leaves out the trunk asked of too, said as the remote's or bare", () => {
		const forms = ["main", "origin/main"];
		for (const trunk of forms) {
			const said = census(both, { trunk: "develop" }, trunk);
			expect(said.lines[0], trunk).toBe(
				"On origin, 1 branch stands besides develop and main.",
			);
			expect(
				said.records.map((record) => record.what),
				trunk,
			).toEqual(["origin/lone"]);
		}
	});

	it("counts a merge into either trunk as merged", () => {
		const said = census(
			[
				branch("main", 0),
				branch("develop", 0),
				branch("a", 3, [change("a", 7, "merged", false, "develop")]),
				branch("bb", 3, [change("bb", 8, "merged", false, "main")]),
			],
			{ trunk: "develop" },
		);
		expect(said.records.map((record) => record.verdict)).toEqual([
			"can go",
			"can go",
		]);
	});

	it("names no trunk where its host names none and the one asked of isn't listed", () => {
		const listing = { branches: [branch("lone", 1)] };
		expect(standingCensus(listing, { trunk: "main", now: NOW }).lines[0]).toBe(
			"On origin, 1 branch stands.",
		);
		expect(
			standingCensus({ branches: [] }, { trunk: "main", now: NOW }).lines,
		).toEqual(["On origin, no branch stands."]);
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

	const pull = (number: number, more: Record<string, unknown> = {}) => ({
		number,
		state: "OPEN",
		isDraft: false,
		headRefOid: "d".repeat(40),
		baseRefName: "main",
		isCrossRepository: false,
		...more,
	});

	const node = (
		name: string,
		pulls: readonly Record<string, unknown>[] = [],
		totalCount = pulls.length,
	) =>
		JSON.stringify({
			name,
			target: { committedDate: "2026-12-01T00:00:00Z", oid: "c".repeat(40) },
			associatedPullRequests: { totalCount, nodes: pulls },
		});

	const TRUNK = '{"trunk":"main"}';

	const read = (stdout: string) =>
		standingBranches(
			answering("https://github.com/owner/repo", { code: 0, stdout }, []),
			"/checkout",
		);

	const UNREADABLE =
		"gh's listing of its origin's branches held a line that names none";

	it("asks a GitHub origin's host once, by name, and reads its trunk and each branch", async () => {
		const asked: string[][] = [];
		const listing = await standingBranches(
			answering(
				"git@github.com:owner/some.repo.git\n",
				{
					code: 0,
					stdout: `${TRUNK}\n${node("main")}\n${TRUNK}\n${node("a/b", [
						pull(7, { isDraft: true }),
						pull(5, {
							state: "MERGED",
							headRefOid: "e".repeat(40),
							baseRefName: "stack/below",
						}),
					])}\n`,
				},
				asked,
			),
			"/checkout",
		);
		expect(listing).toEqual({
			trunk: "main",
			branches: [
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
						{
							number: 7,
							state: "open",
							draft: true,
							head: "d".repeat(40),
							base: "main",
						},
						{
							number: 5,
							state: "merged",
							draft: false,
							head: "e".repeat(40),
							base: "stack/below",
						},
					],
				},
			],
		});
		const listings = asked.filter(([command]) => command === "gh");
		expect(listings).toHaveLength(1);
		const [asking = []] = listings;
		// Its host named, so a GH_HOST set to another forge can't send the
		// listing to a same-named repository there; every page asked for.
		expect(asking.slice(0, 6)).toEqual([
			"gh",
			"api",
			"graphql",
			"--hostname",
			"github.com",
			"--paginate",
		]);
		expect(asking).toContain("owner=owner");
		expect(asking).toContain("name=some.repo");
		expect(asking.at(-1)).toBe(
			".data.repository | {trunk: .defaultBranchRef.name}, .refs.nodes[]",
		);
		const query = asking.find((word) => word.startsWith("query=")) ?? "";
		expect(query).toContain("defaultBranchRef");
		expect(query).toContain("totalCount");
		expect(query).toContain("orderBy: { field: UPDATED_AT, direction: DESC }");
	});

	it("says how many changes its host left unlisted, and counts none of a fork's", async () => {
		const listing = await read(
			`${TRUNK}\n${node("a", [pull(7), pull(8, { isCrossRepository: true })], 23)}\n`,
		);
		expect(listing).toEqual({
			trunk: "main",
			branches: [
				{
					name: "a",
					sha: "c".repeat(40),
					committed: "2026-12-01T00:00:00Z",
					changes: [
						{
							number: 7,
							state: "open",
							draft: false,
							head: "d".repeat(40),
							base: "main",
						},
					],
					unlisted: 21,
				},
			],
		});
	});

	it("reads a host with no trunk of its own as naming none", async () => {
		expect(await read(`{"trunk":null}\n${node("a")}\n`)).toEqual({
			branches: [
				{
					name: "a",
					sha: "c".repeat(40),
					committed: "2026-12-01T00:00:00Z",
					changes: [],
				},
			],
		});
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
		expect(await read(`${node("main")}\n{"name": 4}\n`)).toBe(UNREADABLE);
		expect(await read("<html>\n")).toBe(UNREADABLE);
	});

	it("trusts no listing holding a change it can't read, which may be the open one", async () => {
		const spoiled = [
			{ state: "OPEN", isDraft: false, headRefOid: "d".repeat(40) },
			pull(7, { state: "toString" }),
			pull(7, { state: "constructor" }),
			pull(7, { state: "__proto__" }),
			pull(7, { state: "open" }),
			pull(7, { baseRefName: 4 }),
			pull(7, { isCrossRepository: "no" }),
			"7",
		];
		for (const one of spoiled) {
			expect(
				await read(
					`${TRUNK}\n${JSON.stringify({
						name: "a",
						target: {
							committedDate: "2026-12-01T00:00:00Z",
							oid: "c".repeat(40),
						},
						associatedPullRequests: { totalCount: 2, nodes: [pull(6), one] },
					})}\n`,
				),
				JSON.stringify(one),
			).toBe(UNREADABLE);
		}
	});

	it("trusts no listing that doesn't count a branch's changes, or names two trunks", async () => {
		expect(
			await read(
				`${TRUNK}\n${JSON.stringify({
					name: "a",
					target: {
						committedDate: "2026-12-01T00:00:00Z",
						oid: "c".repeat(40),
					},
					associatedPullRequests: { nodes: [] },
				})}\n`,
			),
		).toBe(UNREADABLE);
		expect(await read(`${TRUNK}\n${node("a")}\n{"trunk":"develop"}\n`)).toBe(
			UNREADABLE,
		);
	});
});

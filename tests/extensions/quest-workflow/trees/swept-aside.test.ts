/**
 * A quest hearing where the work of a tree the sweep took went: the
 * ref it was put aside under and the repository that holds it, said
 * in the quest's Journey. The tree's listing goes as it is taken and
 * the sweep's log is nowhere a quest reads, so without it the work
 * comes back only to someone who knows to look there.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	forgetSweptTrees,
	forgetTrees,
} from "../../../../extensions/quest-workflow/claims.ts";
import {
	type SweptTrees,
	WORK_TREES_SWEPT,
} from "../../../../lib/core/work/index.ts";
import { clearDiscoveryCache } from "../../../../lib/internal/quest/discovery/discovery.ts";
import { readJourneyFile } from "../../../../lib/internal/quest/documents/journey.ts";
import { installTestHost } from "../../../support/session-host.ts";

const FIRST = "QEST-20260731-AAAAAA";
const SECOND = "QEST-20260731-BBBBBB";
const SPENT = "/src/repo/.worktrees/spent";
const WORKING = "/src/repo/.worktrees/working";
const CHECKOUT = "/src/repo";
const REF = "refs/pi-aside/20260731T120000Z-spent-0cf97c58";

/** What a quest's Journey says of a tree whose work went aside. */
const said = (path: string, ref = REF, checkout = CHECKOUT) =>
	`The sweep took the ended tree at \`${path}\` and put the work only it held aside under \`${ref}\` in the repository at \`${checkout}\`. That ref's commit message gives the commands that bring the tree back whole.`;

let root: string;
let host: ReturnType<typeof installTestHost>;
const made: string[] = [];

beforeEach(() => {
	clearDiscoveryCache();
	host = installTestHost();
	root = mkdtempSync(join(tmpdir(), "swept-aside-"));
	made.push(root);
	vi.spyOn(process.stderr, "write").mockReturnValue(true);
});

afterEach(() => {
	vi.restoreAllMocks();
	host.dispose();
	clearDiscoveryCache();
	for (const dir of made.splice(0)) {
		rmSync(dir, { recursive: true, force: true });
	}
});

/** Write live quest `id` into the root, listing `paths`; its folder. */
function questListing(id: string, ...paths: string[]): string {
	return questOf(id, { paths });
}

/**
 * Write quest `id` into the root, of `status`, listing `paths` as
 * trees of the machine `host` where one is named; its folder.
 */
function questOf(
	id: string,
	{
		paths,
		status = "active",
		host,
	}: { paths: string[]; status?: string; host?: string },
): string {
	const dir = join(root, id);
	mkdirSync(dir, { recursive: true });
	const trees = paths
		.map(
			(path) =>
				`  - path: ${path}\n    providerId: git-worktree\n` +
				`    repoRoot: ${CHECKOUT}\n    origin: scaffolded\n` +
				(host === undefined ? "" : `    host: ${host}\n`),
		)
		.join("");
	writeFileSync(
		join(dir, "README.md"),
		`---\nid: ${id}\nkind: quest\nstatus: ${status}\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			(paths.length > 0 ? `trees:\n${trees}` : "") +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with trees.\n",
	);
	return dir;
}

/** What each Journey entry of the quest at `dir` says, less its stamp. */
const journal = (dir: string): string[] =>
	readJourneyFile(dir)
		.filter((line) => line.startsWith("- **"))
		.map((line) => line.replace(/^- \*\*[^*]*\*\*: /, ""));

/** Whether the quest at `dir` still lists a tree at `path`. */
const lists = (dir: string, path: string): boolean =>
	readFileSync(join(dir, "README.md"), "utf8").includes(`path: ${path}\n`);

describe("a quest whose tree the sweep took with its work put aside", () => {
	it("journals the ref and the repository that holds it", async () => {
		const quest = questListing(FIRST, SPENT, WORKING);

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(lists(quest, SPENT), "the taken tree is listed").toBe(false);
		expect(lists(quest, WORKING), "the other tree is listed").toBe(true);
		expect(journal(quest)).toEqual([said(SPENT)]);
	});

	it("journals nothing of a tree taken with no work put aside", async () => {
		const quest = questListing(FIRST, SPENT, WORKING);

		await forgetTrees(root, [SPENT], [], []);

		expect(lists(quest, SPENT), "the taken tree is listed").toBe(false);
		expect(journal(quest)).toEqual([]);
	});

	it("journals in each quest that listed it, and in none that didn't", async () => {
		const first = questListing(FIRST, SPENT);
		const second = questListing(SECOND, SPENT, WORKING);
		const other = questListing("QEST-20260731-CCCCCC", WORKING);

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(journal(first)).toEqual([said(SPENT)]);
		expect(journal(second)).toEqual([said(SPENT)]);
		expect(journal(other)).toEqual([]);
	});

	it("journals in a quest that lists it as this machine's tree", async () => {
		const quest = questOf(FIRST, { paths: [SPENT], host: hostname() });

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(journal(quest)).toEqual([said(SPENT)]);
	});

	it("journals nothing of a tree beside it whose path only begins the same", async () => {
		const beside = `${SPENT}-2`;
		const quest = questListing(FIRST, beside);

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(lists(quest, beside), "the tree beside it is listed").toBe(true);
		expect(journal(quest)).toEqual([]);
	});

	it("journals each tree's own ref where the work of several went aside", async () => {
		const other = "refs/pi-aside/20260731T120000Z-working-51d0a2b4";
		const quest = questListing(FIRST, SPENT, WORKING);

		await forgetTrees(
			root,
			[SPENT, WORKING],
			[],
			[
				{ path: WORKING, ref: other, checkout: CHECKOUT },
				{ path: SPENT, ref: REF, checkout: CHECKOUT },
			],
		);

		// Whichever the Journey holds first.
		expect(new Set(journal(quest))).toEqual(
			new Set([said(SPENT), said(WORKING, other)]),
		);
		expect(journal(quest)).toHaveLength(2);
	});

	it("journals nothing in a quest that lists the path as another machine's tree", async () => {
		const quest = questOf(FIRST, {
			paths: [SPENT],
			host: "another-machine",
		});

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(lists(quest, SPENT), "the other machine's tree is listed").toBe(
			true,
		);
		expect(journal(quest)).toEqual([]);
	});

	it("journals in a finished quest that still lists it, whose listing stays", async () => {
		// No claim of a finished quest keeps a tree, so its trees are the
		// likeliest to go this way, and nobody else lists them.
		const quest = questOf(FIRST, { paths: [SPENT], status: "concluded" });

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(lists(quest, SPENT), "a finished quest's tree is listed").toBe(true);
		expect(journal(quest)).toEqual([said(SPENT)]);
	});

	it("journals once where the same work is said to have gone twice", async () => {
		// Cut again at its path, so it is still listed the second time,
		// as it is to a second listener hearing one sweep.
		const again = mkdtempSync(join(tmpdir(), "swept-aside-tree-"));
		made.push(again);
		const quest = questListing(FIRST, again);
		const asides = [{ path: again, ref: REF, checkout: CHECKOUT }];

		await forgetTrees(root, [again], [], asides);
		await forgetTrees(root, [again], [], asides);

		expect(journal(quest)).toEqual([said(again)]);
	});

	it("journals a long path whole, since a cut one names no folder", async () => {
		const long = `${SPENT}/${"deep-folder/".repeat(24)}src`;
		const quest = questListing(FIRST, long);

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(long.length, "the path is past 200 characters").toBeGreaterThan(200);
		expect(journal(quest)).toEqual([said(long)]);
	});

	it("forgets the tree all the same where what went aside isn't said whole", async () => {
		const quest = questListing(FIRST, SPENT);

		await forgetTrees(root, [SPENT], [], [{ path: SPENT } as never]);

		expect(lists(quest, SPENT), "the taken tree is listed").toBe(false);
		expect(journal(quest)).toEqual([]);
	});

	it("names the path a quest listed where that lies inside the taken folder", async () => {
		const inside = `${SPENT}/src`;
		const quest = questListing(FIRST, inside);

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		expect(lists(quest, inside), "the taken tree is listed").toBe(false);
		expect(journal(quest)).toEqual([said(inside)]);
	});

	it("journals of a tree cut again at its path, which stays listed", async () => {
		const again = mkdtempSync(join(tmpdir(), "swept-aside-tree-"));
		made.push(again);
		const quest = questListing(FIRST, again);

		await forgetTrees(
			root,
			[again],
			[],
			[{ path: again, ref: REF, checkout: CHECKOUT }],
		);

		expect(lists(quest, again), "the tree cut again is listed").toBe(true);
		expect(journal(quest)).toEqual([said(again)]);
	});

	it("keeps what a sweep names to one line, so no entry is forged", async () => {
		const quest = questListing(FIRST, SPENT);
		const forged = `${CHECKOUT}\n- **2026-01-01**: \`forged\``;

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: forged }],
		);

		expect(journal(quest)).toEqual([
			said(SPENT, REF, `${CHECKOUT} - **2026-01-01**: forged`),
		]);
	});

	it("keeps a path and a ref a command wrote to one line too", async () => {
		const marked = `${SPENT}\`s`;
		const quest = questListing(FIRST, marked);

		await forgetTrees(
			root,
			[marked],
			[],
			[
				{
					path: marked,
					ref: `${REF}\n- **2026-01-01**: \`forged\``,
					checkout: CHECKOUT,
				},
			],
		);

		expect(journal(quest)).toEqual([
			said(`${SPENT}s`, `${REF} - **2026-01-01**: forged`),
		]);
	});

	it("journals over the bus too, as a host's sweep says what it took", async () => {
		const quest = questListing(FIRST, SPENT);
		const listeners: ((data: unknown) => void)[] = [];
		const pi = {
			events: {
				on: (name: string, heard: (data: unknown) => void) => {
					if (name === WORK_TREES_SWEPT) listeners.push(heard);
				},
			},
		};
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees = {
			paths: [SPENT],
			asides: [{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		};
		for (const heard of listeners) heard(swept);

		// It reads the quests afresh before it writes, so it ends a moment on.
		await vi.waitFor(
			() => {
				expect(journal(quest)).toEqual([said(SPENT)]);
			},
			{ timeout: 4_000 },
		);
	});

	it("says on stderr where the work went when the Journey takes no entry", async () => {
		const quest = questListing(FIRST, SPENT);
		// A Journey folder that is a file takes no day's file.
		mkdirSync(join(quest, "attachments"));
		writeFileSync(join(quest, "attachments", "journey"), "");

		await forgetTrees(
			root,
			[SPENT],
			[],
			[{ path: SPENT, ref: REF, checkout: CHECKOUT }],
		);

		const told = vi
			.mocked(process.stderr.write)
			.mock.calls.map(([line]) => String(line));
		expect(
			told.some((line) => line.includes(REF) && line.includes(CHECKOUT)),
			`stderr names the ref and the repository: ${told.join("")}`,
		).toBe(true);
		expect(lists(quest, SPENT), "the taken tree is listed").toBe(false);
	});
});

/**
 * The quest workflow answering the working layer's claims question.
 *
 * Tested from the bus outwards rather than by calling the collector,
 * because the failure this guards against is not a wrong answer. It is
 * no answer: a listener never wired up, or wired to a name nothing
 * emits, in which case reclamation sees an empty claim list and calls
 * a quest's tree abandoned. A test that called the function directly
 * would pass against exactly that system.
 *
 * Long because every case asks over the same bus, against quest folders
 * built the same way, and the rules they prove (what a quest keeps, what
 * it lets go, what it forgets) are one answer read three ways.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	answerTreeClaims,
	forgetSweptTrees,
	forgetTrees,
	liveQuestClaims,
} from "../../../../extensions/quest-workflow/claims.ts";
import {
	type SweptTrees,
	type TreeClaims,
	WORK_TREE_CLAIMS,
	WORK_TREES_SWEPT,
} from "../../../../lib/core/work/index.ts";
import {
	clearDiscoveryCache,
	discoverQuests,
} from "../../../../lib/internal/quest/discovery/discovery.ts";
import { cutTreeDir } from "../../../../lib/internal/work-records.ts";
import { settle } from "../../../lib/internal/quest/support/discovery-tree.ts";
import { freshRepo, git, REAL_GIT_MS } from "../../../support/git-fixture.ts";
import { installTestHost } from "../../../support/session-host.ts";

/** Just enough of pi's bus for a listener to be reached over it. */
function bus() {
	const listeners = new Map<string, ((data: unknown) => void)[]>();
	return {
		events: {
			on(name: string, fn: (data: unknown) => void) {
				listeners.set(name, [...(listeners.get(name) ?? []), fn]);
			},
			emit(name: string, data: unknown) {
				for (const fn of listeners.get(name) ?? []) fn(data);
			},
		},
	};
}

/** A quests root holding one active quest that lists the given trees. */
function questsRootHolding(...paths: string[]): string {
	return questsRootWith("active", ...paths);
}

/** A quests root holding one quest of `status` that lists the given trees. */
function questsRootWith(status: string, ...paths: string[]): string {
	const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
	questListing(root, "QEST-20260731-AAAAAA", status, ...paths);
	return root;
}

/** Write quest `id` into `root`, of `status`, listing the given trees. */
function questListing(
	root: string,
	id: string,
	status: string,
	...paths: string[]
): string {
	mkdirSync(join(root, id), { recursive: true });
	const trees = paths
		.map(
			(path) =>
				`  - path: ${path}\n    providerId: git-worktree\n` +
				`    repoRoot: ${path}\n    origin: scaffolded\n`,
		)
		.join("");
	writeFileSync(
		join(root, id, "README.md"),
		`---\nid: ${id}\nkind: quest\nstatus: ${status}\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			(paths.length > 0 ? `trees:\n${trees}` : "") +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with trees.\n",
	);
	return join(root, id, "README.md");
}

/** A tree a quest lists, in `repo`, on `host` (this machine by default). */
interface Placed {
	path: string;
	repo?: string;
	host?: string;
}

/** Write quest `id` into `root`, live, listing `trees` in order. */
function questPlacing(root: string, id: string, ...trees: Placed[]): string {
	mkdirSync(join(root, id), { recursive: true });
	const listed = trees
		.map(
			(tree) =>
				`  - path: ${tree.path}\n    providerId: git-worktree\n` +
				(tree.repo === undefined ? "" : `    repoRoot: ${tree.repo}\n`) +
				`    host: ${tree.host ?? hostname()}\n    origin: scaffolded\n`,
		)
		.join("");
	const readme = join(root, id, "README.md");
	writeFileSync(
		readme,
		`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			`trees:\n${listed}` +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with trees.\n",
	);
	return readme;
}

/** A folder for each of `names` under a fresh one, standing as trees do. */
function standing(...names: string[]): string[] {
	const top = mkdtempSync(join(tmpdir(), "claims-trees-"));
	return names.map((name) => {
		const path = join(top, name);
		mkdirSync(path, { recursive: true });
		return path;
	});
}

/** What a live quest in `root` lets idle rules take, asked once. */
function letGo(root: string): string[] | undefined {
	const pi = bus();
	answerTreeClaims(pi as never, root);
	const claims: TreeClaims = { paths: [], untilSpent: [], idleMayTake: [] };
	pi.events.emit(WORK_TREE_CLAIMS, claims);
	return claims.idleMayTake;
}

/**
 * A quests root whose one quest places two standing trees, a/first then
 * a/last, answering the root, the trees and the quest's README.
 */
function placedFirstAndLast(): {
	root: string;
	first: string;
	last: string;
	readme: string;
} {
	const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
	const [first, last] = standing("a/first", "a/last");
	if (first === undefined || last === undefined)
		throw new Error("two trees stand");
	const readme = questPlacing(
		root,
		"QEST-20260731-AAAAAA",
		{ path: first, repo: "/src/a" },
		{ path: last, repo: "/src/a" },
	);
	return { root, first, last, readme };
}

/** Rewrite `file`, replacing its first `from` with `to`. */
function rewrite(file: string, from: string, to: string): void {
	writeFileSync(file, readFileSync(file, "utf8").replace(from, to));
}

describe("answering who holds a tree", () => {
	it("names a quest's trees when the working layer asks", () => {
		const root = questsRootHolding("/src/repo/.worktrees/mine");
		const pi = bus();
		answerTreeClaims(pi as never, root);

		const claims: TreeClaims = { paths: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.paths).toEqual(["/src/repo/.worktrees/mine"]);
	});

	it("appends rather than replacing, so no other holder is dropped", () => {
		const root = questsRootHolding("/src/repo/.worktrees/mine");
		const pi = bus();
		answerTreeClaims(pi as never, root);

		// Somebody else answered first. Their claim has to survive, or the
		// last handler to run decides what is safe for everybody.
		const claims: TreeClaims = { paths: ["/src/other/.worktrees/theirs"] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.paths).toEqual([
			"/src/other/.worktrees/theirs",
			"/src/repo/.worktrees/mine",
		]);
	});

	it("leaves a finished quest's trees to the working layer's own judgement", () => {
		// A quest that is over is nobody's reason to keep a tree: claimed
		// for good, its trees were never offered back, since the prune that
		// would release them is never run once the quest is done.
		for (const status of ["concluded", "retired"]) {
			const pi = bus();
			answerTreeClaims(
				pi as never,
				questsRootWith(status, "/src/repo/.worktrees/done"),
			);

			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);

			expect(claims.paths, status).toEqual([]);
		}
	});

	it("still claims the trees of a quest that is only paused or blocked", () => {
		for (const status of ["paused", "blocked"]) {
			const pi = bus();
			answerTreeClaims(
				pi as never,
				questsRootWith(status, "/src/repo/.worktrees/waiting"),
			);

			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);

			expect(claims.paths, status).toEqual(["/src/repo/.worktrees/waiting"]);
		}
	});

	it("claims another realm's quests' trees too, since the machine's trees are shared", () => {
		// A personal session sweeping trees must still see the work
		// realm's quests holding theirs, and the other way round.
		const data = process.env.XDG_DATA_HOME ?? "";
		const personal = join(
			data,
			"pi",
			"agentic-harness.pi",
			"realms",
			"personal",
			"quest-workflow",
		);
		mkdirSync(personal, { recursive: true });
		const theirs = questsRootHolding("/src/core/.worktrees/personal");
		renameSync(theirs, join(personal, "quests"));
		try {
			const pi = bus();
			answerTreeClaims(
				pi as never,
				questsRootHolding("/src/repo/.worktrees/mine"),
			);

			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);

			expect(claims.paths).toEqual(
				expect.arrayContaining([
					"/src/repo/.worktrees/mine",
					"/src/core/.worktrees/personal",
				]),
			);
		} finally {
			rmSync(join(data, "pi", "agentic-harness.pi", "realms"), {
				recursive: true,
				force: true,
			});
		}
	});

	it("claims nothing when no quest holds a tree", () => {
		const pi = bus();
		answerTreeClaims(pi as never, questsRootHolding());

		const claims: TreeClaims = { paths: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.paths).toEqual([]);
	});

	it("holds a live quest's trees only until spent for an asker that offers that list", () => {
		// A quest lists every tree it ever cut, and claiming them for good
		// kept 220 ended trees of 456 on one machine: the sweep judges them
		// by reclaim's rules instead, once their sessions have ended.
		const pi = bus();
		answerTreeClaims(
			pi as never,
			questsRootHolding("/src/repo/.worktrees/mine"),
		);

		const claims: TreeClaims = { paths: [], untilSpent: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.paths, "held for good").toEqual([]);
		expect(claims.untilSpent, "held until spent").toEqual([
			"/src/repo/.worktrees/mine",
		]);
	});

	// A tree the node says lesser is weighed by the handovers of the
	// quests that list it, so the asker hears which those are.
	it("names the quests that list each tree for an asker that offers that map", () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		questPlacing(
			root,
			"QEST-20260731-AAAAAA",
			{ path: "/src/a/.worktrees/shared", repo: "/src/a" },
			{ path: "/src/a/.worktrees/own", repo: "/src/a" },
		);
		questPlacing(root, "QEST-20260731-BBBBBB", {
			path: "/src/a/.worktrees/shared",
			repo: "/src/a",
		});
		const pi = bus();
		answerTreeClaims(pi as never, root);

		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			claimedBy: new Map(),
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(
			[...(claims.claimedBy ?? [])].map(([path, quests]) => [
				path,
				[...quests].sort(),
			]),
		).toEqual([
			[
				"/src/a/.worktrees/shared",
				["QEST-20260731-AAAAAA", "QEST-20260731-BBBBBB"],
			],
			["/src/a/.worktrees/own", ["QEST-20260731-AAAAAA"]],
		]);
		expect(
			[...liveQuestClaims(root).claimedBy.keys()],
			"and a caller that reads the claims itself",
		).toEqual(["/src/a/.worktrees/shared", "/src/a/.worktrees/own"]);
	});

	it("names no quest to an asker that offers no map for it", () => {
		const pi = bus();
		answerTreeClaims(
			pi as never,
			questsRootHolding("/src/repo/.worktrees/mine"),
		);

		const claims: TreeClaims = { paths: [], untilSpent: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.claimedBy).toBeUndefined();
	});

	it("lets idle rules take a live quest's trees here but its newest in each repository", () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [first, only, last, unknownFirst, unknownLast, away] = standing(
			"a/first",
			"b/only",
			"a/last-here",
			"a/unknown-first",
			"a/unknown-last",
			"a/other-machine",
		);
		questPlacing(
			root,
			"QEST-20260731-AAAAAA",
			{ path: `${first}`, repo: "/src/a" },
			{ path: `${only}`, repo: "/src/b" },
			{ path: `${last}`, repo: "/src/a" },
			{ path: `${unknownFirst}` },
			{ path: `${unknownLast}` },
			{ path: `${away}`, repo: "/src/a", host: "away" },
		);

		expect(
			letGo(root),
			"only an older tree here whose repository is known",
		).toEqual([first]);
	});

	it("keeps the tree before a repository's last when the last's folder is gone", () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [first, before] = standing("a/first", "a/before-gone");
		questPlacing(
			root,
			"QEST-20260731-AAAAAA",
			{ path: `${first}`, repo: "/src/a" },
			{ path: `${before}`, repo: "/src/a" },
			{ path: `${before}-gone-since`, repo: "/src/a" },
		);

		expect(letGo(root), "the older one alone, not the one reopened in").toEqual(
			[first],
		);
	});

	it("never lets idle rules take a tree another live quest holds as its newest", () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [sharedPath, later] = standing("a/shared", "a/later");
		const shared = { path: `${sharedPath}`, repo: "/src/a" };
		questPlacing(root, "QEST-20260731-AAAAAA", shared, {
			path: `${later}`,
			repo: "/src/a",
		});
		questPlacing(root, "QEST-20260731-BBBBBB", shared);

		expect(letGo(root), "another quest's newest").toEqual([]);
	});

	it("never lets idle rules take an older tree a quest's session started in, since its reopen looks there", () => {
		const { root, first, readme } = placedFirstAndLast();
		// Its session started in the first tree and cut the last from there.
		rewrite(
			readme,
			"---\n\n# Holding",
			`sessions:\n  - id: closed-one\n    cwd: ${join(`${first}`, "src")}\n---\n\n# Holding`,
		);

		expect(letGo(root), "a host's answer, off a host").toEqual([]);
		expect(
			liveQuestClaims(root).idleMayTake,
			"the outside sweep's answer",
		).toEqual([]);
	});

	it("keeps an older tree a session started at the top of, through a linked spelling, since the two folders are one", () => {
		const { root, first, readme } = placedFirstAndLast();
		const linked = join(mkdtempSync(join(tmpdir(), "claims-link-")), "first");
		symlinkSync(`${first}`, linked);
		rewrite(
			readme,
			"---\n\n# Holding",
			`sessions:\n  - id: closed-one\n    cwd: ${linked}\n---\n\n# Holding`,
		);

		expect(letGo(root), "a tree started in, spelled through a link").toEqual(
			[],
		);
	});

	it("keeps an older tree a session on another quest started in, since that session reopens there", () => {
		const { root, first } = placedFirstAndLast();
		const other = questPlacing(root, "QEST-20260731-BBBBBB");
		rewrite(
			other,
			"---\n\n# Holding",
			`sessions:\n  - id: moved-on\n    cwd: ${first}\n---\n\n# Holding`,
		);

		expect(letGo(root), "a tree another quest's session started in").toEqual(
			[],
		);
	});

	it("keeps an older tree the quest adopted, as adopting it promised", () => {
		const { root, readme } = placedFirstAndLast();
		rewrite(readme, "origin: scaffolded", "origin: adopted");

		expect(letGo(root), "an adopted tree").toEqual([]);
	});

	it(
		"lets idle rules take an older tree the working layer cut that the quest adopted, its repository read from git",
		async () => {
			// A session working in a tree the broker cut adopts it onto its
			// quest, which records the tree's own folder as its repository:
			// on 30 November, 761 such trees stood kept for good this way.
			vi.stubEnv(
				"XDG_STATE_HOME",
				mkdtempSync(join(tmpdir(), "claims-state-")),
			);
			try {
				const repo = await freshRepo("claims-repo");
				const first = join(cutTreeDir(), "worktree-first");
				const last = join(cutTreeDir(), "worktree-last");
				await git(repo, "worktree", "add", "-q", "-b", "first", first);
				await git(repo, "worktree", "add", "-q", "-b", "last", last);
				const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
				const readme = questPlacing(
					root,
					"QEST-20260731-AAAAAA",
					{ path: first, repo: first },
					{ path: last, repo: last },
				);
				writeFileSync(
					readme,
					readFileSync(readme, "utf8").replaceAll(
						"origin: scaffolded",
						"origin: adopted",
					),
				);

				expect(
					letGo(root),
					"the older of one repository's two cut trees",
				).toEqual([first]);
			} finally {
				vi.unstubAllEnvs();
			}
		},
		REAL_GIT_MS,
	);

	it(
		"lets an older unmarked tree go from a broker folder reached through a link, spelled as git resolves it",
		async () => {
			// An adopted tree's path is git's top level, which resolves links,
			// while the broker's folder is spelled as the environment names it.
			const real = mkdtempSync(join(tmpdir(), "claims-real-state-"));
			const linked = join(mkdtempSync(join(tmpdir(), "claims-")), "state");
			symlinkSync(real, linked);
			vi.stubEnv("XDG_STATE_HOME", linked);
			try {
				const repo = await freshRepo("claims-repo");
				const [first, last] = ["worktree-first", "worktree-last"];
				for (const name of [first, last]) {
					const at = join(cutTreeDir(), name);
					await git(repo, "worktree", "add", "-q", "-b", name, at);
				}
				const resolved = (name: string) =>
					realpathSync(join(cutTreeDir(), name));
				const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
				const readme = questPlacing(
					root,
					"QEST-20260731-AAAAAA",
					{ path: resolved(first), repo: resolved(first) },
					{ path: resolved(last), repo: resolved(last) },
				);
				writeFileSync(
					readme,
					readFileSync(readme, "utf8").replaceAll(
						"    origin: scaffolded\n",
						"",
					),
				);

				expect(
					resolved(first).startsWith(linked),
					"the trees are recorded in the link's resolved spelling",
				).toBe(false);
				expect(
					letGo(root),
					"the older of two unmarked cut trees, spelled through no link",
				).toEqual([resolved(first)]);
			} finally {
				vi.unstubAllEnvs();
			}
		},
		REAL_GIT_MS,
	);

	it("keeps an older tree with no mark of how it came, as a hand-registered tree has", () => {
		const { root, readme } = placedFirstAndLast();
		rewrite(readme, "    origin: scaffolded\n", "");

		expect(letGo(root), "a tree with no mark").toEqual([]);
	});

	it("lets idle rules take nothing while a walk leaves a quest out, since it may hold any tree", () => {
		const { root } = placedFirstAndLast();
		// Another quest's README is mid-write as the walk reads it.
		mkdirSync(join(root, "QEST-20260731-BBBBBB"));
		writeFileSync(
			join(root, "QEST-20260731-BBBBBB", "README.md"),
			"---\nid: QEST-20260731-BBBBBB\n",
		);

		expect(letGo(root), "a host's answer, off a host").toEqual([]);
		expect(
			liveQuestClaims(root).idleMayTake,
			"the outside sweep's answer",
		).toEqual([]);
	});

	// A quest the walk left out may list any tree, so no tree's list of
	// quests is whole: none is named, and a tree said lesser is kept.
	it("names no quest as listing a tree while a walk leaves a quest out", () => {
		const { root } = placedFirstAndLast();
		mkdirSync(join(root, "QEST-20260731-BBBBBB"));
		writeFileSync(
			join(root, "QEST-20260731-BBBBBB", "README.md"),
			"---\nid: QEST-20260731-BBBBBB\n",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			claimedBy: new Map(),
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.untilSpent?.length, "the trees are still held").toBe(2);
		expect([...(claims.claimedBy ?? [])], "a host's answer").toEqual([]);
		expect(
			[...liveQuestClaims(root).claimedBy],
			"the outside sweep's answer",
		).toEqual([]);
	});

	it("never lets idle rules take a tree another live quest lists with no repository", () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [shared, later] = standing("a/shared", "a/later");
		questPlacing(
			root,
			"QEST-20260731-AAAAAA",
			{ path: `${shared}`, repo: "/src/a" },
			{ path: `${later}`, repo: "/src/a" },
		);
		questPlacing(root, "QEST-20260731-BBBBBB", { path: `${shared}` });

		expect(letGo(root), "a tree the other quest keeps").toEqual([]);
	});

	it("lets idle rules take nothing of an asker that offers no list for it", () => {
		const { root, first, last } = placedFirstAndLast();
		const pi = bus();
		answerTreeClaims(pi as never, root);

		const claims: TreeClaims = { paths: [], untilSpent: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims, "the claims, with no list added").toEqual({
			paths: [],
			untilSpent: [first, last],
		});
	});

	it("gives an asker that waits nothing more to wait on, since its walk is fresh", () => {
		const pi = bus();
		answerTreeClaims(
			pi as never,
			questsRootHolding("/src/repo/.worktrees/mine"),
		);

		const claims: TreeClaims = { paths: [], answering: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);

		expect(claims.paths).toEqual(["/src/repo/.worktrees/mine"]);
		expect(claims.answering, "answers still to come").toEqual([]);
	});

	it("drops a tree a sweep took from the quest that listed it", async () => {
		const root = questsRootHolding(
			"/src/repo/.worktrees/spent",
			"/src/repo/.worktrees/working",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees = { paths: ["/src/repo/.worktrees/spent"] };
		pi.events.emit(WORK_TREES_SWEPT, swept);

		await vi.waitFor(() => {
			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);
			expect(claims.paths, "what the quest lists after the sweep").toEqual([
				"/src/repo/.worktrees/working",
			]);
		});
	});
});

describe("answering who holds a tree on a host", () => {
	let host: ReturnType<typeof installTestHost>;

	beforeEach(() => {
		clearDiscoveryCache();
		host = installTestHost();
	});

	afterEach(() => {
		host.dispose();
		clearDiscoveryCache();
	});

	it("answers an asker that waits with a tree listed since the last walk", async () => {
		const root = questsRootHolding("/src/repo/.worktrees/mine");
		const readme = join(root, "QEST-20260731-AAAAAA", "README.md");
		settle(readme);
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		// Another process lists a second tree, which the last walk predates.
		const text = readFileSync(readme, "utf8");
		writeFileSync(
			readme,
			text.replace(
				"trees:\n",
				"trees:\n  - path: /src/repo/.worktrees/new\n" +
					"    providerId: git-worktree\n" +
					"    repoRoot: /src/repo/.worktrees/new\n    origin: scaffolded\n",
			),
		);
		settle(readme);
		const claims: TreeClaims = { paths: [], answering: [] };
		pi.events.emit(WORK_TREE_CLAIMS, claims);
		await Promise.all(claims.answering ?? []);

		expect(claims.paths).toContain("/src/repo/.worktrees/new");
	});

	it("lets idle rules take a tree an asker that waits hears was outgrown since the last walk", async () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [firstPath, newer] = standing("a/first", "a/newer");
		const first = { path: `${firstPath}`, repo: "/src/a" };
		const readme = questPlacing(root, "QEST-20260731-AAAAAA", first);
		settle(readme);
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		// Another process cuts a newer tree in the same repository.
		questPlacing(root, "QEST-20260731-AAAAAA", first, {
			path: `${newer}`,
			repo: "/src/a",
		});
		settle(readme);
		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			idleMayTake: [],
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);
		expect(claims.idleMayTake, "the last walk's newest").toEqual([]);
		await Promise.all(claims.answering ?? []);

		expect(claims.idleMayTake, "the fresh walk's older tree").toEqual([
			firstPath,
		]);
	});

	it("takes back a tree the last walk let go once an asker that waits hears it is newest", async () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [firstPath, newer] = standing("a/first", "a/newer");
		const first = { path: `${firstPath}`, repo: "/src/a" };
		const readme = questPlacing(root, "QEST-20260731-AAAAAA", first, {
			path: `${newer}`,
			repo: "/src/a",
		});
		settle(readme);
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		// Another process releases the newer tree, leaving the first newest.
		questPlacing(root, "QEST-20260731-AAAAAA", first);
		settle(readme);
		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			idleMayTake: [],
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);
		expect(claims.idleMayTake, "the last walk's older tree").toEqual([
			firstPath,
		]);
		await Promise.all(claims.answering ?? []);

		expect(claims.idleMayTake, "the fresh walk's newest, taken back").toEqual(
			[],
		);
	});

	it("keeps every tree a quest listed in the last walk when a fresh walk can't read that quest", async () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [shared, newer, before, aside, beside] = standing(
			"a/shared",
			"a/newer",
			"a/before",
			"c/aside",
			"c/beside",
		);
		const outgrown = questPlacing(
			root,
			"QEST-20260731-AAAAAA",
			{ path: `${shared}`, repo: "/src/a" },
			{ path: `${newer}`, repo: "/src/a" },
		);
		const holder = questPlacing(
			root,
			"QEST-20260731-BBBBBB",
			{ path: `${before}`, repo: "/src/a" },
			{ path: `${shared}`, repo: "/src/a" },
		);
		// A quest both walks read, whose older tree goes either way.
		const bystander = questPlacing(
			root,
			"QEST-20260731-CCCCCC",
			{ path: `${aside}`, repo: "/src/c" },
			{ path: `${beside}`, repo: "/src/c" },
		);
		settle(outgrown);
		settle(holder);
		settle(bystander);
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(join(root, "QEST-20260731-BBBBBB"));
		settle(join(root, "QEST-20260731-CCCCCC"));
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		// The holder's README is mid-write as the fresh walk reads it.
		writeFileSync(holder, "---\nid: QEST-20260731-BBBBBB\n");
		settle(holder);
		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			idleMayTake: [],
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);
		expect(
			[...(claims.idleMayTake ?? [])].sort(),
			"the last walk's holder",
		).toEqual([before, aside].sort());
		await Promise.all(claims.answering ?? []);

		expect(
			claims.idleMayTake,
			"a fresh walk that couldn't read the holder",
		).toEqual([aside]);
	});

	it("keeps a tree a quest's session started in when a fresh walk can't read that quest", async () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const [first, last, aside, beside] = standing(
			"a/first",
			"a/last",
			"c/aside",
			"c/beside",
		);
		const outgrown = questPlacing(
			root,
			"QEST-20260731-AAAAAA",
			{ path: `${first}`, repo: "/src/a" },
			{ path: `${last}`, repo: "/src/a" },
		);
		// A quest both walks read, whose older tree goes either way.
		const bystander = questPlacing(
			root,
			"QEST-20260731-CCCCCC",
			{ path: `${aside}`, repo: "/src/c" },
			{ path: `${beside}`, repo: "/src/c" },
		);
		settle(bystander);
		settle(join(root, "QEST-20260731-CCCCCC"));
		const holder = questPlacing(root, "QEST-20260731-BBBBBB");
		rewrite(
			holder,
			"---\n\n# Holding",
			`sessions:\n  - id: moved-on\n    cwd: ${first}\n---\n\n# Holding`,
		);
		settle(outgrown);
		settle(holder);
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(join(root, "QEST-20260731-BBBBBB"));
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		// The holder's README is mid-write as the fresh walk reads it.
		writeFileSync(holder, "---\nid: QEST-20260731-BBBBBB\n");
		settle(holder);
		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			idleMayTake: [],
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);
		expect(claims.idleMayTake, "the last walk's session folder").toEqual([
			aside,
		]);
		await Promise.all(claims.answering ?? []);

		expect(
			claims.idleMayTake,
			"a fresh walk that couldn't read the session's quest",
		).toEqual([aside]);
	});

	it("lets idle rules take nothing while neither walk reads a quest, since it may hold any tree", async () => {
		const { root, readme } = placedFirstAndLast();
		// Another quest's README won't parse, for the last walk and the next.
		const unread = join(root, "QEST-20260731-BBBBBB");
		mkdirSync(unread);
		writeFileSync(join(unread, "README.md"), "---\nid: QEST-20260731-BBBBBB\n");
		settle(readme);
		settle(join(unread, "README.md"));
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(unread);
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		const waits: TreeClaims = {
			paths: [],
			untilSpent: [],
			idleMayTake: [],
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, waits);
		await Promise.all(waits.answering ?? []);
		expect(waits.idleMayTake, "an asker that waits").toEqual([]);

		const hears: TreeClaims = { paths: [], untilSpent: [], idleMayTake: [] };
		pi.events.emit(WORK_TREE_CLAIMS, hears);
		expect(hears.idleMayTake, "an asker that hears only the last walk").toEqual(
			[],
		);
	});

	it("names no quest as listing a tree while neither walk reads a quest", async () => {
		const { root, readme } = placedFirstAndLast();
		const unread = join(root, "QEST-20260731-BBBBBB");
		mkdirSync(unread);
		writeFileSync(join(unread, "README.md"), "---\nid: QEST-20260731-BBBBBB\n");
		settle(readme);
		settle(join(unread, "README.md"));
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(unread);
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);

		const waits: TreeClaims = {
			paths: [],
			untilSpent: [],
			claimedBy: new Map(),
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, waits);
		await Promise.all(waits.answering ?? []);

		expect([...(waits.claimedBy ?? [])]).toEqual([]);
	});

	// The fresh walk is the only one that reads a tree listed since.
	it("names the quest of a tree listed since the last walk to an asker that waits", async () => {
		const root = questsRootHolding("/src/repo/.worktrees/mine");
		const readme = join(root, "QEST-20260731-AAAAAA", "README.md");
		settle(readme);
		settle(join(root, "QEST-20260731-AAAAAA"));
		settle(root);
		discoverQuests(root);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		const text = readFileSync(readme, "utf8");
		writeFileSync(
			readme,
			text.replace(
				"trees:\n",
				"trees:\n  - path: /src/repo/.worktrees/new\n" +
					"    providerId: git-worktree\n" +
					"    repoRoot: /src/repo/.worktrees/new\n    origin: scaffolded\n",
			),
		);
		settle(readme);

		const claims: TreeClaims = {
			paths: [],
			untilSpent: [],
			claimedBy: new Map(),
			answering: [],
		};
		pi.events.emit(WORK_TREE_CLAIMS, claims);
		await Promise.all(claims.answering ?? []);

		expect(claims.claimedBy?.get("/src/repo/.worktrees/new")).toEqual([
			"QEST-20260731-AAAAAA",
		]);
	});
});

describe("hearing that a sweep took a tree", () => {
	let host: ReturnType<typeof installTestHost>;

	beforeEach(() => {
		clearDiscoveryCache();
		host = installTestHost();
	});

	afterEach(() => {
		host.dispose();
		clearDiscoveryCache();
	});

	/**
	 * How long a forgetting may take to land: on a host it waits on a
	 * signing, read on a thread of its own, which a busy machine is slow
	 * to start; within the test's own five seconds.
	 */
	const FORGETS_WITHIN = { timeout: 4_000 };

	/**
	 * What the quests under `root` list, once the forgetting settles. A
	 * host answers no claims before its first walk, so an empty answer is
	 * one from before the forgetting read the tree.
	 */
	function listedOnceGone(
		pi: ReturnType<typeof bus>,
		gone: string,
	): Promise<string[]> {
		return vi.waitFor(() => {
			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);
			expect(claims.paths, "the tree the sweep took").not.toContain(gone);
			expect(claims.paths, "read since the sweep").not.toEqual([]);
			return claims.paths;
		}, FORGETS_WITHIN);
	}

	it("drops a tree the sweep took from the quest that listed it", async () => {
		const root = questsRootHolding(
			"/src/repo/.worktrees/spent",
			"/src/repo/.worktrees/working",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees = { paths: ["/src/repo/.worktrees/spent"] };
		pi.events.emit(WORK_TREES_SWEPT, swept);

		// It reads the tree afresh before it writes, so it ends a moment on.
		await vi.waitFor(() => {
			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);
			expect(claims.paths, "what the quest lists after the sweep").toEqual([
				"/src/repo/.worktrees/working",
			]);
		}, FORGETS_WITHIN);
	});

	it("drops a tree the sweep took from a quest that lists the checkout inside it", async () => {
		// Another provider's record names the folder, and the quest the
		// checkout it was adopted at.
		const root = questsRootHolding(
			"/src/world/trees/s-spent/src",
			"/src/repo/.worktrees/working",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees = { paths: ["/src/world/trees/s-spent"] };
		pi.events.emit(WORK_TREES_SWEPT, swept);

		await vi.waitFor(() => {
			const claims: TreeClaims = { paths: [] };
			pi.events.emit(WORK_TREE_CLAIMS, claims);
			expect(claims.paths, "what the quest lists after the sweep").toEqual([
				"/src/repo/.worktrees/working",
			]);
		}, FORGETS_WITHIN);
	});

	it("keeps a tree whose path only begins as a taken one's does", async () => {
		const root = questsRootHolding(
			"/src/world/trees/s-spent-too",
			"/src/world/trees/s-spent",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees = { paths: ["/src/world/trees/s-spent"] };
		pi.events.emit(WORK_TREES_SWEPT, swept);

		const listed = await listedOnceGone(pi, "/src/world/trees/s-spent");
		expect(listed).toEqual(["/src/world/trees/s-spent-too"]);
	});

	/**
	 * Whether a quest still names `open-change` as its branch once a sweep
	 * took the tree on it, saying it deleted `gone`, or saying nothing of
	 * branches when `gone` is undefined.
	 */
	async function aliasKeptWhenGone(
		gone: string[] | undefined,
	): Promise<boolean> {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const id = "QEST-20260731-AAAAAA";
		mkdirSync(join(root, id));
		const readme = join(root, id, "README.md");
		writeFileSync(
			readme,
			`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\n` +
				"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
				"aliases:\n  - type: git-branch\n    value: open-change\n" +
				"trees:\n  - path: /src/repo/.worktrees/spent\n" +
				"    branch: open-change\n    providerId: git-worktree\n" +
				"    repoRoot: /src/repo\n    origin: scaffolded\n" +
				"  - path: /src/repo/.worktrees/working\n    providerId: git-worktree\n" +
				"    repoRoot: /src/repo\n    origin: scaffolded\n" +
				"---\n\n# Holding trees\n\n## Summary\n\nA quest with trees.\n",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees =
			gone === undefined
				? { paths: ["/src/repo/.worktrees/spent"] }
				: { paths: ["/src/repo/.worktrees/spent"], branchesGone: gone };
		pi.events.emit(WORK_TREES_SWEPT, swept);

		await listedOnceGone(pi, "/src/repo/.worktrees/spent");
		return readFileSync(readme, "utf8").includes("value: open-change");
	}

	it("keeps the alias of a swept tree's branch that still stands, so a change on it finds its quest", async () => {
		expect(await aliasKeptWhenGone([]), "the branch's alias").toBe(true);
	});

	it("drops the alias of a swept tree's branch when the sweep says nothing of branches, as an older sweep does", async () => {
		const kept = await aliasKeptWhenGone(undefined);
		expect(kept, "the branch's alias").toBe(false);
	});

	it("drops the alias of a swept tree's branch the sweep deleted", async () => {
		const kept = await aliasKeptWhenGone(["open-change"]);
		expect(kept, "the branch's alias").toBe(false);
	});

	it("drops an alias an earlier take left once a later run deletes its branch, keeping a listed tree's", async () => {
		const root = mkdtempSync(join(tmpdir(), "claims-quests-"));
		const id = "QEST-20260731-AAAAAA";
		mkdirSync(join(root, id));
		const readme = join(root, id, "README.md");
		writeFileSync(
			readme,
			`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\n` +
				"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
				"aliases:\n  - type: git-branch\n    value: taken-earlier\n" +
				"  - type: git-branch\n    value: still-listed\n" +
				"trees:\n  - path: /src/repo/.worktrees/working\n" +
				"    branch: still-listed\n    providerId: git-worktree\n" +
				"    repoRoot: /src/repo\n    origin: scaffolded\n" +
				"---\n\n# Holding trees\n\n## Summary\n\nA quest with trees.\n",
		);
		await forgetTrees(root, [], ["taken-earlier", "still-listed"], []);

		const after = readFileSync(readme, "utf8");
		expect(
			after.includes("value: taken-earlier"),
			"the alias of a deleted branch no listed tree is on",
		).toBe(false);
		expect(
			after.includes("value: still-listed"),
			"the alias of a branch a listed tree is on",
		).toBe(true);
	});

	it("leaves a quest's trees alone when the sweep took others", async () => {
		const root = questsRootHolding(
			"/src/repo/.worktrees/mine",
			"/src/repo/.worktrees/spent",
		);
		const pi = bus();
		answerTreeClaims(pi as never, root);
		forgetSweptTrees(pi as never, root);

		const swept: SweptTrees = {
			paths: ["/src/repo/.worktrees/nobodys", "/src/repo/.worktrees/spent"],
		};
		pi.events.emit(WORK_TREES_SWEPT, swept);

		// Read once the tree it did take is gone, so the forgetting has run.
		const listed = await listedOnceGone(pi, "/src/repo/.worktrees/spent");
		expect(listed, "what the quest lists after the sweep").toEqual([
			"/src/repo/.worktrees/mine",
		]);
	});

	it("keeps listing a tree cut again at the path the sweep took", async () => {
		const recut = mkdtempSync(join(tmpdir(), "claims-recut-"));
		try {
			const root = questsRootHolding(recut, "/src/repo/.worktrees/spent");
			const pi = bus();
			answerTreeClaims(pi as never, root);
			forgetSweptTrees(pi as never, root);

			const swept: SweptTrees = {
				paths: [recut, "/src/repo/.worktrees/spent"],
			};
			pi.events.emit(WORK_TREES_SWEPT, swept);

			const listed = await listedOnceGone(pi, "/src/repo/.worktrees/spent");
			expect(listed, "a folder that is there again").toEqual([recut]);
		} finally {
			rmSync(recut, { recursive: true, force: true });
		}
	});

	// Root writes a folder whatever its mode, so the locked quest isn't.
	it.skipIf(process.getuid?.() === 0)(
		"forgets in every other quest when one quest's write fails, and throws nothing",
		async () => {
			const root = questsRootHolding("/src/repo/.worktrees/spent");
			const locked = questListing(
				root,
				"QEST-20260731-BBBBBB",
				"active",
				"/src/repo/.worktrees/spent",
			);
			const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
			const lockedDir = join(locked, "..");
			chmodSync(lockedDir, 0o500);
			try {
				const pi = bus();
				answerTreeClaims(pi as never, root);
				forgetSweptTrees(pi as never, root);

				const swept: SweptTrees = { paths: ["/src/repo/.worktrees/spent"] };
				pi.events.emit(WORK_TREES_SWEPT, swept);

				await vi.waitFor(() => {
					const text = readFileSync(
						join(root, "QEST-20260731-AAAAAA", "README.md"),
						"utf8",
					);
					expect(text, "the quest it could write").not.toContain("spent");
					const lines = said.mock.calls.map(([line]) => String(line));
					expect(lines.join("")).toContain("QEST-20260731-BBBBBB");
				}, FORGETS_WITHIN);
			} finally {
				chmodSync(lockedDir, 0o700);
				said.mockRestore();
			}
		},
	);
});

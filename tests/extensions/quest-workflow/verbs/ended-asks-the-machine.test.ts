/**
 * What a quest asks of the machine before it tells a tree's provider
 * that the tree's work has ended: who else stands within the tree,
 * whoever's quest it is, since a provider that hears the word may put
 * the tree's work aside and take the folder from under them. Where
 * something does, or the machine can't say, the word is withheld and a
 * release that then fails says why; where a live session does, the
 * tree is kept for it, as for the quest's own; and since the asking
 * takes a while, the quest's own record and the stop are read again
 * once it has answered.
 */

import { execFileSync } from "node:child_process";
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	forgetRecord,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	elseStoodIn,
	type MachineReads,
	machineHere,
} from "../../../../extensions/quest-workflow/verbs/tree-stood-in.ts";
import {
	listsFirstProcess,
	seesEveryProcess,
} from "../../../../lib/core/work/busy-among.ts";
import { sessionRegistryDir } from "../../../../lib/internal/quest/sessions/loaded.ts";
import { currentProcessIdentity } from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import { openRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { fakeCtx, refused, succeeded } from "../_helpers.ts";
import {
	fixture,
	machine,
	questWithTrees,
	type Releasing,
	running,
	sessionState,
} from "../support/sealed-trees.ts";

/**
 * What the machine may say of a tree where no live session stands in
 * it, which a failed release then says of it.
 */
const SAID = [
	[
		"a process on this machine works in it",
		"this machine says something else stands within it, whoever's quest it is: process 4242 (bash), which works in it. Once what runs there has ended, releasing the tree again asks afresh",
	],
	[
		"this machine can't say who else stands within it",
		"this machine couldn't say who else stands within it: this machine's processes couldn't be read whole",
	],
] as const;

/** What the machine says of a tree a live session of another quest stands in. */
const LIVES = {
	why: "this machine says something else stands within it, whoever's quest it is: session sess-cell, on the mesh now with its folder in it. Once what runs there has ended, releasing the tree again asks afresh",
	live: true,
};

/** Whether this runner's process sees the machine's processes whole. */
const SEES = (await seesEveryProcess()) && (await listsFirstProcess());

/** A provider that refuses a tree, as one does that finds work in it. */
const refusing: Releasing = () => {
	throw new Error("It holds work.");
};

/** How a failed release says why its provider wasn't told. */
const untold = (why: string) =>
	`It holds work. Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: ${why}.`;

describe("a tree's provider as the quest is sealed, by what the machine says of the tree", () => {
	it.each(SAID)(
		"is not told the tree has ended where %s, and the sealing says so where the release then fails",
		async (_, why) => {
			const { asked, path, seal } = await questWithTrees(refusing);
			machine.stands = () => why;

			const sealed = succeeded(await seal("conclude"));

			expect(asked.map((input) => [input.ended, input.say])).toEqual([
				[undefined, undefined],
			]);
			expect(sealed.details).toMatchObject({
				blockedTrees: [{ path, reason: untold(why) }],
			});
		},
	);

	it("is asked to release such a tree all the same, and a tree that holds nothing goes", async () => {
		const { path, seal } = await questWithTrees();
		machine.stands = () => SAID[0][1];

		const sealed = succeeded(await seal("conclude"));

		expect(sealed.details).toMatchObject({
			prunedTrees: [path],
			blockedTrees: [],
		});
	});

	it("keeps a tree a live session of another quest stands in, asking its provider nothing, and says who", async () => {
		const { asked, path, seal } = await questWithTrees();
		machine.stands = () => LIVES;

		const sealed = succeeded(await seal("conclude"));

		expect(asked, "the releases asked of the provider").toEqual([]);
		expect(sealed.details).toMatchObject({
			prunedTrees: [],
			blockedTrees: [{ path, reason: LIVES.why }],
		});
	});

	it("asks the machine of each tree as its turn comes, after the tree before it went", async () => {
		const order: string[] = [];
		const { seal } = await questWithTrees(
			(input) => order.push(`released ${input.path}`),
			["first", "second"],
		);
		machine.stands = (path) => {
			order.push(`asked of ${path}`);
			return undefined;
		};
		const [first, second] = ["first", "second"].map((name) =>
			join(fixture.root, name),
		);

		succeeded(await seal("conclude"));

		expect(order).toEqual([
			`asked of ${first}`,
			`released ${first}`,
			`asked of ${second}`,
			`released ${second}`,
		]);
	});

	it("tells the provider of the tree nothing stands in, and not of the one something does", async () => {
		const { asked, seal } = await questWithTrees(undefined, [
			"first",
			"second",
		]);
		const [first, second] = ["first", "second"].map((name) =>
			join(fixture.root, name),
		);
		machine.stands = (path) => (path === second ? SAID[0][1] : undefined);

		succeeded(await seal("retire"));

		expect(asked.map((input) => [input.path, input.ended])).toEqual([
			[first, true],
			[second, undefined],
		]);
	});

	it("leaves a tree a session that left the quest came to stand in while the machine was asked, and asks its provider nothing", async () => {
		const { asked, path, act, seal, attach } = await questWithTrees();
		await attach("sess-late");
		succeeded(await act({ action: "session-detach", sessionId: "sess-late" }));
		// As another process's start of it would show; this one's quest
		// actions wait their turn behind the sealing.
		machine.stands = () => {
			running.add("sess-late");
			return undefined;
		};

		const sealed = succeeded(await seal("conclude"));

		expect(asked, "the releases asked of the provider").toEqual([]);
		expect(sealed.details).toMatchObject({
			prunedTrees: [],
			blockedTrees: [{ path, reason: expect.stringContaining("sess-late") }],
		});
	});

	it("asks no provider anything where the sealing was stopped while the machine was asked", async () => {
		const stop = new AbortController();
		const { asked, seal } = await questWithTrees();
		machine.stands = () => {
			stop.abort();
			return undefined;
		};

		const stopped = refused(await seal("conclude", stop.signal));

		expect(stopped.guidance).toContain("Stopped while pruning trees");
		expect(asked, "the releases asked of the provider").toEqual([]);
	});

	it("tells no provider a tree has ended that another live quest took up while the machine was asked", async () => {
		const { asked, path, seal } = await questWithTrees(refusing);
		// Adopting asks for a git tree.
		execFileSync("git", ["init", "--quiet", path]);
		const other = sessionState();
		const elsewhere = fakeCtx(fixture.root, "sess-other");
		const does = (params: Parameters<typeof handle>[3]) =>
			handle(other, fakePi(), elsewhere, params);
		succeeded(await does({ action: "create", title: "Another on the Tree" }));
		const readme = join(other.questDir ?? "", "README.md");
		const before = readFileSync(readme, "utf8");
		succeeded(await does({ action: "tree-adopt", cwd: path, force: true }));
		const adopted = readFileSync(readme, "utf8");
		writeFileSync(readme, before);
		// As another process's adopting would write it; this one's quest
		// actions wait their turn behind the sealing.
		machine.stands = () => {
			writeFileSync(readme, adopted);
			return undefined;
		};

		const sealed = succeeded(await seal("conclude"));

		expect(asked.map((input) => input.ended)).toEqual([undefined]);
		expect(sealed.details).toMatchObject({
			blockedTrees: [
				{
					path,
					reason: untold(
						`another live quest, ${other.questId}, tracks the tree`,
					),
				},
			],
		});
	});
});

describe("a sealed quest's tree given back with `tree-release`, by what the machine says of it", () => {
	/** A sealed quest whose one tree its sealing left standing, for a session attached within it since detached. */
	async function sealedWithATreeLeft(releasing?: Releasing) {
		const made = await questWithTrees(releasing);
		await made.attach("sess-inside");
		succeeded(await made.seal("conclude"));
		succeeded(
			await made.act({ action: "session-detach", sessionId: "sess-inside" }),
		);
		return made;
	}

	it.each(SAID)(
		"is not said to have ended where %s, and the refusal says so where its provider then refuses",
		async (_, why) => {
			const { asked, path, act } = await sealedWithATreeLeft(refusing);
			machine.stands = () => why;

			const blocked = refused(await act({ action: "tree-release", cwd: path }));

			expect(asked.map((input) => [input.ended, input.say])).toEqual([
				[undefined, undefined],
			]);
			expect(blocked.guidance).toContain(
				`Its provider wasn't told that the tree's work has ended, so it kept nothing of it aside: ${why}.`,
			);
		},
	);

	it("is kept where a live session of another quest stands in it, its provider asked nothing, until it is forced", async () => {
		const { asked, path, act } = await sealedWithATreeLeft();
		machine.stands = () => LIVES;

		const kept = refused(await act({ action: "tree-release", cwd: path }));

		expect(kept.guidance).toContain(
			`is kept: ${LIVES.why}. Passing force:true, after confirming with the person, takes it from under what runs there and discards what it holds.`,
		);
		expect(asked, "the releases asked of the provider").toEqual([]);

		succeeded(await act({ action: "tree-release", cwd: path, force: true }));

		expect(asked.map((input) => [input.force, input.ended])).toEqual([
			[true, undefined],
		]);
	});

	it("asks its provider nothing where the release was stopped while the machine was asked, and leaves no failed release on record", async () => {
		const stop = new AbortController();
		const { state, asked, path, act } = await sealedWithATreeLeft();
		const readme = join(state.questDir ?? "", "README.md");
		const before = readFileSync(readme, "utf8");
		machine.stands = () => {
			stop.abort();
			return undefined;
		};

		const stopped = refused(
			await act({ action: "tree-release", cwd: path }, stop.signal),
		);

		expect(stopped.guidance).toContain(
			"was stopped while this machine was asked who else stands within it, so its provider was asked nothing",
		);
		expect(asked, "the releases asked of the provider").toEqual([]);
		expect(readFileSync(readme, "utf8"), "the quest's record").toBe(before);
	});

	it("is dropped from the quest where its folder has gone, whatever the machine says stands in it", async () => {
		const { path, act } = await sealedWithATreeLeft();
		rmSync(path, { recursive: true });
		machine.stands = () => LIVES;

		succeeded(await act({ action: "tree-release", cwd: path }));
	});

	it("asks the machine as the quest that asks, whose own sessions it holds to no day", async () => {
		const { state, path, act } = await sealedWithATreeLeft();
		const askedAs: unknown[] = [];
		machine.stands = (tree, own) => {
			askedAs.push([tree, own]);
			return undefined;
		};

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(askedAs).toEqual([[path, state.questId]]);
	});

	it("asks the machine nothing of a live quest's tree, whose provider is told nothing either way", async () => {
		const { path, act } = await questWithTrees();
		const askedOf: string[] = [];
		machine.stands = (tree) => {
			askedOf.push(tree);
			return SAID[0][1];
		};

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(askedOf, "the trees the machine was asked of").toEqual([]);
	});

	it("is not said to have ended where its quest was reopened while the machine was asked", async () => {
		const { state, asked, path, act } = await sealedWithATreeLeft();
		const readme = join(state.questDir ?? "", "README.md");
		// What the quest's README said as the machine was asked, each time:
		// a guard thrown in there would read as the machine failing.
		const read: string[] = [];
		machine.stands = () => {
			const sealed = readFileSync(readme, "utf8");
			read.push(sealed);
			writeFileSync(
				readme,
				sealed.replace("status: concluded", "status: active"),
			);
			return undefined;
		};

		succeeded(await act({ action: "tree-release", cwd: path }));

		expect(read, "the README as the machine was asked").toEqual([
			expect.stringContaining("status: concluded"),
		]);
		expect(readFileSync(readme, "utf8")).toContain("status: active");
		expect(asked.map((input) => [input.ended, input.say])).toEqual([
			[undefined, undefined],
		]);
	});

	it("is kept, its provider asked nothing, where a session that left its quest came to stand in it while the machine was asked", async () => {
		const { asked, path, act } = await sealedWithATreeLeft();
		machine.stands = () => {
			running.add("sess-inside");
			return undefined;
		};

		const kept = refused(await act({ action: "tree-release", cwd: path }));

		expect(kept.guidance).toContain("sess-inside");
		expect(asked, "the releases asked of the provider").toEqual([]);
	});
});

describe("a quest whose state names no way to ask, so the machine itself is asked", () => {
	/** A quest with a tree whose provider refuses it, asking the machine itself. */
	async function unstubbed(releasing: Releasing = refusing) {
		const made = await questWithTrees(releasing);
		Object.assign(made.state, { standsWithin: undefined });
		return made;
	}

	afterEach(() => {
		forgetRecord("sess-cell");
	});

	it("keeps a tree a live session of another quest stands in, asking its provider nothing, and names that session", async () => {
		const { asked, path, seal } = await unstubbed();
		const here = currentProcessIdentity();
		if (!here) throw new Error("This process can't be named.");
		// A cell sprouted into the tree, as the machine's own records hold it.
		saveRecord(
			openRecord({
				sessionId: "sess-cell",
				instanceId: "sess-cell",
				cwd: join(path, "src"),
				questId: "QEST-20261212-CELLS0",
				process: here,
				now: new Date(),
			}),
		);

		const sealed = succeeded(await seal("conclude"));

		expect(asked, "the releases asked of the provider").toEqual([]);
		expect(sealed.details).toMatchObject({
			prunedTrees: [],
			blockedTrees: [
				{
					path,
					reason:
						"this machine says something else stands within it, whoever's quest it is: session sess-cell, whose folder lies in it (a pi here runs this session and writes its log by name). Once what runs there has ended, releasing the tree again asks afresh",
				},
			],
		});
	});

	it("holds a session of the sealing quest that was lost within the day to no day, as its own record judged it", async () => {
		const { state, path, seal } = await unstubbed();
		const here = currentProcessIdentity();
		if (!here) throw new Error("This process can't be named.");
		saveRecord({
			...openRecord({
				sessionId: "sess-cell",
				instanceId: "sess-cell",
				cwd: path,
				questId: state.questId ?? "",
				process: { ...here, pid: 1, startToken: "long-gone" },
				now: new Date(Date.now() - 7_200_000),
			}),
			closedAt: new Date(Date.now() - 3_600_000).toISOString(),
			endReason: "died",
		});

		const sealed = succeeded(await seal("conclude"));

		// What the machine then says differs by where the suite runs; it
		// never names the quest's own lost session.
		expect(JSON.stringify(sealed.details)).not.toContain("sess-cell");
	});

	/**
	 * This machine as it stands, its records, rosters and mesh read for
	 * real, with only the kernel's links made up: its own namespace, a
	 * first process and this one, working where it does. So the cases
	 * run wherever the suite does, a room's pid namespace included.
	 */
	function withLinksMadeUp(): MachineReads {
		const { openFiles: _, ...here } = machineHere();
		const links: Record<string, string> = {
			"/proc/self/ns/pid": "pid:[4026531836]",
			"/proc/1/cwd": "/",
			[`/proc/${process.pid}/cwd`]: process.cwd(),
		};
		return {
			...here,
			readdir: async (path) => {
				if (path === "/proc") return ["1", String(process.pid), "self"];
				return path.startsWith("/proc/") ? [] : readdir(path);
			},
			readlink: async (path) => {
				const to = links[path];
				if (to === undefined) {
					throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
				}
				return to;
			},
		};
	}

	it("says nobody stands in a tree nothing does, through the machine's own records, rosters and mesh", async () => {
		const { path } = await unstubbed();

		expect(await elseStoodIn(path, withLinksMadeUp())).toBeUndefined();
	});

	it("names a live session whose record a second realm keeps", async () => {
		const { path } = await unstubbed();
		const here = currentProcessIdentity();
		if (!here) throw new Error("This process can't be named.");
		const home = dirname(dirname(sessionRegistryDir()));
		const realm = join(home, "realms", "osprey", "quest-workflow", "sessions");
		mkdirSync(realm, { recursive: true });
		writeFileSync(
			join(realm, "sess-far.json"),
			JSON.stringify(
				openRecord({
					sessionId: "sess-far",
					instanceId: "sess-far",
					cwd: path,
					process: here,
					now: new Date(),
				}),
			),
		);
		let said: Awaited<ReturnType<typeof elseStoodIn>>;
		try {
			said = await elseStoodIn(path, withLinksMadeUp());
		} finally {
			rmSync(join(home, "realms"), { recursive: true, force: true });
		}

		expect(said).toMatchObject({
			why: expect.stringContaining("session sess-far, whose folder lies in it"),
			live: true,
		});
	});

	it.runIf(SEES)(
		"tells the provider a tree has ended that nothing on the machine stands in",
		async () => {
			const { asked, path, seal } = await unstubbed(() => undefined);

			succeeded(await seal("conclude"));

			expect(asked.map((input) => [input.path, input.ended])).toEqual([
				[path, true],
			]);
		},
	);

	it.runIf(SEES)(
		"tells no provider a tree has ended while this very process holds a file of it open, and names this process",
		async () => {
			const { path, seal } = await unstubbed();
			const held = join(path, "held-open");
			writeFileSync(held, "");
			const open = openSync(held, "r");
			let sealed: ReturnType<typeof succeeded>;
			try {
				sealed = succeeded(await seal("conclude"));
			} finally {
				closeSync(open);
			}

			expect(sealed.details).toMatchObject({
				blockedTrees: [
					{
						path,
						reason: expect.stringMatching(
							new RegExp(
								`process ${process.pid}\\b.*, which holds a file of it open`,
							),
						),
					},
				],
			});
		},
	);

	// A room's pi and a fenced command count their processes in a
	// namespace of their own, from which the machine's can't be read.
	it.runIf(!SEES && existsSync("/proc"))(
		"tells no provider a tree has ended from a pid namespace of its own, and says the processes couldn't be read",
		async () => {
			const { asked, path, seal } = await unstubbed();

			const sealed = succeeded(await seal("conclude"));

			expect(asked.map((input) => input.ended)).toEqual([undefined]);
			expect(sealed.details).toMatchObject({
				blockedTrees: [
					{
						path,
						reason: untold(
							"this machine couldn't say who else stands within it: this machine's processes can't be read from here, a pid namespace of its own, as a room's pi and a fenced command are",
						),
					},
				],
			});
		},
	);
});

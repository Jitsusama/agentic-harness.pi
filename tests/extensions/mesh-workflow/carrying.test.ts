/**
 * Carrying a session's work when the person steers it to: its trees, as
 * the work broker's records hold them for it, and its file, into its
 * quest's handover, through real git.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type CarriedContext,
	carryThisSession,
	lookUnderHold,
	untakenBy,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	handoverOf,
	readHandover,
} from "../../../lib/internal/carry/handover.ts";
import {
	carryUnderWay,
	closeLanded,
} from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	recordedTrees,
	treeRecordDir,
} from "../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";

const made: string[] = [];
afterEach(() => {
	vi.restoreAllMocks();
	// A carried hold stays until its session's close lands, so each test's
	// lets go here rather than lingering in this process for its quarter
	// hour (PV3TE0's round 10, F2).
	for (const id of [
		"s-carry",
		"s-closing",
		"s-cut",
		"s-judged",
		"s-pinned",
		"s-unlisted",
		"s-unseen",
		"s-stale",
		"s-whole",
	])
		closeLanded(id);
	vi.unstubAllEnvs();
	removeAll(made);
});

const QUEST = "QEST-20261107-CARRY2";

/** A session as carrying reads it, idle once `busyFor` looks have passed. */
function session(
	id: string,
	cwd: string,
	file: string,
	busyFor = 0,
): CarriedContext {
	let looks = 0;
	return {
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => file,
			getSessionName: () => "Carry me",
			getCwd: () => cwd,
		} as unknown as CarriedContext["sessionManager"],
		isIdle: () => looks++ >= busyFor,
		hasUI: false,
		ui: {} as CarriedContext["ui"],
	};
}

/** The quest workflow's record of `id` working on `quest`. */
function loaded(id: string, quest: string): void {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		join(sessionRegistryDir(), `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/home/joel",
			quest,
			openedAt: "2026-11-07T20:00:00.000Z",
		}),
	);
}

/** The timings log's lines of `subject`, across every day's file. */
function timingsOf(subject: string): Record<string, unknown>[] {
	const logs = join(process.env.XDG_STATE_HOME ?? "", "mycelium", "timings");
	if (!existsSync(logs)) return [];
	return readdirSync(logs)
		.flatMap((day) => readFileSync(join(logs, day), "utf8").split("\n"))
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as Record<string, unknown>)
		.filter((line) => line.subject === subject);
}

/** The version a stale install left; its `current` names a newer one. */
const LEFT = "03c16f4cfe6b0b8ed5afba531da67409c1d6729c";

/**
 * An install that left the version it answers a day ago, as core.nix's
 * pi-packages leaves one: an empty marker in `retired/`, named for that
 * version and dated to the move. The `current` link keeps the time it
 * was made, now, so only the marker says the version was left.
 */
function leftInstall(): string {
	const install = folder(made, "install");
	const latest = "9255f6d13012e75c85e1b7e9dab118755c1d7f94";
	const running = join(install, "versions", LEFT);
	mkdirSync(running, { recursive: true });
	mkdirSync(join(install, "versions", latest), { recursive: true });
	symlinkSync(join("versions", latest), join(install, "current"));
	mkdirSync(join(install, "retired"));
	const marker = join(install, "retired", LEFT);
	writeFileSync(marker, "");
	const left = (Date.now() - 86_400_000) / 1000;
	utimesSync(marker, left, left);
	return running;
}

describe("carrying a steered session's work", () => {
	it("puts the trees it holds, its file, its fence and its quest's notes in its quest's handover, once its run ends", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "app"),
		);
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "app-carry", shareable: false },
			path: tree,
			providerId: "git",
			sessions: ["s-carry"],
		});
		loaded("s-carry", QUEST);
		const file = join(folder(made, "sessions"), "2026-11-07_s-carry.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-carry"}\n');

		const done = await carryThisSession(
			session("s-carry", tree, file, 2),
			"penelope",
			{
				home,
				env: { PI_SANDBOX: "fence" },
				notes: async (quest) => [
					{ text: `what ${quest} learned`, tags: ["move"] },
				],
			},
		);

		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(done).toBe(join(into, "s-carry.done.json"));
		expect(readHandover(done)).toMatchObject({
			session: "s-carry",
			quest: QUEST,
			cwd: "~/src/app",
			title: "Carry me",
			sessionFile: "2026-11-07_s-carry.jsonl",
			trees: [{ path: "~/src/app", branch: "main" }],
			fence: "fence",
			notes: [{ text: `what ${QUEST} learned`, tags: ["move"] }],
		});
		expect(
			timingsOf("s-carry"),
			"its handover is timed to pair with its arrival",
		).toMatchObject([
			{
				act: "handover",
				subject: "s-carry",
				from: thisMachine(),
				to: "penelope",
				steps: [{ step: "session" }, { step: "tree" }, { step: "done" }],
			},
		]);
	});

	it("says in its done file no time before the one the carry was handed", async () => {
		const home = folder(made, "home");
		loaded("s-stamped", QUEST);
		const file = join(folder(made, "sessions"), "2026-11-07_s-stamped.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-stamped"}\n');

		const done = await carryThisSession(
			session("s-stamped", home, file),
			"penelope",
			{ home, notBefore: new Date("2286-11-20T17:46:39.999Z") },
		);

		expect(JSON.parse(readFileSync(done, "utf8")).at).toBe(
			"2286-11-20T17:46:39.999Z",
		);
	});

	it("times a carry that fails gathering its notes, saying it failed there", async () => {
		const home = folder(made, "home");
		loaded("s-gather", QUEST);
		const file = join(folder(made, "sessions"), "2026-11-07_s-gather.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-gather"}\n');

		const carried = carryThisSession(
			session("s-gather", home, file),
			"penelope",
			{
				home,
				notes: async () => {
					throw new Error("memory is locked");
				},
			},
		);

		await expect(carried).rejects.toThrow("memory is locked");
		expect(
			timingsOf("s-gather"),
			"a failed gathering is timed as its own step",
		).toMatchObject([
			{
				act: "handover",
				subject: "s-gather",
				to: "penelope",
				failed: "gather",
				steps: [{ step: "gather" }],
			},
		]);
	});

	// PV3TE0's round 7 (F6): a carry that carried let go before its
	// session's close landed, so a second Carry wrote a second handover
	// of work already gone.
	it("turns a second carry away once the first has carried, while its session closes", async () => {
		const home = folder(made, "home");
		loaded("s-closing", QUEST);
		const file = join(folder(made, "sessions"), "2026-11-07_s-closing.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-closing"}\n');
		const carry = () =>
			carryThisSession(session("s-closing", home, file), "penelope", {
				home,
			});

		await carry();

		await expect(carry()).rejects.toThrow(
			"a carry to penelope is already under way.",
		);
	});

	// PV3TE0's round 8 (F11): a stale screen that threw as it named the
	// trees that stayed reported a carry that went as refused.
	it("answers a carry that went, though its screen throws once its done file is written", async () => {
		const home = folder(made, "home");
		// A tree on no branch is skipped, so it stays and is named on
		// screen, which throws.
		const detached = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "detached"),
		);
		await exec("git", ["-C", detached, "checkout", "-q", "--detach"]);
		let asked = 0;
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "detached-carry", shareable: false },
			path: detached,
			providerId: "git",
			sessions: ["s-stale"],
		});
		loaded("s-stale", QUEST);
		const stale: CarriedContext = {
			...session("s-stale", home, join(home, "none.jsonl")),
			get hasUI(): boolean {
				asked++;
				throw new Error("the context is stale");
			},
		};

		const done = await carryThisSession(stale, "penelope", { home });

		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(done).toBe(join(into, "s-stale.done.json"));
		expect(asked, "it reached the stale screen").toBeGreaterThan(0);
	});

	// 1OGSE7's round 000052: a refused tree still wrote the done file,
	// so the node closed the session and the tree's work lost it.
	it("refuses the whole carry when a tree can't go, writing no done file and keeping nothing in the handover", async () => {
		const home = folder(made, "home");
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "app"),
		);
		writeFileSync(join(tree, "draft.txt"), "unsaved\n");
		const plain = folder(made, "plain");
		const records = createTreeMemory(treeRecordDir());
		for (const [key, path] of [
			["app-whole", tree],
			["plain-whole", plain],
		] as const) {
			records.remember({
				identity: { key, shareable: false },
				path,
				providerId: "git",
				sessions: ["s-whole"],
			});
		}
		loaded("s-whole", QUEST);
		const file = join(folder(made, "sessions"), "2026-11-23_s-whole.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-whole"}\n');
		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		// Whether or not an earlier test made the handover.
		const inHandover = () => (existsSync(into) ? readdirSync(into).sort() : []);
		const before = inHandover();

		await expect(
			carryThisSession(session("s-whole", tree, file), "penelope", { home }),
		).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${plain}: git couldn't`,
		);

		expect(inHandover()).toEqual(before);
		expect(
			existsSync(join(into, "s-whole.done.json")),
			"no done file is written for a refused carry",
		).toBe(false);
		expect(carryUnderWay("s-whole")).toBeUndefined();
	});

	/** What a carry says of the snapshot at `pinned` that it left here. */
	const STAYS = (pinned: string) =>
		`but these trees stay here:\n${pinned}: The work tool pinned it as a snapshot and the checkout it was cut from is gone, so git reads no tree in it and there is nothing of it to carry: one is cut again there when it is wanted.`;

	/**
	 * The session `id` holding a clone under `home` and a snapshot whose
	 * checkout is gone, which git reads no tree in, as its records say.
	 */
	async function holdingSnapshot(id: string, home: string) {
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "src", "app"),
		);
		const pinned = folder(made, "pinned");
		writeFileSync(
			join(pinned, ".git"),
			`gitdir: ${join(home, "gone", ".git", "worktrees", "pinned")}\n`,
		);
		const records = createTreeMemory(treeRecordDir());
		records.remember({
			identity: { key: `app-${id}`, shareable: false },
			path: tree,
			providerId: "git",
			sessions: [id],
		});
		records.remember({
			identity: {
				key: `snapshot-${id}-0123456789abcdef0123456789abcdef01234567`,
				shareable: true,
			},
			path: pinned,
			providerId: "git",
			sessions: [id],
		});
		loaded(id, QUEST);
		const file = join(folder(made, "sessions"), `2026-12-08_${id}.jsonl`);
		writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
		return { tree, pinned, file };
	}

	// Nothing of a snapshot git reads no tree in could go, so it keeps no
	// session here: it stays, and the session goes with its other trees.
	it("carries with a snapshot it holds that git reads no tree in left here, and says so on its screen", async () => {
		const home = folder(made, "home");
		// The process's listing, as a hosted pi's presence keeps one: of a
		// folder that stands, since one that doesn't keeps none.
		mkdirSync(treeRecordDir(), { recursive: true });
		recordedTrees(treeRecordDir());
		const { tree, pinned, file } = await holdingSnapshot("s-pinned", home);
		const notified: string[] = [];
		const unseen = vi
			.spyOn(process.stderr, "write")
			.mockImplementation(() => true);

		const done = await carryThisSession(
			{
				...session("s-pinned", tree, file),
				hasUI: true,
				ui: {
					notify: (text: string) => notified.push(text),
				} as unknown as CarriedContext["ui"],
			},
			"penelope",
			{ home },
		);

		expect(
			readHandover(done)?.trees.map((one) => one.path),
			"its done file names the tree that went, and not the snapshot",
		).toEqual(["~/src/app"]);
		expect(notified).toEqual([`Carried to penelope, ${STAYS(pinned)}`]);
		expect(
			unseen.mock.calls.filter(([text]) => String(text).includes("stay here")),
			"said once, on its screen alone",
		).toEqual([]);
	});

	// A hosted conversation may have no screen, and its session ends
	// with the carry: what stayed is said where it outlasts both.
	it("says a snapshot it left here on standard error, with no screen to say it on", async () => {
		const home = folder(made, "home");
		mkdirSync(treeRecordDir(), { recursive: true });
		recordedTrees(treeRecordDir());
		const { tree, pinned, file } = await holdingSnapshot("s-unseen", home);
		const said = vi
			.spyOn(process.stderr, "write")
			.mockImplementation(() => true);

		await carryThisSession(session("s-unseen", tree, file), "penelope", {
			home,
		});

		expect(
			said.mock.calls
				.map(([text]) => String(text))
				.filter((text) => text.includes("stay here")),
		).toEqual([`carry: s-unseen: Carried to penelope, ${STAYS(pinned)}\n`]);
	});

	// A carry never waits on a first reading of the records, so with no
	// listing kept it knows no snapshot, and refuses as it did before.
	it("stays, refused for its snapshot, where its process keeps no listing of the records", async () => {
		const home = folder(made, "home");
		// A state folder of its own, which no test before it listed.
		vi.stubEnv("XDG_STATE_HOME", folder(made, "unlisted"));
		const { tree, file } = await holdingSnapshot("s-unlisted", home);

		await expect(
			carryThisSession(session("s-unlisted", tree, file), "penelope", {
				home,
			}),
		).rejects.toThrow("git couldn't read it as a tree.");
	});

	it("refuses with no quest loaded, having no handover to carry into", async () => {
		const home = folder(made, "home");

		await expect(
			carryThisSession(
				session("s-questless", home, join(home, "none.jsonl")),
				"penelope",
				{
					home,
				},
			),
		).rejects.toThrow("no quest is loaded");
	});

	it("refuses at once, saying why, while it runs code its install left long ago", async () => {
		const home = folder(made, "home");
		const running = leftInstall();

		// A run that never ends, so only a refusal before winding down
		// answers within the test.
		await expect(
			carryThisSession(
				session("s-behind", home, "", Number.POSITIVE_INFINITY),
				"penelope",
				{ home, root: running, windDownMs: 50 },
			),
		).rejects.toThrow("it runs harness 03c16f4cfe6b, which its install left");
		expect(carryUnderWay("s-behind")).toBeUndefined();
	});

	it.each([
		["nobody judged it", {}],
		["its caller judged its code", { judged: true }],
	])(
		"refuses a carry to a room of a tree no room takes, before its run is waited on, where %s",
		async (_, judging) => {
			const room = "v2s-gcp-provider-lane-1";
			const home = folder(made, "home");
			const tree = join(home, "src", "app");
			mkdirSync(tree, { recursive: true });
			createTreeMemory(treeRecordDir()).remember({
				identity: { key: "app-room", shareable: false },
				path: tree,
				providerId: "git",
				sessions: ["s-room"],
			});
			loaded("s-room", QUEST);
			let looks = 0;
			const running: CarriedContext = {
				...session("s-room", tree, join(home, "none.jsonl")),
				isIdle: () => {
					looks++;
					return false;
				},
			};

			const carrying = carryThisSession(running, room, {
				home,
				windDownMs: 50,
				...judging,
			});
			expect(
				carryUnderWay("s-room"),
				"held while its trees are read, so a second carry finds this one",
			).toBe(room);

			await expect(carrying).rejects.toThrow(
				`it holds ~/src/app, which ${room} doesn't take.`,
			);

			expect(looks, "its run was never waited on").toBe(0);
			expect(
				carryUnderWay("s-room"),
				"no carry holds its doors",
			).toBeUndefined();
			const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
			expect(
				existsSync(join(into, "s-room.done.json")),
				"no done file says it left",
			).toBe(false);
		},
	);

	// A wait here would let a run start between a Carry and its hold.
	it("answers nothing at once, with no wait, of a machine that is no room", () => {
		const home = folder(made, "home");
		const tree = join(home, "src", "app");
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "app-desk", shareable: false },
			path: tree,
			providerId: "git",
			sessions: ["s-desk"],
		});

		expect(untakenBy("s-desk", "penelope", { home, trees: home })).toBe(
			undefined,
		);
	});

	it("says of a room the tree it holds that no room takes", async () => {
		const home = folder(made, "home");
		const tree = join(home, "src", "app");
		mkdirSync(tree, { recursive: true });
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "app-asked", shareable: false },
			path: tree,
			providerId: "git",
			sessions: ["s-asked"],
		});
		const room = "v2s-gcp-provider-lane-1";

		expect(
			await untakenBy("s-asked", room, { home, trees: join(home, "trees") }),
		).toBe(`it holds ~/src/app, which ${room} doesn't take`);
	});

	// The trees a carry takes are read once its run has wound down, after
	// the look above: one taken up in between would leave unjudged.
	it("refuses a carry to a room of a tree taken up while its run wound down, writing no done file", async () => {
		const room = "v2s-gcp-provider-lane-1";
		const home = folder(made, "home");
		const tree = join(home, "src", "late");
		mkdirSync(tree, { recursive: true });
		loaded("s-late", QUEST);
		let looks = 0;
		const running: CarriedContext = {
			...session("s-late", home, join(home, "none.jsonl")),
			// Its run takes the tree up as it ends.
			isIdle: () => {
				if (looks++ > 0) return true;
				createTreeMemory(treeRecordDir()).remember({
					identity: { key: "app-late", shareable: false },
					path: tree,
					providerId: "git",
					sessions: ["s-late"],
				});
				return false;
			},
		};

		await expect(
			carryThisSession(running, room, { home, trees: join(home, "trees") }),
		).rejects.toThrow(`it holds ~/src/late, which ${room} doesn't take.`);

		expect(looks, "its run was waited on first").toBeGreaterThan(1);
		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(
			existsSync(join(into, "s-late.done.json")),
			"no done file says it left",
		).toBe(false);
	});

	it("carries to a room a tree the broker cut, naming it as it lies under home", async () => {
		const room = "v2s-gcp-provider-lane-1";
		const home = folder(made, "home");
		const trees = join(home, "state", "trees");
		const tree = await cloneAt(await bareOrigin(made), join(trees, "w-cut"));
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "app-cut", shareable: false },
			path: tree,
			providerId: "git",
			sessions: ["s-cut"],
		});
		loaded("s-cut", QUEST);
		const file = join(folder(made, "sessions"), "2026-12-08_s-cut.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-cut"}\n');

		const done = await carryThisSession(session("s-cut", tree, file), room, {
			home,
			trees,
			notes: async () => [],
		});

		expect(readHandover(done)?.trees).toMatchObject([
			{ path: "~/state/trees/w-cut", branch: "main" },
		]);
	});

	// A person's Carry looks before it touches anything, and a Park or a
	// second Carry landing in that wait must find the carry under way.
	it("holds the session's doors while it looks at what a room takes, and lets them go after", async () => {
		const room = "v2s-gcp-provider-lane-1";
		const home = folder(made, "home");
		const tree = join(home, "src", "app");
		mkdirSync(tree, { recursive: true });
		createTreeMemory(treeRecordDir()).remember({
			identity: { key: "app-look", shareable: false },
			path: tree,
			providerId: "git",
			sessions: ["s-look"],
		});

		const looking = lookUnderHold("s-look", room, {
			home,
			trees: join(home, "trees"),
		});
		const during = carryUnderWay("s-look");
		const said = await looking;

		expect(during, "held while it looks").toBe(room);
		expect(said).toBe(`it holds ~/src/app, which ${room} doesn't take`);
		expect(carryUnderWay("s-look"), "let go once it has looked").toBe(
			undefined,
		);
	});

	it("takes no hold to look at a machine that is no room", () => {
		expect(lookUnderHold("s-look", "penelope")).toBe(undefined);
		expect(carryUnderWay("s-look")).toBe(undefined);
	});

	it("carries on where its caller judged its code before ending the run, though the bar has passed since", async () => {
		const home = folder(made, "home");
		const running = leftInstall();
		loaded("s-judged", QUEST);

		const done = await carryThisSession(
			session("s-judged", home, join(home, "none.jsonl")),
			"penelope",
			{ home, root: running, judged: true },
		);

		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(done).toBe(join(into, "s-judged.done.json"));
	});

	it("gives up when its run never winds down", async () => {
		const home = folder(made, "home");

		await expect(
			carryThisSession(
				session("s-busy", home, "", Number.POSITIVE_INFINITY),
				"penelope",
				{
					home,
					windDownMs: 50,
				},
			),
		).rejects.toThrow("didn't end");
	});
});

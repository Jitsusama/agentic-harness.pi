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
import { afterEach, describe, expect, it } from "vitest";
import {
	type CarriedContext,
	carryThisSession,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { installHost } from "../../../lib/core/session/index.ts";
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
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each test's
	// lets go here rather than lingering in this process for its quarter
	// hour (PV3TE0's round 10, F2).
	for (const id of [
		"s-carry",
		"s-closing",
		"s-hosted",
		"s-judged",
		"s-plain",
		"s-refused",
		"s-room",
		"s-stale",
		"s-whole",
	])
		closeLanded(id);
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

	it("keeps its own hold for a wake on a room, named to start this session, before its done file is written", async () => {
		const home = folder(made, "home");
		loaded("s-room", QUEST);
		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		const env = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" };
		const asked: unknown[] = [];

		const done = await carryThisSession(
			session("s-room", home, join(home, "none.jsonl")),
			"penelope",
			{
				home,
				env,
				judged: true,
				keepOwn: async (keeping) => {
					asked.push({
						...keeping,
						done: existsSync(join(into, "s-room.done.json")),
					});
					return "its hold here is marked parked";
				},
			},
		);

		expect(asked).toEqual([
			{ env, cwd: home, command: ["pi", "--session", "s-room"], done: false },
		]);
		expect(existsSync(done), "its done file, written after").toBe(true);
	});

	it("refuses the carry on a room whose node won't keep its hold, writing no done file", async () => {
		const home = folder(made, "home");
		loaded("s-refused", QUEST);

		await expect(
			carryThisSession(
				session("s-refused", home, join(home, "none.jsonl")),
				"penelope",
				{
					home,
					env: { MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" },
					judged: true,
					keepOwn: async () => {
						throw new Error("its hold here couldn't be marked parked.");
					},
				},
			),
		).rejects.toThrow("its hold here couldn't be marked parked.");

		const into = handoverOf(questWorkspacesRoot(), QUEST, thisMachine());
		expect(existsSync(join(into, "s-refused.done.json")), "a done file").toBe(
			false,
		);
	});

	it("asks nothing of a hold where no worker socket is named, as on a machine a person sits at", async () => {
		const home = folder(made, "home");
		loaded("s-plain", QUEST);
		let asked = 0;

		await carryThisSession(
			session("s-plain", home, join(home, "none.jsonl")),
			"penelope",
			{
				home,
				env: {},
				judged: true,
				keepOwn: async () => {
					asked += 1;
					return undefined;
				},
			},
		);

		expect(asked).toBe(0);
	});

	it("asks nothing of a hold for a conversation in a host, whose hold is the host's", async () => {
		const home = folder(made, "home");
		loaded("s-hosted", QUEST);
		let asked = 0;
		const uninstall = installHost({
			kind: "pi-durable",
			key: "carrying-host",
			owner: { pid: 101, startedAt: 1000, bootId: "boot", startTicks: 10 },
			holds: () => "idle",
			env: () => {
				throw new Error("a carry reads no host's environment");
			},
			hints: () => ({}),
			close: () => {},
			stamp: () => {},
		});

		try {
			await carryThisSession(
				session("s-hosted", home, join(home, "none.jsonl")),
				"penelope",
				{
					home,
					env: { MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" },
					judged: true,
					keepOwn: async () => {
						asked += 1;
						return undefined;
					},
				},
			);
		} finally {
			uninstall();
		}

		expect(asked).toBe(0);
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

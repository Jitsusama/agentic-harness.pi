/**
 * A spawn's needs and where the node places it, driven through the quest
 * tool against a node and a terminal stood in for.
 *
 * Long because every case shares one stood-in node, terminal and quest
 * store, and the held start's roads (placed, named, refused, gone,
 * restarted) each need several cases to pin what they say.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveStartup } from "../../../../extensions/quest-workflow/lifecycle.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	joinSpawns,
	STAGE_VARIABLE,
} from "../../../../lib/internal/fence/fence-stage.ts";
import {
	parseQuestFrontMatter,
	serializeQuestFrontMatter,
} from "../../../../lib/internal/quest/documents/frontmatter.ts";
import { unfencedFolder } from "../../../../lib/internal/sandbox/unfenced-folder.ts";
import {
	clearTerminalDrivers,
	registerTerminalDriver,
} from "../../../../lib/terminal/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard, journeyOf, refused, succeeded } from "../_helpers.ts";

// The agent each machine's node declares; none unless a test names one.
let nodeAgents: ReadonlyMap<string, string> | undefined;
vi.mock("../../../../lib/mesh/node.ts", async (original) => ({
	...(await original<typeof import("../../../../lib/mesh/node.ts")>()),
	agentsAt: async () => nodeAgents,
}));

// A declared fence's claim holds only where this package keeps its mark.
const KEPT_HERE = process.platform === "linux";

let tmpRoot: string;
let spawned: string | undefined;
let spawnedEnv: Readonly<Record<string, string | undefined>> | undefined;
/** The folder the terminal was asked to open in, and whether it stood then. */
let spawnedIn: { cwd?: string; stood: boolean } | undefined;
const kept: Record<string, string | undefined> = {};

function fakeCtx() {
	return {
		cwd: tmpRoot,
		sessionManager: { getSessionId: () => "spawner", isPersisted: () => true },
	} as unknown as Parameters<typeof handle>[2];
}

const envGuard = createEnvGuard();
beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "needs-"));
	// No realm is named here, so a spawn that asks the node is refused
	// for want of one, which says it asked.
	// Nor does this test's own sandbox reach what it spawns.
	for (const key of [
		"HOME",
		"XDG_STATE_HOME",
		"XDG_CACHE_HOME",
		"MYCELIUM_REALM",
		"PI_SANDBOX",
	]) {
		kept[key] = process.env[key];
	}
	process.env.HOME = tmpRoot;
	process.env.XDG_STATE_HOME = join(tmpRoot, "state");
	process.env.XDG_CACHE_HOME = join(tmpRoot, "cache");
	delete process.env.MYCELIUM_REALM;
	delete process.env.PI_SANDBOX;
	spawned = undefined;
	spawnedEnv = undefined;
	spawnedIn = undefined;
	nodeAgents = undefined;
	clearTerminalDrivers();
	registerTerminalDriver({
		id: "fake",
		available: () => true,
		async spawn(req) {
			spawned = req.command;
			spawnedEnv = req.env;
			spawnedIn = {
				...(req.cwd ? { cwd: req.cwd } : {}),
				stood: req.cwd !== undefined && existsSync(req.cwd),
			};
		},
	});
});
afterEach(() => {
	clearTerminalDrivers();
	for (const [key, value] of Object.entries(kept)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	rmSync(tmpRoot, { recursive: true, force: true });
	delete (globalThis as Record<symbol, unknown>)[
		Symbol.for("pi:quest-started-on")
	];
	vi.unstubAllEnvs();
	envGuard.leave();
});

async function quest(title: string) {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	succeeded(
		await handle(state, fakePi(), fakeCtx(), { action: "create", title }),
	);
	return {
		state,
		id: state.questId as string,
		dir: state.questDir as string,
		run: (params: Parameters<typeof handle>[3]) =>
			handle(state, fakePi(), fakeCtx(), params),
	};
}

/** A session started on a quest of its own, as a spawn starts one. */
async function started(title: string) {
	const made = await quest(title);
	resolveStartup(made.state, fakePi(), fakeCtx(), {
		questId: made.id,
		orchestrate: false,
		firstWordsToken: undefined,
	});
	return made;
}

/**
 * A mycelium on the PATH that refuses whatever it is asked; the answer
 * reads what it was asked, or nothing where it never ran.
 */
function refusingMycelium(): () => string | undefined {
	const bin = join(tmpRoot, "bin");
	const asked = join(tmpRoot, "mycelium-asked");
	mkdirSync(bin);
	writeFileSync(
		join(bin, "mycelium"),
		`#!/bin/sh\necho "$@" >> "${asked}"\necho "refused by the test" >&2\nexit 1\n`,
		{ mode: 0o755 },
	);
	vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
	return () => (existsSync(asked) ? readFileSync(asked, "utf8") : undefined);
}

/**
 * A mycelium on the PATH whose share says, on its own line, that it
 * lifted a taking back made at `at`, running the shell line `first`
 * before it answers.
 */
function liftingMycelium(at: string, first = ""): void {
	const bin = join(tmpRoot, "bin");
	mkdirSync(bin);
	writeFileSync(
		join(bin, "mycelium"),
		`#!/bin/sh\n${first}\necho '{"held":true,"lifted_taking_back":"${at}"}'\nexit 0\n`,
		{ mode: 0o755 },
	);
	vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
}

function needsIn(dir: string): unknown {
	const readme = readFileSync(join(dir, "README.md"), "utf8");
	const parsed = parseQuestFrontMatter(readme);
	if (!parsed) throw new Error(`the README no longer parses:\n${readme}`);
	return parsed.frontMatter._extra?.needs;
}

function fenceIn(dir: string): unknown {
	const readme = readFileSync(join(dir, "README.md"), "utf8");
	const parsed = parseQuestFrontMatter(readme);
	if (!parsed) throw new Error(`the README no longer parses:\n${readme}`);
	return parsed.frontMatter._extra?.fence;
}

describe("a quest's needs of a machine", () => {
	it("are kept in its front matter as the node's words, and journalled", async () => {
		const { dir, run } = await quest("Alpha");

		const added = succeeded(
			await run({ action: "need-add", ref: "reach=home, system=macos" }),
		);

		expect(needsIn(dir), "both words are kept, in order").toEqual([
			"reach=home",
			"system=macos",
		]);
		expect(added.message).toContain("needs reach=home, system=macos");
		expect(journeyOf(dir)).toContain(
			"Needs of a machine: reach=home, system=macos.",
		);
	});

	it("take cloud alone and a tool, as the node does", async () => {
		const { dir, run } = await quest("Alpha");

		succeeded(await run({ action: "need-add", ref: "cloud, tool=gcloud" }));

		expect(needsIn(dir)).toEqual(["cloud", "tool=gcloud"]);
	});

	it("refuse a word the node would not take, writing nothing", async () => {
		const { dir, run } = await quest("Alpha");
		const before = readFileSync(join(dir, "README.md"), "utf8");

		const result = refused(
			await run({ action: "need-add", ref: "reach=home,colour=blue" }),
		);

		expect(result.guidance).toContain('"colour=blue" is not a need');
		expect(readFileSync(join(dir, "README.md"), "utf8")).toBe(before);
	});

	it("say a word already there is there, without writing it twice", async () => {
		const { dir, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "reach=home" });

		const again = succeeded(
			await run({ action: "need-add", ref: "reach=home" }),
		);

		expect(again.message).toContain("already needs reach=home");
		expect(needsIn(dir)).toEqual(["reach=home"]);
	});

	it("can be said of a quest not loaded, by its id", async () => {
		const first = await quest("Alpha");
		const second = await quest("Beta");

		succeeded(
			await second.run({
				action: "need-add",
				id: first.id,
				ref: "arch=aarch64",
			}),
		);

		expect(needsIn(first.dir), "the named quest needs it").toEqual([
			"arch=aarch64",
		]);
		expect(needsIn(second.dir), "the loaded one is untouched").toBeUndefined();
	});

	it("are taken off one by one, leaving no key once none is left", async () => {
		const { dir, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "reach=home,system=linux" });

		succeeded(await run({ action: "need-remove", ref: "reach=home" }));
		expect(needsIn(dir)).toEqual(["system=linux"]);

		const last = succeeded(
			await run({ action: "need-remove", ref: "system=linux" }),
		);
		expect(needsIn(dir), "an empty list leaves no key").toBeUndefined();
		expect(last.message).toContain("needs nothing of a machine now");
	});

	it("place a spawn given neither a machine nor needs", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "system=macos" });

		const result = refused(await run({ action: "spawn-tab", id }));

		expect(result.guidance).toContain(
			"Nothing was started, since mycelium's node placed it nowhere",
		);
		expect(spawned, "no terminal was opened").toBeUndefined();
	});

	it("are a quest's own, so its subquest's spawn needs nothing", async () => {
		const parent = await quest("Alpha");
		await parent.run({ action: "need-add", ref: "system=macos" });
		const child = succeeded(
			await parent.run({
				action: "create",
				kind: "subquest",
				parent: parent.id,
				title: "Beta",
			}),
		);
		const childId = (child.details as { id: string }).id;

		succeeded(await parent.run({ action: "spawn-tab", id: childId }));

		expect(spawned, "the subquest started here, asking no node").toBe("pi");
	});

	it("are named one at a time, never with a fence beside them", async () => {
		const { dir, run } = await quest("Alpha");

		const result = refused(
			await run({ action: "need-add", ref: "reach=home", fence: "fence" }),
		);

		expect(result.guidance, "it says to name one").toContain("one at a time");
		expect(needsIn(dir), "no need was kept").toBeUndefined();
		expect(fenceIn(dir), "no fence was kept").toBeUndefined();
	});

	it("are replaced, not added to, by needs the spawn names", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "system=macos" });

		succeeded(await run({ action: "spawn-tab", id, needs: [] }));

		expect(spawned, "it started here, asking no node").toBe("pi");
	});
});

describe("the fence a quest's spawns declare", () => {
	it("is kept beside its needs, and journalled", async () => {
		const { dir, run } = await quest("Alpha");

		const added = succeeded(await run({ action: "need-add", fence: "fence" }));

		expect(fenceIn(dir), "the fence is kept").toBe("fence");
		expect(added.details, "the details say it changed").toEqual({
			fence: "fence",
			changed: true,
		});
		expect(journeyOf(dir), "the journey says it").toContain(
			"Declares fence: its spawns tell the node so unless they name another.",
		);
	});

	it("refuses a word that names no fence, saying the two tests and writing nothing", async () => {
		const { dir, run } = await quest("Alpha");
		const before = readFileSync(join(dir, "README.md"), "utf8");

		const result = refused(await run({ action: "need-add", fence: "none" }));

		expect(result.guidance, "it names the words").toContain(
			'fence is fence or strict, not "none"',
		);
		expect(result.guidance, "it says the tests").toContain(
			"optimus's own credentials",
		);
		expect(
			readFileSync(join(dir, "README.md"), "utf8"),
			"the README is as it was",
		).toBe(before);
	});

	it("is cleared by need-remove, leaving no key", async () => {
		const { dir, run } = await quest("Alpha");
		await run({ action: "need-add", fence: "strict" });

		const removed = succeeded(
			await run({ action: "need-remove", fence: "strict" }),
		);

		expect(fenceIn(dir), "no fence key is left").toBeUndefined();
		expect(removed.message, "it says none is declared now").toContain(
			"declares no fence now",
		);
	});

	it.runIf(KEPT_HERE)(
		"starts a fresh spawn here in the sandbox its quest declares, and says so",
		async () => {
			const { id, run } = await quest("Alpha");
			await run({ action: "need-add", fence: "fence" });

			const result = succeeded(await run({ action: "spawn-tab", id }));

			expect(spawnedEnv?.PI_SANDBOX, "its commands run fenced").toBe("fence");
			expect(
				spawnedEnv?.PI_FENCE_DECLARED,
				"the mark that keeps it from the lift goes with it",
			).toBe("1");
			expect(result.message, "it says who declared it").toContain(
				"It runs fence, as its quest declares.",
			);
			expect(result.details, "the details carry it").toMatchObject({
				fence: { kind: "fence", from: "quest" },
			});
		},
	);

	it("gives way to the fence a spawn names", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", fence: "fence" });

		succeeded(await run({ action: "spawn-tab", id, fence: "strict" }));

		expect(spawnedEnv?.PI_SANDBOX, "the spawn's word wins").toBe("strict");
	});

	it("sets no sandbox when nobody declared one, so the stage decides as before", async () => {
		const { id, run } = await quest("Alpha");

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(spawnedEnv?.PI_SANDBOX, "no sandbox is named").toBeUndefined();
		expect(result.message, "it says what truly runs").toContain(
			"It runs unfenced, declared by nobody.",
		);
	});

	it("claims the fence for an undeclared spawn the stage takes, which its token carries", async () => {
		const { id, run } = await quest("Alpha");
		joinSpawns("the test lets spawns join");

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(spawnedEnv?.[STAGE_VARIABLE], "it carries its listing").toEqual(
			expect.any(String),
		);
		expect(spawnedEnv?.PI_SANDBOX, "the stage, not a name, fences it").toBe(
			undefined,
		);
		expect(result.details, "it claims what the stage runs").toMatchObject({
			fence: { kind: "fence", from: "default" },
		});
	});

	it("gives a reopen by command no sandbox and claims none, whatever was declared", async () => {
		const { id, run } = await quest("Alpha");
		const session = "019a0000-0000-7000-8000-000000000001";

		const result = succeeded(
			await run({
				action: "spawn-tab",
				id,
				fence: "fence",
				command: `pi --session ${session}`,
			}),
		);

		expect(spawnedEnv?.PI_SANDBOX, "a reopen keeps its own").toBe(undefined);
		expect(result.details, "it claims what a reopen runs").toMatchObject({
			fence: { kind: "none", from: "default" },
		});
	});

	it("keeps a strict session's spawn strict, undeclared or declared the fence", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";

		const kept = succeeded(await run({ action: "spawn-tab", id }));
		expect(spawnedEnv?.PI_SANDBOX, "the child keeps strict").toBe("strict");
		expect(kept.details, "the answer claims strict").toMatchObject({
			fence: { kind: "strict", from: "default" },
		});

		succeeded(await run({ action: "spawn-tab", id, fence: "fence" }));
		expect(
			spawnedEnv?.PI_SANDBOX,
			"a declared fence lowers nothing under a strict spawner",
		).toBe("strict");
	});

	it("opens a strict spawn that knows no better folder in its quest's workspace, never home", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";

		const result = succeeded(await run({ action: "spawn-tab", id }));

		const details = result.details as { cwd?: string; cwdSource?: string };
		const folder = join(
			tmpRoot,
			"cache/pi/agentic-harness.pi/quest-workspace",
			id,
			"work",
		);
		expect(details.cwdSource, "strict chose it").toBe("strict");
		expect(details.cwd, "a folder of its own in the workspace").toBe(folder);
		expect(spawnedIn, "opened there, made before it starts").toEqual({
			cwd: folder,
			stood: true,
		});
		expect(result.message, "it names the folder passed over").toContain(
			`not ${tmpRoot}, where strict reads nothing`,
		);
		expect(
			unfencedFolder(folder, tmpRoot),
			"strict runs its commands there",
		).toBeUndefined();
	});

	it("keeps a strict spawn in its quest's checkout, where strict still reads", async () => {
		const { id, dir, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";
		// A plain checkout holding its git folder: strict runs nothing there,
		// yet reads its code and its AGENTS.md.
		const checkout = join(tmpRoot, "src", "alpha");
		mkdirSync(join(checkout, ".git"), { recursive: true });
		const readme = join(dir, "README.md");
		const parsed = parseQuestFrontMatter(readFileSync(readme, "utf8"));
		if (!parsed) throw new Error("the README doesn't parse");
		parsed.frontMatter.trees = [{ path: checkout, providerId: "git-worktree" }];
		writeFileSync(
			readme,
			`${serializeQuestFrontMatter(parsed.frontMatter)}\n${parsed.body}`,
		);

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(
			unfencedFolder(checkout, tmpRoot),
			"strict runs nothing there",
		).toBeDefined();
		expect(result.details).toMatchObject({ cwd: checkout, cwdSource: "tree" });
	});

	it("says where a strict dry run would open, making nothing", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";

		const result = succeeded(
			await run({ action: "spawn-tab", id, dryRun: true }),
		);

		const workspace = join(
			tmpRoot,
			"cache/pi/agentic-harness.pi/quest-workspace",
			id,
		);
		expect(result.details).toMatchObject({
			cwd: join(workspace, "work"),
			cwdSource: "strict",
		});
		expect(existsSync(workspace), "nothing made").toBe(false);
	});

	it("stays where it was going when something else stands at the strict folder", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";
		const workspace = join(
			tmpRoot,
			"cache/pi/agentic-harness.pi/quest-workspace",
			id,
		);
		mkdirSync(workspace, { recursive: true });
		writeFileSync(join(workspace, "work"), "a file an agent left");

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(result.details).toMatchObject({ cwd: tmpRoot });
		expect(result.details).not.toMatchObject({ cwdSource: "strict" });
	});

	it("leaves an unfenced spawn in the home folder it would open in", async () => {
		const { id, run } = await quest("Alpha");

		const result = succeeded(await run({ action: "spawn-tab", id }));

		const details = result.details as { cwd?: string; cwdSource?: string };
		expect(details.cwd).toBe(tmpRoot);
		expect(details.cwdSource).not.toBe("strict");
	});

	it("keeps a strict spawn in the folder the call names", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";

		const result = succeeded(
			await run({ action: "spawn-tab", id, cwd: tmpRoot }),
		);

		const details = result.details as { cwd?: string; cwdSource?: string };
		expect(details.cwd).toBe(tmpRoot);
		expect(details.cwdSource).toBe("given");
	});

	it("starts no command that isn't pi from inside a sandbox, where it claimed none and ran outside it", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";

		const result = refused(
			await run({ action: "spawn-tab", id, command: "bash -l" }),
		);

		expect(result.guidance).toContain(
			"Nothing was started: this session's commands run in the strict sandbox, and a spawn's command runs outside it.",
		);
		expect(spawned, "a terminal was asked to start something").toBeUndefined();
	});

	it("claims none for a command that isn't pi, though strict is declared for it", async () => {
		const { id, run } = await quest("Alpha");

		const result = succeeded(
			await run({
				action: "spawn-tab",
				id,
				command: "bash -l",
				fence: "strict",
			}),
		);

		expect(result.details, "a shell reads no fence variable").toMatchObject({
			fence: { kind: "none", from: "default" },
		});
		expect(result.message, "it says the sandbox it still hands on").toContain(
			"It is handed the strict sandbox, but claimed as unfenced",
		);
		expect(
			result.details,
			"a shell isn't moved for pi's refusal",
		).not.toMatchObject({ cwdSource: "strict" });
		expect(
			result.message,
			"strict, which no pi lifts, gives only a program's reason",
		).not.toContain("a Mac may lift it");
	});

	it("claims none once the realm's own agent starts in pi's place, still handing it the sandbox", async () => {
		const { id, run } = await quest("Alpha");
		nodeAgents = new Map([[hostname().split(".")[0] ?? "", "pi-claude"]]);

		// Strict, which every platform keeps for pi, so the claim's lowering
		// is the realm's agent's alone.
		const result = succeeded(
			await run({ action: "spawn-tab", id, fence: "strict" }),
		);

		expect(spawned, "the realm's agent starts").toMatch(/^pi-claude\b/);
		expect(spawnedEnv?.PI_SANDBOX, "it is still handed the sandbox").toBe(
			"strict",
		);
		expect(result.details, "but claims none").toMatchObject({
			fence: { kind: "none", from: "default" },
		});
		expect(result.message, "and says why").toContain(
			"It is handed the strict sandbox, but claimed as unfenced",
		);
	});

	it("says on a dry run what the spawn it previews would claim", async () => {
		const { id, run } = await quest("Alpha");

		const before = succeeded(
			await run({ action: "spawn-tab", id, dryRun: true }),
		);
		expect(before.details, "before spawns join").toMatchObject({
			fence: { kind: "none", from: "default" },
		});

		joinSpawns("the test lets spawns join");
		const after = succeeded(
			await run({ action: "spawn-tab", id, dryRun: true }),
		);
		expect(after.details, "once spawns join, the stage takes it").toMatchObject(
			{ fence: { kind: "fence", from: "default" } },
		);
		expect(spawned, "a dry run opens nothing").toBeUndefined();
	});

	it("refuses a spawn naming no fence it may declare, starting nothing", async () => {
		const { id, run } = await quest("Alpha");

		refused(await run({ action: "spawn-tab", id, fence: "off" }));

		expect(spawned, "no terminal was opened").toBeUndefined();
	});
});

describe("the fence a whole spawn tells the realm's node", () => {
	let server: Server | undefined;
	const here = hostname().split(".")[0] ?? "";

	beforeEach(() => {
		vi.stubEnv("XDG_RUNTIME_DIR", tmpRoot);
		vi.stubEnv("MYCELIUM_REALM", "work");
	});

	afterEach(async () => {
		vi.unstubAllEnvs();
		await new Promise((closed) => (server ? server.close(closed) : closed(0)));
		server = undefined;
	});

	/**
	 * The realm's node, placing everything on this machine and starting
	 * there what it is asked to start, or answering a start with the line
	 * `startsWith`, keeping each ask.
	 */
	async function nodeHere(
		startsWith?: string | "gone",
		placedOn: string = here,
		noCloud?: string,
	): Promise<unknown[]> {
		const asked: unknown[] = [];
		mkdirSync(join(tmpRoot, "mycelium"));
		server = createServer((client) => {
			client.setEncoding("utf8");
			client.on("data", (line: string) => {
				const ask: unknown = JSON.parse(line.trim());
				asked.push(ask);
				const starting =
					typeof ask === "object" && ask !== null && "Start" in ask;
				if (noCloud !== undefined && line.includes('"needs":["cloud"]')) {
					client.write(`${JSON.stringify({ Err: noCloud })}\n`);
					return;
				}
				if (starting && startsWith !== undefined) {
					client.write(`${startsWith}\n`);
					return;
				}
				// Gone once it has placed, so the start finds no node to ask.
				if (startsWith === "gone") server?.close();
				const answer = starting
					? {
							Started: {
								machine: here,
								held: "c97b4852",
								folder: tmpRoot,
								attach: ["mycelium", "attach", "c97b4852"],
							},
						}
					: { Placement: { placed: { machine: placedOn, passed: [] } } };
				client.write(`${JSON.stringify({ Ok: answer })}\n`);
			});
		});
		const listening = server;
		await new Promise<void>((done) =>
			listening.listen(join(tmpRoot, "mycelium", "work.sock"), done),
		);
		return asked;
	}

	// Placed here, it starts held rather than in a window, and the stage's
	// token reaches a start held here as it reaches a window's (council
	// 000144, D), so the staged fence is what runs.
	it("tells it none for a staged fence, which a start elsewhere may lift, and starts it held here with the stage's fence", async () => {
		const { id, run } = await quest("Alpha");
		joinSpawns("the test lets spawns join");
		const asked = await nodeHere();

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(asked[0], "the placement ask claims none").toEqual({
			Place: { needs: ["cloud"], fence: { kind: "none", from: "default" } },
		});
		expect(spawned, "no window but the one joined to it").toContain("mycelium");
		expect(asked[1], "the held start claims the stage's fence").toMatchObject({
			Start: { work: { fence: { kind: "fence", from: "default" } } },
		});
		expect(JSON.stringify(asked[1]), "and carries the stage's token").toContain(
			`${STAGE_VARIABLE}=`,
		);
		expect(result.details, "and its answer claims what runs").toMatchObject({
			fence: { kind: "fence", from: "default" },
		});
		// Council 000025, H: a spawn that named nothing landed on a cloud
		// machine with no word of why it was there.
		expect(result.message, "and says why it is where it is").toContain(
			`The node chose ${here} for cloud, which a spawn naming neither a machine nor a need asks for.`,
		);
	});

	// A realm with no cloud machine still starts its work, and its answer
	// says the machine it fell to beside the node's line, so a start that
	// fell to the person's own machine reads as that in the one answer.
	it("says the node's line and the machine where no cloud machine takes it", async () => {
		const { id, run } = await quest("Alpha");
		joinSpawns("the test lets spawns join");
		const nowhere = "nowhere: no provider offers a machine";
		const asked = await nodeHere(undefined, here, nowhere);

		const result = succeeded(await run({ action: "spawn-tab", id }));

		const fence = { kind: "none", from: "default" };
		expect(
			asked.slice(0, 2),
			"for a cloud machine, then with no needs, each with its fence",
		).toEqual([
			{ Place: { needs: ["cloud"], fence } },
			{ Place: { needs: [], fence } },
		]);
		expect(result.message, "the exact words a count reads").toContain(
			`No cloud machine took it (${nowhere}), so it starts as plain work on ${here}.`,
		);
		expect(
			result.message,
			"and no cloud machine is said to hold it",
		).not.toContain("for cloud");
	});

	// Council 000025, F: a dry run said «so it starts», of a start it
	// never made.
	it("says a plan as a plan where no cloud machine would take it", async () => {
		const { id, run } = await quest("Alpha");
		joinSpawns("the test lets spawns join");
		const nowhere = "nowhere: no provider offers a machine";
		await nodeHere(undefined, here, nowhere);

		const result = succeeded(
			await run({ action: "spawn-tab", id, dryRun: true }),
		);

		expect(result.message).toContain(
			`No cloud machine would take it (${nowhere}), so it would start as plain work on ${here}.`,
		);
	});

	// Council 000126, A: a held start naming no session left a restart's
	// settle nothing to match its holder by, so it opened a second pi on
	// its log. What a restart's settle then finds is reopen-in-place's own
	// test; this pins only that the held start names the session.
	it("starts a fresh pi held here under the session its answer names", async () => {
		const { id, run } = await quest("Alpha");
		joinSpawns("the test lets spawns join");
		const asked = await nodeHere();

		const result = succeeded(await run({ action: "spawn-tab", id }));

		const sessionId = result.details?.sessionId;
		expect(typeof sessionId, "the answer names its session").toBe("string");
		expect(
			JSON.stringify(asked[1]),
			"the held start runs pi under it",
		).toContain(`--session-id ${String(sessionId)}`);
	});

	it("tells it strict for a strict session's spawn, which no pi lifts", async () => {
		const { id, run } = await quest("Alpha");
		process.env.PI_SANDBOX = "strict";
		const asked = await nodeHere();

		succeeded(await run({ action: "spawn-tab", id }));

		expect(asked[0], "the placement ask claims strict").toEqual({
			Place: {
				needs: ["cloud"],
				fence: { kind: "strict", from: "default" },
			},
		});
		expect(asked[1], "and its held start keeps strict").toMatchObject({
			Start: { work: { fence: { kind: "strict", from: "default" } } },
		});
	});

	// Before held starts here, a spawn the node placed here opened a
	// window; one no node was there to start still does, saying why.
	it("opens a window here, saying so, when the node places it here and is gone before its start", async () => {
		const { id, run } = await quest("Alpha");
		const asked = await nodeHere("gone");

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(asked, "only the placement reached it").toHaveLength(1);
		expect(spawned, "a window of plain pi opened").toBeDefined();
		expect(spawned, "not one joined to a held start").not.toContain("c97b4852");
		expect(result.message).toContain(
			"The node placed it here, but its held start failed",
		);
		expect(result.message).toContain("no mycelium node answered");
	});

	// Council 000065, B: a window that fails in the held start's place
	// still says the held start failed.
	it("says the held start failed when the window in its place fails to open too", async () => {
		const { id, run } = await quest("Alpha");
		await nodeHere("gone");
		clearTerminalDrivers();
		registerTerminalDriver({
			id: "fake",
			available: () => true,
			spawn() {
				throw new Error("the terminal is gone");
			},
		});

		const result = refused(await run({ action: "spawn-tab", id }));

		expect(result.guidance).toContain("the terminal is gone");
		expect(result.guidance).toContain(
			"The node placed it here, but its held start failed",
		);
		expect(result.guidance).toContain("no window could open in its place");
	});

	// The node's own refusal, such as no seat being free, is its ruling:
	// a window in its place would overrule it, unseen by placement.
	it("opens no window when the node refuses the start it placed here", async () => {
		const { id, run } = await quest("Alpha");
		const asked = await nodeHere(JSON.stringify({ Err: "no seat is free" }));

		const result = refused(await run({ action: "spawn-tab", id }));

		expect(asked[1], "the held start was asked").toHaveProperty("Start");
		expect(spawned, "no window opened").toBeUndefined();
		expect(result.guidance).toContain("Nothing was started");
		expect(result.guidance).toContain("no seat is free");
		// Council 000024, D: it names the spawns that go as they say.
		expect(result.guidance).toContain("name host attended or background");
	});

	// Council 000053, A: an answer it can't read may hide a start that
	// landed, so no other way of starting it is offered beside it.
	it("offers no way round a start placed here that may still land", async () => {
		const { id, run } = await quest("Alpha");
		const asked = await nodeHere(JSON.stringify({ Ok: { Unknown: {} } }));

		const result = refused(await run({ action: "spawn-tab", id }));

		expect(asked[1], "the held start was asked").toHaveProperty("Start");
		expect(spawned, "no window opened").toBeUndefined();
		expect(result.guidance).toContain("It may still start there");
		expect(
			result.guidance,
			"a host or command would be a second pi",
		).not.toContain("name host attended");
	});

	it("gives another machine no quest a session loaded itself, from inside a sandbox", async () => {
		const { id, run } = await quest("Alpha");
		const shared = refusingMycelium();
		process.env.PI_SANDBOX = "fence";

		const result = refused(
			await run({ action: "spawn-tab", id, machine: "elsewhere" }),
		);

		expect(result.guidance).toContain(
			`a spawn onto elsewhere gives that machine quest ${id}, outside the sandbox. From inside a sandbox a spawn gives another machine only the quest this session was started on, and this one was started on none`,
		);
		expect(shared(), "mycelium was asked to share").toBeUndefined();
		expect(spawned, "a terminal was asked to start something").toBeUndefined();
	});

	it("gives another machine no quest but the one it was started on, from inside a sandbox", async () => {
		const mine = await started("Alpha");
		const other = await quest("Beta");
		const shared = refusingMycelium();
		process.env.PI_SANDBOX = "fence";

		const result = refused(
			await mine.run({
				action: "spawn-tab",
				id: other.id,
				machine: "elsewhere",
			}),
		);

		expect(result.guidance).toContain(
			`Nothing was started: this session's commands run in the fence sandbox, and a spawn onto elsewhere gives that machine quest ${other.id}, outside the sandbox.`,
		);
		expect(result.guidance).toContain(
			`only the quest this session was started on, which is ${mine.id}.`,
		);
		expect(shared(), "mycelium was asked to share").toBeUndefined();
		expect(spawned, "a terminal was asked to start something").toBeUndefined();
	});

	it("gives another machine no quest a session started on another loads, from inside a sandbox", async () => {
		const mine = await started("Alpha");
		const other = await quest("Beta");
		succeeded(await mine.run({ action: "load", id: other.id }));
		const shared = refusingMycelium();
		process.env.PI_SANDBOX = "fence";

		const result = refused(
			await mine.run({
				action: "spawn-tab",
				id: other.id,
				machine: "elsewhere",
			}),
		);

		expect(result.guidance).toContain(
			`only the quest this session was started on, which is ${mine.id}.`,
		);
		expect(shared(), "mycelium was asked to share").toBeUndefined();
	});

	it("gives another machine no quest but its own where the node places the spawn there, from inside a sandbox", async () => {
		const mine = await started("Alpha");
		const other = await quest("Beta");
		const shared = refusingMycelium();
		await nodeHere(undefined, "elsewhere");
		process.env.PI_SANDBOX = "fence";

		const result = refused(
			await mine.run({ action: "spawn-tab", id: other.id }),
		);

		expect(result.guidance).toContain(
			`a spawn onto elsewhere gives that machine quest ${other.id}, outside the sandbox.`,
		);
		expect(shared(), "mycelium was asked to share").toBeUndefined();
	});

	it("still gives the quest it was started on to another machine from inside a sandbox", async () => {
		const { id, run } = await started("Alpha");
		const shared = refusingMycelium();
		process.env.PI_SANDBOX = "fence";

		const result = refused(
			await run({ action: "spawn-tab", id, machine: "elsewhere" }),
		);

		expect(shared(), "what mycelium was asked").toContain(
			`share ${id} --to elsewhere`,
		);
		expect(
			result.guidance,
			"refused by the share, not the sandbox",
		).not.toContain("gives that machine quest");
	});

	// The journal is where the person reads it later, with no answer
	// beside it, so the verb must hand the spawn its quest's journal.
	it("writes in the quest's journal that a spawn's share lifted a taking back", async () => {
		const { id, dir, run } = await quest("Alpha");
		liftingMycelium("2026-12-07T06:00:00Z");

		const answer = await run({ action: "spawn-tab", id, machine: "elsewhere" });

		expect(
			JSON.stringify(answer),
			"the journal took it, so the answer doesn't say otherwise",
		).not.toContain("could not be written in the quest's journal");
		expect(journeyOf(dir)).toContain(
			"A spawn onto elsewhere asked mycelium to share this quest there, which lifted the taking back of it from elsewhere made at 2026-12-07T06:00:00Z: elsewhere is served it again.",
		);
	});

	// The journal's own answer must reach the spawn: with the quest's
	// README gone by the time the share answers, nothing can be written.
	it("says in the answer that the lift is in no journal where the quest's journal couldn't be written", async () => {
		const { id, dir, run } = await quest("Alpha");
		liftingMycelium(
			"2026-12-07T06:00:00Z",
			`mv "${join(dir, "README.md")}" "${join(dir, "README.gone")}"`,
		);

		const answer = await run({ action: "spawn-tab", id, machine: "elsewhere" });

		expect(JSON.stringify(answer)).toContain(
			"That could not be written in the quest's journal, so it is said here alone.",
		);
	});

	it("starts another quest on this machine from inside a sandbox, where nothing is given away", async () => {
		const mine = await started("Alpha");
		const other = await quest("Beta");
		const shared = refusingMycelium();
		process.env.PI_SANDBOX = "fence";

		const result = refused(
			await mine.run({ action: "spawn-tab", id: other.id, machine: here }),
		);

		expect(
			result.guidance,
			"refused by the node, not the sandbox",
		).not.toContain("gives that machine quest");
		expect(shared(), "mycelium was asked to share").toBeUndefined();
	});

	it("gives another machine any quest from a session in no sandbox", async () => {
		const mine = await quest("Alpha");
		const other = await quest("Beta");

		const result = refused(
			await mine.run({
				action: "spawn-tab",
				id: other.id,
				machine: "elsewhere",
			}),
		);

		expect(result.guidance, "refused by the node, not a sandbox").not.toContain(
			"gives that machine quest",
		);
	});

	// Council 000024, E: only a start the node placed may fall back; one
	// named here was asked for held, so no node to ask refuses it.
	it("opens no window for a start named here that no node was there to take", async () => {
		const { id, run } = await quest("Alpha");

		const result = refused(
			await run({ action: "spawn-tab", id, machine: here }),
		);

		expect(spawned, "no window opened").toBeUndefined();
		expect(result.guidance).toContain("no mycelium node answered");
		expect(result.guidance, "a named machine has no way round").not.toContain(
			"name host attended",
		);
	});

	// Joel, 11 December: a session on a room was refused by the host's
	// road and by the node's, neither naming the call that works there,
	// and ran a fleet of subagents in the cells' place.
	it("names the call that starts a cell where a room's spawn finds no node", async () => {
		const { id, run } = await quest("Alpha");
		process.env.MYCELIUM_WORKER_SOCKET = join(tmpRoot, "worker.sock");
		try {
			const result = refused(
				await run({ action: "spawn-tab", id, machine: here }),
			);

			expect(spawned, "no window opened").toBeUndefined();
			expect(result.guidance).toContain("no mycelium node answered");
			expect(result.guidance).toContain("mesh_sprout and no machine");
		} finally {
			delete process.env.MYCELIUM_WORKER_SOCKET;
		}
	});

	// A spawn that asked for another machine is told the call that takes
	// that machine, never the one that keeps the work here.
	it("names the machine asked for where a room's spawn onto another finds no node", async () => {
		const { id, run } = await quest("Alpha");
		process.env.MYCELIUM_WORKER_SOCKET = join(tmpRoot, "worker.sock");
		try {
			const result = refused(
				await run({ action: "spawn-tab", id, machine: "elsewhere" }),
			);

			expect(result.guidance).toContain("mesh_sprout, its machine elsewhere");
			expect(result.guidance).not.toContain("no machine");
		} finally {
			delete process.env.MYCELIUM_WORKER_SOCKET;
		}
	});

	// The spawn a session tries first names nothing, and a room has no
	// terminal for the window it falls to.
	it("names the call that starts a cell where a room's plain spawn finds no window to open", async () => {
		const { id, run } = await quest("Alpha");
		clearTerminalDrivers();
		registerTerminalDriver({
			id: "none-here",
			available: () => true,
			async spawn() {
				throw new Error("no terminal is here");
			},
		});
		process.env.MYCELIUM_WORKER_SOCKET = join(tmpRoot, "worker.sock");
		try {
			const result = refused(await run({ action: "spawn-tab", id }));

			expect(result.guidance).toContain("no terminal is here");
			expect(result.guidance).toContain("mesh_sprout and no machine");
		} finally {
			delete process.env.MYCELIUM_WORKER_SOCKET;
		}
	});

	it("names it where a room's spawn that carries needs is placed nowhere", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "system=macos" });
		process.env.MYCELIUM_WORKER_SOCKET = join(tmpRoot, "worker.sock");
		try {
			const result = refused(await run({ action: "spawn-tab", id }));

			expect(result.guidance).toContain("placed it nowhere");
			expect(result.guidance).toContain("mesh_sprout and no machine");
		} finally {
			delete process.env.MYCELIUM_WORKER_SOCKET;
		}
	});

	it("says nothing of a room where a plain spawn's window fails on a machine that is none", async () => {
		const { id, run } = await quest("Alpha");
		clearTerminalDrivers();
		registerTerminalDriver({
			id: "none-here",
			available: () => true,
			async spawn() {
				throw new Error("no terminal is here");
			},
		});

		const result = refused(await run({ action: "spawn-tab", id }));

		expect(result.guidance).toContain("no terminal is here");
		expect(result.guidance).not.toContain("mesh_sprout");
	});

	// The quest's own session, reopened with no command, resumes it as the
	// named one does, never started held beside itself.
	it("reopens the quest's own session on this machine, named, as before rather than held", async () => {
		const { id, run } = await quest("Alpha");
		const asked = await nodeHere();
		const session = "019a0000-0000-7000-8000-000000000002";
		succeeded(await run({ action: "session-attach", sessionId: session }));
		const logs = join(tmpRoot, ".pi", "agent", "sessions", "alpha");
		mkdirSync(logs, { recursive: true });
		writeFileSync(
			join(logs, `2026-12-01T10-00-00-000Z_${session}.jsonl`),
			JSON.stringify({
				timestamp: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
			}),
		);

		const result = succeeded(
			await run({ action: "spawn-tab", id, machine: here }),
		);

		expect(result.details, "it resumed its own session").toMatchObject({
			resumedSessionId: session,
		});
		expect(
			asked.some(
				(ask) => typeof ask === "object" && ask !== null && "Start" in ask,
			),
			"no held start was asked",
		).toBe(false);
		expect(spawned, "it reopened in a window").toContain(session);
		expect(spawned, "not one joined to a held start").not.toContain("c97b4852");
	});

	// A second pi on one log would split it, so a session resumed here is
	// settled first and reopened as before, even with this machine named.
	it("reopens a session resumed on this machine, named, as before rather than held", async () => {
		const { id, run } = await quest("Alpha");
		const asked = await nodeHere();
		const session = "019a0000-0000-7000-8000-000000000001";

		succeeded(
			await run({
				action: "spawn-tab",
				id,
				machine: here,
				command: `pi --session ${session}`,
			}),
		);

		expect(
			asked.some(
				(ask) => typeof ask === "object" && ask !== null && "Start" in ask,
			),
			"no held start was asked",
		).toBe(false);
		expect(spawned, "it reopened in a window").toContain(session);
		expect(spawned, "not one joined to a held start").not.toContain("c97b4852");
	});

	// Council 000024, C: a command of the caller's own resuming in another
	// form, beside other flags or by its log's path, is a restart too.
	it.each([
		[
			"beside other flags",
			(one: string) => `pi --thinking high --session ${one}`,
		],
		[
			"by its log's path",
			(one: string) =>
				`pi --session /logs/2026-12-01T10-00-00-000Z_${one}.jsonl`,
		],
	])(
		"reopens a session resumed %s on this machine as before rather than held",
		async (_form, resuming) => {
			const { id, run } = await quest("Alpha");
			const asked = await nodeHere();
			const session = "019a0000-0000-7000-8000-000000000003";

			succeeded(
				await run({
					action: "spawn-tab",
					id,
					machine: here,
					command: resuming(session),
				}),
			);

			expect(
				asked.some(
					(ask) => typeof ask === "object" && ask !== null && "Start" in ask,
				),
				"no held start was asked",
			).toBe(false);
			expect(spawned, "it reopened in a window").toContain(session);
			expect(spawned, "not one joined to a held start").not.toContain(
				"c97b4852",
			);
		},
	);

	// A newer node may have started it and said so in words this harness
	// can't read, so a window here would be a second pi on its quest.
	it("opens no window when the node answers its start in words it can't read", async () => {
		const { id, run } = await quest("Alpha");
		const asked = await nodeHere(
			JSON.stringify({ Ok: { Begun: { cell: "c97b4852" } } }),
		);

		const result = refused(await run({ action: "spawn-tab", id }));

		expect(asked[1], "the held start was asked").toHaveProperty("Start");
		expect(spawned, "no window opened").toBeUndefined();
		expect(result.guidance).toContain("It may still start there");
	});

	it("tells it the same claim beside the needs its quest names, and starts it held with the settled one", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "reach=home" });
		process.env.PI_SANDBOX = "strict";
		const asked = await nodeHere();

		succeeded(await run({ action: "spawn-tab", id }));

		expect(asked[0], "the needs' ask claims strict too").toEqual({
			Place: {
				needs: [{ reach: "home" }],
				fence: { kind: "strict", from: "default" },
			},
		});
		expect(asked[1], "the held start claims what it settled to").toMatchObject({
			Start: { work: { fence: { kind: "strict", from: "default" } } },
		});
	});

	it("tells it none, placing and starting, where the realm starts its own agent in pi's place", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "reach=home" });
		process.env.PI_SANDBOX = "strict";
		nodeAgents = new Map([[here, "pi-claude"]]);
		const asked = await nodeHere();

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(asked[0], "the placement ask claims none").toMatchObject({
			Place: { fence: { kind: "none", from: "default" } },
		});
		expect(asked[1], "and so does the held start").toMatchObject({
			Start: { work: { fence: { kind: "none", from: "default" } } },
		});
		expect(result.details, "and its answer").toMatchObject({
			fence: { kind: "none", from: "default" },
		});
	});

	it("claims none placing where another machine of the realm starts its own agent, though this one runs pi", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "reach=home" });
		process.env.PI_SANDBOX = "strict";
		nodeAgents = new Map([
			[here, "pi"],
			["elsewhere", "pi-claude"],
		]);
		const asked = await nodeHere();

		succeeded(await run({ action: "spawn-tab", id }));

		expect(asked[0], "the placement ask claims none").toMatchObject({
			Place: { fence: { kind: "none", from: "default" } },
		});
	});

	it("starts a staged fence held here with the stage's fence, whose token it carries", async () => {
		const { id, run } = await quest("Alpha");
		await run({ action: "need-add", ref: "reach=home" });
		joinSpawns("the test lets spawns join");
		const asked = await nodeHere();

		const result = succeeded(await run({ action: "spawn-tab", id }));

		expect(asked[1], "the held start claims the stage's fence").toMatchObject({
			Start: { work: { fence: { kind: "fence", from: "default" } } },
		});
		expect(JSON.stringify(asked[1])).toContain(`${STAGE_VARIABLE}=`);
		expect(result.details, "and so does its answer").toMatchObject({
			fence: { kind: "fence", from: "default" },
		});
	});
});

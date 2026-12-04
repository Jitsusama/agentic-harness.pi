/**
 * A quest spawn through the desktop's launcher: what `qs` is asked and
 * the session it starts, in a folder pi asks to trust, and where a
 * budget's work is. Long because its cases are one subject standing on
 * one setup: a fake `qs`, a fake starter and a kept environment made
 * before each, and the quest helper all but one case calls. A split
 * would only move that setup into a support module these cases alone
 * use.
 */

import { EventEmitter } from "node:events";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepQuestBudget } from "../../../../extensions/quest-workflow/budget.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { registerBudgetProvider } from "../../../../lib/budget/provider.ts";
import { startWordsOf } from "../../../../lib/internal/automated.ts";
import { parseQuestFrontMatter } from "../../../../lib/internal/quest/documents/frontmatter.ts";
import {
	FIRST_WORDS_VARIABLE,
	firstWordsDir,
} from "../../../../lib/internal/quest/sessions/first-words.ts";
import { questAddress } from "../../../../lib/mesh/address.ts";
import {
	clearTerminalDrivers,
	registerTerminalDriver,
} from "../../../../lib/terminal/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard } from "../_helpers.ts";

// The launcher is asked through `qs` on PATH, so a stand-in `qs` writes
// down what it was asked and answers what the test tells it to. Asked
// whether the lock is up, it says what QS_LOCKED says, else no. Told a
// README in QS_README, it keeps a copy of it as it stood at hand-off.
const FAKE_QS = `#!/bin/sh
if [ "$3" = lock ]; then printf '%s\\n' "\${QS_LOCKED:-false}"; exit 0; fi
if [ -n "$QS_README" ]; then cp "$QS_README" "$QS_ASKED.readme"; fi
printf '%s\\n' "$@" > "$QS_ASKED"
printf '%s\\n' "$QS_SAYS"
`;

const kept: Record<string, string | undefined> = {};
const KEPT = [
	"HOME",
	"PATH",
	"PI_CODING_AGENT_DIR",
	"PI_LAUNCHER",
	"XDG_CONFIG_HOME",
	"QS_ASKED",
	"QS_SAYS",
	"QS_LOCKED",
	"QS_README",
	"PI_SESSIONS_KITTY",
	"XDG_RUNTIME_DIR",
];

// The sessions kitty is opened through kitten over its socket, or through
// systemd-run before that kitty listens, so a stand-in for each writes
// down what it was asked to start, one word a line.
const FAKE_STARTER = `#!/bin/sh
printf '%s\\n' "$@" > "$HOME/started"
`;

/** What the stand-in systemd-run was asked to start, if anything. */
function started(): string[] | undefined {
	const path = join(tmpRoot, "started");
	if (!existsSync(path)) return undefined;
	return readFileSync(path, "utf8").trimEnd().split("\n");
}
let tmpRoot: string;
let opened: string | undefined;
let openedEnv: Record<string, string> | undefined;

/** The words a spawn left for the session under `key`, if any. */
function wordsFor(key: string): string | undefined {
	const path = join(firstWordsDir(), `${key}.json`);
	if (!existsSync(path)) return undefined;
	return (JSON.parse(readFileSync(path, "utf8")) as { words: string }).words;
}
const envGuard = createEnvGuard();

function fakeCtx(
	cwd: string,
	sessionId: string,
	model?: { provider: string; id: string; thinkingLevel: string },
) {
	return {
		cwd,
		sessionManager: { getSessionId: () => sessionId, isPersisted: () => true },
		...(model
			? {
					model: { provider: model.provider, id: model.id },
					thinkingLevel: model.thinkingLevel,
				}
			: {}),
	} as unknown as Parameters<typeof handle>[2];
}

/** What the launcher was handed, or undefined when it wasn't asked. */
function handed(): unknown {
	const asked = process.env.QS_ASKED as string;
	if (!existsSync(asked)) return undefined;
	const words = readFileSync(asked, "utf8").trim().split("\n");
	expect(words.slice(0, 4)).toEqual(["ipc", "call", "sessions", "reopen"]);
	return JSON.parse(words[4] as string);
}

/** A session asking to spawn, whose providers here run fable-5.2. */
function fableAsking(): Parameters<typeof handle>[2] {
	const fable = { provider: "fable", id: "fable-5.2" };
	return {
		...(fakeCtx(tmpRoot, "spawner") as object),
		modelRegistry: { getAll: () => [fable], getAvailable: () => [fable] },
	} as unknown as Parameters<typeof handle>[2];
}

/**
 * A node for the home realm declaring `machines`, which places every
 * ask on `placed`, refuses every start, and keeps each request in
 * `asked`; it answers until the returned stop is awaited.
 */
async function nodeAnswering(
	machines: readonly unknown[],
	placed: string,
	asked: unknown[] = [],
): Promise<() => Promise<void>> {
	const nodeDir = join(tmpRoot, "run", "mycelium");
	mkdirSync(nodeDir, { recursive: true });
	const node = createServer((client) => {
		client.setEncoding("utf8");
		client.on("data", (line: string) => {
			const request = JSON.parse(line.trim()) as unknown;
			asked.push(request);
			const places =
				typeof request === "object" &&
				request !== null &&
				("Place" in request || "PlaceToStart" in request);
			const answer =
				request === "Machines"
					? { Ok: { Machines: machines } }
					: places
						? { Ok: { Placement: { placed: { machine: placed } } } }
						: { Err: "not started in this test" };
			client.write(`${JSON.stringify(answer)}\n`);
		});
	});
	await new Promise<void>((done) =>
		node.listen(join(nodeDir, "home.sock"), done),
	);
	vi.stubEnv("MYCELIUM_REALM", "home");
	return async () => {
		vi.unstubAllEnvs();
		await new Promise((closed) => node.close(closed));
	};
}

async function quest() {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const created = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
		action: "create",
		title: "Alpha",
	});
	if (!created.ok) throw new Error(created.guidance);
	return { state, id: state.questId as string };
}

beforeEach(() => {
	envGuard.enter();
	for (const name of KEPT) kept[name] = process.env[name];
	tmpRoot = mkdtempSync(join(tmpdir(), "spawn-launcher-"));
	process.env.HOME = tmpRoot;
	const bin = join(tmpRoot, "bin");
	mkdirSync(bin);
	writeFileSync(join(bin, "qs"), FAKE_QS);
	chmodSync(join(bin, "qs"), 0o755);
	for (const starter of ["systemd-run", "kitten"]) {
		writeFileSync(join(bin, starter), FAKE_STARTER);
		chmodSync(join(bin, starter), 0o755);
	}
	process.env.XDG_RUNTIME_DIR = join(tmpRoot, "run");
	process.env.PATH = `${bin}:${process.env.PATH}`;
	process.env.QS_ASKED = join(tmpRoot, "asked");
	process.env.QS_SAYS = "taken";
	delete process.env.PI_LAUNCHER;
	// The person's settings open a kitty window, as the launcher does.
	const config = join(tmpRoot, "config");
	mkdirSync(join(config, "pi", "agentic-harness.pi"), { recursive: true });
	writeFileSync(
		join(config, "pi", "agentic-harness.pi", "config.json"),
		JSON.stringify({
			version: 1,
			sections: {
				terminal: { defaults: { driver: "kitty", layout: "window" } },
			},
		}),
	);
	process.env.XDG_CONFIG_HOME = config;
	opened = undefined;
	openedEnv = undefined;
	rmSync(firstWordsDir(), { recursive: true, force: true });
	clearTerminalDrivers();
	registerTerminalDriver({
		id: "kitty",
		available: () => true,
		async spawn(req) {
			opened = req.command;
			openedEnv = req.env;
		},
	});
});
afterEach(() => {
	clearTerminalDrivers();
	for (const name of KEPT) {
		if (kept[name] === undefined) delete process.env[name];
		else process.env[name] = kept[name];
	}
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

describe("spawn through the desktop's launcher", () => {
	it("hands a new session to the launcher, fresh on its quest, and opens nothing itself", async () => {
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as {
			sessions: { id: string; cwd: string; fresh: boolean; quest: string }[];
		};
		expect(given.sessions).toHaveLength(1);
		const [session] = given.sessions;
		// Without focus, beside the session that asked, which is "spawner".
		expect(session).toMatchObject({
			cwd: tmpRoot,
			fresh: true,
			quest: id,
			from: "spawner",
			focus: false,
		});
		expect(session?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
		// A new session takes nobody's place.
		expect(session).not.toHaveProperty("replaces");
		expect(opened).toBeUndefined();
		expect(result.message).toContain(`Handed a new session, ${session?.id}`);
	});

	it("hands a new session the model of the session that asked for it", async () => {
		// 11-09: a launcher pi is wrapped in changed pi's default model, and
		// every session spawned after ran on another model than its spawner.
		const { state, id } = await quest();
		const asking = fakeCtx(tmpRoot, "spawner", {
			provider: "anthropic",
			id: "claude-opus-5-5",
			thinkingLevel: "high",
		});
		const result = await handle(state, fakePi(), asking, {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as { sessions: Record<string, unknown>[] };
		expect(given.sessions[0]).toMatchObject({
			fresh: true,
			model: "anthropic/claude-opus-5-5:high",
		});
		expect(opened).toBeUndefined();
	});

	it("hands a new session the model the spawn names, and says so", async () => {
		const { state, id } = await quest();
		const fable = { provider: "fable", id: "fable-5.2" };
		const asking = {
			...(fakeCtx(tmpRoot, "spawner", {
				provider: "anthropic",
				id: "claude-opus-5-5",
				thinkingLevel: "high",
			}) as object),
			modelRegistry: { getAll: () => [fable], getAvailable: () => [fable] },
		} as unknown as Parameters<typeof handle>[2];
		const result = await handle(state, fakePi(), asking, {
			action: "spawn",
			id,
			model: "fable-5.2",
			thinking: "xhigh",
		});
		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as { sessions: Record<string, unknown>[] };
		expect(given.sessions[0]).toMatchObject({
			fresh: true,
			model: "fable/fable-5.2:xhigh",
		});
		expect(result.message).toContain(
			"It runs on fable/fable-5.2 at xhigh thinking, as the spawn named.",
		);
	});

	it("opens nothing for a model no provider here can run", async () => {
		const { state, id } = await quest();
		const asking = {
			...(fakeCtx(tmpRoot, "spawner") as object),
			modelRegistry: { getAll: () => [], getAvailable: () => [] },
		} as unknown as Parameters<typeof handle>[2];
		const result = await handle(state, fakePi(), asking, {
			action: "spawn",
			id,
			model: "fable/fable-5.2",
		});
		expect(result.ok, "a model nobody here runs opens nothing").toBe(false);
		if (result.ok) return;
		expect(result.guidance).toContain(
			'No model "fable/fable-5.2" is known here',
		);
		expect(handed()).toBeUndefined();
		expect(opened).toBeUndefined();
	});

	it("opens nothing for a named model where the realm starts another agent", async () => {
		// A realm starting pi-claude in pi's place would drop the model.
		const { state, id } = await quest();
		// A provider naming a budget for the folder, so a spawn placed before
		// it is refused would name it on the quest.
		const events = new EventEmitter();
		const bus = {
			on: (channel: string, handler: (data: unknown) => void) => {
				events.on(channel, handler);
				return () => events.off(channel, handler);
			},
			emit: (channel: string, data?: unknown) => events.emit(channel, data),
		};
		keepQuestBudget(fakePi({ events: bus }), state, {
			journal: () => undefined,
		});
		registerBudgetProvider(bus, {
			id: "places",
			precedence: 0,
			resolve: async () => ({ kind: "unknown" }),
			budgetFor: async () => "delta",
		});
		const nodeAsked: unknown[] = [];
		const nodeDir = join(tmpRoot, "run", "mycelium");
		mkdirSync(nodeDir, { recursive: true });
		const machines = [
			{
				name: hostname().split(".")[0],
				declared: { agents: { personal: "pi-claude" } },
			},
		];
		const node = createServer((client) => {
			client.setEncoding("utf8");
			client.on("data", (line: string) => {
				const asked = JSON.parse(line.trim()) as unknown;
				nodeAsked.push(asked);
				client.write(
					asked === "Machines"
						? `${JSON.stringify({ Ok: { Machines: machines } })}\n`
						: `${JSON.stringify({ Err: "not here" })}\n`,
				);
			});
		});
		await new Promise<void>((done) =>
			node.listen(join(nodeDir, "home.sock"), done),
		);
		vi.stubEnv("MYCELIUM_REALM", "home");
		try {
			const fable = { provider: "fable", id: "fable-5.2" };
			const asking = {
				...(fakeCtx(tmpRoot, "spawner") as object),
				modelRegistry: { getAll: () => [fable], getAvailable: () => [fable] },
			} as unknown as Parameters<typeof handle>[2];
			const result = await handle(state, fakePi(), asking, {
				action: "spawn",
				id,
				model: "fable-5.2",
			});
			expect(
				result.ok,
				"a realm starting another agent refuses a named model",
			).toBe(false);
			if (result.ok) return;
			expect(result.guidance).toContain(
				"This realm starts pi-claude for its sessions in pi's place",
			);
			expect(handed()).toBeUndefined();
			expect(opened).toBeUndefined();
			// Refused before it is placed, so nothing names its budget and the
			// node is asked only what its machines start.
			const readme = readFileSync(
				join(state.questsRoot, id, "README.md"),
				"utf8",
			);
			expect(
				parseQuestFrontMatter(readme)?.frontMatter._extra?.budget,
			).toBeUndefined();
			expect(
				nodeAsked.every((asked) => asked === "Machines"),
				`the node was asked only for its machines, but was asked ${JSON.stringify(nodeAsked.filter((asked) => asked !== "Machines"))}`,
			).toBe(true);
			expect(nodeAsked.length).toBeGreaterThan(0);
		} finally {
			vi.unstubAllEnvs();
			await new Promise((closed) => node.close(closed));
		}
	});

	it("runs a named model on a named machine that runs pi, though another starts pi-claude", async () => {
		const { state, id } = await quest();
		const here = hostname().split(".")[0] ?? "";
		const asked: unknown[] = [];
		const stop = await nodeAnswering(
			[
				{ name: here, declared: { agents: { personal: "pi" } } },
				{ name: "other", declared: { agents: { personal: "pi-claude" } } },
			],
			here,
			asked,
		);
		try {
			const result = await handle(state, fakePi(), fableAsking(), {
				action: "spawn",
				id,
				model: "fable-5.2",
				machine: here,
			});
			// Past the agent check, the node is asked to start pi on the model;
			// this node refuses every start, so nothing more is checked here.
			if (result.ok) throw new Error("this node starts nothing");
			expect(result.guidance).not.toContain("in pi's place");
			const starts = asked.filter(
				(request) =>
					typeof request === "object" && request !== null && "Start" in request,
			);
			expect(JSON.stringify(starts)).toContain("--model");
			expect(JSON.stringify(starts)).toContain("fable/fable-5.2");
		} finally {
			await stop();
		}
	});

	it("runs a named model on a machine that names pi by its path, starting that path", async () => {
		const { state, id } = await quest();
		const here = hostname().split(".")[0] ?? "";
		const windowed =
			"/nix/store/vngi61n4q514bci7njvahzn9fbq3m7sp-pi-windowed-1.6.1/bin/pi";
		const asked: unknown[] = [];
		const stop = await nodeAnswering(
			[{ name: here, declared: { agents: { personal: windowed } } }],
			here,
			asked,
		);
		try {
			const result = await handle(state, fakePi(), fableAsking(), {
				action: "spawn",
				id,
				model: "fable-5.2",
				machine: here,
			});
			if (result.ok) throw new Error("this node starts nothing");
			expect(result.guidance).not.toContain("in pi's place");
			const starts = JSON.stringify(
				asked.filter(
					(request) =>
						typeof request === "object" &&
						request !== null &&
						"Start" in request,
				),
			);
			expect(starts, "it starts the path").toContain(windowed);
			expect(starts, "on the model named").toContain("fable/fable-5.2");
			expect(starts, "under its start's own name").toContain("--session-id");
		} finally {
			await stop();
		}
	});

	it("opens nothing for a named model on a named machine that starts another agent", async () => {
		const { state, id } = await quest();
		const here = hostname().split(".")[0] ?? "";
		const stop = await nodeAnswering(
			[
				{ name: here, declared: { agents: { personal: "pi" } } },
				{ name: "other", declared: { agents: { personal: "pi-claude" } } },
			],
			"other",
		);
		try {
			const result = await handle(state, fakePi(), fableAsking(), {
				action: "spawn",
				id,
				model: "fable-5.2",
				machine: "other",
			});
			expect(
				result.ok,
				"a machine starting another agent refuses a named model",
			).toBe(false);
			if (result.ok) return;
			expect(result.guidance).toContain(
				"other starts pi-claude for its sessions in pi's place",
			);
			expect(handed()).toBeUndefined();
		} finally {
			await stop();
		}
	});

	it("says a named model placed on another machine was handed on unchecked there", async () => {
		const { state, id } = await quest();
		const stop = await nodeAnswering(
			[{ name: "other", declared: { agents: { personal: "pi" } } }],
			"other",
		);
		try {
			const result = await handle(state, fakePi(), fableAsking(), {
				action: "spawn",
				id,
				model: "fable-5.2",
				dryRun: true,
			});
			if (!result.ok) throw new Error(result.guidance);
			expect(result.message).toContain(
				"this machine's providers only, and would be handed on to other unchecked, so a pi there without it exits at once",
			);
		} finally {
			await stop();
		}
	});

	it("says nothing was checked for a spawn that names only its level", async () => {
		const { state, id } = await quest();
		const stop = await nodeAnswering(
			[{ name: "other", declared: { agents: { personal: "pi" } } }],
			"other",
		);
		try {
			const result = await handle(
				state,
				fakePi(),
				fakeCtx(tmpRoot, "spawner", {
					provider: "anthropic",
					id: "claude-opus-5-5",
					thinkingLevel: "high",
				}),
				{ action: "spawn", id, thinking: "max", dryRun: true },
			);
			if (!result.ok) throw new Error(result.guidance);
			expect(result.message).toContain("at max thinking");
			// Nothing named a model, so nothing was checked or handed on.
			expect(result.message).not.toContain("handed on");
			expect(result.message).not.toContain("checked against");
		} finally {
			await stop();
		}
	});

	it("leaves a command the caller gives on the model it names, or pi's default", async () => {
		const { state, id } = await quest();
		const asking = fakeCtx(tmpRoot, "spawner", {
			provider: "anthropic",
			id: "claude-opus-5-5",
			thinkingLevel: "high",
		});
		const result = await handle(state, fakePi(), asking, {
			action: "spawn",
			id,
			command: "pi",
		});
		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as { sessions: Record<string, unknown>[] };
		expect(given.sessions[0]).toMatchObject({ fresh: true });
		expect(given.sessions[0]).not.toHaveProperty("model");
	});

	it("says the orchestrator and the title the new session's window is placed by", async () => {
		const quests = join(tmpRoot, "quests");
		const readme = (id: string, fields: string) => {
			mkdirSync(join(quests, id), { recursive: true });
			writeFileSync(
				join(quests, id, "README.md"),
				`---\nid: ${id}\nkind: quest\nstatus: active\nrank: 1\npriority: active\nstarted: 2026-01-01\nupdated: 2026-01-01\n${fields}\n---\n\n# ${id}\n`,
			);
		};
		readme("QEST-20260101-LEADER", "orchestrator: true\nshort: Lead");
		readme(
			"QEST-20260101-WORKER",
			"parent: QEST-20260101-LEADER\nshort: Edge Checks",
		);
		const state = createQuestState({ questsRoot: quests });

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id: "QEST-20260101-WORKER",
		});

		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as { sessions: Record<string, unknown>[] };
		expect(given.sessions[0]).toMatchObject({
			quest: "QEST-20260101-WORKER",
			from: "spawner",
			orchestratedBy: "LEADER",
			title: "Edge Checks",
		});
	});

	it("tells the session it hands over to carry on with its quest, and what for", async () => {
		// 7 of 9 builders spawned on 11-03 sat idle until pivoted.
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			note: "Build the slice weights from 5FWIUS's numbers.",
		});
		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as { sessions: { id: string }[] };
		const words = wordsFor(given.sessions[0]?.id as string);
		expect(words).toMatch(/^\[Automated message, no human input: /);
		expect(words).toContain(`Carry on with ${id}`);
		expect(words).toContain("Build the slice weights from 5FWIUS's numbers.");
	});

	it("names the words in the window's environment when it opens one itself", async () => {
		process.env.QS_SAYS = "refused: no session with an id and a folder";
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		const token = openedEnv?.[FIRST_WORDS_VARIABLE] as string;
		expect(wordsFor(token)).toContain(`Carry on with ${id}`);
	});

	it("hands a new pi the caller names a model for to the launcher, told its quest", async () => {
		// 11-03 22:02: CF3ZG0 was spawned as `pi --model ...` and sat
		// untold for 44 minutes, its spec dropped.
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command: "pi --model anthropic/claude-opus-5-5:high",
			note: "Audit the checks.",
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(opened).toBeUndefined();
		const given = handed() as { sessions: Record<string, unknown>[] };
		expect(given.sessions[0]).toMatchObject({
			fresh: true,
			model: "anthropic/claude-opus-5-5:high",
		});
		const words = wordsFor(given.sessions[0]?.id as string);
		expect(words).toContain(`Carry on with ${id}`);
		expect(words).toContain("Audit the checks.");
	});

	it("tells a pi the caller names its own way to carry on too, when it opens it itself", async () => {
		process.env.QS_SAYS = "refused: no session with an id and a folder";
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command: "pi --model anthropic/claude-opus-5-5:high",
			note: "Audit the checks.",
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(opened).toBe("pi --model anthropic/claude-opus-5-5:high");
		const token = openedEnv?.[FIRST_WORDS_VARIABLE] as string;
		expect(wordsFor(token)).toContain(`Carry on with ${id}`);
		expect(wordsFor(token)).toContain("Audit the checks.");
		expect(result.details).toMatchObject({ firstWordsKey: token });
	});

	it("tells a pi started behind a holder to carry on too", async () => {
		// 11-07 17:48 and 17:50: 95E131 and NZLJZ4 were spawned as
		// `mycelium --realm work hold -- pi --model ...`, and neither was
		// told its note, since only a command starting with pi counted.
		const { state, id } = await quest();
		const command =
			"mycelium --realm work hold -- pi --model anthropic/claude-opus-5-5:high";
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command,
			note: "Audit what slipped.",
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(opened).toBe(command);
		const token = openedEnv?.[FIRST_WORDS_VARIABLE] as string;
		expect(wordsFor(token)).toContain("Audit what slipped.");
		expect(result.details).toMatchObject({ firstWordsKey: token });
		expect(result.message).toContain(`will load ${id}`);
	});

	describe("in a folder pi asks to trust", () => {
		// 11-07 20:20: three of six spawns sat at pi's folder-trust prompt in
		// agent-cut trees until their orchestrator answered it by hand.
		const untrusted = () => {
			const agentDir = join(tmpRoot, "agent");
			mkdirSync(agentDir, { recursive: true });
			process.env.PI_CODING_AGENT_DIR = agentDir;
			const cwd = join(tmpRoot, "tree");
			mkdirSync(join(cwd, ".pi"), { recursive: true });
			writeFileSync(join(cwd, ".pi", "settings.json"), "{}\n");
			return { agentDir, cwd };
		};

		it("says the prompt will wait before the note is read", async () => {
			const { state, id } = await quest();
			const { cwd } = untrusted();
			const result = await handle(
				state,
				fakePi(),
				fakeCtx(tmpRoot, "spawner"),
				{ action: "spawn", id, cwd, note: "Carry on." },
			);
			if (!result.ok) throw new Error(result.guidance);
			expect(result.message).toContain(
				`Nothing has trusted ${cwd}, so its pi stops at pi's folder-trust prompt`,
			);
			expect(result.details).toMatchObject({ trustWaits: cwd });
		});

		it("says nothing once the folder's trust is saved", async () => {
			const { state, id } = await quest();
			const { agentDir, cwd } = untrusted();
			writeFileSync(
				join(agentDir, "trust.json"),
				// Saved under its canonical path, as pi saves it.
				JSON.stringify({ [realpathSync(cwd)]: true }),
			);
			const result = await handle(
				state,
				fakePi(),
				fakeCtx(tmpRoot, "spawner"),
				{ action: "spawn", id, cwd },
			);
			if (!result.ok) throw new Error(result.guidance);
			expect(result.message).not.toContain("folder-trust");
			expect(result.details).not.toHaveProperty("trustWaits");
		});
	});

	it("leaves a command that only mentions pi after its own separator alone", async () => {
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command: "git log -- pi",
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(openedEnv?.[FIRST_WORDS_VARIABLE]).toBeUndefined();
	});

	it("hands a restart to the launcher, in its own place and on the model it names", async () => {
		// 11-07 00:37: orchestrators restart sessions under a new holder as
		// `pi --session <id> --model ...`, which opened kitty on whatever
		// workspace was focused, never through the launcher's placing.
		const { state, id } = await quest();
		const back = "01a1b496-049b-7607-91e1-3d9c8adb7edc";
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command: `pi --session ${back} --model anthropic/claude-opus-5-5:high`,
		});
		if (!result.ok) throw new Error(result.guidance);
		const given = handed() as { sessions: Record<string, unknown>[] };
		expect(given.sessions).toEqual([
			{
				id: back,
				cwd: tmpRoot,
				quest: id,
				from: "spawner",
				// Nothing orchestrates Alpha, so it says its title, and its
				// window opens on its own quest's workspace.
				title: "Alpha",
				workspace: questAddress(id),
				replaces: back,
				model: "anthropic/claude-opus-5-5:high",
				focus: false,
			},
		]);
		expect(opened).toBeUndefined();
	});

	// A restarted session's log already holds its start, so the words a
	// spawn leaves it say they resumed it, which no reader quotes as one.
	it("tells a restarted session its words resumed it, not started it", async () => {
		const { state, id } = await quest();
		const back = "01a1b496-049b-7607-91e1-3d9c8adb7edc";
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command: `pi --session ${back}`,
			note: "Fix the drawer.",
		});
		if (!result.ok) throw new Error(result.guidance);
		const words = wordsFor(back);
		expect(words).toContain(`quest spawn resumed this session on ${id}.]`);
		expect(startWordsOf(words ?? "")).toBe(undefined);
	});

	it("opens a resume that asks for more than a model itself", async () => {
		const { state, id } = await quest();
		const command =
			"pi --session 01a1b496-049b-7607-91e1-3d9c8adb7edc --no-extensions";
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command,
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed()).toBeUndefined();
		expect(opened).toBe(command);
	});

	it("leaves no words for a command of the caller's own", async () => {
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			command: "htop",
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(opened).toBe("htop");
		expect(openedEnv?.[FIRST_WORDS_VARIABLE]).toBeUndefined();
		expect(
			existsSync(firstWordsDir()),
			`${firstWordsDir()} is never made`,
		).toBe(false);
	});

	it("opens the window itself when the launcher refuses", async () => {
		process.env.QS_SAYS = "refused: no session with an id and a folder";
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed()).toBeDefined();
		expect(opened).toBe("pi");
		expect(result.message).toContain("Spawned a window");
		expect(started()).toBeUndefined();
	});

	// 11-10 13:28: two spawns the launcher didn't take opened plain kitty
	// windows outside the desktop's sessions kitty (Y2YBTS [9f93dcd0]).
	it("opens the window in the desktop's sessions kitty when the launcher refuses and that kitty runs", async () => {
		process.env.QS_SAYS = "refused: no session with an id and a folder";
		process.env.PI_SESSIONS_KITTY = "on";
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed()).toBeDefined();
		expect(opened).toBeUndefined();
		const words = started() ?? [];
		const windowClass = words[6] ?? "";
		expect(words.slice(0, 11)).toEqual([
			"@",
			"--to",
			`unix:${join(tmpRoot, "run", "pi-sessions", "kitty.sock")}`,
			"launch",
			"--type=os-window",
			"--os-window-class",
			windowClass,
			"--cwd",
			tmpRoot,
			"--env",
			`MYCELIUM_APP_ID=${windowClass}`,
		]);
		expect(
			windowClass,
			"a class of its own, which niri opens unfocused",
		).toMatch(/^pi-spawned\.[0-9]+$/);
		expect(result.message).toContain(
			"Spawned a window in the desktop's sessions kitty",
		);
		expect(result.details).toMatchObject({ how: "sessions-kitty" });
	});

	it("hands the session to the launcher while the screen is locked", async () => {
		// The shell starts it behind the lock and places it once the lock
		// is gone (core.nix #1632), where a window opened here would sit
		// wherever the terminal put it.
		process.env.QS_LOCKED = "true";
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed()).toBeDefined();
		expect(opened).toBeUndefined();
	});

	it("leaves a layout the call names to the terminal", async () => {
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn-tab",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed()).toBeUndefined();
		expect(opened).toBe("pi");
	});

	it("opens a spawn that must start in a sandbox itself, since the launcher hands on only its id", async () => {
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			fence: "fence",
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed(), "nothing goes to the launcher").toBeUndefined();
		expect(opened, "the window opens here").toBe("pi");
		expect(openedEnv?.PI_SANDBOX, "its sandbox goes with it").toBe("fence");
	});

	it("asks nothing on a dry run, saying the launcher goes first", async () => {
		const { state, id } = await quest();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			dryRun: true,
		});
		if (!result.ok) throw new Error(result.guidance);
		expect(handed()).toBeUndefined();
		expect(opened).toBeUndefined();
		expect(result.message).toContain("it goes first to the desktop's launcher");
		expect(
			existsSync(firstWordsDir()),
			`${firstWordsDir()} is never made`,
		).toBe(false);
	});
});

describe("a spawn where a budget's work is", () => {
	/** Host a provider on `state` that names delta for work in `where`. */
	function placeDelta(
		state: ReturnType<typeof createQuestState>,
		where: string = tmpRoot,
		asked: string[] = [],
	) {
		const events = new EventEmitter();
		const bus = {
			on: (channel: string, handler: (data: unknown) => void) => {
				events.on(channel, handler);
				return () => events.off(channel, handler);
			},
			emit: (channel: string, data?: unknown) => events.emit(channel, data),
		};
		keepQuestBudget(fakePi({ events: bus }), state, {
			journal: () => undefined,
		});
		registerBudgetProvider(bus, {
			id: "places",
			precedence: 0,
			resolve: async () => ({ kind: "unknown" }),
			budgetFor: async (folder) => {
				asked.push(folder);
				return folder === where ? "delta" : undefined;
			},
		});
	}

	/** The budget quest `id`'s README names, if any. */
	function budgetOf(state: ReturnType<typeof createQuestState>, id: string) {
		const readme = readFileSync(
			join(state.questsRoot, id, "README.md"),
			"utf8",
		);
		return parseQuestFrontMatter(readme)?.frontMatter._extra?.budget;
	}

	it("asks for the folder the session starts in, not the spawner's", async () => {
		const { state, id } = await quest();
		const work = join(tmpRoot, "work");
		mkdirSync(work);
		const asked: string[] = [];
		placeDelta(state, work, asked);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			cwd: work,
		});
		if (!result.ok) throw new Error(result.guidance);

		expect(asked).toEqual([work]);
		expect(budgetOf(state, id)).toBe("delta");
	});

	it("asks for the folder a reopened session ran in, not the one the call named", async () => {
		const { state, id } = await quest();
		const ranThere = join(tmpRoot, "ran-there");
		mkdirSync(ranThere);
		const log = join(tmpRoot, "old.jsonl");
		writeFileSync(
			log,
			`${JSON.stringify({ type: "session", version: 3, id: "old", timestamp: "2026-11-19T00:00:00.000Z", cwd: ranThere })}\n`,
		);
		const asked: string[] = [];
		placeDelta(state, ranThere, asked);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			cwd: tmpRoot,
			command: `pi --session ${log}`,
		});
		if (!result.ok) throw new Error(result.guidance);

		expect(asked).toEqual([ranThere]);
		expect(budgetOf(state, id)).toBe("delta");
	});

	it("names nothing for a spawn on another machine, whose folders this one's providers don't know", async () => {
		// A stand-in for the node, so the test never shares a quest on the
		// person's own mycelium; it refuses, as a node that isn't there does.
		const node = join(tmpRoot, "bin", "mycelium");
		const ran = join(tmpRoot, "mycelium-ran");
		writeFileSync(
			node,
			`#!/bin/sh\necho "$@" >> '${ran}'\necho 'no node here' >&2\nexit 1\n`,
		);
		chmodSync(node, 0o755);
		const { state, id } = await quest();
		const asked: string[] = [];
		placeDelta(state, tmpRoot, asked);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			machine: "elsewhere-not-this-one",
		});

		// The stand-in ran, so the spawn got as far as handing the quest
		// over, and the person's own node never did.
		expect(readFileSync(ran, "utf8")).toMatch(/share/);
		expect(asked).toEqual([]);
		expect(budgetOf(state, id)).toBeUndefined();
		expect(result.ok ? result.message : result.guidance).not.toMatch(
			/budget delta/i,
		);
	});

	it("names nothing for a quest whose parent names a budget, which it draws on", async () => {
		const { state, id: parent } = await quest();
		const named = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "budget",
			ref: "aquifer",
		});
		if (!named.ok) throw new Error(named.guidance);
		const child = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "create",
			kind: "subquest",
			parent,
			title: "Beta",
		});
		if (!child.ok) throw new Error(child.guidance);
		const id = (child.details as { id: string }).id;
		const asked: string[] = [];
		placeDelta(state, tmpRoot, asked);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);

		expect(id).not.toBe(parent);
		expect(asked).toEqual([]);
		expect(budgetOf(state, id)).toBeUndefined();
	});

	it("leaves a quest that names its own budget as it is", async () => {
		const { state, id } = await quest();
		const named = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "budget",
			ref: "aquifer",
		});
		if (!named.ok) throw new Error(named.guidance);
		placeDelta(state);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);

		expect(budgetOf(state, id)).toBe("aquifer");
		expect(result.message).not.toContain("Budget delta");
	});

	it("says so when a spawn is refused after naming the budget", async () => {
		process.env.QS_SAYS = "refused: no session with an id and a folder";
		const { state, id } = await quest();
		placeDelta(state);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			terminal: "no-such-terminal",
		});
		if (result.ok) throw new Error(`opened: ${result.message}`);

		expect(budgetOf(state, id)).toBe("delta");
		expect(result.guidance).toContain(
			"The quest was still named for budget delta",
		);
	});

	it("names the budget before the session starts, and opens by saying so", async () => {
		const { state, id } = await quest();
		placeDelta(state);
		process.env.QS_README = join(state.questsRoot, id, "README.md");

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);

		// The README as the launcher found it, when the session was handed on.
		const readme = readFileSync(`${process.env.QS_ASKED}.readme`, "utf8");
		expect(parseQuestFrontMatter(readme)?.frontMatter._extra?.budget).toBe(
			"delta",
		);
		expect(result.message).toMatch(/^Budget delta named, which "places" says/);
		expect(
			readFileSync(join(state.questsRoot, id, "JOURNEY.md"), "utf8"),
		).toContain(
			`Budget: delta, which "places" says work in ${JSON.stringify(tmpRoot)}`,
		);
		expect(handed()).toBeDefined();
	});

	it("leaves a budget typed by hand as it is, even one no budget could be named", async () => {
		const { state, id } = await quest();
		const readme = join(state.questsRoot, id, "README.md");
		writeFileSync(
			readme,
			readFileSync(readme, "utf8").replace(
				/^---\n/,
				"---\nbudget: Delta Team\n",
			),
		);
		placeDelta(state);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
		});
		if (!result.ok) throw new Error(result.guidance);

		expect(budgetOf(state, id)).toBe("Delta Team");
		expect(result.message).not.toContain("Budget delta");
	});

	it("names nothing on a dry run", async () => {
		const { state, id } = await quest();
		placeDelta(state);

		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn",
			id,
			dryRun: true,
		});
		if (!result.ok) throw new Error(result.guidance);

		const readme = readFileSync(
			join(state.questsRoot, id, "README.md"),
			"utf8",
		);
		expect(parseQuestFrontMatter(readme)?.frontMatter._extra?.budget).toBe(
			undefined,
		);
		expect(result.message).not.toContain("Budget delta");
	});
});

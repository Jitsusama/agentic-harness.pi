/**
 * A session whose log lost an entry comes back with its core tools.
 *
 * pi rebuilds a resumed session's tools by replaying the system
 * messages its branch reaches, so the fault is shown on real pi
 * sessions over a faux model, with a log torn as one was on
 * 8 December: two lines run together, so one entry is gone and the
 * walk back from the leaf ends where it was.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type FauxProviderHandle,
	fauxAssistantMessage,
	fauxProvider,
} from "@earendil-works/pi-ai";
import {
	type AgentSession,
	createAgentSessionFromServices,
	createAgentSessionServices,
	type ExtensionAPI,
	type ExtensionContext,
	type InlineExtension,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	missingParent,
	namesItsTools,
	restoreToolsOfBrokenChain,
	TOOLS_GIVEN_BACK,
} from "../../../extensions/rollover-workflow/broken-chain.ts";
import rolloverWorkflow from "../../../extensions/rollover-workflow/index.ts";

/** The tools pi declares by itself, which only the first system message names. */
const BUILT_IN = ["read", "bash", "edit", "write"];

let dir: string;
let agentDir: string;
let faux: FauxProviderHandle;
const saved = {
	agent: process.env.PI_CODING_AGENT_DIR,
	offline: process.env.PI_OFFLINE,
};

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "broken-chain-"));
	agentDir = mkdtempSync(join(tmpdir(), "broken-chain-agent-"));
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.PI_OFFLINE = "1";
	faux = fauxProvider({ provider: "faux", models: [{ id: "faux-1" }] });
});

afterEach(() => {
	process.env.PI_CODING_AGENT_DIR = saved.agent;
	process.env.PI_OFFLINE = saved.offline;
	rmSync(dir, { recursive: true, force: true });
	rmSync(agentDir, { recursive: true, force: true });
});

/** Two extension tools, one of which is loaded on demand. */
const extension: InlineExtension = {
	name: "broken-chain-tools",
	hidden: true,
	factory: (pi) => {
		pi.registerProvider(faux.provider);
		for (const name of ["kept_tool", "on_demand"]) {
			pi.registerTool({
				name,
				label: name,
				description: `The ${name} tool.`,
				parameters: Type.Object({}),
				exposure: name === "on_demand" ? "deferred" : "direct",
				execute: async () => ({ content: [], details: undefined }),
			});
		}
	},
};

/** The rollover workflow itself, loaded as pi loads an extension. */
const workflow: InlineExtension = {
	name: "rollover-workflow",
	hidden: true,
	factory: rolloverWorkflow,
};

/** A pi session over `sessions`, its extensions started when `start` is set. */
async function open(
	sessions: SessionManager,
	options: { start?: boolean } = {},
): Promise<AgentSession> {
	const services = await createAgentSessionServices({
		cwd: dir,
		agentDir,
		resourceLoaderOptions: {
			noExtensions: true,
			extensionFactories: options.start ? [extension, workflow] : [extension],
			noSkills: true,
			noContextFiles: true,
			noPromptTemplates: true,
		},
	});
	const { session } = await createAgentSessionFromServices({
		services,
		sessionManager: sessions,
		model: faux.getModel(),
	});
	if (options.start) await session.bindExtensions({});
	return session;
}

/** One turn, so pi records the tools it declared. */
async function turn(session: AgentSession, text: string): Promise<void> {
	faux.appendResponses([fauxAssistantMessage(`answer to ${text}`)]);
	await session.prompt(text);
}

/**
 * A session that declared its tools, ran on, loaded one tool, put it
 * down and ran on again, written to disk by pi. Returns its log's path.
 */
async function written(): Promise<string> {
	const sessions = SessionManager.create(dir, dir);
	const session = await open(sessions);
	await turn(session, "first");
	await turn(session, "second");
	session.setActiveToolsByName([...session.getActiveToolNames(), "on_demand"]);
	await turn(session, "third");
	session.setActiveToolsByName(
		session.getActiveToolNames().filter((name) => name !== "on_demand"),
	);
	await turn(session, "fourth");
	session.dispose();
	return sessions.getSessionFile() ?? "";
}

/**
 * The log with the line that asked "second" run into the one after it,
 * as two writes at once leave them: neither parses, so the entry the
 * later lines hang from is gone.
 */
function torn(path: string): SessionManager {
	const lines = readFileSync(path, "utf8").trimEnd().split("\n");
	const at = lines.findIndex((line) => line.includes('"second"'));
	if (at === -1) throw new Error("expected the line asking second");
	const half = (lines[at] ?? "").slice(0, 40);
	lines.splice(at, 1, half);
	writeFileSync(path, `${lines.join("\n")}\n`);
	return SessionManager.open(path);
}

describe("a log that lost an entry, resumed by pi", () => {
	it("ends its branch where the entry was", async () => {
		const whole = await written();

		expect(missingParent(SessionManager.open(whole).getBranch())).toBe(
			undefined,
		);
		expect(missingParent(torn(whole).getBranch())).toEqual(
			expect.stringMatching(/\S/),
		);
	});

	// The fault itself, as pi leaves it: held so the mend is known to
	// be needed for as long as pi replays this way.
	it("comes back without its built-in tools", async () => {
		const restarted = await open(torn(await written()));

		for (const name of BUILT_IN) {
			expect(restarted.getActiveToolNames()).not.toContain(name);
		}
		restarted.dispose();
	});

	it("gets them back when the workflow starts on it", async () => {
		const restarted = await open(torn(await written()), { start: true });

		expect(restarted.getActiveToolNames()).toEqual(
			expect.arrayContaining([...BUILT_IN, "kept_tool"]),
		);
		restarted.dispose();
	});

	// It was loaded and put down after the break, so the log says both.
	it("leaves down a tool loaded and put down where the log can still be read", async () => {
		const path = await written();
		const lines = readFileSync(path, "utf8").trimEnd().split("\n");
		const session = await open(torn(path), { start: true });

		expect(
			lines.filter((line) => line.includes('"name":"on_demand"')).length,
			"the log says the tool was loaded and put down",
		).toBe(2);
		expect(session.getActiveToolNames()).not.toContain("on_demand");
		session.dispose();
	});

	it("says in the log which tools it gave back and the parent it could not find", async () => {
		const sessions = torn(await written());
		const missing = missingParent(sessions.getBranch());
		const restarted = await open(sessions, { start: true });

		const said = sessions
			.getBranch()
			.filter(
				(entry) =>
					entry.type === "custom" && entry.customType === TOOLS_GIVEN_BACK,
			)
			.map((entry) => (entry as { data?: unknown }).data);
		expect(said).toEqual([
			{ tools: expect.arrayContaining(BUILT_IN), missingParent: missing },
		]);
		restarted.dispose();
	});

	it("leaves a whole log's tools as pi set them", async () => {
		const path = await written();
		const plain = await open(SessionManager.open(path));
		const started = await open(SessionManager.open(path), { start: true });

		expect([...started.getActiveToolNames()].sort()).toEqual(
			[...plain.getActiveToolNames()].sort(),
		);
		plain.dispose();
		started.dispose();
	});
});

/** A stand-in for pi with `registered` tools, `active` of them declared. */
function standIn(
	registered: Array<{ name: string; exposure: string }>,
	active: string[],
	branch: unknown[],
) {
	let declared = [...active];
	const entries: Array<{ type: string; data: unknown }> = [];
	const notices: string[] = [];
	const pi = {
		getAllTools: () => registered,
		getActiveTools: () => [...declared],
		setActiveTools: (names: string[]) => {
			declared = [...new Set(names)];
		},
		appendEntry: (type: string, data: unknown) => {
			entries.push({ type, data });
		},
	} as unknown as Pick<
		ExtensionAPI,
		"getActiveTools" | "getAllTools" | "setActiveTools" | "appendEntry"
	>;
	const ctx = {
		sessionManager: { getBranch: () => branch },
		hasUI: true,
		ui: { notify: (text: string) => notices.push(text) },
	} as unknown as Pick<ExtensionContext, "sessionManager" | "hasUI" | "ui">;
	return { pi, ctx, declared: () => declared, entries, notices };
}

/** A system message entry adding and removing tools by name. */
const system = (
	id: string,
	parentId: string | null,
	added: string[],
	removed: string[] = [],
) => ({
	type: "message",
	id,
	parentId,
	message: {
		role: "system",
		toolsAdded: added.map((name) => ({ name })),
		toolsRemoved: removed.map((name) => ({ name })),
	},
});

const REGISTERED = [
	{ name: "read", exposure: "direct" },
	{ name: "bash", exposure: "direct" },
	{ name: "grep", exposure: "direct" },
	{ name: "work", exposure: "direct" },
	{ name: "browser_go", exposure: "deferred" },
	{ name: "mcp__files__list", exposure: "direct" },
	{ name: "tool_search", exposure: "model-only" },
];

describe("giving back the tools of a broken branch", () => {
	// The session of 8 December after its first start: that start's
	// run had already written the removal of what it could not read.
	const hit = [
		system("b", "gone", ["browser_go"], ["browser_go"]),
		system("c", "b", [], ["read", "bash", "work"]),
	];

	it("gives back what nothing readable added, though a start wrote its removal", () => {
		const { pi, ctx, declared, entries } = standIn(REGISTERED, [], hit);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual([
			"read",
			"bash",
			"work",
		]);
		expect(declared()).toEqual(["read", "bash", "work"]);
		expect(entries).toEqual([
			{
				type: TOOLS_GIVEN_BACK,
				data: { tools: ["read", "bash", "work"], missingParent: "gone" },
			},
		]);
	});

	it("leaves a tool pi declares only when asked, one loaded on demand and a server's", () => {
		const { pi, ctx, declared } = standIn(REGISTERED, [], hit);

		restoreToolsOfBrokenChain(pi, ctx, ["pi"]);

		for (const name of ["grep", "browser_go", "mcp__files__list"]) {
			expect(declared()).not.toContain(name);
		}
	});

	it("leaves down a tool the readable log added and then removed", () => {
		const branch = [
			system("b", "gone", ["work"]),
			system("c", "b", [], ["work"]),
		];
		const { pi, ctx, declared } = standIn(REGISTERED, ["read", "bash"], branch);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual([]);
		expect(declared()).toEqual(["read", "bash"]);
	});

	// pi writes a tool lost to the break as removed, just as it writes
	// one a start's flag took away, so where the adding is gone the two
	// read alike and the tool comes back.
	it("cannot tell a tool an earlier start put down from one the break lost", () => {
		const branch = [system("b", "gone", [], ["work"])];
		const { pi, ctx } = standIn(REGISTERED, ["read", "bash"], branch);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual(["work"]);
	});

	it("says once in the window what it gave back and why", () => {
		const { pi, ctx, notices } = standIn(REGISTERED, [], hit);

		restoreToolsOfBrokenChain(pi, ctx, ["pi"]);

		expect(notices).toEqual([
			"Gave back read, bash, work: this session's log has lost an entry, so its start could not read which tools it had.",
		]);
	});

	it("does nothing on a branch that reaches its first entry", () => {
		const whole = [system("a", null, []), system("b", "a", [], ["read"])];
		const { pi, ctx, declared, entries } = standIn(REGISTERED, [], whole);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual([]);
		expect(declared()).toEqual([]);
		expect(entries).toEqual([]);
	});

	it.each([
		["--tools", ["pi", "--tools", "-bash"]],
		["-t", ["pi", "-t", "read"]],
		["--no-tools", ["pi", "--no-tools"]],
		["-nt", ["pi", "-nt"]],
		["--no-builtin-tools", ["pi", "--no-builtin-tools"]],
		["-nbt", ["pi", "-nbt"]],
		["--exclude-tools", ["pi", "--exclude-tools", "bash"]],
		["-xt", ["pi", "-xt", "bash"]],
	])(
		"leaves a start that names its tools with %s as it asked",
		(_flag, argv) => {
			const { pi, ctx, declared } = standIn(REGISTERED, [], hit);

			expect(namesItsTools(argv), "the flag names its tools").toBe(true);
			expect(restoreToolsOfBrokenChain(pi, ctx, argv)).toEqual([]);
			expect(declared()).toEqual([]);
		},
	);

	it("reads no flag in a start that names a session and a model alone", () => {
		expect(
			namesItsTools(["pi", "--session", "abc", "--model", "one/two"]),
			"no flag names its tools",
		).toBe(false);
	});
});

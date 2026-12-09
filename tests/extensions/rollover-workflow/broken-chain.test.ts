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
import {
	holdKeptHistory,
	leftOutOf,
} from "../../../host/engine/kept-history.ts";
import { typesLeftInParentLog } from "../../../lib/internal/session/rollover.ts";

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

/** Put a variable back as it was, taking it away where it was unset. */
function putBack(name: string, value: string | undefined): void {
	if (value === undefined) delete process.env[name];
	else process.env[name] = value;
}

afterEach(() => {
	putBack("PI_CODING_AGENT_DIR", saved.agent);
	putBack("PI_OFFLINE", saved.offline);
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
 * The log with the line that asked "second" cut short and run into the
 * one after it, as a write that stopped part way leaves them: the one
 * line they make does not parse, so both entries are gone, and with
 * them the entry the later lines hang from.
 */
function tear(path: string): void {
	const lines = readFileSync(path, "utf8").trimEnd().split("\n");
	const at = lines.findIndex((line) => line.includes('"second"'));
	if (at === -1) throw new Error("expected the line asking second");
	const cut = (lines[at] ?? "").slice(0, 40);
	lines.splice(at, 2, `${cut}${lines[at + 1] ?? ""}`);
	writeFileSync(path, `${lines.join("\n")}\n`);
}

/** The torn log, opened as pi opens one. */
function torn(path: string): SessionManager {
	tear(path);
	return SessionManager.open(path);
}

/** What each record of tools given back on `sessions`' branch says. */
function givenBack(sessions: SessionManager): unknown[] {
	return sessions
		.getBranch()
		.filter(
			(entry) =>
				entry.type === "custom" && entry.customType === TOOLS_GIVEN_BACK,
		)
		.map((entry) => (entry as { data?: unknown }).data);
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

	// pi declares an extension's tool that nothing it reads names, as
	// one registered since, so the break never costs a session those.
	it("keeps an extension's tool through the break by pi's own doing", async () => {
		const restarted = await open(torn(await written()));

		expect(restarted.getActiveToolNames()).toContain("kept_tool");
		restarted.dispose();
	});

	it("gets them back when the workflow starts on it", async () => {
		const restarted = await open(torn(await written()), { start: true });

		expect(restarted.getActiveToolNames()).toEqual(
			expect.arrayContaining([...BUILT_IN, "kept_tool"]),
		);
		restarted.dispose();
	});

	// It was picked up and put down after the break, so the log says
	// both, and what it says last stands.
	it("leaves down a built-in tool picked up and put down where the log can still be read", async () => {
		const path = await written();
		tear(path);
		const before = await open(SessionManager.open(path));
		before.setActiveToolsByName([...before.getActiveToolNames(), "bash"]);
		await turn(before, "fifth");
		before.setActiveToolsByName(
			before.getActiveToolNames().filter((name) => name !== "bash"),
		);
		await turn(before, "sixth");
		before.dispose();

		const sessions = SessionManager.open(path);
		const restarted = await open(sessions, { start: true });

		expect(restarted.getActiveToolNames()).not.toContain("bash");
		expect(givenBack(sessions)).toEqual([
			{
				tools: ["read", "edit", "write"],
				missingParent: expect.stringMatching(/\S/),
			},
		]);
		restarted.dispose();
	});

	it("says in the log exactly which tools it gave back and the parent it could not find", async () => {
		const sessions = torn(await written());
		const missing = missingParent(sessions.getBranch());
		const restarted = await open(sessions, { start: true });

		expect(givenBack(sessions)).toEqual([
			{ tools: BUILT_IN, missingParent: missing },
		]);
		restarted.dispose();
	});

	// The round on the mend: a tool put down after the break has only
	// its removal left in the log, and was given back with the rest.
	it("leaves down an extension's tool put down after the break", async () => {
		const sessions = SessionManager.create(dir, dir);
		const session = await open(sessions);
		await turn(session, "first");
		await turn(session, "second");
		session.setActiveToolsByName(
			session.getActiveToolNames().filter((name) => name !== "kept_tool"),
		);
		await turn(session, "third");
		session.dispose();
		const path = fileOf(sessions);
		tear(path);
		const plain = await open(SessionManager.open(path));
		const reopened = SessionManager.open(path);

		const restarted = await open(reopened, { start: true });

		expect(
			plain.getActiveToolNames(),
			"pi itself leaves it down",
		).not.toContain("kept_tool");
		expect(restarted.getActiveToolNames()).not.toContain("kept_tool");
		expect(givenBack(reopened)).toEqual([
			{ tools: BUILT_IN, missingParent: expect.stringMatching(/\S/) },
		]);
		plain.dispose();
		restarted.dispose();
	});

	// The session of 8 December itself: its first start after the break
	// ran without the mend, so that run wrote the tools as removed.
	it("gives them back to a log whose first start after the break wrote them removed", async () => {
		const path = await written();
		tear(path);
		const first = await open(SessionManager.open(path));
		await turn(first, "fifth");
		first.dispose();

		const restarted = await open(SessionManager.open(path), { start: true });

		expect(restarted.getActiveToolNames()).toEqual(
			expect.arrayContaining(BUILT_IN),
		);
		restarted.dispose();
	});

	it("lasts: once a run has written them, a later start has them with no mend", async () => {
		const path = await written();
		const mended = await open(torn(path), { start: true });
		await turn(mended, "fifth");
		mended.dispose();

		const plain = await open(SessionManager.open(path));

		expect(plain.getActiveToolNames()).toEqual(
			expect.arrayContaining(BUILT_IN),
		);
		plain.dispose();
	});

	it("says it once: a later start on the mended log writes no second record", async () => {
		const path = await written();
		const mended = await open(torn(path), { start: true });
		await turn(mended, "fifth");
		mended.dispose();

		const sessions = SessionManager.open(path);
		const again = await open(sessions, { start: true });

		expect(givenBack(sessions).length).toBe(1);
		expect(again.getActiveToolNames()).toEqual(
			expect.arrayContaining(BUILT_IN),
		);
		again.dispose();
	});

	// No run wrote the tools between the two starts, so the second
	// gives them back again, and the record it would write is there.
	it("gives them back again at a start no run came before, writing no second record", async () => {
		const path = await written();
		const first = await open(torn(path), { start: true });
		first.dispose();

		const sessions = SessionManager.open(path);
		const again = await open(sessions, { start: true });

		expect(again.getActiveToolNames()).toEqual(
			expect.arrayContaining(BUILT_IN),
		);
		expect(givenBack(sessions).length).toBe(1);
		again.dispose();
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

	// A whole log's first message says what it began with, so a tool
	// it began without is no loss: only a break is mended.
	it("leaves down a built-in tool a whole log began without", async () => {
		const sessions = SessionManager.create(dir, dir);
		const began = await open(sessions);
		began.setActiveToolsByName(
			began.getActiveToolNames().filter((name) => name !== "bash"),
		);
		await turn(began, "first");
		await turn(began, "second");
		began.dispose();

		const started = await open(SessionManager.open(fileOf(sessions)), {
			start: true,
		});

		expect(started.getActiveToolNames()).not.toContain("bash");
		expect(started.getActiveToolNames()).toContain("read");
		started.dispose();
	});

	// A host holds a compacted log as a shorter view chained afresh,
	// which read a torn log as whole, so nothing was given back there.
	it("gets them back in a host, which holds only what a compaction kept", async () => {
		const path = await written();
		const whole = SessionManager.open(path);
		const fourth = whole
			.getBranch()
			.find(
				(entry) =>
					entry.type === "message" &&
					entry.message.role === "user" &&
					JSON.stringify(entry.message.content).includes("fourth"),
			);
		whole.appendCompaction("what came before", fourth?.id ?? "", 1000);
		const after = await open(whole);
		await turn(after, "fifth");
		after.dispose();
		tear(path);

		const held = holdKeptHistory(SessionManager.open(path));
		const restarted = await open(held, { start: true });

		expect(leftOutOf(held), "the host holds its shorter view").toBeDefined();
		expect(restarted.getActiveToolNames()).toEqual(
			expect.arrayContaining(BUILT_IN),
		);
		restarted.dispose();
	});

	it("names its record as one a rollover leaves in the parent log", async () => {
		const started = await open(torn(await written()), { start: true });

		expect(
			typesLeftInParentLog().has(TOOLS_GIVEN_BACK),
			"nothing reads the record back, so no fresh log carries it",
		).toBe(true);
		started.dispose();
	});
});

/** The file pi writes `sessions` to. */
function fileOf(sessions: SessionManager): string {
	const file = sessions.getSessionFile();
	if (!file) throw new Error("pi named no file");
	return file;
}

/** A stand-in for pi with `registered` tools, `active` of them declared. */
function standIn(
	registered: Array<{ name: string; exposure: string }>,
	active: string[],
	branch: unknown[],
	unwritable = false,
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
			if (unwritable) throw new Error("ENOSPC: no space left on device");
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
	{ name: "edit", exposure: "direct" },
	{ name: "write", exposure: "direct" },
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
		system("c", "b", [], ["read", "bash", "edit", "write"]),
	];
	const FOUR = ["read", "bash", "edit", "write"];

	it("gives back the four a fresh session declares, though a start wrote their removal", () => {
		const { pi, ctx, declared, entries } = standIn(REGISTERED, ["work"], hit);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual(FOUR);
		expect(declared()).toEqual(["work", ...FOUR]);
		expect(entries).toEqual([
			{ type: TOOLS_GIVEN_BACK, data: { tools: FOUR, missingParent: "gone" } },
		]);
	});

	// pi declares an extension's tool nothing readable names, so one
	// that is down was put down, and only its removal may be left.
	it("leaves every other tool as the start set it: an extension's, one loaded on demand, a server's", () => {
		const branch = [...hit, system("d", "c", [], ["work"])];
		const { pi, ctx, declared } = standIn(REGISTERED, [], branch);

		restoreToolsOfBrokenChain(pi, ctx, ["pi"]);

		expect(declared()).toEqual(FOUR);
	});

	it("gives back none that this start does not register", () => {
		const registered = REGISTERED.filter((tool) => tool.name !== "bash");
		const { pi, ctx } = standIn(registered, [], hit);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual([
			"read",
			"edit",
			"write",
		]);
	});

	it("leaves down one of the four the readable log added and then removed", () => {
		const branch = [
			system("b", "gone", ["bash"]),
			system("c", "b", [], ["bash"]),
		];
		const { pi, ctx, declared } = standIn(
			REGISTERED,
			["read", "edit", "write"],
			branch,
		);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual([]);
		expect(declared()).toEqual(["read", "edit", "write"]);
	});

	// pi writes a tool lost to the break as removed, just as it writes
	// one a start's flag took away, so where the adding is gone the two
	// read alike and the tool comes back.
	it("cannot tell one of the four an earlier start put down from one the break lost", () => {
		const branch = [system("b", "gone", [], ["bash"])];
		const { pi, ctx } = standIn(REGISTERED, ["read", "edit", "write"], branch);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual(["bash"]);
	});

	it("says in the window what it gave back and why", () => {
		const { pi, ctx, notices } = standIn(REGISTERED, [], hit);

		restoreToolsOfBrokenChain(pi, ctx, ["pi"]);

		expect(notices).toEqual([
			"Gave back read, bash, edit, write: this session's log has lost an entry, so its start could not read which tools it had.",
		]);
	});

	// A full disk tore the log of 8 December, and the same disk would
	// refuse the record: the tools and the notice must not wait on it.
	it("gives back and says so though its record can't be written", () => {
		const { pi, ctx, declared, notices } = standIn(REGISTERED, [], hit, true);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual(FOUR);
		expect(declared()).toEqual(FOUR);
		expect(notices.length).toBe(1);
	});

	it("writes no second record where the branch holds one saying the same", () => {
		const branch = [
			...hit,
			{
				type: "custom",
				id: "d",
				parentId: "c",
				customType: TOOLS_GIVEN_BACK,
				data: { tools: FOUR, missingParent: "gone" },
			},
		];
		const { pi, ctx, declared, entries } = standIn(REGISTERED, [], branch);

		expect(restoreToolsOfBrokenChain(pi, ctx, ["pi"])).toEqual(FOUR);
		expect(declared()).toEqual(FOUR);
		expect(entries).toEqual([]);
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

	// pi takes a tool flag's value only as the next word, and reads
	// `--tools=read` as a flag of some extension's, naming no tools.
	it("reads no flag in a spelling pi itself does not take as one", () => {
		expect(
			namesItsTools(["pi", "--tools=read", "-t=read", "--no-tools=1"]),
			"pi takes none of these as naming its tools",
		).toBe(false);
	});

	// pi never registers a tool a start excludes, so the mend can't
	// give one back, and what the flag leaves in is still mended.
	it.each([
		["--exclude-tools", ["pi", "--exclude-tools", "bash"]],
		["-xt", ["pi", "-xt", "bash"]],
	])("mends what a start with %s leaves in", (_flag, argv) => {
		const registered = REGISTERED.filter((tool) => tool.name !== "bash");
		const { pi, ctx } = standIn(registered, [], hit);

		expect(restoreToolsOfBrokenChain(pi, ctx, argv)).toEqual([
			"read",
			"edit",
			"write",
		]);
	});
});

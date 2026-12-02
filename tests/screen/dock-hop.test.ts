/**
 * Two widgets docked at once, in real pi: the hop chord reaches each of
 * them in turn and then the editor, and every footer says truthfully how
 * many presses away its keys are and where the next press goes.
 *
 * The complaint this answers: the hop only ever reached the first widget
 * that took keys, and from any widget it went straight back to the editor,
 * so with a gate and a fleet up, or two fleets, the second could never be
 * reached. Its footer said "Ctrl+Alt+N to manage" all the same.
 *
 * The real subagent extension runs here with only the supervisor
 * replaced, beside a tool that raises the real single-prompt gate.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import panelLifecycle from "../../extensions/panel-lifecycle-workflow/index.ts";
import subagentWorkflow from "../../extensions/subagent-workflow/index.ts";
import type { RunPi } from "../../lib/subagent/subagent.ts";
import { GATE_ARM_MS } from "../../lib/ui/gate/gate-dock.ts";
import { showSinglePrompt } from "../../lib/ui/prompt/prompt-single.ts";
import {
	bootPi,
	type PiSession,
	screenUntil,
	sleep,
	strip,
} from "./pi-session.ts";

vi.mock("../../lib/subagent/runpi/supervisor.ts", () => ({
	createSupervisorRunPi: () => (input: Parameters<RunPi>[0]) => runner(input),
}));

vi.setConfig({ testTimeout: 20_000 });

const HOP = "Ctrl+Alt+N";

/** A subagent the test is holding, and how to let it finish. */
interface Held {
	readonly signal: AbortSignal | undefined;
	release(): void;
}

let held: Map<string, Held>;
let runner: RunPi;
let answers: unknown[];
let pi: PiSession | undefined;
let state: string;

/** A tool that raises a gate and answers with what the gate said. */
function gateTool(api: ExtensionAPI): void {
	api.registerTool({
		name: "ask_gate",
		label: "Ask Gate",
		description: "Raises a gate.",
		parameters: Type.Object({}),
		async execute(_id, _params, _signal, _onUpdate, ctx) {
			const result = await showSinglePrompt(ctx, {
				title: "MARK-title Approve the thing?",
				content: () => ["MARK-body the thing"],
				actions: [{ key: "r", label: "Reject" }],
			});
			answers.push(result);
			return {
				content: [{ type: "text", text: "MARK-gate-result" }],
				details: {},
			};
		},
	});
}

beforeEach(() => {
	// The person's own config is not this test's to read.
	vi.stubEnv("XDG_CONFIG_HOME", "/nonexistent/fleet-dock-hop-config");
	// Each case boots a session of its own, and a fleet's run id stays
	// claimed by the session that ran it, so a ledger kept from an earlier
	// case refuses the next one's fleet.
	state = mkdtempSync(join(tmpdir(), "fleet-dock-hop-state-"));
	vi.stubEnv("XDG_STATE_HOME", state);
	held = new Map();
	answers = [];
	runner = (input) =>
		new Promise((resolve) => {
			const id = input.reviewerId ?? "unnamed";
			const finish = (exitCode: number) =>
				resolve({
					exitCode,
					finalAssistantText: `MARK-answer-${id}`,
					warnings: [],
				});
			held.set(id, { signal: input.signal, release: () => finish(0) });
			input.signal?.addEventListener("abort", () => finish(130), {
				once: true,
			});
		});
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
	for (const one of held.values()) one.release();
	await pi?.stop();
	pi = undefined;
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	rmSync(state, { recursive: true, force: true });
});

/** A fleet of `ids` under `runId`, as the model would ask for one. */
function fleet(runId: string, ids: readonly string[]) {
	return fauxToolCall("subagent", {
		runId,
		jobs: ids.map((id) => ({ id, cwd: "/tmp", userPrompt: "go" })),
	});
}

/** Boots pi and runs one message whose tool calls are `calls`. */
async function start(
	calls: ReturnType<typeof fauxToolCall>[],
	jobs: number,
	options: { rows?: number } = {},
): Promise<PiSession> {
	const session = await bootPi({
		cols: 100,
		rows: options.rows ?? 30,
		extensions: [subagentWorkflow, gateTool, panelLifecycle],
		loaded: ["subagent"],
	});
	pi = session;
	session.faux.setResponses([
		fauxAssistantMessage(calls),
		fauxAssistantMessage("MARK-after-the-message"),
	]);
	await session.prompt("go");
	await screenUntil("every subagent to start", () => held.size === jobs);
	return session;
}

/** Two fleets up at once, alpha and beta under one, gamma and delta the other. */
async function twoFleets(): Promise<PiSession> {
	const session = await start(
		[fleet("one", ["alpha", "beta"]), fleet("two", ["gamma", "delta"])],
		4,
	);
	await screenUntil(
		"both boards",
		async () => (await boardsOnScreen(session)) === 2,
	);
	return session;
}

/**
 * How many fleet boards the screen shows, by their title rules: a fleet's
 * result card carries the same title without the rule.
 */
async function boardsOnScreen(session: PiSession): Promise<number> {
	const rows = (await session.viewport()).map(strip);
	return rows.filter((row) => row.startsWith("\u2500\u2500 Subagent Fleet"))
		.length;
}

/** The screen as plain text, one string. */
async function screen(session: PiSession): Promise<string> {
	return (await session.viewport()).map(strip).join("\n");
}

/** Which subagents have been told to stop. */
function stopped(): string[] {
	return [...held.entries()]
		.filter(([, one]) => one.signal?.aborted === true)
		.map(([id]) => id)
		.sort();
}

describe("two fleets up at once", () => {
	it("reaches each board in turn, then the editor", async () => {
		const session = await twoFleets();

		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the first hop takes the keys to the first board",
		).toBe(false);
		await session.key("r");
		await screenUntil("the first board's r", () => stopped().length === 1);

		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the second hop takes the keys to the second board",
		).toBe(false);
		await session.key("r");
		await screenUntil("the second board's r", () => stopped().length === 2);

		// The first row of each board, one from either fleet.
		expect(stopped()).toEqual(["alpha", "gamma"]);
		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the third hop gives the keys back to the editor",
		).toBe(true);
		await session.type("x");
		expect(session.editorText()).toBe("x");
	});

	it("says from the editor how many presses away each board is", async () => {
		const session = await twoFleets();

		const shown = await screen(session);
		expect(shown).toContain(`${HOP} to manage`);
		expect(shown).toContain(`${HOP} twice to manage`);
	});

	it("says on the first board that the chord goes on to the next", async () => {
		const session = await twoFleets();

		await session.key("ctrl+alt+n");

		const shown = await screen(session);
		expect(shown).toContain(`${HOP} to the fleet`);
		expect(shown).not.toContain("back to the editor");
		// The second board's alone: the first has the keys, so its title
		// says nothing about reaching them.
		expect(shown.split(`${HOP} to manage`).length - 1).toBe(1);
		expect(shown).not.toContain("twice");
	});

	it("says on the last board that the chord goes back to the editor", async () => {
		const session = await twoFleets();

		await session.key("ctrl+alt+n");
		await session.key("ctrl+alt+n");

		const shown = await screen(session);
		expect(shown).toContain(`${HOP} back to the editor`);
		expect(shown).toContain(`${HOP} twice to manage`);
	});

	it("gives the editor back when the board with the keys finishes", async () => {
		const session = await twoFleets();
		await session.key("ctrl+alt+n");
		await session.key("r");
		await screenUntil("the first board's r", () => stopped().length === 1);
		const first = stopped()[0] === "alpha" ? "one" : "two";
		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the hop takes the keys to the other board",
		).toBe(false);

		for (const id of first === "one" ? ["gamma", "delta"] : ["alpha", "beta"])
			held.get(id)?.release();
		await screenUntil(
			"its board to go",
			async () => (await boardsOnScreen(session)) === 1,
		);

		expect(
			session.editorFocused(),
			"the editor has the keys once the board holding them is gone",
		).toBe(true);
		await session.type("x");
		expect(session.editorText()).toBe("x");
	});

	it("cancels only the second fleet on its Escape, handing the editor back", async () => {
		const session = await twoFleets();
		await session.key("ctrl+alt+n");
		await session.key("ctrl+alt+n");

		await session.key("escape");
		await screenUntil("a fleet to stop", () => stopped().length === 2);

		const [one, other] = stopped();
		expect([one, other]).toSatisfy(
			(both: string[]) =>
				both.join() === "alpha,beta" || both.join() === "delta,gamma",
		);
		expect(
			session.editorFocused(),
			"Escape on the second board hands the editor back",
		).toBe(true);
		expect(
			session.runtime.session.isStreaming,
			"the turn goes on after Escape cancels the fleet",
		).toBe(true);
	});

	it("passes Ctrl+C through to pi from the second board", async () => {
		const session = await twoFleets();
		await session.type("a draft");
		await session.key("ctrl+alt+n");
		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"two hops take the keys to the second board",
		).toBe(false);

		await session.key("ctrl+c");

		expect(session.editorText()).toBe("");
		expect(stopped()).toEqual([]);
	});

	it("gives the editor back from the second board when the session is replaced", async () => {
		const session = await twoFleets();
		await session.key("ctrl+alt+n");
		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"two hops take the keys to the second board",
		).toBe(false);

		await session.runtime.newSession();
		await screenUntil(
			"the boards to go",
			async () => (await boardsOnScreen(session)) === 0,
		);

		await session.type("x");
		expect(session.editorText()).toBe("x");
	});

	it("shares the room rather than forcing pi to redraw the transcript", async () => {
		const one = Array.from({ length: 8 }, (_, i) => `one-${i}`);
		const two = Array.from({ length: 8 }, (_, i) => `two-${i}`);
		const session = await start([fleet("one", one), fleet("two", two)], 16, {
			rows: 20,
		});
		await screenUntil(
			"a board",
			async () => (await boardsOnScreen(session)) >= 1,
		);

		session.mark("ticking");
		for (const [index, id] of [...one, ...two].entries()) {
			if (index % 2 === 0) held.get(id)?.release();
			await sleep(20);
		}

		const verdict = await session.verdict();
		expect(verdict.redrawsAt.filter((at) => at.startsWith("ticking"))).toEqual(
			[],
		);
		expect(verdict.desync).toEqual([]);
	});
});

describe("a gate up beside a fleet", () => {
	async function gateAndFleet(): Promise<PiSession> {
		const session = await start(
			[fleet("one", ["alpha", "beta"]), fauxToolCall("ask_gate", {})],
			2,
		);
		await screenUntil(
			"the gate",
			async () => (await session.inBuffer("MARK-title")) > 0,
		);
		await screenUntil("the gate to take focus", () => !session.editorFocused());
		await sleep(GATE_ARM_MS + 50);
		return session;
	}

	it("says on the gate that the chord goes on to the fleet", async () => {
		const session = await gateAndFleet();

		const shown = await screen(session);
		expect(shown).toContain(`${HOP} fleet`);
		expect(shown).not.toContain(`${HOP} editor`);
		expect(shown).toContain(`${HOP} to manage`);
	});

	it("reaches the fleet from the gate, then the editor, then the gate", async () => {
		const session = await gateAndFleet();

		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the hop from the gate takes the keys to the fleet",
		).toBe(false);
		await session.key("r");
		await screenUntil("the board's r", () => stopped().length === 1);
		expect(stopped()).toEqual(["alpha"]);
		expect(await screen(session)).toContain(`${HOP} twice back to this`);

		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the hop from the fleet gives the keys to the editor",
		).toBe(true);
		expect(await screen(session)).toContain(`${HOP} back to this`);
		expect(await screen(session)).not.toContain("twice");

		await session.key("ctrl+alt+n");
		expect(
			session.editorFocused(),
			"the hop from the editor takes the keys back to the gate",
		).toBe(false);
		await session.key("enter");
		await screenUntil("the gate to answer", () => answers.length === 1);
		expect(answers).toEqual([{ type: "action", key: "__enter__" }]);
	});
});

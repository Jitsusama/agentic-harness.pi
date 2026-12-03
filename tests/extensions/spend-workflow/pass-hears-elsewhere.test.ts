/**
 * A spend pass hearing other machines, through the extension itself.
 *
 * The pass reads this machine's logs and then takes what sessions on
 * other machines say of themselves from the mesh's presences. A
 * hearing that fails must cost only that: the pass still read the
 * logs, and its keeper would otherwise say it hadn't.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import spendWorkflow from "../../../extensions/spend-workflow/index.ts";
import { cleanupSessionResults } from "../../../lib/core/result/location.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { noUsage } from "../../../lib/mesh/usage.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";
import { resultSession } from "../../support/result-session.ts";

/** Why the presence folder can't be listed, while a test says it can't. */
const folder = vi.hoisted(() => ({
	unreadable: undefined as string | undefined,
}));

vi.mock("../../../lib/mesh/presence.ts", async (original) => {
	const real = await original<typeof import("../../../lib/mesh/presence.ts")>();
	return {
		...real,
		createPresences: (dir: string) => {
			const presences = real.createPresences(dir);
			return {
				...presences,
				listed: async () => {
					if (folder.unreadable) throw new Error(folder.unreadable);
					return await presences.listed();
				},
			};
		},
	};
});

const ctx = resultSession();
const saved = {
	agent: process.env.PI_CODING_AGENT_DIR,
	state: process.env.XDG_STATE_HOME,
};
let dir: string;
let pi: FakePi;

function restore(
	name: "PI_CODING_AGENT_DIR" | "XDG_STATE_HOME",
	value?: string,
) {
	if (value === undefined) delete process.env[name];
	else process.env[name] = value;
}

/** A session on another machine, saying what it took today. */
async function aSessionElsewhere(): Promise<void> {
	const presences = createPresences(
		join(stateDir("mesh-workflow"), "presence"),
	);
	presences.publish({
		session: "far",
		addresses: ["FARFARXX"],
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		at: "2026-12-03T19:00:00.000Z",
		owner: { pid: 100, startedAt: 1 },
		machine: "room-a",
		usage: {
			...noUsage("2026-12-03"),
			turns: { today: 7 },
			"pi.cost.usd": { today: 2.5 },
		},
	});
	await presences.settle();
}

/** What the spend tool answers, asked for its report. */
async function report(): Promise<string> {
	const tool = pi.recorded.tools.find((one) => one.name === "spend");
	if (!tool) throw new Error("the spend tool was not registered");
	const answer = await tool.execute(
		"a",
		{},
		undefined,
		undefined,
		ctx as never,
	);
	const said = answer.content[0];
	return said?.type === "text" ? said.text : "";
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "spend-hears-"));
	process.env.PI_CODING_AGENT_DIR = join(dir, "agent");
	process.env.XDG_STATE_HOME = join(dir, "state");
	mkdirSync(join(dir, "agent", "sessions"), { recursive: true });
	folder.unreadable = undefined;
	pi = fakePi();
	spendWorkflow(pi);
});

afterEach(async () => {
	for (const handler of pi.recorded.handlers.get("session_shutdown") ?? []) {
		await handler({}, {});
	}
	cleanupSessionResults(ctx);
	restore("PI_CODING_AGENT_DIR", saved.agent);
	restore("XDG_STATE_HOME", saved.state);
	rmSync(dir, { recursive: true, force: true });
});

describe("a spend report after its pass", () => {
	it("says what a session on another machine took", async () => {
		await aSessionElsewhere();

		const said = await report();

		expect(said).toContain("On other machines: $2.50 over 7 turns");
		expect(said).toContain("room-a");
	});

	it("says nothing of other machines where none has a session", async () => {
		const said = await report();

		expect(said).not.toContain("other machines");
	});

	it("still answers when other machines can't be heard, saying why", async () => {
		await aSessionElsewhere();
		folder.unreadable = "the folder went away";

		const said = await report();

		expect(said).toContain(
			"Other machines weren't heard this pass (the folder went away)",
		);
		expect(said).not.toContain("On other machines:");
	});

	it("says no longer that they weren't heard once a pass hears them", async () => {
		await aSessionElsewhere();
		folder.unreadable = "the folder went away";
		await report();
		folder.unreadable = undefined;

		const said = await report();

		expect(said).toContain("On other machines: $2.50 over 7 turns");
		expect(said).not.toContain("weren't heard");
	});
});

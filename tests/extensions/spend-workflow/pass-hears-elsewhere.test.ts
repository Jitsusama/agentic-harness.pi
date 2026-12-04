/**
 * A spend pass hearing other machines, through the extension itself.
 *
 * The pass reads this machine's logs and then takes what sessions on
 * other machines say of themselves from the mesh's presences. A
 * hearing that fails must cost only that: the pass still read the
 * logs, and its keeper would otherwise say it hadn't. It fails here
 * as it does on a machine: a file stands where the presence folder
 * goes, which no account can list.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import spendWorkflow from "../../../extensions/spend-workflow/index.ts";
import {
	claimLease,
	stampedPass,
} from "../../../extensions/spend-workflow/keeper.ts";
import { cleanupSessionResults } from "../../../lib/core/result/location.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { noUsage } from "../../../lib/mesh/usage.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";
import { resultSession } from "../../support/result-session.ts";

const ctx = resultSession();
const saved = {
	agent: process.env.PI_CODING_AGENT_DIR,
	state: process.env.XDG_STATE_HOME,
};
let dir: string;
let pi: FakePi;
/** Every load of the extension a test made, to end each as it ends. */
let loads: FakePi[];

/** One more session's load of the extension, on the same machine. */
function anotherLoad(): FakePi {
	const load = fakePi();
	spendWorkflow(load);
	loads.push(load);
	return load;
}

/** Where the mesh keeps its presences. */
function presenceFolder(): string {
	return join(stateDir("mesh-workflow"), "presence");
}

/** Stand a file where the presence folder goes, so no read lists it. */
function aPresenceFolderNoneCanRead(): void {
	mkdirSync(dirname(presenceFolder()), { recursive: true });
	writeFileSync(presenceFolder(), "");
}

/** Run `asked` while another session's pass holds the ledger. */
async function whileAnotherPassHolds<T>(asked: () => Promise<T>): Promise<T> {
	const observability = stateDir("observability");
	mkdirSync(observability, { recursive: true });
	const release = claimLease(observability);
	if (!release) throw new Error("the ledger's lease was already held");
	try {
		return await asked();
	} finally {
		release();
	}
}

function restore(
	name: "PI_CODING_AGENT_DIR" | "XDG_STATE_HOME",
	value?: string,
) {
	if (value === undefined) delete process.env[name];
	else process.env[name] = value;
}

/** A session on another machine, saying what it took today. */
async function aSessionElsewhere(): Promise<void> {
	const presences = createPresences(presenceFolder());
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

/** What the spend tool answers, asked for its report in one load. */
async function report(load = pi): Promise<string> {
	const tool = load.recorded.tools.find((one) => one.name === "spend");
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
	loads = [];
	pi = anotherLoad();
});

afterEach(async () => {
	for (const load of loads) {
		const ending = load.recorded.handlers.get("session_shutdown") ?? [];
		for (const handler of ending) await handler({}, {});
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
		aPresenceFolderNoneCanRead();

		const said = await report();

		expect(said).toContain(
			"Other machines weren't heard on the last pass that listened for them (ENOTDIR: not a directory",
		);
		expect(said).not.toContain("On other machines:");
		expect(said).toContain("$0.00 over 0 turns");
	});

	it("says no longer that they weren't heard once a pass hears them", async () => {
		aPresenceFolderNoneCanRead();
		await report();
		rmSync(presenceFolder());
		await aSessionElsewhere();

		const said = await report();

		expect(said).toContain("On other machines: $2.50 over 7 turns");
		expect(said).not.toContain("weren't heard");
	});

	it("says what another session's pass couldn't hear", async () => {
		aPresenceFolderNoneCanRead();
		await report();
		const other = anotherLoad();

		const said = await whileAnotherPassHolds(() => report(other));

		expect(said).toContain("Another pass");
		expect(said).toContain(
			"Other machines weren't heard on the last pass that listened for them (ENOTDIR: not a directory",
		);
	});

	// The round on #2720, A.
	it("goes on saying they weren't heard after a pass that never listened for them", async () => {
		aPresenceFolderNoneCanRead();
		await report();
		// As the daily measure's pass ends: it read the logs and heard nobody.
		await stampedPass(stateDir("observability"), "measure", async () => ({
			files: 0,
			scanned: 0,
			skipped: 0,
			lines: 0,
			unparseable: 0,
			inserted: 0,
			duplicates: 0,
			insertedCalls: 0,
			duplicateCalls: 0,
			insertedDropped: 0,
			resumed: 0,
			refused: [],
			seconds: 0,
		}));

		const said = await whileAnotherPassHolds(() => report());

		expect(said).toContain("Another pass");
		expect(said).toContain(
			"Other machines weren't heard on the last pass that listened for them (ENOTDIR: not a directory",
		);
	});

	it("says no longer what its own pass couldn't hear once another's heard them", async () => {
		aPresenceFolderNoneCanRead();
		await report();
		rmSync(presenceFolder());
		await aSessionElsewhere();
		await report(anotherLoad());

		const said = await whileAnotherPassHolds(() => report());

		expect(said).toContain("Another pass");
		expect(said).toContain("On other machines: $2.50 over 7 turns");
		expect(said).not.toContain("weren't heard");
	});
});

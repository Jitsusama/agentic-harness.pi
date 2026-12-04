import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
	type ExtensionContext,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import observabilityWorkflow from "../../../extensions/observability-workflow/index.ts";
import { recordRunEverywhere } from "../../../lib/core/observability/recorder.ts";
import type { RunRecord } from "../../../lib/core/observability/types.ts";
import { cleanupSessionResults } from "../../../lib/core/result/index.ts";
import { sharedRunsPath } from "../../../lib/internal/carry/shared-runs.ts";
import { dataDir } from "../../../lib/internal/paths.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";
import { until } from "../../support/until.ts";

const QUEST = "QEST-20261204-RUNS04";
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

/** A subagent's row of the run `runId`, costing `cost`. */
function run(runId: string, subagentId: string, cost: number): RunRecord {
	return {
		runId,
		subagentId,
		kind: "council",
		model: "m",
		persona: "p",
		verifyOutcome: "passed",
		retriesToValid: 0,
		warningCount: 0,
		exitCode: 0,
		tokens: ZERO,
		cost: { ...ZERO, total: cost },
		startedAt: 1000,
		thinkingLevel: null,
		subagentSessionIds: null,
	};
}

let root: string;
let questDir: string;
let pi: FakePi;
let ctx: ExtensionContext;
/** The session's log, to move it onto another quest. */
let session: SessionManager;
beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "runs-wiring-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	vi.stubEnv("XDG_CONFIG_HOME", join(root, "config"));
	vi.stubEnv("MYCELIUM_REALM", "");
	mkdirSync(join(root, "state", "mycelium"), { recursive: true });
	writeFileSync(join(root, "state", "mycelium", "machine"), "room-4\n");
	questDir = join(dataDir("quest-workflow"), "quests", QUEST);
	mkdirSync(questDir, { recursive: true });
	writeFileSync(join(questDir, "README.md"), "# A Quest\n");
	const sessionManager = SessionManager.inMemory(root);
	session = sessionManager;
	sessionManager.appendCustomEntry("quest-workflow", { questId: QUEST });
	ctx = { cwd: root, sessionManager } as unknown as ExtensionContext;
	pi = fakePi();
	observabilityWorkflow(pi);
	for (const start of pi.recorded.handlers.get("session_start") ?? []) {
		await start({}, ctx);
	}
});
afterEach(async () => {
	for (const stop of pi.recorded.handlers.get("session_shutdown") ?? []) {
		await stop({}, ctx);
	}
	cleanupSessionResults(ctx);
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** What `observe_runs` answers, as text. */
async function observed(params: { runId?: string }): Promise<string> {
	const tool = pi.recorded.tools.find((tool) => tool.name === "observe_runs");
	const answer = await tool?.execute(
		"call",
		params as never,
		undefined,
		undefined,
		// The tool reads a session's log and store, nothing a tool's own
		// context adds.
		ctx as never,
	);
	return (answer?.content ?? [])
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("\n");
}

/** Plants the table `machine` keeps, holding `runs`. */
function plant(machine: string, runs: readonly RunRecord[]): void {
	const path = sharedRunsPath(questDir, machine);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		JSON.stringify({
			quest: QUEST,
			machine,
			written: new Date().toISOString(),
			dropped: 0,
			runs,
		}),
	);
}

describe("a session's runs and its quest's record", () => {
	it("adds a run it records to this machine's table beside the record, stamped with its session", async () => {
		const path = sharedRunsPath(questDir, "room-4");

		recordRunEverywhere(run("council-1", "correctness", 2));
		await until("the run to be kept beside the record", () => existsSync(path));

		const kept = JSON.parse(readFileSync(path, "utf8"));
		expect(kept).toMatchObject({ quest: QUEST, machine: "room-4", dropped: 0 });
		expect(kept.runs).toHaveLength(1);
		expect(kept.runs[0]).toMatchObject({
			runId: "council-1",
			subagentId: "correctness",
			sessionId: ctx.sessionManager.getSessionId(),
		});
		expect(kept.runs[0]).not.toHaveProperty("cwd");
	});

	// The round on #2755, E: asked for once this machine's table had the
	// run, a session that had moved on kept it in its next quest's table.
	it("keeps a run in the table of the quest its session was on as it was recorded", async () => {
		recordRunEverywhere(run("council-1", "correctness", 2));
		session.appendCustomEntry("quest-workflow", {
			questId: "QEST-20261204-NEXT05",
		});

		await until("the run to be kept beside the record it was made on", () =>
			existsSync(sharedRunsPath(questDir, "room-4")),
		);
	});

	it("summarizes a run this machine holds from its own table, whatever another machine's file says of it", async () => {
		recordRunEverywhere(run("council-1", "correctness", 2));
		await until("the run to be kept beside the record", () =>
			existsSync(sharedRunsPath(questDir, "room-4")),
		);
		plant("optimus", [run("council-1", "planted", 99)]);

		const said = await observed({ runId: "council-1" });

		expect(said).toContain("Run council-1: 1 subagents, 1 passed, 0 failed");
		expect(said).toContain("cost $2.0000");
		expect(said).not.toContain("optimus");
	});

	it("summarizes a run only another machine holds from that machine's table, and says whose it is", async () => {
		plant("optimus", [
			run("council-home", "correctness", 3),
			run("council-home", "security", 4),
		]);

		const said = await observed({ runId: "council-home" });

		expect(said).toContain("Run council-home: 2 subagents, 2 passed, 0 failed");
		expect(said).toContain("cost $7.0000");
		expect(said).toContain(
			"As optimus's run table beside this quest's record says",
		);
	});

	it("says no run is recorded where no machine of the quest holds it", async () => {
		plant("optimus", [run("council-home", "correctness", 3)]);

		expect(await observed({ runId: "council-9" })).toBe(
			"No runs recorded for council-9.",
		);
	});

	it("says a run found nowhere may lie in what a reading left out", async () => {
		for (let at = 0; at < 9; at += 1) {
			const path = sharedRunsPath(questDir, `planted-${at}`);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, "{ no table");
		}

		expect(await observed({ runId: "council-9" })).toBe(
			"No runs recorded for council-9.\nNot all of what lies beside this quest's record was taken: 1 more file could not be read. A run not found here may be in one of them.",
		);
	});

	it("says in its digest that this machine's runs aren't reaching the record, and why", async () => {
		writeFileSync(join(questDir, "attachments"), "no folder");
		recordRunEverywhere(run("council-1", "correctness", 2));

		await until("the run to be recorded and its keeping tried", async () =>
			(await observed({})).includes("are not reaching its record"),
		);

		expect(await observed({})).toContain(
			"\n\nThis machine's runs for this quest are not reaching its record, so its other machines don't see them: the record can't be written: attachments beside the record is a link or no folder, so nothing is written through it.",
		);
	});

	it("lists what the quest's other machines keep after its own digest, apart from it", async () => {
		plant("optimus", [run("council-home", "correctness", 3)]);

		const said = await observed({});

		expect(said).toMatch(
			/^No runs recorded yet\.\n\nOn this quest's other machines, as each one's run table beside its record says/,
		);
		expect(said).toContain(
			"  - council-home: 1 subagents, 1 passed / 0 failed, $3.0000",
		);
	});
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataDir } from "../../../../../lib/internal/paths.ts";
import {
	questRecordFor,
	questRecordOf,
} from "../../../../../lib/internal/quest/workspace/record-of.ts";

const QUEST = "QEST-20261202-SHARE3";
const OTHER = "QEST-20261202-SHARE4";

/** A session whose log's last quest entry names `quest`, or none. */
function sessionOn(quest: string | undefined): ExtensionContext {
	const entries =
		quest === undefined
			? []
			: [
					{
						type: "custom",
						customType: "quest-workflow",
						data: { questId: quest },
					},
				];
	return {
		cwd: "/work",
		sessionManager: { getEntries: () => entries },
	} as unknown as ExtensionContext;
}

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "record-of-"));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("where a session's quest keeps its record", () => {
	beforeEach(() => {
		vi.stubEnv("XDG_CONFIG_HOME", join(root, "config"));
		vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	});
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("is the quest's folder among this machine's quests", async () => {
		expect(await questRecordOf(sessionOn(QUEST))).toEqual({
			quest: QUEST,
			dir: join(dataDir("quest-workflow"), "quests", QUEST),
		});
		expect(dataDir("quest-workflow")).toContain(join(root, "data"));
	});

	it("is the same folder for a quest named by its id", async () => {
		expect(await questRecordFor(OTHER)).toEqual({
			quest: OTHER,
			dir: join(dataDir("quest-workflow"), "quests", OTHER),
		});
	});

	it("is where the config says quests are kept, when it says", async () => {
		const config = join(root, "config", "pi", "agentic-harness.pi");
		mkdirSync(config, { recursive: true });
		writeFileSync(
			join(config, "config.json"),
			JSON.stringify({
				version: 1,
				sections: { "quest-workflow": { questsRoot: join(root, "elsewhere") } },
			}),
		);

		expect((await questRecordOf(sessionOn(QUEST)))?.dir).toBe(
			join(root, "elsewhere", QUEST),
		);
	});

	it("is nowhere for a session on no quest", async () => {
		expect(await questRecordOf(sessionOn(undefined))).toBeUndefined();
	});

	it("is where the quest workflow looks when the config can't be read: among this machine's quests", async () => {
		const config = join(root, "config", "pi", "agentic-harness.pi");
		mkdirSync(config, { recursive: true });
		writeFileSync(join(config, "config.json"), "{ not json");

		expect((await questRecordOf(sessionOn(QUEST)))?.dir).toBe(
			join(dataDir("quest-workflow"), "quests", QUEST),
		);
	});
});

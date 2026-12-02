/**
 * A machine whose config says it runs no roster rounds stops a round
 * whose reviewers would run there at once, saying where rounds run,
 * rather than holding it in a line that may never move; a round sent to
 * a room still takes its start.
 */

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { councilStartsPath } from "../../../../extensions/review-integration/engine.ts";
import { roundsNotHere } from "../../../../extensions/review-integration/roster.ts";
import {
	awaitRosterStart,
	ROOM_ROUND,
	type RosterRoom,
} from "../../../../extensions/review-integration/tools/ask-round.ts";

const SAID = "ask 1OGSE7 to run it on its Mac line.";

let root: string;
const was: Record<string, string | undefined> = {};
const HOMES = ["XDG_STATE_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"] as const;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "not-here-"));
	for (const name of HOMES) {
		was[name] = process.env[name];
		process.env[name] = join(root, name);
	}
});

afterEach(() => {
	for (const name of HOMES) {
		const value = was[name];
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	rmSync(root, { recursive: true, force: true });
});

/** A room here with room to spare, which would start a round at once. */
const ROOMY: RosterRoom = {
	short: async () => undefined,
	startedUnjudged: () => undefined,
};

describe("a machine that runs no review rounds", () => {
	it("is named by words the config gives, and by none it leaves empty", () => {
		expect(roundsNotHere({ notHere: `  ${SAID} ` })).toBe(SAID);
		expect(roundsNotHere({ notHere: " " })).toBeUndefined();
		expect(roundsNotHere({ notHere: false })).toBeUndefined();
		expect(roundsNotHere(undefined)).toBeUndefined();
	});

	it("stops a round here at once, saying where rounds run, and joins no line", async () => {
		const start = await awaitRosterStart(
			"o/r#1",
			undefined,
			"council",
			ROOMY,
			{},
			async () => SAID,
		);

		expect(start.cancelled, "the round wasn't told where rounds run").toBe(
			`This machine runs no review rounds: ${SAID}`,
		);
		expect(
			existsSync(join(dirname(councilStartsPath()), "line.json")),
			"the round joined the line",
		).toBe(false);
	});

	// Each start in a line of its own, so no spacing holds the second.
	it("still starts a round whose reviewers run on a room", async () => {
		const away = await awaitRosterStart(
			"o/r#2",
			undefined,
			"council",
			ROOM_ROUND,
			{},
			async () => SAID,
		);
		expect(away.cancelled).toBeUndefined();
		await away.release?.();
	});

	it("starts a round here where the config says nothing", async () => {
		const here = await awaitRosterStart(
			"o/r#3",
			undefined,
			"council",
			ROOMY,
			{},
			async () => undefined,
		);
		expect(here.cancelled).toBeUndefined();
		await here.release?.();
	});
});

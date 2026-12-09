/**
 * What a spawn says of a start its node began and left running with no
 * session of it seen: the node did answer, and the start did begin, so
 * it is not said as one that went unanswered.
 */

import { describe, expect, it, vi } from "vitest";
import {
	type ShareQuest,
	type StartOnNode,
	spawnHeld,
	startNames,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";
import { startedFrom } from "../../../../lib/mesh/node.ts";
import { fakeDriver } from "../../../lib/terminal/fakes.ts";

// This machine is never the one the spawn is sent to.
vi.mock("node:os", async (actual) => ({
	...(await actual<typeof import("node:os")>()),
	hostname: () => "here",
}));

const sharing: ShareQuest = async () => ({ ok: true });

/** A spawn sent to `reef`, whose node answers its start with `line`. */
async function spawnedOn(line: string) {
	const start: StartOnNode = async () => startedFrom(line);
	return spawnHeld(
		{
			machine: "reef",
			needs: [],
			command: "pi",
			cwd: "/home/someone/src/app",
			home: "/home/someone",
			questId: "QEST-20261013-Z9Y8X7",
			layout: "tab",
			options: {
				platform: "linux",
				ancestry: false,
				settings: { drivers: { kitty: { path: "/bin/sh" } } },
				env: { KITTY_PANE: "1" },
				drivers: [fakeDriver("kitty")],
				dryRun: false,
			},
		},
		start,
		sharing,
		startNames(),
	);
}

describe("a spawn whose node began the start and saw no session of it", () => {
	const LEFT =
		"it started on reef as 01JHELD, but no session of it was present within 120 seconds, so it is left on reef, where it started";

	it("says the start began and may still run there, with the node's words", async () => {
		const spawned = await spawnedOn(JSON.stringify({ Err: LEFT }));

		expect(spawned).toMatchObject({ ok: false, mayStillStart: true });
		expect(spawned.ok || spawned.refusal).toContain(
			`reef's start began, and its node saw no session of it: ${LEFT}. It may still run there, so look for it there before spawning it again.`,
		);
	});

	it("doesn't say that no answer came, since the node answered", async () => {
		const spawned = await spawnedOn(JSON.stringify({ Err: LEFT }));

		expect(spawned.ok || spawned.refusal).not.toContain("No answer");
	});

	// One sent on that went unanswered began nothing that is known.
	it("still says of a start that went unanswered that no answer came", async () => {
		const spawned = await spawnedOn(
			JSON.stringify({ Err: "reef didn't answer within 900s" }),
		);

		expect(spawned.ok || spawned.refusal).toContain(
			"No answer came from reef's start: reef didn't answer within 900s. It may still start there",
		);
	});

	// The node says it ended, so nothing is left to look for.
	it("offers another way round where the node says it ended the start", async () => {
		const spawned = await spawnedOn(
			JSON.stringify({
				Err: `${LEFT.split(", so it is left")[0]}, so it was ended`,
			}),
		);

		expect(spawned).not.toHaveProperty("mayStillStart");
	});
});

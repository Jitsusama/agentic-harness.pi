/**
 * What a send naming `person` is told once it has gone to the steward:
 * an ask of the session's own is told where such an ask goes from here
 * on, by where the session runs, and that this one is not to be put
 * again; anything else handed up is told only whom the word reached.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	fixture,
	noNode,
	onQuest,
	peer,
	send,
	startSession,
} from "./support/mesh.ts";

const STEWARD = "QEST-20261021-5GV2AH";

/** A session on a quest whose parent is a steward a live session signs. */
async function belowASteward(env: NodeJS.ProcessEnv) {
	onQuest();
	writeFileSync(
		join(fixture.paths.quests, STEWARD, "README.md"),
		`---\nid: ${STEWARD}\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\nsteward: true\n---\n# ${STEWARD}\n`,
	);
	peer("session-s", ["5GV2AH"], []);
	return startSession(env);
}

/** A room: a machine that names its node's worker socket. */
const room = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(fixture.paths.quests, "no-worker.sock"),
});

const ASK = "Which of the two names should the page carry?";
const READ = "`person` was read as 5GV2AH, the person's steward";
const WITH_IT =
	"This one is with 5GV2AH now, so do not put it to the person again unless 5GV2AH sends it back";

describe("what a send naming `person` is told", () => {
	it("tells a desk session's own ask it is with the steward, and names the line and mesh_wait for the next", async () => {
		const { tools } = await belowASteward(noNode());

		const said = await send(tools, "person", "question", ASK);

		expect(said).toContain(
			`${READ}, which carries only what no session can put to the person itself`,
		);
		expect(said).toContain(WITH_IT);
		expect(said).toContain(
			"From here on an ask of your own goes to them in your own name, on a last line starting `Needs you:`, or with mesh_wait where your run carries on or they are away",
		);
		expect(said).not.toContain("show_person");
	});

	it("names a look with choices on a room, where nothing reads what mesh_wait keeps", async () => {
		const { tools } = await belowASteward(room());

		const said = await send(tools, "person", "question", ASK);

		expect(said).toContain(WITH_IT);
		expect(said).toContain(
			"From here on an ask of your own goes to them in your own name, on a last line starting `Needs you:`, or as a look with choices (show_person) where your run carries on or they are away",
		);
		expect(said).not.toContain("mesh_wait");
	});

	it("tells what is no ask only whom the word reached", async () => {
		const { tools } = await belowASteward(noNode());

		const said = [
			await send(tools, "person", "fyi", "The page is up."),
			await send(tools, "person", "finding", "The page's link is dead."),
		];

		expect(
			said.map((one) =>
				one.includes(`${READ}, which carries only what needs the person`),
			),
		).toEqual([true, true]);
		expect(said.map((one) => one.includes("an ask of your own"))).toEqual([
			false,
			false,
		]);
	});
});

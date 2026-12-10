/**
 * `quest create` on a room shares the quest it made from that room, so
 * its cell can move: asked once, as the quest is made, and never where
 * a person sits at the machine. A sprouted session makes its quest by
 * the same verb (sessions/sprout-start.ts), so it is covered here too.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { create } from "../../../../extensions/quest-workflow/verbs/lifecycle.ts";
import type { Ran, RunProgram } from "../../../../lib/mesh/sprout.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { buildState, fixture } from "../support/verbs.ts";

/** A room's environment: its node's worker socket, and its realm. */
const ROOM = {
	MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock",
	MYCELIUM_REALM: "work",
};

/** A mycelium that answers `ran`, keeping the words it was run with. */
function mycelium(ran: Partial<Ran> = {}) {
	const calls: (readonly string[])[] = [];
	const run: RunProgram = async (_program, args) => {
		calls.push(args);
		return { code: 0, stdout: "", stderr: "", ...ran };
	};
	return { run, calls };
}

/** Make a quest titled `title` with no session of its own, as `born` reaches out. */
async function make(
	title: string,
	born: Parameters<typeof create>[5],
	state = buildState(),
) {
	const result = await create(
		state,
		fakePi(),
		{
			cwd: fixture.root,
			sessionManager: {
				getSessionId: () => undefined,
				isPersisted: () => false,
			},
		} as unknown as Parameters<typeof create>[2],
		{ action: "create", title },
		undefined,
		born,
	);
	return { state, result };
}

/** Every line of a quest's Journey, from the files beside its README. */
function journeyOf(readme: string): string {
	const folder = join(dirname(readme), "attachments", "journey");
	return existsSync(folder)
		? readdirSync(folder)
				.map((name) => readFileSync(join(folder, name), "utf8"))
				.join("\n")
		: "";
}

describe("quest create on a room", () => {
	it("shares the quest it made, once, and says so", async () => {
		const { run, calls } = mycelium();

		const { result } = await make("Made on a room", { run, env: ROOM });

		expect(result.ok, "the quest is made").toBe(true);
		const { id } = result.details as { id: string };
		expect(calls).toEqual([["--realm", "work", "share", id]]);
		expect(result.details).toMatchObject({ shared: true });
		expect(result.ok ? result.message : "").toContain(
			"shared from this machine as it was made, so its cell can move",
		);
	});

	it("shares one made for later by a session already on a quest", async () => {
		const { run, calls } = mycelium();
		const { state } = await make("The first", { run, env: ROOM });

		const { result } = await make("Filed for later", { run, env: ROOM }, state);

		const { id } = result.details as { id: string };
		expect(calls.at(-1)).toEqual(["--realm", "work", "share", id]);
		expect(calls).toHaveLength(2);
		expect(result.ok ? result.message : "").toContain("This session stays on");
	});

	it("leaves the quest made where the share fails, saying why and the words that ask again", async () => {
		const { run } = mycelium({ code: 1, stderr: "error: no link to home\n" });

		const { result } = await make("Made while the link was down", {
			run,
			env: ROOM,
		});

		expect(result.ok, "the quest is still made").toBe(true);
		const { id, path } = result.details as { id: string; path: string };
		expect(existsSync(path), "its README stands").toBe(true);
		expect(result.details).toMatchObject({ shared: false });
		const said = result.ok ? result.message : "";
		expect(said).toContain(
			"It is NOT shared from this machine (mycelium said: error: no link to home)",
		);
		expect(said).toContain(`mycelium --realm work share ${id}`);
		expect(journeyOf(path)).toContain(
			"Not shared from the machine it was made on: mycelium said: error: no link to home.",
		);
	});

	it("asks nothing at a person's machine, and says nothing of a share", async () => {
		const { run, calls } = mycelium();

		const { result } = await make("Made at home", {
			run,
			env: { MYCELIUM_REALM: "work" },
		});

		expect(result.ok).toBe(true);
		expect(calls).toEqual([]);
		expect(result.details).not.toHaveProperty("shared");
		expect(result.ok ? result.message : "").not.toMatch(/shared/i);
		const { path } = result.details as { path: string };
		expect(journeyOf(path)).not.toMatch(/shared/i);
	});

	it("asks nothing for a create that was refused", async () => {
		const { run, calls } = mycelium();

		const { result } = await make("  ", { run, env: ROOM });

		expect(result.ok, "a create with no title is refused").toBe(false);
		expect(calls).toEqual([]);
	});
});

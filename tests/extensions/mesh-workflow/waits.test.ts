/**
 * A session's presence says the jobs it waits on: those its job host
 * noted before the peer was made, asked for as it starts, and each
 * change its host says after, for its own session alone.
 *
 * On 3 December the node's idle notice could read only this machine's
 * running notes, so a lane on another machine waiting on a job read as
 * idle (KP0L6A).
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { answerWaits, type JobWait } from "../../../lib/jobs/waits.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { fixture, noNode, session, startSession } from "./support/mesh.ts";

const COMMAND: JobWait = {
	job: "j3",
	label: "pnpm check",
	since: "2026-12-03T11:00:00.000Z",
	until: "2026-12-03T12:00:00.000Z",
};

/** This session's presence, as the node reads it. */
const presence = () =>
	createPresences(join(fixture.paths.mesh, "presence")).of(session);

describe("the jobs a session's presence says it waits on", () => {
	it("are those its host noted before the peer was made", async () => {
		await startSession(noNode(), {}, [], undefined, undefined, (emit, on) =>
			answerWaits({ emit, on } as never, (asked) =>
				asked === session ? [COMMAND] : undefined,
			),
		);
		expect(presence()?.waits).toEqual([COMMAND]);
	});

	it("follow what its host says after, for its own session alone", async () => {
		const { emit } = await startSession(noNode());
		expect(presence()).not.toHaveProperty("waits");

		emit("jobs:waits:v1", { session, waits: [COMMAND] });
		expect(presence()?.waits).toEqual([COMMAND]);

		emit("jobs:waits:v1", { session: "another", waits: [] });
		expect(presence()?.waits, "another session's jobs").toEqual([COMMAND]);

		emit("jobs:waits:v1", { session, waits: [] });
		expect(presence()).not.toHaveProperty("waits");
	});
});

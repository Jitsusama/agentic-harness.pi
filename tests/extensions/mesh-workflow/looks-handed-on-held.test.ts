/**
 * A session's start on the fresh log a rollover made of it, where the
 * handing on of its looks never ends, as a looks folder that never
 * reads back would have it: the session is on the mesh all the same.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { MESH_CARRY } from "../../../lib/mesh/own-window.ts";
import { fixture, ownPresence, session, startSession } from "./support/mesh.ts";

// The handing on as a folder that never reads back leaves it: asked,
// and never answered.
const { asked } = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock("../../../lib/mesh/looks/handed-on.ts", async (importOriginal) => {
	const handedOn =
		await importOriginal<
			typeof import("../../../lib/mesh/looks/handed-on.ts")
		>();
	return {
		...handedOn,
		handLooksOn: (_dir: string, from: string) => {
			asked.push(from);
			return new Promise(() => undefined);
		},
	};
});

/** The session the fixture's own was before its log rolled over. */
const BEFORE = "01a15f00-2255-7463-9909-0000000before";

describe("a session started on a fresh log whose looks are never handed on", () => {
	it("is on the mesh all the same, its start waiting on none of it", async () => {
		const earlier = join(fixture.root, `${BEFORE}.jsonl`);
		fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
		fixture.header = { parentSession: earlier };
		const branch = [
			{
				type: "custom",
				id: "r1",
				parentId: null,
				timestamp: "2026-12-11T09:30:00.000Z",
				customType: ROLLOVER_RECORD,
				data: {
					parentSession: earlier,
					parentLeaf: "e0",
					dropped: 3,
					carried: { [MESH_CARRY]: { session: BEFORE } },
				},
			},
		];

		const outcome = await Promise.race([
			startSession({}, {}, branch).then(() => "started"),
			// A real wait: a start held by the handing on ends by nothing else.
			new Promise((resolve) => setTimeout(() => resolve("held"), 2000)),
		]);

		expect(asked, "the handing on was asked for").toEqual([BEFORE]);
		expect(outcome).toBe("started");
		expect(ownPresence()?.session).toBe(session);
	});
});

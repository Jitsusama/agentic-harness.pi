/**
 * A session's start on the fresh log a rollover made of it, where the
 * handing on of its looks never ends, as a looks folder that never
 * reads back would have it, or ends late: the session is on the mesh
 * all the same, and is told what stayed only while it is still there.
 */

import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { MESH_CARRY } from "../../../lib/mesh/own-window.ts";
import { fixture, ownPresence, session, startSession } from "./support/mesh.ts";

// The handing on as a folder that never reads back leaves it: asked,
// and answered only when a case says what it counted.
const { asked, counts } = vi.hoisted(() => ({
	asked: [] as string[],
	counts: [] as ((stayed: number) => void)[],
}));
vi.mock("../../../lib/mesh/looks/handed-on.ts", async (importOriginal) => {
	const handedOn =
		await importOriginal<
			typeof import("../../../lib/mesh/looks/handed-on.ts")
		>();
	return {
		...handedOn,
		handLooksOn: (_dir: string, from: string) => {
			asked.push(from);
			return new Promise((resolve) => {
				counts.push((stayed) => resolve({ handed: 0, stayed }));
			});
		},
	};
});

/** The session the fixture's own was before its log rolled over. */
const BEFORE = "01a15f00-2255-7463-9909-0000000before";

/** The fresh log's branch, the roll's record naming the earlier session. */
function rolledOver(): unknown[] {
	const earlier = join(fixture.root, `${BEFORE}.jsonl`);
	fixture.paths = { ...fixture.paths, looks: join(fixture.root, "looks") };
	fixture.header = { parentSession: earlier };
	return [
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
}

/** What a session was told of looks that stayed. */
const NOT_HANDED_ON = "mesh-looks-not-handed-on";

beforeEach(() => {
	asked.length = 0;
	counts.length = 0;
});

describe("a session started on a fresh log whose looks are never handed on", () => {
	it("is on the mesh all the same, its start waiting on none of it", async () => {
		const branch = rolledOver();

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

describe("a session whose looks are handed on after its start", () => {
	it("is told then how many stayed, which begins no turn", async () => {
		const { sent } = await startSession({}, {}, rolledOver());

		counts[0]?.(1);

		await vi.waitFor(() =>
			expect(
				sent
					.filter((one) => one.message.customType === NOT_HANDED_ON)
					.map((one) => one.options),
			).toEqual([{ triggerTurn: false }]),
		);
	});

	it("is told nothing where it ended before they were", async () => {
		const { sent, fire } = await startSession({}, {}, rolledOver());
		await fire("session_shutdown");

		counts[0]?.(1);
		// A turn of the loop: what the handing on's end says is said by then.
		await new Promise((resolve) => setImmediate(resolve));

		expect(counts.length, "the handing on was asked for").toBe(1);
		expect(sent.map((one) => one.message.customType)).not.toContain(
			NOT_HANDED_ON,
		);
	});
});

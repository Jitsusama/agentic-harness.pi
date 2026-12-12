/**
 * A session's start on the fresh log a rollover made of it, where the
 * handing on of its looks never ends, as a looks folder that never
 * reads back would have it, ends late or fails: the session is on the
 * mesh all the same, says its looks once the handing on has ended,
 * and is told what stayed, or that none could be read, only while it
 * is still there, once.
 */

import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { type Look, pointAt } from "../../../lib/mesh/looks/looks.ts";
import { MESH_CARRY } from "../../../lib/mesh/own-window.ts";
import { fixture, ownPresence, session, startSession } from "./support/mesh.ts";

// The handing on as a folder that never reads back leaves it: asked,
// and answered only when a case says what it counted, or that it
// failed.
const { asked, counts, failures } = vi.hoisted(() => ({
	asked: [] as string[],
	counts: [] as ((stayed: number) => void)[],
	failures: [] as (() => void)[],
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
			return new Promise((resolve, reject) => {
				counts.push((stayed) => resolve({ handed: 0, stayed }));
				failures.push(() => reject(new Error("the folder gave way")));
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

/** A look the fixture's own session pointed at, which its start says. */
function ownLook(): Look {
	return pointAt(
		join(fixture.root, "looks"),
		{
			kind: "page",
			target: "https://example.com/own",
			title: "Its own",
			why: "It is its own.",
			ask: "Nothing, just to see.",
		},
		{ session, address: sessionAddress(session) },
		new Date("2026-12-11T09:28:00.000Z"),
	);
}

/** The ids of the looks the session's presence says, once it says any. */
async function saidLooks(): Promise<string[]> {
	await vi.waitFor(() =>
		expect(ownPresence()?.looks?.length ?? 0).toBeGreaterThan(0),
	);
	return (ownPresence()?.looks ?? []).map((said) => said.id);
}

/** A turn of the loop: what a handing on's end says is said by then. */
const aTurn = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
	asked.length = 0;
	counts.length = 0;
	failures.length = 0;
});

describe("a session started on a fresh log whose looks are never handed on", () => {
	it("is on the mesh all the same, its start waiting on none of it", async () => {
		const branch = rolledOver();

		let held: ReturnType<typeof setTimeout> | undefined;
		const outcome = await Promise.race([
			startSession({}, {}, branch).then(() => "started"),
			// A real wait: a start held by the handing on ends by nothing else.
			new Promise((resolve) => {
				held = setTimeout(() => resolve("held"), 2000);
			}),
		]);
		clearTimeout(held);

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
		await aTurn();

		expect(counts.length, "the handing on was asked for").toBe(1);
		expect(sent.map((one) => one.message.customType)).not.toContain(
			NOT_HANDED_ON,
		);
	});

	it("is told once, by the start that stands, where it started again meanwhile", async () => {
		const { sent, reload } = await startSession({}, {}, rolledOver());
		await reload();

		counts[0]?.(1);
		await aTurn();
		counts[1]?.(2);

		await vi.waitFor(() =>
			expect(
				sent
					.filter((one) => one.message.customType === NOT_HANDED_ON)
					.map((one) => String(one.message.content).slice(0, 4)),
			).toEqual(["2 of"]),
		);
		expect(counts.length, "each start asked for a handing on").toBe(2);
	});

	it("says its looks all the same where it can't be told how many stayed", async () => {
		const branch = rolledOver();
		const own = ownLook();
		fixture.unsent = (message) => message.customType === NOT_HANDED_ON;
		await startSession({}, {}, branch);

		counts[0]?.(1);

		expect(await saidLooks()).toEqual([own.id]);
	});

	// A folder that can't be listed hands none on, and the session
	// can't take a look back until it can: said once, as what stayed is.
	it("says its looks all the same, told that none could be read, where the handing on fails", async () => {
		const branch = rolledOver();
		const own = ownLook();
		const { sent } = await startSession({}, {}, branch);

		failures[0]?.();

		expect(await saidLooks()).toEqual([own.id]);
		const told = sent.filter((one) => one.message.customType === NOT_HANDED_ON);
		expect(told.map((one) => String(one.message.content).slice(0, 78))).toEqual(
			[
				"The looks this session pointed at before its log rolled over could not be read",
			],
		);
		expect(
			told.map((one) => one.options),
			"and it begins no turn",
		).toEqual([{ triggerTurn: false }]);
	});
});

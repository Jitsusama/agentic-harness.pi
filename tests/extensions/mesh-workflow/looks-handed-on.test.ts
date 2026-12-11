/**
 * A session's start on the fresh log a rollover made of it: the looks
 * it pointed at under its earlier id are its own from that start, and
 * a start on a log no rollover made takes no other session's.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { looksAlong } from "../../../lib/internal/carry/looks-along.ts";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { type Look, looksIn, pointAt } from "../../../lib/mesh/looks/looks.ts";
import { MESH_CARRY } from "../../../lib/mesh/own-window.ts";
import { fixture, ownPresence, session, startSession } from "./support/mesh.ts";

/** The session the fixture's own was before its log rolled over. */
const BEFORE = "01a15f00-2255-7463-9909-0000000before";

/** When the log rolled over. */
const ROLLED = Date.parse("2026-12-11T09:30:00.000Z");

/** The record a roll leaves on the fresh log, with what the mesh carried. */
const rolled = (carried: Record<string, unknown>) => ({
	type: "custom",
	id: "r1",
	parentId: null,
	timestamp: new Date(ROLLED).toISOString(),
	customType: ROLLOVER_RECORD,
	data: {
		parentSession: join(fixture.root, `${BEFORE}.jsonl`),
		parentLeaf: "e0",
		dropped: 3,
		carried,
	},
});

/** This machine's looks folder, named in the fixture's paths. */
function looksDir(): string {
	const looks = join(fixture.root, "looks");
	fixture.paths = { ...fixture.paths, looks };
	return looks;
}

/** A question the earlier session put to its person a minute before the roll. */
function asked(dir: string): Look {
	return pointAt(
		dir,
		{
			kind: "page",
			target: "https://example.com/plan",
			title: "The plan",
			why: "It is ready to read.",
			ask: "Keep it or drop it.",
			choices: ["Keep It", "Drop It"],
		},
		{ session: BEFORE, address: sessionAddress(BEFORE) },
		new Date(ROLLED - 60_000),
	);
}

describe("a session started on the fresh log a rollover made of it", () => {
	it("holds the looks it pointed at before as its own, and says them", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await startSession({}, {}, [rolled({ [MESH_CARRY]: { session: BEFORE } })]);

		const own = { ...look, session, cell: sessionAddress(session) };
		expect(looksIn(dir)).toEqual([own]);
		expect(looksAlong(session, dir), "so its carry names it").toEqual([own]);
		await vi.waitFor(() =>
			expect(ownPresence()?.looks?.map((said) => said.id)).toEqual([look.id]),
		);
	});

	it("takes none where the mesh carried nothing over the roll", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await startSession({}, {}, [rolled({})]);

		expect(looksIn(dir)).toEqual([look]);
	});
});

describe("a session started on a log no rollover made", () => {
	it("takes no other session's looks, as one forked from it would not", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await startSession({}, {}, [
			{ type: "message", id: "e1", message: { role: "user", content: "On." } },
		]);

		expect(looksIn(dir)).toEqual([look]);
		expect(looksAlong(session, dir)).toBe(undefined);
	});
});

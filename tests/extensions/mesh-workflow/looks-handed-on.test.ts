/**
 * A session's start on the fresh log a rollover made of it: the looks
 * it pointed at under its earlier id are its own from that start, and
 * a start on a log no rollover made takes no other session's.
 */

import { rmSync, writeFileSync } from "node:fs";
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

/** The log that rolled over, as the roll's record names it. */
const earlierLog = () => join(fixture.root, `${BEFORE}.jsonl`);

/**
 * The record a roll leaves on the fresh log, with what the mesh
 * carried, the session's log being the fresh one the roll wrote.
 */
function rolled(carried: Record<string, unknown>) {
	fixture.header = { parentSession: earlierLog() };
	return record(carried);
}

/** The record a roll leaves, as every log made of the fresh one holds it. */
const record = (carried: Record<string, unknown>) => ({
	type: "custom",
	id: "r1",
	parentId: null,
	timestamp: new Date(ROLLED).toISOString(),
	customType: ROLLOVER_RECORD,
	data: {
		parentSession: earlierLog(),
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

/**
 * A question the earlier session put to its person about `page`,
 * `minutes` from the roll.
 */
function asked(dir: string, page = "plan", minutes = -1): Look {
	return pointAt(
		dir,
		{
			kind: "page",
			target: `https://example.com/${page}`,
			title: `The ${page}`,
			why: "It is ready to read.",
			ask: "Keep it or drop it.",
			choices: ["Keep It", "Drop It"],
		},
		{ session: BEFORE, address: sessionAddress(BEFORE) },
		new Date(ROLLED + minutes * 60_000),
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

	it("leaves a look the earlier log, opened again, pointed at after the roll", async () => {
		const dir = looksDir();
		asked(dir);
		const later = asked(dir, "tour", 1);

		await startSession({}, {}, [rolled({ [MESH_CARRY]: { session: BEFORE } })]);

		expect(looksIn(dir).map((look) => [look.title, look.session])).toEqual([
			[later.title, BEFORE],
			["The plan", session],
		]);
	});

	it("starts all the same where a look can't be written over", async () => {
		const dir = looksDir();
		const look = asked(dir);
		// What a whole write stages in, as a file no write can stage in.
		rmSync(join(dir, ".writing"), { recursive: true, force: true });
		writeFileSync(join(dir, ".writing"), "");

		await startSession({}, {}, [rolled({ [MESH_CARRY]: { session: BEFORE } })]);

		expect(ownPresence()?.session, "it is on the mesh").toBe(session);
		expect(looksIn(dir)).toEqual([look]);
	});

	it("takes none where the mesh carried nothing over the roll", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await startSession({}, {}, [rolled({})]);

		expect(looksIn(dir)).toEqual([look]);
	});
});

describe("a session forked from one whose log rolled over", () => {
	/** The fork's start: the roll's record copied, its log made of the fresh one. */
	async function forked(header: typeof fixture.header): Promise<void> {
		const branch = [record({ [MESH_CARRY]: { session: BEFORE } })];
		fixture.header = header;
		await startSession({}, {}, branch);
	}

	it("takes none of the looks its source has yet to be handed", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await forked({ parentSession: join(fixture.root, "the-fresh-log.jsonl") });

		expect(looksIn(dir)).toEqual([look]);
		expect(looksAlong(session, dir)).toBe(undefined);
	});

	it("takes none where its log says no header", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await forked(undefined);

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

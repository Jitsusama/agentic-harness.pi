/**
 * A session's start on the fresh log a rollover made of it: the looks
 * it pointed at under its earlier id are its own from that start, and
 * a start on a log no rollover made takes no other session's. The
 * start does not wait on the handing on, and the first word of its
 * looks does, so each case reads the folder once its looks are said.
 */

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LOOKS_CHECK_MS } from "../../../extensions/mesh-workflow/peer/looks.ts";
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

/** A look the fixture's own session pointed at, which its start says. */
function ownLook(dir: string): Look {
	return pointAt(
		dir,
		{
			kind: "page",
			target: "https://example.com/own",
			title: "Its own",
			why: "It is its own.",
			ask: "Nothing, just to see.",
		},
		{ session, address: sessionAddress(session) },
		new Date(ROLLED - 120_000),
	);
}

/** The ids of the looks the session's presence says, once it says any. */
async function saidLooks(): Promise<string[]> {
	await vi.waitFor(() =>
		expect(ownPresence()?.looks?.length ?? 0).toBeGreaterThan(0),
	);
	return (ownPresence()?.looks ?? []).map((said) => said.id).sort();
}

/** Each look in `dir`, by its title, as the session it names. */
const holders = (dir: string): Record<string, string> =>
	Object.fromEntries(looksIn(dir).map((look) => [look.title, look.session]));

describe("a session started on the fresh log a rollover made of it", () => {
	it("holds the looks it pointed at before as its own, and says them", async () => {
		const dir = looksDir();
		const look = asked(dir);

		await startSession({}, {}, [rolled({ [MESH_CARRY]: { session: BEFORE } })]);

		expect(await saidLooks(), "its first word of its looks").toEqual([look.id]);
		const own = {
			...look,
			session,
			address: sessionAddress(session),
			cell: sessionAddress(session),
		};
		expect(looksIn(dir)).toEqual([own]);
		expect(looksAlong(session, dir), "so its carry names it").toEqual([own]);
	});

	it("holds them still at a second start, which hands none on again", async () => {
		const dir = looksDir();
		const look = asked(dir);
		const branch = [rolled({ [MESH_CARRY]: { session: BEFORE } })];
		const { restart, sent } = await startSession({}, {}, branch);
		await saidLooks();
		const handed = looksIn(dir);
		// No write can be staged from here on: one tried would be counted
		// as a look that stayed, and the session told of it.
		rmSync(join(dir, ".writing"), { recursive: true, force: true });
		writeFileSync(join(dir, ".writing"), "");

		await restart();

		expect(await saidLooks()).toEqual([look.id]);
		expect(looksIn(dir)).toEqual(handed);
		expect(
			sent.map((one) => one.message.customType),
			"and nothing is said of it",
		).not.toContain("mesh-looks-not-handed-on");
	});

	it("leaves a look the earlier log, opened again, pointed at after the roll", async () => {
		const dir = looksDir();
		const look = asked(dir);
		asked(dir, "tour", 1);

		await startSession({}, {}, [rolled({ [MESH_CARRY]: { session: BEFORE } })]);

		expect(await saidLooks()).toEqual([look.id]);
		expect(holders(dir)).toEqual({
			"The tour": BEFORE,
			"The plan": session,
		});
	});

	it("starts all the same where a look can't be written over, and is told how many stay", async () => {
		const dir = looksDir();
		const own = ownLook(dir);
		asked(dir);
		asked(dir, "tour", -2);
		// What a whole write stages in, as a file no write can stage in.
		rmSync(join(dir, ".writing"), { recursive: true, force: true });
		writeFileSync(join(dir, ".writing"), "");
		const branch = [rolled({ [MESH_CARRY]: { session: BEFORE } })];

		const { sent } = await startSession({}, {}, branch);

		expect(ownPresence()?.session, "it is on the mesh").toBe(session);
		expect(await saidLooks()).toEqual([own.id]);
		expect(holders(dir)).toEqual({
			"Its own": session,
			"The plan": BEFORE,
			"The tour": BEFORE,
		});
		const told = sent.filter(
			(one) => one.message.customType === "mesh-looks-not-handed-on",
		);
		expect(told.map((one) => one.message.content)).toEqual([
			"2 of the looks this session pointed at before its log rolled over could not be made its own, so it can't take them back, replace them or bring them along when it is carried. They are tried again each minute while this session runs, and no more once its log rolls over again.",
		]);
		expect(
			told.map((one) => one.options),
			"and it begins no turn",
		).toEqual([{ triggerTurn: false }]);
	});

	// The start hands its clock the same handing on, so what a look's
	// file wouldn't take at the start is tried when the clock ticks.
	it("makes its own at its clock's next tick a look its start left behind", async () => {
		const dir = looksDir();
		const own = ownLook(dir);
		asked(dir);
		rmSync(join(dir, ".writing"), { recursive: true, force: true });
		writeFileSync(join(dir, ".writing"), "");
		const branch = [rolled({ [MESH_CARRY]: { session: BEFORE } })];
		// Only the clock is held, so the start reads and writes as ever.
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		const { sent } = await startSession({}, {}, branch);
		expect(await saidLooks()).toEqual([own.id]);
		expect(holders(dir)["The plan"], "left behind at the start").toBe(BEFORE);

		rmSync(join(dir, ".writing"));
		vi.advanceTimersByTime(LOOKS_CHECK_MS);
		vi.useRealTimers();

		await vi.waitFor(() =>
			expect(
				sent
					.filter(
						(one) => one.message.customType === "mesh-looks-handed-on-late",
					)
					.map((one) => one.message.content),
			).toEqual([
				"1 of the looks this session pointed at before its log rolled over could now be made its own. None stays behind.",
			]),
		);
		expect(holders(dir)).toEqual({ "Its own": session, "The plan": session });
	});

	it("takes none where the mesh carried nothing over the roll", async () => {
		const dir = looksDir();
		const own = ownLook(dir);
		const look = asked(dir);

		await startSession({}, {}, [rolled({})]);

		expect(await saidLooks()).toEqual([own.id]);
		expect(looksIn(dir)).toEqual([look, own]);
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
		const own = ownLook(dir);
		const look = asked(dir);

		await forked({ parentSession: join(fixture.root, "the-fresh-log.jsonl") });

		expect(await saidLooks()).toEqual([own.id]);
		expect(looksIn(dir)).toEqual([look, own]);
		expect(looksAlong(session, dir)).toEqual([own]);
	});

	it("takes none where its log says no header", async () => {
		const dir = looksDir();
		const own = ownLook(dir);
		const look = asked(dir);

		await forked(undefined);

		expect(await saidLooks()).toEqual([own.id]);
		expect(looksIn(dir)).toEqual([look, own]);
	});
});

describe("a session started on a log no rollover made", () => {
	it("takes no other session's looks, as one forked from it would not", async () => {
		const dir = looksDir();
		const own = ownLook(dir);
		const look = asked(dir);

		await startSession({}, {}, [
			{ type: "message", id: "e1", message: { role: "user", content: "On." } },
		]);

		expect(await saidLooks()).toEqual([own.id]);
		expect(looksIn(dir)).toEqual([look, own]);
		expect(looksAlong(session, dir)).toEqual([own]);
	});
});

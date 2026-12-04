/**
 * A round's place in the record of starts, taken at its ask: kept while
 * it reads its change, kept as failed when its start never comes, and
 * whoever it is owed to told once when its start comes past its promise.
 *
 * On 27 November fourteen booked rounds never started and nobody was
 * told: a round joined the line only after its snapshot and diff, so one
 * that failed there left no trace.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	awaitCouncilStart,
	failedInLine,
	failPlace,
	leavePlace,
	type Owed,
	takePlace,
} from "../../../../lib/core/review/ask/start-spacing.ts";

/** How long after a failed look a round looks again in these tests. */
const LOOK = 10;

let folder: string;
let path: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "start-line-places-"));
	path = join(folder, "starts", "last.json");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const lineFile = () => join(folder, "starts", "line.json");
const line = () => JSON.parse(readFileSync(lineFile(), "utf8"));
/**
 * The line as a round on an older install leaves `id` after its first
 * look: no longer reading its change, and just seen.
 */
const looked = (id: string) => {
	const kept = line();
	kept.waiting = kept.waiting.map(
		(each: { id: string; building?: boolean }) => {
			if (each.id !== id) return each;
			const { building: _, ...rest } = each;
			return { ...rest, seenAt: new Date().toISOString() };
		},
	);
	writeFileSync(lineFile(), JSON.stringify(kept));
};
const asked = (by: string) => ({
	by,
	change: `o/r#${by}`,
	kind: "council",
});
const claim = (by: string, extra: object = {}) => ({
	...asked(by),
	lookAgainMs: LOOK,
	...extra,
});

describe("a place taken at the ask", () => {
	it("is in the line before any wait, reading its change", async () => {
		const held = await takePlace(path, asked("A2VLJN"));

		expect(line().waiting).toEqual([
			expect.objectContaining({
				id: held.id,
				by: "A2VLJN",
				askedAt: held.askedAt,
				building: true,
			}),
		]);
	});

	it("holds back no round asked after it while it reads its change", async () => {
		await takePlace(path, asked("A2VLJN"));

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.said, "the later round started at once").toBeUndefined();
		expect(line().started.by).toBe("ISXEG8");
	});

	it("is kept by the round's start, with the id and time of its ask", async () => {
		const held = await takePlace(path, asked("A2VLJN"));

		await awaitCouncilStart(path, claim("A2VLJN", { held }));

		expect(line().started.ticket).toBe(held.id);
		expect(line().waiting).toEqual([]);
		expect(line().replaced ?? {}).not.toHaveProperty(held.id);
	});

	it("leaves an older ask of the same change in place until it has read its change", async () => {
		const older = await takePlace(path, asked("A2VLJN"));

		const held = await takePlace(path, asked("A2VLJN"));

		expect(line().waiting.map((each: { id: string }) => each.id)).toEqual([
			older.id,
			held.id,
		]);
		expect(held.askedAt, "it keeps the older ask's time").toBe(older.askedAt);
		expect(line().replaced ?? {}).not.toHaveProperty(older.id);
	});

	it("is dated by its own ask, whatever an ask that ended was dated", async () => {
		// What an install from before 4 December leaves once a start on the
		// change failed: the change's first ask, kept for six hours.
		const first = await takePlace(path, asked("A2VLJN"));
		await failPlace(path, { held: first, ...asked("A2VLJN") }, "it threw");
		const hoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
		writeFileSync(
			lineFile(),
			JSON.stringify({ ...line(), firstAsked: { "o/r#A2VLJN": hoursAgo } }),
		);

		const again = await takePlace(path, asked("A2VLJN"));

		expect(
			Date.parse(again.askedAt),
			"a start's history reads this as when it was asked",
		).toBeGreaterThanOrEqual(Date.parse(first.askedAt));
		expect(line()).not.toHaveProperty("firstAsked");
	});

	it("goes when a round stopped on purpose leaves it", async () => {
		const held = await takePlace(path, asked("A2VLJN"));

		await leavePlace(path, held);

		expect(line().waiting).toEqual([]);
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([]);
	});
});

describe("a start that fails before it opens", () => {
	it("stays in the line as failed, with the first line of why, and out of those waiting", async () => {
		const held = await takePlace(path, asked("A2VLJN"));

		const failed = await failPlace(
			path,
			{ held, ...asked("A2VLJN") },
			"git diff exited 128\n  at diffOf",
		);

		expect(failed).toEqual(
			expect.objectContaining({ id: held.id, said: "git diff exited 128" }),
		);
		expect(line().waiting).toEqual([]);
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([
			expect.objectContaining({ id: held.id, askedAt: held.askedAt }),
		]);
	});

	it("is marked once, so its asker is told once", async () => {
		const held = await takePlace(path, asked("A2VLJN"));
		const round = { held, ...asked("A2VLJN") };

		await failPlace(path, round, "first");
		const again = await failPlace(path, round, "second");

		expect(again, "marked already").toBeUndefined();
		expect(line().failed).toHaveLength(1);
	});

	it("is kept even when it failed before it took a place", async () => {
		const failed = await failPlace(path, asked("A2VLJN"), "no such change");

		expect(failed?.said).toBe("no such change");
		expect(await failedInLine(path, "o/r#A2VLJN")).toHaveLength(1);
	});

	it("isn't marked when its round started and failed after", async () => {
		const held = await takePlace(path, asked("A2VLJN"));
		await awaitCouncilStart(path, claim("A2VLJN", { held }));

		const failed = await failPlace(
			path,
			{ held, ...asked("A2VLJN") },
			"every reviewer failed",
		);

		expect(failed, "its start came").toBeUndefined();
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([]);
	});

	it("is marked failed when its start was given back unopened", async () => {
		const held = await takePlace(path, asked("A2VLJN"));
		const start = await awaitCouncilStart(path, claim("A2VLJN", { held }));
		await start.release?.();

		const failed = await failPlace(
			path,
			{ held, ...asked("A2VLJN") },
			"its head moved while it waited",
		);

		expect(failed?.said).toBe("its head moved while it waited");
		expect(line().gaveBack ?? {}, "marked once").not.toHaveProperty(held.id);
	});

	it("is marked failed when its start was given back after a later round started", async () => {
		const held = await takePlace(path, asked("A2VLJN"));
		const start = await awaitCouncilStart(path, claim("A2VLJN", { held }));
		await awaitCouncilStart(path, claim("ISXEG8"));
		await start.release?.();

		const failed = await failPlace(
			path,
			{ held, ...asked("A2VLJN") },
			"its head moved while it waited",
		);

		expect(line().started.by, "the later start stands").toBe("ISXEG8");
		expect(failed?.said).toBe("its head moved while it waited");
	});

	it("isn't marked when a start it gave back came again before it failed", async () => {
		const held = await takePlace(path, asked("A2VLJN"));
		const first = await awaitCouncilStart(path, claim("A2VLJN", { held }));
		await first.release?.();
		await awaitCouncilStart(path, claim("A2VLJN", { held }));

		const failed = await failPlace(
			path,
			{ held, ...asked("A2VLJN") },
			"every reviewer failed",
		);

		expect(failed, "its start came").toBeUndefined();
		expect(line().gaveBack ?? {}).not.toHaveProperty(held.id);
	});

	it("goes a day after it failed", async () => {
		await failPlace(path, asked("A2VLJN"), "it threw");

		expect(
			await failedInLine(path, "o/r#A2VLJN", Date.now() + 25 * 3_600_000),
		).toEqual([]);
	});

	it("stays when another session asks for the same change", async () => {
		await failPlace(path, asked("A2VLJN"), "it threw");

		await takePlace(path, { ...asked("RTOIMQ"), change: "o/r#A2VLJN" });

		expect(await failedInLine(path, "o/r#A2VLJN")).toHaveLength(1);
	});

	it("gives way to a new ask of the same change by the same session", async () => {
		const held = await takePlace(path, asked("A2VLJN"));
		await failPlace(path, { held, ...asked("A2VLJN") }, "it threw");

		await takePlace(path, asked("A2VLJN"));

		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([]);
	});
});

describe("a start that comes past its promise", () => {
	const gone: Owed = {
		asker: "CGFUHT",
		question: "cd3d8017",
		promisedBy: new Date(Date.now() - 60_000).toISOString(),
	};

	it("tells its asker once, however often its round takes the start", async () => {
		const onLate = vi.fn(async () => undefined);
		const held = await takePlace(path, { ...asked("A2VLJN"), owed: gone });
		const take = () =>
			awaitCouncilStart(path, claim("A2VLJN", { held, owed: gone, onLate }));

		expect((await take()).cancelled).toBeUndefined();
		// A look that took the start and failed on its way out looks again,
		// and finds the start its own: the line keeps that it told.
		expect((await take()).cancelled).toBeUndefined();

		expect(line().told).toHaveProperty(`late:${held.id}`);
		expect(onLate).toHaveBeenCalledTimes(1);
		expect(onLate).toHaveBeenCalledWith(gone);
	});

	it("tells its asker once when its session's process ended before it started", async () => {
		const onEnded = vi.fn(async () => undefined);
		const owed: Owed = { asker: "CGFUHT", question: "cd3d8017" };
		const held = await takePlace(path, { ...asked("A2VLJN"), owed });
		looked(held.id);
		// Every other round's process reads as ended: A2VLJN's is the one
		// that matters, the waiting round's own being its own.
		const ended = () => false;

		for (const by of ["ISXEG8", "RTOIMQ"]) {
			const start = await awaitCouncilStart(
				path,
				claim(by, { onEnded, alive: ended }),
			);
			await start.tellEnded?.();
		}

		expect(onEnded).toHaveBeenCalledTimes(1);
		expect(onEnded).toHaveBeenCalledWith(
			expect.objectContaining({ id: held.id, owed }),
		);
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([
			expect.objectContaining({ id: held.id }),
		]);
	});

	// F6 of #2594's round: the claim that shows a started round to the
	// Mac's reading of room comes only after the wait hands the start back.
	it("tells nobody until the round that took the start says it is claimed", async () => {
		const onEnded = vi.fn(async () => undefined);
		const owed: Owed = { asker: "CGFUHT", question: "cd3d8017" };
		const held = await takePlace(path, { ...asked("A2VLJN"), owed });
		looked(held.id);

		const start = await awaitCouncilStart(
			path,
			claim("ISXEG8", { onEnded, alive: () => false }),
		);

		expect(onEnded, "told before the start is claimed").not.toHaveBeenCalled();
		await start.tellEnded?.();
		expect(onEnded).toHaveBeenCalledWith(
			expect.objectContaining({ id: held.id, owed }),
		);
	});

	// F1 of #2594's round: a session resumed after a host restart keeps
	// its key but not its process, and asks again.
	it("only goes, untold, when its session asked again and the new ask holds its place", async () => {
		const onEnded = vi.fn(async () => undefined);
		const owed: Owed = { asker: "CGFUHT", question: "cd3d8017" };
		const first = await takePlace(path, { ...asked("A2VLJN"), owed });
		looked(first.id);
		const again = await takePlace(path, { ...asked("A2VLJN"), owed });

		const start = await awaitCouncilStart(
			path,
			claim("A2VLJN", {
				held: again,
				owed,
				onEnded,
				alive: () => false,
			}),
		);
		await start.tellEnded?.();

		expect(start.cancelled).toBeUndefined();
		expect(onEnded).not.toHaveBeenCalled();
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([]);
		expect(line().waiting.map((each: { id: string }) => each.id)).not.toContain(
			first.id,
		);
	});

	it("is left for a look that can tell, holding nobody back, when its process ended", async () => {
		const owed: Owed = { asker: "CGFUHT", question: "cd3d8017" };
		const held = await takePlace(path, { ...asked("A2VLJN"), owed });
		// Past its first look, so it would hold the line were it alive.
		looked(held.id);

		const start = await awaitCouncilStart(
			path,
			claim("ISXEG8", { alive: () => false }),
		);

		expect(start.said, "it started at once").toBeUndefined();
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([]);
		expect(
			line().waiting.map((each: { id: string }) => each.id),
			"still there to be told",
		).toContain(held.id);
	});

	it("tells nobody while its promised time is still ahead", async () => {
		const onLate = vi.fn(async () => undefined);
		const ahead = {
			...gone,
			promisedBy: new Date(Date.now() + 60_000).toISOString(),
		};
		await awaitCouncilStart(path, claim("ISXEG8"));

		await awaitCouncilStart(path, claim("A2VLJN", { owed: ahead, onLate }));

		expect(onLate).not.toHaveBeenCalled();
	});
});

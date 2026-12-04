/**
 * A round's place in the start line, taken at its ask: kept while it
 * reads its change, kept as failed when its start never comes, and
 * whoever it is owed to told once when its promised time goes by.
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
	placesInLine,
	takePlace,
} from "../../../../lib/core/review/ask/start-spacing.ts";

/** A spacing long enough that a second round waits a look or two. */
const SPACING = 200;
/** How often a waiting round looks again in these tests. */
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
 * The line as `id`'s wait leaves it after its first look: no longer
 * reading its change, and just seen, so it holds the line as any
 * waiting round does.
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
	spacingMs: SPACING,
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

		expect(start.waited, "the later round started at once").toBeUndefined();
		expect(line().started.by).toBe("ISXEG8");
	});

	it("is kept by the round's wait, with the id and time of its ask", async () => {
		const stop = new AbortController();
		const long = { spacingMs: 60_000 };
		await awaitCouncilStart(path, claim("ISXEG8", long));
		const held = await takePlace(path, asked("A2VLJN"));
		// Asked after the place was taken, so it is behind it only if the
		// wait keeps the place the ask wrote.
		const later = awaitCouncilStart(path, claim("RTOIMQ", long), stop.signal);
		await vi.waitFor(() => expect(line().waiting).toHaveLength(2));

		const start = awaitCouncilStart(
			path,
			claim("A2VLJN", { ...long, held }),
			stop.signal,
		);
		// Its first look keeps the place and ends its reading.
		await vi.waitFor(() =>
			expect(line().waiting[0]).toEqual(
				expect.not.objectContaining({ building: true }),
			),
		);
		expect(line().waiting).toEqual([
			expect.objectContaining({
				id: held.id,
				by: "A2VLJN",
				askedAt: held.askedAt,
			}),
			expect.objectContaining({ by: "RTOIMQ" }),
		]);
		expect(line().replaced ?? {}).not.toHaveProperty(held.id);
		stop.abort();
		await Promise.all([start, later]);
	});

	it("takes what its wait knows over what its ask knew", async () => {
		const stop = new AbortController();
		await awaitCouncilStart(path, claim("ISXEG8", { spacingMs: 60_000 }));
		const held = await takePlace(path, asked("A2VLJN"));

		const waiting = awaitCouncilStart(
			path,
			claim("A2VLJN", { held, away: true, spacingMs: 60_000 }),
			stop.signal,
		);
		await vi.waitFor(() =>
			expect(line().waiting).toEqual([
				expect.objectContaining({ id: held.id, away: true }),
			]),
		);
		expect(line().waiting[0].building).toBeUndefined();
		stop.abort();
		await waiting;
	});

	it("leaves an older ask of the same change waiting until it has read its change", async () => {
		const stop = new AbortController();
		await awaitCouncilStart(path, claim("ISXEG8", { spacingMs: 60_000 }));
		const first = awaitCouncilStart(
			path,
			claim("A2VLJN", { spacingMs: 60_000 }),
			stop.signal,
		);
		await vi.waitFor(() => expect(line().waiting).toHaveLength(1));
		const older = line().waiting[0];

		const held = await takePlace(path, asked("A2VLJN"));

		expect(line().waiting.map((each: { id: string }) => each.id)).toEqual([
			older.id,
			held.id,
		]);
		expect(held.askedAt, "it keeps the older ask's time").toBe(older.askedAt);
		stop.abort();
		await first;
	});

	it("goes when a round stopped on purpose leaves it", async () => {
		const held = await takePlace(path, asked("A2VLJN"));

		await leavePlace(path, held);

		expect(line().waiting).toEqual([]);
		expect(await failedInLine(path, "o/r#A2VLJN")).toEqual([]);
	});

	it("has no position in the line while it reads its change", async () => {
		await takePlace(path, asked("A2VLJN"));

		expect(await placesInLine(path, "o/r#A2VLJN")).toEqual([]);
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
		await awaitCouncilStart(path, claim("ISXEG8", { spacingMs: 0 }));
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

describe("a promised start that goes by", () => {
	const gone: Owed = {
		asker: "CGFUHT",
		question: "cd3d8017",
		promisedBy: new Date(Date.now() - 60_000).toISOString(),
	};

	it("tells its asker once, through a reload that waits again", async () => {
		const onLate = vi.fn(async () => undefined);
		// A spacing long enough that both waits are still waiting when they
		// look, so the second asks the line whether it has told already.
		const held = await takePlace(path, { ...asked("A2VLJN"), owed: gone });
		await awaitCouncilStart(path, claim("ISXEG8", { spacingMs: 60_000 }));
		const waitFor = async () => {
			const stop = new AbortController();
			const waiting = awaitCouncilStart(
				path,
				claim("A2VLJN", { held, owed: gone, onLate, spacingMs: 60_000 }),
				stop.signal,
			);
			await vi.waitFor(() =>
				expect(line().told).toHaveProperty(`late:${held.id}`),
			);
			// Several looks, each of which would tell again were it not kept.
			// any time: it has told already, and a later stop only adds looks
			await new Promise((done) => setTimeout(done, 10 * LOOK));
			stop.abort();
			return await waiting;
		};

		expect((await waitFor()).cancelled).toBeDefined();
		// The reload: a fresh wait for the same place, whose own memory of
		// having told is gone.
		expect((await waitFor()).cancelled).toBeDefined();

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
				claim(by, { onEnded, alive: ended, spacingMs: 0 }),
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
		expect(await placesInLine(path, "o/r#A2VLJN")).toEqual([]);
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
			claim("ISXEG8", { onEnded, alive: () => false, spacingMs: 0 }),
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
				spacingMs: 0,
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
			claim("ISXEG8", { alive: () => false, spacingMs: 0 }),
		);

		expect(start.waited, "it started at once").toBeUndefined();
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

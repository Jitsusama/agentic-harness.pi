/**
 * A round's place in the start line, taken at its ask: kept while it
 * reads its change, kept as failed when its start never comes, and
 * whoever it is owed to told once when its promised time goes by.
 *
 * On 27 November fourteen booked rounds never started and nobody was
 * told: a round joined the line only after its snapshot and diff, so one
 * that failed there left no trace.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	awaitCouncilStart,
	failedInLine,
	failPlace,
	type Owed,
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

const line = () =>
	JSON.parse(readFileSync(join(folder, "starts", "line.json"), "utf8"));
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
		await awaitCouncilStart(path, claim("ISXEG8"));
		const held = await takePlace(path, asked("A2VLJN"));

		const start = awaitCouncilStart(path, claim("A2VLJN", { held }));
		// Its first look keeps the place and ends its reading.
		await vi.waitFor(() =>
			expect(line().waiting).toEqual([
				expect.not.objectContaining({ building: true }),
			]),
		);
		expect(line().waiting).toEqual([
			expect.objectContaining({ id: held.id, askedAt: held.askedAt }),
		]);
		await start;
		expect(line().started.by).toBe("A2VLJN");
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
		await awaitCouncilStart(path, claim("ISXEG8"));
		const held = await takePlace(path, { ...asked("A2VLJN"), owed: gone });

		await awaitCouncilStart(
			path,
			claim("A2VLJN", { held, owed: gone, onLate }),
		);
		await awaitCouncilStart(path, claim("RTOIMQ"));
		await awaitCouncilStart(
			path,
			claim("A2VLJN", { held, owed: gone, onLate }),
		);

		expect(onLate).toHaveBeenCalledTimes(1);
		expect(onLate).toHaveBeenCalledWith(gone);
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

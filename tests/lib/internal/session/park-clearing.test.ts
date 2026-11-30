/**
 * Clearing a parked session's marker while another holder writes: the
 * races the move aside guards against, driven through node:fs, and the
 * last resort a marker kept aside takes.
 */

import {
	existsSync,
	linkSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	type Parked,
	parkedPath,
	readParked,
	writeParked,
} from "../../../../lib/internal/session/park.ts";

/**
 * What runs in place of renameSync or linkSync while a test sets it, to
 * write another holder's marker at the moment a race would.
 */
const fsRaces = vi.hoisted(() => ({
	rename: undefined as ((from: string, to: string) => void) | undefined,
	link: undefined as ((from: string, to: string) => void) | undefined,
	copy: undefined as ((from: string, to: string) => void) | undefined,
}));

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const renameSync = ((...args: Parameters<typeof real.renameSync>) => {
		const race = fsRaces.rename;
		if (race && String(args[1]).endsWith(".clearing")) {
			fsRaces.rename = undefined;
			race(String(args[0]), String(args[1]));
		}
		return real.renameSync(...args);
	}) as typeof real.renameSync;
	const linkSync = ((...args: Parameters<typeof real.linkSync>) => {
		const race = fsRaces.link;
		if (race) {
			fsRaces.link = undefined;
			race(String(args[0]), String(args[1]));
		}
		return real.linkSync(...args);
	}) as typeof real.linkSync;
	const copyFileSync = ((...args: Parameters<typeof real.copyFileSync>) => {
		const race = fsRaces.copy;
		if (race) {
			fsRaces.copy = undefined;
			race(String(args[0]), String(args[1]));
		}
		return real.copyFileSync(...args);
	}) as typeof real.copyFileSync;
	const mocked = { ...real, renameSync, linkSync, copyFileSync };
	return { ...mocked, default: mocked };
});

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "park-"));
});

afterEach(() => {
	fsRaces.rename = undefined;
	fsRaces.link = undefined;
	fsRaces.copy = undefined;
	rmSync(folder, { recursive: true, force: true });
});

describe("a parked session's marker", () => {
	const marker = (wake: string): Parked => ({
		session: "s-1",
		sessionFile: "/logs/s-1.jsonl",
		cwd: "/src",
		addresses: ["85PKB2"],
		parkedAt: "2026-11-06T16:00:00.000Z",
		pid: 4242,
		wake,
	});

	// F23, F25, F30, F34 on #2499: each race the move aside guards against,
	// another holder writing between the first read and the move.
	describe("while another holder writes as it clears", () => {
		const mine = () => join(folder, "s-1.mine.wake");
		const theirs = () => join(folder, "s-1.theirs.wake");
		const markers = () => dirname(parkedPath("s-1", folder));
		const named = () =>
			readdirSync(markers()).filter((name) => name.startsWith("s-1."));
		const theirsWritten = () => {
			fsRaces.rename = () => writeParked(marker(theirs()), folder);
		};
		// The setup files load park.ts before this file's mock of node:fs,
		// so the races read a copy loaded afresh, through the mock.
		let racing: typeof import("../../../../lib/internal/session/park.ts");
		beforeAll(async () => {
			vi.resetModules();
			racing = await import("../../../../lib/internal/session/park.ts");
		});
		const clearMine = () => racing.clearParkedNaming("s-1", mine(), folder);

		it("puts back the marker another holder wrote before the move", () => {
			writeParked(marker(mine()), folder);
			theirsWritten();
			expect(clearMine()?.wake).toBe(theirs());
			expect(readParked("s-1", folder)?.wake, "theirs stands").toBe(theirs());
			expect(named(), "nothing left aside").toEqual([
				basename(parkedPath("s-1", folder)),
			]);
		});

		// F39 on #2499: it answers the marker that stands, not the one it
		// set aside and let go.
		it("leaves a newer marker that stands before the one put back", () => {
			const newer = join(folder, "s-1.newer.wake");
			writeParked(marker(mine()), folder);
			theirsWritten();
			fsRaces.link = () => writeParked(marker(newer), folder);
			expect(clearMine()?.wake, "it answers what stands").toBe(newer);
			expect(readParked("s-1", folder)?.wake, "the newer stands").toBe(newer);
			expect(named(), "nothing left aside").toEqual([
				basename(parkedPath("s-1", folder)),
			]);
		});

		// F21, F24, F29, F32 on #2499: a link refused for any reason but a
		// marker standing there never costs the other holder its marker.
		// F48: put back whole, it is no fault to throw.
		it("keeps the other holder's marker when it can't be linked back", () => {
			writeParked(marker(mine()), folder);
			theirsWritten();
			fsRaces.link = () => {
				throw Object.assign(new Error("operation not permitted"), {
					code: "EPERM",
				});
			};
			expect(clearMine()?.wake, "it answers theirs").toBe(theirs());
			expect(readParked("s-1", folder)?.wake, "theirs survives").toBe(theirs());
			expect(named(), "put back, nothing left aside").toEqual([
				basename(parkedPath("s-1", folder)),
			]);
		});

		// F40, F46 on #2499: putting back without a link never writes over
		// a marker a newer holder wrote meanwhile.
		it("leaves a newer marker where it can't link the other back", () => {
			const newer = join(folder, "s-1.newer.wake");
			writeParked(marker(mine()), folder);
			theirsWritten();
			fsRaces.link = () => {
				writeParked(marker(newer), folder);
				throw Object.assign(new Error("operation not permitted"), {
					code: "EPERM",
				});
			};
			expect(clearMine()?.wake, "it answers what stands").toBe(newer);
			expect(readParked("s-1", folder)?.wake, "the newer stands").toBe(newer);
			expect(named(), "nothing left aside").toEqual([
				basename(parkedPath("s-1", folder)),
			]);
		});

		// F37, F41, F44, F45, F47 on #2499: the last resort, a marker it
		// can neither link nor copy back, is kept aside and said, and the
		// next start's sweep puts it back once its process is gone.
		describe("when it can neither link nor copy the other back", () => {
			const refused = (what: string) => () => {
				throw Object.assign(new Error(`${what} not permitted`), {
					code: "EPERM",
				});
			};
			const keptAside = () => {
				writeParked(marker(mine()), folder);
				theirsWritten();
				fsRaces.link = refused("link");
				fsRaces.copy = refused("copy");
				expect(clearMine).toThrow("kept aside");
				const [aside, ...more] = named();
				expect(more, "one name, set aside").toEqual([]);
				expect(aside).toMatch(/^s-1\.json\.\d+\.[0-9a-f-]+\.clearing$/u);
				return join(markers(), aside ?? "");
			};
			// A pid past any machine's highest, so no process has it.
			const ofGoneProcess = (aside: string) => {
				const gone = aside.replace(/\.json\.\d+\./u, ".json.4194305.");
				linkSync(aside, gone);
				rmSync(aside);
				return gone;
			};

			it("keeps it aside, whole, and says so", () => {
				const aside = keptAside();
				expect(JSON.parse(readFileSync(aside, "utf8")).wake).toBe(theirs());
			});

			it("is put back by a sweep once its process is gone", () => {
				ofGoneProcess(keptAside());
				racing.clearOutlivedParks(folder, () => undefined);
				expect(readParked("s-1", folder)?.wake, "theirs again").toBe(theirs());
				expect(named(), "nothing left aside").toEqual([
					basename(parkedPath("s-1", folder)),
				]);
			});

			it("is left aside by a sweep while its process lives", () => {
				const aside = keptAside();
				racing.clearOutlivedParks(folder, () => undefined);
				expect(existsSync(aside), "still aside").toBe(true);
				expect(readParked("s-1", folder), "nothing put back yet").toBe(
					undefined,
				);
			});

			it("gives way to a newer marker the sweep finds standing", () => {
				const newer = join(folder, "s-1.newer.wake");
				ofGoneProcess(keptAside());
				writeParked(marker(newer), folder);
				racing.clearOutlivedParks(folder, () => undefined);
				expect(readParked("s-1", folder)?.wake, "the newer stands").toBe(newer);
				expect(named(), "the old one goes").toEqual([
					basename(parkedPath("s-1", folder)),
				]);
			});
		});
	});
});

/**
 * Clearing a parked session's marker while another holder writes: the
 * races the move aside guards against, driven through node:fs, and the
 * last resort a marker kept aside takes.
 */

import { createHash, randomUUID } from "node:crypto";
import {
	existsSync,
	linkSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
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
				expect(aside).toMatch(
					/^s-1\.json\.\d+\.[0-9a-f]{16}\.[0-9a-f-]{36}\.clearing$/u,
				);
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

			// F1, F13, F10 on #2521: put back, it is judged by its own boot.
			it("is cleared by the sweep that puts it back where an earlier boot wrote it", () => {
				const aside = ofGoneProcess(keptAside());
				// Written an hour before a boot a minute ago.
				const hourAgo = (Date.now() - 3_600_000) / 1000;
				utimesSync(aside, hourAgo, hourAgo);
				const boot = Date.now() - 60_000;
				// Copied back, as where links are refused, it keeps its time.
				fsRaces.link = refused("link");
				const cleared = racing.clearOutlivedParks(folder, () => boot);
				expect(cleared, "cleared as the earlier boot's").toEqual(["s-1"]);
				expect(named(), "nothing left").toEqual([]);
			});

			// F2, F9, F14, F17 on #2521: a session that ran since its marker
			// was set aside is never read as parked again.
			it("goes, not put back, where its session's log was written since", () => {
				const log = join(folder, "s-1.jsonl");
				writeParked({ ...marker(mine()), sessionFile: log }, folder);
				fsRaces.rename = () =>
					writeParked({ ...marker(theirs()), sessionFile: log }, folder);
				fsRaces.link = refused("link");
				fsRaces.copy = refused("copy");
				expect(clearMine).toThrow("kept aside");
				const [aside] = named();
				ofGoneProcess(join(markers(), aside ?? ""));
				// A moment past the aside's change, which may share its tick.
				writeFileSync(log, "{}\n");
				const after = (Date.now() + 1000) / 1000;
				utimesSync(log, after, after);
				racing.clearOutlivedParks(folder, () => undefined);
				expect(readParked("s-1", folder), "not parked again").toBe(undefined);
				expect(named(), "nothing left aside").toEqual([]);
			});

			// A clearer that died between its move aside and its removal.
			it("goes, not put back, where its clearer died clearing that wake", () => {
				mkdirSync(markers(), { recursive: true });
				const digest = createHash("sha256")
					.update(mine())
					.digest("hex")
					.slice(0, 16);
				writeFileSync(
					join(
						markers(),
						`s-1.json.4194305.${digest}.${randomUUID()}.clearing`,
					),
					JSON.stringify(marker(mine())),
				);
				racing.clearOutlivedParks(folder, () => undefined);
				expect(readParked("s-1", folder), "not parked again").toBe(undefined);
				expect(named(), "nothing left aside").toEqual([]);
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

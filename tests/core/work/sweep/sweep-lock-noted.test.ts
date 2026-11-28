/**
 * A takeover of a sweep lock whose note can't be renamed in, as on a
 * full disk: the file written to rename in goes with it, so a machine
 * whose takeovers keep failing gathers none of them beside the lock.
 */

import {
	mkdtempSync,
	readdirSync,
	realpathSync,
	rmSync,
	utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/** What the disk refuses on the thread. */
const disk = vi.hoisted(() => ({
	/** A path any rename onto fails, as a full disk fails it. */
	full: undefined as string | undefined,
}));

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const renameSync = ((...args: Parameters<typeof real.renameSync>) => {
		if (String(args[1]) === disk.full)
			throw Object.assign(new Error("no space left on device"), {
				code: "ENOSPC",
			});
		return real.renameSync(...args);
	}) as typeof real.renameSync;
	const mocked = { ...real, renameSync };
	return { ...mocked, default: mocked };
});

// Imported afresh: a setup file may already hold copies that use the
// real disk, before the one above stood in.
vi.resetModules();
const { SWEEP_STALE_MS, sweepLock } = await import(
	"../../../../lib/core/work/sweep-lock.ts"
);

/** Beats too far apart to touch the lock while a case runs. */
const UNTOUCHED = { everyMs: 60_000, forMs: 60_000 };

const dirs: string[] = [];
const held: (() => void)[] = [];

afterEach(() => {
	disk.full = undefined;
	for (const release of held.splice(0)) release();
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

describe("a sweep lock whose takeover can't be noted", () => {
	it("leaves no file of its note beside the lock", () => {
		const dir = realpathSync(mkdtempSync(join(tmpdir(), "sweep-noted-")));
		dirs.push(dir);
		const lockPath = join(dir, "sweep.lock");
		const first = sweepLock(lockPath, UNTOUCHED);
		if (typeof first === "string") throw new Error(first);
		held.push(first);
		const old = new Date(Date.now() - SWEEP_STALE_MS - 60_000);
		utimesSync(lockPath, old, old);
		disk.full = `${lockPath}.taken`;

		const second = sweepLock(lockPath, UNTOUCHED);
		if (typeof second !== "string") held.push(second);

		expect(second, "a takeover nobody noted").toEqual(
			expect.stringContaining("noting its takeover failed"),
		);
		expect(
			readdirSync(dirname(lockPath)).filter((name) =>
				name.startsWith(`${basename(lockPath)}.taken`),
			),
			"what its note left beside the lock",
		).toEqual([]);
	});
});

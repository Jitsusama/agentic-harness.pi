/**
 * A listing that fails part-way never rejects out of the pass: a
 * session's start waits for none of it, and a rejection nothing
 * awaits ends the process.
 */

import type { Dir, Dirent } from "node:fs";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ageCompiledInState } from "../../../../lib/internal/fence/compile-cache-aging.ts";

/** How many names a listing gives before it fails, when it should. */
const failing = vi.hoisted(() => ({ after: undefined as number | undefined }));

vi.mock("node:fs/promises", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...real,
		async opendir(path: string): Promise<Dir> {
			const dir = await real.opendir(path);
			const after = failing.after;
			if (after === undefined) return dir;
			async function* cutShort(most: number): AsyncGenerator<Dirent> {
				let given = 0;
				for await (const one of dir) {
					if (given >= most) {
						throw Object.assign(new Error("EIO: i/o error, scandir"), {
							code: "EIO",
						});
					}
					given += 1;
					yield one;
				}
			}
			return {
				[Symbol.asyncIterator]: () => cutShort(after),
			} as unknown as Dir;
		},
	};
});

const DAY = 24 * 60 * 60 * 1000;

let folder = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "compiled-aging-failing-"));
});

afterEach(() => {
	failing.after = undefined;
	rmSync(folder, { recursive: true, force: true });
});

/** An entry in a version's folder, read and written some days ago. */
function entry(versionName: string, name: string, days: number): string {
	mkdirSync(join(folder, versionName), { recursive: true });
	const at = join(folder, versionName, name);
	writeFileSync(at, "compiled");
	const then = new Date(Date.now() - days * DAY);
	utimesSync(at, then, then);
	return at;
}

describe("ageCompiledInState, on a disk whose listing fails", () => {
	it("answers what it took before the listing failed, and never rejects", async () => {
		const idle = entry("v24-x64-aa", "0a1b", 8);
		failing.after = 0;

		const did = await ageCompiledInState(folder);

		expect(did).toEqual({ walked: true, removed: 0, folders: 0 });
		expect(existsSync(idle), `${idle} waits for the next pass`).toBe(true);
	});
});

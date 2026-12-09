/**
 * Which folder stands at a path, whatever its name since, and what
 * lies at a path itself: by the disk's own number, and for a folder
 * the time it was made.
 */

import {
	lstatSync,
	mkdirSync,
	renameSync,
	rmdirSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { entryAt, standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * Whether the disk the tests' folders lie on keeps when a folder was
 * made: it says a time at all, and the same one once the folder is
 * renamed, which the time of a folder's last change, handed out in
 * its place where the machine says no making time, is not.
 */
function keepsTimeOfMaking(): boolean {
	const root = folder(made, "probe");
	const dir = join(root, "made");
	mkdirSync(dir);
	const { birthtimeNs } = lstatSync(dir, { bigint: true });
	renameSync(dir, join(root, "moved"));
	const moved = lstatSync(join(root, "moved"), { bigint: true }).birthtimeNs;
	return birthtimeNs !== 0n && moved === birthtimeNs;
}

describe("which folder stands at a path", () => {
	it("is said by the disk's number for it and when it was made", () => {
		const dir = join(folder(made, "judged"), "src");
		mkdirSync(dir);
		const { ino, birthtimeNs } = lstatSync(dir, { bigint: true });

		expect(standsAs(dir)).toBe(`${ino}:${birthtimeNs}`);
	});

	// A record keeps it across the days a session is away, and a disk
	// mounted again may be counted anew.
	it("holds nothing of how the machine counts its disks", () => {
		const dir = join(folder(made, "judged"), "src");
		mkdirSync(dir);
		const { dev } = lstatSync(dir, { bigint: true });

		expect(standsAs(dir)?.split(":"), "its parts").toHaveLength(2);
		expect(standsAs(dir)?.split(":")).not.toContain(String(dev));
	});

	it("is the same folder under another name", () => {
		const root = folder(made, "judged");
		const dir = join(root, "src");
		mkdirSync(dir);
		const judged = standsAs(dir);

		renameSync(dir, join(root, "moved"));

		expect(judged, "what stood there").toEqual(expect.any(String));
		expect(standsAs(join(root, "moved"))).toBe(judged);
	});

	// The disk gives a folder's number again once the folder is removed.
	it.skipIf(!keepsTimeOfMaking())(
		"is another folder where one was made at the name once the first was removed",
		async () => {
			const dir = join(folder(made, "judged"), "src");
			mkdirSync(dir);
			const judged = standsAs(dir);

			rmdirSync(dir);
			// A disk stamps what it makes from a clock that moves a tick at a
			// time, ten milliseconds at the coarsest: two folders made within
			// one, the second given the first's number, would read as one.
			await new Promise((tick) => setTimeout(tick, 25));
			mkdirSync(dir);

			expect(standsAs(dir)).not.toBe(judged);
		},
	);

	it("is nothing where nothing stands, or what stands is a file or a link to a folder", () => {
		const root = folder(made, "judged");
		mkdirSync(join(root, "real"));
		writeFileSync(join(root, "file"), "no folder\n");
		symlinkSync(join(root, "real"), join(root, "link"));

		expect(standsAs(join(root, "none")), "nothing").toBeUndefined();
		expect(standsAs(join(root, "file")), "a file").toBeUndefined();
		expect(standsAs(join(root, "link")), "a link").toBeUndefined();
	});
});

describe("what lies at a path itself", () => {
	it("is said by the disk's number for it, whatever it is, and is the same under another name", () => {
		const root = folder(made, "entry");
		writeFileSync(join(root, "file"), "a file\n");
		const { dev, ino } = lstatSync(join(root, "file"), { bigint: true });

		expect(entryAt(join(root, "file"))).toBe(`${dev}:${ino}`);
		renameSync(join(root, "file"), join(root, "moved"));
		expect(entryAt(join(root, "moved"))).toBe(`${dev}:${ino}`);
	});

	it("is a link's own, not what the link leads to", () => {
		const root = folder(made, "entry");
		mkdirSync(join(root, "real"));
		symlinkSync(join(root, "real"), join(root, "link"));

		expect(entryAt(join(root, "link"))).not.toBe(entryAt(join(root, "real")));
	});

	it("is nothing where nothing lies", () => {
		expect(entryAt(join(folder(made, "entry"), "none"))).toBeUndefined();
	});
});

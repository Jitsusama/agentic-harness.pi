/**
 * A window's folder made again: the folder at PWD's path is what comes
 * next starts in, only when the one this process runs in is gone, the
 * kernel names it removed from that path, and a folder stands there
 * again.
 */

import { spawn } from "node:child_process";
import {
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	remadeFolder,
	sitsInRemoved,
	startingIn,
} from "../../../../lib/internal/session/remade-folder.ts";

const made: string[] = [];
afterEach(() => {
	for (const dir of made.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

/** A fresh folder, by its real path, as the kernel names folders. */
function folder(): string {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "remade-folder-")));
	made.push(dir);
	return dir;
}

/** A process's folder, gone as node says it is. */
function gone(): string {
	throw Object.assign(new Error("uv_cwd"), { code: "ENOENT" });
}

/** The kernel naming a process's folder removed from `path`. */
const removedFrom = (path: string) => () => `${path} (deleted)`;

/** The kernel unasked: no /proc, as on a Mac, or a link unread. */
const unasked = () => undefined;

describe("sitsInRemoved", () => {
	it("is so where the kernel names this process's folder removed", () => {
		expect(
			sitsInRemoved(removedFrom("/scratch/lane/a-tree")),
			"named removed",
		).toBe(true);
	});

	it("is not so where the kernel names a folder that stands", () => {
		expect(
			sitsInRemoved(() => "/scratch/lane/a-tree"),
			"named as standing",
		).toBe(false);
	});

	it("is not so where the kernel can't be asked, as on a Mac", () => {
		expect(sitsInRemoved(unasked), "nothing says removed").toBe(false);
	});

	it("reads the folder this process sits in, which stands", () => {
		expect(sitsInRemoved(), "the test's own folder stands").toBe(false);
	});
});

describe("remadeFolder", () => {
	it("names nothing while this process's folder stands", () => {
		const at = folder();
		expect(
			remadeFolder({ PWD: at }, () => at, removedFrom(at)),
		).toBeUndefined();
	});

	it("names PWD's folder once this process's folder is gone and one stands there again", () => {
		const at = folder();
		expect(remadeFolder({ PWD: at }, gone, removedFrom(at))).toBe(at);
	});

	it("names nothing when the kernel names another folder removed than PWD", () => {
		// A stale or repointed PWD would start the window in an unrelated
		// folder that happens to stand.
		const at = folder();
		expect(
			remadeFolder({ PWD: at }, gone, removedFrom("/elsewhere")),
		).toBeUndefined();
		expect(remadeFolder({ PWD: at }, gone, () => at)).toBeUndefined();
	});

	it("names nothing where the kernel can't be asked, since nothing confirms PWD", () => {
		const at = folder();
		expect(remadeFolder({ PWD: at }, gone, unasked)).toBeUndefined();
	});

	it("names PWD's folder reached through a link or a trailing slash", () => {
		// The kernel names a folder by its real path, which a PWD through
		// a link, or ending in a slash, never spells out.
		const at = folder();
		const link = join(folder(), "link");
		symlinkSync(at, link);
		expect(remadeFolder({ PWD: link }, gone, removedFrom(at))).toBe(link);
		expect(remadeFolder({ PWD: `${at}/` }, gone, removedFrom(at))).toBe(
			`${at}/`,
		);
	});

	it("names nothing when nothing stands at PWD's path either", () => {
		const at = join(folder(), "removed");
		expect(remadeFolder({ PWD: at }, gone, removedFrom(at))).toBeUndefined();
	});

	it("names nothing when PWD's path is a file", () => {
		const file = join(folder(), "file");
		writeFileSync(file, "");
		expect(
			remadeFolder({ PWD: file }, gone, removedFrom(file)),
		).toBeUndefined();
	});

	it("names nothing without an absolute PWD", () => {
		expect(remadeFolder({}, gone, unasked)).toBeUndefined();
		expect(remadeFolder({ PWD: "tree" }, gone, unasked)).toBeUndefined();
	});

	it("names nothing when the folder can't be read for another reason", () => {
		const denied = () => {
			throw Object.assign(new Error("uv_cwd"), { code: "EACCES" });
		};
		const at = folder();
		expect(remadeFolder({ PWD: at }, denied, removedFrom(at))).toBeUndefined();
	});
});

describe("startingIn", () => {
	it("runs the program as the process the holder started, in the folder", async () => {
		const at = folder();
		const [program = "", ...words] = startingIn(at, [
			"sh",
			"-c",
			'echo "$$ $(pwd -P)"',
		]);
		const child = spawn(program, words);
		let said = "";
		child.stdout.on("data", (chunk: Buffer) => {
			said += chunk.toString();
		});
		await new Promise((done) => child.on("close", done));
		expect(said.trim()).toBe(`${child.pid} ${at}`);
	});

	it("enters the folder by its path and becomes the program", () => {
		expect(startingIn("/tree", ["pi", "--session", "log"])).toEqual([
			"sh",
			"-c",
			'cd -- "$1" || exit; shift; exec "$@"',
			"sh",
			"/tree",
			"pi",
			"--session",
			"log",
		]);
	});
});

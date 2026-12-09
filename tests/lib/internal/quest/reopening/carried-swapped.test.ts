/**
 * A carried session file changed under its name between the look at
 * which session it names and the copy made of it: the file lies where
 * its quest's fenced commands can write, and an arrival runs outside
 * that fence, so the session a placed log names is read from the copy
 * that is placed. The instant between the two opens is reached by an
 * open that is told of first.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	placeTakenOver,
	sessionFolderOf,
} from "../../../../../lib/internal/quest/reopening/carried.ts";

/** What is done as a file is opened, before it is; told its path. */
const opening = vi.hoisted((): { before?: (path: string) => void } => ({}));
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		openSync: ((path, ...rest) => {
			opening.before?.(String(path));
			return fs.openSync(path, ...rest);
		}) as typeof fs.openSync,
	};
});

const ASKED = "01a19111-sbx1";
const OTHER = "01b29222-sbx2";
const FILE = `2026-10-30T22-00-00-000Z_${ASKED}.jsonl`;
const HOME = "/home/arrived/src/app";

const dirs: string[] = [];
afterEach(() => {
	opening.before = undefined;
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

function folder(): string {
	const dir = realpathSync(mkdtempSync(join(tmpdir(), "carried-swapped-")));
	dirs.push(dir);
	return dir;
}

/** A session file as pi writes it: a header naming `id`, then a turn. */
function sessionText(id: string): string {
	return `${JSON.stringify({ type: "session", version: 3, id, cwd: "/elsewhere" })}\n${JSON.stringify({ type: "message", of: id })}\n`;
}

/**
 * A carried file naming the session asked for, which names another
 * from its second open on, and how often it was opened.
 */
function swappedAfterTheLook() {
	const carried = join(folder(), FILE);
	writeFileSync(carried, sessionText(ASKED));
	const opens = { count: 0 };
	opening.before = (path) => {
		if (path !== carried) return;
		opens.count += 1;
		if (opens.count === 2) writeFileSync(carried, sessionText(OTHER));
	};
	return { carried, opens };
}

describe("a carried session file changed between the look at its session and its copy", () => {
	it("is not placed where its copy names another session, and nothing is left where it would stand", () => {
		const store = folder();
		const { carried, opens } = swappedAfterTheLook();
		const placed = join(sessionFolderOf(store, HOME), FILE);

		expect(() => placeTakenOver(ASKED, carried, HOME, store)).toThrow(
			`the copy made of it doesn't name session ${ASKED}, though the file did when it was looked at, so the file changed as it was read`,
		);

		expect(opens.count, "it was opened to look and again to copy").toBe(2);
		expect(existsSync(placed), "a log under its name").toBe(false);
		expect(
			readdirSync(dirname(placed)).filter((name) => name.endsWith(".jsonl")),
			"any log in the folder",
		).toEqual([]);
	});

	it("leaves the log that stands there as it was, and asks nothing of what stood before", () => {
		const store = folder();
		const { carried } = swappedAfterTheLook();
		const placed = join(sessionFolderOf(store, HOME), FILE);
		mkdirSync(dirname(placed), { recursive: true });
		writeFileSync(placed, "what stood there\n");
		const asked: string[] = [];

		expect(() =>
			placeTakenOver(ASKED, carried, HOME, store, (path) => asked.push(path)),
		).toThrow(/doesn't name session/);

		expect(readFileSync(placed, "utf8")).toBe("what stood there\n");
		expect(asked, "what was asked of the log that stood").toEqual([]);
	});

	it("is placed where it names the same session at both", () => {
		const store = folder();
		const carried = join(folder(), FILE);
		writeFileSync(carried, sessionText(ASKED));

		const placed = placeTakenOver(ASKED, carried, HOME, store);

		expect(placed).toBe(join(sessionFolderOf(store, HOME), FILE));
		expect(readFileSync(placed ?? "", "utf8")).toContain(`"of":"${ASKED}"`);
	});
});

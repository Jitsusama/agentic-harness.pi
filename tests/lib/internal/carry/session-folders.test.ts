/**
 * The folders a session works in, as a carry looks in them
 * (lib/internal/carry/session-folders.ts): its log's, its pi's where
 * its record names another, and its quest's scratch.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sessionFolders } from "../../../../lib/internal/carry/session-folders.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** An empty registry, in a folder of its own that is removed whole. */
function emptyRegistry(): string {
	const registry = join(folder(made, "registry"), "sessions");
	mkdirSync(registry);
	return registry;
}

/** A registry holding `id`'s record at `name`, which ran in `ranIn`. */
function recorded(id: string, ranIn?: string, name = `${id}.json`): string {
	const registry = emptyRegistry();
	writeFileSync(
		join(registry, name),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/work/log",
			openedAt: "2026-12-11T10:00:00.000Z",
			...(ranIn === undefined ? {} : { ranIn }),
		}),
	);
	return registry;
}

describe("the folders a session works in", () => {
	it("names its log's folder and its quest's scratch where no record is kept", () => {
		const registry = emptyRegistry();

		expect(
			sessionFolders("s-1", "/work/log", "/cache/quest", registry),
		).toEqual(["/work/log", "/cache/quest"]);
	});

	it("names the folder its pi runs in between them, where its record names another", () => {
		const registry = recorded("s-2", "/work/ran");

		expect(
			sessionFolders("s-2", "/work/log", "/cache/quest", registry),
		).toEqual(["/work/log", "/work/ran", "/cache/quest"]);
	});

	it("names only the two where its record names no other folder", () => {
		const registry = recorded("s-3");

		expect(
			sessionFolders("s-3", "/work/log", "/cache/quest", registry),
		).toEqual(["/work/log", "/cache/quest"]);
	});

	it("names a folder once where the session was started in its quest's scratch", () => {
		const registry = recorded("s-4", "/cache/quest");

		expect(
			sessionFolders("s-4", "/cache/quest", "/cache/quest", registry),
		).toEqual(["/cache/quest"]);
	});

	it("names only the two where its record won't read", () => {
		const registry = emptyRegistry();
		writeFileSync(join(registry, "s-5.json"), "{ half a rec");

		expect(
			sessionFolders("s-5", "/work/log", "/cache/quest", registry),
		).toEqual(["/work/log", "/cache/quest"]);
	});

	it("reads no record for an id that is no file's name", () => {
		const registry = recorded("other", "/work/elsewhere", "../other.json");

		expect(
			sessionFolders("../other", "/work/log", "/cache/quest", registry),
		).toEqual(["/work/log", "/cache/quest"]);
	});

	it("takes nothing from a record kept under one session's name that names another", () => {
		const registry = recorded("s-other", "/work/elsewhere", "s-7.json");

		expect(
			sessionFolders("s-7", "/work/log", "/cache/quest", registry),
		).toEqual(["/work/log", "/cache/quest"]);
	});
});

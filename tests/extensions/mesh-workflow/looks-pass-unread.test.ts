/**
 * A pass of the looks clock over a folder nothing has written since
 * the pass before: it reads no look file, on the thread or off it.
 *
 * The folder holds another session's look too, as the person's does, so
 * each pass comes to whose turn it is to ask after them, and here the
 * turn is taken. The one session in five minutes that takes it still
 * reads every look on the thread before it writes, as it did.
 */
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepLooksFor } from "../../../extensions/mesh-workflow/peer/looks.ts";
import { looksIn, pointAt } from "../../../lib/mesh/looks/looks.ts";

// Counted, so a case sees which look files a pass read off the thread.
vi.mock("node:fs/promises", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs/promises")>();
	return { ...real, readFile: vi.fn(real.readFile) };
});

// Counted, so a case sees which it read on the thread.
vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	return { ...real, readFileSync: vi.fn(real.readFileSync) };
});

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "looks-pass-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** How many look files have been read so far, either way. */
function read(): number {
	const paths = [
		...vi.mocked(readFile).mock.calls.map(([path]) => String(path)),
		...vi.mocked(readFileSync).mock.calls.map(([path]) => String(path)),
	];
	return paths.filter((path) => path.startsWith(dir) && path.endsWith(".json"))
		.length;
}

describe("a pass of the looks clock", () => {
	// K205V7, 7 December: at home 1,061 look files were read 1,218 times
	// a second by some 69 sessions, and none had been written.
	it("reads no look file over a folder left as the pass before found it", async () => {
		const owner = { session: "S1", quest: "Q1" };
		const other = { session: "S2", quest: "Q2" };
		const lately = new Date();
		for (const [name, pointer] of [
			["one", owner],
			["two", owner],
			["three", other],
		] as const) {
			pointAt(
				dir,
				{
					kind: "file",
					target: `/notes/${name}.md`,
					title: name,
					why: "The plan changed since you read it.",
					ask: "Say whether it still reads right.",
				},
				pointer,
				lately,
			);
		}
		// Another session asked after the looks a moment ago: not this one's turn.
		writeFileSync(
			join(dir, ".asked"),
			`${JSON.stringify({ at: Date.now(), session: other.session })}\n`,
		);
		// As a folder nothing has written lately holds them.
		const then = new Date(Date.now() - 60_000);
		for (const name of readdirSync(dir)) {
			if (name.endsWith(".json")) utimesSync(join(dir, name), then, then);
		}
		// Pointing read the folder itself: only the passes are counted.
		vi.mocked(readFile).mockClear();
		vi.mocked(readFileSync).mockClear();
		const told: unknown[] = [];
		const pi: Pick<ExtensionAPI, "exec" | "sendMessage"> = {
			exec: async () => ({ stdout: "", stderr: "", code: 0, killed: false }),
			sendMessage: (message) => {
				told.push(message);
			},
		};
		const pass = () =>
			keepLooksFor(
				pi,
				dir,
				owner,
				() => false,
				() => true,
				{ listed: async () => [] },
			);

		await pass();
		const first = read();
		await pass();

		expect(first, "the first pass read each look").toBe(3);
		expect(read(), "the second read none").toBe(first);
		expect(
			vi
				.mocked(readFileSync)
				.mock.calls.filter(([path]) => path === join(dir, ".asked")),
			"each pass came to whose turn it is to ask",
		).toHaveLength(2);
		expect(
			looksIn(dir).map((look) => look.state),
			"and decided as the first: each still waits",
		).toEqual(["waiting", "waiting", "waiting"]);
		expect(told, "nothing expired").toEqual([]);
	});
});

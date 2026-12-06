/**
 * A note under an extension's `notes/` must be linked from the README
 * beside that folder.
 *
 * The mesh's README was split into a map and a note for each piece, so
 * that a change to one piece touches one small file. The map is then
 * how a reader finds a piece, and a note nothing links is prose nobody
 * is sent to. `docs-name-what-exists` fails only the other way, on a
 * link whose note is gone, and a `notes/` folder is said once, by its
 * bullet, however many notes it holds.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const EXTENSIONS = join(import.meta.dirname, "..", "..", "..", "extensions");

/** Each extension that keeps notes, with the notes it keeps. */
function noted(): [extension: string, notes: string[]][] {
	return readdirSync(EXTENSIONS)
		.map((extension): [string, string[]] => {
			const folder = join(EXTENSIONS, extension, "notes");
			const notes = existsSync(folder)
				? readdirSync(folder).filter((name) => name.endsWith(".md"))
				: [];
			return [extension, notes];
		})
		.filter(([, notes]) => notes.length > 0);
}

describe("an extension's notes", () => {
	it("are found, so the cases after this one judge something", () => {
		expect(noted().map(([extension]) => extension)).toContain("mesh-workflow");
	});

	for (const [extension, notes] of noted()) {
		it(`are each linked from ${extension}'s README`, () => {
			const readme = readFileSync(
				join(EXTENSIONS, extension, "README.md"),
				"utf8",
			);

			const unlinked = notes.filter(
				(note) => !readme.includes(`](notes/${note})`),
			);

			expect(unlinked).toEqual([]);
		});
	}
});

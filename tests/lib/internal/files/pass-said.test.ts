/**
 * What a journal is told of each store's last bounded pass: its
 * stamp's own numbers, and nothing a stamp's writer could slip in.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { passesLine } from "../../../../lib/internal/files/pass-said.ts";

const MIB = 1024 * 1024;
const BEGAN = Date.UTC(2026, 11, 10, 13, 48, 40);

let folder = "";

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "pass-said-"));
});

afterEach(() => {
	fs.rmSync(folder, { recursive: true, force: true });
});

/** A stamp named `name` in the folder, holding `said` as it stands. */
function stamp(name: string, said: unknown): string {
	const at = path.join(folder, name);
	fs.writeFileSync(at, typeof said === "string" ? said : JSON.stringify(said));
	return at;
}

describe("passesLine", () => {
	it("says when a pass began, how long it took, what it took and that it stopped full", async () => {
		const rounds = stamp("rounds.json", {
			began: BEGAN,
			ended: BEGAN + 13_400,
			removed: 17,
			bytes: 102.5 * MIB,
			full: true,
		});

		expect(await passesLine([{ what: "review rounds", stamp: rounds }])).toBe(
			"last bounded passes, as their stamps say: " +
				"review rounds: began 2026-12-10T13:48:40Z, ended 13 s on, " +
				"removed 17, 102.5 MiB, stopped full",
		);
	});

	it("says each store in the order given, with every count its stamp holds", async () => {
		const results = stamp("results.json", {
			began: BEGAN,
			ended: BEGAN + 400,
			folders: 3,
			payloads: 12,
			bytes: 0,
		});

		expect(
			await passesLine([
				{ what: "tool results", stamp: results },
				{ what: "fleet runs", stamp: path.join(folder, "none.json") },
			]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"tool results: began 2026-12-10T13:48:40Z, ended 0 s on, " +
				"folders 3, payloads 12, 0.0 MiB; " +
				"fleet runs: no stamp",
		);
	});

	it("says a pass that never said it ended, as one cut short", async () => {
		const cut = stamp("cut.json", { began: BEGAN });

		expect(await passesLine([{ what: "compiled code", stamp: cut }])).toBe(
			"last bounded passes, as their stamps say: " +
				"compiled code: began 2026-12-10T13:48:40Z, never said it ended",
		);
	});

	it("says as unread a stamp that is torn, of another shape, too long or a link", async () => {
		const real = stamp("real.json", { began: BEGAN, ended: BEGAN });
		const link = path.join(folder, "link.json");
		fs.symlinkSync(real, link);
		const unread = [
			stamp("torn.json", '{"began": 17'),
			stamp("list.json", [BEGAN]),
			stamp("word.json", { began: "today" }),
			stamp("far.json", { began: 1e300 }),
			stamp("long.json", { began: BEGAN, pad: "x".repeat(5_000) }),
			link,
			folder,
		];

		const line = await passesLine(
			unread.map((at, index) => ({ what: `s${index}`, stamp: at })),
		);

		expect(line).toBe(
			`last bounded passes, as their stamps say: ${unread
				.map((_, index) => `s${index}: stamp unread`)
				.join("; ")}`,
		);
	});

	it("says only whole counts under short plain names, six at most", async () => {
		const forged = stamp("forged.json", {
			began: BEGAN,
			ended: BEGAN - 5,
			"removed 9; held by a roster": 1,
			words: "all is well",
			nested: { removed: 4 },
			minus: -1,
			part: 1.5,
			a: 1,
			b: 2,
			c: 3,
			d: 4,
			e: 5,
			f: 6,
			g: 7,
			full: "yes",
		});

		expect(await passesLine([{ what: "forged", stamp: forged }])).toBe(
			"last bounded passes, as their stamps say: " +
				"forged: began 2026-12-10T13:48:40Z, never said it ended, " +
				"a 1, b 2, c 3, d 4, e 5, f 6",
		);
	});

	it("says there are none where no store is named", async () => {
		expect(await passesLine([])).toBe(
			"last bounded passes, as their stamps say: none named",
		);
	});
});

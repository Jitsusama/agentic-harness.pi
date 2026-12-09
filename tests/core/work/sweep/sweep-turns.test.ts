/**
 * The file that keeps when each tree was last judged
 * (`lib/core/work/sweep-turns.ts`), read and written beside the sweep's
 * lock: what it orders by, what it writes, and what it makes of a file
 * it can't trust.
 */

import {
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	OTHERS_JUDGED,
	turnsAt,
} from "../../../../lib/core/work/sweep-turns.ts";

const folders: string[] = [];

afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

describe("the turns file", () => {
	/** A folder for one case's turns file. */
	function folder(): string {
		const made = realpathSync(mkdtempSync(join(tmpdir(), "sweep-turns-")));
		folders.push(made);
		return made;
	}

	const trees = [{ path: "/t/a" }, { path: "/t/b" }, { path: "/t/c" }];

	it("orders trees as listed when the file is torn", () => {
		const file = join(folder(), OTHERS_JUDGED);
		writeFileSync(file, '{"/t/a": 5');

		expect(turnsAt(file).inTurn(trees)).toEqual(trees);
	});

	it("orders trees as listed when the file holds something else", () => {
		const file = join(folder(), OTHERS_JUDGED);
		writeFileSync(file, JSON.stringify({ "/t/c": "yesterday" }));

		expect(turnsAt(file).inTurn(trees)).toEqual(trees);
	});

	it("writes only the trees still standing, read back in turn", () => {
		const file = join(folder(), OTHERS_JUDGED);
		const turns = turnsAt(file);
		turns.judged("/t/a", 2);
		turns.judged("/t/b", 1);
		turns.judged("/t/gone", 3);

		turns.save(["/t/a", "/t/b", "/t/c"]);

		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			"/t/a": 2,
			"/t/b": 1,
		});
		expect(
			turnsAt(file)
				.inTurn(trees)
				.map((one) => one.path),
		).toEqual(["/t/c", "/t/b", "/t/a"]);
	});

	it("reads a time ahead of the clock as now, so its tree is not last for good", () => {
		// A clock set back, or a file written wrong, would keep a tree
		// behind every other until the clock caught up.
		const file = join(folder(), OTHERS_JUDGED);
		writeFileSync(file, JSON.stringify({ "/t/a": 9_000, "/t/b": 500 }));
		const turns = turnsAt(file, 1_000);
		turns.judged("/t/b", 1_200);

		expect(
			turns.inTurn(trees).map((one) => one.path),
			"the trees in turn",
		).toEqual(["/t/c", "/t/a", "/t/b"]);
	});

	it("loses only the order when its folder is gone", () => {
		const file = join(folder(), "gone", OTHERS_JUDGED);
		const turns = turnsAt(file);
		turns.judged("/t/a", 1);

		expect(() => turns.save(["/t/a"])).not.toThrow();
		expect(existsSync(file), "no turns file was written").toBe(false);
	});
});

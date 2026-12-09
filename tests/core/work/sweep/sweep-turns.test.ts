/**
 * The file that keeps when each tree was last judged
 * (`lib/core/work/sweep-turns.ts`), read and written beside the sweep's
 * lock: what it orders by, what it writes, and what it makes of a file
 * it can't trust.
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
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	leadingShare,
	OTHERS_JUDGED,
	rememberLed,
	SHARE_LED,
	turnsAt,
} from "../../../../lib/core/work/sweep-turns.ts";

const folders: string[] = [];

afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** A folder for one case's file. */
function folder(): string {
	const made = realpathSync(mkdtempSync(join(tmpdir(), "sweep-turns-")));
	folders.push(made);
	return made;
}

describe("the file that says which share led", () => {
	it("gives the ended worktrees the lead where no run has led", () => {
		expect(leadingShare(join(folder(), SHARE_LED))).toBe("ended");
	});

	it("gives each share the lead in the run after the other led", () => {
		const file = join(folder(), SHARE_LED);

		rememberLed(file, "ended");
		const afterEnded = leadingShare(file);
		rememberLed(file, "others");
		const afterOthers = leadingShare(file);

		expect([afterEnded, afterOthers]).toEqual(["others", "ended"]);
	});

	it.each([
		["torn", '{"led": "end'],
		["of another shape", JSON.stringify(["ended"])],
		["naming no share", JSON.stringify({ led: "neither" })],
	])("gives the ended worktrees the lead where the file is %s", (_, held) => {
		const file = join(folder(), SHARE_LED);
		writeFileSync(file, held);

		expect(leadingShare(file)).toBe("ended");
	});

	it("loses only the turn when its folder is gone", () => {
		const file = join(folder(), "gone", SHARE_LED);

		expect(() => rememberLed(file, "ended")).not.toThrow();
		expect(existsSync(file), "no file was written").toBe(false);
		expect(leadingShare(file)).toBe("ended");
	});

	it("says why, and throws nothing, where what stands at its writing name can't be removed", () => {
		const file = join(folder(), SHARE_LED);
		writeFileSync(file, JSON.stringify({ led: "ended" }));
		mkdirSync(`${file}.writing`);

		const why = rememberLed(file, "others");

		expect(why, "why the turn went unwritten").toEqual(expect.any(String));
		expect(leadingShare(file), "the lead the file still gives").toBe("others");
	});

	it("says nothing where it wrote", () => {
		expect(rememberLed(join(folder(), SHARE_LED), "others")).toBe(undefined);
	});

	it("leaves no half-written file beside it", () => {
		const within = folder();

		rememberLed(join(within, SHARE_LED), "others");

		expect(readdirSync(within)).toEqual([SHARE_LED]);
	});
});

describe("the turns file", () => {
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

/**
 * The folder an arrival made for a tree it then couldn't put there:
 * taken out only while it is empty, and said, never thrown, where the
 * disk won't let it go. Another's work can come to lie in it only in
 * the instant between its making and its taking out, which no arrival
 * in a test can be made to hit, so it is asked here directly.
 */

import { chmodSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { emptied } from "../../../../lib/internal/carry/clone-aside.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
const shut: string[] = [];
afterEach(() => {
	for (const one of shut.splice(0)) chmodSync(one, 0o755);
	removeAll(made);
});

describe("a folder an arrival made for a tree it couldn't put there", () => {
	it("is taken out where it is empty, with nothing said", () => {
		const app = join(folder(made, "trees"), "app");
		mkdirSync(app);

		expect(emptied(app)).toBeUndefined();
		expect(existsSync(app), "it still stands").toBe(false);
	});

	it("is left, with nothing said, where another's work came to lie in it", () => {
		const app = join(folder(made, "trees"), "app");
		mkdirSync(join(app, "other"), { recursive: true });

		expect(emptied(app)).toBeUndefined();
		expect(readdirSync(app)).toEqual(["other"]);
	});

	it("has nothing said of it where it is already gone", () => {
		const app = join(folder(made, "trees"), "app");

		expect(emptied(app)).toBeUndefined();
	});

	it("is said as left empty, and why, where the disk won't let it go", () => {
		const trees = folder(made, "trees");
		const app = join(trees, "app");
		mkdirSync(app);
		chmodSync(trees, 0o555);
		shut.push(trees);

		expect(emptied(app)).toMatch(
			new RegExp(
				`^the folder it made at ${app} is left empty, since it couldn't be taken out: .*EACCES`,
			),
		);
		expect(existsSync(app), "it still stands").toBe(true);
	});
});

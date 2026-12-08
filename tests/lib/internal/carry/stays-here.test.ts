/**
 * Which trees a carry leaves on this machine: one gone from here and
 * one on no branch, each told without guessing from a git that failed.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	headOf,
	staysHere,
} from "../../../../lib/internal/carry/stays-here.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A git that answers each command by its first word after the path. */
function gitSaying(codes: Record<string, number>): {
	exec: Exec;
	asked: string[];
} {
	const asked: string[] = [];
	return {
		asked,
		exec: async (_command, args) => {
			const verb = args[2] ?? "";
			asked.push(verb);
			return { code: codes[verb] ?? 0, stdout: "", stderr: "" };
		},
	};
}

describe("how a tree's HEAD stands", () => {
	// A spawn error or a signal reads as 1 too, which is what
	// symbolic-ref says of a HEAD on no branch.
	it("is unread where git says it is on no branch but can't say its commit", async () => {
		const { exec } = gitSaying({ "symbolic-ref": 1, "rev-parse": 128 });

		expect(await headOf(exec, "/somewhere")).toEqual({
			kind: "unread",
			why: "it exited 1",
		});
	});

	it("is on no branch where git says so and names its commit", async () => {
		const { exec } = gitSaying({ "symbolic-ref": 1 });

		expect(await headOf(exec, "/somewhere")).toEqual({ kind: "none" });
	});
});

describe("whether a carry leaves a tree here", () => {
	it("leaves one gone from this machine, asking git nothing of a folder that isn't there", async () => {
		const { exec, asked } = gitSaying({ "symbolic-ref": 128 });
		const gone = join(folder(made, "home"), "gone");

		expect(await staysHere(exec, gone), "a gone tree stays").toBe(true);
		expect(asked).toEqual([]);
	});

	it("leaves no tree whose branch git couldn't read, since its carry is refused", async () => {
		const { exec } = gitSaying({ "symbolic-ref": 128 });

		expect(
			await staysHere(exec, folder(made, "home")),
			"an unread tree is not left",
		).toBe(false);
	});
});

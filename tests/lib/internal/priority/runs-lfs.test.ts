/**
 * Which pre-push hooks hand the push to git-lfs: a push that spares the
 * LFS scan leaves those out, so a hook taken for one that is not is a
 * check that never runs. On 10 December a push gate built as a program
 * held the words in an error message and was left out of nearly every
 * push.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runsLfs } from "../../../../lib/internal/priority/push-hooks.mjs";

const RUNS = 'git lfs pre-push "$@"';

let root: string;

const written = (name: string, holds: string | Buffer) => {
	const path = join(root, name);
	writeFileSync(path, holds);
	chmodSync(path, 0o755);
	return path;
};

const script = (name: string, ...lines: string[]) =>
	written(name, `#!/bin/sh\n${lines.join("\n")}\n`);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "runs-lfs-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("a hook that hands the push to git-lfs", () => {
	it.each([
		["as the hook git-lfs installs does", RUNS],
		["in a function's body, its input given", `  ${RUNS} <"$input_file"`],
		["by exec", `exec ${RUNS}`],
		["by command", `\tcommand ${RUNS}`],
	])("is a script with a line that runs it, %s", (_how, line) => {
		expect(runsLfs(script("hook", "set -e", line)), line).toBe(true);
	});

	it("is such a script reached through a link", () => {
		const link = join(root, "link");
		symlinkSync(script("hook", RUNS), link);

		expect(runsLfs(link), "a link to it").toBe(true);
	});

	it("is read well into its bound, as a long hook is", () => {
		const padding = Array.from({ length: 600 }, () => `# ${"x".repeat(98)}`);

		expect(runsLfs(script("long", ...padding, RUNS)), "60 KiB in").toBe(true);
	});
});

describe("a hook that is not git-lfs's", () => {
	it.each([
		["in a comment", "# runs before git lfs pre-push"],
		["after a command, in a comment", "exit 0 # git lfs pre-push"],
		["in a message", 'echo "error: git lfs pre-push failed" >&2'],
		["as another command's words", "echo git lfs pre-push"],
		["as the opening of a longer word", "git lfs pre-pushes"],
		["as the opening of another command", "git lfs pre-push-check"],
	])("is a script that only names the words, %s", (_how, line) => {
		expect(runsLfs(script("gate", "set -e", line)), line).toBe(false);
	});

	it("is a program that holds the words", () => {
		const program = Buffer.concat([
			Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]),
			Buffer.from(`\n${RUNS}\n`),
		]);

		expect(runsLfs(written("gate", program)), "a program").toBe(false);
	});

	it("is a file that opens as a script and holds a NUL", () => {
		const mixed = Buffer.concat([
			Buffer.from("#!/bin/sh\nexit 0\n"),
			Buffer.from([0]),
			Buffer.from(`\n${RUNS}\n`),
		]);

		expect(runsLfs(written("mixed", mixed)), "a NUL in it").toBe(false);
	});

	it("is a file without a script's opening line", () => {
		expect(runsLfs(written("bare", `${RUNS}\n`)), "no #! line").toBe(false);
	});

	it("is a script whose line that runs it stands past the bound", () => {
		const padding = Array.from({ length: 700 }, () => `# ${"x".repeat(98)}`);

		expect(runsLfs(script("long", ...padding, RUNS)), "past 64 KiB").toBe(
			false,
		);
	});

	it("is anything that is no plain file, and none of them is waited on", () => {
		const pipe = join(root, "pipe");
		execFileSync("mkfifo", [pipe]);
		chmodSync(pipe, 0o755);

		expect(runsLfs(pipe), "a pipe nobody writes to").toBe(false);
		expect(runsLfs(root), "a folder").toBe(false);
		expect(runsLfs(join(root, "absent")), "a missing file").toBe(false);
	});
});

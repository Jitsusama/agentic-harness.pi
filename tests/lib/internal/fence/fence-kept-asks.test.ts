/**
 * The folder a session's typed asks for a review are kept in while pi
 * starts again lies beneath pi's state in the home, which the fence
 * holds read-only: through a real bubblewrap, a fenced command reads
 * a record there and can neither write one nor take one, so nothing a
 * session runs can ask in its person's name. The cases skip only
 * where no bubblewrap can make a namespace, as inside another sandbox.
 */

import { spawnSync } from "node:child_process";
import {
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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keptFolder } from "../../../../extensions/review-integration/asked-kept.ts";
import { fenceArgs } from "../../../../lib/internal/fence/fence.ts";
import { workingBwrap } from "./support/working-bwrap.ts";

const bwrap = workingBwrap();

/** The keeping of asks, which each process loads as pi does. */
const ASKED_KEPT = new URL(
	"../../../../extensions/review-integration/asked-kept.ts",
	import.meta.url,
).pathname;

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";

/** Writes this session's record, or takes it, saying what came of it. */
const KEEPER = `
const [module, does, folder, session] = process.argv.slice(2);
const { keepingOf, takeKept, writeKept } = await import(module);
const keeping = keepingOf(folder, session);
const kept = {
	order: 1,
	asks: [{ at: 1, order: 1, hash: "a".repeat(64), names: [{ repo: "octo/widgets", number: "7" }] }],
	settled: [],
	declined: [],
};
process.stdout.write(
	JSON.stringify(does === "write" ? writeKept(keeping, kept) : takeKept(keeping)),
);
`;

let base = "";
let home = "";
let run = "";
let folder = "";

beforeEach(() => {
	base = realpathSync(mkdtempSync(join(tmpdir(), "fka-")));
	home = join(base, "home");
	run = join(base, "run");
	mkdirSync(home);
	mkdirSync(run, { mode: 0o700 });
	const kept = keptFolder({
		platform: "linux",
		env: {},
		home,
		state: join(home, ".local", "state", "pi", "a-package", "review"),
	});
	if (kept === undefined) throw new Error("no folder asks are kept in");
	folder = kept;
	writeFileSync(join(base, "keeper.mts"), KEEPER);
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

describe.skipIf(bwrap === undefined)(
	"the folder asks are kept in, through a real bubblewrap",
	() => {
		/** What the keeper said, fenced or not, asked to write or to take. */
		const keeper = (does: "write" | "take", inFence: boolean): string => {
			const node = [
				process.execPath,
				"--experimental-strip-types",
				"--no-warnings",
				join(base, "keeper.mts"),
				ASKED_KEPT,
				does,
				folder,
				SESSION,
			];
			const [program, ...args] = inFence
				? [
						bwrap ?? "bwrap",
						"--unshare-user",
						...fenceArgs({ home, runtimeDir: run }),
						...node,
					]
				: node;
			const ran = spawnSync(program ?? "bwrap", args, { encoding: "utf8" });
			return ran.status === 0
				? ran.stdout
				: `exit ${ran.status}: ${ran.stderr}`;
		};

		/** Whether `script` succeeds as a fenced command. */
		const fencedShell = (script: string): boolean =>
			spawnSync(bwrap ?? "bwrap", [
				"--unshare-user",
				...fenceArgs({ home, runtimeDir: run }),
				"sh",
				"-c",
				script,
			]).status === 0;

		it("lets a pi outside the fence write a record and take it back", () => {
			expect(keeper("write", false)).toBe("true");
			expect(JSON.parse(keeper("take", false)).order).toBe(1);
		}, 60_000);

		it("lets a fenced command read a record, and never write, replace or remove one", () => {
			keeper("write", false);
			const record = join(folder, `${SESSION}.json`);
			const before = readFileSync(record, "utf8");

			expect(fencedShell(`cat '${record}'`), "it is read inside").toBe(true);
			expect(
				fencedShell(`echo forged > '${record}'`),
				"it is written inside",
			).toBe(false);
			expect(
				fencedShell(`echo forged > '${folder}/other.json'`),
				"another is made inside",
			).toBe(false);
			const forged = join(base, "forged");
			expect(
				fencedShell(`echo forged > '${forged}'`),
				"a file beside is written inside",
			).toBe(true);
			expect(
				fencedShell(`mv '${forged}' '${record}'`),
				"it is replaced inside",
			).toBe(false);
			expect(fencedShell(`rm '${record}'`), "it is removed inside").toBe(false);
			expect(readFileSync(record, "utf8")).toBe(before);
			expect(readdirSync(folder)).toEqual([`${SESSION}.json`]);
		}, 60_000);

		it("gives a pi a fenced command starts nothing of the record, and leaves it for the session's own", () => {
			keeper("write", false);

			const inside = keeper("take", true);
			const outside = keeper("take", false);

			expect(inside).toBe('"lost"');
			expect(JSON.parse(outside).asks).toHaveLength(1);
		}, 60_000);

		it("keeps nothing a fenced pi is asked to write", () => {
			expect(keeper("write", true)).toBe("false");
			expect(readdirSync(folder)).toEqual([]);
		}, 60_000);
	},
);

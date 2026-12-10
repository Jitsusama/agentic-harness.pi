/**
 * A process in a pid namespace below this one, made by a real
 * bubblewrap and judged from outside through the kernel's own /proc:
 * what every stand-in listing in `process-ticks.test.ts` claims of it.
 * The record is written inside the namespace by the code that writes a
 * tree holder's, so the two sides must agree on a start as they do on a
 * machine. Skipped where bubblewrap can't make a namespace.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { pidNamespaceHere } from "../../../lib/internal/process/pid-namespace.ts";
import {
	type SpacedOwner,
	tickedStanding,
} from "../../../lib/internal/process-ticks.ts";
import { until } from "../../support/until.ts";

/** A pid namespace of its own over this machine's files, read only. */
const BWRAP = [
	"--unshare-pid",
	"--ro-bind",
	"/",
	"/",
	"--proc",
	"/proc",
	"--dev",
	"/dev",
];

const makesNamespace =
	process.platform === "linux" &&
	spawnSync("bwrap", [...BWRAP, "true"]).status === 0;

const LIB = fileURLToPath(
	new URL("../../../lib/internal/process-ticks.ts", import.meta.url),
);

/** Says its own record as a tree's holder writes it, then waits to be let go. */
const WRITER = `import { inItsSpace, tickedOwnerNow, tickFacts } from ${JSON.stringify(LIB)};
const owner = await tickedOwnerNow(tickFacts);
console.log(JSON.stringify(owner && inItsSpace(owner, tickFacts)));
process.stdin.resume();
process.stdin.on("end", () => process.exit(0));
`;

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) {
		rmSync(dir, { recursive: true, force: true });
	}
});

it.runIf(makesNamespace)(
	"a process a real namespace counts is found from outside while it lives, and not after",
	{ timeout: 30_000 },
	async () => {
		const dir = mkdtempSync(join(tmpdir(), "ticks-kernel-"));
		dirs.push(dir);
		const script = join(dir, "writer.mts");
		writeFileSync(script, WRITER);
		const child = spawn(
			"bwrap",
			[
				...BWRAP,
				process.execPath,
				"--experimental-strip-types",
				"--no-warnings",
				script,
			],
			{ stdio: ["pipe", "pipe", "inherit"] },
		);
		const ended = new Promise<void>((resolve) => {
			child.once("exit", () => resolve());
		});
		let said = "";
		child.stdout.on("data", (chunk: Buffer) => {
			said += chunk.toString("utf8");
		});
		try {
			await until(
				"the process below to say its record",
				() => said.includes("\n") || child.exitCode !== null,
				20_000,
			);
			const owner = JSON.parse(said) as SpacedOwner;
			const { startTicks: _ticks, bootId: _boot, ...plain } = owner;

			expect(
				owner.pidSpace !== undefined && owner.pidSpace !== pidNamespaceHere(),
				`it counts its pid in a namespace of its own, and said ${said}`,
			).toBe(true);
			expect(
				await tickedStanding(owner),
				"found by the pid it calls itself and its start in ticks",
			).toBe("running");
			expect(
				await tickedStanding(plain),
				"found by its start in milliseconds, which both sides work out alike",
			).toBe("running");

			child.stdin.end();
			await ended;
			await until(
				"the process below to read as no longer running",
				async () => (await tickedStanding(owner)) !== "running",
				10_000,
			);
		} finally {
			child.kill("SIGKILL");
		}
	},
);

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { waitsForTurn } from "../../../../lib/internal/priority/turn.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "turn-sent-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("heavy work given its turn", () => {
	it("is told the file where a sender says the machine it handed the run to", () => {
		for (const name of ["queue.json", "j4.job", "j4.turn"]) {
			writeFileSync(join(dir, name), "");
		}
		const work = `echo "$PI_QUEUE_SENT"; bash -c 'echo osprey > "$PI_QUEUE_SENT"'`;
		const ran = spawnSync(
			"bash",
			["-c", `${waitsForTurn(dir, 5, 60)?.("j4")}\n${work}`],
			{ timeout: 20_000 },
		);
		expect(ran.status, ran.stderr.toString()).toBe(0);
		expect(ran.stdout.toString()).toBe(`${join(dir, "j4.sent")}\n`);
		expect(
			readFileSync(join(dir, "j4.sent"), "utf8"),
			"a program the work starts is told the file too",
		).toBe("osprey\n");
	});
});

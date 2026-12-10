import {
	appendFileSync,
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	readStamp,
	stampedPass,
} from "../../../extensions/spend-workflow/keeper.ts";
import type { IndexOutcome } from "../../../extensions/spend-workflow/report.ts";

let scratch: string | null = null;

afterEach(() => {
	if (scratch) rmSync(scratch, { recursive: true, force: true });
	scratch = null;
});

function folder(): string {
	scratch = mkdtempSync(join(tmpdir(), "ledger-pass-says-"));
	return scratch;
}

/** Every count a pass holds, each its own number so none stands for another. */
const OUTCOME: IndexOutcome = {
	files: 31,
	scanned: 12,
	skipped: 19,
	lines: 4000,
	unparseable: 3,
	inserted: 7,
	duplicates: 650,
	insertedCalls: 41,
	duplicateCalls: 900,
	insertedDropped: 5,
	resumed: 10,
	refused: [],
	bytesRead: 123_456,
	readWhole: [{ log: "2026-12-10T08-00-00-000Z_one.jsonl", bytes: 99_000 }],
	seconds: 3.2,
};

const failing = (): Promise<IndexOutcome> =>
	Promise.reject(new Error("database is locked"));

/** The passes kept beside the ledger, one a line, oldest first. */
function passes(dir: string): Record<string, unknown>[] {
	return readFileSync(join(dir, "ledger-passes.jsonl"), "utf8")
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("what a pass says of itself", () => {
	it("stamps every count the pass holds, not its new turns alone", async () => {
		const dir = folder();

		await stampedPass(dir, "keeper", async () => ({ ...OUTCOME }));

		// The stamp counted new turns and left calls out, so a pass that
		// took in calls alone read as having taken nothing.
		expect(readStamp(dir)).toMatchObject({
			files: 31,
			scanned: 12,
			skipped: 19,
			lines: 4000,
			unparseable: 3,
			inserted: 7,
			duplicates: 650,
			insertedCalls: 41,
			duplicateCalls: 900,
			insertedDropped: 5,
			resumed: 10,
			bytesRead: 123_456,
			readWhole: OUTCOME.readWhole,
		});
	});

	it("stamps the ledger's and its write-ahead log's bytes as the pass began and ended", async () => {
		const dir = folder();
		writeFileSync(join(dir, "ledger.db"), "x".repeat(100));
		writeFileSync(join(dir, "ledger.db-wal"), "x".repeat(10));

		await stampedPass(dir, "keeper", async () => {
			appendFileSync(join(dir, "ledger.db"), "x".repeat(150));
			appendFileSync(join(dir, "ledger.db-wal"), "x".repeat(30));
			return OUTCOME;
		});

		expect(readStamp(dir)).toMatchObject({
			bytes: { ledger: [100, 250], wal: [10, 40] },
		});
	});

	it("stamps no bytes for a ledger that is not there", async () => {
		const dir = folder();

		await stampedPass(dir, "tool", async () => ({ ...OUTCOME }));

		expect(readStamp(dir)).toMatchObject({
			bytes: { ledger: [0, 0], wal: [0, 0] },
		});
	});

	it("stamps what a failed pass left the ledger at", async () => {
		const dir = folder();
		writeFileSync(join(dir, "ledger.db"), "x".repeat(100));

		await expect(
			stampedPass(dir, "keeper", () => {
				appendFileSync(join(dir, "ledger.db"), "x".repeat(50));
				return failing();
			}),
		).rejects.toThrow("database is locked");

		expect(readStamp(dir)).toMatchObject({
			ok: false,
			bytes: { ledger: [100, 150], wal: [0, 0] },
		});
	});

	it("keeps a line for every pass that ended, the newest last", async () => {
		const dir = folder();

		await stampedPass(dir, "tool", async () => ({ ...OUTCOME }));
		await expect(stampedPass(dir, "keeper", failing)).rejects.toThrow();
		await stampedPass(dir, "measure", async () => ({
			...OUTCOME,
			inserted: 8,
		}));

		const kept = passes(dir);
		expect(kept.map((pass) => [pass.by, pass.ok])).toEqual([
			["tool", true],
			["keeper", false],
			["measure", true],
		]);
		// The stamp holds only the last pass; the lines are how a day of
		// them is read afterwards.
		expect(kept[2]).toEqual(JSON.parse(JSON.stringify(readStamp(dir))));
	});

	it("holds the lines it keeps to a bound, dropping the oldest whole", async () => {
		const dir = folder();
		const old = `${JSON.stringify({ at: "2026-12-01T00:00:00.000Z", ok: true, pad: "x".repeat(1000) })}\n`;
		writeFileSync(join(dir, "ledger-passes.jsonl"), old.repeat(400));

		await stampedPass(dir, "keeper", async () => ({ ...OUTCOME }));

		const size = statSync(join(dir, "ledger-passes.jsonl")).size;
		expect(size, "bytes kept").toBeLessThanOrEqual(256 * 1024);
		const kept = passes(dir);
		expect(kept.length, "lines kept").toBeGreaterThan(100);
		expect(kept.at(-1)).toMatchObject({ by: "keeper", inserted: 7 });
		expect(kept[0]).toMatchObject({ at: "2026-12-01T00:00:00.000Z" });
	});

	it("drops no more of the oldest lines than the bound asks", async () => {
		const dir = folder();
		const old = `${JSON.stringify({ at: "2026-12-01T00:00:00.000Z", ok: true, pad: "x".repeat(1000) })}\n`;
		writeFileSync(join(dir, "ledger-passes.jsonl"), old.repeat(400));

		await stampedPass(dir, "keeper", async () => ({ ...OUTCOME }));

		const size = statSync(join(dir, "ledger-passes.jsonl")).size;
		expect(
			size + Buffer.byteLength(old),
			"one more old line would not have fitted",
		).toBeGreaterThan(256 * 1024);
	});

	it("keeps a pass whose own line is past what a line may hold, cut short, with the lines before it", async () => {
		const dir = folder();
		await stampedPass(dir, "tool", async () => ({ ...OUTCOME }));

		// What a pass refused is as long as the logs it read whole are many.
		await stampedPass(dir, "keeper", async () => ({
			...OUTCOME,
			refused: Array.from(
				{ length: 4000 },
				(_, at) => `${at}: ${"x".repeat(80)}`,
			),
		}));

		const kept = passes(dir);
		expect(kept.map((pass) => pass.by)).toEqual(["tool", "keeper"]);
		expect(kept[1]).toMatchObject({ ok: true, inserted: 7, refused: 4000 });
		expect(kept[1]?.cut, "the bytes its whole line had").toBeGreaterThan(
			256 * 1024,
		);
		// The stamp still says it whole.
		expect(readStamp(dir)?.refused?.length).toBe(4000);
	});

	it("keeps one line for a pass several callers shared", async () => {
		const dir = folder();
		const shared = Promise.resolve({ ...OUTCOME });
		const failed = new Error("database is locked");

		// A tool call that finds a pass under way in its process is handed
		// that pass, and each caller stamps it as it ends.
		await Promise.all([
			stampedPass(dir, "keeper", () => shared),
			stampedPass(dir, "tool", () => shared),
		]);
		await Promise.allSettled([
			stampedPass(dir, "keeper", () => Promise.reject(failed)),
			stampedPass(dir, "tool", () => Promise.reject(failed)),
		]);

		expect(passes(dir).map((pass) => pass.ok)).toEqual([true, false]);
	});

	it("runs the pass where the ledger's bytes can't be read", async () => {
		const dir = folder();
		// A link to itself: there, and no stat reads it.
		symlinkSync("ledger.db", join(dir, "ledger.db"));

		await expect(
			stampedPass(dir, "keeper", async () => ({ ...OUTCOME })),
		).resolves.toEqual(OUTCOME);

		expect(readStamp(dir)).toMatchObject({
			ok: true,
			bytes: { ledger: [0, 0] },
		});
	});

	it("leaves the pass alone where its line can't be kept", async () => {
		const dir = folder();
		mkdirSync(join(dir, "ledger-passes.jsonl"));

		await expect(
			stampedPass(dir, "keeper", async () => ({ ...OUTCOME })),
		).resolves.toEqual(OUTCOME);

		expect(readStamp(dir)).toMatchObject({ ok: true, inserted: 7 });
	});

	it("replaces no lines it could not read", async () => {
		const dir = folder();
		const lines = join(dir, "ledger-passes.jsonl");
		await stampedPass(dir, "tool", async () => ({ ...OUTCOME }));
		await stampedPass(dir, "tool", async () => ({ ...OUTCOME }));
		chmodSync(lines, 0o000);

		await stampedPass(dir, "keeper", async () => ({ ...OUTCOME }));

		chmodSync(lines, 0o600);
		// Where the read is refused the two stand; an account no mode
		// refuses reads them and keeps a third.
		expect(passes(dir).length, "lines kept").toBeGreaterThanOrEqual(2);
	});
});

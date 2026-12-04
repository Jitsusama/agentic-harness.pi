/** A heap snapshot of a conversation's process: where, how private, its summary, its sweep and when refused. */
import { chmodSync, readdirSync, statSync, writeFileSync } from "node:fs";
import {
	mkdir,
	mkdtemp,
	open,
	readdir,
	readFile,
	rm,
	stat,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	keepSwept,
	RAW_FOLDER,
	SNAPSHOT_KEPT_MS,
	SWEEP_EVERY_MS,
	snapshotFolder,
	snapshotHeap,
} from "../../../host/service/heap-snapshot.ts";
import {
	type HeapSummary,
	parseHeapSummary,
	parseSumFailure,
	writeSummary,
} from "../../../host/service/heap-summary.ts";
import { FENCE_HIDDEN } from "../../../lib/internal/fence/fence-hidden.ts";

const ONE = "01a1cf4a-a681-7237-bce7-2ce6dbc70547";
const AT = new Date("2026-11-27T08:00:00.000Z");
const OWNER_ONLY_FOLDER = 0o700;
const OWNER_ONLY_FILE = 0o600;
const PERMISSIONS = 0o777;
const MIB = 1024 * 1024;
/** Enough of a snapshot to see it opens as V8's format does. */
const OPENING_BYTES = 64;
/** A whole process's heap written by V8 itself, on a busy machine. */
const REAL_WRITE_MS = 60_000;
const MS_PER_MINUTE = 60_000;
const STAMP = "2026-11-27T08-00-00.000Z";
/** A summary as a sum would write one. */
const FIGURES: HeapSummary = {
	nodes: 3,
	selfSize: 96,
	byType: [{ type: "object", count: 3, selfSize: 96 }],
	byTypeAndName: [{ type: "object", name: "Thing", count: 3, selfSize: 96 }],
	largeStrings: { atLeast: 65_536, count: 0, selfSize: 0 },
};
/** A sum that writes FIGURES as the summing process would, in this one. */
const summed = {
	sum: (_raw: string, into: string) => {
		writeSummary(FIGURES, into);
		return Promise.resolve();
	},
};

/**
 * A sum still running, so the raw file stays as written: one summed is
 * removed, journal or not.
 */
const summing = { sum: () => new Promise<void>(() => undefined) };

let dir: string;
let folder: string;
let raws: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "heap-snapshot-"));
	folder = join(dir, "state", "heap-snapshots");
	raws = join(folder, RAW_FOLDER);
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** A clock that reads `first`, then `first + ms`, as a write that took `ms`. */
function clockTaking(ms: number, first = 1000): () => number {
	let reads = 0;
	return () => first + (reads++ === 0 ? 0 : ms);
}

describe("a heap snapshot", () => {
	it("is written to a file named by the conversation and the time, and answered with its size, its pause and who asked", () => {
		const said: string[] = [];
		const modes: number[] = [];
		const answer = snapshotHeap(
			ONE,
			"idle",
			{ by: "scripts/host-memory.ts" },
			{
				...summed,
				folder,
				now: () => AT,
				clock: clockTaking(2400),
				say: (line) => said.push(line),
				write: (file) => {
					// What another reader would find while V8 writes into it.
					modes.push(statSync(file).mode & PERMISSIONS);
					writeFileSync(file, Buffer.alloc(3 * MIB));
				},
			},
		);

		expect(answer).toStrictEqual({
			sessionId: ONE,
			file: join(raws, `${ONE}-${STAMP}.heapsnapshot`),
			summary: join(folder, `${ONE}-${STAMP}.summary.json`),
			keepsRaw: false,
			bytes: 3 * MIB,
			tookMs: 2400,
		});
		expect(modes, "owner-only before V8 writes a byte").toEqual([
			OWNER_ONLY_FILE,
		]);
		expect(said).toEqual([
			`Wrote a heap snapshot of conversation ${ONE}'s process, 3 MiB, to ${answer.file}, asked by what named itself scripts/host-memory.ts over the control socket; its thread stopped for 2400 ms`,
		]);
	});

	it("is written for an asker that didn't name itself, the journal saying so", () => {
		const said: string[] = [];
		const answer = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				...summed,
				folder,
				clock: clockTaking(10),
				say: (line) => said.push(line),
				write: () => undefined,
			},
		);

		expect(said).toEqual([
			`Wrote a heap snapshot of conversation ${ONE}'s process, 0 MiB, to ${answer.file}, asked by a control request that didn't say who sent it; its thread stopped for 10 ms`,
		]);
	});

	it("names its asker on one plain line, whatever the name holds", () => {
		const said: string[] = [];
		snapshotHeap(
			ONE,
			"idle",
			{ by: "one\nWrote a heap snapshot\u001b[2J" },
			{
				...summed,
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
			},
		);

		expect(said[0]).toContain(
			"asked by what named itself one Wrote a heap snapshot [2J over the control socket",
		);
	});

	it("names its asker with no bidi override, isolate or line separator left to reorder the line", () => {
		const said: string[] = [];
		snapshotHeap(
			ONE,
			"idle",
			{ by: "one\u202Eowt\u2066three\u2069\u2028four\u200F" },
			{
				...summed,
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
			},
		);

		expect(said[0]).toContain(
			"asked by what named itself one owt three  four  over the control socket",
		);
	});

	it("keeps the raw file in a hidden folder, it and both folders for the owner alone, folders already there too", async () => {
		await mkdir(raws, { recursive: true, mode: 0o755 });
		await mkdir(folder, { recursive: true, mode: 0o755 });
		const { file } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				...summing,
				folder,
				write: () => undefined,
			},
		);

		expect(file.startsWith(`${raws}/`), "in the hidden folder").toBe(true);
		expect((await stat(folder)).mode & PERMISSIONS).toBe(OWNER_ONLY_FOLDER);
		expect((await stat(raws)).mode & PERMISSIONS).toBe(OWNER_ONLY_FOLDER);
		expect((await stat(file)).mode & PERMISSIONS).toBe(OWNER_ONLY_FILE);
	});

	it("is summed into an owner-only summary beside the hidden folder, then its raw file removed, the journal saying when and how long", async () => {
		const said: string[] = [];
		const asked: string[][] = [];
		const { file, summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				now: () => AT,
				clock: clockTaking(900),
				say: (line) => said.push(line),
				write: () => undefined,
				sum: (raw, into) => {
					asked.push([raw, into]);
					return summed.sum(raw, into);
				},
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(asked).toEqual([[file, summary]]);
		expect(summary).toBe(join(folder, `${ONE}-${STAMP}.summary.json`));
		expect((await stat(summary)).mode & PERMISSIONS).toBe(OWNER_ONLY_FILE);
		expect(
			parseHeapSummary(JSON.parse(await readFile(summary, "utf8"))),
		).toEqual(FIGURES);
		expect(said[1]).toBe(
			`Summed heap snapshot ${file} into ${summary} in 0 ms, and removed the raw file`,
		);
		// The fence hides the raw file from its asker, who can't remove it.
		await expect(stat(file), "the raw file is gone").rejects.toThrow("ENOENT");
	});

	it("removes the raw file once summed though no journal is attached", async () => {
		let sums = 0;
		const { file } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				now: () => AT,
				write: (into) => writeFileSync(into, "raw"),
				sum: async (raw, into) => {
					await summed.sum(raw, into);
					sums += 1;
				},
			},
		);

		await vi.waitFor(() => expect(sums).toBe(1));
		await vi.waitFor(() =>
			expect(stat(file), "the raw file is gone").rejects.toThrow("ENOENT"),
		);
	});

	it("keeps the raw file once summed when its asker asks, until the sweep, answering so", async () => {
		const said: string[] = [];
		const answer = snapshotHeap(
			ONE,
			"idle",
			{ keepRaw: true },
			{
				...summed,
				folder,
				say: (line) => said.push(line),
				write: (into) => writeFileSync(into, "raw"),
			},
		);

		expect(answer).toMatchObject({ keepsRaw: true });
		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(said[1]).toMatch(
			/, keeping the raw file, as its asker asked, until the sweep, once 120 minutes old$/,
		);
		expect(await readFile(answer.file, "utf8"), "the raw file stays").toBe(
			"raw",
		);
		await expect(stat(answer.summary)).resolves.toBeDefined();
	});

	// Root unlinks from a folder whatever its mode, so the refusal this
	// leans on never comes there (F28/F35/F41/F47 on #2504).
	it.skipIf(process.getuid?.() === 0)(
		"says a summed raw file that can't be removed stays for the sweep, and why",
		async () => {
			const said: string[] = [];
			// Given back whatever the test does, so afterEach can remove it.
			try {
				const { file } = snapshotHeap(
					ONE,
					"idle",
					{},
					{
						folder,
						say: (line) => said.push(line),
						write: (into) => writeFileSync(into, "raw"),
						sum: (raw, into) => {
							// A folder whose files can't be unlinked.
							chmodSync(raws, 0o500);
							return summed.sum(raw, into);
						},
					},
				);

				await vi.waitFor(() => expect(said).toHaveLength(2));
				expect(said[1]).toMatch(
					/, but the raw file could not be removed, so it stays until the sweep, once 120 minutes old: EACCES/,
				);
				expect(await readFile(file, "utf8")).toBe("raw");
			} finally {
				chmodSync(raws, OWNER_ONLY_FOLDER);
			}
		},
	);

	it("keeps the raw file when its sum fails, the journal and the summary's place saying why", async () => {
		const said: string[] = [];
		const { file, summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				say: (line) => said.push(line),
				write: (into) => writeFileSync(into, "raw"),
				sum: () =>
					Promise.reject(new Error("the summing process ended with status 1")),
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(said[1]).toMatch(
			new RegExp(
				`^Heap snapshot ${file} could not be summed after \\d+ ms, so the raw file stays until the sweep, once 120 minutes old: the summing process ended with status 1$`,
			),
		);
		expect(await readFile(file, "utf8"), "the raw file stays").toBe("raw");
		expect(
			parseSumFailure(JSON.parse(await readFile(summary, "utf8"))),
			"its asker reads why, rather than waiting for a summary never coming",
		).toEqual({ failed: "the summing process ended with status 1" });
		expect((await stat(summary)).mode & PERMISSIONS).toBe(OWNER_ONLY_FILE);
	});

	it("says a sum failed when it ends without writing its summary", async () => {
		const said: string[] = [];
		const { summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
				sum: () => Promise.resolve(),
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(said[1]).toMatch(
			/could not be summed after \d+ ms, .*: it ended without writing its summary$/,
		);
		expect(
			parseSumFailure(JSON.parse(await readFile(summary, "utf8"))),
		).toEqual({ failed: "it ended without writing its summary" });
	});

	it("says why a sum failed in place of the half a summary it left", async () => {
		const said: string[] = [];
		const { summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
				sum: async (_raw, into) => {
					await writeFile(into, "{");
					throw new Error("the summing process ended by SIGKILL");
				},
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(
			parseSumFailure(JSON.parse(await readFile(summary, "utf8"))),
		).toEqual({ failed: "the summing process ended by SIGKILL" });
	});

	it("keeps a whole summary its sum wrote as it failed, saying so", async () => {
		const said: string[] = [];
		const { summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
				sum: async (raw, into) => {
					await summed.sum(raw, into);
					throw new Error("the summing process ended by SIGKILL");
				},
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(said[1]).toMatch(
			/: the summing process ended by SIGKILL; its summary was written whole all the same, so it stays at /,
		);
		expect(
			parseHeapSummary(JSON.parse(await readFile(summary, "utf8"))),
		).toEqual(FIGURES);
	});

	it("says in the journal when it can't say why a sum failed where its summary would be", async () => {
		const said: string[] = [];
		const { summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
				sum: async (_raw, into) => {
					// A folder where the failure is written aside, so it can't be.
					await mkdir(`${into}.failed.partial`);
					throw new Error("the summing process ended with status 1");
				},
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(said[1]).toContain(
			`: the summing process ended with status 1; nor could it say so at ${summary}: `,
		);
		await expect(stat(summary)).rejects.toThrow("ENOENT");
	});

	it("keeps the raw file when its sum throws as it starts, still answering", async () => {
		const said: string[] = [];
		const { file } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				folder,
				say: (line) => said.push(line),
				write: () => undefined,
				sum: () => {
					throw new Error("spawn ENOENT");
				},
			},
		);

		await vi.waitFor(() => expect(said).toHaveLength(2));
		expect(said[1]).toContain("could not be summed");
		expect(said[1]).toContain("spawn ENOENT");
		await expect(stat(file)).resolves.toBeDefined();
	});

	it("is refused while its conversation is busy, writing nothing", async () => {
		let wrote = false;
		expect(() =>
			snapshotHeap(
				ONE,
				"busy",
				{},
				{
					...summed,
					folder,
					write: () => {
						wrote = true;
					},
				},
			),
		).toThrow("is busy, and a heap snapshot stops its thread");
		expect(wrote, "V8 never asked to write").toBe(false);
		await expect(readdir(folder), "no folder made either").rejects.toThrow();
	});

	it("never writes over a file already there under its name", async () => {
		await mkdir(folder, { recursive: true });
		await mkdir(raws, { recursive: true });
		const file = join(raws, `${ONE}-${STAMP}.heapsnapshot`);
		await writeFile(file, "kept");

		expect(() =>
			snapshotHeap(
				ONE,
				"idle",
				{},
				{
					...summed,
					folder,
					now: () => AT,
					write: () => undefined,
				},
			),
		).toThrow("EEXIST");
	});

	it("first removes the raw files and summaries left past their time, and nothing else there", async () => {
		await mkdir(raws, { recursive: true });
		const staleRaw = join(raws, "stale.heapsnapshot");
		const staleSummary = join(folder, "stale.summary.json");
		// Where a host from before the hidden folder wrote its raw files.
		const staleBeside = join(folder, "beside.heapsnapshot");
		const kept = [
			join(raws, "young.heapsnapshot"),
			join(folder, "young.summary.json"),
			join(folder, "notes.txt"),
			join(raws, "notes.txt"),
		];
		const past = new Date(AT.getTime() - SNAPSHOT_KEPT_MS - MS_PER_MINUTE);
		const inTime = new Date(AT.getTime() - SNAPSHOT_KEPT_MS + MS_PER_MINUTE);
		for (const file of [staleRaw, staleSummary, staleBeside, ...kept]) {
			await writeFile(file, "x");
			const when = file.includes("young") ? inTime : past;
			await utimes(file, when, when);
		}
		const said: string[] = [];

		const { file, summary } = snapshotHeap(
			ONE,
			"idle",
			{},
			{
				...summed,
				folder,
				now: () => AT,
				say: (line) => said.push(line),
				write: () => undefined,
			},
		);

		// Read at once, before the sum settles and its raw file is removed,
		// which an await here could let happen first on a busy machine.
		expect(readdirSync(raws).sort()).toEqual(
			["notes.txt", "young.heapsnapshot", file.slice(raws.length + 1)].sort(),
		);
		await vi.waitFor(() => expect(said).toHaveLength(5));
		expect((await readdir(folder)).sort()).toEqual(
			[
				RAW_FOLDER,
				"notes.txt",
				"young.summary.json",
				summary.slice(folder.length + 1),
			].sort(),
		);
		const minutes = SNAPSHOT_KEPT_MS / MS_PER_MINUTE + 1;
		expect(said.slice(0, 3)).toEqual([
			`Removed heap snapshot ${staleRaw}, written ${minutes} minutes ago`,
			`Removed heap snapshot ${staleBeside}, written ${minutes} minutes ago`,
			`Removed heap snapshot summary ${staleSummary}, written ${minutes} minutes ago`,
		]);
	});

	it("still snapshots when the sweep can't remove a file past its time, the journal saying why", async () => {
		await mkdir(raws, { recursive: true });
		// A folder by a summary's name: no plain removal takes it.
		const stuck = join(folder, "stuck.summary.json");
		await mkdir(join(stuck, "inside"), { recursive: true });
		const past = new Date(AT.getTime() - SNAPSHOT_KEPT_MS - MS_PER_MINUTE);
		await utimes(stuck, past, past);
		const said: string[] = [];

		// Kept once summed, so the stat below can't race its removal.
		const { file } = snapshotHeap(
			ONE,
			"idle",
			{ keepRaw: true },
			{
				...summed,
				folder,
				now: () => AT,
				say: (line) => said.push(line),
				write: () => undefined,
			},
		);

		await expect(stat(file), "the snapshot is written").resolves.toBeDefined();
		expect(said[0]).toMatch(
			new RegExp(
				`^Could not remove heap snapshot summary ${stuck}, though it may be past its time: `,
			),
		);
		expect(said[1]).toContain("Wrote a heap snapshot");
	});

	it("removes the partial file of a write that fails, saying so, and still fails", async () => {
		const said: string[] = [];
		expect(() =>
			snapshotHeap(
				ONE,
				"idle",
				{ by: "scripts/host-memory.ts" },
				{
					...summed,
					folder,
					clock: clockTaking(700),
					say: (line) => said.push(line),
					write: (file) => {
						writeFileSync(file, "half");
						throw new Error("ENOSPC: no space left on device");
					},
				},
			),
		).toThrow("ENOSPC");

		expect(await readdir(raws), "no partial snapshot kept").toEqual([]);
		expect(said).toEqual([
			`A heap snapshot of conversation ${ONE}'s process, asked by what named itself scripts/host-memory.ts over the control socket, failed after 700 ms, and its partial file was removed: ENOSPC: no space left on device`,
		]);
	});

	it(
		"is V8's own snapshot unless told how to write one, into the file made for it",
		async () => {
			const { file, bytes } = snapshotHeap(
				ONE,
				"idle",
				{},
				{
					...summing,
					folder,
				},
			);

			expect(bytes, "a whole process's heap").toBeGreaterThan(MIB);
			expect((await stat(file)).mode & PERMISSIONS, "V8 kept its mode").toBe(
				OWNER_ONLY_FILE,
			);
			const handle = await open(file);
			const opening = Buffer.alloc(OPENING_BYTES);
			await handle.read(opening, 0, OPENING_BYTES, 0);
			await handle.close();
			expect(opening.toString("utf8"), "a V8 heap snapshot").toMatch(
				/^\{\s*"snapshot":\s*\{\s*"meta"/,
			);
		},
		REAL_WRITE_MS,
	);
});

describe("a running host's sweep", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("removes a raw file once past its time though no snapshot is asked, until stopped", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		await mkdir(raws, { recursive: true });
		const raw = join(raws, "kept.heapsnapshot");
		await writeFile(raw, "raw");
		await utimes(raw, AT, AT);
		let now = new Date(AT.getTime() + SNAPSHOT_KEPT_MS - MS_PER_MINUTE);
		const said: string[] = [];

		const stop = keepSwept({
			folder,
			now: () => now,
			say: (line) => said.push(line),
		});

		expect(await readFile(raw, "utf8"), "not yet past its time").toBe("raw");
		now = new Date(AT.getTime() + SNAPSHOT_KEPT_MS + MS_PER_MINUTE);
		vi.advanceTimersByTime(SWEEP_EVERY_MS);
		await expect(stat(raw), "swept on the timer").rejects.toThrow("ENOENT");
		expect(said).toEqual([
			`Removed heap snapshot ${raw}, written ${SNAPSHOT_KEPT_MS / MS_PER_MINUTE + 1} minutes ago`,
		]);

		stop();
		await writeFile(raw, "raw");
		await utimes(raw, AT, AT);
		vi.advanceTimersByTime(SWEEP_EVERY_MS);
		expect(await readFile(raw, "utf8"), "no sweep once stopped").toBe("raw");
	});

	it("sweeps as it starts", async () => {
		await mkdir(folder, { recursive: true });
		const summary = join(folder, "old.summary.json");
		await writeFile(summary, "{}");
		await utimes(summary, AT, AT);

		const stop = keepSwept({
			folder,
			now: () => new Date(AT.getTime() + SNAPSHOT_KEPT_MS + MS_PER_MINUTE),
		});
		stop();

		await expect(stat(summary)).rejects.toThrow("ENOENT");
	});

	it("makes the raw folder owner-only as it starts, so the fence hides it from every command after", async () => {
		const said: string[] = [];

		const stop = keepSwept({ folder, say: (line) => said.push(line) });
		stop();

		expect(said).toEqual([]);
		expect((await stat(raws)).mode & 0o777).toBe(0o700);
		expect((await stat(folder)).mode & 0o777).toBe(0o700);
	});

	it("removes a summary's partial files left past their time, as a killed sum leaves them", async () => {
		await mkdir(folder, { recursive: true });
		const stale = ["summed", "failed"].map((whom) =>
			join(folder, `old.summary.json.${whom}.partial`),
		);
		const young = join(folder, "new.summary.json.summed.partial");
		for (const file of stale) {
			await writeFile(file, "{");
			await utimes(file, AT, AT);
		}
		await writeFile(young, "{");
		const late = new Date(AT.getTime() + SNAPSHOT_KEPT_MS + MS_PER_MINUTE);
		await utimes(young, late, late);

		keepSwept({ folder, now: () => late })();

		for (const file of stale)
			await expect(stat(file)).rejects.toThrow("ENOENT");
		await expect(stat(young), "one still in time stays").resolves.toBeDefined();
	});

	it("makes the raw folder again at each sweep, once removed while the host runs", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		const stop = keepSwept({ folder });
		try {
			await rm(folder, { recursive: true });

			vi.advanceTimersByTime(SWEEP_EVERY_MS);

			expect((await stat(raws)).mode & 0o777).toBe(0o700);
		} finally {
			stop();
		}
	});

	it("makes the raw folder where the fence's hidden list says it is", () => {
		vi.stubEnv("HOME", dir);
		vi.stubEnv("XDG_STATE_HOME", "");
		try {
			const hidden = `${relative(dir, join(snapshotFolder(), RAW_FOLDER))}/`;

			expect(FENCE_HIDDEN.home).toContain(hidden);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("says why it can't look in a folder, and never throws", async () => {
		// A file where the folder should be, as a mistyped state folder leaves.
		await mkdir(join(dir, "state"), { recursive: true });
		await writeFile(folder, "not a folder");
		const said: string[] = [];

		const stop = keepSwept({ folder, say: (line) => said.push(line) });
		stop();

		expect(said).toEqual([
			expect.stringMatching(
				new RegExp(
					`^Could not make ${raws} owner-only, so the agent fence may not hide it from a command started before it is made: ENOTDIR`,
				),
			),
			expect.stringMatching(
				new RegExp(
					`^Could not look for heap snapshot files past their time in ${raws}, so none there was removed: ENOTDIR`,
				),
			),
			expect.stringMatching(
				new RegExp(
					`^Could not look for heap snapshot files past their time in ${folder}, so none there was removed: ENOTDIR`,
				),
			),
		]);
	});
});

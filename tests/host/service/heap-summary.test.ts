/** A heap snapshot summed by type: its figures, what it never names, and the process it is summed in. */
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	stat,
	truncate,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sumApart, sumEnding } from "../../../host/service/heap-sum-apart.ts";
import {
	type HeapSummary,
	LARGE_STRING_BYTES,
	OWNER_ENDED,
	parseHeapSummary,
	parseSumFailure,
	REASON_CHARS,
	SUM_LIMIT_MS,
	summarizeSnapshot,
	TOP_ROWS,
	writeSumFailure,
	writeSummary,
} from "../../../host/service/heap-summary.ts";
import { placeChildren } from "../../../lib/internal/priority/place.ts";
import { MARKER_CHARS, markerText, THINGS } from "./support/marked-heap.ts";

const MARKED_HEAP = join(import.meta.dirname, "support", "marked-heap.ts");
const OWNER_ONLY_FILE = 0o600;
const PERMISSIONS = 0o777;
/** A slice of the marker long enough that finding one means its text leaked. */
const SLICE_CHARS = 20;
/** Two snapshots of a small process, and their sums, on a busy machine. */
const PROCESS_MS = 60_000;
/**
 * One sum in a process of its own: a node started afresh, which a loaded
 * machine can keep past vitest's 5 s default though nothing is wrong.
 */
const SUM_MS = 60_000;

const run = promisify(execFile);

let dir: string;
let before: string;
let after: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "heap-summary-"));
	before = join(dir, "before.heapsnapshot");
	after = join(dir, "after.heapsnapshot");
	await run(process.execPath, [
		"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
		MARKED_HEAP,
		before,
		after,
	]);
}, PROCESS_MS);
afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** Whether `text` holds the marker, or any slice of it SLICE_CHARS long. */
function holdsMarker(text: string, marker: string): boolean {
	for (let at = 0; at + SLICE_CHARS <= marker.length; at++)
		if (text.includes(marker.slice(at, at + SLICE_CHARS))) return true;
	return false;
}

describe("a heap snapshot's summary", () => {
	it("names a class by how many instances it has", () => {
		const summary = summarizeSnapshot(after);

		expect(summary.byTypeAndName).toContainEqual({
			type: "object",
			name: "MarkedThing",
			count: THINGS,
			selfSize: expect.any(Number),
		});
		expect(summary.byTypeAndName.length).toBeLessThanOrEqual(TOP_ROWS);
		expect(summary.nodes).toBe(
			summary.byType.reduce((sum, row) => sum + row.count, 0),
		);
	});

	it("counts the marker among the strings of 64 KiB or more", () => {
		const without = summarizeSnapshot(before).largeStrings;
		const held = summarizeSnapshot(after).largeStrings;

		expect(held.atLeast).toBe(LARGE_STRING_BYTES);
		expect(held.count - without.count, "the marker alone").toBe(1);
		expect(held.selfSize - without.selfSize).toBeGreaterThanOrEqual(
			MARKER_CHARS,
		);
	});

	it(
		"holds none of the marker's text, nor any slice of it",
		async () => {
			const marker = markerText();
			const into = join(dir, "after.summary.json");

			await sumApart(after, into);

			const text = await readFile(into, "utf8");
			expect(
				(await readFile(after, "utf8")).includes(marker.slice(0, SLICE_CHARS)),
				"the raw snapshot holds its opening, as far as V8 writes a string",
			).toBe(true);
			expect(text).not.toContain(marker);
			expect(
				holdsMarker(text, marker),
				"the summary written holds no slice of the marker",
			).toBe(false);
			expect(
				holdsMarker(JSON.stringify(summarizeSnapshot(after)), marker),
				"the summary made in process holds no slice of the marker",
			).toBe(false);
		},
		SUM_MS,
	);

	it(
		"is summed in a process of its own into an owner-only file, as it sums here",
		async () => {
			const into = join(dir, "apart.summary.json");

			await sumApart(after, into);

			expect((await stat(into)).mode & PERMISSIONS).toBe(OWNER_ONLY_FILE);
			expect(
				parseHeapSummary(JSON.parse(await readFile(into, "utf8"))),
			).toEqual(summarizeSnapshot(after));
		},
		PROCESS_MS,
	);

	it(
		"is summed where the conversation runs, never in jobs where its children go",
		async () => {
			const into = join(dir, "stays.summary.json");
			const placed: number[] = [];
			const undo = placeChildren("/nowhere/cgroup.procs", (_path, pid) => {
				placed.push(pid);
			});
			try {
				const other = execFile(process.execPath, ["--version"]);
				await new Promise((resolve) => other.on("close", resolve));
				expect(placed, "a child spawned plainly is placed").toEqual([
					other.pid,
				]);

				await sumApart(after, into);

				expect(placed, "the summing process is not").toEqual([other.pid]);
			} finally {
				undo();
			}
		},
		PROCESS_MS,
	);

	it(
		"is summed in a scope of its own beside the conversation's unit, bounded",
		async () => {
			const into = join(dir, "scoped.summary.json");
			const asked = join(dir, "scoped.args");
			const runtime = join(dir, "runtime");
			await mkdir(runtime, { recursive: true });
			await writeFile(join(runtime, "bus"), "");
			// A stand-in systemd-run: it keeps what it was asked, then runs
			// what follows `--`, as systemd-run --scope does once it has the scope.
			const standIn = join(dir, "systemd-run");
			await writeFile(
				standIn,
				`#!/bin/sh\nprintf '%s\\n' "$@" > '${asked}'\nexport -p >> '${asked}'\nwhile [ "$1" != -- ]; do shift; done\nshift\nexec "$@"\n`,
				{ mode: 0o700 },
			);

			await sumApart(after, into, {
				setting: {
					platform: "linux",
					cgroup:
						"0::/user.slice/user-1000.slice/user@1000.service/agents.slice/pi-conversation-k@s.service\n",
					env: { XDG_RUNTIME_DIR: runtime, SECRET: "kept out" },
					exists: (path) => path === join(runtime, "bus"),
					find: (program) => (program === "systemd-run" ? standIn : undefined),
					name: "test",
				},
			});

			const said = await readFile(asked, "utf8");
			expect(said).toContain("--scope\n");
			expect(said).toContain("--slice=agents.slice\n");
			expect(said).toContain("--property=MemoryMax=3072M\n");
			expect(said).toContain(
				"--property=BindsTo=pi-conversation-k@s.service\n",
			);
			expect(said).toContain("--expand-environment=no\n");
			expect(said).toMatch(/XDG_RUNTIME_DIR=\S*\/runtime\b/);
			expect(said).not.toContain("SECRET");
			expect(
				parseHeapSummary(JSON.parse(await readFile(into, "utf8"))),
			).toEqual(summarizeSnapshot(after));
		},
		SUM_MS,
	);

	it(
		"is summed directly when systemd-run can't make its scope (F1 on #2523)",
		async () => {
			const runtime = join(dir, "refused-runtime");
			await mkdir(runtime, { recursive: true });
			await writeFile(join(runtime, "bus"), "");
			// A stand-in systemd-run refusing the scope, as the manager may.
			const refusing = join(dir, "systemd-run-refusing");
			await writeFile(
				refusing,
				"#!/bin/sh\necho 'Failed to start transient scope unit: Access denied' >&2\nexit 1\n",
				{ mode: 0o700 },
			);
			const setting = (run: string) => ({
				platform: "linux" as const,
				cgroup:
					"0::/user.slice/user-1000.slice/user@1000.service/agents.slice/pi-conversation-k@s.service\n",
				env: { XDG_RUNTIME_DIR: runtime },
				exists: (path: string) => path === join(runtime, "bus"),
				find: (program: string) =>
					program === "systemd-run" ? run : undefined,
				name: "refused",
			});

			for (const [run, name, why, told] of [
				[
					refusing,
					"scope",
					"it refuses the scope",
					"Failed to start transient scope unit: Access denied",
				],
				[
					join(dir, "no-systemd-run"),
					"start",
					"it won't start",
					"systemd-run wouldn't start: spawn",
				],
			] as const) {
				const into = join(dir, `refused-${name}.summary.json`);
				const said: string[] = [];
				await sumApart(after, into, {
					setting: setting(run),
					say: (line) => {
						said.push(line);
						// A journal that throws never stops the sum (F9 on #2533).
						throw new Error("the journal is gone");
					},
				});
				expect(
					parseHeapSummary(JSON.parse(await readFile(into, "utf8"))),
					why,
				).toEqual(summarizeSnapshot(after));
				// Which says systemd-run was tried, and why it ran directly (F8, F13).
				expect(said, why).toHaveLength(1);
				expect(said[0], why).toContain("runs directly");
				expect(said[0], why).toContain(told);
			}
		},
		SUM_MS * 2,
	);

	it(
		"never sums again directly once its scoped sum ran and failed (F7 on #2527)",
		async () => {
			const runtime = join(dir, "ran-runtime");
			await mkdir(runtime, { recursive: true });
			await writeFile(join(runtime, "bus"), "");
			// A sum that ran, then said a line a refusal would open with, and
			// after it just enough that the end a reason keeps opens on that
			// line (F2 on #2533).
			const like = "Failed to connect to its heap\n";
			const rest = "x".repeat(REASON_CHARS - like.length - 1);
			const ranAndFailed = join(dir, "systemd-run-ran");
			await writeFile(
				ranAndFailed,
				`#!/bin/sh\necho 'the sum began' >&2\nprintf '${like}' >&2\necho '${rest}' >&2\nexit 3\n`,
				{ mode: 0o700 },
			);
			const into = join(dir, "ran.summary.json");
			const said: string[] = [];
			await expect(
				sumApart(after, into, {
					setting: {
						platform: "linux",
						cgroup:
							"0::/user.slice/user-1000.slice/user@1000.service/agents.slice/pi-conversation-k@s.service\n",
						env: { XDG_RUNTIME_DIR: runtime },
						exists: (path) => path === join(runtime, "bus"),
						find: (program) =>
							program === "systemd-run" ? ranAndFailed : undefined,
						name: "ran",
					},
					say: (line) => said.push(line),
				}),
			).rejects.toThrow("with status 3");
			expect(existsSync(into), "no direct sum wrote a summary").toBe(false);
			expect(said, "no fallback said").toEqual([]);
		},
		SUM_MS,
	);

	it(
		"ends a sum that runs past its limit, saying so, with no summary left",
		async () => {
			vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
			try {
				const into = join(dir, "late.summary.json");
				const summing = sumApart(after, into);
				vi.advanceTimersByTime(SUM_LIMIT_MS);

				// And how it ended, as any failed sum says (F7 on #2515).
				await expect(summing).rejects.toThrow(
					new RegExp(
						`summing took longer than ${SUM_LIMIT_MS} ms, so it was ended; .*SIGKILL`,
					),
				);
				await expect(stat(into)).rejects.toThrow("ENOENT");
			} finally {
				vi.useRealTimers();
			}
		},
		SUM_MS,
	);

	it(
		"ends a sum whose process exits first, saying so where its summary would be",
		async () => {
			const into = join(dir, "orphan.summary.json");
			const exits = new EventEmitter();
			const summing = sumApart(after, into, { exits });
			exits.emit("exit");

			await expect(summing).rejects.toThrow(
				"the summing process ended by SIGKILL",
			);
			expect(parseSumFailure(JSON.parse(await readFile(into, "utf8")))).toEqual(
				{ failed: OWNER_ENDED },
			);
			expect(exits.listenerCount("exit"), "nothing left listening").toBe(0);
		},
		SUM_MS,
	);

	it(
		"never writes over a summary already there",
		async () => {
			const into = join(dir, "kept.summary.json");
			await writeFile(into, "kept");

			await expect(sumApart(after, into)).rejects.toThrow("EEXIST");
			expect(await readFile(into, "utf8")).toBe("kept");
		},
		SUM_MS,
	);

	it(
		"settles though what its process left aside can't be removed",
		async () => {
			const into = join(dir, "blocked.summary.json");
			await mkdir(`${into}.summed.partial`);

			await expect(sumApart(after, into)).rejects.toThrow(
				"the summing process ended with status 1",
			);
		},
		SUM_MS,
	);

	it(
		"is refused for a snapshot cut short, saying why",
		async () => {
			const cut = join(dir, "cut.heapsnapshot");
			await writeFile(cut, await readFile(after));
			await truncate(cut, Math.floor((await stat(after)).size / 2));

			expect(() => summarizeSnapshot(cut)).toThrow(
				"Not a heap snapshot as V8 writes one",
			);
			await expect(
				sumApart(cut, join(dir, "cut.summary.json")),
			).rejects.toThrow("Not a heap snapshot as V8 writes one");
		},
		SUM_MS,
	);
});

describe("why a sum failed", () => {
	const FIGURES: HeapSummary = {
		nodes: 1,
		selfSize: 8,
		byType: [{ type: "object", count: 1, selfSize: 8 }],
		byTypeAndName: [],
		largeStrings: { atLeast: LARGE_STRING_BYTES, count: 0, selfSize: 0 },
	};

	it("says how the process ended and the end of what it said, however much it said", () => {
		const said = `${"x".repeat(5000)}the last words`;

		const reason = sumEnding(1, null, said);

		expect(reason).toMatch(/^the summing process ended with status 1: x+/);
		expect(reason).toMatch(/the last words$/);
		expect(reason).toHaveLength(2000);
		expect(sumEnding(null, "SIGKILL", " ")).toBe(
			"the summing process ended by SIGKILL: it said nothing",
		);
	});

	it("keeps how the process ended when written, however long the reason", async () => {
		const into = join(dir, "long.summary.json");

		writeSumFailure(sumEnding(null, "SIGKILL", "y".repeat(5000)), into);

		const failed = parseSumFailure(JSON.parse(await readFile(into, "utf8")));
		expect(failed?.failed).toMatch(
			/^the summing process ended by SIGKILL: y+$/,
		);
	});

	it("never takes the place of a whole summary already there, which a sum ended as it wrote leaves", async () => {
		const into = join(dir, "whole.summary.json");
		writeSummary(FIGURES, into);

		expect(
			writeSumFailure("ended by SIGKILL", into),
			"no failure is written over a whole summary",
		).toBe(false);
		expect(parseHeapSummary(JSON.parse(await readFile(into, "utf8")))).toEqual(
			FIGURES,
		);
	});

	// F16/F22 on #2515: answering false there had the journal say a
	// summary stays where only why it failed does.
	it("keeps why a sum failed already there, saying a failure is there", async () => {
		const into = join(dir, "failed-first.summary.json");
		writeSumFailure("first", into);

		expect(
			writeSumFailure("second", into),
			"a failure is said to be there already",
		).toBe(true);
		expect(JSON.parse(await readFile(into, "utf8"))).toEqual({
			failed: "first",
		});
	});

	it("is written owner-only, nothing left aside", async () => {
		const into = join(dir, "aside.summary.json");

		expect(writeSumFailure("it failed", into), "the failure was written").toBe(
			true,
		);

		expect((await stat(into)).mode & PERMISSIONS).toBe(OWNER_ONLY_FILE);
		await expect(stat(`${into}.failed.partial`)).rejects.toThrow("ENOENT");
	});
});

describe("a heap snapshot's names", () => {
	/** A snapshot of one node of each kind given, named by the string at its index. */
	async function snapshotOf(
		nodes: readonly { type: number; size: number }[],
		strings: readonly string[],
	): Promise<string> {
		const file = join(
			dir,
			`made-${nodes.length}-${strings.length}.heapsnapshot`,
		);
		const made = {
			snapshot: {
				meta: {
					node_fields: ["type", "name", "id", "self_size", "edge_count"],
					node_types: [
						["hidden", "object", "regexp", "string", "closure"],
						"string",
						"number",
						"number",
						"number",
					],
				},
				node_count: nodes.length,
			},
			nodes: nodes.flatMap(({ type, size }, index) => [
				type,
				index,
				index,
				size,
				0,
			]),
			edges: [],
			trace_tree: [[0, [1, []]]],
			strings,
		};
		await writeFile(file, JSON.stringify(made, null, 1));
		return file;
	}

	it("names data by its kind alone, and anything else by its name", async () => {
		const file = await snapshotOf(
			[
				{ type: 1, size: 40 },
				{ type: 2, size: 30 },
				{ type: 3, size: 20 },
				{ type: 4, size: 10 },
			],
			["Thing", "secret-regexp-source", "secret-string-text", "named"],
		);

		const summary = summarizeSnapshot(file);

		expect(summary.byTypeAndName).toEqual([
			{ type: "object", name: "Thing", count: 1, selfSize: 40 },
			{ type: "regexp", count: 1, selfSize: 30 },
			{ type: "string", count: 1, selfSize: 20 },
			{ type: "closure", name: "named", count: 1, selfSize: 10 },
		]);
		expect(JSON.stringify(summary)).not.toMatch(/secret/);
	});

	it("cuts a long name, its escapes and characters kept whole", async () => {
		const long = `"é\\\n${"\u{1F600}x".repeat(3000)}`;
		const file = await snapshotOf([{ type: 0, size: 8 }], [long]);

		const [row] = summarizeSnapshot(file).byTypeAndName;

		expect(row?.name).toBe(`${[...long].slice(0, 100).join("")}...`);
	});

	// A failure is written where any fenced command can read it, and
	// JSON's own words quote what they couldn't read (F10/F5/F28 on #2515).
	it("quotes none of a name it can't read in why it failed", async () => {
		const file = await snapshotOf([{ type: 1, size: 8 }], ["PLACE"]);
		const made = await readFile(file, "utf8");
		await writeFile(file, made.replace('"PLACE"', '"secret-name\\q"'));

		expect(() => summarizeSnapshot(file)).toThrow(
			/^Not a heap snapshot as V8 writes one: a name isn't a string as JSON writes one$/,
		);
	});

	it("quotes none of a header it can't read in why it failed", async () => {
		const file = join(dir, "bad-header.heapsnapshot");
		await writeFile(
			file,
			'{"snapshot":{"meta":secret-header},"nodes":[],"strings":[]}',
		);

		expect(() => summarizeSnapshot(file)).toThrow(
			/^Not a heap snapshot as V8 writes one: its header isn't JSON$/,
		);
	});
});

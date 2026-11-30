/**
 * What a start's reaps read: between resuming and resumed, the table is
 * read once for the first reap of every conversation the start holds,
 * and every other reap (a held one's second, one the start doesn't hold,
 * one after a failed reading, or any outside a start) reads it whole;
 * and the start's reap of the whole key spares what a child parked.
 */
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TableUnread } from "../../../host/engine/darwin-process-table.ts";
import { LEFT_FILE } from "../../../host/engine/left-running.ts";
import { carryEnds, stopKeeping } from "../../../host/engine/stopping.ts";
import {
	conversationMarker,
	type ProcessTable,
	REAP_WAITED,
} from "../../../host/engine/tool-children.ts";
import { holdForCarry } from "../../../lib/internal/carry/under-way.ts";
import { CALL_VARIABLE } from "../../../lib/internal/shell/reap.ts";

/** The host the table's processes ran under: pid 1, started at tick 0. */
const HOST = { key: "test-host", mark: "1:0" };

/** A table of marked processes that counts how often it is listed whole. */
function countingTable(
	envs: Record<number, Record<string, string>>,
	failing = 0,
): ProcessTable & {
	listed: number;
	killed: number[];
	live: Map<number, Record<string, string>>;
} {
	const live = new Map(
		Object.entries(envs).map(([pid, env]) => [Number(pid), env]),
	);
	const table = {
		self: 1,
		listed: 0,
		killed: [] as number[],
		live,
		pids: () => {
			table.listed += 1;
			if (table.listed <= failing) throw new Error("/proc refused");
			return [...live.keys()];
		},
		environ: async (pid: number) => live.get(pid),
		group: (pid: number) => (live.has(pid) ? pid : undefined),
		cgroup: () => undefined,
		started: (pid: number) => (live.has(pid) ? 0 : undefined),
		kill: (target: { group: number } | { pid: number }) => {
			const pid = "group" in target ? target.group : target.pid;
			table.killed.push(pid);
			live.delete(pid);
		},
	};
	return table;
}

/** A counting table some of whose processes hide their marks, as a Mac's. */
function hidingTable(envs: Record<number, Record<string, string>>) {
	return Object.assign(countingTable(envs), { marksHidden: true as const });
}

/** A counting table whose first look fails for the moment, then answers. */
function failingAtFirstLook(envs: Record<number, Record<string, string>>) {
	const table = countingTable(envs);
	const listed = table.pids;
	let looks = 0;
	table.pids = () => {
		looks += 1;
		if (looks === 1) throw new TableUnread("ps failed for the moment");
		return listed();
	};
	return table;
}

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

/** A stop's keeper over `table`, in a state folder of its own. */
function keeping(
	table: ProcessTable,
	reported: unknown[] = [],
	kept: readonly { session: string; mark: string }[] = [],
) {
	const stateDir = mkdtempSync(join(tmpdir(), "stopping-"));
	dirs.push(stateDir);
	if (kept.length > 0)
		writeFileSync(
			join(stateDir, LEFT_FILE),
			JSON.stringify(kept.map((call) => ({ ...call, at: Date.now() }))),
		);
	return stopKeeping({
		stateDir,
		report: (error) => reported.push(error),
		table,
	});
}

// #2495 round 5's B: a Mac's ps failing for the moment, then answering.
describe("a park whose look at the table fails", () => {
	it("ends none of what its ended calls left, and says its reap waited", async () => {
		const table = countingTable({
			1: {},
			10: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
		});
		const listed = table.pids;
		let looks = 0;
		table.pids = () => {
			looks += 1;
			if (looks === 1) throw new TableUnread("ps failed for the moment");
			return listed();
		};
		const reported: unknown[] = [];
		await keeping(table, reported).afterRelease("a", { parking: true });
		expect(table.killed, "a dev server a park keeps").toEqual([]);
		expect(reported).toEqual([
			"Kept running through a's park all it left, since the process table failed to read for the moment",
			`${REAP_WAITED} of a`,
		]);
	});

	// #2495's round after round 5, A: nothing later may end what it kept.
	it("keeps all it left through the wake's reap and the next host's start", async () => {
		const gone = { key: HOST.key, mark: "77:0" };
		const table = countingTable({
			1: {},
			10: { ...conversationMarker("a", gone), [CALL_VARIABLE]: "call-1" },
			20: conversationMarker("b", gone),
		});
		const listed = table.pids;
		let looks = 0;
		table.pids = () => {
			looks += 1;
			if (looks === 1) throw new TableUnread("ps failed for the moment");
			return listed();
		};
		const stopping = keeping(table);
		await stopping.afterRelease("a", { parking: true });
		await stopping.reap("a");
		await stopping.reapEarlier(HOST.key);
		expect(table.killed, "only what another conversation left").toEqual([20]);
	});
});

// #2495's light rounds at 85c3fc8c and a07c4c26: Apple's programs show ps
// no environment, so a loop asleep in them carries no mark a look can see,
// whether forked or exec'd.
describe("a park where some processes hide their marks", () => {
	it("keeps all it left, through the wake's reap and the next host's start, to its close", async () => {
		const gone = { key: HOST.key, mark: "77:0" };
		const table = Object.assign(
			countingTable({
				1: {},
				10: { ...conversationMarker("a", gone), [CALL_VARIABLE]: "call-1" },
				11: conversationMarker("a", gone),
				20: conversationMarker("b", gone),
			}),
			{ marksHidden: true as const },
		);
		const reported: unknown[] = [];
		const stopping = keeping(table, reported);
		await stopping.afterRelease("a", { parking: true });
		await stopping.reap("a");
		await stopping.reapEarlier(HOST.key);
		expect(table.killed, "only what another conversation left").toEqual([20]);
		expect(reported).toContain(
			"Kept running through a's park all it left, since this machine's process table can't name every process by its call",
		);
		await stopping.dropped("a");
		expect(table.killed.slice(1).sort(), "its own, at its close").toEqual([
			10, 11,
		]);
	});

	// #2495's light round at bc1aeeaa, A: a note that didn't land keeps nothing.
	it("ends nothing where its note fails to land, and says its reap waited", async () => {
		const table = Object.assign(
			countingTable({
				1: {},
				10: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			}),
			{ marksHidden: true as const },
		);
		const reported: unknown[] = [];
		const stopping = keeping(table, reported);
		mkdirSync(join(dirs.at(-1) ?? "", LEFT_FILE));
		await stopping.afterRelease("a", { parking: true });
		expect(table.killed, "a dev server a park keeps").toEqual([]);
		expect(reported).toContain(`${REAP_WAITED} of a`);
	});

	// #2495's light round at af72de25, A: the keep is owed until it lands.
	// #2495's light round at d367fa67, A and B: the note written again is on
	// disk, for the next host, whichever look owed it.
	it.each([
		["hides its marks", hidingTable],
		["fails to read at the park", failingAtFirstLook],
	])(
		"keeps what it left, where the table %s, through the wake's reap, writing the note again, to its close",
		async (_, made) => {
			const table = made({
				1: {},
				10: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			});
			const reported: unknown[] = [];
			const stopping = keeping(table, reported);
			const blocked = join(dirs.at(-1) ?? "", LEFT_FILE);
			mkdirSync(blocked);
			await stopping.afterRelease("a", { parking: true });
			await stopping.reap("a");
			expect(table.killed, "while the note still fails").toEqual([]);
			rmSync(blocked, { recursive: true });
			await stopping.reap("a");
			expect(table.killed, "once the note lands").toEqual([]);
			expect(JSON.parse(readFileSync(blocked, "utf8"))).toEqual([
				expect.objectContaining({ session: "a", whole: true }),
			]);
			await stopping.dropped("a");
			expect(table.killed, "at its close").toEqual([10]);
		},
	);

	it("ends at its close what it left where the note never landed", async () => {
		const table = Object.assign(
			countingTable({
				1: {},
				10: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "call-1" },
			}),
			{ marksHidden: true as const },
		);
		const stopping = keeping(table);
		mkdirSync(join(dirs.at(-1) ?? "", LEFT_FILE));
		await stopping.afterRelease("a", { parking: true });
		await stopping.dropped("a");
		expect(table.killed).toEqual([10]);
	});
});

describe("a start's reaps", () => {
	it("read the table once for every conversation's first reap", async () => {
		const table = countingTable({
			1: {},
			10: conversationMarker("z", HOST),
			30: {},
		});
		const stopping = keeping(table);
		stopping.resuming(["a", "b", "c"]);
		await Promise.all([
			stopping.reap("a"),
			stopping.reap("b"),
			stopping.reap("c"),
		]);
		expect(table.listed, "one reading for all three").toBe(1);
		expect(table.killed, "none of theirs ran").toEqual([]);
	});

	it("still kill what the start's reading named", async () => {
		const table = countingTable({
			1: {},
			10: conversationMarker("a", HOST),
			20: conversationMarker("b", HOST),
		});
		const stopping = keeping(table);
		stopping.resuming(["a", "b"]);
		await stopping.reap("a");
		await stopping.reap("b");
		expect(table.killed).toEqual([10, 20]);
	});

	it("read it whole for a conversation the start doesn't hold, whose tools may have started since", async () => {
		const table = countingTable({ 1: {}, 10: conversationMarker("z", HOST) });
		const stopping = keeping(table);
		stopping.resuming(["a"]);
		await stopping.reap("a");
		// Opened, adopted or put in a seat by pi's replacement during the start.
		table.live.set(40, conversationMarker("n", HOST));
		await stopping.reap("n");
		expect(
			table.listed,
			"the start's, then its own, and again once it kills",
		).toBe(3);
		expect(table.killed, "what it started after the start's reading").toEqual([
			40,
		]);
	});

	it("read it whole for a held conversation's close, whose kept command may have started more since", async () => {
		const kept = { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "k1" };
		const table = countingTable({ 1: {}, 10: kept });
		const stopping = keeping(table, [], [{ session: "a", mark: "k1" }]);
		stopping.resuming(["a", "b"]);
		await stopping.reap("b");
		// The kept command started a child after the start's reading, then ended.
		table.live.set(50, kept);
		table.live.delete(10);
		await stopping.dropped("a");
		expect(table.killed, "the child the reading never saw").toEqual([50]);
	});

	it("read it whole for a conversation handed on and back during the start, whose first reap the start no longer owes", async () => {
		const table = countingTable({ 1: {}, 10: conversationMarker("z", HOST) });
		const stopping = keeping(table);
		stopping.resuming(["a", "b"]);
		stopping.handsOn("a");
		await stopping.dropped("a");
		await stopping.reap("b");
		// Adopted back after the start's reading, with a tool of its own.
		table.live.set(60, conversationMarker("a", HOST));
		await stopping.reap("a");
		expect(table.killed, "what it started after the reading").toEqual([60]);
	});

	it("say a failed reading once, and each reap then reads for itself", async () => {
		const table = countingTable(
			{
				1: {},
				10: conversationMarker("a", HOST),
				20: conversationMarker("b", HOST),
			},
			1,
		);
		const reported: unknown[] = [];
		const stopping = keeping(table, reported);
		stopping.resuming(["a", "b", "c"]);
		// Together, so all three hear the one failed reading.
		await Promise.all([
			stopping.reap("a"),
			stopping.reap("b"),
			stopping.reap("c"),
		]);
		expect(
			reported.map((error) =>
				error instanceof Error ? [error.message, String(error.cause)] : error,
			),
			"the failure, once, saying what failed",
		).toEqual([
			[
				"The start's one reading of the process table failed, so each reap reads it for itself",
				"Error: /proc refused",
			],
		]);
		expect(
			[...table.killed].sort((x, y) => x - y),
			"each found by its own reading",
		).toEqual([10, 20]);
		expect(
			table.listed,
			"the failed one, then each its own, and again after each kill",
		).toBe(6);
	});

	it("read it whole again for a conversation's second reap of the start, which pi has built since", async () => {
		const table = countingTable({ 1: {}, 10: conversationMarker("z", HOST) });
		const stopping = keeping(table);
		stopping.resuming(["a"]);
		await stopping.reap("a");
		expect(table.listed).toBe(1);
		await stopping.reap("a");
		expect(table.listed, "its own reading").toBe(2);
	});

	it("spare at the start's reap of the key what a child parked in its conversation's folder", async () => {
		// An earlier host under the key, gone: nothing runs as pid 99.
		const gone = { key: HOST.key, mark: "99:0" };
		const table = countingTable({
			1: {},
			10: { ...conversationMarker("a", gone), [CALL_VARIABLE]: "k1" },
			20: conversationMarker("b", gone),
		});
		const stopping = keeping(table);
		const stateDir = dirs.at(-1) ?? "";
		mkdirSync(join(stateDir, "a"));
		writeFileSync(
			join(stateDir, "a", LEFT_FILE),
			JSON.stringify([{ session: "a", mark: "k1", at: Date.now() }]),
		);
		await stopping.reapEarlier(HOST.key);
		expect(table.killed, "only what no park kept").toEqual([20]);
	});

	it("spare at a conversation's own reap what a child parked in its conversation's folder", async () => {
		const table = countingTable({
			1: {},
			10: { ...conversationMarker("a", HOST), [CALL_VARIABLE]: "k1" },
			20: conversationMarker("a", HOST),
		});
		const stopping = keeping(table);
		const stateDir = dirs.at(-1) ?? "";
		mkdirSync(join(stateDir, "a"));
		writeFileSync(
			join(stateDir, "a", LEFT_FILE),
			JSON.stringify([{ session: "a", mark: "k1", at: Date.now() }]),
		);
		await stopping.reap("a");
		expect(table.killed, "only what no park kept").toEqual([20]);
	});

	it("read it for themselves outside a start", async () => {
		const table = countingTable({ 1: {}, 10: conversationMarker("z", HOST) });
		const stopping = keeping(table);
		await stopping.reap("a");
		await stopping.reap("b");
		expect(table.listed, "before the start").toBe(2);
		stopping.resuming(["c"]);
		stopping.resumed();
		await stopping.reap("c");
		expect(table.listed, "once it is over").toBe(3);
	});
});

// A carry ends its run, so its conversation reads as idle while it
// bundles; a host restart then would lose it (PV3TE0's F34, 23 November).
describe("what a host restart would end of a carry", () => {
	const carried = "01a1ecbb-0000-7000-8000-0000000ca44e";

	it("names a carry under way, and nothing once it lets go", () => {
		const hold = holdForCarry(carried, "penelope");
		try {
			expect(carryEnds(carried)).toEqual(["a carry to penelope"]);
			expect(carryEnds("another")).toEqual([]);
		} finally {
			hold.release();
		}
		expect(carryEnds(carried)).toEqual([]);
	});
});

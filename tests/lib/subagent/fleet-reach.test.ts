/**
 * Which run folders a session's own: each ledger record is read once a
 * process, since the sandbox asks at every strict command and file
 * tool's read, and reading one machine's 1,970 records each time
 * took 229 ms. What reached the session is read again at each ask, so a
 * record the sweep removed and another session wrote again under the
 * same name never reaches it.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Each file read, by path. */
const disk = vi.hoisted(() => ({ read: [] as string[] }));

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	const readFileSync = ((...args: Parameters<typeof real.readFileSync>) => {
		disk.read.push(String(args[0]));
		return real.readFileSync(...args);
	}) as typeof real.readFileSync;
	const mocked = { ...real, readFileSync };
	return { ...mocked, default: mocked };
});

// Imported afresh, so the module reads through the counting stand-in.
vi.resetModules();
const { anotherSessionsRun, claimFleetRun, ownFleetRuns } = await import(
	"../../../lib/subagent/fleet-reach.ts"
);

let state: string;

beforeEach(() => {
	state = mkdtempSync(join(tmpdir(), "fleet-reach-"));
	mkdirSync(join(state, "fleets"));
	disk.read.length = 0;
});

afterEach(() => {
	rmSync(state, { recursive: true, force: true });
});

/** Write the ledger's record of a fleet `session` ran under `id`. */
function record(id: string, session: string): string {
	const path = join(state, "fleets", `${id}.json`);
	writeFileSync(path, JSON.stringify({ id, session }));
	return path;
}

/** The run folder a fleet named `id` keeps its reports in. */
function runOf(id: string): string {
	return join(state, "runs", id);
}

describe("a session's own run folders", () => {
	it("reach its own fleets and nobody else's", () => {
		record("mine", "a");
		record("theirs", "b");

		expect(ownFleetRuns("a", state)).toEqual([runOf("mine")]);
	});

	it("read another session's record once, however often it's asked", () => {
		const theirs = record("theirs", "b");
		record("mine", "a");

		ownFleetRuns("a", state);
		ownFleetRuns("a", state);
		ownFleetRuns("a", state);

		expect(disk.read.filter((path) => path === theirs)).toHaveLength(1);
	});

	it("reach a fleet the ledger gained since the last ask", () => {
		record("first", "a");
		expect(ownFleetRuns("a", state)).toEqual([runOf("first")]);

		record("second", "a");

		expect(ownFleetRuns("a", state).sort()).toEqual(
			[runOf("first"), runOf("second")].sort(),
		);
	});

	it("read a record again that was half written when first asked", () => {
		const path = join(state, "fleets", "late.json");
		writeFileSync(path, '{"id": "late", "sess');
		expect(ownFleetRuns("a", state)).toEqual([]);

		record("late", "a");

		expect(ownFleetRuns("a", state)).toEqual([runOf("late")]);
	});

	it("never reach a name the sweep removed and another session wrote again", () => {
		const path = record("reused", "a");
		expect(ownFleetRuns("a", state)).toEqual([runOf("reused")]);

		rmSync(path);
		record("reused", "b");

		expect(ownFleetRuns("a", state)).toEqual([]);
	});

	it("reach a name this session takes over once the sweep removed another's", () => {
		const path = record("reused", "b");
		expect(ownFleetRuns("a", state)).toEqual([]);

		rmSync(path);
		expect(
			anotherSessionsRun("reused", "a", state),
			"the swept name no longer another session's",
		).toBe(false);
		record("reused", "a");

		expect(ownFleetRuns("a", state)).toEqual([runOf("reused")]);
	});
	it("never reach a run another ledger file names under a name not its own", () => {
		writeFileSync(
			join(state, "fleets", "mine.json"),
			JSON.stringify({ id: "theirs", session: "a" }),
		);

		expect(ownFleetRuns("a", state)).toEqual([]);
	});
});

describe("one process's copies of the ledger's reach", () => {
	it("forget a name through one copy for every other", async () => {
		vi.resetModules();
		const sandboxs = await import("../../../lib/subagent/fleet-reach.ts");
		vi.resetModules();
		const tools = await import("../../../lib/subagent/fleet-reach.ts");
		const path = record("reused", "b");
		expect(sandboxs.ownFleetRuns("a", state)).toEqual([]);

		// The tool's copy forgets the name as this session takes it over.
		rmSync(path);
		expect(
			tools.anotherSessionsRun("reused", "a", state),
			"the swept name no longer another session's",
		).toBe(false);
		record("reused", "a");

		expect(sandboxs.ownFleetRuns("a", state)).toEqual([runOf("reused")]);
	});
});

describe("another session's run", () => {
	it("is one whose record won't read", () => {
		writeFileSync(join(state, "fleets", "torn.json"), '{"id": "torn"');

		expect(
			anotherSessionsRun("torn", "a", state),
			"an unreadable record taken as another session's",
		).toBe(true);
	});

	it("is one whose record names no session", () => {
		writeFileSync(
			join(state, "fleets", "nobodys.json"),
			JSON.stringify({ id: "nobodys" }),
		);

		expect(
			anotherSessionsRun("nobodys", "a", state),
			"a record with no session taken as another session's",
		).toBe(true);
	});

	it("is any session's run to a caller with no session", () => {
		record("theirs", "b");

		expect(
			anotherSessionsRun("theirs", undefined, state),
			"a run taken as another session's by a caller with none",
		).toBe(true);
	});

	it("is a run folder no record holds", () => {
		mkdirSync(runOf("left"), { recursive: true });

		expect(
			anotherSessionsRun("left", "a", state),
			"a run folder with no record taken as another session's",
		).toBe(true);
	});
});

/** A fleet's claim on `id` for `session`, as the tool makes it before it starts. */
function claim(id: string, session: string | undefined) {
	return claimFleetRun(
		{ id, jobs: ["one"], startedAt: new Date(0).toISOString() },
		session,
		state,
	);
}

describe("a fleet's claim on its run id", () => {
	it("makes the session's record, so its run folder is the session's own", async () => {
		expect(await claim("mine", "a")).toEqual({ claimed: true });

		expect(ownFleetRuns("a", state)).toEqual([runOf("mine")]);
		expect(ownFleetRuns("b", state)).toEqual([]);
	});

	it("goes on under a name the session already holds", async () => {
		record("mine", "a");

		expect(await claim("mine", "a")).toEqual({ claimed: true });
	});

	it("is refused a name another session holds, naming it", async () => {
		record("theirs", "b");

		expect(await claim("theirs", "a")).toEqual({
			refused: expect.stringContaining("theirs names another session's"),
		});
		expect(ownFleetRuns("a", state)).toEqual([]);
	});

	it("is won by exactly one of two sessions claiming one name at once", async () => {
		const first = claim("raced", "a");
		const second = claim("raced", "b");

		const claims = await Promise.all([first, second]);

		expect(claims.filter((one) => "claimed" in one)).toHaveLength(1);
		expect(claims.filter((one) => "refused" in one)).toHaveLength(1);
		const winner = "claimed" in claims[0] ? "a" : "b";
		const loser = winner === "a" ? "b" : "a";
		expect(ownFleetRuns(winner, state)).toEqual([runOf("raced")]);
		expect(ownFleetRuns(loser, state)).toEqual([]);
	});

	it("says so when the record can't be written, and lets that session claim it again", async () => {
		chmodSync(join(state, "fleets"), 0o555);
		try {
			const unwritten = await claim("unkept", "a");
			expect(unwritten).toEqual({
				unwritten: expect.stringContaining("a strict parent can't read"),
			});
			// Its run folder, made as the fleet went on with no record.
			mkdirSync(runOf("unkept"), { recursive: true });
		} finally {
			chmodSync(join(state, "fleets"), 0o755);
		}

		expect(await claim("unkept", "b")).toHaveProperty("refused");
		expect(await claim("unkept", "a")).toEqual({ claimed: true });
		expect(ownFleetRuns("a", state)).toEqual([runOf("unkept")]);
	});

	// The #2490 council's F1: a claim with no owner was open for good,
	// since the sweep settles only an open fleet whose owner is gone.
	it("names its owner, so the sweep can settle a fleet that never started", async () => {
		const owner = { pid: 4242, startedAt: 1_700_000_000_000, startTicks: 99 };
		await claimFleetRun(
			{
				id: "owned",
				jobs: ["one"],
				startedAt: new Date(0).toISOString(),
				owner,
			},
			"a",
			state,
		);

		const written = JSON.parse(
			readFileSync(join(state, "fleets", "owned.json"), "utf8"),
		);
		expect(written).toMatchObject({ open: true, session: "a", owner });
	});

	// The #2490 council's F17: written in place, a claim cut short left a
	// record that read as nothing to every session's sweep.
	it("leaves the whole record under its name and nothing else beside it", async () => {
		await claim("whole", "a");

		expect(readdirSync(join(state, "fleets"))).toEqual(["whole.json"]);
		const written = JSON.parse(
			readFileSync(join(state, "fleets", "whole.json"), "utf8"),
		);
		expect(written).toMatchObject({ id: "whole", open: true, session: "a" });
	});

	it("leaves nothing under its name when the record can't be written", async () => {
		chmodSync(join(state, "fleets"), 0o555);
		try {
			await claim("nothing", "a");
		} finally {
			chmodSync(join(state, "fleets"), 0o755);
		}

		expect(readdirSync(join(state, "fleets"))).toEqual([]);
	});
});

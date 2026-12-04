/**
 * The record of council starts: a round starts when it is asked,
 * whoever else is starting, and what the record keeps of it.
 *
 * Every case drives the real record on disk. Its fixtures (a ticket's
 * id drawn ahead, a read of the line that fails once, a process that is
 * gone) are shared by all of them.
 */
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	awaitCouncilStart,
	takePlace,
} from "../../../../lib/core/review/ask/start-spacing.ts";

/** How long after a failed look a round looks again in these tests. */
const LOOK = 10;
/**
 * The longest a start may take here and still count as at once: slack
 * for a loaded machine's disk, far under the half minute the line's
 * shortest spacing was.
 */
const AT_ONCE_MS = 5_000;
/** A process id nothing holds, for a ticket its process left behind. */
const GONE = 999_999_001;

/** The next ticket's id, when a test needs to know it before it is drawn. */
const nextTicket = vi.hoisted(() => ({ id: undefined as string | undefined }));

/** A read of the line to fail once, with this code, as the machine might. */
const readFault = vi.hoisted(() => ({ code: undefined as string | undefined }));

/** How many takes of the line's lock find it held too long, from now. */
const lockHeld = vi.hoisted(() => ({ times: 0 }));

vi.mock(
	"../../../../lib/core/internal/file-lock.ts",
	async (importOriginal) => {
		const lock =
			await importOriginal<
				typeof import("../../../../lib/core/internal/file-lock.ts")
			>();
		const withFileLock = (async (
			...args: Parameters<typeof lock.withFileLock>
		) => {
			if (lockHeld.times > 0) {
				lockHeld.times -= 1;
				throw Object.assign(new Error("held, as the test asked"), {
					code: "ELOCKHELD",
				});
			}
			return lock.withFileLock(...args);
		}) as typeof lock.withFileLock;
		return { ...lock, withFileLock };
	},
);

vi.mock("node:fs/promises", async (original) => {
	const fs = await original<typeof import("node:fs/promises")>();
	const readFile = (async (...args: Parameters<typeof fs.readFile>) => {
		const code = readFault.code;
		if (code !== undefined && String(args[0]).endsWith("line.json")) {
			readFault.code = undefined;
			throw Object.assign(new Error(`${code}: as the test asked`), { code });
		}
		return fs.readFile(...args);
	}) as typeof fs.readFile;
	return { ...fs, readFile };
});

vi.mock("node:crypto", async (original) => {
	const crypto = await original<typeof import("node:crypto")>();
	return {
		...crypto,
		randomUUID: () => {
			const id = nextTicket.id;
			nextTicket.id = undefined;
			return id ?? crypto.randomUUID();
		},
	};
});

let folder: string;
let path: string;

beforeEach(() => {
	// A fault a failed test left armed must not reach the next one.
	readFault.code = undefined;
	lockHeld.times = 0;
	nextTicket.id = undefined;
	folder = mkdtempSync(join(tmpdir(), "council-starts-"));
	path = join(folder, "starts", "last.json");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const linePath = () => join(folder, "starts", "line.json");
const line = () => JSON.parse(readFileSync(linePath(), "utf8"));
const claim = (by: string, extra: object = {}) => ({
	by,
	change: `o/r#${by}`,
	lookAgainMs: LOOK,
	alive: (pid: number) => pid !== GONE,
	...extra,
});

/** Leave the line of starts reading `state`, its folder made. */
function lineReads(state: object): void {
	mkdirSync(join(folder, "starts"), { recursive: true });
	writeFileSync(linePath(), JSON.stringify(state));
}

/** A line with `by` started at `at`, as another session left it. */
function startedAt(by: string, at: Date, waiting: object[] = []): void {
	lineReads({
		started: { at: at.toISOString(), by, change: `o/r#${by}` },
		waiting,
	});
}

/** A ticket as another round's look left it in the line, seen `at`. */
const ticket = (id: string, by: string, at: Date, extra: object = {}) => ({
	id,
	by,
	change: `o/r#${by}`,
	pid: process.pid,
	askedAt: at.toISOString(),
	seenAt: at.toISOString(),
	...extra,
});

// The person ruled the waiting out on 4 December 2026, after a round
// sat five minutes on a Mac's memory: rounds run side by side.
describe("a round's start, which comes when it is asked", () => {
	it("comes at once, saying nothing, and is kept as the last start", async () => {
		const start = await awaitCouncilStart(path, claim("A2VLJN"));

		expect(start.said).toBeUndefined();
		expect(start.cancelled).toBeUndefined();
		expect(start.release).toBeDefined();
		expect(line().started.by).toBe("A2VLJN");
		expect(line().waiting, "nobody left in the line").toEqual([]);
	});

	it("comes at once beside a round that started this moment", async () => {
		startedAt("A2VLJN", new Date());
		const asked = Date.now();

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.cancelled).toBeUndefined();
		expect(start.said, "nothing said of a wait").toBeUndefined();
		expect(Date.now() - asked).toBeLessThan(AT_ONCE_MS);
		expect(line().started.by).toBe("ISXEG8");
		expect(line().started.follows.by, "the start before is kept").toBe(
			"A2VLJN",
		);
	});

	// What a session on an older install leaves: rounds that still wait
	// their turn by the old rule. None of them holds a round asked now.
	it("comes at once past rounds that wait in the line by the old rule", async () => {
		const now = new Date();
		startedAt("A2VLJN", now, [
			ticket("first", "85PKB2", new Date(now.getTime() - 60_000)),
			ticket("second", "1OGSE7", new Date(now.getTime() - 30_000), {
				leads: true,
			}),
		]);
		const asked = Date.now();

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.cancelled).toBeUndefined();
		expect(start.said).toBeUndefined();
		expect(Date.now() - asked).toBeLessThan(AT_ONCE_MS);
		expect(line().started.by).toBe("ISXEG8");
		expect(
			line().waiting.map((each: { id: string }) => each.id),
			"their tickets stay for their own rounds",
		).toEqual(["first", "second"]);
	});

	it("comes for each of ten rounds asked together, none after another's", async () => {
		const asked = Date.now();

		const starts = await Promise.all(
			Array.from({ length: 10 }, (_, each) =>
				awaitCouncilStart(path, claim(`S${each}`)),
			),
		);

		expect(Date.now() - asked).toBeLessThan(AT_ONCE_MS);
		for (const start of starts) {
			expect(start.cancelled).toBeUndefined();
			expect(start.said).toBeUndefined();
			expect(start.release).toBeDefined();
		}
		expect(line().waiting).toEqual([]);
	});

	it("comes while another round still reads its change, whose place stays", async () => {
		const other = await takePlace(path, { by: "85PKB2", change: "o/r#1" });

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.cancelled).toBeUndefined();
		expect(line().started.by).toBe("ISXEG8");
		expect(line().waiting).toEqual([
			expect.objectContaining({ id: other.id, building: true }),
		]);
	});

	it("keeps the place it took at the ask, as the ticket of its start", async () => {
		const held = await takePlace(path, { by: "ISXEG8", change: "o/r#ISXEG8" });

		await awaitCouncilStart(path, claim("ISXEG8", { held }));

		expect(line().started.ticket).toBe(held.id);
		expect(line().waiting, "its place is taken up").toEqual([]);
	});
});

describe("what a start leaves of the tickets beside it", () => {
	it("drops a ticket whose process is gone", async () => {
		const now = new Date();
		startedAt("A2VLJN", now, [ticket("gone", "85PKB2", now, { pid: GONE })]);

		await awaitCouncilStart(path, claim("ISXEG8"));

		expect(line().waiting).toEqual([]);
	});

	// A clock stepped back, or a line written by hand, would otherwise
	// stay for as long as its process lives.
	it("drops a ticket seen in the future, even while its process lives", async () => {
		const ahead = new Date(Date.now() + 60 * 60_000);
		startedAt("A2VLJN", new Date(), [ticket("ahead", "85PKB2", ahead)]);

		await awaitCouncilStart(path, claim("ISXEG8"));

		expect(line().waiting).toEqual([]);
	});

	it("drops a ticket naming no single process", async () => {
		const now = new Date();
		startedAt("A2VLJN", now, [ticket("group", "85PKB2", now, { pid: 0 })]);
		const { alive: _, ...bySignal } = claim("ISXEG8");

		await awaitCouncilStart(path, bySignal);

		expect(line().waiting).toEqual([]);
	});

	it("replaces an older ask of the session's for the change and kind, which ends saying so", async () => {
		const older = await takePlace(path, {
			by: "ISXEG8",
			change: "o/r#7",
			kind: "council",
		});

		const newer = await awaitCouncilStart(path, {
			...claim("ISXEG8"),
			change: "o/r#7",
			kind: "council",
		});
		const replaced = await awaitCouncilStart(path, {
			...claim("ISXEG8"),
			change: "o/r#7",
			kind: "council",
			held: older,
		});

		expect(newer.cancelled).toBeUndefined();
		expect(replaced.cancelled).toBe(
			"It was replaced by a newer ask for this change from the same session, so nothing was started.",
		);
		expect(replaced.release).toBeUndefined();
	});

	it("leaves a session's council alone when it asks a critique of the change", async () => {
		const council = await takePlace(path, {
			by: "ISXEG8",
			change: "o/r#7",
			kind: "council",
		});

		await awaitCouncilStart(path, {
			...claim("ISXEG8"),
			change: "o/r#7",
			kind: "critique",
		});
		const start = await awaitCouncilStart(path, {
			...claim("ISXEG8"),
			change: "o/r#7",
			kind: "council",
			held: council,
		});

		expect(start.cancelled, "the council still starts").toBeUndefined();
		expect(line().started.ticket).toBe(council.id);
	});
});

describe("a start given back", () => {
	it("puts back the start before it when the round is refused", async () => {
		const first = new Date(Date.now() - 1_000);
		startedAt("A2VLJN", first);
		const start = await awaitCouncilStart(path, claim("ISXEG8"));
		expect(line().started.by).toBe("ISXEG8");

		await start.release?.();

		expect(line().started).toEqual({
			at: first.toISOString(),
			by: "A2VLJN",
			change: "o/r#A2VLJN",
		});
	});

	it("leaves a later start alone when an earlier round gives its start back", async () => {
		const start = await awaitCouncilStart(path, claim("ISXEG8"));
		startedAt("85PKB2", new Date(Date.now() + 1));

		await start.release?.();

		expect(line().started.by, "the later start stands").toBe("85PKB2");
	});

	// A look can take the start and then fail before it answers; the next
	// look finds the start its own, and a refusal must still give it back.
	it("is found again by the round whose failed look took it, and still given back", async () => {
		const before = {
			at: new Date(Date.now() - 1_000).toISOString(),
			by: "A2VLJN",
			change: "o/r#A2VLJN",
		};
		lineReads({
			started: {
				at: new Date().toISOString(),
				by: "ISXEG8",
				change: "o/r#ISXEG8",
				ticket: "mine",
				follows: before,
			},
			waiting: [],
		});
		nextTicket.id = "mine";

		const start = await awaitCouncilStart(path, claim("ISXEG8"));
		await start.release?.();

		expect(line().started).toEqual(before);
	});

	it("is the round's own still when another's start followed the one its failed look took", async () => {
		lineReads({
			started: {
				at: new Date().toISOString(),
				by: "A2VLJN",
				change: "o/r#A2VLJN",
				ticket: "theirs",
				follows: {
					at: new Date(Date.now() - 20).toISOString(),
					by: "ISXEG8",
					change: "o/r#ISXEG8",
					ticket: "mine",
				},
			},
			waiting: [],
		});
		nextTicket.id = "mine";

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.cancelled, "started, not owed another").toBeUndefined();
		await start.release?.();
		expect(line().started.ticket, "the later start stands").toBe("theirs");
	});
});

describe("a round stopped as it starts", () => {
	it("takes nothing when stopped before it asks", async () => {
		const giving = new AbortController();
		giving.abort();

		const start = await awaitCouncilStart(path, claim("ISXEG8"), giving.signal);

		expect(start.cancelled).toBe("It was stopped before it took a start.");
		expect(() => line(), "nothing kept").toThrow();
	});

	it("gives the start back when stopped during the look that took it", async () => {
		const first = new Date(Date.now() - 1_000);
		startedAt("A2VLJN", first, [ticket("other", "85PKB2", new Date())]);
		const giving = new AbortController();

		const start = await awaitCouncilStart(
			path,
			claim("ISXEG8", {
				// Asked of the other ticket under the look's lock.
				alive: () => {
					giving.abort();
					return true;
				},
			}),
			giving.signal,
		);

		expect(start.cancelled).toBe(
			"It was stopped as it took its start, so nothing was started.",
		);
		expect(start.release).toBeUndefined();
		expect(line().started.by, "the start before stands").toBe("A2VLJN");
	});

	it("leaves nothing behind when stopped between two looks that failed", async () => {
		// A folder where the line goes fails every look's write.
		mkdirSync(linePath(), { recursive: true });
		const giving = new AbortController();

		const waiting = awaitCouncilStart(
			path,
			claim("ISXEG8", { lookAgainMs: 60_000 }),
			giving.signal,
		);
		// any time: the round sleeps a minute after its first failed look.
		setTimeout(() => giving.abort(), 50);
		const start = await waiting;

		expect(start.cancelled).toBe(
			"It was stopped as it took its start, so nothing was started.",
		);
	});
});

describe("a line that can't be read or written", () => {
	it("is looked at again after a read that failed for the moment, keeping what it held", async () => {
		startedAt("A2VLJN", new Date(Date.now() - 1_000));
		readFault.code = "EMFILE";

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(readFault.code, "the fault was met").toBeUndefined();
		expect(start.cancelled).toBeUndefined();
		expect(line().started.by).toBe("ISXEG8");
		expect(line().started.follows.by, "the start before was kept").toBe(
			"A2VLJN",
		);
	});

	it("ends the round saying why once four looks in a row have failed", async () => {
		mkdirSync(linePath(), { recursive: true });

		await expect(awaitCouncilStart(path, claim("ISXEG8"))).rejects.toThrow(
			/EISDIR|ENOTEMPTY|EEXIST|directory/,
		);
	});

	// With starts side by side, several sessions taking the record's
	// lock in one moment is the likeliest way a look fails.
	it("keeps looking past a lock held too long, however many times", async () => {
		lockHeld.times = 6;

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(lockHeld.times, "each held lock was met").toBe(0);
		expect(start.cancelled).toBeUndefined();
		expect(line().started.by).toBe("ISXEG8");
	});

	// An unreadable line used to fail every round on the machine.
	it("is written whole again by a start, which it doesn't hold", async () => {
		mkdirSync(join(folder, "starts"), { recursive: true });
		// What a reader that can read it anyway, as root can, takes as garbled.
		writeFileSync(linePath(), "{}");
		chmodSync(linePath(), 0o000);
		const asked = Date.now();

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.release).toBeDefined();
		expect(Date.now() - asked).toBeLessThan(AT_ONCE_MS);
		expect(line().started.by, "readable again").toBe("ISXEG8");
	});

	it.each([
		"{",
		'{"waiting": 3}',
		'{"waiting": [], "started": {"at": "never"}}',
	])("is read as empty when it holds %s", async (kept) => {
		mkdirSync(join(folder, "starts"), { recursive: true });
		writeFileSync(linePath(), kept);

		const start = await awaitCouncilStart(path, claim("ISXEG8"));

		expect(start.cancelled).toBeUndefined();
		expect(line().started.by).toBe("ISXEG8");
		expect(line().started.follows).toBeUndefined();
	});
});

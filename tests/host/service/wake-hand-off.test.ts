/**
 * A message's wake hands a parked background conversation to a hold of its own, where the switch and its open allow, and resumes it here otherwise.
 * Long because every case drives the one fake hand-off and host built above, which a split would copy.
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionHost } from "../../../host/engine/index.ts";
import {
	type ConversationEngine,
	hostBackend,
} from "../../../host/service/backend.ts";
import { parseOpenResult } from "../../../host/service/protocol.ts";
import { type HostRoster, openRoster } from "../../../host/service/roster.ts";
import {
	settleHandOffs,
	type WakeHandOff,
} from "../../../host/service/wake-hand-off.ts";
import type { RosterEntry } from "../../../lib/core/session/roster.ts";
import { rosterPath } from "../../../lib/core/session/roster.ts";
import { writerHold } from "../../../lib/internal/session/writer-hold.ts";

const KEY = "work-background";
const owner = { pid: process.pid, startedAt: 1 };

let dir: string;
let host: SessionHost;
let roster: HostRoster;
/** The conversations a window views, as the host's screens say. */
const viewing = new Set<string>();

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "wake-hand-off-"));
	viewing.clear();
	host = new SessionHost({
		key: KEY,
		owner,
		registryDir: dir,
		viewed: (id) => viewing.has(id),
	});
	roster = await openRoster({
		key: KEY,
		dir: join(dir, "rosters"),
		owner: { ...owner, startTicks: 1 },
	});
});
afterEach(async () => {
	for (const { id } of host.list()) await host.stop(id);
	host.dispose();
	await roster.close();
	await rm(dir, { recursive: true, force: true });
});

function register(conversation: {
	sessionId: string;
	file: string;
	cwd: string;
}) {
	host.register({
		id: conversation.sessionId,
		file: conversation.file,
		cwd: conversation.cwd,
		env: {},
		close: () => {},
	});
}

/** An engine registering with the real SessionHost, as the engine does. */
function engine(overrides: Partial<ConversationEngine> = {}) {
	const fake: ConversationEngine = {
		prepare: vi.fn(async () => ({
			sessionId: randomUUID(),
			file: join(dir, `${randomUUID()}.jsonl`),
			cwd: "/work",
		})),
		start: vi.fn(async (prepared) => register(prepared)),
		discard: vi.fn(async () => {}),
		resume: vi.fn(async (entry) => register(entry)),
		abort: vi.fn(async () => {}),
		backgroundOf: () => 0,
		dropped: vi.fn(async () => {}),
		handsOn: vi.fn(),
		...overrides,
	};
	return fake;
}

/**
 * A hand-off that hands everything off, or as `stays` says, recording
 * each start and keeping its notes in memory. mycelium's list names a
 * hold on the log as `runs` says, or where the start passed when unsaid.
 */
function handing(
	how: {
		stays?: string;
		start?: (entry: RosterEntry) => Promise<void>;
		runs?: boolean | "unread" | (() => boolean | undefined);
	} = {},
) {
	const started: RosterEntry[] = [];
	const notes = new Map<string, RosterEntry>();
	let passed = false;
	const handOff: WakeHandOff = {
		staysBecause: () => how.stays,
		note: (entry) => notes.set(entry.sessionId, entry),
		start: async (entry) => {
			started.push(entry);
			await how.start?.(entry);
			passed = true;
		},
		runs: async () => {
			if (typeof how.runs === "function") return how.runs();
			return how.runs === "unread" ? undefined : (how.runs ?? passed);
		},
		settled: (sessionId) => notes.delete(sessionId),
		unsettled: () => [...notes.values()],
	};
	return { handOff, started, notes };
}

/** What a pi starting on `sessionId`'s log now is told holds it, as one-writer-workflow asks. */
function holdingNow(sessionId: string) {
	return writerHold(sessionId, {
		dir,
		rosters: join(dir, "rosters"),
		parks: join(dir, "parks"),
		settleMs: 0,
	});
}

function backendWith(
	fake: ConversationEngine,
	handOff: WakeHandOff,
	said: string[] = [],
	handOffRecheckMs?: number,
	handOffsUnsettled?: readonly RosterEntry[],
	now?: () => Date,
) {
	return hostBackend({
		identity: { key: host.key, owner: host.owner },
		host,
		roster,
		engine: fake,
		handOff,
		say: (line) => said.push(line),
		...(handOffRecheckMs === undefined ? {} : { handOffRecheckMs }),
		...(handOffsUnsettled === undefined ? {} : { handOffsUnsettled }),
		...(now === undefined ? {} : { now }),
	});
}

/** Open a background conversation, then park it as the engine does. */
async function parked(backend: ReturnType<typeof backendWith>) {
	const { sessionId } = parseOpenResult(
		await backend.execute({
			v: 1,
			id: "o",
			op: "open",
			cwd: "/work",
			attended: false,
		}),
	);
	await host.stop(sessionId, "parked while idle");
	return sessionId;
}

describe("a message's wake of a parked background conversation", () => {
	it("hands it to a hold of its own, let go of whole before the hold starts and never resumed here", async () => {
		const order: string[] = [];
		const fake = engine({
			handsOn: vi.fn(() => {
				order.push("handsOn");
			}),
			dropped: vi.fn(async () => {
				order.push("dropped");
			}),
		});
		const toldAtStart: unknown[] = [];
		const {
			handOff: plain,
			started,
			notes,
		} = handing({
			start: async (entry) => {
				order.push("start");
				toldAtStart.push(await holdingNow(entry.sessionId));
			},
		});
		// Council 000085, H: noted before anything lets it go.
		const handOff: WakeHandOff = {
			...plain,
			note: (entry) => {
				order.push("note");
				plain.note(entry);
			},
		};
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);
		expect(
			await holdingNow(sessionId),
			"parked, a pi would be refused its log",
		).toBeDefined();

		await backend.wake(sessionId, true);

		expect(
			started.map((one) => one.sessionId),
			"its hold started",
		).toEqual([sessionId]);
		expect(
			toldAtStart,
			"no host holds it as the hold's pi starts, so it isn't refused its log",
		).toEqual([undefined]);
		expect(order, "noted, then let go of before its hold starts").toEqual([
			"note",
			"handsOn",
			"dropped",
			"start",
		]);
		expect(notes.size, "its hand-off settled once the hold runs it").toBe(0);
		expect(fake.resume, "never resumed here").not.toHaveBeenCalled();
		expect(
			roster.entries().map((one) => one.sessionId),
			"the host no longer lists it",
		).not.toContain(sessionId);
		expect(fake.dropped).toHaveBeenCalledWith(
			sessionId,
			expect.stringContaining("hold of its own"),
		);
		expect(said.join("\n"), "the journal says where it went").toContain(
			"hold of its own",
		);
		await expect(
			backend.execute({ v: 1, id: "c", op: "close", sessionId }),
			"an end after says where it went",
		).rejects.toThrow("handed to a hold of its own");
	});

	it("resumes it here, back on the roster, when its start failed and no hold runs it", async () => {
		const fake = engine();
		const { handOff, notes } = handing({
			start: () => Promise.reject(new Error("no node answered")),
		});
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(fake.resume).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ sessionId }),
			true,
		);
		expect(
			roster.entries().map((one) => one.sessionId),
			"back on the roster",
		).toContain(sessionId);
		expect(notes.size, "its hand-off settled").toBe(0);
		expect(said.join("\n")).toContain("no node answered");
	});

	// Council 000119, A: a drop that failed left it claimed and noted,
	// though this host still held it, so a later close kept a wrong record.
	it("resumes it here, its claim and note undone, when letting it go fails", async () => {
		const fake = engine({
			dropped: vi.fn(() => Promise.reject(new Error("the engine was busy"))),
		});
		const { handOff, started, notes } = handing();
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(started, "no hold's pi was started").toEqual([]);
		expect(notes.size, "its note was undone").toBe(0);
		expect(fake.resume).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ sessionId }),
			true,
		);
		expect(
			roster.entries().map((one) => one.sessionId),
			"still on the roster",
		).toContain(sessionId);
		expect(said.join("\n")).toContain("the engine was busy");
		await expect(
			backend.execute({ v: 1, id: "c", op: "close", sessionId }),
			"an end after is no longer refused as handed away",
		).resolves.toBeDefined();
	});

	// Council 000186, A: a roster that let it go and then couldn't hold it
	// again lost its note too, so a restart found it nowhere.
	it("keeps its hand-off noted when the roster can't be written again", async () => {
		const fake = engine();
		const { handOff, started, notes } = handing();
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);
		vi.spyOn(roster, "drop").mockRejectedValueOnce(
			new Error("the roster's write failed"),
		);
		vi.spyOn(roster, "replace").mockRejectedValueOnce(
			new Error("the disk is full"),
		);

		await backend.wake(sessionId, true);

		expect(started, "no hold's pi was started").toEqual([]);
		expect([...notes.keys()], "its note was kept").toEqual([sessionId]);
		expect(said.join("\n")).toContain("its hand-off still noted");
	});

	// Council 000013, A: the roster's memory changes only once its write
	// and sync both succeed, so a drop whose write landed and whose sync
	// threw leaves memory naming it and the disk not.
	it("writes it back to the roster's disk when a drop's write landed and its sync threw", async () => {
		const fake = engine();
		const { handOff, started, notes } = handing();
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);
		const path = rosterPath(KEY, join(dir, "rosters"));
		const onDisk = () =>
			(
				JSON.parse(readFileSync(path, "utf8")) as {
					sessions: { sessionId: string }[];
				}
			).sessions.map((one) => one.sessionId);
		vi.spyOn(roster, "drop").mockImplementationOnce(async (id) => {
			const written = JSON.parse(readFileSync(path, "utf8")) as {
				sessions: { sessionId: string }[];
			};
			written.sessions = written.sessions.filter((one) => one.sessionId !== id);
			writeFileSync(path, JSON.stringify(written));
			throw new Error("the roster's sync failed");
		});

		await backend.wake(sessionId, true);

		expect(started, "no hold's pi was started").toEqual([]);
		expect(onDisk(), "the disk names it again").toContain(sessionId);
		expect([...notes.keys()], "its note settled once held").toEqual([]);
	});

	// Council 000013, B: a note kept for the next start would bring back
	// a conversation the person closed meanwhile.
	it("settles a kept hand-off's note when it is closed", async () => {
		const fake = engine();
		const { handOff, notes } = handing();
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);
		vi.spyOn(roster, "drop").mockRejectedValueOnce(
			new Error("the roster's write failed"),
		);
		vi.spyOn(roster, "replace").mockRejectedValueOnce(
			new Error("the disk is full"),
		);
		await backend.wake(sessionId, true);
		expect([...notes.keys()]).toEqual([sessionId]);

		await backend.execute({ v: 1, id: "c", op: "close", sessionId });

		expect([...notes.keys()], "its note settled by the close").toEqual([]);
	});

	// Council 000097, B: a timeout or a late failure may leave a hold
	// running it, and resuming here then would put two writers on one log.
	it("leaves it to the hold that runs it, never resumed here, though its start failed", async () => {
		const fake = engine();
		const { handOff } = handing({
			start: () => Promise.reject(new Error("timed out")),
			runs: true,
		});
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(fake.resume, "never resumed here").not.toHaveBeenCalled();
		expect(roster.entries().map((one) => one.sessionId)).not.toContain(
			sessionId,
		);
		expect(said.join("\n")).toContain("its start said: timed out");
	});

	// Council 000085, B: a start that answered may have a hold mycelium
	// doesn't list yet, and resuming here then would be a second writer.
	it("leaves it to a hold whose start answered though none is listed yet, resuming here only once none is listed a while on", async () => {
		const fake = engine();
		const { handOff, notes } = handing({ runs: false });
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said, 20);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(fake.resume, "not resumed beside its hold").not.toHaveBeenCalled();
		expect([...notes.keys()], "its hand-off still noted").toEqual([sessionId]);
		expect(said.join("\n")).toContain("looked at again");
		await vi.waitFor(
			() =>
				expect(
					fake.resume,
					"resumed once none is listed",
				).toHaveBeenCalledOnce(),
			{ timeout: 5000 },
		);
		expect(roster.entries().map((one) => one.sessionId)).toContain(sessionId);
		expect(notes.size, "its hand-off settled").toBe(0);
	});

	it("leaves it to a hold listed a while on, never resumed here", async () => {
		const fake = engine();
		let looks = 0;
		const { handOff, notes } = handing({
			runs: () => {
				looks += 1;
				return looks > 1;
			},
		});
		const backend = backendWith(fake, handOff, [], 20);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);
		await vi.waitFor(() => expect(looks).toBe(2), { timeout: 5000 });
		await vi.waitFor(() => expect(notes.size, "settled").toBe(0), {
			timeout: 5000,
		});

		expect(fake.resume, "never resumed here").not.toHaveBeenCalled();
		expect(roster.entries().map((one) => one.sessionId)).not.toContain(
			sessionId,
		);
	});

	it("leaves it noted, never resumed here, where mycelium's holds can't be read", async () => {
		const fake = engine();
		const { handOff, notes } = handing({
			start: () => Promise.reject(new Error("timed out")),
			runs: "unread",
		});
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(fake.resume, "never resumed here").not.toHaveBeenCalled();
		expect([...notes.keys()], "its hand-off still noted").toEqual([sessionId]);
		expect(said.join("\n")).toContain("can't be read");
	});

	// Council 000037, C: an unreadable list strands nothing until a restart;
	// council 000121, A, and 000162, D: nor is it given up on while the host
	// runs, so more looks than the cap there was still resume it.
	it("reads the list again for as long as it can't be read, resuming here once it names no hold", async () => {
		const fake = engine();
		const UNREADABLE_LOOKS = 35;
		const answers: (boolean | undefined)[] = [
			...Array.from({ length: UNREADABLE_LOOKS }, () => undefined),
			false,
		];
		const { handOff, notes } = handing({
			start: () => Promise.reject(new Error("timed out")),
			runs: "unread",
		});
		handOff.runs = async () => (answers.length > 1 ? answers.shift() : false);
		const backend = backendWith(fake, handOff, [], 1);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);
		await vi.waitFor(
			() =>
				expect(
					fake.resume,
					"resumed once it names none",
				).toHaveBeenCalledOnce(),
			{ timeout: 5000 },
		);

		expect(notes.size, "its hand-off settled").toBe(0);
	});

	// Council 000037, C: a close asked while its hold isn't listed is kept.
	it("closes it as asked, rather than resuming it, when a close came while no hold was listed", async () => {
		const fake = engine();
		const { handOff, notes } = handing({ runs: false });
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said, 50);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);
		await expect(
			backend.execute({ v: 1, id: "c", op: "close", sessionId }),
			"its hold may have it yet, so the close says what follows",
		).rejects.toThrow("closed as asked rather than resumed here");
		await vi.waitFor(() => expect(notes.size, "settled").toBe(0), {
			timeout: 5000,
		});

		expect(fake.resume, "never resumed").not.toHaveBeenCalled();
		expect(roster.entries().map((one) => one.sessionId)).not.toContain(
			sessionId,
		);
		expect(said.join("\n")).toContain("hold that never took it");
	});

	// Council 000162, A: a recheck due during a stop would resume it into
	// the host being disposed.
	it("looks at nothing once the host stops, leaving its record for the next start", async () => {
		const fake = engine();
		const { handOff, notes } = handing({ runs: false });
		const looks = vi.spyOn(handOff, "runs");
		const backend = backendWith(fake, handOff, [], 20);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);
		const before = looks.mock.calls.length;
		await backend.settled();
		// A span in which its recheck, due after 20 ms, must look at nothing.
		await new Promise((done) => setTimeout(done, 150));

		expect(looks.mock.calls.length, "no look after the stop").toBe(before);
		expect(
			fake.resume,
			"never resumed into the stopping host",
		).not.toHaveBeenCalled();
		expect([...notes.keys()], "its record kept").toContain(sessionId);
	});

	// Council 000188, D: a stop begun while the recheck reads mycelium.
	it("resumes nothing whose recheck was reading mycelium as the host stopped", async () => {
		const fake = engine();
		const { handOff, notes } = handing({ runs: false });
		let answer: (runs: boolean) => void = () => undefined;
		let reading = false;
		const backend = backendWith(fake, handOff, [], 20);
		const sessionId = await parked(backend);
		await backend.wake(sessionId, true);
		vi.spyOn(handOff, "runs").mockImplementation(
			() =>
				new Promise((done) => {
					reading = true;
					answer = done;
				}),
		);
		await vi.waitFor(() => expect(reading, "the recheck reads").toBe(true), {
			timeout: 5000,
		});

		const stopped = backend.settled();
		answer(false);
		await stopped;

		expect(fake.resume, "never resumed").not.toHaveBeenCalled();
		expect(roster.entries().map((one) => one.sessionId)).not.toContain(
			sessionId,
		);
		expect([...notes.keys()], "its record kept").toContain(sessionId);
	});

	// Council 000242, B: an adopt while the hold's start runs saw no claim
	// and opened a second pi beside the hold's.
	it("refuses an adopt asked while its hold starts, once that hold runs it", async () => {
		const conversation = {
			sessionId: randomUUID(),
			file: join(dir, "starting.jsonl"),
			cwd: "/work",
		};
		const fake = engine({ prepare: vi.fn(async () => conversation) });
		let begun = false;
		let finish: () => void = () => undefined;
		const { handOff } = handing({
			start: () =>
				new Promise((done) => {
					begun = true;
					finish = done;
				}),
		});
		const backend = backendWith(fake, handOff, [], 60_000);
		const { sessionId } = parseOpenResult(
			await backend.execute({
				v: 1,
				id: "o",
				op: "open",
				cwd: "/work",
				attended: false,
			}),
		);
		await host.stop(sessionId, "parked while idle");
		const waking = backend.wake(sessionId, true);
		await vi.waitFor(() => expect(begun, "the hold starts").toBe(true), {
			timeout: 5000,
		});

		const adopting = backend.execute({
			v: 1,
			id: "a",
			op: "adopt",
			sessionFile: conversation.file,
			attended: false,
		});
		finish();
		await waking;

		await expect(adopting, "its hold runs it").rejects.toThrow(
			"which still runs it",
		);
		expect(fake.resume, "never opened here beside it").not.toHaveBeenCalled();
	});

	// Council 000162, B: an adopt reading mycelium beside a recheck could
	// take it back while the recheck resumes it too.
	it("takes back by an adopt in its turn, after a recheck reading mycelium", async () => {
		const conversation = {
			sessionId: randomUUID(),
			file: join(dir, "raced.jsonl"),
			cwd: "/work",
		};
		const fake = engine({ prepare: vi.fn(async () => conversation) });
		const { handOff } = handing({ runs: false });
		let answer: (runs: boolean) => void = () => undefined;
		let reading = false;
		const looks = vi.spyOn(handOff, "runs");
		const backend = backendWith(fake, handOff, [], 20);
		const { sessionId } = parseOpenResult(
			await backend.execute({
				v: 1,
				id: "o",
				op: "open",
				cwd: "/work",
				attended: false,
			}),
		);
		await host.stop(sessionId, "parked while idle");
		await backend.wake(sessionId, true);
		looks.mockImplementation(
			() =>
				new Promise((done) => {
					reading = true;
					answer = done;
				}),
		);
		await vi.waitFor(() => expect(reading, "the recheck reads").toBe(true), {
			timeout: 5000,
		});

		const adopting = backend.execute({
			v: 1,
			id: "a",
			op: "adopt",
			sessionFile: conversation.file,
			attended: false,
		});
		answer(false);

		await expect(adopting, "the recheck took it first").rejects.toThrow(
			"already held",
		);
		await vi.waitFor(() => expect(fake.resume).toHaveBeenCalledOnce(), {
			timeout: 5000,
		});
		expect(looks, "one read, the recheck's").toHaveBeenCalledTimes(2);
	});

	// Council 000162, C: an adopt that takes it back ends nothing it kept.
	it("says an end asked while it was handed away wasn't done once it is adopted", async () => {
		const conversation = {
			sessionId: randomUUID(),
			file: join(dir, "ended.jsonl"),
			cwd: "/work",
		};
		const fake = engine({ prepare: vi.fn(async () => conversation) });
		const { handOff } = handing({ runs: false });
		const said: string[] = [];
		let clock = Date.now();
		const backend = backendWith(
			fake,
			handOff,
			said,
			60_000,
			undefined,
			() => new Date(clock),
		);
		const { sessionId } = parseOpenResult(
			await backend.execute({
				v: 1,
				id: "o",
				op: "open",
				cwd: "/work",
				attended: false,
			}),
		);
		await host.stop(sessionId, "parked while idle");
		await backend.wake(sessionId, true);
		await expect(
			backend.execute({ v: 1, id: "c", op: "close", sessionId }),
		).rejects.toThrow("closed as asked");
		clock += 60_000;

		await backend.execute({
			v: 1,
			id: "a",
			op: "adopt",
			sessionFile: conversation.file,
			attended: false,
		});

		expect(said.join("\n")).toContain("was not done");
	});

	// Council 000119, C: an adopt took it back on one read of an empty list
	// moments after its hold's start answered, where that hold may yet run it.
	it("takes back by an adopt only a recheck's while after its hold's start answered", async () => {
		const conversation = {
			sessionId: randomUUID(),
			file: join(dir, "answered.jsonl"),
			cwd: "/work",
		};
		const fake = engine({ prepare: vi.fn(async () => conversation) });
		const { handOff } = handing({ runs: false });
		let clock = Date.now();
		const backend = backendWith(
			fake,
			handOff,
			[],
			60_000,
			undefined,
			() => new Date(clock),
		);
		const { sessionId } = parseOpenResult(
			await backend.execute({
				v: 1,
				id: "o",
				op: "open",
				cwd: "/work",
				attended: false,
			}),
		);
		await host.stop(sessionId, "parked while idle");
		await backend.wake(sessionId, true);
		const adopt = {
			v: 1,
			op: "adopt",
			sessionFile: conversation.file,
			attended: false,
		} as const;

		await expect(
			backend.execute({ ...adopt, id: "a" }),
			"refused while its hold may yet take it",
		).rejects.toThrow("answered moments ago");
		expect(roster.entries().map((one) => one.sessionId)).not.toContain(
			sessionId,
		);
		clock += 60_000;
		await backend.execute({ ...adopt, id: "a1" });
		expect(
			roster.entries().map((one) => one.sessionId),
			"held here once a recheck's while has passed",
		).toContain(sessionId);
	});

	// Council 000037, F: letting it go would close the window under the person.
	it("resumes it here, handing nothing off, while a window views it", async () => {
		const fake = engine();
		const { handOff, started } = handing();
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);
		viewing.add(sessionId);

		await backend.wake(sessionId, true);

		expect(started, "no hold started under a window").toEqual([]);
		expect(fake.dropped, "its window kept").not.toHaveBeenCalled();
		expect(fake.resume).toHaveBeenCalledOnce();
	});

	// Council 000037, F: an adopt here would put a second pi on its log.
	it("takes it back by an adopt only once no hold runs it", async () => {
		let held: boolean | undefined = true;
		const conversation = {
			sessionId: randomUUID(),
			file: join(dir, "handed.jsonl"),
			cwd: "/work",
		};
		const fake = engine({ prepare: vi.fn(async () => conversation) });
		const { handOff } = handing({ runs: () => held });
		const backend = backendWith(fake, handOff);
		const { sessionId } = parseOpenResult(
			await backend.execute({
				v: 1,
				id: "o",
				op: "open",
				cwd: "/work",
				attended: false,
			}),
		);
		await host.stop(sessionId, "parked while idle");
		await backend.wake(sessionId, true);
		const adopt = {
			v: 1,
			op: "adopt",
			sessionFile: conversation.file,
			attended: false,
		} as const;

		await expect(
			backend.execute({ ...adopt, id: "a" }),
			"refused while its hold runs it",
		).rejects.toThrow("still runs it");
		held = undefined;
		await expect(
			backend.execute({ ...adopt, id: "a1" }),
			"refused while mycelium's holds can't be read",
		).rejects.toThrow("can't be read");
		expect(roster.entries().map((one) => one.sessionId)).not.toContain(
			sessionId,
		);
		held = false;
		await backend.execute({ ...adopt, id: "a2" });
		expect(
			roster.entries().map((one) => one.sessionId),
			"held here once its hold is gone",
		).toContain(sessionId);
	});

	// Council 000119, B: an adopt naming the log through a link missed the
	// hand-off's record, so it was judged outside the hand-off's turn.
	it("knows a handed-off log an adopt names through a link", async () => {
		const conversation = {
			sessionId: randomUUID(),
			file: join(dir, "linked.jsonl"),
			cwd: "/work",
		};
		await writeFile(conversation.file, "");
		const link = join(dir, "link.jsonl");
		await symlink(conversation.file, link);
		const fake = engine({ prepare: vi.fn(async () => conversation) });
		const { handOff } = handing({ runs: true });
		const looks = vi.spyOn(handOff, "runs");
		const backend = backendWith(fake, handOff);
		const { sessionId } = parseOpenResult(
			await backend.execute({
				v: 1,
				id: "o",
				op: "open",
				cwd: "/work",
				attended: false,
			}),
		);
		await host.stop(sessionId, "parked while idle");
		await backend.wake(sessionId, true);
		const before = looks.mock.calls.length;

		await expect(
			backend.execute({
				v: 1,
				id: "a",
				op: "adopt",
				sessionFile: link,
				attended: false,
			}),
		).rejects.toThrow("still runs it");
		expect(
			fake.prepare,
			"judged before anything is prepared",
		).toHaveBeenCalledOnce();
		expect(looks.mock.calls.length - before, "one read, in its turn").toBe(1);
	});

	// Council 000037, B: a killed host's start may have left a hold that shows yet.
	it("looks again a while on at a killed host's hand-off no hold was listed for, then resumes it", async () => {
		const fake = engine();
		const { handOff, notes } = handing({ runs: false });
		const one: RosterEntry = {
			sessionId: randomUUID(),
			file: join(dir, "left.jsonl"),
			cwd: "/work",
			attended: false,
			since: "2026-12-01T00:00:00.000Z",
		};
		handOff.note(one);

		backendWith(fake, handOff, [], 20, [one]);

		expect(fake.resume, "not at once").not.toHaveBeenCalled();
		await vi.waitFor(
			() =>
				expect(fake.resume).toHaveBeenCalledExactlyOnceWith(
					expect.objectContaining({ sessionId: one.sessionId }),
					true,
				),
			{ timeout: 5000 },
		);
		expect(notes.size, "settled").toBe(0);
	});

	// Council 000186, B: a stopped host's start may have answered just
	// before the stop, so an adopt after the next start waits as well.
	it("takes back a killed host's hand-off by an adopt only a recheck's while after this start", async () => {
		const { handOff } = handing({ runs: false });
		const file = join(dir, "left-adopt.jsonl");
		await writeFile(file, "");
		const adopt = {
			v: 1,
			id: "a",
			op: "adopt",
			sessionFile: file,
			attended: false,
		} as const;
		const one: RosterEntry = {
			sessionId: randomUUID(),
			file,
			cwd: "/work",
			attended: false,
			since: "2026-12-01T00:00:00.000Z",
		};
		const fake = engine({
			prepare: vi.fn(async () => ({
				sessionId: one.sessionId,
				file,
				cwd: "/work",
			})),
		});
		handOff.note(one);
		let clock = Date.parse("2026-12-02T12:00:00.000Z");
		const backend = backendWith(
			fake,
			handOff,
			[],
			60_000,
			[one],
			() => new Date(clock),
		);

		await expect(backend.execute(adopt)).rejects.toThrow(
			/answered moments ago/,
		);
		clock += 60_000;
		await expect(backend.execute({ ...adopt, id: "b" })).resolves.toBeDefined();
	});

	// Council 000097, C: a close asked behind the wake takes it here.
	it("hands nothing off while a close waits behind the wake", async () => {
		const fake = engine();
		const { handOff, started } = handing();
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);

		const waking = backend.wake(sessionId, true);
		const closing = backend.execute({
			v: 1,
			id: "c",
			op: "close",
			sessionId,
		});
		await waking;

		expect(await closing).toEqual({ sessionId });
		expect(started, "no hold started for what a close ends").toEqual([]);
	});

	it("resumes it here when the hand-off says it stays", async () => {
		const fake = engine();
		const { handOff, started } = handing({ stays: "the switch is off" });
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(started).toEqual([]);
		expect(fake.resume).toHaveBeenCalledOnce();
	});

	it("resumes it here when its park carried calls only this host takes up", async () => {
		const fake = engine({ keepsCalls: () => true });
		const { handOff, started } = handing();
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(started).toEqual([]);
		expect(fake.resume).toHaveBeenCalledOnce();
	});

	it("resumes it here when a window wakes it, not a message", async () => {
		const fake = engine();
		const { handOff, started } = handing();
		const backend = backendWith(fake, handOff);
		const sessionId = await parked(backend);

		await backend.wake(sessionId);

		expect(started, "a window attaching shows it here").toEqual([]);
		expect(fake.resume).toHaveBeenCalledOnce();
	});
});

// Council 000097, A: a host killed between a hand-off's drop and its
// hold's start finds it at its next start, rather than holding it nowhere.
describe("settling what a killed host was handing off", () => {
	const entry = (sessionId: string): RosterEntry => ({
		sessionId,
		file: `/logs/${sessionId}.jsonl`,
		cwd: "/work",
		attended: false,
		since: "2026-12-01T00:00:00.000Z",
	});

	// Council 000037, B: a first "none listed" waits a recheck, never resumes.
	it.each([
		[
			"answers it, still noted, to look at again where no hold is listed",
			false,
			true,
			true,
		],
		["leaves it to the hold that runs it", true, false, false],
		// Council 000121, A: one it can't tell is looked at while the host runs.
		[
			"answers it, still noted, to look at again where mycelium can't say",
			"unread",
			true,
			true,
		],
	] as const)("%s", async (_, runs, stillNoted, looksAgain) => {
		const { handOff, notes } = handing({ runs });
		const one = entry(randomUUID());
		handOff.note(one);
		const said: string[] = [];

		const again = await settleHandOffs(handOff, roster, (line) =>
			said.push(line),
		);

		expect(
			roster.entries().some((held) => held.sessionId === one.sessionId),
			"never held here at once",
		).toBe(false);
		expect(notes.has(one.sessionId)).toBe(stillNoted);
		expect(again.map((left) => left.sessionId)).toEqual(
			looksAgain ? [one.sessionId] : [],
		);
	});

	// Council 000085, G: settling runs before the host serves anything.
	it("asks mycelium once where it can't say, and never fails the start", async () => {
		let looks = 0;
		const { handOff, notes } = handing({
			runs: () => {
				looks++;
				throw new Error("the list broke");
			},
		});
		const first = entry(randomUUID());
		const second = entry(randomUUID());
		handOff.note(first);
		handOff.note(second);
		const said: string[] = [];

		const again = await settleHandOffs(handOff, roster, (line) =>
			said.push(line),
		);

		expect(said.join("\n"), "each is said").toContain("the list broke");
		expect(
			again.map((one) => one.sessionId).sort(),
			"both looked at again",
		).toEqual([first.sessionId, second.sessionId].sort());
		expect([...notes.keys()].sort(), "both left noted").toEqual(
			[first.sessionId, second.sessionId].sort(),
		);
		const { handOff: unread } = handing({ runs: "unread" });
		const asked = vi.spyOn(unread, "runs");
		unread.note(first);
		unread.note(second);

		await settleHandOffs(unread, roster);

		expect(asked, "one look for both").toHaveBeenCalledTimes(1);
		expect(looks, "a throw is asked again of the next").toBe(2);
	});
});

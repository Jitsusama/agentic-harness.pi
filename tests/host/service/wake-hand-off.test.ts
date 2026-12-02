/** A message's wake hands a parked background conversation to a hold of its own, where the switch and its open allow, and resumes it here otherwise. */
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
	heldNames,
	type RunCommand,
	runCommand,
	settleHandOffs,
	type WakeHandOff,
	wakeHandOff,
} from "../../../host/service/wake-hand-off.ts";
import type { RosterEntry } from "../../../lib/core/session/roster.ts";
import { writerHold } from "../../../lib/internal/session/writer-hold.ts";

const KEY = "work-background";
const owner = { pid: process.pid, startedAt: 1 };
/** 8VBQXO's conversation, which the overnight rule keeps in its host. */
const KEPT = "01a1f737-9ce2-7041-a457-090c7dad4cd8";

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
		runs?: boolean | "unread" | (() => boolean);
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

	// Council 000037, C: an unreadable list strands nothing until a restart.
	it("reads the list again while it can't be read, resuming here once it names no hold", async () => {
		const fake = engine();
		const answers: (boolean | undefined)[] = [undefined, undefined, false];
		const { handOff, notes } = handing({
			start: () => Promise.reject(new Error("timed out")),
			runs: "unread",
		});
		handOff.runs = async () => (answers.length > 1 ? answers.shift() : false);
		const backend = backendWith(fake, handOff, [], 20);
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
		let held = true;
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

describe("the wake-to-hold hand-off", () => {
	const entry = (more: Partial<RosterEntry> = {}): RosterEntry => ({
		sessionId: "019a0000-0000-7000-8000-000000000001",
		file: "/logs/one.jsonl",
		cwd: "/home/someone/src/thing",
		attended: false,
		since: "2026-12-01T00:00:00.000Z",
		...more,
	});

	async function switchSaying(text?: string) {
		const file = join(dir, "wake-to-hold");
		if (text !== undefined) await writeFile(file, text);
		return file;
	}

	it("starts a detached hold of the log in its realm and folder", async () => {
		const calls: { command: string; args: readonly string[] }[] = [];
		const run: RunCommand = async (command, args) => {
			calls.push({ command, args });
			return "";
		};
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
			run,
		});

		expect(handOff.staysBecause(entry())).toBeUndefined();
		await handOff.start(entry());

		expect(calls).toEqual([
			{
				command: "mycelium",
				args: [
					"--realm",
					"work",
					"holds",
					"add",
					"--detached",
					"--folder",
					"/home/someone/src/thing",
					"--",
					"pi",
					"--session",
					"/logs/one.jsonl",
				],
			},
		]);
	});

	it("keeps everything here while the switch is missing or not on", async () => {
		for (const text of [undefined, "off\n", "", "onward\n"]) {
			const handOff = wakeHandOff({
				key: KEY,
				switchFile: await switchSaying(text),
				records: join(dir, "handed-off"),
			});
			expect(handOff.staysBecause(entry()), `switch ${text}`).toContain(
				"switch",
			);
			await rm(join(dir, "wake-to-hold"), { force: true });
		}
	});

	it.each([
		["the overnight rule's conversation", { sessionId: KEPT }, "overnight"],
		["one opened for a window", { attended: true }, "window"],
		[
			"one its open gave an environment",
			{ launch: { FOO: "1" } },
			"environment",
		],
	] as const)("keeps %s here with the switch on", async (_, more, why) => {
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
		});
		expect(handOff.staysBecause(entry(more))).toContain(why);
	});

	it("keeps each hand-off noted on disk until it is settled", async () => {
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
		});
		handOff.note(entry());

		expect(handOff.unsettled(), "as a killed host left it").toEqual([entry()]);
		handOff.settled(entry().sessionId);
		expect(handOff.unsettled()).toEqual([]);
	});

	it("reads whether a hold runs the log from mycelium's list of holds", async () => {
		const asked: (readonly string[])[] = [];
		let listed = "";
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
			run: async (_command, args) => {
				asked.push(args);
				return listed;
			},
		});
		const other = JSON.stringify({
			id: "a",
			command: ["pi", "--session", "/logs/two.jsonl"],
		});
		listed = `${other}\n`;
		expect(await handOff.runs(entry()), "another's hold").toBe(false);
		listed = `${other}\n${JSON.stringify({ id: "b", command: ["pi", "--session", "/logs/one.jsonl"] })}\n`;
		expect(await handOff.runs(entry()), "by its log").toBe(true);
		expect(asked[0]).toEqual(["--realm", "work", "held"]);
	});

	it("says nothing of a hold where mycelium's list can't be read", async () => {
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
			run: () => Promise.reject(new Error("no node")),
		});
		expect(await handOff.runs(entry())).toBeUndefined();
		expect(
			heldNames("{\n", entry()),
			"a line it can't read may be the one",
		).toBeUndefined();
		expect(
			heldNames(
				JSON.stringify({ command: ["pi", "--session", entry().sessionId] }),
				entry(),
			),
			"by its session's id",
		).toBe(true);
	});

	// Council 000085, A and E.
	it("takes a hold as running the log only by its --session", () => {
		const { sessionId, file } = entry();
		const holds = (...commands: unknown[]) =>
			commands.map((command) => JSON.stringify({ command })).join("\n");

		for (const [said, listed] of [
			["a note naming it", holds(["pi", "--note", `wakes ${sessionId}`])],
			[
				"a fork of it",
				holds(["pi", "--fork", file, "--session", "/l/x.jsonl"]),
			],
			["a longer id", holds(["pi", "--session", `${sessionId}-2`])],
			[
				"a hold that is gone",
				JSON.stringify({
					command: ["pi", "--session", file],
					pid: 0,
					parked: false,
				}),
			],
		] as const)
			expect(heldNames(listed, entry()), said).toBe(false);
		for (const [said, listed] of [
			["by its path", holds(["pi", "--session", file])],
			["joined", holds(["pi", `--session=${file}`])],
			[
				"by another path",
				holds(["pi", "--session", `/x/1_${sessionId}.jsonl`]),
			],
			["by --session-id", holds(["pi", "--session-id", sessionId])],
			["by --session-id joined", holds(["pi", `--session-id=${sessionId}`])],
			[
				"in a shell's line",
				holds(["sh", "-c", `exec pi --session-id ${sessionId} --model x`]),
			],
			[
				"parked",
				JSON.stringify({
					command: ["pi", "--session", file],
					pid: 0,
					parked: true,
				}),
			],
			[
				"past a hold with no command",
				`${JSON.stringify({ id: "odd" })}\n${holds(["pi", "--session", file])}`,
			],
		] as const)
			expect(heldNames(listed, entry()), said).toBe(true);
	});

	it("runs a command, answering what it printed, or rejecting with what it said", async () => {
		await expect(
			runCommand("sh", ["-c", "echo held"], { cwd: dir, timeoutMs: 10_000 }),
		).resolves.toBe("held\n");
		await expect(
			runCommand("sh", ["-c", "echo refused >&2; exit 3"], {
				cwd: dir,
				timeoutMs: 10_000,
			}),
		).rejects.toThrow("refused");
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
		["leaves it noted where mycelium can't say", "unread", true, false],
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

		await settleHandOffs(handOff, roster, (line) => said.push(line));

		expect(said.join("\n"), "each is said").toContain("the list broke");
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

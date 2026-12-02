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
	type RunCommand,
	type WakeHandOff,
	wakeHandOff,
} from "../../../host/service/wake-hand-off.ts";
import type { RosterEntry } from "../../../lib/core/session/roster.ts";

const KEY = "work-background";
const owner = { pid: process.pid, startedAt: 1 };
/** 8VBQXO's conversation, which the overnight rule keeps in its host. */
const KEPT = "01a1f737-9ce2-7041-a457-090c7dad4cd8";

let dir: string;
let host: SessionHost;
let roster: HostRoster;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "wake-hand-off-"));
	host = new SessionHost({ key: KEY, owner, registryDir: dir });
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

/** A hand-off that hands everything off, or as `stays` says, recording each start. */
function handing(
	stays?: string,
	start?: (entry: RosterEntry) => Promise<void>,
) {
	const started: RosterEntry[] = [];
	const handOff: WakeHandOff = {
		staysBecause: () => stays,
		start: async (entry) => {
			started.push(entry);
			await start?.(entry);
		},
	};
	return { handOff, started };
}

function backendWith(
	fake: ConversationEngine,
	handOff: WakeHandOff,
	said: string[] = [],
) {
	return hostBackend({
		identity: { key: host.key, owner: host.owner },
		host,
		roster,
		engine: fake,
		handOff,
		say: (line) => said.push(line),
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
	it("hands it to a hold of its own, off the roster before the hold starts and never resumed here", async () => {
		const fake = engine();
		const onRosterAtStart: boolean[] = [];
		const { handOff, started } = handing(undefined, async (entry) => {
			onRosterAtStart.push(
				roster.entries().some((one) => one.sessionId === entry.sessionId),
			);
		});
		const said: string[] = [];
		const backend = backendWith(fake, handOff, said);
		const sessionId = await parked(backend);

		await backend.wake(sessionId, true);

		expect(
			started.map((one) => one.sessionId),
			"its hold started",
		).toEqual([sessionId]);
		expect(
			onRosterAtStart,
			"off the roster as its hold starts, which a pi refuses a log on otherwise",
		).toEqual([false]);
		expect(fake.resume, "never resumed here").not.toHaveBeenCalled();
		expect(
			roster.entries().map((one) => one.sessionId),
			"the host no longer lists it",
		).not.toContain(sessionId);
		expect(
			fake.handsOn,
			"its carried state left to the hold",
		).toHaveBeenCalledWith(sessionId);
		expect(fake.dropped).toHaveBeenCalledWith(
			sessionId,
			expect.stringContaining("hold of its own"),
		);
		expect(said.join("\n"), "the journal says where it went").toContain(
			"hold of its own",
		);
	});

	it("resumes it here, still on the roster, when no hold could be had", async () => {
		const fake = engine();
		const { handOff } = handing(undefined, () =>
			Promise.reject(new Error("no node answered")),
		);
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
		expect(fake.dropped).not.toHaveBeenCalled();
		expect(said.join("\n")).toContain("no node answered");
	});

	it("resumes it here when the hand-off says it stays", async () => {
		const fake = engine();
		const { handOff, started } = handing("the switch is off");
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
		};
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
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
		});
		expect(handOff.staysBecause(entry(more))).toContain(why);
	});
});

/**
 * What a session's standing here says beside why its logs are left:
 * whether a copy of it here answers its address, which an arrival
 * asks before it steers the session of them, and the looks at a park
 * and at a record that must not be taken on trust.
 */

import { utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type AskingHere,
	HOSTED_HERE,
	logInUseAmong,
	PARKED_HERE,
	RUNS_HERE,
} from "../../../../lib/internal/carry/log-in-use.ts";
import { machineBooted } from "../../../../lib/internal/machine/booted.ts";
import type { ProcessIdentity } from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import {
	parkedPath,
	writeParked,
} from "../../../../lib/internal/session/park.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
let savedStateHome: string | undefined;
beforeEach(() => {
	// What this machine keeps of parks and rosters, read by the defaults.
	savedStateHome = process.env.XDG_STATE_HOME;
	process.env.XDG_STATE_HOME = folder(made, "state");
});
afterEach(() => {
	if (savedStateHome !== undefined) process.env.XDG_STATE_HOME = savedStateHome;
	else delete process.env.XDG_STATE_HOME;
	removeAll(made);
});

const SESSION = "01a19111-held";
const NOW = new Date("2026-12-08T14:00:00.000Z");
const ITS_PI: ProcessIdentity = {
	hostId: "desk",
	pid: 4242,
	startToken: "2026-12-08T13:00:00.000Z",
};

/** How it ends where it couldn't be told. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/** Every roster read, keeping `kept` or nothing. */
const rostersKeep = (...kept: string[]) => ({
	holds: new Map(kept.map((session) => [session, "work-background"])),
	unread: [] as string[],
});

/** Nothing parked or hosted, every roster read, on the machine the record names. */
const QUIET: AskingHere = {
	parked: () => false,
	rosters: () => rostersKeep(),
	space: () => undefined,
	keepsSpaces: false,
	boot: () => undefined,
	host: () => ITS_PI.hostId,
};

/** A registry holding `record` as the session's, or none. */
function registryWith(record?: unknown): string {
	const registry = folder(made, "registry");
	if (record !== undefined) {
		writeFileSync(join(registry, `${SESSION}.json`), JSON.stringify(record));
	}
	return registry;
}

/** The session's record as its pi opened it, naming `process`. */
const opened = (process: ProcessIdentity = ITS_PI) =>
	openRecord({
		sessionId: SESSION,
		instanceId: "inst-1",
		cwd: "/work",
		process,
		now: NOW,
	});

describe("whether a copy of a session here answers its address", () => {
	// Every pi on a session answers to its address, and a parked one's
	// holder starts it again on a steer: told there of a log left, the
	// copy here takes the word, or wakes on the older log.
	it.each<[string, AskingHere, unknown, string | RegExp]>([
		["it is held parked", { parked: () => true }, undefined, PARKED_HERE],
		[
			"its park couldn't be looked at",
			{ parked: () => "the disk said no" },
			undefined,
			/^whether it is held parked here couldn't be looked at/u,
		],
		[
			"a host keeps it",
			{ rosters: () => rostersKeep(SESSION) },
			undefined,
			HOSTED_HERE,
		],
		[
			"a roster couldn't be read",
			{ rosters: () => ({ ...rostersKeep(), unread: ["a.json"] }) },
			undefined,
			/^a host's roster here couldn't be read/u,
		],
		["a pi here runs it", { probe: () => "matching" }, opened(), RUNS_HERE],
	])("says one does, or may, where %s", (_, asking, record, why) => {
		const held = logInUseAmong(SESSION, [registryWith(record)], undefined, {
			...QUIET,
			...asking,
		});

		expect(held?.why).toMatch(why);
		expect(held?.answers, "whether a copy here answers").toBe(true);
	});

	// None is parked or hosted, and a pi that may run it takes a steer
	// without being woken by it: the session is told all the same.
	it.each<[string, AskingHere, unknown, string | undefined]>([
		[
			"whether its pi runs isn't known",
			{ probe: () => "unknown" },
			opened(),
			undefined,
		],
		[
			"its pi recorded that it ended and hasn't stopped",
			{ probe: () => "matching" },
			closeRecord(opened(), "quit", NOW),
			undefined,
		],
		[
			"its record names no pid namespace",
			{ probe: () => "gone", space: () => "pid:[1]", keepsSpaces: true },
			opened(),
			undefined,
		],
		[
			"the realms here couldn't all be named",
			{},
			undefined,
			"/state/realms is a link",
		],
	])("says none does where %s", (_, asking, record, unlisted) => {
		const held = logInUseAmong(SESSION, [registryWith(record)], unlisted, {
			...QUIET,
			...asking,
		});

		expect(held?.why, "it is left all the same").toBeTypeOf("string");
		expect(held?.answers, "whether a copy here answers").toBe(false);
	});

	// A realm unseen says nothing of a park, which is the machine's.
	it("says it is held parked though the realms here couldn't all be named", () => {
		const held = logInUseAmong(SESSION, [], "/state/realms is a link", {
			...QUIET,
			parked: () => true,
		});

		expect(held).toEqual({ why: PARKED_HERE, answers: true });
	});
});

describe("a session whose own pi recorded that it parked", () => {
	// Its pi writes its marker, records that it parked and stops: looked
	// at before the record, the marker may not have been there yet.
	it.each<[string, boolean | string, string | RegExp]>([
		["is held parked by then", true, PARKED_HERE],
		[
			"can't be looked at by then",
			"the disk said no",
			/^whether it is held parked here couldn't be looked at \(the disk said no\)/u,
		],
	])(
		"is asked after again once its record is read, and left where it %s",
		(_, later, why) => {
			const looks: string[] = [];
			const held = logInUseAmong(
				SESSION,
				[registryWith(closeRecord(opened(), "parked", NOW))],
				undefined,
				{
					...QUIET,
					probe: () => "gone",
					parked: () => {
						looks.push("parked");
						return looks.length === 1 ? false : later;
					},
				},
			);

			expect(held?.why).toMatch(why);
			expect(held?.answers, "whether a copy here answers").toBe(true);
			expect(looks, "how often its park was looked at").toHaveLength(2);
		},
	);

	it("is let go where no marker holds it after its record is read either", () => {
		const held = logInUseAmong(
			SESSION,
			[registryWith(closeRecord(opened(), "parked", NOW))],
			undefined,
			{ ...QUIET, probe: () => "gone" },
		);

		expect(held).toBeUndefined();
	});

	it("is the only ending its park is looked at twice for", () => {
		let looks = 0;
		const held = logInUseAmong(
			SESSION,
			[registryWith(closeRecord(opened(), "quit", NOW))],
			undefined,
			{
				...QUIET,
				probe: () => "gone",
				parked: () => {
					looks += 1;
					return false;
				},
			},
		);

		expect(held).toBeUndefined();
		expect(looks, "how often its park was looked at").toBe(1);
	});
});

describe("a record whose own pi recorded that it ended", () => {
	// A probe that failed says nothing, and a pi told to end has moments
	// left in which it may add to its log.
	it("is left where this machine couldn't say whether its process still runs", () => {
		const held = logInUseAmong(
			SESSION,
			[registryWith(closeRecord(opened(), "quit", NOW))],
			undefined,
			{ ...QUIET, probe: () => "unknown" },
		);

		expect(held).toEqual({
			why: "its own pi recorded that it ended and this machine couldn't say whether the process its record names still runs, so it may still be writing its log",
			answers: false,
		});
	});

	// A process under another machine's name can never be asked after
	// here, so its pi's own word is all there is.
	it("is believed where its process is on a machine of another name", () => {
		const held = logInUseAmong(
			SESSION,
			[
				registryWith(
					closeRecord(opened({ ...ITS_PI, hostId: "laptop" }), "quit", NOW),
				),
			],
			undefined,
			{ ...QUIET, probe: () => "unknown" },
		);

		expect(held).toBeUndefined();
	});
});

describe("the looks a rename rests on", () => {
	// Linux counts pids in namespaces, so one that can't be read there
	// leaves the asker in any of them.
	it("takes a machine to keep pid namespaces as Linux does, where it isn't told", () => {
		const held = logInUseAmong(SESSION, [registryWith(opened())], undefined, {
			probe: () => "gone",
			parked: () => false,
			rosters: () => rostersKeep(),
			space: () => undefined,
			boot: () => undefined,
		});

		expect(held?.why).toBe(
			process.platform === "linux"
				? `the pid namespace asked from couldn't be read, ${UNTOLD}`
				: undefined,
		);
	});

	// A marker outlives the boot that wrote it, and its holder doesn't.
	it("reads a park marker written before this boot as no park", () => {
		writeParked({
			session: SESSION,
			sessionFile: "/store/its.jsonl",
			cwd: "/work",
			addresses: [],
			parkedAt: NOW.toISOString(),
			pid: 4242,
			wake: "/state/wake",
		});
		utimesSync(parkedPath(SESSION), 1, 1);

		const held = logInUseAmong(SESSION, [registryWith()], undefined, {
			rosters: () => rostersKeep(),
		});

		// A machine that won't say when it booted counts every marker.
		expect(held?.why).toBe(
			machineBooted() === undefined ? PARKED_HERE : undefined,
		);
	});

	// A record is another tool's to write, or a hand's: a boot that is
	// no name would read as another boot, and its process as gone.
	it.each<[string, Record<string, unknown>]>([
		["a boot that is nothing", { bootToken: null }],
		["an empty boot", { bootToken: "" }],
		["a boot that is a number", { bootToken: 7 }],
		["no machine", { hostId: undefined }],
		["a pid that is no number", { pid: "4242" }],
		["a pid that names no process", { pid: 0 }],
		["no start", { startToken: undefined }],
		["a pid namespace that is no name", { pidSpace: 4026531836 }],
	])("reads a record whose process says %s as none", (_, wrong) => {
		const record = { ...opened(), process: { ...ITS_PI, ...wrong } };
		const held = logInUseAmong(SESSION, [registryWith(record)], undefined, {
			...QUIET,
			probe: () => "gone",
			boot: () => "boot-b",
		});

		expect(held?.why).toBe(
			`its record here is none this harness reads, ${UNTOLD}`,
		);
	});
});

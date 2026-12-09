/**
 * What a session's standing here says beside why its logs are left:
 * whether a copy of it here answers its address, which an arrival
 * asks before it steers the session of them, and the looks at a park
 * and at a record that must not be taken on trust.
 */

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type AskingHere,
	HOSTED_HERE,
	keepingLooks,
	logInUseAmong,
	PARKED_HERE,
	RUNS_HERE,
} from "../../../../lib/internal/carry/log-in-use.ts";
import { machineBooted } from "../../../../lib/internal/machine/booted.ts";
import type {
	ProcessIdentity,
	ProcessProbe,
} from "../../../../lib/internal/quest/sessions/process-liveness.ts";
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
		["a pi here runs it", { probe: () => "matching" }, opened(), RUNS_HERE],
		// Two pis on one session share its record: one that quit closes it
		// under the other's process, which runs on and answers.
		[
			"its pi recorded that it ended and the process its record names runs",
			{ probe: () => "matching" },
			closeRecord(opened(), "quit", NOW),
			/^its own pi recorded that it ended and the process its record names still runs/u,
		],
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
		// One roster that can't be read is every session's on this machine:
		// read as a copy that may answer, it kept each arrival here from
		// telling its session of what it left.
		[
			"a roster couldn't be read",
			{ rosters: () => ({ ...rostersKeep(), unread: ["a.json"] }) },
			undefined,
			undefined,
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

	// What couldn't be told of one thing says nothing of the next: a pi
	// that runs the session answers its address whatever came before it.
	it.each<[string, AskingHere, readonly unknown[], string | undefined]>([
		[
			"an earlier realm's record couldn't be read as one",
			{},
			[{ sessionId: SESSION }, opened()],
			undefined,
		],
		[
			"the realms here couldn't all be named",
			{},
			[opened()],
			"/state/realms is a link",
		],
		[
			"a roster couldn't be read",
			{ rosters: () => ({ ...rostersKeep(), unread: ["a.json"] }) },
			[opened()],
			undefined,
		],
	])("says a pi here runs it though %s", (_, asking, records, unlisted) => {
		const held = logInUseAmong(
			SESSION,
			records.map((record) => registryWith(record)),
			unlisted,
			{ ...QUIET, probe: () => "matching", ...asking },
		);

		expect(held).toEqual({
			why: "a pi here runs this session and writes its log by name, so it would make another under the name this one left",
			answers: true,
			runs: true,
		});
	});

	// A park's why says nothing of a pi, and a pi that runs the session
	// holds the turns of the log it opened: what is told afterwards
	// asks for that apart.
	it("says a pi here runs it too where it is held parked, by the same why", () => {
		const held = logInUseAmong(SESSION, [registryWith(opened())], undefined, {
			...QUIET,
			probe: () => "matching",
			parked: () => true,
		});

		expect(held).toEqual({ why: PARKED_HERE, answers: true, runs: true });
	});

	it("says no pi here runs it where it is held parked and its record names a pi that is gone", () => {
		const held = logInUseAmong(SESSION, [registryWith(opened())], undefined, {
			...QUIET,
			probe: () => "gone",
			parked: () => true,
		});

		expect(held).toEqual({ why: PARKED_HERE, answers: true });
	});

	it("says the first thing that couldn't be told, where no copy here answers", () => {
		const unread = {
			rosters: () => ({ ...rostersKeep(), unread: ["a.json"] }),
		};
		const unreadable = registryWith({ sessionId: SESSION });
		const open = registryWith(opened());
		const unlisted = "/state/realms is a link";
		const noRecord = `its record here is none this harness reads, ${UNTOLD}`;

		expect(
			logInUseAmong(SESSION, [unreadable, open], unlisted, {
				...QUIET,
				...unread,
				probe: () => "unknown",
			})?.why,
			"a roster, before any record",
		).toBe(
			"a host's roster here couldn't be read (a.json), so whether a host keeps this session isn't known",
		);
		expect(
			logInUseAmong(SESSION, [unreadable, open], unlisted, {
				...QUIET,
				probe: () => "unknown",
			})?.why,
			"the first record, before a later one and the realms unnamed",
		).toBe(noRecord);
		expect(
			logInUseAmong(SESSION, [registryWith()], unlisted, QUIET)?.why,
			"the realms unnamed, where every record seen lets it go",
		).toBe(
			`the realms this machine keeps records for couldn't all be named (${unlisted}), ${UNTOLD}`,
		);
	});

	// A wording changed here changes what a person reads in a steer.
	it("says each standing in the words an arrival's lines carry", () => {
		expect({ RUNS_HERE, PARKED_HERE, HOSTED_HERE }).toEqual({
			RUNS_HERE:
				"a pi here runs this session and writes its log by name, so it would make another under the name this one left",
			PARKED_HERE:
				"this session is held parked here, and its holder starts it again by its log's path, so it would start an empty one",
			HOSTED_HERE:
				"a pi host here keeps this session on its roster and takes it up again by its log's path, so it would find no log there",
		});
	});
});

describe("the looks an arrival keeps for what it tells afterwards", () => {
	it("say why a log is left, and whether any look said a copy here answers", () => {
		const looks = keepingLooks((session) =>
			session === "kept"
				? { why: "it is parked", answers: true }
				: session === "unknown"
					? { why: "it isn't known", answers: false }
					: undefined,
		);

		expect(looks.inUse("gone")).toBeUndefined();
		expect(looks.inUse("unknown")).toBe("it isn't known");
		expect(looks.looked(), "whether a look was made").toBe(true);
		expect(looks.answered("kept"), "before any said a copy answers").toBe(
			false,
		);
		expect(looks.inUse("kept")).toBe("it is parked");
		expect(looks.inUse("gone")).toBeUndefined();
		expect(looks.answered("gone"), "once one said a copy answers").toBe(true);
		expect(looks.runs(), "no look said a pi runs it").toBe(false);
	});

	it("say whether any look said a pi here runs the session, making none themselves", () => {
		const asked: string[] = [];
		const looks = keepingLooks((session) => {
			asked.push(session);
			return session === "run"
				? { why: "a pi runs it", answers: true, runs: true }
				: undefined;
		});

		expect(looks.runs(), "before any look").toBe(false);
		expect(asked, "it looked at nothing").toEqual([]);
		looks.inUse("gone");
		expect(looks.runs(), "after one that said none does").toBe(false);
		looks.inUse("run");
		looks.inUse("gone");
		expect(looks.runs(), "once one said a pi runs it").toBe(true);
	});

	// An arrival that placed no log of the session, or whose done file
	// names another, never asks what holds its logs: asked whether a copy
	// answers, it looks then, and once.
	it("look when asked whether a copy answers, where no look was made before", () => {
		const asked: string[] = [];
		const looks = keepingLooks((session) => {
			asked.push(session);
			return session === "kept"
				? { why: "it is parked", answers: true }
				: undefined;
		});

		expect(looks.looked(), "before anything is asked").toBe(false);
		expect(looks.answered("kept"), "of one a holder keeps").toBe(true);
		expect(looks.answered("kept"), "asked again").toBe(true);
		expect(asked, "what was looked at").toEqual(["kept"]);
		expect(
			keepingLooks(() => undefined).answered("gone"),
			"of one nothing holds",
		).toBe(false);
	});

	it("count a look made only then that couldn't be made as a copy that may answer, throwing nothing", () => {
		const looks = keepingLooks(() => {
			throw new Error("the realms folder is no folder");
		});

		expect(looks.answered(SESSION), "whether a copy here may answer").toBe(
			true,
		);
		expect(looks.runs(), "whether a pi here may run it").toBe(true);
	});

	// A look that failed saw nothing: no park, no roster and no record,
	// so a copy here may answer, and its holder wake it on the log left.
	it("count a look that couldn't be made as a copy that may answer, and pass its fault on", () => {
		const looks = keepingLooks(() => {
			throw new Error("the realms folder is no folder");
		});

		expect(() => looks.inUse(SESSION)).toThrow(
			"the realms folder is no folder",
		);
		expect(looks.answered(SESSION), "whether a copy here may answer").toBe(
			true,
		);
		expect(looks.runs(), "whether a pi here may run it").toBe(true);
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

	// Its record is read, then its process asked after: one that parks
	// between the two is read as open and found gone, with its marker
	// written since the look before its record.
	it.each<[string, unknown, ProcessProbe]>([
		["an open record whose pi is gone by then", opened(), "gone"],
		["a record of another ending", closeRecord(opened(), "quit", NOW), "gone"],
		["a record whose pi couldn't be asked after", opened(), "unknown"],
		// What it holds says nothing of its pi, so nor of when it parked.
		["a record this harness reads as none", { sessionId: SESSION }, "gone"],
	])("is found held parked after %s", (_, record, found) => {
		let looks = 0;
		const held = logInUseAmong(SESSION, [registryWith(record)], undefined, {
			...QUIET,
			probe: () => found,
			parked: () => {
				looks += 1;
				return looks > 1;
			},
		});

		expect(held).toEqual({ why: PARKED_HERE, answers: true });
	});

	it("is found held parked after a record that couldn't be read", () => {
		const registry = registryWith();
		mkdirSync(join(registry, `${SESSION}.json`));
		let looks = 0;
		const asking: AskingHere = {
			...QUIET,
			parked: () => {
				looks += 1;
				return looks > 1;
			},
		};

		expect(logInUseAmong(SESSION, [registry], undefined, asking)).toEqual({
			why: PARKED_HERE,
			answers: true,
		});
	});

	it("isn't asked after again where a pi here runs it, or it has no record", () => {
		const looks: string[] = [];
		const counting: AskingHere = {
			...QUIET,
			probe: () => "matching",
			parked: () => {
				looks.push("parked");
				return false;
			},
		};

		logInUseAmong(SESSION, [registryWith(opened())], undefined, counting);
		logInUseAmong(SESSION, [registryWith()], undefined, counting);

		expect(looks, "how often its park was looked at").toEqual([
			"parked",
			"parked",
		]);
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
		["an empty start", { startToken: "" }],
		["start ticks that are text", { startTicks: "12345" }],
		["start ticks that are nothing", { startTicks: null }],
		["start ticks below none", { startTicks: -1 }],
		["start ticks that are no whole number", { startTicks: 1.5 }],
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

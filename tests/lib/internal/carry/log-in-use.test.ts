/**
 * Whether the logs a session left here may be renamed: only where it
 * is known that no pi here writes them and no holder starts them, and
 * left, with why, wherever that can't be told.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rosterDir, rosterPath } from "../../../../lib/core/session/roster.ts";
import { currentBootToken } from "../../../../lib/internal/boot-token.ts";
import {
	type AskingHere,
	HOSTED_HERE,
	logInUseAmong,
	PARKED_HERE,
	RUNS_HERE,
} from "../../../../lib/internal/carry/log-in-use.ts";
import { pidNamespaceHere } from "../../../../lib/internal/process/pid-namespace.ts";
import {
	identityFromInspection,
	localProcessDeps,
	type ProcessIdentity,
	type ProcessProbe,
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

const SESSION = "01a19111-in-use";
const NOW = new Date("2026-12-08T14:00:00.000Z");
const ITS_PI: ProcessIdentity = {
	hostId: "desk",
	pid: 4242,
	startToken: "2026-12-08T13:00:00.000Z",
};

/** Asks of one realm's registry, as an arrival asks of each. */
const logInUse = (session: string, registry: string, asking?: AskingHere) =>
	logInUseAmong(session, [registry], undefined, asking)?.why;

/** Why its logs are left, asked of each registry as an arrival asks. */
const whyAmong = (...asking: Parameters<typeof logInUseAmong>) =>
	logInUseAmong(...asking)?.why;

/** What the rosters here keep, where every one was read: `kept`, or nothing. */
const rostersKeep = (...kept: string[]) => ({
	holds: new Map(kept.map((session) => [session, "work-background"])),
	unread: [] as string[],
});

/** How it ends where it couldn't be told. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/** A registry holding `written` as the session's record, or none. */
function registryWith(written?: string): string {
	const registry = folder(made, "registry");
	if (written !== undefined) {
		writeFileSync(join(registry, `${SESSION}.json`), written);
	}
	return registry;
}

/** The session's record as its pi opened it, naming `process`. */
function opened(process?: ProcessIdentity) {
	return openRecord({
		sessionId: SESSION,
		instanceId: "inst-1",
		cwd: "/work",
		...(process === undefined ? {} : { process }),
		now: NOW,
	});
}

/** How Linux names a pid namespace, and another. */
const A_SPACE = "pid:[4026531836]";
const ANOTHER_SPACE = "pid:[4026532901]";

/**
 * Asks with nothing parked or hosted and every roster read, the machine
 * answering `found` of any process, from the pid namespace `here`, or
 * where there are none, as on a Mac, in the boot `boot`.
 */
function asked(
	registry: string,
	found: ProcessProbe = "gone",
	here?: string,
	boot?: string,
) {
	const probed: ProcessIdentity[] = [];
	const why = logInUse(SESSION, registry, {
		probe: (process) => {
			probed.push(process);
			return found;
		},
		parked: () => false,
		rosters: () => rostersKeep(),
		space: () => here,
		keepsSpaces: here !== undefined,
		boot: () => boot,
		host: () => ITS_PI.hostId,
	});
	return { why, probed };
}

/**
 * Whether this machine keeps pid namespaces and won't show this
 * process its own: what is asked from can't then be read, and every
 * answer is that it can't tell.
 */
const HIDES_ITS_PID_SPACE =
	process.platform === "linux" && !existsSync("/proc/self/ns/pid");

describe("whether the logs a session left here may be renamed", () => {
	it("says nothing where no pi here ever loaded it", () => {
		expect(asked(registryWith())).toEqual({ why: undefined, probed: [] });
	});

	it("says nothing where the process its record names is gone", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "gone")).toEqual({
			why: undefined,
			probed: [ITS_PI],
		});
	});

	it("says a pi here runs it where the process its record names still runs", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "matching").why).toBe(RUNS_HERE);
	});

	// A probe that timed out, or a record another host's name is on,
	// says nothing of whether its pi is gone.
	it("says it can't tell where this machine can't say whether that process runs", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "unknown").why).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
	});

	// A pi that swapped to another session runs on under the same
	// process, writing another log, so that process is never asked after.
	it("says nothing where its own pi recorded that it swapped away, whatever process it names", () => {
		const registry = registryWith(
			JSON.stringify(closeRecord(opened(ITS_PI), "swapped", NOW)),
		);

		expect(asked(registry, "matching")).toEqual({ why: undefined, probed: [] });
	});

	// Its own pi wrote that it ended, and wrote so before it stopped: a
	// pi told to end has moments left in which it may still add to its log.
	it.each(["quit", "signalled", "parked"] as const)(
		"believes its own pi that it ended, as %s, unless the process it names still runs",
		(reason) => {
			const registry = registryWith(
				JSON.stringify(closeRecord(opened(ITS_PI), reason, NOW)),
			);

			expect(asked(registry, "matching")).toEqual({
				why: "its own pi recorded that it ended and the process its record names still runs, so it may still be writing its log",
				probed: [ITS_PI],
			});
			expect(asked(registry, "gone", A_SPACE).why).toBeUndefined();
			expect(
				asked(registry, "unknown").why,
				"where this machine's probe of it failed",
			).toBe(
				"its own pi recorded that it ended and this machine couldn't say whether the process its record names still runs, so it may still be writing its log",
			);
			expect(
				asked(
					registryWith(JSON.stringify(closeRecord(opened(), reason, NOW))),
					"matching",
				),
				"and where its record names no process",
			).toEqual({ why: undefined, probed: [] });
		},
	);

	// A reader stamps these where it finds the process gone, and has
	// stamped them on sessions that ran; the session's own pi puts its
	// record right only on its next heartbeat.
	it.each(["died", "vanished"] as const)(
		"asks after the process where a reader recorded that it %s",
		(reason) => {
			const registry = registryWith(
				JSON.stringify(closeRecord(opened(ITS_PI), reason, NOW)),
			);

			expect(asked(registry, "matching")).toEqual({
				why: RUNS_HERE,
				probed: [ITS_PI],
			});
			expect(asked(registry, "gone").why).toBeUndefined();
			expect(asked(registry, "unknown").why).toBe(
				`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
			);
		},
	);

	// A reader closes only a record that names a process, so one closed
	// as died that names none was written by something else.
	it("says it can't tell where a reader recorded that it died and its record names no process", () => {
		const registry = registryWith(
			JSON.stringify(closeRecord(opened(), "died", NOW)),
		);

		expect(asked(registry).why).toBe(
			`its record here names no process, ${UNTOLD}`,
		);
	});

	// Nothing says who closed it, so it isn't taken as its own pi's word.
	it("asks after the process where its record is closed and says no reason", () => {
		const registry = registryWith(
			JSON.stringify({ ...opened(ITS_PI), closedAt: NOW.toISOString() }),
		);

		expect(asked(registry, "matching")).toEqual({
			why: RUNS_HERE,
			probed: [ITS_PI],
		});
		expect(asked(registry, "gone").why).toBeUndefined();
	});

	// A pid names a process only among those counted with it: a room's
	// pi is pid 2 in a namespace of its own, and to one asking from the
	// machine's own that pid is another process, which reads as gone.
	it("believes a process gone only where its record counted it in the pid namespace asked from", () => {
		const counted = { ...ITS_PI, pidSpace: A_SPACE };
		const registry = registryWith(JSON.stringify(opened(counted)));
		const elsewhere = `the process its record names was counted in another pid namespace than the one asked from, ${UNTOLD}`;

		expect(asked(registry, "gone", A_SPACE).why).toBeUndefined();
		expect(asked(registry, "gone", ANOTHER_SPACE).why).toBe(elsewhere);
		expect(
			asked(registry, "gone").why,
			"asked from where no namespace is read",
		).toBe(elsewhere);
		expect(asked(registry, "matching", ANOTHER_SPACE).why).toBe(RUNS_HERE);
		expect(
			asked(registry, "unknown", ANOTHER_SPACE).why,
			"one that can't be asked after is said as that",
		).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
		expect(
			asked(registryWith(), "gone", ANOTHER_SPACE).why,
			"one with no record here was loaded by no pi",
		).toBeUndefined();
	});

	// An older harness wrote no namespace beside the pid.
	it("says it can't tell where a record that says no pid namespace reads as gone on a machine that keeps them", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));

		expect(asked(registry, "gone", A_SPACE).why).toBe(
			`its record here doesn't say which pid namespace its process was counted in, ${UNTOLD}`,
		);
		expect(asked(registry, "matching", A_SPACE).why).toBe(RUNS_HERE);
		expect(
			asked(registry, "gone").why,
			"where there are none, as on a Mac, its pid names it",
		).toBeUndefined();
	});

	// A boot's end takes every process with it, in whichever namespace
	// it was counted, and every namespace on a machine reads the same boot.
	it("believes a process of another boot gone, whatever pid namespace counted it", () => {
		const before = { ...ITS_PI, bootToken: "boot-a" };
		const registry = registryWith(JSON.stringify(opened(before)));
		const counted = registryWith(
			JSON.stringify(opened({ ...before, pidSpace: ANOTHER_SPACE })),
		);

		expect(asked(registry, "gone", A_SPACE, "boot-b").why).toBeUndefined();
		expect(asked(counted, "gone", A_SPACE, "boot-b").why).toBeUndefined();
		expect(
			asked(registry, "gone", A_SPACE, "boot-a").why,
			"of this boot, its namespace is asked",
		).toBe(
			`its record here doesn't say which pid namespace its process was counted in, ${UNTOLD}`,
		);
		expect(
			asked(registry, "gone", A_SPACE).why,
			"where this boot can't be read, too",
		).toBe(
			`its record here doesn't say which pid namespace its process was counted in, ${UNTOLD}`,
		);
	});

	// Unread on a machine that keeps them, the asker may be in any.
	it("says it can't tell where this machine keeps pid namespaces and the one asked from can't be read", () => {
		const why = `the pid namespace asked from couldn't be read, ${UNTOLD}`;
		const unreadHere = {
			probe: () => "gone" as const,
			parked: () => false,
			rosters: () => rostersKeep(),
			space: () => undefined,
			keepsSpaces: true,
			boot: () => undefined,
		};

		expect(
			logInUse(
				SESSION,
				registryWith(JSON.stringify(opened(ITS_PI))),
				unreadHere,
			),
		).toBe(why);
		expect(
			logInUse(
				SESSION,
				registryWith(JSON.stringify(opened({ ...ITS_PI, pidSpace: A_SPACE }))),
				unreadHere,
			),
		).toBe(why);
	});

	it("says it can't tell where its open record names no process", () => {
		const registry = registryWith(JSON.stringify(opened()));

		expect(asked(registry).why).toBe(
			`its record here names no process, ${UNTOLD}`,
		);
	});

	it.each([
		["is no JSON", "{ half a rec"],
		["is no record", JSON.stringify({ sessionId: SESSION })],
	])("says it can't tell where its record %s", (_, written) => {
		expect(asked(registryWith(written)).why).toBe(
			`its record here is none this harness reads, ${UNTOLD}`,
		);
	});

	it("says it can't tell, and why, where its record can't be read", () => {
		const registry = registryWith();
		mkdirSync(join(registry, `${SESSION}.json`));

		expect(asked(registry).why).toMatch(
			new RegExp(
				`^its record here couldn't be read \\(EISDIR: .+\\), ${UNTOLD}$`,
				"u",
			),
		);
	});

	// Its holder's command names the log by its path.
	it("says it is held parked here before anything else is asked", () => {
		const registry = registryWith(JSON.stringify(opened(ITS_PI)));
		const sessions: string[] = [];

		const why = logInUse(SESSION, registry, {
			probe: () => "gone",
			parked: (session) => {
				sessions.push(session);
				return true;
			},
		});

		expect(why).toBe(PARKED_HERE);
		expect(sessions).toEqual([SESSION]);
	});

	// A host takes up each conversation on its roster by its log's path,
	// while it runs and when it next starts.
	it("says a host here keeps it, whatever its record says, before any process is asked after", () => {
		const registry = registryWith(
			JSON.stringify(closeRecord(opened(ITS_PI), "quit", NOW)),
		);
		const sessions: string[] = [];

		const why = logInUse(SESSION, registry, {
			probe: () => "gone",
			parked: (session) => {
				sessions.push(session);
				return false;
			},
			rosters: () => rostersKeep("01b2-another", SESSION),
		});

		expect(why).toBe(HOSTED_HERE);
		expect(sessions).toEqual([SESSION]);
	});

	// A roster that is there and can't be read may be the one keeping it.
	it("says it can't tell where a host's roster here couldn't be read, whatever its record says", () => {
		const unreadable = {
			probe: () => "gone" as const,
			parked: () => false,
			rosters: () => ({
				...rostersKeep(),
				unread: ["work-background.json", "home-attended.json"],
			}),
		};
		const why =
			"a host's roster here couldn't be read (work-background.json, home-attended.json), so whether a host keeps this session isn't known";

		expect(logInUse(SESSION, registryWith(), unreadable)).toBe(why);
		expect(
			logInUse(
				SESSION,
				registryWith(JSON.stringify(closeRecord(opened(), "quit", NOW))),
				unreadable,
			),
		).toBe(why);
		expect(
			logInUse(SESSION, registryWith(), {
				...unreadable,
				rosters: () => ({ ...unreadable.rosters(), ...rostersKeep(SESSION) }),
			}),
			"one a roster that was read keeps is said as kept",
		).toBe(HOSTED_HERE);
	});

	it("reads this machine's own park marker where it isn't told how", () => {
		writeParked({
			session: SESSION,
			sessionFile: "/store/its.jsonl",
			cwd: "/work",
			addresses: [],
			parkedAt: NOW.toISOString(),
			pid: 4242,
			wake: "/state/wake",
		});

		expect(logInUse(SESSION, registryWith())).toBe(PARKED_HERE);
	});

	it("reads this machine's own host rosters where it isn't told how", () => {
		const hosted = "01a1be5c-fff0-70a1-9301-f505d5634bf6";
		mkdirSync(rosterDir(), { recursive: true });
		writeFileSync(
			rosterPath("work-background"),
			JSON.stringify({
				v: 1,
				key: "work-background",
				sessions: [
					{
						sessionId: hosted,
						file: `/store/${hosted}.jsonl`,
						cwd: "/work",
						attended: false,
						since: NOW.toISOString(),
					},
				],
			}),
		);

		expect(logInUse(hosted, registryWith())).toBe(HOSTED_HERE);
		expect(logInUse(SESSION, registryWith())).toBeUndefined();
	});

	it("reads which of this machine's own host rosters can't be read where it isn't told how", () => {
		mkdirSync(rosterDir(), { recursive: true });
		writeFileSync(rosterPath("work-background"), "{ half a ros");

		expect(logInUse(SESSION, registryWith())).toBe(
			"a host's roster here couldn't be read (work-background.json), so whether a host keeps this session isn't known",
		);
	});

	it.skipIf(HIDES_ITS_PID_SPACE)(
		"reads this process's own pid namespace where it isn't told",
		() => {
			const here = pidNamespaceHere();
			const elsewhere = { ...ITS_PI, pidSpace: "pid:[1]" };
			const counted =
				here === undefined ? ITS_PI : { ...ITS_PI, pidSpace: here };
			const gone = {
				probe: () => "gone" as const,
				parked: () => false,
				rosters: () => rostersKeep(),
			};

			expect(
				logInUse(
					SESSION,
					registryWith(JSON.stringify(opened(elsewhere))),
					gone,
				),
			).toBe(
				`the process its record names was counted in another pid namespace than the one asked from, ${UNTOLD}`,
			);
			expect(
				logInUse(SESSION, registryWith(JSON.stringify(opened(counted))), gone),
				"one counted where this process is",
			).toBeUndefined();
		},
	);

	// Held to the machine's own word of a process that ran and then didn't.
	it.skipIf(HIDES_ITS_PID_SPACE)(
		"says a pi here runs it while a process this machine started runs, and nothing once it is gone",
		async () => {
			const its = spawn("sleep", ["600"], { stdio: "ignore" });
			const gone = once(its, "exit");
			try {
				if (its.pid === undefined) throw new Error("no process was started");
				const named = identityFromInspection(
					hostname(),
					its.pid,
					localProcessDeps().inspect(its.pid),
				);
				if (named === undefined) throw new Error("its start couldn't be read");
				const space = pidNamespaceHere();
				const registry = registryWith(
					JSON.stringify(
						opened({
							...named,
							...(space === undefined ? {} : { pidSpace: space }),
						}),
					),
				);

				const running = logInUse(SESSION, registry);
				its.kill("SIGKILL");
				await gone;

				expect(running).toBe(RUNS_HERE);
				expect(logInUse(SESSION, registry)).toBeUndefined();
			} finally {
				// Whatever failed above, nothing is left running.
				its.kill("SIGKILL");
			}
		},
	);

	// pi's store is the machine's, and each realm keeps its own records.
	it("asks every realm's registry, and says the first why any of them gives", () => {
		const none = registryWith();
		const runs = registryWith(JSON.stringify(opened(ITS_PI)));
		const quiet = {
			probe: () => "matching" as const,
			parked: () => false,
			rosters: () => rostersKeep(),
		};

		expect(whyAmong(SESSION, [none, runs], undefined, quiet)).toBe(RUNS_HERE);
		expect(whyAmong(SESSION, [none, none], undefined, quiet)).toBeUndefined();
		expect(whyAmong(SESSION, [], undefined, quiet)).toBeUndefined();
	});

	// Parks and rosters are the machine's, not a realm's.
	it("asks once whether it is parked or hosted here, however many realms keep records, or none", () => {
		const none = registryWith();
		const asks: string[] = [];
		const counting = {
			probe: () => "gone" as const,
			parked: () => {
				asks.push("parked");
				return false;
			},
			rosters: () => {
				asks.push("rosters");
				return rostersKeep();
			},
		};

		expect(
			whyAmong(SESSION, [none, none, none], undefined, counting),
		).toBeUndefined();
		expect(asks).toEqual(["parked", "rosters"]);
		expect(
			whyAmong(SESSION, [], undefined, {
				...counting,
				parked: () => true,
			}),
			"with no registry to ask",
		).toBe(PARKED_HERE);
		expect(
			whyAmong(SESSION, [], undefined, {
				...counting,
				rosters: () => rostersKeep(SESSION),
			}),
		).toBe(HOSTED_HERE);
		expect(
			whyAmong(SESSION, [], undefined, {
				...counting,
				rosters: () => ({
					...rostersKeep(),
					unread: ["work-background.json"],
				}),
			}),
		).toBe(
			"a host's roster here couldn't be read (work-background.json), so whether a host keeps this session isn't known",
		);
	});

	it("says it can't tell, and why, where the realms here couldn't all be named", () => {
		expect(whyAmong(SESSION, [registryWith()], "/state/realms is a link")).toBe(
			`the realms this machine keeps records for couldn't all be named (/state/realms is a link), ${UNTOLD}`,
		);
	});

	// A record may be another machine's, or this one's under the name it
	// had before: its boot is no evidence either way.
	it("says which machine its record names where that isn't this one's name now, whatever boot it names", () => {
		const registry = registryWith(
			JSON.stringify(
				opened({
					...ITS_PI,
					hostId: "no machine\nby this name",
					bootToken: "a-boot-that-has-since-ended",
				}),
			),
		);

		expect(logInUse(SESSION, registry)).toBe(
			`its record here names a process on no machine by this name and this machine is ${hostname()}, so that process can't be asked after here and whether a pi here runs this session isn't known`,
		);
		expect(
			asked(
				registryWith(
					JSON.stringify(opened({ ...ITS_PI, bootToken: "boot-a" })),
				),
				"unknown",
				A_SPACE,
				"boot-b",
			).why,
			"one this machine's name is on, of another boot, that couldn't be asked after",
		).toBe(
			`this machine couldn't say whether the process its record names still runs, ${UNTOLD}`,
		);
	});

	// The one way a record an older harness wrote, which says no pid
	// namespace, is let go on a machine that keeps them.
	it.skipIf(HIDES_ITS_PID_SPACE)(
		"reads this machine's own boot where it isn't told, believing a process of another gone",
		() => {
			const before = {
				...ITS_PI,
				hostId: hostname(),
				bootToken: "a-boot-that-has-since-ended",
				pidSpace: "pid:[1]",
			};
			const registry = registryWith(JSON.stringify(opened(before)));
			const quiet = {
				probe: () => "gone" as const,
				parked: () => false,
				rosters: () => rostersKeep(),
			};
			const elsewhere = `the process its record names was counted in another pid namespace than the one asked from, ${UNTOLD}`;

			// A machine that can't name its boot believes none of another.
			expect(logInUse(SESSION, registry, quiet)).toBe(
				currentBootToken() === undefined ? elsewhere : undefined,
			);
			expect(
				logInUse(SESSION, registry, { ...quiet, boot: () => undefined }),
				"where the boot can't be read",
			).toBe(elsewhere);
		},
	);

	// A marker that is there and can't be looked at may be a park, and
	// its holder starts the session again by its log's path.
	it.skipIf(process.getuid?.() === 0)(
		"says it can't tell where this machine's park markers can't be looked at",
		() => {
			const parked = join(parkedPath(SESSION), "..");
			mkdirSync(parked, { recursive: true });
			chmodSync(parked, 0o000);

			try {
				expect(logInUse(SESSION, registryWith())).toMatch(
					/^whether it is held parked here couldn't be looked at \(.*EACCES.*\), so whether a holder starts it again by its log's path isn't known$/,
				);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(parked, 0o700);
			}
		},
	);

	it("says what the asker says of a park that couldn't be looked at", () => {
		expect(
			logInUse(SESSION, registryWith(), {
				parked: () => "the disk said no",
				rosters: () => rostersKeep(SESSION),
			}),
		).toBe(
			"whether it is held parked here couldn't be looked at (the disk said no), so whether a holder starts it again by its log's path isn't known",
		);
	});

	// Asked apart, a roster replaced between two readings could keep a
	// conversation to neither.
	it("reads the rosters once for what they keep and which couldn't be read", () => {
		let readings = 0;
		const rosters = () => {
			readings += 1;
			return readings === 1
				? rostersKeep()
				: { ...rostersKeep(), unread: ["work-background.json"] };
		};

		expect(
			logInUse(SESSION, registryWith(), { parked: () => false, rosters }),
		).toBeUndefined();
		expect(readings, "how often the rosters were read").toBe(1);
	});
});

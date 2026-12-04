import { describe, expect, it } from "vitest";
import {
	type ManagerLook,
	managerReach,
	reaching,
} from "../../../../lib/internal/process/user-manager.ts";

/** A cloud room: Linux, pi in a namespace of its own, a bus, an `env`. */
const ROOM: ManagerLook = {
	platform: "linux",
	apart: () => true,
	exists: (path) => path === "/run/user/1001/bus",
	find: (program) => `/run/current-system/sw/bin/${program}`,
};
const ENV = { XDG_RUNTIME_DIR: "/run/user/1001" };

describe("how a systemd client reaches the user manager", () => {
	it("goes round by the account's bus where pi is in a process namespace of its own", () => {
		expect(managerReach(ENV, ROOM)).toEqual({
			lead: [
				"/run/current-system/sw/bin/env",
				"-u",
				"XDG_RUNTIME_DIR",
				"DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1001/bus",
			],
			keep: ["--setenv=XDG_RUNTIME_DIR=/run/user/1001"],
		});
	});

	it("keeps the bus the environment already names", () => {
		const named = {
			...ENV,
			DBUS_SESSION_BUS_ADDRESS: "unix:path=/tmp/own/bus",
		};

		expect(managerReach(named, ROOM).lead.at(-1)).toBe(
			"DBUS_SESSION_BUS_ADDRESS=unix:path=/tmp/own/bus",
		);
	});

	it.each<[string, NodeJS.ProcessEnv, Partial<ManagerLook>]>([
		[
			"pi shares the machine's namespace, as on a desktop",
			ENV,
			{ apart: () => false },
		],
		["off Linux", ENV, { platform: "darwin" }],
		["with no runtime folder named", {}, {}],
		["where the runtime folder holds no bus", ENV, { exists: () => false }],
		[
			"where the system has no env root alone keeps",
			ENV,
			{ find: () => undefined },
		],
	])("runs the client as it is where %s", (_where, env, look) => {
		expect(managerReach(env, { ...ROOM, ...look })).toEqual({
			lead: [],
			keep: [],
		});
	});
});

describe("a client's words, started the way a reach says", () => {
	const words: [string, ...string[]] = [
		"systemctl",
		"--user",
		"stop",
		"x.scope",
	];

	it("are its own where it runs as it is", () => {
		expect(reaching({ lead: [], keep: [] }, words)).toEqual(words);
	});

	it("follow the reach's lead where it goes round", () => {
		expect(reaching(managerReach(ENV, ROOM), words)).toEqual([
			"/run/current-system/sw/bin/env",
			"-u",
			"XDG_RUNTIME_DIR",
			"DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1001/bus",
			...words,
		]);
	});
});

import { chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	cacheDir,
	configDir,
	dataDir,
	questsDir,
	sessionsDir,
	sharedQuestsRoot,
	standsThere,
	stateDir,
} from "../../../lib/internal/paths.ts";

interface XdgCase {
	name: string;
	fn: (slug: string) => string;
	envVar: string;
	defaultSegments: string[];
}

const CASES: XdgCase[] = [
	{
		name: "configDir",
		fn: configDir,
		envVar: "XDG_CONFIG_HOME",
		defaultSegments: [".config"],
	},
	{
		name: "dataDir",
		fn: dataDir,
		envVar: "XDG_DATA_HOME",
		defaultSegments: [".local", "share"],
	},
	{
		name: "stateDir",
		fn: stateDir,
		envVar: "XDG_STATE_HOME",
		defaultSegments: [".local", "state"],
	},
	{
		name: "cacheDir",
		fn: cacheDir,
		envVar: "XDG_CACHE_HOME",
		defaultSegments: [".cache"],
	},
];

for (const { name, fn, envVar, defaultSegments } of CASES) {
	describe(name, () => {
		let original: string | undefined;

		beforeEach(() => {
			original = process.env[envVar];
		});

		afterEach(() => {
			if (original === undefined) delete process.env[envVar];
			else process.env[envVar] = original;
		});

		it(`scopes the slug under pi/agentic-harness.pi/ when ${envVar} is set`, () => {
			// Two pi packages on the same machine must not
			// share these directories. The
			// agentic-harness.pi segment is the boundary
			// that keeps them apart.
			process.env[envVar] = "/var/xdg-test";
			expect(fn("quest-workflow")).toBe(
				"/var/xdg-test/pi/agentic-harness.pi/quest-workflow",
			);
		});

		it(`falls back to the spec default when ${envVar} is unset`, () => {
			delete process.env[envVar];
			expect(fn("quest-workflow")).toBe(
				join(
					homedir(),
					...defaultSegments,
					"pi",
					"agentic-harness.pi",
					"quest-workflow",
				),
			);
		});

		it(`treats ${envVar}="" the same as unset`, () => {
			// An empty value must not yield a cwd-relative
			// path. Per the XDG spec, empty == unset.
			process.env[envVar] = "";
			expect(fn("quest-workflow")).toBe(
				join(
					homedir(),
					...defaultSegments,
					"pi",
					"agentic-harness.pi",
					"quest-workflow",
				),
			);
		});

		it("isolates one consumer from its siblings", () => {
			process.env[envVar] = "/var/xdg-test";
			const a = fn("quest-workflow");
			const b = fn("people");
			expect(a).not.toBe(b);
			expect(a).toMatch(/\/quest-workflow$/);
			expect(b).toMatch(/\/people$/);
		});
	});
}

describe("XDG kinds do not collide", () => {
	// All four kinds for the same slug must land in
	// distinct directories. A consumer that writes a cache
	// file must not stomp on its data file just because
	// the user did not set their XDG vars.

	const kept = new Map<string, string | undefined>();

	beforeEach(() => {
		for (const { envVar } of CASES) {
			kept.set(envVar, process.env[envVar]);
			delete process.env[envVar];
		}
	});

	// Left unset, the tests after these would read the real home's
	// folders, and on a cloud room the node's real quest store.
	afterEach(() => {
		for (const [envVar, value] of kept) {
			if (value === undefined) delete process.env[envVar];
			else process.env[envVar] = value;
		}
	});

	it("produces distinct directories for the same slug across kinds", () => {
		const paths = new Set<string>();
		for (const { fn } of CASES) paths.add(fn("quest-workflow"));
		expect(paths.size).toBe(CASES.length);
	});
});

describe("questsDir", () => {
	let original: string | undefined;

	beforeEach(() => {
		original = process.env.PI_QUESTS_ROOT;
	});

	afterEach(() => {
		if (original === undefined) delete process.env.PI_QUESTS_ROOT;
		else process.env.PI_QUESTS_ROOT = original;
	});

	it("keeps quests in the data folder when no store is named", () => {
		delete process.env.PI_QUESTS_ROOT;
		expect(questsDir()).toBe(join(dataDir("quest-workflow"), "quests"));
	});

	it("keeps quests where PI_QUESTS_ROOT names, as a room's shared store", () => {
		// A cloud room's node and its sessions run as two accounts, so the
		// room names one folder both reach rather than either's home.
		process.env.PI_QUESTS_ROOT = "/world/node/share/quests";
		expect(questsDir()).toBe("/world/node/share/quests");
	});

	// 9R6RA6, 2 December: a room whose image names no store still finds
	// the quests a spawn shared to it, where its node keeps them.
	it("finds a room's node store where its image names none", () => {
		delete process.env.PI_QUESTS_ROOT;
		const sandbox = process.env.XDG_DATA_HOME;
		process.env.XDG_DATA_HOME = join(homedir(), ".local", "share");
		const room =
			"/world/node/share/pi/agentic-harness.pi/quest-workflow/quests";
		const asked: string[] = [];
		const onRoom = (path: string) => {
			asked.push(path);
			return path === room;
		};
		expect(sharedQuestsRoot(onRoom)).toBe(room);
		expect(asked).toEqual([room]);
		expect(
			sharedQuestsRoot(() => false),
			"off a room",
		).toBeUndefined();
		process.env.PI_QUESTS_ROOT = "/named/quests";
		expect(sharedQuestsRoot(onRoom), "a named store first").toBe(
			"/named/quests",
		);
		delete process.env.PI_QUESTS_ROOT;
		process.env.XDG_DATA_HOME = "/a/test/of/its/own";
		expect(
			sharedQuestsRoot(onRoom),
			"a data folder of its own keeps its quests apart",
		).toBeUndefined();
		if (sandbox === undefined) delete process.env.XDG_DATA_HOME;
		else process.env.XDG_DATA_HOME = sandbox;
	});

	// 1OGSE7's round 000006 on #2657: root, another realm and an
	// unreadable store each read differently from a room's own session.
	it("leaves a room's store to its own sessions, and fails loudly where it can't be read", () => {
		delete process.env.PI_QUESTS_ROOT;
		const was = {
			data: process.env.XDG_DATA_HOME,
			realm: process.env.MYCELIUM_REALM,
			home: process.env.PI_HOME_REALM,
		};
		process.env.XDG_DATA_HOME = join(homedir(), ".local", "share");
		delete process.env.MYCELIUM_REALM;
		const room =
			"/world/node/share/pi/agentic-harness.pi/quest-workflow/quests";
		const onRoom = (path: string) => path === room;
		try {
			expect(sharedQuestsRoot(onRoom, 1001), "the room's worker").toBe(room);
			expect(sharedQuestsRoot(onRoom, 0), "root").toBeUndefined();
			process.env.MYCELIUM_REALM = "test-other";
			process.env.PI_HOME_REALM = "work";
			expect(sharedQuestsRoot(onRoom, 1001), "another realm").toBeUndefined();
			delete process.env.MYCELIUM_REALM;
			const refused = mkdtempSync(join(tmpdir(), "refused-"));
			const within = join(refused, "store");
			mkdirSync(within);
			chmodSync(refused, 0o000);
			try {
				const canRead = process.getuid?.() === 0;
				if (!canRead) {
					expect(
						standsThere(within),
						"a store that can't be read still stands",
					).toBe(true);
				}
				expect(standsThere(join(tmpdir(), "no-such-store-here"))).toBe(false);
			} finally {
				chmodSync(refused, 0o700);
				rmSync(refused, { recursive: true, force: true });
			}
		} finally {
			for (const [name, value] of [
				["XDG_DATA_HOME", was.data],
				["MYCELIUM_REALM", was.realm],
				["PI_HOME_REALM", was.home],
			] as const) {
				if (value === undefined) delete process.env[name];
				else process.env[name] = value;
			}
		}
	});
});

describe("sessionsDir", () => {
	it("resolves the pi session store under the home dir", () => {
		expect(sessionsDir("/home/u")).toBe(
			join("/home/u", ".pi", "agent", "sessions"),
		);
	});
});

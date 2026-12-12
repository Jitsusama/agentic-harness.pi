/**
 * When the node's word, as it was asked for, may free a tree: only said
 * by the reader the system's own profile holds, at sockets nothing but
 * a node serves, every node answering whole. Anything less keeps as
 * before.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeSigns } from "../../../extensions/work-integration/node-stands.ts";
import {
	freesNothingFor,
	namesIn,
} from "../../../extensions/work-integration/node-word-frees.ts";
import type { ExecResult } from "../../../lib/core/exec/index.ts";
import type { SocketDisk } from "../../../lib/internal/fence/fence-worker-socket.ts";

/** The reader the system's own profile holds, in these cases. */
const SEALED = "/nix/store/abc-a-node-1.0/bin/mycelium";

/** The folder a machine lays worker sockets in, in these cases. */
const LAID = "/run/a-node";

/** A node's own socket, in the account's runtime folder. */
const OWN = "/runtime/a-node/home.sock";

/** A disk where every path is itself, a socket, in a folder kept well. */
const sound: SocketDisk = {
	real: (path) => path,
	present: () => true,
	isSocket: () => true,
	keptByItsOwner: () => true,
};

/** What a word was asked by, sound unless `other` says otherwise. */
function asked(other: Partial<Parameters<typeof freesNothingFor>[0]> = {}) {
	return {
		reader: SEALED,
		sockets: [`${LAID}/home-worker.sock`],
		folder: LAID,
		disk: sound,
		listed: () => ["home-worker.sock"],
		platform: "linux" as const,
		...other,
	};
}

/** A word asked at the node's own socket, on a machine that lays none. */
function askedAtOwn(
	other: Partial<Parameters<typeof freesNothingFor>[0]> = {},
) {
	return asked({ sockets: [OWN], own: [OWN], listed: () => [], ...other });
}

describe("whether a node's word may free a tree, on a machine that lays worker sockets", () => {
	it("may, said by the system's reader at every worker socket laid", () => {
		expect(freesNothingFor(asked())).toBeUndefined();
	});

	it("may not where the system's own reader wasn't the one run", () => {
		expect(freesNothingFor(asked({ reader: undefined }))).toBe(
			"the node's reader wasn't the one the system's own profile holds",
		);
	});

	it("may not while a worker socket the folder lists wasn't asked", () => {
		expect(
			freesNothingFor(
				asked({ listed: () => ["home-worker.sock", "work-worker.sock"] }),
			),
		).toBe(`the node serving ${LAID}/work-worker.sock wasn't asked`);
	});

	it("may not where a socket outside the laid folder was asked too", () => {
		expect(
			freesNothingFor(
				asked({
					sockets: [`${LAID}/home-worker.sock`, OWN],
					own: [OWN],
				}),
			),
		).toBe(`${OWN} was asked, and it is no worker socket the machine laid`);
	});

	it("may not where a name in the laid folder that is no worker socket was asked", () => {
		expect(
			freesNothingFor(
				asked({
					sockets: [`${LAID}/home-worker.sock`, `${LAID}/made-up.sock`],
					listed: () => ["home-worker.sock", "made-up.sock"],
				}),
			),
		).toBe(
			`${LAID}/made-up.sock was asked, and it is no worker socket the machine laid`,
		);
	});

	it("may not where the folder is a link or others may write it", () => {
		const why = `${LAID} isn't its owner's alone to write`;

		expect(
			freesNothingFor(
				asked({ disk: { ...sound, keptByItsOwner: () => false } }),
			),
		).toBe(why);
		expect(
			freesNothingFor(
				asked({
					disk: {
						...sound,
						real: (path) => (path === LAID ? "/tmp/elsewhere" : path),
					},
				}),
			),
		).toBe(why);
	});

	it("may not where what was asked isn't a socket, or is a link to one", () => {
		const socket = `${LAID}/home-worker.sock`;

		expect(
			freesNothingFor(asked({ disk: { ...sound, isSocket: () => false } })),
		).toBe(`${socket} isn't a socket`);
		expect(
			freesNothingFor(
				asked({
					disk: {
						...sound,
						real: (path) => (path === socket ? "/tmp/another.sock" : path),
					},
				}),
			),
		).toBe(`${socket} isn't a socket`);
	});

	it("may not where the folder can't be listed", () => {
		expect(freesNothingFor(asked({ listed: () => undefined }))).toBe(
			`${LAID} couldn't be listed, so which worker sockets the machine lays isn't known`,
		);
	});
});

describe("whether a node's word may free a tree, on a machine that lays no worker socket", () => {
	it("may at this session's realm's node's own socket, on Linux", () => {
		expect(freesNothingFor(askedAtOwn())).toBeUndefined();
	});

	it("may at that socket and home's together", () => {
		const home = "/runtime/a-node/the-home.sock";

		expect(
			freesNothingFor(askedAtOwn({ sockets: [OWN, home], own: [OWN, home] })),
		).toBeUndefined();
	});

	// A machine in two realms runs a node for each, in the one folder,
	// and the sweep asks both: held to its own realm's and home's alone,
	// the word was never sound there and no tree was ever told spent.
	it("may at every socket in its own socket's folder, as a machine in two realms asks", () => {
		const second = "/runtime/a-node/personal.sock";

		expect(
			freesNothingFor(askedAtOwn({ sockets: [OWN, second] })),
		).toBeUndefined();
		expect(
			freesNothingFor(askedAtOwn({ sockets: [second, OWN] })),
		).toBeUndefined();
	});

	// The sweep leaves out a realm whose socket isn't on disk, so this
	// session's own node may not be among those asked. The other frees
	// only what it watched leave, as it does when both are asked.
	it("may at a second realm's socket alone, this session's realm's node not standing", () => {
		expect(
			freesNothingFor(
				askedAtOwn({ sockets: ["/runtime/a-node/personal.sock"] }),
			),
		).toBeUndefined();
	});

	it("may not where a socket in another folder was asked, though it has the name", () => {
		const elsewhere = "/runtime/another/home.sock";
		const under = "/runtime/a-node/under/personal.sock";
		const why = (socket: string) =>
			`${socket} was asked, and it lies outside /runtime/a-node, where this session's realm's node's socket and home's lie`;

		expect(freesNothingFor(askedAtOwn({ sockets: [OWN, elsewhere] }))).toBe(
			why(elsewhere),
		);
		expect(freesNothingFor(askedAtOwn({ sockets: [OWN, under] }))).toBe(
			why(under),
		);
	});

	it("may at a socket in home's folder where that is another, and not at one in neither", () => {
		const home = "/runtime/the-home/the-home.sock";
		const besideHome = "/runtime/the-home/personal.sock";
		const neither = "/runtime/a-third/personal.sock";

		expect(
			freesNothingFor(
				askedAtOwn({ sockets: [OWN, besideHome], own: [OWN, home] }),
			),
		).toBeUndefined();
		expect(
			freesNothingFor(
				askedAtOwn({ sockets: [OWN, besideHome, neither], own: [OWN, home] }),
			),
		).toBe(
			`${neither} was asked, and it lies outside /runtime/a-node and /runtime/the-home, where this session's realm's node's socket and home's lie`,
		);
	});

	it("may not where no socket of its own is named, so there is no folder to lie in", () => {
		const why = `${OWN} was asked, and this session names no node's socket of its own for it to lie beside`;

		expect(freesNothingFor(askedAtOwn({ own: [] }))).toBe(why);
		expect(freesNothingFor(askedAtOwn({ own: undefined }))).toBe(why);
	});

	it("holds a second realm's socket to what its own is held to: a socket, no link", () => {
		const second = "/runtime/a-node/personal.sock";

		expect(
			freesNothingFor(
				askedAtOwn({
					sockets: [OWN, second],
					disk: { ...sound, isSocket: (path) => path !== second },
				}),
			),
		).toBe(`${second} isn't a socket`);
		expect(
			freesNothingFor(
				askedAtOwn({
					sockets: [OWN, second],
					disk: {
						...sound,
						real: (path) => (path === second ? OWN : path),
					},
				}),
			),
		).toBe(`${second} isn't a socket`);
	});

	it("may not at a second realm's socket on a system whose fence isn't known", () => {
		expect(
			freesNothingFor(
				askedAtOwn({
					sockets: [OWN, "/runtime/a-node/personal.sock"],
					platform: "darwin",
				}),
			),
		).toBe(
			"this machine lays no worker socket, and nothing shows its fence keeps a command from serving a socket in a node's place",
		);
	});

	it("may not where the socket's folder is a link or others may write it", () => {
		const why = "/runtime/a-node isn't its owner's alone to write";

		expect(
			freesNothingFor(
				askedAtOwn({ disk: { ...sound, keptByItsOwner: () => false } }),
			),
		).toBe(why);
		expect(
			freesNothingFor(
				askedAtOwn({
					disk: {
						...sound,
						real: (path) =>
							path === "/runtime/a-node" ? "/tmp/elsewhere" : path,
					},
				}),
			),
		).toBe(why);
	});

	it("may not where the socket is a link, or no socket", () => {
		expect(
			freesNothingFor(
				askedAtOwn({
					disk: {
						...sound,
						real: (path) => (path === OWN ? "/tmp/another.sock" : path),
					},
				}),
			),
		).toBe(`${OWN} isn't a socket`);
		expect(
			freesNothingFor(
				askedAtOwn({ disk: { ...sound, isSocket: () => false } }),
			),
		).toBe(`${OWN} isn't a socket`);
	});

	it("may not on a system whose fence isn't known to keep a command off the node's folder", () => {
		expect(freesNothingFor(askedAtOwn({ platform: "darwin" }))).toBe(
			"this machine lays no worker socket, and nothing shows its fence keeps a command from serving a socket in a node's place",
		);
	});
});

describe("the names a folder lists", () => {
	let root: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "laid-folder-"));
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	it("are what it holds", () => {
		mkdirSync(join(root, "laid"));
		writeFileSync(join(root, "laid", "home-worker.sock"), "");

		expect(namesIn(join(root, "laid"))).toEqual(["home-worker.sock"]);
	});

	it("are none where there is no such folder", () => {
		expect(namesIn(join(root, "never-laid"))).toEqual([]);
	});

	it("are unknown where it is there and can't be listed", () => {
		writeFileSync(join(root, "a-file"), "");

		expect(namesIn(join(root, "a-file"))).toBeUndefined();
	});
});

describe("the answers a sweep may count a claimed tree spent by", () => {
	/** A reader's whole answer of one record, its session ended as watched. */
	function whole(claim = "a-record.json"): ExecResult {
		return {
			code: 0,
			stdout: `${[
				{
					claim,
					tree: "/trees/done",
					is: "free",
					why: "every session ended",
					sessions: {
						finished: { is: "ended", by: ["own", "seen", "leaving"] },
					},
				},
				{ claims: 1 },
			]
				.map((line) => JSON.stringify(line))
				.join("\n")}\n`,
			stderr: "",
		};
	}

	/** An answer read far enough to keep by and no further. */
	const PARTLY: ExecResult = {
		code: 0,
		stdout: `${JSON.stringify({
			claim: "a-record.json",
			tree: "/trees/done",
			is: "free",
			sessions: { finished: { is: "ended", by: "own" } },
		})}\n${JSON.stringify({ claims: 1 })}\n`,
		stderr: "",
	};

	/** A reader that knows nothing of the ask. */
	const TOO_OLD: ExecResult = {
		code: 64,
		stdout: "",
		stderr: "unrecognised subcommand\n",
	};

	/**
	 * Ask a node a socket, each answering the system's reader as
	 * `results` say in turn and the search path's as `byPath` say.
	 */
	function asking(
		results: readonly ExecResult[],
		other: Partial<Parameters<typeof nodeSigns>[0]> = {},
		byPath: readonly ExecResult[] = results,
	) {
		const ran: string[] = [];
		const sockets = results.map((_, at) => `${LAID}/realm-${at}-worker.sock`);
		const signs = nodeSigns({
			exec: async (command: string, args: readonly string[]) => {
				ran.push(command);
				const at = sockets.indexOf(args[3] ?? "");
				const said = (command === SEALED ? results : byPath)[at];
				return said ?? { code: 1, stdout: "", stderr: "no answer" };
			},
			sockets: () => sockets,
			records: "/state/work/cut",
			reader: () => SEALED,
			own: () => [OWN],
			freesNothing: () => undefined,
			switchedOn: async () => true,
			workerFolder: LAID,
			...other,
		});
		return { ran, said: signs.nodeStands() };
	}

	it("passes each node's records on, read by the system's own reader", async () => {
		const { ran, said } = asking([whole()]);

		const answer = await said;

		expect(ran).toEqual([SEALED]);
		expect(answer.unfreed).toBeUndefined();
		expect(answer.answers?.map((one) => one.map((line) => line.is))).toEqual([
			["free"],
		]);
		expect(answer.answers?.[0]?.[0]?.sessions.get("finished")).toEqual({
			is: "ended",
			by: ["own", "seen", "leaving"],
		});
	});

	it("passes none on where this machine's config doesn't switch the word on to free", async () => {
		const { said } = asking([whole()], { switchedOn: async () => false });

		const answer = await said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			"work.nodeWordFrees isn't true in ~/.config/pi/agentic-harness.pi/config.json on this machine",
		);
		expect(answer.stands, "it still keeps by what was read").toEqual(
			new Map([["finished", "ended"]]),
		);
	});

	it("still passes the whole word on for putting work aside where the switch is off", async () => {
		const { said } = asking([whole()], { switchedOn: async () => false });

		const answer = await said;

		expect(answer.answers, "nothing goes outright by it").toBeUndefined();
		expect(answer.whole?.map((one) => one.map((line) => line.is))).toEqual([
			["free"],
		]);
	});

	it("passes the whole word on beside the answers where the switch is on", async () => {
		const { said } = asking([whole()]);

		const answer = await said;

		expect(answer.answers?.map((one) => one.map((line) => line.is))).toEqual([
			["free"],
		]);
		expect(answer.whole).toEqual(answer.answers);
	});

	// What three sweeps in a night showed: two realms' nodes in the one
	// folder, both asked, and the word held unsound. Here the rule that
	// judges is the real one, with only the disk said.
	it("passes the whole word of two realms' nodes on, judged by the rule itself", async () => {
		const second = "/runtime/a-node/personal.sock";
		const signs = nodeSigns({
			exec: async (_command: string, args: readonly string[]) =>
				whole(args[3] === second ? "second.json" : "a-record.json"),
			sockets: () => [OWN, second],
			records: "/state/work/cut",
			reader: () => SEALED,
			own: () => [OWN],
			freesNothing: (word) =>
				freesNothingFor({
					...word,
					disk: sound,
					listed: () => [],
					platform: "linux",
				}),
			switchedOn: async () => true,
			workerFolder: LAID,
		});

		const answer = await signs.nodeStands();

		expect(answer.unfreed).toBeUndefined();
		expect(answer.whole?.map((one) => one.map((line) => line.claim))).toEqual([
			["a-record.json"],
			["second.json"],
		]);
		expect(answer.answers).toEqual(answer.whole);
	});

	it("passes no whole word on where the word wasn't asked as one that may free", async () => {
		const { said } = asking([whole()], {
			freesNothing: () => "the reader isn't one the store holds",
			switchedOn: async () => false,
		});

		const answer = await said;

		expect(answer.whole).toBeUndefined();
		expect(answer.unfreed).toBe("the reader isn't one the store holds");
	});

	it("passes no whole word on where a node's answer isn't read record by record", async () => {
		const { said } = asking([whole(), PARTLY]);

		const answer = await said;

		expect(answer.whole).toBeUndefined();
	});

	describe("asked with no switch of the asker's own", () => {
		let place: string;

		/** A package config under `root`, as a config home, switched on. */
		function switchedOnUnder(root: string): void {
			const folder = join(root, "pi", "agentic-harness.pi");
			mkdirSync(folder, { recursive: true });
			writeFileSync(
				join(folder, "config.json"),
				JSON.stringify({
					version: 1,
					sections: { work: { nodeWordFrees: true } },
				}),
			);
		}

		beforeEach(() => {
			place = mkdtempSync(join(tmpdir(), "switch-home-"));
			mkdirSync(join(place, "home"));
			vi.stubEnv("HOME", join(place, "home"));
			vi.stubEnv("XDG_CONFIG_HOME", join(place, "elsewhere"));
		});

		afterEach(() => {
			vi.unstubAllEnvs();
			rmSync(place, { recursive: true, force: true });
		});

		it("passes none on where only a config home elsewhere switches the word on", async () => {
			switchedOnUnder(join(place, "elsewhere"));
			const { said } = asking([whole()], { switchedOn: undefined });

			const answer = await said;

			expect(answer.answers).toBeUndefined();
			expect(answer.unfreed).toBe(
				"work.nodeWordFrees isn't true in ~/.config/pi/agentic-harness.pi/config.json on this machine",
			);
		});

		it("passes them on where the home folder's own config switches it on", async () => {
			switchedOnUnder(join(place, "home", ".config"));
			const { said } = asking([whole()], { switchedOn: undefined });

			const answer = await said;

			expect(answer.unfreed).toBeUndefined();
			expect(answer.answers).toHaveLength(1);
		});
	});

	it("says what else stands in the way before it says the switch is off", async () => {
		let read = 0;
		const { said } = asking([whole()], {
			freesNothing: () => "the sockets weren't sound",
			switchedOn: async () => {
				read += 1;
				return false;
			},
		});

		expect((await said).unfreed).toBe("the sockets weren't sound");
		expect(read, "the config wasn't read").toBe(0);
	});

	it("passes on both of two nodes' records, neither dropped", async () => {
		const { said } = asking([whole("one.json"), whole("two.json")]);

		const answer = await said;

		expect(answer.answers?.map((one) => one.map((line) => line.claim))).toEqual(
			[["one.json"], ["two.json"]],
		);
	});

	it("passes none on where one of two nodes' answers isn't read record by record", async () => {
		const { said } = asking([whole(), PARTLY]);

		const answer = await said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			"a node's answer isn't read record by record here",
		);
		expect(answer.stands, "it still keeps by what was read").toEqual(
			new Map([["finished", "ended"]]),
		);
	});

	it("says how the word was asked for to what judges whether it may free", async () => {
		const { said } = asking([whole()], {
			freesNothing: ({ reader, sockets, own }) =>
				`asked by ${reader} at ${sockets.join(" and ")}, own ${own?.join(" and ")}`,
		});

		const answer = await said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			`asked by ${SEALED} at ${LAID}/realm-0-worker.sock, own ${OWN}`,
		);
		expect(answer.stands, "it still keeps by what was read").toEqual(
			new Map([["finished", "ended"]]),
		);
	});

	it("keeps by the search path's reader where the system's own reads less than every node, and frees nothing", async () => {
		const { ran, said } = asking([whole(), TOO_OLD], {}, [whole(), whole()]);

		const answer = await said;

		expect(ran).toEqual([SEALED, SEALED, "mycelium", "mycelium"]);
		expect(answer.stands).toEqual(new Map([["finished", "ended"]]));
		expect(answer.unread).toBeUndefined();
		expect(answer.answers).toBeUndefined();
		expect(
			answer.whole,
			"what the search path's reader read puts no work aside either",
		).toBeUndefined();
		expect(answer.unfreed).toBe(
			`the system's own reader wasn't read: the node's reader at ${LAID}/realm-1-worker.sock failed (exit 64): unrecognised subcommand`,
		);
	});

	it("names the realm of a node the system's own reader couldn't read, and passes on what the rest said", async () => {
		const { said } = asking([whole(), TOO_OLD], {}, [whole(), whole()]);

		const answer = await said;

		expect(answer.answers, "the word still frees nothing").toBeUndefined();
		expect(answer.blind?.nodes).toEqual([
			{
				realm: "realm-1",
				why: `the node's reader at ${LAID}/realm-1-worker.sock failed (exit 64): unrecognised subcommand`,
			},
		]);
		expect(
			answer.blind?.restSaid?.map((one) => one.map((line) => line.claim)),
		).toEqual([["a-record.json"]]);
		expect(answer.blind?.besides).toBeUndefined();
	});

	it("names a node asked at its own socket by that socket's whole name", async () => {
		const own = "/runtime/a-node/play-worker.sock";
		const answer = await nodeSigns({
			exec: async (_command: string, args: readonly string[]) =>
				args[3] === own ? TOO_OLD : whole(),
			sockets: () => [`${LAID}/work-worker.sock`, own],
			records: "/state/work/cut",
			reader: () => SEALED,
			own: () => [own],
			freesNothing: () => undefined,
			switchedOn: async () => true,
			workerFolder: LAID,
		}).nodeStands();

		expect(answer.blind?.nodes.map((one) => one.realm)).toEqual([
			"play-worker",
		]);
	});

	it("names every node and passes nothing on where the system's own reader read none", async () => {
		const answer = await asking([TOO_OLD, TOO_OLD], {}, [whole(), whole()])
			.said;

		expect(answer.blind?.nodes.map((one) => one.realm)).toEqual([
			"realm-0",
			"realm-1",
		]);
		expect(answer.blind?.restSaid).toBeUndefined();
		expect(answer.blind?.besides).toBeUndefined();
	});

	it("still keeps by what was read where what else stands in the way can't be told", async () => {
		const { said } = asking(
			[whole(), TOO_OLD],
			{
				switchedOn: async () => {
					throw new Error("the config can't be read");
				},
			},
			[whole(), whole()],
		);

		const answer = await said;

		expect(answer.stands).toEqual(new Map([["finished", "ended"]]));
		expect(answer.blind?.nodes.map((one) => one.realm)).toEqual(["realm-1"]);
		expect(answer.blind?.restSaid).toBeUndefined();
		expect(answer.blind?.besides).toBeUndefined();
	});

	it("says what else would have kept the word from freeing beside a node not read", async () => {
		const off = await asking([whole(), TOO_OLD], {
			switchedOn: async () => false,
		}).said;
		const unsound = await asking([whole(), TOO_OLD], {
			freesNothing: () => "the sockets weren't sound",
		}).said;
		const partly = await asking([PARTLY, TOO_OLD]).said;

		expect([off, unsound, partly].map((one) => one.blind?.restSaid)).toEqual([
			undefined,
			undefined,
			undefined,
		]);
		expect([off, unsound, partly].map((one) => one.blind?.besides)).toEqual([
			"work.nodeWordFrees isn't true in ~/.config/pi/agentic-harness.pi/config.json on this machine",
			"the sockets weren't sound",
			"a node's answer isn't read record by record here",
		]);
		expect(
			[off, unsound, partly].map((one) => one.blind?.nodes.length),
		).toEqual([1, 1, 1]);
	});

	it("names no node where the system's own reader read every one, or there is none", async () => {
		const failed = { code: 1, stdout: "", stderr: "no node answers\n" };

		const read = await asking([whole(), whole("two.json")]).said;
		const none = await asking([whole(), failed], { reader: () => undefined })
			.said;

		expect(read.blind).toBeUndefined();
		expect(none.blind).toBeUndefined();
		expect(none.unfreed, "which says why nothing is freed").toBeDefined();
	});

	it("runs the search path's reader where the system's profile holds none, and frees nothing", async () => {
		const { ran, said } = asking([whole()], {
			reader: () => undefined,
			freesNothing: freesNothingFor,
		});

		const answer = await said;

		expect(ran).toEqual(["mycelium"]);
		expect(answer.stands).toEqual(new Map([["finished", "ended"]]));
		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			"the node's reader wasn't the one the system's own profile holds",
		);
	});

	it("passes none on where neither reader reads one of two nodes, and says which", async () => {
		const failed = { code: 1, stdout: "", stderr: "no node answers\n" };
		const { said } = asking([whole(), failed]);

		const answer = await said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unread).toBe(
			`the node's reader at ${LAID}/realm-1-worker.sock failed (exit 1): no node answers`,
		);
		expect(answer.unfreed).toBe(
			`the system's own reader wasn't read: the node's reader at ${LAID}/realm-1-worker.sock failed (exit 1): no node answers`,
		);
	});

	it("passes none on where no node's socket stands", async () => {
		const answer = await asking([]).said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe("no node's socket stands on this machine");
	});
});

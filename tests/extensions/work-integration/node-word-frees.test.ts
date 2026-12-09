/**
 * When the node's word, as it was asked for, may free a tree: only said
 * by a reader the machine's store holds, at sockets the machine laid,
 * every node answering whole. Anything less keeps as before.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeSigns } from "../../../extensions/work-integration/node-stands.ts";
import {
	freesNothingFor,
	nodesReader,
} from "../../../extensions/work-integration/node-word-frees.ts";
import type { ExecResult } from "../../../lib/core/exec/index.ts";
import type { SocketDisk } from "../../../lib/internal/fence/fence-worker-socket.ts";

/** A reader the machine's store holds. */
const STORED = "/nix/store/abc-a-node-1.0/bin/mycelium";

/** The folder a machine lays worker sockets in, in these cases. */
const LAID = "/run/a-node";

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
		reader: STORED,
		sockets: [`${LAID}/home-worker.sock`],
		folder: LAID,
		disk: sound,
		listed: () => ["home-worker.sock"],
		...other,
	};
}

describe("whether a node's word may free a tree", () => {
	it("may, said by the store's reader at every worker socket the machine laid", () => {
		expect(freesNothingFor(asked())).toBeUndefined();
	});

	it("may not from a reader the store doesn't hold, or none found", () => {
		const why = "the node's reader isn't a program the machine's store holds";

		expect(freesNothingFor(asked({ reader: "/home/a/bin/mycelium" }))).toBe(
			why,
		);
		expect(freesNothingFor(asked({ reader: undefined }))).toBe(why);
	});

	it("may not while a worker socket the folder lists wasn't asked", () => {
		expect(
			freesNothingFor(
				asked({ listed: () => ["home-worker.sock", "work-worker.sock"] }),
			),
		).toBe(`the node serving ${LAID}/work-worker.sock wasn't asked`);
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

	it("may at the node's own socket on a machine that lays no worker socket", () => {
		expect(
			freesNothingFor(
				asked({ sockets: ["/runtime/a-node/home.sock"], listed: () => [] }),
			),
		).toBeUndefined();
	});
});

describe("the node's reader as this process finds it", () => {
	let root: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "node-reader-"));
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	it("is the first on the search path, its links followed", () => {
		const store = join(root, "store", "bin");
		const linked = join(root, "linked");
		mkdirSync(store, { recursive: true });
		mkdirSync(linked);
		writeFileSync(join(store, "mycelium"), "#!/bin/sh\n");
		chmodSync(join(store, "mycelium"), 0o755);
		symlinkSync(join(store, "mycelium"), join(linked, "mycelium"));

		const found = nodesReader({
			PATH: [join(root, "empty"), linked, store].join(":"),
		});

		expect(found?.endsWith(join("store", "bin", "mycelium"))).toBe(true);
	});

	it("is none where no folder searched holds one", () => {
		expect(nodesReader({ PATH: join(root, "empty") })).toBeUndefined();
		expect(nodesReader({})).toBeUndefined();
	});
});

describe("the answers a sweep may count a claimed tree spent by", () => {
	/** A reader's answer of one record, its session ended as watched. */
	const WHOLE: ExecResult = {
		code: 0,
		stdout: `${[
			{
				claim: "a-record.json",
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

	/** Ask one node, or two, each answering as `results` say in turn. */
	function asking(
		results: readonly ExecResult[],
		other: Partial<Parameters<typeof nodeSigns>[0]> = {},
	) {
		const ran: string[] = [];
		let next = 0;
		const signs = nodeSigns({
			exec: async (command: string) => {
				ran.push(command);
				const result = results[next];
				next += 1;
				return result ?? { code: 1, stdout: "", stderr: "no answer" };
			},
			sockets: () => results.map((_, at) => `${LAID}/realm-${at}-worker.sock`),
			records: "/state/work/cut",
			reader: () => STORED,
			freesNothing: () => undefined,
			...other,
		});
		return { ran, said: signs.nodeStands() };
	}

	it("passes each node's records on, run by the reader where it truly lies", async () => {
		const { ran, said } = asking([WHOLE]);

		const answer = await said;

		expect(ran).toEqual([STORED]);
		expect(answer.unfreed).toBeUndefined();
		expect(answer.answers?.map((one) => one.map((line) => line.is))).toEqual([
			["free"],
		]);
		expect(answer.answers?.[0]?.[0]?.sessions.get("finished")).toEqual({
			is: "ended",
			by: ["own", "seen", "leaving"],
		});
	});

	it("passes none on where the word wasn't asked for as one that frees must be", async () => {
		const { said } = asking([WHOLE], {
			freesNothing: ({ reader, sockets }) =>
				`asked by ${reader} at ${sockets.join(" and ")}`,
		});

		const answer = await said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			`asked by ${STORED} at ${LAID}/realm-0-worker.sock`,
		);
		expect(answer.stands, "it still keeps by what was read").toEqual(
			new Map([["finished", "ended"]]),
		);
	});

	it("passes none on where one of two nodes wasn't read, and says which", async () => {
		const { said } = asking([
			WHOLE,
			{ code: 1, stdout: "", stderr: "no node answers\n" },
		]);

		const answer = await said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			`the node's reader at ${LAID}/realm-1-worker.sock failed (exit 1): no node answers`,
		);
	});

	it("passes none on where an answer reads far enough to keep by and no further", async () => {
		const { said } = asking([
			{
				code: 0,
				stdout: `${JSON.stringify({
					claim: "a-record.json",
					tree: "/trees/done",
					is: "free",
					sessions: { finished: { is: "ended", by: "own" } },
				})}\n${JSON.stringify({ claims: 1 })}\n`,
				stderr: "",
			},
		]);

		const answer = await said;

		expect(answer.stands).toEqual(new Map([["finished", "ended"]]));
		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe(
			"a node's answer isn't read record by record here",
		);
	});

	it("passes none on where no node's socket stands", async () => {
		const answer = await asking([]).said;

		expect(answer.answers).toBeUndefined();
		expect(answer.unfreed).toBe("no node's socket stands on this machine");
	});
});

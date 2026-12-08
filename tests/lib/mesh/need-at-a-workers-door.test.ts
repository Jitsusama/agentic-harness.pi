/**
 * A need asked on a worker machine is routed at the door its node
 * serves its sessions, since the node's own socket is not theirs to
 * open there.
 *
 * Until this a need asked on such a machine went nowhere: its routing
 * asked the node's own socket, heard nothing, and kept no line, so the
 * measure of needs found and lost never saw one from there. The door
 * lists the realm's cells and hubs whole and only the ties its own
 * machine's messages make, so a line kept from one says so.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { needAt, needsFile } from "../../../lib/mesh/need-route.ts";
import { tiesAmong } from "../../../lib/mesh/node.ts";
import { AT, asked } from "./support/needs.ts";

let root: string;
let servers: Server[];

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-door-"));
	servers = [];
});

afterEach(async () => {
	await Promise.all(
		servers.map((server) => new Promise((done) => server.close(done))),
	);
	rmSync(root, { recursive: true, force: true });
});

/** A node's socket named `name`, listing `kinds` and refusing the rest. */
async function serving(
	name: string,
	kinds: Record<string, object[] | undefined>,
): Promise<string> {
	const socket = join(root, name);
	const server = createServer((client) => {
		client.setEncoding("utf8");
		let said = "";
		client.on("data", (chunk: string) => {
			said += chunk;
			for (let end = said.indexOf("\n"); end >= 0; end = said.indexOf("\n")) {
				const ask = JSON.parse(said.slice(0, end));
				said = said.slice(end + 1);
				const records = kinds[ask.kind];
				const reply =
					ask.ask === "hello"
						? { id: ask.id, hello: true }
						: records
							? { id: ask.id, records }
							: { id: ask.id, error: { code: "unknown-kind" } };
				client.write(`${JSON.stringify(reply)}\n`);
			}
		});
	});
	servers.push(server);
	await new Promise<void>((listening) => server.listen(socket, listening));
	return socket;
}

/** Two cells, the second carrying sessions, and the tie between them. */
const REALM = {
	cell: [
		{ key: "cell:AAAAAA", title: "A Web, Not a Funnel" },
		{ key: "cell:BBBBBB", title: "Carry a Session", repo: "mycelium" },
	],
	tie: [
		{
			key: "tie:AAAAAA~BBBBBB",
			strength: 2,
			heard: AT,
			hour: [1, 1],
			today: [1, 1],
		},
	],
	hub: [],
};

const everyone = { live: () => true, stopped: () => false };

describe("a need asked on a worker machine", () => {
	it("is routed at the worker's door, and its line says so", async () => {
		const worker = await serving("worker.sock", REALM);

		const found = await needAt(
			join(root, "none.sock"),
			asked("AAAAAA", "carry"),
			{ ...everyone, keep: root, worker },
		);

		expect(found).toMatchObject({ fit: "BBBBBB", door: "worker" });
		expect(readFileSync(needsFile(root, AT), "utf8")).toContain(
			'"door":"worker"',
		);
	});

	it("is routed at the node's own socket where the door lists no cells, as a node before these kinds does", async () => {
		const worker = await serving("worker.sock", {});
		const own = await serving("own.sock", REALM);

		const found = await needAt(own, asked("AAAAAA", "carry"), {
			...everyone,
			keep: root,
			worker,
		});

		expect(found).toMatchObject({ fit: "BBBBBB" });
		expect(found?.door, "the door its line names").toBeUndefined();
	});

	it("keeps a line saying it was never looked for, where neither lists", async () => {
		const worker = await serving("worker.sock", {});

		const found = await needAt(
			join(root, "none.sock"),
			asked("AAAAAA", "carry"),
			{ ...everyone, keep: root, worker },
		);

		expect(found, "what its asker is told").toBeUndefined();
		const kept = JSON.parse(
			readFileSync(needsFile(root, AT), "utf8").trim(),
		) as Record<string, unknown>;
		expect(kept).toMatchObject({
			need: "AAAAAA/1",
			fit: null,
			path: [],
			cells: 0,
			door: "worker",
			unlisted: true,
		});
	});

	it("keeps nothing of a need no node lists where no door is named, as before", async () => {
		const found = await needAt(
			join(root, "none.sock"),
			asked("AAAAAA", "carry"),
			{ ...everyone, keep: root },
		);

		expect(found).toBeUndefined();
		expect(existsSync(needsFile(root, AT)), "whether a line was kept").toBe(
			false,
		);
	});
});

describe("a cell's ties read on a worker machine", () => {
	it("come from the worker's door", async () => {
		const worker = await serving("worker.sock", REALM);

		const ties = await tiesAmong(
			[worker, join(root, "none.sock")],
			["AAAAAA"],
			AT,
		);

		expect(ties?.map((tie) => tie.other)).toEqual(["BBBBBB"]);
	});

	it("come from the node's own socket where the door refuses the kind", async () => {
		const worker = await serving("worker.sock", {});
		const own = await serving("own.sock", REALM);

		const ties = await tiesAmong([worker, own], ["AAAAAA"], AT);

		expect(ties?.map((tie) => tie.other)).toEqual(["BBBBBB"]);
	});

	it("are none where the door lists none, with no second ask", async () => {
		const worker = await serving("worker.sock", { tie: [] });
		const own = await serving("own.sock", REALM);

		expect(await tiesAmong([undefined, worker, own], ["AAAAAA"], AT)).toEqual(
			[],
		);
	});
});

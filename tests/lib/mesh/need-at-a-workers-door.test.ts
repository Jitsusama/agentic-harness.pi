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
			refused: true,
		});
	});

	it("says no door refused it where none answered, so a node from before the lists is told from a door that is down", async () => {
		await needAt(join(root, "none.sock"), asked("AAAAAA", "carry"), {
			...everyone,
			keep: root,
			worker: join(root, "down.sock"),
		});

		const kept = JSON.parse(
			readFileSync(needsFile(root, AT), "utf8").trim(),
		) as Record<string, unknown>;
		expect(kept).toMatchObject({ unlisted: true });
		expect(kept.refused, "whether a door refused the lists").toBeUndefined();
	});

	it("goes on to the node's own socket at once where the door speaks no daemon interface", async () => {
		// A door answering as a worker's other asks are answered, with no
		// id: it is left as soon as it says so, not waited out.
		const socket = join(root, "plain.sock");
		const server = createServer((client) => {
			client.on("data", () =>
				client.write('{"Err":"not asked of a worker"}\n'),
			);
		});
		servers.push(server);
		await new Promise<void>((listening) => server.listen(socket, listening));
		const own = await serving("own.sock", REALM);
		const began = Date.now();

		const found = await needAt(own, asked("AAAAAA", "carry"), {
			...everyone,
			keep: root,
			worker: socket,
		});

		expect(found).toMatchObject({ fit: "BBBBBB" });
		expect(Date.now() - began).toBeLessThan(1000);
	});

	it("keeps none of the asker's words on a line never looked for", async () => {
		// A need keeps only the words some cell works on, so a token in
		// what was said never reaches the file; with no cell listed, no
		// word is one.
		const worker = await serving("worker.sock", {});
		const token = `ghp_${"Ab3".repeat(12)}`;

		await needAt(join(root, "none.sock"), asked("AAAAAA", "carry", token), {
			...everyone,
			keep: root,
			worker,
		});

		const file = readFileSync(needsFile(root, AT), "utf8");
		expect(JSON.parse(file.trim())).toMatchObject({
			words: [],
			unlisted: true,
		});
		expect(file).not.toContain("ghp_");
		expect(file).not.toContain("carry");
	});

	it("keeps each ask never looked for, as any need with no word a cell works on", async () => {
		// One counted as the same ask sent again would go by its fit and
		// words, which a need looked for and lost shares: either would
		// hide the other for ten minutes.
		const worker = await serving("worker.sock", {});
		const how = { ...everyone, keep: root, worker };

		await needAt(join(root, "none.sock"), asked("AAAAAA", "carry"), how);
		await needAt(join(root, "none.sock"), asked("AAAAAA", "carry"), how);

		const lines = readFileSync(needsFile(root, AT), "utf8").trim().split("\n");
		expect(lines).toHaveLength(2);
	});

	it("is routed at the door, not the node's own socket, where both list", async () => {
		const worker = await serving("worker.sock", REALM);
		const own = await serving("own.sock", {
			...REALM,
			cell: [
				{ key: "cell:AAAAAA", title: "A Web, Not a Funnel" },
				{ key: "cell:CCCCCC", title: "Carry a Session" },
			],
			tie: [{ ...REALM.tie[0], key: "tie:AAAAAA~CCCCCC" }],
		});

		const found = await needAt(own, asked("AAAAAA", "carry"), {
			...everyone,
			keep: root,
			worker,
		});

		expect(found).toMatchObject({ fit: "BBBBBB", door: "worker" });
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

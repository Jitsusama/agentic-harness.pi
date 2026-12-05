/**
 * A quest read through a room's node: the ask, and the reading of its
 * answer by shape alone.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askHypha,
	hyphaFrom,
	isQuestId,
	SAID_MOST,
} from "../../../lib/mesh/hyphae.ts";

const QUEST = "QEST-20261122-1OGSE7";
const PARENT = "QEST-20261007-WCJQSG";

/** A record as a node says it, with what `over` changes. */
const record = (over: Record<string, unknown> = {}) => ({
	documents: [
		{ name: "JOURNEY.md", size: 37_667 },
		{ name: "README.md", size: 1_297 },
		{ name: "plans/PLAN-20261204-HB87SW.md", size: 90_210 },
	],
	heard: 1_796_495_516_122,
	id: QUEST,
	key: `hypha:${QUEST}`,
	kind: "hypha",
	parent: PARENT,
	priority: "driving",
	status: "active",
	title: "Keep Every Cell Moving",
	...over,
});

const answered = (hypha: object) => JSON.stringify({ Ok: { Hypha: hypha } });

describe("reading a node's answer for a quest", () => {
	it("takes a record alone, field for field", () => {
		expect(hyphaFrom(answered({ record: record() }), QUEST)).toEqual({
			record: {
				id: QUEST,
				title: "Keep Every Cell Moving",
				status: "active",
				priority: "driving",
				parent: PARENT,
				documents: [
					{ name: "JOURNEY.md", size: 37_667 },
					{ name: "README.md", size: 1_297 },
					{ name: "plans/PLAN-20261204-HB87SW.md", size: 90_210 },
				],
				more: 0,
			},
		});
	});

	it("hands a document's text on whole beside its record", () => {
		const text = "---\nid: x\n---\n# Title\n\n## Summary\n\nWords.\n";

		const read = hyphaFrom(
			answered({ record: record(), document: { Said: text } }),
			QUEST,
		);

		expect(read).toMatchObject({ document: { said: text } });
	});

	it.each([
		["Home", "Home"],
		["Token", "Token"],
		["Long", "Long"],
		["Sealed", "Sealed"],
		["a word\nwith a break", "kept"],
		[7, "kept"],
	])("reads a document kept as %j as kept, saying %s", (word, said) => {
		const read = hyphaFrom(
			answered({ record: record(), document: { Kept: word } }),
			QUEST,
		);

		expect(read).toMatchObject({ document: { kept: said } });
	});

	it("leaves out each field that isn't the kind of word it should be", () => {
		const read = hyphaFrom(
			answered({
				record: record({
					title: null,
					status: "Active now",
					priority: 3,
					parent: "../QEST-20261007-WCJQSG",
					more: -4,
				}),
			}),
			QUEST,
		);

		expect(read).toEqual({
			record: expect.objectContaining({ id: QUEST, more: 0 }),
		});
		expect(read).not.toHaveProperty("record.title");
		expect(read).not.toHaveProperty("record.status");
		expect(read).not.toHaveProperty("record.priority");
		expect(read).not.toHaveProperty("record.parent");
	});

	it("says a title on one line, cut where it runs long", () => {
		const read = hyphaFrom(
			answered({ record: record({ title: `Two\nlines ${"x".repeat(400)}` }) }),
			QUEST,
		);

		const title = "record" in read ? (read.record.title ?? "") : "";
		expect(title).toMatch(/^Two lines xxx/u);
		expect(title).not.toContain("\n");
		expect(title.length).toBeLessThanOrEqual(203);
	});

	it("names no document whose name is no plain path downward, and counts those not named", () => {
		const read = hyphaFrom(
			answered({
				record: record({
					documents: [
						{ name: "README.md", size: 10 },
						{ name: "../README.md", size: 10 },
						{ name: "plans/../../x.md", size: 10 },
						{ name: "/etc/passwd", size: 10 },
						{ name: "plans/a b.md", size: 10 },
						{ name: `${"a".repeat(253)}.md`, size: 10 },
						{ name: "plans/PLAN-1.md", size: -1 },
						{ size: 10 },
						"README.md",
					],
					more: 12,
				}),
			}),
			QUEST,
		);

		expect(read).toMatchObject({
			record: {
				documents: [
					{ name: "README.md", size: 10 },
					{ name: "plans/PLAN-1.md", size: 0 },
				],
				// Twelve the node didn't name, and seven it named that aren't taken.
				more: 19,
			},
		});
	});

	it("reads a document longer than a node sends as too long to send", () => {
		const read = hyphaFrom(
			answered({
				record: record(),
				document: { Said: "x".repeat(SAID_MOST + 1) },
			}),
			QUEST,
		);
		const whole = hyphaFrom(
			answered({ record: record(), document: { Said: "x".repeat(SAID_MOST) } }),
			QUEST,
		);

		expect(read).toMatchObject({ document: { kept: "Long" } });
		expect(whole).toMatchObject({ document: { said: "x".repeat(SAID_MOST) } });
	});

	it.each([
		["the worker socket's word", "not an ask of the worker socket: Hyphae"],
		[
			"its parser's word",
			"not a request: unknown variant `Hyphae`, expected one of `Presence`, `Leases`",
		],
	])(
		"reads a node from before the ask by %s, as having nothing to say",
		(_, why) => {
			expect(hyphaFrom(JSON.stringify({ Err: why }), QUEST)).toEqual({
				older: true,
			});
		},
	);

	it("takes a refusal that only speaks of asks as the refusal it is", () => {
		const why =
			"this node's index holds no quest that is not an ask of the worker socket";

		expect(hyphaFrom(JSON.stringify({ Err: why }), QUEST)).toEqual({
			refused: why,
		});
	});

	it("takes a record of another quest than was asked as no answer", () => {
		const read = hyphaFrom(answered({ record: record({ id: PARENT }) }), QUEST);

		expect(read).toEqual({
			unanswered: `its node's answer held no record of ${QUEST}`,
		});
	});

	it("says a refusal in the node's words, on one line and bounded", () => {
		const why = `this node's index holds no ${QUEST}, so it asked optimus, the machine it hangs from:\n${"no ".repeat(300)}`;

		const read = hyphaFrom(JSON.stringify({ Err: why }), QUEST);

		const refused = "refused" in read ? read.refused : "";
		expect(refused).toContain(
			`this node's index holds no ${QUEST}, so it asked`,
		);
		expect(refused.indexOf("this node's")).toBe(0);
		expect(refused).not.toContain("\n");
		expect(refused.length).toBeLessThanOrEqual(403);
	});

	it("says a refusal that gives no reason as one", () => {
		expect(hyphaFrom(JSON.stringify({ Err: " \n " }), QUEST)).toEqual({
			refused: "its node refused, saying nothing of why",
		});
	});

	it.each([
		["not JSON", "{"],
		["no object", "7"],
		["another answer", JSON.stringify({ Ok: { Sessions: [] } })],
		["an Ok with no record", answered({})],
	])("reads %s as no answer", (_, line) => {
		expect(hyphaFrom(line, QUEST)).toHaveProperty("unanswered");
	});
});

describe("which ids a node is asked for", () => {
	it.each([
		[QUEST, true],
		["PLAN-20261204-HB87SW", false],
		["QEST-20261122-1ogse7", false],
		["QEST-20261122-1OGSE7/..", false],
		["", false],
	])("%j: %s", (id, asked) => {
		expect(isQuestId(id)).toBe(asked);
	});
});

describe("asking a room's node for a quest", () => {
	let root: string;
	const servers: Server[] = [];

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "hyphae-"));
	});

	afterEach(async () => {
		for (const server of servers.splice(0)) {
			await new Promise((closed) => server.close(closed));
		}
		rmSync(root, { recursive: true, force: true });
	});

	/** A node at a socket in the test's folder, answering each line it reads. */
	async function serving(answer: (line: string) => string | undefined) {
		const socket = join(root, "worker.sock");
		const server = createServer((client) => {
			client.setEncoding("utf8");
			client.on("data", (line: string) => {
				const said = answer(line.trim());
				if (said !== undefined) client.write(`${said}\n`);
			});
		});
		servers.push(server);
		await new Promise<void>((listening) => server.listen(socket, listening));
		return socket;
	}

	it("asks for the quest alone where no document is named", async () => {
		const asked: unknown[] = [];
		const socket = await serving((line) => {
			asked.push(JSON.parse(line));
			return answered({ record: record() });
		});

		const read = await askHypha(socket, QUEST);

		expect(asked).toEqual([{ Hyphae: { quest: QUEST } }]);
		expect(read).toMatchObject({ record: { id: QUEST } });
	});

	it("asks for a document by its name beside the quest", async () => {
		const asked: unknown[] = [];
		const socket = await serving((line) => {
			asked.push(JSON.parse(line));
			return answered({ record: record(), document: { Said: "# Words\n" } });
		});

		const read = await askHypha(socket, QUEST, "README.md");

		expect(asked).toEqual([
			{ Hyphae: { quest: QUEST, document: "README.md" } },
		]);
		expect(read).toMatchObject({ document: { said: "# Words\n" } });
	});

	it("says no node answers where none listens", async () => {
		const read = await askHypha(join(root, "nobody.sock"), QUEST);

		expect(read).toEqual({
			unanswered: "no node answers at this machine's worker socket",
		});
	});

	it("says its node said nothing where one takes the ask and stays silent", async () => {
		const socket = await serving(() => undefined);

		// any time: long enough for the ask to be written, short for a test.
		const read = await askHypha(socket, QUEST, undefined, 300);

		expect(read).toEqual({
			unanswered: "its node took the ask and said nothing in 0 seconds",
		});
	});

	it("says its node hung up where one takes the ask and closes without a word", async () => {
		const socket = join(root, "worker.sock");
		const server = createServer((client) => {
			client.on("data", () => client.destroy());
		});
		servers.push(server);
		await new Promise<void>((listening) => server.listen(socket, listening));

		const read = await askHypha(socket, QUEST);

		expect(read).toEqual({
			unanswered: "its node took the ask and hung up without answering",
		});
	});

	it("ends its wait on a silent node as the stop it was given", async () => {
		const stop = new AbortController();
		const socket = await serving(() => {
			stop.abort();
			return undefined;
		});

		const asking = askHypha(socket, QUEST, undefined, undefined, stop.signal);

		await expect(asking).rejects.toMatchObject({ name: "AbortError" });
	});

	it("asks nothing once it was stopped", async () => {
		const asked: string[] = [];
		const socket = await serving((line) => {
			asked.push(line);
			return answered({ record: record() });
		});

		const asking = askHypha(
			socket,
			QUEST,
			undefined,
			undefined,
			AbortSignal.abort(),
		);

		await expect(asking).rejects.toMatchObject({ name: "AbortError" });
		expect(asked).toEqual([]);
	});

	it("asks nothing where the machine names no worker socket", async () => {
		expect(await askHypha(undefined, QUEST)).toEqual({
			unanswered: "this machine names no node's worker socket",
		});
	});
});

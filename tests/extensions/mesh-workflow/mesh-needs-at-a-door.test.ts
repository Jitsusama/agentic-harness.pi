/**
 * Sending to `need` on a worker machine: the session hands its routing
 * the door its node serves its sessions, so a need asked there is
 * found and kept, and one lost there says what that door can't see.
 *
 * The routing is tested where it is made
 * (`tests/lib/mesh/need-at-a-workers-door.test.ts`); this drives a
 * session given only the door, since the routing reaching a session
 * is one line of wiring that nothing else would miss.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { peer, startSession } from "./support/mesh.ts";
import {
	asker,
	askingNeed,
	expectLostToNobody,
	keptNeedFile,
	tiedTo,
} from "./support/need.ts";
import { closeNodes, node } from "./support/node.ts";

afterEach(closeNodes);

/**
 * A session on a machine whose node's own socket is not its to open:
 * it is given the door alone, which lists `cells` and `ties`.
 */
async function atADoor(cells: object[], ties: object[]) {
	const env = await node(cells, ties);
	const door = join(env.XDG_RUNTIME_DIR ?? "", "mycelium", "work.sock");
	return startSession({ MYCELIUM_WORKER_SOCKET: door });
}

describe("sending to a need on a worker machine", () => {
	it("goes to the cell found at the door, and its kept line names the door", async () => {
		peer("session-c", ["5HJZ8Z"], []);
		const { tools } = await atADoor(
			[
				asker,
				{ key: "cell:5HJZ8Z", title: "Carry a Session", repo: "mycelium" },
			],
			[tiedTo("5HJZ8Z")],
		);

		const said = await askingNeed(
			tools,
			"Does a carry keep its tree's network?",
			"carry",
		);

		expect(said).toContain("went to 5HJZ8Z");
		expect(JSON.parse(keptNeedFile())).toMatchObject({
			fit: "5HJZ8Z",
			door: "worker",
		});
	});

	it("says, of a need lost there, that the door holds only its machine's ties", async () => {
		const { tools } = await atADoor(
			[asker, { key: "cell:5HJZ8Z", title: "Carry a Session" }],
			[tiedTo("5HJZ8Z")],
		);

		const said = await askingNeed(
			tools,
			"Does a carry keep its tree's network?",
			"carry",
		);

		expect(said).toContain("Not sent: no live cell within three ties");
		expect(said).toContain(
			"It was looked for at this machine's node, which holds only the ties this machine's messages make, so a cell tied to this one elsewhere may work on it.",
		);
		expectLostToNobody(said);
	});
});

import { describe, expect, it } from "vitest";
import { startFromARoom, withRoomsRoad } from "../../../lib/mesh/rooms-road.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" };

const OPENS =
	"This machine is a room: it runs no pi host, and quest spawn doesn't ask a room's node. From a room, start a cell with mesh_sprout";

const ENDS =
	"its words naming the quest the work is for; the cell makes a quest of its own and asks the map to tie it to this one, and is held to no fence, sandbox or needs asked of this spawn. A subagent fleet is never run in a cell's place.";

describe("the call that starts a cell from a room", () => {
	it("is mesh_sprout with no machine, where the spawn named none or this one", () => {
		expect(startFromARoom(ROOM)).toBe(`${OPENS} and no machine, ${ENDS}`);
	});

	it("names the machine the spawn asked for, where it asked for another", () => {
		expect(startFromARoom(ROOM, "room-two")).toBe(
			`${OPENS}, its machine room-two, ${ENDS}`,
		);
	});

	it("is not said on a machine that names none", () => {
		expect(startFromARoom({})).toBeUndefined();
	});

	it("is not said where the name is no absolute path", () => {
		expect(
			startFromARoom({ MYCELIUM_WORKER_SOCKET: "worker.sock" }),
		).toBeUndefined();
	});
});

describe("a refusal ending with the room's road", () => {
	it("ends with it where a new session was to start", () => {
		expect(withRoomsRoad("Nothing was opened.", ROOM)).toBe(
			`Nothing was opened. ${OPENS} and no machine, ${ENDS}`,
		);
	});

	it("stands alone where a session already there was to be taken up, which starts no cell", () => {
		expect(withRoomsRoad("Nothing was opened.", ROOM, { takesUp: true })).toBe(
			"Nothing was opened.",
		);
	});

	it("stands alone on a machine that is no room", () => {
		expect(withRoomsRoad("Nothing was opened.", {})).toBe(
			"Nothing was opened.",
		);
	});
});

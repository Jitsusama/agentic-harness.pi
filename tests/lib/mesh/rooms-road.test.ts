import { describe, expect, it } from "vitest";
import { startFromARoom } from "../../../lib/mesh/rooms-road.ts";

describe("the call that starts a cell from a room", () => {
	it("is said where the machine names a worker's socket", () => {
		const road = startFromARoom({
			MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock",
		});

		expect(road).toContain("mesh_sprout");
		expect(road).toContain("no machine");
		expect(road, "says what the cell is started for").toContain("quest");
	});

	it("is not said on a machine that names none", () => {
		expect(startFromARoom({})).toBeUndefined();
	});

	it("is not said where the name is no absolute path", () => {
		expect(
			startFromARoom({ MYCELIUM_WORKER_SOCKET: "worker.sock" }),
		).toBeUndefined();
	});

	it("never tells a session to run a fleet in a cell's place", () => {
		const road = startFromARoom({
			MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock",
		});

		expect(road).toContain("subagent");
		expect(road).toMatch(/never|not/);
	});
});

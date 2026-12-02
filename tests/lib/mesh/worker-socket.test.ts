import { describe, expect, it } from "vitest";
import { machinePaths } from "../../../extensions/mesh-workflow/index.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { steerInboxes, workerSocket } from "../../../lib/mesh/worker-socket.ts";

describe("finding the worker socket", () => {
	it("takes an absolute path the machine names, and nothing else", () => {
		expect(workerSocket({ MYCELIUM_WORKER_SOCKET: "/run/worker.sock" })).toBe(
			"/run/worker.sock",
		);
		expect(workerSocket({ MYCELIUM_WORKER_SOCKET: "worker.sock" })).toBe(
			undefined,
		);
		expect(workerSocket({ MYCELIUM_WORKER_SOCKET: "" })).toBe(undefined);
		expect(workerSocket({})).toBe(undefined);
	});
});

describe("finding the steer inboxes a room's node writes", () => {
	it("takes an absolute path the machine names, and nothing else", () => {
		const shared = "/var/lib/mycelium-steer";
		expect(steerInboxes({ MYCELIUM_STEER_INBOXES: shared })).toBe(shared);
		expect(steerInboxes({ MYCELIUM_STEER_INBOXES: "steer" })).toBe(undefined);
		expect(steerInboxes({ MYCELIUM_STEER_INBOXES: "" })).toBe(undefined);
		expect(steerInboxes({})).toBe(undefined);
	});

	// ACZWX5, 2 December: the person's answer reached a room's node, which
	// wrote it where the lane couldn't read, so the lane never took it up.
	it("watches the node's inboxes where the machine names them, else our own", () => {
		const shared = "/var/lib/mycelium-steer";
		expect(machinePaths({ MYCELIUM_STEER_INBOXES: shared }).steer).toBe(shared);
		expect(machinePaths({}).steer).toBe(stateDir("steer"));
		expect(machinePaths({ MYCELIUM_STEER_INBOXES: "steer" }).steer).toBe(
			stateDir("steer"),
		);
	});
});

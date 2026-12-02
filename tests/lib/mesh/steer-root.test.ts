/**
 * The one folder of steer inboxes this machine's readers watch: the
 * node's where it names one, else this account's own.
 */

import { describe, expect, it } from "vitest";
import { stateDir } from "../../../lib/internal/paths.ts";
import { steerRoot } from "../../../lib/mesh/steer-root.ts";

describe("the steer inboxes this machine's readers watch", () => {
	it("are the node's where it names them, else this account's own", () => {
		expect(
			steerRoot({ MYCELIUM_STEER_INBOXES: "/var/lib/mycelium-steer" }),
		).toBe("/var/lib/mycelium-steer");
		expect(steerRoot({ MYCELIUM_STEER_INBOXES: "relative" })).toBe(
			stateDir("steer"),
		);
		expect(steerRoot({})).toBe(stateDir("steer"));
	});
});

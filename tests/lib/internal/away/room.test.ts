/**
 * Which machines are rooms, told from afar by their names: the cloud
 * provider names each room it seats alike, and nothing else is one.
 */

import { describe, expect, it } from "vitest";
import { isRoom } from "../../../../lib/internal/away/room.ts";

const ROOM = "v2s-gcp-provider-lane-1";

describe("a machine's name", () => {
	it("is a room's where the provider named it, and no other's", () => {
		expect(isRoom(ROOM), "a room").toBe(true);
		expect(isRoom("desk"), "a machine a person works at").toBe(false);
		expect(isRoom(`on-${ROOM}`), "a name that only holds it").toBe(false);
		expect(isRoom(""), "no name").toBe(false);
	});
});

/**
 * What a hosted conversation's park leaves in its presence of its
 * window: a host keeps its conversations' windows, so the desktop is
 * asked nothing, and what is said is whether a window views it.
 */

import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { PARKING } from "../../../lib/internal/session/park.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { hosted, inHost, peer } from "./support/hosted.ts";

vi.mock("../../../lib/mesh/present.ts", () => ({
	keepPresent() {},
	whenPresent: () => () => {},
}));

const ALPHA = "alpha-AAAAAAAA";

const presence = () =>
	createPresences(join(hosted.paths.mesh, "presence")).of(ALPHA);

it("says its window has no focus, since the park, where no window views it", async () => {
	const from = Date.now();
	const { host } = await inHost();
	const asked: string[] = [];
	host.viewed = (id) => {
		asked.push(id);
		return false;
	};
	const alpha = await peer(ALPHA);

	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(asked, "asked of its own conversation").toEqual([ALPHA]);
	expect(presence()).toMatchObject({
		state: "parked",
		screen: { focused: false },
	});
	const since = Date.parse(presence()?.screen?.since ?? "");
	expect(since, "since the park").toBeGreaterThanOrEqual(from);
	expect(since, "and no later than now").toBeLessThanOrEqual(Date.now());
});

it("says nothing where a window views it and its terminal said nothing of focus", async () => {
	const { host } = await inHost();
	host.viewed = () => true;
	const alpha = await peer(ALPHA);

	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()?.state).toBe("parked");
	expect(presence()).not.toHaveProperty("screen");
});

it("says nothing under a host that can't say what its windows view", async () => {
	await inHost();
	const alpha = await peer(ALPHA);

	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()?.state).toBe("parked");
	expect(presence()).not.toHaveProperty("screen");
});

/**
 * A machine that names pi by its path, as optimus names its windowed pi
 * so its node never resolves a bare pi to tec's stock one (4 December):
 * still pi, never another agent in pi's place.
 */

import { describe, expect, it } from "vitest";
import {
	agentCommand,
	startsPi,
	swappedAgents,
	swapsAgent,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";

const WINDOWED =
	"/nix/store/vngi61n4q514bci7njvahzn9fbq3m7sp-pi-windowed-1.6.1/bin/pi";
const BY_PATH = new Map([["optimus", WINDOWED]]);

describe("pi named by its path", () => {
	it("is what a spawn's pi starts as", async () => {
		expect(
			await agentCommand("pi --session s1", "optimus", async () => BY_PATH),
		).toBe(`${WINDOWED} --session s1`);
	});

	it("is no other agent in pi's place", () => {
		expect(swapsAgent(BY_PATH), "pi by path is still pi").toBe(false);
		expect(swappedAgents(BY_PATH, "optimus")).toBe("");
	});

	it("leaves another agent, by path or with words of its own, another", () => {
		expect(
			swapsAgent(new Map([["optimus", "/bin/pi-claude"]])),
			"pi-claude by path",
		).toBe(true);
		expect(
			swapsAgent(new Map([["optimus", "pi-claude --home /srv/pi"]])),
			"only the program is read",
		).toBe(true);
	});

	it("starts pi, alone or after a holder's separator", () => {
		expect(startsPi(`${WINDOWED} --session s1`), "it starts pi").toBe(true);
		expect(
			startsPi(`mycelium --realm work hold -- ${WINDOWED} --session s1`),
			"a holder's pi by path",
		).toBe(true);
		expect(startsPi("/bin/pip install"), "pip is not pi").toBe(false);
	});
});

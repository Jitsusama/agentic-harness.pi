/**
 * A session started with no person says no want: nothing it raises
 * reaches a presence, a launcher or a bell.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	forgetNoPerson,
	learnNoPerson,
} from "../../../../lib/internal/session/no-person.ts";
import {
	createWants,
	onWants,
	type WantEvent,
} from "../../../../lib/internal/session/wants.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" };

/** Wants bound to a bus, and what the bus heard of them. */
function bound() {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants();
	wants.bind(bus);
	return { wants, heard };
}

beforeEach(() => {
	forgetNoPerson();
});

afterEach(() => {
	forgetNoPerson();
});

describe("the wants of a session started with no person", () => {
	it("say what is raised where a person may be", () => {
		const { wants, heard } = bound();

		wants.raise("blocked", "Needs a login");

		expect(heard.map((want) => want.said)).toEqual(["Needs a login"]);
	});

	it("say nothing of what is raised where there is none", async () => {
		await learnNoPerson(ROOM, async () => true);
		const { wants, heard } = bound();

		wants.raise("blocked", "Needs a login");
		wants.raise("approval", "Send the letter");
		wants.raiseBeneath?.("question", "Which scope?");

		expect(heard).toEqual([]);
	});

	it("still say a want from before it was learnt has ended", async () => {
		const { wants, heard } = bound();
		const lower = wants.raise("blocked", "Needs a login");
		await learnNoPerson(ROOM, async () => true);

		lower();

		expect(heard.map((want) => want.said)).toEqual(["Needs a login", null]);
	});
});

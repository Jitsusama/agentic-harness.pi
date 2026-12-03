/**
 * What a session waits on, said over pi's bus: heard as its host says
 * it, each payload held to a wait's shape, and asked for by a start,
 * which only the host holding that session answers.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	answerWaits,
	type JobWait,
	onWaits,
	type SessionWaits,
	sayWaits,
	waitsOf,
} from "../../../lib/jobs/waits.ts";

const disposers: (() => void)[] = [];
afterEach(() => {
	for (const dispose of disposers.splice(0)) dispose();
});

const COMMAND: JobWait = {
	job: "j3",
	label: "pnpm check",
	since: "2026-12-03T11:00:00.000Z",
	until: "2026-12-03T12:00:00.000Z",
};

describe("what a session waits on, over the bus", () => {
	it("is heard as its host says it, and a payload of another shape is not", () => {
		const bus = createEventBus();
		const heard: SessionWaits[] = [];
		disposers.push(onWaits(bus, (said) => heard.push(said)));

		sayWaits(bus, { session: "s1", waits: [COMMAND] });
		sayWaits(bus, { session: "s1", waits: [] });
		bus.emit("jobs:waits:v1", { session: "s1", waits: [{ id: "j3" }] });
		bus.emit("jobs:waits:v1", { session: "s1", waits: "j3" });

		expect(heard).toEqual([
			{ session: "s1", waits: [COMMAND] },
			{ session: "s1", waits: [] },
		]);
	});

	it("is answered to a start only by the host holding that session", () => {
		const bus = createEventBus();
		expect(waitsOf(bus, "s1"), "no host is listening").toBeUndefined();

		disposers.push(
			answerWaits(bus, (session) => (session === "s1" ? [COMMAND] : undefined)),
		);
		expect(waitsOf(bus, "s1")).toEqual([COMMAND]);
		expect(waitsOf(bus, "s2"), "another session's host answers").toBe(
			undefined,
		);
	});

	it("takes the first host's answer when two overlap", () => {
		const bus = createEventBus();
		disposers.push(answerWaits(bus, () => [COMMAND]));
		disposers.push(answerWaits(bus, () => []));
		expect(waitsOf(bus, "s1")).toEqual([COMMAND]);
	});
});

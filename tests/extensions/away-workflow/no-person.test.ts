/**
 * A session asks its node as it starts whether its start has no
 * person, and no run begins before the answer is in.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it } from "vitest";
import { learnsNoPerson } from "../../../extensions/away-workflow/no-person.ts";
import {
	forgetNoPerson,
	noPersonHere,
} from "../../../lib/internal/session/no-person.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" };

type Handler = (event: unknown, ctx: unknown) => unknown;

/** A pi that keeps what was registered, and fires it. */
function loaded(
	env: NodeJS.ProcessEnv,
	ask: (socket: string) => Promise<boolean | undefined>,
) {
	const handlers = new Map<string, Handler>();
	const pi = {
		on: (event: string, handler: Handler) => handlers.set(event, handler),
	};
	// The fake implements only what the learner calls.
	learnsNoPerson(pi as unknown as ExtensionAPI, env, ask);
	return (event: string) => handlers.get(event)?.({ type: event }, {});
}

beforeEach(() => {
	forgetNoPerson();
});

describe("a session learning whether its start has no person", () => {
	it("asks its node as it starts", async () => {
		const asked: string[] = [];
		const fire = loaded(ROOM, async (socket) => {
			asked.push(socket);
			return true;
		});

		await fire("session_start");

		expect(asked).toEqual(["/run/mycelium/worker.sock"]);
	});

	// What a start says from before, as kept wants are, is said after it.
	it("ends its start only once its node has answered", async () => {
		let answer: (none: boolean) => void = () => undefined;
		const fire = loaded(
			ROOM,
			() =>
				new Promise<boolean>((resolve) => {
					answer = resolve;
				}),
		);
		let started = false;
		const start = Promise.resolve(fire("session_start")).then(() => {
			started = true;
		});
		await Promise.resolve();
		await Promise.resolve();

		expect(started, "the start waits on the node").toBe(false);
		answer(true);
		await start;

		expect(noPersonHere(), "learnt before anything else starts").toBe(true);
	});

	it("asks again at a run where its node gave no answer as it started", async () => {
		const answers: (boolean | undefined)[] = [undefined, true];
		const fire = loaded(ROOM, async () => answers.shift());

		await fire("session_start");
		await fire("before_agent_start");

		expect(noPersonHere(), "learnt at the run").toBe(true);
	});

	it("begins no run before its node has answered", async () => {
		let answer: (none: boolean) => void = () => undefined;
		const fire = loaded(
			ROOM,
			() =>
				new Promise<boolean>((resolve) => {
					answer = resolve;
				}),
		);
		// The start waits on the same answer, so it is not awaited here.
		const start = Promise.resolve(fire("session_start"));
		let begun = false;
		const run = Promise.resolve(fire("before_agent_start")).then(() => {
			begun = true;
		});
		await Promise.resolve();
		await Promise.resolve();

		expect(begun, "the run waits on the node").toBe(false);
		answer(true);
		await Promise.all([start, run]);

		expect(noPersonHere(), "learnt before the run's first door").toBe(true);
	});

	it("asks nothing where its machine names no node, and begins its run", async () => {
		let asks = 0;
		const fire = loaded({}, async () => {
			asks += 1;
			return true;
		});

		await fire("session_start");
		await fire("before_agent_start");

		expect(asks, "nobody to ask").toBe(0);
		expect(noPersonHere(), "a start like any other").toBe(false);
	});
});

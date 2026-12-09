import { describe, expect, it } from "vitest";
import { inTurn } from "../../../lib/core/work/in-turn.ts";

/** A promise and the two ends that settle it. */
function held<T>(): {
	promise: Promise<T>;
	resolve: (value: T) => void;
	reject: (error: unknown) => void;
} {
	let resolve: (value: T) => void = () => undefined;
	let reject: (error: unknown) => void = () => undefined;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

describe("calls run in turn under one key", () => {
	it("starts the second only once the first has settled, and hands each its own answer", async () => {
		const queues = new Map<string, Promise<unknown>>();
		const first = held<string>();
		const ran: string[] = [];
		const one = inTurn(queues, "a", undefined, () => {
			ran.push("one");
			return first.promise;
		});
		const two = inTurn(queues, "a", undefined, async () => {
			ran.push("two");
			return "second";
		});
		await Promise.resolve();
		await Promise.resolve();
		expect(ran, "the second waits on the first").toEqual(["one"]);
		first.resolve("first");
		expect(await one).toBe("first");
		expect(await two).toBe("second");
		expect(ran).toEqual(["one", "two"]);
	});

	it("runs the next after one that failed, and never holds another key back", async () => {
		const queues = new Map<string, Promise<unknown>>();
		const first = held<string>();
		const one = inTurn(queues, "a", undefined, () => first.promise);
		const two = inTurn(queues, "a", undefined, async () => "after");
		expect(await inTurn(queues, "b", undefined, async () => "other")).toBe(
			"other",
		);
		first.reject(new Error("no"));
		await expect(one).rejects.toThrow("no");
		expect(await two).toBe("after");
	});

	it("forgets a key once its last call settled", async () => {
		const queues = new Map<string, Promise<unknown>>();
		await inTurn(queues, "a", undefined, async () => 1);
		await Promise.resolve();
		await Promise.resolve();
		expect(queues.size, "nothing is kept for a key nobody waits on").toBe(0);
	});

	it("lets a call stopped while it waits leave at once, and never runs it", async () => {
		const queues = new Map<string, Promise<unknown>>();
		const first = held<string>();
		const one = inTurn(queues, "a", undefined, () => first.promise);
		const stop = new AbortController();
		let ran = 0;
		const two = inTurn(queues, "a", stop.signal, async () => {
			ran += 1;
			return "never";
		});
		stop.abort();
		await expect(two).rejects.toMatchObject({
			name: "AbortError",
			message: "Stopped while waiting for another cut of this tree.",
		});
		first.resolve("first");
		await one;
		const three = await inTurn(queues, "a", undefined, async () => "third");
		expect(three, "the turn after a stopped one still comes").toBe("third");
		expect(ran, "the stopped call's work never began").toBe(0);
	});

	it("refuses a call whose signal was stopped before it asked", async () => {
		const queues = new Map<string, Promise<unknown>>();
		const stop = new AbortController();
		stop.abort();
		let ran = 0;
		await expect(
			inTurn(queues, "a", stop.signal, async () => {
				ran += 1;
			}),
		).rejects.toMatchObject({ name: "AbortError" });
		expect(ran).toBe(0);
	});

	it("leaves a call that has started to its own work, whatever its signal says after", async () => {
		const queues = new Map<string, Promise<unknown>>();
		const stop = new AbortController();
		const work = held<string>();
		const one = inTurn(queues, "a", stop.signal, () => work.promise);
		await Promise.resolve();
		await Promise.resolve();
		stop.abort();
		work.resolve("done");
		expect(await one, "a started call ends as its work does").toBe("done");
	});
});

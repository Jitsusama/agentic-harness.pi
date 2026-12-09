/** A call watched beside something that runs long. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchCall } from "../../../../lib/internal/calls/watch.ts";

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe("a watched call", () => {
	it("says what its probe said when it is looked at", async () => {
		let answer: boolean | undefined = true;
		const watch = watchCall(async () => answer);

		expect(watch.on(), "before any look").toBe(false);
		expect(await watch.look(), "the look's own answer").toBe(true);
		expect(watch.on(), "after a look that found one").toBe(true);
		answer = false;
		expect(await watch.look(), "once the call has ended").toBe(false);
		expect(watch.on(), "after a look that found none").toBe(false);
	});

	it("asks again by its own timer once started, and no more once stopped", async () => {
		let asked = 0;
		let answer = false;
		const watch = watchCall(async () => {
			asked += 1;
			return answer;
		}, 5_000);

		watch.start();
		await vi.advanceTimersByTimeAsync(4_999);
		expect(asked, "asks before its first five seconds").toBe(0);
		answer = true;
		await vi.advanceTimersByTimeAsync(1);
		expect(asked, "asks at five seconds").toBe(1);
		expect(watch.on(), "what it reads at once after").toBe(true);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(asked, "asks at fifteen seconds").toBe(3);
		watch.stop();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(asked, "asks a minute after it was stopped").toBe(3);
	});

	it("keeps a call on through a probe that can't say, and one that throws", async () => {
		const answers: (boolean | undefined | Error)[] = [
			true,
			undefined,
			new Error("the probe broke"),
			false,
		];
		const watch = watchCall(async () => {
			const next = answers.shift();
			if (next instanceof Error) throw next;
			return next;
		});

		expect(await watch.look(), "a call found").toBe(true);
		expect(await watch.look(), "a probe that can't say").toBe(true);
		expect(await watch.look(), "a probe that throws").toBe(true);
		expect(await watch.look(), "a probe that says none is on").toBe(false);
	});

	it("asks one probe at a time, a second look sharing the first's answer", async () => {
		let asked = 0;
		let settle: (onCall: boolean) => void = () => {};
		const watch = watchCall(() => {
			asked += 1;
			return new Promise<boolean>((done) => {
				settle = done;
			});
		});

		const first = watch.look();
		const second = watch.look();
		settle(true);

		expect([await first, await second], "both looks' answers").toEqual([
			true,
			true,
		]);
		expect(asked, "probes started").toBe(1);
	});
});

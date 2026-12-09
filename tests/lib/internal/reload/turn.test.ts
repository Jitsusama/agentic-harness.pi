/**
 * A reload's turn on the machine: one session holds it, the rest are
 * refused until it is given back, its holder's process has gone, or
 * it has been held too long.
 */

import { spawn, spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	askAgainAt,
	giveTurnBack,
	giveTurnBackAfter,
	passTurnOn,
	TURN_MS,
	takeTurn,
	turnsFolder,
} from "../../../../lib/internal/reload/turn.ts";
import { quietFor, until } from "../../../support/until.ts";

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "turns-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** A take at `now` by a process that every holder outlives. */
const at = (now: number, more: { pid?: number; atOnce?: number } = {}) => ({
	folder,
	now,
	alive: () => true,
	...more,
});

describe("a reload's turn on the machine", () => {
	it("goes to the first session that asks, and to no other while it is held", () => {
		expect(takeTurn("first", at(0)), "the first").toBe(true);
		expect(takeTurn("second", at(1)), "the second").toBe(false);
		expect(takeTurn("third", at(2)), "the third").toBe(false);
	});

	it("lets eighteen sessions whose runs end together reload one at a time", () => {
		const waiting = Array.from({ length: 18 }, (_, n) => `session-${n}`);
		let now = 0;
		while (waiting.length > 0) {
			now += 1;
			const took = waiting.filter((one) => takeTurn(one, at(now)));
			expect(
				took,
				`who took the turn with ${waiting.length} left`,
			).toHaveLength(1);
			const holder = took[0] ?? "";
			waiting.splice(waiting.indexOf(holder), 1);
			giveTurnBack(holder, folder);
		}
	});

	it("is its holder's still when the holder asks again, with the time it was taken", () => {
		takeTurn("first", at(0));

		expect(takeTurn("first", at(TURN_MS - 1)), "the holder again").toBe(true);
		expect(
			takeTurn("second", at(TURN_MS)),
			"the asking again did not hold it longer",
		).toBe(true);
	});

	it("is free once given back, and only its holder gives it back", () => {
		takeTurn("first", at(0));

		giveTurnBack("second", folder);
		expect(takeTurn("second", at(1)), "after another's give-back").toBe(false);

		giveTurnBack("first", folder);
		expect(takeTurn("second", at(2)), "after its holder's").toBe(true);
	});

	it("is free once its holder's process has gone", () => {
		takeTurn("first", at(0, { pid: 111 }));

		expect(
			takeTurn("second", { folder, now: 1, alive: (pid) => pid !== 111 }),
			"a holder whose process has gone",
		).toBe(true);
		expect(
			takeTurn("third", { folder, now: 2, alive: (pid) => pid !== 111 }),
			"the one who took it over holds it",
		).toBe(false);
	});

	it("asks the machine itself whether a holder's process still runs", () => {
		const gone = spawnSync(process.execPath, ["-e", ""]).pid ?? 0;
		takeTurn("first", { folder, now: 0, pid: gone });
		expect(takeTurn("second", { folder, now: 1 }), "its holder has gone").toBe(
			true,
		);

		expect(takeTurn("third", { folder, now: 2 }), "its holder runs").toBe(
			false,
		);
	});

	it("takes a holder it may not signal for one that still runs", () => {
		// The first process of the machine, which no test's account owns.
		takeTurn("first", { folder, now: 0, pid: 1 });

		expect(takeTurn("second", { folder, now: 1 }), "its holder runs").toBe(
			false,
		);
	});

	it("is free once it has been held too long, given back or not", () => {
		takeTurn("first", at(0));

		expect(takeTurn("second", at(TURN_MS - 1)), "just short of it").toBe(false);
		expect(takeTurn("second", at(TURN_MS)), "at it").toBe(true);
		expect(takeTurn("first", at(TURN_MS + 1)), "the one who lost it").toBe(
			false,
		);
	});

	it("lets as many reload at once as it is asked to, and no more", () => {
		expect(takeTurn("first", at(0, { atOnce: 2 })), "the first").toBe(true);
		expect(takeTurn("second", at(1, { atOnce: 2 })), "the second").toBe(true);
		expect(takeTurn("third", at(2, { atOnce: 2 })), "the third").toBe(false);
		expect(
			takeTurn("first", at(3, { atOnce: 2 })),
			"a holder asking again takes no second turn",
		).toBe(true);

		giveTurnBack("second", folder, 2);
		expect(takeTurn("third", at(4, { atOnce: 2 })), "once one is back").toBe(
			true,
		);
	});

	it("reads a file nobody can read as a holder as a free turn", () => {
		writeFileSync(join(folder, "0.json"), "not a holder");
		expect(takeTurn("first", at(0)), "over a file of nonsense").toBe(true);
		expect(takeTurn("second", at(1)), "which the taker now holds").toBe(false);

		rmSync(join(folder, "0.json"));
		writeFileSync(join(folder, "0.json"), JSON.stringify({ pid: "1" }));
		expect(takeTurn("second", at(2)), "over a holder half written").toBe(true);
	});

	it("lapses a turn dated after now as it does one dated before", () => {
		takeTurn("first", at(TURN_MS));

		expect(takeTurn("second", at(1)), "dated just short of too far on").toBe(
			false,
		);
		expect(takeTurn("second", at(0)), "dated too far on to be held").toBe(true);
	});

	it("gives back only a turn taken by the time it is told of", () => {
		takeTurn("first", at(10));

		giveTurnBack("first", folder, 1, 9);
		expect(takeTurn("second", at(11)), "a turn taken since").toBe(false);

		giveTurnBack("first", folder, 1, 10);
		expect(takeTurn("second", at(12)), "a turn taken by then").toBe(true);
	});

	it("is kept through a start of its holder's process once passed on, until it lapses", () => {
		takeTurn("first", at(0, { pid: 111 }));
		const gone = { folder, alive: (pid: number) => pid !== 111 };

		passTurnOn("first", folder);

		expect(takeTurn("second", { ...gone, now: 1 }), "its process ended").toBe(
			false,
		);
		expect(
			takeTurn("second", { ...gone, now: TURN_MS }),
			"passed on, it still lapses",
		).toBe(true);
	});

	it("passes on no turn another session holds", () => {
		takeTurn("first", at(0, { pid: 111 }));

		passTurnOn("second", folder);

		expect(
			takeTurn("second", { folder, now: 1, alive: (pid) => pid !== 111 }),
			"the holder's process ended, and nothing kept its turn",
		).toBe(true);
	});

	it("gives the turn to one taker of many that ask in the same instant", async () => {
		const module = new URL(
			"../../../../lib/internal/reload/turn.ts",
			import.meta.url,
		).href;
		const script = `const { takeTurn } = await import(${JSON.stringify(module)});
const [folder, at, session] = process.argv.slice(1);
while (Date.now() < Number(at)) {}
console.log(takeTurn(session, { folder, now: 5, alive: () => true }));`;
		const start = Date.now() + 1_500;
		const takers = Array.from({ length: 8 }, (_, n) => {
			const child = spawn(
				process.execPath,
				[
					"--experimental-strip-types",
					"--no-warnings",
					"--input-type=module",
					"-e",
					script,
					folder,
					String(start),
					`taker-${n}`,
				],
				{ stdio: ["ignore", "pipe", "inherit"] },
			);
			let said = "";
			child.stdout.on("data", (chunk) => {
				said += String(chunk);
			});
			return new Promise<string>((resolve) => {
				child.on("close", () => resolve(said.trim()));
			});
		});

		const answers = await Promise.all(takers);

		expect(answers.filter((answer) => answer === "true")).toHaveLength(1);
		expect(answers.filter((answer) => answer === "false")).toHaveLength(7);
	}, 30_000); // any time: eight node processes start, wait a moment and answer.

	it("refuses nobody where a turn's place can't be read as a file", () => {
		mkdirSync(join(folder, "0.json"));

		expect(takeTurn("first", at(0)), "a folder where the turn goes").toBe(true);
		expect(() => giveTurnBack("first", folder)).not.toThrow();
		expect(() => passTurnOn("first", folder)).not.toThrow();
	});

	it("leaves nothing behind but the turn itself", () => {
		takeTurn("first", at(0));
		takeTurn("second", at(1));

		expect(readdirSync(folder)).toEqual(["0.json"]);
	});

	it("refuses nobody where turns can't be kept", () => {
		const file = join(folder, "a-file");
		writeFileSync(file, "");

		expect(
			takeTurn("first", { folder: join(file, "turns"), now: 0 }),
			"a folder that can't be made",
		).toBe(true);
		expect(
			() => giveTurnBack("first", join(file, "turns")),
			"and giving back there",
		).not.toThrow();
	});
});

describe("the next ask for a turn that was refused", () => {
	afterEach(() => vi.useRealTimers());

	it("hands each timer it arms to its caller, who can call the ask off", () => {
		vi.useFakeTimers();
		const asks: number[] = [];
		const armed: NodeJS.Timeout[] = [];

		askAgainAt(
			Date.now() + 5_000,
			() => asks.push(Date.now()),
			(timer) => armed.push(timer),
			1_000,
		);
		vi.advanceTimersByTime(1_000);
		expect(armed, "the first look's timer and the second's").toHaveLength(2);
		for (const timer of armed) clearTimeout(timer);
		vi.advanceTimersByTime(60_000);

		expect(asks, "once every timer is cleared").toEqual([]);
	});
});

// Armed with a session's id and a time alone, so it is given no folder:
// it gives back in the machine's own, as the runtime that armed it may
// be gone by then.
describe("a turn given back after a while", () => {
	const WHILE_MS = 200;

	afterEach(() => {
		rmSync(turnsFolder(), { recursive: true, force: true });
	});

	it("is held until then, and free after", async () => {
		const taken = Date.now() - 10;
		expect(takeTurn("first", { now: taken }), "the first").toBe(true);

		giveTurnBackAfter("first", taken + 1, WHILE_MS);

		await quietFor(WHILE_MS / 4, 1);
		expect(takeTurn("second"), "before the while is up").toBe(false);
		await until("the turn comes back", () => takeTurn("second"), 2_000);
	});

	it("stays with a session that took it since", async () => {
		const since = Date.now() - 10;
		expect(takeTurn("first"), "taken after the time named").toBe(true);

		giveTurnBackAfter("first", since, 20);

		await quietFor(20, 4);
		expect(takeTurn("second"), "the later turn stands").toBe(false);
	});

	it("leaves another session's turn alone", async () => {
		expect(takeTurn("another", { now: Date.now() - 10 }), "another's").toBe(
			true,
		);

		giveTurnBackAfter("first", Date.now(), 20);

		await quietFor(20, 4);
		expect(takeTurn("second"), "another's turn stands").toBe(false);
	});
});

/**
 * A parked session that parked paused: no message wakes it, since a
 * paused session takes a message with no turn, so a wake would start
 * a process to do nothing. A steer that wakes a parked session still
 * wakes it, or nothing could lift its pause; but where its person
 * paused it, another's words or resume start nothing there either, so
 * they wake nothing and wait in its inbox. What already waits there
 * counts too, taken in the order written: behind their own Stop,
 * which lifts their pause, another's words wake it, and behind a Pause
 * of theirs left since it parked they don't.
 */

import {
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Message } from "../../../lib/mesh/message.ts";
import {
	wakeParked,
	wakeSteered,
	wakes,
	watchWakingSteers,
} from "../../../lib/mesh/parked.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import { giveSteer, inboxOf } from "../../../lib/mesh/steer.ts";
import { until } from "../../support/until.ts";

const parked: Presence = {
	session: "s-parked",
	addresses: ["85PKB2", "8859FF67"],
	groups: ["#quest/wcjqsg"],
	worksOn: "The Harness, Part of the Machine",
	owns: ["agentic-harness.pi"],
	busy: false,
	state: "parked",
	at: "2026-11-06T16:00:00.000Z",
};

function message(over: Partial<Message> = {}): Message {
	return {
		v: 1,
		id: "2-80ECO2-1-aaaa",
		at: "2026-11-06T16:05:00.000Z",
		from: "80ECO2",
		to: ["@85PKB2"],
		text: "by when can you land it?",
		intent: "question",
		pid: 7,
		...over,
	};
}

const nothing = () => undefined;

/**
 * Put `steer`, as written, in 85PKB2's inbox under `root` as the
 * `nth` written there, whole as it lands; answers its file's name.
 */
function put(root: string, nth: number, steer: object): string {
	const inbox = inboxOf(root, "85PKB2");
	mkdirSync(inbox, { recursive: true });
	const name = `${nth}-0a1b.json`;
	writeFileSync(join(inbox, `${name}.tmp`), JSON.stringify(steer));
	renameSync(join(inbox, `${name}.tmp`), join(inbox, name));
	return name;
}

/** The sessions asked a wake for `steer`, as written, left in `one`'s inbox. */
function wokenBySteer(one: Presence, steer: object): Promise<string[]> {
	return wokenBySteers(one, [steer]);
}

/** The sessions asked a wake for `steers`, left in `one`'s inbox in that order. */
async function wokenBySteers(
	one: Presence,
	steers: readonly object[],
): Promise<string[]> {
	const root = mkdtempSync(join(tmpdir(), "parked-paused-"));
	try {
		steers.forEach((steer, at) => {
			put(root, at + 1, steer);
		});
		const asked: string[] = [];
		await wakeSteered(
			[one],
			root,
			() => true,
			(session) => asked.push(session),
		);
		return asked;
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

/** The sessions a message has woken, of `everyone`, all still parked. */
function wokenBy(one: Message, everyone: readonly Presence[]): string[] {
	const asked: string[] = [];
	wakeParked(
		one,
		everyone,
		nothing,
		() => true,
		(session) => asked.push(session),
	);
	return asked;
}

describe("a parked session that parked paused", () => {
	const byPerson: Presence = { ...parked, paused: true };
	const byCell: Presence = { ...parked, paused: true, pausedBy: "WCJQSG" };

	it("is woken by no message, whoever paused it, though the same message wakes one that parked unpaused", () => {
		for (const one of [
			message(),
			message({ intent: "hold" }),
			message({ intent: "pivot", to: ["#quest/wcjqsg"] }),
		]) {
			expect(wakes(one, parked, nothing), `${one.intent}, unpaused`).toBe(true);
			expect(wakes(one, byPerson, nothing), `${one.intent}, his pause`).toBe(
				false,
			);
			expect(wakes(one, byCell, nothing), `${one.intent}, a cell's`).toBe(
				false,
			);
		}
	});

	it("has its holder asked for no wake, beside one that parked unpaused", () => {
		const other: Presence = {
			...parked,
			session: "s-other",
			addresses: ["80ECO2"],
		};
		const awake: Presence = { ...parked, session: "s-unpaused" };
		const paused: Presence = { ...byPerson, session: "s-paused" };

		expect(wokenBy(message(), [other, awake, paused])).toEqual(["s-unpaused"]);
	});

	it("is woken by none of another's words or resume where its person paused it", async () => {
		for (const steer of [
			{ text: "carry on", from: "WCJQSG" },
			{ text: "", act: "resume", from: "WCJQSG" },
			{ text: "go on", act: "resume", from: "85PKB2" },
		] as const) {
			expect(
				await wokenBySteer(byPerson, steer),
				JSON.stringify(steer),
			).toEqual([]);
		}
	});

	it("is woken by another's words or resume where a cell paused it, which they end, as one that parked unpaused is", async () => {
		for (const steer of [
			{ text: "carry on", from: "85PKB2" },
			{ text: "", act: "resume", from: "85PKB2" },
		] as const) {
			for (const one of [byCell, parked]) {
				expect(
					await wokenBySteer(one, steer),
					JSON.stringify([steer, one.paused]),
				).toEqual(["s-parked"]);
			}
		}
	});

	it("is woken by the machine's answer to a secret ask, though its person paused it", async () => {
		const answer = {
			act: "answer",
			want: "secret-ask@2026-12-06T12:00:00Z",
			other: "released",
			from: "machine",
		};

		expect(await wokenBySteer(byPerson, answer)).toEqual(["s-parked"]);
	});

	it("is woken by another's words behind the person's own Stop, which lifts their pause once taken", async () => {
		const stop = { text: "", act: "stop", from: "joel" };
		const words = { text: "look at X", from: "WCJQSG" };

		expect(await wokenBySteers(byPerson, [stop, words])).toEqual(["s-parked"]);
		expect(
			await wokenBySteers(byPerson, [words, stop]),
			"words written before the Stop are read while still held",
		).toEqual([]);
	});

	it("is woken by an orchestrator's carry, though its person paused it", async () => {
		const carry = {
			act: "ordered-carry",
			to: "penelope",
			why: "the Mac",
			by: "WCJQSG",
			from: "WCJQSG",
		};

		expect(await wokenBySteer(byPerson, carry)).toEqual(["s-parked"]);
	});

	it("is woken by the person's words however their steer names them", async () => {
		for (const from of [undefined, "", "person", "Joel"]) {
			const words = {
				text: "carry on",
				...(from === undefined ? {} : { from }),
			};

			expect(await wokenBySteer(byPerson, words), String(from)).toEqual([
				"s-parked",
			]);
		}
	});

	it("is still woken by a Resume or a talk left in its steer inbox, whoever paused it", async () => {
		for (const steer of [
			{ text: "", act: "resume", from: "joel" },
			{ text: "carry on", from: "joel" },
		] as const) {
			for (const one of [byPerson, byCell]) {
				const root = mkdtempSync(join(tmpdir(), "parked-paused-"));
				try {
					giveSteer(root, "85PKB2", steer);
					const asked: string[] = [];
					await wakeSteered(
						[one],
						root,
						() => true,
						(session) => asked.push(session),
					);
					expect(asked, JSON.stringify([steer, one.pausedBy])).toEqual([
						"s-parked",
					]);
				} finally {
					rmSync(root, { recursive: true, force: true });
				}
			}
		}
	});
});

describe("a session that parked unpaused, with the person's Pause left for it since", () => {
	const pause = { text: "", act: "pause", from: "joel" };
	const words = { text: "look at X", from: "WCJQSG" };

	it("is woken by none of another's words written after the Pause, and by words written before it", async () => {
		expect(await wokenBySteers(parked, [pause, words]), "after it").toEqual([]);
		expect(await wokenBySteers(parked, [words, pause]), "before it").toEqual([
			"s-parked",
		]);
	});

	it("is woken by another's words once the person's own words follow the Pause", async () => {
		const theirs = { text: "carry on", from: "joel" };

		expect(await wokenBySteers(parked, [pause, theirs, words])).toEqual([
			"s-parked",
		]);
	});
});

describe("a holder watching the inbox of a parked session its person paused", () => {
	let root: string;
	let watching: { close(): void } | undefined;
	afterEach(() => {
		watching?.close();
		rmSync(root, { recursive: true, force: true });
	});

	/** Watch 85PKB2's inbox, held as `held` says each time it is asked. */
	function watched(held: () => Promise<"person" | undefined>) {
		root = mkdtempSync(join(tmpdir(), "parked-paused-"));
		const said: string[] = [];
		const reported: unknown[] = [];
		watching = watchWakingSteers({
			root,
			addresses: ["85PKB2"],
			waking: (file) => said.push(file),
			report: (error) => reported.push(error),
			held,
		});
		return { said, reported };
	}

	it("says the person's own talk alone, and another's passed over once nobody holds it", async () => {
		let hold: "person" | undefined = "person";
		const { said } = watched(() => Promise.resolve(hold));

		put(root, 1, { text: "look at X", from: "WCJQSG" });
		const theirs = put(root, 2, { text: "carry on", from: "joel" });
		await until("their own talk to be said", () => said.length > 0);
		expect(said, "another's was passed over").toEqual([theirs]);

		hold = undefined;
		put(root, 3, { text: "", act: "pause", from: "WCJQSG" });
		await until("what was passed over to be said", () => said.length > 1);
		expect(said, "asked again as the next steer landed").toEqual([
			theirs,
			"1-0a1b.json",
		]);
	});

	it("says another's words behind the person's own Stop", async () => {
		const { said } = watched(() => Promise.resolve("person"));

		put(root, 1, { text: "", act: "stop", from: "joel" });
		const words = put(root, 2, { text: "look at X", from: "WCJQSG" });

		await until("the words to be said", () => said.length > 0);
		expect(said).toEqual([words]);
	});

	it("says the person's own talk without asking who holds it", async () => {
		// Never answered: only another's words or resume wait on it.
		const { said } = watched(() => new Promise(() => undefined));

		const theirs = put(root, 1, { text: "carry on", from: "joel" });

		await until("their own talk to be said", () => said.length > 0);
		expect(said).toEqual([theirs]);
	});

	it("says another's words, and reports why, where who holds it can't be read or asked", async () => {
		for (const held of [
			() => Promise.reject(new Error("no presence to read")),
			() => {
				throw new Error("no presence to ask");
			},
		]) {
			const { said, reported } = watched(held);

			const words = put(root, 1, { text: "look at X", from: "WCJQSG" });

			await until("the words to be said", () => said.length > 0);
			expect(said).toEqual([words]);
			expect(reported.map(String)).toEqual([
				expect.stringContaining("no presence"),
			]);
			watching?.close();
			rmSync(root, { recursive: true, force: true });
		}
	});
});

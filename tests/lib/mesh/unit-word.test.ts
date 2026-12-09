/**
 * A watch for word of a unit, by a subject of the test's own: what the
 * watch hands its subject at each word, what a move carries of it, and
 * what a watch carried to where nothing tells says.
 */
import { describe, expect, it } from "vitest";
import type { Sensed } from "../../../lib/mesh/sensed.ts";
import {
	SETTLE_MS,
	takeUpUnitWord,
	type WordEnd,
	type WordSubject,
	watchUnitWord,
} from "../../../lib/mesh/unit-word.ts";
import {
	latest,
	standInClock,
	standInJobs,
	standInWatcher,
} from "../../support/sense-stand-ins.ts";

const UNIT = "lights/hall";
const WORK = "light-word";

/** A record telling that the light is `colour`. */
function record(colour: string, changed = false): Sensed {
	return {
		want: "sense@2026-12-05T17:00:00.000Z",
		state: "taken",
		seq: 1,
		told: [
			{
				unit: UNIT,
				at: "2026-12-05T17:00:00Z",
				changed: changed ? ["colour"] : [],
				fields: { colour: [colour] },
			},
		],
		unread: 0,
	};
}

/** A light, at rest once green, keeping what each word's reading was given. */
function light() {
	const known: { first: boolean; last: string | undefined }[] = [];
	const subject: WordSubject<string> = {
		unit: UNIT,
		label: "the hall light",
		sense: `${UNIT} on=colour`,
		work: WORK,
		rested: "turned green",
		standIn: (told, how) => {
			known.push(how);
			const [colour] = told.told[0]?.fields.colour ?? [];
			return colour === undefined
				? undefined
				: { stand: colour, since: (told.told[0]?.changed.length ?? 0) > 0 };
		},
		atRest: (stand) => stand === "green",
		rests: (stand) => `It is ${stand}.`,
		lastStood: (stand) => `It was ${stand ?? "never told"}.`,
		note: (id) => `Watched by ${id}.`,
		kept: {
			as: (stand) => ({ colour: stand }),
			from: (value) =>
				typeof value === "object" &&
				value !== null &&
				"colour" in value &&
				typeof value.colour === "string"
					? value.colour
					: undefined,
		},
	};
	return { subject, known };
}

/** A watch of the light over stand-ins. */
function watching() {
	const senses = standInWatcher();
	const jobs = standInJobs();
	const clock = standInClock();
	const ends: WordEnd[] = [];
	const deps = {
		watcher: () => senses.watcher,
		jobs: () => jobs.host,
		now: clock.now,
		later: clock.later,
	};
	const { subject, known } = light();
	const begin = () => {
		const word = watchUnitWord(subject, deps, (why) => ends.push(why));
		if (typeof word === "string") throw new Error(`not watched: ${word}`);
		return word;
	};
	const takeUp = (work: Record<string, unknown> & { kind: string }) =>
		takeUpUnitWord(
			work,
			WORK,
			() => subject,
			deps,
			() => {},
			(_unit, why) => ends.push(why),
		);
	return { senses, jobs, clock, ends, known, begin, takeUp };
}

describe("what a watch hands its subject at each word", () => {
	it("says the first word of a watch is its first, with nothing known before", () => {
		const stage = watching();
		stage.begin();

		latest(stage.senses).heard.word(record("red"));

		expect(stage.known).toEqual([{ first: true, last: undefined }]);
	});

	it("says a later word is no first one, with how it stood before", () => {
		const stage = watching();
		stage.begin();
		latest(stage.senses).heard.word(record("red"));

		latest(stage.senses).heard.word(record("amber", true));

		expect(stage.known.at(-1)).toEqual({ first: false, last: "red" });
	});

	// A reload's new watcher says the sense again, as a want newly
	// taken: its first word is how the unit stands, not a move.
	it("says the first word after a new load's watcher took over is a first one, with how it stood", () => {
		const stage = watching();
		const word = stage.begin();
		latest(stage.senses).heard.word(record("red"));
		const after = standInWatcher();

		word.rearm(() => after.watcher);
		latest(after).heard.word(record("amber"));
		latest(after).heard.word(record("amber"));

		expect(stage.known.slice(1)).toEqual([
			{ first: true, last: "red" },
			{ first: false, last: "amber" },
		]);
	});
});

describe("what a move carries of a watch", () => {
	it("carries how the unit last stood, as its subject keeps it", () => {
		const stage = watching();
		const word = stage.begin();
		latest(stage.senses).heard.word(record("red"));

		expect(word.carry.what()).toEqual({
			kind: WORK,
			unit: UNIT,
			startedAt: stage.clock.now(),
			stood: { colour: "red" },
		});
	});

	it("carries no standing where the node told nothing yet", () => {
		const stage = watching();
		const word = stage.begin();

		expect(word.carry.what()).toEqual({
			kind: WORK,
			unit: UNIT,
			startedAt: stage.clock.now(),
		});
	});

	it("hands the first word where it is taken up how the unit stood as it left", () => {
		const stage = watching();
		const taking = stage.takeUp({
			kind: WORK,
			unit: UNIT,
			startedAt: stage.clock.now(),
			stood: { colour: "red" },
		});

		taking?.start(stage.jobs.adopt("j7"));
		latest(stage.senses).heard.word(record("amber"));

		expect(stage.known).toEqual([{ first: true, last: "red" }]);
	});

	it("knows nothing of a standing its subject can't read back", () => {
		const stage = watching();
		const taking = stage.takeUp({
			kind: WORK,
			unit: UNIT,
			startedAt: stage.clock.now(),
			stood: "red, or so a record says",
		});

		taking?.start(stage.jobs.adopt("j7"));
		latest(stage.senses).heard.word(record("amber"));

		expect(stage.known).toEqual([{ first: true, last: undefined }]);
	});
});

describe("a watch carried to where nothing tells of its unit", () => {
	const carried = { kind: WORK, unit: UNIT };

	// The job came with it, so the session was told to expect word: it
	// is told that none will come, not left to wait out two hours.
	it("says so once the node has had three minutes, and watches no more", () => {
		const stage = watching();
		const taking = stage.takeUp({ ...carried, startedAt: stage.clock.now() });
		taking?.start(stage.jobs.adopt("j7"));

		stage.clock.advance(SETTLE_MS);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"Nothing on this machine has told of the hall light since this session was carried here. It was never told. Read it yourself when it matters.",
			},
		]);
		expect(stage.ends).toEqual(["told"]);
		expect(latest(stage.senses).stopped, "whether its sense was lowered").toBe(
			true,
		);
	});

	it("watches on where the node tells of it within that time", () => {
		const stage = watching();
		const taking = stage.takeUp({ ...carried, startedAt: stage.clock.now() });
		taking?.start(stage.jobs.adopt("j7"));
		latest(stage.senses).heard.word(record("red"));

		stage.clock.advance(SETTLE_MS);

		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.ends).toEqual([]);
	});
});

describe("a watch at rest", () => {
	it("tells at once where the node read it since the want", async () => {
		const stage = watching();
		const word = stage.begin();
		latest(stage.senses).heard.word(record("red"));
		await word.promised;

		latest(stage.senses).heard.word(record("green", true));

		expect(stage.jobs.outcomes).toEqual([{ summary: "It is green." }]);
	});

	it("tells of rest the node still had only once it has had time to read again", async () => {
		const stage = watching();
		const word = stage.begin();
		latest(stage.senses).heard.word(record("red"));
		await word.promised;

		latest(stage.senses).heard.word(record("green"));
		expect(stage.jobs.outcomes, "told at once").toEqual([]);
		stage.clock.advance(SETTLE_MS);

		expect(stage.jobs.outcomes).toEqual([{ summary: "It is green." }]);
	});
});

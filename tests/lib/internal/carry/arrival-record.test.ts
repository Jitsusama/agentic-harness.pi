/**
 * The record each arrival leaves in its quest's scratch, since a held
 * start's output ends with its hold.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type ArrivalRecord,
	arrivalLeftOf,
	arrivalRecordOf,
	leaveArrival,
	recordArrival,
	triedAgainBy,
} from "../../../../lib/internal/carry/arrival-record.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-arrived";

function read(scratch: string): ArrivalRecord {
	return JSON.parse(readFileSync(arrivalRecordOf(scratch, SESSION), "utf8"));
}

describe("what a hand types to try an arrival again", () => {
	it("names the quest, the machine it came from and the session, as pi-carry takes them", () => {
		expect(triedAgainBy("QEST-20261107-CARRY1", "tern", SESSION)).toContain(
			`type: pi-carry arrive QEST-20261107-CARRY1 --from tern --session ${SESSION}. `,
		);
	});

	it("is said for a machine named with dots and a session with underscores", () => {
		expect(triedAgainBy("QEST-1", "tern.example.com", "a_b")).toContain(
			"pi-carry arrive QEST-1 --from tern.example.com --session a_b. ",
		);
	});

	it("is nothing where a name isn't plain, since it is typed into a shell on another machine", () => {
		const plain = ["QEST-20261107-CARRY1", "tern", SESSION] as const;
		for (const odd of [
			"",
			"a b",
			"a;b",
			"$(id)",
			"`id`",
			"a'b",
			'a"b',
			"a|b",
			"a&b",
			"a>b",
			"a\nb",
			"a/b",
			"-rf",
			"--from",
			".hidden",
			"ü",
		]) {
			for (const at of [0, 1, 2]) {
				const [quest, from, session] = plain.map((name, index) =>
					index === at ? odd : name,
				);
				expect(
					triedAgainBy(quest ?? "", from ?? "", session ?? ""),
					`${JSON.stringify(odd)} as name ${at}`,
				).toBeUndefined();
			}
		}
	});
});

describe("what an arrival leaves beside its done file", () => {
	const AT = "2026-12-07T07:01:00.000Z";

	it("leaves why it gave up and the files it lacked, by name", () => {
		const handover = join(folder(made, "scratch"), "handover", "tern");

		leaveArrival(
			handover,
			SESSION,
			{
				at: AT,
				whole: false,
				said: [
					{ kind: "failed", why: "An earlier failure." },
					{ kind: "waiting", file: "done", waited: 600, lacking: ["x"] },
					{ kind: "failed", why: "No file came in 25 minutes." },
				],
			},
			["2026-12-06_session.jsonl"],
		);

		expect(arrivalLeftOf(handover, SESSION)).toBe(
			join(handover, `${SESSION}.arrival.json`),
		);
		expect(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		).toEqual({
			session: SESSION,
			at: AT,
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: ["2026-12-06_session.jsonl"],
		});
	});

	// The council on the change that added the file: a refused tree says
	// its why on its own line, never on a failed one, and went unsaid.
	it("leaves why a tree was refused, and the failure that followed it", () => {
		const handover = join(folder(made, "scratch"), "handover", "tern");
		const refused = {
			kind: "tree",
			path: "/home/arrived/src/app",
			branch: "topic",
			did: "refused",
			why: "Something of its own stands there.",
		} as const;
		const why = () =>
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")).why;

		leaveArrival(
			handover,
			SESSION,
			{ at: AT, whole: false, said: [refused] },
			[],
		);
		const alone = why();
		leaveArrival(
			handover,
			SESSION,
			{
				at: AT,
				whole: false,
				said: [
					{ ...refused, did: "cloned", path: "/home/arrived/src/other" },
					refused,
					{ kind: "failed", why: "Its notes couldn't be added." },
				],
			},
			[],
		);

		expect(alone).toBe(
			"The tree /home/arrived/src/app was refused: Something of its own stands there.",
		);
		expect(why()).toBe(
			"The tree /home/arrived/src/app was refused: Something of its own stands there. Its notes couldn't be added.",
		);
	});

	// A fenced command may write in its quest's scratch, the handover
	// too, and swap a folder there for a link to anywhere.
	it("leaves nothing, and takes nothing away, through a handover that is a link or lies under one", () => {
		const left = `${SESSION}.arrival.json`;
		for (const linked of ["handover", "tern"]) {
			const scratch = folder(made, "scratch");
			const elsewhere = folder(made, "elsewhere");
			const handover = join(scratch, "handover", "tern");
			if (linked === "handover") {
				mkdirSync(join(elsewhere, "tern"));
				symlinkSync(elsewhere, join(scratch, "handover"));
			} else {
				mkdirSync(join(scratch, "handover"));
				symlinkSync(join(elsewhere, "tern"), handover);
				mkdirSync(join(elsewhere, "tern"));
			}
			writeFileSync(join(elsewhere, "tern", left), "another's");

			for (const whole of [false, true]) {
				expect(
					() =>
						leaveArrival(handover, SESSION, { at: AT, whole, said: [] }, []),
					`${linked} a link, whole ${whole}`,
				).toThrow(/is a link or no folder/);
			}

			expect(readdirSync(join(elsewhere, "tern")), linked).toEqual([left]);
			expect(readFileSync(join(elsewhere, "tern", left), "utf8"), linked).toBe(
				"another's",
			);
		}
	});

	it("leaves what a hand types to try it again, where the arrival says so", () => {
		const handover = folder(made, "handover");
		const again = triedAgainBy("QEST-20261107-CARRY1", "tern", SESSION);

		leaveArrival(
			handover,
			SESSION,
			{ at: AT, whole: false, said: [], ...(again ? { again } : {}) },
			[],
		);

		expect(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		).toEqual({
			session: SESSION,
			at: AT,
			whole: false,
			why: "It ended not whole and said no why.",
			lacking: [],
			again: `On the machine it arrived on, as one who sees the folders its sessions see, type: pi-carry arrive QEST-20261107-CARRY1 --from tern --session ${SESSION}. It came whole where that exits 0 and its last line is of kind "sessions"; it starts no pi.`,
		});
	});

	it("leaves no such words where the arrival says none", () => {
		const handover = folder(made, "handover");

		leaveArrival(handover, SESSION, { at: AT, whole: false, said: [] }, []);

		expect(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		).not.toHaveProperty("again");
	});

	it("says that it said no why, where an arrival that wasn't whole said none", () => {
		const handover = folder(made, "handover");

		leaveArrival(handover, SESSION, { at: AT, whole: false, said: [] }, []);

		expect(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		).toMatchObject({
			why: "It ended not whole and said no why.",
			lacking: [],
		});
	});

	it("takes away what an earlier arrival left once one comes whole, and nothing else", () => {
		const handover = folder(made, "handover");
		leaveArrival(handover, SESSION, { at: AT, whole: false, said: [] }, []);
		writeFileSync(join(handover, `${SESSION}.done.json`), "{}");

		leaveArrival(handover, SESSION, { at: AT, whole: true, said: [] }, []);

		expect(
			existsSync(arrivalLeftOf(handover, SESSION)),
			"nothing says it gave up",
		).toBe(false);
		expect(
			existsSync(join(handover, `${SESSION}.done.json`)),
			"its done file stays",
		).toBe(true);
	});

	it("makes no handover folder for an arrival that came whole", () => {
		const handover = join(folder(made, "scratch"), "handover", "tern");

		leaveArrival(handover, SESSION, { at: AT, whole: true, said: [] }, []);

		expect(existsSync(handover), "nothing was made").toBe(false);
	});
});

describe("an arrival's record", () => {
	it("keeps every line an arrival said, and whether it came whole", () => {
		const scratch = folder(made, "scratch");
		const record: ArrivalRecord = {
			at: "2026-11-23T21:30:00.000Z",
			from: join(scratch, "handover", "optimus"),
			whole: false,
			said: [
				{
					kind: "tree",
					path: "/home/arrived/src/app",
					branch: "topic",
					did: "refused",
					why: "git couldn't clone it.",
				},
			],
		};

		recordArrival(scratch, SESSION, record);

		expect(arrivalRecordOf(scratch, SESSION)).toBe(
			join(scratch, "arrivals", `${SESSION}.json`),
		);
		expect(read(scratch)).toEqual(record);
	});

	// A fenced command of the quest can swap the folder for a link, and
	// the arrival, run outside its fence, would write wherever it led.
	it("writes nothing through an arrivals folder that is a link, saying so", () => {
		const scratch = folder(made, "scratch");
		const elsewhere = folder(made, "elsewhere");
		symlinkSync(elsewhere, join(scratch, "arrivals"));

		expect(() =>
			recordArrival(scratch, SESSION, {
				at: "2026-11-23T21:30:00.000Z",
				from: "optimus",
				whole: true,
				said: [],
			}),
		).toThrow(
			`${join(scratch, "arrivals")} is a link or no folder, so this arrival isn't recorded through it.`,
		);
		expect(readdirSync(elsewhere), "nothing was written there").toEqual([]);
	});

	it("writes a later arrival of the same session over the one before", () => {
		const scratch = folder(made, "scratch");
		const first: ArrivalRecord = {
			at: "2026-11-23T21:30:00.000Z",
			from: "optimus",
			whole: false,
			said: [],
		};
		const again: ArrivalRecord = { ...first, at: "later", whole: true };

		recordArrival(scratch, SESSION, first);
		recordArrival(scratch, SESSION, again);

		expect(read(scratch)).toEqual(again);
	});
});

/**
 * pi-carry, run as it stands, with a quest that has quests above it:
 * the machine it leaves gathers their READMEs from its own quests, and
 * only a room lays them where it arrives.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { sessionAddress } from "../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../lib/mesh/steer.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	carriedToWhereItRan,
	recordedFor,
	thisProcess,
} from "./support/carried-back.ts";
import {
	leavingWith,
	machineIn,
	piCarry,
	piCarrySaid,
} from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY7";
const HUB = "QEST-20261102-HUBQQQ";
const SESSION = "01a19111-pi-carry-above";
/** What names a machine a room: its node's worker socket. */
const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" };

/**
 * A room's environment: its quests named under its own home, as a
 * room's node names them, so no store of the machine the test runs on
 * is walked in their place.
 */
const onRoomOf = (room: { home: string; env: NodeJS.ProcessEnv }) => ({
	...room.env,
	...ROOM,
	PI_QUESTS_ROOT: join(room.home, "quests"),
});

const made: string[] = [];
afterEach(() => removeAll(made));

/** A quest's README naming `parent`. */
function readme(id: string, parent?: string): string {
	return `---\nid: ${id}\nkind: quest\n${parent ? `parent: ${parent}\n` : ""}status: active\npriority: active\nrank: 1\nstarted: 2026-11-01\nupdated: 2026-11-01\n---\n\n# ${id}\n`;
}

/** The scratches the machines share, under `cache`. */
const scratchesIn = (cache: string) =>
	join(cache, "pi", "agentic-harness.pi", "quest-workspace");

/**
 * A session of QUEST carried off a machine whose quests hold it under
 * HUB, answering the scratches it went to.
 */
async function carriedUnderHub(cache: string): Promise<string> {
	const from = await leavingWith(made, cache, QUEST, SESSION);
	const quests = join(from.home, "quests");
	for (const [id, parent] of [
		[QUEST, HUB],
		[HUB, undefined],
	] as const) {
		mkdirSync(join(quests, id), { recursive: true });
		writeFileSync(join(quests, id, "README.md"), readme(id, parent));
	}
	// Named as a room's node names it, so no store of the machine the
	// test runs on is read in its place.
	const carried = await piCarry(
		{ ...from.env, PI_QUESTS_ROOT: quests },
		QUEST,
		"--to",
		"elsewhere-machine",
	);
	expect(carried.code, "it was carried").toBe(0);
	return scratchesIn(cache);
}

/** pi-carry arriving with the session on a machine of `env`. */
const arriving = (env: NodeJS.ProcessEnv) =>
	piCarrySaid(
		env,
		"arrive",
		QUEST,
		"--from",
		thisMachine(),
		"--session",
		SESSION,
	);

describe("pi-carry, with a quest that has quests above it", () => {
	it("lays their READMEs on a room, and none on a machine with the person's desk", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const copy = join(scratches, ".above", QUEST, HUB, "README.md");

		const atDesk = await arriving(machineIn(made, "desk", cache).env);

		expect(atDesk.code, "it arrived at the desk").toBe(0);
		expect(
			existsSync(join(scratches, ".above", QUEST)),
			"a done file sets no session's rules where the person's quests live",
		).toBe(false);

		const onRoom = await arriving(onRoomOf(machineIn(made, "room", cache)));

		expect(onRoom.code, "it arrived on the room").toBe(0);
		expect(readFileSync(copy, "utf8")).toBe(readme(HUB));
	}, 60_000);

	it("keeps why they weren't laid in the arrival's record, which outlives its hold", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		mkdirSync(join(scratches, ".above"), { recursive: true });
		symlinkSync(folder(made, "elsewhere"), join(scratches, ".above", QUEST));

		const onRoom = await arriving(onRoomOf(machineIn(made, "room", cache)));

		expect(onRoom.code, "a session without its lead's rules still starts").toBe(
			0,
		);
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record.whole, "it came whole").toBe(true);
		expect(record, "and names no words to try it again").not.toHaveProperty(
			"again",
		);
		expect(record.unlaid).toMatch(
			/^The READMEs of the quests above QEST-20261107-CARRY7 weren't laid: .*is a link or no folder/,
		);
	}, 60_000);

	// A pi runs the harness it was started with: one started before
	// carries took these READMEs along writes a done file naming none.
	it("says a done file that names none, as an older pi writes, in its record, to the session and home", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const handover = join(scratches, QUEST, "handover");
		const file = join(handover, thisMachine(), `${SESSION}.done.json`);
		const { above, ...older } = JSON.parse(readFileSync(file, "utf8"));
		expect(above, "the carry named the hub's").toHaveLength(1);
		writeFileSync(file, JSON.stringify(older));
		const room = machineIn(made, "room", cache);

		const onRoom = await arriving(onRoomOf(room));

		expect(onRoom.code, "it still starts").toBe(0);
		const why =
			/^Its done file names no README of the quests above QEST-20261107-CARRY7, as a harness from before carries took them along writes one: /;
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record.unlaid).toMatch(why);
		const steers = takeSteers(
			inboxOf(
				join(room.home, ".local", "state", "pi", "agentic-harness.pi", "steer"),
				sessionAddress(SESSION),
			),
			"1",
		).steers;
		expect(
			steers.map((steer) => steer.text),
			"the session is told so once",
		).toEqual([
			expect.stringContaining(
				`the READMEs of the quests above its own weren't laid. ${record.unlaid} Unless this machine holds those READMEs already, in its own quests or as an earlier carry laid them, it is in no orchestration here`,
			),
		]);
		const home = JSON.parse(
			readFileSync(join(handover, "outbox", `${SESSION}.arrival.json`), "utf8"),
		);
		expect(home).toMatchObject({ whole: true, unlaid: record.unlaid });
		expect(record.unlaidSteer, "and its record keeps that it was told").toBe(
			"given",
		);
	}, 60_000);

	// What an arrival says dies with its hold, so a steer that failed
	// is kept where the why is.
	it("keeps in its record that the session couldn't be told, and says so on its own line", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const file = join(
			scratches,
			QUEST,
			"handover",
			thisMachine(),
			`${SESSION}.done.json`,
		);
		const older = JSON.parse(readFileSync(file, "utf8"));
		delete older.above;
		writeFileSync(file, JSON.stringify(older));
		const room = machineIn(made, "room", cache);
		const state = join(
			room.home,
			".local",
			"state",
			"pi",
			"agentic-harness.pi",
		);
		mkdirSync(state, { recursive: true });
		writeFileSync(join(state, "steer"), "no folder\n");

		const onRoom = await arriving(onRoomOf(room));

		expect(onRoom.code, "it still starts").toBe(0);
		expect(onRoom.stderr).toContain(
			`pi-carry: couldn't tell ${SESSION} that the READMEs of the quests above its own weren't laid: `,
		);
		expect(onRoom.stderr, "and where its record lies").toMatch(
			/weren't laid: [^\n]+; its arrival's record says what it wasn't told, \S+\/arrivals\/01a19111-pi-carry-above\.json\n/,
		);
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record.unlaid).toMatch(/^Its done file names no README/);
		expect(record.unlaidSteer).toBe("failed");
	}, 60_000);

	// No share of a session's quest brings a machine the quests above
	// it: each is held only where it was shared there by name.
	it("says which quests above it reads from carried copies, in its record, to the session and home", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const room = machineIn(made, "room", cache);
		const quests = join(room.home, "quests");
		mkdirSync(join(quests, QUEST), { recursive: true });
		writeFileSync(join(quests, QUEST, "README.md"), readme(QUEST, HUB));

		const onRoom = await arriving(onRoomOf(room));

		expect(onRoom.code, "it arrived on the room").toBe(0);
		expect(onRoom.stderr, "it says so on its own line").toContain(
			`pi-carry: ${SESSION} reads the README of each of ${HUB} from a copy a carry brought, since this machine's quests hold none; sharing each with ${thisMachine()} by name cures it.\n`,
		);
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record).toMatchObject({ copied: [HUB], copiedSteer: "given" });
		expect(record, "they were laid").not.toHaveProperty("unlaid");
		const steers = takeSteers(
			inboxOf(
				join(room.home, ".local", "state", "pi", "agentic-harness.pi", "steer"),
				sessionAddress(SESSION),
			),
			"1",
		).steers;
		expect(
			steers.map((steer) => steer.text),
			"the session is told so once",
		).toEqual([
			expect.stringContaining(
				`is read from a copy a carry brought: ${HUB}. A copy is as old as the carry that laid it`,
			),
		]);
		expect(steers[0]?.text).toContain(
			`\`mycelium share ${HUB} --to ${thisMachine()} --wait\``,
		);
		const home = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "handover", "outbox", `${SESSION}.arrival.json`),
				"utf8",
			),
		);
		expect(home).toMatchObject({ whole: true, copied: [HUB] });
	}, 60_000);

	it("says nothing of copies where the room's quests hold each quest above", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const room = machineIn(made, "room", cache);
		const quests = join(room.home, "quests");
		for (const [id, parent] of [
			[QUEST, HUB],
			[HUB, undefined],
		] as const) {
			mkdirSync(join(quests, id), { recursive: true });
			writeFileSync(join(quests, id, "README.md"), readme(id, parent));
		}

		const onRoom = await arriving(onRoomOf(room));

		expect(onRoom.code, "it arrived on the room").toBe(0);
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record).not.toHaveProperty("copied");
		expect(record).not.toHaveProperty("copiedSteer");
		expect(
			existsSync(
				inboxOf(
					join(
						room.home,
						".local",
						"state",
						"pi",
						"agentic-harness.pi",
						"steer",
					),
					sessionAddress(SESSION),
				),
			),
			"the session is steered of nothing",
		).toBe(false);
		const home = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "handover", "outbox", `${SESSION}.arrival.json`),
				"utf8",
			),
		);
		expect(home).not.toHaveProperty("copied");
	}, 60_000);

	// One steer folder serves every steer of an arrival, so the one that
	// fails first takes no other's outcome with it.
	it("keeps that it couldn't be told of them where the steer of its older logs failed first", async () => {
		const { state, before, done, to, record } = await carriedToWhereItRan(
			made,
			QUEST,
			SESSION,
		);
		// Its record names a process elsewhere, so its older log is left.
		recordedFor(SESSION)(join(state("quest-workflow"), "sessions"), before, {
			...thisProcess(),
			hostId: "another-desk",
		});
		const older = JSON.parse(readFileSync(done, "utf8"));
		delete older.above;
		writeFileSync(done, JSON.stringify(older));
		writeFileSync(state("steer"), "no folder\n");

		const onRoom = await arriving(onRoomOf(to));

		expect(onRoom.code, "it still starts").toBe(0);
		expect(onRoom.stderr).toContain(
			"pi-carry: couldn't tell the session of the older logs left",
		);
		expect(record()).toMatchObject({
			unlaid: expect.stringMatching(/^Its done file names no README/),
			unlaidSteer: "failed",
		});
	}, 60_000);

	// A session's pi reads the quests root its config names, where no
	// node names one for it.
	it("walks the quests root the session's own pi reads, where its config names one", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const room = machineIn(made, "room", cache);
		const quests = join(room.home, "configured");
		mkdirSync(join(quests, QUEST), { recursive: true });
		writeFileSync(join(quests, QUEST, "README.md"), readme(QUEST, HUB));
		const config = join(room.home, ".config", "pi", "agentic-harness.pi");
		mkdirSync(config, { recursive: true });
		writeFileSync(
			join(config, "config.json"),
			JSON.stringify({
				version: 1,
				sections: { "quest-workflow": { questsRoot: quests } },
			}),
		);

		const onRoom = await arriving({ ...room.env, ...ROOM });

		expect(onRoom.code, "it arrived on the room").toBe(0);
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record).toMatchObject({ copied: [HUB] });
	}, 60_000);

	it("says nothing of copies off a room, though an earlier arrival's stand", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		const room = machineIn(made, "room", cache);
		const first = await arriving(onRoomOf(room));
		expect(first.code, "it arrived on a room first").toBe(0);
		const desk = machineIn(made, "desk", cache);
		const quests = join(desk.home, "quests");
		mkdirSync(join(quests, QUEST), { recursive: true });
		writeFileSync(join(quests, QUEST, "README.md"), readme(QUEST, HUB));

		const atDesk = await arriving({ ...desk.env, PI_QUESTS_ROOT: quests });

		expect(atDesk.code, "it arrived at the desk").toBe(0);
		expect(
			existsSync(join(scratches, ".above", QUEST, HUB, "README.md")),
			"the room's arrival laid a copy",
		).toBe(true);
		const record = JSON.parse(
			readFileSync(
				join(scratches, QUEST, "arrivals", `${SESSION}.json`),
				"utf8",
			),
		);
		expect(record).not.toHaveProperty("copied");
		expect(atDesk.stderr).not.toContain("from a copy a carry brought");
	}, 60_000);

	// No session comes with either, so no pi starts here to be told:
	// trees no session held are asked for under their quest's own id and
	// set no rules, and a session's done file sets its quest's though
	// its own file didn't come. The room's quests hold the quest alone,
	// so a session that came would read the one above from a copy.
	it.each([
		[
			"trees no session held, which leave the copy a session's carry laid",
			QUEST,
		],
		[
			"a session whose own file didn't come, which lays its quest's copy",
			SESSION,
		],
	])(
		"says nothing of the quests above for %s",
		async (_, asked) => {
			const cache = folder(made, "cache");
			const scratches = scratchesIn(cache);
			const handover = join(scratches, QUEST, "handover");
			const copy = join(scratches, ".above", QUEST, HUB);
			const alone = asked === QUEST;
			if (alone) {
				mkdirSync(copy, { recursive: true });
				writeFileSync(join(copy, "README.md"), readme(HUB));
			}
			mkdirSync(join(handover, thisMachine()), { recursive: true });
			writeFileSync(
				join(handover, thisMachine(), `${asked}.done.json`),
				JSON.stringify({
					session: asked,
					quest: QUEST,
					cwd: "~",
					trees: [],
					above: alone ? [] : [{ quest: HUB, readme: readme(HUB) }],
				}),
			);
			const room = machineIn(made, "room", cache);
			const quests = join(room.home, "quests");
			mkdirSync(join(quests, QUEST), { recursive: true });
			writeFileSync(join(quests, QUEST, "README.md"), readme(QUEST, HUB));

			const onRoom = await piCarry(
				onRoomOf(room),
				"arrive",
				QUEST,
				"--from",
				thisMachine(),
				"--session",
				asked,
			);

			expect(onRoom.code, "it arrived on the room").toBe(0);
			expect(
				existsSync(join(copy, "README.md")),
				"the quest's copy stands",
			).toBe(true);
			const record = JSON.parse(
				readFileSync(
					join(scratches, QUEST, "arrivals", `${asked}.json`),
					"utf8",
				),
			);
			expect(record.whole, "it came whole").toBe(true);
			for (const field of ["unlaid", "unlaidSteer", "copied", "copiedSteer"]) {
				expect(record).not.toHaveProperty(field);
			}
			expect(
				existsSync(
					join(
						room.home,
						".local",
						"state",
						"pi",
						"agentic-harness.pi",
						"steer",
					),
				),
				"nothing is steered of anything",
			).toBe(false);
			const home = JSON.parse(
				readFileSync(join(handover, "outbox", `${asked}.arrival.json`), "utf8"),
			);
			expect(home).not.toHaveProperty("unlaid");
			expect(home).not.toHaveProperty("copied");
		},
		60_000,
	);

	// Its quest's other sessions here go on under what stood, so the
	// why is kept where a hand reads it, though no pi starts to be told.
	it.each([
		[
			"they couldn't be laid",
			[{ quest: HUB, readme: readme(HUB) }],
			/^The READMEs of the quests above QEST-20261107-CARRY7 weren't laid: .*is a link or no folder/,
		],
		[
			"its done file names none, as an older pi writes",
			undefined,
			/^Its done file names no README of the quests above QEST-20261107-CARRY7/,
		],
	])(
		"keeps why none was laid for a session whose own file didn't come, where %s",
		async (_, above, why) => {
			const cache = folder(made, "cache");
			const scratches = scratchesIn(cache);
			const handover = join(scratches, QUEST, "handover");
			mkdirSync(join(scratches, ".above"), { recursive: true });
			symlinkSync(folder(made, "elsewhere"), join(scratches, ".above", QUEST));
			mkdirSync(join(handover, thisMachine()), { recursive: true });
			writeFileSync(
				join(handover, thisMachine(), `${SESSION}.done.json`),
				JSON.stringify({
					session: SESSION,
					quest: QUEST,
					cwd: "~",
					trees: [],
					...(above === undefined ? {} : { above }),
				}),
			);
			const room = machineIn(made, "room", cache);

			const onRoom = await arriving(onRoomOf(room));

			expect(onRoom.code, "it arrived on the room").toBe(0);
			const record = JSON.parse(
				readFileSync(
					join(scratches, QUEST, "arrivals", `${SESSION}.json`),
					"utf8",
				),
			);
			expect(record.whole, "it came whole").toBe(true);
			expect(record.unlaid).toMatch(why);
			expect(record, "no steer was tried").not.toHaveProperty("unlaidSteer");
			expect(onRoom.stderr).toContain(record.unlaid);
			const home = JSON.parse(
				readFileSync(
					join(handover, "outbox", `${SESSION}.arrival.json`),
					"utf8",
				),
			);
			expect(home).toMatchObject({ whole: true, unlaid: record.unlaid });
			expect(
				existsSync(
					join(
						room.home,
						".local",
						"state",
						"pi",
						"agentic-harness.pi",
						"steer",
					),
				),
				"no pi starts here to be steered",
			).toBe(false);
		},
		60_000,
	);
});

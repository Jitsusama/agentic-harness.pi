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
import { leavingWith, machineIn, piCarry } from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY7";
const HUB = "QEST-20261102-HUBQQQ";
const SESSION = "01a19111-pi-carry-above";
/** What names a machine a room: its node's worker socket. */
const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock" };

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
	piCarry(env, "arrive", QUEST, "--from", thisMachine(), "--session", SESSION);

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

		const onRoom = await arriving({
			...machineIn(made, "room", cache).env,
			...ROOM,
		});

		expect(onRoom.code, "it arrived on the room").toBe(0);
		expect(readFileSync(copy, "utf8")).toBe(readme(HUB));
	}, 60_000);

	it("keeps why they weren't laid in the arrival's record, which outlives its hold", async () => {
		const cache = folder(made, "cache");
		const scratches = await carriedUnderHub(cache);
		mkdirSync(join(scratches, ".above"), { recursive: true });
		symlinkSync(folder(made, "elsewhere"), join(scratches, ".above", QUEST));

		const onRoom = await arriving({
			...machineIn(made, "room", cache).env,
			...ROOM,
		});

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

		const onRoom = await arriving({ ...room.env, ...ROOM });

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
	}, 60_000);
});

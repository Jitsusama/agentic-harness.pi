/**
 * The record of the person's own lines, driven through pi's events:
 * each line pi reads as theirs is appended to the day's file as it is
 * read, with the session it was said to and the quest that session had
 * loaded, and words that are nobody's own are not.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { automatedText } from "../../../lib/internal/automated.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { ASKING_FROM_OUTSIDE, RESUMED_TEXT } from "../../../lib/mesh/steer.ts";
import { later, loaded, ROOM, START } from "./told-session.ts";

/** The session `loaded` makes, and a quest for it to be on. */
const SESSION = "the-session";
const QUEST = "QEST-20261204-ABC123";

let base: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
	// A machine its node named, so no case reads this one's name.
	// Only the machine's name is read from `env`: the record and the
	// session's quest go where the process's own state is, which the
	// suite's setup points at a folder of its own.
	base = mkdtempSync(join(tmpdir(), "own-lines-wiring-"));
	mkdirSync(join(base, "mycelium"), { recursive: true });
	named("saturn");
	env = { XDG_STATE_HOME: base };
	rmSync(stateDir("own-lines"), { recursive: true, force: true });
	rmSync(sessionRecord(), { force: true });
});

afterEach(() => {
	vi.useRealTimers();
	rmSync(base, { recursive: true, force: true });
});

/** The machine's node names it `machine`. */
function named(machine: string): void {
	writeFileSync(join(base, "mycelium", "machine"), `${machine}\n`);
}

/** Every file the record holds, by name. */
function files(): string[] {
	const folder = stateDir("own-lines");
	return existsSync(folder) ? readdirSync(folder).sort() : [];
}

/** The quest workflow's record of the session. */
function sessionRecord(): string {
	return join(stateDir("quest-workflow"), "sessions", `${SESSION}.json`);
}

/** Say that the session has `quest` loaded. */
function onQuest(quest: string): void {
	mkdirSync(join(stateDir("quest-workflow"), "sessions"), { recursive: true });
	writeFileSync(sessionRecord(), JSON.stringify({ quest }));
}

/** The lines the record keeps in the file `name`. */
function keptIn(name: string): unknown[] {
	let text: string;
	try {
		text = readFileSync(join(stateDir("own-lines"), name), "utf8");
	} catch {
		return [];
	}
	return text
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as unknown);
}

/** The file of the day the cases start on, on the machine they name. */
const TODAY = "2026-12-04-from-saturn.jsonl";

/** The lines the record keeps for that day. */
const kept = () => keptIn(TODAY);

describe("a line the person says", () => {
	it("is kept as it is read, with its session, the quest loaded, the machine and its words", async () => {
		onQuest(QUEST);
		const session = loaded([], env);
		await session.start();

		const line = await session.says("merge it once the gate passes");

		expect(kept()).toEqual([
			{
				at: new Date(line.timestamp).toISOString(),
				session: SESSION,
				address: "ESESSION",
				quest: QUEST,
				machine: "saturn",
				how: "typed",
				words: "merge it once the gate passes",
			},
		]);
	});

	it("says no quest for a session that has none loaded, and the one loaded since", async () => {
		const session = loaded([], env);
		await session.start();

		await session.says("first");
		onQuest(QUEST);
		later(1);
		await session.says("second");

		expect(kept().map((line) => (line as { quest: unknown }).quest)).toEqual([
			null,
			QUEST,
		]);
	});

	it("is kept when said from the launcher, in the frame it came in and marked so", async () => {
		const session = loaded([], env);
		await session.start();

		await session.talks();

		expect(kept()).toEqual([
			expect.objectContaining({
				how: "outside",
				words: `[The person${ASKING_FROM_OUTSIDE}: answer first.]\n\nhi`,
			}),
		]);
	});

	it("is kept as a start's on a cloud room, where pi's command line handed it over", async () => {
		const argv = process.argv;
		const given = "carry on with the build";
		process.argv = ["node", "pi", "--session", SESSION, given];
		try {
			const session = loaded([], { ...env, ...ROOM });
			await session.start();

			await session.reads(given);

			expect(kept()).toEqual([
				expect.objectContaining({ how: "start", words: given }),
			]);
		} finally {
			process.argv = argv;
		}
	});

	it("is kept in a session nobody reads, as one a client drives", async () => {
		const session = loaded([], env);
		await session.start();
		session.unread();

		await session.says("carry on");

		expect(kept()).toEqual([expect.objectContaining({ words: "carry on" })]);
	});

	// Council 000066: a room's clock runs in UTC, so his evening's lines
	// there went to the next day's file.
	it("goes to the day's file as the person's zone reads it, where a start names one", async () => {
		vi.setSystemTime(new Date(Date.UTC(2026, 11, 5, 4, 30)));
		const session = loaded([], { ...env, PI_PERSON_ZONE: "America/Toronto" });
		await session.start();

		await session.says("good night");

		expect(files()).toEqual(["2026-12-04-from-saturn.jsonl"]);
	});

	// Read at every line, a name its node gave the machine part way
	// through split one session's day over two files.
	it("keeps a session's lines under the machine's name as it first read it", async () => {
		const session = loaded([], env);
		await session.start();

		await session.says("first");
		named("jupiter");
		await session.says("second");

		expect(files()).toEqual([TODAY]);
		expect(kept(), "both in it").toHaveLength(2);
	});
});

describe("a line the record can't keep", () => {
	/** Put a file where the record's folder goes. */
	const blocked = () => {
		mkdirSync(join(stateDir("own-lines"), ".."), { recursive: true });
		writeFileSync(stateDir("own-lines"), "a file where the folder should be");
	};

	// Council 000066: dropped in silence, a record that stopped hearing
	// lines was found out days later, by the lines it lacked.
	it("is still read by the session, which is told once that its lines aren't kept", async () => {
		blocked();
		const session = loaded([], env);
		await session.start();

		// The handler that reads a line throws nothing for either.
		await expect(session.says("first")).resolves.toBeDefined();
		await expect(session.says("second")).resolves.toBeDefined();

		expect(session.notified(), "said once").toHaveLength(1);
		expect(session.notified()[0], "saying what is lost").toMatch(
			/record of the lines you say/,
		);
	});
});

describe("words that are nobody's own", () => {
	it("are not kept: the harness's, a peer's steer, a bare resume", async () => {
		const session = loaded([], env);
		await session.start();

		await session.reads(automatedText("a job ended", "its result"));
		await session.reads(`[ABC123${ASKING_FROM_OUTSIDE}: answer first.]\n\nhi`);
		await session.reads(RESUMED_TEXT);

		expect(files(), "no file is made").toEqual([]);
	});

	it("are not kept from a fleet's subagent, which listens for nothing", async () => {
		const session = loaded([], { ...env, SUBAGENT_RUN_ID: "run-1" });
		await session.start();

		await session.says("a brief");

		expect(files(), "no file is made").toEqual([]);
	});
});

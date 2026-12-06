/**
 * The asks a machine's sessions opened for looks and to-dos, kept
 * until closed where every session of a quest reads them.
 */
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askKept,
	askOfLook,
	askOfToDo,
	askRenews,
	asksKeptOff,
	dropAsk,
	keepAsk,
	lookOfAsk,
	toDoOfAsk,
} from "../../../lib/mesh/asks-kept.ts";
import { KEEP_MS } from "../../../lib/mesh/retention.ts";

let root: string;

beforeEach(() => {
	root = join(mkdtempSync(join(tmpdir(), "asks-kept-")), "asks");
});

afterEach(() => {
	rmSync(join(root, ".."), { recursive: true, force: true });
});

const now = Date.parse("2026-12-06T03:00:00.000Z");
const look = {
	of: askOfLook("look-1"),
	ask: "ask-20261206T0300-3f2a",
	message: "1796526000000-7M6JKG-1-aaaaaaaa",
	from: "7M6JKG",
	at: new Date(now).toISOString(),
	said: "5f1d0c2a",
};

/** The names of the asks kept, the folder's own left out. */
const files = () => readdirSync(root).filter((name) => name.endsWith(".json"));

describe("an ask kept until it is closed", () => {
	it("is read back under what it is of, in a folder made for it, and no other", () => {
		keepAsk(root, look, now);

		expect(askKept(root, look.of, now)).toEqual(look);
		expect(askKept(root, askOfLook("look-2"), now)).toBeUndefined();
		expect(
			askKept(root, askOfToDo("QEST-20261021-7M6JKG", "look-1"), now),
		).toBeUndefined();
	});

	it("gives way to a later one of the same thing", () => {
		keepAsk(root, look, now);
		keepAsk(root, { ...look, ask: "ask-20261206T0301-9c1d" }, now);

		expect(askKept(root, look.of, now)?.ask).toBe("ask-20261206T0301-9c1d");
		expect(files()).toHaveLength(1);
	});

	it("is forgotten once closed, and closing what was never kept does nothing", () => {
		keepAsk(root, look, now);

		dropAsk(root, look.of);
		dropAsk(root, look.of);

		expect(askKept(root, look.of, now)).toBeUndefined();
		expect(files()).toEqual([]);
	});

	it("keeps a to-do's by its quest and its name, so two quests' to-dos of one name stand apart", () => {
		const one = { ...look, of: askOfToDo("QEST-1", "login") };
		const other = { ...look, of: askOfToDo("QEST-2", "login"), ask: "ask-2" };
		keepAsk(root, one, now);
		keepAsk(root, other, now);

		expect(askKept(root, one.of, now)?.ask).toBe(look.ask);
		expect(askKept(root, other.of, now)?.ask).toBe("ask-2");
	});

	// The message it names is kept a week, and a word against one that
	// is gone answers nothing.
	it("reads as none once its message's time is past, and is swept at the next keeping", () => {
		keepAsk(root, look, now);
		const [name] = files();
		const old = new Date(now);
		utimesSync(join(root, name ?? ""), old, old);

		expect(askKept(root, look.of, now + KEEP_MS - 1)).toEqual(look);
		expect(askKept(root, look.of, now + KEEP_MS)).toBeUndefined();

		const later = {
			...look,
			of: askOfLook("look-2"),
			at: new Date(now + KEEP_MS).toISOString(),
		};
		keepAsk(root, later, now + KEEP_MS);
		expect(files()).toHaveLength(1);
		expect(askKept(root, later.of, now + KEEP_MS)).toEqual(later);
	});

	it("never sweeps the one it just kept, whatever time it is told", () => {
		// The file's own time is the machine's clock, so one kept at a time
		// said to be weeks on would be past its week by that clock.
		const far = Date.now() + 3 * KEEP_MS;
		const later = { ...look, at: new Date(far).toISOString() };

		keepAsk(root, later, far);

		expect(askKept(root, later.of, far)).toEqual(later);
	});

	it("reads a torn file, or one of another thing or shape, as none kept", () => {
		keepAsk(root, look, now);
		const [name] = files();
		const file = join(root, name ?? "");

		writeFileSync(file, "{");
		expect(askKept(root, look.of, now)).toBeUndefined();
		writeFileSync(file, JSON.stringify({ ...look, of: askOfLook("look-9") }));
		expect(askKept(root, look.of, now)).toBeUndefined();
		writeFileSync(file, JSON.stringify({ ...look, message: 7 }));
		expect(askKept(root, look.of, now)).toBeUndefined();
		writeFileSync(file, JSON.stringify({ ...look, at: "lately" }));
		expect(askKept(root, look.of, now)).toBeUndefined();
		writeFileSync(file, JSON.stringify({ ...look, said: undefined }));
		expect(askKept(root, look.of, now)).toBeUndefined();
	});

	it("keeps its title where it has one, for the line that closes it", () => {
		keepAsk(root, { ...look, title: "The TLS Floor" }, now);

		expect(askKept(root, look.of, now)?.title).toBe("The TLS Floor");
	});
});

describe("every ask kept", () => {
	const toDo = {
		...look,
		of: askOfToDo("QEST-20261021-7M6JKG", "eero-login"),
		ask: "ask-20261206T0300-9c1d",
	};

	const listed = async (at = now) =>
		(await asksKeptOff(root, at)).sort((one, other) =>
			one.of < other.of ? -1 : 1,
		);

	it("is listed, each as it was kept, and none where no folder is", async () => {
		expect(await asksKeptOff(join(root, "none"), now)).toEqual([]);

		keepAsk(root, look, now);
		keepAsk(root, toDo, now);

		expect(await listed()).toEqual([look, toDo]);
	});

	it("leaves out one past its week, a torn file, a folder, and one under another name than its own", async () => {
		keepAsk(root, look, now);
		keepAsk(root, toDo, now);
		writeFileSync(join(root, `${"0".repeat(32)}.json`), JSON.stringify(look));
		writeFileSync(join(root, `${"1".repeat(32)}.json`), "{");
		writeFileSync(join(root, "notes.txt"), JSON.stringify(look));
		mkdirSync(join(root, `${"2".repeat(32)}.json`));

		expect(await listed()).toEqual([look, toDo]);
		expect(await listed(now + KEEP_MS)).toEqual([]);
	});

	// Told nothing is kept, a reader would open every ask again.
	it.skipIf(process.getuid?.() === 0)(
		"throws where the folder is there and can't be listed",
		async () => {
			keepAsk(root, look, now);
			chmodSync(root, 0o000);
			try {
				await expect(asksKeptOff(root, now)).rejects.toThrow();
			} finally {
				chmodSync(root, 0o700);
			}
		},
	);

	it("keeps the session that opened it, which stays while its address moves", async () => {
		keepAsk(root, { ...look, session: "session-1" }, now);

		expect(await asksKeptOff(root, now)).toEqual([
			{ ...look, session: "session-1" },
		]);
	});
});

describe("an ask kept nearly as long as its message is", () => {
	const DAY = 24 * 60 * 60 * 1000;

	it("is said again in its place from a day before its message is forgotten", () => {
		expect([
			askRenews(look, now),
			askRenews(look, now + KEEP_MS - DAY - 1),
			askRenews(look, now + KEEP_MS - DAY),
		]).toEqual([false, false, true]);
	});
});

describe("what a kept ask is of", () => {
	it("is a look by its id, or a to-do by its quest and name, and never both", () => {
		expect([
			lookOfAsk(askOfLook("look-1")),
			toDoOfAsk(askOfLook("look-1")),
		]).toEqual(["look-1", undefined]);
		expect([
			lookOfAsk(askOfToDo("QEST-20261021-7M6JKG", "eero|login")),
			toDoOfAsk(askOfToDo("QEST-20261021-7M6JKG", "eero|login")),
		]).toEqual([
			undefined,
			{ quest: "QEST-20261021-7M6JKG", id: "eero|login" },
		]);
	});

	// A to-do's quest is read as a file's name in the to-dos folder.
	it("is no to-do where its quest is no name a file could go by", () => {
		expect([
			toDoOfAsk("to-do|../../elsewhere|eero-login"),
			toDoOfAsk("to-do|a/b|eero-login"),
			toDoOfAsk("to-do|..|eero-login"),
		]).toEqual([undefined, undefined, undefined]);
	});

	it("is nothing for a name of neither", () => {
		expect([lookOfAsk("hold|1"), toDoOfAsk("to-do|only")]).toEqual([
			undefined,
			undefined,
		]);
	});
});

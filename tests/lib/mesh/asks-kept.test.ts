/**
 * The asks a machine's sessions opened for looks and to-dos, kept
 * until closed where every session of a quest reads them.
 */
import {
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
	dropAsk,
	keepAsk,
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
});

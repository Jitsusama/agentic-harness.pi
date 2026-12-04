/**
 * An ask from another machine is held, on the person's own machine, to
 * one waiting for that machine at a time and to none for the same item
 * and command within an hour of Joel's no, whatever the session that
 * sent it held itself to.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NEVER_THROUGH } from "../../../../lib/internal/fence/fence.ts";
import {
	type Filing,
	fileRoomAsk,
} from "../../../../lib/internal/secrets/room-ask.ts";
import { NO_STANDS_MS } from "../../../../lib/internal/secrets/room-ask-bounds.ts";
import { until } from "../../../support/until.ts";

/** What an ask refused before Joel saw it says first. */
const UNSEEN = "refused before it reached Joel: ";
const ONE_WAITS = `${UNSEEN}that machine already has an ask waiting on Joel, and one waits at a time`;
const NO_STANDS = `${UNSEEN}Joel said no to this item for this command from that machine within the hour`;

let runtime: string;
/** The moment the cases' clock says. */
let clock: number;

/** The folder asks are filed in. */
const asks = (): string => join(runtime, "secret-asks");
/** The folder the bounds are kept in. */
const kept = (): string => join(runtime, "secret-asks-from");

beforeEach(() => {
	runtime = mkdtempSync(join(tmpdir(), "room-ask-bounds-"));
	clock = 1_800_000_000_000;
	// A daemon that answers asks is known by its socket being there.
	mkdirSync(join(runtime, "daemons"));
	writeFileSync(join(runtime, "daemons", "secret-asks.sock"), "");
});

afterEach(() => {
	rmSync(runtime, { recursive: true, force: true });
});

/** A body a session on another machine sends, with `over` laid on it. */
function body(over: Record<string, unknown> = {}): string {
	return JSON.stringify({
		kind: "secret-ask",
		item: "op://Work/Registry/token",
		argv: ["curl", "https://example.com/list"],
		why: "To read the registry's list.",
		given: "TOKEN",
		minutes: 2,
		...over,
	});
}

/** Where an ask is filed in these cases, with `over` laid on it. */
function filing(over: Partial<Filing> = {}): Filing {
	return {
		machine: "room-8",
		session: "ABC123",
		runtimeDir: runtime,
		projects: [],
		signal: new AbortController().signal,
		waitsMs: 5_000,
		now: () => clock,
		...over,
	};
}

/** The asks in the folder that read as asks, as their files say them. */
function filed(): Record<string, unknown>[] {
	if (!existsSync(asks())) return [];
	return readdirSync(asks())
		.filter((name) => name.endsWith(".ask.json"))
		.flatMap((name) => {
			try {
				return [JSON.parse(readFileSync(join(asks(), name), "utf8"))];
			} catch {
				// A case's torn file is no ask.
				return [];
			}
		});
}

/** Answers the ask from `machine`, as the daemon would, once it is there. */
async function answer(machine: string, said: object): Promise<void> {
	const from = () => filed().find((ask) => ask.from === machine);
	await until(`an ask from ${machine} is filed`, () => from() !== undefined);
	const id = String(from()?.id);
	writeFileSync(
		join(asks(), `${id}.answer.json`),
		JSON.stringify({ version: 1, id, ...said }),
	);
}

/** Files an ask and has Joel say no to it. */
async function refusedByJoel(
	sent = body(),
	over: Partial<Filing> = {},
): Promise<void> {
	const ended = fileRoomAsk(sent, filing(over));
	await answer(over.machine ?? "room-8", {
		state: "refused",
		why: "refused by Joel",
	});
	expect(await ended).toEqual({ state: "refused", why: "refused by Joel" });
}

describe("one ask waiting for a machine at a time", () => {
	it("refuses a machine's second ask while its first waits, and Joel sees one line", async () => {
		const first = fileRoomAsk(body(), filing());
		await until("the first is filed", () => filed().length === 1);

		const second = await fileRoomAsk(
			body({ item: "op://Work/Other/token" }),
			filing({ session: "XYZ789" }),
		);

		expect(second).toEqual({ state: "refused", why: ONE_WAITS });
		expect(filed(), "one line waits on Joel").toHaveLength(1);
		await answer("room-8", { state: "ran", exit: 0, why: "" });
		await first;
	});

	// In one process the two are judged in turn with the lock or without
	// it, so this holds only the bound. The lock itself is the next
	// case's, which fails with it removed (the round on #2730, G).
	it("files one of two a machine sends in the same moment", async () => {
		const both = [
			fileRoomAsk(body(), filing()),
			fileRoomAsk(body({ item: "op://Work/Other/token" }), filing()),
		];
		await answer("room-8", { state: "ran", exit: 0, why: "" });

		const ended = await Promise.all(both);

		expect(
			ended.map((one) => one.state).sort(),
			"one ran and one was refused",
		).toEqual(["ran", "refused"]);
		expect(ended.find((one) => one.state === "refused")?.why).toBe(ONE_WAITS);
	});

	it("files nothing while another filing for the machine is being judged, and says so when that doesn't end", {
		// The lock's wait on one live holder, which nothing here shortens.
		timeout: 30_000,
	}, async () => {
		mkdirSync(kept());
		// Held by a process that lives: this one's parent.
		writeFileSync(join(kept(), "room-8.lock"), String(process.ppid));

		const ended = await fileRoomAsk(body(), filing());

		expect(ended).toEqual({
			state: "refused",
			why: `${UNSEEN}that machine's asks are arriving faster than they can be judged one at a time`,
		});
		expect(filed(), "an ask was filed past the one being judged").toEqual([]);
	});

	it("takes a machine's name in other capitals for the same machine", async () => {
		const first = fileRoomAsk(body(), filing({ machine: "Room-8" }));
		await until("the first is filed", () => filed().length === 1);

		const second = await fileRoomAsk(body(), filing({ machine: "room-8" }));

		expect(second).toEqual({ state: "refused", why: ONE_WAITS });
		await answer("Room-8", { state: "ran", exit: 0, why: "" });
		await first;
	});

	it("lets another machine ask while the first's waits", async () => {
		const first = fileRoomAsk(body(), filing());
		await until("the first is filed", () => filed().length === 1);

		const other = fileRoomAsk(body(), filing({ machine: "room-9" }));
		await answer("room-9", { state: "ran", exit: 0, why: "" });

		expect((await other).state).toBe("ran");
		await answer("room-8", { state: "ran", exit: 0, why: "" });
		await first;
	});

	it("lets the machine ask again once its ask is answered", async () => {
		const first = fileRoomAsk(body(), filing());
		await answer("room-8", { state: "ran", exit: 0, why: "" });
		await first;

		const again = fileRoomAsk(body(), filing());
		await answer("room-8", { state: "ran", exit: 1, why: "" });

		expect((await again).state).toBe("ran");
	});

	it("doesn't count an ask whose answer is written but not yet read", async () => {
		mkdirSync(asks());
		writeFileSync(
			join(asks(), "left.ask.json"),
			JSON.stringify({ id: "left", asked_ms: clock, from: "room-8" }),
		);
		writeFileSync(join(asks(), "left.answer.json"), "{}");

		const ended = fileRoomAsk(body(), filing());
		await until("it is filed", () => filed().length === 2);
		rmSync(join(asks(), "left.ask.json"));
		await answer("room-8", { state: "ran", exit: 0, why: "" });

		expect((await ended).state).toBe("ran");
	});

	it("holds to an ask a killed filing left behind only for the longest one may take", async () => {
		mkdirSync(asks());
		writeFileSync(
			join(asks(), "left.ask.json"),
			JSON.stringify({ id: "left", asked_ms: clock, from: "room-8" }),
		);
		// The cases' wait on Joel, the longest run and the grace after it.
		const longest = 5_000 + 30 * 60_000 + 60_000;

		clock += longest - 1;
		expect(await fileRoomAsk(body(), filing())).toEqual({
			state: "refused",
			why: ONE_WAITS,
		});

		clock += 1;
		const ended = fileRoomAsk(body(), filing());
		await until("it is filed", () => filed().length === 2);
		rmSync(join(asks(), "left.ask.json"));
		await answer("room-8", { state: "ran", exit: 0, why: "" });
		expect((await ended).state).toBe("ran");
	});

	it("isn't kept out by this machine's own ask, or a file that is no ask", async () => {
		mkdirSync(asks());
		writeFileSync(
			join(asks(), "own.ask.json"),
			JSON.stringify({ id: "own", asked_ms: clock, tree: "/home/joel" }),
		);
		writeFileSync(join(asks(), "torn.ask.json"), "{");

		const ended = fileRoomAsk(body(), filing());
		await answer("room-8", { state: "ran", exit: 0, why: "" });

		expect((await ended).state).toBe("ran");
	});
});

describe("Joel's no, standing for the hour", () => {
	it("refuses the same item and command from the machine, unseen, whoever there asks", async () => {
		await refusedByJoel();

		const again = await fileRoomAsk(
			body({ why: "Please, it is needed.", given: "OTHER", minutes: 9 }),
			filing({ session: "XYZ789" }),
		);

		expect(again).toEqual({ state: "refused", why: NO_STANDS });
		expect(filed(), "Joel saw it again").toEqual([]);
	});

	it.each([
		[
			"another command",
			body({ argv: ["curl", "https://example.com/other"] }),
			"room-8",
		],
		["another item", body({ item: "op://Work/Other/token" }), "room-8"],
		["the same from another machine", body(), "room-9"],
	])("still asks Joel for %s", async (_what, sent, machine) => {
		await refusedByJoel();

		const ended = fileRoomAsk(sent, filing({ machine }));
		await answer(machine, { state: "ran", exit: 0, why: "" });

		expect((await ended).state).toBe("ran");
	});

	it("asks Joel again once the hour has passed, and not a moment before", async () => {
		await refusedByJoel();

		clock += NO_STANDS_MS - 1;
		expect(await fileRoomAsk(body(), filing())).toEqual({
			state: "refused",
			why: NO_STANDS,
		});

		clock += 1;
		const ended = fileRoomAsk(body(), filing());
		await answer("room-8", { state: "ran", exit: 0, why: "" });
		expect((await ended).state).toBe("ran");
	});

	it("leaves a no standing when the clock is set back", async () => {
		await refusedByJoel();

		clock -= 3 * NO_STANDS_MS;

		expect(await fileRoomAsk(body(), filing())).toEqual({
			state: "refused",
			why: NO_STANDS,
		});
	});

	it("keeps an earlier no while a later one is kept beside it", async () => {
		const other = body({ item: "op://Work/Other/token" });
		await refusedByJoel();
		clock += 60_000;
		await refusedByJoel(other);

		expect((await fileRoomAsk(body(), filing())).why).toBe(NO_STANDS);
		expect((await fileRoomAsk(other, filing())).why).toBe(NO_STANDS);
	});

	it.each([
		["ran", { state: "ran", exit: 1, why: "" }],
		["ran out", { state: "expired", why: "nobody answered" }],
	])("keeps no refusal for an ask that %s", async (_how, said) => {
		const first = fileRoomAsk(body(), filing());
		await answer("room-8", said);
		await first;

		const again = fileRoomAsk(body(), filing());
		await answer("room-8", { state: "ran", exit: 0, why: "" });

		expect((await again).state).toBe("ran");
	});

	it("keeps the no where the fence lets nothing through, naming neither item nor command", async () => {
		await refusedByJoel();

		const record = readFileSync(join(kept(), "room-8.no.json"), "utf8");

		expect(statSync(kept()).mode & 0o777, "Joel's alone").toBe(0o700);
		expect(
			NEVER_THROUGH,
			"the fence isn't told to keep the folder out",
		).toContain("secret-asks-from");
		expect(NEVER_THROUGH).toContain("secret-asks");
		expect(record, "the item is named").not.toContain("Registry");
		expect(record, "the command is named").not.toContain("example.com");
		expect(
			// The asks' own staging folder aside, which a whole write leaves.
			readdirSync(asks()).filter((name) => name !== ".writing"),
			"something was left among the asks, where the daemon reads",
		).toEqual([]);
	});

	/** Leaves an ask of `machine`'s among the asks, answered as `state`. */
	function leftAnswered(
		state: string,
		over: { machine?: string; asked?: number; argv?: string[] } = {},
	): void {
		mkdirSync(asks(), { recursive: true });
		writeFileSync(
			join(asks(), "left.ask.json"),
			JSON.stringify({
				id: "left",
				asked_ms: over.asked ?? clock,
				from: over.machine ?? "room-8",
				item: "op://Work/Registry/token",
				argv: over.argv ?? ["curl", "https://example.com/list"],
			}),
		);
		writeFileSync(
			join(asks(), "left.answer.json"),
			JSON.stringify({ version: 1, id: "left", state, why: "" }),
		);
	}

	// The round on #2730, B: the no was kept only once the filing that
	// waited read it, and an answered ask no longer counted as waiting,
	// so a re-ask sent in between reached Joel again.
	it("holds a re-ask to a no the filing that waited on it hasn't read yet, or never will", async () => {
		leftAnswered("refused");

		const ended = await fileRoomAsk(body(), filing({ session: "XYZ789" }));

		expect(ended).toEqual({ state: "refused", why: NO_STANDS });
		expect(filed().map((ask) => ask.id)).toEqual(["left"]);
	});

	it.each([
		["one that ran", () => leftAnswered("ran")],
		[
			"a no to another machine",
			() => leftAnswered("refused", { machine: "room-9" }),
		],
		[
			"a no to another command",
			() => leftAnswered("refused", { argv: ["curl", "x"] }),
		],
		[
			"a no asked for an hour ago",
			() => leftAnswered("refused", { asked: clock - NO_STANDS_MS }),
		],
	])(
		"isn't held by an answered ask left lying that is %s",
		async (_what, leave) => {
			leave();

			const ended = fileRoomAsk(body(), filing());
			await until("it is filed", () => filed().length === 2);
			const id = String(filed().find((ask) => ask.id !== "left")?.id);
			writeFileSync(
				join(asks(), `${id}.answer.json`),
				JSON.stringify({ version: 1, id, state: "ran", exit: 0, why: "" }),
			);

			expect((await ended).state).toBe("ran");
		},
	);

	// The same round, D: a no that couldn't be written threw, which the
	// other machine read as an ask that couldn't be filed, and the ask
	// was taken back, so neither machine held itself to Joel's no.
	it("says Joel's no and holds to it where the no can't be written", async () => {
		mkdirSync(join(kept(), "room-8.no.json"), { recursive: true });

		await refusedByJoel();
		const again = await fileRoomAsk(body(), filing());

		expect(again).toEqual({ state: "refused", why: NO_STANDS });
		expect(
			readdirSync(asks()).filter((name) => name.endsWith(".answer.json")),
			"the answered ask wasn't left to say the no",
		).toHaveLength(1);
	});

	it("reads a record that isn't one as no refusal", async () => {
		await refusedByJoel();
		writeFileSync(join(kept(), "room-8.no.json"), '{"what": 1}');

		const ended = fileRoomAsk(body(), filing());
		await answer("room-8", { state: "ran", exit: 0, why: "" });

		expect((await ended).state).toBe("ran");
	});
});

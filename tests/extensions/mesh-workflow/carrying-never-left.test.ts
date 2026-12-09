/**
 * A session that carried and stayed open here, since its close failed,
 * takes prompts again once its node says that carry failed before
 * anything started on the machine it was for: the carry's own mark
 * asks at each look, so a prompt, a steer and a reload find it lifted
 * together, and what held the session as one that left is let go.
 *
 * On 8 December a push failed after a carry closed its session;
 * nothing had started anywhere, and a session whose close had failed
 * too would have taken nothing for good, with no start coming to ask.
 */

import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { carriedAwayWorkflow } from "../../../extensions/carried-away-workflow/index.ts";
import {
	type CarriedContext,
	carryThisSession,
} from "../../../extensions/mesh-workflow/carrying.ts";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { carryFailedFileOf } from "../../../lib/internal/carry/carry-failed.ts";
import {
	carryUnderWay,
	closeLanded,
} from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	letIn,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";

const QUEST = "QEST-20261208-NEVER0";
const OTHER = "QEST-20261208-NEVER1";
const IDS = [
	"s-failed",
	"s-went",
	"s-earlier",
	"s-screen",
	"s-linked",
	"s-ran",
	"s-stale",
	"s-unsaid",
	"s-hosted",
	"s-again",
	"s-closed",
	"s-order",
	"s-latch",
	"s-other",
	"s-threw",
	"s-unsent",
	"s-gone",
	"s-both",
];

/** What a session that carried to penelope is turned away with. */
const LEFT =
	"This session was carried to penelope and is closing here, so it takes nothing here: what it took now would stay in a log it has left. `mycelium sessions` says where each session runs.";

/** What a session says once its carry to penelope is said to have failed at its push. */
const STAYED =
	"This session's carry to penelope failed at its push, as its node said, before anything started there, so it never left: it takes prompts here again.";

const made: string[] = [];
afterEach(() => {
	for (const id of IDS) {
		closeLanded(id);
		letIn(id);
	}
	// What one carry left in the quests' handovers is none of the next's.
	for (const quest of [QUEST, OTHER]) {
		rmSync(join(questWorkspacesRoot(), quest), {
			recursive: true,
			force: true,
		});
	}
	removeAll(made);
});

/** A session as carrying reads it, idle, with what its screen was told where it has one. */
function session(id: string, screen = false) {
	const home = folder(made, "home");
	const file = join(folder(made, "sessions"), `2026-12-08_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	const said: string[] = [];
	const ctx: CarriedContext = {
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => file,
			getSessionName: () => "Carry me",
			getCwd: () => home,
		} as unknown as CarriedContext["sessionManager"],
		isIdle: () => true,
		hasUI: screen,
		ui: {
			notify: (line: string) => said.push(line),
		} as unknown as CarriedContext["ui"],
	};
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		join(sessionRegistryDir(), `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: home,
			quest: QUEST,
			openedAt: "2026-12-08T07:00:00.000Z",
		}),
	);
	return { ctx, home, said, file };
}

/** A carry of `id` from here under another quest, an hour ago, that nothing came back from. */
function carriedEarlier(id: string): number {
	const earlier = join(
		questWorkspacesRoot(),
		OTHER,
		"handover",
		thisMachine(),
		`${id}.done.json`,
	);
	mkdirSync(dirname(earlier), { recursive: true });
	const at = Date.now() - 60 * 60_000;
	writeFileSync(
		earlier,
		JSON.stringify({
			session: id,
			quest: OTHER,
			cwd: "~",
			trees: [],
			at: new Date(at).toISOString(),
		}),
	);
	utimesSync(earlier, at / 1000, at / 1000);
	return at;
}

/** What a look that threw `threw` says, once for each thing thrown. */
const threwSaid = (threw: string) =>
	`couldn't look whether its carry to penelope ever left (${threw}), so it stays as carried here and each look asks again; this is said again only where what a look threw changes.`;

/**
 * The word a node leaves beside the done file `done` that the carry
 * which wrote it failed at `step`, its push unless a test says
 * otherwise, before anything started.
 */
function nodeSaysFailed(id: string, done: string, step = "push"): void {
	const { at } = JSON.parse(readFileSync(done, "utf8")) as { at: string };
	writeFileSync(
		carryFailedFileOf(dirname(done), id),
		JSON.stringify({
			session: id,
			carry: "c-1",
			to: "penelope",
			step,
			done: at,
			at: new Date().toISOString(),
		}),
	);
}

/** Whether a prompt typed into `ctx`'s session is taken, as the start that turns sessions away answers it. */
function takesPrompt(ctx: CarriedContext): boolean {
	const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
	carriedAwayWorkflow()({
		on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) =>
			handlers.set(name, handler),
	} as never);
	const answer = handlers.get("input")?.(
		{ text: "hello", source: "interactive" },
		ctx,
	);
	return answer === undefined;
}

/** What standard error took while `act` ran. */
function stderrOf(act: () => void): string[] {
	const written: string[] = [];
	const stderr = vi
		.spyOn(process.stderr, "write")
		.mockImplementation((text) => {
			written.push(String(text));
			return true;
		});
	try {
		act();
	} finally {
		stderr.mockRestore();
	}
	return written;
}

describe("a session that carried and stayed open here", () => {
	it("takes prompts again once its node said that carry failed before it left", async () => {
		const { ctx, home } = session("s-failed");
		let told = 0;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
		});
		const before = turnedAway("s-failed");
		const heldBefore = carryUnderWay("s-failed");
		nodeSaysFailed("s-failed", done);

		let after: string | undefined = "unasked";
		const written = stderrOf(() => {
			after = turnedAway("s-failed");
		});

		expect(before, "until its node said so").toBe(LEFT);
		expect(heldBefore, "its doors held for its close").toBe("penelope");
		expect(after, "once its node said so").toBeUndefined();
		expect(takesPrompt(ctx), "a typed prompt is taken").toBe(true);
		expect(told, "whoever latched it as carried is told once").toBe(1);
		expect(written, "with no screen, standard error says why").toEqual([
			`carry: s-failed: ${STAYED}\n`,
		]);
		expect(
			carryUnderWay("s-failed"),
			"its doors are let go, so its node's next carry isn't refused",
		).toBeUndefined();
		expect(existsSync(done), "the failed carry's done file stands").toBe(false);
		expect(
			existsSync(join(dirname(done), "s-failed.carry-dropped.json")),
			"set aside beside where it stood",
		).toBe(true);
	});

	it("says so once, and nothing at the looks after", async () => {
		const { ctx, home } = session("s-failed");
		let told = 0;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
		});
		nodeSaysFailed("s-failed", done);

		const written = stderrOf(() => {
			turnedAway("s-failed");
			turnedAway("s-failed");
			takesPrompt(ctx);
		});

		expect(written).toHaveLength(1);
		expect(told).toBe(1);
	});

	// By then its done file is set aside and its hold let go, and only
	// an answer that it never left lifts its mark: a write that threw
	// past that left it taking nothing, and nothing left to lift it.
	it("takes prompts again though standard error is closed as it would say so", async () => {
		const { ctx, home } = session("s-closed");
		let told = 0;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
		});
		nodeSaysFailed("s-closed", done);
		let tried = 0;
		const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => {
			tried += 1;
			throw new Error("write EPIPE");
		});

		let after: string | undefined = "unasked";
		try {
			after = turnedAway("s-closed");
		} finally {
			stderr.mockRestore();
		}

		expect(after, "once its node said so").toBeUndefined();
		expect(tried, "times it tried to say so").toBe(1);
		expect(takesPrompt(ctx), "a typed prompt is taken").toBe(true);
		expect(told, "whoever latched it as carried is told once").toBe(1);
	});

	// A window handed to the join, whose close still hangs, writes to
	// nothing until its latch is told: said first, the one line went
	// nowhere, and the mark it lifts as it is said never says it again.
	it("tells whoever latched it as carried before it says so", async () => {
		const { ctx, home } = session("s-order");
		const written: string[] = [];
		const saidBy: number[] = [];
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => saidBy.push(written.length),
		});
		nodeSaysFailed("s-order", done);
		const stderr = vi
			.spyOn(process.stderr, "write")
			.mockImplementation((text) => {
				written.push(String(text));
				return true;
			});

		try {
			turnedAway("s-order");
		} finally {
			stderr.mockRestore();
		}

		expect(saidBy, "lines said by the time its latch was told").toEqual([0]);
		expect(written).toEqual([`carry: s-order: ${STAYED}\n`]);
	});

	// Its done file is set aside and its hold let go by then: stopped
	// there, it took nothing and nothing was left to lift its mark.
	it("takes prompts again, and says so, though whoever latched it couldn't be told", async () => {
		const { ctx, home } = session("s-latch");
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => {
				throw new Error("its latch is gone");
			},
		});
		nodeSaysFailed("s-latch", done);

		let after: string | undefined = "unasked";
		const written = stderrOf(() => {
			after = turnedAway("s-latch");
		});

		expect(after, "once its node said so").toBeUndefined();
		expect(written).toEqual([`carry: s-latch: ${STAYED}\n`]);
		expect(takesPrompt(ctx), "a typed prompt is taken").toBe(true);
	});

	// The doors that look at its mark read any throw as a context gone,
	// and one of them stops looking for good: a look that can't be made
	// answers what the mark said until then, and the next is made anew.
	it("stays as carried at a look that throws, and takes prompts at the next that doesn't", async () => {
		const { ctx, home } = session("s-threw");
		let broken = false;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			now: () => {
				if (broken) throw new Error("no clock");
				return Date.now();
			},
		});
		nodeSaysFailed("s-threw", done);

		broken = true;
		let during: string | undefined = "unasked";
		const written = stderrOf(() => {
			during = turnedAway("s-threw");
		});
		broken = false;

		expect(during, "at the look that threw").toBe(LEFT);
		expect(written, "what it threw is said").toEqual([
			`carry: s-threw: ${threwSaid("no clock")}\n`,
		]);
		expect(existsSync(done), "its done file stands").toBe(true);
		expect(turnedAway("s-threw"), "at the look after").toBeUndefined();
	});

	// A look that throws every time left a session shut beside its
	// node's word with no line anywhere to find it by; one line for
	// each thing thrown is enough, and a line a look would fill a
	// host's journal.
	it("says what a look threw once, however many looks throw the same after", async () => {
		const { ctx, home } = session("s-threw");
		const done = await carryThisSession(ctx, "penelope", {
			home,
			now: () => {
				throw new Error("no clock\nat all");
			},
		});
		nodeSaysFailed("s-threw", done);

		const written = stderrOf(() => {
			turnedAway("s-threw");
			turnedAway("s-threw");
			turnedAway("s-threw");
		});

		expect(written).toEqual([
			`carry: s-threw: ${threwSaid("no clock at all")}\n`,
		]);
		expect(turnedAway("s-threw"), "it stays as carried").toBe(LEFT);
	});

	// What threw first may pass and something else hold it shut after:
	// said once only, the line a person finds names a cause long gone.
	// A look whose every throw differs is cut off all the same.
	it("says what a look threw again where it changes, and no more than four times for one mark", async () => {
		const { ctx, home } = session("s-threw");
		let looks = 0;
		const threw = ["no clock", "no clock", "no disk", "no clock"];
		const done = await carryThisSession(ctx, "penelope", {
			home,
			now: () => {
				looks += 1;
				throw new Error(threw[looks - 1] ?? `look ${looks}`);
			},
		});
		nodeSaysFailed("s-threw", done);
		looks = 0;

		const written = stderrOf(() => {
			for (let look = 0; look < 9; look++) turnedAway("s-threw");
		});

		expect(written).toEqual([
			`carry: s-threw: ${threwSaid("no clock")}\n`,
			`carry: s-threw: ${threwSaid("no disk")}\n`,
			`carry: s-threw: ${threwSaid("no clock")}\n`,
			`carry: s-threw: ${threwSaid("look 5")}\n`,
		]);
	});

	// A window is where its person looks: a look that throws said on
	// standard error alone is drawn over by the screen and never seen.
	it("says what a look threw on its screen where it has one, and not on standard error", async () => {
		const { ctx, home, said } = session("s-threw", true);
		const done = await carryThisSession(ctx, "penelope", {
			home,
			now: () => {
				throw new Error("no clock");
			},
		});
		nodeSaysFailed("s-threw", done);

		const written = stderrOf(() => turnedAway("s-threw"));

		expect(said).toEqual([threwSaid("no clock")]);
		expect(written).toEqual([]);
	});

	// The doors that ask read a throw as a context gone, and one stops
	// asking for good: a write that throws must not become the look's.
	it("stays as carried, and throws nothing, where standard error is closed as a look throws", async () => {
		const { ctx, home } = session("s-threw");
		const done = await carryThisSession(ctx, "penelope", {
			home,
			now: () => {
				throw new Error("no clock");
			},
		});
		nodeSaysFailed("s-threw", done);
		const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => {
			throw new Error("write EPIPE");
		});

		let during: string | undefined = "unasked";
		try {
			during = turnedAway("s-threw");
		} finally {
			stderr.mockRestore();
		}

		expect(during).toBe(LEFT);
	});

	// A start its node proved never left this machine is said as that:
	// read as "its start", the line would say something started.
	it("says a start that was never sent as one, where that is the step its node names", async () => {
		const { ctx, home } = session("s-unsent");
		const done = await carryThisSession(ctx, "penelope", { home });
		nodeSaysFailed("s-unsent", done, "start-unsent");

		const written = stderrOf(() => turnedAway("s-unsent"));

		expect(written).toEqual([
			"carry: s-unsent: This session's carry to penelope failed at its start, which was never sent, as its node said, before anything started there, so it never left: it takes prompts here again.\n",
		]);
		expect(turnedAway("s-unsent")).toBeUndefined();
	});

	// Its done file is written by then, so the carry went: a context
	// gone stale as it bundled, which throws at any read, reported it as
	// refused, and a second carry wrote its work again.
	it("answers its done file and stays as carried where its context went stale once that file was written", async () => {
		const { ctx, home } = session("s-gone");
		const file = join(
			questWorkspacesRoot(),
			QUEST,
			"handover",
			thisMachine(),
			"s-gone.done.json",
		);
		const gone = Object.defineProperty({ ...ctx }, "sessionManager", {
			get: () => {
				if (existsSync(file)) throw new Error("This extension ctx is stale");
				return ctx.sessionManager;
			},
		}) as CarriedContext;

		const done = await carryThisSession(gone, "penelope", { home });
		const before = turnedAway("s-gone");
		nodeSaysFailed("s-gone", done);
		let after: string | undefined = "unasked";
		const written = stderrOf(() => {
			after = turnedAway("s-gone");
		});

		expect(done, "the done file it wrote").toBe(file);
		expect(before, "it is marked as carried").toBe(LEFT);
		expect(after, "and its mark still asks of that carry").toBeUndefined();
		expect(written).toEqual([`carry: s-gone: ${STAYED}\n`]);
	});

	// The session ran here again in another pi, which carried it under
	// the same quest: that carry's done file took the place of this
	// window's, and its failing says nothing of the one this window
	// made, which went. Let in on it, this window took prompts into a
	// session that had gone on elsewhere since.
	it("stays as carried where the carry its node says failed is a later one, made by another pi", async () => {
		const { ctx, home } = session("s-other");
		const done = await carryThisSession(ctx, "penelope", { home });
		const held = JSON.parse(readFileSync(done, "utf8")) as { at: string };
		const later = new Date(Date.parse(held.at) + 1_000).toISOString();
		writeFileSync(done, JSON.stringify({ ...held, at: later }));
		nodeSaysFailed("s-other", done);

		const written = stderrOf(() => turnedAway("s-other"));

		expect(turnedAway("s-other"), "its own carry went").toBe(LEFT);
		expect(written, "nothing is said").toEqual([]);
		expect(takesPrompt(ctx), "a typed prompt is taken").toBe(false);
		expect(existsSync(done), "the later carry's done file stands").toBe(true);
	});

	it("says so on its screen where it has one, and not on standard error", async () => {
		const { ctx, home, said } = session("s-screen", true);
		const done = await carryThisSession(ctx, "penelope", { home });
		nodeSaysFailed("s-screen", done);

		const written = stderrOf(() => turnedAway("s-screen"));

		expect(said).toEqual([STAYED]);
		expect(written).toEqual([]);
	});

	// A host's conversation has a screen only while a window views it,
	// so its journal is told too.
	it("says so on its screen and on standard error where a host runs it", async () => {
		const { ctx, home, said } = session("s-hosted", true);
		const uninstall = installHost({ kind: "pi-durable" } as unknown as Host);

		let written: string[] = [];
		try {
			const done = await carryThisSession(ctx, "penelope", { home });
			nodeSaysFailed("s-hosted", done);
			written = stderrOf(() => turnedAway("s-hosted"));
		} finally {
			letIn("s-hosted");
			closeLanded("s-hosted");
			uninstall();
		}

		expect(said).toEqual([STAYED]);
		expect(written).toEqual([`carry: s-hosted: ${STAYED}\n`]);
	});

	// A carry asked once the hold of the one before had its time takes
	// its own hold before it marks the session, and the mark it finds is
	// asked first: the session is leaving again, so a line that it takes
	// prompts would be untrue as it is said.
	it("says its next carry is under way, and not that it takes prompts, where one holds it as the word is found", async () => {
		const { ctx, home } = session("s-again");
		let told = 0;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
		});
		nodeSaysFailed("s-again", done);
		closeLanded("s-again");
		const written: string[] = [];
		const stderr = vi
			.spyOn(process.stderr, "write")
			.mockImplementation((text) => {
				written.push(String(text));
				return true;
			});

		try {
			await carryThisSession(ctx, "kestrel", { home });
		} finally {
			stderr.mockRestore();
		}

		expect(written.filter((line) => line.includes("never left"))).toEqual([
			"carry: s-again: This session's carry to penelope failed at its push, as its node said, before anything started there, so it never left; its carry to kestrel is under way, so it takes nothing here until that ends.\n",
		]);
		expect(told, "whoever latched it as carried is told").toBe(1);
		expect(turnedAway("s-again"), "once that carry carried").toContain(
			"was carried to kestrel",
		);
	});

	// Left standing, the quest's next carry pushes that done file again
	// as it is, so the one line that says it never left says that too.
	it("says which done file couldn't be set aside, and takes prompts all the same", async () => {
		const { ctx, home } = session("s-linked");
		const done = await carryThisSession(ctx, "penelope", { home });
		nodeSaysFailed("s-linked", done);
		const handover = dirname(done);
		const real = `${handover}.real`;
		renameSync(handover, real);
		symlinkSync(real, handover);

		const written = stderrOf(() => turnedAway("s-linked"));

		expect(written).toEqual([
			`carry: s-linked: ${STAYED} Its done file, ${done}, couldn't be set aside, so a later carry of its quest would push it again: look at what stands there by hand. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.\n`,
		]);
		expect(turnedAway("s-linked")).toBeUndefined();
		expect(existsSync(join(real, "s-linked.done.json")), "it stands").toBe(
			true,
		);
	});

	// The carry under way writes its own done file under that name, so
	// a rename typed a minute after the line was said would move the
	// live carry's: nothing is asked of a hand while it goes. That carry
	// may be refused before it writes one, and this line is the last
	// said of the file that stands, so it says what to do then.
	it("asks nothing of a hand while its next carry goes, of a done file that couldn't be set aside, and says what to do should that carry be refused", async () => {
		const { ctx, home } = session("s-both");
		const done = await carryThisSession(ctx, "penelope", { home });
		nodeSaysFailed("s-both", done);
		closeLanded("s-both");
		const handover = dirname(done);
		const real = `${handover}.real`;
		renameSync(handover, real);
		symlinkSync(real, handover);
		const written: string[] = [];
		const stderr = vi
			.spyOn(process.stderr, "write")
			.mockImplementation((text) => {
				written.push(String(text));
				return true;
			});

		try {
			// It is refused in the end, for the handover that is a link.
			await carryThisSession(ctx, "kestrel", { home }).catch(() => undefined);
		} finally {
			stderr.mockRestore();
		}

		expect(written.filter((line) => line.includes("never left"))).toEqual([
			`carry: s-both: This session's carry to penelope failed at its push, as its node said, before anything started there, so it never left; its carry to kestrel is under way, so it takes nothing here until that ends. Its done file, ${done}, couldn't be set aside, and the carry under way writes its own under that name, so leave it as it is while that carry goes; should that carry be refused before it writes one, a later carry of its quest would push this one again: look at what stands there by hand. What moving it said: ${handover} is a link or no folder, so the carry isn't placed through it.\n`,
		]);
	});

	// Its node takes the word back where it finds the session started
	// elsewhere, which may be between this look's reading of the word
	// and its move of the done file: looked at again, the carry left.
	it("takes nothing still, its done file left standing, where the word was taken back as it looked", async () => {
		const { ctx, home } = session("s-unsaid");
		let told = 0;
		let looks = 0;
		let word = "";
		// The clock is read once for each look at its carries: the word
		// goes after the first, whenever the second comes.
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
			now: () => {
				looks += 1;
				if (looks === 2) rmSync(word);
				return Date.now();
			},
		});
		nodeSaysFailed("s-unsaid", done);
		word = carryFailedFileOf(dirname(done), "s-unsaid");

		const written = stderrOf(() => turnedAway("s-unsaid"));

		// One look more before the first would take the word ahead of it,
		// and the mark never be looked at afresh.
		expect(looks, "looks at its carries").toBe(2);
		expect(existsSync(word), "the word stands").toBe(false);
		expect(turnedAway("s-unsaid")).toBe(LEFT);
		expect(told, "whoever latched it is told").toBe(0);
		expect(written).toEqual([]);
		expect(existsSync(done), "its done file stands").toBe(true);
	});

	it("takes nothing still where no word says its carry failed", async () => {
		const { ctx, home } = session("s-went");
		let told = 0;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
		});

		const written = stderrOf(() => turnedAway("s-went"));

		expect(turnedAway("s-went")).toBe(LEFT);
		expect(takesPrompt(ctx), "a typed prompt is taken").toBe(false);
		expect(told).toBe(0);
		expect(written).toEqual([]);
		expect(carryUnderWay("s-went"), "its doors stay held").toBe("penelope");
		expect(existsSync(done), "its done file stands").toBe(true);
	});

	// The word answers one carry: an earlier one, under another quest,
	// that nothing came back from still says the session is away.
	it("takes nothing still where an earlier carry of it hasn't come back", async () => {
		const { ctx, home } = session("s-earlier");
		carriedEarlier("s-earlier");
		let told = 0;
		const done = await carryThisSession(ctx, "penelope", {
			home,
			neverLeft: () => told++,
		});
		nodeSaysFailed("s-earlier", done);

		expect(turnedAway("s-earlier")).toBe(LEFT);
		expect(told).toBe(0);
		expect(existsSync(done), "the failed carry's done file stands").toBe(true);
	});

	// Its log says it ran here since that earlier carry, so it came back
	// from it: the mark asks with the log, as a start does.
	it("takes prompts again where its log says it ran here since an earlier carry", async () => {
		const { ctx, home, file } = session("s-ran");
		const earlier = carriedEarlier("s-ran");
		appendFileSync(
			file,
			`${JSON.stringify({ type: "message", timestamp: new Date(earlier + 60_000).toISOString() })}\n`,
		);
		const done = await carryThisSession(ctx, "penelope", { home });
		nodeSaysFailed("s-ran", done);

		let after: string | undefined = "unasked";
		stderrOf(() => {
			after = turnedAway("s-ran");
		});

		expect(after).toBeUndefined();
	});

	// A reload leaves the mark with the context of the modules before
	// it, whose screen is gone: reading it throws.
	it("is let in at a look after a reload, whose context of the carry is stale, and standard error says why", async () => {
		const { ctx, home } = session("s-stale");
		let stale = false;
		const reloaded = Object.defineProperty({ ...ctx }, "hasUI", {
			get: () => {
				if (stale) throw new Error("This extension ctx is stale");
				return false;
			},
		}) as CarriedContext;
		const done = await carryThisSession(reloaded, "penelope", { home });
		nodeSaysFailed("s-stale", done);
		stale = true;

		let after: string | undefined = "unasked";
		const written = stderrOf(() => {
			after = turnedAway("s-stale");
		});

		expect(after).toBeUndefined();
		expect(written).toEqual([`carry: s-stale: ${STAYED}\n`]);
	});
});

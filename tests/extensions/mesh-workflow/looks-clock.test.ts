import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	endPickedLook,
	expiredText,
	keepLooks,
	looksSays,
	sayEndedLooks,
	sayListedLooks,
	sayLooks,
} from "../../../extensions/mesh-workflow/looks-clock.ts";
import {
	askAboutLooks,
	keepLooksFor,
} from "../../../extensions/mesh-workflow/peer/looks.ts";
import { SEEN } from "../../../lib/internal/session/wants.ts";
import {
	clearLook,
	type Look,
	looksIn,
	OPENED_LASTS_MS,
	pointAt,
	SHOWING_LASTS_MS,
	seeLook,
	UNHEARD_CELL_MS,
} from "../../../lib/mesh/looks/looks.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import { presence } from "../../lib/mesh/presence/support/presences.ts";

/** A mesh whose presences are `these`, as the looks clock lists them. */
const listing = (these: readonly Presence[] = []) => ({
	listed: async () => [...these],
});

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "looks-clock-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const shows = {
	kind: "pr" as const,
	target: "https://github.com/owner/repo/pull/7",
	title: "The narrow bar",
	why: "The bar keeps the model at narrow widths now.",
	ask: "Nothing, just to see.",
};
const t0 = new Date("2026-11-12T09:00:00Z");
const aDayOn = new Date(t0.getTime() + SHOWING_LASTS_MS);

describe("the looks clock", () => {
	it("expires this quest's looks past their time, whichever of its sessions pointed", () => {
		pointAt(dir, shows, { session: "S1", quest: "Q1" }, t0);
		pointAt(dir, shows, { session: "S2", quest: "Q2" }, t0);

		const expired = keepLooks(dir, { session: "S9", quest: "Q1" }, aDayOn);

		expect(
			expired.map((look) => look.quest),
			"Q1's look",
		).toEqual(["Q1"]);
		expect(
			looksIn(dir)
				.map((look) => `${look.quest} ${look.state}`)
				.sort(),
			"Q2's look waits for Q2",
		).toEqual(["Q1 expired", "Q2 waiting"]);
	});

	it("lets anyone's opened look that asked nothing back leave", () => {
		const look = pointAt(dir, shows, { session: "S2", quest: "Q2" }, t0);
		const file = join(dir, `${look.id}.json`);
		const kept: Record<string, unknown> = JSON.parse(
			readFileSync(file, "utf8"),
		);
		writeFileSync(file, JSON.stringify({ ...kept, state: "opened" }));

		keepLooks(dir, { session: "S1", quest: "Q1" }, t0);

		expect(looksIn(dir)[0]).toMatchObject({ state: "resolved", how: "seen" });
	});

	it("keeps nothing where there is no list yet", () => {
		expect(keepLooks(join(dir, "none"), { session: "S1" }, t0)).toEqual([]);
	});

	it("tells the agent which of its looks went, by title", () => {
		const look = pointAt(dir, shows, { session: "S1" }, t0);

		expect(expiredText([]), "nothing to say").toBeUndefined();
		expect(expiredText([look])).toContain('"The narrow bar"');
	});

	it("expires a look the launcher opened a day after its tick stamped it, saying so", () => {
		const owner = { session: "S1", quest: "Q1" };
		const look = pointAt(
			dir,
			{ ...shows, title: "Pick one", choices: ["Keep It", "Drop It"] },
			owner,
			t0,
		);
		const file = join(dir, `${look.id}.json`);
		const kept: Record<string, unknown> = JSON.parse(
			readFileSync(file, "utf8"),
		);
		writeFileSync(file, JSON.stringify({ ...kept, state: "opened" }));
		const opened = new Date(t0.getTime() + SHOWING_LASTS_MS * 2);

		expect(keepLooks(dir, owner, opened), "stamped, not expired").toEqual([]);
		const expired = keepLooks(
			dir,
			owner,
			new Date(opened.getTime() + OPENED_LASTS_MS),
		);

		expect(expired.map((one) => one.openedAt)).toEqual([opened.toISOString()]);
		expect(expiredText(expired)).toContain(
			'"Pick one": each went a day unanswered after they opened it',
		);
		const shown = pointAt(dir, { ...shows, target: "/notes.md" }, owner, t0);
		expect(expiredText([shown])).toContain(
			'"The narrow bar": each asked nothing back and went a day unopened',
		);
	});

	it("changes nothing for a session that went while its tick read", async () => {
		const owner = { session: "S1", quest: "Q1" };
		pointAt(dir, { ...shows, kind: "file", target: "/notes.md" }, owner, t0);
		const told: unknown[] = [];
		const pi: Pick<ExtensionAPI, "exec" | "sendMessage"> = {
			exec: async () => ({ stdout: "", stderr: "", code: 0, killed: false }),
			sendMessage: (message) => {
				told.push(message);
			},
		};
		const ended = () => false;
		let standing = true;

		const reading = keepLooksFor(
			pi,
			dir,
			owner,
			ended,
			() => standing,
			listing(),
		);
		standing = false;
		await reading;
		expect(looksIn(dir)[0]?.state, "left for its next session").toBe("waiting");
		expect(told, "nobody to tell").toEqual([]);

		await keepLooksFor(pi, dir, owner, ended, () => true, listing());
		expect(looksIn(dir)[0]?.state, "expired by a session there").toBe(
			"expired",
		);
		expect(told, "and told").toHaveLength(1);
	});

	it("says the owner's looks as each tick leaves them, for its presence, and nobody else's", async () => {
		const owner = { session: "S1", quest: "Q1" };
		const now = new Date();
		pointAt(dir, { ...shows, title: "mine" }, owner, now);
		pointAt(
			dir,
			{ ...shows, title: "my quest's", kind: "page", target: "https://a.test" },
			{ session: "S5", quest: "Q1" },
			now,
		);
		pointAt(dir, { ...shows, title: "another's" }, { session: "S2" }, now);
		pointAt(
			dir,
			{ ...shows, title: "past its time", kind: "file", target: "/notes.md" },
			owner,
			t0,
		);
		const pi: Pick<ExtensionAPI, "exec" | "sendMessage"> = {
			exec: async () => ({ stdout: "", stderr: "", code: 0, killed: false }),
			sendMessage: () => {},
		};
		const said: string[][] = [];

		await keepLooksFor(
			pi,
			dir,
			owner,
			() => false,
			() => true,
			listing(),
			(looks) => {
				said.push(looks.map((look) => `${look.title}: ${look.state}`).sort());
			},
		);

		expect(said).toEqual([
			["mine: waiting", "my quest's: waiting", "past its time: expired"],
		]);
	});
});

describe("the looks of sessions that ended", () => {
	const pi: Pick<ExtensionAPI, "exec"> = {
		exec: async () => ({ stdout: "", stderr: "", code: 0, killed: false }),
	};
	const file = { ...shows, kind: "file" as const, target: "/notes.md" };

	it("resolve once the census finds the session gone, or it went unheard", async () => {
		const long = new Date(Date.now() - UNHEARD_CELL_MS - 60_000);
		const lately = new Date();
		pointAt(dir, { ...file, title: "mine" }, { session: "S1" }, long);
		pointAt(dir, { ...file, title: "gone" }, { session: "S2" }, long);
		pointAt(
			dir,
			{ ...file, title: "unheard" },
			{ session: "S3", address: "AAA333" },
			long,
		);
		pointAt(dir, { ...file, title: "off the mesh" }, { session: "S6" }, long);
		pointAt(
			dir,
			{ ...file, title: "just said" },
			{ session: "S4", address: "AAA444" },
			lately,
		);
		pointAt(dir, { ...file, title: "parked" }, { session: "S5" }, long);
		// Unheard is counted from a look's last writing, so each file is
		// as old as its look says.
		for (const look of looksIn(dir)) {
			const written = new Date(look.at);
			utimesSync(join(dir, `${look.id}.json`), written, written);
		}
		const gone = presence({ session: "S2" });
		const parked = presence({ session: "S5" });
		const judged: string[][] = [];

		await askAboutLooks(
			pi,
			dir,
			"S1",
			listing([gone, parked, presence({ session: "S9" })]),
			undefined,
			async (listed) => {
				judged.push(listed.map((one) => one.session));
				return { present: [parked], gone: [gone], resuming: [] };
			},
		);

		expect(
			judged,
			"every presence is judged, so the census sees each process whole",
		).toEqual([["S2", "S5", "S9"]]);
		expect(
			Object.fromEntries(looksIn(dir).map((look) => [look.title, look.state])),
		).toEqual({
			mine: "waiting",
			gone: "resolved",
			unheard: "resolved",
			"off the mesh": "waiting",
			"just said": "waiting",
			parked: "waiting",
		});
	});

	it("stay while a session there carries on their quest or their address", async () => {
		const long = new Date(Date.now() - UNHEARD_CELL_MS - 60_000);
		pointAt(
			dir,
			{ ...file, title: "rolled over" },
			{ session: "S2", quest: "Q2" },
			long,
		);
		pointAt(
			dir,
			{ ...file, title: "same address" },
			{ session: "S3", address: "AAA333" },
			long,
		);
		pointAt(
			dir,
			{ ...file, title: "nobody carries" },
			{ session: "S4", quest: "Q4" },
			long,
		);
		const ended = ["S2", "S3", "S4"].map((session) => presence({ session }));
		const next = presence({
			session: "S7",
			quest: "Q2",
			addresses: ["AAA333"],
		});

		await askAboutLooks(
			pi,
			dir,
			"S1",
			listing([...ended, next]),
			undefined,
			async () => ({ present: [next], gone: ended, resuming: [] }),
		);

		expect(
			Object.fromEntries(looksIn(dir).map((look) => [look.title, look.state])),
		).toEqual({
			"rolled over": "waiting",
			"same address": "waiting",
			"nobody carries": "resolved",
		});
	});

	it("take none as unheard when the listing found nobody", async () => {
		const long = new Date(Date.now() - UNHEARD_CELL_MS - 60_000);
		pointAt(dir, file, { session: "S2", address: "AAA222" }, long);

		await askAboutLooks(pi, dir, "S1", listing([]), undefined, async () => ({
			present: [],
			gone: [],
			resuming: [],
		}));

		expect(looksIn(dir)[0]?.state).toBe("waiting");
	});

	it("wait for a later turn when the presences can't be read", async () => {
		const long = new Date(Date.now() - UNHEARD_CELL_MS - 60_000);
		pointAt(dir, file, { session: "S2" }, long);

		await askAboutLooks(pi, dir, "S1", {
			listed: () => Promise.reject(new Error("unreadable")),
		});

		expect(looksIn(dir)[0]?.state).toBe("waiting");
	});
});

/** A peer that keeps each saying of its looks, as title and state. */
function saying() {
	const said: string[][] = [];
	const peer = {
		setLooks: (looks: readonly Look[]) => {
			said.push(looks.map((look) => `${look.title}: ${look.state}`).sort());
		},
	};
	return { said, peer };
}

/** What the looks in `dir` say of how each stands. */
const standings = () =>
	looksIn(dir).map((look) => [look.state, look.how, look.answer]);

// 12 December: a pick on a look's want told the session and lowered the
// want, and the look's record stood on, said as waiting in presence.
describe("a look whose want the person picked on", () => {
	const owner = { session: "S1", quest: "Q1" };
	const asking = {
		...shows,
		ask: "Keep the narrow bar?",
		choices: ["Keep It", "Roll It Back"],
	};
	// His own words are taken only by a look said in its second form.
	const worded = {
		...shows,
		ask: "Say how it reads.",
		happened: "The bar keeps the model at narrow widths.",
		matters: "You can see what a session costs.",
		act: "Say It",
		words: true,
	};

	it("resolves as answered with the choice its label names, and is said at once", () => {
		const { said, peer } = saying();
		const look = pointAt(dir, asking, owner, t0);

		endPickedLook(peer, dir, owner, look, { value: "Keep It" }, t0);

		expect(standings()).toEqual([["resolved", "answered: Keep It", "Keep It"]]);
		expect(said).toEqual([["The narrow bar: resolved"]]);
	});

	it("leaves his list as seen where it asked nothing back", () => {
		const { said, peer } = saying();
		const look = pointAt(dir, shows, owner, t0);

		endPickedLook(peer, dir, owner, look, { value: SEEN }, t0);

		expect(standings()).toEqual([["resolved", "seen", undefined]]);
		expect(said).toEqual([["The narrow bar: resolved"]]);
	});

	it("keeps his own words where it takes them", () => {
		const { peer } = saying();
		const look = pointAt(dir, worded, owner, t0);

		endPickedLook(peer, dir, owner, look, { other: "Reads well." }, t0);

		expect(standings()).toEqual([
			["resolved", "answered: Reads well.", "Reads well."],
		]);
	});

	// Its want offered «seen» beside his words: he saw it and said nothing.
	it("is cleared where he only saw one that asked for his words", () => {
		const { peer } = saying();
		const look = pointAt(dir, worded, owner, t0);

		endPickedLook(peer, dir, owner, look, { value: SEEN }, t0);

		expect(standings()).toEqual([["cleared", "cleared by you", undefined]]);
	});

	it("stands where it was pointed at again after the want he picked on", () => {
		const { said, peer } = saying();
		const first = pointAt(dir, asking, owner, t0);
		pointAt(dir, asking, owner, t0);

		endPickedLook(peer, dir, owner, first, { value: "Keep It" }, t0);
		endPickedLook(peer, dir, owner, first, { value: SEEN }, t0);

		expect(looksIn(dir).map((look) => look.state)).toEqual(["waiting"]);
		expect(said.at(-1)).toEqual(["The narrow bar: waiting"]);
	});

	// A want's choice is said by its label, a look's kept by its value;
	// only a record laid by another writer has the two differ.
	it("answers with the value of the choice whose label he picked", () => {
		const { peer } = saying();
		const look = pointAt(dir, asking, owner, t0);
		const file = join(dir, `${look.id}.json`);
		const kept: Record<string, unknown> = JSON.parse(
			readFileSync(file, "utf8"),
		);
		const choices = [
			{ value: "keep", label: "Keep It" },
			{ value: "back", label: "Roll It Back" },
		];
		writeFileSync(file, JSON.stringify({ ...kept, choices }));
		const laid = looksIn(dir)[0] ?? look;

		endPickedLook(peer, dir, owner, laid, { value: "Keep It" }, t0);

		expect(standings()).toEqual([["resolved", "answered: Keep It", "keep"]]);
	});

	// Root writes through a folder's mode, so nothing would be refused.
	it.skipIf(process.getuid?.() === 0)(
		"fails nothing where its record can't be written, and says it as it stands",
		() => {
			const { said, peer } = saying();
			const look = pointAt(dir, asking, owner, t0);
			chmodSync(dir, 0o555);

			try {
				expect(() =>
					endPickedLook(peer, dir, owner, look, { value: "Keep It" }, t0),
				).not.toThrow();
			} finally {
				chmodSync(dir, 0o755);
			}
			expect(said).toEqual([["The narrow bar: waiting"]]);
		},
	);

	it("fails nothing where the folder of looks is gone, and says none", () => {
		const { said, peer } = saying();
		const look = pointAt(dir, asking, owner, t0);
		rmSync(dir, { recursive: true, force: true });

		expect(() =>
			endPickedLook(peer, dir, owner, look, { value: "Keep It" }, t0),
		).not.toThrow();
		expect(said).toEqual([[]]);
	});
});

// The other way round: a look that ended by any road but its want (an
// answer by its id, its time, its change merging) left the want standing,
// a row he could still answer for a look no longer his to answer.
describe("the wants of looks that ended", () => {
	const owner = { session: "S1", quest: "Q1" };
	const page = { ...shows, kind: "page" as const, target: "https://a.test" };

	it("are lowered as an answer from away is said, what he saw leaving first", () => {
		const { said, peer } = saying();
		const cleared = pointAt(dir, { ...page, title: "cleared" }, owner, t0);
		clearLook(dir, cleared.id, t0);
		pointAt(dir, { ...shows, title: "stands" }, owner, t0);
		const file = { ...shows, kind: "file" as const, target: "/notes.md" };
		const seen = pointAt(dir, { ...file, title: "seen" }, owner, t0);
		seeLook(dir, seen.id, t0, seen.raised);
		const lowered: string[][] = [];

		sayEndedLooks(
			peer,
			dir,
			owner,
			(kind, target) => lowered.push([kind, target]),
			t0,
		);

		expect(lowered.sort()).toEqual([
			["file", "/notes.md"],
			["page", "https://a.test"],
		]);
		expect(said).toEqual([
			["cleared: cleared", "seen: resolved", "stands: waiting"],
		]);
	});

	it("leave the want of a look that stands at the same thing", () => {
		const { peer } = saying();
		const mates = pointAt(dir, page, { session: "S5", quest: "Q1" }, t0);
		clearLook(dir, mates.id, t0);
		const own = pointAt(dir, page, { session: "S1" }, t0);
		const lowered: string[][] = [];

		sayEndedLooks(peer, dir, owner, (kind, target) =>
			lowered.push([kind, target]),
		);

		expect(own.id, "two records at one thing").not.toBe(mates.id);
		expect(lowered).toEqual([]);
	});

	it("are lowered at the clock's tick by its listing, and by the folder where a call said since", () => {
		const { peer } = saying();
		const look = pointAt(dir, page, owner, t0);
		const expired = [{ ...look, state: "expired" as const }];
		const lowered: string[][] = [];
		const lower = (kind: string, target: string) =>
			lowered.push([kind, target]);

		// The listing is older than the call that pointed at it again.
		const before = looksSays(peer);
		sayLooks(peer, dir, owner);
		sayListedLooks(peer, dir, owner, expired, before, lower);
		expect(lowered, "a look standing in the folder").toEqual([]);

		sayListedLooks(peer, dir, owner, expired, looksSays(peer), lower);
		expect(lowered).toEqual([["page", "https://a.test"]]);
	});

	it("are lowered by the showing that ended, which a want of another is not", () => {
		const { peer } = saying();
		const look = pointAt(dir, page, owner, t0);
		const again = pointAt(dir, { ...page, title: "again" }, owner, t0);
		clearLook(dir, again.id, t0);
		const lowered: unknown[][] = [];

		sayEndedLooks(
			peer,
			dir,
			owner,
			(kind, target, showing) => lowered.push([kind, target, showing]),
			t0,
		);

		expect(again.id, "one record, shown twice").toBe(look.id);
		expect(again.raised, "another showing").not.toBe(look.raised);
		expect(lowered).toEqual([["page", "https://a.test", again.raised]]);
	});

	// The answer is taken by then: a throw here would leave it unmarked.
	it.skipIf(process.getuid?.() === 0)(
		"fail nothing where what he saw can't be written as leaving",
		() => {
			const { said, peer } = saying();
			const look = pointAt(dir, shows, owner, t0);
			const file = join(dir, `${look.id}.json`);
			const kept: Record<string, unknown> = JSON.parse(
				readFileSync(file, "utf8"),
			);
			writeFileSync(file, JSON.stringify({ ...kept, state: "opened" }));
			chmodSync(dir, 0o555);

			try {
				expect(() =>
					sayEndedLooks(peer, dir, owner, () => undefined, t0),
				).not.toThrow();
			} finally {
				chmodSync(dir, 0o755);
			}
			expect(said).toEqual([["The narrow bar: opened"]]);
		},
	);

	// A tick's listing read before the answer would say the look as it
	// stood, waiting again for a minute.
	it("count as a saying, so a tick's older listing is not said over them", () => {
		const { said, peer } = saying();
		const look = pointAt(dir, page, owner, t0);
		const stale = looksIn(dir);
		const before = looksSays(peer);
		clearLook(dir, look.id, t0);

		sayEndedLooks(peer, dir, owner, () => undefined, t0);
		sayListedLooks(peer, dir, owner, stale, before);

		expect(looksSays(peer), "said once more").toBe(before + 1);
		expect(said.at(-1)).toEqual(["The narrow bar: cleared"]);
	});

	it("lose nothing to a lowering that throws", () => {
		const { said, peer } = saying();
		const look = pointAt(dir, page, owner, t0);
		clearLook(dir, look.id, t0);

		expect(() =>
			sayEndedLooks(peer, dir, owner, () => {
				throw new Error("no session's wants");
			}),
		).not.toThrow();
		expect(said).toHaveLength(1);
	});
});

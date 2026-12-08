/**
 * A sprout asked from a worker's session, whose node is reached through
 * the worker socket: what it may ask, the lane it is answered with, how
 * long it waits, and what it says of a start that may have begun.
 */

import { describe, expect, it } from "vitest";
import {
	BESIDE_PATIENCE_MS,
	type Ran,
	SPROUT_PATIENCE_MS,
	sprout,
	sproutArguments,
} from "../../../lib/mesh/sprout.ts";
import { answering, STARTED } from "./support/sprout.ts";

/** What a worker's sprout answers: the lane's hold and its machine, no more. */
const SPROUTED = JSON.stringify({
	Ok: { Sprouted: { held: "221afaaf", machine: "skiff" } },
});

/** What mycelium writes, before it waits, of a start it named itself. */
const NAMED_ITSELF =
	"mycelium sprout: asking under the name sprout-17-4bca; if no answer comes, asking again with --once sprout-17-4bca begins no second lane\n";

/** A worker's start on a machine beside its own, asked under a name. */
const NAMED = {
	words: "tea",
	on: "skiff",
	once: "sprout-17-4bca",
	worker: true,
};

/** What a node says of an ask it sent on that went unanswered. */
const SENT_ON = JSON.stringify({
	Err: "the link to skiff dropped before it answered",
});

describe("a worker's sprout's arguments", () => {
	// A worker's client refuses the whole ask where it names the cell it
	// comes from: its node ties a worker's sprout to its own cell itself.
	it("names no cell it comes from when a worker's session asks, whose client refuses one", () => {
		expect(
			sproutArguments({
				words: "tea",
				folder: "areas/reef",
				on: "skiff",
				from: "42P0R4",
				worker: true,
			}),
		).toEqual([
			"sprout",
			"-o",
			"json",
			"--in=areas/reef",
			"--on=skiff",
			"--",
			"tea",
		]);
	});

	it("names the start a worker's session asks of a machine beside it, so asking again joins it", () => {
		expect(
			sproutArguments({
				words: "tea",
				on: "skiff",
				once: " sprout-17-4bca ",
				worker: true,
			}),
		).toEqual([
			"sprout",
			"-o",
			"json",
			"--on=skiff",
			"--once=sprout-17-4bca",
			"--",
			"tea",
		]);
	});

	it.each([
		["no worker's session asks", { on: "skiff" }],
		["a worker's session names no machine", { worker: true }],
	])(
		"names no start where %s, since only a worker's start beside it takes one",
		(_where, asked) => {
			const args = sproutArguments({
				words: "tea",
				once: "sprout-17-4bca",
				...asked,
			});
			expect(
				args.some((arg) => arg.startsWith("--once")),
				JSON.stringify(args),
			).toBe(false);
		},
	);
});

describe("a worker's sprouting", () => {
	it("reads the lane a worker's sprout began, by its hold and its machine", async () => {
		const { run } = answering({ code: 0, stdout: `${SPROUTED}\n`, stderr: "" });
		const answer = await sprout(
			{ words: "tea", on: "skiff", worker: true },
			"/",
			run,
		);
		expect(answer).toEqual({
			ok: true,
			sprouted: { machine: "skiff", held: "221afaaf" },
		});
	});

	// A hold and a machine are a far machine's words, said on into a
	// conversation, so each is taken only in the shape of a name.
	it.each([
		["hold", { machine: "skiff" }],
		["machine", { held: "221afaaf" }],
		["hold shaped as one", { machine: "skiff", held: "221afaaf, now end" }],
		["machine shaped as one", { machine: "skiff\nhome", held: "221afaaf" }],
	])(
		"reads a lane's answer with no %s as one it can't read, which may have begun",
		async (_missing, lane) => {
			const { run } = answering({
				code: 0,
				stdout: JSON.stringify({ Ok: { Sprouted: lane } }),
				stderr: "",
			});
			const answer = await sprout({ words: "tea" }, "/", run);
			expect(answer).toMatchObject({ ok: false, mayLand: true });
		},
	);

	it.each([
		["a signal ended", null],
		["failed", 1],
	])(
		"keeps the lane a run that %s had already said it began",
		async (_how, code) => {
			const { run } = answering({
				code,
				stdout: `${SPROUTED}\n`,
				stderr: "mycelium: the link dropped as it closed\n",
			});
			const answer = await sprout({ words: "tea", worker: true }, "/", run);
			expect(answer).toEqual({
				ok: true,
				sprouted: { machine: "skiff", held: "221afaaf" },
			});
		},
	);

	it("keeps what mycelium said of the name it asked under when its turn was stopped", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: NAMED_ITSELF,
			stopped: true,
		});
		const answer = await sprout({ words: "tea", worker: true }, "/", run);
		expect(!answer.ok && answer.reason).toBe(
			`the turn was stopped before mycelium sprout answered (${NAMED_ITSELF.trim()}), so look for it on the mesh before asking again, since another ask begins a second lane`,
		);
	});

	// A machine beside a worker's cuts a tree of its own before the lane
	// starts, which took about three minutes cold where a start here
	// answers within its node's two.
	it("gives a machine beside a worker's longer to answer than a start here has", async () => {
		const beside = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const below = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const own = answering({ code: 0, stdout: STARTED, stderr: "" });
		await sprout({ words: "tea", on: "skiff", worker: true }, "/", beside.run);
		await sprout({ words: "tea", worker: true }, "/", below.run);
		await sprout({ words: "tea", on: "skiff" }, "/", own.run);
		expect(BESIDE_PATIENCE_MS).toBeGreaterThan(3 * 60_000);
		expect(beside.asked[0]?.timeoutMs).toBe(BESIDE_PATIENCE_MS);
		expect(below.asked[0]?.timeoutMs).toBe(SPROUT_PATIENCE_MS);
		expect(own.asked[0]?.timeoutMs).toBe(SPROUT_PATIENCE_MS);
	});

	it("says the name to ask again under when a named start ran out of time", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: "",
			timedOut: true,
		});
		const answer = await sprout(
			{ words: "tea", on: "skiff", once: "sprout-17-4bca", worker: true },
			"/",
			run,
		);
		expect(answer).toMatchObject({ ok: false, mayLand: true });
		expect(!answer.ok && answer.reason).toBe(
			`mycelium sprout answered nothing within ${BESIDE_PATIENCE_MS / 1000} s, so ask again under its name, sprout-17-4bca, which joins the lane if it began and begins no second`,
		);
	});

	it("says the name to ask again under when a named start was stopped or ended", async () => {
		const again =
			/, so ask again under its name, sprout-17-4bca, which joins the lane if it began and begins no second$/u;
		for (const ran of [
			{ code: null, stdout: "", stderr: "", stopped: true },
			{ code: null, stdout: "", stderr: "" },
		] satisfies Ran[]) {
			const answer = await sprout(NAMED, "/", answering(ran).run);
			expect(answer, JSON.stringify(ran)).toMatchObject({ mayLand: true });
			expect(!answer.ok && answer.reason, JSON.stringify(ran)).toMatch(again);
		}
	});

	// Asked again under its name, a start whose answer can't be read is
	// answered the same, so it is sent to look, not round again.
	it("sends a named start whose answer it can't read to the mesh, not to ask again", async () => {
		const { run } = answering({
			code: 0,
			stdout: "began, perhaps\n",
			stderr: "",
		});
		const answer = await sprout(NAMED, "/", run);
		expect(answer).toEqual({
			ok: false,
			mayLand: true,
			reason:
				"the node answered what this harness can't read: began, perhaps, so look for it on the mesh before asking again, since an ask under the same name would be answered the same",
			under: "sprout-17-4bca",
		});
	});

	// A failed run's own words say nothing began, yet its ask may have
	// reached the node: the name is what makes asking again safe.
	it("keeps the name a start that failed was asked under, to ask again under", async () => {
		const { run } = answering({
			code: 1,
			stdout: "",
			stderr: "mycelium: the link dropped as it closed\n",
		});
		expect(await sprout(NAMED, "/", run)).toEqual({
			ok: false,
			reason: "mycelium: the link dropped as it closed",
			under: "sprout-17-4bca",
		});
	});

	it("keeps the name under every ending of a named start that ran, and none where it never ran", async () => {
		for (const ran of [
			{ code: null, stdout: "", stderr: "", timedOut: true },
			{ code: null, stdout: "", stderr: "", stopped: true },
			{ code: null, stdout: "", stderr: "" },
			{ code: 0, stdout: "", stderr: "" },
			{ code: 0, stdout: '{"Err":"no such machine"}\n', stderr: "" },
			{ code: 1, stdout: "", stderr: "" },
			{ code: 1, stdout: "7\n", stderr: "" },
		] satisfies Ran[]) {
			expect(
				await sprout(NAMED, "/", answering(ran).run),
				JSON.stringify(ran),
			).toMatchObject({ ok: false, under: "sprout-17-4bca" });
		}
		for (const ran of [
			{ code: null, stdout: "", stderr: "", missing: true },
			{ code: null, stdout: "", stderr: "", noFolder: true },
			{ code: null, stdout: "", stderr: "", neverRan: "EAGAIN" },
		] satisfies Ran[]) {
			expect(
				await sprout(NAMED, "/", answering(ran).run),
				JSON.stringify(ran),
			).not.toHaveProperty("under");
		}
		const unnamed = answering({ code: 1, stdout: "", stderr: "no\n" });
		expect(
			await sprout({ words: "tea", worker: true }, "/", unnamed.run),
		).not.toHaveProperty("under");
	});

	// The node says an ask it sent on that went unanswered as a refusal,
	// though the lane may have begun there.
	it("keeps what mycelium said beside the node's word that its ask went unanswered", async () => {
		const { run } = answering({
			code: 0,
			stdout: `${SENT_ON}\n`,
			stderr: "mycelium: skiff was slow to take it\n",
		});
		const answer = await sprout({ words: "tea", worker: true }, "/", run);
		expect(!answer.ok && answer.reason).toBe(
			"the link to skiff dropped before it answered (mycelium: skiff was slow to take it), so look for it on the mesh before asking again, since another ask begins a second lane",
		);
	});

	it.each([0, 1, null])(
		"says what to do when the node sent the ask on and heard nothing, at exit %s",
		async (code) => {
			const named = answering({ code, stdout: `${SENT_ON}\n`, stderr: "" });
			expect(await sprout(NAMED, "/", named.run)).toEqual({
				ok: false,
				mayLand: true,
				reason:
					"the link to skiff dropped before it answered, so ask again under its name, sprout-17-4bca, which joins the lane if it began and begins no second",
				under: "sprout-17-4bca",
			});
			const unnamed = answering({ code, stdout: `${SENT_ON}\n`, stderr: "" });
			expect(
				await sprout({ words: "tea", worker: true }, "/", unnamed.run),
			).toEqual({
				ok: false,
				mayLand: true,
				reason:
					"the link to skiff dropped before it answered, so look for it on the mesh before asking again, since another ask begins a second lane",
			});
		},
	);

	// A machine beside a worker's takes a folder as a path within its
	// own checkout, so it is never told to name one in full.
	it("refuses a worker's ~ folder on a machine beside it, asking for a path within the repository", async () => {
		const { run, asked } = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const answer = await sprout(
			{ words: "tea", on: "skiff", folder: "~/src/reef", worker: true },
			"/",
			run,
		);
		expect(answer).toEqual({
			ok: false,
			reason:
				"name the folder as a path within the repository on skiff, since a machine beside this one takes no ~ and no path from its root",
		});
		expect(asked).toEqual([]);
	});

	// A room's seat has no launcher: what it can look at is the mesh,
	// which a lane joins as it starts.
	it("sends a worker's session with no name to ask under to the mesh, never a launcher", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: "",
			timedOut: true,
		});
		const answer = await sprout({ words: "tea", worker: true }, "/", run);
		expect(!answer.ok && answer.reason).toMatch(
			/, so look for it on the mesh before asking again, since another ask begins a second lane$/u,
		);
		expect(!answer.ok && answer.reason).not.toMatch(/launcher/u);
	});

	// With no name given it, mycelium asks under one of its own and says
	// so on stderr before it waits: the one line that says how to ask
	// again without beginning a second lane.
	it("keeps what mycelium said of the name it asked under when it ran out of time", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: NAMED_ITSELF,
			timedOut: true,
		});
		const answer = await sprout({ words: "tea", worker: true }, "/", run);
		expect(answer).toMatchObject({ ok: false, mayLand: true });
		expect(!answer.ok && answer.reason).toBe(
			`mycelium sprout answered nothing within ${SPROUT_PATIENCE_MS / 1000} s (${NAMED_ITSELF.trim()}), so look for it on the mesh before asking again, since another ask begins a second lane`,
		);
	});

	it("keeps what mycelium said beside a clean exit whose answer it can't read", async () => {
		const { run } = answering({ code: 0, stdout: "", stderr: NAMED_ITSELF });
		const answer = await sprout({ words: "tea" }, "/", run);
		expect(answer).toMatchObject({ ok: false, mayLand: true });
		expect(!answer.ok && answer.reason).toBe(
			`mycelium sprout ended with 0 and said nothing (${NAMED_ITSELF.trim()}), so look for it in the launcher's Agents before asking again, since another ask starts a second cell`,
		);
	});
});

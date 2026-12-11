/**
 * mesh_sprout's answer: where the new cell started and how to join it,
 * tied to the cell that asked, or why nothing started.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sproutFrom } from "../../../extensions/mesh-workflow/tools/sprout.ts";
import type { Ran, RunProgram } from "../../../lib/mesh/sprout.ts";
import { offerTypedClaim } from "../../../lib/mesh/typed-claim.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../lib/mesh/worker-socket.ts";
import { fixture, startSession } from "./support/mesh.ts";

afterEach(() => {
	vi.unstubAllEnvs();
});

/** A runner that answers `ran` and keeps the arguments it was given. */
function answering(ran: Ran): { run: RunProgram; args: (readonly string[])[] } {
	const args: (readonly string[])[] = [];
	return {
		args,
		run: async (_program, given) => {
			args.push(given);
			return ran;
		},
	};
}

/** A runner that answers each of `rans` in turn, keeping what it was given. */
function inTurn(rans: readonly Ran[]): {
	run: RunProgram;
	args: (readonly string[])[];
} {
	const args: (readonly string[])[] = [];
	return {
		args,
		run: async (_program, given) => {
			args.push(given);
			return rans[args.length - 1] ?? { code: 1, stdout: "", stderr: "" };
		},
	};
}

/** A claim as a session's harness makes one of a typed line. */
const CLAIM = {
	line: "c".repeat(64),
	at: 1_797_000_000_000,
	changes: ["github.com acme/world#281"],
};

const STARTED = JSON.stringify({
	Ok: {
		Started: {
			machine: "skiff",
			held: "01JHELD",
			folder: "/home/joel/src/core.nix",
			attach: ["mycelium", "attach", "01JHELD"],
		},
	},
});

/** What a worker's sprout answers: the lane's hold and its machine, no more. */
const SPROUTED = JSON.stringify({
	Ok: { Sprouted: { held: "221afaaf", machine: "skiff" } },
});

/** A worker's seat, which names each start it asks as `name`. */
const seat = (name = "sprout-17-4bca") => ({ worker: true, name: () => name });

/**
 * Calls the tool itself with a `mycelium` on its path that answers
 * `stdout`, and gives back what it said and the arguments mycelium got.
 * The stand-in's folder is the whole path, so where it can't be run no
 * machine's own mycelium is asked to sprout in its place.
 */
async function called(
	stdout: string,
	params: Record<string, string>,
	more: object = {},
): Promise<{ text: string; args: string[] }> {
	const bin = join(fixture.root, "sprout-bin");
	mkdirSync(bin);
	const asked = join(bin, "asked");
	writeFileSync(
		join(bin, "mycelium"),
		`#!/bin/sh\nprintf '%s\\n' "$@" > '${asked}'\nprintf '%s\\n' '${stdout}'\n`,
		{ mode: 0o755 },
	);
	vi.stubEnv("PATH", bin);
	const started = await startSession();
	const answer = await started.tools
		.get("mesh_sprout")
		?.execute("call-1", params, undefined, undefined, { cwd: bin, ...more });
	return {
		text: answer?.content.map((part) => part.text).join("") ?? "",
		args: readFileSync(asked, "utf8").trim().split("\n"),
	};
}

/** The text an answer says. */
const said = (answer: Awaited<ReturnType<typeof sproutFrom>>): string =>
	answer.content.map((part) => part.text).join("");

describe("mesh_sprout", () => {
	// K205V7, 5 December: a sprout told in prose to load an existing
	// quest left its seat asking home for a bare share by hand, which gave
	// it the quest to read only. The node's sprout has no word for a
	// quest, so the tool says which call does take one.
	it("says it takes no quest, and which call starts a session on one that exists", async () => {
		const started = await startSession();

		const words = started.tools.get("mesh_sprout")?.description;

		expect(words).toMatch(
			/takes no quest to work on: for a session on a quest that already exists, use quest spawn with that quest's id and a machine or needs/,
		);
		expect(words).toMatch(/shares the quest with that machine before/);
	});

	// A room's quest spawn starts nothing and its refusal sends the
	// session here, so these words must not send it back (11 December).
	it("says a session on a room sprouts all the same, naming its quest in the words", async () => {
		const started = await startSession();

		const words = started.tools.get("mesh_sprout")?.description;

		expect(words).toMatch(
			/From a cloud room, where quest spawn starts nothing, sprout all the same and name the quest in the words\./,
		);
	});

	it("says where it started, that it's tied here, and how to join it", async () => {
		const { run, args } = answering({ code: 0, stdout: STARTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "make the launcher faster", machine: "skiff" },
			"/home/joel/src",
			"42P0R4",
			run,
		);
		expect(args[0]).toEqual([
			"sprout",
			"-o",
			"json",
			"--on=skiff",
			"--from=42P0R4",
			"--",
			"make the launcher faster",
		]);
		expect(said(answer)).toMatch(
			/Sprouted on skiff in \/home\/joel\/src\/core\.nix/u,
		);
		expect(said(answer)).toMatch(
			/A quest it makes, it asks to tie to this cell, 42P0R4, on the map as it starts; one it joins, this start doesn't tie\. Until the map shows the tie, it isn't there/u,
		);
		expect(said(answer)).toMatch(/mycelium attach 01JHELD/u);
	});

	// The person types for a review in one session, and that session
	// starts a seat for it: the seat hears no line of theirs, so the
	// start hands on what the session's harness heard typed.
	it("hands on what its session says of the line its person typed", async () => {
		const ctx = { sessionManager: { getSessionId: () => "typed-seat-1" } };
		offerTypedClaim(() => CLAIM, ctx);

		const { args } = await called(STARTED, { words: "review it" }, ctx);

		expect(args).toContain(`--typed=${JSON.stringify(CLAIM)}`);
	});

	it("hands on none where its session says none", async () => {
		const ctx = { sessionManager: { getSessionId: () => "typed-seat-2" } };
		offerTypedClaim(() => undefined, ctx);

		const { args } = await called(STARTED, { words: "review it" }, ctx);

		expect(
			args.some((arg) => arg.startsWith("--typed")),
			`no claim is handed on: ${JSON.stringify(args)}`,
		).toBe(false);
	});

	it("hands the claim on with each ask a start is made by", async () => {
		const { run, args } = inTurn([
			{ code: 0, stdout: '{"Err":"no cloud machine takes it"}', stderr: "" },
			{ code: 0, stdout: STARTED, stderr: "" },
		]);

		await sproutFrom({ words: "tea" }, "/", "42P0R4", run, undefined, {
			worker: false,
			typed: CLAIM,
		});

		expect(args, "asked for a cloud machine, then as plain work").toHaveLength(
			2,
		);
		for (const one of args) {
			expect(one).toContain(`--typed=${JSON.stringify(CLAIM)}`);
		}
	});

	// A mycelium from before the claim turns its flag away, and the
	// start is asked again without it: the seat then waits for a line in
	// its own window, and only this answer can say why.
	it("says where this machine's mycelium took no word of the typed line", async () => {
		const { run, args } = inTurn([
			{
				code: 2,
				stdout: "",
				stderr: "error: unexpected argument '--typed' found\n",
			},
			{ code: 0, stdout: STARTED, stderr: "" },
		]);

		const answer = await sproutFrom(
			{ words: "review it" },
			"/",
			"42P0R4",
			run,
			undefined,
			{ worker: false, typed: CLAIM },
		);

		expect(args, "asked with the claim, then without").toHaveLength(2);
		expect(said(answer)).toMatch(/^Sprouted on skiff/u);
		expect(said(answer)).toMatch(
			/went unsaid: a review seat this starts waits for a line typed in its own window\.$/u,
		);
	});

	it("says nothing of a claim where it went with the ask", async () => {
		const { run } = answering({ code: 0, stdout: STARTED, stderr: "" });

		const answer = await sproutFrom(
			{ words: "review it" },
			"/",
			"42P0R4",
			run,
			undefined,
			{ worker: false, typed: CLAIM },
		);

		expect(said(answer)).not.toMatch(/went unsaid/u);
	});

	it("ties nothing from a session off the mesh", async () => {
		const { run, args } = answering({ code: 0, stdout: STARTED, stderr: "" });
		const answer = await sproutFrom({ words: "tea" }, "/", undefined, run);
		expect(
			args[0]?.some((arg) => arg.startsWith("--from")),
			`no argument ties it to a session: ${JSON.stringify(args[0])}`,
		).toBe(false);
		expect(said(answer)).not.toMatch(/tie|this cell/u);
	});

	// A seat on a machine a worker's account runs asks through a client
	// that takes its words, a folder, a machine and a start's name alone:
	// asked with the cell it comes from, it refused every sprout whole.
	it("asks as a worker's session may, under a name, and says the lane it began", async () => {
		const { run, args } = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "build the reef", folder: "areas/reef", machine: "skiff" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(args[0]).toEqual([
			"sprout",
			"-o",
			"json",
			"--in=areas/reef",
			"--on=skiff",
			"--once=sprout-17-4bca",
			"--",
			"build the reef",
		]);
		expect(said(answer)).toBe(
			"Sprouted on skiff, held there as 221afaaf: a lane of its own starts on the work, begun from this session's cell as its node has it. It runs in no window, and nothing here opens it: it is reached over the mesh once it joins, like any peer.",
		);
		expect(answer.details).toEqual({
			sprouted: { machine: "skiff", held: "221afaaf" },
			name: "sprout-17-4bca",
		});
	});

	it("asks again under the name given, so a start that began is joined, not begun twice", async () => {
		const { run, args } = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "build the reef", machine: "skiff", name: " sprout-9-aaaa " },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat("never-asked"),
		);
		expect(args[0]).toContain("--once=sprout-9-aaaa");
		expect(args[0]?.join(" ")).not.toMatch(/never-asked/u);
		expect(answer.details, "given back as it was asked under").toMatchObject({
			name: "sprout-9-aaaa",
		});
	});

	// A start asked with no name can't be joined by one, so a call that
	// brings a name where mycelium takes none starts nothing: begun
	// unnamed, it would read as safe to ask again and begin a second.
	it.each([
		["a worker's session names no machine", { words: "tea" }, seat()],
		["no worker's session asks", { words: "tea", machine: "skiff" }, undefined],
	])(
		"starts nothing under a name where %s, since no name is taken there",
		async (_where, params, from) => {
			const { run, args } = answering({
				code: 0,
				stdout: SPROUTED,
				stderr: "",
			});
			const answer = await sproutFrom(
				{ ...params, name: "sprout-9-aaaa" },
				"/",
				"42P0R4",
				run,
				undefined,
				from,
			);
			expect(args, "mycelium never asked").toEqual([]);
			expect(said(answer)).toBe(
				"⊘ Nothing was sprouted: this start takes no name, which only one on a machine beside a worker's session's own does, so leave name out",
			);
			expect(answer.details).toEqual({});
		},
	);

	// A name is a model's words, said on to mycelium and back into the
	// conversation, so only the shape an answer gives one in is taken.
	it.each(["sprout 9; and then", "-o", "a".repeat(65)])(
		"starts nothing under a name out of shape, as %j is",
		async (name) => {
			const { run, args } = answering({
				code: 0,
				stdout: SPROUTED,
				stderr: "",
			});
			const answer = await sproutFrom(
				{ words: "tea", machine: "skiff", name },
				"/",
				"42P0R4",
				run,
				undefined,
				seat(),
			);
			expect(args, "mycelium never asked").toEqual([]);
			expect(said(answer)).toBe(
				"⊘ Nothing was sprouted: a name is the one an earlier answer gave, of letters, digits, dots and dashes alone, so give it as it was written",
			);
		},
	);

	// What failed in mycelium's own words may still have reached the
	// node, and a fresh name on the next ask would begin a second lane.
	it("says the name a worker's start that failed was asked under, so a retry brings it", async () => {
		const { run } = answering({
			code: 1,
			stdout: "",
			stderr: "mycelium: the link dropped as it closed\n",
		});
		const answer = await sproutFrom(
			{ words: "build the reef", machine: "skiff" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(answer.details).toEqual({ name: "sprout-17-4bca" });
		expect(said(answer)).toBe(
			'⊘ Nothing was sprouted: mycelium: the link dropped as it closed. If you ask again, call mesh_sprout with the same words, folder and machine, and name: "sprout-17-4bca", so a lane this ask did begin is joined and none begun twice.',
		);
	});

	it.each([0, 1])(
		"says the name when the node sent a worker's ask on and heard nothing, at exit %s",
		async (code) => {
			const { run } = answering({
				code,
				stdout: JSON.stringify({
					Err: "the link to skiff dropped before it answered",
				}),
				stderr: "",
			});
			const answer = await sproutFrom(
				{ words: "build the reef", machine: "skiff" },
				"/work",
				"42P0R4",
				run,
				undefined,
				seat(),
			);
			expect(answer.details).toEqual({ mayLand: true, name: "sprout-17-4bca" });
			expect(said(answer)).toMatch(
				/^The sprout may have started; the link to skiff dropped before it answered, so ask again under its name, /u,
			);
		},
	);

	it("says the name once, and to look on the mesh, where a named start's answer can't be read", async () => {
		const { run } = answering({
			code: 0,
			stdout: "began, perhaps\n",
			stderr: "",
		});
		const answer = await sproutFrom(
			{ words: "build the reef", machine: "skiff" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(answer.details).toEqual({ mayLand: true, name: "sprout-17-4bca" });
		expect(said(answer).match(/sprout-17-4bca/gu)).toHaveLength(1);
		expect(said(answer)).toMatch(
			/, so look for it on the mesh before asking again, since an ask under the same name would be answered the same\. /u,
		);
	});

	// An older node may answer a worker's seat as it answers a start: no
	// cell was named to tie to, and the seat has no launcher.
	it("claims no tie and names no launcher when a worker's seat is answered as a start is", async () => {
		const { run } = answering({ code: 0, stdout: STARTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "tea" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(said(answer)).toBe(
			"Sprouted on skiff in /home/joel/src/core.nix: a session of its own makes its quest, or joins a live one already holding the work, and starts on it. It runs in no window; join it from a terminal with: mycelium attach 01JHELD",
		);
	});

	it("says the name to give again when a worker's start may have begun", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: "",
			timedOut: true,
		});
		const answer = await sproutFrom(
			{ words: "build the reef", machine: "skiff" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(answer.details).toEqual({ mayLand: true, name: "sprout-17-4bca" });
		expect(said(answer)).toMatch(
			/^The sprout may have started; .*, so ask again under its name, sprout-17-4bca, which joins the lane if it began and begins no second\. To ask again, call mesh_sprout with the same words, folder and machine, and name: "sprout-17-4bca"\.$/u,
		);
		expect(said(answer)).not.toMatch(/launcher/u);
	});

	it("names no start below a worker's own hold, where none is taken, and ties none itself", async () => {
		const { run, args } = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "tea" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(args[0]).toEqual(["sprout", "-o", "json", "--", "tea"]);
		expect(answer.details).toEqual({
			sprouted: { machine: "skiff", held: "221afaaf" },
		});
	});

	// A node answers a start below a worker's own hold before the lane's
	// program has stood: one that exited in the second it was asked was
	// said to have started on the work, and only a finding a minute on
	// said otherwise.
	it("says a start below a worker's own hold was asked, not that it runs", async () => {
		const { run } = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "tea", folder: "areas/reef" },
			"/work",
			"42P0R4",
			run,
			undefined,
			seat(),
		);
		expect(said(answer)).toBe(
			"Asked on skiff, held there as 221afaaf: its node took the ask to begin a lane of its own from this session's cell, and answered before the lane's program stood, so this says it was asked, not that it runs. The node tells this session in a finding if it ends at once. It runs in no window, and nothing here opens it: it is reached over the mesh once it joins, like any peer.",
		);
	});

	// The tool itself, since what decides how it asks is the session's
	// own environment: a node reached through the worker socket.
	it("asks as a worker's session where its node is reached through the worker socket", async () => {
		vi.stubEnv(WORKER_SOCKET_VARIABLE, "/run/mycelium/worker.sock");

		const { text, args } = await called(SPROUTED, {
			words: "build the reef",
			folder: "areas/reef",
			machine: "skiff",
		});

		expect(args.slice(0, 5)).toEqual([
			"sprout",
			"-o",
			"json",
			"--in=areas/reef",
			"--on=skiff",
		]);
		expect(args[5]).toMatch(/^--once=sprout-\d+-[0-9a-f]{8}$/u);
		expect(args.slice(6)).toEqual(["--", "build the reef"]);
		expect(text).toMatch(/^Sprouted on skiff, held there as 221afaaf: /u);
	});

	it("asks as a session at its own node where no worker socket is named", async () => {
		vi.stubEnv(WORKER_SOCKET_VARIABLE, "");

		const { text, args } = await called(STARTED, {
			words: "build the reef",
			machine: "skiff",
		});

		expect(args.filter((arg) => arg.startsWith("--once"))).toEqual([]);
		expect(args.filter((arg) => arg.startsWith("--from="))).toHaveLength(1);
		expect(text).toMatch(/^Sprouted on skiff in /u);
	});

	it("says what its name is for where a conversation reads the tool", async () => {
		const started = await startSession();

		const tool = started.tools.get("mesh_sprout") as
			| {
					parameters?: {
						properties?: Record<string, { description?: string }>;
					};
			  }
			| undefined;

		expect(tool?.parameters?.properties?.name?.description).toMatch(
			/the name an earlier answer said to ask again under/u,
		);
	});

	// A node weighs how new a machine's kit is only for work that needs
	// a cloud machine, so a start naming no machine says the need.
	it("asks for a cloud machine where it names no machine, at the person's own node", async () => {
		const { run, args } = answering({ code: 0, stdout: STARTED, stderr: "" });
		const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
		expect(args).toEqual([
			["sprout", "-o", "json", "--from=42P0R4", "--need=cloud", "--", "tea"],
		]);
		expect(said(answer)).not.toMatch(/cloud/u);
	});

	it("asks again as plain work where no cloud machine takes it, and says the node's line whole", async () => {
		const nowhere =
			"nowhere: optimus isn't a cloud machine; and no provider offers a machine";
		const answers: Ran[] = [
			{ code: 1, stdout: `${JSON.stringify({ Err: nowhere })}\n`, stderr: "" },
			{ code: 0, stdout: STARTED, stderr: "" },
		];
		const args: (readonly string[])[] = [];
		const run: RunProgram = async (_program, given) => {
			args.push(given);
			return answers[args.length - 1] ?? { code: 1, stdout: "", stderr: "" };
		};
		const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
		expect(args).toEqual([
			["sprout", "-o", "json", "--from=42P0R4", "--need=cloud", "--", "tea"],
			["sprout", "-o", "json", "--from=42P0R4", "--", "tea"],
		]);
		expect(said(answer)).toMatch(/^Sprouted on skiff in /u);
		expect(said(answer)).toContain(
			`No cloud machine took it (${nowhere}), so it starts as plain work on skiff.`,
		);
	});

	// Council 000025, B: any failure that might not have started was
	// asked again, so a mycelium that failed in words of its own, or
	// answered what this harness can't read, was run twice and its second
	// failure said as no cloud machine taking it.
	it.each<[string, Ran]>([
		[
			"in mycelium's own words",
			{ code: 1, stdout: "", stderr: "mycelium: no node answers here\n" },
		],
		[
			"with an answer this harness can't read",
			{ code: 1, stdout: '{"Ok":7}\n', stderr: "" },
		],
	])(
		"asks once where the ask for a cloud machine failed %s, which no node ruled",
		async (_how, ran) => {
			const { run, args } = answering(ran);
			const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
			expect(args).toHaveLength(1);
			expect(said(answer)).toMatch(/^⊘ Nothing was sprouted: /u);
			expect(said(answer)).not.toMatch(/cloud machine/u);
		},
	);

	it("asks again as plain work where this mycelium takes no need on a sprout, and says that", async () => {
		const usage =
			"error: unexpected argument '--need' found\n\nUsage: mycelium sprout [OPTIONS] [WORDS]...\n\nFor more information, try '--help'.\n";
		const { run, args } = inTurn([
			{ code: 2, stdout: "", stderr: usage },
			{ code: 0, stdout: STARTED, stderr: "" },
		]);
		const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
		expect(args.map((given) => given.includes("--need=cloud"))).toEqual([
			true,
			false,
		]);
		expect(said(answer)).toContain(
			"This machine's mycelium takes no need on a sprout, so it was asked as plain work and starts on skiff.",
		);
		expect(said(answer)).not.toMatch(/No cloud machine took it/u);
	});

	it("says both reasons where neither ask starts it", async () => {
		const nowhere = "nowhere: no provider offers a machine";
		const full = "nowhere: no seat is free on optimus";
		const refusing = (why: string): Ran => ({
			code: 1,
			stdout: `${JSON.stringify({ Err: why })}\n`,
			stderr: "",
		});
		const { run, args } = inTurn([refusing(nowhere), refusing(full)]);
		const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
		expect(args).toHaveLength(2);
		expect(said(answer)).toBe(
			`⊘ Nothing was sprouted: ${full}. Asked first for a cloud machine, the node said: ${nowhere}`,
		);
	});

	it("asks once where the ask for a cloud machine may have started", async () => {
		const { run, args } = answering({
			code: null,
			stdout: "",
			stderr: "",
			timedOut: true,
		});
		const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
		expect(args).toHaveLength(1);
		expect(answer.details).toEqual({ mayLand: true });
	});

	it("names no need where a machine is named, or from a worker's seat", async () => {
		const named = answering({ code: 0, stdout: STARTED, stderr: "" });
		await sproutFrom(
			{ words: "tea", machine: "skiff" },
			"/",
			"42P0R4",
			named.run,
		);
		const worker = answering({ code: 0, stdout: SPROUTED, stderr: "" });
		await sproutFrom(
			{ words: "tea" },
			"/",
			"42P0R4",
			worker.run,
			undefined,
			seat(),
		);
		expect(
			[...named.args, ...worker.args]
				.flat()
				.filter((arg) => arg.startsWith("--need")),
		).toEqual([]);
	});

	it("says why nothing was sprouted, in mycelium's words", async () => {
		const { run } = answering({
			code: 1,
			stdout: "",
			stderr: "mycelium sprout: that machine has no such folder\n",
		});
		const answer = await sproutFrom(
			{ words: "tea", folder: "~/src/gone" },
			"/",
			"42P0R4",
			run,
		);
		expect(said(answer)).toBe(
			"⊘ Nothing was sprouted: mycelium sprout: that machine has no such folder",
		);
	});

	it("says a start that ran out of time may still land", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: "",
			timedOut: true,
		});
		const answer = await sproutFrom({ words: "tea" }, "/", "42P0R4", run);
		expect(answer.details).toEqual({ mayLand: true });
		expect(said(answer)).toMatch(
			/^The sprout may have started; .*look for it in the launcher's Agents before asking again, since another ask starts a second cell\.$/u,
		);
		expect(said(answer)).not.toMatch(/Nothing was sprouted/u);
	});
});

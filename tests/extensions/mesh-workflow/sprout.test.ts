/**
 * mesh_sprout's answer: where the new cell started and how to join it,
 * tied to the cell that asked, or why nothing started.
 */

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sproutFrom } from "../../../extensions/mesh-workflow/tools/sprout.ts";
import type { Ran, RunProgram } from "../../../lib/mesh/sprout.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../lib/mesh/worker-socket.ts";
import { startSession } from "./support/mesh.ts";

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
 */
async function called(
	stdout: string,
	params: Record<string, string>,
): Promise<{ text: string; args: string[] }> {
	const bin = mkdtempSync(join(tmpdir(), "sprout-bin-"));
	const asked = join(bin, "asked");
	writeFileSync(
		join(bin, "mycelium"),
		`#!/bin/sh\nprintf '%s\\n' "$@" > '${asked}'\nprintf '%s\\n' '${stdout}'\n`,
		{ mode: 0o755 },
	);
	vi.stubEnv("PATH", `${bin}:${process.env.PATH ?? ""}`);
	const started = await startSession();
	const answer = await started.tools
		.get("mesh_sprout")
		?.execute("call-1", params, undefined, undefined, { cwd: bin });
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

	// A name nothing was asked under joins no start, so a seat at its own
	// node is told of none to give again.
	it("says no name to give again off a worker's seat, where none was asked under", async () => {
		const { run } = answering({
			code: null,
			stdout: "",
			stderr: "",
			timedOut: true,
		});
		const answer = await sproutFrom(
			{ words: "tea", machine: "skiff", name: "sprout-9-aaaa" },
			"/",
			"42P0R4",
			run,
		);
		expect(answer.details).toEqual({ mayLand: true });
		expect(said(answer)).not.toMatch(/To ask again|sprout-9-aaaa/u);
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
			{ words: "tea", name: "sprout-9-aaaa" },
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

	it("gives a start no name off a worker's seat, where mycelium takes none", async () => {
		const { run, args } = answering({ code: 0, stdout: STARTED, stderr: "" });
		const answer = await sproutFrom(
			{ words: "tea", machine: "skiff", name: "sprout-9-aaaa" },
			"/",
			"42P0R4",
			run,
		);
		expect(args[0]?.join(" ")).not.toMatch(/--once|sprout-9-aaaa/u);
		expect(answer.details).not.toHaveProperty("name");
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

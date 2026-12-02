/** The wake-to-hold hand-off itself: its switch, the hold it starts, and how it reads mycelium's list of holds. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	heldNames,
	type RunCommand,
	runCommand,
	wakeHandOff,
} from "../../../host/service/wake-hand-off.ts";
import type { RosterEntry } from "../../../lib/core/session/roster.ts";

const KEY = "work-background";
/** 8VBQXO's conversation, which the overnight rule keeps in its host. */
const KEPT = "01a1f737-9ce2-7041-a457-090c7dad4cd8";

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "wake-hand-off-holds-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe("the wake-to-hold hand-off", () => {
	const entry = (more: Partial<RosterEntry> = {}): RosterEntry => ({
		sessionId: "019a0000-0000-7000-8000-000000000001",
		file: "/logs/one.jsonl",
		cwd: "/home/someone/src/thing",
		attended: false,
		since: "2026-12-01T00:00:00.000Z",
		...more,
	});

	async function switchSaying(text?: string) {
		const file = join(dir, "wake-to-hold");
		if (text !== undefined) await writeFile(file, text);
		return file;
	}

	it("starts a detached hold of the log in its realm and folder", async () => {
		const calls: { command: string; args: readonly string[] }[] = [];
		const run: RunCommand = async (command, args) => {
			calls.push({ command, args });
			return "";
		};
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
			run,
		});

		expect(handOff.staysBecause(entry())).toBeUndefined();
		await handOff.start(entry());

		expect(calls).toEqual([
			{
				command: "mycelium",
				args: [
					"--realm",
					"work",
					"holds",
					"add",
					"--detached",
					"--folder",
					"/home/someone/src/thing",
					"--",
					"pi",
					"--session",
					"/logs/one.jsonl",
				],
			},
		]);
	});

	it("keeps everything here while the switch is missing or not on", async () => {
		for (const text of [undefined, "off\n", "", "onward\n"]) {
			const handOff = wakeHandOff({
				key: KEY,
				switchFile: await switchSaying(text),
				records: join(dir, "handed-off"),
			});
			expect(handOff.staysBecause(entry()), `switch ${text}`).toContain(
				"switch",
			);
			await rm(join(dir, "wake-to-hold"), { force: true });
		}
	});

	it.each([
		["the overnight rule's conversation", { sessionId: KEPT }, "overnight"],
		["one opened for a window", { attended: true }, "window"],
		[
			"one its open gave an environment",
			{ launch: { FOO: "1" } },
			"environment",
		],
	] as const)("keeps %s here with the switch on", async (_, more, why) => {
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
		});
		expect(handOff.staysBecause(entry(more))).toContain(why);
	});

	it("keeps each hand-off noted on disk until it is settled", async () => {
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
		});
		handOff.note(entry());

		expect(handOff.unsettled(), "as a killed host left it").toEqual([entry()]);
		handOff.settled(entry().sessionId);
		expect(handOff.unsettled()).toEqual([]);
	});

	it("reads whether a hold runs the log from mycelium's list of holds", async () => {
		const asked: (readonly string[])[] = [];
		let listed = "";
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
			run: async (_command, args) => {
				asked.push(args);
				return listed;
			},
		});
		const other = JSON.stringify({
			id: "a",
			command: ["pi", "--session", "/logs/two.jsonl"],
		});
		listed = `${other}\n`;
		expect(await handOff.runs(entry()), "another's hold").toBe(false);
		listed = `${other}\n${JSON.stringify({ id: "b", command: ["pi", "--session", "/logs/one.jsonl"] })}\n`;
		expect(await handOff.runs(entry()), "by its log").toBe(true);
		expect(asked[0]).toEqual(["--realm", "work", "held"]);
	});

	it("says nothing of a hold where mycelium's list can't be read", async () => {
		const handOff = wakeHandOff({
			key: KEY,
			switchFile: await switchSaying("on\n"),
			records: join(dir, "handed-off"),
			run: () => Promise.reject(new Error("no node")),
		});
		expect(await handOff.runs(entry())).toBeUndefined();
		expect(
			heldNames("{\n", entry()),
			"a line it can't read may be the one",
		).toBeUndefined();
		expect(
			heldNames(
				JSON.stringify({ command: ["pi", "--session", entry().sessionId] }),
				entry(),
			),
			"by its session's id",
		).toBe(true);
	});

	// Council 000085, A and E.
	it("takes a hold as running the log only by its --session", () => {
		const { sessionId, file } = entry();
		const holds = (...commands: unknown[]) =>
			commands.map((command) => JSON.stringify({ command })).join("\n");

		for (const [said, listed] of [
			["a note naming it", holds(["pi", "--note", `wakes ${sessionId}`])],
			[
				"a fork of it",
				holds(["pi", "--fork", file, "--session", "/l/x.jsonl"]),
			],
			["a longer id", holds(["pi", "--session", `${sessionId}-2`])],
			[
				"a hold that is gone",
				JSON.stringify({
					command: ["pi", "--session", file],
					pid: 0,
					parked: false,
				}),
			],
		] as const)
			expect(heldNames(listed, entry()), said).toBe(false);
		for (const [said, listed] of [
			["by its path", holds(["pi", "--session", file])],
			["joined", holds(["pi", `--session=${file}`])],
			[
				"by another path",
				holds(["pi", "--session", `/x/1_${sessionId}.jsonl`]),
			],
			["by --session-id", holds(["pi", "--session-id", sessionId])],
			["by --session-id joined", holds(["pi", `--session-id=${sessionId}`])],
			[
				"in a shell's line",
				holds(["sh", "-c", `exec pi --session-id ${sessionId} --model x`]),
			],
			[
				"parked",
				JSON.stringify({
					command: ["pi", "--session", file],
					pid: 0,
					parked: true,
				}),
			],
			[
				"past a hold with no command",
				`${JSON.stringify({ id: "odd" })}\n${holds(["pi", "--session", file])}`,
			],
		] as const)
			expect(heldNames(listed, entry()), said).toBe(true);
	});

	it("runs a command, answering what it printed, or rejecting with what it said", async () => {
		await expect(
			runCommand("sh", ["-c", "echo held"], { cwd: dir, timeoutMs: 10_000 }),
		).resolves.toBe("held\n");
		await expect(
			runCommand("sh", ["-c", "echo refused >&2; exit 3"], {
				cwd: dir,
				timeoutMs: 10_000,
			}),
		).rejects.toThrow("refused");
	});
});

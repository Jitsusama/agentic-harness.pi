import { beforeEach, describe, expect, it } from "vitest";
import {
	FIRST_PROMPT_MS,
	firstPromptPending,
	givesFirstPrompt,
	isStartPrompt,
	runStarted,
	startPrompts,
	startWords,
	takeStartWords,
} from "../../../../lib/internal/session/first-prompt.ts";

beforeEach(() => {
	delete (globalThis as Record<symbol, unknown>)[
		Symbol.for("agentic-harness.pi/first-prompt")
	];
});

describe("pi's first prompt", () => {
	it("is said with the words that follow it, as the command line gives them", () => {
		expect(
			startPrompts(["--session", "01a1", "--", "Carry on", "Then stop"]),
		).toEqual({ first: true, later: ["Then stop"] });
		expect(startPrompts(["Carry on"])).toEqual({ first: true, later: [] });
		expect(
			startPrompts(["@brief.md"]),
			"a file given alone is a first prompt too",
		).toEqual({ first: true, later: [] });
		expect(startPrompts(["--session", "01a1"])).toEqual({
			first: false,
			later: [],
		});
	});

	it("is given by words on the command line, as pi's parser reads them", () => {
		expect(
			givesFirstPrompt(["--session", "01a1", "--", "Carry on"]),
			"words after -- give a first prompt",
		).toBe(true);
		expect(
			givesFirstPrompt(["Carry on"]),
			"words alone give a first prompt",
		).toBe(true);
		expect(
			givesFirstPrompt(["--session", "01a1"]),
			"a flag and its value give no first prompt",
		).toBe(false);
		expect(
			givesFirstPrompt(["--session-id", "01a1", "--model", "x"]),
			"flags and their values give no first prompt",
		).toBe(false);
	});

	it("is pending until a run starts", () => {
		const args = ["--session", "01a1", "--", "Carry on"];
		expect(
			firstPromptPending(args, 1_000),
			"the first prompt is pending before any run",
		).toBe(true);
		runStarted();
		expect(
			firstPromptPending(args, 1_000),
			"the first prompt is no longer pending once a run starts",
		).toBe(false);
	});

	it("is taken to have gone nowhere once the process has run a while", () => {
		const args = ["Carry on"];
		expect(
			firstPromptPending(args, FIRST_PROMPT_MS - 1),
			"the first prompt is pending just under FIRST_PROMPT_MS in",
		).toBe(true);
		expect(
			firstPromptPending(args, FIRST_PROMPT_MS),
			"the first prompt has gone nowhere at FIRST_PROMPT_MS",
		).toBe(false);
	});

	it("is never pending for a session started without words", () => {
		expect(
			firstPromptPending(["--session", "01a1"], 1_000),
			"nothing is pending for a session started without words",
		).toBe(false);
	});
});

describe("the words a command line hands pi", () => {
	it("are each taken once by a reader that keeps what is left", () => {
		const left = startWords(["--session", "01a1", "Carry on", "Then stop"]);
		const read = [
			"Something else",
			"Then stop",
			"Carry on",
			"Carry on",
			"Then stop",
		];

		expect(read.map((words) => takeStartWords(left, words))).toEqual([
			false,
			true,
			true,
			false,
			false,
		]);
	});

	it("take the first message behind a file's text, once, where a file was named", () => {
		const left = startWords(["@brief.md", "Carry on"]);
		const read = ["The brief's text.\nCarry on", "And then Carry on"];

		expect(read.map((words) => takeStartWords(left, words))).toEqual([
			true,
			false,
		]);
		expect(
			takeStartWords(startWords(["Carry on"]), "And then Carry on"),
			"with no file named, only the message itself is the start's",
		).toBe(false);
	});

	it("hold nothing where the command line gave none, or gave empty words", () => {
		expect(
			takeStartWords(startWords(["--session", "01a1"]), ""),
			"no words given, so an empty line is not the start's",
		).toBe(false);
		expect(
			takeStartWords(startWords(["", ""]), ""),
			"empty words given are no prompt, so an empty line matches none",
		).toBe(false);
	});

	it("are told with no memory by a reader that keeps nothing", () => {
		const args = ["Carry on", "Then stop"];
		const read = ["Carry on", "Carry on", "Then stop", "Stop"];

		expect(read.map((words) => isStartPrompt(words, args))).toEqual([
			true,
			true,
			true,
			false,
		]);
	});
});
